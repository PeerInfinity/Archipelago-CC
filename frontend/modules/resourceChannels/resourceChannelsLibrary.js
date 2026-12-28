/**
 * resourceChannels library — the shared implementation of the loop-mode
 * resource-channel idiom that the substrate mana legs (textAdventure,
 * maze, jta) each re-derived bespokely: XP-adjusted costing, charge →
 * 1:1 region XP, and the out-of-mana ⇒ loop-reset-teleport flow. Plus
 * the cross-substrate item-grant bus (S8: pure notification — the host
 * validates against the substrate registry's sharing declaration and
 * publishes; the owning substrate deposits into its OWN inventory).
 *
 * Design (cross-game-consumable-pool-plan.md, D1/D6/D8/S8):
 *  - Substrates DECLARE participation via the registry entry's
 *    `sharing` field (see shared/procgen/substrateRegistry.js); this
 *    library provides the shared helpers and validates ids against
 *    those declarations. Id-keyed throughout — no substrate names.
 *  - Cost DERIVATION stays substrate-side (per-tile, per-location,
 *    bridge-reported); the helpers take final amounts.
 *  - In-process callers (trusted host code) get a warning on an
 *    undeclared id but proceed; the EVENT router (see index.js), which
 *    is the contract surface for iframe bridges, rejects undeclared
 *    ids outright.
 *
 * The library is deliberately stateless: gameState is resolved through
 * its singleton, the costDataManager through centralRegistry on every
 * call (cheap map lookups — this also removes the three per-leg cached
 * copies and their invalidation-event subscriptions), and dispatchers
 * are caller-provided so each leg keeps publishing through its own.
 */

import { centralRegistry } from '../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { applyRegionXpCostEffect } from '../loops/xpFormulas.js';
import { runNewLoop } from '../loops/newLoop.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { ResourceLedger, LEDGER_CHANGED_EVENT } from './resourceLedger.js';

// Injected by index.js initialize(); used only by grantItem (the one
// helper that publishes on the eventBus itself).
let _eventBus = null;

// Warn-once bookkeeping so a busy leg with a missing declaration
// doesn't flood the console on every tile step.
const _warnedManaIds = new Set();

export const ITEM_GRANTED_EVENT = 'crossSubstrate:itemGranted';
/** `{id}`: a game's page has put the gift of that number where it belongs. */
export const ITEM_ARRIVED_EVENT = 'substrate:itemArrived';

// Gifts for a game that runs in a page of its own, until that page says that it has them. The page may not be there: never
// opened, or closed again.
let _unconfirmed = [];
let _giftNumber = Date.now(); // a game may save the number: none comes twice, after a reload of the app either

export function initResourceChannelsLibrary({ eventBus }) {
    _eventBus = eventBus ?? null;
}

/**
 * THE ledger (design §5): the loaded world's per-loop stats and resources, kept by the host for a substrate that
 * declares the `stats` / `resources` sharing categories. Every change is published as
 * `resourceChannels:ledgerChanged` with the ledger's snapshot.
 */
const _ledger = new ResourceLedger({
    onChange: (snapshot) => { _eventBus?.publish?.(LEDGER_CHANGED_EVENT, snapshot); },
});

/** The host's one ledger. Its owner configures it (`configure`) for the loaded world. */
export function getResourceLedger() {
    return _ledger;
}

// Test-only: reset injected state + warn-once sets between cases.
export function _testOnly_resetResourceChannelsLibrary() {
    _eventBus = null;
    _warnedManaIds.clear();
    _ledger.clear({ silent: true });
}

function _gs() {
    try {
        return getGameStateSingleton?.() ?? null;
    } catch {
        return null; // singleton not initialized (standalone / early boot)
    }
}

function _getCostDataManager() {
    try {
        const fn = centralRegistry.getPublicFunction?.('loops', 'getCostDataManager');
        return fn?.() ?? null;
    } catch {
        return null;
    }
}

/** True when `substrateId` is registered with a sharing.mana declaration. */
export function isManaDeclarer(substrateId) {
    return substrateRegistry.get(substrateId)?.sharing?.mana !== undefined;
}

/** True when `substrateId` is registered with a sharing.items declaration. */
export function isItemsDeclarer(substrateId) {
    return substrateRegistry.get(substrateId)?.sharing?.items !== undefined;
}

/**
 * The declared shareable item types for a substrate, resolving the
 * static-list vs provider forms. null when the substrate declares no
 * items category (distinct from an empty list).
 */
export function getShareableItemTypes(substrateId) {
    return getSharedTypes(substrateId, 'items');
}

/**
 * The declared types of any TYPE-LIST sharing category (`items`, `stats`,
 * `resources`), resolving `types` vs `getTypes`. null when the substrate
 * declares no such category.
 */
export function getSharedTypes(substrateId, category) {
    const decl = substrateRegistry.get(substrateId)?.sharing?.[category];
    if (!decl) return null;
    if (Array.isArray(decl.types)) return decl.types;
    try {
        const types = decl.getTypes?.();
        return Array.isArray(types) ? types : [];
    } catch {
        return [];
    }
}

function _warnUndeclaredMana(substrateId, caller) {
    if (_warnedManaIds.has(substrateId)) return;
    _warnedManaIds.add(substrateId);
    console.warn(
        `[resourceChannels] ${caller}: substrate '${substrateId}' has no `
        + 'sharing.mana declaration in its registry entry (proceeding — '
        + 'declare it to silence this warning)',
    );
}

/**
 * XP-adjusted cost for a region: applies the region's XP level and the
 * cost data's per-region XP effect to a base cost. Matches the
 * computation each mana leg performed inline. Returns the base cost
 * unchanged when there is no region / gameState.
 */
export function xpAdjustedCost(baseCost, regionId) {
    if (!regionId) return baseCost;
    const gs = _gs();
    if (!gs) return baseCost;
    const xpData = gs.getRegionXP?.(regionId);
    const effect = _getCostDataManager()?.getRegionXpEffect?.(regionId);
    return applyRegionXpCostEffect(baseCost, xpData?.level ?? 0, effect);
}

/** The region's level where a level changes this price, else null (no XP effect, or a price of 0). */
export function xpPriceLevel(baseCost, regionId) {
    const effect = _getCostDataManager()?.getRegionXpEffect?.(regionId);
    if (applyRegionXpCostEffect(baseCost, 1, effect) === baseCost) return null;
    return _gs()?.getRegionXP?.(regionId)?.level ?? null;
}

/**
 * Charge `amount` mana to the shared pool on behalf of `substrateId`,
 * awarding 1 XP : 1 mana (× the region's `xpGainScale`) to `regionId` when given (the loops
 * _processFrame ratio all legs match). Depletion is REPORTED, not
 * acted on — the caller runs its own pre-reset cleanup and then calls
 * fireLoopResetTeleport, preserving each leg's exact ordering.
 *
 * `depleted` honours `gameState.noManaDepletionReset`: with the flag set
 * the pool runs negative (deductMana keeps the debt) and `depleted` stays
 * false, so no leg resets — exactly as the loops' own out-of-mana resets
 * read the flag. Every leg that resets on `depleted` (the text adventure
 * wrapper, the maze, the JtA/omsi mirror router) gets it from here, in
 * both loop modes (⚖ the maintainer 2026-11-09, "Honour it everywhere", slice
 * sdc-depletion-flag).
 *
 * ⚖ NOT a depletion: a reset the GAME asks for when its own run ends
 * (`substrate:resourceReset`, handled in index.js). JtA latches its run at
 * energy 0 and waits for that reset, so a JtA room still loop-resets with the
 * flag set: measured, and kept on purpose (⚖ the maintainer 2026-11-09, "Exempt JtA's
 * own run end"). It is not a bug in this flag.
 *
 * @returns {{ charged: boolean, depleted: boolean }}
 */
export function chargeMana({ substrateId, amount, lowest, uncounted, regionId = null }) {
    if (!isManaDeclarer(substrateId)) _warnUndeclaredMana(substrateId, 'chargeMana');
    const gs = _gs();
    if (!gs) return { charged: false, depleted: false };
    gs.deductMana(amount, lowest, uncounted);
    // design §8: the region's `xpGainScale` (default 1, so every other
    // substrate's award is unchanged) scales the XP.
    if (regionId) {
        const scale = _getCostDataManager()?.getRegionXpGainScale?.(regionId) ?? 1;
        gs.addRegionXP?.(regionId, scale === 1 ? amount : amount * scale);
    }
    const depleted = (gs.getCurrentMana?.() ?? 0) <= 0 && !gs.noManaDepletionReset;
    return { charged: true, depleted };
}

/**
 * Mirror a substrate-side resource GAIN into the shared pool.
 * Unclamped — maxMana is the loop's STARTING mana, not a ceiling.
 */
export function gainMana({ substrateId, amount, lowest, uncounted }) {
    if (!isManaDeclarer(substrateId)) _warnUndeclaredMana(substrateId, 'gainMana');
    const gs = _gs();
    if (!gs) return { gained: false };
    gs.gainMana(amount, lowest, uncounted);
    return { gained: true };
}

/**
 * Report a substrate's native starting-resource bonus into the shared
 * pool's per-substrate accumulator (folded into maxMana by gameState).
 */
export function setMaxManaBonus(substrateId, bonus) {
    if (!isManaDeclarer(substrateId)) _warnUndeclaredMana(substrateId, 'setMaxManaBonus');
    const gs = _gs();
    if (!gs) return;
    gs.setSubstrateMaxManaBonus(substrateId, bonus);
}

/**
 * Resolve the loop-reset teleport target: in a procgen world, WHERE THE LOAD
 * PUT THE PLAYER — the loops' own rule (`loops.getLoopStartRegion`, i.e.
 * `LoopState._resolveLoopStartRegion`: procgenPlayer's resolved start only when
 * the declared start is skipped, else the declared start); optionally falling
 * back to the first declared start region when procgenPlayer resolved none
 * (all legs but the textAdventure wrapper use the fallback — it passes
 * fallbackToDeclaredStart:false for parity).
 *
 * ⛓ APWORLD SUBSTRATE CHANGE S3: until S3 this preferred the resolved start
 * outright — a SECOND copy of the rule the loops' Clear Queue reads, so a
 * multi-exit world's mana-out reset landed on the first placed region while
 * its Clear Queue landed on the menu. It asks the loops now (one rule, trap
 * 1438); without the loops module, the resolved start as before.
 */
export function resolveStartRegion({ fallbackToDeclaredStart = true } = {}) {
    let resolved = null;
    try {
        const fn = centralRegistry.getPublicFunction?.('procgenPlayer', 'getResolvedStartRegion');
        resolved = fn?.() ?? null;
    } catch {
        // procgenPlayer not loaded (standalone flows); fall through.
    }
    if (resolved) {
        try {
            const loopStart = centralRegistry.getPublicFunction?.('loops', 'getLoopStartRegion')?.();
            if (loopStart) return loopStart;
        } catch {
            // loops not loaded; the resolved start, as before.
        }
        return resolved;
    }
    if (!fallbackToDeclaredStart) return null;
    return _gs()?.startRegions?.[0] ?? null;
}

/**
 * A new loop that a GAME starts, its mana gone (`runNewLoop` holds the order): refill via gameState.triggerLoopReset
 * (always — the reset is not conditional on a resolvable teleport
 * target) and best-effort teleport to the start region by dispatching
 * user:regionMove with fromReset:true / updatePath:false through the
 * CALLER's dispatcher, so each leg keeps its existing propagation
 * (pass dispatchOpts: { initialTarget: 'bottom' } where the leg does
 * so today).
 *
 * @returns {string|null} the teleport target, or null when none
 *   resolved (reset still fired).
 */
export function fireLoopResetTeleport({
    sourceRegion,
    dispatcher,
    dispatchOpts = undefined,
    fallbackToDeclaredStart = true,
} = {}) {
    const gs = _gs();
    if (!gs) return null;
    const startRegion = resolveStartRegion({ fallbackToDeclaredStart });
    runNewLoop({
        reset: () => gs.triggerLoopReset(),
        move: () => {
            if (!startRegion || !dispatcher?.publish) return false;
            const payload = {
                sourceRegion,
                targetRegion: startRegion,
                fromReset: true,
                updatePath: false,
            };
            if (dispatchOpts) dispatcher.publish('user:regionMove', payload, dispatchOpts);
            else dispatcher.publish('user:regionMove', payload);
            return true;
        },
        // Loops says the new loop and goes on with what it had parked; without the loops module there is no queue.
        announce: (moved) => centralRegistry.getPublicFunction?.('loops', 'announceForeignNewLoop')?.({ moved }),
    });
    return startRegion;
}

/**
 * Cross-substrate item grant (the S8 notification bus). Validates the
 * grant against the registry's sharing declarations and publishes
 * crossSubstrate:itemGranted; the OWNING substrate (`to`) subscribes,
 * filters on its own id, and deposits into its own inventory — the
 * host keeps no store. Item identity per D2: the namespaced id is
 * `${to}/${itemType}`; the event carries the parts.
 *
 * A substrate whose game is a page of its own (`iframeId`) gets the grant with a number, `id`, and answers `substrate:itemArrived
 * {id}` once the game has it for good. Until then it is kept, and published again, with `again`, when that page comes up. So
 * the page ignores a number it has had, and whoever counts grants ignores `again`.
 *
 * @param {Object} grant
 * @param {string} grant.to - owning substrate id (must declare sharing.items)
 * @param {string} grant.from - granting substrate id, or 'host' for
 *   host-side sources (award schedules, debug harness)
 * @param {string} grant.itemType - owner-scoped item type
 * @param {number} [grant.count=1] - positive integer
 * @returns {boolean} true when validated + published
 */
export function grantItem({ to, from, itemType, count = 1 } = {}) {
    const reject = (why) => {
        console.warn(`[resourceChannels] grantItem rejected: ${why}`, { to, from, itemType, count });
        return false;
    };
    if (typeof to !== 'string' || !to) return reject('missing to');
    if (typeof from !== 'string' || !from) return reject('missing from');
    if (typeof itemType !== 'string' || !itemType) return reject('missing itemType');
    if (!Number.isInteger(count) || count <= 0) return reject('count must be a positive integer');
    if (!substrateRegistry.has(to)) return reject(`unknown substrate '${to}'`);
    if (from !== 'host' && !substrateRegistry.has(from)) return reject(`unknown substrate '${from}'`);
    const types = getShareableItemTypes(to);
    if (types === null) return reject(`substrate '${to}' declares no sharing.items`);
    if (!types.includes(itemType)) {
        return reject(`'${itemType}' is not a shareable item type of '${to}'`);
    }
    if (!_eventBus?.publish) return reject('resourceChannels not initialized (no eventBus)');
    const gift = { to, from, itemType, count };
    if (substrateRegistry.get(to).iframeId) {
        gift.id = ++_giftNumber;
        _unconfirmed.push(gift);
    }
    _eventBus.publish(ITEM_GRANTED_EVENT, gift);
    return true;
}

/** A page has come up: what it has not confirmed goes out again, in order. */
export function offerGiftsAgain(iframeId) {
    if (!iframeId) return;
    for (const gift of _unconfirmed.filter((g) => substrateRegistry.get(g.to)?.iframeId === iframeId)) {
        _eventBus?.publish(ITEM_GRANTED_EVENT, { ...gift, again: true });
    }
}

export function giftArrived(id) {
    _unconfirmed = _unconfirmed.filter((g) => g.id !== id);
}

/** A new loop or another world: what still waits is lost (⚖ the maintainer 2026-12-28). */
export function forgetGifts() {
    _unconfirmed = [];
}

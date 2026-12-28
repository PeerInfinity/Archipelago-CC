/**
 * resourceChannels — panel-less host module owning the generic
 * cross-substrate resource-channel machinery (layer R of the
 * cross-game consumable-pool plan; procgen-owned per ruling D1):
 *
 *  - Initializes the shared helper library (resourceChannelsLibrary.js)
 *    that the in-process mana legs call directly.
 *  - Hosts the CHANNEL EVENT ROUTER: the generic, id-keyed event
 *    vocabulary iframe-substrate bridges use instead of bespoke
 *    per-substrate events (replacing the jta:bridge* pattern):
 *      substrate:resourceDelta { substrateId, resource:'mana', amount }
 *        signed; negative drains the pool (depletion ⇒ loop reset +
 *        teleport), positive mirrors gains (unclamped). Several changes
 *        told as one may carry `lowest` (0 or less): how far down the
 *        game went meanwhile, from before them. Loops counts by it.
 *        `uncounted`: the pool pays, but no visit counts it (it was
 *        told with `substrate:visitMana`, or belongs to no visit).
 *        `hostResetCount`: the loop the change belongs to. One of an
 *        older loop is dropped: a report that is still on its way when
 *        a new loop begins is no part of the new loop.
 *      substrate:resourceBonus { substrateId, resource:'mana', bonus }
 *        the substrate's native starting-resource bonus, folded into
 *        maxMana via the per-substrate accumulator.
 *      substrate:resourceReset { substrateId, resource:'mana', hostResetCount }
 *        game-initiated reset request; answered with a loop reset
 *        UNLESS one already fired since the bridge last synced its
 *        reset count (the pool-exhaustion race guard).
 *    The router is the sharing CONTRACT surface: events from substrate
 *    ids without a matching registry sharing declaration are rejected
 *    (warn + drop), so participation is always declared, never implied.
 *  - Publishes the crossSubstrate:itemGranted notification bus (S8)
 *    via the library's validating grantItem helper, and keeps a gift
 *    until the page of its game confirms it; exposed as a
 *    public function as the debug harness until P1 wires production
 *    consumers.
 */

import { getGameStateSingleton } from '../gameState/singleton.js';
import {
    initResourceChannelsLibrary,
    isManaDeclarer,
    chargeMana,
    gainMana,
    setMaxManaBonus,
    fireLoopResetTeleport,
    grantItem,
    offerGiftsAgain,
    giftArrived,
    forgetGifts,
    getShareableItemTypes,
    getSharedTypes,
    getResourceLedger,
    ITEM_GRANTED_EVENT,
    ITEM_ARRIVED_EVENT,
} from './resourceChannelsLibrary.js';
import { LEDGER_CHANGED_EVENT } from './resourceLedger.js';
import { ResourcesPanel, RESOURCES_PANEL_COMPONENT_TYPE } from './resourcesPanel.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

export const RESOURCE_DELTA_EVENT = 'substrate:resourceDelta';
export const RESOURCE_BONUS_EVENT = 'substrate:resourceBonus';
export const RESOURCE_RESET_EVENT = 'substrate:resourceReset';
// Substrate-initiated item grants (P2 outbound leg): an iframe bridge
// publishes this when its game's award executor routes a FOREIGN scheduled
// award (Fork 1.13 item_schedule) — the router forwards to the validating
// library grantItem (declared substrates/types; invalid grants warn+drop).
export const SUBSTRATE_ITEM_GRANT_EVENT = 'substrate:itemGrant';

export const moduleInfo = {
    name: 'resourceChannels',
    title: 'Resources',
    componentType: RESOURCES_PANEL_COMPONENT_TYPE,
    icon: '🎒',
    column: 1,
    category: 'Loop Mode Modules',
    description:
        'Generic cross-substrate resource channels: the shared mana '
        + 'charge/XP/reset helper, the id-keyed channel event router for '
        + 'iframe substrate bridges, and the cross-substrate item-grant '
        + 'notification bus.',
    requires: ['gameState'],
};

const moduleId = 'resourceChannels';

let _dispatcher = null;

export function register(registrationApi) {
    // Dispatched when a channel drain depletes the pool (or a bridge
    // requests a reset) — the loop-reset teleport, same sender shape
    // the substrate wrappers use.
    registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');

    registrationApi.registerEventBusSubscriberIntent(RESOURCE_DELTA_EVENT);
    registrationApi.registerEventBusSubscriberIntent(RESOURCE_BONUS_EVENT);
    registrationApi.registerEventBusSubscriberIntent(RESOURCE_RESET_EVENT);
    for (const name of [ITEM_ARRIVED_EVENT, 'iframe:appReady', 'gameState:loopReset', 'stateManager:rulesLoaded']) registrationApi.registerEventBusSubscriberIntent(name);
    registrationApi.registerEventBusPublisher(ITEM_GRANTED_EVENT);
    registrationApi.registerEventBusPublisher(LEDGER_CHANGED_EVENT);

    // The Resources panel (design §5): mana, the ledger's stats and
    // resources, and the boosts in effect, driven by the sharing
    // declarations of the loaded world's substrates.
    registrationApi.registerPanelComponent?.(RESOURCES_PANEL_COMPONENT_TYPE, ResourcesPanel);
    registrationApi.registerPublicFunction(moduleId, 'getLedgerSnapshot', () => getResourceLedger().snapshot());

    // Debug harness (and the P1 grant entry point): fire a validated
    // cross-substrate grant / inspect the registry's sharing
    // declarations from the console or test controller.
    registrationApi.registerPublicFunction(moduleId, 'grantItem', (grant) => grantItem(grant));
    registrationApi.registerPublicFunction(moduleId, 'getSharingDeclarations', () => {
        const out = {};
        for (const entry of substrateRegistry.getAll()) {
            if (!entry.sharing) continue;
            out[entry.id] = {
                mana: entry.sharing.mana !== undefined
                    ? { ...entry.sharing.mana }
                    : undefined,
                items: entry.sharing.items !== undefined
                    ? { types: getShareableItemTypes(entry.id) }
                    : undefined,
                stats: entry.sharing.stats !== undefined
                    ? { types: getSharedTypes(entry.id, 'stats') }
                    : undefined,
                resources: entry.sharing.resources !== undefined
                    ? { types: getSharedTypes(entry.id, 'resources') }
                    : undefined,
            };
        }
        return out;
    });
}

export function initialize(_moduleId, _priorityIndex, initializationApi) {
    const eventBus = initializationApi.getEventBus();
    _dispatcher = initializationApi.getDispatcher?.() ?? null;
    initResourceChannelsLibrary({ eventBus });
    if (!eventBus) return;

    eventBus.subscribe(RESOURCE_DELTA_EVENT, (data) => handleResourceDelta(data));
    eventBus.subscribe(RESOURCE_BONUS_EVENT, (data) => handleResourceBonus(data));
    eventBus.subscribe(RESOURCE_RESET_EVENT, (data) => handleResourceReset(data));
    eventBus.subscribe(SUBSTRATE_ITEM_GRANT_EVENT, (data) => {
        grantItem({ to: data?.to, from: data?.from, itemType: data?.itemType, count: data?.count });
    });
    eventBus.subscribe('iframe:appReady', (data) => offerGiftsAgain(data?.iframeId));
    eventBus.subscribe(ITEM_ARRIVED_EVENT, (data) => giftArrived(data?.id));
    eventBus.subscribe('gameState:loopReset', forgetGifts);
    eventBus.subscribe('stateManager:rulesLoaded', forgetGifts);
}

/**
 * Contract check shared by all three handlers: the event must name a
 * registered substrate that declares the addressed channel category.
 * v1 has a single channel — 'mana'.
 */
function _validChannelEvent(data, eventName) {
    const substrateId = data?.substrateId;
    const resource = data?.resource;
    if (typeof substrateId !== 'string' || !substrateId) {
        console.warn(`[resourceChannels] ${eventName}: missing substrateId`, data);
        return false;
    }
    if (resource !== 'mana') {
        console.warn(
            `[resourceChannels] ${eventName}: unknown resource '${resource}' `
            + `from '${substrateId}' (v1 channels: mana)`,
        );
        return false;
    }
    if (!isManaDeclarer(substrateId)) {
        console.warn(
            `[resourceChannels] ${eventName}: substrate '${substrateId}' has no `
            + 'sharing.mana declaration — event dropped',
        );
        return false;
    }
    return true;
}

function _gs() {
    try {
        return getGameStateSingleton?.() ?? null;
    } catch {
        return null;
    }
}

/**
 * Whether the app has begun a newer loop than the one a game's message is of. Only a LOWER count is older: `gameState.reset()`
 * can set the app's back to 0 while the game keeps its own (Verify in the Cost Debugger). No count: never older.
 */
function _isOfAnOlderLoop(data) {
    const count = Number(data?.hostResetCount);
    return Number.isFinite(count) && (_gs()?.getLoopResetCount() ?? 0) > count;
}

function handleResourceDelta(data) {
    if (!_validChannelEvent(data, RESOURCE_DELTA_EVENT)) return;
    if (_isOfAnOlderLoop(data)) return;
    const amount = Number(data?.amount) || 0;
    if (amount === 0) return;
    const substrateId = data.substrateId;
    if (amount > 0) {
        gainMana({ substrateId, amount, lowest: data.lowest, uncounted: data.uncounted });
        return;
    }
    const { depleted } = chargeMana({ substrateId, amount: -amount, lowest: data.lowest, uncounted: data.uncounted });
    if (depleted) _fireReset();
}

function handleResourceBonus(data) {
    if (!_validChannelEvent(data, RESOURCE_BONUS_EVENT)) return;
    const bonus = Number(data?.bonus);
    if (!Number.isFinite(bonus)) return;
    setMaxManaBonus(data.substrateId, Math.max(0, bonus));
}

/**
 * A game-side reset request: the substrate's own run ended (JtA latched at
 * energy 0). Answered whatever `noManaDepletionReset` says — this is the
 * game's run end, not a pool depletion, and declining it would leave the game
 * frozen in its latched run (⚖ the maintainer 2026-11-09, "Exempt JtA's own run end";
 * see chargeMana).
 */
function handleResourceReset(data) {
    if (!_validChannelEvent(data, RESOURCE_RESET_EVENT)) return;
    const gs = _gs();
    if (!gs) return;
    // Pool-exhaustion race guard: if a loop reset already fired since
    // the bridge last synced its reset count (energy and pool hitting
    // 0 together — the delta handler reset first), this game-side
    // reset is already covered.
    if (_isOfAnOlderLoop(data)) return;
    _fireReset();
}

function _fireReset() {
    const gs = _gs();
    if (!gs) return;
    const target = fireLoopResetTeleport({
        sourceRegion: gs.getCurrentRegion?.() ?? null,
        dispatcher: _dispatcher,
        dispatchOpts: { initialTarget: 'bottom' },
    });
    if (!target) {
        console.warn('[resourceChannels] no resolvable start region; loop reset teleport skipped');
    }
}

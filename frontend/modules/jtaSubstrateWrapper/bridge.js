/**
 * Bridge — runs inside the JtA iframe. Injected by
 * jtaSubstrateWrapperPanel after the iframe's `load` event fires.
 *
 * Responsibilities:
 *   - On startup: confirm JtA is in managed mode (?managed=1 already
 *     flipped it pre-DOMContentLoaded; the game booted from its own
 *     substrate save slot — see the fork's getSaveLocation) and
 *     complete the iframeAdapter handshake. The game loop stays
 *     PAUSED until the player enters a jta region.
 *   - On every jta:loadRegion: catch-up sync any loop resets the
 *     host fired while JtA was inactive, sync JtA's energy/max
 *     from the shared pool, load the right zone (in completed
 *     state if the player already finished this region this loop),
 *     inject synthetic exit tasks for re-entries, resume the game
 *     loop.
 *   - On leaving the region (gameState:regionChanged away): pause the
 *     game loop — no unmirrored background play.
 *   - While active: poll JtA's energy and mirror BOTH directions into
 *     the shared loop-mode pool via the generic resource-channel event
 *     `substrate:resourceDelta` ({ substrateId: 'jta', resource:
 *     'mana', amount } — negative drains, positive gains). External
 *     pool changes (another substrate spent mana, max-mana recompute)
 *     are pushed back into JtA's energy; the bridge tells its own
 *     mirrored deltas apart from external changes by tracking the
 *     pool value it expects to be echoed (`_expectedPool`).
 *   - Reset propagation, both ways:
 *       game → host: the fork's energy-reset callback (fires on
 *         doEnergyReset AND doPrestige) publishes
 *         `substrate:resourceReset`; the host answers with a loop
 *         reset unless one already fired for this depletion.
 *       host → game: gameState:loopReset applies doEnergyReset
 *         immediately while a jta region is active (deferred to the
 *         next jta:loadRegion while inactive, as before).
 *   - On Travel-task completion: mark the region completed for this
 *     loop and lock its other tasks (⚖ the maintainer 2026-12-27),
 *     then dispatch user:regionMove for single-exit regions, or
 *     inject synthetic exit-choice tasks for multi-exit regions. A
 *     playback does the Travel task itself, as its last step.
 *   - Perk grants, which are AP-authoritative (the fork's own grants are
 *     suppressed by task_patches). A perk on one of the player's OWN
 *     locations is granted on every full completion of the task holding
 *     it, like the vanilla perk it replaced; a perk from another
 *     player's world is granted when its item arrives and re-granted
 *     after a prestige, which has no task to re-run. See perkOrigin.js.
 *   - Playback control (jta:playbackControl, from the host-side
 *     PlaybackProxy): play/stop map to the game clock, step/instant to
 *     the fork's stepTick/setInstantMode, reset to doEnergyReset. Two
 *     DIFFERENT fast-forwards live here on purpose: `instant`
 *     (→ setInstantMode) is the BOT path, and `startInstantPump` /
 *     `stopInstantPump` (fast stepTick batches) is the PLAYBACK path —
 *     see the pump's own comment for why a replay may NOT use
 *     setInstantMode. And walkTo(exit) designates the exit to take once
 *     the zone's Travel task completes — the zone itself is played by the game's OWN
 *     automation engine (activated for the walk under the default
 *     'activate' host setting, or left entirely to the player's
 *     automation config under 'respect'). This is what loops'
 *     executeVia: 'solver' queue execution calls into.
 *
 * Host-side counterpart wiring: ../jtaSubstrateWrapper/index.js pushes
 * the initial pool state to this bridge on `iframe:appReady`; the
 * channel events (`substrate:resourceDelta` / `substrate:resourceBonus`
 * / `substrate:resourceReset`) are handled by the generic
 * resourceChannels router (../resourceChannels/index.js), which
 * validates the substrate id against the registry's sharing.mana
 * declaration and runs the pool mirroring, the out-of-mana →
 * triggerLoopReset path, and the reset-count race guard.
 */

import { IframeClient } from '../iframe-base/iframeClient.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';
import { watchItems } from './itemsWatch.js';
import { rememberNormalContent } from './normalContent.js';
import {
    activePerkItemNames,
    buildOwnPlacements,
    forcedPerkCategoryIds,
    perkHolderTaskIds,
    staticDataMatchesRegion,
} from './perkOrigin.js';

function log(level, ...args) {
    const fn = console[level] || console.log;
    fn('[jta-bridge]', ...args);
}

// ────────────────────────────────────────────────────────────────
// State
// ────────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 50;
const SYNTHETIC_TASK_ID_BASE = 10000;

// SkillType.Travel from journey-to-ascension/skills.ts. Hardcoded as
// an integer because the fork doesn't expose the SkillType enum on
// window. Position is stable — moving an existing entry would also
// invalidate the fork's save files. Update if the fork ever does.
const JTA_SKILL_TYPE_TRAVEL = 7;

const _w = /** @type {any} */ (window);   // JtA globals (set by the fork)
let _client = null;

// Active-region state
let _currentRegionId = null;
let _world = null;                          // From deserializeWorld in the substrate registry
let _isActive = false;                      // True when JtA is the current region's substrate

// Cached host state (kept up-to-date by event subscriptions)
let _hostCurrentMana = 100;
let _hostMaxMana = 100;
let _hostResetCount = 0;
let _lastAppliedResetCount = 0;             // How many resets we've applied to JtA

// Echo detection for two-way mana sync. After the bridge publishes a
// deduct/gain, the host's gameState:manaChanged echo carries exactly
// the value we predicted here; a manaChanged that DOESN'T match is an
// external pool change (another substrate spent mana, loops charged a
// cost, max-mana recompute) and gets pushed into JtA's energy.
// null ⇒ no prediction (treat the next manaChanged as external).
let _expectedPool = null;
const POOL_EPSILON = 0.001;

// True while the bridge itself is running doEnergyReset (host-reset
// propagation) — suppresses the fork's energy-reset callback so we
// don't report our own resets back to the host.
let _applyingHostReset = false;

// Polling
let _pollIntervalId = null;
let _lastSampledEnergy = null;              // JtA's energy at the last poll

// Per-loop completion tracking. Cleared on gameState:loopReset.
const _completedThisLoop = new Set();
// Whether the last jta:loadRegion loaded its zone completed (see
// _refreshStaleCompletedZone).
let _lastLoadCompleted = false;

// A playback on its way out: it does the zone's Travel task first. `{ exitName, playId, travelId }`, else null.
let _leaving = null;

// Per-visit fine-recording slice window (M4). The fork's performed-actions
// log (getCurrentRunActions) accumulates across a whole run — every region
// visit in the run appends to it. To slice ONE visit out we remember the
// log length at region entry; on exit the visit is [_visitRecordStartIndex
// .. now). Re-marked on every jta:loadRegion (a loop-reset retry snapshots
// the log to empty, so this resets to 0 with it). See _finalizeVisitRecording.
let _visitRecordStartIndex = 0;

// What the game does to its items (`_watchTheItems`), and the least energy it had when it did since the last sample.
let _itemsWatch = null;
let _connected = false; // the host hears the bridge
let _itemsKept = null; // () => {name: count}: what the bag will hold when the next loop begins
let _toldKept = null; // the last of those that Loops was told, as text
let _lowestEnergy = Infinity;

// Zone-locations (Phase 2). AP location names already reported this
// session — dedupes loop-reset replays and region revisits (location
// semantics = first full completion). Re-seeded from checkedLocations on
// every region load. Item names already reconciled into perk grants (or
// found to be non-perks) — each processed once. Both cleared on rules
// reload (a new world / fresh inventory).
const _reportedLocationNames = new Set();
const _processedItems = new Set();

// Own-vs-foreign perk origin (see perkOrigin.js). Memoized from staticData on
// first use, dropped on rules reload. null ⇒ not resolvable yet: every grant
// falls back to inventory reconciliation, which is the pre-origin behaviour.
let _ownPlacements = null;
// AdapterClient caches staticData from the first response and keeps returning
// it until a new response overwrites it, so after a rules reload the cache
// still describes the OLD world. Remember that object and refuse to build
// placements from it; each response is a fresh reference, so an incoming one
// compares unequal. (Same staleness trap the textAdventure bridge's
// ensureStaticData() sidesteps.)
let _staleStaticData = null;
// Item names an own-world location holds that grantPerk rejected (filler, the
// Victory item). Saves a PERKS scan on every completion of those tasks.
const _nonPerkItemNames = new Set();
// Prestige detection. doPrestige() wipes every perk and — like doEnergyReset —
// ends by firing the fork's energy-reset callback; there is no dedicated
// prestige callback, so the two are told apart by prestige_count.
let _lastPrestigeCount = null;

// Playback walkTo state: the exit to take once the current zone's
// Travel task completes. Zone completion itself is played by the
// game's OWN automation engine (user ruling 2026-07-05) — under the
// default 'activate' policy the bridge turns the engine on for the
// walk (restoring the previous mode after); under 'respect' it relies
// entirely on the player's automation configuration. Cleared on
// region load/exit.
//
// A walk targets an exit (_pendingWalkExit: taken when Travel completes) or
// one of the zone's AP locations (_pendingWalkLocation: the walk ends when
// that location is checked). At most one is set; a new walkTo replaces the
// old one. A completed Travel task leaves the zone as it always does, location
// walk or not (⚖ user 2026-10-11: no hold — a held zone whose target the
// automation never runs spends no energy, so its loop would never end).
const JTA_TASK_TYPE_TRAVEL = 1;      // zones.ts TaskType.Travel
const JTA_AUTOMATION_MODE_ALL = 0;   // simulation.ts AutomationMode.All
let _pendingWalkExit = null;
let _pendingWalkLocation = null;
let _walkPrevAutomationMode = null;  // mode to restore when the walk ends (null = we didn't change it)
let _walkPrevSkipBlocked = null;     // Skip/Pause on Block to restore when the walk ends (null = we didn't change it)
let _playbackAutomationPolicy = 'activate';   // 'activate' | 'respect' (host setting)

// Energy-bonus sync (host setting, default off). When on, JtA owns its
// max_energy and reports its native starting-energy bonus up to the shared
// pool (substrate:resourceBonus → the per-substrate maxMana accumulator),
// and the bridge stops pinning max_energy from the pool (syncs current
// energy only). When off, the legacy pin applies (max_energy pinned to
// host maxMana).
let _energyBonusSync = false;
let _lastReportedBonus = null;   // last starting-energy bonus pushed to the host

// Synthetic-task id allocation. The fork's injectSyntheticTask expects
// unique ids ≥ 10000 — and they must be STABLE across re-entries and
// reloads: the game's per-zone automation priorities are lists of task
// ids (persisted in the substrate save), so a player who prioritizes
// an exit-choice task must find the same id there next loop. Derive
// the id from (zone, exit index in the region's sidecar exit order):
// both are fixed for a given world. Zones < 100 exits apiece; current
// drivers map each zone to at most one region, so zone-scoping is
// collision-free.
function _syntheticExitTaskId(exitIndex) {
    const zone = typeof _world?.jtaZone === 'number' ? _world.jtaZone : 0;
    return SYNTHETIC_TASK_ID_BASE + zone * 100 + exitIndex;
}

// ────────────────────────────────────────────────────────────────
// Polling — mirror JtA energy drain into the shared pool
// ────────────────────────────────────────────────────────────────

// The fork LATCHES `is_in_energy_reset` the moment energy reaches 0
// (checkEnergyReset), and `updateGamestate()` returns early for as long
// as it is set — the game is frozen until `doAnyReset()` clears it. In
// managed mode nothing in the game clears it: only this bridge does, via
// _applyCatchUpResets(), and that fires only when the HOST's reset count
// advances. The host advances it when the shared pool hits 0, which
// needs drains, which need a running game.
//
// That is a closed loop, and _syncEnergyFromPool() can slam it shut: the
// pin pushes pool energy into the game unconditionally, including while
// the latch is set. Energy then reads > 0, so the game never drains to 0
// again, so the host never fires another reset, so nothing ever clears
// the latch. Observed as `jta-bot-walkto-exit` hanging ~1 run in 3 with
// inReset=true, energy 1e9, pool 1e9 and hostResets=2/2 — both sides
// believing they are square while the game sat frozen for 180s.
//
// Energy above zero WITH the latch set is unreachable through the game's
// own logic (the latch is set at exactly energy 0, and doAnyReset both
// refills and clears). Seeing it means an external pin masked the run's
// end, and only we can finish it. Require the state to persist for a
// beat so this cannot race the legitimate ordering (catch-up first, pin
// second) in the loopReset and loadRegion paths.
const LATCHED_RESET_BREAK_POLLS = 20;   // 20 x 50ms poll = 1s
let _latchedResetPolls = 0;

function _breakLatchedEnergyReset(fullState) {
    const latchedWithEnergy = fullState.isInEnergyReset === true
        && fullState.currentEnergy > 0;
    if (!latchedWithEnergy) {
        _latchedResetPolls = 0;
        return;
    }
    _latchedResetPolls += 1;
    if (_latchedResetPolls < LATCHED_RESET_BREAK_POLLS) return;
    _latchedResetPolls = 0;
    if (typeof _w.doEnergyReset !== 'function') {
        log('warn', 'game is latched in an energy reset and doEnergyReset is missing — cannot recover');
        return;
    }
    // Report it: the game's run genuinely ended (it did reach 0), the
    // host just never saw it because the pin hid the drain. Completing it
    // through the normal callback keeps the host's reset accounting and
    // the pool refill in step — hence NOT under _applyingHostReset.
    log('warn', 'breaking a latched energy reset (run ended while the pool pin held energy '
        + `above zero; energy=${Math.round(fullState.currentEnergy)}, pool=${Math.round(_hostCurrentMana)})`);
    _w.doEnergyReset();
}

// Run-end reporting. The fork latches `is_in_energy_reset` at every run
// end — energy reaching 0 (checkEnergyReset) AND the threshold "End Run"
// / no-viable-grind fallbacks (handleThresholdStall), which latch with
// energy still LEFT. That latch is the substrate's statement that its
// run is over, but the fork fires its energy-reset callback only from
// doEnergyReset, so a latched-but-not-yet-reset game reports nothing.
//
// The host is the sole reset authority, and it decides on the pool
// reaching 0. Two ways that signal never arrives on its own:
//   - the pool still holds something when the fork hits 0 (the two
//     numbers refill from different places — the fork's doAnyReset uses
//     its own max_energy, the host refills to maxMana, and in bonus-sync
//     mode the bonus reconciling them is reported a poll later), and the
//     frozen game can produce no further drain to close the gap;
//   - a threshold End Run, where the drain to 0 never happens at all.
// Either way the run end is real and only we can see it, so report it on
// the same generic channel a game-initiated reset uses and let the host
// fire the loop reset. We do NOT run doEnergyReset ourselves and do NOT
// touch _lastAppliedResetCount: the host's reset lands as a normal
// gameState:loopReset and its catch-up applies the reset that clears the
// latch, which keeps the host the sole reset authority.
//
// The router already guards the common race (pool and energy hitting 0
// together): a report carrying a hostResetCount the host has already
// passed is dropped as covered. Reported once per latch — re-armed when
// the latch clears — and gated exactly like the drain mirroring, since a
// region that doesn't mirror drains has no host reset authority to
// appeal to.
let _latchRunEndReported = false;

function _reportRunEndIfLatched(fullState) {
    if (fullState.isInEnergyReset !== true) {
        _latchRunEndReported = false;
        return;
    }
    if (_latchRunEndReported) return;
    if (!_client || !_world?.manaEnabled) return;
    _latchRunEndReported = true;
    log('debug', 'fork latched in an energy reset — reporting the run end to the host '
        + `(energy=${Math.round(fullState.currentEnergy)}, pool=${Math.round(_hostCurrentMana)}, `
        + `hostResets=${_hostResetCount}/${_lastAppliedResetCount})`);
    _client.publishEventBus('substrate:resourceReset', {
        substrateId: 'jta',
        resource: 'mana',
        hostResetCount: _hostResetCount,
    });
}

// Walk-stall watchdog. A walkTo that stops advancing produces no output
// at all — the bridge logs only on transitions, so a frozen zone reads
// exactly like a working one, and diagnosing the deadlock above meant
// adding instrumentation after the fact. One warning per stalled walk
// keeps that from being invisible again, without the noise of a
// heartbeat: the poll runs at 50ms.
const WALK_STALL_WARN_MS = 30000;
let _walkStallSince = 0;
let _walkStallWarned = false;

function _walkStallDiagnostic(fullState) {
    if (!_walkInFlight()) {
        _walkStallSince = 0;
        _walkStallWarned = false;
        return;
    }
    const now = Date.now();
    if (_walkStallSince === 0) {
        _walkStallSince = now;
        return;
    }
    if (_walkStallWarned || now - _walkStallSince < WALK_STALL_WARN_MS) return;
    _walkStallWarned = true;
    const automationMode = typeof _w.getAutomationMode === 'function'
        ? _w.getAutomationMode() : 'n/a';
    log('warn', `walk to ${_walkTargetLabel()} has not completed in `
        + `${Math.round((now - _walkStallSince) / 1000)}s — `
        + `energy=${Math.round(fullState.currentEnergy)}/${Math.round(fullState.maxEnergy)} `
        + `zone=${fullState.currentZone} active=${fullState.activeTaskId ?? 'idle'} `
        + `autoMode=${automationMode} inReset=${fullState.isInEnergyReset} `
        + `resets=${fullState.energyResetCount} pool=${Math.round(_hostCurrentMana)} `
        + `hostResets=${_hostResetCount}/${_lastAppliedResetCount}`);
}

function _startPolling() {
    if (_pollIntervalId !== null) return;
    _pollIntervalId = setInterval(_pollTick, POLL_INTERVAL_MS);
}

function _stopPolling() {
    if (_pollIntervalId !== null) {
        clearInterval(_pollIntervalId);
        _pollIntervalId = null;
    }
}

/** Tell Loops what the game did to its items since the last time. */
function _tellItems() {
    const changes = _itemsWatch?.take();
    const kept = _keptNews();
    if ((changes || kept) && _client) _client.publishEventBus('substrate:itemsChanged', { substrateId: 'jta', ...(changes ? { changes } : {}), ...(kept ? { kept } : {}) });
}

/** What the bag will hold when the next loop begins, if Loops does not know that yet; else null. */
function _keptNews() {
    const kept = _itemsKept?.() ?? null;
    const text = JSON.stringify(kept);
    if (!_connected || !kept || text === _toldKept) return null;
    _toldKept = text;
    return kept;
}

/** Tell Loops that alone: while the room is closed, no change belongs to a visit. */
function _tellKept() {
    const kept = _keptNews();
    if (kept) _client.publishEventBus('substrate:itemsChanged', { substrateId: 'jta', kept });
}

/** The game's items, watched (itemsWatch.js). The page's own module, by the page's own URL, so it is the running game. */
async function _watchTheItems() {
    try {
        const game = await import('../journey-to-ascension/build/game.js');
        const nameOf = (type) => _w.getAllItems?.().find((i) => i.type === type)?.name ?? String(type);
        _itemsWatch = watchItems({
            items: () => game.GAMESTATE?.items,
            nameOf,
            beforeChange: () => { _lowestEnergy = Math.min(_lowestEnergy, _w.getFullState?.().currentEnergy ?? Infinity); },
        });
        // The game's own rule for a new loop, asked for every item: it can also give some that the player doesn't hold.
        const { calcItemsKeptOnEnergyReset } = await import('../journey-to-ascension/build/simulation.js');
        _itemsKept = () => Object.fromEntries((_w.getAllItems?.() ?? [])
            .map((i) => [i.name, calcItemsKeptOnEnergyReset(i.type, game.GAMESTATE?.items?.get(i.type) ?? 0)])
            .filter(([, count]) => count > 0));
        _tellKept();
    } catch (e) {
        log('warn', 'the items cannot be watched: Loops counts none of them', e);
    }
}

function _pollTick() {
    if (!_isActive) return;
    if (typeof _w.getFullState !== 'function') return;

    const fullState = _w.getFullState();
    const currentEnergy = fullState.currentEnergy;
    _breakLatchedEnergyReset(fullState);
    _walkStallDiagnostic(fullState);

    // Report JtA's native starting-energy bonus up to the shared pool
    // (independent of the per-tick drain mirroring below).
    _reportStartingEnergyBonusIfChanged(fullState);
    _tellItems();

    _keepTravelling(fullState);

    if (!_mirrorEnergyChange(currentEnergy)) return;

    // AFTER the drain mirroring above, deliberately: the run's last drain
    // has to reach the host first, so a pool that empties in the same beat
    // fires the reset on its own and this report is dropped as covered
    // (instead of firing a second reset against an already-refilled pool).
    _reportRunEndIfLatched(fullState);
}

/**
 * The app's count of the loop the game is in. After a restart of its own the game is in the next loop already, before it hears the
 * app's reset; what it spends there is owed in that loop.
 */
function _loopOfTheGame() {
    return _hostResetCount + (_lastAppliedResetCount > _hostResetCount ? 1 : 0);
}

// Mirror the energy change since the last reading into the shared pool and
// make this reading the new baseline, so no change is counted twice. False
// when there was no baseline yet.
function _mirrorEnergyChange(currentEnergy) {
    if (_lastSampledEnergy === null) {
        _lastSampledEnergy = currentEnergy;
        return false;
    }
    const delta = _lastSampledEnergy - currentEnergy;
    // Mirror energy changes into the shared pool only when this region
    // opts in (matches the maze / textAdventure pattern of gating on
    // world.manaEnabled). Does NOT also check loopModeActive — the
    // loop queue isn't wired to drive JtA yet. Both directions:
    // drains deduct from the pool, gains (energy items, perk refills)
    // add to it — NOT clamped: maxMana is the loop's STARTING mana (and
    // the mana-bar max), not a ceiling; the pool may exceed it.
    if (delta !== 0 && _client && _world?.manaEnabled) {
        if (delta > 0) {
            if (_expectedPool !== null) _expectedPool = Math.max(0, _expectedPool - delta);
        } else {
            // No clamp: maxMana is the loop's STARTING mana, not a
            // ceiling — the pool may grow beyond it.
            if (_expectedPool !== null) _expectedPool = _expectedPool - delta;
        }
        // Generic channel event: negative amount drains the pool,
        // positive mirrors a gain. delta is energy SPENT, so the
        // channel amount is its negation.
        _client.publishEventBus('substrate:resourceDelta', {
            substrateId: 'jta',
            resource: 'mana',
            amount: -delta,
            hostResetCount: _loopOfTheGame(),
            // How low it was before an item gave some back. A sum of 0 isn't sent; this then goes with the next one.
            lowest: Math.min(0, Math.min(_lowestEnergy, currentEnergy) - _lastSampledEnergy),
        });
    }
    if (delta !== 0) _lowestEnergy = Infinity;
    _lastSampledEnergy = currentEnergy;
    return true;
}

// One last reading before a playback leaves the room (⚖ the maintainer
// 2026-12-26): leaving stops the poll, so what an item used as the last step
// gave would never reach the pool. The mirroring alone, nothing else of a
// poll. A drain that would empty the pool is left out, as it was before: it
// would start a new loop, and the move sent right after it would then take
// the player out of the start region.
function _mirrorEnergyBeforeLeaving() {
    if (!_isActive || _lastSampledEnergy === null) return;
    if (typeof _w.getFullState !== 'function') return;
    const { currentEnergy } = _w.getFullState();
    const pool = _expectedPool ?? _hostCurrentMana;
    if (currentEnergy < _lastSampledEnergy
        && pool - (_lastSampledEnergy - currentEnergy) <= POOL_EPSILON) return;
    _mirrorEnergyChange(currentEnergy);
}

// ────────────────────────────────────────────────────────────────
// Activation sync — apply catch-up resets, sync energy from pool
// ────────────────────────────────────────────────────────────────

function _applyCatchUpResets() {
    // A host reset count BELOW what we've already applied means the
    // host started a new world (rules reload zeroes loopResetCount via
    // gameState.reset()) while this bridge kept living — re-baseline
    // so the next real loop reset computes a sane delta instead of a
    // negative one that silently skips the catch-up.
    if (_lastAppliedResetCount > _hostResetCount) {
        _lastAppliedResetCount = _hostResetCount;
    }
    const delta = _hostResetCount - _lastAppliedResetCount;
    if (delta <= 0) {
        _lastAppliedResetCount = _hostResetCount;
        return;
    }
    if (typeof _w.doEnergyReset !== 'function') {
        log('warn', 'doEnergyReset hook missing; cannot apply catch-up resets');
        _lastAppliedResetCount = _hostResetCount;
        return;
    }
    // Flag so the fork's energy-reset callback (which fires at the end
    // of every doEnergyReset) doesn't report our own resets back to
    // the host as game-initiated ones.
    _applyingHostReset = true;
    try {
        for (let i = 0; i < delta; i++) {
            _w.doEnergyReset();
        }
    } finally {
        _applyingHostReset = false;
    }
    _lastAppliedResetCount = _hostResetCount;
    _noteSavedLoop(); // doEnergyReset has saved
    // Note: not necessarily zone 0 afterwards — Minor Time Compression's
    // skipFreeZones can advance past free zones during the reset.
    log('debug', `applied ${delta} catch-up reset(s)`);
}

// True while the fork is latched in an energy reset (run over, game
// frozen). Fail-open: a fork without getFullState reads as not latched,
// so the pin behaves exactly as it did before this guard existed.
function _isLatchedInEnergyReset() {
    if (typeof _w.getFullState !== 'function') return false;
    return _w.getFullState().isInEnergyReset === true;
}

function _syncEnergyFromPool() {
    if (typeof _w.setEnergy !== 'function') return;
    // NEVER raise energy while the fork is latched. The latch means the
    // run ended (energy reached 0, or a threshold End Run); the host
    // decides that a loop reset is due by watching the pool drain, and
    // the game is frozen until the resulting catch-up runs doEnergyReset.
    // Pinning here would hide the run's end from the only party that can
    // end it — the deadlock this guard exists to prevent (see
    // _breakLatchedEnergyReset above, and the run-end report in the poll
    // that gets the host to fire the reset).
    //
    // The declined pool value is DROPPED, not deferred: the resync point
    // is the catch-up-then-pin ordering after the host's reset, and that
    // pin carries the REFILLED pool — a stale pre-reset value applied
    // afterwards would overwrite the refill. The bookkeeping below is
    // skipped for the same reason: writing _lastSampledEnergy = pool
    // while the game actually sits at 0 would make the next poll publish
    // a fabricated drain of the whole difference.
    if (_isLatchedInEnergyReset()) {
        log('debug', `declining the energy pin: fork is latched in an energy reset (pool=${Math.round(_hostCurrentMana)})`);
        return;
    }
    if (_energyBonusSync) {
        // JtA owns its max_energy in bonus-sync mode; sync CURRENT energy
        // only (the max param is optional). Pinning max here would fight
        // JtA's own starting-energy growth and form a feedback loop with
        // the bonus we report back up.
        _w.setEnergy(_hostCurrentMana);
    } else {
        // Legacy pin: max_energy tracks the shared pool's max.
        _w.setEnergy(_hostCurrentMana, _hostMaxMana);
    }
    _lastSampledEnergy = _hostCurrentMana;
    _lowestEnergy = Infinity;
    _expectedPool = _hostCurrentMana;
}

// Push JtA's native starting-energy bonus (Energetic Memory + EnergySpell
// + Divine Supremacy + Energized, tracked by the fork's
// jta_starting_energy_bonus accumulator) up to the shared pool, but only
// when bonus-sync is on and the value actually changed. gameState sums
// per-substrate bonuses into maxMana.
function _reportStartingEnergyBonusIfChanged(fullState) {
    if (!_energyBonusSync || !_client) return;
    const bonus = fullState.jtaStartingEnergyBonus;
    if (typeof bonus !== 'number') return;
    if (_lastReportedBonus !== null
        && Math.abs(bonus - _lastReportedBonus) <= POOL_EPSILON) return;
    _lastReportedBonus = bonus;
    _client.publishEventBus('substrate:resourceBonus', {
        substrateId: 'jta',
        resource: 'mana',
        bonus,
    });
}

// ────────────────────────────────────────────────────────────────
// Region loading + exit handling
// ────────────────────────────────────────────────────────────────

/**
 * Look up the current region's exits from the sidecar's
 * playable_payload.exits (delivered as `_world.exits` after
 * deserializeWorld converted the array into a Map<exitName, exit>).
 * The bridge's consumers want an array, so we materialize the Map's
 * values here. Sidecar exits carry a directional `side` (N/E/S/W)
 * that AP region-graph exits don't, which is why we prefer the
 * sidecar source over staticData.regions.
 *
 * Expected per-exit shape (a subset of the procgen sidecar format):
 *   { exit_id, exitName, targetRegion, side?, isBackExit?, isTeleporter? }
 */
function _getRegionExits() {
    if (!_world) {
        log('warn', '_getRegionExits: no _world (jta:loadRegion not yet handled)');
        return [];
    }
    const exits = _world.exits;
    if (exits instanceof Map) {
        return [...exits.values()];
    }
    if (Array.isArray(exits)) {
        return exits;
    }
    log('warn', `_getRegionExits: _world.exits is neither Map nor Array; type=${typeof exits}`);
    return [];
}

// Current length of the fork's performed-actions log (0 if the hook is
// unavailable). getCurrentRunActions returns a copy — we only read .length.
function _currentRunActionsLength() {
    try {
        return (typeof _w.getCurrentRunActions === 'function'
            ? _w.getCurrentRunActions()?.length : 0) ?? 0;
    } catch (e) {
        return 0;
    }
}

// Slice the current region visit out of the fork's performed-actions log and
// publish it host-ward as a jta:visitRecording BEFORE the caller's
// user:regionMove. The departure trigger (the Travel task for a single-exit /
// first-traversal region, or the synthetic exit-choice task for a multi-exit
// region) is the LAST recorded action: onFullyFinishTask records the rep via
// applyFinishTaskRepEffects and only THEN fires the callback that reaches
// here, so at this point the departing action is already in the log. We drop
// it — like maze/TA exclude the departing move — leaving only the visit's
// interior content; loops re-issues the departure from departureExitId on
// replay. A same-region reset retry snapshots the log to empty, in which case
// full.length < _visitRecordStartIndex and we publish an empty slice (loops
// discards a reset visit anyway).
function _finalizeVisitRecording(departureExitId) {
    if (!_client) return;
    let actions = [];
    try {
        if (typeof _w.getCurrentRunActions === 'function') {
            const full = _w.getCurrentRunActions();
            if (Array.isArray(full) && full.length >= _visitRecordStartIndex) {
                actions = full.slice(_visitRecordStartIndex);
                if (actions.length > 0) actions = actions.slice(0, -1);
            }
        }
    } catch (e) {
        log('warn', 'visit recording slice failed', e);
        actions = [];
    }
    // publishEventBus + the subsequent publishEventDispatcher share one
    // postMessage channel, so the host stores this before it handles the
    // regionMove (the stash-before-regionMove ordering guarantee).
    _client.publishEventBus('jta:visitRecording', {
        region: _currentRegionId,
        departureExitId: departureExitId ?? null,
        actions,
    });
}

function _dispatchRegionMove(targetRegion, exitName) {
    if (!_client) return;
    _tellItems();
    // Finalize + stash the visit recording BEFORE the regionMove crosses the
    // boundary — the loops Record-exit wake pulls it when the move lands.
    _finalizeVisitRecording(exitName);
    _client.publishEventDispatcher('user:regionMove', {
        sourceRegion: _currentRegionId,
        targetRegion,
        exitName: exitName ?? null,
    }, { initialTarget: 'bottom' });
}

const SIDE_LABEL = { N: 'North', E: 'East', S: 'South', W: 'West' };

function _exitLabel(exit) {
    const target = exit?.targetRegion;
    const side = exit?.side;
    if (side && SIDE_LABEL[side] && target) return `Go ${SIDE_LABEL[side]} (to ${target})`;
    if (side && SIDE_LABEL[side]) return `Go ${SIDE_LABEL[side]}`;
    if (target) return `Take exit: ${exit?.exitName ?? '?'} (to ${target})`;
    return `Take exit: ${exit?.exitName ?? '?'}`;
}

/**
 * Inject one synthetic exit-choice task per exit. `free: true` makes
 * the fork's calcEnergyDrainPerTick return 0 for these (cost_multiplier
 * alone is not enough — the first tick still drains the per-zone amount
 * before the rep finishes). `skills: [Travel]` grants Travel XP on
 * completion and also avoids the empty-skills NaN in tooltips.
 */
function _injectExitTasks(exits) {
    if (typeof _w.injectSyntheticTask !== 'function') {
        log('warn', 'injectSyntheticTask hook missing; exit tasks not injected');
        return;
    }
    // A dataset world's skill table is its own — take the travel skill from
    // its roles instead of vanilla's fixed enum position.
    const travelSkill = _world?.jta_dataset?.roles?.travel_skill ?? JTA_SKILL_TYPE_TRAVEL;
    exits.forEach((exit, index) => {
        _w.injectSyntheticTask(
            {
                id: _syntheticExitTaskId(index),
                name: _exitLabel(exit),
                costMultiplier: 0,
                free: true,
                skills: [travelSkill],
            },
            () => {
                _dispatchRegionMove(exit.targetRegion ?? null, exit.exitName);
            },
        );
    });
}

// dataset_id the bridge has successfully applied via window.loadGameData.
// The fork hook is idempotent per dataset_id, so this is an optimization +
// the plan §3.2 "differs from the loaded one" guard, not a correctness gate.
let _loadedDatasetId = null;
let _putNormalContentBack = null; // normalContent.js

// Since the last entry: the items other games gave while the room was closed, those of this loop only, and the resets that ran at
// a gift (_handleItemGranted). An entry that loads another dataset loads another state, which has had neither.
let _giftsOutside = [];
let _resetsAtGifts = 0;
let _worldEntered = false; // a room of the loaded world has been entered
const _giftsHad = new Set(); // the host's numbers: a gift can be told twice while the page comes up
// Those in the bag that the host still keeps: in the run itself, so whenever the game saves the bag, their numbers are saved with
// it, and a page that comes up again doesn't put them in twice.
let _game = null; // its module: the run is another object after a change of content
const _inBag = ({ id }) => id !== undefined && !!_game?.GAMESTATE.host_gifts?.includes(id);
function _markInBag({ id }) { if (id !== undefined && _game) (_game.GAMESTATE.host_gifts ??= []).push(id); }
let _giftsEarly = []; // told before the host's state (null: it is known)

// The loop that each content's saved run is in, since this world was loaded ('' = the normal content). Raised only once the game
// has saved. The host keeps a copy for when the page goes away (⚖ the maintainer 2026-12-28).
const _savedLoops = new Map();
const _content = () => _w.getLoadedDatasetId?.() ?? '';
function _noteSavedLoop() {
    _savedLoops.set(_content(), _lastAppliedResetCount);
    _client?.publishEventBus('jta:savedLoop', { content: _content(), loop: _lastAppliedResetCount });
}

/**
 * Apply the region world's synthetic dataset (resolved host-side by the
 * procgenPlayer warehouse: `jta_dataset` = the full document). Returns
 * false when the region must NOT be loaded: an unresolved ref, a missing
 * fork hook, or a rejected dataset all mean the fork's tables would not
 * match the region's locations/patches. Errors are surfaced, not
 * swallowed (plan §3.2).
 */
function _applyWorldDataset(world) {
    const ds = world?.jta_dataset;
    if (!ds) {
        if (world?.jta_dataset_ref) {
            log('error', `region references dataset '${world.jta_dataset_ref.dataset_id}' `
                + 'but the host did not resolve it — refusing to load the region');
            return false;
        }
        return _backToNormalContent();
    }
    if (_loadedDatasetId === ds.dataset_id) return true;
    if (typeof _w.loadGameData !== 'function') {
        log('error', `world carries dataset '${ds.dataset_id}' but the fork has no `
            + 'loadGameData hook (needs Fork 1.7+)');
        return false;
    }
    const res = _w.loadGameData(ds);
    if (!res?.ok) {
        log('error', `loadGameData('${ds.dataset_id}') failed:`, res?.errors ?? res);
        return false;
    }
    _loadedDatasetId = ds.dataset_id;
    log('info', `dataset '${ds.dataset_id}' applied (${ds.zones?.length} zones)`);
    return true;
}

/**
 * A world without content of its own. Only what this bridge loaded for the world before is taken back: a dataset the player
 * imported by hand stays (the same content by hand can't be told apart). False when the normal content can't be had.
 */
function _backToNormalContent() {
    if (_loadedDatasetId === null || _w.getLoadedDatasetId?.() !== _loadedDatasetId) return true;
    if (!_putNormalContentBack) {
        log('error', `the game still has dataset '${_loadedDatasetId}' and its normal content was not remembered`);
        return false;
    }
    _putNormalContentBack(_w);
    log('info', `dataset '${_loadedDatasetId}' taken back: the game has its normal content`);
    _loadedDatasetId = null;
    return true;
}

function _handleLoadRegion(payload) {
    if (!payload || !payload.region_id) {
        log('warn', 'jta:loadRegion with no region_id', payload);
        return;
    }
    const regionId = payload.region_id;
    const world = payload.world ?? {};
    const jtaZone = world.jtaZone;
    if (typeof jtaZone !== 'number') {
        log('warn', `jta:loadRegion for ${regionId} has no jtaZone in world`, world);
        return;
    }

    // Synthetic dataset application (Phase 5d, plan §3.2). Runs FIRST:
    // loadGameData swaps the content tables and re-initializes GAMESTATE
    // against the dataset-keyed save slot, so everything below — catch-up
    // resets, energy sync, loadZone, and crucially _applyTaskPatches (Pass-B
    // costs + grant suppression apply to the DATASET's tasks) — must operate
    // on the post-swap state. Refusing the region on failure beats silently
    // playing vanilla tables against dataset locations.
    const loadedBefore = _loadedDatasetId;
    if (!_applyWorldDataset(world)) return;
    const giftsAgain = _loadedDatasetId === loadedBefore ? [] : _giftsOutside;
    // Its own resets are owed, not those of the content before it. One not played in this world yet has no number.
    if (_loadedDatasetId !== loadedBefore) _lastAppliedResetCount = _savedLoops.get(_content()) ?? _lastAppliedResetCount - _resetsAtGifts;
    const giftsIn = _giftsOutside;
    _giftsOutside = [];
    _resetsAtGifts = 0;

    // Clear any synthetic tasks left over from a previous region. An
    // in-flight playback walk is cleared only when this is a DIFFERENT
    // region: a same-region reload is the loop-reset retry case (pool
    // emptied mid-walk, reset landed us back here) and the walk toward
    // this region's exit is still valid — clearing it would race
    // loops' parked-action re-dispatch against this handler.
    if (typeof _w.clearSyntheticTasks === 'function') {
        _w.clearSyntheticTasks();
    }
    if (regionId !== _currentRegionId) {
        _clearPendingWalk('loadRegion:different-region');
    }
    // Defensive: a Playback instant pump belongs to the visit we're leaving;
    // stop it before loading a new region (the replay driver normally stops it
    // on completion, but a mid-replay reset/interrupt could leave it running).
    _stopInstantPump();
    _leaving = null;

    // Apply any loop resets the host fired while we were inactive,
    // then push the host pool's current/max into JtA.
    //
    // The catch-up runs BEFORE the _completedThisLoop read below, and that
    // order is deliberate: loadZone({completed:true}) marks every task
    // reps=max_reps for free, so honoring a PRE-reset completion after a
    // reset applied would hand the player a zone the reset just wiped.
    // Today the read can't see a stale completion anyway — the
    // gameState:loopReset subscriber bumps _hostResetCount and clears
    // _completedThisLoop in the same handler, so a pending delta always
    // comes with an already-cleared set — but that is an invariant of how
    // those two lines sit together, not something the type system holds.
    // The tripwire below makes a future refactor that splits them say so
    // instead of silently granting free zones.
    const _pendingResetDelta = _hostResetCount - _lastAppliedResetCount;
    if (_pendingResetDelta > 0 && _completedThisLoop.has(regionId)) {
        log('warn', `catch-up reset(s) pending (${_pendingResetDelta}) while `
            + `${regionId} is still marked completed-this-loop. The catch-up does `
            + 'NOT clear that set (the loopReset subscriber does), so the read below '
            + 'is about to grant a zone the reset just wiped. Regression: whoever '
            + 'bumps _hostResetCount must clear _completedThisLoop with it.');
    }
    _applyCatchUpResets();
    giftsAgain.filter((gift) => !_inBag(gift)).forEach(_putGift);
    _syncEnergyFromPool();

    const completed = _completedThisLoop.has(regionId);
    _lastLoadCompleted = completed;
    if (typeof _w.loadZone === 'function') {
        const res = _w.loadZone(jtaZone, { completed });
        if (!res?.success) {
            log('warn', `loadZone(${jtaZone}) failed:`, res?.error);
        }
    }

    _currentRegionId = regionId;
    _world = world;
    _isActive = true;
    _worldEntered = true;
    // Baseline the poll against the fork's ACTUAL energy, not the pool.
    // They are the same number whenever the pin above applied (it just
    // wrote one into the other), but the pin DECLINES while the fork is
    // latched — and baselining to the pool there would make the very next
    // poll read the gap as a drain and publish mana the game never spent.
    _lowestEnergy = Infinity;
    _itemsWatch?.forget(); // what the last room did on the way out is no change of this visit
    _lastSampledEnergy = typeof _w.getFullState === 'function'
        ? _w.getFullState().currentEnergy
        : _hostCurrentMana;
    // Force the next poll to re-report our starting-energy bonus (the host
    // may have been reset — losing our bonus — while we were inactive).
    _lastReportedBonus = null;

    // Zone-locations (Phase 2): suppress this zone's local perk grants
    // (perk → Count) BEFORE the game can complete any perk-task, re-seed
    // the location-check dedupe from already-checked locations, and grant
    // any foreign perks already received as AP items (own-world perks are
    // granted by their task's completion callback). No-ops when the payload
    // carries no ap_locations/task_patches (base scope).
    _applyTaskPatches();
    _reseedReportedLocations();
    // After the reseed, so already-checked perk tasks are retired immediately.
    _syncPerkCategoryTaskIds();
    _reconcilePerksFromInventory();

    // Defensive: if static data isn't cached yet (e.g. the initial
    // post-connect request fired before rules were loaded and no
    // stateManager:rulesLoaded has arrived since), kick off another
    // request now. We don't await — the next exit lookup picks up
    // the populated cache.
    if (!_client?.getStaticData?.()) {
        _client?.requestStaticData?.();
    }
    // Starting items are applied to the worker before this iframe
    // subscribed, so the cached snapshot the reconcile above read may
    // predate them. Request a fresh, worker-pinged snapshot: its
    // snapshotUpdated re-runs the perk reconciliation with the real
    // inventory (same path a mid-play item receipt uses).
    _client?.requestStateSnapshot?.();

    // On re-entry to a completed region, inject exit tasks so the
    // player has something to click (the Travel task is already done).
    if (completed) {
        const exits = _getRegionExits();
        if (exits.length === 0) {
            log('warn', `Completed region ${regionId} has no exits`);
        } else {
            _injectExitTasks(exits);
        }
    }
    // For first-traversal regions: nothing to inject — the player
    // works through the zone normally; the Travel-task callback below
    // handles the exit choice when the zone's Travel task completes.

    // Mark the performed-actions log index for this visit's recording slice
    // (M4). After all catch-up resets and perk reconciliation, before the
    // clock resumes: any log entries so far belong to prior visits in this
    // run (or were snapshotted away by a reset), so the visit records from
    // here forward. Nothing appends synchronously during loadRegion — the
    // first task rep lands on a later tick.
    _visitRecordStartIndex = _currentRunActionsLength();
    _confirmGifts(giftsIn);
    _noteSavedLoop();

    // Entering a jta region resumes the game clock (paused since boot
    // or since the last region exit).
    if (typeof _w.resumeGameLoop === 'function') _w.resumeGameLoop();
    // A walk that survived a same-region reload needs the automation
    // engine re-armed (the catch-up reset may have been a prestige,
    // which zeroes automation_mode).
    if (_walkInFlight()) _armWalkAutomation();
    _startPolling();
    log('debug', `loaded region ${regionId} (zone ${jtaZone}, completed=${completed})`);
}

// ────────────────────────────────────────────────────────────────
// Zone-locations (Phase 2) — AP location checks + perk grants
// ────────────────────────────────────────────────────────────────

/**
 * Resolve a JtA task id to its AP *location name* via the region
 * payload's ap_locations map (task id → `${region_id}__${id}`, the
 * compileRegionGraph name). Returns null for tasks with no mapping
 * (synthetic exit tasks, SBtV-excluded tasks, or a base-scope region).
 */
function _resolveLocationName(taskId) {
    const map = _world?.ap_locations;
    if (!map) return null;
    const name = map[taskId];
    return (typeof name === 'string' && name.length > 0) ? name : null;
}

/**
 * Registered as the fork's task-completion callback: fires for EVERY full
 * task completion (reps == max_reps). Reports the matching AP location as
 * a check. Synthetic exit tasks and SBtV-excluded tasks have no
 * ap_locations entry and are skipped; deduped so loop-reset replays and
 * revisits report a location once (first-full-completion semantics).
 */
function _handleTaskCompleted(task) {
    if (!task || task.synthetic) return;
    const locationName = _resolveLocationName(task.id);
    if (locationName === null) return;
    // Before the check dedupe: a re-completion checks no new location, but it
    // is exactly what re-grants an own-world perk a prestige wiped.
    _grantOwnPerkForLocation(locationName);
    if (_reportedLocationNames.has(locationName)) return;
    _reportedLocationNames.add(locationName);
    if (!_client) return;
    _client.publishEventDispatcher('user:locationCheck', {
        locationName,
        regionName: _currentRegionId,
        originator: 'jtaSubstrate',
        reportedByGame: true, // the game completed the task: physical, never logic-gated (client/core/checkGate.js)
    }, { initialTarget: 'bottom' });
    log('debug', `task ${task.id} (${task.name}) -> user:locationCheck (${locationName})`);
    if (_pendingWalkLocation === locationName) _clearPendingWalk('target checked');
    // The check has landed: this perk task no longer needs perk-category
    // treatment, so automation stops prioritizing it every run.
    _syncPerkCategoryTaskIds();
}

/**
 * Re-seed the location-check dedupe from the host's already-checked
 * locations for THIS region, so a re-completed task (loop-reset replay,
 * revisit) never re-dispatches a check that already landed.
 */
function _reseedReportedLocations() {
    _reportedLocationNames.clear();
    const map = _world?.ap_locations;
    if (!map) return;
    const checked = new Set(_client?.getStateSnapshot?.()?.checkedLocations ?? []);
    for (const locName of Object.values(map)) {
        if (checked.has(locName)) _reportedLocationNames.add(locName);
    }
}

/**
 * Tell the fork which suppressed perk tasks its automation must still judge
 * as unearned-perk tasks.
 *
 * Grant suppression patches a perk task's `perk` → the Count sentinel. But
 * BOTH of the fork's categorizers gate on `def.perk != Count && !hasPerk(...)`,
 * so suppression silently (a) drops the task into the `other` energy-threshold
 * category, whose energy-per-level metric perk tasks fail BY DESIGN — their
 * xp_mult is deliberately tiny because the perk is the reward — and (b) demotes
 * it out of the cheapest-first auto-fill "perk" priority band. Automation then
 * refuses the task at ANY cost, so its AP location is never checked. The
 * `!hasPerk` half bites too: in a multiworld the perk item routinely arrives
 * before its task is done.
 *
 * The set is the forced perk-category union defined in perkOrigin.js —
 * NATIVE perk tasks (the region's `perk` suppression patches) ∪ perk
 * HOLDERS (tasks whose own AP location holds a perk item, per the post-fill
 * placements) — restricted to tasks whose AP location is not yet checked;
 * an id is retired once its check lands, so a finished task stops being
 * prioritized every run. The holder leg is what keeps a perk milestone the
 * fill placed on a NON-perk task out of the `other` category, whose
 * cost-invariant energy-per-level metric would otherwise refuse it at any
 * cost. The Pass-B solver and the jta-stats model apply the same union —
 * keep the three in sync through perkOrigin.js, never by re-implementing.
 *
 * Placements resolve lazily from staticData: until they do, the set is
 * native-only, and the next snapshotUpdated sync (which follows every
 * region load's snapshot request) widens it. Dormant in base scope (no
 * task_patches AND no ap_locations).
 */
function _syncPerkCategoryTaskIds() {
    if (typeof _w.setPerkCategoryTaskIds !== 'function') return;
    const patches = Array.isArray(_world?.task_patches) ? _world.task_patches : [];
    const apLocations = _world?.ap_locations;
    const hasApLocations = apLocations && typeof apLocations === 'object'
        && Object.keys(apLocations).length > 0;
    if (patches.length === 0 && !hasApLocations) return;
    // Native leg: perk-suppression patches are exactly the ones carrying a
    // `perk` field.
    const nativeIds = patches
        .filter((p) => p != null && Object.prototype.hasOwnProperty.call(p, 'perk'))
        .map((p) => p.id);
    // Holder leg (own placements resolve lazily; null until staticData lands).
    let holderIds = [];
    const own = hasApLocations ? _ensureOwnPlacements() : null;
    if (own) {
        holderIds = perkHolderTaskIds({
            apLocations,
            // ownPlacements values are bare item names, already player-filtered.
            itemAtLocation: (name) => own.byLocation.get(name),
            perkNames: _activePerkNameSet(),
        });
    }
    const ids = [];
    for (const id of forcedPerkCategoryIds(nativeIds, holderIds)) {
        const locationName = _resolveLocationName(id);
        if (locationName !== null && _reportedLocationNames.has(locationName)) continue;
        ids.push(id);
    }
    try {
        _w.setPerkCategoryTaskIds(ids);
    } catch (err) {
        log('error', 'setPerkCategoryTaskIds threw:', err);
    }
}

// The active data source's perk item names (dataset's when this world carries
// one, vanilla snapshot's otherwise), memoized on the dataset document
// identity — _world changes per region, the document rides every region.
let _perkNameSetSource = null;
let _perkNameSet = null;
function _activePerkNameSet() {
    const dataset = _world?.jta_dataset ?? null;
    if (!_perkNameSet || _perkNameSetSource !== dataset) {
        _perkNameSet = new Set(activePerkItemNames(dataset));
        _perkNameSetSource = dataset;
    }
    return _perkNameSet;
}

/**
 * Resolve (and memoize) which item sits on each of the player's own locations,
 * from the post-fill placement in staticData. Returns null while staticData is
 * unavailable — callers then fall back to origin-blind reconciliation.
 */
function _ensureOwnPlacements() {
    if (_ownPlacements) return _ownPlacements;
    const staticData = _client?.getStaticData?.();
    if (!staticData) return null;
    // Two staleness guards, because a rules reload leaves the AdapterClient
    // cache describing the old world: skip the exact object we saw at reload,
    // and skip any staticData whose locations don't cover this region's — a
    // response that raced the host's own cache update is a fresh object with
    // stale content, and memoizing it would misclassify every perk.
    if (staticData === _staleStaticData) return null;
    if (!staticDataMatchesRegion(staticData, _world?.ap_locations)) return null;
    _ownPlacements = buildOwnPlacements(staticData);
    if (_ownPlacements) {
        log('debug', `own placements resolved: ${_ownPlacements.byLocation.size} locations`);
    }
    return _ownPlacements;
}

/**
 * What `grantPerk` takes for an item of this world: the perk's number in the world's own document, null when that holds no perk of
 * the name, and the name itself in a world without a document (the game's normal content) or before its first room is entered.
 */
function _perkOf(itemName) {
    const perks = _worldEntered ? _world?.jta_dataset?.perks : null;
    if (!perks) return itemName;
    const number = perks.findIndex((p) => p.name === itemName);
    return number < 0 ? null : number;
}

/**
 * Own-world leg of the grant semantics: the perk a task's own AP location holds
 * is granted on EVERY full completion of that task, exactly like the vanilla
 * perk the placement replaced. That is what carries a perk back across a
 * prestige — doPrestige() wipes the perk but not the location check, so the
 * task is re-run and re-grants. grantPerk is idempotent, so the ordinary
 * completions in between are no-ops.
 *
 * Non-perk placements (filler, Victory) self-reject once and are then skipped.
 */
function _grantOwnPerkForLocation(locationName) {
    if (typeof _w.grantPerk !== 'function') return;
    const own = _ensureOwnPlacements();
    const itemName = own?.byLocation.get(locationName);
    if (!itemName || _nonPerkItemNames.has(itemName)) return;
    const perk = _perkOf(itemName);
    try {
        const res = perk === null ? null : _w.grantPerk(perk);
        if (!res?.success) {
            _nonPerkItemNames.add(itemName);
            return;
        }
        if (!res.alreadyHad) log('debug', `granted own-world perk '${itemName}' on task completion`);
    } catch (err) {
        log('error', `grantPerk('${itemName}') threw:`, err);
    }
}

/**
 * Foreign leg of the grant semantics: a perk the fill placed in another
 * player's world has no task to re-run, so the client owns its whole lifetime —
 * granted when the item arrives, and re-granted after a prestige wipes it.
 *
 * Own-world perks are deliberately NOT granted here; they belong to
 * _grantOwnPerkForLocation. Until staticData resolves the origin split we can't
 * tell the two apart, so we grant everything once (the pre-origin behaviour) —
 * grantPerk self-rejects non-perk items, so filler costs nothing but a lookup.
 *
 * `regrant` ignores the once-ever dedupe; it needs a resolved origin split, or
 * it would restore own-world perks a prestige was supposed to take.
 */
function _reconcilePerksFromInventory({ regrant = false } = {}) {
    if (typeof _w.grantPerk !== 'function') return;
    const inv = _client?.getStateSnapshot?.()?.inventory;
    if (!inv || typeof inv !== 'object') return;
    const own = _ensureOwnPlacements();
    if (regrant && !own) {
        log('warn', 'prestige: no placement data — foreign perks not re-granted');
        return;
    }
    for (const [name, count] of Object.entries(inv)) {
        if (Number(count) <= 0) continue;
        if (own?.itemNames.has(name)) continue;
        if (!regrant && _processedItems.has(name)) continue;
        // Before the world's first room the game may not know its content yet, and the grant fails: try again at the entry.
        if (_worldEntered) _processedItems.add(name);
        const perk = _perkOf(name);
        if (perk === null) continue;
        try {
            const res = _w.grantPerk(perk);
            if (res?.success && !res.alreadyHad) {
                log('debug', `granted foreign perk from AP item '${name}'`);
            }
        } catch (err) {
            log('error', `grantPerk('${name}') threw:`, err);
        }
    }
    _standStillWhenClosed();
}

/** In a closed room the game's clock stands. What raises its energy (a reset, a perk) starts the clock: the fork sets the tick rate. */
function _standStillWhenClosed() {
    if (_isActive) return;
    _stopInstantPump();
    if (typeof _w.pauseGameLoop === 'function') _w.pauseGameLoop();
}

/**
 * A prestige just wiped every perk. Own-world perks come back when their task
 * next completes; foreign ones have no task, so restore them now.
 * Idempotent — safe to call on a reset that turned out not to be a prestige.
 */
function _handlePrestige() {
    _reconcilePerksFromInventory({ regrant: true });
}

/**
 * Cross-substrate consumable arrival (crossSubstrate:itemGranted, the
 * resourceChannels grant bus). The bus already validated the grant
 * against the registry's sharing.items declaration; the bridge filters
 * on its own id and deposits via the fork's grantItem hook (Fork
 * 1.12). From there the item lives by the game's OWN economy — the
 * energy-reset keep formula applies to it like any natively-awarded
 * item. A missing hook (older fork build) drops the grant with a
 * warning — surfaced, never queued. The host keeps a gift until it is
 * confirmed: once it is in the bag of the content the room is played
 * with.
 */
function _handleItemGranted(data) {
    if (data?.to !== 'jta') return;
    if (_giftsEarly) { _giftsEarly.push(data); return; } // a reset may be owed first
    if (data.id !== undefined) {
        if (_giftsHad.has(data.id)) return;
        _giftsHad.add(data.id);
    }
    if (typeof _w.grantItem !== 'function') {
        log('warn', `item grant '${data.itemType}' x${data.count ?? 1} dropped: fork build has no grantItem hook`);
        return;
    }
    // A new loop's reset waits for the next entry while the room is closed. It empties the bag, so it goes first (⚖ the
    // maintainer 2026-12-27, b37e1c0e). Only an owed one: between the game's own reset and the host's loop reset the
    // count applied is AHEAD, and _applyCatchUpResets would set it back, to reset the game twice.
    if (_hostResetCount > _lastAppliedResetCount) {
        _resetsAtGifts += _hostResetCount - _lastAppliedResetCount;
        _applyCatchUpResets();
        _standStillWhenClosed();
    }
    const inside = _isActive && _worldEntered;
    if (!inside) {
        _giftsOutside.push(data);
        if (_inBag(data)) return;
        _markInBag(data);
    }
    _putGift(data);
    if (inside) _confirmGifts([data]);
}

/** The game saves, and the host lets go of these (⚖ the maintainer 2026-12-28). Of one the game doesn't know too: this is the content it was meant for. */
function _confirmGifts(gifts) {
    if (gifts.length) {
        if (_game) delete _game.GAMESTATE.host_gifts;
        _w.saveGame?.();
    }
    for (const { id } of gifts) if (id !== undefined) _client.publishEventBus('substrate:itemArrived', { id });
}

/** Put an item another game gave into the game's bag. */
function _putGift(data) {
    const count = data.count ?? 1;
    try {
        // Loops counts the grant itself, so it isn't told again as a change of the game's.
        const put = () => _w.grantItem(data.itemType, count);
        const res = _itemsWatch ? _itemsWatch.untold(put) : put();
        _tellKept();
        if (res?.success) {
            log('debug', `granted ${count}x '${data.itemType}' from '${data.from}'`);
        } else {
            log('warn', `item grant '${data.itemType}' x${count} rejected by fork:`, res?.error);
        }
    } catch (err) {
        log('error', `grantItem('${data.itemType}') threw:`, err);
    }
}

/**
 * Foreign-award outbound (P2 / Fork 1.13): the fork's award executor hands
 * over a per-rep schedule entry that belongs to another substrate — the
 * local player deliberately receives nothing, and the bridge forwards the
 * award to the resourceChannels grant bus. The router validates it against
 * the receiving substrate's sharing.items declaration (invalid grants
 * warn+drop host-side); delivery is eager per D8/S8 — the receiving
 * substrate's own arrival handler deposits it.
 */
function _handleForeignAward(info) {
    _client.publishEventBus('substrate:itemGrant', {
        to: info.substrate,
        from: 'jta',
        itemType: info.type,
        count: info.count,
    });
    log('debug', `foreign award task ${info.taskId} rep ${info.rep} -> ${info.substrate}/${info.type} x${info.count}`);
}

/**
 * Detect a prestige. The fork's energy-reset callback fires for doEnergyReset
 * and doPrestige alike, and its payload carries no prestige flag, so compare
 * prestige_count across calls. Seeds itself on the first call (a bridge that
 * attaches to an already-prestiged save must not treat that as a fresh wipe).
 */
function _checkForPrestige() {
    if (typeof _w.getFullState !== 'function') return;
    const count = _w.getFullState()?.prestigeCount;
    if (typeof count !== 'number') return;
    const previous = _lastPrestigeCount;
    _lastPrestigeCount = count;
    if (previous !== null && count > previous) {
        log('debug', `prestige detected (count ${previous} -> ${count})`);
        _handlePrestige();
    }
}

/**
 * Apply this region's grant-suppression patches (perk → Count) so
 * completing a perk-task grants nothing locally — the perk arrives only as
 * an AP item. Idempotent; safe to re-apply on every region load. A task
 * can't complete before its region loads, so per-region suppression covers
 * every perk-task before it's reachable.
 */
function _applyTaskPatches() {
    const patches = _world?.task_patches;
    if (!Array.isArray(patches) || patches.length === 0) return;
    if (typeof _w.applyTaskPatches !== 'function') {
        log('warn', 'applyTaskPatches hook missing — local perk grants NOT suppressed (double-grant risk)');
        return;
    }
    try {
        _w.applyTaskPatches(patches);
    } catch (err) {
        log('error', 'applyTaskPatches threw:', err);
    }
}

// ────────────────────────────────────────────────────────────────
// Playback control — host proxy commands (jta:playbackControl)
// ────────────────────────────────────────────────────────────────

function _clearPendingWalk(reason = 'unspecified') {
    // A walk that was destroyed and one that stalled both go silent, and
    // telling them apart is the first question when a bot leg hangs.
    if (_walkInFlight()) {
        log('debug', `cleared pending walk to ${_walkTargetLabel()} — ${reason}`);
    }
    _pendingWalkExit = null;
    _pendingWalkLocation = null;
    // If we activated the automation engine for this walk, restore the
    // mode the player had (automation_mode is session-transient in the
    // fork, so this can't corrupt their save either way).
    if (_walkPrevAutomationMode !== null) {
        if (typeof _w.setAutomationMode === 'function') {
            _w.setAutomationMode(_walkPrevAutomationMode);
        }
        _walkPrevAutomationMode = null;
    }
    if (_walkPrevSkipBlocked !== null) {
        if (typeof _w.setAutomationSkipBlocked === 'function') {
            _w.setAutomationSkipBlocked(_walkPrevSkipBlocked);
        }
        _walkPrevSkipBlocked = null;
    }
}

function _walkInFlight() {
    return !!(_pendingWalkExit || _pendingWalkLocation);
}

function _walkTargetLabel() {
    if (_pendingWalkExit) return `exit '${_pendingWalkExit.exitName}'`;
    if (_pendingWalkLocation) return `location '${_pendingWalkLocation}'`;
    return '(none)';
}

/** Tell the bot a walk it asked for cannot be walked (`playback:walkFailed`). */
function _publishWalkFailed(target, reason) {
    log('warn', `walkTo refused — ${reason}`, target);
    _client?.publishEventBus(PLAYBACK_WALK_FAILED_EVENT, {
        substrateId: 'jta',
        target: { kind: target?.kind ?? null, name: target?.name ?? null },
        reason,
    });
}

/**
 * Under the 'activate' policy: switch the automation engine on for the
 * in-flight walk and to Skip on Block (remembering what the player had so
 * the walk's end restores both), and give the zone a priority list if the
 * player configured none, or slot newly unlocked tasks into theirs.
 * Idempotent — called on walkTo and again when a loop-reset reload
 * re-enters the same region mid-walk.
 */
function _armWalkAutomation() {
    if (_playbackAutomationPolicy !== 'activate') return;
    if (typeof _w.getAutomationMode !== 'function'
        || typeof _w.setAutomationMode !== 'function') return;
    const current = _w.getAutomationMode();
    if (current !== JTA_AUTOMATION_MODE_ALL) {
        if (_walkPrevAutomationMode === null) _walkPrevAutomationMode = current;
        _w.setAutomationMode(JTA_AUTOMATION_MODE_ALL);
    }
    // Skip on Block for the walk: under Pause on Block one blocked task (a
    // Boss too strong for the energy, an uncosted task) stops the
    // automation, and an idle zone spends no energy, so the loop never ends.
    if (typeof _w.setAutomationSkipBlocked === 'function') {
        const previous = _w.setAutomationSkipBlocked(true);
        if (_walkPrevSkipBlocked === null) _walkPrevSkipBlocked = previous;
    }
    // Fills an empty list, and slots a task unlocked since (a Boss's hidden
    // follow-up) into one that exists: the automation runs only listed tasks.
    if (typeof _w.ensureZoneAutomationPriorities === 'function') {
        _w.ensureZoneAutomationPriorities();
    }
}

/**
 * Start playing an armed walk. A walk in the region already loaded gets no
 * `jta:loadRegion` to resume the clock — and the walk it replaces was
 * stopped (`playbackControl:stop` pauses the clock), as Loops does at every
 * loop reset — so a walk in the loop's START region would otherwise wait
 * on a paused game forever.
 */
function _startWalk() {
    _armWalkAutomation();
    if (typeof _w.resumeGameLoop === 'function') _w.resumeGameLoop();
}

/**
 * A new world's start region can be loaded BEFORE its rules land:
 * procgenPlayer sends jta:loadRegion first, so that load read the OLD world's
 * completed set, and a same-named region the last world completed came up
 * with every task done. rulesLoaded then clears the set, but the zone stays
 * as loaded, and a walk there has nothing to play (measured: a bot row after
 * a world sharing region_1_0 sat idle). Give the zone its tasks back before a
 * walk or a playback reads it. Only then: reloading at rulesLoaded itself disturbed the
 * energy mirroring of rows that never walk.
 */
function _refreshStaleCompletedZone() {
    if (!_lastLoadCompleted || _completedThisLoop.has(_currentRegionId)) return;
    if (typeof _w.loadZone !== 'function' || typeof _world?.jtaZone !== 'number') return;
    log('debug', `re-loading ${_currentRegionId}'s zone un-completed: its completed mark belonged to another world`);
    if (typeof _w.clearSyntheticTasks === 'function') _w.clearSyntheticTasks();
    _w.loadZone(_world.jtaZone, { completed: false });
    _lastLoadCompleted = false;
    _applyTaskPatches();
}

function _handleWalkTo(target) {
    _leaving = null; // the walk has the game now; a `stop` only stops the clock, and the playback goes on after it
    if (!_isActive || !_currentRegionId) {
        log('warn', 'walkTo ignored — no active jta region');
        return;
    }
    _refreshStaleCompletedZone();
    if (target?.kind === 'location' && target?.name) {
        _walkToLocation(target);
        return;
    }
    if (target?.kind !== 'exit' || !target?.name) {
        // A jta region has no tiles: only its exits and its zone tasks
        // (locations) can be walked to.
        _publishWalkFailed(target, `jta cannot walk to a target of kind '${target?.kind}'`);
        return;
    }
    const exits = _getRegionExits();
    const exit = exits.find(e => e?.exitName === target.name || e?.exit_id === target.name);
    if (!exit) {
        _publishWalkFailed(target, `exit '${target.name}' is not an exit of ${_currentRegionId}`);
        return;
    }
    // Completed region: the Travel requirement is already met this
    // loop; take the exit directly (the injected exit tasks are free).
    if (_completedThisLoop.has(_currentRegionId)) {
        _dispatchRegionMove(exit.targetRegion ?? null, exit.exitName);
        return;
    }
    // First traversal: the game's automation plays the zone (per the
    // player's mods/thresholds; auto-fill puts Travel last, so the
    // zone is genuinely completed, not just transited). When the
    // Travel task completes, THIS exit is taken (replace-on-walkTo:
    // last write wins). Under the default 'activate' policy the bridge
    // switches the automation engine on for the walk and gives the
    // zone a priority list if the player configured none; under
    // 'respect' the walk only designates the exit and completion is
    // entirely up to the player's own automation settings.
    _pendingWalkLocation = null;
    _pendingWalkExit = exit;
    _startWalk();
    log('debug', `walkTo: zone playing toward exit '${exit.exitName}' (policy=${_playbackAutomationPolicy})`);
}

/**
 * A walk to one of the zone's AP locations: the zone's own automation plays
 * the zone (as for an exit walk), and the walk ends when the target's task
 * completes and is checked. It survives a same-region reload (the loop-reset
 * retry), like an exit walk, and has no give-up rule — the player stops it.
 * In a zone already completed this loop the target waits: the zone's tasks
 * come back with the next loop reset, and a reset that reloads this region
 * plays the walk then (a reset that lands elsewhere ends it, like any walk).
 * Which task the automation runs first is the automation's choice; the walk
 * only keeps it on until the target lands.
 */
function _walkToLocation(target) {
    const map = _world?.ap_locations ?? {};
    const inZone = Object.values(map).includes(target.name);
    if (!inZone) {
        _publishWalkFailed(target, `location '${target.name}' is not a task of ${_currentRegionId}`
            + ` (zone ${_world?.jtaZone ?? '?'})`);
        return;
    }
    if (_reportedLocationNames.has(target.name)) {
        // Already checked: nothing to walk. The bot advances on the check
        // it saw; say so rather than leave a walk that cannot end.
        log('debug', `walkTo: location '${target.name}' is already checked`);
        return;
    }
    _pendingWalkExit = null;
    _pendingWalkLocation = target.name;
    if (_completedThisLoop.has(_currentRegionId)) {
        log('debug', `walkTo: zone ${_world?.jtaZone ?? '?'} was completed this loop; `
            + `'${target.name}' waits for the loop reset`);
        return;
    }
    _startWalk();
    log('debug', `walkTo: zone playing toward location '${target.name}' (policy=${_playbackAutomationPolicy})`);
}

// Instant-mode replay pump (M4). A Playback block flagged Instant drains its
// recorded script in "one frame" by driving the fork's NORMAL tick (stepTick)
// in fast batches on top of the running game loop, matching the
// jtaDatasetTests stepTick-pump discipline. The host executor's clickTask
// round-trips interleave between interval ticks; the pump only accelerates
// completion.
//
// ⚠ DO NOT "SIMPLIFY" THIS INTO setInstantMode. Its ORIGINAL reason is indeed
// gone (fork 8383af0, 2026-07-26): setInstantMode's completeTaskInstantly used
// to be AFFORDABILITY-BLIND — it finished and billed every remaining rep
// without checking the pool — and now drives the same per-tick path paced play
// uses, stopping when energy runs out. But a SECOND difference survives and is
// what keeps this pump: setInstantMode deliberately IGNORES
// GAMESTATE.repeat_tasks. It completes EVERY remaining rep of a task; that is
// what instant mode IS, and it is the fork's one documented intended
// divergence from paced play. A recording holding a PARTIAL rep-run (entry
// .loops < the task's remaining max_reps — ordinary once the player has hit
// "Don't Repeat Tasks", a persisted per-save toggle with hotkey R that the
// substrate iframe renders unconditionally) would then replay as MORE than was
// recorded.
//
// Measured (record-then-replay differential, zone 0, 4-entry partial
// recording, repeat_tasks off, pool 1000): this pump spends 109 energy and
// banks 1/1/1/1 reps; setInstantMode spends 190 (+74%), banks 1/3/1/10, and
// takes skill 0 to level 72 instead of 14. On full-rep-run recordings, or with
// repeat_tasks on (the default), the two agree EXACTLY — 39/39 scenarios over
// an energy sweep 5..1e6 on final energy, per-task reps/progress, all 12 skill
// levels, items, perks and the fork's own run log.
//
// So: the pump is the only one of the two that replays a recording AS
// RECORDED. The Bot path (case 'instant' below) uses setInstantMode and is
// right to — it drives the live game, with no recording to be unfaithful to.
// Rationale + numbers: docs/json/developer/procgen/jta.md, "Block modes".
let _instantPumpId = null;
const INSTANT_PUMP_BATCH = 50;

function _startInstantPump() {
    if (_instantPumpId != null) return;
    if (typeof _w.resumeGameLoop === 'function') _w.resumeGameLoop();
    if (typeof _w.stepTick !== 'function' || typeof setInterval !== 'function') return;
    _instantPumpId = setInterval(() => {
        // Skip a batch while the loop is paused (game over / mid-reset) — the
        // same guard the dataset test uses; stepping then would be invalid.
        if (_w.isGameLoopPaused?.() === true) return;
        for (let i = 0; i < INSTANT_PUMP_BATCH; i++) _w.stepTick();
    }, 0);
}

function _stopInstantPump() {
    if (_instantPumpId == null) return;
    clearInterval(_instantPumpId);
    _instantPumpId = null;
}

// Cross a recorded departure exit during Playback replay (M4). The recording
// EXCLUDES the departing move, and multi-exit regions re-inject synthetic
// exit-choice tasks with fresh ids each visit (so a recorded exit-task id
// wouldn't match) — replay crosses via the STABLE exitName instead. Resolves
// the target from the live world and publishes user:regionMove with
// fromLoop:true (queue execution — gate-exempt, and gameState must not treat
// it as performed play or double-append the parked block's queued move). Does
// NOT finalize a recording (that path is Record-only). The energy goes first:
// both messages share one channel, so the pool has it when the move lands.
function _takeExit(exitName) {
    if (!_client) return;
    _stopInstantPump();
    _tellItems();
    _mirrorEnergyBeforeLeaving();
    const exit = _getRegionExits().find((e) => (e?.exitName ?? e?.exit_id) === exitName);
    _client.publishEventDispatcher('user:regionMove', {
        sourceRegion: _currentRegionId,
        targetRegion: exit?.targetRegion ?? null,
        exitName: exitName ?? null,
        fromLoop: true,
    }, { initialTarget: 'bottom' });
}

/**
 * A playback has made its steps and wants out by `exitName`. The first way out of a zone in a loop needs its Travel task
 * (⚖ the maintainer 2026-12-27), so the playback does that and pays for it; `_handleTravelTaskCompleted` then takes the
 * exit. The Instant pump runs until then. A zone already finished in this loop: straight out.
 * `playId` is the host's number of this playback, told back if it can't leave.
 */
function _crossExit(exitName, playId = null) {
    if (!_client) return;
    if (exitName == null || !_isActive || _completedThisLoop.has(_currentRegionId)) {
        _takeExit(exitName);
        return;
    }
    _refreshStaleCompletedZone();
    const travel = (_w.getAvailableTasks?.() ?? []).find((t) => t.type === JTA_TASK_TYPE_TRAVEL);
    if (!travel) {
        _stopPlaybackInZone(playId);
        return;
    }
    _leaving = { exitName, playId, travelId: travel.id };
    _keepTravelling(_w.getFullState());
}

/** The Travel task of a playback on its way out runs until it is done, also after a click on another task or a single repetition. */
function _keepTravelling({ activeTaskId, isInEnergyReset }) {
    if (!_leaving || isInEnergyReset || activeTaskId === _leaving.travelId) return;
    if (!_w.performTask(_leaving.travelId)?.success) _stopPlaybackInZone(_leaving.playId);
}

/** The playback can't leave: a task that Travel needs was not done. The zone is the player's; Loops is told. */
function _stopPlaybackInZone(playId) {
    _leaving = null;
    _stopInstantPump();
    _client.publishEventBus('jta:playbackStopped', { region: _currentRegionId, playId });
}

function _handlePlaybackControl(payload) {
    const method = payload?.method;
    const args = Array.isArray(payload?.args) ? payload.args : [];
    switch (method) {
        case 'play':
            if (typeof _w.resumeGameLoop === 'function') _w.resumeGameLoop();
            return;
        case 'stop':
            _clearPendingWalk('playbackControl:stop');
            if (typeof _w.pauseGameLoop === 'function') _w.pauseGameLoop();
            return;
        case 'step':
            if (typeof _w.stepTick === 'function') _w.stepTick();
            return;
        case 'instant':
            // A MODE, not a one-shot: instant_mode stays set until something
            // clears it. Honour an explicit false so a per-block Instant
            // choice can be turned back off (M6) — without it, one Instant
            // block left the fork instant for the rest of the session, so
            // later paced blocks, Manual play and Record captures on the
            // same iframe all silently ran instant. A bare instant() still
            // means true, which is what the standalone bot panel wants.
            if (typeof _w.setInstantMode === 'function') _w.setInstantMode(args[0] !== false);
            return;
        case 'startInstantPump':
            _startInstantPump();
            return;
        case 'stopInstantPump':
            _stopInstantPump();
            return;
        case 'crossExit':
            _crossExit(args[0], args[1]);
            return;
        case 'reset':
            // Game-initiated reset semantics: flows through the
            // energy-reset callback → host loop reset, like a player
            // reset would.
            if (typeof _w.doEnergyReset === 'function') _w.doEnergyReset();
            return;
        case 'setRate':
            // The game owns its tick rate (calcTickRate); rate control
            // isn't meaningful here. Instant Mode is the fast path.
            log('debug', 'playback setRate ignored (game owns its tick rate)', args[0]);
            return;
        case 'walkTo':
            _handleWalkTo(args[0]);
            return;
        default:
            log('warn', 'playback control: unknown method', method);
    }
}

// ────────────────────────────────────────────────────────────────
// Action-queue channel — host proxy commands (jta:queueAction)
// ────────────────────────────────────────────────────────────────
//
// The host-side JtA action-queue engine (jtaQueueEngine, via its
// BridgeTransport) drives the live fork through this request/response
// channel. Each command is {method, args, requestId}; the bridge calls the
// matching fork window API and — when requestId is set — publishes
// jta:queueActionResult {requestId, method, result, error} back to the host.
// Mirrors the playbackControl pattern; the bridge stays the sole owner of
// the fork's single-slot completion/reset callbacks, so the executor polls
// getStatus rather than registering one.

/** Light poll payload for completion tracking: active task + current-zone reps. */
function _queueStatus() {
    if (typeof _w.getFullState !== 'function') return null;
    const s = _w.getFullState();
    return {
        activeTaskId: s.activeTaskId ?? null,
        currentEnergy: s.currentEnergy,
        tasks: s.tasks,
        // A playback walk owns the zone's automation; the action queue must
        // not drive concurrently. The host executor watches this to pause.
        walkInFlight: _walkInFlight(),
    };
}

/** Rejection payload returned to the executor while a playback walk owns the zone. */
const _WALK_IN_FLIGHT = Object.freeze({
    success: false,
    error: 'playback walk in flight',
    walkInFlight: true,
});

/**
 * Dispatch one queueAction method to the fork window API. Returns the fork's
 * result (or a small derived payload); throws on an unknown method or a
 * missing fork hook so the caller reports an error.
 *
 * While a playback walk is pending (_walkInFlight()), the driving
 * commands (performTask / useItem / setAutomationMode) are refused: the walk
 * is played by the game's own automation and must not be disturbed. Read-only
 * queries stay available so the executor can observe the walk and pause.
 */
function _dispatchQueueAction(method, args) {
    switch (method) {
        case 'performTask':
            if (_walkInFlight()) return _WALK_IN_FLIGHT;
            _refreshStaleCompletedZone();
            if (typeof _w.performTask !== 'function') throw new Error('performTask hook missing');
            return _w.performTask(args[0]);
        case 'useItem':
            if (_walkInFlight()) return _WALK_IN_FLIGHT;
            if (typeof _w.useItem !== 'function') throw new Error('useItem hook missing');
            return _w.useItem(args[0], !!args[1]);
        case 'getStatus':
            return _queueStatus();
        case 'getActions':
            // JtA reports its loaded actions for ALL zones (the live ZONES
            // table via getAllZoneActions) plus every item and artifact
            // (getAllItems). This is the catalog source — no static table — so
            // it stays correct when synthetic data replaces the zone tables.
            return {
                zones: typeof _w.getAllZoneActions === 'function' ? _w.getAllZoneActions() : [],
                items: typeof _w.getAllItems === 'function' ? _w.getAllItems() : [],
            };
        case 'getAllItems':
            // All item + artifact definitions ({type, name, isArtifact}).
            return typeof _w.getAllItems === 'function' ? _w.getAllItems() : [];
        case 'getFullState':
            return typeof _w.getFullState === 'function' ? _w.getFullState() : null;
        case 'getPreviousRunActions':
            // Ordered log of what actually ran during the run that ended at the
            // last reset (task reps + item uses, in sequence).
            return typeof _w.getPreviousRunActions === 'function' ? _w.getPreviousRunActions() : [];
        case 'getCurrentRunActions':
            return typeof _w.getCurrentRunActions === 'function' ? _w.getCurrentRunActions() : [];
        case 'getItemDefs':
            // Item-name sourcing is deferred to Phase 3: the fork exposes no
            // name table today and v1 makes no fork changes. Relay names if a
            // future hook appears; otherwise an empty list (callers fall back).
            return typeof _w.getItemDefs === 'function' ? _w.getItemDefs() : { items: [] };
        case 'getAutomationMode':
            return typeof _w.getAutomationMode === 'function' ? _w.getAutomationMode() : null;
        case 'setAutomationMode':
            // Refuse to touch automation mid-walk — the walk needs it On.
            if (_walkInFlight()) return _WALK_IN_FLIGHT;
            if (typeof _w.setAutomationMode !== 'function') throw new Error('setAutomationMode hook missing');
            return _w.setAutomationMode(args[0]);
        default:
            throw new Error(`unknown queueAction method '${method}'`);
    }
}

function _handleQueueAction(payload) {
    const method = payload?.method;
    const requestId = payload?.requestId;
    const args = Array.isArray(payload?.args) ? payload.args : [];
    let result = null;
    let error = null;
    try {
        result = _dispatchQueueAction(method, args);
    } catch (err) {
        error = String(err?.message ?? err);
        log('warn', `queueAction '${method}' failed:`, error);
    }
    if (requestId != null && _client) {
        _client.publishEventBus('jta:queueActionResult', { requestId, method, result, error });
    }
}

/**
 * Fired by the fork at the end of doEnergyReset() AND doPrestige().
 * When the GAME initiated the reset (overlay click, the
 * auto_continue_energy_reset mod, threshold End Run, Auto-Prestige),
 * ask the host to run the matching loop reset. Resets the bridge
 * applied itself (_applyingHostReset) are not reported back.
 *
 * The prestige check runs BEFORE that suppression: a prestige wipes perks
 * whoever asked for the reset, and its re-grants are a game-state repair the
 * host has no part in.
 */
function _handleGameEnergyReset(state) {
    // The reset has just written what is kept into the bag; the visit it cuts isn't counted any more either.
    _itemsWatch?.forget();
    _lowestEnergy = Infinity;
    _checkForPrestige();
    if (_applyingHostReset) return;

    // Count the game's own reset as one applied host reset, so the
    // loop reset the host is about to fire (or the pool-exhaustion
    // one already in flight) isn't re-applied to the game.
    _lastAppliedResetCount += 1;
    _noteSavedLoop(); // the game saved before it called this

    // The game just refilled its own energy; re-baseline the poll so
    // the refill isn't mirrored as a gain. The host's loop reset will
    // arrive as a non-echo manaChanged and re-pin energy to the pool.
    _lastSampledEnergy = typeof state?.currentEnergy === 'number' ? state.currentEnergy : null;
    _expectedPool = null;

    // hostResetCount lets the host detect the exhaustion race: if a
    // loop reset already fired since we last synced (pool hit 0 and
    // the deduct path reset before this callback ran), the host skips
    // firing a second one.
    _client?.publishEventBus('substrate:resourceReset', {
        substrateId: 'jta',
        resource: 'mana',
        hostResetCount: _hostResetCount,
    });
    log('debug', 'game-initiated reset reported to host');
}

/**
 * Travel is done: the zone's other tasks are locked until the next loop, as at a second visit. Only when one is unfinished:
 * a zone loaded as completed earns no "zone fully completed" from the game, so a zone the player did finish is left alone.
 */
function _lockFinishedZone(zone) {
    if (zone !== _world?.jtaZone || !_w.getFullState().tasks.some((t) => !t.completed)) return;
    _w.loadZone(zone, { completed: true });
    _lastLoadCompleted = true;
    _applyTaskPatches();
}

function _handleTravelTaskCompleted(zone, task) {
    if (!_currentRegionId) {
        log('warn', `travel task ${task?.id} completed but no current region`);
        return;
    }
    // Report the Travel task's own check NOW, before any regionMove below.
    // The fork fires this callback ahead of the general completion callback,
    // so left to that one the check would reach the host AFTER the move —
    // and Loop mode's action gate refuses a check from a region the player
    // has already left. The general callback that follows is deduped.
    _handleTaskCompleted({ id: task?.id, name: task?.name, synthetic: false });

    // Mark the region completed for this loop. Subsequent re-entries
    // load it in completed state (only exit tasks visible).
    _completedThisLoop.add(_currentRegionId);
    _client?.publishEventBus('jta:zoneFinished', { region: _currentRegionId, resetCount: _hostResetCount });

    // A playback takes its recording's exit. Travel took the last energy: the run is over, and the new loop comes instead.
    if (_leaving) {
        const { exitName } = _leaving;
        _leaving = null;
        if (_w.getFullState().currentEnergy > 0) _takeExit(exitName);
        else _stopInstantPump();
        return;
    }

    // A playback walkTo is in flight: take ITS exit — no exit-choice
    // tasks, no single-exit fallthrough.
    if (_pendingWalkExit) {
        const exit = _pendingWalkExit;
        _clearPendingWalk('travelTaskCompleted');
        _dispatchRegionMove(exit.targetRegion ?? null, exit.exitName);
        return;
    }

    const exits = _getRegionExits();
    if (exits.length === 0) {
        log('warn', `Travel task in ${_currentRegionId} completed but region has no exits`);
        return;
    }
    _lockFinishedZone(zone);
    if (exits.length === 1) {
        // Single exit: dispatch directly. No synthetic task needed.
        const exit = exits[0];
        _dispatchRegionMove(exit.targetRegion ?? null, exit.exitName);
        return;
    }
    // Multiple exits: inject one synthetic task per exit.
    _injectExitTasks(exits);
    log('debug', `injected ${exits.length} exit tasks for ${_currentRegionId}`);
}

// ────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────

async function main() {
    // Step 1: confirm JtA is in managed mode. The ?managed=1 URL param
    // (set by jtaSubstrateWrapperPanel) flips this on at module load,
    // before DOMContentLoaded — so GAMESTATE is already initialized
    // fresh under managed mode and the tick loop never started. The
    // setManagedMode + pauseGameLoop calls below are defensive no-ops
    // for that path; they still cover the case where the URL param
    // gets stripped somehow.
    if (typeof _w.setManagedMode !== 'function') {
        log('error', 'JtA managed-mode hook not present; aborting bridge');
        return;
    }
    _w.setManagedMode(true);
    if (typeof _w.pauseGameLoop === 'function') _w.pauseGameLoop();
    // Seed the prestige counter from the loaded save, so a bridge attaching to
    // an already-prestiged game doesn't read its first reset as a fresh wipe.
    _checkForPrestige();
    log('info', 'JtA in managed mode (loop paused)');

    _watchTheItems(); // not awaited: the handshake waits for nothing
    // Awaited: a world's own content can come right after the handshake. The page has these modules already.
    _game = await import('../journey-to-ascension/build/game.js').catch(() => null);
    _putNormalContentBack = await rememberNormalContent((name) => import(`../journey-to-ascension/build/${name}.js`))
        .catch((e) => { log('warn', 'the normal content cannot be remembered', e); return null; });

    // Step 2: complete the iframeAdapter handshake.
    _client = new IframeClient();
    const connected = await _client.connect();
    if (!connected) {
        log('error', 'IframeClient.connect() returned false');
        return;
    }
    _connected = true;

    // Step 3: subscribe to host events the bridge needs.
    //
    // Initial state — host module publishes this on iframe:appReady
    // with the current pool/reset state. We seed our caches from it.
    _client.subscribeEventBus('jtaSubstrateWrapper:initialState', (data) => {
        if (typeof data?.currentMana === 'number') _hostCurrentMana = data.currentMana;
        if (typeof data?.maxMana === 'number') _hostMaxMana = data.maxMana;
        if (typeof data?.loopResetCount === 'number') {
            _hostResetCount = data.loopResetCount;
            // Later ones come when any page is up or a setting changes: what is owed stays owed.
            if (_giftsEarly) for (const [content, loop] of Object.entries(data.savedLoops ?? {})) _savedLoops.set(content, loop);
            _lastAppliedResetCount = _savedLoops.get(_content()) ?? data.loopResetCount;
            _resetsAtGifts = 0;
        }
        _tellKept();
        if (data?.playbackAutomation === 'activate' || data?.playbackAutomation === 'respect') {
            _playbackAutomationPolicy = data.playbackAutomation;
        }
        if (typeof data?.energyBonusSync === 'boolean' && data.energyBonusSync !== _energyBonusSync) {
            _energyBonusSync = data.energyBonusSync;
            // Flag flipped: re-report on the next poll, and re-pin max on
            // the next pool sync if it was just turned off.
            _lastReportedBonus = null;
            if (_isActive) _syncEnergyFromPool();
        }
        _expectedPool = _hostCurrentMana;
        const early = _giftsEarly ?? [];
        _giftsEarly = null;
        early.forEach(_handleItemGranted);
        log('debug', 'initial state received', { _hostCurrentMana, _hostMaxMana, _hostResetCount, _playbackAutomationPolicy, _energyBonusSync });
    });

    // Incremental updates. Echo detection: manaChanged caused by our
    // own mirrored deltas matches _expectedPool and is just recorded;
    // anything else is an external pool change and (while active on a
    // mana-enabled region) is pushed into JtA's energy so the two stay
    // continuously synchronized.
    _client.subscribeEventBus('gameState:manaChanged', (data) => {
        const prevMax = _hostMaxMana;
        if (typeof data?.current === 'number') _hostCurrentMana = data.current;
        if (typeof data?.max === 'number') _hostMaxMana = data.max;
        if (!_isActive || !_world?.manaEnabled) return;
        const isEcho = _expectedPool !== null
            && Math.abs(_hostCurrentMana - _expectedPool) <= POOL_EPSILON
            && _hostMaxMana === prevMax;
        if (isEcho) {
            _expectedPool = _hostCurrentMana; // resync to the exact float
        } else {
            _syncEnergyFromPool();
        }
    });

    _client.subscribeEventBus('gameState:loopReset', (data) => {
        if (typeof data?.resetCount === 'number') _hostResetCount = data.resetCount;
        // The payload carries the refilled pool; take it now so the
        // immediate-propagation path below pins energy to the fresh
        // values (the follow-up manaChanged then reads as an echo).
        if (typeof data?.mana?.current === 'number') _hostCurrentMana = data.mana.current;
        if (typeof data?.mana?.max === 'number') _hostMaxMana = data.mana.max;
        _completedThisLoop.clear();
        _giftsOutside = [];
        if (_giftsEarly) _giftsEarly = [];
        _leaving = null;
        if (_isActive) {
            // Loop reset while standing in a jta region: propagate
            // immediately (an energy reset the game already ran itself
            // was pre-counted in _handleGameEnergyReset, so the
            // catch-up delta is 0 in that case).
            _applyCatchUpResets();
            _syncEnergyFromPool();
        }
        // While inactive: deferred to the next jta:loadRegion, as before.
    });

    _client.subscribeEventBus('gameState:regionChanged', (data) => {
        // If we move away from this jta region (or to a different
        // jta region — the next jta:loadRegion will re-activate),
        // stop polling and pause the game clock: no unmirrored
        // background play while another substrate is active.
        if (data?.newRegion && data.newRegion !== _currentRegionId) {
            _isActive = false;
            _stopPolling();
            // Re-arm the run-end report for the next visit: if we come
            // back still latched (the catch-up on re-entry didn't clear
            // it), the host never acted on the first report and deserves
            // a second one.
            _latchRunEndReported = false;
            _clearPendingWalk('regionChanged:left-region');
            if (typeof _w.pauseGameLoop === 'function') _w.pauseGameLoop();
        }
    });

    // PlaybackController commands from the host-side proxy (play /
    // stop / step / instant / reset / walkTo).
    _client.subscribeEventBus('jta:playbackControl', (payload) => { _handlePlaybackControl(payload); _standStillWhenClosed(); });

    // Action-queue commands from the host-side BridgeTransport
    // (performTask / useItem / getStatus / getFullState / getItemDefs /
    // get+set automation mode). Replies go back as jta:queueActionResult.
    _client.subscribeEventBus('jta:queueAction', _handleQueueAction);

    // Cross-substrate consumable grants (resourceChannels bus) — every
    // bridge sees the event; this one deposits grants addressed to 'jta'.
    _client.subscribeEventBus('crossSubstrate:itemGranted', _handleItemGranted);

    // AP state changed (item received here or elsewhere): grant any newly
    // received perk items. Perks are global, so this runs regardless of the
    // active region (grantPerk is persistence-safe even before a zone loads).
    _client.subscribeEventBus('stateManager:snapshotUpdated', () => {
        _reconcilePerksFromInventory();
        // checkedLocations can grow outside our own completions (reconnect,
        // co-op release), so re-derive the retirement set from the snapshot.
        _reseedReportedLocations();
        _syncPerkCategoryTaskIds();
    });

    // Region activation events (from procgenPlayer).
    _client.subscribeEventBus('jta:loadRegion', _handleLoadRegion);

    // Static data refresh — AdapterClient requests static data once
    // immediately after connect, but if rules weren't loaded yet at
    // that point, the host returns null and the cached value stays
    // null. Re-request whenever rules (re)load so subsequent exit
    // lookups (Travel-task callbacks) find populated regions.
    //
    // Rules loading also means a NEW WORLD: gameState.reset() zeroed
    // the pool state and restarted loopResetCount at 0 while this
    // bridge kept living. Re-baseline the reset bookkeeping (a stale
    // higher applied-count would make the next catch-up delta negative
    // and silently skip the reset — observed as is_in_energy_reset
    // stuck true after a mid-walk pool depletion) and drop per-world
    // state.
    _client.subscribeEventBus('stateManager:rulesLoaded', () => {
        log('debug', 'stateManager:rulesLoaded — re-requesting static data; re-baselining world state');
        _hostResetCount = 0;
        _lastAppliedResetCount = 0;
        _giftsOutside = [];
        if (_giftsEarly) _giftsEarly = [];
        _worldEntered = false;
        _resetsAtGifts = 0;
        _savedLoops.clear();
        _completedThisLoop.clear();
        // New world: drop per-world zone-locations bookkeeping so location
        // checks and perk grants re-derive from the new world's sphere log /
        // inventory (grantPerk stays idempotent against a shared save).
        _reportedLocationNames.clear();
        _processedItems.clear();
        // New placements too — but the cached staticData still describes the
        // old world until the response to the request below lands.
        _staleStaticData = _client?.getStaticData?.() ?? null;
        _ownPlacements = null;
        _nonPerkItemNames.clear();
        _clearPendingWalk('rulesLoaded:new-world');
        _leaving = null;
        _client?.requestStaticData?.();
        _client?.requestStateSnapshot?.();
    });

    // Step 4: register the game-side callbacks.
    if (typeof _w.setTravelTaskCallback === 'function') {
        _w.setTravelTaskCallback(_handleTravelTaskCompleted);
    } else {
        log('warn', 'setTravelTaskCallback hook missing — single-exit transitions will not work');
    }
    if (typeof _w.setEnergyResetCallback === 'function') {
        _w.setEnergyResetCallback(_handleGameEnergyReset);
    } else {
        log('warn', 'setEnergyResetCallback hook missing — game-initiated resets will desync the loop');
    }
    // Zone-locations (Phase 2): report every full task completion as an AP
    // location check. Dormant when the region carries no ap_locations.
    if (typeof _w.setTaskCompletionCallback === 'function') {
        _w.setTaskCompletionCallback(_handleTaskCompleted);
    } else {
        log('warn', 'setTaskCompletionCallback hook missing — AP location checks will not fire');
    }
    // Foreign-award outbound (P2). No warning when missing: a build old
    // enough to lack the hook also lacks the item_schedule loader, so no
    // foreign award can ever fire there.
    if (typeof _w.setForeignAwardCallback === 'function') {
        _w.setForeignAwardCallback(_handleForeignAward);
    }

    // Step 5: announce ready. The host module's iframe:appReady
    // subscriber will respond with jtaSubstrateWrapper:initialState.
    _client.notifyAppReady();
    log('info', 'connected to host; appReady sent');

    // The game loop stays PAUSED until the player enters a jta region
    // (jta:loadRegion resumes it; gameState:regionChanged away pauses
    // it again). A panel opened with no jta region active shows the
    // game frozen — by design: substrate play only ticks while its
    // region is the current one.
}

main().catch((err) => {
    log('error', 'fatal:', err);
});

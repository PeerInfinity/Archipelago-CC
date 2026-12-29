/**
 * Substrate registry entry for JtA as a loop-mode substrate.
 *
 * Base scope: each Archipelago region = one JtA zone. The procgen
 * region graph drives transitions; jta:loadRegion tells the panel
 * which zone to render. The sidecar carries the per-region `jtaZone`
 * mapping and the substrate renders the corresponding zone.
 *
 * Zone-randomization (Phase 2, opt-in via setJtaEmitZoneLocations):
 * extractZoneRules surfaces every zone task as an AP location, places
 * perk display-name items (optionally seed-shuffled in the pipeline),
 * filler on the rest, and a 'Victory' goal item in the goal zone
 * (setJtaGoalZone). Each region's sidecar also carries `task_patches`
 * — the Tier-1 grant-suppression patches that make perk grants
 * AP-authoritative (the bridge applies them via window.applyTaskPatches
 * and reports task completions / grants perks from received items).
 * With emission off the substrate is byte-identical to the base scope.
 *
 * Phase 3a: each location also carries a loose count-based `access_rule`
 * (setJtaFreeZones / setJtaStartingPerks) so AP's fill produces a real
 * sphere ORDER. Without it every location is `True_`, the whole game
 * collapses into sphere 0, Victory sits in logic immediately, and the
 * §2b post-fill balancing pass has no progression to walk.
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { JTA_VANILLA_DATASET } from './vanillaDataset.js';
import { activePerkItemNames } from './perkOrigin.js';
import { createRng } from '../shared/rng.js';
import { validateJtaDataset, stampDatasetIdentity } from './datasetValidator.js';
import { normalizeEntry } from '../shared/actionQueue/actionTypes.js';
import { envelopeExitNames, nameMapValues } from '../procgenCore/sidecarFields.js';
import { REGION_GEOMETRY } from '../procgenCore/regionGeometry.js';
import { SIDE_AGNOSTIC_EXIT_SIDES } from '../procgenCore/exitSides.js';
import { DEFAULT_JTA_PROCGEN_PARAMS, renderJtaProcgenParams } from './jtaProcgenParams.js';
import { logicOnlyExitLocks } from '../procgenCore/logicExitLocks.js';
import { makeLocationName } from '../procgenCore/apLocationNaming.js';

// Host-side PlaybackProxy, injected by index.js's initialize() once the
// eventBus exists (setter injection rather than importing index.js so
// this library stays headless-import-safe — Node unit tests import it
// without the panel/gameState graph). Null until then; registry callers
// treat null as "no controller available" and no-op.
let _playbackProxy = null;
export function setPlaybackProxy(proxy) { _playbackProxy = proxy; }

// Reads the world the player has loaded: procgenPlayer's warehouse, or null. Injected like the proxy; null in Node.
let _loadedWorld = () => null;
export function setLoadedWorldReader(read) { _loadedWorld = read ?? (() => null); }

/** The dataset document of the loaded world's zones (the vanilla one when they name none), or null without such a zone. */
function _loadedWorldDataset() {
    const zones = [...(_loadedWorld()?.regions.values() ?? [])].filter((e) => e.substrate === 'jta').map((e) => e.world);
    return zones.length ? zones.find((w) => w?.jta_dataset)?.jta_dataset ?? JTA_VANILLA_DATASET : null;
}

// --- The way out of a zone (⚖ the maintainer 2026-12-27) ---
//
// The first way out of a zone in a loop needs its Travel task, by a panel's exit too. The bridge tells when that is done;
// it holds for the loop it was told in.
let _zone = { region: null, travel: null };
let _finished = { resetCount: null, regions: new Set() };

/** The player came into a zone (the payload of `jta:loadRegion`). */
export function noteZoneLoaded({ region_id: region = null, world = null } = {}) {
    const zone = (world?.jta_dataset ?? JTA_VANILLA_DATASET).zones[world?.jtaZone];
    _zone = { region, travel: zone?.tasks.find((t) => t.type === 'Travel')?.name ?? null };
}

export function noteZoneFinished({ region, resetCount }) {
    if (_finished.resetCount !== resetCount) _finished = { resetCount, regions: new Set() };
    _finished.regions.add(region);
}

/** Another world counts its loops from 0 again: nothing told of the old one holds. */
export function forgetFinishedZones() { _finished = { resetCount: null, regions: new Set() }; }

/** What the player has to do before a panel may take them out of `region`, as the end of a line; null when nothing. */
export function wayOutNeeds(region, resetCount) {
    if (!_zone.travel || _zone.region !== region) return null;
    if (_finished.resetCount === resetCount && _finished.regions.has(region)) return null;
    return `do its Travel task ("${_zone.travel}") first`;
}

// --- Per-visit fine recording (M4 loops sole-persister protocol) ---
//
// jta is a FINE-GRAINED loop-mode substrate: the fork's performed-actions
// log is the full-visit stream. The in-iframe bridge slices ONE region
// visit out of that log (marking the log index at region entry, slicing at
// exit, dropping the departure trigger), and publishes the raw slice as a
// `jta:visitRecording` event BEFORE it publishes the departing
// user:regionMove — both cross the iframe→host boundary over the same
// postMessage channel in call order, so the host stores the slice before
// the loops Record-exit wake pulls it (the M2/M3b stash-before-regionMove
// ordering; the maze/TA precedent).
//
// Loops is the SOLE persister: this module never writes savedQueueStore.
// It converts the raw slice to the shared/actionQueue vocabulary the
// jtaQueueEngine executor replays and stashes it in a pull-once slot;
// loopState pulls via takeLastRecording() only on a successful Record-mode
// exit, and drains-and-discards it on wrong-exit / mana-out / reset. Since
// the pull clears the slot, a discarded visit can't be re-pulled by a
// later block — the next visit overwrites the slot regardless.
let _lastVisitRecording = null;

/**
 * Host-side receiver for the bridge's `jta:visitRecording` event. Converts
 * the raw performed-actions slice to actionQueue entries and stashes the
 * recording for the loops sole-persister pull. Overwrites any un-pulled
 * prior recording (a visit whose Record exit never pulled — e.g. Manual
 * mode, or a discarded capture — is simply replaced).
 * @param {{ region?: string, departureExitId?: string|null, actions?: object[] }} payload
 */
export function ingestVisitRecording(payload) {
    _lastVisitRecording = {
        actions: convertPerformedActionsToQueue(payload?.actions),
        departureExitId: payload?.departureExitId ?? null,
    };
}

/**
 * Pull-and-clear the last finalized per-visit recording. Returns null when
 * no recording is stashed. Registry hook `takeLastRecording` delegates here.
 * @returns {{ actions: object[], departureExitId: string|null }|null}
 */
export function takeLastVisitRecording() {
    const rec = _lastVisitRecording;
    _lastVisitRecording = null;
    return rec;
}

/**
 * Convert the fork's performed-actions slice into the game-agnostic
 * shared/actionQueue vocabulary the jtaQueueEngine executor consumes:
 *   - a coalesced task rep-run → one `clickTask` entry, `loops` = reps;
 *   - an item use → one `useItem` entry, `loops` = count.
 * The departure trigger (Travel / synthetic exit task) is already excluded
 * upstream by the bridge slice, so every entry here is replayable interior
 * content. Item entries carry the fork's numeric ItemType as actionId
 * (what BridgeTransport.clickItem forwards); task entries carry task_id.
 * @param {object[]} actions
 * @returns {object[]}
 */
export function convertPerformedActionsToQueue(actions) {
    const out = [];
    for (const a of Array.isArray(actions) ? actions : []) {
        if (a?.type === 'task') {
            if (typeof a.task_id !== 'number') continue;
            rememberActionName('clickTask', a.task_id, a.name);
            out.push(normalizeEntry({
                substrate: 'jta',
                actionType: 'clickTask',
                actionId: a.task_id,
                loops: (typeof a.reps === 'number' && a.reps > 0) ? a.reps : 1,
                disabled: false,
            }));
        } else if (a?.type === 'item') {
            if (a.item == null) continue;
            rememberActionName('useItem', a.item, a.name);
            out.push(normalizeEntry({
                substrate: 'jta',
                actionType: 'useItem',
                actionId: a.item,
                loops: (typeof a.count === 'number' && a.count > 0) ? a.count : 1,
                disabled: false,
            }));
        }
    }
    return out;
}

// --- The action LABELLER (plan §23.1 A8) ---
//
// A recording stores no `label`: the name of a task or an item is DERIVED from
// its id, and the substrate is the one that knows the derivation. The registry
// entry's `describeAction(entry)` is that function; a cross-substrate queue
// viewer, the jta queue panel and the loops annotation folder all call it
// rather than each carrying their own copy of the wording.
//
// jta's ids are the fork's numeric task / item ids, so the derivation needs the
// live name table. It is filled from the two places jta ever sees names: the
// performed-actions stream above (a capture always names what it performed) and
// `noteCatalogNames`, which the panel's catalogue build can hand over. An id
// never seen resolves to `'<actionType> <id>'` rather than to nothing.
const _actionNames = new Map();

function nameKey(actionType, actionId) {
    return `${actionType}:${actionId}`;
}

function rememberActionName(actionType, actionId, name) {
    if (typeof name !== 'string' || !name) return;
    _actionNames.set(nameKey(actionType, actionId), name);
}

/**
 * Feed the labeller from an action CATALOGUE (jtaActionDefs.buildCatalogFrom*).
 * @param {{tasks?: object[], items?: object[], prestige?: object[]}} catalog
 */
export function noteCatalogNames(catalog) {
    for (const group of ['tasks', 'items', 'prestige']) {
        for (const entry of (catalog?.[group] ?? [])) {
            rememberActionName(entry?.actionType, entry?.actionId, entry?.label);
        }
    }
}

/**
 * Registry hook `describeAction` — how jta says one queue entry out loud.
 * @param {object} entry - a shared actionQueue entry
 * @returns {string}
 */
export function describeJtaAction(entry) {
    if (!entry || typeof entry.actionType !== 'string') return '';
    const known = _actionNames.get(nameKey(entry.actionType, entry.actionId));
    if (known) return known;
    if (entry.actionId === null || entry.actionId === undefined) return entry.actionType;
    return `${entry.actionType} ${entry.actionId}`;
}

/** Test-only — drop the remembered names so one test cannot leak into another. */
export function _testOnly_clearActionNames() {
    _actionNames.clear();
}

// --- Zone-locations channel (Phase 1 skeleton, param-gated) ---
//
// extractZoneRules emits a jta zone's tasks as AP locations. It is
// OPT-IN: dormant by default so existing jta presets stay byte-identical
// (an entry with a no-op extractZoneRules produces the same region as one
// with none — empty locations, always-open exits, the same {jtaZone}
// payload). setJtaEmitZoneLocations(true) turns it on for the
// AP-locations preset. This proves the locations build path end-to-end
// (extracted_rules → world_generator → Generate.py → spoiler/sphere log)
// before Phase 2 adds randomization and the runtime check-reporting
// bridge.
let _emitZoneLocations = false;
export function setJtaEmitZoneLocations(on) { _emitZoneLocations = !!on; }
export function getJtaEmitZoneLocations() { return _emitZoneLocations; }

// Optional seeded perk-placement shuffle in the pipeline. User ruling
// 2026-07-08: the pipeline SHOULD be able to randomize perk placement even
// though AP fill re-randomizes at Generate.py time and is authoritative
// (§2b). null (default) = vanilla-identity canonical placement (each perk
// on its own task); a number seeds a cross-zone shuffle, bounded to the
// emitted zone range [0, _goalZone] so a perk never lands on a zone the
// layout won't emit. Either way the item POOL is the same (same 21+ perks);
// only the canonical/seed-1 placement differs — AP fill re-shuffles for
// played seeds.
let _perkShuffleSeed = null;
export function setJtaPerkShuffleSeed(seed) {
    _perkShuffleSeed = (typeof seed === 'number') ? seed : null;
    _placementCache = null;
    _universeCache = null;
}
export function getJtaPerkShuffleSeed() { return _perkShuffleSeed; }

// Goal zone = the deepest emitted zone. When set, extractZoneRules emits
// one 'Victory'-bearing location in that zone so the AP item pool contains
// a Victory for completion_condition = has("Victory") to resolve against
// (nothing auto-places Victory — the pool derives SOLELY from location
// `item` fields). Also bounds the perk shuffle. null (default) = no Victory
// emitted, matching the Phase-1 skeleton (off-path stays byte-identical).
let _goalZone = null;
export function setJtaGoalZone(zoneIdx) {
    _goalZone = (typeof zoneIdx === 'number' && zoneIdx >= 0) ? zoneIdx : null;
    _placementCache = null;
    _universeCache = null;
}
export function getJtaGoalZone() { return _goalZone; }

// Whether the goal zone carries the `Victory` item. In a shuffled spiral the
// engine owns the goal (⚖ user 2026-10-11: it goes on the last region that can
// hold an item, handed to a jta zone as a pool item, `goalOwned`), so the panel
// installs it OFF and a spiral ignores it. On, the goal zone places its own
// Victory — the worlds `buildRulesJson` writes straight from jta zones (the
// committed jta test presets). Default true: every world built before this
// flag had its Victory.
let _goalVictory = true;
export function setJtaGoalVictory(on) {
    _goalVictory = on !== false;
    _placementCache = null;
    _universeCache = null;
}
export function getJtaGoalVictory() { return _goalVictory; }

// Loose count-based zone gating, ported from the old worlds/jta apworld
// (Rules.py + Options.py): zone Z requires
//   max(0, Z - free_zones + 1 - starting_perks)
// perks — ANY perks, not specific ones, so AP fill keeps maximum freedom
// while the sphere log still follows zone order (plan §6 open-q 9, loose
// over strict). Defaults match the apworld's: only zone 0 is free, and
// zone Z then requires Z perks.
//
// The old apworld put this on the zone→zone ENTRANCE. We put it on each
// zone's LOCATIONS instead: the procgen layout drivers place zones on a
// grid and stitch arbitrary spiral exits, so region adjacency carries no
// zone ordering to hang an entrance rule on.
let _freeZones = 1;
export function setJtaFreeZones(n) {
    _freeZones = (typeof n === 'number' && n >= 1) ? Math.floor(n) : 1;
}
export function getJtaFreeZones() { return _freeZones; }

let _startingPerks = 0;
export function setJtaStartingPerks(n) {
    _startingPerks = (typeof n === 'number' && n >= 0) ? Math.floor(n) : 0;
}
export function getJtaStartingPerks() { return _startingPerks; }

/** ⛓ R6b — every key `applyPipelineConfig` reads (the registry's `pipelineConfigKeys`). */
export const JTA_PIPELINE_CONFIG_KEYS = Object.freeze([
    'datasetDoc', 'datasetFromSet', 'emitZoneLocations', 'goalZone', 'freeZones', 'startingPerks', 'perkShuffleSeed', 'goalVictory',
]);

// --- Synthetic dataset mode (Phase 5d, jta-synthetic-data-plan §4.1) ---
//
// When a dataset document is active, the pipeline reads IT instead of the
// vanilla fixture (datasets/vanilla.json): zoneCount comes from the dataset,
// zone
// tasks/perk placement come from its zones, the grant-suppression sentinel
// is the DATASET's perk count, and every emitted region's payload carries
// the dataset carriage (single-carrier + refs, ruling 4): the first jta
// region (zone 0 — linear v1 rides the spiral driver, which maps the Nth
// jta region to zone N) carries `jta_dataset` (the full document); EVERY
// jta region carries `jta_dataset_ref: {dataset_id, schema_version}`.
// procgenPlayer resolves refs at warehouse build; the bridge applies the
// dataset via window.loadGameData before task patches.
//
// null (default) keeps the vanilla path byte-identical.
let _dataset = null;
// The installed document came from the world's content set (the config's `datasetFromSet`). It is that world's alone: a
// layout that installs no document of its own must not find it. One the player imported by hand counts everywhere.
let _datasetFromSet = false;
export function setJtaDataset(dataset, { fromSet = false } = {}) {
    if (dataset != null) {
        const result = validateJtaDataset(dataset);
        if (!result.ok) {
            throw new Error(`setJtaDataset: invalid dataset:\n  ${result.errors.join('\n  ')}`);
        }
    }
    _dataset = dataset ?? null;
    _datasetFromSet = _dataset !== null && fromSet === true;
    _placementCache = null;
    _universeCache = null;
    _zoneViewCache = null;
    _libraryItemsCache = null;
}
export function getJtaDataset() { return _dataset; }
/** The document that counts for a world that installs none itself: the installed one, unless it is a content set's. */
const datasetOutsideSpiral = () => (_datasetFromSet ? null : _dataset);

// Normalized zone/task view over whichever source is active — the vanilla
// fixture or a synthetic dataset (ONE derivation; both are jta-dataset
// documents since unification U-a). Shape matches what the placement
// machinery needs: zones[zoneIdx] = { zone, tasks: [{ id,
// perk: <item name|null> }] }, plus the grant-suppression sentinel (the
// source's perk count) and the excluded task ids: the source's
// prestige.sbtv_unlock_task_ids (sbtvGatedTaskIds) — vanilla's five, [] for a
// synthetic dataset by generation.
let _zoneViewCache = null;
let _libraryItemsCache = null;
function _zoneView() {
    if (_zoneViewCache) return _zoneViewCache;
    _zoneViewCache = zoneViewOf(_dataset ?? JTA_VANILLA_DATASET);
    return _zoneViewCache;
}
function zoneViewOf(doc) {
    return {
        zones: doc.zones.map((z, i) => ({
            zone: i,
            tasks: z.tasks.map((t) => ({
                id: t.id,
                type: t.type ?? null,
                perk: t.perk != null ? (doc.perks[t.perk]?.name ?? null) : null,
            })),
        })),
        perkCount: doc.perks.length,
        excluded: sbtvGatedTaskIds(doc),
    };
}

// Memoized canonical placement, keyed by (shuffleSeed, goalZone).
let _placementCache = null; // { key, byZone: Map<zoneIdx, Map<taskId, itemName>> }
let _universeCache = null;  // { key, names: string[] }

// The tasks with no in-game unlocker (Divinity/SeeBeyondTheVeil-gated) — in
// vanilla Use Secret Fishing Spot (17), Training Dummy (28), Train at Every
// Guild (88), Write Down Some Learnings (158) and Gaze Beyond the Veil (209,
// zone 19). Unobtainable without prestige, so they are excluded from the
// location pool, the pacing walk, and the verification universe (plan §6
// open-q 10, RULED). Read from the source document: v1 (zones 0–14) left 209
// out, and a panel world with 20+ jta zones then carried a location nothing
// in a run unlocks (jta-loop-mode, 2026-10-12).
function sbtvGatedTaskIds(doc) {
    return new Set(doc?.prestige?.sbtv_unlock_task_ids ?? []);
}

// v1 filler item (plan §6 open-q 7, RULED: filler items do nothing). Held
// by every location that doesn't carry a perk or Victory, giving AP fill a
// full item pool. Classified as filler via JTA_LIBRARY_ITEMS below.
export const JTA_FILLER_ITEM_NAME = 'JtA Filler';

// Victory item name — the goal item. Matches the registry entry's
// victoryItem so resolveVictoryItem picks it up (from the pool via
// is_victory, or the registry fallback).
export const JTA_VICTORY_ITEM_NAME = 'Victory';

// Every distinct perk display name across the fork's zones — the AP item
// surface for perks. Sourced from the regenerable vanilla fixture via the
// single shared derivation (perkOrigin.activePerkItemNames); equals the
// fork's PERKS[].name (so window.grantPerk resolves these by name).
export const JTA_PERK_ITEM_NAMES = Object.freeze(activePerkItemNames(null));

// Item-classification library, merged into the pipeline's itemLib via the
// registry entry's `libraryItems` (mergeSubstrateItemLib / the panel's
// _mergedItemLib). Without it 'JtA Filler' falls through to the
// 'progression' default. Perks are progression (meaningful AP items);
// filler does nothing; Victory is the is_victory goal item.
export const JTA_LIBRARY_ITEMS = Object.freeze({
    [JTA_FILLER_ITEM_NAME]: { classification: 'filler' },
    [JTA_VICTORY_ITEM_NAME]: { classification: 'progression', is_victory: true },
    ...JTA_PERK_ITEM_NAMES.reduce((acc, name) => {
        acc[name] = { classification: 'progression' };
        return acc;
    }, {}),
});

/** The same rows for a dataset: the perks its zones place, under its names. */
function libraryItemsOf(doc) {
    const names = new Set(zoneViewOf(doc).zones.flatMap((z) => z.tasks.map((t) => t.perk).filter(Boolean)));
    return Object.freeze({
        [JTA_FILLER_ITEM_NAME]: { classification: 'filler' },
        [JTA_VICTORY_ITEM_NAME]: { classification: 'progression', is_victory: true },
        ...Object.fromEntries([...names].map((name) => [name, { classification: 'progression' }])),
    });
}

// Identity placement: each perk on its own native task.
function _placeIdentity(ensureZone) {
    const view = _zoneView();
    for (const zone of view.zones) {
        for (const t of zone.tasks) {
            if (view.excluded.has(t.id)) continue;
            if (t.perk) ensureZone(zone.zone).set(t.id, t.perk);
        }
    }
}

// Compute (memoized) the canonical item placement across the emitted zone
// range: which task location holds which perk / Victory item. Filler is the
// default at the call site (any task not in the returned map). Returns
// Map<zoneIdx, Map<taskId, itemName>>.
function _computePlacement() {
    const view = _zoneView();
    const key = `${_dataset?.dataset_id ?? ''}|${_perkShuffleSeed}|${_goalZone}|${_goalVictory}`;
    if (_placementCache && _placementCache.key === key) return _placementCache.byZone;

    const byZone = new Map();
    const ensureZone = (z) => {
        let m = byZone.get(z);
        if (!m) { m = new Map(); byZone.set(z, m); }
        return m;
    };

    if (_perkShuffleSeed != null && _goalZone != null) {
        // Seeded cross-zone shuffle, bounded to the emitted range so a perk
        // never lands on a zone the layout won't emit (which would drop it
        // from the pool). Deal each perk (in zone/task order) to a distinct
        // shuffled task slot.
        const perks = [];
        const slots = [];
        for (let z = 0; z <= _goalZone; z++) {
            const zone = view.zones[z];
            if (!zone) continue;
            for (const t of zone.tasks) {
                if (view.excluded.has(t.id)) continue;
                slots.push({ zone: z, taskId: t.id });
                if (t.perk) perks.push(t.perk);
            }
        }
        createRng(_perkShuffleSeed).shuffle(slots);
        perks.forEach((perk, i) => {
            const slot = slots[i];
            ensureZone(slot.zone).set(slot.taskId, perk);
        });
    } else {
        // Identity (default, or shuffle requested without a goal-zone bound —
        // degrade rather than risk losing perks on unemitted zones).
        _placeIdentity(ensureZone);
    }

    // Victory: the goal zone's Travel task — the check for leaving the final
    // zone (⚖ user 2026-10-11). Every zone has a Travel task and Travel holds
    // no perk, so it is free unless a perk shuffle dealt a perk onto it; then
    // the first free task of the zone takes the Victory, as before. The slot
    // is chosen even with the Victory off: scenario items keep clear of it.
    let victorySlot = null;
    if (_goalZone != null) {
        const zone = view.zones[_goalZone];
        if (zone) {
            const zoneMap = ensureZone(_goalZone);
            const free = (t) => !view.excluded.has(t.id) && !zoneMap.has(t.id);
            const slot = zone.tasks.find((t) => t.type === 'Travel' && free(t)) ?? zone.tasks.find(free);
            if (slot) {
                victorySlot = slot.id;
                if (_goalVictory) zoneMap.set(slot.id, JTA_VICTORY_ITEM_NAME);
            }
        }
    }

    _placementCache = { key, byZone, victorySlot };
    return byZone;
}

/** The goal zone's Victory task id (placed or reserved), or null. */
function _victorySlot() {
    _computePlacement();
    return _placementCache.victorySlot;
}

// The perk item names that actually reach the AP pool: the perks placed on
// emitted zones (0..goalZone). Derived from the placement map rather than
// from the source document so it tracks the SBtV exclusions and the shuffle
// bound automatically — a perk stranded on an unemitted zone is not in the
// pool and must not appear in an access rule's item_names. Sorted to match
// rule_builder's HasFromListUnique, which stores `tuple(sorted(set(...)))`.
function _perkUniverse() {
    const key = `${_dataset?.dataset_id ?? ''}|${_perkShuffleSeed}|${_goalZone}`;
    if (_universeCache && _universeCache.key === key) return _universeCache.names;

    const byZone = _computePlacement();
    const maxZone = _goalZone ?? (_zoneView().zones.length - 1);
    const names = new Set();
    for (let z = 0; z <= maxZone; z++) {
        for (const item of byZone.get(z)?.values() ?? []) {
            if (item !== JTA_VICTORY_ITEM_NAME) names.add(item);
        }
    }
    const sorted = [...names].sort();
    _universeCache = { key, names: sorted };
    return sorted;
}

// How many perks zone `zoneIdx` demands. Capped at the universe size:
// HasFromListUnique resolves to False_ when count > len(item_names), which
// would make the whole zone unreachable and fail fill.
function _perksRequiredForZone(zoneIdx, universeSize) {
    const offset = _freeZones - 1 + _startingPerks;
    return Math.min(Math.max(0, zoneIdx - offset), universeSize);
}

// Build the zone-locations result for one zone. Returns the
// extractZoneRules shape { locations, payload } where payload.ap_locations
// maps each task id to the compileRegionGraph location name
// `${region_id}__${id}`, and payload.task_patches carries the Tier-1
// grant-suppression patches (perk → Count sentinel) for this zone's
// perk-tasks. Exits are left to the layout driver (always-open) — jta
// region transitions are driven by Travel-task completion, not gated
// exits — so extractZoneRules emits no exitRules/exitPaths.
// Which of a zone's filler tasks take the world's own (scenario) items, best
// first. A JtA zone plays under the game's automation, which always finishes
// the Mandatory tasks (Travel needs them) and Travel itself, but may never
// reach a deep Normal task (the `other` threshold category — jta.md). Every
// vanilla zone has at least two Mandatory tasks, so a default
// maxItemsPerRegion of 2 never needs a Normal one.
const POOL_SLOT_TYPE_ORDER = Object.freeze(['Mandatory', 'Travel', 'Normal', 'Boss']);
function poolSlotRank(type) {
    const i = POOL_SLOT_TYPE_ORDER.indexOf(type);
    return i < 0 ? POOL_SLOT_TYPE_ORDER.length : i;
}

/**
 * Build the zone-locations result for one zone.
 *
 * `itemsToPlace` — the pool items the shuffled spiral dealt this zone (its item
 * layer, `planSpiralItems`); the goal (`Victory`) goes on the zone's Travel task
 * — the check for leaving the zone (⚖ user 2026-10-11) — and every other item
 * on a filler task, best slot first (`POOL_SLOT_TYPE_ORDER`, then task order).
 * The ones placed come back as `placedItems`. `goalOwned` — the engine places
 * the world's goal, so the zone's own Victory (`goalZone` + `goalVictory`) is
 * filler and its slot is not reserved. `locationSpecs` — `{name, item}` the
 * document already places (the APWorld hub's re-extraction): a filler task whose
 * location the document gives another item answers that item, so a region that
 * took pool items reproduces. Perk slots never move.
 */
function buildZoneLocations(zoneIdx, region_id, { itemsToPlace = [], locationSpecs = [], goalOwned = false } = {}) {
    const view = _zoneView();
    const zone = view.zones[zoneIdx];
    if (!zone) return { locations: [], payload: {}, placedItems: [] };
    const placement = _computePlacement().get(zoneIdx) ?? new Map();
    const ownItem = (taskId) => {
        const item = placement.get(taskId);
        return goalOwned && item === JTA_VICTORY_ITEM_NAME ? undefined : item;
    };
    const universe = _perkUniverse();
    const required = _perksRequiredForZone(zoneIdx, universe.length);
    // Free zones carry no access_rule at all — assembleZoneRegion omits the
    // field and world_generator emits the `True_` default, exactly as before
    // this rule existed.
    const accessRule = required > 0
        ? { rule: 'HasFromListUnique', args: { item_names: universe, count: required } }
        : null;
    const apLocations = {};
    const locations = [];
    const taskPatches = [];
    const specItem = new Map(locationSpecs
        .filter((sp) => typeof sp?.name === 'string' && typeof sp?.item === 'string')
        .map((sp) => [sp.name, sp.item]));
    const absorbed = new Map();
    const placedItems = [];
    if (itemsToPlace.length) {
        const reserved = !goalOwned && zoneIdx === _goalZone ? _victorySlot() : null;
        const free = zone.tasks
            .map((t, order) => ({ t, order }))
            .filter(({ t }) => !view.excluded.has(t.id) && ownItem(t.id) === undefined && t.id !== reserved)
            .sort((a, b) => (poolSlotRank(a.t.type) - poolSlotRank(b.t.type)) || (a.order - b.order));
        const take = (slot, item) => {
            free.splice(free.indexOf(slot), 1);
            absorbed.set(slot.t.id, item);
            placedItems.push(item);
        };
        for (const item of itemsToPlace.filter((it) => it === JTA_VICTORY_ITEM_NAME)) {
            const slot = free.find(({ t }) => t.type === 'Travel') ?? free[0];
            if (slot) take(slot, item);
        }
        for (const item of itemsToPlace.filter((it) => it !== JTA_VICTORY_ITEM_NAME)) {
            if (free.length) take(free[0], item);
        }
    }
    for (const task of zone.tasks) {
        if (view.excluded.has(task.id)) continue;
        const locationName = `${region_id}__${task.id}`;
        apLocations[task.id] = locationName;
        const own = ownItem(task.id);
        const item = own
            ?? absorbed.get(task.id)
            ?? (specItem.has(locationName) && specItem.get(locationName) !== JTA_FILLER_ITEM_NAME
                ? specItem.get(locationName) : null)
            ?? JTA_FILLER_ITEM_NAME;
        locations.push({
            id: task.id, item, position: null,
            ...(accessRule ? { access_rule: accessRule } : {}),
        });
        // Grant suppression (Q5, AP-authoritative): any task that
        // natively grants a perk gets its `perk` patched to the Count
        // sentinel (the ACTIVE source's perk count — the dataset's when one
        // is loaded) so onFullyFinishTask grants nothing locally — the perk
        // arrives only as an AP item (window.grantPerk). Applied per-region
        // on load; safe because a task can't complete before its region is
        // loaded. Independent of where the perk ITEM is placed above.
        if (task.perk) taskPatches.push({ id: task.id, perk: view.perkCount });
    }
    const payload = { ap_locations: apLocations, task_patches: taskPatches };
    if (_dataset) {
        // Dataset carriage (ruling 4, single-carrier + refs): every region
        // carries the ref; the first jta region (zone 0) carries the full
        // document. procgenPlayer's warehouse resolves refs at rules load.
        payload.jta_dataset_ref = {
            dataset_id: _dataset.dataset_id,
            schema_version: _dataset.schema_version,
        };
        if (zoneIdx === 0) payload.jta_dataset = _dataset;
    }
    return { locations, payload, placedItems };
}

/** The obstacle id prefix of a jta region's logic-only exit locks (sphere growth). */
export const JTA_EXIT_LOCK_PREFIX = 'jta_exit_lock_';

/**
 * A jta zone built to a sphere-growth (or top-down) spec: `generateZoneForSpecs`.
 *
 * ⚖ The user, 2026-10-11: a sphere jta zone exposes ONLY its planned locations
 * — each spec's item on one of the zone's tasks: the goal (`Victory`) on the
 * Travel task, the others Mandatory first (`POOL_SLOT_TYPE_ORDER`, then task
 * order). The zone's perks stay native game rewards: no perk is an AP item, no
 * location carries a perk count, and no task's grant is suppressed. The tree's
 * exit gates are LOGIC ONLY (`logicOnlyExitLocks`): the bridge does not enforce
 * an exit's rule, so leaving early is out of logic.
 *
 * `ctx.ordinal` is the zone: sphere growth's `sphereZoneOrdinal` (the Nth jta
 * node takes zone N). Location ids are the specs' ids; `ap_locations` maps each
 * hosting task to the name the compiler gives the spec's location.
 */
function generateZoneForSpecs({ region_id, exitSpecs = [], locationSpecs = [] } = {}, { ordinal = 0 } = {}) {
    const dataset = datasetOutsideSpiral();
    const view = zoneViewOf(dataset ?? JTA_VANILLA_DATASET);
    const zoneIdx = ordinal;
    const zone = view.zones[zoneIdx];
    if (!zone) {
        throw new Error(`jta: region '${region_id}' needs zone ${zoneIdx}, but the ${dataset ? 'dataset' : 'vanilla '
            + 'fixture'} has ${view.zones.length} zone(s) — lower the jta quota`);
    }
    const free = zone.tasks
        .map((t, order) => ({ t, order }))
        .filter(({ t }) => !view.excluded.has(t.id))
        .sort((a, b) => (poolSlotRank(a.t.type) - poolSlotRank(b.t.type)) || (a.order - b.order));
    if (locationSpecs.length > free.length) {
        throw new Error(`jta: region '${region_id}' (zone ${zoneIdx}) has ${free.length} task(s) to hold `
            + `${locationSpecs.length} location(s)`);
    }
    const taskOf = new Map();
    const take = (spec, slot) => { free.splice(free.indexOf(slot), 1); taskOf.set(spec, slot.t.id); };
    for (const spec of locationSpecs.filter((sp) => sp.item === JTA_VICTORY_ITEM_NAME)) {
        take(spec, free.find(({ t }) => t.type === 'Travel') ?? free[0]);
    }
    for (const spec of locationSpecs.filter((sp) => sp.item !== JTA_VICTORY_ITEM_NAME)) take(spec, free[0]);
    const locations = locationSpecs.map((sp) => ({ id: sp.id, item: sp.item ?? null, position: null }));
    const apLocations = Object.fromEntries(locationSpecs
        .map((sp) => [taskOf.get(sp), makeLocationName(region_id, sp.id, null)]));
    const payload = { jtaZone: zoneIdx, ap_locations: apLocations, task_patches: [] };
    if (dataset) {
        payload.jta_dataset_ref = { dataset_id: dataset.dataset_id, schema_version: dataset.schema_version };
        if (zoneIdx === 0) payload.jta_dataset = dataset;
    }
    const { exitPaths, obstacleDefs } = logicOnlyExitLocks(exitSpecs, JTA_EXIT_LOCK_PREFIX);
    return { locations, payload, exitPaths, obstacleDefs };
}

/**
 * ⛓ R5b — the perk names an IDENTITY placement puts on zones 0..g of `doc`, for
 * every g (sorted, as `_perkUniverse` sorts them). Pure: reads the document, not
 * the installed state. The excluded tasks follow `_zoneView`'s rule.
 */
function identityUniverses(doc) {
    const excluded = sbtvGatedTaskIds(doc);
    const names = new Set();
    return doc.zones.map((z) => {
        for (const t of z.tasks) {
            if (excluded.has(t.id) || t.perk == null) continue;
            const name = doc.perks[t.perk]?.name;
            if (name) names.add(name);
        }
        return [...names].sort();
    });
}

/** ⛓ R5b — `{zone}` whose identity universe equals a zone rule's `item_names`, or null. */
/**
 * ⛓ R6b — what the document cannot read back from its entries, at the setters'
 * own defaults: the `assumed` half of `zoneConfigFromSlot`'s answer.
 */
const JTA_ASSUMED_CONFIG = Object.freeze({ perkShuffleSeed: null, freeZones: 1, startingPerks: 0, goalVictory: true });
const JTA_UNREAD_CONFIG_KEYS = Object.freeze(Object.keys(JTA_ASSUMED_CONFIG));

/**
 * ⛓ R6b — the recorded config (`procgen_metadata.substrate_configs.jta`), kept
 * to the keys `recordablePipelineConfig` writes, in `JTA_PIPELINE_CONFIG_KEYS`
 * order; anything that is not a plain object records nothing.
 */
function recordedJtaConfig(recorded) {
    if (!recorded || typeof recorded !== 'object' || Array.isArray(recorded)) return {};
    return Object.fromEntries(JTA_PIPELINE_CONFIG_KEYS
        .filter((k) => !k.startsWith('dataset') && Object.hasOwn(recorded, k))
        .map((k) => [k, recorded[k]]));
}

function goalZoneFromUniverse(doc, payloads, locations) {
    const seen = new Set();
    for (const [region] of payloads) {
        for (const l of locations[region] ?? []) {
            const r = l?.access_rule;
            if (r?.rule === 'HasFromListUnique' && Array.isArray(r.args?.item_names)) {
                seen.add(JSON.stringify(r.args.item_names));
            }
        }
    }
    if (!seen.size) return null;
    if (seen.size > 1) return { ambiguous: `its zone rules name ${seen.size} different perk universes` };
    const want = [...seen][0];
    const universes = identityUniverses(doc);
    const g = universes.findIndex((u) => JSON.stringify(u) === want);
    return g < 0 ? null : { zone: g };
}

/** ⛓ R5b — `{zone}` of the one region of this substrate holding the victory placement, or null. */
function goalZoneFromVictory(payloads, locations) {
    const zones = [...new Set(payloads
        .filter(([region]) => (locations[region] ?? []).some((l) => l?.item === JTA_VICTORY_ITEM_NAME))
        .map(([, p]) => p.jtaZone))];
    if (zones.length > 1) return { ambiguous: `\`${JTA_VICTORY_ITEM_NAME}\` is placed in ${zones.length} zones [${zones.join(', ')}]` };
    return zones.length ? { zone: zones[0] } : null;
}

/** The zone-locations channel — the one pipeline writer of every field below. */
const ZONE_CHANNEL = '`buildZoneLocations` (the zone-locations channel of `extractZoneRules`)';

/**
 * ⛓⛓ PRESET SIDECARS D0 — **THE JTA PAYLOAD, DECLARED** (the registry's
 * `sidecarFields` slot; vocabulary in `procgenCore/sidecarFields.js`).
 * Everything the substrate writes is DERIVED — a zone ordinal, the AP location
 * map, the grant-suppression patches and the dataset carried by reference;
 * the one AUTHORED field is the engine's `manaEnabled`, a run option, which is
 * the envelope's to declare. `required` is read off the committed corpus: only
 * `jtaZone` is on every entry — the two hand-authored Python fixtures
 * (`generate-jta-substrate-test-preset.py`, `generate-jta-mixed-test-preset.py`)
 * write `jtaZone` and `manaEnabled` (and `exits`, not always) and nothing else,
 * and the zone-locations channel is opt-in. So no envelope field is claimed
 * required here either.
 */
export const JTA_SIDECAR_FIELDS = Object.freeze({
    jtaZone: Object.freeze({
        type: 'integer', required: true, derived: true,
        description: 'The zone ordinal the fork loads, emitted FIRST by `extractZoneRules` for every '
            + 'zone (the hand-authored fixtures write it too). The bridge reads `world.jtaZone` '
            + 'directly.',
    }),
    ap_locations: Object.freeze({
        type: 'object', required: false, derived: true,
        description: `Task id → AP location name (\`<region>__<task>\`), derived by ${ZONE_CHANNEL} `
            + 'when zone locations are emitted. A mismatch means a check never fires.',
        schema: Object.freeze({ additionalProperties: Object.freeze({ type: 'string' }) }),
    }),
    task_patches: Object.freeze({
        type: 'array', required: false, derived: true,
        description: `Grant-suppression patches \`{id, perk}\` derived by ${ZONE_CHANNEL}: a task `
            + 'that natively grants a perk has its perk patched to the Count sentinel, so the perk '
            + 'arrives only as an AP item.',
        schema: Object.freeze({
            items: Object.freeze({
                type: 'object',
                required: Object.freeze(['id', 'perk']),
                properties: Object.freeze({
                    id: Object.freeze({ type: 'integer' }),
                    perk: Object.freeze({ type: 'integer' }),
                }),
            }),
        }),
    }),
    jta_dataset_ref: Object.freeze({
        type: 'object', required: false, derived: true,
        description: `\`{dataset_id, schema_version}\` of a loaded dataset, written by ${ZONE_CHANNEL} on `
            + 'every region. It points at a SIBLING ENTRY (the zone-0 carrier), not a file — the '
            + 'play-time warehouse resolves it in memory and REFUSES the region when it cannot.',
        // ⛓ PRESET SIDECARS V0 — that pointer, declared: `buildWarehouse` matches
        //   `dataset_id` against a sibling's `jta_dataset.dataset_id`, and so does
        //   the hub's validity report, by reading this rather than knowing jta.
        references: Object.freeze({ field: 'jta_dataset', key: 'dataset_id' }),
        schema: Object.freeze({
            required: Object.freeze(['dataset_id', 'schema_version']),
            properties: Object.freeze({
                dataset_id: Object.freeze({ type: 'string' }),
                schema_version: Object.freeze({ type: 'integer' }),
            }),
        }),
    }),
    jta_dataset: Object.freeze({
        type: 'object', required: false, derived: true,
        description: `The whole loaded dataset, carried ONCE — on zone 0 — by ${ZONE_CHANNEL}, validated `
            + 'and identity-stamped (`stampDatasetIdentity`). A hand edit that is not re-stamped '
            + 'mismatches the identity every ref carries.',
        schema: Object.freeze({
            required: Object.freeze(['dataset_id', 'schema_version']),
            properties: Object.freeze({
                dataset_id: Object.freeze({ type: 'string' }),
                schema_version: Object.freeze({ type: 'integer' }),
            }),
        }),
    }),
});

export const substrateRegistryEntry = Object.freeze({
    // Identity / runtime
    id: 'jta',
    label: 'JtA',
    panelComponentType: 'jtaSubstrateWrapperPanel',
    loadRegionEvent: 'jta:loadRegion',

    // The panel's iframe announces this id (jtaSubstrateWrapperPanel
    // appends ?iframeId=jtaSubstrateWrapper to the iframe src).
    // procgenPlayer re-publishes the active region's loadRegionEvent
    // when this iframe reports appReady, so a page/panel reload while
    // standing in a jta region re-delivers jta:loadRegion to the
    // freshly booted bridge (same catch-up the flash family uses).
    iframeId: 'jtaSubstrateWrapper',

    // Completion-condition item emission paths use this when a jta
    // world's scenario pool contributes no is_victory item; without it
    // an emitted world has no goal and is "beaten" at sphere 0. Same
    // name bounce and runner declare (VICTORY_ITEM_NAME).
    victoryItem: 'Victory',

    // Declares the substrate exposes AP locations inside its regions
    // (every zone task = a location, opt-in via setJtaEmitZoneLocations).
    // Purely declarative today — no engine code gates on it — but the plan
    // calls for advertising it now that the zone-locations channel emits
    // real locations + a Victory goal.
    supportedFeatures: Object.freeze([
        'region_topology_from_source',
        'arbitrary_ap_locations',
    ]),

    // Item-classification library merged into the pipeline's itemLib for a
    // jta world: perk items (progression), 'JtA Filler' (filler, does
    // nothing), and 'Victory' (the is_victory goal item). A getter so a
    // loaded dataset's perk names replace the vanilla ones (memoized by
    // dataset_id); with no dataset this returns the frozen vanilla
    // JTA_LIBRARY_ITEMS object, exactly as before.
    get libraryItems() {
        if (!_dataset) return JTA_LIBRARY_ITEMS;
        if (!_libraryItemsCache || _libraryItemsCache.id !== _dataset.dataset_id) {
            _libraryItemsCache = { id: _dataset.dataset_id, lib: libraryItemsOf(_dataset) };
        }
        return _libraryItemsCache.lib;
    },
    // The same library before a world is built: under the document its content set gives it, or none.
    libraryItemsFor: (document) => {
        const doc = document ?? datasetOutsideSpiral();
        return doc ? libraryItemsOf(doc) : JTA_LIBRARY_ITEMS;
    },

    // procgenPlayer passes the sidecar entry's `playable_payload` (not
    // the whole sidecar) to this function. The bridge then reads
    // `world.jtaZone` directly. Expected payload shape for a jta
    // region:
    //   { jtaZone: <number>, exits: [...], ... }
    //
    // Exits are converted from the on-disk array form into a Map
    // keyed by exitName — same shape mazeRoom's deserializer uses —
    // because procgenPlayer.handleRegionMove calls
    // sourceWorld.exits.has(exitName) when resolving the targetExitId
    // for a region transition. Leaving exits as an array breaks that
    // lookup with "exits.has is not a function".
    deserializeWorld: (payload) => {
        const p = payload ?? {};
        const exitsArray = Array.isArray(p.exits) ? p.exits : [];
        const exitsMap = new Map();
        for (const e of exitsArray) {
            const key = e?.exitName ?? e?.exit_id;
            if (key) exitsMap.set(key, e);
        }
        return { ...p, exits: exitsMap };
    },

    // Inverse of deserializeWorld for write-to-disk. buildPresetSidecars
    // invokes this on every region during preset emission; without it
    // jta regions emitted by a procgen layout driver (e.g.
    // arrangeShuffledSpiral) would fail at sidecar build time. Only
    // the runtime-Map exits field needs special handling — everything
    // else round-trips as-is.
    serializeWorld: (world) => {
        const w = world ?? {};
        const exitsArray = w.exits instanceof Map
            ? [...w.exits.values()]
            : (Array.isArray(w.exits) ? w.exits : []);
        return { ...w, exits: exitsArray };
    },
    // ⛓ PRESET SIDECARS D0 — what that pass-through writes (above).
    sidecarFields: JTA_SIDECAR_FIELDS,
    // ⛓ PRESET SIDECARS G0 — a jta zone is SIDES only: the fork labels an exit by
    // its `side` and reads no tile, so the engine mints no `x`/`y` for it
    // (`procgenCore/regionGeometry.js`).
    regionGeometry: REGION_GEOMETRY.SIDES,
    // ⛓ PIPELINE RELAYOUT R2 (⚖ the user, relayout plan §5 Q3) — a jta exit's side
    // is its exit-choice task's LABEL ("Go North (to X)"); the task id comes from
    // the exit's index and nothing else in the payload is keyed by a side
    // (measured over the committed sidecars, M3 §22.9 #2). So it declares the
    // ONE side-agnostic declaration, and its exits move by side like the text
    // adventure's — a side may hold two.
    exitSides: SIDE_AGNOSTIC_EXIT_SIDES,
    // A content pack (`frontend/packs/jta`) → a dataset document. Lazy: no page needs it as it starts.
    documentAssembler: () => import('./jtaPackAssembly.js').then((m) => m.assembleJtaDataset),
    // The world's content set → that document, and the panel's sentences about it.
    contentDocument: (settings, io) => import('./jtaContentSet.js').then((m) => m.jtaContentDocument(settings, io)),
    contentNotes: (settings, io) => import('./jtaContentSet.js').then((m) => m.jtaContentNotes(settings, io)),
    // ⛓ PRESET SIDECARS V0 — where the payload carries its AP names. A payload
    // with no `ap_locations` (base scope: the two Python fixtures) carries none,
    // and the bridge's zone-location channel is then dormant — the reader
    // answers null and the hub's validity report says it did not check.
    apLocationNamesOf: nameMapValues('ap_locations'),
    apExitNamesOf: envelopeExitNames,

    // Host-side proxy publishing jta:playbackControl events that the
    // in-iframe bridge executes (play/stop → resume/pause the game
    // clock, step → stepTick, instant → setInstantMode, reset →
    // doEnergyReset, walkTo(exit) → drive mandatory+travel tasks then
    // take the requested exit). Null before index.js initializes.
    getPlaybackController: () => _playbackProxy,

    // Runtime — recording (M4 loops sole-persister protocol). Pull-and-clear
    // the last finalized per-visit recording the bridge stashed. Its presence
    // is what marks jta FINE-GRAINED to loops (the coarse-vs-fine
    // discriminator is `takeLastRecording` on the registry entry); loops
    // persists it to savedQueueStore only on a successful Record-mode exit.
    takeLastRecording: () => takeLastVisitRecording(),

    // Runtime — a click on an exit in a panel asks whether the player may leave (loops' action gate).
    wayOutNeeds,

    // Runtime — the action LABELLER (plan §23.1 A8). Recordings carry no
    // `label`; this is how jta names one entry for a panel, a tooltip, the
    // loops annotation folder or a cross-substrate queue viewer.
    describeAction: (entry) => describeJtaAction(entry),

    // Loop-mode capabilities (M4). jta is a FINE-GRAINED substrate:
    //   - record + playback: DECLARED — the fork performed-actions recorder
    //     is the full-visit stream (takeLastRecording above), and Playback
    //     replays the captured clickTask/useItem script through the
    //     jtaQueueEngine executor. Declaring both OPTS JTA INTO THE STRICT
    //     ACTION GATE (M3b staged enforcement): substrate actions are only
    //     possible while the queue is parked on a matching Manual/Record
    //     block. A Playback block WITHOUT a bound recording parks for live
    //     play (Manual behavior) — the walkTo/delegation auto chain is
    //     unreachable from Playback until M6's Bot radio (executeVia stays
    //     declared for that future path + the current pre-record flows).
    //   - instant: DECLARED — a Playback block drains its recorded script via
    //     the bridge's stepTick PUMP (fast batches of the fork's normal tick
    //     while the game loop is unpaused), NOT the fork's setInstantMode.
    //     setInstantMode ignores GAMESTATE.repeat_tasks and so completes every
    //     remaining rep of a task, which over-performs any recording holding a
    //     partial rep-run; a Bot block, having no recording to be unfaithful
    //     to, does use setInstantMode. Measured differential + numbers:
    //     bridge.js's pump comment and docs/json/developer/procgen/jta.md.
    //   - requiresLoopMode: DECLARED — a general contract flag (not a jta
    //     special case; omsi and future loop-game substrates adopt it too).
    //     jta regions are NOT supported outside loop mode: the fork's native
    //     economy has reset-to-zone-0 baked in, and with zones mapped to host
    //     regions a native reset IS a host teleport-to-start (the loop-mode
    //     reset teleport). The energy<->shared-pool sync + reset propagation
    //     are therefore always-on by CONTRACT (user ruling 2026-07-23). loops
    //     enforces this by refusing a manual loop-mode DISABLE while a
    //     requires-loop-mode world is loaded (preset auto-enable/disable
    //     already covers rules loads). Standalone jta play stays on the legacy
    //     ?mode=jta stack. See loop-recording.md.
    // regionMove is still the only queue-grade (block-interior) action; the
    // fine clickTask/useItem script lives in the saved recording, not the
    // block interior (jta v1 regions emit no AP locations / explores).
    loopSupport: Object.freeze({
        queueActions: Object.freeze(['regionMove']),
        manual: true,
        record: true,
        playback: true,
        instant: true,
        requiresLoopMode: true,
        executeVia: 'solver',
        recordingNotSavedWhy: 'you left by a panel, not inside the game',
    }),

    // Cross-substrate sharing: participates in the shared-mana channel.
    // The in-iframe bridge publishes the generic channel events
    // (substrate:resourceDelta/Bonus/Reset with substrateId 'jta');
    // the resourceChannels router validates them against this
    // declaration.
    //
    // items: the shareable consumable types (D2), as display NAMES —
    // grantPerk's precedent, and what "jta/Fish" namespacing reads as.
    // Derived from the source documents: dataset worlds rename items via
    // namebanks, so a static list would drift (the vanilla fixture is
    // regenerated from the fork build). The names are the loaded world's,
    // read at each call, and those of the installed dataset (an import by
    // hand, the generator's); with neither, the vanilla ones. Only this
    // list reads the loaded world: installing its dataset at a load would
    // also change what the generator builds next.
    // Behavior-slotted items (the artifacts — `behavior` non-null) are
    // non-portable and excluded per D2.
    sharing: Object.freeze({
        mana: Object.freeze({}),
        items: Object.freeze({
            getTypes: () => {
                const docs = [_loadedWorldDataset(), _dataset].filter(Boolean);
                return [...new Set((docs.length ? docs : [JTA_VANILLA_DATASET]).flatMap((doc) => doc.items)
                    .filter((it) => it && it.behavior == null
                        && typeof it.name === 'string' && it.name.length > 0)
                    .map((it) => it.name))];
            },
        }),
    }),

    // Build-time hooks (generateRegionCore / placeFromItems / etc.)
    // are omitted in v1 — procgen does not generate JtA-specific
    // region content; it just records `jtaZone` in the sidecar.
    //
    // --- Zone-based substrate metadata ---
    //
    // Layout drivers that map grid positions to ordered "zones"
    // (currently arrangeShuffledSpiral) read `zoneCount` (how many
    // discrete zones this substrate exposes — drivers refuse to
    // allocate more regions than this) and the `extractZoneRules`
    // content channel below (the sole per-zone payload contributor
    // since region-library C1 absorbed the former synthesizeZonePayload
    // hook into it).
    //
    // Total zone count — the active source document's zone count: the
    // dataset's when one is loaded (the dataset IS the game data the fork
    // will load), the vanilla fixture's otherwise. The fixture is
    // regenerated from the fork build (export-vanilla-dataset.mjs), so
    // there is no hand-synced literal to drift; the runtime still warns on
    // loadZone and refuses a bad index as a backstop.
    get zoneCount() { return (_dataset ?? JTA_VANILLA_DATASET).zones.length; },

    // Zone-locations channel: the sole per-zone playable_payload
    // contributor. `jtaZone` (the zone ordinal the fork reads to load
    // the right zone) is always emitted as the FIRST payload key —
    // absorbed here from the former synthesizeZonePayload hook
    // (region-library C1), which the engine used to compose ahead of
    // this channel's payload. Byte-identical to the pre-C1 order.
    //
    // The zone-LOCATIONS half is opt-in (setJtaEmitZoneLocations): off,
    // the payload is just {jtaZone}; on, it also emits the zone's tasks
    // as AP locations (buildZoneLocations) alongside jtaZone.
    extractZoneRules: (zoneIdx, {
        region_id, itemsToPlace, locationSpecs, goalOwned,
    } = {}) => {
        if (!_emitZoneLocations) return { locations: [], payload: { jtaZone: zoneIdx } };
        const result = buildZoneLocations(zoneIdx, region_id, { itemsToPlace, locationSpecs, goalOwned });
        return { ...result, payload: { jtaZone: zoneIdx, ...result.payload } };
    },

    // Sphere growth (and top-down): a zone built to the planned locations.
    generateZoneForSpecs,
    // The APWorld editor's Region generation form opens on Zone N for jta: a
    // jta region's own zone is the source that keeps its perks; Generate (the
    // spec path above) builds a sphere-style zone without them.
    regionSourceDefault: 'zone',

    // The shuffled spiral's item layer (`planSpiralItems`): how many pool items
    // zone `zoneIdx` can hold — its tasks that carry no perk (the zone's own
    // Victory slot included: the engine owns the goal in a spiral). Zone
    // locations off: none, the zone has no locations.
    spiralItemCapacity: (zoneIdx) => {
        if (!_emitZoneLocations) return 0;
        const view = _zoneView();
        const zone = view.zones[zoneIdx];
        if (!zone) return 0;
        const placement = _computePlacement().get(zoneIdx) ?? new Map();
        return zone.tasks.filter((t) => !view.excluded.has(t.id)
            && (!placement.has(t.id) || placement.get(t.id) === JTA_VICTORY_ITEM_NAME)).length;
    },

    // --- Stepped-spiral ② content seam (stepped-spiral-parity plan Part 3) ---
    //
    // The spiral pipeline installs a jta world's dataset + zone-locations
    // config through these hooks instead of the module-global setters, so a
    // preset can CARRY the config and the pipeline applies it deterministically:
    // ① arrange calls applyPipelineConfig BEFORE the zoneCount-gated quota
    // validation (so the validation sees the dataset's real zone count, design
    // §6.3 "run the generator before arrangement"); ② content materialises the
    // installed document onto the envelope as the editable artifact; the spiral
    // descriptor re-applies it on every deserialize (globals don't cross a
    // process boundary) and restamps a hand-edited document.
    //
    // The standalone setters (setJtaDataset etc.) stay for the CLI/test callers
    // that drive the monolith directly — this seam is a NEW caller of them, not
    // a replacement.
    //
    // Generation stays a Node concern (the profile/vanilla fixtures aren't
    // bundled): cfg carries an already-generated `datasetDoc` (the spiral-step
    // CLI / tests produce it). Every field defers to its setter's own default,
    // so applyPipelineConfig({}) resets the vanilla path exactly — a jta world
    // with no dataset config stays byte-identical to before this seam existed.
    emitsSpiralContent: true,

    // Content-source contract (region-library C3): the ② content seam reads this
    // source's installed document from `substrateConfig.jta.datasetDoc` and its
    // stamped id from the document's `dataset_id`. Naming the field here (rather
    // than hardcoding `datasetDoc` in spiralSteps) is what lets a region library
    // ride the same ② seam under its own field/id.
    spiralContentConfigKey: 'datasetDoc',

    applyPipelineConfig: (cfg) => {
        const c = cfg ?? {};
        setJtaDataset(c.datasetDoc ?? null, { fromSet: c.datasetFromSet === true });
        setJtaEmitZoneLocations(c.emitZoneLocations);
        setJtaGoalZone(c.goalZone);
        setJtaFreeZones(c.freeZones);
        setJtaStartingPerks(c.startingPerks);
        setJtaPerkShuffleSeed(c.perkShuffleSeed);
        setJtaGoalVictory(c.goalVictory);
        return getJtaDataset();
    },

    // The panel's JtA knobs (jtaProcgenParams.js), turned into the
    // `substrateConfig.jta` spiral ① installs (presetRun.buildSpiralRun asks
    // every quota substrate). `quota` = how many jta regions the world has:
    // the spiral gives the Nth one zone N, so the goal is the last of them.
    // The Victory is OFF: the spiral engine places the world's goal itself
    // (⚖ user 2026-10-11). Zone locations off
    // answers null, so the library's defaults apply — the world is the
    // location-less one it always was.
    defaultProcgenParams: DEFAULT_JTA_PROCGEN_PARAMS,
    renderProcgenParams: renderJtaProcgenParams,
    // `document` = what `contentDocument` made of the world's content set.
    pipelineConfigFromParams: ({ params = {}, quota = 0, document = null } = {}) => {
        const on = params.jtaZoneLocations ?? DEFAULT_JTA_PROCGEN_PARAMS.jtaZoneLocations;
        if (!on) return null;
        const zones = Math.min(Math.floor(Number(quota) || 0), (document ?? datasetOutsideSpiral() ?? JTA_VANILLA_DATASET).zones.length);
        const seed = Number(params.seed);
        return {
            ...(document ? { datasetDoc: document, datasetFromSet: true } : {}),
            emitZoneLocations: true,
            goalZone: zones > 0 ? zones - 1 : null,
            goalVictory: false,
            freeZones: params.jtaFreeZones ?? DEFAULT_JTA_PROCGEN_PARAMS.jtaFreeZones,
            startingPerks: params.jtaStartingPerks ?? DEFAULT_JTA_PROCGEN_PARAMS.jtaStartingPerks,
            perkShuffleSeed: (params.jtaShufflePerks && Number.isFinite(seed)) ? seed : null,
        };
    },

    // ⛓ APWORLD SUBSTRATE CHANGE R6b — the keys `applyPipelineConfig` reads,
    // declared beside it so a registry row can hold `recordablePipelineConfig`'s
    // answer to them without typing them in the test.
    pipelineConfigKeys: JTA_PIPELINE_CONFIG_KEYS,

    // ⛓⛓ R6b — **THE CONFIG A DOCUMENT RECORDS**: the installed config minus
    // `datasetDoc`, which the document already carries (the host entry's
    // `jta_dataset`). `buildRulesJson` writes it to
    // `procgen_metadata.substrate_configs.jta` for a world that realised a jta
    // region, and `zoneConfigFromSlot` prefers it over `assumed`. The defaults
    // are recorded too: they are exactly what a read-back cannot know.
    recordablePipelineConfig: () => ({
        emitZoneLocations: getJtaEmitZoneLocations(),
        goalZone: getJtaGoalZone(),
        freeZones: getJtaFreeZones(),
        startingPerks: getJtaStartingPerks(),
        perkShuffleSeed: getJtaPerkShuffleSeed(),
        goalVictory: getJtaGoalVictory(),
    }),

    // ⛓⛓ APWORLD SUBSTRATE CHANGE R5b — **THE CONFIG A DOCUMENT RECORDS FOR ITS
    // ZONES**, read back without installing anything (the hub's *Zone N* source,
    // `apworldEditor/regionContent.js`). `entries` = this substrate's sidecar
    // entries of ONE slot by region; `locations` = region → `[{name, item,
    // access_rule}]` (the placed item, or null) for EVERY region of the slot.
    // What the document records:
    //   · `datasetDoc` — the sibling that CARRIES the `jta_dataset` every
    //     `jta_dataset_ref` points at (no ref anywhere ⇒ the bundled vanilla
    //     fixture, which is what the channel writes no ref for);
    //   · `emitZoneLocations` — an entry carries `ap_locations`;
    //   · `goalZone` — read off the perk UNIVERSE a zone rule names (the perks
    //     placed on zones 0..goalZone, `_perkUniverse`), else the zone of the
    //     region holding the victory placement.
    // What it does NOT record — the shuffle seed and the zone gating — is
    // answered as `assumed` (the setters' own defaults), and the hub VERIFIES it
    // by re-extracting every committed zone; a slot that does not reproduce is
    // refused by name there, never guessed.
    // ⛓ R6b — `recorded` = the document's `procgen_metadata.substrate_configs.jta`
    //   (`recordablePipelineConfig` at compile time). A field it holds is taken
    //   over both the read-back and the assumption, and named in the answer's
    //   `recorded`; `assumed` keeps only what it lacks. Still VERIFIED.
    zoneConfigFromSlot: ({ entries = {}, locations = {}, recorded = null } = {}) => {
        const rec = recordedJtaConfig(recorded);
        const payloads = Object.entries(entries)
            .map(([region, e]) => [region, e?.playable_payload])
            .filter(([, p]) => p && typeof p === 'object' && !Array.isArray(p));
        const refs = [...new Set(payloads.map(([, p]) => p.jta_dataset_ref?.dataset_id).filter(Boolean))];
        const hosts = payloads.filter(([, p]) => p.jta_dataset && typeof p.jta_dataset === 'object');
        if (refs.length > 1) {
            return { ok: false, why: `its regions point at ${refs.length} different datasets [${refs.join(', ')}]` };
        }
        const host = refs.length
            ? hosts.find(([, p]) => p.jta_dataset.dataset_id === refs[0]) ?? null
            : (hosts[0] ?? null);
        if (refs.length && !host) {
            return { ok: false, why: `its regions point at dataset \`${refs[0]}\`, but no entry of the slot carries it` };
        }
        const datasetDoc = host ? host[1].jta_dataset : null;
        if (datasetDoc) {
            const v = validateJtaDataset(datasetDoc);
            if (!v.ok) return { ok: false, why: `the dataset \`${host[0]}\` carries is invalid: ${v.errors[0]}` };
        }
        const source = datasetDoc ?? JTA_VANILLA_DATASET;
        const goalZone = Object.hasOwn(rec, 'goalZone')
            ? (rec.goalZone === null ? null : { zone: rec.goalZone })
            : (goalZoneFromUniverse(source, payloads, locations)
                ?? goalZoneFromVictory(payloads, locations));
        if (goalZone && goalZone.ambiguous) return { ok: false, why: goalZone.ambiguous };
        const emitZoneLocations = Object.hasOwn(rec, 'emitZoneLocations') ? rec.emitZoneLocations
            : payloads.some(([, p]) => p.ap_locations && typeof p.ap_locations === 'object');
        // ⛓ With the zone locations on, the pipeline ALWAYS sets a goal zone (the
        //   deepest emitted one). No rule universe and no victory placement left in
        //   this substrate's regions (the hub relabelled the goal's holder) means
        //   the document no longer records it — `null` would silently drop the
        //   goal from every zone extracted (measured, trap 1415), so: refused.
        if (emitZoneLocations && !goalZone && !Object.hasOwn(rec, 'goalZone')) {
            return {
                ok: false,
                why: 'its goal zone is not recorded — no zone rule names the perk universe and no `jta` region '
                    + `holds the \`${JTA_VICTORY_ITEM_NAME}\` placement (give the region that holds it back its \`jta\` label)`,
            };
        }
        return {
            ok: true,
            cfg: {
                datasetDoc,
                emitZoneLocations,
                goalZone: goalZone ? goalZone.zone : null,
                ...Object.fromEntries(JTA_UNREAD_CONFIG_KEYS.filter((k) => Object.hasOwn(rec, k)).map((k) => [k, rec[k]])),
            },
            assumed: Object.fromEntries(Object.entries(JTA_ASSUMED_CONFIG).filter(([k]) => !Object.hasOwn(rec, k))),
            recorded: Object.keys(rec),
            zoneCount: source.zones.length,
            host: host ? host[0] : null,
        };
    },

    // ⛓ R5b — the zone a payload plays (the hub's "held by" test), or null.
    zoneOfPayload: (payload) => (Number.isInteger(payload?.jtaZone) ? payload.jtaZone : null),

    // The installed content document for the ② content step to materialise onto
    // the envelope as the editable artifact (null when no dataset is active).
    getSpiralContent: () => getJtaDataset(),

    // Restamp a (possibly hand-edited) dataset document: recompute the content
    // hash and rewrite the dataset_id suffix (the datasetValidator --restamp
    // path), then validate. The spiral descriptor calls this on every envelope
    // deserialize; the returned document's id lets the harness detect a real
    // content edit (id changed ⇒ invalidate the downstream regions/compile) and
    // keeps the (seed, dataset_id) Pass-B cache + id-keyed save slot honest.
    // Idempotent: an unchanged document restamps to the same id.
    onContentEdit: (doc) => {
        if (doc == null) return doc;
        stampDatasetIdentity(doc);
        const result = validateJtaDataset(doc);
        if (!result.ok) {
            throw new Error(
                `jta onContentEdit: invalid dataset after restamp:\n  ${result.errors.join('\n  ')}`,
            );
        }
        return doc;
    },
});

// Side-effect on import: register the JtA substrate so the procgen
// pipeline can resolve it without booting the panel module. Same
// pattern as mazeRoom/textAdventureSubstrateWrapper libraries — idempotent
// because index.js's host hook also calls register() in the live app.
if (!substrateRegistry.has(substrateRegistryEntry.id)) {
    substrateRegistry.register(substrateRegistryEntry);
}

import { subscribeWithReplay } from '../../app/core/eventBus.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import { getModuleEventBus } from './index.js';
import { DEFAULT_PLAYER_ID } from '../shared/playerIdUtils.js';
import { resolvePlayerId } from '../../utils/playerInference.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { JSZIP_SCRIPT, loadJSZipBrowser } from './loadJSZipBrowser.js';
import { BUNDLE_KINDS, classifyDocument, describeBundle, gunzipIfNeeded, readBundle } from './documentBundle.js';
import { putAtlases } from '../procgenCore/atlasCache.js';
import { putLevelSets } from '../procgenCore/levelSetReference.js';
import { createLibraryFront } from '../procgenCore/levelSetLibrary.js';
import { INITIALISE_DRIVER } from '../apworldEditor/initialiseDriver.js';
import { FOLDED_JSON_CLASS, foldedJsonViewHtml, wireFoldedJsonView } from './foldedJsonView.js';
import { confirmRulesLoad } from '../commonUI/otherWorldWarning.js';
import { afterPanelOpen } from '../../app/core/panelOpener.js';

const DEV_INDEX_PATH = './presets/preset_files.json';
const LIVE_INDEX_PATH = './presets/preset_files.live.json';

// Toolbar state — persisted to localStorage so the user's filters
// survive a panel close/reopen.
const TOOLBAR_LS_KEY = 'presetUI_toolbar';
// View preferences for the detail view (chart toggle, etc.).
// Separate from the toolbar so a chart-toggle render doesn't churn
// the toolbar persistence.
const VIEW_LS_KEY = 'presetUI_view';

// Loading-protection knobs. Both are deliberately generous — the
// goal is to bail when the network is genuinely stuck, not to
// interrupt large but legitimate loads.
const LOAD_FETCH_TIMEOUT_MS = 30_000;

/**
 * ⛓⛓ **WHAT COUNTS AS A rules.json IN THE PRESET INDEX** (EDITOR v3 E1c).
 * `preset_files.json` lists BARE NAMES with no types, so every consumer keys off
 * this suffix. It was five separate `endsWith('_rules.json')` literals; a
 * `.json.gz` had to be recognised in all five or in none, and five copies of one
 * fact is exactly how "in some of them" happens.
 *
 * ⚠ **NO COMMITTED PRESET IS GZIPPED, AND ONE SHOULD NOT BE**: GitHub Pages
 * already gzips on the wire (measured — `presets/seedling_playthrough/AP_1/
 * AP_1_rules.json` is 806,703 B on disk and 43,140 B with `Accept-Encoding:
 * gzip`), so a committed `.gz` buys ~nothing and costs a decode. This exists so
 * a preset directory somebody else assembled is not silently unlistable.
 */
const RULES_SUFFIX = '_rules.json';
const isRulesFileName = (name) => typeof name === 'string'
    && (name.endsWith(RULES_SUFFIX) || name.endsWith(`${RULES_SUFFIX}.gz`));
const LOAD_WATCHDOG_MS = 3_000;
const DEFAULT_VIEW_STATE = Object.freeze({
    showSphereLog: false,
    showFileList: true,
});
const DEFAULT_TOOLBAR_STATE = Object.freeze({
    query: '',
    // 'index' = preserve the order entries appear in preset_files.json
    // (the file's hand-authored / generator-emitted order). Default
    // because the user curates the index intentionally.
    sortKey: 'index',
    filters: {
        testStatus: 'any',     // any | passing | failing | unknown
        worldType: 'any',      // any | original | worldgen | vanilla | multiworld
        hasSphereLog: 'either',// either | yes | no
        hasProcgenData: 'either',
    },
});

// All custom CSS for the preset panel. Injected once into <head> by
// _ensureStylesInjected (called from every render path). Originally
// this lived inline in renderGamesList's HTML, but the detail view's
// container.innerHTML = ... wiped the <style> child every time the
// user clicked into a preset, which left the detail view rendered
// with browser defaults. The bug surfaced when the sphere-log chart's
// flex layout broke without its CSS.
const PRESET_STYLES_ID = 'presetUI-styles';
const PRESET_STYLES = `
.presets-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    margin: 8px 0 12px;
    padding: 8px 12px;
    background-color: rgba(0, 0, 0, 0.15);
    border-radius: 6px;
    font-size: 0.9em;
    color: #ccc;
}
.presets-toolbar label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}
.presets-toolbar-search {
    flex: 1 1 200px;
    min-width: 160px;
    padding: 4px 8px;
    background-color: rgba(0, 0, 0, 0.3);
    color: white;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 4px;
}
.presets-toolbar select {
    padding: 3px 6px;
    background-color: rgba(0, 0, 0, 0.3);
    color: white;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 4px;
}
.presets-container {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 16px;
}
.game-row {
    background-color: rgba(0, 0, 0, 0.1);
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
.game-name {
    margin: 0;
    color: #ddd;
    min-width: 200px;
    flex-shrink: 0;
}
.game-row-header {
    background-color: rgba(0, 0, 0, 0.3);
    border-bottom: 2px solid rgba(255, 255, 255, 0.2);
    padding: 8px 16px;
    font-weight: 600;
    color: #aaa;
    font-size: 0.85em;
    flex-wrap: nowrap;
}
.game-name-header {
    min-width: 200px;
    flex-shrink: 0;
}
.game-presets-header {
    flex: 1;
    text-align: center;
}
.test-headers {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
}
.test-header {
    width: 24px;
    text-align: center;
    cursor: help;
}
.test-badges-container {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
    margin-left: auto;
}
.test-badge-mini {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    cursor: help;
}
.test-badge-mini.test-badge-passed {
    background-color: rgba(76, 175, 80, 0.2);
    border: 1px solid rgba(76, 175, 80, 0.5);
    color: #a5d6a7;
}
.test-badge-mini.test-badge-failed {
    background-color: rgba(244, 67, 54, 0.2);
    border: 1px solid rgba(244, 67, 54, 0.5);
    color: #ef9a9a;
}
.test-badge-mini.test-badge-unknown {
    background-color: rgba(158, 158, 158, 0.2);
    border: 1px solid rgba(158, 158, 158, 0.5);
    color: #bdbdbd;
}
.test-icon-mini {
    font-size: 0.9em;
}
.game-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    flex: 1 1 auto;
    align-items: center;
}
.preset-button {
    background-color: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 6px;
    color: white;
    cursor: pointer;
    padding: 10px 15px;
    text-align: center;
    transition: background-color 0.2s;
}
.preset-button:hover {
    background-color: rgba(0, 0, 0, 0.5);
}
.preset-info {
    background-color: rgba(0, 0, 0, 0.1);
    border-radius: 8px;
    padding: 8px 12px;
    margin-bottom: 8px;
}
.preset-info h3 {
    margin: 0 0 4px;
}
.preset-info p {
    margin: 0 0 6px;
    color: #bbb;
    font-size: 0.9em;
}
.preset-info p:last-child {
    margin-bottom: 0;
}
.preset-files {
    margin-top: 8px;
}
.preset-files-header {
    display: flex;
    align-items: center;
    gap: 12px;
}
.preset-files-header h4 {
    margin: 0;
}
.preset-files-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.9em;
    color: #ccc;
    cursor: pointer;
    user-select: none;
    font-weight: normal;
}
.file-links-container {
    background-color: #111;
    border-radius: 6px;
    padding: 8px 10px;
    margin-top: 8px;
    border: 1px solid #333;
}
.preset-file-link {
    display: block;
    margin: 0;
    color: #4da6ff;
    text-decoration: underline;
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 3px;
    font-size: 0.9em;
}
.preset-file-link:hover {
    color: #80c3ff;
    background-color: #222;
}
.back-button {
    background-color: #444;
    color: white;
    border: none;
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    margin-bottom: 8px;
}
.back-button:hover {
    background-color: #555;
}
.preset-open-apworld {
    background-color: #2e7d32;
    color: #fff;
    border: 1px solid #555;
    padding: 6px 12px;
    border-radius: 4px;
    cursor: pointer;
    margin: 0 0 8px;
}
.preset-open-apworld:hover {
    background-color: #3a9440;
}
.preset-detail-header {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
}
.preset-detail-header .back-button {
    margin-bottom: 0;
}
.preset-detail-nav {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
}
.preset-nav-btn {
    background-color: #333;
    color: #ddd;
    border: 1px solid rgba(255, 255, 255, 0.1);
    padding: 6px 10px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.9em;
}
.preset-nav-btn:hover:not([disabled]) {
    background-color: #444;
    color: white;
}
.preset-nav-btn[disabled] {
    opacity: 0.4;
    cursor: not-allowed;
}
.preset-sphere-section {
    margin-top: 8px;
    padding: 8px 10px;
    background-color: rgba(0, 0, 0, 0.1);
    border-radius: 6px;
}
.preset-sphere-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.95em;
    color: #ccc;
    cursor: pointer;
    user-select: none;
}
.preset-sphere-chart {
    margin-top: 8px;
    max-height: 320px;
    overflow-y: auto;
    font-family: 'Consolas', monospace;
}
.preset-sphere-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 0;
    font-size: 0.85em;
    color: #ddd;
}
.preset-sphere-row.preset-sphere-header {
    color: #888;
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    padding-bottom: 4px;
    margin-bottom: 4px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.4px;
}
.preset-sphere-cell-num {
    width: 60px;
    text-align: right;
    flex-shrink: 0;
}
.preset-sphere-cell-count {
    width: 50px;
    text-align: right;
    flex-shrink: 0;
    color: #aaa;
}
.preset-sphere-cell-bar {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    display: flex;
    gap: 2px;
    white-space: nowrap;
}
.preset-sphere-tile {
    display: inline-block;
    width: 10px;
    height: 14px;
    background-color: #4da6ff;
    border-radius: 1px;
    flex-shrink: 0;
}
.preset-sphere-tile-enriched {
    cursor: pointer;
}
.preset-sphere-tile-enriched:hover {
    outline: 1px solid #fff;
    outline-offset: 1px;
}
.preset-sphere-tile-completed {
    background-color: #6abf6a;
}
.preset-sphere-tile-current {
    background-color: #ffb84d;
}
.preset-sphere-tile-future {
    background-color: #4da6ff;
}
.preset-sphere-empty {
    color: #888;
    font-style: italic;
    padding: 6px 0;
    font-size: 0.9em;
}
.preset-procgen-section {
    margin-top: 8px;
}
.preset-procgen-section:empty {
    margin-top: 0;
}
/* Playback-bot styles moved to frontend/modules/playbackBot/playbackBot.css
   when the widget moved into its own module + panel (Phase 1 of the
   playback-bot refactor). The .playback-control-bar styles also live
   there now since the bar is mounted in both the maze panel and the
   playback-bot panel. */
.preset-procgen-title {
    margin: 0 0 4px;
    color: #ddd;
    padding: 6px 10px;
    background-color: rgba(80, 130, 180, 0.2);
    border-left: 3px solid rgba(80, 130, 180, 0.6);
    border-radius: 4px;
}
.preset-procgen-subtitle {
    margin: 8px 0 4px;
    color: #ccc;
    font-size: 0.95em;
}
.preset-procgen-summary {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 4px 16px;
    padding: 8px 12px;
    background-color: rgba(0, 0, 0, 0.1);
    border-radius: 4px;
    font-size: 0.9em;
    color: #ccc;
}
.preset-procgen-summary strong {
    color: #aaa;
    margin-right: 4px;
    font-weight: 500;
}
.preset-procgen-stop-ok {
    color: #a5d6a7;
}
.preset-procgen-stop-warn {
    color: #ffcc80;
}
.preset-procgen-grow-detail {
    color: #888;
    font-size: 0.9em;
}
.preset-procgen-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85em;
    margin-top: 4px;
}
.preset-procgen-table th,
.preset-procgen-table td {
    text-align: left;
    padding: 4px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}
.preset-procgen-table th {
    color: #888;
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.85em;
    letter-spacing: 0.4px;
    background-color: rgba(0, 0, 0, 0.2);
}
.preset-procgen-table tr:hover td {
    background-color: rgba(255, 255, 255, 0.03);
}
.error-message {
    background-color: rgba(244, 67, 54, 0.1);
    border-left: 3px solid #f44336;
    padding: 16px;
    border-radius: 4px;
    margin-top: 16px;
}
.preset-loading {
    background-color: rgba(80, 130, 180, 0.1);
    border-left: 3px solid rgba(80, 130, 180, 0.6);
    padding: 6px 10px;
    border-radius: 4px;
    margin-top: 8px;
    color: #ccc;
    font-size: 0.9em;
}
.success-message {
    background-color: rgba(76, 175, 80, 0.1);
    border-left: 3px solid #4CAF50;
    padding: 6px 10px;
    border-radius: 4px;
    margin: 8px 0 0;
}
.success-message-headline {
    font-weight: 500;
}
.success-message-counts {
    margin-top: 2px;
    font-size: 0.9em;
    color: #a0a0a0;
}
.multiworld-seeds {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
}
.multiworld-seed-block {
    background-color: rgba(0, 0, 0, 0.2);
    padding: 10px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.1);
}
.seed-number {
    font-weight: bold;
    color: #ccc;
    margin-bottom: 8px;
    display: block;
}
.seed-players {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.player-info {
    display: flex;
    align-items: center;
    gap: 8px;
}
.preset-player-button {
    background-color: rgba(50, 100, 150, 0.7);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 4px;
    color: white;
    cursor: pointer;
    padding: 5px 10px;
    text-align: center;
    transition: background-color 0.2s;
    min-width: 40px;
}
.preset-player-button:hover {
    background-color: rgba(70, 120, 170, 0.9);
}
.player-details {
    font-size: 0.9em;
    color: #bbb;
}
.multiworld-container {
    background-color: rgba(0, 0, 0, 0.1);
    border-radius: 8px;
    padding: 16px;
    margin-bottom: 16px;
}
.placement-badge {
    display: inline-block;
    font-size: 0.65em;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 3px;
    margin-left: 6px;
    vertical-align: middle;
    line-height: 1;
}
.placement-vanilla {
    background-color: rgba(156, 39, 176, 0.3);
    border: 1px solid rgba(156, 39, 176, 0.6);
    color: #ce93d8;
}
`;

/**
 * Filter the presets index by the toolbar's query and filter
 * settings, then sort the surviving entries by the toolbar's sort
 * key. Pure for testability — no DOM, no localStorage.
 *
 * Input:
 *   presets — the full preset_files.json object (gameDirectory → gameData).
 *   toolbarState — { query, sortKey, filters }.
 *
 * Output:
 *   Array of [gameDirectory, gameData] tuples in render order. The
 *   'metadata' top-level key is dropped automatically.
 *
 * The downstream renderer groups these by gameData.name (so directories
 * sharing a display name appear under one row); filtering and sorting
 * happen pre-grouping.
 */
export function filterAndSortPresets(presets, toolbarState = DEFAULT_TOOLBAR_STATE) {
    if (!presets) return [];
    const state = { ...DEFAULT_TOOLBAR_STATE, ...toolbarState,
        filters: { ...DEFAULT_TOOLBAR_STATE.filters, ...(toolbarState?.filters ?? {}) } };
    const entries = Object.entries(presets).filter(([k]) => k !== 'metadata');
    const filtered = entries.filter((e) =>
        entryMatchesQuery(e, state.query) && entryMatchesFilters(e, state.filters));
    return filtered.slice().sort((a, b) => comparePresetEntries(a, b, state.sortKey));
}

function entryMatchesQuery(entry, query) {
    if (!query) return true;
    const [gameDirectory, gameData] = entry;
    const q = query.toLowerCase();
    const name = (gameData?.name ?? '').toLowerCase();
    const dir = (gameDirectory ?? '').toLowerCase();
    return name.includes(q) || dir.includes(q);
}

function folderHasSphereLog(folder) {
    return (folder?.files ?? []).some((f) => f.endsWith('_sphere_log.jsonl'));
}

function entryMatchesFilters(entry, filters) {
    const [gameDirectory, gameData] = entry;
    const folders = Object.values(gameData?.folders ?? {});

    // Test status — based on the gameData.test_results map.
    if (filters.testStatus !== 'any') {
        const tr = gameData?.test_results;
        const results = tr ? Object.values(tr).filter(Boolean) : [];
        const anyPassed = results.some((r) => r.passed === true);
        const anyFailed = results.some((r) => r.passed === false);
        if (filters.testStatus === 'passing' && !anyPassed) return false;
        if (filters.testStatus === 'failing' && !anyFailed) return false;
        if (filters.testStatus === 'unknown' && (anyPassed || anyFailed)) return false;
    }

    // World type — directory suffix-based, except 'multiworld' which
    // is the literal directory name. 'original' = no suffix.
    if (filters.worldType !== 'any') {
        const dir = gameDirectory ?? '';
        const isWorldgen = dir.includes('_worldgen');
        const isVanilla = dir.includes('_vanilla');
        const isMultiworld = dir === 'multiworld';
        if (filters.worldType === 'worldgen' && !isWorldgen) return false;
        if (filters.worldType === 'vanilla' && !isVanilla) return false;
        if (filters.worldType === 'multiworld' && !isMultiworld) return false;
        if (filters.worldType === 'original'
            && (isWorldgen || isVanilla || isMultiworld)) return false;
    }

    // Has sphere log — at least one folder has a *_sphere_log.jsonl file.
    if (filters.hasSphereLog !== 'either') {
        const has = folders.some(folderHasSphereLog);
        if (filters.hasSphereLog === 'yes' && !has) return false;
        if (filters.hasSphereLog === 'no' && has) return false;
    }

    // Has procgen data — at least one folder has has_procgen_data === true.
    if (filters.hasProcgenData !== 'either') {
        const has = folders.some((f) => f?.has_procgen_data === true);
        if (filters.hasProcgenData === 'yes' && !has) return false;
        if (filters.hasProcgenData === 'no' && has) return false;
    }

    return true;
}

function seedCount(data) {
    return Object.keys(data?.folders ?? {}).length;
}

function testPassCount(data) {
    const tr = data?.test_results;
    if (!tr) return 0;
    return Object.values(tr).filter((r) => r?.passed === true).length;
}

/**
 * The preset card's driver label for `computeProcgenStats`' answer. `escape`
 * is the card's HTML escaper (the source game is document text).
 */
export function procgenDriverLabel(stats, escape = (s) => s) {
  if (stats.driver === 'top-down') {
    return stats.sourceGame ? `Top-down (${escape(stats.sourceGame)})` : 'Top-down';
  }
  if (stats.driver === 'grid-growth') return 'Grid-growth';
  // ⛓ APWORLD SUBSTRATE CHANGE S1 — a slot the APWorld Editor initialised in place.
  if (stats.driver === INITIALISE_DRIVER) {
    return stats.sourceGame
      ? `Initialised in the APWorld Editor (${escape(stats.sourceGame)})`
      : 'Initialised in the APWorld Editor';
  }
  // procgen_metadata absent (older procgen output) — preset_sidecars
  // is present but we don't know the driver. Label honestly.
  return 'Procgen (driver unknown)';
}

/**
 * Compute procgen-specific stats for a loaded rules.json. Pure for
 * testability. Returns null when the rules.json carries no procgen
 * data (i.e. no preset_sidecars), signalling the renderer to skip
 * the entire procgen section.
 *
 * Output shape:
 *   {
 *     driver,           // 'top-down' | 'grid-growth' | null (older outputs)
 *     sourceGame,       // top-down only
 *     sourceCounts,     // top-down only — { regions, locations, exits, logic_gates }
 *     stopReason,
 *     gridDims,         // { width, height } or null
 *     regionCount,
 *     substrateCounts,  // { [substrateId]: count }
 *     regions,          // [{ name, substrate, exits, locations, width, height, density }]
 *     totalLogicGates,  // count of clear_set_type='rule' obstacles
 *     outputCounts,     // { regions, locations, exits, logic_gates }
 *   }
 *
 * Per-region "exits" excludes back-exits and teleporters (those don't
 * represent additional connections from the source's perspective —
 * they're inverse-direction pairs / cross-grid jumps). Locations are
 * counted as items that carry an AP-canonical locationName.
 */
export function computeProcgenStats(rulesData, playerId = '1') {
    if (!rulesData?.preset_sidecars) return null;
    const sidecars = rulesData.preset_sidecars[playerId];
    if (!sidecars || Object.keys(sidecars).length === 0) return null;

    const meta = rulesData.procgen_metadata?.[String(playerId)] ?? {};
    const substrateCounts = {};
    const regions = [];
    let totalLogicGates = 0;
    let regionsAutoGrew = 0;

    for (const [name, entry] of Object.entries(sidecars)) {
        const substrate = entry?.substrate ?? 'unknown';
        substrateCounts[substrate] = (substrateCounts[substrate] ?? 0) + 1;

        const pp = entry?.playable_payload ?? {};
        const exitList = Array.isArray(pp.exits) ? pp.exits : [];
        const exits = exitList.filter((e) => !e?.isBackExit && !e?.isTeleporter).length;
        const itemList = Array.isArray(pp.items) ? pp.items : [];
        const locations = itemList.filter((i) => i?.locationName).length;
        const width = Number.isFinite(pp.width) ? pp.width : 0;
        const height = Number.isFinite(pp.height) ? pp.height : 0;
        const area = width * height;
        const density = area > 0 ? (exits + locations) / area : 0;

        // Auto-grow telemetry from generateRegionCore. growAttempts ≥ 1
        // means topDownRegionSize under-provisioned this region and the
        // substrate had to retry at a larger size — the signal we tune
        // the formula against.
        const growTelemetry = entry?.grow_telemetry ?? null;
        const growAttempts = growTelemetry?.grow_attempts ?? 0;
        if (growAttempts > 0) regionsAutoGrew += 1;
        const requestedSize = growTelemetry?.requested_size ?? null;

        regions.push({
            name, substrate, exits, locations, width, height, density,
            growAttempts,
            requestedSize, // null when telemetry absent
        });

        const obstacleLib = pp.obstacleLib ?? {};
        for (const def of Object.values(obstacleLib)) {
            if (def?.clear_set_type === 'rule') totalLogicGates += 1;
        }
    }

    return {
        driver: meta.driver ?? null,
        sourceGame: meta.source_game ?? null,
        sourceCounts: meta.source_counts ?? null,
        stopReason: meta.stop_reason ?? null,
        gridDims: meta.grid_dims ?? null,
        regionCount: regions.length,
        substrateCounts,
        regions,
        totalLogicGates,
        regionsAutoGrew,
        outputCounts: {
            regions: regions.length,
            locations: regions.reduce((s, r) => s + r.locations, 0),
            exits: regions.reduce((s, r) => s + r.exits, 0),
            logic_gates: totalLogicGates,
        },
    };
}

/**
 * Parse a sphere log JSONL file's contents and return an ordered array
 * of `{ integerSphere, fractionalCount, sphereIndices }` entries, one
 * per integer sphere that appeared. Pure for testability.
 *
 * Each input line is JSON; one line is metadata, the rest are
 * state_update lines with a `sphere_index` string of shape `"<int>"`
 * or `"<int>.<sub>"`. Lines with malformed or missing sphere_index
 * are silently skipped.
 *
 * Output is sorted ascending by integerSphere. Integer spheres with
 * zero count are NOT emitted (the chart skips empty rows rather than
 * leaving gaps).
 *
 * `sphereIndices` is the sequence of raw sphere_index strings that
 * fell into this integer bucket, in JSONL order. Used to address
 * individual fractional cells in the chart for tooltip / click
 * targeting.
 */
export function parseSphereLogShape(jsonlText) {
    if (!jsonlText) return [];
    const indicesByInt = new Map();
    for (const rawLine of jsonlText.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;
        let parsed;
        try { parsed = JSON.parse(line); } catch (e) { continue; }
        if (parsed?.type !== 'state_update') continue;
        const sphereIndex = parsed.sphere_index;
        if (typeof sphereIndex !== 'string') continue;
        const intPart = sphereIndex.split('.')[0];
        const intSphere = Number.parseInt(intPart, 10);
        if (!Number.isFinite(intSphere)) continue;
        if (!indicesByInt.has(intSphere)) indicesByInt.set(intSphere, []);
        indicesByInt.get(intSphere).push(sphereIndex);
    }
    return [...indicesByInt.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([integerSphere, sphereIndices]) => ({
            integerSphere,
            fractionalCount: sphereIndices.length,
            sphereIndices,
        }));
}

/**
 * Build a per-fractional-sphere enrichment map from sphereState's
 * sphere data. Pure for testability.
 *
 * Input: an array of sphere entries as returned by
 * sphereState.getSphereData() — each `{ sphereIndex, integerSphere,
 * fractionalSphere, locations, ... }`.
 *
 * Output: a Map keyed by sphereIndex string ('0.1' etc.) with values
 * { sphereIndex, locations: string[], status: 'completed' | 'current'
 * | 'future' | 'unknown', items?: Map<location, itemName> }.
 *
 * `currentSphere` is sphereState's current sphere (`{ integerSphere,
 * fractionalSphere }`). When provided, every entry's status is
 * computed by comparing index ordering to the current. `checkedLocations`
 * is the player's checked-locations Set; sphere is "completed" when
 * all its locations are checked. When neither is supplied, status is
 * 'unknown'.
 *
 * `locationItems` is a Map<locationName, { name, player }> as exposed
 * by stateManager.getStaticData().locationItems. When supplied AND
 * `showLocationItems` is true, each enrichment entry gains an
 * `items` Map<locationName, itemName> for tooltip rendering.
 *
 * Used by the presetUI sphere log chart to build tooltip + click
 * data after sphereState publishes dataLoaded.
 */
export function buildSphereEnrichment(sphereData, opts = {}) {
    const map = new Map();
    if (!Array.isArray(sphereData)) return map;
    const {
        currentSphere = null,
        checkedLocations = null,
        locationItems = null,
        showLocationItems = false,
    } = opts;
    const cur = currentSphere
        ? [currentSphere.integerSphere ?? 0, currentSphere.fractionalSphere ?? 0]
        : null;
    const includeItems = showLocationItems && locationItems
        && typeof locationItems.get === 'function';
    for (const sphere of sphereData) {
        const sphereIndex = sphere?.sphereIndex;
        if (typeof sphereIndex !== 'string') continue;
        const locations = Array.isArray(sphere.locations) ? sphere.locations : [];
        let status = 'unknown';
        if (cur) {
            const here = [sphere.integerSphere ?? 0, sphere.fractionalSphere ?? 0];
            const cmp = here[0] !== cur[0] ? here[0] - cur[0] : here[1] - cur[1];
            if (cmp < 0) status = 'completed';
            else if (cmp === 0) status = 'current';
            else status = 'future';
        }
        // Refine "completed" when we have checked-location truth: all
        // locations checked → completed; some unchecked → demote.
        if (checkedLocations && locations.length > 0) {
            const allChecked = locations.every((loc) => checkedLocations.has(loc));
            if (status === 'completed' && !allChecked) status = 'current';
            else if (status === 'current' && allChecked) status = 'completed';
        }
        const entry = { sphereIndex, locations, status };
        if (includeItems) {
            const items = new Map();
            for (const loc of locations) {
                const placement = locationItems.get(loc);
                const name = placement?.name;
                if (name) items.set(loc, name);
            }
            if (items.size > 0) entry.items = items;
        }
        map.set(sphereIndex, entry);
    }
    return map;
}

/**
 * Compute next/previous navigation targets for the detail view, based
 * on the games-list's current ordering. Pure for testability.
 *
 * Inputs:
 *   tuples — Array of { gameDirectory, seedName, playerId } in the
 *     order produced by the most recent renderGamesList call.
 *   presets — The full preset_files.json (used to look up display names).
 *   selected — { gameDirectory, seedName, playerId } identifying the
 *     currently-loaded preset.
 *
 * Returns { prevGame, prevSeed, nextSeed, nextGame } where each value
 * is either null or a tuple-with-label `{ gameDirectory, seedName,
 * playerId, label }`. label is the display name of the target game,
 * used in button tooltips.
 *
 * Game-level nav (prevGame/nextGame) jumps to the FIRST tuple of the
 * adjacent display-name group. Seed-level nav (prevSeed/nextSeed)
 * stays within the same gameDirectory.
 */
export function computeDetailNav(tuples, presets, selected) {
    const result = { prevGame: null, prevSeed: null, nextSeed: null, nextGame: null };
    if (!Array.isArray(tuples) || tuples.length === 0 || !selected) return result;

    const gameNameOf = (gameDirectory) => presets?.[gameDirectory]?.name ?? gameDirectory;
    const tagged = tuples.map((t) => ({ ...t, label: gameNameOf(t.gameDirectory) }));

    const idx = tagged.findIndex((t) =>
        t.gameDirectory === selected.gameDirectory
        && t.seedName === selected.seedName
        && (t.playerId ?? null) === (selected.playerId ?? null));
    if (idx === -1) return result;
    const current = tagged[idx];

    // Seed-level nav: previous/next tuple within the same gameDirectory.
    for (let i = idx - 1; i >= 0; i -= 1) {
        if (tagged[i].gameDirectory === current.gameDirectory) {
            result.prevSeed = tagged[i];
            break;
        }
        // Different gameDirectory — but could be the same display name
        // (e.g. alttp vs alttp_vanilla). Stop; "prev seed" is per
        // gameDirectory, not per display name.
        break;
    }
    for (let i = idx + 1; i < tagged.length; i += 1) {
        if (tagged[i].gameDirectory === current.gameDirectory) {
            result.nextSeed = tagged[i];
            break;
        }
        break;
    }

    // Game-level nav: previous/next display-name group's first tuple.
    // Display-name groups can span multiple gameDirectories; we walk
    // back to the start of the current group, then one step before
    // that is the LAST tuple of the previous group, and the first
    // tuple in that group is what we want.
    const groupStart = (i) => {
        let j = i;
        while (j > 0 && tagged[j - 1].label === tagged[j].label) j -= 1;
        return j;
    };
    const groupEnd = (i) => {
        let j = i;
        while (j + 1 < tagged.length && tagged[j + 1].label === tagged[j].label) j += 1;
        return j;
    };
    const myStart = groupStart(idx);
    if (myStart > 0) {
        const prevGroupEnd = myStart - 1;
        result.prevGame = tagged[groupStart(prevGroupEnd)];
    }
    const myEnd = groupEnd(idx);
    if (myEnd + 1 < tagged.length) {
        result.nextGame = tagged[myEnd + 1];
    }

    return result;
}

function comparePresetEntries(a, b, sortKey) {
    const [, aData] = a;
    const [, bData] = b;
    switch (sortKey) {
        case 'name':
            return (aData?.name ?? '').localeCompare(bData?.name ?? '');
        case 'seedCount':
            // Most seeds first; tiebreaker: name A→Z.
            return seedCount(bData) - seedCount(aData)
                || (aData?.name ?? '').localeCompare(bData?.name ?? '');
        case 'testPassCount':
            // Most passing tests first; tiebreaker: name A→Z.
            return testPassCount(bData) - testPassCount(aData)
                || (aData?.name ?? '').localeCompare(bData?.name ?? '');
        case 'index':
        default:
            // Preserve Object.entries insertion order. Array.prototype.sort
            // is stable in modern JS, so returning 0 keeps the input
            // ordering intact.
            return 0;
    }
}

/**
 * Decide which preset index file to load. Pure for testability.
 *
 * Selection order:
 *   1. ?index=live / ?index=dev URL override wins.
 *   2. github.io hostname → live index.
 *   3. Anything else (localhost, file://, intranet) → dev index.
 *
 * Returns { path, isLive } where `path` is the URL to fetch and
 * `isLive` reflects what the caller is *trying* to load (so a 404
 * fallback can decide whether to retry with the dev index).
 */
export function selectIndexFile({ hostname = '', search = '' } = {}) {
    const params = new URLSearchParams(search);
    const override = params.get('index');
    if (override === 'live') return { path: LIVE_INDEX_PATH, isLive: true };
    if (override === 'dev') return { path: DEV_INDEX_PATH, isLive: false };
    const isLive = (hostname || '').includes('github.io');
    return {
        path: isLive ? LIVE_INDEX_PATH : DEV_INDEX_PATH,
        isLive,
    };
}

/**
 * ⛓⛓⛓ **"OPEN IN APWORLD EDITOR" — ONE DESCRIPTOR, TWO SCREENS** (APWORLD
 * EDITOR HUB slice H2; ⚖ user: *"in the screen in the Presets panel that
 * displays after a preset has been opened, I want a button to open the data in
 * the APWorld Editor"*).
 *
 * ⛔ **THE EVENT IS `ui:activatePanel`, NOT `apworldEditor:loadRules`**, and
 * that is a measured choice rather than a shortcut. The hub already HOLDS this
 * document: a preset load publishes `files:jsonLoaded`, the state manager
 * re-emits it as `stateManager:rawJsonDataLoaded`, and the hub opens a session
 * on that. The focus-safe `apworldEditor:loadRules` channel exists for loads
 * that must NOT go global (the pipeline's and the marking tool's hand-offs) —
 * a preset load already went global, so handing the document over a second
 * time would open a SECOND session boundary and throw away whatever the person
 * had already edited.
 *
 * ⛓ The markup and the wiring read the SAME `id` off this object, so a rename
 * cannot leave a handler querying a selector nothing renders — two gates, one
 * opener.
 */
export const APWORLD_EDITOR_BUTTON = Object.freeze({
    id: 'open-in-apworld-editor',
    label: 'Open in APWorld Editor',
    title: 'Raise the APWorld Editor panel, which already holds this document — '
        + 'the preset load published it app-wide.',
    event: 'ui:activatePanel',
    payload: Object.freeze({ panelId: 'apworldEditorPanel' }),
});

/**
 * ⛓ A flat-layout folder button's face: its label and V badge. rules F3 (⚖ user
 * 2026-10-10, ruling A): both are the SLOT's — `preset_files.json` holds
 * `is_vanilla` / `label` on the folder's `games[i]`, never at folder level — so a
 * one-slot folder shows its slot's, and a multi-slot folder shows neither (no
 * all/any rule picks a slot).
 */
export function presetButtonFace(folderData) {
    const slot = folderData?.games?.length === 1 ? folderData.games[0] : {};
    return { label: slot.label, isVanilla: !!slot.is_vanilla };
}

/** ⛓ The control's markup, from the descriptor above and nothing else. */
export function apworldEditorButtonHtml(button = APWORLD_EDITOR_BUTTON) {
    const esc = (unsafe) => String(unsafe)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    return `<button class="preset-open-apworld" id="${esc(button.id)}" `
        + `title="${esc(button.title)}">${esc(button.label)}</button>`;
}

/**
 * ⛓⛓ F3 — **THE LAB SETS VERSION WHOSE RULES ARE LOADED NOW**: `{lineage_id, entry_id, rulesRef, levelSets}`, or null.
 * Runtime only, never persisted (a reload has no Lab sets load in force). `rules` is the very object the intake
 * handed to `files:jsonLoaded`, which `stateManager` keeps as `lastRawJsonPayload.rawJsonData` (no copy). Any other
 * load (a preset, the original game, a bundle, a rules file, a restore) publishes ANOTHER object, so `labOriginOf`
 * stops answering without that path having to clear anything. ⛔ A bundle with the same content is NOT "from Lab
 * sets" (⚖ the maintainer 2026-12-03): it is another object.
 * The rules are held WEAKLY (`rulesRef`, a WeakRef): after a later load the Lab sets document is not kept alive for
 * the page's life by this record (a collected object can never be `===` the current one, so the answer is the same),
 * and `levelSets` keeps only `{set_id, content_hash}` copies, never set documents.
 */
let labOrigin = null;

/**
 * ⛓⛓ **THE BUNDLE DOOR'S MEMBER INTAKE — ONE FUNCTION, TWO CALLERS** (document library B6).
 *
 * What a bundle's members do once read: region atlases → `putAtlases` (the Region Map's `atlasCache`), level sets
 * → `putLevelSets` (`levelSetCache`, under the computed hash), one notification naming what was cached and what was
 * not, then the rules member → `host.displayLoadedJsonFileDetails`. Its callers are the zip branch of
 * `PresetUI.loadDocumentFile` (`sourceName` = the file's name) and the "Lab sets" list's Load
 * (`labSetsSection.js`, `sourceName` = the version's name; its members are read from the library BY FINGERPRINT
 * first). ⛔ There is no second copy: the two doors cannot drift. The zip path's bytes are pinned in
 * `presetIntake.test.js`, written green BEFORE this was factored out of `loadDocumentFile`.
 *
 * @param {{eventBus: object, displayLoadedJsonFileDetails: Function}} host  the panel
 * @param {{members: Array<{kind: string, name: string, doc: object}>, notes?: string[], sourceName: string}} intake
 *   `members` in `BUNDLE_KINDS` order (as `readBundle` gives them), exactly one of kind `rules`
 * @returns {{atlases: string[], levelSets: Array<{set_id: string, content_hash: string}>}} what was put
 */
export function intakeBundleMembers(host, { members, notes = [], sourceName }) {
  const rules = members.find((m) => m.kind === 'rules');
  if (!rules) throw new Error(`${sourceName} carries no rules member — nothing loaded`);
  // ⛓ F3 — every intake starts unrecorded; only a Lab sets Load records its version, AFTER its intake
  labOrigin = null;
  /**
   * ⛓ region-map atlas-cache — **THE BUNDLE'S REGION ATLAS GOES TO THE HOST CACHE**, keyed by its own
   * `atlas_id`, BEFORE the rules are published: the rules name that id in `region_atlas[p]` and carry no
   * body, so this is the one moment the host holds both (`procgenCore/atlasCache.js`; the Region Map reads it).
   */
  const atlases = members.filter((m) => m.kind === 'region-atlas');
  putAtlases(atlases.map((m) => m.doc));
  /**
   * ⛓ S3 — **AND THE BUNDLE'S LEVEL SET GOES TO ITS HOST CACHE**, the same moment and for the same reason:
   * the rules name it (`region_atlas[p].level_set = {set_id, content_hash}`) and carry no body. Held under its
   * own `set_id` WITH its computed content hash (`procgenCore/levelSetReference.js`), so a reader that asks by
   * the rules' hash is told of a mismatch rather than served the wrong set. ⛓ S4: the Flash panel's AP load delivers it.
   */
  const levelSets = members.filter((m) => m.kind === 'level-set');
  const heldSets = putLevelSets(levelSets.map((m) => m.doc));
  const isCached = (m) => m.kind === 'region-atlas' || m.kind === 'level-set';
  const others = members.filter((m) => m.kind !== 'rules' && !isCached(m));
  if (others.length || notes.length || atlases.length || levelSets.length) {
    const cached = [
      ...atlases.map((m) => `${m.kind} (\`${m.name}\`) as ${m.doc.atlas_id}`),
      ...levelSets.map((m) => `${m.kind} (\`${m.name}\`) as ${
        heldSets.some((r) => r.set_id === m.doc.set_id) ? m.doc.set_id : '(NOT held: no set_id)'}`),
    ];
    const skipped = [...others.map((m) => `${m.kind} (\`${m.name}\`)`), ...notes];
    host.eventBus.publish('ui:notification', {
      type: 'info',
      message: `${sourceName}: loaded the rules member`
        + `${cached.length ? `; CACHED — ${cached.join(', ')}` : ''}`
        + `${skipped.length ? `; NOT loaded — ${skipped.join(', ')}` : ''}`,
    });
  }
  host.displayLoadedJsonFileDetails(rules.doc, `${sourceName} → ${rules.name}`,
    { isRules: true });
  return { atlases: atlases.map((m) => m.doc.atlas_id), levelSets: heldSets };
}

/**
 * ⛓ **A LIBRARY VERSION THROUGH THE SAME INTAKE** (document library B6). `docs` are a version's members, each read
 * BY FINGERPRINT from the library (`labSetsSection.js`); each is classified by its SHAPE (`classifyDocument`, the
 * bundle reader's own rule) and ordered by `BUNDLE_KINDS`, exactly as `readBundle` hands a zip's members over, then
 * `intakeBundleMembers` does the rest. A member named by its library role. A document of no known kind, or two of
 * one kind, is refused by name BEFORE anything is put (`readBundle`'s two refusals).
 *
 * @param {object} host  the panel
 * @param {{docs: Array<{role: string, doc: object}>, sourceName: string}} version
 */
export function intakeLibraryVersion(host, { docs, sourceName, origin = null }) {
  const byKind = new Map();
  for (const { role, doc } of docs) {
    const kind = classifyDocument(doc);
    if (kind === null) {
      throw new Error(`${sourceName}: its \`${role}\` member is none of ${BUNDLE_KINDS.join(', ')} — nothing loaded`);
    }
    if (byKind.has(kind)) {
      throw new Error(`${sourceName}: two \`${kind}\` members (\`${byKind.get(kind).name}\` and \`${role}\`) — nothing loaded`);
    }
    byKind.set(kind, { kind, name: role, doc });
  }
  const members = BUNDLE_KINDS.filter((k) => byKind.has(k)).map((k) => byKind.get(k));
  const put = intakeBundleMembers(host, { members, notes: [], sourceName });
  const rules = byKind.get('rules')?.doc ?? null;
  if (origin?.lineage_id && origin?.entry_id && rules) {
    labOrigin = {
      lineage_id: origin.lineage_id, entry_id: origin.entry_id, rulesRef: new WeakRef(rules),
      levelSets: (put?.levelSets ?? []).map((r) => ({ set_id: r?.set_id, content_hash: r?.content_hash })),
    };
  }
  return put;
}

/**
 * ⛓⛓ F3 — **WHICH LAB SETS VERSION IS THE GAME PLAYING?** (the Flash panel's Edit ▸; the `presets.labOriginOf` public
 * function). `{origin: {lineage_id, entry_id}, why: null}` only when `rules` IS the rules object the last Lab sets
 * Load handed over AND `{set_id, content_hash}` is a level set that Load cached; otherwise `{origin: null, why}`.
 * Never throws.
 * @param {{set_id?: string, content_hash?: string, rules?: object}} ask
 */
export function labOriginOf({ set_id: setId, content_hash: contentHash, rules } = {}) {
  const o = labOrigin;
  if (!o) return { origin: null, why: 'the game was not loaded from Lab sets' };
  if (!rules || o.rulesRef?.deref() !== rules) return { origin: null, why: 'another load has replaced the Lab sets version' };
  if (!(o.levelSets ?? []).some((r) => r?.set_id === setId && r?.content_hash === contentHash)) {
    return { origin: null, why: `the set being played (${setId}) is not that Lab sets version's set` };
  }
  return { origin: { lineage_id: o.lineage_id, entry_id: o.entry_id }, why: null };
}

/** The "Lab sets" section's module, fetched raw on either boot at its first open (a boot that never opens it fetches nothing). */
const LAB_SETS_MODULE = './modules/presets/labSetsSection.js';
/** The section's library connection (B5's front: the `levelSetLibrarySource` seam ahead of `libraryDbNameOf`). */
let labSetsFront = null;
/** ⛓ B7 — the mounted Presets panel (set at construction, cleared at its destroy): the one `loadLabVersion` asks. */
let livePresetUI = null;

/** ⛓ B7 — the refusal when no Presets panel is mounted (the `compact` layout has none; a closed tab has none). */
export const NO_PRESETS_PANEL = 'the Presets panel is not open, so the version cannot be loaded: open it from Panels ▸ Presets';

/**
 * ⛓⛓ B7 — **LOAD ONE LAB-SET VERSION, AS THE LAB SETS LIST'S LOAD DOES** (the Flash panel's "Play it" after an
 * Edit ▸ close; the `presets.loadLabVersion` public function). The live panel's section loads exactly
 * `{lineage_id, entry_id}` through its own `load` → `intakeLibraryVersion`: no second intake. Never throws.
 * @param {{lineage_id: string, entry_id: string}} ref
 * @returns {Promise<{ok: boolean, why: string|null, name: string|null}>}
 */
export async function loadLabVersion(ref, { ui = livePresetUI } = {}) {
  if (!ui) return { ok: false, why: NO_PRESETS_PANEL, name: null };
  try {
    const r = await ui.loadLabVersion(ref);
    return { ok: r?.ok === true, why: r?.ok ? null : (r?.refusals ?? []).join('; ') || 'nothing was loaded', name: r?.name ?? null };
  } catch (e) {
    return { ok: false, why: `${e?.message ?? e}`, name: null };
  }
}

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('presetUI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[presetUI] ${message}`, ...data);
  }
}

export class PresetUI {
  constructor(container, componentState) {
    this.container = container;
    this.componentState = componentState;
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });

    this.presets = null;
    this.currentPlayer = null;
    this.initialized = false;
    this.presetsListContainer = null;
    this.rootElement = null;
    this.toolbarState = this._loadToolbarState();
    this.viewState = this._loadViewState();
    // Cache for the most-recently parsed sphere log so toggling the
    // chart off/on within the same detail view doesn't refetch.
    // Cleared whenever loadPreset runs.
    this._sphereLogCache = null;
    // Tracks the currently-running rules.json fetch (if any) so we
    // can abort it when the user clicks a different preset, and so
    // a slow load doesn't fire its side-effects on a stale preset.
    // Shape: { loadId, abortController, cancelled }.
    this._inflightLoad = null;
    // Monotonic counter — each load gets a unique id so isStale()
    // can detect "I'm an older load that should bail."
    this._loadIdCounter = 0;
    // Enrichment for the current chart, sourced from sphereState
    // after the preset finishes loading. Shape:
    //   { cacheKey: 'gameDirectory/seedName',
    //     enrichment: Map<sphereIndex, { locations, status }> }
    // Cleared on loadPreset; rebuilt on sphereState:dataLoaded when
    // the loaded preset matches this.currentGameDirectory/SeedName.
    this._sphereEnrichment = null;
    // Most recent ordered list of (gameDirectory, seedName, playerId)
    // tuples produced by the games list. Populated each time
    // renderGamesList runs; consumed by the next/previous nav in the
    // detail view to walk the list in the user's current sort order.
    this._currentOrderedTuples = [];

    // Create and append root element immediately in constructor to have a target for GL
    this.getRootElement();
    if (this.rootElement) {
      this.container.element.appendChild(this.rootElement);
    } else {
      log('error', '[PresetUI] Root element not created in constructor!');
    }

    // Defer the rest of initialization (fetching data, rendering)
    const readyHandler = (eventPayload) => {
      log('info',
        '[PresetUI] Received app:readyForUiDataLoad. Initializing presets.'
      );
      this.initialize();
      this.eventBus.unsubscribe('app:readyForUiDataLoad', readyHandler);
    };
    // ⛓ late-panel-setup: a panel created after boot gets the payload it missed, once.
    subscribeWithReplay(this.eventBus, 'app:readyForUiDataLoad', readyHandler);

    // Sphere log enrichment subscription. When the user loads a
    // preset (sphereState auto-loads its sphere log from the file
    // path), sphereState fires sphereState:dataLoaded; we hydrate
    // the chart's per-cell tooltip + click data from sphereState.
    this._sphereDataLoadedHandler = () => this._refreshSphereEnrichment();
    this.eventBus.subscribe('sphereState:dataLoaded', this._sphereDataLoadedHandler);
    this.eventBus.subscribe('sphereState:currentSphereChanged', this._sphereDataLoadedHandler);
    // The Show-Location-Items setting governs whether tooltips also
    // include placed item names. Toggle the setting → re-build the
    // enrichment with the new value.
    this._settingsChangedHandler = ({ key }) => {
      if (key === '*' || (typeof key === 'string'
          && key.startsWith('moduleSettings.commonUI.showLocationItems'))) {
        this._refreshSphereEnrichment();
      }
    };
    this.eventBus.subscribe('settings:changed', this._settingsChangedHandler);

    this.container.on('destroy', () => {
      this.onPanelDestroy();
    });
    livePresetUI = this;
  }

  getRootElement() {
    if (!this.rootElement) {
      this.rootElement = document.createElement('div');
      this.rootElement.id = 'presets-panel';
      // ⛓ The handle every browser verifier and in-app row reaches this panel
      //   through — the marking tool's `.rmt-panel.__panel` precedent, and the
      //   APWorld hub's. Without it a test can only drive the DOM, which for a
      //   preset means clicking through a 205-entry list.
      this.rootElement.__panel = this;
      this.rootElement.classList.add('panel-container');
      this.rootElement.style.height = '100%';
      this.rootElement.style.overflowY = 'auto';
      this.rootElement.innerHTML =
        '<div id="presets-list">Loading presets...</div>';
      this.presetsListContainer =
        this.rootElement.querySelector('#presets-list');
    }
    return this.rootElement;
  }

  initialize(/* container removed, uses rootElement */) {
    this.getRootElement();

    if (!this.presetsListContainer) {
      log('error',
        'PresetUI: Could not find #presets-list container during initialization.'
      );
      this.initialized = false;
      return false;
    }

    this.initialized = false;

    try {
      // Use cache: 'reload' to validate with server (allows 304 Not Modified)
      // Use cache: 'no-store' when ?nocache=1 is in URL (completely bypasses cache for testing)
      const noCache = new URLSearchParams(window.location.search).has('nocache');
      const cacheOpts = { cache: noCache ? 'no-store' : 'reload' };
      const { path: indexPath, isLive } = selectIndexFile({
        hostname: window.location.hostname,
        search: window.location.search,
      });
      log('info', `[PresetUI] Loading preset index: ${indexPath}`);

      const fetchAndApply = (path) => fetch(path, cacheOpts)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.json();
        });

      fetchAndApply(indexPath)
        .catch((error) => {
          // Live index missing on a github.io host (or wherever the
          // live index was selected) → fall back to dev with a
          // warning. The dev index ships in the static build either
          // way, so this is a benign fallback for first-time setups
          // before a live index is hand-curated.
          if (isLive && indexPath !== DEV_INDEX_PATH) {
            log('warn',
              `[PresetUI] Live preset index ${indexPath} unavailable (${error.message}); falling back to dev index.`
            );
            return fetchAndApply(DEV_INDEX_PATH);
          }
          throw error;
        })
        .then((data) => {
          this.presets = data;
          this.renderGamesList();
          this.initialized = true;
          log('info', '[PresetUI] Initialized successfully.');
        })
        .catch((error) => {
          log('warn', 'Presets data not available (this is OK if presets directory is empty):', error.message);
          this.presets = {};
          this.renderGamesList();
          this.initialized = true;
        });

      return true;
    } catch (error) {
      log('error', 'Error setting up presets data loading:', error);
      if (this.presetsListContainer) {
        this.presetsListContainer.innerHTML = `
          <div class="error-message">
            <h3>Error Initializing Presets</h3>
            <p>${error.message}</p>
          </div>
        `;
      }
      this.initialized = false;
      return false;
    }
  }

  onPanelDestroy() {
    log('info', '[PresetUI] Panel destroyed. Cleaning up if necessary.');
    if (livePresetUI === this) livePresetUI = null;
    this.initialized = false;
    this.presets = null;
    if (this.presetsListContainer) {
      this.presetsListContainer.innerHTML = '';
    }
    if (this._sphereDataLoadedHandler) {
      this.eventBus.unsubscribe('sphereState:dataLoaded', this._sphereDataLoadedHandler);
      this.eventBus.unsubscribe('sphereState:currentSphereChanged', this._sphereDataLoadedHandler);
      this._sphereDataLoadedHandler = null;
    }
    if (this._settingsChangedHandler) {
      this.eventBus.unsubscribe('settings:changed', this._settingsChangedHandler);
      this._settingsChangedHandler = null;
    }
  }

  renderGamesList() {
    const container = this.presetsListContainer;
    if (!container) {
      log('error', 'Presets list container not found for renderGamesList');
      return;
    }

    if (!this.presets) {
      container.innerHTML = '<p>Loading preset list...</p>';
      log('warn', 'renderGamesList called before presets data was loaded.');
      return;
    }

    // Create a header + toolbar
    let html = `
      <div class="preset-header">
        <h3>Select a Game Preset</h3>
        <input type="file" id="json-file-input" accept=".json,.json.gz,.zip,.archipelago" style="display: none;" />
        <button id="load-json-button" class="button" style="margin-left: 10px;">Load File</button>
      </div>
      ${this._renderToolbarHtml()}
      <details class="lab-sets-section" id="lab-sets-section">
        <summary>Lab sets</summary>
        <div class="lab-sets-body"></div>
      </details>
      <div class="presets-container">
        <div class="game-row game-row-header">
          <div class="game-name-header">Game</div>
          <div class="game-presets-header">Seeds</div>
          <div class="test-headers">
            <span class="test-header" title="Minimal Spoiler Test">MS</span>
            <span class="test-header" title="Full Spoiler Test">FS</span>
            <span class="test-header" title="Multi-client Test">MC</span>
            <span class="test-header" title="Multi-world Test">MW</span>
            <span class="test-header" title="Spoiler Fuzz Test">SF</span>
          </div>
        </div>
    `;

    // Apply toolbar filter + sort to (gameDirectory, gameData) entries
    // before grouping by display name. Renders only what the user
    // asked to see.
    const orderedEntries = filterAndSortPresets(this.presets, this.toolbarState);

    // Group filtered preset directories by display name so that variants
    // sharing the same game name (e.g. "alttp" and "alttp_vanilla", both
    // named "A Link to the Past") appear as a single row. Seeds from
    // vanilla directories get a V badge. Each group tracks:
    // primaryGameData (for test results), seeds[], hasMultiworld.
    // The Map preserves insertion order, so the first group's entry in
    // the sorted entry list determines its render position.
    const nameGroups = new Map();

    orderedEntries.forEach(([gameDirectory, gameData]) => {
      const name = gameData.name;
      if (!nameGroups.has(name)) {
        nameGroups.set(name, { primaryGameData: gameData, seeds: [], hasMultiworld: false });
      }
      const group = nameGroups.get(name);

      if (gameDirectory === 'multiworld') {
        group.hasMultiworld = true;
        group.primaryGameData = gameData;
      } else {
        // Prefer the directory that has test_results for the test badge.
        if (gameData.test_results) {
          group.primaryGameData = gameData;
        }
      }

      Object.entries(gameData.folders || {}).forEach(([seedName, folderData]) => {
        group.seeds.push({ gameDirectory, seedName, folderData });
      });
    });

    // Capture an ordered list of clickable tuples in the same order
    // they're about to be rendered. Consumed by the detail view's
    // next/previous nav. Multiworld seeds expand to one tuple per
    // player; standard seeds expand to one tuple with playerId=null.
    this._currentOrderedTuples = [];
    nameGroups.forEach((group) => {
      group.seeds.forEach(({ gameDirectory, seedName, folderData }) => {
        if (gameDirectory === 'multiworld' && Array.isArray(folderData.games)) {
          for (const playerGame of folderData.games) {
            this._currentOrderedTuples.push({
              gameDirectory, seedName, playerId: String(playerGame.player),
            });
          }
        } else {
          this._currentOrderedTuples.push({ gameDirectory, seedName, playerId: null });
        }
      });
    });

    // Render each name group as one game-row
    nameGroups.forEach((group, name) => {
      const { primaryGameData, seeds, hasMultiworld } = group;

      html += `<div class="game-row">`;

      if (hasMultiworld) {
        // Multiworld: game-name is a direct child of game-row (closed immediately after)
        html += `<h4 class="game-name">${this.escapeHtml(name)}</h4>`;
        html += `</div>`; // Close the inline game-row
        html += `<div class="multiworld-container">`;
        html += `<div class="multiworld-seeds">`;
        seeds.forEach(({ gameDirectory, seedName, folderData }) => {
          html += `<div class="multiworld-seed-block">`;
          html += `<span class="seed-number">Seed: ${this.escapeHtml(
            folderData.seed
          )}</span>`;
          html += `<div class="seed-players">`;
          folderData.games.forEach((playerGame) => {
            html += `
              <div class="player-info">
                <button class="preset-player-button"
                        data-game-directory="${this.escapeHtml(gameDirectory)}"
                        data-seed-name="${this.escapeHtml(seedName)}"
                        data-player="${this.escapeHtml(playerGame.player)}"
                        title="Load Player ${this.escapeHtml(
                          playerGame.player
                        )} (${this.escapeHtml(playerGame.name)})">
                  P${this.escapeHtml(playerGame.player)}
                </button>
                <span class="player-details">${this.escapeHtml(
                  playerGame.name
                )} (${this.escapeHtml(playerGame.game)})</span>
              </div>
            `;
          });
          html += `</div></div>`; // Close seed-players and multiworld-seed-block
        });
        html += `</div>`; // Close multiworld-seeds
        html += `</div>`; // Close multiworld-container
        // Don't add the closing </div> here since we already closed the game-row
      } else {
        // Flat layout: game-name first (top-left), seed buttons flow naturally,
        // test badges last with margin-left:auto (bottom-right)
        html += `<h4 class="game-name">${this.escapeHtml(name)}</h4>`;
        seeds.forEach(({ gameDirectory, seedName, folderData }) => {
          const { label, isVanilla } = presetButtonFace(folderData);
          const vanillaBadge = isVanilla
            ? `<span class="placement-badge placement-vanilla" title="Vanilla placement">V</span>`
            : '';
          html += `
            <button class="preset-button"
                    data-game-directory="${this.escapeHtml(gameDirectory)}"
                    data-seed-name="${this.escapeHtml(seedName)}"
                    title="${this.escapeHtml(
                      label || `Seed ${folderData.seed}${isVanilla ? ' (vanilla)' : ''}`
                    )}">
              ${this.escapeHtml(label || folderData.seed)}${vanillaBadge}
            </button>
          `;
        });
        html += this.renderTestResultBadge(primaryGameData);
      }

      if (!hasMultiworld) {
        html += `</div>`; // Close game-row
      }
    });

    // Close the container
    html += '</div>';

    // Styles are injected once into <head> via _ensureStylesInjected
    // (called from every render path). Originally these lived inside
    // this template literal, but the detail-view's container.innerHTML
    // = ... wiped the <style> child every time the user clicked into
    // a preset, leaving the detail view rendered with browser defaults.
    this._ensureStylesInjected();

    // Set the HTML content
    container.innerHTML = html;

    // Add event listener for the new Load JSON File button
    const loadJsonButton = container.querySelector('#load-json-button');
    const jsonFileInput = container.querySelector('#json-file-input');

    if (loadJsonButton && jsonFileInput) {
      loadJsonButton.addEventListener('click', () => {
        jsonFileInput.click(); // Trigger file input when button is clicked
      });

      // EDITOR v3 E1c — three shapes arrive here now: a plain `.json`, a
      // gzipped `.json.gz`, and a `.zip` BUNDLE whose members are the four
      // documents this repo already writes. ⛔ An `.archipelago` keeps its own
      // branch: that archive is a MULTIWORLD's output — many files, possibly
      // several `*_rules.json` — and `readBundle` would refuse it by name for
      // carrying two `rules` members, which is exactly right for a bundle and
      // wrong for an archive whose first match has always been the answer.
      jsonFileInput.addEventListener('change', (event) => {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        if (file.name.endsWith('.archipelago')) {
          this.loadArchipelagoFile(file);
          return;
        }
        this.loadDocumentFile(file).catch((err) => {
          log('error', 'Error reading file:', err);
          this.eventBus.publish('ui:notification', {
            type: 'error',
            message: `Error reading ${file.name}: ${err.message}`,
          });
        });
      });
    }

    // Toolbar event handlers
    this._attachToolbarHandlers(container);
    this._wireLabSets(container);

    // Add event listeners to the preset buttons (both standard and player)
    const buttons = container.querySelectorAll(
      '.preset-button, .preset-player-button'
    );
    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        // Save scroll position so we can restore it when navigating back
        this._savedScrollTop = this.presetsListContainer ? this.presetsListContainer.scrollTop : 0;

        const gameDirectory = button.getAttribute('data-game-directory');
        const seedName = button.getAttribute('data-seed-name');
        const playerId = button.getAttribute('data-player'); // Will be null for standard buttons

        if (playerId) {
          log('info',
            `Loading preset ${seedName} from game ${gameDirectory} for player ${playerId}`
          );
          this.currentGameDirectory = gameDirectory;
          this.currentSeedName = seedName;
          this.currentPlayer = playerId; // Store current player
          this.loadPreset(gameDirectory, seedName, playerId);
        } else {
          log('info', `Loading preset ${seedName} from game ${gameDirectory}`);
          this.currentGameDirectory = gameDirectory;
          this.currentSeedName = seedName;
          this.currentPlayer = null; // Clear current player
          this.loadPreset(gameDirectory, seedName); // No player ID for standard presets
        }
      });
    });

    // Restore scroll position if returning from a preset detail view
    if (this._savedScrollTop && this.presetsListContainer) {
      requestAnimationFrame(() => {
        this.presetsListContainer.scrollTop = this._savedScrollTop;
      });
    }
  }

  /**
   * @param {object} jsonData the parsed document
   * @param {string} fileName what to call it in the log and the status line
   * @param {{isRules?: boolean}} [options] `isRules` when the CALLER already
   *   knows — a bundle member `classifyDocument` called `rules` is one, and
   *   asking the reader to confirm a fact the classifier has already
   *   established is a prompt with only one honest answer.
   */
  displayLoadedJsonFileDetails(jsonData, fileName, { isRules = false } = {}) {
    log('info',
      `Displaying details for manually loaded JSON file: ${fileName}`,
      jsonData
    );
    const container = this.presetsListContainer;
    if (!container) return;
    this._ensureStylesInjected();

    // For now, this is a placeholder. We will implement the details view in the next step.
    // It should be similar to loadPreset but adapt for a local file.
    let html = `
      <button class="back-button" id="back-to-presets">← Back to Games</button>
      <div class="preset-info">
        <h3>Loaded: ${this.escapeHtml(fileName)}</h3>
        <p>This file was loaded manually from your computer.</p>
        ${apworldEditorButtonHtml()}
        <div id="preset-status"></div>
        ${foldedJsonViewHtml()}
      </div>
    `;
    container.innerHTML = html;
    // ⛓ The file's JSON is built only when its toggle is opened (foldedJsonView.js, ⚖ the maintainer 2026-11-30): the
    // whole file, indented, in the DOM on every load made every later layout pay for it.
    wireFoldedJsonView(container.querySelector(`details.${FOLDED_JSON_CLASS}`), jsonData);

    const backButton = container.querySelector('#back-to-presets');
    if (backButton) {
      backButton.addEventListener('click', () => {
        this.renderGamesList();
      });
    }
    this._wireApworldEditorButton(container);

    // Work out which player this file is for before handing it off. A
    // combined multiworld rules.json describes every player, so we infer the
    // ID where the file says who it belongs to and ask the user where it
    // doesn't — the old behaviour hardcoded player 1 and silently loaded the
    // wrong game.
    if (
      isRules ||
      isRulesFileName(fileName) ||
      confirm('Is this a rules.json file for a game?')
    ) {
      this.resolvePlayerIdInteractive(fileName, jsonData).then((playerId) => {
        if (!playerId) {
          log('info', `Player selection cancelled for ${fileName}; not loading.`);
          const statusElement = document.getElementById('preset-status');
          if (statusElement) {
            statusElement.innerHTML = `
              <div class="preset-loading">Load cancelled — no player selected.</div>
            `;
          }
          return;
        }
        log('info',
          `Attempting to process ${fileName} as rules file for Player ${playerId}`
        );
        // Directly call the processing logic, adapting from loadRulesFile
        this.processManuallyLoadedRules(jsonData, fileName, playerId);
      });
    }
  }

  /**
   * ⛓ document library B6 — **THE "LAB SETS" SECTION**: the library's saved lab sets and their versions; Load =
   * `intakeLibraryVersion`. Its module and the library's are imported at the section's FIRST OPEN (raw, on either
   * boot), and every open re-reads the library; nothing listens for saves (follow-live is C's).
   */
  _wireLabSets(container) {
    const details = container.querySelector('#lab-sets-section');
    if (!details) return;
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      this._openLabSets(details.querySelector('.lab-sets-body')).catch((err) => {
        log('error', 'Lab sets:', err);
        const body = details.querySelector('.lab-sets-body');
        if (body) body.textContent = `Lab sets could not be shown — ${err.message}`;
      });
    });
  }

  async _openLabSets(root) {
    await this._labSetsSection();
    this._labSets.mount(root);
    await this._labSets.refresh();
  }

  /** The section (created once, mounted or not). */
  async _labSetsSection() {
    if (!this._labSets) {
      const mod = await import(/* @vite-ignore */ new URL(LAB_SETS_MODULE, document.baseURI).href);
      this._labSets ??= mod.createLabSetsSection({
        front: (labSetsFront ??= createLibraryFront()),
        intakeVersion: (version) => intakeLibraryVersion(this, version),
      });
    }
    return this._labSets;
  }

  /** ⛓ B7 — the section's Load for one `{lineage_id, entry_id}` (see the module-level `loadLabVersion`). */
  async loadLabVersion(ref) {
    return (await this._labSetsSection()).loadEntry(ref);
  }

  /**
   * ⛓ Wire the "Open in APWorld Editor" control on whichever screen just
   * rendered it. ⛔ The selector is DERIVED from the same descriptor the markup
   * is, so the two cannot drift apart; a screen that did not render the button
   * simply finds nothing and wires nothing.
   */
  _wireApworldEditorButton(container) {
    const btn = container && container.querySelector(`#${APWORLD_EDITOR_BUTTON.id}`);
    if (!btn) return;
    btn.addEventListener('click', () => {
      log('info',
        `Opening the APWorld Editor: publishing ${APWORLD_EDITOR_BUTTON.event}.`);
      this.eventBus.publish(
        APWORLD_EDITOR_BUTTON.event, { ...APWORLD_EDITOR_BUTTON.payload });
    });
  }

  async processManuallyLoadedRules(rulesData, fileName, playerId = DEFAULT_PLAYER_ID) {
    log('info', 
      `Processing manually loaded rules: ${fileName} for player ${playerId}`
    );
    try {
      const answer = confirmRulesLoad(rulesData, playerId);
      if (answer !== true && !(await answer)) {
        const statusElement = document.getElementById('preset-status');
        if (statusElement) statusElement.innerHTML = '<div class="preset-loading">Load cancelled.</div>';
        return;
      }
      if (this.componentState) {
        this.componentState.currentRules = rulesData;
        this.componentState.currentGameName = rulesData.game_name || 'unknown_game'; // Try to get game name from JSON
        this.componentState.currentPlayerId = playerId;
      } else {
        log('warn', 
          '[PresetUI] processManuallyLoadedRules: this.componentState is undefined.'
        );
      }

      log('info', 
        `Manually loaded rules processed for ${
          rulesData.game || 'unknown_game'
        }, player ${playerId}. Publishing files:jsonLoaded.`
      );
      this.eventBus.publish('files:jsonLoaded', {
        jsonData: rulesData,
        selectedPlayerId: playerId,
        sourceName: `userLoaded:${fileName}` // Prefix to indicate manually loaded file
      });

      this.eventBus.publish('ui:notification', {
        type: 'success',
        message: `Loaded ${fileName} for Player ${playerId}`,
      });

      const statusElement = document.getElementById('preset-status');
      if (statusElement) {
        statusElement.innerHTML = `
          <div class="success-message">
            <p>✓ ${this.escapeHtml(
              fileName
            )} loaded and processed successfully!</p>
            <p>Game systems should update shortly based on this data.</p>
          </div>
        `;
      }

      this.eventBus.publish('rules:loaded', {});
    } catch (error) {
      log('error', 'Error processing manually loaded rules file:', error);
      const statusElement = document.getElementById('preset-status');
      if (statusElement) {
        statusElement.innerHTML = `
          <div class="error-message">
            <p>Error processing ${this.escapeHtml(fileName)}: ${
          error.message
        }</p>
          </div>
        `;
      }
    }
  }

  /**
   * Loads JSZip library dynamically if not already loaded
   * @returns {Promise<JSZip>} The JSZip constructor
   */
  async loadJSZip() {
    // EDITOR v3 E1c — the injection moved to `loadJSZipBrowser` so the set
    // editor on watch.html injects the same vendored file the same way. The
    // `src` stays HERE because it is the half that differs between the two
    // pages: this one runs from the app root, that one from three directories
    // down.
    return loadJSZipBrowser({ src: `./${JSZIP_SCRIPT}` });
  }

  /**
   * ⛓⛓⛓ **A DOCUMENT FILE — PLAIN, GZIPPED, OR A BUNDLE** (EDITOR v3 E1c, §25).
   *
   * ⛔ **SNIFFED ON THE FIRST TWO BYTES, NOT THE EXTENSION.** `50 4b` is a zip
   * local-file header and `1f 8b` is gzip; both are unambiguous on their own
   * bytes, and a file somebody renamed still loads. The `accept` list on the
   * input is a picker HINT.
   *
   * ⛔ **AND THE IGNORED MEMBERS ARE NAMED.** A bundle carries the level set,
   * the overlay and the region atlas beside the `rules.json`; this panel loads
   * exactly the `rules` member — the single `rules.json` is CANONICAL and that
   * has not changed — and says which siblings it walked past. A member that
   * vanished without a word is indistinguishable from one that was never there.
   *
   * @param {File} file
   */
  async loadDocumentFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const JSZip = await this.loadJSZip();
      const { members, notes } = await readBundle(bytes, { jszip: JSZip });
      const rules = members.find((m) => m.kind === 'rules');
      const summary = describeBundle({ members, notes });
      if (!rules) {
        throw new Error(`${file.name} carries no rules.json — ${summary}`);
      }
      log('info', `Bundle ${file.name}: ${summary}`);
      intakeBundleMembers(this, { members, notes, sourceName: file.name });
      return;
    }
    /**
     * ⛔ `gunzipIfNeeded` sniffs the MAGIC, so bytes that are already plain
     * JSON pass straight through. That matters for the FETCH path more than
     * here: GitHub Pages serves this repo's presets `content-encoding: gzip`
     * (measured — 806,703 B on disk, 43,140 B on the wire), and the browser has
     * ALREADY decoded those before anything here sees them. A gunzip keyed on
     * the header or the name would double-decode a file that was never a `.gz`.
     */
    const text = new TextDecoder().decode(await gunzipIfNeeded(bytes));
    let jsonData;
    try {
      jsonData = JSON.parse(text);
    } catch (err) {
      throw new Error(`Error parsing ${file.name}: ${err.message}`);
    }
    this.displayLoadedJsonFileDetails(jsonData, file.name);
  }

  /**
   * Load and extract rules.json from an .archipelago file (zip format)
   * @param {File} file - The .archipelago file to process
   */
  async loadArchipelagoFile(file) {
    log('info', `Loading .archipelago file: ${file.name}`);

    try {
      // Load JSZip library
      const JSZip = await this.loadJSZip();

      // Read the file as ArrayBuffer
      const arrayBuffer = await file.arrayBuffer();

      // Load the zip content
      const zip = await JSZip.loadAsync(arrayBuffer);

      // Find the rules.json file in the archive
      // It could be at the root or in a subdirectory, and may have different naming patterns
      let rulesFile = null;
      let rulesFileName = null;

      // Search for files ending with _rules.json or rules.json
      for (const [filename, zipEntry] of Object.entries(zip.files)) {
        if (!zipEntry.dir && (filename.endsWith('_rules.json') || filename === 'rules.json')) {
          rulesFile = zipEntry;
          rulesFileName = filename;
          log('info', `Found rules file in archive: ${filename}`);
          break;
        }
      }

      if (!rulesFile) {
        // If no rules file found, list the contents for debugging
        const fileList = Object.keys(zip.files).filter(f => !zip.files[f].dir);
        log('warn', 'No rules.json file found in archive. Contents:', fileList);
        throw new Error(`No rules.json file found in ${file.name}. Archive contains: ${fileList.join(', ')}`);
      }

      // Extract the rules.json content
      const rulesContent = await rulesFile.async('string');
      const jsonData = JSON.parse(rulesContent);

      log('info', `Successfully extracted ${rulesFileName} from ${file.name}`);

      // Process the extracted rules.json using existing method
      this.displayLoadedJsonFileDetails(jsonData, `${file.name} → ${rulesFileName}`);

    } catch (err) {
      log('error', 'Error loading .archipelago file:', err);
      this.eventBus.publish('ui:notification', {
        type: 'error',
        message: `Error loading ${file.name}: ${err.message}`,
      });
    }
  }

  loadPreset(gameDirectory, seedName, playerId = null) {
    this.currentGameDirectory = gameDirectory;
    this.currentSeedName = seedName;
    this.currentPlayer = playerId;

    // Drop any cached sphere log shape and enrichment from the
    // previous preset. Enrichment will rebuild when sphereState
    // finishes loading the new preset's sphere log.
    this._sphereLogCache = null;
    this._sphereEnrichment = null;

    const container = this.presetsListContainer;
    if (!container) return;
    this._ensureStylesInjected();

    try {
      const gameData = this.presets[gameDirectory];
      const folderData = gameData.folders[seedName];

      // Build the HTML for the preset details
      let headerTitle = `${this.escapeHtml(gameData.name)} - Preset`;
      if (playerId && gameDirectory === 'multiworld') {
        const playerInfo = folderData.games.find((p) => p.player == playerId);
        if (playerInfo) {
          headerTitle = `Multiworld Seed ${this.escapeHtml(
            folderData.seed
          )} - Player ${playerId} (${this.escapeHtml(playerInfo.name)})`;
        } else {
          headerTitle = `Multiworld Seed ${this.escapeHtml(
            folderData.seed
          )} - Player ${playerId}`;
        }
      } else {
        headerTitle = `${this.escapeHtml(
          gameData.name
        )} - Seed ${this.escapeHtml(folderData.seed)}`;
      }

      const nav = this._computeDetailNav(gameDirectory, seedName, playerId);
      const navButton = (id, label, disabled, title) => {
        const dis = disabled ? ' disabled' : '';
        return `<button class="preset-nav-btn" id="${id}" title="${this.escapeHtml(title)}"${dis}>${this.escapeHtml(label)}</button>`;
      };

      let html = `
        <div class="preset-detail-header">
          <button class="back-button" id="back-to-presets">← Back to Games</button>
          <div class="preset-detail-nav">
            ${navButton('nav-prev-game', '‹ Prev game', !nav.prevGame, nav.prevGame ? `Prev game: ${nav.prevGame.label}` : 'No previous game')}
            ${navButton('nav-prev-seed', '‹ Prev seed', !nav.prevSeed, nav.prevSeed ? `Prev seed in ${nav.prevSeed.label}` : 'No previous seed in this game')}
            ${navButton('nav-next-seed', 'Next seed ›', !nav.nextSeed, nav.nextSeed ? `Next seed in ${nav.nextSeed.label}` : 'No next seed in this game')}
            ${navButton('nav-next-game', 'Next game ›', !nav.nextGame, nav.nextGame ? `Next game: ${nav.nextGame.label}` : 'No next game')}
          </div>
        </div>
        <div class="preset-info">
          <h3>${headerTitle}</h3>
          <p>${this.escapeHtml(folderData.description || 'Multiworld Seed')}</p>
          ${apworldEditorButtonHtml()}
          <div class="preset-files">
            <div class="preset-files-header">
              <h4>Files:</h4>
              <label class="preset-files-toggle">
                <input type="checkbox" id="file-list-toggle"${this.viewState.showFileList ? ' checked' : ''} />
                Show file list
              </label>
            </div>
            <div class="file-links-container"${this.viewState.showFileList ? '' : ' style="display: none;"'}>
      `;

      // Add links for each file
      folderData.files.forEach((file) => {
        const filePath = `./presets/${gameDirectory}/${seedName}/${file}`;
        html += `
          <a class="preset-file-link" href="${filePath}" target="_blank" data-file="${file}">${file}</a>
        `;
      });

      html += `</div>`;

      html += `
          </div>
          <div id="preset-status"></div>
        </div>
        <div class="preset-sphere-section">
          <label class="preset-sphere-toggle">
            <input type="checkbox" id="sphere-log-toggle"${this.viewState.showSphereLog ? ' checked' : ''} />
            Show sphere log shape
          </label>
          <div id="sphere-log-chart" class="preset-sphere-chart"></div>
        </div>
        <div id="preset-procgen-stats" class="preset-procgen-section"></div>
      `;

      // Set the HTML content
      container.innerHTML = html;

      // Add event listener for the back button
      const backButton = container.querySelector('#back-to-presets');
      if (backButton) {
        backButton.addEventListener('click', () => {
          this.renderGamesList();
        });
      }

      this._wireApworldEditorButton(container);

      // Wire next/previous nav buttons
      const wireNav = (id, target) => {
        const btn = container.querySelector(`#${id}`);
        if (btn && target) {
          btn.addEventListener('click', () => {
            this.loadPreset(target.gameDirectory, target.seedName, target.playerId);
          });
        }
      };
      wireNav('nav-prev-game', nav.prevGame);
      wireNav('nav-prev-seed', nav.prevSeed);
      wireNav('nav-next-seed', nav.nextSeed);
      wireNav('nav-next-game', nav.nextGame);

      // File list toggle — show/hide the .file-links-container.
      const fileListToggle = container.querySelector('#file-list-toggle');
      const fileLinksContainer = container.querySelector('.file-links-container');
      if (fileListToggle && fileLinksContainer) {
        fileListToggle.addEventListener('change', () => {
          this.viewState.showFileList = fileListToggle.checked;
          this._saveViewState();
          fileLinksContainer.style.display = fileListToggle.checked ? '' : 'none';
        });
      }

      // Sphere log toggle + lazy-render
      const toggle = container.querySelector('#sphere-log-toggle');
      const chartHost = container.querySelector('#sphere-log-chart');
      const renderChartIfOn = () => {
        if (!this.viewState.showSphereLog || !chartHost) return;
        this._renderSphereLogChart(chartHost, gameDirectory, seedName);
      };
      if (toggle) {
        toggle.addEventListener('change', () => {
          this.viewState.showSphereLog = toggle.checked;
          this._saveViewState();
          if (chartHost) chartHost.innerHTML = '';
          renderChartIfOn();
        });
      }
      renderChartIfOn();

      // Add event listeners for the file links
      const fileLinks = container.querySelectorAll('.preset-file-link');
      fileLinks.forEach((link) => {
        link.addEventListener('click', (e) => {
          const file = link.getAttribute('data-file');

          // If this is a rules.json file, load it into the game
          if (isRulesFileName(file)) {
            e.preventDefault(); // Prevent opening in a new tab
            this.loadRulesFile(gameDirectory, seedName, file, playerId);
          }
        });
      });

      // Automatically load the rules.json file for this preset/player.
      // Fire-and-forget: choosing the player can require a dialog, and
      // loadPreset itself is synchronous (it renders the detail view first).
      this._autoLoadPresetRules(
        gameDirectory,
        seedName,
        folderData,
        playerId,
        seedName
      ).catch((error) => {
        log('error', 'Error auto-loading preset rules:', error);
      });
    } catch (error) {
      log('error', 'Error displaying preset:', error);
      const container = this.presetsListContainer;
      if (container) {
        container.innerHTML = `
          <div class="error-message">
            <h3>Error Loading Preset</h3>
            <p>${error.message}</p>
            <button id="back-to-presets" class="back-button">Back to Games</button>
          </div>
        `;

        // Add event listener for the back button
        const backButton = container.querySelector('#back-to-presets');
        if (backButton) {
          backButton.addEventListener('click', () => {
            this.renderGamesList();
          });
        }
      }
    }
  }

  /**
   * Pick the rules file to auto-load for a preset the user just opened, and
   * load it.
   *
   * Per-player preset buttons carry `data-player`, so the id arrives with the
   * click. The combined button for a multiworld seed carries none — it used
   * to fall through to `games[0]`, quietly loading player 1's game. Now the
   * user is asked which player they meant, and the chosen player's own
   * `_P<N>_rules.json` slice is preferred over the combined file.
   *
   * @param {string} gameDirectory
   * @param {string} seedName
   * @param {Object} folderData - Entry from preset_files.json (files + games)
   * @param {string|null} playerId - Explicit player from the clicked button
   * @param {string} folderId - Used for logging only
   * @private
   */
  async _autoLoadPresetRules(gameDirectory, seedName, folderData, playerId, folderId) {
    const files = folderData?.files || [];
    const games = folderData?.games || [];

    const setStatus = (html) => {
      const statusElement = document.getElementById('preset-status');
      if (statusElement) statusElement.innerHTML = html;
    };

    let effectivePlayerId = playerId ? String(playerId) : null;

    if (!effectivePlayerId && games.length > 1) {
      // Multiworld seed, no player named by the caller — ask.
      const players = games.map((entry) => ({
        id: String(entry.player),
        name: entry.name || `Player ${entry.player}`,
        game: entry.game || null,
      }));
      const urlPlayer = this._playerIdFromUrl();
      if (urlPlayer && players.some((p) => p.id === urlPlayer)) {
        effectivePlayerId = urlPlayer;
        log('info',
          `Player ${urlPlayer} taken from the ?player= URL parameter for ${seedName}.`
        );
      } else {
        effectivePlayerId = await this.promptForPlayerSelection(
          players,
          `${seedName} (${games.length}-player multiworld)`
        );
      }
      if (!effectivePlayerId) {
        log('info', `Player selection cancelled for ${seedName}; not loading.`);
        setStatus('<div class="preset-loading">Load cancelled — no player selected.</div>');
        return;
      }
    } else if (!effectivePlayerId && games.length === 1) {
      effectivePlayerId = String(games[0].player);
    }

    // Prefer the player's own slice; fall back to the combined/plain file.
    let rulesFile = effectivePlayerId
      ? files.find((file) => file.endsWith(`_P${effectivePlayerId}_rules.json`))
      : null;
    if (!rulesFile) {
      if (effectivePlayerId && gameDirectory === 'multiworld') {
        log('warn',
          `Player-specific rules file not found for P${effectivePlayerId}, falling back to the combined rules.json`
        );
      }
      rulesFile = files.find((file) => isRulesFileName(file));
    }

    if (!rulesFile) {
      log('warn', 'No suitable rules.json file found for automatic loading.');
      setStatus(`
            <div class="error-message">
              <p>Could not find a rules file to automatically load.</p>
            </div>
          `);
      return;
    }

    if (!effectivePlayerId) {
      // No games array in the index — let loadRulesFile infer (or ask) from
      // the file itself rather than assuming player 1.
      log('warn',
        `Could not determine player ID for preset ${folderId} from the preset index; inferring from ${rulesFile}.`
      );
    }

    await this.loadRulesFile(gameDirectory, seedName, rulesFile, effectivePlayerId);
  }

  // playerId defaults to null (not DEFAULT_PLAYER_ID) so we can tell "the
  // caller knows which player" from "nobody said" — the latter goes through
  // resolvePlayerIdInteractive once the rules are parsed.
  async loadRulesFile(gameDirectory, seedName, rulesFile, playerId = null) {
    const fullPath = `./presets/${gameDirectory}/${seedName}/${rulesFile}`;
    log('info', `Loading rules file: ${fullPath}`);

    // --- Concurrency + timeout protection ---
    // 1. Cancel any previous in-flight fetch so a slow A doesn't
    //    clobber a faster B. The aborted load also bails before
    //    publishing files:jsonLoaded so subscribers don't see two
    //    consecutive presets.
    // 2. AbortController-driven fetch timeout — bails after
    //    LOAD_FETCH_TIMEOUT_MS so a hung network or huge response
    //    can't lock up the panel.
    // 3. A "still working" watchdog flips the loading status to
    //    indicate that the post-fetch synchronous processing is
    //    taking a while (some presets parse + import slowly on the
    //    main thread; the watchdog signals the page isn't dead).
    if (this._inflightLoad) {
      this._inflightLoad.cancelled = true;
      this._inflightLoad.abortController.abort();
    }
    const loadId = ++this._loadIdCounter;
    const abortController = new AbortController();
    const fetchTimeoutId = setTimeout(() => abortController.abort(), LOAD_FETCH_TIMEOUT_MS);
    const inflight = { loadId, abortController, cancelled: false };
    this._inflightLoad = inflight;

    const setStatus = (html) => {
      const el = document.getElementById('preset-status');
      if (el) el.innerHTML = html;
    };
    const isStale = () => inflight.cancelled || this._loadIdCounter !== loadId;

    setStatus(`<div class="preset-loading">Loading ${this.escapeHtml(rulesFile)}…</div>`);

    try {
      const response = await fetch(fullPath, { signal: abortController.signal });
      clearTimeout(fetchTimeoutId);
      if (isStale()) return;
      if (!response.ok) {
        throw new Error(
          `Failed to load rules file ${fullPath}: ${response.status} ${response.statusText}`
        );
      }
      /**
       * ⛓⛓ **THE GZIP SEAM ON THE FETCH PATH** (EDITOR v3 E1c).
       *
       * ⛔ **A `content-encoding: gzip` RESPONSE IS ALREADY DECODED** by the
       * browser — measured on the live site, where every preset arrives that
       * way — so `response.json()` stays the path for every ordinary file and
       * nothing is double-decoded. Only a name the INDEX says is a `.gz` takes
       * the buffer path, and even then `gunzipIfNeeded` sniffs the `1f 8b`
       * MAGIC rather than trusting that name: a server that transparently
       * decoded it hands over plain JSON, and that must still load.
       */
      const rulesData = rulesFile.endsWith('.gz')
        ? JSON.parse(new TextDecoder().decode(
          await gunzipIfNeeded(await response.arrayBuffer())))
        : await response.json();
      if (isStale()) return;

      // Resolve the player before anything downstream sees the rules. For a
      // per-player file this is inferred from the name; for a combined
      // multiworld file with no explicit caller ID the user is asked.
      const resolvedPlayerId = await this.resolvePlayerIdInteractive(
        rulesFile,
        rulesData,
        playerId
      );
      if (isStale()) return;
      if (!resolvedPlayerId) {
        log('info', `Player selection cancelled for ${rulesFile}; not loading.`);
        setStatus('<div class="preset-loading">Load cancelled — no player selected.</div>');
        return;
      }
      playerId = resolvedPlayerId;

      const answer = confirmRulesLoad(rulesData, playerId);
      if (answer !== true && !(await answer)) {
        if (!isStale()) setStatus('<div class="preset-loading">Load cancelled.</div>');
        return;
      }
      if (isStale()) return;

      // Ensure componentState exists before trying to set properties on it
      if (this.componentState) {
        this.componentState.currentRules = rulesData;
        this.componentState.currentGameDirectory = gameDirectory;
        this.componentState.currentPlayerId = playerId; // Store the determined player ID
      } else {
        log('warn',
          '[PresetUI] loadRulesFile: this.componentState is undefined. Cannot store currentRules, currentGameDirectory, or currentPlayerId. This might be normal if the panel was just created and no state has been saved yet, or it could indicate an issue with GoldenLayout state persistence for this component.'
        );
      }

      // Yield once before publishing so the browser paints the
      // loading indicator before the (often heavy, often
      // synchronous) downstream subscribers run. Without this the
      // user sees a hung page on large presets — the click handler
      // returns to the runtime only after the publish + downstream
      // chain completes.
      await this._yieldToBrowser();
      if (isStale()) return;

      // Watchdog: if the publish chain takes more than a few
      // seconds, surface a "still loading…" hint so the user knows
      // the page isn't dead. We can't actually cancel synchronous
      // downstream subscribers, but the message reduces panic.
      const watchdogId = setTimeout(() => {
        if (isStale()) return;
        const sizeKB = (rulesFile && rulesData)
          ? Math.round(JSON.stringify(rulesData).length / 1024)
          : 0;
        const sizeNote = sizeKB > 0 ? ` (${sizeKB.toLocaleString()} KB rules.json)` : '';
        setStatus(`<div class="preset-loading">Still loading ${this.escapeHtml(rulesFile)}…${this.escapeHtml(sizeNote)}<br>Large presets can take several seconds to process.</div>`);
      }, LOAD_WATCHDOG_MS);

      log('info',
        `Rules loaded for ${gameDirectory}, player ${playerId}. Publishing files:jsonLoaded.`
      );
      try {
        this.eventBus.publish('files:jsonLoaded', {
          jsonData: rulesData,
          selectedPlayerId: playerId,
          sourceName: fullPath
        });
      } finally {
        clearTimeout(watchdogId);
      }

      if (isStale()) return;

      // Render procgen-specific stats if the rules.json carries them.
      // Hidden entirely otherwise (the helper returns null for non-
      // procgen presets).
      const procgenHost = this.presetsListContainer?.querySelector('#preset-procgen-stats');
      if (procgenHost) {
        this._renderProcgenStats(procgenHost, rulesData, playerId);
      }

      // Publish success notification
      this.eventBus.publish('ui:notification', {
        type: 'success',
        message: `Loaded ${rulesFile} for Player ${playerId}`,
      });

      // Temporarily comment out direct calls to stateManager, as the new flow
      // via files:jsonLoaded -> proxy.loadRules -> worker.loadRules (which calls loadFromJSON & initializeInventory)
      // should handle this.

      // const startingItems = rulesData.starting_inventory || [];
      // stateManager.initializeInventory(
      //   startingItems,
      //   rulesData.progression_mapping[playerId],
      //   rulesData.items[playerId]
      // );

      // stateManager.loadFromJSON(rulesData, playerId);

      // --- Explicitly Initialize InventoryUI ---
      // This is likely redundant if InventoryUI handles its own re-initialization
      // based on stateManager:rulesLoaded or stateManager:ready events.
      // const playerItems = rulesData.items[playerId];
      // const groups = rulesData.item_groups
      //   ? rulesData.item_groups[playerId]
      //   : {}; // Handle missing item_groups
      // if (playerItems && this.gameUI.inventoryUI) {
      //   this.gameUI.inventoryUI.initialize(playerItems, groups || {}); // Pass empty object if groups are null/undefined
      // } else {
      //   log('warn', 
      //     '[PresetUI] Could not initialize InventoryUI - playerItems missing or this.gameUI.inventoryUI instance not found.'
      //   );
      // }
      // --- End InventoryUI Init ---

      // Explicitly compute reachability after loading new state and initializing inventory UI
      // This should now be handled internally by the StateManager worker after processing new rules.
      // stateManager.computeReachableRegions();

      // Count game elements for display
      let regionCount = 0;
      let locationCount = 0;
      let exitCount = 0;
      let itemCount = 0;
      
      // Count regions, their exits, and locations (data is organized by player ID)
      if (rulesData.regions) {
        // Iterate through each player's regions
        for (const playerRegions of Object.values(rulesData.regions)) {
          if (typeof playerRegions === 'object') {
            regionCount += Object.keys(playerRegions).length;
            // Count exits and locations within each region
            for (const region of Object.values(playerRegions)) {
              if (region.exits && Array.isArray(region.exits)) {
                exitCount += region.exits.length;
              }
              if (region.locations && Array.isArray(region.locations)) {
                locationCount += region.locations.length;
              }
            }
          }
        }
      }
      
      // Count items (organized by player ID)
      if (rulesData.items) {
        for (const playerItems of Object.values(rulesData.items)) {
          if (typeof playerItems === 'object') {
            itemCount += Object.keys(playerItems).length;
          }
        }
      }
      
      // Count progressive items if they exist (also organized by player ID)
      if (rulesData.progressive_items) {
        for (const playerProgItems of Object.values(rulesData.progressive_items)) {
          if (typeof playerProgItems === 'object') {
            itemCount += Object.keys(playerProgItems).length;
          }
        }
      }

      // Display success message with counts
      const statusElement = document.getElementById('preset-status');
      if (statusElement) {
        statusElement.innerHTML = `
          <div class="success-message">
            <div class="success-message-headline">✓ Preset rules loaded successfully!</div>
            <div class="success-message-counts">Loaded: ${regionCount} regions, ${locationCount} locations, ${exitCount} exits, ${itemCount} items</div>
          </div>
        `;
      }

      // Trigger rules:loaded event to enable offline play
      this.eventBus.publish('rules:loaded', {});

      // Re-enable control buttons if needed (though rules:loaded might handle this elsewhere)
      // This is likely a remnant of an older architecture and this.gameUI is not defined here.
      // Control button states should be managed by their respective modules.
      // this.gameUI._enableControlButtons();
    } catch (error) {
      clearTimeout(fetchTimeoutId);
      // Abort + already cancelled (user clicked another preset) →
      // silent. Abort + still current → user-facing timeout error.
      if (error?.name === 'AbortError') {
        if (inflight.cancelled) {
          log('info', `Load cancelled: ${fullPath}`);
          return;
        }
        log('warn', `Load timed out after ${LOAD_FETCH_TIMEOUT_MS}ms: ${fullPath}`);
        const statusElement = document.getElementById('preset-status');
        if (statusElement) {
          statusElement.innerHTML = `
            <div class="error-message">
              <p>Loading timed out after ${(LOAD_FETCH_TIMEOUT_MS / 1000).toFixed(0)}s.</p>
              <p>The rules file may be too large to fetch over the current connection. Try reloading the page.</p>
            </div>
          `;
        }
        return;
      }
      log('error', 'Error loading rules file:', error);
      const statusElement = document.getElementById('preset-status');
      if (statusElement) {
        statusElement.innerHTML = `
          <div class="error-message">
            <p>Error loading rules file: ${this.escapeHtml(error.message)}</p>
          </div>
        `;
      }
    } finally {
      // Only clear the in-flight pointer if it still points at this
      // load — a newer click may have replaced it before the
      // try/finally returned.
      if (this._inflightLoad === inflight) this._inflightLoad = null;
    }
  }

  /**
   * Yield to the browser once so paint can flush before more
   * synchronous work runs. Used between fetch+parse and the
   * downstream eventBus publish so a "Loading…" indicator shows
   * before subscribers (which can be slow on big rules.json files)
   * lock the main thread.
   */
  _yieldToBrowser() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  renderTestResultBadge(gameData) {
    const testResults = gameData.test_results;

    // Define the five test types with their labels and full names for tooltips
    const testTypes = [
      { key: 'minimal_spoiler', fullName: 'Minimal Spoiler Test' },
      { key: 'full_spoiler', fullName: 'Full Spoiler Test' },
      { key: 'multiclient', fullName: 'Multi-client Test' },
      { key: 'multiworld', fullName: 'Multi-world Test' },
      { key: 'spoiler_fuzz', fullName: 'Spoiler Fuzz Test' },
    ];

    // Build badges for each test type
    const badges = testTypes.map(testType => {
      const result = testResults ? testResults[testType.key] : null;
      return this.renderSingleTestBadge(result, testType.fullName);
    }).join('');

    return `<div class="test-badges-container">${badges}</div>`;
  }

  renderSingleTestBadge(result, fullName) {
    let icon = '❓';
    let badgeClass = 'test-badge-unknown';
    let tooltipContent = `${fullName}: No data`;

    if (result) {
      if (result.passed) {
        icon = '✅';
        badgeClass = 'test-badge-passed';
        tooltipContent = `${fullName}: Passed`;
      } else {
        icon = '❌';
        badgeClass = 'test-badge-failed';
        tooltipContent = `${fullName}: Failed`;
      }

      // Add seed/player count info to tooltip if available
      if (result.total_seeds !== undefined && result.total_seeds > 1) {
        tooltipContent += `\nSeeds: ${result.seeds_passed}/${result.total_seeds} passed`;
        if (result.first_failure_seed) {
          tooltipContent += `\nFirst failure: Seed ${result.first_failure_seed}`;
        }
      }
      if (result.first_failure_player) {
        tooltipContent += `\nFirst failure: Player ${result.first_failure_player}`;
      }
      if (result.total_locations !== undefined) {
        tooltipContent += `\nLocations: ${result.locations_checked}/${result.total_locations} checked`;
      }
      // Add fuzz test run info to tooltip if available
      if (result.total_runs !== undefined) {
        tooltipContent += `\nRuns: ${result.runs_passed}/${result.total_runs} passed`;
        if (result.runs_failed > 0 && result.failure_types) {
          tooltipContent += `\nFailures: ${result.failure_types}`;
        }
      }
    }

    return `
      <div class="test-badge-mini ${badgeClass}" title="${this.escapeHtml(tooltipContent)}">
        <span class="test-icon-mini">${icon}</span>
      </div>
    `;
  }

  _renderProcgenStats(host, rulesData, playerId) {
    const stats = computeProcgenStats(rulesData, playerId);
    if (!stats) {
      host.innerHTML = '';
      return;
    }
    const driverLabel = procgenDriverLabel(stats, (s) => this.escapeHtml(s));

    const stopReasonClass = stats.stopReason === 'all_placed'
      ? 'preset-procgen-stop-ok'
      : stats.stopReason
        ? 'preset-procgen-stop-warn'
        : '';
    const stopReasonText = stats.stopReason
      ? `${this.escapeHtml(stats.stopReason)}${stats.stopReason === 'all_placed' ? ' ✓' : ' ⚠'}`
      : '(unknown)';

    const substrateBreakdown = Object.entries(stats.substrateCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => `${this.escapeHtml(id)} (${count})`)
      .join(' · ');

    const gridDimsLabel = stats.gridDims
      ? `${stats.gridDims.width}×${stats.gridDims.height}, ${stats.regionCount} of ${stats.gridDims.width * stats.gridDims.height} cells occupied`
      : `${stats.regionCount} regions`;

    const gateDensity = stats.regionCount > 0
      ? (stats.totalLogicGates / stats.regionCount).toFixed(2)
      : '0.00';

    // Auto-grow summary — only meaningful when at least one region
    // carried grow_telemetry. When every region grew at the initial
    // size (regionsAutoGrew === 0) we still show the line so the
    // user knows the formula is well-tuned for this seed.
    const anyTelemetry = stats.regions.some((r) => r.requestedSize !== null);
    const autoGrewLine = anyTelemetry
      ? `<div><strong>Auto-grew:</strong> <span class="${stats.regionsAutoGrew === 0 ? 'preset-procgen-stop-ok' : 'preset-procgen-stop-warn'}">${stats.regionsAutoGrew}/${stats.regionCount} regions</span></div>`
      : '';

    let html = `
      <h4 class="preset-procgen-title">Procgen</h4>
      <div class="preset-procgen-summary">
        <div><strong>Driver:</strong> ${driverLabel}</div>
        <div><strong>Substrates:</strong> ${substrateBreakdown}</div>
        <div><strong>Stop reason:</strong> <span class="${stopReasonClass}">${stopReasonText}</span></div>
        <div><strong>Grid:</strong> ${this.escapeHtml(gridDimsLabel)}</div>
        <div><strong>Logic gates:</strong> ${stats.totalLogicGates} (${gateDensity} per region)</div>
        ${autoGrewLine}
      </div>
    `;

    // Source preservation — top-down only. Compares procgen_metadata's
    // source_counts against the output we just computed.
    if (stats.sourceCounts) {
      const row = (label, sourceVal, outVal) => {
        const ok = sourceVal === outVal;
        const mark = ok ? '✓' : '✗';
        const cls = ok ? 'preset-procgen-stop-ok' : 'preset-procgen-stop-warn';
        return `<div><strong>${this.escapeHtml(label)}:</strong> ${outVal}/${sourceVal} <span class="${cls}">${mark}</span></div>`;
      };
      html += `
        <h5 class="preset-procgen-subtitle">Source preservation</h5>
        <div class="preset-procgen-summary">
          ${row('Locations', stats.sourceCounts.locations, stats.outputCounts.locations)}
          ${row('Exits', stats.sourceCounts.exits, stats.outputCounts.exits)}
          ${row('Logic gates', stats.sourceCounts.logic_gates, stats.outputCounts.logic_gates)}
          ${row('Regions', stats.sourceCounts.regions, stats.outputCounts.regions)}
        </div>
      `;
    }

    // Per-region table — sorted by density descending so outliers
    // surface at the top. (The plan calls out region-size formula
    // tuning as the next task; high-density rows are the rows where
    // the formula picked too-small a size.) The Grow column shows
    // "—" when telemetry is absent, "0" when the initial size was
    // sufficient, or "N (Wreq×Hreq)" with a warning style when the
    // substrate had to grow N times from the formula's pick.
    const regionsSorted = stats.regions.slice().sort((a, b) => b.density - a.density);
    const showGrowCol = anyTelemetry;
    let tableBody = '';
    for (const r of regionsSorted) {
      let growCell = '';
      if (showGrowCol) {
        if (r.requestedSize === null) {
          growCell = '<td>—</td>';
        } else if (r.growAttempts === 0) {
          growCell = '<td><span class="preset-procgen-stop-ok">0</span></td>';
        } else {
          const req = `${r.requestedSize.width}×${r.requestedSize.height}`;
          growCell = `<td><span class="preset-procgen-stop-warn">${r.growAttempts}</span> <span class="preset-procgen-grow-detail">(from ${this.escapeHtml(req)})</span></td>`;
        }
      }
      tableBody += `
        <tr>
          <td>${this.escapeHtml(r.name)}</td>
          <td>${this.escapeHtml(r.substrate)}</td>
          <td>${r.exits}</td>
          <td>${r.locations}</td>
          <td>${r.width}×${r.height}</td>
          <td>${r.density.toFixed(3)}</td>
          ${growCell}
        </tr>
      `;
    }
    html += `
      <h5 class="preset-procgen-subtitle">Per-region</h5>
      <table class="preset-procgen-table">
        <thead>
          <tr>
            <th>Region</th><th>Substrate</th><th>Exits</th>
            <th>Locations</th><th>Grid w×h</th><th>Density</th>
            ${showGrowCol ? '<th title="Substrate auto-grow attempts. >0 means the topDownRegionSize formula under-provisioned.">Grow</th>' : ''}
          </tr>
        </thead>
        <tbody>${tableBody}</tbody>
      </table>
    `;

    host.innerHTML = html;

    // Playback-bot widget moved to its own panel/module (Phase 1 of
    // the playback-bot refactor) — see frontend/modules/playbackBot/.
  }

  _formatSphereTooltip(enriched) {
    // Multi-line title attribute. Most browsers render "\n" as a
    // line break in title tooltips. Renderer expects sphereIndex,
    // status (current|completed|future|unknown), locations[], and
    // optional items: Map<location, itemName>.
    const header = enriched.status && enriched.status !== 'unknown'
      ? `Sphere ${enriched.sphereIndex} (${enriched.status})`
      : `Sphere ${enriched.sphereIndex}`;
    const lines = [header];
    if (enriched.locations.length === 0) {
      lines.push('No locations in this sphere');
    } else {
      lines.push(`${enriched.locations.length} location${enriched.locations.length === 1 ? '' : 's'}:`);
      for (const loc of enriched.locations) {
        const itemName = enriched.items?.get(loc);
        lines.push(itemName
          ? `  • ${loc}: ${itemName}`
          : `  • ${loc}`);
      }
    }
    return lines.join('\n');
  }

  async _refreshSphereEnrichment() {
    // Only meaningful when the detail view is open and showing a
    // chart for some preset. Enrichment is keyed to that preset so
    // a stale dataLoaded for a different preset is ignored.
    const gameDirectory = this.currentGameDirectory;
    const seedName = this.currentSeedName;
    if (!gameDirectory || !seedName) return;
    const cacheKey = `${gameDirectory}/${seedName}`;

    let sphereData = null;
    let currentSphere = null;
    let checkedLocations = null;
    let locationItems = null;
    try {
      const getSphereData = centralRegistry.getPublicFunction('sphereState', 'getSphereData');
      const getCurrentSphere = centralRegistry.getPublicFunction('sphereState', 'getCurrentSphere');
      const getCheckedLocations = centralRegistry.getPublicFunction('sphereState', 'getCheckedLocations');
      sphereData = getSphereData?.();
      currentSphere = getCurrentSphere?.();
      const checkedArr = getCheckedLocations?.();
      if (Array.isArray(checkedArr)) checkedLocations = new Set(checkedArr);
      // staticData.locationItems is the canonical location → item
      // map maintained by stateManager. Used for the optional item
      // names in tooltips when commonUI.showLocationItems is on.
      const staticData = stateManager?.getStaticData?.();
      if (staticData?.locationItems) locationItems = staticData.locationItems;
    } catch (e) {
      log('warn', 'Failed to read sphereState:', e?.message);
      return;
    }
    if (!Array.isArray(sphereData) || sphereData.length === 0) return;

    let showLocationItems = false;
    try {
      showLocationItems = await settingsManager.getSetting(
        'moduleSettings.commonUI.showLocationItems', true,
      );
    } catch (e) {
      // settingsManager unavailable — proceed without item names.
    }

    // Bail if the user navigated to a different preset while we
    // awaited settings.
    if (this.currentGameDirectory !== gameDirectory
        || this.currentSeedName !== seedName) return;

    this._sphereEnrichment = {
      cacheKey,
      enrichment: buildSphereEnrichment(sphereData, {
        currentSphere, checkedLocations, locationItems, showLocationItems,
      }),
    };

    // Re-render the chart if it's currently visible.
    if (this.viewState.showSphereLog) {
      const host = this.presetsListContainer?.querySelector('#sphere-log-chart');
      if (host) this._renderSphereLogChart(host, gameDirectory, seedName);
    }
  }

  _renderSphereLogChart(host, gameDirectory, seedName) {
    if (!host) return;
    const cacheKey = `${gameDirectory}/${seedName}`;
    const renderShape = (shape) => {
      if (!shape || shape.length === 0) {
        host.innerHTML = '<div class="preset-sphere-empty">No spheres recorded.</div>';
        return;
      }
      // Enrichment is per-preset; ignore stale enrichment from a
      // previously-displayed preset.
      const enrichment = (this._sphereEnrichment?.cacheKey === cacheKey)
        ? this._sphereEnrichment.enrichment
        : null;

      const cellHtml = (sphereIndex) => {
        const enriched = enrichment?.get(sphereIndex);
        const classes = ['preset-sphere-tile'];
        let titleAttr = '';
        if (enriched) {
          classes.push('preset-sphere-tile-enriched');
          if (enriched.status) classes.push(`preset-sphere-tile-${enriched.status}`);
          titleAttr = ` title="${this.escapeHtml(this._formatSphereTooltip(enriched))}"`;
        }
        const idx = this.escapeHtml(sphereIndex);
        return `<span class="${classes.join(' ')}" data-sphere-index="${idx}"${titleAttr}></span>`;
      };

      let inner = `
        <div class="preset-sphere-row preset-sphere-header">
          <span class="preset-sphere-cell-num">Sphere</span>
          <span class="preset-sphere-cell-count">Frac.</span>
          <span class="preset-sphere-cell-bar">Bar</span>
        </div>
      `;
      for (const { integerSphere, fractionalCount, sphereIndices } of shape) {
        let cells = '';
        for (let i = 0; i < fractionalCount; i += 1) {
          // Fall back to the integer label if the parser produced
          // no per-cell sphere indices (older callers, or malformed
          // input). The fallback is a graceful degradation: the cell
          // still has data-sphere-index, just at integer granularity.
          const sphereIndex = sphereIndices?.[i] ?? String(integerSphere);
          cells += cellHtml(sphereIndex);
        }
        inner += `
          <div class="preset-sphere-row">
            <span class="preset-sphere-cell-num">${integerSphere}</span>
            <span class="preset-sphere-cell-count">${fractionalCount}</span>
            <span class="preset-sphere-cell-bar">${cells}</span>
          </div>
        `;
      }
      host.innerHTML = inner;

      // Wire click handlers on enriched cells. Click activates the
      // spoiler-checklist panel first (so its DOM is laid out and
      // visible) and then publishes scrollToSphere — the checklist
      // wraps the scroll in requestAnimationFrame so the activation
      // pass has time to complete.
      if (enrichment) {
        for (const cell of host.querySelectorAll('.preset-sphere-tile-enriched')) {
          cell.addEventListener('click', () => {
            const sphereIndex = cell.dataset.sphereIndex;
            if (!sphereIndex) return;
            this.eventBus.publish('ui:activatePanel', { panelId: 'spoilerChecklistPanel' });
            // ⛓ S1: scroll once the panel exists (it may have been created).
            afterPanelOpen('spoilerChecklistPanel', () => this.eventBus.publish('spoilerChecklist:scrollToSphere', { sphereIndex }));
          });
        }
      }
    };

    if (this._sphereLogCache?.cacheKey === cacheKey) {
      renderShape(this._sphereLogCache.shape);
      return;
    }

    const gameData = this.presets?.[gameDirectory];
    const folderData = gameData?.folders?.[seedName];
    const sphereFile = (folderData?.files ?? []).find((f) => f.endsWith('_sphere_log.jsonl'));
    const rulesFile = (folderData?.files ?? []).find((f) => isRulesFileName(f));

    // Embedded-first: a procgen rules.json may carry the sphere log
    // as a top-level `sphere_log` array (Phase 4 of the
    // debugging-tools plan), with no separate `.jsonl` file on disk.
    // Try the separate file first when present (Python-generated
    // presets), then fall back to the embedded field. Mirrors the
    // sphereState loader's loadEmbeddedFirstThenFile logic so both
    // panels resolve the same source.
    if (!sphereFile && !rulesFile) {
      host.innerHTML = '<div class="preset-sphere-empty">No sphere log available.</div>';
      return;
    }
    host.innerHTML = '<div class="preset-sphere-empty">Loading sphere log…</div>';

    const fetchSeparateFile = () => {
      const filePath = `./presets/${gameDirectory}/${seedName}/${sphereFile}`;
      return fetch(filePath, { cache: 'reload' })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.text();
        });
    };

    const fetchEmbedded = () => {
      const rulesPath = `./presets/${gameDirectory}/${seedName}/${rulesFile}`;
      return fetch(rulesPath, { cache: 'reload' })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        })
        .then((rulesDoc) => {
          const entries = rulesDoc?.sphere_log;
          if (!Array.isArray(entries) || entries.length === 0) {
            throw new Error('no embedded sphere_log');
          }
          // Re-stringify to JSONL so parseSphereLogShape's existing
          // line-by-line parser handles it without a special case.
          return entries.map((e) => JSON.stringify(e)).join('\n');
        });
    };

    const fetchPromise = sphereFile
      ? fetchSeparateFile().catch(() => (rulesFile ? fetchEmbedded() : Promise.reject(new Error('no sphere log'))))
      : fetchEmbedded();

    fetchPromise
      .then((text) => {
        const shape = parseSphereLogShape(text);
        this._sphereLogCache = { cacheKey, shape };
        // Re-check the toggle state in case the user toggled off
        // before the fetch resolved.
        if (this.viewState.showSphereLog) renderShape(shape);
      })
      .catch((err) => {
        log('warn', `Sphere log fetch failed for ${gameDirectory}/${seedName}:`, err.message);
        host.innerHTML = '<div class="preset-sphere-empty">Sphere log could not be loaded.</div>';
      });
  }

  _loadViewState() {
    try {
      const raw = localStorage.getItem(VIEW_LS_KEY);
      if (!raw) return { ...DEFAULT_VIEW_STATE };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_VIEW_STATE, ...parsed };
    } catch (e) {
      return { ...DEFAULT_VIEW_STATE };
    }
  }

  _saveViewState() {
    try {
      localStorage.setItem(VIEW_LS_KEY, JSON.stringify(this.viewState));
    } catch (e) {
      // ignore
    }
  }

  _computeDetailNav(gameDirectory, seedName, playerId) {
    return computeDetailNav(this._currentOrderedTuples, this.presets, {
      gameDirectory, seedName, playerId,
    });
  }

  _ensureStylesInjected() {
    // Idempotent: if a previous panel instance (or earlier render of
    // this one) injected the stylesheet, leave it alone.
    if (typeof document === 'undefined') return;
    if (document.getElementById(PRESET_STYLES_ID)) return;
    const style = document.createElement('style');
    style.id = PRESET_STYLES_ID;
    style.textContent = PRESET_STYLES;
    document.head.appendChild(style);
  }

  _renderToolbarHtml() {
    const t = this.toolbarState;
    const opt = (value, label, current) => {
      const sel = value === current ? ' selected' : '';
      return `<option value="${this.escapeHtml(value)}"${sel}>${this.escapeHtml(label)}</option>`;
    };
    return `
      <div class="presets-toolbar">
        <input type="text" class="presets-toolbar-search"
               placeholder="Search games…"
               value="${this.escapeHtml(t.query || '')}" />
        <label>Sort:
          <select class="presets-toolbar-sort">
            ${opt('index', 'Index order', t.sortKey)}
            ${opt('name', 'Name (A→Z)', t.sortKey)}
            ${opt('seedCount', '# of seeds', t.sortKey)}
            ${opt('testPassCount', 'Test pass count', t.sortKey)}
          </select>
        </label>
        <label>Tests:
          <select class="presets-toolbar-tests">
            ${opt('any', 'Any', t.filters.testStatus)}
            ${opt('passing', 'Passing', t.filters.testStatus)}
            ${opt('failing', 'Failing', t.filters.testStatus)}
            ${opt('unknown', 'Unknown', t.filters.testStatus)}
          </select>
        </label>
        <label>World:
          <select class="presets-toolbar-world">
            ${opt('any', 'Any', t.filters.worldType)}
            ${opt('original', 'Original', t.filters.worldType)}
            ${opt('worldgen', 'Worldgen', t.filters.worldType)}
            ${opt('vanilla', 'Vanilla', t.filters.worldType)}
            ${opt('multiworld', 'Multiworld', t.filters.worldType)}
          </select>
        </label>
        <label>Sphere log:
          <select class="presets-toolbar-sphere">
            ${opt('either', 'Either', t.filters.hasSphereLog)}
            ${opt('yes', 'Yes', t.filters.hasSphereLog)}
            ${opt('no', 'No', t.filters.hasSphereLog)}
          </select>
        </label>
        <label>Procgen:
          <select class="presets-toolbar-procgen">
            ${opt('either', 'Either', t.filters.hasProcgenData)}
            ${opt('yes', 'Yes', t.filters.hasProcgenData)}
            ${opt('no', 'No', t.filters.hasProcgenData)}
          </select>
        </label>
      </div>
    `;
  }

  _attachToolbarHandlers(container) {
    const search = container.querySelector('.presets-toolbar-search');
    const sortSel = container.querySelector('.presets-toolbar-sort');
    const testsSel = container.querySelector('.presets-toolbar-tests');
    const worldSel = container.querySelector('.presets-toolbar-world');
    const sphereSel = container.querySelector('.presets-toolbar-sphere');
    const procgenSel = container.querySelector('.presets-toolbar-procgen');
    if (!search) return; // No toolbar rendered (defensive — shouldn't happen).

    const apply = (mutator) => {
      mutator(this.toolbarState);
      this._saveToolbarState();
      this.renderGamesList();
      // Re-focus the search input after re-render so typing flows
      // uninterrupted. Caret position is preserved by the value
      // round-trip through render.
      const next = this.presetsListContainer?.querySelector('.presets-toolbar-search');
      if (next && document.activeElement !== next) {
        next.focus();
        next.setSelectionRange(next.value.length, next.value.length);
      }
    };

    search.addEventListener('input', () => apply((s) => { s.query = search.value; }));
    sortSel.addEventListener('change', () => apply((s) => { s.sortKey = sortSel.value; }));
    testsSel.addEventListener('change', () => apply((s) => { s.filters.testStatus = testsSel.value; }));
    worldSel.addEventListener('change', () => apply((s) => { s.filters.worldType = worldSel.value; }));
    sphereSel.addEventListener('change', () => apply((s) => { s.filters.hasSphereLog = sphereSel.value; }));
    procgenSel.addEventListener('change', () => apply((s) => { s.filters.hasProcgenData = procgenSel.value; }));
  }

  _loadToolbarState() {
    try {
      const raw = localStorage.getItem(TOOLBAR_LS_KEY);
      if (!raw) return { ...DEFAULT_TOOLBAR_STATE,
        filters: { ...DEFAULT_TOOLBAR_STATE.filters } };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_TOOLBAR_STATE,
        ...parsed,
        filters: { ...DEFAULT_TOOLBAR_STATE.filters, ...(parsed?.filters ?? {}) },
      };
    } catch (e) {
      return { ...DEFAULT_TOOLBAR_STATE,
        filters: { ...DEFAULT_TOOLBAR_STATE.filters } };
    }
  }

  _saveToolbarState() {
    try {
      localStorage.setItem(TOOLBAR_LS_KEY, JSON.stringify(this.toolbarState));
    } catch (e) {
      // ignore — quota exceeded or storage disabled
    }
  }

  /**
   * Decide which player's slice of a rules file to load.
   *
   * A multiworld rules.json describes every player; the app only ever loads
   * one of them. Guessing silently (the old behaviour: always player 1) means
   * the user sees somebody else's game with no indication anything went
   * wrong, so we infer when the data identifies a player and ask when it
   * doesn't.
   *
   * Precedence:
   *   1. An explicit ID from the caller (per-player preset buttons).
   *   2. Inference from the file name / rules content (see
   *      utils/playerInference.js).
   *   3. A `?player=N` URL parameter naming a player the file contains —
   *      this is how the automated harness picks a slot without a dialog.
   *   4. Ask the user.
   *
   * @param {string} fileName - File name or path the rules came from
   * @param {Object} rulesData - Parsed rules JSON
   * @param {string|number|null} explicitPlayerId - ID supplied by the caller
   * @returns {Promise<string|null>} The chosen player ID, or null if the user
   *   cancelled (in which case the caller must abort the load).
   */
  async resolvePlayerIdInteractive(fileName, rulesData, explicitPlayerId = null) {
    if (explicitPlayerId !== null && explicitPlayerId !== undefined && explicitPlayerId !== '') {
      return String(explicitPlayerId);
    }

    const { playerId, players, reason } = resolvePlayerId(fileName, rulesData);
    if (playerId !== null) {
      log('info',
        `[PresetUI] Player ${playerId} inferred for ${fileName} (${reason}).`
      );
      return playerId;
    }

    // Ambiguous: several players, nothing in the file says which one.
    const urlPlayer = this._playerIdFromUrl();
    if (urlPlayer && players.some((p) => p.id === urlPlayer)) {
      log('info',
        `[PresetUI] Player ${urlPlayer} taken from the ?player= URL parameter for ${fileName}.`
      );
      return urlPlayer;
    }

    log('info',
      `[PresetUI] ${fileName} contains ${players.length} players and none is identified — asking the user.`
    );
    return this.promptForPlayerSelection(players, fileName);
  }

  /**
   * Read a player ID from the `?player=` URL parameter.
   * @returns {string|null}
   * @private
   */
  _playerIdFromUrl() {
    try {
      const value = new URLSearchParams(window.location.search).get('player');
      return value ? String(value) : null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Ask the user which player to load from a multiworld rules file.
   *
   * Modelled on the shared custom-URL warning modal: a promise-returning
   * overlay with inline styles, so it works regardless of which panel (or
   * none) is currently rendered.
   *
   * @param {Array<{id: string, name: string, game: string|null}>} players
   * @param {string} fileName - Shown so the user knows what they're choosing for
   * @returns {Promise<string|null>} Chosen player ID, or null if cancelled.
   */
  promptForPlayerSelection(players, fileName) {
    if (!players || players.length === 0) return Promise.resolve(null);
    if (players.length === 1) return Promise.resolve(players[0].id);

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'preset-player-select-overlay';
      Object.assign(overlay.style, {
        position: 'fixed',
        inset: '0',
        background: 'rgba(0, 0, 0, 0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: '100000',
      });

      const dialog = document.createElement('div');
      Object.assign(dialog.style, {
        background: '#2d2d30',
        color: '#cccccc',
        border: '1px solid #3c9dd0',
        borderRadius: '6px',
        padding: '20px',
        maxWidth: '520px',
        width: 'calc(100% - 40px)',
        maxHeight: 'calc(100% - 40px)',
        overflowY: 'auto',
        fontSize: '13px',
      });

      const rows = players
        .map((player) => {
          const game = player.game
            ? `<span style="color:#9aa0a6;"> — ${this.escapeHtml(player.game)}</span>`
            : '';
          return `
            <button class="preset-player-choice" data-player="${this.escapeHtml(player.id)}"
                    style="display:block;width:100%;text-align:left;margin:4px 0;padding:8px 10px;
                           background:#3c3c3c;color:#e6e6e6;border:1px solid #555;border-radius:4px;
                           cursor:pointer;font-size:13px;">
              <strong>Player ${this.escapeHtml(player.id)}</strong>: ${this.escapeHtml(player.name)}${game}
            </button>`;
        })
        .join('');

      dialog.innerHTML = `
        <h3 style="margin:0 0 8px 0;color:#ffffff;font-size:15px;">Which player?</h3>
        <p style="margin:0 0 12px 0;line-height:1.4;">
          ${this.escapeHtml(fileName)} is a multiworld file describing
          ${players.length} players. Choose the player whose game you want to load.
        </p>
        <div class="preset-player-choices">${rows}</div>
        <div style="margin-top:14px;text-align:right;">
          <button class="preset-player-cancel"
                  style="padding:6px 14px;background:#3c3c3c;color:#cccccc;border:1px solid #555;
                         border-radius:4px;cursor:pointer;">Cancel</button>
        </div>
      `;

      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown, true);
        overlay.remove();
        resolve(value);
      };
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          finish(null);
        }
      };

      dialog.querySelectorAll('.preset-player-choice').forEach((button) => {
        button.addEventListener('click', () =>
          finish(button.getAttribute('data-player'))
        );
      });
      dialog
        .querySelector('.preset-player-cancel')
        .addEventListener('click', () => finish(null));
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) finish(null);
      });
      document.addEventListener('keydown', onKeyDown, true);

      overlay.appendChild(dialog);
      document.body.appendChild(overlay);
      const firstChoice = dialog.querySelector('.preset-player-choice');
      if (firstChoice) firstChoice.focus();
    });
  }

  escapeHtml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return unsafe
      .toString()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

// Add default export
export default PresetUI;

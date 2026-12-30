import {
  stateManagerProxySingleton as stateManager, getLastRawJsonData,
} from '../stateManager/index.js';
import settingsManager from '../../app/core/settingsManager.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import {
  getDispatcher, getModuleEventBus, setActivePanelInstance, openPanels, getSeedlingRegionGlue, getSeedlingWasmSolveServices,
  getSeedlingWasmAheadChains, getSeedlingWasmAheadServices, getSeedlingWasmLiveLevel,
} from './index.js';
// ⛓ SOLVE PROGRESS — DOM + model only (it imports no solver: the stream arrives as plain snapshots).
import { SolveProgressLine, SolveProgressView } from './seedlingSolveProgressView.js';
import { SolveWatchView } from './seedlingSolveWatchView.js';
import { createRoomSketch } from './seedlingRoomSketch.js';
import { AP_ITEM_FOUND_EVENT, RULES_RELOADED_IN_PLACE_EVENT } from './seedlingRegionGlue.js';
import {
  ATLAS_INDEX_UNREAD_HEADING, ATLAS_INDEX_UNREAD_TEXT, CUSTOM_SET_NOT_PLAYABLE, RANDOMIZER_ARMS,
  entranceShuffleRefusal, seedlingRandomizerEligibility, servedRegionAtlas,
  SO_SAVE_CAPABILITY, buildNameFromWasmPath, capabilitiesOf,
} from './seedlingRandomizerEligibility.js';
import { generatedRoomCensus } from '../seedlingDemo/seedlingGenRoomPayload.js';
// ⛓ J3 — import-free (it imports nothing), so the panel's closure gains one small file.
import { atlasRoomRegions } from '../seedlingDemo/seedlingAtlasCheckTable.js';
// ⛓ VANILLA MAP — import-free (the controller imports no model): the real-room name → cell map.
import { realRoomPlaybackMap } from './seedlingPlaybackController.js';
import { createApFoundReadout } from './seedlingRandomizerReadout.js';
import { FlashBridgeAdapter } from './flashBridgeAdapter.js';
import { PUSH_INTERVAL_MS, WasmBridgeAdapter } from './wasmBridgeAdapter.js';
import { createHeldKeyRelease, dispatchGameKey, focusGameCanvas } from './gameInput.js';
// ⛓ TOUCH CONTROLS — generic: the game's config declares its buttons (`touch_controls`).
import { TOUCH_SETTING_KEY, mountTouchControls, parseTouchLayout, touchControlsVisible } from './touchControls.js';
import { atlasIndexPath, mapDocumentPath, playerOfRawPayload, regionAtlasOf, rulesOfRawPayload } from './mapDocumentPath.js';
import { playedReturnSpawns } from './playedMapDocument.js';
import { seedlingMountKey } from './seedlingMountKey.js';
// ⛓ S4 — the host's held level sets and atlases: THESE instances (static, beside `presetUI.js`, their writer) are
// the ones handed to the wiring, which is reached through a computed URL (a second instance in the bundled build).
import { levelSetCache } from '../procgenCore/levelSetCache.js';
import { ensureHeld, heldLevelSetOf, levelSetRefOf } from '../procgenCore/levelSetReference.js';
// ⛓ B5 — the app's lazy door into the document library + the running game's holds (imports nothing statically: the
// library's own modules are fetched document-relative on the first front MISS, so the bundle carries none of it).
import { createLevelSetHolder, createLibraryFront } from '../procgenCore/levelSetLibrary.js';

import { atlasCache } from '../procgenCore/atlasCache.js';
// ⛓ S4 — Edit ▸ opens a held set's room back in the lab: the ONE opener both Edit ▸ callers use (⚖ region-editor-launch
// Q1). ⛔ STATIC, for the same reason as the caches: its lab-panel registry is module state.
import { openRoomEditor } from '../procgenPipeline/regionEditors.js';
import { leftWithoutCloseText, notOpenedText } from '../procgenLab/labOpeningTexts.js';
// ⛓ RE2 — the JS runtime's save, one localStorage key per room (the mount key).
import { createJsSaveController, JS_SAVE_DEFAULT, JS_SAVE_SETTING_KEY } from './seedlingJsSave.js';
import { createWasmSaveController } from './seedlingWasmSave.js';
// ⛓ seedling-checkpoints-panel (S3) — the Checkpoints section, its recorder and its store (none loads the JS model).
import { CHECKPOINTS_DEFAULT, CHECKPOINTS_LIMIT_DEFAULT, CHECKPOINTS_ROOMS_KEPT_KEY, CHECKPOINTS_RUNS_KEPT_KEY, CHECKPOINTS_SETTING_KEY,
  createCheckpointStore, packCheckpointSet, readLimit, unpackCheckpointSet } from './seedlingCheckpointStore.js';
import { createCheckpointRecorder } from './seedlingCheckpointRecorder.js';
import { buildCheckpointsSection } from './seedlingCheckpointsSection.js';
import { CHECKPOINTS_DB_NAME } from './seedlingCheckpointIdb.js';
import { DATABASE_CLEARED_EVENT } from '../storagePanel/idbDatabases.js';
import { jsRuntimeOf, resumeSeedlingCheckpoint } from './seedlingCheckpointResume.js';
import { wayToCheckpoint } from './seedlingCheckpointPath.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { peekSphereStateSingleton } from '../sphereState/singleton.js';
import { getBuildInfo } from '../../app/buildInfo.js';
import { reportStorageWriteFailure } from '../../app/core/storageQuota.js';
// ⛓ USE THE SAVE / CLEAR for the Flash (Ruffle) save `…/shrumsave` (slice ruffle-save-toggle-clear).
import {
  clearRuffleSave, endRuffleSaveRun, prepareRuffleSave, ruffleSaveKey, RUFFLE_SAVE_DEFAULT, RUFFLE_SAVE_SETTING_KEY,
} from './seedlingRuffleSave.js';
// ⛓ SOLVER LIMIT OFF — import-free: the Solver section's limit controls and Stop.
import { SOLVER_LIMIT_PROPS, anySolving, backstopMsOf, buildSolverLimitRow, stopSolves, wasmBudgetKnobOf } from './seedlingSolverLimitControls.js';
import { SOLVE_DEMO_EVENT, SOLVE_DEMOS, pushDemoWindow, solveDemoMissing, solveDemoMoved, solveDemoStage } from './seedlingSolveDemo.js';
import { SUB_REGION_PARTITION, buildSubRegionMap } from './seedlingSubRegions.js';
import { KILLLOCK_SETTING_KEYS, killLockPageQuery } from './seedlingKillLockSettings.js';
import { KILLLOCK_BODIES_DEFAULTS, applyKillLockBodies, formatKillLockBodies } from '../seedlingDemo/killLockBodies.js';
import { CONTACT_SETTING_KEYS, contactPageParam } from './seedlingContactSettings.js';
import { CONTACT_FIDELITY_DEFAULTS, applyContactFidelity, formatContactFidelity } from '../seedlingDemo/contactFidelity.js';
import { AXE_DODGE_SETTING_KEY, axeDodgeOverride, axeDodgePageParam } from './seedlingAxeDodgeSettings.js';
import { DASH_ONLY_WINDOW_SETTING_KEY, dashOnlyWindowOverride, dashOnlyWindowPageParam } from './seedlingDashOnlyWindowSettings.js';
import { DASH_SHAPE_SETTING_KEYS, dashShapeSettingValues, dashShapeSpec, dashShapePageParam } from './seedlingDashShapeSettings.js';
import {
  CAMERA_SETTING_KEY, EFFECTS_SETTING_KEY, GRAPHICS_SETTING_KEY, LIGHTS_SETTING_KEY, cameraMode, effectsMode, graphicsPageParams, graphicsStack, lightsMode,
} from './seedlingGraphicsSettings.js';
import {
  SPEED_MAX, SPEED_MIN, SPEED_QUICK_CHOICES, SPEED_SETTING_KEY, SPEED_STEP, achievedReadout, formatSpeed, gameSpeedPageParam,
  readGameSpeed,
} from './seedlingGameSpeedSettings.js';
import {
  SOUND_SETTING_KEY, START_SETTING_KEY, VOLUME_SETTING_KEY, soundMode, soundPageParams, soundVolume, startMode,
  MUSIC_SETTING_KEY, MUSIC_VOLUME_SETTING_KEY, musicPageParams,
} from './seedlingSoundSettings.js';
import { solverEnvPageParam } from './seedlingSolverEnvCarry.js';
import { RUFFLE_CDN } from './ruffleCdn.js';
import { planWay, primaryStartRegion } from '../regionView/regionActions.js';
import { PathFinder } from '../shared/pathfinder.js';
import { registerClickAction, unregisterClickAction, getClickAction, ONLY_BY_THE_QUEUE } from '../regionView/clickActions.js';
import { makeFlashTeleportActions, TELEPORT_BREAKS_THE_PATH } from './flashClickActions.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS, setGameCovered } from '../commonUI/rulesPendingNotice.js';
import { SubstrateInactiveOverlay, NOT_IN_THIS_GAME } from '../shared/substrateInactiveOverlay.js';

function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('flashPanelUI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[flashPanelUI] ${message}`, ...data);
  }
}

const GAMES_DIR = './modules/flashPanel/games/';
const SWF_DIR = './modules/flashPanel/swf/';
// SWFRecomp-recompiled game pages (__swfBridge contract). The built
// artifacts are NOT committed (23.8 MB wasm) — see this module's
// README.md for the copy command that stages them locally.
const WASM_DIR = './modules/flashPanel/wasm/';
// Transport selection, mirroring moduleSettings.bounceDemo.renderer:
// 'auto' (default) uses the wasm page when the game wiring provides
// one, real Flash otherwise; 'flash'/'wasm' force a transport; 'js'
// (Seedling only) mounts the JavaScript model's page instead of the
// wasm build — the same iframe contract, so the same init flow.
const RUNTIME_SETTING_KEY = 'moduleSettings.flashPanel.runtime';
/**
 * ⛓ Seedling solver-walk S1 — the Playback Bot's SOLVER mode on the JS
 * runtime (default OFF: the solve is synchronous on the page's main thread
 * until S2's Worker lands). Read at init and on change WITHOUT a reinit — it
 * changes how the bot picks keys, not which game page runs.
 */
const SOLVER_WALK_SETTING_KEY = 'moduleSettings.flashPanel.seedlingSolverWalk';
/** ⛓ Seedling solver-walk O3 → DETERMINISTIC BUDGET — the wasm engine's solve budget in WORK units (read at each solve). */
const WASM_SOLVER_BUDGET_SETTING_KEY = 'moduleSettings.flashPanel.seedlingWasmSolverBudgetWork';
/** ⛓ Seedling SHOULD-STOP → DETERMINISTIC BUDGET — the upgrade window in WORK units, both runtimes (0 = the budget). */
const SOLVER_UPGRADE_WINDOW_SETTING_KEY = 'moduleSettings.flashPanel.seedlingSolverUpgradeWindowWork';
/** ⛓ SOLVER LIMIT OFF — the no-work-limit and backstop settings (both runtimes; the Solver section's row). */
const SOLVER_LIMIT_SETTING_KEYS = new Set(Object.values(SOLVER_LIMIT_PROPS).map((p) => `moduleSettings.flashPanel.${p}`));
/** ⛓ SOLVER LIMIT OFF — how often the Stop button re-reads whether a solve is in flight (ms). */
const SOLVER_STOP_POLL_MS = 250;
/** After a resume, when no way to the checkpoint is known (⚖ the maintainer 2026-12-30, 8c9dad59). */
export const NO_WAY_TO_CHECKPOINT = "No way to this checkpoint was found, so the path no longer fits where you are.";

/**
 * ⛓ PANEL LAYOUT — the RETIRED progress-view setting (off | auto | always, and before that a boolean). Read once, when
 * a viewer has no saved section state yet: `always` (or `true`) opens the Solver section. Nothing writes it.
 */
const RETIRED_SOLVE_PROGRESS_SETTING_KEY = 'moduleSettings.flashPanel.seedlingSolveProgressView';
/** ⛓ SOLVE PROGRESS S1 — the progress refresh rate (ms; on the solve's envelope, never the request). */
const SOLVE_PROGRESS_INTERVAL_SETTING_KEY = 'moduleSettings.flashPanel.seedlingSolveProgressIntervalMs';
/** ⛓ KILLLOCK HOOK — the model's kill-lock body switches, one setting each (`seedlingKillLockSettings.js`). */
const KILLLOCK_SETTING_KEY_SET = new Set(Object.values(KILLLOCK_SETTING_KEYS));
/** ⛓ CONTACT HOOK — the model's contact switches, one setting each (`seedlingContactSettings.js`). */
const CONTACT_SETTING_KEY_SET = new Set(Object.values(CONTACT_SETTING_KEYS));
/**
 * ⛓ Seedling JS J1 — the JS runtime's page, document-relative like WASM_DIR.
 * ⛔ A PATH, never an import: the page's closure is the whole JS model, and a
 * static import here would put it in the shipped panel bundle.
 */
const JS_RUNTIME_PAGE = './modules/seedlingDemo/jsRuntime.html';
/** The one game the JS runtime plays. */
const JS_RUNTIME_CONFIG = 'seedling.json';
/**
 * ⛓ PANEL LAYOUT (slice `seedling-panel-layout`, ⚖ the user 2026-10-24) — the panel's collapsible sections, top to
 * bottom under the game and its progress line, and the localStorage key that keeps which are open, per viewer
 * (declared in `moduleInfo.storage`). All start closed.
 */
export const PANEL_SECTIONS = Object.freeze(['solver', 'checkpoints', 'settings', 'tools']);
const SECTION_TITLES = Object.freeze({ solver: 'Solver', checkpoints: 'Checkpoints', settings: 'Settings', tools: 'Tools' });
/**
 * ⛓ seedling-checkpoints-panel (S3) — how long the Resume button waits for the stopped walk to be over (the bot's
 * `stop` + `reset`, the page's `reset`) before it gives the resume its chance (S2 then refuses a walk still in flight).
 */
const CHECKPOINT_STOP_SETTLE_MS = 5000;
export const SECTIONS_STORAGE_KEY = 'flashPanel_sections';
/**
 * ⛓ PANEL LAYOUT — the Settings section's controls, in order. Each writes the SAME setting the Settings panel writes
 * (`settingsManager.updateSetting`) and follows it back on `settings:changed`, so the two never disagree; its values
 * and tooltip are the schema's (`centralRegistry`), only the short label is the panel's. `when` says which games /
 * runtimes it applies to. ⛔ Not the solver budgets (⚖ plans identical on every machine) nor the fidelity switches —
 * ⛓ SOLVER LIMIT OFF: the no-work-limit / backstop controls and Stop live in the SOLVER section instead
 * (`seedlingSolverLimitControls.js`, ⚖ the user 2026-11-10: "I want to add it there").
 */
/** ⛓ SAVE HINT — the line beside both "Use the save" switches (exported for the structural pin). */
export const SAVE_SWITCH_HINT = 'takes effect on the next game load';
const SETTINGS_CONTROLS = Object.freeze([
  { prop: 'runtime', label: 'Runtime', when: 'always' },
  { prop: 'seedlingJsGraphics', label: 'Graphics', when: 'js' },
  { prop: 'seedlingJsCamera', label: 'Camera', when: 'js' },
  { prop: 'seedlingJsLights', label: 'Lights', when: 'js' },
  { prop: 'seedlingJsEffects', label: 'Effects', when: 'js' },
  { prop: 'seedlingJsSpeed', label: 'Game speed', when: 'js', control: 'speed' },
  { prop: 'seedlingJsSound', label: 'Sound', when: 'js' },
  { prop: 'seedlingJsVolume', label: 'Volume', when: 'js' },
  { prop: 'seedlingJsMusic', label: 'Music', when: 'js' },
  { prop: 'seedlingJsMusicVolume', label: 'Music volume', when: 'js' },
  // ⛓ USE THE SAVE (slice `js-save-toggle-clear`) — shown when the JS runtime is SELECTED (the setting), so it can be
  // set before the game loads; the "Clear this room's save" button sits on the row under it. ⛓ RE3 (i) (⚖ the maintainer
  // 2026-11-22 "Same setting and Clear"): the wasm runtime's save rides the same switch and button.
  // ⛓ SAVE HINT (slice `js-smalls-1`, ⚖ the maintainer 2026-11-26 "Leave it, note it in the UI"): neither switch rewinds a game
  // that already read its save, so each says when it acts. `hint` = a muted line in the row, after the label.
  { prop: 'seedlingJsSave', label: 'Use the save', when: 'jsOrWasmSelected', hint: SAVE_SWITCH_HINT },
  // ⛓ USE THE SAVE (slice `ruffle-save-toggle-clear`) — the Flash (Ruffle) save, its own setting; shown when the Flash
  // runtime is SELECTED on Seedling, with "Clear the Flash save" on the row under it.
  { prop: 'seedlingRuffleSave', label: 'Use the save', when: 'flashSelected', hint: SAVE_SWITCH_HINT },
  { prop: 'seedlingSolverWalk', label: 'Bot uses the solver', when: 'seedling' },
  { prop: 'touchControls', label: 'Touch controls', when: 'touch' },
  { prop: 'seedlingSolveProgressIntervalMs', label: 'Progress refresh (ms)', when: 'seedling' },
]);
const SETTING_KEY_PREFIX = 'moduleSettings.flashPanel.';
const CONTROL_CSS = 'background:#333;color:#e0e0e0;border:1px solid #555;padding:2px 4px;border-radius:3px;max-width:100%;';
/** ⛓ CUSTOM SPEED — how often the Game speed row's ACHIEVED readout re-reads the page's clock (ms). */
const SPEED_READOUT_MS = 1000;
/** ⛓ TOUCH CONTROLS — the side room (px) each of the d-pad and the buttons needs to sit BESIDE the game, not under it. */
const TOUCH_BESIDE_MIN_PX = 150;
/** ⛓ TOUCH CONTROLS — the strip's height under the game before it is first laid out (the d-pad + its padding). */
const TOUCH_STRIP_PX = 150;
const BUTTON_CSS = 'background:#e94560;color:#fff;border:none;padding:4px 10px;border-radius:3px;cursor:pointer;';

let instanceCounter = 0;
let rufflePromise = null;

/**
 * Detect whether a Flash Player (native plugin or Clean Flash
 * browser extension) is available. The Clean Flash Chrome extension
 * exposes itself via navigator.plugins['Shockwave Flash'], so this
 * check also returns true when the extension is active.
 *
 * See SWFRecomp-CC/SWFRecompDocs/guides/flash-browser-setup.md for
 * the supported browser setups.
 */
function hasFlashPlayer() {
  return !!(
    typeof navigator !== 'undefined' &&
    navigator.plugins &&
    navigator.plugins['Shockwave Flash']
  );
}

/**
 * Lazy-load Ruffle as a last-resort fallback when no Flash Player
 * is detected. Skipped entirely when Clean Flash (or any other
 * native plugin) is present — Ruffle's polyfill would otherwise
 * fight the extension over <object> tag handling and has been
 * observed to mangle SWF URLs when both are active at once.
 */
function ensureRuffleLoaded() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (hasFlashPlayer()) return Promise.resolve();
  // ⛓ `newest` is the loaded Ruffle. A bare `window.RufflePlayer = { config }` is Ruffle's documented way to
  // configure it BEFORE its script loads (the script keeps that config) — not a loaded Ruffle to skip the load for.
  if (window.RufflePlayer?.newest) return Promise.resolve();
  if (rufflePromise) return rufflePromise;

  rufflePromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = RUFFLE_CDN;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load Ruffle from ${RUFFLE_CDN}`));
    document.head.appendChild(s);
  });
  return rufflePromise;
}

/** ⛓ B5 — ONE library connection and ONE holder per page, made on first use. */
let levelSetLibraryFront = null;
let levelSetHolder = null;
const libraryFront = () => (levelSetLibraryFront ??= createLibraryFront());
const openLevelSetLibrary = () => libraryFront().open();
const holderOfLevelSets = () => (levelSetHolder ??= createLevelSetHolder({ cache: levelSetCache, front: libraryFront() }));

/**
 * ⛓ B7 — the two modules "Play it" needs, fetched RAW at the first Edit ▸ close (on either boot; a page that never
 * closes a room fetches nothing new): the pure chooser + sentences, and the lab's ONE stamp (`stampedSetOf`).
 * ⛔ `document.baseURI`, not `import.meta.url` (in the bundled build this module IS `dist/bundle.js`).
 */
const rawModule = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
const playItModules = async () => {
  const [closeVersion, setAdapter] = await Promise.all([
    rawModule('./modules/procgenCore/labCloseVersion.js'),
    rawModule('./modules/seedlingDemo/seedlingSetAdapter.js'),
  ]);
  return { closeVersion, stampedSetOf: setAdapter.stampedSetOf };
};

/** The browser never asks again for a module whose download failed, so the load after a failure asks under a new address, and keeps the one that worked. */
let wiringRetry = 0;

export class FlashPanelUI {
  constructor(container, componentState) {
    this.container = container;
    this.componentState = componentState || {};
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });

    this.instanceId = ++instanceCounter;
    this.flashObjectId = `FlashPanelSWF_${this.instanceId}`;
    // Pick per-game paths from componentState or rules.json's
    // flash_panel section. The actual lookup happens in
    // _initializeAdapter because stateManager.getStaticData may not
    // be populated yet when the component is constructed.
    this.configPath = this.componentState.configPath || null;
    this.swfPath = this.componentState.swfPath || null;
    this.wasmPath = this.componentState.wasmPath || null;
    /** 'wasm' | 'js' — which page the iframe transport mounted (Seedling JS J1). */
    this.transport = 'wasm';

    this.rootElement = null;
    this.swfContainer = null;
    this.statusElement = null;
    this.logElement = null;

    this.gameConfig = null;
    this.adapter = null;
    this.unsubscribeHandles = [];
    this.isInitialized = false;
    /** ⛓ The init EPOCH — bumped by every teardown; see `_initStale`. */
    this._initEpoch = 0;

    /**
     * ⛓ T2b F3 — the keys the GAME is holding, released into it when its
     * focus goes (a door fired and the maze tab came forward) or the substrate
     * parks. See `gameInput.js`; installed once the wasm page is up.
     */
    this._heldKeys = createHeldKeyRelease({
      getFrame: () => document.getElementById(this.flashObjectId),
      onRelease: (codes, why) => {
        // ⛓ TOUCH CONTROLS — the game has these keyups now: the on-screen controls must not send them again.
        this._touch?.bridge.forget(codes);
        this._panelLog(`[game input] released ${codes.join(', ')} into the game — ${why}`);
      },
    });
    /** ⛓ TOUCH CONTROLS — the mounted controls (`touchControls.js`), the config they were built for, the transport. */
    this._touch = null;
    this._touchFor = null;
    this._touchTransport = null;

    this._createBaseUI();
    this._refreshSolveProgressInterval();
    this._syncSettingsControls();

    // Make this instance available to the dispatcher receivers
    // registered at module scope (index.js). Only one flash panel
    // is expected to be visible at a time, so last-writer-wins
    // here is fine.
    setActivePanelInstance(this);

    this.container.on('destroy', () => this.destroy());
    // ⛓ T2b U2a — the tab coming forward gives the game the keyboard, through
    // `onShow`. ⛓ T4: the layout's factory wires it (`wirePanelLifecycle`);
    // this panel wired its own until the factory did, and keeping both would
    // run onShow twice per tab switch.

    // Wait for rules to actually finish loading before picking the
    // config. `stateManager:rulesLoaded` fires after the worker
    // confirms rules + snapshot are ready, which is when
    // `staticData.flash_panel` becomes authoritative. The
    // subscription is PERMANENT: rulesLoaded fires again on every
    // preset switch (and staticDataCache is replaced before it
    // publishes), so the panel can re-initialize when the newly
    // loaded rules wire a different flash game — e.g. the app boots
    // on the fallback preset and the user then loads a flash-game
    // preset through the UI.
    this._rulesLoadedHandler = () => { this._onRulesLoaded(); };
    this.eventBus.subscribe('stateManager:rulesLoaded', this._rulesLoadedHandler);

    /**
     * ⛓ Seedling JS J1 — a RUNTIME change re-initializes the embed (the
     * `bounceDemo.renderer` precedent: one panel, the page swapped). Without
     * it the choice waited for the next preset with DIFFERENT wiring, so
     * switching wasm ↔ js on the loaded preset did nothing at all.
     */
    this._settingsChangedHandler = async (data) => {
      // ⛓ PANEL LAYOUT — the Settings section's controls follow the setting, whoever wrote it.
      if (data?.key === '*' || data?.key?.startsWith?.(SETTING_KEY_PREFIX)) this._syncSettingsControls();
      // ⛓ USE THE SAVE — the switch applies at once (on: written from now on; off: nothing more is written)
      if (data?.key === '*' || data?.key === JS_SAVE_SETTING_KEY) this._onJsSaveSettingChanged();
      // ⛓ seedling-checkpoints-panel (S3) — Record checkpoints: read at each arrival, cached here
      if (data?.key === '*' || data?.key === CHECKPOINTS_SETTING_KEY) void this._readCheckpointsSetting().then(() => this._renderCheckpoints());
      // ⛓ seedling-checkpoints-limits — a limit changed: the loaded room's runs and the rooms are trimmed at once
      // (a raised limit deletes nothing)
      if (data?.key === '*' || data?.key === CHECKPOINTS_RUNS_KEPT_KEY || data?.key === CHECKPOINTS_ROOMS_KEPT_KEY) {
        void this._readCheckpointsSetting().then(() => this._ckptRecorder?.applyLimits());
      }
      // ⛓ USE THE SAVE (Flash) — acts at the game's next load; a running game is told so
      if (data?.key === RUFFLE_SAVE_SETTING_KEY) this._onRuffleSaveSettingChanged(data.value);
      if (data?.key === SOLVER_WALK_SETTING_KEY || data?.key === '*') {
        this._refreshSolverWalk(data.key === '*' ? undefined : data.value);
      }
      if (data?.key === WASM_SOLVER_BUDGET_SETTING_KEY || data?.key === '*') {
        this._refreshWasmSolverBudget(data.key === '*' ? undefined : data.value);
      }
      if (data?.key === SOLVE_PROGRESS_INTERVAL_SETTING_KEY || data?.key === '*') {
        this._refreshSolveProgressInterval(data.key === '*' ? undefined : data.value);
      }
      if (data?.key === SOLVER_UPGRADE_WINDOW_SETTING_KEY || data?.key === '*') {
        this._refreshSolverUpgradeWindow(data.key === '*' ? undefined : data.value);
      }
      if (SOLVER_LIMIT_SETTING_KEYS.has(data?.key) || data?.key === '*') this._refreshSolverLimits();
      if (KILLLOCK_SETTING_KEY_SET.has(data?.key) || data?.key === '*') {
        // ⛓ KILLLOCK HOOK — the panel's own instance follows at once; a JS page mounted under another set is
        // re-mounted (its session cannot be replayed under a different set). ⛔ Only a real CHANGE re-mounts.
        const set = await this._refreshKillLockBodies();
        if (set && this.isInitialized && this.transport === 'js' && this._jsPageKillLock !== undefined
          && formatKillLockBodies(set) !== this._jsPageKillLock) {
          this._panelLog(`kill-lock switches changed (${this._jsPageKillLock} → ${formatKillLockBodies(set)}) — `
            + 're-mounting the JS runtime page');
          this._teardownForReinit();
          this._initializeAdapter();
          return;
        }
      }
      if (CONTACT_SETTING_KEY_SET.has(data?.key) || data?.key === '*') {
        // ⛓ CONTACT HOOK — the KILLLOCK arm above, for the model's contact switches.
        const set = await this._refreshContactFidelity();
        if (set && this.isInitialized && this.transport === 'js' && this._jsPageContact !== undefined
          && formatContactFidelity(set) !== this._jsPageContact) {
          this._panelLog(`contact switches changed (${this._jsPageContact} → ${formatContactFidelity(set)}) — `
            + 're-mounting the JS runtime page');
          this._teardownForReinit();
          this._initializeAdapter();
          return;
        }
      }
      if (data?.key === AXE_DODGE_SETTING_KEY || data?.key === '*') {
        // ⛓ AXE_DODGE HOOK — the CONTACT arm above, for `AXE_DODGE_ASK_PER_PREVIEW`. The wasm engine reads the
        // cached value at each solve (the surface); a JS page mounted under another value is re-mounted.
        const value = await this._refreshAxeDodgeAsk(data.key === '*' ? undefined : data.value);
        if (value !== undefined && this.isInitialized && this.transport === 'js' && this._jsPageAxeDodge !== undefined
          && value !== this._jsPageAxeDodge) {
          this._panelLog(`axe-dodge switch changed (${this._jsPageAxeDodge} → ${value}) — re-mounting the JS runtime page`);
          this._teardownForReinit();
          this._initializeAdapter();
          return;
        }
      }
      if (data?.key === DASH_ONLY_WINDOW_SETTING_KEY || data?.key === '*') {
        // ⛓ DASH-ONLY WINDOW — the AXE_DODGE arm above, for the solver's `DASH_ONLY_WINDOW`.
        const value = await this._refreshDashOnlyWindow(data.key === '*' ? undefined : data.value);
        if (value !== undefined && this.isInitialized && this.transport === 'js' && this._jsPageDashOnly !== undefined
          && value !== this._jsPageDashOnly) {
          this._panelLog(`dash-only-window switch changed (${this._jsPageDashOnly} → ${value}) — re-mounting the JS runtime page`);
          this._teardownForReinit();
          this._initializeAdapter();
          return;
        }
      }
      const dashShapeKey = Object.entries(DASH_SHAPE_SETTING_KEYS).find(([, key]) => key === data?.key)?.[0];
      if (dashShapeKey || data?.key === '*') {
        // ⛓ DASH-SHAPE STAMP — the DASH-ONLY WINDOW arm above, for solverBot's three dash switches (one re-mount check:
        // the page carries them as one `dashShape` spec).
        const value = await this._refreshDashShape(dashShapeKey ? { [dashShapeKey]: data.value } : undefined);
        if (value !== undefined && this.isInitialized && this.transport === 'js' && this._jsPageDashShape !== undefined
          && dashShapeSpec(value) !== dashShapeSpec(this._jsPageDashShape)) {
          this._panelLog(`dash-shape switches changed (${dashShapeSpec(this._jsPageDashShape) || 'default'} → `
            + `${dashShapeSpec(value) || 'default'}) — re-mounting the JS runtime page`);
          this._teardownForReinit();
          this._initializeAdapter();
          return;
        }
      }
      if (data?.key === GRAPHICS_SETTING_KEY || data?.key === CAMERA_SETTING_KEY || data?.key === LIGHTS_SETTING_KEY
        || data?.key === EFFECTS_SETTING_KEY || data?.key === '*') {
        // ⛓ GRAPHICS G1 — cosmetic: applied to a mounted JS page LIVE, never a re-mount (⛓ G5: the lights too; G6: the effects).
        await this._refreshJsGraphics(data.key === GRAPHICS_SETTING_KEY ? data.value : undefined,
          data.key === CAMERA_SETTING_KEY ? data.value : undefined, data.key === LIGHTS_SETTING_KEY ? data.value : undefined,
          data.key === EFFECTS_SETTING_KEY ? data.value : undefined);
        this._applyJsGraphics();
      }
      if (data?.key === SPEED_SETTING_KEY || data?.key === '*') {
        // ⛓ GAME SPEED — presentation only: applied to a mounted JS page LIVE, never a re-mount.
        await this._refreshJsSpeed(data.key === SPEED_SETTING_KEY ? data.value : undefined);
        this._applyJsSpeed();
      }
      if (data?.key === SOUND_SETTING_KEY || data?.key === VOLUME_SETTING_KEY || data?.key === MUSIC_SETTING_KEY
        || data?.key === MUSIC_VOLUME_SETTING_KEY || data?.key === '*') {
        // ⛓ SOUND EFFECTS (⛓ MUSIC too) — presentation only: applied to a mounted JS page LIVE, never a re-mount.
        await this._refreshJsSound(data.key === SOUND_SETTING_KEY ? data.value : undefined,
          data.key === VOLUME_SETTING_KEY ? data.value : undefined,
          data.key === MUSIC_SETTING_KEY ? data.value : undefined,
          data.key === MUSIC_VOLUME_SETTING_KEY ? data.value : undefined);
        this._applyJsSound();
      }
      if (data?.key === TOUCH_SETTING_KEY || data?.key === '*') {
        // ⛓ TOUCH CONTROLS — shown / hidden at once, never a re-mount.
        await this._refreshTouchControls(data.key === TOUCH_SETTING_KEY ? data.value : undefined);
      }
      if (data?.key !== RUNTIME_SETTING_KEY && data?.key !== '*') return;
      if (!this.isInitialized) return;
      if (this.componentState.configPath || this.componentState.swfPath
        || this.componentState.wasmPath) return;
      // ⛔ Only a real CHANGE of the value tears the game down — a '*'
      // broadcast (any settings load) must not restart a running game.
      let next = data.value;
      if (data.key === '*') {
        try { next = await settingsManager.getSetting(RUNTIME_SETTING_KEY, 'auto'); } catch { return; }
      }
      // `undefined`: an init is still reading the setting — it will see this value.
      if (this._initRuntime === undefined || next === this._initRuntime) return;
      this._panelLog(`runtime setting changed (${this._initRuntime} → ${next}) — reinitializing`);
      this._teardownForReinit();
      this._initializeAdapter();
    };
    this.eventBus.subscribe('settings:changed', this._settingsChangedHandler);

    /**
     * ⛓ **"found X for Player Y"** (EDITOR INTEGRATION M1). When a room holds
     * Archipelago's placement instead of Seedling's own item, the game reports
     * only an address — the host's placement table is what knows the item and
     * the receiving player, and it answers the instant the check fires rather
     * than after the server's `PrintJSON` round trip. The glue publishes; the
     * panel is the surface the person playing is actually looking at.
     *
     * ⛔ ITS OWN LIFETIME, PER MOUNT. A remounted panel that left this
     * subscribed would keep the dead mount's handler alive and write into a
     * detached log element.
     */
    /**
     * ⛓ P1-d — the transcript AND the state. `_panelLog` keeps the line; the
     * readout is the count and the last few, which is the question a person
     * playing actually asks. ⛔ IT SHARES THIS HANDLER'S LIFETIME EXACTLY —
     * built here, dropped in `destroy()` with the subscription — because a
     * remounted panel that kept either would write into a detached element.
     */
    this._apFoundReadout = createApFoundReadout();
    this._apItemFoundHandler = (payload) => {
      if (typeof payload?.message === 'string') this._panelLog(payload.message, 'location');
      if (this._apFoundReadout.record(payload)) this._renderApFound();
    };
    this.eventBus.subscribe(AP_ITEM_FOUND_EVENT, this._apItemFoundHandler);

    // ⛓ AUTO-SHOW — stage a solve the progress view can be watched on (`seedlingSolveDemo.js`).
    this._solveDemoHandler = (payload) => { this.stageSolveDemo(payload?.demo); };
    this.eventBus.subscribe(SOLVE_DEMO_EVENT, this._solveDemoHandler);

    // ⛓ seedling-checkpoints-idb — the Storage panel deleted the checkpoint database: the table forgets its runs.
    this._dbClearedHandler = (payload) => {
      if (payload?.dbName !== CHECKPOINTS_DB_NAME || !this._ckptRecorder) return;
      this._ckptRecorder.forget();
      this._renderCheckpoints('The Storage panel cleared the checkpoint database');
    };
    this.eventBus.subscribe(DATABASE_CLEARED_EVENT, this._dbClearedHandler);
    this._loopModeHandler = () => { this._updateCover(); this._showTeleportOff(); this._renderCheckpoints(); };
    this.eventBus.subscribe('gameState:loopModeChanged', this._loopModeHandler);

    // ⛓ sdc-waiting-screen-3 — while this slot's rules are pending the game is covered (`_applyRulesPending`).
    this._subscribeToRulesPending();

    // Fast path: if rules were already loaded before this panel
    // was constructed (e.g. created by a layout change after
    // startup), skip the event wait and initialize immediately.
    // game_name is populated in staticDataCache alongside
    // flash_panel, so it's a reliable "rules ready" signal.
    if (stateManager.getStaticData?.()?.game_name) {
      this._onRulesLoaded();
    }
  }

  getRootElement() {
    return this.rootElement;
  }

  /**
   * ⛓ sdc-waiting-screen-3 — while this slot's rules are pending (`getSlotRulesPending`), the game box
   * (`.flash-panel-swf`, which holds every runtime's embed: visibility inherits, so a re-initialized embed is covered
   * too) is covered — `visibility`, so it keeps its box and keeps running; nothing is posted into it — under the
   * rules-pending notice; cleared, it shows again. The notice goes IN THE FLOW at the top of the stage, not over it:
   * the stage clips (`overflow: hidden`), takes the game's scaled height (none at all before a game is wired, which
   * would clip an overlay to nothing), and its `position` belongs to the touch controls' placement.
   */
  _subscribeToRulesPending() {
    this._rulesPendingHandler = () => { this._applyRulesPending(); };
    for (const ev of RULES_PENDING_EVENTS) this.eventBus.subscribe(ev, this._rulesPendingHandler);
    this._applyRulesPending();
  }

  _applyRulesPending() {
    const stage = this.stageElement;
    if (!stage) return;
    if (getSlotRulesPending()) {
      // ⛓ sdc-frame-cover-input — and the game takes no keys: focus leaves it, and the box's frames (and, for a
      // runtime in this document, the box itself) swallow keys while pending. A frame embedded later is guarded by
      // the re-apply in `_embedWasmIframe` / `_embedSwf`. At the clear the canvas gets focus back (focusGame).
      showRulesPendingNotice(stage, {
        cover: [this.swfContainer], block: [this.swfContainer], refocus: () => this.focusGame('rules loaded'),
      });
    } else {
      clearRulesPendingNotice(stage);
    }
  }

  /**
   * ⛓ THE COVER (⚖ the maintainer 2026-12-27: no play while the player isn't in one of the game's regions), and the one place
   * here that knows covered or not (`_covered`); the registry's `standStill` calls it. Only in a world made of game regions, and only once the game is up
   * (`_setGameUp`): before that its page may still wait for its Start button, which is inside the game.
   */
  _updateCover() {
    if (!this.swfContainer) return;
    const ask = (name) => centralRegistry.getPublicFunction?.('procgenPlayer', name)?.() ?? null;
    const active = ask('getActiveSubstrate');
    const pinned = !!(this.componentState?.configPath || this.componentState?.swfPath || this.componentState?.wasmPath);
    const covered = this._gameUp === true && !pinned && !!ask('getWarehouse')
      && !getSeedlingRegionGlue()?.substrateIds.has(active?.substrate);
    const was = this._covered === true;
    this._covered = covered;
    if (!covered && !was) return;
    const open = (panelId) => this.eventBus.publish('ui:activatePanel', { panelId });
    this._cover ??= new SubstrateInactiveOverlay({
      onActivateSubstrate: () => open(ask('getActiveSubstrate')?.componentType), onActivateLoops: () => open('loopsPanel'),
    });
    // The game box is emptied with its game: the cover goes in again with the next one.
    if (covered && this._cover.root.parentNode !== this.swfContainer) this.swfContainer.appendChild(this._cover.root);
    this._cover.update({ state: active ? 'wrong-substrate' : 'no-active-substrate', activeSubstrate: active,
      loopModeActive: centralRegistry.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true });
    this._cover.setVisible(covered);
    setGameCovered(this._cover.root, document.getElementById(this.flashObjectId), covered, () => { if (this._gameUp) this.focusGame('the cover went'); });
    // a focus still being tried stops here; `focusGame` keeps its reason for when the cover goes
    if (covered && this._focusTimer) this.focusGame(this._lastFocus.reason);
    if (!covered && this._focusWhenUncovered) this.focusGame(this._focusWhenUncovered);
    if (covered === was) return;
    this._standStill(covered);
    this._showTeleportOff();
    this._renderCheckpoints();
  }

  /**
   * The game stands still exactly while it is covered. A Bot's walk ends first (`stop()` lets go of its own hold and its timers
   * in the same turn), so the hold set here is the only one, and only that one is let go: the game's `botHold("off")` would
   * end the hold of an arrival too. The arrival of the way back is queued by then and lands first (`standStill` there).
   */
  _standStill(on) {
    if (on) getSeedlingRegionGlue()?.stopBotWalks?.();
    let win = null;
    try { win = this.adapter?._getWin?.() ?? null; } catch { win = null; }
    win?.__seedlingJsClock?.standStill?.(on);
    try {
      // Ruffle's own pause; the real Flash Player has none
      const flash = document.getElementById(this.flashObjectId)?.ruffle?.();
      if (on && flash?.suspended === false) { this._suspended = flash; flash.suspend(); }
      else if (!on && this._suspended) { this._suspended.resume(); this._suspended = null; }
      if (this.transport !== 'wasm') return;
      if (on || this._holds) this._holds = this.adapter?.standStill?.(on) ?? false;
      // a held game's mixer says its last buffer again and again; sound that was not on stays off
      if (on && win?._swfAudioCtx?.state === 'running') { this._quiet = win._swfAudioCtx; this._quiet.suspend(); }
      else if (!on && this._quiet) { if (this._quiet.state === 'suspended') this._quiet.resume(); this._quiet = null; }
    } catch (err) {
      this._panelLog(`the game could not be told to stand still: ${err.message}`, 'warn');
    }
  }

  /** The game runs and its rooms are in, or were refused (`up`), or it is gone. */
  _setGameUp(up) {
    this._gameUp = up;
    if (!up) this._focusWhenUncovered = null; // that game is gone: nothing to give the keys to
    this._updateCover();
  }

  /**
   * Runs on every stateManager:rulesLoaded (and once at construction
   * when rules were already loaded). The first call initializes;
   * later calls handle preset switches: when the loaded rules'
   * flash_panel wiring differs from the one this panel initialized
   * against, tear the embed down and re-initialize. Panels pinned via
   * componentState paths ignore preset switches.
   */
  _onRulesLoaded() {
    // ⛓ SAVE SCOPE SETTLED — the loaded rules can name a wasm build: render now, so the save buttons' scope (and the
    // `data-save-scope` flag) answer for THESE rules at once and the build manifest's read starts early
    this._renderGameScope?.();
    const fp = stateManager.getStaticData?.()?.flash_panel ?? null;
    const key = JSON.stringify(fp);
    if (!this.isInitialized) {
      this._lastFlashPanelKey = key;
      this._initializeAdapter();
      return;
    }
    const pinned = !!(this.componentState.configPath || this.componentState.swfPath
        || this.componentState.wasmPath);
    if (!pinned && key === this._lastFlashPanelKey && this._mountedRoomsDiffer()) {
      // ⛓ SAME WIRING, OTHER ROOMS — the wiring change's own path: the game restarts on the loaded rules' rooms.
      this._panelLog('rules changed (same game wiring, different rooms) — re-mounting so the game plays the loaded rules\' rooms');
      this._teardownForReinit();
      this._initializeAdapter();
      return;
    }
    if (!pinned && key === this._lastFlashPanelKey && (this._customSetShown || this._noGameConfigured || this._loadErrorShown)) {
      // ⛓ SLICE G — the panel holds NO game (a custom set's refusal, "no game configured", a failed load's error): the same wiring
      // can still be a different answer (a custom set loaded, or left), so the init asks again. Nothing runs.
      this._teardownForReinit();
      this._initializeAdapter();
      return;
    }
    if (pinned || key === this._lastFlashPanelKey) {
      // ⛓ SAME WIRING, NEW RULES — no re-mount, but the region data the attach built is the OLD rules'.
      this._reloadRulesDerived();
      // ⛓ RE1 — and the state manager was rebuilt under a game that kept its flags: the glue re-derives its
      // game-state events (`SeedlingRegionGlue.rederiveEvents`).
      this.eventBus?.publish?.(RULES_RELOADED_IN_PLACE_EVENT, { pinned });
      return;
    }
    this._lastFlashPanelKey = key;
    this._panelLog('rules changed — reinitializing');
    this._teardownForReinit();
    this._initializeAdapter();
  }

  /**
   * ⛓⛓ WOULD THE AP LOAD MOUNT SOMETHING ELSE NOW? (⚖ the maintainer, 2026-11-02 — a same-wiring Seedling preset switch while
   * the game runs loads the NEW preset's rooms; a visible restart accepted.) `_apLoadKey` is the `seedlingMountKey`
   * of the rules `_startSeedlingRandomizer` read for THIS adapter; this compares it with the loaded rules'.
   *   · no key yet (no adapter, or the bridge is not ready) — the load has not read the rules: it will read these;
   *   · `_rulesIgnored` — the load refused on the wiring alone (transport / capability): no rules change can matter
   *     (but under an error that stays up any rules load starts afresh: `_loadErrorShown`);
   *   · equal — the same rooms (a reload of the same document, a fresh object): nothing.
   * ⚖ the maintainer, 2026-11-03 — an EDITOR's republish (the procgen pipeline's "Load into frontend", the APWorld editor's
   * Apply, a JSON editor's Apply) is NOT exempt: when it changes the running game's rooms the game restarts on the
   * edited rooms, the same visible restart as a preset switch (on wasm it asks for ▶ Start again). Once per click:
   * no editor auto-save publishes a rules load.
   */
  _mountedRoomsDiffer() {
    const mounted = this._apLoadKey;
    if (!this.adapter || mounted === undefined || this._apLoadRulesIgnored) return false;
    const now = this._mountKeyNow();
    return now !== mounted;
  }

  /** The `seedlingMountKey` of the rules loaded NOW — what `_startSeedlingRandomizer` would read. */
  _mountKeyNow() {
    const staticData = stateManager.getStaticData?.() ?? null;
    return seedlingMountKey({ rules: rulesOfRawPayload(getLastRawJsonData?.()), playerId: staticData?.playerId,
      locations: staticData?.locations });
  }

  /**
   * ⛓ Seedling JS J2 — what `seedlingPlaybackController` asks of the panel,
   * re-read on every call: the transport this panel RUNS (not the setting
   * alone — a non-Seedling game keeps 'auto'), the setting it was built under,
   * the generated arm's assembly report (the name → cell map; null until the
   * AP placement load finishes) and, on the JS runtime, the page's core
   * (`window.__seedlingJsRuntime` — same-origin, as `WasmBridgeAdapter` reads
   * `__swfBridge`).
   * ⛓ J3 — and `atlas`: the atlas arm's name → cell map
   * (`{entries, refused, regions}`; null until that load binds).
   */
  seedlingPlaybackSurface() {
    if (!this.adapter) return null;
    let jsRuntime = null;
    if (this.transport === 'js') {
      try { jsRuntime = this.adapter._getWin?.()?.__seedlingJsRuntime ?? null; } catch { jsRuntime = null; }
    }
    return {
      transport: this._initRuntime === undefined ? null : this.transport,
      setting: this._initRuntime ?? null,
      // ⛓ S1 — the controller hands it to the page with every walkTo.
      solverWalk: this._solverWalk !== false, // ⛓ S2 — the default (on) until the setting is read
      report: this._seedlingGenReport ?? null,
      atlas: this._seedlingAtlas ?? null,
      // ⛓ VANILLA MAP — why the AP placement load bound NO map (e.g. a load refused by its eligibility),
      // or null while it runs / once it bound one.
      apRefusal: this._apLoadRefusal ?? null,
      jsRuntime,
      // ⛓ THE DELIVERED ROOMS FIRST — the level-set delivery the AP load armed (`{set, state, result}`), or null.
      levelSetDelivery: this._seedlingDelivery ?? null,
      // ⛓ W2 — the wasm playback engine's handles: the game's callback surface
      // and window (re-read per call — a preset switch replaces the iframe),
      // the panel's own teleport recipe, and the map document the preset names.
      // ⛓ WG — and the generated arm's assembled set (null on any other arm, or until the AP load).
      wasm: this.transport === 'wasm' ? {
        levelSet: this._seedlingGenSet ?? null,
        // ⛓ VANILLA MAP — the delivered REAL-room set (null = the map document is what the game plays).
        deliveredSet: this._seedlingRealSet ?? null,
        getGame: () => this.adapter?._getFlash?.() ?? null,
        getWin: () => this.adapter?._getWin?.() ?? null,
        // ⛓ seedling-p4h-beside — the running build's manifest `capabilities` (read at the AP load; [] until then).
        capabilities: this._wasmBuildCapabilities ?? [],
        // ⛓ seedling-p4h-capability-plumbing — the SAME row's capabilities as the MODEL reads them: null until the AP load
        // and for a build the manifest does not list (null = the default build's answer, p4g — `modelBuild.js`), never `[]`.
        modelCapabilities: this._wasmModelCapabilities ?? null,
        teleport: (p) => this.adapter?.teleport?.(p) ?? false,
        mapPath: this._atlasMapPath ?? null,
        // ⛓ O3 — the solve budget knob, work units (null until the setting is read: the engine's own default then).
        // ⛓ SOLVER LIMIT OFF — "No work limit" ticked = the engine value 0 (no limit); else the numeric knob.
        solverBudgetWork: wasmBudgetKnobOf(this._solverNoWorkLimit, this._wasmSolverBudgetWork),
        // ⛓ AXE_DODGE HOOK — `on` / `off` / `default` (null until the setting is read: the model's own value then).
        axeDodgeAskPerPreview: this._axeDodgeAsk ?? null,
        // ⛓ DASH-ONLY WINDOW — `on` / `off` / `default` (null until the setting is read: the switch's own value then).
        dashOnlyWindow: this._dashOnlyWindow ?? null,
        // ⛓ DASH-SHAPE STAMP — `{legPrecheck, noSwingPrefix, keepPartial}`, each `on` / `off` / `default` (null until read).
        dashShape: this._dashShape ?? null,
        // ⛓ MID-ROOM REPLAN — the delivery gate (`FlashBridgeAdapter.itemGate`): the engine holds an item that
        // arrives while it drives, and lets it through where it can replan around it.
        delivery: {
          setItemGate: (gate) => this.adapter?.setItemGate?.(gate),
          writesOf: (counts) => this.adapter?._itemWritesFor?.(counts, { quiet: true }) ?? [],
          inventory: () => this.adapter?.liveInventory?.() ?? null,
          push: () => this.adapter?._pushTick?.(),
          // ⛓ DELIVERY TICK — the bot's own location check settled? (the state manager's checked set; null = unknown)
          checked: (name) => this.adapter?.isLocationChecked?.(name) ?? null,
        },
      } : null,
      // ⛓ SHOULD-STOP — the upgrade window (work units), both runtimes: undefined until the setting is read,
      // then a number (0 = the whole budget) or null (unset = the runtime's own default). The JS page gets it
      // with every goal.
      solverUpgradeWindowWork: this._solverUpgradeWindowWork,
      // ⛓ SOLVER LIMIT OFF — both runtimes, undefined until the settings are read: "No work limit" (a boolean) and
      // the backstop in ms (0 = off, null = the runtime's own: the setting at its default).
      solverNoWorkLimit: this._solverNoWorkLimit,
      solverBackstopMs: this._solverBackstopMs,
    };
  }

  /**
   * ⛓ SOLVER LIMIT OFF — read the no-work-limit and backstop settings (the schema is the default source), cache them
   * for the surface, show them in the Solver row and hand them to a live JS page at once (the controller also hands
   * them with every goal; the wasm engines read the surface at each solve's start).
   */
  async _refreshSolverLimits() {
    const read = async (prop) => {
      try { return await settingsManager.getSetting(`moduleSettings.flashPanel.${prop}`); } catch { return undefined; }
    };
    const noWorkLimit = await read(SOLVER_LIMIT_PROPS.noWorkLimit);
    const backstopSeconds = await read(SOLVER_LIMIT_PROPS.backstopSeconds);
    const backstopOff = await read(SOLVER_LIMIT_PROPS.backstopOff);
    this._solverNoWorkLimit = noWorkLimit === true;
    this._solverBackstopMs = backstopMsOf({ seconds: backstopSeconds, off: backstopOff === true });
    this._solverLimits?.sync({ noWorkLimit: this._solverNoWorkLimit, backstopSeconds, backstopOff: backstopOff === true });
    try {
      const page = this.seedlingPlaybackSurface?.()?.jsRuntime?.playback;
      if (page) {
        page.setSolverBudgetWork?.(this._solverNoWorkLimit ? 0 : null);
        page.setSolverBackstopMs?.(this._solverBackstopMs);
      }
    } catch { /* the page is not up yet — the next walkTo carries them */ }
  }

  /**
   * ⛓ SOLVER LIMIT OFF — the panel's Stop: stop every solve in flight through its solve service (the worker is
   * TERMINATED; the runtime fails the goal by name and the next solve gets a fresh worker). Returns how many.
   */
  stopSolve() {
    const n = stopSolves(this._solveServices());
    this._panelLog(n ? `[solver] stopped by the player (${n} solve${n === 1 ? '' : 's'} terminated)` : '[solver] Stop: no solve in flight');
    this._renderSolverStop();
    return n;
  }

  /** ⛓ SOLVER LIMIT OFF — Stop is enabled only while a solve is in flight. */
  _renderSolverStop() {
    let on = false;
    try { on = anySolving(this._solveServices()); } catch { on = false; }
    this._solverLimits?.setSolving(on);
  }

  /**
   * ⛓ S1 — cache `flashPanel.seedlingSolverWalk` (the surface is read
   * synchronously) and hand it to a live JS page at once. `value` undefined =
   * read it from the settings.
   */
  async _refreshSolverWalk(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(SOLVER_WALK_SETTING_KEY, true); } catch { return; }
    }
    this._solverWalk = next === true;
    try {
      this.seedlingPlaybackSurface?.()?.jsRuntime?.playback?.setSolverWalk?.(this._solverWalk);
    } catch { /* the page is not up yet — the next walkTo carries it */ }
  }

  /**
   * ⛓ SOLVE PROGRESS S1 — apply `flashPanel.seedlingSolveProgressIntervalMs` to the view, which asks its services
   * for that rate at each solve's start (a solve already running keeps its rate). The schema is the default source.
   */
  async _refreshSolveProgressInterval(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(SOLVE_PROGRESS_INTERVAL_SETTING_KEY); } catch { return; }
    }
    // an absent value (no schema yet) is the default; an option list's string is its number
    this._solveProgressView?.setIntervalMs(next === null || next === undefined ? undefined : Number(next));
  }

  /**
   * ⛓ AUTO-SHOW — stage a solve demo (`SOLVE_DEMOS`, `seedlingSolveDemo.js`) on the JS runtime page: teleport into
   * its room at the game's own return spawn and walk its goal (the solver mode decides who plans it). The result is
   * on the root element (`data-solve-demo` = staging | staged | refused, `data-solve-demo-why`) and in the log.
   * Needs a Seedling preset on runtime `js` whose page runs the vanilla map (seedling_atlas, or seedling_playthrough
   * for a demo that `needs` an item). ⛓ SLOWSOLVE: the walk gets the upgrade window setting first.
   */
  async stageSolveDemo(id) {
    const d = this.rootElement.dataset;
    const refuse = (why) => {
      d.solveDemo = 'refused';
      d.solveDemoWhy = why;
      this._panelLog(`[solve demo] ${id}: refused — ${why}`, 'error');
      return { ok: false, why };
    };
    d.solveDemo = 'staging';
    d.solveDemoWhy = '';
    if (!SOLVE_DEMOS[id]) return refuse(`no solve demo '${id}'`);
    // A preset load re-mounts the page: wait (bounded) for the atlas arm to bind and the page to run the vanilla map.
    const pageUp = () => {
      const surface = this.seedlingPlaybackSurface?.();
      const page = surface?.jsRuntime ?? null;
      return surface?.atlas && page?.run && page.vanilla ? page : null;
    };
    let rt = pageUp();
    for (const t0 = Date.now(); !rt && Date.now() - t0 < 30000; rt = pageUp()) {
      await new Promise((r) => { setTimeout(r, 250); });
    }
    if (!rt) return refuse('the JS runtime page is not running the vanilla map (runtime js, seedling_atlas)');
    let mapDoc;
    const path = this._atlasMapPath ?? 'modules/flashPanel/atlases/seedling-map.json';
    try {
      const res = await fetch(new URL(path, document.baseURI).href);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      mapDoc = await res.json();
    } catch (err) {
      return refuse(`the map ${path} did not load: ${err.message}`);
    }
    const stage = solveDemoStage(mapDoc, id, playedReturnSpawns(mapDoc, this._playedRealSet()));
    if (!stage.ok) return refuse(stage.why);
    // The view's feed re-resolves the page's solve service each second: resolve it NOW, so the solve below asks.
    this._solveProgressView?.feed.refresh();
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [stage.level, stage.spawn.x, stage.spawn.y] }]);
    const t0 = Date.now();
    while (rt.run?.level !== stage.level) {
      if (Date.now() - t0 > 10000) return refuse(`the page did not reach level ${stage.level}`);
      await new Promise((r) => { setTimeout(r, 100); });
    }
    // ⛓ SLOWSOLVE — a region glue may move the arrival (seedling_playthrough): let it settle, refuse if it moved.
    for (const t1 = Date.now(); Date.now() - t1 < 1000;) {
      const moved = rt.run?.level === stage.level ? solveDemoMoved(stage, rt.run) : null;
      if (moved || rt.run?.level !== stage.level) {
        return refuse(`the arrival was moved from (${stage.spawn.x}, ${stage.spawn.y}) to `
          + `${moved ? `(${moved.x}, ${moved.y})` : `level ${rt.run?.level}`} — the world's region glue places an arrival `
          + `by the region the player came from; reload the world and stage again`);
      }
      await new Promise((r) => { setTimeout(r, 100); });
    }
    // ⛓ SLOWSOLVE — an item the demo needs must be held AND slotted (the AP item path); the panel writes none.
    const missing = solveDemoMissing(id, rt);
    if (missing.length) return refuse(`the page does not hold ${missing.join(', ')} in a slot — grant it first (the Inventory panel)`);
    // ⛓ SLOWSOLVE — a demo walk honours the upgrade window setting, as the playback controller's walks do.
    pushDemoWindow(rt.playback, this._solverUpgradeWindowWork);
    const answer = rt.playback.walkTo(stage.goal);
    if (!answer?.ok) return refuse(`the page refused the goal: ${answer?.reason ?? JSON.stringify(answer)}`);
    rt.playback.play();
    d.solveDemo = 'staged';
    this._panelLog(`[solve demo] ${id}: ${SOLVE_DEMOS[id].title} — staged`);
    return { ok: true };
  }

  /** ⛓ SOLVE PROGRESS — the solve services the view listens to: the JS page's worker service, the wasm engines'. */
  /**
   * ⛓ UI HANDOVER (slice `seedling-solve-ahead-ui-handover`) — what the Solver section LISTENS to: `_solveServices()`
   * and each runtime's AHEAD service (the JS page's chain's, each wasm engine's; marked `isAhead`). Listening only:
   * Stop and "a solve in flight" still read `_solveServices()` alone.
   */
  _solveFeedServices() {
    const out = this._solveServices();
    try {
      const a = this.seedlingPlaybackSurface?.()?.jsRuntime?.solveAhead?.aheadService ?? null;
      if (a) out.push(a);
    } catch { /* the page is not up */ }
    try { out.push(...getSeedlingWasmAheadServices()); } catch { /* the module is not initialized */ }
    return out;
  }

  /** ⛓ UI HANDOVER — the level the bot is in now (the JS page's run, else the wasm game's), or null. */
  _roomLevel() {
    let s = null;
    try { s = this.seedlingPlaybackSurface?.() ?? null; } catch { return null; }
    try {
      if (s?.transport === 'js') { const l = s.jsRuntime?.run?.level; return Number.isInteger(l) ? l : null; }
      if (s?.transport === 'wasm') return getSeedlingWasmLiveLevel();
    } catch { /* gone */ }
    return null;
  }

  /**
   * ⛓ FOLLOW THE SOLVER (slice `seedling-solver-follow-ui`) — the running page's solve-ahead chain (`createSolveAhead`'s
   * api: the JS page's, else the wasm engine's that holds a route), or null (the Flash version, a page without workers).
   */
  _aheadChain() {
    try {
      const s = this.seedlingPlaybackSurface?.() ?? null;
      if (s?.transport === 'js') return s.jsRuntime?.solveAhead ?? null;
      if (s?.transport === 'wasm') {
        const chains = getSeedlingWasmAheadChains().map((c) => c.api);
        return chains.find((a) => a.goals.length > 0) ?? chains[0] ?? null;
      }
    } catch { /* the page is not up */ }
    return null;
  }

  /** ⛓ FOLLOW THE SOLVER — the facts the Solver section reads on every draw (`seedlingSolveHandover.js`; read only). */
  _solverFacts() {
    const a = this._aheadChain();
    const live = this._solveServices();
    return {
      chain: a ? { goals: a.goals, entries: a.entries, state: a.state, stopReason: a.stopReason } : null,
      liveBusy: anySolving(live),
      liveSolveId: live.find((s) => s.busy === true)?.currentSolveId ?? null,
      aheadBusy: a?.aheadService?.busy === true,
      aheadSolveId: a?.aheadService?.currentSolveId ?? null,
      roomLevel: this._roomLevel(),
    };
  }

  /** ⛓ FOLLOW THE SOLVER — the world of `level` for the map: the page's own when it is there, else built from its record. */
  _solverRoom(level) {
    const rt = this.seedlingPlaybackSurface?.()?.jsRuntime ?? null;
    const v = rt?.view?.() ?? null;
    if (v && v.level === level) return v.world ?? null;
    this._roomSketch ??= createRoomSketch({
      load: () => import(/* @vite-ignore */ new URL('modules/seedlingDemo/levelWorld.js', document.baseURI).href),
      onReady: () => this._solveWatchView?._invalidate(),
    });
    return this._roomSketch.get(rt?.roomRecord?.(level) ?? null);
  }

  /** ⛓ UI HANDOVER — a solve-ahead chain's event (`flashPanel/index.js` relays it): the Solver section's handover. */
  onSolveAheadEvent(e) {
    try { this._solveProgressView?.onAheadEvent(e); } catch { /* display only: never the walk's failure */ }
  }

  _solveServices() {
    const out = [];
    try {
      const svc = this.seedlingPlaybackSurface?.()?.jsRuntime?.playback?.solveService ?? null;
      if (svc) out.push(svc);
    } catch { /* the page is not up */ }
    try { out.push(...getSeedlingWasmSolveServices()); } catch { /* the module is not initialized */ }
    return out;
  }

  /** ⛓ O3 — cache `flashPanel.seedlingWasmSolverBudgetWork` (the engine reads it through the surface per solve). */
  async _refreshWasmSolverBudget(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(WASM_SOLVER_BUDGET_SETTING_KEY, null); } catch { return; }
    }
    const n = Number(next);
    this._wasmSolverBudgetWork = next !== null && next !== '' && Number.isFinite(n) && n > 0 ? n : null;
  }

  /** ⛓ SHOULD-STOP — cache `flashPanel.seedlingSolverUpgradeWindowWork` (0 = the whole budget; null = unset). */
  async _refreshSolverUpgradeWindow(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(SOLVER_UPGRADE_WINDOW_SETTING_KEY, null); } catch { return; }
    }
    const n = Number(next);
    this._solverUpgradeWindowWork = next !== null && next !== '' && Number.isFinite(n) && n >= 0 ? n : null;
  }

  /**
   * ⛓ KILLLOCK HOOK — read `flashPanel.seedlingKillLock<Key>` (schema default = `KILLLOCK_BODIES_DEFAULTS`),
   * apply the set to THIS module instance (the wasm engine's host-side solves; its worker gets the request's
   * stamp) and cache it for the JS page's URL. null = the settings could not be read (nothing changed).
   */
  async _refreshKillLockBodies() {
    const set = {};
    try {
      for (const [k, key] of Object.entries(KILLLOCK_SETTING_KEYS)) {
        set[k] = (await settingsManager.getSetting(key, KILLLOCK_BODIES_DEFAULTS[k])) === true;
      }
    } catch { return null; }
    this._killLockBodies = applyKillLockBodies(set);
    return this._killLockBodies;
  }

  /**
   * ⛓ CONTACT HOOK — read `flashPanel.seedlingContact<Key>` (schema default = `CONTACT_FIDELITY_DEFAULTS`), apply
   * the set to THIS module instance (the wasm engine's host-side solves; its worker gets the request's stamp) and
   * cache it for the JS page's URL. null = the settings could not be read (nothing changed).
   */
  async _refreshContactFidelity() {
    const set = {};
    try {
      for (const [k, key] of Object.entries(CONTACT_SETTING_KEYS)) {
        set[k] = (await settingsManager.getSetting(key, CONTACT_FIDELITY_DEFAULTS[k])) === true;
      }
    } catch { return null; }
    this._contactFidelity = applyContactFidelity(set);
    return this._contactFidelity;
  }

  /**
   * ⛓ AXE_DODGE HOOK — cache `flashPanel.seedlingAxeDodgeAskPerPreview` as `on` / `off` / `default`
   * (`seedlingAxeDodgeSettings.js`). The panel's closure holds no model, so nothing is applied here: the wasm engine
   * applies it to its own instance at each solve (`wasm.axeDodgeAskPerPreview` on the surface), the JS page reads it
   * on its URL. undefined = the setting could not be read (nothing changed).
   */
  async _refreshAxeDodgeAsk(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(AXE_DODGE_SETTING_KEY, 'default'); } catch { return undefined; }
    }
    this._axeDodgeAsk = axeDodgeOverride(next) ?? 'default';
    return this._axeDodgeAsk;
  }

  /**
   * ⛓ DASH-ONLY WINDOW — cache `flashPanel.seedlingDashOnlyWindow` as `on` / `off` / `default`
   * (`seedlingDashOnlyWindowSettings.js`), as `_refreshAxeDodgeAsk` does: the wasm engine applies it to its own
   * instance at each solve (`wasm.dashOnlyWindow`), the JS page reads it on its URL. undefined = not read.
   */
  /**
   * ⛓ DASH-SHAPE STAMP — cache the three `flashPanel.seedlingDash*` settings as `{key: 'on'|'off'|'default'}`
   * (`seedlingDashShapeSettings.js`), as `_refreshDashOnlyWindow` does. `changed` = the one key a settings event moved
   * (the others are kept); undefined = read all three. Returns undefined when they cannot be read.
   */
  async _refreshDashShape(changed) {
    const next = { ...(this._dashShape ?? {}) };
    if (changed === undefined || this._dashShape === undefined) {
      try {
        for (const [k, key] of Object.entries(DASH_SHAPE_SETTING_KEYS)) next[k] = await settingsManager.getSetting(key, 'default');
      } catch { return undefined; }
    }
    Object.assign(next, changed ?? {});
    this._dashShape = dashShapeSettingValues(next);
    return this._dashShape;
  }

  async _refreshDashOnlyWindow(value) {
    let next = value;
    if (next === undefined) {
      try { next = await settingsManager.getSetting(DASH_ONLY_WINDOW_SETTING_KEY, 'default'); } catch { return undefined; }
    }
    this._dashOnlyWindow = dashOnlyWindowOverride(next) ?? 'default';
    return this._dashOnlyWindow;
  }

  /**
   * ⛓ GRAPHICS G1 — cache `flashPanel.seedlingJsGraphics` / `seedlingJsCamera` (`seedlingGraphicsSettings.js`).
   * An argument is a value just heard on `settings:changed`; undefined = read it.
   */
  async _refreshJsGraphics(graphics, camera, lights, effects) {
    let g = graphics;
    let c = camera;
    let l = lights;
    let e = effects;
    try {
      if (g === undefined) g = await settingsManager.getSetting(GRAPHICS_SETTING_KEY, 'rects');
      if (c === undefined) c = await settingsManager.getSetting(CAMERA_SETTING_KEY, 'room');
      if (l === undefined) l = await settingsManager.getSetting(LIGHTS_SETTING_KEY, 'on');
      if (e === undefined) e = await settingsManager.getSetting(EFFECTS_SETTING_KEY, 'on');
    } catch { /* keep the cached values */ }
    if (g !== undefined) this._jsGraphics = graphicsStack(g);
    if (c !== undefined) this._jsCamera = cameraMode(c);
    if (l !== undefined) this._jsLights = lightsMode(l);
    if (e !== undefined) this._jsEffects = effectsMode(e);
  }

  /**
   * ⛓ GAME SPEED — cache `flashPanel.seedlingJsSpeed` (`seedlingGameSpeedSettings.js`); undefined = read it.
   * ⛓ CUSTOM SPEED — a stored value the page cannot take is REFUSED: the page plays 1× and the row shows why
   * (`_jsSpeedRefused`); a stored string (the old `1x` / `2x` / `4x`) is migrated: the number is written back.
   */
  async _refreshJsSpeed(value) {
    let v = value;
    try {
      if (v === undefined) v = await settingsManager.getSetting(SPEED_SETTING_KEY, 1);
    } catch { /* keep the cached value */ }
    if (v === undefined) return;
    // a speed set from anywhere (the Settings panel, a quick button) replaces a refused typed one
    if (value !== undefined && this._speedControl) this._speedControl.typedRefusal = null;
    const r = readGameSpeed(v);
    this._jsSpeed = r.ok ? r.speed : 1;
    this._jsSpeedRefused = r.ok ? null : `stored speed refused: ${r.reason} — playing 1×`;
    if (!r.ok) this._panelLog(`Game speed: ${this._jsSpeedRefused}`, 'warn');
    if (r.ok && r.legacy) {
      // written back to the layer it came from: a session override stays one (never made persistent)
      let session = false;
      try { session = settingsManager.hasOverride?.(SPEED_SETTING_KEY) === true; } catch { session = false; }
      this._panelLog(`Game speed: the stored ${JSON.stringify(v)} migrated to ${r.speed}${session ? ' (session)' : ''}`);
      settingsManager.updateSetting(SPEED_SETTING_KEY, r.speed, { persist: !session })
        .catch((err) => this._panelLog(`Game speed: the migration could not be written: ${err?.message ?? err}`, 'error'));
    }
    this._renderSpeedControl();
  }

  /** ⛓ SOUND EFFECTS — cache the sound switch, volume and start mode (`seedlingSoundSettings.js`); undefined = read it. */
  async _refreshJsSound(sound, volume, music, musicVolume) {
    let s = sound;
    let v = volume;
    let m = music;
    let mv = musicVolume;
    let st;
    try {
      if (s === undefined) s = await settingsManager.getSetting(SOUND_SETTING_KEY, 'on');
      if (v === undefined) v = await settingsManager.getSetting(VOLUME_SETTING_KEY, 100);
      if (m === undefined) m = await settingsManager.getSetting(MUSIC_SETTING_KEY, 'on');
      if (mv === undefined) mv = await settingsManager.getSetting(MUSIC_VOLUME_SETTING_KEY, 100);
      st = await settingsManager.getSetting(START_SETTING_KEY, 'tests-auto');
    } catch { /* keep the cached values */ }
    if (s !== undefined) this._jsSound = soundMode(s);
    if (v !== undefined) this._jsVolume = soundVolume(v);
    // ⛓ MUSIC — the music switch and volume (`seedlingSoundSettings.js`)
    if (m !== undefined) this._jsMusic = soundMode(m);
    if (mv !== undefined) this._jsMusicVolume = soundVolume(mv);
    if (st !== undefined) this._jsStart = startMode(st, globalThis.location?.search);
  }

  /** ⛓ SOUND EFFECTS — hand the cached sound switch and volume to a mounted JS page (a no-op on any other transport). */
  _applyJsSound() {
    if (this.transport !== 'js') return;
    let handle = null;
    try { handle = this.adapter?._getWin?.()?.__seedlingJsSound ?? null; } catch { handle = null; }
    if (!handle?.set) return;
    try {
      handle.set({ on: (this._jsSound ?? 'on') === 'on', volume: (this._jsVolume ?? 100) / 100,
        music: (this._jsMusic ?? 'on') === 'on', musicVolume: (this._jsMusicVolume ?? 100) / 100 });
    } catch (err) {
      this._panelLog(`JS page sound could not be applied: ${err.message}`);
    }
  }

  /** ⛓ GAME SPEED — the adapter's item push interval: `PUSH_INTERVAL_MS` / the speed on the JS runtime, else the default. */
  _jsPushIntervalMs() {
    return this.transport === 'js' ? PUSH_INTERVAL_MS / (this._jsSpeed ?? 1) : PUSH_INTERVAL_MS;
  }

  /** ⛓ GAME SPEED — hand the cached speed to a mounted JS page and its adapter (a no-op on any other transport). */
  _applyJsSpeed() {
    if (this.transport !== 'js') return;
    const speed = this._jsSpeed ?? 1;
    this.adapter?.setPushIntervalMs?.(this._jsPushIntervalMs());
    let handle = null;
    try { handle = this.adapter?._getWin?.()?.__seedlingJsClock ?? null; } catch { handle = null; }
    if (!handle?.set) return;
    try {
      handle.set(speed);
      this._panelLog(`JS page game speed: ${speed}× (${handle.ticksPerSecond} ticks a second)`);
    } catch (err) {
      this._panelLog(`JS page game speed could not be applied: ${err.message}`);
    }
  }

  /** ⛓ GRAPHICS G1 — hand the cached switches to a mounted JS page (a no-op on any other transport). */
  _applyJsGraphics() {
    if (this.transport !== 'js') return;
    let handle = null;
    try { handle = this.adapter?._getWin?.()?.__seedlingJsGraphics ?? null; } catch { handle = null; }
    if (!handle?.set) return;
    Promise.resolve(handle.set({ graphics: this._jsGraphics ?? null, camera: this._jsCamera ?? 'room', lights: this._jsLights ?? 'on',
      effects: this._jsEffects ?? 'on' }))
      .then((status) => this._panelLog(`JS page graphics: ${this._jsGraphics ?? 'rects'} (${status}), camera ${this._jsCamera ?? 'room'}, `
        + `lights ${this._jsLights ?? 'on'}, effects ${this._jsEffects ?? 'on'}`))
      .catch((err) => this._panelLog(`JS page graphics could not be applied: ${err.message}`));
  }

  /**
   * ⛔⛔ A TORN-DOWN INIT FLOW GOES QUIET (§5.91 finding (a)). A flow captures
   * the epoch it started under; once a teardown has bumped it — or, after the
   * flow built its adapter, once that adapter is no longer the panel's (the
   * §5.91 guard) — it touches nothing: no DOM, no glue, no status, no log.
   * Measured: a js → auto → wasm switch ran TWO flows into `_initializeWasm`,
   * and the first, still in its settings reads, had no adapter for the
   * identity guard to compare — it embedded an iframe and attached the region
   * glue to an adapter nobody detaches. Asked after EVERY await of an init.
   */
  _initStale(epoch, adapter) {
    return epoch !== this._initEpoch || (adapter !== undefined && this.adapter !== adapter);
  }

  _teardownForReinit() {
    this._initEpoch = (this._initEpoch ?? 0) + 1;
    this._unbindJsSave();
    this._unbindCheckpoints();
    this._disposeWasmSave();
    this._initRuntime = undefined;
    this._apLoadKey = undefined;
    this._apLoadRulesIgnored = false;
    this._seedlingGenReport = null;
    this._seedlingGenSet = null;
    this._seedlingAtlas = null;
    this._seedlingRealSet = null;
    this._seedlingDelivery = null;
    this._apLoadRefusal = null;
    this._setHeldSetEdit(null);
    this._customSetShown = false;
    this._noGameConfigured = false;
    this._loadErrorShown = false;
    this._touchTransport = null;
    this._unmountTouchControls();
    this._heldKeys?.uninstall();
    if (this.adapter) {
      this._detachRegionGlue();
      this.adapter.detach();
      this.adapter = null;
    }
    this._setGameUp(false);
    this._unregisterClickActions();
    this.swfContainer.innerHTML = '';
    // ⛓ USE THE SAVE (Flash) — the player is gone and its last write is in (Ruffle writes inside the removal)
    this._endRuffleSaveRun();
    this.teleportRow.style.display = 'none';
    this.gameConfig = null;
    this._stageSize = null;
    this._fitStage?.();
    this._renderGameScope?.();
    this.configPath = this.componentState.configPath || null;
    this.swfPath = this.componentState.swfPath || null;
    this.wasmPath = this.componentState.wasmPath || null;
    this.isInitialized = false;
  }

  /**
   * ⛓ PANEL LAYOUT (slice `seedling-panel-layout`, ⚖ the user 2026-10-24) — top to bottom: the title and the status;
   * the game, scaled down to the panel's width (`_fitStage`); the solver's progress line; then three collapsible
   * sections — **Solver** (the rest of the solve-progress view), **Settings** (`SETTINGS_CONTROLS`) and **Tools**
   * (Wire Check, Read State, Configure Bridge, the teleport rows, the AP-found readout, the log). Which sections are
   * open is kept per viewer (`SECTIONS_STORAGE_KEY`). The panel serves every Flash game: what does not apply to the
   * loaded one is hidden (`_renderGameScope`). The class names and fields the tests read are unchanged.
   */
  _createBaseUI() {
    this.rootElement = document.createElement('div');
    this.rootElement.classList.add('flash-panel-container', 'panel-container');
    this.rootElement.style.cssText = `
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: auto;
      background: #1a1a1a;
      color: #e0e0e0;
      font-family: monospace;
      padding: 8px;
      box-sizing: border-box;
      min-width: 0;
    `;

    const section = (id, body) => `
      <details class="flash-panel-section flash-panel-section-${id}" data-section="${id}" style="flex-shrink: 0; margin-top: 6px; min-width: 0;">
        <summary style="cursor: pointer; color: #e94560; font-size: 12px; user-select: none;">${SECTION_TITLES[id]}</summary>
        ${body}
      </details>`;
    this.rootElement.innerHTML = `
      <div class="flash-panel-header" style="flex-shrink: 0; margin-bottom: 6px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; min-width: 0;">
        <span class="flash-panel-title" style="color: #e94560;">Flash Panel</span>
        <span class="flash-panel-status" style="color: #aaa; font-size: 12px; overflow-wrap: anywhere;">initializing…</span>
      </div>
      <div class="flash-panel-stage" style="flex-shrink: 0; width: 100%; overflow: hidden;">
        <div class="flash-panel-swf" style="position: relative; transform-origin: 0 0;"></div>
      </div>
      ${section('solver', '')}
      ${section('checkpoints', '')}
      ${section('settings', '<div class="flash-panel-settings" style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px; font-size: 12px;"></div>')}
      ${section('tools', `
        <div class="flash-panel-controls" style="margin-top: 6px; font-size: 12px; display: flex; flex-wrap: wrap; gap: 4px;">
          <button class="flash-panel-wirecheck" style="${BUTTON_CSS}">Wire Check</button>
          <button class="flash-panel-readstate" style="${BUTTON_CSS}">Read State</button>
          <button class="flash-panel-configure" style="${BUTTON_CSS}">Configure Bridge</button>
          <button class="flash-panel-restart" style="${BUTTON_CSS}display:none;" title="Return to the start region (the Menu panel's Restart)">Restart</button>
          <button class="flash-panel-edit-room" style="${BUTTON_CSS}display:none;" title="S4: open the room the game is in back in the Seedling lab (a held set's own rooms)">Edit ▸</button>
          <span class="flash-panel-edit-play-it" style="display:none;font-size:12px;"><span class="flash-panel-edit-play-it-text"></span> <button class="flash-panel-edit-play-it-button" style="${BUTTON_CSS}display:none;" title="B7: load the version the lab saved when you closed the room (the Presets panel's Lab sets Load)">Play it</button></span>
        </div>
        <div class="flash-panel-teleport" style="margin-top: 6px; font-size: 12px; display: none;">
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px;">
            <span style="color:#aaa;">Teleport:</span>
            <input class="flash-panel-tp-level" type="number" placeholder="level" style="width:55px;${CONTROL_CSS}" />
            <input class="flash-panel-tp-x" type="number" placeholder="x" style="width:55px;${CONTROL_CSS}" />
            <input class="flash-panel-tp-y" type="number" placeholder="y" style="width:55px;${CONTROL_CSS}" />
            <button class="flash-panel-tp-go" style="${BUTTON_CSS}">Go</button>
          </div>
          <div class="flash-panel-tp-region-wrap" style="display:none; margin-top: 4px; flex-wrap: wrap; align-items: center; gap: 4px;">
            <span style="color:#aaa;">Region:</span>
            <select class="flash-panel-tp-region" style="${CONTROL_CSS}"></select>
            <button class="flash-panel-tp-region-go" style="${BUTTON_CSS}">Go</button>
          </div>
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 4px; min-width: 0;">
            <span style="color:#aaa;">Location:</span>
            <select class="flash-panel-tp-location" style="${CONTROL_CSS}flex: 1 1 120px; min-width: 0;"></select>
            <button class="flash-panel-tp-location-go" style="${BUTTON_CSS}">Go</button>
          </div>
          <div class="flash-panel-tp-note" style="color: #aaa; margin-top: 4px;">${TELEPORT_BREAKS_THE_PATH}</div>
          <div class="flash-panel-tp-off" style="display: none; color: #aaa; margin-top: 4px;">${ONLY_BY_THE_QUEUE}</div>
        </div>
        <div class="flash-panel-ap-found" style="margin-top: 6px; font-size: 11px; background:#111; border:1px solid #333; border-radius:4px; padding:6px; display:none;"><div class="flash-panel-ap-found-headline" style="color:#e94560;"></div><div class="flash-panel-ap-found-rows" style="color:#aaa; white-space:pre-wrap;"></div></div>
        <div class="flash-panel-log" style="margin-top: 6px; background: #111; border: 1px solid #333; border-radius: 4px; padding: 6px; font-size: 11px; overflow-y: auto; min-height: 60px; max-height: 320px; white-space: pre-wrap; overflow-wrap: anywhere;"></div>
      `)}
    `;

    this.titleElement = this.rootElement.querySelector('.flash-panel-title');
    this.stageElement = this.rootElement.querySelector('.flash-panel-stage');
    this.sections = {};
    for (const id of PANEL_SECTIONS) this.sections[id] = this.rootElement.querySelector(`.flash-panel-section-${id}`);

    // ⛓ SOLVE PROGRESS — the view fills the Solver section; ⛓ PANEL LAYOUT: the section's state is its mode (open =
    // `always`, closed = `listen`), and the progress line under the game hears every note either way.
    this._solveProgressLine = new SolveProgressLine({ getAhead: () => this._solveProgressView?.position()?.short ?? '' });
    this._solveProgressView = new SolveProgressView({
      // ⛓ UI HANDOVER (slice `seedling-solve-ahead-ui-handover`) — the live services AND the ahead ones: an ahead solve's
      // progress is asked at its start, so the section listens before the room is reached (Stop still reads `_solveServices`)
      getServices: () => this._solveFeedServices(),
      // ⛓ FOLLOW THE SOLVER — the section shows the solve running now, or the bot's room's (its button); the line under
      // the game always follows the solver
      getFacts: () => this._solverFacts(),
      onState: (state) => this._solveWatchView?.update(state),
      onSolver: (state) => this._solveProgressLine.update(state),
      onObserve: (state) => this._solveWatchView?.observe(state),
      // ⛓ SHOW THE HOLD — the progress line's "last update N s ago" advances between the solver's checkpoints;
      // ⛓ UI HANDOVER — and the line above the headline follows the room the bot is in
      onTick: () => { this._solveProgressLine.tick(); this._solveWatchView?.tick(); },
    });
    // ⛓ WATCHER VIEW (slice `seedling-solver-panel-view`, ⚖ the maintainer 2026-11-11) — the section's default view: plain
    // sentences, the pass stepper, the effort bar and the map over the room's tiles (the JS runtime page's world on
    // that level; none on the wasm path). The view above goes, unchanged, under its "Developer details".
    this._solveWatchView = new SolveWatchView({
      details: this._solveProgressView.element,
      getRoom: (level) => this._solverRoom(level),
      getRoomLevel: () => this._roomLevel(),
      getLine: () => this._solveProgressView.lineText(),
      getPosition: () => this._solveProgressView.position(),
      onHold: (held) => this._solveProgressView.setHeld(held),
    });
    this.stageElement.after(this._solveProgressLine.element);
    // ⛓ SOLVER LIMIT OFF — the Solver section's first row: Stop (enabled only while a solve is in flight), "No work
    // limit", the backstop's seconds and "Backstop off". Each writes the same setting the Settings panel writes.
    let limitSpecs = new Map();
    try {
      limitSpecs = new Map((centralRegistry.getModuleSettingSchema?.('flashPanel') ?? []).map((r) => [r.prop, r.spec]));
    } catch { /* no registry (a unit test) */ }
    this._solverLimits = buildSolverLimitRow(document, {
      specs: limitSpecs,
      onWrite: (prop, value) => this._writeSetting(prop, value),
      onStop: () => this.stopSolve(),
    });
    this.sections.solver.append(this._solverLimits.element, this._solveWatchView.element);
    if (typeof setInterval === 'function') {
      this._solverStopTimer = setInterval(() => this._renderSolverStop(), SOLVER_STOP_POLL_MS);
    }

    this.apFoundElement = this.rootElement.querySelector('.flash-panel-ap-found');
    this.apFoundHeadline = this.rootElement.querySelector('.flash-panel-ap-found-headline');
    this.apFoundRows = this.rootElement.querySelector('.flash-panel-ap-found-rows');
    this.swfContainer = this.rootElement.querySelector('.flash-panel-swf');
    this.statusElement = this.rootElement.querySelector('.flash-panel-status');
    this.logElement = this.rootElement.querySelector('.flash-panel-log');
    this.teleportRow = this.rootElement.querySelector('.flash-panel-teleport');
    this.teleportLevelInput = this.rootElement.querySelector('.flash-panel-tp-level');
    this.teleportXInput = this.rootElement.querySelector('.flash-panel-tp-x');
    this.teleportYInput = this.rootElement.querySelector('.flash-panel-tp-y');
    this.teleportRegionSelect = this.rootElement.querySelector('.flash-panel-tp-region');
    this.teleportLocationSelect = this.rootElement.querySelector('.flash-panel-tp-location');

    this.rootElement.querySelector('.flash-panel-wirecheck')
      .addEventListener('click', () => this._wireCheck());
    this.rootElement.querySelector('.flash-panel-readstate')
      .addEventListener('click', () => this._readState());
    this.rootElement.querySelector('.flash-panel-configure')
      .addEventListener('click', () => this._configureBridge());
    this.restartButton = this.rootElement.querySelector('.flash-panel-restart');
    this.restartButton.addEventListener('click', () => this._toolsRestart());
    this.editRoomButton = this.rootElement.querySelector('.flash-panel-edit-room');
    this.editRoomButton.addEventListener('click', () => { void this._editHeldSetRoom(); });
    this.playItLine = this.rootElement.querySelector('.flash-panel-edit-play-it');
    this.playItText = this.rootElement.querySelector('.flash-panel-edit-play-it-text');
    this.playItButton = this.rootElement.querySelector('.flash-panel-edit-play-it-button');
    this.playItButton.addEventListener('click', () => { void this._playEditedVersion(); });
    this.rootElement.querySelector('.flash-panel-tp-go')
      .addEventListener('click', () => this._manualTeleport());
    this.rootElement.querySelector('.flash-panel-tp-region-go')
      .addEventListener('click', () => this._regionTeleport());
    this.rootElement.querySelector('.flash-panel-tp-location-go')
      .addEventListener('click', () => this._locationTeleport());

    this._buildSettingsControls();
    // ⛓ seedling-checkpoints-panel (S3) — the Checkpoints section (Seedling only; `_renderGameScope` shows it)
    this._ckptSection = buildCheckpointsSection(document, {
      onResume: (runId, k, play) => { void this.resumeCheckpoint(k, { play, run: runId }); },
      onExport: (runId) => this._downloadCheckpoints(runId),
      onImport: (text) => { this.importCheckpoints(text); },
      onClear: () => { void this.clearCheckpoints(); },
    });
    this.sections.checkpoints.append(this._ckptSection.element);
    this._renderCheckpoints();
    this._restoreSections();
    for (const id of PANEL_SECTIONS) {
      this.sections[id].addEventListener('toggle', () => this._onSectionToggle(id));
    }
    this._renderGameScope();

    // ⛓ PANEL LAYOUT — the game follows the panel's width (a phone, a narrow column): re-fit on every resize.
    if (typeof ResizeObserver === 'function') {
      this._stageObserver = new ResizeObserver(() => this._fitStage());
      this._stageObserver.observe(this.stageElement);
      // ⛓ TOUCH CONTROLS — the height fit follows the panel's height too (a phone turned on its side)
      this._stageObserver.observe(this.rootElement);
    }

    this.container.element.appendChild(this.rootElement);
  }

  /**
   * ⛓ PANEL LAYOUT — the game at the panel's width: the embed keeps its NATIVE size (`gameConfig.stage_size`: every
   * runtime's page draws at it, and the wasm page cannot be restyled from here) and is SCALED down by a CSS transform
   * when the stage is narrower, never up; the stage takes the scaled height. The game reads only the keyboard, and a
   * transform scales pointer hit-testing with it (the wasm page's ▶ Start), so nothing is remapped. The loading
   * overlay is inside the scaled box (`inset: 0`), so it covers the game at any scale.
   */
  _fitStage() {
    const stage = this.stageElement;
    const box = this.swfContainer;
    if (!stage || !box?.style) return;
    const size = this._stageSize;
    if (!size) {
      Object.assign(box.style, { width: '', height: '', transform: '' });
      stage.style.height = '';
      delete stage.dataset.scale;
      return;
    }
    const [w, h] = size;
    const avail = stage.clientWidth;
    if (!(avail > 0)) return; // a hidden tab: keep the last fit until it is shown
    let k = Math.min(1, avail / w);
    const touch = this._touchFit(avail, w, h, k);
    if (touch) k = touch.k;
    Object.assign(box.style, { width: `${w}px`, height: `${h}px`, transform: k < 1 ? `scale(${k})` : '' });
    stage.style.height = `${Math.round(h * k * 100) / 100}px`;
    stage.dataset.scale = String(Math.round(k * 1000) / 1000);
    this._placeTouchControls(avail, w * k, h * k, touch?.beside ?? false);
  }

  /**
   * ⛓ TOUCH CONTROLS — while they are shown the game also fits the panel's VISIBLE height (a landscape phone is
   * 390 px tall: at full size the game and the controls ran off the screen, measured): BESIDE the game when, fitted to
   * that height, it leaves `TOUCH_BESIDE_MIN_PX` on each side; else UNDER it, fitted to the height left above the
   * strip. Never scaled up, and never below the width fit's half (a panel squeezed flat keeps a playable game and
   * scrolls). With no controls shown: in the MOBILE layout the game fits the visible height too (⚖ the user
   * 2026-10-27, slice `seedling-js-mobile-polish`: a landscape phone's game ran 178–200 px past the bar's top edge, off the panel's visible area,
   * measured); elsewhere null — the width fit alone, unchanged.
   */
  _touchFit(avail, w, h, kWidth) {
    const mobile = !!this.rootElement?.closest?.('.mobile-panel-instance');
    if (!this._touch && !mobile) return null;
    const root = this.rootElement;
    const top = this.stageElement.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    const visible = root.clientHeight - top - 8;
    if (!this._touch) return visible > 0 ? { k: Math.max(kWidth / 2, Math.min(kWidth, visible / h)), beside: false } : null;
    if (!(visible > 0)) return { k: kWidth, beside: kWidth >= 1 && avail - w >= 2 * TOUCH_BESIDE_MIN_PX };
    const floor = kWidth / 2;
    const kBeside = Math.max(floor, Math.min(kWidth, visible / h));
    if (avail - w * kBeside >= 2 * TOUCH_BESIDE_MIN_PX) return { k: kBeside, beside: true };
    const strip = this._touch.element.offsetHeight > 0 && this._touch.element.dataset.placement !== 'beside'
      ? this._touch.element.offsetHeight : TOUCH_STRIP_PX;
    return { k: Math.max(floor, Math.min(kWidth, (visible - strip) / h)), beside: false };
  }

  /**
   * ⛓ TOUCH CONTROLS — where the controls sit (`_touchFit` decides): BESIDE the game (the d-pad left of it, the
   * buttons right, the game centred) — a landscape phone, a wide panel; otherwise UNDER it, in the flow, so they never
   * cover the play area (a portrait phone). `w`/`h` are the game's drawn (scaled) size.
   */
  _placeTouchControls(avail, w, h, beside) {
    const box = this.swfContainer;
    const touch = this._touch;
    beside = !!touch && beside;
    box.style.marginLeft = beside ? `${Math.floor((avail - w) / 2)}px` : '';
    this.stageElement.style.position = beside ? 'relative' : '';
    if (!touch) return;
    if (beside) {
      if (touch.element.parentNode !== this.stageElement) this.stageElement.append(touch.element);
      touch.setPlacement('beside', { width: avail, height: h, gameWidth: w });
    } else {
      if (touch.element.previousSibling !== this.stageElement) this.stageElement.after(touch.element);
      touch.setPlacement('below');
    }
  }

  /** ⛓ TOUCH CONTROLS — cache `flashPanel.touchControls` (undefined = read it) and show / hide the controls. */
  async _refreshTouchControls(value) {
    let v = value;
    try {
      if (v === undefined) v = await settingsManager.getSetting(TOUCH_SETTING_KEY, 'auto');
    } catch { /* keep the cached value */ }
    if (v !== undefined) this._touchSetting = v;
    this._applyTouchControls();
  }

  /**
   * ⛓ TOUCH CONTROLS — mount them when the loaded game declares `touch_controls`, the mounted transport takes key
   * events on its canvas (wasm, js — ⛔ not the real-Flash / Ruffle `<object>`: it has no canvas this panel can reach)
   * and the setting says so (`touchControlsVisible`); otherwise unmount them (releasing every key they hold).
   */
  _applyTouchControls() {
    let layout = null;
    try { layout = parseTouchLayout(this.gameConfig?.touch_controls); } catch (err) {
      if (this._touchRefused !== this.gameConfig) this._panelLog(`touch controls refused — ${err.message}`, 'error');
      this._touchRefused = this.gameConfig;
    }
    const transport = this._touchTransport;
    const want = !!layout && (transport === 'wasm' || transport === 'js')
      && touchControlsVisible(this._touchSetting, { matchMediaFn: window.matchMedia?.bind(window) });
    if (!want) {
      if (this._touch) { this._unmountTouchControls(); this._fitStage(); }
      return;
    }
    if (!this._touch || this._touchFor !== this.gameConfig) {
      this._unmountTouchControls();
      this._touch = mountTouchControls({ doc: document, layout, send: (type, k) => this._sendTouchKey(type, k) });
      this._touchFor = this.gameConfig;
    }
    this._touch.setButtons(transport);
    this._fitStage();
  }

  _unmountTouchControls() {
    this._touch?.destroy();
    this._touch = null;
    this._touchFor = null;
    if (this.swfContainer?.style) this.swfContainer.style.marginLeft = '';
    if (this.stageElement?.style) this.stageElement.style.position = '';
  }

  /** ⛓ TOUCH CONTROLS — one key event into the game, exactly as the keyboard's reaches it (`dispatchGameKey`). */
  _sendTouchKey(type, k) {
    // the F3 tracker sees the press too, so a door mid-hold releases it like a keyboard key
    if (type === 'keydown') this._heldKeys.install();
    dispatchGameKey(document.getElementById(this.flashObjectId), type, k);
  }

  /** ⛓ PANEL LAYOUT — the sections' open state, as saved for this viewer (or, the first time, the retired setting). */
  _restoreSections() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SECTIONS_STORAGE_KEY) ?? 'null'); } catch { saved = null; }
    this._applySections(saved && typeof saved === 'object' ? saved : {});
    // the baseline: restoring fires `toggle` events too, and those must not count as the viewer's choice
    this._savedSections = JSON.stringify(this.sectionState());
    if (saved && typeof saved === 'object') return;
    // ⛓ MIGRATION — the retired `seedlingSolveProgressView`: a viewer who had pinned the view open (`always`, or the
    // boolean `true` before AUTO-SHOW) finds the Solver section open. Read once: the first toggle saves the state.
    settingsManager.getSetting(RETIRED_SOLVE_PROGRESS_SETTING_KEY, null)
      .then((old) => { if ((old === 'always' || old === true) && !this._sectionsTouched) this.setSectionOpen('solver', true); })
      .catch(() => { /* no settings: the default (closed) */ });
  }

  _applySections(state) {
    this._applyingSections = true;
    try {
      for (const id of PANEL_SECTIONS) this.sections[id].open = state[id] === true;
    } finally { this._applyingSections = false; }
    this._solveProgressView.setMode(this.sections.solver.open ? 'always' : 'listen');
    this._solveWatchView.setVisible(this.sections.solver.open === true);
  }

  /** Which sections are open now: `{solver, settings, tools}`. */
  sectionState() {
    return Object.fromEntries(PANEL_SECTIONS.map((id) => [id, this.sections[id].open === true]));
  }

  /** Open or close a section, as a click on its title does (and saved the same way). */
  setSectionOpen(id, open) {
    const el = this.sections?.[id];
    if (!el) return false;
    if (el.open !== !!open) el.open = !!open;
    // `toggle` is queued: apply (and save) now, so the caller sees the new state at once
    this._onSectionToggle(id);
    return true;
  }

  _onSectionToggle(id) {
    if (this._applyingSections) return;
    if (id === 'solver') {
      this._solveProgressView.setMode(this.sections.solver.open ? 'always' : 'listen');
      this._solveWatchView.setVisible(this.sections.solver.open === true);
    }
    const state = this.sectionState();
    const key = JSON.stringify(state);
    if (key === this._savedSections) return;
    this._sectionsTouched = true;
    this._savedSections = key;
    try { localStorage.setItem(SECTIONS_STORAGE_KEY, key); } catch { /* storage unavailable: the state lasts this page */ }
  }

  /** ⛓ PANEL LAYOUT — the Settings section: one row per `SETTINGS_CONTROLS` entry, plus the panel's own TP switch. */
  _buildSettingsControls() {
    const host = this.rootElement.querySelector('.flash-panel-settings');
    let specs = new Map();
    try {
      specs = new Map((centralRegistry.getModuleSettingSchema?.('flashPanel') ?? []).map((r) => [r.prop, r.spec]));
    } catch { /* no registry (a unit test): the controls carry no options until the schema is there */ }
    this._settingsControls = [];
    for (const c of SETTINGS_CONTROLS) {
      const spec = specs.get(c.prop) ?? {};
      const row = document.createElement('label');
      row.className = 'flash-panel-setting';
      row.dataset.setting = c.prop;
      row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;color:#aaa;min-width:0;';
      row.title = [spec.label, spec.description].filter(Boolean).join(' — ');
      const name = document.createElement('span');
      name.textContent = c.label;
      name.style.cssText = 'flex:0 0 auto;';
      let input;
      let speedParts = null;
      if (c.control === 'speed') {
        speedParts = this._buildSpeedControl(c.prop, spec);
        input = speedParts.input;
        row.append(name, speedParts.box);
      } else if (spec.type === 'boolean') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => this._writeSetting(c.prop, input.checked));
        row.append(input, name);
      } else {
        input = document.createElement('select');
        input.style.cssText = CONTROL_CSS;
        for (const v of spec.enum ?? []) {
          const opt = document.createElement('option');
          opt.value = String(v);
          opt.textContent = String(v);
          input.append(opt);
        }
        input.addEventListener('change', () => {
          const raw = input.value;
          this._writeSetting(c.prop, spec.type === 'number' ? Number(raw) : raw);
        });
        row.append(name, input);
      }
      input.classList.add('flash-panel-setting-input');
      if (c.hint) {
        const hint = document.createElement('span');
        hint.className = 'flash-panel-setting-hint';
        hint.textContent = c.hint;
        hint.style.cssText = 'flex:0 1 auto;color:#777;font-size:11px;font-style:italic;';
        row.append(hint);
      }
      host.append(row);
      this._settingsControls.push({ ...c, spec, row, input, key: SETTING_KEY_PREFIX + c.prop, ...(speedParts ?? {}) });
      if (c.prop === 'seedlingJsSave') host.append(this._buildJsSaveClearRow());
      if (c.prop === 'seedlingRuffleSave') host.append(this._buildRuffleSaveClearRow());
    }
  }

  /**
   * ⛓ USE THE SAVE / CLEAR — the "Clear this room's save" row, under "Use the save" and shown with it. It works with
   * the save on or off. `data-applies` is "true" while it is shown, so a tutorial step can target it only then.
   */
  _buildJsSaveClearRow() {
    const row = document.createElement('div');
    row.className = 'flash-panel-js-save-clear-row';
    row.style.cssText = 'display:none;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;';
    const button = document.createElement('button');
    button.className = 'flash-panel-js-save-clear';
    button.style.cssText = BUTTON_CSS;
    button.textContent = "Clear this room's save";
    button.title = "Remove this room's Seedling save (the JS runtime's and the wasm runtime's) from this browser (the "
      + 'room the loaded rules mount). The game in progress keeps its progress; the next load of this room starts with no save.';
    button.addEventListener('click', () => this.clearJsSave());
    row.append(button);
    this._jsSaveClearRow = row;
    this._jsSaveClearButton = button;
    return row;
  }

  /**
   * ⛓ USE THE SAVE / CLEAR (Flash) — the "Clear the Flash save" row, under the Flash "Use the save" and shown with it
   * (the 168 row's shape). It works with the save on or off; `data-applies` is "true" while it is shown.
   */
  _buildRuffleSaveClearRow() {
    const row = document.createElement('div');
    row.className = 'flash-panel-ruffle-save-clear-row';
    row.style.cssText = 'display:none;flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;';
    const button = document.createElement('button');
    button.className = 'flash-panel-ruffle-save-clear';
    button.style.cssText = BUTTON_CSS;
    button.textContent = 'Clear the Flash save';
    button.title = "Remove the Flash (Ruffle) Seedling save, \"…/shrumsave\", from this browser: one save for this site's "
      + 'Seedling SWF, shared by every room and seed. A game running now keeps its progress; the next load starts with no save.';
    button.addEventListener('click', () => this.clearRuffleSave());
    row.append(button);
    this._ruffleSaveClearRow = row;
    this._ruffleSaveClearButton = button;
    return row;
  }

  /**
   * ⛓ CUSTOM SPEED — the Game speed row: a number field (0.25 … 16, step 0.05), quick 1× / 2× / 4× buttons, the
   * refusal reason and the ACHIEVED readout. The field writes on `change` (Enter / leaving it) only a speed the page
   * can take; anything else is REFUSED in the row with its reason and nothing is written (never clamped).
   */
  _buildSpeedControl(prop, spec) {
    const box = document.createElement('span');
    box.className = 'flash-panel-speed';
    box.style.cssText = 'display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0;';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(spec.minimum ?? SPEED_MIN);
    input.max = String(spec.maximum ?? SPEED_MAX);
    input.step = String(spec.multipleOf ?? SPEED_STEP);
    input.inputMode = 'decimal';
    input.className = 'flash-panel-speed-input';
    input.style.cssText = `${CONTROL_CSS}width:5em;`;
    input.setAttribute('aria-label', 'Game speed (×)');
    const unit = document.createElement('span');
    unit.textContent = '×';
    box.append(input, unit);
    const quick = [];
    for (const q of SPEED_QUICK_CHOICES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flash-panel-speed-quick';
      b.dataset.speed = String(q);
      b.textContent = formatSpeed(q);
      b.style.cssText = `${CONTROL_CSS}cursor:pointer;min-width:2.5em;`;
      // the row is a <label>: a click on a button inside it must not also focus / toggle the field
      b.addEventListener('click', (e) => { e.preventDefault(); this._enterSpeed(q); });
      quick.push(b);
      box.append(b);
    }
    const reason = document.createElement('span');
    reason.className = 'flash-panel-speed-refused';
    reason.style.cssText = 'color:#e9c95a;flex-basis:100%;display:none;';
    const achieved = document.createElement('span');
    achieved.className = 'flash-panel-speed-achieved';
    achieved.style.cssText = 'color:#8c8;';
    box.append(achieved, reason);
    input.addEventListener('change', () => this._enterSpeed(input.value));
    this._speedControl = { input, quick, reason, achieved, typedRefusal: null };
    if (!this._speedReadoutTimer && typeof setInterval === 'function') {
      this._speedReadoutTimer = setInterval(() => this._renderSpeedReadout(), SPEED_READOUT_MS);
    }
    return { input, box, quick, reason, achieved };
  }

  /** ⛓ CUSTOM SPEED — a typed / pressed speed: written when the page can take it, else refused in the row. */
  _enterSpeed(raw) {
    const r = readGameSpeed(typeof raw === 'number' ? raw : String(raw ?? ''));
    const ctl = this._speedControl;
    if (!r.ok || raw === '') {
      if (ctl) ctl.typedRefusal = `refused: ${r.ok ? 'enter a speed' : r.reason} (${SPEED_MIN}–${SPEED_MAX}×, in steps of ${SPEED_STEP})`;
      this._renderSpeedControl();
      return false;
    }
    if (ctl) ctl.typedRefusal = null;
    if (ctl) ctl.input.value = String(r.speed);
    this._writeSetting('seedlingJsSpeed', r.speed);
    this._renderSpeedControl();
    return true;
  }

  /** ⛓ CUSTOM SPEED — the row's field, pressed quick button and refusal line, from the cached speed. */
  _renderSpeedControl() {
    const ctl = this._speedControl;
    if (!ctl) return;
    const speed = this._jsSpeed ?? 1;
    if (!ctl.typedRefusal && document.activeElement !== ctl.input && ctl.input.value !== String(speed)) ctl.input.value = String(speed);
    for (const b of ctl.quick) {
      const on = Number(b.dataset.speed) === speed;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.style.background = on ? '#4a6' : '#333';
    }
    const why = ctl.typedRefusal ?? this._jsSpeedRefused ?? null;
    ctl.reason.textContent = why ? `⚠ ${why}` : '';
    ctl.reason.style.display = why ? '' : 'none';
    this._renderSpeedReadout();
  }

  /** ⛓ CUSTOM SPEED — the ACHIEVED readout: the mounted JS page's clock over the last second (blank off js). */
  _renderSpeedReadout() {
    const ctl = this._speedControl;
    if (!ctl) return;
    let achieved = 0;
    if (this.transport === 'js') {
      try { achieved = Number(this.adapter?._getWin?.()?.__seedlingJsClock?.achievedSpeed ?? 0); } catch { achieved = 0; }
    }
    const r = achievedReadout(this._jsSpeed ?? 1, achieved);
    if (ctl.achieved.textContent !== r.text) ctl.achieved.textContent = r.text;
    ctl.achieved.style.color = r.short ? '#e9c95a' : '#8c8';
    ctl.achieved.dataset.short = r.short ? 'true' : 'false';
  }

  _writeSetting(prop, value) {
    settingsManager.updateSetting(SETTING_KEY_PREFIX + prop, value)
      .catch((err) => this._panelLog(`setting ${prop} could not be written: ${err?.message ?? err}`, 'error'));
  }

  /** ⛓ PANEL LAYOUT — each control shows its setting's value now (`settings:changed` and at construction). */
  async _syncSettingsControls() {
    for (const c of this._settingsControls ?? []) {
      let value;
      try { value = await settingsManager.getSetting(c.key); } catch { continue; }
      if (c.input.type === 'checkbox') {
        c.input.checked = value === true;
        continue;
      }
      if (c.control === 'speed') {
        // ⛓ CUSTOM SPEED — the field shows the speed being played; a refused stored value shows its reason (a typed
        // refusal stays until the next speed is entered)
        if (this._jsSpeed === undefined) await this._refreshJsSpeed(value); else this._renderSpeedControl();
        continue;
      }
      const v = value === undefined || value === null ? '' : String(value);
      // a value the list does not offer (a game this runtime does not play, an old value) is shown, not hidden
      if (v !== '' && ![...c.input.options].some((o) => o.value === v)) {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v;
        opt.dataset.extra = 'true';
        c.input.append(opt);
      }
      if (c.input.value !== v) c.input.value = v;
    }
    this._renderGameScope();
  }

  /** The runtimes the loaded game's wiring can play (`flash`, `wasm`, `js`), or null before a game is resolved. */
  _supportedRuntimes() {
    if (!this.configPath) return null;
    const fp = stateManager.getStaticData?.()?.flash_panel ?? null;
    const out = [];
    if (this.swfPath) out.push('flash');
    if (this.componentState.wasmPath || fp?.wasm) out.push('wasm');
    if (this.configPath.endsWith(`/${JS_RUNTIME_CONFIG}`)) out.push('js');
    return out;
  }

  /**
   * ⛓ RE3 (i) — does the wasm build this game plays DECLARE `sosave`? Read off `builds.json` (fetched once, before
   * boot; the panel re-renders when it lands), for the build the wiring names (`flash_panel.wasm` or the component's
   * `wasmPath`). False until the manifest is read, and for any build that does not declare it.
   */
  _wasmSaveCapable() {
    const fp = stateManager.getStaticData?.()?.flash_panel ?? null;
    const wasmPath = this.componentState?.wasmPath || fp?.wasm || null;
    const buildName = buildNameFromWasmPath(wasmPath);
    if (!buildName) return false;
    if (this._wasmManifest === undefined) {
      this._loadWasmManifest();
      return false;
    }
    return capabilitiesOf(this._wasmManifest, buildName).capabilities?.includes(SO_SAVE_CAPABILITY) === true;
  }

  /** The manifest, fetched once per panel (null when it cannot be read). */
  _loadWasmManifest() {
    if (this._wasmManifestLoad) return this._wasmManifestLoad;
    this._wasmManifest = null;
    this._wasmManifestRead = false;
    this._wasmManifestLoad = this._loadConfig(`${WASM_DIR}builds.json`).then((m) => {
      this._wasmManifest = m ?? null;
      this._wasmManifestRead = true;
      this._renderGameScope();
    }, () => { // no manifest: no wasm save offered — and that answer is final too
      this._wasmManifestRead = true;
      this._renderGameScope();
    });
    return this._wasmManifestLoad;
  }

  /**
   * ⛓ SAVE SCOPE SETTLED (slice `seedling-clear-save-settle`) — is the wasm side of the save buttons' `data-applies`
   * FINAL? It is settled when no wasm save can apply here (`wasmCandidate` false: the wasm runtime is not selected,
   * or the panel does not know the build), or once `builds.json` has been read (or failed) with no load pending.
   * Until then a `sosave` build's Clear button is about to appear, so a step that presses "whichever clear applies"
   * waits for `data-save-scope="settled"` instead of finding nothing and moving on.
   */
  _saveScopeSettled(wasmCandidate) {
    if (!wasmCandidate) return true;
    const fp = stateManager.getStaticData?.()?.flash_panel ?? null;
    if (!buildNameFromWasmPath(this.componentState?.wasmPath || fp?.wasm || null)) return true;
    return this._wasmManifestRead === true;
  }

  /**
   * ⛓ PANEL LAYOUT — what applies to the loaded game: the title (its config's `game`), the progress line and the
   * Solver section (Seedling only: its solver is the only one), each settings row's `when`, the runtime's choices
   * (`auto` + what the wiring plays; `auto` names the runtime it picks) and the TP switch (a game that teleports).
   */
  _renderGameScope() {
    if (!this.rootElement || !this._settingsControls) return;
    const game = this.gameConfig?.game ?? null;
    if (this.titleElement) this.titleElement.textContent = game ?? 'Flash Panel';
    const seedling = !!this.configPath?.endsWith?.(`/${JS_RUNTIME_CONFIG}`);
    const runtimes = this._supportedRuntimes();
    const transport = this.isInitialized && this._initRuntime !== undefined ? this.transport : null;
    if (this._solveProgressLine) this._solveProgressLine.element.style.display = seedling ? 'flex' : 'none';
    if (this.sections?.solver) this.sections.solver.style.display = seedling ? '' : 'none';
    if (this.sections?.checkpoints) this.sections.checkpoints.style.display = seedling ? '' : 'none';
    this._renderCheckpoints();
    if (this.restartButton) this.restartButton.style.display = seedling && getSeedlingRegionGlue() ? '' : 'none';
    // ⛓ USE THE SAVE — the JS runtime SELECTED: the setting says js (a Seedling game, or none resolved yet), or it runs
    const runtimeSetting = this._settingsControls.find((c) => c.prop === 'runtime')?.input?.value ?? null;
    const jsSelected = transport === 'js' || (runtimeSetting === 'js' && (seedling || !this.configPath));
    // ⛓ USE THE SAVE (Flash) — the Flash runtime SELECTED on Seedling (or no game resolved yet), or it runs Seedling
    const flashSelected = (transport === 'flash' && seedling) || (runtimeSetting === 'flash' && (seedling || !this.configPath));
    // ⛓ RE3 (i) — the wasm runtime SELECTED on Seedling (the setting says wasm, or auto picks it), or it runs Seedling
    const wasmSetting = runtimeSetting === 'wasm' || (runtimeSetting === 'auto' && (runtimes === null || runtimes.includes('wasm')));
    // ⛔ and only on a build that DECLARES `sosave` (the manifest, read before boot): on p4g the save cannot be kept
    const wasmCandidate = (transport === 'wasm' && seedling) || (wasmSetting && (seedling || !this.configPath));
    const wasmSelected = wasmCandidate && this._wasmSaveCapable();
    const jsOrWasmSelected = jsSelected || wasmSelected;
    // ⛓ SAVE SCOPE SETTLED — read AFTER `_wasmSaveCapable` (which starts the manifest read on the first render that
    // knows the build), so a render that starts the read says pending
    this.rootElement.dataset.saveScope = this._saveScopeSettled(wasmCandidate) ? 'settled' : 'pending';
    for (const c of this._settingsControls) {
      const applies = c.when === 'always' || (c.when === 'seedling' && seedling) || (c.when === 'js' && transport === 'js')
        || (c.when === 'jsSelected' && jsSelected) || (c.when === 'jsOrWasmSelected' && jsOrWasmSelected)
        || (c.when === 'flashSelected' && flashSelected) || (c.when === 'touch' && !!this.gameConfig?.touch_controls);
      c.row.style.display = applies ? 'flex' : 'none';
      if (c.prop !== 'runtime') continue;
      for (const opt of c.input.options) {
        const v = opt.value;
        const offered = v === 'auto' || runtimes === null || runtimes.includes(v);
        opt.hidden = !offered && opt.selected !== true;
        if (v === 'auto') {
          const picks = runtimes === null ? null : (runtimes.includes('wasm') ? 'wasm' : (runtimes.includes('flash') ? 'flash' : null));
          opt.textContent = picks ? `auto (→ ${picks})` : 'auto';
        } else {
          opt.textContent = offered ? v : `${v} (not for this game)`;
        }
      }
    }
    if (this._jsSaveClearRow) {
      this._jsSaveClearRow.style.display = jsOrWasmSelected ? 'flex' : 'none';
      this._jsSaveClearButton.dataset.applies = String(jsOrWasmSelected);
    }
    if (this._ruffleSaveClearRow) {
      this._ruffleSaveClearRow.style.display = flashSelected ? 'flex' : 'none';
      this._ruffleSaveClearButton.dataset.applies = String(flashSelected);
    }
  }

  _setupTeleportUI() {
    if (!this.gameConfig?.teleport) {
      this._unregisterClickActions(); // ⛓ CA-S4: a game that cannot teleport offers no map-click teleport
      return;
    }
    this.teleportRow.style.display = '';
    this._showTeleportOff();

    // Populate region dropdown (hidden by default but wired in
    // case we ever want to re-enable it without editing HTML).
    const regionCoords = this.gameConfig.region_coords || {};
    this.teleportRegionSelect.innerHTML = '';
    for (const name of Object.keys(regionCoords).sort()) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      this.teleportRegionSelect.appendChild(opt);
    }

    // Populate location dropdown from location_coords config.
    const locationCoords = this.gameConfig.location_coords || {};
    this.teleportLocationSelect.innerHTML = '';
    for (const name of Object.keys(locationCoords)) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      this.teleportLocationSelect.appendChild(opt);
    }

    // A click in another panel teleports only through that panel's own "On click" option, registered here while this
    // game can teleport (`flashClickActions.js`).
    this._registerClickActions();
  }

  /** Register `flash.teleport` / `flash.teleportLocation` for THIS panel (idempotent; `flashClickActions.js`). */
  _registerClickActions() {
    this._unregisterClickActions();
    const descs = makeFlashTeleportActions(() => this);
    const mine = [];
    for (const d of descs) {
      if (getClickAction(d.id)) continue; // another Flash panel holds it; it stays that panel's
      try { registerClickAction(d); mine.push(d.id); } catch (e) { this._panelLog(`click action ${d.id}: ${e.message}`, 'error'); }
    }
    this._clickActionIds = mine;
  }

  /** Unregister the click actions THIS panel registered (teardown, a game that cannot teleport). */
  _unregisterClickActions() {
    for (const id of this._clickActionIds ?? []) unregisterClickAction(id);
    this._clickActionIds = [];
  }

  // Note: Clean Flash pauses the SWF when any click lands outside
  // the game area, and DOM focus() on the <object> doesn't resume
  // it — the plugin tracks its own activation state. After a
  // teleport button click the user needs to click back inside the
  // game to resume play; the queued path write is already applied
  // by the time that happens, so the player shows at the new
  // position as soon as the game unpauses.

  /**
   * ⛓ RESTART IN TOOLS (⚖ the user, 2026-10-28: copy the Menu panel's reset button into the Seedling panel). NOT a
   * second Restart: it calls the Menu panel's own `restart` (its public function), so the AP move, the
   * `menuPanel:restarted` event and every listener of it (the region glue's warp, the Playback Bot's re-plan, the
   * loops' delegation in loop mode) are the Menu button's, one code path. The glue's verdict (`lastRestart`) is
   * read back into the log: a decline names itself there.
   */
  _toolsRestart() {
    const restart = centralRegistry.getPublicFunction?.('menuPanel', 'restart');
    if (typeof restart !== 'function') {
      this._panelLog('Restart: the Menu panel module is not loaded, so there is no Restart to press', 'error');
      return null;
    }
    const glue = getSeedlingRegionGlue();
    const before = glue?.lastRestart ?? null;
    const r = restart();
    const verdict = glue?.lastRestart ?? null;
    if (verdict && verdict !== before && !verdict.taken && !verdict.why) {
      this._panelLog(`Restart: the AP player is back at "${r?.target ?? '?'}"; the start region `
        + `"${verdict.start ?? '?'}" is not a Seedling room, so the game was not moved`);
    }
    return { restart: r, verdict };
  }

  /**
   * ⛓ TELEPORT TOOL — every Tools teleport asks the region glue first (`teleportTool`: the AP move + the binding's
   * arrival, the walked exit's bookkeeping). A decline is logged by name and the game is teleported alone, as
   * before (another game, loop mode, a spot no Seedling region holds).
   */
  _toolTeleport(target, fallback) {
    const glue = getSeedlingRegionGlue();
    const r = glue && this.adapter && glue.adapter === this.adapter ? glue.teleportTool(target) : null;
    if (r?.taken) return true;
    if (r?.why) this._panelLog(`teleport: the AP region was not moved — ${r.why}`);
    return fallback();
  }

  /**
   * Why the person's own teleports are switched off, or null: under the cover, and in Loop mode, where the player goes by the queue (⚖ the maintainer
   * 2026-12-27, 5f658445). ⛔ Not in `adapter.teleport`: the queue's arrivals, the bot and the resets use that.
   */
  _teleportsOffWhy() {
    if (centralRegistry.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true) return ONLY_BY_THE_QUEUE;
    return this._covered ? NOT_IN_THIS_GAME : null;
  }

  /** The Go buttons grey, with the reason under them, while the teleports are off. */
  _showTeleportOff() {
    const why = this._teleportsOffWhy();
    const off = !!why;
    for (const button of this.rootElement?.querySelectorAll?.('.flash-panel-teleport button') ?? []) {
      button.disabled = off;
      button.style.opacity = off ? '0.5' : '';
      button.style.cursor = off ? 'default' : 'pointer';
    }
    const line = this.rootElement?.querySelector?.('.flash-panel-tp-off');
    if (line) {
      line.style.display = off ? '' : 'none';
      if (off) line.textContent = why;
    }
  }

  /** True when a teleport was refused; the log says why. */
  _refuseTeleport() {
    const why = this._teleportsOffWhy();
    if (!why) return false;
    this._panelLog(`teleport: ${why}`);
    return true;
  }

  _manualTeleport() {
    if (!this.adapter || this._refuseTeleport()) return;
    const level = parseInt(this.teleportLevelInput.value, 10);
    const x = parseInt(this.teleportXInput.value, 10);
    const y = parseInt(this.teleportYInput.value, 10);
    if (Number.isNaN(x) || Number.isNaN(y)) {
      this._panelLog('teleport: x/y must be numbers', 'error');
      return;
    }
    const params = { x, y };
    if (!Number.isNaN(level)) params.level = level;
    this._toolTeleport(params, () => this.adapter.teleport(params));
  }

  _regionTeleport() {
    if (!this.adapter) return;
    const name = this.teleportRegionSelect.value;
    if (!name) return;
    this._teleportToRegion(name);
  }

  _teleportToRegion(regionName) {
    if (!this.adapter || this._refuseTeleport()) return;
    // A region of the loaded preset (a region-graph node) goes through the glue; `region_coords` (the vanilla
    // display names) is the fallback.
    const coords = this.gameConfig?.region_coords?.[regionName] ?? null;
    const ok = this._toolTeleport(coords ? { ...coords, region: null } : { region: regionName },
      () => this.adapter.teleportToRegion(regionName));
    if (!ok) {
      this._panelLog(`teleport: no coords for region "${regionName}"`);
    }
  }

  _locationTeleport() {
    if (!this.adapter) return;
    const name = this.teleportLocationSelect.value;
    if (!name) return;
    this._teleportToLocation(name);
  }

  _teleportToLocation(locationName) {
    if (!this.adapter || this._refuseTeleport()) return;
    const coords = this.gameConfig?.location_coords?.[locationName] ?? null;
    const ok = coords
      ? this._toolTeleport({ ...coords }, () => this.adapter.teleportToLocation(locationName))
      : this.adapter.teleportToLocation(locationName);
    if (!ok) {
      this._panelLog(`teleport: no coords for location "${locationName}"`);
    }
  }

  _embedSwf(width, height) {
    this.swfContainer.innerHTML = `
      <object id="${this.flashObjectId}" name="${this.flashObjectId}"
          type="application/x-shockwave-flash"
          data="${this.swfPath}" width="${width}" height="${height}">
        <param name="movie" value="${this.swfPath}" />
        <param name="quality" value="high" />
        <param name="AllowScriptAccess" value="always" />
        <div style="padding:12px;color:#e94560;">Flash Player not available. Install Basilisk + Clean Flash NPAPI, or Ruffle.</div>
      </object>
    `;
    this._stageSize = [Number(width), Number(height)];
    this._fitStage();
    if (getSlotRulesPending()) this._applyRulesPending();
  }

  _embedWasmIframe(width, height) {
    this.swfContainer.innerHTML = `
      <iframe id="${this.flashObjectId}" src="${this.wasmPath}"
          width="${width}" height="${height}"
          style="border:0;background:#000;display:block;"
          allow="autoplay"></iframe>
    `;
    this._stageSize = [Number(width), Number(height)];
    this._fitStage();
    // ⛓ sdc-frame-cover-input — a frame embedded while pending is blocked like the one it replaced.
    if (getSlotRulesPending()) this._applyRulesPending();
  }

  /**
   * Init flow for the wasm-iframe transport (SWFRecomp-recompiled
   * game page exposing __swfBridge). Differs from the real-Flash flow
   * in lifecycle, not semantics: the page loads immediately, but the
   * game — and with it the bridge callbacks — only starts on the
   * page's own ▶ Start button (a user gesture inside the iframe;
   * WebGPU/audio init consume the activation). So we wait for the
   * shim, tell the user to press Start, then wait as long as it takes
   * for the callbacks before configuring. None of the real-Flash
   * workarounds (Ruffle load, Clean Flash configure delay, host-shim
   * poll counters) apply here.
   */
  async _initializeWasm(epoch = this._initEpoch) {
    this._setStatus('loading config…');
    const gameConfig = await this._loadConfig(this.configPath);
    if (this._initStale(epoch)) return;
    this.gameConfig = gameConfig;
    this._panelLog(`config loaded: ${this.gameConfig.game} (${this.transport} transport)`);
    this._setupTeleportUI();
    this._renderGameScope();

    const [w, h] = this.gameConfig.stage_size || [480, 480];
    this._embedWasmIframe(w, h);
    // ⛓ TOUCH CONTROLS — this transport's canvas hears key events: the game's on-screen controls can drive it.
    this._touchTransport = this.transport;
    await this._refreshTouchControls();
    if (this._initStale(epoch)) return;

    // Local handle so the awaits below can detect a teardown/reinit
    // (preset switch) racing this flow — a stale flow must not touch
    // the panel or the replacement adapter.
    const adapter = new WasmBridgeAdapter({
      config: this.gameConfig,
      flashObjectId: this.flashObjectId,
      stateManager,
      dispatcher: getDispatcher(),
      eventBus: this.eventBus,
      log: (msg, cls) => this._panelLog(msg, cls),
      // ⛓ GAME SPEED — the item push keeps its latency in game ticks at every speed (`seedlingGameSpeedSettings.js`).
      pushIntervalMs: this._jsPushIntervalMs(),
      // ⛓ FIXED RESTART DELAY — the JS page boots each arrival on the tick after the crossing (`pushArrival`).
      pushArrivalNow: this.transport === 'js',
    });
    this.adapter = adapter;
    this._attachRegionGlue(adapter);

    try {
      this._setStatus('loading wasm page…');
      await adapter.waitForRuntime(30000);
      if (this._initStale(epoch, adapter)) return;
      // ⛓ RE3 (i) — the wasm save's hook goes on the frame's Module before ▶ Start (its load answers null at boot).
      if (this.transport !== 'js') {
        await this._loadWasmManifest();
        if (this._initStale(epoch, adapter)) return;
        if (this._wasmSaveCapable()) this._installWasmSave(adapter);
      }
      this._heldKeys.install();
      if (this.transport === 'js' && this._jsStart === 'click') {
        // ⛓ ▶ START — the JS page waits for its ▶ Start (the tap that unlocks the sound), as the wasm page does.
        this._setStatus('click ▶ Start in the game');
        this._panelLog('JS runtime page loaded — click ▶ Start in the game to boot it (the tap turns the sound on)');
        await this._refreshSolverWalk(this._solverWalk);
        if (this._initStale(epoch, adapter)) return;
      } else if (this.transport === 'js') {
        // ⛓ no `start=click` (an automated run): the page boots at once; its sound waits for a tap in the game.
        this._setStatus('JS runtime loaded');
        this._panelLog('JS runtime page loaded (seedlingDemo model, rectangles)');
        // ⛓ S1 — the page is up: hand it the solver mode now (the init read raced the iframe).
        await this._refreshSolverWalk(this._solverWalk);
        if (this._initStale(epoch, adapter)) return;
      } else {
        this._setStatus('click ▶ Start in the game');
        this._panelLog('wasm page loaded — click ▶ Start in the game to boot it');
      }
      // Callbacks appear only after the user starts the game, whenever that is.
      await adapter.waitForBridge(Infinity); // as long as that game is there: a detached adapter ends it
      if (this._initStale(epoch, adapter)) return;
      this._heldKeys.install();
      this._panelLog('bridge callbacks ready');
      // ⛓ U2a: ▶ Start leaves the frame's focus on its BODY (measured); the
      // game hears nothing until its canvas has it.
      this.focusGame('the game started');
    } catch (err) {
      if (this._initStale(epoch, adapter)) return;
      this._panelLog(`bridge not ready: ${err.message}`, 'error');
      this._setStatus('bridge timeout');
      return;
    }

    // Hook state reports before configure so the baseline reads that
    // follow it are seen (and suppressed) by the adapter.
    adapter.installStateHook();
    const result = adapter.configureBridge();
    this._panelLog(`configure: ${result}`);
    this._setStatus('configured');
    adapter.attach();
    setTimeout(() => {
      if (this.adapter === adapter) this._verifyWasmBridgeConfigured();
    }, 1000);

    // ⛓ BRIDGE-READY IS THE HOST'S FIRST MOMENT OF CONTROL, and it is where
    // the Seedling randomizer decides — from DATA — whether it applies.
    this._startSeedlingRandomizer(adapter).finally(() => { if (this.adapter === adapter) this._setGameUp(true); });
  }

  /**
   * ⛓⛓ **THE SEEDLING RANDOMIZER, DETECTED RATHER THAN SWITCHED ON**
   * (EDITOR INTEGRATION slice P1; plan §17.1, §17.5). ⚖ USER, 2026-08-29:
   * *every frontend feature detects from the loaded preset's DATA whether it
   * applies — no opt-in flag*.
   *
   * ⛔ THE TWO CHEAP CHECKS RUN HERE, AND NOTHING ELSE DOES. The predicate is
   * a 0-dependency module that is already in the bundle; the manifest is a
   * small JSON beside the build. Only if those pass is the HEAVY half reached,
   * and it is reached through a specifier the bundler cannot evaluate —
   * measured, a literal one inlines 87 files and 897 KB into `dist/bundle.js`
   * (see `seedlingRandomizerWiring.js`'s header for the four-build table).
   *
   * ⛔ `document.baseURI`, NOT `import.meta.url`: in the bundled build this
   * module IS `frontend/dist/bundle.js`, and a module-relative resolve would
   * look in `dist/`. The document is `frontend/index.html` either way — the
   * same base `GAMES_DIR` and friends already fetch against.
   */
  async _startSeedlingRandomizer(adapter) {
    this._apLoadRefusal = null;
    this._seedlingDelivery = null;
    this._setHeldSetEdit(null);
    // ⛓ WHAT THIS LOAD MOUNTS FROM, read before its first await — `_mountedRoomsDiffer` compares the loaded rules'.
    this._apLoadKey = this._mountKeyNow();
    this._apLoadRulesIgnored = false;
    const staticData = stateManager.getStaticData?.() ?? null;
    const flashPanel = staticData?.flash_panel ?? null;
    const transport = this.transport === 'js' ? 'js' : 'wasm';
    let manifest = null;
    // ⛓ Seedling JS J1: the JS runtime answers its capabilities itself
    // (`JS_RUNTIME_CAPABILITIES`), so the wasm manifest is not its question.
    if (transport === 'wasm') {
      try {
        manifest = await this._loadConfig(`${WASM_DIR}builds.json`);
      } catch (err) {
        this._panelLog(`ap placement: the wasm manifest could not be read — ${err.message}`, 'error');
      }
    }
    if (this.adapter !== adapter) return;
    // ⛓ seedling-p4h-beside — what the running build declares (the wasm playback reads AP chests by `apchest`).
    const runningCapabilities = manifest ? capabilitiesOf(manifest, buildNameFromWasmPath(flashPanel?.wasm)).capabilities : null;
    this._wasmBuildCapabilities = runningCapabilities ?? [];
    // ⛓ seedling-p4h-capability-plumbing — and for the model (the wasm playback engine's every run): unknown stays null.
    this._wasmModelCapabilities = Array.isArray(runningCapabilities) ? [...runningCapabilities] : null;

    /**
     * ⛓⛓ SLICE G — ASKED AGAIN AT BRIDGE-READY. A rules load that lands while a game is still booting (an adapter,
     * but no AP load yet: `_mountedRoomsDiffer`'s "it will read these") is not re-mounted, so the init's own question
     * was asked of the PREVIOUS rules. If the rules this load reads are a custom set, the game that booted is the
     * original one: it is stopped, and the panel stays empty and says why (measured: CI seedling-js, the row after
     * the same-wiring switch).
     */
    const customSet = await this._customSetRefusal();
    if (this.adapter !== adapter) return;
    if (customSet) {
      this._teardownForReinit();
      this.isInitialized = true;
      this._showCustomSetRefusal(customSet);
      return;
    }

    /**
     * ⛓ THE FIFTH FACT, READ HERE (seedling generated G2): does the world
     * carry GENERATED Seedling rooms? The census is a pass over the rules the
     * panel already holds, so the cheap call can DECIDE the generated arm — its
     * `divert` — before anything heavy is fetched. ⛔ The raw rules, never the
     * event wrapper (T4, trap 1405).
     */
    const rawRules = rulesOfRawPayload(getLastRawJsonData?.());
    // The loaded slot: a room's server-built rules key their sidecars under the ROOM slot, not '1'.
    const generated = generatedRoomCensus(rawRules, staticData?.playerId);
    // ⛓ J3 — on the JS runtime the cheap call is also asked about real rooms:
    // their (atlas) arm is the runtime's too, and stays an open question here.
    const atlas = transport === 'js'
      ? { atlas: { rooms: atlasRoomRegions(rawRules, staticData?.playerId).map((r) => r.region) } } : {};
    const cheap = seedlingRandomizerEligibility({ flashPanel, transport, manifest, generated, ...atlas });
    if (cheap.verdict === 'ineligible') {
      // ⛓ ONE LINE, AND IT NAMES THE CHECK. "Nothing happened" with no reason
      // is the shape a data-driven feature fails in.
      this._panelLog(`ap placement: not applicable — ${cheap.why}`);
      this._apLoadRefusal = cheap.why;
      // ⛓ Refused on the WIRING (the transport, the build): the same wiring refuses every rules load the same way,
      // so no same-wiring rules change re-mounts this game (a non-Seedling flash game keeps running).
      this._apLoadRulesIgnored = cheap.failed === 'transport' || cheap.failed === 'capability';
      this._refuseEntranceShuffle(rawRules, staticData?.playerId, cheap.why);
      return;
    }

    const overlay = this._seedlingOverlay();
    // ⛓ SHOWN BEFORE THE DOWNLOAD (⚖ the maintainer 2026-12-28): the wiring is fetched only now, and until it is in and its
    // rooms are mounted the game behind is the ORIGINAL map, which takes no input. An error that stays up keeps both.
    overlay.show();
    overlay.setText('preparing randomized rooms…');
    overlay.blockKeys(true);
    try {
      const tried = wiringRetry;
      const wiringUrl = new URL(
        `modules/flashPanel/seedlingRandomizerWiring.js${tried ? `?retry=${tried}` : ''}`, document.baseURI).href;
      const wiring = await import(/* @vite-ignore */ wiringUrl).catch((err) => { wiringRetry = tried + 1; throw err; });
      if (this.adapter !== adapter) { overlay.remove(); return; }

      /**
       * ⛔ `region_atlas` IS NOT IN THE STATIC-DATA SURFACE.
       * `statePersistence.js:974-1000` enumerates the keys the worker posts and
       * it is not among them, so the map document a preset NAMES is read from
       * the raw payload — the documented catch-up path for raw-rules-only
       * fields (`stateManager/index.js:131-137`, which names `preset_sidecars`
       * for the same reason). ⛓ IMPORTED STATICALLY, beside the proxy it comes
       * from: reached through a computed URL it would be a SECOND instance of
       * that module in the bundled build, whose `lastRawJsonPayload` is null.
       * ⛔ And that payload is the EVENT WRAPPER: the rules are its
       * `rawJsonData` (T4, trap 1405 — handed whole, every preset got the
       * default map).
       */
      // ⛓ THE ARM IS THE DIVERTING CHECK'S: a generated world never reaches
      // the vanilla load (its (iii) would refuse it by count), and a vanilla
      // world never reaches the assembler. Both return the same shape.
      const generatedArm = cheap.arm === RANDOMIZER_ARMS.GENERATED;
      if (generatedArm) {
        this._panelLog('ap placement: the GENERATED arm — '
          + `${cheap.checks.find((c) => c.id === 'generated')?.why ?? ''}`);
      }
      // ⛓ B5 — the load is current while the adapter AND the mount key it read are still the panel's.
      const loadKey = this._apLoadKey;
      let lost = false;
      const loaded = await (generatedArm ? wiring.loadSeedlingGenerated : wiring.loadSeedlingRandomizer)({
        flashPanel,
        manifest,
        transport,
        rawRules,
        locations: staticData?.locations,
        playerId: staticData?.playerId,
        gameConfig: this.gameConfig,
        baseUrl: document.baseURI,
        fetchJson: (url) => this._loadConfig(url).catch((err) => { lost = true; throw err; }),
        log: (msg, cls) => this._panelLog(msg, cls),
        levelSets: levelSetCache,
        atlases: atlasCache,
        library: () => this._levelSetLibrary(),
        isCurrent: () => this.adapter === adapter && this._apLoadKey === loadKey,
      });
      if (this.adapter !== adapter) { overlay.remove(); return; }
      if (loaded.stale) { this._panelLog(`ap placement: ${loaded.why}`); overlay.remove(); return; }
      // the data files are part of the download: a load that stopped after losing one failed
      if (!loaded.eligibility?.eligible && lost) throw new Error(loaded.why);
      if (!loaded.eligibility?.eligible) {
        this._panelLog(`ap placement: not applicable — ${loaded.why}`);
        // ⛓ VANILLA MAP — the Playback Bot's controllers refuse by THIS reason rather than wait for a map.
        this._apLoadRefusal = loaded.why;
        if (!this._refuseEntranceShuffle(rawRules, staticData?.playerId, loaded.why, overlay)) overlay.remove();
        return;
      }
      // ⛓ Seedling JS J2 — the assembly report is the Playback Bot's name → cell map.
      this._seedlingGenReport = generatedArm ? (loaded.report ?? null) : null;
      // ⛓ WG — and the assembled SET is the wasm playback engine's level source (the rooms as mounted).
      this._seedlingGenSet = generatedArm ? (loaded.set ?? null) : null;
      // ⛓ J3 — the atlas arm's bound table and the rules' own real-room payloads; ⛓ VANILLA MAP — or the
      // vanilla arm's own table, each entity read off the set it DELIVERED (`realRoomPlaybackMap`) — on
      // either runtime (⛓ §5.18: the JS page takes the vanilla delivery too; the map is arm-keyed).
      this._seedlingAtlas = realRoomPlaybackMap(loaded, rawRules, { playerId: staticData?.playerId });
      // ⛓ VANILLA MAP — the REAL rooms the game plays when an arm delivered them (the vanilla rewrite; an
      // atlas arm's retag): the wasm playback engine stages these, not the map document.
      this._seedlingRealSet = !generatedArm ? (loaded.set ?? null) : null;
      // ⛓ THE DELIVERED ROOMS FIRST — the delivery this load arms (null on an arm that only binds): the JS
      // runtime's walks wait until the page plays its set (`SeedlingPlaybackController._deliveredSetGate`).
      this._seedlingDelivery = loaded.delivery ?? null;
      // ⛓ And they decide where a door puts the player (`_applyReturnSpawns`): before the load's reset asks.
      this._applyReturnSpawns();
      // ⛓ S4 — a HELD custom set's rooms were delivered: Edit ▸ is offered for the room the game is in.
      this._setHeldSetEdit(loaded.assets?.recordSet?.held ?? null, { body: loaded.heldSet ?? null });

      const glue = getSeedlingRegionGlue();
      if (!glue) {
        this._panelLog('ap placement: no region glue to hand the delivery to', 'error');
        const why = 'no region glue to hand the delivery to';
        if (!this._refuseEntranceShuffle(rawRules, staticData?.playerId, why, overlay)) overlay.remove();
        return;
      }
      // ⛓ Stashed so a gate can read the whole step log — the reset's
      // before/after world, its wait in ms, the delivery's chunk count. A
      // browser row that could only see the END state cannot tell a reset that
      // landed from a world that was already there.
      // ⛓ RE3 (i) — the wasm save's switch and room are read NOW: nothing between its reload and deliver() may await.
      const wasmSave = this.transport !== 'js' ? await this._prepareWasmSave(adapter) : null;
      if (this.adapter !== adapter) return;
      this._apLoadResult = await wiring.runSeedlingRandomizerLoad({
        loaded,
        glue,
        ...(wasmSave ? { beforeDeliver: () => wasmSave.beforeDeliver(), afterDeliver: () => wasmSave.afterDeliver() } : {}),
        teleport: (t) => adapter.teleport(t),
        // ⛔ THE ADAPTER'S, NOT A CAPTURED `game` (maze-lab arms F-b / §17.1
        // F2). This was `const g = adapter._getFlash()` above and `g[name](arg)`
        // here — one capture, held across every step of a load that can outlive
        // an iframe reload, and a raw TypeError for a verb the build does not
        // have. `adapter.bot` re-reads the callback table per call and answers
        // null for a missing verb, which is what the delivery names.
        bot: (name, arg) => adapter.bot(name, arg),
        overlay,
        log: (msg, cls) => this._panelLog(msg, cls),
      });
      // ⛓ A refused delivery leaves the game on its built-in map: the doors land as that map says.
      if (this.adapter === adapter && this._apLoadResult?.ok === false) this._applyReturnSpawns();
      // ⛓ RE2 — the rooms are mounted (a mount clears the JS save) and the player is at the start: this room's save.
      if (this.adapter === adapter && this.transport === 'js' && this._apLoadResult?.ok) await this._bindJsSave(adapter, glue);
      // ⛓ seedling-checkpoints-panel (S3) — and the room's checkpoint recorder (JS only; never applies anything)
      if (this.adapter === adapter && this.transport === 'js' && this._apLoadResult?.ok) await this._bindCheckpoints(adapter, glue);
    } catch (err) {
      this._panelLog(`ap placement: ${err.message}`, 'error');
      this._apLoadRefusal = `the load threw: ${err.message}`;
      const shuffleRefusal = entranceShuffleRefusal(rawRules, staticData?.playerId, err.message);
      if (shuffleRefusal) this._panelLog(shuffleRefusal, 'error');
      const text = shuffleRefusal ?? `the randomized rooms could not be prepared — ${err.message}`;
      overlay.setText(`${text}${/[.!?]$/.test(text) ? '' : '.'} Reloading the page may help.`, 'error');
      log('error', '[flashPanelUI] seedling randomizer load failed', err);
    } finally {
      // ⛓ THE SAFETY NET, NOT THE MECHANISM. `runSeedlingRandomizerLoad` hides
      // the overlay on every path it owns; this catches the paths it does not
      // reach at all (a throw, a teardown mid-flight), because an overlay left
      // up covers the game forever.
      // ⛓ AN ERROR THAT STAYS UP (⚖ the maintainer 2026-12-28) keeps the game without input, and any world loaded next, the
      // same one too, is a new try; not once the cover had gone: that game is playing.
      if (!overlay.sticky || overlay.element.style.display === 'none') overlay.blockKeys(false);
      else if (this.adapter === adapter) this._loadErrorShown = true;
      overlay.detachSafetyNet();
    }
  }

  /**
   * ⛓⛓ RE2 — BIND THE JS PAGE TO ITS ROOM'S SAVE (`seedlingJsSave.js`). The room is `_apLoadKey`, the mount key this
   * load read. A stored save is restored into the page's core (the player stays at the start: ⚖ the maintainer, "Progress now,
   * position next"), and the glue's event load read runs again at once, so the restored clears collect their events.
   * The binding writes on every change the core announces, and is flushed and dropped with the adapter.
   * ⛓ USE THE SAVE — only when `flashPanel.seedlingJsSave` is on (default OFF): off binds nothing (no read, no write)
   * and says so in the log once.
   */
  async _bindJsSave(adapter, glue) {
    this._unbindJsSave();
    const runtime = this._jsSaveRuntime(adapter);
    if (!runtime || typeof this._apLoadKey !== 'string') return;
    const roomKey = this._apLoadKey;
    const on = await this._readJsSaveSetting();
    this._jsSaveOn = on;
    // the setting read awaited: a teardown or a new load since then owns the binding now
    if (this.adapter !== adapter || this._apLoadKey !== roomKey) return;
    const bound = this._jsSaveController().load({ on, runtime, roomKey });
    if (bound?.restored?.ok) glue?.syncEventsFromGame?.();
    if (bound && !this._jsSavePageHide && typeof window !== 'undefined') {
      this._jsSavePageHide = () => this._jsSaveCtl?.binding?.flush();
      window.addEventListener('pagehide', this._jsSavePageHide);
    }
  }

  /** The JS page's core, or null (not the JS runtime, no page, no save API). */
  _jsSaveRuntime(adapter = this.adapter) {
    let runtime = null;
    try { runtime = adapter?._getWin?.()?.__seedlingJsRuntime ?? null; } catch { runtime = null; }
    return runtime?.exportSave ? runtime : null;
  }

  _jsSaveController() {
    this._jsSaveCtl ??= createJsSaveController({ log: (msg, cls) => this._panelLog(msg, cls) });
    return this._jsSaveCtl;
  }

  async _readJsSaveSetting() {
    try { return (await settingsManager.getSetting(JS_SAVE_SETTING_KEY, JS_SAVE_DEFAULT)) === true; } catch { return JS_SAVE_DEFAULT; }
  }

  /** Are rules loaded at all (else there is no room whose save the Clear button could name)? */
  _rulesLoaded() {
    return !!rulesOfRawPayload(getLastRawJsonData?.());
  }

  // ── ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan) — THE CHECKPOINTS ─────────────────────────
  // The recorder (`seedlingCheckpointRecorder.js`) is bound at each AP load of the JS runtime, for the room `_apLoadKey`;
  // ⛓ seedling-checkpoints-idb: the store keeps the room's RUNS in IndexedDB (`seedlingCheckpointIdb.js`), and the
  // recorder READS them as it is bound (the read-on-load: every AP load, so a reloaded page lists them as soon as the
  // world is loaded again), writing nothing until that read has landed. The section shows them. Nothing here applies
  // a checkpoint by itself: only `resumeCheckpoint` (a row's Resume button) resumes one, through S2's
  // `resumeSeedlingCheckpoint`.

  async _readCheckpointsSetting() {
    try { this._ckptRecordOn = (await settingsManager.getSetting(CHECKPOINTS_SETTING_KEY, CHECKPOINTS_DEFAULT)) === true; } catch { this._ckptRecordOn = CHECKPOINTS_DEFAULT; }
    // ⛓ seedling-checkpoints-limits — the runs / rooms limits (not an integer ≥ 0 → the default, never 0 = no limit)
    const limit = async (key) => {
      try { return readLimit(await settingsManager.getSetting(key, CHECKPOINTS_LIMIT_DEFAULT)); } catch { return CHECKPOINTS_LIMIT_DEFAULT; }
    };
    this._ckptLimits = { runs: await limit(CHECKPOINTS_RUNS_KEPT_KEY), rooms: await limit(CHECKPOINTS_ROOMS_KEPT_KEY) };
    return this._ckptRecordOn;
  }

  /** `levelRun.digestOfText(canonicalDigestText(…))`, loaded by a document URL (⛔ never a static import: the bundle). */
  async _checkpointDigest(identity) {
    this._levelRunModule ??= import(/* @vite-ignore */ new URL('modules/seedlingDemo/levelRun.js', document.baseURI).href);
    const { canonicalDigestText, digestOfText } = await this._levelRunModule;
    return digestOfText(canonicalDigestText(identity));
  }

  async _playbackBot() {
    try { const p = (await import('../playbackBot/index.js')).getActivePanel?.() ?? null; return p?.getBot?.() ?? null; } catch { return null; }
  }

  async _bindCheckpoints(adapter, glue) {
    this._unbindCheckpoints();
    const runtime = jsRuntimeOf({ adapter });
    const mountKey = this._apLoadKey;
    if (!runtime?.exportCheckpoint || !glue || typeof mountKey !== 'string') return;
    await this._readCheckpointsSetting();
    const botModule = await import('../playbackBot/index.js').catch(() => null);
    if (this.adapter !== adapter || this._apLoadKey !== mountKey) return;
    const store = createCheckpointStore({ mountKey, report: reportStorageWriteFailure, log: (m, c) => this._panelLog(m, c) });
    this._ckptRecorder = createCheckpointRecorder({
      runtime, glue, mountKey, store,
      getSnapshot: () => stateManager.getLatestStateSnapshot?.() ?? null,
      readRegion: () => { try { return getGameStateSingleton()?.getCurrentRegion?.() ?? null; } catch { return null; } },
      getBot: () => botModule?.getActivePanel?.()?.getBot?.() ?? null, // the bot, not its panel wrapper
      digestOf: (identity) => this._checkpointDigest(identity),
      enabled: () => this._ckptRecordOn !== false,
      facts: {
        sphere: () => { const s = peekSphereStateSingleton()?.getCurrentSphere?.(); return s ? { integerSphere: s.integerSphere ?? null, fractionalSphere: s.fractionalSphere ?? null } : null; },
        totalChecks: () => { const l = stateManager.getStaticData?.()?.locations; return l instanceof Map ? l.size : (l ? Object.keys(l).length : null); },
        build: () => getBuildInfo().commit ?? 'unbundled',
      },
      onChange: () => this._renderCheckpoints(),
      limits: () => this._ckptLimits ?? { runs: CHECKPOINTS_LIMIT_DEFAULT, rooms: CHECKPOINTS_LIMIT_DEFAULT },
      onNote: (note) => this._renderCheckpoints(note),
      log: (m, c) => this._panelLog(m, c),
    });
    this._renderCheckpoints();
  }

  _unbindCheckpoints() {
    this._ckptRecorder?.dispose();
    this._ckptRecorder = null;
    this._renderCheckpoints();
  }

  /** The recorder bound to the room playing (null on wasm, or before the AP load) — read by the in-app rows. */
  get checkpointRecorder() { return this._ckptRecorder ?? null; }

  _checkpointsSupport() {
    if (this.transport !== 'js') return { supported: false, why: 'JS runtime only — checkpoints are recorded and resumed on the JS runtime (wasm later)' };
    if (!this._ckptRecorder) return { supported: false, why: 'the game has not loaded its rooms yet (no AP load): nothing is recorded' };
    return { supported: true };
  }

  _renderCheckpoints(message) {
    if (!this._ckptSection) return;
    const s = this._checkpointsSupport();
    this._ckptSection.render({ ...s, state: this._ckptRecorder?.state() ?? null, busy: this._ckptBusy === true, message,
      resumeWhy: this._teleportsOffWhy() });
  }

  /**
   * ⛓ RESUME #k — stop AND reset the walk first (the bot's `stop` only pauses: the page stays `walking`, which S2
   * refuses as in flight), then S2's `resumeSeedlingCheckpoint`, then (ticked) the Playback Bot's Play, only after
   * `ok: true`. A refusal is shown by its reason and changes nothing more. Returns S2's result (or a refusal).
   * `run` = the run's id (default: the newest run). The resumed walk records into a NEW run that starts with that run's
   * #1…#k; the run resumed from is not touched (⚖ Q1 "Keep both").
   */
  /**
   * The resume moved the player: the path becomes the way to the last of `records`. False when none is known; the path stays then.
   * Loop mode can have gone on while the resume was under way: the path is the queue then, and stays as it is.
   */
  _leadPathTo(records) {
    const gameState = getGameStateSingleton();
    if (gameState.isLoopModeActive) return true;
    const h = { gameState, stateManager, pathFinder: new PathFinder(stateManager) };
    const warehouse = centralRegistry.getPublicFunction('procgenPlayer', 'getWarehouse')?.();
    const worldOf = (region) => warehouse?.get?.(region)?.world;
    const steps = wayToCheckpoint(records, {
      start: primaryStartRegion(h),
      home: centralRegistry.getPublicFunction('procgenPlayer', 'getResolvedStartRegion')?.() ?? null,
      exitsOf: (region) => stateManager.getStaticData()?.regions?.get(region)?.exits ?? [],
      landsAt: (region, name) => worldOf(region)?.exits?.get(name)?.targetExitId ?? null,
      levelOf: (region) => worldOf(region)?.level ?? region,
      wayBetween: (from, to) => planWay(h, from, to)?.steps ?? null,
    });
    if (!steps || (steps.at(-1)?.targetRegion ?? gameState.getCurrentRegion()) !== gameState.getCurrentRegion()) return false;
    gameState.replacePath(steps);
    return true;
  }

  async resumeCheckpoint(k, { play = true, run } = {}) {
    const refuse = (reason, step = 'panel') => {
      this._renderCheckpoints(`Resume refused: ${reason}`);
      if (this.rootElement) this.rootElement.dataset.checkpointResume = 'refused';
      return { ok: false, reason, step };
    };
    // Before the bot is stopped or a check is sent: a resume moves the player and checks for nothing.
    const off = this._teleportsOffWhy();
    if (off) return refuse(off);
    const s = this._checkpointsSupport();
    if (!s.supported) return refuse(s.why);
    if (this._ckptBusy) return refuse('a resume is already running');
    const rec = this._ckptRecorder;
    const fromRun = run === undefined ? (rec.runs[0] ?? null) : (rec.runs.find((r) => r.id === run) ?? null);
    if (!fromRun) return refuse(run === undefined ? 'there are no checkpoints' : `there is no run ${run}`);
    const entry = fromRun.entries[k - 1];
    if (!entry) return refuse(`there is no checkpoint #${k}`);
    this._ckptBusy = true;
    this.rootElement.dataset.checkpointResume = 'running';
    this._renderCheckpoints(`Resuming #${k}…`);
    let result;
    try {
      const bot = await this._playbackBot();
      const runtime = jsRuntimeOf(this);
      const glue = getSeedlingRegionGlue();
      try { bot?.stop?.(); } catch { /* the resume names a walk left in flight */ }
      try { bot?.reset?.(); } catch { /* idem */ }
      try { runtime?.playback?.reset?.(); } catch { /* idem */ }
      const t0 = Date.now();
      while (Date.now() - t0 < CHECKPOINT_STOP_SETTLE_MS
        && (glue?.isBotWalking?.() === true || ['walking', 'waiting'].includes(runtime?.playback?.state))) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 50));
      }
      rec.beginResume();
      try { result = await resumeSeedlingCheckpoint(this, entry.record); } catch (err) { result = { ok: false, reason: `the resume threw: ${err.message}`, step: 'threw' }; }
      if (!result.ok) {
        rec.abortResume();
        this._ckptBusy = false;
        return refuse(result.reason, result.step);
      }
      rec.markResumed(k, result, fromRun.id);
      this.rootElement.dataset.checkpointResume = 'resumed';
      this._ckptBusy = false;
      let led = false;
      try { led = this._leadPathTo(fromRun.entries.slice(0, k).map((e) => e.record)); } catch (err) {
        console.warn(`[flash panel] resumed #${k}, but the path could not be worked out: ${err.message}`); // a record that isn't whole; Play goes on
      }
      this._renderCheckpoints(`Resumed #${k}${play ? ' — Play pressed in the Playback Bot' : ''}${led ? '' : `\n${NO_WAY_TO_CHECKPOINT}`}`);
      if (play && bot?.play) await bot.play();
      return result;
    } finally {
      this._ckptBusy = false;
      this._renderCheckpoints();
    }
  }

  /** One run (`runId`, default the newest) as the export file's JSON text (the S3 file format), or null. */
  exportCheckpoints(runId) {
    const rec = this._ckptRecorder;
    if (!rec || typeof this._apLoadKey !== 'string') return null;
    const run = runId === undefined || Number.isNaN(runId) ? rec.runs[0] : rec.runs.find((r) => r.id === runId);
    if (!run) return null;
    return JSON.stringify(packCheckpointSet(run.entries, this._apLoadKey), null, 1);
  }

  _downloadCheckpoints(runId) {
    const text = this.exportCheckpoints(runId);
    if (!text) { this._renderCheckpoints('Export: nothing to export'); return; }
    const n = JSON.parse(text).entries.length;
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `seedling-checkpoints-${n}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this._renderCheckpoints(`Exported ${n} checkpoint(s)`);
  }

  /** Add the file's set as a NEW run (nothing is replaced), every record validated first; a refusal changes nothing. */
  importCheckpoints(text) {
    const rec = this._ckptRecorder;
    if (!rec) {
      const why = this._checkpointsSupport().why;
      this._renderCheckpoints(`Import refused: ${why}`);
      return { ok: false, reason: why };
    }
    const r = unpackCheckpointSet(text, this._apLoadKey);
    if (!r.ok) { this._renderCheckpoints(`Import refused: ${r.reason}`); return r; }
    const run = rec.addRun(r.entries);
    this._renderCheckpoints(`Imported ${r.entries.length} checkpoint(s) as a new run`);
    return { ok: true, count: r.entries.length, run: run.id };
  }

  /** Clear this room's checkpoints: EVERY run of the room, nothing else (another room's runs, the RE2 save). */
  async clearCheckpoints() {
    const rec = this._ckptRecorder;
    if (!rec) return { removed: false, reason: this._checkpointsSupport().why };
    const r = await rec.clear();
    this._renderCheckpoints(r.removed ? `Cleared this room's checkpoints (${r.runs} run(s))` : 'This room had no checkpoints to clear');
    return r;
  }

  /** The live binding (null when the save is off or nothing is loaded) — read by the in-app rows. */
  get _jsSave() {
    return this._jsSaveCtl?.binding ?? null;
  }

  _unbindJsSave() {
    this._jsSaveCtl?.dispose();
  }

  /**
   * ⛓ USE THE SAVE — the setting moved mid-run. ON: bind WRITE-ONLY from now on, if this panel has a JS room loaded
   * (the stored save is read at the next AP load, never mid-run). OFF: unbind, writing nothing further. Only a change
   * of the value acts (`_jsSaveOn` = the value last applied; undefined until the first AP load reads it).
   */
  async _onJsSaveSettingChanged() {
    const on = await this._readJsSaveSetting();
    // only a CHANGE acts: a broadcast of every setting (`*`) must not re-arm a binding the Clear button stopped
    if (on === this._jsSaveOn) return;
    this._jsSaveOn = on;
    // ⛓ RE3 (i) — the same switch drives the wasm save (on: write-only once the set is mounted; off: no more writes)
    if (on) this._wasmSaveCtl?.turnOn(); else this._wasmSaveCtl?.turnOff();
    const ctl = this._jsSaveController();
    if (!on) { ctl.turnOff(); return; }
    if (ctl.binding || this.transport !== 'js' || !this._apLoadResult?.ok || typeof this._apLoadKey !== 'string') return;
    const runtime = this._jsSaveRuntime();
    if (!runtime) return;
    ctl.turnOn({ runtime, roomKey: this._apLoadKey });
    if (!this._jsSavePageHide && typeof window !== 'undefined') {
      this._jsSavePageHide = () => this._jsSaveCtl?.binding?.flush();
      window.addEventListener('pagehide', this._jsSavePageHide);
    }
  }

  /**
   * ⛓⛓ RE3 (i) — THE WASM RUNTIME'S SAVE (`seedlingWasmSave.js`). One controller per panel; `_installWasmSave` puts its
   * hook on the frame's `Module` before ▶ Start, and listens for the bridge's reports (a debounced flush) and the page
   * hiding. A build with no hook exports (p4g, rc1) gets none of it, by name, without a throw.
   */
  _wasmSaveController() {
    this._wasmSaveCtl ??= createWasmSaveController({ log: (msg, cls) => this._panelLog(msg, cls) });
    return this._wasmSaveCtl;
  }

  _installWasmSave(adapter) {
    const ctl = this._wasmSaveController();
    let Module = null;
    try { Module = adapter?._getWin?.()?.Module ?? null; } catch { Module = null; }
    if (!ctl.install(Module)) return;
    this._wasmSaveOffReport = adapter.addStateListener?.(() => ctl.noteChange()) ?? null;
    if (!this._wasmSavePageHide && typeof window !== 'undefined') {
      this._wasmSavePageHide = () => this._wasmSaveCtl?.flushNow();
      this._wasmSaveHidden = () => { if (document.visibilityState === 'hidden') this._wasmSaveCtl?.flushNow(); };
      window.addEventListener('pagehide', this._wasmSavePageHide);
      document.addEventListener('visibilitychange', this._wasmSaveHidden);
    }
  }

  /** At the AP load, before the wiring: the switch and the room. Null when this build has no hook. */
  async _prepareWasmSave(adapter) {
    const ctl = this._wasmSaveCtl;
    if (!ctl?.supported || typeof this._apLoadKey !== 'string') return null;
    const roomKey = this._apLoadKey;
    const on = await this._readJsSaveSetting();
    if (this.adapter !== adapter || this._apLoadKey !== roomKey) return null;
    this._jsSaveOn = on;
    ctl.prepareLoad({ on, roomKey });
    return ctl;
  }

  _disposeWasmSave() {
    this._wasmSaveCtl?.dispose();
    this._wasmSaveOffReport?.();
    this._wasmSaveOffReport = null;
    if (this._wasmSavePageHide && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this._wasmSavePageHide);
      document.removeEventListener('visibilitychange', this._wasmSaveHidden);
    }
    this._wasmSavePageHide = null;
    this._wasmSaveHidden = null;
  }

  /**
   * ⛓ USE THE SAVE / CLEAR — the "Clear this room's save" button. THIS ROOM is the one the loaded rules mount
   * (`_mountKeyNow`: the room playing, or the one the next load will mount); only its key is removed. A binding to it
   * is stopped without writing (`createJsSaveController().clear`). Works with the save on or off. The panel log says
   * what was removed, and the root's `data-js-save-clear` / `data-js-save-cleared-at` say it for a tutorial step.
   */
  clearJsSave() {
    let result;
    if (!this._rulesLoaded()) {
      this._panelLog('[js save] no rules are loaded, so there is no room whose save to clear');
      result = { removed: false, none: 'no-rules' };
    } else {
      const roomKey = this._mountKeyNow();
      result = this._jsSaveController().clear(roomKey);
      // ⛓ RE3 (i) — the same button clears the room's wasm save (`seedlingWasmSave_<hash>`, its own key)
      const wasm = this._wasmSaveController().clear(roomKey);
      result = { ...result, wasm, removed: result.removed || wasm.removed, error: result.error ?? wasm.error };
    }
    if (this.rootElement) {
      this.rootElement.dataset.jsSaveClear = result.error ? 'error' : (result.removed ? 'removed' : 'none');
      this.rootElement.dataset.jsSaveClearedAt = String(Date.now());
    }
    return result;
  }

  async _readRuffleSaveSetting() {
    try {
      return (await settingsManager.getSetting(RUFFLE_SAVE_SETTING_KEY, RUFFLE_SAVE_DEFAULT)) === true;
    } catch {
      return RUFFLE_SAVE_DEFAULT;
    }
  }

  /** This page's Ruffle save key for the loaded SWF, or null (no SWF, or not Seedling: `shrumsave` is Seedling's). */
  _ruffleSaveKeyNow() {
    if (!this.swfPath || !this.configPath?.endsWith?.(`/${JS_RUNTIME_CONFIG}`)) return null;
    return ruffleSaveKey(this.swfPath, typeof document !== 'undefined' ? document.baseURI : undefined);
  }

  /**
   * ⛓ USE THE SAVE (Flash) — before the SWF is embedded (`seedlingRuffleSave.js` has the mechanism and the
   * measurements). OFF: the stored save is set aside, the game starts with none. ON: a save set aside comes back;
   * with none set aside nothing is touched. Native Flash keeps its own files: the switch cannot reach them.
   */
  _prepareRuffleSave(on) {
    this._ruffleSaveRun = null;
    const key = this._ruffleSaveKeyNow();
    if (!key) return null;
    if (hasFlashPlayer()) {
      this._panelLog('[flash save] a native Flash Player plays the game: it keeps its own save files, which "Use the save" does not reach');
      return null;
    }
    const result = prepareRuffleSave({ on, key, storage: this._ruffleSaveStorage, log: (msg, cls) => this._panelLog(msg, cls) });
    this._ruffleSaveRun = { key, on };
    if (this.rootElement) this.rootElement.dataset.ruffleSave = `${on ? 'on' : 'off'}:${result.action}`;
    if (!this._ruffleSavePageHide && typeof window !== 'undefined') {
      // a courtesy: Ruffle's own unload write may come after this, and the next boot throws that away
      this._ruffleSavePageHide = () => this._endRuffleSaveRun({ keepRun: true });
      window.addEventListener('pagehide', this._ruffleSavePageHide);
    }
    return result;
  }

  /** The player was removed: an OFF run's save is thrown away now (the next boot would do it anyway). */
  _endRuffleSaveRun({ keepRun = false } = {}) {
    const run = this._ruffleSaveRun;
    if (!keepRun) this._ruffleSaveRun = null;
    if (!run) return false;
    return endRuffleSaveRun({ key: run.key, storage: this._ruffleSaveStorage });
  }

  /** ⛓ USE THE SAVE (Flash) — a change acts at the game's next load; a running game is told so. */
  _onRuffleSaveSettingChanged(value) {
    const run = this._ruffleSaveRun;
    if (!run || (value === true) === run.on) return;
    this._panelLog(`[flash save] "Use the save" is now ${value === true ? 'on' : 'off'}: it takes effect at the game's next load `
      + `(this run keeps the save ${run.on ? 'on' : 'off'})`);
  }

  /**
   * ⛓ USE THE SAVE / CLEAR (Flash) — the "Clear the Flash save" button: removes this page's `…/shrumsave` key and
   * its aside key, nothing else (`clearRuffleSave`). A running game's later writes are thrown away at the next load.
   * Works with the save on or off. The root's `data-ruffle-save-clear` / `data-ruffle-save-cleared-at` say it for a
   * tutorial step.
   */
  clearRuffleSave() {
    const key = this._ruffleSaveKeyNow();
    const live = !!this._ruffleSaveRun && this._ruffleSaveRun.key === key;
    const result = clearRuffleSave({ key, live, storage: this._ruffleSaveStorage, log: (msg, cls) => this._panelLog(msg, cls) });
    if (this.rootElement) {
      this.rootElement.dataset.ruffleSaveClear = result.error ? 'error' : (result.removed ? 'removed' : 'none');
      this.rootElement.dataset.ruffleSaveClearedAt = String(Date.now());
    }
    return result;
  }

  /**
   * ⛓⛓ ER E5 — A SHUFFLED WORLD LEFT ON VANILLA ROOMS IS REFUSED BY NAME. Every path of the randomized load
   * that ends WITHOUT delivering rooms calls this: when the loaded world places entrances, the game's own
   * stairs lead where vanilla says and the world's logic says otherwise, so the panel says so in its log and
   * on a STICKY overlay over the game (the load's own `overlay`, or a new one when it had none yet), under which
   * the game takes no input until a world is loaded again. A world that places
   * no entrance is untouched: nothing is logged and no overlay is made.
   */
  _refuseEntranceShuffle(rawRules, playerId, why, overlay = null) {
    const refusal = entranceShuffleRefusal(rawRules, playerId, why);
    if (!refusal) return false;
    this._panelLog(refusal, 'error');
    this._apLoadRefusal = refusal;
    const cover = overlay ?? this._seedlingOverlay();
    cover.show();
    cover.setText(refusal, 'error');
    cover.blockKeys(true);
    this._loadErrorShown = true;
    return true;
  }

  /** Paint the readout. Hidden until the first find, so a preset with no
   *  Archipelago placement shows no empty box. */
  _renderApFound() {
    if (!this.apFoundElement) return;
    this.apFoundElement.style.display = this._apFoundReadout.found > 0 ? 'block' : 'none';
    this.apFoundHeadline.textContent = this._apFoundReadout.headline();
    this.apFoundRows.textContent = this._apFoundReadout.lines().join('\n');
  }

  /**
   * The loading overlay, over the game and inside the embed — so
   * `_teardown`'s `swfContainer.innerHTML = ''` takes it with the iframe and a
   * REMOUNTED panel cannot inherit the old mount's element.
   *
   * ⚠ `pointer-events: none` ON THE IFRAME is what keeps the mouse out of the
   * game while it is up; the KEYBOARD is a different question and is measured
   * on the real page in P1-e rather than assumed here (a focused iframe keeps
   * receiving key events whatever the parent document does with pointers).
   */
  _seedlingOverlay() {
    const el = document.createElement('div');
    el.className = 'flash-panel-ap-overlay';
    el.style.cssText = `
      position: absolute; inset: 0; display: none; z-index: 5;
      align-items: center; justify-content: center; text-align: center;
      background: rgba(10,10,10,0.88); color: #e0e0e0;
      font-family: monospace; font-size: 12px; padding: 12px; box-sizing: border-box;
    `;
    this.swfContainer.appendChild(el);
    const iframe = () => document.getElementById(this.flashObjectId);
    let game = null; // the game this cover was shown over
    // The player's cover's own guard: whatever has the focus, no keydown reaches the game (a touch button's neither).
    const blockKeys = (on) => setGameCovered(el, game, on, () => {});
    const release = () => {
      blockKeys(false);
      const f = iframe();
      // another world's game is there by now, maybe under its own cover: not this one's to give input to
      if (!f || (game && f !== game)) return;
      f.style.pointerEvents = '';
      // ⛓ T2b U2a: the CANVAS, not the frame element — focusing the frame alone
      // leaves the game deaf (measured).
      this.focusGame('the loading overlay closed');
    };
    /**
     * ⛓ STICKY IS A STATE, NOT A TIMER. A refusal leaves the message up
     * because the game behind is a DIFFERENT one than the one AP
     * generated and the player needs to be told; hiding it after N seconds would be a
     * sleep pretending to be a decision. `hide()` clears it, so a later
     * success takes the overlay down normally.
     */
    let sticky = false;
    return {
      element: el,
      get sticky() { return sticky; },
      show: () => {
        el.style.display = 'flex';
        game = iframe();
        if (game) game.style.pointerEvents = 'none';
        el.setAttribute('tabindex', '-1');
        try { el.focus({ preventScroll: true }); } catch { /* focus is best-effort */ }
      },
      setText: (text, cls) => {
        el.textContent = text;
        el.style.color = cls === 'error' ? '#e94560' : '#e0e0e0';
        if (cls === 'error') sticky = true;
      },
      hide: () => { sticky = false; el.style.display = 'none'; release(); },
      remove: () => { sticky = false; el.remove(); release(); },
      /**
       * ⛔ THE SAFETY NET, NOT THE MECHANISM. The sequence hides the overlay on
       * every path it owns; this catches the ones it never reaches — a throw,
       * a teardown mid-flight — because an overlay left up covers the game
       * forever. It never removes a refusal the sequence deliberately left.
       */
      detachSafetyNet: () => { if (!sticky) { el.remove(); release(); } },
      blockKeys,
    };
  }

  _verifyWasmBridgeConfigured() {
    if (!this.adapter) return;
    const raw = this.adapter.readState();
    if (typeof raw === 'string' && raw.indexOf('not configured') !== -1) {
      this._panelLog('bridge not configured — retrying');
      this.adapter.configureBridge();
      setTimeout(() => this._verifyWasmBridgeConfigured(), 1000);
      return;
    }
    if (typeof raw === 'string' && raw.indexOf('classes not resolved') !== -1) {
      this._panelLog('bridge waiting for classes to resolve…');
      setTimeout(() => this._verifyWasmBridgeConfigured(), 1000);
      return;
    }
    this._panelLog(`bridge verified: ${raw?.substring ? raw.substring(0, 80) : raw}`);
    this._setStatus('ready');
  }

  async _initializeAdapter() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    const epoch = this._initEpoch;

    try {
      // Resolve config/SWF paths from the active preset's
      // rules.json `flash_panel` section, which is threaded through
      // stateManager.getStaticData(). componentState overrides win;
      // if neither source specifies a game, the panel stays idle.
      if (!this.configPath || !this.swfPath || !this.wasmPath) {
        const fp = stateManager.getStaticData?.()?.flash_panel;
        if (fp && (fp.config || fp.swf || fp.wasm)) {
          if (!this.configPath && fp.config) {
            this.configPath = GAMES_DIR + fp.config;
          }
          if (!this.swfPath && fp.swf) {
            this.swfPath = SWF_DIR + fp.swf;
          }
          if (!this.wasmPath && fp.wasm) {
            this.wasmPath = WASM_DIR + fp.wasm;
          }
          this._panelLog(`rules.json flash_panel: config=${fp.config} swf=${fp.swf} wasm=${fp.wasm}`);
        }
      }

      // ⛓⛓ SLICE G — A CUSTOM SET STARTS NO GAME (⚖ the maintainer 2026-11-20, Q3 "Stay empty, say why"). Asked
      // BEFORE any transport is chosen, so neither the original game nor a JS/wasm page is started — with a
      // `flash_panel` block or without one (the lab's sets are compiled without).
      const customSet = await this._customSetRefusal();
      if (this._initStale(epoch)) return;
      if (customSet) {
        this._showCustomSetRefusal(customSet);
        return;
      }

      // Transport selection: 'auto' takes the wasm page whenever the
      // wiring provides one (it runs in any browser; real Flash needs
      // a plugin-capable one), 'flash'/'wasm' force their transport.
      // A forced transport with no matching path falls through to the
      // "not configured" messages below.
      let runtime = 'auto';
      try {
        runtime = await settingsManager.getSetting(RUNTIME_SETTING_KEY, 'auto');
      } catch { /* keep 'auto' */ }
      if (this._initStale(epoch)) return;
      this._initRuntime = runtime;
      for (const refresh of [this._refreshSolverWalk, this._refreshWasmSolverBudget,
        this._refreshSolverUpgradeWindow, this._refreshSolverLimits, this._refreshKillLockBodies, this._refreshContactFidelity,
        this._refreshAxeDodgeAsk, this._refreshDashOnlyWindow, this._refreshDashShape, this._refreshJsGraphics,
        this._refreshJsSpeed, this._refreshJsSound]) {
        await refresh.call(this);
        if (this._initStale(epoch)) return;
      }
      this.transport = 'wasm';
      if (runtime === 'js') {
        // ⛓ Seedling JS J1: the JavaScript model's page, through the SAME
        // iframe flow. Any other game keeps 'auto'.
        if (this.configPath && this.configPath.endsWith(`/${JS_RUNTIME_CONFIG}`)) {
          this.transport = 'js';
          // ⛓ KILLLOCK HOOK — an off-default switch set rides on the page's URL (none at the defaults).
          const killLock = this._killLockBodies ?? KILLLOCK_BODIES_DEFAULTS;
          this._jsPageKillLock = formatKillLockBodies(killLock);
          // ⛓ CONTACT HOOK — and an off-default contact set, the same way.
          const contact = this._contactFidelity ?? CONTACT_FIDELITY_DEFAULTS;
          this._jsPageContact = formatContactFidelity(contact);
          // ⛓ AXE_DODGE HOOK — and an off-`default` axe-dodge setting.
          this._jsPageAxeDodge = this._axeDodgeAsk ?? 'default';
          // ⛓ DASH-ONLY WINDOW — and an off-`default` dash-only-window setting.
          this._jsPageDashOnly = this._dashOnlyWindow ?? 'default';
          // ⛓ DASH-SHAPE STAMP — and the off-`default` dash switches, as one `dashShape` spec.
          this._jsPageDashShape = dashShapeSettingValues(this._dashShape);
          // ⛓ GRAPHICS G1 — and the off-default cosmetic switches (graphics stack, camera).
          const query = [killLockPageQuery(killLock).replace(/^\?/, ''), contactPageParam(contact),
            axeDodgePageParam(this._jsPageAxeDodge), dashOnlyWindowPageParam(this._jsPageDashOnly),
            dashShapePageParam(this._jsPageDashShape),
            graphicsPageParams(this._jsGraphics, this._jsCamera, this._jsLights, this._jsEffects),
            gameSpeedPageParam(this._jsSpeed),
            // ⛓ SOUND EFFECTS — the sound switch and volume (none at on / 100), and `start=click` unless an automated run.
            soundPageParams(this._jsSound, this._jsVolume, this._jsStart),
            // ⛓ MUSIC — the music switch and volume (none at on / 100).
            musicPageParams(this._jsMusic, this._jsMusicVolume),
            // ⛓ SOLVER ENV — the host page's `?seedlingSolverEnv=`, verbatim (none when the host sets none), so the JS
            // frame's solve worker honours the same switches as the wasm page's (`seedlingSolverEnvCarry.js`).
            solverEnvPageParam(globalThis.location?.search)].filter(Boolean);
          this.wasmPath = JS_RUNTIME_PAGE + (query.length ? `?${query.join('&')}` : '');
          this._panelLog(`runtime 'js': the Seedling JS runtime page (${this.wasmPath})`);
          await this._initializeWasm(epoch);
          return;
        }
        this._panelLog(`runtime 'js' plays ${JS_RUNTIME_CONFIG} only — this game uses 'auto'`);
      }
      if (this.configPath && this.wasmPath && runtime !== 'flash') {
        await this._initializeWasm(epoch);
        return;
      }

      if (!this.configPath || !this.swfPath) {
        this._renderGameScope();
        this._panelLog('no flash game configured in rules data');
        this._setStatus('no game configured');
        this._noGameConfigured = true;
        return;
      }

      await this._initializeFlash(epoch);
    } catch (err) {
      if (this._initStale(epoch)) return;
      log('error', '[FlashPanelUI] Init failed', err);
      this._panelLog(`init failed: ${err.message}`, 'error');
      this._setStatus('error');
    }
  }

  /** ⛓ B5 — the document library (the page's lazy opener; a test's bare panel hands its own). */
  _levelSetLibrary() { return openLevelSetLibrary(); }

  /** ⛓ B5 — the page's holder of running games' versions (a test's bare panel hands its own). */
  _levelSetHolder() { return holderOfLevelSets(); }

  /**
   * ⛓⛓ S4 — **EDIT ▸ IS OFFERED FOR A HELD SET ONLY** (⚖ the maintainer Q4 "Open back in the lab"). `ref` is the
   * `{set_id, content_hash}` the loaded rules name and the AP load delivered from the host's `levelSetCache`
   * (`loaded.assets.recordSet.held`); null hides it. ⛔ A served preset (the original game's rooms) never sets it:
   * those rooms are read-only in a world (⚖ region-editor-launch Q4), and this panel offered no Edit ▸ for them.
   */
  _setHeldSetEdit(ref, { body = null } = {}) {
    // ⛓⛓ B5 — THE RUNNING GAME HOLDS THE VERSION IT PLAYS (front + library; `levelSetLibrary.createLevelSetHolder`),
    // from the moment its rooms are chosen until the next load or the panel goes. A new version saved in a lab changes
    // nothing here: nothing listens for saves, and these rooms are swapped only by a new load.
    const same = ref && this._levelSetHold && this._levelSetHold.ref.set_id === ref.set_id
      && this._levelSetHold.ref.content_hash === ref.content_hash;
    if (!same) {
      void this._levelSetHold?.release();
      const token = {};
      this._levelSetHoldToken = token;
      this._levelSetHold = ref ? this._levelSetHolder().hold(ref, {
        what: `Flash panel game (${ref.set_id})`,
        set: body,
        // ⛓ js-23 (3) — the readout the rows read, and one log line when the library half is settled
        onChange: (st) => {
          if (this._levelSetHoldToken !== token) return;
          const was = this._levelSetHoldState?.library;
          this._levelSetHoldState = st;
          if (was !== st.library && st.library !== 'pending') {
            this._panelLog(`level set hold: front ${st.front}, library ${st.library}${st.why ? ` (${st.why})` : ''}`
              + `${st.refilled ? ' — re-put from the delivered body' : ''}`);
          }
        },
      }) : null;
      this._levelSetHoldState = this._levelSetHold?.state() ?? null;
    }
    this._heldSetEdit = ref ? { set_id: ref.set_id, content_hash: ref.content_hash } : null;
    // ⚖ the maintainer 2026-12-20 — another game, or none: the room still open in the lab has no game to come back to
    const open = this._heldSetEditRoom;
    const dropped = open && (!ref || open.ref.set_id !== ref.set_id || open.ref.content_hash !== ref.content_hash) ? open : null;
    if (dropped) { dropped.handle.close(); this._heldSetEditRoom = null; }
    // ⛓ B7 — an offer (or its look-up) belongs to the game it was made for: another set, or none, ends it
    const offered = this._playIt?.ref;
    if (!ref || (offered && (offered.set_id !== ref.set_id || offered.content_hash !== ref.content_hash))) this._cancelPlayIt();
    if (dropped) this._showPlayIt(leftWithoutCloseText(`room ${dropped.room}`, { reopen: false }));
    if (this.editRoomButton) this.editRoomButton.style.display = this._heldSetEdit ? '' : 'none';
  }

  /**
   * ⛓⛓ S4 — **EDIT ▸: THE ROOM THE GAME IS IN, OPENED BACK IN THE SEEDLING LAB.** What crosses: the held SET
   * DOCUMENT itself (`levelSetCache.get(set_id, content_hash)` — the bundle's `level-set` member, which carries its
   * own `set_id` and its stamped `provenance.content_hash`) and the ROOM index (`botStatus().level`), through the
   * ONE opener (`regionEditors.openRoomEditor('flash_seedling', {room, record})` → the lab's `?source=edit&room=n`).
   * The lab re-verifies the body against that stamp (`validateLevelSet`) before it opens it, and refuses by name.
   * ⛔ Refused here, by name, when the set is no longer held under the hash the rules name, or its stamp is not
   * that hash, or the game reports no room of the set.
   * @returns {Promise<{ok: boolean, why?: string, room?: number, set_id?: string}>}
   */
  async _editHeldSetRoom({ open = openRoomEditor } = {}) {
    const say = (ok, why, extra = {}) => {
      this._panelLog(`Edit ▸ ${ok ? '' : 'REFUSED — '}${why}`, ok ? undefined : 'warn');
      return { ok, why, ...extra };
    };
    const ref = this._heldSetEdit;
    if (!ref) return say(false, 'no held level set is loaded (only a set the host holds opens back in the lab)');
    // ⛓ B5 — a front miss is filled from the document library first (a held game's set is a front hit).
    // ⛓ js-23 (1) — stale is judged BY VALUE (the same set re-loaded during the await is not stale) and by the mount key.
    const loadKey = this._apLoadKey;
    await ensureHeld(levelSetCache, ref, { library: () => this._levelSetLibrary() });
    const now = this._heldSetEdit;
    if (!now || now.set_id !== ref.set_id || now.content_hash !== ref.content_hash || this._apLoadKey !== loadKey) {
      return say(false, 'stale: another load replaced this game while its set was read');
    }
    const got = levelSetCache.get(ref.set_id, ref.content_hash);
    if (got.status !== 'held') return say(false, got.why);
    if (got.set.provenance?.content_hash !== ref.content_hash) {
      return say(false, `the held set ${ref.set_id} carries the stamp ${JSON.stringify(got.set.provenance?.content_hash ?? null)}, `
        + `not ${ref.content_hash} — the lab could not verify it`);
    }
    let room = null;
    try { room = JSON.parse(this.adapter?.bot?.('botStatus') ?? 'null')?.level ?? null; } catch { room = null; }
    if (!Number.isInteger(room) || room < 0 || room >= got.set.rooms.length) {
      return say(false, `the game reports no room of this set (level ${JSON.stringify(room)}; the set has `
        + `${got.set.rooms.length} rooms)`);
    }
    // ⚖ the maintainer 2026-12-20 — the same room again, still open: nothing is reloaded, the lab comes to the front
    const was = this._heldSetEditRoom;
    if (was?.handle.isOpen() && was.room === room && was.ref.set_id === ref.set_id && was.ref.content_hash === ref.content_hash) {
      was.handle.raise();
      return say(true, was.said.why, was.said.extra);
    }
    // ⛔ Another room that is really open is NOT given up for this one: the lab refuses the second
    if (was && !was.handle.isOpen()) { was.handle.close(); this._heldSetEditRoom = null; }
    this._cancelPlayIt();
    // ⛓ B7 — the lab files the close as a library version AFTER it announces it; the offer names the version saved
    // since THIS hand-over, by the edited set's content (`_offerEditedVersion`). ⛔ It never loads anything itself.
    const since = Date.now();
    // ⛓ F3 — a Lab sets version continues its lineage in the lab (which checks it first); anything else is a new entry
    const { lineage, why: newWhy } = this._labLineageOf(ref);
    const mine = { ref, room, handle: null, said: null };
    const ended = (text) => {
      mine.over = true;
      if (this._heldSetEditRoom === mine) this._heldSetEditRoom = null;
      if (text) this._showPlayIt(text);
    };
    const handle = await open('flash_seedling', {
      room,
      record: structuredClone(got.set),
      ...(lineage ? { library: lineage } : {}),
      // ⛓ The room's number in the set that came back
      onSave: (record, how) => { ended(null); return this._offerEditedVersion({ record, room: how?.numbers?.[room] ?? room, ref, loadKey, since }); },
      onLeft: (how) => ended(leftWithoutCloseText(`room ${room}`, { reopen: false, ...how })),
      onRefused: (why, page) => ended(notOpenedText(`room ${room}`, page, why)),
    });
    if (handle?.refused) {
      const text = notOpenedText(`room ${room}`, handle.page, handle.refused);
      this._showPlayIt(text);
      return say(false, text);
    }
    if (handle && handle.ok === false) return say(false, handle.why ?? 'the lab door refused');
    mine.said = { why: `room ${room} of ${ref.set_id} (content hash ${ref.content_hash}) handed to the Seedling lab`
      + (lineage ? ` as the next version of lab set ${lineage.lineageId} (after ${lineage.parent})`
        : ` as a new lab set (${newWhy})`),
      extra: { room, set_id: ref.set_id, lineage } };
    mine.handle = handle;
    if (handle && !mine.over) this._heldSetEditRoom = mine;
    return say(true, mine.said.why, mine.said.extra);
  }

  /** ⛓ F3 — the Presets panel's "which Lab sets version is this game?" (`presets.labOriginOf`), or null when absent. */
  _labOriginReader() { return centralRegistry.getPublicFunction('presets', 'labOriginOf'); }

  /**
   * ⛓⛓ F3 — **THE LINEAGE AN EDIT ▸ CONTINUES** (⚖ the maintainer 2026-12-03 "Versions, then maze fix"): `{lineage:
   * {lineageId, parent}, why: null}` when the held set is the Lab sets version these very rules came from (the
   * Presets module's record, judged by the rules OBJECT, so any other load, even a same-content bundle, is not),
   * else `{lineage: null, why}`. Synchronous, no DOM; the lab checks the entry in its own library before using it.
   */
  _labLineageOf(ref) {
    const ask = this._labOriginReader();
    if (typeof ask !== 'function') return { lineage: null, why: 'the Presets module is not loaded' };
    let a = null;
    try {
      a = ask({ set_id: ref.set_id, content_hash: ref.content_hash, rules: rulesOfRawPayload(getLastRawJsonData?.()) });
    } catch (e) {
      a = { origin: null, why: e?.message ?? String(e) };
    }
    return a?.origin ? { lineage: { lineageId: a.origin.lineage_id, parent: a.origin.entry_id }, why: null }
      : { lineage: null, why: a?.why ?? 'the Presets module gave no answer' };
  }

  /** ⛓ B7 — the modules "Play it" needs (a test's bare panel hands its own). */
  _playItModules() { return playItModules(); }

  /** ⛓ B7 — the Presets panel's Load for one lab-set version (`presets.loadLabVersion`), or null when absent. */
  _playItLoader() { return centralRegistry.getPublicFunction('presets', 'loadLabVersion'); }

  /** ⛓ B7 — the offer line beside Edit ▸: its text, and the Play it button only with an offer. */
  _showPlayIt(text, { button = false, disabled = false } = {}) {
    if (this.playItLine) this.playItLine.style.display = text ? '' : 'none';
    if (this.playItText) this.playItText.textContent = text ?? '';
    if (this.playItButton) {
      this.playItButton.style.display = button ? '' : 'none';
      this.playItButton.disabled = !!disabled;
    }
  }

  /** ⛓ B7 — end the offer and its look-up (ONE chain per Edit ▸; a new Edit ▸, another set, a teardown). */
  _cancelPlayIt() {
    const p = this._playIt;
    this._playIt = null;
    if (p) {
      if (p.timer !== null) p.timers.clearTimeout(p.timer);
      p.timer = null;
      p.wake?.();
    }
    this._showPlayIt(null);
  }

  /**
   * ⛓⛓ B7 — **THE OFFER: "saved as version N — Play it"** (⚖ the maintainer 2026-12-02 "Just the 'Play it' button").
   *
   * Called by Edit ▸'s `onSave(record)` when the lab closes the room. The lab's writer files that close as a
   * numbered library version a moment LATER (in its worker), so the version is found BY CONTENT: the edited set's
   * hash through the lab's own stamp (`stampedSetOf`), then `closeVersionOf` over the library — a `room-close`
   * version saved since the hand-over whose set member has that hash. A bounded look-up (`CLOSE_LOOKUP_DELAYS_MS`,
   * ~16 s, one timer chain), never a listener. Each way it can fail is SAID, with no button: the library unavailable,
   * a won't-play draft, nothing found yet, or another load replaced this game (judged by value + `_apLoadKey`, as
   * `_editHeldSetRoom` judges it).
   * ⛔ IT NEVER LOADS ANYTHING: the only load is the press (`_playEditedVersion`).
   * @returns {Promise<{status: string}>}
   */
  async _offerEditedVersion({ record, room, ref, loadKey, since }) {
    this._cancelPlayIt();
    const timers = this._playItTimers ?? globalThis;
    const p = { ref, loadKey, timers, timer: null, wake: null, found: null, loading: false };
    this._playIt = p;
    const live = () => this._playIt === p;
    const stale = () => {
      const now = this._heldSetEdit;
      return !now || now.set_id !== ref.set_id || now.content_hash !== ref.content_hash || this._apLoadKey !== loadKey;
    };
    let mods;
    try {
      mods = await this._playItModules();
    } catch (e) {
      const line = `Edit ▸ the lab closed room ${room} of ${ref.set_id}: NOT offered — the Play it modules did not load (${e?.message ?? e}).`;
      if (live()) { this._panelLog(line, 'warn'); this._showPlayIt(line); }
      return { status: 'failed', line };
    }
    const { PLAY_IT, CLOSE_LOOKUP_DELAYS_MS, closeLookupSeconds, closeVersionOf } = mods.closeVersion;
    const head = PLAY_IT.head(room, ref.set_id);
    const end = (status, line) => {
      if (live()) { this._panelLog(line, 'warn'); this._showPlayIt(line); }
      return { status, line };
    };
    if (!live()) return { status: 'cancelled' };
    if (stale()) return end('stale', PLAY_IT.stale(head));
    let setHash = null;
    try {
      const t0 = performance.now();
      setHash = mods.stampedSetOf(record)?.provenance?.content_hash ?? null;
      p.hashMs = performance.now() - t0;
    } catch (e) {
      setHash = null;
      p.hashWhy = e?.message ?? String(e);
    }
    if (!setHash) return end('no-hash', `${head}: NOT offered — the edited set could not be fingerprinted (${p.hashWhy ?? 'no content hash'}).`);
    p.setHash = setHash;
    const looking = PLAY_IT.looking(head);
    this._panelLog(looking);
    this._showPlayIt(looking);
    const delays = this._playItDelays ?? CLOSE_LOOKUP_DELAYS_MS;
    for (const ms of delays) {
      await new Promise((resolve) => {
        p.wake = resolve;
        p.timer = timers.setTimeout(() => { p.timer = null; resolve(); }, ms);
      });
      if (!live()) return { status: 'cancelled' };
      if (stale()) return end('stale', PLAY_IT.stale(head));
      let answer;
      try {
        answer = await this._readCloseVersion(closeVersionOf, { setHash, since });
      } catch (e) {
        answer = { status: 'unavailable', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` };
      }
      if (!live()) return { status: 'cancelled' };
      if (stale()) return end('stale', PLAY_IT.stale(head));
      if (answer.status === 'version') {
        p.found = answer;
        this._panelLog(PLAY_IT.offerLog(head, answer));
        this._showPlayIt(PLAY_IT.offer(head, answer), { button: true });
        return { status: 'offered', found: answer };
      }
      if (answer.status === 'wont-play') return end('wont-play', PLAY_IT.wontPlay(head, answer.why));
      if (answer.status === 'unavailable') return end('unavailable', PLAY_IT.unavailable(head, answer.why));
      // 'none' / 'absent': not filed yet — look again
    }
    return end('not-found', PLAY_IT.notFound(head, closeLookupSeconds(delays)));
  }

  /** ⛓ B7 — one read of the library for the close's version (the page's B5 connection, shared; not closed here). */
  async _readCloseVersion(closeVersionOf, close) {
    const lib = await this._levelSetLibrary();
    if (typeof lib?.inventory !== 'function') {
      return lib?.status === 'absent' ? { status: 'none' } : { status: 'unavailable', why: lib?.why ?? `the library answered ${lib?.status ?? 'nothing'}` };
    }
    const inv = await lib.inventory();
    if (inv?.status !== 'ok') return { status: 'unavailable', why: inv?.why ?? `inventory answered ${inv?.status ?? 'nothing'}` };
    const entries = new Map();
    for (const l of inv.lineages ?? []) {
      const got = await lib.entriesOf(l.lineage_id);
      if (got?.status !== 'ok') return { status: 'unavailable', why: got?.why ?? `entriesOf answered ${got?.status ?? 'nothing'}` };
      entries.set(l.lineage_id, got.entries);
    }
    return closeVersionOf(inv.lineages ?? [], entries, close);
  }

  /**
   * ⛓⛓ B7 — **THE PRESS: "Play it"** loads the offered version through the Presets panel's Lab sets Load
   * (`presets.loadLabVersion` → `labSetsSection.loadEntry` → its `load` → `intakeLibraryVersion`), BY ITS ENTRY ID.
   * The game then restarts on those rules because the press loaded them, exactly as the list's Load does.
   * @returns {Promise<{ok: boolean, why: string|null}>}
   */
  async _playEditedVersion() {
    const p = this._playIt;
    if (!p?.found) return { ok: false, why: 'no version is offered' };
    if (p.loading) return { ok: false, why: 'already loading' };
    const { PLAY_IT } = await this._playItModules().then((m) => m.closeVersion);
    const say = (ok, why, line) => {
      this._panelLog(`Play it: ${line}`, ok ? undefined : 'warn');
      if (this._playIt === p) this._showPlayIt(line, { button: !ok, disabled: false });
      return { ok, why };
    };
    const now = this._heldSetEdit;
    if (!now || now.set_id !== p.ref.set_id || now.content_hash !== p.ref.content_hash || this._apLoadKey !== p.loadKey) {
      return say(false, PLAY_IT.pressStale, PLAY_IT.notLoaded(PLAY_IT.pressStale));
    }
    const load = this._playItLoader();
    if (typeof load !== 'function') {
      const why = 'the Presets module is not loaded, so the version cannot be loaded';
      return say(false, why, PLAY_IT.notLoaded(why));
    }
    p.loading = true;
    this._showPlayIt(PLAY_IT.loading(p.found), { button: true, disabled: true });
    let r;
    try {
      r = await load({ lineage_id: p.found.lineage_id, entry_id: p.found.entry_id });
    } catch (e) {
      r = { ok: false, why: e?.message ?? String(e) };
    }
    p.loading = false;
    if (r?.ok) return say(true, null, PLAY_IT.loaded(r.name ?? `version ${p.found.seq} of "${p.found.label}"`));
    return say(false, r?.why ?? 'nothing was loaded', PLAY_IT.notLoaded(r?.why ?? 'nothing was loaded'));
  }

  /**
   * ⛓⛓ SLICE G — why these rules are a CUSTOM Seedling set this page cannot play yet (`{why, reason}`), or null.
   *
   * A custom set is rules carrying REAL Seedling rooms (`flash_seedling` sidecars, the loaded slot's) and no
   * generated ones, whose `region_atlas[p].atlas_id` the served index (`atlas_files.json`) does not list. The
   * verdict is the eligibility predicate's own (`servedRegionAtlas` + check `atlas`), the same question the
   * randomizer load asks on both runtimes — asked here first so that NO game is started for it.
   * ⛔ Rules without `flash_seedling` rooms are never asked (a maze-only preset of a Seedling atlas, e.g.
   * `seedling_playthrough_maze`, names an unserved id and is not this panel's), nor are rules naming no atlas id.
   */
  async _customSetRefusal() {
    const rawRules = rulesOfRawPayload(getLastRawJsonData?.());
    if (!rawRules) return null;
    const player = stateManager.getStaticData?.()?.playerId ?? playerOfRawPayload(getLastRawJsonData?.()) ?? null;
    const rooms = atlasRoomRegions(rawRules, player).map((r) => r.region);
    if (rooms.length === 0) return null;
    // ⛓⛓ B5 — a front miss is filled from the document library BEFORE this read (both callers re-check that their
    // load is still current after this function returns, so nothing stale acts on the answer).
    const named = levelSetRefOf(rawRules, player);
    if (named) {
      const filled = await ensureHeld(levelSetCache, named, { library: () => this._levelSetLibrary() });
      if (filled.source !== 'front') {
        this._panelLog(`${filled.source === 'rules' ? 'the rules\' own copy' : 'the document library'} ${filled.status === 'held' ? 'filled' : `answered ${filled.status} for`} `
          + `level set ${named.set_id}${filled.why ? ` — ${filled.why}` : ''}`, filled.status === 'held' ? undefined : 'warn');
      }
    }
    // ⛓ S4 — a set the host HOLDS (same id, same content hash) is played, not refused: the wiring delivers its rooms.
    const held = heldLevelSetOf(rawRules, player, levelSetCache);
    const guard = await servedRegionAtlas({
      atlasId: regionAtlasOf(rawRules, player)?.atlas_id,
      // ⛔ `document.baseURI`, as the wiring resolves it: the served index beside the atlases, in either build.
      fetchIndex: () => this._loadConfig(new URL(atlasIndexPath(), document.baseURI).href),
      heldSet: held.set ? held.ref.set_id : null,
    });
    if (!guard.regionAtlas) return null;
    const v = seedlingRandomizerEligibility({ generated: generatedRoomCensus(rawRules, player), atlas: { rooms },
      ...guard });
    if (v.failed !== 'atlas') return null;
    // `why` is the predicate's (`atlas: …`, what every refusal reads); `reason` is the sentence a person is shown —
    // in the log only when the index was not READ (`indexUnread`): nothing is known against the world then.
    return { why: v.why, reason: v.checks.find((c) => c.id === 'atlas').why,
      ...(guard.regionAtlas.served === null ? { indexUnread: true } : {}) };
  }

  /** ⛓ SLICE G — the panel stays EMPTY and says why: the status, the stage, the log, the playback surface. */
  _showCustomSetRefusal({ why, reason, indexUnread = false }) {
    const heading = indexUnread ? ATLAS_INDEX_UNREAD_HEADING : CUSTOM_SET_NOT_PLAYABLE;
    this._customSetShown = true;
    this._renderGameScope?.();
    this._apLoadRefusal = why;
    this._setStatus(heading);
    const box = document.createElement('div');
    box.className = 'flash-panel-custom-set-refusal';
    box.style.cssText = 'padding:12px;color:#e9c95a;max-width:480px;overflow-wrap:anywhere;';
    const head = document.createElement('strong');
    head.textContent = heading;
    const body = document.createElement('div');
    body.style.marginTop = '6px';
    body.textContent = indexUnread ? ATLAS_INDEX_UNREAD_TEXT : reason;
    box.append(head, body);
    this.swfContainer.replaceChildren(box);
    this._panelLog(`${heading} — ${reason}`, 'warn');
  }

  /**
   * Init flow for the real-Flash transport (Ruffle or a native plugin).
   *
   * ⛔⛔ A TORN-DOWN FLOW GOES QUIET. `_teardownForReinit` drops the adapter but
   * cannot abort this flow's 15 s bridge wait (the Flash adapter has no
   * cancellation), so the flow holds its epoch and ITS adapter and, once
   * either is stale (`_initStale`), touches nothing. Measured (§5.91, CI 4/8 at 429ba55d1e): the
   * Flash-runtime row's wait outlived its own cleanup by ~14 s and its timeout
   * wrote `bridge timeout` over the NEXT row's wasm *click ▶ Start in the game*,
   * so that row waited 120 s for a status that had come and gone.
   */
  async _initializeFlash(epoch = this._initEpoch) {
    this._setStatus('loading config…');
    const gameConfig = await this._loadConfig(this.configPath);
    if (this._initStale(epoch)) return;
    this.gameConfig = gameConfig;
    this._panelLog(`config loaded: ${this.gameConfig.game}`);
    this._setupTeleportUI();
    this._renderGameScope();

    const [w, h] = this.gameConfig.stage_size || [480, 480];
    const ruffleSaveOn = await this._readRuffleSaveSetting();
    if (this._initStale(epoch)) return;

    try {
      await ensureRuffleLoaded();
    } catch (err) {
      if (this._initStale(epoch)) return;
      this._panelLog(`ruffle load failed: ${err.message} (native Flash may still work)`);
    }
    if (this._initStale(epoch)) return;

    // ⛓ USE THE SAVE (Flash) — after the last await, right before the player is built: nothing can read the save first
    this._prepareRuffleSave(ruffleSaveOn);
    this._embedSwf(w, h);
    this._setStatus('waiting for bridge…');

    // ⛓ SEEDLING LOOP MODE — the Flash (Ruffle / native) path says so. Left at the 'wasm' default, the
    // playback surface told the atlas controller (built with `wasm: true`) that this was the wasm game, and a
    // Bot block's walkTo went to the wasm engine against a Ruffle player instead of being refused by name.
    this.transport = 'flash';
    const adapter = new FlashBridgeAdapter({
      config: this.gameConfig,
      flashObjectId: this.flashObjectId,
      stateManager,
      dispatcher: getDispatcher(),
      eventBus: this.eventBus,
      log: (msg, cls) => this._panelLog(msg, cls),
    });
    this.adapter = adapter;
    this._attachRegionGlue(adapter);

    try {
      await adapter.waitForBridge(15000);
      if (this._initStale(epoch, adapter)) return;
      this._panelLog('bridge ready');
      this._setStatus('bridge ready');

      // Give Clean Flash / native-messaging extensions time to
      // finish wiring the round-trip for ExternalInterface.addCallback
      // stubs. Without this delay, the first flash.configure(json)
      // call is silently dropped — the JS-side stub exists (which
      // is why waitForBridge already resolved) but the Flash side
      // of the channel for inbound calls with arguments isn't
      // reliably ready yet. Empirically 1500ms is enough to skip
      // the retry path on Chrome + Clean Flash, while the retry
      // below handles the rare case where it isn't.
      await new Promise((r) => setTimeout(r, 1500));
      if (this._initStale(epoch, adapter)) return;

      this._configureRetries = 0;
      this._configureBridge();
      this._setGameUp(true);
    } catch (err) {
      if (this._initStale(epoch, adapter)) return;
      this._panelLog(`bridge not ready: ${err.message}`, 'error');
      this._setStatus('bridge timeout');
    }
  }

  /**
   * Hand a freshly-built adapter to the region-atlas glue, which installs its
   * raw-report hook and restarts its view of the game (region-atlas Phase 4).
   * Both transports go through here; the glue is inert unless a preset's
   * sidecars actually name the flash_seedling substrate.
   */
  _attachRegionGlue(adapter) {
    try {
      getSeedlingRegionGlue()?.attachAdapter(adapter);
    } catch (err) {
      this._panelLog(`region-atlas glue attach failed: ${err.message}`, 'error');
    }
    this._loadRulesDerived(adapter);
  }

  /**
   * ⛓⛓ THE REGION DATA FOLLOWS THE RULES, NOT THE ATTACH. The return spawns, the sub-region map and the slot data
   * are built from the rules loaded NOW (`getLastRawJsonData`). An attach is not the only moment those change: a
   * rules load whose `flash_panel` wiring is the SAME (seedling_atlas_location → seedling_atlas: one config, one
   * page) re-mounts nothing (`_onRulesLoaded`), and an init flow started by a RUNTIME change attaches whenever its
   * awaits finish — before or after the next preset's rules land. Measured (TT 41252552833, both attempts): the
   * wasm row's runtime switch attached first, built the map from the PREVIOUS row's seedling_atlas_location rules
   * (no `dungeon1_room1__r0c4 -> dungeon1_room1__r8c6`), and seedling_atlas's own rulesLoaded rebuilt nothing — the
   * Bot block's credited link was "not a logical sub-region link of this preset". `_rulesDerivedFor` records which
   * rules (and slot) the data was built from; `_reloadRulesDerived` rebuilds it when they are not the loaded ones.
   */
  _loadRulesDerived(adapter) {
    this._rulesDerivedFor = this._loadedRulesKey();
    this._loadReturnSpawns(adapter);
    this._applySubRegions();
    this._applySlotData(adapter);
  }

  /** A rules load that re-mounted nothing: rebuild the region data if the attach built it from other rules. */
  _reloadRulesDerived() {
    if (!this.adapter) return; // an init still in flight attaches against the loaded rules itself
    const now = this._loadedRulesKey();
    if (now.rules === this._rulesDerivedFor?.rules && now.player === this._rulesDerivedFor?.player) return;
    this._panelLog('rules changed (same game wiring) — rebuilding the region data from the loaded rules');
    this._loadRulesDerived(this.adapter);
  }

  /** The loaded rules and slot (`stateManager:rawJsonDataLoaded`'s, unwrapped): what the region data is built from. */
  _loadedRulesKey() {
    return { rules: rulesOfRawPayload(getLastRawJsonData?.()) ?? null, player: playerOfRawPayload(getLastRawJsonData?.()) };
  }

  /** Did a newer rules load (or another adapter) take over while a region-data fetch was in flight? */
  _rulesDerivedStale(adapter, raw) {
    return this.adapter !== adapter || rulesOfRawPayload(getLastRawJsonData?.()) !== raw;
  }

  /**
   * ⛓ R4b part 2 — the loaded slot's `slot_data` (the rules' `world[<player>].slot_data`) for the adapter's
   * threshold fills: Seedling Playthrough's `seals_required` decides when the seal log's door slot is written
   * (`fillThreshold.js`). Rules without it leave the adapter's fills as they were.
   */
  _applySlotData(adapter) {
    const raw = rulesOfRawPayload(getLastRawJsonData?.());
    const player = playerOfRawPayload(getLastRawJsonData?.());
    adapter?.setSlotData?.(raw?.world?.[player]?.slot_data ?? null);
  }

  /**
   * ⛓ LOGICAL LINKS (§5.17) — the sub-region map for a preset whose real-room regions are split into
   * sub-regions: the generated partition (which tile is in which sub-region, by the rules' `atlas_id`) and
   * the rules' logical links. Without it the binding cannot tell a seam was crossed (it still learns the
   * bot's credited links and a door's sibling), and the log says so.
   *
   * The partition is a module import (`SUB_REGION_PARTITION`), so the map is there in the turn the rules are.
   */
  _applySubRegions() {
    const raw = rulesOfRawPayload(getLastRawJsonData?.());
    const player = playerOfRawPayload(getLastRawJsonData?.());
    const glue = getSeedlingRegionGlue();
    glue?.setSubRegions?.(null);
    if (!raw?.region_atlas?.[player]) return;
    try {
      const { map, why } = buildSubRegionMap({ rules: raw, partition: SUB_REGION_PARTITION, player });
      if (why) this._panelLog(`[region atlas] ${why}`, 'error');
      if (!map) return;
      glue?.setSubRegions?.(map);
      const links = [...map.links.values()].reduce((n, l) => n + l.length, 0);
      this._panelLog(`[region atlas] sub-regions: ${[...map.levels.values()].flat().length} level(s) partitioned, `
        + `${links} logical link(s) (${map.atlasId})`);
    } catch (err) {
      // rules of an odd shape (a dropped file): the rest of the rules' data is still applied
      this._panelLog(`[region atlas] no sub-region map from these rules — a seam crossed on foot is not recognised: ${err.message}`, 'error');
    }
  }

  /**
   * ⛓ T2b U2b — the game's own return spawns, for a preset that carries a
   * `region_atlas` (a world whose regions are real Seedling rooms). The map is
   * the one the preset NAMES (`mapDocumentPath`); a preset without an atlas
   * fetches nothing. Until it is in, and if it fails, an arrival lands on the
   * door tile as before, and the log says so.
   * ⛓ The document is kept, not the table: the rooms the game PLAYS decide it (`_applyReturnSpawns`).
   */
  async _loadReturnSpawns(adapter) {
    this._returnSpawnMap = null;
    // ⛔ The catch-up payload is the EVENT's (`{source, rawJsonData, …}`);
    // the rules are its `rawJsonData` (measured: `region_atlas` is not on the
    // wrapper).
    const raw = rulesOfRawPayload(getLastRawJsonData?.());
    const player = playerOfRawPayload(getLastRawJsonData?.());
    if (!raw?.region_atlas?.[player]) return;
    const { path, source } = mapDocumentPath(raw, player);
    // ⛓ W2 — the wasm playback engine solves against this document when nothing was delivered; a delivered set
    // reaches it as `wasm.deliveredSet`, which it reads first (`loadWasmPlaybackEngine`), so the path stays the raw one.
    this._atlasMapPath = path;
    try {
      const res = await fetch(new URL(path, document.baseURI).href);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const doc = await res.json();
      if (this._rulesDerivedStale(adapter, raw)) return;
      this._returnSpawnMap = { doc, path, source };
      this._applyReturnSpawns();
    } catch (err) {
      this._panelLog(`[region atlas] return spawns NOT loaded from ${path} — arrivals land on the door tile: `
        + err.message, 'error');
    }
  }

  /**
   * ⛓ rules-l3-app-landing (⚖ the maintainer 2026-12-23) — hand the binding the return spawns of the rooms the game PLAYS:
   * the set the AP load delivered (`_seedlingRealSet`), else, with none or a refused delivery, the map document
   * itself. The document and the AP load arrive in either order, so both call this and the later one is complete.
   * Read off the raw document alone, a move the app makes into L3's west exit put the player inside the moved rock.
   */
  _applyReturnSpawns() {
    const map = this._returnSpawnMap;
    if (!map) return;
    const set = this._playedRealSet();
    try {
      const table = playedReturnSpawns(map.doc, set);
      getSeedlingRegionGlue()?.binding?.setReturnSpawns(table);
      this._panelLog(`[region atlas] return spawns: ${table.size} door(s) from `
        + `${set ? `the delivered rooms (${set.set_id})` : `${map.path} (${map.source})`}`);
    } catch (err) {
      this._panelLog(`[region atlas] return spawns NOT read from the delivered rooms: ${err.message}`, 'error');
    }
  }

  /** The real rooms the game plays when an arm delivered them; null = its built-in map (nothing delivered, or refused). */
  _playedRealSet() {
    return this._seedlingDelivery?.state === 'refused' ? null : (this._seedlingRealSet ?? null);
  }

  _detachRegionGlue() {
    try {
      getSeedlingRegionGlue()?.detachAdapter();
    } catch { /* module torn down */ }
  }

  async _loadConfig(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${path}`);
    return res.json();
  }

  _configureBridge() {
    if (!this.adapter) return;
    const result = this.adapter.configureBridge();
    // Some Flash runtimes (notably the Clean Flash Chrome extension,
    // which marshals ExternalInterface through native messaging)
    // return `undefined` instead of the bridge's real return value
    // because the call is actually asynchronous. Don't gate on the
    // return value — attach optimistically and verify separately.
    this._panelLog(`configure: ${result}`);
    this._setStatus('configured');
    this.adapter.attach();

    // Verify the bridge actually picked up the configuration by
    // reading state after a short delay. If readState returns an
    // error about not being configured, the configure call was lost
    // and we should retry.
    setTimeout(() => this._verifyBridgeConfigured(), 1500);
  }

  _verifyBridgeConfigured() {
    if (!this.adapter) return;
    const raw = this.adapter.readState();
    if (typeof raw === 'string' && raw.indexOf('not configured') !== -1) {
      this._panelLog('bridge not configured — retrying');
      this.adapter.configureBridge();
      return;
    }
    if (typeof raw === 'string' && raw.indexOf('classes not resolved') !== -1) {
      this._panelLog('bridge waiting for classes to resolve…');
      setTimeout(() => this._verifyBridgeConfigured(), 1500);
      return;
    }
    this._panelLog(`bridge verified: ${raw?.substring ? raw.substring(0, 80) : raw}`);

    // Check whether Flash is actually polling via the raw shim
    // counter. If it's still zero 1.5s after configure, the call
    // was lost — retry up to 3 times with increasing delay.
    const shimCalls = (typeof window !== 'undefined' && window.__flashShimGetItemQueueCalls) || 0;
    const stateChangedCalls = (typeof window !== 'undefined' && window.__flashShimStateChangedCalls) || 0;
    this._panelLog(`diag: shim getItemQueue=${shimCalls}  stateChanged=${stateChangedCalls}`);

    if (shimCalls === 0) {
      const maxRetries = 3;
      if (this._configureRetries < maxRetries) {
        this._configureRetries++;
        const delay = 1000 * this._configureRetries;
        this._panelLog(`no flash polling — retrying configure (attempt ${this._configureRetries}/${maxRetries}) in ${delay}ms`);
        setTimeout(() => {
          this.adapter.configureBridge();
          setTimeout(() => this._verifyBridgeConfigured(), 1500);
        }, delay);
        return;
      }
      this._panelLog('flash polling never started — giving up', 'error');
      this._setStatus('no polling');
      return;
    }

    this._setStatus('ready');
  }

  _wireCheck() {
    if (!this.adapter) { this._panelLog('adapter not ready'); return; }
    this._panelLog(`wireCheck: ${this.adapter.wireCheck()}`);
  }

  _readState() {
    if (!this.adapter) { this._panelLog('adapter not ready'); return; }
    this._panelLog(`readState: ${this.adapter.readState()}`);
  }

  /**
   * ⛓ T2b U2a — GIVE THE GAME THE KEYBOARD, the way a click on its canvas
   * does. Called on ▶ Start (the bridge comes up), when the tab is SHOWN (the
   * overlay's button, the automatic activation on a region load, a person's
   * tab click) and when the loading overlay lets go. A hidden frame refuses by
   * name, so the attempt is retried briefly: Golden Layout shows the tab after
   * the event that asked for it.
   */
  focusGame(reason = '') {
    if (this._focusTimer) { clearTimeout(this._focusTimer); this._focusTimer = null; }
    // ⛓ sdc-frame-cover-input — never while this slot's rules are pending: the game is covered and must not take
    // keys (measured live: a tab re-show refocused the hidden canvas). The clear calls focusGame itself.
    if (getSlotRulesPending()) {
      this._lastFocus = { focused: false, why: "this slot's rules are pending", reason, attempt: 0 };
      return;
    }
    // Nor while the player isn't in this game: asked for then, it comes when the cover goes.
    this._focusWhenUncovered = this._covered ? reason : null;
    if (this._covered) {
      this._lastFocus = { focused: false, why: NOT_IN_THIS_GAME, reason, attempt: 0 };
      return;
    }
    const delays = [0, 50, 150, 400, 1000];
    const attempt = (i) => {
      this._focusTimer = null;
      const r = focusGameCanvas(document.getElementById(this.flashObjectId));
      this._lastFocus = { ...r, reason, attempt: i };
      if (!r.focused && i + 1 < delays.length) {
        this._focusTimer = setTimeout(() => attempt(i + 1), delays[i + 1] - delays[i]);
      }
    };
    attempt(0);
  }

  /** Golden Layout's container 'show' (wired by the layout's factory, `wirePanelLifecycle`). */
  onShow() {
    this.focusGame('the panel was shown');
  }

  /** Golden Layout's container 'hide': ⛓ TOUCH CONTROLS — a finger on a hidden control holds nothing. */
  onHide() {
    this._touch?.releaseAll();
  }

  /** The glue's park hook (and any other "the game no longer owns the keys"). */
  releaseHeldKeys(reason) {
    // ⛓ TOUCH CONTROLS — first, so their keyups reach the game as their own (the F3 tracker then holds nothing of them)
    this._touch?.releaseAll();
    return this._heldKeys?.release(reason) ?? [];
  }

  _setStatus(text) {
    if (this.statusElement) this.statusElement.textContent = text;
  }

  _panelLog(msg, cls) {
    if (!this.logElement) return;
    const span = document.createElement('span');
    if (cls === 'error') span.style.color = '#e94560';
    else if (cls === 'location') span.style.color = '#5ae9e0';
    else if (cls === 'item') span.style.color = '#6ae95a';
    else if (cls === 'warn') span.style.color = '#e9c95a';
    span.textContent = msg + '\n';
    this.logElement.appendChild(span);
    this.logElement.scrollTop = this.logElement.scrollHeight;
  }

  destroy() {
    log('info', '[FlashPanelUI] Destroying');
    this._cancelPlayIt();
    this._initEpoch = (this._initEpoch ?? 0) + 1;
    this._unbindJsSave();
    this._unbindCheckpoints();
    this._disposeWasmSave();
    if (this._jsSavePageHide) { window.removeEventListener('pagehide', this._jsSavePageHide); this._jsSavePageHide = null; }
    if (this._ruffleSavePageHide) { window.removeEventListener('pagehide', this._ruffleSavePageHide); this._ruffleSavePageHide = null; }
    this._unmountTouchControls();
    this._heldKeys?.uninstall();
    this._solveProgressView?.close();
    this._stageObserver?.disconnect();
    this._stageObserver = null;
    if (this._speedReadoutTimer) { clearInterval(this._speedReadoutTimer); this._speedReadoutTimer = null; }
    if (this._solverStopTimer) { clearInterval(this._solverStopTimer); this._solverStopTimer = null; }
    if (this._focusTimer) { clearTimeout(this._focusTimer); this._focusTimer = null; }
    if (this._rulesLoadedHandler) {
      this.eventBus.unsubscribe('stateManager:rulesLoaded', this._rulesLoadedHandler);
      this._rulesLoadedHandler = null;
    }
    if (this._settingsChangedHandler) {
      this.eventBus.unsubscribe('settings:changed', this._settingsChangedHandler);
      this._settingsChangedHandler = null;
    }
    if (this._solveDemoHandler) {
      this.eventBus.unsubscribe(SOLVE_DEMO_EVENT, this._solveDemoHandler);
      this._solveDemoHandler = null;
    }
    if (this._dbClearedHandler) {
      this.eventBus.unsubscribe(DATABASE_CLEARED_EVENT, this._dbClearedHandler);
      this._dbClearedHandler = null;
    }
    if (this._loopModeHandler) {
      this.eventBus.unsubscribe('gameState:loopModeChanged', this._loopModeHandler);
      this._loopModeHandler = null;
    }
    if (this._rulesPendingHandler) {
      for (const ev of RULES_PENDING_EVENTS) this.eventBus.unsubscribe(ev, this._rulesPendingHandler);
      this._rulesPendingHandler = null;
    }
    // A torn-down mount leaves nothing covered behind it.
    clearRulesPendingNotice(this.stageElement);
    this._setGameUp(false);
    if (this._apItemFoundHandler) {
      this.eventBus.unsubscribe(AP_ITEM_FOUND_EVENT, this._apItemFoundHandler);
      this._apItemFoundHandler = null;
      // ⛓ The readout goes with the handler that feeds it — same lifetime,
      // same reason (a detached element counted into is worse than none).
      this._apFoundReadout = null;
    }
    if (this.adapter) {
      this._detachRegionGlue();
      this.adapter.detach();
      this.adapter = null;
    }
    this._unregisterClickActions();
    this.unsubscribeHandles.forEach((u) => typeof u === 'function' && u());
    this.unsubscribeHandles = [];
    // ⛓ B5 — the game's version is no longer held by this panel (front + library).
    void this._levelSetHold?.release();
    this._levelSetHold = null;
    openPanels.delete(this);
    setActivePanelInstance(null);
  }
}

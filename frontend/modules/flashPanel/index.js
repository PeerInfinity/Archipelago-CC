import { FlashPanelUI } from './flashPanelUI.js';
import { killLockSchemaProps } from './seedlingKillLockSettings.js';
import { contactSchemaProps } from './seedlingContactSettings.js';
import { axeDodgeSchemaProps } from './seedlingAxeDodgeSettings.js';
import { dashOnlyWindowSchemaProps } from './seedlingDashOnlyWindowSettings.js';
import { dashShapeSchemaProps } from './seedlingDashShapeSettings.js';
import { graphicsSchemaProps } from './seedlingGraphicsSettings.js';
import { gameSpeedSchemaProps } from './seedlingGameSpeedSettings.js';
import { soundSchemaProps } from './seedlingSoundSettings.js';
import { jsSaveSchemaProps } from './seedlingJsSave.js';
import { checkpointsSchemaProps, purgeLegacyCheckpointKeys } from './seedlingCheckpointStore.js';
import { ruffleSaveSchemaProps } from './seedlingRuffleSave.js';
import { touchControlsSchemaProps } from './touchControls.js';
import { SOLVE_PROGRESS_INTERVAL_MS, SOLVE_PROGRESS_INTERVALS_MS } from '../seedlingDemo/solveProgressTap.js';
import { SOLVE_DEMO_EVENT } from './seedlingSolveDemo.js';
import eventBus from '../../app/core/eventBus.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
// Import side effect registers `flash_seedling` (region-atlas Phase 4).
import {
  substrateRegistryEntry as flashSeedlingEntry,
  FLASH_SEEDLING_LOAD_REGION_EVENT,
  setSeedlingAtlasPlaybackController,
} from './flashSeedlingLibrary.js';
// Import side effect registers `flash_seedling_gen` — the LIGHT entry; its
// generator is installed below through a computed specifier (seedling
// generated levels G1: a static path would put +94 files / +4.96 MB here).
import {
  substrateRegistryEntry as flashSeedlingGenEntry,
  installSeedlingGenLooks,
  installSeedlingGenRoom,
  seedlingGenRoomInstalled,
  SEEDLING_GEN_LOOK_MODULE_PATH,
  SEEDLING_GEN_ROOM_MODULE_PATH,
  setSeedlingPlaybackController,
} from './flashSeedlingGenLibrary.js';
import {
  resolveSeedlingAtlasGoal,
  runtimeEventsOf,
  SEEDLING_ATLAS_PLAYBACK_SUBSTRATE,
  SeedlingPlaybackController,
} from './seedlingPlaybackController.js';
import { playerOfRawPayload, rulesOfRawPayload } from './mapDocumentPath.js';
import { PLAYBACK_WALK_FAILED_EVENT, PLAYBACK_WALK_NOTE_EVENT } from '../procgenCore/playbackEvents.js';
// ⛓ SOLVE AHEAD (slice seedling-solve-ahead) — the bot's route (read only) and the chain's own event.
import { PLAN_UPDATED_EVENT } from '../playbackBot/botPlan.js';
import { SOLVE_AHEAD_EVENT } from '../seedlingDemo/solveAheadCore.js';
import { AP_ITEM_FOUND_EVENT, CONNECTED_STATE_APPLIED_EVENT, DOOR_LOCKED_EVENT, LOOP_RESET_EVENT, RULES_RELOADED_IN_PLACE_EVENT,
  SeedlingRegionGlue, stopBotWalksOf } from './seedlingRegionGlue.js';
import { createDoorGate, createSnapshotInterfaceLoader } from './seedlingDoorGate.js';
import { PLAY_CLOCK_EVENT, PLAY_CLOCK_SAMPLE_EVENTS, SeedlingPlayClock } from './seedlingPlayClock.js';
import { getLastRawJsonData, stateManagerProxySingleton } from '../stateManager/index.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { ROUTES_UPDATED_EVENT, configureSolveRoutes, solveRoutes } from './seedlingSolveRoutes.js';

let moduleDispatcher = null;
let _moduleEventBus = null;
let activePanelInstance = null;
let seedlingRegionGlue = null;

/**
 * ⛓ SEEDLING GENERATED G4 — the door gate's evaluator context
 * (`createSnapshotInterface`), loaded through a computed specifier: statically
 * it would put +19 files / 634,636 B on this closure (the game-logic registry).
 */
const snapshotInterfaceLoader = createSnapshotInterfaceLoader({
  log: (message) => log('error', `[FlashPanel Module] ${message}`),
});
export function loadDoorGateEvaluator() {
  return snapshotInterfaceLoader.load();
}

function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('flashPanelModule', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[flashPanelModule] ${message}`, ...data);
  }
}

export const moduleInfo = {
  name: 'flashPanel',
  title: 'Flash Panel',
  componentType: 'flashPanel',
  docs: 'docs/json/user/modules/flashPanel.md',
  icon: '🎮',
  column: 3,
  category: 'Embedding and Windows',
  description: 'Plays the preset\'s Flash game (Seedling, Robot Wants Kitty), turning pickups into checks and delivering items.',
  requires: ['stateManager'],
  storage: [
    { pattern: '/shrumsave$', kind: STORAGE_KINDS.user, label: 'Seedling save (a Ruffle SharedObject; the key starts with the host and SWF path)' },
    { prefix: 'seedlingRuffleSaveAside_', kind: STORAGE_KINDS.user, label: 'Seedling Flash save set aside while "Use the save" is off (comes back when it is on)' },
    { prefix: 'seedlingJsSave_', kind: STORAGE_KINDS.user, label: 'Seedling JS runtime save, one per room (the broken rocks, keys, seals, slot order, time of day)' },
    { prefix: 'seedlingWasmSave_', kind: STORAGE_KINDS.user, label: 'Seedling wasm runtime save, one per room (the game\'s own SharedObject, on a build that keeps it)' },
    { idb: 'archipelago-cc-seedling-checkpoints', kind: STORAGE_KINDS.user, label: 'Seedling JS checkpoints: every walk\'s runs, per room (each level arrival: the game and AP state to resume from)' },
    { key: 'flashPanel_sections', kind: STORAGE_KINDS.state, label: 'Flash panel: which sections are open (Solver, Checkpoints, Settings, Tools)' },
    { key: 'flashPanel_checkpointRunsOpen', kind: STORAGE_KINDS.state, label: 'Flash panel: which checkpoint runs are open' },
  ],
};

/**
 * ⛓⛓ SEEDLING GENERATED LEVELS G1 — **INSTALL THE GENERATOR, LAZILY.** The
 * `flash_seedling_gen` entry's build hooks need `procgenSeedling.js`
 * synchronously; the entry itself is light. The room module is loaded through a
 * COMPUTED specifier against `document.baseURI` (the randomizer wiring's
 * pattern: esbuild cannot see the string, so the bundle does not move, and the
 * base is the document in both builds) and installed into THIS instance of the
 * library. Until it lands, a build hook refuses by name. Headless: no document,
 * nothing to do — callers import `flashSeedlingGenBuild.js`.
 */
let seedlingGeneratorLoad = null;

/**
 * ⛓ seedling-js-panel-look — the look row's names (`procgenLook.GEN_LOOK_NAMES`), from the module the room
 * just loaded (a cache hit). Best effort: without them the row still offers "(none)" and the region's own
 * look, and the room builds either way, so a failure is a warning, not a failed load.
 */
function installLooks(importer, baseURI) {
  return Promise.resolve()
    .then(() => importer(new URL(SEEDLING_GEN_LOOK_MODULE_PATH, baseURI).href))
    .then((looks) => { installSeedlingGenLooks(looks); })
    .catch((err) => log('warn', `[FlashPanel Module] the Seedling look names (${SEEDLING_GEN_LOOK_MODULE_PATH}) `
      + `did not load — the generated room's Look row offers only (none) and the region's own look: ${err?.message ?? err}`))
    .then(() => true);
}
export function loadSeedlingGenerator({ baseURI = globalThis.document?.baseURI, importer = (url) => import(/* @vite-ignore */ url) } = {}) {
  if (seedlingGenRoomInstalled()) return Promise.resolve(true);
  if (!baseURI) return Promise.resolve(false);
  seedlingGeneratorLoad ??= importer(new URL(SEEDLING_GEN_ROOM_MODULE_PATH, baseURI).href)
    .then((room) => { installSeedlingGenRoom(room); return installLooks(importer, baseURI); })
    .catch((err) => {
      seedlingGeneratorLoad = null;
      log('error', `[FlashPanel Module] the Seedling generator (${SEEDLING_GEN_ROOM_MODULE_PATH}) did not load — `
        + `generated Seedling rooms cannot be built until the page is reloaded: ${err?.message ?? err}`);
      return false;
    });
  return seedlingGeneratorLoad;
}

export function register(registrationApi) {
  log('info', '[FlashPanel Module] Registering...');

  registrationApi.registerPanelComponent('flashPanel', FlashPanelUI);

  registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');

  // Region-atlas play-time binding: the glue publishes a boundary crossing as
  // user:regionMove, the same dialect the substrate bridges use.
  registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');

  // The registry is also populated by flashSeedlingLibrary's import side
  // effect; repeating it here is the standing convention (idempotent, guarded).
  if (!substrateRegistry.has(flashSeedlingEntry.id)) {
    substrateRegistry.register(flashSeedlingEntry);
  }
  if (!substrateRegistry.has(flashSeedlingGenEntry.id)) {
    substrateRegistry.register(flashSeedlingGenEntry);
  }
  loadSeedlingGenerator();
  loadDoorGateEvaluator();

  // Observe user:locationCheck as it flows through the dispatcher
  // chain, so the panel's "TP on UI click" feature can react to
  // clicks in the Regions/Locations/etc. panels without gating on
  // the event-bus layer (which doesn't carry this event). The
  // handler always propagates — it's observation-only.
  // user: + system:locationCheck — observe both, propagate same name.
  for (const evName of ['user:locationCheck', 'system:locationCheck']) {
    registrationApi.registerDispatcherReceiver(
      moduleInfo.name,
      evName,
      (data) => handleUserLocationCheckForFlashPanel(data, evName),
      { direction: 'up', condition: 'conditional', timing: 'immediate' }
    );
  }

  // Transport selection (read by FlashPanelUI at panel init; changing
  // it takes effect the next time a flash panel initializes). Mirrors
  // the moduleSettings.bounceDemo.renderer pattern.
  registrationApi.registerSettingsSchema({
    type: 'object',
    properties: {
      runtime: {
        type: 'string',
        default: 'auto',
        enum: ['auto', 'flash', 'wasm', 'js'],
        label: 'Runtime',
        description: "'auto' uses the SWFRecomp wasm page when the game's "
          + "flash_panel wiring provides one (runs in any browser), real "
          + "Flash otherwise | 'flash' forces the real-Flash <object> embed "
          + "(needs NPAPI Flash or Ruffle) | 'wasm' forces the wasm iframe | "
          + "'js' (Seedling only) plays the JavaScript model of the game "
          + "(seedlingDemo) in rectangles, no sound — GENERATED rooms only for now.",
      },
      // ⛓ Seedling solver-walk S1 — the Playback Bot's solver mode (no reinit).
      // ⛓ S2 — default ON since the solve moved into a worker under a budget (⚖ Q3).
      seedlingSolverWalk: {
        type: 'boolean',
        default: true,
        label: 'Seedling JS: Playback Bot uses the solver',
        description: "Runtime 'js' only, real (atlas) Seedling rooms. On: the Playback "
          + "Bot asks the real solver (seedlingDemo/solverBot) for the room's plan — "
          + "baiting and striking enemies, shoving and holding blocks, opening chests — "
          + "and plays it one key set per game tick, re-solving if the game leaves the "
          + "plan; a goal the solver declines is walked by the simple walker, with the "
          + "solver's reason in the bot's status (on by default). Off: the simple "
          + "walker only. The solve runs in a background worker: the room is HELD (the "
          + "game does not advance) while it plans — typically 0.01–3 s, shown as "
          + "'solving…' in the bot's status. The solve's budget is solver work, not "
          + "time, so the plan is the same on every machine; a solve that runs out "
          + "of it declines by name and the walker takes over; a declined goal is "
          + "offered to the solver again after a death, a crossing or 90 walked "
          + "ticks (at most 3 times). Generated rooms always use the simple walker.",
      },
      // ⛓ Seedling solver-walk O3 → DETERMINISTIC BUDGET (⚖ the user, 2026-10-05: "I want plans to be identical
      // on every machine") — the wasm engine's solve budget in WORK units (the twin of the JS page's
      // ?solverBudgetWork=). MIGRATION: it replaces `seedlingWasmSolverBudgetMs` (milliseconds); a value saved
      // under the old key is no longer read. ⛓ The default is `jsRuntimeSolver.SOLVER_BUDGET_WORK` (pinned by
      // `flashPanelSolverBudgetSettings.test.js`). ⛓ RECALIBRATE: 640 fine units (was 500 coarse) — the key is
      // unchanged because its meaning (work units) is.
      seedlingWasmSolverBudgetWork: {
        type: 'number',
        default: 640,
        minimum: 1,
        label: 'Seedling wasm: solver budget (work units)',
        description: "Runtime 'wasm', solver (atlas / vanilla) rooms. How much the Playback Bot's solver may "
          + "search for one room, counted in solver WORK (one unit per checkpoint the solver passes), never in "
          + "time — so the plan it plays is the same on every machine; a slow machine only takes longer to find "
          + "it (the game is HELD meanwhile). The solver searches without sword dashes first and then with them; "
          + "when the budget runs out and a plan is already in hand, that plan is played. Without one, the room "
          + "stays held and the solver is asked once more with 4× this budget, and only then does the walk stop, "
          + "saying why. Read at the start of each solve. To search with no limit, tick \"Seedling: solver — no work "
          + "limit\" instead (it overrides this number on both runtimes).",
      },
      // ⛓ SOLVER LIMIT OFF (⚖ the user 2026-11-10: "It was specifically in the panel that I wanted the option to disable
      // the timeout … then we should add a manual stop button"; "Which limit should off turn off?" → "Both"). A NAMED
      // choice, never "type 0": the neighbouring upgrade window already reads 0 as "the whole budget". Ticked, both
      // runtimes solve with the engine value 0 (`jsRuntimeSolver.SOLVER_BUDGET_NO_LIMIT`): no budget, no upgrade window,
      // no held retry. Off by default, so plans and every committed witness are unchanged. The Flash panel's Solver
      // section shows the same checkbox beside Stop.
      seedlingSolverNoWorkLimit: {
        type: 'boolean',
        default: false,
        label: 'Seedling: solver — no work limit',
        description: "Both runtimes, solver (atlas / vanilla) rooms. Ticked, the Playback Bot's solver searches each "
          + "room with NO work limit: no budget and no upgrade window, so every search runs to its own end, and the "
          + "\"4× budget\" retry never happens. The plan is still the same on every machine (nothing reads a clock), "
          + "but where the upgrade window cuts the search with dashes today, the plan may differ from the default's. "
          + "A solve that does not end by itself runs until the Solver section's Stop button (or the backstop, when "
          + "it is on). Read at the start of each solve.",
      },
      // ⛓ SOLVER LIMIT OFF — the wall-clock BACKSTOP (`jsRuntimeSolver.SOLVE_BACKSTOP_MS`, 300 s) as a setting, both
      // runtimes. It only ever FAILS a goal by name; it never picks an answer. "Off" is its own checkbox (a named
      // choice); the engine value of off is 0 ms. The LOAD backstop (`LOAD_BUDGET_MS`) is not this setting.
      seedlingSolverBackstopSeconds: {
        type: 'number',
        default: 300,
        minimum: 1,
        label: 'Seedling: solver backstop (seconds)',
        description: "Both runtimes, solver rooms. A safety net in wall-clock time: a solve still running this many "
          + "seconds after it started is stopped and the walk fails, saying so (nothing it found is played). It "
          + "never changes which plan is found; a slow machine only reaches it sooner. Read at the start of each solve.",
      },
      seedlingSolverBackstopOff: {
        type: 'boolean',
        default: false,
        label: 'Seedling: solver backstop off',
        description: "Both runtimes, solver rooms. Ticked, there is no wall-clock backstop: a solve runs until it "
          + "ends by itself or the Solver section's Stop button is pressed. Read at the start of each solve.",
      },
      // ⛓ Seedling SHOULD-STOP → DETERMINISTIC BUDGET — the anytime full pass's deadline in WORK units, with a
      // plan in hand (⛓ WINDOW WHOLE PASS: the whole pass stops there, not only its dash search)
      // (⚖ the user's "upgrade window", 2026-10-04: "Let's try 1000 ms for now." — carried over as its intent,
      // "upgrade briefly, then ship"). MIGRATION: it replaces `seedlingSolverUpgradeWindowMs` (milliseconds);
      // a value saved under the old key is no longer read. Default `jsRuntimeSolver.SOLVER_UPGRADE_WINDOW_WORK`
      // (⛓ RECALIBRATE: 80 fine units, was 40 coarse; ⛓ WINDOW 85, ⚖ the user 2026-10-07: 85 = the whole full
      // pass of the worst upgrading leg, L40).
      seedlingSolverUpgradeWindowWork: {
        type: 'number',
        default: 85,
        minimum: 0,
        label: 'Seedling: solver upgrade window (work units; 0 = the whole budget)',
        description: "Both runtimes, solver (atlas / vanilla) rooms. The Playback Bot's solver first "
          + "searches without sword dashes, then with them. Once a plan is in hand, this is how much solver "
          + "WORK (from the start of the solve) the second search may spend looking for a shorter plan with "
          + "sword dashes; past it, that search stops, and the plan in hand is played unless the second search "
          + "already finished with a shorter one. Counted in work, not time, so the choice is the same on every "
          + "machine. 0 gives it the whole solver budget. Read at the start of each solve.",
      },
      // ⛓ SOLVE PROGRESS — the panel's live view of the solver's progress stream (the tree, the tile map and the
      // work meter, `seedlingSolveProgressView.js`). ⛓ PANEL LAYOUT (slice `seedling-panel-layout`, ⚖ the user
      // 2026-10-24): RETIRED `seedlingSolveProgressView` (off | auto | always) and its "Solve Progress" button. The view
      // always listens; the panel's collapsible Solver section shows it (its open state is per viewer, in
      // `flashPanel_sections`), and the progress line under the game shows every solve. A value saved under the old
      // key is read ONCE, as the section's first state (`always` → open), and never again.
      // ⛓ SOLVE PROGRESS S1 — ⚖ the user 2026-10-17: the refresh rate is a SETTING (1000 / 250 / 100 / 50 ms, default
      // 100 "for now"). It rides the solve's ENVELOPE as `progressIntervalMs` beside `progress: true`, never the
      // request (plans stay byte-identical), and the worker's tap clamps it to the list (`progressIntervalMs`). One
      // setting for both runtimes (the wasm engines use the same worker service). Read at each solve's start.
      seedlingSolveProgressIntervalMs: {
        type: 'number',
        enum: [...SOLVE_PROGRESS_INTERVALS_MS],
        default: SOLVE_PROGRESS_INTERVAL_MS,
        label: 'Seedling: solve progress refresh rate (ms between updates, at most)',
        description: "Both runtimes, solver rooms. How often, at most, the solver's progress view is updated while a "
          + "solve runs: once per this many milliseconds. It is a ceiling, not a rate: the solver reports only at its "
          + "own checkpoints, so a long stretch of work between two checkpoints shows no update however fast this "
          + "is set. Applies from the next solve. Watching never changes the plan the solver finds.",
      },
      // ⛓ KILLLOCK HOOK — the model's kill-lock body switches K1–K5, one boolean each, defaulted to
      // `KILLLOCK_BODIES_DEFAULTS` (`seedlingKillLockSettings.js`).
      ...killLockSchemaProps(),
      // ⛓ CONTACT HOOK — the model's contact switches, one boolean each, generated from `CONTACT_FIDELITY_KEYS` and
      // defaulted to `CONTACT_FIDELITY_DEFAULTS` (`seedlingContactSettings.js`).
      ...contactSchemaProps(),
      // ⛓ AXE_DODGE HOOK — fidelity's `solverBot.AXE_DODGE_ASK_PER_PREVIEW`: default | on | off, `default` = the
      // model's own value (`seedlingAxeDodgeSettings.js` says why it is not a boolean).
      ...axeDodgeSchemaProps(),
      // ⛓ DASH-ONLY WINDOW — the JS arc's `dashOnlyWindowHook.DASH_ONLY_WINDOW`: default | on | off, the same way.
      ...dashOnlyWindowSchemaProps(),
      // ⛓ DASH-SHAPE STAMP — solverBot's three SEEDLING DB dash switches: default | on | off each, the same way.
      ...dashShapeSchemaProps(),
      // ⛓ GRAPHICS G1 — the JS page's cosmetic switches: graphics (rects | a pack stack) and camera (room | follow).
      // Applied live, never a re-mount (`seedlingGraphicsSettings.js`).
      ...graphicsSchemaProps(),
      // ⛓ GAME SPEED — the JS page's speed, 1x | 2x | 4x: presentation only, applied live (`seedlingGameSpeedSettings.js`).
      ...gameSpeedSchemaProps(),
      // ⛓ SOUND EFFECTS — the JS page's sound on/off and volume (applied live), and its ▶ Start mode (`seedlingSoundSettings.js`).
      ...soundSchemaProps(),
      // ⛓ USE THE SAVE — the JS runtime's per-room save, read and written only when on (default OFF; `seedlingJsSave.js`).
      ...jsSaveSchemaProps(),
      // ⛓ CHECKPOINTS (S3) — record each level arrival of a JS walk as a checkpoint (default ON; `seedlingCheckpointStore.js`).
      ...checkpointsSchemaProps(),
      // ⛓ USE THE SAVE — the Flash (Ruffle) save `…/shrumsave`, seen by the game only when on (default OFF; `seedlingRuffleSave.js`).
      ...ruffleSaveSchemaProps(),
      // ⛓ TOUCH CONTROLS — generic: on-screen controls for a game whose config declares `touch_controls` (auto | on | off).
      ...touchControlsSchemaProps(),
    },
  });

  registrationApi.registerEventBusSubscriberIntent('stateManager:rulesLoaded');
  // ⛓ Seedling JS J1: the panel re-initializes when `runtime` changes.
  registrationApi.registerEventBusSubscriberIntent('settings:changed');
  registrationApi.registerEventBusSubscriberIntent('stateManager:inventoryChanged');
  registrationApi.registerEventBusSubscriberIntent('stateManager:ready');
  registrationApi.registerEventBusSubscriberIntent('stateManager:snapshotUpdated');
  registrationApi.registerEventBusSubscriberIntent(FLASH_SEEDLING_LOAD_REGION_EVENT);
  // ⛓ LOOP-MODE RESTART — the glue hears the loops' reset (`seedlingRegionGlue.handleLoopReset`).
  registrationApi.registerEventBusSubscriberIntent(LOOP_RESET_EVENT);
  // ⛓ PLAY CLOCK — a region change and Loop mode turning on read the game's clock at once (`seedlingPlayClock.js`).
  for (const event of PLAY_CLOCK_SAMPLE_EVENTS) registrationApi.registerEventBusSubscriberIntent(event);
  // ⛓ AUTO-SHOW — stage a solve the Solve Progress view can be watched on (`seedlingSolveDemo.js`).
  registrationApi.registerEventBusSubscriberIntent(SOLVE_DEMO_EVENT);
  // ⛓ seedling-checkpoints-idb — the Storage panel deleted the checkpoint database: the Checkpoints table forgets it.
  registrationApi.registerEventBusSubscriberIntent('storagePanel:databaseCleared');

  /**
   * ⛔⛔ **THE READOUT EVENT NEEDS A REGISTERED PUBLISHER, AND WITHOUT ONE THE
   * PUBLISH IS SKIPPED WITH A `warn` AND NOTHING ELSE.** `eventBus.publish`
   * (`app/core/eventBus.js:126-129`) checks the publisher registry and
   * `return`s — it does not throw — so `seedlingRegionGlue._itemFound`'s own
   * `try/catch` (written for *"a bus that refuses an unknown event"*) never
   * fires, its `stats.itemsFound` still counts the find, and the panel's
   * subscriber is simply never called.
   *
   * ⛓ MEASURED ON THE REAL PAGE (P1-e run 4, `panel-check`): the glue reported
   * `locationChecks: 1, itemsFound: 1`, the panel log carried
   * *"found Light for you at \"Level 030 - Torchpickup\""* — written by the
   * glue's own `_log`, not by the subscriber — and the readout element was
   * still `{display:"none", headline:"", rows:""}`. The console said exactly
   * why:
   *
   *     [WARN] [eventBus] Publisher flashPanel not registered for event
   *     flashSeedling:apItemFound. Call registerEventBusPublisher first.
   *
   * ⚠ This is an M1 defect, latent since the event was introduced: nothing in
   * production wired the check binding until P1, so nothing ever published it.
   * `flashPanelUI.test`-less code plus a counter incremented BEFORE the publish
   * is what let a producer's view and a consumer's view disagree in silence.
   */
  registrationApi.registerEventBusPublisher(AP_ITEM_FOUND_EVENT);
  registrationApi.registerEventBusSubscriberIntent(AP_ITEM_FOUND_EVENT);
  // ⛓ Seedling generated G4 — a door the host refused. The same defect, found
  // again by the G4 box gate: published unregistered, the page dropped it.
  registrationApi.registerEventBusPublisher(DOOR_LOCKED_EVENT);
  // ⛓ RE1 (reconnect) — the resets after which the glue re-derives the game-state events: the client's applied
  // Connected state, and a rules reload that re-mounted nothing (published by this panel, heard by the glue).
  registrationApi.registerEventBusSubscriberIntent(CONNECTED_STATE_APPLIED_EVENT);
  registrationApi.registerEventBusPublisher(RULES_RELOADED_IN_PLACE_EVENT);
  registrationApi.registerEventBusSubscriberIntent(RULES_RELOADED_IN_PLACE_EVENT);

  // Self-activation on a region load (see `activateOnLoadRegion`).
  registrationApi.registerEventBusPublisher('ui:activatePanel');
  // ⛓ Seedling JS J2 — the playback controller's LATE refusal (same trap a
  // third time: unregistered, the publish is skipped with a warn).
  registrationApi.registerEventBusPublisher(PLAYBACK_WALK_FAILED_EVENT);
  // ⛓ solver-walk S2 — the live walk's note ("solving…", a decline, a retry).
  registrationApi.registerEventBusPublisher(PLAYBACK_WALK_NOTE_EVENT);
  // ⛓ PLAY CLOCK — the game's own clock, reported to Loops (`seedlingPlayClock.js`).
  registrationApi.registerEventBusPublisher(PLAY_CLOCK_EVENT);
  // ⛓ SOLVER ROUTES (slice region-tiles-solver-path) — a room's solver route changed (`seedlingSolveRoutes.js`).
  registrationApi.registerEventBusPublisher(ROUTES_UPDATED_EVENT);
  // ⛓ SOLVE AHEAD (slice seedling-solve-ahead) — the ahead chain's events (`adopted`, `mismatch` with its fields, …),
  // and the bot's route it reads (display-only for the bot: nothing it chooses is read back).
  registrationApi.registerEventBusPublisher(SOLVE_AHEAD_EVENT);
  registrationApi.registerEventBusSubscriberIntent(PLAN_UPDATED_EVENT);

  log('info', '[FlashPanel Module] Registration complete.');
}

/**
 * Dispatcher receiver for user:locationCheck. Observes the event
 * (handing it to the active panel so it can teleport on UI click),
 * then propagates up the chain so the normal client/stateManager
 * flow continues.
 */
function handleUserLocationCheckForFlashPanel(eventData, eventName = 'user:locationCheck') {
  try {
    if (activePanelInstance && typeof activePanelInstance.handleUserLocationCheck === 'function') {
      activePanelInstance.handleUserLocationCheck(eventData);
    }
  } catch (e) {
    log('error', '[FlashPanel Module] handleUserLocationCheck error:', e);
  }
  if (moduleDispatcher && typeof moduleDispatcher.publishToNextModule === 'function') {
    moduleDispatcher.publishToNextModule(
      moduleInfo.name,
      eventName,
      eventData,
      { direction: 'up' }
    );
  }
}

export function setActivePanelInstance(instance) {
  activePanelInstance = instance;
}

/**
 * The region-atlas glue, or null when the module hasn't initialized. The panel
 * hands it every adapter it builds (see FlashPanelUI), and the verify script
 * reads its stats.
 */
export function getSeedlingRegionGlue() {
  return seedlingRegionGlue;
}

/** ⛓ PLAY CLOCK — the reporter of the game's own clock (`seedlingPlayClock.js`), or null; the in-app rows read its stats. */
let seedlingPlayClock = null;
export function getSeedlingPlayClock() {
  return seedlingPlayClock;
}

/**
 * ⛓ SOLVE PROGRESS — the Playback Bot controllers' wasm engine solve services that exist now (the JS page's own
 * service is the panel's to read, off its page). The progress view re-reads this every second.
 */
let seedlingPlaybackControllers = [];
/** ⛓ SOLVE AHEAD — the Playback Bot's last published route (`playbackBot:planUpdated`), or null. */
let lastBotPlan = null;
/**
 * ⛓ SOLVER ROUTES — every solve service the page can reach now: the active panel's JS runtime page's, then each
 * wasm engine's. The same list the panel's own Solver section listens to (`FlashPanelUI._solveServices`), read
 * through the same public surface.
 */
export function getSeedlingSolveServices() {
  const out = [];
  try {
    const svc = activePanelInstance?.seedlingPlaybackSurface?.()?.jsRuntime?.playback?.solveService ?? null;
    if (svc) out.push(svc);
  } catch { /* the page is not up */ }
  try { out.push(...getSeedlingWasmSolveServices()); } catch { /* not initialized */ }
  // ⛓ SOLVE AHEAD — and each runtime's AHEAD service (marked `isAhead`: the route store keeps its routes apart)
  try {
    const page = activePanelInstance?.seedlingPlaybackSurface?.()?.jsRuntime?.solveAhead?.aheadService ?? null;
    if (page) out.push(page);
  } catch { /* the page is not up */ }
  for (const c of seedlingPlaybackControllers) {
    try { const a = c?.wasmAheadService?.() ?? null; if (a) out.push(a); } catch { /* not built */ }
  }
  return out;
}

export function getSeedlingWasmSolveServices() {
  return seedlingPlaybackControllers.map((c) => c?.wasmSolveService?.() ?? null).filter(Boolean);
}

/** ⛓ UI HANDOVER (slice seedling-solve-ahead-ui-handover) — each wasm engine's AHEAD service (marked `isAhead`). */
export function getSeedlingWasmAheadServices() {
  return seedlingPlaybackControllers.map((c) => c?.wasmAheadService?.() ?? null).filter(Boolean);
}

/** ⛓ UI HANDOVER — the level the wasm game is in (the first engine that knows), or null. */
export function getSeedlingWasmLiveLevel() {
  for (const c of seedlingPlaybackControllers) {
    try { const l = c?._wasmEngine?.liveLevel?.(); if (Number.isInteger(l)) return l; } catch { /* not built */ }
  }
  return null;
}

/** ⛓ SOLVE AHEAD — the wasm engines' ahead chains with their engines' stats (rows and diagnostics; read-only). */
export function getSeedlingWasmAheadChains() {
  return seedlingPlaybackControllers.map((c) => {
    const api = c?.aheadApi?.({ transport: 'wasm' }) ?? null;
    return api ? { api, engineStats: c._wasmEngine?.stats ?? null } : null;
  }).filter(Boolean);
}

// Test/diagnostic handle (used by scripts/procgen/check-seedling-wasm-
// bridge.mjs to reach the live adapter).
export function getActivePanelInstance() {
  return activePanelInstance;
}

/**
 * ⛓ SEEDLING T2b (U1) — **A REGION LOAD BRINGS THE PANEL FORWARD**, the rule
 * every other substrate panel already follows (bounce `flashSubstrate/index.js`,
 * maze `mazeRoom/index.js`, jta). Without it a return from a maze region into a
 * placed Seedling room left the Maze Room tab in front, showing *"Currently
 * playing Seedling (region atlas)"*, and the person had to find the tab.
 *
 * Skipped when loops' "Keep this panel focused" pins another panel
 * (`isFocusLocked`); the glue still takes the region, only the tab switch is
 * suppressed.
 */
export function activateOnLoadRegion(bus, isFocusLocked, focusGame) {
  if (isFocusLocked?.()) return false;
  bus?.publish?.('ui:activatePanel', { panelId: moduleInfo.componentType, ensure: false });
  // ⛓ T2b U2a — and the KEYBOARD with it. A tab that was already in front
  // gets no 'show', so the focus is asked for here too.
  focusGame?.('a region load activated the panel');
  return true;
}

/**
 * ⛓ OBSTACLE EVENTS — the loaded slot's game-state events (`runtimeEventsOf`), re-read only when the rules
 * payload changes (a preset switch).
 */
let _eventsCache = { payload: undefined, events: [] };
function eventsOfLoadedSlot() {
  const payload = getLastRawJsonData?.() ?? null;
  if (payload !== _eventsCache.payload) {
    const rules = rulesOfRawPayload(payload);
    _eventsCache = { payload, events: rules ? runtimeEventsOf(rules, playerOfRawPayload(payload) ?? '1').events : [] };
  }
  return _eventsCache.events;
}

/**
 * ⛓ RE1 — which rules are loaded: the raw payload's `source` (a server build's is `server:<seed>:P<slot>`) and slot.
 * Null before any load.
 */
function rulesIdentityOfLoaded() {
  const payload = getLastRawJsonData?.() ?? null;
  if (!payload) return null;
  return `${payload.source ?? ''}|${playerOfRawPayload(payload) ?? ''}`;
}

export function initialize(moduleId, priorityIndex, initializationApi) {
  log('info', `[FlashPanel Module] Initializing with priority ${priorityIndex}...`);
  // ⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08: "Just delete them") — the S3 checkpoint sets lived in
  // localStorage (`seedlingCheckpoints_*`); they now live in IndexedDB only. Deleted here, once per boot (a no-op
  // after the first), not migrated.
  const purged = purgeLegacyCheckpointKeys();
  if (purged.length) log('info', `[FlashPanel Module] deleted ${purged.length} old localStorage checkpoint set(s): ${purged.join(', ')}`);
  moduleDispatcher = initializationApi.getDispatcher();
  _moduleEventBus = initializationApi.getEventBus();

  // Region-atlas play-time binding. Started unconditionally: it is inert until
  // a preset whose sidecars name the flash_seedling substrate is loaded, and
  // subscribing here (rather than when a flash region first appears) is what
  // keeps it ahead of procgenPlayer's start-region publish.
  /** ⛓ LOGICAL LINKS — the two Playback Bot controllers, filled below (the glue asks whether either walks). */
  const playbackControllers = [];
  seedlingRegionGlue = new SeedlingRegionGlue({
    eventBus: getModuleEventBus(),
    getDispatcher: () => moduleDispatcher,
    loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
    getPanel: () => activePanelInstance,
    // G4 — the HOST enforces a generated door's AP gate: the same evaluator
    // the logic uses, over the state manager's latest snapshot.
    canPass: createDoorGate({
      getSnapshot: () => stateManagerProxySingleton.getLatestStateSnapshot?.() ?? null,
      getStaticData: () => stateManagerProxySingleton.getStaticData?.() ?? null,
      getSnapshotInterface: snapshotInterfaceLoader.get,
    }),
    // ⛓ LOGICAL LINKS — no position is read while a Playback Bot walk is in flight (its route credits its links).
    isBotWalking: () => playbackControllers.some((c) => c?.busy?.() === true),
    // ⛓ RESTART — the Menu panel's Restart re-takes procgenPlayer's start hop when the start is ours.
    getProcgen: () => ({
      getResolvedStartRegion: initializationApi.getModuleFunction?.('procgenPlayer', 'getResolvedStartRegion'),
      getRegionInfo: initializationApi.getModuleFunction?.('procgenPlayer', 'getRegionInfo'),
      retakeStartHop: initializationApi.getModuleFunction?.('procgenPlayer', 'retakeStartHop'),
      // ⛓ TELEPORT TOOL — which region of ours is a level (`teleportTool`'s spot → region).
      getWarehouse: initializationApi.getModuleFunction?.('procgenPlayer', 'getWarehouse'),
    }),
    // ⛓ RESTART — a walk in flight is stopped before the warp (the bot re-plans from the start), and so is a wasm
    // engine that is idle but still DRIVING; only the walks are counted (`stopBotWalksOf`).
    stopBotWalks: () => stopBotWalksOf(playbackControllers),
    // ⛓ WALK IDENTITY — after that stop, the wasm engines watch for the Restart's start-hop arrival (held at its landing).
    expectBotArrivals: () => playbackControllers.filter((c) => c?.expectArrival?.() === true).length,
    // ⛓ OBSTACLE EVENTS — the runtime collector: the loaded slot's game-state events, collected on the GAME's flag
    // as a local event check (forced: the game is the truth, not the logic's reach), never a server check.
    getEvents: eventsOfLoadedSlot,
    collectEvent: (location) => stateManagerProxySingleton.checkLocation(location, true, true),
    // ⛓ RE1 — the loaded rules' identity: the collector's records survive a reset of the SAME rules only.
    getRulesIdentity: rulesIdentityOfLoaded,
    // ⛓ LOOP-MODE RESTART — the loops' reset warps the game only where the declared start is a Seedling room.
    getLoop: () => ({
      isLoopModeActive: () => initializationApi.getModuleFunction?.('loops', 'isLoopModeActive')?.() === true,
      getCurrentRegion: () => initializationApi.getModuleFunction?.('gameState', 'getCurrentRegion')?.() ?? null,
      getStartRegions: () => initializationApi.getModuleFunction?.('gameState', 'getState')?.()?.startRegions ?? [],
      getActionQueue: () => initializationApi.getModuleFunction?.('loops', 'getLoopState')?.()?.getActionQueue?.() ?? [],
    }),
  });
  seedlingRegionGlue.start();

  // ⛓ PLAY CLOCK (⚖ "Drain play time too") — in Loop mode, the GAME's clock (`botStatus().game_time`) on the JS and
  // wasm runtimes, reported as `substrate:playClock` for the AP region the game plays. Loops keeps a report only for
  // a substrate that declares `loopSupport.playClock` (flash_seedling, flash_seedling_gen).
  seedlingPlayClock = new SeedlingPlayClock({
    eventBus: getModuleEventBus(),
    getSurface: () => activePanelInstance?.seedlingPlaybackSurface?.() ?? null,
    getGame: () => activePanelInstance?.adapter?._getFlash?.() ?? null,
    getRegion: () => initializationApi.getModuleFunction?.('gameState', 'getCurrentRegion')?.() ?? null,
    isLoopModeActive: () => initializationApi.getModuleFunction?.('loops', 'isLoopModeActive')?.() === true,
    isParked: () => seedlingRegionGlue?.binding?.active === false,
  });
  seedlingPlayClock.start();

  // ⛓ Seedling JS J2 — the Playback Bot's controller for generated rooms. It
  // reads the live panel on every call (a preset switch replaces the iframe),
  // and refuses by name under any runtime but 'js' (⛓ W2: the atlas instance also walks on 'wasm').
  const playbackDeps = {
    getSurface: () => {
      const surface = activePanelInstance?.seedlingPlaybackSurface?.() ?? null;
      // ⛓ W2 — the check binding: the wasm engine hands it each host botStart's arming window (⚖ W0-Q1).
      return surface ? { ...surface, region: seedlingRegionGlue?.binding?.region ?? null,
        checkBinding: seedlingRegionGlue?.checkBinding ?? null,
        // ⛓ W7 — the glue query the wasm engine asks before it holds an arrival.
        swapState: () => seedlingRegionGlue?.swapState?.() ?? null,
        // ⛓ ARRIVAL JITTER — push the glue's queued teleport in the turn the engine saw its door land.
        pushSwap: () => seedlingRegionGlue?.pushQueuedTeleports?.() ?? false,
        // ⛓ LOGICAL LINKS — the route's link, credited by the region binding (no walk).
        creditLink: (name) => seedlingRegionGlue?.creditLogicalLink?.(name) ?? { ok: false, reason: 'no region glue' } } : null;
    },
    log: (msg, level) => {
      activePanelInstance?._panelLog?.(msg, level);
      log(level === 'warn' ? 'warn' : 'info', msg);
    },
    // A LATE refusal reaches the bot as a named status, never a silent wait.
    onWalkFailed: (e) => getModuleEventBus()?.publish?.(PLAYBACK_WALK_FAILED_EVENT, e),
    // ⛓ S2 — "solving…" (and a decline / a retry) reaches the bot's status line.
    onWalkNote: (e) => getModuleEventBus()?.publish?.(PLAYBACK_WALK_NOTE_EVENT, e),
    // ⛓ SOLVE AHEAD — the chain's events, on the bus (rows and the panel read them).
    onAheadEvent: (e) => {
      getModuleEventBus()?.publish?.(SOLVE_AHEAD_EVENT, e);
      // ⛓ UI HANDOVER (slice seedling-solve-ahead-ui-handover) — and the Solver section switches to an adopted ahead solve
      try { activePanelInstance?.onSolveAheadEvent?.(e); } catch { /* display only */ }
    },
    // ⛓ SOLVE AHEAD — the bot's last route, for a runtime that comes up after it was published.
    getLastPlan: () => lastBotPlan,
    // ⛓ SOLVE AHEAD — the region glue re-boots the JS page on every arrival it owns (`_beginArrival`'s teleport).
    hostArrivals: () => seedlingRegionGlue?.binding?.active === true,
  };
  // ⛓ WG — generated rooms walk on wasm too: the engine stages the MOUNTED set the generated arm delivered.
  const genController = new SeedlingPlaybackController({
    ...playbackDeps,
    wasm: true,
    wasmLevelSetOf: (surface) => surface?.wasm?.levelSet ?? null,
  });
  setSeedlingPlaybackController(genController);
  // ⛓ J3 — the same page and walker, the atlas rooms' name → cell map.
  const atlasController = new SeedlingPlaybackController({
    ...playbackDeps,
    substrate: SEEDLING_ATLAS_PLAYBACK_SUBSTRATE,
    resolve: resolveSeedlingAtlasGoal,
    mapOf: (surface) => surface?.atlas ?? null,
    // ⛓ W2 — real rooms also walk under the wasm runtime (solve at arrival, one host tape).
    wasm: true,
    // ⛓ VANILLA MAP — staged from the rooms an arm DELIVERED (the vanilla rewrite), else the map document.
    wasmDeliveredSetOf: (surface) => surface?.wasm?.deliveredSet ?? null,
  });
  setSeedlingAtlasPlaybackController(atlasController);
  playbackControllers.push(genController, atlasController);
  seedlingPlaybackControllers = playbackControllers;

  // ⛓ AFTER the glue's own subscription, so the arrival is queued before the
  // tab switch that resumes the game's page.
  const activationBus = getModuleEventBus();
  const onLoadRegionActivate = () => activateOnLoadRegion(activationBus,
    initializationApi.getModuleFunction?.('loops', 'isFocusLocked'),
    (why) => activePanelInstance?.focusGame?.(why));
  const offActivate = activationBus.subscribe(FLASH_SEEDLING_LOAD_REGION_EVENT, onLoadRegionActivate);

  // ⛓ SOLVER ROUTES — the page's route store: where the services are, the bus its event goes out on; a new world
  // (rules loaded) forgets every room's route. Fed only while a map panel wants it (`solveRoutes.want`).
  configureSolveRoutes({
    getServices: getSeedlingSolveServices,
    publish: (event, data) => activationBus.publish(event, data),
  });
  // ⛓ SOLVE AHEAD — the bot's route → each controller's runtime (a route that is not the controller's is left alone).
  // A new world cancels every chain (its rooms are gone).
  const onBotPlan = (plan) => {
    lastBotPlan = plan ?? null;
    for (const c of playbackControllers) { try { c.setAheadRoute(plan); } catch { /* a controller's bug */ } }
  };
  const offBotPlan = activationBus.subscribe(PLAN_UPDATED_EVENT, onBotPlan);
  const onRulesLoadedCancelAhead = () => {
    lastBotPlan = null;
    for (const c of playbackControllers) { try { c.cancelAhead('a new world'); } catch { /* gone */ } }
  };
  const offAheadClear = activationBus.subscribe('stateManager:rulesLoaded', onRulesLoadedCancelAhead);
  const onRulesLoadedClearRoutes = () => solveRoutes.clear();
  const offRoutesClear = activationBus.subscribe('stateManager:rulesLoaded', onRulesLoadedClearRoutes);

  log('info', '[FlashPanel Module] Initialization complete.');

  return () => {
    if (typeof offActivate === 'function') offActivate();
    else activationBus.unsubscribe?.(FLASH_SEEDLING_LOAD_REGION_EVENT, onLoadRegionActivate);
    if (typeof offBotPlan === 'function') offBotPlan();
    else activationBus.unsubscribe?.(PLAN_UPDATED_EVENT, onBotPlan);
    if (typeof offAheadClear === 'function') offAheadClear();
    else activationBus.unsubscribe?.('stateManager:rulesLoaded', onRulesLoadedCancelAhead);
    for (const c of playbackControllers) { try { c.cancelAhead('the module stopped'); } catch { /* gone */ } }
    lastBotPlan = null;
    if (typeof offRoutesClear === 'function') offRoutesClear();
    else activationBus.unsubscribe?.('stateManager:rulesLoaded', onRulesLoadedClearRoutes);
    solveRoutes.clear();
    configureSolveRoutes({ getServices: () => [], publish: () => {} });
    if (seedlingRegionGlue) { seedlingRegionGlue.stop(); seedlingRegionGlue = null; }
    if (seedlingPlayClock) { seedlingPlayClock.stop(); seedlingPlayClock = null; }
    setSeedlingPlaybackController(null);
    setSeedlingAtlasPlaybackController(null);
  };
}

export function getDispatcher() {
  return moduleDispatcher;
}

export function getModuleEventBus() {
  if (_moduleEventBus) return _moduleEventBus;
  return {
    publish: (event, data) => eventBus.publish(event, data, 'flashPanel'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'flashPanel'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'flashPanel'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

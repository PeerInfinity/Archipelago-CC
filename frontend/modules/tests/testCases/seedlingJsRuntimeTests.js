/**
 * Seedling JS runtime (slice J1) — a GENERATED Seedling room played in the
 * flash panel by the JavaScript model instead of the wasm build.
 *
 * With `moduleSettings.flashPanel.runtime: 'js'` the panel mounts
 * `seedlingDemo/jsRuntime.html`, which speaks the wasm page's `__swfBridge`
 * contract; the host glue is unchanged. The row loads `seedling_generated_room`,
 * waits for the panel's own AP load (the generated arm: delivery, reset, bind),
 * then walks the start room BY KEYS — synthetic `keydown`/`keyup` on the game
 * canvas, exactly what a person's keyboard sends — to the AP item and then onto
 * the door to the other generated room, and asserts what the APP saw: the
 * location checked in the state manager, and the AP region moved in gameState.
 *
 * ⛔ The route is planned off the rooms the PAGE mounted (its test handle
 * `__seedlingJsRuntime`), never typed; the keys are steered closed-loop off the
 * live position. That is a test's fingers (`jsRuntimeTestWalk.js`), not the
 * playback bot — the bot is slice J2.
 *
 * Needs no wasm artifact, which is why it can be an in-app row at all (the
 * wasm flavour of the same walk is the box gate
 * `check-seedling-generated-room-play.mjs`). It sets the runtime setting as a
 * SESSION override and restores the previous value however it ends.
 */

import { registerTest as registerRow } from '../testRegistry.js';
// ⛓ RE2 — every row here starts with no Seedling JS save and leaves the saves as it found them (`jsSaveIsolation.js`).
import { isolatesJsSaves } from '../jsSaveIsolation.js';
import { showAllOff } from '../showAllBox.js';
// ⚖ Q1 (the maintainer 2026-12-03) as ruled by js-31 after W0: two solver rows play at 4× (`seedlingJsTestSpeed.js`); `atTestSpeed` marks them.
import { atSeedlingJsTestSpeed } from '../seedlingJsTestSpeed.js';

const registerTest = (def) => registerRow({ ...def, testFunction: isolatesJsSaves(def.testFunction) });
/** A row played at the test game speed (⚖ Q1, 4×). */
const atTestSpeed = (fn) => atSeedlingJsTestSpeed(fn);
import settingsManager from '../../../app/core/settingsManager.js';
import { stateLevel } from '../../flashPanel/seedlingSolveHandover.js';
import { BUILD_SPAWN } from '../../seedlingDemo/seedlingBootSpawn.js';
import { getActivePanelInstance, getSeedlingPlayClock, getSeedlingRegionGlue, getSeedlingSolveServices, getSeedlingWasmAheadChains } from '../../flashPanel/index.js';
// ⛓ seedling-checkpoint-resume — light: the resume module imports nothing statically.
import { apStateAtArrival, makeCheckpointRecord, resumeSeedlingCheckpoint, solveRequestIdentity } from '../../flashPanel/seedlingCheckpointResume.js';
import { CHECKPOINTS_DB_NAME, createCheckpointIdbBackend } from '../../flashPanel/seedlingCheckpointIdb.js';
import { CONTROLS as STORAGE_CONTROLS, dialogs as storageDialogs } from '../../storagePanel/storagePanelUI.js';
import { openStoragePanel } from '../../storagePanel/index.js';
import { listDatabases } from '../../storagePanel/idbDatabases.js';
import { CHECKPOINT_RESUME_SOURCE } from '../../flashPanel/seedlingRegionGlue.js';
import { ROUTES_UPDATED_EVENT, solveRoutes } from '../../flashPanel/seedlingSolveRoutes.js';
import { SOLVE_AHEAD_EVENT } from '../../seedlingDemo/solveAheadCore.js';
import { getPanelInstances as regionMapPanelInstances } from '../../regionMap/index.js';
import panelManager from '../../../app/core/panelManager.js';
import { PLAY_CLOCK_EVENT } from '../../flashPanel/seedlingPlayClock.js';
import { RUFFLE_VERSION } from '../../flashPanel/ruffleCdn.js';
import { cachesText, churnText } from '../../flashPanel/seedlingSolveProgress.js';
import { DANGER_COLOUR } from '../../flashPanel/seedlingSolveProgressView.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { returnKey, returnSpawnTable } from '../../flashPanel/seedlingReturnSpawns.js';
import { GOAL_ITEM } from '../../procgenCore/goalItem.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { AUTO_OPEN_SETTING } from '../../manaPanel/manaRow2.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { CAMERA_SETTING_KEY, GRAPHICS_SETTING_KEY } from '../../flashPanel/seedlingGraphicsSettings.js';
import { CUSTOM_SET_NOT_PLAYABLE, unservedAtlasWhy } from '../../flashPanel/seedlingRandomizerEligibility.js';
// ⛓ S4 — light (each imports nothing heavy): the bundle writer, the host caches, the lab's announce event.
import { writeBundle } from '../../presets/documentBundle.js';
import { atlasCache } from '../../procgenCore/atlasCache.js';
import { levelSetCache } from '../../procgenCore/levelSetCache.js';
import { layOutEntrances } from '../../procgenCore/entranceLayout.js';
import { LAB_EVENTS } from '../../procgenCore/labProtocol.js';

/**
 * ⛔ The walk helper imports `levelWorld.js`; a static import here would put
 * the JS model in `dist/bundle.js` (this file is a static import of
 * `init-bundled.js`). Reached through a computed, document-relative specifier
 * instead — `flashPanelUI._startSeedlingRandomizer`'s pattern.
 */
const loadWalk = () => import(/* @vite-ignore */ new URL(
    'modules/seedlingDemo/jsRuntimeTestWalk.js', document.baseURI).href);

const PRESET_PATH = './presets/seedling_generated_room/AP_1/AP_1_rules.json';
const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const CODE_FOR = Object.freeze({ left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' });
const STEP_MS = 40;

/**
 * The row's CATEGORY, which picks its CI batch (testBatches.js): the JS-runtime rows are `seedling-js`; the wasm
 * and Flash rows (a wasm row boots the recompiled game, which needs the WebGPU launch) are `seedling-wasm`. Split on
 * 2026-10-28, when the one batch reached 94 % of its budget. Batch membership only: no row's logic depends on it.
 * The first Restart row and the wasm rows registered after it name `seedling-wasm-restart-lab`'s category themselves (2026-12-26).
 */
const seedlingRuntimeCategory = (id) => (id.startsWith('seedling-js-') ? 'Seedling JS runtime' : 'Seedling wasm runtime');

function readCurrentRegion() {
    try {
        const gs = getGameStateSingleton();
        return gs?.getCurrentRegion?.() ?? gs?.currentRegion ?? null;
    } catch { return null; }
}

function frameOf(panel) {
    const el = panel ? document.getElementById(panel.flashObjectId) : null;
    try { return el?.contentWindow ?? null; } catch { return null; }
}

/** Hold exactly `held` (tape key names) on the frame's canvas, releasing the rest. */
function makeKeys(win) {
    const canvas = win.document.querySelector('canvas');
    const down = new Set();
    const send = (type, code) => canvas.dispatchEvent(new win.KeyboardEvent(type, {
        code, key: code, bubbles: true, cancelable: true,
    }));
    return {
        hold(held) {
            const want = new Set([...held].map((k) => CODE_FOR[k]).filter(Boolean));
            for (const c of [...down]) if (!want.has(c)) { send('keyup', c); down.delete(c); }
            for (const c of want) if (!down.has(c)) { send('keydown', c); down.add(c); }
        },
        releaseAll() { this.hold(new Set()); },
    };
}

/** Walk the live run to `to` in its current room; resolves when `until()` or the route ends. */
async function walkTo(tc, rt, keys, to, { allow = [], until = () => false, maxMs = 30000 } = {}) {
    const { cellOf, routeWalker, tileRoute } = await loadWalk();
    const run = rt.run;
    const route = tileRoute(rt.mounted.records.get(run.level), cellOf(run.state.x, run.state.y), to, { allow });
    tc.reportCondition(`a route from the player's cell to (${to.tx},${to.ty}) in level ${run.level}`, !!route);
    if (!route) return false;
    const walker = routeWalker(route);
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
        if (until()) break;
        const live = rt.run;
        if (!live) break;
        keys.hold(walker.next(live.state.x, live.state.y));
        if (walker.done && !until()) break;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, STEP_MS));
    }
    keys.releaseAll();
    return until() || walker.done;
}

export async function seedlingJsRuntimePlaysGeneratedRoom(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    let keys = null;
    try {
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        tc.log('runtime = js (session override); loading seedling_generated_room…');
        // ⛔ THE PRODUCTION LOAD PATH, NOT `loadRulesFromFile`. The panel reads
        // the rules through stateManager's catch-up `getLastRawJsonData()`, which
        // only the production paths update; the controller's helper publishes
        // `rawJsonDataLoaded` itself and leaves the catch-up on the PREVIOUS
        // preset (measured: the generated census came back empty).
        const res = await fetch(PRESET_PATH);
        const rulesJson = await res.json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', {
            jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH,
        });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });

        const panelLogTail = () => (document.querySelector('.flash-panel-log')?.textContent ?? '(no panel log)')
            .split('\n').slice(-25).join(' | ');
        const onJs = await tc.pollForValue(() => {
            const p = getActivePanelInstance();
            return p?.transport === 'js' && p.adapter ? p : null;
        }, 'the flash panel mounted the JS runtime page', 30000, 250);
        tc.assertEqual('the panel is on the JS transport', 'js', onJs?.transport ?? null);
        if (!onJs) {
            tc.log(`panel: ${JSON.stringify({ has: !!getActivePanelInstance(), transport: getActivePanelInstance()?.transport })}; log: ${panelLogTail()}`, 'error');
            return tc.getOverallResult();
        }
        const panel = await tc.pollForValue(() => (onJs._apLoadResult ? onJs : null),
            'the panel finished its AP load (the generated arm)', 30000, 250);
        if (!panel) {
            tc.log(`panel log: ${panelLogTail()}`, 'error');
            tc.reportCondition('the AP load finished', false);
            return tc.getOverallResult();
        }
        const load = panel._apLoadResult;
        tc.assertEqual('the generated arm delivered, reset and bound',
            'ok', load.ok && ['deliver-end', 'reset-end', 'bind'].every((n) => load.steps.some((s) => s.name === n))
                ? 'ok' : JSON.stringify({ ok: load.ok, why: load.why, steps: load.steps.map((s) => s.name) }));

        const win = frameOf(panel);
        const rt = win?.__seedlingJsRuntime ?? null;
        tc.assertEqual('the JS runtime page is the frame\'s game', true, !!rt?.run);
        if (!rt?.run) return tc.getOverallResult();
        const start = rt.mounted.set.start;
        tc.assertEqual('the run boots at the set\'s start level', start.level, rt.run.level);
        const startRegion = readCurrentRegion();
        tc.log(`AP region at start: ${startRegion}`);
        keys = makeKeys(win);

        // ── the AP item ───────────────────────────────────────────────────
        const apItem = rt.mounted.apItems.get(start.level)?.[0] ?? null;
        tc.assertEqual('the start room holds an AP item', true, !!apItem);
        if (!apItem) return tc.getOverallResult();
        const apCell = { tx: apItem.x / 16, ty: apItem.y / 16 };
        const apKey = `${start.level}:${apItem.tag}`;
        await walkTo(tc, rt, keys, apCell, { until: () => rt.collected.has(apKey) });
        tc.assertEqual('the apitem was collected by keys (the page reported pendingCheck)', true, rt.collected.has(apKey));
        // The location the room's apitem stands for: the start region's own.
        const expected = (() => {
            const p = tc.stateManager.getStaticData?.()?.locations;
            const names = p instanceof Map ? [...p.keys()] : Object.keys(p ?? {});
            return names.find((n) => n.startsWith(`${startRegion}__`)) ?? null;
        })();
        const checked = await tc.pollForValue(() => {
            const snap = tc.stateManager.getSnapshot?.();
            const list = snap?.checkedLocations ?? [];
            return expected && (Array.isArray(list) ? list : [...list]).includes(expected) ? expected : null;
        }, `the state manager checked ${expected}`, 10000, 200);
        tc.assertEqual('the AP location was checked through the real dispatcher', expected, checked);

        // ── the door to the other generated room ──────────────────────────
        const doors = (rt.run.world.teleporters ?? []).filter((tp) => !tp.deactivated);
        const door = doors.find((tp) => tp.to !== start.level && rt.mounted.set.rooms[tp.to]?.name !== 'parking');
        tc.assertEqual('the start room has a door to another generated room', true, !!door);
        if (!door) return tc.getOverallResult();
        const doorCell = { tx: door.x / 16, ty: door.y / 16 };
        const targetRegion = rt.mounted.set.rooms[door.to].name;
        await walkTo(tc, rt, keys, doorCell, { allow: [doorCell], until: () => rt.run?.level === door.to });
        tc.assertEqual('the door took the run into its room', door.to, rt.run?.level ?? null);
        const moved = await tc.pollForValue(() => (readCurrentRegion() === targetRegion ? targetRegion : null),
            `gameState moved to ${targetRegion}`, 10000, 200);
        tc.assertEqual('the crossing moved the AP region (user:regionMove)', targetRegion, moved);
        tc.assertEqual('no death and no halt on the way', '0/null',
            `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        keys?.releaseAll();
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-generated-room',
    name: 'Seedling JS runtime: a generated room plays by keys (check + crossing)',
    description: 'With flashPanel.runtime = js, loads seedling_generated_room: the panel mounts the JS '
        + 'runtime page, the generated arm delivers and resets, synthetic keys walk the player to the '
        + 'AP item (a real user:locationCheck) and through the door to the other generated room (a real '
        + 'user:regionMove). No wasm artifact needed.',
    testFunction: seedlingJsRuntimePlaysGeneratedRoom,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling JS J2: the Playback Bot ────────────────────────────────────────

/**
 * Mount the bot panel, set the runtime, load the preset by the PRODUCTION path
 * (J1's trap: `loadRulesFromFile` leaves the catch-up on the previous preset),
 * and wait for the flash panel on `transport`. Returns `{bot, panel}` or null.
 */
async function botOnSeedlingPreset(tc, runtime, { presetPath = PRESET_PATH, sphereLog = true } = {}) {
    // The bot panel must be mounted BEFORE the rules load: procgenPlayer's
    // synthetic initial user:regionMove is how it learns its start region.
    tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    const botPanel = await tc.pollForValue(() => getBotPanel(), 'playback bot panel instance', 5000, 100);
    const bot = botPanel?.getBot?.() ?? null;
    tc.reportCondition('the playback bot is mounted', !!bot);
    if (!bot) return null;
    bot.reset?.();

    // ⛔ THE PANEL MAY ALREADY BE ON THIS PRESET AND RUNTIME (the J1 row runs
    // just before this one in the fast batch): its adapter, AP load and page
    // are then the PREVIOUS row's, and every poll below would answer at once
    // off a panel that is about to re-initialize for the new rules load.
    // Measured: "the JS runtime page is up" failed 1.3 s in. So wait for an
    // adapter that is not the one in place before the load.
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    await settingsManager.updateSetting(RUNTIME_KEY, runtime, { persist: false });
    tc.log(`runtime = ${runtime} (session override); loading ${presetPath}…`);
    const rulesJson = await (await fetch(presetPath)).json();
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: presetPath });
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });

    const transport = runtime === 'js' ? 'js' : 'wasm';
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === transport && p.adapter && p.adapter !== staleAdapter && p._initRuntime === runtime ? p : null;
    }, `the flash panel mounted the ${transport} transport (a fresh adapter)`, 30000, 250);
    tc.assertEqual(`the panel is on the ${transport} transport`, transport, panel?.transport ?? null);
    if (!panel) return null;
    if (!sphereLog) return { bot, panel };

    const sphereState = getSphereStateSingleton();
    const sphereLoaded = await tc.pollForCondition(() => (sphereState.getSphereData()?.length ?? 0) > 0,
        'the preset\'s EMBEDDED sphere log was loaded', 10000, 200);
    tc.reportCondition('embedded sphere log loaded', !!sphereLoaded);
    if (!sphereLoaded) return null;
    bot.refresh();
    return { bot, panel };
}

/** `error:` statuses, read off the bot's LOG (every distinct status, so a transient one is not missed). */
const errorStatuses = (bot) => (bot.getLog?.() ?? []).filter((l) => typeof l === 'string' && l.startsWith('error:'));

/** Every region gameState's PATH records a landed regionMove into — the cross-region witness. */
function walkedRegions() {
    const gs = getGameStateSingleton();
    return (gs?.getPath?.() ?? []).filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion).filter(Boolean);
}

export async function seedlingJsRuntimeBotCompletesGeneratedRoom(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        const ready = await botOnSeedlingPreset(tc, 'js');
        if (!ready) return tc.getOverallResult();
        const { bot, panel } = ready;
        const ap = await tc.pollForValue(() => (panel._apLoadResult && panel.seedlingPlaybackSurface()?.report ? panel : null),
            'the panel finished its AP load (the generated arm) and holds the assembly report', 30000, 250);
        tc.reportCondition('the generated arm loaded (the bot\'s name → cell map)', !!ap);
        if (!ap) return tc.getOverallResult();
        const rt = await tc.pollForValue(() => {
            const r = frameOf(panel)?.__seedlingJsRuntime ?? null;
            return r?.run ? r : null;
        }, 'the JS runtime page is up and running the set', 15000, 200);
        tc.reportCondition('the JS runtime page is up', !!rt?.run);
        if (!rt?.run) return tc.getOverallResult();

        // ── the sphere log, end to end ────────────────────────────────────
        const expected = (getSphereStateSingleton().getSphereData() ?? [])
            .flatMap((s) => s.locations ?? []);
        tc.log(`sphere log locations: ${JSON.stringify(expected)}; bot start region '${bot.getCurrentRegion?.() ?? '?'}'`);
        await bot.play();
        const finished = await tc.pollForCondition(() => (bot.getStatus() || '').startsWith('finished'),
            'the bot drained its whole sphere queue on the JS runtime', 60000, 250);
        if (!finished) {
            tc.log(`bot status "${bot.getStatus()}"; walk: ${rt.playback.describe()}; log tail `
                + JSON.stringify(bot.getLog?.().slice(-8) ?? []), 'error');
        }
        tc.assertEqual('the Playback Bot completed seedling_generated_room from its sphere log', true, !!finished);
        await tc.stateManager.pingWorker('after-bot-run', 5000);
        const snap = tc.stateManager.getSnapshot?.();
        const checked = new Set(Array.isArray(snap?.checkedLocations) ? snap.checkedLocations : [...(snap?.checkedLocations ?? [])]);
        tc.assertEqual('every sphere-log location is checked in the state manager',
            '[]', JSON.stringify(expected.filter((n) => !checked.has(n))));
        // ⛓ §5.36 — the generated room's apitem was the SOLVER's (F2 `apitem`), not the J2 walker's.
        const apitemSolve = rt.playback.solverStats?.lastSolve?.goal ?? null;
        tc.assertEqual('§5.36: the page\'s SOLVER took the apitem (collect-placement), nothing declined', 'collect-placement/0',
            `${apitemSolve?.kind ?? null}/${rt.playback.solverStats?.declines ?? null}`);

        // ── crossings ─────────────────────────────────────────────────────
        // The queue's one location sits in the start room, so the queue alone
        // crosses nothing. The bot is sent on — one exit per region, re-entering
        // on every arrival — and the witness is gameState's own path. Measured
        // route (PathFinder's): region_0_0 →(a generated door)→ region_0_1
        // →(a door into the parking room)→ the maze region_1_1.
        const before = walkedRegions().length;
        const MAZE_TARGET = { region: 'region_1_1', x: 5, y: 5 };
        const r = bot.walkToTile(MAZE_TARGET.region, MAZE_TARGET.x, MAZE_TARGET.y);
        tc.assertEqual('the bot took a cross-region tile target', true, !!r?.ok);
        const arrived = await tc.pollForCondition(() => walkedRegions().slice(before).includes(MAZE_TARGET.region),
            `gameState's path records the bot's arrival in ${MAZE_TARGET.region} (a maze region)`, 60000, 250);
        const legs = walkedRegions().slice(before);
        tc.log(`regions walked after the queue: ${JSON.stringify(legs)}; bot "${bot.getStatus()}"`);
        tc.assertEqual('the bot crossed out of the generated room into a maze region (gameState path)', true, !!arrived);
        tc.assertEqual('the route crossed Seedling doors the page walked (a generated door AND a parking door)',
            '1+1', `${rt.events.filter((e) => e.type === 'transition' && e.teleporter && e.from === 0 && e.to === 1).length > 0 ? 1 : 0}`
            + `+${rt.events.filter((e) => e.type === 'transition' && e.teleporter && e.to === rt.mounted.set.rooms.find((room) => room.name === 'parking')?.id).length > 0 ? 1 : 0}`);

        // And back: from the maze into the start room (the host's arrival
        // teleport lands the JS run in its generated room again).
        const back = walkedRegions().length;
        bot.walkToLocation(expected[0]);
        const home = await tc.pollForCondition(() => walkedRegions().slice(back).includes('region_0_0'),
            'the bot routed back into the start room', 60000, 250);
        tc.log(`regions walked on the way back: ${JSON.stringify(walkedRegions().slice(back))}`);
        tc.assertEqual('the bot routed from the maze back into the generated start room (gameState path)', true, !!home);

        // The silent-stall guard, with its positive control first.
        const log = bot.getLog?.() ?? [];
        tc.assertEqual('the bot wrote a status log to read errors out of', true,
            log.length > 1 && log.some((l) => String(l).startsWith('finished')));
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
        tc.assertEqual('no death and no halt on the JS runtime', '0/null',
            `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
        // ⛓ §5.36 — every Seedling leg of the walk (the apitem, the generated door, the parking door, back) SOLVED, none declined.
        const solved = rt.events.filter((e) => e.type === 'solver' && e.solver === 'solved').length;
        tc.log(`solver: ${JSON.stringify(rt.playback.solverStats)}; solved events ${solved}`);
        // A refutation is the page's designed answer to a host re-boot mid-plan (the arrival teleport back into the
        // start room): it re-solves from the live state (measured on CI: 1, then solved). A DECLINE would be the walker.
        tc.assertEqual('§5.36: the solver drove the generated rooms — ≥ 3 solves (apitem + two doors), 0 declines', '3+/0',
            `${solved >= 3 && rt.playback.solverStats.solves >= 3 ? '3+' : rt.playback.solverStats.solves}/${rt.playback.solverStats.declines}`);
    } finally {
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

/**
 * ⛓ WG — under wasm the generated rooms ARE walked now (the wasm engine stages
 * the mounted set; ⛓ §5.36 the SOLVER produces the tapes), so the refusal this
 * row names is the one that REMAINS: a `tile` target in a generated room — the
 * solver has no tile goal kind. Refused before the game is needed, so the
 * wasm page is loaded but never started (as before).
 *
 * ⛔ The WITNESS that the bot walks generated rooms on wasm is NOT an in-app row:
 * it is the headless probe `scripts/procgen/probe-seedling-wasm-generated-playback.mjs`.
 * (When this row was written the in-app Chromium had no WebGPU adapter —
 * `--disable-gpu`, `requestAdapter()` → null. ⛓ SEEDLING LOOP MODE: the
 * `seedling-js` batch now launches with WebGPU (`testBatches.js`), and the
 * `seedling-wasm-runtime-loop-*` rows below start the game; this row still does not.)
 */
export async function seedlingWasmRuntimeBotNamesItsRefusal(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        const ready = await botOnSeedlingPreset(tc, 'wasm', { sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const start = await tc.pollForValue(() => bot.getCurrentRegion?.() ?? null, 'the bot knows its start region', 10000, 200);
        const r = bot.walkToTile(start, 3, 3);
        tc.assertEqual('the bot took the tile target (and handed it to the generated rooms\' controller)', true, !!r?.ok);
        const named = await tc.pollForValue(() => errorStatuses(bot).find((l) => l.includes('target is not walked in the generated rooms on the wasm runtime')) ?? null,
            'the bot\'s status NAMES why a tile target in a generated room is not walked on wasm', 15000, 200);
        tc.log(`bot status: "${bot.getStatus()}"`);
        tc.assertEqual('under wasm the bot says, by name, that a tile target in a generated room has no tape producer', true, !!named);
        tc.assertEqual('the named error names what IS served (a location or an exit)', true, /serves a location or an exit/.test(named ?? ''));
    } finally {
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-bot-completes-generated-room',
    name: 'Seedling JS runtime: the Playback Bot completes seedling_generated_room',
    description: 'With flashPanel.runtime = js, the Playback Bot drains the preset\'s sphere log (the apitem '
        + 'check through the real dispatcher), then routes through a generated door and a parking door into a '
        + 'maze region and back into the start room — every crossing witnessed by gameState\'s path, '
        + 'no error: status ever.',
    testFunction: seedlingJsRuntimeBotCompletesGeneratedRoom,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
    id: 'seedling-wasm-runtime-bot-names-refusal',
    name: 'Seedling (wasm runtime): the Playback Bot names why it cannot walk a tile target in a generated room',
    description: 'With flashPanel.runtime = wasm, a tile target in a flash_seedling_gen region is refused by the '
        + 'controller (⛓ §5.36: the solver serves a location or an exit) and the bot\'s status names it '
        + '— never a silent wait. The wasm page is never started.',
    testFunction: seedlingWasmRuntimeBotNamesItsRefusal,
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});
// ⛔ REGISTERED HERE, right after bot-names-refusal (the same never-started generated-room wasm page, the slot whose
// successor is proven): registered at the end of this file it ran just before the lab door-set rows, and
// `lab-apworld-door-set-plays-held-rooms` went STUCK ("a fresh adapter") on the atlas AND on the generated room
// (runs 47550055967, 47553453687). In-app rows run in REGISTRATION order.
registerTest({
    id: 'seedling-wasm-runtime-checkpoints-js-only',
    name: 'Seedling checkpoints (wasm runtime): the section reads "JS runtime only" and Resume is refused by name',
    description: 'With flashPanel.runtime = wasm on seedling_generated_room: the Checkpoints section is shown (Seedling), reads "JS runtime '
        + 'only" with its buttons off and no recorder bound, and Resume is refused by that name. The wasm page is never started.',
    testFunction: seedlingWasmRuntimeCheckpointsJsOnly,
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling JS J3: REAL atlas rooms (`flash_seedling`) on the JS runtime ────

const ATLAS_LOCATION_PATH = './presets/seedling_atlas_location/AP_1/AP_1_rules.json';
const ATLAS_PATH = './presets/seedling_atlas/AP_1/AP_1_rules.json';
const CHEST_LOCATION = 'Starting House - Chest';

/** The state manager's snapshot facts the rows read. */
function snapshotFacts(tc) {
    const snap = tc.stateManager.getSnapshot?.() ?? null;
    const list = snap?.checkedLocations ?? [];
    const inv = snap?.inventory ?? {};
    return {
        checked: new Set(Array.isArray(list) ? list : [...list]),
        held: (item) => Number((inv instanceof Map ? inv.get(item) : inv[item]) ?? 0),
    };
}

/** The `pendingExit` values the page reported (its bridge's own log), parsed field by field. */
function reportedExits(win) {
    return (win?.__swfBridge?.stateLog ?? []).filter((r) => r.name === 'pendingExit' && r.value)
        .map((r) => { const [, fromLevel, type, x, y, to] = String(r.value).split('|'); return { fromLevel: +fromLevel, type, x: +x, y: +y, to: +to }; });
}

/** Hold `code` on the frame's canvas until `until()` holds (or `maxMs`). */
async function holdKeyUntil(win, code, until, maxMs = 10000) {
    const canvas = win.document.querySelector('canvas');
    const send = (type) => canvas.dispatchEvent(new win.KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
    send('keydown');
    const t0 = performance.now();
    try {
        while (!until() && performance.now() - t0 < maxMs) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, STEP_MS));
        }
    } finally { send('keyup'); }
    return until();
}

/** Wait for a FRESH js panel that bound the atlas arm, and its page running a real room. */
async function atlasPanelOnJs(tc, staleAdapter) {
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === 'js' && p.adapter && p.adapter !== staleAdapter && p._initRuntime === 'js' ? p : null;
    }, 'the flash panel mounted the JS runtime page (a fresh adapter)', 30000, 250);
    tc.assertEqual('the panel is on the JS transport', 'js', panel?.transport ?? null);
    if (!panel) return null;
    const bound = await tc.pollForValue(() => (panel._apLoadResult && panel.seedlingPlaybackSurface()?.atlas ? panel : null),
        'the panel bound the ATLAS arm (its AP load) and holds the atlas name → cell map', 30000, 250);
    const panelLogTail = () => (document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-20).join(' | ');
    if (!bound) tc.log(`panel log: ${panelLogTail()}`, 'error');
    tc.reportCondition('the atlas arm loaded on the JS runtime', !!bound);
    if (!bound) return null;
    const load = panel._apLoadResult;
    tc.assertEqual('the atlas arm only BINDS (no delivery, no reset)', 'bind',
        load.ok ? load.steps.map((s) => s.name).filter((n) => /deliver|reset|bind/.test(n)).join(',') : JSON.stringify(load));
    // ⛔ CLEAN SLATE — this page was delivered nothing, so the region glue holds no delivery and no start set.
    // A leftover one is the PREVIOUS preset's (a generated room's `start` placed this preset's start-hop arrival
    // on level 0 instead of the house: these rows red in the fast batch, green alone). Named here, before the
    // arrival poll, so the leak class fails as itself rather than as a wrong level.
    const glue = getSeedlingRegionGlue();
    tc.assertEqual('clean slate: the glue holds no delivery and no start set from an earlier preset', 'null/null',
        `${JSON.stringify(glue?.delivery ? 'a delivery' : null)}/${JSON.stringify(glue?.binding?.startSet?.start ?? null)}`);
    const rt = await tc.pollForValue(() => {
        const r = frameOf(panel)?.__seedlingJsRuntime ?? null;
        return r?.run && r.vanilla ? r : null;
    }, 'the JS runtime page is running a room of the vanilla map', 15000, 200);
    tc.reportCondition('the JS page runs the vanilla map', !!rt);
    return rt ? { panel, rt, win: frameOf(panel) } : null;
}

export async function seedlingJsRuntimePlaysAtlasRoom(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        tc.log('runtime = js (session override); loading seedling_atlas_location…');
        const rulesJson = await (await fetch(ATLAS_LOCATION_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: ATLAS_LOCATION_PATH });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win } = up;

        // The arrival: the binding's teleport (released by the page's level-0
        // first frame) lands the run in the REAL starting house, level 86.
        const house = await tc.pollForValue(() => (rt.run?.level === 86 ? rt : null),
            'the arrival teleport landed the JS run in the real starting house (level 86)', 15000, 200);
        tc.assertEqual('the run is in level 86 (the starting house)', 86, house ? rt.run.level : rt.run?.level ?? null);
        tc.assertEqual('gameState is in the atlas region', 'region_2_2', readCurrentRegion());
        if (!house) return tc.getOverallResult();

        // ── the chest, by keys: it is two tiles above the return spawn ────
        const opened = await holdKeyUntil(win, 'ArrowUp', () => rt.events.some((e) => e.type === 'check' && e.level === 86));
        tc.assertEqual('the chest opened by keys (the page reported pendingCheck "<seq>|86|0|0")', true, opened);
        const checked = await tc.pollForValue(() => (snapshotFacts(tc).checked.has(CHEST_LOCATION) ? CHEST_LOCATION : null),
            `the state manager checked "${CHEST_LOCATION}"`, 10000, 200);
        tc.assertEqual('the atlas location was checked through the real dispatcher', CHEST_LOCATION, checked);
        const key = await tc.pollForValue(() => (snapshotFacts(tc).held('key_blue') > 0 ? 'key_blue' : null),
            'the chest\'s placed item (key_blue) arrived in the state manager', 10000, 200);
        tc.assertEqual('key_blue is held (it opens the house door)', 'key_blue', key);

        // ── the door, by keys: three tiles below; it leads into the maze child ──
        const out = await holdKeyUntil(win, 'ArrowDown', () => readCurrentRegion() === 'region_2_3', 15000);
        tc.assertEqual('the house door moved the AP region into the maze child (user:regionMove)', true, out);
        const exits = reportedExits(win);
        tc.assertEqual('the door was reported field for field: "<seq>|86|teleporter|48|64|0" (Teleporter.as:107)',
            JSON.stringify({ fromLevel: 86, type: 'teleporter', x: 48, y: 64, to: 0 }), JSON.stringify(exits[exits.length - 1] ?? null));
        tc.assertEqual('no death and no halt on the way', '0/null', `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-atlas-room',
    name: 'Seedling JS runtime: a REAL atlas room plays by keys (check + crossing)',
    description: 'With flashPanel.runtime = js, loads seedling_atlas_location: the JS page runs the vanilla map, '
        + 'the atlas arm binds, the arrival lands in the real starting house (level 86), keys open its chest (a real '
        + 'user:locationCheck for "Starting House - Chest", key_blue arrives) and take its door into the maze child '
        + '(a real user:regionMove; pendingExit field for field with the wasm game). No wasm artifact needed.',
    testFunction: seedlingJsRuntimePlaysAtlasRoom,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G1 — the smoke row: the JS page boots with the `seedling` pack stack and the follow camera (both
 * flash panel settings, session overrides, so the panel puts `?graphics=seedling&camera=follow` on the page's URL),
 * decodes every sheet, draws sprites, and logs no console error; switching the camera back to `room` is applied
 * LIVE (the same runtime object — no re-mount). Sets its own state and restores all three settings however it ends.
 */
export async function seedlingJsRuntimeGraphicsPackBoots(tc) {
    const saved = {};
    for (const [key, fallback] of [[RUNTIME_KEY, 'auto'], [GRAPHICS_SETTING_KEY, 'rects'], [CAMERA_SETTING_KEY, 'room']]) {
        try { saved[key] = await settingsManager.getSetting(key, fallback); } catch { saved[key] = fallback; }
    }
    const errors = [];
    try {
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        await settingsManager.updateSetting(GRAPHICS_SETTING_KEY, 'seedling', { persist: false });
        await settingsManager.updateSetting(CAMERA_SETTING_KEY, 'follow', { persist: false });
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        tc.log('runtime = js, graphics = seedling, camera = follow (session overrides); loading seedling_atlas_location…');
        const rulesJson = await (await fetch(ATLAS_LOCATION_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: ATLAS_LOCATION_PATH });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win } = up;
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        tc.assertEqual('the panel put the off-default switches on the page URL', true,
            /[?&]graphics=seedling\b/.test(win.location.search) && /[?&]camera=follow\b/.test(win.location.search));
        const g = win.__seedlingJsGraphics;
        const ready = await tc.pollForValue(() => (g.status === 'ready' && (g.counts?.sprites ?? 0) > 0 ? g.counts : null),
            'the page loaded the seedling pack stack and painted sprites', 20000, 200);
        tc.log(`graphics: status ${g.status}, error ${g.error}, counts ${JSON.stringify(g.counts)}, paint ${JSON.stringify(g.paintMs)}`);
        tc.assertEqual('the pack stack is ready (no load error)', 'ready/null', `${g.status}/${g.error}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('the page drew sprites under the follow camera', true, !!ready && ready.sprites > 0);
        tc.assertEqual('the camera is the 160×160 follow view', 'follow', g.camera);
        const packs = g.packsOfKeys ?? {};
        tc.assertEqual('the stack resolved keys from BOTH packs (a ground tile from seedling, the AP item from archipelago)',
            'seedling/archipelago', `${packs['seedling:tile/ground']}/${packs['archipelago:pickup/item']}`);
        // ── ⛓ G2: the player is a sprite from the pack, and its walk cycle and mirror follow the keys ──
        const player = await tc.pollForValue(() => g.player, 'the page drew the player from the pack', 10000, 100);
        const bodyOf = (p) => p?.ops?.at(-1) ?? null;   // the body: the last suit op (a dash's trailing copies come first)
        tc.assertEqual('the player\'s body resolved to seedling:player/shrum from the seedling pack', 'seedling:player/shrum/seedling',
            `${bodyOf(player)?.key}/${bodyOf(player)?.pack}`);
        const SIDE_WALK = [3, 4, 5];   // Player.as:655 side-walk [3,4,5,4]
        const walksRight = await holdKeyUntil(win, 'ArrowRight', () => g.player?.anim === 'side-walk', 5000);
        const right = bodyOf(g.player);
        tc.assertEqual('ArrowRight plays side-walk, unmirrored, on a side-walk frame', 'side-walk/false/true',
            `${walksRight ? 'side-walk' : g.player?.anim}/${right?.flipX}/${SIDE_WALK.includes(right?.frame)}`);
        const walksLeft = await holdKeyUntil(win, 'ArrowLeft', () => g.player?.anim === 'side-walk' && bodyOf(g.player)?.flipX === true, 5000);
        tc.assertEqual('ArrowLeft mirrors it (render(): v.x < 0 → scaleX < 0)', true, walksLeft);
        // ── live switch: camera back to room — applied to THIS page, no re-mount ──
        const framesBefore = g.frames;
        await settingsManager.updateSetting(CAMERA_SETTING_KEY, 'room', { persist: false });
        const live = await tc.pollForValue(() => (g.camera === 'room' && g.frames > framesBefore + 2 ? g.camera : null),
            'the camera switch reached the mounted page live', 10000, 100);
        tc.assertEqual('camera = room, applied live', 'room', live);
        tc.assertEqual('the same runtime is still mounted (a cosmetic switch never re-mounts)', true,
            frameOf(getActivePanelInstance())?.__seedlingJsRuntime === rt);
        // ── ⛓ G1.5: room mode paints through the static tile layer, and it composites to the same pixels ──
        const layer = await tc.pollForValue(() => (g.tileLayer?.builds > 0 && g.tileLayer.hits > 2 ? g.tileLayer : null),
            'room mode built the static tile layer and reused it', 10000, 100);
        tc.log(`tile layer: ${JSON.stringify(g.tileLayer)}`);
        tc.assertEqual('the static tile layer is on, holds tiles and is reused across paints', true,
            !!layer && layer.on && layer.bakedOps > 0);
        const check = g.checkTileLayer();
        tc.log(`tile layer pixel check: ${JSON.stringify(check)}`);
        tc.assertEqual('the last paint through the layer = every op drawn, byte for byte (0 differing channels)', '0',
            `${check?.differ}`);
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('no death and no halt', '0/null', `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        for (const key of [GRAPHICS_SETTING_KEY, CAMERA_SETTING_KEY, RUNTIME_KEY]) {
            try { await settingsManager.updateSetting(key, saved[key], { persist: false }); } catch { /* best effort */ }
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-pack-boots',
    name: 'Seedling JS runtime: the original graphics (?graphics=seedling) boot and draw',
    description: 'With flashPanel.runtime = js, seedlingJsGraphics = seedling and seedlingJsCamera = follow, loads '
        + 'seedling_atlas_location: the page boots with the seedling + archipelago pack stack, decodes every sheet, '
        + 'draws sprites in the 160×160 follow view with no console error; the player is drawn from the pack '
        + '(seedling:player/shrum) and walks/mirrors with the keys (G2); switching the camera to room is applied live '
        + '(no re-mount), and room mode paints through the static tile layer with the same pixels as every op drawn (G1.5).',
    testFunction: seedlingJsRuntimeGraphicsPackBoots,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G3 — the enemies' sibling row. The JS page is mounted STANDALONE in this row's own iframe
 * (`jsRuntime.html?graphics=seedling&camera=follow`) and driven through its own `__swfBridge`, exactly as the node
 * tapes drive the core: configure, then `Game(14, 16, 112)` — the room with six Bobs — with the sword staged. No
 * panel, no preset and no AP state is touched; the iframe is removed however the row ends.
 *
 * It asserts what node cannot: in a browser the pack's enemy sheets DECODE and the page's tick loop folds every
 * body into the skin, so `__seedlingJsGraphics.enemies` reports each Bob drawn as `seedling:enemy/bob` from the
 * seedling pack, and its frame CHANGES while the Bobs chase (the per-tick reducer is live, not a frozen frame 0).
 */
export async function seedlingJsRuntimeGraphicsEnemies(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=follow';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false }, { class: 'Main', property: 'hasSword', value: true },
            { invocation: 'new_instance', className: 'Game', args: [14, 16, 112] }]);
        const g = win.__seedlingJsGraphics;
        const bobsOf = (e) => (e?.ops ?? []).filter((o) => o.key === 'seedling:enemy/bob');
        const first = await tc.pollForValue(() => (bobsOf(g.enemies).length >= 6 ? g.enemies : null),
            'the page drew the six Bobs of level 14 from the pack', 15000, 100);
        tc.log(`enemies: ${JSON.stringify(g.enemies)}`);
        tc.assertEqual('level 14\'s six Bobs resolved to seedling:enemy/bob from the seedling pack', '6/seedling',
            `${bobsOf(first).length}/${[...new Set(bobsOf(first).map((o) => o.pack))].join(',')}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        const frames0 = bobsOf(first).map((o) => o.frame).join(',');
        const moved = await tc.pollForValue(() => {
            const now = bobsOf(g.enemies).map((o) => o.frame).join(',');
            return now !== frames0 ? now : null;
        }, 'a Bob\'s frame advanced (the reducer runs in the tick loop)', 10000, 50);
        tc.assertEqual('the Bobs animate (their frames moved off the first paint\'s)', true, !!moved);
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        const rt = win.__seedlingJsRuntime;
        tc.assertEqual('the run is in level 14 and did not halt', '14/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-enemies',
    name: 'Seedling JS runtime: enemies in the original graphics (G3)',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=follow standalone in its own iframe, drives it to level 14 '
        + '(six Bobs) through its own __swfBridge, and asserts the page draws each Bob as seedling:enemy/bob from the '
        + 'seedling pack, every sheet decodes, the Bobs\' frames advance, and no console error. Touches no panel, preset '
        + 'or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsEnemies,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⚖ the maintainer 2026-12-27 ("Land now, message after") — a run that stops in the middle of a room SAYS so. The JS page is
 * mounted STANDALONE in this row's own iframe and driven through its own `__swfBridge`, once per painter (no stack =
 * the rectangles; `?graphics=seedling` = the pack). The stop is one the model keeps: level 104 on a TAPE that declares
 * no `save.time`, which the beam tower refuses on its first tick (`jsRuntimeAtlas.test.js`'s witness). The
 * room stays drawn, and the status line, which is on the screen inside the frame, reads `HALTED — <the reason's first
 * line>`; a teleport to a room the model runs brings the running line back. No panel, preset or AP state is touched;
 * the iframes are removed however the row ends.
 */
export async function seedlingJsRuntimeHaltSaysWhy(tc) {
    const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
    const raw = await (await fetch('./modules/seedlingDemo/fixtures/tapes/collide-up-rock.json')).json();
    const map = await (await fetch('./modules/flashPanel/atlases/seedling-map.json')).json();
    const door = map.levels.flatMap((l) => l.entities).find((e) => Number(e.attrs?.to) === 104
        && Number(e.attrs.playerx) === 16 && Number(e.attrs.playery) === 16);
    const tape = { ...raw, boot: { level: 104, x: Number(door.attrs.playerx), y: Number(door.attrs.playery) },
        rng: { seed: 0, split: false, cosmetic: 0, fp: 0 } };
    for (const [painter, query, graphicsStatus] of [['rectangles', '', 'off'], ['pack', '?graphics=seedling', 'ready']]) {
        const frame = document.createElement('iframe');
        // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
        Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '480px', height: '480px',
            opacity: '0.01', pointerEvents: 'none', border: '0' });
        try {
            frame.src = `./modules/seedlingDemo/jsRuntime.html${query}`;
            document.body.appendChild(frame);
            // eslint-disable-next-line no-await-in-loop
            const win = await tc.pollForValue(() => {
                const w = frame.contentWindow;
                return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === graphicsStatus ? w : null;
            }, `[${painter}] the standalone JS page loaded the vanilla map`, 20000, 200);
            tc.reportCondition(`[${painter}] the standalone page is up`, !!win);
            if (!win) continue;
            const rt = win.__seedlingJsRuntime;
            const line = win.document.getElementById('status');
            const bridge = win.__swfBridge;
            bridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
            tc.assertEqual(`[${painter}] the tape without a clock loads`, 'ok', bridge.game.botLoadTape(JSON.stringify(tape)));
            bridge.game.botStart();
            // eslint-disable-next-line no-await-in-loop
            await tc.pollForCondition(() => line.textContent.startsWith('HALTED'), `[${painter}] the status line says that the run stopped`, 10000, 50);
            tc.assertEqual(`[${painter}] the run halted in level 104, with the room still there to draw`, '104/true',
                `${rt.view()?.level}/${!!rt.halted}`);
            tc.assertEqual(`[${painter}] the line is the reason's first line`, `HALTED — ${rt.halted?.message.split('\n')[0]}`, line.textContent);
            tc.reportCondition(`[${painter}] and it names the beam tower ("${line.textContent}")`, /beamtower@16,56/.test(line.textContent));
            const box = line.getBoundingClientRect();
            tc.reportCondition(`[${painter}] the whole line is on the screen inside the frame (${JSON.stringify(box)})`,
                box.width > 0 && box.height > 0 && box.left >= 0 && box.top >= 0 && box.right <= win.innerWidth && box.bottom <= win.innerHeight);
            const canvas = win.document.getElementById('game');
            const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            const colours = new Set();
            for (let i = 0; i < px.length; i += 4 * 97) colours.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
            tc.reportCondition(`[${painter}] the room is still drawn under it (${colours.size} colours sampled)`, colours.size > 1);
            // ── a room the model runs: the running line is back ──
            bridge.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
            // eslint-disable-next-line no-await-in-loop
            await tc.pollForCondition(() => line.textContent.startsWith('level 0 · tick '), `[${painter}] a teleport to level 0 brings the running line back`, 10000, 50);
            tc.assertEqual(`[${painter}] the run is in level 0 and not halted`, '0/null', `${rt.run?.level}/${rt.halted}`);
            tc.reportCondition(`[${painter}] the line says so ("${line.textContent}")`, line.textContent.startsWith('level 0 · tick '));
        } finally {
            frame.remove();
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-halt-says-why',
    name: 'Seedling JS runtime: a run that stops says that it stopped, and why',
    description: 'Mounts jsRuntime.html standalone in its own iframe, once with the rectangles and once with the seedling pack, '
        + 'and starts a tape in level 104 without a game time, which the model refuses: the room stays drawn and the '
        + 'status line reads "HALTED — <the reason\'s first line>", on the screen inside the frame; a teleport to level 0 brings '
        + 'the running line back. Touches no panel, preset or AP state; the iframes are removed however it ends.',
    testFunction: seedlingJsRuntimeHaltSaysWhy,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G3b — the room bodies' sibling row, G3's shape one family over: the JS page mounted STANDALONE in this
 * row's own iframe and driven through its own `__swfBridge` to `Game(22, 80, 112)` — `r2-wallflyer-contact`'s boot,
 * the player on the row two of L22's four wallflyers look down. No panel, preset or AP state is touched; the iframe
 * is removed however the row ends.
 *
 * It asserts what node cannot: the wallflyer sheet DECODES in a browser and the page's tick loop folds the room
 * bodies into their skin, so `__seedlingJsGraphics.roomBodies` reports the four wallflyers drawn as
 * `seedling:enemy/wallflyer` from the seedling pack, and a frame CHANGES (the launch's "jump", or the resting
 * world-clock pair) — the reducer is live.
 */
export async function seedlingJsRuntimeGraphicsRoomBodies(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=follow';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [22, 80, 112] }]);
        const g = win.__seedlingJsGraphics;
        const flyersOf = (e) => (e?.ops ?? []).filter((o) => o.key === 'seedling:enemy/wallflyer');
        const first = await tc.pollForValue(() => (flyersOf(g.roomBodies).length >= 4 ? g.roomBodies : null),
            'the page drew the four wallflyers of level 22 from the pack', 15000, 100);
        tc.log(`roomBodies: ${JSON.stringify(g.roomBodies)}`);
        tc.assertEqual('level 22\'s four wallflyers resolved to seedling:enemy/wallflyer from the seedling pack', '4/seedling',
            `${flyersOf(first).length}/${[...new Set(flyersOf(first).map((o) => o.pack))].join(',')}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        const frames0 = flyersOf(first).map((o) => o.frame).join(',');
        const moved = await tc.pollForValue(() => {
            const now = flyersOf(g.roomBodies).map((o) => o.frame).join(',');
            return now !== frames0 ? now : null;
        }, 'a wallflyer\'s frame changed (the reducer runs in the tick loop)', 10000, 50);
        tc.assertEqual('the wallflyers animate (their frames moved off the first paint\'s)', true, !!moved);
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        const rt = win.__seedlingJsRuntime;
        tc.assertEqual('the run is in level 22 and did not halt', '22/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-room-bodies',
    name: 'Seedling JS runtime: the room bodies in the original graphics (G3b)',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=follow standalone in its own iframe, drives it to level 22 '
        + '(four wallflyers) through its own __swfBridge, and asserts the page draws each as seedling:enemy/wallflyer from '
        + 'the seedling pack, every sheet decodes, a frame changes, and no console error. Touches no panel, preset or AP '
        + 'state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsRoomBodies,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⚖ seedling-js-hud-fixed (user, 2026-11-30): "In Seedling, in JS mode, when the camera is set to "room", I don't want
 * the health meter to move along with the player. I want it to stay in the top right of the canvas."
 *
 * The JS page mounted STANDALONE in this row's own iframe (`jsRuntime.html?graphics=seedling&camera=room`) and driven
 * through its own `__swfBridge` to `Game(12, 160, 256)` — L12, 640 × 960, wide and tall enough that the model's
 * follow camera scrolls. The row holds ArrowRight until the model's camera has moved ≥ 40 px, reading the hearts of
 * every paint on the way: each paint's hearts are the SAME canvas boxes. Before seedling-js-hud-fixed the hearts rode
 * the camera's screen and the row fails on the first paint after the camera moves.
 * ⚖ seedling-js-larger-hearts (user, 2026-12-03, option D): heart 0's top right is the CANVAS's (480, 0) and it is
 * 36 px (`drawHealth`, `Game.as:1544`, at `Main.as:54`'s scale 3), although L12 is drawn at 0.5× and the hearts sit in
 * its 80 px side margin, outside the room; heart 0's box has heart-coloured pixels (drawn, not culled). No panel,
 * preset or AP state is touched; the iframe is removed however the row ends.
 */
/** The hearts of the page's last paint (`g.hud`) as canvas boxes, through `paintOps`' own mapping (the view scaled to fit, centred). */
function hudHeartsOnCanvas(g) {
    const hud = g.hud;
    if (!hud?.hearts.length) return null;
    const v = hud.view;
    const scale = Math.min(hud.canvas.width / v.w, hud.canvas.height / v.h);
    const offX = Math.round((hud.canvas.width - v.w * scale) / 2);
    const offY = Math.round((hud.canvas.height - v.h * scale) / 2);
    const X = (x) => offX + Math.round((x - v.x) * scale);
    const Y = (y) => offY + Math.round((y - v.y) * scale);
    const boxes = hud.hearts.map((o) => {
        const x = o.dx + o.pivotX - o.pivotX * o.scaleX;
        const y = o.dy + o.pivotY - o.pivotY * o.scaleY;
        return [X(x), Y(y), X(x + o.sw * o.scaleX), Y(y + o.sh * o.scaleY)];
    });
    return { key: JSON.stringify(boxes), boxes, roomRight: X(v.x + v.w), roomTop: Y(v.y), view: v, canvas: hud.canvas, scale };
}

/** How many pixels of `box` on the page's canvas are heart-green (`Health.png`'s 0,255,0 / 192,255,192: g ≥ 128, g > r + 32): the sprite was DRAWN there. */
function heartPixelsIn(win, [x0, y0, x1, y1]) {
    const cv = win.document.querySelector('canvas');
    const data = cv.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 1] >= 128 && data[i + 1] > data[i] + 32) n += 1;
    return n;
}

export async function seedlingJsRuntimeHudFixedInRoomMode(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=room';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [12, 160, 256] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const heartsOnCanvas = () => (rt.run?.level === 12 ? hudHeartsOnCanvas(g) : null);
        const first = await tc.pollForValue(() => (g.camera === 'room' && rt.run?.cameraNow?.cam ? heartsOnCanvas() : null),
            'the page painted L12 in room mode with the hearts', 15000, 100);
        tc.reportCondition('the room-mode paint drew the hearts', !!first);
        if (!first) {
            tc.log(`no hearts: camera ${g.camera}, level ${rt.run?.level}, cameraNow ${JSON.stringify(rt.run?.cameraNow ?? null)}, `
                + `hud ${JSON.stringify(g.hud)}, effects.screen ${JSON.stringify((g.effects?.screen ?? []).map((o) => o.key).filter(Boolean))}`, 'error');
            return tc.getOverallResult();
        }
        tc.log(`hearts (canvas px): ${first.key}; room on canvas: right ${first.roomRight}, top ${first.roomTop}; view ${JSON.stringify(first.view)}`);
        tc.assertEqual('the view is the whole room (camera = room)', '0,0,640,960', [first.view.x, first.view.y, first.view.w, first.view.h].join(','));
        tc.assertEqual('the room is drawn at 0.5× with an 80 px side margin (the room\'s right edge is canvas x 400)', '0.5/400', `${first.scale}/${first.roomRight}`);
        tc.assertEqual('⚖ D: heart 0\'s top right is the CANVAS\'s top right', `${first.canvas.width},0`, `${first.boxes[0][2]},${first.boxes[0][1]}`);
        tc.assertEqual('⚖ D: heart 0 is 36 × 36 canvas px (the original\'s 12 px heart × 3)', '36x36',
            `${first.boxes[0][2] - first.boxes[0][0]}x${first.boxes[0][3] - first.boxes[0][1]}`);
        const red0 = heartPixelsIn(win, first.boxes[0]);
        tc.log(`heart 0 box ${JSON.stringify(first.boxes[0])}: ${red0} heart-green pixels`);
        tc.assertEqual('⚖ D: heart 0 is DRAWN in the margin, outside the room (not culled): its box has heart-green pixels', true, red0 > 100);
        const cam0 = { ...rt.run.cameraNow.cam };
        const x0 = rt.run.state?.x ?? null;
        const seen = new Set([first.key]);
        let paints = 0;
        let lastFrame = g.frames;
        const moved = await holdKeyUntil(win, 'ArrowRight', () => {
            if (g.frames !== lastFrame) {
                lastFrame = g.frames;
                const h = heartsOnCanvas();
                if (h) { seen.add(h.key); paints += 1; }
            }
            return Math.abs((rt.run?.cameraNow?.cam?.x ?? cam0.x) - cam0.x) >= 40;
        }, 10000);
        const cam1 = rt.run.cameraNow?.cam ?? null;
        tc.log(`model camera ${JSON.stringify(cam0)} → ${JSON.stringify(cam1)}; player x ${x0} → ${rt.run.state?.x}; ${paints} paints read; distinct heart layouts: ${[...seen].join(' | ')}`);
        tc.assertEqual('the player walked far enough that the model\'s follow camera moved ≥ 40 px', true, moved);
        tc.assertEqual('several paints were read while it moved', true, paints >= 5);
        tc.assertEqual('⚖ the hearts stayed put on the canvas through every paint (one layout)', 1, seen.size);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 12 and did not halt', '12/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-hud-fixed-in-room-mode',
    name: 'Seedling JS runtime: in room mode the health meter stays at the canvas\'s top right',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=room standalone in its own iframe, drives it to level 12 '
        + '(640 × 960) through its own __swfBridge and holds ArrowRight until the model\'s follow camera has moved 40 px: '
        + 'every paint draws the hearts at the same canvas boxes (⚖ the user, 2026-11-30), heart 0 36 px at the canvas\'s '
        + 'top right, drawn in the side margin (⚖ the user, 2026-12-03, option D). Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeHudFixedInRoomMode,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⚖ seedling-js-larger-hearts (user, 2026-12-03, option D, verbatim): "36 px, at the canvas's top-right corner, exactly
 * as Flash and the follow camera show them."
 *
 * The JS page mounted STANDALONE in this row's own iframe (`jsRuntime.html?graphics=seedling&camera=room`), driven
 * through its own `__swfBridge` to `Game(87, 448, 272)` — L87, 480 × 320, drawn at 1× with an 80 px band above it. In
 * room mode every heart is 36 px at `drawHealth`'s offsets × 3 from the canvas's (480, 0), in the band, outside the
 * room, and heart 0's box has heart-green pixels (drawn, not culled). Then the camera is switched to `follow` (`g.set`)
 * and the hearts' canvas boxes are the room mode's, box for box. No panel, preset or AP state is touched; the iframe
 * is removed however the row ends.
 */
export async function seedlingJsRuntimeHudHeartsOriginalSize(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=room';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [87, 448, 272] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const paintIn = (camera) => tc.pollForValue(() => {
            if (g.camera !== camera || rt.run?.level !== 87) return null;
            const h = hudHeartsOnCanvas(g);
            return h && (camera === 'room') === (h.view.w === 480 && h.view.h === 320) ? h : null;
        }, `the page painted L87 in ${camera} mode with the hearts`, 15000, 100);
        const room = await paintIn('room');
        tc.reportCondition('the room-mode paint drew the hearts', !!room);
        if (!room) return tc.getOverallResult();
        tc.log(`room mode: hearts (canvas px) ${room.key}; scale ${room.scale}; room top on canvas ${room.roomTop}`);
        tc.assertEqual('the room is drawn at 1× with an 80 px band above it', '1/80', `${room.scale}/${room.roomTop}`);
        const want = room.boxes.map((_, i) => {
            const x0 = room.canvas.width - (12 + (i % 2) * 11) * 3;
            const y0 = Math.trunc(i / 2) * 11 * 3;
            return [x0, y0, x0 + 36, y0 + 36];
        });
        tc.assertEqual('⚖ D: every heart is 36 px at drawHealth\'s offsets × 3 from the canvas\'s (480, 0)', JSON.stringify(want), room.key);
        const red0 = heartPixelsIn(win, room.boxes[0]);
        tc.log(`heart 0 box ${JSON.stringify(room.boxes[0])}: ${red0} heart-green pixels`);
        tc.assertEqual('⚖ D: heart 0 is DRAWN in the band above the room (not culled): its box has heart-green pixels', true, red0 > 100);
        g.set({ camera: 'follow' });
        const follow = await paintIn('follow');
        tc.reportCondition('the follow-mode paint drew the hearts', !!follow);
        if (!follow) return tc.getOverallResult();
        tc.log(`follow mode: hearts (canvas px) ${follow.key}; view ${JSON.stringify(follow.view)}`);
        tc.assertEqual('⚖ D: follow mode\'s hearts are room mode\'s, box for box', room.key, follow.key);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 87 and did not halt', '87/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-hud-hearts-original-size',
    name: 'Seedling JS runtime: the room-mode hearts are the original\'s 36 px at the canvas\'s corner, as in follow mode',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=room standalone in its own iframe, drives it to level 87 '
        + '(480 × 320, drawn at 1×) through its own __swfBridge: every heart is 36 px at drawHealth\'s offsets × 3 from the '
        + 'canvas\'s top right, drawn in the band above the room; switched to follow mode, the hearts are the same canvas '
        + 'boxes (⚖ the user, 2026-12-03, option D). Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeHudHeartsOriginalSize,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G3c — the puzzlements' sibling row, G3b's shape one module over: the JS page mounted STANDALONE in this
 * row's own iframe and driven through its own `__swfBridge` to `Game(61, 104, 144)` — level 61's two red spinning
 * axes, the player standing where neither blade reaches (measured: no hit, no death in 600 ticks). No panel, preset
 * or AP state is touched; the iframe is removed however the row ends.
 *
 * It asserts what node cannot: the axe sheet DECODES in a browser and the page's tick loop counts the axes' updates,
 * so `__seedlingJsGraphics.hazards` reports both drawn as `seedling:puzzlement/spinningaxeRed` from the seedling pack,
 * and their angle CHANGES — the renderer's own update clock is live.
 */
export async function seedlingJsRuntimeGraphicsHazards(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=follow';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [61, 104, 144] }]);
        const g = win.__seedlingJsGraphics;
        const axesOf = (e) => (e?.ops ?? []).filter((o) => o.key === 'seedling:puzzlement/spinningaxeRed');
        const first = await tc.pollForValue(() => (axesOf(g.hazards).length >= 2 ? g.hazards : null),
            'the page drew the two red axes of level 61 from the pack', 15000, 100);
        tc.log(`hazards: ${JSON.stringify(g.hazards)}`);
        tc.assertEqual('level 61\'s two axes resolved to seedling:puzzlement/spinningaxeRed from the seedling pack', '2/seedling',
            `${axesOf(first).length}/${[...new Set(axesOf(first).map((o) => o.pack))].join(',')}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        const rot0 = axesOf(first).map((o) => o.rot).join(',');
        const turned = await tc.pollForValue(() => {
            const now = axesOf(g.hazards).map((o) => o.rot).join(',');
            return now !== rot0 ? now : null;
        }, 'an axe\'s angle changed (the update clock runs in the tick loop)', 10000, 50);
        tc.assertEqual('the axes turn (their angles moved off the first paint\'s)', true, !!turned);
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        const rt = win.__seedlingJsRuntime;
        tc.assertEqual('the run is in level 61 and did not halt', '61/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-hazards',
    name: 'Seedling JS runtime: the puzzlements in the original graphics (G3c)',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=follow standalone in its own iframe, drives it to level 61 '
        + '(two red spinning axes) through its own __swfBridge, and asserts the page draws each as '
        + 'seedling:puzzlement/spinningaxeRed from the seedling pack, every sheet decodes, an angle changes, and no console '
        + 'error. Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsHazards,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G4 — the effects and the overlays in a real browser: `jsRuntime.html?graphics=seedling` (room mode, the
 * default under a stack) mounted STANDALONE in the row's own iframe and driven through its own `__swfBridge` to
 * `Game(61, 104, 144)` — Dungeon 6's rain (heaviness 100), the stance G3c's row measured out of both axes' reach. No
 * panel, preset or AP state is touched; the iframe is removed however the row ends.
 *
 * It asserts what node cannot: the page HOLDS its clock for the boot build's 20 dead frames (the fade is drawn while the
 * run waits), the droplet and heart sheets DECODE, the rain is drawn as `seedling:fx/droplet` and three hearts as
 * `seedling:hud/heart` from the seedling pack, the black cover is gone once the hold ends, and nothing errs.
 */
export async function seedlingJsRuntimeGraphicsEffects(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [61, 104, 144] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const drops = (e) => (e?.ops ?? []).filter((o) => o.key === 'seedling:fx/droplet');
        const hearts = (e) => (e?.screen ?? []).filter((o) => o.key === 'seedling:hud/heart');
        const raining = await tc.pollForValue(() => (g.held >= 20 && drops(g.effects).length >= 3 ? g.effects : null),
            'the page held the boot fade and then drew the rain of level 61 from the pack', 15000, 100);
        tc.log(`effects: held ${g.held}, ${JSON.stringify(raining ? { ...raining, screen: raining.screen.length } : null)}`);
        tc.assertEqual('the boot build\'s 20 dead frames were held (the run waited, the fade was drawn)', true, g.held >= 20);
        tc.assertEqual('the rain resolved to seedling:fx/droplet from the seedling pack', 'seedling',
            [...new Set(drops(raining).map((o) => o.pack))].join(','));
        tc.assertEqual('three hearts, all full, drawn as seedling:hud/heart', '0,0,0', hearts(raining).map((o) => o.frame).join(','));
        tc.assertEqual('the black cover is gone after the hold', '0/0', `${raining?.cover}/${raining?.owed}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 61 and did not halt', '61/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-effects',
    name: 'Seedling JS runtime: the effects, hearts and fade in the original graphics (G4)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 61 (Dungeon 6 rain) '
        + 'through its own __swfBridge, and asserts the page holds the boot fade (20 dead frames), draws the rain as '
        + 'seedling:fx/droplet and three hearts as seedling:hud/heart from the seedling pack, the cover is gone after the hold, '
        + 'every sheet decodes, and no console error. Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsEffects,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G5 — the night layer in a real browser: `jsRuntime.html?graphics=seedling` (room mode; the lights are ON
 * by default under a stack) mounted STANDALONE in the row's own iframe and driven through its own `__swfBridge` to
 * `Game(40, 928, 96)` — Dungeon 4/2 (`lightalpha` 0.1: the composite at 0.72, fourteen torches, four orbs). No panel,
 * preset or AP state is touched; the iframe is removed however the row ends.
 *
 * It asserts what node cannot: the night canvas is drawn and MULTIPLIED over the room (the canvas is darker than the
 * same ops painted without it), the switch turns it off LIVE, and with the lights OFF the canvas is byte-identical to
 * the pre-G5 paint of the same ops (`checkNight`, 0 differing channels); then ON again; and nothing errs.
 */
export async function seedlingJsRuntimeGraphicsLights(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [40, 928, 96] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const lit = await tc.pollForValue(() => (rt.run?.level === 40 && g.lights.circles > 0 && g.lights.paints > 2 ? g.lights : null),
            'the page drew level 40\'s night layer (its lights) and composited it', 15000, 100);
        tc.log(`lights: ${JSON.stringify(lit)}`);
        tc.assertEqual('the lights are ON by default under a stack', 'on/true', `${lit?.setting}/${lit?.on}`);
        tc.assertEqual('level 40 composites at 1 − 0.9·0.2 − 0.1 = 0.72', '0.72', lit ? lit.alpha.toFixed(2) : null);
        const on = g.checkNight();
        tc.log(`checkNight ON: ${JSON.stringify(on)}`);
        tc.assertEqual('lights ON: the canvas differs from the paint without the night layer, and is darker', 'true/true',
            `${(on?.differ ?? 0) > 0}/${on?.darker}`);
        await g.set({ lights: 'off' });
        const offPaints = await tc.pollForValue(() => (!g.lights.on && g.lights.alpha === 0 && g.frames > 0 ? g.frames : null),
            'the switch turned the lights off live', 5000, 50);
        tc.reportCondition('the lights switch applied live (no re-mount)', !!offPaints);
        await tc.pollForCondition(() => g.frames >= (offPaints ?? 0) + 2, 'two paints with the lights off', 5000, 50);
        const off = g.checkNight();
        tc.log(`checkNight OFF: ${JSON.stringify(off)}`);
        tc.assertEqual('lights OFF: the canvas is byte-identical to the pre-G5 paint of the same ops', '0', String(off?.differ));
        await g.set({ lights: 'on' });
        const back = await tc.pollForValue(() => (g.lights.on && g.lights.alpha > 0 ? g.lights : null), 'the lights came back on live', 5000, 50);
        tc.reportCondition('the lights switched back on live', !!back);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 40 and did not halt', '40/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-lights',
    name: 'Seedling JS runtime: the night layer (lights) in the original graphics (G5)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 40 (Dungeon 4/2, '
        + 'lightalpha 0.1) through its own __swfBridge, and asserts the night layer is drawn and composited at 0.72 (the '
        + 'canvas darker than the same ops painted without it), the lights switch off LIVE and the canvas is then '
        + 'byte-identical to the pre-G5 paint, the lights switch back on, every sheet decodes, and no console error. '
        + 'Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsLights,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingJsRuntimeBotCompletesAtlasLocation(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_LOCATION_PATH });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt } = up;
        const expected = (getSphereStateSingleton().getSphereData() ?? []).flatMap((s) => s.locations ?? []);
        tc.log(`sphere log locations: ${JSON.stringify(expected)}; bot start region '${bot.getCurrentRegion?.() ?? '?'}'`);
        tc.assertEqual('the sphere log starts in the atlas room (its chest)', CHEST_LOCATION, expected[0] ?? null);
        await bot.play();
        const finished = await tc.pollForCondition(() => (bot.getStatus() || '').startsWith('finished')
            || errorStatuses(bot).length > 0, 'the bot drained its sphere queue (or named an error)', 90000, 250);
        if (!finished || errorStatuses(bot).length > 0) {
            tc.log(`bot status "${bot.getStatus()}"; walk: ${rt.playback.describe()}; log tail `
                + JSON.stringify(bot.getLog?.().slice(-8) ?? []), 'error');
        }
        tc.assertEqual('the Playback Bot completed seedling_atlas_location (an atlas room, then two maze rooms)', true,
            (bot.getStatus() || '').startsWith('finished'));
        await tc.stateManager.pingWorker('after-bot-run', 5000);
        const facts = snapshotFacts(tc);
        tc.assertEqual('every sphere-log location is checked', '[]', JSON.stringify(expected.filter((n) => !facts.checked.has(n))));
        tc.assertEqual(`the goal (${GOAL_ITEM}) is held`, true, facts.held(GOAL_ITEM) > 0);
        const path = walkedRegions();
        tc.log(`gameState path (regionMove destinations): ${JSON.stringify(path)}`);
        tc.assertEqual('the bot crossed OUT of the atlas room through its door (gameState path: region_2_3, region_3_3)',
            true, path.includes('region_2_3') && path.includes('region_3_3'));
        tc.assertEqual('the page took the house door (a pendingExit from level 86)', true,
            reportedExits(up.win).some((e) => e.fromLevel === 86 && e.type === 'teleporter'));
        const log = bot.getLog?.() ?? [];
        tc.assertEqual('the bot wrote a status log to read errors out of', true, log.length > 1);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
        tc.assertEqual('no death and no halt on the JS runtime', '0/null', `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-bot-completes-atlas-location',
    name: 'Seedling JS runtime: the Playback Bot completes seedling_atlas_location (a real room)',
    description: 'With flashPanel.runtime = js, the Playback Bot drains seedling_atlas_location\'s sphere log: the '
        + 'flash_seedling controller walks the real starting house\'s chest (an atlas check) and its door into the '
        + 'maze, the maze controller the rest — all locations checked, victory held, no error: status, crossings '
        + 'witnessed by gameState\'s path.',
    testFunction: seedlingJsRuntimeBotCompletesAtlasLocation,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/* ⛓ b2 (⚖ the maintainer 2026-12-03, "Merge the atlas walks"): `seedling-js-runtime-bot-walks-atlas-rooms` was MERGED into
 * `seedling-js-runtime-graphics-one-fade-per-crossing`, which walks the same route (the chest through the house door,
 * then the tile target in dungeon1_room1__r0c4); its gameState-path and exit-type assertions moved there. */

// ── bot-discovery-mode: the Playback Bot's DISCOVERY source on real atlas rooms (first goals) ──

/**
 * ⛓ DISCOVERY SOURCE on Seedling (slice bot-discovery-mode; ⚖ the user 2026-11-30T02:39:23Z: "simple world, then
 * Seedling"). seedling_atlas on the JS runtime, discovery mode on with walk-to-reveal (session overrides, cleared
 * after), target source discovery, Play: the bot's first goals come from only what it has found. Records, per region
 * the bot entered, what the crossing revealed (the region, and how many of its locations and exits). Done = 5 goals
 * reached (the 6th chosen, or the stop) with no error: status.
 */
export async function seedlingJsRuntimeBotDiscoveryFirstGoals(tc) {
    const PREFIX = 'moduleSettings.discovery.';
    const WALK_TO_REVEAL = { enableDiscoveryMode: true, regionDiscoveryTrigger: 'onEnter', autoDiscoverLocations: true, autoDiscoverExits: true };
    const { default: discovery } = await import('../../discovery/singleton.js');
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    let bot = null;
    let previousSource = 'sphere';
    try {
        for (const [key, value] of Object.entries(WALK_TO_REVEAL)) {
            await settingsManager.updateSetting(`${PREFIX}${key}`, value, { persist: false });
        }
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        bot = ready.bot;
        previousSource = bot.getTargetSource();
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const start = await tc.pollForValue(() => (bot.getCurrentRegion?.() === 'overworld_start__r8c0' ? true : null),
            'the bot is in the start region (overworld_start__r8c0)', 15000, 200);
        tc.reportCondition('the bot starts in overworld_start__r8c0', !!start);
        if (!start) return tc.getOverallResult();
        bot.setTargetSource('discovery');
        tc.reportCondition('target source is "discovery"', bot.getTargetSource() === 'discovery');

        const staticData = tc.stateManager.getStaticData();
        const revealed = (r) => {
            const region = staticData.regions.get(r);
            const locs = (region?.locations ?? []).map((l) => l.name);
            const exits = (region?.exits ?? []).map((e) => e.name);
            return `${r}: region ${discovery.isRegionDiscovered(r) ? 'yes' : 'no'}, `
                + `locations ${locs.filter((n) => discovery.isLocationDiscovered(n)).length}/${locs.length}, `
                + `exits ${exits.filter((e) => discovery.isExitDiscovered(r, e)).length}/${exits.length}`;
        };
        tc.log(`at start: ${revealed('overworld_start__r8c0')}`);
        const before = walkedRegions().length;
        await bot.play();
        const enough = await tc.pollForCondition(() => {
            const g = bot.getDiscoveryGoals();
            return g.length >= 6 || g[g.length - 1]?.kind === 'stop' || errorStatuses(bot).length > 0
                || /^(blocked|stopped|discovery mode is off)/.test(bot.getStatus() || '');
        }, 'the bot reached 5 discovery goals (or stopped)', 180000, 500);
        const goals = bot.getDiscoveryGoals();
        tc.log(`Discovery goals (${goals.length}): ${goals.map((g, i) => `${i + 1}. ${g.kind === 'location' ? `check "${g.location}" (${g.region})`
            : g.kind === 'exit' ? `exit "${g.exit}" (${g.region}) → ${g.toKnown ? 'known' : '???'}` : `stop ${g.checked}/${g.regionsFound}`}`).join(' | ')}`);
        const entered = [...new Set(walkedRegions().slice(before))];
        for (const r of entered) tc.log(`entered → ${revealed(r)}`);
        tc.log(`bot status: "${bot.getStatus()}"; log tail: ${JSON.stringify(bot.getLog?.().slice(-8) ?? [])}`);
        tc.reportCondition(`5 goals reached (${goals.length} chosen; status "${bot.getStatus()}")`,
            !!enough && (goals.length >= 6 || goals[goals.length - 1]?.kind === 'stop'));
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
        tc.reportCondition(`every region the bot entered was discovered with its locations and exits (${entered.length} entered)`,
            entered.length > 0 && entered.every((r) => {
                const region = staticData.regions.get(r);
                return discovery.isRegionDiscovered(r)
                    && (region?.locations ?? []).every((l) => discovery.isLocationDiscovered(l.name))
                    && (region?.exits ?? []).every((e) => discovery.isExitDiscovered(r, e.name));
            }));
    } finally {
        try { bot?.stop?.(); } catch { /* best effort */ }
        try { bot?.setTargetSource?.(previousSource === 'discovery' ? 'sphere' : previousSource); } catch { /* best effort */ }
        for (const key of Object.keys(WALK_TO_REVEAL)) {
            try { await settingsManager.clearOverride(`${PREFIX}${key}`); } catch { /* best effort */ }
        }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-bot-discovery-first-goals',
    name: 'Seedling JS runtime: the Playback Bot\'s discovery source takes its first goals on atlas rooms',
    description: 'seedling_atlas on the JS runtime, discovery mode on (walk-to-reveal), the bot\'s target source '
        + '"discovery": it plays its first five goals from only what it has found (no sphere log), each entered '
        + 'region revealed with its locations and exits; no error: status.',
    testFunction: seedlingJsRuntimeBotDiscoveryFirstGoals,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling solver-walk S1: the Playback Bot's SOLVER mode on the live page ──

const SOLVER_WALK_KEY = 'moduleSettings.flashPanel.seedlingSolverWalk';
const VANILLA_MAP_URL = 'modules/flashPanel/atlases/seedling-map.json';
/** The enemy witness (⚖ Q2): level 6, entered from level 5, out by its stairs up at (224, 32) — past the bobs. */
const ENEMY_ROOM = Object.freeze({ level: 6, from: 5, stairs: { x: 224, y: 32 }, to: 7 });

export async function seedlingJsRuntimeSolverWalksEnemyRoom(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win, panel } = up;
        tc.assertEqual('the panel\'s surface carries the setting (seedlingSolverWalk = true)', true,
            panel.seedlingPlaybackSurface()?.solverWalk ?? null);
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        // ── the room, derived from the map (no coordinates typed but the witness's own) ──
        const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
        const room = map.levels.find((l) => l.level === ENEMY_ROOM.level);
        const tile = (e) => [Math.floor(e.x / map.tile_size), Math.floor(e.y / map.tile_size)];
        const door = room.entities.find((e) => Number(e.attrs?.to) === ENEMY_ROOM.from);
        const stairs = room.entities.find((e) => e.x === ENEMY_ROOM.stairs.x && e.y === ENEMY_ROOM.stairs.y);
        const spawn = returnSpawnTable(map).get(returnKey(ENEMY_ROOM.level, ...tile(door)));
        tc.reportCondition(`level ${ENEMY_ROOM.level} has its door from ${ENEMY_ROOM.from}, its stairs and a return spawn`,
            !!(door && stairs && spawn));
        if (!door || !stairs || !spawn) return tc.getOverallResult();
        const bobs = room.entities.filter((e) => /bob/i.test(e.type)).length;
        tc.log(`level ${ENEMY_ROOM.level}: ${bobs} bob(s); spawn (${spawn.x}, ${spawn.y}); stairs tile ${JSON.stringify(tile(stairs))}`);
        tc.assertEqual('the witness room has enemies (bobs)', true, bobs > 0);

        // ── the page handle teleports the real page into the room (⚖ Q2: no new preset) ──
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [ENEMY_ROOM.level, spawn.x, spawn.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === ENEMY_ROOM.level,
            `the page is in level ${ENEMY_ROOM.level}`, 10000, 100);
        tc.reportCondition('teleported into the enemy room', !!there);
        if (!there) return tc.getOverallResult();
        const exitsBefore = reportedExits(win).length;
        const answer = rt.playback.walkTo({ kind: 'exit', level: ENEMY_ROOM.level, tiles: [tile(stairs)] });
        tc.assertEqual('the page accepted the stairs goal', true, !!answer?.ok);
        rt.playback.play();
        const crossed = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
            'the solver-driven walk settled (done / failed / halted)', 60000, 200);
        const s = rt.playback.solverStats;
        tc.log(`walk: ${rt.playback.describe()}; solver ${JSON.stringify({ ...s, lastSolve: s.lastSolve
            ? { ...s.lastSolve, goal: undefined } : null })}`);
        tc.reportCondition('the walk settled', !!crossed);
        tc.assertEqual('the walk is DONE (the stairs were taken)', 'done', rt.playback.state);
        tc.assertEqual('the SOLVER drove it: solved once, no decline', '1/0', `${s.solves}/${s.declines}`);
        // ⛓ S2 — off the page thread.
        tc.assertEqual('the solve ran in the page\'s WORKER', 'worker', s.lastSolve?.where ?? null);
        tc.assertEqual('the plan used the solver\'s enemy verb (bait) — the J2 walker cannot', true,
            (s.lastSolve?.verbs ?? []).includes('bait'));
        tc.assertEqual('every planned key was played on the page clock (no refutation)', `${s.lastSolve?.keys}/0`,
            `${s.played}/${s.refutations}`);
        const exits = reportedExits(win).slice(exitsBefore);
        tc.assertEqual(`the crossing was reported: a pendingExit from level ${ENEMY_ROOM.level} at the stairs to ${ENEMY_ROOM.to}`,
            JSON.stringify({ fromLevel: ENEMY_ROOM.level, type: 'stairsup', ...ENEMY_ROOM.stairs, to: ENEMY_ROOM.to }),
            JSON.stringify(exits[0] ?? null));
        tc.assertEqual(`the page is in level ${ENEMY_ROOM.to}`, ENEMY_ROOM.to, rt.run?.level ?? null);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-walks-enemy-room',
    name: 'Seedling JS runtime: the solver mode walks a real ENEMY room (L6, past the bobs)',
    description: 'With flashPanel.runtime = js and flashPanel.seedlingSolverWalk ON, on seedling_atlas: the page '
        + 'handle teleports the real page into level 6 (new_instance Game, ⚖ no new preset) and its Playback Bot '
        + 'feet walk to the stairs (224, 32): the real solver (solveSegment with the session as prefix) plans a bait '
        + 'past the bobs, the page plays it one key set per tick, and the stairs crossing is reported — 0 HALT, no '
        + 'refutation, no error: status.',
    testFunction: seedlingJsRuntimeSolverWalksEnemyRoom,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ SOLVE PROGRESS (JS half): the panel's progress view on a real solve ──

/** ⛓ SOLVE PROGRESS S1 — the progress refresh rate (ms); this row pins it to the default it was written against. */
const SOLVE_PROGRESS_INTERVAL_KEY = 'moduleSettings.flashPanel.seedlingSolveProgressIntervalMs';
const SOLVE_PROGRESS_ROW_INTERVAL_MS = 100;

export async function seedlingJsRuntimeSolveProgressView(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    let previousSections = null;
    let panelUsed = null;
    let previousInterval = SOLVE_PROGRESS_ROW_INTERVAL_MS;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    try { previousInterval = await settingsManager.getSetting(SOLVE_PROGRESS_INTERVAL_KEY, SOLVE_PROGRESS_ROW_INTERVAL_MS); } catch { /* keep the default */ }
    let svc = null;
    try {
        // ⚖ This row SETS its own state: solver mode on (a session-only override) and, once the panel is up, the
        // Solver section OPEN (⛓ PANEL LAYOUT: the section is the view's switch) — both restored below.
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        await settingsManager.updateSetting(SOLVE_PROGRESS_INTERVAL_KEY, SOLVE_PROGRESS_ROW_INTERVAL_MS, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, panel } = up;
        panelUsed = panel;
        previousSections = panel.sectionState();
        panel.setSectionOpen('solver', true);
        const view = panel._solveProgressView;
        tc.assertEqual('the progress view is open (the Solver section is open)', true, !!view?.isOpen);
        svc = rt.playback.solveService;
        tc.assertEqual('the JS page solves in its WORKER service', true, typeof svc?.subscribeProgress === 'function');
        // the feed re-resolves the page's service each second: wait until it listens, BEFORE the solve starts
        const listening = await tc.pollForCondition(() => svc.progressSubscribed === true,
            'the view subscribed to the page\'s solve service', 5000, 100);
        tc.reportCondition('the view listens to the page\'s solve service before the solve', !!listening);
        if (!listening) return tc.getOverallResult();

        const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
        const room = map.levels.find((l) => l.level === ENEMY_ROOM.level);
        const tile = (e) => [Math.floor(e.x / map.tile_size), Math.floor(e.y / map.tile_size)];
        const door = room.entities.find((e) => Number(e.attrs?.to) === ENEMY_ROOM.from);
        const stairs = room.entities.find((e) => e.x === ENEMY_ROOM.stairs.x && e.y === ENEMY_ROOM.stairs.y);
        const spawn = returnSpawnTable(map).get(returnKey(ENEMY_ROOM.level, ...tile(door)));
        tc.reportCondition(`level ${ENEMY_ROOM.level} has its door, its stairs and a return spawn`, !!(door && stairs && spawn));
        if (!door || !stairs || !spawn) return tc.getOverallResult();
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [ENEMY_ROOM.level, spawn.x, spawn.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === ENEMY_ROOM.level,
            `the page is in level ${ENEMY_ROOM.level}`, 10000, 100);
        tc.reportCondition('teleported into the enemy room', !!there);
        if (!there) return tc.getOverallResult();
        const answer = rt.playback.walkTo({ kind: 'exit', level: ENEMY_ROOM.level, tiles: [tile(stairs)] });
        tc.assertEqual('the page accepted the stairs goal', true, !!answer?.ok);
        rt.playback.play();
        const settled = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
            'the solver-driven walk settled', 60000, 200);
        tc.reportCondition('the walk settled', !!settled);
        tc.assertEqual('the walk is DONE', 'done', rt.playback.state);
        const s = rt.playback.solverStats;
        tc.assertEqual('the SOLVER drove it, in the worker', '1/worker', `${s.solves}/${s.lastSolve?.where ?? null}`);

        // ── the view: the stream arrived, finished, and was drawn ──
        const st = view.state;
        tc.log(`view: ${st.received} update(s), seq ${st.seq}, final ${st.final}; service ${JSON.stringify(svc.stats)}`);
        tc.assertEqual('the view received the FINAL snapshot of the solve', true, st.final === true);
        tc.assertEqual('the final snapshot\'s segment finished solved', 'solved', st.snapshot?.segment?.outcome ?? null);
        // ⛓ S1 — the ceiling is the rate setting's, which the view carried onto the solve's envelope
        tc.assertEqual('the view asks for the row\'s rate', SOLVE_PROGRESS_ROW_INTERVAL_MS, view.intervalMs);
        tc.assertEqual(`the progress messages came at most one per ${SOLVE_PROGRESS_ROW_INTERVAL_MS} ms: updates ≤ the `
            + 'solve\'s wait / the interval + 2', true,
            st.received <= Math.ceil((s.lastSolve?.waitMs ?? 0) / SOLVE_PROGRESS_ROW_INTERVAL_MS) + 2);
        const rows = view.tree.querySelectorAll('div').length;
        tc.assertEqual('the tree is drawn (≥ 1 row)', true, rows >= 1);
        tc.assertEqual('the meter reads the attempt against the budget', true,
            /^work \d+ \/ \d+ units/.test(view.meterText.textContent));
        // ⛓ S2 — TIER A: the final snapshot's asks by site and work counters are drawn, and nothing is active
        view.flush();
        tc.assertEqual('the asks by site are drawn (Tier A)', true,
            /^asks by site \(this segment\): /.test(view.asksText.textContent));
        tc.assertEqual('the work counters are drawn (Tier A)', true, /^work: ticks \d+ · /.test(view.workText.textContent));
        tc.assertEqual('the active path reads finished (Tier A)', 'active: — (finished)', view.pathText.textContent);
        // ⛓ RK VIEW — the v2 snapshot's refusals by kind and last why are drawn, and each listed row's chips are its
        // `rejectionKinds` (the in-app solve may refuse nothing: then the line reads `none yet` and no row has chips)
        const final = st.snapshot ?? {};
        tc.log(`RK view: v ${final.v}; ${view.kindsText.textContent} | ${view.whyText.textContent.slice(0, 160)}`);
        tc.assertEqual('the snapshot is v: 2 (hammer-phase RK)', true, final.v >= 2);
        tc.assertEqual('the refusals by kind are drawn (RK view)', true,
            /^refusals by kind \(this segment, each once\): /.test(view.kindsText.textContent));
        const why = final.lastWhy ?? null;
        tc.assertEqual('the last why is drawn iff the segment has one (RK view)', true, why === null
            ? view.whyText.textContent === '' : view.whyText.textContent.startsWith(`last why: ${why.kind} at ${why.key}: `));
        // the finished tree is one collapsed root row: its chips are the root's kinds (their ORDER is the unit rows')
        const rootChips = (view._lines[0]?._chips?.children ?? []).map((c) => c.textContent).sort();
        const rootKinds = Object.entries(final.tree?.rejectionKinds ?? {}).filter(([, n]) => n > 0)
            .map(([k, n]) => `${k} ${n}`).sort();
        tc.assertEqual('the root row\'s chips are its rejectionKinds (RK view)', JSON.stringify(rootKinds),
            JSON.stringify(rootChips));
        // ⛓ STAMPS VIEW — S3's Tier B stamps on the real solve: the request (kept from the solve's FIRST post — the
        // final snapshot does not carry it), the plan in hand, and where the time went (Σ = the attempt's wall)
        tc.log(`stamps view: ${view.requestText.textContent} | ${view.bestText.textContent} | ${view.etaText.textContent}`
            + ` | ${view.wallText.textContent}`);
        tc.assertEqual('the request identity is drawn, kept from the first post (stamps view)', true,
            final.request === undefined && /^request: .* · boot L\d+ · /.test(view.requestText.textContent));
        tc.assertEqual('the plan in hand is drawn (stamps view)', true, /^best: (ok · \d+ ticks|refused|none yet)/.test(view.bestText.textContent));
        tc.assertEqual('the wall by site is drawn (stamps view)', true,
            /^wall by site \(this attempt\): .* · Σ [\d.]+ (ms|s)$/.test(view.wallText.textContent));
        // ⛓ FRAME VIEW — hammer-phase TC2's `frame` on the real solve. Whether a POSTED snapshot carries one is
        // timing, not a property: L6's frames (the climbs on `sandtrap@64,16`) are a short stretch of its 41 snapshots
        // between the tap's 100 ms posts — measured: 2–3 of 6–8 posts locally, 0 of 8 on CI at aedde83273. So the
        // count is logged, not asserted; the marks themselves are pinned in seedlingSolveProgressView.test.js. What
        // holds on every run: the final frame is null, so no mark is left on the map and the frame line is empty.
        tc.log(`frame view: ${view.stats.framesReceived} note(s) carried a frame, ${view.stats.framesMarked} render(s) `
            + `marked one, ${view.stats.marksDrawn} marks redraw(s)`);
        tc.assertEqual('the final frame is null: no marks, an empty frame line (frame view)', true,
            final.frame === null && view.marks === null && (view.frameLine?.textContent ?? '') === '');
        // ⛓ CACHES VIEW — hammer-phase PR's `caches` and `churn` on the real solve, drawn at the end of the meter: each
        // line is the model's text of the final snapshot (the counts are pinned per level in solveProgress.test.js),
        // and a closed segment closed every frame it opened (`open 0`)
        tc.log(`caches view: ${view.cachesText?.textContent ?? '(no line)'} | ${view.churnText?.textContent ?? '(no line)'}`);
        tc.assertEqual('the final snapshot carries `caches` and `churn` (hammer-phase PR)', true,
            !!final.caches && !!final.churn);
        tc.assertEqual('the caches line is drawn, last in the meter (caches view)', true,
            view.meter.lastElementChild === view.cachesBox && view.cachesText.textContent === cachesText(final));
        tc.assertEqual('the churn line is drawn, the solved segment with no frame left open (caches view)', true,
            view.churnText.textContent === churnText(final) && / · open 0 · climb moves \d+$/.test(view.churnText.textContent));
        // a soft-lock refusal in the solve is in the danger colour wherever it is drawn (L6 may have none: logged)
        const softChips = [...view.tree.querySelectorAll('span')].filter((c) => /^soft-lock \d+$/.test(c.textContent));
        tc.log(`caches view: ${softChips.length} soft-lock chip(s) on the listed rows`);
        // the browser normalises a colour it is given, so compare against the danger colour as it normalised it
        const probe = document.createElement('span');
        probe.style.color = DANGER_COLOUR;
        tc.assertEqual('every soft-lock chip is in the danger colour (caches view)', true,
            softChips.every((c) => c.style.color === probe.style.color));
        if (st.snapshot?.tiles) {
            tc.assertEqual('the tile map is ONE canvas sized to the room', `${st.snapshot.tiles.cols}x${st.snapshot.tiles.rows}`,
                `${Math.round(view.canvas.width / view._px)}x${Math.round(view.canvas.height / view._px)}`);
        }
        // the "last update N s ago" indicator ticks on its own (never implies liveness from the throttle)
        const aged = await tc.pollForCondition(() => /last update [1-9]\d* s ago/.test(view.header.textContent),
            'the header\'s "last update N s ago" advanced', 5000, 100);
        tc.reportCondition('the age indicator advances while nothing arrives', !!aged);
        tc.assertEqual('the open Solver section never hid the view after the final note', true, view.isOpen);
        // ⛓ PANEL LAYOUT — the progress line under the game read the same final state; ⛓ WATCHER VIEW (slice
        // `seedling-solver-panel-view`): it writes the Solver section's headline (was `solver: solved (solve #N) · work …`)
        const line = panel._solveProgressLine;
        await tc.pollForCondition(() => /^✓ Solved in .+ · Found a \d+-tick route /.test(line.text.textContent),
            'the progress line drew the final state', 3000, 100);
        tc.assertEqual('the progress line reads the final state (the solved headline and the route it found)', true,
            /^✓ Solved in .+ · Found a \d+-tick route /.test(line.text.textContent));
        tc.assertEqual('the progress line mirrors the final note', 'true/solved', `${line.element.dataset.final}/${line.element.dataset.outcome}`);

        // ⛓ PANEL LAYOUT — closing the Solver section HIDES the view but keeps it LISTENING (the progress line needs
        // the next solve); only the panel's teardown unsubscribes (pinned in seedlingSolveProgress.test.js)
        panel.setSectionOpen('solver', false);
        tc.assertEqual('a closed Solver section hides the view and keeps its listener', 'false/true',
            `${view.isOpen}/${svc.progressSubscribed === true}`);
    } finally {
        if (panelUsed && previousSections) {
            for (const [id, open] of Object.entries(previousSections)) panelUsed.setSectionOpen(id, open);
        }
        try { await settingsManager.updateSetting(SOLVE_PROGRESS_INTERVAL_KEY, previousInterval, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solve-progress-view',
    name: 'Seedling JS runtime: the panel\'s SOLVE PROGRESS view on a real solve (L6, past the bobs)',
    description: 'With flashPanel.runtime = js, the solver mode on and the panel\'s Solver section open, on '
        + 'seedling_atlas: the view subscribes to the page\'s worker service before the solve, the L6 enemy-room solve '
        + 'streams its progress, and the view holds the FINAL snapshot (solved), draws its tree, its tile canvas and '
        + 'its work meter and its caches/churn lines, and its "last update N s ago" advances; the open section never '
        + 'hides it; the progress line under the game reads the final state; closing the section hides the view and '
        + 'keeps it listening.',
    testFunction: seedlingJsRuntimeSolveProgressView,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ PANEL LAYOUT (slice `seedling-panel-layout`, ⚖ the user 2026-10-24): the Seedling panel's sections ──

const SECTIONS_STORAGE_KEY = 'flashPanel_sections';
const PROGRESS_INTERVAL_KEY = 'moduleSettings.flashPanel.seedlingSolveProgressIntervalMs';

/**
 * The panel on the JS runtime, seedling_atlas (the rows below need a Seedling game, so every section applies), with
 * its sections and their saved state captured for the restore. ⚖ Each row SETS its own state and puts it back.
 */
async function layoutPanel(tc) {
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
    if (!ready) return null;
    const up = await atlasPanelOnJs(tc, staleAdapter);
    if (!up) return null;
    let saved = null;
    try { saved = localStorage.getItem(SECTIONS_STORAGE_KEY); } catch { saved = null; }
    return { ...up, sections: up.panel.sectionState(), saved };
}

function restoreLayout(ctx) {
    if (!ctx) return;
    for (const [id, open] of Object.entries(ctx.sections)) ctx.panel.setSectionOpen(id, open);
    try {
        if (ctx.saved === null) localStorage.removeItem(SECTIONS_STORAGE_KEY); else localStorage.setItem(SECTIONS_STORAGE_KEY, ctx.saved);
    } catch { /* storage unavailable */ }
}

const savedSections = () => { try { return JSON.parse(localStorage.getItem(SECTIONS_STORAGE_KEY) ?? 'null'); } catch { return null; } };

export async function seedlingPanelLayoutSections(tc) {
    let ctx = null;
    let previousRuntime = 'auto';
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        ctx = await layoutPanel(tc);
        if (!ctx) return tc.getOverallResult();
        const { panel } = ctx;
        const root = panel.rootElement;
        // the order, top to bottom: the title + status, the game, the progress line, Solver, Checkpoints, Settings, Tools
        // (⛓ seedling-checkpoints-panel: the Checkpoints section between Solver and Settings)
        const order = [root.querySelector('.flash-panel-header'), root.querySelector('.flash-panel-stage'),
            root.querySelector('.flash-panel-solve-progress-line'),
            ...['solver', 'checkpoints', 'settings', 'tools'].map((id) => panel.sections[id])];
        tc.assertEqual('every part is there', true, order.every(Boolean));
        tc.assertEqual('they are the root\'s children in the order asked for', true,
            order.every((el, i) => el.parentNode === root && (i === 0 || (order[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))));
        tc.assertEqual('the header holds only the title (the game\'s name) and the status', 'Seedling|2',
            `${panel.titleElement.textContent}|${root.querySelector('.flash-panel-header').children.length}`);
        tc.assertEqual('the game (the iframe) is inside the stage', true, panel.stageElement.contains(document.getElementById(panel.flashObjectId)));
        tc.assertEqual('the solve-progress view is in the Solver section; the log, the controls and the teleport rows in Tools', true,
            panel.sections.solver.contains(panel._solveProgressView.element) && panel.sections.tools.contains(panel.logElement)
            && panel.sections.tools.contains(root.querySelector('.flash-panel-wirecheck')) && panel.sections.tools.contains(panel.teleportRow)
            && panel.sections.tools.contains(panel.apFoundElement));
        tc.assertEqual('the "Solve Progress" off/auto/always button is gone', null, root.querySelector('.flash-panel-solve-progress-toggle'));
        tc.assertEqual('a Seedling game shows the progress line, the Solver section and the Checkpoints section', 'flex//',
            `${panel._solveProgressLine.element.style.display}/${panel.sections.solver.style.display}/${panel.sections.checkpoints.style.display}`);

        // collapse: the section's state is the view's mode, and it is SAVED per viewer
        panel.setSectionOpen('solver', true);
        panel.setSectionOpen('checkpoints', false);
        panel.setSectionOpen('settings', false);
        panel.setSectionOpen('tools', true);
        tc.assertEqual('saved: {solver open, checkpoints closed, settings closed, tools open}',
            JSON.stringify({ solver: true, checkpoints: false, settings: false, tools: true }),
            JSON.stringify(savedSections()));
        tc.assertEqual('an open Solver section shows the view (mode always)', 'true/always',
            `${panel._solveProgressView.isOpen}/${panel._solveProgressView.mode}`);
        // a click on a section's title toggles it, and the toggle is saved
        panel.sections.settings.querySelector('summary').click();
        const clicked = await tc.pollForCondition(() => savedSections()?.settings === true,
            'a click on "Settings" opened it and the state was saved', 3000, 50);
        tc.reportCondition('a click on a section title opens it and saves the state', !!clicked);
        panel.setSectionOpen('solver', false);
        tc.assertEqual('a closed Solver section hides the view and keeps it listening (mode listen)', 'false/listen/true',
            `${panel._solveProgressView.isOpen}/${panel._solveProgressView.mode}/${panel._solveProgressView.isListening}`);
        // the saved state is what a panel (re)built for this viewer opens with — ⛓ seedling-checkpoints-panel: a state
        // saved BEFORE the Checkpoints section existed (no `checkpoints` entry) restores, with Checkpoints closed
        localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify({ solver: true, settings: false, tools: false }));
        panel._restoreSections();
        tc.assertEqual('a restore reads the saved state (an old state without "checkpoints": that section closed)',
            JSON.stringify({ solver: true, checkpoints: false, settings: false, tools: false }),
            JSON.stringify(panel.sectionState()));
        tc.assertEqual('the restored Solver section is the view\'s state', true, panel._solveProgressView.isOpen);
    } finally {
        restoreLayout(ctx);
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-panel-layout-sections',
    name: 'Seedling panel layout: the sections, in order, collapsible, saved per viewer',
    description: 'On the JS runtime, seedling_atlas: the panel is the title + status, the game, the solver\'s progress line, '
        + 'then the Solver, Checkpoints, Settings and Tools sections, in that order; the view is in Solver, the log, buttons, teleport rows '
        + 'and AP readout in Tools; the old Solve Progress button is gone; opening/closing a section (by call or a click on '
        + 'its title) is saved in localStorage and read back; the Solver section\'s state is the view\'s (always / listen).',
    testFunction: seedlingPanelLayoutSections,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingPanelLayoutSettings(tc) {
    let ctx = null;
    let previousRuntime = 'auto';
    let previousCamera = 'room';
    let previousInterval = null;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousCamera = await settingsManager.getSetting(CAMERA_SETTING_KEY, 'room'); } catch { /* keep room */ }
    try { previousInterval = await settingsManager.getSetting(PROGRESS_INTERVAL_KEY); } catch { /* keep the default */ }
    try {
        ctx = await layoutPanel(tc);
        if (!ctx) return tc.getOverallResult();
        const { panel } = ctx;
        panel.setSectionOpen('settings', true);
        const control = (prop) => panel.rootElement.querySelector(`.flash-panel-setting[data-setting="${prop}"] .flash-panel-setting-input`);
        const row = (prop) => panel.rootElement.querySelector(`.flash-panel-setting[data-setting="${prop}"]`);
        const shown = ['runtime', 'seedlingJsGraphics', 'seedlingJsCamera', 'seedlingJsLights', 'seedlingSolverWalk',
            'seedlingSolveProgressIntervalMs'].map((p) => `${p}:${row(p)?.style.display}`);
        tc.assertEqual('on the JS runtime every control is shown', true, shown.every((x) => x.endsWith(':flex')));
        tc.assertEqual('the solver budgets and the fidelity switches are NOT in the section', 0,
            panel.rootElement.querySelectorAll('.flash-panel-setting[data-setting*="Budget"], .flash-panel-setting[data-setting*="UpgradeWindow"], '
                + '.flash-panel-setting[data-setting*="KillLock"], .flash-panel-setting[data-setting*="Contact"]').length);
        const runtime = control('runtime');
        const offered = [...runtime.options].filter((o) => !o.hidden).map((o) => o.textContent);
        tc.log(`runtime choices: ${offered.join(' | ')}`);
        tc.assertEqual('the runtime offers auto (naming what it picks) and the runtimes Seedling\'s wiring plays', true,
            offered[0] === 'auto (→ wasm)' && ['wasm', 'js'].every((r) => offered.includes(r)));
        tc.assertEqual('the runtime control shows the setting', 'js', runtime.value);

        // control → setting: the refresh rate (applies from the next solve), the same key the Settings panel writes
        const interval = control('seedlingSolveProgressIntervalMs');
        const target = [...interval.options].map((o) => o.value).find((v) => v !== interval.value);
        interval.value = target;
        interval.dispatchEvent(new Event('change'));
        const wrote = await tc.pollForCondition(async () => Number(await settingsManager.getSetting(PROGRESS_INTERVAL_KEY)) === Number(target),
            `the control wrote ${PROGRESS_INTERVAL_KEY} = ${target}`, 3000, 50);
        tc.reportCondition('the Settings section\'s control writes the setting', !!wrote);
        const applied = await tc.pollForCondition(() => panel._solveProgressView.intervalMs === Number(target),
            'the panel applied the written rate to its view', 3000, 50);
        tc.reportCondition('the written setting is applied (the view\'s rate)', !!applied);

        // setting → control: the camera, written the way the Settings panel writes it
        const camera = control('seedlingJsCamera');
        const next = previousCamera === 'follow' ? 'room' : 'follow';
        await settingsManager.updateSetting(CAMERA_SETTING_KEY, next, { persist: false });
        const followed = await tc.pollForCondition(() => camera.value === next,
            `the camera control follows the setting (${next})`, 3000, 50);
        tc.reportCondition('the control follows a setting written elsewhere', !!followed);
    } finally {
        try { await settingsManager.updateSetting(CAMERA_SETTING_KEY, previousCamera, { persist: false }); } catch { /* best effort */ }
        try {
            if (previousInterval !== null && previousInterval !== undefined) await settingsManager.updateSetting(PROGRESS_INTERVAL_KEY, previousInterval);
        } catch { /* best effort */ }
        restoreLayout(ctx);
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-panel-layout-settings',
    name: 'Seedling panel layout: the Settings section writes and follows the settings',
    description: 'On the JS runtime, seedling_atlas: the Settings section shows the runtime (auto named, the runtimes Seedling '
        + 'plays), graphics, camera, lights, the solver walk and the progress refresh, and no solver budget or fidelity '
        + 'switch; changing the refresh control writes moduleSettings.flashPanel.seedlingSolveProgressIntervalMs (and the '
        + 'view applies it); writing the camera setting elsewhere moves the camera control.',
    testFunction: seedlingPanelLayoutSettings,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingPanelLayoutNarrow(tc) {
    let ctx = null;
    let previousRuntime = 'auto';
    let rootCss = null;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        ctx = await layoutPanel(tc);
        if (!ctx) return tc.getOverallResult();
        const { panel } = ctx;
        const root = panel.rootElement;
        rootCss = root.style.cssText;
        // a phone: the panel alone, 360 px wide, every section open (the widest the panel gets)
        for (const id of ['solver', 'checkpoints', 'settings', 'tools']) panel.setSectionOpen(id, true);
        root.style.position = 'fixed';
        root.style.left = '0';
        root.style.top = '0';
        root.style.width = '360px';
        root.style.height = '100vh';
        root.style.zIndex = '100000';
        const [w, h] = panel._stageSize ?? [0, 0];
        tc.assertEqual('the game\'s native size is the config\'s stage_size', JSON.stringify(panel.gameConfig?.stage_size ?? [480, 480]),
            JSON.stringify([w, h]));
        const fitted = await tc.pollForCondition(() => Number(panel.stageElement.dataset.scale) < 1,
            'the stage re-fitted to the narrow panel', 3000, 50);
        tc.reportCondition('the game scaled down to the panel\'s width', !!fitted);
        const frame = document.getElementById(panel.flashObjectId).getBoundingClientRect();
        const rr = root.getBoundingClientRect();
        const stage = panel.stageElement.getBoundingClientRect();
        const k = Number(panel.stageElement.dataset.scale);
        tc.log(`360 px: scale ${k}; frame ${Math.round(frame.left)},${Math.round(frame.top)} ${frame.width.toFixed(1)}×${frame.height.toFixed(1)}; `
            + `root ${rr.width}; overflow ${root.scrollWidth - root.clientWidth}`);
        tc.assertEqual('no horizontal overflow at 360 px, every section open', true, root.scrollWidth <= root.clientWidth);
        tc.assertEqual('the game is fully inside the panel (left and right)', true, frame.left >= rr.left - 0.5 && frame.right <= rr.right + 0.5);
        tc.assertEqual('the game keeps its aspect ratio', true, Math.abs(frame.width / frame.height - w / h) < 0.01);
        tc.assertEqual('the game fills the stage\'s width', true, Math.abs(frame.width - stage.width) < 1);
        tc.assertEqual('the stage is exactly as tall as the scaled game (nothing under it is covered)', true, Math.abs(frame.height - stage.height) < 1);
        // the AP loading overlay sits over the scaled game exactly (it is inside the scaled box)
        const overlay = panel._seedlingOverlay();
        overlay.show();
        const or = overlay.element.getBoundingClientRect();
        overlay.remove();
        tc.assertEqual('the loading overlay covers the scaled game exactly', true,
            ['left', 'top', 'width', 'height'].every((p) => Math.abs(or[p] - frame[p]) < 1));
        // back to a wide panel: never scaled UP past the native size
        root.style.width = `${w + 200}px`;
        const wide = await tc.pollForCondition(() => panel.stageElement.dataset.scale === '1', 'the stage re-fitted to a wide panel', 3000, 50);
        tc.reportCondition('a wide panel shows the game at its native size, not larger', !!wide
            && Math.abs(document.getElementById(panel.flashObjectId).getBoundingClientRect().width - w) < 1);
    } finally {
        if (ctx && rootCss !== null) ctx.panel.rootElement.style.cssText = rootCss;
        restoreLayout(ctx);
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-panel-layout-narrow',
    name: 'Seedling panel layout: at 360 px the whole panel fits and the game is fully visible',
    description: 'On the JS runtime, seedling_atlas, the panel alone at 360 px with every section open: no horizontal '
        + 'overflow; the game is scaled down to the panel\'s width, aspect ratio kept, fully inside the panel, the stage '
        + 'exactly as tall as it; the AP loading overlay covers the scaled game exactly; at a wide width the game is '
        + 'its native size (never scaled up).',
    testFunction: seedlingPanelLayoutNarrow,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling solver-walk S3: a KILL LOCK on the live page (scratch persistence, ⚖ Q4) ──

/**
 * The S3 witness (plan §3 S3): level 5, entered from level 4's stairs, out by
 * the teleporter at (48, 112) to level 6 — behind `lock@48,112`, a kill lock
 * that opens when the room's three bobs are dead. J3's page HALTED by name at
 * the first kill ("OPENS 1 kill lock … DECLARES no clear"); since S3 every
 * room boots on scratch persistence and the run writes the clear itself.
 */
const KILL_ROOM = Object.freeze({ level: 5, from: 4, exit: { x: 48, y: 112 }, to: 6, lockTag: 0 });

/** The `pendingCheck` values the page reported, parsed. */
function reportedChecks(win) {
    return (win?.__swfBridge?.stateLog ?? []).filter((r) => r.name === 'pendingCheck' && r.value)
        .map((r) => { const [, level, tag, written] = String(r.value).split('|').map(Number); return { level, tag, written }; });
}

export async function seedlingJsRuntimeSolverOpensKillLock(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win } = up;
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        // ── the room, derived from the map ──
        const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
        const room = map.levels.find((l) => l.level === KILL_ROOM.level);
        const tile = (e) => [Math.floor(e.x / map.tile_size), Math.floor(e.y / map.tile_size)];
        const door = room.entities.find((e) => Number(e.attrs?.to) === KILL_ROOM.from);
        const exit = room.entities.find((e) => e.x === KILL_ROOM.exit.x && e.y === KILL_ROOM.exit.y && Number(e.attrs?.to) === KILL_ROOM.to);
        const lock = room.entities.find((e) => e.type === 'lock' && Number(e.attrs?.tag) === KILL_ROOM.lockTag);
        const spawn = door ? returnSpawnTable(map).get(returnKey(KILL_ROOM.level, ...tile(door))) : null;
        tc.reportCondition(`level ${KILL_ROOM.level} has its door from ${KILL_ROOM.from}, the exit to ${KILL_ROOM.to}, `
            + `its kill lock (tag ${KILL_ROOM.lockTag}) and a return spawn`, !!(door && exit && lock && spawn));
        if (!door || !exit || !lock || !spawn) return tc.getOverallResult();

        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [KILL_ROOM.level, spawn.x, spawn.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === KILL_ROOM.level,
            `the page is in level ${KILL_ROOM.level}`, 10000, 100);
        tc.reportCondition('teleported into the kill-lock room', !!there);
        if (!there) return tc.getOverallResult();
        tc.assertEqual('the page\'s run is on SCRATCH persistence (⚖ Q4)', true, rt.run.scratchPersistence);
        const exitsBefore = reportedExits(win).length;
        const checksBefore = reportedChecks(win).length;
        const checkedBefore = snapshotFacts(tc).checked.size;
        const answer = rt.playback.walkTo({ kind: 'exit', level: KILL_ROOM.level, tiles: [tile(exit)] });
        tc.assertEqual('the page accepted the exit goal (behind the lock)', true, !!answer?.ok);
        rt.playback.play();
        const settled = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
            'the solver-driven walk settled (done / failed / halted)', 90000, 200);
        const s = rt.playback.solverStats;
        tc.log(`walk: ${rt.playback.describe()}; solver ${JSON.stringify({ ...s, lastSolve: s.lastSolve
            ? { ...s.lastSolve, goal: undefined } : null })}`);
        tc.reportCondition('the walk settled', !!settled);
        tc.assertEqual('0 HALT (J3 halted at the kill)', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE (crossed past the kill lock)', 'done', rt.playback.state);
        // Fidelity F1/F1b/F1c (game-exact bodies): the first attempt may decline ONCE — measured on CI 8/8 (the
        // node row `jsRuntimeDeclarations.test.js` pins the dwell's timeout for bob@48,80 exactly); the S2 retry
        // solves and crosses. More than one decline, or a decline that names something else, is a defect.
        tc.assertEqual('the SOLVER drove it: solved once, at most one decline before it', true,
            s.solves === 1 && s.declines <= 1);
        if (s.declines === 1) {
            tc.log(`the one decline: ${s.lastDecline}`);
            tc.reportCondition(`the one decline is the kill-lock dwell or the solve budget: ${s.lastDecline}`,
                /dwell|never became true|exceeded .* s on/.test(String(s.lastDecline ?? '')));
        }
        tc.assertEqual('the plan KILLED (the solver\'s kill verb)', true, (s.lastSolve?.verbs ?? []).includes('kill'));
        tc.assertEqual('every planned key was played on the page clock (no refutation)', `${s.lastSolve?.keys}/0`,
            `${s.played}/${s.refutations}`);
        const exits = reportedExits(win).slice(exitsBefore);
        tc.assertEqual(`the crossing was reported: a pendingExit from level ${KILL_ROOM.level} at (48, 112) to ${KILL_ROOM.to}`,
            JSON.stringify({ fromLevel: KILL_ROOM.level, type: 'teleporter', ...KILL_ROOM.exit, to: KILL_ROOM.to }),
            JSON.stringify(exits[0] ?? null));
        // The clear is reported as the game reports `Lock.turnOff()` (`Lock.as:96`)…
        const checks = reportedChecks(win).slice(checksBefore);
        tc.assertEqual(`the lock's clear was reported once: pendingCheck <seq>|${KILL_ROOM.level}|${KILL_ROOM.lockTag}|0`,
            JSON.stringify([{ level: KILL_ROOM.level, tag: KILL_ROOM.lockTag, written: 0 }]), JSON.stringify(checks));
        // …and the host's check binding makes NO location check of it (a kill lock is no location).
        await new Promise((r) => setTimeout(r, 500));
        tc.assertEqual('no AP location was checked by the walk (no false check)', checkedBefore, snapshotFacts(tc).checked.size);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-opens-kill-lock',
    name: 'Seedling JS runtime: the solver mode KILLS past a kill lock (L5, scratch persistence)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_atlas: the page handle teleports '
        + 'the real page into level 5 and its Playback Bot feet walk to the teleporter at (48, 112) behind the kill '
        + 'lock. The page boots on scratch persistence (⚖ Q4), so the solver\'s kill solves, the run writes the '
        + 'lock\'s clear itself, and the crossing to level 6 is reported — the clear reported once as pendingCheck '
        + '<seq>|5|0|0 (as the game\'s Lock.turnOff reports it), no AP location checked, 0 HALT.',
    testFunction: seedlingJsRuntimeSolverOpensKillLock,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling solver-walk S5: an ARRIVAL ON THE DOOR (step off and back on) ──

/**
 * The S5 witness (plan §3 S5, §1.3 L3 r8c6): level 11's only door lands the
 * player at (96, 128) in level 3 — INSIDE L3's door back to 11, so it is
 * latched and fires only on an entry. The pocket is closed until
 * `breakablerock@96,112` is broken, so the row walks the vanilla round trip:
 * from level 4's arrival (112, 48), with the sword granted through the AP item
 * path ("Progressive Sword", removed again at the end), the solver breaks the rock
 * and takes the door to 11, the bot takes 11's door back (landing latched),
 * then steps off onto the rock's cell and back on — the crossing to 11.
 * ⛓ STEP-OFF RETIRE — the step-off is the SOLVER's (one `step-off, walk` plan
 * from the arrival, fidelity STEP-OFF); the walker never steps off here.
 */
const DOOR_ROOM = Object.freeze({ level: 3, enter: { x: 112, y: 48 }, door: { x: 96, y: 128 }, to: 11 });

export async function seedlingJsRuntimeSolverStepsOffTheDoor(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    let granted = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win } = up;
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        // ── the doors, derived from the map ──
        const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
        const tile = (e) => [Math.floor(e.x / map.tile_size), Math.floor(e.y / map.tile_size)];
        const door = map.levels.find((l) => l.level === DOOR_ROOM.level).entities
            .find((e) => e.x === DOOR_ROOM.door.x && e.y === DOOR_ROOM.door.y && Number(e.attrs?.to) === DOOR_ROOM.to);
        const back = map.levels.find((l) => l.level === DOOR_ROOM.to).entities
            .find((e) => e.type === 'teleporter' && Number(e.attrs?.to) === DOOR_ROOM.level);
        tc.reportCondition(`level ${DOOR_ROOM.to}'s door back lands ON level ${DOOR_ROOM.level}'s door to it`,
            !!(door && back && Number(back.attrs.playerx) === door.x && Number(back.attrs.playery) === door.y));
        if (!door || !back) return tc.getOverallResult();

        const walk = async (goal, what) => {
            const answer = rt.playback.walkTo(goal);
            tc.assertEqual(`the page accepted the goal: ${what}`, true, !!answer?.ok);
            rt.playback.play();
            const settled = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
                `${what}: the walk settled`, 60000, 100);
            tc.log(`${what}: ${rt.playback.describe()}; stepOffs ${rt.playback.stats.stepOffs}`);
            return !!settled && rt.playback.state === 'done';
        };

        // The sword through the normal item path: the host owns the page's item flags.
        await tc.stateManager.addItemToInventory('Progressive Sword', 1);
        granted = true;
        await tc.stateManager.pingWorker('after-item-grant', 5000);
        const armed = await tc.pollForCondition(() => rt.flags?.hasSword === true,
            'the host delivered the sword to the page (Main.hasSword)', 10000, 100);
        tc.reportCondition('the page holds the sword', !!armed);
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [DOOR_ROOM.level, DOOR_ROOM.enter.x, DOOR_ROOM.enter.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === DOOR_ROOM.level && rt.flags?.hasSword === true,
            `the page is in level ${DOOR_ROOM.level} with the sword`, 10000, 100);
        tc.reportCondition('teleported into level 3 with the sword', !!there);
        if (!there) return tc.getOverallResult();
        const doorGoal = { kind: 'exit', level: DOOR_ROOM.level, tiles: [tile(door)] };
        if (!await walk(doorGoal, 'break the rock, take the door to 11')) return tc.getOverallResult();
        tc.assertEqual('the solver broke the rock on the way', true,
            (rt.playback.solverStats.lastSolve?.verbs ?? []).includes('break'));
        if (!await walk({ kind: 'exit', level: DOOR_ROOM.to, tiles: [tile(back)] }, 'take 11\'s door back')) {
            return tc.getOverallResult();
        }
        tc.assertEqual(`the arrival stands ON the door: level ${DOOR_ROOM.level}, latched`, `${DOOR_ROOM.level}/1`,
            `${rt.run?.level}/${rt.run?.state?.latched?.size ?? 0}`);

        const exitsBefore = reportedExits(win).length;
        const before = rt.playback.solverStats;   // cumulative over the page's goals: the rows read deltas
        const crossed = await walk(doorGoal, 'step off the door and back on');
        const s = rt.playback.solverStats;
        tc.log(`solver ${JSON.stringify({ ...s, lastSolve: s.lastSolve ? { ...s.lastSolve, goal: undefined } : null })}`);
        tc.reportCondition('the walk from the arrival is DONE', crossed);
        // ⛓ STEP-OFF RETIRE — the solver steps off the latched door itself (fidelity STEP-OFF): no walker hand-off.
        tc.assertEqual('the WALKER never stepped off (the latched phase is the solver\'s now)', 0, rt.playback.stats.stepOffs);
        tc.assertEqual('the SOLVER stepped off and walked it back: one more solve, no decline', '1/0',
            `${s.solves - before.solves}/${s.declines - before.declines}`);
        tc.assertEqual('…a STEP-OFF then a WALK, every planned key played, no refutation', `step-off,walk/${s.lastSolve?.keys}/0`,
            `${(s.lastSolve?.verbs ?? []).join(',')}/${s.played - before.played}/${s.refutations - before.refutations}`);
        const exits = reportedExits(win).slice(exitsBefore);
        tc.assertEqual(`the crossing was reported: a pendingExit from level ${DOOR_ROOM.level} at the door to ${DOOR_ROOM.to}`,
            JSON.stringify({ fromLevel: DOOR_ROOM.level, type: 'teleporter', ...DOOR_ROOM.door, to: DOOR_ROOM.to }),
            JSON.stringify(exits[0] ?? null));
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        // The row's own grant comes back out (in-app rows clean up their state).
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-steps-off-the-door',
    name: 'Seedling JS runtime: an arrival ON the door steps off and back on (L3 ↔ L11)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_atlas: with the sword the solver '
        + 'breaks L3\'s rock and takes the door to 11; 11\'s only door lands the player back INSIDE that door '
        + '(latched — it fires only on an entry). The SOLVER steps off onto the rock\'s cell and walks back on (one plan), '
        + 'and the crossing to 11 is reported — 0 HALT, no decline, no error: status.',
    testFunction: seedlingJsRuntimeSolverStepsOffTheDoor,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling solver-walk S2: the solve runs in a WORKER, under a wall-clock budget ──

/**
 * The S2 witness room: level 12 entered through its teleporter at (304, 0),
 * out by the teleporter at (168, 368) to level 36 — a walk the J2 walker
 * cannot do and the solver can (§1.3), and the slowest measured solve: 5.2 s
 * from the door, ~2 s after 120 walker ticks (§1.6).
 */
const SLOW_ROOM = Object.freeze({ level: 12, door: { x: 304, y: 0 }, exit: { x: 168, y: 368 }, to: 36 });

/**
 * Runtime js + the solver mode ON on seedling_atlas, the real page teleported
 * into `SLOW_ROOM` at its door's return spawn. Returns `{rt, win, exitTile}`
 * or null (a reported failure). The caller restores the settings.
 */
async function slowRoomOnPage(tc) {
    await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
    if (!ready) return null;
    const up = await atlasPanelOnJs(tc, staleAdapter);
    if (!up) return null;
    const { rt, win } = up;
    const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
        'the setting reached the JS page (playback.solverWalk)', 5000, 100);
    tc.reportCondition('the page is in solver mode', !!pushed);
    tc.assertEqual('the page solves in a WORKER (its solve service)', 'worker', rt.playback.solveService?.kind ?? null);
    const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
    const room = map.levels.find((l) => l.level === SLOW_ROOM.level);
    const tile = (p) => [Math.floor(p.x / map.tile_size), Math.floor(p.y / map.tile_size)];
    const at = (p) => room.entities.find((e) => e.x === p.x && e.y === p.y);
    const spawn = returnSpawnTable(map).get(returnKey(SLOW_ROOM.level, ...tile(SLOW_ROOM.door)));
    tc.reportCondition(`level ${SLOW_ROOM.level} has its door, its exit and a return spawn`,
        !!(at(SLOW_ROOM.door) && at(SLOW_ROOM.exit) && spawn));
    if (!at(SLOW_ROOM.door) || !at(SLOW_ROOM.exit) || !spawn) return null;
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [SLOW_ROOM.level, spawn.x, spawn.y] }]);
    const there = await tc.pollForCondition(() => rt.run?.level === SLOW_ROOM.level,
        `the page is in level ${SLOW_ROOM.level}`, 10000, 100);
    tc.reportCondition('teleported into the slow room', !!there);
    return there ? { rt, win, exitTile: tile(SLOW_ROOM.exit) } : null;
}

/**
 * ⛓ IN-APP TIMING CONTROLS — the rows below need a solve IN FLIGHT past a bound (the 300 ms backstop; ≥ 500 ms of a
 * held room). A real solve's length is not a control: wave 12's SOLVECOST made L12 5.8–12.7× faster and both rows
 * went red. So the ROW owns the hold, through the seam the page already has — its service builds each worker with
 * `new win.Worker(…)` when it needs one (`jsRuntimePage.js`): while installed, the page's next worker is a REAL solve
 * worker wrapped here. `started` passes straight through (the backstop counts from it); then —
 *   `{ answer: false }`        nothing more reaches the page (no pass, no progress, no result): it never answers;
 *   `{ answer: true, holdMs }` the real result is delivered no sooner than `holdMs` after `started` (passes and
 *                              progress pass through; a terminated worker's held result is dropped).
 * The solve itself is untouched (the worker runs the request it was sent), and nothing in production changes.
 * `restore()` puts the page's Worker back and drops a wrapped worker that is still live (`dispose`), so the next
 * solve on this page builds a real one.
 */
function holdSolveWorker(win, svc, { answer, holdMs = 0 }) {
    const RealWorker = win.Worker;
    const record = { wrapped: 0, started: 0, swallowed: 0, held: 0, delivered: 0, solveMs: null, disposedFirst: false };
    // A worker built before the hold would bypass it: drop it, so the next solve builds a wrapped one.
    if (svc.stats.live) { svc.dispose(); record.disposedFirst = true; }
    class HeldWorker {
        constructor(url, opts) {
            const real = new RealWorker(url, opts);
            record.wrapped += 1;
            let startedAt = null;
            let dead = false;
            this.onmessage = null;
            this.onerror = null;
            const pass = (event) => { if (!dead) this.onmessage?.(event); };
            real.onmessage = (event) => {
                const type = event.data?.type;
                if (type === 'started') { startedAt = win.performance.now(); record.started += 1; pass(event); return; }
                if (!answer) { record.swallowed += 1; return; }
                if (type !== 'result') { pass(event); return; }
                record.solveMs = Math.round(win.performance.now() - startedAt);
                const wait = holdMs - (win.performance.now() - startedAt);
                if (wait <= 0) { record.delivered += 1; pass(event); return; }
                record.held += 1;
                win.setTimeout(() => { if (!dead) { record.delivered += 1; pass(event); } }, wait);
            };
            real.onerror = (event) => { if (!dead) this.onerror?.(event); };
            this.postMessage = (msg) => real.postMessage(msg);
            this.terminate = () => { dead = true; real.terminate(); };
        }
    }
    win.Worker = HeldWorker;
    return {
        record,
        restore() {
            if (win.Worker === HeldWorker) win.Worker = RealWorker;
            if (svc.stats.live) svc.dispose();
        },
    };
}

export async function seedlingJsRuntimeSolverBudgetFallsBack(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    let hold = null;
    try {
        const up = await slowRoomOnPage(tc);
        if (!up) return tc.getOverallResult();
        ({ rt } = up);
        // ⛓ DETERMINISTIC BUDGET — the solve's budget is WORK (the same answer on every machine), so the only
        // wall-clock cut left is the BACKSTOP, shortened here (the test knob; the page also reads
        // ?solverBackstopMs=). Past it the goal FAILS by name: nothing is played, nothing is walked instead (a slow
        // machine never changes the outcome into a different one).
        // ⛓ IN-APP TIMING CONTROLS — the solve is kept in flight past the backstop by the ROW (its worker starts and
        // never answers, `holdSolveWorker`), not by the solve being slow: the door solve took ~5 s, and since wave
        // 12's SOLVECOST it finishes inside 300 ms, so this row went red.
        hold = holdSolveWorker(up.win, rt.playback.solveService, { answer: false });
        const backstop = rt.playback.solverBackstopMs;
        rt.playback.setSolverBackstopMs(300);
        const solves0 = rt.playback.solveService.stats.terminated;
        const run0 = rt.run;
        const at0 = { level: run0.level, x: run0.state.x, y: run0.state.y, transitions: run0.transitions.length };
        // ⚠ NOT the run's total tick count: once the goal has FAILED the walker hands back no keys, so the page's
        // clock steps the room IDLE (as it does with no goal at all) — from the very tick that failed (measured on
        // CI: 3 → 4, every run). The hold is sampled WHILE the solve is in flight instead.
        const held = { first: null, last: null, samples: 0 };
        rt.playback.walkTo({ kind: 'exit', level: SLOW_ROOM.level, tiles: [up.exitTile] });
        rt.playback.play();
        const failed = await tc.pollForCondition(() => {
            if (rt.playback.solving) {
                const t = rt.run.ticksCompleted;
                held.first ??= t;
                held.last = t;
                held.samples += 1;
            }
            return rt.playback.state === 'failed';
        }, 'the solve was cut off at the backstop and the goal FAILED', 15000, 50);
        const s = rt.playback.solverStats;
        tc.log(`failed after ${s.lastWaitMs} ms: ${rt.playback.reason}; status: ${rt.playback.describe()}`);
        tc.reportCondition('failed within the backstop\'s reach', !!failed);
        tc.assertEqual('the failure NAMES the backstop', true,
            /^the solve exceeded the backstop on this machine \(0\.3 s\) on reach-exit in level 12 \(terminated; the solve's own budget is \d+ work units\)/
                .test(rt.playback.reason ?? ''));
        tc.assertEqual('one backstop, no solve, no decline, nothing played', '1/0/0/0', `${s.backstops}/${s.solves}/${s.declines}/${s.played}`);
        tc.assertEqual('the worker was TERMINATED', solves0 + 1, rt.playback.solveService.stats.terminated);
        tc.assertEqual('cut off at the backstop, not before it', true, s.lastWaitMs >= 300 && s.lastWaitMs < 3000);
        tc.log(`held ${held.samples} sample(s) at run tick ${held.first}..${held.last}; walker ${JSON.stringify(rt.playback.stats)}; `
            + `row's worker ${JSON.stringify(hold.record)}`);
        tc.assertEqual('the solve ran in the row\'s held worker (one real worker wrapped, it STARTED, it never answered)',
            '1/1/0', `${hold.record.wrapped}/${hold.record.started}/${hold.record.delivered}`);
        tc.assertEqual('the room was HELD while the solve was in flight (sampled; the run never stepped under it)', true,
            held.samples > 0 && held.first === held.last);
        const { driven, plans } = rt.playback.stats;
        tc.assertEqual('the page did not walk the goal instead (the walker drove 0 ticks, planned 0 routes)', '0/0',
            `${driven}/${plans}`);
        const run1 = rt.run;
        tc.assertEqual('the player never moved and never left the room (the same run, spot and level; no crossing)',
            JSON.stringify(at0),
            JSON.stringify({ level: run1.level, x: run1.state.x, y: run1.state.y, transitions: run1.transitions.length }));
        tc.assertEqual('the same run (no re-boot under the failure)', true, run1 === run0);
        tc.assertEqual('the room is no longer held', false, rt.playback.solving);
        rt.playback.setSolverBackstopMs(backstop);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
    } finally {
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { hold?.restore(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-budget-falls-back',
    // ⛓ DETERMINISTIC BUDGET — the id is kept (a rename would re-enrol the row); its subject is now the BACKSTOP.
    name: 'Seedling JS runtime: a solve past the wall-clock backstop is terminated and the goal FAILS by name (never walked, never played)',
    description: 'With flashPanel.runtime = js and flashPanel.seedlingSolverWalk ON, on seedling_atlas: the page is '
        + 'teleported to level 12\'s door and its wall-clock backstop shortened to 300 ms (playback.setSolverBackstopMs, the '
        + 'test knob; the solve\'s own budget is work units, the same on every machine). The ROW keeps the solve in flight: '
        + 'the page\'s next worker is a real one wrapped so it starts and never answers (never the solve\'s speed). '
        + 'The worker is terminated at the backstop and the goal FAILS with "the solve exceeded the backstop on this machine '
        + '(0.3 s) …"; nothing of the solve is played and the walker does not take the goal instead.',
    testFunction: seedlingJsRuntimeSolverBudgetFallsBack,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ SOLVER LIMIT OFF (⚖ the user 2026-11-10): Stop, and the solver's limits off, IN the Flash panel ──────────────
//
// "It was specifically in the panel that I wanted the option to disable the timeout. And I agree that if we do that,
// then we should add a manual stop button." · "Which limit should off turn off?" → "Both" · "I don't currently see the
// solver limit control in the flash panel. I want to add it there." The Solver section's first row: Stop (enabled only
// while a solve is in flight), "No work limit", the backstop's seconds and "Backstop off".

const SOLVER_LIMIT_KEYS = Object.freeze({
    noWorkLimit: 'moduleSettings.flashPanel.seedlingSolverNoWorkLimit',
    backstopSeconds: 'moduleSettings.flashPanel.seedlingSolverBackstopSeconds',
    backstopOff: 'moduleSettings.flashPanel.seedlingSolverBackstopOff',
});
const STOPPED_BY_PLAYER = /^the solve was stopped by the player on reach-exit in level 12 \(terminated; /;

/** Read the three limit settings (to put them back after the row). */
async function readSolverLimits() {
    const out = {};
    for (const [k, key] of Object.entries(SOLVER_LIMIT_KEYS)) {
        try { out[k] = await settingsManager.getSetting(key); } catch { out[k] = undefined; }
    }
    return out;
}
async function writeSolverLimits(values) {
    for (const [k, key] of Object.entries(SOLVER_LIMIT_KEYS)) {
        if (values[k] === undefined) continue;
        try { await settingsManager.updateSetting(key, values[k], { persist: false }); } catch { /* best effort */ }
    }
}
const SOLVER_LIMIT_DEFAULTS = Object.freeze({ noWorkLimit: false, backstopSeconds: 300, backstopOff: false });

/** The panel's Solver-row controls (`seedlingSolverLimitControls.js`). */
const solverRow = (panel) => ({
    stop: panel.rootElement.querySelector('.flash-panel-solver-stop'),
    noLimit: panel.rootElement.querySelector('.flash-panel-solver-no-limit'),
    off: panel.rootElement.querySelector('.flash-panel-solver-backstop-off'),
    seconds: panel.rootElement.querySelector('.flash-panel-solver-backstop-seconds'),
});

/** The slow room's door return spawn (the arrival `slowRoomOnPage` uses). */
async function slowRoomSpawn() {
    const map = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
    const tile = (p) => [Math.floor(p.x / map.tile_size), Math.floor(p.y / map.tile_size)];
    return returnSpawnTable(map).get(returnKey(SLOW_ROOM.level, ...tile(SLOW_ROOM.door)));
}

/**
 * Re-arrive at the slow room's door and walk its exit — the arrival, ONE run tick and the goal in ONE synchronous
 * turn (the page's clock runs its slots on other event-loop turns), so every walk asks its solve from the SAME state
 * (the same staging, the same prefix): two solves of it differ only by what the row changed. Then wait for the walk
 * to settle (done / failed).
 */
async function walkSlowRoomFresh(tc, rt, spawn, exitTile, label) {
    try { rt.playback.reset(); } catch { /* best effort */ }
    const run0 = rt.run;
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [SLOW_ROOM.level, spawn.x, spawn.y] }]);
    rt.tick();
    tc.assertEqual(`${label}: a fresh run in level ${SLOW_ROOM.level}`, true, rt.run !== run0 && rt.run?.level === SLOW_ROOM.level);
    rt.playback.walkTo({ kind: 'exit', level: SLOW_ROOM.level, tiles: [exitTile] });
    rt.playback.play();
    return tc.pollForCondition(() => rt.playback.state === 'done' || rt.playback.state === 'failed', label, 60000, 100);
}

export async function seedlingJsRuntimeSolverStopButton(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    const previousLimits = await readSolverLimits();
    let rt = null;
    let hold = null;
    try {
        // ⛔ The row's own initial state: both limits at their defaults (640 work, 300 s backstop).
        await writeSolverLimits(SOLVER_LIMIT_DEFAULTS);
        const up = await slowRoomOnPage(tc);
        if (!up) return tc.getOverallResult();
        ({ rt } = up);
        const panel = getActivePanelInstance();
        const row = solverRow(panel);
        tc.reportCondition('the Solver section has the Stop button and the limit controls', !!(row.stop && row.noLimit && row.off && row.seconds));
        if (!row.stop) return tc.getOverallResult();
        tc.assertEqual('Stop is disabled while nothing is solving', true, row.stop.disabled);
        // ⛓ IN-APP TIMING CONTROLS — the ROW keeps the solve in flight (a real worker that starts and never answers).
        hold = holdSolveWorker(up.win, rt.playback.solveService, { answer: false });
        const workers0 = rt.playback.solveService.stats.workers;
        rt.playback.walkTo({ kind: 'exit', level: SLOW_ROOM.level, tiles: [up.exitTile] });
        rt.playback.play();
        const enabled = await tc.pollForCondition(() => rt.playback.solving && !row.stop.disabled,
            'a solve is in flight and the panel\'s Stop is ENABLED', 15000, 50);
        tc.reportCondition('Stop is enabled while the solve runs', !!enabled);
        if (!enabled) return tc.getOverallResult();
        // ⛓ `solving` is true from the moment the worker is ASKED; on a busy machine its first message comes later. The row
        //   presses Stop on a worker that runs.
        const started = await tc.pollForCondition(() => hold.record.started > 0, 'the solve\'s worker has started', 30000, 50);
        tc.reportCondition('the solve\'s worker has started before Stop is pressed', !!started);
        if (!started) return tc.getOverallResult();
        const heldAt = rt.run.ticksCompleted;
        row.stop.click();
        const failed = await tc.pollForCondition(() => rt.playback.state === 'failed', 'Stop failed the goal', 5000, 50);
        tc.log(`after Stop: ${rt.playback.reason}; service ${JSON.stringify(rt.playback.solveService.stats)}`);
        tc.reportCondition('the goal FAILED after Stop', !!failed);
        tc.assertEqual('the failure NAMES the stop', true, STOPPED_BY_PLAYER.test(rt.playback.reason ?? ''));
        tc.assertEqual('the worker was TERMINATED by Stop (the service\'s stop count)', 1, rt.playback.solveService.stats.stopped);
        const s = rt.playback.solverStats;
        tc.assertEqual('one stop; no solve, decline, backstop or play', '1/0/0/0/0', `${s.stops}/${s.solves}/${s.declines}/${s.backstops}/${s.played}`);
        tc.assertEqual('the room is no longer held ("solving…" is over)', false, rt.playback.solving);
        const stepped = await tc.pollForCondition(() => rt.run.ticksCompleted > heldAt + 5,
            'the game steps again after Stop (not left frozen)', 5000, 50);
        tc.reportCondition('the game is not left frozen at "solving…"', !!stepped);
        const greyed = await tc.pollForCondition(() => row.stop.disabled, 'Stop greys out again', 2000, 50);
        tc.reportCondition('Stop is disabled again once nothing is solving', !!greyed);
        // the next solve: a FRESH worker, and it succeeds
        hold.restore();
        hold = null;
        const settled = await walkSlowRoomFresh(tc, rt, await slowRoomSpawn(), up.exitTile, 'the next solve settled');
        const s2 = rt.playback.solverStats;
        tc.log(`next solve: ${rt.playback.state} ${rt.playback.reason ?? ''}; lastSolve ${JSON.stringify(s2.lastSolve)}`);
        tc.reportCondition('the next walk settled', !!settled);
        tc.assertEqual('the next solve SOLVED and the walk is done', 'done/1', `${rt.playback.state}/${s2.solves}`);
        tc.assertEqual('it ran in a FRESH worker (one more than before the stop)', true,
            rt.playback.solveService.stats.workers > workers0);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
    } finally {
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { hold?.restore(); } catch { /* best effort */ }
        await writeSolverLimits(previousLimits);
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-stop-button',
    name: 'Seedling JS runtime: the Flash panel\'s Stop terminates the solve in flight, the goal FAILS by name, and the next solve works',
    description: 'With flashPanel.runtime = js and the solver mode ON on seedling_atlas, both solver limits at their defaults: '
        + 'the page is teleported to level 12\'s door and the ROW keeps the solve in flight (the page\'s next worker starts '
        + 'and never answers). The Solver section\'s Stop is disabled, then enabled while the solve runs; pressing it '
        + 'terminates the worker and the goal FAILS with "the solve was stopped by the player …"; the room is released '
        + '(the game steps again) and Stop greys out. The next walk of the same exit solves in a fresh worker and is done.',
    testFunction: seedlingJsRuntimeSolverStopButton,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ SHOW THE HOLD (slice `seedling-js-show-the-hold`, ⚖ the maintainer 2026-12-04 "Show the hold"): while a room is held for
// a solve, the Playback Bot's status reads `solving… m:ss · limit m:ss · budget N work units`, the elapsed time ticking
// once a second on the page's clock, with a Stop beside it that is the panel's Stop (`controller.stopSolve`).

/** The bot status's held readout: `[elapsed seconds, the limit's words]`, or null. */
const HELD_READOUT = /solving… (\d+):(\d\d) · (limit \d+:\d\d|no limit) · budget \d+ work units$/;
const heldReadout = (text) => {
    const m = HELD_READOUT.exec(text ?? '');
    return m ? { seconds: Number(m[1]) * 60 + Number(m[2]), limit: m[3] } : null;
};

export async function seedlingJsRuntimeHeldSolveReadout(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    const previousLimits = await readSolverLimits();
    let rt = null;
    let hold = null;
    let bot = null;
    try {
        // ⛔ The row's own initial state: both limits at their defaults (640 work, 300 s backstop), the solver mode ON.
        await writeSolverLimits(SOLVER_LIMIT_DEFAULTS);
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        ({ bot } = ready);
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        ({ rt } = up);
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);
        const start = await tc.pollForCondition(() => bot.getCurrentRegion?.() === 'overworld_start__r8c0' && rt.run?.level === 0,
            'the bot and the page are in the start region (overworld_start__r8c0, level 0)', 15000, 200);
        tc.reportCondition('the bot starts in overworld_start__r8c0 on level 0', !!start);
        if (!start) return tc.getOverallResult();
        const stopEl = bot.getElement()?.querySelector?.('.playback-bot-solve-stop') ?? null;
        const statusEl = bot.getElement()?.querySelector?.('.playback-bot-status') ?? null;
        tc.reportCondition('the bot\'s status has its Stop button, hidden while nothing is held', !!stopEl && stopEl.hidden === true);
        if (!stopEl || !statusEl) return tc.getOverallResult();

        // ⛓ IN-APP TIMING CONTROLS — the ROW keeps the solve in flight (a real worker that starts and never answers).
        hold = holdSolveWorker(up.win, rt.playback.solveService, { answer: false });
        const logBefore = bot.getLog().length;
        bot.walkToLocation(CHEST_LOCATION);
        const held = await tc.pollForCondition(() => rt.playback.solving && !!heldReadout(statusEl.textContent) && !stopEl.hidden,
            'the room is held: the bot\'s status reads the held readout and shows Stop', 20000, 50);
        tc.log(`held: "${statusEl.textContent}"; walk: ${rt.playback.describe()}; hold ${JSON.stringify(bot.getWalkHold?.())}`);
        tc.reportCondition('the bot shows the held readout and Stop while the solve runs', !!held);
        if (!held) return tc.getOverallResult();
        const first = heldReadout(statusEl.textContent);
        tc.assertEqual('the limit is the setting\'s (the default backstop, 300 s)', 'limit 5:00', first.limit);
        // the elapsed readout ADVANCES with the page's clock, nothing else moving: two whole seconds on
        const advanced = await tc.pollForCondition(() => (heldReadout(statusEl.textContent)?.seconds ?? -1) >= first.seconds + 2,
            'the elapsed readout advanced by 2 s while the room stayed held', 8000, 100);
        const later = heldReadout(statusEl.textContent);
        tc.log(`elapsed ${first.seconds} s → ${later?.seconds} s: "${statusEl.textContent}"`);
        tc.reportCondition('the elapsed readout advances while the room is held', !!advanced && rt.playback.solving);
        // the hold's ticks are not logged: one log line carries the held readout (its first note)
        const heldLines = bot.getLog().slice(logBefore).filter((l) => typeof l === 'string' && l.includes('solving…'));
        tc.assertEqual('the bot logged the hold ONCE (its ticks are not logged)', 1, heldLines.length);

        // ── Stop: the bot's button, the existing stop (the controller's `stopSolve`) ──
        stopEl.click();
        const failed = await tc.pollForCondition(() => rt.playback.state === 'failed', 'the bot\'s Stop failed the goal', 5000, 50);
        tc.log(`after Stop: ${rt.playback.reason}; bot "${bot.getStatus()}"; service ${JSON.stringify(rt.playback.solveService.stats)}`);
        tc.reportCondition('the goal FAILED after the bot\'s Stop', !!failed);
        tc.assertEqual('the failure NAMES the stop', true, /^the solve was stopped by the player /.test(rt.playback.reason ?? ''));
        tc.assertEqual('the worker was TERMINATED (the service\'s stop count)', 1, rt.playback.solveService.stats.stopped);
        tc.assertEqual('one stop; no solve, decline, backstop or play', '1/0/0/0/0',
            (({ stops, solves, declines, backstops, played }) => `${stops}/${solves}/${declines}/${backstops}/${played}`)(rt.playback.solverStats));
        tc.assertEqual('the room is no longer held', false, rt.playback.solving);
        const gone = await tc.pollForCondition(() => stopEl.hidden, 'the bot\'s Stop is hidden once the walk failed', 5000, 50);
        tc.reportCondition('the bot\'s Stop goes when the hold ends', !!gone);
        tc.assertEqual('the bot names the stopped walk in an error status', true,
            /^error: .*the solve was stopped by the player/.test(bot.getStatus() ?? ''));
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
    } finally {
        try { bot?.stop?.(); } catch { /* best effort */ }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { hold?.restore(); } catch { /* best effort */ }
        await writeSolverLimits(previousLimits);
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-held-solve-readout',
    name: 'Seedling JS runtime: while a room is held for a solve, the Playback Bot shows the elapsed time, the limit and a Stop that ends it',
    description: 'With flashPanel.runtime = js and the solver mode ON on seedling_atlas, both solver limits at their defaults: '
        + 'the ROW keeps the solve in flight (the page\'s next worker starts and never answers) and the Playback Bot walks '
        + `"${CHEST_LOCATION}". While the room is held the bot's status reads "solving… m:ss · limit 5:00 · budget N work `
        + 'units" with a Stop beside it; the elapsed time advances (2 s) on the page\'s clock and the hold is logged once. '
        + 'The bot\'s Stop is the panel\'s (the controller\'s stopSolve): the worker is terminated, the goal FAILS with '
        + '"the solve was stopped by the player …", the room is released and Stop goes.',
    testFunction: seedlingJsRuntimeHeldSolveReadout,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingJsRuntimeSolverLimitsOff(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    const previousLimits = await readSolverLimits();
    let rt = null;
    try {
        // ⛔ The row's own initial state: both limits at their defaults.
        await writeSolverLimits(SOLVER_LIMIT_DEFAULTS);
        const up = await slowRoomOnPage(tc);
        if (!up) return tc.getOverallResult();
        ({ rt } = up);
        const panel = getActivePanelInstance();
        const row = solverRow(panel);
        tc.reportCondition('the Solver section has the limit controls', !!(row.noLimit && row.off && row.seconds));
        if (!row.noLimit) return tc.getOverallResult();
        tc.assertEqual('at the defaults the page solves with 640 work units and a 300 s backstop', '640/300000/false/false/300',
            `${rt.playback.solverBudgetWork}/${rt.playback.solverBackstopMs}/${row.noLimit.checked}/${row.off.checked}/${row.seconds.value}`);
        // (b) the defaults' plan — a solve that ends by itself (W0) and trips nothing
        const spawn = await slowRoomSpawn();
        const a = await walkSlowRoomFresh(tc, rt, spawn, up.exitTile, 'the defaults\' solve settled');
        const plan = (st) => JSON.stringify({ keys: st.lastSolve?.keys ?? null, verbs: st.lastSolve?.verbs ?? null,
            pass: st.lastSolve?.pass ?? null, prefix: st.lastSolve?.prefix ?? null, end: st.lastSolve?.end ?? null });
        const sA = rt.playback.solverStats;
        const planA = plan(sA);
        tc.log(`defaults: ${rt.playback.state}; plan ${planA}; passes ${JSON.stringify(sA.lastSolve?.passes ?? null)}`);
        tc.reportCondition('the defaults\' walk settled', !!a);
        tc.assertEqual('the defaults SOLVED the slow room (js-runtime-L12-reach-exit)', 'done/1', `${rt.playback.state}/${sA.solves}`);
        tc.assertEqual('no pass row of the defaults\' solve carries a deadline (nothing was cut: W0\'s pick)', false,
            (sA.lastSolve?.passes ?? []).some((r) => r.deadline));
        // ⛓ 3a — the panel's controls write the SAME settings, and the page reads them for the next solve
        panel.setSectionOpen('solver', true);
        row.noLimit.click();
        row.off.click();
        const wrote = await tc.pollForCondition(async () => (await settingsManager.getSetting(SOLVER_LIMIT_KEYS.noWorkLimit)) === true
            && (await settingsManager.getSetting(SOLVER_LIMIT_KEYS.backstopOff)) === true,
        'the checkboxes wrote flashPanel.seedlingSolverNoWorkLimit and seedlingSolverBackstopOff', 5000, 100);
        tc.reportCondition('the Flash panel\'s checkboxes wrote the settings the Settings panel shows', !!wrote);
        const read = await tc.pollForCondition(() => rt.playback.solverBudgetWork === 0 && rt.playback.solverBackstopMs === 0,
            'the JS page reads no work limit (0) and backstop off (0)', 5000, 100);
        tc.reportCondition('the page took both limits off', !!read);
        tc.assertEqual('the seconds field is disabled while the backstop is off; the row says so', true,
            row.seconds.disabled && /no work limit, no backstop/.test(panel.rootElement.querySelector('.flash-panel-solver-limit-status')?.textContent ?? ''));
        // (b) both off: the same plan, from the same state
        const b = await walkSlowRoomFresh(tc, rt, spawn, up.exitTile, 'the both-off solve settled');
        const sB = rt.playback.solverStats;
        const planB = plan(sB);
        tc.log(`both off: ${rt.playback.state}; plan ${planB}; passes ${JSON.stringify(sB.lastSolve?.passes ?? null)}`);
        tc.reportCondition('the both-off walk settled by itself', !!b);
        tc.assertEqual('both off SOLVED it (no work limit: the stats name budget 0)', 'done/2/0', `${rt.playback.state}/${sB.solves}/${sB.budgetWork}`);
        tc.assertEqual('both off finds the SAME plan as the defaults (keys, verbs, pass, prefix, end)', planA, planB);
        tc.assertEqual('both off: no stop, no backstop', '0/0', `${sB.stops}/${sB.backstops}`);
        // un-ticked again: the page is back on its own limits
        row.noLimit.click();
        row.off.click();
        const back = await tc.pollForCondition(() => rt.playback.solverBudgetWork === 640 && rt.playback.solverBackstopMs === 300000,
            'un-ticked: the page is back on 640 / 300 s', 5000, 100);
        tc.reportCondition('un-ticking puts the page back on its own limits', !!back);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
    } finally {
        try { rt?.playback.reset(); } catch { /* best effort */ }
        await writeSolverLimits(previousLimits);
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-limits-off',
    name: 'Seedling JS runtime: the Flash panel turns the solver\'s limits off (no work limit, no backstop) and a solve that ends by itself finds the same plan',
    description: 'With flashPanel.runtime = js and the solver mode ON on seedling_atlas, both limits at their defaults: level '
        + '12\'s door → its exit is solved (js-runtime-L12-reach-exit; no pass row carries a deadline). Then the Solver '
        + 'section\'s "No work limit" and "Backstop off" checkboxes are clicked: they write flashPanel.seedlingSolverNoWorkLimit '
        + 'and seedlingSolverBackstopOff, and the page reads budget 0 and backstop 0. The same walk then solves with BOTH limits '
        + 'off and finds the same plan (keys, verbs, pass, prefix, end). Un-ticked, the page is back on 640 / 300 s.',
    testFunction: atTestSpeed(seedlingJsRuntimeSolverLimitsOff),
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingJsRuntimeSolverKeepsTheFrameClock(tc) {
    let previousRuntime = 'auto';
    let previousSolver = false;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    let hold = null;
    try {
        const up = await slowRoomOnPage(tc);
        if (!up) return tc.getOverallResult();
        ({ rt } = up);
        const { win } = up;
        const goal = { kind: 'exit', level: SLOW_ROOM.level, tiles: [up.exitTile] };
        // 120 walker ticks in (§1.6: a ~2 s solve from there — inside the 5 s budget, long enough to see a freeze).
        rt.playback.setSolverWalk(false);
        rt.playback.walkTo(goal);
        rt.playback.play();
        const t0 = rt.run.ticksCompleted;
        await tc.pollForCondition(() => rt.run.ticksCompleted >= t0 + 120, 'the J2 walker walked 120 ticks', 15000, 20);
        rt.playback.stop();
        // ── the frame clock: the page's own heartbeat (a 20 ms interval) and its animation frames ──
        const clock = { lastBeat: win.performance.now(), maxBeatGap: 0, lastFrame: null, maxFrameGap: 0, frames: 0,
            solvingMs: 0, held: 0, ticksWhileSolving: null };
        const beat = win.setInterval(() => {
            const now = win.performance.now();
            if (rt.playback.solving) clock.maxBeatGap = Math.max(clock.maxBeatGap, now - clock.lastBeat);
            clock.lastBeat = now;
        }, 20);
        let raf = true;
        const frame = (now) => {
            if (!raf) return;
            if (rt.playback.solving && clock.lastFrame !== null) { clock.maxFrameGap = Math.max(clock.maxFrameGap, now - clock.lastFrame); clock.frames += 1; }
            clock.lastFrame = now;
            win.requestAnimationFrame(frame);
        };
        win.requestAnimationFrame(frame);
        let solveStart = null;
        let runTicksAtStart = null;
        // ⛓ IN-APP TIMING CONTROLS — the solve is kept in flight ≥ HOLD_MS by the ROW (the real worker's real answer is
        // delivered no sooner, `holdSolveWorker`), not by the solve being slow: it took ~2 s, and since wave 12's
        // SOLVECOST it can finish inside the 500 ms this row needs to watch the clock, so the row went red.
        const HOLD_MS = 800;
        hold = holdSolveWorker(win, rt.playback.solveService, { answer: true, holdMs: HOLD_MS });
        // ⛓ DETERMINISTIC BUDGET — no budget override: the work budget gives this solve the same answer under any load.
        try {
            rt.playback.setSolverWalk(true);
            rt.playback.walkTo(goal);
            rt.playback.play();
            const settled = await tc.pollForCondition(() => {
                // Sampled only WHILE solving: the first and last solving samples bound the hold.
                if (rt.playback.solving) {
                    if (solveStart === null) { solveStart = performance.now(); runTicksAtStart = rt.run.ticksCompleted; }
                    clock.solvingMs = performance.now() - solveStart;
                    clock.ticksWhileSolving = rt.run.ticksCompleted - runTicksAtStart;
                    clock.held += 1;
                }
                return ['done', 'failed'].includes(rt.playback.state) || !!rt.halted;
            }, 'the solver-driven walk settled', 60000, 10);
            tc.reportCondition('the walk settled', !!settled);
        } finally {
            raf = false;
            win.clearInterval(beat);
        }
        const s = rt.playback.solverStats;
        tc.log(`solve ${s.lastSolve?.solveMs} ms in the worker (waited ${s.lastSolve?.waitMs} ms, observed ${Math.round(clock.solvingMs)} ms); `
            + `max heartbeat gap while solving ${Math.round(clock.maxBeatGap)} ms; max animation-frame gap ${Math.round(clock.maxFrameGap)} ms `
            + `over ${clock.frames} frame(s); row's worker ${JSON.stringify(hold.record)}`);
        tc.assertEqual('the walk is DONE (level 12 → 36)', 'done', rt.playback.state);
        tc.assertEqual('solved once in the worker, no decline, no refutation', '1/0/0/worker',
            `${s.solves}/${s.declines}/${s.refutations}/${s.lastSolve?.where}`);
        tc.assertEqual('the solve ran in the row\'s held worker (one real worker wrapped, it STARTED, its one answer delivered)',
            '1/1/1', `${hold.record.wrapped}/${hold.record.started}/${hold.record.delivered}`);
        tc.assertEqual(`a solve was in flight ≥ 500 ms (its real answer held to ${HOLD_MS} ms; the worker answered in ${hold.record.solveMs} ms)`,
            true, clock.solvingMs >= 500);
        tc.assertEqual(`the room was HELD while it was (the run did not step over ${clock.held} sample(s))`, 0, clock.ticksWhileSolving);
        tc.assertEqual('⛔ the page\'s frame clock did not stall: every heartbeat gap < 250 ms while solving', true,
            clock.maxBeatGap > 0 && clock.maxBeatGap < 250);
        tc.assertEqual(`the page is in level ${SLOW_ROOM.to}`, SLOW_ROOM.to, rt.run?.level ?? null);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
    } finally {
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { hold?.restore(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-keeps-the-frame-clock',
    name: 'Seedling JS runtime: the solver thinks in a worker — the page\'s frame clock never stalls',
    description: 'With flashPanel.runtime = js and flashPanel.seedlingSolverWalk ON, on seedling_atlas: level 12, 120 '
        + 'walker ticks in (S1 froze the page for its solve). The solve runs in the worker — the ROW holds its real answer to '
        + '800 ms, so the page waits that long whatever the solve\'s speed; the page\'s 20 ms '
        + 'heartbeat never gaps past 250 ms while it does, the room is held (the run does not step), and the plan then '
        + 'plays to level 36 — solved once, no decline, no refutation.',
    testFunction: seedlingJsRuntimeSolverKeepsTheFrameClock,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── Seedling solver-walk S4: the solver's remaining verbs — a PIT exit, a CHEST beyond the house ──

/**
 * The S4 witnesses, read from the committed `seedling_playthrough` preset's
 * own region payloads (the exit's cell, the arrival spawn): level 30's
 * `out_pit_3_34` — a PIT tile, no teleporter, with a breakable rock standing
 * on it — which the solver plays as `reach-pit`: it BREAKS the rock (the
 * sword, granted through the AP item path as the S5 row does, removed after:
 * a page-side `hasSword` is set back by the host's item sync) and falls to
 * level 31; and level 17's chest (tag 0), a `collect-placement` of a room the
 * house row does not reach.
 * Neither level is a region of `seedling_atlas`: the page handle teleports
 * there, as the S1–S3 rows do (⚖ Q2).
 */
export const PLAYTHROUGH_PATH = './presets/seedling_playthrough/AP_1/AP_1_rules.json';
const PIT_ROOM = Object.freeze({ region: 'level_30__r2c10', exitId: 'out_pit_3_34', to: 31 });
const CHEST_ROOM = Object.freeze({ region: 'level_17', level: 17, tag: 0 });

/** Runtime js + the solver mode ON on seedling_atlas, the page teleported to `region`'s first arrival spawn. */
async function playthroughRoomOnPage(tc, region, { sword = false } = {}) {
    await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
    if (!ready) return null;
    const up = await atlasPanelOnJs(tc, staleAdapter);
    if (!up) return null;
    const { rt, win } = up;
    const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
        'the setting reached the JS page (playback.solverWalk)', 5000, 100);
    tc.reportCondition('the page is in solver mode', !!pushed);
    const rules = await (await fetch(new URL(PLAYTHROUGH_PATH, document.baseURI).href)).json();
    const pl = rules.preset_sidecars?.['1']?.[region]?.playable_payload ?? null;
    const spawn = pl?.exits?.find((e) => e.entrance_spawn)?.entrance_spawn ?? null;
    tc.reportCondition(`seedling_playthrough has region ${region} with an arrival spawn`, !!spawn);
    if (!spawn) return null;
    if (sword) {
        // The host owns the page's item flags: the sword goes through the AP item path (the caller removes it).
        await tc.stateManager.addItemToInventory('Progressive Sword', 1);
        await tc.stateManager.pingWorker('after-item-grant', 5000);
        const armed = await tc.pollForCondition(() => rt.flags?.hasSword === true,
            'the host delivered the sword to the page (Main.hasSword)', 10000, 100);
        tc.reportCondition('the page holds the sword', !!armed);
        if (!armed) return { rt, granted: true };
    }
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
    const there = await tc.pollForCondition(() => rt.run?.level === pl.level && (!sword || rt.flags?.hasSword === true),
        `the page is in level ${pl.level}${sword ? ' with the sword' : ''}`, 10000, 100);
    tc.reportCondition(`teleported into level ${pl.level}`, !!there);
    if (!there) return { rt, granted: sword };
    return { rt, win, pl, bot: ready.bot, granted: sword, ok: true };
}

/** The settled walk's solver stats, logged. */
async function settledSolverWalk(tc, rt, ms = 60000) {
    const settled = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
        'the solver-driven walk settled (done / failed / halted)', ms, 200);
    const s = rt.playback.solverStats;
    tc.log(`walk: ${rt.playback.describe()}; solver ${JSON.stringify({ ...s, lastSolve: s.lastSolve
        ? { ...s.lastSolve, goal: s.lastSolve.goal?.kind } : null })}`);
    tc.reportCondition('the walk settled', !!settled);
    return s;
}

export async function seedlingJsRuntimeSolverFallsThroughPit(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    let granted = false;
    try {
        const up = await playthroughRoomOnPage(tc, PIT_ROOM.region, { sword: true });
        granted = !!up?.granted;
        rt = up?.rt ?? null;
        if (!up?.ok) return tc.getOverallResult();
        const { win, pl, bot } = up;
        const exit = pl.exits.find((e) => e.exit_id === PIT_ROOM.exitId);
        const [tx, ty] = exit.exit_tiles[0];
        tc.assertEqual(`level ${pl.level}'s exit cell (${tx}, ${ty}) is a PIT of the live room (no teleporter on it)`, true,
            (rt.run.world.pitTiles ?? []).some((p) => p.tx === tx && p.ty === ty));
        const exitsBefore = reportedExits(win).length;
        const answer = rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: exit.exit_tiles });
        tc.assertEqual('the page accepted the PIT exit goal (S4 — it used to refuse it)', true, !!answer?.ok);
        rt.playback.play();
        const s = await settledSolverWalk(tc, rt);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE (fell through the pit)', 'done', rt.playback.state);
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0',
            `${s.solves}/${s.declines}/${s.refutations}`);
        tc.assertEqual('the solver goal was reach-pit', 'reach-pit', s.lastSolve?.goal?.kind ?? null);
        tc.assertEqual('the plan BROKE the rock on the pit (the J2 walker alone stalls there)', true,
            (s.lastSolve?.verbs ?? []).includes('break'));
        tc.assertEqual('the solve ran in the page\'s WORKER', 'worker', s.lastSolve?.where ?? null);
        const landed = await tc.pollForCondition(() => rt.run?.level === PIT_ROOM.to && !rt.run.state.fall,
            `the fall's transport landed in level ${PIT_ROOM.to}`, 10000, 100);
        tc.reportCondition('landed', !!landed);
        // A fall writes no pendingExit in the game (`Teleporter.as:107` is the only writer); the level move is the report.
        tc.assertEqual('no pendingExit for a fall', '[]', JSON.stringify(reportedExits(win).slice(exitsBefore)));
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-falls-through-pit',
    name: 'Seedling JS runtime: the solver mode takes a PIT exit (L30 → L31, breaking the rock on the pit)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_atlas: the sword is granted through '
        + 'the AP item path (removed after), the page handle teleports the real page to seedling_playthrough\'s '
        + 'level_30__r2c10 arrival, and the bot walks to the out_pit_3_34 exit — a PIT tile, no teleporter (S4: the '
        + 'page used to refuse it). The solver plays reach-pit: it BREAKS the rock standing on the pit and falls to '
        + 'level 31; the walk completes on the fall, and no pendingExit is reported (the game writes none for a '
        + 'fall). 0 HALT, no refutation.',
    testFunction: seedlingJsRuntimeSolverFallsThroughPit,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingJsRuntimeSolverOpensChest(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    try {
        const up = await playthroughRoomOnPage(tc, CHEST_ROOM.region);
        rt = up?.rt ?? null;
        if (!up?.ok) return tc.getOverallResult();
        const { win, bot } = up;
        const checksBefore = reportedChecks(win).length;
        const answer = rt.playback.walkTo({ kind: 'location', level: CHEST_ROOM.level, tag: CHEST_ROOM.tag, entityType: 'chest' });
        tc.assertEqual('the page accepted the chest goal', true, !!answer?.ok);
        rt.playback.play();
        const s = await settledSolverWalk(tc, rt);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE (the chest opened)', 'done', rt.playback.state);
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0',
            `${s.solves}/${s.declines}/${s.refutations}`);
        tc.assertEqual('collect-placement, by the chest verb', 'collect-placement/true',
            `${s.lastSolve?.goal?.kind}/${(s.lastSolve?.verbs ?? []).includes('chest')}`);
        tc.assertEqual(`the chest's clear was reported once: pendingCheck <seq>|${CHEST_ROOM.level}|${CHEST_ROOM.tag}|0`,
            JSON.stringify([{ level: CHEST_ROOM.level, tag: CHEST_ROOM.tag, written: 0 }]),
            JSON.stringify(reportedChecks(win).slice(checksBefore)));
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-opens-chest',
    name: 'Seedling JS runtime: the solver mode opens a CHEST beyond the house (L17, collect-placement)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_atlas: the page handle teleports '
        + 'the real page to seedling_playthrough\'s level 17 arrival and the bot walks to the chest (tag 0) — the '
        + 'solver\'s collect-placement plans the chest verb (stance, press, ceremony), the page plays it, and the '
        + 'chest\'s clear is reported once as pendingCheck <seq>|17|0|0. 0 HALT, no refutation.',
    testFunction: seedlingJsRuntimeSolverOpensChest,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ hammer ROCK-EQUIP — THE WAND IN HAND AT A ROCK (`rockBreakEquip.js`): level 0's `breakablerock@80,112` closes the cell
 * of the door to level 1, and the room has no strike body (the walk itself would take the blade there). The row sets its
 * own state: the Wand granted first, so it is the selected slot, then the Sword; the page teleported beside the rock.
 * The walk to the door breaks the rock with the Sword and holds the Wand again when it lands.
 */
const ROCK_ROOM = Object.freeze({ level: 0, spawn: Object.freeze({ x: 48, y: 192 }), door: Object.freeze([5, 6]), to: 1 });
const ROCK_ROOM_ITEMS = Object.freeze([['Wand', 'hasWand', 'wand'], ['Progressive Sword', 'hasSword', 'sword']]);

export async function seedlingJsRuntimeSolverTakesSwordToRock(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    const granted = [];
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        rt = up.rt;
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);
        for (const [item, flag] of ROCK_ROOM_ITEMS) {
            await tc.stateManager.addItemToInventory(item, 1);
            granted.push(item);
            await tc.stateManager.pingWorker('after-item-grant', 5000);
            const held = await tc.pollForCondition(() => rt.flags?.[flag] === true && rt.run?.inventorySlots?.length === granted.length,
                `the host delivered ${item} to the page (Main.${flag}, slot ${granted.length - 1})`, 10000, 100);
            tc.reportCondition(`the page holds ${item} in a slot`, !!held);
            if (!held) return tc.getOverallResult();
        }
        const { level, spawn } = ROCK_ROOM;
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [level, spawn.x, spawn.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === level && Math.hypot(rt.run.state.x - spawn.x,
            rt.run.state.y - spawn.y) < 16 && rt.run.inventorySlots?.length === ROCK_ROOM_ITEMS.length,
        `the page is in level ${level} beside the rock, both items in their slots`, 10000, 100);
        tc.reportCondition(`teleported into level ${level}`, !!there);
        if (!there) return tc.getOverallResult();
        const wand = rt.run.primary;
        tc.assertEqual('at the start the Wand is in hand', 'wand', rt.run.primaryWeapon);

        const answer = rt.playback.walkTo({ kind: 'exit', level, tiles: [[...ROCK_ROOM.door]] });
        tc.assertEqual('the page accepted the door behind the rock', true, !!answer?.ok);
        rt.playback.play();
        const s = await settledSolverWalk(tc, rt);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE', 'done', rt.playback.state);
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0',
            `${s.solves}/${s.declines}/${s.refutations}`);
        tc.assertEqual('the plan BROKE the rock', true, (s.lastSolve?.verbs ?? []).includes('break'));
        const landed = await tc.pollForCondition(() => rt.run?.level === ROCK_ROOM.to, `landed in level ${ROCK_ROOM.to}`, 10000, 100);
        tc.reportCondition(`landed in level ${ROCK_ROOM.to}`, !!landed);
        tc.assertEqual('afterwards the Wand is in hand again, in the same slot', `wand/${wand}`,
            `${rt.run.primaryWeapon}/${rt.run.primary}`);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(ready.bot)));
    } finally {
        for (const item of granted) { try { await tc.stateManager.removeItemFromInventory(item, 1); } catch { /* best effort */ } }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-takes-sword-to-rock',
    name: 'Seedling JS runtime: the solver mode takes the Sword to a rock with the Wand in hand (L0 → L1)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_atlas: the Wand, then the Sword are '
        + 'granted through the AP item path (removed after), the page handle teleports the real page into level 0 beside '
        + 'the rock before the door to level 1, and the bot walks to that door with the Wand in hand. The solver takes '
        + 'the Sword for the rock, breaks it and walks through; afterwards the Wand is in hand again. 0 HALT, no refutation.',
    testFunction: seedlingJsRuntimeSolverTakesSwordToRock,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ SEEDLING LOOP MODE: Loops BOT blocks play real atlas rooms ──────────
//
// Loop mode on, a queue of Seedling actions, every Seedling block set to BOT: loops hands each action to the
// `flash_seedling` controller (`executeVia: 'solver'` → `walkTo`) and parks; a location completes on the game's
// OWN check (collected by the runtime), an exit on the crossing's `user:regionMove` — a door the page walks, or a
// LOGICAL link the region binding credits (its regionMove lands on the next turn). The queue then ends on its own.
// ⛓ MANA: each action is charged once, at its completion, at its own loop price (`_completeBotExecutedAction`).
// ⛓ PLAY CLOCK (⚖ "Drain play time too"): a Seedling region is COARSE, and flash_seedling declares
// `loopSupport.playClock`, so the park is ALSO drained per GAME second the game reports (`seedlingPlayClock.js` →
// `substrate:playClock`; `loopState._regionDrainsTime`). Measured here off `loops:manaSpent` and the reports, in bus
// order.

const HOUSE_REGION = 'region_2_2';
const HOUSE_EXIT = 'exit_S';
const MAZE_CHILD = 'region_2_3';

/** The queue block of `region` (its last visit), or null. */
function loopBlockFor(region) {
    const { visits } = loopStateSingleton.queueBlocks();
    return [...visits].reverse().find((v) => v.name === region) ?? null;
}

const queueLine = (a) => `${a.type}:${a.sourceRegion}>${a.destinationRegion ?? a.locationName ?? ''}`;

/**
 * Queue `steps` (`{check, region}` | `{exit, from, to}`), set every Seedling block to BOT, fill the pool and
 * run the queue to its end. Returns the measured facts, or null (named). `substrateId` = the entry whose controller
 * walks the queue (`flash_seedling` for the atlas rooms, `flash_seedling_gen` for the generated ones).
 */
export async function seedlingLoopBotQueue(tc, label, steps, { maxMs = 120000, substrateId = 'flash_seedling' } = {}) {
    const gs = getGameStateSingleton();
    gs.setLoopModeActive(true);
    const on = await tc.pollForCondition(() => gs.isLoopModeActive === true, `[${label}] loop mode on`, 5000, 100);
    tc.reportCondition(`[${label}] loop mode on`, !!on);
    if (!on) return null;
    for (const st of steps) {
        if (st.check) gs.addLocationCheck(st.check, st.region);
        else gs.updatePath(st.to, st.exit, st.from);
    }
    const queue = loopStateSingleton.getActionQueue?.() ?? [];
    const seedlingRegions = [...new Set(steps.map((st) => st.region ?? st.from))];
    for (const r of seedlingRegions) {
        tc.assertEqual(`[${label}] ${r} is a walkTo-solver region (${substrateId} declares executeVia solver)`,
            'walkTo', loopStateSingleton.regionSolver(r));
    }
    const { visits } = loopStateSingleton.queueBlocks(queue);
    const botBlocks = visits.filter((v) => seedlingRegions.includes(v.name));
    for (const v of botBlocks) loopStateSingleton.setBlockMode(v.name, v.instance, 'bot');
    tc.log(`[${label}] queue: ${JSON.stringify(queue.map(queueLine))}; Bot blocks: ${JSON.stringify(botBlocks.map((v) => `${v.name}#${v.instance}`))}`);
    const queued = steps.map((st) => (st.check ? `locationCheck:${st.region}>${st.check}` : `regionMove:${st.from}>${st.to}`));
    tc.assertEqual(`[${label}] the queue holds the steps, in order, after the start hop`, JSON.stringify(queued),
        JSON.stringify(queue.map(queueLine).filter((q) => seedlingRegions.some((r) => q.includes(`:${r}>`)))));

    const spends = [];
    const regions = [];
    // ⛓ PLAY CLOCK — the spends and the clock's reports in ONE sequence (bus order), each stamped with its time.
    const log = [];
    // Each entry also carries the game seconds Loops has CHARGED as time (`loopState._gameClockCharged`), read once
    // the publish has finished (a stop report settles synchronously, in the same dispatch): a queued action's price
    // never moves it, only the time drain does.
    const note = (entry) => {
        log.push(entry);
        queueMicrotask(() => {
            const c = loopStateSingleton._gameClockCharged;
            entry.charged = c ? { region: c.region, seconds: c.seconds } : null;
        });
    };
    const onSpend = (e) => {
        spends.push({ region: e?.region ?? null, mana: e?.mana ?? null });
        note({ kind: 'spend', at: performance.now(), region: e?.region ?? null, mana: e?.mana ?? null });
    };
    const onClock = (e) => note({ kind: 'clock', at: performance.now(), region: e?.region ?? null,
        running: e?.running ?? null, gameSeconds: e?.stats?.gameSeconds ?? null });
    const onRegion = (e) => regions.push(e?.newRegion ?? null);
    // Loops' NAMED STOP (a Bot walk that failed): it ends the wait at once, its reason in the row's facts.
    let walkFailed = null;
    let onWalkFailed = null;
    const failedStop = new Promise((resolve) => {
        onWalkFailed = (e) => { walkFailed = e?.reason ?? 'no reason given'; resolve(null); };
    });
    tc.eventBus.subscribe('loopState:botWalkFailed', onWalkFailed);
    const manaTrace = [];
    const onMana = () => manaTrace.push(Math.round(gs.getCurrentMana() * 100) / 100);
    const prices = new Map(queue.map((a) => [queueLine(a), loopStateSingleton._calculateActionCost(a)]));
    tc.eventBus.subscribe('loops:manaSpent', onSpend);
    tc.eventBus.subscribe(PLAY_CLOCK_EVENT, onClock);
    tc.eventBus.subscribe('gameState:regionChanged', onRegion);
    tc.eventBus.subscribe('gameState:manaChanged', onMana);
    // The time-drain price of each Seedling region now (XP discounts it as the region is played, so read again after).
    const drainPrice = () => Object.fromEntries(seedlingRegions.map((r) =>
        [r, loopStateSingleton._calculateActionCost({ type: 'timeDrain', sourceRegion: r })]));
    const drainBefore = drainPrice();
    const controller = substrateRegistry.get(substrateId)?.getPlaybackController?.() ?? null;
    const goals = [];
    // ⛔ The controller is ONE instance for the session: the goal it holds now is an earlier row's (measured on CI —
    // the previous row's last goal led the list). Only goals taken after this point are this queue's.
    const staleGoal = controller?.lastGoal ?? null;
    const t0 = performance.now();
    try {
        gs.refillMana();
        const manaBefore = gs.getCurrentMana();
        const completed = tc.waitForEvent('loopState:queueCompleted', maxMs).catch(() => null);
        // The game's clock at Start: the time before it is free (⚖ the maintainer 2026-12-26).
        const clock = getSeedlingPlayClock();
        const now = clock?.sampleNow() ?? clock?.stats.last ?? null;
        const atStart = { region: now?.region ?? null, gameSeconds: now?.stats?.gameSeconds ?? 0 };
        loopStateSingleton.startProcessing();
        const parked = await tc.pollForCondition(() => seedlingRegions.includes(loopStateSingleton.botSolverRegion?.()),
            `[${label}] a Bot block parked on a Seedling region (walkTo handed over)`, 15000, 20);
        tc.reportCondition(`[${label}] a Bot block parked on a Seedling region and handed its action to the controller`, !!parked);
        // Every goal the controller took (a link credit is a goal too), sampled as the queue runs.
        const sample = () => {
            const g = controller?.lastGoal ?? null;
            const key = g && g !== staleGoal ? `${g.kind}:${g.name ?? g.tag}` : null;
            if (key && goals[goals.length - 1] !== key) goals.push(key);
        };
        const sampler = setInterval(sample, 20);
        const ended = await Promise.race([completed, failedStop]);
        clearInterval(sampler);
        // A link credit, its regionMove and the queue's end can all land inside one sample interval.
        sample();
        const out = {
            queueCompleted: !!ended, reason: ended?.reason ?? loopStateSingleton._queueCompletedReason ?? null,
            processing: loopStateSingleton.isProcessing, parkedAfter: loopStateSingleton.botSolverRegion?.() ?? null,
            offQueue: loopStateSingleton._offQueue !== null, walkFailed,
            spent: manaBefore - gs.getCurrentMana(), manaBefore, manaTrace, spends, regions, goals,
            wallSeconds: (performance.now() - t0) / 1000, log, atStart, drainBefore, drainAfter: drainPrice(),
            // What each queued Seedling action costs at its loop price (the expected charges, in queue order).
            priced: queued.map((q) => ({ region: q.split(':')[1].split('>')[0], mana: prices.get(q) ?? null })),
        };
        if (!ended) {
            tc.log(`[${label}] DIAG controller: ${JSON.stringify({ status: controller?.status?.() ?? null,
                lastRefusal: controller?.lastRefusal ?? null, lastGoal: controller?.lastGoal ?? null })}; cursor `
                + `${JSON.stringify(loopStateSingleton.currentAction ? queueLine(loopStateSingleton.currentAction) : null)}`, 'error');
        }
        tc.log(`[${label}] ${JSON.stringify(out)}`);
        return out;
    } finally {
        tc.eventBus.unsubscribe?.('loops:manaSpent', onSpend);
        tc.eventBus.unsubscribe?.(PLAY_CLOCK_EVENT, onClock);
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onRegion);
        tc.eventBus.unsubscribe?.('gameState:manaChanged', onMana);
        tc.eventBus.unsubscribe?.('loopState:botWalkFailed', onWalkFailed);
    }
}

/** The queue's end, asserted the same way on every row: on its own (`queueEnd`), the park released, no hard pause. */
export function assertLoopEndedOnItsOwn(tc, label, r) {
    tc.assertEqual(`[${label}] no Bot walk failed (loopState:botWalkFailed)`, null, r.walkFailed);
    tc.assertEqual(`[${label}] the last regionMove resumed the park and the queue ended on its own (queueEnd)`,
        'true/queueEnd/false/null/false', `${r.queueCompleted}/${r.reason}/${r.processing}/${r.parkedAfter}/${r.offQueue}`);
}

/** Whether `sub` is an in-order subsequence of `seq` (by JSON). */
function isSubsequence(sub, seq) {
    let i = 0;
    for (const x of seq) if (i < sub.length && JSON.stringify(x) === JSON.stringify(sub[i])) i += 1;
    return i === sub.length;
}

/**
 * ⛓ MANA — every queued Seedling action is charged once at its own price, in order; ⛓ PLAY CLOCK — the rest of the
 * region's spend is the time drain, which the game's own reported seconds bound: at most the drain price of the
 * whole seconds of each visit after Start, at least that less two (a report and a drain tick each land once a second, so up to
 * two of a visit's last seconds are unsettled when its region changes). Returns `{region: {drain, seconds}}`.
 */
export function assertSeedlingCharged(tc, label, r, seedlingRegions) {
    const seedlingSpends = r.spends.filter((sp) => seedlingRegions.includes(sp.region));
    tc.assertEqual(`[${label}] mana: one charge per queued Seedling action at its own price, in order (the drain between)`,
        true, isSubsequence(r.priced, seedlingSpends));
    if (!isSubsequence(r.priced, seedlingSpends)) tc.log(`[${label}] priced ${JSON.stringify(r.priced)} vs spends ${JSON.stringify(seedlingSpends)}`, 'error');
    tc.assertEqual(`[${label}] the queue cost mana`, true, r.spent > 0);
    const out = {};
    for (const region of seedlingRegions) {
        const spent = seedlingSpends.filter((sp) => sp.region === region).reduce((a, sp) => a + sp.mana, 0);
        const priced = r.priced.filter((p) => p.region === region).reduce((a, p) => a + p.mana, 0);
        const drain = Math.round((spent - priced) * 1000) / 1000;
        // The visit's seconds: the last gameSeconds the game reported for the region (one visit per region here), from Start
        // on where the visit was under way by then (a count that went back since is a new one, all of it after Start).
        const reports = r.log.filter((e) => e.kind === 'clock' && e.region === region);
        const { gameSeconds: waited } = r.atStart;
        const before = r.atStart.region === region && reports.every((e) => e.gameSeconds >= waited) ? waited : 0;
        const seconds = reports.length ? reports[reports.length - 1].gameSeconds - before : 0;
        const whole = Math.floor(seconds + 1e-9); // 4.1 - 0.1 is 3.999…, as in loopState._takeDueDrainSeconds
        const hi = r.drainBefore[region] * whole;
        const lo = r.drainAfter[region] * Math.max(0, whole - 2);
        tc.assertEqual(`[${label}] ${region}: the drain (${drain}) is the game's ${seconds.toFixed(2)} s after Start (${before.toFixed(2)} s before it, free) × its drain price `
            + `(${r.drainBefore[region]}→${r.drainAfter[region]}/s): within [${lo}, ${hi}] — never the ${r.wallSeconds.toFixed(1)} wall seconds`,
            true, drain >= lo - 1e-6 && drain <= hi + 1e-6);
        out[region] = { drain, seconds };
    }
    return out;
}

async function seedlingLoopBotCleanup() {
    try { loopStateSingleton.stopProcessing?.(); } catch { /* best effort */ }
    try { loopStateSingleton.clearQueue?.(); } catch { /* best effort */ }
    try { getGameStateSingleton().setLoopModeActive(false); } catch { /* best effort */ }
}

/**
 * Load `presetPath` on `runtime` ('js' | 'wasm') by the production path and wait for the panel on the atlas arm,
 * with the game running and gameState at `startRegion`. Returns `{panel, win, rt?}` (rt = the JS page's core), or null.
 * ⛔ The wasm game needs a WebGPU adapter: the `seedling-js` batch launches Chromium with one (`testBatches.js`).
 */
async function atlasPresetOn(tc, runtime, presetPath, startRegion, { editRules = null, rulesLoadMs = 8000 } = {}) {
    if (runtime === 'js') {
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        const rulesJson = await (await fetch(presetPath)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: presetPath });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return null;
        const at = await tc.pollForCondition(() => readCurrentRegion() === startRegion && !!up.rt.run,
            `[js] the run is up and gameState is in ${startRegion}`, 15000, 200);
        tc.reportCondition(`[js] the game runs and gameState is in ${startRegion}`, !!at);
        return at ? up : null;
    }
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    // ⛓ §5.91 — the panel log's lines from here on are this row's: an earlier row's init flow writes none of them.
    const logLinesBefore = getActivePanelInstance()?.logElement?.childElementCount ?? 0;
    await settingsManager.updateSetting(RUNTIME_KEY, 'wasm', { persist: false });
    const rulesJson = await (await fetch(presetPath)).json();
    // ⛓ seedling-p4h-capability-plumbing — a row may rewrite the rules before the load (the p4h row names another build);
    // absent = the preset as committed (every other caller).
    if (editRules) editRules(rulesJson);
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', rulesLoadMs);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: presetPath });
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === 'wasm' && p.adapter && p.adapter !== staleAdapter && p._initRuntime === 'wasm' ? p : null;
    }, '[wasm] the flash panel mounted the wasm runtime (a fresh adapter)', 30000, 250);
    tc.assertEqual('[wasm] the panel is on the wasm transport', 'wasm', panel?.transport ?? null);
    if (!panel) return null;
    // The wasm page waits for its ▶ Start (a person's click — the tutorials' `startSeedlingGame`).
    const startButton = await tc.pollForValue(() => {
        if (panel.statusElement?.textContent !== 'click ▶ Start in the game') return null;
        try { return frameOf(panel)?.document?.querySelector('#btn-start') ?? null; } catch { return null; }
    }, '[wasm] the panel asks for ▶ Start (the game runtime is fetched)', 120000, 250);
    if (!startButton) {
        const frames = [...document.querySelectorAll(`[id="${panel.flashObjectId}"]`)];
        const win = frameOf(panel);
        let page = '?';
        try { page = `${win?.location?.href ?? null} bridge ${!!win?.__swfBridge} ready ${win?.__runtimeReady ?? null}`; } catch { /* cross-origin */ }
        tc.log(`[wasm] DIAG status "${panel.statusElement?.textContent ?? '?'}"; ${frames.length} element(s) #${panel.flashObjectId}; `
            + `active panel ${getActivePanelInstance() === panel ? 'same' : 'CHANGED'}; init ${panel._initRuntime}/${panel.transport}; `
            + `adapter cancelled ${panel.adapter?._cancelled ?? null}; page ${page}; log: `
            + `${(panel.rootElement?.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-25).join(' | ')}`, 'error');
    }
    tc.reportCondition('[wasm] the game page is up (▶ Start)', !!startButton);
    if (!startButton) return null;
    startButton.click();
    const bound = await tc.pollForCondition(() => !!(panel._apLoadResult && panel.seedlingPlaybackSurface()?.atlas),
        '[wasm] the panel bound the ATLAS arm and holds the atlas name → cell map', 60000, 250);
    if (!bound) {
        const statusEl = document.querySelector('.flash-panel-status') ?? null;
        tc.log(`[wasm] DIAG status "${statusEl?.textContent ?? '?'}"; apLoad ${JSON.stringify(panel._apLoadResult ?? null)?.slice(0, 300)}; `
            + `refusal ${JSON.stringify(panel._apLoadRefusal ?? null)}; game ${!!panel.seedlingPlaybackSurface()?.wasm?.getGame?.()}; log: `
            + `${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-25).join(' | ')}`, 'error');
    }
    tc.reportCondition('[wasm] the atlas arm loaded on the wasm runtime', !!bound);
    if (!bound) return null;
    const running = await tc.pollForCondition(() => !!panel.seedlingPlaybackSurface()?.wasm?.getGame?.()
        && readCurrentRegion() === startRegion, `[wasm] the game is running and gameState is in ${startRegion}`, 60000, 250);
    if (!running) {
        tc.log(`[wasm] panel log: ${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-15).join(' | ')}`, 'error');
    }
    tc.reportCondition(`[wasm] the game runs and gameState is in ${startRegion}`, !!running);
    // ⛔ A TORN-DOWN FLOW STAYS QUIET: the Flash-runtime row's 15 s bridge wait outlived its cleanup and its timeout
    // wrote `bridge timeout` over this page's ▶ Start prompt (CI 4/8 at 429ba55d1e). A timeout line in this row's
    // log names the leak even on a run whose timing let the prompt survive.
    const strays = [...(panel.logElement?.children ?? [])].slice(logLinesBefore)
        .map((el) => el.textContent.trim()).filter((line) => /^bridge not ready/.test(line));
    tc.assertEqual('[wasm] no earlier init flow wrote into this row\'s panel (no "bridge not ready" line)', '[]', JSON.stringify(strays));
    return running ? { panel, win: frameOf(panel), rt: null } : null;
}

/** The JS page's own death / halt record (the wasm game has none to read). */
function assertNoDeathNoHalt(tc, runtime, rt) {
    if (!rt) return;
    tc.assertEqual(`[${runtime}] no death and no halt on the JS runtime`, '0/null', `${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
}

export async function withRuntimeRestored(tc, body) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        await seedlingLoopBotCleanup();
        await body();
    } finally {
        await seedlingLoopBotCleanup();
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

const OVERWORLD = 'overworld_start__r8c0';
const OWLS_NEST = 'owls_nest_entrance';
const DUNGEON = 'dungeon1_room1__r0c4';
const DUNGEON_FAR = 'dungeon1_room1__r8c6';
const LINK_EXIT = `${DUNGEON} -> ${DUNGEON_FAR}`;

/** Bot blocks route the owl's-nest stairs, the descent, then the sword-gated LOGICAL link (credited, next turn). */
const loopBotCrossesAtlasRooms = (runtime) => async (tc) => {
    let granted = false;
    try {
        return await withRuntimeRestored(tc, async () => {
            const up = await atlasPresetOn(tc, runtime, ATLAS_PATH, OVERWORLD);
            if (!up) return;
            // The link is sword-gated (`Or(Progressive Sword, Ghost Spear)`): the sword goes through the AP ITEM path
            // (AP → game, as the S5 rows grant it), removed after. ⛔ No game flag is set from the AP side.
            await tc.stateManager.addItemToInventory('Progressive Sword', 1);
            granted = true;
            await tc.stateManager.pingWorker('after-item-grant', 5000);
            const held = await tc.pollForCondition(() => snapshotFacts(tc).held('Progressive Sword') > 0,
                `[${runtime}] the sword is held (the link's gate is open)`, 10000, 100);
            tc.reportCondition(`[${runtime}] the sword is held (the link's gate is open)`, !!held);
            if (!held) return;
            const r = await seedlingLoopBotQueue(tc, runtime, [
                { exit: `${OVERWORLD} -> ${OWLS_NEST}`, from: OVERWORLD, to: OWLS_NEST },
                { exit: `${OWLS_NEST} -> ${DUNGEON}`, from: OWLS_NEST, to: DUNGEON },
                { exit: LINK_EXIT, from: DUNGEON, to: DUNGEON_FAR },
            ]);
            if (!r) return;
            tc.assertEqual(`[${runtime}] gameState walked the stairs, the descent, then across the logical link`,
                JSON.stringify([OWLS_NEST, DUNGEON, DUNGEON_FAR]), JSON.stringify(r.regions.filter(Boolean)));
            tc.assertEqual(`[${runtime}] the controller walked two doors, then CREDITED the link (no walk)`,
                JSON.stringify([`exit:${OVERWORLD} -> ${OWLS_NEST}`, `exit:${OWLS_NEST} -> ${DUNGEON}`, `link:${LINK_EXIT}`]),
                JSON.stringify(r.goals));
            tc.assertEqual(`[${runtime}] the game took the stairs and the descent, and no door for the link`,
                JSON.stringify(['0:stairsdown', '2:teleporter']), JSON.stringify(reportedExits(up.win).map((e) => `${e.fromLevel}:${e.type}`)));
            assertLoopEndedOnItsOwn(tc, runtime, r);
            assertSeedlingCharged(tc, runtime, r, [OVERWORLD, OWLS_NEST, DUNGEON]);
            assertNoDeathNoHalt(tc, runtime, up.rt);
        });
    } finally {
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
    }
};

export const seedlingJsRuntimeLoopBotBlocksCrossAtlasRooms = loopBotCrossesAtlasRooms('js');
export const seedlingWasmRuntimeLoopBotBlocksCrossAtlasRooms = loopBotCrossesAtlasRooms('wasm');

// ── ⛓ GENERATED ROOMS IN LOOP MODE: a Bot block plays a `flash_seedling_gen` room ───────────────────────────────
//
// flash_seedling_gen declares flash_seedling's loopSupport (executeVia solver, locationCheck, playClock). On
// seedling_generated_room the start room `region_0_0` holds the one apitem and two generated teleporter doors; the
// queue is that apitem's check, then the door into the other generated room `region_0_1`. Under a Bot block the
// generated rooms' controller walks both (JS: the page's solver; wasm: the WG engine, its tapes the solver's), the
// game's own check completes the first, the crossing's user:regionMove the second, and Loops charges the start room
// per GAME second played (`loopState._gameClockCharged` — the time drain alone, never a queued action's price).

const GEN_START = 'region_0_0';
const GEN_NEXT = 'region_0_1';
const GEN_APITEM = 'region_0_0__key_blue_pickup';
const GEN_EXIT = 'exit_0';

/**
 * Load seedling_generated_room (or `presetPath`, a world with the same start room) on `runtime` by the production path and wait for the generated arm's AP load, the
 * game running and gameState in its start room. Returns `{panel, win, rt?}` (rt = the JS page's core), or null.
 */
async function generatedPresetOn(tc, runtime, { presetPath = PRESET_PATH } = {}) {
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    await settingsManager.updateSetting(RUNTIME_KEY, runtime, { persist: false });
    const rulesJson = await (await fetch(presetPath)).json();
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: presetPath });
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === runtime && p.adapter && p.adapter !== staleAdapter && p._initRuntime === runtime ? p : null;
    }, `[${runtime}] the flash panel mounted the ${runtime} runtime (a fresh adapter)`, 30000, 250);
    tc.assertEqual(`[${runtime}] the panel is on the ${runtime} transport`, runtime, panel?.transport ?? null);
    if (!panel) return null;
    if (runtime === 'wasm') {
        const startButton = await tc.pollForValue(() => {
            if (panel.statusElement?.textContent !== 'click ▶ Start in the game') return null;
            try { return frameOf(panel)?.document?.querySelector('#btn-start') ?? null; } catch { return null; }
        }, '[wasm] the panel asks for ▶ Start (the game runtime is fetched)', 120000, 250);
        tc.reportCondition('[wasm] the game page is up (▶ Start)', !!startButton);
        if (!startButton) return null;
        startButton.click();
    }
    const bound = await tc.pollForCondition(() => !!(panel._apLoadResult && panel.seedlingPlaybackSurface()?.report),
        `[${runtime}] the panel bound the GENERATED arm and holds the assembly report`, 60000, 250);
    if (!bound) {
        tc.log(`[${runtime}] DIAG apLoad ${JSON.stringify(panel._apLoadResult ?? null)?.slice(0, 300)}; refusal `
            + `${JSON.stringify(panel._apLoadRefusal ?? null)}; log: `
            + `${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-20).join(' | ')}`, 'error');
    }
    tc.reportCondition(`[${runtime}] the generated arm loaded`, !!bound);
    if (!bound) return null;
    const win = frameOf(panel);
    const running = await tc.pollForCondition(() => readCurrentRegion() === GEN_START && (runtime === 'js'
        ? !!frameOf(panel)?.__seedlingJsRuntime?.run : !!panel.seedlingPlaybackSurface()?.wasm?.getGame?.()),
    `[${runtime}] the game runs and gameState is in ${GEN_START}`, 60000, 250);
    tc.reportCondition(`[${runtime}] the game runs and gameState is in ${GEN_START}`, !!running);
    if (!running) return null;
    return { panel, win, rt: runtime === 'js' ? win.__seedlingJsRuntime : null };
}

/** A Bot block walks the generated start room: the queued apitem check, then its door into the next generated room. */
const loopBotWalksGeneratedRoom = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    const up = await generatedPresetOn(tc, runtime);
    if (!up) return;
    tc.assertEqual(`[${runtime}] ${GEN_START} is a flash_seedling_gen region`, true,
        loopStateSingleton._lookupSubstrateId?.(GEN_START) === 'flash_seedling_gen');
    tc.assertEqual(`[${runtime}] the play clock reporter is up (flashPanel)`, true, !!getSeedlingPlayClock());
    const r = await seedlingLoopBotQueue(tc, runtime, [
        { check: GEN_APITEM, region: GEN_START },
        { exit: GEN_EXIT, from: GEN_START, to: GEN_NEXT },
    ], { substrateId: 'flash_seedling_gen' });
    if (!r) return;
    await tc.stateManager.pingWorker('after-loop', 5000);
    tc.assertEqual(`[${runtime}] the Bot block walked to the apitem: the game's own check reached the state manager`, true,
        snapshotFacts(tc).checked.has(GEN_APITEM));
    tc.assertEqual(`[${runtime}] the generated rooms' controller took the apitem, then the door`,
        JSON.stringify([`location:${GEN_APITEM}`, `exit:${GEN_EXIT}`]), JSON.stringify(r.goals));
    const crossed = runtime === 'js'
        ? up.rt.events.some((e) => e.type === 'transition' && e.teleporter)
        : reportedExits(up.win).some((e) => e.type === 'teleporter');
    tc.assertEqual(`[${runtime}] the game took a generated teleporter door itself`, true, crossed);
    tc.assertEqual(`[${runtime}] gameState moved into the next generated room`, GEN_NEXT, readCurrentRegion());
    assertLoopEndedOnItsOwn(tc, runtime, r);
    const charged = assertSeedlingCharged(tc, runtime, r, [GEN_START]);
    // ⛓ PLAY CLOCK — the TIME Loops charged the start room (`_gameClockCharged`, the drain alone), read off the log.
    const timeCharged = Math.max(0, ...r.log.filter((e) => e.charged?.region === GEN_START).map((e) => e.charged.seconds));
    tc.log(`[${runtime}] ${GEN_START}: ${JSON.stringify(charged[GEN_START])}; game seconds charged as time ${timeCharged}`);
    tc.assertEqual(`[${runtime}] Loops charged the start room's GAME seconds as time (${timeCharged} of `
        + `${charged[GEN_START].seconds.toFixed(2)}), and mana fell by that drain (${charged[GEN_START].drain})`, true,
    timeCharged >= 1 && timeCharged <= Math.floor(charged[GEN_START].seconds + 1e-9)
        && charged[GEN_START].drain > 0);
    assertNoDeathNoHalt(tc, runtime, up.rt);
});

export const seedlingJsRuntimeLoopBotBlockWalksGeneratedRoom = loopBotWalksGeneratedRoom('js');
export const seedlingWasmRuntimeLoopBotBlockWalksGeneratedRoom = loopBotWalksGeneratedRoom('wasm');

const LOOP_GEN_DESCRIPTION = (runtime) => `With flashPanel.runtime = ${runtime} on seedling_generated_room, loop mode on `
    + 'and the start room\'s block set to Bot: loops hands the queued apitem check and the generated teleporter door to '
    + 'the flash_seedling_gen controller (executeVia solver); the game\'s own check completes the first, the crossing\'s '
    + 'user:regionMove the second, and the queue ends on its own. Mana: one charge per action at its own price, plus '
    + 'the play clock\'s drain per GAME second (loopState._gameClockCharged).';

for (const [id, name, fn] of [
    ['seedling-js-runtime-loop-bot-block-walks-generated-room',
        'Seedling JS runtime: a Loops Bot block walks a generated room (its apitem, then its door; play time drains)',
        seedlingJsRuntimeLoopBotBlockWalksGeneratedRoom],
    ['seedling-wasm-runtime-loop-bot-block-walks-generated-room',
        'Seedling (wasm runtime): a Loops Bot block walks a generated room (its apitem, then its door; play time drains)',
        seedlingWasmRuntimeLoopBotBlockWalksGeneratedRoom],
]) {
    registerTest({
        id, name, description: LOOP_GEN_DESCRIPTION(id.startsWith('seedling-js') ? 'js' : 'wasm'),
        testFunction: restoresSavedQueues(fn),
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── ⛓ SEEDLING GEN CHESTDOOR PRESET: the Playback Bot opens a DOOR CHEST in the committed preset ───────────────
//
// `seedling_generated_chestdoor` is seedling_generated_room's world with the `chestdoor` element: each generated
// room's chest is the only gap in a wall and an AP location of its own (`<room> - Chest`, the chest's FIXED tag,
// never replaced by an apitem). The Playback Bot is asked for ONE location, the start room's chest; the controller
// resolves it off the assembly report's `chestDoors`, the runtime walks to the chest's stance below it and opens it,
// the game reports the clear (`pendingCheck "<seq>|0|<tag>|…"`) and the panel's binding makes it the state
// manager's `locationCheck`. The row ENDS on that check. Room 1's chest is two goals from the start (the door, then
// the chest; ⚖ Q5 one goal per room) and is not walked.

const CHESTDOOR_PATH = './presets/seedling_generated_chestdoor/AP_1/AP_1_rules.json';
const CHESTDOOR_TARGET = `${GEN_START} - Chest`;
const CHESTDOOR_LOCATIONS = Object.freeze([GEN_APITEM, CHESTDOOR_TARGET, `${GEN_NEXT} - Chest`]);

const chestDoorWalk = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    // The bot panel is mounted BEFORE the rules load (procgenPlayer's synthetic start regionMove is how it learns
    // where it is), and reset: no earlier row's queue or manual target survives into this one.
    tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    const bot = (await tc.pollForValue(() => getBotPanel(), 'playback bot panel instance', 5000, 100))?.getBot?.() ?? null;
    tc.reportCondition(`[${runtime}] the playback bot is mounted`, !!bot);
    if (!bot) return;
    bot.reset?.();
    const up = await generatedPresetOn(tc, runtime, { presetPath: CHESTDOOR_PATH });
    if (!up) return;
    const { report } = up.panel.seedlingPlaybackSurface();
    const door = (report.chestDoors ?? []).find((c) => c.location === CHESTDOOR_TARGET) ?? null;
    tc.assertEqual(`[${runtime}] the assembly report lists both door chests, each its room's chest`,
        JSON.stringify([CHESTDOOR_TARGET, `${GEN_NEXT} - Chest`]), JSON.stringify((report.chestDoors ?? []).map((c) => c.location)));
    tc.reportCondition(`[${runtime}] ${CHESTDOOR_TARGET} is a door chest in level 0 (not an apitem)`,
        door?.room === 0 && !report.apitems.some((a) => a.location === CHESTDOOR_TARGET));
    if (!door) return;
    await tc.stateManager.pingWorker('before-walk', 5000);
    // ⛔ The row's own initial state: the fresh load checked NONE of this world's locations.
    const before = snapshotFacts(tc).checked;
    tc.assertEqual(`[${runtime}] no location of the chest-door world is checked before the walk`, '[]',
        JSON.stringify(CHESTDOOR_LOCATIONS.filter((l) => before.has(l))));
    const checksBefore = reportedChecks(up.win).length;

    bot.walkToLocation(CHESTDOOR_TARGET);
    const checked = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(CHESTDOOR_TARGET)
        || errorStatuses(bot).length > 0,
    `[${runtime}] the Playback Bot opened ${CHESTDOOR_TARGET} and its locationCheck reached the state manager`, 120000, 250);
    const controller = substrateRegistry.get('flash_seedling_gen')?.getPlaybackController?.() ?? null;
    tc.log(`[${runtime}] bot status "${bot.getStatus?.()}"; controller ${JSON.stringify({ status: controller?.status?.() ?? null,
        lastRefusal: controller?.lastRefusal ?? null, lastGoal: controller?.lastGoal ?? null })}`);
    tc.assertEqual(`[${runtime}] the bot's walk named no error`, '[]', JSON.stringify(errorStatuses(bot)));
    tc.assertEqual(`[${runtime}] the controller took the door chest as its goal (level, FIXED tag, a chest)`,
        JSON.stringify({ kind: 'location', level: door.room, tag: door.tag, entityType: 'chest', name: CHESTDOOR_TARGET }),
        JSON.stringify(controller?.lastGoal ?? null));
    await tc.stateManager.pingWorker('after-walk', 5000);
    const after = snapshotFacts(tc).checked;
    tc.assertEqual(`[${runtime}] ${CHESTDOOR_TARGET}'s locationCheck reached the state manager — and it ALONE`,
        JSON.stringify([CHESTDOOR_TARGET]), JSON.stringify(CHESTDOOR_LOCATIONS.filter((l) => after.has(l))));
    tc.reportCondition(`[${runtime}] the walk ended on the check`, !!checked && after.has(CHESTDOOR_TARGET));
    tc.assertEqual(`[${runtime}] the GAME reported the chest's own clear (level ${door.room}, tag ${door.tag})`,
        JSON.stringify([{ level: door.room, tag: door.tag }]),
        JSON.stringify(reportedChecks(up.win).slice(checksBefore).map(({ level, tag }) => ({ level, tag }))));
    tc.assertEqual(`[${runtime}] gameState is still in ${GEN_START} (the walk opened the chest, it took no door)`,
        GEN_START, readCurrentRegion());
    assertNoDeathNoHalt(tc, runtime, up.rt);
});

export const seedlingJsRuntimeGeneratedChestdoorChest = chestDoorWalk('js');
export const seedlingWasmRuntimeGeneratedChestdoorChest = chestDoorWalk('wasm');

for (const [id, runtime, fn] of [
    ['seedling-js-runtime-generated-chestdoor-chest', 'js', seedlingJsRuntimeGeneratedChestdoorChest],
    ['seedling-wasm-runtime-generated-chestdoor-chest', 'wasm', seedlingWasmRuntimeGeneratedChestdoorChest],
]) {
    registerTest({
        id,
        name: `Seedling (${runtime} runtime): the Playback Bot opens the door chest region_0_0 - Chest in seedling_generated_chestdoor`,
        description: `With flashPanel.runtime = ${runtime} on the committed seedling_generated_chestdoor preset, the `
            + 'Playback Bot is asked for the start room\'s DOOR CHEST (an AP location that stays a chest, its tag fixed): '
            + 'the generated rooms\' controller resolves it off the report\'s chestDoors, the game walks to the stance '
            + 'below it and opens it, and the row ends on its locationCheck in the state manager — that one location '
            + 'alone, the game\'s own clear of the chest\'s {level, tag}, no error status.',
        testFunction: fn,
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

/**
 * ⛓ SOLVER LIMIT OFF — the ROW's hold on the wasm engine's solver worker. The engine's solve service builds its worker
 * in THIS window (`new Worker(…, {name: 'seedling-js-solver'})`); while installed, each such worker is a REAL one whose
 * `started` passes through and nothing after it (it never answers). Every other worker (the state manager's) is built
 * as it always is. `restore()` puts the window's Worker back.
 */
function holdWasmSolverWorkers(win) {
    const RealWorker = win.Worker;
    const record = { wrapped: 0, started: 0, swallowed: 0, terminated: 0 };
    function HeldWorker(url, opts) {
        if (opts?.name !== 'seedling-js-solver') return new RealWorker(url, opts);
        const real = new RealWorker(url, opts);
        record.wrapped += 1;
        let dead = false;
        const self = { onmessage: null, onerror: null };
        real.onmessage = (event) => {
            if (dead) return;
            if (event.data?.type === 'started') { record.started += 1; self.onmessage?.(event); return; }
            record.swallowed += 1;
        };
        real.onerror = (event) => { if (!dead) self.onerror?.(event); };
        self.postMessage = (msg) => real.postMessage(msg);
        self.terminate = () => { dead = true; record.terminated += 1; real.terminate(); };
        return self;
    }
    win.Worker = HeldWorker;
    return { record, restore() { if (win.Worker === HeldWorker) win.Worker = RealWorker; } };
}

export const seedlingWasmRuntimeSolverStopButton = (tc) => withRuntimeRestored(tc, async () => {
    const previousLimits = await readSolverLimits();
    let hold = null;
    try {
        // ⛔ The row's own initial state: both limits at their defaults; a reset bot.
        await writeSolverLimits(SOLVER_LIMIT_DEFAULTS);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        const bot = (await tc.pollForValue(() => getBotPanel(), 'playback bot panel instance', 5000, 100))?.getBot?.() ?? null;
        tc.reportCondition('[wasm] the playback bot is mounted', !!bot);
        if (!bot) return;
        bot.reset?.();
        const up = await generatedPresetOn(tc, 'wasm', { presetPath: CHESTDOOR_PATH });
        if (!up) return;
        const row = solverRow(up.panel);
        tc.reportCondition('[wasm] the Solver section has the Stop button', !!row.stop);
        if (!row.stop) return;
        tc.assertEqual('[wasm] Stop is disabled while nothing is solving', true, row.stop.disabled);
        await tc.stateManager.pingWorker('before-walk', 5000);
        tc.assertEqual(`[wasm] ${CHESTDOOR_TARGET} is not checked before the walk`, false, snapshotFacts(tc).checked.has(CHESTDOOR_TARGET));
        hold = holdWasmSolverWorkers(window);
        bot.walkToLocation(CHESTDOOR_TARGET);
        const controller = () => substrateRegistry.get('flash_seedling_gen')?.getPlaybackController?.() ?? null;
        const enabled = await tc.pollForCondition(() => controller()?.solving === true && !row.stop.disabled,
            '[wasm] the engine is solving and the panel\'s Stop is ENABLED', 90000, 100);
        tc.log(`[wasm] held worker ${JSON.stringify(hold.record)}; controller ${JSON.stringify(controller()?.status?.() ?? null)}`);
        tc.reportCondition('[wasm] Stop is enabled while the wasm engine solves', !!enabled);
        if (!enabled) return;
        // ⛓ `solving` is true from the moment the worker is ASKED; on a busy machine its first message comes later, and a Stop
        //   pressed before it is the `1/0/1` this row was red with. The row presses Stop on a worker that runs.
        const started = await tc.pollForCondition(() => hold.record.started > 0, '[wasm] the solver worker has started', 30000, 50);
        tc.reportCondition('[wasm] the solver worker has started before Stop is pressed', !!started);
        if (!started) return;
        row.stop.click();
        const failed = await tc.pollForCondition(() => errorStatuses(bot).length > 0, '[wasm] Stop failed the walk', 10000, 100);
        const errors = errorStatuses(bot);
        tc.log(`[wasm] after Stop: ${JSON.stringify(errors)}; engine ${JSON.stringify(controller()?.status?.()?.wasm?.phase ?? null)}`);
        tc.reportCondition('[wasm] the walk FAILED after Stop', !!failed);
        tc.assertEqual('[wasm] the failure NAMES the stop', true,
            errors.some((e) => /the solve was stopped by the player on location in level 0 \(terminated; /.test(e)));
        tc.assertEqual('[wasm] the solver worker was TERMINATED (one wrapped, it started, it was terminated)', '1/1/1',
            `${hold.record.wrapped}/${hold.record.started}/${hold.record.terminated}`);
        tc.assertEqual('[wasm] the engine is idle: the room was released, not left frozen on the solve', 'idle',
            controller()?.status?.()?.wasm?.phase ?? null);
        const greyed = await tc.pollForCondition(() => row.stop.disabled, '[wasm] Stop greys out again', 3000, 50);
        tc.reportCondition('[wasm] Stop is disabled again once nothing is solving', !!greyed);
        // the next solve: a fresh worker, and the chest is opened
        // (no `bot.reset()` here: the bot keeps the region it learned at the load). ⚠ The bot's log keeps the Stop's
        // `error:` STATUS and appends each later walk note to it (`<status> — <note>`), so an `error:` line is not, by
        // itself, a new failure: the controller's own `lastRefusal` (cleared by each walkTo) is the witness.
        hold.restore();
        bot.walkToLocation(CHESTDOOR_TARGET);
        const checked = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(CHESTDOOR_TARGET)
            || (controller()?.lastRefusal ?? null) !== null,
        `[wasm] the next walk opened ${CHESTDOOR_TARGET}`, 120000, 250);
        tc.log(`[wasm] next walk: controller ${JSON.stringify({ lastRefusal: controller()?.lastRefusal ?? null, status: controller()?.status?.()?.wasm?.phase ?? null })}`);
        tc.assertEqual('[wasm] the next walk was refused by nothing (the controller\'s lastRefusal)', null, controller()?.lastRefusal ?? null);
        tc.reportCondition(`[wasm] the next solve worked: ${CHESTDOOR_TARGET}'s locationCheck reached the state manager`,
            !!checked && snapshotFacts(tc).checked.has(CHESTDOOR_TARGET));
        assertNoDeathNoHalt(tc, 'wasm', null);
    } finally {
        try { hold?.restore(); } catch { /* best effort */ }
        await writeSolverLimits(previousLimits);
    }
});

registerTest({
    id: 'seedling-wasm-runtime-solver-stop-button',
    name: 'Seedling (wasm runtime): the Flash panel\'s Stop terminates the engine\'s solve, the walk FAILS by name, and the next solve works',
    description: 'With flashPanel.runtime = wasm on the committed seedling_generated_chestdoor preset, both solver limits at '
        + 'their defaults: the Playback Bot walks to region_0_0 - Chest and the ROW keeps the engine\'s solve in flight (its '
        + 'solver worker starts and never answers). The Solver section\'s Stop is disabled, then enabled while the engine '
        + 'solves; pressing it stops the solve through the shared worker service (the worker is terminated) and the walk '
        + 'FAILS with "the solve was stopped by the player …"; the engine is idle (the room released) and Stop greys out. '
        + 'The next walk solves in a fresh worker and its locationCheck reaches the state manager.',
    testFunction: seedlingWasmRuntimeSolverStopButton,
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ The Flash (Ruffle) runtime has no feet: a Bot block's walkTo there is refused BY NAME, and loops turns the
 * refusal into its named stop (`loopState:botWalkFailed`, the controller's `lastRefusal` as its reason) instead of
 * a silent park. The Seedling SWF is not committed (`flashPanel/swf/README.md`), so the preset is loaded with its
 * `flash_panel.swf` naming the one that README describes: the panel takes the REAL Flash path (Ruffle fetched from
 * its CDN, the bridge adapter built) and never gets a game — which is all the refusal needs. Before the panel's
 * Flash path said `transport: 'flash'`, the surface read 'wasm' and the goal was HELD (no map, no engine) for 60 s.
 */
/**
 * ⛓ RUFFLE ON CANVAS, SETTLED IN ITS OWN ROW. In a seedling-js batch, the GPU context Ruffle's default `wgpu-webgl`
 * renderer creates (on top of the batch's WebGPU pages) left the top page with NO animation frames for 15–18 s, so
 * the NEXT row's rAF-driven Loops queue never parked (FRAME-STARVED; batch 7/10 at efed9765a9, 20/20 with this row
 * left out). Settling Ruffle inside this row alone did not help (10/20); the canvas renderer did (20/20). The row
 * needs the Flash PATH, not a renderer — no SWF ever plays. It also waits for Ruffle's SWF fetch (a 404) before its
 * restore tears the player down, so Ruffle's lifecycle and any stall it causes land HERE, asserted below.
 */
function watchResourceFetch(url) {
    let seen = false;
    let observer = null;
    try {
        observer = new PerformanceObserver((list) => {
            if (list.getEntries().some((e) => e.name === url)) seen = true;
        });
        observer.observe({ type: 'resource', buffered: true });
    } catch { /* no PerformanceObserver: the wait below just runs out */ }
    return { seen: () => seen, stop: () => observer?.disconnect() };
}

/** Resolves true once `count` animation frames have arrived, false after `timeoutMs` without them. */
function animationFramesFlow(count, timeoutMs) {
    return new Promise((resolve) => {
        let n = 0;
        let id = null;
        const timer = setTimeout(() => { if (id !== null) cancelAnimationFrame(id); resolve(false); }, timeoutMs);
        const frame = () => {
            if (++n >= count) { clearTimeout(timer); resolve(true); return; }
            id = requestAnimationFrame(frame);
        };
        id = requestAnimationFrame(frame);
    });
}

export async function seedlingFlashRuntimeLoopBotBlockNamesItsStop(tc) {
    const swfUrl = new URL(`./modules/flashPanel/swf/seedling_injected.swf`, location.href).href;
    const swfFetch = watchResourceFetch(swfUrl);
    const ruffle = (window.RufflePlayer ??= {});
    const hadConfig = Object.hasOwn(ruffle, 'config');
    const previousConfig = ruffle.config;
    ruffle.config = { ...(previousConfig ?? {}), preferredRenderer: 'canvas' };
    try {
        await withRuntimeRestored(tc, () => seedlingFlashRuntimeRowBody(tc, swfFetch));
    } finally {
        swfFetch.stop();
        if (hadConfig) ruffle.config = previousConfig;
        else delete ruffle.config;
    }
    tc.reportCondition('[flash] the page gets animation frames again after the Ruffle teardown',
        await animationFramesFlow(5, 30000));
    return tc.getOverallResult();
}

async function seedlingFlashRuntimeRowBody(tc, swfFetch) {
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    await settingsManager.updateSetting(RUNTIME_KEY, 'flash', { persist: false });
    const rulesJson = await (await fetch(ATLAS_LOCATION_PATH)).json();
    rulesJson.flash_panel['1'] = { ...rulesJson.flash_panel['1'], swf: 'seedling_injected.swf' };
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: `${ATLAS_LOCATION_PATH} (+swf)` });
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.adapter && p.adapter !== staleAdapter && p._initRuntime === 'flash' ? p : null;
    }, '[flash] the flash panel took the Flash path (a fresh bridge adapter)', 30000, 250);
    tc.assertEqual('[flash] the playback surface names the Flash runtime', 'flash', panel?.seedlingPlaybackSurface?.()?.transport ?? null);
    if (!panel) return;
    const at = await tc.pollForCondition(() => readCurrentRegion() === HOUSE_REGION, `[flash] gameState is in ${HOUSE_REGION}`, 15000, 200);
    tc.reportCondition(`[flash] gameState is in ${HOUSE_REGION} (the start hop)`, !!at);
    if (!at) return;

    const gs = getGameStateSingleton();
    gs.setLoopModeActive(true);
    gs.updatePath(MAZE_CHILD, HOUSE_EXIT, HOUSE_REGION);
    const block = loopBlockFor(HOUSE_REGION);
    tc.assertEqual('[flash] resolved the house\'s queue block', true, !!block);
    if (!block) return;
    loopStateSingleton.setBlockMode(HOUSE_REGION, block.instance, 'bot');
    gs.refillMana();
    const clockReads = getSeedlingPlayClock()?.stats.reads ?? null;
    const stopped = tc.waitForEvent('loopState:botWalkFailed', 15000).catch(() => null);
    const t0 = performance.now();
    loopStateSingleton.startProcessing();
    const stop = await stopped;
    const ms = performance.now() - t0;
    const controller = substrateRegistry.get('flash_seedling')?.getPlaybackController?.() ?? null;
    tc.log(`[flash] stop after ${ms.toFixed(0)} ms: ${JSON.stringify({ region: stop?.region ?? null, reason: stop?.reason ?? null })}`);
    tc.assertEqual('[flash] loops named its stop (loopState:botWalkFailed) for the house', HOUSE_REGION, stop?.region ?? null);
    tc.assertEqual('[flash] the stop carries the controller\'s lastRefusal', controller?.lastRefusal ?? '(none)', stop?.reason ?? null);
    tc.assertEqual('[flash] …which names the Flash runtime and the two runtimes that walk', true,
        /^flash_seedling regions are walked only on the Seedling JS or wasm runtime — the Flash Panel is running the flash runtime/
            .test(stop?.reason ?? ''));
    tc.assertEqual('[flash] the refusal was synchronous (no held goal, no 60 s give-up)', true, ms < 5000);
    tc.assertEqual('[flash] the park was dropped and the queue paused (not parked on the house)', 'null/false',
        `${loopStateSingleton.botSolverRegion?.() ?? null}/${loopStateSingleton.isProcessing}`);
    // ⛓ PLAY CLOCK — the Flash (Ruffle) runtime's game is never read for a clock (its SWF calls no setPlayClock).
    tc.assertEqual('[flash] the play clock read nothing on the Flash runtime (loop mode on)', clockReads,
        getSeedlingPlayClock()?.stats.reads ?? null);
    // ⛓ RUFFLE ON CANVAS, SETTLED IN ITS OWN ROW (above): its SWF fetch resolves before the restore.
    const settled = await tc.pollForCondition(() => swfFetch.seen(),
        '[flash] Ruffle\'s SWF fetch resolved before the runtime restore', 30000, 100);
    if (!settled) tc.log('[flash] Ruffle never fetched the SWF (its CDN script did not load?) — restoring anyway');
    // ⛓ RUFFLE PINNED (ruffleCdn.js): the loaded Ruffle is the measured version. Its `version` is
    // `<semver>+<build date>`. A Ruffle that never loaded stays a log above, not a red here.
    const ruffleVersion = window.RufflePlayer?.newest?.()?.version ?? null;
    tc.log(`[flash] Ruffle version: ${ruffleVersion}`);
    if (ruffleVersion !== null) {
        tc.assertEqual('[flash] the loaded Ruffle is the pinned version', RUFFLE_VERSION, ruffleVersion.split('+')[0]);
    }
}

registerTest({
    id: 'seedling-flash-runtime-loop-bot-block-names-its-stop',
    name: 'Seedling (Flash runtime): a Loops Bot block\'s walk is refused by name — a named stop, not a silent park',
    description: 'With flashPanel.runtime = flash (the Ruffle path; the SWF is not committed, so no game boots): loop '
        + 'mode on, the house block Bot. The flash_seedling controller refuses the walk synchronously, naming the Flash '
        + 'runtime, and loops publishes loopState:botWalkFailed carrying that lastRefusal; the park is dropped.',
    testFunction: restoresSavedQueues(seedlingFlashRuntimeLoopBotBlockNamesItsStop),
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/** The rock beside the start of the playthrough world: no weapon is held, so the solver finds no way to it. */
export const ROCK = Object.freeze({ region: 'level_0__r7c6', check: 'L0 flag 4: breakablerock@80,112 cleared' });

/** The Loops panel says what the solver's refusal means to the player (⚖ the maintainer 2026-12-26, be6a84b2), never its reason. */
const seedlingWasmLoopBotFindsNoWay = (tc) => withRuntimeRestored(tc, async () => {
    const up = await atlasPresetOn(tc, 'wasm', PLAYTHROUGH_PATH, ROCK.region, { rulesLoadMs: 60000 });
    if (!up) return;
    const gs = getGameStateSingleton();
    tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' });
    // The world names no costs: the panel shows no queue until the player takes the defaults, which turns Loop mode on. Asked
    // for by `loops:setLoopMode` first, Loops would wait for a sphere log this world lacks, and price the NEXT row's world.
    const start = await tc.pollForValue(() => {
        document.querySelector('#loop-ui-accept-defaults')?.click();
        const el = document.querySelector('#loop-ui-toggle-pause');
        return el && el.offsetParent !== null && !el.disabled && !document.querySelector('#loop-ui-accept-defaults') ? el : null;
    }, 'the Loops panel is there, and Start can be pressed', 10000, 100);
    tc.reportCondition('the Loops panel is there, and Start can be pressed', !!start);
    if (!start) return;
    loopStateSingleton.clearQueue();
    gs.addLocationCheck(ROCK.check, ROCK.region);
    const block = loopBlockFor(ROCK.region);
    tc.assertEqual('the start room has a queue block', true, !!block);
    if (!block) return;
    loopStateSingleton.setBlockMode(ROCK.region, block.instance, 'bot');
    let failed = null;
    const off = tc.eventBus.subscribe('loopState:botWalkFailed', (e) => { failed = e; }, 'tests');
    try {
        start.click();
        const banner = () => document.querySelector('#loop-state-banner');
        const ended = await tc.pollForCondition(() => failed !== null && banner()?.style.display !== 'none', 'the Bot gives up, and Loops says so', 60000, 100);
        tc.reportCondition('the Bot gives up, and Loops says so', !!ended);
        tc.log(`the solver's reason: ${failed?.reason ?? '(none)'}`);
        tc.assertEqual('the line', `The queue stopped: the Bot could not finish "Check ${ROCK.check}" in ${ROCK.region}. It found no way. You may need an item first. You can also try it yourself: choose Manual in its block. Press Resume to try again.`,
            banner()?.textContent);
        tc.assertEqual('the block offers Manual', true, [...document.querySelectorAll('input[type=radio][value=manual]')].some((el) => el.offsetParent !== null));
    } finally { off?.(); }
    await tc.stateManager.pingWorker('after-stop', 5000);
    tc.assertEqual('the rock still stands', false, snapshotFacts(tc).checked.has(ROCK.check));
    assertNoDeathNoHalt(tc, 'wasm', up.rt);
});

registerTest({
    id: 'seedling-wasm-runtime-loop-bot-finds-no-way',
    name: 'Seedling (wasm runtime): a Loops Bot block whose solver finds no way says so in plain words',
    description: 'seedling_playthrough on the wasm game, no weapon held: a Bot block is sent to the breakable rock of the start room. '
        + 'The solver declines, and the Loops panel says that the Bot found no way and that Manual is there, without the solver\'s reason.',
    testFunction: restoresSavedQueues(seedlingWasmLoopBotFindsNoWay),
    category: seedlingRuntimeCategory('seedling-wasm-runtime-loop-bot-finds-no-way'),
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ PLAY CLOCK: the game's own seconds drain mana (⚖ "Drain play time too") ─────────────────────────────────
//
// flash_seedling declares `loopSupport.playClock`; `seedlingPlayClock.js` reports `Game.time` (wasm) / the model's
// steps (JS) as `substrate:playClock`, and Loops charges the parked region per GAME second. Two rows per runtime, each
// on its own load:
//   DRAIN + STOP (a Bot block) — every solve is HELD `PLAY_CLOCK_HOLD_MS` (`holdSolveWorker`, the row's own seam): the
//      JS page holds the room while a solve is in flight, the wasm engine freezes it (`botHold`). While the clock is
//      stopped nothing is charged; while it runs, the house is charged its drain price per game second reported.
//   MANA OUT (a MANUAL block, nobody at the keys) — the pool is cut to half a second's drain once the park is up; the
//      idle game's clock runs, its first whole second runs the pool out, and the loop ends (`loopState:loopReset`;
//      auto-restart off: the queue stops). ⚠ Not a Bot block: measured, the JS bot reaches the chest (price 10) in
//      under one game second, so a Bot walk's own price, not the drain, would empty a pool that small.

const PLAY_CLOCK_HOLD_MS = 3000;

/** Hold every solve of this row's runtime `holdMs` (a real worker, its answer delayed). Returns `{record, restore}`. */
function holdSolvesOn(runtime, up, holdMs) {
    if (runtime === 'js') return holdSolveWorker(up.win, up.rt.playback.solveService, { answer: true, holdMs });
    // The wasm engine's service builds its worker off the HOST's `Worker` (lazily); one built earlier is dropped.
    const engineService = () => substrateRegistry.get('flash_seedling')?.getPlaybackController?.()?.wasmSolveService?.() ?? null;
    const hold = holdSolveWorker(window, engineService() ?? { stats: { live: false }, dispose() {} }, { answer: true, holdMs });
    return {
        record: hold.record,
        restore() {
            hold.restore();
            // A service built DURING the hold holds a wrapped worker: drop it, so later rows solve unheld.
            const svc = engineService();
            if (svc?.stats?.live) svc.dispose();
        },
    };
}

/**
 * The clock's STOPPED windows for `region`: a `running: false` report up to the next clock report (or the end of the
 * log). `timeCharged` = the game seconds Loops charged AS TIME inside the window (`loopState._gameClockCharged`, read
 * after each event's dispatch — the stop's own settle is already in the stop entry's reading). A queued action that
 * completes in the window (the game resumed and crossed before the next read) moves mana, never that counter, so
 * `spent` is reported for the record and only `timeCharged` is the check.
 */
function stoppedWindows(log, region) {
    const out = [];
    log.forEach((e, i) => {
        if (e.kind !== 'clock' || e.region !== region || e.running !== false) return;
        const j = log.findIndex((f, k) => k > i && f.kind === 'clock');
        const end = j < 0 ? null : log[j];
        const inside = log.slice(i + 1, j < 0 ? log.length : j);
        const base = e.charged?.region === region ? e.charged.seconds : 0;
        const charged = inside.filter((f) => f.charged?.region === region).map((f) => f.charged.seconds - base);
        out.push({ ms: end ? Math.round(end.at - e.at) : null, seconds: e.gameSeconds, resumed: end?.region === region && end.running === true,
            timeCharged: Math.max(0, ...charged),
            spent: inside.filter((f) => f.kind === 'spend' && f.region === region).reduce((a, f) => a + f.mana, 0) });
    });
    return out;
}

const loopPlayClockDrains = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    const up = await atlasPresetOn(tc, runtime, ATLAS_LOCATION_PATH, HOUSE_REGION);
    if (!up) return;
    tc.assertEqual(`[${runtime}] the play clock reporter is up (flashPanel)`, true, !!getSeedlingPlayClock());
    const hold = holdSolvesOn(runtime, up, PLAY_CLOCK_HOLD_MS);
    let r = null;
    try {
        r = await seedlingLoopBotQueue(tc, runtime, [
            { check: CHEST_LOCATION, region: HOUSE_REGION },
            { exit: HOUSE_EXIT, from: HOUSE_REGION, to: MAZE_CHILD },
        ]);
    } finally {
        hold.restore();
    }
    if (!r) return;
    tc.log(`[${runtime}] hold ${JSON.stringify(hold.record)}`);
    tc.assertEqual(`[${runtime}] the row's hold took the solves (a real worker, answers delayed ${PLAY_CLOCK_HOLD_MS} ms)`,
        true, hold.record.wrapped > 0 && hold.record.started > 0 && hold.record.delivered > 0);
    // ⛓ FOLDED from loop-bot-block-walks-atlas-room (the same queue on the same preset): the walk's own witnesses.
    await tc.stateManager.pingWorker('after-loop', 5000);
    tc.assertEqual(`[${runtime}] the Bot block walked to the chest: the game's own check reached the state manager`, true,
        snapshotFacts(tc).checked.has(CHEST_LOCATION));
    tc.assertEqual(`[${runtime}] the controller took the chest, then the house door`,
        JSON.stringify([`location:${CHEST_LOCATION}`, `exit:${HOUSE_EXIT}`]), JSON.stringify(r.goals));
    tc.assertEqual(`[${runtime}] the game took the house door itself (a pendingExit from level 86)`, true,
        reportedExits(up.win).some((e) => e.fromLevel === 86 && e.type === 'teleporter'));
    tc.assertEqual(`[${runtime}] gameState moved into the maze child`, MAZE_CHILD, readCurrentRegion());
    assertLoopEndedOnItsOwn(tc, runtime, r);
    const charged = assertSeedlingCharged(tc, runtime, r, [HOUSE_REGION]);
    tc.assertEqual(`[${runtime}] mana FELL with the game's seconds: ${charged[HOUSE_REGION].drain} for `
        + `${charged[HOUSE_REGION].seconds.toFixed(2)} game seconds`, true, charged[HOUSE_REGION].drain > 0 && charged[HOUSE_REGION].seconds >= 1);
    const house = r.log.filter((e) => e.kind === 'clock' && e.region === HOUSE_REGION).map((e) => e.gameSeconds);
    tc.assertEqual(`[${runtime}] the house's gameSeconds never went back`, true, house.every((g, i) => i === 0 || g >= house[i - 1]));
    const windows = stoppedWindows(r.log, HOUSE_REGION);
    tc.log(`[${runtime}] stopped windows: ${JSON.stringify(windows)}`);
    const held = windows.filter((w) => w.ms !== null && w.ms >= PLAY_CLOCK_HOLD_MS / 2);
    tc.assertEqual(`[${runtime}] the clock was reported STOPPED for a held solve (a window ≥ ${PLAY_CLOCK_HOLD_MS / 2} ms)`, true, held.length > 0);
    tc.assertEqual(`[${runtime}] …and resumed after it`, true, held.some((w) => w.resumed));
    tc.assertEqual(`[${runtime}] no TIME was charged while the clock was stopped (Loops' charged game seconds never moved in a window)`,
        '0', String(windows.reduce((a, w) => a + w.timeCharged, 0)));
    assertNoDeathNoHalt(tc, runtime, up.rt);
});

const loopPlayClockManaOut = (runtime) => async (tc) => {
    const restart = loopStateSingleton.autoRestartQueue;
    const log = [];
    const onSpend = (e) => log.push({ kind: 'spend', at: performance.now(), region: e?.region ?? null, mana: e?.mana ?? null });
    const onClock = (e) => log.push({ kind: 'clock', at: performance.now(), region: e?.region ?? null,
        running: e?.running ?? null, gameSeconds: e?.stats?.gameSeconds ?? null });
    try {
        return await withRuntimeRestored(tc, async () => {
            const up = await atlasPresetOn(tc, runtime, ATLAS_LOCATION_PATH, HOUSE_REGION);
            if (!up) return;
            const gs = getGameStateSingleton();
            loopStateSingleton.autoRestartQueue = false;
            gs.setLoopModeActive(true);
            const on = await tc.pollForCondition(() => gs.isLoopModeActive === true, `[${runtime}] loop mode on`, 5000, 100);
            tc.reportCondition(`[${runtime}] loop mode on`, !!on);
            if (!on) return;
            gs.addLocationCheck(CHEST_LOCATION, HOUSE_REGION);
            const block = loopBlockFor(HOUSE_REGION);
            tc.assertEqual(`[${runtime}] resolved the house's queue block`, true, !!block);
            if (!block) return;
            loopStateSingleton.setBlockMode(HOUSE_REGION, block.instance, 'manual');
            tc.eventBus.subscribe('loops:manaSpent', onSpend);
            tc.eventBus.subscribe(PLAY_CLOCK_EVENT, onClock);
            gs.refillMana();
            loopStateSingleton.startProcessing();
            const parked = await tc.pollForCondition(() => loopStateSingleton.livePlayRegion?.() === HOUSE_REGION,
                `[${runtime}] the house's MANUAL block parked (live play)`, 15000, 20);
            tc.reportCondition(`[${runtime}] the house's manual block parked (live play, nobody at the keys)`, !!parked);
            if (!parked) return;
            const price = loopStateSingleton._calculateActionCost({ type: 'timeDrain', sourceRegion: HOUSE_REGION });
            const cut = { price, to: price / 2, at: performance.now() };
            const reset = tc.waitForEvent('loopState:loopReset', 30000).catch(() => null);
            gs.deductMana(gs.getCurrentMana() - cut.to);
            const ended = await reset;
            await tc.stateManager.pingWorker('after-mana-out', 5000);
            const after = log.filter((e) => e.at >= cut.at);
            const spends = after.filter((e) => e.kind === 'spend');
            const ran = after.filter((e) => e.kind === 'clock' && e.region === HOUSE_REGION && e.running === true);
            tc.log(`[${runtime}] cut ${JSON.stringify(cut)}; after it: ${JSON.stringify(after)}`);
            tc.assertEqual(`[${runtime}] the drain price is positive (${price})`, true, price > 0);
            tc.assertEqual(`[${runtime}] running mana out ENDED the loop (loopState:loopReset)`, true, !!ended);
            tc.assertEqual(`[${runtime}] …the pool was run out by the house's DRAIN alone (whole drain-priced seconds, nothing queued completed)`,
                true, spends.length > 0 && spends.every((e) => e.region === HOUSE_REGION
                    && Math.abs(e.mana / price - Math.round(e.mana / price)) < 1e-6)
                    && spends.reduce((a, e) => a + e.mana, 0) >= cut.to - 1e-6);
            tc.assertEqual(`[${runtime}] …while the game's clock RAN (a running report for the house)`, true, ran.length > 0);
            tc.assertEqual(`[${runtime}] the chest was not checked (nobody walked to it)`, false, snapshotFacts(tc).checked.has(CHEST_LOCATION));
            tc.assertEqual(`[${runtime}] the reset refilled the pool and stopped the queue (no auto-restart)`,
                `${gs.maxMana}/false`, `${gs.getCurrentMana()}/${loopStateSingleton.isProcessing}`);
            assertNoDeathNoHalt(tc, runtime, up.rt);
        });
    } finally {
        tc.eventBus.unsubscribe?.('loops:manaSpent', onSpend);
        tc.eventBus.unsubscribe?.(PLAY_CLOCK_EVENT, onClock);
        loopStateSingleton.autoRestartQueue = restart;
    }
};

export const seedlingJsRuntimeLoopPlayClockDrains = loopPlayClockDrains('js');
export const seedlingWasmRuntimeLoopPlayClockDrains = loopPlayClockDrains('wasm');
export const seedlingJsRuntimeLoopPlayClockManaOut = loopPlayClockManaOut('js');
export const seedlingWasmRuntimeLoopPlayClockManaOut = loopPlayClockManaOut('wasm');

const PLAY_CLOCK_DESCRIPTION = (runtime) => `With flashPanel.runtime = ${runtime} on seedling_atlas_location, loop mode on and `
    + 'the house\'s block Bot (⚖ "Drain play time too"), every solve held 3 s by the row: the reported clock stops for '
    + 'the hold and nothing is charged; the house is charged its drain price per GAME second reported (substrate:playClock), '
    + 'each queued action its own price; the game\'s own chest check reaches the state manager, the controller takes the chest then '
    + 'the house door, the game reports the door (a level-86 pendingExit) and gameState lands in the maze child; the queue ends on its own.';
const MANA_OUT_DESCRIPTION = (runtime) => `With flashPanel.runtime = ${runtime} on seedling_atlas_location, loop mode on and `
    + 'the house\'s block MANUAL with nobody at the keys: the pool cut to half a second\'s drain once parked — the idle '
    + 'game\'s clock runs, its first whole second runs the pool out by the drain alone, and the loop ends '
    + '(loopState:loopReset, auto-restart off).';

for (const [id, name, fn, description] of [
    ['seedling-js-runtime-loop-play-clock-drains-mana',
        'Seedling JS runtime: a Loops Bot block is charged per GAME second (a stopped clock is free)',
        seedlingJsRuntimeLoopPlayClockDrains, PLAY_CLOCK_DESCRIPTION('js')],
    ['seedling-wasm-runtime-loop-play-clock-drains-mana',
        'Seedling (wasm runtime): a Loops Bot block is charged per GAME second (a stopped clock is free)',
        seedlingWasmRuntimeLoopPlayClockDrains, PLAY_CLOCK_DESCRIPTION('wasm')],
    ['seedling-js-runtime-loop-play-clock-mana-out',
        'Seedling JS runtime: the game\'s clock runs the mana out and the loop ends',
        seedlingJsRuntimeLoopPlayClockManaOut, MANA_OUT_DESCRIPTION('js')],
    ['seedling-wasm-runtime-loop-play-clock-mana-out',
        'Seedling (wasm runtime): the game\'s clock runs the mana out and the loop ends',
        seedlingWasmRuntimeLoopPlayClockManaOut, MANA_OUT_DESCRIPTION('wasm')],
]) {
    registerTest({
        id, name, description,
        testFunction: restoresSavedQueues(fn),
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

const LOOP_CROSS_DESCRIPTION = (runtime) => `With flashPanel.runtime = ${runtime} on seedling_atlas, loop mode on and every `
    + 'Seedling block set to Bot (the sword granted through the AP item path, removed after): the owl\'s-nest stairs, the '
    + 'descent into the dungeon, then the sword-gated LOGICAL link to its far sub-region (credited by the region binding, '
    + 'its user:regionMove on the next turn) — each resuming its park; the queue ends on its own; one charge per action, plus the play clock\'s drain.';

for (const [id, name, fn, description] of [
    ['seedling-js-runtime-loop-bot-blocks-cross-atlas-rooms',
        'Seedling JS runtime: Loops Bot blocks cross real atlas rooms and a logical link',
        seedlingJsRuntimeLoopBotBlocksCrossAtlasRooms, LOOP_CROSS_DESCRIPTION('js')],
    ['seedling-wasm-runtime-loop-bot-blocks-cross-atlas-rooms',
        'Seedling (wasm runtime): Loops Bot blocks cross real atlas rooms and a logical link',
        seedlingWasmRuntimeLoopBotBlocksCrossAtlasRooms, LOOP_CROSS_DESCRIPTION('wasm')],
]) {
    registerTest({
        id, name, description,
        testFunction: restoresSavedQueues(fn),
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ⛓ region-tiles-solver-path — the wasm solver-routes row (its body is at the end of this file) is REGISTERED HERE, right
// after the cross-atlas row, for the reason given below: it ends on an atlas preset's panel, and measured in CI at
// 1a7472b10b, registered last it ran just before the lab-apworld door-set rows and left both red.
registerTest({
    id: 'seedling-wasm-solver-routes-on-tiles',
    name: 'Seedling (wasm runtime): the wasm engine\'s solver routes reach the Region Map tiles',
    description: 'Runtime wasm, seedling_atlas_location, the Region Map open: the Playback Bot walks in the house (the '
        + 'chest, then the door if the first solve was unheard — the engine builds its service lazily); the route store '
        + 'holds a FINAL route on the house\'s level, and the Region Map draws it on the house cell only.',
    testFunction: seedlingWasmSolverRoutesOnTiles,
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ SOLVE AHEAD (slice seedling-solve-ahead) — registered HERE, beside the wasm routes row and for its reason: each ends on
// seedling_atlas's panel, and registered last a row like it ran just before the lab-apworld door-set rows (both red).
const solveAheadName = (runtime, forceMismatch) => `Seedling (${runtime} runtime): the solver solves ahead along the bot's route — `
    + (forceMismatch ? 'a forced mismatch solves live' : 'an exact arrival adopts');
const solveAheadDescription = (runtime, forceMismatch) => `Runtime ${runtime}, seedling_atlas: the player is walked into the dungeon `
    + '(dungeon1_room1__r0c4), then the Playback Bot plays its sphere queue (the house chest): its plan is the dungeon stairs → '
    + 'the owl\'s-nest stairs → the house door → the chest, and the runtime\'s ahead chain solves the rooms after the first from '
    + (forceMismatch
        ? 'predicted arrivals. A Progressive Sword delivered mid-route (an AP delivery the prediction cannot know) makes the next '
            + 'room\'s request differ: seedlingSolve:ahead says `mismatch` with the fields, that room solves live, and the bot still '
            + 'checks the chest.'
        : 'predicted arrivals; an arrival that equals its prediction ADOPTS the pre-solved plan (seedlingSolve:ahead `adopted`, no '
            + 'live solve of that room), and the bot checks the chest. The adopt rate and every mismatch field are logged.');
registerTest({
    id: 'seedling-js-solve-ahead-adopt',
    name: solveAheadName('js', false),
    description: solveAheadDescription('js', false),
    testFunction: seedlingSolveAheadRow('js', { forceMismatch: false }),
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});
registerTest({
    id: 'seedling-js-solve-ahead-mismatch',
    name: solveAheadName('js', true),
    description: solveAheadDescription('js', true),
    testFunction: seedlingSolveAheadRow('js', { forceMismatch: true }),
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});
registerTest({
    id: 'seedling-wasm-solve-ahead-adopt',
    name: solveAheadName('wasm', false),
    description: solveAheadDescription('wasm', false),
    testFunction: seedlingSolveAheadRow('wasm', { forceMismatch: false }),
    category: 'Seedling wasm solve ahead', // manual batch seedling-wasm-solve-ahead (⚖ the maintainer 2026-12-02: nightly)
    enabled: false, // off by default — runs only in the test-substrates mode
});
registerTest({
    id: 'seedling-wasm-solve-ahead-mismatch',
    name: solveAheadName('wasm', true),
    description: solveAheadDescription('wasm', true),
    testFunction: seedlingSolveAheadRow('wasm', { forceMismatch: true }),
    category: 'Seedling wasm solve ahead', // manual batch seedling-wasm-solve-ahead (⚖ the maintainer 2026-12-02: nightly)
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ seedling-p4h-capability-plumbing — the p4h model-build row (its body is beside the p4h smoke row, below) is
 * REGISTERED HERE, right after the cross-atlas row, on purpose: like that row it ends on `atlasPresetOn(ATLAS_PATH)`'s
 * panel, and measured, a row that does leaves the lab-apworld door-set rows red when it runs JUST BEFORE them
 * (`…door-set-starts-no-game`: "the Flash panel answered this load" STUCK — the cross-atlas row does it too, locally
 * at df7e0374b8). Registered here, the rows that already follow the cross-atlas row follow it as well.
 */
registerTest({
    id: 'seedling-wasm-runtime-p4h-model-build',
    name: 'Seedling wasm: the panel tells the model which build runs (p4h: boss draws; the p4g control: none)',
    description: 'seedling-p4h-capability-plumbing: the atlas preset booted on p4h (the default since P2; its flash_panel.wasm '
        + 'rewritten) and then on the p4g control; each time the surface\'s modelCapabilities is the build\'s '
        + 'manifest row and the controller\'s wasm playback engine answers modelBuild() = that list with bossDraws true on '
        + 'p4h, false on p4g.',
    testFunction: seedlingWasmP4hModelBuild,
    category: seedlingRuntimeCategory('seedling-wasm-runtime-p4h-model-build'),
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G6 — the effects switch in a real browser: `jsRuntime.html?graphics=seedling` (room mode; lights and
 * effects ON by default under a stack) mounted STANDALONE in the row's own iframe and driven through its own
 * `__swfBridge`: to `Game(61, 104, 144)` (Dungeon 6's rain), where `set({ effects: 'off' })` LIVE leaves no drop
 * alive and no drop op drawn; then to `Game(76, 152, 92)` (the lava room), where the lava glow's `solidBmp` edges are
 * drawn with the effects ON and gone with them OFF (fewer night ops, the room still darkened); and back ON. No panel,
 * preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeGraphicsEffectsSwitch(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const enter = (args) => win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args }]);
        tc.assertEqual('the effects are ON by default under a stack (rain + lava glow)', 'on/true/rain,lavaGlow',
            `${g.effectsSwitch.setting}/${g.effectsSwitch.on}/${g.effectsSwitch.families.join(',')}`);
        const drops = (e) => (e?.ops ?? []).filter((o) => o.key === 'seedling:fx/droplet').length;
        enter([61, 104, 144]);
        const rain = await tc.pollForValue(() => (rt.run?.level === 61 && drops(g.effects) > 0 ? g.effects : null),
            'the page drew level 61\'s rain', 15000, 100);
        tc.log(`rain ON: ${rain?.droplets} drop(s) alive, ${drops(rain)} drawn`);
        tc.reportCondition('effects ON: the rain is drawn', !!rain);
        await g.set({ effects: 'off' });
        const dry = await tc.pollForValue(() => (g.effects && g.effects.droplets === 0 && drops(g.effects) === 0 ? g.frames : null),
            'the switch stopped the rain live', 5000, 50);
        tc.reportCondition('effects OFF (live): no drop alive, none drawn', !!dry);
        await tc.pollForCondition(() => g.frames >= (dry ?? 0) + 30, 'thirty more paints with the effects off', 5000, 50);
        tc.assertEqual('effects OFF: still no drop after thirty paints', '0/0', `${g.effects?.droplets}/${drops(g.effects)}`);
        await g.set({ effects: 'on' });
        enter([76, 152, 92]);
        const glow = await tc.pollForValue(() => (rt.run?.level === 76 && g.lights.solid > 0 && g.lights.paints > 2 ? g.lights : null),
            'the page drew level 76\'s lava glow (its solidBmp edges)', 15000, 100);
        tc.log(`lava ON: ${JSON.stringify(glow)}`);
        tc.reportCondition('effects ON: the lava glow is drawn', !!glow);
        await g.set({ effects: 'off' });
        const dark = await tc.pollForValue(() => (g.lights.solid === 0 && g.lights.alpha > 0 ? g.lights : null),
            'the switch removed the lava glow live', 5000, 50);
        tc.log(`lava OFF: ${JSON.stringify(dark)}`);
        tc.assertEqual('effects OFF: no lava edge, fewer night ops, the room still darkened', 'true/true',
            `${!!dark && dark.ops < glow.ops}/${(dark?.alpha ?? 0) > 0}`);
        await g.set({ effects: 'on' });
        const back = await tc.pollForValue(() => (g.lights.solid > 0 ? g.lights : null), 'the lava glow came back on live', 5000, 50);
        tc.reportCondition('the effects switched back on live', !!back);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 76 and did not halt', '76/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-effects-switch',
    name: 'Seedling JS runtime: the effects switch (rain, lava glow) in the original graphics (G6)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe and drives it through its own '
        + '__swfBridge: at level 61 the rain is drawn with the effects ON and stops LIVE with them OFF; at level 76 the lava '
        + 'glow\'s edges are drawn ON and gone OFF (the room still darkened); back ON; every sheet decodes, no console error. '
        + 'Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsEffectsSwitch,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ EVENT GOALS (slice `seedling-js-event-goals`): the JS runtime walks a saved-obstacle EVENT to its flag ──

/**
 * L16's rope (`flag:L16:0`, `rope@32,16` — the break leg the walk-order probe's J stalled on, `level_36 →
 * level_16__r1c1`): on `seedling_playthrough` (the preset whose rules carry the event), runtime js + the solver mode
 * ON, the sword granted through the AP item path (removed after), the page teleported to the event's side region's
 * own arrival spawn. The Playback Bot asks for the event location BY NAME (`_publishWalkTo`, its break step's own
 * call), the controller maps it (`atlasEventGoal`), the page walks the solver's `clear-tag`, and the leg completes
 * on the GAME's flag: `{16,0}` in `persistence_cleared`, reported once as `pendingCheck <seq>|16|0|0`, collected by
 * the event collector as a LOCAL check of the event location. The row sets its own state: the preset load is a
 * fresh game (the flag is asserted unset first).
 */
const ROPE_EVENT = Object.freeze({ eventId: 'flag:L16:0', side: 'level_16__r1c1', flag: { level: 16, tag: 0 } });

/**
 * `botOnSeedlingPreset`'s steps (the bot mounted first, the PRODUCTION load path, a fresh adapter on the js transport)
 * for a preset whose rules load outlives that helper's 8 s wait: `seedling_playthrough` (measured: no
 * `stateManager:rulesLoaded` inside 8 s on the box). Appended, not a parameter of the shared helper.
 */
export async function botOnLargeSeedlingPreset(tc, presetPath, { rulesLoadMs = 60000, editRules = null } = {}) {
    tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
    const botPanel = await tc.pollForValue(() => getBotPanel(), 'playback bot panel instance', 5000, 100);
    const bot = botPanel?.getBot?.() ?? null;
    tc.reportCondition('the playback bot is mounted', !!bot);
    if (!bot) return null;
    bot.reset?.();
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
    tc.log(`runtime = js (session override); loading ${presetPath}…`);
    const rulesJson = await (await fetch(presetPath)).json();
    editRules?.(rulesJson);
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', rulesLoadMs);
    tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: presetPath });
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 10000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === 'js' && p.adapter && p.adapter !== staleAdapter && p._initRuntime === 'js' ? p : null;
    }, 'the flash panel mounted the js transport (a fresh adapter)', 30000, 250);
    tc.assertEqual('the panel is on the js transport', 'js', panel?.transport ?? null);
    return panel ? { bot, panel } : null;
}

export async function seedlingJsRuntimeSolverCutsRopeEvent(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    let granted = false;
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const ready = await botOnLargeSeedlingPreset(tc, PLAYTHROUGH_PATH);
        if (!ready) return tc.getOverallResult();
        const { bot, panel } = ready;
        const rules = await (await fetch(new URL(PLAYTHROUGH_PATH, document.baseURI).href)).json();
        const pl = rules.preset_sidecars?.['1']?.[ROPE_EVENT.side]?.playable_payload ?? null;
        const spawn = pl?.exits?.find((e) => e.entrance_spawn)?.entrance_spawn ?? null;
        tc.reportCondition(`seedling_playthrough has region ${ROPE_EVENT.side} with an arrival spawn`, !!spawn);
        if (!spawn) return tc.getOverallResult();
        const bound = await tc.pollForValue(() => (panel._apLoadResult && panel.seedlingPlaybackSurface()?.atlas ? panel : null),
            'the panel finished its AP load and holds the name → goal map', 30000, 250);
        tc.reportCondition('the panel\'s AP load finished', !!bound);
        const event = (panel.seedlingPlaybackSurface()?.atlas?.events ?? []).find((e) => e.eventId === ROPE_EVENT.eventId) ?? null;
        tc.reportCondition(`the map carries the event ${ROPE_EVENT.eventId}`, !!event);
        if (!bound || !event) return tc.getOverallResult();
        rt = await tc.pollForValue(() => {
            const r = frameOf(panel)?.__seedlingJsRuntime ?? null;
            return r?.run && r.vanilla ? r : null;
        }, 'the JS runtime page is running a room of the vanilla map', 15000, 200);
        tc.reportCondition('the JS page runs the vanilla map', !!rt);
        if (!rt) return tc.getOverallResult();
        const win = frameOf(panel);
        const flagSet = () => (JSON.parse(rt.game.botStatus()).persistence_cleared ?? [])
            .some((c) => c.level === ROPE_EVENT.flag.level && c.tag === ROPE_EVENT.flag.tag);
        tc.assertEqual('fresh game: the flag {16,0} is unset and the event location unchecked', 'false/false',
            `${flagSet()}/${snapshotFacts(tc).checked.has(event.location)}`);
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        await tc.stateManager.addItemToInventory('Progressive Sword', 1);
        granted = true;
        await tc.stateManager.pingWorker('after-item-grant', 5000);
        const armed = await tc.pollForCondition(() => rt.flags?.hasSword === true,
            'the host delivered the sword to the page (Main.hasSword)', 10000, 100);
        tc.reportCondition('the page holds the sword', !!armed);
        if (!armed) return tc.getOverallResult();
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === pl.level && rt.flags?.hasSword === true,
            `the page is in level ${pl.level} with the sword`, 10000, 100);
        // (A host teleport is no crossing: the region binding does not follow it, and an event resolves BY NAME.)
        tc.log(`the bot's region: ${bot.getCurrentRegion?.() ?? '?'}`);
        tc.reportCondition(`teleported into level ${pl.level}`, !!there);
        if (!there) return tc.getOverallResult();

        const checksBefore = reportedChecks(win).length;
        const collectedBefore = getSeedlingRegionGlue()?.stats?.eventsCollected ?? 0;
        bot._publishWalkTo({ kind: 'location', name: event.location });
        const accepted = await tc.pollForCondition(() => rt.playback.goal?.event?.tag?.level === ROPE_EVENT.flag.level,
            'the page took the event goal (it used to refuse it: "walked on the wasm runtime")', 10000, 100);
        tc.assertEqual('the page accepted the EVENT goal', true, !!accepted);
        if (!accepted) {
            tc.log(`controller refusal: ${JSON.stringify(bot._resolveController?.()?.lastRefusal ?? null)}`, 'error');
            return tc.getOverallResult();
        }
        const s = await settledSolverWalk(tc, rt, 90000);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE', 'done', rt.playback.state);
        tc.assertEqual('… on the game\'s own flag {16,0} (persistence_cleared)', true, flagSet());
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0',
            `${s.solves}/${s.declines}/${s.refutations}`);
        tc.assertEqual('the solver goal was clear-tag {16,0} rope@32,16', 'clear-tag|16|0|rope@32,16',
            `${s.lastSolve?.goal?.kind}|${s.lastSolve?.goal?.tag?.level}|${s.lastSolve?.goal?.tag?.tag}|${s.lastSolve?.goal?.obstacle}`);
        tc.assertEqual('the flag\'s clear was reported once as pendingCheck <seq>|16|0|0', 1,
            reportedChecks(win).slice(checksBefore).filter((c) => c.level === 16 && c.tag === 0).length);
        const collected = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(event.location),
            `the event collector collected "${event.location}" (a LOCAL check)`, 10000, 100);
        tc.assertEqual('the event location is checked in the state manager', true, !!collected);
        tc.assertEqual('… by the glue\'s event collector, once', 1,
            (getSeedlingRegionGlue()?.stats?.eventsCollected ?? 0) - collectedBefore);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-cuts-rope-event',
    name: 'Seedling JS runtime: the solver mode walks a saved-obstacle EVENT to its flag (L16\'s rope, clear-tag)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_playthrough: the sword is granted '
        + 'through the AP item path (removed after), the page teleported to level_16__r1c1\'s arrival, and the Playback '
        + 'Bot asks for "L16 flag 0: rope@32,16 cleared" by name. The page walks the solver\'s clear-tag (it used to '
        + 'refuse every event: "walked on the wasm runtime"), and the leg completes on the game\'s own flag {16,0}: '
        + 'persistence_cleared, one pendingCheck <seq>|16|0|0, and the event collector\'s LOCAL check of the location. '
        + '0 HALT, no refutation.',
    testFunction: seedlingJsRuntimeSolverCutsRopeEvent,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ hammer-firewand (⚖ the maintainer 2026-12-30: the switches ON) — a pole lit with the GHOST SWORD's swing: level 63, entered
 * from level 61's stairs, out by its stairs to level 65. A dark trap stands on the way; the light of the pole beside it kills it.
 */
const POLE_ROOM = Object.freeze({ level: 63, from: 61, enter: { x: 16, y: 208 }, stairs: { x: 32, y: 304 }, to: 65,
    // AP items: together they make the host deliver the Ghost Sword, as for a player (a flag written by hand is taken back)
    items: Object.freeze(['Progressive Sword', 'Ghost Spear', 'Ghost Sword Fusion']) });

export async function seedlingJsRuntimeSolverLightsPole(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    const granted = [];
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const ready = await botOnLargeSeedlingPreset(tc, PLAYTHROUGH_PATH);
        if (!ready) return tc.getOverallResult();
        const { bot, panel } = ready;
        const bound = await tc.pollForValue(() => (panel._apLoadResult && panel.seedlingPlaybackSurface()?.atlas ? panel : null),
            'the panel finished its AP load and holds the name → goal map', 30000, 250);
        tc.reportCondition('the panel\'s AP load finished', !!bound);
        if (!bound) return tc.getOverallResult();
        rt = await tc.pollForValue(() => {
            const page = frameOf(panel)?.__seedlingJsRuntime ?? null;
            return page?.run && page.vanilla ? page : null;
        }, 'the JS runtime page is running a room of the vanilla map', 15000, 200);
        tc.reportCondition('the JS page runs the vanilla map', !!rt);
        if (!rt) return tc.getOverallResult();
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        for (const item of POLE_ROOM.items) {
            await tc.stateManager.addItemToInventory(item, 1);
            granted.push(item);
        }
        await tc.stateManager.pingWorker('after-item-grant', 5000);
        const holds = () => ['hasSword', 'hasSpear', 'hasGhostSword'].every((f) => rt.flags?.[f] === true);
        const armed = await tc.pollForCondition(holds, 'the host delivered the Sword and the Spear, and their fusion', 10000, 100);
        tc.reportCondition('the page holds the Sword, the Spear and the Ghost Sword', !!armed);
        if (!armed) return tc.getOverallResult();
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [POLE_ROOM.level, POLE_ROOM.enter.x, POLE_ROOM.enter.y] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === POLE_ROOM.level && holds(),
            `the page is in level ${POLE_ROOM.level} with the Ghost Sword`, 10000, 100);
        tc.reportCondition('teleported into the pole\'s room', !!there);
        if (!there) return tc.getOverallResult();
        const cleared = () => (JSON.parse(rt.game.botStatus()).persistence_cleared ?? []).filter((c) => c.level === POLE_ROOM.level).map((c) => c.tag);
        tc.assertEqual('a fresh room: no pole is lit and nothing in it is cleared', '0/0',
            `${rt.run.lightPolesNow.filter((p) => p.activate).length}/${cleared().length}`);
        const answer = rt.playback.walkTo({ kind: 'exit', level: POLE_ROOM.level,
            tiles: [[POLE_ROOM.stairs.x / 16, POLE_ROOM.stairs.y / 16]] });
        tc.assertEqual('the page accepted the stairs goal', true, !!answer?.ok);
        rt.playback.play();
        const settled = await tc.pollForCondition(() => ['done', 'failed'].includes(rt.playback.state) || !!rt.halted,
            'the solver-driven walk settled (done / failed / halted)', 60000, 200);
        const s = rt.playback.solverStats;
        tc.log(`walk: ${rt.playback.describe()}; cleared ${JSON.stringify(cleared())}; solver ${JSON.stringify({ ...s,
            lastSolve: s.lastSolve ? { ...s.lastSolve, goal: undefined } : null })}`);
        tc.reportCondition('the walk settled', !!settled);
        tc.assertEqual('the walk is DONE', 'done', rt.playback.state);
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0', `${s.solves}/${s.declines}/${s.refutations}`);
        const room = (await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json()).levels.find((l) => l.level === POLE_ROOM.level);
        const poleTags = room.entities.filter((e) => e.type === 'lightpole').map((e) => Number(e.attrs.tag));
        tc.assertEqual('one pole was lit on the way, for good (its tag is cleared)', 1, cleared().filter((t) => poleTags.includes(t)).length);
        tc.assertEqual('no hit and no death', '0/0', `${rt.run.ledger('playerHits').length}/${rt.deaths.length}`);
        tc.assertEqual(`the page is in level ${POLE_ROOM.to}`, POLE_ROOM.to, rt.run?.level ?? null);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        for (const item of granted) { try { await tc.stateManager.removeItemFromInventory(item, 1); } catch { /* best effort */ } }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-lights-pole',
    name: 'Seedling JS runtime: the solver mode lights a pole with the Ghost Sword to kill a dark trap (L63)',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_playthrough: the Sword, the Ghost Spear and '
        + 'the Ghost Sword Fusion are granted through the AP item path (removed after), and the page is teleported to level 63\'s door from level 61. Its Playback Bot feet walk to the stairs to level '
        + '65: a dark trap stands on the way, the solver lights the pole beside it with the Ghost Sword\'s swing, and the light '
        + 'kills the trap. One pole\'s tag is cleared, no hit, no death, 0 HALT, no refutation.',
    testFunction: seedlingJsRuntimeSolverLightsPole,
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G7 — the stairs, the pushable blocks and the sand traps in a real browser, and ONE fade per `new Game`:
 * `jsRuntime.html?graphics=seedling` mounted STANDALONE in the row's own iframe and driven through its own
 * `__swfBridge` to `Game(8, 144, 48)` (level 8: a stairs up, two pushable blocks, two sand traps). Then the host's
 * verb the user's flicker came from: an item flag (`Main.hasShield = true`), which the JS runtime turns into a
 * reboot in place. Before G7 the page faded in from black a second time; the game builds no new world for it.
 * No panel, preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeGraphicsPuzzles(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [8, 144, 48] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const keysOf = (p) => [...new Set((p?.ops ?? []).map((o) => o.key))].sort().join(',');
        const drawn = await tc.pollForValue(() => (rt.run?.level === 8 && g.effects?.owed === 0 && g.effects?.cover === 0
            && g.puzzles?.ops.length >= 5 ? g.puzzles : null), 'level 8 is up, its arrival fade is over, and its puzzles are drawn', 15000, 100);
        tc.log(`puzzles: ${JSON.stringify(drawn ? { ...drawn, ops: drawn.ops.length } : null)}; held ${g.held}`);
        tc.assertEqual('one stairs, two blocks, two sand traps', '1/2/2', `${drawn?.stairs}/${drawn?.blocks}/${drawn?.traps}`);
        tc.assertEqual('drawn as the stairs, the pushable block and the sand trap', 'seedling:enemy/sandtrap,seedling:puzzlement/pushableblock,seedling:puzzlement/stairs', keysOf(drawn));
        tc.assertEqual('every op from the seedling pack', 'seedling', [...new Set((drawn?.ops ?? []).map((o) => o.pack))].join(','));
        const heldBefore = g.held;
        const bootsBefore = rt.events.filter((e) => e.type === 'boot').length;
        const runBefore = rt.run;
        win.__swfBridge.queueItems([{ class: 'Main', property: 'hasShield', value: true }]);
        // ⛓ seedling-js-item-live-delivery — restated from "the item flag rebooted the run in place" ('an item flag
        // changed'): the item is written into the LIVE run (a `delivery` note) and boots nothing.
        const delivered = await tc.pollForValue(() => rt.events.find((e) => e.type === 'delivery' && e.property === 'hasShield') ?? null,
            'the item flag was written into the live run', 5000, 50);
        tc.assertEqual('the runtime wrote the item live (no reboot): delivery changed / boots / same run',
            'true/0/true', `${delivered?.changed ?? null}/${rt.events.filter((e) => e.type === 'boot').length - bootsBefore}/${rt.run === runBefore}`);
        const framesAt = g.frames;
        await tc.pollForCondition(() => g.frames >= framesAt + 30, 'thirty paints after the delivery', 10000, 50);
        tc.assertEqual('⚖ ONE fade per new Game: the delivery held no dead frame, and no cover is owed or shown', `${heldBefore}/0/0`,
            `${g.held}/${g.effects?.owed}/${g.effects?.cover}`);
        tc.assertEqual('the puzzles are still drawn after the delivery', true, (g.puzzles?.ops.length ?? 0) >= 5);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 8 and did not halt', '8/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-puzzles',
    name: 'Seedling JS runtime: the stairs, pushable blocks and sand traps, and one fade per new Game (G7)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 8 through its own '
        + '__swfBridge, and asserts the stairs, both pushable blocks and both sand traps are drawn from the seedling pack; '
        + 'then delivers an item flag (a reboot in place on the JS runtime) and asserts it holds no dead frame and owes '
        + 'or shows no cover (before G7 it faded in from black again), every sheet decodes, and no console error. '
        + 'Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsPuzzles,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G8 — the changeable solids and the buttons in a real browser: `jsRuntime.html?graphics=seedling`
 * mounted STANDALONE in the row's own iframe and driven through its own `__swfBridge` to `Game(38, 144, 288)`
 * (level 38: a chest under a cover, two covers, a Button and four ButtonRooms, one over a wire). The arrival cell is
 * a ButtonRoom, so the player stands on it: its PRESSED frame is the run's own `activatorsNow` read reaching the
 * page. No panel, preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeGraphicsSolids(tc) {
    const frame = document.createElement('iframe');
    // Visible (a display:none frame gets no animation frames, and the page paints only in rAF), but out of the way.
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [38, 144, 288] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const keysOf = (p) => [...new Set((p?.ops ?? []).map((o) => o.key))].sort().join(',');
        const drawn = await tc.pollForValue(() => (rt.run?.level === 38 && g.effects?.owed === 0 && g.solids?.ops.length >= 8
            && g.solids.ops.some((o) => o.key === 'seedling:puzzlement/buttonroom' && o.frame % 2 === 1) ? g.solids : null),
        'level 38 is up, its arrival fade is over, its solids are drawn and the ButtonRoom underfoot is down', 15000, 100);
        tc.log(`solids: ${JSON.stringify(drawn ? { ...drawn, ops: drawn.ops.map((o) => `${o.key.split('/')[1]}#${o.frame}`) } : null)}`);
        tc.assertEqual('one chest, two covers, five buttons', '1/2/5', `${drawn?.chests}/${drawn?.responders}/${drawn?.buttons}`);
        tc.assertEqual('drawn as the chest, the covers and the buttons',
            'seedling:puzzlement/button,seedling:puzzlement/buttonroom,seedling:puzzlement/chest,seedling:puzzlement/cover', keysOf(drawn));
        tc.assertEqual('every op from the seedling pack', 'seedling', [...new Set((drawn?.ops ?? []).map((o) => o.pack))].join(','));
        tc.assertEqual('the ButtonRoom over the wire draws its wired frames (2 or 3)', true,
            (drawn?.ops ?? []).filter((o) => o.key === 'seedling:puzzlement/buttonroom').some((o) => o.frame >= 2));
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 38 and did not halt', '38/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-solids',
    name: 'Seedling JS runtime: the chests, covers and buttons drawn at their live state (G8)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 38 through its own '
        + '__swfBridge, and asserts the chest, both covers and all five buttons are drawn from the seedling pack, the '
        + 'ButtonRoom the player arrives on is drawn PRESSED (the run\'s activatorsNow read), the wired ButtonRoom draws its '
        + 'wired frames, every sheet decodes, and no console error. Touches no panel, preset or AP state; the iframe is '
        + 'removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsSolids,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ THE ROPE (slice `seedling-js-rope-art`) — `RopeStart.render()` (`Puzzlements/RopeStart.as:51-76`) on the real page:
 * `jsRuntime.html?graphics=seedling` standalone in the row's own iframe, driven through its own `__swfBridge` to
 * `Game(16, 112, 48)` (L16's rope `rope@32,16`, node x 80, uncut). The page draws it from `seedling:puzzlement/rope`
 * as the span (frame 1) at 32/48/64, the pulley (frame 0) and the handle (frame 2) — five ops, no stand-in. The cut
 * look ([0, 3]) is pinned on real tapes in node (`seedlingSolidsRope.test.js`). Touches no panel, preset or AP state.
 */
export async function seedlingJsRuntimeGraphicsRope(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [16, 112, 48] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const ROPE = 'seedling:puzzlement/rope';
        const drawn = await tc.pollForValue(() => (rt.run?.level === 16 && g.effects?.owed === 0 && g.solids?.ropes === 1
            && g.solids.ops.some((o) => o.key === ROPE) ? g.solids : null),
        'level 16 is up, its arrival fade is over and its rope is drawn', 15000, 100);
        const rope = (drawn?.ops ?? []).filter((o) => o.key === ROPE);
        tc.log(`rope ops: ${JSON.stringify(rope)}`);
        tc.assertEqual('RopeStart.render, uncut: span ×3 (frame 1), pulley (0), handle (2)', '1,1,1,0,2', rope.map((o) => o.frame).join(','));
        tc.assertEqual('every rope op from the seedling pack', 'seedling', [...new Set(rope.map((o) => o.pack))].join(','));
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 16 and did not halt', '16/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-rope',
    name: 'Seedling JS runtime: the rope drawn from RopePulley.png (RopeStart.render)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 16 through its own '
        + '__swfBridge, and asserts the rope is drawn from the seedling pack as RopeStart.render does uncut (span frame 1 ×3, '
        + 'pulley 0, handle 2), every sheet decodes, and no console error. Touches no panel, preset or AP state; the iframe '
        + 'is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsRope,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ THE BRIDGE (slice `seedling-js-bridge-art`) — tile 29 on the real page: `jsRuntime.html?graphics=seedling`
 * standalone in the row's own iframe, driven through its own `__swfBridge` to `Game(66, 128, 144)` (the boot of
 * `fixtures/tapes/rulesref-l66-door.json`; L66's spear bridge (7,9), closed). The tile pass draws it from
 * `seedling:tile/bridge` in the `closed` anim (`Tile.as:344-349`), and the page CLAIMS its object solid
 * (`tile:Bridge`), so the build-time stand-in rect is gone. The opening / open looks are pinned on the same tape in
 * node (`seedlingBridgeArt.test.js`). Touches no panel, preset or AP state.
 */
export async function seedlingJsRuntimeGraphicsBridge(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [66, 128, 144] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const drawn = await tc.pollForValue(() => (rt.run?.level === 66 && g.effects?.owed === 0 && g.bridges?.tiles.length === 1
            ? g.bridges : null),
        'level 66 is up, its arrival fade is over and its bridge is read back', 15000, 100);
        tc.log(`bridges: ${JSON.stringify(drawn)}`);
        const tile = drawn?.tiles[0] ?? null;
        tc.assertEqual('the bridge object is claimed: the tile key is in the stack', true, drawn?.drawn ?? null);
        tc.assertEqual('no stand-in rect is painted over it', 0, drawn?.standIns ?? null);
        tc.assertEqual('L66\'s bridge (7,9), closed (Tile.as:344-349)', '7,9/closed', `${tile?.id}/${tile?.state}`);
        tc.assertEqual('a closed frame (closedBridge = [0, 1])', true, tile?.frame === 0 || tile?.frame === 1);
        tc.assertEqual('drawn from the seedling pack', 'seedling', tile?.pack ?? null);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 66 and did not halt', '66/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-bridge',
    name: 'Seedling JS runtime: the bridge drawn from OpenBridge.png, its stand-in claimed (Tile.as case 29)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 66 through its own '
        + '__swfBridge, and asserts the bridge (7,9) is drawn from the seedling pack in its closed anim with the object\'s '
        + 'stand-in rect claimed, every sheet decodes, and no console error. Touches no panel, preset or AP state; the iframe '
        + 'is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsBridge,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G8 — the placed NPCs in a real browser: the standalone page driven to `Game(1, 64, 56)`, which puts the
 * player 24 px below the Oracle — inside its 48 px wake and its talk range. The Oracle wakes (`Oracle.as` "waken" →
 * "awake", frame 3) and the talk prompt shows over it. No panel, preset or AP state is touched.
 */
export async function seedlingJsRuntimeGraphicsNpcs(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [1, 64, 56] }]);
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const awake = await tc.pollForValue(() => (rt.run?.level === 1 && g.effects?.owed === 0
            && g.npcs?.ops.some((o) => o.key === 'seedling:npc/oracle' && o.frame === 3) ? g.npcs : null),
        'level 1 is up and the Oracle is awake (frame 3)', 15000, 100);
        tc.log(`npcs: ${JSON.stringify(awake ? { ...awake, ops: awake.ops.map((o) => `${o.key.split('/')[1]}#${o.frame}`) } : null)}`);
        tc.assertEqual('the Oracle and its talk prompt are drawn', 'seedling:npc/oracle,seedling:npc/talk',
            [...new Set((awake?.ops ?? []).map((o) => o.key))].sort().join(','));
        tc.assertEqual('every op from the seedling pack', 'seedling', [...new Set((awake?.ops ?? []).map((o) => o.pack))].join(','));
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 1 and did not halt', '1/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-npcs',
    name: 'Seedling JS runtime: the placed NPCs — the Oracle wakes and its talk prompt shows (G8)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 1 beside the Oracle '
        + 'through its own __swfBridge, and asserts the Oracle wakes (frame 3) and the talk prompt is drawn, both from the '
        + 'seedling pack, every sheet decodes, and no console error. Touches no panel, preset or AP state; the iframe is '
        + 'removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsNpcs,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/** ⛓ G9 — mount the standalone graphics page in the row's own iframe and boot `Game(level, x, y)` through its bridge. */
async function bootGraphicsPage(tc, frame, errors, [level, x, y]) {
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling';
    document.body.appendChild(frame);
    const win = await tc.pollForValue(() => {
        const w = frame.contentWindow;
        return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
    }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
    tc.reportCondition('the standalone page is up with its pack', !!win);
    if (!win) return null;
    const origError = win.console.error.bind(win.console);
    win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
    win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
    const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
    win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
    win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
        { invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
    return win;
}

/**
 * ⛓ GRAPHICS G9a — the placed vanilla pickups in a real browser: the standalone page driven to `Game(10, 48, 80)`
 * (level 10: the Sword on its cell). The Sword is drawn from the seedling pack as its class (`seedlingPickupSkin`), not
 * the stand-in rectangle. No panel, preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeGraphicsPickups(tc) {
    const frame = document.createElement('iframe');
    const errors = [];
    try {
        const win = await bootGraphicsPage(tc, frame, errors, [10, 48, 80]);
        if (!win) return tc.getOverallResult();
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const drawn = await tc.pollForValue(() => (rt.run?.level === 10 && g.effects?.owed === 0 && g.pickups?.ops.length >= 1 ? g.pickups : null),
            'level 10 is up, its arrival fade is over and its pickup is drawn', 15000, 100);
        tc.log(`pickups: ${JSON.stringify(drawn)}`);
        tc.assertEqual('one placed pickup, none taken', '1/0', `${drawn?.pickups}/${drawn?.taken}`);
        tc.assertEqual('drawn as the Sword', 'seedling:pickup/sword', (drawn?.ops ?? []).map((o) => o.key).join(','));
        tc.assertEqual('from the seedling pack', 'seedling', [...new Set((drawn?.ops ?? []).map((o) => o.pack))].join(','));
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 10 and did not halt', '10/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-pickups',
    name: 'Seedling JS runtime: the placed vanilla pickups drawn as their classes (G9a)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 10 through its own '
        + '__swfBridge, and asserts the Sword is drawn from the seedling pack as its class, every sheet decodes, and no console '
        + 'error. Touches no panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsPickups,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G9b/G9c — the machines and a responder's fade in a real browser: the standalone page driven to
 * `Game(38, 208, 224)` — on the covered ButtonRoom wired to the pulser (tset 1). The pressed ButtonRoom lights its
 * twelve wires and arms the pulser, whose ring (`levelRun.machinesNow`) is drawn; the pulse knocks the player onto the
 * Button, and the cover over the chest it publishes fades (`seedlingSolidsSkin.stepResponder`). No panel, preset or AP
 * state is touched.
 */
export async function seedlingJsRuntimeGraphicsMachines(tc) {
    const frame = document.createElement('iframe');
    const errors = [];
    try {
        const win = await bootGraphicsPage(tc, frame, errors, [38, 208, 224]);
        if (!win) return tc.getOverallResult();
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        let fadedCover = false;
        const lit = await tc.pollForValue(() => {
            if ((g.solids?.ops ?? []).some((o) => o.key === 'seedling:puzzlement/cover' && o.alpha < 1)) fadedCover = true;
            return rt.run?.level === 38 && g.effects?.owed === 0 && g.machines?.lit > 0
                && g.machines.ops.some((o) => o.ring) && fadedCover ? g.machines : null;
        }, 'level 38: wires lit, a pulser ring drawn, a cover mid-fade', 20000, 50);
        tc.log(`machines: ${JSON.stringify(lit ? { ...lit, ops: lit.ops.map((o) => o.key ?? (o.ring ? 'ring' : 'line')) } : null)}`);
        tc.assertEqual('the pulser and its wires are drawn from the seedling pack', 'seedling:machine/pulser,seedling:machine/wire',
            [...new Set((lit?.ops ?? []).filter((o) => o.key).map((o) => o.key))].sort().join(','));
        tc.assertEqual('a ButtonRoom lit its wires', true, (lit?.lit ?? 0) > 0);
        tc.assertEqual('the pulser\'s ring is drawn (machinesNow reached the page)', true, (lit?.ops ?? []).some((o) => o.ring));
        tc.assertEqual('a cover was drawn mid-fade', true, fadedCover);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 38 and did not halt', '38/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-machines',
    name: 'Seedling JS runtime: the machines and a responder fade — lit wires, a pulser ring, a fading cover (G9b/G9c)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 38 onto the pulser\'s '
        + 'ButtonRoom through its own __swfBridge, and asserts the pressed ButtonRoom lights its wires, the pulser ring is drawn from '
        + 'levelRun.machinesNow, a cover is drawn mid-fade, every sheet decodes, and no console error. Touches no panel, preset '
        + 'or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsMachines,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GAME SPEED (slice `seedling-js-game-speed`) — the speed setting in the real panel. With `flashPanel.runtime = js`
 * (a session override) and seedling_generated_room loaded, the panel's Settings section shows the "Game speed" row
 * (a js-only row); a speed saved before the mount (`2x`) is on the page's URL and its clock; `flashPanel.seedlingJsSpeed = 4x` (a session override) reaches the mounted page LIVE: its
 * clock reads 4, the adapter's item push is re-timed to 100/4 ms, and the page achieves ≈ 120 ticks a second. Back
 * to `1x`: ≈ 30. The run never halts. Both settings are restored however it ends.
 * ⛓ CUSTOM SPEED (slice `seedling-js-custom-speed`): the row is a NUMBER field + 1× / 2× / 4× buttons + an
 * ACHIEVED readout. The `2x` saved before the mount is the OLD spelling: it is migrated (written back as 2, still a
 * session override). 1.5× live ≈ 45 slots a second; a typed 20 is REFUSED with its reason (nothing written); 16× live
 * shows its achieved speed; a quick button writes its speed.
 */
export async function seedlingJsRuntimeGameSpeed(tc) {
    const { SPEED_SETTING_KEY } = await import('../../flashPanel/seedlingGameSpeedSettings.js');
    const { PUSH_INTERVAL_MS } = await import('../../flashPanel/wasmBridgeAdapter.js');
    let previousRuntime = 'auto';
    let previousSpeed = 1;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSpeed = await settingsManager.getSetting(SPEED_SETTING_KEY, 1); } catch { /* keep 1 */ }
    try {
        // the speed is set BEFORE the mount: the mount reads it onto the page's URL
        await settingsManager.updateSetting(SPEED_SETTING_KEY, '2x', { persist: false });
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        const rulesJson = await (await fetch(PRESET_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const panel = await tc.pollForValue(() => {
            const p = getActivePanelInstance();
            return p?.transport === 'js' && p.adapter && p._apLoadResult && frameOf(p)?.__seedlingJsClock && frameOf(p)?.__seedlingJsRuntime?.run ? p : null;
        }, 'the flash panel mounted the JS runtime page and finished its AP load', 30000, 250);
        tc.reportCondition('the panel is on the JS runtime with a live run', !!panel);
        if (!panel) return tc.getOverallResult();
        const win = frameOf(panel);
        const clock = win.__seedlingJsClock;
        const rt = win.__seedlingJsRuntime;
        const row = panel._settingsControls?.find((c) => c.prop === 'seedlingJsSpeed') ?? null;
        tc.log(`mounted: wasmPath ${panel.wasmPath}; frame ${win.location.href}; _jsSpeed ${panel._jsSpeed}`);
        tc.assertEqual('the Settings section has a visible "Game speed" row on the js runtime: a number field 0.25–16 + 1× / 2× / 4×',
            'flex/number/0.25/16/0.05/1,2,4',
            `${row?.row?.style?.display}/${row?.input?.type}/${row?.input?.min}/${row?.input?.max}/${row?.input?.step}/`
            + `${(row?.quick ?? []).map((b) => b.dataset.speed).join(',')}`);
        tc.assertEqual('mounted at the saved 2×: the page clock, its URL, the push and the control', `2/2/${PUSH_INTERVAL_MS / 2}/2`,
            `${clock.speed}/${new URLSearchParams(win.location.search).get('speed')}/${panel.adapter._pushIntervalMs}/${row?.input?.value}`);
        // ⛓ CUSTOM SPEED — the old spelling migrates: written back as the number, in the same (session) layer
        const migrated = await tc.pollForValue(async () => {
            const v = await settingsManager.getSetting(SPEED_SETTING_KEY);
            return v === 2 ? v : null;
        }, 'the stored 2x migrated to 2', 5000, 50);
        tc.assertEqual('the old `2x` migrated to the number 2, still a session override', '2/number/true',
            `${migrated}/${typeof migrated}/${settingsManager.hasOverride(SPEED_SETTING_KEY)}`);
        const rateOver = async (ms) => {
            const s0 = clock.slots;
            const t0 = performance.now();
            await new Promise((r) => setTimeout(r, ms));
            return ((clock.slots - s0) * 1000) / (performance.now() - t0);
        };
        await settingsManager.updateSetting(SPEED_SETTING_KEY, '4x', { persist: false });
        const at4 = await tc.pollForValue(() => (clock.speed === 4 ? clock : null), 'the page clock took 4× live', 5000, 50);
        tc.assertEqual('4× live: the page clock, the control and the push (no re-mount)', `4/4/${PUSH_INTERVAL_MS / 4}/true`,
            `${at4?.speed}/${row?.input?.value}/${panel.adapter._pushIntervalMs}/${frameOf(panel) === win}`);
        const r4 = await rateOver(2000);
        tc.log(`4×: ${r4.toFixed(1)} slots a second (target 120); clock.rate ${JSON.stringify(clock.rate)}`);
        tc.reportCondition(`4× achieves ≥ 100 slots a second (measured ${r4.toFixed(1)})`, r4 >= 100);
        // ⛓ CUSTOM SPEED — a fractional speed live, a refusal, 16× with its achieved readout, a quick button
        await settingsManager.updateSetting(SPEED_SETTING_KEY, 1.5, { persist: false });
        await tc.pollForCondition(() => clock.speed === 1.5, 'the page clock took 1.5× live', 5000, 50);
        const r15 = await rateOver(2000);
        tc.log(`1.5×: ${r15.toFixed(1)} slots a second (target 45); push ${panel.adapter._pushIntervalMs}`);
        tc.reportCondition(`1.5× is 45 slots a second (measured ${r15.toFixed(1)})`, r15 > 40 && r15 < 50);
        tc.assertEqual('1.5×: the control and the push', `1.5/${PUSH_INTERVAL_MS / 1.5}`, `${row?.input?.value}/${panel.adapter._pushIntervalMs}`);
        const typed = panel._enterSpeed('20');
        await new Promise((r) => setTimeout(r, 100));
        tc.assertEqual('a typed 20× is REFUSED with its reason, nothing written (the clock stays at 1.5×)',
            'false/true/1.5/1.5', `${typed}/${/20× is above the maximum 16×/.test(row?.reason?.textContent ?? '')}/`
            + `${await settingsManager.getSetting(SPEED_SETTING_KEY)}/${clock.speed}`);
        tc.log(`refusal shown: ${row?.reason?.textContent}`);
        await settingsManager.updateSetting(SPEED_SETTING_KEY, 16, { persist: false });
        await tc.pollForCondition(() => clock.speed === 16, 'the page clock took 16× live', 5000, 50);
        const r16 = await rateOver(2000);
        panel._renderSpeedReadout();
        tc.log(`16×: ${r16.toFixed(1)} slots a second (target 480); achieved ${clock.achievedSpeed.toFixed(2)}×; readout "${row?.achieved?.textContent}"`);
        tc.reportCondition('16×: the achieved readout is shown', /^achieved \d/.test(row?.achieved?.textContent ?? ''));
        tc.reportCondition('the refusal line cleared once a speed was entered', (row?.reason?.style?.display ?? '') === 'none');
        row?.quick?.find((b) => b.dataset.speed === '1')?.click();
        await tc.pollForCondition(() => clock.speed === 1, 'the 1× quick button put the page clock back at 1×', 5000, 50);
        const r1 = await rateOver(2000);
        tc.log(`1×: ${r1.toFixed(1)} slots a second (target 30)`);
        tc.reportCondition(`1× is 30 slots a second again (measured ${r1.toFixed(1)})`, r1 > 25 && r1 < 35);
        tc.assertEqual('the run did not halt', 'null', `${rt.halted ? rt.halted.message : null}`);
    } finally {
        try { await settingsManager.updateSetting(SPEED_SETTING_KEY, previousSpeed, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-game-speed',
    name: 'Seedling JS runtime: the game-speed setting — a js-only Settings row, applied live (1× → 4× → 1×)',
    description: 'With flashPanel.runtime = js (session override) and seedling_generated_room loaded: the panel\'s Settings '
        + 'section shows the "Game speed" row; a speed set before the mount (2x) mounts the page at ?speed=2; seedlingJsSpeed = 4x (session override) reaches the mounted page live (its '
        + 'clock reads 4, the item push is re-timed to 25 ms, no re-mount) and it achieves ≥ 100 slots a second; back to '
        + '1x it is ≈ 30. Both settings are restored.',
    testFunction: seedlingJsRuntimeGameSpeed,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ SOUND EFFECTS (slice `seedling-js-sound-effects`) — a FAKE AudioContext installed in a page's window before its
 * ▶ Start: it records every clip started (its decoded bytes and its `when`), so a row can see what is played, on a
 * machine with or without audio. `decodeAudioData` answers `{ bytes }`, the clip's size.
 */
function installFakeAudio(win) {
    const starts = [];
    win.AudioContext = class FakeAudioContext {
        constructor() { this.state = 'running'; this.sampleRate = 44100; this.destination = {}; }
        get currentTime() { return win.performance.now() / 1000; }
        createGain() { return { gain: { value: 1 }, connect() {} }; }
        createStereoPanner() { return { pan: { value: 0 }, connect() {} }; }
        createBuffer() { return { silent: true }; }
        createBufferSource() {
            const s = { connect() {}, stop() {}, start: (when) => { if (!s.buffer?.silent) starts.push({ bytes: s.buffer?.bytes, when, at: this.currentTime }); } };
            return s;
        }
        resume() { this.state = 'running'; return Promise.resolve(); }
        suspend() { this.state = 'suspended'; return Promise.resolve(); }
        decodeAudioData(ab) { return Promise.resolve({ bytes: ab.byteLength }); }
    };
    return starts;
}

/**
 * ⛓ SOUND EFFECTS — the JS page's ▶ Start and its sound, standalone. `jsRuntime.html?start=click` shows `#btn-start`
 * (the wasm page's id) and does NOT boot: the bridge has no callbacks. A fake AudioContext is installed, ▶ Start is
 * pressed: the page boots, the output unlocks, the seedling `sfx` stack's 68 clips decode. Driven to level 38 onto the
 * pulser's ButtonRoom (the G9 machines row's spot) through its own `__swfBridge`, the pulser's "Energy Pulse" cues
 * arrive every 51 ticks (its pulse period, the same as the node golden `prox-l38-chest`), each one PLAYED as the
 * energyPulse clip. No panel, preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeSoundStart(tc) {
    const frame = document.createElement('iframe');
    const errors = [];
    try {
        Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '480px', height: '480px',
            opacity: '0.01', pointerEvents: 'none', border: '0' });
        frame.src = './modules/seedlingDemo/jsRuntime.html?start=click';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime && w.__seedlingJsSound ? w : null;
        }, 'the standalone JS page is up (?start=click)', 20000, 200);
        tc.reportCondition('the standalone page is up', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        const button = win.document.getElementById('btn-start');
        const sound = win.__seedlingJsSound;
        await new Promise((r) => setTimeout(r, 1500)); // time for the vanilla map's fetch: it must NOT boot a run yet
        tc.assertEqual('▶ Start is shown and pressable; the page has NOT booted (no bridge callbacks, no run); the audio is locked',
            'true/false/click/false/0/false/locked',
            `${!!button && button.style.display !== 'none'}/${button?.disabled}/${sound.startMode}/${sound.started}/`
            + `${Object.keys(win.__swfBridge.game).length}/${!!win.__seedlingJsRuntime.run}/${sound.readout.state}`);
        const starts = installFakeAudio(win);
        button.click();
        tc.assertEqual('▶ Start boots the page: the button hides, the callbacks appear, the audio runs', 'none/true/true/running',
            `${button.style.display}/${sound.started}/${typeof win.__swfBridge.game.configure === 'function'}/${sound.readout.state}`);
        const loaded = await tc.pollForValue(() => (sound.readout.loaded === 'ready' ? sound.readout : null), 'the sfx stack decoded', 15000, 100);
        tc.assertEqual('the seedling sfx stack: 68 clips decoded, none failed', '68/[]', `${loaded?.clips}/${JSON.stringify(loaded?.failedClips)}`);
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [38, 208, 224] }]);
        const pulses = await tc.pollForValue(() => {
            const p = sound.readout.recent.filter((c) => c.site === 'Puzzlements/Pulser.as:65');
            return p.length >= 3 ? p : null;
        }, 'three "Energy Pulse" cues from the L38 pulser', 30000, 100);
        const r = sound.readout;
        tc.log(`sound: ${JSON.stringify({ ...r, recent: r.recent.slice(-8) })}; starts ${starts.length}`);
        const gaps = (pulses ?? []).slice(1).map((c, i) => c.tick - pulses[i].tick);
        tc.assertEqual('the pulses are its period apart (51 ticks, as in the node golden prox-l38-chest)', '51,51', gaps.slice(0, 2).join(','));
        // ⛓ MUSIC: the room's song plays through the same context, so the music player's starts are counted too
        tc.assertEqual('every cue the page played reached the context (a start per play, + the music\'s)',
            r.player.played + (r.music?.player?.starts ?? 0), starts.length);
        tc.assertEqual('the pulse played the energyPulse clip (5463 bytes)', true, starts.some((s) => s.bytes === 5463));
        // `at` is the context clock when `start()` ran, a moment AFTER the tick read it (a `when` in the past means now)
        tc.assertEqual('no start was scheduled more than 20 ms in the past or more than MAX_LEAD (0.1 s) ahead', true,
            starts.every((s) => s.when >= s.at - 0.02 && s.when - s.at <= 0.1 + 1e-6));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 38 and did not halt', '38/null',
            `${win.__seedlingJsRuntime.run?.level}/${win.__seedlingJsRuntime.halted ? win.__seedlingJsRuntime.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-sound-start',
    name: 'Seedling JS runtime: ▶ Start boots the page and unlocks its sound; the L38 pulser\'s cues are played (fake AudioContext)',
    description: 'Mounts jsRuntime.html?start=click standalone: ▶ Start (#btn-start) is shown and the page has not booted. With a '
        + 'fake AudioContext installed, ▶ Start boots it and unlocks the sound; the 68 sfx clips decode. Driven to level 38, '
        + 'the pulser\'s "Energy Pulse" cues come 51 ticks apart and each is played. Touches no panel, preset or AP state.',
    testFunction: seedlingJsRuntimeSoundStart,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ SOUND EFFECTS — the panel. (1) THE BYPASS: in this automated run (`?mode=test-…`) the default start mode
 * `tests-auto` mounts the page WITHOUT `start=click`, so it boots with no ▶ Start. (2) With `seedlingJsStart = click`
 * (a session override) set before the mount, the panel says *click ▶ Start in the game*, the page waits, and pressing
 * its ▶ Start boots it through to the AP load. (3) The "Sound" and "Volume" rows are js-only Settings rows, applied
 * LIVE (no re-mount). Every setting is restored however it ends.
 */
export async function seedlingJsRuntimeSoundPanel(tc) {
    const S = await import('../../flashPanel/seedlingSoundSettings.js');
    const saved = {};
    for (const [key, fallback] of [[RUNTIME_KEY, 'auto'], [S.START_SETTING_KEY, 'tests-auto'], [S.SOUND_SETTING_KEY, 'on'], [S.VOLUME_SETTING_KEY, 100]]) {
        try { saved[key] = await settingsManager.getSetting(key, fallback); } catch { saved[key] = fallback; }
    }
    const mount = async (what, ready) => {
        const rulesJson = await (await fetch(PRESET_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        return tc.pollForValue(() => {
            const p = getActivePanelInstance();
            return p?.transport === 'js' && p.adapter && frameOf(p)?.__seedlingJsSound && ready(p) ? p : null;
        }, what, 30000, 250);
    };
    try {
        // (1) the bypass — the default start mode in an automated run
        await settingsManager.updateSetting(S.START_SETTING_KEY, 'tests-auto', { persist: false });
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        const auto = await mount('the panel mounted the JS page and it booted with no ▶ Start', (p) => p._apLoadResult && frameOf(p).__seedlingJsRuntime?.run);
        tc.reportCondition('(1) the bypass: the page booted with no ▶ Start', !!auto);
        if (!auto) return tc.getOverallResult();
        const aw = frameOf(auto);
        tc.assertEqual('(1) no start=click on the URL; the page says auto; the button is gone (a tutorial\'s optional click skips it)', 'false/auto/null',
            `${/start=click/.test(auto.wasmPath)}/${aw.__seedlingJsSound.startMode}/${aw.document.getElementById('btn-start')}`);
        // (3) the rows, live
        const soundRow = auto._settingsControls?.find((c) => c.prop === 'seedlingJsSound');
        const volumeRow = auto._settingsControls?.find((c) => c.prop === 'seedlingJsVolume');
        tc.assertEqual('(3) "Sound" and "Volume" rows are visible on the js runtime', 'flex/flex',
            `${soundRow?.row?.style?.display}/${volumeRow?.row?.style?.display}`);
        await settingsManager.updateSetting(S.VOLUME_SETTING_KEY, 40, { persist: false });
        await settingsManager.updateSetting(S.SOUND_SETTING_KEY, 'off', { persist: false });
        const live = await tc.pollForValue(() => {
            const r = aw.__seedlingJsSound.readout;
            return r.volume === 0.4 && r.on === false ? r : null;
        }, 'the volume and the switch reached the mounted page live', 5000, 50);
        tc.assertEqual('(3) applied live: volume 0.4, sound off, the same page (no re-mount)', '0.4/false/true',
            `${live?.volume}/${live?.on}/${frameOf(auto) === aw}`);
        await settingsManager.updateSetting(S.SOUND_SETTING_KEY, 'on', { persist: false });
        await settingsManager.updateSetting(S.VOLUME_SETTING_KEY, 100, { persist: false });
        // (2) ▶ Start through the panel: the start mode is read at the mount, so re-mount with `click` (the panel's own
        // re-mount, as its dash-shape switches do)
        await settingsManager.updateSetting(S.START_SETTING_KEY, 'click', { persist: false });
        auto._teardownForReinit();
        auto._initializeAdapter();
        const waiting = await tc.pollForValue(() => {
            const p = getActivePanelInstance();
            return p?.transport === 'js' && p.statusElement?.textContent === 'click ▶ Start in the game'
                && frameOf(p) && frameOf(p) !== aw && frameOf(p).__seedlingJsSound ? p : null;
        }, 'the panel re-mounted the JS page and asks for ▶ Start', 30000, 250);
        tc.reportCondition('(2) the panel says "click ▶ Start in the game"', !!waiting);
        if (!waiting) return tc.getOverallResult();
        const ww = frameOf(waiting);
        const button = ww.document.getElementById('btn-start');
        tc.assertEqual('(2) start=click on the URL; ▶ Start shown; not booted (no callbacks, no run)', 'true/true/0/false',
            `${/start=click/.test(waiting.wasmPath)}/${!!button && button.style.display !== 'none'}/`
            + `${Object.keys(ww.__swfBridge.game).length}/${!!ww.__seedlingJsRuntime.run}`);
        installFakeAudio(ww);
        button.click();
        const booted = await tc.pollForValue(() => (waiting._apLoadResult && ww.__seedlingJsRuntime.run ? waiting : null),
            'after ▶ Start the panel finished its AP load into a live run', 30000, 250);
        tc.assertEqual('(2) ▶ Start booted it: a live run, the sound running', 'true/running',
            `${!!booted}/${ww.__seedlingJsSound.readout.state}`);
    } finally {
        for (const [key, value] of Object.entries(saved)) {
            try { await settingsManager.updateSetting(key, value, { persist: false }); } catch { /* best effort */ }
        }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-sound-panel',
    name: 'Seedling JS runtime: the sound settings and ▶ Start in the panel — bypassed in a test run, waited for on `click`, applied live',
    description: 'With flashPanel.runtime = js (session override) and seedling_generated_room loaded: the default start mode boots the '
        + 'page with no ▶ Start in this automated run; the js-only Sound and Volume rows reach the mounted page live; with '
        + 'seedlingJsStart = click the panel asks for ▶ Start and the page waits until it is pressed, then boots to a live run. '
        + 'All settings are restored.',
    testFunction: seedlingJsRuntimeSoundPanel,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ The Loops panel's line about a game that waits behind another tab (`loopState._watchGameStart`; ⚖ the maintainer
 * 2026-12-26, d515a1c6): the JS page waits for ▶ Start, "Auto-open games" is off and the player looks at Loops. The 15
 * seconds are set to 1. The line goes while the game's tab is in front and comes back behind it; ▶ Start ends it.
 */
async function seedlingJsLineWhileGameWaits(tc) {
    const { START_SETTING_KEY } = await import('../../flashPanel/seedlingSoundSettings.js');
    const saved = [];
    for (const [key, fallback] of [[START_SETTING_KEY, 'tests-auto'], [AUTO_OPEN_SETTING, true]]) saved.push([key, await settingsManager.getSetting(key, fallback)]);
    const seconds = loopStateSingleton.gameWaitSeconds;
    const line = () => { const el = document.querySelector('#loop-state-banner'); return el && el.style.display !== 'none' ? el.textContent : null; };
    const until = async (what, cond, ms) => { const ok = await tc.pollForCondition(cond, what, ms, 50); tc.reportCondition(what, !!ok); return !!ok; };
    const says = () => line() === 'The queue waits for the Flash Panel. Open its tab.';
    try {
        return await withRuntimeRestored(tc, async () => {
            await settingsManager.updateSetting(START_SETTING_KEY, 'click', { persist: false });
            await settingsManager.updateSetting(AUTO_OPEN_SETTING, false, { persist: false });
            await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
            await panelManager.ensurePanel('flashPanel');
            const rulesJson = await (await fetch(PRESET_PATH)).json();
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH });
            await loaded;
            await tc.stateManager.pingWorker('after-rules-load', 5000);
            const start = () => { try { return frameOf(getActivePanelInstance())?.document.querySelector('#btn-start') ?? null; } catch { return null; } };
            if (!await until('the game asks for ▶ Start, the player in its room', () => readCurrentRegion() === GEN_START
                && getActivePanelInstance()?.statusElement?.textContent === 'click ▶ Start in the game' && start(), 30000)) return;
            await panelManager.ensurePanel('loopsPanel');
            const gs = getGameStateSingleton();
            gs.setLoopModeActive(true);
            gs.updatePath(GEN_NEXT, GEN_EXIT, GEN_START);
            loopStateSingleton.setBlockMode(GEN_START, 1, 'bot');
            gs.refillMana();
            loopStateSingleton.gameWaitSeconds = 1;
            loopStateSingleton.setPaused(false);
            if (!await until('Loops says that the queue waits for the Flash Panel', says, 6000)) { tc.log(`the line: ${line()}`); return; }
            await panelManager.ensurePanel('flashPanel');
            await until('its tab in front: the line is gone', () => line() === null, 3000);
            await panelManager.ensurePanel('loopsPanel');
            if (!await until('behind Loops again: the line is back', says, 3000)) return;
            start().click();
            await until('▶ Start pressed: the game plays, and the line is gone', () => line() === null
                && loopStateSingleton._playClock?.gameSeconds > 0, 20000);
            tc.assertEqual('Loops stayed in front', true, panelManager.isPanelActive('loopsPanel'));
        });
    } finally {
        loopStateSingleton.gameWaitSeconds = seconds;
        for (const [key, value] of saved) await settingsManager.updateSetting(key, value, { persist: false });
    }
}

registerTest({
    id: 'seedling-js-line-while-game-waits',
    name: 'Seedling JS runtime: Loops says that the queue waits for a game behind another tab',
    description: 'seedling_generated_room in Loop mode with a Bot block, "Auto-open games" off, Loops in front, and the JS page '
        + 'waiting for ▶ Start. Loops says "The queue waits for the Flash Panel. Open its tab." (after 1 second here, 15 for a '
        + 'player). The line goes while the tab is in front, comes back behind Loops, and ends when ▶ Start is pressed.',
    testFunction: seedlingJsLineWhileGameWaits,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ TOUCH CONTROLS (slice `seedling-js-touch-controls`) — the on-screen controls in the real panel, driven by synthetic
 * TOUCH pointer events on the controls (what a finger sends; CSS / layout are the app's own). With
 * `flashPanel.touchControls = on` (a session override) on seedling_generated_room: the controls are mounted with the
 * runtime's buttons (Esc on wasm only) and the Settings row shows; a held d-pad press MOVES the player (its position,
 * as the keyboard moves it) and its release STOPS it (no stuck key); a pointercancel releases too; a second finger on
 * X while the first holds the d-pad reaches the game as a press (js: the run's `slashPresses` ledger, with the sword
 * granted through the AP path; wasm: the keydown/keyup the frame heard). `off` unmounts them; `auto` on this browser
 * shows them exactly when its pointer is coarse. Settings restored however it ends.
 */
const touchControlsRow = (runtime) => async (tc) => {
    const { TOUCH_SETTING_KEY } = await import('../../flashPanel/touchControls.js');
    let previousTouch = 'auto';
    let granted = false;
    try { previousTouch = await settingsManager.getSetting(TOUCH_SETTING_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        return await withRuntimeRestored(tc, async () => {
            await settingsManager.updateSetting(TOUCH_SETTING_KEY, 'on', { persist: false });
            const up = await generatedPresetOn(tc, runtime);
            if (!up) return;
            const { panel, win } = up;
            const touch = await tc.pollForValue(() => panel._touch ?? null, `[${runtime}] the touch controls are mounted`, 10000, 100);
            tc.reportCondition(`[${runtime}] touchControls = on mounts the controls`, !!touch);
            if (!touch) return;
            const root = touch.element;
            const rect = root.getBoundingClientRect();
            const stage = panel.stageElement.getBoundingClientRect();
            tc.log(`[${runtime}] placement ${root.dataset.placement}; controls ${Math.round(rect.width)}×${Math.round(rect.height)} at `
                + `(${Math.round(rect.left)},${Math.round(rect.top)}); stage ${Math.round(stage.width)}×${Math.round(stage.height)} at (${Math.round(stage.left)},${Math.round(stage.top)})`);
            tc.reportCondition(`[${runtime}] the controls are in the document and drawn`, root.isConnected && rect.width > 0 && rect.height > 0);
            const shown = [...root.querySelectorAll('.flash-touch-button')].filter((b) => b.style.display !== 'none').map((b) => b.dataset.button);
            tc.assertEqual(`[${runtime}] the runtime's buttons (Escape on wasm only)`,
                runtime === 'wasm' ? 'primary,secondary,inventory,menu' : 'primary,secondary,inventory', shown.join(','));
            const row = panel._settingsControls?.find((c) => c.prop === 'touchControls') ?? null;
            tc.assertEqual(`[${runtime}] the Settings section shows the "Touch controls" row, set to on`, 'flex/on',
                `${row?.row?.style?.display}/${row?.input?.value}`);

            // ⛓ the player's position, as each runtime reports it
            const lastReport = (name) => {
                const log = win.__swfBridge?.stateLog ?? [];
                for (let i = log.length - 1; i >= 0; i -= 1) if (log[i].name === name) return Number(log[i].value);
                return NaN;
            };
            // ⛔ wasm: the bridge's playerPosition reports LAG the game (measured: unchanged through a 4 s hold); one
            // `botStatus()` per poll reads the player itself (its top-level x / y, `Bot.as` botStatus)
            const game = runtime === 'wasm' ? panel.seedlingPlaybackSurface?.()?.wasm?.getGame?.() ?? null : null;
            const status = () => { try { return JSON.parse(game.botStatus()); } catch { return null; } };
            const pos = () => {
                if (runtime === 'js') return { x: up.rt.run?.state?.x, y: up.rt.run?.state?.y };
                const st = status();
                return st ? { x: Number(st.x), y: Number(st.y) } : { x: lastReport('playerPositionX'), y: lastReport('playerPositionY') };
            };
            const POLL_MS = runtime === 'js' ? 50 : 200;
            if (game) {
                const st = status();
                tc.log(`[wasm] botStatus keys ${Object.keys(st ?? {}).join(',')}; level ${st?.level} x ${st?.x} y ${st?.y}`);
            }
            if (runtime === 'wasm') {
                // ⛔ `generatedPresetOn` can return before this load has moved the player: `panel._apLoadResult` outlives a
                // teardown, so an earlier row's answers for it. Until the load ends the player can stand where the build boots,
                // as still as at the start, and the loading cover swallows every keydown (a keyup passes). So wait for both: the
                // panel's own "game is up" (it comes after the cover let the keys go), then the player on the start the binding
                // names, the same in four polls in a row. The binding names a constructor spot, the player box's top left;
                // `botStatus` reports its centre, + half a 16 px tile (`BUILD_SPAWN`'s note in `seedlingBootSpawn.js`).
                const takesKeys = await tc.pollForCondition(() => panel._gameUp === true,
                    '[wasm] the load ended and the game takes keys', 30000, POLL_MS);
                tc.reportCondition('[wasm] before the first press: the load ended and the game takes keys', !!takesKeys);
                if (!takesKeys) return;
                const startText = () => {
                    const at = getSeedlingRegionGlue()?.binding?.startSpawn?.() ?? null;
                    return at ? `${at.level}:${at.x + 8},${at.y + 8}` : 'unknown';
                };
                const standsText = () => { const st = status(); return st ? `${st.level}:${st.x},${st.y}` : 'unread'; };
                let still = 0;
                const placed = await tc.pollForCondition(() => {
                    still = standsText() === startText() ? still + 1 : 0;
                    return still >= 4;
                }, '[wasm] the player stands at the start', 30000, POLL_MS);
                tc.log(`[wasm] before the first press: the player at ${standsText()}, the start ${startText()}`);
                tc.reportCondition('[wasm] before the first press: the player stands at the start', !!placed);
                if (!placed) return;
            }
            const keysHeard = [];
            const hear = (e) => { if (e.code) keysHeard.push(`${e.type}:${e.code}`); };
            win.addEventListener('keydown', hear, true);
            win.addEventListener('keyup', hear, true);
            const pad = root.querySelector('.flash-touch-dpad');
            const point = (el, fx = 0.5, fy = 0.5) => {
                const r = el.getBoundingClientRect();
                return { clientX: r.left + r.width * fx, clientY: r.top + r.height * fy };
            };
            const DIR_AT = { right: [0.85, 0.5], left: [0.15, 0.5], down: [0.5, 0.85], up: [0.5, 0.15] };
            const finger = (type, el, id, at) => el.dispatchEvent(new PointerEvent(type, {
                pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true, ...point(el, ...at),
            }));
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            try {
                // a press and hold on the d-pad moves the player; its release stops it
                let moved = null;
                // ⚖ Q2 (the maintainer 2026-12-03): DOWN first. The spawn (136, 40) stands in a one-tile-wide vertical shaft of
                // region_0_0 (column 8, open from row 1 to row 6), so `right` and `left` each stop at 5.5 px, under the
                // 8 px bar: `right` first waited out its whole poll on every run (CI 47180060775, js and wasm alike), and
                // so did `left` first (measured locally). The rest stay as the fallback.
                for (const dir of ['down', 'right', 'left', 'up']) {
                    const p0 = pos();
                    finger('pointerdown', pad, 1, DIR_AT[dir]);
                    // eslint-disable-next-line no-await-in-loop
                    const p1 = await tc.pollForValue(() => {
                        const p = pos();
                        return Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y) >= 8 ? p : null;
                    }, `[${runtime}] the player moves ${dir} while the d-pad is held`, runtime === 'js' ? 4000 : 8000, POLL_MS);
                    finger('pointerup', pad, 1, DIR_AT[dir]);
                    tc.log(`[${runtime}] d-pad ${dir}: ${JSON.stringify(p0)} → ${JSON.stringify(p1 ?? pos())}; heard ${keysHeard.slice(-2).join(' ')}`);
                    if (p1) { moved = dir; break; }
                }
                tc.reportCondition(`[${runtime}] a held d-pad press moved the player (${moved})`, !!moved);
                tc.assertEqual(`[${runtime}] the d-pad sent the keyboard's own keydown/keyup pair`, true,
                    keysHeard.some((k) => k.startsWith('keydown:Arrow')) && keysHeard.some((k) => k.startsWith('keyup:Arrow')));
                await wait(1500); // friction's decay ends inside this (the wasm page ticks slowly headless)
                const s0 = pos();
                await wait(600);
                const s1 = pos();
                // ⛓ NO STUCK KEY = nothing the controls hold AND nothing the game heard go down without its up (the host's
                // F3 tracker, `gameInput.createHeldKeyRelease`). The stand-still is asserted on js (measured 0.00 px); on
                // the slow headless wasm page friction's tail still moved the player 0.95 px 1.5 s after a release, so
                // there it is logged, not graded.
                const drift = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
                tc.log(`[${runtime}] after the release: ${JSON.stringify(s0)} → ${JSON.stringify(s1)} (drift ${drift(s0, s1).toFixed(2)} px)`);
                tc.assertEqual(`[${runtime}] released: no key held by the controls or by the game`, '/',
                    `${root.dataset.held}/${panel._heldKeys.held().join(',')}`);
                if (runtime === 'js') tc.assertEqual('[js] released: the player stands still', true, drift(s0, s1) === 0);

                // ⛔ a pointercancel releases (the browser took the gesture)
                if (moved) {
                    finger('pointerdown', pad, 3, DIR_AT[moved]);
                    await wait(150);
                    const held = root.dataset.held;
                    finger('pointercancel', pad, 3, DIR_AT[moved]);
                    tc.assertEqual(`[${runtime}] pointercancel releases the held arrow`, `true/`, `${held.startsWith('Arrow')}/${root.dataset.held}`);
                    await wait(1500);
                    const c0 = pos();
                    await wait(500);
                    const c1 = pos();
                    tc.log(`[${runtime}] after the cancel: ${JSON.stringify(c0)} → ${JSON.stringify(c1)}`);
                    tc.assertEqual(`[${runtime}] after the cancel: no key held by the game`, '', panel._heldKeys.held().join(','));
                    if (runtime === 'js') tc.assertEqual('[js] after the cancel the player stands still', true, drift(c0, c1) === 0);
                }

                // two fingers: the d-pad held, X tapped
                if (runtime === 'js') {
                    await tc.stateManager.addItemToInventory('Progressive Sword', 1);
                    granted = true;
                    await tc.stateManager.pingWorker('after-item-grant', 5000);
                    const armed = await tc.pollForCondition(() => up.rt.run?.inventory?.hasSword === true || up.rt.run?.state?.inventory?.hasSword === true,
                        '[js] the sword reached the run (the AP path)', 10000, 100);
                    if (!armed) tc.log(`[js] run inventory: ${JSON.stringify(up.rt.run?.inventory ?? null)?.slice(0, 300)}`, 'warn');
                }
                const swings0 = runtime === 'js' ? up.rt.run?.slashPresses?.length ?? 0 : 0;
                const heard0 = keysHeard.length;
                const xBtn = root.querySelector('.flash-touch-button-primary');
                finger('pointerdown', pad, 1, DIR_AT[moved ?? 'down']);
                await wait(120);
                finger('pointerdown', xBtn, 2, [0.5, 0.5]);
                await wait(120);
                const both = root.dataset.held;
                finger('pointerup', xBtn, 2, [0.5, 0.5]);
                await wait(120);
                finger('pointerup', pad, 1, DIR_AT[moved ?? 'down']);
                tc.assertEqual(`[${runtime}] two fingers hold an arrow and X at once`, true, /Arrow/.test(both) && /KeyX/.test(both));
                tc.assertEqual(`[${runtime}] X came down and up once, inside the arrow's hold`, 'keydown:KeyX,keyup:KeyX',
                    keysHeard.slice(heard0).filter((k) => k.endsWith('KeyX')).join(','));
                if (runtime === 'js') {
                    const swung = await tc.pollForValue(() => {
                        const n = up.rt.run?.slashPresses?.length ?? 0;
                        return n > swings0 ? up.rt.run.slashPresses.at(-1) : null;
                    }, '[js] the X tap reached the run as a sword press', 3000, 50);
                    tc.reportCondition(`[js] the X button swings (slashPresses ${swings0} → +1, outcome ${swung?.outcome ?? 'none'})`, !!swung);
                }
                tc.assertEqual(`[${runtime}] all fingers up: nothing held`, '', root.dataset.held);
            } finally {
                touch.releaseAll();
                win.removeEventListener('keydown', hear, true);
                win.removeEventListener('keyup', hear, true);
            }

            // off unmounts; auto follows this browser's pointer
            await settingsManager.updateSetting(TOUCH_SETTING_KEY, 'off', { persist: false });
            const gone = await tc.pollForCondition(() => !panel._touch && !root.isConnected, `[${runtime}] off unmounts the controls`, 5000, 50);
            tc.reportCondition(`[${runtime}] touchControls = off: no controls in the document`, !!gone);
            await settingsManager.updateSetting(TOUCH_SETTING_KEY, 'auto', { persist: false });
            await wait(200);
            const coarse = !!window.matchMedia?.('(pointer: coarse)').matches;
            const urlTouch = new URLSearchParams(location.search).get('touch');
            tc.log(`[${runtime}] auto: pointer coarse ${coarse}; ?touch=${urlTouch}`);
            if (urlTouch === null) {
                tc.assertEqual(`[${runtime}] auto shows the controls exactly when the pointer is coarse (${coarse ? 'coarse' : 'fine'})`,
                    coarse, !!panel._touch);
            }
            assertNoDeathNoHalt(tc, runtime, up.rt);
        });
    } finally {
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
        try { await settingsManager.updateSetting(TOUCH_SETTING_KEY, previousTouch, { persist: false }); } catch { /* best effort */ }
    }
};

export const seedlingJsRuntimeTouchControls = touchControlsRow('js');
export const seedlingWasmRuntimeTouchControls = touchControlsRow('wasm');

const TOUCH_DESCRIPTION = (runtime) => `With flashPanel.runtime = ${runtime} and touchControls = on (session overrides) on `
    + 'seedling_generated_room: the on-screen controls mount with the runtime\'s buttons; a held d-pad touch moves the '
    + 'player and its release (and a pointercancel) stops it; a second finger on X while the d-pad is held reaches the '
    + 'game as one keydown/keyup (js: a sword press in the run\'s ledger); off unmounts them; auto follows the pointer.';

for (const [id, name, fn] of [
    ['seedling-js-runtime-touch-controls',
        'Seedling JS runtime: the touch controls — a held d-pad moves, release stops, X swings, off / auto hide them',
        seedlingJsRuntimeTouchControls],
    ['seedling-wasm-runtime-touch-controls',
        'Seedling (wasm runtime): the touch controls — a held d-pad moves, release stops, X reaches the game',
        seedlingWasmRuntimeTouchControls],
]) {
    registerTest({
        id, name, description: TOUCH_DESCRIPTION(id.startsWith('seedling-js') ? 'js' : 'wasm'),
        testFunction: fn,
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

/**
 * ⛓ ONE FADE PER CROSSING — the user (2026-10-26): "in js mode, it does a double fade on every room transition. It
 * doesn't do that in wasm mode." With flashPanel.runtime = js and the seedling graphics stack, the Playback Bot walks
 * seedling_atlas's real rooms (into the starting house, out, down the owl's-nest stairs and into the dungeon). The
 * region binding answers each door with an arrival teleport on the frame it reads the door; before the fix that
 * teleport waited out the door's held fade and faded in from black again. A sampler inside the page records, every
 * animation frame, the black cover the paint drew (`__seedlingJsGraphics.effects.screen`), the dead frames held and
 * the crossings so far. The pin: each crossing's stretch has exactly ONE rise of the cover, never rises again, holds
 * exactly the game's 20 dead frames, and the host's teleport did land inside it. The fresh start is LOGGED (the
 * arrival's boot tick: 0 = it landed inside L0's own fade), not asserted: when the host's load lands is its own.
 */
export async function seedlingJsRuntimeGraphicsOneFadePerCrossing(tc) {
    let previous = 'auto';
    let previousGraphics = 'rects';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousGraphics = await settingsManager.getSetting(GRAPHICS_SETTING_KEY, 'rects'); } catch { /* keep rects */ }
    let stopSampling = () => {};
    try {
        await settingsManager.updateSetting(GRAPHICS_SETTING_KEY, 'seedling', { persist: false });
        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const ready = await botOnSeedlingPreset(tc, 'js', { presetPath: ATLAS_PATH, sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { bot } = ready;
        const up = await atlasPanelOnJs(tc, staleAdapter);
        if (!up) return tc.getOverallResult();
        const { rt, win } = up;
        const g = await tc.pollForValue(() => (win.__seedlingJsGraphics?.status === 'ready' ? win.__seedlingJsGraphics : null),
            'the JS page loaded the seedling graphics stack', 20000, 200);
        tc.reportCondition('the graphics stack is up', !!g);
        if (!g) return tc.getOverallResult();
        const trace = [];
        let lastFrame = -1;
        let on = true;
        stopSampling = () => { on = false; };
        const sample = () => {
            if (!on) return;
            if (g.frames !== lastFrame) {
                lastFrame = g.frames;
                const black = (g.effects?.screen ?? []).find((o) => o.colour === '#000000');
                trace.push({ cover: black ? +black.alpha.toFixed(4) : 0, held: g.held,
                    crossings: rt.events.filter((e) => e.type === 'transition').length,
                    boots: rt.events.filter((e) => e.type === 'boot').length });
            }
            win.requestAnimationFrame(sample);
        };
        win.requestAnimationFrame(sample);
        const start = await tc.pollForValue(() => (bot.getCurrentRegion?.() === 'overworld_start__r8c0' && rt.run?.level === 0 ? rt : null),
            'the bot and the page are in the start region (overworld_start__r8c0, level 0)', 15000, 200);
        tc.reportCondition('the bot starts in overworld_start__r8c0 on level 0', !!start);
        if (!start) return tc.getOverallResult();
        const bootTicks = rt.events.filter((e) => e.type === 'boot').map((e) => `${e.t ?? '?'}:${e.why}`);
        tc.log(`the fresh start: boots ${JSON.stringify(bootTicks)} (an arrival at tick 0 landed inside L0's own fade); held ${g.held}`);

        // ── leg 1: the chest, through the house door (an atlas → atlas crossing) ──
        const before = walkedRegions().length;
        bot.walkToLocation(CHEST_LOCATION);
        const chest = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(CHEST_LOCATION) || errorStatuses(bot).length > 0,
            `the bot walked into the starting house and checked "${CHEST_LOCATION}"`, 60000, 250);
        tc.reportCondition('the chest was checked', !!chest && snapshotFacts(tc).checked.has(CHEST_LOCATION));
        // ⛓ b2 — the merged bot-walks-atlas-rooms row's assertions (each crossing read from gameState's path)
        tc.assertEqual('gameState\'s path records the crossing into starting_house', true,
            walkedRegions().slice(before).includes('starting_house'));
        // ── leg 2: out again, down the owl's-nest STAIRS and the descent into the dungeon ──
        const mid = walkedRegions().length;
        const r = bot.walkToTile('dungeon1_room1__r0c4', 4, 3);
        tc.assertEqual('the bot took a cross-region tile target in the dungeon', true, !!r?.ok);
        const deep = await tc.pollForCondition(() => walkedRegions().includes('dungeon1_room1__r0c4') || errorStatuses(bot).length > 0,
            'the bot routed into dungeon1_room1__r0c4', 60000, 250);
        tc.reportCondition('the dungeon was reached', !!deep);
        const legs = walkedRegions().slice(mid);
        tc.log(`regions walked on leg 2: ${JSON.stringify(legs)}; bot "${bot.getStatus()}"; walk: ${rt.playback.describe()}`);
        tc.assertEqual('gameState\'s path: starting_house → overworld_start__r8c0 → owls_nest_entrance → dungeon1_room1__r0c4',
            JSON.stringify(['overworld_start__r8c0', 'owls_nest_entrance', 'dungeon1_room1__r0c4']), JSON.stringify(legs));
        const types = reportedExits(win).map((e) => `${e.fromLevel}:${e.type}`);
        tc.assertEqual('the page reported each link with its OWN exitType (a stairsdown among them)',
            JSON.stringify(['0:teleporter', '86:teleporter', '0:stairsdown', '2:teleporter']), JSON.stringify(types));
        // the last crossing's fade has played out
        await tc.pollForCondition(() => !g.effects?.owed && !g.effects?.cover, 'the last fade has played out', 10000, 100);
        stopSampling();

        const FADE = Array.from({ length: 20 }, (_, k) => +Math.max(1 - 0.05 * (k + 1), 0).toFixed(4));
        const parts = [];
        for (let i = 1; i < trace.length; i += 1) {
            if (trace[i].crossings > trace[i - 1].crossings) parts.push([]);
            if (parts.length) parts.at(-1).push(trace[i]);
        }
        tc.assertEqual('the sampler saw the four crossings (house in, out, the stairs down, the dungeon)', 4, parts.length);
        for (const [k, part] of parts.entries()) {
            let rises = 0;
            let prev = 0;
            for (const r of part) { if (r.cover > prev) rises += 1; prev = r.cover; }
            const held = part.at(-1).held - part[0].held;
            tc.log(`crossing ${k + 1}: rises ${rises}, held ${held}, boots +${part.at(-1).boots - part[0].boots}, covers ${JSON.stringify([...new Set(part.map((r) => r.cover))])}`);
            tc.assertEqual(`crossing ${k + 1}: the host's arrival teleport landed inside it (not vacuous)`, true, part.at(-1).boots > part[0].boots);
            tc.assertEqual(`crossing ${k + 1}: ONE fade (the cover rose once)`, 1, rises);
            tc.assertEqual(`crossing ${k + 1}: the cover never rose again (one monotone ramp)`, true,
                part.every((r, i) => i === 0 || r.cover <= part[i - 1].cover));
            tc.assertEqual(`crossing ${k + 1}: the game's 20 dead frames were held, once`, 20, held);
            tc.assertEqual(`crossing ${k + 1}: every cover drawn is one of the game's 1 − 0.05k`, true,
                part.every((r) => r.cover === 1 || r.cover === 0 || FADE.includes(r.cover)));
        }
        tc.assertEqual('no error: status, no death, no halt', '[]/0/null',
            `${JSON.stringify(errorStatuses(bot))}/${rt.deaths.length}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        stopSampling();
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(GRAPHICS_SETTING_KEY, previousGraphics, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-one-fade-per-crossing',
    name: 'Seedling JS runtime: ONE fade per room crossing (the host\'s arrival teleport lands inside the door\'s fade)',
    description: 'flashPanel.runtime = js with the seedling graphics stack on seedling_atlas: the Playback Bot walks four real '
        + 'crossings while a sampler records the black cover each animation frame drew. Each crossing shows exactly one '
        + 'monotone ramp of the game\'s 1 − 0.05k covers over 20 held dead frames, and the host\'s arrival teleport lands '
        + 'inside it (before the fix every crossing faded in twice). No error: status, death or halt. ⛓ b2: it also '
        + 'carries the merged bot-walks-atlas-rooms row — each crossing read from gameState\'s path (into starting_house; '
        + 'then overworld → owls_nest_entrance → dungeon1_room1__r0c4) and each link\'s own exitType (a stairsdown among them).',
    testFunction: seedlingJsRuntimeGraphicsOneFadePerCrossing,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ GRAPHICS G10 — the bosses in a real browser (the user's sighting: L19's ShieldBoss, beside the red key): the standalone
 * page driven to `Game(19, 104, 96)` — inside the ShieldBoss's stand-under band, so after 120 updates it moves its shield
 * and stabs. The boss is drawn from the seedling pack as its class (`seedlingBossSkin`), sitting and then stabbing, and its
 * build-time rectangle is gone. No panel, preset or AP state is touched; the iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeGraphicsBosses(tc) {
    const frame = document.createElement('iframe');
    const errors = [];
    try {
        const win = await bootGraphicsPage(tc, frame, errors, [19, 104, 96]);
        if (!win) return tc.getOverallResult();
        const g = win.__seedlingJsGraphics;
        const rt = win.__seedlingJsRuntime;
        const frames = new Set();
        const stabbed = await tc.pollForValue(() => {
            for (const o of g.bosses?.ops ?? []) if (o.key === 'seedling:boss/shieldboss') frames.add(o.frame);
            return rt.run?.level === 19 && [3, 4, 5, 6, 7, 8].some((f) => frames.has(f)) ? g.bosses : null;
        }, 'level 19: the ShieldBoss drawn sitting, then stabbing', 20000, 50);
        tc.log(`bosses: ${JSON.stringify(stabbed)} frames seen ${JSON.stringify([...frames].sort((a, b) => a - b))}`);
        tc.assertEqual('one ShieldBoss in the room', 1, stabbed?.shieldBosses ?? 0);
        tc.assertEqual('drawn sitting (frame 0) before the stab', true, frames.has(0));
        tc.assertEqual('drawn stabbing (a frame of [3..8])', true, [3, 4, 5, 6, 7, 8].some((f) => frames.has(f)));
        tc.assertEqual('from the seedling pack', 'seedling', [...new Set((stabbed?.ops ?? []).map((o) => o.pack))].join(','));
        tc.assertEqual('its build-time rectangle is no longer painted', 0, stabbed?.standIns ?? -1);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run is in level 19 and did not halt', '19/null', `${rt.run?.level}/${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-graphics-bosses',
    name: 'Seedling JS runtime: the ShieldBoss drawn as its class, sitting then stabbing (G10)',
    description: 'Mounts jsRuntime.html?graphics=seedling standalone in its own iframe, drives it to level 19 inside the '
        + 'ShieldBoss\'s stand-under band through its own __swfBridge, and asserts the boss is drawn from the seedling pack '
        + 'sitting and then stabbing, its build-time rectangle is gone, every sheet decodes, and no console error. Touches no '
        + 'panel, preset or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeGraphicsBosses,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ MUSIC (slice `seedling-js-music`, ⚖ the user 2026-10-26 / GO 2026-10-27) — the JS page's music, standalone.
 * `jsRuntime.html?start=click` with a fake AudioContext (the sound rows' `installFakeAudio`): ▶ Start boots it and
 * unlocks the music too. Put into level 46 (the vanilla twin's song 9, Cold Blooded), the music's target is that song
 * and the mixer fades it in as the background; the track is decoded and STARTED (its bytes reach the context). A
 * room change to level 38 (song 8, Mysterious Magic) switches the target and the mixer (old out, new in). Music off
 * (`__seedlingJsSound.set({ music: false })`, what the panel's row calls) silences it LIVE: nothing sounds, the
 * mixer keeps its place; on again, the same song sounds again. The iframe is removed however the row ends.
 */
export async function seedlingJsRuntimeMusic(tc) {
    const frame = document.createElement('iframe');
    const errors = [];
    try {
        Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '480px', height: '480px',
            opacity: '0.01', pointerEvents: 'none', border: '0' });
        frame.src = './modules/seedlingDemo/jsRuntime.html?start=click';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime && w.__seedlingJsSound ? w : null;
        }, 'the standalone JS page is up (?start=click)', 20000, 200);
        tc.reportCondition('the standalone page is up', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        const sound = win.__seedlingJsSound;
        const music = () => sound.readout.music;
        const ready = await tc.pollForValue(() => (music().loaded === 'ready' && music().rooms > 0 ? music() : null),
            'the music manifest and the vanilla room table loaded (no audio needed)', 15000, 100);
        tc.assertEqual('before ▶ Start: the music manifest and the 116 vanilla rooms are read; the audio is locked', '116/locked',
            `${ready?.rooms}/${sound.readout.state}`);
        const starts = installFakeAudio(win);
        win.document.getElementById('btn-start').click();
        tc.assertEqual('▶ Start unlocks the one output (the music shares it)', 'running', sound.readout.state);
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        const goTo = (level, x, y) => win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
        const COLD = 'seedling:music/cold-blooded';
        const MAGIC = 'seedling:music/mysterious-magic';
        goTo(46, 240, 448);
        const playing = await tc.pollForValue(() => {
            const m = music();
            return win.__seedlingJsRuntime.run?.level === 46 && m.mixer?.bkgd === COLD && m.player?.sounding.includes(COLD) ? m : null;
        }, 'level 46 plays Cold Blooded: the target, the background, a sounding source', 20000, 100);
        tc.log(`music @L46: ${JSON.stringify({ target: playing?.target, mixer: playing?.mixer, player: playing?.player })}`);
        tc.assertEqual('level 46: the target is its song (Game.as:1233) and it is the background', `song ${COLD}/${COLD}`,
            `${playing?.target?.op} ${playing?.target?.key}/${playing?.mixer?.bkgd}`);
        tc.assertEqual('the track reached the context (Cold Blooded.mp3, 419796 bytes)', true, starts.some((s) => s.bytes === 419796));
        goTo(38, 208, 224);
        const switched = await tc.pollForValue(() => {
            const m = music();
            return win.__seedlingJsRuntime.run?.level === 38 && m.mixer?.bkgd === MAGIC && m.player?.sounding.includes(MAGIC)
                && !m.player.sounding.includes(COLD) ? m : null;
        }, 'the room change to level 38 switches to Mysterious Magic (Cold Blooded faded out)', 20000, 100);
        tc.assertEqual('level 38: the target, the background and the one sounding source are Mysterious Magic', `${MAGIC}/${MAGIC}/${MAGIC}`,
            `${switched?.target?.key}/${switched?.mixer?.bkgd}/${switched?.player?.sounding.join(',')}`);
        tc.assertEqual('the new track reached the context (Mysterious Magic.mp3, 574808 bytes)', true, starts.some((s) => s.bytes === 574808));
        sound.set({ music: false });
        const silent = music();
        tc.assertEqual('Music off, LIVE: nothing sounds; the mixer keeps its song (the logic runs on)', `false/0/${MAGIC}`,
            `${silent.on}/${silent.player.sounding.length}/${silent.mixer.bkgd}`);
        // (the sound effects play on — the L38 pulser — so count the MUSIC player's starts, not the context's)
        const n = music().player.starts;
        await new Promise((r) => setTimeout(r, 500));
        tc.assertEqual('while off, no track is started', n, music().player.starts);
        sound.set({ music: true });
        const back = await tc.pollForValue(() => (music().player.sounding.includes(MAGIC) ? music() : null), 'Music on again: the song sounds again', 5000, 50);
        tc.assertEqual('Music on again: the same song sounds again, from the mixer\'s place', true, !!back && back.player.starts > n);
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-music',
    name: 'Seedling JS runtime: the music — the room\'s song plays, a room change switches it, Music off silences it live (fake AudioContext)',
    description: 'Mounts jsRuntime.html?start=click standalone with a fake AudioContext. ▶ Start unlocks the output; in level 46 '
        + 'the target and the background are Cold Blooded and its track is started; a change to level 38 switches to Mysterious '
        + 'Magic; Music off silences it live with the mixer keeping its place; on again it sounds again. Touches no panel, '
        + 'preset or AP state.',
    testFunction: seedlingJsRuntimeMusic,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ ENCOUNTER LEGS (slice `seedling-js-encounter-legs`) — the Playback Bot, on the vanilla arm in js mode with the
 * solver ON, asks for "Level 032 - Bob Boss" BY NAME; the JS page walks the solver's `encounter` executor (the fight,
 * the dialogue, the Fire drop collected) and the leg completes on the encounter's own report clear {32,4}
 * (`Pickups/Fire.as:49-55`), checked in the state manager by the load's check binding. The sword and the shield come
 * through the AP item path (removed after); the page is teleported to L32 @ (72,120), `apb-l32-fresh-no-fire`'s boot.
 */
const BOB_ENCOUNTER = Object.freeze({ location: 'Level 032 - Bob Boss', boot: [32, 72, 120], drop: { level: 32, tag: 4 },
    kill: { level: 32, tag: 3 },
    // ⛔ The state manager checks only an ACCESSIBLE location (measured: without the keys, "checkLocation failed for
    // \"Level 032 - Bob Boss\": … not_accessible" — the teleport skips the route). The fewest items the playthrough
    // rules need for level_32 (a BFS over its exits, greedily reduced): the sword, the Green and the Red key; the
    // shield is the fight's (`apb-l32-fresh-no-fire`'s staging holds it).
    grants: Object.freeze(['Progressive Sword', 'Green Key', 'Red Key', 'Progressive Shield']) });

export async function seedlingJsRuntimeSolverFightsBobEncounter(tc) {
    let previousRuntime = 'auto';
    let previousSolver = true;
    try { previousRuntime = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
    let rt = null;
    const granted = [];
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        const ready = await botOnLargeSeedlingPreset(tc, PLAYTHROUGH_PATH);
        if (!ready) return tc.getOverallResult();
        const { bot, panel } = ready;
        const bound = await tc.pollForValue(() => (panel._apLoadResult && panel.seedlingPlaybackSurface()?.atlas ? panel : null),
            'the panel finished its AP load and holds the name → goal map', 30000, 250);
        tc.reportCondition('the panel\'s AP load finished', !!bound);
        const entry = (panel.seedlingPlaybackSurface()?.atlas?.entries ?? []).find((e) => e.location === BOB_ENCOUNTER.location) ?? null;
        tc.assertEqual('the map binds the Bob Boss ENCOUNTER (drop Fire)', 'encounter|Fire', `${entry?.kind}|${entry?.drop?.item}`);
        if (!bound || !entry) return tc.getOverallResult();
        rt = await tc.pollForValue(() => {
            const r = frameOf(panel)?.__seedlingJsRuntime ?? null;
            return r?.run && r.vanilla ? r : null;
        }, 'the JS runtime page is running a room of the vanilla map', 15000, 200);
        tc.reportCondition('the JS page runs the vanilla map', !!rt);
        if (!rt) return tc.getOverallResult();
        const win = frameOf(panel);
        const isCleared = ({ level, tag }) => (JSON.parse(rt.game.botStatus()).persistence_cleared ?? [])
            .some((c) => c.level === level && c.tag === tag);
        tc.assertEqual('fresh game: {32,4} unset and the location unchecked', 'false/false',
            `${isCleared(BOB_ENCOUNTER.drop)}/${snapshotFacts(tc).checked.has(BOB_ENCOUNTER.location)}`);
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true,
            'the setting reached the JS page (playback.solverWalk)', 5000, 100);
        tc.reportCondition('the page is in solver mode', !!pushed);

        for (const item of BOB_ENCOUNTER.grants) {
            await tc.stateManager.addItemToInventory(item, 1);
            granted.push(item);
        }
        await tc.stateManager.pingWorker('after-item-grant', 5000);
        const armed = await tc.pollForCondition(() => rt.flags?.hasSword === true && rt.flags?.hasShield === true,
            'the host delivered the sword and the shield to the page', 10000, 100);
        tc.reportCondition('the page holds the sword and the shield', !!armed);
        if (!armed) return tc.getOverallResult();
        // ⛔ A grant's in-place reboot could be DEFERRED (`jsRuntimeCore`'s `deferredReboot`, past a ceremony / dead
        // frames) and land after the teleport — measured: "boot level 32 at (72, 109.85) — an item flag changed"
        // refuted the first plan (2/0/1). ⛓ seedling-js-item-live-delivery: a grant is written into the live run now
        // and boots nothing, so this wait is belt and braces; the row still waits for the page's boots to go quiet.
        const quiet = (what) => {
            let seen = -1;
            let since = 0;
            return tc.pollForCondition(() => {
                const n = rt.events.filter((e) => e.type === 'boot').length;
                if (n !== seen) { seen = n; since = Date.now(); return false; }
                return Date.now() - since >= 2000;
            }, what, 20000, 100);
        };
        tc.reportCondition('the grants\' reboots settled', !!(await quiet('no page boot for 2 s after the grants')));
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [...BOB_ENCOUNTER.boot] }]);
        const there = await tc.pollForCondition(() => rt.run?.level === 32 && rt.flags?.hasSword === true,
            'the page is in level 32 with the sword', 10000, 100);
        tc.reportCondition('teleported into level 32', !!there);
        if (!there) return tc.getOverallResult();
        tc.reportCondition('the teleport settled', !!(await quiet('no page boot for 2 s after the teleport')));
        tc.assertEqual('… still in level 32', 32, rt.run?.level ?? null);

        const checksBefore = reportedChecks(win).length;
        bot._publishWalkTo({ kind: 'location', name: BOB_ENCOUNTER.location });
        const accepted = await tc.pollForCondition(() => rt.playback.goal?.encounter?.drop?.item === 'Fire',
            'the page took the ENCOUNTER goal (it used to refuse it: "walked on the wasm runtime")', 10000, 100);
        tc.assertEqual('the page accepted the ENCOUNTER goal', true, !!accepted);
        if (!accepted) {
            tc.log(`controller refusal: ${JSON.stringify(bot._resolveController?.()?.lastRefusal ?? null)}`, 'error');
            return tc.getOverallResult();
        }
        const s = await settledSolverWalk(tc, rt, 240000);
        tc.assertEqual('0 HALT', null, rt.halted ? rt.halted.message : null);
        tc.assertEqual('the walk is DONE', 'done', rt.playback.state);
        tc.assertEqual('… on the drop\'s report clear {32,4}, after the kill {32,3}', 'true/true',
            `${isCleared(BOB_ENCOUNTER.drop)}/${isCleared(BOB_ENCOUNTER.kill)}`);
        tc.assertEqual('the SOLVER drove it: solved once, no decline, no refutation', '1/0/0',
            `${s.solves}/${s.declines}/${s.refutations}`);
        tc.assertEqual('the solver goal was the Fire encounter', 'encounter|Fire', `${s.lastSolve?.goal?.kind}|${s.lastSolve?.goal?.drop?.item}`);
        tc.assertEqual('the drop\'s clear was reported once as pendingCheck <seq>|32|4|0', 1,
            reportedChecks(win).slice(checksBefore).filter((c) => c.level === 32 && c.tag === 4).length);
        const checked = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(BOB_ENCOUNTER.location),
            `"${BOB_ENCOUNTER.location}" is checked in the state manager`, 10000, 100);
        tc.assertEqual('the Bob Boss location is checked', true, !!checked);
        if (!checked) {
            const cb = getSeedlingRegionGlue()?.checkBinding ?? null;
            tc.log(`check binding: ${JSON.stringify({ stats: cb?.stats ?? null, entry: cb?.table?.get?.('32:4') ?? cb?.table?.get?.('32|4') ?? null,
                keys: cb ? [...(cb.table?.keys?.() ?? [])].filter((k) => String(k).startsWith('32')) : null,
                checked: cb ? [...(cb.checked ?? [])] : null, unearned: cb ? [...(cb.unearned ?? [])] : null })}`, 'error');
            tc.log(`reported: ${JSON.stringify(reportedChecks(win).slice(checksBefore))}`, 'error');
        }
        tc.assertEqual('no error: status at any point', '[]', JSON.stringify(errorStatuses(bot)));
    } finally {
        for (const item of granted) { try { await tc.stateManager.removeItemFromInventory(item, 1); } catch { /* best effort */ } }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(RUNTIME_KEY, previousRuntime, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-solver-fights-bob-encounter',
    name: 'Seedling JS runtime: the solver mode walks the L32 Bob Boss ENCOUNTER to its drop\'s report {32,4}',
    description: 'With flashPanel.runtime = js and the solver mode ON, on seedling_playthrough (the vanilla arm): the '
        + 'sword, shield and the Green/Red keys (level_32\'s logical access) granted through the AP item path (removed '
        + 'after), the page teleported to L32 @ (72,120), and '
        + 'the Playback Bot asks for "Level 032 - Bob Boss" by name. The page walks the solver\'s encounter executor (it '
        + 'used to refuse every encounter: "walked on the wasm runtime"); the leg completes on the Fire drop\'s report '
        + 'clear {32,4} (one pendingCheck <seq>|32|4|0) and the location is checked. 0 HALT, solved 1/0/0.',
    testFunction: atTestSpeed(seedlingJsRuntimeSolverFightsBobEncounter),
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ seedling-js-inventory-menu — THE V MENU ON THE PAGE, G3's shape: the JS page mounted STANDALONE in this row's
 * own iframe, driven through its own `__swfBridge` to `Game(86, 56, 56)` holding Fire and the sword (slots [1, 0],
 * so `firstUse`), then by REAL keyboard events (the page's own `keydown`/`keyup` handlers): V opens, Down, X equips,
 * V closes. No panel, preset or AP state is touched; the iframe is removed however the row ends.
 *
 * It asserts what node cannot: the keys reach the core through the page, the menu's panel is DRAWN from the
 * seedling pack (`seedling:ui/inventory` in the screen ops, every sheet decoded), the tape never advances while it
 * is up, and the X write lands (`run.primary` 1, one `inventoryHolds` row).
 */
export async function seedlingJsRuntimeInventoryMenu(tc) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '160px', height: '160px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    const errors = [];
    try {
        frame.src = './modules/seedlingDemo/jsRuntime.html?graphics=seedling&camera=follow';
        document.body.appendChild(frame);
        const win = await tc.pollForValue(() => {
            const w = frame.contentWindow;
            return w?.__runtimeReady && w.__seedlingJsRuntime?.vanilla && w.__seedlingJsGraphics?.status === 'ready' ? w : null;
        }, 'the standalone JS page loaded the vanilla map and the seedling pack stack', 20000, 200);
        tc.reportCondition('the standalone page is up with its pack', !!win);
        if (!win) return tc.getOverallResult();
        const origError = win.console.error.bind(win.console);
        win.console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };
        win.addEventListener('error', (e) => errors.push(`uncaught: ${e.message}`));
        const game = await (await fetch('./modules/flashPanel/games/seedling.json')).json();
        win.__swfBridge.game.configure(JSON.stringify({ classes: game.classes, state_properties: game.state_properties }));
        win.__swfBridge.queueItems([{ class: 'game', property: 'menu', value: false },
            { invocation: 'new_instance', className: 'Game', args: [86, 56, 56] }]);
        const rt = win.__seedlingJsRuntime;
        await tc.pollForValue(() => (rt.run?.level === 86 ? true : null), 'the run booted level 86', 10000, 50);
        win.__swfBridge.queueItems([{ class: 'Main', property: 'hasFire', value: true }]);
        await tc.pollForValue(() => (rt.run?.inventorySlots?.length === 1 ? true : null), 'Fire is in the slots', 5000, 50);
        win.__swfBridge.queueItems([{ class: 'Main', property: 'hasSword', value: true }]);
        const armed = await tc.pollForValue(() => (rt.run?.inventorySlots?.length === 2 && rt.run.inventoryOpenable ? true : null),
            'Fire then the sword: two slots, the menu openable', 5000, 50);
        tc.reportCondition(`the menu can open in level 86 (${rt.run?.inventoryRefusal ?? 'openable'})`, !!armed);
        if (!armed) return tc.getOverallResult();
        const doc = frame.contentDocument;
        // Each phase is held until the page has run TWO more frames (a live tick, or a held frame while the menu is
        // up), so a down/up pair can never fall between two frames however the iframe is scheduled.
        const frameCount = () => rt.ticks + (rt.inventoryMenu?.heldFrames ?? 0) * 1e6;
        const twoFrames = async (what) => {
            const seen = new Set([frameCount()]);
            await tc.pollForValue(() => { seen.add(frameCount()); return seen.size >= 3 ? true : null; }, what, 5000, 10);
        };
        const press = async (code) => {
            doc.dispatchEvent(new win.KeyboardEvent('keydown', { code, bubbles: true }));
            await twoFrames(`${code} held for two frames`);
            doc.dispatchEvent(new win.KeyboardEvent('keyup', { code, bubbles: true }));
            await twoFrames(`${code} released for two frames`);
        };
        await press('KeyV');
        const open = await tc.pollForValue(() => (rt.inventoryMenu.open ? true : null), 'V opened the menu', 3000, 20);
        tc.reportCondition('V opened the inventory menu', !!open);
        const t0 = rt.run.ticksCompleted;
        const g = win.__seedlingJsGraphics;
        const drawn = await tc.pollForValue(() => ((g.effects?.screen ?? []).some((o) => o.key === 'seedling:ui/inventory') ? true : null),
            'the panel is drawn from the pack', 3000, 20);
        tc.reportCondition('the menu panel is drawn as seedling:ui/inventory', !!drawn);
        await press('ArrowDown');
        await press('KeyX');
        await press('KeyV');
        const closed = await tc.pollForValue(() => (!rt.inventoryMenu.open ? true : null), 'V closed the menu', 3000, 20);
        tc.reportCondition('V closed the inventory menu', !!closed);
        const holds = rt.run.inventoryHolds;
        tc.assertEqual('the tape did not advance while the menu was up (one hold, at the opening tick)', `1/${t0}`,
            `${holds.length}/${holds[0]?.t}`);
        tc.assertEqual('X equipped the selected slot (the sword, slot 1)', '1/0', `${rt.run.primary}/${rt.run.inventorySlots[rt.run.primary]}`);
        tc.assertEqual('every sheet decoded (none fell back to rectangles)', '[]', JSON.stringify(g.failedSheets));
        tc.assertEqual('no console error on the page', '[]', JSON.stringify(errors));
        tc.assertEqual('the run did not halt', 'null', `${rt.halted ? rt.halted.message : null}`);
    } finally {
        frame.remove();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-js-runtime-inventory-menu',
    name: 'Seedling JS runtime: the V inventory menu (open, select, equip, close)',
    description: 'Mounts jsRuntime.html?graphics=seedling&camera=follow standalone in its own iframe, drives it to level 86 '
        + 'holding Fire and the sword, then presses V, Down, X, V as keyboard events: the menu opens and is drawn from the '
        + 'seedling pack, the tape holds while it is up, X equips slot 1, and no console error. Touches no panel, preset '
        + 'or AP state; the iframe is removed however it ends.',
    testFunction: seedlingJsRuntimeInventoryMenu,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ THE SEEDLING PANEL'S TOOLS: RESTART, AND THE TELEPORT TOOL THROUGH THE ARRIVAL PATH ──────────────────────────
//
// ⚖ the user, 2026-10-28: copy the Menu panel's reset button into the Seedling panel's Tools, and check the teleport
// tool against a walked exit. On seedling_atlas (start hop Menu → overworld_start__r8c0, level 0):
//   RESTART — the Menu's Restart from the owl's nest is the reference spot; Tools ▸ Restart from the same place lands
//     on it, with gameState, the binding and the glue's verdict agreeing (the Tools button calls the Menu's own
//     `restart`, so the warp is the same handler's).
//   TELEPORT — a WALKED exit (the owl's nest's stairs up, by keys) against Tools ▸ Go to the very spot the walk landed
//     on, from the same room: the same AP region in gameState and the binding, the same spot, no warning, no check.
//     The two differences are the point: the teleport names no door (the binding's `arrivedFrom` is null, the move's
//     exit is null — main's read the stairs: a door nobody took) and adds no path entry (the Restart's warp shape).
//     Then the Region Graph's "Teleport there in Flash" into the dungeon, which the start has NO door to: gameState,
//     the binding and the game all reach it (main: the vanilla `region_coords` has no atlas ids, nothing moved).

const TOOLS_START = 'overworld_start__r8c0';
const TOOLS_OWLS = 'owls_nest_entrance';
const TOOLS_DUNGEON = 'dungeon1_room1__r0c4';

/** What a walked exit or a teleport updates, read in one place: gameState, the binding, the glue, the game. */
function toolsFacts() {
    const glue = getSeedlingRegionGlue();
    const game = glue?.adapter?._getFlash?.() ?? null;
    let st = null;
    try { const raw = game?.botStatus?.(); st = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { st = null; }
    // the constructor position (`new Game(level, x, y)`: what the binding teleports to, and what Go takes)
    let rs = null;
    try { const raw = game?.readState?.(); rs = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { rs = null; }
    const path = window.centralRegistry?.getPublicFunction?.('gameState', 'getPath')?.() ?? [];
    return {
        region: readCurrentRegion(),
        binding: glue?.binding?.region ?? null,
        arrivedFrom: glue?.binding?.arrivedFrom?.exit_id ?? null,
        level: st?.level ?? null, x: st?.x ?? null, y: st?.y ?? null,
        ctor: rs ? { x: rs.playerPositionX ?? null, y: rs.playerPositionY ?? null } : null,
        pathLength: Array.isArray(path) ? path.length : null,
        warnings: glue?.stats?.warnings ?? null,
        locationChecks: glue?.stats?.locationChecks ?? null,
    };
}

/** An AP move, the way a substrate publishes one (the binding's arrival teleports the game). */
function toolsMove(from, to, exitName = null) {
    getSeedlingRegionGlue()?.getDispatcher?.()?.publish?.('user:regionMove',
        { sourceRegion: from, targetRegion: to, exitName, source: 'tests-tools-teleport' }, { initialTarget: 'bottom' });
}

/** The game, gameState and the binding all in `region` on `level`, and the spot still for 600 ms. */
async function toolsSettledIn(tc, label, region, level, ms = 30000) {
    let last = null;
    let still = 0;
    return tc.pollForValue(() => {
        const f = toolsFacts();
        const ok = f.region === region && f.binding === region && f.level === level;
        still = ok && last && last.x === f.x && last.y === f.y ? still + 1 : 0;
        last = f;
        return ok && still >= 3 ? f : null;
    }, label, ms, 200);
}

/**
 * Hold the arrow key toward tile (tx, ty) until the game leaves its level (the door fires). Sent the way the panel's
 * touch controls send it (`_sendTouchKey` → `dispatchGameKey`, with the keyCode the wasm game reads).
 */
async function toolsWalkInto(tc, panel, tx, ty, maxMs = 10000) {
    const f = toolsFacts();
    // ⛔ wasm: `readState`'s position can LAG the game (the touch-controls row's note); `botStatus` reads the player
    // itself, its centre (+8), so the direction comes from it when it reports
    const at = f.x !== null && f.y !== null ? { x: f.x - 8, y: f.y - 8 } : f.ctor;
    const dx = tx * 16 - at.x;
    const dy = ty * 16 - at.y;
    const code = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'ArrowLeft' : 'ArrowRight') : (dy < 0 ? 'ArrowUp' : 'ArrowDown');
    const k = { key: code, code, keyCode: { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[code] };
    const from = f.level;
    panel._sendTouchKey('keydown', k);
    const t0 = performance.now();
    try {
        while (performance.now() - t0 < maxMs && (toolsFacts().level === from || toolsFacts().level === null)) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((r) => setTimeout(r, STEP_MS));
        }
    } finally { panel._sendTouchKey('keyup', k); }
    const end = toolsFacts();
    tc.log(`walk ${code} to tile (${tx},${ty}): from ${JSON.stringify({ level: f.level, x: f.x, y: f.y, ctor: f.ctor })} `
        + `→ ${JSON.stringify({ level: end.level, x: end.x, y: end.y, ctor: end.ctor })} in ${Math.round(performance.now() - t0)} ms`);
    if (end.level === from) {
        // a walk that did not cross: what gates the game's input, and where the key went
        let st = null;
        try { st = JSON.parse(getSeedlingRegionGlue()?.adapter?._getFlash?.()?.botStatus?.() ?? 'null'); } catch { st = null; }
        const pick = (o, ks) => Object.fromEntries(ks.filter((n) => o && n in o).map((n) => [n, o[n]]));
        const sameId = document.querySelectorAll(`[id="${panel.flashObjectId}"]`).length;
        tc.log(`walk did not cross: status ${JSON.stringify(pick(st, ['receive_input', 'saw_input_refused', 'input', 'held',
            'armed', 'arm', 'loaded', 'menu', 'menu_state', 'cutscene', 'frozen', 'finished', 'dead_frames', 'tick_count', 'buffered']))}; `
            + `elements with the frame's id ${sameId}; `
            + `its canvases ${document.getElementById(panel.flashObjectId)?.contentDocument?.querySelectorAll?.('canvas')?.length ?? 'none'}; `
            + `focus ${document.activeElement?.tagName}#${document.activeElement?.id ?? ''}; held ${JSON.stringify(panel._heldKeys?.held?.() ?? null)}`);
    }
    return end.level !== from;
}

/** Record every `user:regionMove` published through the flash panel's dispatcher; `stop()` restores it. */
function toolsMoveRecorder() {
    const d = getSeedlingRegionGlue()?.getDispatcher?.();
    const moves = [];
    if (!d?.publish) return { moves, stop: () => {} };
    const orig = d.publish;
    d.publish = function publish(name, data, opts) {
        if (name === 'user:regionMove') moves.push({ ...data });
        return orig.call(this, name, data, opts);
    };
    return { moves, stop: () => { d.publish = orig; } };
}

const toolsRestartAndTeleport = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    const up = await atlasPresetOn(tc, runtime, ATLAS_PATH, TOOLS_START);
    if (!up) return;
    const { panel } = up;
    const glue = getSeedlingRegionGlue();
    const sameSpot = (a, b) => !!a && !!b && a.level === b.level && a.x === b.x && a.y === b.y;
    const born = await toolsSettledIn(tc, `[${runtime}] the new game stands in ${TOOLS_START}`, TOOLS_START, 0, 60000);
    tc.reportCondition(`[${runtime}] the new game stands in ${TOOLS_START} (level 0)`, !!born);
    if (!born) return;
    // ⛓ THIS ROW'S OWN STATE: the Playback Bot stopped (an earlier row may leave it running; this row walks by hand)
    const botPanel = getBotPanel();
    const bot = botPanel?.getBot?.() ?? botPanel ?? null;
    tc.log(`[${runtime}] the Playback Bot before this row: ${bot ? `active ${!!bot.isActive?.()}` : 'not mounted'}; stopped`);
    bot?.stop?.();
    const recorder = toolsMoveRecorder();
    try {
        // ── A WALKED EXIT: the owl's nest's stairs up, by keys ──
        toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
        const nest = await toolsSettledIn(tc, `[${runtime}] in the owl's nest for the walk`, TOOLS_OWLS, 2);
        if (!nest) { tc.reportCondition(`[${runtime}] in the owl's nest for the walk`, false); return; }
        const movesBefore = recorder.moves.length;
        const walkedOut = await toolsWalkInto(tc, panel, 3, 1, runtime === 'wasm' ? 20000 : 10000);
        const walked = walkedOut ? await toolsSettledIn(tc, `[${runtime}] the walked stairs landed in the start`, TOOLS_START, 0) : null;
        tc.reportCondition(`[${runtime}] WALKED: the stairs up crossed into ${TOOLS_START} (gameState, binding, game)`, !!walked);
        if (!walked) return;
        const walkedMove = recorder.moves.slice(movesBefore).find((m) => m.targetRegion === TOOLS_START) ?? null;

        // ── THE TOOL TELEPORT to the spot the walk landed on, from the same room ──
        toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
        const nest2 = await toolsSettledIn(tc, `[${runtime}] in the owl's nest for the teleport`, TOOLS_OWLS, 2);
        if (!nest2) { tc.reportCondition(`[${runtime}] in the owl's nest for the teleport`, false); return; }
        const pre = toolsFacts();
        const tpBefore = recorder.moves.length;
        panel.teleportLevelInput.value = String(walked.level);
        panel.teleportXInput.value = String(walked.ctor?.x);
        panel.teleportYInput.value = String(walked.ctor?.y);
        panel.rootElement.querySelector('.flash-panel-tp-go').click();
        const tp = await toolsSettledIn(tc, `[${runtime}] the Tools teleport landed in the start`, TOOLS_START, 0);
        const tpMoves = recorder.moves.slice(tpBefore);
        tc.log(`[${runtime}] WALKED ${JSON.stringify({ ...walked, move: walkedMove })}`);
        tc.log(`[${runtime}] TELEPORTED ${JSON.stringify({ ...(tp ?? toolsFacts()), moves: tpMoves, verdict: glue.lastTeleport })}`);
        tc.assertEqual(`[${runtime}] the teleport moved the AP region as the walk did (gameState and the binding in ${TOOLS_START})`,
            `${TOOLS_START}/${TOOLS_START}`, `${tp?.region ?? toolsFacts().region}/${tp?.binding ?? toolsFacts().binding}`);
        // the TILE: a walk's read can catch the player still sliding (measured y 262.3 on the JS page)
        const tileOf = (f) => (f ? `${f.level}:${Math.floor(f.x / 16)},${Math.floor(f.y / 16)}` : null);
        tc.assertEqual(`[${runtime}] the teleport landed on the walk's tile`, tileOf(walked), tileOf(tp));
        tc.assertEqual(`[${runtime}] ⚖ a teleport has no door: the move names none, and the binding's arrivedFrom is null (the walk's: the stairs)`,
            'null/null', `${JSON.stringify(tpMoves.map((m) => m.exitName).filter(Boolean)[0] ?? null)}/${JSON.stringify(tp ? tp.arrivedFrom : 'unsettled')}`);
        tc.assertEqual(`[${runtime}] the teleport adds no path entry (the Restart's warp shape)`, pre.pathLength, tp?.pathLength ?? null);
        tc.assertEqual(`[${runtime}] no warning and no location check from the teleport`, `${pre.warnings}/${pre.locationChecks}`,
            `${tp?.warnings ?? null}/${tp?.locationChecks ?? null}`);

        // ── A MAP CLICK'S TELEPORT into the dungeon, which the start has no door to. ⛓ CA-S4 (⚖ user
        // 2026-11-20T16:29:00Z, "Per-map option"): through the Region Graph's registered `flash.teleport` click action
        // (the "On click" strip's option), as a Graph click with only that action on runs it. ──
        const { runClickActions } = await import('../../regionView/clickActions.js');
        const clicked = runClickActions('regionGraph', 'region', { regionName: TOOLS_DUNGEON },
            { enabled: true, region: { 'flash.teleport': true }, location: {} }, {});
        const tpRun = clicked?.results?.find((r) => r.id === 'flash.teleport');
        tc.assertEqual(`[${runtime}] the Graph's flash.teleport action ran`, 'flash.teleport/true', `${tpRun?.id}/${tpRun?.result?.ok}`);
        const dungeon = await toolsSettledIn(tc, `[${runtime}] the region-graph teleport reached the dungeon`, TOOLS_DUNGEON, 3);
        tc.log(`[${runtime}] REGION CLICK ${JSON.stringify({ ...(dungeon ?? toolsFacts()), verdict: glue.lastTeleport })}`);
        tc.reportCondition(`[${runtime}] a Graph click's flash.teleport into ${TOOLS_DUNGEON} (no door from the start): gameState, the binding and the game reach it`, !!dungeon);
        tc.assertEqual(`[${runtime}] no warning from the region-graph teleport`, pre.warnings, toolsFacts().warnings);

        // ── ⛓ THE ORDERING WITNESS (rules-4's review): the binding's no-door arrival teleport goes first, the spot
        // second; the game must END at the spot, never at the region's first exit's spawn. A CROSS-level Go (from the
        // dungeon, level 3) and a SAME-level Go (inside the start region, level 0), each read off `botStatus` (the
        // player's centre = the spot + 8) once still. ──
        const goTo = async (label, spot) => {
            panel.teleportLevelInput.value = String(spot.level);
            panel.teleportXInput.value = String(spot.x);
            panel.teleportYInput.value = String(spot.y);
            panel.rootElement.querySelector('.flash-panel-tp-go').click();
            const at = await toolsSettledIn(tc, `[${runtime}] ${label} settled in ${TOOLS_START}`, TOOLS_START, spot.level);
            const noDoor = glue.binding?._arrivalSpawn?.() ?? null;
            tc.log(`[${runtime}] ORDER ${label}: asked ctor (${spot.x}, ${spot.y}); settled ${JSON.stringify(at ?? toolsFacts())}; `
                + `the no-door spawn ${JSON.stringify(noDoor && { level: noDoor.level, x: noDoor.x, y: noDoor.y, exit: noDoor.exitId })}; `
                + `verdict ${JSON.stringify(glue.lastTeleport)}`);
            tc.assertEqual(`[${runtime}] ORDER ${label}: the spot asked for is not the region's no-door spawn (the witness can tell them apart)`,
                true, !!noDoor && (noDoor.x !== spot.x || noDoor.y !== spot.y));
            tc.assertEqual(`[${runtime}] ORDER ${label}: the game settled at the spot (botStatus centre = spot + 8), not the no-door spawn`,
                `${spot.level}:${spot.x + 8},${spot.y + 8}`, at ? `${at.level}:${at.x},${at.y}` : 'unsettled');
        };
        await goTo('cross-level Go (level 3 -> 0)', { level: 0, x: 80, y: 128 });
        await goTo('same-level Go (level 0 -> 0)', { level: 0, x: 256, y: 256 });

        // ── RESTART: the Menu's, then the Tools button's, each from the owl's nest ──
        // ⛔ LAST, after the walk: the Restart's `expectBotArrivals` arms a wasm engine's arrival watch whenever one
        // exists (an earlier row's), and the watch HOLDS the landing until a bot goal that never comes here, so a
        // walk after it moves nothing (CI, seedling-js batch: `held: true`, 0 ticks). Main's handler; named, not fixed.
        toolsMove(readCurrentRegion(), TOOLS_OWLS, null);
        tc.reportCondition(`[${runtime}] the AP move reached the owl's nest`, !!await toolsSettledIn(tc, `[${runtime}] in the owl's nest`, TOOLS_OWLS, 2));
        window.centralRegistry.getPublicFunction('menuPanel', 'restart')();
        const menu = await toolsSettledIn(tc, `[${runtime}] the Menu's Restart landed at the start`, TOOLS_START, 0);
        tc.reportCondition(`[${runtime}] the Menu's Restart landed in ${TOOLS_START}`, !!menu);
        const menuVerdict = glue.lastRestart;
        toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
        await toolsSettledIn(tc, `[${runtime}] back in the owl's nest`, TOOLS_OWLS, 2);
        const button = panel.rootElement?.querySelector('.flash-panel-restart') ?? null;
        tc.assertEqual(`[${runtime}] Tools shows a Restart button on a Seedling preset`, true, !!button && button.style.display !== 'none');
        if (!button) return;
        const restartsBefore = glue.stats.restarts;
        button.click();
        const tools = await toolsSettledIn(tc, `[${runtime}] Tools ▸ Restart landed at the start`, TOOLS_START, 0);
        tc.log(`[${runtime}] Restart: Menu ${JSON.stringify(menu)} / Tools ${JSON.stringify(tools)}`);
        tc.assertEqual(`[${runtime}] Tools ▸ Restart lands where the Menu's Restart lands (level/x/y)`, true, sameSpot(menu, tools));
        tc.assertEqual(`[${runtime}] the glue's own Restart handler took it (a new verdict, the hop re-taken, one more restart)`,
            'true/true/1', `${glue.lastRestart !== menuVerdict}/${glue.lastRestart?.taken}/${glue.stats.restarts - restartsBefore}`);
        let held = null;
        try { held = JSON.parse(glue.adapter?._getFlash?.()?.botStatus?.() ?? 'null')?.held ?? null; } catch { held = null; }
        tc.log(`[${runtime}] after Tools ▸ Restart: the engines watching ${glue.lastRestart?.watching}; the game held ${held}`);
        assertNoDeathNoHalt(tc, runtime, up.rt);
    } finally {
        recorder.stop();
    }
});

export const seedlingJsRuntimeToolsRestartTeleport = toolsRestartAndTeleport('js');
export const seedlingWasmRuntimeToolsRestartTeleport = toolsRestartAndTeleport('wasm');

for (const [runtime, fn] of [['js', seedlingJsRuntimeToolsRestartTeleport], ['wasm', seedlingWasmRuntimeToolsRestartTeleport]]) {
    registerTest({
        id: `seedling-${runtime}-runtime-tools-restart-teleport`,
        name: `Seedling ${runtime === 'js' ? 'JS' : 'wasm'} runtime: Tools ▸ Restart lands as the Menu's; a Tools teleport updates what a walked exit does`,
        description: `On seedling_atlas with flashPanel.runtime = ${runtime}: the Menu's Restart from the owl's nest sets the reference spot `
            + 'and Tools ▸ Restart lands on it (the glue\'s own handler re-took the hop). Then a WALKED exit (the owl\'s nest stairs, '
            + 'by keys) against Tools ▸ Go to the spot it landed on: the same AP region in gameState and the binding, the same spot, '
            + 'no door named, no path entry, no warning. Then a Graph click\'s flash.teleport action (CA-S4) into the dungeon (no door from the start) reaches it.',
        testFunction: fn,
        category: seedlingRuntimeCategory(`seedling-${runtime}-runtime-tools-restart-teleport`),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── ⛓ RESTART ARRIVAL (⚖ the maintainer 2026-12-26, ecc3208b) ────────────────────────────────────────────────────────
// The original game, "Skip the menu" off, no bot walk under way, the walk engine loaded. The player stands in the start
// LEVEL, having come in by another door and walked on by hand. Restart leaves them on the menu; Play takes GameStart, whose
// teleport is still under way when the bot's goal comes. The walk must begin at the start spot, not at that door.
const MENU_START = 'level_0__r7c6';
const MENU_OTHER = 'level_2';

export const seedlingWasmRuntimeRestartArrival = async (tc) => withRuntimeRestored(tc, async () => {
    const menu = (fn, ...args) => window.centralRegistry.getPublicFunction('menuPanel', fn)(...args);
    const skipped = menu('isSkipMenuEnabled');
    const { setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    let bot = null, source = null;
    const undo = [];
    try {
        await setSkipMenuEnabled(true);
        const up = await atlasPresetOn(tc, 'wasm', DEEP_PRESET_PATH, MENU_START);
        if (!up) return;
        const born = await toolsSettledIn(tc, `the new game stands in ${MENU_START}`, MENU_START, 0, 60000);
        const start = `${BUILD_SPAWN.level}:${BUILD_SPAWN.x + 8},${BUILD_SPAWN.y + 8}`; // the game reports the middle of the player's tile
        tc.assertEqual('the new game stands at the real start', start, born && `${born.level}:${born.x},${born.y}`);
        if (!born || `${born.level}:${born.x},${born.y}` !== start) return;
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot', 5000, 100))?.getBot?.() ?? null;
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return;
        source = bot.getTargetSource();
        bot.setTargetSource('sphere');
        const listed = await tc.pollForCondition(() => (getSphereStateSingleton().getSphereData()?.length ?? 0) > 0, 'the sphere log', 10000, 100);
        tc.reportCondition('the sphere log is there', !!listed);
        bot.reset();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });

        // ⛓ THIS ROW'S OWN STATE: a walk an earlier row left (an engine still holding a room) is stopped, on every Seedling engine.
        // A Restart in a walk, with both engines loaded, is the next row's (`…-restart-two-engines`).
        const stopLeftWalks = () => getSeedlingRegionGlue().stopBotWalks();
        stopLeftWalks();

        // THE ORDER, from events and calls (nothing sampled on a timer: a busy runner fires it late): each teleport asked of
        // the game, each region entered, and each goal handed to the walk, with the glue's swap state as it came
        const order = [], through = [];
        const t0 = performance.now();
        const say = (what) => order.push(`${Math.round(performance.now() - t0)} ms ${what}`);
        const wrap = (o, fn, make) => {
            const was = Object.getOwnPropertyDescriptor(o, fn);
            o[fn] = make(o[fn]);
            undo.push(() => { if (was) Object.defineProperty(o, fn, was); else delete o[fn]; });
        };
        const { adapter } = getSeedlingRegionGlue();
        const controller = substrateRegistry.get('flash_seedling')?.getPlaybackController?.();
        // ⛓ THE ROW HOLDS ONE PUSH BACK (`holdPush`, set after the Restart): the start teleport's, until the bot's first goal
        // comes; at most HOLD_MS, then it goes and the row fails by name. Nothing else waits, and the `finally` lets go.
        const HOLD_MS = 10000;
        let holdPush = false, heldSince = null, heldOut = false;
        let goalSwap = null; // the swap state the first goal came to
        undo.push(() => { holdPush = false; });
        wrap(adapter, '_pushTick', (run) => function pushTick() {
            if (holdPush && this.queuedSwapLevel() === 0) {
                heldSince ??= performance.now();
                if (performance.now() - heldSince < HOLD_MS) return false;
                holdPush = false;
                heldOut = true;
            }
            return run.call(this);
        });
        wrap(adapter, 'teleport', (run) => function teleport(p) { say(`teleport ${p.level}:${p.x},${p.y}`); return run.call(this, p); });
        wrap(controller, 'walkTo', (run) => function walkTo(g) {
            const sw = getSeedlingRegionGlue().swapState();
            let live = null;
            try { live = JSON.parse(this._wasmEngine ? adapter._getFlash().botSeam() : 'null')?.beginEntry ?? null; } catch { live = null; }
            const tag = (be) => (be ? `${be['begin.level']}@${be['save.time']}` : null);
            say(`goal ${g?.name} (queued ${sw.queued}, pushes ${sw.pushes} on ${tag(sw.pushedOn)}, live ${tag(live)}, to level ${sw.toLevel})`);
            goalSwap ??= sw;
            holdPush = false;
            return run.call(this, g);
        });
        const onRegion = (e) => {
            if (e?.resync) return;
            through.push(e?.newRegion);
            say(`in ${e?.newRegion}`);
            if (warming && e?.newRegion !== MENU_START) { warming = false; bot.stop(); }
        };
        let warming = true;
        tc.eventBus.subscribe('gameState:regionChanged', onRegion);
        undo.push(() => tc.eventBus.unsubscribe?.('gameState:regionChanged', onRegion));

        // a first walk, stopped in the next room: the walk engine is loaded then, and answers the later Play at once
        await bot.play();
        const warm = await tc.pollForCondition(() => !warming, 'a first walk', 90000, 50);
        tc.reportCondition('a first walk, stopped', !!warm);
        await new Promise((r) => setTimeout(r, 1500)); // a crossing under way at the stop lands
        if (readCurrentRegion() !== MENU_OTHER) toolsMove(readCurrentRegion(), MENU_OTHER, null);
        await toolsSettledIn(tc, `in ${MENU_OTHER}`, MENU_OTHER, 2);
        toolsMove(MENU_OTHER, MENU_START, `${MENU_OTHER} -> ${MENU_START}`);
        const door = await toolsSettledIn(tc, `back in ${MENU_START} by its door`, MENU_START, 0);
        tc.reportCondition('premise: back in the start level at another spot', !!door && (door.x !== born.x || door.y !== born.y));
        const key = { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 };
        up.panel._sendTouchKey('keydown', key);
        await new Promise((r) => setTimeout(r, 400));
        up.panel._sendTouchKey('keyup', key);
        const stood = await toolsSettledIn(tc, 'walked on by hand', MENU_START, 0);
        await setSkipMenuEnabled(false);
        const left = stopLeftWalks();
        menu('restart');
        const { stoppedWalks, watching } = getSeedlingRegionGlue().lastRestart ?? {};
        tc.assertEqual('premise: no walk was under way at the Restart, and no engine was armed for its landing', '0+0 walks, 0 armed',
            `${left}+${stoppedWalks} walks, ${watching} armed`);
        tc.assertEqual('"Skip the menu" is off: Restart leaves the player on the menu', 'Menu', readCurrentRegion());

        const stats = () => controller?._wasmEngine?.stats ?? null;
        const before = structuredClone({ forced: stats()?.forced ?? null, awaited: stats()?.awaitedTeleports ?? 0 });
        // where the player stood: the engine's own read of each landing, in the landing's turn
        const landings = () => (controller?._wasmEngine?.arrivalReads ?? []).map(({ seam, status }) => ({ key: JSON.stringify(seam.beginEntry), level: status.level, x: status.x, y: status.y }));
        const old = new Set(landings().map((l) => l.key));
        tc.log(`ORDER of the first walk ${order.join(' | ')}; its engine ${JSON.stringify((stats()?.timeline ?? []).filter((r) => /begin|hold|re-arrive|adopt|release/.test(r.e)))}`);
        // The bot's goal follows the region change by a round trip to the worker, and the teleport's push by up to 100 ms, so
        // which of the two comes first is chance. Here the push waits for the goal: the case the fix is for, on every run.
        order.length = 0;
        through.length = 0;
        goalSwap = null;
        holdPush = true;
        await bot.play();
        const out = await tc.pollForCondition(() => through.some((r) => r !== 'Menu' && r !== MENU_START) || bot.getStatus().startsWith('error'),
            'the bot walks out of the start level', 90000, 50);
        const landed = landings().filter((l) => !old.has(l.key) && l.level === 0);
        const s = stats();
        tc.log(`ORDER ${order.join(' | ')}`);
        tc.log(`ORDER start ${born.x},${born.y}; before the Restart ${stood?.level}:${stood?.x},${stood?.y}; through ${through.join(' > ')}; `
            + `landed ${landed.map((l) => `${l.x},${l.y}`).join(' ')}; status "${bot.getStatus()}"; `
            + `engine ${JSON.stringify(s && { before, forced: s.forced, forcedBy: s.forcedBy, awaited: s.awaitedTeleports, refused: s.adoptRefused, adopted: s.adopted, held: s.held, blocked: s.holdBlocked, fallbacks: s.fallbacks })}`);
        const isTeleport = (o) => / teleport 0:/.test(o);
        tc.reportCondition(`the bot's goal came within ${HOLD_MS / 1000} s of the held start teleport`, !heldOut);
        tc.assertEqual('the teleport to the start was asked for before the bot\'s first goal came, and still waited then (the fix rests on that order)',
            '1 to level 0', `${goalSwap?.queued} to level ${goalSwap?.toLevel}`);
        tc.assertEqual('the first goal waited for that teleport (one more `awaitedTeleports`)', before.awaited + 1, s?.awaitedTeleports ?? null);
        tc.reportCondition('the bot took GameStart once', through.filter((r) => r === MENU_START).length === 1);
        tc.assertEqual('the walk began where a new game stands, from one landing in the start level', `${born.x},${born.y}`,
            landed.map((l) => `${l.x},${l.y}`).join(' '));
        tc.assertEqual('one teleport took them there: the bot asked for no second one', 1, order.filter(isTeleport).length);
        tc.reportCondition('the walk left the start level', !!out && !bot.getStatus().startsWith('error'));
    } finally {
        for (const u of undo) u();
        bot?.stop();
        if (source) bot.setTargetSource(source);
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-wasm-runtime-restart-arrival',
    name: 'Seedling wasm runtime: after a Restart with no bot walk under way, Play walks from the start spot',
    description: 'On seedling_playthrough on the original game (WebGPU), "Skip the menu" off: the player comes into the start level by another '
        + 'door and walks on by hand; the Menu\'s Restart leaves them on the menu, and Play takes the exit from there. The row holds the start teleport\'s push back until the bot\'s goal comes, so that '
        + 'the goal meets it under way on every run. The walk begins at the start spot.',
    testFunction: seedlingWasmRuntimeRestartArrival,
    category: 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ START IN FRONT (⚖ the maintainer 2026-12-26, 5240e52f) ───────────────────────────────────────────────────────
// A new game's start in front of the house is read from the sub-region partition, which the app has before any game is
// up. The row leaves every request for that file unanswered: for a new game, and for the same world loaded again.
export const seedlingStartInFront = async (tc) => withRuntimeRestored(tc, async () => {
    const glue = getSeedlingRegionGlue();
    const realFetch = window.fetch;
    const waiting = [];
    const sent = []; // the glue's own arrivals
    const { apply } = glue;
    const asText = (t) => `${t.level}:${t.x},${t.y}`;
    const START = asText(BUILD_SPAWN);
    const atStart = async (label) => {
        const f = await toolsSettledIn(tc, label, TOOLS_START, BUILD_SPAWN.level);
        tc.assertEqual(label, `${BUILD_SPAWN.x + 8},${BUILD_SPAWN.y + 8}`, f && `${f.x},${f.y}`); // the middle of the player's tile
        return !!f;
    };
    try {
        window.fetch = function held(url, ...rest) {
            if (!String(url?.url ?? url).includes('seedling-subregion-partition.json')) return realFetch.call(window, url, ...rest);
            return new Promise((resolve) => { waiting.push(() => resolve(realFetch.call(window, url, ...rest))); });
        };
        glue.apply = function seen(effects) {
            for (const e of effects ?? []) if (e.type === 'teleport') sent.push(asText(e));
            return apply.call(this, effects);
        };
        if (!await atlasPresetOn(tc, 'js', ATLAS_PATH, TOOLS_START)) return;
        if (!await atStart('a new game: the player stands in front of the house')) return;

        toolsMove(TOOLS_START, TOOLS_OWLS, null);
        const away = await toolsSettledIn(tc, `in ${TOOLS_OWLS}`, TOOLS_OWLS, 2);
        tc.reportCondition('premise: the player is in another room', !!away);
        sent.length = 0;
        const rulesJson = await (await realFetch.call(window, ATLAS_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: ATLAS_PATH });
        await loaded;
        await atStart('same world loaded again: the player stands in front of the house');
        tc.assertEqual('same world loaded again: one arrival took them there', START, sent.join(' '));
    } finally {
        for (const go of waiting) go();
        window.fetch = realFetch;
        delete glue.apply;
    }
});

registerTest({
    id: 'seedling-js-runtime-start-in-front',
    name: 'Seedling JS runtime: a new game starts in front of the house, also when the same world is loaded again',
    description: 'seedling_atlas on the JS runtime, no request for the region file answered: a new game starts in front of the house. Then the same world is '
        + 'loaded again with the player in another room: one arrival puts them back in front of the house.',
    testFunction: seedlingStartInFront,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ANOTHER WORLD LOADED (⚖ the maintainer 2026-12-27, 9d38c0b5) ────────────────────────────────────────────────────
// With "Skip the menu" off no start hop follows a load. The app kept the old world's region, sent the new game its arrival, and
// read the way back to the new rooms as the old region's door: the player was then said to be in the old world.
export const seedlingOtherWorldLoaded = async (tc) => withRuntimeRestored(tc, async () => {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const skipped = await isSkipMenuEnabled();
    const glue = getSeedlingRegionGlue();
    const { apply } = glue;
    const sent = [], through = []; // the glue's own arrivals; the regions the app has the player in
    const onRegion = (d) => { if (d?.newRegion && through.at(-1) !== d.newRegion) through.push(d.newRegion); };
    let bot = null, source = null;
    try {
        await setSkipMenuEnabled(true);
        if (!await atlasPresetOn(tc, 'js', ATLAS_PATH, TOOLS_START)) return;
        toolsMove(TOOLS_START, TOOLS_OWLS, null);
        const away = await toolsSettledIn(tc, `in ${TOOLS_OWLS}`, TOOLS_OWLS, 2);
        tc.reportCondition('premise: the player is away from the start level', !!away);
        if (!away) return;

        await setSkipMenuEnabled(false);
        glue.apply = function seen(effects) {
            for (const e of effects ?? []) if (e.type === 'teleport') sent.push(`${e.region} ${e.level}:${e.x},${e.y}`);
            return apply.call(this, effects);
        };
        tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
        const stale = getActivePanelInstance()?.adapter ?? null;
        const rulesJson = await (await fetch(PRESET_PATH)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH });
        await loaded;
        // the end of the new game's own load: its rooms are in and the game has been put to their start
        const up = await tc.pollForCondition(() => {
            const p = getActivePanelInstance();
            return !!p?.adapter && p.adapter !== stale && p._apLoadResult?.reset?.landed === true && !!p.seedlingPlaybackSurface()?.report;
        }, 'the new world\'s game is up, at its start', 30000, 50);
        tc.reportCondition('the new world\'s game is up, at its start', !!up);
        if (!up) return;
        tc.assertEqual('the new game got no arrival of the old world', '', sent.join(' '));
        tc.assertEqual('the app has the player on the menu of the new world', 'Menu', readCurrentRegion());
        tc.assertEqual('and had them nowhere else since the load', '', through.filter((r) => r !== 'Menu').join(' > '));

        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot', 5000, 100))?.getBot?.() ?? null;
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return;
        source = bot.getTargetSource();
        bot.setTargetSource('sphere');
        await tc.pollForCondition(() => (getSphereStateSingleton().getSphereData()?.length ?? 0) > 0, 'the sphere log', 10000, 100);
        bot.reset();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        await bot.play();
        const walked = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(GEN_APITEM) || bot.getStatus().startsWith('error'),
            'Play walks to the new world\'s item', 30000, 50);
        tc.log(`through ${through.join(' > ')}; sent ${sent.join(' ')}; status "${bot.getStatus()}"`);
        tc.reportCondition('Play walks to the new world\'s item', !!walked && snapshotFacts(tc).checked.has(GEN_APITEM));
        tc.assertEqual('by the menu into the new world\'s first room', GEN_START, through.filter((r) => r !== 'Menu').join(' > '));
    } finally {
        bot?.stop();
        if (source) bot.setTargetSource(source);
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        delete glue.apply;
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-js-runtime-other-world-loaded',
    name: 'Seedling JS runtime: another world is loaded, "Skip the menu" off, with the player away from the start',
    description: 'seedling_atlas on the JS runtime, the player in another level; then seedling_generated_room is loaded with "Skip the menu" off. '
        + 'The app has the player on the new world\'s menu, the new game gets no arrival of the old world, and Play walks to the new world\'s item.',
    testFunction: seedlingOtherWorldLoaded,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── A FRESHLY OPENED PAGE (⚖ the maintainer 2026-12-27, "First door") ───────────────────────────────────────────────
// With "Skip the menu" off nobody is in a Seedling region while the first Seedling game boots: the binding is parked. It dropped the
// page's boot report, and the first door was then taken for the boot: the player was put back to the start. A maze world parks the
// binding the same way, so the row plays Seedling, a maze world, Seedling. (That the JS game starts without ANY Seedling world before
// is not in reach here: `seedlingOtherWorldLoaded.test.js` holds it.)
export const seedlingFreshPageFirstDoor = async (tc) => withRuntimeRestored(tc, async () => {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const skipped = await isSkipMenuEnabled();
    const glue = getSeedlingRegionGlue();
    const { apply } = glue;
    const sent = [], through = []; // the glue's own arrivals; the regions the app has the player in
    const onRegion = (d) => { if (d?.newRegion && through.at(-1) !== d.newRegion) through.push(d.newRegion); };
    const load = async (path) => {
        const rulesJson = await (await fetch(path)).json();
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 15000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: path });
        await loaded;
    };
    let bot = null, source = null;
    try {
        await setSkipMenuEnabled(true);
        if (!await atlasPresetOn(tc, 'js', ATLAS_PATH, TOOLS_START)) return;
        await load('./presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const parked = await tc.pollForCondition(() => !glue.binding.active, 'the player is in a maze region', 15000, 50);
        tc.reportCondition('premise: no Seedling region is active', !!parked);
        if (!parked) return;

        await setSkipMenuEnabled(false);
        const stale = getActivePanelInstance()?.adapter ?? null, staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
        glue.apply = function seen(effects) {
            for (const e of effects ?? []) if (e.type === 'teleport') sent.push(e.region);
            return apply.call(this, effects);
        };
        tc.eventBus.subscribe('gameState:regionChanged', onRegion, 'tests');
        await load(DEEP_PRESET_PATH);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const ended = await tc.pollForCondition(() => {
            const p = getActivePanelInstance();
            return !!p?.adapter && p.adapter !== stale && p._apLoadResult !== staleLoad && !!p._apLoadResult;
        }, 'the game\'s own load ended', 60000, 50);
        const reset = ended ? getActivePanelInstance()._apLoadResult.reset : null;
        tc.reportCondition('the game starts: its load put the player to the start', reset?.landed === true);
        tc.assertEqual('on the menu nobody was moved', 'Menu, sent: ', `${readCurrentRegion()}, sent: ${sent.join(' ')}`);
        if (reset?.landed !== true) return;

        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot', 5000, 100))?.getBot?.() ?? null;
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return;
        source = bot.getTargetSource();
        bot.setTargetSource('sphere');
        await tc.pollForCondition(() => (getSphereStateSingleton().getSphereData()?.length ?? 0) > 0, 'the sphere log', 10000, 100);
        bot.reset();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        await bot.play();
        const rooms = () => through.filter((r) => r !== 'Menu');
        await tc.pollForCondition(() => rooms().length >= 2 || bot.getStatus().startsWith('error'), 'Play goes through the first door', 30000, 50);
        bot.stop();
        tc.log(`through ${through.join(' > ')}; sent ${sent.join(' ')}; status "${bot.getStatus()}"`);
        const [start, next] = rooms();
        tc.reportCondition('the first door leads on: the app has the player in the next region', !!next && next !== start);
        tc.assertEqual('the start\'s arrival was sent once, on leaving the menu', 1, sent.filter((r) => r === start).length);
    } finally {
        bot?.stop();
        if (source) bot.setTargetSource(source);
        tc.eventBus.unsubscribe('gameState:regionChanged', onRegion, 'tests');
        delete glue.apply;
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-js-runtime-fresh-page-first-door',
    name: 'Seedling JS runtime: a game that boots while no Seedling region is active, "Skip the menu" off: its first door leads on',
    description: 'seedling_atlas on the JS runtime, then a maze world, so that no Seedling region is active (as on a freshly opened page); then seedling_playthrough '
        + 'is loaded with "Skip the menu" off. The game starts, nobody is moved on the menu, and Play goes through the first door without being put back.',
    testFunction: seedlingFreshPageFirstDoor,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── THE COVER (⚖ the maintainer 2026-12-27): no play while the player isn't in one of the game's regions ──────────────
// With the Start button a person gets (an automated browser gets none by itself): the cover must not hide it.
export const seedlingJsCover = async (tc) => withRuntimeRestored(tc, async () => {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const { START_SETTING_KEY } = await import('../../flashPanel/seedlingSoundSettings.js');
    const { COVER_TEXT, appFrames, coverIn, moveTo, pageHearsKeys } = await import('./gameCoverTests.js');
    const [skipped, startBefore] = [await isSkipMenuEnabled(), await settingsManager.getSetting(START_SETTING_KEY, 'tests-auto')];
    try {
        await setSkipMenuEnabled(false);
        await settingsManager.updateSetting(START_SETTING_KEY, 'click', { persist: false });
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        const stale = getActivePanelInstance()?.adapter ?? null;
        const load = async () => {
            const rulesJson = await (await fetch(PRESET_PATH)).json();
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: rulesJson, selectedPlayerId: '1', sourceName: PRESET_PATH });
            await loaded;
        };
        await load();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const frame = () => document.getElementById(getActivePanelInstance()?.flashObjectId);
        const button = await tc.pollForValue(() => {
            const p = getActivePanelInstance();
            const b = p?.adapter && p.adapter !== stale ? frame()?.contentDocument?.querySelector('#btn-start') : null;
            return b && !b.disabled && b.style.display !== 'none' ? b : null;
        }, 'the game asks for its Start button', 60000, 50);
        tc.reportCondition('the game asks for its Start button', !!button);
        if (!button) return;
        const panel = getActivePanelInstance();
        const cover = () => coverIn(panel.swfContainer);
        tc.assertEqual('on the menu, before Start, there is no cover', 'Menu null', `${readCurrentRegion()} ${cover()}`);
        button.click();
        const covered = await tc.pollForCondition(() => cover() !== null, 'the cover comes', 60000, 50);
        tc.reportCondition('after Start the cover comes', !!covered);
        tc.reportCondition('and not before the rooms were in', panel._apLoadResult?.reset?.landed === true);
        const closed = () => `${cover()} keys ${pageHearsKeys(frame())} go ${!panel.rootElement.querySelector('.flash-panel-tp-go').disabled}`;
        tc.assertEqual('covered: the sentence, no keys, no teleport', `${COVER_TEXT} keys false go false`, closed());
        /** The game's own clock over 30 frames of the app. */
        const slots = async () => { const c = frame().contentWindow.__seedlingJsClock, a = c.slots; await appFrames(30); return c.slots - a; };
        tc.assertEqual('covered: the game stands still', 0, await slots());
        moveTo(GEN_START, 'GameStart');
        tc.assertEqual('after leaving the menu the game is open', 'null keys true go true', closed());
        const ran = await slots();
        tc.reportCondition(`and its clock runs (${ran} slots in 30 frames)`, ran > 0);
        await load();
        tc.assertEqual('the same world loaded again: covered again', `Menu ${COVER_TEXT} keys false go false`, `${readCurrentRegion()} ${closed()}`);
        tc.assertEqual('and still again', 0, await slots());
    } finally {
        await settingsManager.updateSetting(START_SETTING_KEY, startBefore, { persist: false });
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-js-runtime-cover',
    name: 'Seedling JS runtime: covered on the menu, after its Start button, and open in its region',
    description: 'seedling_generated_room on the JS runtime with its Start button and "Skip the menu" off: no cover before Start, the cover once the rooms are in '
        + '(no keys, no teleport, and the game stands still), gone after leaving the menu, and back when the same world is loaded again.',
    testFunction: seedlingJsCover,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ RESTART ARRIVAL, TWO ENGINES (⚖ the maintainer 2026-12-26, ecc3208b) ───────────────────────────────────────
// Generated rooms and real rooms each have their own walk engine, on the one game. The row leaves the generated rooms'
// engine loaded and watching (it walks a generated door), then the bot walks the real world and Restart comes in that walk,
// three times. One landing comes per Restart: the engine that has the goal must get it, or the bot stands for 15 s or gives up.
export const seedlingWasmRuntimeRestartTwoEngines = async (tc) => withRuntimeRestored(tc, async () => {
    const menu = (fn, ...args) => window.centralRegistry.getPublicFunction('menuPanel', fn)(...args);
    const skipped = menu('isSkipMenuEnabled');
    const { setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const controllerOf = (id) => substrateRegistry.get(id)?.getPlaybackController?.();
    const engineOf = (id) => controllerOf(id)?._wasmEngine ?? null;
    const [GEN, REAL] = ['flash_seedling_gen', 'flash_seedling'];
    let bot = null, source = null;
    try {
        await setSkipMenuEnabled(true);
        if (!await generatedPresetOn(tc, 'wasm')) return;
        getSeedlingRegionGlue().stopBotWalks(); // this row's own state
        controllerOf(GEN).walkTo({ kind: 'location', name: GEN_APITEM });
        const taken = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(GEN_APITEM) && engineOf(GEN)?.status().phase === 'held',
            'the generated room\'s item is walked to', 60000, 100);
        tc.reportCondition('the generated room\'s item is walked to', !!taken);
        if (!taken) return;
        controllerOf(GEN).walkTo({ kind: 'exit', name: GEN_EXIT });
        const crossed = await tc.pollForCondition(() => readCurrentRegion() === GEN_NEXT, 'a generated door is walked', 60000, 100);
        tc.reportCondition('a generated door is walked', !!crossed);
        if (!crossed) return;

        const up = await atlasPresetOn(tc, 'wasm', DEEP_PRESET_PATH, MENU_START);
        if (!up) return;
        const born = await toolsSettledIn(tc, `the new game stands in ${MENU_START}`, MENU_START, 0, 60000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot', 5000, 100))?.getBot?.() ?? null;
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!born || !bot) return;
        source = bot.getTargetSource();
        bot.setTargetSource('sphere');
        const listed = await tc.pollForCondition(() => (getSphereStateSingleton().getSphereData()?.length ?? 0) > 0, 'the sphere log', 10000, 100);
        tc.reportCondition('the sphere log is there', !!listed);
        bot.reset();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const other = engineOf(GEN)?.status() ?? null;
        tc.log(`TWO ENGINES: the generated rooms' engine ${JSON.stringify(other && { phase: other.phase, arriving: other.arriving, driving: other.driving })}`);
        tc.reportCondition('premise: the generated rooms\' engine is loaded, and its walk was never stopped', !!other && other.phase !== 'idle');

        await bot.play();
        const walks = () => engineOf(REAL)?.status().phase === 'playing' && toolsFacts().level === 0;
        for (let n = 1; n <= 3; n += 1) {
            const walking = await tc.pollForCondition(walks, `Restart ${n}: the bot walks in the start level`, 60000, 50);
            tc.reportCondition(`Restart ${n}: the bot walks in the start level`, !!walking);
            if (!walking) return;
            await new Promise((r) => setTimeout(r, 1000)); // some way from the start spot
            const [forced, held] = [engineOf(REAL).stats.forced, engineOf(GEN).stats.held];
            const t0 = performance.now();
            menu('restart');
            const verdict = getSeedlingRegionGlue().lastRestart;
            await new Promise((r) => setTimeout(r, 300)); // the stopped walk is over
            const again = await tc.pollForCondition(walks, `Restart ${n}: the bot walks again`, 40000, 50);
            const took = Math.round(performance.now() - t0);
            const s = engineOf(REAL).stats;
            tc.log(`TWO ENGINES ${n}: ${took} ms; stopped ${verdict?.stoppedWalks}, watching ${verdict?.watching}; ${JSON.stringify({ forcedBy: s.forcedBy, awaited: s.awaitedTeleports })}; bot "${bot.getStatus()}"`);
            tc.reportCondition(`Restart ${n}: the bot walks again`, !!again);
            tc.assertEqual(`Restart ${n}: its landing was there for the walk: no wait run out, no second teleport`, forced, s.forced);
            tc.assertEqual(`Restart ${n}: the generated rooms' engine took no landing`, held, engineOf(GEN).stats.held);
            if (!again) return;
        }
    } finally {
        bot?.stop();
        getSeedlingRegionGlue()?.stopBotWalks();
        if (source) bot.setTargetSource(source);
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-wasm-runtime-restart-two-engines',
    name: 'Seedling wasm runtime: Restart in a bot walk, after the bot also walked a generated world',
    description: 'On the original game (WebGPU): the Playback Bot\'s engine for generated rooms walks a door of seedling_generated_room, then the bot '
        + 'walks seedling_playthrough, and Restart is pressed three times during its walk. Each time it walks again from the start, '
        + 'without the 15 s wait for a landing that the other engine took.',
    testFunction: seedlingWasmRuntimeRestartTwoEngines,
    category: 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ CA-S4 / PANEL-CLICKS-2: A CLICK TELEPORTS ONLY THROUGH THE CLICKED PANEL'S OWN OPTION (js) ─────────────────────
//
// ⚖ user, session 84c8ab35, 2026-11-20T16:29:00Z, "Per-map option (Recommended)"; ⚖ the maintainer 2026-12-20 (6cbdbfed):
// each panel's "On click" strip has its own "Teleport in Flash", off at first, and the Flash panel has no box of its own.
// Each leg sets its own state (session-only click settings):
//   1. GRAPH: it seeds `false`; set on, a Graph click teleports; set off, it does not;
//   2. MAP DEFAULT OFF: the Map seeds `false`; a Map click does not teleport;
//   3. MAP ON: the Map's `flash.teleport` on, a Map click teleports;
//   4. REGIONS: a click on a location in the Regions panel teleports with that strip's box on, and not with it off; a
//      check that arrives from another panel or game teleports nobody (the teleport recorded, not made).
export async function seedlingJsRuntimeClickTeleport(tc) {
    return withRuntimeRestored(tc, async () => {
        const CA = await import('../../regionView/clickActions.js');
        const { getPanelInstances: mapPanels } = await import('../../regionMap/index.js');
        const { REGION_MAP_CLICK_ACTIONS_KEY } = await import('../../regionMap/regionMapClickActions.js');
        const { REGION_GRAPH_ORIGINATORS } = await import('../../regionGraph/regionGraphOriginators.js');
        const panelManager = (await import('../../../app/core/panelManager.js')).default;
        const GRAPH_KEY = 'moduleSettings.regionGraph.clickActions';
        const up = await atlasPresetOn(tc, 'js', ATLAS_PATH, TOOLS_START);
        if (!up) return;
        const { panel } = up;
        tc.reportCondition('[js] Flash registered flash.teleport for this teleport-capable game',
            !!CA.getClickAction('flash.teleport'));
        const overrides = [];
        const setSession = async (key, value) => {
            overrides.push(key);
            await settingsManager.updateSetting(key, value, { persist: false });
        };
        const only = (extra = {}) => ({ enabled: true, region: { 'path.route': false, 'path.checkAll': false,
            'regions.open': false, 'discovery.discover': false, ...extra }, location: { 'path.check': false } });
        const backToStart = async (label) => {
            toolsMove(readCurrentRegion(), TOOLS_START, null);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
            return toolsSettledIn(tc, `[js] ${label}: back in the start`, TOOLS_START, 0);
        };
        const staysOut = async (label) => {
            await new Promise((r) => setTimeout(r, 2500));
            const f = toolsFacts();
            tc.reportCondition(`[js] ${label}: no teleport (gameState in ${f.region}, the game on level ${f.level})`,
                f.region === TOOLS_START && f.level === 0);
        };
        let openedMap = false;
        try {
            // ── 1. THE GRAPH: off at first, then what its strip says ──
            await setSession(GRAPH_KEY, only());
            const seeded = await tc.pollForValue(async () => {
                const v = (await settingsManager.getSetting(GRAPH_KEY))?.region?.['flash.teleport'];
                return v === undefined ? null : { v };
            }, '[js] the Graph seeded flash.teleport', 5000, 100);
            tc.assertEqual('[js] GRAPH FIRST RUN: its flash.teleport starts OFF', false, seeded?.v);
            await setSession(GRAPH_KEY, only({ 'flash.teleport': true }));
            const g1 = CA.runClickActions('regionGraph', 'region', { regionName: TOOLS_DUNGEON }, await settingsManager.getSetting(GRAPH_KEY), {});
            tc.log(`[js] Graph click (on): ${JSON.stringify(g1?.results)}`);
            const inDungeon = await toolsSettledIn(tc, '[js] the Graph\'s own option teleported', TOOLS_DUNGEON, 3);
            tc.reportCondition('[js] GRAPH ON: its flash.teleport teleports', !!inDungeon);
            await backToStart('graph');
            await setSession(GRAPH_KEY, only({ 'flash.teleport': false }));
            CA.runClickActions('regionGraph', 'region', { regionName: TOOLS_DUNGEON }, await settingsManager.getSetting(GRAPH_KEY), {});
            await staysOut('GRAPH OFF');

            // ── 2. THE MAP STARTS OFF ──
            openedMap = mapPanels().length === 0;
            if (openedMap) await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2);
            const map = await tc.pollForValue(() => {
                const p = mapPanels()[0];
                return p?.getDebugState?.()?.hasModel ? p : null;
            }, '[js] the Region Map has its model', 15000, 100);
            if (!map) { tc.reportCondition('[js] the Region Map opened on the atlas', false); return; }
            await map.clickActionsReady;
            await setSession(REGION_MAP_CLICK_ACTIONS_KEY, only());
            await tc.pollForCondition(() => JSON.stringify(map.clickActions?.region?.['path.route']) === 'false', '[js] the Map holds the row\'s actions', 3000, 50);
            panel._registerClickActions(); // a registration: the Map's strip seeds its own value
            const mapSeed = await tc.pollForValue(() => {
                const v = map.clickActions?.region?.['flash.teleport'];
                return v === undefined ? null : { v };
            }, '[js] the Map seeded flash.teleport', 5000, 100);
            tc.assertEqual('[js] MAP: its flash.teleport starts OFF (seeded false)', false, mapSeed?.v);
            const frame = [...map.frames.values()].find((f) => f.key === TOOLS_DUNGEON)
                ?? [...map.frames.values()].find((f) => (map.view?.get()?.displayGroups?.get(f.key)?.members ?? []).includes(TOOLS_DUNGEON));
            tc.reportCondition(`[js] the Map draws ${TOOLS_DUNGEON}`, !!frame);
            if (!frame) return;
            const m1 = await map.clickAt(frame);
            tc.log(`[js] Map click (OFF): ${JSON.stringify(m1?.result)}`);
            tc.reportCondition('[js] MAP OFF: the click runs no flash.teleport', !(m1?.result?.results ?? []).some((r) => r.id === 'flash.teleport'));
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
            await staysOut('MAP OFF');

            // ── 3. THE MAP'S OPTION ON: a Map click teleports ──
            await setSession(REGION_MAP_CLICK_ACTIONS_KEY, only({ 'flash.teleport': true }));
            await tc.pollForCondition(() => map.clickActions?.region?.['flash.teleport'] === true, '[js] the Map holds flash.teleport on', 3000, 50);
            const m2 = await map.clickAt(frame);
            tc.log(`[js] Map click (ON): ${JSON.stringify(m2?.result)}`);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
            const viaMap = await toolsSettledIn(tc, '[js] the Map\'s option teleported', TOOLS_DUNGEON, 3);
            tc.reportCondition('[js] MAP ON: a Map click teleports into the dungeon', !!viaMap);
            await backToStart('map');

            // ── 4. THE REGIONS PANEL has its own box; nobody else's check teleports ──
            const asked = [];
            const realTp = panel._teleportToLocation;
            panel._teleportToLocation = (name) => { asked.push(name); };
            try {
                const [regionName, held] = [...(tc.stateManager.getStaticData?.()?.regions ?? [])].find(([, r]) => r.locations?.length > 0) ?? [];
                const loc = held?.locations?.[0]?.name ?? null;
                tc.reportCondition(`[js] the world has a location ("${loc}" in ${regionName})`, !!loc);
                if (!loc) return;
                const d = getSeedlingRegionGlue()?.getDispatcher?.();
                for (const originator of ['tests-non-map', REGION_GRAPH_ORIGINATORS.check, 'regionMapCheck']) {
                    d?.publish?.('user:locationCheck', { locationName: loc, regionName, originator }, { initialTarget: 'bottom' });
                }
                await new Promise((r) => setTimeout(r, 500));
                tc.assertEqual('[js] another panel\'s or a game\'s check teleports nobody', '[]', JSON.stringify(asked));
                const { mountPanelClickStrip } = await import('../../regionView/panelClickStrip.js');
                const REGIONS_KEY = 'moduleSettings.regions.clickActions';
                for (const [on, expected] of [[false, []], [true, [loc]]]) {
                    await setSession(REGIONS_KEY, { enabled: true, location: { 'path.check': false, 'flash.teleportLocation': on } });
                    const strip = mountPanelClickStrip({ panelId: 'regions', host: document.createElement('div'), eventBus: tc.eventBus });
                    try {
                        await strip.ready;
                        asked.length = 0;
                        strip.run({ regionName, locationName: loc }, {});
                        tc.assertEqual(`[js] REGIONS: its teleport box ${on ? 'ON teleports to the location' : 'OFF teleports nobody'}`,
                            JSON.stringify(expected), JSON.stringify(asked));
                    } finally { strip.destroy(); }
                }
            } finally {
                panel._teleportToLocation = realTp;
            }
        } finally {
            for (const k of new Set(overrides)) await settingsManager.clearOverride(k);
            if (openedMap) {
                try { await panelManager.destroyPanelByComponentType('regionMapPanel'); } catch (e) { tc.log(`close the Map: ${e.message}`); }
            }
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        }
    });
}

registerTest({
    id: 'seedling-js-runtime-click-teleport',
    name: 'Seedling JS runtime: a click teleports only through the clicked panel\'s own "On click" option',
    description: 'On seedling_atlas with flashPanel.runtime = js. The Graph\'s and the Map\'s flash.teleport start off: no '
        + 'teleport; turned on, a click teleports into the dungeon. The Regions panel\'s own box teleports to the clicked location '
        + 'when it is on and nobody when it is off. A location check from another panel or a game teleports nobody.',
    testFunction: seedlingJsRuntimeClickTeleport,
    category: seedlingRuntimeCategory('seedling-js-runtime-click-teleport'),
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── CLICK-OPTIONS-1: IN LOOP MODE NOBODY TELEPORTS BY HAND (js) ─────────────────────
//
// ⚖ the maintainer 2026-12-27 (5f658445): "Disable these options in Loop mode. Also the Flash panel's own teleport."
export async function seedlingJsRuntimeTeleportLoopMode(tc) {
    return withRuntimeRestored(tc, async () => {
        const CA = await import('../../regionView/clickActions.js');
        const up = await atlasPresetOn(tc, 'js', ATLAS_PATH, TOOLS_START);
        if (!up) return;
        const root = up.panel.rootElement;
        const buttons = () => ['.flash-panel-tp-go', '.flash-panel-tp-region-go', '.flash-panel-tp-location-go'].map((c) => root.querySelector(c));
        const off = () => buttons().every((b) => b?.disabled) && root.querySelector('.flash-panel-tp-off').style.display !== 'none';
        const gs = getGameStateSingleton();
        const click = () => CA.runClickActions('regionGraph', 'region', { regionName: TOOLS_DUNGEON }, { enabled: true, region: { 'flash.teleport': true } }, {}).results.find((r) => r.id === 'flash.teleport');
        const was = gs.isLoopModeActive === true;
        try {
            gs.setLoopModeActive(false);
            tc.reportCondition('[js] Loop mode off: the three Go buttons can be pressed', !off() && buttons().every((b) => b && !b.disabled));
            gs.setLoopModeActive(true);
            tc.reportCondition('[js] Loop mode on: they are grey, with the reason under them', await tc.pollForCondition(off, '[js] the buttons grey', 5000, 50));
            const refused = click();
            up.panel._teleportToRegion(TOOLS_DUNGEON);
            await new Promise((r) => setTimeout(r, 2500));
            const f = toolsFacts();
            tc.reportCondition(`[js] Loop mode on: neither the map option nor the panel teleports (gameState in ${f.region}, the game on level ${f.level}; "${refused?.refusal}")`,
                f.region === TOOLS_START && f.level === 0 && refused?.refusal === CA.ONLY_BY_THE_QUEUE);
            gs.setLoopModeActive(false);
            click();
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
            tc.reportCondition('[js] Loop mode off again: the option teleports',
                !!await toolsSettledIn(tc, '[js] the option teleported', TOOLS_DUNGEON, 3) && !off());
        } finally {
            gs.setLoopModeActive(was);
        }
    });
}

registerTest({
    id: 'seedling-js-runtime-teleport-loop-mode',
    name: 'Seedling JS runtime: no teleport by hand in Loop mode',
    description: 'On seedling_atlas with flashPanel.runtime = js. In Loop mode the Flash panel\'s three Go buttons are grey and say why, and a map\'s '
        + '"Teleport there in Flash" does nothing; with Loop mode off it teleports into the dungeon.',
    testFunction: seedlingJsRuntimeTeleportLoopMode,
    category: seedlingRuntimeCategory('seedling-js-runtime-teleport-loop-mode'),
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── CLICK-OPTIONS-1: A PANEL'S CLICKS IN A SEEDLING ROOM IN LOOP MODE, AND THE GAME'S OWN (both runtimes) ─────────────
//
// ⚖ the maintainer 2026-12-27 (688475b1): in Loop mode no panel's click acts at once. The game's own check, its own exits and the
// Restart are no panel's click: they work as before. Real clicks on the cards; the exit is walked by keys.
const seedlingLoopPanelClicks = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    const { NOTHING_HERE, refusalOf } = await import('./mazeLeaveEndsWalkTests.js');
    const up = await atlasPresetOn(tc, runtime, ATLAS_PATH, TOOLS_START);
    if (!up) return;
    const { panel } = up;
    const born = await toolsSettledIn(tc, `[${runtime}] the new game stands in ${TOOLS_START}`, TOOLS_START, 0, 60000);
    tc.reportCondition(`[${runtime}] the new game stands in ${TOOLS_START}`, !!born);
    if (!born) return;
    const botPanel = getBotPanel();
    (botPanel?.getBot?.() ?? botPanel)?.stop?.();
    const gs = getGameStateSingleton();
    const was = gs.isLoopModeActive === true;
    const DISCOVERY = 'moduleSettings.discovery.enableDiscoveryMode';
    const KEYS = ['moduleSettings.exits.clickActions', 'moduleSettings.locations.clickActions', DISCOVERY];
    const checked = (name) => (tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []).includes(name);
    const show = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
    const card = async (kind, name) => {
        show(`${kind}sPanel`);
        const el = await tc.pollForValue(() => [...document.querySelectorAll(`.${kind}-card[data-${kind}]`)]
            .find((c) => JSON.parse(decodeURIComponent(c.dataset[kind])).name === name), `[${runtime}] the card of "${name}"`, 10000, 50);
        tc.reportCondition(`[${runtime}] the ${kind}s panel shows "${name}"`, !!el);
        return el;
    };
    const showAllBack = showAllOff();
    try {
        await settingsManager.updateSetting(KEYS[0], { enabled: true, exit: { 'path.takeExit': 'now' } }, { persist: false });
        await settingsManager.updateSetting(KEYS[1], { enabled: true, location: { 'path.check': 'now' } }, { persist: false });
        gs.setLoopModeActive(true);
        await settingsManager.updateSetting(DISCOVERY, false, { persist: false });
        const snapshot = tc.stateManager.getLatestStateSnapshot();
        const open = [...tc.stateManager.getStaticData().locations.values()].map((l) => l.name)
            .filter((name) => snapshot.locationReachability?.[name] === 'reachable' && !checked(name));
        const stairs = `${TOOLS_START} -> ${TOOLS_OWLS}`;
        const exit = tc.stateManager.getStaticData().regions.get(TOOLS_START).exits.find((e) => e.connected_region === TOOLS_OWLS)?.name;
        tc.reportCondition(`[${runtime}] a location in reach (${open[0]}) and the exit to ${TOOLS_OWLS} (${exit})`, !!open[0] && !!exit);
        if (!open[0] || !exit) return;

        (await card('exit', exit))?.click();
        (await card('location', open[0]))?.click();
        await new Promise((r) => { setTimeout(r, 1000); });
        tc.assertEqual(`[${runtime}] a panel's click goes through no exit and checks nothing`, `${TOOLS_START}, 0, false`,
            `${toolsFacts().region}, ${toolsFacts().level}, ${checked(open[0])}`);
        tc.assertEqual(`[${runtime}] both panels say so`, `${NOTHING_HERE} / ${NOTHING_HERE}`, `${refusalOf('exits')} / ${refusalOf('locations')}`);

        // The game's own check, as the glue reports it.
        const mana = gs.getCurrentMana?.() ?? gs.currentMana;
        getSeedlingRegionGlue()._locationCheck({ location: open[0], ledgerId: 'tests' });
        tc.reportCondition(`[${runtime}] the game's own check of "${open[0]}" counts`, !!await tc.pollForCondition(() => checked(open[0]), `[${runtime}] the check`, 10000, 50));
        tc.assertEqual(`[${runtime}] and Loops takes nothing for it`, mana, gs.getCurrentMana?.() ?? gs.currentMana);

        // The game's own exit, walked by keys.
        show('flashPanel');
        toolsMove(TOOLS_START, TOOLS_OWLS, stairs);
        const nest = await toolsSettledIn(tc, `[${runtime}] in the owl's nest`, TOOLS_OWLS, 2);
        tc.reportCondition(`[${runtime}] in the owl's nest`, !!nest);
        if (!nest) return;
        const out = await toolsWalkInto(tc, panel, 3, 1, runtime === 'wasm' ? 20000 : 10000);
        tc.reportCondition(`[${runtime}] the stairs walked by keys lead back to ${TOOLS_START}`,
            out && !!await toolsSettledIn(tc, `[${runtime}] the stairs landed in the start`, TOOLS_START, 0));

        // The control: Loop mode off, the same click goes through.
        gs.setLoopModeActive(false);
        await settingsManager.updateSetting(DISCOVERY, false, { persist: false });
        (await card('exit', exit))?.click();
        show('flashPanel');
        tc.reportCondition(`[${runtime}] Loop mode off: the click goes through to ${TOOLS_OWLS}`, !!await toolsSettledIn(tc, `[${runtime}] the click landed`, TOOLS_OWLS, 2));

        // Restart in Loop mode, last (it holds a wasm landing).
        gs.setLoopModeActive(true);
        window.centralRegistry.getPublicFunction('menuPanel', 'restart')();
        tc.reportCondition(`[${runtime}] Loop mode on: the Menu's Restart lands in ${TOOLS_START}`, !!await toolsSettledIn(tc, `[${runtime}] the Restart landed`, TOOLS_START, 0));
        assertNoDeathNoHalt(tc, runtime, up.rt);
    } finally {
        showAllBack();
        loopStateSingleton.clearQueue();
        gs.setLoopModeActive(was);
        for (const k of KEYS) await settingsManager.clearOverride(k);
        show('flashPanel');
    }
});

for (const runtime of ['js', 'wasm']) {
    const id = `seedling-${runtime}-runtime-loop-panel-clicks`;
    registerTest({
        id,
        name: `Seedling ${runtime === 'js' ? 'JS' : 'wasm'} runtime: in Loop mode a panel's click does nothing, the game's own check, exit and Restart work`,
        description: `On seedling_atlas with flashPanel.runtime = ${runtime}, Loop mode on: a click on an exit's and on a location's card does nothing and `
            + 'both panels say so; the check the game reports counts and costs nothing; the stairs walked by keys lead out; the Menu\'s Restart lands. '
            + 'With Loop mode off the exit\'s card goes through.',
        testFunction: seedlingLoopPanelClicks(runtime),
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── rules-er-layout-to-client: a room's shuffled staircases, laid out over the committed Seedling Playthrough ─────

const SHUFFLED_PATH = './presets/seedling_playthrough/AP_1/AP_1_rules.json';

/** A layout of the pool the rules themselves declare: each down joined to the up `by` further on, no place to itself. */
function someStaircaseLayout(rules) {
    const effect = rules.world['1'].option_effects.find((e) => e.kind === 'entrance_shuffle');
    const [downs, ups] = Object.keys(effect.target_groups).map((g) => effect.exits.filter((e) => e.group === g));
    const by = ups.findIndex((_, k) => k > 0 && downs.every((d, i) => d.place !== ups[(i + k) % ups.length].place));
    const er = Object.fromEntries([...effect.exits, ...effect.fixed].map((e) => [e.exit,
        { group: e.group, type: 'two_way', reverse: e.reverse, shuffle: effect.exits.includes(e) }]));
    return { er, block: { algorithm: 'ger', coupled: true, target_group_lookup: effect.target_groups,
        source: { ...effect.source, option: effect.option },
        placements: downs.flatMap((d, i) => { const u = ups[(i + by) % ups.length]; return [{ exit: d.exit, target: u.exit }, { exit: u.exit, target: d.exit }]; }) } };
}

export async function seedlingJsRuntimeShuffledStaircases(tc) {
    return withRuntimeRestored(tc, async () => {
        const committed = await (await fetch(SHUFFLED_PATH)).json();
        const layout = someStaircaseLayout(committed);
        const doorIn = (doc, name) => {
            for (const [region, s] of Object.entries(doc.preset_sidecars['1'])) {
                const door = s.playable_payload?.exits?.find((d) => d.exitName === name);
                if (door) return { region, level: s.playable_payload.level, door };
            }
            return null;
        };
        const start = committed.start_regions['1'].default[0];
        const startRegion = committed.preset_sidecars['1'][start] ? start
            : committed.regions['1'][start].exits[0].connected_region;
        // The staircase of the start's own level: out through it, and back through the one it is joined to.
        const startLevel = committed.preset_sidecars['1'][startRegion].playable_payload.level;
        const out = layout.block.placements.map((p) => ({ ...p, from: doorIn(committed, p.exit), to: doorIn(committed, p.target) })).find((p) => p.from.level === startLevel);
        const beside = doorIn(committed, layout.er[out.exit].reverse).door.target_spawn; // the original way back lands beside it
        tc.log(`[js] ${out.exit}: the original leads to ${out.from.door.targetRegion}, this layout to ${out.to.region} (level ${out.to.level})`);

        const staleAdapter = getActivePanelInstance()?.adapter ?? null;
        const staleLoad = getActivePanelInstance()?._apLoadResult ?? null; // the panel keeps the last row's until the new load lands
        await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 30000); // a large preset
        tc.eventBus.publish('files:jsonLoaded', { jsonData: layOutEntrances(committed, '1', layout), selectedPlayerId: '1', sourceName: SHUFFLED_PATH });
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
        const panel = await tc.pollForValue(() => {
            const p = getActivePanelInstance();
            return p?.transport === 'js' && p.adapter && p.adapter !== staleAdapter && p._initRuntime === 'js'
                && p._apLoadResult && p._apLoadResult !== staleLoad ? p : null;
        }, '[js] the flash panel mounted the JS runtime page and finished its AP load', 40000, 250);
        tc.assertEqual('[js] the AP load is ok (the rooms, laid out, were delivered)', true, panel?._apLoadResult?.ok === true && !!panel._seedlingRealSet);
        if (!panel?._apLoadResult?.ok) return;
        const rt = await tc.pollForValue(() => { const x = frameOf(panel)?.__seedlingJsRuntime ?? null; return x?.run ? x : null; },
            '[js] the JS runtime page is running', 15000, 200);
        const at = await tc.pollForCondition(() => readCurrentRegion() === startRegion && !!rt?.run, `[js] gameState is in ${startRegion}`, 15000, 200);
        tc.reportCondition(`[js] the game runs and gameState is in ${startRegion}`, !!at);
        if (!at) return;
        const up = { panel, rt };
        const exits = tc.stateManager.getStaticData()?.regions?.get?.(out.from.region)?.exits ?? [];
        tc.assertEqual('[js] the logic leads the staircase where the layout does', out.to.region, exits.find((e) => e.name === out.exit)?.connected_region ?? null);
        const glue = getSeedlingRegionGlue();
        const stood = glue.teleportTool({ region: out.from.region, level: out.from.level, ...beside });
        tc.reportCondition(`[js] the player stands beside the staircase of level ${out.from.level} (${stood?.why ?? 'placed'})`,
            stood?.taken === true && !!await toolsSettledIn(tc, '[js] beside the staircase', out.from.region, out.from.level));
        const recorder = toolsMoveRecorder();
        try {
            await toolsWalkInto(tc, up.panel, ...out.from.door.exit_tiles[0]);
            const there = await toolsSettledIn(tc, `[js] through the staircase into ${out.to.region}`, out.to.region, out.to.level);
            tc.reportCondition(`[js] the game loaded level ${out.to.level} and the region is ${out.to.region}: the layout's, not the original's`, !!there);
            if (!there) return;
            await toolsWalkInto(tc, up.panel, ...out.to.door.exit_tiles[0]);
            tc.reportCondition(`[js] the way back leads back to ${out.from.region}`,
                !!await toolsSettledIn(tc, `[js] back in ${out.from.region}`, out.from.region, out.from.level));
            tc.assertEqual('[js] two region moves, through the two joined staircases', JSON.stringify([out.exit, out.target]),
                JSON.stringify(recorder.moves.map((m) => m.exitName)));
        } finally { recorder.stop(); }
        assertNoDeathNoHalt(tc, 'js', up.rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-shuffled-staircases',
    name: 'Seedling JS runtime: rules laid out with a room\'s shuffled staircases play with them, both ways',
    description: 'On seedling_playthrough (JS): the committed rules, laid out with a layout made from the pool they declare '
        + '(what the client does for a room whose option is on). The logic leads the start level\'s staircase where the layout '
        + 'does; walked by keys, the game loads that room and the way back leads back.',
    testFunction: seedlingJsRuntimeShuffledStaircases,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛔ THE RESTART HOLD: a Restart with no walk arms nothing, so a hand walk after it moves (wasm) ─────────────────
//
// `handleMenuRestart` used to arm the wasm engine's arrival watch (`expectBotArrivals`) unconditionally. The watch
// HOLDS the landing until the bot's next goal, and with no walk none comes: a hand walk after a Restart heard its key
// and did not tick (CI, seedling-js batch: `held: true`, `tick_count` 0). The engines are module-level, so it shows
// only after an EARLIER engine use. This row makes that use itself: a Playback Bot walk (the owl's nest stairs, by the
// controller), stopped once it lands. Then the Menu's Restart with no bot walking, an AP move into the owl's nest, and
// the same stairs by KEYS. The fix arms only behind a stopped walk, as `teleportTool` does.

const restartNoWalkHandWalk = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    const up = await atlasPresetOn(tc, runtime, ATLAS_PATH, TOOLS_START);
    if (!up) return;
    const { panel } = up;
    const glue = getSeedlingRegionGlue();
    const born = await toolsSettledIn(tc, `[${runtime}] the new game stands in ${TOOLS_START}`, TOOLS_START, 0, 60000);
    tc.reportCondition(`[${runtime}] the new game stands in ${TOOLS_START} (level 0)`, !!born);
    if (!born) return;
    // ⛓ THIS ROW'S OWN STATE: the Playback Bot stopped (this row's walks are the controller's and the keys')
    const botPanel = getBotPanel();
    const bot = botPanel?.getBot?.() ?? botPanel ?? null;
    tc.log(`[${runtime}] the Playback Bot before this row: ${bot ? `active ${!!bot.isActive?.()}` : 'not mounted'}; stopped`);
    bot?.stop?.();
    const heldNow = () => {
        try { return JSON.parse(glue.adapter?._getFlash?.()?.botStatus?.() ?? 'null')?.held ?? null; } catch { return null; }
    };

    // ── THE EARLIER ENGINE USE: a controller walk up the owl's nest stairs ──
    toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
    const nest = await toolsSettledIn(tc, `[${runtime}] in the owl's nest for the bot walk`, TOOLS_OWLS, 2);
    if (!nest) { tc.reportCondition(`[${runtime}] in the owl's nest for the bot walk`, false); return; }
    const controller = substrateRegistry.get('flash_seedling')?.getPlaybackController?.() ?? null;
    const answer = controller?.walkTo?.({ kind: 'exit', name: `${TOOLS_OWLS} -> ${TOOLS_START}` }) ?? null;
    const botWalked = await toolsSettledIn(tc, `[${runtime}] the bot walk landed in the start`, TOOLS_START, 0, 90000);
    tc.log(`[${runtime}] the bot walk: answer ${JSON.stringify(answer)}; refusal ${JSON.stringify(controller?.lastRefusal ?? null)}; `
        + `status ${JSON.stringify(controller?.status?.() ?? null)}`);
    tc.reportCondition(`[${runtime}] the bot walk (the earlier engine use) crossed into ${TOOLS_START}`, !!botWalked);
    if (!botWalked) return;
    // ⛓ THIS ROW'S OWN STATE: BOTH Seedling controllers stopped, not only this walk's. An earlier row can leave the
    // generated-room controller non-idle (measured in the seedling-wasm batch: the Restart counted 1 walk, 2 watching),
    // and a busy controller IS a walk to `stopBotWalks`. Its engine stays, so the unconditional arm still had one.
    const controllers = ['flash_seedling', 'flash_seedling_gen']
        .map((id) => [id, substrateRegistry.get(id)?.getPlaybackController?.() ?? null]).filter(([, c]) => !!c);
    const phases = () => Object.fromEntries(controllers.map(([id, c]) => {
        const w = c.status?.()?.wasm ?? null;
        return [id, { busy: c.busy?.() ?? null, engine: w && { phase: w.phase, driving: w.driving, gate: w.gate, frozen: w.frozen } }];
    }));
    tc.log(`[${runtime}] the controllers after the bot walk: ${JSON.stringify(phases())}; stopped`);
    for (const [, c] of controllers) c.stop();
    const idle = await tc.pollForCondition(() => controllers.every(([, c]) => c.busy?.() === false),
        `[${runtime}] every Seedling controller is idle after the stop`, 15000, 100);
    tc.log(`[${runtime}] the controllers before the Restart: ${JSON.stringify(phases())}`);
    tc.reportCondition(`[${runtime}] every Seedling controller is idle (no walk in flight for the Restart)`, !!idle);
    if (runtime === 'wasm') {
        tc.assertEqual(`[${runtime}] a wasm engine exists (the Restart has something it could arm)`, true,
            !!controller?.status?.()?.wasm);
    }

    // ── THE RESTART, no bot walking ──
    toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
    tc.reportCondition(`[${runtime}] the AP move reached the owl's nest`, !!await toolsSettledIn(tc, `[${runtime}] in the owl's nest`, TOOLS_OWLS, 2));
    window.centralRegistry.getPublicFunction('menuPanel', 'restart')();
    const landed = await toolsSettledIn(tc, `[${runtime}] the Menu's Restart landed at the start`, TOOLS_START, 0);
    tc.reportCondition(`[${runtime}] the Menu's Restart landed in ${TOOLS_START}`, !!landed);
    tc.log(`[${runtime}] the Restart: ${JSON.stringify(glue.lastRestart)}; the game held ${heldNow()}`);
    tc.assertEqual(`[${runtime}] the Restart stopped no walk and armed no arrival watch (stoppedWalks/watching)`,
        '0/0', `${glue.lastRestart?.stoppedWalks}/${glue.lastRestart?.watching}`);

    // ── A HAND WALK after it: the same stairs, by keys ──
    toolsMove(TOOLS_START, TOOLS_OWLS, `${TOOLS_START} -> ${TOOLS_OWLS}`);
    const nest2 = await toolsSettledIn(tc, `[${runtime}] in the owl's nest for the hand walk`, TOOLS_OWLS, 2);
    if (!nest2) { tc.reportCondition(`[${runtime}] in the owl's nest for the hand walk`, false); return; }
    tc.assertEqual(`[${runtime}] nothing is held before the hand walk`, false, heldNow() === true);
    const walkedOut = await toolsWalkInto(tc, panel, 3, 1, runtime === 'wasm' ? 20000 : 10000);
    const walked = walkedOut ? await toolsSettledIn(tc, `[${runtime}] the hand walk landed in the start`, TOOLS_START, 0) : null;
    tc.reportCondition(`[${runtime}] after the Restart, the hand walk up the stairs crossed into ${TOOLS_START} (the player moved)`, !!walked);
    tc.assertEqual(`[${runtime}] nothing is held after the hand walk`, false, heldNow() === true);
    assertNoDeathNoHalt(tc, runtime, up.rt);
});

export const seedlingWasmRuntimeRestartNoWalkHandWalk = restartNoWalkHandWalk('wasm');

registerTest({
    id: 'seedling-wasm-runtime-restart-no-walk-hand-walk',
    name: 'Seedling wasm runtime: a Restart with no bot walking arms no arrival hold; a hand walk after it moves',
    description: 'On seedling_atlas with flashPanel.runtime = wasm: a controller walk up the owl\'s nest stairs (the earlier '
        + 'engine use), stopped; then the Menu\'s Restart with no walk in flight (lastRestart stoppedWalks 0, watching 0); '
        + 'then the same stairs by keys: the player crosses and the game is not held.',
    testFunction: seedlingWasmRuntimeRestartNoWalkHandWalk,
    category: 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── A DOOR ONE STEP AWAY: the player leaves, or presses Restart, while walking towards it (wasm) ───────────────────
//
// The game steps its old room before it swaps to the new one, so that room's door could fire after the arrival was sent and put
// its own room in its place: the player was back behind a door they never took. A covered game goes on in one packet that ends the
// old room first (`WasmBridgeAdapter.standStill`).
export const seedlingWasmDoorOneStepAway = async (tc) => withRuntimeRestored(tc, async () => {
    const { isSkipMenuEnabled, setSkipMenuEnabled } = await import('../../menuPanel/index.js');
    const [skipped, gs] = [await isSkipMenuEnabled(), getGameStateSingleton()], loopMode = gs.isLoopModeActive;
    try {
        await setSkipMenuEnabled(true);
        gs.setLoopModeActive(false);
        const up = await generatedPresetOn(tc, 'wasm');
        if (!up) return;
        const maze = 'region_1_0', key = { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 };
        const home = await toolsSettledIn(tc, `[wasm] the player stands in ${GEN_START}`, GEN_START, 0);
        tc.reportCondition(`[wasm] the player stands in ${GEN_START}`, !!home);
        if (!home) return;
        /** Up towards the door, 5 px and more but not through it, then `leave` with the key down. */
        const leaveNear = async (leave) => {
            up.panel._sendTouchKey('keydown', key);
            let f = home;
            for (const t0 = performance.now(); performance.now() - t0 < 10000 && f.level === 0 && home.y - f.y < 5;) {
                // eslint-disable-next-line no-await-in-loop
                await new Promise((r) => { requestAnimationFrame(r); });
                f = toolsFacts();
            }
            leave();
            up.panel._sendTouchKey('keyup', key);
            return f.level === 0 && home.y - f.y >= 5;
        };
        const ways = {
            Restart: () => window.centralRegistry.getPublicFunction('menuPanel', 'restart')(),
            'the maze and back': () => { toolsMove(GEN_START, maze); setTimeout(() => toolsMove(maze, GEN_START), 300); },
        };
        for (const [name, leave] of Object.entries(ways)) {
            const ends = [];
            // a frame can carry the player through the door before the row sees it near: that try says nothing, and is made again
            for (let i = 0; i < 8 && ends.length < 3; i++) {
                const near = await leaveNear(leave);
                await new Promise((r) => { setTimeout(r, 900); });
                const f = toolsFacts();
                if (near) ends.push(`${f.region} level ${f.level}`);
                if (f.region !== GEN_START || f.level !== 0) { toolsMove(f.region, maze); toolsMove(maze, GEN_START); }
                await toolsSettledIn(tc, `[wasm] ${name}, try ${i + 1}: back at the start`, GEN_START, 0);
            }
            tc.reportCondition(`[wasm] ${name}: ${ends.length < 3 ? `only ${ends.length} useful tries, 3 needed; the machine is too slow, this says nothing about the door` : '3 useful tries'}`,
                ends.length === 3);
            tc.assertEqual(`[wasm] ${name}, close to the door: every useful try is back in the start room`,
                ends.map(() => `${GEN_START} level 0`).join(', '), ends.join(', '));
        }
        up.panel._sendTouchKey('keydown', key);
        const through = await tc.pollForCondition(() => readCurrentRegion() === GEN_NEXT, '[wasm] a walk through the door still leads on', 10000, 50);
        up.panel._sendTouchKey('keyup', key);
        tc.reportCondition('[wasm] a walk through the door still leads on', !!through);
        assertNoDeathNoHalt(tc, 'wasm', up.rt);
    } finally {
        gs.setLoopModeActive(loopMode);
        await setSkipMenuEnabled(skipped);
    }
});

registerTest({
    id: 'seedling-wasm-runtime-door-one-step-away',
    name: 'Seedling wasm runtime: leaving or Restart one step from a door does not end behind that door',
    description: 'seedling_generated_room on wasm: up towards the door with the key held, then the Menu\'s Restart, or a move to the maze and back, 5 px on: '
        + 'three times each the player is back in the start room. A walk through the door still leads on.',
    testFunction: seedlingWasmDoorOneStepAway,
    category: 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── SAME-WIRING RE-MOUNT (⚖ the maintainer, 2026-11-02 — "Fix it": a same-wiring Seedling preset switch while the game runs
// loads the NEW preset's rooms; a visible restart accepted) ─────────────────────────────────────────────────────────
// seedling_atlas_location and seedling_atlas wire the SAME flash_panel, so the switch re-mounted nothing and the
// running game kept the previous preset's rooms: the atlas map the AP load bound at bridge ready was the house's, and
// the Playback Bot refused `"overworld_start__r8c0 -> owls_nest_entrance" is not an exit of the atlas rooms`
// (flashPanelUI._mountedRoomsDiffer, seedlingMountKey.js). This row boots the house preset and starts its game, then
// switches to the atlas preset WITHOUT any runtime change (the rows above all change the runtime too, which re-mounts
// by itself) and walks the overworld's owl's-nest stairs, an exit only the atlas preset's rooms have.

const sameWiringSwitchLoadsNewRooms = (runtime) => async (tc) => withRuntimeRestored(tc, async () => {
    // ⛓ THIS ROW'S OWN STATE: the house preset, its game running on this runtime
    const first = await atlasPresetOn(tc, runtime, ATLAS_LOCATION_PATH, HOUSE_REGION);
    if (!first) return;
    const roomsOf = (panel) => [...(panel?.seedlingPlaybackSurface()?.atlas?.regions?.keys() ?? [])].sort();
    tc.assertEqual(`[${runtime}] the house preset's rooms are bound (the stairs' room is not among them)`,
        `false/${HOUSE_REGION}`, `${roomsOf(first.panel).includes(TOOLS_START)}/${roomsOf(first.panel).join(',')}`);
    const settingBefore = await settingsManager.getSetting(RUNTIME_KEY, 'auto');
    const firstAdapter = first.panel.adapter;

    // ── THE SWITCH: the same wiring, the same runtime — the rooms are what differ ──
    const atlasRules = await (await fetch(ATLAS_PATH)).json();
    tc.assertEqual(`[${runtime}] the two presets wire the same game (the switch is a same-wiring one)`,
        first.panel._lastFlashPanelKey, JSON.stringify(atlasRules.flash_panel['1']));
    const second = await atlasPresetOn(tc, runtime, ATLAS_PATH, TOOLS_START);
    tc.assertEqual(`[${runtime}] the runtime setting did not change (the re-mount is the rooms', not a runtime switch)`,
        settingBefore, await settingsManager.getSetting(RUNTIME_KEY, 'auto'));
    tc.reportCondition(`[${runtime}] the switch re-mounted the game (a fresh adapter) on the atlas preset's rooms`,
        !!second && second.panel.adapter !== firstAdapter);
    if (!second) {
        tc.log(`[${runtime}] panel log: ${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-20).join(' | ')}`, 'error');
        return;
    }
    tc.assertEqual(`[${runtime}] the atlas map the AP load bound holds the stairs' room`, true, roomsOf(second.panel).includes(TOOLS_START));
    const landed = await toolsSettledIn(tc, `[${runtime}] the new game stands in ${TOOLS_START}`, TOOLS_START, 0, 60000);
    tc.reportCondition(`[${runtime}] the new game stands in ${TOOLS_START} (level 0)`, !!landed);
    if (!landed) return;

    // ── AN EXIT ONLY THE NEW ROOMS HAVE, walked by the Playback Bot's controller ──
    const botPanel = getBotPanel();
    (botPanel?.getBot?.() ?? botPanel ?? null)?.stop?.();
    const controller = substrateRegistry.get('flash_seedling')?.getPlaybackController?.() ?? null;
    const exitName = `${TOOLS_START} -> ${TOOLS_OWLS}`;
    const answer = controller?.walkTo?.({ kind: 'exit', name: exitName }) ?? null;
    const nest = await toolsSettledIn(tc, `[${runtime}] the walk took the stairs into ${TOOLS_OWLS}`, TOOLS_OWLS, 2, 90000);
    tc.log(`[${runtime}] walk "${exitName}": answer ${JSON.stringify(answer)}; refusal ${JSON.stringify(controller?.lastRefusal ?? null)}`);
    tc.assertEqual(`[${runtime}] the controller did not refuse "${exitName}"`, null, controller?.lastRefusal ?? null);
    tc.reportCondition(`[${runtime}] the Playback Bot walked "${exitName}" (the game is in ${TOOLS_OWLS}, level 2)`, !!nest);
    controller?.stop?.();
    assertNoDeathNoHalt(tc, runtime, second.rt);
});

export const seedlingJsRuntimeSameWiringSwitchLoadsNewRooms = sameWiringSwitchLoadsNewRooms('js');
export const seedlingWasmRuntimeSameWiringSwitchLoadsNewRooms = sameWiringSwitchLoadsNewRooms('wasm');

for (const [id, fn, rt] of [
    ['seedling-js-runtime-same-wiring-switch-loads-new-rooms', seedlingJsRuntimeSameWiringSwitchLoadsNewRooms, 'js'],
    ['seedling-wasm-runtime-same-wiring-switch-loads-new-rooms', seedlingWasmRuntimeSameWiringSwitchLoadsNewRooms, 'wasm'],
]) {
    registerTest({
        id,
        name: `Seedling ${rt} runtime: a same-wiring preset switch while the game runs loads the new preset's rooms`,
        description: `flashPanel.runtime = ${rt}: seedling_atlas_location booted and its game running, then seedling_atlas `
            + '(the same flash_panel wiring, the same runtime): the panel re-mounts (a fresh adapter), the AP load binds '
            + `the atlas preset's rooms, and the Playback Bot walks "${TOOLS_START} -> ${TOOLS_OWLS}" — an exit only those `
            + 'rooms have — into the owl\'s nest.',
        testFunction: fn,
        category: rt === 'wasm' ? 'Seedling wasm restart and lab' : seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── ⛓⛓ SLICE G: a custom set starts NO game and says why (⚖ the maintainer 2026-11-20, Q3 "Stay empty, say why") ──────

/** The shape the Seedling lab's S1 stamps (`stampAtlasIdentity(copy, 'seedling-lab')`): served by no index. */
const CUSTOM_ATLAS_ID = 'seedling-lab-2730489e';

/**
 * seedling_atlas's rules made into a CUSTOM SET: its `region_atlas` names `CUSTOM_ATLAS_ID`, which
 * `atlas_files.json` does not list. `withFlashPanel` keeps the preset's `flash_panel` block and the vanilla
 * `map_document` (the study's p5 hazard: that load was ELIGIBLE and played the original rooms); without it, the
 * lab's own shape (S1: compiled `flashPanel: false`, `map_document` the page's label).
 */
function customSetRow(withFlashPanel) {
    return async function customSetStartsNoGame(tc) {
        let previous = 'auto';
        try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
        try {
            await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });
            const rules = structuredClone(await (await fetch(ATLAS_PATH)).json());
            rules.region_atlas['1'] = { ...rules.region_atlas['1'], atlas_id: CUSTOM_ATLAS_ID,
                map_document: withFlashPanel ? 'seedling-map.json' : 'watch.html set editor' };
            if (!withFlashPanel) delete rules.flash_panel;
            tc.assertEqual('the rules carry flash_seedling rooms', true,
                Object.values(rules.preset_sidecars?.['1'] ?? {}).some((sc) => sc?.substrate === 'flash_seedling'));
            tc.assertEqual(`the rules ${withFlashPanel ? 'carry' : 'carry no'} flash_panel block`, withFlashPanel,
                !!rules.flash_panel);
            // ⛔ A refusal box still up from an earlier row would answer the poll at once: wait for a NEW one.
            const stale = document.querySelector('.flash-panel-custom-set-refusal');
            const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
            tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1',
                sourceName: `slice G custom set (${withFlashPanel ? 'with' : 'without'} flash_panel)` });
            await loaded;
            await tc.stateManager.pingWorker('after-rules-load', 5000);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });

            const box = await tc.pollForValue(() => {
                const el = document.querySelector('.flash-panel-custom-set-refusal');
                return el && el !== stale ? el : null;
            }, 'the flash panel shows the custom-set message', 20000, 200);
            const panel = getActivePanelInstance();
            const logTail = (document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-12).join(' | ');
            if (!box) tc.log(`status ${JSON.stringify(document.querySelector('.flash-panel-status')?.textContent)}; `
                + `adapter ${!!panel?.adapter}; log: ${logTail}`, 'error');
            const why = unservedAtlasWhy(CUSTOM_ATLAS_ID);
            tc.assertEqual('the status reads the message', CUSTOM_SET_NOT_PLAYABLE,
                document.querySelector('.flash-panel-status')?.textContent ?? null);
            tc.assertEqual('the panel shows "This set can\'t be played yet" + the named reason',
                `${CUSTOM_SET_NOT_PLAYABLE}${why}`, box?.textContent ?? null);
            // ⛔ NO GAME: no adapter, nothing embedded — and still none a moment later (no late start).
            await new Promise((r) => setTimeout(r, 1500));
            const stage = document.querySelector('.flash-panel-swf');
            tc.assertEqual('no game was started (no adapter, no iframe, no embed)', '0/0/0',
                `${panel?.adapter ? 1 : 0}/${stage?.querySelectorAll('iframe').length ?? -1}`
                + `/${stage?.querySelectorAll('object, embed').length ?? -1}`);
            tc.assertEqual('the refusal is the one the Playback Bot reads', `atlas: ${why}`,
                panel?._apLoadRefusal ?? null);
        } finally {
            try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
        }
        return tc.getOverallResult();
    };
}

for (const [id, withFlashPanel] of [
    ['seedling-js-runtime-custom-set-with-flash-panel-starts-no-game', true],
    ['seedling-js-runtime-custom-set-without-flash-panel-starts-no-game', false],
]) {
    registerTest({
        id,
        name: `Seedling JS runtime: a custom set (${withFlashPanel ? 'with' : 'without'} a flash_panel block) starts no `
            + 'game and says why',
        description: `seedling_atlas with region_atlas naming ${CUSTOM_ATLAS_ID} (not in atlas_files.json)`
            + (withFlashPanel ? ', its flash_panel block and the vanilla map_document kept (the p5 hazard)'
                : ', no flash_panel block and the lab\'s map_document label (the S1 shape)')
            + `: the Flash panel starts no game and shows "${CUSTOM_SET_NOT_PLAYABLE}" with the named reason.`,
        testFunction: customSetRow(withFlashPanel),
        category: seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── ⛓⛓ S4 (seedling-custom-set-arm): a HELD custom set plays ITS OWN rooms, and Edit ▸ opens one back in the lab ──
// (⚖ the maintainer 2026-11-20, "Make lab sets playable"). The inverse of the study's probe p5, in the app: the watch page's
// own compile over the vanilla 116 with ONE tree added to room 10, written as a bundle with its `level-set` and
// `region-atlas` members, loaded through the Presets panel's file door (`loadDocumentFile` holds both). The game the
// panel boots is delivered THAT set: room 10 has the tree.

const HELD_TREE = Object.freeze({ type: 'tree', x: 16, y: 80 });
const S4_APP_URL = (rel) => new URL(rel, document.baseURI).href;
const s4FetchJson = async (rel) => {
    const res = await fetch(S4_APP_URL(rel));
    if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
    return res.json();
};
const hasHeldTree = (record) => (record?.entities ?? [])
    .some((e) => e.type === HELD_TREE.type && e.x === HELD_TREE.x && e.y === HELD_TREE.y);

/** The watch page's bundle of the tree set (its own deps, compile and atlas door): `{rules, levelSet, atlas}`. */
async function buildHeldTreeBundle() {
    const [{ tileTypeForPlacement, SEEDLING_TILE_SIZE }, { compileRegionAtlas }, { stampAtlasIdentity }, { parseOelLevel },
        SA, { editorVanillaSet }, ID, { emptyOverlay }] = await Promise.all([
        import(S4_APP_URL('./modules/flashPanel/seedlingSemantics.js')),
        import(S4_APP_URL('./modules/procgenPipeline/regionAtlasCompiler.js')),
        import(S4_APP_URL('./modules/procgenPipeline/regionAtlasValidator.js')),
        import(S4_APP_URL('./modules/seedlingDemo/procgenLevelOel.js')),
        import(S4_APP_URL('./modules/seedlingDemo/seedlingSetAdapter.js')),
        import(S4_APP_URL('./modules/seedlingDemo/watchSetEditor.js')),
        import(S4_APP_URL('./modules/seedlingDemo/watchSetIdentity.js')),
        import(S4_APP_URL('./modules/seedlingDemo/seedlingSetOverlay.js')),
    ]);
    const [vanillaSet, mapDoc, rulesSchema] = await Promise.all([
        s4FetchJson('./modules/seedlingDemo/fixtures/seedling-vanilla-set.json'),
        s4FetchJson('./modules/flashPanel/atlases/seedling-map.json'),
        s4FetchJson('./schema/rules.schema.json'),
    ]);
    const deps = { parseOel: parseOelLevel, tileSize: SEEDLING_TILE_SIZE, tileTypeForPlacement, rulesSchema, atlas: ID.WATCH_SET_ATLAS };
    const set = editorVanillaSet(vanillaSet, mapDoc).set;
    set.rooms[10].source.record.entities.push({ ...HELD_TREE });
    const lab = ID.labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
    const session = SA.createSetSession(SA.createSeedlingSetAdapter(deps), SA.setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    const out = SA.rulesJsonOf(session, deps, { compileRegionAtlas: lab.compileRegionAtlas });
    return { rules: out.rules, levelSet: SA.downloadSet(session).set, atlas: lab.atlasAtDoor(out.atlas, out.rules) };
}

/** Load the bundle through the Presets panel's file door (the call a file pick makes). */
async function loadHeldTreeBundle(tc, built) {
    tc.eventBus.publish('ui:activatePanel', { panelId: 'presetsPanel' }, 'tests');
    const presets = await tc.pollForValue(() => {
        const p = document.getElementById('presets-panel')?.__panel;
        return p && typeof p.loadDocumentFile === 'function' ? p : null;
    }, 'the Presets panel is live', 15000, 50);
    if (!presets) return false;
    const bytes = await writeBundle([{ kind: 'rules', doc: built.rules }, { kind: 'region-atlas', doc: built.atlas },
        { kind: 'level-set', doc: built.levelSet }], { jszip: await presets.loadJSZip() });
    const loaded = tc.waitForEvent('stateManager:rulesLoaded', 8000);
    await presets.loadDocumentFile(new File([bytes], 'held-tree-set.zip', { type: 'application/zip' }));
    await loaded;
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    return true;
}

/**
 * Boot the held tree set on `runtime`: the bundle loaded, the panel's AP load OK, and its delivered set the held one.
 * Returns `{panel, built}` or null (every failure reported).
 */
async function heldTreeSetOn(tc, runtime) {
    levelSetCache.clear();
    atlasCache.clear();
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    // ⛔ An earlier row's AP load is still on the panel: wait for THIS load's own result, never that one.
    const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
    await settingsManager.updateSetting(RUNTIME_KEY, runtime, { persist: false });
    const built = await buildHeldTreeBundle();
    const ref = built.rules.region_atlas['1'].level_set;
    tc.assertEqual(`[${runtime}] the lab's rules name the bundle's level set and carry the Seedling flash_panel`,
        `${built.levelSet.set_id}/true`, `${ref?.set_id}/${typeof built.rules.flash_panel?.['1']?.wasm === 'string'}`);
    tc.reportCondition(`[${runtime}] the set's room 10 has the tree`, hasHeldTree(built.levelSet.rooms[10].source.record));
    if (!(await loadHeldTreeBundle(tc, built))) return null;
    tc.assertEqual(`[${runtime}] the host HOLDS the set under the hash the rules name`, 'held',
        levelSetCache.get(ref.set_id, ref.content_hash).status);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' });
    const panel = await tc.pollForValue(() => {
        const p = getActivePanelInstance();
        return p?.transport === runtime && p.adapter && p.adapter !== staleAdapter && p._initRuntime === runtime ? p : null;
    }, `[${runtime}] the flash panel mounted the ${runtime} runtime (a fresh adapter)`, 30000, 250);
    if (!panel) {
        tc.log(`[${runtime}] status ${JSON.stringify(document.querySelector('.flash-panel-status')?.textContent)}; log: `
            + `${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-15).join(' | ')}`, 'error');
        return null;
    }
    if (runtime === 'wasm') {
        const start = await tc.pollForValue(() => {
            if (panel.statusElement?.textContent !== 'click ▶ Start in the game') return null;
            try { return frameOf(panel)?.document?.querySelector('#btn-start') ?? null; } catch { return null; }
        }, '[wasm] the panel asks for ▶ Start', 120000, 250);
        if (!start) return null;
        start.click();
    }
    const done = await tc.pollForValue(() => (panel._apLoadResult && panel._apLoadResult !== staleLoad
        && panel._seedlingRealSet?.set_id === built.levelSet.set_id ? panel._apLoadResult : null),
        `[${runtime}] the AP load ran`, runtime === 'wasm' ? 120000 : 60000, 250);
    if (!done?.ok) {
        tc.log(`[${runtime}] apLoad ${JSON.stringify(done ?? null)?.slice(0, 400)}; refusal ${JSON.stringify(panel._apLoadRefusal ?? null)}; log: `
            + `${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-20).join(' | ')}`, 'error');
    }
    tc.reportCondition(`[${runtime}] the AP load delivered and reset (ok)`, !!done?.ok);
    tc.assertEqual(`[${runtime}] no refusal (G is lifted for a HELD set only)`, null, panel._apLoadRefusal ?? null);
    const delivered = panel._seedlingRealSet;
    tc.reportCondition(`[${runtime}] the DELIVERED room 10 has the tree (the held set's own room, not the original)`,
        hasHeldTree(delivered?.rooms?.[10]?.source?.record));
    return done?.ok ? { panel, built, delivered } : null;
}

const heldSetPlaysOwnRooms = (runtime) => async (tc) => {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        const up = await heldTreeSetOn(tc, runtime);
        if (!up) return tc.getOverallResult();
        const { panel, delivered } = up;
        let ls = null;
        try { ls = JSON.parse(panel.adapter.bot('botLevelSet')); } catch { ls = null; }
        tc.assertEqual(`[${runtime}] the RUNTIME mounted the delivered set (botLevelSet.active, its 116 rooms)`,
            `${delivered?.set_id}/116`, `${ls?.active ?? null}/${ls?.rooms ?? ls?.table_levels ?? null}`);
        if (runtime === 'js') {
            const rt = frameOf(panel)?.__seedlingJsRuntime ?? null;
            tc.reportCondition('[js] the JS page\'s mounted room 10 has the tree', hasHeldTree(rt?.mounted?.records?.get(10)));
        }
        tc.assertEqual(`[${runtime}] Edit ▸ is offered (a held set)`, '', panel.editRoomButton?.style.display ?? null);
        // ⛓ document library B5 (js-23 (3)): a BUNDLE's body has no library version → the game holds it in the front only
        const hold = await tc.pollForValue(() => (panel._levelSetHoldState && panel._levelSetHoldState.library !== 'pending'
            ? panel._levelSetHoldState : null), `[${runtime}] the game's level-set hold settled`, 10000, 100);
        tc.assertEqual(`[${runtime}] B5: the bundle's set is held in the FRONT only (no library version names it)`,
            'held/front-only', `${hold?.front ?? null}/${hold?.library ?? null}`);
    } catch (e) {
        tc.reportCondition(`[${runtime}] the held-set row ran without throwing: ${e.message}`, false);
    } finally {
        levelSetCache.clear();
        atlasCache.clear();
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
};

/**
 * ⛓ Edit ▸ → the lab (lab-7's claim (d), setting its own state): the held tree set, the game moved to room 10, Edit ▸
 * pressed; the lab's own announce (`procgenLab:levelChanged`, `watchLabPayload`) names room 10 OPEN, its set id the
 * handed one, and that room's record carries the tree.
 */
async function heldSetEditOpensRoomInLab(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    let off = () => {};
    try {
        const up = await heldTreeSetOn(tc, 'js');
        if (!up) return tc.getOverallResult();
        const { panel, built } = up;
        panel.adapter.teleport({ level: 10, x: 48, y: 48 });
        const in10 = await tc.pollForCondition(() => {
            try { return JSON.parse(panel.adapter.bot('botStatus'))?.level === 10; } catch { return false; }
        }, 'the game is in room 10', 20000, 200);
        tc.reportCondition('the game is in room 10', !!in10);
        if (!in10) return tc.getOverallResult();
        let announced = null;
        const handler = (data) => {
            const p = data?.payload;
            if (p?.substrate === 'seedling' && p.room === 10 && p.record?.set) announced = p;
        };
        tc.eventBus.subscribe(LAB_EVENTS.levelChanged, handler, 'tests');
        off = () => tc.eventBus.unsubscribe?.(LAB_EVENTS.levelChanged, handler, 'tests');
        const answer = await panel._editHeldSetRoom();
        tc.assertEqual('Edit ▸ handed room 10 of the held set to the lab', `true/10/${built.levelSet.set_id}`,
            `${answer?.ok}/${answer?.room}/${answer?.set_id}`);
        if (!answer?.ok) { tc.log(`Edit ▸: ${answer?.why}`, 'error'); return tc.getOverallResult(); }
        const seen = await tc.pollForValue(() => announced, 'the lab announces room 10 open', 60000, 250);
        tc.reportCondition('the lab opened room 10 (its own announce)', !!seen);
        tc.assertEqual('the lab holds the HANDED set (its set id)', built.levelSet.set_id, seen?.record?.set?.set_id ?? null);
        tc.reportCondition('the lab\'s room 10 has the tree', hasHeldTree(seen?.record?.set?.rooms?.[10]?.source?.record));
    } catch (e) {
        tc.reportCondition(`the Edit ▸ row ran without throwing: ${e.message}`, false);
    } finally {
        off();
        getActivePanelInstance()?._heldSetEditHandle?.close?.();
        levelSetCache.clear();
        atlasCache.clear();
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

for (const [id, fn, rt, what] of [
    ['seedling-js-runtime-held-custom-set-plays-its-rooms', heldSetPlaysOwnRooms('js'), 'JS',
        'the JS page mounts the delivered set and its room 10 has the tree'],
    ['seedling-wasm-runtime-held-custom-set-plays-its-rooms', heldSetPlaysOwnRooms('wasm'), 'wasm',
        'the wasm game mounts the delivered set (botLevelSet.active), no rebuild'],
    ['seedling-js-runtime-held-custom-set-edit-opens-room-in-lab', heldSetEditOpensRoomInLab, 'JS',
        'the game moved to room 10, Edit ▸ opens it in the Seedling lab: the lab announces room 10 open, the handed set id, the tree'],
]) {
    registerTest({
        id,
        name: `Seedling ${rt} runtime: a HELD custom set ${id.endsWith('in-lab') ? '— Edit ▸ opens its room back in the lab' : 'plays its own rooms'}`,
        description: 'S4 (seedling-custom-set-arm): the watch page\'s bundle of the vanilla 116 + one tree in room 10 '
            + '(rules, region-atlas, level-set members), loaded through the Presets panel\'s file door; the AP load is '
            + `delivered the HELD set, so the delivered room 10 has the tree; ${what}.`,
        testFunction: fn,
        category: rt === 'wasm' ? 'Seedling wasm restart and lab' : seedlingRuntimeCategory(id),
        enabled: false, // off by default — runs only in the test-substrates mode
    });
}

// ── seedling-p4h-beside: THE p4h BUILD (the DEFAULT since P2), SMOKED BESIDE p4g ─────────────────────────────────────────────

/**
 * ⛓ seedling-p4h-beside (P1, ⚖ the maintainer 2026-11-22) pinned the p4h build as a non-default `candidate` beside p4g.
 * ⛓ P2 (the p4g → p4h default move, 2026-11-29): p4h IS the manifest's `role: "default"` and p4g is a `control`.
 * This row keeps its id and drives both: the p4h standalone page boots, `botStatus` reads, `botActivators()` answers
 * its shape, and ONE committed tape outside L57/L112 (the boss draws are p4h's only gameplay change there) drains
 * IDENTICALLY on p4h and on p4g.
 *
 * ⛓ THESE LINES ARE THE PINS (`check-seedling-wasm-pins.mjs`: a build is pinned iff a tracked file names it).
 */
const P4H_CANDIDATE_PAGE = './modules/flashPanel/wasm/seedling_bot_ap_p4h/game.html';
const P4H_CANDIDATE_BUILD = P4H_CANDIDATE_PAGE.split('/').at(-2);
/** The A/B partner: p4g, the previous default (a `control` since P2), the build without the six p4h words. */
const P4G_CONTROL_BUILD = 'seedling_bot_ap_p4g';
const P4H_SMOKE_TAPE = './modules/seedlingDemo/fixtures/tapes/r9-l6-sword-dash-hit.json';

/** One standalone wasm page: boot it, ▶ Start, run `tapeText`, and return what it read. The frame is removed after. */
async function runTapeOnWasmBuild(tc, build, tapeText, { readActivators = false } = {}) {
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '480px', height: '480px',
        opacity: '0.01', pointerEvents: 'none', border: '0' });
    frame.src = `./modules/flashPanel/wasm/${build}/game.html`;
    document.body.appendChild(frame);
    try {
        const win = await tc.pollForValue(() => {
            try { return frame.contentWindow?.__runtimeReady ? frame.contentWindow : null; } catch { return null; }
        }, `[${build}] the page's wasm runtime is up`, 120000, 250);
        if (!win) return null;
        win.document.getElementById('btn-start')?.click();
        const g = await tc.pollForValue(() => {
            const game = win.__swfBridge?.game;
            return game && typeof game.botStatus === 'function' && typeof game.botLoadTape === 'function' ? game : null;
        }, `[${build}] ▶ Start: the Bot callbacks appear`, 60000, 250);
        if (!g) return null;
        const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
        const status0 = parse(g.botStatus());
        const activators = readActivators && typeof g.botActivators === 'function' ? parse(g.botActivators()) : null;
        const loaded = g.botLoadTape(tapeText);
        const started = g.botStart();
        const end = await tc.pollForValue(() => {
            const st = parse(g.botStatus());
            return st && (st.finished || (st.error ?? '') !== '') ? st : null;
        }, `[${build}] the tape ran to its end`, 60000, 100);
        // ⛓ The LATCHED end-of-tape clock (`seam["save.time"]`, written in the finish block), never the live `game_time`.
        const latchedTime = typeof g.botSeam === 'function' ? (parse(g.botSeam())?.seam?.['save.time'] ?? null) : null;
        const drain = typeof g.botDrain === 'function' ? g.botDrain() : null;
        return { status0, activators, loaded, started, end, drain, latchedTime,
            hasActivators: typeof g.botActivators === 'function' };
    } finally {
        frame.remove();
    }
}

async function seedlingWasmP4hCandidateSmoke(tc) {
    const t0 = performance.now();
    const manifest = await (await fetch('./modules/flashPanel/wasm/builds.json', { cache: 'no-store' })).json();
    const candidate = manifest.builds.find((b) => b.name === P4H_CANDIDATE_BUILD) ?? null;
    const def = manifest.builds.find((b) => b.name === P4G_CONTROL_BUILD) ?? null;
    tc.assertEqual('the manifest names the p4h build its default (P2)', 'default', candidate?.role ?? null);
    tc.assertEqual('p4g is pinned as a control (the A/B partner)', 'control', def?.role ?? null);
    if (!candidate || !def) return tc.getOverallResult();
    const tapeText = await (await fetch(P4H_SMOKE_TAPE, { cache: 'no-store' })).text();
    const tape = JSON.parse(tapeText);
    tc.assertEqual('the A/B tape stays out of L57/L112 (the boss draws)', true, ![57, 112].includes(tape.boot.level));

    const h = await runTapeOnWasmBuild(tc, P4H_CANDIDATE_BUILD, tapeText, { readActivators: true });
    tc.reportCondition(`[${P4H_CANDIDATE_BUILD}] boots and runs a tape`, !!h);
    if (!h) return tc.getOverallResult();
    tc.assertEqual(`[${P4H_CANDIDATE_BUILD}] botStatus reads (a level and a tick)`, true,
        Number.isInteger(h.status0?.level) && Number.isInteger(h.status0?.tick));
    tc.assertEqual(`[${P4H_CANDIDATE_BUILD}] botActivators() answers {tick, activators: [], chests: []}`, 'true/true/true',
        `${Number.isInteger(h.activators?.tick)}/${Array.isArray(h.activators?.activators)}/${Array.isArray(h.activators?.chests)}`);
    tc.assertEqual(`[${P4H_CANDIDATE_BUILD}] the tape loaded and started`, 'ok/ok', `${h.loaded}/${h.started}`);
    tc.assertEqual(`[${P4H_CANDIDATE_BUILD}] the tape finished with no error`, 'true/', `${h.end?.finished}/${h.end?.error ?? ''}`);

    const g = await runTapeOnWasmBuild(tc, def.name, tapeText);
    tc.reportCondition(`[${def.name}] boots and runs the same tape`, !!g);
    if (!g) return tc.getOverallResult();
    tc.assertEqual(`[${def.name}] (the control) declares no botActivators`, false, g.hasActivators);
    tc.assertEqual(`[${def.name}] the tape finished with no error`, 'true/', `${g.end?.finished}/${g.end?.error ?? ''}`);
    const same = typeof h.drain === 'string' && h.drain.length > 0 && h.drain === g.drain;
    if (!same) {
        tc.log(`A/B drains differ: ${P4H_CANDIDATE_BUILD} ${h.drain?.length ?? null} chars, ${def.name} ${g.drain?.length ?? null}; `
            + `p4h ${String(h.drain).slice(0, 300)} … p4g ${String(g.drain).slice(0, 300)}`, 'error');
    }
    tc.assertEqual(`A/B: ${tape.name} (L${tape.boot.level}, ${tape.tick_count} ticks) drains IDENTICALLY on ${P4H_CANDIDATE_BUILD} and ${def.name}`,
        true, same);
    const pick = (st) => JSON.stringify([st?.level, st?.x, st?.y, st?.hits, st?.tick]);
    tc.assertEqual('A/B: the end status agrees (level, x, y, hits, tick)', pick(g.end), pick(h.end));
    // ⛔ The CLOCK is compared as the ELAPSED TAPE clock: the latched end-of-tape `seam["save.time"]` minus
    // `botStatus().arm.armed_at` (`Game.time` on the frame the tape armed, Bot.as:1916). `botStatus.game_time` is
    // live after `finished` (measured 4844 vs 4845); and the ABSOLUTE latched value includes the frames the page
    // ran before the tape armed, which follow wall time — measured 4844 (p4g) vs 4843 (p4h) under load 4.4 with
    // drains and end status identical (TT 45082790472, js-22). The difference is the build property; the
    // absolute values are printed only.
    const elapsed = (r) => {
        const at = r.end?.arm?.armed_at;
        return Number.isFinite(r.latchedTime) && Number.isFinite(at) && at >= 0 ? r.latchedTime - at : null;
    };
    tc.assertEqual('A/B: the ELAPSED tape clock seam["save.time"] − arm.armed_at agrees (a number on both builds)',
        `true/${elapsed(g)}`, `${Number.isFinite(elapsed(h))}/${elapsed(h)}`);
    tc.log(`tape clock: ${P4H_CANDIDATE_BUILD} save.time ${h.latchedTime} − armed_at ${h.end?.arm?.armed_at} = ${elapsed(h)}; `
        + `${def.name} save.time ${g.latchedTime} − armed_at ${g.end?.arm?.armed_at} = ${elapsed(g)}`);
    tc.log(`p4h smoke (default vs the p4g control): ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return tc.getOverallResult();
}

// ── seedling-p4h-capability-plumbing: THE PANEL TELLS THE MODEL WHICH BUILD RUNS ─────────────────────────────────

/**
 * ⛓ seedling-p4h-capability-plumbing — the panel → controller → engine path, on the p4h CANDIDATE and then on the
 * manifest's default. The atlas preset is loaded with its `flash_panel.wasm` pointed at the candidate's page (the
 * build is the rules' word, as in production), the game booted (▶ Start) and the AP load bound; then:
 *   · the surface's `wasm.modelCapabilities` is the candidate's manifest row (the panel's reading, `capabilitiesOf`);
 *   · the playback controller's engine, built for this game the way a walk builds it (`_engineFor`), answers
 *     `modelBuild()` = that list and `bossDraws: true` — `modelBuild.declaresBossDraws` of the argument every
 *     `createLevelRun` the engine makes receives (the vitest `capabilityPlumbing.test.js` pins that reach);
 * and the same reads on the committed preset (the default, p4g) answer P4G's list and `bossDraws: false`. Ending on
 * the default leaves the panel where every other row expects it.
 */
const P4H_MODEL_BUILD = 'seedling_bot_ap_p4h';

async function p4hModelBuildArm(tc, manifest, buildName) {
    const row = manifest.builds.find((b) => b.name === buildName) ?? null;
    const label = `[${buildName}]`;
    tc.reportCondition(`${label} the manifest lists the build`, !!row);
    if (!row) return false;
    const wasmPage = `${buildName}/game.html`;
    const up = await atlasPresetOn(tc, 'wasm', ATLAS_PATH, OVERWORLD, {
        editRules: (rules) => { rules.flash_panel['1'] = { ...rules.flash_panel['1'], wasm: wasmPage }; },
    });
    tc.reportCondition(`${label} the atlas preset booted on this build and bound its AP load`, !!up);
    if (!up) return false;
    let page = null;
    try { page = up.win?.location?.pathname ?? null; } catch { page = null; }
    tc.assertEqual(`${label} the panel's game page is this build's`, true, typeof page === 'string' && page.endsWith(`/wasm/${wasmPage}`));
    const surface = up.panel.seedlingPlaybackSurface();
    tc.assertEqual(`${label} the surface's modelCapabilities = the manifest row's`, JSON.stringify(row.capabilities),
        JSON.stringify(surface?.wasm?.modelCapabilities ?? null));
    const controller = substrateRegistry.get('flash_seedling')?.getPlaybackController?.() ?? null;
    tc.reportCondition(`${label} the playback controller is registered`, !!controller);
    if (!controller) return false;
    const engine = await tc.pollForValue(() => controller._engineFor(controller._getSurface()) ?? null,
        `${label} the controller built the wasm playback engine for this game`, 60000, 250);
    tc.reportCondition(`${label} the wasm playback engine is built`, !!engine);
    if (!engine) return false;
    const model = engine.modelBuild();
    tc.assertEqual(`${label} the engine builds its models for the running build: modelBuild() = {row, bossDraws}`,
        JSON.stringify({ capabilities: row.capabilities, bossDraws: row.capabilities.includes('bossdraws') }), JSON.stringify(model));
    tc.log(`${label} modelBuild() ${JSON.stringify(model)}`);
    return model;
}

async function seedlingWasmP4hModelBuild(tc) {
    const manifest = await (await fetch('./modules/flashPanel/wasm/builds.json', { cache: 'no-store' })).json();
    // ⛓ P2 (the p4g → p4h default move): p4h IS the default; the no-bossdraws arm is p4g, a `control`, by name.
    const def = manifest.builds.find((b) => b.name === 'seedling_bot_ap_p4g') ?? null;
    tc.assertEqual('p4h is the default and p4g a control (P2)', 'default/control',
        `${manifest.builds.find((b) => b.name === P4H_MODEL_BUILD)?.role}/${def?.role}`);
    if (!def) return tc.getOverallResult();
    return withRuntimeRestored(tc, async () => {
        const h = await p4hModelBuildArm(tc, manifest, P4H_MODEL_BUILD);
        tc.assertEqual(`[${P4H_MODEL_BUILD}] the model answers declaresBossDraws === true`, true, h?.bossDraws ?? null);
        const g = await p4hModelBuildArm(tc, manifest, def.name);
        tc.assertEqual(`[${def.name}] (the control) the model answers declaresBossDraws === false`, false, g?.bossDraws ?? null);
    });
}

registerTest({
    id: 'seedling-wasm-runtime-p4h-candidate-smoke',
    name: 'Seedling wasm: the p4h default boots, reads, answers botActivators, and drains a tape as the p4g control does',
    description: 'seedling-p4h-beside (+ P2, p4h the default): seedling_bot_ap_p4h on its '
        + 'standalone page — ▶ Start, botStatus parses, botActivators() answers {tick, activators, chests}; then one '
        + 'committed tape outside L57/L112 (r9-l6-sword-dash-hit) runs on it and on the p4g control, and the two '
        + 'botDrain streams are byte-identical.',
    testFunction: seedlingWasmP4hCandidateSmoke,
    category: 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ SOLVER ROUTES ON THE TILES (slice region-tiles-solver-path; ⚖ the user 2026-11-30T02:26:21.441Z) ─────────────
//
// "I want to update the region graph and region map to show the solver path on the tiles in the nodes, in the same way
// that it shows the solver path in the Seedling panel … for all of the regions whose path is already computed, and … a
// live view of the path currently being processed by the solver." The row loads a Seedling world on the JS runtime with
// the solver mode on, opens the Region Map and the Region Graph (merged, map node look) and walks the solver through a
// few real rooms. Then: the route store holds one FINAL route per room, on the room's OWN level (the runtime's level =
// the region payload's `level`: a route on the wrong room is the failure pinned); the Region Map draws them on exactly
// those rooms' cells; the Region Graph, hidden during the walks, draws them on its first show; and the toggle OFF draws
// none and releases the routes (no want). The row SETS its state (runtime, solver mode, both toggles ON, the graph's
// merged map look) as session overrides and restores them.

const SOLVER_ROUTES_MAP_KEY = 'moduleSettings.regionMap.showSolverRoutes';
const SOLVER_ROUTES_GRAPH_KEY = 'moduleSettings.regionGraph.showSolverRoutes';
const GRAPH_LOOK_KEYS = Object.freeze({ 'moduleSettings.regionGraph.subRegionView': 'merged', 'moduleSettings.regionGraph.nodeLook': 'map' });
/** ⛓ Discovery OFF for the row: an undiscovered room draws as a fog placeholder (no art, no route). Measured in the
 * bot-walks batch: the omsi rows before it leave discovery mode on, and every walked room was fog. */
const DISCOVERY_MODE_KEY = 'moduleSettings.discovery.enableDiscoveryMode';
/** seedling_playthrough rooms the row solves: arrive at `from`'s spawn, walk to `to`'s exit tile. */
export const PLAYTHROUGH_ROUTE_ROOMS = Object.freeze([
    // ⛓ L6 (the heaviest) in the MIDDLE: as the first room after the page boots it stalled once (bundled, local), and
    // as the LAST it left the page in level 6, where the next feature-checks row (seedling-solve-progress-line, which
    // stages its demo into L6) then read "the page did not reach level 6" (CI 46710973246 at 25d8f5b406).
    { region: 'level_7', from: 'in_L6_224_32', to: 'out_stairsdown_16_32' },
    // L6 past the bobs to the stairs (224, 32): ENEMY_ROOM, arriving at the game's own return spawn of its door from L5
    { region: 'level_6', returnFrom: 5, toTile: [14, 2] },
    { region: 'level_5__r1c5', from: 'in_L4_64_16', to: 'out_teleporter_48_112' },
]);
/** seedling_generated_room: its two generated rooms (embedded records). The first walk leads into the second room, not into a
 * maze room: there Seedling is covered and stands still, and the row's own teleport, which passes the app by, would wait. */
const GENERATED_ROUTE_ROOMS = Object.freeze([{ region: 'region_0_0', from: 'out_teleporter_128_128', to: 'out_teleporter_128_16' }, { region: 'region_0_1' }]);

const regionMapPanel = async (tc) => {
    let opened = false;
    if (regionMapPanelInstances().length === 0) { await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2); opened = true; }
    const map = await tc.pollForValue(() => regionMapPanelInstances()[0] ?? null, 'the Region Map panel instance', 10000, 100);
    return { map, opened, close: async () => { if (opened) { try { await panelManager.destroyPanelByComponentType('regionMapPanel'); } catch { /* best effort */ } } } };
};
const graphMapLook = () => document.querySelector('.region-graph-panel-container .rg-map-look-canvas')?.mapLook ?? null;
/** The cell keys of the Region Map model whose region payload is on `level`. */
const cellKeysOnLevel = (model, level) => [...(model?.cells ?? [])]
    .filter(([, c]) => c.region?.playable_payload?.level === level).map(([k]) => k);
const levelOfCell = (model, key) => model?.cells?.get(key)?.region?.playable_payload?.level ?? null;

export const solverRoutesOnTiles = ({ presetPath, rooms, label, sword = false, ownRooms = false }) => async (tc) => {
    const keys = [RUNTIME_KEY, SOLVER_WALK_KEY, SOLVER_ROUTES_MAP_KEY, SOLVER_ROUTES_GRAPH_KEY, DISCOVERY_MODE_KEY, ...Object.keys(GRAPH_LOOK_KEYS)];
    const previous = {};
    for (const k of keys) { try { previous[k] = await settingsManager.getSetting(k); } catch { previous[k] = undefined; } }
    let rt = null;
    let mapPanel = null;
    let granted = false;
    const events = [];
    const onRoutes = (d) => events.push({ ...d, at: performance.now() });
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        await settingsManager.updateSetting(SOLVER_ROUTES_MAP_KEY, true, { persist: false });
        await settingsManager.updateSetting(SOLVER_ROUTES_GRAPH_KEY, true, { persist: false });
        for (const [k, v] of Object.entries(GRAPH_LOOK_KEYS)) await settingsManager.updateSetting(k, v, { persist: false });
        await settingsManager.updateSetting(DISCOVERY_MODE_KEY, false, { persist: false });
        const ready = await botOnLargeSeedlingPreset(tc, presetPath);
        if (!ready) return tc.getOverallResult();
        const { panel } = ready;
        const rules = await (await fetch(new URL(presetPath, document.baseURI).href)).json();
        rt = await tc.pollForValue(() => {
            const r = frameOf(panel)?.__seedlingJsRuntime ?? null;
            return r?.run ? r : null;
        }, `[${label}] the JS runtime page is running`, 20000, 200);
        tc.reportCondition(`[${label}] the JS page runs`, !!rt);
        if (!rt) return tc.getOverallResult();
        if (ownRooms) {
            // The page starts on the original map; the world's own rooms come after it (late on a fresh page of the bundled boot)
            const mounted = await tc.pollForCondition(() => !!rt.mounted, `[${label}] the world's own rooms are in`, 20000, 100);
            tc.reportCondition(`[${label}] the world's own rooms are in`, !!mounted);
            if (!mounted) return tc.getOverallResult();
        }
        const pushed = await tc.pollForCondition(() => rt.playback.solverWalk === true, 'playback.solverWalk', 5000, 100);
        tc.reportCondition(`[${label}] the page is in solver mode`, !!pushed);
        if (sword) {
            // ⛓ LIVE: with the sword the solver runs its dash pass AFTER the plain walk landed — the plain route is in
            // hand while it searches, so a running note carries a route (the live view). The host owns the item flags.
            await tc.stateManager.addItemToInventory('Progressive Sword', 1);
            granted = true;
            await tc.stateManager.pingWorker('after-item-grant', 5000);
            const armed = await tc.pollForCondition(() => rt.flags?.hasSword === true, `[${label}] the page holds the sword`, 10000, 100);
            tc.reportCondition(`[${label}] the page holds the sword (the dash pass runs)`, !!armed);
        }

        // The Region Graph mounted (then hidden behind the Region Map); the Region Map shown.
        tc.eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' }, 'tests');
        const look = await tc.pollForValue(() => (graphMapLook()?.on ? graphMapLook() : null), `[${label}] the Region Graph's map look is on`, 30000, 200);
        tc.reportCondition(`[${label}] the Region Graph draws the map node look (merged)`, !!look);
        mapPanel = await regionMapPanel(tc);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
        const map = mapPanel.map;
        const painted = await tc.pollForCondition(() => map?.getDebugState?.()?.lastPaint?.cells > 0 && map._isShown(),
            `[${label}] the Region Map is shown and painted`, 20000, 100);
        tc.reportCondition(`[${label}] the Region Map is shown and painted`, !!painted);
        tc.assertEqual(`[${label}] both panels want the routes (the store is fed): owners`, true,
            solveRoutes.owners.includes('regionMap') && solveRoutes.owners.includes('regionGraph:mapLook'));
        // The game's page must stay ON SCREEN while it plays (a hidden page's frames stall): the flash panel is activated
        // for the walks; the map panels are whatever that leaves them (shown beside it, or hidden behind it).
        tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' }, 'tests');
        await tc.pollForCondition(() => { const r = document.getElementById(panel.flashObjectId)?.getBoundingClientRect?.(); return !!r && r.width > 0; },
            `[${label}] the game page is on screen`, 5000, 100);
        // every room's cell on screen (Follow would keep the camera on the AP region, which a host teleport does not move)
        map.fitAll?.();
        tc.log(`[${label}] during the walks: Region Map ${map._isShown() ? 'shown' : 'HIDDEN'}, Region Graph ${look?.ui.isPanelVisible() ? 'shown' : 'HIDDEN'}`);
        tc.eventBus.subscribe(ROUTES_UPDATED_EVENT, onRoutes, 'tests');
        await tc.pollForCondition(() => solveRoutes.subscribed > 0, `[${label}] the tap listens to the page's solve service`, 5000, 100);
        tc.assertEqual(`[${label}] the tap listens to the page's solve service`, true, solveRoutes.subscribed > 0);

        // ── the walks ──
        const solved = [];
        let liveSeen = 0;
        let lastLivePaint = null;
        for (const room of rooms) {
            const pl = rules.preset_sidecars?.['1']?.[room.region]?.playable_payload ?? null;
            const exits = pl?.exits ?? [];
            const from = room.from ? exits.find((e) => e.exit_id === room.from) : exits.find((e) => e.entrance_spawn);
            const toExit = room.to ? exits.find((e) => e.exit_id === room.to) : exits.find((e) => e !== from && e.exit_tiles?.length);
            const target = room.toTile ?? toExit?.exit_tiles?.[0] ?? null;
            let spawn = from?.entrance_spawn ?? null;
            if (room.returnFrom !== undefined) {
                // the game's own return spawn of the door from `returnFrom` (as the enemy-room rows arrive)
                const vm = await (await fetch(new URL(VANILLA_MAP_URL, document.baseURI).href)).json();
                const lv = vm.levels.find((l) => l.level === pl?.level);
                const door = lv?.entities.find((e) => Number(e.attrs?.to) === room.returnFrom);
                spawn = door ? returnSpawnTable(vm).get(returnKey(pl.level, Math.floor(door.x / vm.tile_size), Math.floor(door.y / vm.tile_size))) ?? null : null;
            }
            if (!pl || !spawn || !target) { tc.reportCondition(`[${label}] ${room.region}: arrival spawn and goal tile`, false); continue; }
            // ⛓ The host teleport can be lost right after the page boots (measured: the bundled feature-checks leg at
            // 1d74b67156, this row's first room and another row's "did not reach level 6" in the same run): ask again.
            let there = false;
            for (let attempt = 1; attempt <= 3 && !there; attempt += 1) {
                rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
                there = await tc.pollForCondition(() => rt.run?.level === pl.level, `[${label}] in level ${pl.level} (try ${attempt})`, 8000, 100);
            }
            if (!there) { tc.reportCondition(`[${label}] teleported into ${room.region}`, false); continue; }
            const answer = rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: [target] });
            if (!answer?.ok) { tc.log(`[${label}] ${room.region}: walkTo refused: ${JSON.stringify(answer)}`); continue; }
            rt.playback.play();
            tc.log(`[${label}] ${room.region}: walkTo ${JSON.stringify(answer)}; after play: ${rt.playback.describe?.()}`);
            // ⛓ A walk accepted but left IDLE (measured on the bundled boot, local at 1d74b67156+: once per run, any room;
            // not this slice's code — the walker is untouched): asked again, and each re-ask is logged as such.
            for (let reask = 1; reask <= 2; reask += 1) {
                const moving = await tc.pollForCondition(() => rt.playback.state !== 'idle', `[${label}] ${room.region}: the walk started`, 3000, 50);
                if (moving) break;
                tc.log(`[${label}] ${room.region}: RE-ASK ${reask} — the walk stayed idle 3 s after walkTo + play (${rt.playback.describe?.()})`, 'warn');
                rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: [target] });
                rt.playback.play();
            }
            const solves0 = rt.playback.solverStats?.solves ?? 0;
            const watchLive = () => {
                const lp = map.getDebugState?.()?.lastPaint;
                if (lp?.liveRoutes > 0 && lp !== lastLivePaint) { liveSeen += 1; lastLivePaint = lp; }
            };
            for (let leg = 0; leg < 2; leg += 1) {
                await tc.pollForCondition(() => {
                    watchLive();
                    // settled, or fallen back to IDLE without a solve (the re-ask below)
                    return ['done', 'failed'].includes(rt.playback.state) || !!rt.halted
                        || (rt.playback.state === 'idle' && (rt.playback.solverStats?.solves ?? 0) === solves0);
                }, `[${label}] ${room.region}: the walk settled`, 60000, 50);
                if (rt.playback.state !== 'idle' || (rt.playback.solverStats?.solves ?? 0) !== solves0) break;
                tc.log(`[${label}] ${room.region}: RE-ASK — the walk fell back to idle without a solve (${rt.playback.describe?.()})`, 'warn');
                rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: [target] });
                rt.playback.play();
            }
            const s = rt.playback.solverStats;
            tc.log(`[${label}] ${room.region} (level ${pl.level}): ${rt.playback.describe?.()}; solves ${s.solves}; last `
                + `${JSON.stringify({ ...(s.lastSolve ?? {}), goal: s.lastSolve?.goal?.kind })}; store levels `
                + `${JSON.stringify(solveRoutes.store.levels())}; events ${events.length}`);
            const finalHere = await tc.pollForCondition(() => !!solveRoutes.store.finalFor(pl.level),
                `[${label}] ${room.region}: a final route on level ${pl.level}`, 5000, 100);
            if (finalHere) solved.push({ region: room.region, level: pl.level, runLevel: rt.run?.level });
            try { rt.playback.reset(); } catch { /* next room */ }
        }
        tc.log(`[${label}] routesUpdated events: ${events.length} (${events.filter((e) => !e.final).length} live)`);
        tc.assertEqual(`[${label}] at least 2 rooms solved with a final route (${solved.map((r) => r.region).join(', ')})`, true, solved.length >= 2);
        // ⛔ the level the solver's route is on IS the room's payload level (a route on the wrong room is the failure)
        for (const r of solved) {
            tc.assertEqual(`[${label}] ${r.region}: the route's level = the region payload's level`, r.level, solveRoutes.store.finalFor(r.level)?.level ?? null);
        }
        tc.assertEqual(`[${label}] the store's levels are exactly the solved rooms'`, JSON.stringify([...new Set(solved.map((r) => r.level))].sort((a, b) => a - b)),
            JSON.stringify(solveRoutes.store.levels()));
        tc.log(`[${label}] live: ${events.some((e) => e.final === false) ? 'a live route was published' : 'no running note carried a route'}; `
            + `Region Map paints with a live route: ${liveSeen}`);
        if (sword) {
            tc.assertEqual(`[${label}] a LIVE route was published while a solve ran (routesUpdated final: false)`, true, events.some((e) => e.final === false));
            tc.assertEqual(`[${label}] the shown Region Map drew a live (dashed) route during a solve`, true, liveSeen > 0);
        }

        // ── the Region Map: the routes on exactly the solved rooms' cells ──
        tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
        await tc.pollForCondition(() => map._isShown(), `[${label}] the Region Map is shown`, 5000, 100);
        map.fitAll?.();
        const solvedLevels = new Set(solved.map((r) => r.level));
        const want = [...solvedLevels].flatMap((l) => cellKeysOnLevel(map.model, l)).sort();
        const mapDrew = await tc.pollForValue(() => {
            const lp = map.getDebugState?.()?.lastPaint;
            return lp && lp.routes === want.length ? lp : null;
        }, `[${label}] the Region Map draws a route on each solved room's cell (${want.length})`, 15000, 100);
        const mapKeys = [...(map._lastPaint?.routeKeys ?? [])].sort();
        if (!mapDrew) {
            // ⛓ DIAGNOSIS: which store and painter the registry's Seedling entries hold, and what the painter sees
            const diag = {};
            for (const id of ['flash_seedling', 'flash_seedling_gen']) {
                const cm = substrateRegistry.get(id)?.compositeMap ?? null;
                diag[id] = { solverRoutes: !!cm?.solverRoutes, sameTap: cm?.solverRoutes?.tap === solveRoutes,
                    tapLevels: cm?.solverRoutes?.tap?.store?.levels?.() ?? null, drawRoute: typeof cm?.drawRoute };
            }
            const k0 = want[0];
            const f0 = k0 ? map.frames.get(k0) : null;
            const c0 = k0 ? map.model.cells.get(k0) : null;
            diag.cell = { key: k0, substrate: c0?.region?.substrate ?? null, hint: c0?.region?.render_hint ?? null,
                level: c0?.region?.playable_payload?.level ?? null, frame: f0 ? { ext: f0.ext, tilePx: f0.tilePx } : null };
            try { diag.painter = (await import('../../flashPanel/seedlingCompositeMap.js')).seedlingCompositeMapStats(); } catch (e) { diag.painter = String(e); }
            diag.source = { player: map.source?.playerId ?? null, rules: !!map.source?.rules };
            diag.paint = { art: map._lastPaint?.art, generic: map._lastPaint?.generic, cells: map._lastPaint?.cells, enabled: map.solverRoutes.enabled };
            tc.log(`[${label}] DIAG ${JSON.stringify(diag)}`, 'error');
        }
        tc.log(`[${label}] Region Map route cells: ${JSON.stringify(mapKeys)}`);
        tc.assertEqual(`[${label}] the Region Map draws routes on exactly the solved rooms' cells`, JSON.stringify(want), JSON.stringify(mapKeys));
        tc.assertEqual(`[${label}] every Region Map route cell's level is a solved level`, true,
            mapKeys.length > 0 && mapKeys.every((k) => solvedLevels.has(levelOfCell(map.model, k))));
        tc.reportCondition(`[${label}] the Region Map drew them`, !!mapDrew);

        // ── the Region Graph: hidden during the walks, it draws them on its show ──
        if (look) {
            const deferred = look.solverRoutes.stats.deferred;
            tc.log(`[${label}] Region Graph consumer: ${JSON.stringify(look.solverRoutes.stats)}`);
            const graphHiddenNow = look.solverRoutes.stats.deferred > 0 && !look.ui.isPanelVisible();
            if (graphHiddenNow) tc.assertEqual(`[${label}] the hidden Region Graph asked no paint for the routes (deferred ${deferred})`, true, deferred > 0);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' }, 'tests');
            const graphDrew = await tc.pollForValue(() => (look.stats.routes >= solvedLevels.size ? { ...look.stats } : null),
                `[${label}] the Region Graph draws the routes on show`, 20000, 100);
            const gKeys = [...(look.stats.routeKeys ?? [])];
            tc.log(`[${label}] Region Graph route cells: ${JSON.stringify(gKeys)}`);
            tc.reportCondition(`[${label}] the Region Graph (merged, map look) draws a route on each solved room (${look.stats.routes})`, !!graphDrew);
            tc.assertEqual(`[${label}] every Region Graph route cell's level is a solved level`, true,
                gKeys.length > 0 && gKeys.every((k) => solvedLevels.has(levelOfCell(look.model, k))));
            // toggle OFF on the graph: no route drawn, its want released
            await settingsManager.updateSetting(SOLVER_ROUTES_GRAPH_KEY, false, { persist: false });
            const gOff = await tc.pollForCondition(() => !look.solverRoutes.enabled && look.stats.routes === 0,
                `[${label}] Region Graph toggle off: no route drawn`, 10000, 100);
            tc.reportCondition(`[${label}] the Region Graph toggle OFF draws none and releases its want`, !!gOff && !solveRoutes.owners.includes('regionGraph:mapLook'));
            tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
        }
        // toggle OFF on the map: none drawn; no panel wants the routes → the tap is closed (0 listeners of its own)
        await settingsManager.updateSetting(SOLVER_ROUTES_MAP_KEY, false, { persist: false });
        const mOff = await tc.pollForCondition(() => !map.solverRoutes.enabled && map.getDebugState?.()?.lastPaint?.routes === 0,
            `[${label}] Region Map toggle off: no route drawn`, 10000, 100);
        tc.reportCondition(`[${label}] the Region Map toggle OFF draws none`, !!mOff);
        tc.assertEqual(`[${label}] both toggles off: no want, the tap closed`, '0/false', `${solveRoutes.wants}/${solveRoutes.isOpen}`);
    } finally {
        try { tc.eventBus.unsubscribe(ROUTES_UPDATED_EVENT, onRoutes, 'tests'); } catch { /* best effort */ }
        try { rt?.playback.reset(); } catch { /* best effort */ }
        if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
        try { await mapPanel?.close(); } catch { /* best effort */ }
        for (const k of keys) {
            const fallback = k === RUNTIME_KEY ? 'auto' : k === DISCOVERY_MODE_KEY ? false : true;
            try { await settingsManager.updateSetting(k, previous[k] ?? fallback, { persist: false }); } catch { /* best effort */ }
        }
    }
    return tc.getOverallResult();
};

// ⛓ The playthrough row is REGISTERED in testCases/solverRouteTilesTests.js (last in discovery): see there.

registerTest({
    id: 'seedling-js-solver-routes-on-tiles-generated',
    name: 'Seedling JS solver: the solver\'s routes on the tiles of a GENERATED Seedling world (seedling_generated_room)',
    description: 'As the playthrough row, on seedling_generated_room (embedded records, not the atlas): each generated '
        + 'room\'s route is on its own level and drawn on its own cell only.',
    testFunction: solverRoutesOnTiles({ presetPath: PRESET_PATH, rooms: GENERATED_ROUTE_ROOMS, label: 'generated', ownRooms: true }),
    category: 'Seedling JS solver',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/**
 * ⛓ SOLVER ROUTES — the WASM runtime (js-28's condition c): the wasm engine's solve service is the same worker service
 * (`createWorkerSolveService`), so its progress notes feed the same store and its rooms draw too. The engine builds its
 * service LAZILY at its first solve, and a listener made mid-solve hears only the next one: the first walk (the chest)
 * may leave no route; the second (the house door, same room) must. seedling_atlas_location, the Region Map shown.
 */
async function seedlingWasmSolverRoutesOnTiles(tc) {
    let previousMap;
    try { previousMap = await settingsManager.getSetting(SOLVER_ROUTES_MAP_KEY); } catch { previousMap = undefined; }
    let mapPanel = null;
    try {
        await withRuntimeRestored(tc, async () => {
            await settingsManager.updateSetting(SOLVER_ROUTES_MAP_KEY, true, { persist: false });
            const up = await atlasPresetOn(tc, 'wasm', ATLAS_LOCATION_PATH, HOUSE_REGION);
            if (!up) return;
            mapPanel = await regionMapPanel(tc);
            const map = mapPanel.map;
            tc.eventBus.publish('ui:activatePanel', { panelId: 'flashPanel' }, 'tests');
            tc.assertEqual('[wasm] the Region Map wants the routes', true, solveRoutes.owners.includes('regionMap'));
            const rules = await (await fetch(new URL(ATLAS_LOCATION_PATH, document.baseURI).href)).json();
            const level = rules.preset_sidecars['1'][HOUSE_REGION].playable_payload.level;
            const botPanel = await tc.pollForValue(() => getBotPanel(), 'playback bot panel instance', 5000, 100);
            const bot = botPanel?.getBot?.() ?? null;
            tc.reportCondition('[wasm] the playback bot is mounted', !!bot);
            if (!bot) return;
            const walk = async (goal, what) => {
                const before = JSON.stringify(solveRoutes.store.levels());
                bot._publishWalkTo(goal);
                const done = await tc.pollForCondition(() => !!solveRoutes.store.finalFor(level) || readCurrentRegion() !== HOUSE_REGION,
                    `[wasm] ${what}: settled`, 60000, 200);
                tc.log(`[wasm] ${what}: services ${getSeedlingSolveServices().length}, tap subscribed ${solveRoutes.subscribed}, `
                    + `store ${before} → ${JSON.stringify(solveRoutes.store.levels())}`);
                return done;
            };
            await walk({ kind: 'location', name: CHEST_LOCATION }, 'the chest');
            await tc.pollForCondition(() => solveRoutes.subscribed > 0, '[wasm] the tap listens to the wasm engine\'s service', 5000, 100);
            if (!solveRoutes.store.finalFor(level)) await walk({ kind: 'exit', name: HOUSE_EXIT }, 'the house door');
            tc.assertEqual('[wasm] the tap listens to the wasm engine\'s solve service', true, solveRoutes.subscribed > 0);
            tc.assertEqual(`[wasm] a FINAL route on the house's level (${level}) from the wasm engine's solve`, level,
                solveRoutes.store.finalFor(level)?.level ?? null);
            tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
            map.fitAll?.();
            const drew = await tc.pollForCondition(() => (map._lastPaint?.routeKeys ?? []).length > 0,
                '[wasm] the Region Map draws the route', 10000, 100);
            const keys = map._lastPaint?.routeKeys ?? [];
            tc.log(`[wasm] Region Map route cells: ${JSON.stringify(keys)}`);
            tc.reportCondition('[wasm] the Region Map draws the wasm solve\'s route', !!drew);
            tc.assertEqual('[wasm] … on the house\'s level only', true,
                keys.length > 0 && keys.every((k) => levelOfCell(map.model, k) === level));
        });
    } finally {
        try { await mapPanel?.close(); } catch { /* best effort */ }
        try { await settingsManager.updateSetting(SOLVER_ROUTES_MAP_KEY, previousMap ?? true, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}



// ── ⛓ SOLVE AHEAD (slice seedling-solve-ahead) ────────────────────────────────────────────────────────────────────────
//
// ⚖ the user 2026-11-30T02:26:21.441Z (item 5); picks 2026-12-01 ("A: chain, use if exact", "Whole path", "JS and wasm
// together"; option 2 for the wasm seed). The rows read the chain only through what it PUBLISHES (`seedlingSolve:ahead`
// on the bus: an unregistered publish would be dropped, so the row is also the registration's witness) and the
// runtime's own counters, and they report the ADOPT RATE (adopted / hops the chain solved) with every mismatch field.

/**
 * @param {'js'|'wasm'} runtime
 * @param {{forceMismatch: boolean}} o  true: a Progressive Sword is delivered once the chain holds an ahead plan
 */
function seedlingSolveAheadRow(runtime, { forceMismatch }) {
    return async (tc) => {
        const tag = `[${runtime}${forceMismatch ? ' mismatch' : ''}]`;
        const events = [];
        // ⛓ UI HANDOVER (slice seedling-solve-ahead-ui-handover; since seedling-solver-follow-ui the HELD view's rule) — what
        // the Solver section held on the bot's room shows just after each adoption (the panel hears the event right after
        // this bus subscriber: read it on the next turn)
        const handovers = [];
        // ⛓ FOLLOW THE SOLVER (slice seedling-solver-follow-ui) — what the section SHOWS just after each ahead solve ended
        const follows = [];
        const onAhead = (e) => {
            events.push(e);
            if (e?.type === 'ready') {
                setTimeout(() => {
                    const p = getActivePanelInstance();
                    const v = p?._solveProgressView ?? null;
                    follows.push({ level: e.level, solveId: e.solveId ?? null, shownSolve: v?.state?.solveId ?? null,
                        shownLevel: stateLevel(v?.state), first: v?.position()?.text ?? null, line: v?.lineText() ?? null,
                        under: p?._solveProgressLine?.lineText?.() ?? null });
                }, 0);
            }
            if (e?.type !== 'adopted') return;
            setTimeout(() => {
                const v = getActivePanelInstance()?._solveProgressView ?? null;
                const f = v?.handoverInfo?.follow ?? null;
                const st = v?.handover?.shown(v._facts(), { held: true }) ?? null;
                handovers.push({ level: e.level, solveId: e.solveId ?? null, fromLevel: e.fromLevel ?? null, inFlight: e.inFlight === true,
                    follow: f ? { solveId: f.solveId, recorded: f.recorded, asked: f.asked, fromLevel: f.fromLevel } : null,
                    shownLevel: stateLevel(st), line: v?.handover?.line(v._facts(), { held: true }) ?? null });
            }, 0);
        };
        const plans = [];
        const onPlan = (plan) => plans.push(plan);
        let previousSolver = true;
        let granted = false;
        let sessionPoll = null;
        const sessions = [];
        try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* keep the default (on) */ }
        try {
            await withRuntimeRestored(tc, async () => {
                await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
                tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
                const botPanel = await tc.pollForValue(() => getBotPanel(), `${tag} playback bot panel instance`, 5000, 100);
                const bot = botPanel?.getBot?.() ?? null;
                tc.reportCondition(`${tag} the playback bot is mounted`, !!bot);
                if (!bot) return;
                bot.reset?.();
                const up = await atlasPresetOn(tc, runtime, ATLAS_PATH, OVERWORLD);
                if (!up) return;
                const sphere = await tc.pollForCondition(() => (getSphereStateSingleton().getSphereData()?.length ?? 0) > 0,
                    `${tag} the preset's embedded sphere log (the chest) is loaded`, 10000, 200);
                tc.reportCondition(`${tag} the sphere log is loaded`, !!sphere);
                if (!sphere) return;
                tc.eventBus.subscribe(SOLVE_AHEAD_EVENT, onAhead, 'tests');
                tc.eventBus.subscribe('playbackBot:planUpdated', onPlan, 'tests');
                // ⛓ PLAYED (JS) — every session the page runs, held (a replaced session keeps its final keys): what a room
                // whose plan was adopted actually PLAYED, compared below to the adopted plan's keys.
                if (runtime === 'js') {
                    sessionPoll = setInterval(() => {
                        const s = up.rt?.session ?? null;
                        if (s && !sessions.includes(s)) sessions.push(s);
                    }, 20);
                }
                const wasmChain = () => getSeedlingWasmAheadChains().find((c) => c.api.stats.routes > 0) ?? null;
                const chainApi = () => (runtime === 'js' ? up.rt?.solveAhead : wasmChain()?.api) ?? null;
                const chainDiag = () => {
                    const a = chainApi();
                    const es = runtime === 'wasm' ? wasmChain()?.engineStats : null;
                    return (a ? `chain ${a.state} goals ${a.goals.length} stop ${a.stopReason ?? '-'} stats ${JSON.stringify(a.stats)}` : 'no chain api')
                        + (es ? `; engine arrivalClock ${JSON.stringify(es.arrivalClock)}; latchWaits ${JSON.stringify(es.latchWaits)}; adoptClock ${JSON.stringify(es.adoptClock)}` : '');
                };
                // ── into the dungeon: two doors, walked as manual exits (no plan: nothing is solved ahead yet) ──
                for (const [exit, to] of [[`${OVERWORLD} -> ${OWLS_NEST}`, OWLS_NEST], [`${OWLS_NEST} -> ${DUNGEON}`, DUNGEON]]) {
                    bot._publishWalkTo({ kind: 'exit', name: exit });
                    const there = await tc.pollForCondition(() => readCurrentRegion() === to, `${tag} walked into ${to}`, 60000, 200);
                    tc.reportCondition(`${tag} walked into ${to}`, !!there);
                    if (!there) return;
                }
                const routesBefore = events.filter((e) => e.type === 'route').length;
                // ── the sphere queue: the chest, three doors away ──
                bot.refresh?.();
                await bot.play();
                const routed = await tc.pollForValue(() => events.slice().reverse().find((e) => e.type === 'route' && e.hops >= 2) ?? null,
                    `${tag} the ahead chain took the bot's route`, 20000, 100);
                tc.log(`${tag} the bot's plan: ${JSON.stringify(bot.getPlan?.()?.path?.map((p) => p.exitUsed ?? p.locationName) ?? null)}; `
                    + `chain route ${JSON.stringify(routed)} (routes before ${routesBefore}); plans seen ${plans.length}: `
                    + `${JSON.stringify(plans.map((p) => (p?.path ?? []).map((h) => h.exitUsed ?? h.locationName ?? h.type)))}; ${chainDiag()}`);
                tc.reportCondition(`${tag} the ahead chain took the bot's whole route (≥ 2 rooms ahead)`, !!routed);
                if (forceMismatch) {
                    // an AP delivery the prediction cannot know, the moment the chain starts its first ahead solve (the
                    // player is still in the room before it)
                    const ready = await tc.pollForCondition(() => events.some((e) => e.type === 'solving'),
                        `${tag} the chain is solving ahead`, 60000, 20);
                    tc.reportCondition(`${tag} the chain is solving ahead before the delivery`, !!ready);
                    await tc.stateManager.addItemToInventory('Progressive Sword', 1);
                    granted = true;
                    await tc.stateManager.pingWorker('after-item-grant', 5000);
                }
                const chest = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(CHEST_LOCATION) || errorStatuses(bot).length > 0,
                    `${tag} the bot walked to the house and checked "${CHEST_LOCATION}"`, 120000, 250);
                tc.assertEqual(`${tag} the chest was checked`, true, !!chest && snapshotFacts(tc).checked.has(CHEST_LOCATION));
                tc.assertEqual(`${tag} no error: status`, '[]', JSON.stringify(errorStatuses(bot)));
                const adopted = events.filter((e) => e.type === 'adopted');
                const mismatched = events.filter((e) => e.type === 'mismatch');
                const solved = events.filter((e) => e.type === 'solving').length;
                const fields = {};
                for (const m of mismatched) for (const f of m.fields ?? []) fields[f] = (fields[f] ?? 0) + 1;
                tc.log(`${tag} ADOPT RATE ${adopted.length}/${adopted.length + mismatched.length} arrivals with an ahead plan `
                    + `(${solved} ahead solve(s)); adopted levels ${JSON.stringify(adopted.map((e) => `${e.level}${e.inFlight ? '(in flight)' : ''}${e.seedIgnored ? '(seed skipped)' : ''}`))}; `
                    + `mismatch fields ${JSON.stringify(fields)}; events ${JSON.stringify(events.map((e) => (e.why ? `${e.type}(${e.why})` : e.fields ? `${e.type}@${e.level}[${e.fields.join(',')}]${e.values ? JSON.stringify(e.values) : ''}` : e.level !== undefined ? `${e.type}@${e.level}` : e.type)))}; ${chainDiag()}`);
                if (forceMismatch) {
                    tc.assertEqual(`${tag} the delivery made an arrival MISMATCH its prediction (seedlingSolve:ahead mismatch, fields named)`,
                        true, mismatched.length > 0 && mismatched.every((m) => Array.isArray(m.fields) && m.fields.length > 0));
                } else {
                    tc.assertEqual(`${tag} an arrival ADOPTED its pre-solved plan (seedlingSolve:ahead adopted)`, true, adopted.length > 0);
                }
                // ⛓ FOLLOW THE SOLVER — each ahead solve that ended was what the section showed (or a later one already running, or
                // the bot's own room's live solve, which wins), on its own level, under a first line that says where the solver is
                tc.log(`${tag} FOLLOW THE SOLVER per ahead solve ${JSON.stringify(follows)}`);
                const levelOfSolve = new Map(events.filter((e) => e.type === 'solving').map((e) => [e.solveId, e.level]));
                const FIRST_LINE = /^(\d+ levels? ahead of the bot \(bot in level \d+\)\.|Solving the bot's level \(\d+\) now\. The bot is waiting\.|The next check is in the bot's level|The bot has no route)/;
                const followed = follows.filter((f) => FIRST_LINE.test(f.first ?? '') && !/not recorded/.test(f.line ?? '')
                    && (f.first.startsWith('Solving the bot') || (f.shownSolve >= f.solveId && f.shownLevel === levelOfSolve.get(f.shownSolve))));
                tc.assertEqual(`${tag} FOLLOW THE SOLVER: the section showed each ahead solve as it was made (its level, the first line)`,
                    `${follows.length}/${follows.length}`, `${followed.length}/${follows.length}`);
                tc.reportCondition(`${tag} FOLLOW THE SOLVER: at least one ahead solve ended`, follows.length > 0);
                if (!forceMismatch) {
                    // the button, both ways: held = the bot's room's solve, under the game unchanged; then the solver again
                    const p = getActivePanelInstance();
                    const v = p._solveProgressView;
                    const button = p._solveWatchView.holdButton;
                    const under = p._solveProgressLine.state;
                    tc.assertEqual(`${tag} the button follows by default`, 'Show the bot\'s level', button.textContent);
                    button.click();
                    const held = v.state;
                    tc.assertEqual(`${tag} "Show the bot's level" holds the section on the bot's room`,
                        `Follow the solver/${p._roomLevel()}/true`, `${button.textContent}/${stateLevel(held)}/${held === v.handover.shown(v._facts(), { held: true })}`);
                    tc.assertEqual(`${tag} … and the line under the game still follows the solver`, true,
                        p._solveProgressLine.state === under || p._solveProgressLine.state === v.handover.shown(v._facts()));
                    button.click();
                    tc.assertEqual(`${tag} "Follow the solver" lets go`, 'Show the bot\'s level/true',
                        `${button.textContent}/${v.state === v.handover.shown(v._facts())}`);
                }
                // ⛓ UI HANDOVER — each adoption: the section HELD on the bot's room follows THAT ahead solve (not the previous
                // room's), shows its room when its progress was recorded, and says so in the line above the headline
                tc.log(`${tag} UI HANDOVER per adoption ${JSON.stringify(handovers)}`);
                // the panel listens from the start (and re-checks its services on the chain's `route`): every adopted solve's
                // progress was asked (recorded, or adopted in flight before its first note), so none reads "not recorded";
                // a recorded one shows its own room
                const handedOver = handovers.filter((h) => Number.isInteger(h.solveId) && h.follow?.solveId === h.solveId
                    && (h.follow.recorded === true || h.follow.asked === true) && (!h.follow.recorded || h.shownLevel === h.level)
                    && typeof h.line === 'string' && h.line.startsWith('Solv') && !h.line.includes('not recorded'));
                tc.assertEqual(`${tag} UI HANDOVER: held on the bot's room, the section shows every adopted ahead solve (followed, asked, its room, the line)`,
                    `${adopted.length}/${adopted.length}`, `${handedOver.length}/${adopted.length}`);
                if (runtime === 'js') {
                    // the page's own boots and crossings (a crossing the HOST re-boots is an arrival, not a continuation)
                    tc.log(`${tag} the page's boots and crossings: ${JSON.stringify((up.rt.events ?? [])
                        .filter((e) => e.type === 'boot' || e.type === 'transition')
                        .map((e) => (e.type === 'boot' ? `t${e.t} boot L${e.level} — ${e.why}` : `t${e.t} cross ${e.from}→${e.to}`)))}; `
                        + `solver ${JSON.stringify(up.rt.playback.solverStats ?? null)?.slice(0, 600)}; solver events `
                        + `${JSON.stringify((up.rt.events ?? []).filter((e) => e.type === 'solver').map((e) => `t${e.t} ${e.solver}`))}`);
                    assertNoDeathNoHalt(tc, runtime, up.rt);
                    // ⛓ PLAYED — each adopted room: its session (booted at that level after the adopt) played the adopted
                    // plan's keys, and no stale refutation fell inside it (an adopt the host's re-boot refuted is no adopt).
                    const rtEvents = up.rt.events ?? [];
                    const refutedAt = rtEvents.filter((e) => e.type === 'solver' && e.solver === 'refuted').map((e) => e.t);
                    // each adopted room ↔ a session booted at its level (a route may visit a level twice) whose keys ARE the plan:
                    // after the room's solve wait (empty ticks: an in-flight adopt waits a few), key for key, to the plan's end
                    // or the session's (the row stops at the chest; the live session may end in the chest's ceremony hold, held
                    // ticks with no keys)
                    const used = new Set();
                    const keysOf = (x) => (x.perTick ?? []).map((h) => [...h].sort().join('+'));
                    const matchAt = (keys, plan, live) => {
                        for (let o = 0; o <= Math.min(keys.length - 1, 30); o += 1) {
                            if (!keys.slice(0, o).every((k) => k === '')) break;
                            const n = Math.min(plan.length, keys.length - o);
                            let t = 0;
                            while (t < n && keys[o + t] === plan[t]) t += 1;
                            if (t === n && n > 0) return { offset: o, matched: n, heldTail: 0 };
                            if (live && t > 0 && keys.slice(o + t).every((k) => k === '')) return { offset: o, matched: t, heldTail: keys.length - o - t };
                        }
                        return null;
                    };
                    const played = adopted.map((a) => {
                        // the adopted plan's keys: on the adopt event, or (adopted in flight) on its entry's `ready` after it
                        const ready = events.slice(events.indexOf(a)).find((e) => e.type === 'ready' && e.level === a.level) ?? null;
                        const plan = a.keys ?? ready?.keys ?? null;
                        const atLevel = sessions.filter((x) => !used.has(x) && x.staging?.boot?.level === a.level);
                        for (const x of atLevel) {
                            const m = plan ? matchAt(keysOf(x), plan, x === up.rt.session) : null;
                            if (m) { used.add(x); return { level: a.level, planTicks: plan.length, playedTicks: x.perTick.length, ...m, sessionT: x.staging?.seam?.time ?? null }; }
                        }
                        return { level: a.level, planTicks: plan?.length ?? null, offset: -1, matched: 0, sessionsAtLevel: atLevel.length,
                            played: atLevel.map((x) => keysOf(x).slice(0, 6)), plan: plan?.slice(0, 6) ?? null };
                    });
                    const transitions = rtEvents.filter((e) => e.type === 'transition').map((e) => e.t);
                    const boots = rtEvents.filter((e) => e.type === 'boot');
                    const stale = adopted.map((a) => {
                        // the room's boot at that level, the latest one before the next crossing out of it
                        const b = boots.filter((x) => x.level === a.level).at(-1);
                        const end = transitions.find((t) => b && t > b.t) ?? Infinity;
                        return b ? refutedAt.filter((t) => t >= b.t && t <= end).length : null;
                    });
                    const ok = played.filter((p, i) => p.offset >= 0 && p.matched > 0 && stale[i] === 0);
                    tc.log(`${tag} PLAYED-ADOPT RATE ${ok.length}/${adopted.length} adopted (${adopted.length + mismatched.length} arrivals with an ahead plan); `
                        + `per room ${JSON.stringify(played.map((p, i) => ({ ...p, staleRefutations: stale[i] })))}; sessions held ${sessions.length}`);
                    if (!forceMismatch) {
                        tc.assertEqual(`${tag} every adopted room PLAYED its adopted plan (keys equal, no stale refutation)`,
                            adopted.length, ok.length);
                    }
                }
            });
        } finally {
            if (sessionPoll) clearInterval(sessionPoll);
            try { getActivePanelInstance()?._solveWatchView?.setHeld(false); } catch { /* best effort */ }
            try { tc.eventBus.unsubscribe(SOLVE_AHEAD_EVENT, onAhead, 'tests'); } catch { /* best effort */ }
            try { tc.eventBus.unsubscribe('playbackBot:planUpdated', onPlan, 'tests'); } catch { /* best effort */ }
            if (granted) { try { await tc.stateManager.removeItemFromInventory('Progressive Sword', 1); } catch { /* best effort */ } }
            try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
        }
        return tc.getOverallResult();
    };
}

// ── ⛓⛓ seedling-checkpoint-resume (S2 of the Seedling checkpoints plan): RESUME A JS CHECKPOINT ─────────────────────
//
// ⚖ the maintainer 2026-12-04 ("Recorded first", "JS now, wasm later"; the S1–S4 launch). On seedling_atlas, JS runtime, the
// solver mode on. RECORD: a real walk — the Playback Bot takes the Starting House chest (into the house and the check),
// then the bot walks out of the house (an arrival in the start region) and down the owl's nest stairs (an arrival in
// owls_nest_entrance). At that arrival, AFTER the glue's arrival boot (S1 as-built: not on regionMove), the row takes
// the record (`apStateAtArrival` + `exportCheckpoint()` + the arrival staging digest) and then the first Playback Bot
// target and the first solve request after it (a manual cross-region target: the queue's one location is checked, so
// the bot's own ROUTE picks the first leg). A FRESH GAME: another preset, then seedling_atlas again (a new page at the
// start, nothing checked). RESUME: `resumeSeedlingCheckpoint`; then the AP region is the game's room, the checked set
// is the recorded one, the arrival staging digest and the first request's identity are the recorded ones, and the
// first Playback Bot target is the recorded one (the plan's §2 (i)).
// The first request's identity leaves out `perTick` / `live` (`solveRequestIdentity`: the idle ticks between the boot
// and the ask are wall-clock); their lengths are logged.

const CKPT_HOUSE_EXIT = `starting_house -> ${TOOLS_START}`; // level 86 → the start region (level 0)
const CKPT_OWLS_EXIT = `${TOOLS_START} -> ${TOOLS_OWLS}`; // the start region (level 0) → owls_nest_entrance (level 2)
const CKPT_TARGET = Object.freeze({ region: TOOLS_DUNGEON, x: 5, y: 5 }); // the manual target after the arrival
const loadLevelRun = () => import(/* @vite-ignore */ new URL('modules/seedlingDemo/levelRun.js', document.baseURI).href);

/** The page's boots at `level` since event index `from`. */
const ckptBootsAt = (rt, level, from) => rt.events.slice(from).filter((e) => e.type === 'boot' && e.level === level);

/** The bot, the atlas preset on the JS page (a FRESH adapter), the page running and gameState in the start region. */
async function ckptAtlasUp(tc, label, { presetPath = ATLAS_PATH, startRegion = TOOLS_START, startLevel = 0 } = {}) {
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const ready = await botOnSeedlingPreset(tc, 'js', { presetPath });
    if (!ready) return null;
    const up = await atlasPanelOnJs(tc, staleAdapter);
    if (!up) return null;
    const at = await tc.pollForCondition(() => readCurrentRegion() === startRegion && up.rt.run?.level === startLevel
        && getSeedlingRegionGlue()?.binding?.region === startRegion && !getSeedlingRegionGlue()?.binding?.pendingArrival,
    `[${label}] the new game stands in ${startRegion} (gameState, the binding, the page at level ${startLevel})`, 20000, 200);
    tc.reportCondition(`[${label}] the new game stands in ${startRegion}`, !!at);
    const pushed = await tc.pollForCondition(() => up.rt.playback.solverWalk === true, `[${label}] the solver mode reached the page`, 5000, 100);
    tc.reportCondition(`[${label}] the page is in solver mode`, !!pushed);
    return at && pushed ? { ...up, bot: ready.bot } : null;
}

/**
 * A REAL walked crossing: the Playback Bot walks the exit `exitName` (the page's solver plays it; the loop-bot atlas
 * row's route), then the row waits for the crossing AND the glue's arrival boot in `region` (level `toLevel`), and for
 * the walk to be over. (Keys by `tileRoute` stall on the vanilla overworld: measured, (88,136) → (182,184).)
 */
async function ckptCross(tc, rt, bot, { exitName, toLevel, region, label }) {
    const from = rt.events.length;
    bot.walkToExit(exitName);
    const arrived = await tc.pollForValue(() => {
        const g = getSeedlingRegionGlue();
        const boots = ckptBootsAt(rt, toLevel, from);
        return rt.run?.level === toLevel && readCurrentRegion() === region && g?.binding?.region === region
            && !g.binding.pendingArrival && boots.length > 0 && g.isBotWalking() !== true ? boots.at(-1) : null;
    }, `${label}: the bot crossed "${exitName}" and the glue's arrival booted (level ${toLevel}, ${region})`, 60000, 100);
    if (!arrived) {
        tc.log(`${label}: bot "${bot.getStatus?.()}"; page ${JSON.stringify({ level: rt.run?.level, state: rt.playback.state })}; `
            + `region ${readCurrentRegion()}; walk ${rt.playback.describe?.()}`, 'error');
    }
    tc.reportCondition(`${label}: into ${region}, the arrival booted, the walk over`, !!arrived);
    return arrived;
}

/**
 * The first Playback Bot target and the first solve request after now, for the manual target `CKPT_TARGET`; the walk is
 * stopped once both are in. `{target, requestDigest, perTick, live}` or null.
 */
async function ckptFirstAfter(tc, { bot, rt }, label) {
    const svc = rt.playback.solveService ?? null;
    tc.reportCondition(`[${label}] the page has a solve service to tap`, !!svc);
    if (!svc) return null;
    let request = null;
    let target = null;
    const origStart = svc.start;
    const origPublish = bot._publishWalkTo;
    svc.start = function start(req, opts) { if (!request) request = req; return origStart.call(this, req, opts); };
    bot._publishWalkTo = function publish(t) { if (!target) target = { ...t }; return origPublish.call(this, t); };
    try {
        bot.stop?.();
        const r = bot.walkToTile(CKPT_TARGET.region, CKPT_TARGET.x, CKPT_TARGET.y);
        tc.assertEqual(`[${label}] the bot took the manual target`, true, !!r?.ok);
        await tc.pollForCondition(() => !!request && !!target, `[${label}] the first bot target and the first solve request`, 30000, 50);
    } finally {
        svc.start = origStart;
        bot._publishWalkTo = origPublish;
        bot.stop?.();
        try { rt.playback.reset?.(); } catch { /* best effort */ }
    }
    await tc.pollForCondition(() => !['walking', 'waiting'].includes(rt.playback.state), `[${label}] the walk stopped`, 10000, 100);
    if (!request || !target) return null;
    const { canonicalDigestText, digestOfText } = await loadLevelRun();
    const requestDigest = digestOfText(canonicalDigestText(solveRequestIdentity(request)));
    const out = { target, requestDigest, goal: request.solverGoal ?? null, perTick: request.perTick?.length ?? null,
        stagingBoot: request.staging?.boot ?? null };
    tc.log(`[${label}] FIRST AFTER THE ARRIVAL ${JSON.stringify(out)}`);
    return out;
}

export async function seedlingJsRuntimeCheckpointResume(tc) {
    let previousSolver = true;
    try { previousSolver = await settingsManager.getSetting(SOLVER_WALK_KEY, true); } catch { /* the default (on) */ }
    try {
        await settingsManager.updateSetting(SOLVER_WALK_KEY, true, { persist: false });
        return await withRuntimeRestored(tc, async () => {
            // ── RECORD: a real walk to a mid-game arrival ──
            const rec = await ckptAtlasUp(tc, 'record');
            if (!rec) return;
            tc.assertEqual('[record] fresh game: the chest is unchecked', false, snapshotFacts(tc).checked.has(CHEST_LOCATION));
            await rec.bot.play();
            const chest = await tc.pollForCondition(() => snapshotFacts(tc).checked.has(CHEST_LOCATION) || errorStatuses(rec.bot).length > 0,
                '[record] the Playback Bot opened the Starting House chest', 90000, 250);
            tc.assertEqual('[record] the chest is checked, no error status', 'true/[]',
                `${!!chest && snapshotFacts(tc).checked.has(CHEST_LOCATION)}/${JSON.stringify(errorStatuses(rec.bot))}`);
            // ⛓ `stop` PAUSES the page's walk (its goal held: still "walking"); `reset` ends it
            rec.bot.stop?.();
            rec.rt.playback.reset?.();
            await tc.pollForCondition(() => !['walking', 'waiting'].includes(rec.rt.playback.state) && rec.rt.run?.level === 86,
                '[record] the bot is idle in the house (level 86)', 20000, 100);
            if (!await ckptCross(tc, rec.rt, rec.bot, { exitName: CKPT_HOUSE_EXIT, toLevel: 0, region: TOOLS_START, label: '[record] out of the house' })) return;
            const arrival = await ckptCross(tc, rec.rt, rec.bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS,
                label: '[record] down the owl\'s nest stairs' });
            if (!arrival) return;
            const glue = getSeedlingRegionGlue();
            await tc.stateManager.pingWorker('checkpoint-record', 5000);
            const ap = apStateAtArrival({ snapshot: tc.stateManager.getSnapshot?.(), glue });
            const cp = rec.rt.exportCheckpoint();
            const stagingDigest = rec.rt.arrivalStagingDigest();
            tc.assertEqual('[record] the checkpoint is the arrival boot\'s (its ctor = the boot\'s spot)',
                `${arrival.level}:${arrival.x},${arrival.y}`, cp ? `${cp.ctor.level}:${cp.ctor.x},${cp.ctor.y}` : 'none');
            tc.assertEqual('[record] the AP state at the arrival: the chest checked, in the owl\'s nest', `["${CHEST_LOCATION}"]/${TOOLS_OWLS}`,
                `${JSON.stringify(ap.checked)}/${ap.regionId}`);
            const first = await ckptFirstAfter(tc, rec, 'record');
            if (!cp || !first) return;
            const record = makeCheckpointRecord({ ap, cp, mountKey: rec.panel._apLoadKey, stagingDigest,
                firstRequestDigest: first.requestDigest, firstTarget: first.target });
            tc.log(`[record] RECORD ${JSON.stringify({ ...record, cp: { ctor: cp.ctor, rngState: cp.rngState, time: cp.time, set: cp.set,
                flags: Object.entries(cp.flags).filter(([, v]) => v).map(([k]) => k) } })}`);

            // ── A FRESH GAME: another preset, then seedling_atlas again ──
            if (!await generatedPresetOn(tc, 'js')) return;
            const res = await ckptAtlasUp(tc, 'resume');
            if (!res) return;
            tc.assertEqual('[resume] a NEW page, at the start, nothing checked', 'true/0/false',
                `${res.rt !== rec.rt}/${res.rt.run?.level}/${snapshotFacts(tc).checked.has(CHEST_LOCATION)}`);

            // ── RESUME ──
            const warningsBefore = glue.stats.warnings;
            const r = await resumeSeedlingCheckpoint(res.panel, record);
            tc.log(`[resume] RESULT ${JSON.stringify(r)}`);
            tc.assertEqual('[resume] the resume took every step', JSON.stringify(['refuse', 'ap', 'items', 'arrival', 'events', 'report']),
                JSON.stringify(r.steps ?? r.reason));
            if (!r.ok) return;
            await tc.stateManager.pingWorker('checkpoint-resumed', 5000);
            const settled = await tc.pollForCondition(() => readCurrentRegion() === TOOLS_OWLS && glue.binding.region === TOOLS_OWLS
                && res.rt.run?.level === cp.ctor.level && !glue.binding.pendingArrival,
            '[resume] the AP region and the game settled in the owl\'s nest', 10000, 100);
            tc.assertEqual('[resume] AP region = the game\'s room: gameState, the binding, the page\'s level',
                `${TOOLS_OWLS}/${TOOLS_OWLS}/${cp.ctor.level}`, `${readCurrentRegion()}/${glue.binding.region}/${res.rt.run?.level}`);
            tc.reportCondition('[resume] settled', !!settled);
            tc.assertEqual('[resume] the page booted AT the checkpoint\'s ctor (its run\'s worldCtor)', `${cp.ctor.x},${cp.ctor.y}`,
                `${res.rt.run?.worldCtor?.x},${res.rt.run?.worldCtor?.y}`);
            const armed = glue.binding._arrivalSpawn();
            tc.assertEqual('[resume] the binding\'s arrival is the CHECKPOINT\'s ctor (not the start hop\'s, not a door\'s)',
                `checkpoint:${cp.ctor.level}:${cp.ctor.x},${cp.ctor.y}/startHop false`,
                `${armed?.source}:${armed?.level}:${armed?.x},${armed?.y}/startHop ${glue.binding.arrivedByStartHop}`);
            tc.assertEqual('[resume] the checked set equals the recorded one', JSON.stringify(record.ap.checked),
                JSON.stringify([...snapshotFacts(tc).checked].sort()));
            tc.assertEqual('[resume] the arrival staging digest equals the recorded one (the resume\'s and the page\'s)',
                `${record.stagingDigest}/${record.stagingDigest}`, `${r.digest}/${res.rt.arrivalStagingDigest()}`);
            tc.assertEqual('[resume] the host\'s item flags equal the checkpoint\'s', JSON.stringify(cp.flags),
                JSON.stringify(Object.fromEntries(Object.keys(cp.flags).map((k) => [k, res.rt.flags[k]]))));
            tc.assertEqual('[resume] no warning from the resume', warningsBefore, glue.stats.warnings);
            const again = await ckptFirstAfter(tc, res, 'resume');
            tc.assertEqual('[resume] the FIRST PLAYBACK BOT TARGET equals the recorded one (§2 (i))',
                JSON.stringify(record.firstTarget), JSON.stringify(again?.target ?? null));
            tc.assertEqual('[resume] the FIRST SOLVE REQUEST\'s identity equals the recorded one', record.firstRequestDigest,
                again?.requestDigest ?? null);
            assertNoDeathNoHalt(tc, 'js', res.rt);
        });
    } finally {
        try { await settingsManager.updateSetting(SOLVER_WALK_KEY, previousSolver, { persist: false }); } catch { /* best effort */ }
    }
}

registerTest({
    id: 'seedling-js-runtime-checkpoint-resume',
    name: 'Seedling JS runtime: a checkpoint recorded at a walked arrival resumes exactly (AP region, checks, staging, first request, first bot target)',
    description: 'On seedling_atlas (JS, solver on): the Playback Bot opens the Starting House chest, the bot walks out of the house '
        + 'and down the owl\'s nest stairs, and at that arrival (after the glue\'s arrival boot) the record is taken: the AP '
        + 'state, exportCheckpoint(), the arrival staging digest, then the first bot target and first solve request after it. '
        + 'A fresh game (another preset, then the atlas again), then resumeSeedlingCheckpoint: the AP region is the game\'s '
        + 'room, the checked set, the staging digest, the first solve request\'s identity and the first bot target equal the recorded ones.',
    testFunction: seedlingJsRuntimeCheckpointResume,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/** What a refused resume must leave as it was. */
function ckptFacts(tc, rt) {
    const glue = getSeedlingRegionGlue();
    return {
        region: readCurrentRegion(),
        binding: glue?.binding?.region ?? null,
        level: rt.run?.level ?? null,
        boots: rt.events.filter((e) => e.type === 'boot').length,
        digest: rt.arrivalStagingDigest(),
        checked: JSON.stringify([...snapshotFacts(tc).checked].sort()),
        resumes: glue?.stats?.checkpointResumes ?? null,
    };
}

export async function seedlingJsRuntimeCheckpointResumeRefusals(tc) {
    return withRuntimeRestored(tc, async () => {
        const up = await ckptAtlasUp(tc, 'refusals');
        if (!up) return;
        const { rt, panel, bot } = up;
        try {
            if (!await ckptCross(tc, rt, bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS, label: '[refusals] down the stairs' })) return;
            const glue = getSeedlingRegionGlue();
            await tc.stateManager.pingWorker('checkpoint-record', 5000);
            const record = makeCheckpointRecord({ ap: apStateAtArrival({ snapshot: tc.stateManager.getSnapshot?.(), glue }),
                cp: rt.exportCheckpoint(), mountKey: panel._apLoadKey, stagingDigest: rt.arrivalStagingDigest() });
            const moves = toolsMoveRecorder();
            let restores = 0;
            const origRestore = rt.restoreCheckpoint;
            rt.restoreCheckpoint = (...a) => { restores += 1; return origRestore(...a); };
            try {
                // ── ANOTHER MOUNT ──
                const before = ckptFacts(tc, rt);
                const other = await resumeSeedlingCheckpoint(panel, { ...record, mountKey: `${record.mountKey}-another` });
                tc.log(`[refusals] another mount: ${JSON.stringify(other)}`);
                tc.assertEqual('[refusals] ANOTHER MOUNT is refused by name, before anything is written', 'false/refuse/true',
                    `${other.ok}/${other.step}/${String(other.reason).includes('another mount')}`);
                tc.assertEqual('[refusals] … and nothing changed (region, binding, level, boots, digest, checks, resumes)',
                    JSON.stringify(before), JSON.stringify(ckptFacts(tc, rt)));
                tc.assertEqual('[refusals] … no AP move, no restore', '0/0',
                    `${moves.moves.filter((m) => m.source === CHECKPOINT_RESUME_SOURCE).length}/${restores}`);

                // ── A WALK IN FLIGHT ──
                const r = bot.walkToTile(CKPT_TARGET.region, CKPT_TARGET.x, CKPT_TARGET.y);
                tc.assertEqual('[refusals] the bot took a walk', true, !!r?.ok);
                const walking = await tc.pollForCondition(() => glue.isBotWalking() === true, '[refusals] a walk is in flight', 15000, 50);
                tc.reportCondition('[refusals] a walk is in flight', !!walking);
                const checkedBefore = ckptFacts(tc, rt).checked;
                const busy = await resumeSeedlingCheckpoint(panel, record);
                tc.log(`[refusals] walk in flight: ${JSON.stringify(busy)}`);
                tc.assertEqual('[refusals] A WALK IN FLIGHT is refused by name, before anything is written', 'false/refuse/true',
                    `${busy.ok}/${busy.step}/${String(busy.reason).includes('walk is in flight')}`);
                tc.assertEqual('[refusals] … and nothing changed (no AP move, no restore, no check, no resume landed)',
                    `0/0/${checkedBefore}/${before.resumes}`,
                    `${moves.moves.filter((m) => m.source === CHECKPOINT_RESUME_SOURCE).length}/${restores}/${ckptFacts(tc, rt).checked}/${glue.stats.checkpointResumes}`);
            } finally {
                rt.restoreCheckpoint = origRestore;
                moves.stop();
                bot.stop?.();
                try { rt.playback.reset?.(); } catch { /* best effort */ }
            }
            assertNoDeathNoHalt(tc, 'js', rt);
        } finally { bot.stop?.(); }
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoint-resume-refusals',
    name: 'Seedling JS runtime: a checkpoint resume refuses another mount and a walk in flight by name, changing nothing',
    description: 'On seedling_atlas (JS): a record taken at the owl\'s nest arrival (a bot walk, after the glue\'s arrival boot). '
        + 'resumeSeedlingCheckpoint with another mount key is refused by name and changes nothing (the AP region, the binding, the '
        + 'level, the boots, the staging digest, the checks); with a Playback Bot walk in flight it is refused by name and '
        + 'publishes no AP move, restores nothing and checks nothing.',
    testFunction: seedlingJsRuntimeCheckpointResumeRefusals,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan): THE RECORDER AND THE CHECKPOINTS SECTION ─────
//
// ⚖ the maintainer 2026-12-04 ("New Flash Panel section", "Checkbox, default: play on", "On by default"; the S1–S4 launch). The
// recorder is the PANEL's (bound at each JS AP load); these rows drive the panel's own API — the one the section's
// buttons call (`resumeCheckpoint`, `exportCheckpoints`, `importCheckpoints`, `clearCheckpoints`). Every row SETS its
// state: the Record setting ON and the solver mode ON (session overrides, restored), and no stored runs
// (`isolatesJsSaves` empties the checkpoint DATABASE for the row and puts the person's back after it).
// ⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08): the runs live in IndexedDB (`seedlingCheckpointIdb.js`), one row
// per run; ⚖ Q1 "Keep both": a new walk or a resumed walk is a NEW run, nothing is erased until Clear.

const CKPT_RECORD_KEY = 'moduleSettings.flashPanel.seedlingCheckpointsRecord';
/** S3's old localStorage prefix: nothing may write it any more. */
const CKPT_LEGACY_PREFIX = 'seedlingCheckpoints_';

/** Session overrides for the checkpoint rows (Record ON, solver mode ON), restored however the row ends. */
async function withCheckpointSettings(tc, body) {
    const prev = {};
    for (const [k, d] of [[CKPT_RECORD_KEY, true], [SOLVER_WALK_KEY, true]]) {
        try { prev[k] = await settingsManager.getSetting(k, d); } catch { prev[k] = d; }
        await settingsManager.updateSetting(k, true, { persist: false });
    }
    try {
        return await withRuntimeRestored(tc, body);
    } finally {
        for (const [k, v] of Object.entries(prev)) {
            try { await settingsManager.updateSetting(k, v, { persist: false }); } catch { /* best effort */ }
        }
    }
}

/** The checkpoint database's rows `[{key: [mountHash, runId], value}]`, read off IndexedDB itself. */
const ckptRows = async () => createCheckpointIdbBackend().allRows();
/** The rows' stored values as JSON text, in key order (what "stored as it was" compares). */
const ckptStoredText = async () => JSON.stringify((await ckptRows()).map((r) => r.value));
/** Any S3 localStorage key (there must be none: the sets live in IndexedDB only). */
const ckptLegacyKeys = () => {
    const out = [];
    for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k?.startsWith(CKPT_LEGACY_PREFIX)) out.push(k);
    }
    return out;
};

/** The recorder of a fresh atlas panel (the panel binds it at its AP load). */
async function ckptRecorderOf(tc, panel, label) {
    const rec = await tc.pollForValue(() => panel.checkpointRecorder, `[${label}] the panel bound its checkpoint recorder`, 15000, 100);
    tc.reportCondition(`[${label}] the panel bound its checkpoint recorder (JS, after the AP load)`, !!rec);
    if (rec) await rec.whenLoaded; // the stored runs read (the read-on-load)
    return rec;
}

/**
 * Sample (region → the page's level) while the walk runs: a record's checkpoint must be its ARRIVAL's — the boot at
 * the level its region is on (⛓ mutant (a): a tap on regionMove takes the previous room's checkpoint).
 */
function ckptLevelSampler(rt) {
    const levels = {};
    const timer = setInterval(() => {
        const g = getSeedlingRegionGlue();
        const region = readCurrentRegion();
        if (g?.binding?.region === region && !g.binding.pendingArrival && Number.isInteger(rt.run?.level)) levels[region] = rt.run.level;
    }, 50);
    return { levels, stop: () => clearInterval(timer) };
}

export async function seedlingJsRuntimeCheckpointsRecordResume(tc) {
    return withCheckpointSettings(tc, async () => {
        // ── RECORD: ONE Playback Bot walk with ≥ 2 arrivals — the manual target in the dungeon from the start: down the
        // owl's nest stairs (#1), then the descent into the dungeon (#2) (the loop-bot atlas row's route, S2's target) ──
        const rec0 = await ckptAtlasUp(tc, 'record');
        if (!rec0) return;
        const recorder = await ckptRecorderOf(tc, rec0.panel, 'record');
        if (!recorder) return;
        tc.assertEqual('[record] a fresh room: no stored run, nothing recorded', '0/0', `${(await ckptRows()).length}/${recorder.runs.length}`);
        const sampler = ckptLevelSampler(rec0.rt);
        let two = null;
        try {
            const w0 = rec0.bot.walkToTile(CKPT_TARGET.region, CKPT_TARGET.x, CKPT_TARGET.y);
            tc.assertEqual('[record] the bot took the walk', true, !!w0?.ok);
            two = await tc.pollForValue(() => {
                const e = recorder.entries;
                return e.length >= 2 && e[0].record.firstRequestDigest && e[0].record.firstTarget ? e.map((x) => x) : null;
            }, '[record] the walk recorded ≥ 2 arrivals (#1 with its first request and first target)', 120000, 250);
        } finally {
            rec0.bot.stop?.();
            try { rec0.rt.playback.reset?.(); } catch { /* best effort */ }
            sampler.stop();
        }
        tc.log(`[record] SET ${JSON.stringify(recorder.entries.map((e) => ({ ...e.info, region: e.record.ap.regionId,
            ctor: e.record.cp.ctor, checked: e.record.ap.checked, staging: e.record.stagingDigest, request: e.record.firstRequestDigest,
            target: e.record.firstTarget })))}; levels ${JSON.stringify(sampler.levels)}; skips ${JSON.stringify(recorder.skips)}`);
        tc.reportCondition('[record] ≥ 2 arrivals recorded in one walk', !!two);
        if (!two) return;
        tc.assertEqual('[record] #1 is the owl\'s nest, #2 the dungeon', `${TOOLS_OWLS}/${TOOLS_DUNGEON}`,
            `${two[0].record.ap.regionId}/${two[1].record.ap.regionId}`);
        tc.assertEqual('[record] each checkpoint is its ARRIVAL\'s: the ctor\'s level is the level its region is on (not the room before)',
            JSON.stringify(two.map((e) => sampler.levels[e.record.ap.regionId] ?? null)), JSON.stringify(two.map((e) => e.record.cp.ctor.level)));
        await tc.pollForCondition(async () => ((await ckptRows())[0]?.value?.entries?.length ?? 0) >= 2,
            '[record] the run reached IndexedDB with its 2nd arrival', 10000, 100);
        const rowsAfterRecord = await ckptRows();
        tc.assertEqual('[record] the walk is ONE run, stored as one IndexedDB row; no localStorage key', '1/1/[]',
            `${recorder.runs.length}/${rowsAfterRecord.length}/${JSON.stringify(ckptLegacyKeys())}`);
        const recordedSet = JSON.stringify(recorder.entries);
        const first = two[0];

        // ── A FRESH GAME (another preset, then the atlas again) — the in-app stand-in for a page RELOAD: a new
        // recorder, nothing in memory, the runs READ FROM INDEXEDDB on the AP load; listed, nothing applied ──
        const checkedBefore = JSON.stringify([...snapshotFacts(tc).checked].sort());
        if (!await generatedPresetOn(tc, 'js')) return;
        const res = await ckptAtlasUp(tc, 'resume');
        if (!res) return;
        const recorder2 = await ckptRecorderOf(tc, res.panel, 'resume');
        if (!recorder2) return;
        const storedRunR = JSON.stringify((await ckptRows())[0] ?? null); // R as stored, its recorder gone (no more fills)
        tc.assertEqual('[resume] a NEW recorder (nothing carried in memory) read the stored run from IndexedDB', 'true/true/1',
            `${recorder2 !== recorder}/${recorder2.loaded}/${recorder2.runs.length}`);
        tc.assertEqual('[resume] the new game lists the stored run, as recorded; nothing was applied (the start region)',
            `${recordedSet}/${TOOLS_START}`, `${JSON.stringify(recorder2.entries)}/${readCurrentRegion()}`);
        tc.log(`[resume] checked before the fresh game ${checkedBefore}; now ${JSON.stringify([...snapshotFacts(tc).checked].sort())}`);
        res.panel.setSectionOpen('checkpoints', true);
        tc.assertEqual('[resume] the section lists the run (its header row, a row per checkpoint)',
            `1/${recorder2.entries.length}/${recorder2.entries.length}`,
            `${res.panel._ckptSection.element.dataset.runs}/${res.panel._ckptSection.element.dataset.count}/${res.panel._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-resume').length}`);

        // ── LOOP MODE: Resume does nothing (no check, no move) and says why; with it off again, A below resumes ──
        const loops = getGameStateSingleton();
        const wasLoop = loops.isLoopModeActive === true;
        const resumeButtons = () => [...res.panel._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-resume')];
        const standing = () => `${readCurrentRegion()}/${res.rt.run?.level}/${JSON.stringify([...snapshotFacts(tc).checked].sort())}`;
        try {
            loops.setLoopModeActive(true);
            const grey = await tc.pollForCondition(() => resumeButtons().length > 0 && resumeButtons().every((b) => b.disabled), '[loop mode] the Resume buttons grey', 5000, 50);
            tc.reportCondition('[loop mode] every Resume is grey', !!grey);
            const before = standing();
            const refused = await res.panel.resumeCheckpoint(1, { play: true });
            await new Promise((r) => { setTimeout(r, 1500); });
            tc.assertEqual('[loop mode] Resume is refused at once: the same room, the same checks', `In Loop mode the player only moves with the queue./panel/${before}`,
                `${refused.reason}/${refused.step}/${standing()}`);
        } finally {
            loops.setLoopModeActive(wasLoop);
        }
        tc.reportCondition('[loop mode] off again: Resume can be pressed', !!await tc.pollForCondition(() => resumeButtons().every((b) => !b.disabled), '[loop mode off] the buttons', 5000, 50));

        // ── RESUME #1 (A): a walk in flight when Resume is pressed — the panel stops AND resets it first (⛓ mutant (c)) ──
        const w = res.bot.walkToTile(TOOLS_START, 3, 3);
        tc.assertEqual('[resume A] the bot took a walk', true, !!w?.ok);
        const walking = await tc.pollForCondition(() => getSeedlingRegionGlue()?.isBotWalking() === true, '[resume A] a walk is in flight', 15000, 50);
        tc.reportCondition('[resume A] a walk is in flight when Resume is pressed', !!walking);
        const a = await res.panel.resumeCheckpoint(1, { play: false });
        tc.log(`[resume A] RESULT ${JSON.stringify(a)}`);
        tc.assertEqual('[resume A] Resume #1 took every step (the walk in flight was stopped and reset first)',
            JSON.stringify(['refuse', 'ap', 'items', 'arrival', 'events', 'report']), JSON.stringify(a.steps ?? a.reason));
        if (!a.ok) return;
        tc.assertEqual('[resume A] the game is at #1: the owl\'s nest, its ctor', `${TOOLS_OWLS}/${first.record.cp.ctor.level}`,
            `${readCurrentRegion()}/${res.rt.run?.level}`);
        // ⚖ the maintainer 2026-12-30 (8c9dad59): the path comes with the checkpoint, from the start of the game to where the player is
        const path = getGameStateSingleton().getPath().filter((e) => e.type === 'regionMove');
        const exits = tc.stateManager.getStaticData().regions;
        const gap = path.find((e, i) => e.sourceRegion !== (i ? path[i - 1].destinationRegion : 'Menu')
            || !exits.get(e.sourceRegion)?.exits.some((x) => x.name === e.exitUsed && x.connected_region === e.destinationRegion));
        tc.log(`[resume A] PATH ${JSON.stringify(path.map((e) => [e.sourceRegion, e.exitUsed, e.destinationRegion]))}`);
        tc.assertEqual('[resume A] every step of the path is an exit of the region before it, and it ends where the player is',
            `none/${TOOLS_OWLS}`, `${gap ? JSON.stringify(gap) : 'none'}/${path.at(-1)?.destinationRegion}`);
        // the recorded walk again, from #1: its first request and first target fill the readout
        const again = res.bot.walkToTile(CKPT_TARGET.region, CKPT_TARGET.x, CKPT_TARGET.y);
        tc.assertEqual('[resume A] the bot took the recorded walk again', true, !!again?.ok);
        const readout = await tc.pollForValue(() => {
            const ro = recorder2.readout;
            return ro && ro.k === 1 && ro.request.matches !== null && ro.target.matches !== null ? ro : null;
        }, '[resume A] the match readout has all three fields', 60000, 100);
        tc.log(`[resume A] READOUT ${JSON.stringify(readout)}`);
        tc.assertEqual('[resume A] the readout: staging, first request and first target all MATCH the recording', 'true/true/true',
            `${readout?.staging.matches}/${readout?.request.matches}/${readout?.target.matches}`);
        tc.assertEqual('[resume A] … and names what it compared', `${JSON.stringify(first.record.firstTarget)}/${first.record.firstRequestDigest}`,
            `${JSON.stringify(readout?.target.seen ?? null)}/${readout?.request.seen ?? null}`);
        tc.assertEqual('[resume A] the section shows it', true,
            res.panel._ckptSection.el.readout.textContent.includes('staging ✓ · first request ✓ · first target ✓'));
        // the walk goes on past #1 and records from #2 again (replacing the old #2)
        const past = await tc.pollForCondition(() => recorder2.entries.length === 2 && recorder2.entries[1].info.at !== two[1].info.at,
            '[resume A] the walk went past #1 and recorded a new #2', 60000, 250);
        tc.reportCondition('[resume A] the walk went past #1: its arrival is #2 of a NEW run', !!past);
        // ⚖ Q1 "Keep both": the resumed walk is a NEW run (R's #1 copied, then its own #2); R is untouched, stored as it was
        await tc.pollForCondition(async () => (await ckptRows()).length === 2, '[resume A] the new run reached IndexedDB', 10000, 100);
        const rowsA = await ckptRows();
        tc.assertEqual('[resume A] two runs now: the new one starts with R\'s #1, then its own #2; R is the older run, unchanged',
            `2/${JSON.stringify(two[0])}/${recordedSet}`,
            `${recorder2.runs.length}/${JSON.stringify(recorder2.runs[0].entries[0])}/${JSON.stringify(recorder2.runs[1].entries)}`);
        tc.assertEqual('[resume A] … and R\'s IndexedDB row is byte-identical', storedRunR,
            JSON.stringify(rowsA.find((r) => JSON.stringify(r.key) === JSON.stringify(JSON.parse(storedRunR).key)) ?? null));
        res.bot.stop?.();
        try { res.rt.playback.reset?.(); } catch { /* best effort */ }

        // ── RESUME #1 (B), "then press Play" ticked: Play is pressed only after ok:true, and the walk goes on past #1 ──
        const origPlay = res.bot.play;
        const plays = [];
        res.bot.play = function play(...args) { plays.push(Date.now()); return origPlay.apply(this, args); };
        let b;
        let resumedAt = null;
        try {
            b = await res.panel.resumeCheckpoint(1, { play: true });
            resumedAt = b.ok ? res.rt.events.filter((e) => e.type === 'boot').at(-1)?.t ?? null : null;
            tc.assertEqual('[resume B] Resume #1 with Play took every step, and Play was pressed once', `${JSON.stringify(a.steps)}/1`,
                `${JSON.stringify(b.steps ?? b.reason)}/${plays.length}`);
            const on = await tc.pollForCondition(() => readCurrentRegion() !== TOOLS_OWLS && recorder2.entries.length === 2
                && recorder2.entries[1].record.ap.regionId === readCurrentRegion(),
            '[resume B] Play continued: the bot left #1\'s region and the arrival was recorded as the new #2', 90000, 250);
            tc.log(`[resume B] AFTER ${JSON.stringify({ region: readCurrentRegion(), resumedAt, readout: recorder2.readout, set: recorder2.entries.map((e) => e.info) })}`);
            tc.reportCondition('[resume B] Play continued past #1\'s arrival (recorded as #2)', !!on);
        } finally {
            res.bot.play = origPlay;
            res.bot.stop?.();
            try { res.rt.playback.reset?.(); } catch { /* best effort */ }
        }
        assertNoDeathNoHalt(tc, 'js', res.rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoints-record-resume',
    name: 'Seedling checkpoints: the recorder records ≥ 2 arrivals of a walk, Resume #1 matches the recording and Play goes on',
    description: 'On seedling_atlas (JS, solver on, Record on): one Playback Bot walk (start → owl\'s nest → dungeon) and the panel\'s '
        + 'recorder stores each arrival after the glue\'s arrival boot (the ctor = the region\'s level), with its first solve '
        + 'request and first bot target. A fresh game shows the stored set and applies nothing. In Loop mode Resume does nothing and says why. Resume #1 with a walk in flight '
        + 'stops and resets it first; the same walk again: the readout (staging, first request, first target) matches and a new '
        + '#2 replaces the old. Resume #1 with "then press Play": Play is pressed once after ok and the walk goes on past #1.',
    testFunction: seedlingJsRuntimeCheckpointsRecordResume,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingJsRuntimeCheckpointsExportImport(tc) {
    return withCheckpointSettings(tc, async () => {
        const up = await ckptAtlasUp(tc, 'io');
        if (!up) return;
        const { rt, panel, bot } = up;
        const recorder = await ckptRecorderOf(tc, panel, 'io');
        if (!recorder) return;
        try {
            if (!await ckptCross(tc, rt, bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS, label: '[io] down the stairs' })) return;
        } finally { bot.stop?.(); }
        const one = await tc.pollForCondition(() => recorder.entries.length === 1, '[io] the arrival was recorded', 10000, 100);
        tc.reportCondition('[io] one checkpoint recorded', !!one);
        if (!one) return;
        const before = JSON.stringify(recorder.entries);
        await tc.pollForCondition(async () => (await ckptRows()).length === 1, '[io] the run reached IndexedDB', 10000, 100);
        const storedBefore = await ckptStoredText();

        // ── Export → Clear → Import ──
        const text = panel.exportCheckpoints();
        tc.assertEqual('[io] the export is the set container, one record, the mount key stored once (hashed)', 'seedling-checkpoint-set/1/false',
            `${JSON.parse(text).kind}/${JSON.parse(text).entries.length}/${text.includes(panel._apLoadKey.slice(0, 200))}`);
        const cleared = await panel.clearCheckpoints();
        tc.assertEqual('[io] Clear removed every run of the room (IndexedDB empty) and the table', 'true/0/0',
            `${cleared.removed}/${(await ckptRows()).length}/${recorder.runs.length}`);
        const imp = panel.importCheckpoints(text);
        tc.assertEqual('[io] Import read it, as a new run', 'true/1/1', `${imp.ok}/${imp.count}/${recorder.runs.length}`);
        tc.assertEqual('[io] the run after the import is DEEP-EQUAL to the set before', before, JSON.stringify(recorder.entries));
        await tc.pollForCondition(async () => (await ckptRows()).length === 1, '[io] the imported run reached IndexedDB', 10000, 100);
        tc.assertEqual('[io] … and stored as it was (the same container in IndexedDB)', storedBefore, await ckptStoredText());

        // ── negatives: refused by name, the store unchanged ──
        const set = JSON.parse(text);
        const otherMount = JSON.parse(text);
        otherMount.entries[0].record.mountKey = `${panel._apLoadKey}-another`;
        const badVersion = JSON.parse(text);
        badVersion.entries[0].record.version = 99;
        const otherSet = { ...set, mount: '0000000000000000' };
        for (const [label, data, want] of [
            ['a record from another mount', otherMount, 'checkpoint #1 is for another mount'],
            ['a set from another mount', otherSet, 'the set is for another mount'],
            ['a record with a bad version', badVersion, 'checkpoint #1: the record is version 99, this host reads 1'],
        ]) {
            const r = panel.importCheckpoints(JSON.stringify(data));
            tc.assertEqual(`[io] Import of ${label} is refused by name`, `false/true`, `${r.ok}/${String(r.reason).includes(want)}`);
            tc.assertEqual(`[io] … and the store is unchanged`, `${before}/${storedBefore}`,
                `${JSON.stringify(recorder.entries)}/${await ckptStoredText()}`);
        }
        tc.assertEqual('[io] the section names the last refusal', true,
            panel._ckptSection.el.message.textContent.startsWith('Import refused: checkpoint #1: the record is version 99'));
        assertNoDeathNoHalt(tc, 'js', rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoints-export-import',
    name: 'Seedling checkpoints: Export → Clear → Import round-trips the set; another mount or a bad version is refused by name',
    description: 'On seedling_atlas (JS, Record on): a recorded arrival (the owl\'s nest stairs), then the panel\'s Export, Clear '
        + '(the key and the set gone) and Import: the set is deep-equal to the one before. Importing a record from another mount, '
        + 'a set from another mount, or a record with a bad version is refused by name and the store is unchanged.',
    testFunction: seedlingJsRuntimeCheckpointsExportImport,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓⛓ seedling-checkpoints-limits (⚖ the maintainer 2026-12-10): the newest N runs per room; each run collapsed ─────────
const CKPT_RUNS_KEPT_KEY = 'moduleSettings.flashPanel.seedlingCheckpointsRunsKept';
const CKPT_ROOMS_KEPT_KEY = 'moduleSettings.flashPanel.seedlingCheckpointsRoomsKept';

export async function seedlingJsRuntimeCheckpointsLimits(tc) {
    return withCheckpointSettings(tc, async () => {
        // the row's own limits (3 runs, 3 rooms), set before the AP load so the recorder reads them; restored after
        const prev = {};
        for (const k of [CKPT_RUNS_KEPT_KEY, CKPT_ROOMS_KEPT_KEY]) {
            try { prev[k] = await settingsManager.getSetting(k, 3); } catch { prev[k] = 3; }
            await settingsManager.updateSetting(k, 3, { persist: false });
        }
        try {
            const up = await ckptAtlasUp(tc, 'lim');
            if (!up) return;
            const { rt, panel, bot } = up;
            const recorder = await ckptRecorderOf(tc, panel, 'lim');
            if (!recorder) return;
            try {
                if (!await ckptCross(tc, rt, bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS, label: '[lim] down the stairs' })) return;
            } finally { bot.stop?.(); }
            const one = await tc.pollForCondition(async () => recorder.entries.length === 1 && (await ckptRows()).length === 1,
                '[lim] one arrival recorded and stored (run #1, the live run)', 10000, 100);
            tc.reportCondition('[lim] run #1 recorded', !!one);
            if (!one) return;
            const live = recorder.state().current;
            const text = panel.exportCheckpoints();

            // ── runs #2…#4: an import is a run like any other; the 4th run trims the oldest NOT-live run ──
            const imported = [];
            for (let i = 0; i < 3; i += 1) {
                const imp = panel.importCheckpoints(text);
                imported.push(imp.run);
                await recorder.trimmed; // eslint-disable-line no-await-in-loop
            }
            tc.log(`[lim] live ${live}; imported ${JSON.stringify(imported)}; runs ${JSON.stringify(recorder.runs.map((r) => r.id))}; note ${recorder.lastNote}`);
            const stored = await tc.pollForValue(async () => {
                const rows = await ckptRows();
                return rows.length === 3 ? rows.map((r) => r.key[1]).sort((a, b) => a - b) : null;
            }, '[lim] IndexedDB holds 3 runs', 10000, 100);
            tc.assertEqual('[lim] 4 runs with limit 3: 3 stay, in memory and in IndexedDB', '3/3', `${recorder.runs.length}/${stored?.length}`);
            tc.assertEqual('[lim] the oldest import went; the live run (the oldest id) stayed', JSON.stringify([live, imported[1], imported[2]].sort((a, b) => a - b)),
                JSON.stringify(stored));
            const note = await tc.pollForValue(() => {
                const t = panel._ckptSection.el.message.textContent;
                return t === '1 older run deleted (limit 3)' ? t : null;
            }, '[lim] the note in the Checkpoints message line', 5000, 50);
            tc.assertEqual('[lim] the note names the count and the limit', '1 older run deleted (limit 3)', note);

            // ── the section: every run collapsed; a header click shows its rows and their Resume ──
            panel.setSectionOpen('checkpoints', true);
            const tbody = panel._ckptSection.el.tbody;
            const heads = [...tbody.querySelectorAll('.flash-panel-ckpt-run')];
            const rows = [...tbody.querySelectorAll('.flash-panel-ckpt-row')];
            tc.assertEqual('[lim] 3 run headers, all collapsed (▸), the live run too; every row hidden', '3/false,false,false/true/true',
                `${heads.length}/${heads.map((h) => h.dataset.open).join(',')}/${heads.every((h) => h.textContent.startsWith('▸ Run started'))}`
                + `/${rows.every((r) => r.style.display === 'none')}`);
            heads.find((h) => Number(h.dataset.run) === live)?.click();
            const shown = [...tbody.querySelectorAll('.flash-panel-ckpt-row')].filter((r) => r.style.display !== 'none');
            tc.assertEqual('[lim] a header click shows that run\'s row with its Resume', `1/${live}/true`,
                `${shown.length}/${shown[0]?.dataset.run}/${!!shown[0]?.querySelector('.flash-panel-ckpt-resume')}`);
            assertNoDeathNoHalt(tc, 'js', rt);
        } finally {
            for (const [k, v] of Object.entries(prev)) {
                try { await settingsManager.updateSetting(k, v, { persist: false }); } catch { /* best effort */ }
            }
        }
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoints-limits',
    name: 'Seedling checkpoints: 4 runs with "runs kept per room" 3 keep 3 (never the live run), with one note; each run collapsed',
    description: 'On seedling_atlas (JS, Record on; runs kept 3, rooms kept 3, restored after; the checkpoint database isolated): '
        + 'one recorded arrival is the live run, then three imports of its export make 4 runs. The oldest import is deleted, '
        + 'in memory and in IndexedDB; the live run stays though its id is the oldest; the message line reads "1 older run '
        + 'deleted (limit 3)". Every run header is collapsed (▸); clicking one shows its row and its Resume.',
    testFunction: seedlingJsRuntimeCheckpointsLimits,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13): which runs are open is STORED ─────────────
const CKPT_RUNS_OPEN_KEY = 'flashPanel_checkpointRunsOpen';

export async function seedlingJsRuntimeCheckpointsOpenState(tc) {
    let savedOpen = null;
    try { savedOpen = localStorage.getItem(CKPT_RUNS_OPEN_KEY); } catch { savedOpen = null; }
    try {
        return await withCheckpointSettings(tc, async () => {
            try { localStorage.removeItem(CKPT_RUNS_OPEN_KEY); } catch { /* storage unavailable: the row fails below */ }
            const up = await ckptAtlasUp(tc, 'open');
            if (!up) return;
            const { rt, panel, bot } = up;
            const recorder = await ckptRecorderOf(tc, panel, 'open');
            if (!recorder) return;
            try {
                if (!await ckptCross(tc, rt, bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS, label: '[open] down the stairs' })) return;
            } finally { bot.stop?.(); }
            const one = await tc.pollForCondition(async () => recorder.entries.length === 1 && (await ckptRows()).length === 1,
                '[open] one arrival recorded and stored', 10000, 100);
            tc.reportCondition('[open] run #1 recorded', !!one);
            if (!one) return;
            // a second run (an import of the first), so "the others stay collapsed" has an other
            panel.importCheckpoints(panel.exportCheckpoints());
            await recorder.trimmed;
            const live = recorder.state().current;
            const other = recorder.runs.map((r) => r.id).find((id) => id !== live);
            // (the panel may outlive earlier rows: its in-memory open runs are theirs, pruned now — the key may read [])
            const storedOpen = () => { try { return JSON.parse(localStorage.getItem(CKPT_RUNS_OPEN_KEY) ?? '[]'); } catch { return null; } };
            tc.assertEqual('[open] two runs, both collapsed; neither is stored as open', `2/false,false/[]`,
                `${recorder.runs.length}/`
                + [...panel._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-run')].map((h) => h.dataset.open).join(',')
                + `/${JSON.stringify((storedOpen() ?? ['junk']).filter((id) => recorder.runs.some((r) => r.id === id)))}`);

            panel.setSectionOpen('checkpoints', true);
            panel._ckptSection.el.tbody.querySelector(`.flash-panel-ckpt-run[data-run="${live}"]`)?.click();
            tc.assertEqual('[open] a header click stores the open run', JSON.stringify([live]), localStorage.getItem(CKPT_RUNS_OPEN_KEY));

            // ── REMOUNT: close the Flash panel and open it again; the new panel reads the key ──
            await panelManager.destroyPanelByComponentType('flashPanel');
            const gone = await tc.pollForCondition(() => getActivePanelInstance() !== panel, '[open] the old Flash panel is gone', 10000, 100);
            tc.reportCondition('[open] the Flash panel closed', !!gone);
            await panelManager.createPanelForComponent('flashPanel', 'Flash Panel', 2);
            const panel2 = await tc.pollForValue(() => {
                const p2 = getActivePanelInstance();
                return p2 && p2 !== panel ? p2 : null;
            }, '[open] a NEW Flash panel is mounted', 20000, 100);
            tc.reportCondition('[open] a new Flash panel instance is mounted', !!panel2);
            if (!panel2) return;
            const rec2 = await ckptRecorderOf(tc, panel2, 'open/remount');
            if (!rec2) return;
            const headIds = () => [...panel2._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-run')].map((h) => Number(h.dataset.run));
            // ⛓ The remounted panel's game boots again, and its first arrival may open a NEW run before the poll (measured
            // in CI: 3 runs, the newest the boot's). So the row judges ITS two runs by id; any other run must be collapsed.
            const heads = await tc.pollForValue(() => {
                const hs = [...panel2._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-run')];
                return [live, other].every((id) => headIds().includes(id)) ? hs : null;
            }, '[open] the remounted panel lists both runs', 20000, 100);
            if (!heads) {
                tc.log(`[open] remount: headers ${JSON.stringify(headIds())}; recorder runs ${JSON.stringify(rec2.runs.map((r) => r.id))} `
                    + `loaded ${rec2.state().loaded}; section ${panel2._ckptSection.el.status.textContent}; `
                    + `checkpoints section display "${panel2.sections.checkpoints.style.display}"; same recorder ${rec2 === recorder}`, 'error');
            }
            const mine = (heads ?? []).filter((h) => [live, other].includes(Number(h.dataset.run)));
            const others = (heads ?? []).filter((h) => ![live, other].includes(Number(h.dataset.run)));
            tc.assertEqual('[open] after the remount, that run is open (▾) and the other collapsed (▸)',
                [`${live}:true:▾`, `${other}:false:▸`].sort().join(','),
                mine.map((h) => `${h.dataset.run}:${h.dataset.open}:${h.textContent.slice(0, 1)}`).sort().join(','));
            tc.assertEqual('[open] … any run the remounted game opened itself is collapsed', true, others.every((h) => h.dataset.open === 'false'));
            const shown = [...panel2._ckptSection.el.tbody.querySelectorAll('.flash-panel-ckpt-row')].filter((r) => r.style.display !== 'none');
            tc.assertEqual('[open] … and only its rows are shown', `true/true`,
                `${shown.length > 0}/${shown.every((r) => Number(r.dataset.run) === live)}`);
            tc.assertEqual('[open] the key is unchanged by the remount (no pre-load prune)', JSON.stringify([live]), localStorage.getItem(CKPT_RUNS_OPEN_KEY));
            assertNoDeathNoHalt(tc, 'js', panel2.adapter?.runtime ?? rt);
        });
    } finally {
        try {
            if (savedOpen === null) localStorage.removeItem(CKPT_RUNS_OPEN_KEY); else localStorage.setItem(CKPT_RUNS_OPEN_KEY, savedOpen);
        } catch { /* storage unavailable */ }
    }
}

registerTest({
    id: 'seedling-js-runtime-checkpoints-open-state',
    name: 'Seedling checkpoints: the open runs are stored, and a remounted Flash panel shows the same run open',
    description: 'On seedling_atlas (JS, Record on; the open-runs key cleared, then restored after): one recorded arrival and '
        + 'an import make two runs, both collapsed, nothing stored. A header click stores that run as open. The Flash panel '
        + 'is closed and opened again: the new panel lists both runs with that one open (▾) and the other collapsed (▸) '
        + '(a run the remounted game opens itself is collapsed too), and the stored key is unchanged.',
    testFunction: seedlingJsRuntimeCheckpointsOpenState,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08: "add indexed db to the storage panel"): THE STORAGE PANEL ──
export async function seedlingJsRuntimeCheckpointsStoragePanelClear(tc) {
    return withCheckpointSettings(tc, async () => {
        const up = await ckptAtlasUp(tc, 'sp');
        if (!up) return;
        const { rt, panel, bot } = up;
        const recorder = await ckptRecorderOf(tc, panel, 'sp');
        if (!recorder) return;
        try {
            if (!await ckptCross(tc, rt, bot, { exitName: CKPT_OWLS_EXIT, toLevel: 2, region: TOOLS_OWLS, label: '[sp] down the stairs' })) return;
        } finally { bot.stop?.(); }
        const stored = await tc.pollForCondition(async () => (await ckptRows()).length === 1 && recorder.entries.length === 1,
            '[sp] one arrival recorded and stored', 10000, 100);
        tc.reportCondition('[sp] one run stored in IndexedDB', !!stored);
        if (!stored) return;
        const listed = await listDatabases();
        tc.assertEqual('[sp] the browser lists the checkpoint database', true, !!listed?.some((d) => d.name === CHECKPOINTS_DB_NAME));

        // ── the Storage panel shows it: under Your data, in the Flash Panel's group, with its summary and a Clear ──
        await openStoragePanel();
        const root = await tc.pollForValue(() => document.querySelector('.storage-panel'), '[sp] the Storage panel is mounted', 10000, 100);
        if (!root) return;
        root.querySelector(`.${STORAGE_CONTROLS.refresh}`).click();
        const node = await tc.pollForValue(() => {
            const n = root.querySelector(`.${STORAGE_CONTROLS.database}[data-idb="${CHECKPOINTS_DB_NAME}"]`);
            return n && /1 room, 1 run, 1 checkpoint/.test(n.querySelector(`.${STORAGE_CONTROLS.databaseStatus}`)?.textContent ?? '') ? n : null;
        }, '[sp] the checkpoint database row is drawn with its summary', 15000, 100);
        tc.log(`[sp] ROW ${node?.querySelector(`.${STORAGE_CONTROLS.databaseStatus}`)?.textContent ?? '(none)'}`);
        tc.assertEqual('[sp] the database row: Your data, the Flash Panel\'s, a Clear', 'user/flashPanel/true',
            `${node?.closest(`.${STORAGE_CONTROLS.section}`)?.dataset.section}/${node?.dataset.owner}/${!!node?.querySelector(`.${STORAGE_CONTROLS.databaseClear}`)}`);
        if (!node) return;

        // ── Clear (confirmed through the panel's dialogs seam): the database is gone and the Checkpoints table empties ──
        const prevConfirm = storageDialogs.confirm;
        const asked = [];
        storageDialogs.confirm = (m) => { asked.push(m); return true; };
        try {
            node.querySelector(`.${STORAGE_CONTROLS.databaseClear}`).click();
            const gone = await tc.pollForCondition(async () => !(await listDatabases())?.some((d) => d.name === CHECKPOINTS_DB_NAME),
                '[sp] the checkpoint database was deleted', 10000, 100);
            tc.reportCondition('[sp] Clear deleted the checkpoint database', !!gone);
        } finally { storageDialogs.confirm = prevConfirm; }
        tc.assertEqual('[sp] the confirm asked once and named the database', `1/true`,
            `${asked.length}/${String(asked[0]).includes(`"${CHECKPOINTS_DB_NAME}"`)}`);
        const emptied = await tc.pollForCondition(() => recorder.runs.length === 0 && panel._ckptSection.element.dataset.count === '0',
            '[sp] the Checkpoints table emptied (the cleared event reached the Flash Panel on the app bus)', 10000, 100);
        tc.reportCondition('[sp] the Checkpoints table is empty after the Storage panel\'s Clear', !!emptied);
        assertNoDeathNoHalt(tc, 'js', rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoints-storage-panel-clear',
    name: 'Seedling checkpoints: the Storage panel lists the checkpoint database and its Clear empties the Checkpoints table',
    description: 'On seedling_atlas (JS, Record on): one recorded arrival is one run in IndexedDB; the Storage panel draws the '
        + 'database under Your data in the Flash Panel\'s group with its summary (1 room, 1 run, 1 checkpoint); its Clear (confirmed) '
        + 'deletes the database, and the Flash Panel hears storagePanel:databaseCleared on the app bus: the table empties.',
    testFunction: seedlingJsRuntimeCheckpointsStoragePanelClear,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓⛓ seedling-checkpoint-deep-resume (⚖ the maintainer 2026-12-07, "Retry until settled"): A DEEP CHECKPOINT, A FRESH PAGE ─
//
// The record is hammer-l69-s2's: taken on seedling_playthrough seed 1 (JS) at the level_70 → level_69 pit arrival, 63
// checks (31 item locations, 32 events; `L0 flag 1` left with its event, slice rules-l0-rock-west) at sphere 9.1. Its `ap.checked` is SORTED (`makeCheckpointRecord`), and four
// chests (L12/L15/L46/L48) sort before the checks that open them: a single sorted publish is rejected `not_accessible`
// and the resume refused at 'ap'. The resume now re-sends the still-missing names in passes until a pass lands none.
// The fixture trims `mountKey` (~389 KB of the preset's own rooms) to its sha256: the row checks the page's key against
// it, so a preset whose rooms or item placement moved reds HERE (by name), not as a resume refusal.
// ⛓ rules-near-side-tt-fix: the record was taken before credits existed. An event's credits are checked with it
// (`stateManager/core/creditTies.js`), so the row expects the record's checks PLUS the locations whose `credit_of` names
// one of them, read from the preset's rules. The captured `ap.checked` stays as it was recorded.
const DEEP_PRESET_PATH = './presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const DEEP_RECORD_PATH = './modules/flashPanel/fixtures/seedling-checkpoint-l69-record.json';
const DEEP_GATED_CHESTS = Object.freeze(['Level 012 - Chest', 'Level 015 - Chest', 'Level 046 - Chest', 'Level 048 - Chest']);

/** `names` plus the credits of the events among them, sorted; read from the raw rules, never through the tie's own code. */
function withCreditsOf(names, regions) {
    const have = new Set(names);
    const credits = Object.values(regions).flatMap((r) => r.locations ?? [])
        .filter((l) => l.credit_of && have.has(l.credit_of)).map((l) => l.name);
    return [...new Set([...names, ...credits])].sort();
}

async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function seedlingJsRuntimeCheckpointDeepResume(tc) {
    return withRuntimeRestored(tc, async () => {
        const fixture = await (await fetch(new URL(DEEP_RECORD_PATH, document.baseURI).href)).json();
        // ⛓ the panel keeps the PREVIOUS row's load result until its own load ends: only a new one counts
        const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
        const ready = await botOnLargeSeedlingPreset(tc, DEEP_PRESET_PATH);
        if (!ready) return;
        const { panel } = ready;
        const loaded = await tc.pollForCondition(() => panel._apLoadResult !== staleLoad && panel._apLoadResult?.ok === true,
            'the panel finished its AP load', 90000, 250);
        tc.reportCondition('the panel\'s AP load finished', !!loaded);
        if (!loaded) return;
        const rt = await tc.pollForValue(() => { const r = frameOf(panel)?.__seedlingJsRuntime; return r?.run ? r : null; },
            'the JS page runs', 60000, 200);
        tc.reportCondition('the JS page runs', !!rt);
        if (!rt) return;
        const glue = getSeedlingRegionGlue();
        const up = await tc.pollForCondition(() => glue?.binding?.region && readCurrentRegion() === glue.binding.region
            && !glue.binding.pendingArrival && glue.binding.baselineSeen, 'the fresh game stands at its start, reporting', 60000, 200);
        tc.reportCondition('the fresh game stands at its start, reporting', !!up);
        if (!up) return;
        tc.assertEqual('the page\'s mount key is the record\'s (sha256)', fixture.mountKeySha256, await sha256Hex(panel._apLoadKey ?? ''));
        const record = { ...fixture.record, mountKey: panel._apLoadKey };
        const rules = await (await fetch(new URL(DEEP_PRESET_PATH, document.baseURI).href)).json();
        const expected = withCreditsOf(record.ap.checked, rules.regions['1']);
        tc.log(`[deep] credits tied to the record's checks: ${JSON.stringify(expected.filter((n) => !record.ap.checked.includes(n)))}`);
        const before = snapshotFacts(tc).checked;
        tc.assertEqual('a FRESH page: none of the record\'s checks is checked', 0, record.ap.checked.filter((n) => before.has(n)).length);
        // the shape this row exists for: each gated chest sorts before something the record also checks
        tc.assertEqual('the record sorts the four gated chests among its checks', JSON.stringify(DEEP_GATED_CHESTS),
            JSON.stringify(DEEP_GATED_CHESTS.filter((n) => record.ap.checked.includes(n))));

        const t0 = performance.now();
        const r = await resumeSeedlingCheckpoint(panel, record);
        tc.log(`[deep] RESULT ${JSON.stringify({ ok: r.ok, step: r.step, reason: r.reason, steps: r.steps, digest: r.digest,
            stagingMatches: r.stagingMatches, landing: r.landing })} in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
        tc.assertEqual('the deep resume took every step', JSON.stringify(['refuse', 'ap', 'items', 'arrival', 'events', 'report']),
            JSON.stringify(r.ok ? r.steps : `${r.step}: ${r.reason}`));
        if (!r.ok) return;
        await tc.stateManager.pingWorker('checkpoint-deep-resumed', 10000);
        const settled = await tc.pollForCondition(() => readCurrentRegion() === record.ap.regionId && glue.binding.region === record.ap.regionId
            && rt.run?.level === record.cp.ctor.level && !glue.binding.pendingArrival, 'the AP region and the game settled in level 69', 15000, 100);
        tc.reportCondition('settled in the record\'s region', !!settled);
        tc.assertEqual('AP region = the game\'s room: gameState, the binding, the page\'s level',
            `${record.ap.regionId}/${record.ap.regionId}/${record.cp.ctor.level}`, `${readCurrentRegion()}/${glue.binding.region}/${rt.run?.level}`);
        tc.assertEqual('the checked set equals the record\'s and its credits (the four gated chests included)', JSON.stringify(expected),
            JSON.stringify([...snapshotFacts(tc).checked].sort()));
        tc.assertEqual('the arrival staging digest equals the recorded one', record.stagingDigest, r.digest);
        assertNoDeathNoHalt(tc, 'js', rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-checkpoint-deep-resume',
    name: 'Seedling JS runtime: a deep checkpoint (L69, 63 checks, sorted order not an accessible one) resumes on a fresh page',
    description: 'On seedling_playthrough seed 1 (JS): the L69 pit-arrival checkpoint record (a fixture; its mount key checked '
        + 'by sha256 against the page\'s), resumed on a FRESH page. Its sorted checks put four chests before what opens them; '
        + 'the resume re-sends the rejected ones in passes until a pass lands none, and takes all six steps: the checked set '
        + '(with the credits the rules tie to it), the AP region and the staging digest equal the record\'s.',
    testFunction: seedlingJsRuntimeCheckpointDeepResume,
    category: 'Seedling JS runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ── ⛓ rules-l3-app-landing: A MOVE THE APP MAKES LANDS WHERE THE DELIVERED ROOM'S DOOR DOES (js) ─────────────────────────
//
// ⚖ the maintainer 2026-12-23, "Fix it, then land". seedling_playthrough DELIVERS changed rooms: L3's ghost rock stands on the
// spot where the built-in map lands a player who comes from L111. The app moves the player there twice, with no items:
// through the named door (a replayed queue's move) and with no door named (a click's). Each time the game must stand on
// the door's own landing, and after the first one the player steps down and up, which crosses into L111.
// The room and its door are the case this row exists for; the landing, the door tile and the names are the preset's.
const L3_WEST = Object.freeze({ region: 'level_3__r4c0', beyond: 'level_111' });

export async function seedlingJsRuntimeAppMoveLandsOnDoor(tc) {
    return withRuntimeRestored(tc, async () => {
        // ⛓ the panel keeps the PREVIOUS row's load result until its own load ends: only a new one counts
        const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
        const ready = await botOnLargeSeedlingPreset(tc, PLAYTHROUGH_PATH);
        if (!ready) return;
        const { panel } = ready;
        const loaded = await tc.pollForCondition(() => panel._apLoadResult !== staleLoad && panel._apLoadResult?.ok === true,
            'the panel finished its AP load', 90000, 250);
        tc.reportCondition('the delivered rooms are mounted (the AP load finished)', !!loaded && !!panel._seedlingRealSet);
        if (!loaded) return;
        const rt = await tc.pollForValue(() => { const r = frameOf(panel)?.__seedlingJsRuntime; return r?.run ? r : null; },
            'the JS page runs', 60000, 200);
        const glue = getSeedlingRegionGlue();
        const up = rt && await tc.pollForCondition(() => glue?.binding?.region && readCurrentRegion() === glue.binding.region
            && !glue.binding.pendingArrival && glue.binding.baselineSeen, 'the fresh game stands at its start', 60000, 200);
        tc.reportCondition('the fresh game stands at its start, reporting', !!up);
        if (!up) return;

        const rules = await (await fetch(new URL(PLAYTHROUGH_PATH, document.baseURI).href)).json();
        const side = rules.preset_sidecars['1'];
        const payload = side[L3_WEST.region]?.playable_payload;
        const door = payload?.exits?.find((e) => e.targetRegion === L3_WEST.beyond);
        const inbound = side[L3_WEST.beyond]?.playable_payload?.exits?.find((e) => e.targetRegion === L3_WEST.region);
        tc.reportCondition(`the preset has the door ${L3_WEST.region} <-> ${L3_WEST.beyond}`, !!(door && inbound));
        if (!door || !inbound) return;
        // the items the room's other ways ask for: this player holds none of them
        const gate = [...new Set([...JSON.stringify(rules.regions['1'][L3_WEST.region].exits.map((e) => e.access_rule))
            .matchAll(/"item_name":"([^"]+)"/g)].map((m) => m[1]))];
        tc.reportCondition('the room\'s other ways need items', gate.length > 0);
        tc.assertEqual(`the player holds none of ${gate.join(', ')}`, 0, gate.filter((n) => snapshotFacts(tc).held(n) > 0).length);

        const own = `${payload.level}:${door.entrance_spawn.x},${door.entrance_spawn.y}`;
        const landedOn = (f) => (f ? `${f.level}:${f.ctor?.x},${f.ctor?.y}` : 'unsettled');
        const beyondLevel = side[L3_WEST.beyond].playable_payload.level;

        // ── through the named door ──
        toolsMove(readCurrentRegion(), L3_WEST.beyond, null);
        tc.reportCondition(`the app moved the player to ${L3_WEST.beyond}`,
            !!await toolsSettledIn(tc, `in ${L3_WEST.beyond}`, L3_WEST.beyond, beyondLevel));
        toolsMove(L3_WEST.beyond, L3_WEST.region, inbound.exitName);
        const byDoor = await toolsSettledIn(tc, `in ${L3_WEST.region}, by the door`, L3_WEST.region, payload.level);
        tc.log(`APP MOVE by "${inbound.exitName}": ${JSON.stringify(byDoor ?? toolsFacts())}`);
        tc.assertEqual('a move through the door lands on the door\'s own landing', own, landedOn(byDoor));
        if (!byDoor) return;

        // ── down one tile, then up: the door fires only for a player who left its tile ──
        const down = { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 };
        panel._sendTouchKey('keydown', down);
        let stepped = false;
        try {
            stepped = await tc.pollForCondition(() => { const f = toolsFacts(); return f.level === payload.level && f.y - byDoor.y >= payload.tile_size; },
                'the player stepped one tile down', 8000, STEP_MS);
        } finally { panel._sendTouchKey('keyup', down); }
        tc.reportCondition('the player can step one tile down from the landing (not inside the rock)', !!stepped);
        if (!stepped) return;
        const [tx, ty] = door.exit_tiles[0];
        tc.reportCondition(`stepping back up crosses into level ${beyondLevel}`, await toolsWalkInto(tc, panel, tx, ty) && toolsFacts().level === beyondLevel);
        const back = await toolsSettledIn(tc, `in ${L3_WEST.beyond}, on foot`, L3_WEST.beyond, beyondLevel);
        tc.reportCondition(`gameState, the binding and the game are in ${L3_WEST.beyond}`, !!back);

        // ── and with no door named ──
        toolsMove(readCurrentRegion(), L3_WEST.region, null);
        const noDoor = await toolsSettledIn(tc, `in ${L3_WEST.region}, no door named`, L3_WEST.region, payload.level);
        tc.log(`APP MOVE with no door: ${JSON.stringify(noDoor ?? toolsFacts())}`);
        tc.assertEqual('a move that names no door lands there too', own, landedOn(noDoor));
        assertNoDeathNoHalt(tc, 'js', rt);
    });
}

registerTest({
    id: 'seedling-js-runtime-app-move-lands-on-door',
    name: 'Seedling JS runtime: a move the app makes into a changed room lands on the door\'s own landing, and the player can leave',
    description: 'On seedling_playthrough (JS), which delivers changed rooms: with no items, the app moves the player into '
        + 'level_3__r4c0 through L111\'s door and with no door named. Each lands on the door\'s own landing in the delivered '
        + 'room (the built-in map\'s landing is inside the moved ghost rock); stepping down and up crosses into level 111.',
    testFunction: seedlingJsRuntimeAppMoveLandsOnDoor,
    category: seedlingRuntimeCategory('seedling-js-runtime-app-move-lands-on-door'),
    enabled: false, // off by default — runs only in the test-substrates mode
});

export async function seedlingWasmRuntimeCheckpointsJsOnly(tc) {
    let previous = 'auto';
    try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
    try {
        // The generated room: the preset bot-names-refusal (registered just before this row) leaves; the section's
        // answer is the runtime's, not the preset's.
        const ready = await botOnSeedlingPreset(tc, 'wasm', { sphereLog: false });
        if (!ready) return tc.getOverallResult();
        const { panel } = ready;
        const section = panel._ckptSection;
        tc.assertEqual('[wasm] the Checkpoints section is shown for Seedling', '', panel.sections.checkpoints.style.display);
        tc.assertEqual('[wasm] it reads "JS runtime only", its buttons off, no recorder', 'false/true/true/null',
            `${section.element.dataset.supported}/${section.el.status.textContent.startsWith('JS runtime only')}/${section.el.import.disabled}/${panel.checkpointRecorder}`);
        const r = await panel.resumeCheckpoint(1, { play: true });
        tc.assertEqual('[wasm] Resume is refused by name: "JS runtime only"', 'false/true', `${r.ok}/${String(r.reason).startsWith('JS runtime only')}`);
        tc.assertEqual('[wasm] nothing was stored (no IndexedDB run, no localStorage key)', '0/[]', `${(await ckptRows()).length}/${JSON.stringify(ckptLegacyKeys())}`);
    } finally {
        try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}


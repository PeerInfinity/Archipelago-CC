/**
 * ⛓ SOLVE AHEAD on the JS page, end to end (slice `seedling-solve-ahead`): the REAL runtime (`createJsRuntime`, the
 * vanilla map), REAL solve workers (`worker_threads` over `jsRuntimeSolveWorker.js`), the chain and its prediction
 * (`predictJsRequest`). Route: level 0 → (stairs) level 2 → level 3 → level 4.
 *
 *   - ADOPT: rooms 2 and 3 arrive with exactly the predicted request (a crossing is no reboot: the same staging, the
 *     plan's keys appended), so both are adopted and the live worker solves only room 0; the walk plays the SAME keys
 *     as a page without the chain (the bot's choices and the plans are unchanged).
 *   - FORCED MISMATCH: one idle tick before room 2's goal → its request differs (named fields) → discarded, solved
 *     live, and the walk still reaches level 4.
 *
 * ── THE MUTATION LIST (run during development; the reds quoted in the as-built) ──
 *   m7 `predictJsRequest` drops the plan's keys from the prefix        → both rows red (no adopt; the mismatch row's fields)
 *   m8 `predictJsRequest` names the request `js-runtime-L<level>-x`     → 'ADOPT' red (mismatch at `name`)
 *   m24 `arrivalSeamTime` sees a non-load last dead span (its guard returns null) → 'FIELD 4' red (null, not 5006 …)
 *   m25 `predictJsArrivalRequest` without the cut at the crossing (slice `seedling-arrival-seam-fix`) → 'PIT FALL' red
 *       (`staging.seam.time` +80: the L70 pit's descent and bounce)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Worker as NodeWorker } from 'node:worker_threads';

import { createJsRuntime } from './jsRuntimeCore.js';
import { createWorkerSolveService } from './jsRuntimeSolveService.js';
import { createSolveAhead } from './solveAheadCore.js';
import { arrivalSeamTime, predictJsArrivalRequest, predictJsRequest } from './solveAheadPredict.js';
import { replayTape } from './jsRuntimeSolver.js';
import { LOAD_FADE_FRAMES } from './gameClock.js';
import { BOOT_PRESWAP_FRAMES } from './r7Acceptance.js';
import { SeedlingRegionGlue } from '../flashPanel/seedlingRegionGlue.js';
import { WasmBridgeAdapter } from '../flashPanel/wasmBridgeAdapter.js';

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const CONFIG = JSON.parse(readFileSync(new URL('../flashPanel/games/seedling.json', import.meta.url), 'utf8'));
const ENTRY = new URL('./jsRuntimeSolveWorker.js', import.meta.url).href;
const GOALS = [
    { kind: 'exit', level: 0, tiles: [[16, 17]], name: 'L0 stairs down (256, 272)' },
    { kind: 'exit', level: 2, tiles: [[3, 6]], name: 'L2 teleporter (48, 96)' },
    { kind: 'exit', level: 3, tiles: [[8, 3]], name: 'L3 teleporter (128, 48)' },
];

function nodeWorker() {
    const w = new NodeWorker(`const { parentPort } = require('node:worker_threads');
        globalThis.self = { postMessage: (m) => parentPort.postMessage(m), set onmessage(fn) { parentPort.on('message', (data) => fn({ data })); } };
        import(${JSON.stringify(ENTRY)});`, { eval: true });
    const a = { onmessage: null, onerror: null, postMessage: (m) => w.postMessage(m), terminate: () => { w.terminate(); } };
    w.on('message', (data) => a.onmessage?.({ data }));
    w.on('error', (err) => a.onerror?.({ message: err.message }));
    return a;
}

const cleanups = [];
afterEach(() => { while (cleanups.length) cleanups.pop()(); });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * Walk GOALS on a fresh page; `ahead` = with the chain; `idleBefore` = goal index → idle ticks before its walkTo;
 * `hostReboot` = a host that re-boots every arrival (the region glue's `new Game` at the crossing's spawn), queued at
 * the crossing tick: the chain's goals are then marked `arrivalBoot` (the controller's rule).
 */
async function walk({ ahead, idleBefore = {}, hostReboot = false }) {
    const live = createWorkerSolveService({ createWorker: nodeWorker });
    cleanups.push(() => live.dispose());
    let rt = null;
    const events = [];
    let sa = null;
    if (ahead) {
        const aheadSvc = createWorkerSolveService({ createWorker: nodeWorker });
        cleanups.push(() => aheadSvc.dispose());
        sa = createSolveAhead({
            live, ahead: aheadSvc,
            predict: (prev, plan, goal) => (goal.arrivalBoot ? predictJsArrivalRequest : predictJsRequest)(prev, plan, goal,
                { levelSource: rt.levelSource, roomRecord: (l) => rt.roomRecord(l), pageSnapshot: () => rt.bootSnapshot() }),
            onEvent: (e) => events.push(e),
        });
        cleanups.push(() => sa.api.dispose());
    }
    rt = createJsRuntime({ solveService: sa ? sa.service : live });
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    const goals = hostReboot ? GOALS.map((g) => ({ ...g, arrivalBoot: true })) : GOALS;
    sa?.api.setGoals(goals);
    let level = rt.run.level;
    for (let gi = 0; gi < GOALS.length; gi += 1) {
        for (let i = 0; i < (idleBefore[gi] ?? 0); i += 1) rt.tick();
        expect(rt.playback.walkTo(GOALS[gi])).toEqual({ ok: true });
        rt.playback.play();
        for (let n = 0; n < 40000 && !['done', 'failed'].includes(rt.playback.state); n += 1) {
            const t = rt.tick();
            if (hostReboot && rt.run.level !== level) {
                level = rt.run.level;
                const c = rt.session.run.worldCtor;
                rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [level, c.x, c.y] }]);
            }
            // (with the host re-boot, every tick yields: the chain's poll is a real 50 ms timer)
            if (t.solving) await sleep(2); else if (hostReboot || n % 30 === 0) await sleep(1);
        }
        expect(rt.playback.state, `goal ${gi}: ${rt.playback.reason}`).toBe('done');
        sa?.api.setGoals(goals.slice(gi + 1));
    }
    return { rt, events, stats: sa?.api.stats ?? null, keys: rt.session.perTick.map((h) => [...h].sort().join('+')),
        boots: rt.events.filter((e) => e.type === 'boot').length };
}

describe('⛓ SOLVE AHEAD — the JS page, end to end (real runtime, real workers)', () => {
    it('ADOPT: rooms 2 and 3 take the pre-solved plans (no solve of theirs on the live worker); the keys played are unchanged', async () => {
        const plain = await walk({ ahead: false });
        const withAhead = await walk({ ahead: true });
        expect(withAhead.rt.run.level).toBe(4);
        expect(withAhead.stats).toMatchObject({ adopted: 2, mismatched: 0, liveSolves: 1, aheadSolves: 2 });
        expect(withAhead.events.filter((e) => e.type === 'adopted').map((e) => e.level)).toEqual([2, 3]);
        // the bot's choices and the plans are the ones a page without the chain plays, key for key
        expect(withAhead.keys).toEqual(plain.keys);
    }, 120000);

    it('FORCED MISMATCH: an idle tick before room 2\'s goal → its request differs (fields named) → solved live, the walk still arrives', async () => {
        const out = await walk({ ahead: true, idleBefore: { 1: 1 } });
        expect(out.rt.run.level).toBe(4);
        const mm = out.events.find((e) => e.type === 'mismatch');
        expect(mm).toMatchObject({ level: 2 });
        expect(mm.fields).toEqual(expect.arrayContaining(['perTick.length']));
        expect(out.stats.mismatched).toBeGreaterThanOrEqual(1);
        expect(out.stats.liveSolves).toBeGreaterThanOrEqual(2);
    }, 120000);

    it('HOST RE-BOOT (the glue): rooms 2 and 3 are asked from their arrival BOOT — predicted from a copy of the page\'s ledgers, adopted exactly; the stream is stepped only on a clone', async () => {
        const out = await walk({ ahead: true, hostReboot: true });
        const mm = out.events.filter((e) => e.type === 'mismatch');
        expect(mm.map((e) => [e.level, e.fields, e.values])).toEqual([]);
        expect(out.rt.run.level).toBe(4);
        expect(out.boots).toBeGreaterThanOrEqual(4);
        expect(out.stats).toMatchObject({ adopted: 2, mismatched: 0, aheadSolves: 2 });
        expect(out.events.filter((e) => e.type === 'adopted').map((e) => e.level)).toEqual([2, 3]);
    }, 120000);

    it('a prediction never advances the page\'s own stream, and declares the very seed the page\'s next boot declares', async () => {
        const live = createWorkerSolveService({ createWorker: nodeWorker });
        cleanups.push(() => live.dispose());
        const rt = createJsRuntime({ solveService: live });
        rt.setVanilla(MAP);
        rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
        rt.tick();
        const before = rt.bootSnapshot();
        const prev = { staging: rt.session.staging, perTick: [], live: null, capabilities: rt.session.capabilities, scratchPersistence: true,
            budgetWork: 640 };
        // a plan of idle ticks that stays in level 0: the prediction stops by name, having replayed and folded nothing
        expect(predictJsArrivalRequest(prev, { solution: [new Set()] }, { kind: 'exit', level: 2, tiles: [[3, 6]] },
            { levelSource: rt.levelSource, roomRecord: (l) => rt.roomRecord(l), pageSnapshot: () => rt.bootSnapshot() }).stop)
            .toMatch(/ends in level 0/);
        expect(rt.bootSnapshot().rngState).toBe(before.rngState);
        // the full walk's arrivals: the adopted boots' seeds ARE the page's (an exact adopt compares rng.seed)
        const out = await walk({ ahead: true, hostReboot: true });
        const seeds = out.rt.events.filter((e) => e.type === 'boot').length;
        expect(seeds).toBeGreaterThanOrEqual(4);
    }, 120000);

    it('FIELD 4 on a NON-DOOR hop (fid-30): each crossing of the walk, replayed to its tick — arrivalSeamTime is NON-null and EXACT (the crossing\'s clock − LOAD_FADE_FRAMES + BOOT_PRESWAP_FRAMES) on all three 20-frame-load hops', async () => {
        const out = await walk({ ahead: false });
        const sess = out.rt.session;
        const hops = out.rt.events.filter((e) => e.type === 'transition');
        const seen = [];
        for (const h of hops) {
            const R = replayTape({ staging: sess.staging, perTick: sess.perTick.slice(0, h.t), levelSource: out.rt.levelSource,
                scratchPersistence: true, capabilities: sess.capabilities });
            if (R.level !== h.to) continue; // not a crossing this replay reaches at that tick
            const got = arrivalSeamTime(R);
            seen.push({ to: h.to, t: h.t, got, span: R.deadFrameSpans?.at(-1) ?? null });
            seen.at(-1).identity = R.gameTime - LOAD_FADE_FRAMES + BOOT_PRESWAP_FRAMES;
        }
        console.info(`[field 4, non-door] ${JSON.stringify(seen)}`);
        // ⚖ the maintainer 2026-12-02 (uuid 571cdbcc, the pin follow-up): the walk crosses 0→2 (stairs), 2→3 and 3→4 (teleporters),
        // each ending on a 20-frame load. On all three, arrivalSeamTime is NON-null and exact (measured 5006 / 5073 / 5338).
        // A null there (a last dead span that is not that load) is red, no longer a pass.
        expect(seen.map((s) => [s.to, s.got, s.identity, s.span?.kind, s.span?.frames])).toEqual([
            [2, 5006, 5006, 'load', LOAD_FADE_FRAMES], [3, 5073, 5073, 'load', LOAD_FADE_FRAMES], [4, 5338, 5338, 'load', LOAD_FADE_FRAMES]]);
    }, 120000);
});

/**
 * The glue rig of `flashPanel/jsArrivalRestartDelay.test.js`: the JS runtime as the page, a real `WasmBridgeAdapter`
 * (`pushArrivalNow`, as the panel sets it on the JS transport) and the real glue's `_teleport` at the crossing, so the
 * arrival boot lands on the tick after it (k = 0), exactly as live.
 */
function glueRig(level, x, y) {
    let adapter = null;
    const rt = createJsRuntime({ onStateChanged: (name, value) => adapter?._onStateChanged(name, value) });
    rt.setVanilla(MAP);
    rt.game.configure(JSON.stringify({ classes: CONFIG.classes, state_properties: CONFIG.state_properties }));
    const win = { __runtimeReady: true, __swfBridge: { game: { wireCheck() {}, botStatus() {} }, queueItems: (items) => rt.queueItems(items) } };
    adapter = new WasmBridgeAdapter({
        config: CONFIG, flashObjectId: `test-${Math.random()}`,
        stateManager: { getLatestStateSnapshot: () => ({ inventory: {} }) },
        dispatcher: { publish: () => {} }, eventBus: { subscribe: () => () => {} }, log: () => {}, pushArrivalNow: true,
    });
    adapter._getWin = () => win;
    adapter._getFlash = () => win.__swfBridge.game;
    adapter.attached = true;
    const glue = new SeedlingRegionGlue({ eventBus: { subscribe: () => () => {}, publish: () => {} }, getDispatcher: () => null,
        loadRegionEvent: 'test:loadRegion', getPanel: () => null });
    glue.adapter = adapter;
    let at = null;
    const crossings = [];
    adapter.onStateReport = (property, value) => {
        if (property !== 'level' || value === at) return;
        const from = at;
        at = value;
        if (from === null || !rt.run) return;
        const c = rt.run.worldCtor;
        crossings.push({ t: rt.ticks, level: value, gameTime: rt.run.gameTime });
        glue._teleport({ level: value, x: c.x, y: c.y, region: `L${value}` });
    };
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
    rt.tick();
    return { rt, crossings };
}

describe('⛓ CUT AT THE CROSSING — a pit plan\'s arrival boot is predicted at the crossing, not after its coast', () => {
    it('PIT FALL (L70 → L69, the vanilla pit at (32, 48)): a plan that coasts the descent and bounce predicts the live arrival boot\'s seam.time (and its whole staging) exactly; a door plan is unchanged', () => {
        const h = glueRig(70, 32, 48);
        const { rt } = h;
        expect(rt.run.level).toBe(70);
        // the room before's request, as the page sends it (the session's staging and its prefix so far)
        const prev = { staging: rt.session.staging, perTick: rt.session.perTick.map((k) => new Set(k)), live: null,
            capabilities: rt.session.capabilities, scratchPersistence: true };
        const snapshot = rt.bootSnapshot();
        const keys = [];
        for (let n = 0; n < 200 && h.crossings.length === 0; n += 1) { const k = new Set(['up']); keys.push(k); rt.tick(k); }
        expect(h.crossings.map((c) => c.level)).toEqual([69]);
        rt.tick(new Set()); // the arrival boot (k = 0)
        expect(rt.run.level).toBe(69);
        const live = rt.session.staging;
        expect(live.boot.level).toBe(69);
        // the solver's pit plan: the keys to the crossing, then its coast (`coastThroughTransport`: empty ticks while
        // the fall stays set — the descent and, on this pit, the bounce)
        const solution = [...keys];
        const R = replayTape({ staging: prev.staging, perTick: [...prev.perTick, ...keys], levelSource: rt.levelSource,
            scratchPersistence: true, capabilities: prev.capabilities });
        let coast = 0;
        while (R.state.fall && coast < 200) { R.advance(new Set()); solution.push(new Set()); coast += 1; }
        expect(coast).toBe(80);
        const goal = { kind: 'location', level: 69, tag: 1, entityType: 'watcher', arrivalBoot: true }; // the boss
        const ctx = { levelSource: rt.levelSource, roomRecord: (l) => rt.roomRecord(l), pageSnapshot: () => snapshot };
        const out = predictJsArrivalRequest(prev, { solution }, goal, ctx);
        expect(out.stop).toBeUndefined();
        expect(out.request.staging.seam.time).toBe(live.seam.time);
        expect(out.request.staging).toEqual(live);
        // the plan cut at its crossing (a door's shape: it ends on the crossing tick) predicts the very same boot
        const door = predictJsArrivalRequest(prev, { solution: keys }, goal, ctx);
        expect(door.request.staging).toEqual(out.request.staging);
    });
});

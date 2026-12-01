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
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Worker as NodeWorker } from 'node:worker_threads';

import { createJsRuntime } from './jsRuntimeCore.js';
import { createWorkerSolveService } from './jsRuntimeSolveService.js';
import { createSolveAhead } from './solveAheadCore.js';
import { predictJsRequest } from './solveAheadPredict.js';

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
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

/** Walk GOALS on a fresh page; `ahead` = with the chain; `idleBefore` = goal index → idle ticks before its walkTo. */
async function walk({ ahead, idleBefore = {} }) {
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
            predict: (prev, plan, goal) => predictJsRequest(prev, plan, goal, { levelSource: rt.levelSource, roomRecord: (l) => rt.roomRecord(l) }),
            onEvent: (e) => events.push(e),
        });
        cleanups.push(() => sa.api.dispose());
    }
    rt = createJsRuntime({ solveService: sa ? sa.service : live });
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    sa?.api.setGoals(GOALS);
    for (let gi = 0; gi < GOALS.length; gi += 1) {
        for (let i = 0; i < (idleBefore[gi] ?? 0); i += 1) rt.tick();
        expect(rt.playback.walkTo(GOALS[gi])).toEqual({ ok: true });
        rt.playback.play();
        for (let n = 0; n < 40000 && !['done', 'failed'].includes(rt.playback.state); n += 1) {
            const t = rt.tick();
            if (t.solving) await sleep(2); else if (n % 30 === 0) await sleep(1);
        }
        expect(rt.playback.state, `goal ${gi}: ${rt.playback.reason}`).toBe('done');
        sa?.api.setGoals(GOALS.slice(gi + 1));
    }
    return { rt, events, stats: sa?.api.stats ?? null, keys: rt.session.perTick.map((h) => [...h].sort().join('+')) };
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
});

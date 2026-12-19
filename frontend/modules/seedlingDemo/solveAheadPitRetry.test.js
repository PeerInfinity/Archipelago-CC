/**
 * ⛓ SOLVE AHEAD × PIT HITLESS COST — the pair (`solveAheadRetry.js` with `PIT_LANDING_PICK` ON). A plan whose pit rung
 * ran out of its budget share (`pitStarved`) is not played at once: the page's own held retry asks that pass again at
 * 4×. An ahead solve must do the same, and the room that adopts it must play what its own retry would have played.
 * The retry rule is the real one (`wasmPlayback.expiryAction`); the services are stand-ins (`solveAheadRetryRig.js`).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createJsRuntime } from './jsRuntimeCore.js';
import { heldRetryPasses } from './jsRuntimeSolver.js';
import { withPitLandingPick } from './pitLandingPick.js';
import { createAheadRetry } from './solveAheadRetry.js';
import { adoptAt, cutRefusal, heldService, MOMENTS, namedRefusal } from './solveAheadRetryRig.js';

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const DOOR = { kind: 'exit', level: 86, tiles: [[3, 4]], name: 'stub door' };

/** A plan of `n` idle ticks from the request's live row; `starved`: its full pass's pit rung ran out of its share. */
const plan = (n, starved = false) => (request) => {
    const passes = [{ pass: 'dashless', ok: false, kind: 'refusal' }, { pass: 'full', ok: true, ...(starved ? { limit: 'budget' } : {}) }];
    return { ok: true, passes, ...(starved ? { pitStarved: true } : {}), plan: { passes,
        solution: Array.from({ length: n }, () => []), expected: Array.from({ length: n + 1 }, () => ({ ...request.live.row })),
        equipsAt: new Map(), verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: request.perTick.length, pass: 'full' } };
};

/** The page in the Starting House over `service`; `step` runs before every tick. */
function page(service, step = () => {}, ticks = 30) {
    const rt = createJsRuntime({ solveService: service });
    rt.setVanilla(MAP);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    rt.playback.walkTo(DOOR);
    rt.playback.play();
    for (let i = 0; i < ticks; i += 1) { step(); rt.tick(); if (rt.playback.state === 'failed') break; }
    const s = rt.playback.solverStats;
    return { state: rt.playback.state, reason: rt.playback.reason, solves: s.solves, declines: s.declines,
        keys: s.lastSolve?.keys ?? null, pass: s.lastSolve?.pass ?? null, expired: s.lastSolve?.expired ?? null };
}
/**
 * A service that answers at once: `script[k]` the k-th ask at the room's arrival (`arrival` ticks in; by default its
 * first ask). The idle plan never leaves the room, so the page asks again later: those asks are refused by name,
 * whichever service took the arrival's asks.
 */
function scripted(script, arrival = null) {
    const s = heldService();
    const start = s.start.bind(s);
    let at = arrival;
    s.start = (request, opts) => {
        at ??= request.perTick.length;
        const h = start(request, opts);
        const nth = s.asked.filter((x) => x.request.perTick.length === at).length;
        s.release(request.perTick.length === at ? script[Math.min(nth, script.length) - 1] : namedRefusal('a later ask (stub)'));
        return h;
    };
    return s;
}
const budgets = (s) => s.asked.map((x) => x.request.budgetWork);
/** The budgets asked at the room's arrival itself (the idle plan never leaves the room, so the page asks again later). */
const atArrival = (s, length) => s.asked.filter((x) => x.request.perTick.length === length).map((x) => x.request.budgetWork);

const STARVED = plan(9, true);
const SECOND = {
    'a better plan': { answer: plan(5), keys: 5 },
    'starved again': { answer: plan(7, true) },
    'refused by name': { answer: namedRefusal(), keys: 9 },
    'cut without a plan': { answer: cutRefusal(), gaveUp: true },
};

describe('⛓ an ahead solve whose plan asks for the pit retry, adopted by its room', () => {
    for (const [name, { answer, keys, gaveUp }] of Object.entries(SECOND)) {
        for (const moment of Object.keys(MOMENTS)) {
            it(`ON — the retry: ${name}; the bot arrives with ${moment}: what the room's own retry plays`, () => {
                withPitLandingPick(true, () => {
                    const own = scripted([STARVED, answer]);
                    const expected = page(own);
                    const length = own.asked[0].request.perTick.length;
                    expect(atArrival(own, length)).toEqual([640, 2560]);
                    if (keys) expect(expected.keys).toBe(keys);
                    const live = scripted([STARVED, answer], length);
                    const a = adoptAt({ live, answers: [STARVED, answer], moment, retry: createAheadRetry({ orderPasses: heldRetryPasses }) });
                    expect(page(a.service, a.releaseNext)).toEqual(expected);
                    expect(budgets(a.ahead)).toEqual([640, 2560]);
                    expect(a.ahead.asked[1].request.passes).toEqual(own.asked[1].request.passes);
                    // a retry the chain has seen fail solves live from the start; every other one is never asked twice
                    expect(atArrival(live, length)).toEqual(gaveUp && moment === 'the retry answered' ? [640, 2560] : []);
                });
            });
        }
    }

    it('OFF — the same answer is a plan the page plays: no retry, live or ahead', () => {
        withPitLandingPick(false, () => {
            const own = scripted([STARVED]);
            const expected = page(own);
            expect(expected.keys).toBe(9);
            const a = adoptAt({ live: scripted([STARVED], own.asked[0].request.perTick.length), answers: [STARVED], moment: 'the retry in flight',
                retry: createAheadRetry({ orderPasses: heldRetryPasses }) });
            expect(page(a.service, a.releaseNext)).toEqual(expected);
            expect(budgets(a.ahead)).toEqual([640]);
        });
    });
});

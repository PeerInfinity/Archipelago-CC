/**
 * seedlingDemo/hammerWallLaneLeashStall.train.test — ⛓ SEEDLING HAMMER L102 CLOCK: the leg witness of
 * `WALL_LANE_LEASH_STALL`'s selection (`wallLaneLeashStall.js` § L102 CLOCK; report `seedling-hammer-l102-clock.md`).
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L102_0_96 ->
 * exit:out_teleporter_0_64` (the l103-axe capture `req-on9.jsonl.gz`, line 7, its second ask), with its arrival's
 * `staging.seam.time` shifted by the phase `d` and its budget set to the page's first (640); its level source is the
 * request's own atlas records. The switches are the l102-flyer report's arm: set A + `AXE_TURN_SIDE` +
 * `PARTIAL_DODGE_REPROBE` + `PHASE_SERIES_PARTIAL` + `PHASE_DODGE_ASK_PER_PREVIEW` + `BEAM_WALL_LANE` (installed in
 * `process.env` before the modules load, restored after).
 *   - d=22: OFF refuses; the arm's FIRST cut (the l102-flyer build) refuses at the axe too. ON, the ladder without the
 *     arm refuses, the arm's first three distinct cuts refuse, and its fourth solves, hitless, into L104.
 *   - d=29: OFF refuses at this budget (it solves at the held 2,560); ON, the first cut refuses and the second solves.
 * ⛔ Mutant (the cut series without `skip`, every try the first cut): d=22 refuses — this row goes red.
 * TRAIN tier: one phase is a minute of solve on one core.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROW = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-l102-clock',
    'l102-arrival-leg-request.json.gz'))).toString('utf8'));
const ARM = ['DASH_STAND_SIGHT', 'OPP_AIM_CHASERS', 'KILLLOCK_PINNED_SPEAR', 'PRESS_KILL_START_WAIT',
    'PRESS_KILL_REFUGE_BOMBS', 'PRESS_KILL_STRIKE_BOMBS', 'AXE_TIMING_SWORD_SWAP', 'HIT_AVOID_STAND_BOMBS',
    'REFUSAL_STAND_BOMBS', 'HIT_PLAN_RETRY', 'WAND_SHOT_TRAP_BODIES', 'WAND_SHOT_ENEMY_BODIES', 'WALK_BLADE_ARM',
    'SPEAR_PRESS_GATE_WAIT', 'PRESS_GLIDE_FOLLOW', 'PHASE_PARTIAL_PREFIX', 'PARTIAL_DODGE_REPROBE', 'BULB_SHOVE',
    'HAMMER_RUNG_STALL_SHARE', 'APITEM_START_WAIT', 'MODEL_LIMIT_REFUSAL', 'AXE_TURN_SIDE', 'PHASE_SERIES_PARTIAL',
    'PHASE_DODGE_ASK_PER_PREVIEW', 'BEAM_WALL_LANE'].map((n) => `SEEDLING_${n}`);
/** The arm the rows were recorded in: without AXE_PARTIAL_STALL, AXE_DOORSTEP_KEEP and DETOUR_LAZY_VIAS. */
const RECORDED = (on) => ({ AXE_TURN_SIDE: true, BEAM_WALL_LANE: true, WALL_LANE_LEASH_STALL: on });
const BUDGET = 640;
const TIMEOUT = 600_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

let M = null;
const was = {};
beforeAll(async () => {
    for (const n of ARM) { was[n] = process.env[n]; process.env[n] = '1'; }
    M = {
        ...(await import('./l102SwitchesRig.js')),
        ...(await import('./wallLaneLeashStall.js')),
        ...(await import('./jsRuntimeSolver.js')),
        ...(await import('./atlasSource.js')),
        ...(await import('../../../scripts/procgen/seedlingSolveRequestCodec.js')),
    };
});
afterAll(() => {
    for (const n of ARM) { if (was[n] === undefined) delete process.env[n]; else process.env[n] = was[n]; }
});

/** The leg at phase `d`, solved with the switch `on`; the plan replayed on a fresh run for its hits. */
function solve(d, on) {
    const req = JSON.parse(JSON.stringify(ROW.request));
    req.staging.seam.time += d;
    req.budgetWork = BUDGET;
    const { passes = M.ANYTIME_PASSES, source, ...tape } = M.restoreRequest(req);
    const levelSource = M.levelSourceFromAtlas(source.records);
    M.resetWallLaneLeashStallCounts();
    const answer = M.withL102Switches(() => M.solveAnytime({ ...tape, source, levelSource }, { passes }), RECORDED(on));
    const counts = { ...M.WALL_LANE_LEASH_STALL_COUNTS };
    if (!answer.ok) return { answer, counts, text: String(answer.message ?? '') };
    const run = M.replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
        scratchPersistence: tape.scratchPersistence === true });
    const hits0 = run.playerHits.length;
    const deaths0 = run.playerDeaths.length;
    for (const [i, held] of answer.plan.solution.entries()) {
        const e = answer.plan.equipsAt?.get(i);
        if (e !== undefined) run.equipNow(e);
        run.advance(held);
    }
    return { answer, counts, hits: run.playerHits.length - hits0, deaths: run.playerDeaths.length - deaths0,
        level: run.level, hash: sha(JSON.stringify(answer.plan.solution.map((k) => [...k]))) };
}

describe('WALL_LANE_LEASH_STALL — the cut chosen by the rest\'s own answer (L103 from L102)', () => {
    it('the fixture is the captured request (boot L103, the L102 arrival leg)', () => {
        expect(ROW.key).toBe('level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 288, y: 144 });
        expect(ROW.request.solverGoal).toEqual({ kind: 'reach-exit', exit: { x: 0, y: 64 } });
    });

    it('d=22 OFF: refused', () => {
        const r = solve(22, false);
        expect(r.answer.ok).toBe(false);
        expect(r.counts.asked).toBe(0);
    }, TIMEOUT);

    it('d=22 ON: the ladder without the arm refuses, three cuts refuse, the fourth solves hitless into L104', () => {
        const r = solve(22, true);
        expect(r.answer.ok).toBe(true);
        expect(r.answer.plan.leashCut).toBe(3);
        expect(r.counts.cutTried).toBe(4);
        expect(r.counts.cutSolved).toBe(1);
        expect(r.hits).toBe(0);
        expect(r.deaths).toBe(0);
        expect(r.level).toBe(104);
        // the series' work never passes one more budget the request's size
        expect(r.counts.work).toBeLessThanOrEqual(BUDGET);
    }, TIMEOUT);

    it('d=29 ON: the first cut refuses, the second solves hitless into L104', () => {
        const r = solve(29, true);
        expect(r.answer.ok).toBe(true);
        expect(r.answer.plan.leashCut).toBe(1);
        expect(r.hits).toBe(0);
        expect(r.level).toBe(104);
    }, TIMEOUT);
});

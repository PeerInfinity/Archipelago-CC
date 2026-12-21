/**
 * seedlingDemo/hammerAxeDoorstepKeep.train.test — ⛓ SEEDLING HAMMER L102 AXE RESIDUE: the leg witness of
 * `AXE_DOORSTEP_KEEP` (`axeDoorstepKeep.js`; report `seedling-hammer-l102-axe2.md`).
 *
 * The state is the page's own request for the divergence-sweep leg `level_103 <- in_L102_0_96 ->
 * exit:out_teleporter_0_64` (the l102-clock leg witness's fixture, `fixtures/hammer-l102-clock/`), with its arrival's
 * `staging.seam.time` shifted by the phase `d` and its budget the page's held one (2,560); its level source is the
 * request's own atlas records. The switches are the l102-flyer report's arm (set A + `AXE_TURN_SIDE` +
 * `PARTIAL_DODGE_REPROBE` + `PHASE_SERIES_PARTIAL` + `PHASE_DODGE_ASK_PER_PREVIEW` + `BEAM_WALL_LANE`), installed in
 * `process.env` before the modules load and restored after; `WALL_LANE_LEASH_STALL` is not set (its series first asks
 * exactly this ladder, so these are the answers it starts from).
 *   - d=68: OFF, the PHASE arm's lane walk is cut inside `spinningaxe@112,144`'s reach and the ladder refuses at the
 *     axe. ON, the cut stops short of the axe's doorstep (`cut` ≥ 1) and the leg solves, hitless, into L104.
 *   - d=74: OFF, (until L72 SERIES STAND) the far-side corridors (AXE_TURN_SIDE) met a beam tower before the axe and the
 *     ladder refused at the axe; with the series partial's first stop it solves hitless into L104 without the switch. ON, they keep the corridor's own waypoints up to the reach (`kept` ≥ 1) and the leg solves, hitless, into L104.
 * ⛔ Mutants (report §5): `axeDoorstepCut` returning its `at` unchanged turns d=68 ON red; `withCorridorPrefix` asking
 * from the stance with the whole corridor turns d=74 ON red.
 * TRAIN tier: four solves of up to ~20 s each on one core.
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
/** The arm the rows were recorded in: without AXE_PARTIAL_STALL, WALL_LANE_LEASH_STALL and DETOUR_LAZY_VIAS. */
const RECORDED = (on) => ({ AXE_TURN_SIDE: true, BEAM_WALL_LANE: true, AXE_DOORSTEP_KEEP: on });
const BUDGET = 2560;
const TIMEOUT = 600_000;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

let M = null;
const was = {};
beforeAll(async () => {
    for (const n of ARM) { was[n] = process.env[n]; process.env[n] = '1'; }
    M = {
        ...(await import('./l102SwitchesRig.js')),
        ...(await import('./axeDoorstepKeep.js')),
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
    M.resetAxeDoorstepKeepCounts();
    const answer = M.withL102Switches(() => M.solveAnytime({ ...tape, source, levelSource }, { passes }), RECORDED(on));
    const counts = { ...M.AXE_DOORSTEP_KEEP_COUNTS };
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

const AT_AXE = /combat ladder is EXHAUSTED\. The corridor passes through danger at \([^)]*\) — hazard:spinningaxe@/;

describe('AXE_DOORSTEP_KEEP — the walk up to the axe\'s reach stays the corridor\'s own (L103 from L102)', () => {
    it('the fixture is the captured request (boot L103, the L102 arrival leg)', () => {
        expect(ROW.key).toBe('level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64');
        expect(ROW.request.staging.boot).toEqual({ level: 103, x: 288, y: 144 });
        expect(ROW.request.solverGoal).toEqual({ kind: 'reach-exit', exit: { x: 0, y: 64 } });
    });

    it('d=68 OFF: refused at the axe; nothing of the switch asked', () => {
        const r = solve(68, false);
        expect(r.answer.ok).toBe(false);
        expect(r.text).toMatch(AT_AXE);
        expect(r.counts.cut + r.counts.kept).toBe(0);
    }, TIMEOUT);

    it('d=68 ON: the lane cut stops short of the axe\'s doorstep, and the leg solves hitless into L104', () => {
        const r = solve(68, true);
        expect(r.counts.cut).toBeGreaterThanOrEqual(1);
        expect(r.answer.ok).toBe(true);
        expect(r.hits).toBe(0);
        expect(r.deaths).toBe(0);
        expect(r.level).toBe(104);
    }, TIMEOUT);

    // ⛓ RE-RECORDED for L72 SERIES STAND (2026-12-16): the refusal at the axe was the OLD series stop's (driven to the gap's
    // last sample). With PHASE_SERIES_PARTIAL OFF this leg solves (871 units, 557 t) at the slice's base too, so no wrap
    // keeps it; the first stop solves it without AXE_DOORSTEP_KEEP. d=68 keeps the switch's OFF/ON contrast.
    it('d=74 OFF: solves hitless into L104 with the series partial\'s first stop (was: refused at the axe)', () => {
        const r = solve(74, false);
        expect(r.answer.ok).toBe(true);
        expect(r.hits).toBe(0);
        expect(r.deaths).toBe(0);
        expect(r.level).toBe(104);
    }, TIMEOUT);

    it('d=74 ON: the far-side corridors keep the corridor\'s prefix, and the leg solves hitless into L104', () => {
        const r = solve(74, true);
        expect(r.counts.kept).toBeGreaterThanOrEqual(1);
        expect(r.answer.ok).toBe(true);
        expect(r.hits).toBe(0);
        expect(r.deaths).toBe(0);
        expect(r.level).toBe(104);
    }, TIMEOUT);
});

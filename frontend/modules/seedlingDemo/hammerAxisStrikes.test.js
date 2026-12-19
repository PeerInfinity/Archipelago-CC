/**
 * ⛓⛓ SEEDLING HAMMER-PHASE AXIS — strikes on axis-aligned walks, aimed only along the walk's own axis (`AXIS_STRIKE`,
 * OFF). ⚖ The user queued this on 2026-10-31 from OPP's hand-over: *"A grid-preserving strike (aim only along the held
 * axis …) would be a new policy row, needing its own measurement against the skirted-lane rows."*
 *
 * `walkToUnder`'s axis-aligned walks (Swim U2's skirt approach, PROXIMITY's `skirtGridKept`, RULESREF's puncher exit)
 * are strike-free OFF because the policy's aim key toward a body off the walk's axis adds the second axis back. ON they
 * are handed `strikePolicyFor(run, {axisAlong: true})` (`axisStrikeFor`): the one policy, offered on each aim tick only
 * the bodies whose facing lies on the walk's axis (`walkAxisOf`).
 *
 * The scene is L6's `bob@112,48` (the room `r9-l6-bob-press` drives, `solverBot.test.js`'s strike rows): an
 * axis-aligned walk east along y = 56 from (88,56), with the bob dead ahead on the lane. OFF the walk holds `right` into
 * it and is hit at t20. ON the policy aims `right` (the walk's own key) at t10, presses at t11, and the hit lands in the
 * model at t12; y is 56 on every tick and x stays on the 0.05 grid. The preview spends the same keys (⚖ 30(c)).
 *
 * ⛓⛓ AXIS-L12HITS (⚖ the user queued it on 2026-11-02, from the divergence sweep: ON, the 8 L12 legs to
 * `bosslock@416,240` / `@432,240` pass with 2 hits). The state is the page's own request: leg 149 (`level_12__r0c19 <-
 * in_L88_96_304 -> location:L12 flag 4: bosslock@416,240 cleared`), captured at main `6d9f9917`, its atlas records cut to
 * level 12 (byte-identical answers to the uncut capture, OFF, ON and at the base). ON without the clear-tag hold's tail
 * (what the base did; reproduced here with `KEYLOCK_WAIT_PRICED` off, the tail's own instrument) the axis strikes keep
 * the transit to the keylock stance clean, so the aligned walk is adopted, the puncher is left alive on its first hits,
 * and it punches the standing player at t375 and t415 — the game's own ticks (the sweep's `exact` rows). With the tail
 * (`axisClearTagStand`) the walk's probe meets the punch, the kill runs first, and the answer is OFF's byte for byte.
 */

import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { withContactFidelity } from './contactFidelity.js';

import { atlasLevelSource } from './levelSource.js';
import { createLevelRun } from './levelRun.js';
import { ROLES } from './levelWorld.js';
import { drive } from './botDriverV2.js';
import { DEFAULT_TOLERANCE } from './botDriverV1.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import {
    axisClearTagStand, axisStrikeFor, KEYLOCK_WAIT_PRICED, previewWalk, solveSegment, strikePolicyFor, walkAxisOf,
    withKeylockWaitPriced,
} from './solverBot.js';
import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import {
    AXIS_STRIKE, AXIS_STRIKE_COUNTS, AXIS_STRIKE_DEFAULT, resetAxisStrikeCounts, withAxisStrike,
} from './pressKillCost.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { HIT_AVOID_PASS as __HIT_AVOID_PASS_HOLD } from './jsRuntimeSolver.js';
import { FADE_MOVE as __FADE_MOVE_HOLD } from './solverBot.js';
// ⛓ speed-pit flip (⚖ the maintainer 2026-12-16): these rows were recorded with `DASH_WINDOW_REFILL` OFF (now ON by default)
// and keep their values under it; the switch's own rows are `hammerDashWindowRefill.test.js`.
import { withDashWindowRefill } from './solverBot.js';

// ⛓ `HIT_AVOID_PASS` held OFF for this whole file: it ships ON since the PKC + FH flip (⚖ the user, 2026-11-20). ON, on the non-default `previewBeamTowerDrift: false` control the third pass replaces the 2-hit 310 t plan.
// These rows predate the flip and pin other switches; held OFF they are byte-for-byte their pre-flip selves. The
// flip's own effect is measured by its sweeps and survey.
// ⛓ `FADE_MOVE` held OFF the same way since the ROCKLOCK + FADE flip (⚖ the user, 2026-11-22). ON, L12 leg 149's
// regression arm and leg 160's OFF control wait the keylock fade out at a refuge: hitless (no punch), 160 at 680 t.
let __heldWas;
let __fadeWas;
beforeAll(() => {
    __heldWas = __HIT_AVOID_PASS_HOLD.enabled; __HIT_AVOID_PASS_HOLD.enabled = false;
    __fadeWas = __FADE_MOVE_HOLD.enabled; __FADE_MOVE_HOLD.enabled = false;
});
afterAll(() => { __HIT_AVOID_PASS_HOLD.enabled = __heldWas; __FADE_MOVE_HOLD.enabled = __fadeWas; });

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV = globalThis.process?.env ?? {};
const levelSource = atlasLevelSource();
const BOB = 'bob@112,48';
const LANE_Y = 56;
const AIM = { x: 160, y: LANE_Y };
/** Filled from the first measured run below. */
const EXPECT_LANDED = [[12, BOB, 1]];
const key = (h) => [...h].sort().join('+') || '-';

const l6 = () => createLevelRun({
    levelSource, boot: { level: 6, x: 80, y: 48 }, noclip: false, noHazards: [], noDamage: false,
    grants: [], persistence: [], despawn: [], equips: [], pins: ['dead_frames'],
    save: { totem_parts: [], keys: [], seal_parts: [] }, rng: null, seam: { items: { hasSword: true } }, roles: ROLES,
});

/** The axis-aligned drive east along the lane, `strike` the walk's policy, capped at `cap` ticks. */
function driveLane(on, cap = 40) {
    const run = l6();
    resetAxisStrikeCounts();
    const strike = withAxisStrike(on, () => axisStrikeFor(run));
    const perTick = [];
    const pos = [];
    const advance = run.advance.bind(run);
    run.advance = (k) => {
        if (run.ticksCompleted >= cap) throw Object.assign(new Error(`AXIS sentinel: t${cap}`), { sentinel: true });
        const out = advance(k);
        pos.push({ x: run.state.x, y: run.state.y, vy: run.state.vy });
        return out;
    };
    try {
        drive(run, AIM, perTick, { until: 'arrival', tolerance: 0, maxTicks: 400, what: 'the AXIS lane',
            avoidVolumes: false, strike, axisAligned: true });
    } catch (e) {
        if (!e.sentinel) throw e;
    }
    return { run, strike, keys: perTick.map(key), pos, counts: { ...AXIS_STRIKE_COUNTS } };
}

const L12_LEG = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-axis-l12',
    'leg149-l12-request.json.gz'))).toString('utf8'));
const PUNCHER = 'puncher@416,256';
/** The regression's hits, measured (the base tree ON, the sweep's game rows): the puncher's punches in the hold. */
const L12_REGRESSED_HITS = [[375, 'punch', PUNCHER], [415, 'punch', PUNCHER]];

/** Leg 149's captured request solved as the worker does, the switch at `on`; the model's hits re-driven from the plan. */
function solveL12(on) {
    const req = restoreRequest(L12_LEG.requests[0].request);
    const { passes = ANYTIME_PASSES, source, ...tape } = req;
    const levelSource12 = levelSourceFromAtlas(source.records);
    const answer = withAxisStrike(on, () => solveAnytime({ ...tape, source, levelSource: levelSource12 }, { passes }));
    expect(answer.ok).toBe(true);
    const shadow = replayTape({ staging: tape.staging, perTick: [...tape.perTick, ...answer.plan.solution],
        levelSource: levelSource12, scratchPersistence: tape.scratchPersistence });
    return { ticks: answer.plan.solution.length, plan: JSON.stringify(answer.plan.solution.map((k) => [...k])),
        hits: shadow.ledger('playerHits').map((h) => [h.t, h.source, h.id]) };
}

/** A body of L6's room and a state beside it, for the policy's own question (`decide`), asked once. */
function sceneBeside(dx, dy, { vx = 0, vy = 0 } = {}) {
    const run = l6();
    const bodies = run.strikeBodies;
    const bob = bodies.find((b) => b.id === BOB);
    const cx = (bob.rect.x + bob.rect.right) / 2;
    const cy = (bob.rect.y + bob.rect.bottom) / 2;
    return { run, bodies, state: { ...run.state, x: cx - dx, y: cy - dy, vx, vy } };
}

describe('hammer-phase AXIS — strikes on axis-aligned walks, aimed along the walk\'s axis (`AXIS_STRIKE`)', () => {
    it('ships OFF (`SEEDLING_AXIS_STRIKE=1` turns it on in node; the page channel knows the name)', () => {
        expect(AXIS_STRIKE_DEFAULT).toBe(false);
        expect(AXIS_STRIKE.enabled).toBe(ENV.SEEDLING_AXIS_STRIKE === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_AXIS_STRIKE');
        const run = l6();
        // OFF the axis-aligned walk keeps its strike-free policy; ON it gets the axis-along row.
        expect(withAxisStrike(false, () => axisStrikeFor(run))).toBeNull();
        expect(withAxisStrike(true, () => axisStrikeFor(run))).not.toBeNull();
        expect(AXIS_STRIKE.enabled).toBe(ENV.SEEDLING_AXIS_STRIKE === '1');
    });

    it('the census tick: OFF walks the lane into the bob, ON strikes it ALONG the axis with the lane exact', () => {
        const off = driveLane(false);
        const on = driveLane(true);
        // OFF: no press, the bob's contact lands at t20.
        expect(off.strike).toBeNull();
        expect(off.keys.some((k) => k.includes('primary'))).toBe(false);
        expect(off.run.playerHits.map((h) => [h.t, h.id])).toEqual([[20, BOB]]);
        // ON: the aim at t10 is the walk's own key (`right`, the x axis), the press at t11 holds `primary` alone; the
        // knocked-back bob is struck again at t37, aimed `left` — BACK along the same axis.
        expect(on.strike.trace.filter((t) => t.decision !== 'none').map((t) => [t.tick, t.decision, t.direction ?? null]))
            .toEqual([[10, 'aim', 0], [11, 'press', null], [37, 'aim', 2], [38, 'press', null]]);
        expect([on.keys[10], on.keys[11], on.keys[37], on.keys[38]]).toEqual(['right', 'primary', 'left', 'primary']);
        expect(on.counts).toMatchObject({ policies: 1, aimed: 2, pressed: 2 });
        // the kill's first hit is game-modelled: `enemyHit` lands on the bob at t12, and the player is not hit by t40.
        expect(on.run.chaserPressHits.filter((h) => h.landed).map((h) => [h.t, h.id, h.hits])).toEqual(EXPECT_LANDED);
        expect(on.run.playerHits).toEqual([]);
        // the lane: y is the lane's on every tick of both arms (no y velocity ever). ON, x also stays on the walk's
        // 0.05 grid for all 40 ticks; OFF leaves it at t20, the bob's contact knockback (dx −2.998).
        for (const arm of [off, on]) {
            expect(arm.pos.length).toBe(40);
            expect(arm.pos.every((p) => p.y === LANE_Y && p.vy === 0)).toBe(true);
        }
        const onGrid = (p) => Math.abs(p.x * 20 - Math.round(p.x * 20)) < 1e-9;
        expect(on.pos.every(onGrid)).toBe(true);
        expect(off.pos.findIndex((p) => !onGrid(p))).toBe(19);
        // ⚖ 30(c): the preview of the same walk with the same row spends the same keys, the strike included.
        const pv = previewWalk(l6(), [AIM], 0, { strike: withAxisStrike(true, () => axisStrikeFor(l6())), axisAligned: true });
        expect(pv.samples.slice(0, 19).map((x) => key(x.held ?? new Set()))).toEqual(on.keys.slice(0, 19));
    });

    it('a body reachable only OFF the walk\'s axis is not aimed at (the plain policy would aim across the lane)', () => {
        // moving east (the x axis), the bob 14 px BELOW: in reach, facing DOWN.
        const moving = sceneBeside(0, 14, { vx: 1 });
        const plain = strikePolicyFor(moving.run).decide(moving.state, moving.bodies, 0, new Set(['right']));
        expect(plain.decision).toBe('aim');
        expect([...plain.held]).toEqual(['down']);
        const along = strikePolicyFor(moving.run, { axisAlong: true })
            .decide(moving.state, moving.bodies, 0, new Set(['right']));
        expect(along.decision).toBe('none');
        expect([...along.held]).toEqual(['right']);
        // at rest, the walk's own key names the axis: the same.
        const rest = sceneBeside(0, 14);
        expect(strikePolicyFor(rest.run, { axisAlong: true }).decide(rest.state, rest.bodies, 0, new Set(['right'])).decision)
            .toBe('none');
        // …and the same body AHEAD on that axis is aimed at, with the walk's own key.
        const ahead = sceneBeside(14, 0, { vx: 1 });
        const hit = strikePolicyFor(ahead.run, { axisAlong: true }).decide(ahead.state, ahead.bodies, 0, new Set(['right']));
        expect(hit.decision).toBe('aim');
        expect([...hit.held]).toEqual(['right']);
        // no single axis (at rest, a two-axis or an empty held set; a diagonal velocity): nothing is offered.
        expect(walkAxisOf({ vx: 0, vy: 0 }, new Set(['right', 'down']))).toBeNull();
        expect(walkAxisOf({ vx: 0, vy: 0 }, new Set())).toBeNull();
        expect(walkAxisOf({ vx: 0.5, vy: -0.5 }, new Set(['right']))).toBeNull();
        expect(walkAxisOf({ vx: 0, vy: 0.4 }, new Set(['right']))).toBe('y');
        const corner = sceneBeside(14, 0);
        expect(strikePolicyFor(corner.run, { axisAlong: true })
            .decide(corner.state, corner.bodies, 0, new Set(['right', 'down'])).decision).toBe('none');
    });

    it('a non-axis walk is OFF\'s, switch or no switch (the drive and a solve)', () => {
        const walk = (on) => {
            const run = l6();
            const perTick = [];
            withAxisStrike(on, () => drive(run, { x: 128, y: 56 }, perTick, { until: 'arrival', tolerance: DEFAULT_TOLERANCE,
                maxTicks: 200, what: 'the non-axis walk', avoidVolumes: false, strike: strikePolicyFor(run) }));
            return perTick.map(key);
        };
        const offKeys = walk(false);
        expect(offKeys.some((k) => k.includes('primary'))).toBe(true);
        expect(walk(true)).toEqual(offKeys);
        // a whole segment with no axis-aligned walk: ON builds no axis-along policy and answers OFF's keys.
        const raw = readFileSync(join(HERE, 'fixtures', 'tapes', 'r9-l6-bob-press.json'), 'utf8');
        const exit = levelSource(6).entities.find((x) => x.type === 'teleporter');
        const solve = (on) => withAxisStrike(on, () => {
            resetAxisStrikeCounts();
            const staging = solveStaging(stagingFromTape(parseTape(raw)));
            const run = createRunForStaging(staging, levelSource);
            return solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { x: exit.x, y: exit.y } }], name: 'axis-l6',
                boot: staging.boot, dashMode: 'all' }).perTick.map(key);
        });
        const segOff = solve(false);
        const segOn = solve(true);
        expect(segOn).toEqual(segOff);
        expect(AXIS_STRIKE_COUNTS.policies).toBe(0);
    });

    it('AXIS-L12HITS: the clear-tag keylock stance walk is certified with its hold (`axisClearTagStand`)', () => {
        // L12's own lock (its key line `{x0: 418, x1: 427, y: 257}`) and the clear-tag resolution's hold, as measured.
        const run = createLevelRun({
            levelSource, boot: { level: 12, x: 376, y: 264 }, noclip: false, noHazards: [], noDamage: false,
            grants: [], persistence: [], despawn: [], equips: [], pins: ['dead_frames'],
            save: { totem_parts: [], keys: [], seal_parts: [] }, rng: null, seam: { items: { hasSword: true } }, roles: ROLES,
        });
        const resolved = { lock: 'bosslock@416,240', hold: { ticks: 110 }, target: { x: 416, y: 240 },
            stance: { x: 424, y: 264 } };
        // ON, a keylock: the walk is handed the hold as its tail (`keylockStandWalk`'s `stand`), standing 110 ticks.
        const on = withAxisStrike(true, () => axisClearTagStand(run, 'keylock', resolved));
        expect(on.stand?.ticks).toBe(110);
        expect(typeof on.stand.keys).toBe('function');
        // OFF, another verb, or the tail's own instrument off: nothing is handed to the walk (OFF byte-identical).
        expect(withAxisStrike(false, () => axisClearTagStand(run, 'keylock', resolved))).toEqual({});
        expect(withAxisStrike(true, () => axisClearTagStand(run, 'kill', resolved))).toEqual({});
        expect(withKeylockWaitPriced(false, () => withAxisStrike(true,
            () => axisClearTagStand(run, 'keylock', resolved)))).toEqual({});
        expect(KEYLOCK_WAIT_PRICED.enabled).toBe(ENV.SEEDLING_KEYLOCK_WAIT_PRICED !== '0');
    });

    it('AXIS-L12HITS: L12 leg 149 ON takes 0 hits and answers OFF\'s plan; without the hold\'s tail it is punched', () => {
        const off = solveL12(false);
        expect(off.hits).toEqual([]);
        expect(off.ticks).toBe(444);
        const on = solveL12(true);
        expect(on.hits).toEqual([]);
        expect(on.ticks).toBe(off.ticks);
        expect(on.plan).toBe(off.plan);
        // the non-vacuity arm: ON with the stance walk's hold unpriced is the regression, at its measured ticks.
        const regressed = withKeylockWaitPriced(false, () => solveL12(true));
        expect(regressed.hits).toEqual(L12_REGRESSED_HITS);
        expect(regressed.ticks).toBe(430);
    }, 120_000);

    /**
     * ⛓⛓ AXISON (⚖ the user queued it on 2026-11-02, from the ON sweep 41477361069 vs 41477345657): the two movers the
     * brief named as AXIS's regressions, pinned by WHICH HALF OF THE SWITCH moves them. Both requests are the page's own
     * (main `31ce3077`), cut to the levels the solve reads (cut and uncut answer byte-identically, the report's
     * `i/cut-vs-uncut.txt`). The axis strikes alone (the clear-tag stand withheld with its own instrument,
     * `KEYLOCK_WAIT_PRICED` off, as row 6 does) build NO axis-along policy on either leg and answer OFF's plan byte for
     * byte. The L95 refusal ON is the clear-tag stand's (`axisClearTagStand`, CLEARTAG-STAND's slice), so this row does
     * not pin ON at the defaults there; the L105 hits are `flyer@192,16`'s drops at an arrival seam (6224) where OFF
     * takes them too.
     */
    it('AXISON: on L95 flag 4 and L105 the axis strikes alone build no policy and answer OFF\'s plan', () => {
        const solveFixture = (name, on, kwp = true) => {
            const leg = JSON.parse(gunzipSync(readFileSync(join(HERE, 'fixtures', 'hammer-axison', name))).toString('utf8'));
            const req = restoreRequest(leg.requests[0].request);
            const { passes = ANYTIME_PASSES, source, ...tape } = req;
            const ls = levelSourceFromAtlas(source.records);
            resetAxisStrikeCounts();
            const answer = withDashWindowRefill(false, () => withKeylockWaitPriced(kwp, () => withAxisStrike(on,
                () => solveAnytime({ ...tape, source, levelSource: ls }, { passes }))));
            const policies = AXIS_STRIKE_COUNTS.policies;
            if (!answer.ok) return { ok: false, kind: answer.kind, policies };
            const shadow = replayTape({ staging: tape.staging, perTick: [...tape.perTick, ...answer.plan.solution],
                levelSource: ls, scratchPersistence: tape.scratchPersistence });
            return { ok: true, ticks: answer.plan.solution.length, policies,
                plan: JSON.stringify(answer.plan.solution.map((k) => [...k])),
                hits: shadow.ledger('playerHits').map((h) => [h.t, h.source, h.id]) };
        };
        // L95 → L12 flag 4 (leg 160): OFF passes, punched twice in the keylock's hold (the gap AXIS-L12HITS named).
        const l95 = 'leg160-l12-request.json.gz';
        const off = solveFixture(l95, false);
        expect(off.ok).toBe(true);
        expect(off.ticks).toBe(632);
        expect(off.hits).toEqual([[575, 'punch', PUNCHER], [615, 'punch', PUNCHER]]);
        const strikesAlone = solveFixture(l95, true, false);
        expect(strikesAlone.policies).toBe(0);
        expect(strikesAlone.plan).toBe(off.plan);
        // L105 (leg 775) at the arrival seam where the page's ON run took 2 hits: OFF takes the same two drops.
        // ⛓ fidelity L105 (wave 37b; re-pin SIGNED by seedling-hammer-phase-planning-3, 2026-11-05): that 310-t plan is
        // the preview's frozen-BeamTower gap (it ends in L104, the second drop kills). Pinned under
        // `previewBeamTowerDrift: false` as the control; the sibling arm below is the shipped default.
        const l105 = 'leg775-l105-seam6224-request.json.gz';
        const FLYER = 'flyer@192,16';
        withContactFidelity({ previewBeamTowerDrift: false }, () => {
            const off105 = solveFixture(l105, false);
            expect(off105.ticks).toBe(310);
            expect(off105.hits).toEqual([[283, 'drop', FLYER], [303, 'drop', FLYER]]);
            const on105 = solveFixture(l105, true);
            expect(on105.policies).toBe(0);
            expect(on105.plan).toBe(off105.plan);
            expect(on105.hits).toEqual(off105.hits);
        });
        // ON (the shipped default since the W37b flip): the preview steps the tower's drift; hitless, and the axis
        // strikes alone still build no policy and answer OFF's plan.
        withContactFidelity({ previewBeamTowerDrift: true }, () => {
            const off105 = solveFixture(l105, false);
            expect(off105.ticks).toBe(423);
            expect(off105.hits).toEqual([]);
            const on105 = solveFixture(l105, true);
            expect(on105.policies).toBe(0);
            expect(on105.plan).toBe(off105.plan);
            expect(on105.hits).toEqual([]);
        });
    }, 240_000);
});

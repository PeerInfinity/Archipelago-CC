/**
 * The composites probe's D legs (`probe-seedling-wasm-arrival-composites.mjs`), held to the MODEL in node.
 *
 * Fidelity STEPOFF2 made the latched step-off sub-pixel: the five latched D legs went from 32–33 t (a walk to
 * a cell centre and back) to 12–13 t. The probe pins each leg's plan length (`ticks` ± `PLAN_TICKS_TOLERANCE`)
 * on the game; this file pins those numbers to the solver's own plan from the same boot (the JS page's
 * `new Game(level, x, y)`, as `wasmArrivalComposite.test.js` boots its arrivals), EXACTLY — so a pin cannot
 * drift loose (back to 33) while the probe still passes, and a solver regression to the ring walk reds here
 * before any box run.
 *
 * Also the D leg STEPOFF2 opened: L3's pocket with the Sword — `break` (a record before the reach-exit one),
 * `step-off`, `walk` — and its plan ships as a wasm tape (`shippedTape`) whose own rows replay to L11.
 *
 *   mutant: a D leg's `ticks` loosened back to 33 -> 'every latched D leg …' reds (that leg)
 *
 * And the X session's L88 legs (`declined`): fidelity TERRAIN's live drill (`drillLive`, ON since wave 6) makes the
 * solver decline them BY NAME before any plan ships — held here in node at the default switches, the OFF control
 * restores the old drill-blind plans, and `declinedHolds` (the probe's verdict) reds a silent success and a failure
 * without the solver's name.
 *
 *   mutant: `declinedHolds` without its name clause -> 'an unnamed failure reds' reds
 *
 * Wave 8 moved two more X legs, each by ONE switch (measured in node, the same way): L30's residue was the BobSoldier
 * (BOBSOLDIER W4 `bobSoldierLive`) — it now crosses ON PLAN, a 167 t `detour`, and the OFF control is the old 162 t
 * walk the game left at t54; L45's residue was the jellyfish (KILLLOCK K1 `jellyfishLive`) — the solver now declines
 * it BY NAME (the bait stance's route needs FIRE for the tree at (48,64)), and the OFF control is the old 720 t walk.
 *
 *   mutant: the L30 leg's `ticks` loosened -> 'L30 past the BobSoldier …' reds
 *   mutant: `declinedHolds` without its clause check -> 'residue L45: … the other leg's clause' reds
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LEGS, PLAN_TICKS_TOLERANCE, declinedHolds } from './probe-seedling-wasm-arrival-composites.mjs';
import { createJsRuntime } from '../../frontend/modules/seedlingDemo/jsRuntimeCore.js';
import { arrivalSolveRequest, arrivalSolverGoal } from '../../frontend/modules/seedlingDemo/wasmArrival.js';
import { createInPlaceProduceService } from '../../frontend/modules/seedlingDemo/wasmWalkTape.js';
import { createRunForStaging } from '../../frontend/modules/seedlingDemo/tapeRunner.js';
import { heldKeysAt } from '../../frontend/modules/seedlingDemo/tapeFormat.js';
import { shippedTape } from '../../frontend/modules/seedlingDemo/wasmPlayback.js';
import { indexLevels, levelSourceFromAtlas } from '../../frontend/modules/seedlingDemo/atlasSource.js';
import { withContactFidelity } from '../../frontend/modules/seedlingDemo/contactFidelity.js';
import { withKillLockBodies } from '../../frontend/modules/seedlingDemo/killLockBodies.js';
import { withDrillExitPass } from '../../frontend/modules/seedlingDemo/solverBot.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAP = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const RECORDS = indexLevels(MAP);
const SOURCE = levelSourceFromAtlas(RECORDS);
const ITEM_OF = { 'Progressive Sword': 'hasSword' };

/** The JS page's own boot at the leg's arrival, with the leg's granted items held. */
function arrival(leg) {
    const rt = createJsRuntime();
    rt.setVanilla(MAP);
    rt.queueItems((leg.grant ?? []).map((name) => ({ class: 'Main', property: ITEM_OF[name], value: true })));
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: leg.at }]);
    rt.tick();
    expect(rt.run?.level).toBe(leg.at[0]);
    return rt.session.staging;
}

/** The engine's `arrive()` solve, in place. */
function serve(leg) {
    const staging = arrival(leg);
    const mapped = arrivalSolverGoal(leg.goal, { staging, levelSource: SOURCE, record: RECORDS.get(leg.goal.level) });
    const request = arrivalSolveRequest({ staging, solverGoal: mapped.goal, levelSource: SOURCE, records: RECORDS, scratchPersistence: true });
    return { staging, result: createInPlaceProduceService().start(request).result };
}

const PINNED = LEGS.D.filter((l) => l.ticks !== undefined);

describe('composites probe D — the latched legs\' plan lengths are the solver\'s own (fidelity STEPOFF2)', () => {
    it(`the pinned set is every latched step-off leg (${PINNED.length}), with one tick of stated slack`, () => {
        expect(PINNED.map((l) => l.name)).toEqual(LEGS.D.filter((l) => l.stepOff).map((l) => l.name));
        expect(PINNED.length).toBeGreaterThan(0);
        expect(PLAN_TICKS_TOLERANCE).toBe(1);
    });
    for (const leg of PINNED) {
        it(`every latched D leg: ${leg.name} — the solver's plan is exactly the pinned ${leg.ticks} t (steps off, crosses)`, () => {
            const { result } = serve(leg);
            expect(result.ok, result.message).toBe(true);
            expect(result.plan.verbs).toEqual(['step-off', 'walk']);
            expect(result.plan.expected.at(-1).level).not.toBe(leg.goal.level);
            expect(result.plan.solution.length).toBe(leg.ticks);
        });
    }
});

describe('composites probe D — L3\'s pocket with the Sword (STEPOFF2 D3: a break record before the reach-exit)', () => {
    const leg = LEGS.D.find((l) => l.name === 'L3 pocket with the Sword');
    it('the leg is in the probe, last in its session (the Sword stays granted on the page)', () => {
        expect(leg).toMatchObject({ expect: 'cross', producer: 'solver', verbs: ['break', 'step-off', 'walk'], grant: ['Progressive Sword'] });
        expect(LEGS.D.at(-1)).toBe(leg);
    });
    it('the solver breaks the rock from the door, steps off and crosses to L11; the wasm tape of it replays to L11', () => {
        const { staging, result } = serve(leg);
        expect(result.ok, result.message).toBe(true);
        const { plan } = result;
        expect(plan.verbs).toEqual(leg.verbs);
        expect(plan.expected.at(-1)).toMatchObject({ level: 11, deaths: 0 });
        const tape = shippedTape({ staging, keys: plan.solution, name: 'composites-l3-sword' });
        const run = createRunForStaging(staging, SOURCE, { scratchPersistence: true });
        for (let t = 0; t < tape.tick_count; t += 1) run.advance(new Set(heldKeysAt(tape, t)));
        expect(run.level).toBe(11);
    });
});

describe('composites probe X — L88 declines BY NAME beside the live drill (fidelity TERRAIN W3, wave 6)', () => {
    const L88 = LEGS.X.filter((l) => l.goal.level === 88);
    // ⛓ planning-10's DRILL flip (⚖ user licence 2026-10-22): L28 crosses with its drills stepped (was the exact repeat).
    // ⛓ L88 CROSS (⚖ the maintainer 2026-11-14, SHA-bound via fidelity-20): at the stack defaults the two L88 legs cross.
    it('the X legs: L28 crosses (DRILL), L30 crosses (wave 8), L45 declines, the two L88 legs cross (DRILL_EXIT_PASS)', () => {
        expect(LEGS.X.map((l) => [l.name, l.expect])).toEqual([
            ['residue L28', 'cross'], ['L30 past the BobSoldier', 'cross'], ['residue L45', 'declined'],
            ['residue L88 a', 'cross'], ['residue L88 b', 'cross'],
        ]);
    });
    // ⛓ L88 CROSS: the stack default. Both legs cross to L87 on the solver's plan, pinned exactly (the probe holds the
    //   same ticks ± PLAN_TICKS_TOLERANCE on the game, where 43631296213 / 43639535732 witnessed 0 divergences, 0 hits).
    //   The plan bills no hit: no `forcedHits` row, and its own rows replayed on a fresh run take none.
    for (const leg of L88) {
        it(`${leg.name}: at the stack defaults the solver crosses to L87 in exactly ${leg.ticks} t, billing no hit; the replay takes none`, () => {
            expect(leg).toMatchObject({ expect: 'cross', producer: 'solver' });
            const { staging, result } = serve(leg);
            expect(result.ok, result.message).toBe(true);
            const { plan } = result;
            expect(plan.solution.length).toBe(leg.ticks);
            expect(plan.expected.at(-1)).toMatchObject({ level: 87, deaths: 0 });
            expect(plan.forcedHits ?? []).toEqual([]);
            const tape = shippedTape({ staging, keys: plan.solution, name: `composites-${leg.name.replace(/ /g, '-')}` });
            const run = createRunForStaging(staging, SOURCE, { scratchPersistence: true });
            for (let t = 0; t < tape.tick_count; t += 1) run.advance(new Set(heldKeysAt(tape, t)));
            expect(run.level).toBe(87);
            expect(run.playerHits).toEqual([]);
        });
    }
    // ⛓ hammer stack (DRILL_EXIT_PASS default ON × CORRIDORFLIP): at the stack defaults both L88 legs CROSS to L87 (verbs
    //   ["forced-hit"], 246/258 t, a fresh-run replay bills no hit — measured hammer-planning-8). ⚖ the maintainer "witness first"
    //   (via fidelity-20, 2026-11-14): until the wasm game answers that crossing, these decline rows name the drill-exit-OFF
    //   world (withDrillExitPass(false)). The witness answered 0 hits, so the stack default is the 'cross' rows above.
    for (const leg of L88) {
        // ⛓ planning-10's DRILL flip (⚖ user, 2026-10-21): with `drillMixedRooms` ON the danger map prices L88's drill
        //   as a STEPPED drill at its live box, so the refusal names it there (still a decline; OFF: the corridor wording).
        it(`${leg.name}: the solver refuses the corridor on the stepped drill (drillMixedRooms OFF: the re-planned corridor failed too); drillLive OFF plans it again`, () => {
            const { result } = withDrillExitPass(false, () => serve(leg));
            expect(result.ok).toBe(false);
            // ⛓ CORRIDORFLIP (⚖ user 2026-11-12, `corridorBodyPricing` ON): the corridor now prices the drill's live contact
            //   along the walk, so the decline names it as the forecast contact (was: a stepped drill's static box). Still a decline.
            expect(String(result.message)).toMatch(/chaser:drill@128,160 \(the drill's contact/);
            // ⛓ CORRIDORFLIP: the legacy arm and the drill-blind control name their pre-pricing world too.
            const legacy = withContactFidelity({ drillMixedRooms: false, corridorBodyPricing: false, corridorForecastMemo: false },
                () => withDrillExitPass(false, () => serve(leg).result));
            expect(legacy.ok).toBe(false);
            expect(String(legacy.message)).toMatch(/the re-planned corridor failed too/);
            // the control: the drill-blind model (the BEFORE of TERRAIN W3) still finds the old plan out to L87
            const off = withContactFidelity({ drillLive: false, corridorBodyPricing: false, corridorForecastMemo: false },
                () => withDrillExitPass(false, () => serve(leg).result));
            expect(off.ok, off.message).toBe(true);
            expect(off.plan.expected.at(-1).level).toBe(87);
        });
    }
    // ⛓ L88 CROSS: the probe's leg now expects a crossing; the verdict's own rows keep the DRILL_EXIT_PASS-OFF decline shape.
    const leg = { ...LEGS.X.find((l) => l.name === 'residue L88 a'), expect: 'declined', clause: "chaser:drill@128,160 (the drill's contact" };
    // ⛓ CORRIDORFLIP (⚖ user 2026-11-12): the live shape is CI seedling-probe 43326665248 (fidelity-flip/corridor a331ba7fba),
    //   the decline naming the drill's forecast contact (was CI 39731170050 at 479ff5678c: a stepped drill's static box).
    const named = `the solver declined ${leg.goal.name} in level 88 (refusal): solverBot(wasm-exit-88) reach-exit (32,0)->L87: `
        + 'the combat ladder is EXHAUSTED. The corridor passes through danger at (104.0,184.2) — chaser:drill@128,160 (the '
        + 'drill\'s contact: its `hitPlayer` gate fires against the player\'s start-of-tick box THIS tick (body at (104.0,184.0), '
        + 'forecast along the walk)) — …';
    const base = { answer: { ok: true, action: 'force-re-arrival' }, end: 'failed', level: 88, failed: named, legs: [{ outcome: 'failed' }] };
    // ⛓ planning-10's DRILL flip: the live shape is CI seedling-probe 39731170050 (fidelity-harvest/drill 479ff5678c).
    it('the verdict holds on the live run\'s shape (CI seedling-probe at a331ba7fba)', () => {
        expect(declinedHolds(leg, base)).toBe(true);
    });
    it('a silent success reds (crossed or done, a played plan, out of the level)', () => {
        expect(declinedHolds(leg, { ...base, end: 'crossed', failed: null, level: 87, legs: [{ outcome: 'crossed' }] })).toBe(false);
        expect(declinedHolds(leg, { ...base, end: 'done', failed: null })).toBe(false);
        expect(declinedHolds(leg, { ...base, legs: [{ outcome: 'diverged' }, { outcome: 'failed' }] })).toBe(false);
    });
    it('an unnamed failure reds (no solver name, another goal\'s name, a timeout)', () => {
        expect(declinedHolds(leg, { ...base, failed: null })).toBe(false);
        expect(declinedHolds(leg, { ...base, failed: 'the game left the plan' })).toBe(false);
        expect(declinedHolds(leg, { ...base, failed: named.replace('out_teleporter_32_0', 'out_teleporter_192_0') })).toBe(false);
        expect(declinedHolds(leg, { ...base, end: 'timeout', failed: null })).toBe(false);
    });
});

describe('composites probe X — wave 8: L30 crosses past the live BobSoldier (BOBSOLDIER W4), L45 declines beside the live jellyfish (KILLLOCK K1)', () => {
    const l30 = LEGS.X.find((l) => l.name === 'L30 past the BobSoldier');
    const l45 = LEGS.X.find((l) => l.name === 'residue L45');
    it(`L30 past the BobSoldier: the solver's plan is exactly the pinned ${l30.ticks} t detour to L31; bobSoldierLive OFF plans the old 162 t walk`, () => {
        expect(l30).toMatchObject({ expect: 'cross', producer: 'solver', verbs: ['detour'] });
        const { result } = serve(l30);
        expect(result.ok, result.message).toBe(true);
        expect(result.plan.verbs).toEqual(l30.verbs);
        expect(result.plan.solution.length).toBe(l30.ticks);
        expect(result.plan.expected.at(-1)).toMatchObject({ level: 31, deaths: 0 });
        // the control: the BobSoldier as the plain mover it was (the BEFORE of W4) — the walk the game left at t54
        const off = withContactFidelity({ bobSoldierLive: false }, () => serve(l30).result);
        expect(off.ok, off.message).toBe(true);
        expect(off.plan.verbs).toEqual(['walk']);
        expect(off.plan.solution.length).toBe(162);
    });
    it('residue L45: the solver refuses BY NAME — no jellyfish bait survives the forecast (baitForecast OFF: the route needs FIRE for the tree at (48,64)); jellyfishLive OFF plans the old 720 t walk', () => {
        // ⛓ wave-12 harvest: `baitForecast` ON by default — the BAIT rung refuses every jellyfish@224,176 stance on the
        // forecast, so the ladder is EXHAUSTED before the bait's burn is asked.
        expect(l45.clause).toBe('no bait stance for jellyfish@224,176 survives the chaser forecast');
        const { result } = serve(l45);
        expect(result.ok).toBe(false);
        expect(String(result.message)).toMatch(/^solverBot\(wasm-arrival-solve\) reach-exit \(112,0\)->L46: the combat ladder is EXHAUSTED/);
        expect(String(result.message)).toContain(l45.clause);
        // the control: `baitForecast` OFF (the BEFORE of LEASH) — the straight-line bait stance, then the FIRE refusal
        const fire = withContactFidelity({ baitForecast: false }, () => serve(l45).result);
        expect(fire.ok).toBe(false);
        expect(String(fire.message)).toMatch(/reach-exit \(112,0\)->L46 -> bait \(jellyfish@224,176\) stance -> burn: /);
        expect(String(fire.message)).toContain('burnabletree@48,64 cannot be burned by this run — this run does not hold FIRE');
        // the control: the jellyfish not a live body (the BEFORE of K1) — the walk the game left at t119
        // ⛓ fidelity wave-16 harvest: that walk parked on every ice waypoint, so the control pins `waypointSlide` OFF
        // (⚖ ON by default since 2026-10-14; ON the same control walks 307 t)
        const off = withContactFidelity({ waypointSlide: false },
            () => withKillLockBodies({ jellyfishLive: false }, () => serve(l45).result));
        expect(off.ok, off.message).toBe(true);
        expect(off.plan.solution.length).toBe(720);
        expect(off.plan.expected.at(-1).level).toBe(46);
    }, 300_000); // three solves since the wave-12 harvest (ON, the baitForecast-OFF control, the jellyfishLive-OFF control)
    const named = `the solver declined ${l45.goal.name} in level 45 (refusal): solverBot(wasm-exit-45) reach-exit (112,0)->L46: `
        + `the combat ladder is EXHAUSTED. … bait: ${l45.clause}: 111 cell(s) in its leash (160) …`;
    const base = { answer: { ok: true, action: 'force-re-arrival' }, end: 'failed', level: 45, failed: named, legs: [{ outcome: 'failed' }] };
    it('residue L45: the verdict holds on the live run\'s shape (CI seedling-probe 37648075682 at 3a0614dd81)', () => {
        expect(declinedHolds(l45, base)).toBe(true);
    });
    it('residue L45: a silent success reds (crossed or done, a played plan, out of the level)', () => {
        expect(declinedHolds(l45, { ...base, end: 'crossed', failed: null, level: 46, legs: [{ outcome: 'crossed' }] })).toBe(false);
        expect(declinedHolds(l45, { ...base, end: 'done', failed: null })).toBe(false);
        expect(declinedHolds(l45, { ...base, legs: [{ outcome: 'diverged' }, { outcome: 'failed' }] })).toBe(false);
    });
    it('residue L45: an unnamed failure reds (no solver name, the old exact repeat, another goal\'s name, the other leg\'s clause, a timeout)', () => {
        expect(declinedHolds(l45, { ...base, failed: null })).toBe(false);
        expect(declinedHolds(l45, { ...base, failed: 'the game left the plan on out_teleporter_112_0 in level 45 at the SAME tick with the SAME game row 2 times in a row' })).toBe(false);
        expect(declinedHolds(l45, { ...base, failed: named.replace('out_teleporter_112_0', 'out_teleporter_0_96') })).toBe(false);
        expect(declinedHolds(l45, { ...base, failed: named.replace(l45.clause, 'the re-planned corridor failed too') })).toBe(false);
        expect(declinedHolds(l45, { ...base, end: 'timeout', failed: null })).toBe(false);
    });
});

/**
 * ⛓ hammer-phase MODEL-LIMIT REFUSAL (joint hammer + fidelity-31; `MODEL_LIMIT_REFUSAL`, OFF) — an honest `levelRun`
 * "cannot place / cannot model" limit ends a solve REFUSED with its reason, not `threw`.
 *
 * The defect (the user's browser run, solve #149, `js-runtime-L63-exit`): "levelRun: a WandShot in level 63 would
 * collide with 5 Enemy-typed bod(ies) this run cannot place: …" ended `threw — final`, refusals `error 1`.
 *
 * Rows (witnesses: `fixtures/model-limit-evidence/witness-legs.json`, two seed-1 divergence-sweep legs by KEY):
 *   - A: the #149 shape — L63, `wandShotTrapBodies` PINNED false, a wand press in the solve. OFF → outcome `threw`,
 *     kind `error`; ON → `refused`, kind `model-limit`, the obstacle carrying the class's fields, the words verbatim.
 *   - B: the same path on a body class NO wand key models — L40's IceTurret (the census: L40 and L98 hold one), whose
 *     update order beside a WandShot `levelRun` does not hold — with `wandShotTrapBodies` AND `wandShotEnemyBodies` ON,
 *     so the path stays covered after fidelity's flips.
 *   - C: a `ModelLimit` is a `levelRun` throw of the right class with the unchanged message; the converted set, read
 *     off the source.
 *   - the switch: default OFF, its env name in the solver's table; the can-cross verdict stays `model-refused`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { levelSourceFromAtlas } from './atlasSource.js';
import { atlasLevelSource } from './levelSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { liveOf, replayTape, settleSolve, solveFromTape } from './jsRuntimeSolver.js';
import { ModelLimit } from './modelLimit.js';
import { buildArrivalStaging, classifyError } from './seedlingCanCross.js';
import { patchedMapDocument } from './seedlingSetPatches.js';
import { withSolveProgress } from './solveProgress.js';
import { MODEL_LIMIT_REFUSAL, MODEL_LIMIT_REFUSAL_DEFAULT, SolverRefusal, withModelLimitRefusal } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging } from './tapeRunner.js';
import { withWalkBladeArm } from './walkBladeArm.js';
import { kindTotals } from '../flashPanel/seedlingSolveProgress.js';
import { wandTrapTape } from '../../../scripts/procgen/probe-seedling-wandtrapbodies.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(
    join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'))));
const WITNESS = JSON.parse(readFileSync(join(HERE, 'fixtures', 'model-limit-evidence', 'witness-legs.json'), 'utf8'));

const UNBOXED_TAIL = '`WandShot`\'s ctor pushes "Enemy" onto its own solids, so a live enemy '
    + 'STOPS a shot — and a live enemy is invisible to `collidesSolid`, which '
    + 'only sees the ones something has flipped to "Solid". Reporting rather '
    + 'than flying through: a shot that passed through a body would report a '
    + 'clean corridor that does not exist.';
const unboxed = (level, bodies) => `levelRun: a WandShot in level ${level} would collide with ${bodies.length} `
    + `Enemy-typed bod(ies) this run cannot place: ${bodies.join(', ')}. ${UNBOXED_TAIL}`;
const L63_BODIES = ['grenade@128,128', 'darktrap@64,96', 'darktrap@80,64', 'darktrap@32,272', 'darktrap@128,272'];

/** The witness row's staging (the leg's arrival, its inventory + the Wand in slot 2, #149's seamTime). */
const stagingOf = (row) => solveStaging(buildArrivalStaging({ level: row.level, arrival: row.arrival,
    inventory: row.inventory, primary: row.primary, time: row.time, levelSource: SOURCE }).staging);

/**
 * Solve the row under the progress hook: `{answer, err, done}` (`done` = the last snapshot, the segment's outcome).
 * ⛓ BEFORE pin: recorded with WALK_BLADE_ARM OFF (ON by default since the WBA-arm flip). ON, the walk selects the held
 * sword at t0, no wand is pressed and both witnesses SOLVE hitless (A 227 t, B 5 t), so the limit is not reached.
 */
function solveRow(row, on) {
    const staging = stagingOf(row);
    let done = null;
    let err = null;
    const answer = withWalkBladeArm(false, () => withContactFidelity(row.contactFidelity, () => withModelLimitRefusal(on, () => withSolveProgress(
        (site, peek) => { if (site === 'done') done = peek(); },
        () => settleSolve(() => {
            const shadow = replayTape({ staging, perTick: [], levelSource: SOURCE });
            try {
                return solveFromTape({ staging, perTick: [], live: liveOf(shadow), levelSource: SOURCE,
                    solverGoal: row.goal, name: `model-limit-${row.level}` });
            } catch (e) {
                err = e;
                throw e;
            }
        }), { pass: 'full' }))));
    return { answer, err, done };
}

const totalsOf = (snap) => Object.fromEntries(kindTotals(snap.tree).rows);

describe('hammer-phase MODEL-LIMIT REFUSAL — the switch', () => {
    it('ships OFF; its env name is in the solver\'s table', () => {
        expect(MODEL_LIMIT_REFUSAL_DEFAULT).toBe(false);
        expect(MODEL_LIMIT_REFUSAL.enabled).toBe(globalThis.process?.env?.SEEDLING_MODEL_LIMIT_REFUSAL === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_MODEL_LIMIT_REFUSAL');
    });
});

describe('hammer-phase MODEL-LIMIT REFUSAL — row A: the #149 shape (L63, `wandShotTrapBodies` pinned false)', () => {
    const row = WITNESS.rows.A;

    it('the staging holds the Wand as the primary weapon (the press that meets the limit is the solve\'s own)', () => {
        const run = createRunForStaging(stagingOf(row), SOURCE);
        expect(run.level).toBe(63);
        expect(run.progress('primaryWeapon')).toBe('wand');
    });

    it('OFF: the solve THROWS the plain limit — outcome `threw`, kind `error` (today)', () => {
        const { answer, err, done } = solveRow(row, false);
        expect(err).toBeInstanceOf(ModelLimit);
        expect(err).not.toBeInstanceOf(SolverRefusal);
        expect(err.message).toBe(unboxed(63, L63_BODIES));
        expect(done.segment.outcome).toBe('threw');
        expect(totalsOf(done)).toEqual(row.measured.off.kindTotals);
        expect(done.lastWhy.kind).toBe('error');
        expect(done.lastWhy.name).toBe(row.measured.off.lastWhyName);
        expect(answer).toEqual({ ok: false, kind: 'refusal', message: unboxed(63, L63_BODIES) });
    }, 120000);

    it('ON: REFUSED with the model-limit reason — outcome `refused`, kind `model-limit`, the class\'s fields', () => {
        const { answer, err, done } = solveRow(row, true);
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(err.message).toBe(unboxed(63, L63_BODIES));
        expect(err.cause).toBeInstanceOf(ModelLimit);
        expect(err.byName).toEqual({ name: 'ModelLimit', code: null });
        expect(err.obstacle).toEqual(row.measured.on.obstacle);
        expect(done.segment.outcome).toBe('refused');
        // one throw, one rejection: the root and every frame it unwound through read the same kind
        expect(totalsOf(done)).toEqual(row.measured.on.kindTotals);
        expect(done.lastWhy.kind).toBe('model-limit');
        expect(done.lastWhy.name).toBe('SolverRefusal');
        expect(answer).toEqual({ ok: false, kind: 'refusal', message: unboxed(63, L63_BODIES),
            obstacle: row.measured.on.obstacle });
        // the can-cross oracle keeps the verdict it gave the plain throw
        expect(classifyError(err)).toEqual({ verdict: 'model-refused', cause: { kind: 'model', basis: 'field',
            name: 'ModelLimit', limit: 'wandshot-unboxed-bodies' } });
        expect(classifyError(err.cause).verdict).toBe('model-refused');
    }, 120000);
});

describe('hammer-phase MODEL-LIMIT REFUSAL — row B: a body class NO key models (L40\'s IceTurret beside a WandShot)', () => {
    const row = WITNESS.rows.B;
    const ICE = 'levelRun: level 40 holds an IceTurret and a WandShot at once. Both projectile families are added at RUN '
        + 'TIME and `World.addUpdate` prepends, so their relative update order is the ADD order — which this file models '
        + 'as "wand shots first" on the grounds that no room has both. This room does.';

    it('with `wandShotTrapBodies` AND `wandShotEnemyBodies` ON, OFF throws and ON refuses with the limit', () => {
        const off = solveRow(row, false);
        expect(off.err).toBeInstanceOf(ModelLimit);
        expect({ limit: off.err.limit, level: off.err.level, bodies: off.err.bodies })
            .toEqual({ limit: 'wandshot-iceturret-order', level: 40, bodies: ['iceturret@472,400'] });
        expect(off.err.message).toBe(ICE);
        expect(off.done.segment.outcome).toBe('threw');
        expect(off.done.lastWhy.kind).toBe('error');

        const on = solveRow(row, true);
        expect(on.err).toBeInstanceOf(SolverRefusal);
        expect(on.err.message).toBe(ICE);
        expect(on.err.obstacle).toEqual({ kind: 'model-limit', limit: 'wandshot-iceturret-order', level: 40,
            bodies: ['iceturret@472,400'] });
        expect(on.done.segment.outcome).toBe('refused');
        expect(on.done.lastWhy.kind).toBe('model-limit');
        expect(totalsOf(on.done)['model-limit']).toBe(1);
        expect(totalsOf(on.done).error).toBeUndefined();
    }, 120000);
});

describe('hammer-phase MODEL-LIMIT REFUSAL — row C: `levelRun` throws the class, words unchanged', () => {
    /** Play the fidelity WANDTRAPBODIES L63 press tape to its throw. */
    const press = (over) => withContactFidelity(over, () => {
        const tape = parseTape(JSON.stringify({ ...wandTrapTape('a-live'), boot: { level: 63, x: 24, y: 104 }, tick_count: 20 }));
        const run = createRunForStaging({ ...tape, equips: tape.equips ?? [] }, atlasLevelSource());
        try {
            for (let i = 0; i < tape.tick_count; i += 1) {
                run.advance(new Set(tape.inputs.filter((sp) => sp.from <= i && i < sp.to).map((sp) => sp.key)));
            }
            return null;
        } catch (e) {
            return e;
        }
    });

    it('the L63 press with `wandShotTrapBodies` OFF: a `ModelLimit` (an `Error`), its fields, the shipped words', () => {
        const e = press({ wandShotTrapBodies: false });
        expect(e).toBeInstanceOf(ModelLimit);
        expect(e).toBeInstanceOf(Error);
        expect(e.name).toBe('ModelLimit');
        expect({ limit: e.limit, level: e.level, bodies: e.bodies })
            .toEqual({ limit: 'wandshot-unboxed-bodies', level: 63, bodies: L63_BODIES });
        expect(e.message).toBe(unboxed(63, L63_BODIES));
        // the switch is the solver's: the model throws the same object either way
        const on = withModelLimitRefusal(true, () => press({ wandShotTrapBodies: false }));
        expect(on).toBeInstanceOf(ModelLimit);
        expect(on.refusalByName).toBeUndefined();
    });

    it('the converted set, read off the source: eight WandShot-family limits, LAVATONGUE\'s two and FIREWAND\'s two, each with its own id', () => {
        const src = readFileSync(join(HERE, 'levelRun.js'), 'utf8');
        expect((src.match(/throw new ModelLimit\(/g) ?? []).length).toBe(12);
        expect([...src.matchAll(/limit: '([a-z-]+)'/g)].map((m) => m[1])).toEqual([
            'wandshot-lavaboss-solid', 'wandshot-unboxed-bodies', 'wandshot-iceturret-order', 'wandshot-enemy-order',
            'wandshot-trap-order', 'lavatrap-takes-falling-player', 'lavatrap-freeze-while-holding', 'wandshot-no-damage-row', 'wandshot-wallflyer-unchecked', 'wandshot-kill-unplaced',
            'firewand-early-shot', 'firewand-fire-on-enemy',
        ]);
    });
});

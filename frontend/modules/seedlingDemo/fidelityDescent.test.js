/**
 * seedling fidelity DESCENT — a fall's descent FIRES a live door it crosses,
 * held to the GAME (`fixtures/descent-oracle.json`, recorded by
 * `scripts/procgen/probe-seedling-descent.mjs --record`, p4f headless).
 *
 * The tapes are `fidelityDescent.DESCENT_TAPES`, the ones the probe played; the
 * worlds are the built-in map and the delivered set's probe variants
 * (`DESCENT_VARIANTS`, mounted the way the game page mounts them). Each row reads
 * what the GAME did from the oracle; the D1 rows pin the game's rule, clause by
 * clause.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import {
    DESCENT_ARMS, DESCENT_TAPES, L110_ARRIVAL, builtInMap, censusFallsOntoDoors, descentSet,
    descentSolverArm, descentWorld,
} from './fidelityDescent.js';
import { runTape } from './tapeRunner.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ORACLE = JSON.parse(readFileSync(join(ROOT,
    'frontend/modules/seedlingDemo/fixtures/descent-oracle.json'), 'utf8'));

/** The game's arm, by tape and world. */
const game = (tape, world) => {
    const arm = ORACLE.arms.find((a) => a.tape === tape && a.world === world);
    if (!arm) throw new Error(`descent-oracle: no arm ${tape}/${world}`);
    return arm;
};
/** The arm's tape, built on its own world (the solver's plan reads it). */
const tapeFor = (tape, world) => DESCENT_TAPES[tape](descentWorld(ROOT, world).levelSource);
/** The model's stream as the oracle stores it (`[t, x, y, level]`), or its refusal. */
const model = (tape, world) => {
    try {
        const out = runTape(tapeFor(tape, world), { levelSource: descentWorld(ROOT, world).levelSource });
        return { ticks: out.ticks.map((o) => [o.t, o.x, o.y, o.level]), refused: null };
    } catch (e) {
        return { ticks: null, refused: e.message.split('\n')[0] };
    }
};
const levels = (arm) => arm.transitions.map((t) => [t.from, t.to]);
const at = (arm, t) => arm.ticks.find((r) => r[0] === t);

describe('the oracle is a recording of THESE worlds', () => {
    it('every arm ran its tape to the end on the game, on the set it asked for', () => {
        expect(ORACLE.arms.map((a) => [a.tape, a.world])).toEqual(DESCENT_ARMS.map(([t, w]) => [t, w]));
        for (const arm of ORACLE.arms) {
            expect(arm.error, `${arm.tape}/${arm.world}`).toBe('');
            expect(arm.observations, `${arm.tape}/${arm.world}`).toBe(tapeFor(arm.tape, arm.world).tick_count + 1);
            if (arm.world === 'builtin') expect(arm.mounted).toBeNull();
            else {
                expect(arm.mounted.active).toBe(ORACLE.variant_set_ids[arm.world]);
                expect(descentWorld(ROOT, arm.world).set.set_id, arm.world).toBe(ORACLE.variant_set_ids[arm.world]);
            }
        }
    });
});

describe('D1 — the game\'s rule, clause by clause (GAME)', () => {
    it('L110\'s pit (built-in map): the descent fires L0\'s stairsdown@256,272 → L2 (48,32), 39 ticks into it', () => {
        const b = game('fall', 'builtin');
        expect(levels(b)).toEqual([[110, 0], [0, 2]]);
        // the arrival is the ceiling drop: the ctor tile's centre (264,280), 83 px up
        expect(b.transitions[0]).toMatchObject({ t: 27, at: { x: 264, y: 197 } });
        // the door's own target, ON THE GROUND: playerx/playery (48,32) + the half tile
        expect(b.transitions[1]).toMatchObject({ t: 66, at: { x: 56, y: 40 } });
        expect(b.final).toEqual({ t: 150, x: 56, y: 40, level: 2 });
    });

    it('the delivered set (⚖ the maintainer 2027-01-01): the fall crosses no door and lands two tiles north of the stairs; `down` walks in', () => {
        const still = game('fall', 'delivered');
        expect(levels(still)).toEqual([[110, 0]]);
        expect(still.final).toEqual({ t: 150, x: 264, y: 248, level: 0 });
        const walk = game('fallWalk', 'delivered');
        expect(levels(walk)).toEqual([[110, 0], [0, 2]]);
        // landed and still before the key goes down at t130
        expect(at(walk, 110)).toEqual([110, 264, 248, 0]);
        expect(at(walk, 130)).toEqual([130, 264, 248, 0]);
        expect(walk.transitions[1].at).toEqual({ x: 56, y: 40 });
    });

    it('the descent is ballistic y at a frozen x — the player cannot act (`left` held through it changes nothing until L2)', () => {
        const act = game('fallAct', 'builtin');
        const still = game('fall', 'builtin');
        expect(levels(act)).toEqual(levels(still));
        expect(act.transitions.map((t) => t.t)).toEqual([27, 66]);
        // every observation up to the door's swap is identical: the fall-out and the descent ignore `left`
        expect(act.ticks.filter((r) => r[0] < 66)).toEqual(still.ticks.filter((r) => r[0] < 66));
        expect(new Set(act.ticks.filter((r) => r[0] >= 27 && r[0] < 66).map((r) => r[1]))).toEqual(new Set([264]));
        // ... and in L2 the held key is live again
        expect(act.final.level).toBe(2);
        expect(act.final.x).toBeLessThan(56);
    });

    it('a door the descent crosses FROM ABOVE fires (approved repoint: L2\'s stairsup@48,16 → L0)', () => {
        const a = game('fall', 'delivered:approved');
        expect(levels(a)).toEqual([[110, 2], [2, 0]]);
        expect(a.transitions[0]).toMatchObject({ t: 27, at: { x: 56, y: -43 } });
        expect(a.transitions[1]).toMatchObject({ t: 61, at: { x: 264, y: 264 } });
    });

    it('THE LATCH: the arrival frame\'s `Teleporter.check()` sees the CTOR position, not the dropped one', () => {
        // L2 (48,96): the landing tile is ON teleporter@48,96 (→ L3); the drop is ON stairsup@48,16 (→ L0).
        const p = game('fall', 'delivered:latch-probe');
        expect(at(p, 27)).toEqual([27, 56, 21, 2]);           // the drop: 104 − 83
        // the stairs under the drop were NOT latched: they fire on the very first update
        expect(levels(p)).toEqual([[110, 2], [2, 0]]);
        expect(p.transitions[1]).toMatchObject({ t: 28, at: { x: 264, y: 264 } });
        // (latched at the dropped position, the stairs would have released and the
        // lower teleporter — latched instead at the ctor — would never have been reached)
    });
});

describe('D2 — the model: a descent FIRES the live door it crosses (MODEL = GAME)', () => {
    it('every arm: the model\'s stream is the game\'s, row for row (0 px)', () => {
        for (const [tape, world] of DESCENT_ARMS) {
            const m = model(tape, world);
            expect(m.refused, `${tape}/${world}`).toBeNull();
            expect(m.ticks, `${tape}/${world}`).toEqual(game(tape, world).ticks);
        }
    });

    it('THE CENSUS: of every pit that falls (39 pit/ctor pairs, 12 levels), ONLY L110\'s lands under a door, and the delivered set has none', () => {
        const row = {
            from: 110, pit: { x: 64, y: 64 }, to: 0, ctor: { x: 256, y: 272 },
            latched: ['stairs@256,272'],
            fires: { t: 39, door: 'stairs@256,272', to: 2, arrival: { x: 56, y: 40 } },
            deactivated: [],
        };
        const builtIn = censusFallsOntoDoors(builtInMap(ROOT).levels);
        expect(builtIn).toEqual({ pitCtors: 39, levelsWithPits: 12, rows: [row], skipped: [] });
        expect(censusFallsOntoDoors(descentSet(ROOT, 'table').records)).toEqual({ ...builtIn, rows: [] });
        // and the census's descent is the game's: t39 into the descent is the oracle's t66 − t27
        const b = game('fall', 'builtin');
        expect(b.transitions[1].t - b.transitions[0].t).toBe(row.fires.t);
    });
});

describe('D3 — the solver: `reach-pit` plans the fall and reports where the run ENDS', () => {
    it('L110\'s arrival → its only pit: the run ends in L2 (48,32) via L0\'s stairs, named in `chained`', () => {
        const { out, ends } = descentSolverArm();
        expect(out.transitions.map((t) => [t.from_level, t.to_level])).toEqual([[110, 0], [0, 2]]);
        expect(ends).toEqual({ level: 2, x: 56, y: 40 });
        // `to` stays the control's level; `chained` is present only because a door fired in the coast
        expect(out.records).toEqual([{
            goal: 'reach-pit', to: 0, t: 194, coast: 39,
            chained: { via: [{ t: 233, from_level: 0, to_level: 2 }], ends: { level: 2, x: 56, y: 40 } },
        }]);
    });

    it('GAME plays the solver\'s plan: L110 (48,112) → L0 t194 → L2 (56,40) t233 — MODEL = GAME', () => {
        const g = game('solver', 'builtin');
        expect(g.ticks[0]).toEqual([0, L110_ARRIVAL.x + 8, L110_ARRIVAL.y + 8, 110]);
        expect(levels(g)).toEqual([[110, 0], [0, 2]]);
        expect(g.transitions.map((t) => t.t)).toEqual([194, 233]);
        expect(g.final).toEqual({ t: 233, x: 56, y: 40, level: 2 });
        expect(g.model.worst).toBe(0);
    });

    it('on the delivered set the plan ends in L0, two tiles north of the stairs, and nothing chains', () => {
        const { out, ends } = descentSolverArm(descentWorld(ROOT, 'delivered').levelSource);
        expect(ends).toEqual({ level: 0, x: 264, y: 248 });
        expect(out.records).toHaveLength(1);
        expect(out.records[0]).not.toHaveProperty('chained');
        const g = game('solver', 'delivered');
        expect(levels(g)).toEqual([[110, 0]]);
        expect(g.final).toEqual({ t: g.observations - 1, x: 264, y: 248, level: 0 });
    });
});

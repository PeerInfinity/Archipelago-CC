/**
 * ⛓ SEEDLING FIDELITY CEILINGFALL (`CONTACT_FIDELITY.fallHoldsHitTimer`, ON) — a fall from the ceiling holds the player's
 * hit timer. ⚖ the maintainer 2026-12-23.
 *
 * `Player.update`'s fall arm (`Player.as:499-530`) runs no `hitUpdate()`, so a hit in mid-fall keeps its whole stun until
 * the first tick on the ground. Two recordings (build p4h, two fresh pages each): `l16stairs-witness/pit-fall.json`, hit
 * ON the landing tick, and `ceilingfall-witness/early-hit.json`, hit well before it (`fidelityCeilingFall.js`).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    CONTACT_FIDELITY, CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity,
} from './contactFidelity.js';
import { ceilingFallTape } from './fidelityCeilingFall.js';
import { DESCENT_TAPES, builtInLevelSource } from './fidelityDescent.js';
import { L16_STAIRS_ARMS, l16StairsTape } from './fidelityL16Stairs.js';
import { compactTicks, deliveredMap, sourceOf } from './fidelityLevelTiles.js';
import { PLAYER_DAMAGE } from './playerDamage.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { PIN_NAMES, parseTape } from './tapeFormat.js';
import { createRunForStaging, createTapeStepper } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const readJson = (...p) => JSON.parse(readFileSync(join(HERE, ...p), 'utf8'));
const SRC = sourceOf(deliveredMap(readJson('..', 'flashPanel', 'atlases', 'seedling-map.json')));
const KEY = 'fallHoldsHitTimer';
const ENV = 'SEEDLING_FALL_HOLDS_HIT_TIMER';

/** Replay `tape`: the compact rows, each tick's `{fall, hitsTimer}`, and the run. */
const replay = (tape, on, levelSource = SRC) => withContactFidelity({ [KEY]: on }, () => {
    let run = null;
    const rows = [];
    const states = [];
    const st = createTapeStepper(tape, { levelSource, onTick: (t, s, h, r) => { run = r; } });
    for (let r = st.next(); !r.done; r = st.next()) {
        rows.push(r.value.observation);
        states.push(run ? { falling: run.state.fall?.phase === 'descent', hitsTimer: run.damage.hitsTimer } : null);
    }
    return { rows: compactTicks(rows), states, run };
});
const pitFall = () => parseTape({ ...l16StairsTape(L16_STAIRS_ARMS.find((a) => a.id === 'pit-fall'), SRC), pins: [...PIN_NAMES] });
const CASES = [
    ['early-hit', () => ceilingFallTape('early-hit'), readJson('fixtures', 'ceilingfall-witness', 'early-hit.json')],
    ['pit-fall', pitFall, readJson('fixtures', 'l16stairs-witness', 'pit-fall.json')],
];
const firstDiff = (a, b) => a.findIndex((o, i) => JSON.stringify(o) !== JSON.stringify(b[i]));

describe('fidelity CEILINGFALL — the key', () => {
    it('ships ON, stands before `rockLeftMidBreak`, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(process.env[ENV] !== '0');
        expect(CONTACT_FIDELITY_KEYS.at(-11)).toBe(KEY);
        expect(typeof CONTACT_FIDELITY[KEY]).toBe('boolean');
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });
});

describe.each(CASES)('fidelity CEILINGFALL — the game, %s', (name, tapeOf, w) => {
    const tape = tapeOf();
    /** The first hit, and the last observation of the fall it landed in (the next one is on the ground). */
    const fallOf = (r) => {
        const hit = r.run.playerHits.find((h) => h.level === 17).t;
        const landed = r.rows.findIndex((o, i) => i >= hit && !r.states[i].falling);
        return { hit, landed };
    };

    it('the recording is of this tape', () => {
        expect(w.build).toBe('seedling_bot_ap_p4h');
        expect(w.tape).toMatchObject({ boot: tape.boot, inputs: tape.inputs });
    });

    it('ON the model replays the game to the last tick, and the timer stands still until the landing', () => {
        const on = replay(tape, true);
        expect(on.rows).toEqual(w.ticks);
        const { hit, landed } = fallOf(on);
        for (let i = hit; i <= landed; i += 1) expect(on.states[i].hitsTimer).toBe(PLAYER_DAMAGE.hitsTimerMax);
        expect(on.states[landed + 1].hitsTimer).toBe(PLAYER_DAMAGE.hitsTimerMax - 1);
    });

    it('OFF the model steers early, by the falling ticks left at the hit', () => {
        const on = replay(tape, true);
        const { hit, landed } = fallOf(on);
        const off = replay(tape, false);
        const at = firstDiff(w.ticks, off.rows);
        expect(at).toBe(hit + PLAYER_DAMAGE.hitsTimerMax);
        const release = on.states.findIndex((s, i) => i > hit && s.hitsTimer === 0) + 1;
        expect(release - at).toBe(landed - hit + 1);
        // the tick the game steers: the knockback is to the right and `left` is held, so the first tick x falls
        expect(w.ticks.findIndex((o, i) => i > hit && o[2] < w.ticks[i - 1][2])).toBe(release);
    });
});

describe('fidelity CEILINGFALL — what the key does not touch', () => {
    it('the two shapes differ: one hit is on the landing tick, the other earlier', () => {
        const left = CASES.map(([, tapeOf]) => {
            const r = replay(tapeOf(), true);
            const hit = r.run.playerHits.find((h) => h.level === 17).t;
            return r.rows.findIndex((o, i) => i >= hit && !r.states[i].falling) - hit;
        });
        expect(left[0]).toBeGreaterThan(1);
        expect(left[1]).toBe(0);
    });

    it('a fall with no hit is the same in both arms', () => {
        const tape = DESCENT_TAPES.fallAct();
        const src = builtInLevelSource(REPO);
        const on = replay(tape, true, src);
        expect(on.run.playerHits).toEqual([]);
        expect(on.states.some((s) => s?.falling)).toBe(true);
        expect(on.rows).toEqual(replay(tape, false, src).rows);
    });

    it('the preview stepper holds the timer as the run does', () => {
        const tape = ceilingFallTape('early-hit');
        for (const on of [true, false]) {
            withContactFidelity({ [KEY]: on }, () => {
                const run = createRunForStaging(tape, SRC);
                const heldAt = (t) => new Set(tape.inputs.filter((i) => i.from <= t && t < i.to).map((i) => i.key));
                let t = 0;
                while (!(run.state.fall?.phase === 'descent' && run.damage.hitsTimer > 0)) { run.advance(heldAt(t)); t += 1; }
                const step = run.previewStepper();
                let p = run.state;
                // up to the tick the slower arm steers, and no further (a Bob meets the live player again later)
                for (let k = 0; k < PLAYER_DAMAGE.hitsTimerMax + 14; k += 1) {
                    p = step(p, heldAt(t));
                    run.advance(heldAt(t));
                    t += 1;
                    expect([k, p.x, p.y]).toEqual([k, run.state.x, run.state.y]);
                }
            });
        }
    });
});

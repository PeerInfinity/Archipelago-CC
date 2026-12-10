/**
 * ⛓ hammer-phase WAND-CHASER — the `wand-window` rung (`SEEDLING_WAND_CHASER_WINDOW`, OFF): shoot a chaser into its
 * 30-tick harmless window (`Enemy.hit` → `hitsTimer` 30; `hitPlayer` acts only at `hitsTimer <= 0`) and walk past it.
 *
 * The request is fidelity W74's L74 r2c2 → L75 staging (`fixtures/wandchaserhit-witness/l74-*`: boot (64,64), the
 * Wand selected, goal reach-exit (16,144)). OFF the ladder is EXHAUSTED on the Bulb; ON with fidelity's model key
 * (`CONTACT_FIDELITY.wandShotChaserHit`) it solves hitless; ON with the key off it refuses by name.
 *
 * GAME witness: `fixtures/wandwindow-witness/` — the ON solutions as tapes, each played on two fresh p4h pages
 * (`game-rows.json`: finished, end L75 (72,24), 0 hits, 0 contact ticks). The rows here pin that the solver still
 * emits exactly those inputs.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { atlasLevelSource } from './levelSource.js';
import { parseTape } from './tapeFormat.js';
import { solveStaging, stagingFromTape } from './tapeRunner.js';
import { liveOf, replayTape, solveFromTape } from './jsRuntimeSolver.js';
import { withContactFidelity } from './contactFidelity.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import {
    WAND_CHASER_WINDOW, WAND_CHASER_WINDOW_COUNTS, WAND_CHASER_WINDOW_DEFAULT, resetWandChaserWindowCounts,
    withWandChaserWindow,
} from './wandChaserWindow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIDELITY = join(HERE, 'fixtures', 'wandchaserhit-witness');
const WITNESS = join(HERE, 'fixtures', 'wandwindow-witness');
const GOAL = { kind: 'reach-exit', exit: { x: 16, y: 144 } };
const KEY_ON = { wandShotChaserHit: true };
const KEY_OFF = { wandShotChaserHit: false };
const SRC = atlasLevelSource();

function request(name, equipOverride) {
    const fx = JSON.parse(readFileSync(join(FIDELITY, `${name}.json`), 'utf8'));
    const staging = solveStaging(stagingFromTape(parseTape(fx.tape)));
    const equips = new Map((equipOverride ?? fx.tape.equips ?? [{ t: 0, slot: 0 }]).map((e) => [e.t, e.slot]));
    return { staging, equips };
}

function solve(name, { on, key, equips: equipOverride }) {
    const { staging, equips } = request(name, equipOverride);
    return withContactFidelity(key, () => withWandChaserWindow(on, () => {
        resetWandChaserWindowCounts();
        const perTick = [new Set()];
        const run = replayTape({ staging, perTick, levelSource: SRC, equips, scratchPersistence: true });
        const weapon = run.progress('primaryWeapon');
        try {
            const plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource: SRC, scratchPersistence: true,
                equips, solverGoal: GOAL });
            return { weapon, plan, counts: { ...WAND_CHASER_WINDOW_COUNTS, rows: [...WAND_CHASER_WINDOW_COUNTS.rows] } };
        } catch (e) {
            return { weapon, refused: e.message, counts: { ...WAND_CHASER_WINDOW_COUNTS, rows: [...WAND_CHASER_WINDOW_COUNTS.rows] } };
        }
    }));
}

/** Tape inputs → per-tick key sets (the tape's tick 0 is the solve's prefix tick). */
function tapeKeys(name) {
    const tape = JSON.parse(readFileSync(join(WITNESS, `${name}.tape.json`), 'utf8'));
    const keys = Array.from({ length: tape.tick_count }, () => []);
    for (const i of tape.inputs) for (let t = i.from; t < i.to; t += 1) keys[t].push(i.key);
    return { tape, keys: keys.map((k) => k.sort().join('+')) };
}

describe('WAND_CHASER_WINDOW — the switch', () => {
    it('is one solver-env name, OFF by default, and the wrapper restores', () => {
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WAND_CHASER_WINDOW');
        expect(WAND_CHASER_WINDOW_DEFAULT).toBe(false);
        expect(WAND_CHASER_WINDOW.enabled).toBe(false);
        expect(withWandChaserWindow(true, () => WAND_CHASER_WINDOW.enabled)).toBe(true);
        expect(WAND_CHASER_WINDOW.enabled).toBe(false);
        expect(() => withWandChaserWindow(true, () => { throw new Error('x'); })).toThrow('x');
        expect(WAND_CHASER_WINDOW.enabled).toBe(false);
    });

    it('the family file names no level, coordinate or enemy class', () => {
        const src = readFileSync(join(HERE, 'wandChaserWindow.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        expect(src).not.toMatch(/\b(Bulb|LavaRunner|Jellyfish|bulb|lavarunner|jellyfish)\b/);
        expect(src).not.toMatch(/\blevel\s*===?\s*\d|\bL\d{2}\b/);
    });

    it('sits in the ladder after shove-hazard and before bait (one call site)', () => {
        const bot = readFileSync(join(HERE, 'solverBot.js'), 'utf8');
        expect(bot.match(/deriveWandWindowPass\(/g)).toHaveLength(1);
        const at = bot.indexOf('deriveWandWindowPass(');
        expect(bot.lastIndexOf("rung: 'shove-hazard'", at)).toBeGreaterThan(-1);
        expect(bot.indexOf('let baitWhy = null;', at)).toBeGreaterThan(at);
    });
});

describe('WAND_CHASER_WINDOW — the L74 r2c2 → L75 request', () => {
    it('OFF: refused, the ladder exhausted on the Bulb; the rung is never asked', () => {
        const r = solve('l74-wandonly-x66', { on: false, key: KEY_ON });
        expect(r.weapon).toBe('wand');
        expect(r.refused).toMatch(/the combat ladder is EXHAUSTED/);
        expect(r.refused).toMatch(/chaser:bulb@48,112/);
        expect(r.counts.asked).toBe(0);
    });

    it('ON with the model key off: refused BY NAME (the model stages no wand hit)', () => {
        const r = solve('l74-wandonly-x66', { on: true, key: KEY_OFF });
        expect(r.refused).toMatch(/wand-window: the model does not stage a wand hit on a chaser/);
    });

    it('ON with another weapon selected: refused by name (the rung plans no equip)', () => {
        const r = solve('l74-wand-noshield-x72', { on: true, key: KEY_ON, equips: [{ t: 0, slot: 0 }] });
        expect(r.weapon).not.toBe('wand');
        expect(r.refused).toMatch(new RegExp(`wand-window: the selected weapon is ${r.weapon}, not the wand`));
    });

    for (const name of ['l74-wandonly-x66', 'l74-wand-noshield-x72']) {
        it(`ON + key: ${name} solved, 104 ticks, 0 model hits, end L75 — the committed GAME tape's inputs`, () => {
            const r = solve(name, { on: true, key: KEY_ON });
            expect(r.refused).toBeUndefined();
            const { plan } = r;
            expect(plan.solution.length).toBe(104);
            expect(plan.verbs).toEqual(['wand-window']);
            expect(plan.modelHits).toEqual({ hits: 0, deaths: 0 });
            const kept = r.counts.rows.find((x) => x.kept)?.kept;
            expect(kept).toMatchObject({ branch: 29, track: 0, stance: 'centre', direction: 'down', pressAt: 29, landedAt: 38 });
            expect(r.counts.driven).toBe(1);
            const { tape, keys } = tapeKeys(name);
            expect(tape.tick_count).toBe(105);
            const solved = [[], ...plan.solution.map((s) => [...s])].map((k) => k.sort().join('+'));
            expect(solved).toEqual(keys);
            const game = JSON.parse(readFileSync(join(WITNESS, 'game-rows.json'), 'utf8')).rows[name];
            expect(game).toHaveLength(2);
            for (const g of game) expect(g).toMatchObject({ finished: true, hits: 0, contactTicks: 0, end: { level: 75 } });
        });
    }

    it('control: no Wand in the staging — the rung is refused, the request too', () => {
        const r = solve('l74-control-naked', { on: true, key: KEY_ON });
        expect(r.refused).toBeDefined();
    });
});

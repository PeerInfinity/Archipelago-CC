/**
 * ⛓⛓ hammer-phase 24:3 TENTACLE HIT (`TENTACLE_HITLESS_GRID`, ON since hammer-owl) — the Tentacled Beast's grid search
 * (`tentacleHitlessGrid.js`, `CC/docs/cloud-reports/seedling-hammer-tentacle-243.md`).
 *
 * The fight row's witness is the committed `tb-hitless-pit` staging (the route's pit arrival into L57 at (96,160)) at the
 * draw state re-measure-12/13 A1 24:3 arrived with (`rng.seed` 29896057): every one of the five variants takes a swipe
 * (1, 2, 1, 1, 2), OFF commits variant 3 and its swipe at t863 (the page's `ea358a138d43`, 1530 t), ON the grid's third
 * row opens the mouth with no hit (1473 t).
 *
 * Mutants (predicted, copy + restore): M1 drop the `rule !== 'fewest-hits'` gate → the "hitless choice is never
 * searched" row reds; M2 accept the first `ok` row whatever its hits → the fight row's ON hits red (grid row 0 takes 1);
 * M3 leave the listed variants in the grid → the grid row reds (128, not 123); M4 drop the `(params, choice)` write in
 * `execTentacleBeast` → the fight row's ON choice/hits red.
 * RUN (2026-11-28): M1 the gate row alone; M2 the fight row AND the chooser row (not predicted: its `{k: 0}` row is ok with
 * a hit); M3 the grid row AND the fight row (not predicted: a listed variant first changes which row wins); M4 the fight
 * row alone; M5 (train file) the door row.
 */
import { describe, expect, it } from 'vitest';
import { TENTACLE_BEAST_POLICY_VARIANTS } from './tentacleBeastPolicy.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import {
    TENTACLE_HITLESS_GRID, TENTACLE_HITLESS_GRID_DEFAULT, tentacleHitlessGrid, tentacleHitlessGridChoice,
    withTentacleHitlessGrid,
} from './tentacleHitlessGrid.js';
import { solveTentacleAt } from './hammerTentacleHitlessGridRows.js';
import { readFileSync } from 'node:fs';
import { atlasLevelSource } from './levelSource.js';
import { JS_RUNTIME_MODEL_CAPABILITIES, P4H_CAPABILITIES } from './modelBuild.js';
import { solveSegment } from './solverBot.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

describe('hammer-phase 24:3 TENTACLE HIT — the grid search (`TENTACLE_HITLESS_GRID`)', () => {
    it('is ON by default, a solver-env name, and `with…` restores', () => {
        expect(TENTACLE_HITLESS_GRID_DEFAULT).toBe(true);
        if (!process.env.SEEDLING_TENTACLE_HITLESS_GRID) expect(TENTACLE_HITLESS_GRID.enabled).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_TENTACLE_HITLESS_GRID');
        const was = TENTACLE_HITLESS_GRID.enabled;
        expect(withTentacleHitlessGrid(true, () => TENTACLE_HITLESS_GRID.enabled)).toBe(true);
        expect(TENTACLE_HITLESS_GRID.enabled).toBe(was);
    });

    it('the grid is the product of the variant table\'s own values, the listed variants left out', () => {
        const g = tentacleHitlessGrid();
        const axes = Object.keys(TENTACLE_BEAST_POLICY_VARIANTS[0]);
        const values = axes.map((k) => [...new Set(TENTACLE_BEAST_POLICY_VARIANTS.map((v) => v[k]))]);
        expect(g.length).toBe(values.reduce((n, v) => n * v.length, 1) - TENTACLE_BEAST_POLICY_VARIANTS.length);
        const key = (v) => axes.map((k) => v[k]).join('|');
        const listed = new Set(TENTACLE_BEAST_POLICY_VARIANTS.map(key));
        expect(g.some((v) => listed.has(key(v)))).toBe(false);
        expect(new Set(g.map(key)).size).toBe(g.length);
        for (const v of g) axes.forEach((k, i) => expect(values[i]).toContain(v[k]));
        // a toy table: 2 × 2 values, one listed → three rows, first parameter slowest
        expect(tentacleHitlessGrid([{ a: 1, b: 'x' }, { a: 2, b: 'y' }])).toEqual([{ a: 1, b: 'y' }, { a: 2, b: 'x' }]);
    });

    it('asks only ON and only after a fewest-hits choice; the first hitless row wins; the bound and a missing fork stop it', () => {
        const fewest = { rule: 'fewest-hits', variant: 3, hits: 1, tried: 5, hitless: 0 };
        const grid = [{ k: 0 }, { k: 1 }, { k: 2 }, { k: 3 }];
        const plays = (rows) => { const asked = []; return { asked, play: (p) => { asked.push(p.k); return rows[p.k]; } }; };
        const rows = [{ ok: true, hits: 1, spent: 9 }, { ok: false, hits: null, spent: 5 }, { ok: true, hits: 0, spent: 700 },
            { ok: true, hits: 0, spent: 300 }];
        let p = plays(rows);
        expect(withTentacleHitlessGrid(false, () => tentacleHitlessGridChoice(fewest, p.play, { grid }))).toBeNull();
        expect(p.asked).toEqual([]);
        p = plays(rows);
        expect(withTentacleHitlessGrid(true, () => tentacleHitlessGridChoice({ ...fewest, rule: 'hitless' }, p.play, { grid }))).toBeNull();
        expect(withTentacleHitlessGrid(true, () => tentacleHitlessGridChoice(null, p.play, { grid }))).toBeNull();
        expect(p.asked).toEqual([]);
        p = plays(rows);
        expect(withTentacleHitlessGrid(true, () => tentacleHitlessGridChoice(fewest, p.play, { grid }))).toEqual({
            params: { k: 2 }, choice: { rule: 'hitless-grid', variant: null, grid: 2, hits: 0, tried: 8, hitless: 1 },
            grid: { tried: 3, found: 2, spent: 700 } });
        expect(p.asked).toEqual([0, 1, 2]);
        p = plays(rows);
        expect(withTentacleHitlessGrid(true, () => tentacleHitlessGridChoice(fewest, p.play, { grid, maxTries: 2 }))).toBeNull();
        expect(p.asked).toEqual([0, 1]);
        expect(withTentacleHitlessGrid(true, () => tentacleHitlessGridChoice(fewest, () => null, { grid }))).toBeNull();
    });

    it('the 24:3 draw state (pit staging, seed 29896057): OFF the fewest-hits swipe at t863, ON a hitless grid row', () => {
        const off = solveTentacleAt('tb-hitless-pit', 29896057, false);
        expect(off.tried).toEqual([1, 2, 1, 1, 2]);
        expect([off.choice, off.hits, off.ticks, off.level]).toEqual([
            { rule: 'fewest-hits', variant: 3, hits: 1, tried: 5, hitless: 0 }, ['863:tentacle'], 1530, 58]);
        const on = solveTentacleAt('tb-hitless-pit', 29896057, true);
        expect(on.tried).toEqual([1, 2, 1, 1, 2]);
        expect([on.choice, on.hits, on.deaths, on.ticks, on.level]).toEqual([
            { rule: 'hitless-grid', variant: null, grid: 2, hits: 0, tried: 8, hitless: 1 }, [], 0, 1473, 58]);
    }, 120000);

    it('p4h (the default build): the same 24:3 state holds hitless variants, so OFF ships no hit and ON never asks the grid', () => {
        const caps = { capabilities: P4H_CAPABILITIES };
        const off = solveTentacleAt('tb-hitless-pit', 29896057, false, caps);
        expect(off.tried).toEqual([0, 0, 1, 0, 0]);
        expect([off.choice.rule, off.hits, off.deaths, off.level]).toEqual(['hitless', [], 0, 58]);
        const on = solveTentacleAt('tb-hitless-pit', 29896057, true, caps);
        expect([on.choice, on.ticks, on.hits]).toEqual([off.choice, off.ticks, off.hits]);
    }, 120000);

    // ⛓ hammer-owl: the JS runtime's build on the fixed patterns, from the Level 58 door after 6 idle ticks. The tape is
    // the ON plan of that start, played on the p4h game (0 hits, L58, every tick as the model's).
    it('the JS runtime at the L58 door: OFF takes a hit, ON the plan is the game-played tape, with none', () => {
        const SRC = atlasLevelSource();
        const IDLE = 6;
        const tape = parseTape(readFileSync(new URL('./fixtures/p4h-tb-plans/tb-door-grid-p4h.json', import.meta.url), 'utf8'));
        const staging = stagingFromTape({ ...tape, inputs: [], tick_count: 0 });
        const make = () => createRunForStaging(staging, SRC, { capabilities: JS_RUNTIME_MODEL_CAPABILITIES });
        const goals = [{ kind: 'clear-tag', tag: { level: 57, tag: 0 }, at: { x: 80, y: 48 }, obstacle: 'tentaclebeast@80,48' },
            { kind: 'reach-exit', exit: { x: 96, y: 64 } }];
        const solve = (on) => withTentacleHitlessGrid(on, () => {
            const run = make();
            const prefix = Array.from({ length: IDLE }, () => new Set());
            for (const k of prefix) run.advance(k);
            const out = solveSegment({ run, goals, name: 'l58-door', boot: staging.boot, prefix, forkRun: make });
            return { keys: out.perTick.map((k) => [...k].sort()), level: run.level, hits: run.ledger('playerHits').length };
        });
        const off = solve(false);
        expect([off.level, off.hits]).toEqual([58, 1]);
        const on = solve(true);
        expect([on.level, on.hits]).toEqual([58, 0]);
        expect(on.keys).toEqual(on.keys.map((_, k) => [...heldKeysAt(tape, k)].sort()));
    }, 120000);
});

/**
 * nes-maze-rom S3a/S3b: the ROM differential at S2's counts (slow tier, serial). 1,000
 * seeded moves per inventory of each world's full lattice (the inventory through the ring):
 * AP_1 and the AP_1 compound leg in both gate modes, AP_3 (64 inventories) in ROM_RULES.
 * Then S3b's (b) leg at full size: seeded random walks with random grant schedules, exits
 * answered with the vanilla ARRIVE: AP_3 1,000 walks (ROM_RULES) + 200 (HOST_GATES),
 * topdown AP_1 300 walks. 0 divergences vs the engine model AND mazeRoom `step`. Counts
 * asserted as properties, never as numbers measured off a preset.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildWorld, compoundVariant, runDifferential, runRandomWalks } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const preset = (p) => readPresetRules(join(REPO, 'frontend/presets', p));
const lattice = (r) => r.lattice_items.reduce((acc, s) => acc * (Number(s.split('<=')[1]) + 1), 1);
const legs = [
    ['procgen_maze/AP_1', () => preset('procgen_maze/AP_1'), [0, 1]],
    ['procgen_maze/AP_1 compound', () => compoundVariant(preset('procgen_maze/AP_1')), [0, 1]],
    ['procgen_maze/AP_3', () => preset('procgen_maze/AP_3'), [0]],
];

describe('ROM differential at S2 counts (slow)', () => {
    for (const [name, rules, modes] of legs) {
        it(`${name}: full lattice × ${modes.length} mode(s) × 1,000 moves, 0 divergences`, () => {
            const r = runDifferential({ engine: rel.engine, layout: rel.layout, rules: rules(), moves: 1000, seed: 1, gateModes: modes });
            expect(r.runs.flatMap((x) => x.divergences)).toEqual([]);
            expect(r.inventories).toBe(lattice(r));
            expect(r.total.moves).toBe(lattice(r) * modes.length * 1000);
            expect(r.total.step_refusal_agree).toBe(r.total.moves);
            expect(r.total.gate_passes).toBeGreaterThan(0);
            expect(r.total.gate_refusals).toBeGreaterThan(0);
            expect(r.total.exits).toBeGreaterThan(0);
        }, 600000);
    }

    const walks = [
        ['procgen_maze/AP_3', 1000, 0],
        ['procgen_maze/AP_3', 200, 1],
        ['procgen_topdown/AP_1', 300, 0],
    ];
    for (const [p, n, gm] of walks) {
        it(`${p}: ${n} seeded random walks × 100 inputs with random grants (${gm ? 'HOST_GATES' : 'ROM_RULES'}), 0 divergences`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules: preset(p) });
            const r = runRandomWalks({ world, walks: n, moves: 100, seed: 7 + gm, gateMode: gm });
            expect(r.runs.flatMap((x) => x.divergences)).toEqual([]);
            expect(r.total.runs).toBe(n);
            expect(r.total.moves).toBe(n * 100);
            expect(r.total.step_refusal_agree).toBe(r.total.moves);
            for (const f of ['exits', 'checks', 'grants', 'unknown_grants', 'gate_passes', 'gate_refusals']) expect(r.total[f], f).toBeGreaterThan(0);
        }, 900000);
    }
});

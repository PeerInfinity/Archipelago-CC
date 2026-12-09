/**
 * nes-maze-rom S3a: the ROM differential at S2's counts (slow tier, serial). 1,000 seeded
 * moves per inventory of each world's full lattice: AP_1 and the AP_1 compound leg in both
 * gate modes, AP_3 (64 inventories) in ROM_RULES. 0 divergences vs packedStepper AND
 * mazeRoom `step`. Counts asserted as properties (lattice size × modes × moves), never as
 * numbers measured off a preset.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compoundVariant, runDifferential } from '../../../scripts/nesrom/nesMazeDiff.mjs';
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
            expect(r.total.warps).toBeGreaterThan(0);
        }, 600000);
    }
});

/**
 * nes-maze-rom S3a (walls and gates), driven since S3b through the host harness: the ROM
 * differential, default tier (bounded; the full S2 counts are in
 * romDifferential.slow.test.js). The world's ROM (engine release + romImage) runs in jsnes
 * via nesEmulator, attached by nesRom/apnesHost.js; per inventory of the gate-item
 * lattice the items go in through the ring; after every input the ROM must equal the
 * engine model in packedStepper.js, and the model must equal mazeRoom `step`. Exits raise
 * EXIT_PENDING and are answered with the vanilla ARRIVE. The S3b legs (sphere walks,
 * random grants, vanilla, STAY/PARK, save state, tapes) are in romWalks.test.js. The
 * harness is scripts/nesrom/nesMazeDiff.mjs; the CLI is scripts/nesrom/diff-nes-maze.mjs.
 * Properties only: no count measured from a preset is pinned as a literal.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compoundVariant, runDifferential } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const preset = (p) => readPresetRules(join(REPO, 'frontend/presets', p));
const diff = (rules, o) => runDifferential({ engine: rel.engine, layout: rel.layout, rules, ...o });
const green = (r, runs, moves) => {
    expect(r.total.divergences).toBe(0);
    expect(r.runs.flatMap((x) => x.divergences)).toEqual([]);
    expect(r.total.runs).toBe(runs);
    expect(r.total.moves).toBe(runs * moves);
    expect(r.total.step_refusal_agree).toBe(r.total.moves); // step agrees on every refusal too
    expect(r.total.accepted).toBeGreaterThan(0);
    expect(r.total.refused).toBeGreaterThan(0);
    for (const run of r.runs) {
        expect(run.transitions.slice(0, 4)).toEqual(expect.arrayContaining([expect.stringMatching(/^BOOT_WAIT@/), expect.stringMatching(/^PLAYING@/)]));
    }
};

describe('ROM differential (default tier)', () => {
    it('procgen_maze/AP_1: every inventory, both gate modes, 0 divergences vs packedStepper and step', () => {
        const r = diff(preset('procgen_maze/AP_1'), { moves: 400, gateModes: [0, 1] });
        green(r, 2 * 2, 400);
        expect(r.total.exits).toBeGreaterThan(0);
        expect(r.total.arrives).toBeGreaterThan(r.total.runs); // ARRIVE(start) + every exit's answer
    });

    it('AP_1 compound (AND/OR/TRUE/FALSE, count 2): every inventory, both modes, 0 divergences', () => {
        const r = diff(compoundVariant(preset('procgen_maze/AP_1')), { moves: 250, gateModes: [0, 1] });
        green(r, 6 * 2, 250);
        expect(r.lattice_items).toEqual(['key_red#1<=2', 'victory#2<=1']);
    });

    it('procgen_maze/AP_3: the first inventories of its lattice, 0 divergences', () => {
        const r = diff(preset('procgen_maze/AP_3'), { moves: 250, maxInventories: 4 });
        green(r, 4, 250);
        expect(r.data_bytes).toBeLessThanOrEqual(r.data_slot_capacity);
    });

    it('NEGATIVE CONTROL: one wall bit flipped in the ROM data goes red (the ROM stays, the model moves)', () => {
        const r = diff(preset('procgen_maze/AP_1'), { moves: 50, maxInventories: 1, mutant: 'wallBit' });
        expect(r.mutation).toMatch(/floor -> wall/);
        expect(r.total.divergences).toBeGreaterThan(0);
        const fields = r.runs[0].divergences[0].fields;
        expect(fields).toEqual(expect.arrayContaining(['x', 'mb_x', 'step']));
    });

    it('NEGATIVE CONTROL: AND -> OR in the compound gate goes red (the gate bits disagree)', () => {
        const r = diff(compoundVariant(preset('procgen_maze/AP_1')), { moves: 400, maxInventories: 1, mutant: 'andToOr' });
        expect(r.mutation).toMatch(/AND at data byte \d+ -> OR/);
        expect(r.total.divergences).toBeGreaterThan(0);
        expect(r.runs[0].divergences.some((d) => d.fields?.some((f) => f.startsWith('gate_bits')))).toBe(true);
    });
});

describe('make-nes-maze-rom.mjs --out / --check', () => {
    it('--check passes on its own output and fails (exit 1) on one changed byte', () => {
        const dir = mkdtempSync(join(tmpdir(), 'nesrom-'));
        try {
            const cli = (...a) => spawnSync(process.execPath, [join(REPO, 'scripts/nesrom/make-nes-maze-rom.mjs'), ...a], { encoding: 'utf8' });
            const out = join(dir, 'ap3.nes');
            const w = cli(join(REPO, 'frontend/presets/procgen_maze/AP_3'), '--out', out);
            expect(w.status, w.stderr).toBe(0);
            expect(cli(join(REPO, 'frontend/presets/procgen_maze/AP_3'), '--check', out).status).toBe(0);
            const b = readFileSync(out); b[1000] ^= 0x10; writeFileSync(out, b);
            const c = cli(join(REPO, 'frontend/presets/procgen_maze/AP_3'), '--check', out);
            expect(c.status).toBe(1);
            expect(c.stdout).toMatch(/DIFFERS: 1 byte\(s\) differ, first at file offset 1000 .*data slot/);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
});

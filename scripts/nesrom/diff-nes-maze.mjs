#!/usr/bin/env node
/**
 * diff-nes-maze.mjs — the ROM differential (nes-maze-rom S3a): the world's ROM, built from
 * the engine release, run in jsnes (via nesEmulator), against nesRom/packedStepper.js AND
 * mazeRoom `step` after every input. Walls and gates; see nesMazeDiff.mjs.
 *
 *   node scripts/nesrom/diff-nes-maze.mjs <preset dir> [--moves 1000] [--seed 1]
 *        [--gate-mode rom|host|both] [--max-inventories N] [--variant compound]
 *        [--mutant wallBit|andToOr] [--json out.json]
 *
 *   --variant compound   AP_1 with door_red as a rule tree using every op (S2's compound leg)
 *   --mutant <m>         mutate the ROM's data copy (a negative control: must go RED)
 * Exit 0 = 0 divergences, 1 = divergences, 2 = usage/setup error.
 */
import { writeFileSync } from 'node:fs';
import { compoundVariant, runDifferential } from './nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from './engineRelease.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const valued = new Set(['--moves', '--seed', '--gate-mode', '--max-inventories', '--variant', '--mutant', '--json']);
const positional = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const GATE_MODES = { rom: [0], host: [1], both: [0, 1] }[opt('gate-mode', 'rom')];
if (positional.length !== 1 || !GATE_MODES) {
    console.error('usage: node scripts/nesrom/diff-nes-maze.mjs <preset dir> [--moves N] [--seed S] [--gate-mode rom|host|both] [--max-inventories N] [--variant compound] [--mutant wallBit|andToOr] [--json out.json]');
    process.exit(2);
}
let rules, rel;
try {
    rel = loadEngineRelease();
    rules = readPresetRules(positional[0]);
    if (opt('variant')) {
        if (opt('variant') !== 'compound') throw new Error(`unknown --variant ${opt('variant')}`);
        rules = compoundVariant(rules);
    }
} catch (e) { console.error(`diff-nes-maze: ${e.message}`); process.exit(2); }

const t0 = performance.now();
const name = `${positional[0]}${opt('variant') ? ` (${opt('variant')})` : ''}`;
const report = runDifferential({
    engine: rel.engine, layout: rel.layout, rules,
    moves: Number(opt('moves', '1000')), seed: Number(opt('seed', '1')), gateModes: GATE_MODES,
    maxInventories: Number(opt('max-inventories', '0')), mutant: opt('mutant', null),
    onRun(res) {
        const tag = res.divergences.length ? 'DIVERGED' : 'ok';
        console.log(`${tag} ${name} ${res.gate_mode} inv=${JSON.stringify(res.inventory)} moves=${res.moves} accepted=${res.accepted} refused=${res.refused} gate_passes=${res.gate_passes} gate_refusals=${res.gate_refusals} warps=${res.warps} rooms=${res.rooms} frames=${res.frames}${res.transitions ? ` boot=[${res.transitions.join(' -> ')}]` : ''}`);
        for (const d of res.divergences.slice(0, 3)) console.log('   ', JSON.stringify(d));
    },
});
report.world = name;
report.engine = `${rel.layout.engine} ${rel.layout.engine_version} (source ${rel.release.source.commit})`;
report.seconds = Number(((performance.now() - t0) / 1000).toFixed(2));
const { runs, ...summary } = report;
console.log(JSON.stringify(summary));
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(report, null, 2) + '\n');
process.exit(report.total.divergences === 0 ? 0 : 1);

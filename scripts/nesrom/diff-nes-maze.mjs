#!/usr/bin/env node
/**
 * diff-nes-maze.mjs — the ROM differential (nes-maze-rom S3a, S3b): the world's ROM, built
 * from the engine release, run in jsnes (via nesEmulator) and driven by the host harness
 * (nesRom/apnesHost.js), against the engine model in nesRom/packedStepper.js AND mazeRoom
 * `step`. See nesMazeDiff.mjs for what is compared.
 *
 *   node scripts/nesrom/diff-nes-maze.mjs <preset dir> [--leg lattice|sphere|random|vanilla|stay-park|save-state|all]
 *        [--moves N] [--walks N] [--seed S] [--gate-mode rom|host|both] [--max-inventories N]
 *        [--variant compound] [--mutant wallBit|andToOr] [--json out.json] [--tapes dir]
 *   node scripts/nesrom/diff-nes-maze.mjs <preset dir> --tape <file>     # replay one tape
 *
 *   --leg lattice (default)  S3a's walls/gates leg: every inventory of the gate-item lattice
 *   --leg random             (b) random walks with random grants (--walks, --moves)
 *   --leg sphere / vanilla   (a) the sphere walk to the goal / the no-host walk to the goal
 *   --variant compound       AP_1 with door_red as a rule tree using every op (S2's compound leg)
 *   --mutant <m>             mutate the ROM's data copy (a negative control: must go RED)
 *   --tapes <dir>            write the tape of every walk that diverged there
 *   NES_ENGINE_DIR=<dir>     another release tree (a local engine build)
 * Exit 0 = 0 divergences, 1 = divergences, 2 = usage/setup error.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    buildWorld, compoundVariant, runDifferential, runRandomWalks, runSaveStateLeg, runSphereWalk, runStayParkWalk,
    runTape, runVanillaWalk,
} from './nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules } from './engineRelease.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const valued = new Set(['--moves', '--walks', '--seed', '--gate-mode', '--max-inventories', '--variant', '--mutant', '--json', '--leg', '--tapes', '--tape']);
const positional = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const GATE_MODES = { rom: [0], host: [1], both: [0, 1] }[opt('gate-mode', 'rom')];
const LEGS = ['lattice', 'sphere', 'random', 'vanilla', 'stay-park', 'save-state'];
const leg = opt('leg', 'lattice');
if (positional.length !== 1 || !GATE_MODES || !(leg === 'all' || LEGS.includes(leg))) {
    console.error('usage: node scripts/nesrom/diff-nes-maze.mjs <preset dir> [--leg lattice|sphere|random|vanilla|stay-park|save-state|all] [--moves N] [--walks N] [--seed S] [--gate-mode rom|host|both] [--max-inventories N] [--variant compound] [--mutant wallBit|andToOr] [--json out.json] [--tapes dir] [--tape file]');
    process.exit(2);
}
let rules, rel, world;
try {
    rel = loadEngineRelease();
    rules = readPresetRules(positional[0]);
    if (opt('variant')) {
        if (opt('variant') !== 'compound') throw new Error(`unknown --variant ${opt('variant')}`);
        rules = compoundVariant(rules);
    }
    world = buildWorld({ engine: rel.engine, layout: rel.layout, rules, mutant: opt('mutant', null) });
} catch (e) { console.error(`diff-nes-maze: ${e.message}`); process.exit(2); }

const t0 = performance.now();
const name = `${positional[0]}${opt('variant') ? ` (${opt('variant')})` : ''}`;
const seed = Number(opt('seed', '1'));
const line = (res) => {
    const tag = res.divergences.length ? 'DIVERGED' : 'ok';
    const what = res.leg ?? `${res.gate_mode} inv=${JSON.stringify(res.inventory)}`;
    console.log(`${tag} ${name} ${what}${res.walk !== undefined ? ` walk=${res.walk}` : ''} moves=${res.moves} accepted=${res.accepted} refused=${res.refused} gate_passes=${res.gate_passes} gate_refusals=${res.gate_refusals} exits=${res.exits} checks=${res.checks} grants=${res.grants} goal=${res.goal} rooms=${res.rooms} frames=${res.frames}${res.error ? ` error=${res.error}` : ''}`);
    for (const d of res.divergences.slice(0, 3)) console.log('   ', JSON.stringify(d));
};
const reports = {};
const tapesDir = opt('tapes');
const keepTape = (label, res) => {
    if (!tapesDir || !res.tape || !res.divergences.length) return;
    mkdirSync(tapesDir, { recursive: true });
    const f = join(tapesDir, `${label}.tape.json`);
    writeFileSync(f, JSON.stringify(res.tape, null, 1) + '\n');
    console.log(`    tape: ${f}`);
};

if (opt('tape')) {
    const res = runTape(JSON.parse(readFileSync(opt('tape'), 'utf8')), { world });
    line(res);
    reports.tape = { total: { divergences: res.divergences.length }, runs: [res] };
} else {
    for (const l of leg === 'all' ? LEGS : [leg]) {
        if (l === 'lattice') {
            reports.lattice = runDifferential({
                engine: rel.engine, layout: rel.layout, rules, mutant: opt('mutant', null),
                moves: Number(opt('moves', '1000')), seed, gateModes: GATE_MODES,
                maxInventories: Number(opt('max-inventories', '0')), onRun: line,
            });
        } else if (l === 'random') {
            reports.random = runRandomWalks({
                world, walks: Number(opt('walks', '100')), moves: Number(opt('moves', '100')), seed, gateMode: GATE_MODES[0],
                onRun(res) { if (res.divergences.length) { line(res); keepTape(`random-walk-${res.walk}`, res); } },
            });
        } else {
            const fn = { sphere: runSphereWalk, vanilla: runVanillaWalk, 'stay-park': runStayParkWalk, 'save-state': runSaveStateLeg }[l];
            const res = fn({ world, seed, gateMode: GATE_MODES[0] });
            line(res);
            keepTape(l, res);
            reports[l] = { total: { divergences: res.divergences.length }, runs: [res] };
        }
    }
}
const summary = {
    world: name,
    engine: `${rel.layout.engine} ${rel.layout.engine_version} (source ${rel.release.source.commit})`,
    rom_id: world.built.packed.manifest.rom_id,
    mutation: world.mutation,
    seconds: Number(((performance.now() - t0) / 1000).toFixed(2)),
    legs: Object.fromEntries(Object.entries(reports).map(([k, r]) => [k, r.total])),
};
console.log(JSON.stringify(summary));
if (opt('json')) writeFileSync(opt('json'), JSON.stringify({ ...summary, reports }, null, 2) + '\n');
const bad = Object.values(reports).reduce((a, r) => a + r.total.divergences, 0);
process.exit(bad === 0 ? 0 : 1);

#!/usr/bin/env node
/**
 * record-nes-tapes.mjs — the committed regression tapes of the NES maze ROM (nes-maze-rom
 * S3b): one passing sphere-walk tape per world, recorded by nesMazeDiff.runSphereWalk on
 * the engine release in frontend/modules/nesRom/engine/.
 *
 *   node scripts/nesrom/record-nes-tapes.mjs --check   # exit 1 when a committed tape differs
 *   node scripts/nesrom/record-nes-tapes.mjs --write   # re-record them
 *
 * A tape names its world (`world.rom_id`, `world.data_version`) and the engine it was made
 * on (`engine`): inputs are pinned to the frame clock, so a re-recorded preset or an engine
 * release that moves a frame needs a re-record (this script, --write). A tape is written
 * only when its walk had 0 divergences and reached goal = 1.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildWorld, runSphereWalk } from './nesMazeDiff.mjs';
import { loadEngineRelease, readPresetRules, REPO_ROOT } from './engineRelease.mjs';

export const TAPE_DIR = join(REPO_ROOT, 'frontend/modules/nesRom/tapes');
export const TAPE_WORLDS = Object.freeze(['procgen_maze/AP_3', 'procgen_topdown/AP_1']);
export const tapeFile = (preset) => join(TAPE_DIR, `${preset.replace('/', '__')}.sphere.tape.json`);

/** Stable text: one input span and one grant per line. */
export function serializeTape(tape) {
    const { inputs, grants, ...head } = tape;
    const lines = JSON.stringify(head, null, 2).split('\n');
    lines.pop(); // the closing brace
    lines[lines.length - 1] += ',';
    lines.push('  "inputs": [');
    inputs.forEach((s, i) => lines.push(`    ${JSON.stringify(s)}${i < inputs.length - 1 ? ',' : ''}`));
    lines.push('  ],');
    lines.push('  "grants": [');
    grants.forEach((g, i) => lines.push(`    ${JSON.stringify(g)}${i < grants.length - 1 ? ',' : ''}`));
    lines.push('  ]');
    lines.push('}');
    return `${lines.join('\n')}\n`;
}

export function recordTape(preset, rel = loadEngineRelease()) {
    const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules: readPresetRules(join(REPO_ROOT, 'frontend/presets', preset)) });
    const run = runSphereWalk({ world });
    if (run.error || run.divergences.length) throw new Error(`record-nes-tapes: ${preset}: the sphere walk diverged: ${JSON.stringify(run.divergences[0])}`);
    if (run.goal !== 1) throw new Error(`record-nes-tapes: ${preset}: the sphere walk did not reach the goal`);
    const tape = {
        ...run.tape,
        name: `${preset} sphere walk`,
        description: 'Sphere-order walk (sphere_log) recorded by scripts/nesrom/record-nes-tapes.mjs; replay: nesMazeDiff.runTape.',
        engine: `${rel.layout.engine} ${rel.layout.engine_version}`,
    };
    return { tape, text: serializeTape(tape), run };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const mode = process.argv[2];
    if (mode !== '--check' && mode !== '--write') {
        console.error('usage: node scripts/nesrom/record-nes-tapes.mjs --check|--write');
        process.exit(2);
    }
    let bad = 0;
    const rel = loadEngineRelease();
    for (const preset of TAPE_WORLDS) {
        const { text } = recordTape(preset, rel);
        const f = tapeFile(preset);
        if (mode === '--write') {
            mkdirSync(TAPE_DIR, { recursive: true });
            writeFileSync(f, text);
            console.log(`wrote ${f} (${text.length} B)`);
        } else if (!existsSync(f) || readFileSync(f, 'utf8') !== text) {
            console.log(`DIFFERS: ${f} (re-record: node scripts/nesrom/record-nes-tapes.mjs --write)`);
            bad += 1;
        } else console.log(`identical: ${f}`);
    }
    process.exit(bad ? 1 : 0);
}

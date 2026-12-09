#!/usr/bin/env node
/**
 * make-nes-maze-rom.mjs — a maze preset → a playable .nes image (nes-maze-rom S3a).
 *
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--out <file.nes>] [--check <file.nes>] [--json]
 *   node scripts/nesrom/make-nes-maze-rom.mjs frontend/presets/procgen_maze/AP_3 --out /tmp/ap3.nes
 *
 * Copies the engine release's engine.nes (the `frontend/modules/nesRom/engine/` submodule),
 * packs the world (packWorld; rom_id = romIdFor over the packed bytes), writes the data
 * slot and the AP header at engine.layout.json's offsets, and scans the result for exactly
 * one valid header. The library half is `frontend/modules/nesRom/romImage.js` (pure,
 * browser-safe): this script only reads files.
 *
 *   --out <f>    write the image to <f>
 *   --check <f>  compare the image with <f>; exit 1 on ANY byte difference (first offset and
 *                count printed)
 *   --json       print the summary as JSON
 * Without --out or --check it writes nothing and prints the summary.
 * Exit: 0 ok, 1 --check differs, 2 refused (unknown layout, world the engine cannot hold, ...).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildRomImage } from '../../frontend/modules/nesRom/romImage.js';
import { loadEngineRelease, readPresetRules } from './engineRelease.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const valued = new Set(['--out', '--check']);
const positional = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
if (args.includes('--help') || args.includes('-h') || positional.length !== 1) {
    console.error('usage: node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--out <file.nes>] [--check <file.nes>] [--json]');
    process.exit(args.includes('--help') || args.includes('-h') ? 0 : 2);
}

let built, rel;
try {
    rel = loadEngineRelease();
    built = buildRomImage({ engine: rel.engine, layout: rel.layout, rules: readPresetRules(positional[0]) });
} catch (e) {
    console.error(`make-nes-maze-rom: ${e.message}`);
    process.exit(2);
}
const { bytes, manifest: m, mailbox, scan } = built;
const summary = {
    preset: positional[0],
    engine: `${rel.layout.engine} ${rel.layout.engine_version} (source ${rel.release.source.commit.slice(0, 10)})`,
    game: m.game,
    rom_id: m.rom_id,
    data_version: m.data_version,
    image_bytes: bytes.length,
    data_bytes: built.packed.bytes.length,
    data_slot_bytes: parseInt(rel.layout.data_slot.max_size, 16),
    header_prg_offset: `0x${scan.offset.toString(16)}`,
    mailbox_bytes: mailbox.total,
};

let code = 0;
if (opt('check')) {
    const want = readFileSync(opt('check'));
    let first = -1, n = 0;
    const len = Math.max(want.length, bytes.length);
    for (let i = 0; i < len; i++) if (want[i] !== bytes[i]) { if (first < 0) first = i; n += 1; }
    summary.check = n === 0 ? 'identical' : `DIFFERS: ${n} byte(s), first at file offset ${first} (sizes ${want.length} vs ${bytes.length})`;
    if (n) code = 1;
}
if (opt('out')) { writeFileSync(opt('out'), bytes); summary.out = opt('out'); }

if (args.includes('--json')) console.log(JSON.stringify(summary, null, 2));
else {
    console.log(`${summary.preset}: ${summary.game}  rom_id ${summary.rom_id}  data_version ${summary.data_version}`);
    console.log(`  engine ${summary.engine}; image ${summary.image_bytes} B; data ${summary.data_bytes}/${summary.data_slot_bytes} B; header at PRG ${summary.header_prg_offset}; mailbox ${summary.mailbox_bytes} B`);
    if (summary.check) console.log(`  --check ${opt('check')}: ${summary.check}`);
    if (summary.out) console.log(`  wrote ${summary.out}`);
}
process.exit(code);

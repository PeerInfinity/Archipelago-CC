#!/usr/bin/env node
/**
 * make-nes-maze-rom.mjs — a maze preset → a playable .nes image, built on demand (nes-maze-rom S3a, art S3c).
 *
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir>                 # build in memory, print the summary
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> --out <f.nes>   # and write the image
 *
 * Copies the engine release's engine.nes (the `frontend/modules/nesRom/engine/` submodule), packs
 * the world with its art (packWorld + chr.js; the art sources from nesArt.mjs: SeedlingFont.png and
 * the world's content stack), writes the data slot and the AP header at engine.layout.json's
 * offsets, and scans the result for exactly one valid header. The library half is
 * `frontend/modules/nesRom/romImage.js` (pure, browser-safe): this script only reads and writes files.
 *
 * ROMs are built ON DEMAND and never committed (⚖ the maintainer 2026-12-09, 1883381d / 852cb36e: "On demand,
 * no hash" — this reversed Q5's committed + checked ROM set). The build is deterministic: the same preset
 * and engine release give the same bytes (romBuild.test.js). Nothing is read from where the world came
 * from: rom_id is over the packed bytes.
 *
 *   --json       print the summary as JSON (it carries the image's sha256)
 * Exit: 0 ok, 2 refused (unknown layout, world the engine cannot hold, looks that do not fit the NES
 * palettes, ...).
 */
import { writeFileSync } from 'node:fs';
import { buildRomImage } from '../../frontend/modules/nesRom/romImage.js';
import { sha256, toHex } from '../../frontend/modules/nesRom/hash.js';
import { loadEngineRelease, readPresetRules } from './engineRelease.mjs';
import { nesArtSources } from './nesArt.mjs';

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};
const valued = new Set(['--out']);
const positional = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
if (has('help') || args.includes('-h') || positional.length !== 1) {
    console.error('usage: node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--out <file.nes>] [--json]');
    process.exit(has('help') || args.includes('-h') ? 0 : 2);
}

const presetDir = positional[0];
let built, rel, art;
try {
    rel = loadEngineRelease();
    const rules = readPresetRules(presetDir);
    art = await nesArtSources(rules);
    built = buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art });
} catch (e) {
    console.error(`make-nes-maze-rom: ${e.message}`);
    process.exit(2);
}
const { bytes, manifest: m, mailbox, scan } = built;
const L = rel.layout;
const sizes = built.packed.sizes;
const summary = {
    preset: presetDir,
    engine: `${L.engine} ${L.engine_version} (source ${rel.release.source.commit.slice(0, 10)})`,
    game: m.game,
    rom_id: m.rom_id,
    data_version: m.data_version,
    image_bytes: bytes.length,
    data_bytes: built.packed.bytes.length,
    data_slot_bytes: parseInt(L.data_slot.max_size, 16),
    header_prg_offset: `0x${scan.offset.toString(16)}`,
    mailbox_bytes: mailbox.total,
    looks: sizes.look_count,
    chr_tiles: sizes.chr_tiles,
    rom_sha256: toHex(sha256(bytes)),
    content_stack: art.stack,
    art_failed: art.failed,
};


if (opt('out')) { writeFileSync(opt('out'), bytes); summary.out = opt('out'); }

if (has('json')) console.log(JSON.stringify(summary, null, 2));
else {
    console.log(`${summary.preset}: ${summary.game}  rom_id ${summary.rom_id}  data_version ${summary.data_version}`);
    console.log(`  engine ${summary.engine}; image ${summary.image_bytes} B; data ${summary.data_bytes}/${summary.data_slot_bytes} B; `
        + `${summary.looks} looks, ${summary.chr_tiles} CHR tiles; header at PRG ${summary.header_prg_offset}; mailbox ${summary.mailbox_bytes} B`);
    console.log(`  sha256 ${summary.rom_sha256}`);
    if (summary.out) console.log(`  wrote ${summary.out}`);
}
process.exit(0);

#!/usr/bin/env node
/**
 * make-nes-maze-rom.mjs — a maze preset → a playable .nes image (nes-maze-rom S3a; committed ROMs S3c).
 *
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> --write          # write the committed ROM set
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> --check          # rebuild in memory, compare with it
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> --out <f.nes>    # an ad-hoc image
 *   node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> --check <f.nes>  # compare with one image
 *
 * Copies the engine release's engine.nes (the `frontend/modules/nesRom/engine/` submodule), packs
 * the world with its art (packWorld + chr.js; the art sources from nesArt.mjs: SeedlingFont.png and
 * the world's content stack), writes the data slot and the AP header at engine.layout.json's
 * offsets, and scans the result for exactly one valid header. The library half is
 * `frontend/modules/nesRom/romImage.js` (pure, browser-safe): this script only reads and writes files.
 *
 * ⚖ Q5 ("Committed + checked"): the ROM set lives beside the preset, in `<preset dir>/nes/`:
 *   <name>.nes          the image (<name> = the preset directory's own name, e.g. AP_3)
 *   <name>.apmbx.json   the manifest (mailbox spec §3: ids ↔ names), canonical JSON
 *   <name>.build.json   what it was built from and its sizes (engine release, data format, rom_id, …)
 * `--check` (no file) rebuilds all three in memory and exits 1 on ANY difference, naming the file and,
 * for the image, how many bytes differ in which region (iNES header, data slot, AP header, engine).
 * A re-recorded preset, a moved engine release (gitlink bump) or a converter change all turn it red;
 * `--write` re-records. Nothing is read from where the world came from: rom_id is over the packed bytes.
 *
 *   --json       print the summary as JSON
 * Exit: 0 ok, 1 --check differs, 2 refused (unknown layout, world the engine cannot hold, looks that
 * do not fit the NES palettes, ...).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { buildRomImage } from '../../frontend/modules/nesRom/romImage.js';
import { manifestJson } from '../../frontend/modules/nesRom/manifest.js';
import { sha256, toHex } from '../../frontend/modules/nesRom/hash.js';
import { REPO_ROOT, loadEngineRelease, readPresetRules } from './engineRelease.mjs';
import { nesArtSources } from './nesArt.mjs';

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};
const valued = new Set(['--out', '--check']);
const positional = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
if (has('help') || args.includes('-h') || positional.length !== 1) {
    console.error('usage: node scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--write | --check [<file.nes>] | --out <file.nes>] [--json]');
    process.exit(has('help') || args.includes('-h') ? 0 : 2);
}

/** The committed ROM set's paths for a preset dir. */
function romSetPaths(presetDir) {
    const dir = resolve(presetDir);
    const name = basename(dir);
    const nes = join(dir, 'nes');
    return { dir: nes, nes: join(nes, `${name}.nes`), manifest: join(nes, `${name}.apmbx.json`), build: join(nes, `${name}.build.json`) };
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
const buildInfo = {
    engine: L.engine,
    engine_version: L.engine_version,
    engine_source_commit: rel.release.source.commit,
    engine_sha256: rel.release.files['engine.nes'].sha256,
    data_format_version: L.data_format_version,
    spec: m.spec,
    game: m.game,
    rom_id: m.rom_id,
    data_version: m.data_version,
    rom_bytes: bytes.length,
    rom_sha256: toHex(sha256(bytes)),
    data_bytes: built.packed.bytes.length,
    data_slot_bytes: parseInt(L.data_slot.max_size, 16),
    art: {
        looks: sizes.look_count, chr_tiles: sizes.chr_tiles, chr_bytes: sizes.chr, metatile_bytes: sizes.metatiles,
        content_stack: art.stack, art_failed: art.failed,
        backdrop: built.packed.art.palettes.backdrop,
        palettes: Array.from(built.packed.art.palettes.bytes),
    },
    mailbox_bytes: mailbox.total,
};
const files = {
    nes: bytes,
    manifest: Buffer.from(manifestJson(m) + '\n'),
    build: Buffer.from(JSON.stringify(buildInfo, null, 2) + '\n'),
};
const summary = {
    preset: presetDir,
    engine: `${L.engine} ${L.engine_version} (source ${rel.release.source.commit.slice(0, 10)})`,
    game: m.game,
    rom_id: m.rom_id,
    data_version: m.data_version,
    image_bytes: bytes.length,
    data_bytes: built.packed.bytes.length,
    data_slot_bytes: buildInfo.data_slot_bytes,
    header_prg_offset: `0x${scan.offset.toString(16)}`,
    mailbox_bytes: mailbox.total,
    looks: sizes.look_count,
    chr_tiles: sizes.chr_tiles,
};

/** Where in the image a file offset lies. */
function regionOf(off) {
    if (off < 16) return 'iNES header';
    const ds = L.image.data_slot_file_offset, hs = L.image.header_slot_file_offset;
    if (off >= ds && off < ds + parseInt(L.data_slot.max_size, 16)) return 'data slot (the packed world)';
    if (off >= hs && off < hs + parseInt(L.header_slot.size, 16)) return 'AP header';
    return 'engine';
}
function diffImage(want, got) {
    let first = -1, n = 0;
    const regions = {};
    const len = Math.max(want.length, got.length);
    for (let i = 0; i < len; i++) {
        if (want[i] === got[i]) continue;
        if (first < 0) first = i;
        n += 1;
        const r = regionOf(i);
        regions[r] = (regions[r] ?? 0) + 1;
    }
    if (n === 0) return null;
    const where = Object.entries(regions).map(([r, k]) => `${r} ${k}`).join(', ');
    return `${n} byte(s) differ, first at file offset ${first} (sizes ${want.length} vs ${got.length}; ${where})`;
}

let code = 0;
const checkFile = opt('check');
if (checkFile) {
    const d = diffImage(readFileSync(checkFile), bytes);
    summary.check = d ? `DIFFERS: ${d}` : 'identical';
    if (d) code = 1;
} else if (has('check')) {
    const P = romSetPaths(presetDir);
    const out = [];
    for (const k of ['nes', 'manifest', 'build']) {
        const rel_ = relative(REPO_ROOT, P[k]);
        if (!existsSync(P[k])) { out.push(`${rel_}: MISSING (run --write)`); continue; }
        const want = readFileSync(P[k]);
        if (k === 'nes') {
            const d = diffImage(want, files.nes);
            if (d) out.push(`${rel_}: ${d}`);
        } else if (!want.equals(files[k])) {
            const a = want.toString('utf8').split('\n'), b = files[k].toString('utf8').split('\n');
            let i = 0;
            while (i < a.length && a[i] === b[i]) i += 1;
            const la = a[i] ?? '', lb = b[i] ?? '';
            let c = 0;
            while (c < la.length && la[c] === lb[c]) c += 1;
            const at = (l) => JSON.stringify(l.slice(Math.max(0, c - 40), c + 80));
            out.push(`${rel_}: differs from line ${i + 1} column ${c + 1} (committed ${at(la)}, rebuilt ${at(lb)})`);
        }
    }
    summary.check = out.length ? `STALE: ${out.join('; ')}` : 'identical (image, manifest, build info)';
    if (out.length) code = 1;
}
if (has('write')) {
    const P = romSetPaths(presetDir);
    mkdirSync(P.dir, { recursive: true });
    for (const k of ['nes', 'manifest', 'build']) writeFileSync(P[k], files[k]);
    summary.wrote = [P.nes, P.manifest, P.build].map((p) => relative(REPO_ROOT, p));
}
if (opt('out')) { writeFileSync(opt('out'), bytes); summary.out = opt('out'); }

if (has('json')) console.log(JSON.stringify(summary, null, 2));
else {
    console.log(`${summary.preset}: ${summary.game}  rom_id ${summary.rom_id}  data_version ${summary.data_version}`);
    console.log(`  engine ${summary.engine}; image ${summary.image_bytes} B; data ${summary.data_bytes}/${summary.data_slot_bytes} B; `
        + `${summary.looks} looks, ${summary.chr_tiles} CHR tiles; header at PRG ${summary.header_prg_offset}; mailbox ${summary.mailbox_bytes} B`);
    if (summary.check) console.log(`  --check: ${summary.check}`);
    if (summary.wrote) console.log(`  wrote ${summary.wrote.join(', ')}`);
    if (summary.out) console.log(`  wrote ${summary.out}`);
}
process.exit(code);

/**
 * nes-maze-rom S3c: ROMs are built ON DEMAND, never committed (⚖ the maintainer 2026-12-09, "On demand, no hash":
 * Q5's committed + checked set was reversed). This pins that the on-demand build is a function of the
 * preset and the engine release alone. `scripts/nesrom/make-nes-maze-rom.mjs --out` is SPAWNED (a bare
 * node child) into a tmp dir:
 *   - two builds give byte-identical files, with exactly one valid AP header (CRC included) naming the
 *     manifest's rom_id;
 *   - a changed preset colour changes the bytes (the data slot and the AP header's rom_id);
 *   - a moved engine image (one engine byte, its release sha256s re-recorded) changes the bytes there.
 * To reproduce outside vitest: `node scripts/nesrom/make-nes-maze-rom.mjs frontend/presets/procgen_maze/AP_3
 * --out /tmp/ap3.nes`. ⛔ No preset-derived value (hash, rom_id) is pinned: properties only; the measured
 * hash is in the S3c as-built.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { scanHeader } from './apHeader.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRESET = join(REPO, 'frontend/presets/procgen_maze/AP_3');
const CLI = join(REPO, 'scripts/nesrom/make-nes-maze-rom.mjs');
const TMP = mkdtempSync(join(tmpdir(), 'nesrom-build-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));
const sha = (b) => createHash('sha256').update(b).digest('hex');
let n = 0;
/** One spawned build → { bytes, summary } (exit 0 asserted). */
function build(preset, env = {}) {
    const out = join(TMP, `b${n += 1}.nes`);
    const r = spawnSync(process.execPath, [CLI, preset, '--out', out, '--json'], { encoding: 'utf8', env: { ...process.env, ...env } });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    return { bytes: new Uint8Array(readFileSync(out)), summary: JSON.parse(r.stdout) };
}
/** Differing byte offsets, binned by the layout's regions. */
function regions(a, b, L) {
    expect(b.length).toBe(a.length);
    const ds = L.image.data_slot_file_offset, dsEnd = ds + parseInt(L.data_slot.max_size, 16);
    const hs = L.image.header_slot_file_offset, hsEnd = hs + parseInt(L.header_slot.size, 16);
    const bins = { ines: 0, data: 0, header: 0, engine: 0 }, at = [];
    for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        at.push(i);
        if (i < 16) bins.ines += 1; else if (i >= ds && i < dsEnd) bins.data += 1; else if (i >= hs && i < hsEnd) bins.header += 1; else bins.engine += 1;
    }
    return { bins, at };
}

describe('make-nes-maze-rom.mjs --out: the on-demand build of procgen_maze/AP_3', () => {
    const rel = loadEngineRelease();
    const a = build(PRESET);

    it('two builds are byte-identical; exactly one valid AP header, naming the manifest\'s rom_id; the image is the engine\'s size', () => {
        const b = build(PRESET);
        expect(sha(b.bytes)).toBe(sha(a.bytes));
        expect(a.summary.rom_sha256).toBe(sha(a.bytes));
        expect(a.bytes.length).toBe(rel.engine.length);
        const { header } = scanHeader(a.bytes.subarray(16)); // throws on none, on a bad CRC only, or on two
        expect(`0x${header.rom_id.toString(16)}`).toBe(a.summary.rom_id);
        expect(regions(rel.engine, a.bytes, rel.layout).bins.engine).toBe(0); // the world only fills the two slots
    });

    it('MUTATION: a changed door colour in the preset changes the data slot and the rom_id (not data_version)', () => {
        const copy = join(TMP, 'AP_3');
        cpSync(PRESET, copy, { recursive: true });
        const f = readdirSync(copy).find((x) => x.endsWith('_rules.json'));
        const rules = JSON.parse(readFileSync(join(copy, f), 'utf8'));
        // the preset's own colour: a room's obstacleLib row overrides the library's
        let changed = 0;
        for (const sc of Object.values(rules.preset_sidecars['1'])) {
            const p = sc.playable_payload;
            const door = (p?.obstacles ?? []).find((o) => DEFAULT_OBSTACLES[o.id]?.color);
            if (!door || changed) continue;
            const row = DEFAULT_OBSTACLES[door.id];
            p.obstacleLib = { ...p.obstacleLib, [door.id]: { ...row, color: row.color === '#2040c0' ? '#c04020' : '#2040c0' } };
            changed += 1;
        }
        expect(changed).toBe(1);
        writeFileSync(join(copy, f), JSON.stringify(rules));
        const m = build(copy);
        const { bins } = regions(a.bytes, m.bytes, rel.layout);
        expect(bins.data).toBeGreaterThan(0);
        expect(bins.header).toBeGreaterThan(0);
        expect(bins.engine + bins.ines).toBe(0);
        expect(m.summary.rom_id).not.toBe(a.summary.rom_id);
        expect(m.summary.data_version).toBe(a.summary.data_version);
    });

    it('MUTATION: a moved engine release (one engine byte, its sha256s re-recorded) changes exactly that byte', () => {
        const dir = join(TMP, 'engine');
        cpSync(rel.dir, dir, { recursive: true });
        const img = Buffer.from(rel.engine);
        const at = rel.layout.image.header_slot_file_offset + parseInt(rel.layout.header_slot.size, 16) + 1;
        img[at] ^= 0xFF;
        const layout = { ...rel.layout, image: { ...rel.layout.image, sha256: sha(img) } };
        const layoutBytes = Buffer.from(JSON.stringify(layout, null, 2) + '\n');
        const release = JSON.parse(JSON.stringify(rel.release));
        release.files['engine.nes'] = { ...release.files['engine.nes'], sha256: sha(img), size: img.length };
        release.files['engine.layout.json'] = { ...release.files['engine.layout.json'], sha256: sha(layoutBytes), size: layoutBytes.length };
        writeFileSync(join(dir, 'engine.nes'), img);
        writeFileSync(join(dir, 'engine.layout.json'), layoutBytes);
        writeFileSync(join(dir, 'release.json'), JSON.stringify(release, null, 2) + '\n');
        const m = build(PRESET, { NES_ENGINE_DIR: dir });
        const d = regions(a.bytes, m.bytes, rel.layout);
        expect(d.at).toEqual([at]);
        expect(d.bins.engine).toBe(1);
        expect(m.summary.rom_id).toBe(a.summary.rom_id);
    });
});

/**
 * nes-maze-rom S3c, ⚖ Q5 ("Committed + checked"): the committed ROM set of procgen_maze/AP_3
 * (`frontend/presets/procgen_maze/AP_3/nes/`: AP_3.nes, AP_3.apmbx.json, AP_3.build.json) is what
 * `scripts/nesrom/make-nes-maze-rom.mjs --check` rebuilds byte for byte from the preset and the engine
 * release (the submodule). The CLI is SPAWNED (a bare node child, as CI would run it). Two mutations
 * must turn it red: a changed preset colour, and a moved engine image. To reproduce a red outside
 * vitest: `node scripts/nesrom/make-nes-maze-rom.mjs frontend/presets/procgen_maze/AP_3 --check`;
 * after an intended change, `--write`. ⛔ No preset-derived value is pinned: properties only.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { scanHeader } from './apHeader.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRESET = join(REPO, 'frontend/presets/procgen_maze/AP_3');
const CLI = join(REPO, 'scripts/nesrom/make-nes-maze-rom.mjs');
const run = (args, env = {}) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
const sha = (b) => createHash('sha256').update(b).digest('hex');

describe('the committed procgen_maze/AP_3 ROM set (make-nes-maze-rom.mjs --check)', () => {
    it('exactly one AP header in the image, with a valid CRC, naming the build\'s rom_id; the set is the engine release\'s', () => {
        const rom = new Uint8Array(readFileSync(join(PRESET, 'nes/AP_3.nes')));
        const build = JSON.parse(readFileSync(join(PRESET, 'nes/AP_3.build.json'), 'utf8'));
        const { header } = scanHeader(rom.subarray(16)); // throws on none, on a bad CRC only, or on two
        expect(`0x${header.rom_id.toString(16)}`).toBe(build.rom_id);
        expect(build.rom_bytes).toBe(rom.length);
        expect(build.rom_sha256).toBe(sha(rom));
        const rel = loadEngineRelease();
        expect([build.engine_version, build.engine_sha256, build.engine_source_commit])
            .toEqual([rel.layout.engine_version, rel.release.files['engine.nes'].sha256, rel.release.source.commit]);
        const manifest = JSON.parse(readFileSync(join(PRESET, 'nes/AP_3.apmbx.json'), 'utf8'));
        expect(manifest.rom_id).toBe(build.rom_id);
    });

    it('--check passes on the committed set', () => {
        const r = run([PRESET, '--check']);
        expect(r.status, r.stdout + r.stderr).toBe(0);
    });

    it('MUTATION: a changed door colour in the preset turns --check red (exit 1), naming the image (data slot) and the manifest', () => {
        const dir = mkdtempSync(join(tmpdir(), 'nesrom-preset-'));
        try {
            const copy = join(dir, 'AP_3');
            cpSync(PRESET, copy, { recursive: true });
            const f = readdirSync(copy).find((x) => x.endsWith('_rules.json'));
            const rules = JSON.parse(readFileSync(join(copy, f), 'utf8'));
            // the preset's own colour: a room's obstacleLib row overrides the library's (empty in the committed preset)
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
            const r = run([copy, '--check']);
            expect(r.status, r.stdout + r.stderr).toBe(1);
            expect(r.stdout).toMatch(/--check: STALE: .*AP_3\.nes: \d+ byte\(s\) differ.*data slot/);
            expect(r.stdout).toMatch(/AP_3\.apmbx\.json: differs from line/);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });

    it('MUTATION: a moved engine release (one engine byte changed, its sha256s re-recorded) turns --check red (exit 1)', () => {
        const dir = mkdtempSync(join(tmpdir(), 'nesrom-engine-'));
        try {
            const rel = loadEngineRelease();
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
            const r = run([PRESET, '--check'], { NES_ENGINE_DIR: dir });
            expect(r.status, r.stdout + r.stderr).toBe(1);
            expect(r.stdout).toMatch(new RegExp(`--check: STALE: .*AP_3\\.nes: 1 byte\\(s\\) differ, first at file offset ${at} .*engine 1\\)`));
            expect(r.stdout).toMatch(/AP_3\.build\.json: differs from line/);
        } finally { rmSync(dir, { recursive: true, force: true }); }
    });
});

/**
 * Build ROM in a page (S5, ⚖ the maintainer 2026-12-13 53308e3a Q2), run in node with node I/O through the SAME code:
 *   - the browser art loader (nesMazeArt.loadNesArtSources) gives what scripts/nesrom/nesArt.mjs gives (font, stack,
 *     every frame's key and pixels, the fallbacks), on the three ROM worlds and on meta_trial (a stack WITH art);
 *   - the browser build (fetchEngineRelease + buildNesRom) is byte-identical to the CLI build
 *     (make-nes-maze-rom.mjs --out, spawned), for procgen_maze AP_3, procgen_topdown AP_1 and concept_maze AP_1;
 *   - a world that fails the NES feature check is refused by room and feature, before any art is read;
 *   - an engine release whose files are not release.json's is refused; the download name is <game>-<rom_id>.nes.
 * Properties only: the bytes and ids are compared with their producers, never pinned.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { ENGINE_DIR, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSources } from '../../../scripts/nesrom/nesArt.mjs';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';
import { loadNesArtSources } from './nesMazeArt.js';
import { strikeFixtureRules } from '../nesRom/itemActionWorld.testkit.js';
import { blockFixtureRules } from '../nesRom/blockWorld.testkit.js';
import { ROOM_LIMIT } from '../nesRom/features.js';
import { buildNesRom, checkNesBuildable, fetchEngineRelease, NesRomRefusal, romFileName } from './nesMazeRom.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rulesOf = (p) => readPresetRules(join(REPO, 'frontend/presets', p));
/** node I/O for the browser code: file URLs read from disk, PNGs decoded by the producer's decodePng. */
const nodeArtIo = {
    base: packsBaseUrl(),
    readJson: async (url) => JSON.parse(readFileSync(new URL(url), 'utf8')),
    decode: async (url) => { const { width, height, rgba } = decodePng(readFileSync(new URL(url)), url); return { width, height, rgba }; },
};
const releaseIo = (patch = {}) => ({
    bytes: async (url) => { const b = new Uint8Array(readFileSync(new URL(url))); return patch.bytes ? patch.bytes(url, b) : b; },
    json: async (url) => JSON.parse(readFileSync(new URL(url), 'utf8')),
});
const ENGINE_BASE = `${pathToFileURL(process.env.NES_ENGINE_DIR || ENGINE_DIR).href}/`; // a local engine build before its gitlink moves
const ROM_WORLDS = ['procgen_maze/AP_3', 'procgen_topdown/AP_1', 'concept_maze/AP_1'];

const frameList = (frames) => (frames ? ['thing', 'gate', 'item'].flatMap((role) => [...frames[role]]
    .map(([k, v]) => ({ role, k, key: v.key, w: v.frame.width, h: v.frame.height, px: Buffer.from(v.frame.rgba).toString('base64') }))) : []);

describe('the browser art loader gives nesArt.mjs\'s art', () => {
    for (const p of [...ROM_WORLDS, 'meta_trial/AP_1']) {
        it(`${p}: same font, stack, frames and fallbacks`, async () => {
            const rules = rulesOf(p);
            const [ours, cli] = await Promise.all([loadNesArtSources(rules, '1', nodeArtIo), nesArtSources(rules, '1')]);
            expect(ours.stack).toEqual(cli.stack);
            expect(ours.failed).toEqual(cli.failed);
            expect(ours.font.width).toBe(cli.font.width);
            expect(ours.font.height).toBe(cli.font.height);
            expect(Buffer.from(ours.font.rgba).equals(Buffer.from(cli.font.rgba))).toBe(true);
            expect(frameList(ours.frames)).toEqual(frameList(cli.frames));
            if (p === 'meta_trial/AP_1') expect(frameList(ours.frames).length + ours.failed.length).toBeGreaterThan(0); // the stack carries art
        });
    }
});

describe('browser build = CLI build', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'nes-s5-'));
    for (const p of ROM_WORLDS) {
        it(`${p}: the ROM built through the page's code is byte-identical to make-nes-maze-rom.mjs's`, async () => {
            const out = join(tmp, `${p.replace('/', '_')}.nes`);
            const cli = spawnSync(process.execPath, ['scripts/nesrom/make-nes-maze-rom.mjs', join('frontend/presets', p), '--out', out, '--json'],
                { cwd: REPO, encoding: 'utf8' });
            expect(cli.status, cli.stderr).toBe(0);
            const summary = JSON.parse(cli.stdout);
            const release = await fetchEngineRelease({ base: ENGINE_BASE, io: releaseIo() });
            const rom = await buildNesRom({ rules: rulesOf(p), player: '1', release, artIo: nodeArtIo });
            const cliBytes = readFileSync(out);
            expect(rom.bytes.length).toBe(cliBytes.length);
            expect(Buffer.from(rom.bytes).equals(cliBytes)).toBe(true);
            expect(rom.built.manifest.rom_id).toBe(summary.rom_id);
            expect(rom.fileName).toBe(romFileName(summary.game, summary.rom_id));
        });
    }
    // S7: a world with item actions (the footprint fixture: rocks, four actions, the menu table), written to a temp
    // dir as a preset (made in memory; nothing committed)
    it('the footprint fixture (item actions): the page\'s ROM is byte-identical to make-nes-maze-rom.mjs\'s', async () => {
        const rules = strikeFixtureRules().footprint_rocks;
        const dir = join(tmp, 'footprint_rocks');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'AP_0_rules.json'), JSON.stringify(rules));
        const out = join(tmp, 'footprint_rocks.nes');
        const cli = spawnSync(process.execPath, ['scripts/nesrom/make-nes-maze-rom.mjs', dir, '--out', out, '--json'], { cwd: REPO, encoding: 'utf8' });
        expect(cli.status, cli.stderr).toBe(0);
        const summary = JSON.parse(cli.stdout);
        const release = await fetchEngineRelease({ base: ENGINE_BASE, io: releaseIo() });
        const rom = await buildNesRom({ rules, player: '1', release, artIo: nodeArtIo });
        expect(rom.built.manifest.actions.length).toBeGreaterThan(0);
        expect(Buffer.from(rom.bytes).equals(readFileSync(out))).toBe(true);
        expect(rom.built.manifest.rom_id).toBe(summary.rom_id);
    });
    // S8: a world with blocks, sinks and buttons (the gadget fixture: walk and spear blocks, a pit and water that
    // sink, hold and latch buttons, token doors), the same way
    it('the gadget fixture (blocks, sinks, buttons): the page\'s ROM is byte-identical to make-nes-maze-rom.mjs\'s', async () => {
        const rules = blockFixtureRules().gadget;
        const dir = join(tmp, 'gadget');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'AP_0_rules.json'), JSON.stringify(rules));
        const out = join(tmp, 'gadget.nes');
        const cli = spawnSync(process.execPath, ['scripts/nesrom/make-nes-maze-rom.mjs', dir, '--out', out, '--json'], { cwd: REPO, encoding: 'utf8' });
        expect(cli.status, cli.stderr).toBe(0);
        const summary = JSON.parse(cli.stdout);
        const release = await fetchEngineRelease({ base: ENGINE_BASE, io: releaseIo() });
        const rom = await buildNesRom({ rules, player: '1', release, artIo: nodeArtIo });
        expect(rom.built.manifest.tokens?.length).toBeGreaterThan(0);
        expect(Buffer.from(rom.bytes).equals(readFileSync(out))).toBe(true);
        expect(rom.built.manifest.rom_id).toBe(summary.rom_id);
    });
    it('(cleanup)', () => rmSync(tmp, { recursive: true, force: true }));
});

describe('refusals and names', () => {
    it('a world with rooms too big for the NES is refused by room and feature, before any art is read', async () => {
        // procgen_maze AP_3 with two rooms made one row too big in memory (over features.js ROOM_LIMIT; S10, S22)
        const rules = structuredClone(rulesOf('procgen_maze/AP_3'));
        const big = Object.keys(rules.preset_sidecars['1']).slice(0, 2);
        const w = ROOM_LIMIT.side, h = Math.floor(ROOM_LIMIT.cells / w) + 1;
        expect(w * h).toBeGreaterThan(ROOM_LIMIT.cells);
        for (const n of big) Object.assign(rules.preset_sidecars['1'][n].playable_payload, { width: w, height: h, tiles: Array(w * h).fill(0) });
        const release = await fetchEngineRelease({ base: ENGINE_BASE, io: releaseIo() });
        const artIo = { readJson: () => { throw new Error('art read'); }, decode: () => { throw new Error('art read'); } };
        let err;
        try { await buildNesRom({ rules, player: '1', release, artIo }); } catch (e) { err = e; }
        expect(err).toBeInstanceOf(NesRomRefusal);
        expect(err.message).toMatch(/cannot be an NES ROM/);
        expect(err.message).toContain(`${release.layout.engine} ${release.layout.engine_version}`);
        expect(err.missing.map((m) => [m.room, m.feature])).toEqual(big.map((n) => [n, 'room_size']));
        for (const m of err.missing) expect(err.message).toContain(`room ${m.room} uses ${m.feature}`);
    });

    it('seedling_atlas_maze AP_1 (rooms over one screen, gates naming items it lacks) passes the feature check (S10)', async () => {
        const release = await fetchEngineRelease({ base: ENGINE_BASE, io: releaseIo() });
        expect(checkNesBuildable(rulesOf('seedling_atlas_maze/AP_1'), '1', release.layout)).toContain('scrolling');
    });

    it('a world with no maze rooms is refused by name', () => {
        expect(() => checkNesBuildable({ regions: {} }, '1', { features: [] })).toThrow(/no maze rooms for player 1/);
    });

    it('an engine release file that is not release.json\'s is refused', async () => {
        const io = releaseIo({ bytes: (url, b) => (url.endsWith('engine.nes') ? Uint8Array.from(b, (x, i) => (i === 100 ? x ^ 1 : x)) : b) });
        await expect(fetchEngineRelease({ base: ENGINE_BASE, io })).rejects.toThrow(/engine\.nes .* is not the one its release\.json names/);
    });

    it('the download name is the game and rom_id only', () => {
        expect(romFileName('Procgen Maze', '0x0a1b2c3d')).toBe('Procgen-Maze-0a1b2c3d.nes');
        expect(romFileName('  A/B: c  ', '0xFFFFFFFF')).toBe('A-B-c-ffffffff.nes');
        expect(() => romFileName('x', 'nope')).toThrow(/not 8 hex digits/);
    });
});

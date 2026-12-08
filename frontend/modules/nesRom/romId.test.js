/**
 * rom_id = SHA-1(utf8(game) ‖ 0x00 ‖ packed world data)[0..4], big-endian
 * (⚖ Robert 2026-12-08, "Hash of name + world data"; nes-maze-rom S1b).
 * Distinct per world, independent of where the world came from, sensitive to
 * one wall bit, one gate rule and the game name, and carried by the AP header.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { buildHeader, scanHeader } from './apHeader.js';
import { sha1, utf8 } from './hash.js';
import * as manifestModule from './manifest.js';
import { buildManifest, romIdFor } from './manifest.js';
import { packWorld } from './packWorld.js';
import { readMazeRules } from './worldInput.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];
const romId = (rules) => packWorld(rules).manifest.rom_id;

describe('rom_id over game name + packed world', () => {
    it('is the first 4 bytes (big-endian) of SHA-1 over utf8(game) ‖ 0x00 ‖ packed bytes; the name alone is gone', () => {
        const { bytes, manifest } = packWorld(load('procgen_maze/AP_3'));
        const name = utf8(manifest.game);
        const msg = new Uint8Array([...name, 0, ...bytes]);
        const h = sha1(msg);
        expect(Number(manifest.rom_id)).toBe(((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0);
        expect(Number(manifest.rom_id)).toBe(romIdFor(manifest.game, bytes));
        expect(manifest.rom_id).toMatch(/^0x[0-9a-f]{8}$/);
        expect(manifestModule.romIdOf).toBeUndefined();
        expect(() => romIdFor('Procgen Maze')).toThrow(/packedBytes/);
        expect(() => romIdFor('', bytes)).toThrow(/game/);
        // buildManifest alone has no rom_id: only the packed bytes give one
        expect(buildManifest(readMazeRules(load('procgen_maze/AP_3'))).manifest.rom_id).toBeNull();
    });

    it('acceptance 1: the four test worlds, all named "Procgen Maze", get 4 distinct rom_ids', () => {
        const ids = WORLDS.map((p) => romId(load(p)));
        expect(new Set(ids).size).toBe(4);
        expect(new Set(WORLDS.map((p) => load(p).game_name))).toEqual(new Set(['Procgen Maze']));
        expect(ids).toEqual(['0x4431c004', '0xb632b0ff', '0xd56a87f5', '0x794655ad']);
    });

    it('acceptance 2: preset-loaded = JSON round-tripped = structuredClone = packed twice; no path is hashed', () => {
        for (const p of WORLDS) {
            const rules = load(p);
            const id = romId(rules);
            expect(romId(JSON.parse(JSON.stringify(rules))), p).toBe(id);
            expect(romId(structuredClone(rules)), p).toBe(id);
            expect(romId(rules), p).toBe(id);
            // a world assembled in memory: only the fields the converter reads, nothing that names a preset
            const bare = {
                game_name: rules.game_name, preset_sidecars: rules.preset_sidecars, regions: rules.regions,
                items: rules.items, itempool_counts: rules.itempool_counts, game_info: rules.game_info,
            };
            expect(romId(structuredClone(bare)), p).toBe(id);
        }
    });

    it('acceptance 3: one wall bit, one gate rule or the game name alone changes rom_id', () => {
        const base = load('procgen_maze/AP_3');
        const id = romId(base);

        const wall = structuredClone(base);
        const room = Object.values(wall.preset_sidecars['1'])[0].playable_payload;
        room.tiles[0] = room.tiles[0] ? 0 : 1;
        const wallBytes = packWorld(wall).bytes;
        const baseBytes = packWorld(base).bytes;
        let diffBits = 0;
        for (let i = 0; i < baseBytes.length; i++) {
            let x = baseBytes[i] ^ wallBytes[i];
            while (x) { diffBits += x & 1; x >>= 1; }
        }
        expect(diffBits).toBe(1);
        expect(romId(wall)).not.toBe(id);

        const gate = structuredClone(base);
        const doorRoom = Object.values(gate.preset_sidecars['1']).find((s) =>
            s.playable_payload.obstacles.some((o) => o.id === 'door_blue')).playable_payload;
        expect(DEFAULT_OBSTACLES.door_blue).toBeTruthy();
        doorRoom.obstacleLib = { ...doorRoom.obstacleLib, door_blue: { ...DEFAULT_OBSTACLES.door_blue, clear_set: [['key_blue', 'key_red']] } };
        const gated = packWorld(gate);
        expect(gated.manifest.rom_id).not.toBe(id);

        const renamed = structuredClone(base);
        renamed.game_name = 'Procgen Maze 2';
        const r = packWorld(renamed);
        expect(r.bytes).toEqual(baseBytes);
        expect(r.manifest.rom_id).not.toBe(id);
    });

    it('acceptance 4: build the header, scan it, and its rom_id is the manifest\'s', () => {
        for (const p of WORLDS) {
            const { manifest } = packWorld(load(p));
            const prg = new Uint8Array(0x8000);
            prg.set(buildHeader(manifest), 0x7F00);
            expect(scanHeader(prg).header.rom_id, p).toBe(Number(manifest.rom_id));
        }
        const { manifest } = buildManifest(readMazeRules(load('procgen_maze/AP_1')));
        expect(() => buildHeader(manifest)).toThrow(/no rom_id/);
    });
});

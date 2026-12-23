/**
 * Acceptance 2 (S1 brief): `unpackWorld(packArt(w))`, with the names put
 * back, equals the maze's own `deserializeMazeWorld(sidecar)` on every v1
 * field, for every room of every test world.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { canonicalJson } from './hash.js';
import { clearanceRule } from './ruleBytecode.js';
import { DATA_FORMAT_VERSION, describeUnpacked, packWorld, unpackWorld, KIND_GATE, KIND_LOCATION, KIND_ROCK, overlayRuns, KIND_ENTRY } from './packWorld.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];

/** The v1 fields of a maze world, in one comparable shape. */
function v1Fields(w) {
    const sortExits = (list) => [...list].sort((a, b) => a.exitName.localeCompare(b.exitName));
    return {
        width: w.width,
        height: w.height,
        tiles: Array.from(w.tiles),
        entrance: { x: w.entrance.x, y: w.entrance.y },
        exits: sortExits([...(w.exits.values?.() ?? w.exits)].map((e) => ({
            exitName: e.exitName ?? e.exit_id, x: e.x, y: e.y, targetRegion: e.targetRegion }))),
        obstacles: Object.fromEntries([...w.obstacles].sort().map(([pk, v]) => [pk,
            Array.isArray(v) ? v : [canonicalJson(clearanceRule(w.obstacleLib[v]))]])),
        items: Object.fromEntries([...w.items].sort()),
        itemLocationNames: Object.fromEntries([...w.itemLocationNames].sort()),
    };
}

describe('packWorld round trip (acceptance 2)', () => {
    for (const p of WORLDS) {
        it(`${p}: every room's v1 fields survive pack → unpack`, () => {
            const rules = load(p);
            const { bytes, manifest } = packArt(rules);
            const described = describeUnpacked(unpackWorld(bytes), manifest);
            const sidecars = rules.preset_sidecars['1'];
            expect([...described.keys()].sort()).toEqual(Object.keys(sidecars).sort());
            for (const [room, sidecar] of Object.entries(sidecars)) {
                const want = v1Fields(deserializeMazeWorld(sidecar.playable_payload));
                expect(v1Fields(described.get(room)), room).toEqual(want);
            }
        });
    }

    it('packs deterministically (same bytes twice) and refuses a wrong magic or format version', () => {
        const rules = load('procgen_maze/AP_3');
        const a = packArt(rules).bytes;
        expect(packArt(rules).bytes).toEqual(a);
        const badMagic = a.slice(); badMagic[0] = 0x58;
        expect(() => unpackWorld(badMagic)).toThrow(/magic/);
        const badVersion = a.slice(); badVersion[4] = DATA_FORMAT_VERSION + 1;
        expect(() => unpackWorld(badVersion)).toThrow(/format version/);
    });

    it('header counts match the manifest; one wall bit per cell; the AP_3 shared door/key cell keeps both entries', () => {
        const { bytes, manifest, sizes } = packArt(load('procgen_maze/AP_3'));
        const t = unpackWorld(bytes);
        expect([t.roomCount, t.itemCount, t.locationCount, t.exitCount, t.entranceCount, t.gateCount]).toEqual(
            ['regions', 'items', 'locations', 'exits', 'entrances', 'gates'].map((k) => manifest[k].length));
        expect(sizes.walls).toBe(manifest.regions.length * Math.ceil((8 * 6) / 8));
        expect(sizes.total).toBe(bytes.length);
        const room = t.rooms[manifest.regions.find((r) => r.name === 'region_1_1').id - 1];
        const at = 3 * room.width + 2; // (2,3): door_red on key_green's cell
        const kinds = [];
        for (let i = 0; i < room.overlay.n; i++) if (room.overlay.cell[i] === at) kinds.push(room.overlay.kind[i]);
        expect(kinds).toEqual([1, 2]);
    });

    it('format 6: equal overlay entries along a row are one run; locations, other rows and neighbouring rocks stay apart', () => {
        const W = 10;
        const gate = (c, arg = 1) => [c, KIND_GATE, arg, 7];
        const runs = (entries) => overlayRuns(entries, W).map((r) => [r.y, r.x, r.len, r.kind, r.arg]);
        expect(runs([gate(12), gate(13), gate(14)])).toEqual([[1, 2, 3, KIND_GATE, 1]]);
        expect(runs([gate(18), gate(19), gate(20)])).toEqual([[1, 8, 2, KIND_GATE, 1], [2, 0, 1, KIND_GATE, 1]]); // a row ends
        expect(runs([gate(12), gate(14)])).toEqual([[1, 2, 1, KIND_GATE, 1], [1, 4, 1, KIND_GATE, 1]]);
        expect(runs([gate(12, 1), gate(13, 2)])).toEqual([[1, 2, 1, KIND_GATE, 1], [1, 3, 1, KIND_GATE, 2]]);
        expect(runs([[12, KIND_LOCATION, 4, 1], [13, KIND_LOCATION, 4, 1]])).toEqual([[1, 2, 1, KIND_LOCATION, 4], [1, 3, 1, KIND_LOCATION, 4]]);
        // two gates on each cell: both runs, the first gate of a cell still first
        expect(runs([gate(12, 1), gate(12, 2), gate(13, 1), gate(13, 2)])).toEqual([[1, 2, 2, KIND_GATE, 1], [1, 2, 2, KIND_GATE, 2]]);
        // rocks 0 and 1 side by side behind the same rule and look: a run would open both when one breaks
        const rock = (c, i) => [c, KIND_ROCK, i, 0];
        expect(runs([gate(12), rock(12, 0), gate(13), rock(13, 1)]).filter((r) => r[3] === KIND_GATE)).toEqual([[1, 2, 1, KIND_GATE, 1], [1, 3, 1, KIND_GATE, 1]]);
        expect(runs([gate(12), rock(12, 0), gate(13), rock(13, 0)]).filter((r) => r[3] === KIND_GATE)).toEqual([[1, 2, 2, KIND_GATE, 1]]);
    });

    it('S22: a gate run passes over wall cells between two of its cells, and over nothing else', () => {
        const W = 10, walls = new Set([13, 14, 19]);
        const gate = (c, arg = 1) => [c, KIND_GATE, arg, 7], rock = (c, i) => [c, KIND_ROCK, i, 0];
        const runs = (entries) => overlayRuns(entries, W, (c) => walls.has(c)).map((r) => [r.y, r.x, r.len, r.kind, r.arg]);
        expect(runs([gate(12), gate(15)])).toEqual([[1, 2, 4, KIND_GATE, 1]]);
        expect(runs([gate(12), gate(16)])).toEqual([[1, 2, 1, KIND_GATE, 1], [1, 6, 1, KIND_GATE, 1]]); // cell 15 is floor
        expect(runs([gate(18), gate(20)])).toEqual([[1, 8, 1, KIND_GATE, 1], [2, 0, 1, KIND_GATE, 1]]); // the next row
        expect(runs([gate(12, 1), gate(15, 2)])).toEqual([[1, 2, 1, KIND_GATE, 1], [1, 5, 1, KIND_GATE, 2]]);
        expect(runs([gate(12), rock(12, 0), gate(15), rock(15, 0)]).filter((r) => r[3] === KIND_GATE)).toHaveLength(2);
        expect(runs([[12, KIND_ENTRY, 1, 1], [15, KIND_ENTRY, 1, 1]])).toHaveLength(2);
    });
});

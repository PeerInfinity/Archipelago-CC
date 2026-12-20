/** The manifest's id tables (spec §3): dense by name, tombstones, data_version, rom_id, start and goal. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { canonicalJson, crc32 } from './hash.js';
import { assignIds, buildManifest, dataVersionOf, ID_TABLES, manifestJson } from './manifest.js';
import { readMazeRules } from './worldInput.js';
import { packWorld, unpackWorld } from './packWorld.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const build = (p, opts) => buildManifest(readMazeRules(load(p)), opts);

/** The six table sizes, counted from the rules.json itself (a generated world of rooms joined exit to exit; doors have one key each). */
function countsFromRules(rules) {
    const rooms = Object.fromEntries(Object.entries(rules.preset_sidecars['1']).map(([name, s]) => [name, s.playable_payload]));
    const ways = Object.values(rooms).flatMap((p) => p.exits.filter((e) => e.targetRegion));
    const cellOf = (room, { x, y }) => `${room}@${x},${y}`;
    const start = rules.regions['1'].Menu.exits[0].connected_region;
    const arrivals = new Set([cellOf(start, rooms[start].entrance),
        ...ways.map((e) => cellOf(e.targetRegion, rooms[e.targetRegion].exits.find((t) => t.exit_id === e.targetExitId)))]);
    return {
        regions: Object.keys(rooms).length,
        locations: Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).length,
        exits: Object.entries(rules.regions['1']).flatMap(([name, r]) => (rooms[name] ? r.exits : [])).length,
        entrances: arrivals.size,
        items: Object.keys(rules.items['1']).length,
        gates: new Set(Object.values(rooms).flatMap((p) => p.obstacles.map((o) => o.id))).size,
    };
}

describe('nesRom manifest', () => {
    it('AP_3: every table dense from 1, ids in name order, the counts the world has', () => {
        const { manifest: m } = build('procgen_maze/AP_3');
        for (const t of ID_TABLES) {
            expect(m[t].map((e) => e.id), t).toEqual(m[t].map((_, i) => i + 1));
            if (t !== 'gates') expect(m[t].map((e) => e.name), t).toEqual(m[t].map((e) => e.name).slice().sort());
        }
        expect(Object.fromEntries(ID_TABLES.map((t) => [t, m[t].length]))).toEqual(countsFromRules(load('procgen_maze/AP_3')));
        expect(m.regions.find((r) => r.id === m.entrances[m.start_entrance - 1].region).name).toBe('region_2_2');
        expect(m.entrances[m.start_entrance - 1].name).toBe('region_2_2@4,3');
        expect(m.goal).toEqual({ kind: 'item', item: m.items.find((i) => i.name === 'victory').id });
        expect(m.items.find((i) => i.name === 'key_red').max_count).toBe(4);
        expect(m.locations.every((l) => Number.isInteger(l.ap_id) && l.region > 0)).toBe(true);
    });

    it('data_version is CRC-32 of the canonical JSON of the six id tables; rom_id waits for the packed bytes', () => {
        const { manifest: m } = build('procgen_maze/AP_3');
        const tables = Object.fromEntries(ID_TABLES.map((t) => [t, m[t]]));
        expect(Number(m.data_version)).toBe(crc32(canonicalJson(tables)));
        expect(Number(m.data_version)).toBe(dataVersionOf(m));
        expect(m.rom_id).toBeNull(); // romId.test.js: packWorld sets it from game + packed bytes
        expect(manifestJson(m)).toBe(manifestJson(build('procgen_maze/AP_3').manifest));
        expect(m.data_version).not.toBe(build('procgen_maze/AP_2').manifest.data_version);
    });

    it('topdown AP_1: the goal is the item its completion_condition checks; gates dedupe the 12 logic_gate instances', () => {
        const rules = load('procgen_topdown/AP_1');
        const completion = rules.game_info['1'].completion_condition;
        expect(completion.type).toBe('item_check');
        const { manifest: m, gatesByRoom } = buildManifest(readMazeRules(rules));
        expect(m.goal).toEqual({ kind: 'item', item: m.items.find((i) => i.name === completion.item).id });
        const instances = [...gatesByRoom.values()].reduce((n, l) => n + l.length, 0);
        expect(instances).toBe(12);
        expect(m.gates.length).toBeLessThan(instances);
        expect(new Set(m.gates.map((g) => canonicalJson(g.rule))).size).toBe(m.gates.length);
    });

    it('a constant goal has no goal item: topdown AP_1 with its completion_condition made constant packs goal_item 0', () => {
        // Synthetic on purpose: no committed preset is pinned to a constant goal (a real one may gain an item goal later).
        const rules = structuredClone(load('procgen_topdown/AP_1'));
        rules.game_info['1'].completion_condition = { type: 'constant', value: true };
        const { manifest: m } = buildManifest(readMazeRules(rules));
        expect(m.goal).toEqual({ kind: 'constant' });
        // Victory is still an item and still placed (at 'Chalice Home'): the builder reads the goal ONLY from
        // completion_condition and never infers one from a placed item.
        const victory = m.items.find((i) => i.name === 'Victory');
        expect(victory?.id).toBeGreaterThan(0);
        expect(Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []).some((l) => l.item?.name === 'Victory')).toBe(true);
        const packed = packArt(rules);
        expect(unpackWorld(packed.bytes).goalItem).toBe(0);
        expect(unpackWorld(packArt(load('procgen_topdown/AP_1')).bytes).goalItem).toBe(victory.id);
    });

    it('assignIds keeps every previous id, tombstones what left, appends what is new', () => {
        const prev = assignIds(['b', 'd', 'a']);
        expect(prev).toEqual([{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 3, name: 'd' }]);
        expect(assignIds(['d', 'c', 'a', 'e'], prev)).toEqual([
            { id: 1, name: 'a' }, { id: 2, name: 'b', retired: true }, { id: 3, name: 'd' }, { id: 4, name: 'c' }, { id: 5, name: 'e' }]);
    });

    it('a manifest built against its predecessor keeps every id (AP_2 → AP_3: append-only where names persist)', () => {
        const { manifest: a } = build('procgen_maze/AP_2');
        const { manifest: b } = build('procgen_maze/AP_3', { previous: a });
        for (const t of ID_TABLES) {
            for (const e of a[t]) {
                const kept = b[t].find((x) => x.id === e.id);
                expect(kept?.name ?? canonicalJson(kept?.rule), `${t} ${e.id}`).toBe(e.name ?? canonicalJson(e.rule));
            }
        }
        expect(b.items.length).toBe(7);
    });

    it('refuses a cell that does not hold the item AP places there (the reader places it: worldInput)', () => {
        const rules = load('procgen_maze/AP_1');
        const input = readMazeRules(rules);
        const [name, items] = [...input.rooms].map(([n, w]) => [n, w.items]).find(([, m]) => m.size > 0);
        const [cell, item] = [...items][0];
        items.set(cell, Object.keys(input.items).find((n) => n !== item));
        expect(() => buildManifest(input), name).toThrow(/holds .* in AP but .* on its cell/);
    });

    it('refuses a location whose own item is in no item table, by name', () => {
        const rules = load('procgen_maze/AP_1');
        const loc = Object.values(rules.regions['1']).flatMap((r) => r.locations)[0];
        loc.item.name = 'no such item';
        expect(() => buildManifest(readMazeRules(rules))).toThrow(new RegExp(`${loc.name}.*no such item is not an AP item`));
    });
});

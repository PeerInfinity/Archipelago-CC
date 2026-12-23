/**
 * A finished sphere-growth world that used a room pack (or a region atlas) is loaded and compiled again (⚖ the maintainer
 * 2026-12-22): it opens, and every item, rule and exit is where it was. Such a room's items and gates are in the file's
 * regions only: its payload names its places `slot_<n>`.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { isAtlasSourceId } from './regionAtlasPool.js';
import { isLibrarySourceId, sphereRebuildRefusal } from './procgenPipelineEngine.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { pack } from './roomPack.fixture.js';
import { importSphereEnvelope, runStep } from './sphereSteps.js';

const demo = (name) => parseRegionLibrary(readFileSync(new URL(`../../region-libraries/demo-${name}-pack.json`, import.meta.url), 'utf8')).library;
const MAZE = demo('maze');
const BOUNCE = demo('bounce');
const OPTS = { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES };
const KEYS = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
const ABILITIES = { 'Right arrow': 1, 'Left arrow': 1, Springs: 1, Jetpacks: 1, 'Blue platforms': 1, 'Brown platforms': 1, Victory: 1 };
const FILLED = { fillerCount: 2, maxItemsPerRegion: 1 };

/** The finished file of a world grown with `packs`, as it is read from disk. */
async function world(seed, packs, { quotas = { maze: 3 }, items = KEYS, params = {}, count = 2 } = {}) {
    const { width, height } = packs[0]?.entries[0].region_size ?? { width: 8, height: 8 };
    const { rulesJson } = await runPresetHeadless(await prepareRunFromState({
        mode: 'sphereGrowth', params: { seed, regionWidth: width, regionHeight: height, ...params },
        scenario: { items, obstacles: {} }, substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
    }, { io: nodePackIo(), resolvedLibraries: packs.map((library) => ({ library, count, source: 'adhoc' })) }));
    return JSON.parse(JSON.stringify(rulesJson));
}
const open = (file, playerId = '1') => importSphereEnvelope(structuredClone(file), { ...OPTS, playerId }).env;
const again = async (file) => (await runStep('compile', open(file))).compile;
const treeOf = (file) => file.procgen_metadata['1'].sphere_tree;
const isSource = (id) => isLibrarySourceId(id) || isAtlasSourceId(id);
/** The file's regions that came from a pack or an atlas. */
const sourceRooms = (file) => {
    const cells = new Set(treeOf(file).nodes.filter((n) => isSource(n.substrate)).map((n) => `${n.cell.gx},${n.cell.gy}`));
    return Object.entries(file.preset_sidecars['1']).filter(([, s]) => cells.has(`${s.grid_cell.gx},${s.grid_cell.gy}`)).map(([name]) => name);
};
/** What is at each place, by tile (loading gives a generated maze room's places other names), and what each exit asks for. */
const placesOf = (file) => Object.fromEntries(Object.entries(file.preset_sidecars['1']).flatMap(([room, s]) => (s.playable_payload.items ?? [])
    .map((i) => {
        const place = file.regions['1'][room].locations.find((l) => l.name === i.locationName);
        return [`${room} ${i.x},${i.y}`, { item: place.item?.name ?? null, rule: place.access_rule }];
    })));
const exitsOf = (file) => Object.fromEntries(Object.values(file.regions['1']).map((r) => [r.name, r.exits]));
const sourcePlaces = (file) => sourceRooms(file).flatMap((room) => file.regions['1'][room].locations);
/** Move every item one place on, in the file's regions only. */
function moveItems(file) {
    const places = Object.values(file.regions['1']).flatMap((r) => r.locations ?? []);
    const items = places.map((l) => l.item);
    places.forEach((l, i) => { l.item = items[(i + 1) % items.length]; });
    return file;
}

const SMALL = pack({ plain: {}, other: { wall: true } });
const SMALL_2 = pack({ walled: { wall: true } });
const KINDS = {
    'one pack': (seed) => world(seed, [MAZE], { params: FILLED }),
    'a pack room first': (seed) => world(seed, [MAZE], { quotas: {}, count: 4 }),
    'two packs': (seed) => world(seed, [SMALL, SMALL_2], { params: FILLED }),
    'a pack beside text adventure rooms': (seed) => world(seed, [MAZE], { quotas: { text_adventure: 3 } }),
};

describe('a finished world with rooms from a pack', () => {
    const files = {};
    beforeAll(async () => {
        for (const [kind, make] of Object.entries(KINDS)) {
            // eslint-disable-next-line no-await-in-loop
            files[kind] = (await Promise.all([1, 2, 3].map(make))).filter((f) => sourceRooms(f).length > 0);
        }
    });

    it('the worlds hold what the rows below are about', () => {
        for (const kind of Object.keys(KINDS)) expect(files[kind].length, kind).toBeGreaterThan(0);
        const packsIn = (f) => new Set(treeOf(f).nodes.map((n) => n.substrate).filter(isLibrarySourceId)).size;
        expect(files['two packs'].some((f) => packsIn(f) === 2)).toBe(true);
        const all = Object.values(files).flat();
        expect(all.some((f) => sourcePlaces(f).some((l) => l.item?.name in KEYS))).toBe(true);
        const asksForItem = (rule) => JSON.stringify(rule ?? null).includes('item_name');
        expect(all.some((f) => sourceRooms(f).some((room) => f.regions['1'][room].exits.some((e) => asksForItem(e.access_rule))))).toBe(true);
    });

    it.each(Object.keys(KINDS))('%s: compiled again, the same items, rules and exits; the plan is met', async (kind) => {
        for (const file of files[kind]) {
            expect(sphereRebuildRefusal(file)).toBeNull();
            // eslint-disable-next-line no-await-in-loop
            const { rulesJson, oracleErrors } = await again(file);
            expect(oracleErrors).toEqual([]);
            expect(placesOf(rulesJson)).toEqual(placesOf(file));
            expect(exitsOf(rulesJson)).toEqual(exitsOf(file));
            expect(rulesJson.itempool_counts).toEqual(file.itempool_counts);
            // the pack rooms' places keep their names too
            for (const room of sourceRooms(file)) {
                expect(rulesJson.regions['1'][room].locations.map((l) => l.name)).toEqual(file.regions['1'][room].locations.map((l) => l.name));
            }
        }
    });

    it('the file names every exit and place of a pack room, so no gate is passed over in silence', () => {
        for (const file of Object.values(files).flat()) {
            const env = open(file);
            for (const n of env.nodes.filter((q) => isLibrarySourceId(q.substrate))) {
                const { region_id, extracted_rules } = env.grow.grid.getRegion(n.cell);
                const named = file.regions['1'][region_id];
                expect(named.exits.map((e) => e.name)).toEqual(expect.arrayContaining(extracted_rules.exits.map((e) => e.id)));
                expect(named.locations.map((l) => l.name)).toEqual(expect.arrayContaining(extracted_rules.locations.map((l) => l.global_name)));
            }
        }
    });

    it('beside text adventure rooms the compiled file is the same, byte for byte', async () => {
        for (const file of files['a pack beside text adventure rooms']) {
            // eslint-disable-next-line no-await-in-loop
            expect(JSON.stringify((await again(file)).rulesJson)).toBe(JSON.stringify(file));
        }
    });

    it('the tree still names the pack, the room on the grid its own substrate', async () => {
        for (const file of Object.values(files).flat()) {
            const env = open(file);
            for (const n of env.nodes.filter((q) => isLibrarySourceId(q.substrate))) {
                expect(env.grow.grid.getRegion(n.cell).substrate).toBe('maze');
            }
            // eslint-disable-next-line no-await-in-loop
            expect(treeOf((await runStep('compile', env)).compile.rulesJson)).toEqual(treeOf(file));
        }
    });

    it('each room gets the list of exits that lead to its children', () => {
        for (const file of files['one pack']) {
            const env = open(file);
            for (const n of env.nodes) {
                const kids = env.nodes.filter((k) => k.parent === n.index);
                expect(env.grow.grid.getRegion(n.cell).exits_placed.map((e) => e.side).sort()).toEqual(kids.map((k) => k.side).sort());
            }
        }
    });

    it('items moved by hand in the regions: the whole world gets its original items back, none lost', async () => {
        for (const file of files['one pack']) {
            const moved = moveItems(structuredClone(file));
            expect(placesOf(moved)).not.toEqual(placesOf(file));
            // eslint-disable-next-line no-await-in-loop
            const { rulesJson, oracleErrors } = await again(moved);
            expect(Object.values(placesOf(rulesJson)).map((p) => p.item)).toEqual(Object.values(placesOf(file)).map((p) => p.item));
            expect(oracleErrors).toEqual([]);
        }
    });

    it('a place `canonical_placements` doesn\'t name takes the item of the file\'s region; an empty one stays empty', async () => {
        const file = structuredClone(files['one pack'][0]);
        delete file.canonical_placements;
        expect(placesOf((await again(file)).rulesJson)).toEqual(placesOf(file));
        const empty = sourcePlaces(file).find((l) => !(l.item.name in KEYS) && l.item.name !== 'Victory');
        delete empty.item;
        const { rulesJson } = await again(file);
        expect(sourcePlaces(rulesJson).find((l) => l.name === empty.name).item).toBeUndefined();
        expect(placesOf(rulesJson)).toEqual(placesOf(file));
    });

    it('a rule the file gives a place of a pack room is kept, though the room itself asks for nothing there', async () => {
        const file = structuredClone(files['one pack'][0]);
        const rule = { rule: 'Has', args: { item_name: 'key_red' } };
        const place = sourcePlaces(file).find((l) => l.access_rule.rule === 'True_');
        place.access_rule = rule;
        const { rulesJson } = await again(file);
        expect(sourcePlaces(rulesJson).find((l) => l.name === place.name).access_rule).toEqual(rule);
    });

    it('a start room without a place on the grid doesn\'t stop the loading', () => {
        const file = structuredClone(files['one pack'][0]);
        const root = file.procgen_metadata['1'].sphere_tree.nodes.find((n) => n.parent == null);
        delete root.cell;
        delete root.region_id;
        expect(open(file).config.startSubstrate).toBe(root.substrate);
    });

    it('the world of another player slot is read from that slot', () => {
        const file = structuredClone(files['one pack'][0]);
        for (const map of Object.values(file)) {
            if (map && typeof map === 'object' && !Array.isArray(map) && '1' in map) { map['2'] = map['1']; delete map['1']; }
        }
        const itemsOf = (env) => env.grow.grid.allRegions().flatMap((r) => r.extracted_rules.locations.map((l) => l.item));
        expect(itemsOf(open(file, '2'))).toEqual(itemsOf(open(files['one pack'][0])));
    });
});

describe('what the repair leaves as it was', () => {
    it('a world without a pack reads no item or rule from the file\'s regions', async () => {
        const file = await world(1, [], { params: FILLED });
        const bare = structuredClone(file);
        delete bare.canonical_placements;
        for (const r of Object.values(bare.regions['1'])) if (r.name !== 'Menu') { r.locations = []; r.exits = []; }
        expect(JSON.stringify((await again(bare)).rulesJson)).toBe(JSON.stringify((await again(file)).rulesJson));
    });

    it('a pack room without a floor to read opens as such a room does without a pack', async () => {
        const file = await world(1, [BOUNCE], { quotas: { bounce: 2 }, items: ABILITIES });
        expect(sourceRooms(file).length).toBeGreaterThan(0);
        expect(sphereRebuildRefusal(file)).toBeNull();
        const { rulesJson, oracleErrors } = await again(file);
        expect(oracleErrors).toEqual([]);
        expect(placesOf(rulesJson)).toEqual(placesOf(file));
        expect(exitsOf(rulesJson)).toEqual(exitsOf(file));
    });
});

it('the committed world with rooms of the Seedling atlas opens; its items, rules and exits are kept', async () => {
    const file = JSON.parse(readFileSync(new URL('../../presets/seedling_atlas_sphere/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
    expect(sourceRooms(file).length).toBeGreaterThan(0);
    expect(sphereRebuildRefusal(file)).toBeNull();
    const { rulesJson, oracleErrors } = await again(file);
    expect(oracleErrors).toEqual([]);
    expect(placesOf(rulesJson)).toEqual(placesOf(file));
    expect(exitsOf(rulesJson)).toEqual(exitsOf(file));
});

/**
 * "Append sphere" on a world that was LOADED (a compiled rules.json, or a saved envelope): it works as it does on the
 * world just generated, with or without what the world's `exists` packs place in its rooms.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { installSeedlingGenRoom } from '../flashPanel/flashSeedlingGenLibrary.js';
import * as seedlingGenRoom from '../seedlingDemo/seedlingGenRoom.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { prepareRunFromState } from './presetRun.js';
import {
    SPHERE_EDIT_BINDING, appendSphere, importSphereEnvelope, newEnvelope, runStep, runToStep, serializeEnvelope,
} from './sphereSteps.js';
import { getRegionExits } from './procgenPipelineEngine.js';
import { applyLayoutEdit } from './layoutEdits.js';
import { sphereWorldProblem } from './spherePlanner.js';
import {
    CONTENT_SET_KEY, attachContentSet, attachEnvelopeContent, envelopeSubstrateIds, loadContentSet,
} from './worldContent.js';

installSeedlingGenRoom(seedlingGenRoom); // as the flash panel does when the app starts

const OPTS = { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES };
const FURNITURE = { exists: ['furniture'], mazeBiome: 'scattered' };
const HAZARDS = { exists: ['hazards'], hazardCount: 3 };
const SEARCH = 24; // seeds a row may look through for the property it needs

const stateOf = ({ params = {}, quotas = { maze: 99 }, items = null } = {}) => ({
    mode: 'sphereGrowth',
    params: { seed: 1, startSubstrate: 'maze', sphereCount: 5, fillerCount: 2, revisitPercent: 25, ...params },
    scenario: {
        items: items ?? { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 }, obstacles: {},
    },
    substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
});
const grow = async (spec) => {
    const { run } = await prepareRunFromState(stateOf(spec), { io: nodePackIo() });
    return runToStep(newEnvelope(run.config), 'compile');
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const fileOf = (env) => clone(env.compile.rulesJson);
const open = (json, opts = {}) => importSphereEnvelope(clone(json), { ...OPTS, ...opts }).env;
const load = async (json, opts) => attachEnvelopeContent(open(json, opts), nodePackIo());
const roomsOf = (env) => env.compile.rulesJson.preset_sidecars['1'];
const newRooms = (env) => env.nodes.filter((n) => n.wave === env.plan.spheres.length - 1)
    .map((n) => roomsOf(env)[n.region_id].playable_payload);
/** Append; returns the indices of the rooms it built (new ones and ones built again), in order. */
const append = async (env, items) => {
    const built = [];
    await appendSphere(env, { items }, { onProgress: (e) => { if (e.type === 'region') built.push(e.index); } });
    return built;
};
/** The first seed's world for which `accept` answers something; fails when no seed has the property. */
const findWorld = async (what, spec, accept) => {
    for (let seed = 1; seed <= SEARCH; seed++) {
        // eslint-disable-next-line no-await-in-loop
        const env = await grow({ ...spec, params: { ...spec.params, seed } });
        // eslint-disable-next-line no-await-in-loop
        const found = await accept(env);
        if (found) return found;
    }
    throw new Error(`no world among seeds 1-${SEARCH} where ${what}`);
};

describe('a loaded world\'s content set holds its `exists` packs', () => {
    const both = { params: { ...FURNITURE, content: ['meta'] } };

    it('the stack is attachContentSet\'s: the substrate\'s own pack, then `exists`, then `content`', async () => {
        const env = open(fileOf(await grow(both)));
        const { contentSet: _none, ...recorded } = env.config.regionParams;
        const want = await attachContentSet(recorded, { substrateIds: envelopeSubstrateIds(env), ...nodePackIo() });
        await attachEnvelopeContent(env, nodePackIo());
        const set = env.config.regionParams[CONTENT_SET_KEY];
        expect(set.ids).toEqual(want[CONTENT_SET_KEY].ids);
        expect(set.ids.indexOf('furniture')).toBeGreaterThan(0);
        expect(set.ids.indexOf('meta')).toBeGreaterThan(set.ids.indexOf('furniture'));
    });

    it('the packs\' `structure` is loaded with them', async () => {
        const env = await load(fileOf(await grow(both)));
        const set = env.config.regionParams[CONTENT_SET_KEY];
        expect(set.structureIds).toEqual(['furniture']);
        expect(set.structure).not.toBeNull();
    });

    it('a held set that was read without `exists` is read again; one read with it is kept', async () => {
        const env = await load(fileOf(await grow(both)));
        const right = env.config.regionParams[CONTENT_SET_KEY];
        await attachEnvelopeContent(env, nodePackIo());
        expect(env.config.regionParams[CONTENT_SET_KEY]).toBe(right);
        const wordsOnly = await loadContentSet([...right.ids], nodePackIo());
        expect(wordsOnly.structureIds).toEqual([]);
        env.config.regionParams[CONTENT_SET_KEY] = wordsOnly;
        await attachEnvelopeContent(env, nodePackIo());
        expect(env.config.regionParams[CONTENT_SET_KEY].structureIds).toEqual(['furniture']);
    });

    it('opening a second file starts with no set: the first file\'s is not carried over', async () => {
        const plain = fileOf(await grow());
        const first = await load(plain);
        expect(first.config.regionParams[CONTENT_SET_KEY]).toBeDefined();
        const second = open(fileOf(await grow(both)));
        expect(CONTENT_SET_KEY in second.config.regionParams).toBe(false);
    });

    it('a pack that is not installed stops with an error that names it', async () => {
        const file = fileOf(await grow({ params: FURNITURE }));
        file.procgen_metadata['1'].exists = ['no-such-pack'];
        await expect(load(file)).rejects.toThrow(/no-such-pack/);
    });

    for (const [name, params, parts] of [['furniture', FURNITURE, 'tileKinds'], ['hazards', HAZARDS, 'hazards']]) {
        it(`a saved envelope with ${name}: the append runs, its new room holds some, the record stays`, async () => {
            const { env } = await findWorld(`an appended room holds ${name}`, { params }, async (live) => {
                const e = await load(serializeEnvelope(live));
                await append(e, ['key_purple']);
                return newRooms(e).some((r) => (r[parts] ?? []).length) ? { env: e } : null;
            });
            expect(sphereWorldProblem(env.compile)).toBeNull();
            expect(env.compile.rulesJson.procgen_metadata['1'].exists).toEqual(params.exists);
        });
    }
});

const listsOf = (env) => Object.fromEntries(env.grow.grid.allRegions().map((r) => [r.region_id, r.exits_placed]));
/** The fault this list repairs: a room is built again (or new) and its parent is not, so the parent's list is read. */
const readsAKeptParent = (env, built) => built.some((i) => env.nodes[i].parent != null && !built.includes(env.nodes[i].parent));
const MIXED = { quotas: { maze: 3, text_adventure: 3 } };
const SEEDLING = { quotas: { flash_seedling_gen: 1, maze: 4 }, params: { startSubstrate: 'flash_seedling_gen', fillerCount: 0 } };
/** 27 small rooms: enough for some to be joined by teleporter. */
const CROWDED = {
    params: { fillerCount: 14, maxItemsPerRegion: 1, revisitPercent: 80 },
    items: { key_red: 2, key_blue: 2, key_green: 2, key_yellow: 2, key_purple: 2, key_orange: 2, victory: 1 },
};

describe('a loaded world\'s rooms know which exits lead to which rooms', () => {
    for (const [name, spec] of [['maze', {}], ['maze and text adventure', MIXED], ['a generated Seedling room first', SEEDLING]]) {
        it(`${name}: each room's list is the generated one`, async () => {
            const live = await grow(spec);
            expect(listsOf(live)[live.nodes[0].region_id].length).toBeGreaterThan(0);
            expect(listsOf(open(fileOf(live)))).toEqual(listsOf(live));
        });
    }

    it('no list names a back-exit, though the rooms have them', async () => {
        const regions = open(fileOf(await grow(MIXED))).grow.grid.allRegions();
        const backs = regions.flatMap((r) => [...getRegionExits(r).values()].filter((e) => e.isBackExit)
            .map((e) => [r, e.exit_id]));
        expect(backs.length).toBeGreaterThan(0);
        for (const [region, id] of backs) expect(region.exits_placed.map((e) => e.exit_id)).not.toContain(id);
    });

    it('a child reached by a teleporter is in its parent\'s list, as generated; the append then runs', async () => {
        const { live, node } = await findWorld('a room is reached by a teleporter', CROWDED, (env) => {
            const hit = env.nodes.find((n) => n.isTeleporter);
            return hit && { live: env, node: hit };
        });
        const env = open(fileOf(live));
        expect(listsOf(env)).toEqual(listsOf(live));
        const parent = env.grow.grid.getRegion(env.nodes[node.parent].cell);
        const toChild = [...getRegionExits(parent).values()].find((e) => !e.isBackExit && e.targetRegion === node.region_id);
        expect(toChild.isTeleporter).toBe(true);
        expect(parent.exits_placed).toContainEqual({
            exit_id: toChild.exit_id, side: node.side, tile_position: { x: toChild.x, y: toChild.y },
        });
        await attachEnvelopeContent(env, nodePackIo());
        await append(env, ['key_purple']);
        expect(env.compile.rulesJson).toBeDefined();
    });

    for (const [name, spec, parts] of [
        ['maze', {}, null], ['maze and text adventure', MIXED, null],
        ['maze with furniture', { params: FURNITURE }, 'tileKinds'], ['maze with hazards', { params: HAZARDS }, 'hazards'],
    ]) {
        it(`${name}: two appends to the loaded file; the planned spheres hold and the kept rooms stay`, async () => {
            const { again, env, built, cut } = await findWorld('an append reads the list of a room it keeps', spec, async (live) => {
                const json = fileOf(live);
                const e = await load(json);
                // The append takes the goal's own last sphere away: a room that led to it loses that exit.
                const lastWave = e.plan.spheres.length - 1;
                const parents = e.nodes.filter((n) => n.wave === lastWave).map((n) => n.parent);
                const rooms = await append(e, ['key_purple']);
                const holds = !parts || newRooms(e).some((r) => (r[parts] ?? []).length);
                return readsAKeptParent(e, rooms) && holds
                    ? { again: await runStep('compile', await load(json)), env: e, built: rooms, cut: parents } : null;
            });
            expect(sphereWorldProblem(env.compile)).toBeNull();
            const kept = env.nodes.filter((n) => !built.includes(n.index) && !cut.includes(n.index))
                .map((n) => env.grow.grid.getRegion(n.cell).region_id);
            expect(kept.length).toBeGreaterThan(0);
            for (const id of kept) expect(JSON.stringify(roomsOf(env)[id])).toBe(JSON.stringify(roomsOf(again)[id]));
            expect(env.compile.rulesJson.procgen_metadata['1'].exists).toEqual(spec.params?.exists);
            await append(env, ['key_orange']);
            expect(sphereWorldProblem(env.compile)).toBeNull();
        });
    }

    it('the lists are not in the compiled world: loading and compiling again gives the same bytes without them', async () => {
        const file = fileOf(await grow(MIXED));
        const [withLists, without] = [open(file), open(file)];
        for (const r of without.grow.grid.allRegions()) { delete r.exits_placed; delete r.exits_placed_rebuilt; }
        await runStep('compile', withLists);
        await runStep('compile', without);
        expect(JSON.stringify(withLists.compile.rulesJson)).toBe(JSON.stringify(without.compile.rulesJson));
    });

    it('another player\'s world gets its own lists and its own `exists`', async () => {
        const live = await grow({ params: FURNITURE });
        const file = fileOf(live);
        for (const map of Object.values(file)) {
            if (map && typeof map === 'object' && !Array.isArray(map) && '1' in map) { map['2'] = map['1']; delete map['1']; }
        }
        const env = await load(file, { playerId: '2' });
        expect(listsOf(env)).toEqual(listsOf(live));
        expect(env.config.regionParams[CONTENT_SET_KEY].structureIds).toEqual(FURNITURE.exists);
    });
});

describe('loaded worlds that still stop, for the cause they had before', () => {
    const NO_LIST = /reading 'find'/;
    /** A generated world whose loaded file appends only because of the lists. */
    const needsLists = (spec, pick) => findWorld('an append reads the list of a room it keeps', spec, async (live) => {
        const json = fileOf(live);
        const e = await load(json);
        return readsAKeptParent(e, await append(e, ['key_purple'])) ? pick(live, json) : null;
    });
    const emptyCell = (grid) => {
        for (let gy = grid.minY + grid.height - 1; gy >= grid.minY; gy--) {
            for (let gx = grid.minX; gx < grid.minX + grid.width; gx++) if (!grid.hasRegion({ gx, gy })) return { gx, gy };
        }
        throw new Error('no empty cell');
    };
    const editsOf = {
        'a room moved': (env) => ({ op: 'move-region', from: { ...env.nodes[1].cell }, to: emptyCell(env.grow.grid) }),
        'two rooms swapped': (env) => ({ op: 'swap-regions', a: { ...env.nodes[1].cell }, b: { ...env.nodes[2].cell } }),
        'an exit moved to another side': (env) => {
            const exitsAt = (cell) => [...getRegionExits(env.grow.grid.getRegion(cell)).values()];
            const parent = env.nodes.find((n) => n.substrate === 'text_adventure' && exitsAt(n.cell).some((e) => !e.isBackExit));
            const exits = exitsAt(parent.cell);
            return {
                op: 'move-exit-side', cell: { ...parent.cell }, exitId: exits.find((e) => !e.isBackExit).exit_id,
                side: ['N', 'E', 'S', 'W'].find((side) => !exits.some((e) => e.side === side)),
            };
        },
    };
    const outcome = async (env) => {
        try { await append(env, ['key_purple']); } catch (e) { return `stopped: ${e.message}`; }
        return JSON.stringify(env.compile.rulesJson);
    };

    for (const [name, edit] of Object.entries(editsOf)) {
        const spec = { quotas: { text_adventure: 99 }, params: { startSubstrate: 'text_adventure' } };

        it(`${name}, then saved: the loaded rooms get no list`, async () => {
            const file = await needsLists(spec, async (live) => {
                applyLayoutEdit(live, edit(live), SPHERE_EDIT_BINDING);
                await runStep('compile', live);
                return fileOf(live);
            });
            const env = await load(file);
            expect(Object.values(listsOf(env)).every((list) => list === undefined)).toBe(true);
            await expect(append(env, ['key_purple'])).rejects.toMatchObject({
                message: "Rooms or exits were moved by hand, and the new sphere doesn't fit with that.",
                cause: { message: expect.stringMatching(NO_LIST) },
            });
        });

        it(`loaded, then ${name}: the append ends as it does without the lists`, async () => {
            const file = await needsLists(spec, (live, json) => json);
            const [env, bare] = [await load(file), await load(file)];
            for (const r of bare.grow.grid.allRegions()) delete r.exits_placed;
            for (const e of [env, bare]) applyLayoutEdit(e, edit(e), SPHERE_EDIT_BINDING);
            const got = await outcome(env);
            expect(got).toBe(await outcome(bare));
            expect(got).toMatch(/^stopped: /);
        });
    }

    it('a world made from another game (top-down-sphere) gets no list', async () => {
        const file = JSON.parse(readFileSync(new URL('../../presets/tile_kinds_demo/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
        expect(file.procgen_metadata['1'].driver).toBe('top-down-sphere');
        const env = await load(file);
        expect(Object.values(listsOf(env)).every((list) => list === undefined)).toBe(true);
        await expect(append(env, ['key_green'])).rejects.toThrow(NO_LIST);
    });
});

describe('an append moves the goal: it is never left in its old room too', () => {
    const itemsIn = (env, region) => Object.values(env.compile.rulesJson.regions['1']).filter((r) => !region || r.name === region)
        .flatMap((r) => r.locations ?? []).map((l) => l.item?.name).filter(Boolean);
    const goalRooms = (env) => env.grow.grid.allRegions()
        .filter((r) => r.extracted_rules.locations.some((l) => l.item === env.config.victoryItem)).map((r) => r.region_id);
    const indexOfRoom = (env, id) => env.nodes.findIndex((n) => env.grow.grid.getRegion(n.cell)?.region_id === id);
    /** The first room built before the old goal's room counted: the lowest room that gained a child. */
    const lowestTouched = (env, before) => Math.min(before, ...env.nodes.slice(before).map((n) => n.parent));
    const opened = {
        'just generated': async (live) => live,
        'loaded from its file': (live) => load(fileOf(live)),
    };

    for (const [how, openWorld] of Object.entries(opened)) {
        for (const first of [['key_purple', 'key_orange'], ['key_purple', 'key_orange', 'key_green', 'key_red']]) {
            it(`${how}: ${first.length} items at once, then one more: one goal room, the planned spheres`, async () => {
                const env = await findWorld('the old goal room comes before the rooms the append touches', {}, async (live) => {
                    const e = await openWorld(live);
                    await append(e, first);
                    const [old] = goalRooms(e);
                    const [oldIndex, before] = [indexOfRoom(e, old), e.nodes.length];
                    const built = await append(e, ['key_blue']);
                    if (oldIndex >= lowestTouched(e, before)) return null;
                    expect(built[0]).toBe(oldIndex);
                    return e;
                });
                expect(goalRooms(env).length).toBe(1);
                expect(itemsIn(env).filter((i) => i === env.config.victoryItem).length).toBe(1);
                expect(sphereWorldProblem(env.compile)).toBeNull();
            });
        }

        it(`${how}: the old goal room keeps its other items, once each`, async () => {
            const { env, old, others } = await findWorld('an untouched old goal room holds another item', {}, async (live) => {
                const e = await openWorld(live);
                await append(e, ['key_purple', 'key_orange', 'key_green', 'key_red']);
                const [room] = goalRooms(e);
                const [oldIndex, before] = [indexOfRoom(e, room), e.nodes.length];
                const held = itemsIn(e, room).filter((i) => i !== e.config.victoryItem);
                await append(e, ['key_blue']);
                return held.length && oldIndex < lowestTouched(e, before) ? { env: e, old: room, others: held } : null;
            });
            expect(itemsIn(env, old).sort()).toEqual(others.sort());
            expect(goalRooms(env)).not.toContain(old);
        });
    }

    it('nothing more is built again when the old goal room is among the touched ones anyway', async () => {
        const { first, lowest } = await findWorld('the old goal room is touched anyway', {}, async (e) => {
            await append(e, ['key_purple', 'key_orange']);
            const [oldIndex, before] = [indexOfRoom(e, goalRooms(e)[0]), e.nodes.length];
            const built = await append(e, ['key_blue']);
            const touched = lowestTouched(e, before);
            return oldIndex > touched ? { first: built[0], lowest: touched } : null;
        });
        expect(first).toBe(lowest);
    });

    it('a top-down-sphere world whose old goal room is not touched still stops', async () => {
        const file = JSON.parse(readFileSync(new URL('../../presets/procgen_topdown/AP_4/AP_4_rules.json', import.meta.url), 'utf8'));
        const env = await load(file);
        await expect(append(env, ['key_green'])).rejects.toThrow(/reading 'find'/);
    });
});

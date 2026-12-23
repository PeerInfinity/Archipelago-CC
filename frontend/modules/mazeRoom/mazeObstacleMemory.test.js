/** The maze's obstacle memory on the committed Seedling maze: what is marked, remembered, saved, and dropped from copies. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { deserializeMazeWorld, createState, step, isFloor, worldInputs } from './mazeRoomEngine.js';
import {
    createObstacleMemory, openCells, placeOf, placesOpened, rememberedCells, rememberedNames, savedWorldId, withRememberedNames, withoutMemory,
} from './mazeObstacleMemory.js';
import { instantiateTileGridLibraryEntry, instantiateTileGridLibraryEntryForSpecs } from './mazeLibraryEntry.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { markRememberedObstacles } from '../../../scripts/procgen/make-seedling-playthrough-maze.mjs';

const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const ROOMS = Object.entries(RULES.preset_sidecars['1']).filter(([, s]) => s.playable_payload)
    .map(([region, s]) => ({ region, payload: s.playable_payload, world: deserializeMazeWorld(s.playable_payload) }));
const MARKED = ROOMS.filter((r) => Object.values(r.payload.obstacleLib ?? {}).some((e) => e.memory));
const ALL_ITEMS = new Map(Object.values(RULES.items['1']).filter((i) => !i.event).map((i) => [i.name, i.max_count ?? 1]));
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const at = (world, cell) => world.obstacleLib[world.obstacles.get(cell)];
const rocksOf = ({ world }) => [...world.obstacles.keys()].filter((c) => at(world, c).memory && at(world, c).struck_by);
const chestsOf = ({ world }) => [...new Set([...(world.entryGates?.keys() ?? [])].filter((k) => world.obstacleLib[world.entryGates.get(k)]?.memory)
    .map((k) => k.slice(0, k.lastIndexOf(','))))];
const ROCKS = MARKED.flatMap((r) => rocksOf(r).map((cell) => ({ ...r, cell })));
const CHESTS = MARKED.flatMap((r) => chestsOf(r).map((cell) => ({ ...r, cell })));
const payloadOf = (doc) => ({ source: 'a.json', rawJsonData: doc, selectedPlayerInfo: { playerId: '1' } });
const visit = (room, memory) => openCells(createState(room.world), rememberedCells(room.world, room.region, memory.has));
/** The sides a fresh visitor can step onto `cell` from. */
const sides = (room, cell, memory) => {
    const [x, y] = cell.split(',').map(Number);
    const evaluateRule = withRememberedNames((rule) => evaluateRuleAgainstInventory(rule, ALL_ITEMS), rememberedNames(room.world, room.region, memory.has));
    return Object.entries(DIRS).filter(([dir, [dx, dy]]) => {
        if (!isFloor(room.world, x - dx, y - dy)) return false;
        const s = visit(room, memory);
        s.player_pos = { x: x - dx, y: y - dy };
        return step(room.world, s, dir, ALL_ITEMS, { evaluateRule }) !== null;
    }).map(([dir]) => dir);
};

describe('what the preset marks', () => {
    it('is the saved rocks and the chests with a shut side, 21 and 7, and not the rocks of L92 (tag -1)', () => {
        // ⛓ rules-l0-rock-west (⚖ the maintainer 2026-12-22): 20 → 21 rocks. L0's east rock carries no event now, so the maze's own list keeps it.
        expect([ROCKS.length, CHESTS.length]).toEqual([21, 7]);
        const l92 = ROOMS.filter((r) => r.payload.level === 92).flatMap((r) => [...r.world.obstacles.keys()].map((c) => at(r.world, c)));
        expect(l92.filter((e) => e.kind === 'rock').length).toBeGreaterThan(0);
        expect(l92.some((e) => e.memory)).toBe(false);
    });
    it('every mark is exactly `true`, none is on an obstacle with an event, and no name is an AP item or location', () => {
        const known = new Set([...Object.keys(RULES.items['1']), ...Object.values(RULES.regions['1']).flatMap((r) => r.locations.map((l) => l.name))]);
        for (const { payload } of MARKED) {
            for (const e of Object.values(payload.obstacleLib).filter((x) => x.memory !== undefined)) {
                expect(e.memory).toBe(true);
                expect(e.event ?? e.events).toBeUndefined();
                if (!e.struck_by) expect(known.has(e.clear_rule.args.item_name)).toBe(false);
            }
        }
    });
    it('the maker refuses two rocks of one library entry that differ in their save flag', () => {
        const payload = { level: 1, obstacleLib: { r: { kind: 'rock' } }, obstacles: [{ x: 0, y: 0, id: 'r' }, { x: 1, y: 0, id: 'r' }] };
        const map = (tags) => ({ levels: [{ level: 1, entities: tags.map((tag, x) => ({ type: 'breakablerock', x: x * 16, y: 0, attrs: { tag: String(tag) } })) }] });
        const doc = () => ({ preset_sidecars: { 1: { a: { playable_payload: structuredClone(payload) } } } });
        expect(markRememberedObstacles(doc(), map([1, 2])).rocks).toHaveLength(2);
        expect(markRememberedObstacles(doc(), map([-1, -1])).rocks).toHaveLength(0);
        expect(() => markRememberedObstacles(doc(), map([1, -1]))).toThrow(/differ in their save flag/);
    });
});

describe('remembering', () => {
    it.each(ROCKS.map((r) => [`L${r.payload.level} ${r.cell}`, r]))('rock %s: a real strike is remembered, and only that rock is open on the next visit', (_, room) => {
        const memory = createObstacleMemory();
        const [x, y] = room.cell.split(',').map(Number);
        let hit = null;
        for (let px = x - 3; px <= x + 3 && !hit; px += 1) for (let py = y - 3; py <= y + 3 && !hit; py += 1) {
            if (!isFloor(room.world, px, py)) continue;
            for (const facing of Object.keys(DIRS)) for (const use of worldInputs(room.world).filter((i) => !DIRS[i])) {
                const s = { ...createState(room.world), player_pos: { x: px, y: py }, facing };
                const t = step(room.world, s, use, ALL_ITEMS);
                if (t?.broken.includes(room.cell) && !hit) hit = [s, t];
            }
        }
        expect(hit).not.toBeNull();
        const places = placesOpened(room.world, room.region, ...hit);
        expect(places).toContain(placeOf(room.world, room.region, room.cell));
        expect(places).toHaveLength(hit[1].broken.filter((c) => at(room.world, c).memory).length);
        memory.add([placeOf(room.world, room.region, room.cell)]);
        expect(visit(room, memory).broken).toEqual([room.cell]);
        expect(createState(room.world).broken).toEqual([]);
    });
    it.each(CHESTS.map((r) => [`L${r.payload.level} ${r.cell}`, r]))('chest %s: stepping on it opens its shut sides, and no other chest\'s', (_, room) => {
        const memory = createObstacleMemory();
        const before = sides(room, room.cell, memory);
        expect(before.length).toBeGreaterThan(0);
        const [x, y] = room.cell.split(',').map(Number);
        const [dx, dy] = DIRS[before[0]];
        const s = { ...createState(room.world), player_pos: { x: x - dx, y: y - dy } };
        const t = step(room.world, s, before[0], ALL_ITEMS);
        expect(placesOpened(room.world, room.region, s, t)).toEqual([placeOf(room.world, room.region, room.cell)]);
        memory.add(placesOpened(room.world, room.region, s, t));
        expect(sides(room, room.cell, memory).length).toBeGreaterThan(before.length);
        for (const other of CHESTS.filter((c) => c !== room && c.region !== room.region)) expect(rememberedNames(other.world, other.region, memory.has).size).toBe(0);
    });
    it('a refused step, a wait and an arrival remember nothing', () => {
        const room = CHESTS[0];
        const [x, y] = room.cell.split(',').map(Number);
        const s = { ...createState(room.world), player_pos: { x, y } };
        expect(placesOpened(room.world, room.region, s, null)).toEqual([]);
        expect(placesOpened(room.world, room.region, null, s)).toEqual([]);
        expect(placesOpened(room.world, room.region, s, { ...s, turn: 1 })).toEqual([]);
    });
    it('every region of one shared level names its rocks alike, whichever region the player is in', () => {
        const room = ROCKS.find((r) => r.world.sharedWorld?.regions.length > 1);
        expect(new Set(room.world.sharedWorld.regions.map((region) => placeOf(room.world, region, room.cell))).size).toBe(1);
        expect(new Set(ROCKS.map((r) => placeOf(r.world, r.region, r.cell))).size).toBe(ROCKS.length);
    });
});

describe('the list\'s life', () => {
    const P = 'level_16|6,5';
    const started = (doc = RULES) => { const m = createObstacleMemory(); m.noteRules(payloadOf(doc)); m.add([P]); return m; };
    it('other rules and another slot forget it for good', () => {
        for (const other of [{ ...payloadOf(RULES), source: 'b.json' }, { ...payloadOf(RULES), selectedPlayerInfo: { playerId: '2' } }]) {
            const m = started();
            m.noteRules(other);
            m.restore();
            expect(m.list()).toEqual([]);
        }
    });
    it('another world forgets it for good, also from a file loaded the same way (one source name)', () => {
        const other = structuredClone(RULES);
        other.seed_name = 'another seed';
        const m = started();
        m.noteRules(payloadOf(other));
        m.restore();
        expect(m.list()).toEqual([]);
        m.noteRules(payloadOf(RULES));
        m.restore();
        expect(m.list()).toEqual([]);
    });
    it('a document with no world for the slot takes no saved list', () => {
        const m = createObstacleMemory();
        m.noteRules({ source: 'x', rawJsonData: {}, selectedPlayerInfo: { playerId: '1' } });
        expect(m.load({ world: null, open: [P] })).toBe(false);
        expect(m.list()).toEqual([]);
    });
    it('the same rules loaded again empty it, and it comes back when the events are applied again', () => {
        const m = started();
        m.noteRules(payloadOf(RULES));
        expect(m.list()).toEqual([]);
        m.restore();
        expect(m.list()).toEqual([P]);
    });
    it('a reconnect keeps it', () => { const m = started(); m.restore(); expect(m.list()).toEqual([P]); });
    it('a saved list replaces what is open, whatever file name the same world came from', () => {
        const saved = JSON.parse(JSON.stringify(started().save()));
        const m = createObstacleMemory();
        m.noteRules({ ...payloadOf(structuredClone(RULES)), source: 'json' });
        m.add(['level_16|7,5']);
        expect(m.load(saved)).toBe(true);
        expect(m.list()).toEqual([P]);
        m.restore();
        expect(m.list()).toEqual([P]);
    });
    it('a list for another world, or no list, changes nothing', () => {
        const other = structuredClone(RULES);
        const l = Object.values(other.regions['1']).flatMap((r) => r.locations).filter((x) => x.id);
        [l[0].item, l[1].item] = [{ ...l[0].item, name: 'Fire' }, { ...l[1].item, name: 'Wand' }];
        expect(savedWorldId(other, '1')).not.toBe(savedWorldId(RULES, '1'));
        const m = started();
        for (const data of [started(other).save(), null, undefined, {}, { world: savedWorldId(RULES, '1') }, { world: null, open: ['x'] }]) expect(m.load(data)).toBe(false);
        expect(m.list()).toEqual([P]);
    });
    it('a list that comes before any rules waits for the first ones, and no longer', () => {
        const saved = started().save();
        const m = createObstacleMemory();
        expect(m.load(saved)).toBe(false);
        m.noteRules(payloadOf(RULES));
        expect(m.list()).toEqual([P]);
        const n = createObstacleMemory();
        n.load(saved);
        n.noteRules({ source: 'x', rawJsonData: { regions: { 1: {} } }, selectedPlayerInfo: { playerId: '1' } });
        n.noteRules(payloadOf(RULES));
        expect(n.list()).toEqual([]);
    });
});

describe('withoutMemory', () => {
    it('gives every room back as the projection made it before the marks', () => {
        expect(MARKED.length).toBeGreaterThan(0);
        for (const { payload } of MARKED) {
            const clean = withoutMemory(payload);
            expect(JSON.stringify(clean)).not.toContain('"memory"');
            const doc = { preset_sidecars: { 1: { r: { playable_payload: structuredClone(clean) } } } };
            markRememberedObstacles(doc);
            expect(doc.preset_sidecars['1'].r.playable_payload).toEqual(payload);
        }
        const plain = ROOMS.find((r) => !MARKED.includes(r)).payload;
        expect(withoutMemory(plain)).toBe(plain);
    });
    it.each([
        ['spiral', instantiateTileGridLibraryEntry], ['sphere', instantiateTileGridLibraryEntryForSpecs],
    ])('a room placed by the %s hook carries neither a mark nor an event name', (_, place) => {
        const payload = structuredClone(MARKED[0].payload);
        const rock = Object.values(payload.obstacleLib).find((e) => e.struck_by && !e.memory)
            ?? Object.values(payload.obstacleLib).find((e) => e.struck_by);
        rock.events = [{ name: 'an event of its own' }];
        let placed = null;
        const deserialize = (p) => { placed = JSON.stringify(p); throw new Error('placed'); };
        expect(() => place({ entry_id: 'e', payload }, {}, { deserialize, extract: () => null, substrate: 'maze' })).toThrow('placed');
        expect(JSON.stringify(payload)).toMatch(/"memory":true.*an event of its own|an event of its own.*"memory":true/);
        expect(placed).not.toContain('"memory"');
        expect(placed).not.toContain('an event of its own');
    });
});

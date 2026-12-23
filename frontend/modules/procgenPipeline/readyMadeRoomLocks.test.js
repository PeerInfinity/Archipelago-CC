/**
 * Ready-made rooms (region-atlas and room-pack) in a grown world have the plan's locks on their floor (⚖ the maintainer
 * 2026-12-23): the exit the plan charges for can't be stepped on without its items, as in a generated room. And no lock
 * shuts a player in: a room is not used in a way where every step off the way in is a door that can be shut.
 * The worlds are WALKED (`mazeDoorWalk.fixture.js`); the rules alone never showed the fault.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    describe, it, expect, beforeAll,
} from 'vitest';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { room } from '../mazeRoom/mazeDerivationStatus.fixture.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { lockExit } from '../mazeRoom/mazeLibraryEntry.js';
import { mazeSpawn } from '../mazeRoom/mazeArrival.js';
import { createState, step } from '../mazeRoom/mazeRoomEngine.js';
import { buildWarehouse, arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { buildRunFromState, runPresetHeadless } from './presetRun.js';
import { buildRulesJson, growSpheres } from './procgenPipelineEngine.js';
import { compareSpheresToPlan, computeItemSpheres, planSpheres } from './spherePlanner.js';
import { sortAtlasRegionsIntoSpheres } from './sphereAtlasSorter.js';
import { SLOT_MISS, floorBeside } from './librarySlotFit.js';
import { checkMazeDoors } from './mazeDoorWalk.fixture.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
const POOL = JSON.parse(read('atlas-pools/seedling-atlas-pool.json'));
const DEMO = parseRegionLibrary(read('region-libraries/demo-maze-pack.json')).library;
const COMMITTED = JSON.parse(read('presets/seedling_atlas_sphere/AP_1/AP_1_rules.json'));
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const holds = (rule, held) => evaluateRuleAgainstInventory(rule, held);

function pack(name, rows, tokens = {}) {
    const payload = room(rows, tokens);
    payload.exits.forEach((e) => { e.side = e.y === 0 ? 'N' : e.x === 0 ? 'W' : e.y === payload.height - 1 ? 'S' : 'E'; });
    const r = parseRegionLibrary(JSON.stringify({ ...oneRoomLibrary(name, payload), name }), { restamp: true });
    if (!r.ok) throw new Error(r.errors.join('; '));
    return r.library;
}
/** Two openings side by side on the west wall, a red door on the only other step off the upper one. */
const PINCH = pack('pinch', ['#######', 'Xr.P.L#', 'X.....#', '#.....#', '#.L...#', '#.....#', '###X###'], { r: { obstacle: 'door_red' } });

const FIVE = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
async function packWorld(seed, library, { count = 3, maze = 3, params = {} } = {}) {
    const { width, height } = library.entries[0].region_size ?? library.entries[0].payload;
    return (await runPresetHeadless(buildRunFromState({
        mode: 'sphereGrowth',
        params: { seed, regionWidth: width, regionHeight: height, startSubstrate: maze ? 'maze' : 'auto', ...params },
        scenario: { items: FIVE, obstacles: {} },
        substrateQuotas: maze ? { maze } : {}, substrateMix: {}, substrateMode: 'quotas',
    }, { resolvedLibraries: [{ library, count, source: 'adhoc' }] }))).rulesJson;
}
function atlasWorld(seed) {
    const plan = planSpheres({ itemPool: FIVE, sphereCount: 3, victoryItem: 'victory', seed });
    const sorted = sortAtlasRegionsIntoSpheres(plan, POOL, { quota: POOL.entries.length });
    const { grid, startCell, tree } = growSpheres({
        regionSize: { width: 8, height: 6 },
        seed,
        growthParams: {
            spherePlan: plan,
            substrateQuotas: { maze: 6, 'atlas:seedling': POOL.entries.length },
            substrateConfig: { seedling: { atlasDoc: POOL } },
            atlasAssignments: sorted.assignments,
            startSubstrate: 'maze',
            maxItemsPerRegion: 2,
            fillerCount: 3,
        },
    });
    return { plan, tree, doc: () => buildRulesJson(grid, { startCell, seed, completionConditionItem: 'victory' }) };
}

/** The doors on from a ready-made room that ask for something: `{name, x, y, to, rule, lock}`. */
function pricedDoors(doc, isReadyMade) {
    const out = [];
    for (const [name, { playable_payload: p }] of Object.entries(doc.preset_sidecars['1'])) {
        if (!isReadyMade(name, p)) continue;
        for (const e of p.exits) {
            const exit = doc.regions['1'][name].exits.find((x) => x.name === e.exitName);
            if (e.isBackExit || !exit?.access_rule || exit.access_rule.rule === 'True_') continue;
            const on = p.obstacles.find((o) => o.x === e.x && o.y === e.y);
            out.push({
                name, x: e.x, y: e.y, to: e.targetRegion, rule: exit.access_rule, lock: on ? p.obstacleLib[on.id] : null,
            });
        }
    }
    return out;
}
const ofAtlas = (name) => POOL.entries.some((e) => e.entry_id === name);
const ofPack = (library) => (_, p) => library.entries.some((e) => JSON.stringify(e.payload.tiles) === JSON.stringify(p.tiles));
const clean = { early: [], broken: [], shutIn: [] };
const faults = ({ early, broken, shutIn }) => ({ early, broken, shutIn });

/** Every item the rules name, one of each. */
const allItems = (doc) => new Map(Object.values(doc.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => [l.item?.name, 9])).filter(([i]) => i));

/** Stand beside the door and step on it, without and then with its items; come back through it, step off and leave again. */
function tryDoor(doc, door) {
    const warehouse = buildWarehouse(doc, '1', substrateRegistry);
    const { world } = warehouse.get(door.name);
    const [bx, by] = floorBeside(world, door).map((c) => c.split(',').map(Number)).find(([x, y]) => ![...world.exits.values()].some((e) => e.x === x && e.y === y));
    const toward = { '0,-1': 'N', '0,1': 'S', '-1,0': 'W', '1,0': 'E' };
    const on = toward[`${door.x - bx},${door.y - by}`];
    const off = toward[`${bx - door.x},${by - door.y}`];
    const all = allItems(doc);
    const without = new Map([...all].filter(([item]) => !JSON.stringify(door.rule).includes(`"${item}"`)));
    expect(holds(door.rule, without)).toBe(false);
    expect(holds(door.rule, all)).toBe(true);
    const at = (x, y) => ({ ...createState(world), player_pos: { x, y } });
    const back = [...warehouse.get(door.to).world.exits.values()].find((e) => e.targetRegion === door.name);
    const from = arrivedFromFor(warehouse, { sourceRegion: door.to, targetRegion: door.name, exitName: back.exitName });
    const { spawnAt } = mazeSpawn(world, from, door.name);
    const returned = step(world, at(spawnAt.x, spawnAt.y), off, all);
    return {
        without: step(world, at(bx, by), on, without)?.player_pos ?? null,
        with: step(world, at(bx, by), on, all)?.player_pos ?? null,
        landsOn: { x: spawnAt.x, y: spawnAt.y },
        leavesAgain: returned && (step(world, returned, on, all)?.player_pos ?? null),
    };
}
const opens = ({ x, y }) => ({
    without: null, with: { x, y }, landsOn: { x, y }, leavesAgain: { x, y },
});

describe('the doors of real map pieces (atlas)', () => {
    const N = 10;
    const worlds = [];
    beforeAll(() => { for (const s of seeds(N)) { const w = atlasWorld(s); worlds.push({ ...w, doc: w.doc() }); } });

    it('each door the plan charges for has its whole rule as a lock on its own cell', () => {
        const doors = worlds.flatMap(({ doc }) => pricedDoors(doc, ofAtlas));
        expect(doors.length).toBeGreaterThan(N);
        for (const d of doors) expect(d.lock, `${d.name} ${d.x},${d.y}`).toMatchObject({ clear_set_type: 'rule', clear_rule: d.rule });
    });

    it('without the items it can\'t be stepped on, with them it can; whoever comes back through it can leave again', () => {
        const doors = pricedDoors(COMMITTED, ofAtlas).filter((d) => d.rule.rule === 'Has');
        expect(doors.length).toBeGreaterThan(1);
        for (const d of doors) expect(tryDoor(COMMITTED, d), `${d.name} ${d.x},${d.y}`).toEqual(opens(d));
    });

    it('no door opens early, no promise is broken, nobody is shut in, and the spheres are the plan\'s', () => {
        for (const { doc, plan } of worlds) {
            const r = checkMazeDoors(doc);
            expect(faults(r)).toEqual(clean);
            expect(r.refused).toBeGreaterThan(0);
            expect(compareSpheresToPlan(computeItemSpheres(doc), plan)).toEqual([]);
        }
    });

    it('the committed world keeps its word for every item set', () => {
        expect(faults(checkMazeDoors(COMMITTED, { maxSets: 1000 }))).toEqual(clean);
    });

    it('control: with the locks taken off again the walk sees the early doors', () => {
        const bare = structuredClone(COMMITTED);
        for (const d of pricedDoors(bare, ofAtlas)) {
            const p = bare.preset_sidecars['1'][d.name].playable_payload;
            p.obstacles = p.obstacles.filter((o) => o.x !== d.x || o.y !== d.y);
        }
        expect(checkMazeDoors(bare).early.length).toBeGreaterThan(0);
    });

    it('a room whose every step off the way in is a door hosts only a child that adds no lock', () => {
        const small = POOL.entries.filter((e) => {
            const doors = new Set(e.exits.map((x) => `${x.tile.x},${x.tile.y}`));
            return floorBeside(e.payload, e.entrance_tile).every((c) => doors.has(c));
        });
        expect(small.length).toBeGreaterThan(0);
        let hosted = 0;
        for (const s of seeds(40)) {
            const { nodes } = atlasWorld(s).tree;
            for (const n of nodes) {
                const host = small.find((e) => e.entry_id === nodes[n.parent]?.region_id);
                if (!host) continue;
                hosted += 1;
                if (n.gate.length > 0) expect(n.gateRule, `seed ${s} ${n.region_id}`).toEqual(host.exits[0].access_rule);
            }
        }
        expect(hosted).toBeGreaterThan(0);
    });

    it('the mark is written only on such a room\'s doors', () => {
        const plan = planSpheres({ itemPool: FIVE, sphereCount: 3, victoryItem: 'victory', seed: 1 });
        const marked = sortAtlasRegionsIntoSpheres(plan, POOL).assignments
            .flatMap((a) => a.exitEnvelope.filter((slot) => 'shutsIn' in slot).map((slot) => [a.entry_id, slot.shutsIn]));
        expect(new Set(marked.map(([, v]) => v))).toEqual(new Set([true]));
        expect(new Set(marked.map(([id]) => id)).size).toBeLessThan(POOL.entries.length);
    });
});

describe('the doors of pack rooms', () => {
    it('each has its whole rule as a lock, and opens with its items only', async () => {
        const doors = [];
        for (const s of seeds(8)) {
            const doc = await packWorld(s, DEMO, { count: 99, maze: 0 });
            for (const d of pricedDoors(doc, ofPack(DEMO))) {
                doors.push(d);
                expect(d.lock, `seed ${s} ${d.name}`).toMatchObject({ clear_set_type: 'rule', clear_rule: d.rule });
                expect(tryDoor(doc, d), `seed ${s} ${d.name}`).toEqual(opens(d));
            }
        }
        expect(doors.length).toBeGreaterThan(8);
    });

    it('no world stops, and in none does a door open early, a promise break or a player get shut in', async () => {
        for (const s of seeds(12)) {
            for (const opts of [{ count: 3, maze: 5 }, { count: 99, maze: 0 }]) {
                expect(faults(checkMazeDoors(await packWorld(s, DEMO, opts))), `seed ${s}`).toEqual(clean);
            }
        }
    });

    it('a room with two openings side by side keeps a step free: nobody is shut in, and no world stops for it', async () => {
        let placed = 0;
        for (const s of seeds(40)) {
            let doc;
            try {
                doc = await packWorld(s, PINCH, { params: { sphereCount: 4, fillerCount: 1 } });
            } catch (e) {
                expect(e.message, `seed ${s}`).toMatch(/^No room in "pinch" suits /);
                expect(e.message, `seed ${s}`).not.toContain(SLOT_MISS.back.reason);
                continue;
            }
            placed += Object.entries(doc.preset_sidecars['1']).filter(([n, r]) => ofPack(PINCH)(n, r.playable_payload)).length;
            expect(faults(checkMazeDoors(doc)), `seed ${s}`).toEqual(clean);
        }
        expect(placed).toBeGreaterThan(20);
    });

    /** Two rows of floor with openings at both ends of the upper one: the way in's one step is the other opening. */
    const TWO = {
        entry_id: 'two', payload: { ...room(['####', '#P.#', '####']), entrance: { x: 1, y: 1 }, exits: [
            { x: 1, y: 1, side: 'W', exit_id: 'in' }, { x: 2, y: 1, side: 'E', exit_id: 'on' }] },
    };
    const refusal = (children, sure = []) => MAZE.libraryEntryRefusal(TWO, {
        entranceSide: 'W', locationSpecs: [], exitPlans: children.map((side) => ({ side, held: new Map([['key_red', 1]]) })),
        slot: { held: new Map(sure), sure: new Map(sure), world: new Map([['key_red', 1]]) },
    });
    it('an opening no child uses is only floor: such a room still suits a place with no way on', () => {
        expect(refusal([])).toBeNull();
        expect(refusal(['E'])).toEqual(SLOT_MISS.back);
    });
});

describe('lockExit', () => {
    const world = (obstacles = [], obstacleLib = {}) => ({
        exits: new Map([['a', { exit_id: 'a', x: 2, y: 0 }]]), obstacles: new Map(obstacles), obstacleLib,
    });
    it('writes the plain rule gate under a free id, in the place of what stood there', () => {
        const other = { clear_set_type: 'rule', clear_rule: has('b') };
        const shared = { logic_gate_0: other };
        const w = world([['2,0', 'logic_gate_0']], shared);
        expect(lockExit(w, 'a', has('c'))).toEqual({ gate_id: 'logic_gate_1', exit_id: 'a', position: { x: 2, y: 0 }, clear_rule: has('c') });
        expect(w.obstacles.get('2,0')).toBe('logic_gate_1');
        expect(w.obstacleLib.logic_gate_1).toMatchObject({ id: 'logic_gate_1', clear_set_type: 'rule', clear_rule: has('c') });
        expect(shared).toEqual({ logic_gate_0: other });
    });
    it('leaves a cell alone that has this lock already', () => {
        const w = world([['2,0', 'g']], { g: { clear_set_type: 'rule', clear_rule: has('b') } });
        expect(lockExit(w, 'a', has('b'))).toBeNull();
        expect(w.obstacles.get('2,0')).toBe('g');
    });
});

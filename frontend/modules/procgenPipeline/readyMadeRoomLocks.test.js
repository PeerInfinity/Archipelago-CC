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
import { SLOT_MISS, floorBeside, lockMayReplace } from './librarySlotFit.js';
import { checkMazeDoors } from './mazeDoorWalk.fixture.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
const POOL = JSON.parse(read('atlas-pools/seedling-atlas-pool.json'));
const DEMO = parseRegionLibrary(read('region-libraries/demo-maze-pack.json')).library;
const COMMITTED = JSON.parse(read('presets/seedling_atlas_sphere/AP_1/AP_1_rules.json'));
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const holds = (rule, held) => evaluateRuleAgainstInventory(rule, held);

function pack(name, rows, tokens = {}, extra = {}) {
    const payload = room(rows, tokens, extra);
    payload.exits.forEach((e) => { e.side = e.y === 0 ? 'N' : e.x === 0 ? 'W' : e.y === payload.height - 1 ? 'S' : 'E'; });
    const r = parseRegionLibrary(JSON.stringify({ ...oneRoomLibrary(name, payload), name }), { restamp: true });
    if (!r.ok) throw new Error(r.errors.join('; '));
    return r.library;
}
/** Two openings side by side on the west wall, a red door on the only other step off the upper one. */
const PINCH = pack('pinch', ['#######', 'Xr.P.L#', 'X.....#', '#.....#', '#.L...#', '#.....#', '###X###'], { r: { obstacle: 'door_red' } });

/**
 * The same with a red door behind both openings, and one on the south exit: whichever of the two west openings the player
 * comes in by, the other is the only free step, and the south exit is no way in without the red key.
 */
const TWIN = pack('twin', ['#######', 'Xr.P.L#', 'Xr....#', '#.....#', '#.L...#', '#.....#', '###X###'], { r: { obstacle: 'door_red' } },
    { obstacles: [{ x: 3, y: 6, id: 'door_red' }] });

/** A room whose east exit has `door` on its own cell. */
const EAST = { x: 6, y: 5 };
const withEastDoor = (name, rows, door, tokens, extra) => pack(name, rows, tokens, {
    obstacleLib: { odd_door: { id: 'odd_door', name: 'Door', color: '#b07f3f', ...door } }, obstacles: [{ ...EAST, id: 'odd_door' }], ...extra,
});
/** Opened by a block on a button. No pack world takes a room with buttons today (`mazeLostParts.js`); the placement check still answers. */
const BUTTON = withEastDoor('button', ['#######', 'X..B.b#', '#.....#', '#.P...#', '#.L.L.#', '#.....X', '#######'],
    { kind: 'door', clear_set: [['sw_A']] }, { b: { button: 'button_A' } }, { buttonLib: { button_A: { kind: 'button', holds: 'sw_A' } } });
/** Of a kind that is more than an item door, in a room the worlds do take. */
const ODD = withEastDoor('odd', ['#######', 'X.....#', '#.....#', '#.P...#', '#.L.L.#', '#.....X', '###X###'], { kind: 'door', clear_set: [['key_red']] });

const RED_EXIT = pack('red exit', ['#######', '#.....#', '#.....#', '#.P...#', '#.L.L.#', 'X.....X', '#######'], {}, { obstacles: [{ ...EAST, id: 'door_red' }] });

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
            .flatMap((a) => a.exitEnvelope.filter((slot) => 'ownRuleOnly' in slot).map((slot) => [a.entry_id, slot.ownRuleOnly]));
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

    it('a way on never takes the only free step off the way in while another opening can have it', async () => {
        const refusal = (sides) => MAZE.libraryEntryRefusal(TWIN.entries[0], {
            entranceSide: 'W', locationSpecs: [], exitPlans: sides.map((side) => ({ side, gate: ['key_blue'], held: new Map([['key_red', 1], ['key_blue', 1]]) })),
            slot: { held: new Map([['key_red', 1]]), sure: new Map(), world: new Map([['key_red', 1], ['key_blue', 1]]) },
        });
        expect(refusal(['N'])).toBeNull();
        expect(refusal(['N', 'E'])).toEqual(SLOT_MISS.back); // two ways on do need the free step
        let shared = 0;
        for (const s of seeds(40)) {
            let doc;
            try {
                doc = await packWorld(s, TWIN, { params: { sphereCount: 4, fillerCount: 1 } });
            } catch (e) {
                expect(e.message, `seed ${s}`).toMatch(/^No room in "twin" suits /);
                expect(e.message, `seed ${s}`).not.toContain(SLOT_MISS.back.reason);
                continue;
            }
            expect(faults(checkMazeDoors(doc)), `seed ${s}`).toEqual(clean);
            for (const [name, { playable_payload: p }] of Object.entries(doc.preset_sidecars['1'])) {
                if (!ofPack(TWIN)(name, p) || !p.exits.some((e) => !e.isBackExit && e.y === 6)) continue;
                const { x, y } = p.exits.find((e) => e.isBackExit);
                const free = floorBeside(p, { x, y }).filter((c) => !p.obstacles.some((o) => `${o.x},${o.y}` === c));
                expect(free, `seed ${s} ${name}`).toHaveLength(1);
                shared += 1;
            }
        }
        expect(shared).toBeGreaterThan(0);
    });

    it('an item door on the exit\'s own cell gives way to a lock that asks for its key too', async () => {
        let both = 0;
        for (const s of seeds(30)) {
            let doc;
            try {
                doc = await packWorld(s, RED_EXIT, { params: { sphereCount: 4, fillerCount: 1 } });
            } catch (e) {
                expect(e.message, `seed ${s}`).toMatch(/^No room in "red exit" suits /);
                continue;
            }
            expect(faults(checkMazeDoors(doc)), `seed ${s}`).toEqual(clean);
            for (const d of pricedDoors(doc, ofPack(RED_EXIT)).filter((x) => x.x === EAST.x && x.y === EAST.y)) {
                if (JSON.stringify(d.rule) === JSON.stringify(has('key_red'))) continue; // the plan's lock is the red key itself
                both += 1;
                expect(JSON.stringify(d.rule), `seed ${s} ${d.name}`).toContain('"key_red"');
                expect(d.lock, `seed ${s} ${d.name}`).toMatchObject({ clear_set_type: 'rule', clear_rule: d.rule });
            }
        }
        expect(both).toBeGreaterThan(0);
    });

    it('a door a button opens is offered to a child without a lock, never to one behind a lock', () => {
        const refusal = (child) => MAZE.libraryEntryRefusal(BUTTON.entries[0], {
            entranceSide: 'W', locationSpecs: [], exitPlans: [{ side: 'E', held: new Map([['key_red', 1]]), ...child }],
            slot: { held: new Map(), sure: new Map(), world: new Map([['key_red', 1]]) },
        });
        expect(refusal({ gate: [] })).toBeNull();
        expect(refusal({ gate: ['key_red'] })).not.toBeNull();
        expect(refusal({ gate: [], rule: has('key_red') })).not.toBeNull();
    });

    it('a door that is more than an item door stays on its exit, and no lock is missing for it', async () => {
        let locked = 0;
        for (const s of seeds(30)) {
            let doc;
            try {
                doc = await packWorld(s, ODD, { params: { sphereCount: 4, fillerCount: 2 } });
            } catch (e) {
                expect(e.message, `seed ${s}`).toMatch(/^No room in "odd" suits /);
                continue;
            }
            expect(faults(checkMazeDoors(doc)), `seed ${s}`).toEqual(clean);
            for (const [name, { playable_payload: p }] of Object.entries(doc.preset_sidecars['1'])) {
                if (!ofPack(ODD)(name, p)) continue;
                const on = (e) => p.obstacles.find((o) => o.x === e.x && o.y === e.y)?.id;
                expect(on(EAST), `seed ${s} ${name}`).toBe('odd_door');
                locked += p.exits.filter((e) => !e.isBackExit && on(e) && on(e) !== 'odd_door').length;
            }
        }
        expect(locked).toBeGreaterThan(0);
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

describe('lockMayReplace', () => {
    const red = has('key_red');
    const both = { rule: 'And', children: [red, has('b')] };
    const gate = (more = {}) => ({ obstacleLib: { g: { id: 'g', clear_set_type: 'rule', clear_rule: has('b'), ...more } } });
    it('an item door gives way to a rule that asks for as much', () => {
        expect(lockMayReplace({}, null, null)).toBe(true);
        expect(lockMayReplace({}, 'door_red', red)).toBe(true);
        expect(lockMayReplace({}, 'door_red', both)).toBe(true);
        expect(lockMayReplace(gate(), 'g', both)).toBe(true);
    });
    it('it stays where the rule asks for less, or for one of two', () => {
        expect(lockMayReplace({}, 'door_red', null)).toBe(false);
        expect(lockMayReplace({}, 'door_red', has('b'))).toBe(false);
        expect(lockMayReplace({}, 'door_red', { rule: 'Or', children: [red, has('b')] })).toBe(false);
    });
    it('anything that does more than ask for items stays, whatever the rule', () => {
        const more = [{ kind: 'door' }, { kind: 'pull' }, { struck_by: ['b'] }, { activates: 's' }, { memory: true }, { opened_by: 'b' },
            { events: [{ name: 'e', probe: 'N' }] }, { something_new: 1 }];
        for (const m of more) expect(lockMayReplace(gate(m), 'g', both), JSON.stringify(m)).toBe(false);
        expect(lockMayReplace({ ...gate(), buttonLib: { button: { holds: 'b' } } }, 'g', both)).toBe(false);
    });
    it('the atlas sorter marks a door that holds such a thing', () => {
        const pool = structuredClone(POOL);
        const plan = planSpheres({ itemPool: FIVE, sphereCount: 3, victoryItem: 'victory', seed: 1 });
        const envelopes = (p) => sortAtlasRegionsIntoSpheres(plan, p).assignments;
        const plain = envelopes(pool).find((a) => a.exitEnvelope.some((s) => !s.ownRuleOnly && s.access_rule));
        const slot = plain.exitEnvelope.find((s) => !s.ownRuleOnly && s.access_rule);
        const entry = pool.entries.find((e) => e.entry_id === plain.entry_id);
        const { tile } = entry.exits.find((e) => e.exit_id === slot.exit_id);
        entry.payload.obstacleLib[entry.payload.obstacles.find((o) => o.x === tile.x && o.y === tile.y).id].opened_by = 'e';
        const after = envelopes(pool).find((a) => a.entry_id === plain.entry_id).exitEnvelope.find((s) => s.exit_id === slot.exit_id);
        expect(after).toEqual({ ...slot, ownRuleOnly: true });
    });
});

describe('lockExit', () => {
    const world = (obstacles = [], obstacleLib = {}) => ({
        exits: new Map([['a', { exit_id: 'a', x: 2, y: 0 }]]), obstacles: new Map(obstacles), obstacleLib,
    });
    const and = (...children) => ({ rule: 'And', children });
    it('writes the plain rule gate under a free id, in the place of an item door it asks as much as', () => {
        const other = { clear_set_type: 'rule', clear_rule: has('b') };
        const shared = { logic_gate_0: other };
        const w = world([['2,0', 'logic_gate_0']], shared);
        expect(lockExit(w, 'a', and(has('b'), has('c')))).toEqual({ gate_id: 'logic_gate_1', exit_id: 'a', position: { x: 2, y: 0 }, clear_rule: and(has('b'), has('c')) });
        expect(w.obstacles.get('2,0')).toBe('logic_gate_1');
        expect(w.obstacleLib.logic_gate_1).toMatchObject({ id: 'logic_gate_1', clear_set_type: 'rule', clear_rule: and(has('b'), has('c')) });
        expect(shared).toEqual({ logic_gate_0: other });
    });
    it('leaves a button\'s door where it is', () => {
        const w = world([['2,0', 'd']], { d: { kind: 'door', clear_set: [['sw']] } });
        expect(lockExit(w, 'a', has('b'))).toBeNull();
        expect(w.obstacles.get('2,0')).toBe('d');
    });
    it('leaves a cell alone that has this lock already', () => {
        const w = world([['2,0', 'g']], { g: { clear_set_type: 'rule', clear_rule: has('b') } });
        expect(lockExit(w, 'a', has('b'))).toBeNull();
        expect(w.obstacles.get('2,0')).toBe('g');
    });
});

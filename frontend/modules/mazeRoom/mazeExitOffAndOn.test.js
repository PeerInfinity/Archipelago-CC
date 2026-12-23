/**
 * An automatic walk leaves by the exit it stands on with one step off it and one back on (⚖ the maintainer 2026-12-22, "Step,
 * both views"): `planOffAndOn` and the walker. The panel, the Bot's click and the Loops queue are in `mazeExitOffAndOnPanel.test.js`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NO_STEP_OFF, planOffAndOn } from './mazeAutopather.js';
import { mazeSpawn } from './mazeArrival.js';
import { CANT_STEP_OFF, MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { TILE_FLOOR, TILE_WALL, createState, createWorld, deserializeMazeWorld, getExitAt, setConsumableTile, setItem, setManaTile, setObstacle, setTile, step } from './mazeRoomEngine.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import { crossGatePayload, LANE } from './crossGateWorld.testkit.js';

/** 5×5 floor; the player stands on the exit in the middle, (2,2). `walls` and `doors` (`{"x,y": room}`) change neighbours. */
function room({ walls = [], doors = {}, hazards = null } = {}) {
    const world = createWorld(5, 5, { entrance: { x: 2, y: 2 }, itemLib: { gem: { name: 'Gem' } }, exits: [
        { exit_id: 'out', exitName: 'out', x: 2, y: 2, side: 'N', targetRegion: 'Next' },
        ...Object.entries(doors).map(([k, targetRegion]) => ({ exit_id: k, exitName: k, x: +k[0], y: +k[2], side: 'N', targetRegion })),
    ] });
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) setTile(world, x, y, walls.includes(`${x},${y}`) ? TILE_WALL : TILE_FLOOR);
    world.itemLocationNames = new Map();
    if (hazards) world.hazards = hazards;
    return world;
}
const check = (world, k, name = `check ${k}`) => { setItem(world, +k[0], +k[2], 'gem'); world.itemLocationNames.set(k, name); return name; };
const plan = (world, opts) => planOffAndOn(world, createState(world), opts);
const N = '2,1', S = '2,3', E = '3,2', W = '1,2';
/** Two tiles a hazard goes to and fro on: it is on `a` at even turns, on `b` at odd ones. */
const sweep = (a, b, phase = 0) => ({ shape: 'linear', tiles: [a, b].map((k) => ({ x: +k[0], y: +k[2] })), cycleLength: 2, phase });

describe('planOffAndOn: which neighbour', () => {
    it('north, south, east, west: the first that is free', () => {
        const order = [];
        const walls = [];
        for (const k of [N, S, E, W]) { order.push(plan(room({ walls })).join('')); walls.push(k); }
        expect(order).toEqual(['NS', 'SN', 'EW', 'WE']);
        expect(plan(room({ walls }))).toBeNull();
    });

    it('on no exit there is nothing to plan; the world and the state stay as they were', () => {
        const world = room();
        const state = createState(world);
        const before = structuredClone(state);
        planOffAndOn(world, state);
        expect(state).toEqual(before);
        expect(planOffAndOn(world, { ...state, player_pos: { x: 0, y: 0 } })).toBeNull();
    });

    const PUT = {
        'a check': (w, k) => check(w, k),
        'a mana tile': (w, k) => setManaTile(w, +k[0], +k[2], 5),
        'a consumable tile': (w, k) => setConsumableTile(w, +k[0], +k[2], { substrate: 'maze', type: 'x', count: 1 }),
    };
    for (const [what, put] of Object.entries(PUT)) {
        it(`${what}: avoided while another neighbour is free, taken when there is none`, () => {
            const free = room({ walls: [S, E] });
            put(free, N);
            expect(plan(free)).toEqual(['W', 'E']);
            const only = room({ walls: [S, E, W] });
            put(only, N);
            expect(plan(only)).toEqual(['N', 'S']);
        });
    }

    it('a check that is made already counts no more', () => {
        const world = room();
        const name = check(world, N);
        expect(plan(world, { checked: new Set() })).toEqual(['S', 'N']);
        expect(plan(world, { checked: new Set([name]) })).toEqual(['N', 'S']);
    });

    it('the fewest: one with a check is taken before one with a check and mana', () => {
        const world = room({ walls: [E, W] });
        check(world, N);
        setManaTile(world, 2, 1, 5);
        check(world, S);
        expect(plan(world)).toEqual(['S', 'N']);
    });

    it('an exit to another room is never stepped on; a door to the same room will do, and takes the player there', () => {
        expect(plan(room({ doors: { [N]: 'Elsewhere' } }))).toEqual(['S', 'N']);
        expect(plan(room({ walls: [S, E, W], doors: { [N]: 'Elsewhere' } }))).toBeNull();
        const twin = room({ walls: [S, E, W], doors: { [N]: 'Next' } });
        expect(plan(twin)).toEqual(['N', 'S']);
        const left = [];
        const v = new MazeRoomVisualizer({ onExitCross: (e) => left.push([e.exit_id, e.targetRegion]) });
        v.setWorld(twin, 'Here');
        v.walkToTile({ x: 2, y: 2 });
        v.step();
        v.step();
        expect(left).toEqual([[N, 'Next']]);
    });

    it('a moving hazard: another neighbour first, else a turn\'s wait, and the player is not hit', () => {
        // the hazard is on (1,1) and comes to (2,1), north of the exit, as the player would
        expect(plan(room({ hazards: [sweep('1,1', N)] }))).toEqual(['S', 'N']);
        const only = { walls: [S, E, W] };
        expect(plan(room({ ...only, hazards: [sweep('1,1', N)] }))).toEqual(['WAIT', 'N', 'S']);
        // one there at every turn, so waiting doesn't help either: the other neighbour
        expect(plan(room({ hazards: [sweep('1,1', N), sweep('3,1', N, 1)] }))).toEqual(['S', 'N']);
        // that one even with a check and mana on it: a hit is worse than all of those
        const dear = room({ walls: [E, W], hazards: [sweep('1,1', N), sweep('3,1', N, 1)] });
        check(dear, S);
        setManaTile(dear, 2, 3, 5);
        expect(plan(dear)).toEqual(['S', 'N']);
        // a turn later it leaves as the player comes: no wait
        expect(plan(room({ ...only, hazards: [sweep('1,1', N, 1)] }))).toEqual(['N', 'S']);
        // two hazards, one there at every turn: nothing helps, and the walk goes
        expect(plan(room({ ...only, hazards: [sweep('1,1', N), sweep('3,1', N, 1)] }))).toEqual(['N', 'S']);
    });

    it('the line into another region of a shared level: avoided while a plain neighbour is free', () => {
        const level = (walls) => {
            const world = deserializeMazeWorld(crossGatePayload());
            for (const [x, y] of walls) setTile(world, x, y, TILE_WALL);
            return world;
        };
        const at = (world) => ({ ...createState(world), player_pos: { x: 5, y: LANE.exit } });
        const held = { inventory: new Map(), region: 'B', checked: new Set(['Spot in B']) };
        const beside = [[5, LANE.exit - 1], [5, LANE.exit + 1]];
        const free = level(beside);
        expect(planOffAndOn(free, at(free), held)).toEqual(['E', 'W']);
        const only = level([...beside, [6, LANE.exit]]);
        expect(planOffAndOn(only, at(only), held)).toEqual(['W', 'E']);
        // west is no line for a player who is in A
        const mirrored = level([beside[0], beside[1]]);
        expect(planOffAndOn(mirrored, at(mirrored), { ...held, region: 'A' })).toEqual(['W', 'E']);
    });
});

describe('the walker', () => {
    /** A walker over `world`; `said` holds what it told, in order. */
    function walker(world, opts = {}) {
        const said = [];
        const v = new MazeRoomVisualizer({
            onExitCross: (e) => said.push(`exit ${e.targetRegion}`),
            onLocationCheck: (name) => { said.push(`check ${name}`); return true; },
            ...opts,
        });
        v.setWorld(world, 'Here');
        return { v, said, at: () => `${v._state.player_pos.x},${v._state.player_pos.y}` };
    }

    it('asked to leave by the exit it stands on, it moves nobody yet; two steps later it is out, once', () => {
        const { v, said, at } = walker(room());
        v.walkToTile({ x: 2, y: 2, name: 'out' });
        expect([said, at(), v.getState().target]).toEqual([[], '2,2', { x: 2, y: 2, kind: 'walkTo', name: 'out' }]);
        v.step();
        expect([said, at(), !!v.getState().target]).toEqual([[], N, true]);
        v.step();
        expect([said, at(), v.isAwaitingRegionLoad()]).toEqual([['exit Next'], '2,2', true]);
        expect(v.getState().turn).toBe(2);
        v.step();
        expect(said).toEqual(['exit Next']);
    });

    it('Stop between the two steps, then Play: it goes on and is out', () => {
        const { v, said, at } = walker(room());
        v.walkToTile({ x: 2, y: 2 });
        v.step();
        v.stop();
        expect([said, at(), v.isStuck()]).toEqual([[], N, false]);
        v.play();
        expect(v.isRunning()).toBe(true);
        v.step();
        expect(said).toEqual(['exit Next']);
        v.stop();
    });

    it('the plan dropped after the first step (the player played by hand): planned again to the same exit', () => {
        let moved = false;
        const { v, said } = walker(room(), { takeHandPlay: () => { const m = moved; moved = false; return m; } });
        v.walkToTile({ x: 2, y: 2 });
        v.step();
        moved = true;
        v.step();
        expect(said).toEqual(['exit Next']);
    });

    it('a check on the only neighbour is made on the way, and Archipelago\'s open answer does not hold the walk up', () => {
        const world = room({ walls: [S, E, W] });
        const name = check(world, N);
        const { v, said } = walker(world, { apState: () => ({ inventory: new Map(), checked: new Set() }) });
        v.walkToTile({ x: 2, y: 2 });
        v.step();
        expect([said, v.hasOpenCheck(), v.isWaiting()]).toEqual([[`check ${name}`], true, false]);
        v.step();
        expect(said).toEqual([`check ${name}`, 'exit Next']);
    });

    it('the gate refuses before the first step: nobody moves; it refuses at the exit: the player stands beside it', () => {
        for (const [answers, where, asked] of [[['no'], '2,2', 1], [[true, 'no'], N, 2]]) {
            const left = [...answers];
            const { v, said, at } = walker(room(), { exitGate: () => () => left.shift() });
            v.walkToTile({ x: 2, y: 2 });
            v.step();
            v.step();
            expect([said, at(), v.isStuck(), answers.length - left.length]).toEqual([[], where, true, asked]);
            expect(v.getState().log.at(-1).reason).toBe('gated');
        }
    });

    it('no neighbour will do: the walk is stuck where it stands and says why', () => {
        // the one way off is an exit elsewhere; exits elsewhere on two sides and a shut gate on the third
        const gate = room({ walls: [W], doors: { [N]: 'Elsewhere', [S]: 'Elsewhere too' } });
        gate.obstacleLib = { gate: { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Shovel' } } } };
        setObstacle(gate, 3, 2, 'gate');
        for (const world of [room({ walls: [S, E, W], doors: { [N]: 'Elsewhere' } }), gate]) {
            expect(plan(world, { inventory: new Map() })).toBe(NO_STEP_OFF);
            const { v, said, at } = walker(world);
            v.walkToTile({ x: 2, y: 2 });
            expect([said, at(), v.isStuck(), v.getState().log.at(-1).description]).toEqual([[], '2,2', true, CANT_STEP_OFF]);
            v.step();
            v.step();
            expect([said, at()]).toEqual([[], '2,2']);
        }
        expect(plan(gate, { inventory: new Map([['Shovel', 1]]) })).toEqual(['E', 'W']);
    });

    it('no neighbour will do, but Archipelago still has a check to answer: it waits, and the item that comes opens the way', () => {
        const world = room({ walls: [N, S, W] });
        world.obstacleLib = { gate: { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Shovel' } } } };
        setObstacle(world, 3, 2, 'gate');
        const ap = { inventory: new Map(), checked: new Set() };
        const { v, said } = walker(world, { apState: () => ap });
        v._openChecks.add('a check on its way');
        v.walkToTile({ x: 2, y: 2 });
        expect([v.isStuck(), v.isWaiting()]).toEqual([false, true]);
        ap.inventory = new Map([['Shovel', 1]]);
        ap.checked.add('a check on its way');
        v.setInventory(ap.inventory);
        v.onApSnapshot();
        v.step();
        v.step();
        expect(said).toEqual(['exit Next']);
    });

    it('the walker\'s own choice (▶) does not go for the exit it stands on, as before', () => {
        const { v, said, at } = walker(room());
        v.step();
        expect([said, at(), v.isCompleted()]).toEqual([[], '2,2', true]);
    });
});

describe('the generated mazes that ship', () => {
    const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
    const dir = new URL('../../presets/procgen_maze/', import.meta.url);
    const worlds = readdirSync(dir).filter((d) => /^AP_\d+$/.test(d)).map((d) => JSON.parse(readFileSync(new URL(`${d}/${d}_rules.json`, dir), 'utf8')));

    it('straight back out of every room, holding everything: two steps, out by that exit, and a check only where every neighbour has one', () => {
        let seen = 0;
        for (const rules of worlds) {
            const warehouse = buildWarehouse(rules, '1', REGISTRY, { logger: { warn() {} } });
            const all = new Map(Object.keys(rules.items['1']).map((name) => [name, 9]));
            for (const [source, { exits = [] }] of Object.entries(rules.regions['1'])) for (const e of exits) {
                const world = warehouse.get(e.connected_region)?.world;
                if (!world) continue;
                const at = mazeSpawn(world, arrivedFromFor(warehouse, { sourceRegion: source, targetRegion: e.connected_region, exitName: e.name }), e.connected_region).spawnAt;
                const exit = at && getExitAt(world, at.x, at.y);
                if (!exit?.targetRegion) continue;
                seen += 1;
                const said = [];
                const v = new MazeRoomVisualizer({ onExitCross: (x) => said.push(x.targetRegion), onLocationCheck: () => { said.push('check'); return true; } });
                v.setWorld(world, e.connected_region, { spawnAt: at });
                v.setInventory(all);
                v.walkToTile(at);
                expect(said).toEqual([]);
                v.step();
                v.step();
                const start = { ...createState(world), player_pos: { ...at } };
                const plain = ['N', 'S', 'E', 'W'].some((d) => { const s = step(world, start, d, all); return s && !world.itemLocationNames?.has(`${s.player_pos.x},${s.player_pos.y}`); });
                expect(said).toEqual(plain ? [exit.targetRegion] : ['check', exit.targetRegion]);
            }
        }
        expect(seen).toBeGreaterThan(0);
    });
});

/**
 * PULLS IN THE PANEL (slice maze-panel-pulls; ⚖ the maintainer 2026-11-21 "Hybrid + direction check": "waiting pulls you").
 * The Maze panel's keyboard path on the real pull levels of `seedling_playthrough_maze` and on a small built room, with the
 * items held by the server (`externalInventory`) or by the room itself: both must play what the engine plays.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { executeMazeEntry, intendedTileFor, projectActions } from './mazeQueueExecutor.js';
import { describeMazeAction, waitEntry } from './mazeKeys.js';
import { findPath, stateWalkPlanner, stepsToInputs } from './mazeAutopather.js';
import {
    checkPulls, checkSharedWorld, createState, createWorld, deserializeMazeWorld, getExitAt, mazeVisitedKey, setTile, sharedWorldCrossing,
    sharedWorldOwnerAt, step, whyBlocked, worldInputs, TILE_WALL, INPUT_WAIT,
} from './mazeRoomEngine.js';

const SIDECARS = JSON.parse(readFileSync(
    new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8')).preset_sidecars['1'];
const CARRIER = { 77: 'level_77__r2c0', 78: 'level_78__r0c2', 80: 'level_80__r0c2', 108: 'level_108__r2c0' };
const SUIT = 'Dark Suit';
const KEYS = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft', WAIT: ' ' };

/** Every item a gate of the level names, two of each: all of it is open. */
function itemsOf(payload) {
    const names = new Set();
    JSON.stringify(payload.obstacleLib, (k, v) => { if (k === 'item_name') names.add(v); return v; });
    return new Map([...names].map((n) => [n, 2]));
}
const levelWorld = (n) => deserializeMazeWorld(SIDECARS[CARRIER[n]].playable_payload);
const levelItems = (n) => itemsOf(SIDECARS[CARRIER[n]].playable_payload);

let published;
beforeEach(() => { _testOnly_resetModuleState(); published = []; });
afterEach(() => { MazeRoomUI.moduleApis = undefined; });

/** The panel in `world` as `region`, with `items` held by the server or natively, and procgenPlayer's same-world answer. */
function panelIn(world, region, items, { server = true } = {}) {
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    MazeRoomUI.moduleApis = { dispatcher: { publish: (event, data) => {
        published.push({ event, data });
        if (event === 'user:regionMove' && world.sharedWorld?.regions.includes(data.targetRegion)) {
            panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
        }
    } } };
    panel.applyLoadedRegion({ region_id: region, world, arrivedFrom: null });
    panel.externalInventory = server ? new Map(items) : null;
    panel.externalCheckedLocations = new Set();
    if (!server) panel.state.inventory = new Map(items);
    return panel;
}
const press = (panel, keys) => {
    for (const k of keys.split(' ')) panel._handleKeydown({ key: KEYS[k], shiftKey: false, preventDefault: () => {} });
};
const at = (panel) => `${panel.state.player_pos.x},${panel.state.player_pos.y}`;

/** Aim the walker at (x, y) and step it until it is there or stuck. */
const walk = (panel, x, y) => {
    const v = panel._visualizer;
    v.setInventory(panel.externalInventory);
    v.walkToTile({ x, y });
    for (let i = 0; i < 400 && !v.isStuck() && v.getState().target; i++) v.step();
    return v;
};

/** A corridor (y = 1) past two traps in alcoves at (3,2) and (5,2); (4,1) lies in both discs. */
function twoTraps({ start = { x: 1, y: 1 }, item = false } = {}) {
    const rows = ['#########', '#.......#', '###.#.###', '#########'];
    const w = createWorld(9, 4, { entrance: start, exits: [] });
    for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) if (rows[y][x] === '#') setTile(w, x, y, TILE_WALL);
    const gate = (id) => ({ id, kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: SUIT } } });
    w.obstacleLib = { ...w.obstacleLib, a: gate('a'), b: gate('b') };
    const c = (x) => ({ x, y: 1 });
    w.pulls = checkPulls([
        { x: 3, y: 2, from: [c(2), c(3), c(4)], gate: 'a', passes: [{ from: c(1), to: c(2) }], yields: [{ from: c(5), to: c(4) }] },
        { x: 5, y: 2, from: [c(4), c(5), c(6)], gate: 'b', passes: [{ from: c(7), to: c(6) }], yields: [{ from: c(3), to: c(4) }] },
    ], w, 'test');
    if (item) {
        w.items.set('3,2', 'gem');
        w.itemLocationNames = new Map([['3,2', 'The alcove']]);
    }
    return w;
}
const suit = new Map([[SUIT, 1]]);

describe('a WAIT beside an armed trap reels, whoever holds the items', () => {
    for (const server of [true, false]) {
        it(`level 108's ferry is crossed by hand, items held by the ${server ? 'server' : 'room'}`, () => {
            const panel = panelIn(levelWorld(108), CARRIER[108], levelItems(108), { server });
            press(panel, 'E E E E E E E S');
            expect(at(panel)).toBe('8,3');
            for (const [reeled, next] of [['8,5', '8,6'], ['8,8', '8,9']]) {
                press(panel, 'WAIT');
                expect(at(panel)).toBe(reeled);
                press(panel, 'S');
                expect(at(panel)).toBe(next);
            }
            press(panel, 'WAIT');
            expect(at(panel)).toBe('8,11');
            expect(panel._queueRefusal).toBeNull();
        });
    }

    it('without the suit the same WAIT passes a turn and moves nothing', () => {
        const items = levelItems(108);
        items.delete(SUIT);
        const panel = panelIn(levelWorld(108), CARRIER[108], items);
        press(panel, 'E E E E E E E S');
        const { turn } = panel.state;
        press(panel, 'WAIT');
        expect([at(panel), panel.state.turn]).toEqual(['8,3', turn + 1]);
    });

    it('from every armed state the hand can stand in on the four levels, the panel lands where the engine lands', () => {
        let reels = 0;
        for (const n of Object.keys(CARRIER)) {
            const world = levelWorld(n);
            const items = levelItems(n);
            const panel = panelIn(world, CARRIER[n], items);
            for (const p of world.pulls) {
                for (const cell of p.disc) {
                    const [x, y] = cell.split(',').map(Number);
                    const state = createState(world);
                    state.player_pos = { x, y };
                    state.pullArmed = [`${p.x},${p.y}`];
                    const want = step(world, state, INPUT_WAIT, items).player_pos;
                    if (want.x !== x || want.y !== y) reels += 1;
                    panel.state = state;
                    press(panel, 'WAIT');
                    expect(panel.state.player_pos, `level ${n} trap ${p.x},${p.y} from ${cell}`).toEqual(want);
                }
            }
        }
        expect(reels).toBeGreaterThan(0);
    });

    it('reeled onto an item it is an arrival: the check is sent and the cell is read as a step reads it', () => {
        const panel = panelIn(twoTraps({ item: true }), 'R', suit);
        press(panel, 'E WAIT');
        expect(at(panel)).toBe('3,2');
        expect(published.filter((p) => p.event === 'system:locationCheck').map((p) => p.data.locationName)).toEqual(['The alcove']);
    });
});

describe('a WAIT two armed traps contest is refused, and says why', () => {
    const contested = (world) => {
        const s = createState(world);
        s.player_pos = { x: 4, y: 1 };
        s.pullArmed = ['3,2', '5,2'];
        return s;
    };

    it('the executor gives the engine\'s own sentence', () => {
        const world = twoTraps();
        const state = contested(world);
        const out = executeMazeEntry(world, state, waitEntry(), { inventoryOverride: suit });
        expect(out.next).toBeNull();
        expect(out.reason).toBe(`wait blocked: ${whyBlocked(world, state, INPUT_WAIT, suit)}`);
        expect(out.reason).toMatch(/which reels first is not settled/);
    });

    it('the panel shows it and changes nothing; the press is recorded as refused', () => {
        const world = twoTraps();
        const panel = panelIn(world, 'R', suit);
        const state = contested(world);
        panel.state = state;
        press(panel, 'WAIT');
        expect(panel._queueRefusal).toMatch(/^wait blocked: .*which reels first is not settled$/);
        expect(panel.state).toBe(state);
        expect(panel._mazeQueue.snapshot().entries.at(-1).status.state).toBe('failed');
    });
});

describe('the region follows the cell the player lands on, reeled or not', () => {
    const moves = () => published.filter((p) => p.event === 'user:regionMove').map((p) => p.data);
    const region = (r, c) => `level_${r}__${c}`;
    const FERRY = 'E E E E E E E S WAIT S WAIT S WAIT S S S';

    it('level 108: each reel of the ferry is one crossing, over a link the atlas has', () => {
        const panel = panelIn(levelWorld(108), CARRIER[108], levelItems(108));
        press(panel, FERRY);
        expect(at(panel)).toBe('8,14');
        const chain = ['r2c0', 'r5c8', 'r8c8', 'r11c8', 'r14c8'].map((c) => region(108, c));
        expect(moves().map((m) => [m.sourceRegion, m.targetRegion])).toEqual(chain.slice(1).map((t, i) => [chain[i], t]));
        for (const m of moves()) expect(m.exitName, `${m.sourceRegion} > ${m.targetRegion}`).toBeTruthy();
        expect(panel.currentRegionId).toBe(chain.at(-1));
    });

    it('level 80: a reel by a STEP crosses too, and the way back is told', () => {
        const panel = panelIn(levelWorld(80), CARRIER[80], levelItems(80));
        press(panel, 'E E E S S S S');
        expect([at(panel), panel.currentRegionId]).toEqual(['5,6', region(80, 'r6c5')]);
        expect(moves().map((m) => m.targetRegion)).toEqual([region(80, 'r6c5')]);
    });

    it('a recorded ferry crossing replays to the same place with the same region moves', () => {
        const panel = panelIn(levelWorld(108), CARRIER[108], levelItems(108));
        press(panel, FERRY);
        const told = moves();
        const recorded = projectActions(panel._mazeQueue.snapshot().entries);
        const waits = recorded.filter((a) => a.actionType === 'cross' && a.actionId === 'WAIT');
        expect(waits.map((a) => a.params.boundary)).toEqual(['8,5', '8,8', '8,11']);
        expect(describeMazeAction(waits[0])).toBe('cross WAIT → level_108__r5c8');
        published = [];
        const again = panelIn(levelWorld(108), CARRIER[108], levelItems(108));
        expect(again._replaySavedActions(recorded, { instant: true })).toBe(true);
        expect([again._queueRefusal, at(again), again.currentRegionId]).toEqual([null, at(panel), panel.currentRegionId]);
        expect(moves()).toEqual(told.map((m) => ({ ...m, fromLoop: true })));
    });

    for (const [how, keys, last] of [['a WAIT', 'E E E E E E E S', 'WAIT'], ['a step', 'E E E S S S', 'S']]) {
        it(`the loop-mode gate is asked about the reel of ${how} before it happens; refused, nothing changes`, () => {
            const n = last === 'WAIT' ? 108 : 80;
            const panel = panelIn(levelWorld(n), CARRIER[n], levelItems(n));
            press(panel, keys);
            const asked = [];
            panel._crossGate = () => (c) => { asked.push(c); return 'no'; };
            const before = panel.state;
            const copy = structuredClone(before);
            expect(before.pullArmed.length).toBe(1);
            press(panel, last);
            expect(asked).toHaveLength(1);
            expect(asked[0].sourceRegion).toBe(CARRIER[n]);
            expect(asked[0].targetRegion).toBe(sharedWorldOwnerAt(panel.world, ...before.pullArmed[0].split(',').map(Number)));
            expect(panel.state).toBe(before);
            expect(panel.state).toEqual(copy);
            expect(panel.currentRegionId).toBe(CARRIER[n]);
            expect(moves()).toEqual([]);
        });
    }

    /** `twoTraps` cut in two regions: A west of x = `cut`, B from there on, but the alcove (3,2) belongs to `alcove`. */
    const shared = (cut, alcove) => {
        const w = twoTraps();
        const letter = (x, y) => (w.tiles[y * 9 + x] === TILE_WALL ? '.' : (x === 3 && y === 2) ? alcove : x < cut ? 'A' : 'B');
        w.sharedWorld = checkSharedWorld({
            key: 'k', regions: ['A', 'B'], rows: [0, 1, 2, 3].map((y) => Array.from({ length: 9 }, (_, x) => letter(x, y)).join('')),
            entrances: { A: { x: 1, y: 1 }, B: { x: 7, y: 1 } }, links: { 'A>B': 'A -> B', 'B>A': 'B -> A' },
        }, 9, 4, 'test');
        return w;
    };

    it('a step AIMED at another region but reeled back into the player\'s own is no crossing', () => {
        const world = shared(3, 'A');
        const panel = panelIn(world, 'A', suit);
        press(panel, 'E E');                    // (2,1) armed, then (3,1), which B owns: reeled to (3,2), which A owns
        expect(sharedWorldOwnerAt(world, 3, 1)).toBe('B');
        expect([at(panel), panel.currentRegionId, moves().length]).toEqual(['3,2', 'A', 0]);
        expect(panel._mazeQueue.getEntries().map((e) => e.actionType)).toEqual(['move', 'move']);
    });

    it('levels with no pull: every step from every reachable state is judged as by the cell it aims at', () => {
        let crossings = 0;
        for (const [name, s] of Object.entries(SIDECARS)) {
            if (!s.playable_payload) continue;
            const world = deserializeMazeWorld(s.playable_payload);
            if (!world.sharedWorld || world.pulls) continue;
            const items = itemsOf(s.playable_payload);
            const panel = panelIn(world, name, items);
            const seen = new Set();
            const queue = [panel.state];
            for (let h = 0; h < queue.length && h < 300; h++) {
                const from = queue[h].player_pos;
                panel.state = queue[h];
                panel.currentRegionId = sharedWorldOwnerAt(world, from.x, from.y) ?? name;
                for (const input of worldInputs(world)) {
                    const to = intendedTileFor(from, input);
                    const aimed = to === from ? null : sharedWorldCrossing(world, panel.currentRegionId, to.x, to.y);
                    if ('NSEW'.includes(input)) {
                        expect(panel._sharedWorldCrossingFor({ actionType: 'move', actionId: input }), `${name} ${from.x},${from.y} ${input}`).toEqual(aimed);
                        if (aimed) crossings += 1;
                    }
                    const next = step(world, queue[h], input, items);
                    if (next === null || seen.has(mazeVisitedKey(next)) || getExitAt(world, next.player_pos.x, next.player_pos.y)) continue;
                    seen.add(mazeVisitedKey(next));
                    queue.push(next);
                }
                expect(panel._sharedWorldCrossingFor(waitEntry())).toBeNull();
            }
        }
        expect(crossings).toBeGreaterThan(0);
    });
});

describe('the walker and the hand share the armed traps', () => {
    it('level 77: the walker stops in a disc with the trap armed, and a WAIT by hand is reeled', () => {
        const panel = panelIn(levelWorld(77), CARRIER[77], levelItems(77));
        walk(panel, 4, 11);
        expect([at(panel), panel.state.pullArmed]).toEqual(['4,11', ['6,12']]);
        press(panel, 'WAIT');
        expect(at(panel)).toBe('6,12');
    });

    it('level 77: after the walk an arrow key into the disc is pulled too', () => {
        const panel = panelIn(levelWorld(77), CARRIER[77], levelItems(77));
        walk(panel, 4, 11);
        press(panel, 'S');
        expect(at(panel)).toBe('4,12');
        press(panel, 'E');
        expect(at(panel)).toBe('6,12');
    });

    it('a trap the walker disarmed is disarmed for the hand', () => {
        const panel = panelIn(levelWorld(77), CARRIER[77], levelItems(77));
        walk(panel, 4, 11);
        walk(panel, 4, 7);
        expect([at(panel), panel.state.pullArmed]).toEqual(['4,7', []]);
    });
});

describe('the walker plans with the pulls', () => {
    /** The cells the engine can stand on from `state` (an exit ends the walk), by `mazeVisitedKey` search. */
    const reach = (world, state, items) => {
        const seen = new Set([mazeVisitedKey(state)]);
        const queue = [state];
        for (let h = 0; h < queue.length; h++) {
            const { x, y } = queue[h].player_pos;
            if (h > 0 && getExitAt(world, x, y)) continue;
            for (const input of worldInputs(world)) {
                const next = step(world, queue[h], input, items);
                if (next === null || seen.has(mazeVisitedKey(next))) continue;
                seen.add(mazeVisitedKey(next));
                queue.push(next);
            }
        }
        return new Set(queue.map((s) => `${s.player_pos.x},${s.player_pos.y}`));
    };

    for (const n of Object.keys(CARRIER)) {
        for (const suited of [true, false]) {
            it(`level ${n} ${suited ? 'with every item' : 'without the suit'}: it arrives wherever the engine can go, and says "no path" nowhere else`, () => {
                const items = levelItems(n);
                if (!suited) items.delete(SUIT);
                const world = levelWorld(n);
                const cells = reach(world, createState(world), items);
                const panel = panelIn(world, CARRIER[n], items);
                const v = panel._visualizer;
                v._onExitCross = null; // stay in the level
                for (let i = 0; i < world.width * world.height; i++) {
                    const x = i % world.width;
                    const y = Math.floor(i / world.width);
                    if (world.tiles[i] === TILE_WALL) continue;
                    v.reset({ silent: true });
                    v.setRegion(CARRIER[n]);
                    walk(panel, x, y);
                    const { player_pos: p, log } = v.getState();
                    if (cells.has(`${x},${y}`)) expect(`${p.x},${p.y}`, `walk to ${x},${y}`).toBe(`${x},${y}`);
                    else expect(log.at(-1)?.reason, `walk to ${x},${y}`).toBe('unreachable');
                }
            });
        }
    }

    it('over the ferry the walk and the region moves are the hand\'s', () => {
        const panel = panelIn(levelWorld(108), CARRIER[108], levelItems(108));
        walk(panel, 8, 14);
        expect(at(panel)).toBe('8,14');
        expect(published.filter((p) => p.event === 'user:regionMove').map((p) => p.data.targetRegion.split('__')[1]))
            .toEqual(['r5c8', 'r8c8', 'r11c8', 'r14c8']);
    });

    it('a reel the loop-mode gate refuses stops the walk once, by name, where the player stood', () => {
        const panel = panelIn(levelWorld(108), CARRIER[108], levelItems(108));
        let asked = 0;
        panel._crossGate = () => () => { asked += 1; return 'no'; };
        const v = walk(panel, 8, 14);
        for (let i = 0; i < 20; i++) v.step();
        expect([asked, v.isStuck(), at(panel), panel.currentRegionId]).toEqual([1, true, '8,3', CARRIER[108]]);
        expect(v.getState().log.at(-1)).toMatchObject({ reason: 'gated', input: 'WAIT' });
    });

    it('a WAIT the engine refuses stops the walk with the engine\'s sentence', () => {
        const world = twoTraps();
        const panel = panelIn(world, 'R', suit);
        const v = panel._visualizer;
        v.setInventory(suit);
        v._state.player_pos = { x: 4, y: 1 };
        v._state.pullArmed = ['3,2', '5,2'];
        Object.assign(v, { _target: { x: 3, y: 2 }, _plan: [INPUT_WAIT], _planIdx: 0 });
        const why = whyBlocked(world, v._state, INPUT_WAIT, suit);
        v.step();
        expect(v.isStuck()).toBe(true);
        expect(v.getState().log.at(-1).description).toContain(why);
    });

    it('without the suit nothing pulls, and every walk is the one the tile search plans', () => {
        for (const n of Object.keys(CARRIER)) {
            const world = levelWorld(n);
            const items = levelItems(n);
            items.delete(SUIT);
            const opts = { inventory: items, obstacleLib: world.obstacleLib, excludeOtherExits: true };
            const state = createState(world);
            const planner = stateWalkPlanner(world, state, opts);
            for (let i = 0; i < world.width * world.height; i++) {
                const target = { kind: 'tile', x: i % world.width, y: Math.floor(i / world.width) };
                const cells = findPath(world, state.player_pos, target, opts);
                expect(planner(target)?.inputs ?? null, `level ${n} to ${target.x},${target.y}`).toEqual(cells && stepsToInputs(cells.steps));
            }
        }
    });

    it('past its limit it plans as if there were no pulls, and never as "no path" for that alone', () => {
        const world = levelWorld(77);
        const state = createState(world);
        const opts = { inventory: levelItems(77), obstacleLib: world.obstacleLib, excludeOtherExits: true };
        const target = { kind: 'tile', x: 6, y: 18 };
        const cells = findPath(world, state.player_pos, target, opts);
        expect(stateWalkPlanner(world, state, { ...opts, cap: 3 })(target).inputs).toEqual(stepsToInputs(cells.steps));
        expect(stateWalkPlanner(world, state, opts)(target).inputs).not.toEqual(stepsToInputs(cells.steps));
    });
});

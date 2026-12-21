/**
 * PULLS IN THE PANEL (slice maze-panel-pulls; ⚖ the maintainer 2026-11-21 "Hybrid + direction check": "waiting pulls you").
 * The Maze panel's keyboard path on the real pull levels of `seedling_playthrough_maze` and on a small built room, with the
 * items held by the server (`externalInventory`) or by the room itself: both must play what the engine plays.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { executeMazeEntry } from './mazeQueueExecutor.js';
import { waitEntry } from './mazeKeys.js';
import {
    checkPulls, createState, createWorld, deserializeMazeWorld, setTile, step, whyBlocked, TILE_WALL, INPUT_WAIT,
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

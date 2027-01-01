/**
 * AUTOMATIC WALKS IN ROOMS WITH BLOCKS (⚖ the maintainer 2026-12-24, "repair it"): the walker plans with the blocks where they
 * are, so ▶, the Playback Bot and Explore get through a room whose blocks a cell plan pushes into the way. The real panel, walker
 * and Bot in the Seedling playthrough maze, outside Loop mode; `move` stands in for procgenPlayer.
 */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { installRafShim, uninstallRafShim } from '../loops/testHarness.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { arrivedFromFor, buildWarehouse, sharesWorld } from '../procgenPlayer/procgenPlayerEngine.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { findPath, plansByStates, stateWalkPlanner, stepsToActions, stepsToInputs } from './mazeAutopather.js';
import { createState, createWorld, deserializeMazeWorld, hasItemActions, setBlock, setButton, step } from './mazeRoomEngine.js';

vi.mock('../shared/playbackControlBar.js', () => ({ PlaybackControlBar: class {
    constructor({ actions }) { this.actions = actions; }
    setRunning() {} setStatus() {} getElement() { return null; } destroy() {}
} }));

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const regions = new Map(Object.entries(RULES.regions['1']));
let gs, panel, warehouse, moves, hear, unsubs;

function move(data) {
    moves.push(`${data.sourceRegion}>${data.targetRegion}`);
    const { world } = warehouse.get(data.targetRegion);
    if (sharesWorld(warehouse, data.sourceRegion, data.targetRegion)) panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
    else panel.applyLoadedRegion({ region_id: data.targetRegion, world, arrivedFrom: arrivedFromFor(warehouse, data) });
    gs.setCurrentRegion(data.targetRegion);
    hear(data);
}
const snapshot = (items) => ({ inventory: Object.fromEntries(items.map((n) => [n, 1])), checkedLocations: [] });

/** The player has come from `from` into `to` with `items`. */
function enter(from, to, items = []) {
    for (const get of ['getLatestStateSnapshot', 'getSnapshot']) vi.spyOn(stateManagerProxySingleton, get).mockReturnValue(snapshot(items));
    panel.externalInventory = new Map(items.map((n) => [n, 1]));
    panel.externalCheckedLocations = new Set();
    panel._visualizer.setInventory(panel.externalInventory);
    gs.setCurrentRegion(from);
    move({ sourceRegion: from, targetRegion: to, exitName: regions.get(from).exits.find((e) => e.connected_region === to).name });
    moves.length = 0;
}
beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [moves, unsubs, hear] = [[], [], () => {}];
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockReturnValue(new Promise(() => {}));
    warehouse = buildWarehouse(RULES, '1', REGISTRY, { logger: { warn() {} } });
    const bus = { subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} };
    gs = createGameStateSingleton(bus);
    discoveryStateSingleton.eventBus = { publish: () => {} };
    MazeRoomUI.moduleApis = { dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') move(d); }, publishToNextModule: () => {} } };
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    gs.setStartRegions(['Menu']);
});
afterEach(() => { for (const u of unsubs) u(); panel.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

const bar = (name, ...args) => {
    vi.stubGlobal('document', { createElement: () => ({}) });
    panel._renderPlaybackBar();
    vi.unstubAllGlobals();
    panel._playbackBar.actions[name](...args);
};
const lastWords = () => panel._visualizer.getState().log.filter((e) => e.type === 'blocked').at(-1)?.description ?? null;
/** Without the way back, as a player has it who has been through it already. */
const beenBack = (to) => { for (const e of panel.world.exits.values()) if (e.targetRegion !== to) panel._visualizer._visitedExits.add(e.exit_id); };
const SWORD = 'Progressive Sword';
/** [from, room, to, items] */
const WAYS = [['level_7', 'level_8__r1c6', 'level_9', []], ['level_25__r2c7', 'level_22__r8c0', 'level_21', [SWORD]], ['level_30__r0c4', 'level_22__r8c0', 'level_21', [SWORD]]];

/** The other part of a level the way out crosses first. */
const ACROSS = { level_22__r8c0: 'level_22__r0c6', level_8__r1c6: 'level_8__r6c6' };

describe.each(WAYS)('%s into %s, on to %s with %j', (from, room, to, items) => {
    // Instant and ▶ go on in the next room
    const out = () => moves[0] === `${room}>${to}` || (moves[0]?.split('>')[1] === ACROSS[room] && moves[1]?.split('>')[1] === to);
    it.each([['▶', () => bar('play', 20)], ['Instant', () => bar('instant')], ['Step', () => { for (let i = 0; i < 60 && !out(); i++) bar('step'); }]])('%s', (_name, press) => {
        enter(from, room, items);
        beenBack(to);
        press();
        for (let i = 0; i < 400 && !out() && !panel._visualizer.isStuck(); i++) vi.advanceTimersByTime(50);
        expect([lastWords(), out()]).toEqual([null, true]);
    });

    it('the Playback Bot', async () => {
        enter(from, room, items);
        const bot = new PlaybackBotUI({
            getSphereData: () => [], getStaticData: () => ({ regions }), getCurrentRegion: () => gs.getCurrentRegion(),
            getActiveController: () => panel.getPlaybackController(), pathFinder: { findPathWithExits: () => null },
        });
        eventBus.registerPublisher('playback:walkFailed', 'mazeRoom');
        const failed = (d) => bot.onWalkFailed(d);
        eventBus.subscribe('playback:walkFailed', failed, 'test');
        unsubs.push(() => eventBus.unsubscribe('playback:walkFailed', failed, 'test'));
        hear = (d) => bot.onRegionMove(d);
        bot.onRegionMove({ targetRegion: room });
        const [region, exit] = [...regions].flatMap(([n, r]) => r.exits.map((e) => [n, e])).find(([n, e]) => sharesWorld(warehouse, n, room) && e.connected_region === to);
        // the exit may lie in another part of the level: the Bot walks to its cell
        const cell = [...panel.world.exits.values()].find((e) => e.targetRegion === to);
        expect(region === room ? bot.sendByClick({ kind: 'exit', name: exit.name, regionName: room }) : bot.walkToTile(room, cell.x, cell.y)).toEqual({ ok: true });
        for (let i = 0; i < 400 && !out() && !panel._visualizer.isStuck(); i++) await vi.advanceTimersByTimeAsync(50);
        expect([bot.getStatusText()?.startsWith('error') ? bot.getStatusText() : null, lastWords(), out()]).toEqual([null, null, true]);
    });
});

describe('Explore looks at every cell the player can walk to', () => {
    it.each([['level_7', 'level_8__r1c6', []], ['level_9', 'level_8__r6c6', []], ['level_29__r2c2', 'level_22__r0c6', []], ['level_26__r2c4', 'level_25__r3c2', [SWORD]]])('%s into %s with %j', (from, room, items) => {
        panel.fogEnabled = true;
        enter(from, room, items);
        const seen = () => panel.seenTilesByRegion.get(panel._seenSetKey()).size, before = seen();
        panel._onExploreButtonClick();
        for (let i = 0; i < 3000 && panel._directExploreActive; i++) vi.advanceTimersByTime(50);
        expect([panel.message, lastWords()]).toEqual(['Explore complete: no reachable un-seen tiles.', null]);
        expect(seen()).toBeGreaterThan(before);
    });
});

describe('Explore, then out, as the Loops queue asks for it', () => {
    const EXPLORE = { type: 'customAction', actionName: 'explore' };
    /** One visit: the answers of the two actions, what the walker said last, and whether the player got out. */
    function visit(from, room, to, items) {
        panel.fogEnabled = true;
        enter(from, room, items);
        const answers = [], hearAnswer = (d) => answers.push(d.completed);
        for (const [e, m] of [['loops:substrateActionBegan', 'loops'], ['loops:substrateActionCompleted', 'mazeRoom']]) eventBus.registerPublisher(e, m);
        eventBus.subscribe('loops:substrateActionCompleted', hearAnswer, 'test');
        const ask = (action) => {
            const n = answers.length;
            eventBus.publish('loops:substrateActionBegan', { action: { sourceRegion: room, ...action } }, 'loops');
            for (let i = 0; i < 3000 && answers.length === n; i++) vi.advanceTimersByTime(50);
            return answers.at(-1);
        };
        // the exit may lie in the level's other part
        const exit = [room, ACROSS[room]].flatMap((r) => regions.get(r)?.exits ?? []).find((e) => e.connected_region === to).name;
        const said = [ask(EXPLORE)];
        if (said[0]) said.push(ask({ type: 'regionMove', destinationRegion: to, exitUsed: exit, exitName: exit }));
        eventBus.unsubscribe('loops:substrateActionCompleted', hearAnswer, 'test');
        return { said, words: lastWords(), out: moves.at(-1)?.split('>')[1] === to };
    }
    it('Level 8 without Swim: the first Explore is done but shuts the way to Level 9, the next visit goes through', () => {
        const first = visit('level_7', 'level_8__r1c6', 'level_9', []);
        expect([first.said, first.out, first.words]).toEqual([[true, false], false, expect.stringContaining('no path from')]);
        const second = visit('level_7', 'level_8__r1c6', 'level_9', []);
        expect([second.said, second.out]).toEqual([[true, true], true]);
    });
});

describe('Reset lays the blocks where the level has them', () => {
    it('Level 8 with Swim, shut in between two blocks: no way out, with ↺ and ▶ neither; after Reset Player ▶ goes to Level 9', () => {
        enter('level_7', 'level_8__r1c6', ['Progressive Swim']);
        const shutIn = { ...panel._visualizer.getRoomState(), player_pos: { x: 5, y: 3 }, blocks: ['4,2', '4,3'] };
        panel.state = { ...panel.state, ...structuredClone(shutIn) };
        panel._visualizer.adoptRoomState(panel.world, 'level_8__r1c6', shutIn);
        const cell = [...panel.world.exits.values()].map((e) => ({ x: e.x, y: e.y, to: e.targetRegion }));
        for (const c of cell) { panel._visualizer.walkToTile(c); bar('instant'); expect([c.to, moves]).toEqual([c.to, []]); }
        expect(panel._visualizer.isStuck()).toBe(true);
        panel._goalsFrom = 'bot'; // as `_handleWalkToCommand` says it
        bar('reset');
        expect([panel._visualizer.getRoomState().blocks, panel._visualizer.isStuck()]).toEqual([shutIn.blocks, false]);
        bar('instant');
        expect([moves, panel._visualizer.isCompleted()]).toEqual([[], true]);
        panel.rootElement = { focus() {} };
        panel._onResetPlayerClick();
        expect(panel._visualizer.getRoomState().blocks).toEqual([...panel.world.blocks.keys()].sort());
        beenBack('level_9');
        for (let i = 0; i < 60 && !moves.at(-1)?.endsWith('>level_9'); i++) bar('step');
        expect(moves).toEqual(['level_8__r1c6>level_8__r6c6', 'level_8__r6c6>level_9']);
    });
});

/** A row of 5 cells with a block on the third, `more` added. */
const corridor = (more = {}) => {
    const world = Object.assign(createWorld(5, 2, { entrance: { x: 0, y: 0 }, exits: [] }), more);
    setBlock(world, 2, 0);
    return world;
};

describe('which rooms are planned over the engine\'s states', () => {
    const worlds = Object.entries(RULES.preset_sidecars['1']).filter(([, s]) => s.playable_payload).map(([name, s]) => [name, deserializeMazeWorld(s.playable_payload)]);

    it('a room with blocks or a button is; without blocks, buttons, item actions or pulls it is not; with moving hazards never', () => {
        expect(plansByStates(corridor())).toBe(true);
        expect(plansByStates(createWorld(5, 2, { entrance: { x: 0, y: 0 }, exits: [] }))).toBe(false);
        expect(plansByStates(corridor({ hazards: [{ shape: 'linear', tiles: [{ x: 0, y: 1 }, { x: 1, y: 1 }], cycleLength: 2, phase: 0 }] }))).toBe(false);
        const pressed = (more = {}) => { const world = Object.assign(createWorld(5, 2, { entrance: { x: 0, y: 0 }, exits: [] }), more); setButton(world, 2, 0, 'b'); return world; };
        expect([plansByStates(pressed()), plansByStates(pressed({ hazards: [{ shape: 'linear', tiles: [{ x: 0, y: 1 }, { x: 1, y: 1 }], cycleLength: 2, phase: 0 }] }))]).toEqual([true, false]);
        for (const [name, w] of worlds) expect([name, plansByStates(w)]).toEqual([name, w.blocks.size > 0 || w.buttons.size > 0 || hasItemActions(w) || w.pulls?.length > 0]);
    });

    const withBlocks = worlds.filter(([, w]) => w.blocks.size > 0 && !hasItemActions(w) && !(w.pulls?.length > 0));
    it('the playthrough maze has such rooms', () => expect(withBlocks.map(([name]) => name)).toEqual(expect.arrayContaining(['level_8__r1c6', 'level_22__r0c6'])));

    it.each(withBlocks)('%s: every walk to an exit that a cell plan makes is as long as before, and each plan is one the room lets through', (_name, world) => {
        const opts = { inventory: new Map(), obstacleLib: world.obstacleLib, clearanceOpts: { evaluateRule: () => true }, excludeOtherExits: true };
        const run = (inputs) => inputs.reduce((s, i) => s && step(world, s, i, opts.inventory, opts.clearanceOpts), createState(world));
        const plan = stateWalkPlanner(world, createState(world), opts);
        let walked = 0;
        for (const { x, y } of world.exits.values()) {
            const goal = { kind: 'tile', x, y }, cells = findPath(world, createState(world).player_pos, goal, opts), states = plan(goal);
            if (states) expect(run(states.inputs)?.player_pos).toEqual({ x, y });
            if (!cells || !run(stepsToInputs(cells.steps))) continue;
            walked += 1;
            expect(states?.length).toBe(cells.length);
        }
        expect(walked).toBeGreaterThan(0);
    });

    it('a start on an exit cell: the plan leaves it, and goes over no other exit cell', () => {
        const opts = { inventory: new Map(), excludeOtherExits: true }, goal = { kind: 'tile', x: 4, y: 0 };
        const from = (...cells) => {
            const world = corridor();
            for (const [x, y] of cells) world.exits.set(`${x},${y}`, { x, y, exit_id: `${x},${y}` });
            return stateWalkPlanner(world, createState(world), opts)(goal);
        };
        expect(from([0, 0])?.length).toBeGreaterThan(0);
        expect(from([0, 0], [1, 0], [1, 1])).toBeNull();
    });

    it('past its limit of states the plan is the cell plan, as before', () => {
        const world = worlds.find(([name]) => name === 'level_8__r1c6')[1], state = createState(world);
        const opts = { inventory: new Map(), obstacleLib: world.obstacleLib, excludeOtherExits: true };
        const { x, y } = [...world.exits.values()].find((e) => e.targetRegion === 'level_9'), goal = { kind: 'tile', x, y };
        const cells = stepsToInputs(findPath(world, state.player_pos, goal, opts).steps);
        expect(stateWalkPlanner(world, state, { ...opts, cap: 3 })(goal).inputs).toEqual(cells);
        expect(stateWalkPlanner(world, state, opts)(goal).inputs).not.toEqual(cells);
    });
});

describe('a recorded walk is played back step by step, not planned', () => {
    it.each([['level_7', 'level_8__r1c6', 'level_7'], ['level_9', 'level_8__r6c6', 'level_7']])('%s into %s and out to %s, recorded with the cell plan', (from, room, to) => {
        enter(from, room);
        const { x, y } = [...panel.world.exits.values()].find((e) => e.targetRegion === to);
        const recorded = stepsToActions(findPath(panel.world, panel.state.player_pos, { kind: 'tile', x, y }, { excludeOtherExits: true }).steps);
        const planned = vi.spyOn(panel._visualizer, '_planTilePath');
        expect(panel._replaySavedActions(structuredClone(recorded), {})).toBe(true);
        const through = room === 'level_8__r6c6' ? ['level_8__r6c6>level_8__r1c6', `level_8__r1c6>${to}`] : [`${room}>${to}`];
        for (let i = 0; i < 400 && moves.length < through.length; i++) vi.advanceTimersByTime(50);
        expect([moves, planned.mock.calls.length]).toEqual([through, 0]);
    });
});

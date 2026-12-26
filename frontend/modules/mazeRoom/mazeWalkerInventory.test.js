/**
 * What the automatic walker holds. With a room loaded (the panel), only what Archipelago says, as by keyboard, and a walk
 * that outruns Archipelago's answer waits for it. On its own (no `apState`), the cell's item, once per region and cell.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { makeRomConsole } from './romConsole.testkit.js';
import { _testOnly_resetModuleState } from './index.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { createGameStateSingleton } from '../gameState/singleton.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import {
    createWorld, setEntrance, setItem, setObstacle, setTile, TILE_FLOOR, TILE_WALL,
} from './mazeRoomEngine.js';
import { flatStepPrices } from './mazeStepCharge.fixtures.js';

const has = (item_name, count) => ({ rule: 'Has', args: { item_name, ...(count ? { count } : {}) } });

/** A corridor: entrance (0,0), the key cell (2,0), its door (3,0), the goal (5,0). */
function corridor({ rule = has('key_red'), names = true, length = 6, items = { 2: 'key_red', 5: 'gem' }, door = 3 } = {}) {
    const world = createWorld(length, 2, {
        itemLib: { key_red: { name: 'Red Key' }, gem: { name: 'Gem' } },
        obstacleLib: { door_red: { clear_set_type: 'rule', clear_rule: rule } },
        exits: [],
    });
    for (let x = 0; x < length; x++) {
        setTile(world, x, 0, TILE_FLOOR);
        setTile(world, x, 1, TILE_WALL);
    }
    setEntrance(world, 0, 0);
    world.itemLocationNames = new Map();
    for (const [x, id] of Object.entries(items)) {
        setItem(world, Number(x), 0, id);
        if (names) world.itemLocationNames.set(`${x},0`, `at ${x}`);
    }
    if (door !== null) setObstacle(world, door, 0, 'door_red');
    return world;
}

describe('the walker in the panel: Archipelago decides', () => {
    let panel;
    let ap;
    let sent;
    /** The state manager's worker answers the pings sent so far (it has handled every message sent before them). */
    let pings;
    const workerDone = async () => { for (const r of pings.splice(0)) r(); await Promise.resolve(); await Promise.resolve(); };

    const snapshot = () => ({ inventory: { ...ap.inventory }, checkedLocations: [...ap.checked] });
    /** Archipelago speaks: what it gives, and which checks it accepts. */
    const say = ({ give = {}, accept = [] } = {}) => {
        for (const [id, n] of Object.entries(give)) ap.inventory[id] = (ap.inventory[id] ?? 0) + n;
        ap.checked.push(...accept);
        eventBus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() }, 'stateManager');
    };
    const load = (world, region_id = 'R') => panel.applyLoadedRegion({ region_id, world });
    const bar = (cmd, ...args) => panel._visualizerWalk(cmd, ...args);
    const walker = () => panel._visualizer.getState();
    const status = () => panel._buildPlaybackStatus(walker());
    const held = () => Object.fromEntries(panel.externalInventory);

    beforeEach(() => {
        _testOnly_resetModuleState();
        eventBus.registerPublisher?.('stateManager:snapshotUpdated', 'stateManager');
        eventBus.registerPublisher?.('playback:snapshotUpdated', 'mazeRoom');
        eventBus.registerPublisher?.('connection:close', 'client');
        ap = { inventory: {}, checked: [] };
        sent = [];
        pings = [];
        vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockImplementation(() => new Promise((r) => { pings.push(r); }));
        vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(snapshot);
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(snapshot);
        vi.spyOn(MazeRoomUI.prototype, 'apis', 'get').mockReturnValue({
            dispatcher: { publish: (name, data) => { if (name === 'system:locationCheck') sent.push(data.locationName); } },
        });
        panel = new MazeRoomUI(null, {});
        panel.rootElement = { focus() {}, querySelector: () => null };
        panel.render = () => {};
    });
    afterEach(() => {
        panel.destroy();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.each([
        ['another of our own items', { gem: 1 }],
        ['another player\'s item, so nothing for us', {}],
    ])('the cell draws the key and gives %s: the door stays shut', (_what, give) => {
        load(corridor());
        bar('instant');
        expect(sent).toEqual(['at 2']);
        expect(held()).toEqual({});
        expect(walker().inventory.size).toBe(0); // before any answer, the walker holds nothing new either
        say({ give, accept: ['at 2'] });
        expect(held()).toEqual(give);
        expect(Object.fromEntries(walker().inventory)).toEqual(give);
        expect(sent).toEqual(['at 2']);
        expect(walker().player_pos).toEqual({ x: 2, y: 0 });
        expect(status()).toBe('Done.');
    });

    it('passing a cell again adds nothing: a door that wants three stays shut', () => {
        load(corridor({ rule: has('key_red', 3) }));
        for (let i = 0; i < 4; i++) {
            for (const x of [2, 1]) {
                panel._handleWalkToCommand({ kind: 'tile', x, y: 0 });
                bar('instant');
                if (i === 0 && x === 2) say({ give: { key_red: 1 }, accept: ['at 2'] });
            }
        }
        expect(Object.fromEntries(walker().inventory)).toEqual({ key_red: 1 });
        panel._handleWalkToCommand({ kind: 'tile', x: 5, y: 0 });
        expect(walker().stuck).toBe(true);
    });

    it('Instant: key, then its door, with a late answer: it waits, then goes on', () => {
        load(corridor());
        bar('instant');
        expect(walker().player_pos).toEqual({ x: 2, y: 0 });
        expect(walker()).toMatchObject({ waiting: true, completed: false, stuck: false });
        expect(status()).toBe('Waiting for Archipelago to answer a check…');
        say({ give: { key_red: 1 }, accept: ['at 2'] });
        expect(walker().player_pos).toEqual({ x: 5, y: 0 });
        expect(sent).toEqual(['at 2', 'at 5']);
        expect(walker().waiting).toBe(true); // for its own last check
        say({ accept: ['at 5'] });
        expect(status()).toBe('Done.');
        expect(held()).toEqual({ key_red: 1 }); // the cell shows the very item Archipelago gives: still one
        expect(Object.fromEntries(walker().inventory)).toEqual({ key_red: 1 });
    });

    it('Play: the same, on its clock', () => {
        vi.useFakeTimers();
        load(corridor());
        bar('play', 10);
        vi.advanceTimersByTime(2000);
        expect(walker()).toMatchObject({ waiting: true, player_pos: { x: 2, y: 0 } });
        say({ give: { key_red: 1 }, accept: ['at 2'] });
        vi.advanceTimersByTime(2000);
        expect(walker().player_pos).toEqual({ x: 5, y: 0 });
        say({ accept: ['at 5'] });
        vi.advanceTimersByTime(500);
        expect(walker()).toMatchObject({ waiting: false, completed: true, running: false });
    });

    it('Step never walks by itself: the answer ends the waiting, the next press goes on', () => {
        load(corridor());
        for (let i = 0; i < 5; i++) bar('step');
        expect(walker()).toMatchObject({ waiting: true, player_pos: { x: 2, y: 0 } });
        say({ give: { key_red: 1 }, accept: ['at 2'] });
        expect(walker()).toMatchObject({ waiting: false, player_pos: { x: 2, y: 0 } });
        bar('step');
        expect(walker().player_pos).toEqual({ x: 3, y: 0 });
    });

    it('two checks, two answers: the walk is not done while the second is open', () => {
        load(corridor({ items: { 1: 'gem', 2: 'key_red', 5: 'gem' } }));
        bar('instant');
        expect(sent).toEqual(['at 1', 'at 2']);
        say({ give: { gem: 1 }, accept: ['at 1'] });
        expect(walker().waiting).toBe(true);
        say({ give: { key_red: 1 }, accept: ['at 2'] });
        expect(walker().player_pos).toEqual({ x: 5, y: 0 });
    });

    it('a check Archipelago refuses: the walk ends with "Done.", and the place is not drawn as taken', () => {
        load(corridor());
        bar('instant');
        expect([...panel.externalCheckedLocations]).toEqual([]);
        say();
        expect(status()).toBe('Done.');
        expect([...panel.externalCheckedLocations]).toEqual([]);
    });

    it('the check first, the item later: "Done." is lifted, and the player presses', () => {
        load(corridor());
        bar('instant');
        say({ accept: ['at 2'] });
        expect(status()).toBe('Done.');
        say(); // nothing new: still done
        expect(status()).toBe('Done.');
        say({ give: { key_red: 1 } });
        expect(status()).not.toBe('Done.');
        expect(walker()).toMatchObject({ player_pos: { x: 2, y: 0 }, running: false, waiting: false });
        bar('instant');
        expect(walker().player_pos).toEqual({ x: 5, y: 0 });
    });

    it('a place Archipelago already has gets no answer, so nothing waits for one', () => {
        ap.checked.push('at 2');
        load(corridor());
        bar('instant');
        expect(walker()).toMatchObject({ waiting: false, completed: true });
    });

    it('in the NES view: the ROM\'s check is sent once and its answer waited for, as in the JS view', () => {
        const world = corridor();
        load(world);
        const rom = makeRomConsole(world, 'R', { published: (what) => sent.push(`the view: ${what}`) });
        panel._nesView = Object.assign(rom.view, { follow() {}, destroy() {} });
        bar('instant');
        expect([sent, rom.pressed, status()]).toEqual([['at 2'], ['E', 'E'], expect.stringMatching(/^Waiting/)]);
        say({ accept: ['at 2'] });
        expect([sent, status()]).toEqual([['at 2'], 'Done.']);
    });

    it('a check that was never sent is not waited for', () => {
        load(corridor());
        vi.spyOn(MazeRoomUI.prototype, 'apis', 'get').mockReturnValue({});
        bar('instant');
        expect(sent).toEqual([]);
        expect(walker()).toMatchObject({ waiting: false, completed: true });
    });

    it.each([
        ['Stop', () => panel._visualizer.stop()],
        ['Reset', () => panel._visualizer.reset()],
        ['leaving the room', () => load(corridor(), 'elsewhere')],
        ['rules pending', () => panel._haltInputDrivers()],
    ])('%s ends the waiting: the answer moves nobody', (_what, end) => {
        load(corridor());
        bar('instant');
        expect(status()).toMatch(/^Waiting/);
        end();
        expect(status()).not.toMatch(/^Waiting/);
        const before = walker().player_pos;
        say({ give: { key_red: 1 }, accept: ['at 2'] });
        expect(walker()).toMatchObject({ player_pos: before, waiting: false });
    });

    it.each(['instant', 'play'])('%s knows starting items, after a load and after Reset', (how) => {
        vi.useFakeTimers();
        ap.inventory.key_red = 1;
        load(corridor({ items: { 5: 'gem' } }));
        for (let i = 0; i < 2; i++) {
            expect(Object.fromEntries(walker().inventory)).toEqual({ key_red: 1 });
            bar(how, 10);
            vi.advanceTimersByTime(2000);
            expect(walker().player_pos).toEqual({ x: 5, y: 0 });
            panel._visualizer.reset();
            expect(held()).toEqual({ key_red: 1 });
        }
    });

    it('the item of an earlier room at the same spot is not skipped', () => {
        load(corridor({ door: null, items: { 2: 'gem' } }), 'A');
        bar('instant');
        say({ accept: ['at 2'] });
        const next = corridor({ door: null, items: { 2: 'gem' } });
        next.itemLocationNames.set('2,0', 'B at 2');
        load(next, 'B');
        bar('instant');
        expect(sent).toEqual(['at 2', 'B at 2']);
    });

    it('Instant after a bot walk judges the door with the items of now, not of that walk', () => {
        load(corridor({ items: { 5: 'gem' } }));
        panel._handleWalkToCommand({ kind: 'tile', x: 1, y: 0 });
        bar('instant');
        say({ give: { key_red: 1 } });
        panel._visualizer.reset();
        bar('instant');
        expect(walker().player_pos).toEqual({ x: 5, y: 0 });
    });

    it('a walk to a tile behind the door waits while its own check is open, and is stuck when the answer does not open it', () => {
        for (const give of [{ key_red: 1 }, {}]) {
            ap.inventory = {};
            ap.checked = [];
            panel._visualizer.reset();
            load(corridor());
            panel._handleWalkToCommand({ kind: 'tile', x: 2, y: 0 });
            bar('instant');
            panel._handleWalkToCommand({ kind: 'tile', x: 5, y: 0 });
            bar('instant');
            expect(walker()).toMatchObject({ waiting: true, stuck: false });
            say({ give, accept: ['at 2'] });
            expect(walker()).toMatchObject(give.key_red
                ? { player_pos: { x: 5, y: 0 }, stuck: false }
                : { player_pos: { x: 2, y: 0 }, stuck: true, waiting: false });
        }
    });

    it('an answer that comes while the check is being sent counts', () => {
        load(corridor());
        const apis = vi.spyOn(MazeRoomUI.prototype, 'apis', 'get');
        apis.mockReturnValue({ dispatcher: { publish: () => say({ accept: ['at 2'] }) } });
        bar('instant');
        expect(walker()).toMatchObject({ waiting: false, completed: true });
    });

    describe('a check that nobody ever answers', () => {
        let done;
        let failed;
        const onFailed = (data) => failed.push(data.reason);
        const onDone = (data) => done.push(data.completed);
        beforeEach(() => {
            vi.useFakeTimers();
            done = [];
            failed = [];
            eventBus.registerPublisher?.('playback:walkFailed', 'mazeRoom');
            eventBus.registerPublisher?.('loops:substrateActionCompleted', 'mazeRoom');
            eventBus.subscribe('playback:walkFailed', onFailed, 'mazeRoom');
            eventBus.subscribe('loops:substrateActionCompleted', onDone, 'mazeRoom');
            load(corridor());
        });
        afterEach(() => {
            eventBus.unsubscribe('playback:walkFailed', onFailed, 'mazeRoom');
            eventBus.unsubscribe('loops:substrateActionCompleted', onDone, 'mazeRoom');
        });
        const connected = (yes) => vi.spyOn(centralRegistry, 'getPublicFunction')
            .mockImplementation((module, name) => (module === 'client' && name === 'isConnected' ? () => yes : null));
        const loopAction = (x) => panel._onLoopsSubstrateActionBegan({
            action: { type: 'locationCheck', locationName: `at ${x}`, sourceRegion: 'R' },
        });
        const WALKS = {
            'the Playback Bot': {
                go: () => {
                    panel._handleWalkToCommand({ kind: 'location', name: 'at 2' });
                    bar('instant');
                    panel._handleWalkToCommand({ kind: 'location', name: 'at 5' });
                    bar('instant');
                },
                ended: () => failed.length === 1 && /no path/.test(failed[0]),
            },
            'the loop queue': {
                go: () => {
                    loopAction(2);
                    vi.advanceTimersByTime(3000);
                    expect(done).toEqual([true]);
                    loopAction(5);
                },
                ended: () => done.length === 2 && done[1] === false,
            },
            'Instant': { go: () => bar('instant'), ended: () => status() === 'Done.' },
        };
        it.each(Object.keys(WALKS))('offline, %s: waits until the worker has handled the check, then ends as before', async (who) => {
            connected(false);
            WALKS[who].go();
            expect(walker().waiting).toBe(true);
            expect(WALKS[who].ended()).toBe(false);
            await workerDone();
            expect(walker().waiting).toBe(false);
            expect(WALKS[who].ended()).toBe(true);
        });
        it.each(Object.keys(WALKS))('connected, %s: the worker\'s word is not the server\'s; a bounded wait, then the same', async (who) => {
            connected(true);
            WALKS[who].go();
            await workerDone();
            expect(walker().waiting).toBe(true);
            await vi.advanceTimersByTimeAsync(60000);
            expect(walker().waiting).toBe(false);
            expect(WALKS[who].ended()).toBe(true);
        });
        it.each(Object.keys(WALKS))('%s: the connection to the server drops: the waiting ends at once', (who) => {
            connected(true);
            WALKS[who].go();
            expect(walker().waiting).toBe(true);
            eventBus.publish('connection:close', {}, 'client');
            expect(walker().waiting).toBe(false);
            expect(WALKS[who].ended()).toBe(true);
        });
        describe('the Loops queue begins a new loop (Clear Queue, "Rebuild", Restart, out of mana)', () => {
            let resets = 0;
            const newLoop = () => {
                eventBus.registerPublisher?.('gameState:loopReset', 'gameState');
                eventBus.publish('gameState:loopReset', { resetCount: ++resets }, 'gameState');
            };
            const pending = () => panel._mazeQueue.length - panel._mazeQueue.cursor;
            /** The queue walks an open corridor to its end, stopped by `newLoop` on its first cells. */
            const walksToTheEnd = () => {
                load(corridor({ door: null, length: 12, items: { 11: 'gem', 1: 'key_red' } }));
                loopAction(11);
                while (walker().player_pos.x < 3) vi.advanceTimersByTime(20);
            };

            it('the walk it drove stops where it is and answers nothing, then or later', () => {
                walksToTheEnd();
                const at = walker().player_pos.x;
                expect([at, pending() > 0, panel._visualizer.isRunning()]).toEqual([3, true, true]);
                newLoop();
                expect([panel._loopsDrivenAction, pending(), panel._visualizer.isRunning()]).toEqual([null, 0, false]);
                say({ give: { key_red: 1 }, accept: ['at 1'] });
                vi.advanceTimersByTime(60000);
                expect(walker().player_pos.x).toBe(at);
                expect(done).toEqual([]);
            });

            it.each([
                ['its goal is elsewhere', 11],
                ['the player lands on the exit it was walking to', 0],
            ])('the same room loaded again, %s: the ended walk is not taken up, nobody moves or leaves', (_what, goal) => {
                const left = [];
                const world = corridor({ door: null, length: 12, items: { 11: 'gem' } });
                world.exits.set('0,0', { exit_id: 'back', exitName: 'back', x: 0, y: 0, targetRegion: 'Before' });
                load(world);
                panel._visualizer._onExitCross = (exit) => left.push(exit.exit_id);
                loopAction(11);
                while (walker().player_pos.x < 3) vi.advanceTimersByTime(20);
                panel._visualizer.walkToTile({ x: goal, y: 0 });
                newLoop();
                load(world);
                const at = walker().player_pos;
                panel._visualizer.play();
                vi.advanceTimersByTime(60000);
                expect([walker().target, walker().player_pos, left]).toEqual([null, at, []]);
            });

            it('a walk that waits for Archipelago: the waiting ends and answers nothing', () => {
                connected(true);
                WALKS['the loop queue'].go();
                expect(walker().waiting).toBe(true);
                newLoop();
                expect(walker().waiting).toBe(false);
                vi.advanceTimersByTime(60000);
                expect(done).toEqual([true]); // the first action's own
            });

            it('an Explore that waits for Archipelago at its end answers nothing either', () => {
                connected(true);
                panel.fogEnabled = true;
                load(corridor({ door: null }));
                panel._onLoopsSubstrateActionBegan({ action: { type: 'customAction', actionName: 'explore', sourceRegion: 'R' } });
                vi.advanceTimersByTime(5000);
                expect([walker().waiting, panel._loopsDrivenAction?.actionName, done]).toEqual([true, 'explore', []]);
                newLoop();
                vi.advanceTimersByTime(60000);
                expect([walker().waiting, done]).toEqual([false, []]);
            });

            it('the new queue\'s own action walks and answers once', () => {
                walksToTheEnd();
                newLoop();
                loopAction(11);
                vi.advanceTimersByTime(20000);
                expect([walker().player_pos.x, done]).toEqual([11, [true]]);
            });

            it('the Playback Bot\'s walk and the player\'s own are over too (⚖ the maintainer 2026-12-21, 0abe1df1)', () => {
                panel._handleWalkToCommand({ kind: 'location', name: 'at 2' });
                panel._visualizer.play();
                vi.advanceTimersByTime(20);
                const at = walker().player_pos.x;
                expect([panel._visualizer.isRunning(), walker().target !== null]).toEqual([true, true]);
                newLoop();
                vi.advanceTimersByTime(5000);
                expect([panel._visualizer.isRunning(), walker().target, walker().player_pos.x, done]).toEqual([false, null, at, []]);
            });
        });
        it('an item that comes after the wait lifts "Done."', async () => {
            connected(false);
            WALKS.Instant.go();
            await workerDone();
            expect(status()).toBe('Done.');
            say({ give: { key_red: 1 }, accept: ['at 2'] });
            expect(status()).not.toBe('Done.');
        });
        it('an item that comes after the wait does not lift "Stuck" (as before): the player resets, as the line says', async () => {
            connected(false);
            WALKS['the Playback Bot'].go();
            await workerDone();
            expect(walker().stuck).toBe(true);
            say({ give: { key_red: 1 }, accept: ['at 2'] });
            expect(walker().stuck).toBe(true);
            expect(status()).toBe('Stuck. Press ↺, then ▶, to try again from here, or Reset Player to start the room again.');
            bar('reset');
            panel._handleWalkToCommand({ kind: 'location', name: 'at 5' });
            bar('instant');
            expect(walker().player_pos).toEqual({ x: 5, y: 0 });
        });
        it('one of two checks settled: the other is still waited for', () => {
            connected(false);
            load(corridor({ items: { 1: 'gem', 2: 'key_red', 5: 'gem' } }));
            bar('instant');
            panel._visualizer.settleCheck('at 1');
            expect(walker().waiting).toBe(true);
            panel._visualizer.settleCheck('at 2');
            expect(status()).toBe('Done.');
        });
    });

    it('between the check and the answer, a second pass costs a plain step, and the place is not checked again', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 1000;
        const world = corridor({ door: null });
        world.manaEnabled = true;
        load(world);
        panel._loopsDrivenAction = { type: 'customAction', actionName: 'none' };
        const free = flatStepPrices({ tile: 1, check: 100 });
        for (const x of [2, 1, 2, 1]) {
            panel._visualizer.walkToTile({ x, y: 0 });
            bar('instant');
        }
        expect(sent).toEqual(['at 2']);
        expect(gs.getCurrentMana()).toBe(1000 - 100 - 4);
        free();
        panel._loopsDrivenAction = null;
    });

    describe('Explore', () => {
        const explore = () => {
            vi.useFakeTimers();
            load(corridor());
            panel.fogEnabled = true;
            panel._computeVisibleAt = ({ x, y }) => new Set([`${x},${y}`]);
            panel._resolveButtonExploreTarget = () => {
                // the next cell east, unless the door is in the way and shut
                const { x } = panel.state.player_pos;
                if (x >= 5 || (x === 2 && !panel.externalInventory.has('key_red'))) return { alreadyComplete: true };
                return { x: x + 1, y: 0 };
            };
        };
        it('its next leg waits for the answer, then goes on', () => {
            explore();
            panel._onExploreButtonClick();
            vi.advanceTimersByTime(3000);
            expect(panel.state.player_pos).toEqual({ x: 2, y: 0 });
            expect(panel._directExploreActive).toBe(true);
            say({ give: { key_red: 1 }, accept: ['at 2'] });
            vi.advanceTimersByTime(3000);
            expect(panel.state.player_pos).toEqual({ x: 5, y: 0 });
            say({ accept: ['at 5'] });
            expect(panel._directExploreActive).toBe(false);
            expect(panel.message).toMatch(/^Explore complete/);
        });
        it('Stop while it waits ends it, so the button works again', () => {
            explore();
            panel._onExploreButtonClick();
            vi.advanceTimersByTime(3000);
            panel._visualizer.stop();
            expect(panel._directExploreActive).toBe(false);
        });
        it('driven by the loop queue, it reports completion only after the answer, once', () => {
            explore();
            const done = [];
            panel._publishLoopsCompleted = (ok) => done.push(ok);
            panel._loopsDrivenAction = { type: 'customAction', actionName: 'explore' };
            panel._chainExploreOrComplete();
            vi.advanceTimersByTime(3000);
            expect(panel.state.player_pos).toEqual({ x: 2, y: 0 });
            expect(done).toEqual([]);
            say({ accept: ['at 2'] });
            expect(done).toEqual([true]);
        });
    });
});

describe('the walker on its own: the cell\'s item counts, once', () => {
    it('key, then door, in one walk, with nobody to ask', () => {
        const sent = [];
        const v = new MazeRoomVisualizer({ onLocationCheck: (name) => { sent.push(name); } });
        v.setWorld(corridor(), 'R');
        v.instant();
        expect(sent).toEqual(['at 2', 'at 5']);
        expect(v.getState()).toMatchObject({ player_pos: { x: 5, y: 0 }, completed: true, waiting: false });
        expect(Object.fromEntries(v.getState().inventory)).toEqual({ key_red: 1, gem: 1 });
    });

    it.each([true, false])('passing the cell again adds nothing (cells with names: %s)', (names) => {
        const v = new MazeRoomVisualizer({});
        v.setWorld(corridor({ rule: has('key_red', 3), names }), 'R');
        for (let i = 0; i < 4; i++) {
            for (const x of [2, 1]) { v.walkToTile({ x, y: 0 }); v.instant(); }
        }
        expect(v.getState().inventory.get('key_red')).toBe(1);
        v.reset();
        v.walkToTile({ x: 2, y: 0 });
        v.instant();
        expect(v.getState().inventory.get('key_red')).toBe(1);
    });

    it('the same spot in another region is another item', () => {
        const v = new MazeRoomVisualizer({});
        for (const region of ['A', 'B']) {
            v.setWorld(corridor({ names: false, door: null, items: { 2: 'key_red' } }), region);
            v.instant();
        }
        expect(v.getState().inventory.get('key_red')).toBe(2);
    });
});

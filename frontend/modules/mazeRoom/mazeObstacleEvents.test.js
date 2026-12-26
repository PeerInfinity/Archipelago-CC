/**
 * OBSTACLE EVENTS: an opened Seedling obstacle that has an event is collected, so it stays open.
 *
 * Driven on the committed `seedling_playthrough_maze` with the REAL panel and visualizer: each of its 44 events, on
 * the three ways a step happens (hand play, replay, the visualizer's walk). Only the state manager's `checkLocation`
 * and the dispatcher are recorders.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import {
    INPUT_E, USE_PREFIX, createState, deserializeMazeWorld, detectStepEvents, isExit, latchCells, mazeVisitedKey, sharedWorldOwnerAt, sidedOpeners, step, worldInputs,
} from './mazeRoomEngine.js';
import { findPath, inputsToEntries, plansByStates, stateWalkPlanner, stepsToInputs } from './mazeAutopather.js';
import { createLabStrikeTool } from './mazeLabStrikeTools.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { projectActions } from './mazeQueueExecutor.js';
import { cellOfObstacleEvent, createObstacleEventCollector, obstacleEventsOpened, snapshotHoldsEvent } from './mazeObstacleEvents.js';
import { makeRomConsole } from './romConsole.testkit.js';
import { RULES, WAREHOUSE } from './tileArrival.fixture.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';

const GAME_STATE = Object.entries(RULES.regions['1'])
    .flatMap(([region, v]) => (v.locations ?? []).filter((l) => l.event_kind === 'game_state').map((l) => ({ ...l, region })));
// ⛓ rules-near-side-fixes: an event CREDIT (`credit_of`) is a second AP place of an event, never a maze place of its own: the
// maze raises the event under its own name, whichever side opens it. The credits are driven below, as their event.
const EVENTS = GAME_STATE.filter((l) => l.credit_of === undefined).map(({ name, region }) => ({ name, region }));
const CREDITS = GAME_STATE.filter((l) => l.credit_of !== undefined);
const REAL_ITEMS = Object.values(RULES.items['1']).filter((i) => !i.event);

/** What `world` holds that gives the event `name` (from the world, not from a list here), or null. */
function groupIn(world, name) {
    for (const id of new Set(world?.obstacles?.values() ?? [])) {
        const entry = world.obstacleLib[id];
        if (entry.event === name) return 'strike';
        if ((entry.events ?? []).some((ev) => ev.name === name)) return entry.struck_by ? 'rock' : 'door';
    }
    if (world && latchCells(world).some((c) => c.entry.latch.event === name)) return 'button';
    return [...world?.itemLocationNames?.values() ?? []].includes(name) ? 'pickup' : null;
}
/**
 * Where an event is earned in ONE region: { name, region, world, group }. ⛓ rules-pole-credits: an event can have a place in
 * more than one room (a pole struck where it stands, or lit by a button elsewhere), so a place is asked per region, and the
 * two may be of different groups. null when the region's world holds nothing that gives it.
 */
function placeIn(region, name) {
    const world = WAREHOUSE.get(region)?.world;
    const group = groupIn(world, name);
    return group && { name, region, world, group };
}
/** name -> the event's OWN place; a credit's place is the event, earned in the credit's region. */
const PLACES = new Map(EVENTS.map((e) => [e.name, placeIn(e.region, e.name)]).filter(([, place]) => place));
const CREDIT_PLACES = CREDITS.map((c) => ({ credit: c, place: placeIn(c.region, c.credit_of) }));

/** The inventory with every real item and every event but `without`. */
function inventoryWithout(without) {
    const inv = new Map(REAL_ITEMS.map((i) => [i.name, i.max_count ?? 1]));
    for (const { name } of EVENTS) if (!without.includes(name)) inv.set(name, 1);
    return inv;
}

const cellOf = (s) => `${s.player_pos.x},${s.player_pos.y}`;

/** A shortest input list from the region's entrance whose LAST step opens (or picks up) the event. */
function planOpening({ name, region }, inventory) {
    const { world } = placeIn(region, name);
    const start = world.sharedWorld?.entrances?.[region] ?? world.entrance;
    const first = createState(world);
    first.player_pos = { ...start };
    const from = new Map([[mazeVisitedKey(first), null]]);
    const pathTo = (state, input) => {
        const inputs = [input];
        for (let k = mazeVisitedKey(state); from.get(k); k = from.get(k).key) inputs.unshift(from.get(k).input);
        return inputs;
    };
    for (let layer = [first]; layer.length > 0;) {
        const next = [];
        for (const s of layer) {
            for (const input of worldInputs(world)) {
                const t = step(world, s, input, inventory);
                if (!t) continue;
                const picks = detectStepEvents(world, s.player_pos, t.player_pos, inventory)
                    .some((e) => e.type === 'pickup' && world.itemLocationNames.get(`${e.position.x},${e.position.y}`) === name);
                if (picks || obstacleEventsOpened(world, s, t).includes(name)) return { start, inputs: pathTo(s, input) };
                const k = mazeVisitedKey(t);
                if (from.has(k) || isExit(world, t.player_pos.x, t.player_pos.y)) continue;
                from.set(k, { key: mazeVisitedKey(s), input });
                next.push(t);
            }
        }
        layer = next;
    }
    return null;
}

let log; // ['check', name, addItems, force] | ['publish', event, locationName | targetRegion]
beforeEach(() => {
    _testOnly_resetModuleState();
    log = [];
    discoveryStateSingleton.eventBus = { publish: () => {} };
    MazeRoomUI.moduleApis = {
        dispatcher: { publish: (event, d) => log.push(['publish', event, d.locationName ?? d.targetRegion]) },
    };
    vi.spyOn(stateManagerProxySingleton, 'checkLocation').mockImplementation(async (...args) => {
        log.push(['check', ...args]);
        return { success: true };
    });
});
afterEach(() => {
    vi.restoreAllMocks();
    MazeRoomUI.moduleApis = undefined;
});

/** A panel as a loaded region leaves it; the state manager's snapshot holds the same inventory. */
function panelAt(world, region, pos, inventory) {
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot')
        .mockReturnValue({ checkedLocations: [], inventory: Object.fromEntries(inventory) });
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.world = world;
    panel.state = createState(world);
    panel.state.player_pos = { ...pos };
    panel.currentRegionId = region;
    panel.externalInventory = new Map(inventory);
    panel.externalCheckedLocations = new Set();
    return panel;
}

const DRIVES = {
    hand: (panel, inputs) => { for (const e of inputsToEntries(inputs)) panel._pressEntry(e); },
    replay: (panel, inputs) => { panel._replaySavedActions(inputsToEntries(inputs), { instant: true }); },
    visualizer: (panel, inputs) => {
        const v = panel._visualizer;
        const pos = { ...panel.state.player_pos };
        v.setWorld(panel.world, panel.currentRegionId, { spawnAt: pos });
        v.setInventory(new Map(panel.externalInventory));
        v._externallyControlled = true;
        v._target = { x: 0, y: 0 };
        v._plan = inputs;
        v._planIdx = 0;
        for (let i = 0; i < inputs.length; i++) v.step();
    },
};
const checksOf = (name) => log.filter(([kind, n]) => kind === 'check' && n === name);
const published = (name) => log.filter(([kind, , n]) => kind === 'publish' && n === name).map(([, event]) => event);
const eventNamed = (prefix) => EVENTS.find((e) => e.name.startsWith(prefix));
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('every event of the Seedling playthrough maze', () => {
    it('is placed: five pick-ups, the rest opened by a step', () => {
        expect(EVENTS.filter((e) => !PLACES.has(e.name))).toEqual([]);
        const groups = {};
        for (const e of EVENTS) (groups[PLACES.get(e.name).group] ??= []).push(e.name);
        expect(Object.keys(groups).sort()).toEqual(['button', 'door', 'pickup', 'rock', 'strike']);
        expect(groups.pickup).toHaveLength(5);
    });

    for (const ev of EVENTS) {
        it(`${ev.name}: reported once on hand play, replay and the visualizer's walk`, () => {
            const inventory = inventoryWithout([ev.name]);
            const plan = planOpening(ev, inventory);
            expect(plan).not.toBeNull();
            const isPickup = PLACES.get(ev.name).group === 'pickup';
            for (const [how, drive] of Object.entries(DRIVES)) {
                log = [];
                const panel = panelAt(PLACES.get(ev.name).world, ev.region, plan.start, inventory);
                drive(panel, plan.inputs);
                expect(panel._queueRefusal, how).toBeNull();
                // an opened obstacle: one FORCED local check and nothing on the dispatcher;
                // a pick-up cell: the ordinary unforced check, never forced
                expect(checksOf(ev.name), how).toEqual(isPickup ? [] : [['check', ev.name, true, true]]);
                expect(published(ev.name), how).toEqual(isPickup ? ['system:locationCheck'] : []);
                expect(log.filter(([kind, n]) => kind === 'check' && n !== ev.name), how).toEqual([]);
            }
        });
    }
});

describe('a Loops block asks for an event: the walk goes to the obstacle and opens it', () => {
    for (const ev of EVENTS) {
        it(ev.name, () => {
            const { world, group } = PLACES.get(ev.name);
            const inventory = inventoryWithout([ev.name]);
            const target = panelAt(world, ev.region, { x: 0, y: 0 }, inventory)._resolveLoopsActionTarget({ type: 'locationCheck', locationName: ev.name, sourceRegion: ev.region });
            expect(target).toMatchObject({ name: ev.name });
            const cell = `${target.x},${target.y}`;
            if (group === 'pickup') { expect(world.itemLocationNames.get(cell)).toBe(ev.name); return; }
            expect(cellOfObstacleEvent(world, ev.name)).toEqual({ x: target.x, y: target.y });
            const opening = planOpening(ev, inventory);
            if (`${opening.start.x},${opening.start.y}` === cell) return; // the part of the room is the button's cell: coming in is the press
            const first = createState(world);
            first.player_pos = { ...opening.start };
            const at = { inventory, obstacleLib: world.obstacleLib, excludeOtherExits: true }, goal = { kind: 'tile', x: target.x, y: target.y };
            const inputs = plansByStates(world) ? stateWalkPlanner(world, first, at)(goal)?.inputs : stepsToInputs(findPath(world, first.player_pos, goal, at)?.steps ?? []);
            const panel = panelAt(world, ev.region, opening.start, inventory);
            log = [];
            DRIVES.visualizer(panel, inputs);
            expect(checksOf(ev.name)).toEqual([['check', ev.name, true, true]]);
        });
    }
    it('no event of this room: no target', () => {
        const [a, b] = [EVENTS[0], EVENTS.find((e) => PLACES.get(e.name).world !== PLACES.get(EVENTS[0].name).world)];
        expect(cellOfObstacleEvent(PLACES.get(a.name).world, b.name)).toBeNull();
        expect(cellOfObstacleEvent(null, a.name)).toBeNull();
    });
});

describe('⛓ an event credit (rules-near-side-fixes): its event, opened from the credit\'s own region', () => {
    it('the committed maze carries the credits the rules carry', () => expect(CREDITS.length).toBeGreaterThan(0));

    // ⛓ rules-pole-credits: a credit's place is an obstacle opened by a step, never a pick-up: the event's own place may be one
    // (a button in another room), and then the two places stand in two worlds.
    it('is placed in its own region, opened by a step', () => {
        expect(CREDIT_PLACES.filter(({ place }) => !place).map(({ credit }) => credit.name)).toEqual([]);
        expect(CREDIT_PLACES.filter(({ place }) => place.group === 'pickup')).toEqual([]);
        const elsewhere = CREDIT_PLACES.filter(({ credit, place }) => PLACES.get(credit.credit_of).world !== place.world);
        expect(elsewhere.length).toBeGreaterThan(0);
        for (const { credit, place } of elsewhere) {
            expect([place.group, PLACES.get(credit.credit_of).group], credit.name).toEqual(['strike', 'pickup']);
        }
    });

    for (const { credit, place } of CREDIT_PLACES) {
        it(`${credit.name}: reported once, under the event's name, on hand play, replay and the visualizer's walk`, () => {
            const inventory = inventoryWithout([place.name]);
            const plan = planOpening(place, inventory);
            expect(plan).not.toBeNull();
            for (const [how, drive] of Object.entries(DRIVES)) {
                log = [];
                drive(panelAt(place.world, place.region, plan.start, inventory), plan.inputs);
                expect(checksOf(place.name), how).toEqual([['check', place.name, true, true]]);
                expect(log.filter(([kind, n]) => kind === 'check' && n !== place.name), how).toEqual([]);
            }
        });
    }
});

describe('⛓ rules-pole-credits: a pole struck in its own room is remembered', () => {
    const POLES = [...new Set([...WAREHOUSE.keys()].map((r) => WAREHOUSE.get(r).world))]
        .flatMap((world) => Object.values(world.obstacleLib ?? {}).filter((o) => o.kind === 'pole').map((pole) => ({ world, pole })));
    const cellsOf = ({ world, pole }) => [...world.obstacles].filter(([, id]) => id === pole.id).map(([key]) => key);
    /** The cells of the pole's DarkTraps a player beside them can step onto. */
    const openCells = ({ world, pole }, state, inventory) => cellsOf({ world, pole }).filter((key) => {
        const [x, y] = key.split(',').map(Number);
        return [['N', 0, 1], ['S', 0, -1], ['E', -1, 0], ['W', 1, 0]]
            .some(([input, dx, dy]) => step(world, { ...state, player_pos: { x: x + dx, y: y + dy } }, input, inventory));
    });
    /** The thrust from the pole's first stance: { before, after }. */
    const strike = ({ world, pole }, state, action = pole.struck_by[0]) => {
        const [x, y, facing] = pole.struck_from[action][0].split(',');
        const before = { ...state, player_pos: { x: Number(x), y: Number(y) }, facing };
        return { before, after: step(world, before, `${USE_PREFIX}${action}`, inventoryWithout(EVENTS.map((e) => e.name))) };
    };

    it('no pole of the game is lit only by a button elsewhere', () => {
        expect(POLES.length).toBeGreaterThan(0);
        expect(POLES.filter(({ pole }) => pole.opened_by !== undefined || !pole.event).map(({ pole }) => pole.name)).toEqual([]);
    });

    it.each(POLES.map((p) => [p.pole.event, p]))('%s: shut unstruck; the strike opens and reports it; the next visit is open', (event, p) => {
        const none = inventoryWithout(EVENTS.map((e) => e.name));
        expect(openCells(p, createState(p.world), none)).toEqual([]);
        for (const action of Object.keys(p.pole.struck_from)) {
            const { before, after } = strike(p, createState(p.world), action);
            expect(after, action).not.toBeNull();
            expect(openCells(p, after, none).sort()).toEqual(cellsOf(p).sort());
            expect(obstacleEventsOpened(p.world, before, after)).toEqual([event]);
        }
        expect(openCells(p, createState(p.world), new Map([...none, [event, 1]])).sort()).toEqual(cellsOf(p).sort());
    });

    it.each(POLES.map((p) => [p.pole.event, p]))('%s: a second strike closes nothing and reports nothing', (event, p) => {
        const none = inventoryWithout(EVENTS.map((e) => e.name));
        const first = strike(p, createState(p.world)).after;
        const second = strike(p, first);
        expect(openCells(p, second.after ?? first, none).sort()).toEqual(cellsOf(p).sort());
        expect(obstacleEventsOpened(p.world, second.before, second.after)).toEqual([]);
    });
});

describe('what is not reported', () => {
    const lock = eventNamed('L24 flag 0:');
    const openIt = (prefix) => {
        const ev = eventNamed(prefix);
        const inventory = inventoryWithout([ev.name]);
        return { ev, inventory, world: PLACES.get(ev.name).world, ...planOpening(ev, inventory) };
    };

    it('an event already held, on any drive', () => {
        const { ev, inventory, world, start, inputs } = openIt('L12 flag 4:');
        for (const drive of Object.values(DRIVES)) {
            const panel = panelAt(world, ev.region, start, inventory);
            stateManagerProxySingleton.getLatestStateSnapshot.mockReturnValue({ checkedLocations: [ev.name], inventory: {} });
            drive(panel, inputs);
        }
        expect(checksOf(ev.name)).toEqual([]);
    });

    it('a step the engine refuses (no item), and a bump', () => {
        const { ev, world, start, inputs } = openIt('L12 flag 4:');
        for (const drive of Object.values(DRIVES)) drive(panelAt(world, ev.region, start, new Map()), inputs);
        expect(log.filter(([kind]) => kind === 'check')).toEqual([]);
    });

    it('anything while the NES view is up', () => {
        const { ev, inventory, world, start, inputs } = openIt('L0 flag 4:'), opened = [];
        for (const drive of Object.values(DRIVES)) {
            const panel = panelAt(world, ev.region, start, inventory);
            const rom = makeRomConsole(world, ev.region);
            rom.goTo(null, ev.region, start);
            Object.assign(rom, { inventory }).auto('now');
            panel._nesView = Object.assign(rom.view, { destroy() {} });
            drive(panel, inputs);
            opened.push(rom.state.broken.length);
        }
        expect(log).toEqual([]);
        expect(opened).toEqual([0, 0, 1]); // the walker's steps are the ROM's, and its session tells what they opened
    });

    it('anything in a world with no AP state (no playback inventory)', () => {
        const { ev, inventory, world, start, inputs } = openIt('L0 flag 4:');
        const panel = panelAt(world, ev.region, start, inventory);
        panel.state.inventory = new Map(inventory);
        panel.externalInventory = null;
        DRIVES.hand(panel, inputs);
        expect(panel.state.broken).toHaveLength(1);
        expect(log).toEqual([]);
    });

    it('arriving on an obstacle\'s cell, or waiting on it', () => {
        const { world } = PLACES.get(lock.name);
        const [key] = [...world.obstacles].find(([, id]) => (world.obstacleLib[id].events ?? []).some((e) => e.name === lock.name));
        const [x, y] = key.split(',').map(Number);
        const s = createState(world);
        s.player_pos = { x, y };
        expect(obstacleEventsOpened(world, null, s)).toEqual([]);
        expect(obstacleEventsOpened(world, s, { ...s, turn: 1 })).toEqual([]);
    });

    it('a struck rock the player only walks over (L0 flag 4, landed on from level 1\'s door)', () => {
        const { world } = PLACES.get(eventNamed('L0 flag 4:').name);
        const on = createState(world);
        on.player_pos = { x: 5, y: 7 };
        const off = { ...on, player_pos: { x: 5, y: 8 } };
        expect(obstacleEventsOpened(world, off, on)).toEqual([]);
        expect(obstacleEventsOpened(world, on, off)).toEqual([]);
    });

    it('a key-side lock from any other side, with its event not held: the engine refuses the step', () => {
        let seen = 0;
        for (const ev of EVENTS) {
            const { world } = PLACES.get(ev.name);
            for (const opener of sidedOpeners(world).filter((o) => o.event === ev.name)) {
                const [x, y] = opener.key.split(',').map(Number);
                const inventory = inventoryWithout([ev.name]);
                for (const [input, dx, dy] of [['N', 0, 1], ['S', 0, -1], ['E', -1, 0], ['W', 1, 0]]) {
                    const at = { x: x + dx, y: y + dy };
                    // a side nobody can stand on (a wall: no region of the level owns it) is no side
                    if (`${at.x},${at.y}` === opener.stand || !sharedWorldOwnerAt(world, at.x, at.y)) continue;
                    const s = createState(world);
                    s.player_pos = at;
                    expect(step(world, s, input, inventory), `${ev.name} from ${at.x},${at.y}`).toBeNull();
                    expect(step(world, s, input, new Map([...inventory, [ev.name, 1]]))).not.toBeNull();
                    seen += 1;
                }
            }
        }
        expect(seen).toBeGreaterThan(0);
    });
});

describe('a rock, pole or rope made in the lab has no event: it opens, reports nothing, and is shut on the next visit', () => {
    const SWORD = 'Progressive Sword';
    const inventory = new Map([[SWORD, 1]]);
    /** The inputs that break (3,1) from the entrance beside it, found with the engine. */
    const strikeOf = (world) => {
        let layer = [{ state: createState(world), inputs: [] }];
        for (let depth = 0; depth < 3; depth++) {
            const next = [];
            for (const { state, inputs } of layer) {
                for (const input of worldInputs(world)) {
                    const after = step(world, state, input, inventory);
                    if (!after) continue;
                    if (after.broken?.includes('3,1')) return { before: state, after, inputs: [...inputs, input] };
                    next.push({ state: after, inputs: [...inputs, input] });
                }
            }
            layer = next;
        }
        return null;
    };
    const entersFrom2 = (world, state) => step(world, { ...state, player_pos: { x: 2, y: 1 } }, INPUT_E, new Map()) !== null;

    for (const kind of ['rock', 'pole', 'rope']) {
        it.each(Object.keys(DRIVES))(`${kind}, %s`, async (drive) => {
            const world = deserializeMazeWorld(room(['#######', '#.P...X', '#######']));
            const tool = createLabStrikeTool();
            tool.arm(kind);
            tool.pick({ action: null, item: SWORD });
            expect(applyEditOp(world, tool.opAt(world, 3, 1)).ok).toBe(true);
            const opening = strikeOf(world);
            expect(opening, 'the strike opens it').not.toBeNull();
            expect(obstacleEventsOpened(world, opening.before, opening.after)).toEqual([]);

            const panel = panelAt(world, 'lab_room', world.entrance, inventory);
            DRIVES[drive](panel, opening.inputs);
            await settle();
            const played = drive === 'visualizer' ? panel._visualizer.state ?? panel._visualizer._state : panel.state;
            expect(played.broken).toContain('3,1');
            expect(log.filter(([what]) => what === 'check')).toEqual([]);

            expect(entersFrom2(world, played)).toBe(true);
            expect(entersFrom2(world, createState(world))).toBe(false);
        });
    }
});

describe('order and shape', () => {
    it('two events on one cell (level 12 flags 7 and 12): one step reports what it opened, each once', () => {
        const a = eventNamed('L12 flag 7:');
        const b = eventNamed('L12 flag 12:');
        expect(PLACES.get(a.name).world).toBe(PLACES.get(b.name).world);
        const inventory = inventoryWithout([a.name, b.name]);
        const { start, inputs } = planOpening(a, inventory);
        const panel = panelAt(PLACES.get(a.name).world, a.region, start, inventory);
        DRIVES.hand(panel, inputs);
        expect(checksOf(a.name)).toHaveLength(1);
        expect(checksOf(b.name)).toHaveLength(1);
    });

    it('a 4-cell obstacle (level 113\'s final door) walked across reports once', () => {
        const ev = eventNamed('L113 flag 0:');
        const { world } = PLACES.get(ev.name);
        const cells = [...world.obstacles].filter(([, id]) => (world.obstacleLib[id].events ?? []).some((e) => e.name === ev.name));
        expect(cells).toHaveLength(4);
        const inventory = inventoryWithout([ev.name]);
        const { start, inputs } = planOpening(ev, inventory);
        const panel = panelAt(world, ev.region, start, inventory);
        DRIVES.hand(panel, [...inputs, INPUT_E, 'W', INPUT_E]);
        expect(checksOf(ev.name)).toHaveLength(1);
    });

    for (const how of Object.keys(DRIVES)) {
        it(`an opening step that also leaves the room reports first, then moves (${how})`, () => {
            let seen = 0;
            for (const ev of EVENTS.filter((e) => PLACES.get(e.name).group === 'door')) {
                const { world } = PLACES.get(ev.name);
                const exits = [...world.obstacles].filter(([key, id]) => {
                    const [x, y] = key.split(',').map(Number);
                    return isExit(world, x, y) && (world.obstacleLib[id].events ?? []).some((e) => e.name === ev.name);
                });
                for (const [key] of exits) {
                    const [x, y] = key.split(',').map(Number);
                    const inventory = inventoryWithout([ev.name]);
                    for (const [input, dx, dy] of [['N', 0, 1], ['S', 0, -1], ['E', -1, 0], ['W', 1, 0]]) {
                        const s = createState(world);
                        s.player_pos = { x: x + dx, y: y + dy };
                        if (!step(world, s, input, inventory)) continue;
                        const here = [...world.obstacles.keys()].includes(`${x + dx},${y + dy}`);
                        if (here) continue; // already inside the obstacle: not the opening step
                        log = [];
                        DRIVES[how](panelAt(world, ev.region, s.player_pos, inventory), [input]);
                        const order = log.filter(([kind, b]) => (kind === 'check' && b === ev.name) || b === 'user:regionMove')
                            .map(([kind]) => kind);
                        expect(order, `${ev.name} at ${key} by ${input}`).toEqual(['check', 'publish']);
                        seen += 1;
                    }
                }
            }
            expect(seen).toBeGreaterThan(0);
        });
    }
});

describe('the collector', () => {
    const make = (over = {}) => {
        const calls = [];
        const held = [];
        const deps = {
            checkLocation: async (...args) => { calls.push(args); return { success: true }; },
            getSnapshot: () => null,
            onCollected: (n) => held.push(n),
            ...over,
        };
        return { calls, held, collector: createObstacleEventCollector(deps) };
    };

    it('sends in the same tick, forced, and not twice while one is on its way', async () => {
        const { calls, held, collector } = make();
        expect(collector.collect(['a', 'b'])).toEqual(['a', 'b']);
        expect(calls).toEqual([['a', true, true], ['b', true, true]]);
        expect(collector.collect(['a'])).toEqual([]);
        await settle();
        expect(held).toEqual(['a', 'b']);
    });

    it('after a reset took the event away, opening the obstacle again collects it again', async () => {
        let snapshot = null;
        const { calls, collector } = make({ getSnapshot: () => snapshot });
        collector.collect(['a']);
        await settle();
        snapshot = { checkedLocations: new Set(['a']), inventory: {} };
        expect(collector.collect(['a'])).toEqual([]);
        snapshot = { checkedLocations: new Set(), inventory: {} };
        expect(collector.collect(['a'])).toEqual(['a']);
        expect(calls).toHaveLength(2);
    });

    it('a refusal or a failed check is warned, not thrown, and does not count as held', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const refused = make({ checkLocation: async () => ({ success: false, reason: 'location_not_found' }) });
        refused.collector.collect(['a']);
        const failed = make({ checkLocation: async () => { throw new Error('worker gone'); } });
        failed.collector.collect(['a']);
        await settle();
        expect(warn).toHaveBeenCalledTimes(2);
        expect([...refused.held, ...failed.held]).toEqual([]);
        expect(failed.collector.isHeld('a')).toBe(false);
    });

    it('reads a snapshot in either shape', () => {
        expect(snapshotHoldsEvent({ checkedLocations: ['a'] }, 'a')).toBe(true);
        expect(snapshotHoldsEvent({ checkedLocations: new Set(['a']) }, 'a')).toBe(true);
        expect(snapshotHoldsEvent({ inventory: { a: 1 } }, 'a')).toBe(true);
        expect(snapshotHoldsEvent({ checkedLocations: [], inventory: { a: 0 } }, 'a')).toBe(false);
        expect(snapshotHoldsEvent(null, 'a')).toBe(false);
    });
});

it('a collected event reaches a walk in flight, so its own snapshots keep the obstacle open', async () => {
    const ev = eventNamed('L24 flag 0:');
    const inventory = inventoryWithout([ev.name]);
    const { start, inputs } = planOpening(ev, inventory);
    const panel = panelAt(PLACES.get(ev.name).world, ev.region, start, inventory);
    DRIVES.visualizer(panel, inputs);
    expect(panel._visualizer._inventory.has(ev.name)).toBe(false);
    await settle();
    expect(panel._visualizer._inventory.get(ev.name)).toBe(1);
});

describe('a recording made while the rock was shut', () => {
    const ev = eventNamed('L0 flag 4:');
    const { world } = PLACES.get(ev.name);
    const replay = (recorded, held) => {
        const items = new Map([['Progressive Sword', 1]]);
        const rec = panelAt(world, 'level_0__r7c6', { x: 5, y: 8 }, items);
        DRIVES.hand(rec, recorded);
        const saved = projectActions(rec._mazeQueue.snapshot().entries);
        const panel = panelAt(world, 'level_0__r7c6', { x: 5, y: 8 }, held ? [...items, [ev.name, 1]] : items);
        panel._replaySavedActions(saved, { instant: true });
        return { recordedEnd: cellOf(rec.state), panel };
    };

    it('a strike replays the same on the open rock', () => {
        const { recordedEnd, panel } = replay(['TURN_N', 'USE:sword', 'N', 'N'], true);
        expect(panel._queueRefusal).toBeNull();
        expect(cellOf(panel.state)).toBe(recordedEnd);
    });

    it('a recorded BUMP into it now walks in: the replay stops by name and does not go on', () => {
        const recorded = ['N', 'USE:sword', 'N', 'N'];
        const shut = replay(recorded, false);
        expect(shut.panel._queueRefusal).toBeNull();
        expect(cellOf(shut.panel.state)).toBe(shut.recordedEnd);
        const open = replay([...recorded, 'S', 'S'], true);
        expect(open.panel._queueRefusal).toMatch(/^cross N → level_0__r6c5 refused: the player is in "level_0__r6c5"/);
        // it stopped AT the refused entry: the two later moves were not made
        expect(cellOf(open.panel.state)).toBe(shut.recordedEnd);
    });
});

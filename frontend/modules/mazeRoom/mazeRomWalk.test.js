/**
 * nes-maze-rom S21: the walker plays the ROM (mazeRomWalk.js). The console here is made up, so that it can refuse, miss or read a
 * press late, and be busy; on the real ROM the walker is held against the JS view in nesMaze/nesMazeWalk.test.js.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANT_STEP_OFF, MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { ROM_NO_ANSWER, ROM_NOT_STARTED } from './mazeRomWalk.js';
import { createState, createWorld, setTile, SHARED_WORLD_ALPHABET, TILE_WALL } from './mazeRoomEngine.js';
import { makeRomConsole } from './romConsole.testkit.js';

const EXIT = { exit_id: 'x', x: 6, y: 1, side: 'E', exitName: 'out', targetRegion: 'B' };
/** A 7x3 open room, in at 1,1, out at 6,1, a check at 3,1. */
const room = (more = {}) => Object.assign(createWorld(7, 3, { entrance: { x: 1, y: 1 }, exits: [{ ...EXIT }] }),
    { items: new Map([['3,1', 'Gem']]), itemLocationNames: new Map([['3,1', 'Spot']]) }, more);

let v, rom, told, notes, gate, crossGate, ap, load, onCheck, holds, checkedIn;
function start(world = room(), { js = false } = {}) {
    rom = makeRomConsole(world, 'A', { published: (what, data) => notes.push(what === 'check' ? `view checks ${data.locationName}` : 'view moves'),
        crossed: (m) => told.at(-1) === `cross ${m.sourceRegion}>${m.targetRegion}` });
    v = new MazeRoomVisualizer({
        romDrive: () => (js ? null : rom.view),
        apState: () => ap,
        checkHolds: () => holds,
        onQuietCheck: (name) => notes.push(`quiet ${name}`),
        exitGate: () => gate,
        crossGate: (c) => crossGate(c),
        onRoomRead: (r, region) => notes.push(`read ${region} ${r.player_pos.x},${r.player_pos.y}`),
        onRegionCross: (c) => told.push(`cross ${c.sourceRegion}>${c.targetRegion}`),
        onLocationCheck: (name, _item, region) => { told.push(`check ${name}`); checkedIn.push(region); return onCheck?.(name); },
        onExitCross: (exit, from) => { told.push(`exit ${from}>${exit.targetRegion}`); load?.(); },
    });
    v.setWorld(world, 'A');
}
/** Ticks and answers until nothing more is pressed. */
function run(max = 40) {
    for (let i = 0; i < max && v.getState().target && !v.isStuck(); i++) { v.step(); rom.answer(); }
}
const at = () => { const { x, y } = v.getState().player_pos; return `${x},${y}`; };
const why = () => v.getState().log.filter((e) => e.type === 'blocked').at(-1)?.description;
beforeEach(() => { [told, notes, gate, crossGate, ap, load, onCheck, holds, checkedIn] = [[], [], null, () => true, null, null, null, false, []]; });
afterEach(() => { v.reset({ silent: true }); vi.useRealTimers(); });

describe('a walk in the NES view', () => {
    it('presses the plan, one input at a time, tells each check and exit once, and gives the pad back', () => {
        start();
        load = () => { const b = room({}); rom.world = b; rom.state = createState(b); rom.region = 'B'; v.setWorld(b, 'B'); };
        v.walkToTile({ x: 6, y: 1 });
        v.step();
        v.step(); // while a press is under way a tick does nothing
        expect(rom.pressed).toEqual(['E']);
        rom.answer();
        run();
        expect([rom.pressed, told, notes]).toEqual([Array(5).fill('E'), ['check Spot', 'exit A>B'], []]);
        expect([at(), v.regionId, v.getState().target, rom.view.walk]).toEqual(['1,1', 'B', null, null]);
    });
    it.each([['no room is loaded', false], ['the exit loads the next room', true]])('makes the same log as the JS view, step for step; %s', (_n, loads) => {
        const logs = [false, true].map((js) => {
            start(room(), { js });
            if (loads) load = () => { const b = room(); rom.world = b; rom.state = createState(b); rom.region = 'B'; v.setWorld(b, 'B'); };
            v.walkToTile({ x: 6, y: 1 });
            if (js) for (let i = 0; i < 9; i++) v.step(); else run();
            return v.getState().log.map(({ events, ...e }) => e);
        });
        expect(logs[0]).toEqual(logs[1]);
    });
    it('plans from the room the ROM has: the player played on by hand', () => {
        start();
        rom.state = { ...rom.state, player_pos: { x: 4, y: 2 } };
        v.walkToTile({ x: 5, y: 2 });
        run();
        expect([rom.pressed, notes, at()]).toEqual([['E'], ['read A 4,2'], '5,2']);
    });
    it('played on by hand in the middle of a walk that is stopped: goes on from there to the same goal', () => {
        start();
        v.walkToTile({ x: 5, y: 1 });
        v.step(); rom.answer();
        rom.state = { ...rom.state, player_pos: { x: 5, y: 2 } };
        run();
        expect([rom.pressed, at(), told]).toEqual([['E', 'N'], '5,1', []]);
    });
    it('the ROM is on its way: the goal waits, and is planned to from the room as it is then', () => {
        start();
        rom.ready = false;
        v.walkToTile({ x: 1, y: 1 }); // where the walker believes it stands
        expect([v.getState().target?.x, v.isStuck()]).toEqual([1, false]);
        v.step();
        expect(rom.pressed).toEqual([]);
        rom.state = { ...rom.state, player_pos: { x: 2, y: 1 } };
        rom.ready = true;
        rom.wake();
        expect(rom.pressed).toEqual(['W']);
        rom.answer();
        expect([at(), v.getState().target]).toEqual(['1,1', null]);
    });
    it('a new goal while a press is under way: the step ends first', () => {
        start();
        v.walkToTile({ x: 5, y: 1 });
        v.step();
        v.walkToTile({ x: 1, y: 1 });
        rom.answer();
        run();
        expect([rom.pressed, at()]).toEqual([['E', 'W'], '1,1']);
    });
    it('a new goal from inside the telling of a check: planned from the cell of the check', () => {
        start();
        onCheck = () => { notes.push(at(), v.getState().turn); v.walkToTile({ x: 3, y: 2 }); };
        v.walkToTile({ x: 5, y: 1 });
        run();
        expect([rom.pressed, at(), v.getState().turn, notes]).toEqual([['E', 'E', 'S'], '3,2', 3, ['3,1', 2]]);
    });
    it('a check the walker takes for done already is left to the view', () => {
        start();
        v._checkedLocations.add('Spot');
        v.walkToTile({ x: 3, y: 1 });
        run();
        expect([told, notes]).toEqual([[], ['view checks Spot', 'quiet Spot']]);
    });
});

describe('what the ROM answers', () => {
    it('refused once: planned again and gone on', () => {
        start();
        rom.next = ['refused'];
        v.walkToTile({ x: 3, y: 1 });
        run();
        expect([rom.pressed, at(), v.isStuck()]).toEqual([['E', 'E', 'E'], '3,1', false]);
    });
    it('the same input refused at the same place again: stuck, and why', () => {
        start();
        rom.next = Array(9).fill('refused');
        v.walkToTile({ x: 3, y: 1 });
        run();
        expect([rom.pressed, at(), v.isStuck(), rom.view.walk]).toEqual([['E', 'E'], '1,1', true, null]);
        expect(why()).toMatch(/^Tried E from \(1,1\)/);
    });
    it('missed: pressed again; missed again and again: the walk ends with the reason, and a new start tries anew', () => {
        start();
        rom.next = ['lost', 'lost'];
        v.walkToTile({ x: 2, y: 1 });
        v.step(); rom.answer(); rom.answer(); rom.answer();
        expect([rom.pressed, at(), v.getState().turn]).toEqual([['E', 'E', 'E'], '2,1', 1]);
        rom.pressed.length = 0;
        rom.next = Array(20).fill('lost');
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        for (let i = 0; i < 20; i++) rom.answer();
        expect([rom.pressed.length, v.isStuck(), why(), rom.view.walk]).toEqual([5, true, ROM_NO_ANSWER, null]);
        rom.next = [];
        v.walkToTile({ x: 3, y: 1 });
        run();
        expect(at()).toBe('3,1');
        rom.next = Array(20).fill('lost');
        v.walkToTile({ x: 5, y: 1 });
        v.step();
        for (let i = 0; i < 20; i++) rom.answer();
        rom.next = [];
        v.step(); // the same goal, no new one
        rom.answer();
        expect([at(), v.isStuck()]).toEqual(['4,1', false]);
    });
    it('missed, but read late after all: it counts, once', () => {
        start();
        rom.next = ['late'];
        v.walkToTile({ x: 5, y: 1 });
        run();
        expect([rom.pressed, at(), v.getState().turn]).toEqual([Array(4).fill('E'), '5,1', 4]);
    });
    it('void: planned again from where the player is', () => {
        start();
        v.walkToTile({ x: 3, y: 2 });
        v.step();
        rom.state = { ...rom.state, player_pos: { x: 5, y: 2 } };
        rom.next = ['void'];
        rom.answer();
        expect([at(), v.getState().turn]).toEqual(['5,2', 0]); // no step was made
        run();
        expect([rom.pressed.slice(1), at(), v.getState().turn]).toEqual([['W', 'W'], '3,2', 2]);
    });
    it('taken, but the room came out otherwise than the engine expected: planned again from there', () => {
        start();
        v.walkToTile({ x: 5, y: 1 });
        v.step();
        const { make } = rom;
        rom.make = (input) => { rom.make = make; const a = make(input); rom.state = { ...rom.state, player_pos: { x: 2, y: 2 } }; return a; };
        rom.answer();
        expect(at()).toBe('2,2');
        run();
        expect([at(), v.isStuck(), v.getState().turn, rom.pressed.length]).toEqual(['5,1', false, 5, 5]);
    });
    it('a crossing told, then the exit behind it refused: the step does not count', () => {
        gate = () => 'the gate says no';
        const w = room({ sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' },
            rows: Array(3).fill([0, 0, 0, 0, 0, 0, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')) } });
        start(w);
        v.walkToTile({ x: 6, y: 1 });
        run();
        expect([told, v.isStuck(), v.getState().turn, at()]).toEqual([['check Spot', 'cross A>A2'], true, 4, '5,1']);
    });
    it('not ready for too long: the walk ends with the reason', () => {
        start();
        rom.ready = false;
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        rom.asker('scrolling');
        expect([v.isStuck(), why()]).toEqual([true, ROM_NO_ANSWER]);
    });
});

describe('the ways out', () => {
    it('an exit the gate refuses: stuck at once with the gate\'s reason, as in the JS view', () => {
        gate = () => 'the gate says no';
        const ends = [false, true].map((js) => {
            start(room(), { js });
            v.walkToTile({ x: 6, y: 1 });
            if (js) for (let i = 0; i < 9; i++) v.step(); else run();
            return [at(), v.isStuck(), why()];
        });
        expect(ends[0]).toEqual(ends[1]);
        expect([rom.pressed.length, ends[0][0], told.filter((t) => t.startsWith('exit'))]).toEqual([0, '5,1', []]);
        start();
        v.walkToTile({ x: 6, y: 1 });
        run();
        expect(rom.pressed).toEqual(Array(5).fill('E'));
    });
    it('the exit the player stands on: off and on again', () => {
        const w = room();
        w.entrance = { x: 6, y: 1 };
        start(w);
        v.walkToTile({ x: 6, y: 1 });
        run();
        expect([rom.pressed.length, told]).toEqual([2, ['exit A>B']]);
    });
    it('and where the player cannot do that: stuck, with the sentence', () => {
        const w = room({ entrance: { x: 6, y: 1 } });
        for (const [x, y] of [[5, 1], [6, 0], [6, 2]]) setTile(w, x, y, TILE_WALL);
        start(w);
        v.walkToTile({ x: 6, y: 1 });
        expect([v.isStuck(), why(), rom.pressed]).toEqual([true, CANT_STEP_OFF, []]);
    });
    it('a room load inside the telling of an exit: the plan of the old room presses nothing in the new one', () => {
        const w = room();
        start(w);
        load = () => { rom.state = { ...createState(w), player_pos: { x: 1, y: 2 } }; v.setWorld(w, 'A', { spawnAt: { x: 1, y: 2 } }); }; // a door into its own room
        v.walkToTile({ x: 6, y: 1 });
        run();
        v.step(); rom.answer();
        expect([rom.pressed.length, at(), v.getState().target]).toEqual([5, '1,2', null]);
    });
    const split = () => room({ sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' },
        rows: Array(3).fill([0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')) } });
    it('a crossing inside a split level: told once, before the check on its cell, and the walk goes on', () => {
        start(split());
        v.walkToTile({ x: 5, y: 1 });
        run();
        expect([told, v.regionId, at(), rom.pressed.length]).toEqual([['cross A>A2', 'check Spot'], 'A2', '5,1', 4]);
    });
    it('a crossing the gate refuses: stuck before it, with the reason, and nothing told', () => {
        crossGate = () => 'not now';
        start(split());
        v.walkToTile({ x: 5, y: 1 });
        run();
        expect([told, v.regionId, at(), v.isStuck(), why()]).toEqual([[], 'A', '2,1', true, 'Tried E from (2,1) into A2 — not now.']);
    });
});

describe('starting and stopping', () => {
    it('Stop: the step under way ends, then the pad is the player\'s', () => {
        vi.useFakeTimers();
        start();
        v.walkToTile({ x: 5, y: 1 });
        v.play(4);
        vi.advanceTimersByTime(300);
        v.stop();
        expect([rom.pressed.length, rom.view.walk !== null]).toEqual([1, true]);
        rom.answer();
        expect([at(), rom.view.walk, v.getState().target !== null]).toEqual(['2,1', null, true]);
        vi.advanceTimersByTime(3000);
        expect(rom.pressed.length).toBe(1);
    });
    it('Stop while the ROM is not ready: nothing is pressed when it is', () => {
        start();
        v.walkToTile({ x: 5, y: 1 });
        rom.ready = false;
        v.step();
        v.stop();
        rom.ready = true;
        rom.wake();
        expect([rom.pressed, rom.view.walk]).toEqual([[], null]);
    });
    it('Instant: the whole walk at once; a console that never comes to rest ends it with the reason', () => {
        start();
        v.walkToTile({ x: 5, y: 1 });
        v.instant();
        expect([at(), v.getState().target, rom.view.walk, rom.walks]).toEqual(['5,1', null, null, 1]);
        v.walkToTile({ x: 1, y: 1 });
        rom.view.instant = () => false;
        v.instant();
        expect([v.isStuck(), why()]).toEqual([true, ROM_NO_ANSWER]);
    });
    it('without a goal of its own the walker picks its goals from the ROM\'s room too', () => {
        start();
        v.instant();
        expect(told).toEqual(['check Spot', 'exit A>B']);
    });
    it.each(['step', 'instant'])('no console yet: %s waits for it, and begins when it is there', (how) => {
        start();
        const { session } = rom.view;
        Object.assign(rom.view, { session: null, building: true });
        v.walkToTile({ x: 5, y: 1 });
        v[how]();
        v.consoleBuilt();
        expect([rom.pressed, v.isStuck()]).toEqual([[], false]);
        Object.assign(rom.view, { session, building: false });
        v.consoleBuilt();
        if (how === 'step') rom.answer();
        expect(at()).toBe(how === 'step' ? '2,1' : '5,1');
    });
    it('none could be built: the walk ends with the reason; nothing was walking: not a word', () => {
        start();
        rom.view.session = null;
        v.consoleBuilt();
        expect(v.isStuck()).toBe(false);
        rom.view.building = true;
        v.walkToTile({ x: 5, y: 1 });
        v.step();
        expect(v.isStuck()).toBe(false);
        rom.view.building = false;
        v.consoleBuilt();
        expect([v.isStuck(), why()]).toEqual([true, ROM_NOT_STARTED]);
    });
    it('there is none and none is being built: the walk ends at once with the reason, and a new start tries anew', () => {
        start();
        const { session } = rom.view;
        rom.view.session = null;
        v.walkToTile({ x: 2, y: 1 });
        v.step();
        expect([v.isStuck(), why()]).toEqual([true, ROM_NOT_STARTED]);
        rom.view.session = session;
        v.step();
        rom.answer();
        expect([at(), v.isStuck()]).toEqual(['2,1', false]);
    });
    it('the host has not settled which view plays: the walk waits, and goes on in the JS view when that is the answer', () => {
        start();
        let settled = false;
        rom.view.session = null;
        v._romComing = () => !settled;
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        v.consoleBuilt(); // the console's own word, before the host's
        expect([v.isStuck(), at()]).toEqual([false, '1,1']);
        settled = true;
        rom.view = null;
        v.consoleBuilt();
        expect([v.isStuck(), at()]).toEqual([false, '2,1']);
    });
    it('a full reset between the telling of a step and its answer: the new session\'s log is empty', () => {
        start();
        v.walkToTile({ x: 6, y: 1 });
        for (let i = 0; i < 4; i++) { v.step(); rom.answer(); }
        v.step();
        load = () => v.reset({ silent: true });
        rom.answer();
        expect([told.at(-1), v.getState().log]).toEqual(['exit A>B', []]);
    });
    it('the console goes in the middle of a press: the walk waits for the next one', () => {
        start();
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        const { session, walk } = rom.view;
        Object.assign(rom.view, { session: null, building: true });
        rom.flight = null;
        walk.gone();
        v.step();
        Object.assign(rom.view, { session, building: false });
        v.consoleBuilt();
        rom.answer();
        run();
        expect([at(), v.isStuck()]).toEqual(['3,1', false]);
    });
});

/** walker-refused-check (⚖ the maintainer 2026-12-22): the ROM tells of a check once; the walk tells the app of a refused one again. */
describe('a check the app refused, stepped on again', () => {
    const go = (x, y = 1) => { v.walkToTile({ x, y }); run(); };
    /** In at 1,1, over the check, and back to 1,1. The app says no. */
    function refused(world) {
        ap = { inventory: new Map(), checked: new Set() };
        start(world);
        go(3);
        v.settleCheck('Spot', { refused: true });
        go(1);
        expect([told, notes]).toEqual([['check Spot'], []]);
        told.length = notes.length = 0;
    }

    it('its rule holds: the walk tells the app, once, though the ROM says nothing; and not a third time', () => {
        refused();
        holds = true;
        go(4);
        expect([told, notes, at()]).toEqual([['check Spot'], [], '4,1']);
        v.settleCheck('Spot', { refused: true });
        go(1);
        expect([told, notes]).toEqual([['check Spot'], ['quiet Spot']]);
    });
    it('its rule does not hold: nobody is told', () => {
        refused();
        go(4);
        expect([told, notes]).toEqual([[], ['quiet Spot']]);
    });
    it('no answer yet, or none that says no: not told again', () => {
        ap = { inventory: new Map(), checked: new Set() };
        for (const settle of [() => {}, () => v.settleCheck('Spot')]) {
            [told, notes] = [[], []];
            start();
            go(3);
            settle();
            go(1);
            holds = true;
            go(4);
            expect(told).toEqual(['check Spot']);
        }
    });
    it('the ROM tells of it itself after all (a new console): its word goes out alone', () => {
        refused();
        holds = true;
        rom.checked.clear();
        go(4);
        expect([told, notes]).toEqual([['check Spot'], []]);
    });
    it('the ROM tells of it itself while its rule does not hold: the view passes it on, once, and the walk is there', () => {
        refused();
        rom.checked.clear();
        go(4);
        expect([told, notes]).toEqual([[], ['view checks Spot', 'quiet Spot']]);
    });
    it('the view passes it on, and that very word makes its rule hold: the walk does not tell it too', () => {
        refused();
        rom.checked.clear();
        notes.push = (note) => { holds = true; return Array.prototype.push.call(notes, note); };
        go(3);
        expect([told, [...notes], holds]).toEqual([[], ['view checks Spot', 'quiet Spot'], true]);
    });
    it.each([['refused', 2], ['lost', 2], ['void', 2], ['late', 1]])('a press onto its cell that ends "%s" tells nothing; the next one that is taken does', (how, x) => {
        refused();
        holds = true;
        go(2);
        rom.next = [how];
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        rom.answer();
        expect([told, notes, at()]).toEqual([[], how === 'late' ? ['read A 3,1', 'quiet Spot'] : [], how === 'late' ? '3,1' : '2,1']);
        run();
        if (how === 'late') { // read late: whether the ROM told of it meanwhile is not known here
            go(x);
            go(3);
        }
        expect([told, at()]).toEqual([['check Spot'], '3,1']);
    });
    it('read late each time: the walk comes back for it once, then it is no goal', () => {
        refused();
        holds = true;
        const goal = [2, 1].map((x) => {
            go(x === 2 ? 2 : 4);
            rom.next = ['late'];
            v.walkToTile({ x: 3, y: 1 });
            v.step();
            rom.answer();
            return v.tellsCheck('Spot');
        });
        expect([told, goal]).toEqual([[], [true, false]]);
    });
    it('the step onto its cell led out of the room: nothing is told', () => {
        ap = { inventory: new Map(), checked: new Set() };
        start(room({ items: new Map([['6,1', 'Gem']]), itemLocationNames: new Map([['6,1', 'Spot']]) }));
        go(6);
        v.settleCheck('Spot', { refused: true });
        expect(told).toEqual(['check Spot', 'exit A>B']);
        rom.goTo(null, 'A', { x: 5, y: 1 });
        v.setWorld(v._world, 'A', { spawnAt: { x: 5, y: 1 } });
        told.length = 0;
        holds = true;
        load = () => { const b = room({}); rom.world = b; rom.state = createState(b); rom.region = 'B'; v.setWorld(b, 'B'); };
        go(6);
        expect([told, v.regionId]).toEqual([['exit A>B'], 'B']);
    });
    it('in a level of two regions it is told for the region of its cell', () => {
        const half = SHARED_WORLD_ALPHABET;
        const world = room({ sharedWorld: { regions: ['A', 'A2'], links: { 'A>A2': 'to A2', 'A2>A': 'to A' }, rows: Array(3).fill([0, 0, 0, 1, 1, 1, 1].map((r) => half[r]).join('')) } });
        ap = { inventory: new Map(), checked: new Set() };
        start(world);
        go(3);
        v.settleCheck('Spot', { refused: true });
        go(1);
        holds = true;
        go(3);
        expect(told).toEqual(['cross A>A2', 'check Spot', 'cross A2>A', 'cross A>A2', 'check Spot']);
        expect(checkedIn).toEqual(['A2', 'A2']);
    });
    it('told, it begins a new loop: nothing more of the step happens in the room that is over', () => {
        refused();
        holds = true;
        const said = vi.spyOn(v, '_publishSnapshot');
        let before = 0;
        onCheck = () => { before = said.mock.calls.length; v.resetCollectedConsumables(); };
        v.walkToTile({ x: 3, y: 1 });
        run(2);
        expect([told, said.mock.calls.length - before, v.getState().log.at(-1).type]).toEqual([['check Spot'], 0, 'step']);
    });
    it.each([['its rule holds', true], ['its rule does not hold', false]])('Instant tells what the ticks tell, and the walker with its own goals ends; %s', (_n, yes) => {
        const ends = [false, true].map((instant) => {
            [told, notes] = [[], []];
            refused(room({ exits: new Map() }));
            holds = yes;
            v.pickOwnGoals();
            if (instant) v.instant(); else for (let i = 0; i < 40 && !v.isCompleted(); i++) { v.step(); rom.answer(); if (v.isWaiting()) v.settleCheck('Spot', { refused: true }); }
            if (instant && v.isWaiting()) v.settleCheck('Spot', { refused: true });
            const end = [told.slice(), at(), v.isCompleted(), rom.pressed.length];
            holds = false;
            return end;
        });
        expect(ends[1]).toEqual(ends[0]);
        expect(ends[0].slice(0, 3)).toEqual(yes ? [['check Spot'], '3,1', true] : [[], '1,1', true]);
    });
    it('two checks the ROM told of before this walker knew them: gone to once each, not to and fro', () => {
        ap = { inventory: new Map(), checked: new Set() };
        holds = true;
        start(room({ exits: new Map(), items: new Map([['3,1', 'Gem'], ['5,1', 'Gem']]), itemLocationNames: new Map([['3,1', 'Spot'], ['5,1', 'Top']]) }));
        for (const name of ['Spot', 'Top']) rom.checked.add(name);
        for (let i = 0; i < 40 && !v.isCompleted(); i++) { v.step(); rom.answer(); }
        expect([told, at(), v.isCompleted(), rom.pressed.length]).toEqual([[], '5,1', true, 4]);
    });
    it('a check the ROM told of before this walker knew it: gone to once, then no goal any more', () => {
        ap = { inventory: new Map(), checked: new Set() };
        holds = true;
        start(room({ exits: new Map() }));
        rom.checked.add('Spot');
        for (let i = 0; i < 40 && !v.isCompleted(); i++) { v.step(); rom.answer(); }
        expect([told, at(), v.isCompleted(), rom.pressed.length]).toEqual([[], '3,1', true, 2]);
    });
});

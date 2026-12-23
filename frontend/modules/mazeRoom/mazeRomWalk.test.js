/**
 * nes-maze-rom S21: the walker plays the ROM (mazeRomWalk.js). The console here is made up, so that it can refuse, miss or read a
 * press late, and be busy; on the real ROM the walker is held against the JS view in nesMaze/nesMazeWalk.test.js.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANT_STEP_OFF, MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { ROM_NO_ANSWER, ROM_NOT_STARTED } from './mazeRomWalk.js';
import { createState, createWorld, sharedWorldCrossing, setTile, SHARED_WORLD_ALPHABET, step, TILE_WALL } from './mazeRoomEngine.js';

const EXIT = { exit_id: 'x', x: 6, y: 1, side: 'E', exitName: 'out', targetRegion: 'B' };
/** A 7x3 open room, in at 1,1, out at 6,1, a check at 3,1. */
const room = (more = {}) => Object.assign(createWorld(7, 3, { entrance: { x: 1, y: 1 }, exits: [{ ...EXIT }] }),
    { items: new Map([['3,1', 'Gem']]), itemLocationNames: new Map([['3,1', 'Spot']]) }, more);

let v, rom, told, notes, gate, crossGate, ap, load, onCheck;
/** The view and its console. It steps by the engine; `rom.next`: what becomes of the next presses instead ('refused', 'lost', 'late'). */
function console_(world, region = 'A') {
    const c = { state: createState(world), region, world, checked: new Set(), pressed: [], next: [], flight: null, ready: true, turns: 0, asker: null, walks: 0 };
    const drive = {
        canRead: () => c.ready && !c.flight,
        readRoom: () => (c.ready ? { region: c.region, state: structuredClone(c.state), inventory: new Map() } : null),
        turns: () => c.turns,
        press: (input, done) => { if (c.flight || !c.ready) throw new Error('not ready'); c.pressed.push(input); c.flight = { input, done }; },
    };
    /** The ROM's half of the step under way: what the session tells, and the answer. */
    c.make = (input) => {
        const to = step(c.world, c.state, input, new Map());
        if (!to) { c.turns += 1; return 'refused'; }
        const { x, y } = to.player_pos, w = c.world;
        const over = sharedWorldCrossing(w, c.region, x, y);
        if (over) {
            const { boundary, ...m } = over;
            void boundary; // the session names no boundary
            if (c.view.walk?.move({ ...m, crossing: true }) === false) throw new Error('the view had to publish');
            if (told.at(-1) !== `cross ${m.sourceRegion}>${m.targetRegion}`) { c.turns += 1; return 'refused'; }
            c.region = m.targetRegion;
        }
        const exit = [...w.exits.values()].find((e) => e.x === x && e.y === y && e.targetRegion);
        const move = exit && { sourceRegion: c.region, targetRegion: exit.targetRegion, exitName: exit.exitName };
        if (exit && c.view.walk?.mayMove(move) !== true) { c.turns += 1; return 'refused'; }
        c.turns += 1;
        c.state = to;
        const name = w.itemLocationNames.get(`${x},${y}`);
        if (name && !c.checked.has(name)) { c.checked.add(name); if (c.view.walk?.check({ locationName: name, regionName: c.region }) === false) notes.push(`view checks ${name}`); }
        if (exit && c.view.walk?.move({ ...move, crossing: false }) === false) notes.push('view moves');
        return 'taken';
    };
    c.answer = () => {
        const f = c.flight;
        if (!f) return;
        const how = c.next.shift() ?? 'made';
        let a = how;
        if (how === 'made') a = c.make(f.input);
        if (how === 'late') { c.flight = null; c.view.walk = null; const to = step(c.world, c.state, f.input, new Map()); c.state = to ?? c.state; c.turns += 1; a = 'lost'; c.view.walk = c.walk; }
        c.flight = null;
        f.done({ how: a, answers: [] });
        c.wake();
    };
    c.wake = () => { const fn = c.asker; if (fn && c.ready && !c.flight) { c.asker = null; fn(''); } };
    c.view = {
        building: false,
        session: { reader: () => drive },
        walk: null,
        startWalk(walk) { if (!this.session) return null; c.walks += 1; this.walk = c.walk = walk; return drive; },
        endWalk() { this.walk = null; c.flight = null; c.asker = null; c.ended = (c.ended ?? 0) + 1; },
        whenReady(fn) { c.asker = fn; c.wake(); },
        instant() { for (let i = 0; i < 9 && c.flight; i++) c.answer(); return !c.flight && c.ready; },
    };
    return c;
}
function start(world = room(), { js = false } = {}) {
    rom = console_(world);
    v = new MazeRoomVisualizer({
        romDrive: () => (js ? null : rom.view),
        apState: () => ap,
        exitGate: () => gate,
        crossGate: (c) => crossGate(c),
        onRoomRead: (r, region) => notes.push(`read ${region} ${r.player_pos.x},${r.player_pos.y}`),
        onRegionCross: (c) => told.push(`cross ${c.sourceRegion}>${c.targetRegion}`),
        onLocationCheck: (name) => { told.push(`check ${name}`); return onCheck?.(name); },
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
beforeEach(() => { [told, notes, gate, crossGate, ap, load, onCheck] = [[], [], null, () => true, null, null, null]; });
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
        expect([told, notes]).toEqual([[], ['view checks Spot']]);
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
        rom.view.session = null;
        v.walkToTile({ x: 5, y: 1 });
        v[how]();
        rom.view.building = true;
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
        v.walkToTile({ x: 5, y: 1 });
        v.step();
        v.consoleBuilt();
        expect([v.isStuck(), why()]).toEqual([true, ROM_NOT_STARTED]);
    });
    it('the console goes in the middle of a press: the walk waits for the next one', () => {
        start();
        v.walkToTile({ x: 3, y: 1 });
        v.step();
        const { session, walk } = rom.view;
        rom.view.session = null;
        rom.flight = null;
        walk.gone();
        v.step();
        rom.view.session = session;
        v.consoleBuilt();
        rom.answer();
        run();
        expect([at(), v.isStuck()]).toEqual(['3,1', false]);
    });
});

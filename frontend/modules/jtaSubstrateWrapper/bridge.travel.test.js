/**
 * The way out of a zone (⚖ the maintainer 2026-12-27): the first exit in a loop needs the zone's Travel task, which locks the
 * rest of the zone until the next loop. A playback does Travel itself and pays for it. Drives the real bridge on the
 * committed build of the game, without a page; the host is a list of messages.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadJtaEnv } from '../jtaBalance/headlessGameEnv.js';

const host = vi.hoisted(() => ({ handlers: new Map(), sent: [] }));
vi.mock('../iframe-base/iframeClient.js', () => ({
    IframeClient: class {
        async connect() { return true; }
        subscribeEventBus(name, fn) { host.handlers.set(name, fn); }
        publishEventBus(name, data) { host.sent.push({ name, data }); }
        publishEventDispatcher(name, data) { host.sent.push({ name, data }); }
        notifyAppReady() {}
        getStaticData() { return {}; }
        getStateSnapshot() { return null; }
        requestStaticData() {}
        requestStateSnapshot() {}
    },
}));

const buildUrl = (name) => new URL(`../journey-to-ascension/build/${name}`, import.meta.url).href;
const POOL = 5000;
const TRAVEL = 10;
const REQUIRED = [11, 12];
const REST = [13, 14, 15, 16];
const ALL = [...REQUIRED, ...REST];
const DOORS = [{ exitName: 'out', targetRegion: 'Next' }, { exitName: 'out2', targetRegion: 'Other' }];

let win;
let room = 0; // each test has a room of its own name
let loop = 0;
let exits;
const say = (name, data) => {
    host.handlers.get(name)(data);
    win.pauseGameLoop(); // a new run starts the game's own loop, which draws
};
const control = (method, ...args) => say('jta:playbackControl', { method, args });
const energy = () => win.getFullState().currentEnergy;
const open = () => win.getAvailableTasks().map((t) => t.id);
const told = (name) => host.sent.filter((m) => m.name === name).map((m) => m.data);
const moves = () => told('user:regionMove').map((d) => d.exitName);
const poll = () => vi.advanceTimersByTime(60);

beforeAll(async () => {
    vi.useFakeTimers();
    // The pump's interval is 0 ms. A browser never repeats faster than every 4 ms; the fake clock would never end.
    const every = globalThis.setInterval;
    globalThis.setInterval = (fn, ms, ...rest) => every(fn, Math.max(4, ms), ...rest);
    ({ win } = await loadJtaEnv(buildUrl));
    // The game's own loop draws, and there is no page: the test steps it.
    win.resumeGameLoop = () => {};
    win.isGameLoopPaused = () => false;
    await import('./bridge.js');
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => {
    win.pauseGameLoop();
    vi.useRealTimers();
});

const load = (id, zone, out) => {
    say('jta:loadRegion', { region_id: id, world: { jtaZone: zone, manaEnabled: true, exits: out } });
    vi.advanceTimersByTime(150);
};
const comeBack = () => {
    load('Next', 1, [{ exitName: 'back', targetRegion: `R${room}` }]);
    load(`R${room}`, 0, exits);
};
function begin(doors, pool = POOL) {
    say('gameState:regionChanged', { newRegion: 'Menu' });
    win.initializeHeadless();
    room += 1;
    exits = DOORS.slice(0, doors);
    say('gameState:loopReset', { resetCount: ++loop, mana: { current: pool, max: POOL } });
    load(`R${room}`, 0, exits);
    host.sent.length = 0;
}
const spin = () => {
    for (let i = 0; i < 60000 && win.getFullState().activeTaskId != null && !win.getFullState().isInEnergyReset; i++) win.stepTick();
};
/** One recorded step, or one click of the player's: false when the game refuses it. */
function step(task) {
    host.sent.length = 0;
    say('jta:queueAction', { method: 'performTask', args: [task], requestId: 1 });
    const { error, result } = told('jta:queueActionResult')[0];
    spin();
    return !error && result?.success !== false;
}
/** The steps of a recording, then its way out by `out`. → what the visit paid and which steps were refused. */
function play(steps, playId = 1) {
    const before = energy();
    const refused = steps.filter((t) => !step(t));
    const atExit = energy();
    host.sent.length = 0;
    control('crossExit', 'out', playId);
    spin();
    poll();
    return { refused, steps: before - atExit, travel: atExit - energy() };
}

describe('a playback', () => {
    it.each([
        ['one exit', 1, ALL], ['several exits', 2, ALL], ['only the required tasks', 1, REQUIRED],
    ])('%s, no Travel in the recording: it does Travel, pays what hand play pays, and leaves by its exit', (_, doors, steps) => {
        begin(doors);
        const start = energy();
        steps.forEach(step);
        step(TRAVEL);
        const byHand = start - energy();
        begin(doors);
        const visit = play(steps);
        expect(visit.refused).toEqual([]);
        expect(visit.travel).toBeGreaterThan(0);
        expect(visit.steps + visit.travel).toBeCloseTo(byHand, 6);
        expect(moves()).toEqual(['out']);
        expect(told('user:regionMove')[0]).toMatchObject({ fromLoop: true, targetRegion: 'Next' });
    });
    it('a recording with Travel in it, several exits: Travel is paid once', () => {
        begin(2);
        const visit = play([...ALL, TRAVEL]);
        expect([visit.refused, visit.travel, moves()]).toEqual([[], 0, ['out']]);
    });
    it.each([[1], [2]])('a second visit in the same loop, %i exit(s): nothing is paid or won, and it goes straight out', (doors) => {
        begin(doors);
        play(ALL);
        comeBack();
        const items = JSON.stringify(win.getFullState().items);
        const visit = play(ALL);
        expect(visit).toEqual({ refused: ALL, steps: 0, travel: 0 });
        expect(JSON.stringify(win.getFullState().items)).toBe(items);
        expect(moves()).toEqual(['out']);
    });
    it('the next loop: everything is open again and Travel is due again', () => {
        begin(1);
        play(ALL);
        say('gameState:loopReset', { resetCount: ++loop, mana: { current: POOL, max: POOL } });
        load(`R${room}`, 0, exits);
        expect(play(ALL)).toMatchObject({ refused: [], travel: expect.any(Number) });
        expect(moves()).toEqual(['out']);
    });
    it('a required task was missed: it stays, says so with its number, and the open tasks are the player\'s', () => {
        begin(1);
        const visit = play([11, 13], 7);
        expect(visit.travel).toBe(0);
        expect(moves()).toEqual([]);
        expect(told('jta:playbackStopped')).toEqual([{ region: `R${room}`, playId: 7 }]);
        expect(open()).toContain(12);
        expect(step(12)).toBe(true);
        expect(step(TRAVEL)).toBe(true);
        expect(moves()).toEqual(['out']); // by hand from here
        expect(told('user:regionMove')[0].fromLoop).toBeUndefined();
    });
    it('too little energy for Travel: the run ends and no exit is taken', () => {
        begin(1);
        REQUIRED.forEach(step);
        win.setEnergy(5);
        host.sent.length = 0;
        control('crossExit', 'out', 1);
        spin();
        poll();
        expect(moves()).toEqual([]);
        expect(told('substrate:resourceReset')).toHaveLength(1);
        // The new loop has nothing left of that way out.
        say('gameState:loopReset', { resetCount: ++loop, mana: { current: POOL, max: POOL } });
        poll();
        expect([win.getFullState().activeTaskId, moves(), told('jta:playbackStopped')]).toEqual([null, [], []]);
    });
    it('the last tick of Travel takes the last energy: Travel is done, but the run is over and no exit is taken', () => {
        const ready = () => { begin(1); REQUIRED.forEach(step); host.sent.length = 0; control('crossExit', 'out', 1); };
        ready();
        let ticks = 0;
        while (win.getFullState().activeTaskId != null) { win.stepTick(); ticks += 1; }
        expect(moves()).toEqual(['out']);
        ready();
        for (let i = 1; i < ticks; i++) win.stepTick();
        win.setEnergy(0.001);
        win.stepTick();
        expect(told('jta:zoneFinished')).toHaveLength(1);
        expect(energy()).toBeLessThanOrEqual(0);
        poll();
        expect(moves()).toEqual([]);
    });
    it('another task takes the place of Travel: Travel is begun again', () => {
        begin(1);
        REQUIRED.forEach(step);
        host.sent.length = 0;
        control('crossExit', 'out', 1);
        win.performTask(13);
        expect(win.getFullState().activeTaskId).toBe(13);
        poll();
        expect(win.getFullState().activeTaskId).toBe(TRAVEL);
        spin();
        expect(moves()).toEqual(['out']);
    });
    it('Instant: the pump runs until Travel is done, and no longer', () => {
        begin(1);
        REQUIRED.forEach(step);
        host.sent.length = 0;
        control('startInstantPump');
        control('crossExit', 'out', 1);
        vi.advanceTimersByTime(400);
        expect(moves()).toEqual(['out']);
        const steps = vi.spyOn(win, 'stepTick');
        vi.advanceTimersByTime(100);
        expect(steps).not.toHaveBeenCalled();
        steps.mockRestore();
    });
    it.each([['a walk of the Bot begins', () => control('walkTo', { kind: 'exit', name: 'out' })], ['the player is somewhere else', () => say('gameState:regionChanged', { newRegion: 'Menu' })]])(
        'on its way out and %s: no exit is taken later', (_, end) => {
            begin(1);
            REQUIRED.forEach(step);
            host.sent.length = 0;
            control('crossExit', 'out', 1);
            end();
            win.performTask(13);
            poll();
            expect(win.getFullState().activeTaskId).toBe(13);
            expect(moves()).toEqual([]);
        });
    it.each([['a new loop', () => say('gameState:loopReset', { resetCount: ++loop, mana: { current: POOL, max: POOL } })], ['another world', () => { load(`R${room}`, 0, exits); say('stateManager:rulesLoaded', {}); }]])(
        'the clock is stopped on its way out, then %s begins: nothing of that way out is left', (_, begins) => {
            begin(2);
            REQUIRED.forEach(step);
            control('crossExit', 'out', 1);
            control('stop');
            host.sent.length = 0;
            begins();
            poll();
            expect([win.getFullState().activeTaskId, told('jta:playbackStopped')]).toEqual([null, []]);
            [...REQUIRED, TRAVEL].forEach(step);
            expect([told('jta:zoneFinished').length, moves()]).toEqual([1, []]); // by hand: the player picks the exit
            step(open()[1]);
            expect(moves()).toEqual(['out2']);
        });
    it('a zone that came up finished by another world\'s mark is played, not passed through', () => {
        begin(1);
        play(REQUIRED);
        comeBack(); // the new world's start zone is loaded before its rules
        say('stateManager:rulesLoaded', {});
        loop = 0;
        const visit = play(REQUIRED);
        expect(visit.refused).toEqual([]);
        expect(visit.steps).toBeGreaterThan(0);
        expect(moves()).toEqual(['out']);
    });
});

describe('by hand', () => {
    it('several exits: Travel locks what was skipped at once, and only the exits are open', () => {
        begin(2);
        REQUIRED.forEach(step);
        const before = energy();
        step(TRAVEL);
        expect(before - energy()).toBeGreaterThan(0);
        expect(open()).toHaveLength(2);
        expect(open().every((id) => id >= 10000)).toBe(true);
        const after = energy();
        expect(REST.filter(step)).toEqual([]);
        expect(energy()).toBe(after);
        step(open()[1]);
        expect(moves()).toEqual(['out2']);
    });
    it('the recording holds all that was done, Travel too', () => {
        begin(2);
        [...REQUIRED, TRAVEL].forEach(step);
        step(open()[0]);
        expect(told('jta:visitRecording')[0].actions.map((a) => a.task_id)).toEqual([...REQUIRED, TRAVEL]);
    });
    it('the host is told that the zone is finished, with the loop\'s number', () => {
        begin(1);
        REQUIRED.forEach(step);
        expect(told('jta:zoneFinished')).toEqual([]);
        step(TRAVEL);
        expect(told('jta:zoneFinished')).toEqual([{ region: `R${room}`, resetCount: loop }]);
    });
    it.each([[2, ALL, true], [2, REQUIRED, false], [1, ALL, true], [1, REQUIRED, false]])(
        'the game\'s "zone fully completed", %i exit(s), after %j: %s', (doors, steps, credit) => {
            begin(doors);
            const best = () => win.getFullState().highestZoneFullyCompleted;
            expect(best()).toBe(-1);
            [...steps, TRAVEL].forEach(step);
            load('Next', 1, [{ exitName: 'back', targetRegion: `R${room}` }]);
            expect(best()).toBe(credit ? 0 : -1);
        });
});

/**
 * AN EMPTY LIST IS MADE ANEW (⚖ the maintainer 2026-12-29, f14271a7) — a world's sphere log arrives a moment after the
 * world. Play in that gap says "no sphere log"; once the log is there, the next Play or Step walks. Nothing starts by itself.
 *
 * Mutants (each reds a row here): an empty list kept for good; the list made at every ask; a list kept whatever its
 * static data; what the world before left kept over a world without a log; a finished list made anew.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackBotUI } from './playbackBotUI.js';

const LOG = [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Chest'] }, { sphereIndex: 0, fractionalIndex: 2, locations: ['Shelf'] }];
const EVENT_LOG = [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Rope'] }];
const RULES = {
    start_regions: { 1: ['Hall'] },
    regions: { 1: { Hall: { locations: [{ name: 'Rope', event: true, event_kind: 'game_state', item: { name: 'Rope cut' } }] } } },
    preset_sidecars: { 1: { Hall: { substrate: 'maze' } } },
};

/** `w.log` and `w.staticData` are what the app holds now; `w.indexed` counts the location indexes built. */
function makeWorld({ log = [], loopMode = false } = {}) {
    const w = { log, checked: [], asked: [], clock: [], loops: 0, indexed: 0 };
    w.newStaticData = () => {
        const regions = new Map([['Hall', { exits: [], locations: ['Chest', 'Shelf', 'Rope'].map((name) => ({ name })) }]]);
        const entries = regions.entries.bind(regions);
        // in these rows only `buildLocationIndex` calls `entries()` by name
        regions.entries = () => { w.indexed += 1; return entries(); };
        return { regions, locations: new Map() };
    };
    w.staticData = w.newStaticData();
    const loopState = {
        autoRestartQueue: false, costDataManager: { isLoaded: () => true }, setAutoRestartQueue() {}, _calculateActionCost: () => 0,
        stopProcessing() {}, restartFromStart() { w.loops += 1; },
    };
    w.bot = new PlaybackBotUI({
        getSphereData: () => w.log, getStaticData: () => w.staticData, getRulesJson: () => RULES, getPlayerId: () => '1',
        getActiveController: () => ({
            walkTo: (t) => { w.asked.push(t.name); return true; },
            play: () => w.clock.push('play'), step: () => w.clock.push('step'), stop() {}, reset() {},
        }),
        getCurrentRegion: () => 'Hall', pathFinder: { findPathWithExits: () => null }, publish() {},
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => ({ inventory: {}, checkedLocations: [...w.checked] }) },
        isLoopModeActive: () => loopMode,
        loopRunnerDeps: {
            getLoopState: () => loopState, getStartRegion: () => 'Hall', exitsOf: () => [], locationsOf: () => ['Chest', 'Shelf'],
            getGameState: () => ({ isLoopModeActive: true, currentMana: 100, getMaxMana: () => 100, setPath: (p) => { w.path = p; } }),
            isLocationCheckable: () => true, isDiscoveryActive: () => false, isSubstrateRegion: () => false, subscribe: () => () => {},
        },
    });
    return w;
}
const settle = () => vi.advanceTimersByTimeAsync(500);
const press = async (w, ...buttons) => { for (const b of buttons) { void w.bot[b](); await settle(); } };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const GAPS = [['an empty array', []], ['no array yet', null]];
const AGAIN = [['Play', ['play']], ['Stop, Play', ['stop', 'play']], ['Step', ['step']], ['Stop, Step', ['stop', 'step']]];
const CASES = GAPS.flatMap(([gap, log]) => AGAIN.map(([name, buttons]) => [gap, name, log, buttons]));

describe.each(CASES)('Play in the gap (%s), then %s', (_gap, _name, log, buttons) => {
    it('walks to the log\'s first location; until then the line stays and nothing starts', async () => {
        const w = makeWorld({ log });
        await press(w, 'play');
        expect(w.bot.getStatus()).toBe('no sphere log');
        expect(w.clock).toEqual(['play']);      // the game's own clock, as a remote control
        w.log = LOG;
        w.bot.refresh();                        // what the panel does when the log is loaded
        await settle();
        expect(w.bot.getStatus()).toBe('no sphere log');
        expect(w.asked).toEqual([]);
        await press(w, ...buttons);
        expect(w.asked).toEqual(['Chest']);
        expect(w.bot.getStatus()).not.toBe('no sphere log');
    });

    it('in Loop mode: plays a loop for it; until then the line stays and nothing starts', async () => {
        const w = makeWorld({ log, loopMode: true });
        await press(w, 'play');
        expect(w.bot.getStatus()).toBe('no sphere log');
        w.log = LOG;
        w.bot.refresh();
        await settle();
        expect(w.bot.getStatus()).toBe('no sphere log');
        expect(w.loops).toBe(0);
        await press(w, ...buttons);
        expect(w.loops).toBe(1);
        expect(w.path.map((e) => e.locationName)).toContain('Chest');
        w.bot.stop();
    });
});

it('Step in the gap sends the step alone, and the next Step walks', async () => {
    const w = makeWorld();
    await press(w, 'step');
    expect([w.clock, w.asked]).toEqual([['step'], []]);
    w.log = LOG;
    await press(w, 'step');
    expect(w.asked).toEqual(['Chest']);
});

it('the log came before the world\'s static data: the next Play walks too', async () => {
    const w = makeWorld({ log: LOG });
    const { staticData } = w;
    w.staticData = {};                          // the state manager's proxy before its first world
    await press(w, 'play');
    expect(w.bot.getStatus()).toBe('no sphere log');
    w.staticData = staticData;
    await press(w, 'play');
    expect(w.asked).toEqual(['Chest']);
});

describe('controls', () => {
    it.each(GAPS)('a world without a log (%s) says so at every Play, and only the clock starts', async (_gap, log) => {
        const w = makeWorld({ log });
        for (let i = 1; i <= 3; i += 1) {
            await press(w, 'play');
            expect(w.bot.getStatus()).toBe('no sphere log');
            expect(w.clock).toHaveLength(i);
        }
        expect(w.asked).toEqual([]);
    });

    it('Play in the middle of a list goes on where it was, and a finished list is not made anew', async () => {
        const w = makeWorld({ log: LOG });
        await press(w, 'play');
        w.checked.push('Chest');
        w.bot.onLocationCheck({ locationName: 'Chest' });
        await settle();
        expect(w.asked).toEqual(['Chest', 'Shelf']);
        w.log = [...LOG];                       // even from other objects
        await press(w, 'stop', 'play');
        expect(w.asked).toEqual(['Chest', 'Shelf']);     // that target still stands
        expect(w.bot.getStatus()).toContain('(2/2)');
        w.checked.push('Shelf');
        w.bot.onLocationCheck({ locationName: 'Shelf' });
        await settle();
        await press(w, 'play');
        expect(w.bot.getStatus()).toBe('finished — 2 locations visited');
        expect(w.indexed).toBe(1);
    });

    it('what the world before left does not stay over a world without a log', async () => {
        const w = makeWorld({ log: EVENT_LOG });
        await press(w, 'play');
        expect(w.bot.getEventState().leftToGame).toEqual(['Rope']);
        w.bot._rowMeta = new Map();             // as a Walk order leaves it
        w.bot.reset();                          // what the panel does at a new world
        [w.log, w.staticData] = [[], w.newStaticData()];
        await press(w, 'play');
        expect(w.bot.getEventState().leftToGame).toEqual([]);
        expect(w.bot._rowMeta).toBeNull();
    });
});

describe('"Any reachable location" asks at every pick', () => {
    it.each([['no log', []], ['a log with the game\'s own events alone', EVENT_LOG]])('%s: the list is made once', async (_name, log) => {
        const w = makeWorld({ log });
        const here = ['Chest', 'Shelf'].map((name) => ({ name, region: 'Hall' }));
        w.bot._pickReachable(here);
        w.bot._lastPublishedTarget = 'kept';    // a list made anew forgets it
        for (let i = 0; i < 5; i += 1) expect(w.bot._pickReachable(here).name).toBe('Chest');
        expect(w.indexed).toBe(1);
        expect(w.bot._lastPublishedTarget).toBe('kept');
        w.log = [{ sphereIndex: 0, fractionalIndex: 1, locations: ['Shelf'] }];
        expect(w.bot._pickReachable(here).name).toBe('Shelf');     // and the log's order holds once it is there
        expect(w.indexed).toBe(2);
    });
});

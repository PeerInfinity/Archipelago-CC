/**
 * ⛓ DISCOVERY, CARRY ON (⚖ the maintainer 2026-12-30, d88f2199): what the bot can't get to is put aside, it does something else first, and
 * comes back when something has changed. An exit gets its one Restart first; an exit it only passes gets none and never comes back. The
 * run ends with "finished" and what is still open. A small app with rooms; the looks: `setAside.test.js`; the real maze: `mazeRoom/mazeBotCarryOn.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TARGET_SOURCES } from './playbackBotUI.js';
import { makeApp as roomsApp, run } from './roomsApp.testkit.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const EXITS = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall'], ['side', 'Nook']], Hall: [['back', 'Start']], Nook: [['back', 'Start']] };
const PLACES = { 'Start chest': 'Start', 'Hall chest': 'Hall', 'Nook chest': 'Nook' };
/** `refuse(app, target)`: the room answers `false`. */
const makeApp = ({ refuse, ...more }) => Object.assign(roomsApp(more), { refuse });
const app = (more = {}) => makeApp({ exits: EXITS, places: PLACES, found: new Set(['Menu', 'Start']), ...more });
const play = async (a, ms = 60000) => { void a.bot.play(); await run(ms); return a; };
const lines = (a) => a.bot.getLog().filter((l) => l.startsWith('put aside'));
const names = (a) => a.bot.getPutAside().map((e) => e.name);
const END = 'finished — nothing reachable left in the discovered area:';
const NO_TILE = 'put aside: Start: the bot cannot walk to location "Start chest" — the room has no tile for it';
/** The walker takes the target and says later that it found no way. */
const late = (which, more = { noPath: true }) => (a, t) => {
    if (!which(a, t)) return false;
    a.bot.onWalkFailed({ substrate: 'maze', target: t, reason: 'no path from here', ...more });
    return true;
};

describe('a place', () => {
    it('put aside, something else done, back after a change, and checked', async () => {
        const a = await play(app({ refuse: (x, t) => t.name === 'Start chest' && !x.checked.includes('Hall chest') }));
        expect([a.checked, a.restarts, a.bot.isActive()]).toEqual([['Hall chest', 'Nook chest', 'Start chest'], 0, false]);
        // the line is in the log once, the thing in the list though it worked later, and the last line is today's
        expect([lines(a), a.bot.getPutAside()]).toEqual([[NO_TILE], [{ kind: 'location', region: 'Start', name: 'Start chest', from: 'Start', why: 'the room has no tile for it', state: expect.any(String) }]]);
        expect(a.bot.getStatus()).toBe(`${END} 3 locations checked, 4 regions found`);
    });
    it('never got: tried only after something has changed, "finished", and its name in the last line', async () => {
        const a = await play(app({ on: late((_x, t) => t.name === 'Start chest') }));
        const states = a.bot.getPutAside().map((e) => e.state);
        expect([a.checked, new Set(states).size, a.bot.getStatus()]).toEqual([['Hall chest', 'Nook chest'], states.length, `${END} 2 locations checked, 4 regions found; put aside: Start chest`]);
        expect(lines(a)[0]).toBe('put aside: Start: the bot cannot walk to location "Start chest" — no path from here');
        expect(lines(a)).toHaveLength(states.length);
        const n = states.length;
        await run(60000);
        expect(names(a)).toHaveLength(n);
    });
    it('the solver of a game finds no way: the same, and no new try while nothing has changed', async () => {
        const asked = [];
        const a = app({ exits: { ...EXITS, Start: [] }, hears: false, on: late((_x, t) => { if (t.name !== 'Start chest') return false; asked.push(t.name); return true; }, { cause: 'noWay' }) });
        await play(a, 600000);
        expect([asked.length, a.bot.getStatus()]).toEqual([1, `${END} 0 locations checked, 2 regions found; put aside: Start chest`]);
    });
    it.each([
        ['the walk failed for another reason', { on: late((_x, t) => t.name === 'Start chest', {}) }, 'Start: the bot cannot walk to location "Start chest" — no path from here'],
        ['the game is not running', { on: late((_x, t) => t.name === 'Start chest', { cause: 'notRunning' }) }, 'Start: the bot cannot walk to location "Start chest" — no path from here'],
        ['the panel shows no room, or another one', { refuse: (_x, t) => t.name === 'Start chest', hears: false }, 'Start has no tile for location "Start chest" — the router picked a target the substrate cannot reach'],
    ])('%s: today\'s stop, nothing put aside', async (_n, more, words) => {
        const a = await play(app(more));
        expect([a.bot.getStatus(), a.checked, names(a)]).toEqual([`error: ${words}`, [], []]);
    });
    it('the panel says why it refuses: today\'s stop', async () => {
        const a = app({ refuse: (_x, t) => t.name === 'Start chest' });
        a.controller.lastRefusal = 'the game has no feet';
        await play(a);
        expect([a.bot.getStatus(), names(a)]).toEqual(['error: Start: the bot cannot walk to location "Start chest" — the game has no feet', []]);
    });
    it('⏯ Step: the step that can\'t walk ends with the line, and the next one goes on; Play begins anew', async () => {
        const a = app({ refuse: (_x, t) => t.name === 'Start chest' });
        void a.bot.step(); await run(500);
        expect([a.bot.getStatus(), a.moves, names(a)]).toEqual([NO_TILE, [], ['Start chest']]);
        void a.bot.step(); await run(500);
        expect([a.moves, names(a)]).toEqual([['Start > Hall'], ['Start chest']]);
        void a.bot.play();
        expect(names(a)).toEqual([]);
    });
    it('a failure told after Stop puts nothing aside', async () => {
        const a = app({ on: (x) => { x.bot.stop(); x.bot.onWalkFailed({ target: { kind: 'location', name: 'Start chest' }, reason: 'no path', noPath: true }); return true; } });
        await play(a);
        expect([names(a), a.bot.getStatus()]).toEqual([[], expect.stringMatching(/^error: Start: /)]);
    });
});

describe('an exit the player is sent to', () => {
    const noSide = (_x, t) => t.name === 'side';
    it.each([['refused at once', { refuse: noSide }], ['no way found', { on: late(noSide) }], ['the solver finds no way', { hears: false, on: late(noSide, { cause: 'noWay' }) }]])('%s: one Restart, then put aside, and on', async (_n, more) => {
        // the Hall is reached first, so that something is left to do after the exit
        const exits = { ...EXITS, Start: [['side', 'Nook'], ['in', 'Hall']] };
        const a = await play(app({ exits, ...more }));
        expect([a.checked, a.restarts > 0, a.bot.getStatus()]).toEqual([['Start chest', 'Hall chest'], true, `${END} 2 locations checked, 3 regions found; put aside: 1 exit`]);
        expect(lines(a)[0]).toBe('put aside: Start: the bot cannot walk to exit "side" — no way there from here');
        const goals = a.bot.getPutAside().map((e) => e.state);
        expect(new Set(goals).size).toBe(goals.length);
    });
    it('a world without a Restart: put aside at once', async () => {
        const a = await play(app({ flag: false, refuse: noSide }));
        expect([a.checked, a.restarts, a.bot.getStatus()]).toEqual([['Start chest', 'Hall chest'], 0, `${END} 2 locations checked, 3 regions found; put aside: 1 exit`]);
    });
    it('back only after a check or an opening, not after a new room', async () => {
        const exits = { Menu: [['GameStart', 'Start']], Start: [['side', 'Nook'], ['in', 'Hall']], Hall: [['on', 'Attic']], Attic: [], Nook: [] };
        const tries = [], a = app({ exits, places: { 'Attic chest': 'Attic' }, refuse: (x, t) => { if (t.name === 'side') tries.push(x.checked.length); return t.name === 'side'; } });
        await play(a);
        expect([a.checked, tries[0], tries.includes(1)]).toEqual([['Attic chest'], 0, true]);
        expect(a.bot.getPutAside().map((e) => e.state)).toEqual(['0 0', '1 0']);
    });
    it('it is no way either: another one to the same places is used', async () => {
        const exits = { Menu: [['GameStart', 'Start']], Start: [['short', 'Nook'], ['in', 'Hall']], Hall: [['long', 'Nook']], Nook: [] };
        const a = await play(app({ exits, found: new Set(['Menu', 'Start', 'Hall', 'Nook']), refuse: (_x, t) => t.name === 'short' }));
        expect([a.checked.toSorted(), a.moves.includes('Hall > Nook')]).toEqual([Object.keys(PLACES).toSorted(), true]);
    });
    it('twin exits, one put aside: the other one is taken, and the first is no goal after that', async () => {
        const exits = { Menu: [['GameStart', 'Start']], Start: [['a', 'Nook'], ['b', 'Nook']], Nook: [['back', 'Start']] };
        const a = await play(app({ exits, places: { 'Nook chest': 'Nook' }, refuse: (_x, t) => t.name === 'a' }));
        expect([a.checked, a.moves.filter((m) => m === 'Start > Nook').length > 0, a.bot.getStatus()]).toEqual([['Nook chest'], true, `${END} 1 location checked, 3 regions found; put aside: 1 exit`]);
        // the walker takes the twin of itself: the exit it was sent to is taken too, and no longer put aside
        const b = await play(app({ exits, places: { 'Nook chest': 'Nook' }, refuse: (x, t) => t.name === 'a' && x.checked.length === 0,
            on: (x, t) => { if (t.name !== 'a') return false; x.move('Nook', 'b'); return true; } }));
        expect([names(b), b.bot.getStatus()]).toEqual([['a'], `${END} 1 location checked, 3 regions found`]);
    });
    it('a place that only the start reaches still gets its Restart after the first was put aside', async () => {
        // the Pit has no way out; the Nook is refused from the Start until the Hall's chest is checked
        const exits = { Menu: [['GameStart', 'Start']], Start: [['in', 'Pit'], ['side', 'Nook'], ['other', 'Hall']], Pit: [], Nook: [], Hall: [] };
        const a = await play(app({ exits, places: { 'Pit chest': 'Pit', 'Nook chest': 'Nook', 'Hall chest': 'Hall' }, refuse: (x, t) => t.name === 'side' && !x.checked.includes('Hall chest') }));
        expect([a.checked.toSorted(), a.bot.getStatus()]).toEqual([['Hall chest', 'Nook chest', 'Pit chest'], `${END} 3 locations checked, 5 regions found`]);
    });
    it('two places in rooms without a way out, both back after a change: the first is put aside again, the second still gets its Restart', async () => {
        // every exit is taken by then: that the first was put aside again is all that is new since the last Restart
        const exits = { Menu: [['GameStart', 'Start']], Start: [['in', 'Pit'], ['down', 'Cave'], ['side', 'Nook']], Pit: [], Cave: [], Nook: [] };
        const a = await play(app({ exits, places: { 'Pit chest': 'Pit', 'Cave chest': 'Cave', 'Nook chest': 'Nook' },
            refuse: (x, t) => t.name === 'Pit chest' || (t.name === 'Cave chest' && !x.checked.includes('Nook chest')) }), 600000);
        expect([a.checked, a.bot.getStatus()]).toEqual([['Nook chest', 'Cave chest'], `${END} 2 locations checked, 5 regions found; put aside: Pit chest`]);
    });
});

describe('the order', () => {
    it('the exit into an unknown room, then the place put aside, then the exit into a known room', async () => {
        const exits = { Menu: [['GameStart', 'Start']], Start: [['old', 'Hall'], ['new', 'Nook']], Hall: [['back', 'Start']], Nook: [['back', 'Start']] };
        const a = app({ exits, found: new Set(['Menu', 'Start', 'Hall']), places: { 'Start chest': 'Start' }, refuse: (x, t) => t.name === 'Start chest' && !x.moves.length });
        await play(a);
        const goals = a.bot.getDiscoveryGoals().map((g) => g.location ?? g.exit ?? g.kind);
        expect(goals.slice(0, 4)).toEqual(['Start chest', 'new', 'Start chest', expect.any(String)]);
        expect(goals.indexOf('old')).toBeGreaterThan(2);
    });
});

describe('everybody else, as before', () => {
    const refuse = (_x, t) => t.name === 'Start chest';
    const STOP = 'error: Start has no tile for location "Start chest" — the router picked a target the substrate cannot reach';
    it('the sphere list', async () => {
        const a = await play(makeApp({ exits: EXITS, places: PLACES, sphere: ['Start chest', 'Hall chest'], refuse }));
        expect([a.bot.getStatus(), a.checked, names(a)]).toEqual([STOP, [], []]);
    });
    it.each([['a click', (a) => a.bot.sendByClick({ kind: 'location', name: 'Start chest' })], ['a Manual walk-to', (a) => a.bot.walkToLocation('Start chest')]])('%s under the source Discovery, also after a run that put it aside', async (_n, send) => {
        const a = app({ refuse });
        const sent = [], { walkTo } = a.controller;
        a.controller.walkTo = (t) => { sent.push(t); return walkTo(t); };
        await play(a);
        a.move('Start');
        send(a);
        await run(5000);
        expect([a.bot.getStatus(), names(a), sent.at(-1)]).toEqual([STOP, [], { kind: 'location', name: 'Start chest' }]);
        expect(sent[0]).toEqual({ kind: 'location', name: 'Start chest', discovery: true });
    });
    it('Loop mode: nothing is put aside', async () => {
        const a = app({ on: (x, t) => { if (t.name !== 'Start chest') return false; x.loop = true; return late(() => true)(x, t); } });
        await play(a);
        expect([a.bot.getStatus(), names(a)]).toEqual(['error: Start: the bot cannot walk to location "Start chest" — no path from here', []]);
    });
    it('another source, Stop and a new world forget it', async () => {
        for (const forget of [(b) => b.stop(), (b) => b.reset(), (b) => b.setTargetSource(TARGET_SOURCES.sphere)]) {
            const a = await play(app({ refuse }));
            expect(names(a).length).toBeGreaterThan(0);
            forget(a.bot);
            expect([names(a), a.bot._aside.isEmpty()]).toEqual([[], true]);
        }
    });
});

it('one whole walk through a level only where every part of it is found, and never read off the item placements', async () => {
    const exits = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall']], Hall: [['on', 'Nook']], Nook: [] };
    for (const [parts, whole] of [[['Start', 'Hall', 'Nook'], true], [['Start', 'Cave', 'Nook'], false], [null, false]]) {
        const sent = [], a = app({ exits, places: { 'Nook chest': 'Nook' }, found: new Set(['Menu', 'Start', 'Hall', 'Nook']) });
        const { walkTo } = a.controller;
        Object.assign(a.controller, { wayParts: () => (a.here === 'Start' ? parts : null), walkTo: (t) => { sent.push(t.name); return walkTo(t); } });
        void a.bot.play();
        await run(100);
        expect([parts, sent[0]]).toEqual([parts, whole ? 'Nook chest' : 'in']);
    }
});

/** How often each exit was put aside in one state. */
const timesInOneState = (a) => {
    const n = {};
    for (const e of a.bot.getPutAside()) { const k = JSON.stringify([e.kind, e.region, e.name, e.state]); n[k] = (n[k] ?? 0) + 1; }
    return Object.values(n);
};
it.each([true, false])('an exit refused when it is asked for, but gone through when another one is: it stays aside after the second time (a Restart: %s)', async (flag) => {
    const exits = { Menu: [['GameStart', 'Start']], Start: [['a', 'Hall'], ['b', 'Hall']], Hall: [['x', 'Start'], ['y', 'Start'], ['z', 'Start']] };
    const door = { b: 'a', x: 'z', y: 'y', z: 'z' };
    const a = await play(app({ flag, exits, places: { 'Hall chest': 'Hall' }, on: (x, t) => {
        if (!door[t.name]) return late(() => true)(x, t);
        x.move(x.here === 'Start' ? 'Hall' : 'Start', door[t.name]);
        return true;
    } }));
    expect(a.bot.getStatus()).toMatch(/^finished/);
    expect(names(a)).toContain('a');
    expect(Math.max(...timesInOneState(a))).toBeLessThanOrEqual(2);
});

it('whatever is refused, now and then or for good, it ends, and nothing is put aside in one state more than twice', async () => {
    const wide = { Menu: [['GameStart', 'A']], A: [['ab', 'B'], ['ac', 'C']], B: [['ba', 'A'], ['bd', 'D']], C: [['ca', 'A'], ['cd', 'D'], ['ce', 'E']], D: [['db', 'B'], ['de', 'E']], E: [['ea', 'A']] };
    const places = { 'A chest': 'A', 'B chest': 'B', 'D chest': 'D', 'E chest': 'E' };
    let aside = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
        let s = seed * 7919;
        const dice = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return (s >> 8) % k; };
        const a = makeApp({ start: 'A', exits: wide, places, flag: seed % 3 > 0, found: new Set(['Menu', 'A']), refuse: () => dice(4) === 0, on: (x, t) => {
            if (dice(4) === 0) return late(() => true)(x, t);
            if (t.kind !== 'exit' || dice(3) > 0) return false;
            const [door, to] = wide[x.here][dice(wide[x.here].length)];
            x.move(to, door);
            return true;
        } });
        await play(a, 300000);
        const list = a.bot.getPutAside();
        aside += list.length;
        expect([seed, a.bot.getStatus().slice(0, 8), a.bot.isActive()]).toEqual([seed, 'finished', false]);
        expect(Math.max(0, ...timesInOneState(a))).toBeLessThanOrEqual(2);
    }
    expect(aside).toBeGreaterThan(40);
});

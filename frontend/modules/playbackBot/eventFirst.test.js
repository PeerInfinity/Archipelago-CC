/**
 * No walk to the goal, and none after one Restart: the bot goes and opens what the way needs, then plans again, so a Restart can come
 * in between (⚖ the maintainer 2026-12-29, 66902cd4). A small app with rooms whose controller walks when its clock runs. The real maze
 * panel: `mazeRoom/mazeBotEventRestart.test.js`; the planner alone: `procgenCore/eventFirst.test.js`.
 *
 *   Menu → Start → Hall → Cell (the lever, no way out) · Start → Shaft, behind the lever (the wheel, no way out)
 *   Start → Vault, behind the lever and the wheel · Pit: no way out
 *
 * Mutants, each red here: never asked; asked in Loop mode or for a price; the guard against circles out; the guard not begun anew by
 * a refused exit's Restart, by a landing in a solid, by Play or by a click; the errand kept when the player leaves the region, or when something else was opened on the way; the Manual
 * walk-to not going on once the lever is pulled.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { WALK_ORDERS } from './walkOrder.js';
import { PlaybackBotUI } from './playbackBotUI.js';

const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const both = (...items) => ({ rule: 'And', children: items.map(has) });
const LEVER = 'lever pulled', WHEEL = 'wheel turned', NOTCH = 'notch cut';
const REFUSED = (from) => `error: no path from ${from} to Vault, nor from the restart target Menu`;
const EXITS = {
    Menu: [['GameStart', 'Start']], Start: [['in', 'Hall'], ['deep', 'Shaft', has(LEVER)], ['gate', 'Vault', both(LEVER, WHEEL)]],
    Hall: [['drop', 'Cell'], ['hatch', 'Cell'], ['back', 'Start']], Cell: [], Shaft: [], Vault: [['out', 'Start']], Pit: [],
};
const EVENTS = { [LEVER]: 'Cell', [WHEEL]: 'Shaft', [NOTCH]: 'Side' }; // Side: one row's own room
const PLACES = { 'Vault chest': 'Vault', 'Hall chest': 'Hall' };
function rulesOf({ flag = true, exits = EXITS } = {}) {
    const regions = Object.fromEntries(Object.entries(exits).map(([name, list]) => [name, {
        exits: list.map(([exit, to, rule]) => ({ name: exit, connected_region: to, ...(rule ? { access_rule: rule } : {}) })),
        locations: [...Object.entries(PLACES).filter(([, r]) => r === name).map(([l]) => ({ name: l })),
            ...Object.entries(EVENTS).filter(([, r]) => r === name).map(([e, side], tag) => ({ name: e, event: true, event_kind: 'game_state',
                event_id: `flag:${side}:${tag}`, item: { name: e }, side, across: [], obstacle: { level: side, tag, class: 'lever', x: tag, y: 0 } }))],
    }]));
    return { regions: { 1: regions }, start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: flag } },
        preset_sidecars: { 1: Object.fromEntries(Object.keys(regions).filter((r) => r !== 'Menu').map((r) => [r, { substrate: 'maze' }])) } };
}

/** `on(app, target)`: what the room does with a target instead of the walk (true = it did something); `route(from, to)`: a walk the planner believes in. */
function makeApp({ start = 'Start', sphere = ['Vault chest'], flag = true, exits = EXITS, loop = false, on = () => false, route = () => null } = {}) {
    const rules = rulesOf({ flag, exits }), regions = new Map(Object.entries(rules.regions[1]));
    const app = { here: start, moves: [], checked: [], pulled: [], tiles: [], restarts: 0, loop };
    const staticData = { regions };
    const snapshot = () => ({ inventory: Object.fromEntries(app.pulled.map((e) => [e, 1])), checkedLocations: [...app.checked, ...app.pulled], flags: [], events: [] });
    const open = (rule) => !rule || evaluateRule(rule, createSnapshotInterface(snapshot(), staticData)) === true;
    const move = app.move = (to, exitName = null) => {
        const sourceRegion = app.here;
        app.moves.push(`${sourceRegion} > ${to}`);
        app.here = to;
        app.bot.onRegionMove({ sourceRegion, targetRegion: to, exitName });
    };
    const findPathWithExits = (from, to) => {
        const believed = route(from, to);
        if (believed) return believed;
        const queue = [[{ region: from, exitUsed: null }]], seen = new Set([from]);
        for (const path of queue) {
            const here = path.at(-1).region;
            if (here === to) return { steps: path, length: path.length - 1 };
            for (const e of regions.get(here).exits) if (!seen.has(e.connected_region) && open(e.access_rule)) { seen.add(e.connected_region); queue.push([...path, { region: e.connected_region, exitUsed: e.name }]); }
        }
        return null;
    };
    let target = null;
    const go = () => setTimeout(() => {
        const t = target;
        target = null;
        if (!t || on(app, t)) return;
        if (t.kind === 'tile') app.tiles.push(`${app.here} ${t.x},${t.y}`);
        else if (t.kind === 'exit') move(regions.get(app.here).exits.find((e) => e.name === t.name).connected_region, t.name);
        else if (EVENTS[t.name]) { app.pulled.push(t.name); app.moves.push(t.name); app.bot.onSnapshotUpdated(); }
        else { app.checked.push(t.name); app.bot.onLocationCheck({ locationName: t.name }); }
    }, 10);
    const controller = {
        play: go, step: go, instant: go, stop() { target = null; }, reset() {}, setRate() {}, setInstant() {}, lastRefusal: null,
        hasGoal: (r) => (r === app.here ? target !== null : undefined),
        walkTo: (t) => { if (app.refuse?.(app, t)) return false; target = t; return true; },
    };
    app.bot = new PlaybackBotUI({
        getSphereData: () => sphere.map((name, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [name] })),
        getStaticData: () => staticData, getRulesJson: () => rules, isLoopModeActive: () => app.loop,
        getActiveController: () => (app.here === 'Menu' ? null : controller), pathFinder: { findPathWithExits },
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: snapshot }, getCurrentRegion: () => app.here,
        restart: () => { app.restarts += 1; move('Menu'); move('Start', 'GameStart'); return { mode: 'world', target: 'Menu' }; },
    });
    app.controller = controller;
    return app;
}
const run = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const BACK = (from) => [`${from} > Menu`, 'Menu > Start'];
const IN = ['Start > Hall', 'Hall > Cell'];
const WHOLE = [...IN, LEVER, ...BACK('Cell'), 'Start > Shaft', WHEEL, ...BACK('Shaft'), 'Start > Vault'];

describe('the way needs two things opened, each where only a Restart leads on', () => {
    it.each([['Play', 'play'], ['Instant', 'instant']])('%s: one after the other, the first one first, and the goal', async (_name, how) => {
        const app = makeApp();
        void app.bot[how]();
        await run();
        expect([app.moves, app.checked, app.bot.getStatus()]).toEqual([WHOLE, ['Vault chest'], 'finished — 1 location visited']);
    });
    it('Step: the same way, a step at a time', async () => {
        const app = makeApp();
        for (let i = 0; i < 20 && !app.checked.length; i += 1) { void app.bot.step(); await run(200); }
        expect([app.moves, app.checked]).toEqual([WHOLE, ['Vault chest']]);
    });
    it('the way to the lever opens something else first and comes back through the same room: on to the lever', async () => {
        const app = makeApp({ start: 'Nook', exits: { ...EXITS, Nook: [['slit', 'Side'], ['door', 'Cell', has(NOTCH)]], Side: [['out', 'Nook']] } });
        void app.bot.play();
        await run();
        expect([app.moves, app.checked]).toEqual([['Nook > Side', NOTCH, 'Side > Nook', 'Nook > Cell', ...WHOLE.slice(2)], ['Vault chest']]);
    });
    it('from a place without a way out: a Restart first', async () => {
        const app = makeApp({ start: 'Pit' });
        void app.bot.play();
        await run();
        expect([app.moves, app.checked]).toEqual([[...BACK('Pit'), ...WHOLE], ['Vault chest']]);
    });
    it('from where the lever is: it is pulled at once', async () => {
        const app = makeApp({ start: 'Cell' });
        void app.bot.play();
        await run();
        expect([app.moves, app.checked]).toEqual([WHOLE.slice(IN.length), ['Vault chest']]);
    });
    it('sent by a click: the goal is kept all the way', async () => {
        const click = makeApp();
        expect(click.bot.sendByClick({ kind: 'location', name: 'Vault chest', regionName: 'Vault' })).toEqual({ ok: true });
        await run();
        expect([click.moves, click.checked]).toEqual([WHOLE, ['Vault chest']]);
    });
    it('the Manual walk-to to a tile: the goal is kept all the way', async () => {
        const app = makeApp();
        app.bot._syncCurrentRegion();
        expect(app.bot.walkToTile('Vault', 3, 4)).toEqual({ ok: true });
        await run();
        expect([app.moves, app.tiles]).toEqual([WHOLE, ['Vault 3,4']]);
    });
    it('the Manual walk-to where one walk pulls the lever and goes on: it goes on', async () => {
        const app = makeApp({ exits: { ...EXITS, Start: [['in', 'Hall'], ['gate', 'Vault', has(LEVER)]], Cell: [['out', 'Start']] } });
        app.bot._syncCurrentRegion();
        app.bot.walkToTile('Vault', 3, 4);
        await run();
        expect([app.moves, app.tiles, app.restarts]).toEqual([[...IN, LEVER, 'Cell > Start', 'Start > Vault'], ['Vault 3,4'], 0]);
    });
    it.each([['Stop', (b) => b.stop()], ['a click elsewhere', (b) => b.sendByClick({ kind: 'location', name: 'Hall chest', regionName: 'Hall' })]])('%s during a click\'s walk drops the errand', async (_name, act) => {
        const app = makeApp();
        app.bot.sendByClick({ kind: 'location', name: 'Vault chest', regionName: 'Vault' });
        await vi.waitFor(() => expect(app.here).toBe('Hall'), { interval: 1 });
        act(app.bot);
        await run();
        expect([app.here, app.pulled, app.checked]).toEqual(['Hall', [], _name === 'Stop' ? [] : ['Hall chest']]);
    });
});

describe('never in circles', () => {
    const lever = (t) => t.name === LEVER;
    it('the lever never moves while the player stands there: the bot waits, as at any obstacle, and Stop ends it', async () => {
        const app = makeApp({ on: (_a, t) => lever(t) });
        void app.bot.play();
        await run(60000);
        expect([app.moves, app.bot.getStatus()]).toEqual([IN, expect.stringMatching(/^\S* ?.*breaking lever@0,0 first \(flag:Cell:0\) — the route to Vault/)]);
        app.bot.stop();
        await run();
        expect([app.moves, app.restarts]).toEqual([IN, 0]);
    });
    it.each([['Play', (a) => a.bot.play()], ['a click', (a) => a.bot.sendByClick({ kind: 'location', name: 'Vault chest', regionName: 'Vault' })]])('%s: the room puts the player out each time: the stop in today\'s words; started again it tries once more', async (_name, go) => {
        const app = makeApp({ on: (a, t) => { if (lever(t)) a.move('Start'); return lever(t); } });
        for (const times of [1, 2]) {
            void go(app);
            await run(60000);
            expect([app.moves, app.bot.getStatus()]).toEqual([Array(times).fill([...IN, 'Cell > Start']).flat(), REFUSED('Start')]);
        }
    });
    it('the room is loaded anew, and Step after Step in it: no circle, the bot stays at it', async () => {
        let n = 0;
        const app = makeApp({ on: (a, t) => { if (!lever(t) || (n += 1) > 3) return false; a.move('Cell'); return true; } });
        void app.bot.play();
        await run();
        expect([n > 3, app.checked]).toEqual([true, ['Vault chest']]);
    });
    it('a route that is found on the way and leads back to where there is none: once, and the stop', async () => {
        const app = makeApp({ route: (from, to) => (from === 'Hall' && to === 'Vault' ? { length: 2,
            steps: [{ region: 'Hall', exitUsed: null }, { region: 'Start', exitUsed: 'back' }, { region: 'Vault', exitUsed: 'gate' }] } : null) });
        void app.bot.play();
        await run(60000);
        expect([app.moves, app.bot.getStatus()]).toEqual([['Start > Hall', 'Hall > Start'], REFUSED('Start')]);
    });
    it('a room without a way to the exit: its own Restart leads over the same rooms again, and on', async () => {
        const app = makeApp();
        let n = 0;
        app.refuse = (a, t) => t.name === 'drop' && (n += 1) === 1;
        void app.bot.play();
        await run();
        expect([app.moves, app.checked]).toEqual([['Start > Hall', ...BACK('Hall'), ...WHOLE], ['Vault chest']]);
    });
    it('a landing in a solid: round by the other door, over the same rooms again', async () => {
        const app = makeApp({ on: (a, t) => {
            if (!lever(t) || a.bot._lastArrivalExit !== 'drop') return false;
            a.bot.onWalkFailed({ target: t, reason: 'arrival-inside-solid', escape: { restart: true, solids: ['rock'], at: { level: 1, x: 1, y: 1 },
                arrivals: [{ region: 'Hall', exit: 'hatch', landing: 'Cell' }] } });
            return true;
        } });
        void app.bot.play();
        await run();
        expect([app.moves, app.checked, app.bot.getEscapes().avoided]).toEqual([[...IN, ...BACK('Cell'), ...WHOLE], ['Vault chest'], ['drop']]);
    });
    it.each([['the lever never moves', false], ['now and then something opens', true]])('whatever the rooms do, it ends: %s', async (_name, opens) => {
        const ends = new Set();
        let opened = 0;
        for (let seed = 1; seed <= 40; seed += 1) {
            let s = seed * 7919;
            const dice = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return (s >> 8) % k; };
            const names = Object.keys(EXITS).filter((r) => r !== 'Menu' && r !== 'Vault');
            const app = makeApp({ on: (a, t) => {
                if (!EVENTS[t.name]) return false;
                if (opens && dice(3) === 0) return false; // it does open
                if (opens && dice(2) === 0) { a.pulled.push(`other thing ${dice(5)}`); opened += 1; }
                a.move(names[dice(names.length)]);
                return true;
            } });
            app.refuse = (_a, t) => t.kind === 'exit' && dice(4) === 0;
            void app.bot.play();
            await run(60000);
            const before = app.moves.length;
            await run(60000);
            expect([seed, app.moves.length]).toEqual([seed, before]);
            ends.add(app.checked.length > 0);
        }
        expect([opened > 0, [...ends].sort()]).toEqual(opens ? [true, [false, true]] : [false, [false]]); // with things that open, some get to the goal
    });
});

describe('where nothing changes', () => {
    it('no way even with everything opened: today\'s refusal, word for word, and no step', async () => {
        const app = makeApp({ exits: { ...EXITS, Start: EXITS.Start.slice(0, 2) } });
        void app.bot.play();
        await run();
        expect([app.moves, app.bot.getStatus()]).toEqual([[], REFUSED('Start')]);
    });
    it('a world without the way back to the menu', async () => {
        const app = makeApp({ flag: false });
        void app.bot.play();
        await run();
        expect([app.moves, app.bot.getStatus()]).toEqual([[], 'error: no path from Start to Vault']);
    });
    it('Loop mode', () => {
        const app = makeApp({ loop: true });
        app.bot._syncCurrentRegion();
        app.bot.walkToLocation('Vault chest');
        return run().then(() => expect([app.moves, app.bot.getStatus()]).toEqual([[], REFUSED('Start')]));
    });
    it('a "Cheapest" order gives such a goal no price, so it comes last; then the bot goes the same way', async () => {
        const app = makeApp({ sphere: ['Vault chest', 'Hall chest'] });
        app.bot.setWalkOrder(WALK_ORDERS.sphereCheapest);
        const plan = vi.spyOn(app.bot, '_planRoute');
        void app.bot.play();
        await run();
        expect(app.checked).toEqual(['Hall chest', 'Vault chest']);
        const priced = plan.mock.calls.map(([, to, find], i) => [to, !!find, plan.mock.results[i].value.route !== null]);
        expect(priced[0]).toEqual(['Vault', true, false]);
    });
    it('the optional "route events" step plans as before: what has no route is given up by name', async () => {
        const app = makeApp();
        app.bot._syncCurrentRegion();
        app.bot._ensureQueueBuilt();
        const wheel = app.bot._getRulesJson().regions[1].Shaft.locations[0];
        app.bot._routeEventPlan = new Map([['Vault chest', [{ name: WHEEL, item: WHEEL, region: 'Vault', rule: null, eventId: wheel.event_id, obstacle: wheel.obstacle }]]]);
        expect(app.bot._takeRouteEventStep(app.bot._queue[0], '(1/1)', '')).toBe(false);
        expect(app.bot.getLog()).toEqual([expect.stringContaining(`given up: ${REFUSED('Start').slice('error: '.length)}`)]);
    });
});

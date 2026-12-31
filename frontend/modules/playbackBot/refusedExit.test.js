/**
 * No way from where the player stands to the exit the bot wants (⚖ the maintainer 2026-12-29, 5a2fafdc): the bot restarts and walks
 * there from the start, once per exit and goal; refused again it stops and says so. A small app with rooms whose controller walks
 * when its clock runs and answers `false` where `refuse` says so. The real maze panel: `mazeRoom/mazeBotRefusedExit.test.js`.
 *
 * Mutants, each red here: no limit; the set not emptied by Play; emptied by a Step; the flag, Loop mode, the named exit, the
 * controller's own `why` or the panel's region not asked; the goal read off the queue's cursor, or not in the key; the walker's
 * `noPath` not asked; a Restart while `walkTo` still runs, or after a Stop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WALK_ORDERS } from './walkOrder.js';
import { PlaybackBotUI, TARGET_SOURCES } from './playbackBotUI.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
const EXITS = {
    Menu: [['GameStart', 'Start']], Start: [['down', 'Pit']], Pit: [['up', 'Hall']],
    Hall: [['back', 'Start'], ['on', 'Attic']], Attic: [['out', 'Start']],
};
const PLACES = { 'Start chest': 'Start', 'Pit chest': 'Pit', 'Hall chest': 'Hall', 'Attic chest': 'Attic' };
const regions = new Map(Object.entries(EXITS).map(([name, exits]) => [name, {
    exits: exits.map(([exit, to]) => ({ name: exit, connected_region: to })),
    locations: Object.entries(PLACES).filter(([, r]) => r === name).map(([l]) => ({ name: l })),
}]));
const findPathWithExits = (from, to) => {
    const queue = [[{ region: from, exitUsed: null }]], seen = new Set([from]);
    for (const path of queue) {
        const here = path.at(-1).region;
        if (here === to) return { steps: path, length: path.length - 1 };
        for (const [exit, next] of EXITS[here]) if (!seen.has(next)) { seen.add(next); queue.push([...path, { region: next, exitUsed: exit }]); }
    }
    return null;
};
const AGAIN = 'error: Pit: the bot cannot walk to exit "up" — no way there from here';
const TODAY = 'error: Pit has no tile for exit "up" — the router picked a target the substrate cannot reach';

/**
 * `refuse(region, exit, n)`: does the room refuse, asked for the n-th time? With `false`; or, with `late` (the event's fields), it
 * takes the target and its walker says so: while `walkTo` runs, or `after` ms. `skip`: the Restart goes on from the menu.
 * `found`: Discovery mode, with these regions discovered; a region is discovered when the player enters it.
 */
function makeApp({ refuse, start = 'Pit', sphere = ['Hall chest'], flag = true, loop = false, wired = true, why = null, shows = (r) => r, plain = [], late = null, after = 0, skip = true, found = null }) {
    const app = { here: start, moves: [], checked: [], restarts: 0, asked: {}, idle: [] };
    const move = (to, exitName = null) => {
        const sourceRegion = app.here;
        app.moves.push(`${sourceRegion} > ${to}`);
        app.here = to;
        found?.add(to);
        app.bot.onRegionMove({ sourceRegion, targetRegion: to, exitName });
    };
    let target = null;
    const go = () => { if (!target) app.idle.push(app.here); return setTimeout(() => {
        const t = target;
        target = null;
        if (!t) return;
        if (t.kind === 'exit') move(EXITS[app.here].find(([e]) => e === t.name)[1], t.name);
        else { app.checked.push(t.name); app.bot.onLocationCheck({ locationName: t.name }); }
    }, 10); };
    const controller = {
        play: go, step: go, instant: go, stop() {}, reset() {}, setRate() {}, setInstant() {}, lastRefusal: why,
        hasGoal: (r) => (shows(r) === app.here ? target !== null : undefined),
        walkTo: (t) => {
            const key = `${app.here}/${t.name}`;
            app.asked[key] = (app.asked[key] ?? 0) + 1;
            if (refuse(app.here, t.name, app.asked[key])) {
                if (!late) return false;
                const fail = () => app.bot.onWalkFailed({ substrate: 'maze', target: { ...t }, reason: 'the walker says no', ...late });
                if (after) setTimeout(fail, after); else fail();
                return true;
            }
            target = t;
            return true;
        },
    };
    app.bot = new PlaybackBotUI({
        getSphereData: () => sphere.map((name, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [name] })),
        getStaticData: () => ({ regions }),
        getRulesJson: () => ({
            start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: flag } },
            preset_sidecars: { 1: Object.fromEntries(Object.keys(EXITS).filter((r) => r !== 'Menu' && !plain.includes(r)).map((r) => [r, { substrate: 'maze' }])) },
        }),
        getActiveController: () => (app.here === 'Menu' ? null : controller),
        pathFinder: { findPathWithExits },
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => ({ checkedLocations: app.checked.slice() }) },
        getCurrentRegion: () => app.here,
        isLoopModeActive: () => loop,
        discovery: found && {
            isActive: () => true, ruleHolds: () => true, contentSettings: () => ({}),
            state: () => ({ isRegionDiscovered: (n) => found.has(n), isExitDiscovered: (n) => found.has(n), isLocationDiscovered: (n) => found.has(PLACES[n]) }),
        },
        restart: !wired ? null : () => {
            app.restarts += 1;
            app.moves.push('RESTART');
            target = null;
            move('Menu');
            if (skip) move('Start', 'GameStart');
            return { mode: 'world', target: 'Menu' };
        },
        publish: (event, d) => { if (event === 'user:regionMove') move(d.targetRegion, d.exitName); },
    });
    app.move = move;
    app.discovered = () => [...found].toSorted();
    if (found) app.bot.setTargetSource(TARGET_SOURCES.discovery);
    return app;
}
const run = (ms = 20000) => vi.advanceTimersByTimeAsync(ms);
const up = (r, e) => r === 'Pit' && e === 'up';
const upOnce = (r, e, n) => up(r, e) && n === 1;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const STARTS = [['Play', (bot) => bot.play()], ['Instant', (bot) => bot.instant()]];
const CLICK = ['a click', (bot) => bot.sendByClick({ kind: 'location', name: 'Hall chest' })];

describe('no way to the exit from here', () => {
    it.each([...STARTS, CLICK])('%s: one Restart, and from the start it gets there; today\'s status line', async (_name, start) => {
        const app = makeApp({ refuse: upOnce });
        void start(app.bot);
        await run();
        expect([app.checked, app.restarts, app.moves]).toEqual([['Hall chest'], 1, ['RESTART', 'Pit > Menu', 'Menu > Start', 'Start > Pit', 'Pit > Hall']]);
        expect(app.bot.getLog()).toContainEqual(expect.stringMatching(/restarting \(no walk from Pit\) → /));
    });
    it.each([...STARTS, CLICK])('%s: refused again for the same goal: it stops there and says so; started again it tries once more', async (_name, start) => {
        const app = makeApp({ refuse: up });
        void start(app.bot);
        await run();
        expect([app.restarts, app.here, app.bot.getStatus()]).toEqual([1, 'Pit', AGAIN]);
        void start(app.bot);
        await run();
        expect([app.restarts, app.here, app.bot.getStatus()]).toEqual([2, 'Pit', AGAIN]);
    });
    it('Step: the Restart is a step of its own, and more Steps do not go round in circles; Stop ends that run', async () => {
        const app = makeApp({ refuse: up });
        const step = async () => { const n = app.moves.length; void app.bot.step(); await run(); return app.moves.slice(n); };
        expect(await step()).toEqual(['RESTART', 'Pit > Menu', 'Menu > Start']);
        expect(await step()).toEqual(['Start > Pit']);
        for (let i = 0; i < 4; i += 1) expect([await step(), app.bot.getStatus()]).toEqual([[], AGAIN]);
        app.bot.stop();
        expect((await step())[0]).toBe('RESTART');
    });
    it.each([['in the sphere log\'s order', WALK_ORDERS.inOrder], ['cheapest first', WALK_ORDERS.sphereCheapest]])('another goal at the same exit is a new try, %s', async (_name, order) => {
        // Refused the first time for each of two goals behind it; the player is carried back to the Pit between them. By cost the
        // queue's cursor stays on the first row, which is out of reach for now, so it is no name for the goal.
        const app = makeApp({ refuse: (r, e, n) => up(r, e) && (n === 1 || n === 3), sphere: ['Attic chest', 'Hall chest'] });
        app.bot.setWalkOrder(order);
        const asked = vi.spyOn(app.bot, '_refusedExitVerdict');
        const first = order === WALK_ORDERS.inOrder ? 'Attic chest' : 'Hall chest';
        void app.bot.play();
        await vi.waitFor(() => expect(app.checked).toEqual([first]), { timeout: 60000, interval: 1 });
        app.move('Pit');
        await run(60000);
        const goals = asked.mock.calls.map(([, o]) => o.goal);
        expect([goals, app.restarts, app.checked.length]).toEqual([[first, first === 'Hall chest' ? 'Attic chest' : 'Hall chest'], 2, 2]);
    });
    it('several refused exits on the way to one goal: at most one Restart for each, whatever the rooms answer', async () => {
        const exits = Object.values(EXITS).flat().length;
        let ended = 0;
        for (let seed = 1; seed <= 40; seed += 1) {
            let s = seed * 7919;
            const app = makeApp({ sphere: ['Attic chest'], refuse: () => { s = (s * 1103515245 + 12345) % 2147483648; return (s >> 8) % 3 !== 0; } });
            void app.bot.play();
            await run(60000);
            expect(app.restarts).toBeLessThanOrEqual(exits);
            if (app.checked.length || /no way there|has no tile/.test(app.bot.getStatus())) ended += 1;
        }
        expect(ended).toBe(40);
        const both = makeApp({ sphere: ['Attic chest'], refuse: (r, e, n) => upOnce(r, e, n) || e === 'on' });
        void both.bot.play();
        await run(60000);
        expect([both.restarts, both.bot.getStatus()]).toEqual([2, AGAIN.replace('Pit', 'Hall').replace('up', 'on')]);
    });
    it.each([['while it is being asked', 0], ['some time after', 300]])('the walker takes the exit and finds no way, %s: the same', async (_name, after) => {
        const once = makeApp({ refuse: upOnce, late: { noPath: true }, after });
        void once.bot.play();
        await run();
        expect([once.checked, once.restarts]).toEqual([['Hall chest'], 1]);
        const ever = makeApp({ refuse: up, late: { noPath: true }, after });
        void ever.bot.play();
        await run();
        expect([ever.restarts, ever.here, ever.bot.getStatus()]).toEqual([1, 'Pit', AGAIN]);
        // no clock for a walker without a target, not after the last refusal either (a late one had its clock already)
        if (!after) expect([once.idle, ever.idle]).toEqual([[], []]);
    });
    it('the walker says so while it is being asked, by Step: no clock starts without a target, for such a walker plays the room by itself', async () => {
        const app = makeApp({ refuse: upOnce, late: { noPath: true } });
        void app.bot.step();
        await run();
        expect([app.restarts, app.here, app.idle]).toEqual([1, 'Start', []]);
    });
    it('the walker says so after a Stop: no Restart', async () => {
        const app = makeApp({ refuse: up, late: { noPath: true }, after: 300 });
        void app.bot.play();
        await run(100);
        app.bot.stop();
        await run();
        expect([app.asked['Pit/up'], app.restarts, app.here]).toEqual([1, 0, 'Pit']);
    });
    it('a new world is a new try', async () => {
        const app = makeApp({ refuse: up });
        void app.bot.play();
        await run();
        app.bot.reset();
        expect(app.bot._refusedExits.size).toBe(0);
    });
});

describe('the target source Discovery', () => {
    // everything but the Attic is found, and the way out of the Pit is the only one left to it
    const known = () => new Set(['Menu', 'Start', 'Pit', 'Hall']);
    it.each([['on', true], ['off', false]])('"Skip the menu" %s: one Restart, on from the start over found exits only, and to the end', async (_name, skip) => {
        const app = makeApp({ refuse: upOnce, found: known(), skip });
        const at = [];
        const restart = app.bot._restart;
        app.bot._restart = () => { const before = app.discovered(); const out = restart(); at.push([before, app.discovered()]); return out; };
        void app.bot.play();
        await run(60000);
        expect([app.restarts, app.checked.toSorted(), app.bot.getStatus()]).toEqual([1, Object.keys(PLACES).toSorted(), expect.stringMatching(/^finished/)]);
        expect(at).toEqual([[at[0][0], at[0][0]]]);
        expect(app.bot.getLog().filter((l) => /^restarting/.test(l)).join()).not.toMatch(/Attic/);
    });
    it('refused for good: it ends, with one Restart for each goal behind the exit', async () => {
        const app = makeApp({ refuse: up, found: known() });
        const asked = vi.spyOn(app.bot, '_refusedExitVerdict');
        void app.bot.play();
        await run(60000);
        const goals = new Set(asked.mock.calls.map(([, o]) => o.goal));
        expect([app.restarts, app.bot.getStatus()]).toEqual([goals.size, expect.stringMatching(/^finished — .*; put aside: 1 exit$/)]); // `carryOn.test.js`
    });
    it('Menu and Start not found before: found by the Restart, as by any arrival, and nothing else; and it ends', async () => {
        const app = makeApp({ refuse: up, found: new Set(['Pit', 'Hall']), skip: false });
        void app.bot.play();
        await run(60000);
        expect([app.restarts, app.moves.at(-1)]).toEqual([1, expect.any(String)]);
        expect(app.bot.getStatus()).toMatch(/^(finished|error)/);
        expect(app.discovered()).toEqual(['Hall', 'Menu', 'Pit', 'Start']);
    });
});

describe('as before: no Restart', () => {
    it('the walk failed for another reason', async () => {
        const app = makeApp({ refuse: up, late: { cause: 'noWay' } });
        void app.bot.play();
        await run();
        expect([app.restarts, app.bot.getStatus()]).toEqual([0, 'error: Pit: the bot cannot walk to exit "up" — the walker says no']);
    });
    it.each([
        ['a world without a way back to the menu', { flag: false }],
        ['no Restart wired', { wired: false }],
        ['the panel does not show this region yet', { shows: () => null }],
    ])('%s: the words it always said', async (_name, more) => {
        const app = makeApp({ refuse: up, ...more });
        void app.bot.play();
        await run();
        expect([app.restarts, app.here, app.bot.getStatus()]).toEqual([0, 'Pit', TODAY]);
    });
    it('Loop mode', async () => {
        const app = makeApp({ refuse: up, loop: true });
        app.bot._currentRegion = 'Pit';
        app.bot.walkToLocation('Hall chest');
        await run();
        expect([app.restarts, app.bot.getStatus()]).toEqual([0, TODAY]);
    });
    it('an exit the player named', async () => {
        const app = makeApp({ refuse: up });
        expect(app.bot.sendByClick({ kind: 'exit', name: 'up' })).toEqual({ ok: true });
        await run();
        expect([app.restarts, app.bot.getStatus()]).toEqual([0, TODAY]);
    });
    it('the controller says why', async () => {
        const app = makeApp({ refuse: up, why: 'the game is not there' });
        void app.bot.play();
        await run();
        expect([app.restarts, app.bot.getStatus()]).toEqual([0, 'error: Pit: the bot cannot walk to exit "up" — the game is not there']);
    });
    it('a refused location', async () => {
        const app = makeApp({ refuse: (r, e) => e === 'Pit chest', sphere: ['Pit chest'] });
        void app.bot.play();
        await run();
        expect([app.restarts, app.bot.getStatus()]).toEqual([0, TODAY.replace('exit "up"', 'location "Pit chest"')]);
    });
    it('a region the bot plays by itself', async () => {
        const app = makeApp({ refuse: up, plain: ['Pit'] });
        void app.bot.play();
        await run();
        expect([app.restarts, app.moves[0]]).toEqual([0, 'Pit > Hall']);
    });
});

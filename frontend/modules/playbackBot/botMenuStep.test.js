/**
 * The Playback Bot on the menu (⚖ the maintainer 2026-12-26, 7ee268d2): after its own Restart it takes the route's exit from
 * there when nobody took the start hop, and it never adds a move to a hop that was taken. And a direct move that waits for its
 * moment is dropped when the player has left the region it was meant for.
 *
 * A small app: `move` is gameState's, one region at a time, told to the bot in the same turn, like the dispatcher does. The rooms
 * have a controller that walks through an exit when the bot asks it to (`walks`), the menu is a plain region.
 *
 * Mutants, each red here: the app isn't asked where the player is; the waiting move isn't checked; the menu's first exit is
 * taken; a step goes on by itself; a plan that goes on after a Stop; a clock with no target.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackBotUI } from './playbackBotUI.js';

const EXITS = {
    Menu: [['Other start', 'Elsewhere'], ['GameStart', 'Start']],
    Start: [['down', 'Pit'], ['east', 'Hall']], Pit: [], Hall: [], Elsewhere: [], Lost: [],
};
const ROOMS = ['Start', 'Pit', 'Hall', 'Elsewhere'];
const PLACES = { 'Pit chest': 'Pit', 'Hall chest': 'Hall', 'Lost chest': 'Lost' };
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

/** `shut`: from the Restart on, no way leads anywhere. `hop`: the exit the world's own Restart takes on from the menu, or null: the player stays there. */
function makeApp({ hop = null, refused = false, start = 'Pit', plain = [], sphere = ['Hall chest'], shut = false } = {}) {
    // `clock`: targets and clock commands, in order; `slow`: the state is asked for and answers when `answer` is called
    const app = { here: start, moves: [], checked: [], walks: [], clock: [], slow: false, waiting: [], noTile: false };
    app.answer = () => { app.slow = false; for (const r of app.waiting.splice(0)) r(); };
    const tick = (what) => () => { app.clock.push(`${app.here}: ${what}`); };
    const move = (by, to, exitName = null) => {
        const sourceRegion = app.here;
        app.moves.push(`${by}: ${sourceRegion} > ${to}`);
        app.here = to;
        app.bot.onRegionMove({ sourceRegion, targetRegion: to, exitName });
    };
    const controller = {
        play: tick('PLAY'), stop() {}, step: tick('STEP'), instant: tick('INSTANT'), reset() {}, setRate() {}, setInstant() {},
        walkTo: (t) => { if (app.noTile) return false; app.walks.push(`${app.here}: ${t.name}`); app.clock.push(`${app.here}: ${t.name}`); return true; },
    };
    app.bot = new PlaybackBotUI({
        getSphereData: () => sphere.map((name, i) => ({ sphereIndex: i, fractionalIndex: 1, locations: [name] })),
        getStaticData: () => ({ regions }),
        getRulesJson: () => ({
            start_regions: { 1: ['Menu'] }, exporter: { 1: { return_to_menu: true } },
            preset_sidecars: { 1: Object.fromEntries(ROOMS.filter((r) => !plain.includes(r)).map((r) => [r, { substrate: 'maze' }])) },
        }),
        getActiveController: () => (app.here === 'Menu' || plain.includes(app.here) ? null : controller),
        pathFinder: { findPathWithExits: (from, to) => (shut && app.moves.length ? null : findPathWithExits(from, to)) },
        stateManagerProxy: { pingWorker: () => (app.slow ? new Promise((r) => { app.waiting.push(r); }) : Promise.resolve()), getLatestStateSnapshot: () => ({ checkedLocations: app.checked.slice() }) },
        getCurrentRegion: () => app.here,
        isLoopModeActive: () => false,
        restart: () => {
            if (refused) { app.bot.onRegionMove({ sourceRegion: app.here, targetRegion: 'Menu' }); return { mode: 'world', target: 'Menu' }; }
            move('restart', 'Menu');
            if (hop) move('hop', EXITS.Menu.find(([e]) => e === hop)[1], hop);
            return { mode: 'world', target: 'Menu' };
        },
        publish: (event, d) => {
            if (event === 'user:regionMove') move('bot', d.targetRegion, d.exitName);
            else { app.checked.push(d.locationName); app.moves.push(`check ${d.locationName}`); app.bot.onLocationCheck(d); }
        },
    });
    app.move = move;
    return app;
}
const run = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the bot after its own Restart', () => {
    it.each([['Play', (bot) => bot.play()], ['Instant', (bot) => bot.instant()]])('%s, nobody takes the hop: the route\'s exit from the menu, once, not its first', async (_name, start) => {
        const app = makeApp();
        await start(app.bot);
        await run(20000);
        expect(app.moves).toEqual(['restart: Pit > Menu', 'bot: Menu > Start']);
        expect([app.walks, app.bot.getRestartPending(), app.bot.isActive()]).toEqual([['Start: east'], null, true]);
    });
    it('the hop is taken: no second move', async () => {
        const app = makeApp({ hop: 'GameStart' });
        await app.bot.play();
        await run(20000);
        expect([app.moves, app.walks]).toEqual([['restart: Pit > Menu', 'hop: Menu > Start'], ['Start: east']]);
    });
    it('the Restart did not move the player: nothing is sent, and the status says so', async () => {
        const app = makeApp({ refused: true });
        await app.bot.play();
        await run(20000);
        expect([app.moves, app.walks, app.bot.getStatus()]).toEqual([[], [], 'blocked: the move to Menu did not land (still in Pit)']);
    });
    it.each([['found so on the menu, after a Restart', 'Pit', ['restart: Pit > Menu']], ['from the menu itself', 'Menu', []]])('no way on, %s: it says so and does not restart again', async (_name, start, moves) => {
        const app = makeApp({ start, shut: true, ...(start === 'Menu' ? { sphere: ['Lost chest'] } : {}) });
        await app.bot.play();
        await run(60000);
        expect([app.moves, app.walks, app.bot.getStatus()]).toEqual([moves, [], expect.stringMatching(/no path|no route|blocked|not found/)]);
    });
    it('a target that was asked for by a click goes on from the menu too', async () => {
        const app = makeApp();
        expect(app.bot.sendByClick({ kind: 'location', name: 'Hall chest' })).toEqual({ ok: true });
        await run(20000);
        expect([app.moves, app.walks]).toEqual([['restart: Pit > Menu', 'bot: Menu > Start'], ['Start: east']]);
    });
    it('Step: the Restart is one step, the exit from the menu the next', async () => {
        const app = makeApp();
        await app.bot.step();
        await run(20000);
        expect([app.moves, app.bot.getStatus()]).toEqual([['restart: Pit > Menu'], expect.stringMatching(/restarting \(no walk from Pit\)/)]);
        await app.bot.step();
        await run(20000);
        expect(app.moves).toEqual(['restart: Pit > Menu', 'bot: Menu > Start']);
    });
    it('Stop while the exit waits for its moment: the player stays on the menu, and Play goes on', async () => {
        const app = makeApp();
        await app.bot.play();
        app.bot.stop();
        await run(20000);
        expect(app.moves).toEqual(['restart: Pit > Menu']);
        await app.bot.play();
        await run(20000);
        expect(app.moves).toEqual(['restart: Pit > Menu', 'bot: Menu > Start']);
    });
    it('the player clicks the exit in that time: the bot goes on from the room, and does not move them again', async () => {
        const app = makeApp();
        await app.bot.play();
        app.move('click', 'Start', 'GameStart');
        await run(20000);
        expect([app.moves, app.walks]).toEqual([['restart: Pit > Menu', 'click: Menu > Start'], ['Start: east']]);
    });
});

describe('a direct move that waits for its moment', () => {
    it('is dropped when the player has left its region: a check, for a room the bot plays by its controller now', async () => {
        const app = makeApp({ plain: ['Pit'], sphere: ['Pit chest'] });
        await app.bot.play();
        app.move('click', 'Start');
        await run(20000);
        expect([app.moves, app.walks]).toEqual([['click: Pit > Start'], ['Start: down']]);
    });
    it('a world of plain regions sends what it always did, in the same order', async () => {
        const app = makeApp({ plain: ROOMS, start: 'Menu', sphere: ['Pit chest'] });
        await app.bot.play();
        await run(20000);
        expect(app.moves).toEqual(['bot: Menu > Start', 'bot: Start > Pit', 'check Pit chest']);
        expect(app.bot.getStatus()).toMatch(/^finished/);
    });
});

describe('Stop, a new world or a new target while the bot waits for the state', () => {
    /** Play in Start; the bot comes to another room and asks; `then` happens; the answer comes. What was sent after `then`. */
    async function during(then, { hop = 'GameStart' } = {}) {
        const app = makeApp({ start: 'Start', hop });
        await app.bot.play();
        await run(500);
        app.slow = true;
        app.move('walk', 'Elsewhere');
        await then(app);
        for (const list of [app.moves, app.clock]) list.length = 0;
        app.answer();
        await run(20000);
        return [app.moves, app.clock, app.bot.isActive()];
    }
    it.each([['GameStart'], [null]])('Stop, and the player goes where no way leads on: nothing is sent, no Restart (hop %s)', async (hop) => {
        expect(await during((app) => { app.bot.stop(); app.move('player', 'Pit'); }, { hop })).toEqual([[], [], false]);
    });
    it('a new world, which resets the bot', async () => {
        expect(await during((app) => { app.bot.reset(); app.move('player', 'Pit'); })).toEqual([[], [], false]);
    });
    it('Stop, then Play: one plan goes on, not two', async () => {
        const [moves, clock, active] = await during((app) => { app.bot.stop(); app.move('player', 'Start'); app.bot.play(); });
        expect([moves, clock.filter((c) => c.endsWith('east')), clock[0], active]).toEqual([[], ['Start: east'], 'Start: east', true]);
    });
    it('Stop, then a place by click: only that one is walked to', async () => {
        const [moves, clock, active] = await during((app) => { app.bot.stop(); app.move('player', 'Start'); app.bot.sendByClick({ kind: 'location', name: 'Pit chest' }); });
        expect([moves, clock, active]).toEqual([[], ['Start: down', 'Start: PLAY'], false]);
    });
    it('no Stop, and the region is left meanwhile: the walk goes on from where the player is', async () => {
        const [moves, clock, active] = await during((app) => app.move('walk', 'Start'));
        expect([moves, clock, active]).toEqual([[], ['Start: east', 'Start: PLAY'], true]);
    });
    it('no Stop: a Restart is taken as ever', async () => {
        const [moves, clock] = await during((app) => app.move('walk', 'Pit'));
        expect([moves, clock]).toEqual([['restart: Pit > Menu', 'hop: Menu > Start'], ['Start: east', 'Start: PLAY']]);
    });
});

describe('the clock starts with a target, on every road into Play', () => {
    const START = [['Play', (bot) => bot.play(), 'PLAY'], ['Instant', (bot) => bot.instant(), 'INSTANT']];
    it.each(START.flatMap(([n, go, c]) => ['GameStart', null].map((hop) => [n, hop, go, c])))('%s where only a Restart helps (hop %s): the plan after it starts the clock', async (_n, hop, go, clock) => {
        const app = makeApp({ hop });
        await go(app.bot);
        await run(20000);
        expect(app.clock).toEqual(['Start: east', `Start: ${clock}`]);
    });
    it('Stop between the Restart and its next plan: neither target nor clock, and Play goes on from there', async () => {
        const app = makeApp({ hop: 'GameStart' });
        const played = app.bot.play();
        app.slow = true;
        await played;
        expect(app.moves).toEqual(['restart: Pit > Menu', 'hop: Menu > Start']);
        app.bot.stop();
        app.answer();
        await run(20000);
        expect(app.clock).toEqual([]);
        await app.bot.play();
        expect(app.clock.slice(0, 2)).toEqual(['Start: east', 'Start: PLAY']);
    });
    it('Play after a Stop in mid-walk: the clock, for the target that still stands', async () => {
        const app = makeApp({ start: 'Start' });
        await app.bot.play();
        app.bot.stop();
        app.clock.length = 0;
        await app.bot.play();
        expect(app.clock).toEqual(['Start: PLAY']);
    });
    it('Step, and Stop before the state is there: no step, though the last target still stands', async () => {
        const app = makeApp({ start: 'Start' });
        await app.bot.play();
        app.bot.stop();
        app.clock.length = 0;
        app.slow = true;
        const stepped = app.bot.step();
        app.bot.stop();
        app.answer();
        await stepped;
        expect(app.clock).toEqual([]);
    });
    it('no sphere log: the clock alone, as a remote control', async () => {
        const app = makeApp({ start: 'Start', sphere: [] });
        await app.bot.play();
        expect(app.clock).toEqual(['Start: PLAY']);
    });
    it('nothing left to do, no way on, a walk the room refuses: no clock', async () => {
        for (const [more, noTile] of [[{ sphere: ['Pit chest'], start: 'Pit' }, false], [{ sphere: ['Lost chest'], start: 'Start' }, false], [{ start: 'Start' }, true]]) {
            const app = makeApp(more);
            app.noTile = noTile;
            if (more.start === 'Pit') app.checked.push('Pit chest');
            await app.bot.play();
            await run(5000);
            expect(app.clock).toEqual([]);
        }
    });
    it.each([['Play', (bot) => bot.play()], ['Step', (bot) => bot.step()]])('a walk the room refused, then the way is open: %s asks for it again', async (_n, go) => {
        const app = makeApp({ start: 'Start' });
        app.noTile = true;
        await app.bot.play();
        expect(app.bot.getStatus()).toMatch(/^error: /);
        await go(app.bot);
        expect(app.bot.getStatus()).toMatch(/^error: /); // still refused: it says so again
        app.noTile = false;
        await go(app.bot);
        expect(app.clock.slice(0, 2)).toEqual(['Start: east', 'Start: PLAY']);
    });
    it('Step: a tick with a target, none for a Restart', async () => {
        const app = makeApp({ hop: 'GameStart' });
        await app.bot.step();
        await run(5000);
        expect(app.clock).toEqual([]);
        await app.bot.step();
        expect(app.clock).toEqual(['Start: east', 'Start: PLAY', 'Start: STEP']);
    });
});

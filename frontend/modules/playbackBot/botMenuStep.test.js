/**
 * The Playback Bot on the menu (⚖ the maintainer 2026-12-26, 7ee268d2): after its own Restart it takes the route's exit from
 * there when nobody took the start hop, and it never adds a move to a hop that was taken. And a direct move that waits for its
 * moment is dropped when the player has left the region it was meant for.
 *
 * A small app: `move` is gameState's, one region at a time, told to the bot in the same turn, like the dispatcher does. The rooms
 * have a controller that walks through an exit when the bot asks it to (`walks`), the menu is a plain region.
 *
 * Mutants, each red here: the app isn't asked where the player is; the waiting move isn't checked; the menu's first exit is
 * taken; a step goes on by itself.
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
    const app = { here: start, moves: [], checked: [], walks: [] };
    const move = (by, to, exitName = null) => {
        const sourceRegion = app.here;
        app.moves.push(`${by}: ${sourceRegion} > ${to}`);
        app.here = to;
        app.bot.onRegionMove({ sourceRegion, targetRegion: to, exitName });
    };
    const controller = {
        play() {}, stop() {}, step() {}, instant() {}, reset() {}, setRate() {}, setInstant() {},
        walkTo: (t) => { app.walks.push(`${app.here}: ${t.name}`); return true; },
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
        stateManagerProxy: { pingWorker: () => Promise.resolve(), getLatestStateSnapshot: () => ({ checkedLocations: app.checked.slice() }) },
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

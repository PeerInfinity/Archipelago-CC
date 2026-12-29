/**
 * A walk the bot was sent on (a click, the Manual walk-to) goes on in the next room only once the room change is over (⚖ the maintainer
 * 2026-12-29, 3a7db6e3): this walker loses a target that it gets while the change is told, as the maze's NES view does under Instant.
 * Whatever is newer than the wait wins. The real maze panel: `mazeRoom/mazeBotSentOn.test.js`.
 *
 * Mutants, each red here: no wait; no look at a newer target; none at a newer move.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeApp, run } from './roomsApp.testkit.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const EXITS = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall']], Hall: [['back', 'Start'], ['on', 'Vault']], Vault: [['out', 'Start']] };
const places = { 'Vault chest': 'Vault', 'Hall chest': 'Hall', 'Start chest': 'Start' };
function makeWalk(more = {}) {
    const app = makeApp({ exits: EXITS, places, ...more });
    const { walkTo } = app.controller;
    app.asked = [];
    app.controller.walkTo = (t) => { app.asked.push(`${app.here}: ${t.name ?? `${t.x},${t.y}`}`); return app.moving ? true : walkTo(t); };
    app.bot._syncCurrentRegion();
    return app;
}
const click = (app, name = 'Vault chest') => app.bot.sendByClick({ kind: 'location', name, regionName: places[name] });
/** The snapshot takes `ms`, and `act` comes in the middle of the wait after the move into `room`. */
async function during(app, room, act) {
    app.bot._stateManagerProxy.pingWorker = () => new Promise((r) => { setTimeout(r, 100); });
    await vi.waitFor(() => expect(app.here).toBe(room), { interval: 1 });
    await run(50);
    act();
}

describe('one click is enough', () => {
    it.each([['from two rooms away', 'Start'], ['from the room before', 'Hall']])('%s: to the chest', async (_name, start) => {
        const app = makeWalk({ start });
        click(app);
        await run();
        expect([app.checked, app.bot._clickWalk, app.bot._pendingManualTarget]).toEqual([['Vault chest'], null, null]);
    });
    it('the Manual walk-to to a tile', async () => {
        const app = makeWalk();
        app.bot.walkToTile('Vault', 3, 4);
        await run();
        expect(app.tiles).toEqual(['Vault 3,4']);
    });
    it('in the room itself the walk begins at once, as ever', () => {
        const app = makeWalk();
        click(app, 'Start chest');
        expect(app.asked).toEqual(['Start: Start chest']);
    });
});

describe('what comes during the wait wins', () => {
    const nothing = (app) => expect(app.asked.filter((a) => /Vault chest|3,4/.test(a))).toEqual([]);
    it('a newer click', async () => {
        const app = makeWalk();
        click(app);
        await during(app, 'Vault', () => click(app, 'Start chest'));
        await run();
        nothing(app);
        expect(app.checked).toEqual(['Start chest']);
    });
    it.each([
        ['Stop', (a) => a.bot.stop()],
        ['a new world', (a) => a.bot.reset()],
        ['Loop mode', (a) => { a.loop = true; a.bot.onLoopModeChanged(true); }],
    ])('%s', async (_name, act) => {
        for (const send of [click, (a) => a.bot.walkToTile('Vault', 3, 4)]) {
            const app = makeWalk();
            send(app);
            await during(app, 'Vault', () => act(app));
            await run();
            nothing(app);
            expect([app.here, app.checked, app.tiles]).toEqual(['Vault', [], []]);
        }
    });
    it('a Restart by hand: on from the start, and nothing is asked twice', async () => {
        const app = makeWalk();
        click(app);
        await during(app, 'Vault', () => { app.move('Menu'); app.move('Start', 'GameStart'); });
        await run();
        expect([app.asked, app.checked]).toEqual([['Start: in', 'Hall: on', 'Start: in', 'Hall: on', 'Vault: Vault chest'], ['Vault chest']]);
    });
    it('two quick crossings: planned once, from the room the player is in then', async () => {
        const app = makeWalk({ start: 'Hall' });
        click(app);
        const plan = vi.spyOn(app.bot, '_planRoute');
        await during(app, 'Vault', () => { plan.mockClear(); app.move('Start', 'out'); app.move('Hall', 'in'); });
        await run(120);
        expect([app.asked, plan.mock.calls.map(([from]) => from)]).toEqual([['Hall: on', 'Hall: on'], ['Hall']]);
        await run();
        expect(app.checked).toEqual(['Vault chest']);
    });
});

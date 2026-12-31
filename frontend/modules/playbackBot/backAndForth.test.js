/**
 * ⛓ BACK AND FORTH (⚖ the maintainer 2026-12-29, 3a7db6e3): sent to one door, the player leaves by another. Twice, with nothing new
 * checked or opened in between, and the bot takes the door for one it can't get to: one Restart, round from the start, else the stop.
 * Once changes nothing. The real maze panel: `mazeRoom/mazeBotBackAndForth.test.js`.
 *
 *   Menu → Start → Hall → Vault → Start · Hall → Start: the wrong door
 *
 * Mutants, each red here: never counted; one instead of two; the count kept after a check, or after something was opened; dropped by
 * the wrong move itself, or by any Restart; a door to the same region counted, or a teleport; the count asked in Loop mode; the walk's
 * own state read instead of what was sent; `hasGoal` asked; not begun anew by Play, Stop, a click, a new world or another source, or
 * begun anew by a Step; the walker's clock left running.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEVER, has, makeApp, run } from './roomsApp.testkit.js';
import { TARGET_SOURCES } from './playbackBotUI.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const EXITS = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall']], Hall: [['back', 'Start'], ['on', 'Vault']], Vault: [['out', 'Start']] };
const NO_WAY = 'error: Hall: the bot cannot walk to exit "on" — no way there from here';
const ROUND = ['Start > Hall', 'Hall > Start'], RESTART = ['Hall > Menu', 'Menu > Start'], THERE = ['Start > Hall', 'Hall > Vault'];
const GOAL = 'Vault chest';
/** The room lets the player out by `door` instead of "on", as long as `wrong(n)` says so for the n-th try; `first` runs before that. */
const wrongDoor = (wrong, { door = 'back', to = 'Start', first = () => {} } = {}) => {
    let n = 0;
    return (app, t) => {
        if (t.name !== 'on' || !wrong(n += 1)) return false;
        first(app, t, n);
        app.move(to, door);
        return true;
    };
};
const ever = () => true, once = (n) => n === 1, twice = (n) => n <= 2;
const click = (app) => app.bot.sendByClick({ kind: 'location', name: GOAL, regionName: 'Vault' });
const tile = (app) => { app.bot._syncCurrentRegion(); return app.bot.walkToTile('Vault', 3, 4); };
const STARTS = [['Play', (a) => a.bot.play()], ['Instant', (a) => a.bot.instant()], ['a click', click], ['the Manual walk-to', tile]];
const there = (app) => app.checked.includes(GOAL) || app.tiles.length > 0;

describe('sent to a door, left by another', () => {
    it.each(STARTS)('%s: wrong once: on as ever, no Restart', async (_name, start) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(once) });
        void start(app);
        await run();
        expect([app.moves, there(app), app.restarts]).toEqual([[...ROUND, ...THERE], true, 0]);
    });
    it.each(STARTS)('%s: twice: one Restart, and from the start it gets there', async (_name, start) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(twice) });
        void start(app);
        await run();
        expect([app.moves, there(app)]).toEqual([[...ROUND, ...ROUND, 'Start > Hall', ...RESTART, ...THERE], true]);
        expect(app.bot.getLog()).toContainEqual(expect.stringMatching(/restarting \(no walk from Hall\) → /));
    });
    it.each(STARTS)('%s: for ever: one Restart, twice more, and the stop with its words; started again it tries anew', async (_name, start) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever) });
        void start(app);
        await run(60000);
        const way = [...ROUND, ...ROUND, 'Start > Hall', ...RESTART, ...ROUND, ...ROUND, 'Start > Hall'];
        expect([app.moves, app.bot.getStatus(), there(app)]).toEqual([way, NO_WAY, false]);
        void start(app);
        await run(60000);
        expect([app.moves.length > way.length + 4, app.restarts, app.bot.getStatus()]).toEqual([true, 2, NO_WAY]);
    });
    it.each([['no way back to the menu', { flag: false }, () => {}], ['no Restart wired', {}, (a) => { a.bot._restart = null; }]])('%s: the stop at once', async (_name, more, change) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever), ...more });
        change(app);
        void app.bot.play();
        await run(60000);
        expect([app.moves, app.bot.getStatus(), app.restarts]).toEqual([[...ROUND, ...ROUND, 'Start > Hall'], NO_WAY, 0]);
    });
    it('the stop leaves the walker without a clock', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever), flag: false });
        const orders = [];
        for (const k of ['play', 'stop', 'walkTo']) { const f = app.controller[k]; app.controller[k] = (...a) => { orders.push(k); return f(...a); }; }
        void app.bot.play();
        await run(60000);
        expect([app.bot.getStatus(), orders.at(-1)]).toEqual([NO_WAY, 'stop']);
    });
    it.each([['a click', click], ['the Manual walk-to', tile]])('%s: after the stop the player plays on, and the bot neither walks nor stops anything', async (_name, start) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever), flag: false });
        start(app);
        await run(60000);
        expect(app.bot.getStatus()).toBe(NO_WAY);
        const orders = [], before = app.moves.length;
        for (const k of ['play', 'instant', 'stop', 'walkTo']) app.controller[k] = () => { orders.push(k); return true; };
        for (const [to, by] of [['Start', 'back'], ['Hall', 'in'], ['Vault', 'on']]) { app.move(to, by); await run(1000); }
        expect([orders, app.moves.length]).toEqual([[], before + 3]);
    });
    it('the player steers by hand while the bot runs: the same', async () => {
        const app = makeApp({ exits: EXITS, flag: false, on: (_a, t) => t.name === 'on' }); // the walker stands still
        void app.bot.play();
        for (let i = 0; i < 2; i += 1) { await run(1000); expect(app.here).toBe('Hall'); app.move('Start', 'back'); }
        await run();
        expect([app.here, app.bot.getStatus()]).toEqual(['Hall', NO_WAY]);
    });
});

describe('a walker that ends at any door (Seedling\'s): no `hasGoal`, and its news comes in another order', () => {
    const early = { reason: 'the walk is over' };
    it.each([
        ['the move alone', {}],
        ['the end of the walk first, then the move', { first: (a, t) => a.bot.onWalkFailed({ target: t, ...early }) }],
        ['a snapshot and a second plan before the move', { first: (a) => { a.bot.onSnapshotUpdated(); a.bot.onConsumableCollected(); } }],
        ['the room loaded anew before the move', { first: (a) => a.bot.onRegionMove({ sourceRegion: 'Hall', targetRegion: 'Hall', exitName: null }) }],
    ])('%s', async (_name, more) => {
        const app = makeApp({ exits: EXITS, hears: false, on: wrongDoor(ever, more) });
        void app.bot.play();
        await run(60000);
        expect([app.moves.filter((m) => m === 'Hall > Start').length, app.restarts, app.bot.getStatus()]).toEqual([4, 1, NO_WAY]);
        const helped = makeApp({ exits: EXITS, hears: false, on: wrongDoor(twice, more) });
        void helped.bot.play();
        await run();
        expect([helped.restarts, helped.checked]).toEqual([1, [GOAL]]);
    });
});

it('Seedling\'s own move, as its binding and its glue publish it, is a door', async () => {
    const { SeedlingRegionBinding } = await import('../flashPanel/seedlingRegionBinding.js');
    const { SeedlingRegionGlue } = await import('../flashPanel/seedlingRegionGlue.js');
    const told = [];
    const glue = { getDispatcher: () => ({ publish: (event, d) => told.push([event, d]) }), stats: { regionMoves: 0, logicalMoves: 0 }, _log() {}, _warn() {} };
    const app = makeApp({ exits: EXITS, hears: false, on: (a, t) => {
        if (t.name !== 'on') return false;
        const [effect] = SeedlingRegionBinding.prototype._crossing.call({ region: 'Hall' }, { exit_id: 'back', targetRegion: 'Start' }, 5, 4);
        SeedlingRegionGlue.prototype._regionMove.call(glue, effect);
        const [event, d] = told.at(-1);
        expect([event, d]).toEqual(['user:regionMove', { sourceRegion: 'Hall', targetRegion: 'Start', exitName: 'back', source: 'seedlingRegionGlue' }]);
        a.moves.push('Hall > Start');
        a.here = 'Start';
        a.bot.onRegionMove(d);
        return true;
    } });
    void app.bot.play();
    await run(60000);
    expect([told.length, app.restarts, app.bot.getStatus()]).toEqual([4, 1, NO_WAY]);
});

describe('what counts', () => {
    it('something new checked in between: counted from the beginning', async () => {
        const places = { [GOAL]: 'Vault', 'chest 1': 'Hall', 'chest 2': 'Hall' };
        const app = makeApp({ exits: EXITS, places, on: wrongDoor((n) => n <= 3, { first: (a, _t, n) => {
            if (n < 3) { a.checked.push(`chest ${n}`); a.bot.onLocationCheck({ locationName: `chest ${n}` }); }
        } }) });
        void app.bot.play();
        await run();
        expect([app.checked.length, app.restarts, app.moves]).toEqual([3, 0, [...ROUND, ...ROUND, ...ROUND, ...THERE]]);
    });
    it('something new opened in between, which only the snapshot says: counted from the beginning', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor((n) => n <= 5, { first: (a, _t, n) => { a.pulled.push(`thing ${n}`); } }) });
        void app.bot.play();
        await run();
        expect([app.checked, app.restarts]).toEqual([[GOAL], 0]);
    });
    it('opened after the second wrong door, before the bot is back: the door is tried', async () => {
        const app = makeApp({ exits: EXITS, on: (a, t) => {
            if (t.name === 'in' && a.moves.length === 4) a.pulled.push('a thing');
            return t.name === 'on' && a.pulled.length === 0 && (a.move('Start', 'back'), true);
        } });
        void app.bot.play();
        await run();
        expect([app.checked, app.restarts]).toEqual([[GOAL], 0]);
    });
    it('two doors to the same region: the other one is no wrong door', async () => {
        const app = makeApp({ exits: { ...EXITS, Hall: [...EXITS.Hall, ['on too', 'Vault']] }, on: (a, t) => {
            if (t.name === 'on') { a.move('Vault', 'on too'); return true; }
            if (t.name !== GOAL || a.moves.length > 12) return false;
            a.move('Start', 'out'); // out of the goal's room again, and round
            return true;
        } });
        void app.bot.play();
        await run();
        expect([app.moves.filter((m) => m === 'Hall > Vault').length > 3, app.restarts, app.checked]).toEqual([true, 0, [GOAL]]);
    });
    it('the very door they were sent to is never wrong, wherever it lands', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor((n) => n <= 3, { door: 'on' }) });
        void app.bot.play();
        await run();
        expect([app.checked, app.restarts, app.moves]).toEqual([[GOAL], 0, [...ROUND, ...ROUND, ...ROUND, ...THERE]]);
    });
    it('a teleport or a Restart by hand is no door', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor((n) => n <= 4, { door: null }) });
        void app.bot.play();
        await run();
        expect([app.checked, app.restarts, app.moves.length]).toEqual([[GOAL], 0, 10]);
    });
    it('a Restart that the route itself needs does not end the count', async () => {
        const app = makeApp({ exits: { ...EXITS, Hall: [['on', 'Vault'], ['drop', 'Pit']], Pit: [] }, on: wrongDoor(ever, { door: 'drop', to: 'Pit' }) });
        void app.bot.play();
        await run(60000);
        expect([app.moves.filter((m) => m === 'Hall > Pit').length, app.restarts, app.bot.getStatus()]).toEqual([4, 5, NO_WAY]);
    });
    it('another goal at the same door is a count of its own', async () => {
        const places = { [GOAL]: 'Vault', 'second chest': 'Vault' };
        let sent = 0;
        const app = makeApp({ exits: EXITS, places, sphere: [GOAL, 'second chest'], on: (a, t) => {
            if (t.name === 'second chest' && a.here === 'Vault' && !sent) { sent = 1; a.move('Hall', 'x'); return true; }
            if (t.name !== 'on' || (sent ? sent++ > 1 : a.moves.length > 2)) return false;
            a.move('Start', 'back');
            return true;
        } });
        void app.bot.play();
        await run();
        expect([app.checked.length, app.restarts, app.moves.filter((m) => m === 'Hall > Start').length]).toEqual([2, 0, 2]);
    });
});

describe('a new beginning', () => {
    /** Two wrong doors, then `act` while the player is on the way back to the Hall. */
    const atTwo = async (start = (a) => a.bot.play(), more = {}) => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(twice), ...more });
        void start(app);
        await vi.waitFor(() => expect(app.moves.length).toBe(4), { interval: 1 });
        return app;
    };
    it.each([
        ['Stop and Play', async (a) => { a.bot.stop(); void a.bot.play(); }],
        ['Play', async (a) => { void a.bot.play(); }],
        ['Stop and a click', async (a) => { a.bot.stop(); click(a); }],
        ['Stop and Steps', async (a) => { a.bot.stop(); for (let i = 0; i < 6; i += 1) { void a.bot.step(); await run(100); } }],
        ['a new world', async (a) => { a.bot.reset(); void a.bot.play(); }],
    ])('%s', async (_name, act) => {
        const app = await atTwo();
        await act(app);
        await run();
        expect([app.checked, app.restarts]).toEqual([[GOAL], 0]);
    });
    it('Stop and Play in the room, the same target still standing: the next wrong door is the first', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever) });
        void app.bot.play();
        const asked = vi.spyOn(app.controller, 'walkTo');
        await vi.waitFor(() => expect([app.moves.length, asked.mock.calls.at(-1)?.[0].name]).toEqual([3, 'on']), { interval: 1 });
        const n = asked.mock.calls.length;
        app.bot.stop();
        void app.bot.play();
        await run(5);
        expect([app.moves.length, asked.mock.calls.length]).toEqual([3, n]); // it stands: not sent again
        await run(60000);
        expect(app.moves.slice(0, 8)).toEqual([...ROUND, 'Start > Hall', 'Hall > Start', ...ROUND, 'Start > Hall', RESTART[0]]);
    });
    it('a newer click', async () => {
        const app = await atTwo(click);
        click(app);
        await run();
        expect([app.checked, app.restarts]).toEqual([[GOAL], 0]);
    });
    it('another target source, between two Steps', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(twice), found: new Set(['Menu', 'Start', 'Hall', 'Vault']) });
        app.bot.setTargetSource(TARGET_SOURCES.sphere);
        const step = async () => { void app.bot.step(); await run(100); };
        for (let i = 0; i < 4; i += 1) await step();
        expect(app.moves).toEqual([...ROUND, ...ROUND]);
        app.bot.setTargetSource(TARGET_SOURCES.discovery);
        app.bot.setTargetSource(TARGET_SOURCES.sphere);
        for (let i = 0; i < 4; i += 1) await step();
        expect([app.checked, app.restarts]).toEqual([[GOAL], 0]);
    });
    it('not each Step: Step after Step the same as a run', async () => {
        const app = makeApp({ exits: EXITS, on: wrongDoor(ever) });
        for (let i = 0; i < 30; i += 1) { void app.bot.step(); await run(100); }
        expect([app.moves.filter((m) => m === 'Hall > Start').length, app.restarts, app.bot.getStatus()]).toEqual([4, 1, NO_WAY]);
    });
});

describe('Loop mode', () => {
    it('goes on as before', async () => {
        const app = makeApp({ exits: EXITS, loop: true, on: wrongDoor((n) => n <= 5) });
        app.bot._syncCurrentRegion();
        app.bot.walkToLocation(GOAL);
        await run();
        expect([app.checked, app.restarts, app.moves.filter((m) => m === 'Hall > Start').length]).toEqual([[GOAL], 0, 5]);
    });
    it.each([['on', false, 5, 0], ['off', true, 4, 1]])('switched %s after two wrong doors: those in Loop mode do not count, and in Loop mode none is refused', async (_name, loop, wrong, restarts) => {
        const app = makeApp({ exits: EXITS, loop, on: wrongDoor((n) => n <= wrong) });
        app.bot._syncCurrentRegion();
        app.bot.walkToLocation(GOAL);
        await vi.waitFor(() => expect(app.moves.length).toBe(4), { interval: 1 });
        app.loop = !loop;
        await run();
        expect([app.checked, app.restarts, app.moves.filter((m) => m === 'Hall > Start').length]).toEqual([[GOAL], restarts, wrong]);
    });
});

describe('the target source Discovery', () => {
    // the Vault is not found yet: the exit "on" is the goal, then its chest
    const found = () => new Set(['Menu', 'Start', 'Hall']);
    const start = async (wrong, more = {}) => {
        const app = makeApp({ exits: EXITS, found: found(), on: wrongDoor(wrong), ...more });
        void app.bot.play();
        await run(60000);
        return app;
    };
    it('wrong once: no Restart, and everything found', async () => {
        const app = await start(once);
        expect([app.restarts, app.checked.toSorted(), app.bot.getStatus()]).toEqual([0, ['Hall chest', GOAL], expect.stringMatching(/^finished/)]);
    });
    it('twice: one Restart, and everything found', async () => {
        const app = await start(twice);
        expect([app.restarts, app.checked.toSorted(), app.bot.getStatus()]).toEqual([1, ['Hall chest', GOAL], expect.stringMatching(/^finished/)]);
    });
    it('for ever: it ends', async () => {
        const app = await start(ever);
        const n = app.moves.length;
        await run(60000);
        // Discovery puts the exit aside instead of the stop (`carryOn.test.js`)
        expect([app.restarts, app.bot.getStatus(), app.moves.length, app.here]).toEqual([1, expect.stringMatching(/^finished — .*; put aside: 1 exit$/), n, 'Hall']);
    });
    it('whatever doors the rooms take, it ends, and a room that always takes the right one needs no Restart', async () => {
        const wide = { Menu: [['GameStart', 'A']], A: [['ab', 'B'], ['ac', 'C']], B: [['ba', 'A'], ['bd', 'D']], C: [['ca', 'A'], ['cd', 'D'], ['ce', 'E']], D: [['db', 'B'], ['de', 'E']], E: [['ea', 'A']] };
        const places = { 'B chest': 'B', 'D chest': 'D', 'E chest': 'E' };
        for (let seed = 0; seed <= 40; seed += 1) {
            let s = seed * 7919;
            const dice = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return (s >> 8) % k; };
            const app = makeApp({ start: 'A', exits: wide, places, found: new Set(['Menu', 'A']), on: (a, t) => {
                if (seed === 0 || t.kind !== 'exit' || dice(3) === 0) return false;
                const [door, to] = wide[a.here][dice(wide[a.here].length)];
                a.move(to, door);
                return true;
            } });
            void app.bot.play();
            await run(120000);
            const n = app.moves.length;
            await run(60000);
            expect([seed, app.moves.length]).toEqual([seed, n]);
            if (seed === 0) expect([app.restarts, app.checked.length]).toEqual([0, 3]);
        }
    });
});

describe('together with the Bot\'s other ways out', () => {
    // a lever in the Cell opens the Vault; the way to it goes by the Hall
    const LOCKED = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall'], ['gate', 'Vault', has(LEVER)]], Hall: [['back', 'Start'], ['on', 'Cell']], Cell: [], Vault: [] };
    it('on the way to open something: the guard against circles ends it as before, not later', async () => {
        const app = makeApp({ exits: LOCKED, on: wrongDoor(ever) });
        void app.bot.play();
        await run(60000);
        expect([app.moves, app.bot.getStatus()]).toEqual([ROUND, 'error: no path from Start to Vault, nor from the restart target Menu']);
    });
    it('a Restart that waits for the leg: one, taken when the leg is over; Stop drops it', async () => {
        for (const stop of [false, true]) {
            const app = makeApp({ exits: EXITS, on: wrongDoor(twice) });
            let over = null;
            app.controller.settleBeforeRestart = () => new Promise((r) => { over = r; });
            void app.bot.play();
            await run();
            expect([app.moves, app.restarts, app.bot.getRestartDeferred()?.from]).toEqual([[...ROUND, ...ROUND, 'Start > Hall'], 0, 'Hall']);
            if (stop) app.bot.stop();
            over({ ended: true });
            await run();
            expect([app.restarts, app.checked]).toEqual(stop ? [0, []] : [1, [GOAL]]);
        }
    });
    it('whatever the rooms do — a wrong door, no way, a walk that fails late, a landing in a solid —, it ends', async () => {
        const doors = { ...EXITS, Hall: [...EXITS.Hall, ['on too', 'Vault'], ['drop', 'Pit']], Pit: [['up', 'Hall']] };
        const got = new Set();
        for (let seed = 1; seed <= 60; seed += 1) {
            let s = seed * 7919;
            const dice = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return (s >> 8) % k; };
            const app = makeApp({ exits: doors, hears: seed % 2 === 0, on: (a, t) => {
                if (t.kind !== 'exit') return false;
                const n = dice(8);
                if (n < 3) { const [door, to] = doors[a.here][dice(doors[a.here].length)]; a.move(to, door); }
                else if (n === 3) a.bot.onWalkFailed({ target: t, reason: 'no way', noPath: true });
                else if (n === 4) a.bot.onWalkFailed({ target: t, reason: 'arrival-inside-solid', escape: { restart: true, solids: ['rock'], at: null, arrivals: [] } });
                return n < 5;
            } });
            app.refuse = (_a, t) => t.kind === 'exit' && dice(6) === 0;
            void app.bot.play();
            await run(120000);
            const n = app.moves.length;
            await run(60000);
            expect([seed, app.moves.length]).toEqual([seed, n]);
            got.add(app.checked.length > 0);
        }
        expect([...got].sort()).toEqual([false, true]);
    });
});

/**
 * ⛓ DISCOVERY, FROM THE START (⚖ the maintainer 2026-12-29, 3a7db6e3): nothing is left from where the bot stands, so it looks at what it
 * has found from where a Restart puts the player. Something there: Restart and on from there; else today's end.
 *
 *   Menu → Start → Hall → Pit (no way out) · Start → Nook (no way out)
 *
 * Mutants, each red here: never asked; asked without the flag, or in Loop mode; no look (a needless last Restart); the start hop not
 * counted as taken, or every exit of the Menu counted so; no guard against circles, the guard kept over a Play, its record made when
 * the Restart is planned, or the start hop in it; the wait of an older Restart not dropped; the stop noted as a goal; hops shown
 * before the Restart; the wrong doors forgotten by this Restart; an exit of a region the player only passes not counted, or not looked at
 * when the goal is chosen, or only for the last exit of the plan; the
 * exit not counted as taken when the player left by another door to the same place, or named with the region the player is in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEVER, has, makeApp, run } from './roomsApp.testkit.js';
import { TARGET_SOURCES } from './playbackBotUI.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const EXITS = { Menu: [['GameStart', 'Start']], Start: [['in', 'Hall'], ['side', 'Nook']], Hall: [['drop', 'Pit']], Pit: [], Nook: [] };
const PLACES = { 'Pit chest': 'Pit', 'Nook chest': 'Nook' };
const DOWN = ['Start > Hall', 'Hall > Pit'], RESTART = ['Pit > Menu', 'Menu > Start'];
const END = /^finished — nothing reachable left in the discovered area: \d+ locations? checked, \d+ regions found$/;
const app = ({ found = ['Menu', 'Start'], ...more } = {}) => makeApp({ exits: EXITS, places: PLACES, found: new Set(found), ...more });
/** The Menu's rooms are played by the bot itself: it has no walker. */
const onFoot = (a) => { a.bot._publish = (_e, d) => a.move(d.targetRegion, d.exitName); return a; };
const kinds = (a) => a.bot.getDiscoveryGoals().map((g) => g.location ?? g.exit ?? g.kind);
const tell = (a) => [a.moves, a.checked, a.restarts];

describe('nothing is left from here, but from the start there is', () => {
    it.each([['Play', (a) => a.bot.play()], ['Instant', (a) => a.bot.instant()]])('%s: Restart, on from there, and the end without another', async (_n, start) => {
        const a = app();
        void start(a);
        await run();
        expect(tell(a)).toEqual([[...DOWN, ...RESTART, 'Start > Nook'], ['Pit chest', 'Nook chest'], 1]);
        expect([a.bot.getStatus(), a.bot.isActive(), a.here]).toEqual([expect.stringMatching(END), false, 'Nook']);
        expect(kinds(a)).toEqual(['in', 'drop', 'Pit chest', 'side', 'Nook chest', 'stop']);
        expect(a.bot.getLog()).toContain('restarting (no walk from Pit) → "side"');
    });
    it.each([
        ['the world has no way back to the menu', { flag: false }, () => {}],
        ['no Restart is wired', {}, (a) => { a.bot._restart = null; }],
        ['Loop mode goes on during the run', { on: (a) => { a.loop = a.here === 'Pit'; return false; } }, () => {}],
    ])('%s: the end, as ever', async (_n, more, change) => {
        const a = app(more);
        change(a);
        void a.bot.play();
        await run();
        expect([...tell(a), a.bot.getStatus(), kinds(a).at(-1)]).toEqual([DOWN, ['Pit chest'], 0, expect.stringMatching(END), 'stop']);
    });
    it('⏯ Step: the Restart is one step, the next one goes on', async () => {
        const a = app();
        for (let i = 0; i < 3; i += 1) { void a.bot.step(); await run(500); }
        expect(tell(a)).toEqual([DOWN, ['Pit chest'], 0]);
        void a.bot.step(); await run(500);
        expect([a.here, a.restarts, a.moves.length]).toEqual(['Start', 1, 4]);
        void a.bot.step(); await run(500);
        expect(a.here).toBe('Nook');
    });
    it('the plan shown before the Restart has the goal and no hop, and the Target line is the goal', async () => {
        const a = app(), plans = [];
        a.bot._publishPlan = (p) => plans.push(p);
        a.bot._restart = () => { a.shown = [a.bot.getPlan(), a.bot.getDiscoveryPlan().exitName]; return null; };
        void a.bot.play();
        await run();
        expect(a.shown).toEqual([expect.objectContaining({ currentRegion: 'Pit', path: [], goal: { kind: 'exit', region: 'Start', exit: 'side', to: null } }), 'side']);
        expect(plans.some((p) => p.currentRegion === 'Pit' && p.path.some((h) => h.sourceRegion === 'Menu'))).toBe(false);
    });
    it('a Restart that does not answer says so, and the run is over', async () => {
        const a = app();
        a.bot._restart = () => null;
        void a.bot.play();
        await run();
        expect([a.bot.getStatus(), a.bot.isActive(), a.here]).toEqual([expect.stringMatching(/^error: Pit: .*Restart did not answer$/), false, 'Pit']);
    });
    it('the look sees only what is found: the Menu hidden, or an exit nobody has seen, is nothing to go for', async () => {
        const a = app({ found: ['Start'] });
        void a.bot.play();
        await run();
        expect(tell(a)).toEqual([DOWN, ['Pit chest'], 0]);
        const b = app();
        const { state } = b.bot._discovery;
        b.bot._discovery.state = () => ({ ...state(), isExitDiscovered: (r, e) => e !== 'side' && state().isExitDiscovered(r) });
        void b.bot.play();
        await run();
        expect([...tell(b), b.bot.getStatus()]).toEqual([DOWN, ['Pit chest'], 0, expect.stringMatching(END)]);
    });
});

describe('the start hop', () => {
    const all = Object.keys(EXITS);
    it('Discovery chosen after the load, everything done: no Restart for the hop the bot did not hear', async () => {
        const a = app({ exits: { ...EXITS, Start: [['in', 'Hall']], Nook: [] }, places: { 'Pit chest': 'Pit' } });
        void a.bot.play();
        await run();
        expect(a.bot.getTakenExits().some(([r]) => r === 'Menu')).toBe(false);
        expect([...tell(a), a.here]).toEqual([DOWN, ['Pit chest'], 0, 'Pit']);
    });
    it('another exit of the Menu is one to try, and is tried once', async () => {
        const exits = { ...EXITS, Start: [['in', 'Hall']], Menu: [['GameStart', 'Start'], ['cellar', 'Nook']] };
        const a = onFoot(app({ exits }));
        a.bot._restart = () => { a.restarts += 1; a.move('Menu'); return { mode: 'world', target: 'Menu' }; };
        void a.bot.play();
        await run(20000);
        expect(tell(a)).toEqual([[...DOWN, 'Pit > Menu', 'Menu > Nook'], ['Pit chest', 'Nook chest'], 1]);
    });
    it('nobody takes the hop ("Skip the menu" off, or gone): on from the Menu', async () => {
        const a = onFoot(app());
        a.bot._restart = () => { a.restarts += 1; a.move('Menu'); return { mode: 'world', target: 'Menu' }; };
        void a.bot.play();
        await run(20000);
        expect(tell(a)).toEqual([[...DOWN, 'Pit > Menu', 'Menu > Start', 'Start > Nook'], ['Pit chest', 'Nook chest'], 1]);
        expect(a.bot.getStatus()).toMatch(END);
    });
    it('rooms walked before Discovery was chosen are tried again from the start, and it ends', async () => {
        const a = app({ start: 'Pit', found: all });
        a.checked.push('Pit chest', 'Nook chest');
        void a.bot.play();
        await run(60000);
        expect([a.restarts > 0, a.restarts <= 3, a.bot.getStatus()]).toEqual([true, true, expect.stringMatching(END)]);
        expect(new Set(a.bot.getTakenExits().map(([r, e]) => `${r} ${e}`))).toEqual(new Set(['Menu GameStart', 'Start in', 'Start side', 'Hall drop']));
    });
});

describe('never in circles', () => {
    /** The walker goes to the Pit whenever it is sent to the Nook. */
    const astray = (a, t) => { if (t.name !== 'side') return false; a.move('Pit', 'chute'); return true; };
    it('the Restart led to nothing new: the end; Play tries once more', async () => {
        const a = app({ on: astray });
        void a.bot.play();
        await run(60000);
        // the first time the wrong door itself is new (an exit taken), the second time nothing is
        const way = [...DOWN, ...RESTART, 'Start > Pit', ...RESTART, 'Start > Pit'];
        expect([...tell(a), a.bot.getStatus()]).toEqual([way, ['Pit chest'], 2, expect.stringMatching(END)]);
        void a.bot.play();
        await run(60000);
        expect([a.restarts, a.moves.length, a.bot.getStatus()]).toEqual([3, way.length + 3, expect.stringMatching(END)]);
    });
    /** The same by a door the bot has taken already: nothing at all is new after the Restart; `far` are checked by somebody else, one each time. */
    const astrayAsBefore = (far = []) => (a, t) => {
        if (t.name !== 'side') return false;
        if (far.length) { const name = far.shift(); a.checked.push(name); a.bot.onLocationCheck({ locationName: name }); }
        a.move('Pit', 'in');
        return true;
    };
    it('the start hop that the Restart itself takes is nothing new', async () => {
        const a = app({ on: astrayAsBefore() });
        void a.bot.play();
        await run(60000);
        expect([a.restarts, a.bot.getStatus()]).toEqual([1, expect.stringMatching(END)]);
    });
    it('a check that brought no item is something new', async () => {
        const a = app({ on: astrayAsBefore(['far one', 'far two']) });
        void a.bot.play();
        await run(60000);
        expect([a.restarts, a.bot.getStatus()]).toEqual([3, expect.stringMatching(END)]);
    });
    it('Step after Step ends too', async () => {
        const a = app({ on: astray });
        for (let i = 0; i < 20; i += 1) { void a.bot.step(); await run(500); }
        expect([a.restarts, a.bot.getStatus()]).toEqual([2, expect.stringMatching(END)]);
    });
    it('an item that came in the meantime is something new', async () => {
        const a = app({ on: astray, exits: { ...EXITS, Start: [['gate', 'Vault', has(LEVER)], ...EXITS.Start], Vault: [] } });
        void a.bot.play();
        await run(60000);
        expect(a.restarts).toBe(2);
        a.pulled.push(LEVER);
        const { restarts } = a;
        a.bot._isActive = true;     // the run as it was, not a new Play
        void a.bot._publishNextDiscoveryGoal();
        await run(60000);
        expect(a.restarts).toBeGreaterThan(restarts);
        expect(a.moves).toContain('Start > Vault');
    });
    it('its limit and the wrong door\'s are two: this Restart forgets no wrong door', async () => {
        const a = app({ on: astray });
        const seen = [];
        const take = a.bot._restart;
        a.bot._restart = () => { const before = a.bot._wrongDoors.size; const v = take(); seen.push([before, a.bot._wrongDoors.size]); return v; };
        void a.bot.play();
        await run(60000);
        expect(seen).toEqual([[0, 0], [1, 1]]);
    });
});

describe('a Restart that waits for the leg', () => {
    /** The walker's leg plays on after the last chest of the Pit: `end()` ends it. */
    const waiting = (more) => {
        const a = app(more);
        a.controller.settleBeforeRestart = () => new Promise((r) => { a.end = () => r({ ended: true }); });
        return a;
    };
    it('news during the wait: the bot looks again, and restarts once', async () => {
        const a = waiting();
        void a.bot.play();
        await run();
        expect([a.restarts, a.bot.getRestartDeferred()?.from]).toEqual([0, 'Pit']);
        const { end } = a;
        a.bot.onConsumableCollected();
        void a.bot._publishNextWalkTo();
        await run();
        expect([a.restarts, a.bot.isActive()]).toEqual([0, true]);
        end(); await run();
        expect(a.restarts).toBe(0);     // the older wait resolves into nothing
        a.end(); await run();
        expect([a.restarts, a.checked]).toEqual([1, ['Pit chest', 'Nook chest']]);
    });
    it('something to do here turns up during the wait: that first, no Restart under way', async () => {
        const a = waiting({ exits: { ...EXITS, Pit: [['up', 'Loft', has(LEVER)]], Loft: [] } });
        void a.bot.play();
        await run();
        const { end } = a;
        a.pulled.push(LEVER);
        void a.bot._publishNextWalkTo();
        await vi.advanceTimersByTimeAsync(1);
        end();
        await run();
        expect([a.moves.slice(0, 3), a.restarts]).toEqual([[...DOWN, 'Pit > Loft'], 0]);
    });
    it.each([['Stop', (a) => a.bot.stop()], ['a new world', (a) => a.bot.reset()], ['another source', (a) => a.bot.setTargetSource(TARGET_SOURCES.sphere)]])('%s during the wait: no Restart', async (_n, act) => {
        const a = waiting();
        void a.bot.play();
        await run();
        act(a);
        a.end();
        await run();
        expect([a.restarts, a.here, a.bot.isActive()]).toEqual([0, 'Pit', false]);
    });
    it('what counts as new is counted from the Restart itself, not from the wait', async () => {
        const a = waiting({ on: (b, t) => { if (t.name !== 'side') return false; b.move('Pit', 'chute'); return true; } });
        void a.bot.play();
        await run();
        a.pulled.push(LEVER);           // held before the Restart is made: nothing new after it
        a.end(); await run();
        expect([a.restarts, a.here]).toEqual([1, 'Pit']);
        a.end(); await run();           // "chute" was new
        expect(a.restarts).toBe(2);
        expect(a.bot._startedOverWith.split(' ')[2]).toBe('1');
        await run(60000);
        expect([a.restarts, a.bot.getStatus()]).toEqual([2, expect.stringMatching(END)]);
    });
});

/** Stairs is nothing but its stair to the Cellar: who comes in is there at once, before the bot can send them on. */
describe('an exit of a region the player only passes', () => {
    const STAIRS = { Menu: [['GameStart', 'Start']], Start: [['down', 'Stairs']], Stairs: [['ledge', 'Loft'], ['stair', 'Cellar']], Cellar: [['up', 'Start']], Loft: [] };
    const cellar = ({ exits = STAIRS, passing = () => true, ...more } = {}) => makeApp({ exits, places: { 'Loft chest': 'Loft' }, found: new Set(['Menu', 'Start']), ...more,
        on: (a, t) => { if (t.name !== 'down' || !passing(a)) return false; a.move('Stairs', 'down'); a.move('Cellar', 'stair'); return true; } });
    const ASIDE = /^finished — .*; put aside: 1 exit$/; // `carryOn.test.js`
    const ROUND = ['Start > Stairs', 'Stairs > Cellar', 'Cellar > Start'];
    it.each([['Loft not found', []], ['Loft found', ['Loft']]])('%s: tried twice, put aside without a Restart, and it ends', async (_n, more) => {
        const a = cellar({ found: new Set(['Menu', 'Start', ...more]) });
        void a.bot.play();
        await run(120000);
        expect(a.restarts).toBe(0);
        expect(a.moves.filter((m) => m === ROUND[0]).length).toBeLessThanOrEqual(3); // the first visit, and twice
        expect(a.bot.getStatus()).toMatch(ASIDE);
        expect(a.bot.getLog()).toContain('put aside: Stairs: the bot cannot walk to exit "ledge" — it only passes through this room');
    });
    it('without a Restart: tried twice, and it ends', async () => {
        const a = cellar({ flag: false });
        void a.bot.play();
        await run(120000);
        expect([a.restarts, a.bot.getStatus()]).toEqual([0, expect.stringMatching(ASIDE)]);
    });
    it('on the way to a location too', async () => {
        const a = cellar({ found: new Set(['Menu', 'Start', 'Stairs', 'Loft']) });
        void a.bot.play();
        await run(120000);
        expect([a.restarts, a.checked, a.bot.getStatus()]).toEqual([0, [], expect.stringMatching(ASIDE)]);
    });
    it('left by another door to the same place: the exit counts as taken, as it does for one the player was sent to', async () => {
        const a = cellar({ exits: { ...STAIRS, Stairs: [['ledge', 'Cellar'], ['stair', 'Cellar']] } });
        void a.bot.play();
        await run(120000);
        // the first pass finds Stairs, the second one goes for the ledge
        expect([a.moves, a.restarts, a.bot.getStatus()]).toEqual([[...ROUND, ...ROUND.slice(0, 2)], 0, expect.stringMatching(END)]);
    });
    it('passed once and stood in the next time: the exit is taken, no Restart', async () => {
        let times = 0;
        const a = cellar({ passing: () => { times += 1; return times <= 2; } });
        void a.bot.play();
        await run(120000);
        expect([a.checked, a.restarts]).toEqual([['Loft chest'], 0]);
    });
});

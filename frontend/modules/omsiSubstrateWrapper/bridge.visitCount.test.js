/**
 * What a visit did is counted before the move that ends it, and paid when it always was (⚖ the maintainer 2026-12-26,
 * eb0b63e9: counting, no new price). Drives the real bridge without a page: the host is a list of messages, and the game a
 * small stand-in that steps as the engine's `singleTick` does (the tick is booked first; a plan that ran out starts over).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

const [PAY, COUNT, ITEMS, MOVE] = ['substrate:resourceDelta', 'substrate:visitMana', 'substrate:itemsChanged', 'user:regionMove'];
const BUDGET = 250;
const CLOCK_MS = 100; // five ticks at normal speed
const g = globalThis;
/** What a step of the plan costs and does; an exit is added by the bridge. */
const known = {
    rest: { cost: 7 },
    earn: { cost: 3, finish: () => g.addResource('gold', 5) },
    glasses: { cost: 50, canStart: () => g.resources.gold >= 10 },
};
let onRestart;
let played;
let rooms = 0;

function restart() {
    Object.assign(g, { timer: 0, timeNeeded: BUDGET, shouldRestart: false });
    g.resetResources();
    g.actions.current = g.actions.next.map((e) => ({ ...known[e.name], name: e.name, loopsLeft: e.loops, ticks: 0 }));
    g.actions.currentPos = 0;
    onRestart?.();
}
function tick() {
    g.timer += 1;
    played += 0.02;
    const a = g.actions;
    while (a.current[a.currentPos]?.canStart?.() === false) a.currentPos += 1;
    const now = a.current[a.currentPos];
    if (!now) g.shouldRestart = true;
    else if ((now.ticks += 1) >= now.cost) {
        now.ticks = 0;
        now.loopsLeft -= 1;
        now.finish?.();
        if (now.loopsLeft === 0) a.currentPos += 1;
    }
    if (g.shouldRestart || g.timer >= g.timeNeeded) restart();
}

const say = (name, data) => host.handlers.get(name)(data);
const names = () => host.sent.map((m) => m.name).filter((n) => [PAY, COUNT, ITEMS, MOVE].includes(n));
const of = (name) => host.sent.filter((m) => m.name === name).map((m) => m.data);
const manaAndMove = () => names().filter((n) => n !== ITEMS);
const paid = () => of(PAY).reduce((sum, d) => sum + d.amount, 0);
const clock = (times = 1) => vi.advanceTimersByTimeAsync(CLOCK_MS * times);
const stubbed = ['document', 'resources', 'actions', 'timer', 'timeNeeded', 'timeNeededInitial', 'shouldRestart',
    'addResource', 'resetResource', 'resetResources', 'addMana', 'IdleLoopsManaged', 'totalActionList', 'towns', 'Worker', 'window'];
const before = new Map(stubbed.map((n) => [n, Object.getOwnPropertyDescriptor(g, n)]));

beforeAll(async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {}); // no worker for the clock
    Object.assign(g, {
        window: {},
        Worker: undefined, // the clock falls back to a timer
        document: { documentElement: { classList: { contains: () => true } } },
        resources: { gold: 0 }, timer: 0, timeNeeded: BUDGET, timeNeededInitial: BUDGET, shouldRestart: false,
        totalActionList: Object.keys(known).map((name) => ({ name })),
        towns: [],
        addResource: (name, n) => { g.resources[name] += n; },
        resetResource: (name) => { g.resources[name] = 0; },
        resetResources: () => { g.resources = { gold: 0 }; },
        addMana: (n) => { g.timeNeeded += n; },
        actions: { next: [], current: [], currentPos: 0, clearActions() { this.next = []; }, addActionRecord(e) { this.next.push({ ...e }); } },
        IdleLoopsManaged: {
            active: true,
            getFullState: () => ({ timer: g.timer, timeNeeded: g.timeNeeded, totalTicks: played, townsUnlocked: [] }),
            step: (n) => { for (let i = 0; i < n; i++) tick(); },
            addMana: (n) => g.addMana(n),
            restartLoop: restart,
            onRestart: (fn) => { onRestart = fn; },
            loadRegionState() {},
            dumpRegionState: () => ({}),
            setActiveRegion() {},
            injectSyntheticAction({ name }, finish) { known[name] = { cost: 1, finish }; return { ok: true }; },
        },
    });
    played = 0;
    await import('./bridge.js');
    await vi.advanceTimersByTimeAsync(0);
});
afterAll(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const [n, d] of before) { if (d) Object.defineProperty(g, n, d); else delete g[n]; }
});

/** Stand in the room with `pool` mana; the first look is done. */
async function enter(pool = 1000) {
    say('gameState:regionChanged', { newRegion: 'Menu' });
    say('omsiSubstrateWrapper:initialState', { currentMana: pool, maxMana: pool, loopResetCount: 0 });
    load(`room ${rooms += 1}`); // a new one each time: the bridge keeps a plan per room
    await clock();
    host.sent.length = 0;
}
const load = (region) => say('omsi:loadRegion', {
    region_id: region,
    world: { omsiTown: 0, manaEnabled: true, omsiRegion: { regionId: region, townIndex: 0 }, exits: [{ exitName: 'east', direction: 'east', targetRegion: 'next' }] },
});
const play = (steps, instant) => say('omsi:playbackControl', {
    method: 'replayActions', args: [steps.map((name) => ({ name, loops: 1, loopsType: 'actions', disabled: false })), { departureExitId: 'east', instant }],
});

beforeEach(() => enter());

describe('the visit is counted before its move, and the pool pays as before', () => {
    it('normal speed: the last amount is counted first, then the move, then the pool pays it, not to be counted again', async () => {
        play(['rest'], false);
        await clock(2); // eight ticks to the exit: five, then three and two more
        expect(manaAndMove().slice(0, 4)).toEqual([PAY, COUNT, MOVE, PAY]);
        expect(of(PAY)[0]).toMatchObject({ amount: -5, lowest: -5 });
        expect(of(COUNT)).toEqual([{ substrateId: 'omsi', net: -3, lowest: -3 }]);
        expect(of(PAY)[1]).toMatchObject({ uncounted: true });
    });

    it('Instant, only the exit left: counted once, however often the batch takes it, and nothing is paid that was not before', async () => {
        play(['glasses'], true);
        await clock();
        expect(of(MOVE).length).toBeGreaterThan(5);
        // Each pass starts the game over, which forgets what was not told; only what follows the last one is left.
        expect(names().slice(0, names().lastIndexOf(MOVE))).not.toContain(PAY);
        expect(paid()).toBeGreaterThanOrEqual(-1);
        expect(of(COUNT)).toEqual([{ substrateId: 'omsi', net: -1, lowest: -1 }]);
        expect(names().indexOf(COUNT)).toBeLessThan(names().indexOf(MOVE));
        expect(of(PAY).every((d) => d.uncounted === true && !('lowest' in d))).toBe(true);
    });

    it('Instant: items are told once too', async () => {
        play(['earn'], true);
        await clock();
        expect(of(MOVE).length).toBeGreaterThan(5);
        const gold = of(ITEMS).map((d) => d.changes.gold?.net).filter(Boolean);
        expect(gold).toEqual([5]);
        expect(names().lastIndexOf(ITEMS)).toBeLessThan(names().indexOf(MOVE));
    });

    it.each([
        ['a room is loaded', () => load('next')],
        ['a new loop begins', () => say('gameState:loopReset', { resetCount: 1, mana: { current: 1000, max: 1000 } })],
    ])('counts again once %s, without what was left over', async (_what, begin) => {
        play(['earn'], true);
        await clock();
        g.addResource('gold', 2); // still of the visit before
        begin();
        g.actions.next = []; // nothing plays on
        host.sent.length = 0;
        g.addResource('gold', 3);
        g.addMana(-4);
        await clock();
        expect(of(ITEMS).map((d) => d.changes)).toEqual([{ gold: { net: 3, lowest: 0 } }]);
        expect(of(PAY)[0]).toMatchObject({ lowest: -4 });
        expect(of(PAY)[0]).not.toHaveProperty('uncounted');
    });

    it('counts on when the host refused the move: the queue was paused, and goes on in the same room', async () => {
        const gate = (livePlayRegion) => say('omsi:playbackControl', { method: 'setStepGate', args: [{ enforced: true, livePlayRegion, botSolverRegion: null }] });
        const room = `room ${rooms}`;
        gate(room);
        play(['earn'], true);
        await clock();
        expect(of(MOVE).length).toBeGreaterThan(0);
        gate(null);
        g.actions.next = []; // nothing plays on
        gate(room);
        host.sent.length = 0;
        g.addResource('gold', 3);
        g.addMana(-4);
        await clock();
        say('omsi:playbackControl', { method: 'setStepGate', args: [{ enforced: false }] });
        expect(of(ITEMS).map((d) => d.changes)).toEqual([{ gold: { net: 3, lowest: 0 } }]);
        expect(of(PAY)).toEqual([expect.objectContaining({ amount: -4, lowest: -4 })]);
        expect(of(PAY)[0]).not.toHaveProperty('uncounted');
    });

    it('a pool just used up: the player leaves before it is paid', async () => {
        await enter(8);
        play(['rest'], false);
        await clock(2);
        expect(manaAndMove().slice(0, 3)).toEqual([PAY, COUNT, MOVE]);
    });
});

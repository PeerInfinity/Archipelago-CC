/**
 * What a visit did is counted before the move that ends it, and paid when it always was (⚖ the maintainer 2026-12-26,
 * eb0b63e9: counting, no new price). Drives the real bridge without a page: the host is a list of messages, and the game a
 * small stand-in that steps as the engine's `singleTick` does (the tick is booked first; a plan that ran out starts over).
 * An exit ends the visit and not the loop (⚖ the maintainer 2026-12-27, 49659990, "Repair it").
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
const NEW_LOOP = 'substrate:resourceReset';
const BUDGET = 250;
const CLOCK_MS = 100; // five ticks at normal speed
const g = globalThis;
/** What a step of the plan costs and does; an exit is added by the bridge. */
const known = {
    rest: { cost: 7 },
    earn: { cost: 3, finish: () => g.addResource('gold', 5) },
    bow: { cost: 2, finish: () => g.addResource('gold', 1) },
    ...Object.fromEntries([5, 6, 7, 8, 9].map((cost) => [`rest ${cost}`, { cost }])),
    glasses: { cost: 50, canStart: () => g.resources.gold >= 10 },
};
let onRestart;
let played;       // booked at a loop's end, as the engine does
let loopsEnded;
let exitOpen = true;
let holdsAtTheEnd = false; // the game's own "pause before restart"
let rooms = 0;
const doors = new Set();

function restart() {
    Object.assign(g, { timer: 0, timeNeeded: BUDGET, shouldRestart: false, effectiveTime: 0, timeCounter: 0 });
    g.resetResources();
    g.actions.restart();
    onRestart?.();
}
/** The engine reads its list. */
function readList() {
    this.current = this.next.map((e) => ({ ...known[e.name], name: e.name, loops: e.loops, loopsLeft: e.loops, ticks: 0 }));
    this.currentPos = 0;
}
function loopEnd() {
    if (!g.effectiveTime) return;
    played += g.effectiveTime;
    loopsEnded += 1;
}
function prepareRestart() { if (!holdsAtTheEnd) g.restart(); }
function tick() {
    g.timer += 1;
    g.effectiveTime += 0.02;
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
    if (g.shouldRestart || g.timer >= g.timeNeeded) { g.loopEnd(); prepareRestart(); }
}

const say = (name, data) => host.handlers.get(name)(data);
const names = () => host.sent.map((m) => m.name).filter((n) => [PAY, COUNT, ITEMS, MOVE].includes(n));
const of = (name) => host.sent.filter((m) => m.name === name).map((m) => m.data);
const manaAndMove = () => names().filter((n) => n !== ITEMS);
const paid = () => of(PAY).reduce((sum, d) => sum + d.amount, 0);
const clock = (times = 1) => vi.advanceTimersByTimeAsync(CLOCK_MS * times);
const LOOP_VALUES = ['guild', 'hearts', 'escapeStarted', 'portalUsed', 'stoneLoc', 'totalMerchantMana', 'curAdvGuildSegment', 'curCraftGuildSegment',
    'curWizCollegeSegment', 'curFightFrostGiantsSegment', 'curFightJungleMonstersSegment', 'curThievesGuildSegment', 'curGodsSegment'];
const stubbed = ['document', 'resources', 'actions', 'timer', 'timeNeeded', 'timeNeededInitial', 'shouldRestart',
    'addResource', 'resetResource', 'resetResources', 'addMana', 'IdleLoopsManaged', 'totalActionList', 'towns', 'Worker', 'window',
    'loopEnd', 'restart', 'pauseGame', 'effectiveTime', 'timeCounter', 'gameIsStopped', 'markActionsComplete', 'actionStory', ...LOOP_VALUES];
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
        loopEnd, restart, pauseGame: () => { g.gameIsStopped = !g.gameIsStopped; }, gameIsStopped: false, effectiveTime: 0, timeCounter: 0,
        markActionsComplete: () => {}, actionStory: () => {}, ...Object.fromEntries(LOOP_VALUES.map((n) => [n, 0])),
        resources: { gold: 0 }, timer: 0, timeNeeded: BUDGET, timeNeededInitial: BUDGET, shouldRestart: false,
        totalActionList: Object.keys(known).map((name) => ({ name })),
        towns: [],
        addResource: (name, n) => { g.resources[name] += n; },
        resetResource: (name) => { g.resources[name] = 0; },
        resetResources: () => { g.resources = { gold: 0 }; },
        addMana: (n) => { g.timeNeeded += n; },
        actions: { next: [], current: [], currentPos: 0, clearActions() { this.next = []; }, addActionRecord(e) { this.next.push({ ...e }); }, restart: readList },
        IdleLoopsManaged: {
            active: true,
            getFullState: () => ({ timer: g.timer, timeNeeded: g.timeNeeded, totalTicks: played, townsUnlocked: [] }),
            step: (n) => { for (let i = 0; i < n; i++) tick(); },
            addMana: (n) => g.addMana(n),
            restartLoop: () => g.restart(),
            onRestart: (fn) => { onRestart = fn; },
            loadRegionState() {},
            dumpRegionState: () => ({}),
            setActiveRegion() {},
            regionExitAvailable: () => exitOpen,
            injectSyntheticAction({ name }, finish) { known[name] = { cost: 1, finish, canStart: () => exitOpen }; doors.add(name); return { ok: true }; },
        },
    });
    played = loopsEnded = 0;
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
    [exitOpen, holdsAtTheEnd] = [true, false];
    say('omsi:playbackControl', { method: 'setStepGate', args: [{ enforced: false }] });
    say('gameState:regionChanged', { newRegion: 'Menu' });
    say('omsiSubstrateWrapper:initialState', { currentMana: pool, maxMana: pool, loopResetCount: 0 });
    load(`room ${rooms += 1}`); // a new one each time: the bridge keeps a plan per room
    await clock();
    host.sent.length = 0;
}
const load = (region, manaEnabled = true) => say('omsi:loadRegion', {
    region_id: region,
    world: { omsiTown: 0, manaEnabled, omsiRegion: { regionId: region, townIndex: 0 }, exits: [{ exitName: 'east', direction: 'east', targetRegion: 'next' }] },
});
const play = (steps, instant) => say('omsi:playbackControl', {
    method: 'replayActions', args: [steps.map((name) => ({ name, loops: 1, loopsType: 'actions', disabled: false })), { departureExitId: 'east', instant }],
});

const refuse = (more) => say('loops:clickIgnored', { kind: 'move', regionName: `room ${rooms}`, reason: 'paused', ...more });
const gate = (state) => say('omsi:playbackControl', { method: 'setStepGate', args: [{ enforced: true, livePlayRegion: null, botSolverRegion: null, ...state }] });
/** The host's answer to an exit into another room: the load goes out before the change of region. */
const arrive = (region, manaEnabled) => { load(region, manaEnabled); say('gameState:regionChanged', { newRegion: region }); };
/** Write a plan as the player does; `EXIT` is the room's door. */
const write = (...steps) => { g.actions.next = steps.map((name) => ({ name: name === EXIT ? [...doors].at(-1) : name, loops: 1, disabled: false })); };
const EXIT = Symbol('exit');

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

    it('Instant, only the exit left: taken once, counted once, paid once', async () => {
        play(['glasses'], true);
        await clock(5);
        expect(manaAndMove()).toEqual([COUNT, MOVE, PAY]);
        expect(of(COUNT)).toEqual([{ substrateId: 'omsi', net: -1, lowest: -1 }]);
        expect(of(PAY)).toEqual([expect.objectContaining({ amount: -1, uncounted: true })]);
        expect(of(PAY)[0]).not.toHaveProperty('lowest');
    });

    it('Instant: items are told once too', async () => {
        play(['earn'], true);
        await clock(5);
        expect(of(ITEMS).map((d) => d.changes.gold?.net).filter(Boolean)).toEqual([5]);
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

    it('counts on when the host refused the move', async () => {
        play(['earn'], true);
        await clock();
        expect(of(MOVE).length).toBe(1);
        g.actions.next = []; // nothing plays on
        refuse();
        host.sent.length = 0;
        g.addResource('gold', 3);
        g.addMana(-4);
        await clock();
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

describe('an exit ends the visit, not the loop', () => {
    /** One exit, paid once and in full, and no new loop, now or in the room after it. */
    async function wentThrough(cost) {
        expect(of(MOVE)).toHaveLength(1);
        expect(paid()).toBe(-cost);
        expect(of(COUNT)).toHaveLength(1);
        arrive(`after ${rooms}`);
        await clock(5);
        expect(of(NEW_LOOP)).toEqual([]);
        expect(of(MOVE)).toHaveLength(1);
        expect(paid()).toBe(-cost);
    }

    it.each([1, 2, 3, 4, 5])('normal speed, the exit on tick %i of a clock step', async (nth) => {
        play([`rest ${4 + nth}`], false);
        await clock(4);
        await wentThrough(5 + nth);
    });

    it('Instant, after steps', async () => {
        play(['rest', 'earn'], true);
        await clock(4);
        await wentThrough(11);
    });

    it('by hand, also with steps behind the exit in the plan', async () => {
        gate({ livePlayRegion: `room ${rooms}` });
        write('rest', EXIT, 'earn');
        g.pauseGame(); // Play: the empty list had stopped it
        g.restart();
        await clock(4);
        await wentThrough(8);
    });

    it.each([false, true])('the Bot (Instant: %s)', async (instant) => {
        gate({ botSolverRegion: `room ${rooms}` });
        say('omsi:playbackControl', { method: 'instant', args: [instant] });
        say('omsi:playbackControl', { method: 'walkTo', args: [{ kind: 'exit', name: 'east' }] });
        await clock(4);
        await wentThrough(1);
    });

    it('into another Idle Loops room: its own plan plays, with the bag and the pool as they are', async () => {
        const [first, second] = [`room ${rooms}`, `second ${rooms}`];
        arrive(second);
        write('bow');
        arrive(first);
        host.sent.length = 0;
        const ended = loopsEnded;
        write('earn', 'rest', EXIT);
        g.restart();
        await clock(4);
        expect(of(COUNT)).toEqual([expect.objectContaining({ net: -1 })]);
        say('gameState:manaChanged', { current: 989, max: 1000 });
        arrive(second);
        expect(loopsEnded).toBe(ended); // the game's loop goes on, as Loops' does
        expect(g.resources).toEqual({ gold: 5 });
        expect(g.timeNeeded - g.timer).toBe(989);
        expect(g.actions.current.map((a) => a.name)).toEqual(['bow']);
        host.sent.length = 0;
        play(['bow'], false);
        await clock(4);
        expect(of(NEW_LOOP)).toEqual([]);
        expect(of(ITEMS).map((d) => d.changes)).toEqual([{ gold: { net: 1, lowest: 0 } }]);
        expect(of(COUNT)).toEqual([expect.objectContaining({ net: -3 })]);
        expect(paid()).toBe(-3);
        expect(host.sent.find((m) => m.name === 'omsi:visitRecording').data.actions.map((e) => e.name)).toEqual(['bow']);
    });

    it('the same room again later in the loop', async () => {
        const room = `room ${rooms}`;
        play(['rest'], false);
        await clock(4);
        const ended = loopsEnded;
        say('gameState:regionChanged', { newRegion: 'elsewhere' });
        await clock(4);
        load(room);
        expect(loopsEnded).toBe(ended);
        play(['rest'], false);
        await clock(4);
        expect(of(NEW_LOOP)).toEqual([]);
        expect(of(MOVE)).toHaveLength(2);
        expect(of(COUNT)).toHaveLength(2);
        expect(paid()).toBe(-16);
    });

    it('the last mana: a new loop, once', async () => {
        await enter(8);
        play(['rest'], false);
        await clock(4);
        expect(of(MOVE)).toHaveLength(1);
        expect(of(NEW_LOOP)).toHaveLength(1);
        arrive(`after ${rooms}`);
        await clock(4);
        expect(of(NEW_LOOP)).toHaveLength(1);
    });

    it('the last mana with "pause before restart": the loop is booked once', async () => {
        await enter(8);
        holdsAtTheEnd = true;
        play(['rest'], false);
        const ended = loopsEnded;
        await clock(4);
        arrive(`after ${rooms}`);
        expect(loopsEnded).toBe(ended + 1);
    });

    it('a plan that ends without an exit: a new loop', async () => {
        exitOpen = false;
        play(['rest'], false);
        await clock(2);
        expect(of(MOVE)).toEqual([]);
        expect(of(NEW_LOOP)).toHaveLength(1);
    });

    it('the game\'s own "pause before restart" waits for the end of the loop, not for an exit', async () => {
        holdsAtTheEnd = true;
        play(['rest'], false);
        await clock(4);
        arrive(`after ${rooms}`);
        write('bow');
        const ended = loopsEnded;
        await clock(1);
        expect([loopsEnded - ended, of(NEW_LOOP).length]).toEqual([1, 0]); // played to its end, booked once, and held
        g.restart(); // the game's Play button
        holdsAtTheEnd = false;
        expect(of(NEW_LOOP)).toHaveLength(1);
        expect(g.actions.current.map((a) => a.name)).toEqual(['bow']);
    });
});

describe('an exit that leads nowhere does not stop the game', () => {
    const atTheExit = async () => { play(['rest'], false); await clock(2); expect(of(MOVE)).toHaveLength(1); };

    it('refused: the plan is at its end, and a new loop starts, without a second exit', async () => {
        await atTheExit();
        refuse();
        await clock();
        expect(of(NEW_LOOP)).toHaveLength(1);
        expect(of(MOVE)).toHaveLength(1);
        expect(g.timer).toBe(0);
        await clock();
        expect(g.timer).toBe(5); // and on at its normal speed
    });

    it('a new loop while the answer is awaited: the game goes on with it', async () => {
        await atTheExit();
        say('gameState:loopReset', { resetCount: 1, mana: { current: 1000, max: 1000 } });
        await clock();
        expect(g.timer).toBe(5);
    });

    it('other ignored clicks are not its answer', async () => {
        refuse(); // before the exit
        await atTheExit();
        refuse({ regionName: 'elsewhere' });
        refuse({ kind: 'location' });
        await clock(5);
        expect(of(NEW_LOOP)).toEqual([]);
    });

    it('no answer at all: goes on after a second, without a second exit, count or payment', async () => {
        play([], true); // the exit alone: its plan would be through again at once
        await clock();
        await clock(9);
        expect(g.actions.currentPos).toBe(1); // at its end, and waiting
        expect(names().filter((n) => n !== ITEMS)).toEqual([COUNT, MOVE, PAY]);
        await clock();
        expect(g.actions.currentPos).toBe(0); // read again
        expect([of(MOVE).length, of(COUNT).length, paid()]).toEqual([1, 1, -1]);
    });

    it('a page that stood still for long has not waited', async () => {
        await atTheExit();
        vi.setSystemTime(Date.now() + 60000);
        await clock();
        expect(of(NEW_LOOP)).toEqual([]);
        arrive(`after ${rooms}`);
        await clock(12);
        expect(of(NEW_LOOP)).toEqual([]);
    });
});

describe('leaving, coming back and playing on', () => {
    it.each([['with Loop mode off', true], ['in a room without mana', false]])('%s', async (_what, mana) => {
        const room = `room ${rooms}`;
        arrive(room, mana);
        host.sent.length = 0;
        write('rest', EXIT);
        g.restart();
        await clock(4);
        expect(of(MOVE)).toHaveLength(1);
        say('gameState:regionChanged', { newRegion: 'elsewhere' });
        await clock(4);
        arrive(room, mana);
        write('earn', EXIT);
        g.restart();
        await clock(4);
        expect(of(MOVE)).toHaveLength(2);
        expect(of(NEW_LOOP)).toEqual([]);
        expect(paid()).toBe(mana ? -12 : 0);
    });
});

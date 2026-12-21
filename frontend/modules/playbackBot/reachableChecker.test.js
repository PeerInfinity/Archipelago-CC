import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ReachableChecker } from './reachableChecker.js';

// Three locations; checking `a` opens `b`, checking `b` opens `c`.
function makeWorld({ connected = false, opens = { a: 'b', b: 'c' }, reachable = ['a'], lands = () => true } = {}) {
    const all = ['a', 'b', 'c'];
    const w = { connected, reachable: new Set(reachable), checked: new Set(), batches: [], singles: [], statuses: [], blocked: null, running: [] };
    const land = (n) => {
        if (!lands(n)) return;
        w.checked.add(n);
        if (opens[n]) w.reachable.add(opens[n]);
    };
    w.checker = new ReachableChecker({
        view: () => {
            const open = all.filter((n) => !w.checked.has(n));
            return { left: open.length, reachable: open.filter((n) => w.reachable.has(n)).map((name) => ({ name, region: 'R' })) };
        },
        checkAll: async (names) => { w.batches.push(names); names.forEach(land); },
        checkOne: (loc) => { w.singles.push(loc.name); land(loc.name); },
        isConnected: () => w.connected,
        blocked: () => w.blocked,
        onStatus: (t) => w.statuses.push(t),
        onRunningChanged: () => w.running.push(w.checker.isRunning()),
    });
    w.last = () => w.statuses.at(-1);
    return w;
}
const go = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ReachableChecker', () => {
    it('batch: each pass checks everything reachable, until every location is checked', async () => {
        const w = makeWorld({ reachable: ['a', 'c'] });
        w.checker.start({ batch: () => true });
        await go(50);
        expect(w.batches).toEqual([['a', 'c'], ['b']]);
        expect(w.singles).toEqual([]);
        expect(w.last()).toMatch(/^finished.*every location/);
        expect(w.running).toEqual([true, false]);
    });

    it('single: one check per 1 / rate seconds', async () => {
        const w = makeWorld();
        w.checker.start({ batch: () => false, rate: () => 2 });
        await go(10);
        expect(w.singles).toEqual(['a']);
        await go(480);
        expect(w.singles).toEqual(['a']);
        await go(20);
        expect(w.singles).toEqual(['a', 'b']);
        expect(w.batches).toEqual([]);
    });

    it('batch or single is asked at every pass', async () => {
        const w = makeWorld();
        let batch = false;
        w.checker.start({ batch: () => batch, rate: () => 2 });
        await go(10);
        batch = true;
        await go(600);
        expect(w.singles).toEqual(['a']);
        expect(w.batches).toEqual([['b'], ['c']]);
    });

    it('nothing reachable offline: the run ends and counts what is left', async () => {
        const w = makeWorld({ opens: {} });
        w.checker.start({ batch: () => true });
        await go(1000);
        expect(w.last()).toMatch(/^finished.*2 locations left/);
        expect(w.checker.isRunning()).toBe(false);
    });

    it('nothing reachable while connected: it waits, and goes on when an item opens one', async () => {
        const w = makeWorld({ opens: {}, connected: true });
        w.checker.start({ batch: () => true });
        await go(60000);
        expect(w.last()).toMatch(/^waiting:/);
        expect(w.checker.isRunning()).toBe(true);
        w.reachable.add('b');
        await go(1000);
        expect(w.batches).toEqual([['a'], ['b']]);
        w.checker.stop();
        expect(w.last()).toBe('stopped');
        w.reachable.add('c');
        await go(5000);
        expect(w.batches).toHaveLength(2);
    });

    it('a check that never lands is sent once a run, and again on the next', async () => {
        const w = makeWorld({ lands: () => false });
        w.checker.start({ batch: () => false, rate: () => 10 });
        await go(5000);
        expect(w.singles).toEqual(['a']);
        expect(w.checker.isRunning()).toBe(false);
        w.checker.start({ batch: () => false, rate: () => 10 });
        await go(5000);
        expect(w.singles).toEqual(['a', 'a']);
    });

    it('ends with the reason when it may not go on', async () => {
        const w = makeWorld({ opens: {}, connected: true });
        w.checker.start({ batch: () => true });
        await go(100);
        w.blocked = 'Loop mode is on';
        await go(1000);
        expect(w.last()).toBe('Loop mode is on');
        expect(await w.checker.once()).toBe(false);
    });

    it('once: one check, whether or not a run has tried it', async () => {
        const w = makeWorld({ opens: {} });
        expect(await w.checker.once()).toBe(true);
        expect(await w.checker.once()).toBe(false);
        expect(w.singles).toEqual(['a']);
    });
});

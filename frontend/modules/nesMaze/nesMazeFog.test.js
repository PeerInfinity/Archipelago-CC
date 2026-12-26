/**
 * What a step uncovers in the NES view (⚖ the maintainer 2026-12-25, c5da3003 "Every step counts, in both views, and only in the room
 * where you made it"): the cells the JS view uncovers for the same inputs, and with them the exits and checks of Discovery mode. The
 * NES picture itself has no fog. Each row plays in both views (`loopModeRig.testkit.js`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import discoveryStateSingleton from '../discovery/singleton.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { byHand, byQueue, closeRigs, cross, HAND, makeRig, ON, onExit, opensAcross, OUT, plain, QUEUES, seq, way } from './loopModeRig.testkit.js';
import { WAYS } from '../nesRom/refusedExit.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

/** `play` in both views with the fog on: `{ seen: region → cells, found: what was discovered, end }` of each. */
async function fogs(rules, play, { fog = true } = {}) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await makeRig(rules, { view }), found = new Set();
        vi.spyOn(discoveryStateSingleton, 'discoverExit').mockImplementation((region, name) => { found.add(`${region}: ${name}`); return true; });
        vi.spyOn(discoveryStateSingleton, 'discoverLocation').mockImplementation((name) => { found.add(name); return true; });
        r.p.fogEnabled = fog;
        await r.enter('A');
        expect(!!r.p._nesView).toBe(view === 'nes');
        await play(r);
        expect(r.errors).toEqual([]);
        out.push({ seen: Object.fromEntries([...r.p.seenTilesByRegion].filter(([, s]) => s.size).map(([region, s]) => [region, [...s].sort()]).sort()),
            found: [...found].sort(), end: [r.gs.getCurrentRegion(), r.gs.loopResetCount] });
        r.close();
        _testOnly_clearAll();
    }
    return out;
}
const around = (x, y) => [[x, y], [x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]].filter(([a, b]) => a >= 0 && a < 9 && b >= 0 && b < 5).map((c) => c.join());
const along = (...cells) => [...new Set(cells.flatMap(([x, y]) => around(x, y)))].sort();
/** The keys with Loop mode off. */
const free = (inputs) => async (r) => { r.setMana(1e6); for (const i of inputs) await r.key(i); await r.run(1500); };
/** The way from A's entrance along the row 3 out to B: past the check at 3,1 no, past the exit to C at 4,4 yes. */
const PAST = seq('E E S E E E N E E');

describe('by hand', () => {
    it('every step uncovers its cell and the four around it, and nothing of the next room but where the player comes in', async () => {
        const [js, nes] = await fogs(plain, byHand(PAST, ON));
        const cells = along([1, 2], [2, 2], [3, 2], [3, 3], [4, 3], [5, 3], [6, 3], [6, 2], [7, 2], [8, 2]);
        expect(js).toEqual({ seen: { A: cells, B: along([1, 2]) }, found: ['A: A -> B', 'A: A -> C', 'Spot in A'], end: ['B', 0] });
        expect(nes).toEqual(js);
    });
    it.each(Object.entries(HAND))('as in the JS view: %s', async (_n, [rules, inputs, path]) => {
        const [js, nes] = await fogs(rules, byHand(inputs, path));
        expect(Object.keys(js.seen).length).toBeGreaterThan(1);
        expect(nes).toEqual(js);
    });
    it.each([['a check, a bump, an exit', plain, seq('N E E N S E E E E E')], ['over a line onto a check, and back', cross, seq('S S E E E E W W E')],
        ['over a line and onto an exit in one step', opensAcross, way(WAYS[1])]])('with Loop mode off: %s', async (_n, rules, inputs) => {
        const [js, nes] = await fogs(rules, free(inputs));
        expect(nes).toEqual(js);
    });
    it('over a line: in the part it arrives in, not in the one it leaves', async () => {
        const [js, nes] = await fogs(cross, byHand(seq('S S E E E'), OUT));
        const over = await fogs(cross, byHand(seq('S S E E E E'), OUT));
        expect(over[1].seen.A).toEqual(nes.seen.A);
        expect(over[1].seen.B.length).toBeGreaterThan(js.seen.B?.length ?? 0);
        expect([nes, over[1]]).toEqual([js, over[0]]);
    });
    it.each([['a crossing onto an exit, the exit refused', opensAcross, way(WAYS[1], 2), 'Out'], ['a crossing onto an exit, the line refused', opensAcross, way(WAYS[1], 2), 'B'],
        ['an exit refused', opensAcross, way(WAYS[1], 1), 'Out']])('%s: only what the player stood on', async (_n, rules, inputs, target) => {
        const [js, nes] = await fogs(rules, async (r) => {
            r.refuse = (d) => d.targetRegion === target;
            await byHand(inputs, OUT)(r);
            expect(r.p._seenInLevel().has(r.where().split(' ')[1])).toBe(true);
        });
        expect(nes).toEqual(js);
    });
    it.each([['nes', 'js'], ['js', 'nes']])('the view changes from %s to %s on the way over a line: it goes on with the next step', async (from, to) => {
        const r = await makeRig(cross, { view: from });
        r.p.fogEnabled = true;
        await r.enter('A');
        r.queue(OUT, 'manual');
        await r.run(400);
        r.view = to;
        for (const k of seq('S S E E E E')) await r.key(k);
        await r.run(3000);
        expect([!!r.p._nesView, r.p.currentRegionId]).toEqual([to === 'nes', 'B']);
        await r.key('S'); // the change has put the player at a start: the first step from there
        const [region, cell] = r.where().split(' ');
        expect(cell).toMatch(/,2$/);
        expect(r.p.seenTilesByRegion.get(region).has(cell)).toBe(true);
    });
    it('the step that ends the loop counts too', async () => {
        const [js, nes] = await fogs(plain, byHand(seq('E E E'), ON, 19));
        expect(js).toMatchObject({ seen: { A: along([1, 2], [2, 2], [3, 2], [4, 2]) }, end: ['A', 1] });
        expect(nes).toEqual(js);
    });
    it('with the fog off nothing is kept', async () => {
        const [js, nes] = await fogs(plain, byHand(PAST, ON), { fog: false });
        expect([nes.seen, nes.found]).toEqual([{}, []]);
        expect(nes).toEqual(js);
    });
});

describe('by a walk', () => {
    it.each(Object.entries(QUEUES).filter(([, [, path]]) => !path.some((q) => q.explore)))('a Bot block, as in the JS view: %s', async (_n, [rules, path]) => {
        const [js, nes] = await fogs(rules, byQueue(path));
        expect(nes).toEqual(js);
    });
    it('a Bot block whose last step ends the loop', async () => {
        const [js, nes] = await fogs(plain, byQueue(ON, 19, 3000));
        expect(js.end[1]).toBeGreaterThan(0);
        expect(nes).toEqual(js);
    });
    it('with Loop mode off, where its steps are free: they count', async () => {
        const [js, nes] = await fogs(onExit, async (r) => {
            r.setMana(1e6);
            const c = r.p.getPlaybackController();
            c.walkTo({ kind: 'exit', name: 'A -> B' });
            c.play(100);
            await r.run(6000);
        });
        expect(js.end[0]).toBe('B');
        expect(nes).toEqual(js);
    });
    it('with Loop mode off, over a line and onto an exit in one step: in the part it arrives in', async () => {
        const [js, nes] = await fogs(cross, async (r) => {
            await free(seq('S S S E E E'))(r);
            const c = r.p.getPlaybackController();
            c.walkTo({ kind: 'exit', name: 'B -> Out' });
            c.play(100);
            await r.run(3000);
        });
        expect([js.end[0], js.seen.B]).toEqual(['Out', ['4,4', '5,3', '5,4', '5,5', '6,4']]);
        expect(js.seen.A).not.toContain('5,5');
        expect(nes).toEqual(js);
    });
});

describe('by a recording', () => {
    it.each([['at normal speed', false], ['on Instant', true]])('%s: each step uncovers, as in the JS view', async (_how, instant) => {
        const [js, nes] = await fogs(plain, async (r) => {
            const { view } = r;
            r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-fog' };
            r.p._cachedRulesData = r.ls._cachedRulesData;
            r.queue(ON.slice(0, 1), 'record');
            await r.run(400);
            for (const k of PAST) await r.key(k);
            await r.run(800);
            expect([view, r.ls.getBlockMode('A', 1)]).toEqual([view, 'playback']);
            r.p.seenTilesByRegion.clear();
            if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
            r.setMana(1e6);
            r.ls.restartFromStart({ autoStart: true });
            await r.run(9000);
        });
        expect(js).toMatchObject({ seen: { A: along([1, 2], [2, 2], [3, 2], [3, 3], [4, 3], [5, 3], [6, 3], [6, 2], [7, 2], [8, 2]), B: along([1, 2]) }, end: ['B', expect.any(Number)] });
        expect(nes).toEqual(js);
    });
});

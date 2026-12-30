/**
 * ⚖ the maintainer 2026-12-29 (f82c633e, 50010bd6): a click on a location in a block of the Regions panel, set to "Add it to the
 * Loops queue", adds the game's action in that block, before the move out of it, and not at the queue's end.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { queueWorld } from './fixtures/queueWorld.testkit.js';
import { getActionNodesRuntime } from './actionNodesRuntime.js';
import { dialogs } from '../loops/askNewLoop.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const MONDAY = read('../../presets/action_nodes_same_monday/AP_1/AP_1_rules.json');
const TIDE = read('../../presets/action_nodes_last_tide/AP_1/AP_1_rules.json');
const QUARTERS = read('./fixtures/regions-toy.rules.json');
const { open } = dialogs;

beforeAll(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    for (const m of ['log', 'warn', 'info']) vi.spyOn(console, m).mockImplementation(() => {});
});
afterAll(() => { dialogs.open = open; getActionNodesRuntime().unload(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const queued = (doc, ...way) => { const w = queueWorld(doc); w.go(...way); return w; };
const row = (w, region, n = 0) => w.rows().filter((r) => r.region === region)[n];

describe('several blocks of Regions that are one place in Loops', () => {
    it('the action goes before the move out of the clicked block, and all is played', () => {
        const w = queued(MONDAY, 'monday', 'office', 'monday', 'inn');
        expect(w.click(row(w, 'office'))).toMatchObject({ ok: true, queued: 1 });
        expect(w.words()).toBe('>monday >office office >monday >inn');
        expect([w.play(), w.asked, w.routes]).toEqual([null, 0, 0]);
    });

    it('a move that opens only after the clicked action is played too', () => {
        const w = queued(MONDAY, 'monday', 'inn', 'watch');
        w.click(row(w, 'inn'));
        expect(w.words()).toBe('>monday >inn inn >watch');
        expect(w.play()).toBeNull();
    });

    it('the last block has no move out: the end; a block entered twice: the visit clicked in', () => {
        const last = queued(MONDAY, 'monday', 'office');
        last.click(row(last, 'office'));
        expect(last.words()).toBe('>monday >office office');
        const at = [0, 1].map((n) => { const w = queued(MONDAY, 'monday', 'inn', 'monday', 'inn', 'monday'); w.click(row(w, 'inn', n)); return w.words(); });
        expect(at).toEqual(['>monday >inn inn >monday >inn >monday', '>monday >inn >monday >inn inn >monday']);
    });

    it('in a block the queue has gone past the player is asked; No changes nothing, Yes plays it in a new loop', () => {
        for (const yes of [false, true]) {
            const w = queued(MONDAY, 'monday', 'office', 'monday', 'inn');
            w.yes = yes;
            w.play(() => w.ls.currentActionIndex >= 3);
            const before = w.words();
            const answer = w.click(row(w, 'office'));
            expect([w.asked, w.loops, answer.ok]).toEqual([1, yes ? 1 : 0, yes]);
            expect(w.words()).toBe(yes ? '>monday >office office >monday >inn' : before);
            if (yes) { w.play(); expect(w.playedAt(2)).toBe(true); }
        }
    });

    it('a queue that ended with the move out of the clicked block has gone past it', () => {
        const w = queued(MONDAY, 'monday', 'office', 'monday');
        w.play();
        w.click(row(w, 'office'));
        expect([w.asked, w.words()]).toEqual([1, '>monday >office office >monday']);
    });

    it('while the queue plays inside the place: a block behind the entry it stands at asks, one ahead does not and is played in this loop', () => {
        const way = ['monday', 'office', 'monday', 'inn', 'monday'];
        const at = (region) => { const w = queued(MONDAY, ...way); w.play(() => w.ls.currentActionIndex >= 2); const { ok } = w.click(row(w, region)); return { w, ok }; };
        const ahead = at('inn');
        expect([ahead.ok, ahead.w.asked, ahead.w.loops, ahead.w.words()]).toEqual([true, 0, 0, '>monday >office >monday >inn inn >monday']);
        expect([ahead.w.play(), ahead.w.playedAt(4)]).toEqual([null, true]);
        const w = queued(MONDAY, ...way);
        w.play(() => w.ls.currentActionIndex >= 3);
        w.click(row(w, 'office'));
        expect([w.asked, w.loops, w.words()]).toEqual([1, 1, '>monday >office office >monday >inn >monday']);
    });

    it('in the block being played nothing is asked, and the action is played next', () => {
        const w = queued(MONDAY, 'monday', 'office', 'monday', 'inn');
        w.play(() => w.ls.currentActionIndex >= 2);
        w.click(row(w, 'office'));
        w.play();
        expect([w.asked, w.playedAt(2), w.words()]).toEqual([0, true, '>monday >office office >monday >inn']);
    });
});

describe('a place that is left by a paid move', () => {
    it('the action goes before the paid move, without the route window', () => {
        const w = queued(QUARTERS, 'square', 'letter', 'boathouse');
        expect(w.click(row(w, 'letter'))).toMatchObject({ ok: true });
        expect(w.words()).toBe('>square >letter letter go_town_yard >boathouse');
        expect(w.routes).toBe(0);
    });

    it('an early action has its wait before it, there too', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.click(row(w, 'ferry'));
        expect(w.words()).toBe('>square go_town_quay >ferry wait2 ferry go_quay_town >square');
        w.play();
        expect(w.playedAt(4)).toBe(true);
    });

    it('a grey block takes the action, which stays grey, with no question', () => {
        const w = queued(QUARTERS, 'square', 'letter', 'boathouse');
        w.gs.removePathEntry(2);
        const grey = row(w, 'boathouse');
        expect(grey.grey).toBe("doesn't fit");
        expect(w.click(grey)).toMatchObject({ ok: true });
        expect([w.words(), w.routes, w.asked]).toEqual(['>square >letter >boathouse* boathouse*', 0, 0]);
        expect(w.click(row(w, 'boathouse'))).toMatchObject({ ok: false, code: 'done' });
    });
});

describe('refused where it is clicked: nothing changes', () => {
    it('done as often as allowed, before that place or behind it: today\'s words', () => {
        const w = queued(MONDAY, 'monday', 'office', 'monday', 'office');
        expect(w.click(row(w, 'office', 1)).ok).toBe(true);
        const before = w.words();
        for (const n of [0, 1]) expect(w.click(row(w, 'office', n))).toMatchObject({ ok: false, code: 'done', text: expect.stringMatching(/is done this loop \(1\/1\)$/) });
        expect(w.words()).toBe(before);
    });

    it('its needs come later in the queue', () => {
        const w = queued(QUARTERS, 'square', 'letter', 'boathouse', 'notice');
        w.click(row(w, 'notice'));
        const before = w.words();
        expect(w.click(row(w, 'boathouse'))).toMatchObject({ ok: false, code: 'not-reached' });
        expect(w.words()).toBe(before);
    });
});

describe('an exit of the clicked block', () => {
    const exit = (w, from, to) => w.exitsOf(from).find((e) => e.connected_region === to).name;

    it('inside the place it takes the place of the move out of that block; the rest stays and is played', () => {
        const w = queued(MONDAY, 'monday', 'inn', 'monday', 'office');
        expect(w.clickExit(row(w, 'monday'), exit(w, 'monday', 'office'))).toBe(true);
        expect(w.words()).toBe('>monday >office >monday >office');
        expect([w.play(), w.asked]).toEqual([null, 0]);
    });

    it('the exit it is left by already changes nothing and asks nothing, played or not', () => {
        const w = queued(MONDAY, 'monday', 'inn', 'monday');
        w.play();
        expect(w.clickExit(row(w, 'monday'), exit(w, 'monday', 'inn'))).toBe(true);
        expect([w.asked, w.words()]).toEqual([0, '>monday >inn >monday']);
    });

    it('a block without a move out gets one', () => {
        const w = queued(MONDAY, 'monday', 'inn');
        w.clickExit(row(w, 'inn'), exit(w, 'inn', 'monday'));
        expect(w.words()).toBe('>monday >inn >monday');
    });

    it('a move already made: the player is asked, and No changes nothing', () => {
        for (const yes of [false, true]) {
            const w = queued(MONDAY, 'monday', 'inn', 'monday', 'office');
            w.yes = yes;
            w.play(() => w.ls.currentActionIndex >= 2);
            w.clickExit(row(w, 'monday'), exit(w, 'monday', 'office'));
            expect([w.asked, w.loops, w.words()]).toEqual([1, yes ? 1 : 0, yes ? '>monday >office >monday >office' : '>monday >inn >monday >office']);
        }
    });

    it('the queue is changed by something else while the question is open: the move asked about is changed, wherever it stands now, or nothing', () => {
        const asked = (whileAsked) => {
            const w = queued(MONDAY, 'monday', 'office');
            w.act('office');
            w.go('monday', 'inn', 'monday');
            w.play(() => w.ls.currentActionIndex >= 5);
            w.whileAsked = () => whileAsked(w);
            w.clickExit(row(w, 'monday', 1), exit(w, 'monday', 'office'));
            expect(w.asked).toBe(1);
            return w.words();
        };
        expect(asked(() => {})).toBe('>monday >office office >monday >office >monday');
        expect(asked((w) => w.gs.removePathEntry(2))).toBe('>monday >office >monday >office >monday');
        // The block is left by another move now, put in before the one asked about; grey, the queue is past it.
        const step = { sourceRegion: 'monday', destinationRegion: 'office', exitUsed: 'monday -> office' };
        expect(asked((w) => w.gs.insertMoveAt(4, { sourceRegion: 'monday', sourceInstance: 2 }, step))).toBe('>monday >office office >monday >office* >inn >monday');
    });

    it('one that leaves the place changes where the whole place is left, and asks nothing while that is still ahead', () => {
        const w = queued(QUARTERS, 'square', 'letter', 'boathouse');
        w.play(() => w.ls.currentActionIndex >= 2);
        w.clickExit(row(w, 'square'), exit(w, 'square', 'ferry'));
        expect([w.asked, w.words()]).toEqual([0, '>square >letter go_town_quay >ferry']);
    });
});

describe('random queues', () => {
    const rnd = (seed) => { let s = seed; return (n) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >> 8) % n; }; };
    /** The same queue for the same `k`: real exits, actions, and played as far as `mode` says. */
    const build = (doc, k, partly) => {
        const pick = rnd(k + 1);
        const w = queueWorld(doc, { pool: 60 });
        w.go(w.rt.model.nodes[w.rt.model.startIndex].id);
        for (let i = 4 + pick(6); i > 0; i -= 1) {
            const from = w.gs.getLastRegionInPath();
            if (pick(2) && w.rt.node(from)?.location) w.act(from);
            const to = w.exitsOf(from).map((e) => e.connected_region).filter((r) => w.rt.nodeIndex(r) !== undefined);
            if (to.length) w.go(to[pick(to.length)]);
        }
        if (partly) { const n = 1 + pick(w.gs.getPath().length); w.play(() => w.ls.currentActionIndex >= n); }
        return { w, pick };
    };

    it.each([['one place', MONDAY], ['three places', QUARTERS], ['three places, more actions', TIDE]])('⛓ %s: an action stands in the clicked block, and the queue stops neither at it nor at the move behind it when it did not before', (_n, doc) => {
        let added = 0;
        for (const partly of [false, true]) for (let k = 0; k < 120; k += 1) {
            const { w, pick } = build(doc, k, partly);
            const rows = w.rows().filter((r) => w.rt.node(r.region)?.location);
            if (!rows.length || w.loops) continue;
            const r = rows[pick(rows.length)];
            const old = new Set(w.gs.getPath());
            const before = w.words();
            const acts = (p) => p.filter((e) => e.params?.nodeId === r.region && e.actionName === 'act').length;
            const had = acts(w.gs.getPath());
            const answer = w.click(r);
            expect(w.routes, before).toBe(0);
            if (!answer.ok) { expect(w.words(), before).toBe(before); continue; }
            added += 1;
            const path = w.gs.getPath();
            const why = `${before} | ${r.region}#${r.instance} | ${w.words()}`;
            expect(acts(path), why).toBe(had + 1);
            expect(path.length, why).toBeLessThanOrEqual(old.size + 2);
            const enter = path.findIndex((e) => e.type === 'regionMove' && e.destinationRegion === r.region && e.instanceNumber === r.instance);
            const out = path.findIndex((e, i) => i > enter && (e.type === 'regionMove' || e.params?.exit));
            const mine = path.findLastIndex((e, i) => i > enter && (out < 0 || i < out) && e.params?.nodeId === r.region);
            expect(mine, why).toBeGreaterThan(enter);
            if (w.ls.unfitEntries().has(mine)) continue;
            const stop = w.play();
            const free = build(doc, k, partly).w;
            const stopBefore = free.play();
            const said = `${why} | ${stop?.code}, before ${JSON.stringify(stopBefore)}`;
            expect(stop?.at, said).not.toBe(mine);
            if (stop?.at === mine + 1) expect(stopBefore?.at, said).toBe(mine + 1 - (path.length - old.size));
        }
        expect(added).toBeGreaterThan(20);
    });

    it.each([['one place', MONDAY], ['three places', QUARTERS], ['three places, more actions', TIDE]])('⛓ %s: an exit inside the place changes that one move, turns nothing grey, and the queue does not stop at it', (_n, doc) => {
        let changed = 0;
        for (let k = 0; k < 120; k += 1) {
            const { w, pick } = build(doc, k, false);
            const rows = w.rows().slice(0, -1);
            const r = rows[pick(rows.length || 1)];
            const inner = r ? w.exitsOf(r.region).filter((e) => w.ls.isInnerMove({ type: 'regionMove', sourceRegion: r.region, destinationRegion: e.connected_region })) : [];
            if (!inner.length || r.leftBy == null) continue;
            const path = [...w.gs.getPath()];
            const enter = path.findIndex((e) => e.type === 'regionMove' && e.destinationRegion === r.region && e.instanceNumber === r.instance);
            const out = path.findIndex((e, i) => i > enter && (e.type === 'regionMove' || e.params?.exit));
            if (path[out]?.type !== 'regionMove') continue;
            const to = inner[pick(inner.length)];
            const before = w.words();
            const grey = w.ls.unfitEntries().size;
            expect(w.clickExit(r, to.name), before).toBe(true);
            const why = `${before} | ${r.region}#${r.instance} to ${to.connected_region} | ${w.words()}`;
            const now = w.gs.getPath();
            expect(now.length, why).toBe(path.length);
            expect(now[out], why).toMatchObject({ sourceRegion: r.region, destinationRegion: to.connected_region });
            expect(now.map((e, i) => (e === path[i] ? -1 : i)).filter((i) => i >= 0 && i !== out && now[i].destinationRegion !== path[i].destinationRegion), why).toEqual([]);
            expect(w.ls.unfitEntries().size, why).toBe(grey);
            changed += 1;
        }
        expect(changed).toBeGreaterThan(10);
    });
});

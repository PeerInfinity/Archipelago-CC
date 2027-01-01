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
const row = (w, place, n = 0) => w.rows().filter((r) => r.block.region === place)[n];
const exit = (w, from, to) => w.exitsOf(from).find((e) => e.connected_region === to).name;
const [SALTBY, TOWN, QUAY, YARD] = ['Saltby', 'the town', 'the quay', 'the yard'];

describe('a place of several regions is one block', () => {
    it('what is clicked in it, in whichever region, is added in the order clicked, with no move between, and all is played', () => {
        const w = queued(MONDAY, 'monday');
        for (const region of ['inn', 'office']) expect(w.click(row(w, SALTBY), region)).toMatchObject({ ok: true, queued: 1 });
        expect([w.words(), w.rows().length]).toEqual(['>monday inn office', 2]);
        expect([w.play(), w.asked, w.routes]).toEqual([null, 0, 0]);
    });

    it('in the block being played nothing is asked, and the action is played in this loop', () => {
        const w = queued(MONDAY, 'monday');
        w.click(row(w, SALTBY), 'office');
        w.play(() => w.ls.currentActionIndex >= 1);
        w.click(row(w, SALTBY), 'inn');
        expect([w.play(), w.asked, w.playedAt(2), w.words()]).toEqual([null, 0, true, '>monday office inn']);
    });

    it('an exit inside the place is no move of the queue: nothing changes', () => {
        const w = queued(QUARTERS, 'square', 'ferry');
        const before = w.words();
        w.clickExit(row(w, TOWN), 'square', exit(w, 'square', 'letter'));
        expect([w.words(), w.asked]).toEqual([before, 0]);
    });
});

describe('a place that is left by a paid move', () => {
    it('the action goes before the paid move, without the route window', () => {
        const w = queued(QUARTERS, 'square', 'boathouse');
        expect(w.click(row(w, TOWN), 'letter')).toMatchObject({ ok: true });
        expect([w.words(), w.routes]).toEqual(['>square letter go_town_yard >boathouse', 0]);
    });

    it('a place entered twice: the visit clicked in', () => {
        const at = [0, 1].map((n) => { const w = queued(QUARTERS, 'square', 'ferry', 'square'); w.click(row(w, TOWN, n), 'letter'); expect(w.play()).toBeNull(); return w.words(); });
        expect(at).toEqual(['>square letter go_town_quay >ferry go_quay_town >square', '>square go_town_quay >ferry go_quay_town >square letter']);
    });

    it('an early action has its wait before it, there too', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.click(row(w, QUAY), 'ferry');
        expect(w.words()).toBe('>square go_town_quay >ferry wait2 ferry go_quay_town >square');
        w.play();
        expect(w.playedAt(4)).toBe(true);
    });

    it('in a block the queue has gone past the player is asked; No changes nothing, Yes plays it in a new loop', () => {
        for (const yes of [false, true]) {
            const w = queued(QUARTERS, 'square', 'ferry', 'square');
            w.yes = yes;
            w.play(() => w.ls.currentActionIndex >= 3);
            const before = w.words();
            const answer = w.click(row(w, TOWN), 'letter');
            expect([w.asked, w.loops, answer.ok]).toEqual([1, yes ? 1 : 0, yes]);
            expect(w.words()).toBe(yes ? '>square letter go_town_quay >ferry go_quay_town >square' : before);
            if (yes) { w.play(); expect(w.playedAt(1)).toBe(true); }
        }
    });

    it('a queue that ended with the move out of the clicked block has gone past it', () => {
        const w = queued(QUARTERS, 'square', 'ferry');
        w.play();
        w.click(row(w, TOWN), 'letter');
        expect([w.asked, w.words()]).toEqual([1, '>square letter go_town_quay >ferry']);
    });

    it('a block ahead of the entry being played asks nothing, and the action is played in this loop', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.play(() => w.ls.currentActionIndex >= 1);
        expect(w.click(row(w, QUAY), 'notice').ok).toBe(true);
        expect([w.asked, w.loops, w.words()]).toEqual([0, 0, '>square go_town_quay >ferry notice go_quay_town >square']);
        expect([w.play(), w.playedAt(3)]).toEqual([null, true]);
    });

    it('a grey block takes the action, which stays grey, with no question', () => {
        const w = queued(QUARTERS, 'square', 'boathouse', 'notice');
        w.gs.removePathEntry(1); // the paid move; the plain one behind it is the same way out
        const grey = row(w, QUAY);
        expect(grey.grey).toBe("doesn't fit");
        expect(w.click(grey, 'notice')).toMatchObject({ ok: true });
        expect([w.words(), w.routes, w.asked]).toEqual(['>square go_yard_quay* >notice* notice*', 0, 0]);
        expect(w.click(row(w, QUAY), 'notice')).toMatchObject({ ok: false, code: 'done' });
    });
});

describe('refused where it is clicked: nothing changes', () => {
    it('done as often as allowed, before that place or behind it: today\'s words', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        expect(w.click(row(w, TOWN, 1), 'letter').ok).toBe(true);
        const before = w.words();
        for (const n of [0, 1]) expect(w.click(row(w, TOWN, n), 'letter')).toMatchObject({ ok: false, code: 'done', text: expect.stringMatching(/is done this loop \(1\/1\)$/) });
        expect(w.words()).toBe(before);
    });

    it('its needs come later in the queue', () => {
        const w = queued(QUARTERS, 'square', 'boathouse', 'notice');
        w.click(row(w, QUAY), 'notice');
        const before = w.words();
        expect(w.click(row(w, YARD), 'boathouse')).toMatchObject({ ok: false, code: 'not-reached' });
        expect(w.words()).toBe(before);
    });
});

describe('an exit of the clicked block', () => {
    it('changes where the place is left, from whichever of its regions, and asks nothing while that is still ahead', () => {
        const w = queued(QUARTERS, 'square', 'boathouse');
        expect(w.clickExit(row(w, TOWN), 'square', exit(w, 'square', 'ferry'))).toBe(true);
        expect([w.asked, w.words(), w.play()]).toEqual([0, '>square go_town_quay >ferry', null]);
    });

    it('the exit it is left by already changes nothing and asks nothing, played or not', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.play();
        expect(w.clickExit(row(w, TOWN), 'square', exit(w, 'square', 'ferry'))).toBe(true);
        expect([w.asked, w.words()]).toEqual([0, '>square go_town_quay >ferry go_quay_town >square']);
    });

    it('a block without a move out gets one', () => {
        const w = queued(QUARTERS, 'square');
        w.clickExit(row(w, TOWN), 'letter', exit(w, 'letter', 'boathouse'));
        expect(w.words()).toBe('>square go_town_yard >boathouse');
    });

    it('a grey block: it is left from its own place, by its paid move, also when the way before it ends where the exit leads; so it stays grey', () => {
        const w = queued(TIDE, 'noon', 'ask_secretary', 'noon');
        w.clickExit(row(w, 'the quay'), 'noon', exit(w, 'noon', 'yard_no'));
        w.go('noon');
        const grey = w.rows().find((r) => r.block.region === 'the upper town');
        expect(grey.grey).toBe("doesn't fit");
        w.clickExit(grey, 'ask_secretary', exit(w, 'ask_secretary', 'watch_warned'));
        expect(w.words()).toBe('>noon go_quay_yard >yard_no go_yard_quay >noon go_town_quay* >watch_warned*');
    });

    it('a grey block whose exit was changed fits again: its paid move is played and costs its mana', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.clickExit(row(w, TOWN), 'square', exit(w, 'square', 'go_yard_town'));
        w.go('square');
        const grey = w.rows().find((r) => r.block.region === QUAY);
        expect(grey.grey).toBe("doesn't fit");
        w.clickExit(grey, 'notice', exit(w, 'notice', 'boathouse'));
        w.clickExit(row(w, TOWN), 'square', exit(w, 'square', 'ferry'));
        expect(w.words()).toBe('>square go_town_quay >ferry go_yard_town* >square* go_quay_yard >boathouse');
        w.play(() => w.ls.currentActionIndex >= 5);
        const before = w.gs.currentMana;
        w.play(() => w.ls.currentActionIndex >= 6);
        expect(w.gs.currentMana).toBeLessThan(before);
    });

    it('a way out of a room that is none of the game\'s places is paid for by the queue before it', () => {
        const w = queued(TIDE, 'noon', 'ask_secretary'), path = w.gs.getPath();
        expect(w.ls.movesBefore('noon', path, 'Menu')).toEqual(w.ls.movesBefore('noon', path));
        expect([w.ls.movesBefore('noon', path, 'ask_secretary').length, w.ls.movesBefore('noon', path, 'noon').length]).toEqual([1, 0]);
    });

    it('a move already made: the player is asked; No changes nothing, Yes starts a new loop', () => {
        for (const yes of [false, true]) {
            const w = queued(QUARTERS, 'square', 'ferry', 'square');
            w.yes = yes;
            w.play(() => w.ls.currentActionIndex >= 3);
            const before = w.words();
            w.clickExit(row(w, TOWN), 'letter', exit(w, 'letter', 'boathouse'));
            expect([w.asked, w.loops, w.words()]).toEqual([1, yes ? 1 : 0, yes ? '>square go_town_yard >boathouse go_quay_town* >square*' : before]);
        }
    });

    it('the queue is changed by something else while the question is open: the move asked about is changed, wherever it stands now', () => {
        const w = queued(QUARTERS, 'square', 'ferry', 'square');
        w.click(row(w, TOWN), 'letter');
        w.play(() => w.ls.currentActionIndex >= 4);
        w.whileAsked = () => w.gs.removePathEntry(1);
        w.clickExit(row(w, TOWN), 'letter', exit(w, 'letter', 'boathouse'));
        expect([w.asked, w.words()]).toEqual([1, '>square go_town_yard >boathouse go_quay_town* >square*']);
    });
});

describe('random queues', () => {
    const rnd = (seed) => { let s = seed; return (n) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >> 8) % n; }; };
    /** The exits out of the place of the regions `here`, to a room of the game. */
    const outOf = (w, here) => here.flatMap((part) => w.exitsOf(part).filter((e) => !here.includes(e.connected_region) && w.rt.nodeIndex(e.connected_region) !== undefined).map((e) => ({ ...e, part })));
    /** Where the visit of the row `r` begins in `path`, and the first entry of its way out (-1: none). */
    const visit = (w, r, path) => {
        const enter = path.flatMap((e, i) => (e.type === 'regionMove' && w.ls.levels().keyOf(e.destinationRegion) === r.block.region ? [i] : []))[r.block.instance - 1];
        return { enter, out: path.findIndex((e, i) => i > enter && (e.type === 'regionMove' || e.params?.exit)) };
    };
    /** The same queue for the same `k`: real exits, actions, and played as far as `mode` says. */
    const build = (doc, k, partly) => {
        const pick = rnd(k + 1);
        const w = queueWorld(doc, { pool: 60 });
        w.go(w.rt.model.nodes[w.rt.model.startIndex].id);
        for (let i = 4 + pick(6); i > 0; i -= 1) {
            const here = w.placeOf(w.gs.getLastRegionInPath());
            const acts = here.filter((r) => w.rt.node(r)?.location);
            if (pick(2) && acts.length) w.act(acts[pick(acts.length)]);
            const to = outOf(w, here).map((e) => e.connected_region);
            if (to.length) w.go(to[pick(to.length)]);
        }
        if (partly) { const n = 1 + pick(w.gs.getPath().length); w.play(() => w.ls.currentActionIndex >= n); }
        return { w, pick };
    };

    it.each([['one place', MONDAY], ['three places', QUARTERS], ['three places, more actions', TIDE]])('⛓ %s: an action stands in the clicked block, and the queue stops neither at it nor at the move behind it when it did not before', (_n, doc) => {
        let added = 0;
        for (const partly of [false, true]) for (let k = 0; k < 120; k += 1) {
            const { w, pick } = build(doc, k, partly);
            const rows = w.rows().flatMap((r) => w.placeOf(r.region).filter((id) => w.rt.node(id)?.location).map((id) => ({ r, id })));
            if (!rows.length || w.loops) continue;
            const { r, id } = rows[pick(rows.length)];
            const old = new Set(w.gs.getPath());
            const before = w.words();
            const acts = (p) => p.filter((e) => e.params?.nodeId === id && e.actionName === 'act').length;
            const had = acts(w.gs.getPath());
            const answer = w.click(r, id);
            expect(w.routes, before).toBe(0);
            if (!answer.ok) { expect(w.words(), before).toBe(before); continue; }
            added += 1;
            const path = w.gs.getPath();
            const why = `${before} | ${id} in ${r.block.region}#${r.block.instance} | ${w.words()}`;
            expect(acts(path), why).toBe(had + 1);
            expect(path.length, why).toBeLessThanOrEqual(old.size + 2);
            const { enter, out } = visit(w, r, path);
            const mine = path.findLastIndex((e, i) => i > enter && (out < 0 || i < out) && e.params?.nodeId === id);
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

    it.each([['three places', QUARTERS], ['three places, more actions', TIDE]])('⛓ %s: an exit clicked in a block changes where that visit leaves, and nothing before that', (_n, doc) => {
        let changed = 0;
        for (let k = 0; k < 120; k += 1) {
            const { w, pick } = build(doc, k, false);
            const rows = w.rows().filter((r) => !r.begins);
            const r = rows[pick(rows.length)];
            const ways = outOf(w, w.placeOf(r.region));
            const to = ways[pick(ways.length)];
            const path = [...w.gs.getPath()];
            const { out } = visit(w, r, path);
            const before = w.words();
            expect(w.clickExit(r, to.part, to.name), before).toBe(true);
            const why = `${before} | ${r.block.region}#${r.block.instance} to ${to.connected_region} | ${w.words()}`;
            const now = w.gs.getPath(), stays = out < 0 ? path.length : out;
            expect(now.slice(0, stays), why).toEqual(path.slice(0, stays));
            expect(now.slice(stays).find((e) => e.type === 'regionMove')?.destinationRegion, why).toBe(to.connected_region);
            changed += w.words() !== before;
        }
        expect(changed).toBeGreaterThan(10);
    });
});

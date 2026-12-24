/**
 * nes-maze-rom S24 (⚖ the maintainer 2026-12-24 92923d60): with Loop mode off, in a maze whose steps cost mana, a check reached by hand
 * with the last mana is lost away from the start room, in the NES view as in the JS view. It can be collected on a later visit: the
 * NES game restarts, or a STAY on the check's exit takes the step back. In the start room, and in Loop mode, it is given.
 *
 * Every row plays the same keys in both views (`loopModeRig.testkit.js`) and compares what is paid, told and where it ends.
 *
 * Mutants, each red here: no restart; the check told, on a tile, over a line or on an exit; lost in the start room too; lost in Loop
 * mode too, by hand or by a walk; `_ownNewLoop` of an older loop; a restart with a new host, which forgets what was given; a held key
 * that goes on after the restart, or that is down in a state saved before it; every check of the report lost, not the step's own.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { WAYS } from '../nesRom/refusedExit.testkit.js';
import { closeRigs, cross, makeRig, onExit, opens, opensAcross, rooms, seq, way, withMana } from './loopModeRig.testkit.js';

afterEach(closeRigs);

const away = withMana(rooms({ at: 'D' })), awayOnExit = structuredClone(away), dear = structuredClone(away), two = structuredClone(away);
const itemsOfD = (rules) => rules.preset_sidecars['1'].D.playable_payload.items;
Object.assign(itemsOfD(awayOnExit)[0], { x: 8, y: 2 });
Object.assign(itemsOfD(dear)[0], { x: 2, y: 2 });
// a second check in D, two cells on
itemsOfD(two).push({ x: 5, y: 1, id: 'Gem', locationName: 'Second in D' });
two.regions['1'].D.locations.push({ name: 'Second in D', id: 2, item: { name: 'Gem', player: 1 } });
two.itempool_counts['1'].Gem = 2;

/** The name of the part a new loop's move leaves differs between the views (a debug line only). */
const lines = (R) => R.log.map((l) => l.replace(/^MOVE \w+>(\w+) reset$/, 'MOVE >$1 reset'));
const TOLD = /^(CHECK|OPEN|AGAIN)/;

/** Visits to `room`, each `[keys, pool]`, with Loop mode off, in both views: `[[visit, ...], ...]`. */
async function visits(rules, room, list, { start = 'A', check = null } = {}) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const R = await makeRig(rules, { view, start }), seen = [];
        for (const [keys, pool] of list) {
            await R.enter(room);
            expect(R.gs.isLoopModeActive).toBe(false);
            R.setMana(pool);
            for (const k of keys) await R.key(k);
            await R.run(2500);
            const all = lines(R);
            seen.push({ way: all.filter((l) => !TOLD.test(l)), told: all.filter((l) => TOLD.test(l)).sort(), at: R.where(), app: R.gs.getCurrentRegion(), mana: R.gs.currentMana, loops: R.gs.loopResetCount, given: [...R.snap.checkedLocations].sort() });
            if (view === 'nes' && check) expect(R.session().host.locChecked(R.session().tables.locationId.get(check))).toBe(R.snap.checkedLocations.includes(check) ? 1 : 0);
        }
        expect(R.errors).toEqual([]);
        out.push(seen);
        R.close();
    }
    return out;
}
const POOL = 1e6, NEE = seq('N E E');

describe('Loop mode off, by hand: the last mana goes on the step onto a check', () => {
    it.each([
        ['an ordinary tile', away, 'D', NEE, 17 * 2 + 5, 'Spot in D', {}],
        ['on an exit: the exit is not taken either', awayOnExit, 'D', seq('E E E E E E E'), 17 * 6 + 5, 'Spot in D', {}],
        ['over a line inside the start level', cross, 'A', seq('S S E E E E'), 7 * 5 + 5, 'Spot in B', {}],
        ['over a line in another level', cross, 'A', seq('S S E E E E'), 7 * 5 + 5, 'Spot in B', { start: 'Out' }],
    ])('%s: lost, and collected on the next visit, told once', async (_n, rules, room, keys, pool, check, opts) => {
        const [js, nes] = await visits(rules, room, [[keys, pool], [keys, POOL], [keys, POOL]], { ...opts, check });
        expect(nes).toEqual(js);
        expect(js.map((v) => [v.loops, v.told, v.given])).toEqual([[1, [], []], [1, [`CHECK ${check}`], [check]], [1, [], [check]]]);
        expect(js[0].way.filter((l) => l.startsWith('MOVE'))).toEqual([`MOVE >${opts.start ?? 'A'} reset`]);
    }, 60000);
    it.each([['an opening, a push, a check and an exit in one step', opens, WAYS[0]], ['the same in a step over a line', opensAcross, WAYS[1]]])('%s: what it opens is told, the check is not', async (_n, rules, w) => {
        const keys = way(w), all = await visits(rules, 'A', [[keys, POOL]], { start: 'Out' });
        const pool = all[0][0].way.filter((l) => l.startsWith('PAY')).reduce((n, l) => n + Number(l.split(' ')[1]), 0);
        const [js, nes] = await visits(rules, 'A', [[keys, pool], [keys, POOL], [keys, POOL]], { start: 'Out' });
        // with Loop mode off the JS view tells a crossing that also stands on an exit after its mana, the ROM before it
        const noCross = (list) => list.map((v) => ({ ...v, way: v.way.filter((l) => l !== 'MOVE A>B') }));
        expect(noCross(nes)).toEqual(noCross(js));
        expect([js[0].loops, js[0].told.some((l) => l.startsWith('OPEN')), js[0].told.some((l) => l.startsWith('CHECK'))]).toEqual([1, true, false]);
        expect(js[1].told.some((l) => l.startsWith('CHECK'))).toBe(true);
    }, 60000);
    it('in the start room it is given', async () => {
        const [js, nes] = await visits(withMana(rooms()), 'A', [[NEE, 7 * 2 + 5], [NEE, POOL]], { check: 'Spot in A' });
        expect(nes).toEqual(js);
        expect(js.map((v) => v.told)).toEqual([['CHECK Spot in A'], []]);
    });
    it('dearer than the full pool: lost at each visit', async () => {
        const [js, nes] = await visits(dear, 'D', [[['E'], 10], [['E'], 10], [['E'], 10], [['E'], 12]], { check: 'Spot in D' });
        expect(nes).toEqual(js);
        expect(js.map((v) => [v.loops, v.given])).toEqual([[1, []], [2, []], [3, []], [3, ['Spot in D']]]);
    });
    it('the check given earlier in that room, and its item, are still the ROM\'s after the restart', async () => {
        const R = await makeRig(two, { view: 'nes' });
        await R.enter('D');
        R.setMana(17 * 3 + 11 + 5); // the first check, two tiles on, and the last mana on the second
        for (const k of seq('N E E E E')) await R.key(k);
        await R.run(2500);
        const s = R.session(), { header } = s;
        /** Which of the two the ROM has as given: made on this console, or known from the app. */
        const bits = () => ['Spot in D', 'Second in D'].map((n) => {
            const i = s.tables.locationId.get(n) - 1, known = s.emu.readMem(header.mailbox_space, header.mailbox_offset + header.off_loc_known + (i >> 3));
            return s.host.locChecked(i + 1) | ((known >> (i & 7)) & 1);
        });
        expect([R.gs.loopResetCount, s.resets, R.snap.checkedLocations, bits(), s.itemCounts()]).toEqual([1, 1, ['Spot in D'], [1, 0], { done: 1, total: 1 }]);
        await R.enter('D');
        R.setMana(POOL);
        for (const k of seq('N E E E E')) await R.key(k);
        await R.run(500);
        expect([R.log.filter((l) => TOLD.test(l)), bits(), s.itemCounts()]).toEqual([['CHECK Second in D'], [1, 1], { done: 2, total: 2 }]);
        // the third step is onto the check given earlier: a tile's price (17, or a little less with the XP), not a check's (11)
        expect(R.log.filter((l) => l.startsWith('PAY')).map((l) => Number(l.split(' ')[1]) > 15)).toEqual([true, true, true, true, false]);
    });
});

describe('the ROM steps on in the frame that acks a crossing: one report holds the checks of both steps', () => {
    // the cell beside the check over the line gets a second check, for the chest there
    const beside = structuredClone(cross), level = beside.preset_sidecars['1'].A.playable_payload;
    level.obstacles = level.obstacles.filter((o) => o.id !== 'chest');
    level.items.push({ x: 5, y: 2, id: 'Key', locationName: 'Second in B' });
    beside.regions['1'].B.locations.push({ name: 'Second in B', id: 2, item: { name: 'Key', player: 1 } });
    beside.itempool_counts['1'].Key = 2;
    const event = (key) => ({ key, preventDefault() {}, stopPropagation() {} });
    /** East over the line onto the first check, and north onto the second in the frame of the ack, with `pool` for the two. */
    async function twoSteps(pool, before = async () => {}) {
        const R = await makeRig(beside, { view: 'nes' });
        await R.enter('A');
        R.setMana(POOL);
        await before(R);
        for (const k of seq('S S E E E')) await R.key(k);
        R.setMana(pool);
        R.log.length = 0;
        R.p._handleKeydown(event('ArrowRight'));
        for (let i = 0; i < 20 && !R.log.some((l) => l.startsWith('MOVE')); i++) await R.run(16);
        R.p._handleKeydown(event('ArrowUp')); // the ROM reads it with the answer
        expect(R.log).toEqual(['PAY 11 xp B', 'MOVE A>B']);
        await R.run(16);
        const frame = lines(R).slice(2);
        for (const k of ['ArrowRight', 'ArrowUp']) R.p._nesView.handleKey(event(k), false);
        await R.run(2500);
        return [R, frame];
    }
    const BOTH = ['CHECK Second in B', 'CHECK Spot in B'];
    it('the second step takes the last mana: only its check is lost, and is collected on a later visit', async () => {
        const [R, frame] = await twoSteps(11 + 5), s = R.session();
        expect(frame).toEqual(['PAY 11 xp B', 'NEW LOOP', 'MOVE >A reset', 'CHECK Spot in B']);
        expect([R.snap.checkedLocations, R.snap.inventory, s.resets, s.itemCounts(), R.gs.loopResetCount]).toEqual([['Spot in B'], { Key: 1 }, 1, { done: 1, total: 1 }, 1]);
        await R.enter('A');
        R.setMana(POOL);
        for (const k of seq('S S E E E E N')) await R.key(k);
        await R.run(500);
        expect(R.log.filter((l) => TOLD.test(l))).toEqual(['CHECK Second in B']);
        expect([R.snap.inventory, s.resets, s.itemCounts()]).toEqual([{ Key: 2 }, 1, { done: 2, total: 2 }]);
    });
    it('with enough mana both are given', async () => {
        const [R, frame] = await twoSteps(POOL);
        expect([frame, R.session().resets, R.where()]).toEqual([['PAY 11 xp B', ...BOTH], 0, 'B 5,2']);
    });
    it('in Loop mode, by hand, both are given, with the last mana too', async () => {
        const [R, frame] = await twoSteps(11 + 5, async (r) => { r.queue([['A', 'B'], ['B', 'Out']], 'manual'); await r.run(400); });
        expect([frame.filter((l) => TOLD.test(l)), frame.includes('NEW LOOP'), R.session().resets, R.snap.checkedLocations.length]).toEqual([BOTH, true, 0, 2]);
    });
});

describe('Loop mode on: the check is given', () => {
    const PATH = [['A', 'B'], ['B', 'D'], { check: 'Spot in D', in: 'D' }];
    const KEYS = seq('E E E E E E E E E E E E E E W W W W W N'); // D is entered at its exit back to B
    /** The pool that ends on the check, from a walk that has enough. */
    async function poolOf(play) {
        const R = await makeRig(away, { view: 'js' });
        await R.enter('A');
        await play(R, POOL);
        const at = R.log.findIndex((l) => l.startsWith('CHECK')), sum = R.log.slice(0, at).filter((l) => l.startsWith('PAY')).reduce((n, l) => n + Number(l.split(' ')[1]), 0);
        R.close();
        expect(at).toBeGreaterThan(0);
        return sum - 2;
    }
    const byHand = async (R, mana) => { R.queue(PATH, 'manual', { mana }); await R.run(400); for (const k of KEYS) await R.key(k); await R.run(1500); };
    const byBot = async (R, mana) => { R.queue(PATH, 'bot', { mana }); await R.run(9000); };
    it.each([['by hand', byHand], ['by a Bot block', byBot]])('%s', async (_n, play) => {
        const mana = await poolOf(play), out = [];
        for (const view of ['js', 'nes']) {
            const R = await makeRig(away, { view });
            await R.enter('A');
            await play(R, mana);
            out.push([R.gs.loopResetCount > 0, R.snap.checkedLocations, R.log.filter((l) => l.startsWith('CHECK'))]);
            if (view === 'nes') expect(R.session().resets).toBe(0);
            R.close();
        }
        expect(out[0].slice(0, 2)).toEqual([true, ['Spot in D']]);
        expect(out[1]).toEqual(out[0]);
    }, 60000);
    it('also after a loop that the panel began itself, with Loop mode off', async () => {
        const mana = await poolOf(byHand);
        const R = await makeRig(away, { view: 'nes' });
        await R.enter('D');
        R.setMana(17 + 5);
        await R.key('E');
        await R.key('E');
        await R.run(1500);
        expect([R.gs.loopResetCount, R.p._ownNewLoop]).toEqual([1, true]);
        await R.enter('A');
        await byHand(R, mana);
        expect([R.gs.loopResetCount, R.snap.checkedLocations]).toEqual([2, ['Spot in D']]);
    }, 60000);
});

describe('the NES game restarts', () => {
    const start = async (rules = away) => { const R = await makeRig(rules, { view: 'nes' }); await R.enter('D'); R.setMana(17 * 2 + 5); return R; };
    it('a state saved before the step and loaded after it: the player is beside the check again, and gets it', async () => {
        const R = await start();
        for (const k of seq('N E')) await R.key(k);
        const s = R.session(), saved = s.saveState();
        await R.key('E');
        await R.run(2500);
        expect([s.resets, R.where(), R.snap.checkedLocations]).toEqual([1, 'A 1,2', []]);
        expect(s.loadState(saved)).toBe(true);
        await R.run(500);
        expect([R.where(), R.gs.getCurrentRegion()]).toEqual(['D 2,1', 'D']);
        R.setMana(POOL);
        await R.key('E');
        expect([R.where(), R.snap.checkedLocations]).toEqual(['D 3,1', ['Spot in D']]);
    });
    it.each([['the keyboard repeats it', true], ['another key ends its repeats', false]])('a key held over it does nothing until it is pressed again: %s', async (_n, repeats) => {
        const R = await start(), e = { key: 'ArrowRight', preventDefault() {}, stopPropagation() {} };
        for (const k of seq('N E')) await R.key(k);
        for (let i = 0; i < 60; i++) { if (!i || repeats) R.p._handleKeydown(e); await R.run(50); }
        expect([R.session().resets, R.where()]).toEqual([1, 'A 1,2']);
        await R.key('S'); // another key sends the whole pad again
        expect(R.where()).toBe('A 1,3');
        R.p._nesView.handleKey(e, false);
        await R.run(60);
        await R.key('E');
        expect(R.where()).toBe('A 2,3');
    });
});

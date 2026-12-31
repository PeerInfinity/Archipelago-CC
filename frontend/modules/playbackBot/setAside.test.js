/** What Discovery put aside, and the looks it takes at the rest (`setAside.js`). The bot itself: `carryOn.test.js`. */
import { describe, expect, it } from 'vitest';
import { planDiscoveryGoal } from './discoveryPlanner.js';
import { SetAside, asideWords, looksAt } from './setAside.js';

const place = (name, state) => ({ kind: 'location', region: 'A', name, from: 'A', why: 'w', state });
const exit = (name, state, region = 'A') => ({ kind: 'exit', region, name, from: 'A', why: 'w', state });

describe('what is put aside', () => {
    it('a thing comes back in a state it was not tried in, and never twice in one, also when an old state returns', () => {
        const aside = new SetAside();
        aside.put(place('p', '1'));
        aside.put(place('p', '2'));
        aside.put(exit('e', '1'));
        expect([aside.placeWaits('p'), aside.placeWaits('p', '1'), aside.placeWaits('p', '2'), aside.placeWaits('p', '3'), aside.placeWaits('q')]).toEqual([true, true, true, false, false]);
        expect([aside.exitWaits('A', 'e'), aside.exitWaits('A', 'e', '1'), aside.exitWaits('A', 'e', '2'), aside.exitWaits('B', 'e')]).toEqual([true, true, false, false]);
    });
    it('an exit only passed stays aside for the run, whatever comes after', () => {
        const aside = new SetAside();
        aside.put(exit('e', null));
        aside.put(exit('e', '1'));
        expect(aside.exitWaits('A', 'e', '2')).toBe(true);
    });
    it('taken after all: a way again, but still in the list, which is a copy', () => {
        const aside = new SetAside();
        aside.put(exit('e', null));
        aside.exitTaken('A', 'e', '1');
        aside.list()[0].name = 'x';
        expect([aside.isEmpty(), aside.exitCount(), aside.exitWaits('A', 'e'), aside.list()]).toEqual([true, 0, false, [exit('e', null)]]);
        aside.clear();
        expect(aside.list()).toEqual([]);
    });
    it.each([['a state', '1'], ['the whole run', null]])('put aside again for %s after it was taken: it stays so, taken or not', (_n, state) => {
        const aside = new SetAside(), take = (now) => { aside.exitTaken('A', 'e', now); return aside.exitWaits('A', 'e'); };
        aside.put(exit('e', state));
        expect(take('1')).toBe(false); // the first time it is a way again
        aside.put(exit('e', state));
        expect([take('1'), take('1')]).toEqual([true, true]);
        expect(take('2')).toBe(state === null); // a new state: free again, but not one for the whole run
        aside.clear();
        aside.put(exit('e', state));
        expect(take('1')).toBe(false);
    });
    it('only passed, taken, refused, taken, only passed again: it stays', () => {
        const aside = new SetAside();
        for (const state of [null, '1', null]) { aside.exitTaken('A', 'e', '1'); aside.put(exit('e', state)); }
        aside.exitTaken('A', 'e', '1');
        expect(aside.exitWaits('A', 'e', '2')).toBe(true);
    });
    it('put aside again in another state after it was taken: free again there, and the states tried before still count', () => {
        const aside = new SetAside();
        aside.put(exit('e', '1'));
        aside.exitTaken('A', 'e', '1');
        aside.put(exit('e', '2'));
        expect([aside.exitWaits('A', 'e', '1'), aside.exitWaits('A', 'e', '2'), aside.exitWaits('A', 'e', '3')]).toEqual([true, true, false]);
        aside.exitTaken('A', 'e', '2');
        expect(aside.exitWaits('A', 'e')).toBe(false);
    });
});

/** A (here) → B, found · A → ???; places p and q in A. */
const view = (more = {}) => ({
    here: 'A', exitsOf: (r) => (r === 'A' ? [{ name: 'known', to: 'B', discovered: true, accessible: true }, { name: 'new', to: null, discovered: true, accessible: true }] : []),
    locationsOf: (r) => (r === 'A' ? ['p', 'q'] : []), isLocationDiscovered: () => true, isLocationCheckable: () => true, isTaken: () => false, ...more,
});
const goals = (v, aside, now = { placeState: '2', exitState: '2' }) => looksAt(v, aside, now).map((l) => { const g = planDiscoveryGoal(l.view); return g.locationName ?? g.exitName ?? g.kind; });

describe('the looks', () => {
    it('nothing put aside: one look, at the very view, and from the start too', () => {
        const v = view();
        expect(looksAt(v, new SetAside(), {})).toEqual([{ view: v, fromStart: true }]);
        expect(looksAt(v, new SetAside(), {})[0].view).toBe(v);
    });
    it('the exit into an unknown region, then the changed place, then the exit into a known one', () => {
        const aside = new SetAside(), none = { isLocationCheckable: (n) => n === 'p' };
        aside.put(place('p', '1'));
        expect(goals(view(none), aside)).toEqual(['new', 'p', 'new', 'p']);
        const taken = { ...none, isTaken: (_r, e) => e === 'new' };
        expect(goals(view(taken), aside)).toEqual(['stop', 'p', 'known', 'p']);
        expect(goals(view(taken), aside, { placeState: '1', exitState: '1' })).toEqual(['stop', 'stop', 'known', 'known']);
        expect(looksAt(view(), aside, {}).map((l) => l.fromStart)).toEqual([false, true, true, true]);
    });
    it('an exit into a part known only by its level is new, as one into an unknown region', () => {
        const aside = new SetAside(), exits = (byLevel) => () => [{ name: 'part', to: 'B', discovered: true, accessible: true, byLevel }];
        aside.put(place('p', '1'));
        const only = { isLocationCheckable: (n) => n === 'p' };
        expect(goals(view({ ...only, exitsOf: exits(true) }), aside)).toEqual(['part', 'p', 'part', 'p']);
        expect(goals(view({ ...only, exitsOf: exits(false) }), aside)).toEqual(['stop', 'p', 'part', 'p']);
    });
    it('an exit put aside comes back only in the last look, and is no way until then', () => {
        const aside = new SetAside();
        aside.put(exit('known', '1'));
        const behind = view({ isTaken: (_r, e) => e === 'new', locationsOf: (r) => (r === 'B' ? ['p'] : []) });
        expect(goals(behind, aside)).toEqual(['stop', 'stop', 'stop', 'p']);
        expect(goals(behind, aside, { placeState: '3', exitState: '1' })).toEqual(['stop', 'stop', 'stop', 'stop']);
    });
    it('an exit into a known region is a way in every look', () => {
        const aside = new SetAside();
        aside.put(place('q', '1'));
        expect(goals(view({ locationsOf: (r) => (r === 'B' ? ['p'] : []) }), aside)).toEqual(['p', 'p', 'p', 'p']);
    });
});

it.each([[[], 0, ''], [['A'], 0, '; put aside: A'], [['A', 'B'], 0, '; put aside: A and B'], [[], 1, '; put aside: 1 exit'], [[], 5, '; put aside: 5 exits'],
    [['A'], 5, '; put aside: A and 5 exits'], [['A', 'B'], 1, '; put aside: A, B and 1 exit']])('the last line: %j and %i', (places, exits, words) => {
    expect(asideWords(places, exits)).toBe(words);
});

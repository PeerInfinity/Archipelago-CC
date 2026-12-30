/**
 * N4b — a region's first ENTRY explores it fully, and (N4c) the next queued action of a region (`noiz2saFirstEntry.js`):
 * how many explores a full explore is, the once-per-region entry watcher, and which queued action comes next.
 */
import { describe, expect, it } from 'vitest';

import { patchedEntry } from '../gameState/pathEntry.js';
import { addedAt, exploresToFullyExplore, createFirstEntryWatcher, queuedNextFrom } from './noiz2saFirstEntry.js';

describe('exploresToFullyExplore', () => {
    it('one explore per location and per exit (each explore discovers one undiscovered item)', () => {
        expect(exploresToFullyExplore({ locations: [{}], exits: [{}, {}] })).toBe(3);
        expect(exploresToFullyExplore({ locations: [{}] })).toBe(1);
        expect(exploresToFullyExplore(undefined)).toBe(0);
    });
});

describe('the first-entry watcher', () => {
    it('true on a region\'s first entry only; a reset (a rules load) starts over', () => {
        const w = createFirstEntryWatcher();
        expect(w.enter('a')).toBe(true);
        expect(w.enter('a')).toBe(false);
        expect(w.enter('b')).toBe(true);
        expect(w.entered()).toEqual(['a', 'b']);
        w.reset();
        expect(w.entered()).toEqual([]);
        expect(w.enter('a')).toBe(true);
        expect(w.enter('')).toBe(false);
        expect(w.enter(null)).toBe(false);
    });
});

describe('queuedNextFrom (N4c)', () => {
    const mv = (s, d, e) => ({ type: 'regionMove', sourceRegion: s, destinationRegion: d, exitUsed: e });
    const ck = (r, l = `${r}__clear`) => ({ type: 'locationCheck', sourceRegion: r, locationName: l });
    const queue = [mv('Menu', 'A', 'm'), ck('A'), mv('A', 'B', 'ab'), mv('B', 'C', 'bc')];
    it('off the Loops queue there is none, whatever entries are left', () => {
        expect(queuedNextFrom(queue, 2, 'A', { offQueue: true })).toBe(null);
        expect(queuedNextFrom(queue, 2, 'A', { offQueue: false })).toMatchObject({ kind: 'move', exit: 'ab' });
    });
    it('the region\'s check, or the next move leaving the region, skipping the move into it', () => {
        expect(queuedNextFrom(queue, 0, 'A')).toEqual({ kind: 'check', locationName: 'A__clear', index: 1 });
        expect(queuedNextFrom(queue, 2, 'A')).toEqual({ kind: 'move', exit: 'ab', target: 'B', index: 2 });
        expect(queuedNextFrom(queue, 2, 'B')).toEqual({ kind: 'move', exit: 'bc', target: 'C', index: 3 });
    });
    it('a completed entry, or a check of a checked location, is passed over', () => {
        const done = [mv('Menu', 'A', 'm'), { ...ck('A'), completed: true }, mv('A', 'B', 'ab')];
        expect(queuedNextFrom(done, 0, 'A')).toMatchObject({ kind: 'move', exit: 'ab' });
        expect(queuedNextFrom(queue, 0, 'A', { isChecked: (l) => l === 'A__clear' })).toMatchObject({ kind: 'move', exit: 'ab' });
    });
    it('an entry that does not fit is passed over, another region\'s in between too', () => {
        const q = [mv('Menu', 'A', 'm'), ck('B'), mv('B', 'C', 'bc'), ck('A'), mv('A', 'B', 'ab')];
        expect(queuedNextFrom(q, 1, 'A')).toBeNull();
        expect(queuedNextFrom(q, 1, 'A', { unfit: new Map([[1, 'skipped'], [2, 'skipped']]) })).toMatchObject({ kind: 'check', index: 3 });
        expect(queuedNextFrom(q, 1, 'A', { unfit: new Map([[1, 'x'], [2, 'x'], [3, 'x']]) })).toMatchObject({ kind: 'move', exit: 'ab' });
    });
    it('a check that ends the queue is the next action; none after it', () => {
        const q = [mv('Menu', 'A', 'm'), ck('A')];
        expect(queuedNextFrom(q, 0, 'A')).toMatchObject({ kind: 'check' });
        expect(queuedNextFrom(q, 0, 'A', { isChecked: () => true })).toBeNull();
    });
    it('none when the next action is another region\'s, or nothing is left', () => {
        expect(queuedNextFrom(queue, 0, 'B')).toBeNull();
        expect(queuedNextFrom([ck('B')], 0, 'A')).toBeNull();
        expect(queuedNextFrom(queue, 4, 'C')).toBeNull();
        expect(queuedNextFrom([], 0, 'A')).toBeNull();
        expect(queuedNextFrom(null, 0, 'A')).toBeNull();
    });
});

describe('addedAt: the action that was just queued', () => {
    const [a, b, paid, move] = ['a', 'b', 'paid', 'move'].map((name) => ({ name }));
    it('at the end, and in front of entries that were there', () => {
        expect(addedAt([a, b], [a, b, move])).toBe(2);
        expect(addedAt([a, b], [a, move, b])).toBe(1);
    });
    it('the action itself, not the paid way the queue put in front of it', () => {
        expect(addedAt([a, b], [a, paid, move, b])).toBe(2);
    });
    it('an entry that was only changed is not new; nothing new is -1', () => {
        expect(addedAt([a, b], [a, move, patchedEntry(b, { sourceInstance: 2 })])).toBe(1);
        expect(addedAt([a, b], [a, patchedEntry(b, { sourceInstance: 2 })])).toBe(-1);
        expect(addedAt([], [])).toBe(-1);
    });
});

/**
 * **`session.rebase`: THE SAME EDITS ON ANOTHER STARTING RECORD** (lab-maze-wrong-room), against a toy substrate: a row of
 * letters. `set` writes one, and nothing may be written onto a `#`.
 *
 * ⛔ MUTANTS: the base kept (UNDO goes back to the old record); a refusal that leaves something written; an edit that
 * changes nothing dropped; the redo list kept although it no longer fits, or walked from its start; `redo` putting an
 * equal op in place of the same one; the press not asked.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, group } from './editCore.js';

const toy = {
    name: 'letters',
    apply: (record, op) => (record[op.at] === '#' || record[op.at] === undefined
        ? { ok: false, reason: 'wall', description: `letters: ${op.at} can't be written` }
        : { ok: true, op: { ...op }, record: record.slice(0, op.at) + op.to + record.slice(op.at + 1), description: 'set' }),
    equal: (a, b) => a === b,
    pressRefusal: (before, after) => (after.includes('xx') ? { reason: 'press', description: 'letters: no two x' } : null),
};
const set = (at, to) => ({ op: 'set', at, to });
const open = (base, ...ops) => {
    const s = createEditSession(toy, base, { base: { kind: 'toy' } });
    for (const op of ops) expect(s.apply(op)).toMatchObject({ applied: true });
    return s;
};
const stateOf = (s) => ({ base: s.baseRecord(), record: s.record(), ops: s.ops(), redo: s.redoCount(), cert: s.certified });

describe('session.rebase', () => {
    it('the edits stand on the new record, and UNDO and REDO work on it', () => {
        const s = open('....', set(0, 'a'), group('two', [set(1, 'b'), set(2, 'c')]));
        const ops = s.ops();
        expect(s.rebase('...z')).toEqual({ ok: true, changed: true, redoDropped: false });
        expect(s.record()).toBe('abcz');
        expect(s.ops().every((op, i) => op === ops[i])).toBe(true);
        s.undo();
        expect(s.record()).toBe('a..z');
        s.undo();
        expect(s.record()).toBe('...z');
        s.redo();
        s.redo();
        expect(s.record()).toBe('abcz');
        expect(s.ops().every((op, i) => op === ops[i])).toBe(true);
    });

    it('the payload keeps its base tag, and the session is the same object', () => {
        const s = open('...', set(0, 'a'));
        const { base } = s.payload();
        s.rebase('..z');
        expect(s.payload()).toEqual({ base, edits: s.ops(), certified: null });
        expect(s.payload().base).toBe(base);
    });

    it.each([
        ['an edit that does not fit', '.#.', 'wall'],
        ['a member of a group that does not fit', '..#', 'wall'],
        ['a press that is refused on it', 'x..', 'press'],
    ])('%s: refused with its reason, and nothing moved', (what, next, reason) => {
        const s = open('...', set(1, 'x'), group('g', [set(2, 'c')]), set(1, 'y'), set(2, 'd'));
        s.undo();
        s.setCertified(true);
        const before = stateOf(s);
        const res = s.rebase(next);
        expect(res).toMatchObject({ ok: false, changed: false, reason });
        expect(res.description).not.toBe('');
        expect(stateOf(s)).toEqual(before);
        expect(s.ops()).toBe(before.ops);
        s.redo();
        expect(s.record()).toBe('.yd');
    });

    it('an edit that changes nothing on the new record is kept, and counts again on the old one', () => {
        const s = open('...', set(0, 'a'));
        s.rebase('a..');
        expect(s.ops()).toHaveLength(1);
        s.rebase('...');
        expect(s.record()).toBe('a..');
    });

    it('the redo list goes when one of its edits no longer fits, and is walked in the order REDO takes it', () => {
        const s = open('....', set(0, 'a'), set(1, 'b'), set(2, 'c'));
        s.undo();
        s.undo();
        expect(s.rebase('..#.')).toMatchObject({ ok: true, redoDropped: true });
        expect([s.record(), s.redoCount(), s.redo()]).toEqual(['a.#.', 0, false]);
        // ⛓ `b` closes place 1, then `x` beside it is allowed only because `b` came first
        const t = open('....', set(1, 'b'), set(0, 'x'));
        t.undo();
        t.undo();
        expect(t.rebase('.x..')).toMatchObject({ ok: true, redoDropped: false });
        t.redo();
        t.redo();
        expect(t.record()).toBe('xb..');
    });

    it('the same record and the same edits: nothing is written', () => {
        const s = open('...', set(0, 'a'), set(1, 'b'));
        s.undo();
        s.setCertified(true);
        const before = stateOf(s);
        expect(s.rebase('...')).toEqual({ ok: true, changed: false });
        expect(stateOf(s)).toEqual(before);
    });

    it('rewritten edits replace the old ones, in both lists, as the objects they are', () => {
        const s = open('...', set(0, 'a'), set(1, 'b'));
        s.undo();
        const [ops, undone] = [[set(0, 'A')], [set(1, 'B')]];
        s.rebase('...', { ops, undone });
        expect(s.record()).toBe('A..');
        s.redo();
        expect(s.record()).toBe('AB.');
        expect([s.ops()[0] === ops[0], s.ops()[1] === undone[0]]).toEqual([true, true]);
    });

    it('a verdict stands only while the record it was about does', () => {
        const s = open('...', set(0, 'a'));
        s.setCertified(true);
        s.rebase('b..');
        expect([s.record(), s.certified]).toEqual(['a..', true]);
        s.rebase('b.z');
        expect(s.certified).toBe(null);
    });
});

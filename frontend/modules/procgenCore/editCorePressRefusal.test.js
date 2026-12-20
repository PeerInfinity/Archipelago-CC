/**
 * ⛓ lab-maze-pull-edits — `pressRefusal`, the adapter's optional answer about a FINISHED press, and `createEditSession`'s
 * `edits`, against a toy. Every row names its MUTANT.
 */
import { describe, expect, it } from 'vitest';

import {
    ADAPTER_OPTIONAL_MEMBERS, EditCoreError, applyOne, assertAdapter, assertAdapterBehaviour, createEditSession, foldEdits, group,
} from './editCore.js';

/** The record is a list of words; `say` appends one, `drop` takes the last off, `same` changes nothing. */
const toy = (extra = {}) => Object.freeze({
    name: 'toyPress',
    apply: (r, op) => {
        if (op.op === 'say') return { ok: true, op: { ...op, resolved: true }, description: `said ${op.word}`, record: [...r, op.word] };
        if (op.op === 'drop') return { ok: true, op, description: 'dropped', record: r.slice(0, -1) };
        if (op.op === 'same') return { ok: true, op, description: 'nothing', record: [...r] };
        return { ok: false, reason: 'unknown', description: `toyPress: no ${op.op}` };
    },
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    ...extra,
});
const say = (word) => ({ op: 'say', word });
const NO_BAD = (before, after) => (after.includes('bad') && !before.includes('bad') ? { reason: 'bad-word', description: 'That word is refused.' } : null);
const stateOf = (s) => JSON.stringify([s.record(), s.ops(), s.redoCount(), s.certified, s.payload()]);

describe('pressRefusal — asked once, on the finished press', () => {
    /** ⛔ MUTANT: the session never asks — the press lands: red. */
    it('refuses the press with the check\'s own reason and words, and changes nothing the session holds', () => {
        const s = createEditSession(toy({ pressRefusal: NO_BAD }), []);
        s.apply(say('a'));
        s.apply(say('b'));
        s.undo();
        s.setCertified(true);
        const was = stateOf(s);
        expect(s.apply(say('bad'))).toEqual({ ok: false, applied: false, reason: 'bad-word', description: 'That word is refused.' });
        expect(stateOf(s)).toBe(was);
        expect(s.apply(say('c')).applied).toBe(true);
    });
    /** ⛔ MUTANT: asked per member of a group (inside `applyOne`) — the count and the second half go red. */
    it('a group is asked about once, with the record before, the record after and the resolved group', () => {
        const asked = [];
        const s = createEditSession(toy({ pressRefusal: (...a) => { asked.push(a); return NO_BAD(...a); } }), ['x']);
        const through = s.apply(group('through', [say('bad'), { op: 'drop' }, say('y')]));
        expect(through.applied).toBe(true);
        expect(asked).toEqual([[['x'], ['x', 'y'], through.op]]);
        expect(through.op.ops[0].resolved).toBe(true);
        expect(s.apply(group('ends bad', [say('z'), say('bad')]))).toEqual({
            ok: false, applied: false, reason: 'bad-word', description: 'That word is refused.',
        });
        expect(s.record()).toEqual(['x', 'y']);
    });
    /** ⛔ MUTANT: the group's words dropped — the second description is the bare sentence: red. */
    it('an adapter that words its refused groups words this one too, and only groups', () => {
        const s = createEditSession(toy({ pressRefusal: NO_BAD, groupRefusalText: (r) => `${r.description} (whole group)` }), []);
        expect(s.apply(say('bad')).description).toBe('That word is refused.');
        expect(s.apply(group('g', [say('bad')])).description).toBe('That word is refused. (whole group)');
    });
    /** ⛔ MUTANT: asked before the "nothing changed" question, or about a refused op: red. */
    it('is not asked about a press that changed nothing, nor about one the adapter refused', () => {
        let n = 0;
        const s = createEditSession(toy({ pressRefusal: () => { n += 1; return null; } }), []);
        expect(s.apply({ op: 'same' })).toMatchObject({ ok: true, applied: false });
        expect(s.apply({ op: 'nope' })).toMatchObject({ ok: false, reason: 'unknown' });
        expect(n).toBe(0);
    });
    /** ⛔ MUTANT: `undefined` or a thrown error taken as "no refusal" — a silent pass: red. */
    it.each([
        ['undefined', () => undefined], ['true', () => true], ['a bare string', () => 'no'], ['no reason', () => ({ description: 'x' })],
        ['an empty sentence', () => ({ reason: 'r', description: '' })], ['a throw', () => { throw new Error('boom'); }],
    ])('a check that answers %s fails loudly by the adapter\'s name, and nothing is taken', (_, pressRefusal) => {
        const s = createEditSession(toy({ pressRefusal }), []);
        const was = stateOf(s);
        expect(() => s.apply(say('a'))).toThrow(EditCoreError);
        expect(() => s.apply(say('a'))).toThrow(/toyPress\.pressRefusal (THREW|returned)/);
        expect(stateOf(s)).toBe(was);
    });
    /** ⛔ MUTANT: asked by `applyOne` — every one of these throws or refuses: red. */
    it('undo, redo, the fold and `applyOne` never ask', () => {
        let on = false;
        const adapter = toy({ pressRefusal: () => (on ? { reason: 'r', description: 'never' } : null) });
        const s = createEditSession(adapter, []);
        s.apply(say('bad'));
        s.apply(say('b'));
        on = true;
        expect([s.undo(), s.undo(), s.redo(), s.redo()]).toEqual([true, true, true, true]);
        expect(s.record()).toEqual(['bad', 'b']);
        expect(foldEdits(adapter, [], s.ops()).record).toEqual(['bad', 'b']);
        expect(applyOne(adapter, [], say('bad')).ok).toBe(true);
    });
    /** ⛔ MUTANT: a refused press put on the op list or the redo list — the last record differs: red. */
    it('a refused press cannot come back through REDO', () => {
        const s = createEditSession(toy({ pressRefusal: NO_BAD }), []);
        for (const w of ['a', 'b', 'c']) s.apply(say(w));
        s.undo();
        expect(s.apply(say('bad')).ok).toBe(false);
        expect(s.redo()).toBe(true);
        expect(s.record()).toEqual(['a', 'b', 'c']);
        expect([s.undo(), s.undo()]).toEqual([true, true]);
        expect(s.record()).toEqual(['a']);
    });
    it('an adapter without the member behaves as before; a mis-typed one is refused by name', () => {
        expect(ADAPTER_OPTIONAL_MEMBERS.pressRefusal).toBe('function');
        const s = createEditSession(toy(), []);
        expect(s.apply(say('bad'))).toEqual({ ok: true, applied: true, op: { op: 'say', word: 'bad', resolved: true }, description: 'said bad' });
        expect(() => assertAdapter(toy({ pressRefusal: 'yes' }))).toThrow(/`pressRefusal` is OPTIONAL/);
    });
    /** ⛔ MUTANT: law 8 removed — the two bad adapters pass: red. */
    it('contract law 8: the answer\'s shape, and no writing on what it was handed', () => {
        const ask = (extra) => assertAdapterBehaviour(toy(extra), { record: ['a'], op: say('b'), refused: { op: 'nope' }, say: () => {} });
        expect(ask({})).toBe(true);
        expect(ask({ pressRefusal: NO_BAD })).toBe(true);
        expect(() => ask({ pressRefusal: () => undefined })).toThrow(/pressRefusal returned/);
        expect(() => ask({ pressRefusal: (before) => { before.push('mark'); return null; } })).toThrow(/contract law 8/);
        expect(() => ask({ pressRefusal: (before, after) => { after.push('mark'); return null; } })).toThrow(/contract law 8/);
    });
});

describe('createEditSession({edits}) — a level that already has edits', () => {
    const OPS = [say('a'), { op: 'same' }, say('bad'), group('g', [say('b'), { op: 'drop' }, say('c')])];
    /** ⛔ MUTANT: the edits pressed through `apply` — `bad` is refused: red. MUTANT: a no-op kept on the list: red. */
    it('opens exactly where pressing them one by one lands, asks no check, and the next press is asked', () => {
        const pressed = createEditSession(toy(), []);
        for (const op of OPS) pressed.apply(op);
        const opened = createEditSession(toy({ pressRefusal: (b, a) => (a.length > 4 ? { reason: 'r', description: 'too long' } : null) }), [], { edits: OPS });
        expect(stateOf(opened)).toBe(stateOf(pressed));
        expect(opened.ops()).toHaveLength(3);
        expect(opened.apply(say('d')).applied).toBe(true);
        expect(opened.apply(say('e'))).toMatchObject({ ok: false, description: 'too long' });
        while (pressed.undo());
        while (opened.undo());
        expect(opened.record()).toEqual(pressed.record());
        expect(opened.redoCount()).toBe(4);
    });
    /** ⛔ MUTANT: the base copied on the way in — a page that compares records by identity sees a change: red. */
    it('with no edits the session holds the very record it was given', () => {
        for (const adapter of [toy(), toy({ pressRefusal: NO_BAD })]) {
            const base = ['x'];
            expect(createEditSession(adapter, base).record()).toBe(base);
            expect(createEditSession(adapter, base, { edits: [] }).record()).toBe(base);
        }
    });
    it('an edit the adapter refuses fails loudly, by its place in the list', () => {
        expect(() => createEditSession(toy(), [], { edits: [say('a'), { op: 'nope' }] })).toThrow(/op #2 \(nope\).*toyPress: no nope/);
    });
});

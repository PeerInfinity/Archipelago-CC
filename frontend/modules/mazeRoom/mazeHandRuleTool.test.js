/**
 * mazeRoom/mazeHandRuleTool — the lab's hand rule tool helpers (lab slice F7): which records a click covers, the draft
 * a click opens, the payload a save writes, the list rows and badges off the worker's answer, the worker client.
 */
import { describe, expect, it } from 'vitest';

import { validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { HAND_RULE_FIXTURES, oneRoomLibrary } from './mazeHandRule.fixtures.js';
import {
    HAND_RULE_BADGE, HAND_RULE_UNUSED_BADGE, handRuleDownloadNote, handRuleShapeErrors, stampHandRules,
    trustedStampOf, unverifiedText,
} from './mazeHandRule.js';
import { deriveExportAtlasOf, emptyMazeOverlay } from './mazeAtlasDerivation.js';
import {
    FULL_CHECK_OPTIONS, HAND_RULE_SEEDLING_REFUSAL, HAND_RULE_SIDE_CHOICES, handRuleBadgeOf, handRuleCoversAt,
    handRuleDraftAt, handRuleReasonText, handRuleRowsOf, nextHandRuleId, provenanceHandRulesOf, roomVerdictOf,
    runHandRuleCheck, withHandRule, withoutHandRule,
} from './mazeHandRuleTool.js';
import { handRuleVerdictsOf } from './mazeHandRuleWorker.js';
import { validateTileGridLibraryEntry } from './mazeLibraryEntry.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';

const fixture = (name) => structuredClone(HAND_RULE_FIXTURES[name].payload);
/** The starts of a room no link leads into, as a saved result keeps them. */
const startsOf = (p) => [`${p.entrance.x},${p.entrance.y}`];
const bare = (name) => {
    const p = fixture(name);
    delete p.hand_rules;
    return p;
};
const recordOf = (pairs) => ({
    library: {
        library_id: 'hand-rule-tool-row', name: 'hand rule tool row',
        entries: pairs.map(([id, payload]) => ({ entry_id: id, substrate: 'maze', payload })),
    },
    overlay: emptyMazeOverlay(),
});

describe('handRuleCoversAt — the records a click at a cell covers', () => {
    it.each([
        ['trap_false_verified'], ['pull_suit_verified'], ['counted_priced_verified'],
    ])('%s: a click at the fixture hand rule\'s cell covers exactly its records', (name) => {
        const h = fixture(name).hand_rules[0];
        expect(handRuleCoversAt(bare(name), h.at.x, h.at.y)).toEqual(h.covers);
    });

    it('an arrow trap is named from its own cell and from every lane cell', () => {
        const p = bare('trap_false_verified');
        const want = [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }];
        expect(handRuleCoversAt(p, 3, 0)).toEqual(want);
        expect(handRuleCoversAt(p, 4, 1)).toEqual(want);
        expect(handRuleCoversAt(p, 1, 1)).toEqual([]);
    });

    it('a door that is not a rule gate is not covered', () => {
        const p = bare('counted_priced_verified');
        p.obstacleLib.gate_k.clear_set_type = 'set';
        expect(handRuleCoversAt(p, 2, 0)).toEqual([]);
    });
});

describe('handRuleDraftAt — what a click opens', () => {
    it('a new hand rule: the next free id, the cell, any side, the strictest rule, and a valid shape once saved', () => {
        const p = bare('trap_false_verified');
        const got = handRuleDraftAt(p, 3, 1);
        expect(got.isNew).toBe(true);
        expect(got.draft).toEqual({
            id: 'hand_rule_1', at: { x: 3, y: 1 }, opens_from: null,
            covers: [{ field: 'traps', id: 't' }, { lib: 'trapLib', id: 't' }], rule: { rule: 'False_' },
        });
        expect(handRuleShapeErrors(withHandRule(p, got.draft))).toEqual([]);
    });

    it('the hand rule already there is edited (a copy, without its stamp), from its cell or a record it covers', () => {
        const p = stampHandRules(fixture('trap_false_verified'), { verdict: 'verified' });
        for (const [x, y] of [[3, 1], [4, 1]]) {
            const got = handRuleDraftAt(p, x, y);
            expect(got.isNew).toBe(false);
            expect(got.draft.id).toBe('trap_rule');
            expect(got.draft.checked).toBeUndefined();
            got.draft.rule = { rule: 'True_' };
            expect(p.hand_rules[0].rule).toEqual({ rule: 'False_' });
        }
    });

    it('S6 on a Seedling-derived room; a named refusal on a cell with nothing to cover', () => {
        expect(handRuleDraftAt({ ...bare('trap_false_verified'), level: 4 }, 3, 1)).toEqual({ refusal: HAND_RULE_SEEDLING_REFUSAL });
        expect(HAND_RULE_SEEDLING_REFUSAL).toBe('Seedling-derived rooms cannot carry hand rules. Make an editable copy first.');
        expect(handRuleDraftAt(bare('trap_false_verified'), 1, 1).refusal).toMatch(/^no arrow trap, lava pull or rule gate at \(1,1\)/);
    });

    it('S3: any side, then N/E/S/W', () => {
        expect(HAND_RULE_SIDE_CHOICES.map((c) => c.label)).toEqual(['any side', 'N', 'E', 'S', 'W']);
        expect(HAND_RULE_SIDE_CHOICES.map((c) => c.value)).toEqual([null, 'N', 'E', 'S', 'W']);
    });
});

describe('withHandRule / withoutHandRule — the payload a save or a delete writes', () => {
    it('a save replaces by id (dropping its stamp); a new id appends; the last delete drops the field', () => {
        const p = stampHandRules(fixture('trap_false_verified'), { verdict: 'verified' });
        const edited = withHandRule(p, { ...p.hand_rules[0], rule: { rule: 'True_' } });
        expect(edited.hand_rules).toHaveLength(1);
        expect(edited.hand_rules[0].rule).toEqual({ rule: 'True_' });
        expect(edited.hand_rules[0].checked).toBeUndefined();
        expect(nextHandRuleId(p)).toBe('hand_rule_1');
        const two = withHandRule(p, { ...p.hand_rules[0], id: 'hand_rule_1' });
        expect(two.hand_rules.map((h) => h.id)).toEqual(['trap_rule', 'hand_rule_1']);
        expect(nextHandRuleId(two)).toBe('hand_rule_2');
        expect(withoutHandRule(two, 'trap_rule').hand_rules.map((h) => h.id)).toEqual(['hand_rule_1']);
        expect(Object.hasOwn(withoutHandRule(p, 'trap_rule'), 'hand_rules')).toBe(false);
    });
});

describe('the worker\'s answer → the list rows and badges (the export\'s own path)', () => {
    it('verified, looser and unused, each on its own room', () => {
        const record = recordOf([
            ['a', fixture('trap_false_verified')],
            ['b', fixture('trap_shield_looser')],
            ['c', fixture('trap_priced_unused')],
        ]);
        const result = handRuleVerdictsOf(record);
        expect(result.refused).toBeNull();
        const rows = handRuleRowsOf(record.library.entries, result);
        expect(rows.map((r) => [r.room, r.id, r.verdict, r.reason, r.unused])).toEqual([
            [0, 'trap_rule', 'verified', null, false],
            [1, 'trap_rule', 'looser', 'reach', false],
            [2, 'trap_rule', null, null, true],
        ]);
        expect(rows.map((r) => handRuleBadgeOf(r).text)).toEqual([HAND_RULE_BADGE.verified, HAND_RULE_BADGE.looser, HAND_RULE_UNUSED_BADGE]);
        expect(handRuleBadgeOf(rows[0], { checking: true }).text).toBe('Checking…');
        expect(roomVerdictOf(result, 1)).toEqual({
            verdict: 'looser', reason: 'reach', target: 'exit "exit_0"', items: '{Progressive Shield}',
            detail: 'exit "exit_0" holds under {Progressive Shield} and the room does not reach it',
            starts: startsOf(fixture('trap_shield_looser')),
        });
        expect(roomVerdictOf(result, 2)).toBeNull();
    });

    it('unverified: S13 badge, S8 tooltip and reason', () => {
        // ⛓ lab-maze-export-worker: "time" is gone (no clock, ⚖ 49d38b7b); a counted bound is the unverified case
        const row = { verdict: 'unverified', reason: 'states', unused: false };
        expect(handRuleBadgeOf(row)).toMatchObject({ text: 'Unverified', title: unverifiedText('states') });
        expect(handRuleReasonText(row)).toBe('Unverified: the room has too many states to search');
    });

    it('a Full check stamp is trusted by the export (source: stamp) while the room is unchanged', () => {
        const payload = fixture('trap_shield_looser');
        const full = handRuleVerdictsOf(recordOf([['a', payload]]), FULL_CHECK_OPTIONS);
        const stamped = stampHandRules(payload, roomVerdictOf(full, 0));
        expect(trustedStampOf(stamped, startsOf(payload))).toMatchObject({ verdict: 'looser', reason: 'reach' });
        const again = handRuleVerdictsOf(recordOf([['a', stamped]]));
        expect(again.handRules).toEqual([{ room: 'a', id: 'trap_rule', verdict: 'looser', reason: 'reach', source: 'stamp' }]);
    });
});

describe('⛓ a saved result says what the fresh check said (the note of the next export)', () => {
    const noteOf = (record) => {
        const { notes, handRules } = deriveExportAtlasOf(record, {}, {}).derivation;
        return { note: notes.find((n) => n.kind === `hand_rule_${handRules[0].verdict}`).message, source: handRules[0].source };
    };
    const unverifiedRoom = () => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) };
        return p;
    };
    /** Full check, save (the file's own JSON, through the library check), load, export. */
    const savedNote = (payload, change = (stamp) => stamp) => {
        const stamped = stampHandRules(payload, roomVerdictOf(handRuleVerdictsOf(recordOf([['a', payload]]), FULL_CHECK_OPTIONS), 0));
        for (const h of stamped.hand_rules) change(h.checked);
        const record = JSON.parse(JSON.stringify({ library: oneRoomLibrary('a', stamped), overlay: emptyMazeOverlay() }));
        expect(validateRegionLibrary(record.library).errors).toEqual([]);
        expect(validateTileGridLibraryEntry(record.library.entries[0], { deserialize: deserializeMazeWorld }).errors).toEqual([]);
        return noteOf(record);
    };
    it.each([
        ['looser, not reached', () => fixture('trap_shield_looser')],
        ['looser, stranding', () => fixture('pull_pocket_looser')],
        ['unverified', unverifiedRoom],
    ])('%s', (_, room) => {
        const fresh = noteOf(recordOf([['a', room()]]));
        expect(fresh.source).toBe('export');
        expect(savedNote(room())).toEqual({ note: fresh.note, source: 'stamp' });
        expect(fresh.note).not.toMatch(/undefined|\(\)/);
    });
    it.each([
        ['trap_shield_looser', 'target'], ['trap_shield_looser', 'items'],
        ['pull_pocket_looser', 'target'], ['pull_pocket_looser', 'items'], ['pull_pocket_looser', 'exit'],
    ])('⛔ MUTANT: %s saved without its %s breaks the note', (name, field) => {
        expect(savedNote(fixture(name), (stamp) => { expect(stamp[field]).toEqual(expect.any(String)); delete stamp[field]; }).note).toContain('undefined');
    });
    it('the rules file gets no new field: verdict, reason and source only', () => {
        const out = deriveExportAtlasOf(recordOf([['a', fixture('pull_pocket_looser')]]), {}, {});
        expect(Object.keys(out.derivation.handRules[0]).sort()).toEqual(['id', 'reason', 'room', 'source', 'verdict']);
    });
});

describe('S15 off a downloaded rules file', () => {
    it('reads every player\'s provenance', () => {
        const rules = { provenance: { 1: { hand_rules: [{ verdict: 'looser' }, { verdict: 'verified' }] } } };
        expect(handRuleDownloadNote(provenanceHandRulesOf(rules)))
            .toBe('1 hand rule in this export is LOOSER than the room. It is listed in the report.');
        expect(handRuleDownloadNote(provenanceHandRulesOf({}))).toBeNull();
    });
});

describe('runHandRuleCheck — the worker client', () => {
    class FakeWorker {
        constructor(url, opts) {
            this.url = url;
            this.opts = opts;
            this.terminated = false;
            FakeWorker.last = this;
        }

        postMessage(msg) { this.sent = msg; }

        terminate() { this.terminated = true; }
    }

    it('posts {record, options} to a module worker, resolves with its answer and terminates it', async () => {
        const run = runHandRuleCheck({ r: 1 }, FULL_CHECK_OPTIONS, { workerUrl: 'w.js', WorkerCtor: FakeWorker });
        const w = FakeWorker.last;
        expect(w.opts).toEqual({ type: 'module' });
        expect(w.sent).toEqual({ record: { r: 1 }, options: FULL_CHECK_OPTIONS });
        w.onmessage({ data: { handRules: [] } });
        await expect(run.promise).resolves.toEqual({ handRules: [] });
        expect(w.terminated).toBe(true);
    });

    it('cancel terminates and resolves {cancelled}; an error resolves {error}', async () => {
        const a = runHandRuleCheck({}, {}, { workerUrl: 'w.js', WorkerCtor: FakeWorker });
        a.cancel();
        await expect(a.promise).resolves.toEqual({ cancelled: true });
        const b = runHandRuleCheck({}, {}, { workerUrl: 'w.js', WorkerCtor: FakeWorker });
        FakeWorker.last.onerror({ message: 'boom' });
        await expect(b.promise).resolves.toEqual({ error: 'the hand-rule worker failed: boom' });
    });
});

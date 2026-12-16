/**
 * labSetList — the app's "Lab sets" list, its decisions (document library B6). Pure rows; the section that reads the
 * library and loads through the bundle intake is `presets/labSetsSection.test.js`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    LOAD_BLOCK, labSetRowsOf, listStatusOf, loadBlockOf, loadPlanOf, memberReadsOf, memberRefusalOf, roomCountOf,
    versionNameOf, whenOf,
} from './labSetList.js';

const HERE = dirname(fileURLToPath(import.meta.url));

const m = (role, id, hash) => ({ role, id_key: id === null ? null : `${role}_id`, doc_id: id, content_hash: hash });
const VERSION_MEMBERS = [m('set', 's-1', 'aaaaaaaa'), m('overlay', 'o-1', 'bbbbbbbb'), m('rules', null, 'cccccccc'), m('atlas', 'a-1', 'dddddddd')];
const entry = (over) => ({
    entry_id: 'L#1', lineage_id: 'L', seq: 1, draft: false, wont_play: null, members: VERSION_MEMBERS, substrate: 'demo',
    saved_at: 1000, saved_because: 'report', label: 'Demo', ...over,
});

describe('labSetRowsOf — lineages and their versions, NEWEST FIRST', () => {
    it('lineages sort by their newest entry; each lineage lists every entry newest first, drafts included', () => {
        const lineages = [{ lineage_id: 'old', label: 'Old set' }, { lineage_id: 'new', label: 'New set' }];
        const byLineage = new Map([
            ['old', [entry({ entry_id: 'old#1', lineage_id: 'old', seq: 1, saved_at: 100 }),
                entry({ entry_id: 'old#2', lineage_id: 'old', seq: 2, saved_at: 300 })]],
            ['new', [entry({ entry_id: 'new#1', lineage_id: 'new', seq: 1, saved_at: 200 }),
                entry({ entry_id: 'new#2', lineage_id: 'new', seq: 2, saved_at: 400 }),
                entry({ entry_id: 'new#draft-t', lineage_id: 'new', seq: null, draft: true, saved_at: 500,
                    savedBecause: 'draft', saved_because: 'draft', members: VERSION_MEMBERS.slice(0, 2) })]],
        ]);
        const rows = labSetRowsOf(lineages, byLineage);
        expect(rows.map((r) => r.lineage_id)).toEqual(['new', 'old']);
        expect(rows[0].versions.map((v) => v.entry_id)).toEqual(['new#draft-t', 'new#2', 'new#1']);
        expect(rows[1].versions.map((v) => v.entry_id)).toEqual(['old#2', 'old#1']);
        expect(rows[0]).toMatchObject({ label: 'New set', versionCount: 2, draftCount: 1, latest: 500, substrate: 'demo' });
        expect(rows[0].versions[0]).toMatchObject({ draft: true, seq: null, block: { code: LOAD_BLOCK.noRules } });
        expect(rows[0].versions[1]).toMatchObject({ draft: false, seq: 2, saved_because: 'report', block: null });
    });

    it('equal times fall back to the higher seq, then the entry id (a stable order); a lineage with no entries sorts last', () => {
        const rows = labSetRowsOf([{ lineage_id: 'e', label: null }, { lineage_id: 'x', label: 'X' }], new Map([
            ['x', [entry({ entry_id: 'x#1', seq: 1, saved_at: 5 }), entry({ entry_id: 'x#2', seq: 2, saved_at: 5 })]],
        ]));
        expect(rows.map((r) => r.lineage_id)).toEqual(['x', 'e']);
        expect(rows[0].versions.map((v) => v.seq)).toEqual([2, 1]);
        expect(rows[1]).toMatchObject({ label: '(unnamed set)', versions: [], latest: 0 });
    });
});

describe('loadBlockOf — a rules-less draft and a won\'t-play draft are listed and NOT loadable', () => {
    it('a won\'t-play draft names its reason', () => {
        const b = loadBlockOf(entry({ draft: true, seq: null, wont_play: { why: 'two rooms named "A"' }, members: VERSION_MEMBERS.slice(0, 2) }));
        expect(b).toEqual({ code: LOAD_BLOCK.wontPlay, why: 'won\'t play: two rooms named "A"' });
    });
    it('a draft (set + overlay only) has no rules: disabled, by name', () => {
        expect(loadBlockOf(entry({ draft: true, seq: null, members: VERSION_MEMBERS.slice(0, 2) })))
            .toEqual({ code: LOAD_BLOCK.noRules, why: 'a draft holds no rules (the set and its overlay only)' });
    });
    it('a numbered version without a rules member is disabled too; one with rules is loadable', () => {
        expect(loadBlockOf(entry({ members: VERSION_MEMBERS.slice(0, 2) })).code).toBe(LOAD_BLOCK.noRules);
        expect(loadBlockOf(entry())).toBeNull();
    });
});

describe('memberReadsOf / loadPlanOf — every member by fingerprint; ANY refusal loads NOTHING', () => {
    const reads = memberReadsOf(entry());
    it('reads every member by {idKey, docId, contentHash}; the rules member is id-less', () => {
        expect(reads.map((r) => r.ref)).toEqual([
            { idKey: 'set_id', docId: 's-1', contentHash: 'aaaaaaaa' },
            { idKey: 'overlay_id', docId: 'o-1', contentHash: 'bbbbbbbb' },
            { idKey: null, docId: null, contentHash: 'cccccccc' },
            { idKey: 'atlas_id', docId: 'a-1', contentHash: 'dddddddd' },
        ]);
    });
    const held = (r) => ({ ...r, answer: { status: 'held', doc: { r: r.role } } });
    it('all held → the documents, in member order', () => {
        expect(loadPlanOf(reads.map(held))).toEqual({ ok: true, docs: reads.map((r) => ({ role: r.role, doc: { r: r.role } })) });
    });
    for (const [status, answer, text] of [
        ['absent', { status: 'absent' }, 'the atlas a-1 @ dddddddd is not in the library (absent)'],
        ['mismatch', { status: 'mismatch', heldHashes: ['11111111'] }, 'the library holds a-1 only as 11111111, not dddddddd (mismatch)'],
        ['corrupt', { status: 'corrupt', why: 'bad bytes' }, 'the stored atlas a-1 @ dddddddd is corrupt (corrupt): bad bytes'],
        ['unavailable', { status: 'unavailable', why: 'no IndexedDB' }, 'the library is unavailable (unavailable): no IndexedDB'],
    ]) {
        it(`one member ${status} → refused by name, and NO document (not even the three it could read)`, () => {
            const plan = loadPlanOf(reads.map((r) => (r.role === 'atlas' ? { ...r, answer } : held(r))));
            expect(plan).toEqual({ ok: false, refusals: [text] });
            expect(plan.docs).toBeUndefined();
        });
    }
    it('an entry with no members is refused', () => {
        expect(loadPlanOf([])).toEqual({ ok: false, refusals: ['this version names no members'] });
    });
    it('memberRefusalOf names an unknown answer too', () => {
        expect(memberRefusalOf('set', { docId: 's', contentHash: 'h' }, { status: 'failed', why: 'quota' })).toBe('the set s @ h answered failed: quota');
    });
});

describe('listStatusOf — empty, absent, unavailable and failed reads say so by name (no silent empty list)', () => {
    it('each answer', () => {
        expect(listStatusOf({ status: 'ok', lineages: [] })).toBe('No lab sets saved yet (the library is empty).');
        expect(listStatusOf({ status: 'ok', lineages: [{}] })).toBeNull();
        expect(listStatusOf({ status: 'absent', why: 'nothing is saved (db)' })).toBe('No lab sets saved yet — nothing is saved (db).');
        expect(listStatusOf({ status: 'unavailable', why: 'no IndexedDB' })).toBe('Lab sets unavailable — no IndexedDB.');
        expect(listStatusOf({ status: 'failed', why: 'TransactionInactiveError' })).toBe('Lab sets could not be read — TransactionInactiveError.');
        expect(listStatusOf({ status: 'weird' })).toBe('Lab sets could not be read — the library answered weird.');
    });
});

describe('small helpers', () => {
    it('versionNameOf, roomCountOf, whenOf', () => {
        expect(versionNameOf('Demo', { draft: false, seq: 3 })).toBe('Demo v3');
        expect(versionNameOf('Demo', { draft: true, seq: null })).toBe('Demo draft');
        expect(roomCountOf({ rooms: [1, 2, 3] })).toBe(3);
        expect(roomCountOf({ entries: [] })).toBeNull();
        expect(whenOf(0)).toBe('—');
        expect(whenOf(new Date(2026, 10, 29, 7, 5).getTime())).toBe('2026-11-29 07:05');
    });
});

describe('⛔ GAME-NEUTRAL — the shared list code names no game (a maze-lab set lists the same way once B4 writes them)', () => {
    for (const rel of ['./labSetList.js', '../presets/labSetsSection.js']) {
        it(`${rel} has no substrate-only word`, () => {
            const src = readFileSync(join(HERE, rel), 'utf8');
            const hits = src.split('\n').map((line, i) => [i + 1, line]).filter(([, line]) => /seedling|maze|flash|watch/i.test(line));
            expect(hits).toEqual([]);
        });
    }
    it('a set whose entry says another substrate lists the same way (the substrate is shown, never branched on)', () => {
        const rows = labSetRowsOf([{ lineage_id: 'L', label: 'Other' }], new Map([['L', [entry({ substrate: 'some-other-lab' })]]]));
        expect(rows[0]).toMatchObject({ substrate: 'some-other-lab', versionCount: 1 });
        expect(rows[0].versions[0].block).toBeNull();
    });
});

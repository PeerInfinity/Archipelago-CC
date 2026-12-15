/**
 * ⛓ B7 — `closeVersionOf`: which library version a room close saved, by CONTENT (the set member's hash), saved since
 * the hand-over. The library is B1's over the memory backend with a controlled clock; the documents are small stamped
 * sets (any document with a `set_id` stands in: the chooser reads only the entries' members).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { CLOSE_LOOKUP_DELAYS_MS, CLOSE_SAVE_POINT, PLAY_IT, closeLookupSeconds, closeVersionOf } from './labCloseVersion.js';
import { createDocumentLibrary } from './documentLibrary.js';
import { createMemoryBackend } from './documentLibraryMemory.js';
import { stampIdentity } from './contentIdentity.js';

const setDoc = (n) => stampIdentity({ set_id: 'demo', rooms: [{ n }] }, { idKey: 'set_id', defaultBase: 'demo' });
const overlay = stampIdentity({ overlay_id: 'ov', rules: [] }, { idKey: 'overlay_id', defaultBase: 'ov' });
const members = (set, { rules = true } = {}) => [
    { role: 'set', idKey: 'set_id', doc: set },
    { role: 'overlay', idKey: 'overlay_id', doc: overlay },
    ...(rules ? [{ role: 'rules', idKey: null, doc: { game_name: 'x', n: set.rooms[0].n } }] : []),
];
const source = { page: 'tests/labCloseVersion', tab_id: 'tab' };

function fixture() {
    const clock = { t: 1_000 };
    let n = 0;
    const lib = createDocumentLibrary({ backend: createMemoryBackend(), now: () => clock.t, randomId: () => `id${(n += 1)}` });
    const save = (set, { lineageId = null, savedBecause = CLOSE_SAVE_POINT, draft = false, wontPlay = null, at } = {}) => {
        if (at !== undefined) clock.t = at;
        return lib.saveVersion({ lineageId, parent: null, draft, savedBecause: draft ? 'draft' : savedBecause, wontPlay,
            substrate: 'demo', source, label: 'Demo', members: members(set, { rules: !draft }) });
    };
    const read = async () => {
        const inv = await lib.inventory();
        const entries = new Map();
        for (const l of inv.lineages) entries.set(l.lineage_id, (await lib.entriesOf(l.lineage_id)).entries);
        return { lineages: inv.lineages, entries };
    };
    return { lib, save, read };
}
const hashOf = (set) => set.provenance.content_hash;

describe('closeVersionOf — the room-close version of THIS content, since the hand-over', () => {
    it('names the room-close version whose set member has the hash: its lineage, label, entry and seq', async () => {
        const f = fixture();
        const edited = setDoc(1);
        const v1 = await f.save(edited, { at: 2_000 });
        const { lineages, entries } = await f.read();
        expect(closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 1_500 })).toEqual({
            status: 'version', lineage_id: v1.lineage_id, label: 'Demo', entry_id: v1.entry_id, seq: 1, saved_at: 2_000,
        });
    });
    it('a version of the same content saved BEFORE the hand-over is not this close\'s', async () => {
        const f = fixture();
        const edited = setDoc(1);
        await f.save(edited, { at: 2_000 });
        const { lineages, entries } = await f.read();
        expect(closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 2_001 })).toEqual({ status: 'none' });
    });
    it('another content, another save point, or a plain draft is never named', async () => {
        const f = fixture();
        const edited = setDoc(1);
        await f.save(setDoc(2), { at: 2_000 });
        await f.save(edited, { at: 2_100, savedBecause: 'report' });
        await f.save(edited, { at: 2_200, draft: true });
        const { lineages, entries } = await f.read();
        expect(closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 1_500 })).toEqual({ status: 'none' });
    });
    it('two room-close versions of the same content (another tab): the EARLIEST since the hand-over', async () => {
        const f = fixture();
        const edited = setDoc(1);
        const first = await f.save(edited, { at: 2_000 });
        await f.save(edited, { at: 3_000 });
        const { lineages, entries } = await f.read();
        expect(closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 1_500 }))
            .toMatchObject({ status: 'version', entry_id: first.entry_id, saved_at: 2_000 });
    });
    it('a later version in the SAME lineage (the newest) does not displace the close\'s', async () => {
        const f = fixture();
        const edited = setDoc(1);
        const v1 = await f.save(edited, { at: 2_000 });
        const v2 = await f.save(setDoc(9), { at: 3_000, lineageId: v1.lineage_id, savedBecause: 'report' });
        const { lineages, entries } = await f.read();
        const found = closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 1_500 });
        expect(found).toMatchObject({ status: 'version', entry_id: v1.entry_id, seq: 1 });
        expect(v2.seq).toBe(2);
    });
    it('a won\'t-play draft of this content since the hand-over: said, with its reason', async () => {
        const f = fixture();
        const edited = setDoc(1);
        const d = await f.save(edited, { at: 2_000, draft: true, wontPlay: 'rooms[1].name duplicates rooms[0]' });
        const { lineages, entries } = await f.read();
        expect(closeVersionOf(lineages, entries, { setHash: hashOf(edited), since: 1_500 }))
            .toEqual({ status: 'wont-play', lineage_id: d.lineage_id, why: 'rooms[1].name duplicates rooms[0]' });
    });
    it('an empty library, or no hash: none', async () => {
        expect(closeVersionOf([], new Map(), { setHash: 'abc', since: 0 })).toEqual({ status: 'none' });
        expect(closeVersionOf([], new Map(), { setHash: null, since: 0 })).toEqual({ status: 'none' });
    });
});

describe('the sentences and the look-up window', () => {
    it('the look-up is one chain of six reads, about 16 s', () => {
        expect(CLOSE_LOOKUP_DELAYS_MS).toEqual([250, 500, 1000, 2000, 4000, 8000]);
        expect(closeLookupSeconds()).toBe(16);
    });
    it('the offer, word for word', () => {
        const head = PLAY_IT.head(10, 'seedling-lab-abc');
        const found = { seq: 1, label: 'Seedling (vanilla)' };
        expect(PLAY_IT.offer(head, found)).toBe('Edit ▸ the lab closed room 10 of seedling-lab-abc: saved as version 1 of "Seedling (vanilla)" —');
        expect(PLAY_IT.notFound(head, 16)).toMatch(/NOT offered — saved, but its version isn't in the library yet \(looked for 16 s\): open Presets ▸ Lab sets/);
    });
    it('game-neutral: no substrate or game named in the module', () => {
        const src = readFileSync(new URL('./labCloseVersion.js', import.meta.url), 'utf8');
        expect(src).not.toMatch(/seedling|maze|flash/i);
    });
});

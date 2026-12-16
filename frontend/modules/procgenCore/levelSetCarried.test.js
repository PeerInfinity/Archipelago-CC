/**
 * ⛓⛓⛓ SC (the self-contained lab set) — **THE RULES' OWN COPY OF THE SET, CHECKED AGAINST THE REFERENCE BESIDE IT.**
 *
 * `region_atlas["<p>"].level_set_document` (`LEVEL_SET_DOCUMENT_KEY`) is the set; `level_set` is its check. The one
 * place that turns the copy into a held set is `levelSetReference.js` (`carriedLevelSetVerdict` → the front), asked by
 * BOTH readers: `ensureHeld` (before the front and the library) and `heldLevelSetOf` (a caller with no library).
 *
 * Mutants this file kills (quoted with their rows in the as-built):
 *  · the hash check dropped → "edited after its stamp" reds;
 *  · player 1's copy read for player 2 → "two players" reds;
 *  · a refused copy put anyway → "nothing is put" reds (both readers);
 *  · the front asked before the verdict → "refused over a valid front copy" reds;
 *  · the reader hashes its own way (no canonical order) → "the same content in another key order" reds;
 *  · the rules' own object put into the front (no copy) → "the front holds a COPY" reds;
 *  · a memo on the verdict (keyed by the document) → "an in-place edit … is refused" reds.
 */
import { describe, expect, it, vi } from 'vitest';

const counted = vi.hoisted(() => ({ hashes: 0 }));
vi.mock('./contentIdentity.js', async (importOriginal) => {
    const real = await importOriginal();
    return {
        ...real,
        computeContentHash: (...args) => { counted.hashes += 1; return real.computeContentHash(...args); },
    };
});

const {
    CARRIED_SET_REFUSED, LEVEL_SET_DOCUMENT_KEY, carriedLevelSetVerdict, ensureHeld, heldLevelSetOf, levelSetContentHash,
    levelSetRefOf, levelSetReferenceOf, levelSetSlotFieldsOf,
} = await import('./levelSetReference.js');
const { createLevelSetCache } = await import('./levelSetCache.js');
const { referenceOnlyRules } = await import('./levelSetReference.testkit.js');

/** A small level set: its id and two rooms (`seed` makes a different one). */
const setOf = (seed = 'a') => ({
    set_id: `set-${seed}`,
    schema_version: 1,
    start: { room: 0 },
    rooms: [{ name: `${seed}-0`, tiles: [1, 2, 3] }, { name: `${seed}-1`, tiles: [4, 5, 6] }],
    provenance: { made_by: 'test' },
});
/** Rules whose slot `p` carries `set` (reference + copy, the writer's own call), and slot extras. */
const rulesWith = (slots) => ({
    region_atlas: Object.fromEntries(Object.entries(slots).map(([p, fields]) => [p, { atlas_id: `atlas-${p}`, game: 'g', ...fields }])),
});
const spyLibrary = () => ({ get: vi.fn(async () => ({ status: 'absent' })) });

describe('SC — the writer: one call writes the reference AND a copy of the set', () => {
    it('`levelSetSlotFieldsOf` → {level_set, level_set_document}; the copy is not the caller\'s object', () => {
        const set = setOf();
        const f = levelSetSlotFieldsOf(set);
        expect(Object.keys(f).sort()).toEqual(['level_set', LEVEL_SET_DOCUMENT_KEY].sort());
        expect(f.level_set).toEqual(levelSetReferenceOf(set));
        expect(f[LEVEL_SET_DOCUMENT_KEY]).toEqual(set);
        expect(f[LEVEL_SET_DOCUMENT_KEY]).not.toBe(set);
    });
});

describe('SC — a copy that matches its reference is HELD and played', () => {
    it('ensureHeld: held from the rules (source `rules`), put in the front, the library never asked', async () => {
        const cache = createLevelSetCache();
        const lib = spyLibrary();
        const rules = rulesWith({ 1: levelSetSlotFieldsOf(setOf()) });
        const got = await ensureHeld(cache, levelSetRefOf(rules, '1'), { library: lib });
        expect(got).toMatchObject({ status: 'held', source: 'rules', why: null });
        expect(got.set).toEqual(setOf());
        expect(cache.get('set-a', levelSetContentHash(setOf())).status).toBe('held');
        expect(lib.get).not.toHaveBeenCalled();
    });
    it('heldLevelSetOf (a caller with no library): it FILES the copy and answers held', () => {
        const cache = createLevelSetCache();
        const rules = rulesWith({ 1: levelSetSlotFieldsOf(setOf()) });
        const got = heldLevelSetOf(rules, '1', cache);
        expect(got.status).toBe('held');
        expect(got.set).toEqual(setOf());
        expect(cache.size).toBe(1);
    });
    it('the front holds a COPY: editing the rules\' document in place afterwards leaves the held body its stamp', async () => {
        const cache = createLevelSetCache();
        const rules = rulesWith({ 1: levelSetSlotFieldsOf(setOf()) });
        const ref = levelSetRefOf(rules, '1');
        const got = await ensureHeld(cache, ref, {});
        expect(got.set).not.toBe(rules.region_atlas['1'][LEVEL_SET_DOCUMENT_KEY]);
        rules.region_atlas['1'][LEVEL_SET_DOCUMENT_KEY].rooms[0].tiles[0] = 77; // edited in place, after filing
        const held = cache.get(ref.set_id, ref.content_hash);
        expect(held.status).toBe('held');
        expect(levelSetContentHash(held.set)).toBe(ref.content_hash);
        expect(held.set.rooms[0].tiles[0]).toBe(1);
        // the same through heldLevelSetOf (a caller with no library)
        const cache2 = createLevelSetCache();
        const rules2 = rulesWith({ 1: levelSetSlotFieldsOf(setOf()) });
        heldLevelSetOf(rules2, '1', cache2);
        rules2.region_atlas['1'][LEVEL_SET_DOCUMENT_KEY].start = { room: 1 };
        expect(levelSetContentHash(cache2.get('set-a', ref.content_hash).set)).toBe(ref.content_hash);
    });
    it('a second ask is a front hit (source `front`), the same body', async () => {
        const cache = createLevelSetCache();
        const ref = levelSetRefOf(rulesWith({ 1: levelSetSlotFieldsOf(setOf()) }), '1');
        const first = await ensureHeld(cache, ref, {});
        const second = await ensureHeld(cache, ref, {});
        expect(second).toMatchObject({ status: 'held', source: 'front' });
        expect(second.set).toBe(first.set);
    });
});

describe('SC — a copy edited after its stamp is REFUSED by name, and nothing is put', () => {
    const edited = () => {
        const f = levelSetSlotFieldsOf(setOf());
        f[LEVEL_SET_DOCUMENT_KEY].rooms[1].tiles[0] = 9; // the reference still names the stamped hash
        return rulesWith({ 1: f });
    };
    it('ensureHeld: `refused` naming both hashes; the front stays empty; the library is never asked', async () => {
        const cache = createLevelSetCache();
        const lib = spyLibrary();
        const got = await ensureHeld(cache, levelSetRefOf(edited(), '1'), { library: lib });
        expect(got).toMatchObject({ status: CARRIED_SET_REFUSED, source: 'rules', set: null });
        expect(got.why).toMatch(/^the rules' own copy of level set set-a hashes to [0-9a-f]{8}, not [0-9a-f]{8} .*NOT played$/);
        expect(got.why).toContain(levelSetContentHash(setOf()));
        expect(cache.size).toBe(0);
        expect(lib.get).not.toHaveBeenCalled();
    });
    it('heldLevelSetOf: `refused` with the same why; nothing put', () => {
        const cache = createLevelSetCache();
        const got = heldLevelSetOf(edited(), '1', cache);
        expect(got).toMatchObject({ status: CARRIED_SET_REFUSED, set: null });
        expect(got.why).toMatch(/hashes to/);
        expect(cache.size).toBe(0);
    });
    it('a copy of ANOTHER set (other set_id) is refused by name', () => {
        const f = levelSetSlotFieldsOf(setOf());
        f[LEVEL_SET_DOCUMENT_KEY] = setOf('b');
        const got = heldLevelSetOf(rulesWith({ 1: f }), '1', createLevelSetCache());
        expect(got.status).toBe(CARRIED_SET_REFUSED);
        expect(got.why).toMatch(/is the set "set-b", not the one the rules name/);
    });
});

describe('SC — a copy that is present but MALFORMED is refused by name, and never falls back to the library', () => {
    const malformed = [
        ['null', null],
        ['a string', 'not a set'],
        ['an array', [setOf()]],
        ['no rooms', (() => { const s = setOf(); delete s.rooms; return s; })()],
        ['rooms not an array', { ...setOf(), rooms: { 0: {} } }],
        ['no set_id', (() => { const s = setOf(); delete s.set_id; return s; })()],
    ];
    for (const [name, doc] of malformed) {
        it(`${name}: refused as malformed; nothing put; the library and the front never asked`, async () => {
            const cache = createLevelSetCache();
            cache.put('set-a', setOf(), { contentHash: levelSetContentHash(setOf()) });
            const before = cache.size;
            const lib = spyLibrary();
            const rules = rulesWith({ 1: { level_set: levelSetReferenceOf(setOf()), [LEVEL_SET_DOCUMENT_KEY]: doc } });
            const got = await ensureHeld(cache, levelSetRefOf(rules, '1'), { library: lib });
            expect(got).toMatchObject({ status: CARRIED_SET_REFUSED, source: 'rules', set: null });
            expect(got.why).toMatch(/is malformed/);
            expect(lib.get).not.toHaveBeenCalled();
            expect(cache.size).toBe(before);
            expect(heldLevelSetOf(rules, '1', cache).status).toBe(CARRIED_SET_REFUSED);
        });
    }
});

describe('SC — a refused copy stays refused even when the front already holds a valid copy under that key', () => {
    it('the verdict comes first: refused, though the front holds the stamped set', async () => {
        const cache = createLevelSetCache();
        cache.put('set-a', setOf(), { contentHash: levelSetContentHash(setOf()) });
        const f = levelSetSlotFieldsOf(setOf());
        f[LEVEL_SET_DOCUMENT_KEY].rooms[0].name = 'tampered';
        const rules = rulesWith({ 1: f });
        expect((await ensureHeld(cache, levelSetRefOf(rules, '1'), {})).status).toBe(CARRIED_SET_REFUSED);
        expect(heldLevelSetOf(rules, '1', cache)).toMatchObject({ status: CARRIED_SET_REFUSED, set: null });
    });
});

describe('SC — rules that carry only the reference (an old file) take today\'s path, unchanged', () => {
    it('front miss → the library is asked (its answer passed through); front hit → held from the front', async () => {
        const set = setOf();
        const rules = referenceOnlyRules(rulesWith({ 1: levelSetSlotFieldsOf(set) }));
        expect(rules.region_atlas['1']).not.toHaveProperty(LEVEL_SET_DOCUMENT_KEY);
        const ref = levelSetRefOf(rules, '1');
        expect(ref).toBe(rules.region_atlas['1'].level_set); // the same object as before SC
        const cache = createLevelSetCache();
        const lib = spyLibrary();
        expect(await ensureHeld(cache, ref, { library: lib })).toMatchObject({ status: 'absent', source: 'library' });
        expect(lib.get).toHaveBeenCalledTimes(1);
        expect(heldLevelSetOf(rules, '1', cache).status).toBe('absent');
        cache.put(set.set_id, set, { contentHash: levelSetContentHash(set) });
        expect(await ensureHeld(cache, ref, { library: lib })).toMatchObject({ status: 'held', source: 'front' });
        expect(heldLevelSetOf(rules, '1', cache).status).toBe('held');
    });
    it('a copy with NO reference beside it is ignored (the reference is the check): nothing asked, nothing put', () => {
        const cache = createLevelSetCache();
        const rules = rulesWith({ 1: { [LEVEL_SET_DOCUMENT_KEY]: setOf() } });
        expect(levelSetRefOf(rules, '1')).toBe(null);
        expect(heldLevelSetOf(rules, '1', cache).status).toBe('none');
        expect(cache.size).toBe(0);
    });
});

describe('SC — two players\' slots never read each other\'s copy', () => {
    it('player 2 carries a copy, player 1 only a reference: player 1 takes today\'s path', () => {
        const cache = createLevelSetCache();
        const rules = rulesWith({
            1: { level_set: levelSetReferenceOf(setOf('a')) },
            2: levelSetSlotFieldsOf(setOf('b')),
        });
        expect(levelSetRefOf(rules, '1')).not.toHaveProperty('document');
        expect(heldLevelSetOf(rules, '1', cache).status).toBe('absent');
        expect(heldLevelSetOf(rules, '2', cache)).toMatchObject({ status: 'held', set: setOf('b') });
        expect(cache.get('set-a', levelSetContentHash(setOf('a'))).status).toBe('absent');
    });
    it('both name the SAME set: player 1\'s tampered copy is refused, player 2\'s good one is held', () => {
        const cache = createLevelSetCache();
        const bad = levelSetSlotFieldsOf(setOf('a'));
        bad[LEVEL_SET_DOCUMENT_KEY].start = { room: 1 };
        const rules = rulesWith({ 1: bad, 2: levelSetSlotFieldsOf(setOf('a')) });
        expect(heldLevelSetOf(rules, '2', cache).status).toBe('held');
        expect(levelSetRefOf(rules, '1').document).toBe(bad[LEVEL_SET_DOCUMENT_KEY]);
        expect(heldLevelSetOf(rules, '1', cache).status).toBe(CARRIED_SET_REFUSED);
    });
});

describe('SC — the body never travels on what a caller logs, stores or posts (js-25 condition 1)', () => {
    it('heldLevelSetOf\'s `ref` is exactly {set_id, content_hash}; ensureHeld\'s answer carries no ref and no copy of the rules', async () => {
        const rules = rulesWith({ 1: levelSetSlotFieldsOf(setOf()) });
        const held = heldLevelSetOf(rules, '1', createLevelSetCache());
        expect(Object.keys(held.ref).sort()).toEqual(['content_hash', 'set_id']);
        const got = await ensureHeld(createLevelSetCache(), levelSetRefOf(rules, '1'), {});
        expect(Object.keys(got).sort()).toEqual(['set', 'source', 'status', 'why']);
    });
});

describe('SC — ONE hash function, canonical, and never a stale verdict', () => {
    it('the same content in another key order passes (the reader hashes canonically, as the writer stamps)', () => {
        const set = setOf();
        const ref = levelSetReferenceOf(set);
        const reordered = Object.fromEntries(Object.entries(structuredClone(set)).reverse());
        reordered.rooms = reordered.rooms.map((r) => Object.fromEntries(Object.entries(r).reverse()));
        expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(set));
        expect(carriedLevelSetVerdict({ ...ref, document: reordered })).toMatchObject({ status: 'held' });
    });
    it('every ask is judged on the document as it is NOW: no memo, so an in-place edit after a held verdict is refused', async () => {
        const rules = rulesWith({ 1: levelSetSlotFieldsOf(setOf('m')) });
        const before = counted.hashes;
        expect((await ensureHeld(createLevelSetCache(), levelSetRefOf(rules, '1'), {})).status).toBe('held');
        expect(heldLevelSetOf(rules, '1', createLevelSetCache()).status).toBe('held');
        expect(counted.hashes - before).toBe(2); // one hash per ask
        rules.region_atlas['1'][LEVEL_SET_DOCUMENT_KEY].rooms[0].tiles[0] = 99; // the SAME object, edited in place
        expect(heldLevelSetOf(rules, '1', createLevelSetCache()).status).toBe(CARRIED_SET_REFUSED);
        expect((await ensureHeld(createLevelSetCache(), levelSetRefOf(rules, '1'), {})).status).toBe(CARRIED_SET_REFUSED);
    });
});

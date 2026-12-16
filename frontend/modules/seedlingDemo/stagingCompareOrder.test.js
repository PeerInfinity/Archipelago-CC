/**
 * ⛓ seedling-checkpoint-order-compare — the order of the cleared slots is not a difference; everything else still is.
 * Both digests a resume compares are asked here; the game's own lists are `jsRuntimeCheckpoint.test.js`'s row.
 *
 * ── THE MUTATION LIST (run during development, each red here; never committed) ──
 *   m1 no sort · m2 sort by level alone · m3 sort in place · m4 repeated entries dropped · m5 entries rebuilt as
 *   `{level, tag}` · m6 `save.seal_parts` sorted too · m7 `stagingDigest` without the helper · m8 `solveRequestIdentity`
 *   without it
 */
import { describe, expect, it } from 'vitest';

import { solveRequestIdentity } from '../flashPanel/seedlingCheckpointResume.js';
import { composeBootStaging, stagingDigest } from './jsRuntimeCore.js';
import { canonicalDigestText, digestOfText } from './levelRun.js';
import { stagingForCompare } from './stagingCompareOrder.js';

const SLOT = (level, tag, extra = {}) => ({ level, tag, ...extra });
const PLAYED = [SLOT(12, 3), SLOT(0, 10), SLOT(0, 2), SLOT(5, 0)];
const SORTED = [SLOT(0, 2), SLOT(0, 10), SLOT(5, 0), SLOT(12, 3)];
const staged = (persistence, { sealParts = [4, 1], slots = [1, 0] } = {}) => composeBootStaging({ boot: { level: 2, x: 48, y: 16 },
    flags: { hasSword: true }, time: 500, rngSeed: 77, persistence, keys: new Set([1]), totems: new Set(), sealParts,
    slots: { slots, primary: 0, secondary: 0, firstUse: false }, playerDamage: null });
const request = (staging, extra = {}) => ({ staging, solverGoal: { kind: 'chest', id: 'c' }, capabilities: ['p4g'], name: 'n', ...extra });
const requestDigest = (r) => digestOfText(canonicalDigestText(solveRequestIdentity(r)));

const DIGESTS = [
    ['the arrival staging digest', stagingDigest],
    ['the first request digest', (staging) => requestDigest(request(staging))],
];

describe.each(DIGESTS)('⛓ seedling-checkpoint-order-compare — %s', (_, digest) => {
    it('the same slots in another order are the same', () => {
        expect(digest(staged(PLAYED))).toBe(digest(staged(SORTED)));
    });

    it.each([
        ['one added', [...PLAYED, SLOT(3, 3)]],
        ['one removed', PLAYED.slice(1)],
        ['one retagged', [SLOT(12, 4), ...PLAYED.slice(1)]],
        ['one entered twice', [...PLAYED, SLOT(12, 3)]],
        ['one entry with another field', [SLOT(12, 3, { at: 40 }), ...PLAYED.slice(1)]],
    ])('%s is a difference', (__, persistence) => {
        expect(digest(staged(persistence))).not.toBe(digest(staged(PLAYED)));
    });

    it('a change in an entry\'s other field is a difference', () => {
        const at = (t) => staged([SLOT(12, 3, { at: t }), ...PLAYED.slice(1)]);
        expect(digest(at(40))).not.toBe(digest(at(41)));
    });

    it('a list whose positions mean something keeps its order', () => {
        expect(digest(staged(PLAYED, { sealParts: [1, 4] }))).not.toBe(digest(staged(PLAYED)));
        expect(digest(staged(PLAYED, { slots: [0, 1] }))).not.toBe(digest(staged(PLAYED)));
        const delivered = (ts) => ({ ...staged(PLAYED), deliveries: ts.map((t) => ({ t })) });
        expect(digest(delivered([1, 2]))).not.toBe(digest(delivered([2, 1])));
    });

    it('hashing leaves the staging as it was', () => {
        const staging = staged(PLAYED);
        const before = structuredClone(staging);
        digest(staging);
        expect(staging).toEqual(before);
    });
});

describe('⛓ seedling-checkpoint-order-compare — the rest', () => {
    it('another goal or capability is another request', () => {
        const base = requestDigest(request(staged(PLAYED)));
        expect(requestDigest(request(staged(SORTED), { solverGoal: { kind: 'chest', id: 'd' } }))).not.toBe(base);
        expect(requestDigest(request(staged(SORTED), { capabilities: ['p4h'] }))).not.toBe(base);
    });

    it('a staging already in the sorted order hashes as before (an old checkpoint that matched still does)', () => {
        expect(stagingDigest(staged(SORTED))).toBe(digestOfText(canonicalDigestText(staged(SORTED))));
    });

    it('no staging, or one without the list, is handed back', () => {
        expect(stagingForCompare(null)).toBe(null);
        const bare = { a: 1 };
        expect(stagingForCompare(bare)).toBe(bare);
        expect(stagingDigest(null)).toBe(null);
    });
});

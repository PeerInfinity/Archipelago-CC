/**
 * ⛓⛓ rules-er-arrival-charges — EVERY PAIRING of the staircase pool (the wide sweep of `seedlingErStaircaseRules.test.js`): the n
 * cyclic matchings hold each stairsdown × stairsup pair exactly once, in both directions, and no staircase's rule depends on
 * where it leads. Two halves, so a shard can end one before the other; each ends on every arrival having been landed on.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import { staircaseContext, cyclicMatching, compileMatching, staircaseRules, arrivalCharges } from './seedlingErStaircaseRules.js';

let ctx;
const layouts = [];
beforeAll(async () => { ctx = await staircaseContext(); }, 300_000);

describe('every stairsdown × stairsup pairing, both directions', () => {
    it.each([0, 1])('half %i of the cyclic matchings compiles, sealed', (half) => {
        const n = ctx.downs.length;
        for (let k = half; k < n; k += 2) {
            const l = compileMatching(ctx, cyclicMatching(n, k));
            expect(l.unsealed, `matching ${k}`).toEqual([]);
            layouts.push(staircaseRules(ctx, l));
        }
    }, 600_000);
    it('covers every pairing once, and every rule is its departure part', () => {
        const n = ctx.downs.length;
        const pairs = layouts.flat().map((r) => `${r.id} -> ${r.partner}`);
        expect(new Set(pairs).size).toBe(pairs.length);
        expect(pairs.length).toBe(2 * n * n);
        expect(arrivalCharges(layouts)).toEqual([]);
    });
});

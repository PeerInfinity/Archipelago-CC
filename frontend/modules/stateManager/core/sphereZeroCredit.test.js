/**
 * Sphere-0 crediting in the spoiler test (`sphereZeroCredit.js`).
 *
 * Sphere 0's log inventory is the starting items PLUS what the world computed from them.
 * The spoiler test used to skip sphere 0 outright ("starting items already added during
 * init"), so a computed item's sphere-0 value was never credited and every later delta
 * landed on a short base. jakanddaxter's "Reachable Orbs" was the case in the corpus: 332 at
 * sphere 0, so the orb trades gated on 1530 never opened at 3.15 (1304 instead of 1636).
 *
 * The rows that ran the REAL worker spoiler test on that preset (here, and the through-3.15
 * half in sphereZeroCredit.slow.test.js) went with it (js-helpers-removal, 2026-11-29). It
 * was the ONLY committed sphere log whose sphere 0 resolved_items name an item its
 * base_items do not (measured over all 154 sphere logs then). The crediting is now held by
 * the unit rows below only.
 */

import { describe, expect, it } from 'vitest';

import { findUncreditedSphereZeroItems } from './sphereZeroCredit.js';

describe('findUncreditedSphereZeroItems', () => {
    const counts = (inv) => (name) => inv[name] ?? 0;

    it('credits what the live state lacks, and only that', () => {
        expect(findUncreditedSphereZeroItems({ 'Reachable Orbs': 332, Sword: 1 }, counts({ Sword: 1 })))
            .toEqual({ 'Reachable Orbs': 332 });
        expect(findUncreditedSphereZeroItems({ Arrows: 5 }, counts({ Arrows: 2 }))).toEqual({ Arrows: 3 });
    });

    it('credits nothing the init or a game hook already produced (Stardew "Received Progression Item")', () => {
        expect(findUncreditedSphereZeroItems({ 'Received Progression Item': 7 }, counts({ 'Received Progression Item': 7 })))
            .toEqual({});
        expect(findUncreditedSphereZeroItems({ Sword: 1 }, counts({ Sword: 2 }))).toEqual({});
    });

    it('a logged boolean flag counts as 1 (jakanddaxter "Reachable Orbs Fresh")', () => {
        expect(findUncreditedSphereZeroItems({ Fresh: true, Stale: false }, counts({}))).toEqual({ Fresh: 1 });
    });

    it('skips the names it is told to (accumulator targets in resolved mode)', () => {
        expect(findUncreditedSphereZeroItems({ 'Tradeable Orbs': 50, X: 1 }, counts({}), new Set(['Tradeable Orbs'])))
            .toEqual({ X: 1 });
    });

    it('an empty or missing log inventory credits nothing', () => {
        expect(findUncreditedSphereZeroItems({}, counts({}))).toEqual({});
        expect(findUncreditedSphereZeroItems(undefined, counts({}))).toEqual({});
    });
});

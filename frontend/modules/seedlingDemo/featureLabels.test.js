/**
 * featureLabels — Seedling's labels for the feature concepts, held to the game's class list (content sets C0; the
 * `entityBlocks.test.js` discipline).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ENTITY_CLASSES } from './levelWorld.js';
import { SEEDLING_FEATURE_LABELS } from './featureLabels.js';
import { FEATURE_CONCEPTS } from '../procgenCore/featureConcepts.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** ⛓ Every label tag the game's class list does not hold (empty when the labels are honest). */
export function unknownTags(labels, classes) {
    return Object.entries(labels).flatMap(([f, l]) => l.tags.filter((t) => !Object.prototype.hasOwnProperty.call(classes, t)).map((t) => `${f}:${t}`));
}

describe('the labels', () => {
    it('label every feature concept, and nothing else', () => {
        expect(Object.keys(SEEDLING_FEATURE_LABELS)).toEqual(Object.keys(FEATURE_CONCEPTS));
    });

    it('every tag is a class in levelWorld.ENTITY_CLASSES', () => {
        expect(unknownTags(SEEDLING_FEATURE_LABELS, ENTITY_CLASSES)).toEqual([]);
    });

    it('…and the check is live (mutation): a tag the game lacks is named', () => {
        const bad = { ...SEEDLING_FEATURE_LABELS, rope: { ...SEEDLING_FEATURE_LABELS.rope, tags: ['rope', 'vine'] } };
        expect(unknownTags(bad, ENTITY_CLASSES)).toEqual(['rope:vine']);
    });

    it('an empty label says why; every label cites a source; no tag is listed twice in one label', () => {
        for (const [f, l] of Object.entries(SEEDLING_FEATURE_LABELS)) {
            expect(typeof l.why === 'string' && l.why.length > 0, f).toBe(true);
            expect(typeof l.src === 'string' && l.src.length > 0, f).toBe(true);
            expect(new Set(l.tags).size, f).toBe(l.tags.length);
        }
    });

    it('is data only: it imports nothing (labels, no behaviour)', () => {
        expect(readFileSync(join(HERE, 'featureLabels.js'), 'utf8')).not.toMatch(/^\s*import\s/m);
    });
});

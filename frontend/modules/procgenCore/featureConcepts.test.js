/**
 * featureConcepts — the feature table, its one accessor, and its distance from the planner (content sets C0).
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { CONCEPTS, CONCEPT_KINDS, ConceptContractError } from './concepts.js';
import {
    FEATURE_CONCEPTS, FEATURE_KINDS, FEATURE_ONLY_KINDS, allConcepts, assertFeatureConcept, assertFeatureTable, isFeatureConcept,
} from './featureConcepts.js';
import { importClosure } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../..');

describe('the table', () => {
    it('holds the features plan § 3.1 list, refined by the census', () => {
        expect(Object.keys(FEATURE_CONCEPTS)).toEqual([
            'interior_exit', 'entry_gate', 'rule_gate', 'held_door', 'breakable_rock', 'light_pole', 'rope', 'one_sided_lock',
            'strike_action', 'button', 'latching_button', 'block_kind', 'block_sink', 'arrow_trap', 'lava_pull', 'pulser', 'moving_hazard',
        ]);
        expect(() => assertFeatureTable()).not.toThrow();
    });

    it('references the closure\'s kinds, and adds only passage and mechanism', () => {
        expect(FEATURE_KINDS.filter((k) => CONCEPT_KINDS.includes(k))).toEqual(['obstacle', 'hazard']);
        expect(FEATURE_ONLY_KINDS).toEqual(['passage', 'mechanism']);
        expect(FEATURE_ONLY_KINDS.filter((k) => CONCEPT_KINDS.includes(k))).toEqual([]);
    });

    it('allConcepts() is both tables, CONCEPTS unchanged in it; the coloured door stays CONCEPTS\'s', () => {
        const all = allConcepts();
        for (const [id, c] of Object.entries(CONCEPTS)) expect(all[id]).toBe(c);
        for (const [id, c] of Object.entries(FEATURE_CONCEPTS)) expect(all[id]).toBe(c);
        expect(Object.keys(all).length).toBe(Object.keys(CONCEPTS).length + Object.keys(FEATURE_CONCEPTS).length);
        expect(isFeatureConcept('door')).toBe(false);
        expect(isFeatureConcept('held_door')).toBe(true);
        expect(Object.isFrozen(all)).toBe(true);
    });
});

describe('refusals by name (mutation reds)', () => {
    it('an id both tables hold', () => {
        expect(() => assertFeatureTable({ ...FEATURE_CONCEPTS, door: FEATURE_CONCEPTS.held_door }))
            .toThrow(/"door" is both a feature concept and a concept in CONCEPTS/);
    });
    it('a kind neither the closure nor this table declares', () => {
        expect(() => assertFeatureConcept('x', { ...FEATURE_CONCEPTS.rope, kind: 'gadget' })).toThrow(ConceptContractError);
        expect(() => assertFeatureConcept('x', { ...FEATURE_CONCEPTS.rope, kind: 'gadget' })).toThrow(/declares kind "gadget"/);
    });
    it('a held or parameterised feature', () => {
        expect(() => assertFeatureConcept('x', { ...FEATURE_CONCEPTS.rope, item: { id: 'R' } })).toThrow(/carries `item`/);
    });
    it('a closure-kind row runs the closure\'s own assertConcept too', () => {
        expect(() => assertFeatureConcept('x', { ...FEATURE_CONCEPTS.block_sink, relations: { weakness: [] } }))
            .toThrow(/relation "weakness" must be a non-empty list/);
    });
    it('no name, no why', () => {
        expect(() => assertFeatureConcept('x', { kind: 'passage', presentation: {}, why: 'w' })).toThrow(/needs a `presentation` with a `name`/);
        expect(() => assertFeatureConcept('x', { kind: 'passage', presentation: { name: 'X' } })).toThrow(/needs a `why`/);
    });
});

describe('no planner reach (content-9\'s condition 1): the build-time selection path never sees a feature concept', () => {
    const PLANNER_SIDE = [
        'frontend/modules/procgenPipeline/conceptSelection.js',
        'frontend/modules/procgenPipeline/presetRun.js',
        'frontend/modules/procgenPipeline/procgenPipelineUI.js',
        'frontend/modules/procgenCore/substrateCapabilities.js',
    ];
    const FORBIDDEN = [
        'frontend/modules/procgenCore/featureConcepts.js',
        'frontend/modules/procgenCore/editHalf.js',
        'frontend/modules/mazeRoom/mazeDerivationStatus.js',
        'frontend/modules/seedlingDemo/featureLabels.js',
    ];
    /** ⛓ The forbidden modules a closure reaches, for a pin and its mutation red. */
    const reach = (files) => files.filter((f) => FORBIDDEN.includes(f));

    it.each(PLANNER_SIDE)('%s does not reach the feature table, the contract, the status or the labels', (root) => {
        expect(reach(importClosure(resolve(REPO, root)))).toEqual([]);
    });

    it('…and the pin is live: the closure walker does reach them from a module that imports them', () => {
        expect(reach(importClosure(resolve(REPO, 'frontend/modules/mazeRoom/mazeDerivationStatus.js'))))
            .toEqual(['frontend/modules/mazeRoom/mazeDerivationStatus.js', 'frontend/modules/procgenCore/editHalf.js']);
    });

    it('the planner-side files never NAME them either (a dynamic import would escape the static walk)', () => {
        for (const root of PLANNER_SIDE) {
            const src = readFileSync(resolve(REPO, root), 'utf8');
            expect(src, root).not.toMatch(/featureConcepts|allConcepts|editHalf|mazeDerivationStatus|featureLabels|featureRealisations/);
        }
    });
});

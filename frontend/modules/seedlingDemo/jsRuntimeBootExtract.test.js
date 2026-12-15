/**
 * ⛓ SOLVE AHEAD — THE BOOT EXTRACT IS BYTE-UNCHANGED (js-28's condition 1). `jsRuntimeCore.boot()` now composes its
 * non-tape staging through the exported pure `composeBootStaging` (and folds through `runBankableClears`,
 * `foldRunFlags`, `foldRunSaves`, `runSlotOrder`), so a prediction of the next arrival's boot composes the SAME
 * staging. The scenario (`jsRuntimeBootExtract.scenario.js`: keys, seal log, totem parts, flags incl. Health, slot
 * order, a banked clear, the gameplay stream, the carried clock, six boots) was recorded from the code BEFORE the
 * extract (`fixtures/js-boot-extract-golden.json`); every boot's staging, its declared rng seed (the stream's state at
 * that boot, so consecutive boots pin the stepping too) and the page's boot events deep-equal it.
 *
 * ── THE MUTATION LIST (run during development; the reds quoted in the as-built) ──
 *   m13 `composeBootStaging` stages keys unsorted                          → red (save.keys)
 *   m14 `boot()` no longer steps the stream after a non-tape boot          → red (every later rng.seed)
 *   m15 `foldRunSaves` starts from earnedBefore + 1                        → red (save.seal_parts [5] vs [5,0])
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { bootExtractScenario } from './jsRuntimeBootExtract.scenario.js';

const GOLDEN = JSON.parse(readFileSync(new URL('./fixtures/js-boot-extract-golden.json', import.meta.url), 'utf8'));

describe('⛓ SOLVE AHEAD — the boot extract is byte-unchanged', () => {
    it('every boot of the scenario stages exactly what the code before the extract staged (staging, rng seed, boot events)', () => {
        const now = bootExtractScenario();
        expect(now.events).toEqual(GOLDEN.events);
        expect(now.boots.map((b) => b.label)).toEqual(GOLDEN.boots.map((b) => b.label));
        for (const [i, b] of now.boots.entries()) expect(b, GOLDEN.boots[i].label).toEqual(GOLDEN.boots[i]);
        // the scenario reaches every ledger it is meant to pin (a vacuous golden would pin nothing)
        const last = GOLDEN.boots.at(-1).staging;
        expect(last.save.keys.length && last.save.totem_parts.length && last.save.seal_parts.length > 1).toBeTruthy();
        expect(last.persistence.length).toBeGreaterThan(0);
        expect(last.inventory_slots.length).toBeGreaterThan(1);
        expect(last.seam.hits_max).toBe(6);
        expect(new Set(GOLDEN.boots.map((b) => b.staging.rng.seed)).size).toBe(GOLDEN.boots.length);
    });
});

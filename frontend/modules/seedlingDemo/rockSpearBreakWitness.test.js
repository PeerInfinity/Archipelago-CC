/**
 * fidelity SPEARROCK: the solver's plans for a run with the Ghost Spear and no sword, played on the game
 * (`probe-seedling-rock-equip.mjs --record`), are the model tick for tick: the player, the level, the hits, the rock's flag
 * and the selected slot. So the original breaks an ordinary rock with a thrust.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compareFireBreak, fireBreakModelSamples } from './fidelityFireBreak.js';
import { compareRockEquipSlots, rockEquipBootSelection, rockEquipModelSlots, rockEquipPlan } from './rockBreakEquipRows.js';
import { withRockSpearBreak } from './rockSpearBreak.js';
import { ROCKSPEAR_WITNESS_DIR, ROCKSPEAR_WITNESSES } from './rockSpearBreakRows.js';

const recorded = ROCKSPEAR_WITNESSES.map((w) => [w.name, w, join(ROCKSPEAR_WITNESS_DIR, `${w.name}.json`)]);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

describe('SPEARROCK — the plans on the game', () => {
    it('every row has its recording', () => {
        expect(recorded.filter(([, , path]) => !existsSync(path)).map(([name]) => name)).toEqual([]);
    });
    it.each(recorded)('%s: the game is the model on every sampled tick, and the rock goes', async (name, w, path) => {
        const rec = read(path);
        expect(rec.samples.length).toBeGreaterThan(rec.tape.tick_count / 2);
        const model = await fireBreakModelSamples(rec.tape, {});
        expect(compareFireBreak(rec.samples, model.samples, w.rocks.map((r) => r.tag))).toEqual([]);
        const slots = await rockEquipModelSlots(rec.tape);
        expect(compareRockEquipSlots(rec.samples, slots)).toEqual([]);
        expect(rockEquipBootSelection(rec.samples, slots, rec.equips, rec.tape.equips.slice(1))).toEqual([]);
        expect(rec.tape.equips).toHaveLength(1 + w.equips);
        for (const { tag } of w.rocks) {
            expect(rec.samples.some((s) => s.level === w.boot.level && s.cleared.includes(tag))).toBe(true);
        }
        expect(rec.samples.every((s) => !s.hits)).toBe(true);
        expect(rec.end.level).toBe(w.to);
    });
    it.each(recorded)('%s: the recorded tape is the plan the solver makes today', async (name, w, path) => {
        // set for the whole solve: `rockEquipPlan` is async and `withRockSpearBreak` restores after it settles
        const { tape } = await withRockSpearBreak(true, () => rockEquipPlan(w));
        const rec = read(path);
        expect(tape.inputs).toEqual(rec.tape.inputs);
        expect(tape.equips).toEqual(rec.tape.equips);
    });
});

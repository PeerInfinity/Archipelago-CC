/**
 * hammer-phase ROCK-EQUIP: the solver's plans played on the game (`probe-seedling-rock-equip.mjs --record`) are the
 * model, tick for tick: the player, the level, the hits, the rock flags, and the slot the game itself has selected.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { solveFromTape } from './jsRuntimeSolver.js';
import { arrivalSolveRequest } from './wasmArrival.js';
import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { withRockBreakEquip } from './rockBreakEquip.js';
import { compareFireBreak, fireBreakModelSamples } from './fidelityFireBreak.js';
import { ROCKEQUIP_WITNESS_DIR, ROCKEQUIP_WITNESSES, compareRockEquipSlots, rockEquipBootSelection, rockEquipModelSlots, rockEquipPlan,
    rockEquipStaging }
    from './rockBreakEquipRows.js';

const recorded = ROCKEQUIP_WITNESSES.map((w) => [w.name, w, join(ROCKEQUIP_WITNESS_DIR, `${w.name}.json`)]);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

describe('ROCK-EQUIP — the plans on the game', () => {
    it('every row has its recording', () => {
        expect(recorded.filter(([, , path]) => !existsSync(path)).map(([name]) => name)).toEqual([]);
    });
    it.each(recorded)('%s: the game is the model on every sampled tick, the selected slot included', async (name, w, path) => {
        const rec = read(path);
        expect(rec.samples.length).toBeGreaterThan(rec.tape.tick_count / 2);
        const model = await fireBreakModelSamples(rec.tape, {});
        expect(compareFireBreak(rec.samples, model.samples, w.rocks.map((r) => r.tag))).toEqual([]);
        const slots = await rockEquipModelSlots(rec.tape);
        expect(compareRockEquipSlots(rec.samples, slots)).toEqual([]);
        // the staging's selection, applied within tick 0 (the tape's first equip; the rest are the solver's)
        expect(rockEquipBootSelection(rec.samples, slots, rec.equips, rec.tape.equips.slice(1))).toEqual([]);
        expect(rec.equips.map(({ t, slot }) => ({ t, slot }))).toEqual(rec.tape.equips);
        // the blade was in the game's hand between the two equips, and the held item before and after
        const [held, blade, back] = rec.tape.equips;
        expect(rec.samples.some((s) => s.primary === blade.slot && s.t > blade.t && s.t < back.t)).toBe(true);
        expect(rec.samples.at(-1).primary).toBe(held.slot);
        expect(rec.samples.every((s) => !s.hits)).toBe(true);
        expect(rec.end.level).toBe(w.to);
    });
    it.each(recorded)('%s: the recorded tape is the plan the solver makes today', async (name, w, path) => {
        const { tape } = await rockEquipPlan(w);
        const rec = read(path);
        expect(tape.inputs).toEqual(rec.tape.inputs);
        expect(tape.equips).toEqual(rec.tape.equips);
    });
});

/** The break is the whole goal, so the item comes back after the plan's last key: the page's own solve adds the tick it needs. */
describe('ROCK-EQUIP — the page\'s own solve', () => {
    it('L0\'s rock with the Wand in hand: the plan ends on one idle tick that carries the re-selection', async () => {
        const SRC = atlasLevelSource();
        const w = ROCKEQUIP_WITNESSES[0];
        const staging = await rockEquipStaging(w);
        const plan = withRockBreakEquip(true, () => solveFromTape(arrivalSolveRequest({ staging, solverGoal: w.goals[0],
            levelSource: SRC, records: new Map(), scratchPersistence: true })));
        expect(plan.trailingEquip).toBe(true);
        expect(plan.solution.at(-1).size).toBe(0);
        expect(Math.max(...plan.equipsAt.keys())).toBe(plan.solution.length - 1);
        const run = createRunForStaging(staging, SRC, { scratchPersistence: true });
        const wand = run.progress('primary');
        plan.solution.forEach((keys, i) => {
            if (plan.equipsAt.has(i)) run.equipNow(plan.equipsAt.get(i));
            run.advance(keys);
        });
        expect(run.entities('brokenRocks').has('breakablerock@80,112')).toBe(true);
        expect(run.progress('primaryWeapon')).toBe('wand');
        expect(run.progress('primary')).toBe(wand);
    });
});

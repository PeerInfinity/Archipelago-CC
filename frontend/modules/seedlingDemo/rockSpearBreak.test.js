/**
 * fidelity SPEARROCK (`rockSpearBreak.ROCK_SPEAR_BREAK`, ON): a run with the Ghost Spear and no sword breaks an ordinary
 * rock with a thrust, and no other run changes.
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { SolverRefusal, solveSegment, stanceHypothesisProbe } from './solverBot.js';
import { INVENTORY_ITEM_IDS } from './tapeFormat.js';
import { ROCK_SPEAR_BREAK, ROCK_SPEAR_BREAK_DEFAULT, rockSpearSlot, withRockSpearBreak } from './rockSpearBreak.js';
import { L0_BOOT, L0_ROCK, rockEquipStaging, rockGoal } from './rockBreakEquipRows.js';
import { L3_BOOT, L3_DOOR } from './rockSpearBreakRows.js';

const SRC = atlasLevelSource();
const L0_ID = 'breakablerock@80,112';
const L3_ID = 'breakablerock@96,112';
const SPEAR = INVENTORY_ITEM_IDS.spear;

async function solve(on, items, select, { boot = L0_BOOT, goals = [L0_ROCK], fork = true } = {}) {
    const staging = await rockEquipStaging({ name: 'rockspear', boot, items, select });
    const makeRun = () => createRunForStaging(staging, SRC);
    const run = makeRun();
    return withRockSpearBreak(on, () => {
        let out = null;
        let refusal = null;
        try {
            out = solveSegment({ run, goals: goals.map((g) => ({ ...g })), name: 'rockspear', boot, dashMode: 'all',
                ...(fork ? { forkRun: makeRun } : {}) });
        } catch (e) {
            if (!(e instanceof SolverRefusal)) throw e;
            refusal = e;
        }
        return { run, out, refusal, hits: run.ledger('playerHits').length,
            held: run.progress('inventorySlots')[run.progress('primary')], brk: out?.records.find((r) => r.strategy === 'break') ?? null };
    });
}
const keysOf = (out) => out.perTick.map((h) => [...h].join('+'));

describe('SPEARROCK — the switch and who it serves', () => {
    it.skipIf(process.env.SEEDLING_ROCK_SPEAR_BREAK)('ships ON, and the solve worker knows its env name', () => {
        expect(ROCK_SPEAR_BREAK_DEFAULT).toBe(true);
        expect(ROCK_SPEAR_BREAK.enabled).toBe(ROCK_SPEAR_BREAK_DEFAULT);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_ROCK_SPEAR_BREAK');
    });
    it('the Spear and neither sword; never OFF, never without its slot', () => {
        const slots = [INVENTORY_ITEM_IDS.wand, SPEAR];
        withRockSpearBreak(true, () => {
            expect(rockSpearSlot({ hasSpear: true }, slots)).toBe(slots.indexOf(SPEAR));
            expect(rockSpearSlot({ hasSpear: true, hasSword: true }, slots)).toBe(-1);
            expect(rockSpearSlot({ hasSpear: true, hasGhostSword: true }, slots)).toBe(-1);
            expect(rockSpearSlot({ hasWand: true }, slots)).toBe(-1);
            expect(rockSpearSlot({ hasSpear: true }, [])).toBe(-1);
        });
        withRockSpearBreak(false, () => expect(rockSpearSlot({ hasSpear: true }, slots)).toBe(-1));
    });
});

describe('SPEARROCK — the rock', () => {
    it('L3 with the Conch and the Spear (the shuffled game\'s stop): OFF refuses by name, ON walks out to L11 unhit', async () => {
        const w = { boot: L3_BOOT, goals: [L3_DOOR] };
        const off = await solve(false, ['hasConch', 'hasSpear'], 'spear', w);
        expect(off.refusal.message).toMatch(/breakablerock@96,112 cannot be broken by this run/);
        const on = await solve(true, ['hasConch', 'hasSpear'], 'spear', w);
        expect(on.refusal).toBeNull();
        expect(on.run.level).toBe(11);
        expect(on.hits).toBe(0);
        expect(on.brk).toMatchObject({ target: L3_ID, weapon: 'spear' });
        expect(on.out.equips).toEqual([]);
    });
    it('L3 from the latched L11 door (the step-off): the rock is broken from the door', async () => {
        const on = await solve(true, ['hasSpear'], 'spear', { boot: { level: 3, x: 96, y: 128 }, goals: [L3_DOOR] });
        expect(on.refusal).toBeNull();
        expect(on.run.level).toBe(11);
        expect(on.brk.weapon).toBe('spear');
    });
    it('another item in hand: the Spear is selected for the thrust and that item held again', async () => {
        const on = await solve(true, ['hasSpear', 'hasWand'], 'wand');
        expect(on.refusal).toBeNull();
        expect([...on.run.entities('brokenRocks')]).toEqual([L0_ID]);
        expect(on.held).toBe(INVENTORY_ITEM_IDS.wand);
        const [take, back] = on.out.equips;
        expect(on.out.equips).toHaveLength(2);
        expect(on.run.progress('inventorySlots')[take.slot]).toBe(SPEAR);
        expect(take.t).toBe(on.brk.pressedAt);
        expect(back.t).toBeGreaterThan(on.brk.pressedAt);
    });
    it('a ghost rock stays a wall for the Spear: the thrust would land and do nothing', async () => {
        const w = { boot: L3_BOOT, goals: [rockGoal(3, 1, 0, 64, 'breakablerockghost')] };
        const on = await solve(true, ['hasConch', 'hasSpear'], 'spear', w);
        expect(on.refusal.message).toMatch(/GHOST SWORD/);
        expect([...on.run.entities('brokenRocks')]).not.toContain('breakablerockghost@0,64');
    });
    it('a body that reaches the standing player inside the wait refuses the thrust: L73\'s lavarunner', async () => {
        const on = await solve(true, ['hasConch', 'hasFeather', 'hasShield', 'hasSpear'], 'spear',
            { boot: { level: 73, x: 64, y: 16 }, goals: [rockGoal(73, 0, 64, 48)] });
        expect(on.refusal.message).toMatch(/a spear thrust at breakablerock@64,48 .* the player is HIT/);
        expect(on.hits).toBe(0);
    });
    it('a solve without a fork refuses the thrust and presses nothing', async () => {
        const on = await solve(true, ['hasSpear'], 'spear', { fork: false });
        expect(on.refusal.message).toMatch(/a spear thrust at breakablerock@80,112 .* no fork/);
        expect([...on.run.entities('brokenRocks')]).toEqual([]);
    });
    it('a rock is in the stance hypothesis of a run with the Spear, as it is with the Sword', async () => {
        const rocks = async (on, items) => {
            const staging = await rockEquipStaging({ name: 'rockspear', boot: L0_BOOT, items, select: null });
            return withRockSpearBreak(on, () => stanceHypothesisProbe(createRunForStaging(staging, SRC)).filter((h) => h.kind === 'rock').map((h) => h.id));
        };
        const sword = await rocks(true, ['hasSword']);
        expect(sword).toContain(L0_ID);
        expect(await rocks(true, ['hasSpear'])).toEqual(sword);
        expect(await rocks(false, ['hasSpear'])).toEqual([]);
    });
});

describe('SPEARROCK — every other run is as it was', () => {
    // (a Ghost Sword takes the Spear's slot away: those rows start with whatever the game selects)
    it.each([
        [['hasSword'], 'sword'], [['hasSword', 'hasSpear'], 'spear'], [['hasSword', 'hasGhostSword', 'hasSpear'], null],
        [['hasFire'], 'fire'], [['hasFire', 'hasSpear'], 'fire'],
    ])('%j, the %s in hand: ON plans what OFF plans, tick for tick', async (items, select) => {
        const [off, on] = [await solve(false, items, select), await solve(true, items, select)];
        expect(off.out).not.toBeNull();
        expect(keysOf(on.out)).toEqual(keysOf(off.out));
        expect(on.out.records).toEqual(off.out.records);
        expect(on.out.equips).toEqual(off.out.equips);
    });
    it.each([[['hasWand'], 'wand'], [['hasGhostSword', 'hasSpear'], null]])(
        '%j, the %s in hand: ON refuses in the words OFF uses', async (items, select) => {
            const [off, on] = [await solve(false, items, select), await solve(true, items, select)];
            expect(off.refusal).not.toBeNull();
            expect(on.refusal?.message).toBe(off.refusal.message);
        });
});

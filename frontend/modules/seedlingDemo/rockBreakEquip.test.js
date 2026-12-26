/**
 * hammer-phase ROCK-EQUIP (`rockBreakEquip.ROCK_BREAK_EQUIP`, OFF): a run that holds the Sword and has another item in
 * hand takes the blade to a rock and puts that item back.
 *
 * ── MUTANTS (copy + edit + run + restore) ──
 *   m1 `rockBladeFor` ignores the switch's callers' Sword test (`!inventory?.hasSword` dropped) -> "no Sword" reds
 *   m2 `rockBladeFor` answers 'sword' for a run that owns the Ghost Sword                       -> the Ghost Sword rows red
 *   m3 `equipRockBlade` never restores                                                          -> "held again" rows red
 *   m4 `execBreak`'s refusal does not restore                                                   -> "a refusal after the equip" reds
 *   m5 `rockBladeToTake` ungated (the switch test dropped)                                      -> the OFF rows red
 *   m6 the step-off hands no `equip`                                                            -> "L3's pocket" reds
 *   m7 the route reader keeps `weapon !== 'sword'` alone                                        -> "L15" reds
 *   m8 the bait asks no blade                                                                   -> "L41" reds
 *   m9 no idle tick for a slot that has not arrived                                             -> "a slot a tick late" reds
 *   m10 `rockHypothesis` asks                                                                   -> "L40's rocks" reds
 *   m11 the route's `press` search asks                                                         -> "L40's rocks" reds
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { GHOSTSWORD_PRESS } from './ghostSword.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { SolverRefusal, STRATEGY_EXECUTORS, solveSegment, stanceHypothesisProbe } from './solverBot.js';
import { INVENTORY_ITEM_IDS } from './tapeFormat.js';
import {
    ROCK_BREAK_EQUIP, ROCK_BREAK_EQUIP_COUNTS, ROCK_BREAK_EQUIP_DEFAULT, resetRockBreakEquipCounts, rockBladeFor,
    withRockBreakEquip,
} from './rockBreakEquip.js';
import { L0_BOOT, L0_ROCK, rockEquipStaging } from './rockBreakEquipRows.js';

const SRC = atlasLevelSource();
const ROCK = 'breakablerock@80,112';
const exit = (x, y) => ({ kind: 'reach-exit', exit: { x, y } });

async function solve(on, items, select, { boot = L0_BOOT, goals = [L0_ROCK] } = {}) {
    const staging = await rockEquipStaging({ name: 'rockequip', boot, items, select });
    const makeRun = () => createRunForStaging(staging, SRC);
    const run = makeRun();
    resetRockBreakEquipCounts();
    return withRockBreakEquip(on, () => {
        let out = null;
        let refusal = null;
        try {
            out = solveSegment({ run, goals: goals.map((g) => ({ ...g })), name: 'rockequip', boot, dashMode: 'all',
                forkRun: makeRun });
        } catch (e) {
            if (!(e instanceof SolverRefusal)) throw e;
            refusal = e;
        }
        return { run, out, refusal, held: run.progress('inventorySlots')[run.progress('primary')],
            counts: structuredClone(ROCK_BREAK_EQUIP_COUNTS) };
    });
}
const keysOf = (out) => out.perTick.map((h) => [...h].join('+'));
const hits = (run) => run.ledger('playerHits').length;

describe('ROCK-EQUIP — the switch and its rule', () => {
    it.skipIf(process.env.SEEDLING_ROCK_BREAK_EQUIP)('ships OFF, and the solve worker knows its env name', () => {
        expect(ROCK_BREAK_EQUIP_DEFAULT).toBe(false);
        expect(ROCK_BREAK_EQUIP.enabled).toBe(ROCK_BREAK_EQUIP_DEFAULT);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_ROCK_BREAK_EQUIP');
    });
    it('the blade: the Sword, or the Ghost Sword once it is owned and its press is modelled, never the plain one after it', () => {
        const S = { hasSword: true };
        const G = { hasSword: true, hasGhostSword: true };
        for (const w of ['wand', 'spear', 'fire', null]) {
            expect(rockBladeFor(S, w, true)).toBe('sword');
            expect(rockBladeFor(G, w, true)).toBe('ghostsword');
            expect(rockBladeFor(G, w, false)).toBeNull();
            expect(rockBladeFor({}, w, true)).toBeNull();
            expect(rockBladeFor({ hasGhostSword: true }, w, true)).toBeNull();
        }
        for (const w of ['sword', 'ghostsword']) expect(rockBladeFor(G, w, true)).toBeNull();
    });
});

describe('ROCK-EQUIP — a rock in a room without strike bodies (L0)', () => {
    it.each([['wand'], ['spear']])('the %s in hand: OFF refuses; ON the Sword is taken for the press and the item held again',
        async (item) => {
            const items = ['hasSword', item === 'wand' ? 'hasWand' : 'hasSpear'];
            const off = await solve(false, items, item);
            expect(off.refusal.message).toMatch(new RegExp(`fires \`${item}\`, and only the plain SWORD breaks a rock`));
            const on = await solve(true, items, item);
            expect(on.refusal).toBeNull();
            expect([...on.run.entities('brokenRocks')]).toEqual([ROCK]);
            expect(on.held).toBe(INVENTORY_ITEM_IDS[item]);
            expect(hits(on.run)).toBe(0);
            const rec = on.out.records.find((r) => r.strategy === 'break');
            const [take, back] = on.out.equips;
            expect(on.out.equips).toHaveLength(2);
            expect(on.run.progress('inventorySlots')[take.slot]).toBe(INVENTORY_ITEM_IDS.sword);
            expect(take.t).toBeLessThanOrEqual(rec.pressedAt);
            expect(back.t).toBe(rec.pressedAt + 20);
            expect(on.counts).toMatchObject({ asked: { resolve: 1, break: 1 }, equipped: { break: 1 }, restored: { break: 1 } });
        });
    it('the Ghost Sword owned, the Wand in hand: ON the Ghost Sword is the blade taken', async () => {
        const on = await solve(true, ['hasSword', 'hasGhostSword', 'hasWand'], 'wand');
        expect(on.refusal).toBeNull();
        expect(on.run.progress('inventorySlots')).not.toContain(INVENTORY_ITEM_IDS.sword);
        expect(on.run.progress('inventorySlots')[on.out.equips[0].slot]).toBe(INVENTORY_ITEM_IDS.ghostsword);
        expect(on.held).toBe(INVENTORY_ITEM_IDS.wand);
    });
    it('the Ghost Sword owned and its press not modelled: ON refuses what OFF refuses', async () => {
        // the switch is held until both solves are over (`withGhostSwordPress` would restore it at the first await)
        const was = GHOSTSWORD_PRESS.enabled;
        GHOSTSWORD_PRESS.enabled = false;
        try {
            const off = await solve(false, ['hasSword', 'hasGhostSword', 'hasWand'], 'wand');
            const on = await solve(true, ['hasSword', 'hasGhostSword', 'hasWand'], 'wand');
            expect(off.refusal).not.toBeNull();
            expect(on.refusal?.message).toBe(off.refusal.message);
            expect(on.counts.equipped.break).toBe(0);
        } finally {
            GHOSTSWORD_PRESS.enabled = was;
        }
    });
    it('no Sword: ON refuses in the words OFF uses, and nothing is asked', async () => {
        const [off, on] = [await solve(false, ['hasWand'], 'wand'), await solve(true, ['hasWand'], 'wand')];
        expect(off.refusal).not.toBeNull();
        expect(on.refusal.message).toBe(off.refusal.message);
        expect(on.counts.asked.resolve).toBe(0);
    });
    it('a blade already in hand: ON plans what OFF plans, tick for tick, and nothing is asked', async () => {
        for (const [items, select] of [[['hasSword', 'hasWand'], null], [['hasSword', 'hasGhostSword', 'hasWand'], null]]) {
            const [off, on] = [await solve(false, items, select), await solve(true, items, select)];
            expect(off.out).not.toBeNull();
            expect(keysOf(on.out)).toEqual(keysOf(off.out));
            expect(on.out.records).toEqual(off.out.records);
            expect(on.out.equips).toEqual(off.out.equips);
            expect(Object.values(on.counts.asked).every((n) => n === 0)).toBe(true);
        }
    });
});

describe('ROCK-EQUIP — the other readers', () => {
    it('L3\'s pocket (the step-off from a latched door): the rock is broken from the door and the Wand is held again', async () => {
        const w = { boot: { level: 3, x: 96, y: 128 }, goals: [exit(96, 128)] };
        expect((await solve(false, ['hasSword', 'hasWand'], 'wand', w)).refusal).not.toBeNull();
        const on = await solve(true, ['hasSword', 'hasWand'], 'wand', w);
        expect(on.run.level).toBe(11);
        expect(on.held).toBe(INVENTORY_ITEM_IDS.wand);
    });
    it('L15 (the block route): two rocks broken between the shoves, the Wand held between them; the Ghost Sword keeps them walls', async () => {
        const w = { boot: { level: 15, x: 48, y: 64 }, goals: [exit(144, 16)] };
        expect((await solve(false, ['hasSword', 'hasWand'], 'wand', w)).refusal).not.toBeNull();
        const on = await solve(true, ['hasSword', 'hasWand'], 'wand', w);
        expect(on.run.level).toBe(16);
        const shove = on.out.records.find((r) => r.strategy === 'shove');
        expect(shove.steps.map((s) => s.verb)).toEqual(['shove', 'break', 'shove', 'break', 'shove']);
        expect(on.out.equips.map((e) => on.run.progress('inventorySlots')[e.slot]))
            .toEqual(['sword', 'wand', 'sword', 'wand'].map((i) => INVENTORY_ITEM_IDS[i]));
        const ghost = await solve(true, ['hasSword', 'hasGhostSword', 'hasWand'], 'wand', w);
        expect(ghost.refusal).not.toBeNull();
        expect(ghost.counts.equipped.break).toBe(0);
    });
    it('L41 (the bait\'s shield swing): OFF the shield stands; ON it falls, and the Wand is held again', async () => {
        const w = { boot: { level: 41, x: 16, y: 160 }, goals: [{ kind: 'collect-placement', placement: { x: 240, y: 144 } }] };
        const items = ['hasSword', 'hasShield', 'hasTorch', 'canSwim', 'hasWand'];
        const SHIELD = ['breakablerock@224,64', 'breakablerock@224,80'];
        const off = await solve(false, items, 'wand', w);
        expect(off.refusal.message).toMatch(/still stood 40 ticks after the swing began/);
        const on = await solve(true, items, 'wand', w);
        // the room's next wall is the wandlock, with a blade in hand too (`fidelityCrusherPress.test.js`)
        expect(on.refusal.message).not.toMatch(/still stood 40 ticks/);
        for (const id of SHIELD) expect(on.run.entities('brokenRocks').has(id)).toBe(true);
        expect(on.counts).toMatchObject({ equipped: { bait: 1 }, restored: { bait: 1 } });
        expect(on.held).toBe(INVENTORY_ITEM_IDS.wand);
    });
    it('L40\'s rocks stay walls to a stance and to a block pushed onto a button: neither asks for the blade', async () => {
        const probe = async (on, select) => {
            const staging = await rockEquipStaging({ boot: { level: 40, x: 848, y: 16 }, items: ['hasSword', 'hasWand'], select });
            const run = createRunForStaging(staging, SRC);
            return withRockBreakEquip(on, () => {
                resetRockBreakEquipCounts();
                const listed = stanceHypothesisProbe(run);
                return { listed, rocks: listed.filter((h) => h.kind === 'rock').length, counts: structuredClone(ROCK_BREAK_EQUIP_COUNTS) };
            });
        };
        expect((await probe(false, null)).rocks).toBeGreaterThan(0);
        const [off, on] = [await probe(false, 'wand'), await probe(true, 'wand')];
        expect(off.rocks).toBe(0);
        expect(on.listed).toEqual(off.listed);
        expect(on.counts.reads).toBe(0);
    });
    it('a ghost rock without the Ghost Sword keeps its own refusal, whatever is in hand', async () => {
        const run = createRunForStaging(await rockEquipStaging({ boot: { level: 3, x: 96, y: 128 },
            items: ['hasSword', 'hasWand'], select: 'wand' }), SRC);
        const ghosts = (run.world.solids ?? []).filter((s) => s.rockId?.startsWith('breakablerockghost'));
        expect(ghosts.length).toBeGreaterThan(0);
        const listed = withRockBreakEquip(true, () => stanceHypothesisProbe(run).map((h) => h.id));
        for (const g of ghosts) expect(listed).not.toContain(g.rockId);
    });
    it('a room WITH strike bodies (L30): the walk already takes the blade and keeps it, ON as OFF', async () => {
        const w = { boot: { level: 30, x: 16, y: 128 }, goals: [{ kind: 'reach-pit', pit: { tx: 3, ty: 14, x: 48, y: 224 } }] };
        const [off, on] = [await solve(false, ['hasSword', 'hasWand'], 'wand', w), await solve(true, ['hasSword', 'hasWand'], 'wand', w)];
        expect(off.out).not.toBeNull();
        expect(keysOf(on.out)).toEqual(keysOf(off.out));
        expect(on.held).toBe(INVENTORY_ITEM_IDS.sword);
        expect(on.counts.equipped.break).toBe(0);
    });
});

describe('ROCK-EQUIP — the executor alone', () => {
    /** The L3 pocket: the rock is in reach of the boot, so the verb runs with no walk. */
    const pocket = async (select = 'wand') => {
        const run = createRunForStaging(await rockEquipStaging({ boot: { level: 3, x: 96, y: 128 },
            items: ['hasSword', 'hasWand'], select }), SRC);
        const solid = run.world.solids.find((s) => s.rockId === 'breakablerock@96,112');
        return { run, order: { rock: solid.rockId, target: { ...solid.rect }, stance: null, wait: 20, rejected: [] } };
    };
    const play = (run, order, ctx, view = run) => withRockBreakEquip(true, () => {
        const perTick = [];
        try { return { perTick, rec: STRATEGY_EXECUTORS.break(view, perTick, order, { what: 'row', ...ctx }) }; }
        catch (e) { if (!(e instanceof SolverRefusal)) throw e; return { perTick, refusal: e }; }
    });
    it('a caller that cannot select a slot is refused in today\'s words, with nothing pressed', async () => {
        const { run, order } = await pocket();
        const r = play(run, order, {});
        expect(r.refusal.message).toMatch(/fires `wand`, and only the plain SWORD breaks a rock/);
        expect(r.perTick).toEqual([]);
    });
    it('a refusal after the equip puts the old item back first', async () => {
        const { run, order } = await pocket();
        const before = run.progress('primary');
        const equips = [];
        const r = play(run, { ...order, rock: 'breakablerock@0,0' }, { equip: (s) => { equips.push(s); run.equipNow(s); } });
        expect(r.refusal.message).toMatch(/still in the world/);
        expect(equips).toHaveLength(2);
        expect(run.progress('primary')).toBe(before);
    });
    it('a slot a tick late: one idle tick, then the blade', async () => {
        const { run, order } = await pocket();
        const real = run.progress.bind(run);
        const late = new Proxy(run, { get: (t, k) => (k === 'progress'
            ? (what) => (what === 'inventorySlots' && t.ticksCompleted === 0
                ? real(what).filter((id) => id !== INVENTORY_ITEM_IDS.sword) : real(what))
            : Reflect.get(t, k)) });
        const equips = [];
        const r = play(run, order, { equip: (s) => { equips.push([run.ticksCompleted, s]); run.equipNow(s); } }, late);
        expect(r.refusal).toBeUndefined();
        expect([...r.perTick[0]]).toEqual([]);
        expect(equips[0]).toEqual([1, real('inventorySlots').indexOf(INVENTORY_ITEM_IDS.sword)]);
        expect(run.entities('brokenRocks').has(order.rock)).toBe(true);
    });
});

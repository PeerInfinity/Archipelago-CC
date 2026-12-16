/**
 * ⛓ hammer-phase WAND EQUIP ARM — the `wand-window` rung's equip arm (`SEEDLING_WAND_WINDOW_EQUIP`, ON by default).
 *
 * OFF the rung refuses at its weapon gate on a run whose selected weapon is not the wand. ON, a run that holds the
 * plain wand in a slot selects it on the press tick (a `Main.primary` write, no tick) and selects the slot it arrived
 * with again once the shot has left; every fork check is the rung's own. Report:
 * `CC/docs/cloud-reports/seedling-hammer-wand-equip.md`.
 *
 * Witnesses:
 *   - fidelity W74's L74 staging (`fixtures/wandchaserhit-witness/l74-wand-noshield-*`) with FIRE selected (slot 0):
 *     refused OFF at the weapon gate, solved ON (104 ticks, 0 model hits); the tapes in `fixtures/wandequip-witness/`
 *     played twice each on fresh p4h pages (`game-rows.json`: GAME YES, 0 hits, 0 contact ticks, the WandShot at t38).
 *   - two seed-1 route legs, by key (`route-legs-l74-darkshield.json`), with the route's selection (the sword): the arm
 *     is asked, forks, keeps nothing (each fork's chaser re-catches the player after its 30-tick window), and the
 *     legs solve exactly as OFF.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { atlasLevelSource } from './levelSource.js';
import { INVENTORY_ITEM_IDS, inventorySlotsFor, parseTape } from './tapeFormat.js';
import { solveStaging, stagingFromTape } from './tapeRunner.js';
import { liveOf, replayTape, solveFromTape } from './jsRuntimeSolver.js';
import { withContactFidelity } from './contactFidelity.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { arrivalSolverGoal } from './wasmArrival.js';
import { mountedRecordsOf } from './wasmWalkTape.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { atlasLocationGoal } from '../flashPanel/seedlingPlaybackController.js';
import { l25Sets } from './fidelityL25ApItem.js';
import {
    WAND_CHASER_WINDOW_COUNTS, WAND_WINDOW_EQUIP, WAND_WINDOW_EQUIP_COUNTS, WAND_WINDOW_EQUIP_DEFAULT,
    deriveWandWindowPass, resetWandChaserWindowCounts, resetWandWindowEquipCounts, wandWindowEquipSlot,
    withWandChaserWindow, withWandWindowEquip,
} from './wandChaserWindow.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const FIDELITY = join(HERE, 'fixtures', 'wandchaserhit-witness');
const WITNESS = join(HERE, 'fixtures', 'wandequip-witness');
const GOAL = { kind: 'reach-exit', exit: { x: 16, y: 144 } };
const KEY_ON = { wandShotChaserHit: true };
const SRC = atlasLevelSource();

const snap = () => ({
    window: { ...WAND_CHASER_WINDOW_COUNTS, rows: [...WAND_CHASER_WINDOW_COUNTS.rows] },
    equip: { ...WAND_WINDOW_EQUIP_COUNTS, rows: undefined },
});

/** Solve `fn`'s request with the rung (and the arm) as asked; the counts reset first. */
function underSwitches({ window, equip }, fn) {
    return withContactFidelity(KEY_ON, () => withWandChaserWindow(window, () => withWandWindowEquip(equip, () => {
        resetWandChaserWindowCounts();
        resetWandWindowEquipCounts();
        return fn();
    })));
}

/** fidelity's L74 staging with slot `slot` selected at tick 0. */
function solveL74(name, slot, switches) {
    const fx = JSON.parse(readFileSync(join(FIDELITY, `${name}.json`), 'utf8'));
    const staging = solveStaging(stagingFromTape(parseTape(fx.tape)));
    const equips = new Map([[0, slot]]);
    return underSwitches(switches, () => {
        const perTick = [new Set()];
        const run = replayTape({ staging, perTick, levelSource: SRC, equips, scratchPersistence: true });
        const weapon = run.progress('primaryWeapon');
        try {
            const plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource: SRC, scratchPersistence: true,
                equips, solverGoal: GOAL });
            return { weapon, plan, ...snap() };
        } catch (e) {
            return { weapon, refused: e.message, ...snap() };
        }
    });
}

/** Tape inputs → per-tick key strings (the tape's tick 0 is the solve's prefix tick). */
function tapeKeys(name) {
    const tape = JSON.parse(readFileSync(join(WITNESS, `${name}.tape.json`), 'utf8'));
    const keys = Array.from({ length: tape.tick_count }, () => []);
    for (const i of tape.inputs) for (let t = i.from; t < i.to; t += 1) keys[t].push(i.key);
    return { tape, keys: keys.map((k) => k.sort().join('+')) };
}

/** A route leg staged as the wand-chaser census stages it (arm B: the route's default selection). */
const ROUTE = JSON.parse(readFileSync(join(WITNESS, 'route-legs-l74-darkshield.json'), 'utf8'));
let SETS = null;
function solveRouteLeg(key, switches) {
    SETS ??= l25Sets(`${ROOT}/`);
    const leg = ROUTE.legs.find((l) => l.key === key);
    const RECS = mountedRecordsOf(SETS.delivered);
    const src = levelSourceFromAtlas(RECS);
    const goal = atlasLocationGoal(ROUTE.entries.find((e) => e.location === leg.goal.name), leg.goal.name);
    const rt = createJsRuntime();
    rt.setVanilla(RECS);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [leg.level, leg.arrive.x, leg.arrive.y] }]);
    rt.tick();
    let staging = rt.session.staging;
    const inv = leg.sphere.inventory;
    const n = (x) => inv.filter((i) => i === x).length;
    const items = { ...(staging.seam?.items ?? {}),
        hasSword: n('Progressive Sword') >= 1, hasDarkSword: n('Progressive Sword') >= 2, hasShield: n('Progressive Shield') >= 1,
        hasDarkShield: n('Progressive Shield') >= 2, canSwim: n('Progressive Swim') >= 1, hasFeather: n('Progressive Swim') >= 2,
        hasWand: n('Wand') >= 1, hasFire: n('Fire') >= 1, hasFireWand: n('Fire Wand Fusion') >= 1, hasSpear: n('Ghost Spear') >= 1,
        hasGhostSword: n('Ghost Sword') >= 1, hasDarkSuit: n('Dark Suit') >= 1, hasTorch: n('Light') >= 1 };
    staging = { ...staging, seam: { ...(staging.seam ?? {}), items } };
    const mapped = arrivalSolverGoal(goal, { staging, levelSource: src, record: RECS.get(leg.level) });
    return underSwitches(switches, () => {
        const perTick = [new Set()];
        const equips = new Map();
        const run = replayTape({ staging, perTick, levelSource: src, equips, scratchPersistence: true });
        const weapon = run.progress('primaryWeapon');
        const slots = inventorySlotsFor(items);
        try {
            const plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource: src, scratchPersistence: true,
                equips, solverGoal: mapped.goal });
            return { weapon, slots, plan, ...snap() };
        } catch (e) {
            return { weapon, slots, refused: e.message, ...snap() };
        }
    });
}

describe('WAND_WINDOW_EQUIP — the switch', () => {
    it('is one solver-env name, ON by default (the wand-shot group), and the wrapper restores', () => {
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WAND_WINDOW_EQUIP');
        expect(WAND_WINDOW_EQUIP_DEFAULT).toBe(true);
        expect(WAND_WINDOW_EQUIP.enabled).toBe(true);
        expect(withWandWindowEquip(false, () => WAND_WINDOW_EQUIP.enabled)).toBe(false);
        expect(WAND_WINDOW_EQUIP.enabled).toBe(true);
        expect(() => withWandWindowEquip(false, () => { throw new Error('x'); })).toThrow('x');
        expect(WAND_WINDOW_EQUIP.enabled).toBe(true);
    });

    it('the call site hands the rung the slots and the drive the segment\'s own equip (one call each)', () => {
        const bot = readFileSync(join(HERE, 'solverBot.js'), 'utf8');
        expect(bot.match(/deriveWandWindowPass\(/g)).toHaveLength(1);
        const at = bot.indexOf('deriveWandWindowPass(');
        const block = bot.slice(at, bot.indexOf('let baitWhy = null;', at));
        // one read of what is held, for the ladder's own question and for the rung
        expect(bot.match(/const wandHeld = [^;]*weapon: run\.progress\('primaryWeapon'\), inventorySlots: run\.progress\('inventorySlots'\), primary: run\.progress\('primary'\)[^;]*;/g)).toHaveLength(1);
        expect(block).toMatch(/\.\.\.wandHeld,/);
        expect(block).toMatch(/driveWandWindowPass\(run, perTick, pass, \([^)]*\) => refuse\([^\n]*\), equip\)/);
    });

    it('the slot is the plain wand\'s (the Fire Wand is not this arm\'s)', () => {
        expect(wandWindowEquipSlot([0, 1, 2, 3])).toBe(2);
        expect(wandWindowEquipSlot([1, INVENTORY_ITEM_IDS.wand])).toBe(1);
        expect(wandWindowEquipSlot([0, 1, INVENTORY_ITEM_IDS.firewand])).toBe(-1);
        expect(wandWindowEquipSlot(null)).toBe(-1);
    });

    it('ON with no plain wand slot: refused by name before any fork', () => {
        const run = { ticksCompleted: 0, level: 0, ledger: () => [] };
        const out = withWandWindowEquip(true, () => {
            resetWandWindowEquipCounts();
            return deriveWandWindowPass(run, { targets: ['x'], fork: () => { throw new Error('no fork'); }, corridor: [{}],
                tolerance: 1, finish: null, modelStagesHit: true, weapon: 'sword', classes: {},
                inventorySlots: [0, 1, INVENTORY_ITEM_IDS.firewand], primary: 0 });
        });
        expect(out.keys).toBeNull();
        expect(out.why).toMatch(/the equip arm finds no plain wand slot to select \(slots \[0, 1, 5\]\)/);
        expect(WAND_WINDOW_EQUIP_COUNTS.noSlot).toBe(1);
    });
});

describe('WAND_WINDOW_EQUIP — fidelity\'s L74 staging with FIRE selected', () => {
    it('OFF: no wand to press, so the rung is not asked and the ladder is exhausted without it', () => {
        const r = solveL74('l74-wand-noshield-x72', 0, { window: true, equip: false });
        expect(r.weapon).toBe('fire');
        expect(r.refused).toMatch(/the combat ladder is EXHAUSTED/);
        expect(r.refused).not.toContain('wand-window');
        expect(r.window.asked).toBe(0);
        expect(r.equip.armed).toBe(0);
    });

    it('the arm alone (the rung OFF) asks nothing', () => {
        const r = solveL74('l74-wand-noshield-x72', 0, { window: false, equip: true });
        expect(r.refused).toMatch(/the combat ladder is EXHAUSTED/);
        expect(r.window.asked).toBe(0);
        expect(r.equip.armed).toBe(0);
    });

    for (const name of ['l74-wand-noshield-x72', 'l74-wand-noshield-x66']) {
        it(`ON: ${name} solved, 104 ticks, 0 model hits, Wand at t30 → Fire at t37 — the committed GAME tape`, () => {
            const r = solveL74(name, 0, { window: true, equip: true });
            expect(r.refused).toBeUndefined();
            const { plan } = r;
            expect(plan.solution.length).toBe(104);
            expect(plan.verbs).toEqual(['wand-window']);
            expect(plan.modelHits).toEqual({ hits: 0, deaths: 0 });
            expect([...plan.equipsAt]).toEqual([[29, 1], [36, 0]]);
            const kept = r.window.rows.find((x) => x.kept)?.kept;
            expect(kept).toMatchObject({ branch: 29, track: 0, stance: 'centre', direction: 'down', pressAt: 29, landedAt: 38,
                equippedFrom: 'fire', equips: [{ i: 29, slot: 1 }, { i: 36, slot: 0 }] });
            expect(r.equip).toMatchObject({ armed: 1, kept: 1, driven: 1 });
            const { tape, keys } = tapeKeys(`${name}-equip`);
            expect(tape.tick_count).toBe(105);
            expect(tape.equips).toEqual([{ t: 0, slot: 0 }, ...[...plan.equipsAt].map(([i, slot]) => ({ t: i + 1, slot }))]);
            const solved = [[], ...plan.solution.map((s) => [...s])].map((k) => k.sort().join('+'));
            expect(solved).toEqual(keys);
            const game = JSON.parse(readFileSync(join(WITNESS, 'game-rows.json'), 'utf8')).rows[`${name}-equip`];
            expect(game).toHaveLength(2);
            for (const g of game) {
                expect(g).toMatchObject({ finished: true, hits: 0, maxHits: 0, contactTicks: 0, verdict: 'GAME YES',
                    end: { level: 75, x: 72, y: 24 }, bulb: { firstWandShotSample: 38 } });
            }
        });
    }
});

describe('WAND_WINDOW_EQUIP — the seed-1 route legs it is asked on (the sword selected)', () => {
    const LEGS = [
        { key: 'level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield', ticks: 254, asks: 2 },
        { key: 'level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield', ticks: 284, asks: 1 },
    ];
    for (const { key, ticks, asks } of LEGS) {
        it(`${key}: OFF not asked and solved by the sword; ON armed, forks, keeps nothing, the same plan`, () => {
            const off = solveRouteLeg(key, { window: true, equip: false });
            expect(off.weapon).toBe('sword');
            expect(off.slots).toContain(INVENTORY_ITEM_IDS.wand);
            expect(off.plan.solution.length).toBe(ticks);
            expect(off.window.asked).toBe(0);
            const on = solveRouteLeg(key, { window: true, equip: true });
            expect(on.plan.solution.length).toBe(ticks);
            expect(on.plan.verbs).toEqual(off.plan.verbs);
            expect(on.plan.modelHits).toEqual({ hits: 0, deaths: 0 });
            expect(on.plan.solution.map((s) => [...s].sort().join('+'))).toEqual(off.plan.solution.map((s) => [...s].sort().join('+')));
            expect(on.equip).toMatchObject({ armed: asks, forks: 48 * asks, kept: 0, driven: 0 });
            for (const row of on.window.rows) expect(row.refused).toMatch(/^48 of \d+ candidate press\(es\) tried on forks, none kept/);
            // the last ask's forks: every kept-or-not verdict is a chaser catching the player after the press
            expect(on.window.rows.at(-1).refused).toMatch(/hit after the press \(t\d+ by chaser:lavarunner@/);
        }, 60000);
    }
});

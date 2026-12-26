/**
 * rockBreakEquipRows — hammer-phase ROCK-EQUIP (`rockBreakEquip.ROCK_BREAK_EQUIP`): the runs that hold a blade and have
 * another item selected at a rock. Shared by `rockBreakEquip.test.js` and `scripts/procgen/probe-seedling-rock-equip.mjs`,
 * which plays the solver's own plans on the game (`fixtures/rockequip-witness/`). The staging is `fidelityRope`'s with
 * the named item's slot selected at t0; samples and comparison are `fidelityFireBreak`'s.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDLE_TAIL, ropeStaging } from './fidelityRope.js';
import { INVENTORY_ITEM_IDS, inventorySlotsFor } from './tapeFormat.js';
import { withRockBreakEquip } from './rockBreakEquip.js';

export const ROCKEQUIP_WITNESS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'rockequip-witness');

const at = (level, x, y) => Object.freeze({ level, x, y });
const exit = (x, y) => Object.freeze({ kind: 'reach-exit', exit: Object.freeze({ x, y }) });
/** The goal of clearing a rock's flag. */
export const rockGoal = (level, tag, x, y, type = 'breakablerock') => Object.freeze({ kind: 'clear-tag',
    tag: Object.freeze({ level, tag }), at: Object.freeze({ x, y }), obstacle: `${type}@${x},${y}` });

/** L0 from the L13 door's landing: `breakablerock@80,112` stands between it and the L1 door. No strike body in the room. */
export const L0_BOOT = at(0, 48, 192);
export const L0_ROCK = rockGoal(0, 4, 80, 112);

/**
 * `{name, boot, items, select, goals, rocks: [{id, tag}], to}`: `rocks` the flags compared, `breaks` how many swings.
 *   rockequip-l0-wand    the rock's flag with the Wand in hand
 *   rockequip-l0-spear   the same rock with the Spear in hand, and on through its cell to L1
 *   rockequip-l0-ghost   the Wand in hand and the Ghost Sword owned: the Ghost Sword is the blade taken
 *   rockequip-l15-route  L15's five-order block route with the Wand in hand: two rocks broken between three shoves, the
 *                        Wand back in hand each time, and the crossing to L16
 */
export const ROCKEQUIP_WITNESSES = Object.freeze([
    { name: 'rockequip-l0-wand', boot: L0_BOOT, items: ['hasSword', 'hasWand'], select: 'wand', goals: [L0_ROCK],
        rocks: [{ id: 'breakablerock@80,112', tag: 4 }], breaks: 1, to: 0 },
    { name: 'rockequip-l0-spear', boot: L0_BOOT, items: ['hasSword', 'hasSpear'], select: 'spear', goals: [exit(80, 96)],
        rocks: [{ id: 'breakablerock@80,112', tag: 4 }], breaks: 1, to: 1 },
    { name: 'rockequip-l0-ghost', boot: L0_BOOT, items: ['hasSword', 'hasGhostSword', 'hasWand'], select: 'wand',
        goals: [L0_ROCK], rocks: [{ id: 'breakablerock@80,112', tag: 4 }], breaks: 1, to: 0 },
    { name: 'rockequip-l15-route', boot: at(15, 48, 64), items: ['hasSword', 'hasWand'], select: 'wand',
        goals: [exit(144, 16)], rocks: [], breaks: 2, to: 16 },
].map((w) => Object.freeze({ persistence: [], ...w })));

/** A row's staging, its `select` item's slot (none: slot 0) selected at t0. */
export async function rockEquipStaging(w) {
    const staging = await ropeStaging({ persistence: [], ...w });
    if (!w.select) return staging;
    const slot = inventorySlotsFor(staging.seam.items).indexOf(INVENTORY_ITEM_IDS[w.select]);
    if (slot < 0) throw new Error(`rockEquipStaging: ${w.name} holds no ${w.select} slot`);
    return { ...staging, equips: [{ t: 0, slot }] };
}

/** The solver's plan with the switch ON, and its tape. A refusal propagates. */
export async function rockEquipPlan(w) {
    const { atlasLevelSource } = await import('./levelSource.js');
    const { twoPassSolve } = await import('./twoPassSolve.js');
    const { createRunForStaging } = await import('./tapeRunner.js');
    const { buildStagedTape } = await import('./botDriverV1.js');
    const staging = await rockEquipStaging(w);
    const levelSource = atlasLevelSource();
    const solved = await withRockBreakEquip(true, () => twoPassSolve({
        makeRun: (p) => createRunForStaging({ ...staging, persistence: p }, levelSource),
        goals: w.goals, name: w.name, boot: staging.boot, dashMode: 'all', persistence: staging.persistence, log: () => {},
    }));
    const tape = buildStagedTape({
        staging: { ...staging, persistence: solved.persistence, equips: [...staging.equips, ...solved.out.equips] },
        // The probe drops a tape's final tick; a short idle tail keeps the last write inside the sampled window.
        perTick: [...solved.out.perTick, ...Array.from({ length: IDLE_TAIL }, () => new Set())],
        name: w.name,
    });
    return { solved, tape: { ...tape, description: `hammer ROCK-EQUIP: the solver's plan with the ${w.select} in hand` } };
}

/** The slot the model has selected at each tick's end, by observation: what the game's own `Main.primary` is compared with. */
export async function rockEquipModelSlots(tapeJson) {
    const { parseTape } = await import('./tapeFormat.js');
    const { createTapeStepper } = await import('./tapeRunner.js');
    const { atlasLevelSource } = await import('./levelSource.js');
    const slots = [];
    let run = null;
    const st = createTapeStepper(parseTape(JSON.stringify(tapeJson)), { levelSource: atlasLevelSource(),
        onTick: (t, s, h, rn) => { run = rn; } });
    for (let r = st.next(); !r.done; r = st.next()) slots[r.value.observation.t] = run ? run.progress('primary') : null;
    return slots;
}

/**
 * Where a recording's slot and the model's part: `['t 101: game 0 model 1', …]`, empty when they agree. Both are read
 * before the tick's own equip is applied. Tick 0 is left out: the staging's selection there is already made at the
 * model's first observation, and the game makes it within that tick: `rockEquipBootSelection` is its own check.
 */
export function compareRockEquipSlots(samples, slots) {
    return samples.filter((g) => g.t > 0 && slots[g.t] !== null && g.primary !== slots[g.t])
        .map((g) => `t ${g.t}: game ${g.primary} model ${slots[g.t]}`);
}

/**
 * The staging's selection, applied within tick 0: what is wrong with it, empty when nothing is. The game fires it at
 * tick 0, both sides hold it at tick 1, and no equip of the solver's own sits at tick 0, where it would go unseen.
 */
export function rockEquipBootSelection(samples, slots, fired, solverEquips) {
    const slot = fired[0]?.slot;
    const wrong = [];
    if (fired[0]?.t !== 0) wrong.push(`the first equip fired at t ${fired[0]?.t}`);
    if (fired.filter((e) => e.t === 0).length !== 1) wrong.push('not exactly one equip at t 0');
    if (samples.find((s) => s.t === 1)?.primary !== slot) wrong.push('the game does not hold it at t 1');
    if (slots[1] !== slot) wrong.push('the model does not hold it at t 1');
    if (solverEquips.some((e) => e.t === 0)) wrong.push('the solver selects at t 0');
    return wrong;
}

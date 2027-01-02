/**
 * rockSpearBreakRows — fidelity SPEARROCK (`rockSpearBreak.ROCK_SPEAR_BREAK`): runs that hold the Ghost Spear and no sword
 * at an ordinary rock. Shared by the two test files and by `scripts/procgen/probe-seedling-rock-equip.mjs`, which plays the
 * solver's own plans on the game (`fixtures/rockspear-witness/`). The staging and the plan are `rockBreakEquipRows`'.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { L0_BOOT, L0_ROCK } from './rockBreakEquipRows.js';

export const ROCKSPEAR_WITNESS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'rockspear-witness');

const exit = (x, y) => Object.freeze({ kind: 'reach-exit', exit: Object.freeze({ x, y }) });
/** L3 from L2's stairs, the shuffled game's arrival: `breakablerock@96,112` shuts the pocket of the L11 door. */
export const L3_BOOT = Object.freeze({ level: 3, x: 64, y: 16 });
export const L3_DOOR = exit(96, 128);

/**
 * `rockBreakEquipRows`' row shape, and `equips` how many slots the solver selects.
 *   rockspear-l3-door   the stop itself: the Spear in hand, through the rock to L11
 *   rockspear-l0-door   the same from the side, and on through the rock's cell to L1
 *   rockspear-l0-wand   the Wand in hand: the Spear is selected for the thrust and the Wand held again
 */
export const ROCKSPEAR_WITNESSES = Object.freeze([
    { name: 'rockspear-l3-door', boot: L3_BOOT, items: ['hasConch', 'hasSpear'], select: 'spear', goals: [L3_DOOR],
        rocks: [{ id: 'breakablerock@96,112', tag: 0 }], breaks: 1, equips: 0, to: 11 },
    { name: 'rockspear-l0-door', boot: L0_BOOT, items: ['hasSpear'], select: 'spear', goals: [exit(80, 96)],
        rocks: [{ id: 'breakablerock@80,112', tag: 4 }], breaks: 1, equips: 0, to: 1 },
    { name: 'rockspear-l0-wand', boot: L0_BOOT, items: ['hasSpear', 'hasWand'], select: 'wand', goals: [L0_ROCK],
        rocks: [{ id: 'breakablerock@80,112', tag: 4 }], breaks: 1, equips: 2, to: 0 },
].map((w) => Object.freeze({ persistence: [], ...w })));

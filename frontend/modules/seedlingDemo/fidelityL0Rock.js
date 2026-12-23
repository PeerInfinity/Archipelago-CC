/**
 * seedlingDemo/fidelityL0Rock — **ONE DERIVATION OF THE L0 EAST ROCK ARMS** (slice rules-l0-rock-west), shared by the
 * game witness tool (the slice's cloud-report evidence) and the node rows (`fidelityL0Rock.test.js`), so the tape the
 * game played and the tape the rows replay are one tape.
 *
 * ⚖ the maintainer 2026-12-22: L0's east rock moves one tile left (`seedlingSetPatches.PATCH_L0_ROCK_WEST`), off the
 * landing of L12's west door. `room: 'old-rock'` is the CONTROL: the delivered rooms without that one row.
 *   · `back`            L12 → L0 → `right` held → L12, no item. Control: the player never leaves the landing
 *   · `closed`          from the landing, no item, every hold that is not a way back (left, up, down and the diagonals, `right`
 *                       held short of the door): the player stays east of the rock. Control: no hold moves at all
 *   · `door-<weapon>`   from the landing, the solver's own way through the rock to L0's stairs down (L2)
 *   · `room-<weapon>`   from L2's landing, the solver's own way through the rock into L12, then `left` held: back in L0 on the
 *                       landing, and through the rock's old and new cells — the flag is kept
 *                       The solver plans no break with the Ghost Spear alone, so `door-spear` / `room-spear` are held keys
 *   · `dash-sword`      `left` held and the Sword pressed over and over from the landing: the dash does not pass the whole rock
 */
import { parseTape } from './tapeFormat.js';
import { buildStagedTape } from './botDriverV1.js';
import { createRunForStaging } from './tapeRunner.js';
import { solveSegment } from './solverBot.js';
import { arrivalStaging } from './fidelityArrival.js';
import { PATCH_L0_ROCK_WEST, SEEDLING_SET_PATCHES, patchedMapDocument } from './seedlingSetPatches.js';

/** The rock's saved flag (L0 `breakablerock`, tag 1) and its new cell's west edge, which only a broken rock lets a player pass. */
export const L0_ROCK_TAG = Number(PATCH_L0_ROCK_WEST.match.attrs.tag);
export const L0_ROCK_X = PATCH_L0_ROCK_WEST.to.x;

export const controlPatches = () => SEEDLING_SET_PATCHES.filter((p) => p !== PATCH_L0_ROCK_WEST);
/** The delivered rooms with the rock where it stood: the control. */
export const withOldRock = (mapDoc) => patchedMapDocument(mapDoc, controlPatches());

const L12_BY_THE_DOOR = Object.freeze({ level: 12, x: 16, y: 80 });
const L0_FROM_L12 = Object.freeze({ level: 0, x: 288, y: 176 });
const L0_FROM_L2 = Object.freeze({ level: 0, x: 256, y: 256 });
/** The three items that break an ordinary rock, by the seam's flag. */
export const L0_ROCK_WEAPONS = Object.freeze({ sword: 'hasSword', spear: 'hasSpear', fire: 'hasFire' });

const BACK = { boot: L12_BY_THE_DOOR, ticks: 40, inputs: [['left', 0, 12], ['right', 12, 40]] };
const CLOSED = { boot: L0_FROM_L12, ticks: 160, crossings: [], inputs: [['left', 0, 90], ['up', 30, 60], ['down', 60, 90],
    ['up', 90, 115], ['down', 115, 140], ['left', 140, 160]] };
const DASH_PRESSES = Object.freeze([2, 9, 16, 23, 30, 37, 44, 51]);

export const L0_ROCK_ARMS = Object.freeze([
    { id: 'back', ...BACK, crossings: [[12, 0], [0, 12]] },
    { id: 'back-old-rock', ...BACK, room: 'old-rock', crossings: [[12, 0]] },
    { id: 'closed', ...CLOSED },
    { id: 'closed-old-rock', ...CLOSED, room: 'old-rock' },
    ...Object.entries(L0_ROCK_WEAPONS).filter(([w]) => w !== 'spear').flatMap(([w, item]) => [
        { id: `door-${w}`, items: [item], boot: L0_FROM_L12, solver: { x: 256, y: 272 }, crossings: [[0, 2]], breaks: true },
        { id: `room-${w}`, items: [item], boot: L0_FROM_L2, solver: { x: 304, y: 176 }, then: ['left', 60],
            crossings: [[0, 12], [12, 0]], breaks: true },
    ]),
    { id: 'door-spear', items: ['hasSpear'], boot: L0_FROM_L12, ticks: 125, crossings: [[0, 2]], breaks: true,
        inputs: [['left', 0, 6], ['primary', 10, 11], ['left', 20, 40], ['down', 38, 125]] },
    { id: 'room-spear', items: ['hasSpear'], boot: L0_FROM_L2, ticks: 260, crossings: [[0, 12], [12, 0]], breaks: true,
        inputs: [['up', 0, 70], ['right', 70, 74], ['primary', 80, 81], ['right', 95, 150], ['left', 150, 260]] },
    { id: 'dash-sword', items: ['hasSword'], boot: L0_FROM_L12, ticks: 70, crossings: [], breaks: true,
        inputs: [['left', 0, 70], ...DASH_PRESSES.map((t) => ['primary', t, t + 1])] },
].map((a) => Object.freeze({ items: [], room: 'delivered', breaks: false, ...a })));

/** The arm's tape; `levelSource` is read by the `solver` arms only. */
export function l0RockTape(arm, levelSource) {
    const staging = arrivalStaging(arm.boot, { items: arm.items });
    const name = `l0rock-${arm.id}`;
    if (arm.solver) {
        const run = createRunForStaging(staging, levelSource);
        const out = solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { ...arm.solver } }], name, boot: { ...arm.boot } });
        const tail = arm.then ? Array.from({ length: arm.then[1] }, () => new Set([arm.then[0]])) : [];
        return parseTape(buildStagedTape({ staging, perTick: [...out.perTick, ...tail], name }));
    }
    return parseTape({ tape_version: 8, game: 'seedling', name, ...staging, tick_count: arm.ticks,
        inputs: arm.inputs.map(([key, from, to]) => ({ key, from, to })) });
}

/**
 * seedlingDemo/fidelityL16Stairs — **ONE DERIVATION OF THE L16 STAIRS ARMS** (slice rules-l16-stairs-moved), shared by
 * the game witness tool (the slice's cloud-report evidence) and the node rows (`fidelityL16Stairs.test.js`), so the tape
 * the game played and the tape the rows replay are one tape.
 *
 * ⚖ the maintainer 2026-12-22: L16's stairs to L17 move out of the arrow traps' lane, behind three new walls
 * (`seedlingSetPatches.L16_STAIRS_MOVE`). Every arm is held keys (`[key, from, to]`), except `rope-crossing`, which
 * is the solver's own `reach-exit`. No arm dodges: a walk holds one direction per leg.
 *   · `down-up-down`     L17 → L16 → right → L17
 *   · `L17-to-L15`       L17 → L16 → west along row 7 → up → L15
 *   · `L15-to-L17`       L15 → L16 → down → right along row 7 → L17
 *   · `L15-to-L17-wait<n>`  the same keys, after standing still for n ticks on the L16 landing (10 and 20), and `-wait40-return`:
 *                        40 ticks there, back up to L15, down again and straight on to L17. No item, no Swim (rules-l0-rock-west,
 *                        for ⚖ the maintainer 2026-12-22 "Keep it free. Swim shouldn't be required. Test it first.")
 *   · `pit-fall`         from L16's east side, no weapon, rope uncut, into a pit, L17, its stairs and back into L16 on row 7
 *                        (`route`: waypoints `[level, x, y]`, driven on the model into held keys; the last waypoint of a
 *                        room is held until the room is left). L17's three Bobs meet the fall: a hit on the landing tick,
 *                        a second, and a third that kills (the way out is after the reboot). Held to its last tick with
 *                        `fallHoldsHitTimer` ON; OFF the model steers one tick early, 20 ticks after the first hit
 *   · `pit-landing`      the way out from a pit's landing in L17, through L16's west part to L15
 *   · `stand-*`          standing still on (7,7) and (6,7): the room as delivered, and the CONTROL without the walls
 *                        (`room: 'no-walls'`). `rocks: 'broken'` stages the three rocks' clears ({16,3}, {16,4}, {16,5}):
 *                        a whole rock stops the arrows of its own column, so only a broken one shows what the walls do.
 *   · `lane-armed` / `lane-cut`  standing at (7,3): the lane still fires, and the cut still silences it
 *   · `rope-crossing`    from the L15 landing with the Sword: the rope, the rocks, the crossing to r1c9 and on to L18
 */
import { parseTape } from './tapeFormat.js';
import { buildStagedTape } from './botDriverV1.js';
import { createRunForStaging } from './tapeRunner.js';
import { solveSegment } from './solverBot.js';
import { withContactFidelity } from './contactFidelity.js';
import { stepOffStagingAt } from './fidelityStepOff.js';
import { L16_LANE_WALLS, SEEDLING_SET_PATCHES, patchedMapDocument } from './seedlingSetPatches.js';

/** The rope's tag and the three rocks' tags in L16 (`rope@32,16`, `breakablerock@96,64`/`@96,80`/`@112,80`). */
export const L16_ROPE_TAG = 0;
export const L16_ROCK_TAGS = Object.freeze([3, 4, 5]);

/** The delivered rooms without L16's three walls: the control. */
export const withoutLaneWalls = (mapDoc) => patchedMapDocument(mapDoc, controlPatches());
export const controlPatches = () => SEEDLING_SET_PATCHES.filter((p) => !L16_LANE_WALLS.includes(p));

const L17_LANDING = Object.freeze({ level: 17, x: 48, y: 48 });
const L16_FROM_L15 = Object.freeze({ level: 16, x: 32, y: 64 });
const L15_LANDING = Object.freeze({ level: 15, x: 144, y: 32 });

const walk = (id, boot, ticks, inputs, crossings) => ({ id, boot, ticks, inputs, crossings, room: 'delivered' });
const WALKS = [
    walk('down-up-down', L17_LANDING, 40, [['left', 0, 12], ['right', 12, 40]], [[17, 16], [16, 17]]),
    walk('L17-to-L15', L17_LANDING, 136, [['left', 0, 100], ['up', 98, 136]], [[17, 16], [16, 15]]),
    walk('L15-to-L17', L15_LANDING, 125, [['up', 0, 7], ['down', 7, 52], ['right', 52, 125]], [[15, 16], [16, 17]]),
];
/** `L15-to-L17` after `wait` ticks on L16's landing. */
const downAfter = (wait) => [['up', 0, 7], ['down', 7 + wait, 52 + wait], ['right', 52 + wait, 125 + wait]];
const WAITS = [
    ...[10, 20].map((n) => walk(`L15-to-L17-wait${n}`, L15_LANDING, 125 + n, downAfter(n), [[15, 16], [16, 17]])),
    walk('L15-to-L17-wait40-return', L15_LANDING, 179, [['up', 0, 7], ['left', 47, 54], ['up', 54, 61], ['down', 61, 106], ['right', 106, 179]],
        [[15, 16], [16, 15], [15, 16], [16, 17]]),
];
const stand = (tile, room, rocks) => ({ id: `stand-${tile.join('-')}-${room}-rocks-${rocks}`, boot: { level: 16, x: tile[0] * 16, y: tile[1] * 16 },
    ticks: room === 'no-walls' ? 60 : 240, inputs: [], crossings: [], room, rocks, hit: room === 'no-walls' && rocks === 'broken' });

export const L16_STAIRS_ARMS = Object.freeze([
    ...WALKS.flatMap((w) => [{ ...w, items: [] }, { ...w, id: `${w.id}-sword`, items: ['hasSword'] }]),
    ...WAITS,
    { id: 'pit-fall', boot: { level: 16, x: 144, y: 32 }, room: 'delivered', crossings: [[16, 17], [17, 16]], hit: true, dies: true,
        route: [[16, 168, 56], [16, 200, 56], [17, 56, 56], [17, 40, 56], [16, 96, 120]] },
    { id: 'pit-landing', boot: { level: 17, x: 112, y: 32 }, room: 'delivered', crossings: [[17, 16], [16, 15]],
        route: [[17, 56, 56], [17, 40, 56], [16, 18, 120], [16, 18, 72]] },
    ...[[7, 7], [6, 7]].flatMap((t) => ['delivered', 'no-walls'].flatMap((room) => ['whole', 'broken'].map((rocks) => stand(t, room, rocks)))),
    { id: 'lane-armed', boot: { level: 16, x: 112, y: 48 }, ticks: 40, inputs: [], crossings: [], room: 'delivered', hit: true },
    { id: 'lane-cut', boot: { level: 16, x: 112, y: 48 }, ticks: 60, inputs: [], crossings: [], room: 'delivered', rope: 'cut' },
    { id: 'rope-crossing', boot: L16_FROM_L15, items: ['hasSword'], room: 'delivered', crossings: [[16, 18]],
        solver: { x: 352, y: 80 } },
].map((a) => Object.freeze({ items: [], hit: false, ...a })));

const clears = (arm) => [...(arm.rope === 'cut' ? [L16_ROPE_TAG] : []), ...(arm.rocks === 'broken' ? L16_ROCK_TAGS : [])]
    .map((tag) => ({ level: 16, tag, note: 'staged' }));

/** Drive the model through `route`, one held direction per axis; returns the held keys per tick. */
function driveRoute(route, staging, levelSource) {
    const run = createRunForStaging(staging, levelSource);
    const perTick = [];
    for (const [i0, [level, x, y]] of route.entries()) {
        const last = route[i0 + 1]?.[0] !== level;
        for (let i = 0; i < 300 && run.level === level; i += 1) {
            const dx = x - run.state.x;
            const dy = y - run.state.y;
            const held = new Set([...(Math.abs(dx) > 1.5 ? [dx > 0 ? 'right' : 'left'] : []), ...(Math.abs(dy) > 1.5 ? [dy > 0 ? 'down' : 'up'] : [])]);
            if (held.size === 0 && !last) break;
            run.advance(held);
            perTick.push(held);
        }
    }
    return perTick;
}

/** The arm's tape; `levelSource` is read by the `route` and `solver` arms only. */
export function l16StairsTape(arm, levelSource) {
    const staging = { ...stepOffStagingAt(arm.boot, arm.items), persistence: clears(arm) };
    const name = `l16stairs-${arm.id}`;
    if (arm.solver) {
        const run = createRunForStaging(staging, levelSource);
        const out = solveSegment({ run, goals: [{ kind: 'reach-exit', exit: { ...arm.solver } }], name, boot: { ...arm.boot } });
        return parseTape(buildStagedTape({ staging, perTick: out.perTick, name }));
    }
    // The game played the keys the model drove BEFORE `fallHoldsHitTimer`: driven OFF, so the tape stays the recorded one.
    if (arm.route) return parseTape(buildStagedTape({ staging, perTick: withContactFidelity({ fallHoldsHitTimer: false }, () => driveRoute(arm.route, staging, levelSource)), name }));
    return parseTape({ tape_version: 8, game: 'seedling', name, ...staging, tick_count: arm.ticks,
        inputs: arm.inputs.map(([key, from, to]) => ({ key, from, to })) });
}

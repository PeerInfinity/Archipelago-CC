/**
 * seedlingDemo/fidelityCeilingFall — **ONE DERIVATION OF THE CEILING-FALL SHAPE** (seedling fidelity CEILINGFALL), shared
 * by the game probe (`scripts/procgen/probe-seedling-ceilingfall.mjs`) and the node rows (`fidelityCeilingFall.test.js`).
 *
 * `l16stairs-witness/pit-fall.json` is hit ON the landing tick, so it cannot tell "the hit timer is held for the whole
 * fall" from "the release is one tick late". This shape is hit EARLIER in the fall:
 *   · `early-hit`  the player boots on L16's floor tile left of a pit and holds `right` into it; L17's Bob meets the
 *                  fall well before the landing. `left` is held from mid-fall to the end, so the first tick x falls again
 *                  after the knockback is the tick the game steers.
 * Hand-written held keys: the tape does not depend on the switch.
 */
import { parseTape, PIN_NAMES } from './tapeFormat.js';
import { stepOffStagingAt } from './fidelityStepOff.js';

export const CEILING_FALL_SHAPES = Object.freeze({
    'early-hit': Object.freeze({ boot: Object.freeze({ level: 16, x: 184, y: 56 }), ticks: 170,
        inputs: Object.freeze([['right', 0, 12], ['left', 60, 170]]) }),
});

export function ceilingFallTape(name) {
    const s = CEILING_FALL_SHAPES[name];
    if (!s) throw new Error(`fidelityCeilingFall: no shape ${JSON.stringify(name)}`);
    return parseTape({ tape_version: 8, game: 'seedling', name: `ceilingfall-${name}`, ...stepOffStagingAt(s.boot, []),
        tick_count: s.ticks, inputs: s.inputs.map(([key, from, to]) => ({ key, from, to })), pins: [...PIN_NAMES] });
}

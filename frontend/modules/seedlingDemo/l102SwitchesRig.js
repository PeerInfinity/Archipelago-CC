/**
 * seedlingDemo/l102SwitchesRig — the six L102-L104 switches for a test's arm. They are ON by default since 2026-12-20; a
 * row recorded before that names the arm it was recorded in.
 *
 * `withL102Switches(fn)` runs `fn` with all six OFF; `withL102Switches(fn, { DETOUR_LAZY_VIAS: true })` with the named
 * ones as given and the rest OFF; a synchronous `fn` or a promise, as the `with…` scopes it nests take.
 */
import { withAxeDoorstepKeep } from './axeDoorstepKeep.js';
import { withAxePartialStall } from './axePartialStall.js';
import { withAxeTurnSide } from './axeTurnSide.js';
import { withBeamWallLane } from './beamWallLane.js';
import { withDetourLazyVias } from './detourLazyVias.js';
import { withWallLaneLeashStall } from './wallLaneLeashStall.js';

const SCOPES = { AXE_PARTIAL_STALL: withAxePartialStall, AXE_TURN_SIDE: withAxeTurnSide, BEAM_WALL_LANE: withBeamWallLane,
    WALL_LANE_LEASH_STALL: withWallLaneLeashStall, AXE_DOORSTEP_KEEP: withAxeDoorstepKeep, DETOUR_LAZY_VIAS: withDetourLazyVias };

export function withL102Switches(fn, arm = {}) {
    for (const name of Object.keys(arm)) if (!SCOPES[name]) throw new Error(`withL102Switches: no switch ${name}`);
    return Object.entries(SCOPES).reduce((inner, [name, scope]) => () => scope(arm[name] === true, inner), fn)();
}

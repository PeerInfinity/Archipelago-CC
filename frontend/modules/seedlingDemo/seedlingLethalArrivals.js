// ⛓ RULES game-truth-gaps (R2) — **AN ARRIVAL ON LETHAL TERRAIN COSTS THE ITEM THAT SURVIVES IT.**
//
// The playthrough generator charges a DEPARTURE door its own sealed cell (`chargeSealedDoor`) and leaves
// every ARRIVAL uncharged (`arrivalsUncharged`): the analyzer's binding answers "which component can REACH
// this tile", the departure question. The arrival question is narrower and always sound: the game puts the
// body ON the landing (`new Game(level, x, y)`), so if the landing is lethal terrain the player cannot hold
// that region at all without the item that survives it. Ten landing edges shipped open without Swim and
// drop the player in water (L0<->L89, L3<-L111, L48<-L53, L49-L51, L115<-L113): `Player.drown()` ends in
// `die()` -> `Game.restartLevel()` -> `new Game(level, playerPosition)`, the SAME landing, a drown loop.
//
// Two questions, each asked of its authority:
//   - TERRAIN: the tile under the player's probe point at the landing is one of the model's lethal tiles
//     (`levelWorld.lethalTerrainTiles`: water and lava, the two `checkDrowning` arms). What it COSTS is the
//     transcription's (`seedlingSemantics.TILE_TYPE_SEMANTICS` for that tile type), never typed here.
//   - LETHAL: the physics model, booted at the landing with NO items, dies IDLE within `ticks`.
//     ⚖ GAME TRUTH FIRST (planner ruling on the user's terms, 2026-10-06): an earlier cut also asked the model
//     whether a HELD direction walks off the landing, and exempted the two it said did (L54 (144,16) and the
//     mouth's landing in L58 (48,96), west onto land). That exemption is dropped: the charge is on IDLE
//     lethality only. ⚠ The reason first given for dropping it was WRONG. The 2026-10-06 probe
//     (`probe-seedling-lethal-landings.mjs`, tips e63912d970 / 43936cbff6) said the wasm game drowns both under
//     a held left; a later game witness on a fresh page (history repo 2bb9434,
//     `CC/docs/cloud-reports/seedling-fidelity-l54axe.md` §7) found the body stays ALIVE at both under a held
//     left, as the model said. The old deaths came from a reused game page. Both landings are lethal IDLE (the
//     model's measure below, `arrivalIsLethal`), so the idle charge stays, and it is STRICTER than the game there by choice: a
//     player who arrives holding left survives without the item. The only arrival that is not charged is one
//     that is not lethal idle; stepping back out of the door is no arrival and needs no rule.
//     ⛓ EXCEPT a SHUFFLED STAIRCASE's arrival that can turn round (rules-er-arrival-charges, ⚖ the maintainer 2026-12-21,
//     L5): `turnRoundWalk` below measures the walk back out of the door the arrival stands beside, and the producer
//     (`arrivalTurnsRound`) frees the arrival only when nothing else of its region is cheaper than the charge.
//
// ⛓ The firewall's allowed direction (§6.3): an atlas producer reads the model; the model reads nothing
// back. Imported by the generator only (the model's run is heavy; nothing in the browser asks this).

import { buildLevelWorld, TILE_SIZE } from './levelWorld.js';
import { spawnFromBoot } from './playerPhysicsV1.js';
import { createLevelRun } from './levelRun.js';

/** How long an arrival is watched, per input. The drown latch is 11 cumulative water ticks + 20 `drown()` ticks. */
export const LETHAL_ARRIVAL_TICKS = 180;


const worlds = new WeakMap();
const worldOf = (level) => {
    if (!worlds.has(level)) worlds.set(level, buildLevelWorld(level));
    return worlds.get(level);
};

/**
 * The lethal terrain tile under an arrival at (x, y) (OEL pixels, a `new Game` boot), or null. The probe
 * point is `arrivalStandRefusal`'s (the boot's spawn, one pixel down).
 *
 * @returns {{tile:[number, number], type:number}|null}
 */
export function lethalTerrainUnder(level, x, y, { tileSize = TILE_SIZE } = {}) {
    const at = spawnFromBoot({ x, y });
    const tx = Math.floor(at.x / tileSize);
    const ty = Math.floor((at.y + 1) / tileSize);
    const hit = worldOf(level).lethalTerrainTiles.find((t) => t.tx === tx && t.ty === ty);
    return hit ? { tile: [tx, ty], type: hit.t } : null;
}

/**
 * Does an item-less arrival at (x, y) in `level` die IDLE within `ticks`? Returns `{lethal, outcome}`
 * (`die@t:<source>` or `alive`) so the generator prints what it measured.
 *
 * @param {object} level the map document's level record (the run reads it through `levelSource`)
 * @param {(id:number) => object} levelSource
 */
export function arrivalIsLethal(level, x, y, { levelSource, ticks = LETHAL_ARRIVAL_TICKS } = {}) {
    const run = createLevelRun({ levelSource, boot: { level: level.level, x, y }, pins: ['sound', 'dead_frames'], grants: [] });
    for (let t = 0; t < ticks; t += 1) {
        run.advance(new Set());
        const deaths = run.playerDeaths ?? [];
        if (deaths.length > 0) return { lethal: true, outcome: `die@${deaths[0].t}:${deaths[0].source}` };
    }
    return { lethal: false, outcome: 'alive' };
}

/** The inputs a turn-round is asked at: one direction HELD from the arrival's first tick. */
const TURN_ROUND_KEYS = Object.freeze(['up', 'down', 'left', 'right']);

/**
 * ⛓⛓ rules-er-arrival-charges — **CAN AN ITEM-LESS ARRIVAL WALK BACK OUT OF THE DOOR IT STANDS BESIDE, UNHURT?** The physics
 * model, booted at the landing with NO items and no saved flag cleared, holding ONE direction from the first tick, takes
 * `door` (an entity of `level`) before any hit and before any death. "Takes the door" is read off the run: the first
 * transition goes to the door's own `to` and spawns the body on the door's own `playerx` / `playery`.
 *
 * The game's own answer at the two arrivals this frees: L5's water, `up` back in L12 at t8, 0 deaths (history repo,
 * `cloud-report-rules-l5-water-arrival.md`); L16's armed lane, `down` back in L17 at t6, 0 hits
 * (`fixtures/chaser-witness/arrowlane-l16-arrival-down.json`). A held direction is the weakest player there is, so a walk
 * that needs two is answered null: the strict side.
 *
 * @returns {{keys:string, t:number}|null} the first direction (in `up, down, left, right` order) that does it, or null
 */
export function turnRoundWalk(level, x, y, door, { levelSource, ticks = LETHAL_ARRIVAL_TICKS } = {}) {
    const to = Number(door.attrs?.to);
    const out = spawnFromBoot({ x: Number(door.attrs?.playerx), y: Number(door.attrs?.playery) });
    for (const keys of TURN_ROUND_KEYS) {
        const run = createLevelRun({ levelSource, boot: { level: level.level, x, y }, pins: ['sound', 'dead_frames'], grants: [] });
        for (let t = 0; t < ticks; t += 1) {
            run.advance(new Set([keys]));
            if ((run.playerDeaths ?? []).length > 0 || (run.playerHits ?? []).length > 0) break;
            const [taken] = run.transitions;
            if (!taken) continue;
            if (taken.to_level === to && run.state.x === out.x && run.state.y === out.y) return { keys, t: taken.t };
            break;
        }
    }
    return null;
}

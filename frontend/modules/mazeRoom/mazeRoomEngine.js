/**
 * mazeRoom engine — headless maze world model + generation
 * (docs/json/developer/procgen/maze.md).
 *
 * Headless: no DOM, no rendering, no input wiring. That lives in
 * mazeRoomUI.js once v1 is engine-complete.
 */

import { createRng } from '../shared/rng.js';
import { reach, makeBfsSolver } from '../shared/simulatorCore.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES, isObstacleCleared } from '../shared/procgen/library.js';
import { makeAndRule, makeHasRule, makeOrRule } from '../shared/rulesJsonBuilder.js';
import {
    REGION_GROW_STEP, REGION_GROW_MAX_ATTEMPTS,
    clockwisePerimeterTiles,
    entranceTileForStartRegion,
    tryAssignExitTiles,
} from '../shared/procgen/spatialPrimitives.js';
import { getBackend } from '../shared/procgen/mazeAlgorithms/registry.js';
import { getPostProcessor } from '../shared/procgen/mazeAlgorithms/postProcessors.js';
import {
    TILE_FLOOR, TILE_WALL,
    tileIndex, getTile, setTile,
} from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { resolveBiome } from './mazeRoomBiomeLibrary.js';
import { conceptGateFor } from './mazeConcepts.js';
// Side-effect: ensure all maze backends are registered before
// generateMaze runs.
import './mazeAlgorithms/index.js';

// Re-export clockwisePerimeterTiles for callers (tests, other
// modules) that imported it from mazeRoomEngine. Step 3 re-points
// them at spatialPrimitives.js directly and this re-export drops.
export { clockwisePerimeterTiles };

// --- Tile types ---
//
// Defined in shared/procgen/mazeAlgorithms/gridTiles.js (with the grid
// contract the algorithms depend on) and re-exported here so every caller
// that imported them from mazeRoomEngine keeps working.

export { TILE_FLOOR, TILE_WALL, tileIndex, getTile, setTile };

// --- Inputs ---

export const INPUT_N = 'N';
export const INPUT_S = 'S';
export const INPUT_E = 'E';
export const INPUT_W = 'W';
// Wait input — a first-class `step` input (slice S2a): `step(world, state,
// INPUT_WAIT)` returns a clone with `turn + 1` and NOTHING else moved. Every
// surface that passes a turn without moving the player — the visualizer's
// tick loop, the panel's wait action, the queue executor's `wait` verb —
// goes through that one branch, so "a turn passes" has ONE author.
// ⛔ NOT in INPUTS, and not in the bfs solver's input list: `mazeVisitedKey`
// excludes `turn`, so a wait is a self-loop the search would prune anyway,
// and the oracle's plans (and the identity rows that hash them) stay
// exactly what they were. A time-aware oracle is the autopather's
// time-expanded mode, one layer up.
export const INPUT_WAIT = 'WAIT';
export const INPUTS = [INPUT_N, INPUT_S, INPUT_E, INPUT_W];

// ⛓⛓ ITEM ACTIONS (slice tile-primitives-item-actions, ⚖ 2026-10-21). Two
// input FAMILIES beside the four moves, spelled as strings so every surface
// that already carries an input (the visualizer's plan, the autopather's
// output, a recording) carries these unchanged:
//   `TURN_<dir>` — face <dir> without moving (⚖ "Shift + arrow"); a turn passes.
//   `USE:<id>`   — use the `action_lib` entry <id> on the FACING cell.
// ⛔ Both exist ONLY on a world with an `action_lib` (`hasItemActions`). On any
// other world `step` refuses them as it refuses `'NE'`, and no state there
// carries `facing` — so visited keys, recordings and queues of every existing
// world stay byte-identical (the blocks precedent, ⚖ arc 2 ruling 5).
export const TURN_PREFIX = 'TURN_';
export const USE_PREFIX = 'USE:';
// ⛓⛓ PULL PASSES — THE HYBRID (slice tile-pixel-pull-disc, ⚖ the maintainer 2026-11-21 "Hybrid + direction check"). A move into
// a PARTIAL pull cell across an edge the producer names in the trap's `passes` (the game has an unpulled path that way)
// is NOT reeled: the player stands there with the trap ARMED (`state.pullArmed`). Any other move into the disc is reeled
// as before (an ALWAYS cell always is). A WAIT while ARMED in a cell of that trap's disc is reeled (`LavaTrap.as:81-97`
// re-tests the launch every frame; standing still lets the tongue come). Only on a world whose pulls carry `passes`
// (`hasPullPasses`), where WAIT also becomes a searched input (`worldInputs`).
/** True iff a pull of this world names a passable step (the switch for `state.pullArmed` and the searched WAIT). */
export function hasPullPasses(world) {
    return !!world?.pulls?.some((p) => p.passes?.size > 0);
}
/** The default facing of a fresh state on an item-action world. */
export const DEFAULT_FACING = INPUT_S;
/** The one primitive an `action_lib` entry may name in v1. */
export const PRIMITIVE_STRIKE = 'strike';

// ⛓⛓ ARROW TRAPS + ROPES (slice tile-primitives-arrow-rope, ⚖ 2026-10-22 "New
// `traps` primitive"). A trap guards a LANE of cells; a lane cell refuses the
// player while its trap is ARMED. Armed = its group is active XOR the trap's
// default — `fires: 'unless_active'` (Seedling `shoot="1"`: fires from the first
// tick, a cut rope or a held button silences it) or `'while_active'` (`shoot="0"`:
// fires only while its group is pressed). The group is active when its TOKEN is
// in the effective inventory: a held button derives it (`heldTokens`) and so does
// a CUT ROPE (`ropeTokens`) — an obstacle whose library entry `activates` the
// token, cut this visit (`state.broken`) or cut on an earlier one (its `event`
// item carried). ⛔ Absent `traps` and no `activates` entry = nothing below runs.
/** The two ways a trap's group arms it (`trapLib.<id>.fires`). */
export const TRAP_FIRES = Object.freeze(['unless_active', 'while_active']);

/**
 * ⛓ The ways a strike moves a block it hits (`action_lib.<id>.push`, session tile-mechanisms-m1): `'facing'` (the
 * default) one cell the way the player faces — Seedling's spear (`Player.as:1121-1123`, the hit is relative); `'away'`
 * one cell away from the player — Seedling's Fire (`PushableBlockFire.hit`, the `atan2` rule, see `awayDelta`).
 */
export const PUSH_MODES = Object.freeze(['facing', 'away']);

/** `TURN_<dir>` for one of N/E/S/W. */
export function turnInput(dir) { return `${TURN_PREFIX}${dir}`; }

/** `USE:<actionId>` for an `action_lib` id. */
export function useInput(actionId) { return `${USE_PREFIX}${actionId}`; }

/** True iff this world has item actions — the switch for `facing` / `broken`. */
export function hasItemActions(world) {
    return !!world?.actionLib && Object.keys(world.actionLib).length > 0;
}

/**
 * Every input `step` can accept on this world: the four moves, plus — on an
 * item-action world only — the four turns and one use per `action_lib` entry
 * (sorted by id). A search that branches on these is a search over item
 * actions; on any other world this IS `INPUTS`.
 */
export function worldInputs(world) {
    // ⛓ PULL PASSES: on a world with passes a WAIT is no longer a self-loop (an armed trap reels it), so the searches take it
    const waits = hasPullPasses(world) ? [INPUT_WAIT] : [];
    if (!hasItemActions(world)) return waits.length ? [...INPUTS, ...waits] : INPUTS;
    return [
        ...INPUTS,
        ...waits,
        ...INPUTS.map(turnInput),
        ...Object.keys(world.actionLib).sort().map(useInput),
    ];
}

const DELTAS = {
    [INPUT_N]: { dx: 0, dy: -1 },
    [INPUT_S]: { dx: 0, dy: 1 },
    [INPUT_E]: { dx: 1, dy: 0 },
    [INPUT_W]: { dx: -1, dy: 0 },
};

// --- World ---

export function createWorld(width, height, opts = {}) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) {
        throw new Error(`createWorld: invalid dimensions ${width}x${height}`);
    }
    const tiles = new Int8Array(width * height);
    const entrance = opts.entrance ?? { x: 0, y: 0 };
    assertInBounds(width, height, entrance, 'entrance');

    // world.exits: Map<exit_id, { exit_id, x, y, side, exitName,
    // targetRegion, ... }>. Multi-exit support — replaces the older
    // singular world.exit. Two input shorthands accepted:
    //   opts.exits: [...]  (preferred)
    //   opts.exit:  {x,y}  (legacy single-exit; converted to a Map
    //                       entry with exit_id 'exit')
    // Order of insertion is preserved so the "default exit" for
    // single-exit code paths is well-defined.
    const exits = new Map();
    const addExit = (entry, fallbackId) => {
        assertInBounds(width, height, entry, 'exit');
        const id = entry.exit_id ?? fallbackId;
        exits.set(id, {
            exit_id: id,
            x: entry.x,
            y: entry.y,
            side: entry.side ?? null,
            exitName: entry.exitName ?? null,
            targetRegion: entry.targetRegion ?? null,
            targetExitId: entry.targetExitId ?? null,
            isBackExit: entry.isBackExit ?? false,
            isTeleporter: entry.isTeleporter ?? false,
            // ⛓ tile-arrival-fix: where this exit lands the player in its TARGET (the atlas projection's `arrivalTile`,
            // the game's own landing). Read by procgenPlayer into `arrivedFrom.arrival_tile` (mazeArrival.js).
            ...(validTile(entry.arrivalTile) ? { arrivalTile: { x: entry.arrivalTile.x, y: entry.arrivalTile.y } } : {}),
        });
    };
    const exitsProvided = Array.isArray(opts.exits) || !!opts.exit;
    if (Array.isArray(opts.exits)) {
        opts.exits.forEach((e, i) => addExit(e, `exit_${i}`));
    }
    if (opts.exit) {
        // Legacy single-exit shorthand. Default id is 'exit' to match
        // what the old extractPathsAndObstacles emitted.
        addExit(opts.exit, 'exit');
    }
    if (!exitsProvided) {
        // Caller didn't specify any exit shape — default to the old
        // "exit at bottom-right" for ergonomics. Explicit `exits: []`
        // is respected as "this region has no exits" (e.g. when
        // wallOffUnusedExits stripped them all).
        addExit({ x: width - 1, y: height - 1 }, 'exit');
    }

    return {
        width, height, tiles, entrance, exits,
        // Sparse overlays keyed by "x,y". Obstacles block entry unless
        // inventory clears them; items add themselves to inventory on
        // successful entry. Both sit on top of floor tiles.
        obstacles: new Map(),
        items: new Map(),
        // Cross-game consumable tiles (X1). Two more sparse overlays on
        // the same posKey scheme, both deliberately OUTSIDE the item /
        // location machinery:
        //   consumableTiles: Map<posKey, {substrate, type, count}> —
        //     stepping on one grants another game's consumable through
        //     the resourceChannels bus. NOT an AP location (D10): no
        //     location table entry, no AP tracking, no pickup cost, and
        //     winnability logic ignores them entirely (D5).
        //   manaTiles: Map<posKey, amount> — refills the shared loop-mode
        //     mana pool via the mana channel's gainMana leg.
        // Both stay empty unless a generator's content-module pass fills
        // them, so worlds built without the knobs are byte-identical.
        consumableTiles: new Map(),
        manaTiles: new Map(),
        // PROCGEN ELEMENTS arc 2 slice 1 — mechanism family A.
        //
        //   blocks:  Map<posKey, true>   — the INITIAL positions of pushable
        //     blocks. The world stays the STATIC description: where the blocks
        //     are RIGHT NOW is `state.blocks` (see createState), because a push
        //     is a move the player makes and the BFS must be able to branch on
        //     it. Anything that mutates this Map is redefining the level.
        //   buttons: Map<posKey, buttonId> — a button is WALKABLE and is never
        //     picked up, so it is neither an obstacle nor an item.
        //     ⚖ Q1 answered: a NEW Map rather than an item with a lib `kind`.
        //     Decisive reason, beyond "a button is not picked up":
        //     `extractPathsAndObstacles` enumerates `world.items` as the
        //     region's Archipelago LOCATIONS — a button parked there would
        //     invent a phantom AP check on every level that has one.
        //   buttonLib: {[buttonId]: {kind:'button', holds:<tokenId>, …}} — the
        //     BEHAVIOUR of each button id. Defaults to `{}` and has no shared
        //     base library on purpose: ⚖ design ruling 21 retires the fixed
        //     colour list, so every button is a per-instance id (like
        //     `logic_gate_<N>`) created by whoever places it. `holds` names the
        //     token the button DERIVES while pressed — see heldTokens.
        //
        // All three stay empty on every world nobody put a block in, so the
        // whole mechanism is reached by a code path that does not run.
        blocks: new Map(),
        buttons: new Map(),
        buttonLib: opts.buttonLib ?? {},
        // ITEM ACTIONS: `{[actionId]: {item, primitive:'strike', condition, key}}`.
        // Empty on every world nobody gave one, which keeps item actions off.
        actionLib: opts.actionLib ?? {},
        itemLib: opts.itemLib ?? DEFAULT_ITEMS,
        obstacleLib: opts.obstacleLib ?? DEFAULT_OBSTACLES,
    };
}

/**
 * Returns the exit at (x, y), or null if no exit sits there.
 *
 * Maintains a position-keyed cache (`world._exitsByPos`) so the BFS
 * goal predicate / step pipeline don't pay an O(exits) iterator
 * allocation per state visit. The cache is rebuilt lazily when
 * `world.exits.size` no longer matches it (after wallOffUnusedExits,
 * after the driver adds back-exits, etc.) — coarse but correct, and
 * the rebuild cost is amortised across the many subsequent lookups
 * inside a single BFS run.
 */
export function getExitAt(world, x, y) {
    if (!world._exitsByPos || world._exitsByPos.size !== world.exits.size) {
        const cache = new Map();
        for (const e of world.exits.values()) {
            cache.set(`${e.x},${e.y}`, e);
        }
        world._exitsByPos = cache;
    }
    return world._exitsByPos.get(`${x},${y}`) ?? null;
}

/**
 * The first exit in insertion order. Used by single-exit code paths
 * (gate-and-key placement, walker manhattan scoring) that haven't yet
 * been generalised to multi-exit. New consumers should iterate
 * `world.exits` directly.
 */
export function getDefaultExit(world) {
    return world.exits.values().next().value ?? null;
}

/**
 * ⛓ DEDUP M13 — **THE OVERLAY KEY, AND ITS INVERSE, IN ONE PLACE.** Every
 * `Map<posKey, …>` in this file is keyed here; the READ-BACK was open-coded
 * five times outside it (twice below in `serializeMazeEntities`, twice in
 * `mazeAutopather`, once in `mazeElementOverlay`), so the two halves of one
 * encoding had six authors and only one of them was named. ⛔ EXPORTED because
 * the readers are in other files — the key's SPELLING is this module's, and a
 * consumer that splits it by hand is a second spelling waiting to disagree.
 */
export function posKey(x, y) { return `${x},${y}`; }

/**
 * ⛓ `"3,4"` → `{x: 3, y: 4}`. ⚠ It takes the FIRST TWO fields and ignores the
 * rest, which is what the autopather's time-expanded `"x,y,t"` state keys need
 * — the reconstruction wants the CELL out of a key that also carries the turn.
 */
export function unposKey(key) {
    const [x, y] = String(key).split(',').map(Number);
    return { x, y };
}

/**
 * Inverse of `mazeSerializer.js`'s serializeMazeWorld — its sibling in this
 * module since APWORLD EDITOR HUB slice H3b brought it home from
 * `procgenPipeline/`. Reconstructs a playable maze world from a sidecar
 * payload (JSON-safe arrays / plain objects) into the in-memory shape
 * (Int8Array for tiles, Maps for obstacles and items).
 *
 * AP-canonical metadata baked into the sidecar by the pipeline at
 * serialization time (per-item locationName, per-exit exitName /
 * targetRegion) is preserved on the deserialized world so the
 * substrate can publish user:locationCheck and user:regionMove with
 * the right names without consulting any external lookup at runtime.
 *
 *   sidecar.exits[].{exitName,targetRegion} → world.exits Map entries
 *   sidecar.items[].locationName            → world.itemLocationNames
 *                                             Map<"x,y", name>
 *
 * Backward-compat: a sidecar emitted before multi-exit shipped
 * carries a singular `exit: {x, y, exitName, targetRegion}` field.
 * Read that as a one-element `exits` list with id 'exit'.
 *
 * The sidecar's `obstacleLib` field carries only per-instance entries
 * the pipeline added on top of the base library (typically
 * logic_gate_<N> entries for top-down placements). They're merged
 * with the supplied base library so the deserialized world has a
 * complete obstacleLib.
 */
export function deserializeMazeWorld(sidecar, opts = {}) {
    if (!sidecar || typeof sidecar !== 'object') {
        throw new Error('deserializeMazeWorld: sidecar must be an object');
    }
    const { width, height, tiles, entrance, obstacles, items } = sidecar;
    if (!Array.isArray(tiles) || tiles.length !== width * height) {
        throw new Error(`deserializeMazeWorld: tiles length ${tiles?.length} != ${width}*${height}`);
    }

    const baseItemLib = opts.baseItemLib ?? opts.itemLib ?? DEFAULT_ITEMS;
    const itemLib = { ...baseItemLib, ...(sidecar.itemLib ?? {}) };
    const baseObstacleLib = opts.baseObstacleLib ?? DEFAULT_OBSTACLES;
    const obstacleLib = { ...baseObstacleLib, ...(sidecar.obstacleLib ?? {}) };
    // Buttons have no shared base library (every id is per-instance), so the
    // sidecar's entries ARE the library unless a caller supplies a base.
    const buttonLib = { ...(opts.baseButtonLib ?? {}), ...(sidecar.buttonLib ?? {}) };
    const actionLib = checkActionLib(sidecar.action_lib, 'deserializeMazeWorld');

    // Multi-exit-aware load with legacy single-exit shorthand.
    let exitsInput;
    if (Array.isArray(sidecar.exits)) {
        exitsInput = sidecar.exits.map((e) => ({
            exit_id: e.exit_id ?? 'exit',
            x: e.x,
            y: e.y,
            side: e.side ?? null,
            exitName: e.exitName ?? null,
            targetRegion: e.targetRegion ?? null,
            targetExitId: e.targetExitId ?? null,
            isBackExit: e.isBackExit ?? false,
            isTeleporter: e.isTeleporter ?? false,
            ...(validTile(e.arrivalTile) ? { arrivalTile: { x: e.arrivalTile.x, y: e.arrivalTile.y } } : {}),
        }));
    } else if (sidecar.exit) {
        exitsInput = [{
            exit_id: 'exit',
            x: sidecar.exit.x,
            y: sidecar.exit.y,
            side: sidecar.exit.side ?? null,
            exitName: sidecar.exit.exitName ?? null,
            targetRegion: sidecar.exit.targetRegion ?? null,
        }];
    }

    const world = createWorld(width, height, {
        entrance: { x: entrance.x, y: entrance.y },
        exits: exitsInput,
        itemLib,
        obstacleLib,
        buttonLib,
        actionLib,
    });

    world.tiles.set(tiles);

    for (const o of obstacles ?? []) {
        world.obstacles.set(posKey(o.x, o.y), o.id);
    }

    const itemLocationNames = new Map();
    for (const i of items ?? []) {
        world.items.set(posKey(i.x, i.y), i.id);
        if (i.locationName) {
            itemLocationNames.set(posKey(i.x, i.y), i.locationName);
        }
    }
    world.itemLocationNames = itemLocationNames;

    // Blocks and buttons (arc 2 slice 1). ADDITIVE: absent on every sidecar
    // written before this slice, and createWorld already seeded empty Maps, so
    // an old sidecar loads exactly as it did. Emitted by
    // serializeMazeEntities, which omits both when empty.
    // ⛓ BLOCK KINDS (session tile-mechanisms-m1): on a `block_lib` world every block names its kind (the Map's value);
    // elsewhere a block is `true`, walk-pushed. ⛔ The retired `block_strike` is refused by name (one spelling).
    if (sidecar.block_strike !== undefined) {
        throw new Error('deserializeMazeWorld: "block_strike" is retired — a struck block is a `block_lib` kind '
            + '(`{spear: {walk: false, struck_by: [...]}}`) named by each block');
    }
    if (sidecar.block_lib !== undefined) world.blockLib = checkBlockLib(sidecar.block_lib, world.actionLib, 'deserializeMazeWorld');
    for (const b of sidecar.blocks ?? []) {
        world.blocks.set(posKey(b.x, b.y), checkBlockKind(world, b, 'deserializeMazeWorld'));
    }
    for (const b of sidecar.buttons ?? []) {
        world.buttons.set(posKey(b.x, b.y), b.id);
    }

    // Cross-game consumable tiles (X1). Absent on every pre-X1 sidecar
    // and on any world generated with the knobs at their byte-inert
    // defaults; createWorld already seeded empty Maps, so absence is a
    // no-op rather than a special case.
    for (const c of sidecar.consumableTiles ?? []) {
        world.consumableTiles.set(posKey(c.x, c.y), {
            substrate: c.substrate,
            type: c.type,
            count: c.count,
        });
    }
    for (const m of sidecar.manaTiles ?? []) {
        world.manaTiles.set(posKey(m.x, m.y), m.amount);
    }

    // Loop-mode plumbing (Phase 3): both fields ride through verbatim
    // when present on the sidecar. The runtime substrate uses them to
    // compute per-tile cost = baseRegionCost / longestShortestPath.
    if (typeof sidecar.longestShortestPath === 'number') {
        world.longestShortestPath = sidecar.longestShortestPath;
    }
    if (sidecar.manaEnabled === true) {
        world.manaEnabled = true;
    }
    // steps cost mana in Loop mode only (its reader: `mazeRoomUI._roomCostsMana`)
    if (sidecar.loopModeMana === true) {
        world.loopModeMana = true;
    }
    // Phase 6h: fogEnabled rides through when the sidecar carries `true`
    // (the engine stamps it on the envelope). Its one WORLD reader is the
    // maze panel's _adoptLoadedRegion (mazeRoomUI.js), which lets a boolean
    // on the world override the persisted fog checkbox, so the region's fog
    // is a property of the world rather than a UI preference; without the
    // flag the panel keeps the checkbox's value. (PRESET SIDECARS C1: this
    // comment used to name a text-adventure `_adoptLoadedRegion` reader —
    // none exists; that substrate's room does not carry the flag at all.)
    if (sidecar.fogEnabled === true) {
        world.fogEnabled = true;
    }
    // tutorial-bugs: how the room is entered ('zone' → the entrance; 'region'
    // → the exit back). Its reader is `resolveMazeArrival` (mazeArrival.js);
    // absent keeps that function's own rule.
    if (sidecar.arrival === 'zone' || sidecar.arrival === 'region') {
        world.arrival = sidecar.arrival;
    }
    // ⛓ SHARED LEVEL WORLD (tile-primitives Stage 2): which AP region owns
    // which cell. Absent on every other sidecar, so `world.sharedWorld` stays
    // undefined and nothing below changes for them.
    if (sidecar.shared_world !== undefined) {
        world.sharedWorld = checkSharedWorld(sidecar.shared_world, width, height, 'deserializeMazeWorld');
    }
    // ⛓ ATLAS PROVENANCE (maze-seedling-art-1): which level of its atlas map the
    // grid IS, kept so the panel can paint that level's room under the maze
    // (`mazeSeedlingSkin.seedlingSkinFor`). Drawing only — no rule, move or BFS
    // reads it. Absent (no integer `level`) on every other sidecar, so
    // `world.atlas` stays undefined.
    if (Number.isInteger(sidecar.level)) {
        world.atlas = Object.freeze({
            level: sidecar.level,
            tileSize: sidecar.tile_size ?? null,
            origin: sidecar.origin ? Object.freeze({ x: sidecar.origin.x, y: sidecar.origin.y }) : null,
        });
    }
    // ⛓ ARROW TRAPS: absent on every other sidecar, so `world.traps` stays
    // undefined and `armedTrapAt` answers null without looking.
    if (sidecar.traps !== undefined) {
        Object.assign(world, checkTraps(sidecar.traps, sidecar.trapLib, width, height, 'deserializeMazeWorld'));
    }
    // ⛓ ENTRY GATES: absent on every other sidecar, so `world.entryGates` stays
    // undefined and `step` never looks.
    if (sidecar.entry_gates !== undefined) {
        world.entryGates = checkEntryGates(sidecar.entry_gates, obstacleLib, width, height, 'deserializeMazeWorld');
    }
    // ⛓ BLOCK SINKS: absent on every other sidecar, so `world.blockSinks` stays undefined and a push never sinks.
    if (sidecar.block_sinks !== undefined) {
        world.blockSinks = checkBlockSinks(sidecar.block_sinks, width, height, 'deserializeMazeWorld');
    }
    // ⛓ STRUCK FROM A STANCE: an action an obstacle entry does not name in `struck_from` strikes it through its cells, as before.
    checkStruckFrom(obstacleLib, world.actionLib, width, height, 'deserializeMazeWorld');
    // ⛓ PULLS: absent on every other sidecar, so `world.pulls` stays undefined and a move is never pulled.
    if (sidecar.pulls !== undefined) world.pulls = checkPulls(sidecar.pulls, world, 'deserializeMazeWorld');
    // ⛓ PULSERS: absent on every other sidecar, so `world.pulsers` stays undefined and no step pulses.
    if (sidecar.pulsers !== undefined) world.pulsers = checkPulsers(sidecar.pulsers, world, 'deserializeMazeWorld');
    // ⛓ LATCHING BUTTONS: last, once every cell they could collide with is placed.
    checkButtonLib(world, 'deserializeMazeWorld');

    // Hazards (maze content modules Phase 2). Each sidecar entry is the
    // immutable shape (tiles + cycleLength + length + shape); phase
    // initializes to 0 here, matching the v1 region-reset model where
    // every region entry starts hazards fresh. resetHazards from the
    // substrate also resets to 0 after teleport.
    if (Array.isArray(sidecar.hazards) && sidecar.hazards.length > 0) {
        world.hazards = sidecar.hazards.map((h) => ({
            shape: h.shape,
            length: h.length,
            tiles: (h.tiles ?? []).map((t) => ({ x: t.x, y: t.y })),
            cycleLength: h.cycleLength,
            phase: 0,
        }));
    }

    return world;
}

export function getObstacle(world, x, y) {
    return world.obstacles.get(posKey(x, y));
}

export function setObstacle(world, x, y, obstacleId) {
    world.obstacles.set(posKey(x, y), obstacleId);
}

export function clearObstacle(world, x, y) {
    world.obstacles.delete(posKey(x, y));
}

export function getItem(world, x, y) {
    return world.items.get(posKey(x, y));
}

export function setItem(world, x, y, itemId) {
    world.items.set(posKey(x, y), itemId);
}

export function clearItem(world, x, y) {
    world.items.delete(posKey(x, y));
}

// --- Blocks and buttons (arc 2 slice 1) ---
//
// Same posKey overlay scheme as items/obstacles, and the same tolerance for a
// world that predates them (hand-authored, library-instantiated, or built by a
// caller that never ran createWorld).
//
// ⛔ `world.blocks` is the level's INITIAL block layout, not the live one.
// During play / BFS the live positions are `state.blocks`; setBlock on a world
// mid-solve would be editing the level under the solver.

export function getBlock(world, x, y) {
    return world.blocks?.get(posKey(x, y)) ?? false;
}

/** Place a block; `kind` names its `block_lib` kind on a block-kind world (see `checkBlockLib`), else it is `true`. */
export function setBlock(world, x, y, kind = true) {
    if (!world.blocks) world.blocks = new Map();
    world.blocks.set(posKey(x, y), kind);
}

export function clearBlock(world, x, y) {
    world.blocks?.delete(posKey(x, y));
}

export function getButton(world, x, y) {
    return world.buttons?.get(posKey(x, y));
}

export function setButton(world, x, y, buttonId) {
    if (!world.buttons) world.buttons = new Map();
    world.buttons.set(posKey(x, y), buttonId);
}

export function clearButton(world, x, y) {
    world.buttons?.delete(posKey(x, y));
}

/**
 * ⛓ The `action_lib` sidecar field, CHECKED — the one reader both level
 * loaders (`deserializeMazeWorld`, procgenMaze's `deserializeMazeLevel`) call.
 * Absent → `{}` (no item actions). ⛔ An entry naming a primitive other than
 * `strike` is refused BY NAME rather than loaded as a use that does nothing.
 */
export function checkActionLib(lib, who) {
    if (lib === undefined || lib === null) return {};
    for (const [id, entry] of Object.entries(typeof lib === 'object' && !Array.isArray(lib) ? lib : {})) {
        if (entry && typeof entry === 'object' && entry.rule !== undefined) checkActionRule(entry, id, who);
    }
    if (typeof lib !== 'object' || Array.isArray(lib)) {
        throw new Error(`${who}: "action_lib" must be an object of action entries, got ${JSON.stringify(lib)}`);
    }
    for (const [id, entry] of Object.entries(lib)) {
        if (!entry || typeof entry !== 'object') {
            throw new Error(`${who}: action_lib.${id} must be an object`);
        }
        if (entry.primitive !== PRIMITIVE_STRIKE) {
            throw new Error(`${who}: action_lib.${id} names primitive ${JSON.stringify(entry.primitive)}; `
                + `only '${PRIMITIVE_STRIKE}' is modelled`);
        }
        if (entry.footprint !== undefined) checkFootprint(entry.footprint, id, who);
        if (entry.push !== undefined && !PUSH_MODES.includes(entry.push)) {
            throw new Error(`${who}: action_lib.${id}.push is ${JSON.stringify(entry.push)}; one of ${PUSH_MODES.join(', ')}`);
        }
    }
    return { ...lib };
}

/**
 * ⛓ WEAPON FOOTPRINTS (session tile-primitives-weapon-footprints, ⚖ 2026-10-28 "Tile centre", "All 4, one slice"). An
 * `action_lib` entry may carry `footprint: {N, E, S, W}` → `[[dx, dy]…]`: the cells a use hits, as offsets from the
 * player's cell, per facing. Seedling's are DERIVED from the game's hit rects at the tile-centre stance
 * (`flashPanel/seedlingWeaponFootprints.js`): a sword swing also hits the two side cells and the faced cell's
 * diagonals, a spear thrust two cells ahead, Fire all eight neighbours. Absent, a use hits the faced cell — every
 * world before this slice. ⛔ A missing facing, a non-integer offset, a repeated one or the player's own cell is refused BY NAME.
 */
function checkFootprint(fp, id, who) {
    if (!fp || typeof fp !== 'object' || Array.isArray(fp)) {
        throw new Error(`${who}: action_lib.${id}.footprint must be an object {N, E, S, W}, got ${JSON.stringify(fp)}`);
    }
    for (const dir of INPUTS) {
        const cells = fp[dir];
        if (!Array.isArray(cells) || cells.some((c) => !Array.isArray(c) || c.length !== 2 || !c.every(Number.isInteger))) {
            throw new Error(`${who}: action_lib.${id}.footprint.${dir} must be a list of [dx, dy] integer pairs, got ${JSON.stringify(cells)}`);
        }
        if (cells.some(([dx, dy]) => dx === 0 && dy === 0)) {
            throw new Error(`${who}: action_lib.${id}.footprint.${dir} names [0, 0], the player's own cell`);
        }
        if (new Set(cells.map((c) => c.join(','))).size !== cells.length) {
            throw new Error(`${who}: action_lib.${id}.footprint.${dir} names a cell twice: ${JSON.stringify(cells)}`);
        }
    }
}

/**
 * ⛓⛓ STRUCK FROM A STANCE (session tile-primitives-lightpoles, ⚖ 2026-10-28 "Rope-shaped, stances"). An obstacle entry
 * with one canonical cell `at` (where its one broken state is recorded) may carry `struck_from: {<actionId>: ["x,y,F"…]}`:
 * the STANCES — a cell and a facing — from which a use of that action strikes it. ⛓ PER ACTION (session
 * tile-fire-breaks-rocks): an action the entry NAMES in `struck_from` strikes it only from those stances, never through
 * its cells; an action it is `struck_by` but does not name strikes it through its cells, as an entry without
 * `struck_from` is struck. Seedling's LightPole names every arm it is struck by (its bob box is not a cell, L62's
 * straddles two columns, and its cells are the DarkTraps its light kills, whose `hit()` is empty, `DarkTrap.as:56-59`), so
 * it is struck from stances only. An ordinary BreakableRock names Fire alone: the slash and the thrust hit it through its
 * cell (`Player.as:924,989` → `genericHit`), the flame from the stances whose flame reaches that rock and no other
 * responder (`Player.as:1015-1035`; the rules' own `seedlingRockBreakers.rockFireSides`). The stances are derived by the
 * producer from the game's hit rects (`poleThrustStances`, `rockFireSides`, the rules' own), so maze and rules read one
 * set. ⛔ An entry without `at`, an action it is not `struck_by` or the world lacks, a malformed stance or one off the
 * grid is refused BY NAME.
 */
function checkStruckFrom(lib, actionLib, width, height, who) {
    for (const [id, entry] of Object.entries(lib ?? {})) {
        if (entry?.struck_from === undefined) continue;
        const bad = (m) => new Error(`${who}: obstacleLib.${id}.struck_from ${m}`);
        if (typeof entry.at !== 'string') throw bad('needs one canonical cell (`at`) to record its strike at');
        const sf = entry.struck_from;
        if (!sf || typeof sf !== 'object' || Array.isArray(sf) || Object.keys(sf).length === 0) {
            throw bad(`must be a non-empty object {actionId: ["x,y,F"…]}, got ${JSON.stringify(sf)}`);
        }
        for (const [actionId, stances] of Object.entries(sf)) {
            if (!(entry.struck_by ?? []).includes(actionId)) throw bad(`names "${actionId}", which the entry is not struck_by`);
            if (!actionLib?.[actionId]) throw bad(`names "${actionId}", which the action_lib does not hold`);
            if (!Array.isArray(stances) || stances.length === 0) throw bad(`.${actionId} must be a non-empty list`);
            for (const st of stances) {
                const m = typeof st === 'string' ? /^(\d+),(\d+),([NESW])$/.exec(st) : null;
                if (!m || Number(m[1]) >= width || Number(m[2]) >= height) {
                    throw bad(`.${actionId} holds ${JSON.stringify(st)}, not an in-grid "x,y,F" stance`);
                }
            }
        }
    }
}

/**
 * The canonical cells (`at`) of the obstacles a use of `actionId` strikes FROM this stance + facing (`struck_from`),
 * sorted; `[]` without a facing. Not filtered by `broken` (the caller's).
 */
export function stanceStrikes(world, state, actionId) {
    if (state?.facing === undefined) return [];
    const hit = stanceIndexOf(world).get(`${state.player_pos.x},${state.player_pos.y},${state.facing}`)?.get(actionId);
    return hit === undefined ? [] : hit;
}

/**
 * The world's `struck_from` stances INDEXED: "x,y,F" → actionId → the sorted canonical cells (`at`) struck from there.
 * CACHED per (obstacle map, library) and rebuilt when either object or the obstacle count changes (an edit), as
 * `ropesOf` is: `step` asks on every use of every search, so a stance is one lookup, never a walk of the obstacles.
 */
const STANCE_CACHE = new WeakMap();
function stanceIndexOf(world) {
    const lib = world.obstacleLib;
    if (!lib || !world.obstacles) return EMPTY_STANCES;
    const hit = STANCE_CACHE.get(world.obstacles);
    if (hit && hit.lib === lib && hit.size === world.obstacles.size) return hit.index;
    const sets = new Map();
    for (const id of new Set(world.obstacles.values())) {
        const entry = lib[id];
        if (entry?.struck_from === undefined) continue;
        for (const [actionId, stances] of Object.entries(entry.struck_from)) {
            for (const stance of stances) {
                if (!sets.has(stance)) sets.set(stance, new Map());
                const byAction = sets.get(stance);
                if (!byAction.has(actionId)) byAction.set(actionId, new Set());
                byAction.get(actionId).add(entry.at);
            }
        }
    }
    const index = new Map([...sets].map(([stance, byAction]) => [stance,
        new Map([...byAction].map(([actionId, ats]) => [actionId, Object.freeze([...ats].sort())]))]));
    STANCE_CACHE.set(world.obstacles, { lib, size: world.obstacles.size, index });
    return index;
}
const EMPTY_STANCES = new Map();

/**
 * The cells a use of `actionId` hits from `state` (its stance + facing), in the grid: the entry's `footprint` for the
 * facing, else the faced cell. `[]` when the state carries no facing or the world has no such action.
 */
export function footprintCells(world, state, actionId) {
    const d = DELTAS[state?.facing];
    const entry = world.actionLib?.[actionId];
    if (!d || !entry) return [];
    const offsets = entry.footprint?.[state.facing] ?? [[d.dx, d.dy]];
    const { x, y } = state.player_pos;
    return offsets.map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
        .filter((c) => c.x >= 0 && c.y >= 0 && c.x < world.width && c.y < world.height);
}

/**
 * ⛓ A STRIKE THAT NEEDS SEVERAL ITEMS (session tile-primitives-sphere-order-1, ⚖ 2026-10-25 "action_lib `rule`").
 * An `action_lib` entry needs either one `item` or a `rule` — a `Has`, or an `And` of `Has` (each count 1),
 * the producer's resolved condition, never hand-written. Seedling's ghost rock breaks only to the Ghost Sword,
 * a FUSION flag: And(Ghost Sword Fusion, Ghost Spear, Progressive Sword). A conjunction of items keeps the
 * needed set EXACT, so every reader asks the same two questions (`actionItems`, `actionUsable`). ⛔ An `Or`,
 * a count, or an entry naming both `item` and `rule` is refused BY NAME.
 */
function checkActionRule(entry, id, who) {
    if (entry.item !== undefined) {
        throw new Error(`${who}: action_lib.${id} names both an item and a rule — one or the other`);
    }
    const has = entry.rule?.rule === 'Has' ? [entry.rule] : entry.rule?.rule === 'And' ? entry.rule.children ?? [] : null;
    if (!has || has.length === 0 || has.some((h) => h?.rule !== 'Has' || typeof h.args?.item_name !== 'string'
        || (h.args.count ?? 1) !== 1)) {
        throw new Error(`${who}: action_lib.${id} rule must be a Has or an And of Has (count 1), got ${JSON.stringify(entry.rule)}`);
    }
}

/** The items an `action_lib` entry needs in hand: its `item`, or every item its `rule` names (sorted). */
export function actionItems(entry) {
    if (!entry) return [];
    if (entry.rule !== undefined) {
        const has = entry.rule.rule === 'Has' ? [entry.rule] : entry.rule.children ?? [];
        return [...new Set(has.map((h) => h.args.item_name))].sort();
    }
    return entry.item ? [entry.item] : [];
}

/** True iff `inv` (a Set or Map of items) holds every item the `action_lib` entry needs. */
export function actionUsable(entry, inv) {
    return actionItems(entry).every((item) => inv.has(item));
}

/**
 * ⛓ The `traps` + `trapLib` sidecar fields, CHECKED: `traps` = `[{x, y, id,
 * label?, lane: [{x, y}…]}]` (the trap's cell and the cells its lane covers),
 * `trapLib` = `{[id]: {kind, name?, active: <token>, fires}}`. Returns the world
 * fields `{traps, trapLib, trapLanes}` (`trapLanes`: posKey → trap indices).
 * ⛔ An unknown `fires`, a missing entry or a lane cell off the grid is refused BY NAME.
 */
export function checkTraps(traps, lib, width, height, who) {
    if (!Array.isArray(traps)) throw new Error(`${who}: "traps" must be an array, got ${JSON.stringify(traps)}`);
    const trapLib = { ...(lib ?? {}) };
    for (const [id, entry] of Object.entries(trapLib)) {
        if (!TRAP_FIRES.includes(entry?.fires)) {
            throw new Error(`${who}: trapLib.${id}.fires is ${JSON.stringify(entry?.fires)}; one of ${TRAP_FIRES.join(', ')}`);
        }
        if (typeof entry.active !== 'string' || entry.active === '') {
            throw new Error(`${who}: trapLib.${id} names no group token (\`active\`)`);
        }
    }
    const trapLanes = new Map();
    const out = traps.map((t, i) => {
        if (!trapLib[t?.id]) throw new Error(`${who}: traps[${i}] names "${t?.id}", which trapLib does not define`);
        const lane = (t.lane ?? []).map((c) => {
            assertInBounds(width, height, c, `traps[${i}] lane cell`);
            return posKey(c.x, c.y);
        });
        for (const key of lane) {
            if (!trapLanes.has(key)) trapLanes.set(key, []);
            trapLanes.get(key).push(i);
        }
        return { x: t.x, y: t.y, id: t.id, label: t.label ?? t.id, lane };
    });
    return { traps: out, trapLib, trapLanes };
}

/** The ownership alphabet (the projection's `SHARED_WORLD_ALPHABET` — kept in sync by test). */
export const SHARED_WORLD_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * ⛓ The `shared_world` payload field, CHECKED — `{key, regions, rows,
 * entrances, links}` (written by the atlas projection's `projectLevelWorld`).
 * `rows[y][x]` is the index (in `SHARED_WORLD_ALPHABET`) of the AP region in
 * `regions` that owns the cell, or `.` for "no news". A malformed one is
 * refused BY NAME rather than loaded as a world whose crossings fire nowhere.
 */
export function checkSharedWorld(sw, width, height, who) {
    const bad = (why) => new Error(`${who}: "shared_world" ${why}`);
    if (!sw || typeof sw !== 'object' || Array.isArray(sw)) throw bad('must be an object');
    if (typeof sw.key !== 'string' || sw.key === '') throw bad('needs a non-empty string "key"');
    if (!Array.isArray(sw.regions) || sw.regions.length === 0
            || sw.regions.some((r) => typeof r !== 'string' || r === '')) {
        throw bad('needs a non-empty "regions" list of AP region names');
    }
    if (sw.regions.length > SHARED_WORLD_ALPHABET.length) throw bad(`names more regions than the alphabet holds`);
    if (!Array.isArray(sw.rows) || sw.rows.length !== height
            || sw.rows.some((r) => typeof r !== 'string' || r.length !== width)) {
        throw bad(`"rows" must be ${height} strings of length ${width}`);
    }
    for (const row of sw.rows) {
        for (const ch of row) {
            if (ch === '.') continue;
            const i = SHARED_WORLD_ALPHABET.indexOf(ch);
            if (i < 0 || i >= sw.regions.length) throw bad(`"rows" holds '${ch}', which names no region`);
        }
    }
    const entrances = {};
    for (const r of sw.regions) {
        const at = sw.entrances?.[r];
        if (!at || !Number.isInteger(at.x) || !Number.isInteger(at.y)) throw bad(`has no entrance for "${r}"`);
        entrances[r] = { x: at.x, y: at.y };
    }
    return {
        key: sw.key,
        regions: sw.regions.slice(),
        rows: sw.rows.slice(),
        entrances,
        links: { ...(sw.links ?? {}) },
    };
}

/**
 * ⛓ ENTRY GATES (session tile-primitives-water-exits, ⚖ 2026-10-25 "Level world + step gates"): a gate on ENTERING
 * a cell while MOVING one way — `[{x, y, dir, gate}]`, `dir` the move's direction (N/S/E/W), `gate` the id of a
 * `obstacleLib` entry whose clearance that move needs, or `null` (no entry that way at all). It is the game's
 * DIRECTION physics as the region analyzer prices a step (`regionAtlasAnalyzer.stepCost`: a waterfall climbed north
 * costs the Feather, a cliff face refuses): the projection folds both cells' gates of a directed step into the cell
 * it enters, so the engine reads one cell. Returns `Map<"x,y,dir", id|null>`.
 */
export function checkEntryGates(gates, lib, width, height, who) {
    const bad = (why) => new Error(`${who}: "entry_gates" ${why}`);
    if (!Array.isArray(gates)) throw bad('must be a list');
    const out = new Map();
    for (const g of gates) {
        if (!Number.isInteger(g?.x) || !Number.isInteger(g?.y) || g.x < 0 || g.y < 0 || g.x >= width || g.y >= height) {
            throw bad(`entry ${JSON.stringify(g)} is not a cell of the ${width}x${height} grid`);
        }
        if (!DELTAS[g.dir]) throw bad(`entry at (${g.x},${g.y}) has dir "${g.dir}", not one of N/S/E/W`);
        if (g.gate !== null && !lib?.[g.gate]) throw bad(`entry at (${g.x},${g.y}) moving ${g.dir} names gate "${g.gate}", which the obstacleLib does not hold`);
        const key = `${g.x},${g.y},${g.dir}`;
        if (out.has(key)) throw bad(`lists (${g.x},${g.y}) moving ${g.dir} twice`);
        out.set(key, g.gate);
    }
    return out;
}

/**
 * The entry gate that refuses entering (x, y) moving `dir` with `inv`: `undefined` when the move is open, `null`
 * when no entry that way exists, else the shut gate's id.
 */
function shutEntryAt(world, x, y, dir, inv, clearanceOpts) {
    const key = `${x},${y},${dir}`;
    if (!world.entryGates?.has(key)) return undefined;
    const gate = world.entryGates.get(key);
    if (gate === null) return null;
    return isObstacleCleared(gate, inv, world.obstacleLib, clearanceOpts) ? undefined : gate;
}

/**
 * ⛓ BLOCK SINKS (session tile-primitives-sphere-order-1, ⚖ 2026-10-25 "Sink from grid terrain"): the cells a pushed
 * block SINKS into — `[{x, y}]`. Seedling's `PushableBlock` is destroyed when it comes to rest on water, lava or a pit
 * (`PushableBlock.as`: tile t 1 / 17 / 6 → `destroy = true`; water is a "Tile", not "Solid", so the block slides in).
 * A block pushed onto a sink cell is REMOVED from `state.blocks` for this visit (blocks are per visit); the cell keeps
 * whatever gate it has for the player (the water stays water). A sink cell takes the block whatever its own obstacle
 * says — the projection lays sinks only on terrain the game's block enters. Entry gates still refuse it.
 * ⛓ PIT SINKS (session tile-primitives-pit-sinks-landings): a sink cell need not be FLOOR — a pit the player cannot
 * walk still takes a block (L63's spear block dies in the pit at [8,6]); every other non-floor cell refuses it.
 * Returns the Set of posKeys.
 */
export function checkBlockSinks(sinks, width, height, who) {
    const bad = (why) => new Error(`${who}: "block_sinks" ${why}`);
    if (!Array.isArray(sinks)) throw bad('must be a list');
    const out = new Set();
    for (const c of sinks) {
        if (!Number.isInteger(c?.x) || !Number.isInteger(c?.y) || c.x < 0 || c.y < 0 || c.x >= width || c.y >= height) {
            throw bad(`cell ${JSON.stringify(c)} is not a cell of the ${width}x${height} grid`);
        }
        const key = posKey(c.x, c.y);
        if (out.has(key)) throw bad(`lists (${c.x},${c.y}) twice`);
        out.add(key);
    }
    return out;
}

/**
 * ⛓ PULLS (session tile-primitives-sphere-order-9, ⚖ 2026-10-29 "Forced pull, rules' disc"): a trap that reels the player
 * onto its own cell — `[{x, y, from: [{x, y}], gate}]`, `(x, y)` the trap's cell, `from` the cells it grabs from (its
 * DISC, the trap's cell excluded), `gate` the id of an `obstacleLib` entry whose clearance survives the ride. Seedling's
 * `LavaTrap` (`LavaTrap.as:22,56-90`): within 32 px its tongue reels the player onto the trap's tile across lava or a
 * pit, released with the Dark Suit (else killed), and it re-arms only once the player is out of range again. So a MOVE
 * from outside a disc into it, holding the gate, ends on the trap's cell (`pullAfterMove`); an arrival inside the disc
 * is not pulled until it has left. Without the gate nothing happens — the rules producer's own bound (the disc is not
 * lethal there either), named. Discs may overlap (L108's ferry: released on one trap, the next step enters the next
 * trap's disc from outside it, so that trap fires). Refused by name: a disc cell that is an exit tile, a trap cell that
 * is not floor, ONE step that enters two discs from outside both unless all but one trap YIELD it, a trap whose cell
 * lies in another's disc (the landing would fire the next tongue: chained pulls are not modelled), and a world with
 * arrow traps too.
 * ⛓ `yields` (session tile-primitives-sphere-order-10, ⚖ 2026-10-30 "First range entered"): `[{from, to}]`, the steps
 * into its disc this trap does NOT take because another trap's disc is entered first on the way (the producer measures
 * that; L78's (6,5) yields (8,4) → (8,5) to (9,6), `probe-seedling-l78-pull-order.mjs`). Each is one move, `from`
 * outside the disc and `to` inside it; a step every trap it enters yields is refused.
 * Returns `[{x, y, gate, disc: Set<posKey>, yields: Set<"from>to">}]` (the disc INCLUDES the trap's cell).
 */
export function checkPulls(pulls, world, who) {
    const bad = (why) => new Error(`${who}: "pulls" ${why}`);
    if (!Array.isArray(pulls)) throw bad('must be a list');
    const { width, height } = world;
    const inGrid = (c) => Number.isInteger(c?.x) && Number.isInteger(c?.y) && c.x >= 0 && c.y >= 0 && c.x < width && c.y < height;
    if (pulls.length > 0 && world.traps?.length) throw bad('and arrow traps in one world are not modelled');
    const exitCells = new Set([...(world.exits?.values() ?? [])].map((e) => posKey(e.x, e.y)));
    const out = pulls.map((p) => {
        if (!inGrid(p)) throw bad(`entry ${JSON.stringify(p)} is not a cell of the ${width}x${height} grid`);
        const at = posKey(p.x, p.y);
        if (!isFloor(world, p.x, p.y)) throw bad(`trap at (${p.x},${p.y}) is not on floor`);
        if (!world.obstacleLib?.[p.gate]) throw bad(`trap at (${p.x},${p.y}) names gate "${p.gate}", which the obstacleLib does not hold`);
        if (!Array.isArray(p.from) || p.from.length === 0) throw bad(`trap at (${p.x},${p.y}) grabs from no cell`);
        const disc = new Set([at]);
        for (const c of p.from) {
            if (!inGrid(c)) throw bad(`trap at (${p.x},${p.y}) grabs from ${JSON.stringify(c)}, not a cell of the grid`);
            const key = posKey(c.x, c.y);
            if (disc.has(key)) throw bad(`trap at (${p.x},${p.y}) lists (${c.x},${c.y}) twice (or its own cell)`);
            if (exitCells.has(key)) throw bad(`trap at (${p.x},${p.y}) grabs from the exit tile (${c.x},${c.y}) — which comes first is not settled`);
            disc.add(key);
        }
        if (p.yields !== undefined && !Array.isArray(p.yields)) throw bad(`trap at (${p.x},${p.y}) "yields" must be a list`);
        const yields = new Set();
        for (const { from, to } of p.yields ?? []) {
            if (!inGrid(from) || !inGrid(to)) throw bad(`trap at (${p.x},${p.y}) yields ${JSON.stringify({ from, to })}, not cells of the grid`);
            if (!disc.has(posKey(to.x, to.y))) throw bad(`trap at (${p.x},${p.y}) yields a step into (${to.x},${to.y}), which is not in its disc`);
            if (disc.has(posKey(from.x, from.y))) throw bad(`trap at (${p.x},${p.y}) yields a step from (${from.x},${from.y}), which is in its disc`);
            if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1) {
                throw bad(`trap at (${p.x},${p.y}) yields a step from (${from.x},${from.y}) into (${to.x},${to.y}), which is not one move`);
            }
            yields.add(stepKey(from, to));
        }
        // ⛓ PULL PASSES: `passes` [{from, to}] — the steps into a PARTIAL cell of the disc across an edge with an unpulled
        // crossing (the producer derives them per edge, `pullCrossing`); `to` in the disc, one move.
        if (p.passes !== undefined && !Array.isArray(p.passes)) throw bad(`trap at (${p.x},${p.y}) "passes" must be a list`);
        const passes = new Set();
        for (const { from, to } of p.passes ?? []) {
            if (!inGrid(from) || !inGrid(to)) throw bad(`trap at (${p.x},${p.y}) passes ${JSON.stringify({ from, to })}, not cells of the grid`);
            if (!disc.has(posKey(to.x, to.y)) || (to.x === p.x && to.y === p.y)) throw bad(`trap at (${p.x},${p.y}) passes a step into (${to.x},${to.y}), which is not a cell of its disc`);
            if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 1) {
                throw bad(`trap at (${p.x},${p.y}) passes a step from (${from.x},${from.y}) into (${to.x},${to.y}), which is not one move`);
            }
            passes.add(stepKey(from, to));
        }
        // ⛓ PULL PASSES: `range` [{x, y}] — the cells with SOME standable origin within the trap's range, line or no line
        // (a superset of the disc). An ARMED trap stays armed on every one of them: the game clears `wait` only past the
        // range (`LavaTrap.as:99-102`), and a cell's part can be out of it while the rest is in, which a cell walk cannot
        // see, so the walk disarms only where no origin is in range at all (the conservative reading). Absent = the disc.
        if (p.range !== undefined && !Array.isArray(p.range)) throw bad(`trap at (${p.x},${p.y}) "range" must be a list`);
        let range = null;
        if (p.range !== undefined) {
            range = new Set([at]);
            for (const c of p.range) {
                if (!inGrid(c)) throw bad(`trap at (${p.x},${p.y}) ranges over ${JSON.stringify(c)}, not a cell of the grid`);
                range.add(posKey(c.x, c.y));
            }
            for (const key of disc) if (!range.has(key)) throw bad(`trap at (${p.x},${p.y}) grabs from ${key}, which its range does not hold`);
        }
        return { x: p.x, y: p.y, gate: p.gate, disc, yields, passes, range };
    });
    for (const a of out) {
        for (const b of out) {
            if (a !== b && b.disc.has(posKey(a.x, a.y))) {
                throw bad(`trap at (${a.x},${a.y}) lies in the disc of trap at (${b.x},${b.y}): chained pulls are not modelled`);
            }
        }
    }
    for (const [i, a] of out.entries()) {
        for (const b of out.slice(i + 1)) {
            for (const key of a.disc) {
                if (!b.disc.has(key)) continue;
                const to = unposKey(key);
                for (const { dx, dy } of Object.values(DELTAS)) {
                    const from = { x: to.x - dx, y: to.y - dy };
                    const k = posKey(from.x, from.y);
                    if (!isFloor(world, from.x, from.y) || a.disc.has(k) || b.disc.has(k)) continue;
                    const takers = pullsTaking(out, from, to);
                    if (takers.length > 1) {
                        throw bad(`traps at (${takers[0].x},${takers[0].y}) and (${takers[1].x},${takers[1].y}) both grab a step from ${k} into ${key} — which wins is not settled`);
                    }
                    if (takers.length === 0) throw bad(`the step from ${k} into ${key} is yielded by every trap it enters`);
                }
            }
        }
    }
    return out;
}

/**
 * The GEOMETRY of a pull, shared by both steps: the trap whose disc a move from `from` to `to` enters from outside it
 * (`{x, y, gate}`), or null (see `checkPulls`; at most one, as the load refuses an ambiguous step).
 */
export function pullCatching(world, from, to, armed = null) {
    if (!world.pulls) return null;
    return pullsTaking(world.pulls, from, to, armed)[0] ?? null;
}

/**
 * PULL PASSES: true iff ARMED, the move from `from` to `to` is taken by two or more traps (an armed trap takes any step
 * into its disc; the `yields` race settles only steps from outside every disc, `lavaTrapStepYields`). Which tongue lands
 * first is not settled (a witness item), so both steps refuse the move by name rather than pick one by list order.
 */
export function pullMoveContested(world, from, to, armed) {
    return !!world.pulls && !!armed?.length && pullsTaking(world.pulls, from, to, armed).length > 1;
}

/** A step's key in a pull's `yields`. */
const stepKey = (from, to) => `${posKey(from.x, from.y)}>${posKey(to.x, to.y)}`;

/** The traps whose disc a move from `from` to `to` enters from outside it, less those that yield the step. */
function pullsTaking(pulls, from, to, armed = null) {
    const t = posKey(to.x, to.y);
    const f = posKey(from.x, from.y);
    const step = stepKey(from, to);
    // ⛓ PULL PASSES: a trap that is ARMED (passed, never reeled since) takes a step into its disc as if from outside: the
    // game re-tests every frame (`LavaTrap.as:81-97`) and only a reel sets `wait` again.
    return pulls.filter((p) => p.disc.has(t) && (!p.disc.has(f) || !!armed?.includes(posKey(p.x, p.y))) && !p.yields?.has(step));
}

/** May the step `from` → `to` cross into the catching trap `p`'s disc unpulled (a pass, `passes`)? */
export function pullPasses(p, from, to) {
    return !!p?.passes?.has(stepKey(from, to));
}

/**
 * The armed set after the player lands on `to`: a trap stays armed while `to` lies in its `range` (else its disc), it
 * leaves on `drop` (its reel: `LavaTrap.as:68` sets `wait`), and `add` joins it (a pass). SORTED posKeys.
 */
export function armedAfter(world, armed, to, add = null, drop = null) {
    const k = posKey(to.x, to.y);
    const keep = new Set(armed.filter((t) => {
        if (t === drop) return false;
        const p = world.pulls.find((q) => posKey(q.x, q.y) === t);
        return !!p && (p.range ?? p.disc).has(k);
    }));
    if (add !== null) keep.add(add);
    return [...keep].sort();
}

/**
 * The trap cell a move from `from` to `to` is pulled onto, holding `inv` — or null: the trap `pullCatching` names, its
 * gate cleared NATIVELY. The scripted step asks the same question of the `pulled` helper (`tileStep.js`).
 */
export function pullAfterMove(world, from, to, inv, clearanceOpts, armed = null) {
    const p = pullCatching(world, from, to, armed);
    if (p === null) return null;
    return isObstacleCleared(p.gate, inv, world.obstacleLib, clearanceOpts) ? { x: p.x, y: p.y } : null;
}

/** True iff a block pushed onto (x, y) sinks there (see `checkBlockSinks`). */
export function sinksBlock(world, x, y) {
    return world.blockSinks?.has(posKey(x, y)) ?? false;
}

/** May a block stand on, or sink into, (x, y) at all: floor, or a sink cell (see `checkBlockSinks`, PIT SINKS). */
function blockGround(world, x, y) {
    return isFloor(world, x, y) || sinksBlock(world, x, y);
}

/** The blocks after the one at `from` is pushed to `to`: moved, or GONE when `to` sinks it. Sorted. */
export function blocksAfterPush(world, blocks, from, to) {
    const { x, y } = unposKey(to);
    const out = sinksBlock(world, x, y) ? blocks.filter((k) => k !== from) : blocks.map((k) => (k === from ? to : k));
    return out.sort();
}

/**
 * ⛓⛓ BLOCK KINDS (session tile-mechanisms-m1, ⚖ 2026-10-30 "Four primitives, 2 slices"). `block_lib: {<kind>: {walk,
 * struck_by?, pulsed?, wake?}}` says how each KIND of block moves, and every block of the world names its kind
 * (`blocks: [{x, y, kind}]`), so one level may hold Seedling's three movers side by side (L40: a PushableBlock, two
 * PushableBlockFires and an IceTurret):
 *   walk       true: walking into it pushes it one cell (`PushableBlock`); false: walking into it is refused
 *   struck_by  the actions whose use moves it when a cell of the use's footprint (`footprintCells`) holds it, one cell
 *              the way the action's `push` says (`PUSH_MODES`): the spear's `'facing'` (`PushableBlockSpear`, game-measured
 *              by the seedling-fidelity spear legs, L63 L65 L67) or Fire's `'away'` (`PushableBlockFire.hit`, `awayDelta`)
 *   pulsed     a live pulser whose reach holds it pushes it away (`checkPulsers`; `moveTypes = ["Fire","Pulse"]`)
 *   wake       `{struck_by, becomes}`: a use of a listed action on it turns it into kind `becomes`, PER VISIT like its
 *              position (Seedling's IceTurret: a weapon kills it into its corpse, `IceTurret.as:136-148`, which only Fire
 *              and pulses move, `:172-200`; the turret has no tag, so the game re-arms it on every visit). The killing
 *              hit does not move it — `IceTurret.knockback` is empty (`:114-117`) — so a woken block is not moved by the
 *              same use, and an action that both moves and wakes one kind is refused.
 * Pushed blocks go farthest first, each applied before the next is asked; a block whose next cell is off the grid, a
 * wall, a block, the player, a shut obstacle (unless it sinks there) or an entry gate stays put (`PushableBlockFire.update`:
 * a collided move resets its target). It retired sphere-order-2's world-level `block_strike` (one kind for every block),
 * which is kind `spear` here, and that slice's `reach` (the cells straight ahead, for an action without a footprint):
 * every struck action now hits its own footprint, the faced cell when it names none.
 * Without a `block_lib` every block is walk-pushed, as before. ⛔ Refused BY NAME: an unknown key, a kind both walked and
 * struck (the game has none), an action the `action_lib` lacks, an action that both moves and wakes one kind, a
 * `becomes` the lib does not hold (or the kind itself). Returns `{<kind>: {walk, struckBy, pulsed, wake}}`.
 */
export function checkBlockLib(lib, actionLib, who) {
    const bad = (why) => new Error(`${who}: "block_lib" ${why}`);
    if (!lib || typeof lib !== 'object' || Array.isArray(lib) || Object.keys(lib).length === 0) {
        throw bad(`must be a non-empty object of kinds, got ${JSON.stringify(lib)}`);
    }
    const actions = (ids, at) => {
        if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== 'string')) {
            throw bad(`${at} must be a non-empty list of action ids, got ${JSON.stringify(ids)}`);
        }
        const missing = ids.filter((id) => !actionLib?.[id]);
        if (missing.length > 0) throw bad(`${at} names ${missing.join(', ')}, which the action_lib does not hold`);
        return [...ids];
    };
    const out = {};
    for (const [kind, e] of Object.entries(lib)) {
        if (!e || typeof e !== 'object' || Array.isArray(e)) throw bad(`.${kind} must be an object`);
        const unknown = Object.keys(e).filter((k) => !BLOCK_KIND_KEYS.includes(k));
        if (unknown.length > 0) throw bad(`.${kind} names ${unknown.join(', ')}; a kind holds only ${BLOCK_KIND_KEYS.join(', ')}`);
        if (typeof e.walk !== 'boolean') throw bad(`.${kind}.walk must be true or false, got ${JSON.stringify(e.walk)}`);
        if (e.pulsed !== undefined && typeof e.pulsed !== 'boolean') throw bad(`.${kind}.pulsed must be true or false`);
        const struckBy = e.struck_by === undefined ? [] : actions(e.struck_by, `.${kind}.struck_by`);
        if (e.walk && struckBy.length > 0) throw bad(`.${kind} is both walked and struck — the game has no such block`);
        let wake = null;
        if (e.wake !== undefined) {
            if (!e.wake || typeof e.wake !== 'object' || Array.isArray(e.wake)) throw bad(`.${kind}.wake must be {struck_by, becomes}`);
            const by = actions(e.wake.struck_by, `.${kind}.wake.struck_by`);
            if (e.wake.becomes === kind || !Object.hasOwn(lib, e.wake.becomes)) {
                throw bad(`.${kind}.wake.becomes names ${JSON.stringify(e.wake.becomes)}, not another kind of the block_lib`);
            }
            const both = by.filter((id) => struckBy.includes(id));
            if (both.length > 0) throw bad(`.${kind}: ${both.join(', ')} both moves and wakes it — which comes first is not settled`);
            wake = { struckBy: by, becomes: e.wake.becomes };
        }
        out[kind] = { walk: e.walk, struckBy, pulsed: e.pulsed === true, wake };
    }
    return out;
}

/** The keys a `block_lib` kind may hold. */
const BLOCK_KIND_KEYS = Object.freeze(['walk', 'struck_by', 'pulsed', 'wake']);

/** A block's entry on a world without a `block_lib`: walk-pushed, nothing else. */
const WALK_BLOCK = Object.freeze({ walk: true, struckBy: Object.freeze([]), pulsed: false, wake: null });

/** A sidecar block row's kind, CHECKED against the world's `block_lib` (`true` without one). ⛔ A missing, unknown or stray kind is refused by name. */
function checkBlockKind(world, b, who) {
    if (!world.blockLib) {
        if (b.kind !== undefined) throw new Error(`${who}: block at (${b.x},${b.y}) names kind ${JSON.stringify(b.kind)}, but the world has no block_lib`);
        return true;
    }
    if (typeof b.kind !== 'string' || !world.blockLib[b.kind]) {
        throw new Error(`${who}: block at (${b.x},${b.y}) names kind ${JSON.stringify(b.kind)}, which the block_lib does not hold`);
    }
    return b.kind;
}

/** The kind entry of the block at posKey `key` of `state` (see `checkBlockLib`) — `WALK_BLOCK` on a world without a `block_lib`, null for no such kind. */
export function blockEntryAt(world, state, key) {
    if (!world.blockLib) return WALK_BLOCK;
    return world.blockLib[state.blockKinds?.[key]] ?? null;
}

/** The kind of the block at posKey `key` of `state`, or null (no `block_lib`, or no block there). */
export function blockKindAt(world, state, key) {
    return world.blockLib ? state.blockKinds?.[key] ?? null : null;
}

/** The action ids that move or wake any kind of the world's blocks (sorted; `[]` without a `block_lib`). */
export function blockActionIds(world) {
    const out = new Set();
    for (const e of Object.values(world.blockLib ?? {})) for (const id of [...e.struckBy, ...(e.wake?.struckBy ?? [])]) out.add(id);
    return [...out].sort();
}

/**
 * Move the block at `from` to `to` in a FRESH state (it is mutated): `blocksAfterPush` (moved, or gone into a sink) and
 * its kind with it. Every push — walk, strike, pulse; native and scripted — goes through here.
 */
export function moveBlockIn(world, state, from, to) {
    state.blocks = blocksAfterPush(world, state.blocks, from, to);
    if (state.blockKinds === undefined) return;
    const kinds = { ...state.blockKinds };
    const kind = kinds[from];
    delete kinds[from];
    if (state.blocks.includes(to)) kinds[to] = kind;
    state.blockKinds = kinds;
}

const BOTH_RANGE = 0.1;

/**
 * The one-cell move a HIT from cell `from` gives the body on cell `at` — away from the hitter along the axis between
 * them — or null when the game would move it on BOTH axes (a diagonal: the orthogonal maze has no such move, so it is
 * NOT MOVED — the stricter side, named) or the two are one cell. The AS3 rule, on cell centres
 * (`PushableBlockFire.hit`, `IceTurret.bump`): `a = atan2(p.y - b.y, p.x - b.x)`; x moves when `|sin a| - 0.1 < |cos a|`,
 * y when `|sin a| > |cos a| - 0.1`.
 */
export function awayDelta(from, at) {
    const vx = from.x - at.x;
    const vy = from.y - at.y;
    if (vx === 0 && vy === 0) return null;
    const a = Math.atan2(vy, vx);
    const s = Math.abs(Math.sin(a));
    const c = Math.abs(Math.cos(a));
    const moveX = s - BOTH_RANGE < c;
    const moveY = s > c - BOTH_RANGE;
    if (moveX && moveY) return null;
    return moveX ? { dx: Math.cos(a) > 0 ? -1 : 1, dy: 0 } : { dx: 0, dy: Math.sin(a) > 0 ? -1 : 1 };
}

/** The input (N/E/S/W) of a one-cell delta. */
function dirOfDelta(d) {
    return Object.keys(DELTAS).find((k) => DELTAS[k].dx === d.dx && DELTAS[k].dy === d.dy);
}

/**
 * The cells a `USE:<actionId>` hits a block on, FARTHEST first (the order the pushes are made in): the action's
 * footprint, by distance along the facing (`'facing'`) or from the player (`'away'`). `[]` on a world without a
 * `block_lib` or a state without a facing.
 */
export function blockStrikeCells(world, state, actionId) {
    const d = DELTAS[state.facing];
    const entry = world.actionLib?.[actionId];
    if (!world.blockLib || !d || !entry) return [];
    const { x, y } = state.player_pos;
    const far = entry.push === 'away' ? (c) => (c.x - x) ** 2 + (c.y - y) ** 2 : (c) => (c.x - x) * d.dx + (c.y - y) * d.dy;
    return footprintCells(world, state, actionId).sort((p, q) => far(q) - far(p) || p.y - q.y || p.x - q.x);
}

/** The one-cell move a `USE:<actionId>` gives a block it moves on `cell`: the facing, or `awayDelta` (null: not moved). */
export function strikeDelta(world, state, actionId, cell) {
    return world.actionLib?.[actionId]?.push === 'away' ? awayDelta(state.player_pos, cell) : DELTAS[state.facing] ?? null;
}

/** May a block move onto (x, y) going `dir`, with `blocks` where they are now? (A strike-push's and a pulse's test.) */
function blockMayEnter(world, state, blocks, x, y, dir, inv, clearanceOpts) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height || !blockGround(world, x, y)) return false;
    if (blocks.includes(posKey(x, y))) return false;
    if (state.player_pos.x === x && state.player_pos.y === y) return false;
    if (!sinksBlock(world, x, y) && shutObstacleAt(world, state, x, y, inv, clearanceOpts) !== null) return false;
    return !hasEntryGate(world, x, y, dir);
}

/**
 * The pushes a `USE:<actionId>` makes from `state` (see `checkBlockLib`): `[{from, to}]`, farthest block first, each
 * applied before the next is asked; `[]` when the action moves no block. `inv` = the effective inventory the use is
 * asked with.
 */
export function strikePushes(world, state, actionId, inv, clearanceOpts) {
    if (!state.blocks?.length) return [];
    let blocks = state.blocks;
    const out = [];
    for (const cell of blockStrikeCells(world, state, actionId)) {
        const from = posKey(cell.x, cell.y);
        if (!blocks.includes(from) || !blockEntryAt(world, state, from)?.struckBy.includes(actionId)) continue;
        const d = strikeDelta(world, state, actionId, cell);
        if (d === null) continue;
        if (!blockMayEnter(world, state, blocks, cell.x + d.dx, cell.y + d.dy, dirOfDelta(d), inv, clearanceOpts)) continue;
        const to = posKey(cell.x + d.dx, cell.y + d.dy);
        out.push({ from, to });
        blocks = blocksAfterPush(world, blocks, from, to);
    }
    return out;
}

/** The blocks a `USE:<actionId>` WAKES from `state`: `[{at, becomes}]` (posKey, the kind it turns into), sorted. */
export function strikeWakes(world, state, actionId) {
    if (!world.blockLib || !state.blocks?.length) return [];
    const out = [];
    for (const { x, y } of footprintCells(world, state, actionId)) {
        const at = posKey(x, y);
        const wake = state.blocks.includes(at) ? blockEntryAt(world, state, at)?.wake : null;
        if (wake?.struckBy.includes(actionId)) out.push({ at, becomes: wake.becomes });
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : 1));
}

/** Might `USE:<actionId>` move or wake a block from `state` — does one it moves or wakes stand in its footprint? (Position only.) */
export function blockWithinReach(world, state, actionId) {
    if (!state.blocks?.length || !world.blockLib) return false;
    return footprintCells(world, state, actionId).some((c) => {
        const key = posKey(c.x, c.y);
        if (!state.blocks.includes(key)) return false;
        const e = blockEntryAt(world, state, key);
        return !!e && (e.struckBy.includes(actionId) || !!e.wake?.struckBy.includes(actionId));
    });
}

/**
 * ⛓⛓ PULSERS (session tile-mechanisms-m1, ⚖ 2026-10-30 "Four primitives, 2 slices"). `pulsers: [{x, y, token,
 * reach: [{x, y}]}]` — Seedling's Pulser (`Puzzlements/Pulser.as`): while its group is active (`token` in the
 * effective inventory: a held button derives it, `:51-85`) it pulses, hitting everything within `radiusHit` 22 px
 * (`:87-114`). A `pulsed` block on a `reach` cell is pushed one cell AWAY from the pulser (`awayDelta`: a diagonal one is
 * not moved); the PLAYER is hit too and takes damage, so a live reach is an ARMED LANE (⚖ "an armed lane refuses
 * outright", the arrow traps' rule): no step may END with the player on a reach cell of a live pulser.
 * The pulse runs at the end of every step (wait, turn and use included — `settlePulses`), after the move, its pickup and
 * its pull, and the world SETTLES: rounds of pulses until none moves a block (a block parked on a button by one round can
 * light another pulser for the next). Each round's pushes are SIMULTANEOUS (each asked against the blocks before it, so
 * the order of the pulsers does not matter). A block moves at most once per settle — no pushed block lands on a reach
 * cell (refused below) — so it ends, and a WAIT after any step is a self-loop again (the searches never branch on one).
 * Then the lane is asked of the settled stance. The pulser is a SOLID body (`type = "Solid"`): its cell must not be floor.
 * (`Pulser.as:48`: `type = "Solid"`; the projection lays its cell as a wall.)
 * `reach` is the producer's (its cells from the game's hit radius); the engine reads cells. A START state is settled
 * too (`createState`).
 * ⛔ Refused BY NAME: a pulser cell that is floor or off the grid, an empty token, an empty reach, a reach cell off the
 * grid, repeated or the pulser's own, a cell in two pulsers' reach (which pushes first is not settled), two reach cells
 * pushed onto one cell, a reach cell pushed onto a reach cell (chained pulses are not modelled — the pulls'
 * precedent), and a token a rope `activates` (a cut carried as an event lights it, and the searches set the carried
 * inventory AFTER `createState` settles the start on held tokens). Returns `[{x, y, token, reach: [posKey…]}]`; sets nothing else.
 */
export function checkPulsers(pulsers, world, who) {
    const bad = (why) => new Error(`${who}: "pulsers" ${why}`);
    if (!Array.isArray(pulsers)) throw bad('must be a list');
    const { width, height } = world;
    const inGrid = (c) => Number.isInteger(c?.x) && Number.isInteger(c?.y) && c.x >= 0 && c.y >= 0 && c.x < width && c.y < height;
    const owner = new Map();
    const targets = new Map();
    const out = pulsers.map((p, i) => {
        if (!inGrid(p)) throw bad(`entry ${JSON.stringify(p)} is not a cell of the ${width}x${height} grid`);
        if (isFloor(world, p.x, p.y)) throw bad(`pulser at (${p.x},${p.y}) stands on floor — a pulser is a solid body`);
        if (typeof p.token !== 'string' || p.token === '') throw bad(`pulser at (${p.x},${p.y}) names no group token`);
        const rope = Object.entries(world.obstacleLib ?? {}).find(([, e]) => e?.activates === p.token);
        if (rope) throw bad(`pulser at (${p.x},${p.y}) is lit by ${rope[0]}'s cut — a CARRIED token, which a start is not settled on (not modelled)`);
        if (!Array.isArray(p.reach) || p.reach.length === 0) throw bad(`pulser at (${p.x},${p.y}) reaches no cell`);
        const reach = p.reach.map((c) => {
            if (!inGrid(c)) throw bad(`pulser at (${p.x},${p.y}) reaches ${JSON.stringify(c)}, not a cell of the grid`);
            const key = posKey(c.x, c.y);
            if (c.x === p.x && c.y === p.y) throw bad(`pulser at (${p.x},${p.y}) lists its own cell`);
            if (owner.get(key) === i) throw bad(`pulser at (${p.x},${p.y}) lists (${c.x},${c.y}) twice`);
            if (owner.has(key)) {
                const o = pulsers[owner.get(key)];
                throw bad(`(${c.x},${c.y}) is in the reach of the pulsers at (${o.x},${o.y}) and (${p.x},${p.y}) — which pushes first is not settled`);
            }
            owner.set(key, i);
            const d = awayDelta(p, c);
            if (d !== null) {
                const to = posKey(c.x + d.dx, c.y + d.dy);
                if (targets.has(to)) throw bad(`pulses push (${targets.get(to)}) and (${key}) both onto (${to})`);
                targets.set(to, key);
            }
            return key;
        });
        return { x: p.x, y: p.y, token: p.token, reach };
    });
    for (const [to, from] of targets) {
        if (owner.has(to)) throw bad(`a pulse pushes (${from}) onto (${to}), another reach cell — chained pulses are not modelled`);
    }
    return out;
}

/** The live pulser (`{x, y, token, reach}`) whose reach holds (x, y) for the effective inventory `inv`, or null. */
export function pulsingAt(world, inv, x, y) {
    if (!world.pulsers) return null;
    const key = posKey(x, y);
    return world.pulsers.find((p) => inv.has(p.token) && p.reach.includes(key)) ?? null;
}

/** The pushes the live pulsers make on `state` for `inv`: `[{from, to}]`, every one asked against the blocks before the pulse. */
export function pulseShoves(world, state, inv, clearanceOpts) {
    if (!world.pulsers || !state.blocks?.length) return [];
    const out = [];
    for (const p of world.pulsers) {
        if (!inv.has(p.token)) continue;
        for (const from of p.reach) {
            if (!state.blocks.includes(from) || !blockEntryAt(world, state, from)?.pulsed) continue;
            const c = unposKey(from);
            const d = awayDelta(p, c);
            if (d === null) continue;
            if (!blockMayEnter(world, state, state.blocks, c.x + d.dx, c.y + d.dy, dirOfDelta(d), inv, clearanceOpts)) continue;
            out.push({ from, to: posKey(c.x + d.dx, c.y + d.dy) });
        }
    }
    return out;
}

/**
 * The PULSE that ends every step on a pulser world: rounds of the live pulsers' pushes (`pulseShoves`) on `next` — a FRESH
 * state, mutated — until one moves nothing, with `carried` the step's carried inventory after it; returns the live pulser
 * the player then stands in reach of (the step is refused), or null. (It ends: see `checkPulsers`.)
 */
function settlePulses(world, next, carried, clearanceOpts) {
    for (;;) {
        const inv = effectiveInventory(world, carried, next.player_pos, next.blocks, next.broken, next.latched);
        const pushes = pulseShoves(world, next, inv, clearanceOpts);
        if (pushes.length === 0) return pulsingAt(world, inv, next.player_pos.x, next.player_pos.y);
        noteLatches(world, next, carried);
        for (const p of pushes) moveBlockIn(world, next, p.from, p.to);
    }
}

/** Does any entry gate stand on entering (x, y) moving `dir`? A pushed block never crosses one (it carries nothing). */
function hasEntryGate(world, x, y, dir) {
    return world.entryGates?.has(`${x},${y},${dir}`) ?? false;
}

/** The AP region owning cell (x, y) of a shared level world, or `null` ("no news" / not shared). */
export function sharedWorldOwnerAt(world, x, y) {
    const sw = world?.sharedWorld;
    if (!sw) return null;
    const ch = sw.rows[y]?.[x];
    if (!ch || ch === '.') return null;
    return sw.regions[SHARED_WORLD_ALPHABET.indexOf(ch)] ?? null;
}

/**
 * ⛓ THE IN-WORLD CROSSING: standing in `currentRegion` and arriving on (x, y),
 * does the player cross into another AP region of this shared world? Returns
 * `{boundary: "x,y", sourceRegion, targetRegion, exitName}` or `null`.
 * `exitName` is the AP exit the atlas declares for that direction, or `null`
 * when it declares none (the walk is still the engine's to allow).
 */
export function sharedWorldCrossing(world, currentRegion, x, y) {
    const owner = sharedWorldOwnerAt(world, x, y);
    if (owner === null || owner === currentRegion) return null;
    if (!world.sharedWorld.regions.includes(currentRegion)) return null;
    return {
        boundary: posKey(x, y),
        sourceRegion: currentRegion,
        targetRegion: owner,
        exitName: world.sharedWorld.links[`${currentRegion}>${owner}`] ?? null,
    };
}

/**
 * The sidecar fields for blocks / buttons / the button library — the WRITE
 * side of what deserializeMazeWorld reads back.
 *
 * ⛔ EVERY FIELD IS OMITTED WHEN EMPTY. A `"blocks": []` written
 * unconditionally would move every maze payload in the project for a fact no
 * level currently has; the same rule `serializeMazeLevel` already applies to
 * its per-instance `obstacleLib` / `itemLib` (arc 1 slice 2). A world with no
 * blocks and no buttons therefore serializes to `{}` and spreads into a
 * sidecar without changing a byte.
 *
 * Rows are sorted row-major so the emission is a function of the SET, not of
 * Map insertion order.
 *
 * Nothing calls this yet: serializeMazeWorld (`mazeSerializer.js`, moved here
 * from procgenPipeline by slice H3b) and procgenMaze's
 * serializeMazeLevel are both outside this slice's file scope. It exists so
 * the shape is FIXED here — the round-trip through deserializeMazeWorld is
 * proved against this emitter rather than against a hand-built literal that
 * a later slice would be free to contradict.
 */
export function serializeMazeEntities(world) {
    const out = {};
    const rowMajor = (a, b) => (a.y - b.y) || (a.x - b.x);
    if (world.blocks?.size) {
        out.blocks = [...world.blocks]
            .map(([key, kind]) => (typeof kind === 'string' ? { ...unposKey(key), kind } : unposKey(key)))
            .sort(rowMajor);
    }
    if (world.blockLib) {
        out.block_lib = Object.fromEntries(Object.entries(world.blockLib).map(([kind, e]) => [kind, {
            walk: e.walk,
            ...(e.struckBy.length > 0 ? { struck_by: [...e.struckBy] } : {}),
            ...(e.pulsed ? { pulsed: true } : {}),
            ...(e.wake ? { wake: { struck_by: [...e.wake.struckBy], becomes: e.wake.becomes } } : {}),
        }]));
    }
    if (world.buttons?.size) {
        out.buttons = [...world.buttons.entries()]
            .map(([key, id]) => {
                const { x, y } = unposKey(key);
                return { x, y, id };
            })
            .sort(rowMajor);
    }
    if (Object.keys(world.buttonLib ?? {}).length) {
        out.buttonLib = { ...world.buttonLib };
    }
    if (hasItemActions(world)) {
        out.action_lib = { ...world.actionLib };
    }
    if (world.traps?.length) {
        out.traps = world.traps.map((t) => ({
            x: t.x, y: t.y, id: t.id, label: t.label, lane: t.lane.map(unposKey),
        }));
        out.trapLib = { ...world.trapLib };
    }
    if (world.entryGates?.size) {
        out.entry_gates = [...world.entryGates].map(([key, gate]) => {
            const [x, y, dir] = key.split(',');
            return { x: Number(x), y: Number(y), dir, gate };
        });
    }
    if (world.blockSinks?.size) {
        out.block_sinks = [...world.blockSinks].map(unposKey).sort(rowMajor);
    }
    if (world.pulls?.length) {
        out.pulls = world.pulls.map((p) => ({
            x: p.x, y: p.y, from: [...p.disc].filter((k) => k !== posKey(p.x, p.y)).map(unposKey).sort(rowMajor), gate: p.gate,
            ...(p.yields.size > 0 ? {
                yields: [...p.yields].map((k) => k.split('>').map(unposKey)).map(([from, to]) => ({ from, to }))
                    .sort((a, b) => rowMajor(a.to, b.to) || rowMajor(a.from, b.from)),
            } : {}),
            ...(p.passes?.size > 0 ? {
                passes: [...p.passes].map((k) => k.split('>').map(unposKey)).map(([from, to]) => ({ from, to }))
                    .sort((a, b) => rowMajor(a.to, b.to) || rowMajor(a.from, b.from)),
            } : {}),
            ...(p.range ? { range: [...p.range].filter((k) => k !== posKey(p.x, p.y)).map(unposKey).sort(rowMajor) } : {}),
        }));
    }
    if (world.pulsers?.length) {
        out.pulsers = world.pulsers.map((p) => ({ x: p.x, y: p.y, token: p.token, reach: p.reach.map(unposKey) }));
    }
    return out;
}

// --- Consumable tiles (X1) ---
//
// Accessors mirror the item overlay. `world.consumableTiles` /
// `world.manaTiles` are optional on worlds built before X1 (and on
// hand-authored / library-instantiated worlds), so every getter
// tolerates their absence rather than assuming createWorld ran.

export function getConsumableTile(world, x, y) {
    return world.consumableTiles?.get(posKey(x, y));
}

export function setConsumableTile(world, x, y, grant) {
    if (!world.consumableTiles) world.consumableTiles = new Map();
    world.consumableTiles.set(posKey(x, y), grant);
}

export function clearConsumableTile(world, x, y) {
    world.consumableTiles?.delete(posKey(x, y));
}

export function getManaTile(world, x, y) {
    return world.manaTiles?.get(posKey(x, y));
}

export function setManaTile(world, x, y, amount) {
    if (!world.manaTiles) world.manaTiles = new Map();
    world.manaTiles.set(posKey(x, y), amount);
}

export function clearManaTile(world, x, y) {
    world.manaTiles?.delete(posKey(x, y));
}

/** An `{x, y}` of integers (an exit's `arrivalTile`); anything else is absent. */
function validTile(t) {
    return !!t && Number.isInteger(t.x) && Number.isInteger(t.y);
}

function assertInBounds(width, height, pt, label) {
    if (!Number.isInteger(pt.x) || !Number.isInteger(pt.y) || pt.x < 0 || pt.x >= width || pt.y < 0 || pt.y >= height) {
        throw new Error(`${label} (${pt.x},${pt.y}) out of bounds for ${width}x${height}`);
    }
}

// tileIndex / getTile / setTile live in
// shared/procgen/mazeAlgorithms/gridTiles.js and are re-exported at the top
// of this file.

export function isFloor(world, x, y) {
    if (x < 0 || x >= world.width || y < 0 || y >= world.height) return false;
    return world.tiles[tileIndex(world, x, y)] === TILE_FLOOR;
}

export function isEntrance(world, x, y) {
    return world.entrance.x === x && world.entrance.y === y;
}

export function setEntrance(world, x, y) {
    world.entrance = { x, y };
}

export function isExit(world, x, y) {
    return getExitAt(world, x, y) !== null;
}

/**
 * ⛓⛓ AN EXIT TILE IS A DEAD END FOR THE GENERATOR (tutorial-bugs, 2026-10-10).
 * In play, arriving on an exit tile IS the crossing (`detectStepEvents` →
 * `exit_cross` → `user:regionMove`), so no walk can pass OVER another exit on
 * its way somewhere. The generator's floods used to: a room could be carved
 * whose only corridor to one exit ran across another exit's tile — the Maze
 * demo preset's region_3_2, where that tile was also key_blue's gate and
 * key_blue lay beyond the first exit, so the world deadlocked (4 of 45 maze
 * rooms over the shipped presets at seed 1). Every flood that decides what the
 * generator may build — wall feasibility (`floorReachableSet`), the placer's
 * reachable set (`reachableTileFixpoint` / `reachableTilesByKey`) and the rule
 * extraction (`ghostPlansFromEntrance`) — reaches an exit tile but does not
 * continue from it. The flood's own start (the entrance, which a back-exit may
 * share) is exempt: the player stands there already.
 */
function isDeadEndExit(world, x, y, start) {
    return !(x === start.x && y === start.y) && getExitAt(world, x, y) !== null;
}

// --- State ---

/**
 * ⛓⛓ `state.blocks` IS PRESENT ONLY WHEN THE WORLD HAS BLOCKS (⚖ arc 2 ruling
 * 5). It is a SORTED array of posKeys — sorted so that two states holding the
 * same block SET produce the same visited key regardless of the order the
 * pushes happened in, and an array (rather than a Set) so cloning is a slice
 * and the key is a join.
 *
 * Absence, not emptiness, is the switch: `mazeVisitedKey` appends nothing when
 * the field is undefined, which is what keeps every existing key string
 * byte-identical. A world with blocks whose state was hand-built without the
 * field walks THROUGH its blocks — createState is the one constructor and
 * every internal caller uses it.
 */
export function createState(world) {
    const state = {
        player_pos: { x: world.entrance.x, y: world.entrance.y },
        turn: 0,
        inventory: new Set(),
    };
    if (world.blocks?.size) {
        state.blocks = [...world.blocks.keys()].sort();
        // ⛓ BLOCK KINDS: where each kind stands, per visit (a wake changes one) — only on a `block_lib` world.
        if (world.blockLib) state.blockKinds = Object.fromEntries(world.blocks);
    }
    // ⛓ ITEM ACTIONS — the same "absence is the switch" rule as `blocks`:
    // `facing` (one of N/E/S/W) and `broken` (a SORTED array of posKeys of the
    // obstacles struck down THIS VISIT — ⚖ per-visit, like block positions;
    // persistence is a later per-game knob) exist only on an item-action world.
    if (hasItemActions(world)) {
        state.facing = world.startFacing ?? DEFAULT_FACING;
        state.broken = [];
    }
    // ⛓ LATCHING BUTTONS — the same "absence is the switch" rule: `latched` (a SORTED array of the posKeys of the
    // latching buttons pressed THIS VISIT) exists only on a world that places one.
    if (hasLatches(world)) state.latched = [];
    // ⛓ PULL PASSES: `pullArmed` (SORTED posKeys of the traps that are ARMED: a pass entered their disc and no reel or range
    // exit has followed) exists only on a world with passes. A fresh state holds none: a trap's `wait` starts TRUE
    // (`LavaTrap.as:26`), so an arrival inside a disc is not reeled until the player has left the range and come back.
    if (hasPullPasses(world)) state.pullArmed = [];
    // ⛓ PULSERS (designer review, session tile-mechanisms-m1): the START is settled too — a world entered with a token
    // already held and a pulsed block on its reach is shoved before the first step, so a WAIT from the start is a
    // self-loop like every other (the searches never branch on one). Asked with the fresh state's own (empty) carried
    // inventory: a pulser's token is a held token, derived from the stance.
    if (world.pulsers) settlePulses(world, state, state.inventory);
    noteLatches(world, state);
    return state;
}

/**
 * ⛓ COUNTED ITEMS (session tile-primitives-counted-rules, ⚖ 2026-10-23 "Count map"): an inventory is a Set (every
 * item held once) or a `Map<item, count>` (keys only at count ≥ 1) — the shared evaluator reads a Map count-aware
 * (`inventoryRuleContext`), and `.has` answers "at least one" for both. Every copy goes through here so a Map stays one.
 */
export function copyInventory(inventory) {
    return inventory instanceof Map ? new Map(inventory) : new Set(inventory);
}

/** Add one held item to a copied inventory: a Set adds it, a Map holds it at least once (a latch, not a counter). */
export function holdInInventory(inventory, item) {
    if (inventory instanceof Map) {
        if (!inventory.has(item)) inventory.set(item, 1);
    } else {
        inventory.add(item);
    }
}

function cloneState(state) {
    const next = {
        player_pos: { x: state.player_pos.x, y: state.player_pos.y },
        turn: state.turn,
        inventory: copyInventory(state.inventory),
    };
    if (state.blocks !== undefined) next.blocks = state.blocks.slice();
    if (state.blockKinds !== undefined) next.blockKinds = { ...state.blockKinds };
    if (state.facing !== undefined) next.facing = state.facing;
    if (state.broken !== undefined) next.broken = state.broken.slice();
    if (state.latched !== undefined) next.latched = state.latched.slice();
    if (state.pullArmed !== undefined) next.pullArmed = state.pullArmed.slice();
    return next;
}

/**
 * The obstacle id standing SHUT at (x, y) for this inventory, or `null` — the
 * one clearance question `step` and `whyBlocked` both ask. ⛓ An obstacle in
 * `state.broken` is open whatever its `clear_set` says — read at its canonical
 * cell (`at`, where `strikeTargets` records a multi-cell obstacle's strike; the
 * scripted `tileAt` reads the same key), so every cell of a struck rope run opens.
 */
function shutObstacleAt(world, state, x, y, inv, clearanceOpts) {
    const obstacleId = getObstacle(world, x, y);
    if (!obstacleId) return null;
    const brokenAt = world.obstacleLib?.[obstacleId]?.at ?? posKey(x, y);
    if (state.broken !== undefined && state.broken.includes(brokenAt)) return null;
    return isObstacleCleared(obstacleId, inv, world.obstacleLib, clearanceOpts) ? null : obstacleId;
}

/**
 * ⛓ STRIKE — the posKeys a `strike` with `actionId` would break from this
 * state, sorted, or `[]` when it hits nothing it breaks (⚖ "use at air" is
 * LEGAL — a turn passes). It breaks every obstacle in the use's footprint
 * (`footprintCells`: the faced cell unless the action carries a `footprint`)
 * whose library entry lists the action in `struck_by` and is not broken already.
 *
 * ⛓ rules-l39 (⚖ 2026-10-23 "(a) One obstacle"): an obstacle spanning several
 * cells (a rope's run) names its ONE canonical cell in `at`, and a strike on
 * any of its cells is recorded THERE — one cut state, however many of its
 * cells were hit. An obstacle without `at` (a rock) records the struck cell.
 *
 * ⚠ The entry's `condition` names the HELPER the scripted step asks
 * (`tileSpike/`, ⚖ Q2 iii); this native path is that helper's built-in
 * default (⚖ Q6 "native default") and the parity suite holds the two equal.
 */
export function strikeTargets(world, state, actionId) {
    const out = new Set();
    for (const cell of footprintCells(world, state, actionId)) {
        const obstacleId = getObstacle(world, cell.x, cell.y);
        if (!obstacleId) continue;
        const entry = world.obstacleLib?.[obstacleId];
        // ⛓ An action an entry is struck by from its stances (`struck_from`) never strikes it through its own cells.
        if (entry?.struck_from?.[actionId] !== undefined) continue;
        const struckBy = entry?.struck_by;
        if (!Array.isArray(struckBy) || !struckBy.includes(actionId)) continue;
        const key = entry?.at ?? posKey(cell.x, cell.y);
        if (!state.broken?.includes(key)) out.add(key);
    }
    for (const key of stanceStrikes(world, state, actionId)) if (!state.broken?.includes(key)) out.add(key);
    return [...out].sort();
}

/**
 * ⚖ "Refusal + facing": a MOVE that `step` refused still turns the player to
 * face it on an item-action world. `step` keeps returning `null` (so
 * `whyBlocked` ⇔ `step` holds) and this returns the turned state — only
 * `facing` differs; the turn counter is the refusal's caller's (the panel's
 * hazard tick), as for every refusal. `null` on a world without item actions
 * or for an input that is not a move.
 */
export function facingAfterBump(state, input) {
    if (state?.facing === undefined || !DELTAS[input]) return null;
    const next = cloneState(state);
    next.facing = input;
    return next;
}

/**
 * ⛓⛓⛓ THE DERIVED-TOKEN RULE — the ONE place a HOLD is computed.
 *
 * A button that is pressed DERIVES the token its library entry names
 * (`holds`). Pressed means: a block sits on it, OR the player stands on it.
 * ⚖ Q2 answered YES, the player presses too — that is the game's own truth
 * (`Button.hitables = ["Player","Enemy","Solid"]` in the ActionScript source;
 * a pushable block is a `Solid`), and modelling only the block would be a
 * quiet divergence nobody could see from the outside.
 *
 * ⛔ THE TOKEN IS NEVER STORED. It is recomputed from the current stance on
 * every single step, which is exactly what makes it a HOLD and not a LATCH
 * (⚖ design ruling 22): step off the button, or push the block off it, and the
 * door it was holding is shut again on the very next move. The LATCH is a
 * different mechanism entirely — a `flag` ITEM, picked up on arrival into
 * `state.inventory`, which nothing ever removes.
 *
 * Returns `null` — not an empty array — when the world has no buttons at all,
 * so `effectiveInventory` can hand the caller's own Set straight back and the
 * no-button case allocates nothing and behaves identically to the code that
 * shipped before this slice.
 */
function heldTokens(world, playerPos, blocks) {
    const buttons = world.buttons;
    if (!buttons || buttons.size === 0) return null;
    let held = null;
    const press = (key) => {
        const buttonId = buttons.get(key);
        if (buttonId === undefined) return;
        const token = world.buttonLib?.[buttonId]?.holds;
        if (!token) return;
        if (held === null) held = [];
        held.push(token);
    };
    press(posKey(playerPos.x, playerPos.y));
    if (blocks !== undefined) {
        for (const key of blocks) press(key);
    }
    return held;
}

/**
 * The inventory a clearance check actually sees: whatever inventory is TRUTH
 * for this step (state.inventory, or the caller's inventoryOverride) PLUS the
 * tokens currently held. The override's semantics are unchanged — it is still
 * the sole source of carried items, and pickups still do not write to
 * state.inventory when it is supplied; the derived tokens are ADDED on top of
 * whichever inventory was chosen, because a held button is a fact about the
 * WORLD's current configuration and not about what the player is carrying.
 *
 * The caller's inventory is never mutated; a counted Map comes back a Map (`copyInventory`).
 *
 * ⛓ EXPORTED BY SLICE R-b, and ⛔ for ONE reason: `deriveRequires` has to ask
 * WHICH combination of an obstacle's `clear_set` was satisfied at the turn the
 * walk crossed it, and a combination naming a HELD token (`sw_A`) is satisfied
 * by the world's stance and not by anything the player carries. A second copy
 * of `heldTokens` outside this file would answer that question differently the
 * next time a gadget lands — the same argument that put `whyBlocked` here.
 */
export function effectiveInventory(world, inventory, playerPos, blocks, broken, latched) {
    const held = heldTokens(world, playerPos, blocks);
    const cut = ropeTokens(world, inventory, broken);
    const down = latchTokens(world, inventory, latched);
    const opened = openerEvents(world, latched);
    if (held === null && cut === null && down === null && opened === null) return inventory;
    const out = copyInventory(inventory);
    for (const token of held ?? []) holdInInventory(out, token);
    for (const token of cut ?? []) holdInInventory(out, token);
    for (const token of down ?? []) holdInInventory(out, token);
    for (const token of opened ?? []) holdInInventory(out, token);
    return out;
}

/** ⛓ SIDED OPENERS (R-A4b): the events of the sided openers opened this visit (`state.latched`), or null when none is. */
export function openerEvents(world, latched) {
    if (!latched || latched.length === 0) return null;
    let out = null;
    for (const o of sidedOpeners(world)) if (latched.includes(o.key)) (out ??= []).push(o.event);
    return out;
}

/** The neighbour a one-sided lock opens from (`probe`). */
const OPENER_PROBE = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

/** Does `rule` name `item` in a `Has`? */
function ruleNamesItem(rule, item) {
    if (!rule || typeof rule !== 'object') return false;
    if (rule.rule === 'Has' && rule.args?.item_name === item) return true;
    return (rule.children ?? []).some((c) => ruleNamesItem(c, item));
}

/**
 * ⛓⛓ SIDED LATCHING OPENERS (session tile-rules-automation-r-a4b; ⚖ the maintainer 2026-11-08 "A: R-A4b sided openers (Recommended)").
 * A ShieldLock opens only for a player on its west face (`ShieldLock.as:32`) and a BossLock only from the row below it
 * (`BossLock.as:62`), and once opened neither closes again for the visit: nothing resets `activate` (a ShieldLock's group is
 * -2, a BossLock's -1, and no presser in any level file has either). So within ONE walk a lock opened from its side is open
 * from the far side too, and the walk needs no AP event for that: the same search that stood on the probe cell records it.
 *
 * Read off the data, no level list: a non-struck obstacle whose `events` entry has a `probe` (the side it opens from) and whose
 * cell carries an ENTRY GATE naming that event (its closed side costs it).
 * `[{key, stand, event, id, rule}]`: `stand` is the probe cell; `rule` is the event's own rule on a stacked cell (null: the
 * cell's clearance). CACHED per obstacle map. Throws on two openers on one cell: `state.latched` holds one mark per cell.
 */
const OPENER_CACHE = new WeakMap();
export function sidedOpeners(world) {
    if (!world.entryGates || world.entryGates.size === 0 || !world.obstacles) return [];
    const hit = OPENER_CACHE.get(world.obstacles);
    if (hit && hit.gates === world.entryGates && hit.size === world.obstacles.size) return hit.rows;
    const rows = [];
    for (const [cell, id] of world.obstacles) {
        const entry = world.obstacleLib?.[id];
        if (!entry?.events || entry.struck_by) continue;
        const [x, y] = cell.split(',').map(Number);
        for (const ev of entry.events) {
            if (!ev.probe) continue;
            const closed = ['N', 'E', 'S', 'W'].some((dir) => {
                const gate = world.entryGates.get(`${x},${y},${dir}`);
                return gate !== undefined && gate !== null && ruleNamesItem(world.obstacleLib[gate]?.clear_rule, ev.name);
            });
            if (!closed) continue;
            const [dx, dy] = OPENER_PROBE[ev.probe];
            if (rows.some((r) => r.key === cell)) throw new Error(`sidedOpeners: two openers on cell ${cell} (${id}); state.latched holds one mark per cell`);
            rows.push({ key: cell, stand: posKey(x + dx, y + dy), event: ev.name, id, rule: ev.rule ?? null });
        }
    }
    OPENER_CACHE.set(world.obstacles, { gates: world.entryGates, size: world.obstacles.size, rows });
    return rows;
}

/**
 * ⛓⛓ LATCHING BUTTONS (session tile-mechanisms-m4-latch; ⚖ user 2026-10-31 "Record it as owed", the shape m2-l40
 * proposed) — `buttonLib[id].latch: {event?}`. Seedling's `ButtonRoom` (`ButtonRoom.as`): `update` presses it while any
 * Player / Enemy / Solid (not a Cover) stands on it, and its `activate` setter "Can't be reset to false!!" — once
 * pressed it stays down for the rest of the visit — and it persists by `tag` (`Game.setPersistence(tag, …)`), so a
 * later visit enters with it down.
 *
 * The ROPE shape (`ropeTokens`): a latching button derives its `holds` token while it is pressed NOW (`heldTokens`,
 * unchanged), OR when it was pressed earlier THIS visit (its cell is in `state.latched`, per visit like
 * `state.broken`), OR when its `event` is carried (pressed on an earlier visit: an 'ap' search grants nothing at a
 * location, so the press itself is an AP event the world carries as an item). Without `event` it latches for the visit only.
 * `null` when the world has no latching button, so the common case allocates nothing.
 */
export function latchTokens(world, inventory, latched) {
    const cells = latchCells(world);
    if (cells.length === 0) return null;
    let out = null;
    for (const cell of cells) {
        if (!latchIsDown(cell, inventory, latched)) continue;
        if (out === null) out = [];
        out.push(cell.entry.holds);
    }
    return out;
}

/** A latching button (a `latchCells` row) stays down: latched this visit, or its event carried. */
const latchIsDown = ({ key, entry }, inventory, latched) => !!(latched?.includes(key) || (entry.latch.event && inventory?.has(entry.latch.event)));

/**
 * The posKeys of the latching buttons that stay DOWN whatever stands on them — latched this visit or their event
 * carried (`latchTokens`' rule) — for the art: a ButtonRoom is drawn down from `check()` on a later visit too
 * (`_active = !Game.checkPersistence(tag)`). Empty on a world without a latch.
 */
export function latchesDown(world, inventory, latched) {
    return new Set(latchCells(world).filter((cell) => latchIsDown(cell, inventory, latched)).map((cell) => cell.key));
}

/**
 * The world's placed LATCHING buttons `[{key, id, entry}]`, row order of the Map — CACHED per (button map, library),
 * rebuilt when either object or the button count changes (an edit), because `step` asks on every move.
 */
const LATCH_CACHE = new WeakMap();
export function latchCells(world) {
    const lib = world.buttonLib;
    if (!lib || !world.buttons || world.buttons.size === 0) return [];
    const hit = LATCH_CACHE.get(world.buttons);
    if (hit && hit.lib === lib && hit.size === world.buttons.size) return hit.cells;
    const cells = [];
    for (const [key, id] of world.buttons) if (lib[id]?.latch) cells.push({ key, id, entry: lib[id] });
    LATCH_CACHE.set(world.buttons, { lib, size: world.buttons.size, cells });
    return cells;
}

/** True iff this world places a latching button or a sided opener — the switch for `state.latched` (absence keeps every other key). */
export function hasLatches(world) {
    return latchCells(world).length > 0 || sidedOpeners(world).length > 0;
}

/**
 * The LATCH primitive's effect, on a FRESH state (mutated): every latching button pressed NOW — the player or a block
 * on its cell (`heldTokens`' own rule) — joins `state.latched` (sorted, once). Run where a stance is final: the end of
 * every step, each pulse round (a block shoved on and off within one settle still pressed it), and the start.
 * ⛓ A latch whose event `carried` holds is NOT recorded: it is down already (`latchTokens`), and a carried item is never
 * dropped within a visit, so the record would only split each state in two (measured, session tile-mechanisms-m4-latch:
 * L40's three latches laid, full inventory, 138,112 states = the base 17,312 × 8 with it; the base's without).
 */
function noteLatches(world, state, carried = state.inventory, from = null) {
    if (state.latched === undefined) return;
    const here = posKey(state.player_pos.x, state.player_pos.y);
    let added = false;
    for (const { key, entry } of latchCells(world)) {
        if (state.latched.includes(key) || (entry.latch.event && carried.has(entry.latch.event))) continue;
        if (key !== here && !state.blocks?.includes(key)) continue;
        state.latched.push(key);
        added = true;
    }
    // ⛓ SIDED OPENERS (`sidedOpeners`): one opens when the player stands on its probe cell holding its clearance. The carried event is skipped like a latching button's: it is open already, and the record would only split the state.
    // `from` is the cell this step LEFT: an arrival on the probe cell (L19's stairs) stood there holding the item too, though the start state is noted before a search sets its inventory.
    const stoodOn = (cell) => cell === here || (from !== null && cell === posKey(from.x, from.y));
    for (const o of sidedOpeners(world)) {
        if (!stoodOn(o.stand) || state.latched.includes(o.key) || carried.has(o.event)) continue;
        const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
        const cleared = o.rule ? isObstacleCleared('own', inv, { own: { clear_set_type: 'rule', clear_rule: o.rule } }) : isObstacleCleared(o.id, inv, world.obstacleLib);
        if (!cleared) continue;
        state.latched.push(o.key);
        added = true;
    }
    if (added) state.latched.sort();
}

/** The LATCH entry keys `checkButtonLib` accepts. */
const LATCH_KEYS = Object.freeze(['event']);

/**
 * ⛔ The latch half of a `buttonLib`, checked once a world's buttons, obstacles, pulls and pulsers are placed
 * (`deserializeMazeWorld` asks it last). Refused BY NAME: a `latch` that is not an object, a key it does not know, an
 * `event` that is not a non-empty string, a latch that `holds` no token, a latching button on an obstacle's cell (its
 * press and a cut would share one event key), one inside a pull's disc (a reel crosses cells the step never stands
 * on: which it presses is not modelled), and a pulser its token lights (`checkPulsers`' carried-token reason).
 * Returns nothing; sets nothing.
 */
export function checkButtonLib(world, who) {
    const bad = (why) => new Error(`${who}: "buttonLib" ${why}`);
    for (const [id, entry] of Object.entries(world.buttonLib ?? {})) {
        if (entry?.latch === undefined) continue;
        const latch = entry.latch;
        if (latch === null || typeof latch !== 'object' || Array.isArray(latch)) throw bad(`${id}.latch must be an object ({event?})`);
        for (const k of Object.keys(latch)) if (!LATCH_KEYS.includes(k)) throw bad(`${id}.latch.${k} is not modelled (keys: ${LATCH_KEYS.join(', ')})`);
        if (latch.event !== undefined && (typeof latch.event !== 'string' || latch.event === '')) throw bad(`${id}.latch.event must be a non-empty string`);
        if (typeof entry.holds !== 'string' || entry.holds === '') throw bad(`${id} latches but holds no token`);
    }
    for (const { key, id, entry } of latchCells(world)) {
        if (world.obstacles?.has(key)) throw bad(`${id} latches on (${key}), an obstacle's cell — not modelled`);
        const pull = world.pulls?.find((p) => p.disc.has(key));
        if (pull) throw bad(`${id} latches on (${key}), inside the disc of the pull at (${pull.x},${pull.y}) — not modelled`);
        const pulser = world.pulsers?.find((p) => p.token === entry.holds);
        if (pulser) throw bad(`${id} latches the token (${entry.holds}) that lights the pulser at (${pulser.x},${pulser.y}) — a CARRIED token, which a start is not settled on (not modelled)`);
    }
}

/**
 * ⛓ ROPES — the tokens the CUT ropes activate: an obstacle whose library entry
 * `activates` a token is cut when its cell is in `broken` (this visit — the
 * strike that cut it) or when the `event` item it names is carried (cut on an
 * earlier visit: ⚖ "Both: this visit + event item"; the game re-hits a cut
 * rope on every entry). A LATCH, unlike a hold: nothing un-cuts a rope.
 * `null` when the world has no rope, so the common case allocates nothing.
 * Pass the caller's `broken` — without it only the carried event counts.
 */
export function ropeTokens(world, inventory, broken) {
    const ropes = ropesOf(world);
    if (ropes.length === 0) return null;
    let out = null;
    for (const { key, entry } of ropes) {
        if (!(broken?.includes(key) || (ropeLatch(entry) && inventory.has(ropeLatch(entry))))) continue;
        if (out === null) out = [];
        out.push(entry.activates);
    }
    return out;
}

/**
 * The carried item that keeps a rope-shaped obstacle cut on a later visit: its own `event` (the cut IS that AP event —
 * a rope, a pole struck in its own room), else `opened_by` (⛓ session tile-primitives-lightpoles: an event made ELSEWHERE
 * only, whose location is not this cut). `null` when nothing does.
 */
export function ropeLatch(entry) {
    return entry?.event ?? entry?.opened_by ?? null;
}

/**
 * The world's placed ropes `[{key, entry}]` — CACHED per (obstacle map, library) and rebuilt when either
 * object or the obstacle count changes (an edit), because `step` asks on every move of every search.
 */
const ROPE_CACHE = new WeakMap();
function ropesOf(world) {
    const lib = world.obstacleLib;
    if (!lib || !world.obstacles) return [];
    const hit = ROPE_CACHE.get(world.obstacles);
    if (hit && hit.lib === lib && hit.size === world.obstacles.size) return hit.ropes;
    const ropes = [];
    for (const [key, id] of world.obstacles) if (lib[id]?.activates) ropes.push({ key, entry: lib[id] });
    ROPE_CACHE.set(world.obstacles, { lib, size: world.obstacles.size, ropes });
    return ropes;
}

/**
 * ⛓ ARROW TRAPS — the trap whose lane holds (x, y) and is ARMED for the
 * effective inventory `inv` (its group token present = active), or `null`.
 * `step` asks it of the player's cell AFTER a move (the stance the arrows
 * see: stepping off the button that silenced a lane re-arms it at once).
 */
export function armedTrapAt(world, inv, x, y) {
    const hits = world.trapLanes?.get(posKey(x, y));
    if (!hits) return null;
    for (const i of hits) {
        const trap = world.traps[i];
        const entry = world.trapLib[trap.id];
        const active = inv.has(entry.active);
        if (entry.fires === 'unless_active' ? !active : active) return trap;
    }
    return null;
}

/**
 * Per trap of the world (in `world.traps` order), is it ARMED for this state —
 * its lane live right now (the panel's lane tint). `null` on a world with no traps.
 */
export function armedTraps(world, state, inventoryOverride) {
    if (!world?.traps?.length || !state) return null;
    const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
    const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
    return world.traps.map((trap) => {
        const entry = world.trapLib[trap.id];
        const active = inv.has(entry.active);
        return entry.fires === 'unless_active' ? !active : active;
    });
}

/**
 * True when the state's player stands in an ARMED lane — the arrival a search
 * must not count on (⚖ "never expect tanking a hit": a landing in a live lane
 * is a hit, so nothing is reached from it).
 */
export function standsInArmedLane(world, state, inventoryOverride) {
    if (!world.trapLanes) return false;
    const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
    const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
    return armedTrapAt(world, inv, state.player_pos.x, state.player_pos.y) !== null;
}

// --- step ---
//
// Accepts an optional `inventoryOverride` (a Set of item ids) for
// clearance checks. When provided, the override is treated as truth
// and state.inventory is left unchanged on pickup — the caller is
// responsible for managing inventory externally (in playback this is
// stateManager via user:locationCheck events; see procgen-player.md
// step 6 + step 7).
//
// When `inventoryOverride` is undefined the function preserves its
// historical behavior: clearance is checked against state.inventory
// and items walked onto are added to state.inventory directly. This
// keeps internal callers (BFS, walker, generation feasibility) and
// the maze panel's standalone "Generate" dev flow working as they
// always have.
//
// `clearanceOpts` is forwarded to isObstacleCleared so the panel can
// inject a stateManager-backed rule evaluator for logic-gate
// obstacles. See library.js's isObstacleCleared and top-down-driver.md
// §8.

// ⛓⛓ PUSHING (arc 2 slice 1). A move into a cell holding a block PUSHES it one
// cell further along the SAME delta, and both move together. The cell beyond
// must be
//   - floor,
//   - free of another block,
//   - free of an UN-cleared obstacle.
// A block does not carry a key: whether the obstacle beyond is cleared is asked
// with the same effective inventory the player's own move is asked with, so a
// block can be pushed THROUGH a door that is already open (held or unlocked)
// and never INTO one that is shut. ⛔ A block CANNOT open a door.
//
// A block may be pushed onto a BUTTON (that is the whole gadget) and onto an
// ITEM cell: the item STAYS on the floor and is not collected — the block is
// standing on it and the player cannot stand there. Push the block off again
// and the item is picked up normally.
//
// ⛓ THE CLEARANCE CHECK READS THE STANCE BEFORE THE MOVE, not after. That is
// the game's tick order (`Button.update` re-collides where things are NOW), and
// it has one consequence worth stating out loud: a player standing on
// `button_A` CAN step into an adjacent `door_A`, because at the instant the
// move is attempted the button is still pressed — and step() only ever gates
// the TARGET tile, so they can then step off the far side (the gate-of-arrival
// exception documented at placeFromRules). A door held open by the PLAYER is
// therefore a one-way ticket for exactly one cell; a door held open by a BLOCK
// stays open for as long as the block sits there. This is why the gadget uses
// a block, and it is a fact about the model rather than a defect in it.
export function step(world, state, input, inventoryOverride, clearanceOpts) {
    const next = stepCore(world, state, input, inventoryOverride, clearanceOpts);
    if (next === null) return null;
    // ⛓ PULSERS — the pulse ends every step (see `checkPulsers`); a player left in a live reach refuses it.
    if (world.pulsers && settlePulses(world, next, inventoryOverride !== undefined ? inventoryOverride : next.inventory, clearanceOpts) !== null) {
        return null;
    }
    // ⛓ LATCHING BUTTONS — on the final stance: what is pressed now stays down for the visit.
    noteLatches(world, next, inventoryOverride !== undefined ? inventoryOverride : next.inventory, state.player_pos);
    return next;
}

/** The GEOMETRY of a WAIT's reel, shared by both steps: the ARMED traps whose disc holds the player's cell (gate unasked). */
export function pullArmedAt(world, state) {
    if (!world.pulls || !state.pullArmed?.length) return [];
    const here = posKey(state.player_pos.x, state.player_pos.y);
    return world.pulls.filter((p) => state.pullArmed.includes(posKey(p.x, p.y)) && p.disc.has(here) && posKey(p.x, p.y) !== here);
}

/** `pullArmedAt`, less the traps whose gate the player does not clear (natively): a WAIT there is reeled. */
function armedWaitTakers(world, state, inventoryOverride, clearanceOpts) {
    const armed = pullArmedAt(world, state);
    if (armed.length === 0) return [];
    const inv = effectiveInventory(world, inventoryOverride !== undefined ? inventoryOverride : state.inventory,
        state.player_pos, state.blocks, state.broken, state.latched);
    return armed.filter((p) => isObstacleCleared(p.gate, inv, world.obstacleLib, clearanceOpts));
}

/** `step` before the pulse that ends it (`settlePulses`): every input's own effect and guards. */
function stepCore(world, state, input, inventoryOverride, clearanceOpts) {
    // A WAIT is a turn and nothing else: no arrival, so no pickup, no push,
    // no inventory change. Handled BEFORE the DELTAS lookup — WAIT has no
    // delta and would otherwise fall out as a refusal (slice S2a).
    if (input === INPUT_WAIT) {
        const waited = cloneState(state);
        waited.turn += 1;
        // ⛓ PULL PASSES: a WAIT while ARMED in a cell of that trap's disc is reeled onto the trap (and picks up what lies
        // there), holding its gate; two armed traps over the cell is refused (which tongue lands first is not settled).
        const takers = armedWaitTakers(world, state, inventoryOverride, clearanceOpts);
        if (takers.length > 1) return null;
        if (takers.length === 1) {
            const p = takers[0];
            waited.player_pos.x = p.x;
            waited.player_pos.y = p.y;
            const itemId = inventoryOverride === undefined ? getItem(world, p.x, p.y) : null;
            if (itemId) holdInInventory(waited.inventory, itemId);
            waited.pullArmed = armedAfter(world, state.pullArmed, waited.player_pos, null, posKey(p.x, p.y));
        }
        return waited;
    }
    if (typeof input === 'string' && input.startsWith(TURN_PREFIX)) {
        const dir = input.slice(TURN_PREFIX.length);
        if (state.facing === undefined || !DELTAS[dir]) return null;
        const turned = cloneState(state);
        turned.facing = dir;
        turned.turn += 1;
        return turned;
    }
    if (typeof input === 'string' && input.startsWith(USE_PREFIX)) {
        const actionId = input.slice(USE_PREFIX.length);
        const entry = state.facing === undefined ? undefined : world.actionLib?.[actionId];
        if (!entry) return null;
        const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
        const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
        if (actionItems(entry).length > 0 && !actionUsable(entry, inv)) return null;
        const used = cloneState(state);
        used.turn += 1;
        const hits = strikeTargets(world, state, actionId);
        if (hits.length > 0) {
            used.broken.push(...hits);
            used.broken.sort();
        }
        // ⛓ BLOCK KINDS: the use moves every block it hits that its kind lets it move, and wakes every one it wakes (a
        // woken block is not moved by the same use: `checkBlockLib`); a block moved off a button may arm the lane the
        // player stands in (`step`'s last guard, on the stance after).
        const pushes = strikePushes(world, state, actionId, inv, clearanceOpts);
        const wakes = strikeWakes(world, state, actionId);
        if (wakes.length > 0) used.blockKinds = { ...used.blockKinds, ...Object.fromEntries(wakes.map((w) => [w.at, w.becomes])) };
        if (pushes.length > 0) {
            for (const p of pushes) moveBlockIn(world, used, p.from, p.to);
            if (world.trapLanes && armedTrapAt(world, effectiveInventory(world, carried, used.player_pos, used.blocks, used.broken, used.latched),
                used.player_pos.x, used.player_pos.y) !== null) return null;
        }
        return used;
    }
    const delta = DELTAS[input];
    if (!delta) return null;
    const nx = state.player_pos.x + delta.dx;
    const ny = state.player_pos.y + delta.dy;
    if (!isFloor(world, nx, ny)) return null;
    if (pullMoveContested(world, state.player_pos, { x: nx, y: ny }, state.pullArmed)) return null;
    const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
    const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
    if (shutObstacleAt(world, state, nx, ny, inv, clearanceOpts) !== null) {
        return null;
    }
    if (world.entryGates && shutEntryAt(world, nx, ny, input, inv, clearanceOpts) !== undefined) return null;
    let pushedFrom = null;
    let pushedTo = null;
    if (state.blocks !== undefined) {
        const targetKey = posKey(nx, ny);
        if (state.blocks.includes(targetKey)) {
            if (!blockEntryAt(world, state, targetKey)?.walk) return null; // ⛓ BLOCK KINDS: a struck kind is never walk-pushed
            const bx = nx + delta.dx;
            const by = ny + delta.dy;
            if (!blockGround(world, bx, by)) return null;
            const beyondKey = posKey(bx, by);
            if (state.blocks.includes(beyondKey)) return null;
            if (!sinksBlock(world, bx, by) && shutObstacleAt(world, state, bx, by, inv, clearanceOpts) !== null) {
                return null;
            }
            if (hasEntryGate(world, bx, by, input)) return null;
            pushedFrom = targetKey;
            pushedTo = beyondKey;
        }
    }
    const next = cloneState(state);
    next.player_pos.x = nx;
    next.player_pos.y = ny;
    next.turn += 1;
    if (next.facing !== undefined) next.facing = input;
    if (pushedFrom !== null) moveBlockIn(world, next, pushedFrom, pushedTo);
    // ⛓ ARROW TRAPS — LAST, on the stance AFTER the move (see `armedTrapAt`).
    if (world.trapLanes && armedTrapAt(world,
        effectiveInventory(world, carried, next.player_pos, next.blocks, next.broken, next.latched), nx, ny) !== null) {
        return null;
    }
    if (inventoryOverride === undefined) {
        const itemId = getItem(world, nx, ny);
        if (itemId) holdInInventory(next.inventory, itemId);
    }
    // ⛓ PULLS — after the move lands (a pickup there included): into a trap's disc from outside it, holding its gate,
    // the player is reeled onto the trap's cell (`pullAfterMove`) and picks up what lies there.
    if (world.pulls) {
        const landed = { x: next.player_pos.x, y: next.player_pos.y };
        const pulled = pullAfterMove(world, state.player_pos, next.player_pos,
            effectiveInventory(world, inventoryOverride !== undefined ? inventoryOverride : next.inventory, next.player_pos, next.blocks, next.broken, next.latched),
            clearanceOpts, state.pullArmed);
        // ⛓ PULL PASSES: the move that would be reeled, across a crossing the producer names, is NOT reeled — the player
        // stands in the cell and the trap is ARMED (a WAIT there, or the next step into its disc, is reeled).
        if (pulled !== null && next.pullArmed !== undefined) {
            const p = pullCatching(world, state.player_pos, landed, state.pullArmed);
            if (pullPasses(p, state.player_pos, landed)) {
                next.pullArmed = armedAfter(world, state.pullArmed, landed, posKey(p.x, p.y));
                return next;
            }
        }
        if (pulled !== null) {
            next.player_pos.x = pulled.x;
            next.player_pos.y = pulled.y;
            const itemId = inventoryOverride === undefined ? getItem(world, pulled.x, pulled.y) : null;
            if (itemId) holdInInventory(next.inventory, itemId);
        }
        // a reel sets the trap's `wait` (`LavaTrap.as:68`): it leaves the armed set; leaving a disc leaves it too
        if (next.pullArmed !== undefined) next.pullArmed = armedAfter(world, state.pullArmed, next.player_pos, null, pulled === null ? null : posKey(pulled.x, pulled.y));
    }
    return next;
}

// --- whyBlocked: the engine's own answer to "why not" ---
//
// ⛓⛓⛓ SLICE S2b — **ONE DERIVATION OF A REFUSAL, AND IT LIVES BESIDE `step`.**
//
// `step` returns `null` for a wall, an off-grid target, an uncleared obstacle,
// an unpushable block and an unknown input, and says nothing about which. Every
// surface that wants to TELL somebody had to re-derive it: the visualizer's
// `_logBlockedStep`, `mazeQueueExecutor.refusalReason`, and (before this
// function existed) a third copy in the lab's manual arm. A re-derivation that
// does not read `effectiveInventory` cannot name a HELD button at all — which
// is why this one is in the engine, where that function is private.
//
// ⛔ **IT MUST AGREE WITH `step`, AND THE TEST IS A PROPERTY, NOT A COUNT**:
// over every reachable `(state, input)` of three fixture worlds,
// `whyBlocked(...) === null` ⇔ `step(...) !== null`. The guards below are in
// `step`'s own order for exactly that reason — a reason derived in a different
// order would name the second cause of a doubly-blocked move.
//
// ⛔ It decides NOTHING. A caller that wants to know whether a move is legal
// asks `step`; this answers a move `step` already refused.

/**
 * Which button, if any, holds this clearance token — so a shut guard door can
 * be reported as *"nothing on button_A"* rather than as a missing item nobody
 * can pick up. `null` when no button in this world holds it.
 */
function buttonHolding(world, token) {
    for (const [id, entry] of Object.entries(world.buttonLib ?? {})) {
        if (entry?.holds === token) return id;
    }
    return null;
}

/**
 * The sentence for an obstacle the effective inventory does not clear.
 *
 * ⛔ The MISSING half of the cheapest combination, not the whole `clear_set`: a
 * door with `[[key_red]]` says *"needs key_red"*, and one whose token is held
 * by a button says *"nothing on button_A"* — the same fact in the vocabulary
 * of the thing the player must actually do.
 */
function shutBecause(world, obstacleId, inv) {
    const entry = world.obstacleLib?.[obstacleId];
    const head = `${obstacleId} is shut`;
    if (!entry) return head;
    if ((entry.clear_set_type ?? 'combo_list') === 'rule') {
        return `${head} — its clear_rule is not satisfied`;
    }
    const combos = entry.clear_set ?? [];
    if (combos.length === 0) {
        return Array.isArray(entry.struck_by) && entry.struck_by.length > 0
            ? `${head} — strike it (${entry.struck_by.join(' or ')})`
            : `${head} — nothing clears it`;
    }
    let best = null;
    for (const combo of combos) {
        const missing = combo.filter((id) => !inv.has(id));
        if (best === null || missing.length < best.length) best = missing;
    }
    if (best.length === 0) return head;
    const phrases = best.map((token) => {
        const button = buttonHolding(world, token);
        // ⛓ LATCHING BUTTONS: a latch is pressed ONCE (this visit), or its event is carried (an earlier one).
        const latch = button !== null ? world.buttonLib[button].latch : undefined;
        if (latch) return `nothing has pressed ${button} (it latches${latch.event ? `; or carry ${latch.event}` : ''})`;
        if (button !== null) return `nothing on ${button}`;
        // ⛓ A pole's token (session tile-primitives-lightpoles): light it from a stance, or carry what lights it.
        const pole = Object.values(world.obstacleLib ?? {}).find((e) => e?.activates === token && e.struck_from);
        if (pole) {
            const latch = ropeLatch(pole);
            return `light ${pole.name ?? pole.id} (${Object.keys(pole.struck_from).join(' or ')} from a stance${latch ? `, or ${latch}` : ''})`;
        }
        return `needs ${token}`;
    });
    return `${head} — ${phrases.join(', ')}`;
}

/**
 * Why `step` refused this input, in one sentence — or `null` when it did not.
 *
 * @param {object} world
 * @param {object} state
 * @param {string} input one of `INPUTS`, or `INPUT_WAIT`
 * @param {Set<string>} [inventoryOverride] the same override `step` takes
 * @param {object} [clearanceOpts] the same `{evaluateRule}` `step` takes
 * @returns {string|null} `null` iff `step` would return a state
 */
export function whyBlocked(world, state, input, inventoryOverride, clearanceOpts) {
    const why = whyRefused(world, state, input, inventoryOverride, clearanceOpts);
    if (why !== null || !world.pulsers) return why;
    // ⛓ PULSERS — `step`'s last guard: the stance after the step's own pulse.
    const next = stepCore(world, state, input, inventoryOverride, clearanceOpts);
    if (next === null) return null;
    const p = settlePulses(world, next, inventoryOverride !== undefined ? inventoryOverride : next.inventory, clearanceOpts);
    return p === null ? null
        : `pulse of the pulser at (${p.x},${p.y}) reaches (${next.player_pos.x},${next.player_pos.y}) — its group (${p.token}) is active`;
}

/** `whyBlocked` before the pulse: every guard of `stepCore`, in its order. */
function whyRefused(world, state, input, inventoryOverride, clearanceOpts) {
    if (!world || !state) return 'no world or state loaded';
    // ⛓ S2a: a WAIT is always legal — the engine owns "a turn passes" — but where two ARMED traps' discs hold the cell
    // (⛓ PULL PASSES: which reels first is not settled).
    if (input === INPUT_WAIT) {
        const takers = armedWaitTakers(world, state, inventoryOverride, clearanceOpts);
        return takers.length > 1
            ? `waiting at (${state.player_pos.x},${state.player_pos.y}) inside the discs of armed traps ${takers.map((p) => `(${p.x},${p.y})`).join(' and ')} — which reels first is not settled`
            : null;
    }
    const isTurn = typeof input === 'string' && input.startsWith(TURN_PREFIX);
    const isUse = typeof input === 'string' && input.startsWith(USE_PREFIX);
    if ((isTurn || isUse) && state.facing === undefined) {
        return `'${input}' is not an input on this world — it has no action_lib`;
    }
    if (isTurn) {
        // ⛓ A turn to any of N/E/S/W is always legal (⚖ "Costs a turn").
        return DELTAS[input.slice(TURN_PREFIX.length)] ? null : `'${input}' is not an input`;
    }
    if (isUse) {
        const actionId = input.slice(USE_PREFIX.length);
        const entry = world.actionLib?.[actionId];
        if (!entry) return `no action '${actionId}' in this world's action_lib`;
        if (actionItems(entry).length > 0) {
            const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
            const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
            if (!actionUsable(entry, inv)) return `use ${actionId} needs ${actionItems(entry).join(' + ')}`;
        }
        if (world.blockLib && world.trapLanes) {
            const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
            const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
            let blocks = state.blocks;
            for (const p of strikePushes(world, state, actionId, inv, clearanceOpts)) blocks = blocksAfterPush(world, blocks, p.from, p.to);
            if (blocks !== state.blocks) {
                const trap = armedTrapAt(world, effectiveInventory(world, carried, state.player_pos, blocks, state.broken, state.latched),
                    state.player_pos.x, state.player_pos.y);
                if (trap !== null) return armedBecause(world, trap);
            }
        }
        // ⚖ "Use at air" is legal — a swing that hits nothing still passes a turn.
        return null;
    }
    const delta = DELTAS[input];
    if (!delta) return `'${input}' is not an input`;
    const nx = state.player_pos.x + delta.dx;
    const ny = state.player_pos.y + delta.dy;
    if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) return 'off the grid';
    if (!isFloor(world, nx, ny)) return `wall at (${nx},${ny})`;
    if (pullMoveContested(world, state.player_pos, { x: nx, y: ny }, state.pullArmed)) {
        return `moving into (${nx},${ny}) armed, two traps take the step — which reels first is not settled`;
    }
    const carried = inventoryOverride !== undefined ? inventoryOverride : state.inventory;
    const inv = effectiveInventory(world, carried, state.player_pos, state.blocks, state.broken, state.latched);
    const obstacleId = shutObstacleAt(world, state, nx, ny, inv, clearanceOpts);
    if (obstacleId !== null) {
        return shutBecause(world, obstacleId, inv);
    }
    const entry = world.entryGates ? shutEntryAt(world, nx, ny, input, inv, clearanceOpts) : undefined;
    if (entry === null) return `no entry into (${nx},${ny}) moving ${input}`;
    if (entry !== undefined) return `entry into (${nx},${ny}) moving ${input} is shut — ${shutBecause(world, entry, inv)}`;
    if (state.blocks !== undefined && state.blocks.includes(posKey(nx, ny))) {
        const kind = blockEntryAt(world, state, posKey(nx, ny));
        if (!kind?.walk) {
            const name = blockKindAt(world, state, posKey(nx, ny));
            const how = kind?.struckBy.length ? `a strike moves it (${kind.struckBy.join(' or ')})`
                : kind?.wake ? `nothing moves it until ${kind.wake.struckBy.join(' or ')} wakes it into ${kind.wake.becomes}`
                    : kind?.pulsed ? 'only a pulse moves it' : 'nothing moves it';
            return `block at (${nx},${ny}) (${name}) is not walk-pushed — ${how}`;
        }
        const bx = nx + delta.dx;
        const by = ny + delta.dy;
        const cannot = `block at (${nx},${ny}) cannot move`;
        if (bx < 0 || bx >= world.width || by < 0 || by >= world.height) {
            return `${cannot}: beyond is off the grid`;
        }
        if (!blockGround(world, bx, by)) return `${cannot}: beyond is a wall`;
        if (state.blocks.includes(posKey(bx, by))) return `${cannot}: beyond is a block`;
        const beyond = sinksBlock(world, bx, by) ? null : shutObstacleAt(world, state, bx, by, inv, clearanceOpts);
        if (beyond !== null) {
            return `${cannot}: ${shutBecause(world, beyond, inv)}`;
        }
        if (hasEntryGate(world, bx, by, input)) return `${cannot}: (${bx},${by}) is gated moving ${input}, which a block never crosses`;
    }
    if (world.trapLanes) {
        // `step`'s last guard, on the stance after the move (a push moves the block too).
        let blocks = state.blocks;
        if (blocks !== undefined && blocks.includes(posKey(nx, ny))) {
            blocks = blocksAfterPush(world, blocks, posKey(nx, ny), posKey(nx + delta.dx, ny + delta.dy));
        }
        const after = effectiveInventory(world, carried, { x: nx, y: ny }, blocks, state.broken, state.latched);
        const trap = armedTrapAt(world, after, nx, ny);
        if (trap !== null) return armedBecause(world, trap);
    }
    return null;
}

/**
 * The sentence for a lane cell whose trap is armed: the trap, its group, and
 * what silences it in the vocabulary of the thing the player must do — cut a
 * rope (by its strikes), hold a button, or get off one.
 */
function armedBecause(world, trap) {
    const entry = world.trapLib[trap.id];
    const head = `arrow lane of ${trap.label} is armed`;
    // Only a button that is PLACED can be held (a library may define more).
    const placed = new Set(world.buttons?.values() ?? []);
    const held = buttonHolding(world, entry.active);
    const button = held !== null && placed.has(held) ? held : null;
    if (entry.fires === 'while_active') {
        return `${head} — ${button === null ? `its group (${entry.active}) is active` : `nothing may stand on ${button}`}`;
    }
    const ways = [];
    for (const [key, id] of world.obstacles) {
        const rope = world.obstacleLib?.[id];
        if (rope?.activates !== entry.active) continue;
        const { x, y } = unposKey(key);
        ways.push(`cut ${rope.name ?? id} at (${x},${y})${rope.struck_by?.length ? ` (${rope.struck_by.join(', ')})` : ''}`);
    }
    if (button !== null) ways.push(`hold ${button}`);
    return `${head} — ${ways.length ? ways.join(' or ') : `nothing silences it (${entry.active})`}`;
}

// --- Goal predicates ---

export function reachedExit(state, world) {
    return isExit(world, state.player_pos.x, state.player_pos.y);
}

/**
 * Detect substrate-level events that occurred during a single step.
 * Pure helper consumed by the maze panel in playback mode to decide
 * which AP-level dispatcher events (user:locationCheck,
 * user:regionMove) to publish.
 *
 *   - 'pickup'      — moved onto an item tile. Always fires when an
 *                     item tile is stepped onto, even if the same
 *                     item id is already in `inventory` (multi-
 *                     instance items, e.g. Adventure's 12
 *                     Freeincarnates: each Freeincarnate location
 *                     check needs its own pickup event). Idempotency
 *                     across visits is the caller's concern — the
 *                     panel filters using stateManager's per-location
 *                     `checkedLocations` set, which is keyed by AP-
 *                     canonical location name.
 *   - 'exit_cross'  — moved onto the exit tile from elsewhere.
 *                     Fires only on the step that arrives, not while
 *                     the player is standing on the exit.
 *   - 'consumable_pickup' (X1) — moved onto a cross-game consumable
 *                     tile. Carries the {substrate, type, count} grant
 *                     verbatim. Fires on EVERY arrival; respawn /
 *                     one-shot semantics are the caller's concern (the
 *                     visualizer's posKey-keyed collected set, cleared
 *                     on gameState:loopReset per X1-R1) — the same
 *                     division of labour as 'pickup' above.
 *   - 'mana_pickup' (X1) — moved onto a mana-refill tile. Carries the
 *                     refill `amount`. Same respawn division.
 *
 * A tile can carry more than one overlay, so a single step may emit a
 * 'pickup' AND a 'consumable_pickup'. Placement keeps them disjoint in
 * practice, but nothing in the engine enforces that.
 *
 * No events when the player didn't move (oldPos === newPos), since
 * step() only returns a new state on successful movement and a
 * stationary "step" can't trigger a fresh pickup or transition.
 *
 * The helper does not consult AP names (locationName, exitName,
 * targetRegion) — those are the panel's concern at publish time.
 *
 * The `inventory` parameter is unused for the pickup filter (kept
 * for signature stability with older callers); leave it as the
 * empty Set if you don't have one to hand.
 */
export function detectStepEvents(world, oldPos, newPos, _inventory) {
    const events = [];
    const moved = oldPos.x !== newPos.x || oldPos.y !== newPos.y;
    if (!moved) return events;

    const newKey = posKey(newPos.x, newPos.y);

    const itemId = world.items.get(newKey);
    if (itemId) {
        events.push({
            type: 'pickup',
            itemId,
            position: { x: newPos.x, y: newPos.y },
        });
    }

    // X1 consumable overlays. Optional chaining because worlds built
    // before X1 (and library-instantiated ones) carry no such Maps.
    const grant = world.consumableTiles?.get(newKey);
    if (grant) {
        events.push({
            type: 'consumable_pickup',
            grant,
            position: { x: newPos.x, y: newPos.y },
        });
    }

    const manaAmount = world.manaTiles?.get(newKey);
    if (manaAmount) {
        events.push({
            type: 'mana_pickup',
            amount: manaAmount,
            position: { x: newPos.x, y: newPos.y },
        });
    }

    const oldExit = getExitAt(world, oldPos.x, oldPos.y);
    const newExit = getExitAt(world, newPos.x, newPos.y);
    // Fire exit_cross whenever we step ONTO an exit, except when we
    // were already standing on the same exit (no-op repeat). The
    // earlier `!oldExit && newExit` condition missed the case where
    // a region has two adjacent exit tiles — e.g. apcalc's hub
    // regions, where the back-exit from Region 16 and the exit to C
    // sit at (7,2) and (7,1) inside Region 1. The bot spawns on the
    // back-exit tile, the bot's next-leg walkTo lands on the C
    // exit tile, and without this fix the second-exit cross never
    // fires — the visualizer reaches the target and idles, leaving
    // the bot waiting for a region transition that never comes.
    if (newExit && (!oldExit || oldExit.exit_id !== newExit.exit_id)) {
        events.push({
            type: 'exit_cross',
            exit_id: newExit.exit_id,
            position: { x: newPos.x, y: newPos.y },
        });
    }

    return events;
}

// --- BFS solver for the maze simulator ---

// Reachability is a function of (position, inventory) once ability-gated
// tiles exist — two states at the same tile with different inventories
// can reach different parts of the world, so BFS must treat them as
// distinct nodes.
//
// ⛓ AND OF THE BLOCK LAYOUT once blocks exist — the same argument one level up:
// two states at the same tile with the same inventory but different block
// positions can reach different parts of the world. The blocks segment is
// appended as `|k1;k2` ONLY when `state.blocks` is present, so on every world
// that has no blocks the returned string is byte-identical to the one this
// function returned before arc 2 (asserted literally in the tests, both ways).
/** The inventory segment of a visited key: sorted names; a COUNTED Map entry above 1 is spelled `name×n` (a Set's is unchanged). */
function inventoryKeyPart(inventory) {
    if (!(inventory instanceof Map)) return [...inventory].sort().join(',');
    return [...inventory].map(([item, n]) => (n > 1 ? `${item}×${n}` : item)).sort().join(',');
}

export function mazeVisitedKey(state) {
    const base = state.inventory.size === 0
        ? `${state.player_pos.x},${state.player_pos.y}|`
        : `${state.player_pos.x},${state.player_pos.y}|${inventoryKeyPart(state.inventory)}`;
    const placed = state.blocks === undefined ? base : `${base}|${state.blocks.join(';')}`;
    // ⛓ BLOCK KINDS append `|k<kind;…>` (in `blocks` order) ONLY on a `block_lib` world's state.
    const withBlocks = state.blockKinds === undefined ? placed : `${placed}|k${state.blocks.map((k) => state.blockKinds[k]).join(';')}`;
    // ⛓ ITEM ACTIONS append `|f<dir>|<broken>` ONLY when the state has a facing,
    // so a key on any world without an `action_lib` is unchanged, byte for byte.
    const withActions = state.facing === undefined
        ? withBlocks
        : `${withBlocks}|f${state.facing}|${state.broken.join(';')}`;
    // ⛓ LATCHING BUTTONS append `|l<latched>` ONLY on a world that places one (`state.latched`).
    const withLatches = state.latched === undefined ? withActions : `${withActions}|l${state.latched.join(';')}`;
    // ⛓ PULL PASSES append `|a<armed>` ONLY on a world with passes (`state.pullArmed`).
    return state.pullArmed === undefined ? withLatches : `${withLatches}|a${state.pullArmed.join(';')}`;
}

export const bfsSolver = makeBfsSolver({
    step,
    inputs: INPUTS,
    visitedKey: mazeVisitedKey,
});

// Obstacle-transparent step used by path/obstacle extraction: walls
// still block, but obstacles are passable (we want to reconstruct the
// geometric route and then annotate it with the obstacles it crossed,
// independently of whether the player could clear them at run time).
//
// ⛓ IT IGNORES BLOCKS TOO, and deliberately: it is asking a GEOMETRIC question
// ("which route would the tiles allow") whose answer must not depend on what
// the player has done or moved. A block is exactly as passable here as a locked
// door is — it annotates nothing and blocks nothing. The FEASIBILITY question
// ("can the player actually get there") is `step` + `bfsSolver`, over the full
// (player, blocks, inventory) state.
function ghostStep(world, state, input) {
    const delta = DELTAS[input];
    if (!delta) return null;
    const nx = state.player_pos.x + delta.dx;
    const ny = state.player_pos.y + delta.dy;
    if (!isFloor(world, nx, ny)) return null;
    // ⛓ CONTENT SETS PASS-3 — an entry gate with `gate: null` is GEOMETRY ("no entry that way at all"), exactly as a
    //   wall is: refused here, as `step` refuses it (`shutEntryAt`). A gated entry (an id) is a clearance, which this
    //   walk is transparent to, as it is to an obstacle; `entryGateCrossed` annotates it.
    if (entryRefused(world, nx, ny, input)) return null;
    const next = cloneState(state);
    next.player_pos.x = nx;
    next.player_pos.y = ny;
    next.turn += 1;
    return next;
}

// --- Paths-and-obstacles extraction ---
//
// Produces the central paths-and-obstacles representation
// (docs/json/developer/procgen/paths-and-obstacles.md). For each
// target location (the exit + every item pickup), we emit ONE PATH PER
// MINIMAL OBSTACLE SET over all routes from the entrance (⚖ T2, below), each
// annotated with the obstacles it crosses in encounter order. A region with
// blocks or buttons is priced by a search over the real `step` instead (⚖ T1,
// `blockWorldAccessRules`), which rides on each target as `access_rule`.

function obstaclesAlongPath(world, startState, plan) {
    const seen = [];
    const seenSet = new Set();
    const note = (id) => {
        if (id && !seenSet.has(id)) {
            seen.push(id);
            seenSet.add(id);
        }
    };
    let s = startState;
    for (const input of plan) {
        s = ghostStep(world, s, input);
        if (!s) break;
        // ⛓ PASS-3 — the gate on ENTERING the cell this way, then the cell's own obstacle (the order a walk meets them).
        note(entryGateCrossed(world, s.player_pos.x, s.player_pos.y, input));
        note(getObstacle(world, s.player_pos.x, s.player_pos.y));
    }
    return seen;
}

/**
 * ⛓ CONTENT SETS PASS-3 — **THE EXTRACTOR READS ENTRY GATES** (content-sets-passability-design § 1.3: on a plain world
 * the extractor reported a `null`-gated exit reachable with no rule while `step` refused the walk). `entryRefused`:
 * entering (x, y) moving `dir` has an entry gate of `null` (no entry that way). `entryGateCrossed`: the gate id that
 * move must clear, or null. A world without `entry_gates` answers false / null everywhere, so its extraction is
 * byte-identical.
 */
function entryRefused(world, x, y, dir) {
    const key = `${x},${y},${dir}`;
    return world.entryGates?.has(key) === true && world.entryGates.get(key) === null;
}

function entryGateCrossed(world, x, y, dir) {
    return world.entryGates?.get(`${x},${y},${dir}`) ?? null;
}

/** The direction of the one-cell move from `a` to `b` (adjacent cells), as an input. */
function stepDir(a, b) {
    return Object.keys(DELTAS).find((d) => a.x + DELTAS[d].dx === b.x && a.y + DELTAS[d].dy === b.y) ?? null;
}

/**
 * ⛓ ONE ghost BFS from the entrance serves every target (C0, plan §41). Each
 * target used to get its own `reach` over a `makeBfsSolver` of `ghostStep`
 * keyed by position — N exits + M pickups BFS runs over the same tree. That
 * solver checks the goal at DISCOVERY and extends the plan of the state that
 * discovered it, so the plan it returned for any target is the path down the
 * first-discovery tree: the tree this builds once, in the same FIFO order and
 * `INPUTS` order. `plans(position)` answers what that `reach` answered: `[]`
 * for the entrance itself, `null` for a tile the tree never reached.
 */
function ghostPlansFromEntrance(world) {
    const start = createState(world);
    const key = (x, y) => `${x},${y}`;
    const origin = key(start.player_pos.x, start.player_pos.y);
    const parent = new Map([[origin, null]]);
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
        const s = queue[head];
        if (isDeadEndExit(world, s.player_pos.x, s.player_pos.y, start.player_pos)) continue;
        const from = key(s.player_pos.x, s.player_pos.y);
        for (const input of INPUTS) {
            const next = ghostStep(world, s, input);
            if (!next) continue;
            const k = key(next.player_pos.x, next.player_pos.y);
            if (parent.has(k)) continue;
            parent.set(k, { from, input });
            queue.push(next);
        }
    }
    return (position) => {
        let at = key(position.x, position.y);
        if (!parent.has(at)) return null;
        const plan = [];
        for (let link = parent.get(at); link !== null; link = parent.get(at)) {
            plan.push(link.input);
            at = link.from;
        }
        return plan.reverse();
    };
}

/**
 * ⛓⛓ ALL ROUTES, AS MINIMAL OBSTACLE SETS (⚖ T2, user 2026-10-21: "All-routes
 * minimal sets"; slice maze-logic-t1t2-fix). The extraction used to emit the
 * ONE ghost path the BFS found first, so a door on that path was charged even
 * when another route avoided it (seed 2 guard room: key_red@7,3 = Has(key_red)
 * though the engine walks there with no key) — over-strict, never too loose.
 *
 * Label setting over positions: each cell keeps the ANTICHAIN of obstacle-id
 * sets some route from the entrance crosses to stand there; a set that contains
 * one already kept is dropped, and one it contains evicts it. What survives at
 * a target is exactly its minimal sets — every route's crossing set contains
 * one. No subset lattice: a procgen_topdown region carries up to 29 obstacle
 * ids (measured), so 2^n is out. Exit tiles are dead ends, as in the ghost tree.
 *
 * ⛔ THE ANTICHAINS ARE CAPPED at `ROUTE_SETS_PER_CELL` per cell, smallest sets
 * kept. Measured: every committed preset region, the pipeline sweep and the
 * generated levels peak at 2, but an Initialise-as-maze room with a logic gate
 * on each of its 64–186 location tiles reaches ~3,700 per cell and never
 * finishes (CI's slow `locationCapacity` tier hung). Capping stays SOUND: every
 * kept set is a real route's, so a target's rule only ever drops routes —
 * stricter, never looser — and `pathsToTarget` adds the ghost route back, so it
 * is never stricter than the single-path form either. `capped` says it bit.
 */
export const ROUTE_SETS_PER_CELL = 16;

function popcount(mask) {
    let n = 0;
    for (let m = mask; m !== 0n; m &= m - 1n) n += 1;
    return n;
}

/** Smaller first; among equals, the lower mask. */
const routeSetOrder = (a, b) => popcount(a) - popcount(b) || (a < b ? -1 : a > b ? 1 : 0);

function minimalObstacleSets(world) {
    const start = createState(world).player_pos;
    // ⛓ PASS-3 — the entry gates' ids join the axis AFTER the cell obstacles', so a world without entry gates keeps
    //   every bit (and so every mask, and every ordering by mask) it had.
    const ids = [...new Set([...world.obstacles.values(), ...[...(world.entryGates?.values() ?? [])].filter((g) => g !== null)])];
    const bit = new Map(ids.map((id, i) => [id, 1n << BigInt(i)]));
    const key = (x, y) => `${x},${y}`;
    const labels = new Map([[key(start.x, start.y), [0n]]]);
    // "x,y|mask" → the label it was first reached from: a kept set's own route, read back.
    const parent = new Map();
    let capped = false;
    const keep = (k, mask) => {
        const list = labels.get(k);
        if (!list) { labels.set(k, [mask]); return true; }
        if (list.some((m) => (m & mask) === m)) return false;
        const next = [...list.filter((m) => (m & mask) !== mask), mask];
        if (next.length > ROUTE_SETS_PER_CELL) {
            capped = true;
            next.sort(routeSetOrder);
            const dropped = next.pop();
            labels.set(k, next);
            return dropped !== mask;
        }
        labels.set(k, next);
        return true;
    };
    const queue = [{ x: start.x, y: start.y, mask: 0n }];
    for (let head = 0; head < queue.length; head++) {
        const { x, y, mask } = queue[head];
        if (!labels.get(key(x, y)).includes(mask)) continue; // evicted since queued
        if (isDeadEndExit(world, x, y, start)) continue;
        for (const input of INPUTS) {
            const nx = x + DELTAS[input].dx;
            const ny = y + DELTAS[input].dy;
            if (!isFloor(world, nx, ny)) continue;
            if (entryRefused(world, nx, ny, input)) continue;
            const id = getObstacle(world, nx, ny);
            const gate = entryGateCrossed(world, nx, ny, input);
            const next = (id ? bit.get(id) : 0n) | (gate ? bit.get(gate) : 0n) | mask;
            if (!keep(key(nx, ny), next)) continue;
            const label = `${key(nx, ny)}|${next}`;
            if (!parent.has(label)) parent.set(label, `${key(x, y)}|${mask}`);
            queue.push({ x: nx, y: ny, mask: next });
        }
    }
    const maskOf = (obstacles) => obstacles.reduce((m, id) => m | bit.get(id), 0n);
    const idsOf = (mask) => ids.filter((id) => (mask & bit.get(id)) !== 0n);
    const setsAt = (position) => [...(labels.get(key(position.x, position.y)) ?? [])].sort(routeSetOrder);
    /** The obstacles the route that kept `mask` at `position` crosses, in encounter order. */
    const routeObstacles = (position, mask) => {
        const cells = [];
        let at = `${key(position.x, position.y)}|${mask}`;
        for (; parent.has(at); at = parent.get(at)) cells.push(at.split('|')[0]);
        cells.push(at.split('|')[0]); // the route's start, so its first step has a direction (⛓ PASS-3)
        const seen = [];
        const xy = (cell) => { const [x, y] = cell.split(',').map(Number); return { x, y }; };
        const ordered = cells.reverse();
        for (let i = 1; i < ordered.length; i++) {
            const to = xy(ordered[i]);
            const gate = world.entryGates ? entryGateCrossed(world, to.x, to.y, stepDir(xy(ordered[i - 1]), to)) : null;
            if (gate && !seen.includes(gate)) seen.push(gate);
            const id = world.obstacles.get(ordered[i]);
            if (id && !seen.includes(id)) seen.push(id);
        }
        return seen;
    };
    return { setsAt, maskOf, routeObstacles, capped };
}

/**
 * One path per minimal set. ⛓ When the ghost path's own set is minimal it comes
 * FIRST and verbatim (its encounter order), so a target with one route — every
 * committed preset's region, measured at W0 — extracts byte-identically to the
 * single-path form. Every other set is listed in the order its own route (the
 * label-setting walk that kept it) crosses it.
 */
function pathsToTarget(world, position, plans, routes) {
    const sets = routes.setsAt(position);
    if (sets.length === 0) return [];
    const ghostObstacles = obstaclesAlongPath(world, createState(world), plans(position));
    const ghostMask = routes.maskOf(ghostObstacles);
    // Exact antichains always hold a subset of the ghost route's set; a capped one may not.
    if (!sets.some((m) => (m & ghostMask) === m)) sets.push(ghostMask);
    const ordered = sets.includes(ghostMask) ? [ghostMask, ...sets.filter((m) => m !== ghostMask)] : sets;
    return ordered.map((mask, i) => ({
        path_id: `p${i + 1}`,
        obstacles: mask === ghostMask
            ? ghostObstacles
            : routes.routeObstacles(position, mask),
    }));
}

/** The obstacle-id items a rule obstacle's `clear_rule` names, for the block-world search. */
function clearRuleItems(rule, obstacleId, out) {
    switch (rule?.rule) {
        case 'True_': case 'False_': return out;
        case 'Has':
            if ((rule.args?.count ?? 1) > 1) {
                throw new Error(`extractPathsAndObstacles: obstacle '${obstacleId}' needs ${rule.args.count}× `
                    + `'${rule.args.item_name}' — the block-world search holds a SET inventory and cannot price a count`);
            }
            out.add(rule.args.item_name);
            return out;
        case 'And': case 'Or':
            for (const child of rule.children ?? []) clearRuleItems(child, obstacleId, out);
            return out;
        default:
            throw new Error(`extractPathsAndObstacles: obstacle '${obstacleId}' clear_rule kind `
                + `'${rule?.rule}' is not one the block-world search can price (Has/And/Or/True_/False_)`);
    }
}

/** ⛔ Refused BY NAME above this — the lattice is 2^n engine searches. */
export const BLOCK_WORLD_MAX_ITEMS = 12;
/** ⛔ Refused BY NAME above this many engine states in one search. */
export const BLOCK_WORLD_MAX_STATES = 200000;

function* subsetsOfSize(items, k, from = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = from; i <= items.length - (k - acc.length); i++) {
        acc.push(items[i]);
        yield* subsetsOfSize(items, k, i + 1, acc);
        acc.pop();
    }
}

/**
 * ⛓⛓⛓ A REGION WITH BLOCKS OR BUTTONS IS PRICED BY THE ENGINE (⚖ T1, user
 * 2026-10-21: "Engine search for block worlds"; slice maze-logic-t1t2-fix). The
 * ghost walk never asks about a block: it charged a button's HELD token (`sw_A0`,
 * derived per step while something stands on the button) as an ITEM — never
 * satisfiable in AP — and ignored both a block's own path (a rock it must be
 * pushed through) and a block that walls a corridor.
 *
 * Here, per inventory over the region's item axis (every item an obstacle's
 * clear set or rule names, minus held tokens), a BFS over the REAL `step` from
 * the entrance says which tiles the player can stand on; each target's minimal
 * inventories become its rule. AP mode: the inventory is fixed — a location
 * tile is a check and grants nothing (the world's items are emptied for the
 * search). Exit tiles are dead ends. Lattice by size; a set that already covers
 * every live target is skipped (sound: clearance is monotone in the inventory).
 * Returns `(position) → rule`.
 *
 * ⛓ T3 (the same slice, after item actions landed): an ITEM-ACTION world (an
 * `action_lib`) is priced here too. A rock with `clear_set: []` and
 * `struck_by` opens only to a strike, which the path compiler cannot see, so it
 * priced the rock as never clearable. The search steps `worldInputs` (turns +
 * uses), and the item of every action a region obstacle is `struck_by` joins
 * the axis.
 */
function blockWorldAccessRules(world) {
    const lib = world.obstacleLib ?? DEFAULT_OBSTACLES;
    const held = new Set(Object.values(world.buttonLib ?? {}).map((b) => b.holds).filter(Boolean));
    // ⛓ rules-l39: a rope's `activates` token is derived per step from its cut (`ropeTokens`), never carried —
    // like a button's held token it is not an item of the axis (a rope run's `clear_set` names it).
    for (const entry of Object.values(lib)) if (entry?.activates) held.add(entry.activates);
    const axis = new Set();
    for (const id of new Set(world.obstacles.values())) {
        const entry = lib[id];
        if (!entry) continue;
        if (entry.opened_by) axis.add(entry.opened_by);
        if ((entry.clear_set_type ?? 'combo_list') === 'rule') clearRuleItems(entry.clear_rule, id, axis);
        else for (const combo of entry.clear_set ?? []) for (const item of combo) axis.add(item);
        for (const actionId of entry.struck_by ?? []) {
            for (const item of actionItems(world.actionLib?.[actionId])) axis.add(item);
        }
    }
    // ⛓ BLOCK KINDS: the items of the actions that move or wake the world's blocks.
    if (world.blocks?.size > 0) {
        for (const actionId of blockActionIds(world)) {
            for (const item of actionItems(world.actionLib?.[actionId])) axis.add(item);
        }
    }
    // ⛓ LATCHING BUTTONS: a latch's event, carried, holds its token down from the start (an earlier visit's press).
    for (const { entry } of latchCells(world)) if (entry.latch.event) axis.add(entry.latch.event);
    const inputs = worldInputs(world);
    const items = [...axis].filter((i) => !held.has(i)).sort();
    if (items.length > BLOCK_WORLD_MAX_ITEMS) {
        throw new Error(`extractPathsAndObstacles: a block world's item axis has ${items.length} items, `
            + `over the cap ${BLOCK_WORLD_MAX_ITEMS}: ${items.join(', ')}`);
    }
    const apWorld = { ...world, items: new Map() };
    const reachUnder = (inventory) => {
        const s0 = createState(apWorld);
        s0.inventory = new Set(inventory);
        const origin = s0.player_pos;
        const seen = new Set([mazeVisitedKey(s0)]);
        const cells = new Set([`${origin.x},${origin.y}`]);
        const queue = [s0];
        for (let head = 0; head < queue.length; head++) {
            const s = queue[head];
            if (isDeadEndExit(apWorld, s.player_pos.x, s.player_pos.y, origin)) continue;
            for (const input of inputs) {
                const next = step(apWorld, s, input);
                if (!next) continue;
                const k = mazeVisitedKey(next);
                if (seen.has(k)) continue;
                seen.add(k);
                cells.add(`${next.player_pos.x},${next.player_pos.y}`);
                queue.push(next);
            }
            if (seen.size > BLOCK_WORLD_MAX_STATES) {
                throw new Error(`extractPathsAndObstacles: the block-world search under {${inventory}} `
                    + `exceeded ${BLOCK_WORLD_MAX_STATES} states`);
            }
        }
        return cells;
    };
    const targets = new Map();
    for (const exit of world.exits.values()) targets.set(`${exit.x},${exit.y}`, []);
    for (const key of world.items.keys()) targets.set(key, []);
    const full = reachUnder(items);
    const live = [...targets.keys()].filter((k) => full.has(k));
    const covered = (k, set) => targets.get(k).some((m) => m.every((i) => set.includes(i)));
    for (let k = 0; k <= items.length; k++) {
        for (const set of subsetsOfSize(items, k)) {
            if (live.every((t) => covered(t, set))) continue;
            const cells = reachUnder(set);
            for (const t of live) if (!covered(t, set) && cells.has(t)) targets.get(t).push(set);
        }
    }
    return (position) => {
        const minimal = targets.get(`${position.x},${position.y}`) ?? [];
        if (minimal.length === 0) return { rule: 'False_' };
        return makeOrRule(minimal.map((set) => makeAndRule(set.map((item) => makeHasRule(item)))));
    };
}

export function extractPathsAndObstacles(world, opts = {}) {
    const regionId = opts.regionId ?? 'maze_room';
    const plans = ghostPlansFromEntrance(world);
    const routes = minimalObstacleSets(world);
    const paths = (position) => pathsToTarget(world, position, plans, routes);
    const priced = (world.blocks?.size || world.buttons?.size || hasItemActions(world))
        ? blockWorldAccessRules(world) : null;
    const accessRule = (position) => (priced ? { access_rule: priced(position) } : {});

    // Exits are region-to-region connections; one entry per exit tile
    // in `world.exits`. Target region resolution (for multi-region
    // graphs) happens during stitching.
    const exits = [];
    for (const exit of world.exits.values()) {
        exits.push({
            id: exit.exit_id,
            position: { x: exit.x, y: exit.y },
            target_region: exit.targetRegion ?? null,
            paths: paths({ x: exit.x, y: exit.y }),
            ...accessRule({ x: exit.x, y: exit.y }),
        });
    }

    // Locations are Archipelago check slots; in v1 each item pickup
    // position is a location whose canonical item is what the generator
    // placed there.
    const locations = [];
    for (const [key, itemId] of world.items) {
        const [x, y] = key.split(',').map(Number);
        locations.push({
            id: `${itemId}_pickup`,
            position: { x, y },
            item: itemId,
            paths: paths({ x, y }),
            ...accessRule({ x, y }),
        });
    }

    return {
        region_id: regionId,
        entrance: { x: world.entrance.x, y: world.entrance.y },
        exits,
        locations,
        // Present only when the cap bit: some target's paths may omit a cheaper route.
        ...(routes.capped ? { route_sets_capped: ROUTE_SETS_PER_CELL } : {}),
    };
}

// --- apply / undo ---

export function apply(world, edit) {
    switch (edit.type) {
        case 'add_wall':
        case 'remove_wall': {
            assertInBounds(world.width, world.height, edit, edit.type);
            const idx = tileIndex(world, edit.x, edit.y);
            const prev = world.tiles[idx];
            const next = edit.type === 'add_wall' ? TILE_WALL : TILE_FLOOR;
            world.tiles[idx] = next;
            return { type: edit.type, x: edit.x, y: edit.y, prev };
        }
        default:
            throw new Error(`apply: unknown edit type ${edit.type}`);
    }
}

export function undo(world, token) {
    const idx = tileIndex(world, token.x, token.y);
    world.tiles[idx] = token.prev;
}

// --- Generator ---

const DEFAULT_PARAMS = Object.freeze({
    maxIterations: 2000,
    stallLimit: 200,
    // Gate-and-key placement. Set false to get a walls-only maze.
    placeGateAndKey: true,
    gateKeyMaxAttempts: 20,
    // Minimum number of non-entrance, non-door floor tiles that must be
    // reachable from the entrance with the door as a wall — ensures
    // there's somewhere meaningful to put the key.
    gateKeyMinBeforeDoor: 2,
});

export function floorTilesExcluding(world, exclude) {
    const out = [];
    for (let y = 0; y < world.height; y++) {
        for (let x = 0; x < world.width; x++) {
            if (getTile(world, x, y) !== TILE_FLOOR) continue;
            let skip = false;
            for (const pt of exclude) {
                if (pt.x === x && pt.y === y) { skip = true; break; }
            }
            if (skip) continue;
            out.push({ x, y });
        }
    }
    return out;
}

// Replay a plan through `step` and collect the player positions it visits.
// ⛓ Because it threads the STATE (not just the position) it replays pushes
// correctly on a block world — but it reports only where the PLAYER went; the
// block layout along the way is `step`'s to know. A plan that no longer
// applies (the world changed under it) returns null rather than a short path.
function tracePath(world, startState, plan) {
    const positions = [{ x: startState.player_pos.x, y: startState.player_pos.y }];
    let s = startState;
    for (const input of plan) {
        s = step(world, s, input);
        if (!s) return null;
        positions.push({ x: s.player_pos.x, y: s.player_pos.y });
    }
    return positions;
}

// Enumerate tiles the player can reach from startState with the
// current world and inventory. Stand-alone from bfsSolver because we
// want the full set, not a single goal-directed plan.
//
// ⛓ THE LIST IS THE REACHABLE SET, EACH TILE ONCE (C1, plan §42): on a world
// without blocks or buttons it is `reachableTileFixpoint`'s — every tile the
// player can stand on, in the discovery order of a BFS from the start under
// everything collectable — so a pick from it (pickReachableFloorTile,
// placeGateAndKey's key candidates) is UNIFORM over reachable tiles. Until C1
// the list was the projection of the full-state BFS below and repeated a tile
// once per distinct inventory it was first reached under, which weighted the
// pick; C1 changed that, and re-recorded the generated levels it moved
// (`procgen_topdown` AP_1–12 and `seedling_atlas_sphere`, with their producers,
// in the same slice). A world with blocks or buttons still gets the general
// form's list, repeats and all.
//
// ⛔ NO NODE CAP. `bfsSolver` refuses by name at `budget` expansions; this runs
// to exhaustion. The fixpoint is O(floor tiles × passes), passes ≤ distinct
// pickups + 1, once per placement — polynomial. The general form is not: it
// visits up to (floor tiles) × 2^u states for u pickups collectable without a
// gate (the maze location cliff, plan §40–§41), and its block state space is
// the same danger (see the node-count table in the arc-2 kickoff §8): nothing
// that places blocks may call this without bounding the block count first.
function reachableTiles(world, startState) {
    const width = world.width;
    return reachableTileCells(world, startState).map((cell) => ({ x: cell % width, y: Math.floor(cell / width) }));
}

/** The placer's reachable list as tile indices (`y * width + x`) — see `reachableTiles`. */
function reachableTileCells(world, startState) {
    const cells = reachableTileFixpoint(world, startState);
    if (cells !== null) return cells;
    const width = world.width;
    return reachableTilesByKey(world, startState).map((t) => t.y * width + t.x);
}

// The general form — the BFS over `step`, keyed by `mazeVisitedKey`. It is the
// only form for a world with blocks or buttons, and the REFERENCE the fixpoint
// is held to (`_testOnly_reachableTileOrders`). The queue is read by a
// head index, not `shift()`: the same FIFO order, without the O(n) shift that
// made a large frontier quadratic.
function reachableTilesByKey(world, startState) {
    const visited = new Set([mazeVisitedKey(startState)]);
    const queue = [startState];
    const out = [{ x: startState.player_pos.x, y: startState.player_pos.y }];
    for (let head = 0; head < queue.length; head++) {
        const s = queue[head];
        if (isDeadEndExit(world, s.player_pos.x, s.player_pos.y, startState.player_pos)) continue;
        for (const input of INPUTS) {
            const next = step(world, s, input);
            if (!next) continue;
            const k = mazeVisitedKey(next);
            if (visited.has(k)) continue;
            visited.add(k);
            queue.push(next);
            out.push({ x: next.player_pos.x, y: next.player_pos.y });
        }
    }
    return out;
}

/**
 * ⛓⛓⛓ THE REACHABLE SET AS A FIXPOINT (C1, plan §42) — every tile the player
 * can reach, once each, as tile indices (`y * width + x`); `null` when the world
 * needs the general form (blocks or buttons).
 *
 * A pass is a BFS over POSITIONS from the start, every obstacle judged against
 * one fixed inventory: the carried set plus every pickup an earlier pass stood
 * on. When a pass stands on a pickup the inventory lacks, the next pass runs
 * with it; the pass that adds nothing is the answer, and its discovery order is
 * the list (FIFO, the inputs in `INPUTS` order). The inventory only grows, so
 * there are at most (distinct pickups + 1) passes, each O(tiles).
 *
 * Why it is the SAME SET as the full-state BFS (`reachableTilesByKey`):
 *   · every tile it lists is reachable — the player collects the pickups in
 *     pass order, each on a route an earlier inventory already opened, and a
 *     route walked back is open again (a wall is symmetric; a cleared obstacle
 *     stays cleared, since the inventory only grows);
 *   · every reachable tile is listed — any real walk holds, at each step, a
 *     subset of the final inventory, so each of its steps is open in the last
 *     pass too.
 * Both halves need clearance to be MONOTONE in the inventory (more items never
 * close a passage). `isObstacleCleared` is, over every construct
 * `evaluateRuleAgainstInventory` knows (no rule negates; an unknown construct
 * is a constant `false`). A BUTTON is not — a token held only while standing on
 * it, or while a block rests there — and a BLOCK changes the grid, so both keep
 * the general form.
 */
function reachableTileFixpoint(world, startState) {
    if (startState.blocks !== undefined) return null;
    if (world.buttons?.size) return null;
    const { width, height } = world;
    const cells = width * height;
    // A Map key `step` would read (`posKey`) → its cell; -1 when no step ever
    // reads it (off the grid, or not spelled the way posKey spells it).
    const cellOf = (key) => {
        const comma = key.indexOf(',');
        const x = Number(key.slice(0, comma));
        const y = Number(key.slice(comma + 1));
        if (!(x >= 0 && x < width && y >= 0 && y < height) || posKey(x, y) !== key) return -1;
        return y * width + x;
    };
    // `step` adds a TRUTHY id on arrival; anything else changes nothing.
    const pickupAt = new Array(cells).fill(undefined);
    for (const [key, itemId] of world.items) {
        const cell = cellOf(key);
        if (cell >= 0 && itemId) pickupAt[cell] = itemId;
    }
    const obstacleAt = new Array(cells).fill(undefined);
    for (const [key, obstacleId] of world.obstacles) {
        const cell = cellOf(key);
        if (cell >= 0) obstacleAt[cell] = obstacleId;
    }
    const inventory = new Set(startState.inventory);
    const start = startState.player_pos.y * width + startState.player_pos.x;
    for (;;) {
        // `isObstacleCleared` is a function of (obstacle, inventory), and the
        // inventory is fixed for the pass: one answer per obstacle per pass.
        const clearances = new Map();
        const cleared = (obstacleId) => {
            let answer = clearances.get(obstacleId);
            if (answer === undefined) {
                answer = isObstacleCleared(obstacleId, inventory, world.obstacleLib);
                clearances.set(obstacleId, answer);
            }
            return answer;
        };
        const seen = new Uint8Array(cells);
        seen[start] = 1;
        const order = [start];
        const found = [];
        for (let head = 0; head < order.length; head++) {
            const cell = order[head];
            const x = cell % width;
            const y = (cell - x) / width;
            if (cell !== start && getExitAt(world, x, y)) continue; // a dead end (isDeadEndExit)
            for (const input of INPUTS) {
                const { dx, dy } = DELTAS[input];
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
                const next = ny * width + nx;
                if (seen[next] || world.tiles[next] !== TILE_FLOOR) continue;
                const obstacleId = obstacleAt[next];
                if (obstacleId && !cleared(obstacleId)) continue;
                seen[next] = 1;
                order.push(next);
                const itemId = pickupAt[next];
                // A pickup ON a dead-end exit is collected where the walk
                // ends: nothing it opens is reachable with it (the general
                // form's state stops there too).
                if (itemId && !inventory.has(itemId) && !getExitAt(world, nx, ny)) found.push(itemId);
            }
        }
        if (found.length === 0) return order;
        for (const itemId of found) inventory.add(itemId);
    }
}

/**
 * ⛔ TEST ONLY — the placer's reachable list and its references, as tile
 * indices: `fixpoint` (null when the world needs the general form), `byKey`
 * (the general form's list, a tile once per inventory it was reached under) and
 * `placer` (what `pickReachableFloorTile` draws over).
 */
export function _testOnly_reachableTileOrders(world, startState) {
    const width = world.width;
    return {
        fixpoint: reachableTileFixpoint(world, startState),
        byKey: reachableTilesByKey(world, startState).map((t) => t.y * width + t.x),
        placer: reachableTileCells(world, startState),
    };
}
// Floor-only flood fill from the entrance: walls block, obstacles are
// transparent, exit tiles are reached but not passed (isDeadEndExit). This
// matches what extractPathsAndObstacles consumes
// (ghostStep semantics) — a target tile in this set is guaranteed to
// have a non-empty path in the extracted rules. Used as the wall-
// generator's feasibility predicate so no wall can isolate a target
// from the entrance.
export function floorReachableSet(world) {
    const visited = new Set([posKey(world.entrance.x, world.entrance.y)]);
    const queue = [{ x: world.entrance.x, y: world.entrance.y }];
    while (queue.length > 0) {
        const p = queue.shift();
        if (isDeadEndExit(world, p.x, p.y, world.entrance)) continue;
        for (const input of INPUTS) {
            const d = DELTAS[input];
            const nx = p.x + d.dx;
            const ny = p.y + d.dy;
            if (!isFloor(world, nx, ny)) continue;
            if (entryRefused(world, nx, ny, input)) continue; // ⛓ PASS-3: ghostStep's semantics, which this promises
            const k = posKey(nx, ny);
            if (visited.has(k)) continue;
            visited.add(k);
            queue.push({ x: nx, y: ny });
        }
    }
    return visited;
}

// Feasibility predicate for the wall generator: every exit AND every
// item must be floor-connected to the entrance.
//
// "All exits" is load-bearing because the surrounding pipeline can
// strip exits after generation (procgenPipelineEngine.wallOffUnusedExits
// drops exits whose target neighbor cell never got built). If the
// generator only required *any* exit reachable, walls would freely
// isolate exits while another stayed reachable — and a later strip of
// the still-reachable one would leave the surviving exit with no path,
// compiling to a False_ access rule.
//
// "All items" is defense-in-depth: items are placed after the wall
// generator runs (placeFromItems on a then-stable wall layout), so
// world.items is empty during generateMaze and this branch is a no-op
// at the current call sites. Keeping items in the contract makes the
// helper safe to reuse if a future caller mutates walls after items
// land.
export function allTargetsReachable(world) {
    const reachable = floorReachableSet(world);
    for (const e of world.exits.values()) {
        if (!reachable.has(posKey(e.x, e.y))) return false;
    }
    for (const k of world.items.keys()) {
        if (!reachable.has(k)) return false;
    }
    return true;
}

function placeGateAndKey(world, rng, params, { door_id = 'door_red', key_id = 'key_red' } = {}) {
    // v1 gate-and-key targets a single exit. For multi-exit worlds we
    // pick the default (first-inserted) exit; the cut-vertex check
    // still demands the door blocks every route to it. Generalising
    // across all exits simultaneously is a growth path tied to
    // multi-exit grid growth.
    const targetExit = getDefaultExit(world);
    if (!targetExit) return { placed: false, reason: 'no_exit' };
    const pathResult = reach(world, bfsSolver, createState(world),
        (s) => s.player_pos.x === targetExit.x && s.player_pos.y === targetExit.y);
    if (!pathResult.ok) return { placed: false, reason: 'no_path' };
    const pathPositions = tracePath(world, createState(world), pathResult.plan);
    if (!pathPositions || pathPositions.length < 3) {
        return { placed: false, reason: 'path_too_short' };
    }
    // Door candidates: path positions strictly between entrance and exit.
    const doorCandidates = pathPositions.slice(1, -1);

    for (let attempt = 0; attempt < params.gateKeyMaxAttempts; attempt++) {
        const doorPos = doorCandidates[Math.floor(rng.next() * doorCandidates.length)];
        setObstacle(world, doorPos.x, doorPos.y, door_id);

        // With empty inventory the door acts as a wall, so `reachableTiles`
        // returns exactly the pre-door region — each tile once (since C1), so
        // the key's draw below is uniform over it.
        const beforeDoor = reachableTiles(world, createState(world));

        // Door must be a *cut vertex* — a position that every entrance→
        // exit route passes through. If the exit is still reachable with
        // the door as a wall, the door is bypassable and we retry.
        const exitBypassable = beforeDoor.some(
            (p) => p.x === targetExit.x && p.y === targetExit.y,
        );
        if (exitBypassable) {
            clearObstacle(world, doorPos.x, doorPos.y);
            continue;
        }

        // ⛔ Not a tile that already holds an item or an exit: `setItem` would
        // overwrite a placed item (an earlier pair's key — a location silently
        // lost; PM0's finding, fixed at C1, plan §42) or put a pickup on an exit.
        const keyCandidates = beforeDoor.filter((p) =>
            !(p.x === world.entrance.x && p.y === world.entrance.y)
            && !(p.x === doorPos.x && p.y === doorPos.y)
            && !getItem(world, p.x, p.y)
            && !isExit(world, p.x, p.y),
        );
        if (keyCandidates.length < params.gateKeyMinBeforeDoor) {
            clearObstacle(world, doorPos.x, doorPos.y);
            continue;
        }

        const keyPos = keyCandidates[Math.floor(rng.next() * keyCandidates.length)];
        setItem(world, keyPos.x, keyPos.y, key_id);

        // Sanity check: exit reachable when the player has the key.
        const final = reach(world, bfsSolver, createState(world), reachedExit);
        if (!final.ok) {
            clearObstacle(world, doorPos.x, doorPos.y);
            clearItem(world, keyPos.x, keyPos.y);
            continue;
        }

        return { placed: true, doorPos, keyPos };
    }

    return { placed: false, reason: 'no_suitable_placement' };
}

// Reset every non-entrance, non-exit tile to floor. Used by the
// fallback path when a backend produces an unreachable layout.
function resetTilesToFloor(world) {
    for (let i = 0; i < world.tiles.length; i++) {
        world.tiles[i] = TILE_FLOOR;
    }
}

export function generateMaze(config) {
    const width = config.width;
    const height = config.height;
    const params = { ...DEFAULT_PARAMS, ...(config.params ?? {}) };
    const rng = createRng(config.seed ?? 1);

    // Resolve biome up-front so an unknown id throws before world setup.
    const { id: biomeId, biome, params: biomeParams } = resolveBiome(config.biome);
    const backend = getBackend(biome.backend);
    if (!backend) {
        throw new Error(`generateMaze: biome '${biomeId}' references unknown backend '${biome.backend}'`);
    }
    const mergedBackendParams = { ...params, ...biomeParams };

    const world = createWorld(width, height, {
        entrance: config.entrance,
        exits: config.exits,
        // Legacy single-exit shorthand still accepted by createWorld.
        exit: config.exit,
    });

    // 0-exit terminal regions (top-down may produce these for source
    // regions that only have a back-edge). There's no exit to reach,
    // so skip the wall-generation loop and return a trivial walls-only
    // region; the caller adds back-exits afterward.
    if (world.exits.size === 0) {
        return {
            world,
            stats: {
                biome: biomeId,
                backend: biome.backend,
                usedFallback: false,
                iterations: 0,
                accepted: 0,
                rejected: 0,
                rejectedFeasibility: 0,
                stalled: false,
                shortestPath: null,
                gateKeyPlaced: false,
                gateKeyReason: 'no_exit',
                doorPos: null,
                keyPos: null,
            },
        };
    }

    if (!allTargetsReachable(world)) {
        throw new Error('generateMaze: entrance and exit not connected in empty room');
    }

    let backendStats = backend.run(world, mergedBackendParams, rng);
    let usedFallback = false;

    // Apply listed post-processors in order (braid, pruneDeadEnds,
    // etc.). Each post-processor's params come from the biome entry;
    // none of them are configurable from generateMaze's caller.
    for (const pp of biome.postProcessors ?? []) {
        const fn = getPostProcessor(pp.id);
        if (!fn) {
            throw new Error(`generateMaze: biome '${biomeId}' references unknown post-processor '${pp.id}'`);
        }
        fn(world, pp.params ?? {}, rng);
    }

    // Validation safety net. Tree-based backends are connected by
    // construction and `random_walls` rejects any wall that breaks
    // feasibility, so this should never trip in practice — but a
    // backend with a bug shouldn't be able to ship an unsolvable
    // region. Reset and re-run with the classic backend.
    if (!allTargetsReachable(world)) {
        // eslint-disable-next-line no-console
        console.warn(`mazeRoom: biome '${biomeId}' produced unreachable layout, falling back to random_walls`);
        resetTilesToFloor(world);
        const classic = getBackend('random_walls');
        backendStats = classic.run(world, mergedBackendParams, rng);
        usedFallback = true;
    }

    const gateKeyResult = params.placeGateAndKey
        ? placeGateAndKey(world, rng, params)
        : { placed: false, reason: 'disabled' };

    const finalReach = reach(world, bfsSolver, createState(world), reachedExit);
    const stats = {
        biome: biomeId,
        backend: biome.backend,
        usedFallback,
        iterations: backendStats.iterations,
        accepted: backendStats.accepted,
        rejected: backendStats.rejectedFeasibility ?? 0,
        rejectedFeasibility: backendStats.rejectedFeasibility ?? 0,
        stalled: backendStats.stalled ?? false,
        shortestPath: finalReach.ok ? finalReach.steps : null,
        gateKeyPlaced: gateKeyResult.placed,
        gateKeyReason: gateKeyResult.reason ?? null,
        doorPos: gateKeyResult.doorPos ?? null,
        keyPos: gateKeyResult.keyPos ?? null,
    };

    return { world, stats };
}

// --- Substrate adapter ---
//
// Three pipeline-agnostic functions — generateRegionCore,
// placeFromItems, and extractPathsAndObstacles (already defined
// above) — compose into the full substrate-adapter contract. See
// docs/json/developer/procgen/substrate-registry.md.
//
// v1 scope:
//   - Exactly one entrance (or none for start regions).
//   - Multi-exit: caller may specify spec.side (random tile on that
//     side) or omit it (substrate picks via clockwise wall
//     assignment, starting from east).
//   - Auto-grow: if not all exits can be placed at the input size
//     (entrance + exits exceed perimeter capacity), the substrate
//     grows the region and retries up to a small budget.
//   - Colored key+door pairs via placeGateAndKey; other items
//     placed on random reachable tiles; other obstacles left
//     unplaced and reported back to the caller.

// Side constants, auto-grow knobs, perimeter helpers, exit-tile
// assignment, and the start-region entrance helper now live in
// shared/procgen/spatialPrimitives.js. They're imported at the top
// of this file.

/**
 * Is (x, y) the last free tile beside a way out? Then a locked check there shuts it: a player who arrives on that
 * exit without the item can't step off and on again to leave. A tile is free when it is floor, no way out itself and
 * holds no obstacle. The entrance counts as a way out because the way back becomes an exit on that tile only after
 * the placement (`insertBackExit`). The placer can't tell a start room, which gets none, so a check may move there too.
 */
function shutsWayOut(world, x, y) {
    const wayOut = (cx, cy) => isExit(world, cx, cy) || isEntrance(world, cx, cy);
    const beside = (cx, cy) => INPUTS.map((input) => [cx + DELTAS[input].dx, cy + DELTAS[input].dy]);
    return beside(x, y).some(([ex, ey]) => wayOut(ex, ey) && !beside(ex, ey).some(([nx, ny]) => (
        !(nx === x && ny === y) && isFloor(world, nx, ny) && !wayOut(nx, ny) && !getObstacle(world, nx, ny))));
}

/**
 * One draw over the free reachable tiles. A `locked` check (`placeFromRules`' second placement) whose drawn tile would shut a way out (`shutsWayOut`) goes
 * to the next tile in the same list that shuts none, from the end on to the start; when every tile shuts one it stays.
 */
function pickReachableFloorTile(world, rng, excluded, { locked = false } = {}) {
    const width = world.width;
    // ⛓ The reachable list as tile indices, in discovery order (see
    // `reachableTiles`): each reachable tile once, so the ONE draw below is
    // uniform over the reachable candidates (since C1; before it the list
    // repeated a tile once per inventory, and the draw weighted it).
    const order = reachableTileCells(world, createState(world));
    const excludedKeys = new Set(excluded.map((p) => `${p.x},${p.y}`));
    // The candidate test is a property of the TILE, asked once per tile.
    const verdicts = new Map();
    const isCandidate = (cell) => {
        let verdict = verdicts.get(cell);
        if (verdict === undefined) {
            const x = cell % width;
            const y = (cell - x) / width;
            verdict = !(x === world.entrance.x && y === world.entrance.y)
                && !isExit(world, x, y)
                && !excludedKeys.has(`${x},${y}`)
                && !getItem(world, x, y)
                && !getObstacle(world, x, y);
            verdicts.set(cell, verdict);
        }
        return verdict;
    };
    let count = 0;
    for (const cell of order) if (isCandidate(cell)) count++;
    if (count === 0) return null;
    let pick = Math.floor(rng.next() * count);
    const tileOf = (cell) => ({ x: cell % width, y: Math.floor(cell / width) });
    const drawn = order.findIndex((cell) => isCandidate(cell) && pick-- === 0);
    const tile = tileOf(order[drawn]);
    if (!locked || !shutsWayOut(world, tile.x, tile.y)) return tile;
    for (let i = 1; i < order.length; i++) {
        const cell = order[(drawn + i) % order.length];
        const next = tileOf(cell);
        if (isCandidate(cell) && !shutsWayOut(world, next.x, next.y)) return next;
    }
    return tile;
}

// Single-key gate pairs the placer tries to realise via the cut-vertex
// gate-and-key flow. Derived from the obstacle library at call time so
// new colors (or non-color metaphors like gem/barrier, skeleton/padlock)
// are picked up automatically — extend itemLib/obstacleLib and the
// substrate auto-discovers the pair. Order follows obstacleLib insertion
// order, which is deterministic for frozen library objects.
//
// "Single-key gate" means clear_set is exactly [[<one_item>]] — one
// combo, one item. Multi-key gates (clear_set: [[a, b]]) are out of
// scope here; those are handled by the logic-gate obstacle path
// (placeFromRules) which is already fully rule-driven.
export function deriveSingleKeyGatePairs(obstacleLib) {
    const pairs = [];
    for (const [door_id, entry] of Object.entries(obstacleLib)) {
        if (!entry || entry.clear_set_type !== 'combo_list') continue;
        const cs = entry.clear_set;
        if (!Array.isArray(cs) || cs.length !== 1) continue;
        if (!Array.isArray(cs[0]) || cs[0].length !== 1) continue;
        pairs.push({ key_id: cs[0][0], door_id });
    }
    return pairs;
}

/**
 * Substrate adapter — core.
 *
 * Produces an empty-but-valid walls-only maze honoring the given
 * entrance and single exit side. No items or obstacles placed; that
 * is the placer's job.
 *
 * Input:
 *   {
 *     region_id,
 *     size: { width, height },
 *     entrances: []                    // start region (substrate
 *                                      //   picks middle tile), OR
 *                [{ side, tile }],     // child region
 *     exits: [{ side }],               // single exit in v1
 *     item_lib, obstacle_lib,
 *     rng,
 *     params,                          // maze-specific knobs
 *   }
 *
 * Output:
 *   {
 *     world,                           // walls-only, libs threaded
 *     exits_placed: [{ side, tile_position }],
 *     entrance_tile,                   // what the substrate resolved
 *     wall_stats,                      // from generateMaze
 *   }
 */
export function generateRegionCore(input) {
    const {
        region_id,
        size,
        entrances = [],
        exits = [],
        item_lib = DEFAULT_ITEMS,
        obstacle_lib = DEFAULT_OBSTACLES,
        rng,
        params = {},
        // Per-region biome selection. Shape: { id, paramsOverride? }.
        // null/undefined → DEFAULT_BIOME_ID via resolveBiome inside
        // generateMaze. Round-tripped through preset_sidecars.
        biome = null,
    } = input;

    if (!region_id) throw new Error('generateRegionCore: region_id required');
    if (!size || !size.width || !size.height) throw new Error('generateRegionCore: size.{width,height} required');
    if (!rng || typeof rng.next !== 'function') throw new Error('generateRegionCore: rng required');
    if (entrances.length > 1) throw new Error('generateRegionCore v1: at most one entrance supported');
    // 0 exits is legal — a "terminal" region in the source rules.json
    // has no outgoing edges; the caller may add a back-exit after the
    // fact (top-down driver does this). The substrate produces a
    // walls-only region with just the entrance tile in that case.

    // Resolve entrance tile (independent of size growth — the same
    // tile coords stay valid across the auto-grow attempts).
    let entrance_tile;
    if (entrances.length === 0) {
        entrance_tile = entranceTileForStartRegion(size);
    } else {
        const ent = entrances[0];
        if (!ent.tile) {
            throw new Error('generateRegionCore: entrance tile required for non-start region');
        }
        entrance_tile = ent.tile;
    }

    // Default exit_id: 'exit' for the single-exit case (preserves the
    // legacy id and keeps already-serialized rules.json files
    // round-tripping); 'exit_<i>' otherwise.
    const defaultExitId = (i) => exits.length === 1 ? 'exit' : `exit_${i}`;

    // Auto-grow loop: try to assign all exit tiles at the current
    // size; if assignment fails (exits ran out of perimeter slots),
    // grow the region uniformly and retry.
    let currentSize = { width: size.width, height: size.height };
    let resolvedExits = null;
    let growAttempts = 0; // # of failed assignments, == # of times the size grew.
    for (let attempt = 0; attempt <= REGION_GROW_MAX_ATTEMPTS; attempt++) {
        resolvedExits = tryAssignExitTiles(currentSize, exits, entrance_tile, rng, defaultExitId);
        if (resolvedExits) break;
        if (attempt === REGION_GROW_MAX_ATTEMPTS) {
            throw new Error(
                `generateRegionCore: cannot place ${exits.length} exit(s) in `
                + `${size.width}x${size.height} after ${REGION_GROW_MAX_ATTEMPTS} `
                + `grow attempts (final ${currentSize.width}x${currentSize.height})`,
            );
        }
        currentSize = {
            width: currentSize.width + REGION_GROW_STEP,
            height: currentSize.height + REGION_GROW_STEP,
        };
        growAttempts += 1;
    }

    const mazeSeed = Math.floor(rng.next() * 0x7fffffff);
    const { world, stats: wall_stats } = generateMaze({
        width: currentSize.width,
        height: currentSize.height,
        seed: mazeSeed,
        entrance: entrance_tile,
        exits: resolvedExits,
        biome,
        params: { ...params, placeGateAndKey: false },
    });

    // Thread caller-supplied libs onto the world so step() and
    // extractPathsAndObstacles consult the right clear_sets.
    world.itemLib = item_lib;
    world.obstacleLib = obstacle_lib;

    // Stamp the resolved biome on the world so serializeMazeWorld can
    // emit it into the sidecar without the caller having to thread it
    // through separately. wall_stats.biome is the resolved id (i.e.
    // DEFAULT_BIOME_ID when input was null).
    world.biome = {
        id: wall_stats.biome,
        ...(biome?.paramsOverride ? { paramsOverride: biome.paramsOverride } : {}),
    };

    return {
        world,
        exits_placed: resolvedExits.map((e) => ({
            exit_id: e.exit_id,
            side: e.side,
            tile_position: { x: e.x, y: e.y },
        })),
        entrance_tile,
        size_used: { width: currentSize.width, height: currentSize.height },
        wall_stats,
        biome: world.biome,
        // Per-region auto-grow telemetry. Surfaced through the
        // top-down driver and into procgen_metadata so the procgen
        // stats panel can show which regions had their initial size
        // under-provisioned by topDownRegionSize. Used to tune the
        // formula's slack constants.
        grow_telemetry: {
            requested_size: { width: size.width, height: size.height },
            final_size: { width: currentSize.width, height: currentSize.height },
            grow_attempts: growAttempts,
        },
    };
}

// tryAssignExitTiles now lives in shared/procgen/spatialPrimitives.js.
// generateRegionCore (above) imports it from there.

/**
 * Substrate adapter — item-driven placement.
 *
 * Places the requested concrete items and obstacles into an existing
 * `world` produced by generateRegionCore. The caller decides whether
 * obstacles are appropriate for this region (e.g. start regions pass
 * `obstacles_to_place: []`); placeFromItems always attempts to place
 * everything it is given.
 *
 * Input:
 *   world,
 *   {
 *     items_to_place: [item_id, ...],
 *     obstacles_to_place: [obstacle_id, ...],
 *     arrival_inventory: Set<item_id>,    // accepted, v1-unused
 *     rng,
 *     params,                             // gateKey* knobs
 *   }
 *
 * Output:
 *   { placed_items, placed_obstacles }
 *
 * Unplaced items/obstacles are reported by omission; the caller can
 * compute the diff against its inputs.
 */
export function placeFromItems(world, input = {}) {
    const {
        items_to_place = [],
        obstacles_to_place = [],
        arrival_inventory: _arrival_inventory = new Set(),
        rng,
        params = {},
    } = input;

    if (!world) throw new Error('placeFromItems: world required');
    if (!rng || typeof rng.next !== 'function') throw new Error('placeFromItems: rng required');

    const placed_items = [];
    const placed_obstacles = [];
    const remaining_items = [...items_to_place];
    const remaining_obstacles = [...obstacles_to_place];

    const pgParams = {
        gateKeyMaxAttempts: params.gateKeyMaxAttempts ?? 20,
        gateKeyMinBeforeDoor: params.gateKeyMinBeforeDoor ?? 2,
    };

    // Try to place one key-and-door pair per single-key gate that has
    // both sides of the pair in the inputs. Pairs are derived from the
    // obstacle library, so any colored or metaphorical key/door entries
    // present in world.obstacleLib are picked up.
    for (const { key_id, door_id } of deriveSingleKeyGatePairs(world.obstacleLib)) {
        if (!remaining_obstacles.includes(door_id) || !remaining_items.includes(key_id)) continue;
        const result = placeGateAndKey(world, rng, pgParams, { key_id, door_id });
        if (!result.placed) continue;
        placed_obstacles.push({ obstacle_id: door_id, position: result.doorPos });
        placed_items.push({ item_id: key_id, position: result.keyPos });
        remaining_obstacles.splice(remaining_obstacles.indexOf(door_id), 1);
        remaining_items.splice(remaining_items.indexOf(key_id), 1);
    }

    // Remaining items land on random reachable floor tiles.
    for (const item_id of remaining_items) {
        const excluded = [
            ...placed_items.map((p) => p.position),
            ...placed_obstacles.map((p) => p.position),
        ];
        const tile = pickReachableFloorTile(world, rng, excluded);
        if (!tile) break;
        setItem(world, tile.x, tile.y, item_id);
        placed_items.push({ item_id, position: tile });
    }

    // Remaining obstacles go unplaced in v1. The caller reclaims
    // them by diffing inputs against output.
    return { placed_items, placed_obstacles };
}

/**
 * Substrate adapter — rule-driven placement.
 *
 * Top-down mode. Realises a pre-specified rule set as geometry by
 * placing logic_gate tiles directly on target tiles — on the exit
 * tile for each exit rule, on the item-pickup tile for each location
 * rule. Simple, no cut-vertex search, no gate merging; see
 * substrate-pipeline-architecture.md §"Logic-gate obstacle" for the
 * rationale.
 *
 * Each placed gate becomes a per-instance obstacle entry in the
 * world's `obstacleLib` with a unique id (`logic_gate_<N>`) and its
 * own `clear_rule`. The compiler and runtime don't need special
 * handling beyond the `clear_set_type: 'rule'` dispatch already in
 * place.
 *
 * Input:
 *   world,
 *   {
 *     exit_rules:      { [exit_id]:     <Rule Builder rule> },
 *     location_rules:  { [location_id]: <Rule Builder rule> },
 *     item_placements: [ { item_id, location_id } ],
 *     rng,
 *     params,
 *   }
 *
 * Output:
 *   { placed_logic_gates, placed_items, placed_locations }
 *
 * v1 scope:
 *   - Exactly one exit per region — at most one entry in exit_rules.
 *   - A location rule places a gate on the same tile as the location's
 *     item, so the gate clearance also gates item pickup.
 *   - item_placements entries with no matching location_rule land on
 *     a random reachable tile with no gate.
 *
 * The **gate-of-arrival exception** from the architecture doc is a
 * no-op in v1: `step()` only checks the target tile of a move, never
 * the source, so a player placed on a gate tile (via createState or
 * the future playback dispatcher's region-transition) is allowed to
 * be there and can always step off. The exception becomes
 * load-bearing once back-traversal / bidirectional exits land —
 * re-entering the same gate then has to be a normal gated step
 * again, and `State` will need a "gates I've arrived on and not
 * stepped off" set. Deferred until that work.
 */
export function placeFromRules(world, input = {}) {
    const { location_rules = {}, item_placements = [], rng } = input;
    if (!world || typeof rng?.next !== 'function') return placeOnce(world, input);
    // ⛓ Placed plainly first. Only when every check fits and a locked one shuts a way out (`shutsWayOut`) is the room placed
    // again: the same walls, the same numbers, `keepOpen`. So every other room, every try that doesn't fit and every later
    // draw stay as they were (⚖ the maintainer 2026-12-22).
    const { obstacleLib } = world;
    const items = new Map(world.items);
    const obstacles = new Map(world.obstacles);
    const drawn = [];
    const recorded = { next: () => { drawn.push(rng.next()); return drawn.at(-1); } };
    const plain = placeOnce(world, { ...input, rng: recorded });
    const wanted = new Set([...Object.keys(location_rules), ...item_placements.map((p) => p.location_id)]).size;
    if (plain.placed_locations.length < wanted) return plain;
    if (!plain.placed_logic_gates.some((g) => g.location_id && shutsWayOut(world, g.position.x, g.position.y))) return plain;
    const asPlaced = { items: world.items, obstacles: world.obstacles, obstacleLib: world.obstacleLib };
    Object.assign(world, { items, obstacles, obstacleLib }); // all that `placeOnce` writes
    // ⛓ The replay can't run out: a check draws at most one number for its tile and one for its gate (a concept gate's, which
    // hangs on its rule alone), and a check without a tile draws none. A draw added to `placeOnce` that breaks this throws.
    let i = 0;
    const replayed = { next: () => { if (i === drawn.length) throw new Error('placeFromRules: the second placement drew more numbers than the first'); return drawn[i++]; } };
    const open = placeOnce(world, { ...input, rng: replayed }, { keepOpen: true });
    if (open.placed_locations.length === wanted) return open;
    Object.assign(world, asPlaced); // a shut way out rather than a lost check
    return plain;
}

/** One placement of `placeFromRules`; with `keepOpen`, locked checks keep off a way out's last free tile. */
function placeOnce(world, input, { keepOpen = false } = {}) {
    const {
        exit_rules = {},
        location_rules = {},
        item_placements = [],
        rng,
        params = {},
    } = input;

    if (!world) throw new Error('placeFromRules: world required');
    if (!rng || typeof rng.next !== 'function') throw new Error('placeFromRules: rng required');

    // Copy the obstacleLib so per-instance gate entries added here
    // don't leak into other regions sharing the same reference.
    world.obstacleLib = { ...world.obstacleLib };

    const logicGateBase = world.obstacleLib.logic_gate ?? {
        name: 'Logic Gate',
        clear_set_type: 'rule',
        color: '#b06eb8',
        display: { mode: 'tree' },
    };

    let gateCounter = 0;
    const newGateId = () => `logic_gate_${gateCounter++}`;
    // ⛓ CONCEPT LIBRARY T1 — a rule EXACTLY one of the world's concepts needs
    // (`params.concepts`, `mazeConcepts.conceptGateFor`) is registered as that
    // concept's gate (`guardian_gate_<n>`), a skin over the SAME rule gate. An
    // empty or absent list returns null with no draw: today's `logic_gate_<n>`.
    const registerGate = (rule) => {
        const skin = conceptGateFor(rule, {
            offered: params?.concepts, rng, n: gateCounter, logicGateBase,
        });
        if (skin) {
            gateCounter++;
            world.obstacleLib[skin.id] = skin.def;
            return skin.id;
        }
        const gate_id = newGateId();
        world.obstacleLib[gate_id] = {
            ...logicGateBase,
            id: gate_id,
            clear_set_type: 'rule',
            clear_rule: rule,
        };
        return gate_id;
    };

    const placed_logic_gates = [];
    const placed_items = [];
    const placed_locations = [];

    // §6: a logic gate whose rule is just `True_` would never block
    // anything — placing it is pure visual noise. Skip those.
    const isTrueRule = (rule) => rule?.rule === 'True_';

    // Exit rules: gate each exit tile by exit_id. Each exit_rules
    // entry must reference an exit_id that's already in world.exits.
    for (const [exit_id, rule] of Object.entries(exit_rules)) {
        const exit = world.exits.get(exit_id);
        if (!exit) {
            throw new Error(`placeFromRules: exit_rules references unknown exit_id '${exit_id}'`);
        }
        if (isTrueRule(rule)) continue; // §6 — no gate needed
        const gate_id = registerGate(rule);
        setObstacle(world, exit.x, exit.y, gate_id);
        placed_logic_gates.push({
            gate_id,
            exit_id,
            position: { x: exit.x, y: exit.y },
            clear_rule: rule,
        });
    }

    // Location rules: pick a reachable floor tile per location, place
    // the mapped item there, and put a gate on the same tile.
    const itemByLocation = Object.fromEntries(
        item_placements.map((p) => [p.location_id, p.item_id]),
    );
    const placedLocationIds = new Set();
    for (const [location_id, rule] of Object.entries(location_rules)) {
        const excluded = [
            ...placed_logic_gates.map((g) => g.position),
            ...placed_items.map((p) => p.position),
        ];
        const tile = pickReachableFloorTile(world, rng, excluded, { locked: keepOpen && !isTrueRule(rule) });
        if (!tile) continue;

        const item_id = itemByLocation[location_id];
        if (item_id) {
            setItem(world, tile.x, tile.y, item_id);
            placed_items.push({ item_id, location_id, position: tile });
        }
        if (isTrueRule(rule)) {
            // §6 — record the location placement but skip the gate.
            placed_locations.push({ location_id, position: tile });
            placedLocationIds.add(location_id);
            continue;
        }
        const gate_id = registerGate(rule);
        setObstacle(world, tile.x, tile.y, gate_id);
        placed_logic_gates.push({
            gate_id,
            location_id,
            position: tile,
            clear_rule: rule,
        });
        placed_locations.push({ location_id, position: tile });
        placedLocationIds.add(location_id);
    }

    // Rule-less item placements land on a random reachable tile, no
    // gate. These locations are reachable via the region's ordinary
    // paths-and-obstacles extraction (no placed obstacle → empty path).
    for (const { item_id, location_id } of item_placements) {
        if (placedLocationIds.has(location_id)) continue;
        const excluded = [
            ...placed_logic_gates.map((g) => g.position),
            ...placed_items.map((p) => p.position),
        ];
        const tile = pickReachableFloorTile(world, rng, excluded);
        if (!tile) continue;
        setItem(world, tile.x, tile.y, item_id);
        placed_items.push({ item_id, location_id, position: tile });
        placed_locations.push({ location_id, position: tile });
        placedLocationIds.add(location_id);
    }

    return { placed_logic_gates, placed_items, placed_locations };
}

/**
 * mazeRoom/procgenMaze — THE MAZE BINDINGS: the second substrate on the
 * procgen loop.
 *
 * CONSTRUCTIVE-MODE arc, slice 2 (the constructive-mode kickoff
 * §3.2). ⚖ Ruling 3: *"maze first, as the SECOND SUBSTRATE ON THE
 * ONE LOOP"* — ⛔ not a maze-local re-implementation of it. This file is the
 * mirror of `seedlingDemo/procgenSeedling.js`: `procgenCore/levelGenerator.js`
 * imports nothing, and this file imports everything the maze needs and hands
 * the loop the three injected pieces — LEVEL MODEL, ORACLE, PALETTE.
 *
 * ⛓ THE PoC ARC'S §1.7 PROVISION IS WHAT THIS SPENDS: *"when a second
 * substrate exists and can argue about the interface, the core moves and the
 * bindings stay."* What the argument produced is in the as-built; the one
 * contract change it forced was `VERDICT` (declared in `levelGenerator.js`
 * since this slice, because two oracles must return the same word and the maze
 * may not import Seedling's file). Everything else in the seam was written
 * against without a change, including the anchor's `{tx, ty}` spelling — see
 * `anchorsFor` below.
 *
 * ── ⛔⛔ THE MAZE WORLD IS **MUTABLE**, AND THE LOOP'S REVERT IS "KEEP THE
 *    OLD RECORD" ────────────────────────────────────────────────────────
 *
 * ⚖ Kickoff §5's live trap, and it is the whole reason `place` is written the
 * way it is. `levelGenerator` has no undo: a rejected candidate is discarded by
 * dropping the reference, and the accepted record is only ever reassigned. A
 * Seedling record is FROZEN, so that is free. A maze world is an `Int8Array`
 * and four `Map`s, so a `place` that wrote in place would leave every REVERTED
 * candidate standing in the world the loop believes it reverted — a defect that
 * shows as *"the generator kept things it says it did not"* three levels
 * downstream. ⇒ **`place` CLONES FIRST AND RETURNS A NEW WORLD**, and the test
 * drives it (`place` twice from one record ⇒ the record is unchanged and the
 * two results are equal).
 *
 * ── WHAT THE MODEL OWES THE LOOP ──────────────────────────────────────
 *
 *   `skeleton()`      the open room + its goal exit — the control that must
 *                     solve before any template is drawn
 *   `anchorsFor(...)` up to `limit` LEGAL anchors, in one seeded shuffle's
 *                     order, or `[]` when the room has no room for that shape
 *   `refusalAt(...)`  WHY one named cell is refused, in the model's own words,
 *                     or `null`. `legalAt` is DERIVED from it, so the loop's
 *                     silent boolean and a page's sentence are one adjudication
 *   `place(...)`      tiles, obstacles and items written TOGETHER (⚖ §1.2's
 *                     atomic placement), returning a NEW world
 *
 * ── ⚠ REGISTER-ON-IMPORT (⚖ kickoff §5) ──────────────────────────────
 *
 * Importing `mazeRoomEngine.js` pulls in `./mazeAlgorithms/index.js` for its
 * side effect (the six wall backends register themselves). Harmless — ES
 * modules load once — but named here because a page that ALSO imports a
 * backend directly gets that registration, and two copies of one backend file
 * would be a duplicate-id throw rather than a silent second entry.
 *
 * ⛔ NO NODE IMPORTS: this module is on the maze's browser path (and, from
 * slice 3, on the lab page's).
 */

import { buildAreaGraph } from '../procgenCore/areaGraph.js';
import { gradeDifferential } from '../procgenCore/differentialGrade.js';
/**
 * ⛓ PROCGEN ELEMENTS arc 3, slice 4b — THE ONE PARTITION AND THE ONE
 * LEVEL-n FLOOD, lifted out of this file into `procgenCore/` so the Seedling
 * binding runs the same rule rather than a second copy of it. The two
 * functions below (`partitionMazeAreas`, `verifyAreaLevels`) keep their names
 * and are now adapters that supply the maze's terrain and obstacle readings.
 */
import { partitionAreas, verifyAreaLevels as verifyLevels } from '../procgenCore/areaPartition.js';
import {
    DEFAULT_AREAS, formatAreaSpec, formatRequireList, normalizeAreaSpec, parseAreaSpec,
    parseRequireList, resolveAreaSpec, symbolIndex, symbolsForKeys,
} from '../procgenCore/areaSpec.js';
import { DIR_DELTA, flagIdFor, guardIdsFor } from '../procgenCore/elements.js';
import {
    DEFAULT_ELEMENTS, ELEMENT_TABLE, NONE as ELEMENTS_NONE, formatElementSpec, namedParams,
    normalizeElementSpec, parseElementSpec, resolveElementSpec,
} from '../procgenCore/elementSpec.js';
import {
    connected, distancesFrom, reachableFrom, shortcutLawRefusal,
} from '../procgenCore/gridFlood.js';
import { generateLevel, VERDICT } from '../procgenCore/levelGenerator.js';
import {
    DEFAULT_SKELETON, DEFAULT_SKELETON_KIND, assertKind, carveSkeleton, kindsOffered,
    normalizeSkeleton,
} from '../procgenCore/skeletonKinds.js';
import { defineTemplate, enumerateValues } from '../procgenCore/templateContract.js';
import { reach } from '../shared/simulatorCore.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import {
    TILE_FLOOR, TILE_WALL, bfsSolver, clearItem, clearObstacle, createState, createWorld,
    checkActionLib, deserializeMazeWorld, detectStepEvents, getItem, getObstacle, getTile, serializeMazeEntities,
    setBlock, setButton, setItem, setObstacle, setTile, step,
} from './mazeRoomEngine.js';
import { rngFor } from './procgenRng.js';
import { readableHazards } from './mazeHazardRule.js';
import { hazardsList } from './mazeSerializer.js';
import { tileKindsList, withTileKinds } from './mazeTileKinds.js';

export class ProcgenMazeError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ProcgenMazeError';
    }
}

/**
 * ⛔ A SEPARATE CLASS FOR "THIS CELL WAS NEVER A ROOM", because that is the one
 * the loop is allowed to turn into an outcome. `model.placementError` declares
 * it, and `levelGenerator` rethrows anything else: a `TypeError` from this file
 * is a defect in the generator, and a loop that reverted it would hide its own
 * bugs behind *"that candidate didn't work out"* (traps 171/173).
 */
export class MazePlacementError extends ProcgenMazeError {
    constructor(message) {
        super(message);
        this.name = 'MazePlacementError';
    }
}

const fail = (message) => { throw new ProcgenMazeError(message); };
const refuse = (message) => { throw new MazePlacementError(message); };

/**
 * ⛓⛓ **THE `?require=` DIRECTIVE'S OWN NAMES** — the AREA-GRAPH SYMBOL
 * vocabulary, which `requireOutcome` answers with (PROCGEN DOCS · P5). Kept as
 * its own list because it is the half of this module's vocabulary a reader
 * meets through `summary.require.refused` and the CLI's exit 6, rather than
 * through a placement.
 */
export const MAZE_REQUIRE_REFUSALS = Object.freeze([
    'no-key-level-admits-this-symbol-within-maxkeys',
    'the-area-graph-refused',
    'the-directive-needs-the-area-graph',
    'the-required-symbol-is-not-a-cut',
    'the-required-symbol-was-not-placed',
]);

/**
 * The `ELEMENT_TABLE` heads the maze can build (maze.md § The first element).
 * The table is shared with Seedling; every other head refuses as
 * `the-element-is-not-a-maze-element`.
 */
export const MAZE_ELEMENT_HEADS = Object.freeze(['guard']);

/**
 * ⛓⛓⛓ **THE CENSUS KEY FOR THIS MODULE** — every refusal name
 * `procgenMaze.js` can raise, the directive's five included (PROCGEN DOCS ·
 * P5).
 *
 * ⛔⛔ THE AXIS IS THE **MODULE**. Six of these names are ALSO declared in
 * `seedlingDemo/procgenSeedlingElements.js`'s `SEEDLING_ELEMENT_REFUSALS`,
 * whose axis is the ELEMENT PATH: the maze has its own element binding and it
 * refuses by the same names, so both lists are true and neither is a copy of
 * the other. ⛓ The gate is `procgenCore/refusalCensus.test.js` — the reference
 * generator's own literal scan of this file, asserted ⊆ this list. Before P5
 * this module had 14 refusal names and no list at all.
 */
export const MAZE_REFUSALS = Object.freeze([
    ...MAZE_REQUIRE_REFUSALS,
    'the-element-is-not-a-maze-element',
    'no-area-holds-this-symbol',
    'no-site-fits-this-room',
    'the-cell-beyond-the-guard-door-is-not-floor',
    'the-elements-demand-is-not-met',
    'the-entry-port-cannot-be-joined',
    'the-guard-is-not-a-cut-of-the-level',
    'the-key-area-has-no-cell-that-can-hold-it',
    'the-level-flood-disagrees-with-the-partition',
    'the-reserved-rectangle-seals-the-room',
    /**
     * ⛓⛓ arc 5, slice 5 — the ITEM-LOCKED CYCLE EDGE's own three
     * (`areas=<n>;shortcut=1`). ⛔ Named apart from the K-door refusals above
     * on the same rule that split `no-cut-for-the-kill-lock` off
     * `no-cut-for-the-flag-lock` on the Seedling side: a census that filed a
     * shortcut's refusal under a K-door's name would say the wrong thing about
     * a lock whose whole job is NOT being a cut.
     */
    'no-cell-can-carry-a-shortcut',
    'the-shortcut-changes-which-cells-are-reachable',
    'no-level-0-area-cell-can-hold-the-shortcut-key',
    'the-shortcut-key-costs-more-than-the-shortcut-saves',
]);

/**
 * ⚖ THE ROOM, DECLARED IN ONE PLACE so the CLI, the tests and any later lab
 * page cannot each pick their own and call the difference a finding.
 *
 * ⛓ **THE SKELETON IS THE PLAIN OPEN ROOM — ALL FLOOR, NO WALL RING**, and
 * that is read off `createWorld` rather than chosen: it allocates
 * `new Int8Array(width*height)` and `TILE_FLOOR` is 0, so a fresh world IS an
 * open room and the maze's own `generateMaze` starts from exactly this. ⛔ A
 * border ring would be a SEEDLING fact imported into the maze (Seedling's
 * rooms have one because the game draws one, and `interiorCells` exists to
 * respect it); here the entrance sits at a corner of a room with no ring, and
 * every tile in the grid is a candidate.
 *
 * ⚠ 11x11 is odd on purpose. It is not load-bearing for THIS slice — nothing
 * here lays a lattice — but slice 5 drops the maze backends in as `skeleton()`
 * kinds, and `cellGrid.js` puts its cells at odd coordinates, so an odd size
 * is the one that does not leave a dead strip. Recorded now so the default
 * does not have to move later and expire this slice's seed→level pairs.
 */
export const MAZE_DEFAULTS = Object.freeze({
    width: 11,
    height: 11,
    entrance: Object.freeze({ x: 0, y: 0 }),
    goalExitId: 'goal',
});

/** Every cell of a grid, row-major, in the loop's own anchor spelling. */
export function allCells(world) {
    const out = [];
    for (let ty = 0; ty < world.height; ty += 1) {
        for (let tx = 0; tx < world.width; tx += 1) out.push({ tx, ty });
    }
    return out;
}

/**
 * ⛔⛔ A NEW WORLD, SHARING NOTHING MUTABLE WITH THE OLD ONE — see the file
 * docblock. Every container is rebuilt: the tile array, the four overlays, the
 * exits map and its entries, the entrance point.
 *
 * ⚠ `_exitsByPos` IS DELETED RATHER THAN COPIED. It is `getExitAt`'s lazy
 * cache, invalidated only when `world.exits.size` changes — so a clone that
 * carried the old cache and then gained an exit of the SAME count would answer
 * from the parent's positions. Dropping it costs one rebuild and cannot be
 * wrong.
 */
export function cloneWorld(world) {
    const next = {
        ...world,
        tiles: world.tiles.slice(),
        entrance: { x: world.entrance.x, y: world.entrance.y },
        exits: new Map([...world.exits].map(([id, e]) => [id, { ...e }])),
        obstacles: new Map(world.obstacles),
        items: new Map(world.items),
        consumableTiles: new Map(world.consumableTiles ?? []),
        manaTiles: new Map(world.manaTiles ?? []),
        /**
         * ⛓⛓ PROCGEN ELEMENTS arc 2, slice 3 — **AND THESE TWO WERE MISSING,
         * WHICH WAS A LIVE DEFECT THE MOMENT THE ELEMENT BINDING EXISTED.**
         * The spread above copies `blocks` and `buttons` BY REFERENCE, so a
         * "clone" shared its block layout with the world it was cloned from —
         * and this function is exactly what the loop's REVERT and the area
         * realisation's commit-on-success both rely on. Slice 1 added the Maps
         * to `createWorld`; nothing on this path had any until now, so the bug
         * was latent rather than harmless.
         */
        blocks: new Map(world.blocks ?? []),
        buttons: new Map(world.buttons ?? []),
        // ⛓ CONTENT SETS TILE-3 — the placed tile kinds, copied (a spread would share the Map), and only when present.
        ...(world.tileKinds ? { tileKinds: new Map(world.tileKinds) } : {}),
        // ⛓ lab-moving-hazards — a hazard's phase moves in play, so a copy has hazards of its own.
        ...(world.hazards ? { hazards: world.hazards.map((h) => ({ ...h, tiles: h.tiles.map((t) => ({ ...t })) })) } : {}),
    };
    delete next._exitsByPos;
    return next;
}

/**
 * ⛓⛓ **DID THE WORLD CHANGE?** — the ONE comparison, extracted here beside the
 * serialiser it is built on (EDITOR v3 slice A1).
 *
 * ⛔ It was an inline expression in `mazeLab.applyEdit`, whose docblock argues
 * the whole point at length: *the test is "did the WORLD change", not what the
 * EDITOR called it* — `MazeRoomEditor._setTile` returns `ok: true, type:
 * 'tile'` for a click on a cell that already holds that tile, so a guard on the
 * descriptor counts a press that moved no bytes as an edit (trap 263). The edit
 * CORE asks the same question through its adapter's `equal`, and two spellings
 * of one comparison are how a page and a fold come to disagree about whether
 * anything happened.
 *
 * ⚠ IT IS THE **SERIALISED** WORLD and not a deep compare: `serializeMazeLevel`
 * is the level's determinism channel — fixed key order, sorted overlays, the
 * per-instance library entries — so it is exactly the set of bytes an identity
 * is about, and it ignores the caches (`_exitsByPos`) and the location-name map
 * that a clone rebuilds.
 */
export function worldsEqual(a, b) {
    return JSON.stringify(serializeMazeLevel(a)) === JSON.stringify(serializeMazeLevel(b));
}

/**
 * A maze world as plain JSON — what the CLI prints and what a later lab page
 * downloads.
 *
 * ⛔ THIS IS **NOT** `procgenPipeline.serializeMazeWorld`, and the difference is
 * deliberate rather than an oversight: that one bakes AP-canonical location and
 * exit names into the sidecar and needs an `extractedRules` argument to do it,
 * because its consumer is the Archipelago pipeline. This one has no AP
 * vocabulary at all — it is the LOOP's determinism channel, the maze's
 * counterpart of the Seedling atlas record that `generate-seedling-level.mjs`
 * prints. Keys are emitted in a fixed order and the overlays are sorted, so two
 * runs of one seed produce identical bytes.
 */
export function serializeMazeLevel(world) {
    const sortedEntries = (map) => [...map.entries()]
        .map(([key, value]) => {
            const [x, y] = key.split(',').map(Number);
            return { x, y, id: value };
        })
        .sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const out = {
        width: world.width,
        height: world.height,
        tiles: Array.from(world.tiles),
        entrance: { x: world.entrance.x, y: world.entrance.y },
        exits: [...world.exits.values()].map((e) => ({ exit_id: e.exit_id, x: e.x, y: e.y })),
        obstacles: sortedEntries(world.obstacles),
        items: sortedEntries(world.items),
    };
    /**
     * ⛓⛓ PROCGEN ELEMENTS arc 1 slice 2 — **THE PER-INSTANCE LIBRARY ENTRIES,
     * AND ONLY WHEN THERE ARE ANY.**
     *
     * ⛔ MANDATORY, NOT DECORATIVE: `isObstacleCleared` returns TRUE for an id
     * the lib does not hold, so a payload that carried a `door_K0` and not its
     * entry would RELOAD as a level whose doors open for everybody — a gate that
     * does not gate, and every replay would "solve". `deserializeMazeWorld`
     * already merges a sidecar's per-instance entries onto the base library for
     * exactly this reason (`logic_gate_<N>`); this is the same field.
     *
     * ⛔ AND IT IS OMITTED WHEN EMPTY, which is what keeps the maze's per-kind
     * CLI md5s byte-identical at `areas: 0` — a `"obstacleLib": {}` written
     * unconditionally would have moved every payload in the arc for a fact no
     * level has (⚖ arc ruling 3).
     */
    const extra = (lib, base) => {
        const o = {};
        for (const [id, entry] of Object.entries(lib ?? {})) if (!base[id]) o[id] = entry;
        return Object.keys(o).length ? o : null;
    };
    const obstacleLib = extra(world.obstacleLib, DEFAULT_OBSTACLES);
    const itemLib = extra(world.itemLib, DEFAULT_ITEMS);
    if (obstacleLib) out.obstacleLib = obstacleLib;
    if (itemLib) out.itemLib = itemLib;
    /**
     * ⛓⛓ PROCGEN ELEMENTS arc 2, slice 3 — **BLOCKS, BUTTONS AND THE BUTTON
     * LIBRARY**, through slice 1's own emitter. `serializeMazeEntities` sorts
     * row-major and OMITS EVERY FIELD THAT IS EMPTY, so a world with no gadget
     * spreads `{}` here and this payload is byte-identical to the one it was
     * before elements existed (⚖ arc-2 ruling 5). Slice 1 fixed the shape and
     * said "nothing calls it yet"; this is the caller.
     */
    Object.assign(out, serializeMazeEntities(world));
    // ⛓ CONTENT SETS TILE-3 — the placed tile kinds, OMITTED when there are none (so `worldsEqual` sees a placed or
    //   removed kind, and a level without one is byte-identical).
    const tileKinds = tileKindsList(world);
    if (tileKinds) out.tileKinds = tileKinds;
    // ⛓ lab-moving-hazards — the moving hazards, omitted when there are none. Never their phase: this is also what a
    //   recording's digest is of, and a hazard that has moved is still the same room.
    const hazards = hazardsList(world);
    if (hazards) out.hazards = hazards;
    return out;
}

/**
 * ⛓⛓⛓ THE INVERSE OF `serializeMazeLevel` — CONSTRUCTIVE-MODE slice 3.
 *
 * ⚖ Kickoff §3.8 / ruling 9: an EDITED level's identity is the PAYLOAD, not the
 * URL. That makes a reader mandatory rather than a convenience — a page that
 * could only WRITE payloads would be telling people to keep an artifact it
 * cannot itself take back.
 *
 * ⛔ IT REFUSES A MALFORMED PAYLOAD BY NAME AND DOES NOT REPAIR ONE. A missing
 * tile, a tile value outside the grid vocabulary, a wrong-length array, an exit
 * off the grid: each is a different mistake and a reader who hand-edited a
 * payload has no other channel to learn which. ⚠ Especially the LENGTH check —
 * `new Int8Array(shortArray)` pads with zeros, and `TILE_FLOOR` is 0, so a
 * truncated payload would load as a room with a silently carved corridor.
 *
 * ⛓ ROUND-TRIP AND INDEPENDENT VALUE ARE BOTH DRIVEN
 * (`mazeLab.test.js`): `deserialize(serialize(w))` reproduces the world, AND a
 * HAND-WRITTEN payload loads to the world a reader would predict from it. The
 * first alone is a fixed point and tests self-consistency only (⚖ kickoff §5).
 */
export function deserializeMazeLevel(payload) {
    const need = (cond, what) => {
        if (!cond) fail(`procgenMaze: this is not a maze level payload — ${what}.`);
    };
    need(payload && typeof payload === 'object' && !Array.isArray(payload),
        `expected an object, got ${JSON.stringify(payload)}`);
    for (const k of ['width', 'height']) {
        need(Number.isInteger(payload[k]) && payload[k] >= 2,
            `"${k}" must be an integer >= 2, got ${JSON.stringify(payload[k])}`);
    }
    const { width, height } = payload;
    need(Array.isArray(payload.tiles), `"tiles" must be an array, got `
        + `${JSON.stringify(payload.tiles)}`);
    need(payload.tiles.length === width * height,
        `"tiles" has ${payload.tiles.length} entries and a ${width}x${height} room needs `
        + `${width * height}. ⚠ A short array would be PADDED WITH ZEROS by Int8Array, and `
        + 'TILE_FLOOR is 0 — the room would load with a corridor nobody carved');
    for (const [i, t] of payload.tiles.entries()) {
        need(t === TILE_FLOOR || t === TILE_WALL,
            `"tiles[${i}]" is ${JSON.stringify(t)} and the grid vocabulary is TILE_FLOOR `
            + `(${TILE_FLOOR}) / TILE_WALL (${TILE_WALL})`);
    }
    const onGrid = (p, what) => {
        need(p && Number.isInteger(p.x) && Number.isInteger(p.y)
            && p.x >= 0 && p.y >= 0 && p.x < width && p.y < height,
        `${what} is at ${JSON.stringify(p)}, which is not a cell of the ${width}x${height} `
            + 'grid');
    };
    onGrid(payload.entrance, '"entrance"');
    need(Array.isArray(payload.exits) && payload.exits.length >= 1,
        '"exits" must be a non-empty array — a room with no exit has no goal to reach');
    for (const e of payload.exits) {
        need(typeof e?.exit_id === 'string' && e.exit_id,
            `an exit has no "exit_id" (${JSON.stringify(e)})`);
        onGrid(e, `exit "${e?.exit_id}"`);
    }
    /**
     * ⛓ THE PER-INSTANCE LIBRARIES MERGE ONTO THE BASE (arc 1 slice 2) — the
     * shape `deserializeMazeWorld` already uses. An absent field is an old
     * payload with no area doors, which loads exactly as it did before.
     */
    for (const [what, lib] of [['obstacleLib', payload.obstacleLib],
        ['itemLib', payload.itemLib]]) {
        need(lib === undefined || (lib && typeof lib === 'object' && !Array.isArray(lib)),
            `"${what}" must be an object of per-instance entries when present, got `
            + `${JSON.stringify(lib)}`);
    }
    const world = createWorld(width, height, {
        entrance: { x: payload.entrance.x, y: payload.entrance.y },
        exits: payload.exits.map((e) => ({ exit_id: e.exit_id, x: e.x, y: e.y })),
        obstacleLib: { ...DEFAULT_OBSTACLES, ...(payload.obstacleLib ?? {}) },
        itemLib: { ...DEFAULT_ITEMS, ...(payload.itemLib ?? {}) },
    });
    payload.tiles.forEach((t, i) => setTile(world, i % width, Math.floor(i / width), t));
    for (const [what, list, set] of [
        ['obstacle', payload.obstacles ?? [], setObstacle],
        ['item', payload.items ?? [], setItem],
        /**
         * ⛓ arc 2 slice 3 — the gadget's own entities. ⛔ `buttons` carry an
         * `id` (the `buttonLib` key that says what they HOLD) and `blocks` do
         * not: a block is a block. Absent on every payload written before this
         * slice, which is what makes an old one load unchanged.
         */
        ['button', payload.buttons ?? [], setButton],
    ]) {
        need(Array.isArray(list), `"${what}s" must be an array`);
        for (const o of list) {
            onGrid(o, `${what} "${o?.id}"`);
            need(typeof o.id === 'string' && o.id,
                `an ${what} at (${o?.x},${o?.y}) has no "id"`);
            set(world, o.x, o.y, o.id);
        }
    }
    need(Array.isArray(payload.blocks ?? []), '"blocks" must be an array');
    for (const b of payload.blocks ?? []) {
        onGrid(b, 'a block');
        setBlock(world, b.x, b.y);
    }
    /**
     * ⛔ MANDATORY WHEN THERE ARE BUTTONS, for `areaLibraries`' own reason:
     * `heldTokens` reads `world.buttonLib[id].holds`, so a button with no entry
     * is a button that holds nothing and the gadget's door would never open.
     * ⛓ There is NO base button library (slice 1 ⚖ Q1) — every id is
     * per-instance — so this is an assignment, not a merge onto a base.
     */
    need(payload.buttonLib === undefined
        || (payload.buttonLib && typeof payload.buttonLib === 'object'
            && !Array.isArray(payload.buttonLib)),
    `"buttonLib" must be an object of per-instance entries when present, got `
        + `${JSON.stringify(payload.buttonLib)}`);
    if (payload.buttonLib) world.buttonLib = { ...world.buttonLib, ...payload.buttonLib };
    // ⛓ ITEM ACTIONS — `serializeMazeEntities` writes `action_lib` only when the
    // world has one; the engine's one checker reads it back (absent → `{}`).
    world.actionLib = checkActionLib(payload.action_lib, 'deserializeMazeLevel');
    adoptEngineEntities(world, payload);
    // ⛓ TILE-3 — and its placed tile kinds, checked against its own grid (`mazeTileKinds.withTileKinds`).
    withTileKinds(world, payload);
    return world;
}

/**
 * ⛓⛓ MAZE CONVERTED LOAD — **THE ENTITY FIELDS ONLY THE ENGINE READS, READ BY THE ENGINE.**
 *
 * `serializeMazeLevel` writes the engine's `serializeMazeEntities`, which emits these fields when a world has them
 * (a Seedling-converted room does: arrow traps, entry gates, block sinks, block kinds, pulls, pulsers). The reader
 * above used to read only the lab's own (blocks, buttons, buttonLib, action_lib) and DROPPED the rest, so a converted
 * room lost its traps on LOAD and a save of it was not a fixed point. ⛓ lab-moving-hazards: moving hazards are one more
 * such field (written from `mazeSerializer.hazardsList`); the reader starts each at phase 0.
 *
 * ⛔ No parallel copy of the engine's field logic: when a payload carries any of them, the engine's own reader
 * (`deserializeMazeWorld`) reads the payload and its world's entity fields are adopted. A payload with none of them
 * (every generator and lab payload) takes no new path, so it loads exactly as before. `obstacleLib` entries are not
 * touched here: they ride through opaquely, as above, and the engine validates them in its own terms.
 *
 * `mazeConvertedLoad.test.js` holds the two readers to agree on `serializeMazeEntities` for every room of the
 * Seedling-converted preset, so a field the engine learns later turns that row red instead of being dropped.
 */
export const ENGINE_ENTITY_FIELDS = Object.freeze(['block_lib', 'traps', 'entry_gates', 'block_sinks', 'pulls', 'pulsers', 'hazards']);
const ENGINE_WORLD_FIELDS = ['blockLib', 'blocks', 'traps', 'trapLib', 'trapLanes', 'entryGates', 'blockSinks', 'pulls', 'pulsers', 'hazards'];

function adoptEngineEntities(world, payload) {
    if (!ENGINE_ENTITY_FIELDS.some((f) => payload[f] !== undefined)) return;
    let engine;
    try {
        engine = deserializeMazeWorld(payload, { baseObstacleLib: DEFAULT_OBSTACLES, baseItemLib: DEFAULT_ITEMS });
    } catch (e) {
        fail(`procgenMaze: this is not a maze level payload — ${e.message}.`);
    }
    // ⛓ lab-moving-hazards — the engine takes any path; the export's own check names one the generator does not make.
    const { refusal } = readableHazards(engine);
    if (refusal) fail(`procgenMaze: this is not a maze level payload — ${refusal.detail}.`);
    for (const f of ENGINE_WORLD_FIELDS) if (engine[f] !== undefined) world[f] = engine[f];
}

/* ══════════════════════════════════════════════════════════════════════
 * THE AREA PARTITION — PROCGEN ELEMENTS arc 1, slice 2 (§3.2)
 *   ⛓ LIFTED WHOLE into `procgenCore/areaPartition.js` by arc 3, slice 4b.
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓⛓ **THE MAZE'S ADAPTER ONTO THE ONE PARTITION.** The RULE — *a cell is
 * WIDE iff it belongs to at least one all-floor 2x2 square; an AREA is a
 * maximal 4-connected blob of WIDE cells; every other floor cell is a CORRIDOR
 * cell* — and every measurement that forced it now live in
 * `procgenCore/areaPartition.partitionAreas`, together with the synthetic
 * entrance/goal areas, the declared-area rule, the adjacency and the boundary.
 *
 * ⛔ THIS FUNCTION IS WHAT IS LEFT WHEN THE RULE MOVES: the maze's terrain
 * predicate (`getTile === TILE_FLOOR`) and the entrance default. Arc 1's own
 * docblock said this would happen — *"⚠ ARC 3 WILL WANT THIS FOR SEEDLING and
 * will have to LIFT it into `procgenCore/`… the rule is stated in grid
 * vocabulary precisely so the lift is a move rather than a rewrite"* — and the
 * PROOF that it was a move is that `dump-maze-byteidentity`, the nine per-kind
 * CLI md5s, `procgenMazeAreas.test.js`'s 35 rows and `check-maze-lab`'s 122 are
 * byte-identical across it.
 *
 * ⛔ IT KEEPS ITS NAME AND ITS SIGNATURE so the 35 rows drive the LIFTED body
 * rather than a second copy of it.
 *
 * @param {object} world a maze world (only `width`, `height` and its tiles are
 *   read — obstacles and items are the ORACLE's, exactly as in `gridFlood`).
 * @param {{x,y}} [entrance] defaults to the world's own.
 * @param {{x,y}} goal ⛔ REQUIRED.
 * @param {Array<{id, cells}>} [declared]
 */
export function partitionMazeAreas(world, { entrance, goal, declared = [] } = {}) {
    const start = entrance ?? { x: world.entrance.x, y: world.entrance.y };
    if (!goal) fail('procgenMaze: partitionMazeAreas needs the GOAL cell — it is what decides '
        + 'whether a synthetic area has to be grown, and guessing it from the exits map would '
        + 'be a second reading of a fact the model already owns.');
    return partitionAreas({
        width: world.width,
        height: world.height,
        isFloor: (x, y) => getTile(world, x, y) === TILE_FLOOR,
        entrance: start,
        goal,
        declared,
    });
}

/* ══════════════════════════════════════════════════════════════════════
 * THE REALISATION — a key level becomes doors and keys on the grid (§3.2)
 * ══════════════════════════════════════════════════════════════════════ */

/** `door_K0` ← 'K0'. The per-instance ids ⚖ §3.5 calls "the symbols". */
export const doorIdFor = (symbol) => `door_${symbol}`;
export const keyIdFor = (symbol) => `key_${symbol}`;

/**
 * ⛓⛓⛓ **THE SHORTCUT'S OWN SYMBOL, AND IT HAS TO BE ITS OWN** — arc 5, slice
 * 5 (D3).
 *
 * ⛔⛔ **A SHORTCUT LOCKED BY AN EXISTING `K{n}` IS UNGRADEABLE, AND THAT IS A
 * RESULT RATHER THAN A CONVENIENCE.** ⚖ Design ruling 16 spells the post-solve
 * shortcut as *"an edge between the entrance's area and the GOAL's area locked
 * by K_goal"*. On this substrate `door_K{n-1}` ALSO sits on every boundary cell
 * of every area at level `n` (`realiseAreaGraph`'s own rule), and
 * `checkAcceptable` puts the goal at the highest level — so removing `key_K{n}`
 * seals the goal and the differential grades the symbol **STRONG**, not
 * SHORTENS. The same argument kills every symbol ON THE SOLUTION PATH, which is
 * all of them. ⇒ the only symbol whose differential can see a shortcut is one
 * whose ONLY doors are the shortcut's, and `SC` is that symbol. Ruling 16's
 * LOOP is still built — `graphify` records the edge and `goalShortcut` decides
 * whether it may reach the goal — what changes is which lock the binding hangs
 * on it.
 *
 * ⚠ It is deliberately NOT `K`-shaped: `doorLevelOf` parses `door_K(\d+)` and
 * returning a level for this door would put it in the key-level flood's
 * arithmetic, where it does not belong (see `realiseAreaShortcut`).
 */
export const SHORTCUT_SYMBOL = 'SC';
/**
 * ⛓⛓ arc 2 ⚖ rulings 21-22 — a symbol realised as a STEP-ON FLAG rather than as
 * a carried key. In the engine the two are the same thing (`kind: 'flag'` is
 * INERT — every item pickup is already permanent, slice 1 §8.6); what differs is
 * what it MEANS, and this slice spends that meaning in exactly one place: the
 * symbol a GUARD gadget protects.
 *
 * ⛔ IT IS **NOT** THE GENERAL DEFAULT, AND THAT IS A FORCED CHOICE. §3.3 asks
 * for `flag` as the default realisation of every area item; making it so would
 * rename `key_K0` in every `--areas=` payload arc 1 shipped, and this slice's
 * gates require those payloads to be byte-identical. ⇒ scoped to the guarded
 * symbol, where the guard is what makes it a flag; the general switch is arc 3's
 * with its own spec knob. Recorded as a delta, not as a preference.
 */
export { flagIdFor };

/** ⛓ Which id a symbol's ITEM carries — `flag_K0` when a gadget guards it,
 *  `key_K0` otherwise. ONE function, so the library entry, the realisation, the
 *  cost record's ablation and the payload cannot disagree about the id. */
export const itemIdFor = (symbol, flagSymbols = null) => (flagSymbols?.has(symbol)
    ? flagIdFor(symbol) : keyIdFor(symbol));

/**
 * ⛓ THE KEY LEVEL A DOOR GUARDS. An area at key level `L` is entered with
 * `K_{L-1}` in hand, so its doors are `door_K{L-1}` and the LEVEL of that door
 * is `L` — one past the index in its own name. Written once, because the
 * verification's "> n" and the realisation's "L-1" are the same arithmetic seen
 * from two sides and a second spelling is how an off-by-one gets in.
 */
export const doorLevelOf = (obstacleId) => {
    const m = /^door_K(\d+)$/.exec(obstacleId ?? '');
    return m === null ? null : Number(m[1]) + 1;
};

/**
 * ⛓⛓⛓ **THE PER-INSTANCE LIBRARY ENTRIES** — ⚖ arc-1 kickoff §3.3 / recon.
 *
 * ⛔ RECONNED BEFORE IT WAS WRITTEN, as the kickoff asked. `DEFAULT_OBSTACLES`
 * is keyed by COLOUR (`door_red` … `door_orange`, six of them) plus a
 * `logic_gate` TEMPLATE row whose docblock says per-instance gates are *"created
 * by cloning this entry into the region's obstacleLib with a unique id"* — so
 * per-instance entries are the library's own idiom and not a new one. ⚠ AND THE
 * ENTRY IS MANDATORY RATHER THAN COSMETIC: `isObstacleCleared` returns TRUE for
 * an id the lib does not hold ("unknown obstacle id ≡ no gate; permissive for
 * robustness"), so a `door_K0` with no entry would be a gate that does not gate
 * and EVERY solve would walk through it.
 *
 * ⛓ ADDITIVE, PER WORLD: the base library is untouched and the merged object is
 * put on the world (`createWorld` already takes `obstacleLib`/`itemLib` opts and
 * `deserializeMazeWorld` already merges a sidecar's per-instance entries the
 * same way). The colour ids keep working beside them — `door-key` (palette v1)
 * still places `door_red`.
 */
export function areaLibraries(symbols, {
    flagSymbols = null, obstacleBase = DEFAULT_OBSTACLES, itemBase = DEFAULT_ITEMS,
} = {}) {
    /**
     * ⛓ arc 2 slice 3 — THE BASE IS AN ARGUMENT, because the ELEMENT got there
     * first. A gadget puts `door_A0` in the world's `obstacleLib` before the
     * area graph runs, and an area realisation that rebuilt the library from
     * `DEFAULT_OBSTACLES` would DROP it — `isObstacleCleared` is permissive for
     * an unknown id, so the gadget's door would silently open for everybody and
     * the guard would guard nothing. Defaults to the base libraries, so every
     * pre-existing caller is unchanged.
     */
    const obstacleLib = { ...obstacleBase };
    const itemLib = { ...itemBase };
    const addedObstacles = {};
    const addedItems = {};
    for (const symbol of symbols) {
        const doorId = doorIdFor(symbol);
        const isFlag = flagSymbols?.has(symbol) === true;
        const itemId = itemIdFor(symbol, flagSymbols);
        addedItems[itemId] = isFlag ? {
            name: `Area Flag ${symbol}`,
            id: itemId,
            classification: 'progression',
            /** ⛓ THE DECLARATION ⚖ ruling 21 asks for. It is INERT in `step`
             *  (slice 1 §8.6) and it is what layer 1 and the renderer read. */
            kind: 'flag',
            color: '#e0c07f',
            symbol: 'flag',
            feature: 'area_graph',
        } : {
            name: `Area Key ${symbol}`,
            id: itemId,
            classification: 'progression',
            color: '#7fb8e0',
            symbol: 'key',
            feature: 'area_graph',
        };
        addedObstacles[doorId] = {
            name: `Area Door ${symbol}`,
            id: doorId,
            clear_set_type: 'combo_list',
            clear_set: [[itemId]],
            color: '#3f6f9f',
            feature: 'area_graph',
        };
    }
    Object.assign(obstacleLib, addedObstacles);
    Object.assign(itemLib, addedItems);
    return { obstacleLib, itemLib, addedObstacles, addedItems };
}

/**
 * ⛓⛓⛓ **THE VERIFICATION, ONCE, BY THE ONE FLOOD** — ⚖ arc-1 kickoff §3.2,
 * trap 272's shape: *the partition claim is CHECKED, not believed.* ⛓ THE
 * FLOOD ITSELF WAS LIFTED into `procgenCore/areaPartition.verifyAreaLevels`
 * (arc 3, slice 4b), where both bindings run it; this is the maze's adapter
 * and the one thing it adds is the OBSTACLE-ID-to-LEVEL map below.
 *
 * @returns {null | {level, missing, extra, detail}} a REFUSAL naming the first
 *   offending cell, or `null`. ⛔ Never a throw: a mismatch is something the
 *   CLI and the lab page must be able to PRINT.
 */
export function verifyAreaLevels(world, { partition, graph, doorLevels = null }) {
    /**
     * ⛓⛓⛓ **THE GUARD'S DOOR IS NOT A KEY DOOR, AND IT NEEDS ITS OWN LEVEL**
     * (arc 2, slice 3). `doorLevelOf` reads the level out of the id
     * `door_K{n}`, which is the whole arithmetic for a key door. A gadget's
     * `door_A0` has no `n` in its name: it is HELD by a block, and the block
     * lives inside the area, so a player who can stand in that area can always
     * open it. ⇒ its level is **the level of the symbol it guards**, passed in
     * by the binding — so at every level `>= n` the terrain flood walks
     * straight through it and at every level below, the whole area is out of
     * reach anyway. ⛔ THE GUARD'S CUT IS THEREFORE NOT THIS FLOOD'S CLAIM:
     * this one is about terrain and KEYS. The cut is proved separately, with
     * the door treated as wall, and finally by the skeleton solve.
     *
     * ⛔ THE MAP FROM AN OBSTACLE ID TO A LEVEL IS THE ONLY MAZE-SHAPED PART
     * OF THE CHECK, which is why it is what stayed here when the flood itself
     * was lifted into `procgenCore/areaPartition.verifyAreaLevels` (arc 3,
     * slice 4b): the Seedling binding has no obstacle layer at all — its locks
     * are entities keyed by group — and it hands the same flood its own
     * `doorLevelAt`.
     */
    const levelOfDoor = (id) => (doorLevels?.has(id) === true
        ? doorLevels.get(id) : doorLevelOf(id));
    return verifyLevels({
        width: world.width,
        height: world.height,
        isFloor: (x, y) => getTile(world, x, y) === TILE_FLOOR,
        entrance: { x: world.entrance.x, y: world.entrance.y },
        partition,
        levelOfArea: (id) => graph.areas[id]?.keyLevel ?? 0,
        doorLevelAt: (x, y) => levelOfDoor(getObstacle(world, x, y)),
    });
}

/**
 * ⛓⛓⛓ **THE REALISATION RULE, AND IT IS A PROPERTY OF THE AREA RATHER THAN OF
 * THE EDGE** — the one real deviation from §3.2, forced by two grid facts the
 * AREA CENSUS measured:
 *
 *  1. **a corridor component can touch THREE or more areas** (measured: up to 15
 *     such junctions per 12 seeds on `rooms` at 15x15, 9 on `open;chambers=2` at
 *     11x11). "Put the door on the corridor cell adjacent to the child" does not
 *     say WHICH of a junction's three ways in is the child's, and doors on all
 *     of them would lock the other two areas out as well.
 *  2. **the adjacency graph has CYCLES the tree did not take.** A grid corridor
 *     is a physical passage whether or not `graphify` declared an edge on it, so
 *     a door realised per TREE EDGE would be bypassed by any undeclared
 *     adjacency and the flood would report the bypass — correctly, as a refusal
 *     on nearly every seed.
 *
 * ⇒ **for every area X at key level L >= 1, `door_K{L-1}` goes on EVERY BOUNDARY
 * CELL of X.** On a tree edge this IS §3.2's rule (the child's own mouth carries
 * the edge's lock: `child.keyLevel - 1` is exactly the tree edge's symbol); it
 * simply also covers every OTHER way into the same area. The cut is then true
 * by construction for ANY adjacency, and the verification above is what checks
 * the partition told the truth about where the ways in are.
 *
 * ⚖ **THIS ANSWERS OPEN QUESTION 2** ("a second carve vs pre-carving and walling
 * the undeclared corridors"): NEITHER. Nothing is carved and nothing is walled —
 * ⛓ so trap 272's "a second carve must be checked on the way out" is discharged
 * by there being no second carve at all, and the check that replaces it is the
 * level-n flood. A `graphify` edge is therefore RECORDED rather than
 * CONSTRUCTED: the corridor it names already exists, and it is already
 * `K`-locked at the higher area's boundary, which is exactly ⚖ design ruling
 * 16's *"a more direct path … the player can freely travel in either
 * direction"* — bidirectional because an obstacle blocks ENTRY and the key is
 * permanent.
 *
 * ── THE KEYS ──────────────────────────────────────────────────────────
 *
 * `key_K{n}` goes at a DRAWN cell of the area the module gave the symbol to —
 * never the entrance, never the goal, never a boundary cell (a key under its own
 * door would be a key you need the key to reach). One `pick` per symbol, in
 * symbol order.
 *
 * @returns {{doors, keys, refused}} `refused` is a graded failure, never a throw.
 */
function realiseAreaGraph(world, {
    partition, graph, rng, entrance, goal, flagSymbols = null, forcedCells = null,
}) {
    const isEnd = (c) => (c.x === entrance.x && c.y === entrance.y)
        || (c.x === goal.x && c.y === goal.y);
    const doors = [];
    for (const area of partition.areas) {
        const level = graph.areas[area.id]?.keyLevel ?? 0;
        if (level < 1) continue;
        const symbol = `K${level - 1}`;
        for (const c of area.boundary) {
            setObstacle(world, c.x, c.y, doorIdFor(symbol));
            doors.push(Object.freeze({ symbol, area: area.id, x: c.x, y: c.y, level }));
        }
    }
    const keys = [];
    for (const symbol of graph.symbols) {
        const areaId = Object.keys(graph.areas).find((id) => graph.areas[id].item === symbol);
        if (areaId === undefined) {
            return { doors, keys, refused: { reason: 'no-area-holds-this-symbol',
                detail: `the graph declares ${symbol} but no area carries it as its item.` } };
        }
        /**
         * ⛓⛓⛓ arc 2 slice 3 — **A GUARDED SYMBOL'S CELL IS GIVEN, NOT DRAWN,
         * AND THE DIFFERENCE IS THE WHOLE GUARD.** The gadget's area runs from
         * its entry port, through the push lane, past `door_A{i}` to the exit
         * lane. A DRAWN cell of that area is as likely to land BEFORE the door
         * as after it, and a flag in front of its own guard is a flag nobody
         * has to push a block for. So the binding names the cell one step
         * beyond the door.
         *
         * ⛔ AND IT SPENDS NO DRAW — deliberately. `rng.pick(free)` is not
         * called for a forced symbol, so the stream is one draw shorter than
         * the unforced run at the same seed. That is a DECLARED consequence of
         * `binds=item`, not an accident: the two settings produce different
         * levels and the payload records which one ran.
         */
        const forced = forcedCells?.get(symbol) ?? null;
        if (forced) {
            setItem(world, forced.x, forced.y, itemIdFor(symbol, flagSymbols));
            keys.push(Object.freeze({ symbol, area: areaId, x: forced.x, y: forced.y,
                guarded: true }));
            continue;
        }
        const area = partition.areas.find((a) => a.id === areaId);
        const boundary = new Set(area.boundary.map((c) => `${c.x},${c.y}`));
        const free = area.cells.filter((c) => !boundary.has(`${c.x},${c.y}`) && !isEnd(c));
        if (free.length === 0) {
            return { doors, keys, refused: { reason: 'the-key-area-has-no-cell-that-can-hold-it',
                detail: `${symbol} belongs in area ${areaId}, whose ${area.cells.length} cell(s) `
                    + `are all boundary cells (where its own doors go), the entrance or the `
                    + 'goal. A key under its own door is a key nobody can reach.' } };
        }
        const at = rng.pick(free);
        setItem(world, at.x, at.y, itemIdFor(symbol, flagSymbols));
        /**
         * ⛔ NO `guarded: false` FIELD — ABSENCE IS THE DEFAULT, and this is not
         * a style choice. Writing it unconditionally moved every arc-1
         * `--areas=` payload by exactly 28 bytes per symbol (measured: 12905 →
         * 12933 at one key, 25861 → 25917 at two), which ⚖ ruling 5 forbids.
         * The same rule `serializeMazeLevel` follows for an empty `obstacleLib`.
         */
        keys.push(Object.freeze({ symbol, area: areaId, x: at.x, y: at.y }));
    }
    return { doors, keys, refused: null };
}

/**
 * ⛓⛓⛓ **THE ITEM-LOCKED CYCLE EDGE — the maze's realisation of the fifth
 * grade** (PROCGEN ELEMENTS arc 5, slice 5, D3; design §4.7 / ⚖ ruling 11).
 *
 * A `door_SC` on ONE cell of a corridor the `graphify` phase already recorded
 * as an extra edge, and a `key_SC` where the player can reach it WITHOUT using
 * it. ⛔ **THE GOAL STAYS REACHABLE THE LONG WAY** — that is the whole
 * difference between this and every other door the maze places, and it is what
 * makes the BFS differential grade it SHORTENS (solves both arms, shorter with
 * the key) rather than STRONG (the without-arm cannot solve at all).
 *
 * ── ⛓⛓ WHY A `graphify` EDGE, WHEN THE GRID'S CORRIDORS ARE ALREADY THERE
 *
 * `realiseAreaGraph`'s own docblock says a `graphify` edge is RECORDED rather
 * than CONSTRUCTED: *"the corridor it names already exists"*. That has been
 * true and unused since arc 1 — the graph declares a cycle and the grid needs
 * no work to have one. This is the first thing that reads those edges back.
 * ⛔ The candidate cells are therefore the CORRIDOR COMPONENTS that touch BOTH
 * of an edge's areas, which is `partitionAreas`' own definition of what an
 * adjacency IS (`{kind: 'corridor', component: i}`) — never a fresh geometry.
 *
 * ── ⛔⛔ THE THREE CLAUSES, AND THE THIRD IS THE MAZE'S OWN ────────────
 *
 *  1-2. **THE SHORTCUT LAW** (`gridFlood.shortcutLawRefusal`, the ONE spelling,
 *       shared with Seedling): with the cell walled the goal is STILL reachable
 *       and the shortest way is STRICTLY LONGER.
 *  3. **IT CHANGES WHICH CELLS ARE REACHABLE BY EXACTLY ONE — ITSELF.** ⛓ This
 *     clause is not in the shared law because it is not about shortcuts; it is
 *     about `verifyAreaLevels`, which demands EXACT agreement between the
 *     partition's claim and the level-n flood in BOTH directions (missing AND
 *     extra). A door cell that took some third area off the flood would make
 *     the level-n check refuse a room whose K-doors are all correct, and the
 *     reader would meet *"the level flood disagrees with the partition"* about
 *     a shortcut. ⇒ asked here, refused by its own name, and it is what makes
 *     the next paragraph true.
 *
 * ── ⛔⛔ AND THE LEVEL-n FLOOD IS TOLD THE DOOR IS LEVEL **0** ─────────
 *
 * ⛓ Not a fudge — a statement about what that flood is FOR. `verifyAreaLevels`
 * checks that *the partition told the truth about where the ways into an AREA
 * are*; its vocabulary is key levels and `door_K{n}`. A shortcut is a lock on a
 * cell that is **not a cut of anything** (clause 3, measured, not assumed), so
 * it changes no area's reachability at any level, and handing it a level would
 * make the flood answer a question about the shortcut with the machinery for a
 * question about the tree. ⇒ `doorLevels` carries `door_SC -> 0` — *"this door
 * is not what gates an area"* — and the claim that it gates nothing is clause
 * 3, which runs first.
 *
 * ⛓ ONE DRAW FOR THE CELL AND ONE FOR THE KEY, both `rng.pick` over candidates
 * that have ALREADY passed every rule — the arc's own discipline: nothing after
 * the pick is a choice, and a pick that could land on a candidate the law would
 * refuse would be a draw spent to fail.
 *
 * @returns {{door, key, edge, lengths}|{refused:{reason, detail}}}
 */
export function realiseAreaShortcut(world, { partition, graph, rng, entrance, goal }) {
    const byId = new Map(partition.areas.map((a) => [a.id, a]));
    const floorAt = (x, y) => getTile(world, x, y) === TILE_FLOOR;
    const isEnd = (c) => (c.x === entrance.x && c.y === entrance.y)
        || (c.x === goal.x && c.y === goal.y);
    const openReach = reachableFrom(world.width, world.height, floorAt, entrance);

    /**
     * ⛓⛓⛓ **THE CANDIDATE CELLS, IN TWO ARMS, AND THE SECOND ONE IS A FINDING
     * RATHER THAN A CONVENIENCE.**
     *
     *  1. **THE `graphify` ARM** — cells of a CORRIDOR COMPONENT that touches
     *     BOTH areas of a recorded `graphify` edge, which is `partitionAreas`'
     *     own definition of what an adjacency IS
     *     (`{kind: 'corridor', component: i}`). This is D3's letter and ⚖ design
     *     §4.7's *"a `graphify` edge locked by a symbol"*.
     *  2. **ANY FREE FLOOR CELL** — the fallback, and it exists because arm 1
     *     came back EMPTY on every kind and size measured: over `rooms` at
     *     11/15/20 and seeds 1..8 at `graphify=1`, the recorded edges offered
     *     14, 8 and 27 corridor cells and **every single one failed the
     *     shortcut law**. ⛓ The reason is geometric and worth writing down: a
     *     CORRIDOR CELL IS ONE-WIDE BY THE PARTITION'S OWN DEFINITION (a floor
     *     cell that belongs to no all-floor 2x2), so walling one cuts its
     *     corridor; a `graphify` edge says two AREAS are adjacent in the LOCK
     *     graph, and says nothing about the GRID having a second way round.
     *
     * ⛔⛔ **AND THE FALLBACK CANNOT TRIVIALISE ANYTHING, WHICH IS WHY IT IS
     * ALLOWED.** The one-symbol law exists so an extra EDGE does not hand the
     * player a region early. This is not an extra edge — it is an extra
     * OBSTACLE on a cell that already exists, and clause 3 below proves it takes
     * NO cell off the flood. An added lock can only make a level harder, and a
     * lock that changes no reachability changes no key level. ⇒ the fallback is
     * strictly safer than the rule it steps around, and `via` records which arm
     * placed so the split is a measurement.
     */
    const seen = new Set();
    const offered = [];
    const offer = (x, y, edge, via) => {
        const k = `${x},${y}`;
        if (seen.has(k)) return;
        seen.add(k);
        if (!floorAt(x, y)) return;
        if (isEnd({ x, y })) return;
        if (getObstacle(world, x, y) !== undefined) return;
        if (getItem(world, x, y) !== undefined) return;
        offered.push({ x, y, edge, via });
    };
    for (const e of graph.edges) {
        if (e.kind !== 'graphify') continue;
        if (!byId.has(e.a) || !byId.has(e.b)) continue;
        for (const comp of partition.corridorComponents) {
            if (!comp.touches.includes(e.a) || !comp.touches.includes(e.b)) continue;
            for (const k of comp.cells) {
                const [x, y] = k.split(',').map(Number);
                offer(x, y, Object.freeze({ a: e.a, b: e.b, lock: e.lock }), 'graphify-edge');
            }
        }
    }
    const fromGraphify = offered.length;
    for (let y = 0; y < world.height; y += 1) {
        for (let x = 0; x < world.width; x += 1) offer(x, y, null, 'any-cycle-cell');
    }

    const tried = { law: 0, reach: 0 };
    const ok = [];
    for (const cand of offered) {
        const walled = new Set([`${cand.x},${cand.y}`]);
        const lengths = {};
        const why = shortcutLawRefusal({
            width: world.width,
            height: world.height,
            walkableFor: (keys) => (x, y) => !(keys?.has(`${x},${y}`) === true) && floorAt(x, y),
            start: entrance,
            goal,
            doorKeys: walled,
            clearerKeys: [],
            name: `the shortcut at (${cand.x},${cand.y})`,
            lengths,
        });
        if (why) { tried.law += 1; continue; }
        /** ⛓ CLAUSE 3 — see the docblock. The door cell is the ONE cell that
         *  may leave the flood, because the door itself stands in it. */
        const shut = reachableFrom(world.width, world.height,
            (x, y) => !walled.has(`${x},${y}`) && floorAt(x, y), entrance);
        if (shut.size + 1 !== openReach.size
            || [...openReach].some((k) => k !== `${cand.x},${cand.y}` && !shut.has(k))) {
            tried.reach += 1;
            continue;
        }
        ok.push(Object.freeze({ ...cand, lengths: Object.freeze({ ...lengths }) }));
    }
    if (ok.length === 0) {
        return { refused: { reason: tried.reach > 0
            ? 'the-shortcut-changes-which-cells-are-reachable'
            : 'no-cell-can-carry-a-shortcut',
        detail: `${graph.edges.filter((e) => e.kind === 'graphify').length} recorded `
            + `\`graphify\` edge(s) offered ${fromGraphify} corridor cell(s) and the room `
            + `offered ${offered.length - fromGraphify} other free floor cell(s); `
            + `${tried.law} failed the SHORTCUT LAW (it is a cut, or walling it costs the `
            + `walk nothing) and ${tried.reach} would have taken some OTHER cell off the `
            + 'level-n flood. ⛓ A room with no cycle has nothing to shorten, and a room '
            + 'whose cycle is free to walk round has nothing to sell — neither is a defect. '
            + '⛔ A MAZE IS A TREE unless its kind says otherwise, so this is the ordinary '
            + 'answer on the tree kinds and the refusal to expect there.' } };
    }
    /**
     * ⛓ THE `graphify` ARM WINS WHERE BOTH PASS — arm 1's cells come FIRST in
     * `offered` and the draw is taken over the whole list, so a preference has
     * to be spelled rather than hoped for.
     */
    const preferred = ok.filter((c) => c.via === 'graphify-edge');
    /**
     * ⛔⛔ **AND THERE IS NO "PREFER THE BIGGEST SAVING" RULE, BECAUSE IT WAS
     * BUILT AND IT MOVED NOTHING.** The obvious lever for the INERT rows below
     * is to take the candidate with the largest `walled - open`; it was written,
     * run over `rooms` x {11x11, 15x15, 20x20} x seeds 1..10, and **not one of
     * the 30 cells changed** — table for table, grade for grade. ⛓ The reason
     * is geometric: in a 4-connected grid a single walled cell whose bypass runs
     * alongside it costs the walk EXACTLY TWO STEPS, so nearly every candidate
     * ties at 2 and there is nothing to prefer. (The one exception measured —
     * `rooms` seed 9 at 11x11, geometry 4/26 — was already the draw's answer.)
     * ⇒ the preference is NOT SHIPPED, per this arc's own rule that a knob
     * nobody's measurement moves is a knob nobody adjudicated (trap 449). The
     * finding is the deliverable, and it says where a bigger saving would have
     * to come from: a MULTI-CELL door, not a better choice of one cell.
     */
    const pick = rng.pick(preferred.length > 0 ? preferred : ok);

    /**
     * ⛓⛓ THE KEY GOES IN AN AREA AT KEY LEVEL **0** — ⚖ design ruling 16's
     * *"the entrance's area (precond ∅)"* read as the partition spells it. ⛔ It
     * is the honest reading of *"its item placed reachable WITHOUT it"*: a level-0
     * area is reachable with no key at all, so the without-arm's route to the key
     * cannot depend on the shortcut or on any other lock.
     */
    const boundary = new Set();
    for (const area of partition.areas) {
        for (const c of area.boundary) boundary.add(`${c.x},${c.y}`);
    }
    const free = [];
    for (const area of partition.areas) {
        if ((graph.areas[area.id]?.keyLevel ?? 0) !== 0) continue;
        for (const c of area.cells) {
            const k = `${c.x},${c.y}`;
            if (boundary.has(k) || isEnd(c)) continue;
            if (k === `${pick.x},${pick.y}`) continue;
            if (getObstacle(world, c.x, c.y) !== undefined) continue;
            if (getItem(world, c.x, c.y) !== undefined) continue;
            free.push({ x: c.x, y: c.y });
        }
    }
    if (free.length === 0) {
        return { refused: { reason: 'no-level-0-area-cell-can-hold-the-shortcut-key',
            detail: `the shortcut door went to (${pick.x},${pick.y}) and no cell of any area `
                + 'at key level 0 is free to hold `key_SC` — every one is a boundary cell '
                + '(where the tree\'s own doors go), an endpoint, or already carries '
                + 'something. ⛔ A key the player cannot reach without the door it opens is '
                + 'not a shortcut key, so the run refuses rather than placing it anywhere.' } };
    }

    /**
     * ⛓⛓⛓ **AND THE KEY HAS TO PAY FOR ITSELF — the clause the FIRST BUILD DID
     * NOT HAVE, found on the first level it placed.** `rooms` seed 5 at 11x11
     * shipped a shortcut whose GEOMETRY saves two steps (17 open, 19 walled)
     * and whose BFS plan was **21 either way**: the walk to the key cost more
     * than the door saved, so the optimal plan ignored the key entirely and the
     * differential graded the level **INERT**. ⛔ That is a lock the solver
     * walks past — decoration with a key in front of it — and shipping it under
     * the name "shortcut" would make the fifth grade unreachable on the one
     * substrate that can produce it.
     *
     * ⇒ the key cell is chosen to MINIMISE THE ROUTE THROUGH IT, exactly:
     * `d(entrance → key) + d(key → goal)` over the OPEN grid (the door is a
     * cell the player may walk once they hold the key). Two distance floods
     * answer it for every candidate at once — ⛓ `gridFlood.distancesFrom`,
     * which exists for this. And if even the best cell does not beat the LONG
     * way, the run REFUSES BY NAME rather than placing a lock nobody will use.
     *
     * ⚠ **IT IS A GRID BOUND AND NOT THE SOLVER'S ANSWER.** The BFS the
     * differential runs is over `(player, blocks, inventory)` and can differ;
     * this is the cheap necessary condition that stops the obviously-INERT
     * levels, and `mazeCostRecords` is still what grades the level that ships.
     */
    const fromEntrance = distancesFrom(world.width, world.height, floorAt, entrance);
    const fromGoal = distancesFrom(world.width, world.height, floorAt, goal);
    const through = (c) => {
        const a = fromEntrance.get(`${c.x},${c.y}`);
        const b = fromGoal.get(`${c.x},${c.y}`);
        return (a === undefined || b === undefined) ? Infinity : a + b;
    };
    let best = Infinity;
    for (const c of free) best = Math.min(best, through(c));
    if (!(best < pick.lengths.walled)) {
        return { refused: { reason: 'the-shortcut-key-costs-more-than-the-shortcut-saves',
            detail: `the shortcut at (${pick.x},${pick.y}) saves `
                + `${pick.lengths.walled - pick.lengths.open} step(s) `
                + `(${pick.lengths.open} open, ${pick.lengths.walled} walled), and the `
                + `cheapest level-0 cell that can hold \`key_SC\` puts the route through it `
                + `at ${Number.isFinite(best) ? best : 'no'} step(s) — not shorter than the `
                + `${pick.lengths.walled}-step LONG WAY. ⛔ A key that costs more to fetch `
                + 'than its door saves is a lock the solver walks past: the differential '
                + 'would grade the level INERT, which is the mechanism reporting that '
                + 'nothing reached it. Measured on `rooms` seed 5 at 11x11 before this '
                + 'clause existed: geometry 17/19, BFS plan 21 BOTH WAYS.' } };
    }
    /** ⛓ THE DRAW IS AMONG EQUALS — every cell tying at the minimum route, in
     *  the partition's own cell order. Nothing after the pick is a choice. */
    const cheapest = free.filter((c) => through(c) === best);
    /**
     * ⛔⛔ **BOTH WRITES HAPPEN HERE, AFTER BOTH REFUSALS.** The first cut put
     * the door down before the key search and a key refusal then left the world
     * holding a `door_SC` nothing could open — an unsolvable room shipped by
     * the very function whose job is to keep it solvable. ⇒ every refusal above
     * returns before anything is written, which is `realiseAreaGraph`'s own
     * clone-and-commit discipline read one function over.
     */
    const at = rng.pick(cheapest);
    setObstacle(world, pick.x, pick.y, doorIdFor(SHORTCUT_SYMBOL));
    setItem(world, at.x, at.y, keyIdFor(SHORTCUT_SYMBOL));
    return {
        door: Object.freeze({ symbol: SHORTCUT_SYMBOL, x: pick.x, y: pick.y }),
        key: Object.freeze({ symbol: SHORTCUT_SYMBOL, x: at.x, y: at.y }),
        edge: pick.edge,
        /** ⛓ WHICH ARM PLACED — `graphify-edge` or `any-cycle-cell`. See the
         *  docblock: arm 1 is D3's letter and arm 2 is what the rooms offer. */
        via: pick.via,
        /** ⛓ THE LAW'S OWN TWO NUMBERS — the GEOMETRIC saving in steps, carried
         *  out of its `lengths` sink rather than re-walked. The BFS differential
         *  is the SOLVER's account of the same fact, and a level where the two
         *  disagree in SIGN is a finding. */
        lengths: pick.lengths,
        refused: null,
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE ELEMENT BINDING — PROCGEN ELEMENTS arc 2, slice 3 (§3.3)
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⚖ design ruling 2 / arc-2 ruling 4: **ELEMENTS FIRST, CONNECTORS AROUND
 * THEM.** The gadget is instantiated and CONSTRUCTED before the carve runs, its
 * rectangle is registered as FIXED — floor AND wall — and the connector is then
 * responsible for joining its port.
 *
 * ── ⛔⛔ HOW "FIXED" IS ENFORCED, AND WHY IT IS NOT A `shared/` CHANGE ─
 *
 * ⚖ The arc-2 kickoff §2 / §9.9.3 recon, ANSWERED BY MEASUREMENT (the ELEMENTS
 * CENSUS, as-built §10.1). Today's "fixed tiles" are the entrance and the exits
 * ONLY, and they are not enough: `carveCellTiles` floors every odd/odd tile
 * whatever the fixed set says, and the tree backends knock walls down between
 * cells without consulting it. So registering the rectangle's cells as
 * pseudo-exits would NOT protect them — and `world.exits` is the GOAL set, which
 * `extractPathsAndObstacles` enumerates as Archipelago locations, so parking
 * nine fake exits there would invent nine phantom AP checks.
 *
 * ⇒ **THE CARVE RUNS EXACTLY AS IT DOES TODAY, ON THE WHOLE GRID, AND THE
 * ELEMENT'S RECTANGLE IS COMPOSITED OVER IT AFTERWARDS.** The backend receives
 * the same world, the same parameters and the same stream position it would
 * have received, so "the connector is unchanged" is literally true; what changes
 * is that its answer inside the reserved rectangle is DISCARDED. That is the
 * same outcome a `world.fixed` set would produce, without a submodule change and
 * without any backend learning a new concept.
 *
 * ⛔ THE PRICE, SAID PLAINLY: the "the carve did not enter the rectangle" check
 * ⚖ §3.3 asks for is then TRUE BY CONSTRUCTION rather than by luck, so it is not
 * the gate. The gates that ARE real are (i) `demand` — every ring cell the
 * element demanded as wall IS wall when everything is done, (ii) the entrance
 * can still reach the goal, and (iii) **the guard is a CUT of the whole level**,
 * flooded with `door_A{i}` treated as wall. The non-vacuity witness is
 * `carveOverwrote`, recorded per placement: how many cells the carve HAD written
 * differently from what the element wants. The census measured it at 32-69 of 96
 * runs per kind — the registration is load-bearing on two runs in three.
 *
 * ── ⛓⛓ THE RING IS THE BINDING'S, AND `demand` IS WHY ─────────────────
 *
 * The element demands its whole outer ring be WALL (slice 2 §9.2.5), minus the
 * two cells its ports face. On a carved room that is never true — `rooms` is 73%
 * floor. Measured: with the ring left as the carve made it, `demand` is violated
 * on **every one of 1728 census runs**. ⇒ the binding WRITES the ring rather
 * than hoping for it, and `demand` is then a check that the writing was right.
 *
 * ── ⛓⛓⛓ AND THE EXIT MOUTH IS **SEALED** ─────────────────────────────
 *
 * §3.3 reads as though a connector attaches at both ports and the flag lives in
 * the area beyond the exit. Measured, that is how the guard stops being a guard:
 * with both mouths open the player walks AROUND the outside of the site from one
 * mouth to the other, and the door is not a cut in **~30%** of the runs that got
 * that far (census arm `bothjoin`: 34-40 cuts of 51-66 respected at 15x15).
 *
 * ⇒ the gadget is a ONE-MOUTH POCKET: the connector joins the ENTRY port, the
 * exit mouth is walled, and the flag sits on the element's own exit lane one
 * cell BEYOND `door_A{i}` — which is "beyond the exit port" in the only sense
 * that survives contact with a grid. The door is then a cut BY CONSTRUCTION
 * (census: 100% of respected runs), which is stated here rather than presented
 * as a finding — and it means the `is-not-a-cut` refusal is UNFALSIFIABLE on
 * real data and is driven by a unit row instead (trap 296).
 */

/** ⛓ §9.9.1's SNUG SITE: `w, h = len + SITE_MARGIN`. The element writes its
 *  WHOLE site and runs both lanes to the edge, so a generous site is a large
 *  wall blob with two long corridors. 4 is the margin the slice-2 fixtures
 *  show (`MIN_SITE` is 4, and a len-5 turns-3 gadget fits 9x9 with room). */
export const SITE_MARGIN = 4;

/**
 * ⛓ PER-INSTANCE IDS (§9.9.8). ⛔ The index is on the FIRST gadget too
 * (`button_A0`, not `button_A`): a special case for index 0 would be two
 * spellings of one id, and every one-gadget fixture would then read like the
 * shared name a second gadget does not have.
 *
 * ⛓⛓ SLICE 4 MOVED THE DEFINITION to `procgenCore/elements.js` and left this
 * RE-EXPORT, so nothing that imported it from here changed. The forcing line is
 * the lab page's EDIT PALETTE: it allocates the same three ids for a
 * hand-placed button, in `mazeRoomEditor.js`, and an import of this file there
 * would put the whole generator (the loop, the area graph, the elements) into
 * the editor's module graph for three template strings.
 */
export { guardIdsFor };

/** The RESERVED rectangle: the site plus the one-cell ring the binding writes. */
export const reservedRect = (site) => Object.freeze({
    x: site.x - 1, y: site.y - 1, w: site.w + 2, h: site.h + 2,
});

const inRect = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * ⛓⛓ EVERY LEGAL SITE, ROW-MAJOR — the list one `pick` draws from, and it is a
 * function of the ROOM and the SIZE alone (never of the carve), so the site is
 * decided before a single wall exists.
 *
 * Three conditions, each with its forcing line:
 *  1. **the RING is on the grid.** A port facing off-grid is a mouth no
 *     connector can ever reach, and the ring is what `demand` is about.
 *  2. **the RESERVED rectangle holds neither the entrance nor the goal.** Both
 *     are floor cells the level needs; the ring walls everything it covers.
 *  3. (implied by 1) the site is off the room's own border.
 */
export function elementSiteCandidates({ width, height, entrance, goal, w, h }) {
    const out = [];
    for (let y = 1; y + h <= height - 1; y += 1) {
        for (let x = 1; x + w <= width - 1; x += 1) {
            const r = reservedRect({ x, y, w, h });
            if (inRect(r, entrance.x, entrance.y) || inRect(r, goal.x, goal.y)) continue;
            out.push(Object.freeze({ x, y, w, h }));
        }
    }
    return out;
}

const NEIGHBOURS4 = Object.freeze([[0, -1], [0, 1], [-1, 0], [1, 0]]);

/**
 * ⛓⛓⛓ **IS THE GUARD A CUT OF THE LEVEL?** — the one question that decides
 * whether a placed gadget is a puzzle or a decoration (⚖ design ruling 17).
 *
 * With the guard door treated as WALL, the cell the guarded item goes on must be
 * UNREACHABLE from the entrance; with it walkable, reachable. It reads TILES
 * only, exactly like the pre-check: whether the block can actually be pushed
 * onto the button is the ORACLE's question and the skeleton solve asks it.
 *
 * ⛔ EXPORTED, AND THAT IS DELIBERATE. The binding seals the exit mouth, so on
 * generated levels this is TRUE BY CONSTRUCTION — measured at 100% of the 1728
 * census runs that got this far — and a refusal nobody can reach on real data is
 * a guard with no gate (trap 296). The unit row that grades the RULE builds a
 * room with a second way in and asks this function directly.
 */
export function guardIsCut(world, { door, flag, entrance }) {
    const { width, height } = world;
    const floorAt = (x, y) => getTile(world, x, y) === TILE_FLOOR;
    if (!connected(width, height, floorAt, entrance, flag)) return false;
    const doorless = (x, y) => floorAt(x, y) && !(x === door.x && y === door.y);
    return !connected(width, height, doorless, entrance, flag);
}

/**
 * ⛓⛓⛓ **THE CONNECTOR JOINS THE PORT** (⚖ ruling 4; design §4.3: *"
 * `connectFixedTiles` already L-carves to fixed tiles — that is the seam"*).
 *
 * `connectFixedTiles` does this for the entrance and each exit and cannot be
 * asked to do it for a mouth, because a mouth is not an exit (see the section
 * docblock). So the binding runs the same idea: the SHORTEST tunnel from the
 * mouth to floor the entrance already reaches, breadth-first in the one
 * neighbour order, **never entering the reserved rectangle**.
 *
 * ⛔ IT CANNOT OPEN A SECOND WAY IN, and that is why a second carve is safe
 * here where arc 1 refused one: every cell it writes is outside the reserved
 * rectangle, and the site is walled on every side but the entry port. The
 * `demand` check afterwards is what says so rather than this sentence.
 *
 * @returns {{cells}|{refused}} the carved tunnel (possibly empty when the carve
 *   already reached the mouth), or a refusal BY NAME.
 */
function joinPortToCarve(world, { mouth, reserved, entrance }) {
    const { width, height } = world;
    const live = reachableFrom(width, height,
        (x, y) => getTile(world, x, y) === TILE_FLOOR, entrance);
    if (live.has(`${mouth.x},${mouth.y}`)) return { cells: Object.freeze([]) };
    const parent = new Map([[`${mouth.x},${mouth.y}`, null]]);
    const queue = [mouth];
    let hit = null;
    while (queue.length && hit === null) {
        const p = queue.shift();
        for (const [dx, dy] of NEIGHBOURS4) {
            const nx = p.x + dx;
            const ny = p.y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            if (inRect(reserved, nx, ny)) continue;
            const k = `${nx},${ny}`;
            if (parent.has(k)) continue;
            parent.set(k, `${p.x},${p.y}`);
            if (live.has(k)) { hit = k; break; }
            queue.push({ x: nx, y: ny });
        }
    }
    if (hit === null) {
        return { refused: { reason: 'the-entry-port-cannot-be-joined',
            detail: `the gadget's entry mouth (${mouth.x},${mouth.y}) has no route to any `
                + 'floor the entrance reaches that stays outside the reserved rectangle. ⛓ The '
                + 'common cause is a mouth ON THE ROOM\'S BORDER facing outward: the only cell '
                + 'a tunnel could start from is off the grid. The site is drawn before the '
                + 'element picks its port directions, so this is decided after the fact and '
                + 'REFUSED rather than redrawn.' } };
    }
    const cells = [];
    /**
     * ⛔ THE WALK STOPS **BEFORE** THE MOUTH. The chain ends at the mouth (its
     * parent is `null`), and the mouth is a RING cell — inside the reserved
     * rectangle, and already written as floor by the ring pass. Including it
     * would make "the tunnel never enters the reserved rectangle" false for
     * every joined gadget, which is how the test found this line.
     */
    for (let k = parent.get(hit); parent.get(k) !== null; k = parent.get(k)) {
        const [cx, cy] = k.split(',').map(Number);
        setTile(world, cx, cy, TILE_FLOOR);
        cells.push(Object.freeze({ x: cx, y: cy }));
    }
    return { cells: Object.freeze(cells.reverse()) };
}

/**
 * ⛓⛓⛓ **THE COMPOSITE + EVERY CHECK ON THE WAY OUT** (trap 272's shape).
 *
 * Writes the element's rectangle over the carve, walls the ring, joins the entry
 * port, stamps the gadget's entities and its two library entries — then asks the
 * three questions that can actually fail. ⛔ Every failure is a GRADED REFUSAL
 * with a name the census counts and the CLI prints; the caller runs this on a
 * CLONE and commits only on success, so a refusal leaves the carved room exactly
 * as the carve left it (arc 1's rule, one layer out).
 *
 * @returns {{placed}|{refused}}
 */
function compositeElement(world, { site, placement, ids, entrance, goal }) {
    const { width, height } = world;
    const reserved = reservedRect(site);
    const port = (role) => placement.ports.find((p) => p.role === role);
    const entryPort = port('entry');
    const exitPort = port('exit');
    const mouthOf = (p) => ({ x: p.x + DIR_DELTA[p.dir].dx, y: p.y + DIR_DELTA[p.dir].dy });
    const entryMouth = mouthOf(entryPort);

    /** ⛓ THE NON-VACUITY WITNESS: how many cells the carve had made different
     *  from what the element wants. `0` would mean the registration decided
     *  nothing on this seed and the check below proves nothing about it. */
    let carveOverwrote = 0;
    for (const t of placement.tiles) {
        if (getTile(world, t.x, t.y) !== t.tile) carveOverwrote += 1;
        setTile(world, t.x, t.y, t.tile);
    }
    /**
     * ⛔ THE RING IS WALL EXCEPT THE ENTRY MOUTH — the exit mouth is SEALED
     * (see the section docblock: with it open the player walks round the site
     * and the door stops being a cut on ~30% of runs).
     */
    const entryKey = `${entryMouth.x},${entryMouth.y}`;
    for (let y = reserved.y; y < reserved.y + reserved.h; y += 1) {
        for (let x = reserved.x; x < reserved.x + reserved.w; x += 1) {
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            if (inRect(site, x, y)) continue;
            setTile(world, x, y, `${x},${y}` === entryKey ? TILE_FLOOR : TILE_WALL);
        }
    }

    const joined = joinPortToCarve(world, { mouth: entryMouth, reserved, entrance });
    if (joined.refused) return joined;

    // ── (i) `demand` — the element's own claim about what it does not write ──
    for (const d of placement.demand) {
        if (d.x < 0 || d.y < 0 || d.x >= width || d.y >= height) continue;
        if (`${d.x},${d.y}` === entryKey) continue;
        const want = d.must === 'floor' ? TILE_FLOOR : TILE_WALL;
        if (getTile(world, d.x, d.y) !== want) {
            return { refused: { reason: 'the-elements-demand-is-not-met',
                detail: `the gadget demands ${d.must} at (${d.x},${d.y}) and the finished room `
                    + 'has the other. ⛓ The binding WRITES the ring, so this is a check that '
                    + 'the writing was right — the element\'s demand and the binding\'s '
                    + 'reserved rectangle are two statements of one fact and this is where '
                    + 'they are made to agree (trap 272).' } };
        }
    }

    const floorAt = (x, y) => getTile(world, x, y) === TILE_FLOOR;
    // ── (ii) the room still works ───────────────────────────────────
    if (!connected(width, height, floorAt, entrance, goal)) {
        return { refused: { reason: 'the-reserved-rectangle-seals-the-room',
            detail: `walling the gadget's ring cut every floor route from the entrance `
                + `(${entrance.x},${entrance.y}) to the goal (${goal.x},${goal.y}). ⛔ The `
                + 'answer is a bigger room or a smaller gadget, never a hole punched through '
                + 'the ring — that hole would be the second way in the door is supposed to be '
                + 'the only alternative to.' } };
    }

    // ── (iii) THE GUARD IS A CUT OF THE LEVEL ───────────────────────
    const doorCell = placement.entities.obstacles[0];
    const d = DIR_DELTA[exitPort.dir];
    const flagCell = Object.freeze({ x: doorCell.x + d.dx, y: doorCell.y + d.dy });
    if (!floorAt(flagCell.x, flagCell.y)) {
        return { refused: { reason: 'the-cell-beyond-the-guard-door-is-not-floor',
            detail: `(${flagCell.x},${flagCell.y}) is one step beyond ${ids.door} along the `
                + 'exit lane and is not floor. The element carves that lane, so this is a '
                + 'defect in the placement rather than a fact about the room.' } };
    }
    if (!guardIsCut(world, { door: doorCell, flag: flagCell, entrance })) {
        return { refused: { reason: 'the-guard-is-not-a-cut-of-the-level',
            detail: `with ${ids.door} treated as WALL the entrance still reaches `
                + `(${flagCell.x},${flagCell.y}), where the guarded item goes. ⛓ THE DOOR IS `
                + 'THE POINT (⚖ design ruling 17): a guard the player can walk around is a '
                + 'decoration, and the block would never have to be pushed.' } };
    }

    // ── the ENTITIES and the two library entries ────────────────────
    for (const b of placement.entities.blocks) setBlock(world, b.x, b.y);
    for (const b of placement.entities.buttons) setButton(world, b.x, b.y, ids.button);
    for (const o of placement.entities.obstacles) setObstacle(world, o.x, o.y, ids.door);
    /**
     * ⛓ §8.12.5, spent: `symbols.holds = ['sw_A']` becomes a `buttonLib` entry
     * and an `obstacleLib` `combo_list`. ⛔ No new clearance type, and ⛔ no
     * base button library — every button id is per-instance (slice 1 ⚖ Q1).
     */
    world.buttonLib = { ...(world.buttonLib ?? {}),
        [ids.button]: { id: ids.button, kind: 'button', holds: ids.hold } };
    world.obstacleLib = { ...world.obstacleLib,
        [ids.door]: {
            name: `Guard Door ${ids.door}`,
            id: ids.door,
            clear_set_type: 'combo_list',
            clear_set: [[ids.hold]],
            color: '#b07f3f',
            feature: 'element_guard',
        } };

    return { placed: Object.freeze({
        site: Object.freeze({ ...site }),
        ports: Object.freeze(placement.ports.map((p) => Object.freeze({ ...p }))),
        entryMouth: Object.freeze(entryMouth),
        block: Object.freeze({ ...placement.entities.blocks[0] }),
        button: Object.freeze({ ...placement.entities.buttons[0], id: ids.button }),
        door: Object.freeze({ x: doorCell.x, y: doorCell.y, id: ids.door }),
        flagCell,
        ids,
        areaCells: placement.area.cells,
        tunnel: joined.cells,
        carveOverwrote,
        cost: Object.freeze({ ...placement.cost }),
    }) };
}

/* ══════════════════════════════════════════════════════════════════════
 * THE LEVEL MODEL — kickoff §3.2's first injection
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ THE MAZE OFFERS **EVERY** KIND, and it is the only binding that can: the
 * two simulator-bound backends (`random_walls`, `corridor_only`) are its own.
 * Stated as a derivation rather than a list so a kind added to the table
 * arrives here without a second edit.
 */
export const MAZE_SKELETON_KINDS = Object.freeze(kindsOffered({ simulator: true }));

/**
 * @param {object} o
 * @param {number} o.seed        the level's identity; the goal cell is its
 *                               first consequence
 * @param {number} [o.width]     overrides `MAZE_DEFAULTS.width`
 * @param {number} [o.height]    overrides `MAZE_DEFAULTS.height`
 * @param {object} [o.defaults]  see `MAZE_DEFAULTS`
 * @param {object} [o.skeleton]  `{kind}` — ⛓ CONSTRUCTIVE-MODE slice 5. The
 *   default is the OPEN ROOM this binding has always built; any other kind
 *   carves with the maze backend the kind names. See `skeletonKinds.js`.
 * @param {object} [o.areas]  `{keys[, params]}` — ⛓ PROCGEN ELEMENTS arc 1
 *   slice 2. ⛔ The default is `{keys: 0}` and at `keys: 0` NOTHING below runs:
 *   no partition, no `buildAreaGraph` call, no draw. See `areaSpec.js`.
 * @param {object} [o.elements]  `{name[, params]}` — ⛓ PROCGEN ELEMENTS arc 2
 *   slice 3. ⛔ The default is `{name: 'none'}` and at `none` NOTHING runs: no
 *   site is drawn, no gadget is constructed, no draw. See `elementSpec.js`.
 */
export function mazeModel({
    seed, width, height, defaults = MAZE_DEFAULTS, skeleton: skeletonSpec = DEFAULT_SKELETON,
    areas: areaSpec = DEFAULT_AREAS, elements: elementSpec = DEFAULT_ELEMENTS,
} = {}) {
    const d = Object.freeze({
        ...MAZE_DEFAULTS,
        ...defaults,
        ...(width === undefined ? {} : { width }),
        ...(height === undefined ? {} : { height }),
    });
    if (!Number.isInteger(d.width) || !Number.isInteger(d.height)
        || d.width < 2 || d.height < 2) {
        fail(`procgenMaze: the room must be at least 2x2 integer tiles, got `
            + `${d.width}x${d.height}.`);
    }
    /**
     * ⛔ THE GOAL CELL IS DRAWN FROM ITS OWN STREAM, not from the loop's — the
     * same law `procgenSeedling` states: the room is built before the loop
     * starts, so its goal must not depend on how many templates were drawn
     * afterwards, or "same seed, same level" would be true only for one set of
     * bounds.
     *
     * ⛓⛓ **AND IT IS THE ROOM STREAM'S FIRST DRAW, WHICH IS SLICE 5's WHOLE
     * REASON FOR THE ORDER** (⚖ kickoff §3.4). When a carver arrives as a
     * `skeleton()` kind it draws AFTER this, so the goal of seed s under kind K
     * is the goal of seed s under the open room — the constructive kinds do not
     * expire this slice's seed→level pairs. Mirrors Seedling exactly, where the
     * goal is `roomRng`'s first `pick` for the same reason.
     */
    const roomRng = rngFor(seed);
    const grid = { width: d.width, height: d.height };
    const goalCandidates = allCells(grid)
        .filter((c) => !(c.tx === d.entrance.x && c.ty === d.entrance.y));
    const goalCell = Object.freeze(roomRng.pick(goalCandidates));

    /**
     * ── ⛓⛓⛓ SLICE 5: THE CARVE, AND WHY IT HAPPENS **HERE** RATHER THAN IN
     *    `skeleton()` ────────────────────────────────────────────────────
     *
     * ⛔ THE CARVE SPENDS DRAWS, AND `skeleton()` IS CALLED MORE THAN ONCE.
     * `generateLevel` calls it once, but `mazeLab.generateStep(0)` calls it for
     * the page and `loadPayload` builds a second model — so a `skeleton()` that
     * carved on each call would hand out a DIFFERENT room every time from the
     * same seed, because `roomRng` would have advanced. Carving once, at model
     * construction, makes `skeleton()` a pure accessor: it clones the template
     * and spends nothing.
     *
     * ⛓ THE DRAW ORDER **IS** THE IDENTITY (⚖ kickoff §3.4): the goal cell is
     * drawn ABOVE, from the room stream's first draw, and the backend's draws
     * come after it. So the goal of seed s under kind K is the goal of seed s
     * under `empty`, and the constructive kinds do not expire slice 2's
     * seed→level pairs. `procgenMaze.test.js` drives exactly that.
     *
     * ⛔ AT THE DEFAULT KIND NOTHING RUNS. `empty` is not "the `empty` backend"
     * — it is the open room `createWorld` already returns — so the byte-identity
     * gate is not a comparison, it is a code path that never executes.
     *
     * ⚠ THE ENTRANCE (0,0) AND THE GOAL ARE **OFF-LATTICE** on an odd room:
     * `cellGrid` puts its cells at odd coordinates, and (0,0) is neither. Every
     * tree backend ends its `run` with `connectFixedTiles`, which L-carves each
     * fixed tile to its nearest cell (x first, then y) — so the entrance and
     * the goal are attached to the spanning tree rather than stranded, and no
     * code here does that work a second time. ⛔ `repairConnectivity` is NOT
     * called from here for any kind: the two tree backends are connected by
     * construction and `recursive_division` calls it inside its own `run`.
     */
    const skeletonKind = assertKind(skeletonSpec?.kind ?? DEFAULT_SKELETON_KIND,
        { simulator: true, substrate: 'the maze binding' });
    /**
     * ⛓⛓ SLICE 7 — the kind's declared parameters, normalized ONCE. Refuses an
     * undeclared key or an out-of-domain value BY NAME before any grid exists.
     */
    const skeletonSpecNorm = normalizeSkeleton({
        kind: skeletonKind, params: skeletonSpec?.params ?? {},
    });
    let template = createWorld(d.width, d.height, {
        entrance: { x: d.entrance.x, y: d.entrance.y },
        exits: [{ exit_id: d.goalExitId, x: goalCell.tx, y: goalCell.ty }],
    });
    /**
     * ⛓ SLICE 7 — `margin: 0`. The maze room has NO wall ring (its entrance is
     * the corner tile (0,0)), so every cell including the border is carvable,
     * and a stamping post-processor may write there. Seedling passes 1 for the
     * opposite reason; neither number is a default.
     */
    /**
     * ── ⛓⛓⛓ PROCGEN ELEMENTS ARC 2, SLICE 3: **THE ELEMENT, CONSTRUCTED
     *    BEFORE THE CARVE** (⚖ design ruling 2, arc-2 ruling 4) ──────────
     *
     * ⛓ **THE DRAW ORDER, DECLARED** (design §4.8; the order IS the identity):
     *   1 the goal cell     — the room stream's FIRST draw, ⛔ UNCHANGED
     *   2 `instantiate`     — the element's own parameters, in SCHEMA order.
     *                         A parameter the spec NAMED is an override and
     *                         spends no draw; one it omitted is drawn.
     *   3 the SITE          — ONE `pick` over the legal snug rectangles
     *   4 `construct(site)` — the gadget's geometry, from the SAME stream
     *   5 the carve         — the backend + its post-processors, ⛔ UNCHANGED
     *                         code, at a stream position 2-4 have moved
     *   6 the composite     — spends NO draw (it writes tiles)
     *   7-9 the area block  — partition / graph / realisation, as arc 1 left it
     *
     * ⛔ **AND `len` IS DRAWN BEFORE THE SITE, WHICH IS A DELTA AGAINST §3.3.**
     * §3.3 puts the site first ("ELEMENT sites drawn + `construct`"). It cannot
     * be: the site must be SNUG (§9.9.1) and snug means `len + SITE_MARGIN`, so
     * the size is not known until the parameter is. The two draws are therefore
     * in the only order that can work, and it is written down here rather than
     * discovered from a stack trace.
     *
     * ⛔ AT `name: 'none'` NONE OF 2-4 OR 6 HAPPENS. Not "runs and returns
     * early" — the branch is not entered, no element is instantiated,
     * `construct` is never called and the rng is not touched, so every per-kind
     * CLI md5 and `dump-maze-byteidentity` are unchanged by a code path that
     * does not execute (⚖ arc-2 ruling 5). `procgenMazeElements.test.js` drives
     * that with a COUNTING SPY rather than by comparing tiles.
     */
    const elementSpecNorm = normalizeElementSpec(elementSpec ?? DEFAULT_ELEMENTS);
    const elementValues = resolveElementSpec(elementSpecNorm);
    const entrancePos = { x: d.entrance.x, y: d.entrance.y };
    const goalPos = { x: goalCell.tx, y: goalCell.ty };
    let elementPlan = null;
    let elementRefusal = null;
    if (elementValues.name !== ELEMENTS_NONE
        && !MAZE_ELEMENT_HEADS.includes(elementValues.name)) {
        /**
         * ⛔ A HEAD THE MAZE DOES NOT BIND is refused BY NAME, before anything
         * is instantiated and with no draw spent. `ELEMENT_TABLE` is shared
         * with Seedling, so `killgate` / `chamber` / … parse fine here; before
         * this branch they fell through to the guard's sizing and refused as
         * "a len=undefined gadget needs a NaNxNaN site".
         */
        elementRefusal = { reason: 'the-element-is-not-a-maze-element',
            detail: `"${elementValues.name}" is a declared element, but the maze binds only `
                + `[${MAZE_ELEMENT_HEADS.join(', ')}]; the other heads are Seedling's. `
                + `Use --elements=${MAZE_ELEMENT_HEADS[0]} (or none) here, or build the `
                + 'level on the Seedling substrate.' };
    } else if (elementValues.name !== ELEMENTS_NONE) {
        const entry = ELEMENT_TABLE[elementValues.name];
        const drawsBefore = roomRng.draws;
        const concrete = entry.element.instantiate(roomRng,
            namedParams(elementSpecNorm, { elementOnly: true }));
        const size = concrete.params.len + SITE_MARGIN;
        const sites = elementSiteCandidates({
            width: d.width, height: d.height, entrance: entrancePos, goal: goalPos,
            w: size, h: size,
        });
        if (sites.length === 0) {
            elementRefusal = { reason: 'no-site-fits-this-room',
                detail: `a len=${concrete.params.len} gadget needs a ${size}x${size} site with a `
                    + `one-cell ring around it, and no such rectangle fits inside the `
                    + `${d.width}x${d.height} room while leaving the entrance `
                    + `(${entrancePos.x},${entrancePos.y}) and the goal (${goalPos.x},`
                    + `${goalPos.y}) outside it. ⛔ The answer is a bigger room or a shorter `
                    + 'gadget — the ELEMENTS CENSUS says 15x15 is the honest default for '
                    + 'elements and 11x11 refuses every len=4 run.' };
        } else {
            const site = roomRng.pick(sites);
            /**
             * ⛓⛓⛓ **THE STREAM POSITION AT `construct`, AND IT IS NOT
             * `drawsBefore` — WHICH IS A CORRECTION TO §9.9.6.** The residue
             * says a record of an element is `{params, seed}`. It is not quite:
             * the SITE PICK sits BETWEEN `instantiate` and `construct`, both of
             * which draw from the same stream, so a rebuild that replays
             * `instantiate` then `construct` lands one draw early and produces
             * a DIFFERENT gadget. Measured, not reasoned: the first rebuild test
             * put the block at (9,5) where the level has it at (7,3).
             *
             * ⇒ the record is `{params, site, drawsAtConstruct}` plus the
             * level's seed: advance a fresh `rngFor(seed)` by
             * `drawsAtConstruct`, instantiate with every parameter as an
             * OVERRIDE (which spends no draw), and construct on the recorded
             * site. `drawsBefore` is kept beside it because it is what says
             * where the element's whole draw span began.
             */
            const drawsAtConstruct = roomRng.draws;
            const placement = concrete.construct(site);
            if (placement.refused) {
                elementRefusal = { reason: placement.refused.reason,
                    detail: `${placement.refused.detail} (site ${site.w}x${site.h} at `
                        + `(${site.x},${site.y}))` };
            } else {
                elementPlan = { concrete, site, placement, drawsBefore, drawsAtConstruct,
                    ids: guardIdsFor(0), params: concrete.params };
            }
        }
    }

    const carve = skeletonKind === DEFAULT_SKELETON_KIND
        ? null : carveSkeleton(skeletonKind, template, roomRng, {
            params: skeletonSpecNorm.params ?? {}, margin: 0,
        });

    /**
     * ⛔ THE COMPOSITE RUNS ON A **CLONE** AND IS COMMITTED ONLY ON SUCCESS —
     * arc 1's rule, one layer out. A refusal here leaves the CARVED room exactly
     * as the carve left it, so a seed whose gadget cannot be joined produces a
     * perfectly ordinary maze level with `elements.refused` set, rather than
     * `levelGenerator`'s step-0 throw about a broken room builder.
     *
     * ⚠ THE DRAWS ARE SPENT EITHER WAY. A refused element still moved the
     * stream, so `--elements=guard` at a refusing seed is a DIFFERENT level from
     * `--elements=none` at the same seed. That is declared, not accidental: the
     * level's identity is (seed, skeleton, areas, elements) and always was.
     */
    let elementInfo = Object.freeze({
        spec: elementSpecNorm, ran: false, placed: Object.freeze([]),
        refused: elementRefusal ? Object.freeze(elementRefusal) : null,
    });
    if (elementPlan) {
        const candidate = cloneWorld(template);
        const out = compositeElement(candidate, {
            site: elementPlan.site, placement: elementPlan.placement, ids: elementPlan.ids,
            entrance: entrancePos, goal: goalPos,
        });
        if (out.refused) {
            elementInfo = Object.freeze({
                spec: elementSpecNorm, ran: false, placed: Object.freeze([]),
                refused: Object.freeze(out.refused),
            });
        } else {
            template = candidate;
            elementInfo = Object.freeze({
                spec: elementSpecNorm,
                ran: true,
                placed: Object.freeze([Object.freeze({
                    element: elementPlan.concrete.name,
                    family: elementPlan.concrete.family,
                    instance: elementPlan.concrete.instance,
                    index: 0,
                    /** ⛓ §9.9.6 — A RECORD OF AN ELEMENT IS `{params, seed}`.
                     *  The seed is the LEVEL's, and `drawsBefore` is where in
                     *  its room stream this gadget started drawing: advance a
                     *  fresh `rngFor(seed)` that many draws and the same
                     *  `instantiate` + `construct` rebuild it exactly. That is
                     *  what makes `{params, drawsBefore}` a full record and
                     *  `{params}` alone not one. */
                    params: Object.freeze({ ...elementPlan.params }),
                    drawsBefore: elementPlan.drawsBefore,
                    drawsAtConstruct: elementPlan.drawsAtConstruct,
                    binds: elementValues.binds,
                    ...out.placed,
                })]),
                refused: null,
            });
        }
    }

    /**
     * ── ⛓⛓⛓ PROCGEN ELEMENTS ARC 1, SLICE 2: **THE AREA BINDING**, HERE AND
     *    IN THIS ORDER ─────────────────────────────────────────────────
     *
     * ⛓ **THE DRAW ORDER, DECLARED** (design §4.8; the order IS the identity):
     *   1 the goal cell        — the room stream's FIRST draw, UNCHANGED
     *   2 the carve            — the backend + its post-processors, UNCHANGED
     *   3 the partition        — spends NO draw (it reads tiles)
     *   4 `buildAreaGraph`     — its own declared five phases (slice 1 §8.2)
     *   5 the realisation      — one `pick` per SYMBOL, in symbol order, for
     *                            the key cell. The doors draw NOTHING (every
     *                            boundary cell of a locked area takes one) and
     *                            there is no second carve, so `graphify` spends
     *                            no realisation draw either.
     *
     * ⛔ AND AT `keys: 0` NONE OF 3-5 HAPPENS. Not "runs and returns early" —
     * the branch is not entered, the partition is not computed, the module is
     * not called and the rng is not touched, so the per-kind CLI md5s and
     * `dump-maze-byteidentity` are unchanged by a code path that does not
     * execute (⚖ arc ruling 3, widened by slice 1 to "at <= 1 area the binding
     * does not call the module"). `procgenMazeAreas.test.js` drives that with a
     * COUNTING SPY rather than by comparing tiles.
     *
     * ⛔ EVERY FAILURE HERE IS A **GRADED REFUSAL**, never a throw: the room
     * keeps its carved skeleton, `areas.refused` names the reason, and the CLI
     * and the lab page can print it. A throw would turn "this seed's partition
     * cannot host two keys" into a crash in the room builder.
     */
    const areaSpecNorm = normalizeAreaSpec(areaSpec ?? DEFAULT_AREAS);
    const areaValues = resolveAreaSpec(areaSpecNorm);
    let areaInfo = Object.freeze({
        spec: areaSpecNorm,
        ran: false,
        calledModule: false,
        partition: null,
        graph: null,
        doors: Object.freeze([]),
        keys: Object.freeze([]),
        refused: null,
    });
    /**
     * ⛓⛓ arc 2 slice 3 — THE ELEMENT'S AREA IS **DECLARED** INTO THE PARTITION
     * (§9.9.5), with the id `E{index}`. Its mouths are its ports: the entry port
     * is its one boundary cell (the exit mouth is sealed), so the adjacency it
     * joins is whatever the entry tunnel reaches.
     */
    const declaredAreas = elementInfo.ran
        ? elementInfo.placed.map((p) => ({ id: `E${p.index}`, cells: p.areaCells }))
        : [];
    if (areaValues.keys > 0) {
        const partition = partitionMazeAreas(template, {
            entrance: entrancePos, goal: goalPos, declared: declaredAreas,
        });
        const summary = Object.freeze({
            areaCount: partition.areas.length,
            syntheticCount: partition.areas.filter((a) => a.synthetic).length,
            adjacencyCount: partition.adjacency.length,
            corridorComponents: partition.corridorComponents.length,
            entranceArea: partition.entranceArea,
            goalArea: partition.goalArea,
        });
        const refuse2 = (reason, detail) => Object.freeze({
            spec: areaSpecNorm, ran: false, calledModule: false, partitionSummary: summary,
            partition, graph: null, doors: Object.freeze([]), keys: Object.freeze([]),
            refused: Object.freeze({ reason, detail }),
        });
        if (partition.areas.length <= 1) {
            /**
             * ⛓ SLICE 1's §8.8 RESIDUE 1, EXECUTED: the degenerate one-area
             * level is first-class AT THE BINDING. The module refuses
             * `entrance === goal`, and with one area they cannot differ — so a
             * partition this thin must not reach it at all.
             */
            areaInfo = refuse2('the-partition-yields-one-area-or-fewer',
                `the ${skeletonKind} room partitions into ${partition.areas.length} area(s), and `
                + 'a lock-and-key graph needs at least two. ⛓ The AREA CENSUS measured this: '
                + '`empty` is ONE area at every seed (the whole open room is a single wide '
                + 'blob), so the degenerate one-area level is what this branch protects and '
                + 'the module is NOT called.');
        } else if (partition.entranceArea === partition.goalArea) {
            areaInfo = refuse2('the-entrance-and-the-goal-share-one-area',
                `both the entrance (${entrancePos.x},${entrancePos.y}) and the goal `
                + `(${goalPos.x},${goalPos.y}) fall in area ${partition.entranceArea}. `
                + '⛔ `buildAreaGraph` refuses `entrance === goal` by name, so the binding does '
                + 'not call it — the goal is GIVEN (⚖ arc ruling 2) and moving it to a second '
                + 'area is exactly what ruling 2 forbids.');
        } else {
            const graph = buildAreaGraph({
                rng: roomRng,
                areas: partition.areas.map((a) => ({
                    id: a.id,
                    capacity: {
                        /**
                         * ⛓ A CAPACITY THE GRID CAN HONOUR. An area whose every
                         * cell is a boundary cell (where its own doors go), the
                         * entrance or the goal cannot hold a key, and telling
                         * the module BEFORE it places one is cheaper than
                         * refusing after — and it is computable now, because
                         * the boundary is a fact about the PARTITION and not
                         * about the graph.
                         */
                        /**
                         * ⛓⛓⛓ arc 2 slice 3 — AND AT `binds=item` THE GADGET'S
                         * AREA IS THE **ONLY** ONE THAT MAY HOLD A SYMBOL.
                         * ⚖ ruling 1 says the gadget GUARDS the flag switch;
                         * whether it does is decided by `placeKeys`, and the
                         * census measured that when it competes freely it wins
                         * about one accepted run in seven — six place a gadget
                         * that guards NOTHING. `capacity` is the module's own
                         * lever for exactly this (⚖ arc-1 §3.1), so the run
                         * declares it. ⛔ The acceptance it costs (35 of 96 →
                         * 10 of 96 on `rooms` at 15x15) is PUBLISHED, not
                         * bought back by widening a bound; `binds=any` is the
                         * other arm and is swept.
                         */
                        item: (elementInfo.ran && elementValues.binds === 'item'
                            ? a.kind === 'element' : true)
                            && a.cells.some((c) => !a.boundary.includes(c)
                                && !(c.x === entrancePos.x && c.y === entrancePos.y)
                                && !(c.x === goalPos.x && c.y === goalPos.y)),
                        switch: false,
                    },
                })),
                adjacency: partition.adjacency.map((e) => [e.a, e.b]),
                entrance: partition.entranceArea,
                goal: partition.goalArea,
                bounds: {
                    maxKeys: areaValues.keys,
                    graphifyProbability: areaValues.graphify,
                    allowGoalShortcut: areaValues.goalShortcut === 1,
                    maxSwitches: 0,
                },
            });
            if (graph.refused) {
                areaInfo = Object.freeze({
                    spec: areaSpecNorm, ran: false, calledModule: true, partitionSummary: summary,
                    partition, graph, doors: Object.freeze([]), keys: Object.freeze([]),
                    refused: Object.freeze({
                        reason: graph.refused.reason,
                        detail: `${graph.refused.detail} (${graph.refused.attempts} attempt(s) `
                            + `over ${partition.areas.length} area(s) at maxKeys `
                            + `${areaValues.keys}) — ⛓ \`maxKeys\` is a TARGET, not a ceiling: a `
                            + 'space that grows fewer key levels REFUSES rather than settling '
                            + 'for fewer keys (slice 1 deviation 10).',
                    }),
                });
            } else {
                /**
                 * ⛔ REALISED ONTO A **CLONE**, AND COMMITTED ONLY ON SUCCESS.
                 * A refusal at this point (a key with nowhere to go, a flood
                 * that disagrees) must leave the CARVED room exactly as it was
                 * — a half-realised room with doors and no keys would be an
                 * unsolvable skeleton, i.e. `levelGenerator`'s step-0 THROW,
                 * and the reason a reader would read is "the room builder is
                 * broken" rather than "this seed cannot host two keys". Same
                 * argument as `place`'s clone, one layer up.
                 */
                /**
                 * ⛓⛓⛓ arc 2 slice 3 — **WHICH SYMBOL THE GADGET GUARDS**, and
                 * everything downstream hangs off this one lookup: the item's
                 * id (`flag_K{n}`, not `key_K{n}`), the cell it goes on (given,
                 * beyond the door, never drawn), and the KEY LEVEL the guard's
                 * own `door_A{i}` belongs to.
                 *
                 * ⚠ At `binds=any` this can legitimately be `null` — the graph
                 * gave every symbol to some other area and the gadget guards
                 * nothing. That is a MEASURED outcome (about six accepted runs
                 * in seven), it is recorded on the placement as `guards: null`,
                 * and it is NOT a refusal: the level is fine, the gadget is
                 * scenery, and the census is where that is counted.
                 */
                const guardedBy = new Map();       // symbol -> the placement index
                const flagSymbols = new Set();
                const forcedCells = new Map();
                const doorLevels = new Map();
                for (const p of elementInfo.placed) {
                    const sym = graph.areas[`E${p.index}`]?.item ?? null;
                    if (sym === null || !graph.symbols.includes(sym)) continue;
                    guardedBy.set(sym, p.index);
                    flagSymbols.add(sym);
                    forcedCells.set(sym, p.flagCell);
                    /**
                     * ⛔ `door_A{i}`'s LEVEL IS THE GUARDED SYMBOL'S OWN, not
                     * the level of the area it sits in and not 0. `K{n}` lives
                     * in an area at key level `n`, so at every level `>= n` the
                     * terrain flood walks through the guard door — the block is
                     * inside the area and is always available — and below `n`
                     * the area is out of reach anyway. See `verifyAreaLevels`.
                     */
                    doorLevels.set(p.door.id, symbolIndex(sym) ?? 0);
                }
                const candidate = cloneWorld(template);
                const realised = realiseAreaGraph(candidate, {
                    partition, graph, rng: roomRng, entrance: entrancePos, goal: goalPos,
                    flagSymbols, forcedCells,
                });
                /**
                 * ⛓⛓⛓ **THE ITEM-LOCKED CYCLE EDGE — arc 5, slice 5 (D3).**
                 * ⛔ BEHIND ONE `if`, and `shortcut=0` is the default: at the
                 * default this whole block does not execute, spends no draw and
                 * adds no library entry, which is what keeps every committed
                 * `--areas=` payload and all nine per-kind CLI md5s
                 * byte-identical. ⚖ The `chambers=0` law, two knobs on.
                 *
                 * ⛓ IT RUNS AFTER THE TREE'S OWN REALISATION and before the
                 * library is built, for two reasons that are both about order:
                 * the candidate cells must exclude the K-doors the tree just
                 * placed (`getObstacle` is what says so), and `SC` must be in
                 * the library or `isObstacleCleared` would answer TRUE for an
                 * id it does not hold and the shortcut would open for everybody.
                 */
                const wantShortcut = areaValues.shortcut === 1 && !realised.refused;
                const shortcut = wantShortcut
                    ? realiseAreaShortcut(candidate, {
                        partition, graph, rng: roomRng, entrance: entrancePos, goal: goalPos,
                    })
                    : null;
                if (shortcut && !shortcut.refused) {
                    /** ⛔ LEVEL 0 — *"this door is not what gates an area"*. See
                     *  `realiseAreaShortcut`'s docblock for why that is a
                     *  statement about the flood rather than about the lock. */
                    doorLevels.set(doorIdFor(SHORTCUT_SYMBOL), 0);
                }
                const libs = areaLibraries(
                    shortcut && !shortcut.refused
                        ? [...graph.symbols, SHORTCUT_SYMBOL] : graph.symbols,
                    { flagSymbols,
                        obstacleBase: candidate.obstacleLib, itemBase: candidate.itemLib },
                );
                candidate.obstacleLib = libs.obstacleLib;
                candidate.itemLib = libs.itemLib;
                /**
                 * ⛓⛓ **A SHORTCUT REFUSAL DOES NOT THROW THE LEVEL AWAY**, and
                 * that is a decision rather than a leniency: the shortcut is an
                 * ADDITION to a tree that is already correct, so a room with no
                 * cycle to sell is a room that ships without one. ⛔ It is
                 * RECORDED on its own field, never folded into `refused` — a
                 * caller reading `areas.refused` must not learn "the area graph
                 * failed" about a run whose graph is fine.
                 */
                const shortcutRefused = shortcut?.refused ?? null;
                const mismatch = realised.refused
                    ? null : verifyAreaLevels(candidate, { partition, graph, doorLevels });
                if (!realised.refused && mismatch === null) template = candidate;
                areaInfo = Object.freeze({
                    spec: areaSpecNorm,
                    ran: !realised.refused && mismatch === null,
                    calledModule: true,
                    partitionSummary: summary,
                    partition,
                    graph,
                    doors: Object.freeze(realised.doors),
                    keys: Object.freeze(realised.keys),
                    /** ⛓ OMITTED at `shortcut=0` — the field does not exist on
                     *  a run that did not ask for one, so no payload moves. */
                    ...(shortcut && !shortcut.refused ? { shortcut: Object.freeze({
                        symbol: SHORTCUT_SYMBOL,
                        door: shortcut.door,
                        key: shortcut.key,
                        edge: shortcut.edge,
                        via: shortcut.via,
                        lengths: shortcut.lengths,
                    }) } : {}),
                    ...(shortcutRefused ? { shortcutRefused: Object.freeze(shortcutRefused) }
                        : {}),
                    addedObstacles: Object.freeze(Object.keys(libs.addedObstacles)),
                    addedItems: Object.freeze(Object.keys(libs.addedItems)),
                    refused: realised.refused
                        ? Object.freeze(realised.refused)
                        : (mismatch && Object.freeze({
                            reason: 'the-level-flood-disagrees-with-the-partition',
                            detail: mismatch.detail,
                            level: mismatch.level,
                            missing: mismatch.missing,
                            extra: mismatch.extra,
                        })),
                });
            }
        }
    }

    /**
     * ⛓ THE GADGET LEARNS WHAT IT GUARDS — a fact that does not exist until the
     * graph has run and the realisation has been committed, so it is written
     * here rather than at placement time. ⛔ `null` is a real answer (`binds=any`
     * with the symbol elsewhere, or no area graph at all): a gadget that guards
     * nothing is still a placed gadget, and the cost record prices it either way.
     */
    if (elementInfo.ran) {
        const symbolOf = (index) => {
            const item = areaInfo.ran ? areaInfo.graph?.areas[`E${index}`]?.item ?? null : null;
            return item !== null && areaInfo.graph.symbols.includes(item) ? item : null;
        };
        elementInfo = Object.freeze({
            ...elementInfo,
            placed: Object.freeze(elementInfo.placed.map((p) => Object.freeze({
                ...p, guards: symbolOf(p.index),
            }))),
        });
    }

    /**
     * ⛔ A **CLONE** PER CALL, because a maze world is mutable and the loop
     * hands the record straight to `place`. Two callers holding one Int8Array
     * would be the frozen-vs-mutable trap in the one object the whole run is
     * about.
     */
    const skeleton = () => cloneWorld(template);

    /**
     * ⚠ "FREE" IS FOUR CLAIMS AND THEY ARE ASKED SEPARATELY, in the order a
     * reader can act on: the cell is on the grid at all, it is neither the
     * entrance nor the goal, its tile is untouched FLOOR, and it carries no
     * obstacle and no item.
     *
     * ⛔ THE LAST TWO ARE NOT ONE CLAIM. A `door-key` template writes an
     * obstacle onto a cell whose TILE it never touches, so a later candidate
     * anchoring there would find `TILE_FLOOR` and be perfectly happy to paint a
     * wall over somebody's door. The tile check cannot see that; the overlay
     * check is what does.
     *
     * ⛔ AND THE ENTRANCE/GOAL CLAIM IS NOT DERIVABLE FROM THE OTHERS — both are
     * plain floor tiles carrying nothing. A wall dropped on the goal builds a
     * room whose refusal would be about geometry rather than about the template
     * (`procgenSeedling.freeRefusal`'s own argument, and it survives the change
     * of substrate unchanged).
     */
    const freeRefusal = (world, tx, ty) => {
        if (!(tx >= 0 && ty >= 0 && tx < world.width && ty < world.height)) {
            return `(${tx},${ty}) is not on the ${world.width}x${world.height} grid — the `
                + `cells are (0,0) to (${world.width - 1},${world.height - 1}).`;
        }
        if (tx === world.entrance.x && ty === world.entrance.y) {
            return `(${tx},${ty}) is the ENTRANCE cell. The player starts standing on it, so a `
                + 'template here would build a room whose refusal is about GEOMETRY rather '
                + 'than about the template.';
        }
        if (tx === goalCell.tx && ty === goalCell.ty) {
            return `(${tx},${ty}) is the GOAL cell. Reaching it IS the goal predicate, so a `
                + 'template here would build a room whose refusal is about GEOMETRY rather '
                + 'than about the template.';
        }
        if (getTile(world, tx, ty) !== TILE_FLOOR) {
            return `(${tx},${ty}) is not untouched FLOOR — an earlier template walled it.`;
        }
        const obstacle = getObstacle(world, tx, ty);
        if (obstacle !== undefined) {
            return `(${tx},${ty}) already carries the obstacle "${obstacle}".`;
        }
        const item = getItem(world, tx, ty);
        if (item !== undefined) {
            return `(${tx},${ty}) already carries the item "${item}".`;
        }
        return null;
    };
    const isFree = (world, tx, ty) => freeRefusal(world, tx, ty) === null;

    /**
     * ⛓⛓⛓ **WHY THIS ANCHOR IS REFUSED — `null` when it is not.**
     *
     * ⛔ ONE ADJUDICATION, TWO READERS. `legalAt` is `refusalAt(...) === null`
     * and not a second conjunction beside it: two spellings of one legality
     * rule is this repo's recorded failure mode, and the day they disagreed the
     * loop would place a template a page said was illegal (or refuse a click the
     * loop would have taken).
     *
     * ⚠ IT NAMES WHICH PART OF THE TEMPLATE WANTED THE CELL. A footprint cell
     * and a `clearance` cell are refused for the same reason and mean different
     * things — the first is the obstacle, the second is the room something
     * needs beside it — and a reader who moved the anchor one cell has to know
     * which they were fighting. (The v1 palette declares no `clearance`; the
     * branch is here because the ROW CONTRACT has the field and a rule that
     * silently ignored it would be a gate that does not gate.)
     */
    /**
     * ⛓⛓⛓ **THE CONNECTIVITY PRE-CHECK** — CONSTRUCTIVE-MODE slice 6, §3.6
     * item 2, and the maze half of a rule both bindings run over ONE flood
     * (`procgenCore/gridFlood.js`).
     *
     * *A candidate whose TILE writes disconnect the entrance from the goal is
     * refused BY NAME, before any solve.*
     *
     * ── ⛔ WHY IT IS A **LEGALITY** RULE AND NOT AN ORACLE VERDICT ─────
     *
     * The oracle already answers it — a sealed room comes back REFUSED with
     * *"no route from the entrance…"*, which is a complete answer over this
     * state space. What it does not do is answer CHEAPLY: the BEFORE yield
     * table measured 67 of Seedling's reverts as exactly this shape, one of
     * them costing a **74-second single solve**, because the corridor planner
     * runs to its dash cap before it gives up. The maze's own BFS is
     * milliseconds, so on this substrate the win is not the clock — it is that
     * `anchorsFor` stops OFFERING sealing cells at all, which is what makes the
     * two bindings run one rule rather than two policies.
     *
     * ── ⛔ WHAT IT IS SOUND FOR: **FULL-TILE TERRAIN ONLY** ────────────
     *
     * Tiles are what it reads. ⚠ OBSTACLES AND ITEMS ARE IGNORED — a `door-key`
     * writes an obstacle onto a cell whose TILE it never touches, and a flood
     * that treated a door as a wall would refuse every door the maze happily
     * keeps (§12.10: on a corridor every `door-key` is KEPT and every
     * `wall-segment` REVERTED). Whether a door is passable is the ORACLE's
     * question, because the answer depends on the key, and the key is a fact
     * about the SEARCH rather than about the grid.
     *
     * ⇒ the rule is a NECESSARY condition only: sealed ⇒ certainly unsolvable ⇒
     * refuse; not sealed ⇒ nothing claimed, and the oracle still decides.
     *
     * ── ⚖ EVERY KIND, `empty` INCLUDED — THE SCOPE IS GONE (slice 6b) ─
     *
     * Slice 6 shipped this rule KIND-SCOPED (§6.2's named default: OFF at
     * `empty`) and measured the price of widening it. ⚖ **THE USER RULED,
     * 2026-08-15** (the PROCGEN ELEMENTS design session): widen it to EVERY
     * kind; GENERATE-UI ruling 5 licenses the pair expiry. Slice 6b dropped the
     * scope on BOTH bindings. ⛔ The soundness argument above is unchanged and
     * now global — it never mentioned the skeleton, because a sealed room is
     * unsolvable however its walls got there.
     *
     * ⛓ **THE MAZE PAID NOTHING FOR IT, AND THAT WAS PREDICTED.** Slice 6
     * scanned every open room 2x2 → 11x11 over seeds 1..40 for a SINGLE palette
     * row that seals it: `2x2 0 · **3x3 29** · 4x4 0 · 5x5 0 · 6x6 0 · 7x7 0 ·
     * 11x11 0`. The default room is 11x11, so no `empty` CLI pair moves — the
     * nine per-kind roll-ups were byte-identical across this slice, `empty`
     * included (§15). 3x3 is the ONLY width where the rule can be seen at
     * `empty` at all, which is why the fixture uses one.
     */
    const sealRefusal = (world, template, tx, ty) => {
        const written = new Map((template.tiles ?? [])
            .map((w) => [`${tx + w.dx},${ty + w.dy}`, w.tile]));
        const blocking = [...written.values()].filter((t) => t !== TILE_FLOOR).length;
        // ⛔ A candidate that paints no blocking tile cannot seal anything:
        // painting FLOOR can only ADD walkable cells, so connectivity is
        // monotone in that direction and the flood would be arithmetic nobody
        // reads.
        if (blocking === 0) return null;
        const walkable = (x, y) => (written.get(`${x},${y}`) ?? getTile(world, x, y))
            === TILE_FLOOR;
        if (connected(world.width, world.height, walkable,
            { x: world.entrance.x, y: world.entrance.y },
            { x: goalCell.tx, y: goalCell.ty })) return null;
        return `"${template.instance ?? template.name}" at (${tx},${ty}): its TERRAIN would `
            + `SEAL the room — no floor path from the ENTRANCE (${world.entrance.x},`
            + `${world.entrance.y}) to the GOAL (${goalCell.tx},${goalCell.ty}) once the `
            + `${blocking} wall tile(s) it writes are painted. ⛔ The flood reads TILES only; `
            + 'obstacles and items are the ORACLE\'s question, so a door is never a wall '
            + 'here. Refused before any solve, at EVERY skeleton kind — this room is '
            + `"${skeletonKind}", and ⚖ slice 6b dropped the carved-only scope slice 6 `
            + 'shipped.';
    };

    const refusalAt = (world, template, tx, ty) => {
        for (const [part, cells] of [['FOOTPRINT', template.footprint ?? []],
            ['CLEARANCE', template.clearance ?? []]]) {
            for (const c of cells) {
                const why = freeRefusal(world, tx + c.dx, ty + c.dy);
                if (why) {
                    return `"${template.instance ?? template.name}" anchored at (${tx},${ty}) `
                        + `needs ${part} cell ${why}`;
                }
            }
        }
        /**
         * ⛔ **AFTER THE FOOTPRINT WALK**, and the order is part of the answer:
         * the walk is what refuses an off-grid cell, and a flood handed writes
         * outside the room would read `getTile` past the array (Seedling's
         * trap-255 shape, which the maze inherits by writing the rule in the
         * same place). ⛓ It is also the CHEAP check first — one bounds test per
         * footprint cell before a whole-room flood.
         */
        return sealRefusal(world, template, tx, ty);
    };
    const legalAt = (world, template, tx, ty) => refusalAt(world, template, tx, ty) === null;

    return {
        placementError: MazePlacementError,
        defaults: d,
        /** ⛓ The kind that BUILT this room, and the block a payload carries. */
        skeletonKind,
        skeletonSpec: skeletonSpecNorm,
        /** What the carve actually ran — `null` at the open room. */
        carve: carve && Object.freeze({ ...carve }),
        /**
         * ⛓ THE AREA BINDING'S WHOLE ANSWER — the spec that ran, whether the
         * module was called at all, the partition, the graph, the realised
         * doors and keys, and the REFUSAL when there is one. Slice 3's lab page
         * draws from exactly this object.
         */
        areas: areaInfo,
        /**
         * ⛓ THE ELEMENT BINDING'S WHOLE ANSWER — the spec that ran, whether a
         * gadget was placed, its site / ports / entities / cost, and the REFUSAL
         * when there is one. Slice 4's lab page draws from exactly this object.
         */
        elements: elementInfo,
        goalCell,
        /** The goal in the WORLD's own spelling, for `mazeOracle`'s predicate. */
        goalPos: Object.freeze({ x: goalCell.tx, y: goalCell.ty }),
        entranceCell: Object.freeze({ tx: d.entrance.x, ty: d.entrance.y }),
        allCells,
        isFree,
        legalAt,
        refusalAt,
        skeleton,
        /**
         * ⛓⛓⛓ ONE SHUFFLE, THEN THE FIRST `limit` LEGAL CELLS — the shape
         * `procgenSeedling.anchorsFor` established, adopted here rather than
         * re-derived, because the argument for it is about the LOOP and not
         * about Seedling: a rejection sampler ("draw a cell, test it, draw
         * again") spends an unbounded number of draws on a full room and makes
         * the draw count depend on how full the room is, so two runs of one
         * seed would agree only as long as they agreed about everything before.
         *
         * ⛔⛔ THE SHUFFLE IS OVER **EVERY** CELL OF THE GRID, NOT OVER THE FLOOR
         * CELLS, and that is the maze's own version of the byte-inertness
         * argument. A shuffle of the floor cells would shrink as the room filled
         * with walls, so the DRAW COUNT of attempt n would depend on what
         * attempts 1..n-1 kept — deterministic, but a different function of the
         * seed, and one that moves the moment a bound or a verdict changes. The
         * grid is a constant, so the cost of one shuffle is `width*height - 1`
         * draws whatever the room looks like, and `limit` only decides how far
         * down an order the stream has already fixed the walk is allowed to go.
         *
         * ⚠ THE ANCHOR'S SPELLING IS `{tx, ty}` AND THAT IS THE LOOP'S, NOT THE
         * MAZE'S. `levelGenerator` treats an anchor as opaque everywhere except
         * two abort messages and `directedAttempt`'s explicit-anchor check,
         * which read `at.tx`/`at.ty` — so `{tx, ty}` is part of the seam
         * contract even though nothing declared it as one. The maze adopts it
         * and converts at its own boundary (`place`, `goalPos`); the
         * alternative was widening the loop for a rename, which ⚖ §3.2 forbids.
         *
         * @returns {Array<{tx,ty}>} up to `limit` legal anchors IN SHUFFLE
         *   ORDER; `[]` when the whole grid refuses.
         */
        anchorsFor(world, template, rng, limit = 1) {
            if (!Number.isInteger(limit) || limit <= 0) {
                fail(`procgenMaze: anchorsFor needs a positive integer limit, got `
                    + `${JSON.stringify(limit)}. The bound is what the trace names `
                    + '(`anchorTriesPerCandidate`), so there is no value meaning "all".');
            }
            const out = [];
            for (const c of rng.shuffle(allCells(world))) {
                if (!legalAt(world, template, c.tx, c.ty)) continue;
                out.push({ tx: c.tx, ty: c.ty });
                if (out.length >= limit) break;
            }
            return out;
        },
        /**
         * ⚖ §1.2's ATOMIC PLACEMENT — tiles, obstacles and items in ONE step,
         * so a world never exists in which a door is placed and its key is not.
         * That is what removes the DFS: a candidate never needs a second
         * cooperating placement to become solvable.
         *
         * ⛔ IT CLONES FIRST (see the file docblock). The loop's REVERT is
         * "keep the old record", so a `place` that wrote into `world` would
         * leave every rejected candidate standing.
         */
        place(world, template, at) {
            const next = cloneWorld(world);
            const written = new Set();
            const claim = (dx, dy, what) => {
                const tx = at.tx + dx;
                const ty = at.ty + dy;
                if (!(tx >= 0 && ty >= 0 && tx < next.width && ty < next.height)) {
                    refuse(`procgenMaze: "${template.instance ?? template.name}" anchored at `
                        + `(${at.tx},${at.ty}) writes ${what} at (${tx},${ty}), which is off `
                        + `the ${next.width}x${next.height} grid.`);
                }
                const key = `${tx},${ty},${what}`;
                if (written.has(key)) {
                    refuse(`procgenMaze: "${template.instance ?? template.name}" writes `
                        + `${what} at (${tx},${ty}) TWICE. A doubled write is a template `
                        + 'whose two halves disagree about one cell, and the second one '
                        + 'would silently win.');
                }
                written.add(key);
                return { tx, ty };
            };
            for (const w of template.tiles ?? []) {
                const p = claim(w.dx, w.dy, 'a tile');
                setTile(next, p.tx, p.ty, w.tile);
            }
            for (const o of template.obstacles ?? []) {
                const p = claim(o.dx, o.dy, 'an obstacle');
                setObstacle(next, p.tx, p.ty, o.id);
            }
            for (const i of template.items ?? []) {
                const p = claim(i.dx, i.dy, 'an item');
                setItem(next, p.tx, p.ty, i.id);
            }
            if (written.size === 0) {
                fail(`procgenMaze: template "${template.name}" wrote NOTHING — no tiles, no `
                    + 'obstacles and no items. A template that changes no world is an '
                    + 'obstacle that obstructs nothing, and the loop would KEEP it (the room '
                    + 'still solves) and report it as a placed obstacle.');
            }
            return next;
        },
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * THE ORACLE — kickoff §3.2's second injection
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓⛓ THE BUDGET, AND IT IS A REAL ONE BECAUSE `makeBfsSolver` HAS A REAL NODE
 * CAP — `options.budget`, returning `{ok: false, reason: 'budget_exceeded',
 * expanded}` (`shared/simulatorCore.js:147,155`). ⛔ It was READ off that file
 * rather than invented: the kickoff's instruction was to classify
 * `BUDGET_EXHAUSTED` *only if* such a cap exists, and it does.
 *
 * ⚠ 20,000 DOES NOT BIND ON A v1 LEVEL AND SAYS SO. The BFS state space is
 * `cells x 2^(distinct items reachable)` — for the default 11x11 room with the
 * one-key palette that is at most `121 x 2 = 242` states, so the cap is ~80x the
 * ENTIRE space and no v1 refusal is ever budget-shaped. It is a guard against a
 * later palette with many items (the exponent is the thing that grows), not a
 * bound that shapes today's answers, and `procgenMaze.test.js` drives the class
 * with a deliberately tiny cap so it is not a verdict nobody can reach.
 */
export const DEFAULT_MAZE_BUDGET = Object.freeze({ maxExpansions: 20000 });

/**
 * ⛓⛓⛓ **THE ONE START CONSTRUCTION** — dedup finding M1 (plan §16.1).
 *
 * `createState(world)` plus the items the player STARTS with, and nothing else.
 * It was spelled out four times: the oracle's own `makeStart` (which called it
 * twice, for the BFS and for the certifying replay), and `mazeLab.planFrames`
 * and `mazeLab.planCells` on the lab page. Two of those literals boot the walk
 * a solve is CERTIFIED by and two boot the walk the page DRAWS; the day they
 * drift is the day the page animates a walk the oracle never certified — the
 * two-cost-models shape at its smallest, which is why the oracle's own docblock
 * already refused to write it twice.
 *
 * ⛔ The argument is a WORLD, not a lab state: this file is the substrate's and
 * knows nothing about `mazeLab`'s state shape. The lab passes `state.record`
 * and `state.palette?.items`.
 *
 * @param {object} world
 * @param {Iterable<string>|null} [items] ids the player starts holding; `null`
 *   (the default) is an empty inventory.
 * @returns {object} a fresh engine state
 */
export function startStateFor(world, items = null) {
    const s = createState(world);
    for (const id of items ?? []) s.inventory.add(id);
    return s;
}

export function assertMazeBudget(budget = DEFAULT_MAZE_BUDGET) {
    const b = { ...DEFAULT_MAZE_BUDGET, ...(budget ?? {}) };
    if (!Number.isInteger(b.maxExpansions) || b.maxExpansions <= 0) {
        fail(`procgenMaze: budget.maxExpansions must be a positive integer, got `
            + `${JSON.stringify(b.maxExpansions)}. The trace carries the budget THAT RAN, so `
            + 'there is no value meaning "unbounded".');
    }
    return Object.freeze(b);
}

/**
 * THE MAZE ORACLE — exact, complete over a tiny state space, milliseconds.
 *
 * ── ⛔⛔ THE CERTIFICATION IS THE **REPLAY**, NOT THE SOLVER'S OWN `ok` ──
 *
 * ⚖ Kickoff §3.2: *"the plan's end state satisfies the goal — checked, not
 * assumed."* An oracle that reported SOLVED because `reach` said so would be an
 * oracle that cannot fail, and a generator whose oracle cannot fail certifies
 * nothing. So every SOLVED verdict is produced by stepping the returned plan
 * through the ENGINE's own `step` from the same start state and asserting the
 * player ends on the goal tile.
 *
 * ⛔ A MISMATCH IS A LOUD SEAM-DEFECT THROW, not a REFUSED. `procgenOracle`'s
 * law, carried whole: a plan that does not replay is a defect in the solver,
 * the step function or this file, and a loop that filed it as "that candidate
 * didn't work out" would hide its own bugs (traps 171/173). `levelGenerator`
 * rethrows anything that is not one of the three verdicts and attaches the
 * trace, which is exactly the material a reader needs.
 *
 * ⚠ THE REPLAY IS ALSO THE EVIDENCE CHANNEL. `detectStepEvents` — the engine's
 * own pure helper, not a second reading of it — turns the walk into the
 * `records` the loop hands a `discharges(family, records)` predicate, so a
 * later directed entry can ask *"did this solve actually pick the key up and
 * cross the door?"* rather than counting keeps.
 *
 * @param {object} o.model  a `mazeModel`
 * @param {Iterable<string>} [o.items] item ids the player STARTS with (the
 *   maze's counterpart of Seedling's biome inventory). `null` is an empty
 *   inventory, which is what the v1 palette is designed against.
 */
export function mazeOracle({ model, items = null, budget = DEFAULT_MAZE_BUDGET } = {}) {
    const b = assertMazeBudget(budget);
    const goal = model.goalPos;
    const goalPred = (s) => s.player_pos.x === goal.x && s.player_pos.y === goal.y;
    /**
     * ⛔ ONE START CONSTRUCTION, CALLED TWICE. The BFS and the replay must begin
     * from the same state or the certification would be certifying a different
     * walk; a second literal here would be the two-cost-models shape at its
     * smallest. ⛓ Since S1 the construction itself is `startStateFor` — the
     * lab's `framesForActions` boots the SAME way, so the walk the page steps
     * through starts where the certified one did (dedup M1).
     */
    const makeStart = (world) => startStateFor(world, items);
    const inventory = (world) => {
        const tiles = { walls: 0 };
        for (const t of world.tiles) if (t === TILE_WALL) tiles.walls += 1;
        const say = (map) => [...map.entries()].map(([k, v]) => `${v}@(${k})`).join(', ');
        return `the world holds ${tiles.walls} wall tile(s), `
            + `${world.obstacles.size} obstacle(s) [${say(world.obstacles)}] and `
            + `${world.items.size} item(s) [${say(world.items)}]`;
    };
    return {
        budget: b,
        goalPred,
        solve(world) {
            const start = makeStart(world);
            const res = reach(world, bfsSolver, start, goalPred, { budget: b.maxExpansions });
            if (!res.ok) {
                const budgetShaped = res.reason === 'budget_exceeded';
                return Object.freeze({
                    verdict: budgetShaped ? VERDICT.BUDGET_EXHAUSTED : VERDICT.REFUSED,
                    ticks: null,
                    classifiedBy: budgetShaped
                        ? 'the BFS hit its EXPANSION cap — a claim about the SEARCH, never a '
                            + 'proof that the level is unsolvable'
                        : 'the BFS exhausted the reachable state space without touching the '
                            + 'goal — a claim about the LEVEL, and a complete one over this '
                            + 'state space',
                    reasonText: budgetShaped
                        ? `the search spent its whole budget of ${b.maxExpansions} expansion(s) `
                            + `looking for a route from the entrance (${world.entrance.x},`
                            + `${world.entrance.y}) to the goal (${goal.x},${goal.y}); `
                            + `${inventory(world)}`
                        : `no route from the entrance (${world.entrance.x},${world.entrance.y}) `
                            + `to the goal (${goal.x},${goal.y}): the search exhausted every `
                            + `reachable state after ${res.expanded} expansion(s); `
                            + `${inventory(world)}`,
                    budgetKind: budgetShaped ? 'maxExpansions' : null,
                    plan: null,
                    records: [],
                    certification: null,
                });
            }
            /**
             * ⛓ THE REPLAY — the certification, and the `records`. Both come out
             * of the same walk because they are the same walk.
             */
            const records = [];
            let s = makeStart(world);
            for (const input of res.plan) {
                const before = { x: s.player_pos.x, y: s.player_pos.y };
                const next = step(world, s, input);
                if (!next) {
                    fail(`procgenMaze: SEAM DEFECT — the BFS returned a ${res.plan.length}-step `
                        + `plan and step ${records.length + 1} ("${input}") is ILLEGAL from `
                        + `(${before.x},${before.y}). The solver and the step function `
                        + 'disagree about this world, which is a defect in one of them and '
                        + 'NOT a claim about the level. (The oracle certifies by REPLAY '
                        + 'precisely so this cannot pass as a solve.)');
                }
                for (const e of detectStepEvents(world, before, next.player_pos, next.inventory)) {
                    records.push({ ...e, turn: next.turn });
                }
                s = next;
            }
            if (!goalPred(s)) {
                fail(`procgenMaze: SEAM DEFECT — the BFS plan replayed to `
                    + `(${s.player_pos.x},${s.player_pos.y}) and the goal is `
                    + `(${goal.x},${goal.y}). \`reach\` said ok; the engine disagrees. An `
                    + 'oracle that reported this as SOLVED would be an oracle that cannot '
                    + 'fail.');
            }
            return Object.freeze({
                verdict: VERDICT.SOLVED,
                ticks: res.plan.length,
                classifiedBy: 'the maze BFS found a plan and the plan was REPLAYED through '
                    + '`step` to the goal tile — the certification is the replay, not the '
                    + 'solver\'s own `ok`',
                reasonText: null,
                budgetKind: null,
                plan: Object.freeze([...res.plan]),
                records: Object.freeze(records),
                certification: Object.freeze({
                    steps: res.plan.length,
                    expanded: res.expanded,
                    endedAt: Object.freeze({ x: s.player_pos.x, y: s.player_pos.y }),
                    collected: Object.freeze([...s.inventory].sort()),
                }),
            });
        },
    };
}

/* ══════════════════════════════════════════════════════════════════════
 * THE PALETTE v1 — kickoff §3.2's third injection
 * ══════════════════════════════════════════════════════════════════════ */

const DIRS = Object.freeze({
    N: Object.freeze({ dx: 0, dy: -1 }),
    S: Object.freeze({ dx: 0, dy: 1 }),
    E: Object.freeze({ dx: 1, dy: 0 }),
    W: Object.freeze({ dx: -1, dy: 0 }),
});

export const MAZE_TEMPLATES = Object.freeze([
    defineTemplate({
        name: 'wall-segment',
        family: 'wall',
        why: 'The plainest thing that can make a room harder: a run of wall tiles. It has no '
            + 'clearer and nothing to discharge — its whole contribution is geometry, and '
            + 'the oracle keeps it exactly when the goal is still reachable around it.',
        params: [
            { key: 'ori', domain: ['h', 'v'], default: 'h',
                why: 'Horizontal and vertical segments constrain different routes on a grid '
                    + 'whose entrance is a corner; one parameter replaces a hand-unrolled '
                    + '`-h`/`-v` pair so the two cannot drift apart.' },
            { key: 'len', domain: [1, 2, 3], default: 2,
                why: 'Up to 3 on the 11x11 default: long enough to matter (a 3-run plus the '
                    + 'grid edge already forces a detour), short enough that a segment is '
                    + 'rarely refused for running off the grid — which would report a '
                    + 'geometry bound as a palette hole.' },
        ],
        build: ({ ori, len }) => {
            const cells = Array.from({ length: len }, (_, i) => Object.freeze(
                ori === 'h' ? { dx: i, dy: 0 } : { dx: 0, dy: i },
            ));
            return {
                footprint: cells,
                tiles: Object.freeze(cells.map((c) => Object.freeze({ ...c, tile: TILE_WALL }))),
            };
        },
    }),
    defineTemplate({
        name: 'door-key',
        family: 'door',
        why: '⚖ §1.2 ATOMICALLY: the obstacle and its clearer in ONE placement, so no world '
            + 'ever holds a door whose key was never placed. ⛔ It does NOT check that the '
            + 'door is a CUT VERTEX — `mazeRoomEngine.placeGateAndKey` does that and it is '
            + 'slice 10\'s directive, not this slice\'s. Here a door the walk can walk around '
            + 'is a KEPT candidate that happens to be decoration, and the yield table (slice '
            + '6) is what will say so. Reproducing the cut-vertex check now would be a '
            + 'second spelling of it AND a pass-2 lever nobody has measured the need for.',
        params: [
            { key: 'dir', domain: ['N', 'S', 'E', 'W'], default: 'E',
                why: 'Which way the KEY lies from the door. All four, because the entrance is '
                    + 'a corner and a key on the far side of its own door is a REFUSED '
                    + 'candidate the oracle must be able to produce — an unreachable-clearer '
                    + 'case that never arose would be a palette that cannot test its own '
                    + 'atomicity.' },
            { key: 'dist', domain: [1, 2, 3], default: 1,
                why: 'How far the key sits from the door, in cells. 1 is adjacent (the key is '
                    + 'almost always on the near side); 3 is far enough to land across a '
                    + 'wall the loop placed earlier, which is where the oracle earns its '
                    + 'keep.' },
        ],
        build: ({ dir, dist }) => {
            const d = DIRS[dir];
            const door = Object.freeze({ dx: 0, dy: 0 });
            const key = Object.freeze({ dx: d.dx * dist, dy: d.dy * dist });
            return {
                footprint: Object.freeze([door, key]),
                obstacles: Object.freeze([Object.freeze({ ...door, id: 'door_red' })]),
                items: Object.freeze([Object.freeze({ ...key, id: 'key_red' })]),
            };
        },
    }),
]);

export const MAZE_PALETTE = Object.freeze({
    name: 'maze-v1',
    templates: MAZE_TEMPLATES,
    /** ⛔ The player starts empty-handed. Named rather than omitted: the oracle
     *  takes a starting inventory and `null` is a CHOICE about this palette
     *  (every door it places must be opened by a key it also placed). */
    items: null,
});

/**
 * ⛓ THE PALETTE'S STRUCTURAL CHECK, IN THE MAZE'S OWN WORDS.
 *
 * ⛔ It does NOT re-ask the questions `defineTemplate` already refuses at
 * DEFINITION time (a missing `build`, a schema that is not an array, a default
 * outside its domain, a duplicated key) or the one `levelGenerator` refuses at
 * RUN time (a row with no `instantiate`). Repeating them here would be the
 * second copy of the contract that `templateContract.js` exists to prevent.
 * What it asks are the questions only the MAZE can ask: are the tiles tiles,
 * are the ids ids, and does every write land inside the footprint the legality
 * check reserved?
 *
 * ⚠ IT WALKS EVERY ENUMERATED INSTANTIATION, not the base rows — a parameter
 * whose domain grew grows this check with it (⚖ ruling 4: a domain nobody can
 * enumerate is a domain nobody swept).
 */
export function assertMazePalette(palette = MAZE_PALETTE) {
    if (!palette?.templates?.length) {
        fail('procgenMaze: a palette with no templates is not a palette.');
    }
    const names = new Set();
    for (const base of palette.templates) {
        if (typeof base.name !== 'string' || names.has(base.name)) {
            fail(`procgenMaze: template names must be unique and non-empty — "${base.name}" `
                + 'is not. The trace keys on the name and two rows with one name would count '
                + 'as one family member twice (trap 199).');
        }
        names.add(base.name);
        for (const values of enumerateValues(base)) {
            const t = base.instantiate(null, values);
            const where = `template "${t.instance}"`;
            if (!Array.isArray(t.footprint) || t.footprint.length === 0) {
                fail(`procgenMaze: ${where} has an empty footprint — a template that occupies `
                    + 'no cell cannot be placed legally or illegally.');
            }
            const seen = new Set();
            for (const c of t.footprint) {
                const key = `${c.dx},${c.dy}`;
                if (seen.has(key)) {
                    fail(`procgenMaze: ${where} names cell (${key}) twice in its footprint. `
                        + 'The footprint is what the legality check RESERVES, so a doubled '
                        + 'cell would reserve one cell and claim two.');
                }
                seen.add(key);
            }
            const inFootprint = (w, what) => {
                if (!seen.has(`${w.dx},${w.dy}`)) {
                    fail(`procgenMaze: ${where} writes ${what} at (${w.dx},${w.dy}), which is `
                        + 'not in its own footprint. The footprint is what the legality check '
                        + 'reserves, so a write outside it would touch a cell nobody checked '
                        + 'was free.');
                }
            };
            for (const w of t.tiles ?? []) {
                inFootprint(w, 'a tile');
                if (w.tile !== TILE_FLOOR && w.tile !== TILE_WALL) {
                    fail(`procgenMaze: ${where} writes tile ${JSON.stringify(w.tile)}, and the `
                        + `grid vocabulary is TILE_FLOOR (${TILE_FLOOR}) / TILE_WALL `
                        + `(${TILE_WALL}). Anything else is an Int8Array value nothing reads.`);
                }
            }
            for (const o of t.obstacles ?? []) {
                inFootprint(o, 'an obstacle');
                if (!DEFAULT_OBSTACLES[o.id]) {
                    fail(`procgenMaze: ${where} places obstacle "${o.id}", which the obstacle `
                        + `library does not hold [${Object.keys(DEFAULT_OBSTACLES).join(', ')}]. `
                        + '⚠ `isObstacleCleared` treats an UNKNOWN id as "no gate" and returns '
                        + 'true, so a typo here would place a door that opens for everybody — '
                        + 'a gate that does not gate, and every solve would keep it.');
                }
            }
            for (const i of t.items ?? []) {
                inFootprint(i, 'an item');
                if (!DEFAULT_ITEMS[i.id]) {
                    fail(`procgenMaze: ${where} places item "${i.id}", which the item library `
                        + `does not hold [${Object.keys(DEFAULT_ITEMS).join(', ')}].`);
                }
            }
        }
    }
    return true;
}

assertMazePalette();

/* ══════════════════════════════════════════════════════════════════════
 * THE WHOLE SEAM, WIRED
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ THE AREA BLOCK A PAYLOAD CARRIES — the SPEC and the GRAPH, exactly what the
 * kickoff's §3.6/§6 asks slice 3's page to draw from. ⛔ The partition's cell
 * lists are NOT in it: they are derivable from the level's own tiles by the one
 * partition function, and a payload that carried them would be a second copy of
 * a fact the room already states (and a big one).
 */
export function areaSummaryOf(model) {
    const info = model.areas;
    return Object.freeze({
        spec: info.spec,
        ran: info.ran,
        calledModule: info.calledModule,
        partition: info.partitionSummary ?? null,
        refused: info.refused,
        doors: info.doors,
        keys: info.keys,
        /**
         * ⛓ arc 5, slice 5 — the ITEM-LOCKED CYCLE EDGE, and BOTH fields are
         * spread CONDITIONALLY so a run that did not ask for one carries
         * neither and no committed `--areas=` payload moves (trap 375: two
         * `null`s are a byte change like any other).
         * ⛔ `shortcutRefused` is apart from `refused` on purpose: the shortcut
         * is an ADDITION to a tree that is already correct, and a reader must
         * not learn "the area graph failed" about a run whose graph is fine.
         */
        ...(info.shortcut ? { shortcut: info.shortcut } : {}),
        ...(info.shortcutRefused ? { shortcutRefused: info.shortcutRefused } : {}),
        graph: info.graph && Object.freeze({
            areas: info.graph.areas,
            edges: info.graph.edges,
            symbols: info.graph.symbols,
            solutionPath: info.graph.solutionPath,
            bounds: info.graph.bounds,
            draws: info.graph.draws,
            drawsByPhase: info.graph.drawsByPhase,
            attempts: info.graph.attempts,
            refused: info.graph.refused,
        }),
    });
}

/**
 * ⛓ THE ELEMENT BLOCK A PAYLOAD CARRIES — the SPEC, what was PLACED and the
 * REFUSAL. ⛔ `areaCells` and `tiles` are NOT in it: they are derivable from the
 * level's own grid (the site rectangle plus the one partition function), and a
 * payload that carried them would be a second copy of a fact the room states.
 *
 * ⛓ `params` + `drawsBefore` is the RECORD (§9.9.6): with the level's seed they
 * rebuild this exact gadget, which `{params}` alone cannot do because the walk
 * draws from the room stream after the parameters do.
 */
export function elementSummaryOf(model) {
    const info = model.elements;
    return Object.freeze({
        spec: info.spec,
        ran: info.ran,
        placed: Object.freeze(info.placed.map((p) => Object.freeze({
            element: p.element,
            family: p.family,
            instance: p.instance,
            index: p.index,
            params: p.params,
            drawsBefore: p.drawsBefore,
            drawsAtConstruct: p.drawsAtConstruct,
            binds: p.binds,
            guards: p.guards ?? null,
            site: p.site,
            ports: p.ports,
            entryMouth: p.entryMouth,
            block: p.block,
            button: p.button,
            door: p.door,
            flagCell: p.flagCell,
            tunnel: p.tunnel,
            carveOverwrote: p.carveOverwrote,
            cost: p.cost,
        }))),
        refused: info.refused,
    });
}

/**
 * ⛓⛓⛓ **THE SOLVER-WORK RECORDS** — ⚖ design ruling 20 / arc-1 kickoff §3.4.
 *
 * *"Per placed lock/key and per kept template: BFS plan length to the goal
 * BEFORE and AFTER, nodes expanded, and (for a lock) the plan length from the
 * key to the door."*
 *
 * ⛔ **RECORD ONLY.** Nothing in this arc DECIDES on these numbers; they exist
 * so a table can exist before a dial does (§4.6: *"dials that DECIDE come after
 * a table exists"*). ⛔ AND NO WALL CLOCK — every number here is a BFS PLAN
 * LENGTH or a NODE COUNT, which are properties of the candidate and reproduce on
 * a loaded box (`feedback_wallclock_budget_breaks_determinism`).
 *
 * ── ⛓ TWO DIFFERENT "BEFORE"s, BECAUSE THEY ARE TWO DIFFERENT QUESTIONS ─
 *
 *  · an ELEMENT (a lock and its key) is measured by **ABLATION** on the FINISHED
 *    level: the same room with that symbol's doors and key removed. That is the
 *    §3.5 differential in the same breath — a `plan: null` in the WITHOUT arm is
 *    the proof that the lock is a cut, not a decoration.
 *  · a KEPT TEMPLATE is measured by **INCREMENTAL REPLAY** from the skeleton, so
 *    its BEFORE is the room the loop actually saw when it proposed the
 *    candidate. Ablating it from the finished level instead would price it
 *    against a room that did not exist when it was chosen.
 *
 * ⛔ IT SPENDS NO DRAW (`instantiate(null, params)` replays the recorded values)
 * and it runs ONLY when the area binding ran — see `generateMazeLevel`.
 */
export function mazeCostRecords({ model, budget = DEFAULT_MAZE_BUDGET, record, kept = [] }) {
    const b = assertMazeBudget(budget);
    const goal = model.goalPos;
    const solveTo = (world, pred, items = null) => {
        const start = createState(world);
        for (const id of items ?? []) start.inventory.add(id);
        const res = reach(world, bfsSolver, start, pred, { budget: b.maxExpansions });
        return Object.freeze({
            plan: res.ok ? res.plan.length : null,
            expanded: res.expanded ?? null,
            reason: res.ok ? null : (res.reason ?? 'exhausted'),
        });
    };
    const atGoal = (s) => s.player_pos.x === goal.x && s.player_pos.y === goal.y;

    const elements = [];
    const info = model.areas;
    /** ⛓ arc 2 slice 3 — which symbols were realised as FLAGS (the guarded
     *  ones), so the ablation asks for the id the world actually holds. */
    const flagSymbols = new Set((model.elements?.placed ?? [])
        .map((p) => p.guards).filter((s) => s !== null && s !== undefined));
    if (info?.ran) {
        const after = solveTo(record, atGoal);
        for (const symbol of info.graph.symbols) {
            const doors = info.doors.filter((dd) => dd.symbol === symbol);
            const key = info.keys.find((k) => k.symbol === symbol) ?? null;
            const without = cloneWorld(record);
            for (const dd of doors) clearObstacle(without, dd.x, dd.y);
            if (key) clearItem(without, key.x, key.y);
            const before = solveTo(without, atGoal);
            /**
             * ⛓⛓⛓ **THE DIFFERENTIAL — ⚖ §3.5's PROOF, AND MY FIRST DRAFT HAD
             * IT BACKWARDS.** The draft asserted that `planWithout === null`
             * *"is the cut"*. It is not, and the first run said so: removing a
             * DOOR can only ever make a level EASIER, so that arm solves at
             * every seed and would have been a claim nothing can falsify.
             *
             * ⇒ the arm that proves the lock is a cut removes **the KEY and
             * keeps the DOORS**: `planWithoutKey === null` means no route to the
             * goal survives without `key_K`, which is exactly §3.5's *"remove
             * key K from the world → the goal is unreachable"* and is a STRONG
             * grade by the PoC's own scale (§16.6). ⚠ It is `null` for every
             * symbol on the SOLUTION PATH; a symbol whose areas all sit in a
             * side branch is legitimately non-null, and the fixture says which.
             */
            const withoutKey = cloneWorld(record);
            if (key) clearItem(withoutKey, key.x, key.y);
            const cut = key ? solveTo(withoutKey, atGoal) : null;
            const doorSet = new Set(doors.map((dd) => `${dd.x},${dd.y}`));
            const keyToDoor = key && doors.length
                ? solveTo(record, (s) => doorSet.has(`${s.player_pos.x},${s.player_pos.y}`),
                    [itemIdFor(symbol, flagSymbols)])
                : null;
            elements.push(Object.freeze({
                symbol,
                doorCount: doors.length,
                doors: Object.freeze(doors.map((dd) => Object.freeze({ x: dd.x, y: dd.y }))),
                key: key && Object.freeze({ x: key.x, y: key.y, area: key.area }),
                /** BEFORE = the same room with this symbol's doors AND key gone. */
                planWithout: before.plan,
                expandedWithout: before.expanded,
                /** AFTER = the finished level. */
                planWith: after.plan,
                expandedWith: after.expanded,
                /** ⛓ THE CUT PROOF — see above. `null` = the goal needs this key. */
                planWithoutKey: cut ? cut.plan : null,
                expandedWithoutKey: cut ? cut.expanded : null,
                isCut: cut !== null && cut.plan === null,
                planKeyToDoor: keyToDoor ? keyToDoor.plan : null,
                expandedKeyToDoor: keyToDoor ? keyToDoor.expanded : null,
            }));
        }
    }

    /**
     * ⛓⛓⛓ **THE GADGET'S COST COMES FROM THE PLAN, NOT FROM ITS GEOMETRY**
     * (⚖ design ruling 20; §9.9.9). `cost.len` is how many pulls the walk spent
     * — an argument about construction. What a SOLVER actually does with the
     * finished level is a different number, and slice 2 measured that the two
     * differ: 18 of 408 gadgets finish in FEWER pushes than `len`, all at
     * `turns = 3`, because a triple fold-back carves corners that shortcut the
     * block home.
     *
     * ⛔ AND THE CERTIFICATION CLAIM IS **WHAT HELD THE DOOR**, lifted verbatim
     * from `reversePullBlock.certify.test.js` (§9.4): `pushes >= len` is FALSE
     * on real data and `pushes > 0` is INERT — the violating adjacent-door world
     * still spends a push. So the number that matters here is `heldAtDoor`: was
     * a block on the button at the instant the player FIRST entered the door
     * cell.
     *
     * ⚠ `heldAtDoor` is `null` when the winning plan never enters the door cell
     * at all — which is what an UNGUARDED gadget (`binds=any`, the symbol
     * elsewhere) looks like from the plan's side. Recorded as `null` rather than
     * as `false`, because "the route did not go through it" and "the route went
     * through it without the block" are different facts and only the second is a
     * defect.
     */
    for (const p of model.elements?.placed ?? []) {
        const r = reach(record, bfsSolver, createState(record), atGoal,
            { budget: b.maxExpansions });
        let pushes = 0;
        let heldAtDoor = null;
        const bkey = `${p.button.x},${p.button.y}`;
        let s = createState(record);
        for (const input of (r.ok ? r.plan : [])) {
            const before = (s.blocks ?? []).join(';');
            const onButton = (s.blocks ?? []).includes(bkey);
            const next = step(record, s, input);
            if (next === null) break;
            if (heldAtDoor === null
                && next.player_pos.x === p.door.x && next.player_pos.y === p.door.y) {
                heldAtDoor = onButton;
            }
            if ((next.blocks ?? []).join(';') !== before) pushes += 1;
            s = next;
        }
        elements.push(Object.freeze({
            element: p.element,
            instance: p.instance,
            family: p.family,
            index: p.index,
            params: p.params,
            drawsBefore: p.drawsBefore,
            drawsAtConstruct: p.drawsAtConstruct,
            guards: p.guards ?? null,
            site: p.site,
            /** ⛓ ⚖ ruling 20's numbers, from the PLAN. */
            cost: Object.freeze({
                pushes,
                planLength: r.ok ? r.plan.length : null,
                nodes: r.expanded ?? null,
                len: p.cost.len,
                turns: p.cost.turns,
                cells: p.cost.cells,
                /** The tunnel the connector had to dig to reach the entry port
                 *  — 0 when the carve already came to the mouth. */
                tunnel: p.tunnel.length,
                /** ⛓ THE NON-VACUITY WITNESS of the fixed registration. */
                carveOverwrote: p.carveOverwrote,
            }),
            heldAtDoor,
        }));
    }

    /**
     * ⛓⛓⛓ **THE SHORTCUT'S DIFFERENTIAL — THE FIFTH GRADE, ON THE MAZE**
     * (arc 5, slice 5, D3). ⛔ `null` unless `areas=<n>;shortcut=1` placed one,
     * so a run that did not ask for a shortcut carries no field and its bytes
     * do not move.
     *
     * ⛓ IT IS THE **SAME TWO ARMS** the symbol rows above run — the finished
     * level, and the finished level with the KEY removed and the DOOR kept —
     * and the unit is the BFS **PLAN LENGTH**, this substrate's tick analogue.
     * What differs is the expected ANSWER: a `K` symbol is a cut, so its
     * without-arm is `null` and the grade is STRONG; a shortcut is not, so its
     * without-arm SOLVES and the grade is what
     * `procgenCore/differentialGrade.gradeDifferential` says about the two plan
     * lengths — SHORTENS when the key buys a shorter walk.
     *
     * ⛔⛔ **THE ARITHMETIC IS THE SHARED ONE AND NOT A SECOND SPELLING.**
     * Seedling's `procgenRequirements.gradeOf` hands the same function TICKS on
     * the same day. Two implementations of *which arm is cheaper* is the exact
     * failure mode this repo keeps recording, and SHORTENS arriving on both
     * venues at once is when it would have got in.
     */
    let shortcut = null;
    const sc = info?.ran ? info.shortcut ?? null : null;
    if (sc) {
        const after = solveTo(record, atGoal);
        const withoutKey = cloneWorld(record);
        clearItem(withoutKey, sc.key.x, sc.key.y);
        const before = solveTo(withoutKey, atGoal);
        shortcut = Object.freeze({
            symbol: sc.symbol,
            door: sc.door,
            key: sc.key,
            edge: sc.edge,
            via: sc.via,
            planWith: after.plan,
            expandedWith: after.expanded,
            /** ⛔ THE WITHOUT-ARM KEEPS THE DOOR AND LOSES THE KEY — the same
             *  ablation `isCut` uses, and the reason it is that one is arc-1's:
             *  removing a DOOR can only make a level easier, so that arm solves
             *  at every seed and is a claim nothing can falsify. */
            planWithoutKey: before.plan,
            expandedWithoutKey: before.expanded,
            /** ⛓ THE GEOMETRIC saving, in steps, from the shortcut law's own
             *  sink — the number the plan lengths are the SOLVER's account of. */
            stepsOpen: sc.lengths?.open ?? null,
            stepsWalled: sc.lengths?.walled ?? null,
            grade: gradeDifferential({
                required: after.plan !== null && before.plan === null,
                withoutVerdict: before.plan === null ? 'REFUSED' : 'SOLVED',
                withCost: after.plan,
                withoutCost: before.plan,
            }),
        });
    }

    const byName = new Map(MAZE_TEMPLATES.map((t) => [t.name, t]));
    let world = model.skeleton();
    let prev = solveTo(world, atGoal);
    const keptCost = [];
    for (const row of kept) {
        const base = byName.get(row.template);
        if (!base) {
            fail(`procgenMaze: the kept record names template "${row.template}", which the v1 `
                + 'palette does not hold. A cost record replays the loop\'s own choices, so a '
                + 'name it cannot rebuild is a defect rather than a missing number.');
        }
        world = model.place(world, base.instantiate(null, row.params ?? {}), row.at);
        const next = solveTo(world, atGoal);
        keptCost.push(Object.freeze({
            ...row,
            cost: Object.freeze({
                planBefore: prev.plan,
                expandedBefore: prev.expanded,
                planAfter: next.plan,
                expandedAfter: next.expanded,
            }),
        }));
        prev = next;
    }
    return { elements: Object.freeze(elements), kept: Object.freeze(keptCost), shortcut };
}

/**
 * ⛓⛓⛓ **RULE-DIRECTED ON THE MAZE — `require: [K…]`** (⚖ arc kickoff §3.5,
 * design §4.5, constructive §3.10's absorbed 10-maze).
 *
 * *"The run must place every named symbol as a key level whose lock lies on the
 * solution path"* — and on the maze that is not a search: it is a QUESTION
 * asked of the level the binding already built, answered by the BFS
 * differential `mazeCostRecords` already computes.
 *
 * ── ⛓ THE PROOF, AND WHY ITS GRADE IS TRIVIALLY **STRONG** ────────────
 *
 * The confirmation is the ABLATION arm of the cost record: remove `key_K` from
 * the finished world, keep every door, re-solve. `planWithoutKey === null`
 * (i.e. `isCut`) means no route to the goal survives without that key, which is
 * §3.5's own words and a STRONG grade on the PoC's scale (§16.6).
 *
 * ⛓⛓ **AND IT IS STRONG BY CONSTRUCTION, WHICH IS SAID RATHER THAN HIDDEN.**
 * `checkAcceptable` puts the goal at the HIGHEST key level; a door
 * `door_K{L-1}` sits on EVERY boundary cell of every area at level `L`; so
 * removing `key_K{n}` seals every area of level > n, and the goal is one of
 * them. ⇒ every placed symbol is a cut, and the graded half of the differential
 * is exercised in its trivial case on this substrate. **MEASURED, not assumed**:
 * over `rooms`/`rooms;minRoom=2` at 11x11 and 15x15, keys 1 and 2, seeds 1..24,
 * **148 placed symbols, 148 cuts, 0 non-cuts** — so the
 * `the-required-symbol-is-not-a-cut` arm below did not fire once on the
 * measured corpus and is driven by a unit row instead of by luck. It is kept
 * because the property it checks is the one the directive is ABOUT, and a
 * refusal nobody can trigger today is still the honest answer if a later arc's
 * graphify (or a `goalShortcut` a future partition makes reachable at full
 * inventory) ever breaks it.
 *
 * ⛔ **NO BOUND IS WIDENED TO MEET A DIRECTIVE, AND THERE IS NO RETRY LOOP.**
 * `?require=K1` with `?areas=1` is a REFUSED run naming the key count it was
 * given; a graph that refused is a refused run carrying the graph's own reason
 * VERBATIM.
 *
 * @param {object} o
 * @param {string[]|null} o.require   the asked symbols, in the caller's order
 * @param {object} o.areas            `model.areas`
 * @param {object[]} o.elements       `mazeCostRecords(...).elements` (empty when
 *   the area binding did not run — the refusal then names that, not the cut)
 * @returns {null | {asked, met, refused}} `null` when nothing was asked, so a
 *   run without a directive carries no field and its bytes do not move.
 */
export function requireOutcome({ require = null, areas, elements = [] } = {}) {
    const asked = Object.freeze([...(require ?? [])]);
    if (asked.length === 0) return null;
    const spec = areas?.spec ?? DEFAULT_AREAS;
    const keys = spec.keys ?? 0;
    const refuse = (reason, detail) => Object.freeze({
        asked, met: Object.freeze([]), refused: Object.freeze({ reason, detail }),
    });
    if (keys === 0) {
        return refuse('the-directive-needs-the-area-graph',
            `require=${formatRequireList(asked)} asks for area-graph symbol(s), and this run is `
            + 'at `areas=0`, where the binding does not partition the room, does not call '
            + '`buildAreaGraph` and spends no draw (⚖ arc ruling 3). ⛔ The key count is NOT '
            + 'raised to meet the directive — say `areas=<n>` and the two parameters will '
            + 'agree.');
    }
    const declared = symbolsForKeys(keys);
    const beyond = asked.filter((s) => symbolIndex(s) >= keys);
    if (beyond.length) {
        return refuse('no-key-level-admits-this-symbol-within-maxkeys',
            `require=${formatRequireList(asked)} names ${beyond.join(', ')}, and the area spec `
            + `\`${formatAreaSpec(spec)}\` declares maxKeys=${keys}, whose symbols are `
            + `[${declared.join(', ')}]. ⛔ No bound is widened to meet a directive — and `
            + '⛓ `maxKeys` is a TARGET rather than a ceiling anyway, so raising it makes the '
            + 'run REFUSE at every seed the space cannot grow that far (slice 1 deviation 10).');
    }
    if (!areas?.ran) {
        const r = areas?.refused;
        return refuse('the-area-graph-refused',
            `require=${formatRequireList(asked)} cannot be met because the area binding did not `
            + `run: ${r ? `${r.reason} — ${r.detail}` : 'no graph was built and no reason was '
                + 'recorded, which is itself a defect'} ⛓ The directive is REPORTED as refused `
            + 'rather than retried: a run that cannot host the graph is not a run that needs '
            + 'another seed drawn for it behind the caller\'s back.');
    }
    /** ⛓ arc 2 slice 3 — `summary.elements` now holds TWO kinds of row: an area
     *  SYMBOL's record (keyed by `symbol`) and a placed GADGET's (keyed by
     *  `element`). The directive is about symbols, so it reads only the first
     *  kind — ⛔ a `new Map(...)` over both would map `undefined` to the gadget
     *  and answer a question nobody asked. */
    const byName = new Map(elements.filter((e) => e.symbol).map((e) => [e.symbol, e]));
    const met = [];
    for (const symbol of asked) {
        const e = byName.get(symbol);
        if (!e) {
            return refuse('the-required-symbol-was-not-placed',
                `the graph ran and declares [${areas.graph.symbols.join(', ')}], but no element `
                + `record carries ${symbol}, so nothing can be proved about it. ⛔ A directive `
                + 'met by a symbol nobody measured would be the vacuous half of every claim '
                + 'this arc makes.');
        }
        if (!e.isCut) {
            return refuse('the-required-symbol-is-not-a-cut',
                `${symbol} was placed (${e.doorCount} door(s), key at `
                + `(${e.key?.x},${e.key?.y})), but removing its KEY from the finished level `
                + `still leaves the goal reachable in ${e.planWithoutKey} step(s). ⛓ THE `
                + 'DIFFERENTIAL IS THE PROOF and it came back negative: the lock is a '
                + 'decoration on this level, not a requirement, so the directive is REFUSED '
                + 'rather than reported met on a weaker fact.');
        }
        met.push(Object.freeze({
            symbol,
            /**
             * ⛓ THE GRADE. STRONG whenever `isCut` — the PoC's own scale, and on
             * this substrate the BFS differential is a proof rather than an
             * estimate, so no other grade is reachable here. ⛔ Said in the
             * as-built rather than dressed up as a general result.
             */
            grade: 'STRONG',
            planWith: e.planWith,
            planWithoutKey: e.planWithoutKey,
            expandedWithoutKey: e.expandedWithoutKey,
            doorCount: e.doorCount,
            key: e.key,
        }));
    }
    return Object.freeze({ asked, met: Object.freeze(met), refused: null });
}

/**
 * GENERATE ONE MAZE LEVEL.
 *
 * ⛔ TWO STREAMS, TWO SEEDS FROM ONE — `procgenSeedling.generateSeedlingLevel`'s
 * law, and it is about the LOOP rather than about either substrate: the model's
 * room stream and the loop's template stream are separate `ProcgenRng`s built
 * from the SAME seed, so the level's identity is one number and neither stream
 * can shift the other by spending a draw. (They therefore produce the same
 * sequence, which is harmless because they are consumed for different things.)
 */
export function generateMazeLevel({
    seed, palette = MAZE_PALETTE, bounds, budget = DEFAULT_MAZE_BUDGET, defaults,
    width, height, skeleton = DEFAULT_SKELETON, areas = DEFAULT_AREAS,
    elements = DEFAULT_ELEMENTS, require = null,
} = {}) {
    const model = mazeModel({ seed, width, height, defaults, skeleton, areas, elements });
    const oracle = mazeOracle({ model, items: palette.items ?? null, budget });
    const out = generateLevel({ rng: rngFor(seed), model, oracle, palette, bounds });
    /**
     * ⛓⛓ THE COST PASS RUNS **ONLY WHEN THE AREA BINDING RAN**, and that is a
     * forced choice rather than a preference: `summary.kept` gaining a `cost`
     * field at `areas: 0` would move the maze's per-kind CLI md5s, which ⚖ arc
     * ruling 3 requires to be byte-identical. ⇒ a delta against §3.4, which
     * asks for the per-kept-template numbers unconditionally; they arrive with
     * the elements, which is the arc that asked for them.
     */
    const cost = (model.areas?.ran || model.elements?.ran)
        ? mazeCostRecords({ model, budget, record: out.record, kept: out.summary.kept })
        : null;
    /**
     * ⛓ THE DIRECTIVE IS ASKED OF THE FINISHED LEVEL, and it spends NO extra
     * solve: its proof is the ablation arm the cost pass above already ran.
     * ⛔ `null` when nothing was required, so a run without a directive carries
     * no `require` field and the per-kind CLI md5s do not move.
     */
    const required = requireOutcome({
        require, areas: model.areas, elements: cost?.elements ?? [],
    });
    return {
        ...out,
        model,
        summary: Object.freeze({
            ...out.summary,
            ...(cost ? { kept: cost.kept, elements: cost.elements } : {}),
            /** ⛓ arc 5, slice 5 — OMITTED unless `areas=<n>;shortcut=1` placed
             *  one, so no run that did not ask for a shortcut carries a field
             *  for it and the per-kind CLI md5s do not move. */
            ...(cost?.shortcut ? { shortcut: cost.shortcut } : {}),
            /**
             * ⛓ THE AREA BLOCK, beside `skeleton`'s — the spec that ran, what
             * the partition found, the graph's own bounds and draws, and the
             * REFUSAL when there is one. ⛔ OMITTED ENTIRELY at `areas: 0`, so
             * the summary's bytes are unchanged there.
             */
            ...(model.areas.spec.keys === 0 ? {} : { areas: areaSummaryOf(model) }),
            /**
             * ⛔ **`summary.elements` IS ARC 1's COST-RECORD ARRAY AND STAYS
             * THAT**, and the arc-2 binding does NOT get a second field of the
             * same name — the two would have collided silently, with whichever
             * spread came last winning. ⚖ design ruling 20 calls both of them
             * "elements", so the COST rows are what live here (area SYMBOL rows
             * keyed by `symbol`, placed GADGET rows keyed by `element`), and the
             * binding's own block is `model.elements` / `elementSummaryOf`,
             * which the CLI payload carries at its top level beside `areas`.
             */
            /** ⛓ SLICE 3's block — OMITTED when nothing was required. */
            ...(required ? { require: required } : {}),
            width: model.defaults.width,
            height: model.defaults.height,
            entranceCell: model.entranceCell,
            goalCell: model.goalCell,
            /**
             * ⛔ THE SKELETON KIND IS **NOT** IN THE SUMMARY, and leaving it
             * out is a decision. Every state and every payload already carries
             * a `skeleton` block beside the summary (⚖ ruling 9(b) reserved it
             * there), and `agreementWithPayload` compares THAT one. A second
             * copy inside the summary would be two spellings of one fact — and
             * it would move the CLI payload's bytes at the DEFAULT kind, which
             * is the one thing this slice promised not to do.
             */
            items: palette.items ?? null,
        }),
    };
}

export {
    DEFAULT_AREAS, DEFAULT_ELEMENTS, DEFAULT_SKELETON, VERDICT,
    formatAreaSpec, formatElementSpec, formatRequireList, normalizeAreaSpec,
    normalizeElementSpec, parseAreaSpec, parseElementSpec, parseRequireList,
};

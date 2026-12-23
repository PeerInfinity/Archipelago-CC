/**
 * mazeRoom/mazeTileKinds — **A PACK-DECLARED TILE KIND, PLACED ON A FLOOR CELL** (⛓ CONTENT SETS TILE-3).
 *
 * TILE-2 let a pack's concept row declare a tile kind (`base` beside `art`; `packConcepts.PACK_TILE_BASES`) and gave
 * the one lookup kind → `{ artKey, base }` (`mazeTileArt.mazeTileKind`). This file is where a world CARRIES such a
 * kind: the optional per-region field `tileKinds: [{x, y, kind}]`, `kind` a pack concept key.
 *
 * ⚖ The user, 2026-11-17: placement is "Editor first, then generator", and for passability "we can go with 'placed
 * kinds are walkable' for now". So:
 *   · ⛔ NO LOGIC. A placed kind is look-only and walkable: it stands on a FLOOR cell, the grid under it stays floor,
 *     and nothing that reads reachability (the engine, the extractor, the compiler) ever sees the field. The engine's
 *     own `deserializeMazeWorld` (in the engine closure) drops it; `withTileKinds` copies it back afterwards, as
 *     `mazeThings.thingsDeserializer` does for `things`.
 *   · The EDITOR writes it (`mazeRoomEditor`'s `setTileKind`), and ⛓ GEN-1 the GENERATOR in a room of the "Randomly
 *     placed tiles" biome (`mazeTileKindsGen.js`, logic-preserving placements only).
 *
 * ⛓⛓ CONTENT SETS PASS-1 — **DECLARED PASSABILITY** (⚖ the user 2026-11-18: "One per slice", "Pack declares,
 * world copies", "Separate, no lying looks"). The pack declares each kind's `pass` in its `structure` layer (a
 * `terrain` entry the concept presents; `mazeTileArt.tileKindKeys` reads it), and the editor BAKES a copy per placed
 * kind and LOWERS it onto the grid: `blocked` writes a wall under the kind; `walkable` (the default, never written)
 * leaves it floor. Everything that reads reachability sees the wall, never the field — so the logic is still a
 * function of the payload and of nothing else, and no engine-closure file reads `pass`.
 *   · The payload's `pass` (`blocked`, or absent) is checked against the grid it sits on: a mismatch is refused.
 *   · A pack change never rewrites a saved world. With the packs loaded, a baked copy that differs from the kind's
 *     current declaration is DRIFT, reported by name (`placedTileKindDrift`) and never re-lowered or refused: the saved
 *     world is authoritative.
 *
 * ⛔ REFUSED BY NAME (`TILE_KIND_REFUSALS`):
 *   · at the payload (`withTileKinds`, no packs needed): a malformed list (including a `pass` outside the written
 *     values), a cell out of bounds, a cell that does not match its baked pass, two kinds on one cell;
 *   · against the world's loaded packs (`tileKindRefusal`; the editor's op, and the views' check once the stack has
 *     loaded): a kind no loaded pack declares; a kind whose pass cannot be read; and a LOOK THAT LIES about the logic
 *     — a `wall` base on a kind that is not blocked, a `floor` base on a kind that is not walkable (`marker` and
 *     `character` go with any pass);
 *   · at the editor: a cell the occupancy rule names (`occupiedWorldCells`, `mazeThings`' rule: anything else the
 *     world places there); floor painted over a blocked kind (erase the kind first).
 * A DRAW never throws: a kind the stack does not declare draws TILE-1's placeholder (`drawMazeTile`).
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE. This file imports from the engine (the closure is what the engine imports, not what
 * imports it), and nothing in the closure imports this file (`mazeTileKinds.test.js` pins it). The PAINTER is its
 * sibling, `mazeTileKindOverlay.js`, so this half imports no art code (the editor and the generator import it).
 */
import { KEY_PATTERN } from '../contentPacks/contentPacks.js';
import { DEFAULT_TERRAIN_PASS, NEEDS_PASS, ONE_WAY_PASS, TERRAIN_DIRS } from '../packConcepts/packConcepts.js';
import { dirsTurnings } from '../packStructure/packStructure.js';
import { CONCEPTS, itemIdOfNeed } from '../procgenCore/concepts.js';
import { ruleFor } from '../procgenPipeline/conceptSelection.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { MAZE_CONCEPT_REALISATIONS } from './mazeConcepts.js';
import {
    TILE_FLOOR, TILE_WALL, clearObstacle, deserializeMazeWorld, getTile, setObstacle, setTile,
} from './mazeRoomEngine.js';
import {
    BLOCKED_PASS, WRITTEN_TILE_KIND_PASSES, entryGateOf, tileKindDirsAt, tileKindGateId, tileKindNeedsAt, tileKindPassAt,
    tileKindsList,
} from './mazeSerializer.js';
import { thingsDeserializer } from './mazeThings.js';

/** The payload field. */
export const TILE_KINDS_FIELD = 'tileKinds';

/** The refusals, by reason → sentence. */
export const TILE_KIND_REFUSALS = Object.freeze({
    malformed: (what) => `tileKinds: ${what}`,
    outOfBounds: (x, y) => `tileKinds: cell (${x},${y}) is outside the grid`,
    passMismatch: (x, y, kind, pass) => `tileKinds: "${kind}" at (${x},${y}) is baked pass "${pass}", but the cell is `
        + `${pass === BLOCKED_PASS ? 'floor' : 'a wall'} (a blocked kind stands on the wall it lowers to; any other on floor)`,
    duplicate: (x, y) => `tileKinds: two kinds on cell (${x},${y})`,
    undeclared: (kind, declared) => `tile kind "${kind}" is declared by no loaded pack`
        + ` (the stack declares ${declared.length ? declared.map((k) => `"${k}"`).join(', ') : 'none'})`,
    passUnread: (kind, why) => `tile kind "${kind}": its passability cannot be read (${why})`,
    wallBase: (kind, pass) => `tile kind "${kind}" has base "wall" but declares pass "${pass}": a wall look must be `
        + 'blocked (⚖ 2026-11-18, no lying looks)',
    floorBaseNotWalkable: (kind, pass) => `tile kind "${kind}" has base "floor" but declares pass "${pass}": a plain `
        + 'floor look must be walkable (⚖ 2026-11-18, no lying looks)',
    floorOverBlocked: (x, y, kind, pass = BLOCKED_PASS) => `Tile (${x},${y}) holds the ${pass} tile kind "${kind}"; `
        + 'painting floor there is refused: erase the kind first.',
    drift: (x, y, kind, baked, declared) => `tile kind "${kind}" at (${x},${y}) was placed as "${baked}", but the loaded `
        + `packs now declare it "${declared}": the saved world keeps "${baked}" (re-place the kind to take the pack's value)`,
    // ⛓ PASS-2 — `needs`
    needsUnknown: (kind, needs) => `tile kind "${kind}" needs ${JSON.stringify(needs)}, which the concept table does not `
        + 'declare as an unparameterised item concept (a needs kind names a mechanic concept such as "swim")',
    needsUnrealisable: (kind, needs, why) => `tile kind "${kind}" needs "${needs}", which this world cannot realise: ${why}`,
    gateMissing: (x, y, kind, id) => `tileKinds: "${kind}" at (${x},${y}) is baked pass "needs", but the cell holds no `
        + `obstacle "${id}" (a needs kind owns the rule obstacle derived from its cell)`,
    gateNotRule: (x, y, kind, id) => `tileKinds: "${kind}" at (${x},${y}) owns obstacle "${id}", which is not a rule `
        + 'obstacle (clear_set_type "rule")',
    gateRuleMismatch: (x, y, kind, id, needs) => `tileKinds: "${kind}" at (${x},${y}) is baked needs "${needs}", but its `
        + `obstacle "${id}" carries a different rule (the concept's item is ${JSON.stringify(itemIdOfNeed(needs, CONCEPTS))})`,
    // ⛓ PASS-3 — `one-way`
    entryGatesMismatch: (x, y, kind, dirs, found) => `tileKinds: "${kind}" at (${x},${y}) is baked one-way ${dirs.join(',')}, `
        + `but the cell's entry gates are ${found} (a one-way kind owns exactly a gate:null entry for every other direction)`,
    entryGatesUnowned: (x, y, kind, pass) => `tileKinds: "${kind}" at (${x},${y}) is ${pass}, but the cell holds entry gates `
        + '(only a one-way kind owns a cell\'s entry gates)',
    foreignEntryGates: (x, y) => `cell (${x},${y}) carries entry gates of its own (the world's direction physics): a tile `
        + 'kind goes on a cell without any',
    gateRealisesNone: (x, y, kind, id) => `tileKinds: "${kind}" at (${x},${y}) owns obstacle "${id}", whose rule `
        + 'realises no mechanic concept (one Has of an unparameterised concept item)',
    gateUnowned: (x, y, kind, id) => `tileKinds: "${kind}" at (${x},${y}) is walkable, but the cell holds its derived `
        + `obstacle "${id}" (that obstacle belongs to a needs kind)`,
    // ⛓ LEDGE-1 — a placement's own dirs
    dirsNotATurn: (kind, dirs, allowed) => `tile kind "${kind}": dirs ${JSON.stringify(dirs)} is not one of the turns its `
        + `pack allows (${allowed.length ? allowed.map((a) => JSON.stringify(a)).join(', ') : 'none: it is not a one-way kind'})`,
    occupied: (x, y) => `cell (${x},${y}) already holds something (an entity, an exit, the entrance or a thing): `
        + 'a tile kind goes on an empty floor cell',
});

export class MazeTileKindError extends Error {
    constructor(message) {
        super(message);
        this.name = 'MazeTileKindError';
    }
}

const cellKey = (x, y) => `${x},${y}`;

/** The world's placed kinds as the payload writes them (`mazeSerializer.tileKindsList`, re-exported). */
export { BLOCKED_PASS, DEFAULT_TERRAIN_PASS, NEEDS_PASS, ONE_WAY_PASS, TERRAIN_DIRS, tileKindDirsAt, tileKindGateId, tileKindNeedsAt, tileKindPassAt, tileKindsList };

/**
 * ⛓ THE PAYLOAD CHECK — `list` (a payload's `tileKinds`) against the grid it sits on; returns the `Map("x,y" → kind)`
 * or throws `MazeTileKindError` by name. Needs no packs: whether a kind is DECLARED is `tileKindRefusal`'s question.
 * ⛓ PASS-1: each entry's baked `pass` must match its cell (`blocked` ⇒ wall, else floor); the Map keeps the kind only,
 * because the grid is the bake (`mazeSerializer.tileKindPassAt` reads it back).
 */
export function tileKindsFromList(list, { width, height, isFloor, gateRefusal = null, entryGatesRefusal = null }) {
    if (!Array.isArray(list)) throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`must be an array, got ${JSON.stringify(list)}`));
    const out = new Map();
    for (const [i, rec] of list.entries()) {
        if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i} is not an object`));
        }
        const extra = Object.keys(rec).filter((k) => !['x', 'y', 'kind', 'pass', 'needs', 'dirs'].includes(k));
        if (extra.length) throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i} has unknown field "${extra[0]}" (x, y, kind, pass, needs, dirs)`));
        const { x, y, kind } = rec;
        if ('pass' in rec && !WRITTEN_TILE_KIND_PASSES.includes(rec.pass)) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i}: pass ${JSON.stringify(rec.pass)} is not one `
                + `a payload writes (${WRITTEN_TILE_KIND_PASSES.join(', ')}; "${DEFAULT_TERRAIN_PASS}" is never written)`));
        }
        const pass = rec.pass ?? DEFAULT_TERRAIN_PASS;
        if ((pass === NEEDS_PASS) !== ('needs' in rec)) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i}: needs is written with pass "needs", and only there`));
        }
        if ((pass === ONE_WAY_PASS) !== ('dirs' in rec)) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i}: dirs is written with pass "one-way", and only there`));
        }
        if (pass === ONE_WAY_PASS && (!Array.isArray(rec.dirs) || !rec.dirs.length || rec.dirs.length >= TERRAIN_DIRS.length
            || canonicalDirs(rec.dirs).join() !== rec.dirs.join())) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i}: dirs ${JSON.stringify(rec.dirs)} is not a `
                + `proper subset of ${TERRAIN_DIRS.join(', ')} written in that order`));
        }
        if (!Number.isInteger(x) || !Number.isInteger(y)) throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i} has no integer x, y`));
        if (typeof kind !== 'string' || !KEY_PATTERN.test(kind)) {
            throw new MazeTileKindError(TILE_KIND_REFUSALS.malformed(`entry ${i}: kind ${JSON.stringify(kind)} is not a pack concept key`));
        }
        if (x < 0 || y < 0 || x >= width || y >= height) throw new MazeTileKindError(TILE_KIND_REFUSALS.outOfBounds(x, y));
        if (isFloor(x, y) === (pass === BLOCKED_PASS)) throw new MazeTileKindError(TILE_KIND_REFUSALS.passMismatch(x, y, kind, pass));
        // ⛓ PASS-2 — a needs kind's gate: derived from the cell, a rule obstacle, carrying the concept's realisation.
        const gate = gateRefusal?.(x, y, kind, pass === NEEDS_PASS ? rec.needs : null)
            ?? entryGatesRefusal?.(x, y, kind, pass, pass === ONE_WAY_PASS ? rec.dirs : null);
        if (gate) throw new MazeTileKindError(gate);
        if (out.has(cellKey(x, y))) throw new MazeTileKindError(TILE_KIND_REFUSALS.duplicate(x, y));
        out.set(cellKey(x, y), kind);
    }
    return out;
}

/**
 * Copy `payload.tileKinds` onto a deserialized `world` (checked against the world's own grid). Absent or empty: the
 * world is returned untouched. Returns the world.
 */
export function withTileKinds(world, payload) {
    const list = payload?.[TILE_KINDS_FIELD];
    if (list === undefined) return world;
    const map = tileKindsFromList(list, {
        width: world.width, height: world.height, isFloor: (x, y) => getTile(world, x, y) === TILE_FLOOR,
        gateRefusal: (x, y, kind, needs) => ownedGateRefusal(world, x, y, kind, needs),
        entryGatesRefusal: (x, y, kind, pass, dirs) => ownedEntryGatesRefusal(world, x, y, kind, pass, dirs),
    });
    if (map.size) world.tileKinds = map;
    return world;
}

/**
 * How the maze lab reads a room: the engine's deserializer, then the payload's placed kinds and its characters, objects and
 * notes (⚖ the maintainer 2026-12-22: the lab keeps them).
 */
export const deserializeMazeWorldWithKinds = thingsDeserializer((payload, opts) => withTileKinds(
    opts === undefined ? deserializeMazeWorld(payload) : deserializeMazeWorld(payload, opts), payload));

/** The registry entry's `deserializeWorld` wrapper (the `thingsDeserializer` pattern). */
export const tileKindsDeserializer = (deserialize) => (payload, ...rest) => withTileKinds(deserialize(payload, ...rest), payload);

/**
 * ⛓ AGAINST THE WORLD'S LOADED PACKS: `declared` is the stack's declared kinds (`mazeTileArt.tileKindKeys`, e.g. the
 * load's `tileKinds`). Returns `{ reason, description }` or null.
 */
export function tileKindRefusal(kind, declared) {
    const has = declared && Object.prototype.hasOwnProperty.call(declared, kind);
    if (!has) return { reason: 'undeclared-tile-kind', description: TILE_KIND_REFUSALS.undeclared(kind, Object.keys(declared ?? {})) };
    const d = declared[kind];
    if (d.passError) return { reason: 'unreadable-pass-tile-kind', description: TILE_KIND_REFUSALS.passUnread(kind, d.passError) };
    const pass = declaredPassOf(d);
    // ⛓ PASS-1 — the look must not lie about the logic (⚖ 2026-11-18); TILE-3's blanket wall-base refusal is this rule.
    if (d.base === 'wall' && pass !== BLOCKED_PASS) return { reason: 'wall-base-tile-kind', description: TILE_KIND_REFUSALS.wallBase(kind, pass) };
    if (d.base === 'floor' && pass !== DEFAULT_TERRAIN_PASS) {
        return { reason: 'floor-base-not-walkable-tile-kind', description: TILE_KIND_REFUSALS.floorBaseNotWalkable(kind, pass) };
    }
    if (pass === NEEDS_PASS && !needsRuleOf(d.needs)) {
        return { reason: 'unknown-needs-tile-kind', description: TILE_KIND_REFUSALS.needsUnknown(kind, d.needs) };
    }
    return null;
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ CONTENT SETS PASS-2 — `needs`: LOWERED TO A RULE OBSTACLE THE KIND OWNS (⚖ planner 2026-11-19: the obstacle id
 * is derived from the cell, not stored; the round trip, the drift report and `withTileKinds` check it by name).
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * The rule a `needs` concept realises as — `conceptSelection.ruleFor` over one need, the concept-gate idiom
 * (`mazeConcepts`): `Has(<the concept's item>)`. Null when the concept table holds no unparameterised item concept
 * of that id (a need of "a key" names no one key; `guardian` is not an item).
 */
export function needsRuleOf(concept) {
    if (typeof concept !== 'string' || !itemIdOfNeed(concept, CONCEPTS)) return null;
    return ruleFor({ needs: [concept] }, CONCEPTS);
}

/** The owned gate's definition: the base library's `logic_gate` with the cell's id and the realised rule. */
export function tileKindGateDef(x, y, rule) {
    return { ...DEFAULT_OBSTACLES.logic_gate, id: tileKindGateId(x, y), clear_set_type: 'rule', clear_rule: rule };
}

/**
 * ⛓ AT PLACEMENT — can THIS world realise `concept`? The maze must realise it as a mechanic (a pickup:
 * `MAZE_CONCEPT_REALISATIONS[concept].tier === 'mechanic'`), and the world's item library must hold its item (a gate
 * on an item the world never offers is a wall that lies). Returns the refusal's sentence, or null.
 */
export function needsRealisationRefusal(world, kind, concept) {
    if (MAZE_CONCEPT_REALISATIONS[concept]?.tier !== 'mechanic') {
        const realised = Object.entries(MAZE_CONCEPT_REALISATIONS).filter(([, r]) => r.tier === 'mechanic').map(([c]) => c);
        return TILE_KIND_REFUSALS.needsUnrealisable(kind, concept, `the maze realises no mechanic "${concept}" (it realises ${realised.join(', ')})`);
    }
    const item = itemIdOfNeed(concept, CONCEPTS);
    if (!item || !world?.itemLib?.[item]) {
        return TILE_KIND_REFUSALS.needsUnrealisable(kind, concept, `the world's item library holds no "${item}"`);
    }
    return null;
}

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
    : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
        : JSON.stringify(v));

/**
 * ⛓ THE OWNERSHIP CHECK of (x, y)'s placed kind. `needs` is its baked concept (null for any other pass). A needs
 * kind's cell holds the obstacle `tileKindGateId(x, y)`, a rule obstacle whose rule is `needsRuleOf(needs)`; any
 * other kind's cell does not hold that id. Returns the refusal's sentence, or null.
 */
export function ownedGateRefusal(world, x, y, kind, needs) {
    const id = tileKindGateId(x, y);
    const holds = world?.obstacles?.get?.(`${x},${y}`) === id;
    if (needs === null || needs === undefined) return holds ? TILE_KIND_REFUSALS.gateUnowned(x, y, kind, id) : null;
    const rule = needsRuleOf(needs);
    if (!rule) return TILE_KIND_REFUSALS.needsUnknown(kind, needs);
    if (!holds) return TILE_KIND_REFUSALS.gateMissing(x, y, kind, id);
    const def = world.obstacleLib?.[id];
    if (def?.clear_set_type !== 'rule') return TILE_KIND_REFUSALS.gateNotRule(x, y, kind, id);
    if (canonical(def.clear_rule) !== canonical(rule)) return TILE_KIND_REFUSALS.gateRuleMismatch(x, y, kind, id, needs);
    return null;
}

/**
 * ⛓ LOWER a declared kind onto (x, y) — the editor's half of the bake: `blocked` → a wall; `needs` → the owned rule
 * obstacle (its definition added copy-on-write: `cloneWorld` shares `obstacleLib` by reference); anything else →
 * floor. The cell must already be lifted (`liftTileKind`).
 */
export function lowerTileKind(world, x, y, d) {
    const pass = declaredPassOf(d);
    if (pass === BLOCKED_PASS) { setTile(world, x, y, TILE_WALL); return; }
    setTile(world, x, y, TILE_FLOOR);
    if (pass === ONE_WAY_PASS) {
        // ⛓ PASS-3 — a `gate: null` entry for every direction the kind does not let in (copy-on-write: `cloneWorld`
        //   shares `entryGates` by reference).
        const gates = new Map(world.entryGates ?? []);
        for (const dir of TERRAIN_DIRS) if (!d.dirs.includes(dir)) gates.set(`${x},${y},${dir}`, null);
        world.entryGates = gates;
        return;
    }
    if (pass === NEEDS_PASS) {
        const def = tileKindGateDef(x, y, needsRuleOf(d.needs));
        world.obstacleLib = { ...(world.obstacleLib ?? {}), [def.id]: def };
        setObstacle(world, x, y, def.id);
    }
}

/** ⛓ LIFT (x, y)'s lowering: its owned gate (placement and definition) goes, and the cell is floor again. */
export function liftTileKind(world, x, y) {
    const id = tileKindGateId(x, y);
    if (world.obstacles?.get(`${x},${y}`) === id) clearObstacle(world, x, y);
    if (world.obstacleLib && id in world.obstacleLib) {
        const { [id]: _gone, ...rest } = world.obstacleLib;
        world.obstacleLib = rest;
    }
    // ⛓ PASS-3 — a one-way kind's entry gates (a placed kind's cell holds no others: `foreignEntryGates`).
    if (TERRAIN_DIRS.some((dir) => entryGateOf(world, x, y, dir) !== undefined)) {
        const gates = new Map(world.entryGates);
        for (const dir of TERRAIN_DIRS) gates.delete(`${x},${y},${dir}`);
        if (gates.size) world.entryGates = gates; else delete world.entryGates;
    }
    setTile(world, x, y, TILE_FLOOR);
}

/** ⛓ PASS-3 — `dirs` in the engine's order (`TERRAIN_DIRS`), the one spelling a payload writes. */
export const canonicalDirs = (dirs) => TERRAIN_DIRS.filter((d) => dirs.includes(d));

/**
 * ⛓ LEDGE-1 — **THE SETS A DECLARED ONE-WAY KIND MAY BE PLACED WITH**: `packStructure.dirsTurnings(d.dirs, d.rotate)`,
 * `[{ dirs, turn }]` in turn order, the base `dirs` first (turn 0). A kind with no `rotate` has one. Not a one-way kind:
 * `[]`. The generator tries them, drift accepts any of them, the editor keeps one, and the art turns by `turn`.
 */
export function kindRotations(d) {
    if (declaredPassOf(d) !== ONE_WAY_PASS || !Array.isArray(d?.dirs)) return [];
    return dirsTurnings(d.dirs, d.rotate);
}

/** ⛓ LEDGE-1 — the allowed turning of declared kind `d` whose set is `dirs`, `{ dirs, turn }`, or null (none is). */
export function kindTurningOf(d, dirs) {
    const want = canonicalDirs(dirs ?? []).join();
    return kindRotations(d).find((r) => r.dirs.join() === want) ?? null;
}

/**
 * ⛓ PASS-3 — THE OWNERSHIP CHECK of (x, y)'s entry gates. A one-way kind (baked `dirs`) owns exactly a `gate: null`
 * entry for every direction not in `dirs`, and nothing else on its cell; any other kind's cell holds no entry gate at
 * all. Returns the refusal's sentence, or null.
 */
export function ownedEntryGatesRefusal(world, x, y, kind, pass, dirs) {
    const found = TERRAIN_DIRS.map((d) => [d, entryGateOf(world, x, y, d)]).filter(([, g]) => g !== undefined);
    if (pass !== ONE_WAY_PASS) return found.length ? TILE_KIND_REFUSALS.entryGatesUnowned(x, y, kind, pass) : null;
    const want = TERRAIN_DIRS.filter((d) => !dirs.includes(d));
    const ok = found.length === want.length && found.every(([d, g]) => g === null && want.includes(d));
    return ok ? null : TILE_KIND_REFUSALS.entryGatesMismatch(x, y, kind, dirs,
        found.length ? found.map(([d, g]) => `${d}:${g === null ? 'null' : g}`).join(' ') : 'none');
}

/**
 * ⛓ PASS-1 — a declared kind's pass (`tileKindKeys`' `pass`). A table written before PASS-1 carries none: walkable,
 * TILE-3's meaning. (An UNREADABLE pass is `passError`, refused above — never read as walkable.)
 */
export function declaredPassOf(d) {
    return d?.pass ?? DEFAULT_TERRAIN_PASS;
}

/**
 * ⛓⛓ PASS-1 — **DRIFT**: every placed kind whose BAKED pass (the world's copy) differs from what the loaded packs
 * declare for its kind now (⛓ LEDGE-1: a one-way kind's baked `dirs` is drift only when it is none of the kind's
 * allowed turns, `kindRotations`): `[{ x, y, kind, baked, declared, reason: 'tile-kind-pass-drift', description }]`, row
 * order. ⛔ Reported by name, never acted on: the saved world is authoritative, so nothing re-lowers the cell and the
 * load is not refused. A kind the packs do not declare (or whose pass is unreadable) is `placedTileKindRefusals`'.
 */
export function placedTileKindDrift(world, declared) {
    return (tileKindsList(world) ?? []).flatMap(({ x, y, kind, pass = DEFAULT_TERRAIN_PASS, needs = null, dirs = null }) => {
        // ⛓ PASS-2 — first the world's own copy: a needs kind's owned gate, checked by name (a world edited by hand
        //   in memory can lose it; the load refuses that, the report names it).
        if (pass === NEEDS_PASS) {
            const own = needs ? ownedGateRefusal(world, x, y, kind, needs)
                : TILE_KIND_REFUSALS.gateRealisesNone(x, y, kind, tileKindGateId(x, y));
            if (own) return [{ x, y, kind, reason: 'tile-kind-gate-mismatch', description: own }];
        }
        const d = declared && Object.prototype.hasOwnProperty.call(declared, kind) ? declared[kind] : null;
        if (!d || d.passError) return [];
        // ⛓ PASS-3 — a one-way kind's gates are checked by name first, as a needs kind's gate is.
        const ownGates = ownedEntryGatesRefusal(world, x, y, kind, pass, dirs);
        if (ownGates) return [{ x, y, kind, reason: 'tile-kind-gate-mismatch', description: ownGates }];
        const baked = passLabel(pass, needs, dirs);
        // ⛓ LEDGE-1 — a one-way kind placed at any turn its declaration allows is not drift (the generator's pick).
        if (pass === ONE_WAY_PASS && declaredPassOf(d) === ONE_WAY_PASS && kindTurningOf(d, dirs)) return [];
        const now = passLabel(declaredPassOf(d), d.needs, d.dirs);
        return now === baked ? [] : [{
            x, y, kind, baked, declared: now, reason: 'tile-kind-pass-drift', description: TILE_KIND_REFUSALS.drift(x, y, kind, baked, now),
        }];
    });
}

/** ⛓ PASS-2 — a pass as drift names it: `blocked`, `walkable`, or `needs swim` (the concept is part of the value). */
export const passLabel = (pass, needs, dirs) => (pass === NEEDS_PASS ? `${pass} ${needs}`
    : pass === ONE_WAY_PASS ? `${pass} ${canonicalDirs(dirs ?? []).join(',')}` : pass);

/** ⛓ PASS-1 — the grid tile a placed kind of pass `pass` stands on (the lowering). */
export const tileUnderPass = (pass) => (pass === BLOCKED_PASS ? TILE_WALL : TILE_FLOOR);

/** Every placed kind of `world` that `declared` refuses: `[{ x, y, kind, reason, description }]`, row order. */
export function placedTileKindRefusals(world, declared) {
    return (tileKindsList(world) ?? []).flatMap(({ x, y, kind }) => {
        const r = tileKindRefusal(kind, declared);
        return r ? [{ x, y, kind, ...r }] : [];
    });
}

/**
 * ⛓ THE OCCUPANCY RULE on a deserialized world (`mazeThings.freeFloorCells`' rule, read off the world instead of the
 * payload): every cell anything else names — a `Map` key `"x,y"`, a record's `{x, y}`, a `"x,y"` string — anywhere
 * but `tiles` and `tileKinds`. `things` count (a thing stands on its cell).
 */
export function occupiedWorldCells(world) {
    const out = new Set();
    const seen = new Set();
    const walk = (v) => {
        if (v === null || v === undefined) return;
        if (typeof v === 'string') { if (/^\d+,\d+$/.test(v)) out.add(v); return; }
        if (typeof v !== 'object' || seen.has(v) || ArrayBuffer.isView(v)) return;
        seen.add(v);
        if (v instanceof Map) { for (const [k, val] of v) { walk(k); walk(val); } return; }
        if (v instanceof Set) { for (const val of v) walk(val); return; }
        if (Array.isArray(v)) { v.forEach(walk); return; }
        if (Number.isInteger(v.x) && Number.isInteger(v.y)) out.add(cellKey(v.x, v.y));
        for (const val of Object.values(v)) walk(val);
    };
    for (const [k, v] of Object.entries(world ?? {})) if (k !== 'tiles' && k !== TILE_KINDS_FIELD) walk(v);
    return out;
}

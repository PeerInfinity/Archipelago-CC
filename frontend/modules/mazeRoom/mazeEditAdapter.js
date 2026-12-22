/**
 * mazeRoom/mazeEditAdapter — **THE MAZE, AS AN `editCore` ADAPTER.**
 *
 * EDITOR v3 arc, slice A1 (the EDITOR v3 plan §7.2, §8.1).
 * ⛔ A THIN WRAPPER AND NOTHING MORE: every rule about what a maze edit MEANS
 * already lives in `mazeRoomEditor.applyEditOp` (the ONE application path a
 * press and a replay both take), every rule about what a maze world IS lives in
 * `procgenMaze`, and this file's whole job is to say those two things in the
 * six words `editCore` asks for.
 *
 * ⚠ §8.1's measured correction is why the adapter is thin: the maze's edits
 * have been closed OPS since procgen elements arc 2 slice 4 (`EDIT_OPS`, eight
 * of them). What it does NOT have is a base+ops IDENTITY — `mazeLab.undoEdit`
 * is a WORLD STACK pop — a `group`, rect copy/paste or a flood. Those are the
 * core's, and this file is what lets the maze have them.
 *
 * ── ⛔⛔ THE THREE THINGS THIS FILE IS NOT ALLOWED TO INVENT ───────────
 *
 * **The op vocabulary.** `EDIT_OPS` is read, never retyped: `applyEditOp`
 * refuses an op outside it BY NAME (`unknown-op`, quoting the list), and this
 * file forwards that refusal rather than adding a second gate that could go
 * stale the day a ninth op arrives. ⚠ `group` never reaches here — `editCore`
 * intercepts it — so the adapter's `apply` really does see only atomic ops.
 *
 * **The comparison.** `equal` is `procgenMaze.worldsEqual` (and the same things, `mazeLabThings.js`), which is
 * `mazeLab.applyEdit`'s own test extracted (slice A1) rather than re-spelled:
 * *did the WORLD change, not what the editor called it* (trap 263).
 *
 * **The ids.** `readCell` inverts a button/flag id to its INDEX through
 * `indexOfGuardId` / `indexOfFlagId`, which search the ONE allocator. A regexp
 * here would be a second spelling of `button_A{n}`.
 *
 * ── ⚠ THE BOUNDS THIS ADAPTER SHIPS WITH (each pinned by a test) ──────
 *
 *  1. **`applyEditOp` MUTATES its world**, so `apply` clones first and returns
 *     the clone. The core's contract ("the input is never mutated") is kept
 *     HERE, at the seam, and not asked of the maze.
 *  2. **The ENTRANCE is a SINGLETON.** It is a fact about a cell (`readCell`
 *     reports it, so a flood stops at it instead of trying to wall it), but
 *     there is no op that REMOVES one — `setEntrance` MOVES the world's only
 *     entrance. ⇒ a rect paste of a clip that contains the entrance MOVES it,
 *     and the cell it came from silently stops being the entrance.
 *  3. **`setButton index` is RESOLVED, and `applyEditOp` does not refuse a
 *     DUPLICATE.** Pasting a button clip elsewhere in the same world places a
 *     SECOND cell holding `button_A{n}`. Measured, not assumed — see
 *     `mazeEditAdapter.test.js`'s row of that name. It is a bound and not a
 *     defect of this file: the op shape carries the resolved index on purpose
 *     (a replay must not allocate a different one), and refusing a duplicate is
 *     `applyEditOp`'s call to make, not the adapter's.
 *  4. **`clearEntity` does not clear the entrance** (by design — the entrance
 *     has nowhere to go), so `writeOps` for a descriptor with no entrance
 *     leaves an entrance standing on the destination cell.
 */

import {
    EDIT_OPS,
    TILE_NAMES,
    applyEditOp,
    indexOfFlagId,
    indexOfGuardId,
} from './mazeRoomEditor.js';
import {
    getBlock, getButton, getItem, getObstacle, getTile, isEntrance, sinksBlock,
} from './mazeRoomEngine.js';
import { lockGatesAt, pulserAt, trapAt } from './mazeMechanisms.js';
import { isStruckRecord } from './mazeStrikeFeatures.js';
import { tileKindDirsAt, tileKindGateId, tileKindPassAt } from './mazeSerializer.js';
import { ONE_WAY_PASS, kindTurningOf } from './mazeTileKinds.js';
import { pressRefusalBy, roomLoadError, setRoomLoadError } from './mazePressRefusal.js';
import { pullPartAt } from './mazeHazardFeatures.js';
import { applyBesideThings, finishThings, removedCharactersText, sameThings } from './mazeLabThings.js';
import { cloneWorld, worldsEqual } from './procgenMaze.js';

/**
 * ⛓ `TILE_FLOOR` → `'floor'` — the inverse of `TILE_NAMES`, DERIVED from it so
 * the two cannot drift. `setTile` takes the NAME, `getTile` returns the value,
 * and this is the one place the maze's adapter crosses between them.
 */
const NAME_OF_TILE = Object.freeze(Object.fromEntries(
    Object.entries(TILE_NAMES).map(([name, value]) => [value, name]),
));

/**
 * ⛓⛓ **A CELL, AS A CLOSED COMPARABLE VALUE** — `{tile, entity}`.
 *
 * `entity` is `null` or an object holding every part the cell carries. ⛔ It is
 * a BAG rather than a single kind because the engine lets a cell hold more than
 * one: `_setBlock` refuses only a wall, `_setButton` refuses only a wall, and
 * `clearEntity` takes all four at once. A descriptor that named just "the"
 * entity would lose the second one on every copy.
 *
 * ⛓ A FLAG IS AN ITEM to the engine and a different OP to the editor (only the
 * flag writes the `itemLib` entry the renderer and layer 1 read), so it is
 * reported as `flag` and not as `item` — `indexOfFlagId` is what tells them
 * apart, by searching the allocator.
 */
export function readMazeCell(world, x, y, { tileKinds = null } = {}) {
    const parts = {};
    if (isEntrance(world, x, y)) parts.entrance = true;
    const item = getItem(world, x, y);
    if (item) {
        const flag = indexOfFlagId(item);
        if (flag === null) parts.item = item; else parts.flag = flag;
    }
    const obstacle = getObstacle(world, x, y);
    // ⛓ PASS-2 — a needs kind's own gate is the KIND's lowering, not an entity of the cell: a paste re-lowers it under
    //   the destination's own derived id (`setTileKind`), so copying the id would plant a gate no kind owns.
    if (obstacle && !(world.tileKinds?.has(`${x},${y}`) && obstacle === tileKindGateId(x, y))) {
        parts.obstacle = obstacle;
        // ⛓ F4 — a rock, pole or rope is pasted as a record of its own, its stances moved from THIS tile.
        if (isStruckRecord(world.obstacleLib?.[obstacle])) parts.obstacleFrom = `${x},${y}`;
        // ⛓ F5 — a one-sided lock goes with its own entry gates, or the pasted one would open from every side.
        const gates = lockGatesAt(world, x, y);
        if (Object.keys(gates).length > 0) parts.obstacleGates = gates;
    }
    const block = getBlock(world, x, y);
    if (block) parts.block = block; // ⛓ F4: its kind, when the room has kinds — a struck block never pastes as a walked one
    const button = getButton(world, x, y);
    // ⛓ F5 — only the older tool's buttons have an index; any other is pasted by its own id, with its own record.
    if (button && indexOfGuardId(button) === null) parts.mechButton = button;
    else if (button) parts.button = indexOfGuardId(button);
    // ⛓ F5 — a trap goes with its lane, a pulser with its reach; `from` is the tile they are measured from.
    const trap = trapAt(world, x, y);
    if (trap) parts.trap = { id: trap.id, label: trap.label, from: `${x},${y}`, lane: trap.lane };
    const pulser = pulserAt(world, x, y);
    if (pulser) parts.pulser = { signal: pulser.token, from: `${x},${y}`, reach: pulser.reach };
    // ⛓ F6 — a place where blocks sink goes with its tile, under whatever else the tile holds.
    if (sinksBlock(world, x, y)) parts.sink = true;
    // ⛓ F6 (lab-maze-pull-tool) — a trap that pulls you in goes with its record's id and its tiles, measured from its own tile.
    const pull = pullPartAt(world, x, y);
    if (pull) parts.pull = pull;
    // ⛓ CONTENT SETS TILE-3 — a placed tile kind is a part of the cell like any entity (it never shares one).
    const tileKind = world.tileKinds?.get(`${x},${y}`);
    if (tileKind) parts.tileKind = tileKind;
    // ⛓ LEDGE-1 — a one-way kind placed at a turn other than its base carries that turn's dirs, so a paste keeps it
    //   (⚖ the maintainer 2026-12-01, Q2). Only with the declared kinds in hand, and only for an allowed turn: every other
    //   descriptor is unchanged.
    const turned = tileKind ? placedTurnDirs(world, x, y, tileKinds?.[tileKind]) : null;
    if (turned) parts.tileKindDirs = turned;
    return {
        // ⛓ CONTENT SETS PASS-1 — a placed kind OWNS the tile under it (a blocked one lowered it to a wall), so the
        //   cell's own tile is the floor the kind took: a paste writes floor, then `setTileKind` lowers it again.
        tile: tileKind ? 'floor' : (NAME_OF_TILE[getTile(world, x, y)] ?? null),
        entity: Object.keys(parts).length === 0 ? null : parts,
    };
}

/** ⛓ F5 — `keys` ("x,y"), measured from tile `from`, moved along to (x, y). */
function movedKeys(keys, from, x, y) {
    const [fx, fy] = from.split(',').map(Number);
    return keys.map((key) => { const [cx, cy] = key.split(',').map(Number); return `${cx - fx + x},${cy - fy + y}`; });
}

/** ⛓ LEDGE-1 — (x, y)'s baked one-way dirs when they are an allowed turn of `declared` other than its base, else null. */
function placedTurnDirs(world, x, y, declared) {
    if (!declared || tileKindPassAt(world, x, y) !== ONE_WAY_PASS) return null;
    const turning = kindTurningOf(declared, tileKindDirsAt(world, x, y));
    return turning && turning.turn !== 0 ? turning.dirs : null;
}

/**
 * ⛓⛓ **THE INVERSE — THE OPS THAT MAKE (x,y) LOOK LIKE `desc`.**
 *
 * ⛔ THE ORDER IS THE CONTRACT, and each step is forced by a refusal in
 * `mazeRoomEditor`:
 *
 *   1. `clearEntity` — `_setWall` refuses an OCCUPIED cell, so the entities go
 *      before the tile or a floor→wall paste dies on its own leftovers;
 *   2. `setTile` — every entity op refuses a WALL tile, so the tile goes before
 *      the entities or an entity→floor paste dies the other way;
 *   3. the entity ops, a place where blocks sink first: it may not be put under the others, which may be put on it;
 *   4. `setEntrance` LAST — it refuses a wall tile too, and it is the one op
 *      that touches the world outside this cell (bound 2 in the file docblock).
 *
 * ⚠ IT EMITS OPS ONLY FOR THE FIELDS THE DESCRIPTOR PRESENTS — that is the
 * core's `tilesOnly` / `entitiesOnly` contract, and it is why the two filters
 * are a projection of this shape rather than a second op set.
 */
export function mazeWriteOps(desc, x, y) {
    const out = [];
    const hasTile = Object.prototype.hasOwnProperty.call(desc ?? {}, 'tile');
    const hasEntity = Object.prototype.hasOwnProperty.call(desc ?? {}, 'entity');
    if (hasEntity) out.push({ op: 'clearEntity', x, y });
    if (hasTile) out.push({ op: 'setTile', x, y, tile: desc.tile });
    if (hasEntity && desc.entity) {
        const e = desc.entity;
        if (e.sink) out.push({ op: 'toggleSink', x, y, on: true });
        if (e.item !== undefined) out.push({ op: 'setItem', x, y, id: e.item });
        if (e.flag !== undefined) out.push({ op: 'setFlag', x, y, index: e.flag });
        if (e.obstacle !== undefined) {
            out.push({ op: 'setObstacle', x, y, id: e.obstacle, ...(e.obstacleFrom ? { from: e.obstacleFrom } : {}), ...(e.obstacleGates ? { gates: e.obstacleGates } : {}) });
        }
        if (e.block) out.push(typeof e.block === 'string' ? { op: 'setBlockKind', x, y, kind: e.block } : { op: 'setBlock', x, y });
        if (e.button !== undefined) out.push({ op: 'setButton', x, y, index: e.button });
        if (e.mechButton !== undefined) out.push({ op: 'setMechButton', x, y, copy: e.mechButton });
        if (e.trap) out.push({ op: 'setArrowTrap', x, y, copy: e.trap.id, label: e.trap.label, lane: movedKeys(e.trap.lane, e.trap.from, x, y) });
        if (e.pulser) out.push({ op: 'setPulser', x, y, copy: true, signal: e.pulser.signal, reach: movedKeys(e.pulser.reach, e.pulser.from, x, y) });
        if (e.pull) out.push({ op: 'setPull', x, y, copy: e.pull.gate, from: movedKeys(e.pull.tiles, e.pull.from, x, y) });
        if (e.tileKind !== undefined) {
            out.push({ op: 'setTileKind', x, y, kind: e.tileKind, ...(e.tileKindDirs ? { dirs: e.tileKindDirs } : {}) });
        }
        if (e.entrance) out.push({ op: 'setEntrance', x, y });
    }
    return out;
}

/**
 * ⛓⛓ **THE OPS THAT EMPTY A MAZE CELL** — `editCore`'s optional `clearOps`
 * (maze editor tools, step B2): what the maze lab's CLEAR and a MOVE's cut are
 * made of.
 *
 * `fields` is a subset of the descriptor's `['tile', 'entity']` (`null`: both).
 *
 *  · **`entity` → one `clearEntity`**, and only when the cell holds a part
 *    that op removes. ⛔ The ENTRANCE is not one of them (bound 4 above: it has
 *    nowhere to go), so a cell whose only part is the entrance clears to
 *    NOTHING — and a CLEAR over it says "nothing to clear" rather than
 *    recording an op that changes no world.
 *  · **`tile` → `setTile floor` on a WALL.** A maze cell always HAS a tile
 *    (`readMazeCell` never answers `tile: null` for an in-bounds cell), so the
 *    empty tile is FLOOR — the tile every other part stands on. A floor cell
 *    has no tile to clear.
 *
 * ⛔ THE ORDER IS `mazeWriteOps`' ORDER, for the same refusal: entities first,
 * then the tile. (A wall holds no entity but a pulser or a place where blocks
 * sink, which do not mind the order; the order is kept so a world that broke that rule
 * still clears instead of refusing on its own leftovers.)
 *
 * ⚠ `incoming` (the descriptor a REPLACE paste is about to write) skips a
 * field that paste will write anyway, as Seedling's does. The maze lab offers
 * no REPLACE paste — `mazeWriteOps` already EMPTIES the entity field before it
 * writes one (its `clearEntity`), and always writes the tile, so a REPLACE
 * would land the same world as an ADD (pinned in `mazeEditTools.test.js`).
 */
export function mazeClearOps(record, x, y, { fields = null, incoming = null } = {}) {
    const want = (f) => fields === null || fields.includes(f);
    const cell = readMazeCell(record, x, y);
    const out = [];
    if (want('entity') && cell.entity
        && Object.keys(cell.entity).some((k) => k !== 'entrance')) {
        out.push({ op: 'clearEntity', x, y });
    }
    if (want('tile') && cell.tile === 'wall' && !incoming?.tile) {
        out.push({ op: 'setTile', x, y, tile: 'floor' });
    }
    return out;
}

/**
 * ⛓ THE ADAPTER. `locationNameFormat` is the ONE page-level convention an op
 * does not carry (`applyEditOp`'s own note), so it is a construction parameter
 * here rather than a default this file invents.
 */
export function createMazeEditAdapter({ locationNameFormat = undefined, tileKinds = undefined, loadError = roomLoadError } = {}) {
    // ⛓ lab-maze-pull-edits — which loader must open the room again: the single-room page's, or a set's (`setRoomLoadError`)
    const pressRefusal = pressRefusalBy(loadError);
    const base = locationNameFormat ? { locationNameFormat } : {};
    // ⛓ TILE-3 — the loaded packs' declared tile kinds, which `setTileKind` is checked against: an object, or a
    //   function answering the current one (a page whose packs load after the adapter is built).
    const optsNow = () => {
        const declared = typeof tileKinds === 'function' ? tileKinds() : tileKinds;
        return declared === undefined ? base : { ...base, tileKinds: declared };
    };
    return Object.freeze({
        name: 'maze',
        /**
         * ⛓⛓ ONE ATOMIC OP, ON A CLONE. ⛔ `applyEditOp` writes THROUGH the
         * world it is handed (`setTile` and friends are the engine's mutators),
         * so the clone is what makes the core's "the input is never mutated"
         * true. A refusal discards the clone — a half-written world is never
         * handed back, which is the same promise the group's all-or-nothing
         * arm makes one level up.
         *
         * ⚠ THE OP RETURNED IS `applyEditOp`'s RESOLVED one, verbatim: a
         * `setButton index: null` comes back carrying the index that was
         * actually allocated, exactly as a recorded directive carries its
         * drawn parameters. A session that stored the op it was HANDED would
         * replay a different gadget on a world that had grown one.
         */
        apply(record, op) {
            const next = cloneWorld(record);
            const res = applyBesideThings(next, op, (world) => applyEditOp(world, op, optsNow()));
            if (!res.ok) {
                // ⛓ the editor's own sentence, with no prefix (⚖ the maintainer 2026-12-16, fc7f67d7 "Drop the prefix")
                return { ok: false, description: res.description, reason: res.reason };
            }
            return { ok: true, op: res.op, description: res.description, record: next };
        },
        /**
         * ⛓ lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f, question 4) — a refused paste, fill, move, clear or
         * stroke says the editor's own sentence and that nothing changed (`editCore.applyOne`'s optional hook).
         */
        groupRefusalText: (res) => `${res.description} Nothing was changed.`,
        /**
         * ⛓ lab-maze-pull-edits (⚖ the maintainer 2026-12-20, 77eb540a) — a press that would make a room the lab can't open again.
         * ⛔ Not asked in `apply`: undo replays every edit through that, and a paste may pass through a broken middle step.
         */
        pressRefusal,
        /** ⚖ the maintainer 2026-12-22 — an edit that left a character no tile says that it went. */
        pressNote: removedCharactersText,
        /** ⛓ A paste or a CLEAR seats the things once, when it is finished. */
        finishGroup: finishThings,
        equal: (a, b) => worldsEqual(a, b) && sameThings(a, b),
        bounds: (record) => ({ w: record.width, h: record.height }),
        // ⛓ LEDGE-1 — with the declared kinds, so a turned one-way kind's dirs ride the descriptor (`readMazeCell`).
        readCell: (record, x, y) => readMazeCell(record, x, y, { tileKinds: optsNow().tileKinds ?? null }),
        writeOps: mazeWriteOps,
        clearOps: mazeClearOps,
    });
}

/** ⛓ The default adapter — every caller that has no page convention to carry. */
export const mazeEditAdapter = createMazeEditAdapter();

/** ⛓ lab-maze-pull-edits — the same for a room OF A SET: its presses are judged by the set's loader. */
export const mazeSetRoomEditAdapter = createMazeEditAdapter({ loadError: setRoomLoadError });

/** ⛓ Re-exported so a caller can read the vocabulary off the adapter's own
 *  module rather than reaching past it into the editor. ⛔ The SAME frozen
 *  array, not a copy. */
export { EDIT_OPS };

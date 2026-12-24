/**
 * Maze tile editor — palette state and edit-application logic.
 *
 * Headless: no DOM. Click-to-tile-coord conversion and palette
 * rendering live in mazeRoomUI; this module is the pure-logic core
 * the panel calls after resolving a click into a tile coordinate.
 *
 * v1 palette (docs/json/developer/procgen/maze.md §"Panel and runtime"):
 *   - floor / wall (tile values)
 *   - entrance (single instance, click moves)
 *   - item (with item-id picker + AP-canonical location name)
 *   - obstacle (with obstacle-id picker)
 *
 * ⛓⛓⛓ PROCGEN ELEMENTS arc 2, slice 4 — **BLOCK / BUTTON / FLAG**, the three
 * brushes that let a person build the reverse-pull gadget by hand (arc-2
 * §10.11.2). Each is the engine's own accessor (`setBlock` / `setButton` /
 * `setItem`) plus the LIBRARY ENTRY without which the mechanism is inert:
 *
 *   - a BUTTON with no `buttonLib` entry HOLDS NOTHING (`heldTokens` reads
 *     `holds` off the entry), so the door it is supposed to open never opens;
 *   - a FLAG with no `itemLib` entry is a plain item — `kind:'flag'` is the
 *     DECLARATION layer 1 and the renderer read (slice 1 §8.6);
 *   - a BUTTON also registers its matching `door_A{n}` obstacle entry, because
 *     `isObstacleCleared` returns TRUE for an id the library does not hold, so a
 *     door placed without one would be a gate that does not gate.
 *
 * ⛔ **THE IDS COME FROM THE BINDING'S OWN ALLOCATOR** (`procgenCore/elements.
 * guardIdsFor` / `flagIdFor`), never from a private scheme here. A page that
 * invented `button_1` would build gadgets the generator cannot read back, and
 * the two spellings would drift with nobody to notice. What IS local is picking
 * the next FREE index, because only a caller holding a world knows which are
 * taken.
 *
 * v1.1 deferred:
 *   - exit placement (needs side picker, exit_id management)
 *   - logic gate (RuleTreeEditor integration)
 */

import {
    TILE_FLOOR,
    TILE_WALL,
    setTile,
    getTile,
    setEntrance,
    setItem,
    clearItem,
    setObstacle,
    clearObstacle,
    setBlock,
    clearBlock,
    setButton,
    clearButton,
    getItem,
    getObstacle,
    getBlock,
    getButton,
    getExitAt,
    isExit,
    sinksBlock,
} from './mazeRoomEngine.js';
/**
 * ⛔ `procgenCore/elements.js` AND NOT `procgenMaze.js`: this file is an
 * editor, and importing the generator for three template strings would put the
 * loop, the area graph and every element module into its importers' graph. The definitions moved to `procgenCore/`
 * (which imports nothing substrate-side) and `procgenMaze` re-exports them.
 */
import { flagIdFor, guardIdsFor } from '../procgenCore/elements.js';
import {
    STRIKE_OPS, STRIKE_TEXTS, applyStrikeOp, isStruckId, placeStruckCopy, plainBlockKind, releaseBlockKind, releaseObstacle,
    takenNames,
} from './mazeStrikeFeatures.js';
import {
    MECHANISM_OPS, applyMechanismOp, isMechanismId, lockGatesAt, ownGateRefusal, placeMechanismCopy, pulserAt, pulserWallRefusal, releaseButton, releaseMechanism, releaseTrapsAndPulsers, trapAt,
} from './mazeMechanisms.js';
import { RULE_LOCK_OPS, applyRuleLockOp, isTileKindLock, recallRuleLock, releaseRuleLock, ruleLockRefusal } from './mazeRuleLocks.js';
import { HAZARD_OPS, HAZARD_TEXTS, applyHazardOp, pullAt, releasePull, setSink } from './mazeHazardFeatures.js';
import { MOVING_HAZARD_OPS, applyMovingHazardOp, releaseMovingHazard } from './mazeMovingHazards.js';
import {
    BLOCKED_PASS, DEFAULT_TERRAIN_PASS, NEEDS_PASS, ONE_WAY_PASS, TERRAIN_DIRS, TILE_KIND_REFUSALS, tileKindDirsAt, declaredPassOf, liftTileKind, lowerTileKind, needsRealisationRefusal,
    kindRotations, kindTurningOf, occupiedWorldCells, passLabel, tileKindGateId, tileKindNeedsAt, tileKindPassAt, tileKindRefusal,
} from './mazeTileKinds.js';

/**
 * ⛓ TILE-3 — the declared kinds the palette offers: every one the loaded packs do not refuse
 * (`mazeTileKinds.tileKindRefusal`; ⛓ PASS-1: a wall-based kind is offered when it is blocked, and a kind whose look
 * lies about its pass, or whose pass cannot be read, is not).
 */
export function placeableTileKinds(declared) {
    return Object.keys(declared ?? {}).filter((k) => tileKindRefusal(k, declared) === null);
}

export const PALETTE_TYPES = Object.freeze({
    FLOOR:    'floor',
    WALL:     'wall',
    ENTRANCE: 'entrance',
    ITEM:     'item',
    OBSTACLE: 'obstacle',
    BLOCK:    'block',
    BUTTON:   'button',
    FLAG:     'flag',
    ERASE:    'erase',
    /** ⛓ CONTENT SETS TILE-3 — a pack-declared tile kind (`mazeTileKinds.js`), chosen from the loaded packs. */
    TILE_KIND: 'tileKind',
});

export const PALETTE_ENTRIES = Object.freeze([
    { type: PALETTE_TYPES.FLOOR,    label: 'Floor',    glyph: '·' },
    { type: PALETTE_TYPES.WALL,     label: 'Wall',     glyph: '█' },
    { type: PALETTE_TYPES.ENTRANCE, label: 'Entrance', glyph: '◆' },
    { type: PALETTE_TYPES.ITEM,     label: 'Item',     glyph: '○' },
    { type: PALETTE_TYPES.OBSTACLE, label: 'Obstacle', glyph: '✕' },
    /** ⛓ arc 2 slice 4 — the gadget's three parts, each with its lib entry. */
    { type: PALETTE_TYPES.BLOCK,    label: 'Block',    glyph: '▣' },
    { type: PALETTE_TYPES.BUTTON,   label: 'Button',   glyph: '◉' },
    { type: PALETTE_TYPES.FLAG,     label: 'Flag',     glyph: '⚑' },
    /** ⛓ TILE-3 — the kind is the editor's `selectedTileKind`, one the loaded packs declare (`setTileKinds`). */
    { type: PALETTE_TYPES.TILE_KIND, label: 'Tile kind', glyph: '▤' },
    { type: PALETTE_TYPES.ERASE,    label: 'Erase entity', glyph: '⌫' },
]);

/**
 * ⛓ THE NEXT FREE INDEX for a per-instance id family, scanned off the WORLD
 * rather than counted on the editor. ⛔ Asked of the world for trap 263's
 * reason ("ask the world, not the tool that changed it"): an editor that kept
 * its own counter would collide with the ids the BINDING wrote the moment a
 * generated level was edited, which is the only interesting case.
 */
function nextFreeIndex(taken) {
    let n = 0;
    while (taken(n)) n += 1;
    return n;
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE OPS — PROCGEN ELEMENTS ARC 2, SLICE 4 (constructive §18.2's residue)
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⛔ **AN EDIT IS AN OP, NOT A DESCRIPTION**, and that sentence is the whole
 * change. Constructive slice 12 recorded a maze edit as
 * `{n, type, at, palette, description}` — the editor's SELECTED TYPE and the
 * cell — while `_setItem`/`_setObstacle` read `selectedItemId`/
 * `selectedObstacleId`, which no payload carried. Folding that list would place
 * A DIFFERENT BODY AT THE RIGHT CELL, so `agreementWithPayload` REFUSED an
 * edited payload by name and `?gen=` could not reproduce one (§17.2, §18.2).
 *
 * An op is CLOSED: it carries its whole argument, so applying it needs no
 * editor and no selection state.
 *
 *     {op:'setTile',     x, y, tile:'floor'|'wall'}
 *     {op:'setEntrance', x, y}
 *     {op:'setItem',     x, y, id}
 *     {op:'setObstacle', x, y, id}
 *     {op:'setBlock',    x, y}
 *     {op:'setButton',   x, y, index}     → guardIdsFor(index)
 *     {op:'setFlag',     x, y, index}     → flagIdFor(`K${index}`)
 *     {op:'clearEntity', x, y}            everything on the tile; with `thingsFirst`, the moving hazard whose path the tile is
 *                                         on before anything else, and a sink only when nothing stands on it
 *
 * ⛓⛓ **THE OP THAT IS RECORDED IS THE ONE THAT WAS PERFORMED, WITH ITS INDEX
 * RESOLVED** — the same law `applyDirective` already follows for a directive's
 * drawn parameters (*"a RECORDED directive's params are the RESOLVED values, so
 * the replay spends no draw"*). A button op that said "take the next free
 * index" would allocate a DIFFERENT id on a world that had grown one, and the
 * replay would build a gadget nobody edited.
 *
 * ⛔ AND THERE IS EXACTLY ONE APPLICATION PATH: `applyAt` builds an op from the
 * palette selection and hands it to `applyEditOp`, which is what a REPLAY calls
 * too. Two paths would be two answers to *"what does this edit do"*, and the
 * replay's would be the one nobody looks at.
 */
export const EDIT_OPS = Object.freeze([
    'setTile', 'setEntrance', 'setItem', 'setObstacle', 'setBlock', 'setButton', 'setFlag',
    'clearEntity',
    // ⛓ CONTENT SETS TILE-3 — place a pack-declared tile kind (`mazeTileKinds.js`); `clearEntity` removes it.
    'setTileKind',
    // ⛓ F3 lab-maze-exits-entry-gates — interior exits (place / move by id, delete) and entry gates (set, clear). Only
    //   the lab's own palette (`mazeLabFeatureTools.js`) issues them; a replay goes through this same table.
    'setExit', 'clearExit', 'setEntryGate', 'clearEntryGate',
    // ⛓ F4 lab-maze-strike-family — rocks, poles, ropes, strike items and block kinds (`mazeStrikeFeatures.js`).
    ...STRIKE_OPS,
    // ⛓ F5 lab-maze-mechanisms — buttons, signal doors, one-sided locks, arrow traps and pulsers (`mazeMechanisms.js`).
    ...MECHANISM_OPS,
    // ⛓ F6 lab-maze-hazards — places where blocks sink and traps that pull you in (`mazeHazardFeatures.js`).
    ...HAZARD_OPS,
    // ⛓ F8 lab-maze-rule-locks — a lock with its own rule, placed or changed (`mazeRuleLocks.js`).
    ...RULE_LOCK_OPS,
    // ⛓ lab-moving-hazards — a moving hazard on a path of its own (`mazeMovingHazards.js`); `clearEntity` with `thingsFirst` takes it.
    ...MOVING_HAZARD_OPS,
]);

export const TILE_NAMES = Object.freeze({ floor: TILE_FLOOR, wall: TILE_WALL });

/**
 * ⛓ `button_A3` → 3. Derived from the ONE allocator by search rather than by a
 * regexp, so a change to the id shape cannot leave a second spelling behind.
 *
 * ⛓ EXPORTED for EDITOR v3 slice A1: `mazeEditAdapter.readCell` has to answer
 * *"which button is at this cell"* in the vocabulary `setButton` takes — the
 * INDEX — and a second inversion over there would be exactly the drifting
 * spelling this search exists to prevent.
 */
export function indexOfGuardId(buttonId) {
    for (let n = 0; n < 64; n += 1) if (guardIdsFor(n).button === buttonId) return n;
    return null;
}

/**
 * ⛓ `flag_K2` → 2 — the SAME search, over the flag allocator, and it is here
 * beside `indexOfGuardId` for the same reason (EDITOR v3 slice A1). ⛔ Returns
 * `null` for an item id that is not a flag, which is what tells a plain ITEM
 * from a flag at the adapter's `readCell`: the two are the same cell to the
 * engine (`_setFlag` places an item) and different ops to the editor, because
 * only the flag carries the `itemLib` entry the renderer and layer 1 read.
 */
export function indexOfFlagId(itemId) {
    for (let n = 0; n < 64; n += 1) if (flagIdFor(`K${n}`) === itemId) return n;
    return null;
}

const DEFAULT_LOCATION_NAME_FORMAT = (x, y) => `Edited Location ${x},${y}`;

/**
 * ⛓⛓⛓ **APPLY ONE OP — THE ONE APPLICATION PATH**, used by the palette (through
 * `applyAt`) and by a payload REPLAY alike.
 *
 * ⛔ It needs no palette selection, which is exactly the property the old
 * DESCRIPTION record lacked: every argument is in the op. The editor it builds
 * is a throwaway holding only the location-name format, because that is the one
 * page-level convention an op does not carry (and a replay wants the same one).
 *
 * @returns the same descriptor `applyAt` returns, including the RESOLVED op.
 */
export function applyEditOp(world, op, { locationNameFormat = DEFAULT_LOCATION_NAME_FORMAT, tileKinds = null } = {}) {
    if (!world) return notOk('no-world', 'No world loaded.');
    if (!op || !EDIT_OPS.includes(op.op)) {
        return unknownOp(op?.op);
    }
    const { x, y } = op;
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
        return notOk('bad-cell', `Edit op ${op.op} names cell ${JSON.stringify([x, y])}, which `
            + 'is not a pair of integers.');
    }
    if (!withinBounds(world, x, y)) {
        return notOk('out-of-bounds', `Tile (${x},${y}) is out of bounds.`);
    }
    const ed = new MazeRoomEditor({ locationNameFormat });
    /**
     * ⛓ TILE-3 — a cell holding a placed tile kind takes nothing else (the kind stands on an EMPTY cell, and walling
     * it would change its pass under its look): every op but `setTileKind`, `clearEntity` and `setTile floor` is
     * refused there, by name.
     * ⛓ PASS-1 — and `setTile floor` only on a walkable kind (a no-op there): on a BLOCKED kind it would open the wall
     * the kind lowered to while the kind still says blocked, so it is refused by name — erase the kind first.
     * ⛓ PASS-2 — the same for a NEEDS kind: painting over its cell is refused by name.
     */
    const heldKind = world.tileKinds?.get(`${x},${y}`);
    const heldPass = heldKind ? tileKindPassAt(world, x, y) : null;
    if (heldKind && op.op === 'setTile' && op.tile === 'floor' && heldPass !== DEFAULT_TERRAIN_PASS) {
        return notOk(`${heldPass}-tile-kind`, TILE_KIND_REFUSALS.floorOverBlocked(x, y, heldKind, heldPass));
    }
    if (op.op === 'setRuleLock' && isTileKindLock(world, x, y)) return ruleLockRefusal(world, x, y); // ⛓ F8: it says what to erase
    // ⛓ F4 — a stance writes nothing on the cell the player stands on, so a kind there does not refuse it. ⛓ F5 — nor does a tile a
    //   trap fires over or a pulser reaches. ⛓ F6 — nor a tile a trap pulls you in from. A moving hazard says itself what is in its way.
    if (heldKind && !['setTileKind', 'clearEntity', 'setStance', 'clearStance', 'toggleLane', 'toggleReach', 'togglePull', 'setMovingHazard'].includes(op.op)
        && !(op.op === 'setTile' && op.tile === 'floor')) {
        return notOk('occupied-tile-kind', `Tile (${x},${y}) holds the tile kind "${heldKind}"; `
            + 'erase it first.');
    }
    switch (op.op) {
        case 'setTile': {
            if (op.tile === 'wall') return ed._setWall(world, x, y);
            if (op.tile !== 'floor') {
                return notOk('bad-tile', `setTile names tile ${JSON.stringify(op.tile)}; the `
                    + `declared names are [${Object.keys(TILE_NAMES).join(', ')}].`);
            }
            return ed._setTile(world, x, y, TILE_FLOOR, 'floor');
        }
        case 'setEntrance': return ed._setEntrance(world, x, y);
        case 'setItem': return ed._setItem(world, x, y, op.id);
        case 'setObstacle': {
            const was = getObstacle(world, x, y);
            const res = ed._setObstacle(world, x, y, op.id, op.from ?? null, op.gates ?? null);
            if (res.ok) releaseRuleLock(world, was); // ⛓ F8
            return res;
        }
        case 'setRuleLock': return applyRuleLockOp(world, op);
        case 'setBlock': return ed._setBlock(world, x, y);
        case 'setButton': return ed._setButton(world, x, y, op.index ?? null);
        case 'setFlag': return ed._setFlag(world, x, y, op.index ?? null);
        case 'setTileKind': return ed._setTileKind(world, x, y, op.kind, tileKinds, op.dirs);
        case 'setExit': return setInteriorExit(world, x, y, op.exit_id ?? null);
        case 'clearExit': return clearInteriorExit(world, x, y);
        case 'setEntryGate': return setEntryGateAt(world, x, y, op.dir, op.gate);
        case 'clearEntryGate': return clearEntryGateAt(world, x, y, op.dir);
        case 'clearEntity': return ed._eraseEntity(world, x, y, op.thingsFirst === true);
        case 'setMovingHazard': return applyMovingHazardOp(world, op);
        case 'toggleSink': case 'setPull': case 'togglePull': return applyHazardOp(world, op);
        default: return (MECHANISM_OPS.includes(op.op) ? applyMechanismOp(world, op) : applyStrikeOp(world, op)) ?? unknownOp(op);
    }
}

function unknownOp(op) {
    return notOk('unknown-op', `Unknown edit op ${JSON.stringify(op)} — the declared `
        + `ops are [${EDIT_OPS.join(', ')}]. ⛓ An edit recorded before this shape existed `
        + 'is a DESCRIPTION and cannot be replayed; load its level instead.');
}

export class MazeRoomEditor {
    constructor({
        itemLib = {},
        obstacleLib = {},
        defaultItemId = null,
        defaultObstacleId = null,
        locationNameFormat = DEFAULT_LOCATION_NAME_FORMAT,
    } = {}) {
        this.itemLib = itemLib;
        this.obstacleLib = obstacleLib;
        this.selectedType = PALETTE_TYPES.FLOOR;
        this.selectedItemId = defaultItemId ?? firstKey(itemLib);
        this.selectedObstacleId = defaultObstacleId ?? firstKey(obstacleLib);
        this.locationNameFormat = locationNameFormat;
        /** ⛓ TILE-3 — the loaded packs' declared tile kinds (`mazeTileArt.tileKindKeys`), and the one selected. */
        this.tileKinds = null;
        this.selectedTileKind = null;
    }

    /**
     * ⛓ TILE-3 — the tile kinds the world's loaded packs declare (`{ conceptKey: { artKey, base } }`), which the
     * TILE KIND palette entry places. A kind whose base is `wall` is not offered (`placeableTileKinds`).
     */
    setTileKinds(declared) {
        this.tileKinds = declared ?? null;
        const offered = placeableTileKinds(this.tileKinds);
        if (!offered.includes(this.selectedTileKind)) this.selectedTileKind = offered[0] ?? null;
    }

    selectTileKind(kind) { this.selectedTileKind = kind; }

    setLibraries(itemLib, obstacleLib) {
        this.itemLib = itemLib ?? {};
        this.obstacleLib = obstacleLib ?? {};
        if (!this.selectedItemId || !(this.selectedItemId in this.itemLib)) {
            this.selectedItemId = firstKey(this.itemLib);
        }
        if (!this.selectedObstacleId || !(this.selectedObstacleId in this.obstacleLib)) {
            this.selectedObstacleId = firstKey(this.obstacleLib);
        }
    }

    selectType(type) {
        if (!Object.values(PALETTE_TYPES).includes(type)) {
            throw new Error(`MazeRoomEditor.selectType: unknown type ${type}`);
        }
        this.selectedType = type;
    }

    selectItemId(id) { this.selectedItemId = id; }
    selectObstacleId(id) { this.selectedObstacleId = id; }

    /**
     * Apply the currently-selected palette entry to the given tile.
     *
     * Returns a small descriptor of what changed:
     *   {
     *     type: 'noop' | 'tile' | 'entrance' | 'item' | 'obstacle' | 'erase',
     *     ok: boolean,
     *     reason?: string,           // when ok === false
     *     description: string,       // human-readable summary
     *   }
     *
     * Caller is responsible for re-running the verifier and re-rendering.
     */
    /**
     * ⛓⛓ THE PALETTE SELECTION + A CELL → A **CLOSED OP**. ⛔ This is where the
     * editor's private state (`selectedItemId`, `selectedObstacleId`) is spent,
     * and it is the ONLY place: from here on the op carries its own argument
     * and a replay needs no editor. `index: null` on the two allocating ops
     * means *"ask the world for the next free one"* — `applyEditOp` resolves it
     * and the DESCRIPTOR carries the number that was actually used.
     */
    opFor(x, y) {
        switch (this.selectedType) {
            case PALETTE_TYPES.FLOOR: return { op: 'setTile', x, y, tile: 'floor' };
            case PALETTE_TYPES.WALL: return { op: 'setTile', x, y, tile: 'wall' };
            case PALETTE_TYPES.ENTRANCE: return { op: 'setEntrance', x, y };
            case PALETTE_TYPES.ITEM: return { op: 'setItem', x, y, id: this.selectedItemId };
            case PALETTE_TYPES.OBSTACLE:
                return { op: 'setObstacle', x, y, id: this.selectedObstacleId };
            case PALETTE_TYPES.BLOCK: return { op: 'setBlock', x, y };
            case PALETTE_TYPES.BUTTON: return { op: 'setButton', x, y, index: null };
            case PALETTE_TYPES.FLAG: return { op: 'setFlag', x, y, index: null };
            case PALETTE_TYPES.ERASE: return { op: 'clearEntity', x, y, thingsFirst: true };
            case PALETTE_TYPES.TILE_KIND: return { op: 'setTileKind', x, y, kind: this.selectedTileKind };
            default: return null;
        }
    }

    applyAt(world, x, y) {
        if (!world) return notOk('no-world', 'No world loaded.');
        if (!withinBounds(world, x, y)) return notOk('out-of-bounds', `Tile (${x},${y}) is out of bounds.`);
        const op = this.opFor(x, y);
        if (!op) return notOk('unknown-type', `Unknown palette type ${this.selectedType}.`);
        /**
         * ⛔ ONE APPLICATION PATH — a press and a REPLAY go through the same
         * function, so a defect in one is a defect in both and the replay's
         * cannot be the one nobody looks at. ⚠ The two id-bearing ops keep this
         * editor's own libraries by carrying the SELECTED id in the op.
         */
        return applyEditOp(world, op, { locationNameFormat: this.locationNameFormat, tileKinds: this.tileKinds });
    }

    // --- per-type apply ---

    _setTile(world, x, y, tileValue, label) {
        const op = { op: 'setTile', x, y, tile: label };
        const before = getTile(world, x, y);
        if (before === tileValue) return ok('tile', `Tile (${x},${y}) already ${label}.`, op);
        const pulser = tileValue === TILE_FLOOR ? pulserWallRefusal(world, x, y) : null; // ⛓ F5 (M28)
        if (pulser) return pulser;
        setTile(world, x, y, tileValue);
        return ok('tile', `Set tile (${x},${y}) to ${label}.`, op);
    }

    _setWall(world, x, y) {
        // Placing a wall over the entrance, an exit, an item, or an
        // obstacle would silently break invariants the engine relies
        // on (entrance must be floor; exits must be reachable). Refuse
        // and report a clear reason rather than corrupt the world.
        if (world.entrance.x === x && world.entrance.y === y) {
            return notOk('protected-entrance', 'Cannot place wall on the entrance.');
        }
        if (isExit(world, x, y)) {
            return notOk('protected-exit', 'Cannot place wall on an exit tile.');
        }
        /**
         * ⛓ SLICE 4 — A BLOCK AND A BUTTON COUNT AS OCCUPANTS TOO. A wall
         * written over a block would leave a pushable entity inside solid rock:
         * `step` never lets the player reach it, `createState` still puts it in
         * the visited key, and the level would carry a piece nothing can move.
         */
        if (getItem(world, x, y) || getObstacle(world, x, y)
            || getBlock(world, x, y) || getButton(world, x, y)) {
            return notOk('occupied', 'Tile is occupied; erase the entity first.');
        }
        return this._setTile(world, x, y, TILE_WALL, 'wall');
    }

    _setEntrance(world, x, y) {
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'Entrance must be on a floor tile.');
        }
        if (isExit(world, x, y)) {
            return notOk('exit-tile', 'Cannot place entrance on an exit.');
        }
        const op = { op: 'setEntrance', x, y };
        const before = { ...world.entrance };
        if (before.x === x && before.y === y) {
            return ok('entrance', `Entrance already at (${x},${y}).`, op);
        }
        setEntrance(world, x, y);
        return ok('entrance', `Moved entrance to (${x},${y}) (was (${before.x},${before.y})).`,
            op);
    }

    _setItem(world, x, y, itemId = this.selectedItemId) {
        if (!itemId) return notOk('no-item', 'No item id selected.');
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'Item must be on a floor tile.');
        }
        if (getObstacle(world, x, y)) {
            return notOk('occupied', 'Tile already has an obstacle.');
        }
        if (isExit(world, x, y)) {
            return notOk('exit-tile', 'Cannot place an item on an exit tile.');
        }
        setItem(world, x, y, itemId);
        ensureItemLocationNameMap(world);
        const locationName = this.locationNameFormat(x, y);
        world.itemLocationNames.set(`${x},${y}`, locationName);
        return ok('item', `Placed item ${itemId} at (${x},${y}).`,
            { op: 'setItem', x, y, id: itemId });
    }

    _setObstacle(world, x, y, obstacleId = this.selectedObstacleId, from = null, gates = null) {
        if (!obstacleId) return notOk('no-obstacle', 'No obstacle id selected.');
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'Obstacle must be on a floor tile.');
        }
        if (getItem(world, x, y)) {
            return notOk('occupied', 'Tile already has an item.');
        }
        if (world.entrance.x === x && world.entrance.y === y) {
            return notOk('protected-entrance', 'Cannot place an obstacle on the entrance.');
        }
        // ⛓ F4 — a rock, pole or rope gets a record of its own; an id the room does not hold (T26, ⚖ the maintainer
        //   3e17f274) is refused, because the engine reads an unknown obstacle as open.
        // ⛓ F5 — a button that stays down cannot share its tile with an obstacle: the engine would not load the room.
        if (world.buttonLib?.[getButton(world, x, y)]?.latch !== undefined) return notOk('occupied', STRIKE_TEXTS.occupied());
        if (isMechanismId(world, obstacleId)) {
            return applyMechanismOp(world, { x, y, id: obstacleId, gates }, (w, o) => placeMechanismCopy(w, o.x, o.y, o.id, o.gates));
        }
        if (isStruckId(world, obstacleId)) return placeStruckCopy(world, x, y, obstacleId, from);
        recallRuleLock(world, obstacleId); // ⛓ F8 — a move's paste finds the record its cut took away
        if (world.obstacleLib && !Object.hasOwn(world.obstacleLib, obstacleId)) {
            return notOk('not-in-room', STRIKE_TEXTS.notInRoom('obstacle'));
        }
        setObstacle(world, x, y, obstacleId);
        return ok('obstacle', `Placed obstacle ${obstacleId} at (${x},${y}).`,
            { op: 'setObstacle', x, y, id: obstacleId });
    }

    /**
     * ⛓ A PUSHABLE BLOCK — the gadget's moving part. ⛔ `world.blocks` is the
     * level's INITIAL layout; `state.blocks` is where they are mid-solve, and
     * this brush edits the level (`mazeRoomEngine.js`'s own note at `setBlock`).
     *
     * ⚠ A block ON the exit, or in line with it with wall beyond, is a way to
     * build an UNSOLVABLE level (slice 1 §8.4) — and it is not refused here.
     * ⚖ §3.8's law is that editing never bypasses the ORACLE, not that the
     * editor second-guesses it: the certification drops on every edit and SOLVE
     * is what says whether the room still works. Refusing here would be this
     * file inventing a solvability rule beside the one that exists.
     */
    _setBlock(world, x, y) {
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'A block must stand on a floor tile.');
        }
        const op = { op: 'setBlock', x, y };
        if (getBlock(world, x, y)) {
            return ok('block', `A block is already at (${x},${y}).`, op);
        }
        setBlock(world, x, y, plainBlockKind(world)); // ⛓ F4: a walked block in a room with kinds (⚖ 3e17f274 Q4)
        return ok('block', `Placed a pushable block at (${x},${y}).`, op);
    }

    /**
     * ⛓⛓ A BUTTON, ITS HELD TOKEN AND THE DOOR THAT TOKEN OPENS — three
     * writes, because any one of them alone is inert:
     *
     *  1. `world.buttons` — the cell;
     *  2. `world.buttonLib[button_A{n}] = {kind:'button', holds:'sw_A{n}'}` —
     *     without it `heldTokens` derives nothing and the button is scenery;
     *  3. `world.obstacleLib[door_A{n}] = combo_list [['sw_A{n}']]` — REGISTERED
     *     but NOT PLACED, so the OBSTACLE brush can put that door where the
     *     builder wants it. ⛔ `isObstacleCleared` is permissive for an id the
     *     library does not hold, so a door placed without its entry would open
     *     for everybody — registering here is what stops that.
     *
     * ⚠ THE DOOR MUST END UP AT LEAST **TWO** CELLS FROM ITS BUTTON or the
     * gadget is decorative: the player standing on the button presses it
     * themselves and steps straight through (slice 1 §8.5, the gate-of-arrival
     * exception). Said in the description, not enforced — where the door goes is
     * the next click's business and the ORACLE is what grades the result.
     */
    _setButton(world, x, y, index = null) {
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'A button must be on a floor tile.');
        }
        const existing = getButton(world, x, y);
        if (existing) {
            return ok('button', `Button ${existing} is already at (${x},${y}).`,
                { op: 'setButton', x, y, index: indexOfGuardId(existing) });
        }
        /**
         * ⛓ THE INDEX IS RESOLVED HERE AND RECORDED IN THE OP. A replay passes
         * the one that was ALLOCATED; only a fresh press leaves it `null` and
         * asks the world for the next free one.
         */
        // ⛓ F5: nor one whose signal is already a name here (an item, a trap's or a lock's signal): the two would mix.
        const names = index === null ? takenNames(world) : null;
        const n = index ?? nextFreeIndex((k) => guardIdsFor(k).button in (world.buttonLib ?? {})
            || guardIdsFor(k).door in (world.obstacleLib ?? {}) || names.has(guardIdsFor(k).hold));
        const ids = guardIdsFor(n);
        setButton(world, x, y, ids.button);
        world.buttonLib = {
            ...(world.buttonLib ?? {}),
            [ids.button]: { id: ids.button, kind: 'button', holds: ids.hold },
        };
        world.obstacleLib = {
            ...(world.obstacleLib ?? {}),
            [ids.door]: {
                name: `Guard Door ${ids.door}`,
                id: ids.door,
                clear_set_type: 'combo_list',
                clear_set: [[ids.hold]],
                color: '#b07f3f',
                feature: 'element_guard',
            },
        };
        return ok('button', `Placed ${ids.button} at (${x},${y}); it HOLDS ${ids.hold} while a `
            + `block (or the player) stands on it, and ${ids.door} is now in the obstacle `
            + 'library — place it at least TWO cells away, or the player presses the button '
            + 'and walks straight through.', { op: 'setButton', x, y, index: n });
    }

    /**
     * ⛓ A FLAG — a step-on LATCH (⚖ design rulings 21-22). In the engine it is
     * an ITEM and `kind: 'flag'` is INERT there, because every pickup is already
     * permanent (slice 1 §8.6); the `kind` is the DECLARATION the renderer and
     * layer 1 read, which is why the library entry is written and not just the
     * cell.
     */
    _setFlag(world, x, y, index = null) {
        if (getTile(world, x, y) === TILE_WALL) {
            return notOk('wall-tile', 'A flag must be on a floor tile.');
        }
        if (getObstacle(world, x, y)) {
            return notOk('occupied', 'Tile already has an obstacle.');
        }
        if (isExit(world, x, y)) {
            return notOk('exit-tile', 'Cannot place a flag on an exit tile.');
        }
        const n = index ?? nextFreeIndex((k) => flagIdFor(`K${k}`) in (world.itemLib ?? {}));
        const id = flagIdFor(`K${n}`);
        world.itemLib = {
            ...(world.itemLib ?? {}),
            [id]: {
                name: `Area Flag ${id}`,
                id,
                classification: 'progression',
                kind: 'flag',
                color: '#e0c07f',
                symbol: 'flag',
                feature: 'area_graph',
            },
        };
        setItem(world, x, y, id);
        ensureItemLocationNameMap(world);
        world.itemLocationNames.set(`${x},${y}`, this.locationNameFormat(x, y));
        return ok('flag', `Placed ${id} at (${x},${y}) — a step-on LATCH: picking it up is `
            + 'permanent, which is what makes it a flag rather than a held button.',
        { op: 'setFlag', x, y, index: n });
    }

    /**
     * ⛓ SLICE 4 — ERASE takes the BLOCK and the BUTTON too. ⛔ The button's
     * LIBRARY ENTRY is deliberately LEFT: `door_A{n}` may still be on the grid
     * and `isObstacleCleared` would then open it for everybody. An id whose
     * cell is gone costs nothing (`serializeMazeEntities` emits `buttonLib` from
     * the object, and a door with no presser is a door nobody opens — which is
     * a level the ORACLE refuses, by name, rather than one that silently
     * solves).
     */
    /**
     * ⛓ TILE-3 — place a pack-declared tile kind on (x,y). Refused by name: no loaded pack declares tile kinds, the
     * kind is undeclared or its look lies about its pass (`mazeTileKinds.tileKindRefusal`), the cell is a wall, or
     * anything else names the cell (`occupiedWorldCells`). A kind already there is replaced.
     *
     * ⛓ PASS-1 — the kind's DECLARED pass is BAKED and LOWERED in this one op: a `blocked` kind writes `TILE_WALL`
     * under itself, any other leaves (or, replacing a blocked kind, restores) floor. The cell it takes must be FLOOR
     * (or one a kind already holds, which it owns): a blocked kind is never laid on a painted wall, so erasing it
     * always gives back the floor it took.
     *
     * ⛓ LEDGE-1 — a one-way kind is lowered at the turn `dirs` names (one of `mazeTileKinds.kindRotations`, else refused
     * by name), or the turn the cell already holds it at, or its declared `dirs`; the resolved op carries a non-base
     * turn.
     */
    _setTileKind(world, x, y, kind, declared, dirs = undefined) {
        let op = { op: 'setTileKind', x, y, kind };
        if (typeof kind !== 'string' || !kind) return notOk('no-tile-kind', 'No tile kind selected.');
        if (!declared) {
            return notOk('no-tile-kinds', `No packs are loaded, so no tile kind is declared; "${kind}" cannot be placed.`);
        }
        const refused = tileKindRefusal(kind, declared);
        if (refused) return notOk(refused.reason, refused.description);
        const key = `${x},${y}`;
        const before = world.tileKinds?.get(key);
        if (!before && getTile(world, x, y) !== TILE_FLOOR) return notOk('wall-tile', 'A tile kind must be on a floor tile.');
        // ⛓ PASS-2 — a kind already here owns its derived gate, which is not "something else" on the cell. Nor is a moving hazard's
        //   path: the finished press is refused for that one, with its own sentence (`mazeMovingHazards.pathRefusal`).
        if (occupiedWorldCells({ ...withoutOwnedGate(world, x, y), hazards: undefined }).has(key)) return notOk('occupied', TILE_KIND_REFUSALS.occupied(x, y));
        // ⛓ PASS-3 — nor may a kind take a cell carrying entry gates of the world's own (a kind here owns its own).
        if (!before && TERRAIN_DIRS.some((dir) => world.entryGates?.has(`${x},${y},${dir}`))) {
            return notOk('foreign-entry-gates', TILE_KIND_REFUSALS.foreignEntryGates(x, y));
        }
        const d = declared[kind];
        const pass = declaredPassOf(d);
        if (pass === NEEDS_PASS) {
            const why = needsRealisationRefusal(world, kind, d.needs);
            if (why) return notOk('unrealisable-needs-tile-kind', why);
        }
        // ⛓ LEDGE-1 — WHICH TURN (⚖ the maintainer 2026-12-01, Q2: re-placing or pasting keeps the generated direction). An
        //   op's own `dirs` must be one of the kind's allowed turns (refused by name otherwise); with none, a cell that
        //   already holds this kind at an allowed turn keeps it; else the declared base.
        let turning = null;
        if (dirs !== undefined) {
            turning = pass === ONE_WAY_PASS && Array.isArray(dirs) ? kindTurningOf(d, dirs) : null;
            if (!turning) {
                return notOk('dirs-not-a-turn', TILE_KIND_REFUSALS.dirsNotATurn(kind, dirs, kindRotations(d).map((r) => r.dirs)));
            }
        } else if (before === kind && pass === ONE_WAY_PASS && tileKindPassAt(world, x, y) === ONE_WAY_PASS) {
            turning = kindTurningOf(d, tileKindDirsAt(world, x, y));
        }
        const placed = turning ? { ...d, dirs: turning.dirs } : d;
        // the RESOLVED op carries a non-base turn, so a replay (redo, a re-fold) lowers the same dirs
        if (turning && turning.turn !== 0) op = { ...op, dirs: turning.dirs };
        const baked = before ? passLabel(tileKindPassAt(world, x, y), tileKindNeedsAt(world, x, y), tileKindDirsAt(world, x, y)) : null;
        if (before === kind && baked === passLabel(pass, placed.needs, placed.dirs)) return ok('tileKind', `Tile (${x},${y}) already holds tile kind ${kind}.`, op);
        // ⛓ PASS-1/PASS-2 — bake and lower in this one op: lift what a kind here lowered, then lower the declared pass.
        liftTileKind(world, x, y);
        if (!world.tileKinds) world.tileKinds = new Map();
        world.tileKinds.set(key, kind);
        lowerTileKind(world, x, y, placed);
        const said = pass === BLOCKED_PASS ? ' (blocked: a wall under it)'
            : pass === NEEDS_PASS ? ` (needs ${d.needs}: the rule obstacle ${tileKindGateId(x, y)} under it)`
                : pass === ONE_WAY_PASS ? ` (one-way: entered moving ${placed.dirs.join(' or ')} only)` : '';
        return ok('tileKind', `Placed tile kind ${kind} at (${x},${y})${said}.`, op);
    }

    /**
     * ⛓ F6 — a place where blocks sink lies under the things on its tile: a press takes the things, the next one the sink
     * (`thingsFirst`, the palette's op). A paste and a clear empty the whole tile, so their op takes both at once.
     * ⛓ lab-moving-hazards — a moving hazard goes FIRST, whole, from any tile of its path, and the next press takes what else is
     * on the tile (⚖ the maintainer 2026-12-24). Only the palette's op takes one: a paste or a clear leaves it.
     */
    _eraseEntity(world, x, y, thingsFirst = false) {
        const removedItem = getItem(world, x, y);
        const removedKind = world.tileKinds?.get(`${x},${y}`) ?? null;
        // ⛓ PASS-2 — a kind's own gate goes WITH the kind (`liftTileKind`), not as an entity of its own.
        const held = getObstacle(world, x, y);
        const removedObstacle = removedKind && held === tileKindGateId(x, y) ? null : held;
        const removedBlock = getBlock(world, x, y);
        const removedButton = getButton(world, x, y);
        const op = { op: 'clearEntity', x, y, ...(thingsFirst ? { thingsFirst: true } : {}) };
        const hazard = thingsFirst ? releaseMovingHazard(world, x, y) : null;
        if (hazard) return ok('erase', `Erased ${hazard}.`, op);
        const sunk = sinksBlock(world, x, y);
        const armed = trapAt(world, x, y) !== null || pulserAt(world, x, y) !== null || pullAt(world, x, y) !== null;
        if (!removedItem && !removedObstacle && !removedBlock && !removedButton && !removedKind && !armed) {
            if (sunk) {
                setSink(world, x, y, false);
                return ok('erase', HAZARD_TEXTS.sinksNoMore(x, y), op);
            }
            return ok('erase', `Nothing to erase at (${x},${y}).`, op);
        }
        if (removedKind) {
            world.tileKinds.delete(`${x},${y}`);
            if (world.tileKinds.size === 0) delete world.tileKinds;
            // ⛓ PASS-1/PASS-2 — the kind took a floor cell; its lowering (a wall, or its owned gate) goes with it.
            liftTileKind(world, x, y);
        }
        if (removedItem) {
            clearItem(world, x, y);
            world.itemLocationNames?.delete(`${x},${y}`);
        }
        // ⛓ F4 (⚖ the maintainer 3e17f274 Q3) — a rock, pole, rope or block takes its own records with it.
        if (removedObstacle) {
            const gates = lockGatesAt(world, x, y);
            clearObstacle(world, x, y);
            releaseObstacle(world, x, y, removedObstacle);
            releaseMechanism(world, x, y, removedObstacle, gates); // ⛓ F5 (⚖ the maintainer 1f216e17 Q2)
            releaseRuleLock(world, removedObstacle); // ⛓ F8
        }
        if (removedBlock) {
            clearBlock(world, x, y);
            releaseBlockKind(world, removedBlock);
        }
        if (removedButton) {
            clearButton(world, x, y);
            // ⛓ F5 — a button takes its record; the older tool's and the generator's stay, as the note above says.
            if (indexOfGuardId(removedButton) === null) releaseButton(world, removedButton);
        }
        const parts = [];
        if (removedItem) parts.push(`item ${removedItem}`);
        if (removedObstacle) parts.push(`obstacle ${removedObstacle}`);
        if (removedBlock) parts.push('block');
        if (removedButton) parts.push(`button ${removedButton}`);
        if (removedKind) parts.push(`tile kind ${removedKind}`);
        parts.push(...releaseTrapsAndPulsers(world, x, y)); // ⛓ F5 (M32, M33)
        parts.push(...releasePull(world, x, y)); // ⛓ F6 — the trap that pulls you in, with its record unless something else names it
        const erased = `Erased ${parts.join(' + ')} at (${x},${y}).`;
        if (thingsFirst || !sunk) return ok('erase', erased, op);
        setSink(world, x, y, false);
        return ok('erase', `${erased} ${HAZARD_TEXTS.sinksNoMore(x, y)}`, op);
    }
}

/** ⛓ PASS-2 — `world` as the occupancy rule should see it around (x, y)'s kind: without that kind's own gate. */
function withoutOwnedGate(world, x, y) {
    const key = `${x},${y}`;
    if (world.obstacles?.get(key) !== tileKindGateId(x, y) || !world.tileKinds?.has(key)) return world;
    return { ...world, obstacles: new Map([...world.obstacles].filter(([k]) => k !== key)) };
}

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ F3 lab-maze-exits-entry-gates — INTERIOR EXITS AND ENTRY GATES (⚖ the maintainer dabab599 Q4: sentences #1–#7)
 * ══════════════════════════════════════════════════════════════════════
 * ⛔ KIND: no op here writes a `side` other than `null`, and an EDGE exit is refused by name — the tool places, moves
 *   and deletes INTERIOR exits only (D13-3). A deleted exit's id may be re-used by a later place, always side-null.
 * ⛔ COPY-ON-WRITE: `world.exits` and `world.entryGates` are REPLACED, never mutated — `cloneWorld` shares
 *   `entryGates` by reference, and `getExitAt`'s position cache keys on the exits' COUNT, so a move (same count) would
 *   answer from the old position; the cache is dropped with the map.
 * ⛔ NO SILENT CLAMP: every op applies exactly or refuses. The resolved op carries the `exit_id` it used, so a replay
 *   places the same exit.
 */
const GATE_DIRS = Object.freeze(['N', 'E', 'S', 'W']);
const ONE_WAY_LABEL = 'one-way (no entry)';

export const EXIT_GATE_REFUSALS = Object.freeze({
    notFloor: () => 'An exit must be on a floor tile.',
    occupied: () => 'Tile already holds an exit, the entrance or an entity; erase it first.',
    edgeExit: (id, side) => `Exit "${id}" is an edge exit (side ${side}): the exit tool places, moves and deletes `
        + "interior exits only, and no tool changes an exit's kind.",
    noInteriorExit: (x, y) => `No interior exit at (${x},${y}).`,
    // ⛓ lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f): exact text
    onlyExit: () => "This is the room's only exit, so it can't be deleted. To move it, select it and click an empty floor tile.",
    badDir: () => "An entry gate's direction must be N, E, S or W.",
    unknownGate: (id) => `Gate "${id}" is not an obstacle this room declares; pick a gate or "${ONE_WAY_LABEL}".`,
    noEntryGate: (x, y, dir) => `No entry gate at (${x},${y}) for entering moving ${dir}.`,
});

/** The next free `exit_N`, scanned off the world's exit ids (as `nextFreeIndex` scans guards). */
export function nextFreeExitId(world) {
    const taken = new Set(world.exits.keys());
    for (let n = 0; ; n += 1) if (!taken.has(`exit_${n}`)) return `exit_${n}`;
}

function replaceExits(world, entries) {
    world.exits = new Map(entries);
    delete world._exitsByPos;
}

function setInteriorExit(world, x, y, exitId) {
    if (exitId !== null && (typeof exitId !== 'string' || exitId === '')) {
        return notOk('bad-exit-id', `setExit names exit ${JSON.stringify(exitId)}, which is not an exit id.`);
    }
    const existing = exitId === null ? undefined : world.exits.get(exitId);
    if (existing && existing.side !== null) return notOk('edge-exit', EXIT_GATE_REFUSALS.edgeExit(existing.exit_id, existing.side));
    const id = exitId ?? nextFreeExitId(world);
    const op = { op: 'setExit', x, y, exit_id: id };
    if (existing && existing.x === x && existing.y === y) return ok('exit', `Exit ${id} already at (${x},${y}).`, op);
    if (getTile(world, x, y) === TILE_WALL) return notOk('wall-tile', EXIT_GATE_REFUSALS.notFloor());
    if (isExit(world, x, y) || (world.entrance.x === x && world.entrance.y === y)
        || getItem(world, x, y) || getObstacle(world, x, y) || getBlock(world, x, y) || getButton(world, x, y)) {
        return notOk('occupied', EXIT_GATE_REFUSALS.occupied());
    }
    if (existing) {
        replaceExits(world, [...world.exits].map(([k, e]) => [k, k === id ? { ...e, x, y } : e]));
        return ok('exit', `Moved exit ${id} to (${x},${y}) (was (${existing.x},${existing.y})).`, op);
    }
    replaceExits(world, [...world.exits, [id, {
        exit_id: id, x, y, side: null, exitName: null, targetRegion: null, targetExitId: null,
        isBackExit: false, isTeleporter: false,
    }]]);
    return ok('exit', `Placed interior exit ${id} at (${x},${y}).`, op);
}

function clearInteriorExit(world, x, y) {
    const at = getExitAt(world, x, y);
    if (!at) return notOk('no-exit', EXIT_GATE_REFUSALS.noInteriorExit(x, y));
    if (at.side !== null) return notOk('edge-exit', EXIT_GATE_REFUSALS.edgeExit(at.exit_id, at.side));
    // ⛓ a room with no exit is neither a level (its file does not load) nor a library entry (the set does not validate)
    if (world.exits.size === 1) return notOk('only-exit', EXIT_GATE_REFUSALS.onlyExit());
    replaceExits(world, [...world.exits].filter(([k]) => k !== at.exit_id));
    return ok('exit', `Deleted interior exit ${at.exit_id} at (${x},${y}).`, { op: 'clearExit', x, y });
}

const gateLabel = (gate) => (gate === null ? ONE_WAY_LABEL : gate);

function setEntryGateAt(world, x, y, dir, gate) {
    if (!GATE_DIRS.includes(dir)) return notOk('bad-dir', EXIT_GATE_REFUSALS.badDir());
    if (gate !== null && (typeof gate !== 'string' || !Object.hasOwn(world.obstacleLib ?? {}, gate))) {
        return notOk('unknown-gate', EXIT_GATE_REFUSALS.unknownGate(gate));
    }
    const own = ownGateRefusal(world, x, y, dir); // ⛓ F5 (M35)
    if (own) return own;
    const key = `${x},${y},${dir}`;
    const op = { op: 'setEntryGate', x, y, dir, gate };
    if (world.entryGates?.has(key) && world.entryGates.get(key) === gate) {
        return ok('entry-gate', `Entry gate at (${x},${y}) entering moving ${dir} already ${gateLabel(gate)}.`, op);
    }
    const gates = new Map(world.entryGates ?? []);
    gates.set(key, gate);
    world.entryGates = gates;
    return ok('entry-gate', `Set entry gate at (${x},${y}) entering moving ${dir}: ${gateLabel(gate)}.`, op);
}

function clearEntryGateAt(world, x, y, dir) {
    if (!GATE_DIRS.includes(dir)) return notOk('bad-dir', EXIT_GATE_REFUSALS.badDir());
    const key = `${x},${y},${dir}`;
    if (!world.entryGates?.has(key)) return notOk('no-entry-gate', EXIT_GATE_REFUSALS.noEntryGate(x, y, dir));
    const own = ownGateRefusal(world, x, y, dir); // ⛓ F5 (M35)
    if (own) return own;
    const gates = new Map(world.entryGates);
    gates.delete(key);
    if (gates.size) world.entryGates = gates; else delete world.entryGates;
    return ok('entry-gate', `Removed entry gate at (${x},${y}) entering moving ${dir}.`, { op: 'clearEntryGate', x, y, dir });
}

function withinBounds(world, x, y) {
    return x >= 0 && x < world.width && y >= 0 && y < world.height;
}

function ensureItemLocationNameMap(world) {
    if (!world.itemLocationNames) world.itemLocationNames = new Map();
}

function firstKey(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const keys = Object.keys(obj);
    return keys.length > 0 ? keys[0] : null;
}

/**
 * ⛓ EVERY SUCCESSFUL DESCRIPTOR CARRIES THE **OP THAT WAS PERFORMED**, with
 * every index resolved — that is what makes an edit replayable. A REFUSAL
 * carries none: there is nothing to replay.
 */
function ok(type, description, op = null) {
    return { ok: true, type, description, op: op && Object.freeze({ ...op }) };
}

function notOk(reason, description) {
    return { ok: false, type: 'noop', reason, description, op: null };
}

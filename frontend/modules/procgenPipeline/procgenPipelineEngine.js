/**
 * procgenPipeline engine — headless driver logic for all four layout
 * modes (docs/json/developer/procgen/architecture.md).
 *
 * This file hosts the scenario pool, grid model, the grid-growth loop
 * (deprecated), the sphere-driven growth driver, the shuffled-spiral
 * layout, the top-down driver that consumes an existing rules.json,
 * the incremental re-stitcher, and the full-world Boolean compile.
 */

import { createRng } from '../shared/rng.js';
import { cellExtent, isSignedCell, recordedGridBox } from '../procgenCore/cellExtent.js';
import { regionsOf, startRegionsOf, walkRulesGraph } from '../procgenCore/rulesGraph.js';
import { namespaceNamed } from '../procgenCore/apIdNamespaces.js';
import { makeLocationName } from '../procgenCore/apLocationNaming.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { ScenarioPool } from '../shared/procgen/scenarioPool.js';
import {
    makeRulesJsonScaffold, makeHasRule, makeAndRule, makeExit, makeTrueRule,
} from '../shared/rulesJsonBuilder.js';
import { validateSpherePlan } from './spherePlanner.js';
import { generateSphereLog, SphereLogNotEvaluableError } from '../shared/procgen/forwardSimulator.js';
import {
    generateLoopCosts,
    DEFAULT_REGION_COST,
    DEFAULT_LOCATION_COST,
} from '../shared/procgen/loopCostGenerator.js';
import {
    SIDE_N, SIDE_S, SIDE_E, SIDE_W, SIDES,
    OPPOSITE_SIDE, SIDE_DELTAS,
    mirrorTileAcrossSide,
    REGION_GROW_STEP,
} from '../shared/procgen/spatialPrimitives.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { REGION_GEOMETRY, geometryOf } from '../procgenCore/regionGeometry.js';
import { deserializeOrRefuse } from '../procgenCore/deserializeRefusal.js';
import { exitSidesOf, sideMayHoldAnotherExit } from '../procgenCore/exitSides.js';
import { itemNamesInDocument, undefinedRuleItems } from '../procgenCore/ruleItemNames.js';
import { copiesOf, goalCountOf } from '../procgenCore/goalItem.js';
import { SUBSTRATE_CONFIGS_KEY, recordableConfigsFor } from '../procgenCore/substrateConfigRecord.js';
import { ROUND_TRIP_RULES, roundTripRulesOf } from '../procgenCore/roundTripRules.js';
import { extractItemRequirementFromRule } from './ruleRequirements.js';
import { LOSS_PLACES, libraryEntryLossSentence, noRoomSuitsSentence, regionLossSentence } from './libraryEntryLoss.js';
import { SLOT_MISS, slotMissSentence, sphereSlot } from './librarySlotFit.js';
import { addWaysBack } from './waysBack.js';
import { declareReturnToMenu } from '../procgenCore/restartWarp.js';
import { authoredRuleOf } from '../procgenCore/authoredRule.js';
import {
    GOAL_ITEM, isVictoryItem, goalItemPool, withGoalItemDef,
} from '../procgenCore/goalItem.js';
import {
    exceedsCeiling, locationCeilingRefusal, locationDemandOf, sizeForLocations,
} from '../procgenCore/locationCapacity.js';
import { isAtlasSourceId, atlasSourceGame, requirementDnf } from './regionAtlasPool.js';
import {
    ITEM_INTRODUCTION_REFUSALS, INTRODUCTION_NOT_PLACED_REASONS, freezeIntroduced, introductionReport,
    introductionRequestOf, markRegionIntroduction, regionIntroductionNote, regionIntroductionOf,
    unrequestedIntroductions,
} from '../procgenCore/itemIntroduction.js';
import { goalContainerReportOfSidecars } from '../procgenCore/goalContainer.js';
import { scheduleSphereIntroductions } from './sphereIntroductions.js';
import { assertContentLoaded, RECORDED_CONTENT_KEY, recordedContentOf, recordedRegionParamKeys, recordedWorldSettingsOf, TILE_PACKS_KEY, tilePacksToRecord } from './worldContent.js';
import { openRoomsOfFile, roomRulesFromFile } from './openedRooms.js';

/** The registry entry for an id, or `undefined` (a library / atlas source id): the planner's lookup. */
const registryEntryOf = (substrateId) => substrateRegistry.get(substrateId);

function getAdapter(substrateId) {
    const adapter = substrateRegistry.get(substrateId);
    if (!adapter) {
        throw new Error(
            `procgenPipeline: no substrate registered for id '${substrateId}' — `
            + `import the substrate's library module before calling the driver`,
        );
    }
    return adapter;
}

// --- Substrate selection ---
//
// The engine's hard default substrate: what every selection path below falls
// back to when nothing (no override, source tag, picker, quota or mix) names
// one, and the substrate a region without a `substrate` field is read as.
// Exported so a caller that must mirror the fallback (the panel's parameter
// subsections with nothing selected) asks the engine instead of naming it.
export const DEFAULT_SUBSTRATE_ID = 'maze';
//
// Per-region substrate id resolution. Used by both top-down and
// grid-growth drivers. Resolution order, highest priority first:
//
//   1. opts.substrateByRegion[regionName] — explicit caller override
//   2. Source region's `substrate` field (top-down only; grid-growth
//      synthesises regions and has no source tag to read)
//   3. opts.substratePicker(regionName, sourceRegion, ctx) — custom
//      callback. Replaces steps 4-5 if provided.
//   4. opts.substrateQuotas (+ opts.substrateCounts): weighted roll
//      against remaining per-substrate capacity. Caller is responsible
//      for incrementing counts after building each region. Returns
//      null when every quota is exhausted — callers in quota mode
//      should detect this and stop the loop.
//   5. Weighted roll against opts.substrateMix
//   6. Default 'maze'
//
// `sourceRegion` is the source rules.json region object for top-down
// callers, or null for grid-growth (no source rules.json exists).

export function pickSubstrate(regionName, sourceRegion, opts, rng) {
    const byRegion = opts?.substrateByRegion;
    if (byRegion && Object.prototype.hasOwnProperty.call(byRegion, regionName)) {
        return byRegion[regionName];
    }
    if (sourceRegion?.substrate) {
        return sourceRegion.substrate;
    }
    if (typeof opts?.substratePicker === 'function') {
        const picked = opts.substratePicker(regionName, sourceRegion, { rng });
        if (picked) return picked;
    }
    if (opts?.substrateQuotas) {
        const picked = pickSubstrateWithQuota(
            opts.substrateQuotas, opts.substrateCounts || {}, rng,
        );
        if (picked) return picked;
        // All quotas exhausted. Fall through to mix / default rather
        // than throw — growMaze checks remaining capacity before the
        // call so this branch is only reached in unusual setups
        // (e.g. caller passed empty quotas with no mix fallback).
    }
    if (opts?.substrateMix) {
        return rollSubstrateMix(opts.substrateMix, rng);
    }
    return DEFAULT_SUBSTRATE_ID;
}

/**
 * Weighted random pick. `mix` is `{ id: weight, ... }` with positive
 * numeric weights. The function normalises at pick time, so weights
 * don't need to sum to 1 — `{ maze: 1, text_adventure: 1 }` is a fair
 * 50/50, `{ maze: 3, text_adventure: 1 }` is 75/25. Deterministic
 * given a fixed rng + unchanged map iteration order.
 *
 * Empty mix or all-zero weights fall back to 'maze' (since this is
 * the substrate-selection path's hard default).
 */
export function rollSubstrateMix(mix, rng) {
    const entries = Object.entries(mix).filter(([, w]) => w > 0);
    if (entries.length === 0) return DEFAULT_SUBSTRATE_ID;
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = rng.next() * total;
    for (const [id, weight] of entries) {
        r -= weight;
        if (r <= 0) return id;
    }
    // Floating-point edge: r > 0 after walking all weights (rounding
    // accumulated across the subtractions). Last entry wins.
    return entries[entries.length - 1][0];
}

/**
 * Sum of remaining per-substrate capacity. 0 means every quota is
 * filled; positive means at least one substrate has room. Used by
 * growMaze to decide whether to keep growing in quota mode.
 */
export function totalRemainingQuota(quotas, counts) {
    if (!quotas) return 0;
    let sum = 0;
    for (const [id, quota] of Object.entries(quotas)) {
        const rem = quota - (counts?.[id] || 0);
        if (rem > 0) sum += rem;
    }
    return sum;
}

/**
 * Weighted random pick by remaining quota capacity. `quotas` is
 * `{ id: total, ... }` and `counts` is `{ id: placed_so_far, ... }`.
 * Each substrate's weight = max(0, quota - placed). Returns null
 * when nothing has capacity left — callers in quota mode should
 * treat that as the stop signal.
 */
export function pickSubstrateWithQuota(quotas, counts, rng) {
    const remaining = [];
    for (const [id, quota] of Object.entries(quotas)) {
        const rem = quota - (counts?.[id] || 0);
        if (rem > 0) remaining.push([id, rem]);
    }
    if (remaining.length === 0) return null;
    const total = remaining.reduce((s, [, r]) => s + r, 0);
    let r = rng.next() * total;
    for (const [id, rem] of remaining) {
        r -= rem;
        if (r <= 0) return id;
    }
    return remaining[remaining.length - 1][0];
}

// Re-export so existing callers (tests, UI) that imported ScenarioPool
// from this module keep working. New callers should import from
// shared/procgen/scenarioPool.js directly.
export { ScenarioPool };

// Re-export side constants so existing callers that imported them from
// here keep working. New callers should import from
// shared/procgen/spatialPrimitives.js directly.
export { SIDE_N, SIDE_S, SIDE_E, SIDE_W, SIDES, OPPOSITE_SIDE };

// ⛓⛓ PRESET SIDECARS G0 — THE REGION-GEOMETRY DECLARATION, read here. A
// registry entry's `regionGeometry` (`procgenCore/regionGeometry.js`) says
// whether its regions' exits stand on TILES or are only SIDES; absent = tiles.
// Every engine branch below that mints an exit tile, or reads a neighbour's,
// asks these two helpers — never a substrate name.
export { REGION_GEOMETRY, geometryOf };

// Does a region of this substrate carry exit TILES (`exits[].x/y`,
// `exits_placed[].tile_position`, `extracted_rules.exits[].position`)? An
// unregistered id (an atlas source's region, old data) reads as the default.
function carriesExitTiles(substrateId) {
    return geometryOf(substrateRegistry.get(substrateId)) === REGION_GEOMETRY.TILES;
}

// The tile a neighbour mirrors off one of this region's exits. A tile region
// hands back the tile it stored; a SIDES-only region stores none, so the tile is
// the perimeter midpoint of that side — exactly what a zone region carried
// before G0, so a maze child's entrance (and a reciprocal back-exit) is the
// same tile it always was.
export function exitTileForMirror(substrateId, storedTile, side, regionSize) {
    return carriesExitTiles(substrateId) ? storedTile : perimeterMidpoint(side, regionSize);
}

export function cellKey(cell) {
    return `${cell.gx},${cell.gy}`;
}

// The ONE spelling of a Grid.teleporters key: the exit's cell + its exit id.
// Never parsed back (the map is only ever looked up by the same pair), so an
// exit id carrying ':' cannot confuse it.
function teleporterKey(cell, exitId) {
    return `${cellKey(cell)}:${exitId}`;
}

/**
 * ⛓⛓ **THE REGION SIZE A REBUILD FALLS BACK TO**, in tiles.
 *
 * It was an inline `{ width: 8, height: 6 }` at one site
 * (`rebuildEnvelopeFromRulesJson`'s config assembly) until M0 needed the SAME
 * number in a second module: `compositeMapDocument.js` sizes a composite cell
 * for a document whose payloads carry no tile geometry at all, and a second
 * literal would have been a number that could drift from the one the envelope
 * rebuild uses while both claimed to be "the engine's default".
 *
 * ⚠ It is NOT `layoutTopDown`'s `regionSizeBase` (`{width: 6, height: 6}`,
 * `:~1490`). Those are different defaults for different questions — the base a
 * top-down layout starts from before `uniformSize` widens it per axis, versus
 * the size a rebuild uses when the document names none — and M0 deliberately
 * did not fold them together: nothing measured says they should be one number,
 * and making them one would change what `layoutTopDown` lays out.
 *
 * Frozen, so a consumer that means to vary it has to copy it first (every
 * reader below spreads).
 */
export const DEFAULT_REGION_SIZE = Object.freeze({ width: 8, height: 6 });

// --- Grid data model ---
//
// Cell-to-region storage for the grid-growth pipeline. Each cell
// holds a Region = the driver-composed output of a substrate (see
// buildSubstrateRegion below) augmented with its grid position.
//
// ⛓⛓ THE BOX (unbounded grid, slice S2; ⚖ user 2026-11-15/16, Q1: signed storage, the start room at (0,0)).
// Cells are SIGNED `{gx, gy}`; nothing here assumes the top-left cell is (0,0). A Grid is one of two kinds:
//   · BOUNDED — `new Grid({width, height, minX = 0, minY = 0})`: the box `[minX, minX + width) × [minY, minY +
//     height)`. Omitting `minX/minY` is exactly the Grid every driver builds today. `width`, `height`, `minX`,
//     `minY` are plain own fields.
//   · UNBOUNDED — `new Grid(null)`: every integer cell is in bounds, so `neighborCell` never answers null. `width`,
//     `height`, `minX`, `minY` are DERIVED from the placed cells (`procgenCore/cellExtent`); an EMPTY unbounded
//     grid is 0×0 at (0,0), so no loop ever iterates or divides by NaN. `null` and not `{unbounded: true}`
//     because the survey's engine-side setting is "a `gridDims` of null = unbounded" (§5): a driver's existing
//     `new Grid(gridDims)` then takes it with no branch at the call site. S2 builds none; S3 turns it on.
// `grid.bounded` says which. `procgenCore/cellExtent.gridOriginOf(grid)` reads `minX/minY` (S1's readers).

/** The unbounded Grids (`new Grid(null)`): a side table, so a bounded Grid's own fields stay exactly today's. */
const UNBOUNDED_GRIDS = new WeakSet();

export class Grid {
    constructor(box) {
        if (box === null) {
            UNBOUNDED_GRIDS.add(this);
            // Own accessors, so a bounded Grid keeps plain data fields (its shape is unchanged).
            Object.defineProperties(this, {
                width: { enumerable: true, get: () => this._extent()?.width ?? 0 },
                height: { enumerable: true, get: () => this._extent()?.height ?? 0 },
                minX: { enumerable: true, get: () => this._extent()?.minX ?? 0 },
                minY: { enumerable: true, get: () => this._extent()?.minY ?? 0 },
            });
        } else {
            const { width, height, minX = 0, minY = 0 } = box ?? {};
            if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
                throw new Error(`Grid: invalid dimensions ${width}x${height}`);
            }
            if (!Number.isInteger(minX) || !Number.isInteger(minY)) {
                throw new Error(`Grid: invalid origin (${minX},${minY})`);
            }
            this.width = width;
            this.height = height;
            this.minX = minX;
            this.minY = minY;
        }
        this.cells = new Map();
        // Teleporter mappings keyed by EXIT — `${fromCellKey}:${exitId}`
        // (built by teleporterKey, the one spelling) → toCellKey. Used
        // when an exit's geographic neighbor is not its target (out of
        // bounds, or built by another branch of growth); stitchGrid
        // honors this mapping in place of grid.neighborCell. Keyed by
        // exit, not by side, so a region may carry any number of
        // teleporters on one side — the top-down driver does (two or
        // more on a side on 16 of the 81 regions of the APCalc seed-4
        // world), and a side key kept only the last one written.
        this.teleporters = new Map();
    }

    /** True for a box (`{width, height, minX, minY}`), false for `new Grid(null)`. */
    get bounded() {
        return !UNBOUNDED_GRIDS.has(this);
    }

    /** The placed cells' extent (`cellExtent`), or null for an empty grid. Read from the KEYS, the one spelling. */
    _extent() {
        return cellExtent([...this.cells.keys()].map((k) => {
            const [gx, gy] = k.split(',').map(Number);
            return { gx, gy };
        }));
    }

    isInBounds(cell) {
        if (!this.bounded) return Number.isInteger(cell?.gx) && Number.isInteger(cell?.gy);
        return cell.gx >= this.minX && cell.gx < this.minX + this.width
            && cell.gy >= this.minY && cell.gy < this.minY + this.height;
    }

    // Grow-only resize (sphere-append: a new wave may need cells beyond the
    // original bounds). Cells and teleporters are keyed by their SIGNED
    // "gx,gy" and bounded only by the box via isInBounds, so growing the box
    // is lossless — every existing region / teleporter stays at the same
    // coordinate, no re-keying or re-realisation.
    //
    // ⛓ S2: the box may grow on EITHER side. `minX/minY` default to the
    // current origin (today's callers pass only `{width, height}` and keep
    // it); the new box must CONTAIN the old one on every side, so growing to
    // the negative side is "lower minX and raise width by as much". Shrinking
    // any side is rejected (it could orphan cells). An UNBOUNDED grid has no
    // box to grow: resize throws, so a caller that believes it set a cap
    // finds out.
    resize({ width, height, minX = this.minX, minY = this.minY }) {
        if (!this.bounded) {
            throw new Error('Grid.resize: an unbounded grid has no box to resize');
        }
        if (!Number.isInteger(width) || !Number.isInteger(height)
                || !Number.isInteger(minX) || !Number.isInteger(minY)) {
            throw new Error(`Grid.resize: invalid dimensions ${width}x${height} at (${minX},${minY})`);
        }
        if (minX === this.minX && minY === this.minY
                && (width < this.width || height < this.height)) {
            // Today's message, byte for byte, for today's (origin-keeping) call.
            throw new Error(`Grid.resize is grow-only: ${width}x${height} < `
                + `${this.width}x${this.height}`);
        }
        if (minX > this.minX || minY > this.minY
                || minX + width < this.minX + this.width
                || minY + height < this.minY + this.height) {
            throw new Error(`Grid.resize is grow-only: ${width}x${height} at (${minX},${minY}) does not contain `
                + `${this.width}x${this.height} at (${this.minX},${this.minY})`);
        }
        this.width = width;
        this.height = height;
        this.minX = minX;
        this.minY = minY;
        return this;
    }

    hasRegion(cell) {
        return this.cells.has(cellKey(cell));
    }

    getRegion(cell) {
        return this.cells.get(cellKey(cell));
    }

    placeRegion(cell, region) {
        if (!this.isInBounds(cell)) {
            throw new Error(`Grid.placeRegion: cell (${cell.gx},${cell.gy}) out of bounds`);
        }
        if (this.hasRegion(cell)) {
            throw new Error(`Grid.placeRegion: cell (${cell.gx},${cell.gy}) already occupied`);
        }
        this.cells.set(cellKey(cell), { ...region, cell: { gx: cell.gx, gy: cell.gy } });
    }

    // Replace the region already at `cell` (re-roll / editor write-back).
    // placeRegion throws on an occupied cell by design; this is the explicit
    // in-place swap for re-realising one region while keeping its coordinates.
    replaceRegion(cell, region) {
        if (!this.hasRegion(cell)) {
            throw new Error(`Grid.replaceRegion: cell (${cell.gx},${cell.gy}) is empty`);
        }
        this.cells.set(cellKey(cell), { ...region, cell: { gx: cell.gx, gy: cell.gy } });
    }

    // Remove and return the region at `cell` (sphere truncation; a layout move
    // keeps the region's place in `cells` — see relocateRegions).
    removeRegion(cell) {
        const region = this.cells.get(cellKey(cell));
        this.cells.delete(cellKey(cell));
        return region ?? null;
    }

    /**
     * Move regions to other cells (layout editing: move/swap) KEEPING each
     * one's place in `cells`. `moves` is `[{from, to}]`; every `from` must hold
     * a region and every `to` must be in bounds and either empty or another
     * move's `from` (a swap). The Map is refilled in its own order with each
     * moved entry re-keyed where it stands.
     *
     * ⛓ PIPELINE RELAYOUT C1 (2026-09-14) — WHY NOT removeRegion + placeRegion.
     * `cells`' insertion order is the order `allRegions()` hands the compile,
     * which is the key order of the compiled `preset_sidecars[p]`. A remove +
     * place re-inserted the moved region LAST, so a move and its inverse left
     * every record identical but the document not: measured on the top-down
     * APCalc world (seed 4, 81 regions), move (4,5)→(2,0) and back put
     * `Region 1` last; a swap and back put `Region 1`, `C` last. A grid that is
     * never edited never comes here, so its order — the growth order — is
     * untouched.
     */
    relocateRegions(moves) {
        const dest = new Map();
        for (const { from, to } of moves) {
            if (!this.hasRegion(from)) {
                throw new Error(`Grid.relocateRegions: no region at (${from.gx},${from.gy})`);
            }
            if (!this.isInBounds(to)) {
                throw new Error(`Grid.relocateRegions: cell (${to.gx},${to.gy}) out of bounds`);
            }
            dest.set(cellKey(from), to);
        }
        const toKeys = new Set();
        for (const to of dest.values()) {
            const key = cellKey(to);
            if (toKeys.has(key) || (this.hasRegion(to) && !dest.has(key))) {
                throw new Error(`Grid.relocateRegions: cell (${to.gx},${to.gy}) already occupied`);
            }
            toKeys.add(key);
        }
        const entries = [...this.cells];
        this.cells.clear();
        for (const [key, region] of entries) {
            const to = dest.get(key);
            if (!to) this.cells.set(key, region);
            else this.cells.set(cellKey(to), { ...region, cell: { gx: to.gx, gy: to.gy } });
        }
    }

    // Drop all teleporter mappings (layout editing rebuilds them from the
    // logical links after a move/swap — see relayoutSphereGrid).
    clearTeleporters() {
        this.teleporters.clear();
    }

    neighborCell(cell, side) {
        const d = SIDE_DELTAS[side];
        if (!d) throw new Error(`Grid.neighborCell: unknown side '${side}'`);
        const next = { gx: cell.gx + d.dx, gy: cell.gy + d.dy };
        return this.isInBounds(next) ? next : null;
    }

    setTeleporter(fromCell, exitId, toCell) {
        this.teleporters.set(teleporterKey(fromCell, exitId), cellKey(toCell));
    }

    /** Returns the target cell for the teleporter exit `exitId` of `fromCell`, or null. */
    getTeleporter(fromCell, exitId) {
        const v = this.teleporters.get(teleporterKey(fromCell, exitId));
        if (!v) return null;
        const [gx, gy] = v.split(',').map(Number);
        return { gx, gy };
    }

    /** Drop the teleporter mapping of ONE exit (its same-side siblings keep theirs). */
    deleteTeleporter(fromCell, exitId) {
        return this.teleporters.delete(teleporterKey(fromCell, exitId));
    }

    /**
     * Drop the teleporter mapping of EVERY exit of the region at `cell` — the
     * entries keyed by that region's own exit ids (`deleteTeleporter`, one key
     * spelling). Call it BEFORE the region leaves the grid: once it has, its
     * exits cannot be read and nothing else names those keys.
     *
     * ⛓ PIPELINE RELAYOUT C1 (2026-09-14) — WHY A DROPPED PARENT'S ENTRIES
     * WOULD OTHERWISE OUTLIVE IT. `truncateSphereWorld` deletes a dropped
     * teleporter child's entry by reading its PARENT's exit toward it. When the
     * parent is dropped in the same truncation it has already left the grid
     * (nodes are wave-ordered, so a parent is removed first), the read finds
     * nothing, and the entry `parentCell:exitId` stayed. R1's exit re-key made
     * that so (the side key it replaced was deleted without reading the
     * parent). Measured over 16 dense maze sphere worlds × every kept-wave
     * count: 30 of 45 dropped teleporter children had a dropped parent, leaving
     * 30 entries; a regrow over them (`appendSphere` with `truncateToWave`)
     * differed in 1 of 22 — seed 2, 6 spheres, keep 1: the stale `6,5:exit →
     * 0,0` stole the regrown `region_6_5`'s forward exit E → `region_7_5`.
     *
     * @returns {number} how many entries were deleted
     */
    deleteTeleportersOf(cell) {
        const region = this.getRegion(cell);
        if (!region) return 0;
        const exits = getRegionExits(region);
        const ids = exits instanceof Map ? [...exits.keys()]
            : (exits ?? []).map((e) => e.exit_id);
        let n = 0;
        for (const id of ids) if (this.deleteTeleporter(cell, id)) n++;
        return n;
    }

    allRegions() {
        return [...this.cells.values()];
    }

    // Sides of `cell` that point to an unbuilt cell within bounds.
    // Useful for the growth loop's frontier tracking.
    openSides(cell) {
        const out = [];
        for (const side of SIDES) {
            const neighbor = this.neighborCell(cell, side);
            if (neighbor && !this.hasRegion(neighbor)) out.push(side);
        }
        return out;
    }
}

// --- Grid transport codec (stepped-pipeline CLI) -----------------------
//
// A live Grid nests non-JSON-safe values inside each region's
// playable_payload — substrate internals like the maze's `tiles`
// (Int8Array) and `exits`/`obstacles`/`items` (Map). To carry a grown
// grid across a process boundary (pipeline step ③ → step ④) the codec
// LOSSLESSLY tags those types so deserializeGrid reconstructs the EXACT
// in-memory object; buildRulesJson(deserializeGrid(serializeGrid(g))) is
// then byte-identical to buildRulesJson(g) because the structure is
// reproduced verbatim — no substrate-semantic round-trip is involved.
//
// This is transport, NOT a hand-editing surface (the tagged form is
// deliberately structural). Edit a grown region via the in-app region
// editor / reRollSphereRegion, or edit the pipeline at steps ①–②c.
const _TYPED_ARRAYS = {
    Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
    Int32Array, Uint32Array, Float32Array, Float64Array,
};

function _encodeGridValue(v) {
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Map) {
        return { __k: 'Map', __v: [...v.entries()].map(
            ([k, val]) => [_encodeGridValue(k), _encodeGridValue(val)]) };
    }
    if (v instanceof Set) {
        return { __k: 'Set', __v: [...v].map(_encodeGridValue) };
    }
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
        return { __k: v.constructor.name, __v: Array.from(v) };
    }
    if (Array.isArray(v)) return v.map(_encodeGridValue);
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = _encodeGridValue(val);
    return out;
}

function _isTagged(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v)
        && typeof v.__k === 'string' && '__v' in v && Object.keys(v).length === 2;
}

function _decodeGridValue(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(_decodeGridValue);
    if (_isTagged(v)) {
        if (v.__k === 'Map') {
            return new Map(v.__v.map(
                ([k, val]) => [_decodeGridValue(k), _decodeGridValue(val)]));
        }
        if (v.__k === 'Set') return new Set(v.__v.map(_decodeGridValue));
        const TA = _TYPED_ARRAYS[v.__k];
        if (TA) return TA.from(v.__v);
        throw new Error(`deserializeGrid: unknown tagged type '${v.__k}'`);
    }
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = _decodeGridValue(val);
    return out;
}

/**
 * Serialize a live Grid to a plain JSON-safe object (see codec note above).
 * Region payloads keep their structure verbatim via tagged Map/typed-array
 * encoding; `teleporters` is the Map's entries verbatim — keys
 * `"gx,gy:<exit id>"` (one per teleporter EXIT), values plain cellKey strings.
 * No committed file carries a serialized grid (the envelope is transport
 * between pipeline steps), so the key form has no migration.
 */
export function serializeGrid(grid) {
    if (!grid || !(grid instanceof Grid)) {
        throw new Error('serializeGrid: expected a Grid instance');
    }
    // ⛓ S2: the box as today (`width`, `height`) — plus `minX/minY` ONLY when the origin is not (0,0), so every
    //   min-0 grid serialises byte for byte as before — or `unbounded: true` (no size: it is derived).
    const box = !grid.bounded ? { unbounded: true }
        : (grid.minX !== 0 || grid.minY !== 0)
            ? { width: grid.width, height: grid.height, minX: grid.minX, minY: grid.minY }
            : { width: grid.width, height: grid.height };
    return {
        ...box,
        teleporters: [...grid.teleporters.entries()],
        cells: [...grid.cells.entries()].map(
            ([key, region]) => [key, _encodeGridValue(region)]),
    };
}

/**
 * Reconstruct a live Grid from serializeGrid's output. Sets cells directly
 * (not via placeRegion) so the stored region objects — including their
 * `cell` coordinate — are reproduced exactly, with no re-validation or
 * re-wrapping that would perturb byte-identity.
 */
export function deserializeGrid(obj) {
    if (!obj || typeof obj !== 'object') {
        throw new Error('deserializeGrid: expected an object');
    }
    // ⛓ S2: a grid serialised before S2 carries no origin and reads as min (0,0).
    const grid = obj.unbounded === true ? new Grid(null)
        : new Grid({ width: obj.width, height: obj.height, minX: obj.minX ?? 0, minY: obj.minY ?? 0 });
    for (const [key, region] of obj.cells ?? []) {
        grid.cells.set(key, _decodeGridValue(region));
    }
    for (const [key, val] of obj.teleporters ?? []) {
        grid.teleporters.set(key, val);
    }
    return grid;
}

/**
 * Find an unbuilt grid cell at least `minGap` Manhattan-distance away
 * from every built region. Used by the teleporter fallback when an
 * exit's geographic neighbor is unusable. Returns null when no such
 * cell exists (grid is too crowded). Choice among candidates is
 * uniform via rng.
 *
 * Why ≥2: keeps the disconnected region visually distinct from the
 * connected component when the procgen pipeline panel composites the
 * full grid. A 1-cell gap reads as a missing connection rather than
 * a deliberately-disconnected region.
 */
export function findDisconnectedCell(grid, rng, minGap = 2) {
    const built = grid.allRegions();
    // ⛓ S2: the scan runs over the box FROM ITS ORIGIN (min (0,0) for every driver today, so the same cells in the
    //   same order). An unbounded grid's box is its placed cells' extent; an empty one is 0×0 at (0,0), so the
    //   empty branch answers (0,0), the start cell. The window an unbounded grid should search is S3's.
    const { minX: x0, minY: y0, width: W, height: H } = grid;
    if (built.length === 0) {
        // Anywhere in the grid is fine; pick a deterministic cell.
        return { gx: x0 + Math.floor(W / 2), gy: y0 + Math.floor(H / 2) };
    }
    const candidates = [];
    for (let gx = x0; gx < x0 + W; gx++) {
        for (let gy = y0; gy < y0 + H; gy++) {
            if (grid.hasRegion({ gx, gy })) continue;
            let minDist = Infinity;
            for (const r of built) {
                const d = Math.abs(gx - r.cell.gx) + Math.abs(gy - r.cell.gy);
                if (d < minDist) minDist = d;
            }
            if (minDist >= minGap) candidates.push({ gx, gy });
        }
    }
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rng.next() * candidates.length)];
}

/**
 * Set-based twin of findDisconnectedCell, for callers that track
 * occupancy in a Set of `${gx},${gy}` keys rather than a populated
 * Grid (the sphere-growth placement pre-pass decides every cell
 * before any region is built, so grid.allRegions() is still empty).
 * Same semantics: an unbuilt cell at least `minGap` Manhattan-distance
 * from every occupied cell, chosen uniformly via rng, or null when the
 * grid is too crowded.
 */
function findDisconnectedCellFromOccupied(occupiedKeys, dims, rng, minGap = 2) {
    const built = [...occupiedKeys].map((k) => {
        const [gx, gy] = k.split(',').map(Number);
        return { gx, gy };
    });
    // ⛓ S2: `dims` may carry an origin (`minX/minY`, as a Grid box does); absent, it is (0,0) as before.
    const x0 = dims.minX ?? 0;
    const y0 = dims.minY ?? 0;
    if (built.length === 0) {
        return { gx: x0 + Math.floor(dims.width / 2), gy: y0 + Math.floor(dims.height / 2) };
    }
    const candidates = [];
    for (let gx = x0; gx < x0 + dims.width; gx++) {
        for (let gy = y0; gy < y0 + dims.height; gy++) {
            if (occupiedKeys.has(`${gx},${gy}`)) continue;
            let minDist = Infinity;
            for (const r of built) {
                const d = Math.abs(gx - r.gx) + Math.abs(gy - r.gy);
                if (d < minDist) minDist = d;
            }
            if (minDist >= minGap) candidates.push({ gx, gy });
        }
    }
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rng.next() * candidates.length)];
}

// --- Incremental re-stitcher ---
//
// Resolves each built region's exit target_region values by consulting
// grid adjacency. Mutates the stored regions' extracted_rules in place;
// callers that need an immutable snapshot should clone before calling.
//
// Under tree shape (v1), an exit on side `s` of region at cell `c`
// points to the region at cell `c + delta(s)`. If that neighbor cell
// is unbuilt or outside the grid, target_region stays null.

// --- Region structural accessors (substrate-agnostic seam) ---
//
// A built region's exit table (a Map of exit_id -> exit object) and its
// entrance are STRUCTURAL bookkeeping the engine owns: stitching,
// back-exits, reverse links, wall-off. They are distinct from the
// substrate's opaque runtime payload. As of Phase 4c they live on the
// engine-owned region descriptor (region.exits / region.entrance),
// canonical for ALL substrates: maze ALIASES its world's Map (same
// object), zone substrates no longer carry a faked Map on the payload.
// buildPresetSidecars re-attaches both onto the payload right before
// serialize so the substrate serializeWorld signatures stay unchanged.
// These accessors are the single seam through which all engine code
// touches them.
export function getRegionExits(region) {
    return region?.exits;
}
export function setRegionExits(region, exits) {
    if (region) region.exits = exits;
}
export function getRegionEntrance(region) {
    return region?.entrance;
}
export function setRegionEntrance(region, entrance) {
    if (region) region.entrance = entrance;
}

export function stitchGrid(grid) {
    for (const region of grid.allRegions()) {
        // Keyed by exit ID, not by tile. Two exits CAN share a tile — a
        // region-atlas region's driver back-exit is retargeted onto the
        // projection's own entrance, which is regularly also a door (every
        // point-gate crossing where both sides are one cell). Keyed by
        // position, such a back-exit matched the door's row, lost its
        // "the driver manages this one" exemption, and was re-stitched to the
        // door's geographic neighbour: the region then had two exits into its
        // CHILD and none back to its parent, which reads as a shortcut the
        // sphere oracle never planned. Same answer as before for every exit
        // whose id is in exits_placed, which is every exit the tile key ever
        // resolved correctly.
        const sideByExitId = new Map();
        for (const placed of region.exits_placed ?? []) {
            sideByExitId.set(placed.exit_id, placed.side);
        }
        for (const exit of region.extracted_rules?.exits ?? []) {
            const side = sideByExitId.get(exit.id);
            if (!side) {
                // Not in exits_placed — the driver manages this exit
                // directly (e.g. a bidirectional back-exit pointing
                // at the parent region). Leave target_region alone.
                continue;
            }

            // Teleporter exits resolve to an explicit target cell
            // recorded PER EXIT by the growth driver; ordinary exits
            // resolve via geographic adjacency.
            const teleTarget = grid.getTeleporter(region.cell, exit.id);
            const targetCell = teleTarget ?? grid.neighborCell(region.cell, side);
            const neighbor = targetCell ? grid.getRegion(targetCell) : null;
            exit.target_region = neighbor ? neighbor.region_id : null;

            // Mirror onto world.exits so runtime transitions see the
            // resolved target — and the teleporter flag, so the panel
            // can render teleporter exits differently if it wants to.
            const worldExit = getRegionExits(region)?.get(exit.id);
            if (worldExit) {
                worldExit.targetRegion = exit.target_region;
                worldExit.isTeleporter = teleTarget !== null;
            }
        }
    }
}

// Top-down counterpart to stitchGrid. The top-down driver's Phase 2
// already wrote the source's connected_region onto each substrate
// exit's targetRegion (per exit, not per side), so we just need to:
// 1. drop exits whose target wasn't placed (skipped by Phase 1's
//    BFS due to grid-full → null target so wallOffUnusedExits can
//    drop them), and
// 2. set isTeleporter from cell adjacency between this region's cell
//    and the target region's cell.
// Mirror updates onto extracted_rules.exits so buildRulesJson sees
// the same view.
function finalizeTopDownExits(grid, cellsByName) {
    for (const region of grid.allRegions()) {
        const myCell = region.cell;
        const exits = getRegionExits(region);
        const extracted = region.extracted_rules?.exits ?? [];
        const extractedById = new Map(extracted.map((e) => [e.id, e]));
        if (!exits) continue;
        for (const [exitId, worldExit] of exits) {
            const target = worldExit.targetRegion;
            const targetCell = target ? cellsByName.get(target) : null;
            if (target && !targetCell) {
                // Target was skipped by Phase 1; null it so it gets
                // walled off.
                worldExit.targetRegion = null;
                worldExit.isTeleporter = false;
                const ex = extractedById.get(exitId);
                if (ex) ex.target_region = null;
                continue;
            }
            if (targetCell && myCell) {
                worldExit.isTeleporter = !cellsAreAdjacent(myCell, targetCell);
            }
            const ex = extractedById.get(exitId);
            if (ex) ex.target_region = worldExit.targetRegion ?? null;
        }
    }
}

// Union of placed items across all built regions. Valid as an
// arrival_inventory approximation under v1's tree shape + local
// keys-before-doors invariant: every placed item is reachable from
// every built region.
export function accumulatedInventory(grid) {
    const inv = new Set();
    for (const region of grid.allRegions()) {
        for (const p of region.placed_items ?? []) {
            inv.add(p.item_id);
        }
    }
    return inv;
}

// ⛓ REGION HELD ITEMS (procgen-region-held-items) — the ONE optional,
// substrate-agnostic field every region generator is handed: what the player is
// expected to HOLD on FIRST reaching the region being generated, under the
// world's logic.
//
//   held = { items: { [item]: count }, source: 'sphere' | 'arrival-approx',
//            exact: boolean, sphere?: number }
//
// - `items` is keyed by the identifier the growth mode deals and gates on (AP
//   item names for sphere growth's plan; the item ids a procedural pool places
//   for grid growth / spiral), with instance counts.
// - ABSENT means UNKNOWN — never a guess, never `{}` standing in for "don't
//   know". Top-down (`realiseTopDownGen`) passes NONE yet: its waves are
//   attributed in ③ (`buildTopDownSphereMetadata`), after ② built the regions.
//   The source sphere log it attributes from IS known in ① (`layout.logEntries`),
//   so a follow-up can compute it in ② — `sphereLogToWavesAndPlan` up front,
//   held = the log's items through the region's first-reach sphere minus one —
//   and must still pass none for a source with no log.
// - It consumes NO rng, it is never written into a region, rules.json or a
//   sidecar, and today NO substrate acts on it (generators destructure their
//   input, so an unread key is free). It is frozen so a reader cannot edit a
//   shared count.
//
// The sphere form is EXACT (sphere-sweep semantics: `sphereHeldItems`) — the
// exact SWEEP answer, not a guaranteed per-player inventory and not a lower
// bound (a player may arrive holding only the gate items, or late, holding
// more); the
// grid-growth / spiral form is the `accumulatedInventory` approximation above
// with counts (`heldFromArrivalInventory`), marked `exact: false`.
const freezeHeld = (held) => Object.freeze({ ...held, items: Object.freeze(held.items) });

/**
 * The approximate held form for grid growth and the shuffled spiral: every item
 * placed in an already-built region, with instance counts. Its key set is
 * exactly `accumulatedInventory(grid)` (the same walk) — the arrival-inventory
 * approximation the placer already uses, NOT a logic answer (`exact: false`).
 */
export function heldFromArrivalInventory(grid) {
    const items = {};
    for (const region of grid.allRegions()) {
        for (const p of region.placed_items ?? []) {
            items[p.item_id] = (items[p.item_id] ?? 0) + 1;
        }
    }
    return freezeHeld({ items, source: 'arrival-approx', exact: false });
}

/**
 * ⛓⛓ REGION INTRODUCED ITEMS (slice 2b; vocabulary `procgenCore/itemIntroduction.js`) — the items standing at the
 * locations of every OTHER region of `grid`, EXCLUDING `regionId` (the region being (re)generated), with instance
 * counts: an extracted location's item, else the pool item `placed_items` put on it. Exact (a fact of the run, not a
 * logic estimate). Handed to the region generators of the PLAN-LESS modes beside `held`; draws no rng.
 *
 * ⛓ REGENERATE: the RECORD of a region's introduction is the region itself, its location holding the item and the
 * location ruled `Has(<item>)`. A regenerate from a document REPLAYS it (`introductionRequestOf` derives the request
 * from those locations), never recomputes it from `introduced`.
 */
export function introducedFromGrid(grid, regionId) {
    const items = {};
    for (const region of grid.allRegions()) {
        if (region.region_id === regionId) continue;
        const atLocation = new Map();
        for (const l of region.extracted_rules?.locations ?? []) {
            if (l.item != null) atLocation.set(l.id, typeof l.item === 'string' ? l.item : l.item?.name);
        }
        for (const p of region.placed_items ?? []) {
            if (!atLocation.has(p.location_id) && p.item_id != null) atLocation.set(p.location_id, p.item_id);
        }
        for (const item of atLocation.values()) if (item != null) items[item] = (items[item] ?? 0) + 1;
    }
    return freezeIntroduced(items);
}

/**
 * ⛓ THE INTRODUCTIONS REPORT — note a built region for `procgen_metadata[p].introductions`: is its substrate
 * configured to introduce an item under `params`, and did it (`regionIntroductionNote`)? A symbol-keyed mark on
 * the descriptor, so nothing serialises it. A region of a substrate configured for nothing is left unmarked.
 */
function noteRegionIntroduction(region, params, opts = {}) {
    const entry = substrateRegistry.get(region?.substrate);
    if (!entry) return region;
    return markRegionIntroduction(region,
        regionIntroductionNote(entry, params, region.extracted_rules?.locations, opts));
}

/**
 * The EXACT held form for a sphere-growth node: every item instance of spheres
 * 1..k, where k is the first sphere after which the node becomes reachable — the
 * least sphere whose cumulative counts satisfy EVERY entry gate on the node's
 * path from the root (its own and each ancestor's, `gateCounts` honoured). For a
 * wave-w region gated on a sphere-w item, k = w (wave-w regions host sphere-w+1
 * items, reachable once spheres 1..w are collectable); the start region and
 * ungated wave-0 regions get k = 0 (`{}` — exactly nothing); a wave-0 FILLER is
 * gated on a sphere-1 item, so k = 1. An atlas node's `gate` is the item-level
 * view of its authored rule (what the grower's accounting sees).
 *
 * Returns null (unknown — the caller then passes no `held`) when there is no
 * plan or a gate names an item/count the plan never supplies.
 *
 * ⚠ SEMANTICS: `held` is the SWEEP's cumulative set at the arrival sphere. It
 * is NOT a per-player guarantee in either direction — a player may arrive
 * holding only the gate items, or arrive late holding items from spheres > k.
 * `exact: true` means "the exact sweep answer", not "a guaranteed inventory"
 * and not a lower bound.
 */
export function sphereHeldItems(plan, node, nodes) {
    const spheres = plan?.spheres;
    if (!Array.isArray(spheres) || !node) return null;
    const cum = [new Map()];
    {
        const running = new Map();
        for (const s of spheres) {
            for (const item of s.items ?? []) running.set(item, (running.get(item) ?? 0) + 1);
            // ⛓ ITEM INTRODUCTION — a substrate item the planner REQUESTED is a sphere item too
            //   (`sphereIntroductions.js`); absent everywhere else, so nothing moves.
            for (const item of s.introduced ?? []) running.set(item, (running.get(item) ?? 0) + 1);
            cum.push(new Map(running));
        }
    }
    const firstSphereHolding = (item, need) => {
        for (let k = 1; k < cum.length; k++) {
            if ((cum[k].get(item) ?? 0) >= need) return k;
        }
        return -1;
    };
    const byIndex = (i) => (nodes?.[i]?.index === i ? nodes[i] : nodes?.find((n) => n.index === i));
    let sphere = 0;
    let n = node;
    for (let guard = 0; n && guard <= (nodes?.length ?? 0); guard++) {
        for (const item of n.gate ?? []) {
            const k = firstSphereHolding(item, n.gateCounts?.[item] ?? 1);
            if (k < 0) return null;
            if (k > sphere) sphere = k;
        }
        n = n.parent == null ? null : byIndex(n.parent);
    }
    if (n) return null; // a parent chain that never reached the root
    return freezeHeld({
        items: Object.fromEntries(cum[sphere]), source: 'sphere', exact: true, sphere,
    });
}

// Drop exits whose target_region is null from the extracted rules,
// from world.exits, and from exits_placed. Unused exits (grid-edge,
// or a neighbor cell that never got built) get quietly omitted from
// the final rules so the compiler doesn't see dangling targets, and
// from the runtime view so the maze panel doesn't paint exit-color
// tiles that go nowhere when stepped on.
export function wallOffUnusedExits(grid) {
    for (const region of grid.allRegions()) {
        if (!region.extracted_rules) continue;
        const validExits = (region.extracted_rules.exits ?? [])
            .filter((e) => e.target_region != null);
        const validIds = new Set(validExits.map((e) => e.id));
        region.extracted_rules.exits = validExits;

        const worldExits = getRegionExits(region);
        if (worldExits) {
            for (const id of [...worldExits.keys()]) {
                if (!validIds.has(id)) worldExits.delete(id);
            }
        }
        if (Array.isArray(region.exits_placed)) {
            region.exits_placed = region.exits_placed.filter((e) => validIds.has(e.exit_id));
        }
    }
}

/**
 * Bidirectional-exit invariant pass. After stitchGrid wires every
 * forward exit to its geographic neighbor, two regions can end up
 * with an asymmetric pair: region A has an exit to region B but
 * region B has none back. This happens at cross-branch boundaries
 * — the BFS-tree back-exit code only ever adds back-exits pointing
 * at the parent, not at stitched-neighbor cells.
 *
 * `mode` decides how to reconcile:
 *   - 'add' (default): create a reciprocal back-exit on the target.
 *     The back-exit stands on the opposite side, in the existing
 *     parent-child back-exit shape, so the runtime and the rules
 *     compiler see the same structure.
 *   - 'remove': null the source exit's target_region. The next call
 *     to wallOffUnusedExits drops it from playable_payload,
 *     extracted_rules, and exits_placed.
 *
 * A target that stores its exits as TILES (a maze) is always 'remove', whatever the mode (⚖ the maintainer 2026-12-20:
 * "Always remove the door"): its floor is already laid, so a tile added now mostly has no floor leading to it, the player
 * who comes through the one-way door stands walled in, and the added rule knows nothing of the room's doors. A room of
 * SIDES has its exit by being named.
 *
 * Must run after stitchGrid (so targetRegion fields are resolved)
 * and before wallOffUnusedExits (so 'remove' mode's nulled targets
 * get cleaned up in one place).
 */
export function reconcileBidirectionalExits(grid, mode = 'add') {
    if (mode !== 'add' && mode !== 'remove') {
        throw new Error(`reconcileBidirectionalExits: unknown mode '${mode}'`);
    }
    const byName = new Map();
    for (const region of grid.allRegions()) {
        byName.set(region.region_id, region);
    }
    for (const sourceRegion of grid.allRegions()) {
        const exits = getRegionExits(sourceRegion);
        if (!exits) continue;
        // Snapshot — addReciprocalBackExit mutates the target's
        // exits, not the source's, so iteration of `exits` is safe;
        // but snapshotting keeps the loop trivially correct as the
        // function evolves.
        for (const [sourceExitId, sourceExit] of [...exits]) {
            if (!sourceExit?.targetRegion) continue;
            const target = byName.get(sourceExit.targetRegion);
            if (!target) continue;
            const targetExits = getRegionExits(target);
            if (!targetExits) continue;
            let hasReciprocal = false;
            for (const [, te] of targetExits) {
                if (te?.targetRegion === sourceRegion.region_id) {
                    hasReciprocal = true;
                    break;
                }
            }
            if (hasReciprocal) continue;
            if (mode === 'add' && !carriesExitTiles(target.substrate)) {
                addReciprocalBackExit(sourceRegion, sourceExit, sourceExitId, target);
            } else {
                removeAsymmetricExit(sourceRegion, sourceExit, sourceExitId);
            }
        }
    }
}

// The target is a room of SIDES (`reconcileBidirectionalExits`), so the exit is given no tile.
function addReciprocalBackExit(sourceRegion, sourceExit, sourceExitId, targetRegion) {
    const backSide = OPPOSITE_SIDE[sourceExit.side];
    if (!backSide) return;  // null/unknown side — can't mirror
    const backExitId = sourceRegion.region_id;
    // Don't collide with an existing exit of the same id. Should be
    // rare — region ids are unique — but a defensive guard.
    const targetExits = getRegionExits(targetRegion);
    if (targetExits.has(backExitId)) return;
    targetExits.set(backExitId, {
        exit_id: backExitId,
        side: backSide,
        exitName: backExitId,
        targetRegion: sourceRegion.region_id,
        targetExitId: sourceExitId,
        isBackExit: true,
        isTeleporter: !!sourceExit.isTeleporter,
    });
    if (Array.isArray(targetRegion.extracted_rules?.exits)) {
        targetRegion.extracted_rules.exits.push({
            id: backExitId,
            target_region: sourceRegion.region_id,
            paths: [{ path_id: 'p1', obstacles: [] }],
        });
    }
    // Round-trip link so transitions can resolve the entrance tile.
    sourceExit.targetExitId = backExitId;
}

function removeAsymmetricExit(sourceRegion, sourceExit, sourceExitId) {
    sourceExit.targetRegion = null;
    const er = sourceRegion.extracted_rules?.exits?.find((e) => e.id === sourceExitId);
    if (er) er.target_region = null;
}

// --- Growth loop helpers ---

// region_id NAMING POLICY for sphere/grid-growth: a procedural region has
// no inherent name, so it is keyed by its grid cell. This is a GENERATOR —
// called once when a region is born (growMaze / growSpheres / synthesize).
// It is NOT a downstream assumption: code that needs an existing node's
// region_id must read it via nodeRegionId(), because top-down keeps the
// SOURCE region name (≠ regionIdForCell) as identity.
function regionIdForCell(cell) {
    return `region_${cell.gx}_${cell.gy}`;
}

// The single resolver for "what is this tree node's region_id". Identity is
// STORED (each driver stamps node.region_id at realisation: sphere-growth
// via regionIdForCell, top-down via the source name); the cell-derived form
// is only a fallback for nodes/old data that never stamped one. Decouples
// identity (region_id) from geometry (cell) so both drivers flow through one
// path — see sphere-growth-apworld-integration.md (region-naming).
export function nodeRegionId(node) {
    return node.region_id ?? regionIdForCell(node.cell);
}

// mirrorTileAcrossSide now lives in shared/procgen/spatialPrimitives.js;
// imported at the top of this file.

/**
 * Pick exit sides for the start region. Always returns the primary
 * (random in-bounds side); each remaining in-bounds side is added
 * with probability `branchProbability` (so 0 collapses to single-
 * exit, 1 yields all-sides).
 */
function pickStartExitSides(cell, grid, rng, branchProbability) {
    const inBounds = SIDES.filter((s) => grid.neighborCell(cell, s) !== null);
    if (inBounds.length === 0) return [];
    return pickSidesWithBranching(inBounds, rng, branchProbability);
}

/**
 * Pick exit sides for a non-start region. Excludes the entrance side
 * and any side whose neighbor cell is already built or out of bounds.
 *
 * The "out of bounds / built" check here is just for selecting which
 * sides to *consider*; an exit on a side that later turns out to
 * conflict (e.g. a sibling branch built into the geographic neighbor
 * first) will route via teleporter at growth time. Returning [] is
 * still possible if every non-entrance side is OOB or built — caller
 * skips the cell.
 */
function pickChildExitSides(cell, grid, entranceSide, rng, branchProbability) {
    const candidates = SIDES
        .filter((s) => s !== entranceSide)
        .filter((s) => {
            const n = grid.neighborCell(cell, s);
            return n !== null && !grid.hasRegion(n);
        });
    if (candidates.length === 0) return [];
    return pickSidesWithBranching(candidates, rng, branchProbability);
}

/** Returns a random primary plus each non-primary at branchProbability. */
function pickSidesWithBranching(candidates, rng, branchProbability) {
    const primary = candidates[Math.floor(rng.next() * candidates.length)];
    const out = [primary];
    for (const s of candidates) {
        if (s === primary) continue;
        if (rng.next() < branchProbability) out.push(s);
    }
    return out;
}

// --- Substrate composition ---
//
// Wraps the three substrate adapter calls (generateRegionCore +
// placeFromItems + extractPathsAndObstacles) into the region-object
// shape the grid-growth driver and its downstream consumers expect.
// Lives in the driver (not in any substrate) because the
// "start region → no obstacles" policy is a driver concern — the
// caller passes `obstacles_to_place: []` for start regions.
//
// Substrate dispatch goes through substrateRegistry; the substrate
// id defaults to 'maze' when the caller doesn't specify one. Step 4
// will add per-region substrate selection to the callers above.

function buildSubstrateRegion({
    substrate = DEFAULT_SUBSTRATE_ID,
    region_id,
    size,
    entrances,
    exit_sides,
    arrival_inventory,
    items_to_place,
    obstacles_to_place,
    itemLib,
    obstacleLib,
    rng,
    params,
    biome = null,
    consumableTileOpts = null,
    // ⛓ REGION HELD ITEMS — optional; handed to the core, read by none today.
    held = null,
    // ⛓ REGION INTRODUCED ITEMS (slice 2b) — optional; handed to the core (`introducedFromGrid`).
    introduced = null,
}) {
    const adapter = getAdapter(substrate);
    // ⛓ CONTENT SETS C3 — a region whose packs were never loaded is refused by name (no-op when none are needed).
    //   C4: a region needing only its default pack, handed no set, takes it from the preload cache.
    params = assertContentLoaded(params, substrate);
    // ⛓ CONTENT SETS GEN-1 — the world's biome for a region that names none (see `generateRegionProcedural`).
    if (biome == null) biome = adapter.regionBiomeOf?.({ params, regionId: region_id }) ?? null;
    if (typeof adapter.generateRegionCore !== 'function') {
        throw new Error(
            `Substrate '${substrate}' has no generateRegionCore — it is a `
            + 'zone-based substrate (e.g. JtA) and cannot be used with the '
            + 'grid-growth driver. Use the shuffled-spiral layout instead, '
            + 'or remove this substrate from the quotas / mix.',
        );
    }
    const core = adapter.generateRegionCore({
        region_id,
        size,
        entrances,
        exits: exit_sides.map((side) => ({ side })),
        item_lib: itemLib,
        obstacle_lib: obstacleLib,
        rng,
        params,
        biome,
        ...(held ? { held } : {}),
        ...(introduced ? { introduced } : {}),
    });
    const placement = adapter.placeFromItems(core.world, {
        items_to_place,
        obstacles_to_place,
        arrival_inventory,
        rng,
        params,
    });
    const extracted_rules = adapter.extractPathsAndObstacles(core.world, { regionId: region_id });
    // Content-module pass: stamp substrate-specific content (maze hazards)
    // onto the world after the base layout. No-op for substrates that don't
    // declare the hook — the engine names no substrate here.
    adapter.applyContentModules?.(core.world, { consumableTileOpts }, rng);
    return {
        substrate,
        region_id,
        playable_payload: core.world,
        // Structural exit table + entrance — the engine-owned descriptor
        // fields (Phase 4c). Maze ALIASES its world's Map (same object), so
        // back-exit/stitch mutations via getRegionExits also reach the
        // world; serializeMazeWorld reads world.exits directly and
        // buildPresetSidecars re-attaches region.exits / region.entrance
        // before serialize.
        exits: core.world.exits,
        entrance: core.world.entrance,
        extracted_rules,
        placed_items: placement.placed_items,
        placed_obstacles: placement.placed_obstacles,
        exits_placed: core.exits_placed,
        render_hint: substrate,
        sidecar_filename: `${region_id}.json`,
        wall_stats: core.wall_stats,
        biome: core.biome ?? null,
        grow_telemetry: core.grow_telemetry ?? null,
    };
}

// --- Growth loop ---
//
// Builds a grid of regions starting from the center, expanding
// BFS-style. v1 constraints:
//   - One exit per region (including start). Multi-exit starts and
//     branching from any region are growth-path items.
//   - Tree shape only — no shortcuts between grid-adjacent regions.
//   - No reciprocal exit entries on the "back" direction (traversing
//     from B back to A is the caller's concern for v1).
//
// Termination: when the scenario pool is exhausted OR the frontier is
// empty OR the maxRegions cap (if set) is hit.

/**
 * Insert a synthetic back-exit on `region` pointing at its BFS/tree parent,
 * and link the parent's forward exit back to it (targetExitId on both sides,
 * so a forward traversal carries the right arrivedFrom.exit_id). The
 * back-exit's access rule is copied from the forward exit at compile time
 * (buildRulesJson's bidirectional post-pass), so the same gate guards both
 * directions of traversal. See top-down-driver.md §2.
 *
 * Extracted from three previously byte-identical inline copies —
 * grid-growth (growMaze), sphere-growth (applySphereBackExit) and top-down
 * (layoutTopDown). The callers differ only in where the field values come
 * from; top-down additionally opts into `skipIfReverseExists`.
 *
 * `skipIfReverseExists` (top-down): skip (and return false) when the region
 * already has an exit keyed `backExitId`, or any exit already targeting
 * `targetRegion` — i.e. an explicit reverse route already exists, so a
 * synthetic one would just duplicate it. Returns true when a back-exit was
 * inserted.
 */
function insertBackExit(grid, {
    region,
    parentRegion,
    backExitId,
    entranceTile,
    entranceSide,
    targetRegion,
    targetExitId,
    isTeleporter,
    skipIfReverseExists = false,
}) {
    const regionExits = getRegionExits(region);
    if (skipIfReverseExists) {
        const hasExplicitReverse = [...regionExits.values()]
            .some((e) => e.targetRegion === targetRegion);
        if (regionExits.has(backExitId) || hasExplicitReverse) return false;
    }
    // ⛓ G0: a SIDES-only region is given no tile on its back-exit (it has no
    // entrance tile either — generateRegionZoneGen stamps none for it).
    const tiles = carriesExitTiles(region.substrate);
    regionExits.set(backExitId, {
        exit_id: backExitId,
        ...(tiles ? { x: entranceTile.x, y: entranceTile.y } : {}),
        side: entranceSide,
        exitName: backExitId,
        targetRegion,
        targetExitId,
        isBackExit: true,
        isTeleporter,
    });
    // Mirror onto extracted_rules so the compiler emits the back-exit too.
    // Path-and-obstacles for an entrance-to-entrance walk has zero obstacles
    // → compiles to True_; buildRulesJson's post-pass overwrites this with
    // the forward exit's rule for bidirectional pairs.
    region.extracted_rules.exits.push({
        id: backExitId,
        ...(tiles ? { position: { x: entranceTile.x, y: entranceTile.y } } : {}),
        target_region: targetRegion,
        paths: [{ path_id: 'p1', obstacles: [] }],
    });
    const parentWorldExit = getRegionExits(parentRegion)?.get(targetExitId);
    if (parentWorldExit) parentWorldExit.targetExitId = backExitId;
    return true;
}

export function* growMazeGen(config) {
    const {
        gridDims,
        regionSize,
        itemPool = {},
        obstaclePool = {},
        itemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        seed = 1,
        regionParams = {},
        growthParams = {},
        // Content-module options. Passed through to buildSubstrateRegion
        // — null disables. See mazeRoomLibrary's applyMazeContentModules for the option shape.
        consumableTileOpts = null,
    } = config;

    if (!gridDims || !gridDims.width || !gridDims.height) {
        throw new Error('growMaze: gridDims.{width,height} required');
    }
    if (!regionSize || !regionSize.width || !regionSize.height) {
        throw new Error('growMaze: regionSize.{width,height} required');
    }

    const {
        maxItemsPerRegion = 2,
        maxRegions = null,
        branchProbability = 0.5,
        teleporterMinGap = 2,
        // When true, every non-start region gets a back-exit at its
        // entrance tile pointing to its parent — so the player can
        // walk back the way they came. The back-exit's access rule is
        // copied from the forward exit at compile time, so the same
        // gate guards both directions of traversal. See top-down-
        // driver.md §2.
        assumeBidirectional = true,
        // Substrate selection. Source-tag branch is a no-op here
        // (grid-growth synthesises regions with no source); the
        // remaining resolution branches (byRegion / picker / quotas
        // / mix / 'maze' default) all apply.
        substrateByRegion,
        substrateMix,
        substrateQuotas,
        substratePicker,
        // Quota mode only: optional fixed substrate for the start
        // region. When null/'auto', the start substrate is chosen
        // via pickSubstrate (weighted by remaining quota or by mix).
        // The start region's substrate counts against its quota.
        startSubstrate = null,
        // Quota mode only: when true, an empty item pool ends growth
        // early. When false (default), growth continues and later
        // regions are built with empty item plans.
        stopOnPoolEmpty = false,
        // How the bidirectional post-pass reconciles asymmetric exit
        // pairs left by cross-branch stitching:
        //   - 'add' (default): create a reciprocal back-exit on the
        //     target region so the player can walk back.
        //   - 'remove': drop the one-way forward exit instead.
        // No-op when assumeBidirectional is false.
        asymmetricExits = 'add',
    } = growthParams;

    // Per-substrate running counter for quota mode. Mutated as each
    // region is built; passed to pickSubstrate so the weighted roll
    // sees up-to-date remaining capacity.
    const substrateCounts = {};

    const rng = createRng(seed);
    const pool = new ScenarioPool({
        items: itemPool, obstacles: obstaclePool, itemLib, obstacleLib,
    });
    const grid = new Grid(gridDims);

    const stats = {
        regionsBuilt: 0,
        regionsSkipped: 0,
        teleportersPlaced: 0,
        stopReason: null,
        // Live reference — mutated as regions are built. Callers in
        // quota mode use this for the per-substrate breakdown.
        substrateCounts,
    };

    // Grid-growth's region count is EMERGENT — growth stops on
    // frontier/pool/quota exhaustion or maxRegions, not a plan — so the total
    // is genuinely unknown up front. Emit regions:null; the panel then shows
    // "Building region N" with no denominator. Yields never touch the rng, so
    // draining growMazeGen synchronously (growMaze) is byte-identical to the
    // pre-generator implementation; the panel drains asynchronously
    // (growMazeAsync) so the progress indicator repaints between regions.
    yield { type: 'plan', regions: null };

    // --- Start region ---
    const startCell = {
        gx: Math.floor(gridDims.width / 2),
        gy: Math.floor(gridDims.height / 2),
    };
    const startExitSides = pickStartExitSides(startCell, grid, rng, branchProbability);
    if (startExitSides.length === 0) {
        throw new Error('growMaze: start cell has no in-bounds neighbors (grid too small?)');
    }
    const startRegionId = regionIdForCell(startCell);
    // Resolve start substrate. In quota mode, honor an explicit
    // startSubstrate when it has capacity; otherwise fall through to
    // pickSubstrate (which itself uses the quota / mix / default
    // chain). Either way, the start substrate counts against its
    // quota — incremented just below.
    let startSub;
    if (startSubstrate && startSubstrate !== 'auto'
            && (!substrateQuotas
                || ((substrateQuotas[startSubstrate] ?? 0)
                    - (substrateCounts[startSubstrate] || 0)) > 0)) {
        startSub = startSubstrate;
    } else {
        startSub = pickSubstrate(startRegionId, null, {
            substrateByRegion, substrateMix, substrateQuotas,
            substrateCounts, substratePicker,
        }, rng);
    }
    substrateCounts[startSub] = (substrateCounts[startSub] || 0) + 1;
    yield {
        type: 'region', index: stats.regionsBuilt, total: null,
        region_id: startRegionId, substrate: startSub, sphere: null, placements: 0,
    };
    const startRegion = buildSubstrateRegion({
        substrate: startSub,
        region_id: startRegionId,
        size: regionSize,
        entrances: [],                     // start region — substrate picks middle
        exit_sides: startExitSides,
        arrival_inventory: new Set(),
        items_to_place: [],
        obstacles_to_place: [],            // start region — no obstacles
        itemLib, obstacleLib, rng, params: regionParams,
        consumableTileOpts,
        held: heldFromArrivalInventory(grid),
        introduced: introducedFromGrid(grid, startRegionId),
    });
    noteRegionIntroduction(startRegion, regionParams);
    grid.placeRegion(startCell, startRegion);
    pool.markPlaced({
        placed_items: startRegion.placed_items,
        placed_obstacles: startRegion.placed_obstacles,
    });
    stitchGrid(grid);
    stats.regionsBuilt += 1;
    yield {
        type: 'regionDone', index: stats.regionsBuilt - 1, total: null,
        region_id: startRegionId,
    };

    // --- Frontier init ---
    // Each frontier entry represents an unbuilt parent-side that
    // needs a child region. The child cell is resolved at pop time
    // (geographic neighbor when free, teleporter target otherwise).
    const frontier = [];
    for (const placed of startRegion.exits_placed) {
        frontier.push({ parentCell: startCell, parentSide: placed.side });
    }

    // --- Main loop ---
    while (frontier.length > 0) {
        if (stopOnPoolEmpty && pool.itemsRemaining() === 0) {
            stats.stopReason = 'pool_empty';
            break;
        }
        if (maxRegions != null && stats.regionsBuilt >= maxRegions) {
            stats.stopReason = 'max_regions';
            break;
        }
        if (substrateQuotas
                && totalRemainingQuota(substrateQuotas, substrateCounts) === 0) {
            stats.stopReason = 'quotas_filled';
            break;
        }

        const pickIdx = Math.floor(rng.next() * frontier.length);
        const entry = frontier.splice(pickIdx, 1)[0];
        const { parentCell, parentSide } = entry;

        const parentRegion = grid.getRegion(parentCell);
        const parentExitPlaced = parentRegion.exits_placed.find((e) => e.side === parentSide);
        if (!parentExitPlaced) {
            stats.regionsSkipped += 1;
            continue;
        }

        // Resolve the child cell. Geographic neighbor wins when it's
        // in-bounds and unbuilt. Otherwise (out of bounds, or built
        // by another branch), find a disconnected cell ≥
        // teleporterMinGap cells away and route as a teleporter.
        const geoNeighbor = grid.neighborCell(parentCell, parentSide);
        let childCell;
        let isTeleporter = false;
        if (geoNeighbor && !grid.hasRegion(geoNeighbor)) {
            childCell = geoNeighbor;
        } else {
            const disc = findDisconnectedCell(grid, rng, teleporterMinGap);
            if (!disc) {
                // Nowhere to teleport to — this parent-side won't
                // yield a region. The parent's exit gets walled off
                // in the final pass.
                stats.regionsSkipped += 1;
                continue;
            }
            childCell = disc;
            isTeleporter = true;
        }

        // Entrance side: opposite of parent's exit for adjacent
        // children; for teleporters the geometry is fictional, so
        // we still mirror the parent's exit position to keep the
        // entrance tile well-defined on the child's perimeter.
        const entranceSide = OPPOSITE_SIDE[parentSide];
        const entranceTile = mirrorTileAcrossSide(
            exitTileForMirror(parentRegion.substrate, parentExitPlaced.tile_position,
                parentSide, regionSize),
            parentSide, regionSize);
        const exitSides = pickChildExitSides(childCell, grid, entranceSide, rng, branchProbability);
        if (exitSides.length === 0) {
            // Dead-end cell with no outgoing direction — parent's exit
            // becomes walled off in the final pass.
            stats.regionsSkipped += 1;
            continue;
        }

        const arrival = accumulatedInventory(grid);
        const plan = pool.planPlacement({
            arrivalInventory: arrival, rng, maxItems: maxItemsPerRegion,
        });

        const childRegionId = regionIdForCell(childCell);
        const childSub = pickSubstrate(childRegionId, null, {
            substrateByRegion, substrateMix, substrateQuotas,
            substrateCounts, substratePicker,
        }, rng);
        substrateCounts[childSub] = (substrateCounts[childSub] || 0) + 1;
        yield {
            type: 'region', index: stats.regionsBuilt, total: null,
            region_id: childRegionId, substrate: childSub, sphere: null,
            placements: plan.items_to_place.length,
        };
        const region = buildSubstrateRegion({
            substrate: childSub,
            region_id: childRegionId,
            size: regionSize,
            entrances: [{ side: entranceSide, tile: entranceTile }],
            exit_sides: exitSides,
            arrival_inventory: arrival,
            items_to_place: plan.items_to_place,
            obstacles_to_place: plan.obstacles_to_place,
            itemLib, obstacleLib, rng, params: regionParams,
            consumableTileOpts,
            held: heldFromArrivalInventory(grid),
            introduced: introducedFromGrid(grid, childRegionId),
        });
        noteRegionIntroduction(region, regionParams);

        grid.placeRegion(childCell, region);
        if (isTeleporter) {
            grid.setTeleporter(parentCell, parentExitPlaced.exit_id, childCell);
            stats.teleportersPlaced += 1;
        }
        if (assumeBidirectional) {
            // Back-exit on the child's entrance tile pointing to the parent,
            // paired via targetExitId on both sides so the procgen player can
            // resolve which entrance tile to spawn at on either direction of
            // traversal. Shared with sphere/top-down — see insertBackExit.
            insertBackExit(grid, {
                region,
                parentRegion,
                backExitId: parentRegion.region_id,
                entranceTile,
                entranceSide,
                targetRegion: parentRegion.region_id,
                targetExitId: parentExitPlaced.exit_id,
                isTeleporter,
            });
        }
        pool.markPlaced({
            placed_items: region.placed_items,
            placed_obstacles: region.placed_obstacles,
        });
        stitchGrid(grid);
        stats.regionsBuilt += 1;
        yield {
            type: 'regionDone', index: stats.regionsBuilt - 1, total: null,
            region_id: childRegionId,
        };

        for (const placed of region.exits_placed) {
            // For teleporter children, every exit becomes a fresh
            // frontier entry — geographic neighbors of a disconnected
            // cell are still the natural growth target, even if those
            // also turn out to need teleporters at pop time.
            frontier.push({ parentCell: childCell, parentSide: placed.side });
        }
    }

    if (!stats.stopReason) {
        stats.stopReason = 'frontier_empty';
    }

    yield { type: 'phase', name: 'finalizing' };

    // Cross-branch stitching can leave one-way exits. When the user
    // wants bidirectional traversal, reconcile asymmetric pairs
    // before walling off unused exits — 'remove' mode nulls the
    // target_region, and wallOff then drops it.
    if (assumeBidirectional) {
        reconcileBidirectionalExits(grid, asymmetricExits);
    }

    wallOffUnusedExits(grid);

    return { grid, pool, stats, startCell };
}

/**
 * Grid-growth (growMaze), synchronous: drains growMazeGen with no pauses —
 * byte-identical to the pre-generator implementation (yields never touch the
 * rng). All headless callers and tests use this.
 */
export function growMaze(config) {
    const gen = growMazeGen(config);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value;
}

/**
 * What an ASYNCHRONOUS driver waits for between two progress events: the event's
 * own `await` (a promise a substrate yields while work it cannot do synchronously
 * runs — cloudberry's level generation in the game page), else one macrotask so the
 * UI can repaint. A synchronous drain ignores `await` and resumes at once; the
 * substrate then finds its work not done and refuses by name.
 */
export function yieldedWait(event) {
    const pending = event?.await;
    if (pending && typeof pending.then === 'function') return pending;
    return new Promise((resolve) => { setTimeout(resolve, 0); });
}

/**
 * Grid-growth, asynchronous: forwards each progress event to `onProgress` and
 * yields to the event loop between events so the panel's Generate progress
 * indicator can repaint. Identical output to growMaze.
 */
export async function growMazeAsync(config, onProgress = null) {
    const gen = growMazeGen(config);
    let r = gen.next();
    while (!r.done) {
        onProgress?.(r.value);
        // eslint-disable-next-line no-await-in-loop
        await yieldedWait(r.value);
        r = gen.next();
    }
    return r.value;
}

// --- Top-down driver ---
//
// Consume an existing rules.json and realise its region graph as
// maze-substrate regions on a grid. Produces the same {grid, startCell,
// stats} shape as growMaze so the existing compile/emit tail
// (compileRegionGraph, buildRulesJson, buildPresetSidecars) handles
// the output unchanged. See top-down-driver.md.

function cellsAreAdjacent(a, b) {
    if (!a || !b) return false;
    const dx = Math.abs(a.gx - b.gx);
    const dy = Math.abs(a.gy - b.gy);
    return (dx + dy) === 1;
}

function findAdjacentEmptyCell(grid, fromCell, rng) {
    const candidates = SIDES
        .map((s) => grid.neighborCell(fromCell, s))
        .filter((c) => c !== null && !grid.hasRegion(c));
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rng.next() * candidates.length)];
}

/**
 * Per-region size for top-down: enough perimeter to fit the source
 * region's exits + entrance + slack, and enough floor area to fit the
 * locations. Both substrate-side auto-grow (§1B) and the size we pick
 * here can absorb under-provisioned input — picking a sensible
 * starting size keeps auto-grow from firing on every region.
 *
 * Top-down regions skip mazegen walling by default (see
 * topDownFromRulesJson's regionParams default), so total area is
 * usable as floor area. The slack term covers walking room + the
 * substrate's collision-avoidance during clockwise wall assignment.
 */
function topDownRegionSize(base, exitCount, locationCount) {
    let width = base.width;
    let height = base.height;
    // Corners are excluded from the usable perimeter (see
    // clockwisePerimeterTiles): a 6x6 has 16 non-corner border tiles,
    // not 20. Slack = 2 covers retries for the substrate's collision-
    // avoidance during clockwise wall assignment.
    const perimeter = (w, h) => 2 * (w - 2) + 2 * (h - 2);
    const perimNeeded = exitCount + 1 + 2;
    while (perimeter(width, height) < perimNeeded) {
        width += 2;
        height += 2;
    }
    const slack = 4;
    const tilesNeeded = locationCount + exitCount + 1 + slack;
    while (width * height < tilesNeeded) {
        if (width <= height) width += 1; else height += 1;
    }
    return { width, height };
}

/**
 * ⛓⛓ M3 (R8, the name-free rule) — **IS THE DECLARED START A PURE HUB?** A
 * start region is VIRTUAL — the layout strips it and its exits' targets become
 * the roots (M1) — iff it has at least one exit and NO locations. Otherwise it
 * is a real room that is also the menu (apcalc's `C`, sm64ex's `Menu` with its 5
 * locations, factorio's one-region `Nauvis`): it keeps its cell and the BFS
 * explores every exit from it. ⛔ The start's NAME is never read — the runtime
 * already asks `isStartRegion`, and this is the layout's half of that rule.
 */
export function isVirtualStart(region) {
    return (region?.exits ?? []).length > 0 && (region?.locations ?? []).length === 0;
}

/**
 * ⛓ The layout's refusals about the declared start, as sentences (one string,
 * thrown by `layoutTopDown`). More than one declared start has no top-down
 * shape yet — the "combined menu" is designed when a document brings one.
 */
export const TOPDOWN_START_REFUSALS = Object.freeze({
    multiStart: (count) => `topDownFromRulesJson: ${count} start regions declared; the top-down layout takes one`,
});

/**
 * ⛓ ER E4b — **A RELAYOUT OF AN ENTRANCE-RANDOMIZED SOURCE IS REFUSED BY NAME.** The layout rebuilds every exit (the
 * BFS's payload exits, the back exits, the kept Menu exits), and an exit's `er` and the slot's
 * `entrance_randomization[p]` block name exits BY NAME (E2): a relayout would drop the `er`s and leave the block naming
 * exits that no longer exist, a document the loader refuses. Re-deriving `er` over a relayout is not built; until it
 * is, the source is refused rather than silently un-randomized. `entranceRandomizedFacts` is the one reader.
 */
export function entranceRandomizedFacts(rulesJson, playerId = '1') {
    const p = String(playerId);
    const block = rulesJson?.entrance_randomization?.[p] !== undefined;
    const er = Object.values(rulesJson?.regions?.[p] ?? {})
        .reduce((n, r) => n + (r?.exits ?? []).filter((e) => e && Object.hasOwn(e, 'er')).length, 0);
    return { block, er, randomized: block || er > 0 };
}
export const TOPDOWN_SOURCE_REFUSALS = Object.freeze({
    entranceRandomized: (p, { block, er }) => `topDownFromRulesJson: player ${p}'s source is entrance-randomized `
        + `(${block ? 'an entrance_randomization block' : 'no block'}, ${er} exit(s) carrying \`er\`) — the layout rebuilds `
        + 'every exit, and `er` / the placements name exits by name, so a relayout would drop the shuffle; re-deriving it is not built',
});

/**
 * Resolve which source region is the "actual" start — the one the BFS places
 * first. The declared start IS the menu, whatever it is called: when it is a
 * pure hub (`isVirtualStart`: exits, no locations) the layout strips it
 * (`menuName` = its name), the BFS starts at its FIRST exit's target and every
 * further exit's target becomes a root; otherwise it is placed as a cell
 * (`menuName` null). ⛓ The compile keeps a stripped start under its own name
 * (`sourceMenuRegion`); `buildRulesJson` wraps a placed one in its synthetic
 * Menu. EXPORTED: the APWorld Editor's initialise
 * (`apworldEditor/slotInitialise.js`) asks the SAME rule.
 */
export function resolveTopDownStart(sourceRegions, declaredStart) {
    if (!declaredStart) return null;
    const region = sourceRegions[declaredStart];
    if (!region) return null;
    /**
     * ⛓ EDITOR v3 E2a — LEFT AS A HAND READ, and why: this asks for a region's
     * FIRST exit. `walkRulesGraph` visits every exit of every region in
     * document order and `reachableRegions` answers about the whole graph;
     * neither can say "exit 0 of this one region", and adding an accessor to
     * `procgenCore/rulesGraph.js` is out of this slice's scope. The DOCUMENT
     * read that WAS a hand walk — `rulesJson.regions[playerId]` — now goes
     * through `regionsOf` at both call sites, so what is left here is a read of
     * a REGION object whose shape the format guarantees.
     */
    if (isVirtualStart(region)) {
        const firstExit = region.exits[0];
        if (firstExit?.connected_region && sourceRegions[firstExit.connected_region]) {
            return { actualStart: firstExit.connected_region, menuName: declaredStart };
        }
    }
    return { actualStart: declaredStart, menuName: null };
}

/**
 * Count source-side regions, locations, exits, and non-trivial logic
 * gates for a top-down rules.json input. Excludes the STRIPPED start
 * (`resolveTopDownStart`'s `menuName` — a pure hub, whatever its name;
 * the layout does not place it), so it is not a "source" entity for
 * preservation accounting. A start the layout PLACES (it has
 * locations, or no exits) is counted like any other region.
 *
 * "logic_gates" counts exits + locations whose access_rule is
 * something other than absent or `{rule: 'True_'}` — i.e. any
 * non-trivial AP access rule that has to be encoded as an in-world
 * gate by the driver.
 *
 * Used to populate procgen_metadata.source_counts on the output
 * rules.json.
 */
export function computeSourceCounts(rulesJson, playerId = '1') {
    // ⛓ EDITOR v3 E2a — the ONE reader of a rules.json's region map
    //   (`procgenCore/rulesGraph.js`), which is the module §17 named and whose
    //   own header says this file had sixteen such hand reads.
    const sourceRegions = regionsOf(rulesJson, playerId);
    // ⛓ Both start_regions shapes, through the ONE reader. These two sites were
    // a VERBATIM four-line copy of each other (§16.1 #5).
    const [declaredStart = null] = startRegionsOf(rulesJson, playerId).default;
    const resolved = resolveTopDownStart(sourceRegions, declaredStart);
    const menuName = resolved?.menuName ?? null;

    let regionCount = 0;
    let locationCount = 0;
    let exitCount = 0;
    let logicGateCount = 0;
    const isNonTrivial = (rule) =>
        rule != null && !(typeof rule === 'object' && rule.rule === 'True_');

    /**
     * ⛓ EDITOR v3 E2a — THE WALK, through `rulesGraph.walkRulesGraph`. It
     * visits regions, exits and locations in DOCUMENT ORDER, which is the order
     * the hand loop had, so the counts are byte-identical. ⛔ The Menu skip
     * rides each visitor rather than the walker: the walker is structural and
     * knows nothing about which region a driver considers synthetic.
     */
    const isMenu = (regionName) => Boolean(menuName) && regionName === menuName;
    walkRulesGraph(rulesJson, playerId, {
        region: (_region, { regionName }) => { if (!isMenu(regionName)) regionCount += 1; },
        exit: (exit, { regionName }) => {
            if (isMenu(regionName)) return;
            exitCount += 1;
            if (isNonTrivial(exit?.access_rule)) logicGateCount += 1;
        },
        location: (loc, { regionName }) => {
            if (isMenu(regionName)) return;
            locationCount += 1;
            if (isNonTrivial(loc?.access_rule)) logicGateCount += 1;
        },
    });
    return {
        regions: regionCount,
        locations: locationCount,
        exits: exitCount,
        logic_gates: logicGateCount,
    };
}

export function topDownFromRulesJson(rulesJson, opts = {}) {
    // Composed of three phases: ① layoutTopDown (BFS placement + per-region
    // substrate/sub-seed assignment, consumes rng) → ② realiseTopDownGen
    // (per-region realise from fresh per-region rngs; a generator that yields per
    // region so the stepped panel can show progress) → ③ finalizeTopDown (rng-free
    // post-passes). The stepped panel / CLI drive these one at a time; here inline.
    const { seed = 1 } = opts;
    const rng = createRng(seed);
    const layout = layoutTopDown(rulesJson, opts, rng);
    const gen = realiseTopDownGen(layout, opts);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return finalizeTopDown(layout);
}

// Deterministic per-region realisation seed from the world seed + region id.
// ② realises each region from a fresh createRng(thisSeed), so a region's geometry
// is a pure function of (world seed, region id) — independent of every other
// region. That decoupling is what lets a single region be re-rolled or edited
// without perturbing the others (the editing roadmap). FNV-1a-ish over the id.
function deriveRegionSeed(seed, regionId) {
    let h = ((seed | 0) ^ 0x9e3779b9) >>> 0;
    const s = String(regionId);
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return (h || 1) >>> 0; // never 0
}

// ----- ① Layout: BFS-place each source region in a grid cell, pick the uniform
// region size, ASSIGN each region's substrate + realisation sub-seed, and resolve
// the source's bidirectional/sphere-log flags. Consumes rng (fallback-cell
// placement + the per-region substrate picks). Returns the stub grid + placement
// bookkeeping + the editable substrateByRegion / subSeedByRegion maps; ② realises
// each stub from its recorded substrate + a fresh per-region rng, ③ runs the
// rng-free post-passes.
export function layoutTopDown(rulesJson, opts, rng) {
    const {
        playerId = '1',
        gridDims = { width: 12, height: 12 },
        regionSizeBase = { width: 6, height: 6 },
        seed = 1,
        teleporterMinGap = 2,
        // Honor the source slot's `exporter[playerId]` flag, default true. When set, every
        // BFS-tree-edge gets a back-exit on the child for round-
        // tripping back through the entrance.
        assumeBidirectional = rulesJson?.exporter?.[String(playerId)]?.assume_bidirectional_exits !== false,
        // Substrate assignment inputs (resolution order in pickSubstrate:
        // per-region override > source tag > picker > weighted mix > 'maze').
        // ① resolves each region's substrate ONCE and records it; ② reads the
        // record (no re-pick), so editing the recorded map + re-running ② is the
        // substrate-assignment edit path.
        substrateByRegion,
        substrateMix,
        substratePicker,
        // Authoritative sphere log (opt or embedded on the source). When present,
        // ③ attributes a wave to each placed region → compact sphere_tree +
        // sphere_plan (driver 'top-down-sphere'). null → plain 'top-down'.
        sphereLog = null,
        // false: ③ adds no locks and no ways back (a caller that writes the exits and rules itself).
        waysBack = true,
    } = opts;

    const grid = new Grid(gridDims);

    if (!rulesJson || typeof rulesJson !== 'object') {
        throw new Error('topDownFromRulesJson: rulesJson required');
    }

    // ⛓ EDITOR v3 E2a — the ONE reader again; every `sourceRegions[...]` below
    //   is a read of a REGION the format guarantees the shape of, not of the
    //   document's own layout.
    const sourceRegions = regionsOf(rulesJson, playerId);
    if (Object.keys(sourceRegions).length === 0) {
        throw new Error(`topDownFromRulesJson: no regions for player '${playerId}'`);
    }
    // ⛓ ER E4b: an entrance-randomized source is refused by name (`entranceRandomizedFacts`).
    const erFacts = entranceRandomizedFacts(rulesJson, playerId);
    if (erFacts.randomized) throw new Error(TOPDOWN_SOURCE_REFUSALS.entranceRandomized(String(playerId), erFacts));

    // Locate the declared start.
    // ⛓ Both start_regions shapes, through the ONE reader. These two sites were
    // a VERBATIM four-line copy of each other (§16.1 #5).
    // ⛓ M3 — the WHOLE list: more than one declared start is refused by name.
    const declaredStarts = startRegionsOf(rulesJson, playerId).default;
    if (declaredStarts.length > 1) {
        throw new Error(TOPDOWN_START_REFUSALS.multiStart(declaredStarts.length));
    }
    const [declaredStart = null] = declaredStarts;
    const resolved = resolveTopDownStart(sourceRegions, declaredStart);
    if (!resolved) {
        throw new Error(`topDownFromRulesJson: no usable start region for player '${playerId}'`);
    }
    const actualStartName = resolved.actualStart;
    const menuName = resolved.menuName;

    const stats = {
        regionsBuilt: 0,
        regionsSkipped: 0,
        teleportersPlaced: 0,
        // A stripped start (a pure hub) is not placed (we don't
        // realize it; the compile re-emits it under its own name), so
        // the total to compare against regionsBuilt also excludes it.
        regionsTotal: Object.keys(sourceRegions).length - (menuName ? 1 : 0),
        stopReason: null,
    };

    // ----- Phase 1: layout -----
    // Walk the source region graph in BFS order from actualStartName,
    // assigning each region a grid cell. When the desired adjacent
    // cell is unavailable, fall back to a disconnected cell ≥ minGap
    // away and mark the connecting source-exit as needing a teleporter.
    // Stub-place each region in the Grid as we go so neighborCell
    // queries work; phase 2 mutates each stub in place with the
    // realised substrate world.
    const startCell = {
        gx: Math.floor(gridDims.width / 2),
        gy: Math.floor(gridDims.height / 2),
    };
    const cellsByName = new Map();
    const placementOrder = []; // [{ name, cell, parent: {name, exit_id} | null }]
    const teleporterEdges = []; // [{ from_name, exit_id }]

    cellsByName.set(actualStartName, startCell);
    placementOrder.push({ name: actualStartName, cell: startCell, parent: null });
    grid.placeRegion(startCell, { region_id: actualStartName });

    /**
     * ⛓⛓ R8 / M1 — **THE MENU IS THE LAYOUT'S HUB.** Every exit of a stripped
     * Menu feeds a ROOT: the first exit's target is the start (above); each
     * further one, in Menu-exit order, is placed only if the BFS from the roots
     * before it did not reach it — at a `findDisconnectedCell` (a teleporter-fed
     * cell: the Menu has no cell, so nothing is adjacent to it) — and is BFS'd in
     * turn. A root carries `parent: null`, the start's contract: ③ inserts no
     * back-exit into it and keeps its default entrance, and every `parent == null`
     * reader sees a root. No `teleporterEdges` entry: its `from` is the Menu, which
     * has no cell to map. `menuRoots` records which Menu exit fed each root (the
     * first included); `[]` when there is no stripped Menu.
     * ⛔ A one-exit Menu (or one whose further targets the BFS already reached)
     * draws NO extra rng — the layout is byte-identical to the single-root one.
     */
    const menuRoots = [];
    const menuExits = menuName ? (sourceRegions[menuName]?.exits ?? []) : [];
    if (menuName) {
        menuRoots.push({ name: actualStartName, exit_id: menuExits[0].name });
    }

    const bfsQueue = [actualStartName];
    const runBfs = () => {
        /**
         * ⛓ EDITOR v3 E2a — LEFT AS A HAND BFS, and why: `rulesGraph.reachableRegions`
         * is the same traversal and returns a SET OF NAMES. This one's PRODUCT is a
         * grid placement — it consumes rng, assigns cells and records exit sides as
         * it goes — so the walk and the placement are one loop, and replacing the
         * walk half would mean running the traversal twice and keeping the two in
         * step. The byte gates could not see the difference; the placement would.
         */
        while (bfsQueue.length > 0) {
            const fromName = bfsQueue.shift();
            const fromCell = cellsByName.get(fromName);
            const fromRegion = sourceRegions[fromName];
            if (!fromRegion) continue;
            for (const exit of fromRegion.exits ?? []) {
                const targetName = exit.connected_region;
                if (!targetName) continue;
                // Skip the stripped Menu everywhere — it has no cell; its
                // exits feed the roots, and buildRulesJson emits the source
                // Menu itself (finalizeTopDown's menuRegion).
                if (menuName && targetName === menuName) continue;
                if (!sourceRegions[targetName]) continue;

                if (cellsByName.has(targetName)) {
                    // Target already placed. If not adjacent, mark this
                    // source-exit as a teleporter; if adjacent, no-op
                    // (the existing geometric edge will be honored).
                    const targetCell = cellsByName.get(targetName);
                    if (!cellsAreAdjacent(fromCell, targetCell)) {
                        teleporterEdges.push({ from_name: fromName, exit_id: exit.name });
                    }
                    continue;
                }

                // Target not yet placed. Try a geographic neighbor first.
                const adj = findAdjacentEmptyCell(grid, fromCell, rng);
                if (adj) {
                    cellsByName.set(targetName, adj);
                    placementOrder.push({
                        name: targetName, cell: adj,
                        parent: { name: fromName, exit_id: exit.name },
                    });
                    grid.placeRegion(adj, { region_id: targetName });
                    bfsQueue.push(targetName);
                } else {
                    const disc = findDisconnectedCell(grid, rng, teleporterMinGap);
                    if (disc) {
                        cellsByName.set(targetName, disc);
                        placementOrder.push({
                            name: targetName, cell: disc,
                            parent: { name: fromName, exit_id: exit.name },
                        });
                        grid.placeRegion(disc, { region_id: targetName });
                        bfsQueue.push(targetName);
                        teleporterEdges.push({ from_name: fromName, exit_id: exit.name });
                    } else {
                        // Grid is too cramped — drop this edge. The exit
                        // will dangle (target_region: null) and get walled
                        // off in the final pass.
                        stats.regionsSkipped += 1;
                    }
                }
            }
        }
    };
    runBfs();

    for (const exit of menuExits.slice(1)) {
        const targetName = exit?.connected_region;
        if (!targetName || targetName === menuName || !sourceRegions[targetName]) continue;
        if (cellsByName.has(targetName)) continue;
        const disc = findDisconnectedCell(grid, rng, teleporterMinGap);
        if (!disc) {
            // No free cell ≥ the gap: the root (and whatever only it reaches)
            // stays unplaced, counted like any dropped edge.
            stats.regionsSkipped += 1;
            continue;
        }
        cellsByName.set(targetName, disc);
        placementOrder.push({ name: targetName, cell: disc, parent: null });
        grid.placeRegion(disc, { region_id: targetName });
        menuRoots.push({ name: targetName, exit_id: exit.name });
        bfsQueue.push(targetName);
        runBfs();
    }

    // ----- Phase 2 sizing (rng-free, so it lives in ①): pick one uniform region
    // size that fits every region's exit and location budget (per-axis max of
    // each region's individual sizing). Equal-sized regions make entrance/exit
    // tile coordinates line up across shared walls without coord wrapping, and
    // keep the visual grid consistent — the alternative (per-region auto-grow)
    // produced mismatched walls where a wide parent's exit had no in-bounds
    // counterpart on a smaller child. A future pass could let one source region
    // span multiple Grid cells; for now everyone is one cell.
    let uniformSize = { width: regionSizeBase.width, height: regionSizeBase.height };
    for (const { name } of placementOrder) {
        const r = sourceRegions[name];
        if (!r) continue;
        const s = topDownRegionSize(
            regionSizeBase,
            (r.exits ?? []).length,
            (r.locations ?? []).length,
        );
        if (s.width > uniformSize.width) uniformSize.width = s.width;
        if (s.height > uniformSize.height) uniformSize.height = s.height;
    }

    // Resolve each region's substrate ONCE (consuming rng for any non-overridden
    // weighted-mix pick, in BFS-placement order) and record it into the editable
    // resolvedSubstrates map; derive each region's realisation sub-seed from
    // (seed, region id) — independent of rng position, so editing one region's
    // substrate never shifts another region's geometry. ② reads both.
    const resolvedSubstrates = {};
    const subSeedByRegion = {};
    for (const { name } of placementOrder) {
        const sourceRegion = sourceRegions[name];
        if (!sourceRegion) continue;
        resolvedSubstrates[name] = pickSubstrate(name, sourceRegion, {
            substrateByRegion, substrateMix, substratePicker,
        }, rng);
        subSeedByRegion[name] = deriveRegionSeed(seed, name);
    }

    const logEntries = Array.isArray(sphereLog) ? sphereLog
        : (Array.isArray(rulesJson.sphere_log) ? rulesJson.sphere_log : null);
    return {
        grid, startCell, placementOrder, cellsByName, teleporterEdges,
        sourceRegions, stats, uniformSize, menuName, menuRoots, actualStartName,
        assumeBidirectional, playerId, seed, logEntries,
        substrateByRegion: resolvedSubstrates, subSeedByRegion,
        ...(waysBack === false ? { waysBack } : {}),
    };
}

// Build ②'s per-region realiser spec — the entrance (mirrored from the BFS
// parent's realised exit), the forward exit specs (side hinted from grid
// adjacency, the parent-reverse exit pinned to the entrance tile), and the
// location specs — from the read-only source + the in-progress exit-side map.
// Factored so the realise loop AND the Edit-▸ contract builder
// (buildTopDownRegionContract) shape a region from the SAME specs.
// `exitSidesByExit` is supplied by the caller: the realise loop passes its
// in-progress map (the parent is realised earlier in BFS order, so its entry
// exists by the time a child is built); the contract builder passes the
// completed layout.exitSidesByExit.
function buildTopDownRegionSpec(layout, name, exitSidesByExit) {
    const {
        sourceRegions, cellsByName, grid, uniformSize, placementOrder,
    } = layout;
    const entry = placementOrder.find((p) => p.name === name);
    const sourceRegion = sourceRegions[name];
    const cell = entry?.cell;
    const parent = entry?.parent ?? null;
    const size = uniformSize;

    let entrances = [];
    if (parent) {
        const parentExit = exitSidesByExit.get(`${parent.name}:${parent.exit_id}`);
        if (parentExit) {
            // ⛓ G0: a SIDES-only parent stores no tile — its side's midpoint.
            const entranceTile = mirrorTileAcrossSide(
                exitTileForMirror(grid.getRegion(cellsByName.get(parent.name))?.substrate,
                    parentExit.tile_position, parentExit.side, size),
                parentExit.side, size,
            );
            entrances = [{ side: OPPOSITE_SIDE[parentExit.side], tile: entranceTile }];
        }
    }

    // Forward exits from source. When the target region was placed at a
    // geographic neighbor, hint the substrate to put the exit on that side so
    // stitchGrid's geographic resolution matches. When the target is not
    // adjacent (teleporter case), omit the side and the substrate clockwise-
    // assigns. The exit pointing back to the BFS parent gets pinned to the
    // entrance tile so the two regions' exit tiles line up across the shared wall.
    // ⛓ EDITOR v3 E2a — LEFT: ONE region's exits, in a per-region realise.
    //   `walkRulesGraph` walks the whole document; this is a read of the region
    //   `regionsOf` already handed back.
    const exitSpecs = (sourceRegion.exits ?? []).map((srcExit) => {
        const targetName = srcExit.connected_region;
        const targetCell = targetName ? cellsByName.get(targetName) : null;
        let side = null;
        if (targetCell) {
            for (const s of SIDES) {
                const neighbor = grid.neighborCell(cell, s);
                if (neighbor && neighbor.gx === targetCell.gx && neighbor.gy === targetCell.gy) {
                    side = s;
                    break;
                }
            }
        }
        const isParentReverse = parent && targetName === parent.name && entrances.length > 0;
        const tile = isParentReverse ? entrances[0].tile : null;
        const resolvedSide = isParentReverse ? entrances[0].side : side;
        return {
            exit_id: srcExit.name,
            exitName: srcExit.name,
            target_region: targetName ?? null,
            ...(resolvedSide ? { side: resolvedSide } : {}),
            ...(tile ? { tile } : {}),
            // Realised via placeFromRules / zone requirement. True_ rules are
            // skipped by the substrate — no gate appears on the tile, but the
            // exit is still emitted in extracted_rules.
            ...(srcExit.access_rule ? { access_rule: srcExit.access_rule } : {}),
        };
    });

    const locationSpecs = (sourceRegion.locations ?? []).map((srcLoc) => {
        const locId = srcLoc.name ?? String(srcLoc.id ?? '');
        return {
            id: locId,
            item: srcLoc.item?.name ?? null,
            ...(srcLoc.access_rule ? { access_rule: srcLoc.access_rule } : {}),
        };
    }).filter((l) => l.id);

    return { entrances, exitSpecs, locationSpecs };
}

/**
 * ⛓⛓ APWORLD SUBSTRATE CHANGE C2 — **THE SIZE EACH PLACED REGION WILL BE BUILT
 * AT**, from ① alone: per region in BFS order, the demand of the spec ② hands
 * the realiser (`buildTopDownRegionSpec` — the same locations and exits; the
 * entrance takes one tile wherever it lands, so it is resolved against an empty
 * exit map) and the size its substrate's declared `locationCapacity` gives it on
 * the realiser's grow ladder from `uniformSize` (`sizeForLocations`, which
 * `generateRegionProcedural` sizes by). `size` is `null` where the substrate
 * declares nothing it can answer for these params; `steps` is how many grow
 * steps above the uniform size it lands. The Initialise form prints the rooms
 * with `steps > 0`. ⛓ G9 — `ceiling`: the declared ceiling the room exceeds
 * (`exceedsCeiling`), else null; the form refuses such a room BY NAME.
 *
 * @returns {Array<{region: string, substrate: string,
 *   demand: {locations: number, gated: number, exits: number},
 *   start: {width: number, height: number},
 *   size: {width: number, height: number}|null, steps: number|null,
 *   ceiling: {locations: number, why: string}|null}>}
 */
export function topDownRoomSizes(layout, { regionParams = { maxIterations: 0 } } = {}) {
    const { placementOrder, sourceRegions, uniformSize, substrateByRegion = {} } = layout;
    const out = [];
    for (const { name } of placementOrder) {
        const sourceRegion = sourceRegions[name];
        if (!sourceRegion) continue;
        const substrate = substrateByRegion[name] ?? DEFAULT_SUBSTRATE_ID;
        const { exitSpecs, locationSpecs } = buildTopDownRegionSpec(layout, name, new Map());
        const demand = locationDemandOf({ locations: locationSpecs, exits: exitSpecs });
        const entry = substrateRegistry.get(substrate);
        const asked = { ...demand, biome: sourceRegion.biome ?? null };
        const sized = sizeForLocations(entry, uniformSize, regionParams, asked);
        out.push({
            region: name,
            substrate,
            demand,
            start: { width: uniformSize.width, height: uniformSize.height },
            size: sized ? { width: sized.width, height: sized.height } : null,
            steps: sized ? sized.steps : null,
            // ⛓ G9 — the declared ceiling this room exceeds (`{locations, why}`), else null.
            ceiling: exceedsCeiling(entry, uniformSize, regionParams, asked),
        });
    }
    return out;
}

// ----- ② Realise each region. A generator: it yields a { type:'region', … }
// progress event per region (the stepped panel drains it with a setTimeout(0)
// yield so the UI repaints), then realises that region's recorded substrate from
// a FRESH per-region rng (createRng(subSeed)) and mutates its grid stub in place.
// Each region is rng-independent of the others (the substrate + sub-seed were
// resolved per region in ①), so a single region can be re-rolled / edited in
// isolation; ② itself consumes no shared stream.
export function* realiseTopDownGen(layout, opts) {
    const {
        itemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        // maxIterations: 0 keeps top-down maze rooms open (max floor for the
        // source's locations/exits/entrance). Callers can override.
        regionParams = { maxIterations: 0 },
        biomeByRegion,
        consumableTileOpts = null,
        freeItems = null,
    } = opts;
    const {
        grid, placementOrder, cellsByName, sourceRegions, uniformSize, stats,
        substrateByRegion = {}, subSeedByRegion = {}, seed: layoutSeed = 1,
    } = layout;
    const total = stats.regionsTotal;
    // Re-runnable: a single-region re-roll (bump subSeedByRegion[name] +
    // re-realise) re-runs ② over the same layout, so reset the per-run counter
    // rather than accumulate across runs. No-op (0→0) on the first run.
    stats.regionsBuilt = 0;
    // ⛓ P5d — the free items this realise drifted onto (the grant is narrowed to
    //   them). A hand-edited room clears it to null: "unknown", grant them all.
    stats.freeItemsUsed = [];

    // ⛓ F2: refuse UP FRONT, by name, a region a zone substrate cannot hold —
    // before any region builds (see zoneExitCeilingRefusal).
    const refusal = zoneExitCeilingRefusal(placementOrder.map(({ name }) => ({
        name,
        substrate: substrateByRegion[name] ?? DEFAULT_SUBSTRATE_ID,
        exits: (sourceRegions[name]?.exits ?? []).length,
    })).filter(({ name }) => sourceRegions[name]));
    if (refusal) throw new Error(refusal);

    // exitSidesByExit lets a child resolve its entrance tile from its
    // parent's exit position — populated as we go through phase 2 in
    // BFS-placement order, so parents always realise before children.
    // Carried onto the layout at the end so ③ (teleporters + back-exits) reads it.
    const exitSidesByExit = new Map(); // "name:exit_id" -> {side, tile_position}

    let index = 0;
    // Per-substrate running count, in placement order: a zone source whose
    // regions are content (jta, noiz2sa) takes its Nth zone for its Nth region.
    const zoneOrdinals = {};

    for (const { name, cell, parent } of placementOrder) {
        const sourceRegion = sourceRegions[name];
        if (!sourceRegion) continue;
        const size = uniformSize;

        // Entrance + forward-exit + location specs (shared with the Edit-▸
        // contract builder). exitSidesByExit is the in-progress BFS map — the
        // parent's entry exists by now, so the child's entrance resolves.
        const { entrances, exitSpecs, locationSpecs } = buildTopDownRegionSpec(
            layout, name, exitSidesByExit,
        );

        // Substrate + sub-seed were resolved per region in ①; ② just reads them
        // (editing layout.substrateByRegion + re-running ② is the substrate-edit
        // path). A fresh rng per region keeps regions geometrically independent.
        const substrateId = substrateByRegion[name] ?? DEFAULT_SUBSTRATE_ID;
        const regionRng = createRng(subSeedByRegion[name] ?? deriveRegionSeed(layoutSeed, name));
        // Biome resolution mirrors substrate dispatch: per-region from
        // input wins, otherwise inherit from rules.json source region
        // (which the top-down driver may stamp), otherwise null →
        // substrate default. v1 callers don't supply biome; that's a
        // future commit.
        const regionBiome = biomeByRegion?.[name] ?? sourceRegion?.biome ?? null;

        // Progress event (mirrors realiseOneSphereNode): emit BEFORE the heavy
        // generateRegion so the indicator names the region being built. Consumes
        // no rng, so byte-identity is preserved.
        yield {
            type: 'region',
            index,
            total,
            region_id: name,
            substrate: substrateId,
            placements: locationSpecs.length,
        };
        index += 1;

        // Unified region build (procedural or zone). The helper realises
        // the exit/location access rules onto substrate geometry, sets
        // global_name from the AP-canonical source ids, applies the
        // hazard module (maze only), and returns the region descriptor.
        // ⛓ REGION INTRODUCED ITEMS (slice 2b): what stands at every OTHER region realised so far. A re-roll or a
        // substrate edit replays the recording from a fresh ① (`topDownSteps.js`), so this pass sees exactly the
        // regions before this one in placement order — determined by config + seed + edits, never a hidden record.
        const introduced = introducedFromGrid(grid, name);
        const { value: region, used: freeUsed } = collectUsedFreeItems(() => generateRegion({
            substrate: substrateId,
            region_id: name,
            size,
            entrances,
            exits: exitSpecs,
            locations: locationSpecs,
            introduced,
            itemLib,
            obstacleLib,
            rng: regionRng,
            params: regionParams,
            biome: regionBiome,
            consumableTileOpts,
            useSourceLocationName: true,
            stampEntrance: true,
            freeItems,
            zoneOrdinal: (zoneOrdinals[substrateId] = (zoneOrdinals[substrateId] ?? -1) + 1),
        }));
        for (const item of freeUsed) if (!stats.freeItemsUsed.includes(item)) stats.freeItemsUsed.push(item);

        for (const placed of region.exits_placed) {
            exitSidesByExit.set(`${name}:${placed.exit_id}`, {
                side: placed.side,
                tile_position: placed.tile_position,
            });
        }

        // Mutate the stub in place — Grid doesn't have a replaceRegion
        // method and placeRegion would throw on the second call.
        const stub = grid.getRegion(cell);
        Object.assign(stub, {
            substrate: region.substrate,
            playable_payload: region.playable_payload,
            // Structural exit table + entrance now ride the descriptor
            // (Phase 4c), so they must be copied onto the grid stub
            // alongside the payload — the stub is what stitchGrid /
            // back-exit / linkReverseExits / entrance-align mutate through
            // getRegionExits / getRegionEntrance.
            exits: region.exits,
            entrance: region.entrance,
            extracted_rules: region.extracted_rules,
            placed_items: region.placed_items,
            placed_obstacles: [],
            placed_logic_gates: region.placed_logic_gates,
            exits_placed: region.exits_placed,
            render_hint: region.render_hint,
            sidecar_filename: region.sidecar_filename,
            biome: region.biome,
            grow_telemetry: region.grow_telemetry,
        });
        // ⛓ THE INTRODUCTIONS REPORT — the source's own items are the driver's, never the room's introductions.
        noteRegionIntroduction(stub, regionParams, {
            driverItems: locationSpecs.map((l) => l.item).filter((i) => i != null),
        });

        stats.regionsBuilt += 1;
    }

    // Carry the per-exit side/tile map onto the layout so ③ (teleporters +
    // back-exits + entrance resolution) can read it.
    layout.exitSidesByExit = exitSidesByExit;
}

// ----- ③ Finalize: stitch teleporters, add synthetic back-exits, finalize +
// wall off exits, resolve entrances, and (if a sphere log was supplied) attribute
// waves into a compact sphere_tree + sphere_plan. All rng-free.
export function finalizeTopDown(layout) {
    const {
        grid, startCell, placementOrder, cellsByName, teleporterEdges,
        sourceRegions, stats, exitSidesByExit, assumeBidirectional,
        playerId, seed, logEntries,
    } = layout;

    // ----- Phase 3: teleporters and back-exits -----
    // Setting teleporter mappings was waiting on the substrate-assigned
    // sides from phase 2 (an edge whose exit got no side is not placed); the
    // mapping itself is keyed by the exit id. Reset the per-run counter
    // so re-running ③ (after a re-roll / layout edit re-realises ②) re-derives
    // it rather than accumulating; the back-exit add below is already guarded
    // against duplication, and setTeleporter overwrites, so ③ is idempotent.
    stats.teleportersPlaced = 0;
    for (const tele of teleporterEdges) {
        const fromCell = cellsByName.get(tele.from_name);
        const exitInfo = exitSidesByExit.get(`${tele.from_name}:${tele.exit_id}`);
        // ⛓ EDITOR v3 E2a — LEFT: a single exit LOOKUP BY NAME. `rulesGraph`
        //   exports no `exitOf(doc, region, exitName)` and this slice may not
        //   add one to it; the document read above it is `regionsOf`'s.
        const targetName = sourceRegions[tele.from_name]?.exits?.find(
            (e) => e.name === tele.exit_id,
        )?.connected_region;
        const targetCell = targetName ? cellsByName.get(targetName) : null;
        if (fromCell && exitInfo && targetCell) {
            grid.setTeleporter(fromCell, tele.exit_id, targetCell);
            stats.teleportersPlaced += 1;
        }
    }

    if (assumeBidirectional) {
        // Add a back-exit on each non-start region pointing to its
        // BFS parent. Mirrors the grid-growth driver's pattern in §2.
        for (const { name, cell, parent } of placementOrder) {
            if (!parent) continue;
            const region = grid.getRegion(cell);
            if (!region?.playable_payload) continue;
            const parentRegion = grid.getRegion(cellsByName.get(parent.name));
            const parentExit = exitSidesByExit.get(`${parent.name}:${parent.exit_id}`);
            if (!parentRegion || !parentExit) continue;
            const entranceTile = getRegionEntrance(region);
            const entranceSide = OPPOSITE_SIDE[parentExit.side];
            // Back-exit pointing at the BFS parent — skipped when the source
            // already declared a reverse route pointing at the parent (under
            // any name). Shared with grid-growth/sphere — see insertBackExit.
            insertBackExit(grid, {
                region,
                parentRegion,
                backExitId: parent.name,
                entranceTile,
                entranceSide,
                targetRegion: parent.name,
                targetExitId: parent.exit_id,
                isTeleporter: false,
                skipIfReverseExists: true,
            });
        }
    }

    // ----- Phase 4: finalize + clean up -----
    // grid-growth's stitchGrid resolves target_region from grid
    // adjacency (one exit per cell per side). Top-down has many exits
    // per side with distinct sources-of-truth targets, so adjacency-
    // based resolution would collapse them onto whatever single region
    // sits on that neighbor cell. Use a per-exit finalizer instead:
    // the source's connected_region already rode through Phase 2 onto
    // the substrate's exit objects; here we just confirm the target
    // got placed, set isTeleporter from cell adjacency, and null out
    // dangling exits so wallOffUnusedExits can drop them.
    finalizeTopDownExits(grid, cellsByName);
    wallOffUnusedExits(grid);

    // ----- Phase 5: per-exit entrance resolution -----
    // Each exit A.X with target B should know its counterpart B.Y
    // (where Y.target = A) so the maze panel can spawn the player on
    // Y's tile when crossing A.X. Without this link, all arrivals
    // fall back to world.entrance — which is the BFS-parent-mirrored
    // tile, not the matching reverse exit. Bidirectional source
    // rules.json (Adventure et al.) always supplies these reverses;
    // the §2 synthetic back-exit phase above only fires when the
    // source DOESN'T declare one, and that path already linked
    // targetExitId itself.
    linkReverseExits(grid);
    // For non-start regions, align world.entrance with the BFS-
    // parent's matching reverse-exit tile so the rendered green
    // border doesn't sit on a meaningless leftover tile (the §1
    // mirror-from-parent's-exit-position landing). The substrate's
    // BFS already finished placement, so changing world.entrance now
    // is just bookkeeping for the renderer + initial-spawn fallback.
    for (const { name, cell, parent } of placementOrder) {
        if (!parent) continue;
        const region = grid.getRegion(cell);
        const exits = getRegionExits(region);
        if (!exits) continue;
        // ⛓ G0: a SIDES-only region has no entrance tile to align.
        if (!carriesExitTiles(region.substrate)) continue;
        for (const e of exits.values()) {
            if (e.targetRegion === parent.name) {
                setRegionEntrance(region, { x: e.x, y: e.y });
                break;
            }
        }
    }

    // ----- Phase 5b: locks on the back-exits, and a way back for every other entrance (`waysBack.js`) -----
    if (assumeBidirectional && layout.waysBack !== false) {
        const placed = new Map(placementOrder
            .map(({ name, cell }) => [name, grid.getRegion(cell)])
            .filter(([, region]) => region?.playable_payload));
        for (const region of placed.values()) {
            // An envelope saved and loaded holds the exits twice; the region's are the ones that count (`buildPresetSidecars`).
            if (carriesExitTiles(region.substrate)) region.playable_payload.exits = getRegionExits(region);
        }
        stats.waysBack = addWaysBack({
            start: layout.menuName ?? layout.actualStartName,
            sourceRegions,
            regions: placed,
            exitsOf: getRegionExits,
            entranceOf: getRegionEntrance,
            link: (region, exit) => {
                const to = placed.get(exit.targetRegion).cell;
                exit.isTeleporter = !linkIsAdjacentOnSide(grid, region.cell, exit.side, to);
                if (exit.isTeleporter) grid.setTeleporter(region.cell, exit.exit_id, to);
            },
            hooksOf: (region) => {
                const entry = substrateRegistry.get(region.substrate);
                const lockExit = carriesExitTiles(region.substrate) ? entry?.lockExit : undefined;
                return {
                    lockExit,
                    addFreeRow: entry?.addFreeRow,
                    hazardsBlock: entry?.hazardsBlock,
                    takesExit: !!lockExit || (roundTripRulesOf(entry) === ROUND_TRIP_RULES.AUTHORED
                        && !carriesExitTiles(region.substrate) && !realisesThroughZonePath(region.substrate)),
                };
            },
        });
    }

    if (!stats.stopReason) {
        stats.stopReason = stats.regionsBuilt === stats.regionsTotal
            ? 'all_placed'
            : 'partial_layout';
    }

    // ----- Phase 6 (optional): sphere-growth metadata from a sphere log -----
    // When the caller supplies an authoritative sphere log (or the source
    // rules.json embeds one), attribute a wave to every placed region and
    // emit a compact sphere_tree + sphere_plan so the enriched output loads
    // in sphere-growth mode / the APWorld Editor. The log is the primary
    // source of truth — NOT the JS forward simulator, whose fidelity on
    // arbitrary non-procgen worlds is unverified (it under-reaches event-
    // heavy worlds badly). See sphere-growth-apworld-integration.md §3.
    let sphereTree = null;
    let spherePlan = null;
    let attributionWarnings = [];
    // logEntries resolved in ① (opt or embedded on the source rules.json).
    if (logEntries && logEntries.length > 0) {
        const attributed = buildTopDownSphereMetadata({
            placementOrder, cellsByName, teleporterEdges, grid,
            entries: logEntries, playerId, menuName: layout.menuName,
        });
        sphereTree = attributed.sphereTree;
        spherePlan = { seed, ...attributed.spherePlan };
        attributionWarnings = attributed.warnings;
    }

    const { menuRegion, menuWarnings } = sourceMenuRegion(layout);
    return {
        grid, startCell, stats, sphereTree, spherePlan, attributionWarnings,
        menuRegion, menuWarnings,
    };
}

/**
 * ⛓⛓ B1 — **THE ONE ITEM-DEF BACKFILL** (`buildRulesJson`'s starting items and
 * its rule items). Define, in `items` (one player's; mutated), every name of
 * `names` it lacks and `sourceItems` defines: the source's def VERBATIM,
 * appended in `names` order — its id moved only when another def of `items`
 * (present, or backfilled here) already holds it, to the lowest id ≥
 * ITEM_ID_BASE no def holds or keeps (the verbatim ids are reserved first); a
 * null id (an event) stays null. It writes no pool count and no placement.
 *
 * @param {object} items        one player's `items` map
 * @param {string[]} names      the names to define, in order
 * @param {object|null} sourceItems  name → def
 */
export function backfillItemDefs(items, names, sourceItems) {
    if (!sourceItems) return;
    const held = new Set(Object.values(items).map((d) => d?.id).filter((id) => id != null));
    // once per name — a starting list is a multiset (`set-starting-count` repeats one)
    const adds = [...new Set(names)].filter((n) => !Object.hasOwn(items, n) && sourceItems[n] != null)
        .map((n) => [n, sourceItems[n]]);
    // ids the verbatim backfills keep are reserved before any colliding one moves
    const reserved = new Set(held);
    for (const [, def] of adds) if (def.id != null && !held.has(def.id)) reserved.add(def.id);
    let next = ITEM_ID_BASE;
    for (const [name, def] of adds) {
        if (def.id == null || !held.has(def.id)) {
            items[name] = def;
            if (def.id != null) held.add(def.id);
            continue;
        }
        while (reserved.has(next)) next += 1;
        reserved.add(next);
        held.add(next);
        items[name] = { ...def, id: next };
    }
}

/**
 * ⛓⛓ B1 — the compile's `ruleItemWarnings`: one sentence per item name a rule
 * of the compiled document names that `items[p]` still does not define after
 * `buildRulesJson`'s backfill (the source did not define it either), naming its
 * FIRST reference. `[]` when every referenced item is defined.
 *
 * @param {object} rulesJson  a compiled document
 * @param {string} [playerId]
 * @returns {string[]}
 */
export function ruleItemWarnings(rulesJson, playerId = '1') {
    return undefinedRuleItems(rulesJson, String(playerId)).map((ref) => {
        const where = ref.completion ? 'the completion condition'
            : ref.exitName !== undefined ? `exit "${ref.exitName}" in "${ref.regionName}"`
                : `location "${ref.locationName}"${ref.fieldName ? `'s ${ref.fieldName}` : ''} in "${ref.regionName}"`;
        return `Rule item "${ref.name}" (named by ${where}) is defined nowhere: `
            + 'no placed location holds it and the source does not define it';
    });
}

/**
 * ⛓⛓ M1 (R8) — **THE SOURCE MENU THE COMPILE KEEPS.** The Menu `layoutTopDown`
 * stripped (`layout.menuName`), as `buildRulesJson`'s `menuRegion`: its exits
 * whose target the grid placed (name, `connected_region`, `access_rule`
 * verbatim, Menu-exit order) and its locations verbatim. A Menu exit whose
 * target was NOT placed is dropped — the document must not gain a dangling exit —
 * and named in `menuWarnings`. `{menuRegion: null, menuWarnings: []}` when the
 * layout stripped no Menu.
 */
function sourceMenuRegion(layout) {
    const { menuName, sourceRegions, cellsByName } = layout;
    const source = menuName ? sourceRegions?.[menuName] : null;
    if (!source) return { menuRegion: null, menuWarnings: [] };
    const exits = [];
    const menuWarnings = [];
    for (const e of source.exits ?? []) {
        const target = e?.connected_region;
        if (target === menuName || (target && cellsByName.has(target))) {
            exits.push({ name: e.name, connected_region: target, access_rule: e.access_rule ?? null });
        } else {
            menuWarnings.push(`Menu exit "${e?.name}" → "${target}" dropped: its target was not placed`);
        }
    }
    return {
        menuRegion: { name: menuName, exits, locations: source.locations ?? [] },
        menuWarnings,
    };
}

/**
 * Read an authoritative sphere log (the array of JSONL entries written by
 * exporter/sphere_logger.py) into a region→wave map and a sphere_plan.
 *
 * Convention (matches computeItemSpheres): a fractional sphere_index "N.M"
 * buckets items into plan sphere N+1; a region first listed in
 * new_accessible_regions at "N.M" gets wave N+1; the integer "0" baseline
 * (regions reachable with only the starting items) is wave 0. The integer
 * and fractional indexing agree on wave (integer line "N" → wave N, which
 * equals the fractional "(N-1).M" → wave N for the same batch boundary),
 * so a region's wave is the same whichever line first reveals it. Items
 * are bucketed from the fractional lines only (per-item granularity).
 *
 * Returns { regionWave: Map<name, wave>, spherePlan: { spheres:
 * [{ sphere, items }] } }.
 */
export function sphereLogToWavesAndPlan(entries, { playerId = '1' } = {}) {
    const regionWave = new Map();
    const itemBuckets = new Map(); // sphere number → [item, ...]
    for (const e of entries ?? []) {
        if (e?.type !== 'state_update') continue;
        const si = String(e.sphere_index);
        const fractional = si.includes('.');
        const wave = fractional ? parseInt(si.split('.')[0], 10) + 1 : parseInt(si, 10);
        if (Number.isNaN(wave)) continue;
        const pd = e.player_data?.[playerId];
        if (!pd) continue;
        for (const r of pd.new_accessible_regions ?? []) {
            if (!regionWave.has(r)) regionWave.set(r, wave);
        }
        if (fractional) {
            const base = pd.new_inventory_details?.base_items ?? {};
            if (!itemBuckets.has(wave)) itemBuckets.set(wave, []);
            for (const [name, count] of Object.entries(base)) {
                for (let i = 0; i < count; i++) itemBuckets.get(wave).push(name);
            }
        }
    }
    const spheres = [...itemBuckets.keys()].sort((a, b) => a - b)
        .map((sphere) => ({ sphere, items: itemBuckets.get(sphere) }));
    return { regionWave, spherePlan: { spheres } };
}

/**
 * Attribute a wave + topology onto the regions top-down already placed,
 * from an authoritative sphere log, and emit a compact sphere_tree +
 * sphere_plan (the shape compactSphereTree / rebuildEnvelopeFromRulesJson
 * consume). Best-effort: a placed region missing from the log gets an
 * inferred wave (parent.wave + 1) + a warning; a log region top-down never
 * placed is reported too.
 *
 * Gates are intentionally EMPTY. The accurate accessibility logic rides
 * each exit's access_rule (top-down lowers the source rule verbatim); a
 * single-item gate would be lossy (wave and the edge rule diverge on real
 * worlds — e.g. a region reachable a sphere late through an earlier-gated
 * edge), and `gate` is consumed ONLY by sphere-growth's append-a-sphere
 * step (§6), which v1 view/inspect does not run. usedSides IS derived (so
 * a future append finds free sides); `region_id` is carried (top-down
 * keeps source region names, so it is NOT regionIdForCell(cell)).
 */
function buildTopDownSphereMetadata({
    placementOrder, cellsByName, teleporterEdges, grid, entries, playerId = '1',
    menuName = null,
}) {
    const warnings = [];
    const { regionWave, spherePlan } = sphereLogToWavesAndPlan(entries, { playerId });

    const nameToIndex = new Map();
    placementOrder.forEach((p, i) => nameToIndex.set(p.name, i));
    const teleSet = new Set(teleporterEdges.map((t) => `${t.from_name}|${t.exit_id}`));

    // Realised side on the parent toward this child (the exit's grid side);
    // falls back to the cardinal of the cell delta for teleporters / cases
    // where the parent exit didn't resolve a side.
    const sideToChild = (parentName, childName) => {
        const pcell = cellsByName.get(parentName);
        const pregion = pcell ? grid.getRegion(pcell) : null;
        const pexits = pregion ? getRegionExits(pregion) : null;
        if (pexits) {
            for (const e of pexits.values()) {
                if (e.targetRegion === childName && e.side) return e.side;
            }
        }
        const ccell = cellsByName.get(childName);
        if (pcell && ccell) {
            const dx = ccell.gx - pcell.gx;
            const dy = ccell.gy - pcell.gy;
            if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? SIDE_E : SIDE_W;
            return dy >= 0 ? SIDE_S : SIDE_N;
        }
        return null;
    };

    const nodes = [];
    const substrateCounts = {};
    for (let i = 0; i < placementOrder.length; i++) {
        const p = placementOrder[i];
        const region = grid.getRegion(p.cell);
        const substrate = region?.substrate ?? DEFAULT_SUBSTRATE_ID;
        substrateCounts[substrate] = (substrateCounts[substrate] || 0) + 1;
        const parent = p.parent ? (nameToIndex.get(p.parent.name) ?? null) : null;
        const isTeleporter = !!(p.parent
            && teleSet.has(`${p.parent.name}|${p.parent.exit_id}`));
        const side = (p.parent && parent != null) ? sideToChild(p.parent.name, p.name) : null;

        let wave = regionWave.get(p.name);
        if (wave == null) {
            const inferred = parent != null ? (nodes[parent]?.wave ?? 0) + 1 : 0;
            warnings.push(`region "${p.name}" absent from sphere log — wave inferred as ${inferred}`);
            wave = inferred;
        }
        nodes.push({
            index: i,
            wave,
            parent,
            side,
            cell: p.cell ? { gx: p.cell.gx, gy: p.cell.gy } : null,
            region_id: p.name,
            isTeleporter,
            substrate,
            gate: [],
            gateCounts: {},
            usedSides: [],
            childGates: [],
            isFiller: false,
        });
    }

    // Coherent usedSides: a host consumes the side toward each child; the
    // child consumes the opposite side (its back-toward-parent).
    const used = nodes.map(() => new Set());
    for (const n of nodes) {
        if (n.parent == null || !n.side) continue;
        used[n.parent].add(n.side);
        used[n.index].add(OPPOSITE_SIDE[n.side]);
    }
    nodes.forEach((n, i) => { n.usedSides = [...used[i]]; });

    // Completeness: log regions top-down never placed (the STRIPPED start —
    // `menuName`, a pure hub whatever its name — is not placed by design; the
    // compile re-emits it).
    const placedNames = new Set(placementOrder.map((p) => p.name));
    for (const name of regionWave.keys()) {
        if (name === menuName) continue;
        if (!placedNames.has(name)) {
            warnings.push(`sphere log region "${name}" was not placed by top-down`);
        }
    }

    return {
        sphereTree: { nodes, substrateCounts, quotaFallbacks: 0 },
        spherePlan,
        warnings,
    };
}

// Walk every exit in every region and set targetExitId to the
// matching reverse exit (the exit in the destination region that
// points back to this one). Idempotent: skips exits that already
// have targetExitId set (e.g. synthetic back-exits added by the
// bidirectional phase). When a destination has multiple exits back
// to this region (rare; AP source rules.json normally pairs them
// 1:1), the first match wins.
function linkReverseExits(grid) {
    const regionByName = new Map();
    for (const r of grid.allRegions()) regionByName.set(r.region_id, r);
    for (const region of grid.allRegions()) {
        const exits = getRegionExits(region);
        if (!exits) continue;
        for (const exit of exits.values()) {
            if (exit.targetExitId) continue;
            if (!exit.targetRegion) continue;
            const target = regionByName.get(exit.targetRegion);
            const targetExits = getRegionExits(target);
            if (!targetExits) continue;
            for (const reverse of targetExits.values()) {
                if (reverse.targetRegion === region.region_id) {
                    exit.targetExitId = reverse.exit_id;
                    break;
                }
            }
        }
    }
}

// --- Stage-4 full compile ---
//
// Run compileRegion across every built region in the grid and stitch
// the results into the pieces of rules.json. Returns the substructures
// a caller (UI, test) can plug into makeRulesJsonScaffold:
//   - regions:              rules.json["regions"]["1"]-ready dict
//   - items:                rules.json["items"]["1"]-ready dict
//   - itempool_counts:      rules.json["itempool_counts"]["1"]
//   - canonical_placements: rules.json["canonical_placements"]["1"]
//   - start_region_name:    name of the start region for start_regions
//
// Location names are region-scoped (region__location_id) to stay
// globally unique. Numeric location ids start at LOCATION_ID_BASE and
// increment in deterministic region-iteration order.

// ⛓ From procgenCore/apIdNamespaces.js — the one register (§15 D11). ⛔ The
// ALLOCATION stays a running counter in region-iteration order: 29 preset
// byte-identity dumps encode that order, so this row takes the BASE and nothing
// else from the table.
const PIPELINE_NAMESPACE = namespaceNamed('procgen-pipeline');
const LOCATION_ID_BASE = PIPELINE_NAMESPACE.locationBase;
const ITEM_ID_BASE = PIPELINE_NAMESPACE.itemBase;

export function compileRegionGraph(grid, opts = {}) {
    const {
        obstacleLib = DEFAULT_OBSTACLES,
        // Merge the region-library slot filler classification so a library
        // world's item pool balances 1:1 with its locations (a slot with no
        // engine-assigned item carries LIBRARY_SLOT_FILLER_ITEM; without a
        // 'filler' classification it would default to 'progression').
        itemLib: rawItemLib = DEFAULT_ITEMS,
        startCell,
        playerId = 1,
        // Item names whose canonical placement must ALWAYS hold — the
        // compiled location gets `pinned: true`, which world_generator
        // turns into place_locked_item on every seed (so even multiworld
        // fill keeps the item there). Used for the bounce start-stack arrow.
        // ⚖ `pinned`, not `locked`: `locked` keeps Archipelago's meaning (the
        // item was locked at generation), so a source's `locked` is carried
        // verbatim and never pins (topdown-locked-items R1).
        pinnedItems = [],
        // ⛓ M1 (R8) — the SOURCE Menu a top-down layout stripped
        // (`finalizeTopDown`'s `menuRegion`: `{name, exits, locations}`, its
        // exits already filtered to placed targets). Compiled AFTER the grid, so
        // every grid location and item keeps the id it had. null = none (every
        // other driver; `buildRulesJson` then writes its synthetic Menu).
        menuRegion = null,
        // The SOURCE world's item defs (name → def; top-down's `source.items[p]`).
        // An item the source defines carries the source's `groups` and
        // `classification` VERBATIM; an item it does not (every synthetic library
        // item) gets `['Everything']` and the item library's classification.
        sourceItems = null,
        // The SOURCE world's locations (name → location; `sourceLocationsOf`).
        // A source EVENT location (`id: null`, or `event: true`) compiles as one: no
        // numeric id, its `locked`/`event` flags and its placed item's fields
        // kept, and no canonical placement (the source writes none).
        sourceLocations = null,
    } = opts;
    const itemLib = { [LIBRARY_SLOT_FILLER_ITEM]: { classification: 'filler' }, ...rawItemLib };
    const pinnedItemSet = new Set(pinnedItems);
    const numericPlayerId = Number.isFinite(Number(playerId)) ? Number(playerId) : 1;

    if (!startCell) throw new Error('compileRegionGraph: startCell required');
    const startRegion = grid.getRegion(startCell);
    if (!startRegion) throw new Error('compileRegionGraph: startCell has no region');

    const regions = {};
    const items = {};
    const itempool_counts = {};
    const canonical_placements = {};
    let nextLocationId = LOCATION_ID_BASE;
    let nextItemId = ITEM_ID_BASE;

    // Iterate regions in deterministic order so assigned location ids
    // don't jitter across runs.
    const orderedRegions = [...grid.allRegions()].sort((a, b) => {
        if (a.cell.gy !== b.cell.gy) return a.cell.gy - b.cell.gy;
        return a.cell.gx - b.cell.gx;
    });

    for (const region of orderedRegions) {
        // Two channels carry per-region obstacle defs the base library
        // lacks, both needed so compileObstacle doesn't throw on an
        // undefined id:
        //   - playable_payload.obstacleLib: top-down's placeFromRules /
        //     maze's per-instance logic_gate entries (serialized into the
        //     maze sidecar).
        //   - region.obstacle_defs: zone substrates' emitted obstacle defs
        //     (Phase 3 — physics gaps + authored logic gates). A
        //     region-level field, so it never reaches the serialized
        //     payload (keeping zone sidecars byte-identical).
        const localLib = region.playable_payload?.obstacleLib;
        const regionDefs = region.obstacle_defs;
        const mergedLib = (localLib || regionDefs)
            ? { ...obstacleLib, ...regionDefs, ...localLib }
            : obstacleLib;
        const compiled = compileRegion(region.extracted_rules, { obstacleLib: mergedLib });

        // ⛓ `makeExit` (shared/rulesJsonBuilder) instead of a fourth inline twin.
        // Byte-identical here: `compileAccessRule` never returns null, so
        // makeExit's null→True_ rewrite cannot fire.
        const regionExits = compiled.exits.map((e) => makeExit(e.id, e.target_region, e.rule));

        const regionLocations = compiled.locations.map((loc) => compileLocation(
            loc.global_name ?? makeLocationName(compiled.region_name, loc.id, loc.position),
            loc.item,
            loc.rule,
        ));

        regions[compiled.region_name] = {
            name: compiled.region_name,
            exits: regionExits,
            locations: regionLocations,
        };
    }

    // ⛓ M1 — the source Menu: its exits and rules verbatim (makeExit's null→True_,
    // as for any exit) and its locations through the SAME `compileLocation` a grid
    // location takes, so its items join `items`, `itempool_counts` and
    // `canonical_placements` exactly as a grid region's do.
    const menu = menuRegion ? {
        name: menuRegion.name,
        exits: (menuRegion.exits ?? []).map((e) => makeExit(e.name, e.connected_region, e.access_rule)),
        locations: (menuRegion.locations ?? []).map((loc) => compileLocation(
            loc.name,
            (typeof loc.item === 'string' ? loc.item : loc.item?.name) ?? null,
            loc.access_rule || makeTrueRule(),
        )),
    } : null;

    return {
        regions,
        items,
        itempool_counts,
        canonical_placements,
        start_region_name: startRegion.region_id,
        menu_region: menu,
    };

    // One compiled location: a fresh numeric id; its item (when any) registered,
    // pooled and canonically placed. Shared by the grid's regions and the Menu.
    // A source location's `locked: true` (Archipelago's: placed locked at the
    // source's generation, e.g. ALTTP's per-seed dungeon pre-fill) is carried;
    // world_generator reads it as a canonical placement, never as a pin.
    // ⛓ A source EVENT location (`id: null` or `event: true`) keeps the source's shape instead:
    // `compileEventLocation`.
    function compileLocation(globalName, item, rule) {
        const sourceLoc = sourceLocations?.[globalName];
        if (sourceLoc && (sourceLoc.id === null || sourceLoc.event === true)) return compileEventLocation(sourceLoc, globalName, item, rule);
        const numericId = nextLocationId++;
        let itemPlacement = null;
        if (item) {
            // Register the item and tally the canonical placement.
            // Its groups are the source def's, verbatim, when the source
            // defines it; otherwise "Everything" by convention (matches the
            // synthetic item_groups["1"] = ["Everything"]).
            // First occurrence mints a numeric id that persists for
            // the item's lifetime in this compile.
            const classification = itemClassification(item);
            if (!items[item] && isIdlessSourceItem(item)) {
                registerSourceItemDef(item);
            } else if (!items[item]) {
                const sourceGroups = sourceItems?.[item]?.groups;
                items[item] = {
                    name: item,
                    id: nextItemId++,
                    classification,
                    groups: Array.isArray(sourceGroups) ? [...sourceGroups] : ['Everything'],
                };
            }
            itempool_counts[item] = (itempool_counts[item] || 0) + 1;
            canonical_placements[globalName] = item;

            // Shape per rules.schema.json $defs/itemPlacement — what
            // stateManager's checkLocation reads to add the item to
            // inventory at runtime. canonical_placements alone isn't
            // enough; stateManager looks at location.item directly.
            // ⛓ The source's placed item, when the source places this item at
            // this location: its `advancement` and `type` VERBATIM (the exporter's
            // `Item.advancement` — true for every progression flavour — and the
            // game's own item type).
            const sourcePlaced = sourceLocations?.[globalName]?.item;
            itemPlacement = {
                name: item,
                player: numericPlayerId,
                ...(sourcePlaced?.name === item
                    ? { advancement: sourcePlaced.advancement, type: sourcePlaced.type }
                    : { advancement: isProgressionClassification(classification), type: classification }),
            };
        }
        return {
            name: globalName,
            id: numericId,
            access_rule: rule,
            ...(itemPlacement ? { item: itemPlacement } : {}),
            ...(sourceLoc?.locked === true ? { locked: true } : {}),
            ...(itemPlacement && pinnedItemSet.has(item)
                ? { pinned: true } : {}),
        };
    }

    // An item's classification: the source def's VERBATIM when the source
    // defines one (ALTTP's `filler` Bombs stay filler); otherwise the item
    // library's, else `'progression'` (every synthetic library item).
    function itemClassification(item) {
        const sourceClassification = sourceItems?.[item]?.classification;
        if (typeof sourceClassification === 'string') return sourceClassification;
        return itemLib[item]?.classification ?? 'progression';
    }

    // AP's `Item.advancement` is `ItemClassification.progression in
    // classification`: TRUE for every progression flavour
    // (`progression_skip_balancing` — omsi's Supply Steps —, `…_deprioritized`,
    // a combined `progression|useful`), not only the bare `'progression'`.
    function isProgressionClassification(c) {
        return typeof c === 'string' && c.split('|').some((flag) => flag.trim().startsWith('progression'));
    }

    // A source item the source gave NO numeric id — an event (`id: null`) or an
    // item whose id is not a number (ALTTP's crystals and pendants export SRAM
    // data, a list, which world_generator reads as an event too).
    function isIdlessSourceItem(item) {
        const def = sourceItems?.[item];
        return def != null && (def.id === null || Array.isArray(def.id) || def.event === true);
    }

    // Such an item's def is the source's, VERBATIM (id, event, type, groups —
    // the backfill's rule); it takes no number from the compiled pool's run.
    function registerSourceItemDef(item) {
        items[item] = { ...sourceItems[item] };
    }

    // ⛓ A source EVENT location, marked as the source marks it: `id: null`, its
    // placed item's `advancement` and `type` (`'Event'`, ALTTP's `'Crystal'`),
    // and its `locked` / `event` flags VERBATIM; the name, the access rule and
    // the item are the compiled ones. Its item is pooled as the source pools
    // it (`itempool_counts`), registered (an id-less one verbatim), and given NO
    // canonical placement — the source writes none for an event.
    function compileEventLocation(sourceLoc, globalName, item, rule) {
        if (item && !items[item]) {
            if (isIdlessSourceItem(item)) {
                registerSourceItemDef(item);
            } else {
                const sourceGroups = sourceItems?.[item]?.groups;
                items[item] = {
                    name: item,
                    id: nextItemId++,
                    classification: itemClassification(item),
                    groups: Array.isArray(sourceGroups) ? [...sourceGroups] : ['Everything'],
                };
            }
        }
        if (item) itempool_counts[item] = (itempool_counts[item] || 0) + 1;
        return {
            name: globalName,
            id: null,
            access_rule: rule,
            ...(item ? {
                item: {
                    name: item,
                    player: numericPlayerId,
                    advancement: sourceLoc.item?.advancement ?? true,
                    type: sourceLoc.item?.type ?? 'Event',
                },
            } : {}),
            ...(Object.hasOwn(sourceLoc, 'locked') ? { locked: sourceLoc.locked } : {}),
            ...(Object.hasOwn(sourceLoc, 'event') ? { event: sourceLoc.event } : {}),
        };
    }
}

/**
 * ⛓ name → location over a source rules.json's regions for one player (through
 * the ONE region reader) — `compileRegionGraph`'s `sourceLocations`.
 */
export function sourceLocationsOf(rulesJson, playerId = '1') {
    const out = {};
    for (const region of Object.values(regionsOf(rulesJson, String(playerId)))) {
        for (const loc of region?.locations ?? []) {
            if (loc?.name != null && !Object.hasOwn(out, loc.name)) out[loc.name] = loc;
        }
    }
    return out;
}

// ScenarioPool now lives in shared/procgen/scenarioPool.js — it is
// re-exported near the top of this file so existing import paths
// continue to work.

// --- Full rules.json assembly ---
//
// buildRulesJson composes:
//   - makeRulesJsonScaffold (the Archipelago-required top-level shape)
//   - compileRegionGraph output (regions, items, canonical_placements,
//     itempool_counts — plugged into the scaffold's per-player slots)
//   - preset_sidecars — per-region playable payloads, serialized into
//     JSON-safe shapes (docs/json/developer/procgen/architecture.md
//     §"rules.json extensions").
//
// Output: a single JSON-serialisable object the frontend can write to
// disk as rules.json. world_generator preserves preset_sidecars into
// the generated package and the exporter re-injects it, so the field
// survives the full multiworld round-trip (architecture.md §"The
// Python round-trip").

// --- Shuffled-spiral layout driver ---
//
// Alternative to growMaze. Auto-sizes a grid that fits sum(quotas)
// regions, places one region per cell in a clockwise square spiral
// starting east of the center, and wires every cell to its
// in-bounds neighbors with always-accessible exits. Substrates are
// shuffled across the spiral sequence (substrate quotas determine
// multiplicity); within each substrate, regions are emitted in
// substrate-native order so a zone-based substrate like JtA sees
// zone 0, 1, 2, ... in spiral order regardless of where its slots
// land in the shuffle.
//
// v1 scope:
//   - 4-way always-accessible exits per cell
//   - no items / obstacles for zone-based substrates (procedural
//     substrates still draw from the pool via buildSubstrateRegion)
//   - clockwise spiral, east first step (not configurable yet)
//   - no difficulty progression for procedural substrates

/**
 * Generator: yields cells in a clockwise square spiral starting at
 * `start` and stepping `firstStep` first. Coords can go negative;
 * call sites that need a finite slice should offset by min(gx)/min(gy).
 *
 * Step counts follow the classic outward-spiral pattern 1,1,2,2,3,3,
 * ... — one leg in the current direction, then a 90° CW turn, repeat.
 */
export function* spiralCells(start = { gx: 0, gy: 0 }, firstStep = 'E') {
    const DIRS = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] };
    const TURN_CW = { E: 'S', S: 'W', W: 'N', N: 'E' };
    if (!DIRS[firstStep]) {
        throw new Error(`spiralCells: invalid firstStep '${firstStep}'`);
    }
    let cell = { gx: start.gx, gy: start.gy };
    yield cell;
    let dir = firstStep;
    let stepCount = 1;
    while (true) {
        for (let leg = 0; leg < 2; leg++) {
            const [dx, dy] = DIRS[dir];
            for (let i = 0; i < stepCount; i++) {
                cell = { gx: cell.gx + dx, gy: cell.gy + dy };
                yield cell;
            }
            dir = TURN_CW[dir];
        }
        stepCount++;
    }
}

/**
 * Build the ordered substrate sequence for a shuffled-spiral run.
 * For quotas {A:3, B:2}, returns a 5-element array containing 3 'A'
 * and 2 'B' entries in a shuffled order. When `startSubstrate` is
 * provided (and has remaining quota), it's pinned to position 0;
 * the remainder is shuffled.
 */
export function buildShuffledSubstrateSequence(quotas, startSubstrate, rng) {
    const slots = [];
    for (const [id, count] of Object.entries(quotas)) {
        for (let i = 0; i < count; i++) slots.push(id);
    }
    // Pull one startSubstrate slot off first if requested.
    let head = null;
    if (startSubstrate && startSubstrate !== 'auto') {
        const idx = slots.indexOf(startSubstrate);
        if (idx < 0) {
            throw new Error(
                `arrangeShuffledSpiral: startSubstrate '${startSubstrate}' `
                + `has no quota`,
            );
        }
        head = slots.splice(idx, 1)[0];
    }
    // Fisher–Yates shuffle on the remainder.
    for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    return head !== null ? [head, ...slots] : slots;
}

// Perimeter midpoint for a synthetic exit on the given side. Used
// only for zone-based substrates where tile geometry is fictional
// but the procgen pipeline still wants a tile_position. The values
// feed procgenPlayer's entrance tracking; the substrate runtime ignores
// them. (stitchGrid matches on exit ID, not position, so it no longer
// depends on this convention.)
// ⛓ G0: a zone substrate that DECLARES `regionGeometry: 'sides'` is minted
// none; this function is then only the tile a neighbour mirrors off its side
// (exitTileForMirror) — the same tile it would have carried.
export function perimeterMidpoint(side, size) {
    const w = size.width, h = size.height;
    if (side === 'N') return { x: Math.floor(w / 2), y: 0 };
    if (side === 'S') return { x: Math.floor(w / 2), y: h - 1 };
    if (side === 'W') return { x: 0, y: Math.floor(h / 2) };
    if (side === 'E') return { x: w - 1, y: Math.floor(h / 2) };
    throw new Error(`perimeterMidpoint: invalid side '${side}'`);
}

/**
 * Build a region for a zone-based substrate (one with no
 * generateRegionCore — JtA, Bounce Demo). The result shape mirrors
 * what buildSubstrateRegion returns so downstream code (stitchGrid,
 * wallOff, buildPresetSidecars, buildRulesJson) can consume it
 * uniformly.
 *
 * Optional adapter hook `extractZoneRules(zoneIdx, ctx)` lets a
 * zone-based substrate contribute AP locations and per-side exit
 * access rules (the "zone-locations channel" —
 * docs/json/developer/procgen/substrate-registry.md). ctx is
 * { region_id, exitSides, regionSize }; the
 * return shape is:
 *
 *   { locations: [{ id, item, access_rule, position? }],  // AP locations
 *     exitRules: { [side]: <Rule Builder rule> },         // per-side gate
 *     payload:   { ... } }                                // merged into playable_payload
 *
 * The synthetic exit scaffolding (exit_<side> ids at perimeter
 * midpoints) is unchanged — stitchGrid/wallOff/reconcile conventions
 * stay intact; the hook only attaches rules and locations to it.
 * Adapters without the hook behave exactly as before (always-open
 * exits, no locations). JtA's planned extract-locations-from-zone-data
 * will implement this same hook.
 */
function synthesizeZoneRegion({
    substrate, region_id, zoneIdx, regionSize, exitSides, adapter, itemsToPlace = [], goalOwned = false,
    held = null, introduced = null,
}) {
    // `itemsToPlace`: the pool items the spiral dealt this cell (the goal among
    // them on the goal cell). `goalOwned`: the engine places the world's goal,
    // so the zone must not place a victory item of its own.
    const zoneRules = adapter.extractZoneRules
        ? adapter.extractZoneRules(zoneIdx, {
            region_id, exitSides, regionSize,
            ...(itemsToPlace.length ? { itemsToPlace } : {}),
            ...(goalOwned ? { goalOwned: true } : {}),
            ...(held ? { held } : {}),
            ...(introduced ? { introduced } : {}),
        })
        : null;
    // Zone payload comes entirely from the extractZoneRules channel now
    // (region-library C1): jta folds its `jtaZone` ordinal into that
    // channel's payload, so no separate synthesizeZonePayload hook.
    const region = assembleZoneRegion({
        substrate, region_id, regionSize, exitSides, zoneRules, zonePayload: {},
    });
    // The pool items the zone holds, in the procedural regions' shape, so a
    // later region's arrival inventory counts them.
    if (itemsToPlace.length) region.placed_items = itemsToPlace.map((item_id) => ({ item_id }));
    return region;
}

// Shared tail of zone-region synthesis: synthetic exit scaffolding
// (exit_<side> at perimeter midpoints — stitchGrid/wallOff
// conventions) plus the zone-locations channel result. Consumed by
// both the spiral path (extractZoneRules) and the sphere-growth path
// (generateZoneForSpecs).
export function assembleZoneRegion({
    substrate, region_id, regionSize, exitSides, zoneRules, zonePayload,
}) {
    const exitsMap = new Map();
    const exitsPlaced = [];
    const extractedExits = [];
    // ⛓ G0: a SIDES-only substrate (regionGeometry) gets no fictional tile —
    // no x/y, no tile_position, no position; its exits are their sides.
    const tiles = carriesExitTiles(substrate);
    // One synthetic exit per in-bounds neighbor side. id format
    // 'exit_<side>' is unique per region and survives serialization.
    for (const side of exitSides) {
        const exit_id = `exit_${side}`;
        const tile = tiles ? perimeterMidpoint(side, regionSize) : null;
        exitsMap.set(exit_id, {
            exit_id,
            ...(tile ? { x: tile.x, y: tile.y } : {}),
            side,
            exitName: exit_id,
            targetRegion: null,   // resolved by stitchGrid
            isBackExit: false,
            isTeleporter: false,
        });
        exitsPlaced.push({ exit_id, side, ...(tile ? { tile_position: { x: tile.x, y: tile.y } } : {}) });
        // Phase 4a: prefer the substrate's obstacle paths (bounce); fall
        // back to a verbatim access_rule for substrates not yet on the
        // obstacle emission (jta), and to the always-open placeholder when
        // neither is present.
        const sidePaths = zoneRules?.exitPaths?.[side];
        const sideRule = zoneRules?.exitRules?.[side];
        extractedExits.push({
            id: exit_id,
            ...(tile ? { position: { x: tile.x, y: tile.y } } : {}),
            target_region: null,
            paths: sidePaths ?? [{ path_id: 'p1', obstacles: [] }],
            ...(!sidePaths && sideRule ? { access_rule: sideRule } : {}),
        });
    }
    const extractedLocations = (zoneRules?.locations ?? []).map((loc) => ({
        id: loc.id,
        item: loc.item ?? null,
        position: loc.position ?? null,
        paths: loc.paths ?? [{ path_id: 'p1', obstacles: [] }],
        ...(!loc.paths && loc.access_rule ? { access_rule: loc.access_rule } : {}),
        // A content source whose locations already HAVE names (a real map's
        // marked locations) passes them as `global_name`, the field top-down
        // uses for the same reason; compileRegion keeps it and
        // compileRegionGraph prefers it over `Region__id__x_y`. No zone source
        // set it before, so no world's bytes move.
        ...(loc.global_name ? { global_name: loc.global_name } : {}),
    }));
    return {
        substrate,
        region_id,
        playable_payload: { ...zonePayload, ...(zoneRules?.payload ?? {}) },
        // Structural exit table — engine-owned descriptor field (Phase 4c).
        // The zone payload no longer carries a faked exits Map;
        // buildPresetSidecars re-attaches region.exits before serialize.
        exits: exitsMap,
        // region_id mirrors what procedural adapters' extractPathsAndObstacles
        // emits. compileRegion reads it as the region_name; without it,
        // compileRegionGraph collapses every zone-based region onto
        // regions[undefined] and Menu's GameStart exit dangles.
        extracted_rules: { region_id, exits: extractedExits, locations: extractedLocations },
        // Per-region obstacle lib additions (bounce's physics gaps). A
        // region-level field — never reaches the serialized payload. {}
        // for substrates that emit none.
        obstacle_defs: zoneRules?.obstacleDefs ?? {},
        placed_items: [],
        placed_obstacles: [],
        exits_placed: exitsPlaced,
        render_hint: substrate,
        sidecar_filename: `${region_id}.json`,
        wall_stats: null,
        biome: null,
        grow_telemetry: null,
        // What the content source dropped to fit this slot (a real room's
        // surplus doors — the `pruned_exit` shape the atlas hook reports).
        // Present only when there is something to say, so no other zone
        // region gains a key.
        ...(zoneRules?.notes?.length ? { notes: zoneRules.notes } : {}),
    };
}

// --- Unified region-build contract (Phase 2a) ---
//
// generateRegion(spec) is the single region-build path shared by the
// layout drivers (top-down now; sphere-growth next). It dissolves the
// procedural(tile)/zone dichotomy: callers hand it a substrate-agnostic
// `spec` (exits + locations carrying Rule Builder access_rules) and get
// back a `descriptor` (the region object). The engine NEVER reaches into
// a substrate's playable_payload — structural fields (exits_placed,
// entrance) live on the descriptor / are stamped onto the payload here so
// the seam accessors (getRegionExits/getRegionEntrance) keep working.
//
// spec = {
//   substrate, region_id, size, rng, params, biome, itemLib, obstacleLib,
//   consumableTileOpts,
//   entrances: [{ side, tile }],                                  // 0 or 1
//   exits:     [{ exit_id?, exitName?, side?, tile?, target_region?,
//                 access_rule? }],
//   locations: [{ id, item?, access_rule? }],
//   useSourceLocationName,   // stamp loc.global_name = id (top-down)
//   sizeFromCapacity,        // default true; false = start at `size` (C2)
//   held,                    // optional REGION HELD ITEMS (see
//                            // heldFromArrivalInventory): forwarded as
//                            // generateRegionCore's `held` / zoneCtx.held;
//                            // absent = unknown (top-down passes none)
//   introduced,              // optional REGION INTRODUCED ITEMS (see
//                            // introducedFromGrid): forwarded as
//                            // generateRegionCore's `introduced` /
//                            // zoneCtx.introduced (top-down passes it)
// }
//
// Two branches by substrate kind:
//   PROCEDURAL (adapter.generateRegionCore): core → placeFromRules →
//     extractPathsAndObstacles → override loc ids/rules → exit-rule
//     override → hazard pass. Byte-identical to the prior top-down inline
//     sequence (rng draws in the same order; exit/location rule maps built
//     in spec order).
//   ZONE (generateZoneForSpecs[Gen]): map each access_rule to a physics
//     requirement (extractItemRequirementFromRule), run the zone
//     generate-to-spec, then assemble the descriptor keyed by the SPEC's
//     exit_id (not exit_<side>) and set playable_payload.entrance (the
//     leak fix). Final access rules are the SOURCE rules (top-down
//     realises-existing); the substrate only contributes winnable geometry.
//
// generateRegionGen is the generator form (forwards the zone adapter's
// per-attempt progress events); generateRegion drains it synchronously.

// Retry-then-grow budget for fitting every location into a procedural
// (maze) region. Re-roll the wall layout this many times at the requested
// size first (a fresh layout usually frees enough reachable floor)...
const LOCATION_FIT_RETRIES_BEFORE_GROW = 4;
// ...then grow the region on each subsequent attempt, up to this many
// attempts total before failing loudly. A location drop is rare (~1% of
// regions) but must never silently happen, so the budget is generous.
const LOCATION_FIT_MAX_ATTEMPTS = 10;

function generateRegionProcedural(spec) {
    const adapter = getAdapter(spec.substrate);
    // ⛓ CONTENT SETS C3 — the region's content packs must be in `params.contentSet` (no-op when none are needed).
    //   C4: a region needing only its default pack, handed no set, takes it from the preload cache.
    const contentParams = assertContentLoaded(spec.params, spec.substrate);
    if (contentParams !== spec.params) spec = { ...spec, params: contentParams };
    // ⛓ CONTENT SETS GEN-1 — a region whose spec names no biome takes the world's, through the substrate's own
    //   hook (the maze's `regionBiomeOf`: one biome, or a mix picked by hash of the seed and the region id; no rng
    //   draw). No hook, or no world setting, leaves it null, so the sizing below and the core see what they saw.
    if (spec.biome == null) {
        const picked = adapter.regionBiomeOf?.({ params: spec.params, regionId: spec.region_id }) ?? null;
        if (picked) spec = { ...spec, biome: picked };
    }

    // Core exit specs — size-independent, so reused across retry-grow
    // attempts below.
    const coreExits = (spec.exits ?? []).map((e) => ({
        ...(e.exit_id != null ? { exit_id: e.exit_id } : {}),
        ...(e.exitName != null ? { exitName: e.exitName } : {}),
        ...(e.side ? { side: e.side } : {}),
        ...(e.tile ? { tile: e.tile } : {}),
        ...(e.target_region != null ? { targetRegion: e.target_region } : {}),
    }));

    // Build location_rules / item_placements from the spec, in spec order,
    // so placeFromRules sees the same map contents and key order it did
    // when the caller built these inline. (exit_rules depends on the core's
    // resolved exit_ids, so it's rebuilt per attempt inside the loop.)
    const location_rules = {};
    const item_placements = [];
    for (const loc of spec.locations ?? []) {
        if (loc.access_rule) location_rules[loc.id] = loc.access_rule;
        if (loc.item != null) {
            item_placements.push({ item_id: loc.item, location_id: loc.id });
        }
    }
    // ⛓ ITEM INTRODUCTION — the items this spec asks the region to introduce, DERIVED from its locations
    //   (`procgenCore/itemIntroduction.js`), so a regenerate from a document replays the first request.
    //   `null` for a substrate that declares nothing: its core input is unchanged.
    const introduce = introductionRequestOf(adapter, spec);
    // Every location id placeFromRules is responsible for realising.
    const requestedLocIds = new Set([
        ...Object.keys(location_rules),
        ...item_placements.map((p) => p.location_id),
    ]);

    // Retry-then-grow so a location is NEVER silently dropped. A maze's
    // wall layout can leave too little entrance-reachable floor to host
    // every location, in which case placeFromRules skips the overflow
    // (pickReachableFloorTile returns null). Re-running generateRegionCore
    // advances the rng → a fresh wall layout that usually frees floor;
    // after a few same-size re-rolls, grow the region. Throw loudly if even
    // the grown region can't fit them. For the common case (everything
    // fits on attempt 0) the loop runs exactly once, leaving rng draws and
    // geometry identical to the pre-retry behaviour.
    let size = { width: spec.size.width, height: spec.size.height };
    // ⛓⛓ APWORLD SUBSTRATE CHANGE C2 — SIZE THE ROOM ONCE. A substrate that
    // declares its `locationCapacity` (`procgenCore/locationCapacity.js`) says
    // the size a room of these locations needs, on this loop's own grow ladder;
    // the room starts there instead of failing four re-rolls at a size that
    // cannot hold it and growing a step per attempt (a 340-location room was
    // built nine times to reach 27×27). Never smaller than the size asked for,
    // so a room that fits is untouched — measured byte-inert over every
    // committed maze room (C2 §45.0: 0 of 2,360 producer builds, 0 of 1,063
    // committed entries at their own size). The retry-then-grow below stays:
    // the declaration is the percolation threshold of a random layout, so a
    // room can still need one more step. `sizeFromCapacity: false` builds from
    // the size asked for, which is how the agreement rows get the realiser's
    // own answer to compare the declaration with.
    const demand = { ...locationDemandOf(spec), biome: spec.biome ?? null };
    // ⛓⛓ G9 — A DECLARED CEILING IS REFUSED BY NAME, BEFORE THE CORE RUNS: no
    // size holds a room past it, so building it would only reach the
    // substrate's own refusal after the draw (and growth would walk every size
    // first). The sentence is the declaration's (`locationCeilingRefusal`).
    const over = exceedsCeiling(adapter, size, spec.params, demand);
    if (over) throw new Error(locationCeilingRefusal(spec.substrate, over, spec.region_id, demand));
    if (spec.sizeFromCapacity !== false) {
        const sized = sizeForLocations(adapter, size, spec.params, demand);
        if (sized) size = { width: sized.width, height: sized.height };
    }
    let core = null;
    let placement = null;
    let exit_rules = null;
    for (let attempt = 0; attempt <= LOCATION_FIT_MAX_ATTEMPTS; attempt++) {
        core = adapter.generateRegionCore({
            region_id: spec.region_id,
            size,
            entrances: spec.entrances ?? [],
            exits: coreExits,
            item_lib: spec.itemLib,
            obstacle_lib: spec.obstacleLib,
            rng: spec.rng,
            params: spec.params,
            biome: spec.biome ?? null,
            ...(spec.held ? { held: spec.held } : {}),
            ...(spec.introduced ? { introduced: spec.introduced } : {}),
            ...(introduce ? { introduce } : {}),
        });
        // exit_rules maps the core's resolved exit_id (by side) to the
        // spec's access rule — rebuilt per attempt since exits_placed is
        // re-resolved each time generateRegionCore runs.
        exit_rules = {};
        for (const e of spec.exits ?? []) {
            if (!e.access_rule) continue;
            let exitId = e.exit_id;
            if (exitId == null && e.side != null) {
                exitId = core.exits_placed.find((p) => p.side === e.side)?.exit_id;
            }
            if (exitId != null) exit_rules[exitId] = e.access_rule;
        }
        // ⛓ CONCEPT LIBRARY T1 — `params` carries the world's concept list
        // (`params.concepts`) to the placer that realises a gate as one.
        // ⛓ CONTENT SETS C3 — and the world's loaded content set (`params.contentSet`).
        placement = adapter.placeFromRules(core.world, {
            exit_rules, location_rules, item_placements, rng: spec.rng, params: spec.params,
        });
        const placedIds = new Set(
            (placement.placed_locations ?? []).map((p) => p.location_id));
        if ([...requestedLocIds].every((id) => placedIds.has(id))) break;
        if (attempt === LOCATION_FIT_MAX_ATTEMPTS) {
            throw new Error(
                `generateRegionProcedural: could not place all `
                + `${requestedLocIds.size} location(s) in '${spec.region_id}' `
                + `after ${LOCATION_FIT_MAX_ATTEMPTS} retries `
                + `(final ${size.width}x${size.height})`);
        }
        if (attempt >= LOCATION_FIT_RETRIES_BEFORE_GROW) {
            size = {
                width: size.width + REGION_GROW_STEP,
                height: size.height + REGION_GROW_STEP,
            };
        }
    }
    const extracted_rules = adapter.extractPathsAndObstacles(
        core.world, { regionId: spec.region_id });

    // Override BFS-derived location ids/rules with the spec's authoritative
    // ids + access rules (path-walk pollution must not leak into access
    // rules; the spec rule IS the rule). global_name is stamped only when
    // the caller asks (top-down preserves AP-canonical source names).
    // ⛓ G2a: a placed location that stands on no TILE (a SIDES room's — the
    // text adventure's) is matched by its id instead; the key spaces cannot
    // collide ("x,y" vs "id:…"), and a tile location keys exactly as before.
    const placedKey = (position, id) => (position ? `${position.x},${position.y}` : `id:${id}`);
    const locationIdByPos = new Map();
    for (const placed of placement.placed_locations ?? []) {
        locationIdByPos.set(placedKey(placed.position, placed.location_id), placed.location_id);
    }
    const specById = new Map((spec.locations ?? []).map((l) => [l.id, l]));
    for (const loc of extracted_rules.locations) {
        const specLocId = locationIdByPos.get(placedKey(loc.position, loc.id));
        if (!specLocId) continue;
        loc.id = specLocId;
        if (spec.useSourceLocationName) loc.global_name = specLocId;
        const sl = specById.get(specLocId);
        if (sl?.access_rule) loc.access_rule = keepAuthoredRule(loc, sl.access_rule);
        else if (spec.defaultLocationRuleToTrue) loc.access_rule = keepAuthoredRule(loc, { rule: 'True_' });
    }
    for (const ex of extracted_rules.exits) {
        if (exit_rules[ex.id]) ex.access_rule = keepAuthoredRule(ex, exit_rules[ex.id]);
    }

    adapter.applyContentModules?.(core.world, {
        consumableTileOpts: spec.consumableTileOpts ?? null,
    }, spec.rng);

    return {
        substrate: spec.substrate,
        region_id: spec.region_id,
        playable_payload: core.world,
        // Structural exit table + entrance alias the maze world (Phase 4c).
        exits: core.world.exits,
        entrance: core.world.entrance,
        extracted_rules,
        placed_items: placement.placed_items,
        placed_obstacles: [],
        placed_logic_gates: placement.placed_logic_gates,
        exits_placed: core.exits_placed,
        render_hint: spec.substrate,
        sidecar_filename: `${spec.region_id}.json`,
        wall_stats: core.wall_stats ?? null,
        biome: core.biome ?? null,
        grow_telemetry: core.grow_telemetry ?? null,
    };
}

/**
 * ⛓ F2 — whether a substrate realises its regions through the ZONE path
 * (`generateRegionZoneGen`): it declares a zone generator and no procedural
 * core — the dispatch `generateRegionGen` makes. bounce and runner do.
 */
export function realisesThroughZonePath(substrateId) {
    const adapter = substrateRegistry.get(substrateId);
    return !!adapter && typeof adapter.generateRegionCore !== 'function'
        && (typeof adapter.generateZoneForSpecs === 'function'
            || typeof adapter.generateZoneForSpecsGen === 'function');
}

/**
 * ⛓ F2 — the most exits a ZONE-path region holds: ONE PER SIDE. The zone path
 * gives every exit a distinct side (a side-less exit, e.g. a top-down
 * teleporter, gets a free one, clockwise) and the zone keys its portals by side
 * (bounce's `side_exit_<side>` / `sidePortals`). The 'sides' GEOMETRY alone does
 * not cap exits: text_adventure is 'sides' but realises through its own
 * procedural core, which this ceiling does not cover.
 */
export const ZONE_PATH_EXIT_CEILING = SIDES.length;

/**
 * ⛓ F2 — the sentence refusing the regions a zone-path substrate was given more
 * exits than it holds, or null. `regions`: `[{ name, substrate, exits }]`, exits
 * a count. Measured (F2 W0, 2026-09-30): before this refusal the top-down zones
 * demo over APCalc (5-exit regions) died inside bounce with `unknown exit side
 * 'undefined'` — the engine had run out of free sides to hand the fifth exit.
 */
export function zoneExitCeilingRefusal(regions) {
    const over = regions.filter((r) => r.exits > ZONE_PATH_EXIT_CEILING
        && realisesThroughZonePath(r.substrate));
    if (over.length === 0) return null;
    const named = over.slice(0, 5).map((r) => `'${r.name}' (${r.substrate}, ${r.exits} exits)`).join(', ');
    const ids = [...new Set(over.map((r) => r.substrate))];
    const rooms = ids.length === 1 ? `a ${ids[0]} room has` : `${ids.join(' and ')} rooms have`;
    return `cannot realise ${over.length} region${over.length === 1 ? '' : 's'}: `
        + `${named}${over.length > 5 ? `, and ${over.length - 5} more` : ''} — ${rooms} one exit `
        + `per side today, so ${ZONE_PATH_EXIT_CEILING} at most; give ${over.length === 1 ? 'that region' : 'those regions'} `
        + 'another substrate';
}

function* generateRegionZoneGen(spec) {
    const adapter = getAdapter(spec.substrate);
    const regionSize = spec.size;
    const specById = new Map((spec.locations ?? []).map((l) => [l.id, l]));

    // ⛓ F2: one exit per side (ZONE_PATH_EXIT_CEILING) — refused by name here
    // too, for a driver that did not check up front.
    const ceilingRefusal = zoneExitCeilingRefusal([{
        name: spec.region_id, substrate: spec.substrate, exits: (spec.exits ?? []).length,
    }]);
    if (ceilingRefusal) throw new Error(ceilingRefusal);

    // Bounce-style zone substrates gate on a side; assign one to any exit
    // the layout driver couldn't resolve geographically (clockwise over
    // the still-free sides).
    const usedSides = new Set((spec.exits ?? []).filter((e) => e.side).map((e) => e.side));
    const freeSides = SIDES.filter((s) => !usedSides.has(s));
    const exitsResolved = (spec.exits ?? []).map((e) => ({
        ...e,
        side: e.side ?? freeSides.shift(),
    }));

    // A gate may arrive as a Rule Builder access_rule (top-down realises
    // an existing rules.json) OR as a pre-split requirement/counts pair
    // (sphere-growth composes item-name gates directly). Prefer the
    // direct pair when present; otherwise extract from the rule.
    const requirementOf = (g) => (g?.requirement !== undefined
        ? { requirement: g.requirement, counts: g.counts ?? {} }
        : extractItemRequirementFromRule(g?.access_rule));

    const exitSpecs = exitsResolved.map((e) => ({ side: e.side, ...requirementOf(e) }));

    // Free-item arrow drifts (top-down). A bounce-style zone hosts at most
    // one arrowless ("column top") exit; the rest must drift off-column on
    // a directional item the adapter declares (driftItems). Top-down
    // realises an existing world whose exits carry no such items, so a
    // multi-exit region hands the realiser several arrowless exits and
    // throws. When the caller marks those drift items as FREE (granted as
    // starting items — see the top-down UI), attach one to the PHYSICS
    // requirement of each surplus exit that can take it.
    //
    // An exit only needs the forced column when its PHYSICS CORE is
    // non-empty — i.e. it carries a non-arrow item the substrate realises
    // as geometry (adapter.libraryItems, minus victory). A source gate on a
    // non-substrate item (Adventure keys etc.) is an authored lock with NO
    // geometry, so its physics core is empty and it drifts freely; the lock
    // (and the gate it enforces) rides along untouched. The exit keeps its
    // source access_rule, which compileRegion prefers over the synthesised
    // obstacle paths, so the realised LOGIC is unchanged — only the geometry
    // gains a drift the player can always pay. Scoped to exits carrying a
    // source access_rule so it never perturbs sphere-growth (which composes
    // its own gates and passes no freeItems).
    // The free-arrow exit drift is a COLUMN geometry device: a column hosts one
    // arrowless "top", so surplus exits are pushed off-column on a free Left/Right
    // arrow. The BRAID hosts surplus exits NATIVELY — proposeBraidLevel forks the
    // spine and puts one portal per fork branch (no cap), all on free arrows — so
    // it needs no drift. Worse, a drift would inject `left`/`right` into the exit
    // requirements, and the braid's gate analysis (planBraidGatedChain) reads any
    // arrow in a requirement as a GATE — so a region with surplus exits in both
    // directions trips "cannot gate both arrows" and wrongly falls back to a
    // column. Skip the drift in braid mode: the arrows stay free, the requirements
    // stay empty (Regime-1 all-free), and the fork braid realises every exit.
    // The substrate declares whether it hosts surplus exits natively
    // (braid does → skip the drift); default not-native → drift.
    const driftItems = adapter.driftItems ?? [];
    const freeDrifts = driftItems.filter((d) => (spec.freeItems ?? []).includes(d));
    if (!adapter.hostsSurplusExitsNatively?.(spec.params) && freeDrifts.length > 0) {
        const geometryItems = new Set(Object.entries(adapter.libraryItems ?? {})
            .filter(([, def]) => !def?.is_victory).map(([name]) => name));
        const isDrift = (it) => driftItems.includes(it);
        const physicsCore = (req) => req.filter((it) => geometryItems.has(it) && !isDrift(it));
        const arrowless = exitSpecs
            .map((s, i) => ({ s, override: !!exitsResolved[i].access_rule }))
            .filter(({ s }) => !s.requirement.some(isDrift));
        if (arrowless.length > 1) {
            // Driftable = empty physics core AND a source-rule override (so
            // the free arrow rides only geometry, never the emitted logic).
            const driftable = arrowless.filter(({ s, override }) =>
                override && physicsCore(s.requirement).length === 0);
            // Keep one arrowless exit as the column top. A non-driftable
            // arrowless exit (a real physics gate) is the natural top, so
            // drift ALL driftable exits; otherwise keep the first driftable
            // one arrowless and drift the rest. (Two non-driftable arrowless
            // exits = two distinct physics column tops, an irreducible
            // geometry conflict the realiser still rejects.)
            const hasNonDriftableTop = arrowless.length > driftable.length;
            const toDrift = hasNonDriftableTop ? driftable : driftable.slice(1);
            toDrift.forEach(({ s }, k) => {
                const item = freeDrifts[k % freeDrifts.length];
                s.requirement = [...s.requirement, item];
                // ⛓ P5d — the free item this region LEANS ON (only these are granted).
                noteFreeItemUsed(item);
            });
        }
    }

    // The entrance side rides the generator (NOT the forward-exit
    // scaffolding) as the guaranteed back-portal, gated on the region's
    // entry gate — but only when the caller supplied one (sphere). For
    // top-down the entrance is geometry-only (the entry gate lives on the
    // parent's exit), so it is not passed to the generator.
    //
    // BRAID: the back portal is UNGATED. Its entry gate is the item you came
    // in with, which differs from the region's FORWARD gates (next-sphere
    // items) — so a gated back portal makes nearly every region's requirements
    // mutually incomparable, which a single braid chain can't realise. The
    // back portal never needs gating: you can only BE here if you already used
    // the entry item, so a free way back grants no reachability you didn't have
    // (monotone — less restrictive is always sound). Ungating it lets the braid
    // realise the region as one nested chain of its forward gates. The column
    // keeps the gated back portal (it has the width for a back-portal branch
    // tip), so column output stays byte-identical.
    const ent = spec.entrances?.[0];
    // ⛓ P5d — a caller that supplies the back exit itself (the APWorld Editor's
    //   regenerate: the document's exit to the parent, pinned on the entrance side,
    //   realised as below) gets no second one. Sphere growth never puts an exit on
    //   the entrance side, so its regions are unchanged.
    if (ent && (ent.requirement !== undefined || ent.access_rule !== undefined)
        && !exitSpecs.some((s) => s.side === ent.side)) {
        // Gated back portal (column) vs ungated (braid) — the substrate
        // decides from its regionParams; default gated.
        const backGated = adapter.backPortalGated?.(spec.params) ?? true;
        exitSpecs.push(backGated
            ? { side: ent.side, ...requirementOf(ent) }
            : { side: ent.side, requirement: [], counts: {} });
    }
    const locationSpecs = (spec.locations ?? []).map((loc) => ({
        id: loc.id, item: loc.item ?? null, ...requirementOf(loc),
    }));

    // Base zoneSpecs; the substrate enriches them with its own layout
    // vocabulary (bounce: physicsProfile + the braid mode/width/jitter/
    // platformRows/decoration/freeArrow — see buildZoneSpecs), so the
    // engine names no substrate-specific params. `seed` is computed here
    // (consuming the region rng) before the adapter enriches.
    const baseZoneSpecs = {
        region_id: spec.region_id,
        exitSpecs,
        locationSpecs,
        seed: spec.seed ?? ((spec.rng.next() * 0x7fffffff) | 0),
    };
    const zoneSpecs = typeof adapter.buildZoneSpecs === 'function'
        ? adapter.buildZoneSpecs(baseZoneSpecs, spec.params ?? {})
        : baseZoneSpecs;
    // `ordinal`: which of the substrate's zones this region is (sphere growth's
    // `sphereZoneOrdinal`; 0 for a caller that names none) — read by a zone
    // source whose regions are content (jta, noiz2sa). `entrance`: the way back
    // and the region's entry gate (the requirement every player inside holds) —
    // read by cloudberry, whose way back is a door of its own. `held` (only when
    // the driver knows it): the REGION HELD ITEMS — read by no substrate yet.
    const zoneCtx = {
        ordinal: spec.zoneOrdinal ?? 0,
        entrance: ent?.side ? { side: ent.side, ...requirementOf(ent) } : null,
        ...(spec.held ? { held: spec.held } : {}),
        ...(spec.introduced ? { introduced: spec.introduced } : {}),
    };
    const zoneRules = typeof adapter.generateZoneForSpecsGen === 'function'
        ? yield* adapter.generateZoneForSpecsGen(zoneSpecs, zoneCtx)
        : adapter.generateZoneForSpecs(zoneSpecs, zoneCtx);

    // Assemble the descriptor, keying exits by the SPEC's exit_id (top-down
    // overrides/teleporters key on the source exit id) rather than
    // synthesising exit_<side>.
    const exitsMap = new Map();
    const exitsPlaced = [];
    const extractedExits = [];
    // ⛓ G0: a SIDES-only substrate gets no tile on its exits (nor an entrance
    // tile, below) — the same law as assembleZoneRegion.
    const tiles = carriesExitTiles(spec.substrate);
    for (const e of exitsResolved) {
        const tile = tiles ? (e.tile ?? perimeterMidpoint(e.side, regionSize)) : null;
        const exitId = e.exit_id ?? `exit_${e.side}`;
        // No targetExitId here — it's appended later by linkReverseExits /
        // the back-exit pass (matching assembleZoneRegion's key order so
        // serialized zone payloads stay byte-identical).
        exitsMap.set(exitId, {
            exit_id: exitId,
            ...(tile ? { x: tile.x, y: tile.y } : {}),
            side: e.side,
            exitName: e.exitName ?? exitId,
            targetRegion: e.target_region ?? null,
            isBackExit: false,
            isTeleporter: false,
        });
        exitsPlaced.push({
            exit_id: exitId, side: e.side, ...(tile ? { tile_position: { x: tile.x, y: tile.y } } : {}),
        });
        // Phase 3: the substrate emits its derived access as
        // paths-and-obstacles (the canonical form). Top-down OVERRIDES with
        // the source rule verbatim (rules realised, not authored), keying
        // an explicit access_rule; sphere-growth carries no source rule, so
        // the compiler compiles the obstacle paths. The bounce paths ride
        // along either way (the obstacle representation for the region).
        const paths = zoneRules?.exitPaths?.[e.side] ?? [{ path_id: 'p1', obstacles: [] }];
        extractedExits.push({
            id: exitId,
            ...(tile ? { position: { x: tile.x, y: tile.y } } : {}),
            target_region: e.target_region ?? null,
            paths,
            ...(e.access_rule ? { access_rule: e.access_rule } : {}),
        });
    }
    const extractedLocations = (zoneRules?.locations ?? []).map((loc) => {
        const sl = specById.get(loc.id);
        return {
            id: loc.id,
            item: loc.item ?? null,
            position: loc.position ?? null,
            paths: loc.paths ?? [{ path_id: 'p1', obstacles: [] }],
            // Source rule (top-down) wins; otherwise the compiler compiles
            // the obstacle paths above.
            ...(sl?.access_rule ? { access_rule: sl.access_rule } : {}),
            // ⛓ A substrate that realises a location under a name of its own (a
            //   placed real room keeps its atlas location's name — the name its
            //   check binding reports) says so, as assembleZoneRegion's channel
            //   already allows; top-down's source name still wins below.
            ...(loc.global_name ? { global_name: loc.global_name } : {}),
            ...(spec.useSourceLocationName ? { global_name: loc.id } : {}),
        };
    });

    const playable_payload = { ...(zoneRules?.payload ?? {}) };
    // Back-portal routing param (sphere + top-down both want it): landing
    // on the entrance side resolves to the driver's back-exit. fallBehavior
    // is per-world.
    if (playable_payload.params && ent?.side) {
        playable_payload.params.backExitSide = ent.side;
        if (spec.params?.fallBehavior) {
            playable_payload.params.fallBehavior = spec.params.fallBehavior;
        }
    }
    // Location-name reconciliation (top-down). The substrate names its
    // pickups by its own convention (bounce: `${region}__${id}`, matching
    // makeLocationName), and the payload's ap_locations maps each in-game
    // objective to that name — the bridge resolves an objective through it
    // to fire user:locationCheck. But top-down overrides each location's
    // compiled AP name with the SOURCE name (global_name = loc.id), so the
    // unreconciled map points at a name the stateManager never registered
    // (location_not_found on every bounce pickup). Rebuild ap_locations to
    // the compiled global_name so the bridge reports the registered name.
    if (spec.useSourceLocationName && playable_payload.ap_locations) {
        const nameById = new Map(extractedLocations.map((l) => [l.id, l.global_name ?? l.id]));
        // A substrate whose map is keyed by its OWN ids (jta: task id → name)
        // is matched by the name it minted instead.
        const nameByMinted = new Map(extractedLocations.map((l) => [
            makeLocationName(spec.region_id, l.id, l.position), l.global_name ?? l.id]));
        playable_payload.ap_locations = Object.fromEntries(
            Object.entries(playable_payload.ap_locations)
                .map(([k, v]) => [k, nameById.get(k) ?? nameByMinted.get(v) ?? v]));
    }
    // Entrance leak fix: zone regions previously omitted .entrance, so the
    // top-down bidirectional back-exit pass threw on entranceTile.x. Only
    // the engine-owned drivers that READ getRegionEntrance need it stamped
    // (top-down); sphere-growth computes its back-exit tile locally and
    // leaves .entrance undefined to keep its serialized payloads
    // byte-identical. As of Phase 4c the entrance rides the descriptor
    // (region.entrance), not the payload; buildPresetSidecars re-attaches it.
    const regionEntrance = (spec.stampEntrance && ent && tiles)
        ? (ent.tile ?? perimeterMidpoint(ent.side, regionSize))
        : undefined;

    return {
        substrate: spec.substrate,
        region_id: spec.region_id,
        playable_payload,
        // Structural exit table + entrance — engine-owned descriptor fields
        // (Phase 4c). Exits keyed by SPEC exit_id; the zone payload no
        // longer carries either.
        exits: exitsMap,
        entrance: regionEntrance,
        extracted_rules: {
            region_id: spec.region_id,
            exits: extractedExits,
            locations: extractedLocations,
        },
        // Per-region obstacle library additions (physics gaps the emitted
        // paths reference + per-instance authored logic gates). A
        // region-level field — NOT inside playable_payload — so it reaches
        // the compiler via compileRegionGraph but never the serialized
        // sidecar (serializeWorld spreads the payload). Empty object when
        // the substrate emits no obstacle defs.
        obstacle_defs: zoneRules?.obstacleDefs ?? {},
        placed_items: [],
        placed_obstacles: [],
        placed_logic_gates: [],
        exits_placed: exitsPlaced,
        render_hint: spec.substrate,
        sidecar_filename: `${spec.region_id}.json`,
        wall_stats: null,
        biome: null,
        grow_telemetry: null,
    };
}

export function* generateRegionGen(spec) {
    const adapter = getAdapter(spec.substrate);
    if (typeof adapter.generateRegionCore === 'function') {
        return generateRegionProcedural(spec);
    }
    if (typeof adapter.generateZoneForSpecs === 'function'
            || typeof adapter.generateZoneForSpecsGen === 'function') {
        return yield* generateRegionZoneGen(spec);
    }
    throw new Error(`generateRegion: substrate '${spec.substrate}' has neither `
        + 'generateRegionCore nor generateZoneForSpecs');
}

export function generateRegion(spec) {
    const gen = generateRegionGen(spec);
    let r = gen.next();
    while (!r.done) {
        notePendingGeneration(r.value);
        r = gen.next();
    }
    return r.value;
}

// --- Free items a realise LEANED ON (P5d, ⚖ the maintainer 2026-11-05) ---
//
// A top-down caller hands the realiser `freeItems` (the slot's starting items +
// the target's library items the source does not define, `grantedLibraryItems`).
// The ONE reader is the surplus-exit drift above: a drifted exit's geometry needs
// the item, its logic does not, so the item must be held from the start. Every
// other free item is never leaned on. `collectUsedFreeItems(fn)` runs `fn` and
// answers the free items the realises inside it drifted onto an exit (unique, in
// first-use order), so the grant can be narrowed to exactly those. Nests: an
// inner call's items are also reported to the outer one.

let _freeItemCollector = null;

function noteFreeItemUsed(item) {
    if (_freeItemCollector && !_freeItemCollector.includes(item)) _freeItemCollector.push(item);
}

/** Run `fn` synchronously; answer `{ value, used }` — `fn`'s value and the free items it drifted onto. */
export function collectUsedFreeItems(fn) {
    const outer = _freeItemCollector;
    const used = [];
    _freeItemCollector = used;
    try {
        return { value: fn(), used };
    } finally {
        _freeItemCollector = outer;
        if (outer) for (const item of used) if (!outer.includes(item)) outer.push(item);
    }
}

// --- Pending generations (a synchronous drain that could not wait) ---
//
// A substrate whose generation runs outside JS (cloudberry's game page) yields an
// event carrying `await` and, drained synchronously, refuses by name: it could not
// wait. `collectPendingGenerations(fn)` runs `fn` and hands back every such promise
// the synchronous drains inside it skipped, so a caller that CAN wait (the APWorld
// Editor's Generate ▸) awaits exactly that work and asks once more. A substrate
// that never yields `await` leaves the list empty: its callers are unchanged.

let _pendingCollector = null;

function notePendingGeneration(event) {
    const pending = event?.await;
    if (_pendingCollector && pending && typeof pending.then === 'function') _pendingCollector.push(pending);
}

/**
 * Run `fn` synchronously; answer `{ value, pending }` — `fn`'s return value and the
 * promises the synchronous region drains inside it yielded but could not wait on
 * (`[]` for a substrate that generates synchronously). Nests: an inner call
 * collects its own, and they are not reported to the outer one.
 */
export function collectPendingGenerations(fn) {
    const outer = _pendingCollector;
    const pending = [];
    _pendingCollector = pending;
    try {
        return { value: fn(), pending };
    } finally {
        _pendingCollector = outer;
    }
}

// Phase ① of shuffled-spiral (the "arrange" step): validate the config, build
// the shuffled substrate sequence — the ONLY pre-loop rng consumption — and
// auto-size the spiral grid. Returns a plain PLACEMENT PLAN (sequence + cells +
// startCell + gridDims) plus the rng state AFTER the shuffle, so the region
// realisation phase can continue the SAME continuous rng stream. Splitting here
// (rather than inline in arrangeShuffledSpiral) lets spiralSteps.js drive the
// stepped pipeline over the identical machinery; the monolith below just calls
// this then realiseSpiralRegions in sequence, byte-for-byte unchanged.
export function arrangeSpiralPlan(config) {
    const {
        seed = 1,
        growthParams = {},
    } = config;
    const { regionSize } = config;
    if (!regionSize || !regionSize.width || !regionSize.height) {
        throw new Error('arrangeShuffledSpiral: regionSize.{width,height} required');
    }
    const { substrateQuotas, startSubstrate = null } = growthParams;
    if (!substrateQuotas || Object.keys(substrateQuotas).length === 0) {
        throw new Error('arrangeShuffledSpiral: growthParams.substrateQuotas required');
    }
    // Upfront validation: every quota id must be either a registered substrate
    // with a build-time generateRegionCore (procedural) or a zoneCount
    // (zone-based content source), OR a `library:<id>` content source whose
    // document rides the config. A content source's quota must fit within its
    // pool size (zoneCount / library entry count).
    for (const [sub, count] of Object.entries(substrateQuotas)) {
        if (count <= 0) continue;
        if (isLibrarySourceId(sub)) {
            // A library quota MAY exceed its entry count — entries are a palette,
            // not consumables, so repetition is allowed (§2c). Only require a
            // non-empty document; the per-slot fit check is what can fail loudly.
            const doc = growthParams.substrateConfig?.[sub]?.libraryDoc;
            if (doc == null) {
                throw new Error(
                    `arrangeShuffledSpiral: library source '${sub}' has no libraryDoc `
                    + 'in growthParams.substrateConfig',
                );
            }
            if (!Array.isArray(doc.entries) || doc.entries.length === 0) {
                throw new Error(
                    `arrangeShuffledSpiral: library source '${sub}' has no entries`,
                );
            }
            continue;
        }
        const adapter = substrateRegistry.get(sub);
        if (!adapter) {
            throw new Error(
                `arrangeShuffledSpiral: substrate '${sub}' is not registered`,
            );
        }
        const hasZones = typeof adapter.zoneCount === 'number';
        const hasGen = typeof adapter.generateRegionCore === 'function';
        if (!hasZones && !hasGen) {
            throw new Error(
                `arrangeShuffledSpiral: substrate '${sub}' has neither `
                + 'zoneCount nor generateRegionCore. Its registry entry '
                + 'may be stale — hard-refresh the page (Ctrl+Shift+R) and '
                + 'try again.',
            );
        }
        if (hasZones && count > adapter.zoneCount) {
            throw new Error(
                `arrangeShuffledSpiral: quota for '${sub}' (${count}) `
                + `exceeds substrate zoneCount (${adapter.zoneCount})`,
            );
        }
    }

    const rng = createRng(seed);
    const sequence = buildShuffledSubstrateSequence(
        substrateQuotas, startSubstrate, rng,
    );
    if (sequence.length === 0) {
        throw new Error('arrangeShuffledSpiral: substrateQuotas sum to zero');
    }

    // Auto-size grid: take the first N spiral cells, then offset so
    // every coord is non-negative.
    const rawCells = [];
    const gen = spiralCells({ gx: 0, gy: 0 }, 'E');
    for (let i = 0; i < sequence.length; i++) rawCells.push(gen.next().value);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of rawCells) {
        if (c.gx < minX) minX = c.gx;
        if (c.gx > maxX) maxX = c.gx;
        if (c.gy < minY) minY = c.gy;
        if (c.gy > maxY) maxY = c.gy;
    }
    const gridDims = { width: maxX - minX + 1, height: maxY - minY + 1 };
    const cells = rawCells.map((c) => ({ gx: c.gx - minX, gy: c.gy - minY }));
    const startCell = cells[0];

    // The item layer, planned up front like sphere growth's: which pool items
    // each cell holds, the goal on the last cell that can hold one. Draws its
    // shuffle from the same stream, after the substrate shuffle.
    const items = planSpiralItems({ sequence, config, rng });

    return {
        sequence, cells, startCell, gridDims, items, rngState: rng.getState(),
    };
}

// --- The spiral item layer (⚖ user 2026-10-11) ---
//
// The shuffled spiral used to hand pool items out region by region as it built
// them (`ScenarioPool.planPlacement`), so whatever was left when the regions ran
// out was never placed — the victory included, which the pool held back until
// last. Now it works like sphere growth: plan the items first, pin the goal to
// the LAST region in spiral order that can hold an item, then build each region
// from the items it was dealt. ⚖ The deal is SPREAD EVENLY: the regular items,
// in seeded-shuffled order, go to evenly spaced item-holding cells starting at
// the first (item k of R → holder ⌊k·H/R⌋, or the next with room), at most
// maxItemsPerRegion each — so a lone item lands in the first holder.

/**
 * How many pool items a spiral cell of `substrate` can hold, as its `ordinal`th
 * use. A procedural substrate grows its region around them (maxItemsPerRegion);
 * a zone substrate answers through `spiralItemCapacity(ordinal)` (capped at
 * maxItemsPerRegion); a zone substrate without that hook (bounce, runner,
 * Seedling, omsi — the ruled known gaps) and a region library hold none.
 */
export function spiralCellCapacity(substrate, ordinal, maxItemsPerRegion) {
    if (isLibrarySourceId(substrate)) return 0;
    const adapter = substrateRegistry.get(substrate);
    if (!adapter) return 0;
    if (typeof adapter.generateRegionCore === 'function') return maxItemsPerRegion;
    if (typeof adapter.spiralItemCapacity !== 'function') return 0;
    const n = adapter.spiralItemCapacity(ordinal);
    return Math.max(0, Math.min(maxItemsPerRegion, Number.isFinite(n) ? Math.floor(n) : maxItemsPerRegion));
}

/**
 * The registered spiral substrates, split by whether a cell of theirs can hold
 * pool items (and so the goal): `{holders, gaps}`, ids sorted. A spiral
 * substrate is a procedural one or a zone one (`zoneCount`).
 */
export function spiralItemHolders() {
    const holders = [];
    const gaps = [];
    for (const a of substrateRegistry.getAll()) {
        const procedural = typeof a.generateRegionCore === 'function';
        if (!procedural && typeof a.zoneCount !== 'number') continue;
        (procedural || typeof a.spiralItemCapacity === 'function' ? holders : gaps).push(a.id);
    }
    return { holders, gaps };
}

/**
 * Does a spiral world have a goal? `config.goalItem` says so explicitly (null:
 * no goal); otherwise the scenario pool asked for one (a victory item with a
 * positive count) or an in-quota substrate declares a `victoryItem`, as the
 * panel's completion item has always been resolved.
 */
export function spiralWorldHasGoal(config) {
    if (config.goalItem !== undefined) return config.goalItem != null;
    const itemLib = config.itemLib ?? DEFAULT_ITEMS;
    const pool = config.itemPool ?? {};
    if (Object.entries(pool).some(([id, n]) => Number(n) > 0 && isVictoryItem(id, itemLib))) return true;
    const quotas = config.growthParams?.substrateQuotas ?? {};
    return Object.entries(quotas)
        .some(([id, n]) => Number(n) > 0 && !!substrateRegistry.get(id)?.victoryItem);
}

/**
 * Plan the spiral's items: an array parallel to `sequence`, each entry the
 * items that cell holds (the goal last in its cell). Throws, naming the
 * shortfall, when the pool holds more regular items than the item-holding
 * cells have slots.
 */
export function planSpiralItems({ sequence, config, rng }) {
    const { growthParams = {} } = config;
    const maxItemsPerRegion = growthParams.maxItemsPerRegion ?? 2;
    const itemLib = config.itemLib ?? DEFAULT_ITEMS;
    const pool = goalItemPool(config.itemPool ?? {}, itemLib, false);
    const remaining = [];
    for (const [id, count] of Object.entries(pool)) {
        for (let k = 0; k < Number(count); k++) remaining.push(id);
    }
    // The seeded order: pick uniformly from what is left, one draw per item —
    // ScenarioPool.planPlacement's own draw, so a world whose pool the old
    // per-region deal emptied into its first holder (one item) keeps its bytes.
    const regular = [];
    while (remaining.length) regular.push(remaining.splice(Math.floor(rng.next() * remaining.length), 1)[0]);

    const ordinals = {};
    const caps = sequence.map((sub) => {
        const ordinal = ordinals[sub] ?? 0;
        ordinals[sub] = ordinal + 1;
        return spiralCellCapacity(sub, ordinal, maxItemsPerRegion);
    });
    const items = sequence.map(() => []);
    const holders = caps.map((c, i) => (c > 0 ? i : -1)).filter((i) => i >= 0);
    const room = [...caps];
    let goalCell = -1;
    if (spiralWorldHasGoal(config) && holders.length > 0) {
        goalCell = holders[holders.length - 1];
        room[goalCell] -= 1;
    }
    const slots = holders.reduce((n, i) => n + room[i], 0);
    if (regular.length > slots) {
        const gaps = [...new Set(sequence.filter((s, i) => caps[i] === 0))];
        throw new Error(`shuffled spiral: the item pool holds ${regular.length} item(s) but the regions that can `
            + `hold items have ${slots} slot(s)${goalCell >= 0 ? ' besides the goal' : ''} `
            + `(${holders.length} region(s), at most ${maxItemsPerRegion} each)`
            + (gaps.length ? `; ${gaps.join(', ')} region(s) hold no pool items` : '')
            + ' — raise maxItemsPerRegion, add regions, or take items out of the pool');
    }
    regular.forEach((item, k) => {
        const target = Math.floor((k * holders.length) / regular.length);
        let pick = -1;
        for (let step = 0; step < holders.length; step++) {
            const i = holders[(target + step) % holders.length];
            if (room[i] > 0) { pick = i; break; }
        }
        room[pick] -= 1;
        items[pick].push(item);
    });
    if (goalCell >= 0) items[goalCell].push(GOAL_ITEM);
    return items;
}

// The obstacles a procedural cell places beside its items: one per item, an
// obstacle whose single-item clear set is that item, while the pool still has
// one (ScenarioPool.planPlacement's pairing, without its item draw).
function pairedObstacles(items, obstacleBudget, obstacleLib) {
    const budget = { ...obstacleBudget };
    const out = [];
    for (const item of items) {
        for (const [obsId, obs] of Object.entries(obstacleLib)) {
            const clears = (obs.clear_set ?? []).some((combo) => combo.length === 1 && combo[0] === item);
            if (clears && (budget[obsId] ?? 0) > 0) {
                out.push(obsId);
                budget[obsId] -= 1;
                break;
            }
        }
    }
    return out;
}

// --- Spiral content sources (region-library C2) ---
//
// A "content source" supplies pre-existing region descriptors to the spiral
// driver BY ORDINAL — its Nth planned cell becomes its Nth entry — as opposed
// to a procedural substrate, which GROWS a region's geometry from the rng
// stream. The spiral loop resolves one per planned cell through this single
// seam: a content source `instantiate`s (drawing NO rng — the byte-identity
// discipline is that content slots consume none, procedural slots draw in the
// exact monolithic order), and everything else falls through to the
// rng-consuming procedural build path.
//
// Today the only content sources are zone-based substrates (jta), whose
// registry adapter exposes `zoneCount` (pool size) + `extractZoneRules`
// (the per-ordinal instantiate channel). The reframing is deliberately routed
// through an id → source resolver rather than an inline
// `typeof adapter.zoneCount === 'number'` test so that region-library F4 can
// register further content sources under synthetic ids (`library:<id>`) whose
// instantiated regions carry an ENTRY's own substrate at runtime. C3 names this
// "content source" contract in the substrate registry.
//
// region-library F4 adds a SECOND kind of content source: a loaded region
// library, keyed `library:<library_id>` in the quota, whose pool is the
// library's entries and whose instantiated regions carry an ENTRY's own
// substrate (a library maze region IS a maze region at runtime — nothing new to
// render, and the compiled world is fully self-contained: the library is a
// build-time source, absent from the sidecars). The library document rides
// `substrateConfig['library:<id>'].libraryDoc` (the same "presets carry config"
// convention as jta's datasetDoc), so a content source is built per generation
// from config without any global registration to unwind.
//
// Returns { poolSize, instantiate({ region_id, ordinal, regionSize, exitSides }) }
// or null for a procedural substrate (no zone pool).
function resolveSpiralContentSource(id, config = {}) {
    const adapter = substrateRegistry.get(id);
    if (adapter && typeof adapter.zoneCount === 'number') {
        return {
            poolSize: adapter.zoneCount,
            instantiate: ({ region_id, ordinal, regionSize, exitSides, itemsToPlace, goalOwned, held, introduced }) =>
                synthesizeZoneRegion({
                    substrate: id,
                    region_id,
                    zoneIdx: ordinal,
                    regionSize,
                    exitSides,
                    adapter,
                    itemsToPlace,
                    goalOwned,
                    held,
                    introduced,
                }),
        };
    }
    if (isLibrarySourceId(id)) {
        const doc = config?.growthParams?.substrateConfig?.[id]?.libraryDoc;
        if (doc == null) {
            throw new Error(
                `spiral content source '${id}': no libraryDoc in `
                + 'growthParams.substrateConfig — a selected library must ride the config');
        }
        return buildLibraryContentSource(id, doc);
    }
    return null;
}

// Synthetic content-source ids for loaded region libraries.
const LIBRARY_SOURCE_PREFIX = 'library:';

// Filler item stamped on a library slot the engine leaves un-itemed (v1 spiral:
// entries are "pure geometry + slots", so the engine owns items — it assigns a
// filler so the compiled world's item pool balances 1:1 with its locations, the
// same shape a procedural maze region has). Classified 'filler' by
// compileRegionGraph so it never inflates progression. Substrates whose entries
// carry their own canonical items (bounce) keep those.
export const LIBRARY_SLOT_FILLER_ITEM = 'Region Library Filler';
export function isLibrarySourceId(id) {
    return typeof id === 'string' && id.startsWith(LIBRARY_SOURCE_PREFIX);
}
export function librarySourceId(libraryId) {
    return `${LIBRARY_SOURCE_PREFIX}${libraryId}`;
}

// The entries a growth mode passes over because a placed copy would lose parts of the room (⚖ the maintainer 2026-12-19;
// the registry's `libraryEntryLoss`), each with its sentence. Asked once per generation, at the first slot: the answer is
// the room's own, whatever the slot.
function libraryLosses(entries) {
    let losses = null;
    return () => {
        losses ??= new Map(entries.flatMap((e) => {
            const loss = substrateRegistry.get(e.substrate)?.libraryEntryLoss?.(e);
            return loss ? [[e, libraryEntryLossSentence(e, loss, LOSS_PLACES.world)]] : [];
        }));
        return losses;
    };
}

// Build a content source backed by a loaded region-library document. Fit-based
// selection (§2c): an entry fits a slot iff the slot's required exitSides ⊆ the
// entry's exit_sides (surplus sides are walled off by wallOffUnusedExits).
// Prefer-least-used, tie-break by declaration order, repeat when the pool is
// exhausted (entries are a palette, not consumables — region_id namespacing
// makes repetition safe). Loud failure when no entry fits. The usage counter
// lives in this closure, so build a source ONCE per generation (realiseSpiralRegions
// memoizes). Instantiation draws no rng.
function buildLibraryContentSource(sourceId, doc) {
    const entries = Array.isArray(doc.entries) ? doc.entries : [];
    const losses = libraryLosses(entries);
    const usage = new Map(); // entry_id -> times used
    return {
        poolSize: entries.length,
        instantiate: ({ region_id, regionSize, exitSides, held = null, introduced = null }) => {
            const need = new Set(exitSides);
            const fitting = entries.filter((e) => {
                if (losses().has(e)) return false;
                // ⛓ F1 lab-maze-interior-exits (⚖ design-13): an entry with INTERIOR exits (teleporters / doors /
                //   seams, `interior_exits`) is never a candidate — the stitcher joins EDGE sides only, and today every
                //   such entry is a Seedling-derived room. Identity on every library without the field.
                if (e.interior_exits > 0) return false;
                const has = new Set(e.exit_sides ?? []);
                for (const s of need) if (!has.has(s)) return false;
                return true;
            });
            if (fitting.length === 0) {
                if (losses().size > 0) throw new Error(noRoomSuitsSentence([doc.name ?? doc.library_id], region_id, [...losses().values()]));
                throw new Error(
                    `${sourceId}: no entry fits slot sides [${[...need].join(',')}] `
                    + `for region '${region_id}' (library '${doc.name ?? doc.library_id}', `
                    + `${entries.length} entries)`);
            }
            // Least-used-then-declaration-order.
            let pick = fitting[0];
            let best = usage.get(pick.entry_id) ?? 0;
            for (const e of fitting) {
                const u = usage.get(e.entry_id) ?? 0;
                if (u < best) { best = u; pick = e; }
            }
            usage.set(pick.entry_id, (usage.get(pick.entry_id) ?? 0) + 1);
            const sub = getAdapter(pick.substrate);
            if (typeof sub.instantiateLibraryEntry !== 'function') {
                throw new Error(
                    `${sourceId}: substrate '${pick.substrate}' (entry '${pick.entry_id}') `
                    + 'has no instantiateLibraryEntry hook');
            }
            const region = sub.instantiateLibraryEntry(pick, {
                region_id, exitSides, regionSize, ...(held ? { held } : {}), ...(introduced ? { introduced } : {}),
            });
            // The engine owns items on "pure geometry" slots: stamp a filler on
            // any slot the substrate left un-itemed so the compiled pool balances
            // 1:1 with locations (a slot with no item is an unfillable location).
            for (const loc of region.extracted_rules?.locations ?? []) {
                if (loc.item == null) loc.item = LIBRARY_SLOT_FILLER_ITEM;
            }
            return region;
        },
    };
}

// Phase ③ of shuffled-spiral (the "regions" step): realise each planned cell
// into a region on a fresh grid, then run the whole-grid post-passes. Restores
// the post-shuffle rng from the plan so procedural substrates draw in the exact
// monolithic order (zone substrates draw none). Deterministic given the plan +
// config; the empty grid + ScenarioPool are re-created from config here (no rng),
// so the plan crosses a serialised boundary as plain data. Returns
// { grid, pool, stats, startCell } — the same shape arrangeShuffledSpiral did.
export function realiseSpiralRegions(plan, config) {
    const {
        itemPool = {},
        obstaclePool = {},
        itemLib: baseItemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        regionParams = {},
        growthParams = {},
        consumableTileOpts = null,
    } = config;
    const { regionSize } = config;
    const { assumeBidirectional = true } = growthParams;
    const {
        sequence, cells, startCell, gridDims,
    } = plan;

    const rng = createRng(0);
    rng.setState(plan.rngState); // post-shuffle position (continuous stream)

    // The item layer planned in ① (`planSpiralItems`). An envelope written
    // before the layer existed has none, so it is planned here, from the
    // restored stream, the same way.
    const cellItems = plan.items ?? planSpiralItems({ sequence, config, rng });
    if (cellItems.length !== cells.length) {
        throw new Error(`shuffled spiral: the item plan has ${cellItems.length} cell(s) but the layout has `
            + `${cells.length} — re-run ① arrange`);
    }
    const goalCell = cellItems.findIndex((list) => list.includes(GOAL_ITEM));
    // The goal's library row rides only the region that holds it.
    const itemLib = goalCell >= 0 ? withGoalItemDef(baseItemLib) : baseItemLib;

    const grid = new Grid(gridDims);
    // The pool only tracks the obstacles now: the items were dealt in ①.
    const pool = new ScenarioPool({
        items: itemPool, obstacles: obstaclePool, itemLib, obstacleLib,
    });
    // Per-content-source "Nth entry" counter, keyed by sequence id (a
    // substrate id, or a `library:<id>` content-source id under F4). Advanced
    // for every cell so a content source's ordinal is its running use count.
    const ordinalCounter = {};
    // Content sources are built ONCE per generation and reused across cells so a
    // library source's usage counter (prefer-least-used) persists (jta sources
    // are stateless; memoizing them is harmless).
    const sourceCache = {};
    const occupied = new Set(cells.map((c) => cellKey(c)));
    // Every note a content source attached to a region it built (a real room's
    // dropped surplus doors), surfaced on stats — never in the rules.json.
    const contentNotes = [];

    for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const substrate = sequence[i];
        const ordinal = ordinalCounter[substrate] ?? 0;
        ordinalCounter[substrate] = ordinal + 1;
        const itemsToPlace = cellItems[i] ?? [];

        // Sides whose geographic neighbor is in-bounds AND will hold
        // a spiral region (occupied set is the universe of cells).
        const exitSides = [];
        for (const side of SIDES) {
            const neighbor = grid.neighborCell(cell, side);
            if (!neighbor) continue;
            if (occupied.has(cellKey(neighbor))) exitSides.push(side);
        }

        const region_id = regionIdForCell(cell);
        const source = (sourceCache[substrate] ??= resolveSpiralContentSource(substrate, config) ?? null);
        // REGION HELD ITEMS: the arrival approximation, for content cells and
        // procedural cells alike (no rng; the grid as it stands before this cell).
        const held = heldFromArrivalInventory(grid);
        // ⛓ REGION INTRODUCED ITEMS (slice 2b): what stands at every other cell built so far.
        const introduced = introducedFromGrid(grid, region_id);
        let region;
        if (source) {
            // Content source: instantiate its Nth entry from the items it was
            // dealt. It draws no rng.
            region = source.instantiate({
                region_id, ordinal, regionSize, exitSides, itemsToPlace, goalOwned: goalCell >= 0, held, introduced,
            });
            if (region.notes?.length) contentNotes.push(...region.notes);
        } else {
            // Procedural substrate: grow geometry from the rng stream around
            // the cell's items and the obstacles they open.
            getAdapter(substrate); // preserve the "unregistered id" throw
            const arrival = accumulatedInventory(grid);
            region = buildSubstrateRegion({
                substrate,
                region_id,
                size: regionSize,
                entrances: [],
                exit_sides: exitSides,
                arrival_inventory: arrival,
                items_to_place: itemsToPlace,
                obstacles_to_place: pairedObstacles(itemsToPlace, pool.obstacles, obstacleLib),
                itemLib: i === goalCell ? itemLib : baseItemLib, obstacleLib, rng, params: regionParams,
                consumableTileOpts,
                held,
                introduced,
            });
            pool.markPlaced({ placed_obstacles: region.placed_obstacles });
        }
        noteRegionIntroduction(region, regionParams);
        assertSpiralCellItemsPlaced(region, itemsToPlace, substrate);
        grid.placeRegion(cell, region);
    }

    // The engine placed the goal: a victory item some other region placed on
    // its own (a known-gap substrate's table — omsi's Start Journey, a bounce
    // or runner zone, a library entry) becomes filler, so the world has ONE.
    if (goalCell >= 0) neutraliseForeignVictories(grid, regionIdForCell(cells[goalCell]), itemLib);

    // Resolve exit targets to neighbor region ids. Same pass the
    // grid-growth driver uses; it matches exits_placed to extracted exits
    // by ID, so zone regions' synthetic tile positions are irrelevant to it.
    stitchGrid(grid);
    if (assumeBidirectional) {
        reconcileBidirectionalExits(grid, 'add');
    }
    wallOffUnusedExits(grid);

    const stats = {
        regionsBuilt: cells.length,
        regionsSkipped: 0,
        teleportersPlaced: 0,
        stopReason: 'spiral_complete',
        substrateCounts: { ...ordinalCounter },
        ...(contentNotes.length ? { contentNotes } : {}),
    };
    // `goalItem`: what the completion condition names — the goal, when this
    // world has one (placed by the engine, or by a known-gap substrate's own
    // table when no region could hold it); null for a world without a goal.
    const goalItem = spiralWorldHasGoal(config) ? GOAL_ITEM : null;
    return {
        grid, pool, stats, startCell, goalItem,
    };
}

// A cell must hold every item it was dealt: a lost item would be a hole in the
// plan (and a lost goal an unbeatable world), so it is refused by name.
function assertSpiralCellItemsPlaced(region, itemsToPlace, substrate) {
    if (itemsToPlace.length === 0) return;
    const held = (region.extracted_rules?.locations ?? []).map((l) => l.item);
    const missing = [];
    const left = [...held];
    for (const item of itemsToPlace) {
        const k = left.indexOf(item);
        if (k < 0) missing.push(item);
        else left.splice(k, 1);
    }
    if (missing.length) {
        throw new Error(`shuffled spiral: ${substrate} region '${region.region_id}' was dealt `
            + `[${itemsToPlace.join(', ')}] but did not place [${missing.join(', ')}]`);
    }
}

// Every victory item outside the goal's region becomes filler: the registry
// entry's `fillerItem` when it declares one, else the engine's slot filler.
function neutraliseForeignVictories(grid, goalRegionId, itemLib) {
    for (const region of grid.allRegions()) {
        if (region.region_id === goalRegionId) continue;
        const adapter = substrateRegistry.get(region.substrate);
        const libs = [itemLib, adapter?.libraryItems].filter(Boolean);
        for (const loc of region.extracted_rules?.locations ?? []) {
            if (loc.item != null && libs.some((lib) => isVictoryItem(loc.item, lib))) {
                loc.item = adapter?.fillerItem ?? LIBRARY_SLOT_FILLER_ITEM;
            }
        }
    }
}

export function arrangeShuffledSpiral(config) {
    const plan = arrangeSpiralPlan(config);
    return realiseSpiralRegions(plan, config);
}

// --- Sphere-driven growth driver ---
//
// The sphere-plan-first wave grower
// (docs/json/developer/procgen/sphere-growth.md).
// Two phases:
//
//   buildSphereTree — pure bookkeeping: given the sphere plan, decide
//     every region up front (wave, items, entry gate, parent, side,
//     substrate). Wave 0 hosts sphere-1 items behind no gates; wave k
//     regions attach behind gates containing ≥1 sphere-k item (the
//     STRATIFICATION RULE that makes the plan an exact sphere-log
//     oracle); fillers carry no items. Because the whole tree is
//     decided before any geometry, every region is built ONCE with
//     all its exits known — this supersedes the plan doc's
//     stub-then-wall mechanism (no stubs needed; nothing is walled).
//
//   growSpheres — realise the tree in wave order on a Grid using the
//     same machinery as grid-growth (cell adjacency else teleporter,
//     back-exits, stitchGrid, wallOff). Maze regions realise gates
//     via placeFromRules (the top-down driver's requirement-targeted
//     path); zone-based substrates must expose generateZoneForSpecs.
//
// Gate composition is single-item in v1 (one sphere-k item per
// gate). Host selection respects substrate gate compatibility:
// adapter.gateableItems (when present) limits the gate vocabulary,
// and adapter.canHostExitGates(existingGates, newGate) lets a
// substrate veto structurally-unrealisable combinations (bounce's
// arrowless-exit rules). Gates are handed to substrates as term
// arrays [{ item, count }] — bounce realises non-ability (and
// count > 1) terms as authored bridge-evaluated locks rather than
// geometry (rule-gated portals/pickups), so any item can gate any
// substrate's exits.

// The tree build is split into three composable phases so the Procgen
// Pipeline panel can surface + edit it at the right altitude (②a/②b/②c).
// The split is byte-identity-preserving because of how the seeded rng is
// consumed: the fillerWaves draws happen UP FRONT (②a), the per-region
// substrate+wiring loop is rng-interleaved and incremental so it must stay
// fused (②b), and item round-robin consumes NO rng (②c — a pure final
// pass). buildSphereTree below re-composes them on one threaded rng, so the
// unedited pipeline reproduces the original single-pass output exactly.

/**
 * ②a — Allocate. Draw the up-front fillerWaves (the ONLY rng this phase
 * consumes) and compute the deterministic region count per wave. Leaves
 * rng advanced past the draws so ②b continues the same stream.
 * Returns { allocation: { regionsPerWave, fillersPerWave, fillerWaves }, rng }.
 * `fillerWaves` (raw draw order) is what ②b consumes; `fillersPerWave`
 * (per-wave aggregate) is the editor-facing view.
 */
export function allocateSphereTree(plan, opts = {}, rng) {
    const { maxItemsPerRegion = 2, fillerCount = 0 } = opts;
    const spheres = plan.spheres;
    const waves = spheres.length;
    // Region count per wave is deterministic: ceil(items / maxItemsPerRegion),
    // at least one (a wave must have somewhere to hang its items / children).
    const regionsPerWave = spheres.map(
        (s) => Math.max(1, Math.ceil(s.items.length / maxItemsPerRegion)));
    // Filler waves chosen up front so each wave knows its region count —
    // these draws must precede ②b's loop to keep the rng stream identical
    // to the original single-pass buildSphereTree.
    const fillerWaves = [];
    for (let i = 0; i < fillerCount; i++) {
        fillerWaves.push(Math.floor(rng.next() * waves));
    }
    // Per-wave aggregate (length = waves) for the allocation editor; ②b
    // still consumes fillerWaves (draw order) to preserve byte-identity.
    const fillersPerWave = regionsPerWave.map(() => 0);
    for (const fw of fillerWaves) fillersPerWave[fw] += 1;
    return { allocation: { regionsPerWave, fillersPerWave, fillerWaves }, rng };
}

/**
 * ②b — Topology. The interleaved per-region loop: substrate pick + host/gate
 * wiring + side assignment, consuming rng. Builds nodes WITHOUT items (those
 * come in ②c). Region N's host pick depends on regions 1..N-1's consumed
 * sides / childGates, so substrate and wiring CANNOT be separated without
 * reordering the shared rng stream — they stay fused here (substrate is still
 * editable in-place on the result). Returns
 * { nodes, substrateCounts, quotaFallbacks, rng }; nodes are in realisation
 * order (parents always precede children).
 *
 * Drives the wiring context over EVERY wave in order — byte-identical to the
 * prior single-function loop. The batched sphere-major driver instead drives
 * the context a batch of waves at a time (interleaving realisation), which is
 * why the per-wave step + state live in createSphereWiringContext.
 */
export function wireSphereTree(plan, allocation, opts = {}, rng) {
    const ctx = createSphereWiringContext(plan, allocation, opts, rng);
    for (let w = 0; w < plan.spheres.length; w++) ctx.wireWave(w);
    return {
        nodes: ctx.nodes,
        substrateCounts: ctx.substrateCounts,
        quotaFallbacks: ctx.quotaFallbacks(),
        rng,
    };
}

/**
 * Wire ONE batch of waves [waveStart, waveEnd) onto carried state, returning the
 * accumulated { nodes, substrateCounts, quotaFallbacks }. The batch-aware step
 * runner calls this per batch: `resume` is the prior batch's accumulated state,
 * and the caller restores `rng` to its post-previous-step position so the random
 * stream stays continuous across step + batch boundaries. waveStart=0 with no
 * resume over the full range reproduces wireSphereTree exactly.
 */
export function wireSphereWaves(plan, allocation, opts = {}, rng, {
    waveStart = 0, waveEnd = plan.spheres.length, resume = null,
} = {}) {
    const ctx = createSphereWiringContext(plan, allocation, opts, rng, resume);
    for (let w = waveStart; w < waveEnd; w++) ctx.wireWave(w);
    return {
        nodes: ctx.nodes,
        substrateCounts: ctx.substrateCounts,
        quotaFallbacks: ctx.quotaFallbacks(),
    };
}

/**
 * Stateful wiring context for ②b. Holds the growing node set, substrate
 * tallies and the cumulative-count table, and exposes `wireWave(w)` to attach
 * sphere w's regions (plus the fillers assigned to wave w) onto the nodes
 * built so far. Region N's host pick depends on regions 1..N-1's consumed
 * sides, so the context persists across batches — nodes / substrateCounts /
 * quotaFallbacks accumulate, and the rng is the single shared stream the
 * realiser also draws from.
 */
function createSphereWiringContext(plan, allocation, opts = {}, rng, resume = null) {
    const {
        revisitRatio = 0.25,
        substrateQuotas = null,
        startSubstrate = null,
        // World-level regionParams — passed to each host substrate's
        // structural hooks (backPortalGated / exitGateVeto / gateHostingHint)
        // so the grower's gate accounting matches what the substrate
        // realises, without the engine naming any substrate.
        regionParams = {},
        // Region-atlas Phase 6 (slice 2): pre-decided placements from the
        // sorter, `[{ entry_id, wave, gate, sourceId }]`. Absent (the default,
        // and every world with no atlas pool) ⇒ nothing below changes.
        atlasAssignments = null,
    } = opts;
    const spheres = plan.spheres;
    const waves = spheres.length;
    const { regionsPerWave, fillerWaves } = allocation;
    // With a sorter in play the atlas quota is the sorter's budget, not a draw:
    // leaving the id in the pick pool would place the same regions twice, once
    // at their honest wave and once wherever the shuffle put them.
    const pickQuotas = atlasAssignments
        ? Object.fromEntries(Object.entries(substrateQuotas ?? {})
            .filter(([id]) => !isAtlasSourceId(id)))
        : substrateQuotas;

    // Cumulative instance counts per sphere: cumCounts[k] maps item →
    // number of instances in spheres 1..k+1. A wave-w gate on item X
    // must demand the cumulative count through sphere w (a plain
    // Has(X) would be satisfied by an EARLIER instance of X, opening
    // the region a sphere early — the duplicate-instance oracle
    // failure). Single-instance items keep count 1 == plain Has.
    const cumCounts = [];
    {
        const running = new Map();
        for (const s of spheres) {
            for (const item of s.items) {
                running.set(item, (running.get(item) ?? 0) + 1);
            }
            cumCounts.push(new Map(running));
        }
    }

    // Resume state lets a batched, sphere-major driver wire one batch of waves
    // at a time across step boundaries: the accumulated nodes (with their
    // usedSides / childGates) + substrate tallies are passed back in, and the
    // rng is restored to its post-previous-batch position by the caller. Absent
    // (fresh) → the all-waves build, byte-identical.
    const substrateCounts = resume?.substrateCounts ?? {};
    // Regions that defaulted to 'maze' because every quota was already
    // filled — the plan needs more regions than the quotas allow.
    // Surfaced so the UI can warn loudly (a silent maze region in a
    // bounce-only world reads as a bug).
    let quotaFallbacks = resume?.quotaFallbacks ?? 0;
    const pickSub = (preferred = null) => {
        let sub = null;
        if (preferred && preferred !== 'auto') {
            const remaining = pickQuotas
                ? (pickQuotas[preferred] ?? 0) - (substrateCounts[preferred] || 0)
                : 1;
            if (remaining > 0) sub = preferred;
        }
        if (!sub && pickQuotas) {
            sub = pickSubstrateWithQuota(pickQuotas, substrateCounts, rng);
            if (!sub) quotaFallbacks += 1;
        }
        if (!sub) sub = DEFAULT_SUBSTRATE_ID;
        substrateCounts[sub] = (substrateCounts[sub] || 0) + 1;
        return sub;
    };

    const nodes = resume?.nodes ?? [];
    const addNode = ({
        wave, gate, gateCounts = {}, parent, substrate, isFiller = false, atlasEntry = null,
        gateRule = null, exitEnvelope = null,
    }) => {
        const node = {
            index: nodes.length,
            wave,
            gate,             // entry-gate item names ([] = ungated)
            gateCounts,       // item → required count (> 1 only for
                              // multi-instance items; emitted as
                              // Has(item, count) — the count gate)
            // An AUTHORED entry gate (region-atlas): the real game's own rule
            // for getting in, which the compiled world carries VERBATIM rather
            // than re-synthesised from `gate`. Set only for atlas nodes, so
            // every other world takes the sphereGateRule path unchanged — and
            // it matters because a re-synthesis would narrow an OR to the one
            // branch the sorter scheduled and kill the other.
            ...(gateRule ? { gateRule } : {}),
            parent,           // parent node index (null for the root)
            side: null,       // side ON THE PARENT hosting this child
            substrate,
            items: [],        // [{ id, item }] location specs
            isFiller,
            childGates: [],
            usedSides: new Set(),
            // Which atlas region the sorter pinned to this node; the realiser
            // claims exactly that entry rather than fit-selecting one.
            ...(atlasEntry ? { atlasEntry } : {}),
            // The pinned entry's outbound exits, in the order the substrate hook
            // hands them to child sides — so the planner knows which of the real
            // map's doors each child will land behind, and what that door costs.
            ...(exitEnvelope ? { exitEnvelope } : {}),
        };
        if (parent != null) {
            const host = nodes[parent];
            const free = SIDES.filter((s) => !host.usedSides.has(s));
            node.side = free[Math.floor(rng.next() * free.length)];
            host.usedSides.add(node.side);
            // childGates carry counts as [{ item, count }] terms so
            // substrate vetoes can tell physics gates (count 1
            // abilities) from authored locks.
            const gateTerms = gate.map((item) => ({
                item, count: gateCounts[item] ?? 1,
            }));
            host.childGates.push(gateTerms);
            node.usedSides.add(OPPOSITE_SIDE[node.side]);
            // The region's GUARANTEED BACK PORTAL is structurally a
            // gate it must realise (requirement = its entry gate: a
            // branch tip when that contains an arrow, the on-column
            // top otherwise). Seed it so canHostExitGates accounts
            // for it when child gates are assigned — e.g. an
            // arrowless-entered bounce region's top slot is taken,
            // so it can host no arrowless child gate. Inert for
            // substrates without the veto hook (maze walks back via
            // its entrance tile).
            //
            // EXCEPT when the substrate UNGATES its back portal (braid
            // bounce — see backPortalGated / generateRegionZoneGen): it
            // then occupies no gate slot, and counting it here would
            // falsely consume the region's one arrowless slot and abort
            // growth. Default (maze, column bounce): the back portal is a
            // gate, so seed it.
            const backGated = substrateRegistry.get(substrate)
                ?.backPortalGated?.(regionParams) ?? true;
            if (backGated) {
                node.childGates.push(gateTerms);
            }
        }
        nodes.push(node);
        return node;
    };

    // How many children this host already has. Every non-root node pre-seeds the
    // side it came IN through, so its child count is one less than its used
    // sides — and that number is the index of the next envelope slot.
    const childSlotIndex = (host) => host.usedSides.size - (host.parent == null ? 0 : 1);

    const canHost = (host, gateTerms) => {
        if (host.usedSides.size >= 4) return false;
        // A library content source (region-library F6a) hosts ANY gate — the gate
        // rides as an access_rule OVERLAY on the exit, and a maze room gets it as a
        // lock on its floor too (`lockPlannedExits`). Bounded here only by the
        // 4-side budget above; the entry choice refuses a room it can't suit.
        if (isLibrarySourceId(host.substrate)) return true;
        // An ATLAS region hosts children ON THE REAL MAP'S OWN DOORS. v1 declined
        // outright, because the planner could not know which exit the
        // fit-selector would hand a child. A SORTED node has no such gap: the
        // sorter pins the entry, and the substrate hook assigns exits to child
        // sides in payload order, so this host knows exactly which door the next
        // child gets — that is what `exitEnvelope` is. The bound below is HARD
        // rather than advisory: `reserve()` THROWS past `entry.exits.length`, so
        // a tree built beyond the envelope would die at realisation.
        //
        // Which gate that door implies is decided in gateChoicesFor; the envelope
        // is absent for an atlas node the QUOTA route placed (no pinned entry),
        // so that route keeps the v1 leaf behaviour.
        if (isAtlasSourceId(host.substrate)) {
            const slot = host.exitEnvelope?.[childSlotIndex(host)];
            return !!slot && slot.hostable !== false;
        }
        const adapter = substrateRegistry.get(host.substrate);
        if (!adapter) return false;
        const gateable = adapter.gateableItems ?? null;
        // A substrate with a declared gate vocabulary can only realise
        // gates on those items. Bounce now declares null — authored
        // bridge-evaluated locks cover the full vocabulary including
        // count gates (rule-gated portals, priority #2); the check
        // remains for future fixed-zone substrates (e.g. JtA).
        if (gateable && gateTerms.some(({ item }) => !gateable.includes(item))) {
            return false;
        }
        // The substrate picks its structural gate-hosting veto from the
        // regionParams (bounce: a STRICTER nested-chain veto for braid,
        // the arrowless-top veto for column). Without the right veto the
        // grower composes regions the layout can't realise. Falls back to
        // a plain canHostExitGates when the substrate declares no selector.
        const veto = adapter.exitGateVeto?.(regionParams) ?? adapter.canHostExitGates;
        if (typeof veto === 'function'
                && !veto([...host.childGates], gateTerms)) {
            return false;
        }
        return true;
    };

    // Pick (host, gate) for a wave-w attachment. Wave 0 attaches
    // ungated to wave-0 hosts; wave k ≥ 1 gates on one sphere-k item.
    // revisitRatio steers toward older hosts (the "come back with the
    // new item" texture); the frontier pool falls back either way.
    // `gateWave` overrides which sphere supplies the gate items —
    // fillers carry no items, so wave-0 fillers gate on sphere-1
    // items instead of [] (an arrowless [] gate would fight the back
    // portal for the host's single arrowless slot on substrates like
    // bounce). The CHILD's substrate doesn't constrain the gate:
    // bounce realises any entry gate's back portal via authored
    // locks (anyone inside satisfies the entry gate by construction).
    const pickHostAndGate = (wave, {
        gateWave = wave, fixedGate = null, fixedCounts = null, fixedRule = null,
    } = {}) => {
        // Required count for a gate item at this gate's sphere: the
        // cumulative instance count through sphere gateWave (1 for
        // single-instance items — the common case). An atlas gate may ALSO
        // demand a count of its own (`Has(x, 2)` in the map's own row); the
        // stricter of the two is the one the accounting must see.
        const cum = gateWave > 0 ? cumCounts[gateWave - 1] : null;
        const gateCount = (item) => Math.max(cum?.get(item) ?? 1, fixedCounts?.[item] ?? 1);
        // `fixedGate` (region-atlas Phase 6): the sorter already decided this
        // node's gate — it IS the real game's requirement for getting in — so
        // there is nothing to choose, only a host that can carry it. `fixedRule`
        // is that requirement's AUTHORED form, which is what the compiled world
        // ends up gating on; `gate` is the item-level view the accounting and
        // the substrate vetoes see.
        const gateChoices = fixedGate
            ? [{ gate: fixedGate, rule: fixedRule }]
            : (gateWave === 0
                ? [{ gate: [], rule: null }]
                : rng.shuffle([...new Set(spheres[gateWave - 1].items)])
                    .map((item) => ({ gate: [item], rule: null })));
        // Which gates a given HOST can offer. Every host but a sorted atlas
        // region offers the drawn choices unchanged — so nothing about a
        // non-atlas world moves, rng included (the shuffle above is still
        // consumed exactly once per call, before any host is considered).
        //
        // A sorted atlas region offers what the real map's next door offers. The
        // realised exit rule is that door's rule AND the child's gate, so the
        // whole question is when the COMPOSITION opens — it must be exactly the
        // child's own gate sphere, or the plan and the world disagree:
        //   - a door another exit already shares a CELL with (`hostable: false`)
        //     → refused. One cell leading two places is one dead connection.
        //   - a door that opens LATER than this gate → refused. Composing would
        //     drag the child past the wave the plan gave it.
        //   - a door whose rule is out of VOCABULARY → refused. Its sphere is
        //     unknowable, so nothing can be reasoned about a child behind it.
        //   - a door that opens EXACTLY at this gate's sphere, for a child with
        //     no gate of its own → the map's own charge for the crossing IS the
        //     child's gate. Nothing synthetic is added to a real door.
        //   - anything else (a FREE door, or one that opens earlier) → the usual
        //     drawn gate, or an atlas child's own entry requirement, ANDed onto
        //     whatever the door already charges. That is the composition path
        //     Phase 6 could only drive directly; growth reaches it now.
        const gateChoicesFor = (host) => {
            if (!isAtlasSourceId(host.substrate)) return gateChoices;
            const slot = host.exitEnvelope?.[childSlotIndex(host)];
            if (!slot || slot.hostable === false) return [];
            if (slot.wave == null || slot.wave > gateWave) return [];
            if (!fixedGate && slot.access_rule != null && slot.wave === gateWave) {
                return [{ gate: slot.gate, rule: slot.access_rule, counts: slot.gateCounts }];
            }
            // The plan may add no lock to this door (`envelopeFor`): only a child that brings none may hang here.
            if (slot.ownRuleOnly) return gateChoices.filter((c) => c.gate.length === 0 || (c.rule && rulesEqual(c.rule, slot.access_rule)));
            return gateChoices;
        };
        const eligible = nodes.filter((h) => h.usedSides.size < 4
            && (gateWave === 0 ? h.wave === 0 : true));
        const older = eligible.filter((h) => h.wave < wave - 1);
        const frontier = eligible.filter((h) => h.wave >= wave - 1);
        const useOlder = older.length > 0 && rng.next() < revisitRatio;
        const pools = useOlder ? [older, frontier] : [frontier, older];
        for (const pool of pools) {
            for (const host of rng.shuffle([...pool])) {
                for (const choice of gateChoicesFor(host)) {
                    const countOf = (item) => Math.max(
                        gateCount(item), choice.counts?.[item] ?? 1);
                    const gateTerms = choice.gate.map((item) => ({
                        item, count: countOf(item),
                    }));
                    if (canHost(host, gateTerms)) {
                        return {
                            host,
                            gate: choice.gate,
                            gateCounts: Object.fromEntries(
                                choice.gate.map((item) => [item, countOf(item)])),
                            gateRule: choice.rule ?? null,
                        };
                    }
                }
            }
        }
        // Append each active substrate's gate-hosting guidance (the
        // realisable-gate constraints are the substrate's, not the
        // engine's).
        const hintIds = new Set([
            ...nodes.map((n) => n.substrate),
            ...(startSubstrate ? [startSubstrate] : []),
            ...Object.keys(substrateQuotas ?? {}),
        ]);
        const hints = [...new Set([...hintIds]
            .map((id) => substrateRegistry.get(id)?.gateHostingHint?.(regionParams))
            .filter(Boolean))];
        // Atlas sources have no registry entry, so their (deliberate) refusal to
        // host would otherwise be an unexplained wall.
        if ([...hintIds].some(isAtlasSourceId)) {
            hints.push('A region-atlas region hosts children only on the real map\'s own exits: '
                + 'as many as the pinned entry has, and a GATED one only for a child whose gate '
                + 'sphere is when that crossing opens (a region the QUOTA route placed pins no '
                + 'entry at all and hosts nothing). Raise the non-atlas quota or fillerCount to '
                + 'give the tree more to hang on.');
        }
        throw new Error(`growSpheres: no host can realise a wave-${wave} entry gate.`
            + (hints.length ? ` ${hints.join(' ')}` : ''));
    };

    // Attach sphere w's regions (then the fillers assigned to wave w) onto the
    // nodes built so far. Called per wave in order by wireSphereTree, or a
    // batch at a time by the batched driver — same body, same rng order.
    const wireWave = (w) => {
        const hostingRegions = regionsPerWave[w];
        for (let i = 0; i < hostingRegions; i++) {
            if (w === 0 && i === 0) {
                addNode({
                    wave: 0, gate: [], parent: null,
                    substrate: pickSub(startSubstrate),
                });
                continue;
            }
            const substrate = pickSub();
            const { host, gate, gateCounts, gateRule } = pickHostAndGate(w);
            addNode({ wave: w, gate, gateCounts, gateRule, parent: host.index, substrate });
        }
        // Fillers assigned to this wave attach like regular wave
        // regions but carry no items — so their gates are free to use
        // sphere-1 items even at wave 0 (no stratification impact).
        for (const fw of fillerWaves) {
            if (fw !== w) continue;
            const substrate = pickSub();
            const { host, gate, gateCounts, gateRule } = pickHostAndGate(w, {
                gateWave: w === 0 && waves > 1 ? 1 : w,
            });
            addNode({
                wave: w, gate, gateCounts, gateRule, parent: host.index, substrate,
                isFiller: true,
            });
        }
        // Pre-built ATLAS regions the sorter assigned to this wave (region-atlas
        // Phase 6). They come LAST so the draw order of everything above is
        // untouched, they carry no items (a real map offers exactly the
        // locations it was marked with, which the round-robin knows nothing
        // about), and their gate is the map's own entry requirement rather than
        // one drawn from the sphere.
        for (const a of atlasAssignments ?? []) {
            if (a.wave !== w) continue;
            const { host, gate, gateCounts } = pickHostAndGate(w, {
                gateWave: w,
                fixedGate: a.gate,
                fixedCounts: a.gateCounts ?? null,
                fixedRule: a.gateRule ?? null,
            });
            substrateCounts[a.sourceId] = (substrateCounts[a.sourceId] || 0) + 1;
            addNode({
                wave: w, gate, gateCounts, parent: host.index, substrate: a.sourceId,
                isFiller: true, atlasEntry: a.entry_id, gateRule: a.gateRule ?? null,
                exitEnvelope: a.exitEnvelope ?? null,
            });
        }
    };

    return { nodes, substrateCounts, wireWave, quotaFallbacks: () => quotaFallbacks };
}

/**
 * ②c — Item placement. Round-robin each sphere's items across that sphere's
 * hosting (non-filler) regions, in realisation order. Consumes NO rng, so
 * moving all item assignment to this final pass is byte-identical to the
 * original interleaved placement. Mutates `nodes[i].items` and returns nodes.
 */
export function placeSphereTreeItems(plan, nodes) {
    const spheres = plan.spheres;
    for (let w = 0; w < spheres.length; w++) {
        // The wave's hosting regions are its non-filler nodes, in insertion
        // order (== the original per-wave `waveNodes`). Fillers carry no items.
        const waveNodes = nodes.filter((n) => n.wave === w && !n.isFiller);
        if (waveNodes.length === 0) continue; // edited allocation: nowhere to host
        spheres[w].items.forEach((item, idx) => {
            const node = waveNodes[idx % waveNodes.length];
            node.items.push({ id: `loc_${node.items.length}`, item });
        });
    }
    return nodes;
}

/**
 * Rebuild a live step-runner envelope from a FINISHED sphere-growth rules.json —
 * the foundation for appending a sphere to a world you only have as compiled
 * rules.json (no saved envelope). Reconstructs the grid by deserialising each
 * region's playable_payload and re-deriving its extracted_rules
 * (adapter.deserializeWorld + extractPathsAndObstacles, so existing geometry is
 * PRESERVED), rehydrates the node tree from procgen_metadata.sphere_tree (cells
 * included), and recovers the config (seed, completion item, item pool, region
 * size) from the rules.json. The returned envelope is marked complete, so
 * appendSphere can grow straight onto it.
 *
 * A ZONE substrate (e.g. bounce) has no extractPathsAndObstacles: its rooms take their places, exits and rules from the
 * file's region, and their settings as `openedRooms.openRoomsOfFile` finds them. `opts` overrides recovered/defaulted config (regionSize,
 * regionParams, substrateQuotas, maxItemsPerRegion, …).
 */
/**
 * ⛓⛓⛓ APWORLD EDITOR HUB slice H5 — **THE REBUILD'S REFUSALS, SPELLED ONCE.**
 * `rebuildEnvelopeFromRulesJson` throws these, and `sphereRebuildRefusal` asks
 * the same four questions WITHOUT building anything, so a caller that only
 * wants to know *"can this document be appended to"* — the pipeline panel
 * answering a hand-off from the APWorld editor — gets the engine's own sentence
 * rather than a second copy of the predicate that would drift from it.
 *
 * ⛔ The two must never diverge, which is why they are the SAME strings and not
 * two tables that happen to agree today.
 */
const SPHERE_REBUILD_REFUSALS = Object.freeze({
    notSphere: () => 'rebuildEnvelopeFromRulesJson: not a sphere-growth rules.json',
    noTree: () => 'rebuildEnvelopeFromRulesJson: rules.json lacks procgen_metadata.'
        + 'sphere_tree / sphere_plan — regenerate it with a current build, or append '
        + 'from a saved envelope',
    missingSidecar: (regionId) => `rebuildEnvelopeFromRulesJson: region ${regionId} `
        + 'missing from preset_sidecars',
    /**
     * ⚖ the maintainer 2026-12-22 ("say it plainly"): shown as it is, so it carries no function name. `taken`: said after
     * a dash about a world the panel does take (the hand-off), so it doesn't say that the world can't be opened.
     */
    unreadableRooms: (labels, taken = false) => {
        const kinds = labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
        return `${taken ? 'this' : 'This'} world has ${kinds} rooms, and those can't be read back from a finished file yet${
            taken ? '' : ', so it can\'t be opened here'}.`;
    },
    /**
     * ⛓ C1 — the region's own substrate REFUSED its payload (its
     * `deserializeWorld` threw; the sentence is the entry's, through
     * `deserializeRefusalSentence`). A rebuild cannot skip a node of the
     * sphere tree, so the document is refused by name. ⚠ `sphereRebuildRefusal`
     * does NOT ask this one: it deserializes nothing by design, so a document
     * it offers may still be refused here — at the press, by this sentence.
     */
    unreadablePayload: (sentence) => `rebuildEnvelopeFromRulesJson: ${sentence}`,
    /**
     * A teleporter node whose parent's payload carries no forward exit on the
     * node's side pointing at it. The teleporter table is keyed by EXIT, so the
     * rebuild has to name the exit; guessing one would re-point a sibling.
     */
    noParentExit: (parentId, side, childId) => `rebuildEnvelopeFromRulesJson: region `
        + `${parentId} has no exit on side ${side} leading to ${childId}, so its `
        + 'teleporter cannot be rebuilt',
    /**
     * ⛓ M1 (R8) — a top-down world whose Menu fed SEVERAL roots (one per Menu
     * exit the BFS did not reach). The rebuild keeps one start and the sphere
     * compile re-emits a synthetic one-exit Menu, which would orphan every other
     * root; refused by name rather than rebuilt wrong. Re-realise it top-down.
     */
    multiRoot: (count) => `rebuildEnvelopeFromRulesJson: the sphere tree has ${count} roots `
        + '(a top-down Menu hub) — the sphere rebuild keeps ONE start and would orphan the '
        + 'others; realise it top-down instead',
});

/** ⛓ M1 — how many parent-less nodes (roots) a compact sphere tree holds. */
function sphereTreeRootCount(treeMeta) {
    return (treeMeta?.nodes ?? []).filter((n) => n.parent == null).length;
}

/**
 * The forward exit of a placed parent region that leaves on `node.side` for
 * `node`'s region — the exit id that node's teleporter is keyed by (the sphere
 * rebuild sets it, `truncateSphereWorld` deletes it). Matched on side AND
 * target, so two teleporters on one side stay two. null when none.
 */
export function parentExitIdTowardChild(parentRegion, node) {
    const exits = getRegionExits(parentRegion);
    const entries = exits instanceof Map ? [...exits.entries()]
        : (exits ?? []).map((e) => [e.exit_id, e]);
    const childId = nodeRegionId(node);
    const hit = entries.find(([, e]) => !e.isBackExit && e.side === node.side
        && e.targetRegion === childId);
    return hit ? hit[0] : null;
}

/**
 * Whether every node of a sphere tree still stands where the tree says: its region at its cell, its parent's exit on
 * its side, and that link either adjacent on the side or flagged a teleporter. False once a room or an exit was moved
 * by hand: the tree doesn't flag the links a move turns into teleporters, so rooms built again after it lose them.
 */
export function sphereTreeMatchesGrid(grid, nodes) {
    return nodes.every((node) => {
        if (!node.cell) return true;
        if (grid.getRegion(node.cell)?.region_id !== nodeRegionId(node)) return false;
        const parent = node.parent == null ? null : nodes[node.parent];
        if (!parent?.cell) return true;
        const parentRegion = grid.getRegion(parent.cell);
        if (!parentRegion || parentExitIdTowardChild(parentRegion, node) == null) return false;
        return !!node.isTeleporter || linkIsAdjacentOnSide(grid, parent.cell, node.side, node.cell);
    });
}

/**
 * Give each rebuilt region the `exits_placed` list its generator gave it: one row per exit that leads to a child in
 * the tree (teleporter children too, never a back-exit), in the region's own order, with a tile only where the
 * substrate stores exits as tiles. `exits_placed_rebuilt` marks these regions for `dropRebuiltExitsPlaced`.
 */
function restoreExitsPlaced(grid, nodes) {
    const childExits = new Map();
    for (const node of nodes) {
        const parent = node.parent == null ? null : nodes[node.parent];
        if (!node.cell || !parent?.cell) continue;
        const parentRegion = grid.getRegion(parent.cell);
        if (!childExits.has(parentRegion)) childExits.set(parentRegion, new Set());
        childExits.get(parentRegion).add(parentExitIdTowardChild(parentRegion, node));
    }
    for (const region of grid.allRegions()) {
        const exits = getRegionExits(region);
        // By the exit's key, as `parentExitIdTowardChild` answers: a loaded record needn't carry its own id.
        const entries = exits instanceof Map ? [...exits.entries()] : (exits ?? []).map((e) => [e.exit_id, e]);
        region.exits_placed = entries.filter(([id]) => childExits.get(region)?.has(id)).map(([id, e]) => ({
            exit_id: id,
            side: e.side,
            ...(carriesExitTiles(region.substrate) ? { tile_position: { x: e.x, y: e.y } } : {}),
        }));
        region.exits_placed_rebuilt = true;
    }
}

/**
 * Take the lists `restoreExitsPlaced` gave away again, when a room or an exit was moved after the file was opened: an
 * append then stops, as it does for a file saved after such a move, instead of building rooms whose links are lost.
 */
export function dropRebuiltExitsPlaced(grid) {
    for (const region of grid.allRegions()) if (region.exits_placed_rebuilt) delete region.exits_placed;
}

/**
 * The substrate a node's room is really in. A room from a pack or a region atlas has its source's id in the tree
 * (`library:<id>`, `atlas:<game>`), which no substrate has: the room's own is in its sidecar (undefined in a damaged
 * file without it; the rebuild refuses that by name).
 */
const isSourceRoom = (node) => isLibrarySourceId(node.substrate) || isAtlasSourceId(node.substrate);
const roomSubstrateOf = (node, sidecar) => (isSourceRoom(node) ? sidecar?.substrate : node.substrate);

/**
 * Give a rebuilt pack or atlas room back what its payload doesn't hold: each place's name and item, and the rules of its
 * places and exits (a gate is laid over such a room, not built into it). Names and rules come from the file's region;
 * items from `canonical_placements`, which agrees with what the other rooms of the file read from their payloads, and
 * from the file's region where that has no entry. A place or exit the file doesn't name keeps what the room says.
 */
function restoreSourceRoomRules(extracted, sidecar, fileRegion, placements) {
    const nameAt = new Map((sidecar.playable_payload?.items ?? []).map((i) => [`${i.x},${i.y}`, i.locationName]));
    const places = new Map((fileRegion?.locations ?? []).map((l) => [l.name, l]));
    const exits = new Map((fileRegion?.exits ?? []).map((e) => [e.name, e]));
    for (const loc of extracted.locations) {
        const name = nameAt.get(`${loc.position?.x},${loc.position?.y}`)
            ?? loc.global_name ?? makeLocationName(extracted.region_id, loc.id, loc.position);
        const place = places.get(name);
        if (!place) continue;
        loc.global_name = name;
        loc.item = placements?.[name] ?? place.item?.name ?? null;
        if (place.access_rule) loc.access_rule = place.access_rule;
    }
    for (const exit of extracted.exits) {
        const rule = exits.get(exit.id)?.access_rule;
        if (rule) exit.access_rule = rule;
    }
}

/**
 * The sentence for a world with rooms that can't be read back from its file (their substrate has no
 * `deserializeWorld`), naming every such kind by its registry label; null when there is none.
 * `opts.taken`: the short form, for a world that is taken all the same (`SPHERE_REBUILD_REFUSALS.unreadableRooms`).
 */
export function unreadableRoomsSentence(rulesJson, opts = {}) {
    const playerId = opts.playerId ?? '1';
    const sidecars = rulesJson?.preset_sidecars?.[playerId] ?? {};
    const labels = new Set();
    for (const node of rulesJson?.procgen_metadata?.[playerId]?.sphere_tree?.nodes ?? []) {
        const entry = node.cell ? substrateRegistry.get(roomSubstrateOf(node, sidecars[nodeRegionId(node)])) : null;
        if (entry && typeof entry.deserializeWorld !== 'function') {
            labels.add(entry.label ?? entry.id);
        }
    }
    return labels.size > 0 ? SPHERE_REBUILD_REFUSALS.unreadableRooms([...labels], opts.taken) : null;
}

/**
 * ⛓⛓ **WHY THIS DOCUMENT CANNOT BE APPENDED TO, OR `null` WHEN IT CAN.** Pure,
 * cheap (it deserializes nothing — it only asks each placed node's adapter
 * whether it declares the two functions the rebuild calls), and it is the
 * predicate a UI should show BEFORE offering "append a sphere".
 *
 * ⚠ It answers about the SPHERE path only. A document it refuses may still be
 * realisable top-down: `layoutTopDown` re-realises every region from scratch
 * off the `regions` block and never reads a sidecar.
 *
 * @param {object} rulesJson
 * @param {{playerId?: string, taken?: boolean}} [opts] `taken`: see `unreadableRoomsSentence`
 * @returns {string|null} the refusal, verbatim as the rebuild would throw it (without `taken`)
 */
export function sphereRebuildRefusal(rulesJson, opts = {}) {
    const playerId = opts.playerId ?? '1';
    const meta = rulesJson?.procgen_metadata?.[playerId];
    if (meta?.driver !== 'sphere-growth' && meta?.driver !== 'top-down-sphere') {
        return SPHERE_REBUILD_REFUSALS.notSphere();
    }
    if (!meta.sphere_tree || !meta.sphere_plan) return SPHERE_REBUILD_REFUSALS.noTree();
    const roots = sphereTreeRootCount(meta.sphere_tree);
    if (roots > 1) return SPHERE_REBUILD_REFUSALS.multiRoot(roots);
    const sidecars = rulesJson.preset_sidecars?.[playerId] ?? {};
    for (const node of meta.sphere_tree.nodes ?? []) {
        if (!node.cell) continue;
        const region_id = nodeRegionId(node);
        if (!sidecars[region_id]) return SPHERE_REBUILD_REFUSALS.missingSidecar(region_id);
        try {
            getAdapter(roomSubstrateOf(node, sidecars[region_id]));
        } catch (e) {
            // ⛔ VERBATIM, not translated. An UNREGISTERED substrate is not a
            //   ZONE substrate — the first is "nobody imported that library",
            //   the second is "this world's geometry cannot be recovered" —
            //   and the rebuild would surface `getAdapter`'s own sentence here.
            return e.message;
        }
    }
    return unreadableRoomsSentence(rulesJson, { playerId, taken: opts.taken });
}

/**
 * ⛓⛓ CONCEPT LIBRARY T0b — **THE WORLD'S CONCEPTS, RECORDED AND READ BACK.**
 * A world that names concepts (`regionParams.concepts`, written by
 * `sphereConfigHooks.assembleRegionParams` only when non-empty) records them in
 * its slot's `procgen_metadata` block as `concepts`, so a rebuild from the
 * compiled `rules.json` hands them back to the placers: an appended sphere's
 * gates are realised as the world's concepts, not as plain logic gates.
 * ⛔ An empty or absent list writes NOTHING and reads back nothing, so every
 * world that names no concept records and rebuilds byte-identically.
 */
export const RECORDED_CONCEPTS_KEY = 'concepts';

/** `{concepts: [...]}` for the metadata block when the params name any concept, else `{}`. */
export function recordedConceptsOf(regionParams) {
    const list = regionParams?.concepts;
    return Array.isArray(list) && list.length ? { [RECORDED_CONCEPTS_KEY]: [...list] } : {};
}

/**
 * The rebuild's `regionParams`: the caller's (or `{}`), with a recorded
 * concept list laid UNDER it — a caller that passes its own `concepts` wins.
 * ⛓ CONTENT SETS C3 — the recorded content list (`procgen_metadata[p].content`)
 * comes back the same way, as `regionParams.content`; a caller's own wins. The
 * loaded set does not: the rebuild is synchronous, so its caller awaits
 * `worldContent.attachContentSet` before it generates (an append).
 * ⛓ CONTENT SETS PL-1 — `exists` and `numbers` (Z.5) come back the same way, validated by name.
 * Nothing recorded ⇒ exactly `opts.regionParams ?? {}`, as before T0b.
 */
export function rebuildRegionParams(meta, optsRegionParams) {
    const recorded = {
        ...recordedConceptsOf({ concepts: meta?.[RECORDED_CONCEPTS_KEY] }),
        ...recordedContentOf({
            [RECORDED_CONTENT_KEY]: meta?.[RECORDED_CONTENT_KEY], ...recordedWorldSettingsOf(meta),
            // ⛓ CONTENT SETS GEN-1 — a substrate's own recorded settings (the maze's biome) come back as they went.
            ...Object.fromEntries(recordedRegionParamKeys().filter((k) => meta?.[k] !== undefined).map((k) => [k, meta[k]])),
        }),
    };
    if (!Object.keys(recorded).length) return optsRegionParams ?? {};
    return { ...recorded, ...(optsRegionParams ?? {}) };
}

export function rebuildEnvelopeFromRulesJson(rulesJson, opts = {}) {
    const playerId = opts.playerId ?? '1';
    const meta = rulesJson?.procgen_metadata?.[playerId];
    // 'top-down-sphere' is a top-down realisation enriched with sphere
    // metadata from an authoritative sphere log (§3) — it carries the same
    // sphere_tree + sphere_plan + procedural (maze) substrates this path
    // needs, so accept it alongside born sphere-growth.
    const refusal = sphereRebuildRefusal(rulesJson, { playerId });
    if (refusal) throw new Error(refusal);
    const plan = meta.sphere_plan;
    const treeMeta = meta.sphere_tree;
    const sidecars = rulesJson.preset_sidecars?.[playerId] ?? {};
    const itemLib = opts.itemLib ?? DEFAULT_ITEMS;
    const obstacleLib = opts.obstacleLib ?? DEFAULT_OBSTACLES;

    // Rehydrate nodes (usedSides Set; cell carried in the compact tree).
    const nodes = treeMeta.nodes.map((n) => ({
        ...n, usedSides: new Set(n.usedSides ?? []), ...(n.cell ? { region_id: nodeRegionId(n) } : {}),
    }));

    // Size the grid from grid_dims (or the node cells), then rebuild each region.
    // ⛓ S2: the box is anchored at the slot's `grid_origin` (else (0,0), as `grid_dims` is written), spans
    //   `grid_dims` from there, and is widened to every node cell on either side; floored at 5 as before. For a
    //   document without `grid_origin` (every committed one) that is width = max(grid_dims, gx + 1): unchanged.
    const origin = isSignedCell(meta.grid_origin) ? meta.grid_origin : { gx: 0, gy: 0 };
    let minX = origin.gx;
    let minY = origin.gy;
    let maxX = origin.gx + (meta.grid_dims?.width ?? 0) - 1;
    let maxY = origin.gy + (meta.grid_dims?.height ?? 0) - 1;
    for (const n of nodes) {
        if (!n.cell) continue;
        minX = Math.min(minX, n.cell.gx);
        minY = Math.min(minY, n.cell.gy);
        maxX = Math.max(maxX, n.cell.gx);
        maxY = Math.max(maxY, n.cell.gy);
    }
    const grid = new Grid({
        width: Math.max(5, maxX - minX + 1), height: Math.max(5, maxY - minY + 1), minX, minY,
    });
    let regionSize = opts.regionSize ?? null;
    for (const node of nodes) {
        if (!node.cell) continue;
        // Resolve identity via the one helper (top-down-sphere keeps source
        // region names; born sphere-growth falls back to the cell id).
        const region_id = nodeRegionId(node);
        const sc = sidecars[region_id];
        const substrate = roomSubstrateOf(node, sc);
        const adapter = getAdapter(substrate);
        const read = deserializeOrRefuse(adapter, sc.playable_payload, {
            regionId: region_id, substrate,
            opts: { baseItemLib: itemLib, baseObstacleLib: obstacleLib },
        });
        if (read.refusal) throw new Error(SPHERE_REBUILD_REFUSALS.unreadablePayload(read.refusal));
        const world = read.world;
        const readsFloor = typeof adapter.extractPathsAndObstacles === 'function';
        const extracted_rules = readsFloor ? adapter.extractPathsAndObstacles(world, { regionId: region_id })
            : roomRulesFromFile(region_id, regionsOf(rulesJson, playerId)[region_id],
                rulesJson.canonical_placements?.[playerId]);
        if (readsFloor && isSourceRoom(node)) {
            restoreSourceRoomRules(extracted_rules, sc, regionsOf(rulesJson, playerId)[region_id],
                rulesJson.canonical_placements?.[playerId]);
        }
        // ⛓ G2a: the size comes off the first world that HAS one — a SIDES room
        // (the text adventure's) has no width/height, and a rebuild rooted at
        // one would otherwise carry `{width: undefined, height: undefined}`.
        if (!regionSize && Number.isInteger(world.width) && Number.isInteger(world.height)) {
            regionSize = { width: world.width, height: world.height };
        }
        grid.placeRegion(node.cell, {
            region_id, substrate, cell: { gx: node.cell.gx, gy: node.cell.gy },
            playable_payload: world, extracted_rules,
            exits: world.exits, entrance: world.entrance,
            ...(sc.render_hint ? { render_hint: sc.render_hint } : {}),
            ...(sc.biome ? { biome: sc.biome } : {}),
        });
    }
    for (const node of nodes) {
        if (node.isTeleporter && node.parent != null && node.cell) {
            const parent = nodes[node.parent];
            if (!parent?.cell) continue;
            const exitId = parentExitIdTowardChild(grid.getRegion(parent.cell), node);
            if (exitId == null) {
                throw new Error(SPHERE_REBUILD_REFUSALS.noParentExit(
                    nodeRegionId(parent), node.side, nodeRegionId(node)));
            }
            grid.setTeleporter(parent.cell, exitId, node.cell);
        }
    }
    // A `top-down-sphere` world gets no list, so an append to it stops: once loaded it doesn't match its own sphere
    // plan, before anything is appended (why is not known yet), and an append past that point comes out wrong.
    if (meta.driver === 'sphere-growth' && sphereTreeMatchesGrid(grid, nodes)) restoreExitsPlaced(grid, nodes);
    const opened = openRoomsOfFile(rulesJson, playerId, nodes, nodeRegionId);
    const root = nodes.find((n) => n.parent == null);
    const startCell = root?.cell
        ?? { gx: grid.minX + Math.floor(grid.width / 2), gy: grid.minY + Math.floor(grid.height / 2) };

    // Recover the config from the rules.json (overridable via opts).
    const victoryItem = rulesJson.game_info?.[playerId]?.completion_condition?.item ?? null;
    const seed = opts.seed ?? rulesJson.generation_seed ?? 1;
    const substrateCounts = treeMeta.substrateCounts ?? {};
    const substrateQuotas = opts.substrateQuotas
        ?? Object.fromEntries(Object.keys(substrateCounts).map((s) => [s, 999]));
    const startingItems = opts.startingItems ?? rulesJson.starting_items?.[playerId] ?? [];
    const itemPool = {};
    for (const s of plan.spheres) for (const it of s.items) itemPool[it] = (itemPool[it] ?? 0) + 1;
    const maxItemsPerRegion = opts.maxItemsPerRegion ?? 2;
    const config = {
        seed,
        regionSize: regionSize ?? { ...DEFAULT_REGION_SIZE },
        itemLib,
        // ⛓ T0b — the world's recorded concepts come back (`rebuildRegionParams`).
        regionParams: opened
            ? { ...opened.regionParams, ...rebuildRegionParams(meta, opts.regionParams) }
            : rebuildRegionParams(meta, opts.regionParams),
        ...(opened?.procgenParams ? { procgenParams: opened.procgenParams } : {}),
        ...(opened ? { openedRooms: opened.openedRooms } : {}),
        // stays with the world, in its saved envelopes too: `openedRooms.changeKindRefusal`
        openedFromFile: true,
        consumableTileOpts: opts.consumableTileOpts ?? undefined,
        maxItemsPerRegion,
        fillerCount: opts.fillerCount ?? 0,
        revisitRatio: opts.revisitRatio ?? 0.25,
        substrateQuotas,
        // a kind of room, as the panel's own setting is: not the pack a start room came from
        startSubstrate: (root?.cell ? roomSubstrateOf(root, sidecars[nodeRegionId(root)]) : root?.substrate) ?? null,
        sphereCount: plan.spheres.length,
        victoryItem,
        exclusiveSpheres: {},
        startingItems,
        pinnedCanonicalItems: [],
        enableLoopMode: !!rulesJson.loop_costs?.[playerId],
        regionXpEffect: opts.regionXpEffect ?? 'cost',
        ...discoveryModeConfig(discoveryModeOf(rulesJson, playerId)),
        itemPool,
    };

    const regionsPerWave = plan.spheres.map(
        (s) => Math.max(1, Math.ceil(s.items.length / maxItemsPerRegion)));
    const allocation = {
        regionsPerWave,
        fillersPerWave: regionsPerWave.map(() => 0),
        fillerWaves: [],
    };
    const tree = {
        nodes,
        substrateCounts: treeMeta.substrateCounts,
        quotaFallbacks: treeMeta.quotaFallbacks,
    };
    const stats = {
        regionsBuilt: nodes.length, regionsSkipped: 0, teleportersPlaced: 0,
        stopReason: 'plan_complete',
        substrateCounts: treeMeta.substrateCounts, quotaFallbacks: treeMeta.quotaFallbacks,
    };
    return {
        config,
        completed: 5,
        draft: { spheres: [[...startingItems], ...plan.spheres.map((s) => [...s.items])] },
        plan,
        startingItems,
        opts: {
            maxItemsPerRegion, fillerCount: config.fillerCount, revisitRatio: config.revisitRatio,
            substrateQuotas, startSubstrate: config.startSubstrate, regionParams: config.regionParams,
        },
        allocation,
        rng: { s: createRng(seed).getState() },
        nodes,
        substrateCounts: treeMeta.substrateCounts,
        quotaFallbacks: treeMeta.quotaFallbacks,
        tree,
        grow: { grid, startCell, stats },
        placed: new Set(nodes.map((n) => n.index)),
        batchStart: plan.spheres.length,
        totalNodes: nodes.length,
        // ⛓ S2: the origin only when it is not (0,0) (the envelope's `dims` is unchanged for every document today).
        dims: grid.minX !== 0 || grid.minY !== 0
            ? { width: grid.width, height: grid.height, minX: grid.minX, minY: grid.minY }
            : { width: grid.width, height: grid.height },
        startCell,
    };
}

/**
 * Decide the abstract region tree for a sphere plan. Pure given rng.
 * Returns { nodes, substrateCounts, quotaFallbacks }; nodes are in
 * realisation order (parents always precede children). Re-expressed as the
 * composition of the three editable phases on ONE threaded rng — the stepped
 * pipeline (②a→②b→②c, unedited) reproduces this exactly.
 */
export function buildSphereTree(plan, opts = {}, rng) {
    const { allocation } = allocateSphereTree(plan, opts, rng);
    const wired = wireSphereTree(plan, allocation, opts, rng);
    placeSphereTreeItems(plan, wired.nodes);
    scheduleSphereIntroductions(plan, wired.nodes, { regionParams: opts.regionParams ?? {}, entryOf: registryEntryOf });
    return {
        nodes: wired.nodes,
        substrateCounts: wired.substrateCounts,
        quotaFallbacks: wired.quotaFallbacks,
    };
}

/**
 * Serialise the sphere tree into the COMPACT form embedded in rules.json's
 * procgen_metadata.sphere_tree — the abstract topology WITHOUT the grid
 * (~310–350 B/region). It carries exactly the per-node state a resumable wiring
 * context needs (createSphereWiringContext `resume`) so a NEW wave can be wired
 * onto a finished world straight from a bare rules.json — the foundation for
 * appending a sphere (the grid itself is rebuilt from the regions' grid_cell
 * coords, so cell / region_id / isTeleporter / items are intentionally omitted).
 *
 * Field names match the live node fields (usedSides as an array, gateCounts /
 * childGates / isFiller) so the append path can rehydrate nodes with no
 * key-renaming. `cell` is the realised grid coordinate — kept (it's the
 * node↔region link: region_id = regionIdForCell(cell) ties a tree node to its
 * rules.json region, and placement of a NEW child reads its parent's cell). The
 * node's `side` is the realised GRID side (placement overwrote the wiring side)
 * — kept for completeness; re-wiring reads a host's free `usedSides`, not `side`.
 */
export function compactSphereTree(tree) {
    return {
        nodes: tree.nodes.map((n) => ({
            index: n.index,
            wave: n.wave,
            parent: n.parent,
            side: n.side,
            cell: n.cell ? { gx: n.cell.gx, gy: n.cell.gy } : null,
            // region_id is normally derivable as regionIdForCell(cell), so
            // born sphere-growth omits it. Top-down-sphere keeps SOURCE
            // region names (≠ regionIdForCell), so carry it ONLY when it
            // diverges — rebuildEnvelopeFromRulesJson prefers it over the
            // cell id, and omitting the derivable case keeps born output
            // byte-identical.
            ...(n.region_id && (!n.cell || n.region_id !== regionIdForCell(n.cell))
                ? { region_id: n.region_id } : {}),
            isTeleporter: !!n.isTeleporter,
            substrate: n.substrate,
            gate: n.gate,
            gateCounts: n.gateCounts,
            // The AUTHORED entry gate (region-atlas), when there is one — a
            // rebuilt envelope that lost it would re-emit the scheduled
            // disjunct and narrow an OR. Omitted otherwise, so every other
            // world's compacted tree is byte-identical.
            ...(n.gateRule ? { gateRule: n.gateRule } : {}),
            // ⛓ ITEM INTRODUCTION — the planner's recorded decision (`sphereIntroductions.js`), ONLY on a node
            //   of a substrate that declares `itemIntroduction`, so every other world's tree is byte-identical.
            ...(Array.isArray(n.introduces) ? { introduces: n.introduces.map((d) => ({ ...d })) } : {}),
            usedSides: [...(n.usedSides ?? [])],
            childGates: n.childGates,
            isFiller: n.isFiller,
        })),
        substrateCounts: tree.substrateCounts,
        quotaFallbacks: tree.quotaFallbacks,
    };
}

/**
 * Recompute a tree's DERIVED bookkeeping after a ②b topology edit (reparent
 * / substrate / gate). Given nodes whose parent/gate/substrate may have been
 * hand-edited, this re-derives each node's gateCounts, side, usedSides, and
 * childGates so the tree stays coherent for ③ — and collects advisory veto
 * warnings (the substrate's own gate-hosting rules + gate vocabulary).
 *
 * This is the EDITED path only: it assigns sides deterministically (first
 * free, no rng), unlike wireSphereTree's rng pick. The unedited stepped run
 * never calls this (it uses wireSphereTree → byte-identical). Assumes nodes
 * stay in realisation order (parent index < node index); the editor enforces
 * that by only offering earlier-index parents. Mutates and returns nodes.
 */
export function rebuildSphereTopology(plan, nodes, opts = {}) {
    const { regionParams = {} } = opts;
    // cumCounts[k] = item → cumulative instances through sphere k+1 (for the
    // count gate), same as wireSphereTree.
    const cumCounts = [];
    {
        const running = new Map();
        for (const s of plan.spheres) {
            for (const item of s.items) running.set(item, (running.get(item) ?? 0) + 1);
            cumCounts.push(new Map(running));
        }
    }
    // A node's gate lives in its own sphere (gateWave = node.wave); a wave-0
    // filler gates on sphere 1 (matching wireSphereTree's gateWave override).
    const gateWaveOf = (nd) => (nd.wave > 0 ? nd.wave : (nd.isFiller ? 1 : 0));
    const countFor = (item, gateWave) => (gateWave > 0
        ? (cumCounts[gateWave - 1]?.get(item) ?? 1) : 1);

    const substrateCounts = {};
    const warnings = [];
    for (const nd of nodes) {
        nd.usedSides = new Set();
        nd.childGates = [];
        if (nd.parent == null) nd.side = null;
        // Recompute gateCounts from the (possibly edited) gate + gateWave.
        const gw = gateWaveOf(nd);
        nd.gateCounts = Object.fromEntries((nd.gate ?? []).map((it) => [it, countFor(it, gw)]));
        substrateCounts[nd.substrate] = (substrateCounts[nd.substrate] || 0) + 1;
    }
    for (const nd of nodes) {
        if (nd.parent == null) continue;
        const host = nodes[nd.parent];
        if (!host) { warnings.push(`#${nd.index}: parent #${nd.parent} not found.`); continue; }
        const gateTerms = (nd.gate ?? []).map((item) => ({
            item, count: nd.gateCounts[item] ?? 1,
        }));
        // Advisory checks (NOT enforced) — mirror canHost in buildSphereTree.
        const adapter = substrateRegistry.get(host.substrate);
        const gateable = adapter?.gateableItems ?? null;
        if (gateable && gateTerms.some(({ item }) => !gateable.includes(item))) {
            warnings.push(`#${nd.index}: gate [${nd.gate.join(',')}] outside `
                + `#${host.index}'s (${host.substrate}) gate vocabulary.`);
        }
        const veto = adapter?.exitGateVeto?.(regionParams) ?? adapter?.canHostExitGates;
        if (typeof veto === 'function' && !veto([...host.childGates], gateTerms)) {
            warnings.push(`#${nd.index}: ${host.substrate} #${host.index} can't host `
                + `gate [${nd.gate.join(',') || '—'}] (substrate veto).`);
        }
        if (host.wave > nd.wave) {
            warnings.push(`#${nd.index} (wave ${nd.wave}) attaches to later wave `
                + `#${host.index} (wave ${host.wave}) — stratification broken.`);
        }
        // The entry gate should contain an item INTRODUCED at the gate's
        // sphere (the stratification rule that makes the plan a sphere-log
        // oracle). Flag a gate item that isn't a sphere-gateWave item.
        //
        // An AUTHORED gate (region-atlas) may be DISJUNCTIVE, and then the rule
        // is satisfied the moment ANY way through it is — so the check is per
        // disjunct, and one disjunct meeting the sphere is enough. Flagging each
        // item of an OR separately would report the branch the sorter did not
        // schedule as a defect on every atlas world.
        const gw = gateWaveOf(nd);
        if (gw > 0 && (nd.gate ?? []).length) {
            const sphereSet = new Set(plan.spheres[gw - 1]?.items ?? []);
            const dnf = nd.gateRule ? requirementDnf(nd.gateRule) : null;
            if (dnf) {
                if (!dnf.some((conj) => conj.some((t) => sphereSet.has(t.item)))) {
                    warnings.push(`#${nd.index}: no way through gate rule `
                        + `[${nd.gate.join(',')}] holds a sphere-${gw} item — `
                        + 'the oracle will mismatch.');
                }
            } else {
                for (const it of nd.gate) {
                    if (!sphereSet.has(it)) {
                        warnings.push(`#${nd.index}: gate item "${it}" isn't a sphere-${gw} `
                            + 'item — the oracle will mismatch.');
                    }
                }
            }
        }
        // Assign a side (first free; null = over the 4-side budget).
        const free = SIDES.filter((s) => !host.usedSides.has(s));
        if (free.length === 0) {
            nd.side = null;
            warnings.push(`#${host.index} has more than 4 children — #${nd.index} has no free side.`);
        } else {
            nd.side = free[0];
            host.usedSides.add(nd.side);
            nd.usedSides.add(OPPOSITE_SIDE[nd.side]);
        }
        host.childGates.push(gateTerms);
        const backGated = substrateRegistry.get(nd.substrate)?.backPortalGated?.(regionParams) ?? true;
        if (backGated) nd.childGates.push(gateTerms);
    }
    return { nodes, substrateCounts, warnings };
}

// Realise one tree node as a maze-style (procedural) region via the
// shared generateRegion contract. The composed per-exit gate rides as
// the exit's access_rule; locations default to True_ (the composed gate
// IS the rule — path-walk pollution must not leak in), and global_name
// is left to makeLocationName (sphere ids aren't AP-canonical names).
function buildSphereProceduralRegion({
    substrate, region_id, size, entrances, exitPlans, locations,
    itemLib, obstacleLib, rng, params, consumableTileOpts, held = null, introductionRequests = false,
}) {
    return generateRegion({
        substrate,
        region_id,
        size,
        rng,
        params,
        biome: null,
        itemLib,
        obstacleLib,
        consumableTileOpts,
        entrances,
        exits: exitPlans.map((e) => ({
            side: e.side, ...(e.rule ? { access_rule: e.rule } : {}),
        })),
        locations: locations.map((l) => ({
            id: l.id, item: l.item, ...(l.rule ? { access_rule: l.rule } : {}),
        })),
        defaultLocationRuleToTrue: true,
        ...(held ? { held } : {}),
        ...(introductionRequests ? { introductionRequests: true } : {}),
    });
}

// Realise one tree node as a zone-based region via the substrate's
// generateZoneForSpecs hook (bounce; JtA later as a selection
// strategy). The driver's gates ride as requirement arrays (AP item
// names); the hook returns derived rules verified to match exactly.
//
// Every non-start region gets a GUARANTEED BACK PORTAL on its
// entrance side, gated on its own ENTRY gate (anyone inside holds
// those items): a branch tip when the gate contains an arrow, the
// on-column top otherwise (the slot canHostExitGates reserved during
// tree building). The portal rides only the payload (sidePortals +
// geometry): landing on it sends the entrance side, which the bridge
// resolves to the driver's back-exit — whose rules.json rule is the
// forward gate's copy, matching the portal's derived rule exactly.
// Routing never relies on falling; fall behavior is a per-world
// bounce parameter (regionParams.fallBehavior).
// How a ZONE substrate is told about one child's entry gate.
//
// Normally the driver's gate IS an item-name conjunction, so requirement/counts
// say everything and the substrate's derived rules reproduce it exactly. An
// AUTHORED gate (region-atlas) can say more than that — an OR, a count — and a
// zone region has no way to derive such a rule back out of its geometry. So the
// two halves are passed separately, which is what generateRegionZoneGen already
// supports: `requirement` is the NECESSARY SUBSET (the items every way through
// the rule needs — possibly none, i.e. open-enough geometry), and `access_rule`
// is the true gate, stamped onto the extracted exit and preferred by
// compileRegion. Building the geometry on the scheduled disjunct instead would
// physically wall off the OR's other branch while the logic still promised it.
function zoneExitGate(e) {
    if (!e.authoredRule) return { requirement: e.gate, counts: e.gateCounts ?? {} };
    const { requirement, counts } = extractItemRequirementFromRule(e.authoredRule);
    return { requirement, counts, access_rule: e.authoredRule };
}

function* buildSphereZoneRegion({
    substrate, region_id, regionSize, exitPlans, locations,
    entranceSide, entryGate = [], entryGateCounts = {},
    regionParams = {}, seed, zoneOrdinal = 0, held = null,
}) {
    if (!entranceSide && exitPlans.length === 0) {
        throw new Error(`growSpheres: zone region '${region_id}' has neither `
            + 'children nor a parent — single-region zone worlds are not supported');
    }
    // The driver's gates are pre-split item-name requirement arrays; the
    // shared zone branch consumes them directly (no rule round-trip). The
    // entrance side rides as the guaranteed back-portal (requirement =
    // the entry gate). stampEntrance is left off so the serialized payload
    // stays byte-identical to the pre-unification assembleZoneRegion path
    // (sphere-growth's back-exit pass reads its own local entrance tile,
    // not getRegionEntrance).
    return yield* generateRegionGen({
        substrate,
        region_id,
        size: regionSize,
        params: regionParams,
        seed,
        exits: exitPlans.map((e) => ({ side: e.side, ...zoneExitGate(e) })),
        locations: locations.map((l) => ({ id: l.id, item: l.item, requirement: [] })),
        entrances: entranceSide
            ? [{ side: entranceSide, requirement: entryGate, counts: entryGateCounts }]
            : [],
        zoneOrdinal,
        ...(held ? { held } : {}),
    });
}

/**
 * Which of its substrate's zones a sphere node takes: how many nodes of the same
 * substrate come before it in the tree. A zone source whose regions are content
 * (jta's zones, noiz2sa's spans) reads it as `ctx.ordinal`, so the first jta
 * node is zone 0, the next zone 1, in wave order. Deterministic from the tree,
 * so a re-roll gets the same zone.
 */
export function sphereZoneOrdinal(node, tree) {
    let n = 0;
    for (const other of tree.nodes) {
        if (other.index === node.index) break;
        if (other.substrate === node.substrate) n += 1;
    }
    return n;
}

// Count gates: a multi-instance gate item demands its cumulative count
// through the gate's sphere (makeHasRule emits args.count only when > 1, so
// single-instance gates stay plain Has).
function sphereGateRule(gate, gateCounts = {}) {
    return gate.length === 0
        ? null
        : makeAndRule(gate.map((item) => makeHasRule(item, gateCounts[item] ?? 1)));
}

// --- Sphere-growth library content source (region-library F6a) ---
//
// The sphere analogue of buildLibraryContentSource (the spiral F4 source). A
// sphere slot is HARDER than a spiral slot: it needs SPECIFIC sides (entrance
// mirrored from the parent's placed exit + child sides) and carries per-exit
// GATES. F6a is BOUNCE-ONLY: a bounce entry's sidePortals are re-keyable, so the
// substrate hook (instantiateLibraryEntryForSpecs) relabels its portals onto the
// requested sides; the GATE is realised here as an access_rule OVERLAY
// (logic-looser-than-physics — the captured level is reused as pure geometry, the
// AP LOGIC enforces the gate; physical enforcement where hostable is F6b).
//
// Selection is RNG-FREE (Q4 ruling): least-used-then-declaration-order among
// fitting entries, mirroring the spiral source. A library node draws ZERO rng
// (realiseOneSphereNode skips the per-node zone seed too), so library-absent
// worlds are byte-identical.
function buildSphereLibrarySource(sourceId, doc) {
    const entries = Array.isArray(doc.entries) ? doc.entries : [];
    const losses = libraryLosses(entries);
    const usage = new Map(); // entry_id -> times used
    return {
        poolSize: entries.length,
        name: doc.name ?? doc.library_id,
        /** Remembers which rooms were handed out how often; the function it returns puts that back. */
        mark: () => {
            const was = new Map(usage);
            return () => { usage.clear(); for (const [id, times] of was) usage.set(id, times); };
        },
        /**
         * The room of this pack that fills the slot, or why none does.
         * @returns {{region: object} | {lossy: string[], misses: {stage: number, sentence: string}[]}}
         */
        fill: (specs) => {
            const { region_id, regionSize, exitPlans, locations, entranceSide, regionParams = {}, slot } = specs;
            // Sides this region needs, ORDERED (entrance first so its portal
            // assignment is stable, then children in exit-plan order).
            const neededSides = [
                ...(entranceSide ? [entranceSide] : []),
                ...exitPlans.map((e) => e.side),
            ];
            // Why an entry doesn't suit, or null. The counts are the engine's (the sides themselves don't matter: a
            // portal is relabelled onto the side needed); what the room's own openings and places need is its
            // substrate's to say (`libraryEntryRefusal` with `slot`, the check its placement hook makes too).
            const missOf = (e) => {
                if (e.interior_exits > 0) return SLOT_MISS.inside; // ⛓ F1 — interior exits are never a candidate (as the spiral's)
                if ((e.exit_sides?.length ?? 0) < neededSides.length) return SLOT_MISS.openings;
                if ((e.location_slots ?? 0) < locations.length) return SLOT_MISS.places;
                return substrateRegistry.get(e.substrate)?.libraryEntryRefusal?.(e, {
                    region_id, regionSize, exitSides: neededSides,
                    locationSpecs: locations.map((l) => ({ item: l.item })), regionParams,
                    entranceSide: entranceSide ?? null, entryGate: [...slot.held.keys()], exitPlans, slot,
                }) ?? null;
            };
            const misses = [];
            const fitting = entries.filter((e) => {
                if (losses().has(e)) return false;
                const miss = missOf(e);
                if (miss) misses.push({ stage: miss.stage, sentence: slotMissSentence(e, miss) });
                return !miss;
            });
            if (fitting.length === 0) return { lossy: [...losses().values()], misses };
            // Least-used-then-declaration-order — rng-free.
            let pick = fitting[0];
            let best = usage.get(pick.entry_id) ?? 0;
            for (const e of fitting) {
                const u = usage.get(e.entry_id) ?? 0;
                if (u < best) { best = u; pick = e; }
            }
            usage.set(pick.entry_id, (usage.get(pick.entry_id) ?? 0) + 1);
            return { region: buildSphereLibraryRegion(sourceId, pick, { ...specs, neededSides }) };
        },
    };
}

/**
 * Fill a library node: from the pack the plan drew for it, or, when no room of that one suits, from another ticked pack,
 * in the order they were ticked (⚖ the maintainer 2026-12-19). When none does, the stop names every pack tried and the
 * rooms that came closest.
 * @returns {{region: object, by: string}} `by`: the pack the room came from
 */
function fillLibraryNode(sourceId, librarySources, specs) {
    const others = Object.keys(librarySources).filter((id) => id !== sourceId && isLibrarySourceId(id));
    const tried = [];
    for (const id of [sourceId, ...others]) {
        const answer = librarySources[id].fill(specs);
        if (answer.region) return { region: answer.region, by: id };
        tried.push({ name: librarySources[id].name, ...answer });
    }
    const misses = tried.flatMap((t) => t.misses).sort((a, b) => b.stage - a.stage); // stable: then pack and file order
    throw new Error(noRoomSuitsSentence(
        tried.map((t) => t.name), specs.region_id,
        [...misses.map((m) => m.sentence), ...tried.flatMap((t) => t.lossy)],
        misses.length > 0 ? { places: specs.locations.length, ways: specs.exitPlans.length } : null));
}

// A tile substrate (maze): its library hook returns a full region, not zoneRules.
const isTileLibraryAdapter = (adapter) => typeof adapter?.generateRegionCore === 'function';

// The sides a TILE library hook is handed: slot 0 is the way in, which the hook opens no
// child exit for, then the child sides. A start room has no way in, so its slot 0 is null;
// without it the hook took the first child's side for the way in and that child had no exit.
// (The APWorld editor fills the same slot the same way, `regionRegenerate.libraryExitSides`.)
const tileLibraryExitSides = (neededSides, entranceSide) => (entranceSide ? neededSides : [null, ...neededSides]);

// What a tile room itself needs at one of its exits, as a rule; null when nothing. (An `access_rule` on the exit would hide
// it, so the plan's gate is composed with it.)
function roomRuleOf(region, ex) {
    const own = compileRegion({ ...region.extracted_rules, exits: [ex], locations: [] }, {
        obstacleLib: { ...DEFAULT_OBSTACLES, ...region.obstacle_defs, ...region.playable_payload?.obstacleLib } }).exits[0].rule;
    return own?.rule === 'True_' ? null : own;
}

// The plan's locks on a ready-made room's floor (⚖ the maintainer 2026-12-23): `placeFromRules` puts them there for a
// generated room, and a ready-made one never goes through it. Each exit the plan charges for gets its FINISHED rule (the
// room's own and the plan's) as a lock on its cell, by the substrate's `lockExit`; one without the hook keeps the rule alone.
// `rulesByExit`: exit id → that rule. Draws no rng.
function lockPlannedExits(adapter, region, rulesByExit) {
    region.placed_logic_gates = region.placed_logic_gates ?? [];
    if (typeof adapter.lockExit !== 'function') return;
    for (const [exit_id, rule] of rulesByExit) {
        const lock = rule.rule === 'True_' ? null : adapter.lockExit(region.playable_payload, exit_id, rule);
        if (lock) region.placed_logic_gates.push(lock);
    }
}

// Realise ONE sphere library node: call the entry's requirement-aware substrate
// hook for geometry, OVERLAY each gate as an access_rule (the driver's gate,
// composed engine-side), then assemble the descriptor via the shared
// assembleZoneRegion tail. Draws no rng.
function buildSphereLibraryRegion(sourceId, entry, {
    region_id, regionSize, exitPlans, locations, entranceSide,
    entryGate = [], entryGateCounts = {}, regionParams = {}, neededSides, held = null, slot,
}) {
    const adapter = getAdapter(entry.substrate);
    if (typeof adapter.instantiateLibraryEntryForSpecs !== 'function') {
        throw new Error(
            `${sourceId}: substrate '${entry.substrate}' (entry '${entry.entry_id}') has `
            + 'no instantiateLibraryEntryForSpecs hook — sphere-growth library reuse needs '
            + 'a zone substrate (bounce/runner) or a tile substrate wired for it (maze)');
    }

    // Region-shape branch (region-library F6c). A PROCEDURAL/tile substrate (maze —
    // adapter.generateRegionCore) returns a FULL region descriptor (real exits on the
    // needed sides at captured tiles); a ZONE substrate (bounce/runner) returns
    // GEOMETRY-only zoneRules that assembleZoneRegion turns into synthetic-exit
    // descriptors. Both overlay the DRIVER's per-child gate as an access_rule
    // — the tile branch onto the extracted exits directly, with a lock on the
    // floor (`lockPlannedExits`), the zone branch via the zoneRules → assembleZoneRegion attach.
    if (isTileLibraryAdapter(adapter)) {
        const region = adapter.instantiateLibraryEntryForSpecs(entry, {
            region_id,
            regionSize,
            exitSides: tileLibraryExitSides(neededSides, entranceSide),
            locationSpecs: locations.map((l) => ({ item: l.item })),
            fillerItem: LIBRARY_SLOT_FILLER_ITEM,
            regionParams, slot, exitPlans,
            entranceSide: entranceSide ?? null,
            ...(held ? { held } : {}),
        });
        // Overlay each child exit's gate onto its extracted exit (matched by side via
        // exits_placed). The ENTRANCE side has no forward exit in the tile branch —
        // the driver's back-portal (applySphereBackExit) carries the return route,
        // and buildRulesJson's post-pass copies the forward gate's rule onto it.
        const sideToExitId = new Map((region.exits_placed ?? []).map((e) => [e.side, e.exit_id]));
        const exitById = new Map((region.extracted_rules?.exits ?? []).map((e) => [e.id, e]));
        const locks = new Map();
        for (const e of exitPlans) {
            // The plan's own rule when it has one (an atlas child's AUTHORED
            // gate); otherwise the item-name gate synthesised here as before.
            const r = e.rule ?? sphereGateRule(e.gate, e.gateCounts ?? {});
            if (!r) continue;
            const ex = exitById.get(sideToExitId.get(e.side));
            if (!ex) continue;
            ex.access_rule = andComposeRules(r, roomRuleOf(region, ex));
            locks.set(ex.id, ex.access_rule);
        }
        lockPlannedExits(adapter, region, locks);
        return region;
    }

    // The substrate returns GEOMETRY-only zoneRules (relabelled portals + the
    // node items mapped onto captured slots; engine filler on the surplus).
    const zoneRules = adapter.instantiateLibraryEntryForSpecs(entry, {
        region_id,
        regionSize,
        exitSides: neededSides,
        locationSpecs: locations.map((l) => ({ item: l.item })),
        fillerItem: LIBRARY_SLOT_FILLER_ITEM,
        regionParams,
        // What a requirement-aware hook needs to place items soundly (cloudberry):
        // the side it is entered by and what the player can have by then.
        entranceSide: entranceSide ?? null,
        entryGate: [...slot.held.keys()], slot, exitPlans,
        ...(held ? { held } : {}),
    });

    // Gate OVERLAY: each child exit carries its gate rule; the entrance side
    // rides the back portal gated on the entry gate (unless the substrate ungates
    // it — braid). assembleZoneRegion attaches it as the access_rule of an exit
    // without paths of its own (compileRegion prefers it over the always-open path).
    const exitRules = {};
    for (const e of exitPlans) {
        const r = e.rule ?? sphereGateRule(e.gate, e.gateCounts ?? {});
        if (r) exitRules[e.side] = r;
    }
    if (entranceSide) {
        const backGated = adapter.backPortalGated?.(regionParams) ?? true;
        const r = backGated ? sphereGateRule(entryGate, entryGateCounts) : null;
        if (r) exitRules[entranceSide] = r;
    }
    if (Object.keys(exitRules).length) zoneRules.exitRules = exitRules;
    // A hook that returns its own exit PATHS (a requirement the level really has —
    // cloudberry's end door, a bounce exit) keeps them: assembleZoneRegion prefers
    // paths over exitRules, so the overlay gate is ANDed onto every path as a
    // logic_gate obstacle instead of being dropped.
    for (const [side, rule] of Object.entries(exitRules)) {
        const paths = zoneRules.exitPaths?.[side];
        if (!paths) continue;
        const gateId = `sphere_gate_${region_id}_${side}`;
        zoneRules.obstacleDefs = {
            ...(zoneRules.obstacleDefs ?? {}),
            [gateId]: { id: gateId, name: `Sphere gate (${side})`, clear_set_type: 'rule', clear_rule: rule },
        };
        zoneRules.exitPaths = {
            ...zoneRules.exitPaths,
            [side]: paths.map((p) => ({ ...p, obstacles: [...(p.obstacles ?? []), gateId] })),
        };
    }

    const region = assembleZoneRegion({
        substrate: entry.substrate,
        region_id,
        regionSize,
        exitSides: neededSides,
        zoneRules,
        zonePayload: {},
    });
    // Parity with generateRegionZoneGen: landing on the entrance side resolves to
    // the driver's back-exit; fallBehavior is per-world.
    if (region.playable_payload?.params && entranceSide) {
        region.playable_payload.params.backExitSide = entranceSide;
        if (regionParams.fallBehavior) {
            region.playable_payload.params.fallBehavior = regionParams.fallBehavior;
        }
    }
    // assembleZoneRegion omits this write-only field; sphere descriptors carry it.
    region.placed_logic_gates = region.placed_logic_gates ?? [];
    return region;
}

// Resolve the sphere library content sources named in substrateQuotas as
// `library:<id>` ids (region-library F6a). Each rides its doc on
// growthParams.substrateConfig[id].libraryDoc (mirroring the spiral source,
// resolveSpiralContentSource). Built ONCE per grow so each source's usage counter
// (prefer-least-used) persists across nodes. Also the arrange-time validation for
// library ids (the upfront quota loop skips them — a library id has no registry
// entry). Returns { id: source } (empty when no library quota is set).
export function resolveSphereLibrarySources(substrateQuotas, config) {
    const sources = {};
    for (const [id, count] of Object.entries(substrateQuotas ?? {})) {
        if (count <= 0 || !isLibrarySourceId(id)) continue;
        const doc = config?.growthParams?.substrateConfig?.[id]?.libraryDoc;
        if (doc == null) {
            throw new Error(
                `growSpheres: library content source '${id}' has no libraryDoc in `
                + 'growthParams.substrateConfig — a selected library must ride the config');
        }
        const entries = Array.isArray(doc.entries) ? doc.entries : [];
        // A sphere slot is realised via the entry substrate's requirement-aware
        // instantiateLibraryEntryForSpecs hook (bounce F6a, runner F6c). Accept any
        // library with at least one entry whose registered substrate provides it —
        // registry-driven so a newly-wired substrate (maze) is picked up without
        // touching this guard. Per-entry substrates lacking the hook still fail
        // loudly at buildSphereLibraryRegion.
        const hasRealisable = entries.some((e) =>
            typeof substrateRegistry.get(e.substrate)?.instantiateLibraryEntryForSpecs === 'function');
        if (!hasRealisable) {
            throw new Error(
                `growSpheres: library '${id}' has no entries whose substrate can realise a `
                + 'sphere slot (no registered instantiateLibraryEntryForSpecs hook) — '
                + 'sphere-growth library reuse needs a zone substrate (e.g. bounce or runner)');
        }
        sources[id] = buildSphereLibrarySource(id, doc);
    }
    return sources;
}

// --- Sphere-growth region-ATLAS content source (region-atlas Phase 6) --------
//
// The atlas analogue of buildSphereLibrarySource. Same seam, three differences,
// all of them because an atlas entry is a piece of a REAL GAME MAP rather than
// interchangeable synthetic content (see procgenPipeline/regionAtlasPool.js):
//
//   - **An entry is placed AT MOST ONCE.** Two copies of Seedling's starting
//     house in one world would duplicate its location identity. Selection is
//     therefore declaration order among the entries that still fit — rng-free,
//     like the library source, but consuming rather than repeating.
//   - **The region takes the atlas's NAME.** A placed region is
//     `overworld_start__r8c0`, not `region_4_3`, so the compiled world, its
//     spoiler and the sphere tree all say which piece of the map this is. That
//     is why the entry is reserved BEFORE the realiser specs are built.
//   - **Rules are AUTHORED and AND-COMPOSED.** The library path OVERWRITES an
//     exit's rule with the driver's gate; here the exit already carries the
//     atlas's own rule for that crossing, and the driver's gate is ANDed ONTO
//     it. Overwriting would hand the player a route the real game charges for.
//
// v1 fence: an atlas node hosts NO children (see canHost). The reason is the
// same tree-build-vs-realise-time split F6b names — the planner assigns a node's
// child gates before the entry is fit-selected, so it cannot know whether the
// eventual entry has an UNGATED exit to hand that child. A child behind an
// intrinsically gated exit would need the intrinsic items scheduled before its
// own wave, which is exactly the guarantee the sphere oracle checks; declining
// to host is the conservative reading of plan decision 9 ("pre-built regions are
// added BESIDE the skeleton, synthetic gates in front"). Widening it means
// advertising a conservative per-pool ungated-exit envelope, F6b ruling (a).
function buildSphereAtlasSource(sourceId, doc) {
    const entries = Array.isArray(doc.entries) ? doc.entries : [];
    const used = new Set(); // entry_id -> placed in this world
    const byId = new Map(entries.map((e) => [e.entry_id, e]));

    const fits = (entry, nLocs, nChildSides) =>
        (entry.location_slots ?? 0) >= nLocs && (entry.exits?.length ?? 0) >= nChildSides;

    return {
        poolSize: entries.length,
        doc,
        /** Remembers which rooms are placed; the function it returns puts that back. */
        mark: () => {
            const was = [...used];
            return () => { used.clear(); for (const id of was) used.add(id); };
        },
        /**
         * Claim an entry for a node and return its id, which becomes the placed
         * region's name. Idempotent per node (a re-realised host keeps its
         * entry). Loud when nothing fits: a real map has the locations it has.
         */
        reserve: (node, { nLocs, nChildSides }) => {
            // Already claimed by THIS source (a re-realised host) → keep it.
            if (node.atlasEntry && used.has(node.atlasEntry)) return node.atlasEntry;
            // A node the SORTER pinned (Phase-6 slice 2) names its own entry;
            // an unpinned node takes the first unplaced entry that fits.
            const pinned = node.atlasEntry ?? null;
            // TIGHTEST fit, then declaration order: a node needing no location
            // must not consume the one region the map marked a chest in, or the
            // next node that does need one has nowhere to go. Deterministic and
            // rng-free either way.
            const pool = pinned
                ? [byId.get(pinned)].filter(Boolean)
                : entries.map((e, i) => ({ e, i }))
                    .sort((a, b) => ((a.e.location_slots ?? 0) - (b.e.location_slots ?? 0))
                        || (a.i - b.i))
                    .map(({ e }) => e);
            const pick = pool.find((e) => !used.has(e.entry_id) && fits(e, nLocs, nChildSides));
            if (!pick) {
                const free = entries.filter((e) => !used.has(e.entry_id)).length;
                throw new Error(
                    `${sourceId}: no unplaced atlas region fits this slot (needs ${nLocs} `
                    + `location(s) + ${nChildSides} child side(s)`
                    + (pinned ? `; the tree pinned '${pinned}'` : `; ${free} of ${entries.length} `
                        + 'entries unplaced')
                    + '). An atlas entry is a SPECIFIC place and is placed at most once — lower '
                    + 'the quota, lower maxItemsPerRegion, raise fillerCount, or mark more of '
                    + 'the map');
            }
            used.add(pick.entry_id);
            node.atlasEntry = pick.entry_id;
            return pick.entry_id;
        },
        instantiate: (specs) => {
            const entry = byId.get(specs.atlasEntryId);
            if (!entry) {
                throw new Error(`${sourceId}: atlas entry '${specs.atlasEntryId}' is not in the `
                    + `pool (${entries.length} entries) — the pool changed under the tree`);
            }
            // Sides this region needs, ORDERED: entrance first (served by the
            // driver's back-portal, so it takes no atlas exit), then children in
            // exit-plan order.
            const neededSides = [
                ...(specs.entranceSide ? [specs.entranceSide] : []),
                ...specs.exitPlans.map((e) => e.side),
            ];
            return buildSphereAtlasRegion(sourceId, entry, { ...specs, neededSides });
        },
    };
}

// Structural equality for two Rule Builder trees — key order included, because
// both sides of the one comparison below come from the same authored row.
function rulesEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
    return JSON.stringify(a) === JSON.stringify(b);
}

// AND-compose two rules, keeping both. null means "no constraint", so composing
// with null is the identity — which is what makes the driver's gate safe to lay
// on top of an atlas rule that may or may not exist.
//
// Composing a rule with ITSELF is the identity too, and that case is load-bearing
// rather than cosmetic: under gated-exit child hosting (Phase-6 fence 2) a child
// behind an atlas exit is gated on that exit's OWN authored rule, so the naive
// compose would emit `And(R, R)`. For a disjunctive R the redundant copy is
// harmless but noisy; for the general case it is exactly the narrowing this
// function must not do.
function andComposeRules(a, b) {
    if (!a) return b ?? null;
    if (!b) return a;
    if (rulesEqual(a, b)) return a;
    return makeAndRule([a, b]);
}

/**
 * ⛓⛓ procgen-region-authored-rules — **THE RULE A SITE THAT OVERRIDES AN EXTRACTED RULE WRITES** (⚖ the user
 * 2026-11-03, *"A: Fix, marked rules only"*). `pipelineRule` is what the site wrote before: the spec's rule, the
 * sphere default `True_`, or the driver's gate. An entry the substrate did NOT mark (`procgenCore/authoredRule.js`)
 * gets exactly that, as before — path-walk pollution still never leaks. A MARKED entry gets the pipeline's rule AND
 * the substrate's own (`andComposeRules`; a `True_` pipeline rule is no rule, so it yields the authored rule alone).
 */
function keepAuthoredRule(entry, pipelineRule) {
    const authored = authoredRuleOf(entry);
    if (!authored) return pipelineRule;
    return andComposeRules(pipelineRule?.rule === 'True_' ? null : pipelineRule, authored);
}

/**
 * Realise ONE atlas node: hand the entry to the substrate's atlas hook for
 * geometry + authored rules, then AND the driver's per-child gate onto each
 * retained exit. Draws no rng. Returns { region, notes }.
 */
function buildSphereAtlasRegion(sourceId, entry, {
    region_id, exitPlans, locations, neededSides, held = null, arrivalIsExit = false,
}) {
    const adapter = getAdapter(entry.substrate);
    if (typeof adapter.instantiateAtlasEntryForSpecs !== 'function') {
        throw new Error(
            `${sourceId}: substrate '${entry.substrate}' (atlas region '${entry.entry_id}') has `
            + 'no instantiateAtlasEntryForSpecs hook — a projected atlas region needs a tile '
            + 'substrate wired for it (maze)');
    }
    const exitRules = {};
    for (const ex of entry.exits ?? []) {
        if (ex.access_rule) exitRules[ex.exit_id] = ex.access_rule;
    }
    const { region, notes } = adapter.instantiateAtlasEntryForSpecs(entry, {
        region_id,
        exitSides: neededSides,
        exitRules,
        locationSpecs: locations.map((l) => ({ item: l.item })),
        fillerItem: LIBRARY_SLOT_FILLER_ITEM,
        arrivalIsExit,
        ...(held ? { held } : {}),
    });

    // The driver's gate rides ON TOP of the atlas's own rule for that exit —
    // never instead of it (the library path's overwrite would drop the real
    // game's charge for the crossing).
    const sideToExitId = new Map((region.exits_placed ?? []).map((e) => [e.side, e.exit_id]));
    const exitById = new Map((region.extracted_rules?.exits ?? []).map((e) => [e.id, e]));

    // The child→exit mapping the PLANNER assumed (region-atlas Phase 6, fence 2):
    // the k-th child lands behind the k-th exit in payload order, which is how
    // the substrate hook assigns them. The tree gated each child on THAT door's
    // rule, so a divergence here would hang a child behind a door the sorter
    // priced differently — logic saying one thing and the map another, with
    // every compile and every oracle still green. Assert it instead.
    exitPlans.forEach((e, i) => {
        const expected = (entry.exits ?? [])[i]?.exit_id;
        const actual = sideToExitId.get(e.side);
        if (expected !== actual) {
            throw new Error(
                `${sourceId}: atlas region '${entry.entry_id}' put child ${i} (side ${e.side}) `
                + `on exit '${actual}', but the tree planned it behind '${expected}' — the `
                + 'exit envelope and the substrate hook disagree about payload order');
        }
    });

    // No two exits may end up on ONE CELL. The driver's back-exit is retargeted
    // onto this region's entrance tile, and a real map regularly puts a door
    // there too — one cell leading two places is one connection the engine will
    // never resolve, and it looks like nothing at all in the compiled world. The
    // envelope refuses to host on such a door; this is the backstop that says so
    // out loud if any other path ever reaches it.
    const byTile = new Map();
    for (const ex of [...getRegionExits(region).values(),
        ...(entry.entrance_tile ? [{ exit_id: '<driver back-exit>', ...region.entrance }] : [])]) {
        const key = `${ex.x},${ex.y}`;
        if (byTile.has(key)) {
            throw new Error(
                `${sourceId}: atlas region '${entry.entry_id}' has two exits on tile ${key} `
                + `('${byTile.get(key)}' and '${ex.exit_id}') — one cell cannot lead two places`);
        }
        byTile.set(key, ex.exit_id);
    }

    const locks = new Map();
    for (const e of exitPlans) {
        const gate = e.rule ?? sphereGateRule(e.gate, e.gateCounts ?? {});
        if (!gate) continue;
        const ex = exitById.get(sideToExitId.get(e.side));
        if (!ex) continue;
        ex.access_rule = andComposeRules(ex.access_rule ?? null, gate);
        locks.set(ex.id, ex.access_rule);
    }
    lockPlannedExits(adapter, region, locks);
    return { region, notes: notes ?? [] };
}

/**
 * Resolve the sphere ATLAS content sources named in substrateQuotas as
 * `atlas:<game>` ids (region-atlas Phase 6). Mirrors resolveSphereLibrarySources,
 * with ONE deliberate difference: an atlas pool rides on
 * `growthParams.substrateConfig['<game>'].atlasDoc` — keyed by the GAME, not by
 * the source id — because that is the install seam plan decision 5 fixed (the
 * same one jta datasets use). Returns { id: source }, empty when no atlas quota
 * is set, so an atlas-absent world takes no new code path at all.
 *
 * The sphere path has no applySubstrateConfig; this direct read is byte-inert by
 * construction and deliberately mirrors the library route rather than inventing
 * a second config mechanism.
 */
export function resolveSphereAtlasSources(substrateQuotas, config) {
    const sources = {};
    for (const [id, count] of Object.entries(substrateQuotas ?? {})) {
        if (count <= 0 || !isAtlasSourceId(id)) continue;
        const game = atlasSourceGame(id);
        const doc = config?.growthParams?.substrateConfig?.[game]?.atlasDoc;
        if (doc == null) {
            throw new Error(
                `growSpheres: atlas content source '${id}' has no atlasDoc in `
                + `growthParams.substrateConfig['${game}'] — a selected atlas pool must ride `
                + 'the config');
        }
        const entries = Array.isArray(doc.entries) ? doc.entries : [];
        if (entries.length === 0) {
            throw new Error(`growSpheres: atlas pool '${id}' has no entries`);
        }
        if (count > entries.length) {
            throw new Error(
                `growSpheres: atlas quota for '${id}' is ${count} but the pool has only `
                + `${entries.length} region(s), and an atlas region is a SPECIFIC place that is `
                + 'placed at most once per world — lower the quota or mark more of the map');
        }
        const unrealisable = entries.filter((e) =>
            typeof substrateRegistry.get(e.substrate)?.instantiateAtlasEntryForSpecs !== 'function');
        if (unrealisable.length === entries.length) {
            throw new Error(
                `growSpheres: atlas pool '${id}' has no entries whose substrate can realise a `
                + 'sphere slot (no registered instantiateAtlasEntryForSpecs hook) — import the '
                + "substrate's library module before growing");
        }
        sources[id] = buildSphereAtlasSource(id, doc);
    }
    return sources;
}

/**
 * Build the realiser specs for ONE tree node — the per-child exit plans
 * (side + gate + composed rule), the entrance mirrored from the parent's
 * placed exit, and the location specs from the node's items. Pure (consumes
 * NO rng): exactly the computation growSpheresGen's realisation loop does per
 * node, factored out so a single region can be re-realised (re-roll / editor
 * save) without re-running the whole grow. Requires the node's cell/side to be
 * resolved (placement pre-pass) and the parent region already in the grid.
 *
 * Pass {childrenByParent, gateRule} from a caller that already has them (the
 * grow loop) to avoid rebuilding the children index per node; omit them for a
 * one-off single-node call (re-roll).
 */
function buildNodeRealiserSpecs(node, tree, grid, regionSize, deps = {}) {
    let { childrenByParent, gateRule } = deps;
    if (!childrenByParent) {
        childrenByParent = new Map();
        for (const n of tree.nodes) {
            if (n.parent == null) continue;
            if (!childrenByParent.has(n.parent)) childrenByParent.set(n.parent, []);
            childrenByParent.get(n.parent).push(n);
        }
    }
    if (!gateRule) gateRule = sphereGateRule;

    const parentNode = node.parent != null ? tree.nodes[node.parent] : null;
    const cell = node.cell;
    // Respect a node's stamped identity (an appended child on a top-down-
    // sphere world may carry a source name); fall back to the cell id for a
    // fresh procedural node. Byte-identical for born sphere-growth (those
    // nodes have no region_id until this realiser stamps it just below).
    const region_id = nodeRegionId(node);

    const exitPlans = (childrenByParent.get(node.index) ?? []).map((child) => ({
        side: child.side,
        gate: child.gate,
        gateCounts: child.gateCounts,
        // A child with an AUTHORED entry gate (region-atlas) contributes the
        // real game's own rule for coming this way, verbatim. `gate` is still
        // the item-level view the substrates gate their GEOMETRY on; the rule is
        // what the compiled world says, so an OR keeps both ways in instead of
        // collapsing to the one branch the sorter scheduled.
        rule: child.gateRule ?? gateRule(child.gate, child.gateCounts),
        ...(child.gateRule ? { authoredRule: child.gateRule } : {}),
    }));

    let entrances = [];
    let parentExitPlaced = null;
    let entranceSide = null;
    let entranceTile = null;
    if (parentNode) {
        const parentRegion = grid.getRegion(parentNode.cell);
        parentExitPlaced = parentRegion.exits_placed.find((e) => e.side === node.side);
        if (!parentExitPlaced) {
            throw new Error(`growSpheres: parent '${parentRegion.region_id}' has no `
                + `exit on side ${node.side} for '${region_id}'`);
        }
        entranceSide = OPPOSITE_SIDE[node.side];
        // ⛓ G0: a SIDES-only parent keeps its `exits_placed` (so the throw
        // above does not fire) but stores no tile — its side's midpoint.
        entranceTile = mirrorTileAcrossSide(
            exitTileForMirror(parentRegion.substrate, parentExitPlaced.tile_position,
                node.side, regionSize),
            node.side, regionSize);
        entrances = [{ side: entranceSide, tile: entranceTile }];
    }

    // ⛓ ITEM INTRODUCTION — a location the planner put behind an introduced item carries its rule.
    const locations = node.items.map((it) => ({ id: it.id, item: it.item, rule: it.rule ?? null }));

    return {
        region_id, cell, parentNode, parentExitPlaced,
        exitPlans, entrances, entranceSide, entranceTile, locations,
    };
}

/**
 * Apply the parent back-exit that growSpheresGen adds after placeRegion (a
 * reciprocal exit on the entrance tile; buildRulesJson's post-pass copies the
 * forward gate's rule onto it). A re-realised region is fresh, so it must get
 * the same back-exit wired to the same parent exit. No-op for the root or when
 * bidirectional exits are disabled. Mutates `region` (and the parent's stored
 * world exit) in place.
 */
function applySphereBackExit(grid, node, specs, region, { assumeBidirectional = true } = {}) {
    if (!assumeBidirectional || !specs.parentNode) return;
    const parentRegion = grid.getRegion(specs.parentNode.cell);
    insertBackExit(grid, {
        region,
        parentRegion,
        backExitId: parentRegion.region_id,
        entranceTile: specs.entranceTile,
        entranceSide: specs.entranceSide,
        targetRegion: parentRegion.region_id,
        targetExitId: specs.parentExitPlaced.exit_id,
        isTeleporter: node.isTeleporter,
    });
}

/**
 * Re-roll ONE region's interior on a new seed, keeping its entrances, exits,
 * locations and access rules fixed (so neighbours don't desync). Zone
 * substrates only (bounce): exits are portals on sides, not positional, so the
 * re-roll is fully local. Procedural/maze re-roll is rejected — the exit tile
 * position feeds adjacency stitching, so a naive re-roll could move an exit off
 * the shared edge and break the link (use the editor instead). Replaces the
 * region in the grid in place and returns it.
 */
export function reRollSphereRegion(grid, node, tree, {
    seed, regionSize, regionParams = {}, assumeBidirectional = true,
    // The world's sphere plan, for the REGION HELD ITEMS the re-rolled zone is
    // handed (as the first build was). Absent → no `held` (unknown).
    spherePlan = null,
} = {}) {
    if (!regionSize || !regionSize.width || !regionSize.height) {
        throw new Error('reRollSphereRegion: regionSize.{width,height} required');
    }
    const adapter = getAdapter(node.substrate);
    if (typeof adapter.generateRegionCore === 'function') {
        throw new Error(`reRollSphereRegion: substrate '${node.substrate}' is procedural `
            + '(maze) — re-roll is not supported yet (its exit tile positions feed '
            + 'adjacency stitching). Edit the region instead.');
    }
    if (typeof adapter.generateZoneForSpecs !== 'function'
            && typeof adapter.generateZoneForSpecsGen !== 'function') {
        throw new Error(`reRollSphereRegion: substrate '${node.substrate}' has no zone realiser`);
    }
    const specs = buildNodeRealiserSpecs(node, tree, grid, regionSize);
    const held = spherePlan ? sphereHeldItems(spherePlan, node, tree.nodes) : null;
    const gen = buildSphereZoneRegion({
        substrate: node.substrate,
        region_id: specs.region_id,
        regionSize,
        exitPlans: specs.exitPlans,
        locations: specs.locations,
        entranceSide: specs.entranceSide,
        entryGate: node.gate,
        entryGateCounts: node.gateCounts,
        regionParams,
        seed,
        zoneOrdinal: sphereZoneOrdinal(node, tree),
        adapter,
        ...(held ? { held } : {}),
    });
    let r = gen.next();
    while (!r.done) r = gen.next();
    const region = r.value;
    applySphereBackExit(grid, node, specs, region, { assumeBidirectional });
    const replaced = getRegionExits(grid.getRegion(specs.cell));
    for (const e of (replaced instanceof Map ? [...replaced.values()] : (replaced ?? []))) {
        if (!e.isBackExit) grid.deleteTeleporter(specs.cell, e.exit_id);
    }
    grid.replaceRegion(specs.cell, region);
    // ⛓ PIPELINE RELAYOUT R2 — the re-realised region's forward exits are NEW
    //   exits (their ids encode the side they are born on), and `Grid.teleporters`
    //   is keyed by exit (R1): an entry kept under the replaced exit's id would
    //   point nowhere, so a child linked by teleporter — after an exit-side move,
    //   then a layout move — lost its link and the oracle broke. Each child's
    //   teleporter is re-derived by the side law on the exit that now serves its
    //   side (the planner keeps one child per side, so that exit is exact).
    for (const child of tree.nodes) {
        if (child.parent !== node.index || !child.cell) continue;
        const placed = (region.exits_placed ?? []).find((p) => p.side === child.side);
        if (placed && !linkIsAdjacentOnSide(grid, specs.cell, child.side, child.cell)) {
            grid.setTeleporter(specs.cell, placed.exit_id, child.cell);
        }
    }
    // The re-realised region has FRESH exits with no grid-level wiring yet
    // (target_region is resolved by stitchGrid, not the realiser). Re-run the
    // same stitch + walls tail growSpheresGen runs so the new forward exits
    // resolve to their neighbours by side-adjacency — without it the region's
    // children go unreachable and the oracle breaks. stitchGrid leaves the
    // driver-managed back-exits (not in exits_placed) alone, and is idempotent
    // for the untouched regions (target_region is stable across a re-roll, as
    // exit sides are preserved).
    stitchGrid(grid);
    wallOffUnusedExits(grid);
    return grid.getRegion(specs.cell);
}

// Capture the grid's STITCHED forward links as position-independent records
// {fromId, exitId, side, toId} (region_id + the exit's id + its side + target
// region_id). Back-exits are skipped — they store their target directly and
// aren't re-stitched. Used to rebuild teleporters after a layout move/swap; the
// exit id is what keys the rebuilt teleporter, so two links leaving one side
// stay two.
function captureForwardLinks(grid) {
    const links = [];
    for (const region of grid.allRegions()) {
        const exits = getRegionExits(region);
        const entries = exits instanceof Map ? [...exits.entries()]
            : (exits ?? []).map((e) => [e.exit_id, e]);
        for (const [exitId, e] of entries) {
            if (e.isBackExit || !e.targetRegion || !e.side) continue;
            links.push({ fromId: region.region_id, exitId, side: e.side, toId: e.targetRegion });
        }
    }
    return links;
}

/**
 * ⛓⛓ **THE SIDE LAW — ONE SPELLING.** A link leaving `fromCell` on `side` for a
 * region at `toCell` is ADJACENT iff `toCell` is `fromCell`'s neighbour on that
 * side; otherwise it is a TELEPORTER. `relayoutSphereGrid` below decides where
 * to set a teleporter with it, and the APWorld editor's map moves (PRESET
 * SIDECARS M2, `apworldEditor/regionLayout.js`) decide which payload exits flip
 * with it — one function, so the two cannot drift.
 *
 * ⛓ MEASURED 2026-09-11 (M2, over the 38 committed slots with `grid_cell`s): it
 * reproduces EVERY stored `isTeleporter` flag — maze forward 1,633/1,633 and
 * back 756/756, bounce 50, jta 20, text_adventure 25, runner 18 — except
 * `omsi_region_split_test`'s two hand-authored DIAGONAL exits, which are stored
 * `false` (not adjacent on any side, so this law and the any-side
 * `cellsAreAdjacent` both call them teleporters).
 *
 * It is a law about ONE exit, and `Grid.teleporters` is keyed by exit
 * (`cell:exit_id`) to match: a region may hold any number of teleporters on one
 * side — see the PIPELINE RELAYOUT R1 note on `relayoutSphereGrid`.
 */
export function linkIsAdjacentOnSide(grid, fromCell, side, toCell) {
    const nb = grid.neighborCell(fromCell, side);
    return !!nb && nb.gx === toCell.gx && nb.gy === toCell.gy;
}

/**
 * Re-derive the grid's connections after a layout edit (move/swap). The logical
 * links (which exit of which region connects to which region, on which side) are
 * position-independent (region_id + exit id + side), so we: capture them, drop
 * all teleporters, then for each link set a teleporter ON THAT EXIT when the
 * endpoints AREN'T geographically adjacent on its side (adjacency resolves
 * itself), and finally stitchGrid re-derives every forward exit's target_region
 * (a teleporter takes precedence over adjacency, so a moved region's exit
 * resolves to its intended target even if some other region now sits next to
 * it). Back-exits keep their stored targets untouched; then every exit's
 * `isTeleporter`, back exits included, is judged by the side law
 * (`judgeExitFlagsBySideLaw`). Returns `grid`.
 *
 * ⛓ PIPELINE RELAYOUT R1 (2026-09-13) — THE RECORD OF THE FIX. The teleporter
 * map used to be keyed `cell:side`, so a region with two links leaving one side
 * kept only the last-written target, and stitchGrid pointed every exit on that
 * side (a teleporter's adjacent sibling included) at it. Measured on the
 * product's own gesture — the Procgen Pipeline's Move Region on the top-down
 * APCalc world (seed 4, 10×10, 81 regions, 51 forward teleporter exits held in
 * 26 map entries), moved (4,5)→(2,0) and back — it left 28 forward exits on 16
 * regions pointing at the wrong region, 21 of them on regions the move never
 * touched. Keyed by exit, the same round trip changes nothing
 * (`topDownRelayoutIdentity.test.js`).
 */
export function relayoutSphereGrid(grid) {
    const links = captureForwardLinks(grid);
    grid.clearTeleporters();
    const cellOf = new Map(grid.allRegions().map((r) => [r.region_id, r.cell]));
    for (const { fromId, exitId, side, toId } of links) {
        const from = cellOf.get(fromId);
        const to = cellOf.get(toId);
        if (!from || !to) continue;
        if (linkIsAdjacentOnSide(grid, from, side, to)) continue; // adjacency resolves it
        grid.setTeleporter(from, exitId, to);
    }
    stitchGrid(grid);
    judgeExitFlagsBySideLaw(grid, cellOf);
    return grid;
}

/**
 * After a relayout's re-stitch, set EVERY exit's `isTeleporter` (back exits
 * included) by the side law — the same `linkIsAdjacentOnSide` arithmetic the
 * teleporter rebuild above used for the forward exits, so a forward exit's flag
 * is the one stitchGrid just wrote, and a BACK exit (which stitchGrid skips)
 * stops carrying the flag of its region's old cell. An exit with no side, or no
 * target, has no link to judge. An exit whose target region is not placed on
 * the grid is left as it is, not thrown.
 *
 * ⛓ PIPELINE RELAYOUT C1 (2026-09-14) — NO LIST OF THOSE EXITS IS RETURNED.
 * R1 returned one (`{grid, unplacedTargets}`) and no caller read it. Measured
 * before dropping it: 0 such exits over the 38 committed slots with grid cells
 * (2,512 sided exits with a target), over 72 generated top-down worlds (12
 * games × 3 grid sizes × 2 seeds) and over 36 sphere worlds truncated by
 * `truncateSphereWorld` and then moved through the recorded op — nothing the
 * product builds reaches this branch, so a summary of it was dead API.
 */
function judgeExitFlagsBySideLaw(grid, cellOf) {
    for (const region of grid.allRegions()) {
        const exits = getRegionExits(region);
        const entries = exits instanceof Map ? [...exits.entries()]
            : (exits ?? []).map((e) => [e.exit_id, e]);
        for (const [exitId, e] of entries) {
            if (!e?.side || !e.targetRegion) continue;
            const to = cellOf.get(e.targetRegion);
            if (!to) continue;
            e.isTeleporter = !linkIsAdjacentOnSide(grid, region.cell, e.side, to);
        }
    }
}

/**
 * Move the region at `fromCell` to an EMPTY `toCell`, preserving all its
 * connections (rewired via relayoutSphereGrid). Geometry is untouched (sides
 * unchanged) — only the grid placement changes. Throws if fromCell is empty or
 * toCell is occupied.
 */
export function moveSphereRegion(grid, fromCell, toCell) {
    if (!grid.hasRegion(fromCell)) {
        throw new Error(`moveSphereRegion: no region at (${fromCell.gx},${fromCell.gy})`);
    }
    if (grid.hasRegion(toCell)) {
        throw new Error(`moveSphereRegion: target (${toCell.gx},${toCell.gy}) is occupied`);
    }
    if (!grid.isInBounds(toCell)) {
        throw new Error(`moveSphereRegion: target (${toCell.gx},${toCell.gy}) out of bounds`);
    }
    grid.relocateRegions([{ from: fromCell, to: toCell }]);
    return relayoutSphereGrid(grid);
}

/**
 * Swap the two regions at `cellA` and `cellB`, preserving every connection
 * (rewired via relayoutSphereGrid). Geometry untouched. Throws if either cell
 * is empty.
 */
export function swapSphereRegions(grid, cellA, cellB) {
    if (!grid.hasRegion(cellA) || !grid.hasRegion(cellB)) {
        throw new Error('swapSphereRegions: both cells must hold a region');
    }
    grid.relocateRegions([{ from: cellA, to: cellB }, { from: cellB, to: cellA }]);
    return relayoutSphereGrid(grid);
}

// Midpoint tile of a region side (where a single exit on that side draws/sits),
// matching resolveExitTilePositions' even distribution for one exit.
function sideMidpointTile(side, regionSize) {
    const lastX = regionSize.width - 1;
    const lastY = regionSize.height - 1;
    const along = (span) => Math.max(0, Math.min(span - 1, Math.round(0.5 * (span - 1))));
    if (side === 'N') return { x: along(regionSize.width), y: 0 };
    if (side === 'S') return { x: along(regionSize.width), y: lastY };
    if (side === 'W') return { x: 0, y: along(regionSize.height) };
    return { x: lastX, y: along(regionSize.height) }; // E
}

// Relabel ONE exit to a new side: update its world-exit side + tile coords, its
// exits_placed entry (forward exits only), and its extracted_rules position so
// stitchGrid still matches it. Returns the exit's previous side. Does NOT touch
// the payload (the caller runs the substrate's declared `exitSides.relabel`) or
// re-stitch.
//
// ⛓ PRESET SIDECARS G1 — the same law as every other minting site: a
// SIDES-only region (`carriesExitTiles` false) gets its SIDE and no tile. A tile
// it still carries (a document written before its substrate declared sides) is
// on the OLD side, so it is removed rather than left for the Map to draw there;
// the renderer then places the exit by side. A tiles region is unchanged.
function relabelExitSide(region, exitId, newSide, regionSize) {
    const tile = carriesExitTiles(region.substrate) ? sideMidpointTile(newSide, regionSize) : null;
    const exits = getRegionExits(region);
    const we = exits instanceof Map ? exits.get(exitId)
        : (exits ?? []).find((e) => e.exit_id === exitId);
    const oldSide = we?.side ?? null;
    if (we) {
        we.side = newSide;
        if (tile) { we.x = tile.x; we.y = tile.y; } else { delete we.x; delete we.y; }
    }
    const placed = (region.exits_placed ?? []).find((p) => p.exit_id === exitId);
    if (placed) {
        placed.side = newSide;
        if (tile) placed.tile_position = { x: tile.x, y: tile.y };
        else delete placed.tile_position;
    }
    const ex = (region.extracted_rules?.exits ?? []).find((e) => e.id === exitId);
    if (ex) {
        if (tile) ex.position = { x: tile.x, y: tile.y };
        else delete ex.position;
    }
    return oldSide;
}

/**
 * ⛓⛓ PIPELINE RELAYOUT R2 — **THE REGION'S `exitSides` DECLARATION, OR WHY THE
 * PIPELINE CANNOT MOVE ITS EXITS.** The same reader the APWorld editor's ops ask
 * (`procgenCore/exitSides.js`), resolved through the substrate registry the way
 * every other per-substrate hook here is — no substrate name. A substrate that
 * declares nothing (the maze: its exit is a TILE, so a side move is a geometry
 * edit) or declares it malformed is refused by that absence, in words.
 *
 * @returns {{decl: {keys: string[], relabel: Function}, sharing: object} | {refusal: string}}
 */
export function regionExitSides(region) {
    const got = exitSidesOf(substrateRegistry.get(region?.substrate));
    if (got.decl) return { decl: got.decl, sharing: sideMayHoldAnotherExit(substrateRegistry.get(region.substrate)) };
    const why = got.malformed ?? 'its registry entry declares no `exitSides`, so the pipeline cannot say what '
        + 'else in the payload is keyed by side';
    return {
        refusal: `region "${region?.region_id}"'s substrate "${region?.substrate}" cannot have an exit moved `
            + `to another side — ${why}`,
    };
}

/**
 * ⛓⛓ The declared relabel of a region's payload, as the grid holds it. A grid
 * region keeps its exits on the WORLD (`region.exits`), not in
 * `playable_payload.exits`, while a relabel reads the payload's exit records
 * (the flash-zone family's `backExitSide` follows an exit whose record says
 * `isBackExit`). So the world's exits are lent to the payload for the call and
 * taken back after — a payload that carries its own `exits` keeps them. Throws
 * whatever the relabel throws, BEFORE anything is written.
 */
function relabelRegionPayload(region, decl, moves) {
    const payload = region.playable_payload ?? {};
    const lent = !Object.hasOwn(payload, 'exits');
    const exits = getRegionExits(region);
    const list = exits instanceof Map ? [...exits.values()] : (exits ?? []);
    const input = lent ? { ...payload, exits: list.map((e) => ({ ...e })) } : payload;
    const next = decl.relabel(input, moves);
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
        throw new Error(`region "${region.region_id}"'s substrate "${region.substrate}" answered the side `
            + `relabel with ${JSON.stringify(next)}, not a payload`);
    }
    if (lent) delete next.exits;
    return next;
}

/**
 * Move one of a region's exits/entrances to another side — a RELABEL: the exit
 * (world exit, `exits_placed`, `extracted_rules`) plus whatever the substrate's
 * `exitSides` declaration says its payload keys by side (⛓ PIPELINE RELAYOUT R2:
 * the flash-zone family renames `params.sidePortals` IN PLACE, moves
 * `backExitSide` with a back exit, and bounce re-points the portal arrow; the
 * text adventure keys nothing), then relayout. Geometry is untouched.
 *
 * Throws, before writing: a region whose substrate declares no `exitSides`
 * (`regionExitSides`' refusal); a target side that already carries an exit
 * when the declaration keys a payload fact by side (`sideMayHoldAnotherExit`
 * — "side … already has an exit"); a relabel that throws.
 */
export function moveSphereExitSide(grid, regionCell, exitId, newSide, regionSize) {
    const region = grid.getRegion(regionCell);
    if (!region) throw new Error('moveSphereExitSide: no region at cell');
    const sides = regionExitSides(region);
    if (sides.refusal) throw new Error(`moveSphereExitSide: ${sides.refusal}`);
    const exits = getRegionExits(region);
    const list = exits instanceof Map ? [...exits.values()] : (exits ?? []);
    const moving = list.find((e) => e.exit_id === exitId);
    if (!moving) throw new Error('moveSphereExitSide: exit not found');
    if (!sides.sharing.may && list.some((e) => e.exit_id !== exitId && e.side === newSide)) {
        throw new Error(`moveSphereExitSide: side ${newSide} already has an exit`);
    }
    const from = moving.side ?? null;
    const payload = relabelRegionPayload(region, sides.decl, [{ exitId, from, to: newSide }]);
    relabelExitSide(region, exitId, newSide, regionSize);
    if (region.playable_payload !== undefined) region.playable_payload = payload;
    return relayoutSphereGrid(grid);
}

/**
 * Swap the sides of two exits/entrances within one region — ONE simultaneous
 * declared relabel (never two moves in a row), then relayout. Geometry
 * untouched. Refused, before writing, as `moveSphereExitSide` is.
 */
export function swapSphereExitSides(grid, regionCell, exitIdA, exitIdB, regionSize) {
    const region = grid.getRegion(regionCell);
    if (!region) throw new Error('swapSphereExitSides: no region at cell');
    const sides = regionExitSides(region);
    if (sides.refusal) throw new Error(`swapSphereExitSides: ${sides.refusal}`);
    const exits = getRegionExits(region);
    const get = (id) => (exits instanceof Map ? exits.get(id)
        : (exits ?? []).find((e) => e.exit_id === id));
    const sideA = get(exitIdA)?.side;
    const sideB = get(exitIdB)?.side;
    if (!sideA || !sideB) throw new Error('swapSphereExitSides: exit not found');
    const payload = relabelRegionPayload(region, sides.decl,
        [{ exitId: exitIdA, from: sideA, to: sideB }, { exitId: exitIdB, from: sideB, to: sideA }]);
    relabelExitSide(region, exitIdA, sideB, regionSize);
    relabelExitSide(region, exitIdB, sideA, regionSize);
    if (region.playable_payload !== undefined) region.playable_payload = payload;
    return relayoutSphereGrid(grid);
}

/**
 * Reconstruct the realiser contract a zone (bounce) region was built with —
 * the same exit/location specs generateRegionZoneGen fed the substrate — so a
 * per-region editor can re-emit rules from a hand-edited level and stay
 * consistent with the logical tree. Mirrors generateRegionZoneGen's spec build:
 * forward exits carry each child's gate; the entrance side rides as the back
 * portal (ungated in braid, gated on the entry gate otherwise); locations carry
 * the node's items. Returns { exitSpecs, locationSpecs, physicsProfile, mode,
 * freeArrow, entranceSide } for assembleBounceRegionFromLevel.
 */
/**
 * Generic region-contract dispatcher: compute the engine's per-node realiser
 * specs (`buildNodeRealiserSpecs`, kept engine-internal) and hand them to the
 * substrate's `buildRegionContract` hook, which does the substrate-specific
 * shaping (exit/location specs, mode, free arrow, …). The engine never names a
 * substrate; the hook receives the specs so the substrate needs no engine
 * import. Used by the panel's Edit ▸ and the region-step verify scripts.
 */
export function buildRegionContract(substrateId, node, tree, grid, regionSize, regionParams = {}) {
    const adapter = substrateRegistry.get(substrateId);
    if (typeof adapter?.buildRegionContract !== 'function') {
        throw new Error(`buildRegionContract: substrate '${substrateId}' has no region-contract builder`);
    }
    const specs = buildNodeRealiserSpecs(node, tree, grid, regionSize);
    return adapter.buildRegionContract({ specs, node, regionParams });
}

/**
 * Build the per-region editor contract for a TOP-DOWN region (Edit ▸). The
 * sphere path (buildRegionContract above) is node/tree-shaped; top-down specs come
 * from the read-only source via buildTopDownRegionSpec. We map them to the editor
 * contract with the SAME requirement extraction generateRegionZoneGen uses
 * (extractItemRequirementFromRule), so the editor re-emits rules consistent with
 * how ② realised the region. Bounce/zone substrates only (the editor is exit-side
 * based). The entrance is geometry-only in top-down (the back-exit is added in ③),
 * so — matching ② — it is NOT pushed as a forward exit spec; entranceSide rides
 * along for the editor's back-portal geometry. Forward exits with no resolved side
 * get a clockwise free-side assignment (mirrors generateRegionZoneGen).
 */
export function buildTopDownRegionContract(layout, regionId, { regionParams = {} } = {}) {
    const region = layout.grid.getRegion(layout.cellsByName.get(regionId));
    const substrateId = layout.substrateByRegion?.[regionId] ?? region?.substrate;
    const adapter = substrateRegistry.get(substrateId);
    if (!adapter) {
        throw new Error(`buildTopDownRegionContract: unknown substrate '${substrateId}'`);
    }
    const { entrances, exitSpecs: rawExits, locationSpecs: rawLocs } = buildTopDownRegionSpec(
        layout, regionId, layout.exitSidesByExit ?? new Map(),
    );
    const requirementOf = (g) => (g?.requirement !== undefined
        ? { requirement: g.requirement, counts: g.counts ?? {} }
        : extractItemRequirementFromRule(g?.access_rule));
    const usedSides = new Set(rawExits.filter((e) => e.side).map((e) => e.side));
    const freeSides = SIDES.filter((s) => !usedSides.has(s));
    const exitSpecs = rawExits.map((e) => ({ side: e.side ?? freeSides.shift(), ...requirementOf(e) }));
    const locationSpecs = rawLocs.map((loc) => ({
        id: loc.id, item: loc.item ?? null, ...requirementOf(loc),
    }));
    const params = region?.playable_payload?.params ?? {};
    const braid = (regionParams.bounceMode ?? params.bounceLevel?.mode ?? 'braid') === 'braid';
    return {
        exitSpecs,
        locationSpecs,
        physicsProfile: regionParams.physicsProfile ?? params.physics?.profile ?? 'experimental',
        mode: braid ? 'braid' : 'column',
        freeArrow: regionParams.bounceFreeArrow ?? params.freeArrow ?? 'right',
        entranceSide: entrances[0]?.side ?? null,
    };
}

/**
 * Sphere-driven growth: realise a sphere plan as a region graph.
 * Output shape matches growMaze ({ grid, stats, startCell }) so the
 * existing compile/emit tail consumes it unchanged; `tree` rides along
 * for tests and debugging.
 */

/**
 * Placement pre-pass — assign each node in `nodes[fromIndex..]` its final
 * cell + attachment side + isTeleporter flag BEFORE any region is built. The
 * parent's exit side is committed when the PARENT is built (from its
 * children's node.side), and the child's entrance is mirrored across that same
 * side — so the side must be settled before the parent's build iteration.
 * buildSphereTree picks each child's side blind to occupancy (no cells exist
 * yet); here we have the grid, so we PREFER a free side whose neighbor cell is
 * in-bounds and unoccupied, and fall back to a remote (teleporter) cell only
 * when EVERY open side is blocked (a region can be fully surrounded by
 * earlier-placed branches).
 *
 * The occupancy + reserved-side state of the already-placed prefix
 * `nodes[0..fromIndex)` is rebuilt from their committed cells/sides, so the
 * pass runs INCREMENTALLY per batch. With fromIndex=0 over an empty prefix it
 * reproduces the original single-pass loop exactly (same rng draw order) —
 * this is the seam batched growth reuses without drift.
 */
function placeSphereTreeCells(grid, nodes, rng, {
    startCell, teleporterMinGap, dims, fromIndex = 0,
}) {
    const occupiedKeys = new Set();
    const reservedSides = new Map(); // parent index -> Set of sides spoken for
    for (let i = 0; i < fromIndex; i++) {
        const nd = nodes[i];
        if (nd.cell) occupiedKeys.add(cellKey(nd.cell));
        if (nd.parent != null && nd.side != null) {
            if (!reservedSides.has(nd.parent)) reservedSides.set(nd.parent, new Set());
            reservedSides.get(nd.parent).add(nd.side);
        }
    }
    for (let i = fromIndex; i < nodes.length; i++) {
        const node = nodes[i];
        const parentNode = node.parent != null ? nodes[node.parent] : null;
        if (!parentNode) {
            node.cell = startCell;
            node.side = null;
            node.isTeleporter = false;
            occupiedKeys.add(cellKey(startCell));
            continue;
        }
        if (!reservedSides.has(parentNode.index)) {
            reservedSides.set(parentNode.index, new Set());
        }
        const hostReserved = reservedSides.get(parentNode.index);
        // The host's entrance side (toward its OWN parent) hosts no
        // child — that's where the host's back portal / parent sit.
        const entranceOnHost = parentNode.side != null
            ? OPPOSITE_SIDE[parentNode.side] : null;
        const freeSides = SIDES.filter(
            (s) => s !== entranceOnHost && !hostReserved.has(s));
        if (freeSides.length === 0) {
            // buildSphereTree caps children per host at the side budget
            // (canHost: usedSides.size < 4), so this is unreachable; guard
            // loudly rather than assign an undefined side.
            throw new Error(`growSpheres: host '${parentNode.index}' has no free `
                + 'side for a child — buildSphereTree side budget violated');
        }
        const openSides = freeSides.filter((s) => {
            const neighbor = grid.neighborCell(parentNode.cell, s);
            return neighbor && !occupiedKeys.has(cellKey(neighbor));
        });
        let side;
        let cell;
        let isTeleporter;
        if (openSides.length > 0) {
            side = openSides[Math.floor(rng.next() * openSides.length)];
            cell = grid.neighborCell(parentNode.cell, side);
            isTeleporter = false;
        } else {
            // Every open adjacent side is occupied/out-of-bounds: go
            // remote. Still consume a free side so the parent has an
            // exit to host the teleporter.
            side = freeSides[Math.floor(rng.next() * freeSides.length)];
            cell = findDisconnectedCellFromOccupied(
                occupiedKeys, dims, rng, teleporterMinGap);
            if (!cell) {
                throw new Error('growSpheres: no free cell for region — '
                    + 'pass larger growthParams.gridDims');
            }
            isTeleporter = true;
        }
        hostReserved.add(side);
        node.cell = cell;
        node.side = side;
        node.isTeleporter = isTeleporter;
        occupiedKeys.add(cellKey(cell));
    }
}

/**
 * Realiser loop — build + place the region for each node in
 * `nodes[fromIndex..]`, yielding region/regionDone progress events. The
 * per-node realiser specs (exit plans, entrance, locations) come from
 * buildNodeRealiserSpecs (the same factoring reRollSphereRegion uses), so a
 * node range can be realised onto an already-grown grid. fromIndex=0 over the
 * full node set reproduces growSpheresGen's original inline loop exactly.
 * `total` defaults to the current node count (the batched driver passes the
 * known FINAL total so progress reads sensibly across batches).
 */
function* realiseSphereNodes(grid, nodes, tree, rng, {
    fromIndex = 0, total = nodes.length,
    regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
    assumeBidirectional, childrenByParent, stats, librarySources = null, spherePlan = null, startingItems = [],
}) {
    for (let i = fromIndex; i < nodes.length; i++) {
        yield* realiseOneSphereNode(grid, nodes[i], tree, rng, {
            total, regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
            assumeBidirectional, childrenByParent, stats, librarySources, spherePlan, startingItems,
        });
    }
}

/**
 * Realise (build + place) ONE node's region. Factored out of realiseSphereNodes
 * so a host that gains a child in a LATER batch can be re-realised through the
 * SAME path: `replace: true` swaps the region in place (grid.replaceRegion)
 * instead of placing into a fresh cell, and skips the regionsBuilt /
 * teleportersPlaced tallies (already counted on the first build). Re-realising
 * recomputes the host's exit plans from the now-larger childrenByParent, so it
 * gains the doorway/portal toward the new child while its entrance + existing
 * child sides (fixed in the placement pre-pass) are preserved. With
 * replace=false this is byte-identical to the prior inline loop body.
 */
function* realiseOneSphereNode(grid, node, tree, rng, {
    total = 0, regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
    assumeBidirectional, childrenByParent, stats, replace = false,
    librarySources = null, spherePlan = null, startingItems = [],
}) {
    // REGION HELD ITEMS: exact, from the plan (null — and so no `held` — when
    // the caller has no plan to hand). Pure; draws no rng.
    const held = spherePlan ? sphereHeldItems(spherePlan, node, tree.nodes) : null;
    const heldSpec = held ? { held } : {};
    // Cell + side were resolved by the placement pre-pass
    // (occupancy-aware adjacency, remote only when fully surrounded).
    const isTeleporter = node.isTeleporter;
    // An ATLAS node takes the atlas's own region NAME, so the entry is claimed
    // BEFORE the specs are built (region_id is the first thing they compute).
    let atlasSource = null;
    if (isAtlasSourceId(node.substrate)) {
        atlasSource = librarySources?.[node.substrate] ?? null;
        if (!atlasSource) {
            throw new Error(`growSpheres: atlas node '${node.index}' has no resolved content `
                + `source for '${node.substrate}' — a selected atlas pool must ride `
                + "growthParams.substrateConfig['<game>'].atlasDoc");
        }
        const kids = childrenByParent?.get(node.index)?.length
            ?? tree.nodes.filter((n) => n.parent === node.index).length;
        node.region_id = atlasSource.reserve(node, {
            nLocs: node.items.length, nChildSides: kids,
        });
    }
    const specs = buildNodeRealiserSpecs(node, tree, grid, regionSize, { childrenByParent });
    const {
        region_id, cell, parentNode, exitPlans, entrances, entranceSide, locations,
    } = specs;
    node.region_id = region_id;

    yield {
        type: 'region',
        index: node.index,
        total,
        region_id,
        substrate: node.substrate,
        sphere: node.wave,
        placements: locations.length,
    };

    delete node.filledBy; // the room built before, when this one replaces it
    let region;
    if (atlasSource) {
        // Region-atlas content source (region-atlas Phase 6): place a projected
        // piece of a real game map. Draws NO rng (selection is declaration
        // order among unplaced entries), so atlas-absent worlds are byte-inert.
        const placed = atlasSource.instantiate({
            region_id, regionSize, exitPlans, locations, entranceSide,
            entryGate: node.gate, entryGateCounts: node.gateCounts, regionParams,
            atlasEntryId: node.atlasEntry, arrivalIsExit: assumeBidirectional && parentNode != null, ...heldSpec,
        });
        region = placed.region;
        if (stats && placed.notes.length > 0) {
            stats.atlasNotes = [...(stats.atlasNotes ?? []), ...placed.notes];
        }
        // The driver's back-exit normally lands on the grid-MIRROR of the
        // parent's exit tile, which for a real map is very likely a wall (and,
        // since atlas regions are sized to their own bounds, may not even be in
        // this region). Arrive where the projection spawns instead — the tile
        // Phase 5b's in-app legs already prove is a valid, reachable spawn.
        specs.entranceTile = { x: region.entrance.x, y: region.entrance.y };
    } else if (isLibrarySourceId(node.substrate)) {
        // Library content source (region-library F6a): place a pre-built entry
        // against the node's specs. Draws NO rng (Q4 ruling — rng-free
        // selection, no per-node seed) so library-absent worlds are byte-inert.
        if (!librarySources?.[node.substrate]) {
            throw new Error(`growSpheres: library node '${region_id}' has no resolved `
                + `content source for '${node.substrate}' — a selected library must ride `
                + 'growthParams.substrateConfig');
        }
        const slot = sphereSlot(spherePlan, node, tree.nodes, {
            startingItems, heldAt: (n) => sphereHeldItems(spherePlan, n, tree.nodes),
        });
        const kids = childrenByParent?.get(node.index) ?? tree.nodes.filter((n) => n.parent === node.index);
        const filled = fillLibraryNode(node.substrate, librarySources, {
            region_id, regionSize, locations, entranceSide, regionParams, slot, ...heldSpec,
            entryGate: node.gate, entryGateCounts: node.gateCounts,
            exitPlans: exitPlans.map((e, i) => ({ ...e, held: slot.onward(kids[i]) })),
        });
        ({ region } = filled);
        // what the panel's fill-in line reads (`libraryFillIn.js`); not part of the world (`compactSphereTree`)
        if (filled.by !== node.substrate) node.filledBy = filled.by;
        // A captured tile room is entered by one of its own openings, not at the
        // grid mirror of the parent's exit, which can be inside its wall.
        if (region.library_way_in) specs.entranceTile = { ...region.library_way_in };
    } else {
        const adapter = getAdapter(node.substrate);
        if (typeof adapter.generateRegionCore === 'function') {
            region = buildSphereProceduralRegion({
                substrate: node.substrate,
                region_id,
                size: regionSize,
                entrances,
                exitPlans,
                locations,
                itemLib, obstacleLib, rng, params: regionParams, consumableTileOpts,
                ...heldSpec,
                ...(Array.isArray(node.introduces) ? { introductionRequests: true } : {}),
            });
            // ⛓ ITEM INTRODUCTION — requests are the GATE here: a declared item the planner did not
            //   request would move every later sphere (the plan IS the oracle), so it is refused by name.
            if (Array.isArray(node.introduces)) {
                const extra = unrequestedIntroductions(adapter, regionParams, region.extracted_rules?.locations,
                    { items: Object.fromEntries(node.introduces.map((d) => [d.item, 1])) });
                if (extra.length) throw new Error(ITEM_INTRODUCTION_REFUSALS.unrequested(region_id, extra));
            }
        } else if (typeof adapter.generateZoneForSpecs === 'function'
                || typeof adapter.generateZoneForSpecsGen === 'function') {
            region = yield* buildSphereZoneRegion({
                substrate: node.substrate,
                region_id,
                regionSize,
                exitPlans,
                locations,
                entranceSide,
                entryGate: node.gate,
                entryGateCounts: node.gateCounts,
                regionParams,
                seed: (rng.next() * 0x7fffffff) | 0,
                zoneOrdinal: sphereZoneOrdinal(node, tree),
                adapter,
                ...heldSpec,
            });
        } else {
            throw new Error(`growSpheres: substrate '${node.substrate}' has neither `
                + 'generateRegionCore nor generateZoneForSpecs');
        }
    }

    // ⛓ THE INTRODUCTIONS REPORT — a node the planner decided NONE carries the planner's reason; a filler is never
    //   asked. The plan's own items (the spec's) are the driver's, never the region's introductions.
    noteRegionIntroduction(region, regionParams, {
        driverItems: locations.map((l) => l.item).filter((i) => i != null && !(node.introduces ?? [])
            .some((d) => d.item === i)),
        reasonIfNone: node.isFiller ? INTRODUCTION_NOT_PLACED_REASONS.filler
            : (node.introductionNone ?? INTRODUCTION_NOT_PLACED_REASONS.notDrawn),
    });
    if (replace) grid.replaceRegion(cell, region);
    else grid.placeRegion(cell, region);
    if (isTeleporter) {
        // buildNodeRealiserSpecs already refused (by name) a parent with no
        // exit on node.side, so the placed exit is here whenever a parent is.
        grid.setTeleporter(parentNode.cell, specs.parentExitPlaced.exit_id, cell);
        if (!replace) stats.teleportersPlaced += 1;
    }

    // Back-exit to the parent on the entrance tile — buildRulesJson's
    // post-pass copies the forward gate's rule onto it.
    applySphereBackExit(grid, node, specs, region, { assumeBidirectional });
    if (!replace) stats.regionsBuilt += 1;
    yield {
        type: 'regionDone',
        index: node.index,
        total,
        region_id,
    };
}

/**
 * Generator core of growSpheres: yields PROGRESS EVENTS between the
 * expensive steps and returns the result. Yields never touch the rng,
 * so draining synchronously (growSpheres) is byte-identical to the
 * pre-generator implementation; the panel drains asynchronously
 * (growSpheresAsync) so the UI can repaint between events.
 *
 * Event shapes:
 *   { type: 'plan', regions, spheres }            — tree decided
 *   { type: 'region', index, total, region_id,
 *     substrate, sphere, placements }             — region build starting
 *   { type: 'attempt', attempt, attempts }        — zone-substrate
 *     generate-and-test attempt (forwarded from the adapter's
 *     generateZoneForSpecsGen when it has one)
 *   { type: 'regionDone', index, total, region_id }
 *   { type: 'phase', name }                       — stitch/walls tail
 *
 * `growthParams.startingItems` (item names): what the player starts with. The plan's spheres leave them out, so a caller
 * that has any gives them here, or a pack room that needs one is passed over (`librarySlotFit.sphereSlot`).
 */
export function* growSpheresGen(config) {
    const {
        regionSize,
        itemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        seed = 1,
        regionParams = {},
        growthParams = {},
        consumableTileOpts = null,
    } = config;
    if (!regionSize || !regionSize.width || !regionSize.height) {
        throw new Error('growSpheres: regionSize.{width,height} required');
    }
    const {
        spherePlan,
        maxItemsPerRegion = 2,
        fillerCount = 0,
        revisitRatio = 0.25,
        substrateQuotas = null,
        startSubstrate = null,
        gridDims = null,
        teleporterMinGap = 2,
        assumeBidirectional = true,
        atlasAssignments = null,
        startingItems = [],
    } = growthParams;
    if (!spherePlan) {
        throw new Error('growSpheres: growthParams.spherePlan required');
    }
    const planErrors = validateSpherePlan(spherePlan);
    if (planErrors.length > 0) {
        throw new Error(`growSpheres: invalid sphere plan — ${planErrors[0]}`);
    }
    // Upfront quota validation (same contract as the spiral): every
    // substrate must be registered and realisable by this driver —
    // procedurally (generateRegionCore) or via the sphere hook
    // (generateZoneForSpecs, landing with bounce in step 5). Library content
    // sources (`library:<id>`) have no registry entry; they are validated by
    // resolveSphereLibrarySources below (F6a) and skipped here.
    for (const [sub, count] of Object.entries(substrateQuotas ?? {})) {
        if (count <= 0 || isLibrarySourceId(sub) || isAtlasSourceId(sub)) continue;
        const adapter = substrateRegistry.get(sub);
        if (!adapter) {
            throw new Error(`growSpheres: substrate '${sub}' is not registered`);
        }
        if (typeof adapter.generateRegionCore !== 'function'
                && typeof adapter.generateZoneForSpecs !== 'function') {
            throw new Error(`growSpheres: substrate '${sub}' has neither `
                + 'generateRegionCore nor generateZoneForSpecs — it cannot '
                + 'realise requirement-targeted regions');
        }
    }
    // Pre-built content sources, keyed by source id: region-library packs
    // (`library:<id>`, F6a) and region-atlas pools (`atlas:<game>`, region-atlas
    // Phase 6). Both empty unless such a quota is set — so a world with neither
    // takes no new code path and stays byte-identical.
    const librarySources = {
        ...resolveSphereLibrarySources(substrateQuotas, config),
        ...resolveSphereAtlasSources(substrateQuotas, config),
    };

    // The tree-build and region-build can run as SEPARATE pipeline steps:
    // when a pre-built tree (and its live rng — see buildSphereGrowthTree)
    // is injected, reuse them so the random stream stays continuous. The
    // all-in-one path (no prebuiltTree) builds the tree here on a fresh
    // rng exactly as before, so its output is byte-identical.
    const prebuilt = growthParams.prebuiltTree ?? null;
    const rng = prebuilt ? (growthParams.rng ?? createRng(seed)) : createRng(seed);
    const tree = prebuilt ?? buildSphereTree(spherePlan, {
        maxItemsPerRegion, fillerCount, revisitRatio, substrateQuotas, startSubstrate,
        regionParams, atlasAssignments,
    }, rng);
    yield {
        type: 'plan',
        regions: tree.nodes.length,
        spheres: spherePlan.spheres.length,
    };

    // Auto-size a grid with room for tree growth + teleporter targets.
    const side = Math.max(5, Math.ceil(Math.sqrt(tree.nodes.length)) * 2 + 1);
    const dims = gridDims ?? { width: side, height: side };
    const grid = new Grid(dims);
    const startCell = {
        gx: Math.floor(dims.width / 2),
        gy: Math.floor(dims.height / 2),
    };

    const stats = {
        regionsBuilt: 0,
        regionsSkipped: 0,
        teleportersPlaced: 0,
        stopReason: null,
        substrateCounts: tree.substrateCounts,
        quotaFallbacks: tree.quotaFallbacks,
    };

    const childrenByParent = new Map();
    for (const node of tree.nodes) {
        if (node.parent == null) continue;
        if (!childrenByParent.has(node.parent)) childrenByParent.set(node.parent, []);
        childrenByParent.get(node.parent).push(node);
    }

    // --- Placement pre-pass + realiser ---
    //
    // Both phases are extracted (placeSphereTreeCells / realiseSphereNodes)
    // so batched growth can reuse the SAME code over a node range; here the
    // full node set is placed then realised in one pass — byte-identical to
    // the prior inline loops.
    placeSphereTreeCells(grid, tree.nodes, rng, { startCell, teleporterMinGap, dims });
    yield* realiseSphereNodes(grid, tree.nodes, tree, rng, {
        regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
        assumeBidirectional, childrenByParent, stats, librarySources, spherePlan, startingItems,
    });

    // Every exit was allocated to a specific child (or teleporter), so
    // stitching is purely confirmatory and nothing needs the
    // cross-branch reconcile pass — shortcuts can't exist by
    // construction, which is exactly what keeps the plan an exact
    // sphere oracle.
    yield { type: 'phase', name: 'stitch + walls' };
    stitchGrid(grid);
    wallOffUnusedExits(grid);
    stats.stopReason = 'plan_complete';

    return { grid, stats, startCell, tree };
}

/**
 * Resolve the effective spheres-per-batch from growthParams + the wave count.
 * null / 0 / negative / ≥ waves all mean "one batch = all spheres" (the
 * byte-identical default, which delegates to growSpheresGen). Mirrors
 * sphereSteps.resolveSpheresPerBatch — kept here so the engine has no import
 * cycle with the orchestration module.
 */
function resolveBatchSize(spheresPerBatch, waves) {
    const n = Number(spheresPerBatch);
    if (!Number.isInteger(n) || n <= 0 || n >= waves) return waves;
    return n;
}

/**
 * Realise ONE batch's regions onto the carried grid: place the new nodes'
 * cells, then realise in index order from the LOWEST host that gained a child
 * this batch to the end. New nodes (>= prevCount) are placed; earlier nodes in
 * the range (and from the room an append takes the goal out of, when that is
 * earlier) are RE-realised in place (a re-realised host moves its positional
 * maze exit tiles, desyncing descendants — so the tail rebuilds top-down). The
 * childless root is deferred until it gains a child. `placed` (a Set of node
 * indices on the grid) is carried across batches and drives replace-vs-place.
 *
 * Shared by growSpheresBatchedGen AND the batch-aware step runner (③), so the
 * two produce identical worlds for a given batch size — one realise-batch
 * implementation, no drift.
 */
export function* realiseSphereBatchGen(grid, nodes, tree, rng, {
    prevCount, placed, startCell, teleporterMinGap, dims,
    total, regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
    assumeBidirectional, stats, librarySources = null, spherePlan = null, startingItems = [],
}) {
    // childrenByParent over ALL nodes, in index order (== stable exit-plan
    // order); touchedPriorHosts = earlier-batch hosts that gained a child now.
    const childrenByParent = new Map();
    const touchedPriorHosts = new Set();
    for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (node.parent == null) continue;
        if (!childrenByParent.has(node.parent)) childrenByParent.set(node.parent, []);
        childrenByParent.get(node.parent).push(node);
        if (i >= prevCount && node.parent < prevCount) touchedPriorHosts.add(node.parent);
    }
    placeSphereTreeCells(grid, nodes, rng, {
        startCell, teleporterMinGap, dims, fromIndex: prevCount,
    });
    let realiseStart = prevCount;
    for (const h of touchedPriorHosts) realiseStart = Math.min(realiseStart, h);
    // An append marks the room its goal leaves (`appendSphere`); built again, the room is a new one without the mark.
    const oldGoal = nodes.findIndex((n, i) => i < prevCount && n.cell && grid.getRegion(n.cell)?.holds_old_goal);
    if (oldGoal >= 0) realiseStart = Math.min(realiseStart, oldGoal);
    const realiseOpts = {
        total, regionSize, itemLib, obstacleLib, regionParams, consumableTileOpts,
        assumeBidirectional, childrenByParent, stats, librarySources, spherePlan, startingItems,
    };
    for (let i = realiseStart; i < nodes.length; i++) {
        const node = nodes[i];
        const hasChildren = (childrenByParent.get(i)?.length ?? 0) > 0;
        // Defer the childless root (zone substrates reject a parent-less,
        // child-less region); all other nodes have a parent → a leaf is fine.
        if (node.parent == null && !hasChildren) continue;
        yield* realiseOneSphereNode(grid, node, tree, rng, {
            ...realiseOpts, replace: placed.has(i),
        });
        placed.add(i);
    }
}

/**
 * Batched, sphere-major sphere growth. Instead of building the WHOLE tree and
 * then realising it (growSpheresGen), this interleaves topology + realisation a
 * BATCH of spheres at a time: wire batch b's waves onto the nodes built so far,
 * place + realise their regions onto the carried grid, then RE-REALISE any
 * earlier-batch host that gained a child this batch (so it grows the doorway /
 * portal toward the new region — the "re-realise the host" attach strategy).
 *
 * The single rng stream is shared across wiring + realisation, so the draw
 * ORDER differs from the step-major path — batch < all is EXPECTED to diverge
 * (an explicit setting, not a regression). batch = all (the default) takes the
 * early return into growSpheresGen and stays byte-identical.
 *
 * Same config shape + event stream as growSpheresGen; the grid is auto-sized
 * up front from the allocation's total region count (Phase 2 keeps the full
 * plan known up front — growable grids are Phase 4 / append).
 */
export function* growSpheresBatchedGen(config) {
    const {
        regionSize,
        itemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        seed = 1,
        regionParams = {},
        growthParams = {},
        consumableTileOpts = null,
    } = config;
    if (!regionSize || !regionSize.width || !regionSize.height) {
        throw new Error('growSpheres: regionSize.{width,height} required');
    }
    const {
        spherePlan,
        maxItemsPerRegion = 2,
        fillerCount = 0,
        revisitRatio = 0.25,
        substrateQuotas = null,
        startSubstrate = null,
        gridDims = null,
        teleporterMinGap = 2,
        assumeBidirectional = true,
        spheresPerBatch = null,
        startingItems = [],
    } = growthParams;
    if (!spherePlan) {
        throw new Error('growSpheres: growthParams.spherePlan required');
    }
    const waves = spherePlan.spheres.length;
    // batch = all (default): the step-major path, byte-identical. Delegate so
    // there is ONE implementation of the monolithic build.
    if (resolveBatchSize(spheresPerBatch, waves) >= waves) {
        return yield* growSpheresGen(config);
    }
    const batch = resolveBatchSize(spheresPerBatch, waves);

    const planErrors = validateSpherePlan(spherePlan);
    if (planErrors.length > 0) {
        throw new Error(`growSpheres: invalid sphere plan — ${planErrors[0]}`);
    }
    for (const [sub, count] of Object.entries(substrateQuotas ?? {})) {
        if (count <= 0 || isLibrarySourceId(sub) || isAtlasSourceId(sub)) continue;
        const adapter = substrateRegistry.get(sub);
        if (!adapter) {
            throw new Error(`growSpheres: substrate '${sub}' is not registered`);
        }
        if (typeof adapter.generateRegionCore !== 'function'
                && typeof adapter.generateZoneForSpecs !== 'function') {
            throw new Error(`growSpheres: substrate '${sub}' has neither `
                + 'generateRegionCore nor generateZoneForSpecs — it cannot '
                + 'realise requirement-targeted regions');
        }
    }
    // Pre-built content sources (library packs + atlas pools) — same as
    // growSpheresGen.
    const librarySources = {
        ...resolveSphereLibrarySources(substrateQuotas, config),
        ...resolveSphereAtlasSources(substrateQuotas, config),
    };

    const opts = {
        maxItemsPerRegion, fillerCount, revisitRatio,
        substrateQuotas, startSubstrate, regionParams,
    };
    const rng = createRng(seed);
    // ②a — allocation draws ALL fillers up front (a fixed-count draw), exactly
    // as the step-major path, so the filler→wave assignment is independent of
    // the batch size.
    const { allocation } = allocateSphereTree(spherePlan, opts, rng);
    const totalNodes = allocation.regionsPerWave.reduce((a, b) => a + b, 0) + fillerCount;

    // Auto-size the grid from the FINAL region count (the full plan is known
    // up front in Phase 2), matching growSpheresGen's sizing.
    const side = Math.max(5, Math.ceil(Math.sqrt(totalNodes)) * 2 + 1);
    const dims = gridDims ?? { width: side, height: side };
    const grid = new Grid(dims);
    const startCell = {
        gx: Math.floor(dims.width / 2),
        gy: Math.floor(dims.height / 2),
    };

    const ctx = createSphereWiringContext(spherePlan, allocation, opts, rng);
    const nodes = ctx.nodes; // live accumulator
    const tree = { nodes, substrateCounts: ctx.substrateCounts, quotaFallbacks: 0 };
    const stats = {
        regionsBuilt: 0,
        regionsSkipped: 0,
        teleportersPlaced: 0,
        stopReason: null,
        substrateCounts: ctx.substrateCounts,
        quotaFallbacks: 0,
    };

    yield { type: 'plan', regions: totalNodes, spheres: waves };

    // Node indices whose region is on the grid — carried across batches; drives
    // replace-vs-place in realiseSphereBatchGen.
    const placed = new Set();

    for (let wStart = 0; wStart < waves; wStart += batch) {
        const wEnd = Math.min(wStart + batch, waves);
        const prevCount = nodes.length;

        // ②b — wire this batch's waves onto the existing nodes.
        for (let w = wStart; w < wEnd; w++) ctx.wireWave(w);

        // ②c — item placement (no rng): clear + re-place all (idempotent for
        // already-realised waves; the new waves' items land on their nodes).
        for (const nd of nodes) nd.items = [];
        placeSphereTreeItems(spherePlan, nodes);
        scheduleSphereIntroductions(spherePlan, nodes, { regionParams, entryOf: registryEntryOf });

        // ③ — place + realise this batch (and re-realise the affected tail).
        yield* realiseSphereBatchGen(grid, nodes, tree, rng, {
            prevCount, placed, startCell, teleporterMinGap, dims,
            total: totalNodes, regionSize, itemLib, obstacleLib, regionParams,
            consumableTileOpts, assumeBidirectional, stats, librarySources, spherePlan, startingItems,
        });
    }

    stats.substrateCounts = ctx.substrateCounts;
    stats.quotaFallbacks = ctx.quotaFallbacks();
    tree.quotaFallbacks = ctx.quotaFallbacks();

    yield { type: 'phase', name: 'stitch + walls' };
    stitchGrid(grid);
    wallOffUnusedExits(grid);
    stats.stopReason = 'plan_complete';

    return { grid, stats, startCell, tree };
}

/**
 * Batched sphere growth, asynchronous (drains growSpheresBatchedGen, forwarding
 * progress + yielding to the event loop). batch = all is byte-identical to
 * growSpheresAsync (delegates to growSpheresGen).
 */
export async function growSpheresBatchedAsync(config, onProgress = null) {
    const gen = growSpheresBatchedGen(config);
    let r = gen.next();
    while (!r.done) {
        onProgress?.(r.value);
        // eslint-disable-next-line no-await-in-loop
        await yieldedWait(r.value);
        r = gen.next();
    }
    return r.value;
}

/**
 * Sphere-driven growth, synchronous: drains growSpheresGen with no
 * pauses — byte-identical to the pre-generator implementation (yields
 * never touch the rng). All headless callers and tests use this.
 */
export function growSpheres(config) {
    const gen = growSpheresGen(config);
    let r = gen.next();
    while (!r.done) r = gen.next();
    return r.value;
}

/**
 * Sphere-driven growth, asynchronous: forwards each progress event to
 * `onProgress` and yields to the event loop between events so the UI
 * can repaint (the panel's Generate progress indicator). Identical
 * output to growSpheres.
 */
export async function growSpheresAsync(config, onProgress = null) {
    const gen = growSpheresGen(config);
    let r = gen.next();
    while (!r.done) {
        onProgress?.(r.value);
        await yieldedWait(r.value);
        r = gen.next();
    }
    return r.value;
}

// Extract the validated sphere plan + buildSphereTree opts from a
// growSpheres-shaped config, so the all-in-one tree build and the three
// stepped sub-phases set up identically (same defaults, same validation).
function sphereTreeSetup(config, label) {
    const { regionParams = {}, growthParams = {} } = config;
    const {
        spherePlan,
        maxItemsPerRegion = 2,
        fillerCount = 0,
        revisitRatio = 0.25,
        substrateQuotas = null,
        startSubstrate = null,
        atlasAssignments = null,
    } = growthParams;
    if (!spherePlan) {
        throw new Error(`${label}: growthParams.spherePlan required`);
    }
    const planErrors = validateSpherePlan(spherePlan);
    if (planErrors.length > 0) {
        throw new Error(`${label}: invalid sphere plan — ${planErrors[0]}`);
    }
    const opts = {
        maxItemsPerRegion, fillerCount, revisitRatio, substrateQuotas, startSubstrate,
        regionParams, atlasAssignments,
    };
    return { plan: spherePlan, opts };
}

/**
 * Build ONLY the region tree (step ② of stepped sphere growth) on a
 * fresh rng, returning the tree AND the live rng. Feed both back into
 * growSpheresGen via growthParams.{prebuiltTree, rng} for the region
 * build (step ③) so the random stream continues unbroken — the stepped
 * path is then byte-identical to the all-in-one growSpheres. Takes the
 * same config shape as growSpheresGen.
 */
export function buildSphereGrowthTree(config) {
    const { plan, opts } = sphereTreeSetup(config, 'buildSphereGrowthTree');
    const rng = createRng(config.seed ?? 1);
    const tree = buildSphereTree(plan, opts, rng);
    return { tree, rng };
}

/**
 * ②a stepped entry — validate the plan, create a fresh rng, and run the
 * Allocate phase. Returns { plan, opts, allocation, rng }; the panel stashes
 * plan/opts and feeds the (possibly edited) allocation into wireSphereTree
 * for ②b. Re-running this re-derives the rng from seed at the post-allocate
 * position (allocate's fillerWaves draws are a fixed count), so a downstream
 * sub-step can restart on the correct rng without snapshotting its state.
 */
export function buildSphereAllocation(config) {
    const { plan, opts } = sphereTreeSetup(config, 'buildSphereAllocation');
    const rng = createRng(config.seed ?? 1);
    const { allocation } = allocateSphereTree(plan, opts, rng);
    return { plan, opts, allocation, rng };
}

/**
 * Why these regions can't go into a file, or null (⚖ the maintainer 2026-12-19): the rules count on every part a room holds,
 * so a room isn't written without one. What would be lost is the substrate's answer (registry field `regionLoss`).
 */
export function regionLossRefusal(regions) {
    const losses = [...regions].map((region) => ({
        region_id: region.region_id,
        loss: substrateRegistry.get(region.substrate ?? DEFAULT_SUBSTRATE_ID)?.regionLoss?.(region) ?? null,
    })).filter(({ loss }) => loss !== null);
    return losses.length > 0 ? regionLossSentence(losses) : null;
}

export function buildPresetSidecars(grid, {
    playerId = '1',
    baseObstacleLib = DEFAULT_OBSTACLES,
    baseItemLib = DEFAULT_ITEMS,
    // Loop-mode opt-in. When true, every region's playable_payload gets
    // `manaEnabled: true`, activating the substrate's mana hooks at
    // runtime. Default false — existing presets stay cost-free unless
    // the caller explicitly enables loop mode. Future: per-region map.
    manaEnabled = false,
    // Fog-of-war flag. Substrate consumers default to fog ON when the
    // field is absent; explicit `fogEnabled: false` is the legacy
    // "reveal everything on entry" opt-out. Maze substrate hides
    // un-stepped tiles + fires per-tile discovery; text-adventure
    // substrate skips its on-entry "discover everything in region"
    // shortcut and renders undiscovered locations / exits as ???
    // placeholders that the player reveals one-at-a-time via the
    // explore action. Defaults to true (decoupled from manaEnabled
    // since the flip — pass `false` explicitly to opt out).
    fogEnabled = true,
    // How rooms are entered ('zone'), for the substrates that declare an
    // `arrival` payload field; null = none stamped. See serializeRegionEntry.
    arrival = null,
} = {}) {
    const regionMap = {};
    // ⛓ The 5th `serializeWorld` argument — what a payload can only know
    // AFTER stitching: which substrate plays the region an exit leads to. A
    // substrate whose sidecar records a crossing's far side (flash_seedling's
    // `target_substrate` on an `external` door) reads it; every other
    // serializer takes four arguments and never sees it.
    //
    // ⛓ seedling generated G1 — and `ordinalOfRegion`: the region's index among
    // the regions of ITS OWN substrate, in sidecar order (the order written
    // below). A substrate whose play-time runtime numbers its regions (a
    // generated Seedling room is a LEVEL of the set assembled at play) writes it;
    // no other serializer reads it.
    const substrateById = new Map();
    const ordinalById = new Map();
    const countBySubstrate = new Map();
    for (const region of grid.allRegions()) {
        const substrate = region.substrate ?? DEFAULT_SUBSTRATE_ID;
        substrateById.set(region.region_id, substrate);
        const n = countBySubstrate.get(substrate) ?? 0;
        ordinalById.set(region.region_id, n);
        countBySubstrate.set(substrate, n + 1);
    }
    const serializeContext = Object.freeze({
        substrateOfRegion: (regionId) => substrateById.get(regionId) ?? null,
        ordinalOfRegion: (regionId) => ordinalById.get(regionId) ?? null,
    });
    for (const region of grid.allRegions()) {
        regionMap[region.region_id] = serializeRegionEntry(region, {
            manaEnabled, fogEnabled, baseObstacleLib, baseItemLib, serializeContext, arrival,
        });
    }
    return { [playerId]: regionMap };
}

/**
 * ⛓⛓ **ONE REGION'S SIDECAR ENTRY** — the per-region body of
 * `buildPresetSidecars`, factored out (APWORLD SUBSTRATE CHANGE R0) so the hub's
 * `regenerate-region-sidecar` op (`apworldEditor/regionRegenerate.js`) serialises a
 * regenerated region through the SAME code the pipeline writes a sidecar with, and
 * the two cannot drift. `region` is a realised descriptor (`generateRegion`'s answer,
 * after ③'s exit linking) carrying `cell`. Byte-inert by construction: the three
 * `dump-*-byteidentity.mjs` oracles are its gate.
 */
export function serializeRegionEntry(region, {
    manaEnabled = false,
    fogEnabled = true,
    // Steps cost mana in Loop mode only. The hub passes a regenerated region's own; no new world sets it. Handed to the
    // serializer (it counts the steps of such a room its own way), where the substrate declares the field.
    loopModeMana = false,
    baseObstacleLib = DEFAULT_OBSTACLES,
    baseItemLib = DEFAULT_ITEMS,
    // ⛓ seedling-pipeline T1's 5th `serializeWorld` argument — which substrate
    //   plays the region an exit leads to (`{substrateOfRegion(regionId)}`).
    //   `buildPresetSidecars` builds it over the whole grid; a caller that has
    //   no grid (the hub's op) passes what it knows, or nothing — a
    //   four-argument serializer never sees it.
    serializeContext = undefined,
    // ⛓ tutorial-bugs (⚖ the user, 2026-10-10: maze regions can work like
    //   zones) — 'zone': every arrival lands on the room's entrance. Stamped
    //   only where it means something: a substrate whose `sidecarFields`
    //   declares `arrival`, in a region with no LINKED reverse exit (the
    //   spiral's), where the runtime would otherwise land on the exit back.
    arrival = null,
} = {}) {
    const substrateId = region.substrate ?? DEFAULT_SUBSTRATE_ID;
    const adapter = getAdapter(substrateId);
    // Re-attach the engine-owned structural fields (exits + entrance)
    // onto the payload just before serialize (Phase 4c). The descriptor
    // (region.exits / region.entrance) is canonical for ALL substrates;
    // serializeWorld still reads world.exits / world.entrance, so
    // merging here keeps the substrate signatures unchanged and the
    // emitted sidecar byte-identical (maze aliases its world; zone
    // payloads append exits then entrance in the same positions the
    // faked Map / stamped entrance used to occupy). Entrance is omitted
    // when undefined (sphere-growth zone regions) to match the prior
    // "never stamped" payload.
    const entrance = getRegionEntrance(region);
    const payloadForSerialize = {
        ...region.playable_payload,
        exits: getRegionExits(region),
        ...(entrance ? { entrance } : {}),
        ...(loopModeMana && substrateRegistry.get(substrateId)?.sidecarFields?.loopModeMana ? { loopModeMana: true } : {}),
    };
    const playablePayload = adapter.serializeWorld(
        payloadForSerialize,
        region.extracted_rules,
        baseObstacleLib,
        baseItemLib,
        serializeContext,
    );
    if (manaEnabled) {
        playablePayload.manaEnabled = true;
    }
    // Emit fogEnabled explicitly so consumers can disambiguate
    // "absent → default true" from "explicit false → opt-out".
    playablePayload.fogEnabled = fogEnabled !== false;
    if (arrival
        && substrateRegistry.get(substrateId)?.sidecarFields?.arrival
        && !(playablePayload.exits ?? []).some((e) => e?.targetExitId)) {
        playablePayload.arrival = arrival;
    }
    return {
        substrate: substrateId,
        render_hint: region.render_hint ?? substrateId,
        // Driver-level layout coordinate. Lets the Region Graph
        // panel reproduce the maze's spatial layout (one Cytoscape
        // node per region, positioned by grid cell) instead of
        // running its own force-directed pass — and lets any
        // other consumer that wants to reason about adjacency
        // (e.g. distinguishing teleporter from grid-adjacent
        // edges) read the same coordinate space the maze uses.
        grid_cell: { gx: region.cell.gx, gy: region.cell.gy },
        playable_payload: playablePayload,
        // Resolved biome (substrate-supplied — null when the
        // substrate doesn't have a biome concept). Round-trips so
        // a regenerate-this-region action can reuse the same
        // biome configuration. Omitted when null to keep the
        // sidecar output minimal for substrates that ignore it.
        ...(region.biome ? { biome: region.biome } : {}),
        // Substrate-side auto-grow telemetry from generateRegionCore.
        // Read by computeProcgenStats to surface formula
        // under-provisioning in the procgen stats panel. Omitted
        // (rather than null) when the adapter didn't report it.
        ...(region.grow_telemetry ? { grow_telemetry: region.grow_telemetry } : {}),
    };
}

// stringifyRulesJson lives in shared/rulesJsonBuilder.js so the
// editor (and any other module that displays rules.json content) can
// use it without depending on the procgen pipeline. Re-exported here
// to keep existing import paths working.
export { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';

/**
 * Why `rulesJson` carries no embedded sphere log, when that is because
 * generateSphereLog REFUSED it (rules an inventory cannot decide): the
 * refusal's message (naming the rule kinds), else null. Re-runs the walk,
 * so call it only on a document without a `sphere_log`.
 */
export function sphereLogRefusal(rulesJson, playerId = '1') {
    if (Array.isArray(rulesJson?.sphere_log)) return null;
    try {
        generateSphereLog(rulesJson, { playerId });
        return null;
    } catch (e) {
        return e instanceof SphereLogNotEvaluableError ? e.message : null;
    }
}

/**
 * A world's Discovery-mode choice for `playerId`, read back off its
 * `discovery_mode` block: 'on' / 'off', or 'follow' when the slot has none.
 */
export function discoveryModeOf(rulesJson, playerId) {
    const enabled = rulesJson?.discovery_mode?.[String(playerId)]?.enabled;
    return enabled === true ? 'on' : enabled === false ? 'off' : 'follow';
}

/**
 * The `discoveryMode` key a config / envelope carries: absent at 'follow', so
 * every config written before the knob — and every default one since — keeps
 * its bytes.
 */
export function discoveryModeConfig(discoveryMode) {
    return discoveryMode && discoveryMode !== 'follow' ? { discoveryMode } : {};
}

/**
 * ⛓ bulletml N5 — call every `priceRegions` registry hook of a substrate the slot
 * uses (sorted by id): `hook({rulesJson, sphereLog, playerId, params, preparePlanner})` writes its
 * regions' payloads against the planned walk of the embedded sphere log. A hook
 * that throws leaves its payloads as they were (the world still builds; the
 * warning names the substrate). No substrate without the hook is touched.
 */
export function priceSubstrateRegions(scaffold, { playerId = '1', params = null, openWaysFor = null } = {}) {
    const pid = String(playerId);
    const ids = new Set(Object.values(scaffold?.preset_sidecars?.[pid] ?? {})
        .map((sc) => sc?.substrate).filter(Boolean));
    const preparePlanner = openWaysFor?.({ rulesJson: scaffold, sphereLog: scaffold?.sphere_log, playerId: pid });
    for (const id of [...ids].sort()) {
        const hook = substrateRegistry.get(id)?.priceRegions;
        if (typeof hook !== 'function') continue;
        try {
            hook({ rulesJson: scaffold, sphereLog: scaffold.sphere_log, playerId: pid, params, preparePlanner });
        } catch (e) {
            console.warn(`[procgenPipeline] ${id}.priceRegions failed: ${e?.message ?? e}`);
        }
    }
}

/**
 * ⛓ rule-node F3 — what a top-down compile carries from its SOURCE rules.json.
 * The compile copies the source's exit/location rules verbatim, and those rules
 * name the source's helpers, which read its options and world attributes, its
 * progression mapping and its dungeons (`parent_region.dungeon`). Measured over
 * an alttp source (I1): all items reach 111 of 268 locations from the bare
 * scaffold, and 268 with every block below — the source's own count.
 *  - `slotBlocks`: per-player blocks written verbatim as `{[playerId]: block}`
 *    (an empty one is not written, so a source without one keeps its bytes).
 *  - `worldIdentityKeys`: `world[playerId]` keys the compiled world keeps ITS
 *    own of; every other key of the source's world block is carried.
 *  - `regionGraphKeys`: region keys that are the compiled graph itself; every
 *    OTHER key a source region of the same name has and the compiled one lacks
 *    is carried (alttp: `dungeon`, `is_light_world`, `type`, `hint_text`, …).
 * NOT carried, by reason — the compile writes its own: `regions`,
 * `start_regions`, `items`, `itempool_counts`, `canonical_placements`,
 * `preset_sidecars`, the identity keys (`game_name`, `seed_name`, …); carried by
 * their own opts: `item_groups`, `starting_items`, `exporter`'s
 * `assume_bidirectional_exits`. `game_info`: the compile writes its own, but an
 * `item_check` completion condition of the source is carried onto it when the
 * compiled world holds enough of that item (`sourceGoalOf`; ⚖ the maintainer 2026-12-08 —
 * Adventure/APCalc complete on `Victory`, ALttP on `Triforce`); a goal item the
 * layout did not place often enough, or a non-item goal, keeps the scaffold's constant-true.
 * The rest of `exporter` (alttp's
 * `use_auto_indirect_conditions`): a hint to the Python exporter about the
 * SOURCE world's entrances, which the compile re-cut.
 */
export const TOPDOWN_SOURCE_CARRY = Object.freeze({
    slotBlocks: Object.freeze(['helpers', 'progression_mapping', 'dungeons']),
    worldIdentityKeys: Object.freeze(['game', 'world_class_name', 'world_directory']),
    regionGraphKeys: Object.freeze(['name', 'exits', 'locations', 'entrances']),
});

/**
 * The SOURCE world's goal as a compiled world writes it, when its completion condition is a plain `item_check`:
 * `{type: 'item_check', item}`, with `count` where it asks for more than one (⚖ the maintainer 2026-12-23).
 * null for no source, a constant goal, or any other rule shape. Read off the source, never named per game.
 */
export function sourceGoalOf(source, playerId) {
    const cond = source?.game_info?.[String(playerId)]?.completion_condition;
    if (cond?.type !== 'item_check' || typeof cond.item !== 'string') return null;
    const count = goalCountOf(cond);
    if (count === null) return null;
    return { type: 'item_check', item: cond.item, ...(count > 1 ? { count } : {}) };
}

/** Write the `TOPDOWN_SOURCE_CARRY` blocks of `source` onto `scaffold` (slot `playerId`). */
function carrySourceBlocks(scaffold, source, playerId) {
    const { slotBlocks, worldIdentityKeys, regionGraphKeys } = TOPDOWN_SOURCE_CARRY;
    for (const key of slotBlocks) {
        const block = source[key]?.[playerId];
        if (block && Object.keys(block).length) {
            scaffold[key] = { ...scaffold[key], [playerId]: structuredClone(block) };
        }
    }
    for (const [key, value] of Object.entries(source.world?.[playerId] ?? {})) {
        if (!worldIdentityKeys.includes(key)) scaffold.world[playerId][key] = structuredClone(value);
    }
    const sourceRegions = regionsOf(source, playerId);
    for (const [name, region] of Object.entries(scaffold.regions[playerId])) {
        for (const [key, value] of Object.entries(sourceRegions[name] ?? {})) {
            if (!regionGraphKeys.includes(key) && !Object.hasOwn(region, key)) region[key] = structuredClone(value);
        }
    }
}

export function buildRulesJson(grid, opts = {}) {
    const {
        startCell,
        gameName = 'Procgen Maze',
        gameDirectory = 'procgen_maze_worldgen',
        worldClassName = 'ProcgenMazeWorld',
        seed = 1,
        seedName = '',
        playerName = 'Player1',
        playerId = '1',
        itemLib = DEFAULT_ITEMS,
        obstacleLib = DEFAULT_OBSTACLES,
        // Whether back-exits inherit their forward exit's rule. Written
        // as the slot's `exporter[playerId]` flag. For grid-growth
        // output (this driver) the default is true — every gate is
        // bidirectional.
        assumeBidirectional = true,
        // Procgen metadata to embed at the top level of the output
        // rules.json. When absent, no procgen_metadata field is
        // emitted (backward compatible). Caller-supplied fields:
        //   { driver: 'grid-growth' | 'top-down',
        //     source_game?: string,                  // top-down only
        //     source_counts?: { regions, locations, exits, logic_gates },
        //     stop_reason?: string }
        // region_count and grid_dims are auto-derived from the grid.
        procgenMetadata = null,
        // Embed a procgen-side sphere log at the top level of the
        // output rules.json. The forward simulator (Phase 1.4) walks
        // the freshly-built scaffold and produces JSONL-compatible
        // entries. Default true; callers (tests, debug harnesses) can
        // disable.
        embedSphereLog = true,
        // Embed loop-mode cost data (per-region moveCost, per-location
        // cost) at the top level of the output rules.json. Requires
        // embedSphereLog. The runtime loops module auto-loads this when
        // present. Default false (loop mode is opt-in).
        enableLoopMode = false,
        // `procgenCore/openWays.js`' `openWaysFor`: the prices are planned along the ways that are open by then. Loop mode
        // needs it and refuses without it. Handed in, because it brings the state manager, and standalone pages that only
        // import this file (the maze lab) must not load the app.
        openWaysFor = null,
        // ⛓ tutorial-bugs — how this world's rooms are entered, stamped as
        // each payload's `arrival` (see serializeRegionEntry). null = stamp
        // nothing (every world before the knob).
        arrival = null,
        // Per-region XP effect mode stamped on every loop_costs region
        // entry: 'cost' (default — XP discounts mana cost), 'speed'
        // (reserved for v2 — XP discounts action time only), 'both'
        // (reserved for v2), or 'none' (XP has no effect on cost).
        // Threaded through to generateLoopCosts when enableLoopMode is
        // true.
        regionXpEffect = 'cost',
        // The world's Discovery-mode choice for its slot: 'follow' (default —
        // write nothing; discovery follows loop mode, as before the knob),
        // 'on' or 'off' → `discovery_mode[playerId] = { enabled }`, which the
        // discovery module applies on load (discovery/worldDiscoveryMode.js).
        discoveryMode = 'follow',
        // Items granted to the player at game start (from the source
        // rules.json's `starting_items[playerId]`). Filtered to items
        // present in the compiled items pool, with `sourceItems`
        // backfilling definitions for starting-only items (items that
        // exist in the source's items pool but were never placed in
        // any region — APCalc has these). Default empty.
        // ⛓ B1 — `sourceItems` also backfills every item a compiled RULE names
        // that no placed location holds (below, after the back-exits inherit).
        startingItems = [],
        sourceItems = null,
        // The SOURCE world's `item_groups[playerId]` list, written VERBATIM as
        // this document's; null (every driver with no source world) keeps the
        // synthetic `['Everything']`.
        sourceItemGroups = null,
        // The SOURCE world's locations, name → location (`sourceLocationsOf`):
        // a source event location compiles as one (`compileRegionGraph`).
        sourceLocations = null,
        // ⛓ rule-node F3 — the SOURCE rules.json a top-down compile copied its
        // rules from: its `TOPDOWN_SOURCE_CARRY` blocks ride along. null (every
        // driver with no source world) carries nothing.
        source = null,
        // Item names whose canonical placement is ALWAYS held
        // (compiled location gets pinned:true → world_generator uses
        // place_locked_item on every seed). The sphere-growth bounce start passes
        // its start-stack arrow here so even multiworld fill keeps
        // the intro pickup an arrow.
        pinnedCanonicalItems = [],
        // When set to an item name, overwrite the scaffold's default
        // constant-true completion_condition with an item_check on
        // this item (state.has(itemName) at runtime). Grid-growth
        // passes the scenario's victory item here so the generated
        // worldgen package satisfies AP's test_completion_condition.
        // Top-down leaves this null: with a `source`, the source's own
        // `item_check` goal is carried instead (`sourceGoalOf`), when the
        // compiled world holds enough of it; otherwise constant-true stays.
        completionConditionItem = null,
        // ⛓ M1 (R8) — the SOURCE Menu a top-down layout stripped
        // (`finalizeTopDown`'s `menuRegion`), emitted IN PLACE OF the synthetic
        // `{GameStart → start}` Menu: its exits (to placed targets) with their
        // rules, its locations with their items (pooled and placed like a grid
        // region's). null — grid-growth, sphere growth, a source with no Menu —
        // keeps the synthetic one, byte for byte.
        menuRegion = null,
        // The panel's procgen params bag (or the part a driver kept of it), handed to a
        // substrate's `priceRegions` hook when loop mode prices the world (bulletml N5:
        // Noiz2sa's `noiz2saFinalSpan`). null — the hooks' defaults.
        procgenParams = null,
        // `{<substrate id>: blocks}` to write in place of what the substrate's `rulesJsonBlocks` says now: a file opened
        // again keeps the blocks its substrate can't build any more (`openedRooms.openRoomsOfFile`).
        keptBlocks = null,
    } = opts;

    if (!startCell) throw new Error('buildRulesJson: startCell required');
    // ⛔ No caller-supplied log. The embedded `sphere_log` is ALWAYS
    // generateSphereLog over THIS compiled world. A `sphereLog` opt once
    // embedded a source world's log verbatim on the claim that "top-down
    // keeps source region names" — false (a compiled world adds `Menu` and
    // renames regions), so the spoiler test failed at sphere 0 on those
    // presets. Refused by name so a stale caller cannot reintroduce it.
    if (opts.sphereLog !== undefined) {
        throw new Error('buildRulesJson: the `sphereLog` option is gone — the embedded sphere_log is '
            + 'always generated over the compiled world (pass the source log to the top-down LAYOUT instead)');
    }

    const compiled = compileRegionGraph(grid, {
        startCell, itemLib, obstacleLib, playerId,
        pinnedItems: pinnedCanonicalItems,
        menuRegion,
        sourceItems,
        sourceLocations,
    });

    const scaffold = makeRulesJsonScaffold({
        gameName,
        gameDirectory,
        worldClassName,
        seed,
        seedName,
        playerName,
        // Menu is the virtual start region — AP convention. Real
        // starting geometry lives in compiled.start_region_name, which
        // Menu connects to with an unconditional exit (or, for a top-down
        // source, the source's own Menu under its own name — M1).
        startRegions: [compiled.menu_region?.name ?? 'Menu'],
    });

    if (completionConditionItem) {
        scaffold.game_info[playerId].completion_condition = {
            type: 'item_check',
            item: completionConditionItem,
        };
    }

    // Synthetic Menu region prefixed in front of compiled regions.
    // Object-literal insertion order is preserved in JSON output, so
    // Menu appears first.
    // ⛓ makeExit's own null→True_ rewrite IS the `{rule:'True_'}` this used to
    // spell inline — the third copy of that literal.
    // ⛓ M3 — a PLACED start that already carries this name (a `Menu` that is
    // a real room: sm64ex's with its 5 locations, ff1's with no exit) replaces
    // the wrapper in the spread below: its region keeps the lead, the wrapper's
    // `GameStart` is gone, and `start_regions` names it — the start IS the menu.
    const menu = compiled.menu_region ?? {
        name: 'Menu',
        exits: [makeExit('GameStart', compiled.start_region_name)],
        locations: [],
    };
    // ⛓ EDITOR v3 E2a — LEFT: this is a WRITE. `rulesGraph` is a reader with no
    //   mutating door, by design (its header: "structural and knows no rule
    //   logic"), and a writer added for one caller would be the second spelling
    //   of the document shape it exists to make single.
    scaffold.regions[playerId] = { [menu.name]: menu, ...compiled.regions };
    scaffold.items[playerId] = compiled.items;
    scaffold.itempool_counts[playerId] = compiled.itempool_counts;
    scaffold.canonical_placements[playerId] = compiled.canonical_placements;

    // AP convention: `item_groups["1"]` is a list of group *names*.
    // A source world's list is carried verbatim (its items carry their
    // groups verbatim, above). Without one, "Everything" — the standard
    // group covering all non-event items; the inventoryUI warns when the
    // list is empty, and a single-entry list suffices.
    scaffold.item_groups[playerId] = Array.isArray(sourceItemGroups)
        ? [...sourceItemGroups] : ['Everything'];
    if (source) carrySourceBlocks(scaffold, source, String(playerId));

    // Starting items: keep names that exist in the compiled items
    // pool. For names that don't, backfill the definition from
    // `sourceItems` if available (source had the item declared but
    // never placed it — e.g. APCalc's starting-only buttons). Drop
    // anything that's neither — orphan references would fail
    // rulesDoc validation as "starting item is not a defined item".
    // ⛓ B1 — through the ONE backfill (`backfillItemDefs`, below), so a starting
    // def whose verbatim id the pool already holds moves as a rule item's does.
    // ⛓ Each kept starting item is ALSO pooled: the exporter's `itempool_counts`
    // is precollected + placed (`get_itempool_counts`), and world_generator
    // inverts exactly that — its pool is `itempool_counts − starting_items −
    // locked events`. Pooling only the placed copies (as this did) left an apcalc
    // top-down world one item short per starting button: `No more spots to place`.
    if (Array.isArray(startingItems) && startingItems.length > 0) {
        backfillItemDefs(scaffold.items[playerId], startingItems, sourceItems);
        scaffold.starting_items[playerId] = startingItems
            .filter((name) => Object.hasOwn(scaffold.items[playerId], name));
        const pool = scaffold.itempool_counts[playerId];
        for (const name of scaffold.starting_items[playerId]) pool[name] = (pool[name] || 0) + 1;
    }

    // A top-down compile completes on its SOURCE's goal item (⚖ the maintainer 2026-12-08), written only now that the
    // compiled regions and starting items are on the scaffold, so `copiesOf` can tell whether this
    // world holds enough of it. Too few (a partial layout cut some off) → the scaffold's constant-true stands.
    // An explicit `completionConditionItem` (grid growth) was written above and is never overridden here.
    const sourceGoal = completionConditionItem ? null : sourceGoalOf(source, playerId);
    if (sourceGoal && copiesOf(scaffold, sourceGoal.item, playerId) >= (sourceGoal.count ?? 1)) {
        scaffold.game_info[playerId].completion_condition = sourceGoal;
    }

    // The slot's flag: every back-exit inherits the forward exit's rule.
    // `exporter[playerId].assume_bidirectional_exits` is the key's ONE home
    // (⚖ user 2026-10-03, rules F1 — per player, never top level); the
    // runtime (`StateManagerProxy.getEffectiveBidirectionalSetting`) and a
    // top-down layout over this document read it there.
    scaffold.exporter[playerId] = { ...scaffold.exporter[playerId], assume_bidirectional_exits: assumeBidirectional };

    // Bidirectional rule inheritance: for every back-exit in the
    // compiled regions, copy the paired forward exit's compiled rule.
    // Without this the back-exit's rule is True_ (its path through
    // the entrance has no obstacles), which would let the player
    // re-enter A from B without re-satisfying the gate.
    //
    // ⛓⛓ CONCEPT LIBRARY T2c — **AN AUTHORED PAYLOAD CARRIES THE COPIED RULE
    // TOO.** A substrate whose `regionRoundTrip.rules` is AUTHORED
    // (`procgenCore/roundTripRules.js`; the text adventure's `exitGates`)
    // re-emits its rules FROM its payload, and its serializer reads each gate
    // off the region's exit record. `insertBackExit` gives a back-exit's record
    // no rule, so until T2c the payload said nothing where the document said
    // the forward gate: the census's rule agreement FAILed on every such room,
    // and the round trip answered `True_` for the back-exit. So the copied rule
    // is ALSO written on that record (a clone; a `True_` is recorded ABSENT,
    // the room's own convention), and `buildPresetSidecars` below picks it up
    // unchanged. ⛔ A DERIVED substrate's record is never touched: its round
    // trip re-derives from geometry, and this pass re-applies on its rebuild.
    if (assumeBidirectional) {
        const regionsByName = {};
        for (const region of grid.allRegions()) {
            regionsByName[region.region_id] = region;
        }
        // ⛓ EDITOR v3 E2a — the SCAFFOLD is a rules.json document by now
        //   (`scaffold.regions[playerId]` was written above), so its region map
        //   is read through the ONE reader like any other.
        const compiledRegions = regionsOf(scaffold, playerId);
        for (const region of grid.allRegions()) {
            const compiledRegion = compiledRegions[region.region_id];
            if (!compiledRegion) continue;
            for (const exit of compiledRegion.exits) {
                const worldExit = getRegionExits(region)?.get(exit.name);
                if (!worldExit?.isBackExit) continue;
                const targetRegion = regionsByName[exit.connected_region];
                const compiledTarget = compiledRegions[exit.connected_region];
                if (!targetRegion || !compiledTarget) continue;
                const fwdExit = compiledTarget.exits.find(
                    (e) => e.name === worldExit.targetExitId,
                );
                if (!fwdExit) continue;
                exit.access_rule = fwdExit.access_rule;
                if (roundTripRulesOf(substrateRegistry.get(region.substrate ?? DEFAULT_SUBSTRATE_ID))
                    !== ROUND_TRIP_RULES.AUTHORED) continue;
                if (fwdExit.access_rule && fwdExit.access_rule.rule !== 'True_') {
                    worldExit.access_rule = structuredClone(fwdExit.access_rule);
                } else {
                    delete worldExit.access_rule;
                }
            }
        }
    }

    // ⛓⛓ APWORLD SUBSTRATE CHANGE B1 — **EVERY ITEM A RULE NAMES IS DEFINED.**
    // The pool above defines only the items some placed location holds, and the
    // rules ride in verbatim — so a rule naming an item nothing placed (an event,
    // a starting-only item, one whose location's region the layout left out, one
    // a return exit inherited just above) pointed at nothing (`unknown item`).
    // Each such name the source defines gets the source's def VERBATIM — id and
    // all, as the starting backfill above — and NO pool count and NO placement:
    // the item is REFERENCED, not placed (a pool count would make AP's fill place
    // a copy). Order: the compiled keys first (unchanged bytes for a world with
    // nothing to backfill), then the backfilled in first-reference (document)
    // order. A name the source lacks too stays undefined and is named by
    // `ruleItemWarnings` — the source's own gap, not the compile's to invent.
    // ⚠ The ONE departure from verbatim is the id, and only on a collision: the
    // compiled pool numbers itself from ITEM_ID_BASE upward, so a source id can
    // land on a compiled item's (measured — plan §30.0: alttp's `Silver Bow` 59).
    // Such a def moves to the lowest id ≥ ITEM_ID_BASE that no def of the
    // document holds or will hold (S1's `avoidIds` precedent); a null id (an
    // event) stays null.
    backfillItemDefs(scaffold.items[playerId], itemNamesInDocument(scaffold, playerId), sourceItems);

    // Menu is virtual — no playable payload, no sidecar entry.
    // Loop mode flips `manaEnabled: true` (substrate mana hooks).
    // Fog is on by default (the substrate's per-tile / per-explore
    // discovery applies); callers wanting the legacy reveal-on-entry
    // behavior pass `fogEnabled: false` explicitly. Per-region
    // overrides are a later v2 concern.
    //
    // ⛓ A substrate's TOP-LEVEL blocks (`rulesJsonBlocks()` on its registry
    // entry): what its runtime reads off the rules.json itself rather than off
    // a sidecar — flash_seedling's `flash_panel` (the panel engages on it) and
    // `region_atlas` (the map document it resolves). Asked ONLY of the
    // substrates that realised ≥1 region here, in grid order, so a world
    // without one carries none of its blocks and every other world's bytes are
    // what they were. ⛓ rules F2: each block is the SLOT's — written as
    // `{[playerId]: block}` (the P1a shape), never at the document level. A key
    // the document already holds is refused — two writers of one block would
    // overwrite each other silently.
    const realisedSubstrates = [];
    for (const region of grid.allRegions()) {
        const id = region.substrate ?? DEFAULT_SUBSTRATE_ID;
        if (!realisedSubstrates.includes(id)) realisedSubstrates.push(id);
    }
    for (const id of realisedSubstrates) {
        const blocks = keptBlocks?.[id] ?? substrateRegistry.get(id)?.rulesJsonBlocks?.() ?? {};
        for (const [key, value] of Object.entries(blocks)) {
            if (Object.hasOwn(scaffold, key)) {
                throw new Error(`buildRulesJson: substrate '${id}' asks for a top-level '${key}' block, `
                    + 'which this rules.json already carries — two writers of one block would overwrite '
                    + 'each other silently, so the compile refuses rather than pick one.');
            }
            scaffold[key] = { [String(playerId)]: value };
        }
    }
    // ⛓ RETURN TO MENU (procgenCore/restartWarp.js) — a realised substrate whose runtime's Restart warps the player
    // to the start declares `restartWarp`, and the slot then says `exporter[p].return_to_menu: true`: returning to
    // the menu is always possible. A flag, never an edge (⚖ the user, 2026-10-05); a world with no such substrate is
    // untouched, byte for byte.
    if (realisedSubstrates.some((id) => substrateRegistry.get(id)?.restartWarp)) declareReturnToMenu(scaffold, playerId);
    const lost = regionLossRefusal(grid.allRegions());
    if (lost) throw new Error(lost);
    scaffold.preset_sidecars = buildPresetSidecars(grid, {
        playerId,
        baseObstacleLib: obstacleLib,
        baseItemLib: itemLib,
        manaEnabled: enableLoopMode,
        arrival,
    });

    // Procgen metadata: caller-supplied fields plus auto-derived
    // region_count and grid_dims from the grid. Only emitted when the
    // caller passes procgenMetadata, so older test fixtures that
    // don't care continue to produce identical output.
    if (procgenMetadata) {
        const allRegions = [...grid.allRegions()];
        // ⛓ S2 (unbounded grid): `grid_dims` is the cells' box widened to (0,0), and `grid_origin` its top-left ONLY
        //   when that is negative (`procgenCore/cellExtent.recordedGridBox`). With every cell ≥ 0 that is max + 1
        //   and no origin, byte for byte what this block wrote before — including the slots whose lowest cell is
        //   above 0 (`seedling_atlas_sphere` AP_1 starts at (4,4)). The readers (`compositeMapDocument.mapBoundsFor`,
        //   `sidecarIssues` GRID_CELL_OUTSIDE, the sphere-tree rebuild) anchor `grid_dims` at `grid_origin`, else (0,0).
        const recorded = recordedGridBox(allRegions.map((r) => r.cell));
        // ⛓ P1a (⚖ user 2026-09-27) — the block is the SLOT's: `{[playerId]: block}`,
        //   the shape `preset_sidecars` has.
        const slotMetadata = {
            ...procgenMetadata,
            region_count: allRegions.length,
            grid_dims: recorded.grid_dims,
            ...(recorded.grid_origin ? { grid_origin: recorded.grid_origin } : {}),
        };
        // ⛓⛓ THE INTRODUCTIONS REPORT (slice 2b; `procgenCore/itemIntroduction.js`) — how many regions configured to
        // introduce an item got one, and why the rest did not, folded from the notes each driver left on the
        // regions it built. ABSENT (never empty) when no region was configured, so every other world's metadata is
        // what it was. The SLOT's, like the rest of this block.
        const introductions = introductionReport(allRegions.map(regionIntroductionOf));
        if (introductions) slotMetadata.introductions = introductions;
        // ⛓⛓ THE GOAL-CONTAINERS REPORT (goal-chest-pipeline; `procgenCore/goalContainer.js`) — how many regions
        // configured for a goal container got one, and why the rest kept their default goal, read off the slot's
        // OWN serialised sidecars through each substrate's declared `goalContainer.noteOf`. ABSENT when none was.
        const goalContainers = goalContainerReportOfSidecars(scaffold.preset_sidecars?.[String(playerId)],
            (id) => substrateRegistry.get(id));
        if (goalContainers) slotMetadata.goalContainers = goalContainers;
        // the packs of the rugs and pillars that came with a room from a room pack, for their pictures only
        const tilePacks = tilePacksToRecord(scaffold.preset_sidecars?.[String(playerId)], procgenMetadata);
        if (tilePacks?.length > 0) slotMetadata[TILE_PACKS_KEY] = tilePacks;
        scaffold.procgen_metadata = { [String(playerId)]: slotMetadata };
        // ⛓⛓ APWORLD SUBSTRATE CHANGE R6b — the config each content source was
        // installed with, for every source that declares
        // `recordablePipelineConfig` AND realised ≥1 region here (the same
        // grid-derived population as the blocks above). No declarer realised ⇒
        // no key at all, so every other world's metadata is what it was.
        const configs = recordableConfigsFor(realisedSubstrates, (id) => substrateRegistry.get(id));
        if (configs) {
            if (Object.hasOwn(procgenMetadata, SUBSTRATE_CONFIGS_KEY)) {
                throw new Error(`buildRulesJson: the caller's procgenMetadata carries '${SUBSTRATE_CONFIGS_KEY}', `
                    + 'which the compile writes from the installed sources — two writers of one block would '
                    + 'overwrite each other silently, so the compile refuses rather than pick one.');
            }
            slotMetadata[SUBSTRATE_CONFIGS_KEY] = configs;
        }
    }

    // Procgen-side sphere log — Phase 4. Walks the freshly-built
    // scaffold against the forward simulator's accessibility model
    // and embeds the result as a top-level array. The loader
    // (sphereState/index.js) falls back to this field when no
    // separate _sphere_log.jsonl is present.
    if (embedSphereLog) {
        try {
            scaffold.sphere_log = generateSphereLog(scaffold, {
                playerId,
                metadata: {
                    seed,
                    seed_name: seedName,
                },
            });
        } catch (e) {
            // ⚖ (the user, 2026-10-01) A world whose rules an inventory
            // cannot decide (a game helper, CanReachLocation, …) carries NO
            // log rather than a guessed one: its absence reads as "no sphere
            // log" to the app and fails the spoiler test by name. The reason
            // is `sphereLogRefusal(rulesJson)`, which callers report.
            if (e instanceof SphereLogNotEvaluableError) {
                delete scaffold.sphere_log;
            } else {
                // Don't fail the entire build if sphere log generation
                // throws — emit a marker entry the loader will see and
                // log a warning, but keep the rules.json otherwise valid.
                scaffold.sphere_log = [{
                    type: 'metadata',
                    error: `forwardSimulator failed: ${e?.message ?? String(e)}`,
                }];
            }
        }
    }

    // Loop-mode cost generation — Phase 2 of loop-mode-substrate-integration.
    // Pure simulation against the freshly-generated sphere log; runtime
    // costDataManager picks up `loop_costs` directly from rules.json on load.
    //
    // ⛔ NO `generatedAt` — PROCGEN PIPELINE PRESETS P0 (⚖ user, 2026-09-16).
    // `generateLoopCosts` stamps `new Date().toISOString()`, which made a
    // loop-mode world differ between two compiles in that one field and nothing
    // else, so no generated world could be held byte-identical across runs. It
    // is deleted after the call — the precedent is scripts/test/presetLoopCosts.mjs,
    // which drops it from every committed loop-mode preset for the same reason
    // (its header). The SOURCE writer stays: loopCostGenerator.js lives in the
    // `shared/` submodule, and other writers (the Loops panel's defaults, the
    // JtA cost planner) still stamp one, which is why the schema keeps the field
    // optional. `version` and `generatedFrom` are deterministic and kept.
    // ⛓ P1a — the block is the SLOT's: `loop_costs[playerId]`.
    if (enableLoopMode && embedSphereLog && Array.isArray(scaffold.sphere_log)) {
        if (typeof openWaysFor !== 'function') {
            throw new Error('buildRulesJson: enableLoopMode needs `openWaysFor` (procgenCore/openWays.js) to plan the prices');
        }
        // ⛓ bulletml N5 — a substrate that prices its regions against the walk
        // (its registry `priceRegions` hook: Noiz2sa picks each region's spans and
        // drain rate) writes its payloads FIRST, so the block below reads the
        // rates they carry (`writeCostsByClass`, a SUMMARY region's payload rate).
        priceSubstrateRegions(scaffold, { playerId, params: procgenParams, openWaysFor });
        let block;
        try {
            block = generateLoopCosts({
                rulesJson: scaffold,
                sphereLog: scaffold.sphere_log,
                playerId,
                regionXpEffect,
                sourceFileName: seedName || `seed_${seed}`,
                preparePlanner: openWaysFor({ rulesJson: scaffold, sphereLog: scaffold.sphere_log, playerId }),
            });
            delete block.generatedAt;
        } catch (e) {
            // Match the sphere-log error pattern: don't fail the build,
            // emit a marker the loader will warn about. No generatedAt (above).
            block = {
                version: '1.0',
                error: `loopCostGenerator failed: ${e?.message ?? String(e)}`,
                regions: {},
                locations: {},
                defaultRegionCost: DEFAULT_REGION_COST,
                defaultLocationCost: DEFAULT_LOCATION_COST,
            };
        }
        scaffold.loop_costs = { [String(playerId)]: block };
    }
    if (discoveryMode === 'on' || discoveryMode === 'off') {
        scaffold.discovery_mode = { [String(playerId)]: { enabled: discoveryMode === 'on' } };
    } else if (discoveryMode !== 'follow' && discoveryMode != null) {
        throw new Error(`buildRulesJson: discoveryMode must be 'follow', 'on' or 'off', got ${JSON.stringify(discoveryMode)}`);
    }

    return scaffold;
}

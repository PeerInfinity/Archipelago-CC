/**
 * mazeRoom/mazeHazardsGen — **THE GENERATOR PLACES THE HAZARDS A "WHAT EXISTS" PACK DECLARES** (⛓ CONTENT SETS HAZ-1;
 * ⚖ the maintainer 2026-12-05, Q1 "Hazard kinds in a pack": "a world gets hazards only by naming that pack").
 *
 * A world that names a pack under `exists` whose structure holds `hazard` entries with `generate: true`
 * (`packStructure.generatedHazardShapes`; the committed one is `frontend/packs/hazards/`) gets hazards in each
 * generated maze room, through the same `hazardPathGen` generators, with the shapes and lengths those entries offer,
 * each set kept only under THE NEUTRAL LAW (`mazeHazardLaw.js`, ⚖ Q3).
 *
 * WHERE (the GEN-1 idiom, `mazeTileKindsGen.tileKindsRegionCore`). The content-module pass
 * (`applyMazeContentModules`) is handed the world, the content options and the rng, never the region's params, so:
 *   · `hazardsRegionCore(core)`, on the registry entry's `generateRegionCore`, OUTERMOST: when the region's
 *     `params.contentSet` offers hazard shapes it records a PLAN on the world (`HAZARD_PLAN_FIELD`: the shape mix and
 *     the numbers). Never serialized (the serializer copies named fields only) and removed by the pass that reads it;
 *   · `applyMazeContentModules` (`mazeRoomLibrary.js`) places from the plan at the point the hazard module always
 *     drew from the region rng (after the extraction). ⛓ HAZ-2: this is the ONLY way a maze room gets hazards; the old
 *     switch (the pipeline's `enableHazards`) is gone with no compatibility code (⚖ Q2), and HAZ-3 removed its channel, so an
 *     option bag still carrying an old key is simply not read.
 * A world that names no such pack gets no plan and draws nothing: every existing world is byte-equal.
 *
 * THE NUMBERS. The count and the fail limit stay numbers (⚖ Q1: "the count stays a number"): the pipeline's
 * `hazardCount` / `hazardMaxConsecutiveFails`. They reach the region as `params.hazards` (`HAZARDS_KEY`), the GEN-1
 * tileKinds idiom (⚖ planner, HAZ-1 (A)): `hazardRegionParams` writes the key only when the world names a pack under
 * `exists` and a number differs from the maze's default, and the maze entry's `recordedRegionParams` names it, so a
 * rebuilt world (an append) places with the same numbers. Absent: the defaults. Hazards never overlap walls here.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only CALLS the autopather and `hazardPathGen`.
 */
import { generatedHazardShapes } from '../packStructure/packStructure.js';
import { placeNeutralHazards } from './mazeHazardLaw.js';

/** The world field the plan rides on (never serialized). */
export const HAZARD_PLAN_FIELD = 'hazardPlan';
/** The world field the last placement's shortfall is recorded on (never serialized): `{asked, kept, rejectedByLaw, stopReason, skip?}`. */
export const HAZARD_SHORTFALL_FIELD = 'hazardShortfall';
/** The regionParams key the hazard numbers ride on. */
export const HAZARDS_KEY = 'hazards';
/** ⛓ HAZ-2 — the committed pack (`frontend/packs/hazards/`) the panel's hazards shortcut names under "what exists". */
export const HAZARDS_PACK_ID = 'hazards';

/** The maze's default hazard numbers (`DEFAULT_MAZE_PROCGEN_PARAMS`' `hazardCount` / `hazardMaxConsecutiveFails`). */
export function defaultHazardNumbers(defaults) {
    return Object.freeze({ count: defaults.hazardCount, maxConsecutiveFails: defaults.hazardMaxConsecutiveFails });
}

/**
 * ⛓ **THE HAZARD NUMBERS IN REGIONPARAMS** (the maze entry's `buildRegionParams` part, `defaults` the maze's procgen
 * defaults): `{hazards: {count?, maxConsecutiveFails?}}` with only the numbers that differ from the defaults, and only
 * when `params.exists` names a pack; otherwise `{}` (no key: every world that sets neither records nothing).
 */
export function hazardRegionParams({ params = {} } = {}, defaults) {
    if (!Array.isArray(params?.exists) || !params.exists.length) return {};
    const d = defaultHazardNumbers(defaults);
    const numbers = {
        count: Math.max(0, Math.floor(params.hazardCount ?? d.count)),
        maxConsecutiveFails: Math.max(1, Math.floor(params.hazardMaxConsecutiveFails ?? d.maxConsecutiveFails)),
    };
    const diff = Object.fromEntries(Object.entries(numbers).filter(([k, v]) => v !== d[k]));
    return Object.keys(diff).length ? { [HAZARDS_KEY]: diff } : {};
}

/**
 * ⛓ **THE REGISTRY ENTRY'S `generateRegionCore`, OUTERMOST** (with `defaults` the maze's procgen defaults). A region
 * whose content set offers no hazard shape passes through untouched; otherwise the world carries the plan.
 */
export const hazardsRegionCore = (core, defaults) => (input = {}) => {
    const out = core(input);
    const shapeMix = generatedHazardShapes(input.params?.contentSet?.structure ?? null);
    if (shapeMix.length && out?.world) {
        const numbers = { ...defaultHazardNumbers(defaults), ...(input.params?.[HAZARDS_KEY] ?? {}) };
        out.world[HAZARD_PLAN_FIELD] = Object.freeze({ shapeMix, ...numbers });
    }
    return out;
};

/**
 * The tiles no hazard may hold: the entrance, every exit tile and every location tile. Hazards never block a tile
 * statically, but one over an anchor would hide it (the spawn point, a way out, an item sprite); the law also needs
 * its entries reserved (`mazeHazardLaw.js`, the arrival phase).
 */
export function hazardReservedTiles(world) {
    const reserved = new Set();
    if (world.entrance) reserved.add(`${world.entrance.x},${world.entrance.y}`);
    if (world.exits) {
        for (const exit of world.exits.values()) {
            if (typeof exit?.x === 'number' && typeof exit?.y === 'number') reserved.add(`${exit.x},${exit.y}`);
        }
    }
    // world.items is a Map<posKey, itemId>; each entry is a location tile.
    if (world.items) for (const k of world.items.keys()) reserved.add(k);
    return reserved;
}

/**
 * **PLACE FROM A PLAN, UNDER THE LAW.** Sets `world.hazards` (phase 0) when any is kept, and always records the
 * shortfall (`HAZARD_SHORTFALL_FIELD`). A priced room, or one whose item axis the law cannot read, gets none (a skip).
 */
export function placePlannedHazards(world, plan, rng) {
    const count = Math.max(0, Math.floor(plan.count ?? 0));
    const result = placeNeutralHazards(world, {
        count,
        maxConsecutiveFails: Math.max(1, Math.floor(plan.maxConsecutiveFails ?? 10)),
        shapeMix: plan.shapeMix,
        initialReservedTiles: hazardReservedTiles(world),
    }, rng);
    if (result.hazards.length > 0) world.hazards = result.hazards.map((h) => ({ ...h, phase: 0 }));
    world[HAZARD_SHORTFALL_FIELD] = Object.freeze({
        asked: count,
        kept: result.hazards.length,
        rejectedByLaw: result.rejectedByLaw,
        stopReason: result.stopReason,
        ...(result.skip ? { skip: result.skip } : {}),
    });
    return result;
}

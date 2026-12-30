/**
 * Procgen player engine — pure helpers for the procgen player module.
 * Headless: no DOM, no eventBus, no module wiring. The thin
 * subscribe-and-route layer lives in index.js.
 *
 * See docs/json/developer/procgen/architecture.md §"Runtime: playing
 * a generated world" for the architecture this implements.
 */

import { startRegionsOf } from '../procgenCore/rulesGraph.js';
import { deserializeOrRefuse } from '../procgenCore/deserializeRefusal.js';
import { rulesWithPlacedMazeItems } from '../procgenCore/placedMazeItems.js';

/**
 * In-memory store of deserialized regions for the currently-loaded
 * procgen world. Built from rules.json's `preset_sidecars` block.
 *
 * Each entry is { substrate, world, loadRegionEvent } — substrate id
 * for routing decisions, world for the load event payload, and the
 * substrate's eventBus event name so the caller doesn't need to
 * re-look-up the registry to publish.
 */
export class WorldWarehouse {
    constructor() {
        this.regions = new Map();
        /** ⛓ C1 — region id → the refusal sentence, for each region whose
         *  payload its substrate refused (`deserializeOrRefuse`). Not in
         *  `regions`, so a move into one is a move into no substrate. */
        this.refused = new Map();
        this.playerId = null;
    }

    has(regionId) { return this.regions.has(regionId); }
    get(regionId) { return this.regions.get(regionId); }
    keys() { return [...this.regions.keys()]; }
    size() { return this.regions.size; }
    isEmpty() { return this.regions.size === 0; }
    clear() { this.regions.clear(); this.refused.clear(); this.playerId = null; }
}

/**
 * Build a warehouse from a rules.json payload. Returns null when the
 * payload doesn't contain a `preset_sidecars` block for the requested
 * player — i.e. it isn't a procgen-emitted rules.json and the procgen
 * player should stay out of the way.
 *
 * Skips (with a warning) sidecar entries whose substrate isn't in the
 * registry (recorded on `warehouse.refused` by name) or whose registry
 * entry is missing `deserializeWorld`.
 * That's a defensive log rather than an error so a partial warehouse
 * can still drive the regions whose substrates are wired up. A payload
 * whose substrate REFUSES it (its `deserializeWorld` throws) is skipped
 * the same way, with the entry's own sentence, and recorded on
 * `warehouse.refused` (C1).
 */
export function buildWarehouse(rulesJson, playerId, registry, opts = {}) {
    const logger = opts.logger ?? console;
    // the maze cells hold the items AP placed there, in a copy: the document keeps the rooms' own
    const sidecars = rulesWithPlacedMazeItems(rulesJson, playerId)?.preset_sidecars?.[playerId];
    if (!sidecars || typeof sidecars !== 'object') return null;

    // Dataset carriage resolution (jta-synthetic-data-plan §4.1, ruling 4:
    // single-carrier + refs). One region's payload carries the full
    // `jta_dataset` document; every dataset region carries a
    // `jta_dataset_ref {dataset_id, schema_version}`. Regions load in
    // arbitrary order, but the warehouse holds every payload at rules
    // load — so resolve refs here and hand the bridge the full document
    // with ANY region's world.
    const datasetsById = new Map();
    for (const entry of Object.values(sidecars)) {
        const doc = entry?.playable_payload?.jta_dataset;
        if (doc?.dataset_id) datasetsById.set(doc.dataset_id, doc);
    }

    const warehouse = new WorldWarehouse();
    warehouse.playerId = playerId;
    // ⛓ SHARED LEVEL WORLDS (tile-primitives Stage 2): an entry naming
    // `shared_world` and carrying NO payload is an ALIAS of the entry whose
    // payload carries that world. Aliases resolve AFTER every carrier has
    // deserialized, so they hold the very same world object — the identity a
    // same-world crossing is recognised by.
    const aliases = [];
    for (const [regionId, entry] of Object.entries(sidecars)) {
        if (typeof entry?.shared_world === 'string' && entry.playable_payload === undefined) {
            aliases.push([regionId, entry]);
            continue;
        }
        const adapter = registry.get(entry.substrate);
        if (!adapter) {
            // ⛓ Cloudberry P4b — a world saved before a substrate was deleted
            //   (runner) names one this app does not have: the region is REFUSED
            //   BY NAME (kept on `warehouse.refused`), the tracker keeps the rest.
            logger.warn?.(`procgenPlayer: unknown substrate '${entry.substrate}' for region ${regionId}; skipping`);
            warehouse.refused.set(regionId, `region ${regionId} names substrate '${entry.substrate}', `
                + 'which is not registered in this app (deleted, or its module is not loaded)');
            continue;
        }
        if (typeof adapter.deserializeWorld !== 'function') {
            logger.warn?.(`procgenPlayer: substrate '${entry.substrate}' has no deserializeWorld; skipping ${regionId}`);
            continue;
        }
        let payload = entry.playable_payload;
        const ref = payload?.jta_dataset_ref;
        if (ref && !payload.jta_dataset) {
            const doc = datasetsById.get(ref.dataset_id);
            if (doc) {
                payload = { ...payload, jta_dataset: doc };
            } else {
                logger.warn?.(`procgenPlayer: region ${regionId} references dataset `
                    + `'${ref.dataset_id}' but no sidecar carries it`);
            }
        }
        // ⛓ C1 — a payload the entry refuses SKIPS that region with the
        //   entry's own sentence (logged, and kept on `warehouse.refused`)
        //   instead of throwing out of the rules-load handler and taking every
        //   other region's play down with it.
        const read = deserializeOrRefuse(adapter, payload, { regionId, substrate: entry.substrate });
        if (read.refusal) {
            logger.warn?.(`procgenPlayer: ${read.refusal}`);
            warehouse.refused.set(regionId, read.refusal);
            continue;
        }
        warehouse.regions.set(regionId, {
            substrate: entry.substrate,
            world: read.world,
            loadRegionEvent: adapter.loadRegionEvent,
            ...(typeof entry.shared_world === 'string' ? { sharedWorld: entry.shared_world } : {}),
        });
    }
    for (const [regionId, entry] of aliases) {
        const carrier = [...warehouse.regions.values()].find((e) => e.sharedWorld === entry.shared_world
            && e.substrate === entry.substrate);
        if (!carrier) {
            const refusal = `region ${regionId} is an alias of shared world '${entry.shared_world}', `
                + 'but no warehoused region carries that world';
            logger.warn?.(`procgenPlayer: ${refusal}`);
            warehouse.refused.set(regionId, refusal);
            continue;
        }
        warehouse.regions.set(regionId, { ...carrier });
    }
    return warehouse;
}

/**
 * ⛓ SAME-WORLD CROSSING: do two warehoused regions share one level world?
 * (Both name the same `sharedWorld` key, so they hold the same world object.)
 */
export function sharesWorld(warehouse, regionA, regionB) {
    const a = regionA ? warehouse?.get(regionA) : null;
    const b = regionB ? warehouse?.get(regionB) : null;
    return !!(a && b && a.sharedWorld && a.sharedWorld === b.sharedWorld && a.world === b.world);
}

/**
 * Identify how to transition into the procgen world on initial load.
 *
 * Returns the structured shape needed to synthesize a
 * `user:regionMove` event that leaves gameState in a consistent
 * state:
 *
 *   { region, sourceRegion, exitName }
 *
 * `region` is the warehoused region to actually load. `sourceRegion`
 * is the AP-side declared start (e.g. 'Menu') — null when the start
 * region has its own sidecar directly and there's no indirection.
 * `exitName` is the exit the transition uses, or null.
 *
 * Walks `start_regions[playerId]` (handling both array and object
 * `{default: [...]}` shapes per AP convention). If the named start
 * region has its own sidecar it's the answer directly. Otherwise
 * it's a synthetic AP region (e.g. 'Menu') and we follow its first
 * matching exit's connected_region into the warehouse.
 *
 * Returns null when no warehoused region can be reached from the
 * declared start.
 */
export function findStartRegion(rulesJson, playerId, warehouse) {
    // ⛓ Both start_regions shapes, through the ONE reader (procgenCore/rulesGraph).
    const [startName] = startRegionsOf(rulesJson, playerId).default;
    if (!startName) return null;
    if (warehouse.has(startName)) {
        return { region: startName, sourceRegion: null, exitName: null };
    }

    const regionDef = rulesJson?.regions?.[playerId]?.[startName];
    for (const exit of regionDef?.exits ?? []) {
        if (exit?.connected_region && warehouse.has(exit.connected_region)) {
            return {
                region: exit.connected_region,
                sourceRegion: startName,
                exitName: exit.name ?? null,
            };
        }
    }
    return null;
}

/**
 * ⛓ procgenPlayer's `arrivedFrom` for a `user:regionMove` (factored out so a test builds it exactly as play does):
 * `exit_id` = the source exit's `targetExitId` when it carries one, else the source exit's own name; `source_region`;
 * `source_exit` (the source exit's name); `source_regions` (the source's shared world's regions, when shared); and
 * `arrival_tile` = the source exit's `arrivalTile` (the game's landing), when it carries one. `null` when the move
 * names no exit.
 *
 * @param {Map<string, {world?: object}>|null} warehouse region → entry
 * @param {{sourceRegion?: string, exitName?: string}} data the move event
 */
export function arrivedFromFor(warehouse, data) {
    let arrivedExitId = data?.exitName ?? null;
    if (!arrivedExitId) return null;
    const sourceWorld = data?.sourceRegion ? warehouse?.get?.(data.sourceRegion)?.world : null;
    const srcExit = sourceWorld?.exits?.has?.(data.exitName) ? sourceWorld.exits.get(data.exitName) : null;
    if (srcExit?.targetExitId) arrivedExitId = srcExit.targetExitId;
    const a = srcExit?.arrivalTile;
    return {
        exit_id: arrivedExitId,
        ...(data?.sourceRegion ? { source_region: data.sourceRegion } : {}),
        ...(srcExit ? { source_exit: data.exitName } : {}),
        ...(sourceWorld?.sharedWorld?.regions ? { source_regions: [...sourceWorld.sharedWorld.regions] } : {}),
        ...(a && Number.isInteger(a.x) && Number.isInteger(a.y) ? { arrival_tile: { x: a.x, y: a.y } } : {}),
    };
}

/**
 * The move that follows `move` by itself, because it lands on an exit that is taken at once (the registry's `exitOnArrival`: a pit); else null.
 * Only an arrival by an exit lands: not a walk between two regions of one level, and not a player who is put into the room (a new loop, no exit
 * known), whose place there can be an exit of the room itself. `fell` holds the move before it, so that exits which lead to each other end where
 * one would be taken a second time.
 */
export function moveOnArrival(warehouse, registry, move) {
    const region = move?.targetRegion, room = warehouse?.get?.(region);
    const arrivedFrom = room && !move.fromReset && !sharesWorld(warehouse, move.sourceRegion, region) ? arrivedFromFor(warehouse, move) : null;
    const next = arrivedFrom && registry.get(room.substrate)?.exitOnArrival?.(room.world, arrivedFrom, region);
    if (!next) return null;
    for (let m = move; m; m = m.fell) if (m.sourceRegion === region && m.exitName === next.exitName) return null;
    return { sourceRegion: region, targetRegion: next.targetRegion, exitName: next.exitName, fell: move };
}

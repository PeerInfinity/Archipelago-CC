// Tile-grid region-library entry hooks (region-library F2) — the capture /
// instantiate / validate implementation for the PROCEDURAL (tile) capture
// contract, composed by mazeRoomLibrary (and reusable by any tile-grid substrate
// sharing the maze world model — text_adventure could adopt it later).
//
// The tile capture contract (plan §2a): an entry stores the serialized world
// (payload) ONLY, carried_rules null, because the geometry is re-derivable —
// instantiation deserializes the world and RE-EXTRACTS exits/locations
// (deserializeWorld + extractPathsAndObstacles), so the rules can never go stale
// against the geometry. This is the same re-import path rebuildEnvelopeFromRulesJson
// already uses for procedural substrates.
//
// Instance identity is stripped at capture (exit stitching targets, item
// assignments) and re-stamped at instantiate (region-namespaced slot ids). No
// rng is drawn on either side: instantiation reuses the captured slot POSITIONS
// (keeping the spiral ③ step deterministic — the plan's rng-free-instantiate
// discipline).

import {
    SLOT_MISS, firstWayThatFits, floorBeside, lockMayReplace, placeInSlot, ruleHolds, slotMissSentence,
} from '../procgenPipeline/librarySlotFit.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { TILE_FLOOR } from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { compileAccessRule } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { exitPocketSentence, exitPocketsOf } from './mazeExitPocket.js';
import { withoutMemory } from './mazeObstacleMemory.js';

// Deterministic slot order: top-to-bottom, left-to-right.
function byPosition(a, b) {
    return (a.position.y - b.position.y) || (a.position.x - b.position.x);
}

function sideOf(exit) {
    return exit.side;
}

/**
 * ⛓⛓ F1 lab-maze-interior-exits (⚖ the maintainer R3, 2026-12-05 "Allow interior exits") — an exit whose `side` is `null` is an
 * INTERIOR exit (a teleporter, door or seam; ⚖ design-11 condition 1: never "unknown, pick one"). It is not an edge side:
 * `exit_sides` lists EDGE sides only, and the interior exits are COUNTED in `interior_exits`, written only when > 0, so
 * every entry without one is byte-identical to before (no committed library or preset byte moves).
 * ⛔ No side is inferred for it, here or anywhere (⚖ design-11 condition 2).
 * ⛓ ONE definition: C0's realisation (`MAZE_FEATURE_REALISATIONS.interior_exit`'s `match`), read, never re-spelled.
 */
export const isInteriorExit = MAZE_FEATURE_REALISATIONS.interior_exit.fields[0].match;

/** ⛓ F1 — how many interior exits a payload's (or a world's) exit list holds. */
export const interiorExitCount = (exits) => [...(exits ?? [])].filter(isInteriorExit).length;

/**
 * ⛓ DEDUP M13 — **THE SLOT NAME IS MINTED IN ONE PLACE.** `mazeSetLab`'s
 * location `<select>` re-spelled `slot_${i}` as the label for an entry whose
 * `items[]` carries no `id`, which is a second author of the same name: a
 * rename here would leave that list labelling the slots by a name nothing else
 * uses. ⛔ The ORDINAL is the caller's (it is the `items[]` index both sides
 * address a `mark-location` by); only the spelling lives here.
 */
export const slotName = (i) => `slot_${i}`;

/**
 * Capture a live tile-grid region descriptor into a library entry.
 * @param region  the region object (playable_payload is the tile world)
 * @param meta    { entry_id?, name? } author-facing identity
 * @param deps    { serialize, extract, substrate }
 */
export function captureTileGridLibraryEntry(region, meta = {}, deps) {
    const { serialize, extract, substrate } = deps;
    const world = region?.playable_payload;
    if (!world || !(world.exits instanceof Map)) {
        throw new Error(`captureLibraryEntry(${substrate}): region.playable_payload is not a tile-grid world`);
    }
    const extracted = region.extracted_rules ?? extract(world, { regionId: region.region_id });
    const sidecar = withoutMemory(serialize(world, extracted));

    // Strip instance identity: exit stitching targets + back/teleporter flags
    // (resolved fresh by stitchGrid on instantiate).
    for (const ex of sidecar.exits ?? []) {
        ex.targetRegion = null;
        ex.targetExitId = null;
        ex.isBackExit = false;
        ex.isTeleporter = false;
        ex.exitName = ex.exit_id;
    }
    // Reduce placed items to instance-free location SLOTS: keep POSITION (the
    // geometry), drop the item assignment (the engine owns items on instantiate).
    // Slot ids are positional + stable so capture/instantiate agree.
    const slots = (sidecar.items ?? [])
        .map((it) => ({ x: it.x, y: it.y }))
        .sort((a, b) => (a.y - b.y) || (a.x - b.x));
    sidecar.items = slots.map((s, i) => ({
        x: s.x, y: s.y, id: slotName(i), locationName: null,
    }));

    const exits = sidecar.exits ?? [];
    const exit_sides = [...new Set(exits.filter((x) => !isInteriorExit(x)).map(sideOf))];
    const interior_exits = interiorExitCount(exits);
    return {
        entry_id: meta.entry_id ?? region.region_id,
        ...(meta.name ? { name: meta.name } : {}),
        substrate,
        region_size: { width: world.width, height: world.height },
        exit_sides,
        ...(interior_exits > 0 ? { interior_exits } : {}),
        payload: sidecar,
        carried_rules: null,
        location_slots: slots.length,
    };
}

/**
 * Instantiate a tile-grid library entry into a fresh region descriptor.
 * @param entry  the library entry
 * @param ctx    { region_id, exitSides?, regionSize?, rng? } — rng UNUSED
 * @param deps   { deserialize, extract, substrate }
 * Returns a region descriptor shaped like buildSubstrateRegion's output, so the
 * spiral driver's grid.placeRegion / stitchGrid / buildPresetSidecars consume it
 * uniformly. Surplus exits (sides the slot doesn't need) are left on the world
 * and closed by the driver's wallOffUnusedExits, exactly like a grown region.
 */
export function instantiateTileGridLibraryEntry(entry, ctx = {}, deps) {
    const { deserialize, extract, substrate } = deps;
    const region_id = ctx.region_id ?? entry.entry_id;
    const world = deserialize(placedRoomPayload(entry.payload));
    // Reset stitching identity on the live exits — targets resolved by stitchGrid.
    for (const ex of world.exits.values()) {
        ex.targetRegion = null;
        ex.targetExitId = null;
        ex.isBackExit = false;
        ex.isTeleporter = false;
    }
    const extracted = extract(world, { regionId: region_id });
    // Re-stamp location slots to region-namespaced ids (deterministic order);
    // item is left null — the engine assigns items to these slots.
    const locs = [...extracted.locations].sort(byPosition);
    locs.forEach((loc, i) => {
        loc.id = `${region_id}__slot_${i}`;
        loc.item = null;
    });
    extracted.locations = locs;

    const exits_placed = [...world.exits.values()].map((e) => ({
        exit_id: e.exit_id, side: e.side, tile_position: { x: e.x, y: e.y },
    }));
    return {
        substrate,
        region_id,
        playable_payload: world,
        // Maze ALIASES its world's exits Map + entrance (Phase 4c), same as
        // buildSubstrateRegion — stitch/back-exit mutations reach the world.
        exits: world.exits,
        entrance: world.entrance,
        ...rulesWithoutLocalNames(extracted, world.obstacleLib),
        placed_items: [],
        placed_obstacles: [],
        exits_placed,
        render_hint: substrate,
        sidecar_filename: `${region_id}.json`,
        wall_stats: null,
        biome: world.biome ?? null,
        grow_telemetry: null,
    };
}

/**
 * The sentence the sphere hook throws when an entry has fewer captured openings
 * than the slot has CHILD sides — one builder for the hook's throw and its
 * precheck (`tileGridLibraryEntryRefusal`), so the two cannot word it apart.
 */
export function tileLibraryOpeningsSentence(substrate, entryId, offered, childSides) {
    return `instantiateLibraryEntryForSpecs(${substrate}): entry '${entryId}' offers `
        + `${offered} captured opening(s) but the slot needs `
        + `${childSides.length} child side(s) [${childSides.join(',')}]`;
}

/**
 * ⛓ APWORLD SUBSTRATE CHANGE R6 — **THE HOOK'S OPENINGS REFUSAL, ASKED BEFORE IT
 * RUNS** (registry field `libraryEntryRefusal`): the sentence
 * `instantiateTileGridLibraryEntryForSpecs` would throw for this `ctx` when the
 * entry has fewer captured openings than the slot has CHILD sides (slot 0 is the
 * entrance, served by the driver's back portal), else null. Read off the entry's
 * own `payload.exits` — one captured opening per payload exit, the count the
 * hook's `deserialize` yields (a row pins the two equal over the served packs) —
 * so a picker can disable the entry without deserialising it. ⛔ The
 * `mazeRequireSameWall` / `mazeRequireTileAlign` refusals are knob-dependent and
 * stay the hook's own at the press.
 */
export function tileGridLibraryEntryRefusal(entry, ctx = {}, deps) {
    const { substrate } = deps;
    if (ctx.slot) return tileSlotFit(entry, ctx, deps).miss ?? null;
    const childSides = (ctx.exitSides ?? []).slice(1);
    const offered = Array.isArray(entry?.payload?.exits) ? entry.payload.exits.length : 0;
    return offered < childSides.length
        ? tileLibraryOpeningsSentence(substrate, entry?.entry_id, offered, childSides)
        : null;
}

/** The obstacle record keys that hold the name of an AP event the obstacle MAKES (its `events` list is handled apart). */
const MADE_EVENT_KEYS = Object.freeze(['event']);

const FALSE_RULE = Object.freeze({ rule: 'False_' });

/** `rule` with the items in `gone` never held, and every other item name `n` written `to(n)`. A leaf left with nothing is `False_`: shut. */
function rewriteRuleItems(rule, gone, to) {
    if (!rule || typeof rule !== 'object') return rule;
    const out = { ...rule };
    if (Array.isArray(rule.children)) out.children = rule.children.map((c) => rewriteRuleItems(c, gone, to));
    const a = rule.args;
    if (!a || typeof a !== 'object') return out;
    out.args = { ...a };
    if (typeof a.item_name === 'string') {
        if (gone.has(a.item_name)) return { ...FALSE_RULE };
        out.args.item_name = to(a.item_name);
    }
    if (Array.isArray(a.item_names)) {
        const left = a.item_names.filter((n) => !gone.has(n));
        if (left.length === 0 || (left.length < a.item_names.length && rule.rule !== 'HasAny')) return { ...FALSE_RULE };
        out.args.item_names = left.map(to);
    }
    if (a.item_counts && typeof a.item_counts === 'object') {
        if (Object.keys(a.item_counts).some((n) => gone.has(n))) return { ...FALSE_RULE };
        out.args.item_counts = Object.fromEntries(Object.entries(a.item_counts).map(([n, c]) => [to(n), c]));
    }
    return out;
}

/**
 * ⛓ A LIBRARY ROOM PLACED INTO A WORLD GIVES NONE OF THAT WORLD'S EVENTS (⚖ the maintainer 2026-12-16: a copied room placed
 * back no longer carries its obstacles' event names; they shut again on every visit, with no message). An editable copy
 * keeps the names, so placed back into its own world it would give the event before the rules allow it.
 *
 *   - Each obstacle and latching button loses the names it MAKES, and an obstacle its own USE of them (a `clear_set`
 *     combination, a rule leaf, `opened_by`): carried, they would hold it open on a later visit. What is left is its
 *     normal means: the strike, the key, the press. An emptied `clear_set` or leaf never opens by carrying anything.
 *   - A ONE-SIDED LOCK (an `events` entry with a `probe`) needs a name: the engine holds it open from the far side for the
 *     rest of the visit through it. It gets a name of the room's own, marked `local`, wherever the room uses it;
 *     `mazeObstacleEvents` never reports a `local` one.
 *   - A name only READ, made by another obstacle or another room, stays: the rules ask for it. So does an `opened_by` that
 *     names a one-sided lock's event: the engine asks it of the CARRIED items alone (`ropeLatch`), never of what opened this
 *     visit, so the real name is the only one that could ever answer, and the room's rules ask for the same name.
 *
 * Both LIBRARY placements call it (`placedRoomPayload`): the spiral hook and the sphere hook. `instantiateAtlasEntryForSpecs` does not: it places
 * the game's own room under its authored rules, not a copy of it. Placing a placed room again changes nothing.
 *
 * @param {object} payload a serialized maze room (not mutated)
 * @returns {object} the payload to place
 */
export function withoutEventNames(payload) {
    const out = structuredClone(payload);
    const records = Object.values(out.obstacleLib ?? {});
    const sided = new Set(records.filter((e) => !e.struck_by).flatMap((e) => e.events ?? []).filter((v) => v.probe).map((v) => v.name));
    // a room placed, copied and placed again keeps the name it was given the first time
    const local = new Set(records.flatMap((e) => e.events ?? []).filter((v) => v.local).map((v) => v.name));
    const to = (n) => (sided.has(n) && !local.has(n) ? `${n} (this visit)` : n);
    for (const e of records) {
        const made = [...MADE_EVENT_KEYS.map((k) => e[k]), ...(e.events ?? []).map((v) => v.name)];
        const gone = new Set(made.filter((n) => typeof n === 'string' && !sided.has(n)));
        for (const k of MADE_EVENT_KEYS) delete e[k];
        const kept = (e.events ?? []).filter((v) => sided.has(v.name))
            .map((v) => ({ ...v, name: to(v.name), local: true, ...(v.rule ? { rule: rewriteRuleItems(v.rule, gone, to) } : {}) }));
        if (kept.length > 0) e.events = kept;
        else delete e.events;
        if (made.includes(e.opened_by)) delete e.opened_by;
        if (Array.isArray(e.clear_set)) e.clear_set = e.clear_set.filter((c) => !c.some((i) => gone.has(i))).map((c) => c.map(to));
        if (e.clear_rule) e.clear_rule = rewriteRuleItems(e.clear_rule, gone, to);
    }
    for (const b of Object.values(out.buttonLib ?? {})) if (b?.latch) delete b.latch.event;
    // a trap or a pulser that waits for the lock's event still hears it within the visit
    for (const t of Object.values(out.trapLib ?? {})) if (t?.active) t.active = to(t.active);
    for (const u of out.pulsers ?? []) if (u?.token) u.token = to(u.token);
    return out;
}

/** Whether steps cost mana is the new world's choice, so a placed copy doesn't bring `loopModeMana` along. */
function withoutLoopModeMana(payload) {
    if (payload?.loopModeMana === undefined) return payload;
    const { loopModeMana: _dropped, ...rest } = payload;
    return rest;
}

/** The payload a placement starts from: a library room without event names, obstacle memory and `loopModeMana`. */
export const placedRoomPayload = (payload) => withoutEventNames(withoutLoopModeMana(withoutMemory(payload)));

/**
 * ⛓ THE RULES GENERATION GETS FROM A PLACED LIBRARY ROOM: no item is ever called by a `local` name (`withoutEventNames`), so
 * a leaf that asks for one can never be met and is written `False_`. Told by the `local` mark in this room, never by the
 * name's text. The room itself keeps the name: the engine opens the lock by it during the visit.
 *
 * A priced target carries its rule (`access_rule`), rewritten here. A path target names obstacles, which the pipeline compiles
 * later from the room's own records: it is pointed at a record of its own in `obstacle_defs`, the channel zone regions use.
 * ⛔ Not by giving it an `access_rule`: that would be read as an authored rule and ANDed with the pipeline's gate.
 *
 * @returns {{extracted_rules: object, obstacle_defs?: object}} the same `extracted` object when the room has no `local` name
 */
export function rulesWithoutLocalNames(extracted, obstacleLib) {
    const lib = obstacleLib ?? {};
    const local = new Set(Object.values(lib).flatMap((e) => (Array.isArray(e?.events) ? e.events : [])).filter((v) => v?.local === true).map((v) => v.name));
    if (local.size === 0) return { extracted_rules: extracted };
    const same = (n) => n;
    const defs = {};
    const stand = (id) => {
        const e = lib[id];
        const inCombo = (e?.clear_set ?? []).some((c) => c.some((n) => local.has(n)));
        const rule = e?.clear_rule ? rewriteRuleItems(e.clear_rule, local, same) : null;
        const inRule = rule !== null && JSON.stringify(rule) !== JSON.stringify(e.clear_rule);
        if (!inCombo && !inRule) return id;
        const own = `${id} (rules)`;
        defs[own] = {
            ...e, id: own,
            ...(inCombo ? { clear_set: e.clear_set.filter((c) => !c.some((n) => local.has(n))) } : {}),
            ...(inRule ? { clear_rule: rule } : {}),
        };
        return own;
    };
    const target = (t) => ({
        ...t,
        ...(t.access_rule ? { access_rule: rewriteRuleItems(t.access_rule, local, same) } : {}),
        ...(Array.isArray(t.paths) ? { paths: t.paths.map((p) => (Array.isArray(p.obstacles) ? { ...p, obstacles: p.obstacles.map(stand) } : p)) } : {}),
    });
    const extracted_rules = { ...extracted, exits: extracted.exits.map(target), locations: extracted.locations.map(target) };
    return { extracted_rules, ...(Object.keys(defs).length > 0 ? { obstacle_defs: defs } : {}) };
}

/**
 * Requirement-aware sphere instantiate (region-library F6c, tile/maze). The sphere
 * analogue of instantiateTileGridLibraryEntry: where the spiral hook fills a
 * sides-only slot, the sphere driver needs SPECIFIC sides (the entrance mirrored
 * from the parent's placed exit, plus each child's side) and hands every CHILD exit
 * an access GATE. Returns a FULL region descriptor (unlike bounce/runner's
 * zoneRules) — the engine (buildSphereLibraryRegion) branches on region shape and
 * overlays the child gates onto extracted_rules.exits directly.
 *
 * Connection is BEST-EFFORT by default (plan §4 F6c; user ruling 2026-07-14): the
 * hook ATTEMPTS to align each child opening to the needed wall (and keeps tiles),
 * and FALLS BACK to a relabelled, side-based connection when it can't — it never
 * throws in the default mode. Two regionParams flags, both DEFAULT OFF ("don't
 * require"), turn the attempt into a hard requirement:
 *
 *   - mazeRequireSameWall — OFF (default): prefer a captured opening already on the
 *     needed wall (aligned); fall back to relabelling any leftover opening onto the
 *     side (the maze analogue of bounce's moveSphereExitSide — the physical hole
 *     stays put, the connection is side-based via stitchGrid, logic-looser-than-
 *     physics). ON: a child side MUST be served by a same-wall opening, else throw.
 *   - mazeRequireTileAlign — OFF (default): keep the captured opening's tile (the
 *     child region mirrors its own entrance from this exit tile, so child links stay
 *     physically coherent; the connection is side-based regardless). ON: the opening
 *     must sit at the grid-mirror tile — a CAPTURED maze's holes are fixed, so exact
 *     alignment would need an exit-carve (out of scope), and ON therefore throws.
 *
 * These flags touch ONLY this hook; generated-maze output never reads them, so the
 * default flip is byte-inert for every non-library path. The ENTRANCE side carries
 * no forward exit here — the driver's guaranteed back-portal (applySphereBackExit)
 * provides the return route to the parent. With `ctx.slot` the hook picks the captured
 * opening that portal sits on and returns its tile as `library_way_in`.
 * Slots take the node's items in order (filler on the surplus). Draws no rng
 * (captured positions).
 *
 * @param entry  the maze library entry
 * @param ctx    { region_id, exitSides, locationSpecs, fillerItem, regionParams, slot, entranceSide, exitPlans }
 *   exitSides     — sides this region needs (entrance FIRST, then child sides).
 *   locationSpecs — [{ item }] the node's items to place, in order.
 *   slot, entranceSide, exitPlans — sphere growth only (`tileSlotFit`): the plan's side of the
 *     node, the side the player comes in by (null: start room), and each child's `{side, held}`.
 *     The APWorld editor passes none: its document has a real exit to the parent.
 *   fillerItem    — engine filler stamped on captured slots beyond the node items.
 *   regionParams  — world-level params (mazeRequireSameWall / mazeRequireTileAlign).
 * @param deps   { deserialize, extract, substrate }
 * @returns a region descriptor (playable_payload + exits Map + extracted_rules + …)
 */
export function instantiateTileGridLibraryEntryForSpecs(entry, ctx = {}, deps) {
    const { deserialize, extract, substrate } = deps;
    const region_id = ctx.region_id ?? entry.entry_id;
    const neededSides = ctx.exitSides ?? [];
    const locationSpecs = ctx.locationSpecs ?? [];
    const fillerItem = ctx.fillerItem ?? null;
    const regionParams = ctx.regionParams ?? {};
    const requireSameWall = regionParams.mazeRequireSameWall === true; // default OFF
    const requireTileAlign = regionParams.mazeRequireTileAlign === true; // default OFF

    if (requireTileAlign) {
        throw new Error(
            `instantiateLibraryEntryForSpecs(${substrate}): a captured tile region cannot `
            + 'satisfy mazeRequireTileAlign — its openings sit at fixed captured tiles, and '
            + 'grid-mirror alignment would need an exit-carve (out of scope). Leave '
            + 'mazeRequireTileAlign off (the default) for best-effort sphere-growth reuse.');
    }

    // Entrance side is served by the driver's back-portal (applySphereBackExit); only
    // the CHILD sides need a forward opening here.
    const childSides = neededSides.slice(1);
    const fit = ctx.slot ? tileSlotFit(entry, ctx, deps) : null;
    if (fit?.miss) throw new Error(slotMissSentence(entry, fit.miss));

    const world = deserialize(placedRoomPayload(entry.payload));
    // Reset stitching identity on every exit — targets resolved fresh by stitchGrid.
    for (const ex of world.exits.values()) {
        ex.targetRegion = null;
        ex.targetExitId = null;
        ex.isBackExit = false;
        ex.isTeleporter = false;
        ex.exitName = ex.exit_id;
    }
    const capturedExits = [...world.exits.values()];

    // In a sphere plan (`ctx.slot`) the openings are the fit's, and the player comes in, and goes back, by one of the room's
    // own that no child uses (⚖ the maintainer 2026-12-17): the grid mirror of the parent's exit tile, where a generated
    // room is opened, can be inside a captured room's wall. The room's entrance moves there BEFORE the rules are extracted.
    // A start room has no way in and keeps its entrance.
    const wayIn = fit?.wayIn ? { x: fit.wayIn.x, y: fit.wayIn.y } : null;
    if (wayIn) world.entrance = { ...wayIn };

    // Without a plan: assign a captured opening to each needed child side, BEST-EFFORT: first give
    // each side an opening ALREADY on that wall (aligned), then — unless same-wall is
    // required — relabel leftover openings onto the still-unserved sides (fallback).
    const assigned = new Map(fit?.exits ?? []); // exit_id -> new side
    if (!fit) {
        const usedIds = new Set();
        const bySide = new Map();
        for (const ex of capturedExits) {
            if (!bySide.has(ex.side)) bySide.set(ex.side, []);
            bySide.get(ex.side).push(ex);
        }
        const unmatched = [];
        // Pass 1: aligned (same-wall) assignment.
        for (const side of childSides) {
            const pool = bySide.get(side);
            if (pool && pool.length) {
                const ex = pool.shift();
                assigned.set(ex.exit_id, side);
                usedIds.add(ex.exit_id);
            } else {
                unmatched.push(side);
            }
        }
        // Pass 2: fall back to relabelling leftover openings (unless same-wall required).
        if (unmatched.length) {
            if (requireSameWall) {
                throw new Error(
                    `instantiateLibraryEntryForSpecs(${substrate}): entry '${entry.entry_id}' has `
                    + `no captured opening on wall(s) [${unmatched.join(',')}] (mazeRequireSameWall `
                    + `is ON; captured sides [${[...bySide.keys()].join(',')}]). Leave `
                    + 'mazeRequireSameWall off to relabel a captured opening onto any needed side.');
            }
            const leftover = capturedExits.filter((ex) => !usedIds.has(ex.exit_id));
            if (leftover.length < unmatched.length) {
                throw new Error(tileLibraryOpeningsSentence(substrate, entry.entry_id, capturedExits.length, childSides));
            }
            unmatched.forEach((side, i) => {
                const ex = leftover[i];
                assigned.set(ex.exit_id, side);
                usedIds.add(ex.exit_id);
            });
        }
    }

    // Prune the openings we didn't assign (their holes stay as geometry but they are
    // NOT routing exits — no neighbour to route to), and relabel the assigned ones
    // onto their needed side. The captured TILE is kept (tile-align off).
    for (const ex of capturedExits) {
        if (assigned.has(ex.exit_id)) ex.side = assigned.get(ex.exit_id);
        else world.exits.delete(ex.exit_id);
    }
    // Fresh names: a room saved from a generated world names its exits after ITS neighbours (region_2_2), and in a grown
    // world the way back is named after the parent region, so two exits could share one name and one would be lost.
    if (fit) {
        const kept = capturedExits.filter((ex) => world.exits.has(ex.exit_id));
        world.exits.clear();
        for (const ex of kept) {
            ex.exit_id = `exit_${capturedExits.indexOf(ex)}`;
            ex.exitName = ex.exit_id;
            world.exits.set(ex.exit_id, ex);
        }
    }

    const extracted = extract(world, { regionId: region_id });
    // Re-stamp location slots to region-namespaced ids (deterministic order) and
    // assign the node's items in order; surplus slots take the engine filler so the
    // pool balances 1:1 with locations.
    const locs = [...extracted.locations].sort(byPosition);
    if (locationSpecs.length > locs.length) {
        throw new Error(
            `instantiateLibraryEntryForSpecs(${substrate}): entry '${entry.entry_id}' has `
            + `${locs.length} location slot(s) but the node needs ${locationSpecs.length}`);
    }
    locs.forEach((loc, i) => {
        loc.id = `${region_id}__slot_${i}`;
        // the node's items go on the places the player can reach by then
        const k = fit ? fit.places.indexOf(i) : i;
        loc.item = k >= 0 && k < locationSpecs.length ? locationSpecs[k].item : fillerItem;
    });
    extracted.locations = locs;

    const exits_placed = [...world.exits.values()].map((e) => ({
        exit_id: e.exit_id, side: e.side, tile_position: { x: e.x, y: e.y },
    }));
    return {
        substrate,
        region_id,
        playable_payload: world,
        exits: world.exits,
        entrance: world.entrance,
        ...rulesWithoutLocalNames(extracted, world.obstacleLib),
        placed_items: [],
        placed_obstacles: [],
        exits_placed,
        render_hint: substrate,
        ...(wayIn ? { library_way_in: wayIn } : {}),
        sidecar_filename: `${region_id}.json`,
        wall_stats: null,
        biome: world.biome ?? null,
        grow_telemetry: null,
    };
}

const FOUR_SIDES = [[0, -1], [-1, 0], [1, 0], [0, 1]]; // row-major, the order the projection scans a sub-region in

/**
 * ⛓ maze-ledge-arrival (⚖ the maintainer 2026-12-22) — WHERE A PLACED ATLAS ROOM IS ENTERED, once its arrival becomes an
 * exit too (the driver's back-exit stands on it). The projection's arrival is a sub-region's first tile; if that tile is
 * the last free one beside a WIRED exit, a player on that exit could only step onto another exit, so the nearest free
 * tile that closes no wired exit is taken instead (equally near: the projection's own order, row by row). The search
 * walks free floor only (no exit, obstacle or entry gate), so what the room's rules say doesn't change. An exit this
 * world pruned is plain floor: it closes nothing and is not closed. The new arrival is never such an exit, nor an item.
 *
 * @param world         the room, its unused exits already pruned
 * @param doorwayCells  Set of 'x,y': every exit tile the map gave the room, wired or not
 * @returns {{x: number, y: number}|null} the arrival; null = it closes an exit and no other tile will do
 */
export function arrivalClosingNoExit(world, doorwayCells = new Set()) {
    const key = (x, y) => `${x},${y}`;
    const wired = new Set([...world.exits.values()].map((e) => key(e.x, e.y)));
    // An entry gate is kept per cell AND direction ('x,y,dir'): a cell gated from any side is not free.
    const entryGated = new Set([...(world.entryGates?.keys() ?? [])].map((k) => k.split(',').slice(0, 2).join(',')));
    const free = (x, y) => x >= 0 && y >= 0 && x < world.width && y < world.height
        && world.tiles[y * world.width + x] === 0 && !wired.has(key(x, y))
        && !world.obstacles.has(key(x, y)) && !entryGated.has(key(x, y));
    const closes = (at) => FOUR_SIDES.some(([dx, dy]) => {
        const [ex, ey] = [at.x + dx, at.y + dy];
        return wired.has(key(ex, ey)) && !FOUR_SIDES.some(([fx, fy]) => free(ex + fx, ey + fy)
            && !(ex + fx === at.x && ey + fy === at.y));
    });
    const start = { x: world.entrance.x, y: world.entrance.y };
    if (!closes(start)) return start;
    const seen = new Set([key(start.x, start.y)]);
    for (let ring = [start]; ring.length > 0;) {
        const next = [];
        for (const { x, y } of ring) {
            for (const [dx, dy] of FOUR_SIDES) {
                const k = key(x + dx, y + dy);
                if (seen.has(k) || !free(x + dx, y + dy)) continue;
                seen.add(k);
                next.push({ x: x + dx, y: y + dy });
            }
        }
        next.sort((a, b) => (a.y - b.y) || (a.x - b.x));
        const pick = next.find((t) => !doorwayCells.has(key(t.x, t.y)) && !world.items.has(key(t.x, t.y)) && !closes(t));
        if (pick) return pick;
        ring = next;
    }
    return null;
}

/**
 * Requirement-aware sphere instantiate for a REGION-ATLAS entry
 * (CC/docs/plans/region-atlas-plan.md, Phase 6). The atlas analogue of
 * instantiateTileGridLibraryEntryForSpecs, and it differs in three ways that all
 * come from the same fact — an atlas entry is a piece of a REAL GAME MAP, not
 * interchangeable synthetic content:
 *
 *   1. **Rules are AUTHORED, never re-derived.** A library maze entry's rules
 *      come back out of its geometry (that is what makes the 'procedural'
 *      capture contract safe). An atlas region's rules are rows a human or the
 *      Phase-5a analyzer wrote into the atlas, so they ride IN with the entry
 *      (`ctx.exitRules`, keyed by exit id) and are stamped onto the extracted
 *      exits verbatim. Re-deriving them from the projection's geometry would
 *      quietly promote the projection's v1 fidelity fences into AP logic.
 *   2. **Surplus exits are PRUNED, not walled off.** A real region has as many
 *      ways out as the map gives it (Seedling's overworld start has six), and a
 *      sphere cell has four sides. Exits the slot does not need lose their
 *      ROUTING (they are removed from world.exits) while keeping their GEOMETRY
 *      — the tile stays walkable and keeps whatever gate the projection put on
 *      it. Every prune is reported so a partial map never reads as a complete one.
 *   3. **Locations keep their game names** (Phase-6 ruling 3): each slot's
 *      `global_name` is the atlas's own location name, so the compiled world
 *      says "Starting House - Chest" and not `region_4_3__slot_0`. The ITEM is
 *      still the engine's (the atlas's `vanilla_item` is vanilla-preset-only),
 *      so the world's fill places items normally.
 *
 * @param entry  the atlas pool entry (regionAtlasPool.js)
 * @param ctx    { region_id, exitSides, exitRules, locationSpecs, fillerItem }
 *   exitSides     — sides this region needs (entrance FIRST, then child sides).
 *                   The entrance side carries no forward exit: the driver's
 *                   back-portal provides the return route, exactly as for a
 *                   library maze entry.
 *   exitRules     — { [exit_id]: RuleBuilder|null } the atlas's authored rules.
 *   locationSpecs — [{ item }] the node's items to place, in order.
 *   fillerItem    — engine filler stamped on slots beyond the node's items.
 * @param deps   { deserialize, extract, substrate }
 * @returns {{ region: object, notes: Array<object> }}
 */
export function instantiateAtlasEntryForSpecs(entry, ctx = {}, deps) {
    const { deserialize, extract, substrate } = deps;
    const region_id = ctx.region_id ?? entry.entry_id;
    const neededSides = ctx.exitSides ?? [];
    const exitRules = ctx.exitRules ?? {};
    const locationSpecs = ctx.locationSpecs ?? [];
    const fillerItem = ctx.fillerItem ?? null;
    const notes = [];

    // The entrance side is served by the driver's back-portal; only CHILD sides
    // need a forward opening out of this region.
    const childSides = neededSides.slice(1);

    const world = deserialize(withoutLoopModeMana(withoutMemory(entry.payload)));
    for (const ex of world.exits.values()) {
        // The exit-id invariant (Phase 5b): a maze payload's exit_id IS its
        // exitName, because procgenPlayer resolves an arrival by asking the
        // SOURCE world for exits.get(exitName) and reading its targetExitId.
        // The library hook RESETS exitName to exit_id; for an atlas payload that
        // must already be an identity, so assert rather than silently repair —
        // a divergence here sends every arrival to the entrance tile instead.
        if (ex.exitName != null && ex.exitName !== ex.exit_id) {
            throw new Error(
                `instantiateAtlasEntryForSpecs(${substrate}): entry '${entry.entry_id}' exit `
                + `'${ex.exit_id}' has exitName '${ex.exitName}' — a maze payload's exit_id IS `
                + 'its exitName, and arrivals are resolved through it');
        }
        ex.exitName = ex.exit_id;
        ex.targetRegion = null;
        ex.targetExitId = null;
        ex.isBackExit = false;
        ex.isTeleporter = false;
    }

    // Assign a projected exit to each needed child side, in payload order. An
    // atlas exit's own `side` is the map's, not the grid's (most are teleporters
    // with no side at all), so the assignment is a RELABEL — the connection is
    // side-based via stitchGrid, the physical hole stays where the map put it.
    const capturedExits = [...world.exits.values()];
    if (childSides.length > capturedExits.length) {
        throw new Error(
            `instantiateAtlasEntryForSpecs(${substrate}): entry '${entry.entry_id}' offers `
            + `${capturedExits.length} exit(s) but the slot needs ${childSides.length} child `
            + `side(s) [${childSides.join(',')}]`);
    }
    const assigned = new Map(); // exit_id -> side
    childSides.forEach((side, i) => assigned.set(capturedExits[i].exit_id, side));

    for (const ex of capturedExits) {
        if (assigned.has(ex.exit_id)) {
            ex.side = assigned.get(ex.exit_id);
            continue;
        }
        world.exits.delete(ex.exit_id);
        notes.push({
            kind: 'pruned_exit', region_id, exit_id: ex.exit_id,
            message: `"${entry.entry_id}" exit "${ex.exit_id}" has no side to route to in this `
                + 'world (a sphere cell has four sides) — its routing is dropped; the tile stays '
                + 'walkable and keeps its gate',
        });
    }

    // Before the extraction, which walks from the arrival.
    if (ctx.arrivalIsExit) {
        const at = arrivalClosingNoExit(world, new Set(capturedExits.map((e) => `${e.x},${e.y}`)));
        if (at === null) {
            notes.push({
                kind: 'arrival_closes_exit', region_id, tile: [world.entrance.x, world.entrance.y],
                message: `"${entry.entry_id}" is entered at [${world.entrance.x},${world.entrance.y}], the last free `
                    + 'tile beside one of its exits, and no other tile will do',
            });
        } else world.entrance = at;
    }

    const extracted = extract(world, { regionId: region_id });
    // Authored rules, stamped verbatim (delta 1 above). compileRegion prefers an
    // exit's access_rule over the path-walked derivation, so this is what the
    // compiled world says about getting out of here.
    for (const ex of extracted.exits) {
        const rule = exitRules[ex.id];
        if (rule) ex.access_rule = rule;
    }

    // Slots: the atlas's own location NAMES (delta 3), the engine's items.
    const locs = [...extracted.locations].sort(byPosition);
    if (locationSpecs.length > locs.length) {
        throw new Error(
            `instantiateAtlasEntryForSpecs(${substrate}): atlas region '${entry.entry_id}' has `
            + `${locs.length} location slot(s) but the node needs ${locationSpecs.length}. A real `
            + 'map offers exactly the locations it was marked with — lower maxItemsPerRegion, '
            + 'raise fillerCount, or mark more locations in the atlas');
    }
    locs.forEach((loc, i) => {
        const key = `${loc.position.x},${loc.position.y}`;
        const name = world.itemLocationNames?.get(key) ?? null;
        loc.id = `${region_id}__slot_${i}`;
        loc.item = i < locationSpecs.length ? locationSpecs[i].item : fillerItem;
        if (name) loc.global_name = name;
        else {
            notes.push({
                kind: 'unnamed_slot', region_id, tile: [loc.position.x, loc.position.y],
                message: `"${entry.entry_id}" has an item slot at [${loc.position.x},`
                    + `${loc.position.y}] the atlas never named — it falls back to a generated name`,
            });
        }
        // Keep the world's own item id in step with what the location grants, so
        // the placed region RENDERS the item the fill put there (generated maze
        // regions do the same via placeFromItems).
        if (loc.item != null) world.items.set(key, loc.item);
    });
    extracted.locations = locs;

    const exits_placed = [...world.exits.values()].map((e) => ({
        exit_id: e.exit_id, side: e.side, tile_position: { x: e.x, y: e.y },
    }));
    return {
        region: {
            substrate,
            region_id,
            playable_payload: world,
            exits: world.exits,
            entrance: world.entrance,
            extracted_rules: extracted,
            placed_items: [],
            placed_obstacles: [],
            exits_placed,
            render_hint: substrate,
            sidecar_filename: `${region_id}.json`,
            wall_stats: null,
            biome: world.biome ?? null,
            grow_telemetry: null,
        },
        notes,
    };
}

/**
 * Capability-vs-payload revalidation (the F1 validator's entryCapabilityCheck):
 * the denormalized capability metadata (region_size, exit_sides, location_slots)
 * must not lie about the payload. Returns { errors, warnings }.
 */
export function validateTileGridLibraryEntry(entry, deps) {
    const { deserialize } = deps;
    const errors = [];
    let world;
    try {
        world = deserialize(withoutMemory(entry.payload));
    } catch (e) {
        return { errors: [`payload failed to deserialize: ${e.message}`] };
    }
    const rs = entry.region_size ?? {};
    if (rs.width !== world.width || rs.height !== world.height) {
        errors.push(`region_size ${rs.width}x${rs.height} contradicts payload ${world.width}x${world.height}`);
    }
    const worldExits = [...world.exits.values()];
    const actual = [...new Set(worldExits.filter((e) => !isInteriorExit(e)).map((e) => e.side))].sort();
    const declared = [...(entry.exit_sides ?? [])].sort();
    if (JSON.stringify(actual) !== JSON.stringify(declared)) {
        errors.push(`exit_sides [${declared.join(',')}] contradict payload exit sides [${actual.join(',')}]`);
    }
    const interior = interiorExitCount(worldExits);
    if ((entry.interior_exits ?? 0) !== interior) {
        errors.push(`interior_exits ${entry.interior_exits ?? 0} contradicts the payload's ${interior} interior `
            + '(side-null) exit(s)');
    }
    // ⛓ F7 (lab-maze-hand-rules): `hand_rules` counts the payload's hand rules (written only when > 0), and a
    //   Seedling-derived payload (`level`) carries none (⚖ the maintainer 9696ab76, S6).
    const handRules = Array.isArray(entry.payload?.hand_rules) ? entry.payload.hand_rules.length : 0;
    if ((entry.hand_rules ?? 0) !== handRules) {
        errors.push(`hand_rules ${entry.hand_rules ?? 0} contradicts the payload's ${handRules} hand rule(s)`);
    }
    if (handRules > 0 && entry.payload.level !== undefined) {
        errors.push('Seedling-derived rooms cannot carry hand rules. Make an editable copy first.');
    }
    if (entry.location_slots !== world.items.size) {
        errors.push(`location_slots ${entry.location_slots} contradicts payload slot count ${world.items.size}`);
    }
    // ⛓ tile-d3-exit-pocket (⚖ the maintainer 2026-12-07): no target reachable only across another exit (mazeExitPocket.js).
    for (const p of exitPocketsOf(world)) errors.push(exitPocketSentence(p));
    return { errors };
}

/**
 * ⛓⛓⛓ **A BLANK ROOM'S PAYLOAD — `add-room`'s INPUT FOR A PAGE** (EDITOR v3
 * E3b; plan §30.13, §31.1 #6).
 *
 * ⛔⛔ **IT RETURNS A PAYLOAD, NOT AN ENTRY, AND THAT IS THE WHOLE DESIGN.**
 * `mazeSetAdapter.add-room` takes `{payload, name?, at?}` and builds the entry
 * itself, through `captureTileGridLibraryEntry` — which is where `region_size`,
 * `exit_sides`, `location_slots` and the `carried_rules: null` contract come
 * from. An entry minted here would be a SECOND spelling of all four, and
 * §26.6's own note says the capture path is the one place that assertion lives.
 *
 * ⛔ **AND THAT IS WHY THERE IS NO `entry_id` OR `name` PARAMETER**, though the
 * kickoff named both. MEASURED: `serializeMazeWorld`'s output carries
 * `width, height, tiles, entrance, exits, obstacles, items, obstacleLib,
 * itemLib, longestShortestPath` — and neither an id nor a name. `add-room`
 * MINTS the id (`freshEntryId`, derived from the library's count) and takes the
 * `name`, so accepting either here would be a parameter the caller believes
 * named the room and that nothing reads.
 *
 * ⛓⛓ **DOORLESS, AND VALID — MEASURED, NOT ASSUMED.** `createWorld` is given
 * an explicit `exits: []` (its default would put one at the bottom-right), and
 * `validateTileGridLibraryEntry` answers `{errors: []}` for the resulting
 * entry: its three checks are capability-vs-payload consistency, and declared
 * `exit_sides: []` agrees with an actual `[]`. So the constructor does NOT mint
 * an exit it was not asked for. ⛓ The room is then UNWIRED, which
 * `mazeAtlasDerivation` keeps by name — §26.5 rules that a library entry with
 * no link YET is a room the author just added, not an orphan — and the REPORT
 * warns about it until a `connect` gives it a door.
 *
 * ⛓ Every tile is FLOOR (`createWorld`'s `Int8Array` is zeros and `TILE_FLOOR`
 * is 0), so the one-component check `mazeAtlasDerivation` floods from the
 * entrance passes by construction rather than by luck.
 *
 * ⚠ `createWorld` refuses a dimension below 2; the refusal is left to it rather
 * than duplicated here, so there is one authority for what a world may be.
 *
 * @param {{width: number, height: number, entrance?: {x, y}}} spec
 * @param {{createWorld: Function, serialize: Function, extract: Function}} deps
 * @returns {object} a sidecar payload `mazeSetAdapter.add-room` accepts unchanged
 */
export function blankTileGridLibraryEntry({ width, height, entrance = { x: 0, y: 0 } }, deps) {
    const { createWorld, serialize, extract } = deps ?? {};
    for (const [name, fn] of [['createWorld', createWorld], ['serialize', serialize],
        ['extract', extract]]) {
        if (typeof fn !== 'function') {
            throw new Error(`blankTileGridLibraryEntry: \`deps.${name}\` is required — this `
                + 'module names no engine of its own, exactly as the capture and instantiate '
                + 'hooks beside it do not.');
        }
    }
    // ⛔ `exits: []` EXPLICITLY. `createWorld`'s default is an exit at the
    //    bottom-right, which would be a door the author did not draw.
    const world = createWorld(width, height, { entrance: { ...entrance }, exits: [] });
    return serialize(world, extract(world, { regionId: null }));
}

const needs = new WeakMap(); // payload → cell of the way in → what `needsFrom` found
/**
 * What every opening and item place of the room needs, for a player who comes in at `at` (null: the room's own entrance).
 * `door`: what standing on the opening itself needs. A library's payload is replaced by an edit, never changed.
 */
function needsFrom(payload, at, { deserialize, extract }) {
    if (!needs.has(payload)) needs.set(payload, new Map());
    const known = needs.get(payload);
    const key = at ? `${at.x},${at.y}` : '';
    if (known.has(key)) return known.get(key);
    const world = deserialize(placedRoomPayload(payload));
    if (at) world.entrance = { x: at.x, y: at.y };
    const { extracted_rules: rules, obstacle_defs: defs = {} } = rulesWithoutLocalNames(extract(world, { regionId: 'r' }), world.obstacleLib);
    const lib = { ...DEFAULT_OBSTACLES, ...world.obstacleLib, ...defs };
    const ruleOf = (t) => t.access_rule ?? compileAccessRule(t.paths, lib);
    const found = {
        exits: [...world.exits.values()].map((e) => {
            const on = world.obstacles.get(`${e.x},${e.y}`);
            const need = ruleOf(rules.exits.find((r) => r.id === e.exit_id));
            return {
                id: e.exit_id, side: e.side, x: e.x, y: e.y, need,
                door: on ? compileAccessRule([{ obstacles: [on] }], lib) : null,
                keepsThing: !lockMayReplace(world, on, need),
            };
        }),
        places: [...rules.locations].sort(byPosition).map(ruleOf),
    };
    known.set(key, found);
    return found;
}

/** The cells beside the way in that a player can step on with what they surely carry (`slot.sure`). */
function freeSteps(payload, wayIn, slot) {
    const lib = { ...DEFAULT_OBSTACLES, ...payload.obstacleLib };
    const on = new Map((payload.obstacles ?? []).map((o) => [`${o.x},${o.y}`, o.id]));
    return floorBeside(payload, wayIn).filter((cell) => !on.has(cell)
        || ruleHolds(compileAccessRule([{ obstacles: [on.get(cell)] }], lib), slot.sure));
}

/**
 * How this room fits a place in the sphere plan (`ctx.slot`, `procgenPipeline/librarySlotFit.js`): every opening is tried as
 * the way in, first those without a door, then the one on the entrance wall, then in file order. The rules are worked out
 * from that opening, so they say what a player who comes in there needs. Coming back from a child the same rules hold,
 * because every step of a room that is placed can be walked both ways (`mazeLostParts.js` refuses the others).
 * @returns {{wayIn: object|null, exits: Map, places: number[]} | {miss: object}} `wayIn`: null in a start room
 */
function tileSlotFit(entry, ctx, deps) {
    const { slot } = ctx;
    const { payload } = entry;
    const rank = (e) => (e.door ? 2 : 0) + (e.side === ctx.entranceSide ? 0 : 1);
    const ways = ctx.entranceSide ? [...needsFrom(payload, null, deps).exits].sort((a, b) => rank(a) - rank(b)) : [null];
    const children = ctx.exitPlans ?? [];
    const fit = firstWayThatFits(ways, (wayIn) => {
        if (wayIn?.door && !ruleHolds(wayIn.door, slot.sure)) return { miss: SLOT_MISS.back };
        const from = needsFrom(payload, wayIn, deps);
        const exits = from.exits.filter((e) => e.id !== wayIn?.id);
        const place = (offered) => placeInSlot({
            slot,
            nItems: (ctx.locationSpecs ?? []).length,
            places: from.places,
            exits: offered,
            children,
            sameWall: ctx.regionParams?.mazeRequireSameWall === true,
            wayInSide: wayIn?.side ?? null,
        });
        const first = place(exits);
        if (!wayIn || first.miss) return first;
        // One step off the way in stays free: a cell no child's exit takes, open to what the player surely carries. (An
        // opening no child uses is only floor.) When the exits took every one, share them out again without one of them.
        const steps = freeSteps(payload, wayIn, slot);
        const takes = (f, cell) => exits.some((e) => f.exits.has(e.id) && `${e.x},${e.y}` === cell);
        if (steps.some((cell) => !takes(first, cell))) return first;
        for (const cell of steps) {
            const again = place(exits.filter((e) => `${e.x},${e.y}` !== cell));
            if (!again.miss) return again;
        }
        return { miss: SLOT_MISS.back };
    });
    return fit.miss ? fit : { wayIn: fit.way, exits: fit.exits, places: fit.places };
}

/**
 * One row of free floor under a placed room; everything in it keeps its cell. Draws no rng.
 * @param {object} world the room's world
 * @returns {() => void} takes the row away again
 */
export function addFreeRow(world) {
    const { height, tiles } = world;
    world.height = height + 1;
    world.tiles = new tiles.constructor(world.width * world.height).fill(TILE_FLOOR);
    tiles.forEach((tile, i) => { world.tiles[i] = tile; });
    return () => Object.assign(world, { height, tiles });
}

/**
 * Put a lock with `rule` on an exit's cell of a placed room, the plain rule gate `placeFromRules` writes in a generated one.
 * It replaces an item door that asks for no more; any other thing there stays (`lockMayReplace`), and the plan hangs no
 * locked child behind it. Draws no rng.
 * @param {object} world the room's world (`exits` / `obstacles` Maps)
 * @returns {{gate_id: string, exit_id: string, position: {x: number, y: number}, clear_rule: object} | null} the lock, or
 *   null when the cell already has a lock with this rule, or a thing that stays
 */
export function lockExit(world, exit_id, rule) {
    const { x, y } = world.exits.get(exit_id);
    const on = world.obstacles.get(`${x},${y}`);
    const here = world.obstacleLib?.[on];
    if (here?.clear_set_type === 'rule' && JSON.stringify(here.clear_rule) === JSON.stringify(rule)) return null;
    if (!lockMayReplace(world, on, rule)) return null;
    let n = 0;
    while (world.obstacleLib?.[`logic_gate_${n}`]) n += 1;
    const gate_id = `logic_gate_${n}`;
    world.obstacleLib = {
        ...world.obstacleLib,
        [gate_id]: { ...DEFAULT_OBSTACLES.logic_gate, id: gate_id, clear_set_type: 'rule', clear_rule: rule },
    };
    world.obstacles.set(`${x},${y}`, gate_id);
    return { gate_id, exit_id, position: { x, y }, clear_rule: rule };
}

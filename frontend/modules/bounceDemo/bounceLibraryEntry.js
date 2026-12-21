// Bounce region-library entry hooks (region-library F2) — the capture /
// instantiate / validate implementation for the CONTENT (zone) capture contract.
//
// Unlike a tile substrate, a bounce region's geometry cannot be re-derived from
// a serialized world (there is no path extractor for zone substrates — see
// rebuildEnvelopeFromRulesJson). So a bounce entry CARRIES its emitted rules
// verbatim (carried_rules: the by-side exit paths/rules, the location rules, and
// the obstacle defs) alongside the level payload. Instantiation re-assembles the
// synthetic-exit region via the engine's assembleZoneRegion — the same shape the
// bounce extractZoneRules channel produces today.
//
// v1 placement fit is subset-only (the slot's required sides ⊆ the entry's
// captured sides), so NO geometry relabel is needed: every requested side already
// has a captured portal/rule. A slot needing a side the entry lacks fails loudly.
// (The moveSphereExitSide relabel the plan mentions would only be needed to lift
// that constraint — deferred with F6.) Instantiate draws no rng.

import { compileAccessRule } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { SLOT_MISS, firstWayThatFits, placeInSlot, ruleHolds, slotMissSentence } from '../procgenPipeline/librarySlotFit.js';
import { assembleZoneRegion } from '../procgenPipeline/procgenPipelineEngine.js';
import { SIDE_DIRECTIONS } from './sideExits.js';

// exit_<side> → side (assembleZoneRegion's synthetic exit id convention).
function sideOfExitId(id) {
    return typeof id === 'string' && id.startsWith('exit_') ? id.slice(5) : null;
}

/**
 * Capture a live bounce region descriptor into a library entry.
 * @param region  the assembled region (playable_payload = buildZonePayload output)
 * @param meta    { entry_id?, name? }
 * @param deps    unused (kept for signature symmetry with the tile hook)
 */
export function captureBounceLibraryEntry(region, meta = {}) {
    const pp = region?.playable_payload ?? {};
    const params = pp.params ?? {};
    const level = params.bounceLevel;
    const sidePortals = params.sidePortals ?? {};
    if (!level || Object.keys(sidePortals).length === 0) {
        throw new Error('captureLibraryEntry(bounce): region.playable_payload lacks params.bounceLevel/sidePortals');
    }
    const er = region.extracted_rules ?? {};
    const exit_sides = Object.keys(sidePortals);

    // Reconstruct the by-side rule bundle from the assembled region.
    const exitPaths = {};
    const exitRules = {};
    for (const ex of er.exits ?? []) {
        const side = sideOfExitId(ex.id);
        if (!side) continue;
        if (ex.paths) exitPaths[side] = ex.paths;
        if (ex.access_rule) exitRules[side] = ex.access_rule;
    }
    const locations = (er.locations ?? []).map((l) => ({
        id: l.id,
        item: l.item ?? null,
        ...(l.access_rule ? { access_rule: l.access_rule } : {}),
        ...(l.paths ? { paths: l.paths } : {}),
        position: l.position ?? null,
    }));
    const carried_rules = {
        locations,
        exitPaths,
        ...(Object.keys(exitRules).length ? { exitRules } : {}),
        obstacleDefs: region.obstacle_defs ?? {},
    };
    return {
        entry_id: meta.entry_id ?? region.region_id,
        ...(meta.name ? { name: meta.name } : {}),
        substrate: 'bounce',
        exit_sides,
        payload: {
            bounceLevel: level,
            sidePortals,
            physicsProfile: params.physics?.profile ?? 'experimental',
        },
        carried_rules,
        location_slots: locations.length,
    };
}

/**
 * Instantiate a bounce library entry into a fresh region descriptor.
 * @param entry  the library entry
 * @param ctx    { region_id, exitSides?, regionSize?, rng? } — rng UNUSED
 * @param deps   { buildZonePayload }
 */
export function instantiateBounceLibraryEntry(entry, ctx = {}, deps) {
    const { buildZonePayload } = deps;
    const region_id = ctx.region_id ?? entry.entry_id;
    const exitSides = ctx.exitSides ?? entry.exit_sides;
    const entrySides = new Set(entry.exit_sides);
    for (const s of exitSides) {
        if (!entrySides.has(s)) {
            throw new Error(
                `instantiateLibraryEntry(bounce): slot needs side '${s}' but entry `
                + `'${entry.entry_id}' only offers [${entry.exit_sides.join(',')}]`);
        }
    }
    const cr = entry.carried_rules ?? {};
    const exitRules = {};
    const exitPaths = {};
    for (const s of exitSides) {
        if (cr.exitPaths?.[s]) exitPaths[s] = cr.exitPaths[s];
        if (cr.exitRules?.[s]) exitRules[s] = cr.exitRules[s];
    }
    const { bounceLevel, sidePortals, physicsProfile } = entry.payload;
    const payload = buildZonePayload(region_id, bounceLevel, sidePortals, physicsProfile ?? 'experimental');
    const zoneRules = {
        locations: (cr.locations ?? []).map((l) => ({ ...l })),
        ...(Object.keys(exitRules).length ? { exitRules } : {}),
        ...(Object.keys(exitPaths).length ? { exitPaths } : {}),
        obstacleDefs: cr.obstacleDefs ?? {},
        payload,
    };
    return assembleZoneRegion({
        substrate: 'bounce', region_id, regionSize: ctx.regionSize, exitSides, zoneRules, zonePayload: {},
    });
}

// ⛓ H6b: the third copy of this table is gone. The stated reason for the copy
// — "a circular import, since bounceDemoLibrary imports this module" — was
// about importing it FROM bounceDemoLibrary; `sideExits.js` is a LEAF (it
// imports nothing), so taking it from there is not a cycle. It is now the one
// place that owns the side ⇄ arrow relation, alongside `portalSide`.

/**
 * Requirement-aware sphere instantiate (region-library F6a). Where the spiral
 * hook (instantiateBounceLibraryEntry) fills a sides-only slot, the sphere driver
 * needs SPECIFIC sides (the entrance mirrored from the parent's placed exit, plus
 * each child's side) and hands every exit an access GATE. A bounce entry's
 * sidePortals are re-keyable — the side is just the linking key, the portal
 * geometry is independent (moveSphereExitSide is a relabel) — so this RELABELS the
 * captured portals onto the requested sides BY INDEX, reassigns the node's items
 * onto the captured pickup slots (filler on the surplus), and returns
 * GEOMETRY-ONLY zoneRules.
 *
 * It emits no GATE: what it hands back per exit is what the captured level itself
 * needs there (`exitPaths`). In sphere growth the engine composes the gate as an
 * access_rule OVERLAY on the exit (logic-looser-than-physics, the jta contract).
 * F6a does NOT re-derive/verify the captured level against the new gates — the
 * level is reused as pure playable geometry and the AP LOGIC enforces the gate
 * (the region is "walkable past" it at runtime). Physical enforcement where the
 * entry can host is F6b. Instantiate draws no rng.
 *
 * @param entry  the bounce library entry
 * @param ctx    { region_id, regionSize, exitSides, locationSpecs, fillerItem }
 *   exitSides     — the sides this region needs (entrance + child sides), ORDERED;
 *                   mapped by index onto the entry's captured portals.
 *   locationSpecs — [{ item }] the node's items to place, in order.
 *   fillerItem    — engine filler stamped on captured slots beyond the node items.
 * @param deps   { buildZonePayload }
 * @returns { locations, payload, obstacleDefs }  (no exit rules — engine overlays)
 */
/**
 * ⛓ APWORLD SUBSTRATE CHANGE R6 — **THE HOOK'S PORTALS REFUSAL, ASKED BEFORE IT
 * RUNS** (registry field `libraryEntryRefusal`): the sentence
 * `instantiateLibraryEntryForSpecs` throws when the entry captured fewer
 * portals (`payload.sidePortals`, re-keyable onto any side) than the slot has
 * sides (`ctx.exitSides`, entrance included), else null. The hook calls it, so
 * the precheck and the throw are one rule in one wording.
 */
export function bounceLibraryEntryRefusal(entry, ctx = {}) {
    if (ctx.slot) return bounceSlotFit(entry, ctx).miss ?? null;
    const exitSides = ctx.exitSides ?? [];
    const capturedSides = Object.keys(entry?.payload?.sidePortals ?? {});
    return capturedSides.length < exitSides.length
        ? `instantiateLibraryEntryForSpecs(bounce): entry '${entry?.entry_id}' offers `
            + `${capturedSides.length} portal(s) [${capturedSides.join(',')}] but the slot `
            + `needs ${exitSides.length} side(s) [${exitSides.join(',')}]`
        : null;
}

export function instantiateLibraryEntryForSpecs(entry, ctx = {}, deps) {
    const { buildZonePayload } = deps;
    const region_id = ctx.region_id ?? entry.entry_id;
    const exitSides = ctx.exitSides ?? [];
    const locationSpecs = ctx.locationSpecs ?? [];
    const fillerItem = ctx.fillerItem ?? null;

    const capturedPortals = entry.payload?.sidePortals ?? {};
    const capturedSides = Object.keys(capturedPortals);
    const fit = ctx.slot ? bounceSlotFit(entry, ctx) : null;
    const refusal = fit ? fit.miss && slotMissSentence(entry, fit.miss) : bounceLibraryEntryRefusal(entry, ctx);
    if (refusal) throw new Error(refusal);
    const capturedSlots = entry.carried_rules?.locations ?? [];
    if (locationSpecs.length > capturedSlots.length) {
        throw new Error(
            `instantiateLibraryEntryForSpecs(bounce): entry '${entry.entry_id}' has `
            + `${capturedSlots.length} location slot(s) but the node needs `
            + `${locationSpecs.length}`);
    }

    // Relabel: map each requested side onto a captured portal (by declaration
    // index), re-key sidePortals, and point the portal's direction arrow at the
    // new side. Surplus captured portals stay in the level geometry but are
    // dropped from sidePortals (inert — no neighbour to route to; the level stays
    // navigable). Clone the level so the shared entry template is never mutated.
    const level = structuredClone(entry.payload.bounceLevel);
    const portalsById = new Map((level.portals ?? []).map((p) => [p.id, p]));
    const sidePortals = {};
    for (let i = 0; i < exitSides.length; i++) {
        const side = exitSides[i];
        const portalId = capturedPortals[fit ? fit.portal.get(side) : capturedSides[i]];
        sidePortals[side] = portalId;
        const portal = portalsById.get(portalId);
        if (portal) portal.direction = SIDE_DIRECTIONS[side];
    }

    const payload = buildZonePayload(
        region_id, level, sidePortals, entry.payload.physicsProfile ?? 'experimental');

    // Reassign items onto the captured slots: the k-th node item takes the k-th
    // captured pickup slot (id + geometry preserved so the payload's ap_locations
    // still resolves the pickup); surplus slots take the engine filler so the item
    // pool balances 1:1 with locations. Pure geometry — no access_rule (the engine
    // overlays each GATE onto the EXIT, and locations are ungated in v1).
    // In a sphere plan the node's items go on the places the player can reach by then.
    const itemAt = (k) => (k >= 0 && k < locationSpecs.length ? locationSpecs[k].item : fillerItem);
    const locations = capturedSlots.map((slot, k) => ({
        id: slot.id,
        item: itemAt(fit ? fit.places.indexOf(k) : k),
        position: slot.position ?? null,
        ...(slot.paths ? { paths: slot.paths } : {}),
        ...(!ctx.slot && !slot.paths && slot.access_rule ? { access_rule: slot.access_rule } : {}),
    }));

    // What the level needs at each exit. In sphere growth it counts beside the plan's lock (the engine composes the two);
    // without a plan (the APWorld editor) it is the exit's whole rule.
    const carried = entry.carried_rules ?? {};
    const needsAt = (key) => Object.fromEntries(exitSides
        .map((side, i) => [side, carried[key]?.[fit ? fit.portal.get(side) : capturedSides[i]]]).filter(([, need]) => need));
    const exitPaths = needsAt('exitPaths');
    const exitRules = fit ? {} : needsAt('exitRules');
    return {
        locations, payload, obstacleDefs: carried.obstacleDefs ?? {},
        ...(Object.keys(exitPaths).length > 0 ? { exitPaths } : {}),
        ...(Object.keys(exitRules).length > 0 ? { exitRules } : {}),
    };
}

/**
 * Capability-vs-payload revalidation (the F1 validator's entryCapabilityCheck).
 */
export function validateBounceLibraryEntry(entry) {
    const errors = [];
    const p = entry.payload ?? {};
    if (!p.bounceLevel) errors.push('payload.bounceLevel missing');
    const spSides = Object.keys(p.sidePortals ?? {}).sort();
    const declared = [...(entry.exit_sides ?? [])].sort();
    if (JSON.stringify(spSides) !== JSON.stringify(declared)) {
        errors.push(`exit_sides [${declared.join(',')}] contradict payload sidePortals sides [${spSides.join(',')}]`);
    }
    const cr = entry.carried_rules;
    if (cr == null || typeof cr !== 'object') {
        errors.push('carried_rules must be present (bounce geometry is not re-derivable)');
    } else if ((cr.locations?.length ?? 0) !== entry.location_slots) {
        errors.push(`location_slots ${entry.location_slots} != carried_rules.locations count ${cr.locations?.length ?? 0}`);
    }
    return { errors };
}

/**
 * How this level fits a place in the sphere plan (`ctx.slot`, `procgenPipeline/librarySlotFit.js`). The player always starts
 * at the level's own start, whichever side they come in by, so what the file says each exit and place needs holds for
 * every side. The way back is an exit of the level too, and may ask for no more than what the player certainly carries.
 * @returns {{portal: Map<string, string>, places: number[]} | {miss: object}} `portal`: side of the region → captured side
 */
function bounceSlotFit(entry, ctx) {
    const { slot, entranceSide = null } = ctx;
    const carried = entry.carried_rules ?? {};
    const needOf = (paths) => (paths ? compileAccessRule(paths, carried.obstacleDefs ?? {}) : null);
    const exits = Object.keys(entry.payload?.sidePortals ?? {}).map((side) => ({ id: side, side, need: needOf(carried.exitPaths?.[side]) }));
    const places = (carried.locations ?? []).map((l) => needOf(l.paths));
    const fit = firstWayThatFits(entranceSide ? exits : [null], (back) => (back && !ruleHolds(back.need, slot.sure)
        ? { miss: SLOT_MISS.back }
        : placeInSlot({
            slot,
            nItems: (ctx.locationSpecs ?? []).length,
            places,
            exits: exits.filter((e) => e !== back),
            children: ctx.exitPlans ?? [],
        })));
    if (fit.miss) return fit;
    const portal = new Map([...fit.exits].map(([id, side]) => [side, id]));
    if (fit.way) portal.set(entranceSide, fit.way.id);
    return { portal, places: fit.places };
}

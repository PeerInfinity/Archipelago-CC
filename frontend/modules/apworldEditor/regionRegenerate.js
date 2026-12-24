/**
 * apworldEditor/regionRegenerate — **ONE REGION'S PAYLOAD, REBUILT FOR A
 * SUBSTRATE, FROM THE DOCUMENT ALONE** (APWORLD SUBSTRATE CHANGE R0; the
 * substrate-change plan §1.2–§1.4, §2.1).
 *
 * The op is `regenerate-region-sidecar` in `rulesDocOps.js` — the op is the
 * authority, and every refusal SENTENCE lives there. This module is the part of
 * it that needs the pipeline ENGINE (`generateRegion`, the per-region serialiser,
 * the tile-mirror law, the side law) and the substrate REGISTRY, which the op
 * file reaches only through here and `regionLayout.js` (M2's door).
 *
 * ── ⛓⛓⛓ WHY THE DOCUMENT'S NAMES SURVIVE ──────────────────────────────
 *
 * The spec is DOCUMENT-shaped: exit ids are the document's exit short names,
 * location ids are the document's location names, and the realiser is asked
 * with `useSourceLocationName: true` — both engine branches then stamp
 * `global_name = id`, and the zone branch rebuilds `ap_locations` onto those
 * names. So `canonical_placements`, `sphere_log` and `loop_costs` still name
 * what the new payload carries, the access rules ARE the spec's (the op writes
 * `regions[p]` not at all), and a neighbour's `targetExitId` still names an exit
 * this region has. (A LIBRARY room is not built to those rules: it brings its
 * own, and the op writes them; `roomRules.js`.) What top-down's `buildTopDownRegionSpec` reads off a GRID,
 * this reads off the slot's `grid_cell`s and the neighbours' payloads.
 *
 * ── ⛓⛓ THE RE-LINK — WHAT ③ DOES, FOR ONE REGION ─────────────────────
 *
 * A fresh descriptor's exits carry no `targetExitId` (the pipeline sets it in ③,
 * `linkReverseExits`) and `isBackExit` / `isTeleporter` false. Before the
 * descriptor is serialised — the order the pipeline runs them in, so the
 * substrate's serializer writes the exits in its OWN form — each exit gets:
 *   · `targetExitId` from the TARGET region's payload: the exit leading back
 *     here, preferring the one whose own `targetExitId` already names this exit;
 *     else the first leading back; else it stays absent (play falls back);
 *   · `isBackExit` copied from the OLD payload's exit with the same id;
 *   · `isTeleporter` by `linkIsAdjacentOnSide` over the slot's cells (M2's law,
 *     `regionLayout.slotLayout`), or the OLD flag when either end has no cell.
 * The NEIGHBOURS are not touched: their `targetExitId`s name exit ids the spec kept.
 *
 * ⛔ No substrate is named here. Every per-substrate fact — which realiser, the
 * geometry, the params hooks, the library items — is read off the registry entry.
 */

import {
    DEFAULT_REGION_SIZE, LIBRARY_SLOT_FILLER_ITEM, assembleZoneRegion, collectUsedFreeItems, exitTileForMirror, generateRegion,
    getRegionExits, linkIsAdjacentOnSide, perimeterMidpoint, serializeRegionEntry,
} from '../procgenPipeline/procgenPipelineEngine.js';
import { mergeSubstrateItemLib } from '../procgenPipeline/sphereConfigHooks.js';
import {
    RECORDED_CONTENT_KEY, RECORDED_EXISTS_KEY, documentContentOf, existsForRebuild,
} from '../procgenPipeline/worldContent.js';
import { grantedLibraryItems } from '../procgenPipeline/topDownSteps.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { OPPOSITE_SIDE, SIDES, mirrorTileAcrossSide } from '../shared/procgen/spatialPrimitives.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { createRng } from '../shared/rng.js';
import { REGION_GEOMETRY, geometryOf } from '../procgenCore/regionGeometry.js';
import { apExitNameCandidates } from '../procgenCore/apLocationNaming.js';
import { reachableRegions, regionsOf, startRegionsOf } from '../procgenCore/rulesGraph.js';
import { extractItemRequirementFromRule } from '../procgenPipeline/ruleRequirements.js';
import { sidecarFieldsOf } from '../procgenCore/sidecarFields.js';
import { SIDE_SHARING, sideMayHoldAnotherExit } from '../procgenCore/exitSides.js';
import { REALISER_KINDS, regionRealiserKind } from '../procgenCore/substratePredicates.js';
import { ownedCounts, ruleWithOwned } from '../procgenCore/ruleWithOwned.js';
import { SIDE_WORDS, slotLayout } from './regionLayout.js';
import { compileRoomRules, withRoomRules } from './roomRules.js';

/**
 * ⛓ Top-down's own `regionParams` default (`topDownSteps.buildTopDownEnvelope`):
 * open maze rooms, the maximum floor for a source's locations and exits. The
 * op's `regionParams` merge OVER it, exactly as the envelope's do.
 */
export const REGENERATE_BASE_REGION_PARAMS = Object.freeze({ maxIterations: 0 });

/**
 * ⛓ The realiser kinds and `regionRealiserKind` live in `procgenCore/
 * substratePredicates.js` (substrate chart S1) so the user-facing capability
 * chart answers "the pipeline can build regions of it" with the SAME function;
 * re-exported here for this module's importers.
 */
export { REALISER_KINDS, regionRealiserKind };

/**
 * ⛓ What the op's refusals read off a target id's registry entry — the facts,
 * never a sentence (the sentences are `rulesDocOps.js`').
 *
 * @returns {{registered: boolean, playable: boolean, kind: 'procedural'|'zone'|null,
 *            zoneCount: number|null, extractsZoneRules: boolean}}
 */
export function regenerateTargetFacts(substrate) {
    const reg = substrateRegistry.get(substrate);
    return {
        registered: !!reg,
        playable: typeof reg?.deserializeWorld === 'function' && typeof reg?.serializeWorld === 'function',
        kind: regionRealiserKind(reg),
        zoneCount: Number.isInteger(reg?.zoneCount) ? reg.zoneCount : null,
        extractsZoneRules: typeof reg?.extractZoneRules === 'function',
        offersLibrary: offersLibrarySource(reg),
        sideKeys: oneExitPerSide(reg) ? sideMayHoldAnotherExit(reg).keys : null,
        sides: SIDES.length,
    };
}

/**
 * ⛓ Does the target hold ONE exit per side? — its `exitSides` declaration KEYS
 * some payload fact by side (`sideMayHoldAnotherExit` → `keyed`: the zone
 * family's `params.sidePortals`). A tile room (no declaration) and a side-agnostic
 * one hold several; measured by the R0 corpus control, the keyed ones refuse a
 * duplicate side outright.
 */
export function oneExitPerSide(entry) {
    return !!entry && sideMayHoldAnotherExit(entry).reason === SIDE_SHARING.KEYED;
}

/** ⛓ The three steps of the region-size rule, in ORDER (⚖ Q4 B-then-A). */
export const REGION_SIZE_SOURCES = Object.freeze([
    'procgen_metadata[p].region_size',
    'modal tile-payload size in the slot',
    'DEFAULT_REGION_SIZE',
]);

const isSize = (s) => !!s && Number.isInteger(s.width) && Number.isInteger(s.height)
    && s.width > 0 && s.height > 0;

/**
 * ⛓⛓ **THE SIZE A REGENERATED REGION IS ASKED FOR** (⚖ Q4, 2026-09-23: B then
 * A): the slot's `procgen_metadata[p].region_size` when it is `{width, height}`; else the
 * slot's MODAL size over the payloads of TILE-geometry substrates that carry
 * one (ties → the size met first in entry order); else the engine's
 * `DEFAULT_REGION_SIZE`. A sides-only target ignores it.
 *
 * @returns {{width: number, height: number, source: string}} `source` is one of
 *   `REGION_SIZE_SOURCES`
 */
export function regionSizeFor(doc, player) {
    const declared = doc?.procgen_metadata?.[String(player)]?.region_size;
    if (isSize(declared)) {
        return { width: declared.width, height: declared.height, source: REGION_SIZE_SOURCES[0] };
    }
    const counts = new Map();
    for (const entry of Object.values(doc?.preset_sidecars?.[player] ?? {})) {
        const reg = substrateRegistry.get(entry?.substrate);
        if (!reg || geometryOf(reg) !== REGION_GEOMETRY.TILES) continue;
        const pl = entry.playable_payload;
        if (!isSize(pl)) continue;
        const key = `${pl.width}x${pl.height}`;
        counts.set(key, { width: pl.width, height: pl.height, n: (counts.get(key)?.n ?? 0) + 1 });
    }
    let best = null;
    for (const c of counts.values()) if (!best || c.n > best.n) best = c;
    if (best) return { width: best.width, height: best.height, source: REGION_SIZE_SOURCES[1] };
    return { ...DEFAULT_REGION_SIZE, source: REGION_SIZE_SOURCES[2] };
}

/** ⛓ The slot's `starting_items` list — a MULTISET of names (`set-starting-count`
 *  repeats a name); non-strings dropped. */
export function startingItemsOf(doc, player) {
    return Array.isArray(doc?.starting_items?.[player])
        ? doc.starting_items[player].filter((n) => typeof n === 'string') : [];
}

/**
 * ⛓⛓ **THE ITEMS THAT RIDE FREE** — top-down's rule, IMPORTED (R9:
 * `topDownSteps.grantedLibraryItems`, the pipeline's one copy): the slot's
 * `starting_items`, then the target entry's `libraryItems` that are not
 * `is_victory` and that the document does not define in `items[p]`. ⛔ Without
 * it a zone realiser that hosts one arrowless exit per level refuses a region
 * with two plain exits; with it the surplus exits drift onto a free item the
 * player always holds.
 *
 * @returns {string[]}
 */
export function freeItemsFor(doc, player, entry) {
    return grantedLibraryItems(doc, player, entry?.id ? [entry.id] : []).startingItems;
}

/** ⛓ The document's exit name without its `<region>__` prefix (the four-player
 *  fixture spells one; a top-down document does not). */
export function exitShortName(region, name) {
    const prefix = `${region}__`;
    return typeof name === 'string' && name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

/** ⛓ The payload exit a document exit name speaks of, by id or name, with and
 *  without the prefix (`apExitNameCandidates` spells both). */
function payloadExitFor(entry, region, docExitName) {
    const exits = Array.isArray(entry?.playable_payload?.exits) ? entry.playable_payload.exits : [];
    return exits.find((x) => x && [x.exit_id, x.exitName].some((id) => typeof id === 'string'
        && apExitNameCandidates(region, id).includes(docExitName))) ?? null;
}

/**
 * ⛓ The BFS parent of every region reachable from the slot's first default
 * start region, over `exits[].connected_region` in document order — top-down's
 * `placementOrder` parent, read off the document instead of a layout.
 *
 * @returns {Map<string, {name: string, exit: string}|null>}
 */
export function bfsParents(doc, player) {
    const regions = regionsOf(doc, player);
    const [start] = startRegionsOf(doc, player).default;
    const parents = new Map();
    if (!start || !regions[start]) return parents;
    parents.set(start, null);
    const queue = [start];
    while (queue.length) {
        const n = queue.shift();
        for (const e of regions[n]?.exits ?? []) {
            const t = e?.connected_region;
            if (typeof t === 'string' && regions[t] && !parents.has(t)) {
                parents.set(t, { name: n, exit: e.name });
                queue.push(t);
            }
        }
    }
    return parents;
}

/**
 * ⛓⛓⛓ **THE SPEC, FROM THE DOCUMENT** (plan §1.4's rule set).
 *
 *   · entrance — the BFS parent's exit, its SIDE read off the parent's OWN
 *     payload, the entrance on the opposite side; its tile = the parent's exit
 *     tile mirrored across the shared wall (`exitTileForMirror`: the stored tile
 *     for a tile parent, the side's midpoint for a sides-only one). No entrance
 *     for a start region, an unreachable one, or a parent whose payload does
 *     not carry that exit on a side.
 *   · exits — one per document exit, `exit_id = exitName = the short name`, the
 *     side the OLD payload gave that exit (absent → the realiser assigns), the
 *     exit(s) back to the parent pinned to the entrance `{side, tile}`.
 *   · locations — `{id: name, item, access_rule}`: the fill rides as `item`.
 *
 *   · one exit per side when the TARGET keys a payload fact by side
 *     (`oneExitPerSide`): the colliding exits lose their side (`sidesReassigned`).
 *   · ⛓⛓ the STARTING INVENTORY is owned (R3, plan §9.2): each exit's and
 *     location's `access_rule` reaches the realiser as `ruleWithOwned(rule,
 *     starting_items[p])` — play starts with those items, so a gate on one is
 *     open from the first step, and the realiser now builds it open. The SPEC
 *     only: `regions[p]` keeps the rule as written (the op writes the sidecar
 *     entry and nothing else). Every rewritten endpoint is recorded in
 *     `rulesSatisfiedByStart` as `{endpoint, before, after}` (`endpoint` =
 *     `exit <short name>` / `location <name>`).
 *
 * @returns {{entrances: object[], exitSpecs: object[], locationSpecs: object[],
 *            parent: {name, exit}|null, size: {width, height}, sidesReassigned: string[],
 *            startingItems: string[], rulesSatisfiedByStart: object[], rulesUnmodelled: string[]}}
 */
export function buildDocumentRegionSpec(doc, player, region, { size, substrate } = {}) {
    const sidecars = doc?.preset_sidecars?.[player] ?? {};
    const source = regionsOf(doc, player)[region] ?? {};
    const old = sidecars[region];
    const resolvedSize = isSize(size) ? { width: size.width, height: size.height }
        : (({ width, height }) => ({ width, height }))(regionSizeFor(doc, player));
    const parent = bfsParents(doc, player).get(region) ?? null;
    const startingItems = startingItemsOf(doc, player);
    const owned = ownedCounts(startingItems);
    const rulesSatisfiedByStart = [];
    const unmodelled = new Set();
    const owning = (endpoint, rule) => {
        if (!rule || owned.size === 0) return rule;
        const out = ruleWithOwned(rule, owned);
        for (const u of out.unmodelled) unmodelled.add(u);
        if (out.changed) rulesSatisfiedByStart.push({ endpoint, before: rule, after: out.rule });
        return out.rule;
    };

    let entrances = [];
    if (parent) {
        const parentEntry = sidecars[parent.name];
        const px = payloadExitFor(parentEntry, parent.name, parent.exit);
        if (px && Object.hasOwn(SIDE_WORDS, px.side)) {
            const stored = Number.isInteger(px.x) && Number.isInteger(px.y) ? { x: px.x, y: px.y } : null;
            const parentTile = exitTileForMirror(parentEntry.substrate, stored, px.side, resolvedSize)
                ?? perimeterMidpoint(px.side, resolvedSize);
            const tile = mirrorTileAcrossSide(parentTile, px.side, resolvedSize);
            entrances = [{ side: OPPOSITE_SIDE[px.side], tile }];
        }
    }

    const exitSpecs = (source.exits ?? []).map((e) => {
        const short = exitShortName(region, e.name);
        const was = payloadExitFor(old, region, e.name);
        const oldSide = Object.hasOwn(SIDE_WORDS, was?.side) ? was.side : null;
        const target = e.connected_region ?? null;
        const pinned = parent && target === parent.name && entrances.length > 0;
        const side = pinned ? entrances[0].side : oldSide;
        return {
            exit_id: short,
            exitName: short,
            target_region: target,
            ...(side ? { side } : {}),
            ...(pinned ? { tile: entrances[0].tile } : {}),
            ...(e.access_rule ? { access_rule: owning(`exit ${short}`, e.access_rule) } : {}),
        };
    });

    // ⛓ One exit per side for a KEYED target (`oneExitPerSide`): on a collision
    //   the side stays with the parent pin, else the link adjacent on that side
    //   (the slot's cells, M2's law), else the first; the others lose it and
    //   the realiser assigns them clockwise over the free sides, exactly as it
    //   does a top-down teleporter exit.
    const sidesReassigned = [];
    if (oneExitPerSide(substrateRegistry.get(substrate))) {
        const layout = slotLayout(doc, player);
        const here = layout.cells.get(region);
        const adjacent = (e) => !!(here && layout.grid && layout.cells.get(e.target_region)
            && linkIsAdjacentOnSide(layout.grid, here, e.side, layout.cells.get(e.target_region)));
        for (const side of SIDES) {
            const on = exitSpecs.filter((e) => e.side === side);
            if (on.length < 2) continue;
            const keep = on.find((e) => e.tile) ?? on.find(adjacent) ?? on[0];
            for (const e of on) {
                if (e === keep) continue;
                delete e.side;
                sidesReassigned.push(e.exit_id);
            }
        }
    }

    const locationSpecs = (source.locations ?? []).map((l) => ({
        id: l.name,
        item: l.item?.name ?? null,
        ...(l.access_rule ? { access_rule: owning(`location ${l.name}`, l.access_rule) } : {}),
    })).filter((l) => typeof l.id === 'string' && l.id);

    return {
        entrances, exitSpecs, locationSpecs, parent, size: resolvedSize, sidesReassigned,
        startingItems, rulesSatisfiedByStart, rulesUnmodelled: [...unmodelled].sort(),
    };
}

/* ── P5d: the region's ENTRY GATE, recovered (⚖ the maintainer 2026-11-05) ────── */

/**
 * ⛓ The items every player inside `region` holds, among `candidates`: X is held
 * when the region is UNREACHABLE once every exit whose rule needs X is closed
 * (`extractItemRequirementFromRule`: the items every way of meeting the rule needs).
 * Conservative: a rule shape it cannot read counts as passable, so X is dropped.
 */
export function regionHeldItems(doc, player, region, candidates) {
    return [...new Set(candidates ?? [])].filter((x) => !reachableRegions(doc, player,
        (rule) => !extractItemRequirementFromRule(rule).requirement.includes(x)).has(region));
}

/** ⛓ Where a recovered entry gate came from. EXPORTED for the rows. */
export const ENTRY_GATE_SOURCES = Object.freeze({ SPHERE_TREE: 'sphere_tree', ENTERING_EXIT: 'entering_exit' });

/** ⛓ The driver whose realise hands a ZONE region its entry gate (`buildSphereZoneRegion`). */
const SPHERE_GROWTH_DRIVER = 'sphere-growth';

/**
 * ⛓⛓⛓ **THE REGION'S ENTRY GATE, RECOVERED** — what sphere growth handed the realiser
 * as `entrance.requirement` ("the requirement every player inside holds"), which the
 * document does not otherwise carry. Only where the ORIGINAL generator handed one, so a
 * regenerate reproduces it (measured: the engine hands it to a ZONE region of sphere
 * growth alone — `buildSphereZoneRegion`; a procedural region, and every top-down,
 * initialise, spiral and grid-growth realise, gets none, so theirs stays none):
 *   - a sphere-growth slot: the record it wrote (`procgen_metadata[p].sphere_tree.
 *     nodes[].gate`, by the sidecar's `grid_cell`);
 *   - a slot that records NO driver (its origin unknown): the BFS parent's ENTERING exit
 *     rule's items.
 * Either is intersected with what every player inside provably holds
 * (`regionHeldItems`), so a gate is never assumed that a player could lack. `null` with
 * no parent, or for any other driver.
 *
 * @returns {{requirement: string[], counts: object, source: string, dropped: string[]}|null}
 */
export function recoverEntryGate(doc, player, region, parent) {
    if (!parent) return null;
    const meta = doc?.procgen_metadata?.[player];
    const driver = meta && typeof meta === 'object' ? meta.driver ?? null : null;
    if (driver !== null && driver !== SPHERE_GROWTH_DRIVER) return null;
    const cell = doc?.preset_sidecars?.[player]?.[region]?.grid_cell;
    const nodes = meta?.sphere_tree?.nodes;
    const node = Array.isArray(nodes) && cell
        ? nodes.find((n) => n?.cell?.gx === cell.gx && n?.cell?.gy === cell.gy && Array.isArray(n.gate)) : null;
    if (driver === SPHERE_GROWTH_DRIVER && !node) return null;
    let found;
    if (node) {
        const terms = node.gate.map((t) => (typeof t === 'string' ? t : t?.item)).filter((t) => typeof t === 'string');
        found = { requirement: terms, counts: { ...(node.gateCounts ?? {}) }, source: ENTRY_GATE_SOURCES.SPHERE_TREE };
    } else {
        const rule = (regionsOf(doc, player)[parent.name]?.exits ?? []).find((e) => e?.name === parent.exit)?.access_rule;
        const r = extractItemRequirementFromRule(rule);
        found = { requirement: r.requirement, counts: { ...r.counts }, source: ENTRY_GATE_SOURCES.ENTERING_EXIT };
    }
    const held = new Set(regionHeldItems(doc, player, region, found.requirement));
    const requirement = found.requirement.filter((x) => held.has(x));
    const counts = Object.fromEntries(Object.entries(found.counts).filter(([k, v]) => held.has(k) && v > 1));
    return { requirement, counts, source: found.source, dropped: found.requirement.filter((x) => !held.has(x)) };
}

/**
 * ⛓⛓ **THE SPEC SPHERE GROWTH WOULD HAVE BUILT** — `spec` with the recovered entry
 * gate on its entrance, and the exit back to the BFS parent (pinned on the entrance
 * side) realised as sphere growth realises the back portal:
 *   - gated (`backPortalGated` true, the engine's default): the entry gate, when it is
 *     sphere growth's record; a gate recovered from the entering exit leaves the
 *     document's back rule (the entry gate need not be the way back);
 *   - ungated (cloudberry, braid bounce): free, when every item the document's back
 *     rule needs is held by every player inside (the engine's argument: you can only
 *     BE here if you already used it); else the document's rule stays (a substrate
 *     realises it as it can — cloudberry locks its start door).
 * The document's rules are untouched (the back exit keeps its id and `access_rule`;
 * only the realised `requirement` is set). `spec` unchanged with no gate, and for a
 * PROCEDURAL target (`zone` false: the engine never hands one an entry gate).
 */
export function withRecoveredEntryGate(doc, player, region, spec, { backGated = true, zone = true } = {}) {
    if (!zone) return { spec, gate: null };
    const gate = recoverEntryGate(doc, player, region, spec.parent);
    const ent = spec.entrances?.[0];
    if (!gate || !ent) return { spec, gate: null };
    const entrances = [{ ...ent, requirement: [...gate.requirement], counts: { ...gate.counts } }, ...spec.entrances.slice(1)];
    const exitSpecs = spec.exitSpecs.map((x) => {
        if (!(x.tile && x.side === ent.side && x.target_region === spec.parent.name)) return x;
        // ⛓ A gated back portal IS the entry gate only in sphere growth (its own record);
        //   for a recovered-from-the-exit gate the document's back rule stands (measured:
        //   bounce_worldgen's west way back is `Left arrow`, its entry gate `Right arrow` —
        //   directional, so the gate is not the way back).
        if (backGated) {
            return gate.source === ENTRY_GATE_SOURCES.SPHERE_TREE
                ? { ...x, requirement: [...gate.requirement], counts: { ...gate.counts } } : x;
        }
        const need = extractItemRequirementFromRule(x.access_rule).requirement;
        const held = new Set(regionHeldItems(doc, player, region, need));
        return need.every((n) => held.has(n)) ? { ...x, requirement: [], counts: {} } : x;
    });
    return { spec: { ...spec, entrances, exitSpecs }, gate };
}

/**
 * ⛓ Does `entry` host surplus exits natively under `regionParams`? — its own
 * `hostsSurplusExitsNatively` hook, the one the engine asks before it drifts a
 * surplus exit onto a free item. `false` for an entry without the hook (the
 * engine's `?.()` default).
 */
export function hostsSurplusExitsNatively(entry, regionParams) {
    return typeof entry?.hostsSurplusExitsNatively === 'function'
        && entry.hostsSurplusExitsNatively(regionParams) === true;
}

/**
 * ⛓ The default `regionParams` for a target: its `buildRegionParams` over its
 * `defaultProcgenParams` in top-down mode when it declares both, else `{}`.
 */
export function defaultRegionParamsFor(entry) {
    if (typeof entry?.buildRegionParams === 'function' && entry.defaultProcgenParams) {
        return entry.buildRegionParams({ params: { ...entry.defaultProcgenParams }, mode: 'topDown' }) ?? {};
    }
    return {};
}

/**
 * ⛓⛓ **③ FOR ONE REGION** — set each fresh exit's `targetExitId`, `isBackExit`
 * and `isTeleporter` (the header's rule) on the descriptor's exit objects, before
 * serialisation. Returns how many exits got a `targetExitId`.
 */
export function relinkRegionExits(doc, player, region, descriptor, oldEntry) {
    const sidecars = doc?.preset_sidecars?.[player] ?? {};
    const exits = getRegionExits(descriptor);
    if (!exits) return 0;
    const layout = slotLayout(doc, player);
    const oldExits = Array.isArray(oldEntry?.playable_payload?.exits) ? oldEntry.playable_payload.exits : [];
    let relinked = 0;
    for (const x of exits.values()) {
        const target = x.targetRegion;
        const back = (sidecars[target]?.playable_payload?.exits ?? [])
            .filter((b) => b?.targetRegion === region);
        const r = back.find((b) => b.targetExitId === x.exit_id) ?? back[0];
        if (r && typeof r.exit_id === 'string') {
            x.targetExitId = r.exit_id;
            relinked += 1;
        }
        const was = oldExits.find((o) => o?.exit_id === x.exit_id);
        x.isBackExit = was?.isBackExit === true;
        const here = layout.cells.get(region);
        const there = layout.cells.get(target);
        x.isTeleporter = (here && there && layout.grid && !layout.clash && Object.hasOwn(SIDE_WORDS, x.side))
            ? !linkIsAdjacentOnSide(layout.grid, here, x.side, there)
            : was?.isTeleporter === true;
    }
    return relinked;
}

/**
 * ⛓⛓ **THE SIBLINGS A REGENERATION STRANDS** — measured by the R0 corpus
 * control: a region's payload may HOST a value its siblings point at (a sidecar
 * field descriptor's `references: {field, key}`, the one `sidecarIssues` reads
 * for `REF_UNRESOLVED`). A regenerated payload carries no such host field, so
 * every sibling whose reference no other entry still carries is stranded. The
 * op NAMES them (M3's law: a link the op breaks is reported, never repaired —
 * ⚖ user 2026-09-22, the data may go temporarily invalid).
 *
 * @returns {Array<{region: string, field: string, target: string, key: string, value: *}>}
 */
export function strandedReferences(doc, player, region, newEntry) {
    const slot = doc?.preset_sidecars?.[player] ?? {};
    const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    const carriers = (entries, field, key) => {
        const out = new Set();
        for (const e of entries) {
            const v = isObj(e?.playable_payload) ? e.playable_payload[field] : undefined;
            if (isObj(v) && v[key] !== undefined) out.add(v[key]);
        }
        return out;
    };
    const before = Object.values(slot);
    const after = Object.entries(slot).map(([n, e]) => (n === region ? newEntry : e));
    const out = [];
    for (const [name, entry] of Object.entries(slot)) {
        if (name === region) continue;
        let fields = null;
        try {
            fields = sidecarFieldsOf(substrateRegistry.get(entry?.substrate));
        } catch { fields = null; }
        const payload = isObj(entry?.playable_payload) ? entry.playable_payload : null;
        if (!fields || !payload) continue;
        for (const [field, d] of Object.entries(fields)) {
            const ref = d.references;
            if (!ref || !isObj(payload[field])) continue;
            const value = payload[field][ref.key];
            if (value === undefined) continue;
            if (carriers(before, ref.field, ref.key).has(value) && !carriers(after, ref.field, ref.key).has(value)) {
                out.push({ region: name, field, target: ref.field, key: ref.key, value });
            }
        }
    }
    return out;
}

/**
 * ⛓⛓⛓ **REGENERATE ONE REGION'S SIDECAR ENTRY.** The caller (the op) has
 * refused every input it can name; what can still fail here is the realiser
 * itself, answered as `{ok: false, threw}` with its message verbatim.
 *
 * @returns {{ok: true, entry: object, freeItems: string[], hostsSurplus: boolean,
 *            exitsRelinked: number, spec: object, stranded: object[]}
 *          | {ok: false, threw: string, freeItems: string[], hostsSurplus: boolean, spec: object}}
 */
/**
 * Which zone a zone source whose regions are content (jta, noiz2sa: they read `ctx.ordinal`) builds a regenerated
 * region from: the region's own, when it already is one of the target's and the entry reads it back
 * (`zoneOfPayload`); else the first zone no other region of the target holds.
 */
function regenerateZoneOrdinal(doc, player, region, target, reg) {
    const sidecars = doc.preset_sidecars?.[player] ?? {};
    const zoneOf = (entry) => (typeof reg?.zoneOfPayload === 'function' ? reg.zoneOfPayload(entry?.playable_payload) : null);
    const own = sidecars[region]?.substrate === target ? zoneOf(sidecars[region]) : null;
    if (Number.isInteger(own)) return own;
    const held = new Set(Object.entries(sidecars)
        .filter(([r, e]) => r !== region && e?.substrate === target).map(([, e]) => zoneOf(e)));
    let z = 0;
    while (held.has(z)) z += 1;
    return z;
}

export function regenerateRegionEntry({
    doc, player, region, substrate, seed, regionParams, size, freeItems, source,
}) {
    if (source?.kind === REGION_SOURCE_KINDS.LIBRARY) {
        return regenerateFromLibraryEntry({ doc, player, region, substrate, regionParams, source });
    }
    const old = doc.preset_sidecars[player][region];
    const target = substrate ?? old.substrate;
    const reg = substrateRegistry.get(target);
    const free = Array.isArray(freeItems) ? [...freeItems] : freeItemsFor(doc, player, reg);
    const params = {
        ...REGENERATE_BASE_REGION_PARAMS,
        ...(regionParams && typeof regionParams === 'object' ? regionParams : defaultRegionParamsFor(reg)),
    };
    // ⛓ CONTENT SETS C4 — the document's own content list (`procgen_metadata[p].content`) when the
    //   caller's params name none, so the region seam asks for that set: a job that attached it
    //   (`attachJobContent`) builds with it, and a synchronous caller that could not (an op replayed
    //   with no inlined result) is REFUSED by name instead of placing without it. Nothing when the
    //   document names no content (no new key).
    if (!(RECORDED_CONTENT_KEY in params)) {
        const own = documentContentOf(doc, player);
        if (own.length) params[RECORDED_CONTENT_KEY] = own;
    }
    // ⛓ CONTENT SETS HAZ-2 (⚖ the maintainer 2026-12-06, "Yes, keep them") — the same for the world's "what exists" packs:
    //   the document's recorded list when the caller's params name none (`existsForRebuild`), so a rebuilt room keeps
    //   them (an attached job) or is refused by name (a caller with no set). Nothing when the document records none.
    if (!(RECORDED_EXISTS_KEY in params)) {
        const exists = existsForRebuild(null, doc, player);
        if (exists.length) params[RECORDED_EXISTS_KEY] = exists;
    }
    // ⛓ P5d — the entry gate the document does not carry, recovered (sphere growth's own record first).
    const { spec, gate: entryGate } = withRecoveredEntryGate(doc, player, region,
        buildDocumentRegionSpec(doc, player, region, { size, substrate: target }),
        { backGated: reg?.backPortalGated?.(params) ?? true, zone: regionRealiserKind(reg) === REALISER_KINDS.ZONE });
    const itemLib = mergeSubstrateItemLib(DEFAULT_ITEMS, [target]);
    // ⛓ R2 — the free items are the engine's DRIFT device, and a target that
    //   hosts surplus exits natively under these params never drifts (the
    //   engine's own test, `procgenPipelineEngine.js`): the op's sentence
    //   follows it instead of saying items "rode free" that rode nowhere.
    const hostsSurplus = hostsSurplusExitsNatively(reg, params);
    let descriptor;
    // ⛓ P5d — the free items this realise drifted onto (only those are granted).
    let freeItemsUsed = [];
    try {
        ({ value: descriptor, used: freeItemsUsed } = collectUsedFreeItems(() => generateRegion({
            substrate: target,
            region_id: region,
            size: spec.size,
            entrances: spec.entrances,
            exits: spec.exitSpecs,
            locations: spec.locationSpecs,
            itemLib,
            obstacleLib: DEFAULT_OBSTACLES,
            rng: createRng(seed),
            params,
            biome: old.biome ?? null,
            consumableTileOpts: null,
            useSourceLocationName: true,
            stampEntrance: true,
            freeItems: free,
            zoneOrdinal: regenerateZoneOrdinal(doc, player, region, target, reg),
        })));
    } catch (e) {
        return { ok: false, threw: String(e?.message ?? e), freeItems: free, hostsSurplus, spec };
    }
    const exitsRelinked = relinkRegionExits(doc, player, region, descriptor, old);
    const cell = old.grid_cell;
    const built = serializeRegionEntry({ ...descriptor, cell: cell ?? { gx: 0, gy: 0 } }, {
        manaEnabled: old.playable_payload?.manaEnabled === true,
        fogEnabled: old.playable_payload?.fogEnabled !== false,
        loopModeMana: old.playable_payload?.loopModeMana === true,
        baseObstacleLib: DEFAULT_OBSTACLES,
        baseItemLib: itemLib,
    });
    if (cell === undefined) delete built.grid_cell;
    else built.grid_cell = cell;
    return {
        ok: true, entry: built, freeItems: free, freeItemsUsed, hostsSurplus, exitsRelinked, spec, entryGate,
        stranded: strandedReferences(doc, player, region, built),
    };
}

/* ── the LIBRARY ENTRY source (APWORLD SUBSTRATE CHANGE R5a, plan §12) ───── */

/**
 * ⛓ Where a regenerated region's DATA comes from. Absent = `generate` (the
 * realiser, R0's path, byte-identical); `library` = a captured region-library
 * entry, INLINED in the op (`{kind, library_id, entry_id, entry}`) so a replay
 * or an undo's refold never fetches. `zone` (R5b) = a zone substrate's zone N —
 * a CONTENT replacement, which is `replace-region-content` (`regionContent.js`),
 * never this module's regenerate.
 */
export const REGION_SOURCE_KINDS = Object.freeze({ GENERATE: 'generate', LIBRARY: 'library', ZONE: 'zone' });

/**
 * ⛓⛓ **DOES THIS TARGET OFFER THE LIBRARY SOURCE?** — the test the sphere path
 * makes before it hands a slot to a library entry
 * (`procgenPipelineEngine.buildSphereLibraryRegion` / `resolveSphereLibrarySources`):
 * the registry entry declares `instantiateLibraryEntryForSpecs`.
 */
export function offersLibrarySource(entry) {
    return typeof entry?.instantiateLibraryEntryForSpecs === 'function';
}

/**
 * ⛓ The sides the hook is asked for, from the document spec (§12: *"the
 * ENTRANCE side FIRST, then the child sides"*). Every document exit gets a
 * side: its spec side, else the free sides clockwise (the zone realiser's own
 * rule, `generateRegionZoneGen`), else the sides again in order.
 *
 * Two shapes, told apart the way `buildSphereLibraryRegion` tells them — by
 * whether the entry builds a FULL descriptor (`generateRegionCore`):
 *   · FULL (a tile room): the hook RESERVES `exitSides[0]` for the sphere
 *     driver's back portal and opens a captured hole for each LATER side only.
 *     The hub has no back-portal pass — the document's exit to the parent is a
 *     real exit — so the reserved slot carries the entrance side (or `null`
 *     for a region with no entrance) and EVERY document exit, the parent's
 *     included, follows it in document order (duplicates allowed: a tile room
 *     holds several exits on one wall).
 *   · ZONE (sides are portal KEYS): one side per exit, the entrance side
 *     first when a document exit takes it, then the others in document order.
 *
 * @returns {{exitSides: Array<string|null>, sideOf: string[], full: boolean}}
 *   `sideOf[k]` — the side the k-th document exit was given.
 */
export function libraryExitSides(spec, entry) {
    const used = new Set(spec.exitSpecs.filter((e) => e.side).map((e) => e.side));
    const free = SIDES.filter((s) => !used.has(s));
    let spill = 0;
    const sideOf = spec.exitSpecs.map((e) => e.side ?? free.shift() ?? SIDES[spill++ % SIDES.length]);
    const full = typeof entry?.generateRegionCore === 'function';
    const entrance = spec.entrances[0]?.side ?? null;
    if (full) return { exitSides: [entrance, ...sideOf], sideOf, full };
    const ordered = [...new Set(entrance && sideOf.includes(entrance) ? [entrance, ...sideOf] : sideOf)];
    return { exitSides: ordered, sideOf, full };
}

/**
 * ⛓ The one-line facts a picker shows for a library entry, and whether a
 * region with `nLocations` locations can use it (the op's slot refusal).
 */
export function libraryEntryFacts(entry, nLocations = 0) {
    const slots = Number.isInteger(entry?.location_slots) ? entry.location_slots : null;
    const sides = Array.isArray(entry?.exit_sides) ? entry.exit_sides : [];
    return {
        slots,
        sides,
        fits: slots !== null && nLocations <= slots,
    };
}

/**
 * ⛓⛓⛓ **THE DOCUMENT'S NAMES ONTO THE CAPTURED SLOTS, k-th ONTO k-th** — the
 * library analogue of R0's `useSourceLocationName`. The hook placed the k-th
 * spec's item on the k-th captured slot (its slot order); here the k-th
 * DOCUMENT location's name becomes that slot's `id` and `global_name` (what
 * `serializeWorld` bakes — a tile serializer reads `global_name`). What the
 * slot needs stays the ROOM's (`roomRules.js`; Generate's override, the spec
 * rule, is for a room built to it). Slots beyond the document's locations are SURPLUS: returned,
 * so the caller drops them from the payload — the document has no location
 * for them, and the op never adds one.
 *
 * @returns {{surplus: object[], renamed: Map<string, string>}} the surplus
 *   extracted locations (slot order), and each kept slot's captured id → the
 *   document name it now carries
 */
export function stampLibraryLocations(descriptor, locationSpecs) {
    const locs = descriptor.extracted_rules?.locations ?? [];
    const renamed = new Map();
    locs.forEach((loc, k) => {
        const sl = locationSpecs[k];
        if (!sl) return;
        renamed.set(loc.id, sl.id);
        loc.id = sl.id;
        loc.global_name = sl.id;
        loc.item = sl.item;
    });
    const surplus = locs.slice(locationSpecs.length);
    descriptor.extracted_rules.locations = locs.slice(0, locationSpecs.length);
    return { surplus, renamed };
}

/** A room that does not state what one of its exits or checks (`what`) needs, so no rule can come from it. */
class UnsaidNeed extends Error {
    constructor(what) {
        super(`the room does not say what every ${what} needs`);
        this.what = what;
    }
}

/**
 * ⛓ Rename a FULL descriptor's kept openings to the document's exits: the k-th
 * document exit takes the next kept opening the hook put on its side (the hook
 * assigned exactly one per requested side occurrence). The exits Map is the
 * world's own (a tile world aliases it), so it is rebuilt IN PLACE.
 *
 * @returns {{relabelled: number, extracted: object[]}} how many openings sit on a
 *   wall other than the one they were captured on (the hook's best-effort
 *   relabel), and each document exit's extracted exit, in document order
 */
function renameFullExits(descriptor, spec, sideOf, entry) {
    const exits = descriptor.exits;
    const kept = [...exits.values()];
    const capturedSide = new Map((entry.payload?.exits ?? []).map((x) => [x.exit_id, x.side]));
    const extractedById = new Map((descriptor.extracted_rules?.exits ?? []).map((x) => [x.id, x]));
    const claimed = new Set();
    let relabelled = 0;
    const renamed = [];
    const extracted = [];
    spec.exitSpecs.forEach((e, k) => {
        const ex = kept.find((x) => !claimed.has(x) && x.side === sideOf[k]);
        if (!ex) {
            throw new Error(`library entry '${entry.entry_id}' kept no opening on side ${sideOf[k]} `
                + `for exit ${e.exit_id}`);
        }
        claimed.add(ex);
        if (capturedSide.has(ex.exit_id) && capturedSide.get(ex.exit_id) !== ex.side) relabelled += 1;
        const ext = extractedById.get(ex.exit_id);
        if (!ext) throw new UnsaidNeed('exit');
        ext.id = e.exit_id;
        ext.target_region = e.target_region;
        extracted.push(ext);
        ex.exit_id = e.exit_id;
        ex.exitName = e.exitName;
        ex.targetRegion = e.target_region;
        renamed.push(ex);
    });
    exits.clear();
    for (const ex of renamed) exits.set(ex.exit_id, ex);
    descriptor.exits_placed = renamed.map((ex) => ({
        exit_id: ex.exit_id, side: ex.side, tile_position: { x: ex.x, y: ex.y },
    }));
    return { relabelled, extracted };
}

/**
 * ⛓ Build the ZONE descriptor from the hook's geometry-only zoneRules through
 * the engine's own `assembleZoneRegion` (the sphere path's tail), then key its
 * synthetic `exit_<side>` exits by the DOCUMENT's exit ids and targets (the
 * generate branch keys its zone exits the same way). An exit or place whose
 * needs the hook does not state is refused: the assembler would call it open.
 */
function assembleLibraryZone(zoneRules, { target, region, spec, exitSides, sideOf, params }) {
    if (sideOf.some((s) => !zoneRules.exitPaths?.[s] && !zoneRules.exitRules?.[s])) throw new UnsaidNeed('exit');
    if (zoneRules.locations.slice(0, spec.locationSpecs.length).some((l) => !l.paths && !l.access_rule)) throw new UnsaidNeed('check');
    const descriptor = assembleZoneRegion({
        substrate: target, region_id: region, regionSize: spec.size, exitSides, zoneRules, zonePayload: {},
    });
    // ⛓ `assembleZoneRegion` keys each side's exit `exit_<side>`, in the
    //   descriptor's Map and in `extracted_rules.exits` alike.
    const bySide = new Map([...descriptor.exits.values()].map((x) => [x.side, x]));
    const extractedById = new Map((descriptor.extracted_rules.exits ?? []).map((x) => [x.id, x]));
    const exits = new Map();
    const placed = [];
    const extracted = [];
    spec.exitSpecs.forEach((e, k) => {
        const ex = bySide.get(sideOf[k]);
        const ext = extractedById.get(ex.exit_id);
        ex.exit_id = e.exit_id;
        ex.exitName = e.exitName;
        ex.targetRegion = e.target_region;
        exits.set(e.exit_id, ex);
        placed.push({ exit_id: e.exit_id, side: ex.side,
            ...(Number.isInteger(ex.x) ? { tile_position: { x: ex.x, y: ex.y } } : {}) });
        ext.id = e.exit_id;
        ext.target_region = e.target_region;
        extracted.push(ext);
    });
    descriptor.exits = exits;
    descriptor.exits_placed = placed;
    descriptor.extracted_rules.exits = extracted;
    // ⛓ Parity with the generate branch's zone tail: landing on the entrance
    //   side resolves to the back exit; `fallBehavior` is per-world.
    const ent = spec.entrances[0];
    const pp = descriptor.playable_payload;
    if (pp?.params && ent?.side) {
        pp.params.backExitSide = ent.side;
        if (params.fallBehavior) pp.params.fallBehavior = params.fallBehavior;
    }
    return descriptor;
}

/**
 * ⛓⛓⛓ **ONE REGION'S PAYLOAD FROM A CAPTURED LIBRARY ENTRY** (R5a). The op
 * (`rulesDocOps.regenerateOpRefusal`) has refused every input it can name —
 * no hook, another substrate's entry, more document locations than slots, no
 * entry, a seed. Mirrors the sphere path's call
 * (`procgenPipelineEngine.buildSphereLibraryRegion`): `exitSides` entrance
 * first (`libraryExitSides`), `locationSpecs` = the spec's items in document
 * order, `fillerItem` = `LIBRARY_SLOT_FILLER_ITEM`, `regionParams` = the op's
 * (`{}` when absent — the hook's flags default to "don't require"). Then the
 * document's names onto the slots k-th onto k-th, the room's own rules under
 * those names (`rules`, and `rulesChanged` against the document's; ⚖ the
 * maintainer 2026-12-20: a library room brings its own rules), the SURPLUS slots
 * dropped (a zone payload's `ap_locations` rebuilt onto the kept names, the
 * zone branch's reconciliation), and the SAME re-link / serialise / stranded
 * tail as Generate. Draws no rng.
 */
/**
 * ⛓ R6 — **THE CTX THE LIBRARY HOOK IS HANDED, BUILT ONCE** for the op and for
 * its precheck (`libraryEntryPrecheck`), so the two ask the hook about the same
 * sides: the document region's spec at the entry's captured size, the sides
 * `libraryExitSides` gives it, the spec's items, the slot filler and the knobs.
 */
function libraryHookCtx(doc, player, region, target, entry, regionParams) {
    const reg = substrateRegistry.get(target);
    const size = isSize(entry?.region_size) ? entry.region_size : undefined;
    const spec = buildDocumentRegionSpec(doc, player, region, { size, substrate: target });
    const params = regionParams && typeof regionParams === 'object' ? regionParams : {};
    const { exitSides, sideOf, full } = libraryExitSides(spec, reg);
    const ctx = {
        region_id: region,
        regionSize: spec.size,
        exitSides,
        locationSpecs: spec.locationSpecs.map((l) => ({ item: l.item })),
        fillerItem: LIBRARY_SLOT_FILLER_ITEM,
        regionParams: params,
        // The side the player comes in by: a room whose way back is always free states it so on that side.
        entranceSide: spec.entrances[0]?.side ?? null,
    };
    return { reg, spec, exitSides, sideOf, full, ctx };
}

/** ⛓ The registry field a library hook's precheck is declared under (R6). */
export const LIBRARY_ENTRY_REFUSAL_HOOK = 'libraryEntryRefusal';

/**
 * ⛓⛓ R6 — **WHAT THE TARGET'S LIBRARY HOOK WOULD REFUSE, ASKED BEFORE IT RUNS**:
 * the entry's declared `libraryEntryRefusal(entry, ctx)` over the ctx the op
 * would hand `instantiateLibraryEntryForSpecs` — the hook's own sentence
 * (captured openings/portals vs the sides the region needs), or null. A target
 * that declares no precheck answers null (its hook still refuses at the press).
 *
 * @returns {string|null}
 */
export function libraryEntryPrecheck(doc, player, region, target, entry, regionParams = {}) {
    const reg = substrateRegistry.get(target);
    const check = reg?.[LIBRARY_ENTRY_REFUSAL_HOOK];
    if (typeof check !== 'function') return null;
    return check(entry, libraryHookCtx(doc, player, region, target, entry, regionParams).ctx) ?? null;
}

/** What a placed copy of this library room would lose (the target's declared `libraryEntryLoss`), or null. */
export function libraryEntryLossOf(target, entry) {
    return substrateRegistry.get(target)?.libraryEntryLoss?.(entry) ?? null;
}

function regenerateFromLibraryEntry({ doc, player, region, substrate, regionParams, source }) {
    const old = doc.preset_sidecars[player][region];
    const target = substrate ?? old.substrate;
    const entry = source.entry;
    const { reg, spec, exitSides, sideOf, full, ctx } = libraryHookCtx(doc, player, region, target, entry, regionParams);
    const params = ctx.regionParams;
    const common = { freeItems: [], hostsSurplus: true, spec, source: librarySourceSummary(source) };
    const own = regionsOf(doc, player)[region];
    let descriptor;
    let relabelled = 0;
    let surplus;
    let renamed;
    let rules;
    try {
        const out = reg.instantiateLibraryEntryForSpecs(entry, ctx);
        let exits;
        if (full) {
            descriptor = out;
            ({ relabelled, extracted: exits } = renameFullExits(descriptor, spec, sideOf, entry));
        } else {
            descriptor = assembleLibraryZone(out, { target, region, spec, exitSides, sideOf, params });
            exits = descriptor.extracted_rules.exits;
        }
        ({ surplus, renamed } = stampLibraryLocations(descriptor, spec.locationSpecs));
        rules = compileRoomRules(descriptor, { exits, locations: descriptor.extracted_rules.locations, source: own });
    } catch (e) {
        return { ok: false, threw: String(e?.message ?? e), ...(e instanceof UnsaidNeed ? { unsaid: e.what } : {}), ...common };
    }
    const pp = descriptor.playable_payload;
    if (full && pp?.items instanceof Map) {
        for (const s of surplus) if (s.position) pp.items.delete(`${s.position.x},${s.position.y}`);
    }
    // ⛓ The zone branch's reconciliation (`generateRegionZoneGen`, top-down):
    //   the payload's `ap_locations` maps each captured objective to the name
    //   the bridge reports — now the DOCUMENT's; a surplus objective reports
    //   nothing (it stays geometry, as a pruned portal does).
    if (pp?.ap_locations && typeof pp.ap_locations === 'object') {
        const dropped = new Set(surplus.map((l) => l.id));
        pp.ap_locations = Object.fromEntries(Object.entries(pp.ap_locations)
            .filter(([k]) => !dropped.has(k))
            .map(([k, v]) => [k, renamed.get(k) ?? v]));
    }
    const exitsRelinked = relinkRegionExits(doc, player, region, descriptor, old);
    const cell = old.grid_cell;
    const itemLib = mergeSubstrateItemLib(DEFAULT_ITEMS, [target]);
    const built = serializeRegionEntry({ ...descriptor, cell: cell ?? { gx: 0, gy: 0 } }, {
        manaEnabled: old.playable_payload?.manaEnabled === true,
        fogEnabled: old.playable_payload?.fogEnabled !== false,
        loopModeMana: old.playable_payload?.loopModeMana === true,
        baseObstacleLib: DEFAULT_OBSTACLES,
        baseItemLib: itemLib,
    });
    if (cell === undefined) delete built.grid_cell;
    else built.grid_cell = cell;
    return {
        ok: true, entry: built, rules, rulesChanged: withRoomRules(own, rules).changed, exitsRelinked, surplusSlots: surplus.length, exitsRelabelled: relabelled,
        stranded: strandedReferences(doc, player, region, built), ...common,
    };
}

/** ⛓ The record's view of a library source: the id pair and the entry's name
 *  — never its payload (the op carries the whole entry; `provenance` does not). */
export function librarySourceSummary(source) {
    return {
        kind: REGION_SOURCE_KINDS.LIBRARY,
        library_id: source?.library_id ?? null,
        entry_id: source?.entry_id ?? source?.entry?.entry_id ?? null,
        ...(typeof source?.entry?.name === 'string' ? { name: source.entry.name } : {}),
    };
}

/**
 * The level-world CERTIFIER over a compiled `seedling_playthrough_maze` rules document (⚖ "Certifier", user
 * 2026-10-21; session tile-primitives-stage2-l15 for L15, grown by tile-primitives-levels-gap3 to every region
 * and by tile-primitives-grow-levels to a REGION SAMPLE + per-target grouping). Two halves:
 *   - INSIDE a level world: for every ordered pair of its sub-regions, the rule derived by search over the
 *     played shared world (`deriveLevelWorldLogic`) must AGREE with the atlas's IN-WORLD CLOSURE — reach over
 *     the AP exits between that world's own sub-regions — at every subset of the items, both ways (truth-table
 *     equality; the atlas spells L15 r1c9 → r1c5 as Or(Swim, And(weapon, Swim)), the search as Swim). The
 *     search is transitive over the world's cells, so a direct row alone under-states a pair that passes
 *     through a third sub-region (L16 r1c1 → r4c21 = r1c1 → r1c9 → r4c21 once the rope lane splits the level;
 *     ⚖ user 2026-10-22 "Land with exact exemptions", session rules-rope-events);
 *   - OUT of every region (`deriveEntryLogic`): from its arrival, each owned location against its AP rule, and
 *     each TARGET REGION its outbound exits lead to against the Or of the AP exits to it (L16's seven pits to
 *     L17 are seven AP exits and one destination; the interior pit is walled in by the other six).
 *     Every AP exit's target and every location of the region must be priced.
 * Every witness is replayed on the real `step`. Returns the problems (an empty list certifies) and one line
 * per priced target, which two engines must produce identically.
 *
 * ⛓ AP EVENTS (slice tile-primitives-arrow-rope): the in-world closure GRANTS an event location's item once
 * its region is reached and its rule holds (L16's rope cut, in r1c1, is what opens the lane for r1c1 → r3c7),
 * and an event location is priced by CUTTING its rope (`deriveEntryLogic`), its witness replayed to the cut.
 * A crossing whose arrival stands in an armed lane is not taken (`arrivalBlocked`, ⚖ never tank a hit) — and an
 * inventory at which a region's OWN arrival stands in one cannot be in that region at all: it is skipped when a
 * region's way OUT is compared (L16 r3c7 → L17: the atlas's True_, the world's Has(cut)), but only after
 * checking that no AP exit INTO the region admits that inventory — else that entry is the problem.
 *
 * ⛓ THE GAME'S LANDING CELL (session tile-primitives-landing-cells, ⚖ 2026-10-23 "Certifier only" + "Any shut
 * obstacle"). The game lands a crossing on the atlas connection's to-end `entrance_tile`, an arrival-only `in_*` exit
 * the projection never emits. That is neither the maze runtime's landing (the reverse exit tile) nor the sub-region
 * entrance a region is priced from: whole game, 299 of 304 crossings land on a third cell. `arrivalBlocked` judges
 * the crossing there, from the ATLAS (`atlasLandings`): it is refused at an inventory for which that cell is shut,
 * whatever the obstacle (L56's pit drops into L57's Swim water; the world crossed free, LOOSER than its landing gate),
 * and a landing on a cell the maze world walls is a problem by name. The cell is judged on the target world's ARRIVAL
 * state (`effectiveInventory` at the landing, fresh): a derived token (a button's `holds`, a rope's `activates`) counts
 * only when that state produces it, and never joins the item axis. The trap-lane check reads the same cell. An exit
 * between two sub-regions of ONE level (the atlas's `internal_exits`, no connection) keeps `resolveMazeArrival`.
 *
 * ⛓ COUNTED ITEMS (session tile-primitives-counted-rules, ⚖ 2026-10-23 "Count map" + "Threshold levels"; this replaced
 * grow-levels' "Refuse counted rules"): the truth table runs over lattice POINTS, not sets — each item at {0} ∪ every
 * count the world's obstacles or the row's AP rules name (`allPoints`), so `Has(Shield, count 2)` is compared at 0, 1
 * and 2 Shields. A row's inventory prints counted (`Progressive Shield×2`).
 *
 * ⛓ STRICTER BUT IMPLIED (session tile-primitives-gated-tiles, ⚖ 2026-10-22 "Accept if implied"). A row where the
 * world needs MORE than its AP rule (derived false, atlas true) is accepted when the inventory lacks an item that
 * every AP route into the SOURCE region already needs (AP reach from the start with every rule item but that one
 * misses the source): no AP state holding that inventory stands in the source, so the looser AP rule admits nothing
 * the world refuses. L8 → L9 in the whole game is one (the dry corridor's block needs the Swim to get round; every
 * way into L8 needs it too). Accepted rows are returned by name (`accepted`); any other stricter row, and every
 * LOOSER row, stays a problem. The reach is optimistic (a counted Has asks for one; an unknown kind passes), so it
 * can only under-state what is necessary — never accept a row it should not.
 */
import {
    deserializeMazeWorld, createState, step, standsInArmedLane, getObstacle, isFloor, effectiveInventory, sharedWorldOwnerAt,
} from '../mazeRoomEngine.js';
import { resolveMazeArrival } from '../mazeArrival.js';
import {
    ropeEvents, allPoints, latticeAxis, ruleLevels, inventoryOf, pointCounts, formatPoint,
} from './deriveTileLogic.js';
import { evaluateRuleAgainstInventory, isObstacleCleared } from '../../shared/procgen/library.js';
import { deriveLevelWorldLogic, deriveEntryLogic, enteredAt, distinctArrivals } from './deriveLevelWorldLogic.js';
import { ruleFromMinimalSets, latchEvents } from './deriveTileLogic.js';

const ruleItems = (rule, out = new Set()) => {
    if (rule?.rule === 'Has') out.add(rule.args.item_name);
    for (const c of rule?.children ?? []) ruleItems(c, out);
    return out;
};
/** `rule` at a lattice point (a list, see `inventoryOf`) or an inventory (Set / count Map). */
const holds = (rule, inv) => evaluateRuleAgainstInventory(rule, Array.isArray(inv) ? inventoryOf(inv) : inv);
/** Merge count maps (item → Set of counts): a world's `levels` and the counts rules name. */
const mergeLevels = (...maps) => {
    const out = new Map();
    for (const m of maps) for (const [item, ns] of m) {
        if (!out.has(item)) out.set(item, new Set());
        for (const n of ns) out.get(item).add(n);
    }
    return out;
};
const anyOf = (rules) => (rules.length === 1 ? rules[0] : { rule: 'Or', children: rules });

/** The AP regions reachable from the start holding `inv` (every item in it at any count). Optimistic, see above. */
function apReach(REGIONS, starts, inv) {
    const seen = new Set(starts);
    const ok = (rule) => {
        switch (rule?.rule) {
        case undefined: case 'True_': return true;
        case 'False_': return false;
        case 'Has': return inv.has(rule.args.item_name);
        case 'And': return rule.children.every(ok);
        case 'Or': return rule.children.some(ok);
        case 'CanReachRegion': return seen.has(rule.args.region_name);
        default: return true;
        }
    };
    for (let grew = true; grew;) {
        grew = false;
        for (const from of [...seen]) {
            for (const e of REGIONS[from]?.exits ?? []) {
                if (!seen.has(e.connected_region) && ok(e.access_rule)) { seen.add(e.connected_region); grew = true; }
            }
        }
    }
    return seen;
}

/**
 * Does `rule` hold for the item COUNTS `inv` (item → count), OPTIMISTICALLY: an unknown kind passes. ⛓ COUNTED ITEMS: a
 * counted Has asks for its count (it asked for one while the truth table held sets) — items only grow, so an event
 * whose rule needs two Shields is never held with one (L71's shieldlock: `Has(Shield, 2)`).
 */
const optimistic = (rule, inv) => {
    switch (rule?.rule) {
    case undefined: case 'True_': return true;
    case 'False_': return false;
    case 'Has': return (inv.get(rule.args.item_name) ?? 0) >= (rule.args.count ?? 1);
    case 'And': return rule.children.every((c) => optimistic(c, inv));
    case 'Or': return rule.children.some((c) => optimistic(c, inv));
    default: return true;
    }
};

/**
 * Does `rule` admit the held counts `inv`, reading an item OFF `axis` as held: a lattice point says nothing about such an
 * item, so a rule naming one is never the reason a point is skipped (`priceFrom`'s unadmitted landing).
 */
const admitsOnAxis = (rule, inv, axis) => {
    switch (rule?.rule) {
    case undefined: case 'True_': return true;
    case 'False_': return false;
    case 'Has': return !axis.has(rule.args.item_name) || (inv.get(rule.args.item_name) ?? 0) >= (rule.args.count ?? 1);
    case 'And': return rule.children.every((c) => admitsOnAxis(c, inv, axis));
    case 'Or': return rule.children.some((c) => admitsOnAxis(c, inv, axis));
    default: return true;
    }
};

/**
 * The ITEMS that clear obstacle `id` of `world`: its `clear_rule`'s, or every item of its `clear_set` combinations
 * (a combo_list is an array of arrays), less the tokens the world DERIVES (a button's `holds`, an obstacle's
 * `activates`), as `blockWorldAccessRules` excludes them.
 */
const obstacleItems = (world, id) => {
    const lib = world.obstacleLib ?? {};
    const entry = lib[id] ?? {};
    const derived = new Set(Object.values(world.buttonLib ?? {}).map((b) => b.holds).filter(Boolean));
    for (const e of Object.values(lib)) if (e?.activates) derived.add(e.activates);
    const items = (entry.clear_set_type ?? 'combo_list') === 'rule' ? [...ruleItems(entry.clear_rule)]
        : (entry.clear_set ?? []).flat();
    return items.filter((i) => !derived.has(i));
};

/** The sidecar that carries `name`'s playable payload (a level world's first sub-region carries it for all). */
const carrierOf = (SIDECARS, name) => {
    const own = SIDECARS[name];
    return own.playable_payload ? own
        : Object.values(SIDECARS).find((s) => s.playable_payload && s.shared_world === own.shared_world);
};

/**
 * Where the GAME lands each crossing of a compiled maze document: AP exit name → the cell in the TARGET world's own
 * coordinates (the to-end exit's `entrance_tile` less the target payload's `origin`), read off the atlas's
 * `vanilla_layout.connections` (both legs of a two-way one). A crossing the atlas does not wire is absent.
 *
 * @param {object} atlas the region atlas the document was compiled from
 * @param {object} rules a compiled rules document (player '1')
 * @returns {Map<string, {x: number, y: number}>}
 */
export function atlasLandings(atlas, rules) {
    const SIDECARS = rules.preset_sidecars['1'];
    const toEnd = new Map();
    for (const c of atlas.vanilla_layout?.connections ?? []) {
        toEnd.set(`${c.from[0]}|${c.from[1]}`, c.to);
        if (c.one_way !== true) toEnd.set(`${c.to[0]}|${c.to[1]}`, c.from);
    }
    const regionOf = new Map(atlas.regions.map((r) => [r.region_id, r]));
    const out = new Map();
    for (const side of Object.values(SIDECARS)) {
        const payload = side.playable_payload;
        for (const exit of payload?.exits ?? []) {
            const to = exit.targetRegion && toEnd.get(`${payload.atlas_region}|${exit.atlas_exit_id}`);
            if (!to || !SIDECARS[exit.targetRegion]) continue;
            const target = carrierOf(SIDECARS, exit.targetRegion).playable_payload;
            const tile = regionOf.get(to[0])?.exits?.find((e) => e.exit_id === to[1])?.entrance_tile;
            if (target.atlas_region !== to[0] || !tile) {
                throw new Error(`landing cells: ${exit.exitName} lands on ${to.join('/')}, which the compiled ${exit.targetRegion} does not hold`);
            }
            out.set(exit.exitName ?? exit.exit_id, { x: tile[0] - (target.origin?.x ?? 0), y: tile[1] - (target.origin?.y ?? 0) });
        }
    }
    return out;
}

/**
 * @param {object} rules a compiled rules document (player '1')
 * @param {object} helpers the tile helpers (`maze_tiles.helpers.json`)
 * @param {{native: boolean, regions?: string[], atlas: object, permissive?: string[]}} opts `regions` = the AP regions to
 *   certify (default: all); a level world's pairs are certified when any of its members is in the sample. `atlas`
 *   (required) = the region atlas the document was compiled from — where the game lands each crossing. `permissive` =
 *   the rules producer's OWN list of locations it leaves uncharged (`"<atlas region>/<location>"`, its
 *   `permissiveBindings`; pass it from the producer, never a copy): a row on one of those where the maze world is
 *   STRICTER was accepted by that name (⚖ 2026-10-26, session tile-primitives-sphere-order-2 — L89's Feather, entered
 *   only from above, which the rules leave at Swim); a LOOSER row there is still a problem. ⛓ FENCED (rules-checker-fixes
 *   F1): an entry excuses only as `{location, derived, why?}` and only while the measured derived rule equals `derived`; a
 *   bare name excuses nothing (`fencePermissive`). `landings` = a TEST-ONLY
 *   override of `atlasLandings` (Map AP exit name → {x, y}); absent, the result is exactly what it was.
 *   `entranceLandingTerms: false` = TEST-ONLY, the mutant of a member's entrance terms (`landingTermsAt`).
 *   `footholdRule: false` = TEST-ONLY, the mutant of F2 (rules-checker-fixes): a pair counts at any owned cell again;
 *   `'entrance'` = TEST-ONLY, the mutant that anchors on `shared_world.entrances` alone, not the arrival cells (`arrivalCells`).
 *   `walkIns: false` = TEST-ONLY, the mutant of F3: a rooted member's own rows are priced from its own arrival(s) only.
 */
export function certifyPlaythroughMaze(rules, helpers, {
    native, regions, atlas, permissive = [], rows: wantRows = false, landings: landingsIn = null,
    entranceLandingTerms = true, footholdRule = true, walkIns = true,
} = {}) {
    if (!atlas) throw new Error('certifier: the atlas is required — a crossing is judged by the cell the game lands it on');
    // ⛓ `landings` (tile-arrival-fix): a TEST-ONLY map AP exit name → {x, y} judged in place of `atlasLandings` — the
    // play-soundness pin certifies with maze PLAY's landings. ⛔ No production caller passes it (pinned by test).
    const landings = landingsIn ?? atlasLandings(atlas, rules);
    // ⛓ `entranceLandingTerms` (tile-door-sink): TEST-ONLY `false` = the MUTANT of the entrance terms (`landingTermsAt`'s
    // comment): a member's own entrance rows get no fresh excuse and no own-event skip, as before. ⛔ No production caller
    // passes it (pinned by test).
    const REGIONS = rules.regions['1'];
    const SIDECARS = rules.preset_sidecars['1'];
    const problems = [];
    const lines = [];
    const accepted = [];
    const acceptedRows = [];
    const impossibleSkipped = [];
    const skipped = [];
    // ⛓ DERIVED ROWS (session tile-rules-automation-r-a1, ⚖ the maintainer 2026-11-02 "Route A, R-A1 first"): with `rows`, every
    // compared row is also RETURNED — its derived rule, the AP rule it was compared with, its arrival and its verdict — so a
    // consumer (the derived-rules probe, `derivedRuleRows.js`) reads the rows instead of patching this file. Off by default:
    // the result is then exactly what it was.
    const rowsOut = [];
    const record = (row) => { if (wantRows) rowsOut.push(row); };
    const starts = rules.start_regions?.['1']?.default ?? ['Menu'];
    const everyItem = new Set();
    for (const r of Object.values(REGIONS)) {
        for (const e of r.exits ?? []) ruleItems(e.access_rule, everyItem);
        for (const l of r.locations ?? []) ruleItems(l.access_rule, everyItem);
    }
    // ⛓ EVENTS AS LOCATIONS (⚖ 2026-10-23 "Carry + name"): an AP event no maze world binds (a cross-room press, a
    // talk, an obstacle the world does not lay) is carried in the AP layer all the same; its location and every row
    // whose rule needs it are problems that SAY so.
    const bound = new Set();
    const boundIn = new Map(); // a projection-bound event → the worlds that lay its obstacle
    for (const [name, sc] of Object.entries(SIDECARS)) {
        for (const entry of Object.values(sc.playable_payload?.obstacleLib ?? {})) {
            if (entry.event) bound.add(entry.event);
            for (const ev of entry.events ?? []) {
                bound.add(ev.name);
                if (!boundIn.has(ev.name)) boundIn.set(ev.name, new Set());
                for (const r of sc.playable_payload.shared_world?.regions ?? [name]) boundIn.get(ev.name).add(r);
            }
        }
        // ⛓ A LATCHING button's event (session tile-lay-l40-latches: an in-room press) is produced by its press, in its world.
        for (const entry of Object.values(sc.playable_payload?.buttonLib ?? {})) if (entry.latch?.event) bound.add(entry.latch.event);
    }
    // ⛓ A cross-room PRESS is a location on its button (session tile-primitives-sphere-order-5): produced where its item
    // cell stands. Its far side is the target the event opens in another level, laid there as an obstacle `opened_by` it
    // (session tile-primitives-sphere-order-6). A row needing a press no world opens by says so instead of "cannot produce".
    const pressed = new Set();
    const opened = new Set();
    for (const sc of Object.values(SIDECARS)) {
        for (const it of sc.playable_payload?.items ?? []) pressed.add(it.locationName);
        for (const entry of Object.values(sc.playable_payload?.obstacleLib ?? {})) {
            if (entry.opened_by) opened.add(entry.opened_by);
            // ⛓ rules-pole-credits: a pole struck in its own room carries the press's event as its own, and it opens by it too.
            if (entry.kind === 'pole' && entry.event) opened.add(entry.event);
        }
    }
    const unproducible = new Map();
    const unconsumed = new Map();
    for (const r of Object.values(REGIONS)) {
        for (const l of r.locations ?? []) {
            if (l.event && l.action?.presser && pressed.has(l.name)) {
                if (opened.has(l.item?.name ?? l.name)) continue;
                unconsumed.set(l.item?.name ?? l.name, `${l.obstacle.class}@${l.obstacle.x},${l.obstacle.y} in L${l.obstacle.level}`);
                continue;
            }
            if (!l.event || bound.has(l.name) || !l.obstacle) continue;
            // ⛓ rules-near-side-fixes: a CREDIT (`credit_of`) is produced wherever its event is; its own name is never bound.
            if (l.credit_of !== undefined) continue;
            // ⛓ A TALK is produced as a location on its NPC's talk circle (session tile-primitives-sphere-order-8): an item
            // cell like a press's. Calling it unproducible misnamed L113's finaldoor row (slice rules-certifier-tail).
            if (l.action?.verb === 'talk' && pressed.has(l.name)) continue;
            const why = l.action?.presser ? `a press in L${l.action.presser.level}, another level`
                : l.action?.verb === 'talk' ? 'a talk' : `its ${l.obstacle.class} is not in the maze world`;
            unproducible.set(l.item?.name ?? l.name, why);
        }
    }
    // ⛓ An inventory holding an EVENT whose location's own rule it fails is no AP state: the event was collected
    // when that rule held, and items only grow (the rule is read optimistically, so this skips no real state).
    // L24 → L12 r40c4 holding the tree's event without the Fire: the world walks through, AP says Fire — nobody does.
    // ⛓ rules-near-side-fixes: an event earned in two places (a CREDIT, `credit_of`) is held rightly when EITHER place's rule held.
    const eventRule = new Map();
    for (const r of Object.values(REGIONS)) {
        for (const l of r.locations ?? []) {
            if (!l.event) continue;
            const item = l.item?.name ?? l.name;
            const rule = l.access_rule ?? { rule: 'True_' };
            eventRule.set(item, eventRule.has(item) ? anyOf([eventRule.get(item), rule]) : rule);
        }
    }
    /**
     * ⛓ rules-near-side-fixes — an event's PLACES in `world`: `{at, rule}` per location of its item among the world's
     * members (its own and its credits, `credit_of`). A world with no shared members has the one place it is asked at.
     */
    const creditPlacesOf = (world, name, item, rule) => {
        const members = world.sharedWorld?.regions ?? [name];
        const places = members.flatMap((at) => (REGIONS[at]?.locations ?? [])
            .filter((l) => l.event && (l.item?.name ?? l.name) === item).map((l) => ({ at, rule: l.access_rule ?? { rule: 'True_' } })));
        return places.some((c) => c.at === name) ? places : [{ at: name, rule }, ...places];
    };
    /**
     * ⛓ rules-pole-credits — the region's location an obstacle's event is: its own row or, where the event's first place is
     * another level's (a pole a button elsewhere also lights), its CREDIT here (`credit_of`): the place that cut earns it.
     */
    const locationHere = (name, event) => (REGIONS[name].locations ?? []).find((l) => l.name === event)
        ?? (REGIONS[name].locations ?? []).find((l) => l.credit_of === event);
    /** A CREDIT whose event's own location stands in the same world is priced by that location's rows (`creditPlacesOf`). */
    const pricedAsCredit = (world, l) => l.credit_of !== undefined
        && (world.sharedWorld?.regions ?? []).some((at) => (REGIONS[at]?.locations ?? []).some((x) => x.name === l.credit_of));
    const impossible = (inv) => {
        const held = pointCounts(inv);
        return inv.some((i) => eventRule.has(i) && !optimistic(eventRule.get(i), held));
    };
    const explain = (rule) => [...ruleItems(rule)].map((i) => (unproducible.has(i)
        ? ` — needs "${i}", which the maze world cannot produce (${unproducible.get(i)})`
        : unconsumed.has(i) ? ` — needs "${i}", a press the maze world produces, but no world opens its target (${unconsumed.get(i)}) by it` : '')).join('');
    /**
     * ⛓ THE POINTS OF AN AXIS, kept (slice rules-checker-fixes, F3's cost): `compareRow` walks every lattice point of its row's
     * axis, and the rows of one member share an axis — with the walk-ins, L12's one world asks the same 32,768- to 131,072-point
     * axes dozens of times. The last few axes' points, and whether each is `impossible`, are kept (same points, same order).
     */
    const axisSlots = [];
    const pointsOf = (axis) => {
        const key = JSON.stringify(axis);
        let slot = axisSlots.find((x) => x.key === key);
        if (!slot) {
            const pts = [...allPoints(axis)];
            slot = { key, pts, imp: pts.map((p) => impossible(p)) };
            axisSlots.unshift(slot);
            if (axisSlots.length > 4) axisSlots.pop();
        }
        return slot;
    };
    const reachWithout = new Map();
    /** Does every AP route into `region` need `item`? */
    const needs = (region, item) => {
        if (!reachWithout.has(item)) {
            reachWithout.set(item, apReach(REGIONS, starts, new Set([...everyItem].filter((i) => i !== item))));
        }
        return !reachWithout.get(item).has(region);
    };
    /**
     * Compare one row at every subset of `axis`: the first mismatch that is not stricter-and-implied (by entry into
     * `source`) is its problem; a row with none is accepted by every item that excused a mismatch.
     */
    const compareRow = (label, source, items, levels, derivedAt, atlasAt, notHere = null, why = '', stricterOk = null) => {
        const by = new Set();
        const axis = latticeAxis(items, levels);
        // ⛓ An UNADMITTED landing's points are counted and the row named (`skipped`), never removed in silence (designer review).
        let unadmitted = 0;
        let ownEvent = 0;
        let points = 0;
        let compared = 0;
        // ⛓ What the verdict rests on (designer review, R-A1): a row that agrees on the points it COMPARED says so with its
        // counts, so an all-skipped row never reads as proven (`counts` rides on every returned verdict).
        const counts = () => ({ compared, unadmitted, ownEvent, of: points });
        // ⛓ EVERY EXCUSE, EVERY SILENT SKIP (slice rules-checker-fixes, F4; ⚖ the maintainer 2026-12-20). `accepted` keeps ONE
        // entry per (row, excuse) for the FIRST excuse of each point, exactly as before, so its pinned total stays comparable;
        // `acceptedRows` holds ONE entry per accepted row, naming at each excused point EVERY excuse that covers it (each implied
        // item, the permissive entry, the unadmitted fresh arrival). An auditor then sees which excuse is the real one (L63
        // r6c9: the fresh arrival covers every point; its Swim and Spear excuses are coincidental). The points `impossible`
        // drops (an event held whose own rule fails) are counted and named in `impossibleSkipped`, shaped as the `skipped` entries
        // (`why: 'impossible'`) but kept apart: `skipped` stays the census of rows that skip REAL arrivals' points.
        let impossibleN = 0;
        const excusedPoints = [];
        const skipNotes = (partial) => {
            const p = partial ? { partial: true } : {};
            if (unadmitted > 0) skipped.push({ label, points: unadmitted, of: points, ...p });
            if (ownEvent > 0) skipped.push({ label, points: ownEvent, of: points, ...p, why: 'own event' });
            if (impossibleN > 0) impossibleSkipped.push({ label, points: impossibleN, of: points, ...p, why: 'impossible' });
        };
        const { pts, imp } = pointsOf(axis);
        for (let at = 0; at < pts.length; at++) {
            const inv = pts[at];
            points += 1;
            if (imp[at]) { impossibleN += 1; continue; }
            if (notHere?.unadmitted?.(inv)) { unadmitted += 1; continue; }
            if (notHere?.ownEvent?.(inv)) { ownEvent += 1; continue; }
            if (notHere?.(inv)) continue;
            compared += 1;
            const derived = derivedAt(inv);
            const atlas = atlasAt(inv);
            if (derived === atlas) continue;
            const held = new Set(inv);
            const every = derived ? [] : [
                ...items.filter((i) => !held.has(i) && needs(source, i)), ...(stricterOk ? [stricterOk] : []),
                ...[notHere?.unadmittedFresh?.(inv) ?? null].filter(Boolean),
            ];
            const excuse = every[0] ?? null;
            if (!excuse) {
                const problem = `${label} holding [${formatPoint(inv)}]: derived ${derived}, atlas ${atlas}${why}`;
                problems.push(problem);
                skipNotes(true);
                return { verdict: 'problem', problem, by: [], counts: counts() };
            }
            by.add(excuse);
            excusedPoints.push({ point: formatPoint(inv), by: every });
        }
        skipNotes(false);
        for (const item of by) accepted.push({ label, source, by: item });
        if (by.size > 0) {
            acceptedRows.push({ label, source, by: [...new Set(excusedPoints.flatMap((p) => p.by))].sort(), points: excusedPoints });
        }
        if (stricterOk !== null && by.has(stricterOk)) lines.push(`accepted: ${label} — ${stricterOk}`);
        return { verdict: by.size > 0 ? 'accepted' : 'agrees', problem: null, by: [...by], counts: counts() };
    };
    // ⛓ The rules producer's permissive locations (see `permissive` above), by AP region name → the reason a STRICTER row is accepted.
    // ⛓ FENCED (slice rules-checker-fixes, F1; ⚖ the maintainer 2026-12-20): an entry states the exact difference it was written
    // for — `{location, derived, why?}`, `derived` the rule the maze world is EXPECTED to derive there. It excuses a stricter
    // point only while the measured derived rule EQUALS that one (truth table over the row's lattice points); any other
    // mismatch at the location stays a problem, which names the fence. A bare `"<atlas region>/<location>"` (the producer's
    // `permissiveBindings` form) states no difference, so it excuses nothing. Before, a name excused every stricter point of its
    // location, whatever the cause (the plant that left L82's King of Fire weaponless went green by name).
    const permissiveOf = new Map(permissive.map((p) => (typeof p === 'string' ? [p, { location: p, derived: null }] : [p.location, p])));
    const permissiveWhy = (name, location) => {
        const key = `${carrierOf(SIDECARS, name).playable_payload.atlas_region}/${location}`;
        const entry = permissiveOf.get(key);
        return entry ? { key, ...entry } : null;
    };
    /**
     * A permissive entry against the row's MEASURED derived rule: `{excuse}` (the reason a stricter point is accepted) when
     * the entry states that rule, else `{excuse: null, why}` — the text the row's problem carries.
     */
    const fencePermissive = (entry, derived, asked, levels) => {
        if (!entry) return { excuse: null, why: '' };
        const base = `the rules producer leaves ${entry.key} uncharged (permissiveBindings)`;
        if (!entry.derived) return { excuse: null, why: ` — ${base}, but its entry states no expected derived rule, so it excuses nothing` };
        const same = allPoints(latticeAxis(asked, levels)).every((inv) => holds(entry.derived, inv) === holds(derived, inv));
        return same ? { excuse: `${base}; derived ${JSON.stringify(entry.derived)} as stated${entry.why ? ` (${entry.why})` : ''}` }
            : { excuse: null, why: ` — ${base}, but its entry states derived ${JSON.stringify(entry.derived)}, measured ${JSON.stringify(derived)}` };
    };
    const worldOf = (name) => deserializeMazeWorld(carrierOf(SIDECARS, name).playable_payload);
    /**
     * ⛓ A crossing out of `source` is refused when its arrival — the cell the GAME lands it on (`atlasLandings`; an
     * in-world exit's, `resolveMazeArrival`) — is SHUT for that inventory, or stands in an ARMED lane of the target world. The items those read (the landing
     * obstacle's own, the target's rope events — what silences a lane from afar) join the source's lattice axis.
     */
    const arrivalBlockedFrom = (source) => {
        const cache = new Map();
        const levelOf = (name) => carrierOf(SIDECARS, name).playable_payload.atlas_region;
        const arrivalOf = (exit) => {
            const name = exit.exitName ?? exit.exit_id;
            if (cache.has(name)) return cache.get(name);
            let found = null;
            if (SIDECARS[exit.targetRegion]) {
                const tw = worldOf(exit.targetRegion);
                const into = tw.sharedWorld ? enteredAt(tw, exit.targetRegion) : tw;
                const inWorld = levelOf(exit.targetRegion) === levelOf(source);
                let at = inWorld ? resolveMazeArrival(into, { source_region: source, exit_id: exit.targetExitId ?? null })
                    : landings.get(name) ?? null;
                if (!inWorld && !at) problems.push(`${name}: the atlas does not say where the game lands it`);
                else if (!inWorld && !isFloor(into, at.x, at.y)) {
                    problems.push(`${name}: the game lands on (${at.x},${at.y}) in ${exit.targetRegion}, which the maze world walls`);
                    at = null;
                }
                const ob = at && !inWorld ? getObstacle(into, at.x, at.y) : null;
                if (ob || tw.trapLanes) {
                    found = {
                        world: into, at: at ?? into.entrance, ob,
                        levels: ob && into.obstacleLib[ob].clear_rule ? ruleLevels(into.obstacleLib[ob].clear_rule) : new Map(),
                        items: [
                            ...(ob ? obstacleItems(into, ob) : []), ...(ob ? (into.obstacleLib[ob].events ?? []).map((e) => e.name) : []),
                            ...(tw.trapLanes ? ropeEvents(tw).map((r) => r.event) : []),
                        ],
                    };
                }
            }
            cache.set(name, found);
            return found;
        };
        const blocked = (exit, inv) => {
            const a = arrivalOf(exit);
            if (!a) return false;
            const s = createState(a.world);
            s.player_pos = { ...a.at };
            if (a.ob) {
                const eff = effectiveInventory(a.world, inventoryOf(inv), s.player_pos, s.blocks, s.broken);
                if (!isObstacleCleared(a.ob, eff, a.world.obstacleLib)) return true;
                // ⛓ EVENTS AS LOCATIONS: an obstacle bound to AP events is open to an ARRIVAL only once they are carried —
                // the game lands inside the solid, from where nothing opens it (the producer gates that departure on the
                // event, not on the item that opens it from beside: L12 → L24 lands in the tree).
                if ((a.world.obstacleLib[a.ob].events ?? []).some((e) => !eff.has(e.name))) return true;
            }
            if (!a.world.trapLanes) return false;
            return standsInArmedLane(a.world, s, inventoryOf(inv));
        };
        const exits = [...worldOf(source).exits.values()].filter((e) => e.targetRegion);
        blocked.items = [...new Set(exits.flatMap((e) => arrivalOf(e)?.items ?? []))];
        blocked.levels = mergeLevels(...exits.map((e) => arrivalOf(e)?.levels ?? new Map()));
        return blocked;
    };
    const agree = (label, source, atlas, minimal, out, { notHere = null, why = '', permissiveEntry = null, fresh = null } = {}) => {
        const derived = ruleFromMinimalSets(minimal);
        const asked = [...new Set([...out.items, ...ruleItems(atlas)])].sort();
        const levels = mergeLevels(out.levels, ruleLevels(atlas));
        const fence = fencePermissive(permissiveEntry, derived, asked, levels);
        const stricterOk = fence.excuse;
        why = `${why}${fence.why}`;
        const f = fresh?.(asked) ?? null;
        if (f) {
            const base = notHere;
            notHere = Object.assign((inv) => Boolean(base?.(inv)), { unadmittedFresh: f.unadmittedFresh });
            if (base?.unadmitted) notHere.unadmitted = base.unadmitted;
            if (base?.ownEvent) notHere.ownEvent = base.ownEvent;
        }
        return compareRow(label, source, asked, levels,
            (inv) => holds(derived, inv), (inv) => holds(atlas, inv), notHere, `${explain(atlas)}${why}`, stricterOk);
    };
    /**
     * The atlas's reach over the AP exits BETWEEN `members` (one level world's sub-regions), per inventory.
     * ⛓ Kept per world, its answers memoised per (from, point) while the point is held (rules-checker-fixes F3's cost: the
     * walk-in rows of every member ask the same roots at the same cached points, `pointsOf`). Same answers.
     */
    const closures = new Map();
    const inWorldClosure = (members) => {
        const key = members.join('\u0001');
        if (!closures.has(key)) {
            closures.clear();
            closures.set(key, buildClosure(members));
        }
        return closures.get(key);
    };
    const buildClosure = (members) => {
        const inWorld = new Set(members);
        const edges = members.flatMap((from) => REGIONS[from].exits.filter((e) => inWorld.has(e.connected_region))
            .map((e) => ({ from, to: e.connected_region, rule: e.access_rule ?? { rule: 'True_' } })));
        const events = members.flatMap((at) => (REGIONS[at].locations ?? []).filter((l) => l.event)
            .map((l) => ({ at, item: l.item?.name ?? l.name, rule: l.access_rule ?? { rule: 'True_' } })));
        const reach = (from, start) => {
            const seen = new Set([from]);
            const inv = pointCounts(start);
            for (let grew = true; grew;) {
                grew = false;
                for (const e of edges) {
                    if (seen.has(e.from) && !seen.has(e.to) && holds(e.rule, inv)) { seen.add(e.to); grew = true; }
                }
                for (const ev of events) {
                    if (seen.has(ev.at) && !inv.has(ev.item) && holds(ev.rule, inv)) { inv.set(ev.item, 1); grew = true; }
                }
            }
            return { seen, inv };
        };
        const index = new Map(members.map((m, i) => [m, i]));
        const memo = new Map(); // from → WeakMap(point → bitmask of the members reached)
        const reaches = (from, to, start) => {
            if (members.length > 30 || !Array.isArray(start)) return reach(from, start).seen.has(to);
            if (!memo.has(from)) memo.set(from, new WeakMap());
            const known = memo.get(from);
            let mask = known.get(start);
            if (mask === undefined) {
                mask = 0;
                for (const r of reach(from, start).seen) mask |= 1 << index.get(r);
                known.set(start, mask);
            }
            return ((mask >>> index.get(to)) & 1) === 1;
        };
        return { edges: [...edges, ...events], reaches };
    };
    const agreeWithClosure = (label, closure, pair, out, members) => {
        const derived = ruleFromMinimalSets(pair.minimal);
        const asked = new Set(out.items);
        const levels = mergeLevels(out.levels);
        for (const e of closure.edges) { ruleItems(e.rule, asked); ruleLevels(e.rule, levels); }
        return compareRow(label, pair.from, [...asked].sort(), levels,
            (inv) => holds(derived, inv), (inv) => closure.reaches(pair.from, pair.to, inv), admittedFresh(members, pair.from, asked),
            [...new Set(closure.edges.map((e) => explain(e.rule)))].join(''));
    };
    /**
     * ⛓ IN-WORLD PAIRS FROM AN ADMITTED ARRIVAL (session tile-primitives-sphere-order-8, ⚖ 2026-10-29 "World doors + framing").
     * A member's pairs are searched from its FRESH arrival (its `shared_world` entrance), which is an AP state only for the
     * inventories some AP crossing into it from OUTSIDE its world admits: L63 r6c9's entrance is the pocket below the
     * DarkTrap (8,17), entered only from L65 r0c8 on Has(flag 7) ∧ (Ghost Spear ∨ L65 flag 0) — holding the Ghost Spear
     * alone, no AP state stands there (the rest of r6c9 is walked into from another member, whose own pairs carry it). So a
     * STRICTER mismatch at a point no such crossing admits is EXCUSED, by name (`accepted`, ⚖ 2026-10-29 "Excuse on mismatch":
     * a row that agrees is never touched, so the levels already certified keep their rows); a looser one stays a problem.
     * An item off the row's axis reads as held (`admitsOnAxis`). A start, or a member nothing outside enters, excuses nothing.
     */
    const admittedFresh = (members, name, asked) => {
        if (startOf(name)) return null;
        const inside = new Set(members);
        const ways = Object.entries(REGIONS).filter(([from]) => !inside.has(from))
            .flatMap(([, r]) => r.exits.filter((e) => e.connected_region === name).map((e) => e.access_rule ?? { rule: 'True_' }));
        if (ways.length === 0) return null;
        const axis = new Set(asked);
        const notHere = () => false;
        notHere.unadmittedFresh = (inv) => (ways.some((r) => admitsOnAxis(r, pointCounts(inv), axis)) ? null
            : `no AP crossing into ${name} from outside its world admits this arrival`);
        return notHere;
    };
    const replay = (label, world, inventory, plan, cell, { cut = false } = {}) => {
        const w = { ...world, items: new Map() };
        let s = createState(w);
        s.inventory = inventoryOf(inventory);
        for (const input of plan) s = step(w, s, input);
        if (cut) {
            // ⛓ A LATCH's event is reached by its PRESS (`state.latched`, session tile-lay-l40-latches), a rope's by its cut.
            if (latchEvents(world).some((l) => l.key === cell)) {
                if (!s.latched?.includes(cell)) problems.push(`${label}: witness [${formatPoint(inventory)}] does not press the latch at ${cell}`);
                return;
            }
            if (!s.broken?.includes(cell)) problems.push(`${label}: witness [${formatPoint(inventory)}] does not cut the rope at ${cell}`);
            return;
        }
        const at = `${s.player_pos.x},${s.player_pos.y}`;
        if (at !== cell) problems.push(`${label}: witness [${formatPoint(inventory)}] replays to ${at}, not ${cell}`);
    };

    /**
     * ⛓ INTERNAL-ONLY MEMBERS (session tile-primitives-sphere-order-2, ⚖ 2026-10-26 "Price from inbound"). A member of a
     * level world that NO AP exit enters from outside that world (and no start) is entered only by walking in from
     * another member: its fresh arrival (its entrance cell, the level freshly entered) is no AP state. L67's key room
     * r3c2 is entered only after r6c11 spears the block onto the button that silences the key's lane; fresh, the key
     * sits in the armed lane. Such a member is priced from the arrival of every ROOTED member of its world (one an AP
     * exit enters from outside it) whose AP closure reaches it — the full search from there, so every state a walk
     * enters it in (blocks, cuts, facing), through any chain of members — against that closure into it. A member with
     * an AP entrance from outside, or a start, keeps the fresh-arrival pricing (that arrival is real), and so does every
     * member of a world nothing outside enters (a level compiled alone: no outside arrival to price from — its start
     * is the compile's fallback, not the game's).
     */
    const inboundOf = (name) => Object.entries(REGIONS).filter(([, r]) => r.exits.some((e) => e.connected_region === name)).map(([f]) => f);
    const rootedIn = (members, name) => inboundOf(name).some((f) => !members.includes(f) && !starts.includes(f));
    const rootsOf = (world) => world.sharedWorld.regions.filter((m) => rootedIn(world.sharedWorld.regions, m));
    const startOf = (name) => starts.includes(name) || inboundOf(name).some((f) => starts.includes(f));
    const internalOnly = (world, name) => {
        const members = world.sharedWorld?.regions;
        if (!members || startOf(name) || rootedIn(members, name)) return false;
        return rootsOf(world).length > 0;
    };
    // Every AP item at its highest named count: what an AP closure is asked with to say whether a member is reachable at all.
    const topLevels = new Map();
    for (const r of Object.values(REGIONS)) {
        for (const e of r.exits ?? []) ruleLevels(e.access_rule, topLevels);
        for (const l of r.locations ?? []) ruleLevels(l.access_rule, topLevels);
    }
    const everyPoint = [...everyItem].sort().flatMap((i) => Array(Math.max(1, ...(topLevels.get(i) ?? []))).fill(i));
    /**
     * ⛓ WALK-INS (slice rules-checker-fixes, F3; ⚖ the maintainer 2026-12-20). `walkIn: true` prices a ROOTED member's own
     * locations and cross-world exits from each SIBLING root's arrival too (every root of its world but itself whose AP closure
     * reaches it), exactly as an internal-only member is priced: the search from that root's arrival covers every state a walk
     * enters the member in, compared with the closure into it at the holdings with which a player can walk in. Before, a rooted
     * member's own rows were priced only from its own arrival(s), so a walk-in carrying LESS than its fresh crossing admits was
     * judged by nothing but the fresh-arrival excuse. These rows are labelled `(walk-in from <root>)` and are NOT returned as
     * `rows` (`record`): the derived-rule table reads one arrival per element from those, and a walk-in is a check, not a rule.
     * Excuses are the same as for internal-only members (implied by entry into the root; the root's own unadmitted fresh arrival).
     */
    const certifyFromInbound = (world, name, { walkIn = false } = {}) => {
        const closure = inWorldClosure(world.sharedWorld.regions);
        const priced = new Set();
        const rowItems = (out, atlas) => {
            const asked = new Set([...out.items, ...ruleItems(atlas)]);
            const levels = mergeLevels(out.levels, ruleLevels(atlas));
            for (const e of closure.edges) { ruleItems(e.rule, asked); ruleLevels(e.rule, levels); }
            return { asked: [...asked].sort(), levels };
        };
        const tagOf = (via) => (walkIn ? `walk-in from ${via}` : `from ${via}`);
        const keep = walkIn ? () => {} : record;
        for (const via of rootsOf(world).filter((r) => r !== name && closure.reaches(r, name, everyPoint)).sort()) {
            const out = walkIn ? walkInsFrom(world, via, closure) : deriveEntryLogic(world, name, helpers, {
                native, arrivalBlocked: arrivalBlockedFrom(name), cache: cacheOf(world, via), arriveFrom: via,
            });
            const entered = enteredAt(world, via);
            // The root's own arrival in an armed lane is no AP state either: such an inventory is skipped HERE because the
            // root's own rows (priced from its fresh arrival, `notHere` there) already report every AP way in that lands
            // it in the lane — the skip drops nothing that is not reported once.
            const notHere = entered.trapLanes ? (inv) => standsInArmedLane(entered, createState(entered), inventoryOf(inv)) : null;
            // An EVENT location is asked without the event in hand: holding it, it was collected already (no question).
            const row = (label, atlas, minimal, event = null, permissiveEntry = null) => {
                const derived = ruleFromMinimalSets(minimal);
                // ⛓ rules-near-side-fixes: an EVENT is earned at any of its places — its own location and its CREDITS
                // (`credit_of`, the same item, `seedlingObstacleEvents.eventCreditAt`) — so its row asks whether the walk from
                // `via` reaches ONE of them that its rule admits. One place (every event without a credit): the old question.
                const places = event === null ? [{ at: name, rule: atlas }] : creditPlacesOf(world, name, event, atlas);
                const askedRule = anyOf(places.map((c) => c.rule));
                const { asked, levels } = rowItems(out, askedRule);
                const fence = fencePermissive(permissiveEntry, derived, asked, levels);
                const stricterOk = fence.excuse;
                const own = event === null ? notHere : (inv) => inv.includes(event) || Boolean(notHere?.(inv));
                // ⛓ The root's fresh arrival is an AP state only where a crossing into it admits the point (`admittedFresh`).
                const fresh = admittedFresh(world.sharedWorld.regions, via, asked);
                const skip = fresh === null ? own : Object.assign((inv) => Boolean(own?.(inv)), { unadmittedFresh: fresh.unadmittedFresh });
                return compareRow(label, via, asked, levels, (inv) => holds(derived, inv),
                    (inv) => places.some((c) => closure.reaches(via, c.at, inv) && holds(c.rule, inv)), skip,
                    `${explain(askedRule)}${fence.why}`, stricterOk);
            };
            const exitTo = new Map(REGIONS[name].exits.map((e) => [e.name, e.connected_region]));
            const byTarget = new Map();
            const perExit = new Map();
            for (const t of walkIn ? out.targets.filter((x) => x.owner === name) : out.targets) {
                const label = `${name} @ ${t.exitName ?? t.locationName} (${tagOf(via)})`;
                for (const w of t.witnesses) {
                    replay(label, entered, w.inventory, w.plan, t.adjacent ? w.cell : `${t.x},${t.y}`, { cut: Boolean(t.event) && !t.adjacent });
                }
                if (t.kind === 'exit') {
                    const to = exitTo.get(t.exitName);
                    if (to === undefined) { problems.push(`${label}: no AP exit of that name`); continue; }
                    if (!byTarget.has(to)) byTarget.set(to, []);
                    byTarget.get(to).push(...t.minimal);
                    perExitOf(perExit, to).push({ name: t.exitName, minimal: t.minimal });
                    continue;
                }
                const loc = locationHere(name, t.locationName);
                if (!loc) { problems.push(`${label}: no AP location of that name`); continue; }
                const v = row(label, loc.access_rule ?? { rule: 'True_' }, t.minimal, loc.event ? (loc.item?.name ?? loc.name) : null,
                    permissiveWhy(name, loc.name));
                keep(locationRow(name, loc, `from ${via}`, label, t.minimal, v));
                priced.add(loc.name);
                lines.push(`${name}@${t.locationName}<${walkIn ? '~' : ''}${via}=${JSON.stringify(t.minimal)}`);
            }
            const inWorld = new Set(world.sharedWorld.regions);
            for (const to of new Set(REGIONS[name].exits.map((e) => e.connected_region))) {
                if (inWorld.has(to)) continue;
                if (!byTarget.has(to)) { problems.push(`${name}: its exit(s) to ${to} are not priced (${tagOf(via)})`); continue; }
                const atlas = anyOf(REGIONS[name].exits.filter((e) => e.connected_region === to).map((e) => e.access_rule ?? { rule: 'True_' }));
                const v = row(`${name} → ${to} (${tagOf(via)})`, atlas, byTarget.get(to));
                keep(exitRow(name, to, `from ${via}`, `${name} → ${to} (${tagOf(via)})`, byTarget.get(to), atlas, perExit.get(to), v));
                lines.push(`${name}->${to}<${walkIn ? '~' : ''}${via}=${JSON.stringify(byTarget.get(to))}`);
            }
        }
        if (walkIn) return; // its own arrival's pricing (`priceFrom`) names an unpriced location
        for (const l of REGIONS[name].locations ?? []) {
            if (!priced.has(l.name) && !pricedAsCredit(world, l)) problems.push(`${name}: location ${l.name} is not priced`);
        }
    };

    /**
     * ⛓ F3's cost: ONE entry walk per (world, sibling root) prices the targets of every rooted member that root's closure
     * reaches (`deriveEntryLogic`'s `owners`), not one walk per (member, root): the learner enumerates the whole lattice per
     * call (L12's one world: 32,768+ points, a dozen roots). The landing items (`arrivalBlockedFrom`) read the exits of the
     * WHOLE shared world, so they are the same for every member, and each target's minimal set is its own. Kept for the
     * current world only (as `caches`).
     */
    const walkInMemo = new Map();
    const walkInsFrom = (world, via, closure) => {
        const key = `${world.sharedWorld.key}|${via}`;
        if (!walkInMemo.has(key)) {
            if (![...walkInMemo.keys()].some((k) => k.startsWith(`${world.sharedWorld.key}|`))) walkInMemo.clear();
            const members = world.sharedWorld.regions;
            const owners = members.filter((m) => m !== via && rootedIn(members, m) && closure.reaches(via, m, everyPoint));
            const out = deriveEntryLogic(world, via, helpers, {
                native, arrivalBlocked: arrivalBlockedFrom(via), cache: cacheOf(world, via), arriveFrom: via, owners,
            });
            for (const t of out.targets) t.owner = t.side ?? sharedWorldOwnerAt(world, t.x, t.y);
            walkInMemo.set(key, out);
        }
        return walkInMemo.get(key);
    };
    const sample = new Set(regions ?? Object.keys(SIDECARS));
    // One reach cache per world (a shared world's key, else the region): pairs and entries share reaches. Only the
    // CURRENT world's is kept — a world's members are certified together, and landing-rooted arrivals multiply the
    // reaches one world holds (the whole game ran a 6 GB worker out of heap keeping every world's).
    const caches = new Map();
    const cacheOf = (world, name) => {
        const key = world.sharedWorld?.key ?? name;
        if (!caches.has(key)) {
            caches.clear();
            caches.set(key, new Map());
        }
        return caches.get(key);
    };
    const sharedDone = new Set();
    for (const name of Object.keys(SIDECARS).filter((n) => sample.has(n))) {
        const world = worldOf(name);
        if (world.sharedWorld && !sharedDone.has(world.sharedWorld.key)) {
            sharedDone.add(world.sharedWorld.key);
            // ⛓ rules-checker-fixes F2: the pairs are read by the FOOTHOLD rule (`deriveLevelWorldLogic`'s `foothold`): B is reached
            // where one of B's ARRIVAL cells (`arrivalCells`: the cells B's own rows are priced from) is reachable inside B in the
            // same search state, not at any cell B owns. The compile keeps the
            // old reading, so no derived rule the table feeds back moves; only what this certifier compares does.
            const out = deriveLevelWorldLogic(world, helpers, {
                native, cache: cacheOf(world, name), foothold: footholdRule === 'entrance' ? true : footholdRule ? arrivalCells(world) : false,
            });
            const closure = inWorldClosure(world.sharedWorld.regions);
            for (const p of out.pairs) {
                // An internal-only member's own arrival is no AP state: what it reaches, its inbound members' pairs reach.
                if (internalOnly(world, p.from)) continue;
                const v = agreeWithClosure(`${p.from} → ${p.to}`, closure, p, out, world.sharedWorld.regions);
                record(pairRow(p, v));
                for (const w of p.witnesses) replay(`${p.from} → ${p.to}`, enteredAt(world, p.from), w.inventory, w.plan, w.cell);
                lines.push(`${p.from}>${p.to}=${JSON.stringify(p.minimal)}`);
            }
        }
        if (internalOnly(world, name)) {
            certifyFromInbound(world, name);
            continue;
        }
        const into = world.sharedWorld ? enteredAt(world, name) : world;
        for (const arrival of distinctArrivals(into, arrivalsOf(world, name))) priceFrom(world, name, arrival);
        // ⛓ rules-checker-fixes F3: a rooted member of a level world is priced from each sibling root's walk-in too.
        if (walkIns && world.sharedWorld && rootedIn(world.sharedWorld.regions, name)) certifyFromInbound(world, name, { walkIn: true });
    }
    return wantRows ? { problems, lines, accepted, acceptedRows, skipped, impossibleSkipped, rows: rowsOut } : { problems, lines, accepted, acceptedRows, skipped, impossibleSkipped };

    /**
     * The returned ROW shapes (`rows`). `arrival` is where the row was priced from: 'entrance' (the region's entrance cell),
     * 'landing x,y' (a cell the game lands a crossing on) or 'from <member>' (an internal-only member, priced from a rooted
     * member's arrival). `derived` is the search's rule (`ruleFromMinimalSets(minimal)`), `ap` the AP element's OWN rule (a
     * location's rule; the Or of the exits to a target; for an in-world pair, the Or of the DIRECT exits between the two, or
     * null when the pair is only transitive) — not the closure it was compared with. `verdict` is the certifier's:
     * 'agrees' / 'accepted' (`by` = what excused it) / 'problem' (`problem` = its line). `counts` = the lattice points the
     * verdict rests on: `compared`, the `unadmitted` landing points and `ownEvent` points skipped (`skipped`), `of` all
     * (a problem's counts stop at its first mismatch).
     */
    function perExitOf(map, to) {
        if (!map.has(to)) map.set(to, []);
        return map.get(to);
    }
    function verdictOf(v) {
        return { verdict: v.verdict, by: v.by, problem: v.problem, counts: v.counts };
    }
    function locationRow(region, loc, arrival, label, minimal, v) {
        return {
            kind: 'location', region, name: loc.name, event: Boolean(loc.event), arrival, label,
            minimal, derived: ruleFromMinimalSets(minimal), ap: loc.access_rule ?? { rule: 'True_' }, ...verdictOf(v),
        };
    }
    function exitRow(region, to, arrival, label, minimal, ap, exits, v) {
        const rule = new Map(REGIONS[region].exits.map((e) => [e.name, e.access_rule ?? { rule: 'True_' }]));
        return {
            kind: 'exit', region, name: to, arrival, label, minimal, derived: ruleFromMinimalSets(minimal), ap,
            exits: (exits ?? []).map((x) => ({ name: x.name, minimal: x.minimal, derived: ruleFromMinimalSets(x.minimal), ap: rule.get(x.name) })),
            ...verdictOf(v),
        };
    }
    function pairRow(p, v) {
        const direct = REGIONS[p.from].exits.filter((e) => e.connected_region === p.to);
        return {
            kind: 'pair', region: p.from, name: p.to, arrival: 'entrance', label: `${p.from} → ${p.to}`, minimal: p.minimal,
            derived: ruleFromMinimalSets(p.minimal), ap: direct.length ? anyOf(direct.map((e) => e.access_rule ?? { rule: 'True_' })) : null,
            exits: direct.map((e) => ({ name: e.name, ap: e.access_rule ?? { rule: 'True_' } })),
            ...verdictOf(v),
        };
    }

    /**
     * ⛓ LANDING-ROOTED ARRIVALS (session tile-primitives-pit-sinks-landings): a region is priced from every cell the GAME
     * lands an AP crossing into it on (`atlasLandings`, the AP exits from ANOTHER level), not from the region's entrance
     * cell — a partition's representative cell no crossing need land on (L31 r5c24's (24,5) sits behind the L29 stairs
     * exit at (24,6); the game lands at (24,7)). A crossing between two regions of ONE level has no game landing (the
     * player walks over a partition line): it neither adds an arrival nor keeps the entrance. The entrance stays an
     * arrival for a start, a region a start enters, one with a crossing from another level whose landing the atlas does
     * not say, and one with no landing at all. An arrival that is not the entrance labels its rows `(landing x,y)`.
     */
    function arrivalsOf(world, name) {
        const entered = world.sharedWorld ? enteredAt(world, name) : world;
        const members = new Set(world.sharedWorld?.regions ?? [name]);
        const level = carrierOf(SIDECARS, name).playable_payload.atlas_region;
        const cells = new Map();
        let entrance = startOf(name);
        for (const [from, r] of Object.entries(REGIONS)) {
            if (members.has(from)) continue;
            if (SIDECARS[from] && carrierOf(SIDECARS, from).playable_payload.atlas_region === level) continue;
            for (const e of r.exits.filter((x) => x.connected_region === name)) {
                const at = landings.get(e.name);
                if (!at) { entrance = true; continue; }
                if (!isFloor(entered, at.x, at.y)) continue; // a walled landing is a problem by name (`arrivalBlockedFrom`)
                cells.set(`${at.x},${at.y}`, at);
            }
        }
        const home = `${entered.entrance.x},${entered.entrance.y}`;
        const out = [...cells.keys()].filter((k) => k !== home).sort().map((k) => cells.get(k));
        return entrance || cells.size === 0 || cells.has(home) ? [null, ...out] : out;
    }

    /**
     * ⛓ tile-door-sink (⚖ design-15 / rules-17 2026-12-10, "N4") — A MEMBER'S OWN ROWS FROM ITS FRESH ENTRANCE.
     * Door sinks moved 44 entrances off their doors onto the game landing beside them, and a landing on the entrance folds
     * into it (`arrivalsOf`: one search, rows labelled `entrance`). Two terms then apply to those rows:
     *  (i) `freshFor` (in `priceFrom`): the member's own location and exit rows from its fresh entrance take the existing
     *      `admittedFresh` excuse, as its in-world pairs and inbound-root rows already do. A STRICTER mismatch (the maze world
     *      false, the AP rule true) at a point no crossing from outside its world admits is excused BY NAME; a LOOSER one
     *      (the maze world true, the AP rule false) is never excused (`compareRow`: `derived ? null : …`). L63 r6c9's
     *      lightpole is the one row it moves (problem → accepted);
     * (ii) `landingTermsAt`: at an entrance cell that IS a game landing, an event location is not asked holding its own
     *      event, exactly as at a landing that is not the entrance (counted `[own event]`). It is where the game puts the
     *      player through those crossings, and holding the event it was collected already.
     * No admitted-inventory SKIP at the entrance: that would also silence a LOOSER row (the L38↔L39 pocket round trip with
     * both door gates stripped went quiet that way; pinned). Returns the cell, or null.
     */
    function landingTermsAt(name, into) {
        if (!entranceLandingTerms) return null;
        const level = carrierOf(SIDECARS, name).playable_payload.atlas_region;
        const members = new Set(into.sharedWorld?.regions ?? [name]);
        for (const [from, r] of Object.entries(REGIONS)) {
            if (members.has(from)) continue;
            if (SIDECARS[from] && carrierOf(SIDECARS, from).playable_payload.atlas_region === level) continue;
            for (const e of r.exits.filter((x) => x.connected_region === name)) {
                const at = landings.get(e.name);
                if (at && at.x === into.entrance.x && at.y === into.entrance.y) return into.entrance;
            }
        }
        return null;
    }

    /**
     * ⛓ rules-checker-fixes F2: each member's ARRIVAL cells, as cell keys — where its own rows are priced from (`arrivalsOf`:
     * the cells the game lands crossings from other levels on, else its entrance). Not `shared_world.entrances` alone: an
     * entrance can sit ON a departure (L89 r1c10's (13,0) is the L91 exit tile, gated by that exit's Swim×2), which the
     * fresh arrival stands on free but a walk-in pays to step onto; the game lands that crossing on (13,1).
     */
    function arrivalCells(world) {
        return Object.fromEntries(world.sharedWorld.regions.map((m) => {
            const home = enteredAt(world, m).entrance;
            return [m, arrivalsOf(world, m).map((a) => (a ? `${a.x},${a.y}` : `${home.x},${home.y}`))];
        }));
    }

    /** Price `name`'s targets and locations from one arrival: `null` = its entrance cell, else a landing cell. */
    function priceFrom(world, name, arrival) {
        // A landing's reaches are its own (the cache is keyed by the arrival cell): a throwaway cache, not the world's.
        const out = deriveEntryLogic(world, name, helpers, {
            native, arrivalBlocked: arrivalBlockedFrom(name), cache: arrival ? new Map() : cacheOf(world, name), arriveAt: arrival,
        });
        const into = world.sharedWorld ? enteredAt(world, name) : world;
        const entered = arrival ? { ...into, entrance: { x: arrival.x, y: arrival.y } } : into;
        const tag = arrival ? ` (landing ${arrival.x},${arrival.y})` : '';
        const lineTag = arrival ? `<@${arrival.x},${arrival.y}` : '';
        // ⛓ An inventory whose arrival here is a hit cannot be here — checked against every AP way in. A LANDING the
        // inventory finds SHUT, or standing in an armed lane, is no arrival at all: `arrivalBlockedFrom` refuses that
        // crossing at its SOURCE (it judges every crossing from another level at its atlas landing — the shut obstacle,
        // its events, the armed lane), so the source's own row reports any AP rule that admits it. Skipped here, once.
        const inbound = Object.entries(REGIONS).flatMap(([from, r]) => r.exits.filter((e) => e.connected_region === name)
            .map((e) => ({ from, rule: e.access_rule ?? { rule: 'True_' } })));
        const landingOb = arrival ? getObstacle(entered, arrival.x, arrival.y) : null;
        const shutLanding = (inv) => {
            if (!landingOb) return false;
            const s = createState(entered);
            const eff = effectiveInventory(entered, inventoryOf(inv), s.player_pos, s.blocks, s.broken);
            return !isObstacleCleared(landingOb, eff, entered.obstacleLib)
                || (entered.obstacleLib[landingOb].events ?? []).some((e) => !eff.has(e.name));
        };
        const notHereBefore = entered.trapLanes ? (inv) => {
            if (shutLanding(inv)) return true;
            if (!standsInArmedLane(entered, createState(entered), inventoryOf(inv))) return false;
            if (arrival) return true;
            for (const e of inbound) {
                if (holds(e.rule, inv)) problems.push(`${e.from} → ${name} holding [${formatPoint(inv)}]: AP enters, but the arrival stands in an armed lane`);
            }
            return true;
        } : (landingOb ? shutLanding : null);
        // ⛓ A LANDING NO AP CROSSING ADMITS (session tile-primitives-lightpoles). A landing is an arrival only for the
        // inventories an AP crossing that lands THERE admits: L62 is one region, and the rules price the doors of the
        // pocket a pole's DarkTrap seals (the L64 landing (7,5)) on Or(the press, Ghost Spear) — holding neither, no AP
        // state stands in the pocket, so its rows from that landing are skipped. Sound: whether that crossing's rule is
        // right is its SOURCE's row. An item off the ROW's lattice axis (the region's items and the row's own rule's) reads
        // as held (`admitsOnAxis`), so a rule naming one never skips a point.
        const landCell = arrival ?? landingTermsAt(name, into);
        // (i) of `landingTermsAt`'s comment: the member's own rows from its fresh entrance, stricter-only, by name.
        const freshFor = !arrival && world.sharedWorld && entranceLandingTerms
            ? (asked) => admittedFresh(world.sharedWorld.regions, name, asked) : null;
        const landsHere = arrival ? Object.values(REGIONS).flatMap((r) => r.exits.filter((e) => e.connected_region === name
            && landings.get(e.name)?.x === arrival.x && landings.get(e.name)?.y === arrival.y).map((e) => e.access_rule ?? { rule: 'True_' })) : [];
        const notHereFor = (rowRule) => {
            if (landsHere.length === 0) return notHereBefore;
            const axis = new Set([...out.items, ...ruleItems(rowRule)]);
            const unadmitted = (inv) => !landsHere.some((r) => admitsOnAxis(r, pointCounts(inv), axis));
            // `compareRow` asks `.unadmitted` first and COUNTS those points (`skipped`); the rest is the old `notHere`.
            const notHere = notHereBefore ? (inv) => unadmitted(inv) || notHereBefore(inv) : unadmitted;
            notHere.unadmitted = unadmitted;
            return notHere;
        };
        const exitTo = new Map(REGIONS[name].exits.map((e) => [e.name, e.connected_region]));
        const byTarget = new Map();
        const perExit = new Map();
        const arrivalTag = arrival ? `landing ${arrival.x},${arrival.y}` : 'entrance';
        for (const t of out.targets) {
            const label = `${name} @ ${t.exitName ?? t.locationName}${tag}`;
            for (const w of t.witnesses) {
                replay(label, entered, w.inventory, w.plan, t.adjacent ? w.cell : `${t.x},${t.y}`, { cut: Boolean(t.event) && !t.adjacent });
            }
            if (t.kind === 'exit') {
                const to = exitTo.get(t.exitName);
                if (to === undefined) { problems.push(`${label}: no AP exit of that name`); continue; }
                if (!byTarget.has(to)) byTarget.set(to, []);
                byTarget.get(to).push(...t.minimal);
                perExitOf(perExit, to).push({ name: t.exitName, minimal: t.minimal });
                continue;
            }
            const loc = locationHere(name, t.locationName);
            if (!loc) { problems.push(`${label}: no AP location of that name`); continue; }
            // Two events on ONE cell (L12's magical lock on its boss lock) each open by their own `rule` (session
            // tile-primitives-sphere-order-2), so a stacked event is priced like any other.
            // ⛓ An EVENT location is not asked, at a landing, holding its own event (session tile-primitives-sphere-order-8, ⚖
            // "World doors + framing"): the crossing that lands there may need it (L65 → L63's pocket needs the pole lit), and
            // holding it, it was collected already — a cut is never reached again holding its item. Named (`why: own event`).
            const own = landCell && loc.event ? (loc.item?.name ?? loc.name) : null;
            let notHere = arrival ? notHereFor(loc.access_rule) : null;
            if (own !== null) {
                const base = notHere;
                notHere = (inv) => Boolean(base?.(inv));
                if (base?.unadmitted) notHere.unadmitted = base.unadmitted;
                notHere.ownEvent = (inv) => inv.includes(own);
            }
            const v = agree(label, name, loc.access_rule ?? { rule: 'True_' }, t.minimal, out, {
                permissiveEntry: permissiveWhy(name, loc.name), notHere, fresh: freshFor,
            });
            record(locationRow(name, loc, arrivalTag, label, t.minimal, v));
            lines.push(`${name}@${t.locationName}${lineTag}=${JSON.stringify(t.minimal)}`);
        }
        const inWorld = new Set(world.sharedWorld?.regions ?? []);
        for (const to of new Set(REGIONS[name].exits.map((e) => e.connected_region))) {
            if (inWorld.has(to)) continue;
            if (!byTarget.has(to)) { problems.push(`${name}: its exit(s) to ${to} are not priced${tag}`); continue; }
            const atlas = anyOf(REGIONS[name].exits.filter((e) => e.connected_region === to).map((e) => e.access_rule ?? { rule: 'True_' }));
            const v = agree(`${name} → ${to}${tag}`, name, atlas, byTarget.get(to), out, { notHere: notHereFor(atlas), fresh: freshFor });
            record(exitRow(name, to, arrivalTag, `${name} → ${to}${tag}`, byTarget.get(to), atlas, perExit.get(to), v));
            lines.push(`${name}->${to}${lineTag}=${JSON.stringify(byTarget.get(to))}`);
        }
        const priced = new Set(out.targets.map((t) => t.locationName).filter(Boolean));
        for (const l of REGIONS[name].locations ?? []) {
            if (priced.has(l.name) || priced.has(l.credit_of) || pricedAsCredit(world, l)) continue;
            const item = l.item?.name ?? l.name;
            const elsewhere = boundIn.get(item);
            const why = unproducible.has(item) ? ` — the maze world cannot produce it (${unproducible.get(item)})`
                : elsewhere && !elsewhere.has(name) ? ` — its obstacle is laid only in ${[...elsewhere].sort().join(', ')}, not in this region's world`
                    : '';
            // A reason that names no arrival (the maze cannot produce it; another world lays it) is reported once.
            const problem = `${name}: location ${l.name} is not priced${why}${why ? '' : tag}`;
            if (!problems.includes(problem)) problems.push(problem);
        }
    }
}

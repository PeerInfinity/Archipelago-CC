/**
 * mazeRoom/mazeRoomPromises — **WHICH RULES OF A PLACED REGION PROMISE MORE THAN ITS ROOM ALLOWS** (edit-room-warn;
 * ⚖ the maintainer 2026-12-20: after Edit ▸ the APWorld editor changes no rule for this, it only warns).
 *
 * A save works a room's rules out from its ENTRANCE. A player who comes in by another door can stand in front of a wall
 * or a lock the rules do not know of. This asks, of the record as it stands: is there a door a player can come in by, and
 * a set of items, with which a rule of the region holds and the room does not let the player through?
 *
 * ── THE DOORS THAT COUNT ────────────────────────────────────────────────────────────────────────────────────────
 * The entrance, and every crossing of the world that lands in the room, from a region the player reaches WITHOUT crossing
 * this room. The player holds the asked set of the room's items and every other item of the world that is theirs.
 * A world rule nothing can decide (a game's own helper) counts as OPEN here, the warning is about the room; `assumed` names the
 * first one that was needed to come in, for the log.
 * ⚠ Known limit: a player who crosses the room, comes back by its far door and finds it reset is not seen.
 *
 * ── THE ROOM ────────────────────────────────────────────────────────────────────────────────────────────────────
 * The truth is `mazeHazardRule.hazardReachCells` (the engine's own `step`, waiting, moving hazards), from the cell play
 * lands on (`arrivedFromFor` + `mazeSpawn`). Where more items can only OPEN more of the room (nothing carried sets a trap
 * or a pulser off, no block is knocked through a door, no trap pulls the player), a rule is asked with its smallest item
 * sets only. Elsewhere every set of the hand-rule check's axis is asked, within that check's bounds.
 *
 * ── WHAT IT CANNOT READ ─────────────────────────────────────────────────────────────────────────────────────────
 * A condition outside the readable kinds is an unknown yes/no, the same one in the rule and in the room: a rule counts as
 * too loose only when the room fails with every unknown true.
 * `undecided` names the first thing that stopped an answer; the caller logs it and says only that it could not check.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only calls the engine, and never writes to the record.
 */
import { deserializeMazeWorld, isFloor } from './mazeRoomEngine.js';
import { HAZARD_RULE_MAX_STATES, hazardReachCells, readableHazards } from './mazeHazardRule.js';
import { hazardLawAxis } from './mazeHazardLaw.js';
import { HAND_RULE_KINDS, HAND_RULE_MAX_INVENTORIES, handRuleAxis, handRuleInventories, ruleItemCounts } from './mazeHandRule.js';
import { carriedClosingNames } from './mazeDerivationStatus.js';
import { knockingItems } from './mazeForcedPush.js';
import { mazeSpawn } from './mazeArrival.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { apExitNameCandidates, apLocationNameCandidates } from '../procgenCore/apLocationNaming.js';
import { buildAccessibilityModel, computeReachableRegions } from '../shared/procgen/forwardSimulator.js';
import { evaluateRuleAgainstInventory, evaluateRuleWithInventory } from '../shared/procgen/library.js';
import { additiveProgressionGains, isAdditiveProgressionCounter } from '../shared/progressionMapping.js';

const TRUE = { rule: 'True_' };
/** The prefix of an unreadable condition's stand-in item. No item is spelt with it. */
const UNKNOWN = '\u00a7unknown ';
const isUnknown = (name) => name.startsWith(UNKNOWN);
const cellKey = (c) => `${c.x},${c.y}`;
const countIn = (inv, name) => (inv instanceof Map ? inv.get(name) ?? 0 : inv.has(name) ? 1 : 0);
const entriesOf = (inv) => (inv instanceof Map ? [...inv] : [...inv].map((n) => [n, 1]));
/** The engine reads a Set when nothing is counted, else a Map. */
const asInventory = (entries) => (entries.some(([, c]) => c > 1) ? new Map(entries) : new Set(entries.map(([n]) => n)));

/** Stops one question: the search is over its bound. */
class Undecided extends Error {}

/* ── reading rules ──────────────────────────────────────────────────── */

/** `rule` with every condition outside the readable kinds replaced by its own unknown (the same text, the same unknown). */
function readable(rule, unknowns) {
    if (!rule || typeof rule !== 'object' || typeof rule.rule !== 'string') return rule;
    if (rule.rule === 'HasAllCounts' && rule.args?.item_counts) {
        return { rule: 'And', children: Object.entries(rule.args.item_counts).map(([item_name, count]) => ({ rule: 'Has', args: { item_name, count } })) };
    }
    const oddCount = rule.rule === 'Has' && rule.args?.count !== undefined && rule.args.count !== null && typeof rule.args.count !== 'number';
    if (!HAND_RULE_KINDS.includes(rule.rule) || oddCount) {
        const text = JSON.stringify(rule);
        if (!unknowns.has(text)) unknowns.set(text, `${UNKNOWN}${unknowns.size}`);
        return { rule: 'Has', args: { item_name: unknowns.get(text) } };
    }
    return Array.isArray(rule.children) ? { ...rule, children: rule.children.map((c) => readable(c, unknowns)) } : rule;
}

/** A payload with every `clear_rule` read that way. */
function readablePayload(value, unknowns) {
    if (Array.isArray(value)) return value.map((v) => readablePayload(v, unknowns));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value)
        .map(([k, v]) => [k, k === 'clear_rule' ? readable(v, unknowns) : readablePayload(v, unknowns)]));
}

/** The smallest item sets that make a readable rule true, as Maps; null past the check's own bound. */
function smallestSets(rule) {
    const a = rule.args ?? {};
    const children = rule.children ?? [];
    switch (rule.rule) {
        case 'True_': return [new Map()];
        case 'False_': return [];
        case 'Has': return [new Map([[a.item_name, a.count ?? 1]])];
        case 'HasAll': return [new Map((a.item_names ?? []).map((n) => [n, 1]))];
        case 'HasAny': return (a.item_names ?? []).map((n) => new Map([[n, 1]]));
        case 'Or': {
            const out = [];
            for (const c of children) {
                const sets = smallestSets(c);
                if (!sets || out.length + sets.length > HAND_RULE_MAX_INVENTORIES) return null;
                out.push(...sets);
            }
            return out;
        }
        case 'And': {
            let out = [new Map()];
            for (const c of children) {
                const sets = smallestSets(c);
                if (!sets || out.length * sets.length > HAND_RULE_MAX_INVENTORIES) return null;
                out = out.flatMap((m) => sets.map((s) => {
                    const both = new Map(m);
                    for (const [n, k] of s) both.set(n, Math.max(both.get(n) ?? 0, k));
                    return both;
                }));
            }
            return out;
        }
        default: return null;
    }
}

/* ── the region's endpoints in the room ─────────────────────────────── */

/** `[{kind: 'exit'|'check', name, x, y, rule}]`, exits first, in the record's order, and the names the room does not hold. */
function endpointsOf(regionName, region, payload) {
    const ends = [];
    const missing = [];
    const take = (kind, entry, at) => {
        if (at) ends.push({ kind, name: entry.name, x: at.x, y: at.y, rule: entry.access_rule ?? TRUE });
        else missing.push(entry.name);
    };
    for (const e of region.exits ?? []) {
        take('exit', e, (payload.exits ?? []).find((z) => z.exitName === e.name
            || apExitNameCandidates(regionName, z.exit_id).includes(e.name)));
    }
    for (const l of region.locations ?? []) {
        take('check', l, (payload.items ?? []).find((i) => [i.locationName, i.id, i.location].includes(l.name)
            || apLocationNameCandidates(regionName, i.id, i).includes(l.name)));
    }
    return { ends, missing };
}

/* ── the world around the room ──────────────────────────────────────── */

/** Every crossing that lands in the room: `[{from, name, rule, x, y}]`, the cell play's own (`arrivedFromFor` + `mazeSpawn`). */
function arrivalsInto(record, player, region, world, registry) {
    const regions = record.regions[player];
    const sources = new Set(Object.keys(regions).filter((n) => (regions[n].exits ?? []).some((e) => e.connected_region === region)));
    const sidecars = record.preset_sidecars[player];
    const needed = Object.fromEntries(Object.entries(sidecars)
        .filter(([name, entry]) => sources.has(name) || typeof entry?.shared_world === 'string'));
    const quiet = { warn() {}, info() {}, debug() {}, error() {} };
    const warehouse = buildWarehouse({ ...record, preset_sidecars: { [player]: needed } }, player, registry, { logger: quiet });
    const out = [];
    for (const from of sources) {
        for (const e of regions[from].exits ?? []) {
            if (e.connected_region !== region) continue;
            const at = mazeSpawn(world, arrivedFromFor(warehouse, { sourceRegion: from, exitName: e.name }), region).spawnAt ?? world.entrance;
            out.push({ from, name: e.name, rule: e.access_rule ?? TRUE, x: at.x, y: at.y });
        }
    }
    return out;
}

/** Every item of the player's the world holds: started with, or lying anywhere (another player's world included). */
function itemsOfPlayer(record, player) {
    const total = new Map();
    const add = (name) => total.set(name, (total.get(name) ?? 0) + 1);
    for (const name of record.starting_items?.[player] ?? []) add(name);
    for (const [owner, regions] of Object.entries(record.regions)) {
        for (const r of Object.values(regions)) {
            for (const l of r.locations ?? []) {
                if (l.item?.name && String(l.item.player ?? owner) === player) add(l.item.name);
            }
        }
    }
    return total;
}

/**
 * `around(inventory, axis) → {start, arrivals} | null`: the arrivals open to a player who holds exactly `inventory` of the
 * `axis` names and every other item of `total`, and has not crossed the room: a Map from each to the exit whose unreadable
 * rule it needs, or to null. A null answer: nobody can hold that set.
 */
function worldAround(record, player, region, arrivals, total) {
    const model = buildAccessibilityModel(record, player);
    const mapping = model.progressionMapping;
    const regions = new Map(model.regions);
    regions.delete(region);
    const startsHere = model.startRegions.includes(region);
    const outside = { ...model, regions, startRegions: model.startRegions.filter((n) => n !== region) };
    const memo = new Map();
    /** Where a player with these items gets to, by what can be read first, then past the rules nothing can decide. */
    const arrivalsWith = (held) => {
        const reached = new Map([...computeReachableRegions(outside, held)].map((n) => [n, null]));
        const isReached = (n) => (regions.has(n) ? reached.has(n) : undefined);
        const holds = (rule) => evaluateRuleWithInventory(rule, held, player, isReached, mapping);
        for (let grew = true; grew;) {
            grew = false;
            for (const [from, needs] of reached) { // a Map visits what is added while it is walked
                for (const e of regions.get(from)?.exits ?? []) {
                    if (reached.has(e.connected_region) || !regions.has(e.connected_region)) continue;
                    const open = holds(e.access_rule);
                    if (open === false) continue;
                    reached.set(e.connected_region, needs ?? (open === undefined ? `${from}: ${e.name}` : null));
                    grew = true;
                }
            }
        }
        const open = new Map();
        for (const a of arrivals) {
            const answer = reached.has(a.from) ? holds(a.rule) : false;
            if (answer !== false) open.set(a, reached.get(a.from) ?? (answer === undefined ? `${a.from}: ${a.name}` : null));
        }
        return open;
    };
    const heldWith = (inventory, axis) => {
        const held = new Map();
        for (const [name, count] of total) {
            if (isAdditiveProgressionCounter(mapping, name)) continue;
            let most = axis.has(name) ? countIn(inventory, name) : Infinity;
            // a progressive item stops below the first level whose name the set does without
            const levels = mapping?.[name]?.items;
            if (Array.isArray(levels)) {
                for (const { name: levelName, level } of levels) {
                    if (axis.has(levelName) && countIn(inventory, levelName) === 0) most = Math.min(most, level - 1);
                }
            }
            if (Math.min(count, most) > 0) held.set(name, Math.min(count, most));
        }
        for (const [name, count] of [...held]) {
            for (const [counter, value] of additiveProgressionGains(mapping, name, count)) held.set(counter, (held.get(counter) ?? 0) + value);
        }
        const has = ([item_name, count]) => evaluateRuleWithInventory({ rule: 'Has', args: { item_name, count } }, held, player, null, mapping) === true;
        return entriesOf(inventory).every(has) ? held : null;
    };
    return (inventory, axis) => {
        const key = JSON.stringify([entriesOf(inventory).sort(), [...axis].sort()]);
        if (!memo.has(key)) {
            const held = heldWith(inventory, axis);
            memo.set(key, held ? { start: startsHere, arrivals: arrivalsWith(held) } : null);
        }
        return memo.get(key);
    };
}

/* ── the question ───────────────────────────────────────────────────── */

/**
 * ⛓⛓⛓ **THE QUESTION** — pure of the page and of the record.
 *
 * @param {object} o
 * @param {object} o.record a rules.json document (read only): `regions`, `preset_sidecars`, `start_regions`, `starting_items`
 * @param {string} o.player the slot
 * @param {string} o.region the region whose rules are asked, as they stand in `record`
 * @param {object} o.registry the substrate registry (the neighbours' own readers say where a crossing lands)
 * @returns {{looser: Array<{kind: 'exit'|'check', name: string}>, undecided: string|null, assumed: string|null}}
 */
export function looserRulesOf({ record, player, region, registry }) {
    const p = String(player);
    const payload = record.preset_sidecars[p][region].playable_payload;
    const { ends, missing } = endpointsOf(region, record.regions[p][region], payload);
    const answer = { looser: [], undecided: missing.length > 0 ? `not in the room: ${missing.join(', ')}` : null, assumed: null };
    const undecided = (why) => { answer.undecided ??= why; };

    const unknowns = new Map();
    const world = deserializeMazeWorld(readablePayload(payload, unknowns));
    const hazards = readableHazards(world);
    if (hazards.refusal) {
        undecided(hazards.refusal.detail);
        return answer;
    }
    const promises = ends.map((e) => ({ ...e, at: cellKey(e), rule: readable(e.rule, unknowns) }));
    const unknownNames = [...unknowns.values()];

    // every cell a player can come in on: the arrivals that land there, `null` = the entrance (any way in, then Reset Player)
    const starts = new Map([[cellKey(world.entrance), { x: world.entrance.x, y: world.entrance.y, ways: [null] }]]);
    const arrivals = arrivalsInto(record, p, region, world, registry);
    for (const a of arrivals) {
        if (!isFloor(world, a.x, a.y)) {
            undecided(`the way in from "${a.from}" lands on ${cellKey(a)}, which is no floor`);
            continue;
        }
        if (!starts.has(cellKey(a))) starts.set(cellKey(a), { x: a.x, y: a.y, ways: [] });
        starts.get(cellKey(a)).ways.push(a);
    }
    const total = itemsOfPlayer(record, p);
    const around = worldAround(record, p, region, arrivals, total);
    const canComeIn = (start, inventory, axis) => {
        const open = around(inventory, axis);
        if (!open) return false;
        const needs = start.ways.flatMap((way) => {
            if (way === null) return [...(open.start ? [null] : []), ...open.arrivals.values()];
            return open.arrivals.has(way) ? [open.arrivals.get(way)] : [];
        });
        if (needs.length > 0 && !needs.includes(null)) answer.assumed ??= needs[0];
        return needs.length > 0;
    };

    const cellsFrom = new Map();
    const reaches = (start, inventory, at) => {
        const key = JSON.stringify([start.x, start.y, entriesOf(inventory).sort()]);
        if (!cellsFrom.has(key)) {
            const r = hazardReachCells(world, start, inventory, hazards.hazards);
            cellsFrom.set(key, r.capped ? null : r.cells);
        }
        const cells = cellsFrom.get(key);
        if (cells === null) throw new Undecided(`more than ${HAZARD_RULE_MAX_STATES} states in one search`);
        return cells.has(at);
    };
    const withUnknowns = (inventory) => asInventory([...entriesOf(inventory), ...unknownNames.map((n) => [n, 1])]);
    const known = (inventory) => asInventory(entriesOf(inventory).filter(([n]) => !isUnknown(n)));
    const gameItems = [...total.keys()];

    /** The room's item sets a rule set is asked over, unknowns apart: `{axis, sets}`, or null past the check's bounds. */
    const axisOf = (rules) => {
        const found = handRuleAxis(world, [], rules, { gameItems });
        if (found.unverified) {
            undecided(found.detail);
            return null;
        }
        const items = new Map([...found.items].filter(([n]) => !isUnknown(n)));
        return { axis: new Set(items.keys()), sets: handRuleInventories(items) };
    };

    /** More items only open more here: one rule, its smallest sets. */
    const looserBySmallest = (promise, sets) => {
        let axis;
        for (const set of sets) {
            for (const start of starts.values()) {
                const smallest = asInventory([...set]);
                if (cellKey(start) === promise.at || reaches(start, smallest, promise.at)) continue;
                if (unknownNames.length > 0 && reaches(start, withUnknowns(smallest), promise.at)) {
                    undecided(`"${promise.name}" depends on a condition it cannot read`);
                    continue;
                }
                // the room breaks the rule here; does a player get here, still without what would open the room?
                if (!canComeIn(start, new Set(), new Set())) continue;
                const law = hazardLawAxis(world);
                // where the room's items can't be listed: every item of the world, one of each, then all of them
                const alls = law.skip ? [new Map(gameItems.map((n) => [n, 1])), new Map(total)] : [new Map(law.items.map((n) => [n, 1]))];
                if (alls.some((all) => {
                    const most = asInventory([...ruleItemCounts(promise.rule, all)].filter(([n]) => !isUnknown(n)));
                    return !reaches(start, withUnknowns(most), promise.at)
                        && canComeIn(start, most, new Set(entriesOf(most).map(([n]) => n)));
                })) return true;
                if (axis === undefined) axis = axisOf([promise.rule]);
                if (!axis) continue;
                const holdsRule = (inv) => [...set].every(([n, c]) => isUnknown(n) || countIn(inv, n) >= c);
                if (axis.sets.some((inv) => holdsRule(inv) && canComeIn(start, inv, axis.axis)
                    && !reaches(start, withUnknowns(inv), promise.at))) return true;
            }
        }
        return false;
    };

    /** An item can close something here: every set of the axis. */
    const looserByEverySet = (promise, { axis, sets }) => {
        const unknownSets = handRuleInventories(new Map(unknownNames.map((n) => [n, 1])));
        for (const inv of sets) {
            for (const start of starts.values()) {
                if (cellKey(start) === promise.at) continue;
                const broken = unknownSets.filter((u) => {
                    const all = asInventory([...entriesOf(inv), ...entriesOf(u)]);
                    return evaluateRuleAgainstInventory(promise.rule, all) && !reaches(start, all, promise.at);
                });
                if (broken.length === 0 || !canComeIn(start, known(inv), axis)) continue;
                if (broken.length === unknownSets.length) return true;
                undecided(`"${promise.name}" depends on a condition it cannot read`);
            }
        }
        return false;
    };

    // a pull takes whoever holds its item off the tile, so that item can close a way
    const onlyOpens = (world.pulls ?? []).length === 0 && carriedClosingNames(world, { gameItems }).length === 0
        && knockingItems(world, { gameItems }).length === 0;
    let everyAxis;
    for (const promise of promises) {
        try {
            const sets = onlyOpens ? smallestSets(promise.rule) : null;
            let looser = false;
            if (sets) looser = looserBySmallest(promise, sets);
            else {
                if (everyAxis === undefined) everyAxis = axisOf(promises.map((q) => q.rule));
                if (everyAxis) looser = looserByEverySet(promise, everyAxis);
            }
            if (looser) answer.looser.push({ kind: promise.kind, name: promise.name });
        } catch (e) {
            if (!(e instanceof Undecided)) throw e;
            undecided(e.message);
        }
    }
    return answer;
}

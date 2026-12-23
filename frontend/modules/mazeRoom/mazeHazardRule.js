/**
 * mazeRoom/mazeHazardRule — **A VERIFIED HAZARD RULE FOR THE LAB'S EXPORT** (⛓ CONTENT SETS HAZ-EXPORT-1; ⚖ the maintainer's
 * replan ebd669c7 Q2, "Hazard rule for lab export": *"Maze rooms with a moving hazard get a verified rule in the lab's
 * export, never looser. Generated worlds stay harmless, as you ruled."*).
 *
 * `step` and the rule extractor never read `hazards`: PLAY applies them (`hazardRuntime`). So the engine's rule for a
 * hazard room can be LOOSER than the room (a hazard bouncing along a one-wide corridor blocks it however long you
 * wait). This module derives what the hazards take away, as a time-free item rule, and the export ANDs it onto the
 * engine's rule: `And(engine, hazard)` is never looser than either.
 *
 * ── ⛓⛓ THE ORACLE: THE PANEL'S OWN TURN, IN A TIME-EXPANDED SEARCH ───────────────────────────────────────────────
 *
 * A breadth-first search over `(engine state, t mod LCM)` from one start at phase 0 (a room resets its hazards on
 * every entry), every input of the world plus WAIT, each action taken exactly as `mazeRoomUI` takes it:
 *
 *   1. a MOVE is checked against `validateMove` at the pre-move phase (Rule 1: not into a hazard's next tile; Rule 2:
 *      not head-on into its current tile from its next, so a player and a hazard never swap cells). A refused move,
 *      and a move `step` refuses, is a STAY, and the turn still passes (`_executeMoveAction`);
 *   2. the cell the action lands on is REACHED: a location's check and an exit's crossing happen before the tick;
 *   3. landing on an exit by a move LEAVES the room (re-entry is the start state again), so it is not expanded;
 *   4. `_tickAndCheckHazards`: a player standing on a hazard's next tile is stomped BEFORE the tick → teleport;
 *      otherwise the hazards tick, and a player with no valid move after it → teleport. A teleport lands on the
 *      arrival exit (else the entrance) with every phase reset: that is the start state, never a source of reach.
 *
 * Waiting is bounded by the LCM of the cycles (the phase is in the state), and the cycles are the generator's own
 * (`hazardPathGen.computeCycleLength`): 2, 4 or 8 turns, so the LCM is at most `HAZARD_RULE_MAX_LCM`. A hazard whose
 * shape, length or cycle the generator does not make refuses by name: it is not one the runtime has been measured on.
 *
 * Phase 0 of the slice measured this oracle against the autopather's time-expanded search (`findPath` with
 * `hazards` + `allowWait`) on 563 corpus rooms × 6,696 placements: 0 pairs where the autopather is looser, and every
 * pair where it is stricter is one it is blind to WITHOUT hazards too (a start on a wall tile; a pull).
 *
 * ── ⛓⛓ THE RULE ─────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Over every inventory of the room's ITEM AXIS (`mazeHazardLaw.hazardLawAxis`, the law's own reading and bound), a
 * target is held when the oracle reaches it from EVERY start (the entrance and each linked arrival: AND, as the engine
 * rule is formed). The rule is the DNF of the minimal held inventories: `False_` when none, `True_` when the empty one.
 * Items the axis does not hold are never in an inventory, so the rule can only demand MORE than the room (an item
 * only ever adds moves: the reach is monotone in the inventory).
 *
 * ── ⛓⛓ THE VERIFICATION, PER EXPORT ─────────────────────────────────────────────────────────────────────────────
 *
 * The rule each target exports is evaluated on every axis inventory; whenever it holds, the oracle must reach the
 * target from every start. One failure refuses the whole export by name. Past a bound — an unreadable hazard, an
 * unreadable axis, an axis over `HAZARD_LAW_MAX_AXIS`, a search over `HAZARD_RULE_MAX_STATES` — the room refuses by
 * name with its numbers, the way the export's other refusals do.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only CALLS `step` and the hazard runtime; nothing in the closure imports it.
 */
import { INPUT_WAIT, INPUTS, createState, deserializeMazeWorld, getExitAt, mazeVisitedKey, step, worldInputs } from './mazeRoomEngine.js';
import { HAZARD_LAW_MAX_AXIS, axisInventories, conditionItems, hazardLawAxis } from './mazeHazardLaw.js';
import { worldIsPriced } from './mazeDerivationStatus.js';
import { intendedTileFor } from './mazeQueueExecutor.js';
import { hasAnyValidMove, isPlayerStomped, validateMove } from '../shared/procgen/contentModules/hazardRuntime.js';
import {
    HAZARD_SHAPE_LINEAR, HAZARD_SHAPE_LOOP, LINEAR_LENGTHS, LOOP_LENGTHS, computeCycleLength,
} from '../shared/procgen/contentModules/hazardPathGen.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a / gcd(a, b)) * b;

/** ⛓ The largest LCM of the generator's cycles (read off `hazardPathGen`, never written here): 8. */
export const HAZARD_RULE_MAX_LCM = [
    ...LINEAR_LENGTHS.map((n) => computeCycleLength(HAZARD_SHAPE_LINEAR, n)),
    ...LOOP_LENGTHS.map((n) => computeCycleLength(HAZARD_SHAPE_LOOP, n)),
].reduce(lcm, 1);

/** ⛔ The most `(state, phase)` pairs one search may visit before the room refuses by name. */
export const HAZARD_RULE_MAX_STATES = 200_000;

/** The feature every refusal of this module names (the derivation table's key). */
export const HAZARD_FEATURE = 'moving_hazard';

const key = (x, y) => `${x},${y}`;
const refusal = (detail, { count = 1, cell = null } = {}) => ({ derivation: true, feature: HAZARD_FEATURE, count, cell, detail });
const atPhase = (hazards, t) => hazards.map((h) => ({ ...h, phase: t % h.cycleLength }));

/**
 * ⛓ The room's hazards, each checked against the generator: `{hazards, lcm}` (phase 0), or `{refusal}` naming the
 * first one the generator does not make (its index, cell, and what is off).
 */
export function readableHazards(world) {
    const hazards = world.hazards ?? [];
    for (const [i, h] of hazards.entries()) {
        const tiles = Array.isArray(h?.tiles) ? h.tiles : [];
        const first = tiles[0];
        const cell = Number.isInteger(first?.x) && Number.isInteger(first?.y) ? `[${first.x},${first.y}]` : null;
        const off = (why) => ({ refusal: refusal(`hazard ${i} is not one hazardPathGen makes: ${why}`, { count: hazards.length, cell }) });
        if (!tiles.every((t) => Number.isInteger(t?.x) && Number.isInteger(t?.y))) return off('a tile is not an integer cell');
        let cycle;
        try {
            cycle = computeCycleLength(h.shape, tiles.length);
        } catch (e) {
            return off(e.message);
        }
        if (h.length !== tiles.length) return off(`length ${h.length} with ${tiles.length} tiles`);
        if (h.cycleLength !== cycle) return off(`cycleLength ${h.cycleLength}, the generator's is ${cycle} for a ${h.shape} of ${tiles.length}`);
    }
    const live = hazards.map((h) => ({ ...h, phase: 0 }));
    return { hazards: live, lcm: live.reduce((m, h) => lcm(m, h.cycleLength), 1) };
}

/**
 * ⛓⛓⛓ **THE ORACLE** — every cell the room reaches from `from` (phase 0) under `inventory`, with `hazards` moving.
 * `{cells, states}` or `{capped: true, states}` past `maxStates`.
 *
 * ⛓ `graph: true` (lab-maze-hand-rules F7, ⚖ content-13 + design-16 Q-D3: ONE search, no sibling) ALSO returns the
 * explored state graph, `graph: {at, lands, next}`, indexed by the order states were first seen (index 0 = the start):
 * `at[i]` the cell state i stands on, `lands[i]` the cells the actions from state i land on (an exit left, a stomp, every stay or move), `next[i]` the
 * indices of the states those actions continue in; a teleport (stomp, no valid move) continues in the START state
 * (index 0), which is what the runtime does. Same cap, and a capped search returns no graph. Without the option the
 * result is unchanged, byte for byte.
 *
 * ⛓ `graph: 'states'` (hand-rule-check-pulls) also returns what a later search needs to go on from a state of this one:
 * `states[i]` = `[engine state, phase]`, and `moves[i]` = a Map input → the index of the state it continues in, or the
 * cell key of the exit it left by (a refused turn or use is absent: no turn passes). They keep every engine state alive,
 * so a caller asks for them only where it needs them and lets them go.
 *
 * ⛓ `seeds` = more `[engine state, phase]` to search from, beside the start. Each keeps its OWN phase (taken mod this
 * search's period). State 0 is still the start — the player on `from`, phase 0 — and is where a teleport continues,
 * whatever seed it came from. `graph.seeds[k]` is seed k's index (two equal seeds share one). All of them count against
 * the one `maxStates`.
 */
export function hazardReachCells(world, from, inventory, hazards, { maxStates = HAZARD_RULE_MAX_STATES, graph = false, seeds = [] } = {}) {
    const w = { ...world, items: new Map(), entrance: { x: from.x, y: from.y } }; // AP mode: a pickup grants nothing
    const s0 = createState(w);
    s0.inventory = inventory;
    const period = hazards.reduce((m, h) => lcm(m, h.cycleLength), 1);
    const inputs = [...new Set([...worldInputs(w), INPUT_WAIT])];
    const stateKey = (s, t) => `${mazeVisitedKey(s)}|${t}`;
    const seen = new Set([stateKey(s0, 0)]);
    const cells = new Set([key(from.x, from.y)]);
    const queue = [[s0, 0]];
    const index = graph ? new Map([[stateKey(s0, 0), 0]]) : null;
    const lands = graph ? [] : null;
    const next = graph ? [] : null;
    const at = graph ? [] : null;
    const moves = graph === 'states' ? [] : null;
    const seedIndex = [];
    const HOME = 0; // where a teleport continues: the start at phase 0, never a seed
    for (const [state, phase] of seeds) {
        const t = phase % period;
        const k = stateKey(state, t);
        if (!seen.has(k)) {
            seen.add(k);
            if (seen.size > maxStates) return { capped: true, states: seen.size };
            index?.set(k, queue.length);
            queue.push([state, t]);
            cells.add(key(state.player_pos.x, state.player_pos.y));
        }
        if (index) seedIndex.push(index.get(k));
    }
    for (let i = 0; i < queue.length; i++) {
        const [s, t] = queue[i];
        const now = atPhase(hazards, t);
        const pos = s.player_pos;
        if (graph) { lands[i] = new Set(); next[i] = new Set(); at[i] = key(pos.x, pos.y); }
        if (moves) moves[i] = new Map();
        for (const input of inputs) {
            let after;
            let moved = false;
            if (INPUTS.includes(input) && !validateMove(now, pos, intendedTileFor(pos, input))) {
                after = s; // a hazard refuses the move: the player stays and the turn passes
            } else {
                after = step(w, s, input);
                if (after === null) {
                    if (!INPUTS.includes(input)) continue;
                    after = s; // the engine refuses the move: a stay, and the turn passes
                } else {
                    moved = after.player_pos.x !== pos.x || after.player_pos.y !== pos.y;
                }
            }
            const p = after.player_pos;
            cells.add(key(p.x, p.y));
            if (graph) lands[i].add(key(p.x, p.y));
            if (moved && getExitAt(w, p.x, p.y) !== null) { moves?.[i].set(input, key(p.x, p.y)); continue; } // the room is left
            if (isPlayerStomped(now, p)) { if (graph) next[i].add(HOME); moves?.[i].set(input, HOME); continue; } // teleport: the start state
            const t2 = (t + 1) % period;
            if (!hasAnyValidMove(w, atPhase(hazards, t2), p)) { if (graph) next[i].add(HOME); moves?.[i].set(input, HOME); continue; } // teleport: the start state
            const k = stateKey(after, t2);
            if (seen.has(k)) { if (graph) next[i].add(index.get(k)); moves?.[i].set(input, index.get(k)); continue; }
            seen.add(k);
            if (seen.size > maxStates) return { capped: true, states: seen.size };
            if (graph) { index.set(k, queue.length); next[i].add(queue.length); moves?.[i].set(input, queue.length); }
            queue.push([after, t2]);
        }
    }
    if (graph) {
        return { cells, states: seen.size, graph: {
            at, lands: lands.map((l) => [...l]), next: next.map((n) => [...n]),
            ...(moves ? { states: queue, moves } : {}), ...(seeds.length > 0 ? { seeds: seedIndex } : {}),
        } };
    }
    return { cells, states: seen.size };
}

const has = (item_name) => ({ rule: 'Has', args: { item_name } });

/** The DNF of the minimal sets among `held` (Sets over the axis). */
function dnfOf(held) {
    const minimal = held.filter((s) => !held.some((o) => o.size < s.size && [...o].every((x) => s.has(x))));
    if (minimal.length === 0) return { rule: 'False_' };
    if (minimal.some((s) => s.size === 0)) return { rule: 'True_' };
    const terms = minimal.map((s) => {
        const items = [...s].sort();
        return items.length === 1 ? has(items[0]) : { rule: 'And', children: items.map(has) };
    });
    return terms.length === 1 ? terms[0] : { rule: 'Or', children: terms };
}

/** The room's starts: the entrance, then each arrival not on it (the engine rule's own starts). */
function startsOf(world, origins) {
    const out = new Map([[key(world.entrance.x, world.entrance.y), world.entrance]]);
    for (const o of origins) if (!out.has(key(o.x, o.y))) out.set(key(o.x, o.y), { x: o.x, y: o.y });
    return [...out.values()];
}

/** Every target tile: each exit's and each location's. */
function targetsOf(world) {
    const out = [];
    for (const e of world.exits?.values() ?? []) out.push(key(e.x, e.y));
    for (const k of world.items?.keys() ?? []) out.push(k);
    return [...new Set(out)];
}

/**
 * ⛓⛓⛓ **THE HAZARD RULE** of a deserialized world: per target tile, the DNF of the minimal axis inventories under
 * which the oracle reaches it from EVERY start. `{rules: Map<"x,y", rule>, axis, inventories, held, states}` or
 * `{refusal}` (an export refusal feature, by name).
 *
 * `held[i]` is the set of target tiles inventory `axis inventories[i]` reaches from every start — the table the
 * per-export verification reads.
 */
export function hazardReachRule(world, { origins = [] } = {}) {
    if (worldIsPriced(world)) {
        return { refusal: refusal('the room is priced: the runtime refuses hazards with item actions, and the oracle does not price blocks or buttons') };
    }
    const read = readableHazards(world);
    if (read.refusal) return read;
    const axis = hazardLawAxis(world);
    if (axis.skip) {
        const size = axis.size === undefined ? '' : ` (axis ${axis.size} > ${HAZARD_LAW_MAX_AXIS})`;
        return { refusal: refusal(`the hazard rule cannot enumerate the room's item axis — ${axis.skip}${size}`) };
    }
    const inventories = axisInventories(axis.items);
    const starts = startsOf(world, origins);
    const targets = targetsOf(world);
    let states = 0;
    const held = [];
    for (const inventory of inventories) {
        const both = new Set(targets);
        for (const from of starts) {
            const r = hazardReachCells(world, from, inventory, read.hazards);
            if (r.capped) {
                return { refusal: refusal(`the hazard search from [${from.x},${from.y}] visited states ${r.states} > ${HAZARD_RULE_MAX_STATES}`, { cell: `[${from.x},${from.y}]` }) };
            }
            states = Math.max(states, r.states);
            for (const t of targets) if (!r.cells.has(t)) both.delete(t);
        }
        held.push(both);
    }
    const rules = new Map(targets.map((t) => [t, dnfOf(inventories.filter((_, i) => held[i].has(t)))]));
    return { rules, axis: axis.items, inventories, held, states, starts: starts.length, lcm: read.lcm };
}

/** The `Has` item names of a rule, or null when it holds anything else (a count, a helper, …). */
function plainItems(rule, out = new Set()) {
    switch (rule?.rule) {
        case 'True_': case 'False_': return out;
        case 'Has':
            if ((rule.args?.count ?? 1) > 1 || typeof rule.args?.item_name !== 'string') return null;
            out.add(rule.args.item_name);
            return out;
        case 'And': case 'Or':
            for (const c of rule.children ?? []) if (plainItems(c, out) === null) return null;
            return out;
        default: return null;
    }
}

/**
 * ⛓ `And(engine, hazard)` — or the engine rule alone when the conjunct cannot tighten it, decided EXACTLY and
 * exhaustively (design-14), per target, over every inventory of the axis (no sample, no structural shortcut):
 *
 *   · the hazard rule holds on EVERY axis inventory: it names only axis items, so it then holds everywhere; or
 *   · every item the engine rule names is on the axis, and on every axis inventory the engine rule implies the
 *     hazard rule.
 *
 * ⛔ Otherwise the conjunct stays: an engine item off the axis would hide a tightening from the check.
 */
export function withHazardRule(engine, hazard, axis, inventories) {
    const holds = (rule, inv) => evaluateRuleAgainstInventory(rule, inv);
    if (inventories.every((inv) => holds(hazard, inv))) return engine;
    const items = plainItems(engine);
    const onAxis = items !== null && [...items].every((i) => axis.includes(i));
    if (onAxis && inventories.every((inv) => !holds(engine, inv) || holds(hazard, inv))) return engine;
    if (inventories.every((inv) => holds(engine, inv)) && plainItems(engine)?.size === 0) return hazard;
    return { rule: 'And', children: [engine, hazard] };
}

/**
 * ⛓⛓⛓ **THE EXPORT'S HAZARD STEP** for one room (`deriveExportAtlas`): the engine's rules (`engineRulesOf`) with
 * the hazard rule ANDed on, VERIFIED. `{exits, locations}` (the engine's maps, rewritten), or `{refusals}` (by name).
 * A room without hazards comes back unchanged.
 *
 * ⛓ A condition the axis can't read (`CanReachRegion`, a counted `Has`, a game's helper) is one item, there or not, in the
 * room, the engine's rules and the hazard rule alike; the conditions come back only after the verification. Left as it
 * stands in a rule it would count as unmet, and the verification would pass without checking anything.
 */
export function hazardExportRules(payload, engine, { origins = [] } = {}) {
    const real = deserializeMazeWorld(payload);
    if (!(real.hazards?.length > 0)) return engine;
    const items = conditionItems();
    const world = items.swapIn(real);
    const h = hazardReachRule(world, { origins });
    if (h.refusal) return { refusals: [h.refusal] };
    const exitTile = new Map([...world.exits.values()].map((e) => [e.exit_id, key(e.x, e.y)]));
    const asked = { exits: new Map(), locations: new Map() };
    for (const kind of ['exits', 'locations']) {
        for (const [id, rule] of engine[kind]) {
            const swapped = items.swap(rule);
            const stray = items.offAxis(swapped, h.axis);
            if (stray) return { refusals: [refusal(`the engine's rule asks for a condition no lock of the room holds: ${JSON.stringify(stray)}`)] };
            asked[kind].set(id, swapped);
        }
    }
    const rewrite = (map, tileOf) => new Map([...map].map(([id, rule]) => {
        const hazard = h.rules.get(tileOf(id));
        return [id, hazard === undefined ? rule : withHazardRule(rule, hazard, h.axis, h.inventories)];
    }));
    const exits = rewrite(asked.exits, (id) => exitTile.get(id));
    const locations = rewrite(asked.locations, (k) => k);
    const looser = verifyHazardRules(h, [
        ...[...exits].map(([id, rule]) => [exitTile.get(id), rule, `exit "${id}"`]),
        ...[...locations].map(([k, rule]) => [k, rule, `location [${k}]`]),
    ]);
    if (looser.length > 0) {
        return { refusals: [refusal(`the verification found the exported rule LOOSER than the room: ${looser[0]}`, { count: looser.length })] };
    }
    const withConditions = (map) => new Map([...map].map(([id, rule]) => [id, items.back(rule)]));
    return { ...engine, exits: withConditions(exits), locations: withConditions(locations) };
}

/**
 * ⛓⛓ **THE VERIFICATION** — `[tile, rule, label]` per exported target: on every axis inventory where the rule holds,
 * the oracle reaches the tile from every start. The failures, as sentences (empty ⇔ verified).
 */
export function verifyHazardRules(h, exported) {
    const out = [];
    for (const [tile, rule, label] of exported) {
        h.inventories.forEach((inv, i) => {
            if (evaluateRuleAgainstInventory(rule, inv) && !h.held[i].has(tile)) {
                out.push(`${label} holds under {${[...inv].sort().join(', ')}} and the room does not reach it`);
            }
        });
    }
    return out;
}

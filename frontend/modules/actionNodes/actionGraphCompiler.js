/**
 * actionNodes/actionGraphCompiler — **AN ACTION GRAPH → AN ORDINARY `rules.json`**, with the Archipelago logic
 * derived by exact search and the A6 proof in the document.
 *
 * A standalone compiler in the shape of `procgenPipeline/regionAtlasCompiler.js` `compileRegionAtlas`: it builds on
 * `makeRulesJsonScaffold` and the rule helpers (`shared/rulesJsonBuilder.js`) and touches no generator. The graph IS
 * the content, so there is no layout driver (design §2).
 *
 *   1. validate the graph (`actionGraph.js`, refusal by name);
 *   2. regions: `Menu` → the start node; one region per node; for each `after` edge A→B a FORWARD exit A→B (gated by
 *      "some one-loop plan reaches B") and a REVERSE exit B→A (ungated, `reverse: true` in the payload): movement
 *      between nodes reached this loop is free (⚖ the maintainer 2026-11-16T17:41:55Z; two-way edges, planner 21:09:12Z). There
 *      is no return-to-start exit: reaching the start is the `Menu → start` hop, as in every substrate.
 *      AN-EXITS-1: in a world with regions, one EXIT NODE region per `travel.exits` entry (`go_<from>_<to>`, no
 *      location, payload kind `exit`), joined to the start node both ways by True: the free hop to it is Layer A, the
 *      move itself an `act` priced the exit's cost in `loop_costs`. Never an Archipelago location;
 *   3. locations: one per check node (its name); the goal node holds the `Victory` event item;
 *   4. items: each boon `count` times, then the graph's `filler` boon to match the check count;
 *   5. access rules from `actionSearch.js` `deriveActionLogic`: a location's rule is "some one-loop plan performs the
 *      node with the items held", an exit's is "some one-loop plan reaches the node it leads to";
 *   6. a deterministic assumed fill (seeded), so the world is a complete, placed rules.json;
 *   7. `preset_sidecars[p]`, the `action_nodes[p]` block, `procgen_metadata[p]` with the logic and proof report,
 *      `provenance[p]`;
 *   8. the sphere log, `shared/procgen/forwardSimulator.js` `generateSphereLog`, embedded;
 *   9. `loop_costs[p]`, written directly: the costs are the graph's own (move cost 0, A10; `actions.act` = time);
 *  10. `discovery_mode[p] = {enabled: true, bundle: 'actionNodes'}` (AN-1b: the discovery policy, Loop mode on or off).
 *  11. knowledge (AN-TIME-1): every node that teaches a flag carries an EVENT location (`<node> (learns <flag>)`, no
 *      AP id, locked) holding the flag's event item (`Knows: <flag>`), whose rule is the node's own perform rule. A
 *      node that requires the flag names that item in its rules. The fill never places an event item.
 *  12. ⛓ THE GOAL AS A MYSTERY QUESTION (AN-MYST-2, ⚖ the maintainer 2026-11-26: Q1 "Page questions only", Q5 "Full: papers
 *      + requires"). A graph whose `mystery` block names a goal question has no goal node. The case's questions are
 *      locations of a region of their own, `Case` (`MYSTERY_CASE_REGION`, reached from `Menu` by a true rule, with an
 *      `action_nodes` sidecar of payload kind `case`), checked only by the mystery page's solve
 *      (`mystery:questionSolved` → the bridge's `reportedByGame` check). Each question's rule is the case's OWN logic
 *      (`opts.caseLogic`, the export read by the CLI; `mysteryCaseLogic.js`): Or over its ways of And(Has(<paper
 *      item>)…), the papers mapped to items through `mystery.papers`. The goal question holds `Victory`, locked.
 *      `slot_data.mystery.locations` maps each question's location name to its id.
 *  13. ⛓ THE OTHER QUESTIONS (AN-MYST-3, ⚖ the maintainer 2026-11-28, the pool decision: "Real item + hidden marker"). A
 *      question other than the goal is a normal check holding a POOL item: the fill counts it as a slot like a check
 *      node (`itemPoolOf`, `assumedFill`), so solving it on the page sends a real item into the multiworld. For each
 *      question another one `requires`, a separate EVENT location `Solved: <question>` under the SAME rule holds the
 *      locked event item `Solved: <question>` (no AP id; NO `event_kind`, so the state manager auto-collects it the
 *      moment its rule holds, like any logic event — stateManager/core/eventKinds.js), and a way's `requires` becomes
 *      `Has(Solved: <question>)`. No new rule kind. The event is "solvable", not "solved": logic-equivalent, since the
 *      page itself solves what a question rests on first.
 *
 * ⛓ THE A6 PROOF (design §7). A6: in each loop at least one location check can be earned. The compiler refuses by
 * name when (1) a check or the goal has no item combination that earns it (`check-never-earnable`), or (2) the sphere
 * log over the derived rules does not reach the goal (`goal-not-in-logic`). A check is in logic exactly when a
 * one-loop plan earns it, and Archipelago's fill guarantees an unchecked in-logic location whenever the game is not
 * waiting on another world; so whenever the player is not waiting, some loop earns a check.
 *
 * Pure apart from the deterministic rng: no registry, no DOM, no I/O. The output is byte-stable for a given graph and
 * seed (no clock).
 */

import {
    makeAndRule, makeExit, makeHasRule, makeLocation, makeOrRule, makeRegion, makeRulesJsonScaffold, makeTrueRule,
} from '../shared/rulesJsonBuilder.js';
import { createRng } from '../shared/rng.js';
import { checkCaseLinks, checkCaseTravel, checkTypedPresent, questionsOf, solvedRequiredOf, toldBoonsOf } from './mysteryCaseLogic.js';
import { generateSphereLog } from '../shared/procgen/forwardSimulator.js';
import { DEFAULT_LOCATION_COST, DEFAULT_MANA_PER_ITEM, START_REGION_MOVE_COST } from '../shared/procgen/loopCostDefaults.js';
import { GOAL_ITEM } from '../procgenCore/goalItem.js';
import { allocateIdsBySortedName, namespaceNamed } from '../procgenCore/apIdNamespaces.js';
import {
    MYSTERY_CASE_REGION, goalIsMysteryQuestion, knowledgeItemNameOf, knowledgeLocationNameOf, mysterySolvedNameOf, predecessorsOf, resolvedBoostOf,
    resolvedSettingsOf, successorsOf,
} from './actionGraph.js';
import { buildActionModel, questionReady } from './actionModel.js';
import {
    DEFAULT_STATE_BUDGET, deriveActionLogic, describeWitness, combinationByName, logicItemNamesOf, minimalCombinations,
} from './actionSearch.js';

/** The substrate id every compiled region names. */
export const ACTION_NODES_SUBSTRATE_ID = 'action_nodes';
/** The game identity of a compiled world. */
export const ACTION_NODES_GAME = Object.freeze({
    gameName: 'Action Nodes',
    gameDirectory: 'action_nodes',
    worldClassName: 'ActionNodesWorld',
});
/** The per-world block's schema version (`action_nodes[p].schema_version`). */
export const ACTION_NODES_BLOCK_VERSION = 1;
/** The Loops queue verb that performs a node (⚖ user 2026-11-15, Q4). */
export const ACT_ACTION = 'act';
/** The `playable_payload.kind` of the region holding a mystery case's questions (AN-MYST-2): not a node kind. */
export const CASE_PAYLOAD_KIND = 'case';
/** The `event_kind` of a knowledge event location (AN-TIME-2): never auto-collected; the runtime collects it on perform. */
export const KNOWLEDGE_EVENT_KIND = 'substrate_state';
/** The `discovery_mode[p].bundle` a compiled world names (discovery/worldDiscoveryMode.js `ACTION_NODES_BUNDLE`). */
export const ACTION_NODES_DISCOVERY_BUNDLE = 'actionNodes';
/** The `procgen_metadata[p].driver` a compiled world records. */
export const ACTION_GRAPH_DRIVER = 'action-graph-compiler';

export const ACTION_COMPILE_REFUSALS = Object.freeze({
    CHECK_NEVER_EARNABLE: 'check-never-earnable',
    NODE_NEVER_REACHED: 'node-never-reached',
    GOAL_NOT_IN_LOGIC: 'goal-not-in-logic',
    FILL_FAILED: 'fill-failed',
});

export class ActionCompileError extends Error {
    constructor(code, message) {
        super(`[${code}] ${message}`);
        this.name = 'ActionCompileError';
        this.code = code;
    }
}

const MENU = 'Menu';
const exitNameOf = (from, to) => `${from} -> ${to}`;

/**
 * ⛓ TWO-WAY EDGES (AN-1b). Every node's exits, forward first (in `successorsOf` order), then its reverse exits back to
 * each predecessor (in `predecessorsOf` order). A reverse exit is ungated: the logic does not change meaning, because
 * every location and forward-exit rule is already the exact one-loop answer (the search assumes free movement), so a
 * region reachable through a reverse exit gains no location and no exit. The Region Graph merges an exit pair A→B +
 * B→A into ONE edge, so the graph still draws one edge per `after` edge.
 * @returns {{to: string, reverse: boolean}[]}
 */
export function nodeExitsOf(graph, id) {
    return [
        ...successorsOf(graph, id).map((to) => ({ to, reverse: false })),
        ...predecessorsOf(graph, id).map((to) => ({ to, reverse: true })),
    ];
}

/** A rule over the minimal combinations: Or of And(Has(item, n)…); an empty combination is True. */
function ruleOf(model, combos) {
    if (combos.some((c) => c.every((n) => n === 0))) return makeTrueRule();
    const names = logicItemNamesOf(model);
    return makeOrRule(combos.map((c) => makeAndRule(
        names.flatMap((name, i) => (c[i] > 0 ? [makeHasRule(name, c[i])] : [])),
    )));
}

const satisfies = (combos, held) => combos.some((c) => c.every((n, i) => n <= (held[i] ?? 0)));

/**
 * Close a held vector (boons, then knowledge) over the knowledge flags: a flag is held once some node that teaches
 * it is performable with what is held — its event location is in logic. Repeated to a fixed point, because a flag
 * may be what makes another flag's teacher performable. Mutates and returns `held`.
 */
export function closeKnowledge(model, logic, held) {
    const B = model.boons.length;
    for (let grew = true; grew;) {
        grew = false;
        // AN-MYST-4: a `requires.solved` flag is held once its question is solvable (its `Solved:` event is in logic).
        const solvable = (model.knowledge ?? []).some((f) => f.solves) ? questionsSolvableUnder(model, held) : null;
        (model.knowledge ?? []).forEach((flag, k) => {
            if (held[B + k]) return;
            if (flag.solves ? solvable.has(flag.solves)
                : flag.learners.some((l) => satisfies(logic.perform[l].map((w) => w.items), held))) { held[B + k] = 1; grew = true; }
        });
    }
    return held;
}

/** The mystery questions that are check slots of the fill: every one but the goal (AN-MYST-3). */
export const questionSlotsOf = (model) => (model.questions ?? []).filter((q) => !q.goal);

/**
 * The mystery questions solvable with a held vector (boon counts by boon index first): some way has every paper boon
 * held and every question it requires solvable, to a fixed point (AN-MYST-3 — the `Solved: <q>` events). Pure.
 * @returns {Set<string>} question ids
 */
export function questionsSolvableUnder(model, held) {
    const boonIx = new Map(model.boons.map((b, i) => [b.id, i]));
    const solved = new Set();
    for (let grew = true; grew;) {
        grew = false;
        for (const q of model.questions ?? []) {
            if (solved.has(q.id)) continue;
            if (q.ways.some((w) => w.boons.every((b) => (held[boonIx.get(b)] ?? 0) >= 1) && w.requires.every((r) => solved.has(r)))) {
                solved.add(q.id);
                grew = true;
            }
        }
    }
    return solved;
}

/**
 * How many times the assumed fill is tried before the compile is refused (`fill-failed`). The fill is one random
 * draw over the open checks at each step, so a graph with few checks open at the start can paint itself into a corner
 * on one draw and not on the next. Measured (AN-OMSI-1) on the omsi first-town test fixture (20 nodes, 18 checks, 5
 * open with no items): seeds 1–20, attempt 1 fills 6 and every seed fills by attempt 6; seeds 1–200, attempt 1 fills
 * 120, every seed fills, the worst needs 6 and the mean is 1.61. An attempt costs one fill, not a search (the logic is
 * derived once), so the default sits far past the worst measured. A graph whose first attempt fills (the example)
 * never draws another.
 */
export const DEFAULT_FILL_ATTEMPTS = 32;

/** The stream retries draw from is not the fill's own: mixed so it never replays attempt 1's draws. */
const FILL_RETRY_STREAM = 0x5bd1e995;

/**
 * The seed of each fill attempt. Attempt 1 is `seed` itself, so a world that fills first time is byte-identical to
 * one compiled before retries existed; attempts 2.. draw their seeds from a separate stream derived from `seed`.
 * @returns {number[]} `attempts` seeds
 */
export function fillAttemptSeeds(seed, attempts) {
    const stream = createRng((seed ^ FILL_RETRY_STREAM) | 0);
    const seeds = [seed];
    while (seeds.length < attempts) seeds.push(Math.floor(stream.next() * 0x100000000) | 0);
    return seeds;
}

/**
 * The assumed fill, tried up to `attempts` times (seeds from `fillAttemptSeeds`). Refused by name, with the number of
 * attempts made, when every attempt fails.
 * @returns {{placement: Map<number, number>, attempt: number, seed: number}}
 */
export function fillWithRetries(model, logic, pool, progression, seed, attempts = DEFAULT_FILL_ATTEMPTS) {
    let last = null;
    const seeds = fillAttemptSeeds(seed, attempts);
    for (let k = 0; k < seeds.length; k += 1) {
        try {
            return { placement: assumedFill(model, logic, pool, progression, seeds[k]), attempt: k + 1, seed: seeds[k] };
        } catch (e) {
            if (e?.code !== ACTION_COMPILE_REFUSALS.FILL_FAILED) throw e;
            last = e;
        }
    }
    throw new ActionCompileError(ACTION_COMPILE_REFUSALS.FILL_FAILED,
        `${seeds.length} fill attempt${seeds.length === 1 ? '' : 's'} failed; the last: ${last.message.replace(/^\[[^\]]*\] /, '')}`);
}

/**
 * The item pool, one entry per copy: every boon `count` times, then the filler boon to match the check count — the
 * check nodes and (AN-MYST-3) the mystery questions other than the goal.
 * @returns {number[]} boon indices
 */
export function itemPoolOf(model, graph) {
    const pool = model.boons.flatMap((b, i) => Array.from({ length: b.count }, () => i));
    const short = model.checkIndices.length + questionSlotsOf(model).length - pool.length;
    if (short > 0) {
        const filler = model.boons.findIndex((b) => b.id === graph.filler);
        for (let k = 0; k < short; k += 1) pool.push(filler);
    }
    return pool;
}

/**
 * The boon indices any derived rule names: the progression items. A knowledge dimension (index ≥ the boon count) is
 * an event item, never in the pool, and is not listed. `model` absent: every index (the old one-argument call).
 */
export function progressionOf(logic, model = null) {
    const progression = new Set();
    const B = model ? model.boons.length : Infinity;
    for (const rows of [...logic.perform.map((ws) => ws.map((w) => w.items)), ...logic.reach]) {
        for (const c of rows) c.forEach((n, i) => { if (n > 0 && i < B) progression.add(i); });
    }
    return progression;
}

/**
 * Assumed fill over the derived rules: each progression copy goes to an empty check that is in logic with every copy
 * not yet placed, plus whatever the placed copies then unlock; the rest go to the remaining checks. Seeded and
 * deterministic. AN-MYST-3: a mystery question other than the goal is a slot too, keyed by its LOCATION name, in
 * logic once it is solvable (`questionsSolvableUnder`); slots are the check nodes then the questions, so a world
 * without any draws exactly as before.
 * @returns {Map<number|string, number>} check node index (or question location name) → boon index
 */
export function assumedFill(model, logic, pool, progression, seed) {
    const rng = createRng(seed);
    const questionByLocation = new Map(questionSlotsOf(model).map((q) => [q.location, q]));
    const checks = [...model.checkIndices, ...questionByLocation.keys()];
    const inLogic = (c, held, solvable) => (typeof c === 'number'
        ? satisfies(logic.perform[c].map((w) => w.items), held) : solvable.has(questionByLocation.get(c).id));
    const placed = new Map();
    const prog = rng.shuffle(pool.filter((b) => progression.has(b)));
    const rest = pool.filter((b) => !progression.has(b));
    const vectorOf = (copies) => {
        const v = [...model.boons.map(() => 0), ...(model.knowledge ?? []).map(() => 0)];
        for (const b of copies) v[b] += 1;
        return v;
    };
    while (prog.length) {
        const item = prog.pop();
        const held = closeKnowledge(model, logic, vectorOf(prog));
        let grew = true;
        const collected = new Set();
        while (grew) {
            grew = false;
            const solvable = questionByLocation.size ? questionsSolvableUnder(model, held) : null;
            for (const [loc, b] of placed) {
                if (collected.has(loc) || !inLogic(loc, held, solvable)) continue;
                collected.add(loc);
                held[b] += 1;
                grew = true;
            }
            if (grew) closeKnowledge(model, logic, held);
        }
        const solvableNow = questionByLocation.size ? questionsSolvableUnder(model, held) : null;
        const open = checks.filter((c) => !placed.has(c) && inLogic(c, held, solvableNow));
        if (!open.length) {
            throw new ActionCompileError(ACTION_COMPILE_REFUSALS.FILL_FAILED,
                `no check in logic can hold '${model.boons[item].name}'`);
        }
        placed.set(open[Math.floor(rng.next() * open.length)], item);
    }
    const empty = rng.shuffle(checks.filter((c) => !placed.has(c)));
    rest.forEach((b, k) => placed.set(empty[k], b));
    return placed;
}

/** The payload kind of an exit node (AN-EXITS-1): a move, never a check. */
export const EXIT_PAYLOAD_KIND = 'exit';

/**
 * An exit node's `playable_payload` (AN-EXITS-1): its id (`go_<from>_<to>`), name (the label), kind `exit`, price
 * (`time` = its cost), the regions it leaves and enters (`from` / `to`, with `region` / `region_name` = the one it
 * leaves, so the Region Graph draws it in that box), and its one way back to the start node.
 */
function exitPayloadOf(model, x, { exitId, exitName }) {
    const from = model.regions[x.from];
    const to = model.regions[x.to];
    return {
        node_id: x.id,
        name: x.label,
        kind: EXIT_PAYLOAD_KIND,
        time: x.cost,
        // Not a node: the node fields every payload declares, empty (as the `case` payload's).
        limit: 1,
        requires: { stats: {}, resources: {} },
        results: { stats: {}, resources: {}, mana: 0 },
        after: [],
        from: from.id,
        to: to.id,
        to_name: to.name,
        region: from.id,
        region_name: from.name,
        exits: [{ exit_id: exitId, exitName, targetRegion: exitId, reverse: true }],
    };
}

/** The node entry with names resolved — the `playable_payload` the runtime reads. */
function payloadOf(graph, model, id, { locationName, exits }) {
    const n = graph.nodes[id];
    const named = (amounts, table) => Object.fromEntries(Object.entries(amounts ?? {}).map(([k, v]) => [k, { name: table[k].name, amount: v }]));
    const payload = {
        node_id: id,
        name: n.name,
        kind: n.kind,
        time: n.time,
        limit: n.limit,
        requires: {
            stats: named(n.requires?.stats, graph.stats),
            resources: named(n.requires?.resources, graph.resources),
        },
        results: {
            stats: named(n.results?.stats, graph.stats),
            resources: named(n.results?.resources, graph.resources),
            mana: n.results?.mana ?? 0,
        },
        after: (n.after ?? []).map((set) => [...set]),
        exits,
    };
    // AN-TIME-1: each written only when the node has it, so a graph without windows or knowledge compiles to exactly
    // the bytes it did before.
    if (n.window) payload.window = { ...n.window };
    // AN-EFFECTS-1: written only when the node shuts others, so a graph without `shuts` compiles to the same bytes.
    if (n.shuts) payload.shuts = [...n.shuts];
    if (n.requires?.knowledge) {
        payload.requires.knowledge = Object.fromEntries(n.requires.knowledge.map((k) => [k, { name: graph.knowledge[k].name }]));
    }
    // AN-MYST-4: the questions this node waits on, by id, each with its location's name (the runtime's flag).
    if (n.requires?.solved) {
        payload.requires.solved = Object.fromEntries(n.requires.solved.map((q) => [q, { name: graph.mystery.questions[q].name }]));
    }
    if (n.results?.learns) {
        payload.results.learns = Object.fromEntries(n.results.learns.map((k) => [k, { name: graph.knowledge[k].name }]));
    }
    if (locationName) payload.location = locationName;
    if (n.position) payload.position = { ...n.position };
    // AN-REGIONS-1: only in a graph with regions (byte identity for every other graph): the node's region, and its
    // name, which the registry entry's `compositeMap.displayRegionOf` folds the node under (the box's label). The
    // start, which no visit needs to reach, stands in `travel.start` for the display.
    if (graph.regions && graph.travel) {
        const region = n.region ?? (n.kind === 'start' ? graph.travel.start : undefined);
        if (region !== undefined) {
            payload.region = region;
            payload.region_name = graph.regions[region].name;
        }
    }
    return payload;
}

/**
 * Compile a graph.
 * @param {object} graph - an `action-graph` document
 * @param {object} [opts]
 * @param {number} [opts.playerId=1]
 * @param {number} [opts.seed=1]
 * @param {number} [opts.fillAttempts=DEFAULT_FILL_ATTEMPTS] - fill attempts before `fill-failed` (`fillAttemptSeeds`)
 * @param {number} [opts.budget] - the one-loop state budget
 * @param {string} [opts.graphPath] - where the graph lives, recorded in `procgen_metadata[p]`
 * @param {{goal: string, questions: Array}|null} [opts.caseLogic] - the linked mystery case's logic
 *   (`mysteryCaseLogic.js` `caseLogicOf` of its export); required when the graph's goal is a mystery question
 * @param {{day: number, clock: string[], visits: string[]}|null} [opts.casePresent] - AN-REC-1: the case's typed present
 *   (`mysteryCaseLogic.js` `presentOf` of its export); checked when the graph says `mystery.present`
 * @param {{kind: string, told: object}|null} [opts.caseBox] - AN-HOURS-1: what the case's box keeps back
 * @param {object|null} [opts.caseTravel] - AN-REGIONS-1: the export's regions in the graph's terms (`caseTravelOf`),
 *   for a typed graph; held by `checkCaseTravel`
 * @param {{links: object, visits: object}|null} [opts.caseLinks] - AN-EFFECTS-1: the export's order mapped (`visitLinksOf`)
 *   and the export, for a typed graph whose case has effects or shuts; null = nothing to hold the graph to
 *   (`mysteryCaseLogic.js` `boxOf` of its export); carried into `action_nodes[p].mystery.box` for a typed graph
 * @param {string[]|null} [opts.exists] - the content packs the graph is the resolved structure of (`frontend/packs/`
 *   ids). Given, `provenance[p]` records these pack ids and NOT the graph's own `provenance` block: a world looks its
 *   sources up through its packs (Z.7; AN-1b). Absent, the graph's block travels with the world (a graph no pack holds).
 * @returns {{rules: object, report: object}}
 */
export function compileActionGraph(graph, {
    playerId = 1, seed = 1, budget = DEFAULT_STATE_BUDGET, graphPath = null, exists = null,
    fillAttempts = DEFAULT_FILL_ATTEMPTS, caseLogic = null, casePresent = null, caseBox = null, caseLinks = null,
    caseTravel = null,
} = {}) {
    // AN-REC-1: a typed present is held to the export before anything else (refused by name when they do not fit).
    const presentDay = graph.mystery?.present === true ? checkTypedPresent(graph, casePresent) : null;
    // AN-EFFECTS-1: a typed graph is held to its export's effects and shuts (`visitLinksOf`; null = none to hold).
    if (presentDay != null) checkCaseLinks(graph, caseLinks?.links ?? null, caseLinks?.visits ?? null);
    // AN-REGIONS-1: and to its export's regions and travel (`caseTravelOf`; null with no regions on either side).
    if (presentDay != null) checkCaseTravel(graph, caseTravel);
    // AN-HOURS-1: a learnt box, in the graph's boons (display only; refused by name when it does not fit).
    const box = presentDay != null ? toldBoonsOf(graph, caseBox) : null;
    // AN-MYST-2: the case's questions with their logic, mapped to boons (refused by name when they do not fit).
    const questions = goalIsMysteryQuestion(graph) ? questionsOf(graph, caseLogic) : null;
    const model = buildActionModel(graph, { questions });
    const logic = deriveActionLogic(model, { budget });
    const p = String(playerId);
    const settings = resolvedSettingsOf(graph);

    // A6 (1): every check and the goal is earnable under some items; every node is reachable under some items.
    model.nodes.forEach((node, i) => {
        if (i === model.startIndex) return;
        if ((node.kind === 'check' || node.kind === 'goal') && logic.perform[i].length === 0) {
            throw new ActionCompileError(ACTION_COMPILE_REFUSALS.CHECK_NEVER_EARNABLE,
                `'${node.name}' cannot be performed in any one loop with any items`);
        }
        if (logic.reach[i].length === 0) {
            throw new ActionCompileError(ACTION_COMPILE_REFUSALS.NODE_NEVER_REACHED,
                `'${node.name}' is not reached in any one loop with any items`);
        }
    });

    const progression = progressionOf(logic, model);
    // A paper a question needs is progression too, though no node may need it.
    const boonIx = new Map(model.boons.map((b, i) => [b.id, i]));
    for (const q of model.questions) for (const w of q.ways) for (const b of w.boons) progression.add(boonIx.get(b));
    const pool = itemPoolOf(model, graph);
    const fill = fillWithRetries(model, logic, pool, progression, seed, fillAttempts);
    const placement = fill.placement;

    const ns = namespaceNamed('action-nodes');
    const goalNode = model.goalIndex >= 0 ? model.nodes[model.goalIndex] : null;
    // The goal's location: the goal node's, or (AN-MYST-2) the goal question's.
    const goalName = goalNode ? goalNode.name : model.questions[model.goalQuestion].location;
    const locationIds = allocateIdsBySortedName([
        ...model.checkIndices.map((i) => model.nodes[i].name), ...(goalNode ? [goalNode.name] : []),
        ...model.questions.map((q) => q.location),
    ], ns.locationBase);
    const itemIds = allocateIdsBySortedName([...model.boons.map((b) => b.name), GOAL_ITEM], ns.itemBase);

    const rules = makeRulesJsonScaffold({ ...ACTION_NODES_GAME, seed, playerName: 'Player1', startRegions: [MENU] });
    if (p !== '1') {
        for (const key of ['regions', 'start_regions', 'items', 'item_groups', 'itempool_counts', 'world', 'game_info',
            'canonical_placements', 'progression_mapping', 'starting_items']) {
            rules[key] = { [p]: rules[key]['1'] };
        }
        rules.player_names = { [p]: 'Player1' };
    }
    rules.world[p].world_directory = ACTION_NODES_GAME.gameDirectory;
    // The mystery page's bridge (AN-MYST-1): only a graph that declares a mystery link carries it.
    if (graph.mystery) rules.world[p].slot_data = { mystery: mysterySlotDataOf(graph) };
    rules.game_info[p] = { completion_condition: { type: 'item_check', item: GOAL_ITEM } };
    // ⛓ The world LISTS its back-exits (the reverse exits below), so it states that none may be assumed. `true` would
    // let consumers construct a back-exit for every listed exit — `start -> Menu` included, which does not exist (the
    // Regions panel would show the Menu entrance as two-way and the pathfinder would route through it). Absent would
    // leave it to auto-detection. The reverse exits themselves are the mechanism, not this flag.
    rules.exporter = { [p]: { assume_bidirectional_exits: false } };

    const menuExits = [makeExit(exitNameOf(MENU, graph.start), graph.start, makeTrueRule())];
    if (model.questions.length) menuExits.push(makeExit(exitNameOf(MENU, MYSTERY_CASE_REGION), MYSTERY_CASE_REGION, makeTrueRule()));
    const regions = { [MENU]: makeRegion(MENU, menuExits, []) };
    const sidecars = {};
    const performRules = {};
    // AN-EXITS-1: each region exit is an exit NODE — an Archipelago region with no location, joined to the start node
    // both ways by True (moving to it is free, as between any nodes; taking it is the `act` there, priced its cost).
    const exitNodes = model.regioned ? model.exits : [];
    model.nodes.forEach((node, i) => {
        const id = node.id;
        const edges = [...nodeExitsOf(graph, id), ...(i === model.startIndex ? exitNodes.map((x) => ({ to: x.id, reverse: false, free: true })) : [])];
        const exitsOut = edges.map(({ to, reverse, free }) => makeExit(exitNameOf(id, to), to,
            reverse || free ? makeTrueRule() : ruleOf(model, logic.reach[model.nodeIx.get(to)])));
        const locations = [];
        let locationName = null;
        if (node.kind === 'check' || node.kind === 'goal') {
            locationName = node.name;
            const rule = ruleOf(model, logic.perform[i].map((w) => w.items));
            performRules[node.name] = rule;
            const loc = makeLocation(node.name, locationIds.get(node.name), rule);
            if (node.kind === 'goal') {
                loc.item = { name: GOAL_ITEM, player: Number(p), advancement: true, type: 'progression' };
                loc.locked = true;
            } else {
                const b = model.boons[placement.get(i)];
                const adv = progression.has(placement.get(i));
                loc.item = { name: b.name, player: Number(p), advancement: adv, type: adv ? 'progression' : 'useful' };
            }
            locations.push(loc);
        }
        // Knowledge: one event location per flag this node teaches, in the flag's table order.
        for (const k of [...node.learns].sort((a, b) => a - b)) {
            const flag = model.knowledge[k];
            const ev = makeLocation(knowledgeLocationNameOf(node.name, flag.name), null, ruleOf(model, logic.perform[i].map((w) => w.items)));
            ev.item = { name: knowledgeItemNameOf(flag.name), player: Number(p), advancement: true, type: 'None' };
            ev.locked = true;
            ev.event = true;
            // AN-TIME-2: learned by PERFORMING the node, so the state manager must not collect it on reach
            // (stateManager/core/eventKinds.js); the runtime collects it on the action.
            ev.event_kind = KNOWLEDGE_EVENT_KIND;
            locations.push(ev);
        }
        regions[id] = makeRegion(id, exitsOut, locations);
        sidecars[id] = {
            substrate: ACTION_NODES_SUBSTRATE_ID,
            render_hint: ACTION_NODES_SUBSTRATE_ID,
            playable_payload: payloadOf(graph, model, id, {
                locationName,
                exits: exitsOut.map((e, k) => ({
                    exit_id: e.connected_region, exitName: e.name, targetRegion: e.connected_region,
                    ...(edges[k].reverse ? { reverse: true } : {}),
                })),
            }),
        };
    });
    for (const x of exitNodes) {
        const start = graph.start;
        const back = makeExit(exitNameOf(x.id, start), start, makeTrueRule());
        regions[x.id] = makeRegion(x.id, [back], []);
        sidecars[x.id] = {
            substrate: ACTION_NODES_SUBSTRATE_ID,
            render_hint: ACTION_NODES_SUBSTRATE_ID,
            playable_payload: exitPayloadOf(model, x, { exitId: back.connected_region, exitName: back.name }),
        };
    }
    if (model.questions.length) {
        const { region, sidecar } = caseRegionOf(graph, model, { p, locationIds, placement, progression });
        regions[MYSTERY_CASE_REGION] = region;
        sidecars[MYSTERY_CASE_REGION] = sidecar;
    }
    rules.regions[p] = regions;

    // Items table and pool.
    const itemsTable = {};
    const poolCounts = {};
    for (const b of pool) poolCounts[model.boons[b].name] = (poolCounts[model.boons[b].name] ?? 0) + 1;
    model.boons.forEach((b, i) => {
        if (!poolCounts[b.name]) return;
        itemsTable[b.name] = {
            name: b.name, id: itemIds.get(b.name), groups: [],
            classification: progression.has(i) ? 'progression' : (b.id === graph.filler ? 'filler' : 'useful'),
            type: null, max_count: poolCounts[b.name],
        };
    });
    itemsTable[GOAL_ITEM] = { name: GOAL_ITEM, id: itemIds.get(GOAL_ITEM), groups: [], classification: 'progression', type: null, max_count: 1 };
    // Knowledge event items (no AP id, the shape every world's events have): one copy per teaching node.
    const eventCounts = {};
    for (const flag of model.knowledge) {
        if (!flag.learners.length) continue;
        const name = knowledgeItemNameOf(flag.name);
        itemsTable[name] = { name, id: null, groups: ['Event'], classification: 'progression', event: true, type: 'Event', max_count: flag.learners.length };
        eventCounts[name] = flag.learners.length;
    }
    // AN-MYST-3: one "Solved: <question>" event item per question another one requires.
    for (const name of solvedEventNamesOf(model)) {
        itemsTable[name] = { name, id: null, groups: ['Event'], classification: 'progression', event: true, type: 'Event', max_count: 1 };
        eventCounts[name] = 1;
    }
    rules.items[p] = itemsTable;
    rules.itempool_counts[p] = { ...poolCounts, [GOAL_ITEM]: 1, ...eventCounts };
    rules.preset_sidecars = { [p]: sidecars };

    // The per-world block the runtime reads (design §1, "Per world").
    rules.action_nodes = { [p]: actionNodesBlockOf(graph, model, { presentDay, box }) };

    // The sphere log over the derived rules, and A6 (2): it must reach the goal.
    const sphereLog = generateSphereLog(rules, { playerId: Number(p), metadata: { seed, seed_name: rules.seed_name } });
    const reachedGoal = sphereLog.some((e) => e.player_data?.[p]?.sphere_locations?.includes(goalName));
    if (!reachedGoal) {
        throw new ActionCompileError(ACTION_COMPILE_REFUSALS.GOAL_NOT_IN_LOGIC,
            `the sphere log over the derived rules never reaches '${goalName}'`);
    }
    rules.sphere_log = sphereLog;

    const report = proofReportOf(graph, model, logic, sphereLog, { p, placement, progression, budget, fill });
    rules.procgen_metadata = {
        [p]: {
            driver: ACTION_GRAPH_DRIVER,
            graph_id: graph.graph_id,
            ...(graphPath ? { graph_path: graphPath } : {}),
            region_count: Object.keys(regions).length,
            action_logic: report,
        },
    };
    rules.provenance = {
        [p]: {
            generator: 'frontend/modules/actionNodes/actionGraphCompiler.js',
            graph_id: graph.graph_id,
            ...(Array.isArray(exists) && exists.length ? { exists: [...exists] } : { graph_provenance: graph.provenance }),
        },
    };
    rules.loop_costs = { [p]: loopCostsOf(graph, model, settings) };
    // ⚖ the maintainer 2026-11-16T19:59:48Z (discovery): the world's own discovery policy, in and out of Loop mode — the
    // discovery module's `actionNodes` bundle (worldDiscoveryMode.js). Per world: no other world sees it.
    rules.discovery_mode = { [p]: { enabled: true, bundle: ACTION_NODES_DISCOVERY_BUNDLE } };
    return { rules, report };
}

/**
 * The question rule of a way list: Or over the ways of And(Has(<item>)…) — the way's papers and its required
 * questions' `Solved: <q>` events — a way that needs nothing being True. The papers keep the order (boon id) they
 * always had, so a world without `requires` compiles to the bytes it had.
 */
function questionRuleOf(model, q) {
    const nameOf = new Map(model.boons.map((b) => [b.id, b.name]));
    const locationOf = new Map((model.questions ?? []).map((x) => [x.id, x.location]));
    if (q.ways.some((w) => w.boons.length === 0 && w.requires.length === 0)) return makeTrueRule();
    return makeOrRule(q.ways.map((w) => makeAndRule([
        ...[...w.boons].sort().map((b) => makeHasRule(nameOf.get(b), 1)),
        ...[...w.requires].sort().map((r) => makeHasRule(mysterySolvedNameOf(locationOf.get(r)), 1)),
    ])));
}

/**
 * The questions that get a `Solved: <q>` event: every one another question requires (AN-MYST-3) or a node's
 * `requires.solved` names (AN-MYST-4).
 * @returns {Set<string>} question ids
 */
export function solvedEventQuestionsOf(model) {
    return new Set([...solvedRequiredOf(model.questions), ...(model.knowledge ?? []).flatMap((f) => (f.solves ? [f.solves] : []))]);
}

/** Every EVENT item a compiled world has (`Knows:` per taught flag, then `Solved:`): each gets a mana-0 `boosts` row. */
function eventItemNamesOf(model) {
    return [...model.knowledge.filter((f) => f.learners.length).map((f) => knowledgeItemNameOf(f.name)), ...solvedEventNamesOf(model)];
}

/** The `Solved: <question>` event names of a model, in question order: one per question `solvedEventQuestionsOf` names. */
function solvedEventNamesOf(model) {
    const required = solvedEventQuestionsOf(model);
    return (model.questions ?? []).filter((q) => required.has(q.id)).map((q) => mysterySolvedNameOf(q.location));
}

/**
 * ⛓ THE CASE REGION (AN-MYST-2). The region holding the mystery case's question locations, with its sidecar: an
 * `action_nodes` payload of kind `case` (not a node: the runtime, the model and the node card skip it), carrying the
 * story and each question's location, whether it is the goal, and its ways as ITEM names. Being an `action_nodes`
 * region keeps the world one substrate's, so the Playback Bot still hands the loop to ActionNodes' own plan
 * (`playbackBot/substrateLoopPlanner.js`).
 */
function caseRegionOf(graph, model, { p, locationIds, placement, progression }) {
    const nameOf = new Map(model.boons.map((b) => [b.id, b.name]));
    const required = solvedEventQuestionsOf(model);
    const locations = model.questions.flatMap((q) => {
        const rule = questionRuleOf(model, q);
        const loc = makeLocation(q.location, locationIds.get(q.location), rule);
        if (q.goal) {
            // The goal question holds Victory.
            loc.item = { name: GOAL_ITEM, player: Number(p), advancement: true, type: 'progression' };
            loc.locked = true;
        } else {
            // AN-MYST-3: any other question is a real check, holding what the fill placed there.
            const b = placement.get(q.location);
            const adv = progression.has(b);
            loc.item = { name: model.boons[b].name, player: Number(p), advancement: adv, type: adv ? 'progression' : 'useful' };
        }
        if (!required.has(q.id)) return [loc];
        // AN-MYST-3: the question's "Solved" event, under the SAME rule; auto-collected (no event_kind), so another
        // question's `requires` can test it with a plain Has. Copied from the knowledge events' shape (no AP id,
        // locked), but NOT their `substrate_state` kind: nothing performs a question, its rule is all there is.
        const name = mysterySolvedNameOf(q.location);
        const ev = makeLocation(name, null, rule);
        ev.item = { name, player: Number(p), advancement: true, type: 'None' };
        ev.locked = true;
        ev.event = true;
        return [loc, ev];
    });
    const payload = {
        node_id: MYSTERY_CASE_REGION,
        name: MYSTERY_CASE_REGION,
        kind: CASE_PAYLOAD_KIND,
        time: 0,
        limit: 1,
        requires: { stats: {}, resources: {} },
        results: { stats: {}, resources: {}, mana: 0 },
        after: [],
        story: graph.mystery.story,
        questions: model.questions.map((q) => ({
            question: q.id,
            location: q.location,
            goal: q.goal,
            ways: q.ways.map((w) => ({ items: [...w.boons].map((b) => nameOf.get(b)).sort(), requires: [...w.requires] })),
            ...(required.has(q.id) ? { solved_event: mysterySolvedNameOf(q.location) } : {}),
        })),
        exits: [],
    };
    return {
        region: makeRegion(MYSTERY_CASE_REGION, [], locations),
        sidecar: { substrate: ACTION_NODES_SUBSTRATE_ID, render_hint: ACTION_NODES_SUBSTRATE_ID, playable_payload: payload },
    };
}

/**
 * `slot_data.mystery` for a graph with a mystery link (actionGraph.js `validateMysteryLink`): the case's own story,
 * version and case directory, its goal question, each question's location name mapped to its id (AN-MYST-2: the
 * page's `questionSolved` is the check of that location, `reportedByGame`), and each paper boon's item name mapped to
 * the case's paper id. The mystery host (mysteryArchipelago) reads it: the page is framed for the case, the papers
 * held are the received items by `items`, and a page of another version is refused.
 */
export function mysterySlotDataOf(graph) {
    const m = graph.mystery;
    const items = {};
    for (const [boonId, paperId] of Object.entries(m.papers)) items[graph.boons[boonId].name] = paperId;
    return {
        story: m.story,
        version: m.version,
        case: m.case,
        goal: m.goal,
        locations: Object.fromEntries(Object.entries(m.questions).map(([id, q]) => [q.name, id])),
        items,
    };
}

/**
 * `action_nodes[p]`: what the runtime needs that the per-region payloads do not say.
 *
 * ⛓ `boosts` is keyed by Archipelago ITEM NAME and every row states its `mana` (the per-item starting-mana boost,
 * default `DEFAULT_MANA_PER_ITEM`). `mana_per_item_default` is that default, written so the runtime never needs a
 * second copy: an item with no row gets it. While an ActionNodes world is loaded the runtime (slice 2) takes each
 * received item's mana from this table INSTEAD OF the global flat `gameState.manaPerItem` term, so with every row at
 * the default the two agree exactly.
 *
 * ⛓ EVERY ITEM HAS A ROW but the goal item (AN-REC-3, an AN-MYST-3 defect fixed): the EVENT items (`Knows: <flag>`,
 * AN-TIME-2; `Solved: <question>`, AN-MYST-3) once had none, so each took the default and added 10 to every later
 * loop's pool — a 4-hour day became 14, then 24, and the bot made visits past the end of a typed day. Each now has a
 * row of mana 0 (its `boon_id` is its item name, the id the runtime gives a row anyway). The goal item has no row
 * (so no Resources-panel row): the runtime's per-item mana table (`perItemManaTableOf`) gives it 0 (AN-GOALMANA-1,
 * ⚖ the maintainer 2026-12-08), because the world can be won while visits remain. `actionEventMana.test.js` holds both for
 * every committed world.
 */
export function actionNodesBlockOf(graph, model = buildActionModel(graph), { presentDay = null, box = null } = {}) {
    const boosts = {};
    for (const b of model.boons) {
        const r = resolvedBoostOf(graph.boons[b.id]);
        boosts[b.name] = { boon_id: b.id, stats: r.stats, resources: r.resources, mana: r.mana };
    }
    // An event item (`Knows:`, `Solved:`) gives nothing: its row says so, mana 0 (AN-REC-3; see above).
    for (const name of eventItemNamesOf(model)) boosts[name] = { boon_id: name, stats: {}, resources: {}, mana: 0 };
    return {
        schema_version: ACTION_NODES_BLOCK_VERSION,
        graph_id: graph.graph_id,
        name: graph.name,
        loop: { mana: graph.loop.mana },
        stats: Object.fromEntries(Object.entries(graph.stats).map(([k, v]) => [k, { name: v.name }])),
        resources: Object.fromEntries(Object.entries(graph.resources).map(([k, v]) => [k, { name: v.name }])),
        boosts,
        mana_per_item_default: DEFAULT_MANA_PER_ITEM,
        start: graph.start,
        // The region of the goal: the goal node's id, or (AN-MYST-2) the Case region, whose payload names the goal
        // question. Nothing reads it as a node (the runtime's goal is `goalIndex` / `goalQuestion`).
        goal: model.goalIndex >= 0 ? model.nodes[model.goalIndex].id : MYSTERY_CASE_REGION,
        action: ACT_ACTION,
        settings: resolvedSettingsOf(graph),
        // AN-TIME-1: only when the graph has them (byte identity for every older graph).
        ...(graph.clock ? { clock: { ...graph.clock } } : {}),
        // AN-TIME-2: the pool's display name, only when the graph names one.
        ...(graph.pool ? { pool: { ...graph.pool } } : {}),
        // AN-REGIONS-1: only when the graph declares regions (byte identity for every other graph).
        ...(graph.regions && graph.travel ? {
            regions: Object.fromEntries(Object.entries(graph.regions).map(([k, v]) => [k, { name: v.name }])),
            travel: { start: graph.travel.start, exits: graph.travel.exits.map((x) => ({ ...x })) },
        } : {}),
        ...(graph.knowledge ? { knowledge: Object.fromEntries(Object.entries(graph.knowledge).map(([k, v]) => [k, { name: v.name, item: knowledgeItemNameOf(v.name) }])) } : {}),
        // AN-REC-1: only for a case with a typed present (the runtime keeps every loop's visits and gives `record`).
        // AN-HOURS-1: and, only for a case whose box tells what was learnt, which paper (boon) tells each node's window
        // and `after` (`toldBoonsOf`; knownHours.js). DISPLAY data: no rule, region or placement reads it.
        ...(presentDay != null ? { mystery: { present: { day: presentDay }, ...(box ? { box } : {}) } } : {}),
    };
}

/** `loop_costs[p]`: the AUTHORED costs. Every node moves for 0 (A10) and acts for its `time`. */
function loopCostsOf(graph, model, settings) {
    const regions = { [MENU]: { moveCost: START_REGION_MOVE_COST, xpEffect: settings.xpEffect } };
    for (const node of model.nodes) {
        regions[node.id] = {
            moveCost: 0,
            xpEffect: settings.xpEffect,
            xpGainScale: settings.xpGainScale,
            actions: { [ACT_ACTION]: node.time },
        };
    }
    // AN-EXITS-1: an exit node is entered for free; its `act` is the move, priced its cost.
    for (const x of model.regioned ? model.exits : []) {
        regions[x.id] = { moveCost: 0, xpEffect: settings.xpEffect, xpGainScale: settings.xpGainScale, actions: { [ACT_ACTION]: x.cost } };
    }
    // AN-MYST-2: the Case region is entered for free and has no action (its checks are the page's).
    if (model.questions?.length) regions[MYSTERY_CASE_REGION] = { moveCost: 0, xpEffect: settings.xpEffect, xpGainScale: settings.xpGainScale };
    return {
        version: '1.0',
        generatedFrom: `action-graph:${graph.graph_id}`,
        regions,
        locations: {},
        defaultRegionCost: 0,
        defaultLocationCost: DEFAULT_LOCATION_COST,
        defaultRegionXpEffect: settings.xpEffect,
    };
}

/** The logic and A6 report recorded in `procgen_metadata[p].action_logic`. */
function proofReportOf(graph, model, logic, sphereLog, { p, placement, progression, budget, fill }) {
    const ruleText = (combos) => (combos.some((c) => c.every((n) => n === 0)) ? 'True'
        : combos.map((c) => Object.entries(combinationByName(model, c)).map(([k, n]) => (n > 1 ? `Has(${k}, ${n})` : `Has(${k})`)).join(' & ')).join(' | '));
    const targets = {};
    model.nodes.forEach((node, i) => {
        if (node.kind !== 'check' && node.kind !== 'goal') return;
        targets[node.name] = {
            node: node.id,
            kind: node.kind,
            rule: ruleText(logic.perform[i].map((w) => w.items)),
            witnesses: logic.perform[i].map((w) => describeWitness(model, w)),
        };
    });
    // AN-MYST-2: each mystery question, checked by the page's solve; its rule is the case's own logic.
    // AN-MYST-3: a way's required questions read as their `Solved: <q>` events; a question other than the goal holds
    // a pool item (`placements`), and a required one names its event.
    const nameOf = new Map(model.boons.map((b) => [b.id, b.name]));
    const locationOf = new Map(model.questions.map((q) => [q.id, q.location]));
    const required = solvedEventQuestionsOf(model);
    for (const q of model.questions) {
        targets[q.location] = {
            question: q.id,
            kind: q.goal ? 'goal' : 'question',
            rule: q.ways.map((w) => [
                ...w.boons.map((b) => `Has(${nameOf.get(b)})`).sort(),
                ...w.requires.map((r) => `Has(${mysterySolvedNameOf(locationOf.get(r))})`).sort(),
            ].join(' & ') || 'True').join(' | '),
            checked_by: 'the mystery page (mystery:questionSolved)',
            ...(required.has(q.id) ? { solved_event: mysterySolvedNameOf(q.location) } : {}),
        };
    }
    const exits = {};
    for (const id of model.nodeIds) {
        for (const from of predecessorsOf(graph, id)) exits[exitNameOf(from, id)] = ruleText(logic.reach[model.nodeIx.get(id)]);
    }
    // Per sphere: which checks are open at once (A5's aim, reported, not enforced). Walked over the derived logic
    // itself, every location counted — the embedded sphere log lists only ADVANCEMENT pickups, so a check holding a
    // useful item would be missing from it.
    const spheres = [];
    {
        const held = [...model.boons.map(() => 0), ...model.knowledge.map(() => 0)];
        const done = new Set();
        const targetsOf = [...model.checkIndices, ...(model.goalIndex >= 0 ? [model.goalIndex] : [])];
        // A question is open once some way's papers are held (AN-MYST-2).
        const doneQ = new Set();
        const heldIds = () => Object.fromEntries(model.boons.map((b, i) => [b.id, held[i]]));
        for (;;) {
            closeKnowledge(model, logic, held);
            const open = targetsOf.filter((i) => !done.has(i) && satisfies(logic.perform[i].map((w) => w.items), held));
            const openQ = model.questions.filter((q) => !doneQ.has(q.id) && questionReady(q, heldIds(), doneQ));
            if (!open.length && !openQ.length) break;
            for (const q of openQ) doneQ.add(q.id);
            spheres.push({
                sphere: spheres.length, open_at_once: open.length + openQ.length,
                checks: [...open.map((i) => model.nodes[i].name), ...openQ.map((q) => q.location)],
            });
            for (const i of open) {
                done.add(i);
                if (placement.has(i)) held[placement.get(i)] += 1;
            }
            for (const q of openQ) if (placement.has(q.location)) held[placement.get(q.location)] += 1;
        }
    }
    const advancementPicks = sphereLog.filter((e) => e.type === 'state_update')
        .flatMap((e) => e.player_data?.[p]?.sphere_locations ?? []);
    return {
        search: {
            item_combinations: logic.combinations,
            max_states_per_combination: logic.maxStatesPerCombination,
            state_budget: budget,
        },
        targets,
        exits,
        placements: Object.fromEntries([...placement].map(([c, b]) => [typeof c === 'number' ? model.nodes[c].name : c, model.boons[b].name])),
        // Only when a retry was needed: a world that filled first time keeps the bytes it had before retries existed.
        ...(fill.attempt > 1 ? { fill: { attempt: fill.attempt, seed: fill.seed } } : {}),
        progression_items: [...progression].map((i) => model.boons[i].name).sort(),
        ...(model.knowledge.some((f) => !f.solves) ? {
            knowledge: Object.fromEntries(model.knowledge.filter((f) => !f.solves).map((flag) => [knowledgeItemNameOf(flag.name), {
                learners: flag.learners.map((l) => model.nodes[l].id),
                rule: ruleText(minimalCombinations(flag.learners.flatMap((l) => logic.perform[l].map((w) => w.items))
                    .sort((a, b) => a.reduce((x, n) => x + n, 0) - b.reduce((x, n) => x + n, 0)))),
            }])),
        } : {}),
        a6: {
            every_check_earnable: true,
            sphere_log_reaches_goal: true,
            sphere_log_advancement_picks: advancementPicks,
            spheres,
            statement: 'A check is in logic exactly when a one-loop plan earns it with the items held; the fill places an '
                + 'unchecked in-logic check whenever the game is not waiting on another world, so every loop not waiting '
                + 'can earn one.',
        },
    };
}

/**
 * The fill of a compiled world, read back from its locations: check node id (or, AN-MYST-3, a mystery question's
 * location name) → boon id. What the headless bot plays
 * against, so it plays the document's own placements and never a second fill.
 */
export function placementsFromRules(rules, model, playerId = '1') {
    const p = String(playerId);
    const boonByName = new Map(model.boons.map((b) => [b.name, b.id]));
    const out = {};
    for (const id of model.nodeIds) {
        for (const loc of rules.regions?.[p]?.[id]?.locations ?? []) {
            const item = typeof loc.item === 'string' ? loc.item : loc.item?.name;
            if (boonByName.has(item)) out[id] = boonByName.get(item);
        }
    }
    // AN-MYST-3: a mystery question other than the goal holds a pool item too, keyed by its LOCATION name.
    for (const q of model.questions ?? []) {
        for (const loc of rules.regions?.[p]?.[MYSTERY_CASE_REGION]?.locations ?? []) {
            if (loc.name !== q.location) continue;
            const item = typeof loc.item === 'string' ? loc.item : loc.item?.name;
            if (boonByName.has(item)) out[q.location] = boonByName.get(item);
        }
    }
    return out;
}

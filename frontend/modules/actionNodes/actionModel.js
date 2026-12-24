/**
 * actionNodes/actionModel — **THE PURE MODEL OF ONE LOOP** over a validated graph (`actionGraph.js`).
 *
 * A loop starts from the base amounts plus every boost held (A4), and stats, resources and the node counts all reset
 * with it (A2). Movement is free (A10), so the whole state of a loop is **how many times each node has been
 * performed**: mana, stats and resources follow from those counts. A `LoopState` carries the counts and the three
 * derived values so that a step is O(parts), not O(nodes).
 *
 * The rules a step obeys, in the order a refusal names them (`whyNot`):
 *   1. the loop is still running: mana above 0 (at 0 the loop resets);
 *   2. the node is reached: it is the start, or every node of one of its `after` sets is CLEARED this loop
 *      (performed `limit` times — A16: exits open after the Nth performance);
 *   3. its limit is not used up this loop;
 *   3a. no node performed this loop `shuts` it (AN-EFFECTS-1; the game's visit `shuts`, which last to the loop's end);
 *   4. every stat and resource minimum is met;
 *   5. no resource would go below 0;
 *   5a. every knowledge flag it requires is known (held from an earlier loop, or learned earlier this loop);
 *   5b. its time window (AN-TIME-1): the clock — time SPENT this loop, waits included — is at most `until`, after
 *       any wait: a node started before `from` first waits until `from`, and the wait is paid from the pool;
 *   6. the mana left covers its time (plus any wait) (⚖ user 2026-11-15 Q1: a node MAY be started with too little mana, but then it
 *      does not complete; the logic and the bot count an action as done only when it completes).
 *
 * The start node is cleared from the beginning and is never performed: its exits are open in every loop.
 *
 * `costs` (optional) replaces each node's `time` with a live price, so the bot can plan with region-XP discounts.
 * The logic never passes it: XP only lowers prices, so ignoring it is the safe direction (design §2).
 *
 * ⛓ THE CLOCK. `state.clock` is the time spent this loop: every price paid plus every wait. Items never touch it, so
 * a window means the same hour in every loop whatever is held (design §1, ⚖ Q1). Region XP lowers a price, so a
 * discounted performance also advances the clock less: an early arrival then just waits longer (measured sound,
 * design §2 row 5). The logic prices at the full `time`.
 *
 * ⛓ KNOWLEDGE. `state.known` is a 0/1 per flag (`model.knowledge`): the flags held at the loop's start (from earlier
 * loops — they ride in the item vector after the boons, see `itemVectorOf`) plus every flag a node performed this
 * loop teaches. A model built by the runtime may carry no `knowledge`, `from`, `until`, `reqKnow` or `learns`: every
 * read below defaults them (no flags, an always-open window), so an older model behaves exactly as before.
 *
 * ⛓ REGIONS AND EXITS (AN-REGIONS-1; AN-EXITS-1, ⚖ the maintainer 2026-12-11: "a separate node for each valid and currently
 * accessible region transition", "I don't want region transitions to happen automatically"). A graph that declares
 * `regions` / `travel: {start, exits: [{from, to, cost, label?}]}` (actionGraph.js) adds ONE thing to the state:
 * `state.at`, the region the loop stands in (`travel.start` at its start). A node can be performed only where the
 * loop stands (`whyNot` → `elsewhere`); a MOVE (`moveBy`, one exit out of `at`) is an act of its own that costs its
 * exit's `cost` and changes `at`. No node's price includes a way (there is no `travelOf` any more). Moving between
 * nodes stays free and does not change `at`. Movement is then no longer free of state, so the search keys on counts
 * AND `at` (actionSearch.js), and expands a successor as "the cheapest path to the node's region, then the node"
 * (`routeThen`): exact while a move has no effect beyond time and place (the game's own `loops()` bound; a world whose
 * exits could get cheaper within a loop, through region XP, is refused by the validator). The path is the game's
 * (`engine/loop.js` `pathBetween`): the least cost, then the fewest moves, then the exits' order in the data. A graph
 * without regions has `regioned: false` and its states carry no `at`.
 *
 * Pure: no registry, no DOM, no I/O.
 */

import { assertActionGraph, resolvedBoostOf, mysterySolvedNameOf, nodeSolvedQuestionIdsOf, solvedFlagIdOf, exitIdOf } from './actionGraph.js';
import { goToText, noOpenWayText, notWhereYouAreText } from './regionWords.js';

/** Mana comparisons tolerate float dust from discounted prices. */
const EPSILON = 1e-9;

/**
 * Index a graph for search. Throws `ActionGraphError` when the graph is not valid.
 *
 * ⛓ THE GOAL AS A MYSTERY QUESTION (AN-MYST-2, ⚖ the maintainer 2026-11-26 Q1). A graph linked to a mystery case has no goal
 * node: its goal is the case's goal QUESTION, a location only the mystery page's solve checks. `goalIndex` is then -1,
 * and `questions` lists the case's questions (`mysteryCaseLogic.js` `questionsOf`, handed in as `opts.questions`:
 * the model reads no file) with `goalQuestion` the goal's index in it. A graph with a goal node has `questions: []`
 * and `goalQuestion: -1`, so everything that reads them is inert there.
 * @param {object} graph - an `action-graph` document
 * @param {object} [opts]
 * @param {Array<{id: string, name: string, goal: boolean, ways: Array<{boons: string[], requires: string[]}>}>} [opts.questions]
 */
export function buildActionModel(graph, { questions = null } = {}) {
    assertActionGraph(graph);
    const statIds = Object.keys(graph.stats);
    const resourceIds = Object.keys(graph.resources);
    const nodeIds = Object.keys(graph.nodes);
    const boonIds = Object.keys(graph.boons);
    const statIx = new Map(statIds.map((id, i) => [id, i]));
    const resIx = new Map(resourceIds.map((id, i) => [id, i]));
    const nodeIx = new Map(nodeIds.map((id, i) => [id, i]));
    // AN-MYST-4: each question a node's `requires.solved` names is one more flag after the graph's own, with no learner.
    const solvedQids = nodeSolvedQuestionIdsOf(graph);
    const knowledgeIds = [...Object.keys(graph.knowledge ?? {}), ...solvedQids.map(solvedFlagIdOf)];
    const knowIx = new Map(knowledgeIds.map((id, i) => [id, i]));
    const pairs = (amounts, ix) => Object.entries(amounts ?? {}).map(([id, n]) => [ix.get(id), n]);

    const shutBy = shutByOf(nodeIds, (id) => graph.nodes[id].shuts);
    const travelPart = travelPartOf(nodeIds, graph.regions, graph.travel, (id) => (id === graph.start ? undefined : graph.nodes[id].region));
    const nodes = nodeIds.map((id, i) => {
        const n = graph.nodes[id];
        return Object.freeze({
            ...(travelPart.regioned ? { region: travelPart.nodeRegions[i] } : {}),
            id,
            name: n.name,
            kind: n.kind,
            time: n.time,
            limit: n.limit,
            reqStats: pairs(n.requires?.stats, statIx),
            reqRes: pairs(n.requires?.resources, resIx),
            addStats: pairs(n.results?.stats, statIx),
            addRes: pairs(n.results?.resources, resIx),
            addMana: n.results?.mana ?? 0,
            after: (n.after ?? []).map((set) => set.map((ref) => nodeIx.get(ref))),
            from: n.window?.from ?? -Infinity,
            until: n.window?.until ?? Infinity,
            reqKnow: [...(n.requires?.knowledge ?? []), ...(n.requires?.solved ?? []).map(solvedFlagIdOf)].map((k) => knowIx.get(k)),
            learns: (n.results?.learns ?? []).map((k) => knowIx.get(k)),
            shutBy: shutBy[i],
        });
    });
    const knowledge = [
        ...Object.keys(graph.knowledge ?? {}).map((id) => Object.freeze({
            id,
            name: graph.knowledge[id].name,
            learners: nodes.flatMap((node, i) => (node.learns.includes(knowIx.get(id)) ? [i] : [])),
        })),
        ...solvedQids.map((qid) => solvedFlagOf(qid, graph.mystery.questions[qid].name)),
    ];
    const boons = boonIds.map((id) => {
        const b = graph.boons[id];
        const boost = resolvedBoostOf(b);
        return Object.freeze({
            id,
            name: b.name,
            count: b.count,
            mana: boost.mana,
            stats: pairs(boost.stats, statIx),
            resources: pairs(boost.resources, resIx),
        });
    });
    const startIndex = nodeIx.get(graph.start);
    return Object.freeze({
        graph,
        statIds, resourceIds, nodeIds, boonIds,
        statIx, resIx, nodeIx,
        nodes, boons,
        knowledgeIds, knowIx, knowledge,
        windowed: nodes.some((n) => n.from > -Infinity || n.until < Infinity),
        clock: graph.clock ? { ...graph.clock } : null,
        pool: graph.pool ? { ...graph.pool } : null,
        startIndex,
        goalIndex: nodes.findIndex((n) => n.kind === 'goal'),
        checkIndices: nodes.flatMap((n, i) => (n.kind === 'check' ? [i] : [])),
        loopMana: graph.loop.mana,
        ...travelModelOf(travelPart),
        ...questionsPartOf(questions),
    });
}

/**
 * AN-REGIONS-1 / AN-EXITS-1: a graph's (or a compiled block's) regions and exits as the model reads them. `regions` is
 * `{<id>: {name}}`, `travel` `{start, exits: [{from, to, cost, label?}]}`, `regionOf(nodeId)` a node's region id
 * (absent on the start). Shared by `buildActionModel` and the runtime's `runtimeModelOf`. With no regions:
 * `{regioned: false}`. `exits[e]` is `{id, from, to, cost, label}` (region indices; `id` the exit's Archipelago region,
 * `exitIdOf`; `label` the data's or "Go to <region>"), in the data's order; `paths[a][b]` the cheapest path from region
 * `a` to `b` (`{moves: [exit index], cost}`, null where there is no way; `pathBetween`).
 * @returns {{regioned: boolean, regions?: object[], regionIx?: Map, exits?: object[], exitIx?: Map, paths?: Array,
 *   travelStart?: number, nodeRegions?: number[]}}
 */
export function travelPartOf(nodeIds, regions, travel, regionOf) {
    if (!regions || !travel) return { regioned: false };
    const regionIds = Object.keys(regions);
    const regionIx = new Map(regionIds.map((id, i) => [id, i]));
    const nameOf = (id) => regions[id]?.name ?? id;
    const exits = (travel.exits ?? []).map((x) => Object.freeze({
        id: exitIdOf(x.from, x.to),
        from: regionIx.get(x.from) ?? -1,
        to: regionIx.get(x.to) ?? -1,
        cost: x.cost,
        label: typeof x.label === 'string' && x.label ? x.label : goToText(nameOf(x.to)),
    }));
    const paths = regionIds.map((_, a) => regionIds.map((__, b) => pathBetween(exits, a, b)));
    return {
        regioned: true,
        regions: regionIds.map((id) => Object.freeze({ id, name: nameOf(id) })),
        regionIx,
        exits: Object.freeze(exits),
        exitIx: new Map(exits.map((x, e) => [x.id, e])),
        paths: paths.map((row) => Object.freeze(row)),
        travelStart: regionIx.get(travel.start) ?? 0,
        nodeRegions: nodeIds.map((id) => regionIx.get(regionOf(id)) ?? -1),
    };
}

/** The model's own fields of a `travelPartOf` result (nothing for a graph without regions). */
export function travelModelOf(part) {
    if (!part.regioned) return { regioned: false };
    const { nodeRegions: _n, ...rest } = part;
    return Object.freeze(rest);
}

/**
 * The cheapest path from region `from` to region `to` over `exits` (region indices): `{moves: [exit index], cost}`,
 * `{moves: [], cost: 0}` where the two are one, null where there is no way. The GAME's chain (engine/loop.js
 * `pathBetween`), so that host and game agree on one path: the least total cost; of those the fewest moves; of those
 * the one whose exits come first in the data (the first exit index that differs). Regions are few: every simple path
 * is walked, a dearer prefix pruned.
 */
export function pathBetween(exits, from, to) {
    if (from === to) return Object.freeze({ moves: Object.freeze([]), cost: 0 });
    let best = null;
    const better = (ix, cost) => {
        if (!best || cost !== best.cost) return !best || cost < best.cost;
        if (ix.length !== best.moves.length) return ix.length < best.moves.length;
        for (let k = 0; k < ix.length; k += 1) if (ix[k] !== best.moves[k]) return ix[k] < best.moves[k];
        return false;
    };
    const walk = (at, seen, ix, cost) => {
        if (best && cost > best.cost) return;
        if (at === to) { if (better(ix, cost)) best = { moves: ix, cost }; return; }
        exits.forEach((x, e) => {
            if (x.from === at && !seen.has(x.to)) walk(x.to, new Set(seen).add(x.to), [...ix, e], cost + x.cost);
        });
    };
    walk(from, new Set([from]), [], 0);
    return best && Object.freeze({ moves: Object.freeze(best.moves), cost: best.cost });
}

/** The region a node is in (its index), or -1: a graph without regions, or the start. */
const regionOfNode = (model, i) => (model.regioned ? (model.nodes[i].region ?? -1) : -1);

/** The region `state` stands in (its index), or -1 in a graph without regions. */
export const standsIn = (model, state) => (model.regioned ? (state?.at ?? model.travelStart) : -1);

/**
 * AN-EXITS-1: the cheapest path from where `state` stands to node `i`'s region (`{moves, cost}`, no moves where it
 * is there or has no region), or null where there is no way.
 */
export function routeOf(model, state, i) {
    const to = regionOfNode(model, i);
    const from = standsIn(model, state);
    if (to < 0 || from < 0 || to === from) return { moves: [], cost: 0 };
    return model.paths[from][to];
}

/** An exit's price: the live one (`exitCosts[e]`, the bot's XP discounts) or its `cost`. */
export function exitPriceOf(model, e, exitCosts) {
    return exitCosts?.[e] ?? model.exits[e].cost;
}

/**
 * Why exit `e` cannot be taken from `state` now, or null. Refusals: `elsewhere` (it does not leave where the loop
 * stands), `loop-over`, `mana` (the move would end after the day / the pool: "short by …").
 */
export function whyNotMove(model, state, e, { exitCosts, ignoreMana = false } = {}) {
    const x = model.exits?.[e];
    if (!x) return { code: 'no-exit', text: `no exit ${e}` };
    if (x.from !== standsIn(model, state)) return { code: 'elsewhere', text: notWhereYouAreText(model.regions[x.from].name), region: x.from };
    if (!ignoreMana && state.mana <= EPSILON) return { code: 'loop-over', text: `no ${poolWordOf(model)} left: the loop is over` };
    const price = exitPriceOf(model, e, exitCosts);
    if (!ignoreMana && state.mana + EPSILON < price) {
        return { code: 'mana', text: `short by ${poolAmountOf(model, price - state.mana)}`, short: price - state.mana };
    }
    return null;
}

/** Take exit `e` (the caller has checked `whyNotMove`): the clock and the pool pay its price; the loop stands in its `to`. */
export function moveBy(model, state, e, { exitCosts } = {}) {
    const price = exitPriceOf(model, e, exitCosts);
    return {
        ...state, counts: state.counts.slice(), mana: state.mana - price, spent: state.spent + price,
        clock: (state.clock ?? 0) + price, known: (state.known ?? []).slice(), at: model.exits[e].to,
    };
}

/**
 * The state once the loop has gone by the cheapest path to node `i`'s region (the state itself where it is there),
 * each move checked (`whyNotMove`); null where there is no way or a move is refused. The search's and the planner's
 * successor: `routeThen` + `perform` is "go there, then do it", each move an act of its own (`movesOf` lists them).
 */
export function routeThen(model, state, i, opts = {}) {
    const route = routeOf(model, state, i);
    if (!route) return null;
    let s = state;
    for (const e of route.moves) {
        if (whyNotMove(model, s, e, opts)) return null;
        s = moveBy(model, s, e, opts);
    }
    return s;
}

/**
 * Why node `i` cannot be gone to and performed from `state` (`routeThen`, then `whyNot`), or null. The planner's and
 * the bot's question, who take the moves themselves; `whyNot` alone is the question where the loop stands. With no way
 * there: `no-way`; a move refused: that refusal.
 */
export function whyNotVia(model, state, i, opts = {}) {
    const route = routeOf(model, state, i);
    if (!route) return { code: 'no-way', text: noOpenWayText(model.regions[model.nodes[i].region].name) };
    let s = state;
    for (const e of route.moves) {
        const why = whyNotMove(model, s, e, opts);
        if (why) return why;
        s = moveBy(model, s, e, opts);
    }
    return whyNot(model, s, i, opts);
}

/** Go to node `i`'s region by the cheapest path, then perform it (the caller has checked `whyNotVia`). */
export function performVia(model, state, i, opts = {}) {
    return perform(model, routeThen(model, state, i, opts), i, opts);
}

/** What going to node `i` and performing it takes from the pool at `state`: the moves, any wait, its price. */
export function costVia(model, state, i, { costs, exitCosts } = {}) {
    const there = routeThen(model, state, i, { exitCosts, ignoreMana: true });
    if (!there) return Infinity;
    return (there.clock ?? 0) - (state.clock ?? 0) + waitOf(model, there, i) + priceOf(model, i, costs);
}

/**
 * A plan of node indices (the search's, the planner's) with its moves put back in: `[{exit: e} | {node: i}]`, each
 * with `start` (the clock it begins at; a node's after any wait) and the state after it, played from `start`. The
 * moves are each node's `routeOf` from where the previous step left the loop. Null at the first step that cannot be
 * made (the plan does not fit from this start).
 */
export function stepsOf(model, start, plan, { costs, exitCosts, ignoreMana = false } = {}) {
    const steps = [];
    let s = start;
    for (const i of plan) {
        const route = routeOf(model, s, i);
        if (!route) return null;
        for (const e of route.moves) {
            if (whyNotMove(model, s, e, { exitCosts, ignoreMana })) return null;
            const begin = s.clock ?? 0;
            s = moveBy(model, s, e, { exitCosts });
            steps.push({ exit: e, start: begin, state: s });
        }
        if (whyNot(model, s, i, { costs, ignoreMana })) return null;
        const begin = (s.clock ?? 0) + waitOf(model, s, i);
        s = perform(model, s, i, { costs });
        steps.push({ node: i, start: begin, state: s });
    }
    return steps;
}

/** The display name of the region `state` stands in, or null in a graph without regions. */
export function regionNameOf(model, state) {
    if (!model?.regioned) return null;
    return model.regions[state?.at ?? model.travelStart]?.name ?? null;
}

/**
 * The model's mystery questions (AN-MYST-2): `{questions: [{id, name, location, goal, ways: [{boons, requires}]}],
 * goalQuestion}`. Shared by `buildActionModel` and the runtime's `runtimeModelOf`, so both read one shape. A way's
 * `boons` are boon ids, held when at least one copy is.
 */
export function questionsPartOf(questions) {
    const qs = (questions ?? []).map((q) => Object.freeze({
        id: q.id, name: q.name, location: q.location ?? q.name, goal: q.goal === true,
        // The runtime's (from the Case payload): the story the page is asked for, and the region holding the question.
        ...(q.story ? { story: q.story } : {}), ...(q.regionId ? { regionId: q.regionId } : {}),
        ways: Object.freeze((q.ways ?? []).map((w) => Object.freeze({ boons: [...(w.boons ?? [])], requires: [...(w.requires ?? [])] }))),
    }));
    return { questions: Object.freeze(qs), goalQuestion: qs.findIndex((q) => q.goal) };
}

/**
 * Is mystery question `q` (an entry of `model.questions`) open to the page's solve: some way of it has every paper
 * boon held and every question it requires solved? `items` is `{boonId: count}`; `solved` a Set of question ids.
 */
export function questionReady(q, items = {}, solved = new Set()) {
    return q.ways.some((w) => w.boons.every((b) => (items[b] ?? 0) >= 1) && w.requires.every((r) => solved.has(r)));
}

/**
 * The model's flag for "question `qid` is solved" (AN-MYST-4, `requires.solved`): no learner, `solves` names the
 * question, `item` is its `Solved: <name>` event. Shared by the compiler's model and the runtime's.
 */
export function solvedFlagOf(qid, name) {
    return Object.freeze({ id: solvedFlagIdOf(qid), name, item: mysterySolvedNameOf(name), solves: qid, learners: Object.freeze([]) });
}

/** Is the model's goal a mystery question (no goal node)? */
export const goalIsQuestion = (model) => model.goalIndex < 0 && (model.goalQuestion ?? -1) >= 0;

/** The knowledge flags of a model (none for a model that has no `knowledge`). */
const flagsOf = (model) => model.knowledge ?? [];

/**
 * What is held, as ONE vector: the boon counts (by `model.boons` order), then a 0/1 per knowledge flag (by
 * `model.knowledge` order). The logic's item combinations have this shape, so a flag known from an earlier loop is
 * one more dimension of the lattice. Accepts an object `{boonId: n, knowledgeId: 1}` or an array in that order; with
 * no knowledge the vector is exactly the boon counts it always was.
 * @returns {number[]}
 */
export function itemVectorOf(model, items = {}) {
    const flags = flagsOf(model);
    if (Array.isArray(items)) return [...model.boons.map((_, i) => items[i] ?? 0), ...flags.map((_, k) => (items[model.boons.length + k] ? 1 : 0))];
    return [
        ...model.boons.map((b) => Math.min(b.count, Math.max(0, items[b.id] ?? 0))),
        ...flags.map((f) => (items[f.id] ? 1 : 0)),
    ];
}

/**
 * The state a loop starts in, with `items` held.
 * @param {object} model
 * @param {object|number[]} [items] - `{boonId: count}` or a boon-count vector
 * @returns {LoopState}
 */
export function loopStartState(model, items = {}) {
    const held = itemVectorOf(model, items);
    const stats = model.statIds.map(() => 0);
    const resources = model.resourceIds.map(() => 0);
    let mana = model.loopMana;
    model.boons.forEach((b, i) => {
        const k = held[i];
        if (!k) return;
        mana += b.mana * k;
        for (const [s, n] of b.stats) stats[s] += n * k;
        for (const [r, n] of b.resources) resources[r] += n * k;
    });
    const counts = model.nodes.map(() => 0);
    counts[model.startIndex] = model.nodes[model.startIndex].limit;
    const known = held.slice(model.boons.length);
    const state = { counts, mana, stats, resources, spent: 0, clock: 0, known };
    if (model.regioned) state.at = model.travelStart;
    return state;
}

/** Is node `i` cleared this loop (performed `limit` times)? The start always is. */
export function isCleared(model, state, i) {
    return state.counts[i] >= model.nodes[i].limit;
}

/** Is node `i` reached this loop? */
export function isReached(model, state, i) {
    if (i === model.startIndex) return true;
    return model.nodes[i].after.some((set) => set.every((m) => isCleared(model, state, m)));
}

/** The price of one performance of node `i`. */
export function priceOf(model, i, costs) {
    return costs?.[i] ?? model.nodes[i].time;
}

/** How long node `i` would wait from `state` before it may start (0 inside or past its window). */
export function waitOf(model, state, i) {
    const from = model.nodes[i].from ?? -Infinity;
    return Math.max(0, from - (state.clock ?? 0));
}

/** The pool's name when a world names none (design §4). */
export const DEFAULT_POOL_NAME = 'Mana';

/** The pool's display name: the world's `pool.name` (AN-TIME-2), else "Mana". */
export function poolNameOf(model) {
    return model?.pool?.name || DEFAULT_POOL_NAME;
}

/** The pool's name inside a sentence ("mana", "time"). */
export function poolWordOf(model) {
    return poolNameOf(model).toLowerCase();
}

/**
 * An amount of the pool in a sentence: "2 h" when the world names a unit, else "2 mana" / "2 time" (the name). With
 * no `pool` this is exactly the old "<n> mana".
 */
export function poolAmountOf(model, n) {
    return model?.pool?.unit ? unitAmountOf(model, n) : `${formatMana(n)} ${poolWordOf(model)}`;
}

/**
 * AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "Every Loops world, no switch"; "Every minute"): how finely the Loops
 * "Progress:" line counts the amount done in a clocked world (a `clock` and a `pool.unit`, the worlds `formatPoolTime`
 * prints as clock time), in steps per unit: one a minute, `minutesPerUnit`. Null in any other world, which takes the
 * line's default (poolName.js `PROGRESS_STEPS_PER_UNIT`, a tenth).
 */
export function progressStepsOf(model) {
    const mpu = model?.clock?.minutesPerUnit;
    return model?.pool?.unit && mpu > 0 ? mpu : null;
}

/**
 * AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "'0 min' on all clock worlds"): what the Loops "Progress:" line prints for
 * NOTHING done yet in a clocked world (a `clock` and a `pool.unit`): "0 min", so the line reads "0 min of 1 h" where
 * `formatPoolTime(0)` gives "0 h" ("0 h of 30 min"). Null in any other world (its zero is the old one). Only the
 * progress line reads it; every other zero amount keeps `formatPoolTime`'s "0 h".
 */
export function progressZeroOf(model) {
    return model?.pool?.unit && model?.clock?.minutesPerUnit > 0 ? '0 min' : null;
}

/**
 * A length of time with the pool's unit when it has one, else the bare number ("2"). AN-UNITS-1: in a world with a
 * `clock` it is clock time ("30 min", "1 h", "1 h 30 min"): see `formatPoolTime`.
 */
export function unitAmountOf(model, n) {
    return formatPoolTime(n, { unit: model?.pool?.unit, minutesPerUnit: model?.clock?.minutesPerUnit });
}

/**
 * AN-UNITS-1 (⚖ the maintainer 2026-12-07, "Real time: h and min"): THE printer of an amount of the pool.
 *   - `unit` and `minutesPerUnit` (a clocked world whose pool names a unit): the amount as clock time — the minutes
 *     (`n × minutesPerUnit`, rounded) as "N h" when whole hours (0 → "0 h"), "M min" under an hour, else "N h M min";
 *     a negative amount carries a leading "-". The pool's `unit` marks the pool as time; the words are "h" and "min".
 *   - `unit` alone: "<n> <unit>" (`formatMana`).
 *   - neither: the bare number (`formatMana`).
 * At 60 minutes a unit, a whole amount prints exactly the old "<n> h".
 * @param {number} n
 * @param {{unit?: string, minutesPerUnit?: number}} [opts]
 */
export function formatPoolTime(n, { unit = '', minutesPerUnit = 0 } = {}) {
    if (!unit) return formatMana(n);
    if (!(minutesPerUnit > 0)) return `${formatMana(n)} ${unit}`;
    const total = Math.round(n * minutesPerUnit);
    const sign = total < 0 ? '-' : '';
    const abs = Math.abs(total);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    if (m === 0) return `${sign}${h} h`;
    return h === 0 ? `${sign}${m} min` : `${sign}${h} h ${m} min`;
}

/**
 * AN-EFFECTS-1: for each node (by `ids` order), the indices of the nodes whose `shuts` names it — frozen, `[]` when
 * none. Shared by `buildActionModel` and the runtime's `runtimeModelOf` (`shutsOf(id)` reads a graph node or a payload).
 */
export function shutByOf(ids, shutsOf) {
    const ix = new Map(ids.map((id, i) => [id, i]));
    const out = ids.map(() => []);
    ids.forEach((id, j) => {
        for (const ref of shutsOf(id) ?? []) if (ix.has(ref)) out[ix.get(ref)].push(j);
    });
    return out.map((a) => Object.freeze(a));
}

/**
 * ⛓ THE ONE PLACE A SHUT NODE'S REASON IS WORDED (AN-EFFECTS-1): node `j`, the shutter, was performed this loop.
 * ⚖ the maintainer 2026-12-06 (uuid a4e63719, "Say which visit shut it (Recommended)"): said, naming the shutter, in every
 * case, a learnt one included (the game's box "says of a visit that is shut which visit shut it"); never "not now".
 */
export function shutWhyOf(model, j) {
    return { code: 'shut', text: `shut: "${model.nodes[j].name}" was done this loop` };
}

/** The first node performed this loop that shuts node `i`, or -1. */
export function shutterOf(model, state, i) {
    for (const j of model.nodes[i].shutBy ?? []) if (state.counts[j] > 0) return j;
    return -1;
}

/** Is flag `k` known in `state`? */
const knows = (state, k) => (state.known?.[k] ?? 0) > 0;

/**
 * A time on the graph's clock: `HH:MM` when the graph declares `clock`, else `t=<units>`. Pure display.
 * @param {object} model
 * @param {number} units  time spent this loop
 */
export function formatClock(model, units) {
    const c = model.clock;
    if (!c) return `t=${formatMana(units)}`;
    const [h, m] = c.start.split(':').map(Number);
    const total = Math.round(h * 60 + m + units * c.minutesPerUnit);
    const day = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`;
}

/** A minimum not met: "needs Strength 2 (has 1)"; of something a mystery keeps back (`toldModelOf`), its kind alone. */
const needText = ({ name, held }, n, has) => (held ? `needs ${name}` : `needs ${name} ${n} (has ${has})`);

/**
 * Why node `i` cannot be performed from `state`, or null when it can.
 * @returns {null | {code: string, text: string, short?: number}}
 */
export function whyNot(model, state, i, { costs, ignoreMana = false } = {}) {
    const node = model.nodes[i];
    if (i === model.startIndex) return { code: 'start', text: 'the start is not an action' };
    if (!ignoreMana && state.mana <= EPSILON) return { code: 'loop-over', text: `no ${poolWordOf(model)} left: the loop is over` };
    if (!isReached(model, state, i)) return { code: 'not-reached', text: 'not reached this loop' };
    if (state.counts[i] >= node.limit) return { code: 'limit', text: `done ${node.limit}/${node.limit} this loop` };
    // AN-EFFECTS-1: a node another node performed this loop `shuts` is refused for the rest of the loop.
    const shutter = shutterOf(model, state, i);
    if (shutter >= 0) return shutWhyOf(model, shutter);
    // AN-EXITS-1: a node is performed only where the loop stands; getting there is the player's own moves.
    const region = regionOfNode(model, i);
    if (region >= 0 && region !== standsIn(model, state)) {
        return { code: 'elsewhere', text: notWhereYouAreText(model.regions[region].name), region };
    }
    for (const [s, n] of node.reqStats) {
        if (state.stats[s] < n) {
            return { code: 'stat', text: needText(model.graph.stats[model.statIds[s]], n, state.stats[s]) };
        }
    }
    for (const [r, n] of node.reqRes) {
        if (state.resources[r] < n) {
            return { code: 'resource', text: needText(model.graph.resources[model.resourceIds[r]], n, state.resources[r]) };
        }
    }
    for (const [r, n] of node.addRes) {
        if (state.resources[r] + n < 0) {
            return { code: 'resource', text: `would leave ${model.graph.resources[model.resourceIds[r]].name} below 0` };
        }
    }
    for (const k of node.reqKnow ?? []) {
        if (!knows(state, k)) {
            const flag = model.knowledge[k];
            return flag.solves ? { code: 'solved', text: `needs "${flag.name}" solved` }
                : { code: 'knowledge', text: `needs to know ${flag.name}` };
        }
    }
    const wait = waitOf(model, state, i);
    const until = node.until ?? Infinity;
    if ((state.clock ?? 0) + wait > until + EPSILON) {
        return { code: 'too-late', text: `too late: after ${formatClock(model, until)} (it is ${formatClock(model, state.clock ?? 0)})` };
    }
    const price = priceOf(model, i, costs) + wait;
    if (!ignoreMana && state.mana + EPSILON < price) {
        const waits = wait > 0 ? ` (waits ${unitAmountOf(model, wait)}, opens ${formatClock(model, node.from)})` : '';
        return { code: 'mana', text: `short by ${poolAmountOf(model, price - state.mana)}${waits}`, short: price - state.mana };
    }
    return null;
}

/**
 * The wait a node that CAN be performed would take first, as a line ("waits 2 (opens 12:00)"), or null. Not a
 * refusal: an early node is performable; it waits (⚖ Q2).
 */
export function waitNote(model, state, i) {
    const wait = waitOf(model, state, i);
    return wait > 0 ? `waits ${unitAmountOf(model, wait)} (opens ${formatClock(model, model.nodes[i].from)})` : null;
}

/** Perform node `i` once. The caller has checked `whyNot` is null. Returns a new state. */
export function perform(model, state, i, { costs } = {}) {
    const node = model.nodes[i];
    const price = priceOf(model, i, costs);
    const wait = waitOf(model, state, i);
    const counts = state.counts.slice();
    counts[i] += 1;
    const stats = state.stats.slice();
    const resources = state.resources.slice();
    for (const [s, n] of node.addStats) stats[s] += n;
    for (const [r, n] of node.addRes) resources[r] += n;
    const known = (state.known ?? []).slice();
    for (const k of node.learns ?? []) known[k] = 1;
    const next = {
        counts, mana: state.mana - price - wait + node.addMana, stats, resources, spent: state.spent + price,
        clock: (state.clock ?? 0) + wait + price, known,
    };
    if (model.regioned) next.at = regionOfNode(model, i) >= 0 ? regionOfNode(model, i) : standsIn(model, state);
    return next;
}

/**
 * A wait of `units` (AN-TIME-2: a Loops `wait` entry): the clock moves on and the pool pays it. Nothing else changes.
 * No region-XP discount: an hour waited is an hour.
 */
export function applyWait(model, state, units) {
    const u = Math.max(0, Number(units) || 0);
    return {
        ...state, counts: state.counts.slice(), mana: state.mana - u, clock: (state.clock ?? 0) + u,
        known: (state.known ?? []).slice(),
    };
}

/**
 * A boost received DURING a loop (A4: "taking effect immediately"): boon `b` adds its stats, resources and mana to
 * the state once. The next loop's start state includes it anyway (`loopStartState`).
 */
export function applyBoost(model, state, b, copies = 1) {
    const boon = model.boons[b];
    const stats = state.stats.slice();
    const resources = state.resources.slice();
    for (const [s, n] of boon.stats) stats[s] += n * copies;
    for (const [r, n] of boon.resources) resources[r] += n * copies;
    return {
        ...state, stats, resources, counts: state.counts.slice(), mana: state.mana + boon.mana * copies,
        known: (state.known ?? []).slice(),
    };
}

/**
 * A knowledge flag learned DURING a loop from outside the graph (a caller's own source). Within the graph a flag is
 * learned by performing a node (`perform`); this is the same change for any other channel.
 */
export function applyKnowledge(model, state, k) {
    const known = (state.known ?? flagsOf(model).map(() => 0)).slice();
    known[k] = 1;
    return { ...state, counts: state.counts.slice(), known };
}

/** The visited-set key of a state: its counts (everything else follows from them and the items). */
export function stateKey(state) {
    return state.counts.join(',');
}

/** Mana for a reasoning line: whole numbers stay whole, discounted prices keep one decimal. */
export function formatMana(m) {
    const r = Math.round(m * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** A plan (node indices) as "Do Chores ×2 → Bribe the Guard → …". */
export function describePlan(model, plan) {
    const parts = [];
    for (const i of plan) {
        const last = parts[parts.length - 1];
        if (last && last.i === i) last.n += 1;
        else parts.push({ i, name: model.nodes[i].name, n: 1 });
    }
    return parts.length ? parts.map((p) => (p.n > 1 ? `${p.name} ×${p.n}` : p.name)).join(' → ') : '(nothing)';
}

/**
 * @typedef {object} LoopState
 * @property {number[]} counts     performances this loop, by node index (the start counts as cleared)
 * @property {number} mana         mana left
 * @property {number[]} stats      by stat index
 * @property {number[]} resources  by resource index
 * @property {number} spent        mana spent this loop (the region XP it earns, before any scale)
 * @property {number} clock        time spent this loop: every price paid plus every wait (`spent` + the waits)
 * @property {number[]} known      0/1 per knowledge flag: held at the loop's start or learned during it
 * @property {number} [at]         AN-REGIONS-1: the region index it stands in (only in a graph with regions)
 */

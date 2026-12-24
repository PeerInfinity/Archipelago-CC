/**
 * actionNodes/actionLoopBot — **THE LIVE BOT'S LOOP PLAN** (design §7; slice AN-3a). The registry entry's
 * `loopBot.planLoop(context)`: when every region of the loaded world is an ActionNodes node, the Playback Bot's loop
 * runner (`playbackBot/loopModeRunner.js`) asks this for the whole loop instead of its sphere-log target.
 *
 *   1. The model: the runtime's (`runtimeModelOf`), made planner-shaped (`plannerModelOf`: the block's settings, the
 *      check nodes, boons uncapped — the live inventory is what it is).
 *   2. The plan: `actionPlanner.planLoop` with the LIVE items, checks and region XP, from the loop's start state with
 *      the live pool (`maxMana`) — the goal as soon as reachable, else the most new checks, else the most region XP
 *      (⚖ A17). Its reasoning lines come back with it.
 *   3. The route: the Loops path. `Menu → start`, then for each performance (AN-EXITS-1) the moves of the cheapest path
 *      to its region, each its own `act` entry on its exit node (`{exit, label, regionName: <exit id>}`), then
 *      the `act` entry. No step leads from node to node (⚖ the maintainer 2026-12-23, 94a2d9ae: a node is a subregion, and its
 *      action is performed from anywhere in the region that holds it). An act that would start before its window opens is preceded by a `wait` entry of the exact length (AN-TIME-2: the start gate refuses an
 *      early act, so the bot never leaves a wait to the gate). An `attempt` (a node
 *      started without the mana to finish, ⚖ Q1) is the last act: it drains the pool as region XP and ends the loop.
 *
 * Pure apart from what `context` hands in: no registry, no DOM, no I/O.
 */

import { formatClock, formatPoolTime, loopStartState, moveBy, perform, routeOf, waitOf } from './actionModel.js';
import { PLAN_KINDS, livePrices, planLoop } from './actionPlanner.js';
import { ACT_ACTION } from './actionGraphCompiler.js';
import { WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';

/** The runtime model with what the planner reads: settings, the check nodes, uncapped boons. */
export function plannerModelOf(model) {
    if (!model) throw new Error('actionLoopBot: no model');
    return Object.freeze({
        ...model,
        graph: { ...model.graph, settings: model.block?.settings ?? model.graph?.settings ?? {} },
        checkIndices: model.nodes.flatMap((n, i) => (n.kind === 'check' ? [i] : [])),
        boons: model.boons.map((b) => ({ ...b, count: Number.POSITIVE_INFINITY })),
    });
}

/**
 * A plan (node ids, plus an optional attempt) as Loops queue entries (the gameState path shape `setPath` takes).
 * @param {object} model - planner-shaped
 * @param {object} start - the loop's start state
 * @param {string[]} plan
 * @param {string|null} attempt
 * @param {{startRegion: string, from?: string|null, costs?: number[], unit?: string}} opts - the loop's start region
 *   (the world's `Menu`); `from`: a node the player stands on mid-loop (AN-3b's continuation): the route starts there,
 *   with no `Menu → start` hop; `costs`: the live prices the plan was made with (the clock follows them); `unit`: the
 *   pool's unit for a wait's label
 * @returns {object[]}
 */
export function routeOfPlan(model, start, plan, attempt, { startRegion, from = null, costs, unit = '', hiddenWindows = [] }) {
    const hiddenIds = new Set(hiddenWindows);
    const startNode = model.nodes[model.startIndex].id;
    const path = [];
    /** An entry in node or exit node `id`. */
    const add = (actionName, id, params) => path.push({ type: 'customAction', actionName, params: { ...params, regionName: id }, sourceRegion: id, instanceNumber: 1 });
    const act = (id) => {
        add(ACT_ACTION, id, { nodeId: id, label: model.nodes[model.nodeIx.get(id)].name });
    };
    const inWorld = from && (model.nodeIx.has(from) || model.exitIx?.has(from));
    if (!inWorld && startRegion && startRegion !== startNode) {
        path.push({ type: 'regionMove', sourceRegion: startRegion, destinationRegion: startNode, exitUsed: `${startRegion} -> ${startNode}`, instanceNumber: 1 });
    }
    let state = start;
    const wait = (id, units) => {
        const node = model.nodes[model.nodeIx.get(id)];
        const amount = formatPoolTime(units, { unit, minutesPerUnit: model.clock?.minutesPerUnit });
        // AN-HOURS-1: the label names no opening hour for a window the case keeps back (the wait itself is the plan's).
        add(WAIT_ACTION, id, { nodeId: id, units, label: hiddenIds.has(id) ? `Wait ${amount}` : `Wait ${amount} (opens ${formatClock(model, node.from)})` });
    };
    const visit = (id) => {
        const i = model.nodeIx.get(id);
        // AN-EXITS-1: the moves first, each an act of its own on its exit node (its cost is its region's `act` price).
        const route = model.regioned ? routeOf(model, state, i) : { moves: [] };
        if (!route) throw new Error(`actionLoopBot: no way to the region of '${id}'`);
        for (const e of route.moves) {
            const x = model.exits[e];
            add(ACT_ACTION, x.id, { exit: x.id, label: x.label });
            state = moveBy(model, state, e);
        }
        const w = waitOf(model, state, i);
        if (w > 0) wait(id, w);
        act(id);
    };
    for (const id of plan) {
        visit(id);
        state = perform(model, state, model.nodeIx.get(id), { costs });
    }
    if (attempt) visit(attempt);
    return path;
}

/**
 * Plan one live loop.
 * @param {object} context
 * @param {object} context.model           the runtime model (`runtime.model`)
 * @param {object} [context.inventory]     item name → count held
 * @param {string[]} [context.checkedLocations]
 * @param {(nodeId: string) => number} [context.regionXp]   raw region XP of a node
 * @param {number} [context.maxMana]       the loop's pool (default: the model's start mana with the items)
 * @param {string} context.startRegion
 * @param {object} [context.toldModel]     the runtime model as a text may read it (`runtime.toldModel()`)
 * @param {{region: string, mana: number, state: object}} [context.continueFrom]  AN-3b: plan the REST of the running
 *   loop — from `state` (the runtime's live counts, stats and resources) with `mana` left, routed from `region` (the
 *   node the player stands on; no `Menu → start` hop). The Playback Bot's runner asks this when the state diverged
 *   from the loop's plan (an item arrived during it).
 * @returns {{kind: string, path: object[], reason: string, lines: string[], key: string, plan: string[],
 *   attempt: string|null, earns: string[]}}
 */
export function planLiveLoop({ model: runtimeModel, inventory = {}, checkedLocations = [], regionXp = () => 0,
    maxMana, startRegion, continueFrom = null, known = [], unit = '', hiddenWindows = [], toldModel = runtimeModel }) {
    const model = plannerModelOf(runtimeModel);
    // AN-TIME-2: the knowledge the runtime has learned rides in the item vector after the boons (`itemVectorOf`).
    const knownSet = new Set(known);
    const checkedSet = new Set(checkedLocations);
    const checked = model.nodes.filter((n) => n.location && checkedSet.has(n.location)).map((n) => n.id);
    // AN-MYST-2: a mystery question is solved when its location is checked (the page's questionSolved).
    const solved = (model.questions ?? []).filter((q) => checkedSet.has(q.location)).map((q) => q.id);
    // AN-MYST-4: a `requires.solved` flag is re-read at EVERY plan: known to the runtime (its `Solved:` event held), or
    // its question checked. Never cached, so a node waiting on a question opens at the next plan after the solve.
    const solvedSet = new Set(solved);
    const items = {
        ...Object.fromEntries(model.boons.map((b) => [b.id, Math.max(0, inventory[b.name] ?? 0)])),
        ...Object.fromEntries((model.knowledge ?? []).map((f) => [f.id,
            knownSet.has(f.id) || (f.solves && solvedSet.has(f.solves)) || (f.solves && (inventory[f.item] ?? 0) > 0) ? 1 : 0])),
    };
    const xp = Object.fromEntries(model.nodes.map((n) => [n.id, Number(regionXp(n.id)) || 0]));
    let start = loopStartState(model, items);
    if (Number.isFinite(maxMana)) start.mana = maxMana;
    if (continueFrom?.state) {
        const st = continueFrom.state;
        start = { counts: st.counts.slice(), stats: st.stats.slice(), resources: st.resources.slice(),
            mana: Number(continueFrom.mana) || 0, spent: 0, clock: st.clock ?? 0, known: (st.known ?? start.known ?? []).slice() };
        // AN-REGIONS-1: where the running loop stands (the runtime's live state carries it in a graph with regions).
        if (model.regioned) start.at = Number.isInteger(st.at) ? st.at : model.travelStart;
    }
    // AN-HOURS-1: `hiddenWindows` (node ids) changes only the texts — the wait labels and the reasoning lines.
    // AN-REVEAL-1: planned on the model the texts may read (`toldModel`: the same rules, a mystery's held names left out).
    const p = planLoop(plannerModelOf(toldModel), { items, checked, xp, start, solved, hiddenWindows });
    const kind = p.kind;
    if (kind === PLAN_KINDS.DONE) return { ...p, kind, path: [], reason: 'the goal is done', key: 'done', lines: p.lines };
    // AN-MYST-2: nothing to perform; the goal question is the mystery page's. A wait, not a dead end: the loop runner
    // retries it (`unreachable`), and the registry entry's glue (actionNodesLibrary.js) asks the page meanwhile.
    if (kind === PLAN_KINDS.PAGE) {
        // AN-MYST-3: the question waited on may be one other than the goal (its check holds a pool item).
        const which = p.question === model.questions?.[model.goalQuestion]?.id ? 'the goal question' : 'a mystery question';
        return { ...p, kind: 'unreachable', planKind: kind, path: [], reason: `waiting for the mystery page to solve ${which}`, key: 'page', lines: p.lines };
    }
    const path = routeOfPlan(model, start, p.plan, p.attempt, {
        startRegion, from: continueFrom?.region ?? null, costs: livePrices(model, xp), unit, hiddenWindows,
    });
    const reason = p.lines[0] ?? kind;
    return { ...p, kind, path, reason, key: `${kind}:${(p.earnIds ?? []).map((id) => model.nodes[model.nodeIx.get(id)].name).join('+') || p.attempt || p.plan.join('>')}`, lines: p.lines, prices: livePrices(model, xp) };
}

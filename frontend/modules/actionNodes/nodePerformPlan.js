/**
 * actionNodes/nodePerformPlan — **WHAT A CLICK (OR THE "PERFORM ALL REMAINING" BUTTON) WOULD DO** (slice AN-3b).
 *
 * ⚖ the maintainer 2026-11-17T21:35:22Z: "I want to add a separate button on the repeatable nodes to perform all remaining.
 * The default click action should be to perform once. I don't want to add a right click action."
 *
 * One pure function, `planPerform(model, input, nodeId, {times})`, used by both:
 *   - the click action `actionNodes.act` (`times: 1`), and
 *   - the card's "perform all remaining" button (`times: 'remaining'`).
 *
 * The plan is computed for the END of the Loops queue (`nodeStates.queueEndState`, the state the cards show while a
 * queue is planned); outside Loop mode the queue is empty, so that is the live state. It is:
 *   1. the node's state there (`nodeStates.nodeStateOf`): anything but `ready` is REFUSED BY NAME, with the unmet
 *      requirement (`blocked`), the members still to clear (`not-reached`), the count (`done`), or "not discovered"
 *      (`undiscovered`, which names nothing about the node). A queue that already stops early is refused too: more
 *      entries after its stop would never run.
 *   2. the route: the free hops from where the queue ends (or the player stands) to the node, over exits whose TARGET
 *      is reached at the queue's end (`actionLoopBot.hopsBetween`, AN-3a's R8: the multi-entry rule, so the start gate
 *      never refuses one). From the loop start (`Menu`, not a node) the first hop is `Menu → start`.
 *   3. the performances: `1`, or every one left (`limit − count`), CAPPED by what the end state allows — each
 *      performance must pass `whyNot` WITH mana (the pool after the ones before it, the XP-discounted price) and every
 *      requirement. The cap is reported (`capped: {by, text}`), never silent.
 *
 * ⛓ The wait (AN-TIME-2, E2). A performance that would start before its window opens waits first: the plan says how
 * long (`waits[k]` per performance, `wait` their sum — in practice only the first can wait) and the click queues a
 * `wait` entry before that `act` (outside Loop mode `actNow` pays it). The mana check counts the wait.
 *
 * ⛓ Elsewhere (AN-EXITS-1, ⚖ the maintainer 2026-12-11). A node whose region is not where the queue ends (or the player
 * stands) is planned with the MOVES of the cheapest path there (`moves`: each `{exitId, label, cost}`, an act of its
 * own), then the node; `elsewhere` names the region. The click does not take them unasked: it shows the route dialog
 * (routeDialog.js) and does them only on Accept. An exit node is planned the same way: the path to the region it
 * leaves, then the exit itself (`exitId`). No way there: refused `no-way` ("There is no open way to … yet.").
 *
 * ⛔ Mana. A node short ONLY of mana is `blocked` ("not enough mana") and is refused: a click never starts a
 * performance it cannot finish (⚖ Q1 lets the panel's own "Queue act" do that deliberately: it drains the pool into
 * region XP and ends the loop).
 *
 * Pure: no registry, no DOM, no I/O.
 */

import {
    exitPriceOf, formatClock, formatPoolTime, moveBy, perform, priceOf, standsIn, waitOf, whyNot, whyNotMove,
} from './actionModel.js';
import { noOpenWayText } from './regionWords.js';
import { hopsBetween } from './actionLoopBot.js';
import { NODE_STATES, exitStateOf, nodeStateOf, queueEndState } from './nodeStates.js';
import { NOT_NOW, SHOWN, maskWhy } from './knownHours.js';

/** The refusal codes `planPerform` adds to the node states' own. */
export const PERFORM_REFUSALS = Object.freeze({
    noWorld: 'no-world',
    unknownNode: 'unknown-node',
    start: 'start',
    undiscovered: 'undiscovered',
    notReached: 'not-reached',
    done: 'done',
    blocked: 'blocked',
    queueStops: 'queue-stops',
    noRoute: 'no-route',
    // AN-EXITS-1: no path over the exits leads to the node's region.
    noWay: 'no-way',
    // AN-HOURS-1: the case keeps the node's window or `after` back: refused, no reason given, no wait.
    notNow: NOT_NOW.code,
});

/** "still to clear: A (0/1), B (1/2)" for the `after` set of node `i` closest to cleared, in `state`. */
export function unclearedAfterTextOf(model, state, i) {
    const t = model.nodes[i];
    if (!t?.after?.length) return 'it has no way in';
    const missing = t.after.map((set) => set.filter((m) => state.counts[m] < model.nodes[m].limit));
    const best = missing.reduce((a, b) => (b.length < a.length ? b : a));
    return `still to clear: ${best.map((m) => `${model.nodes[m].name} (${state.counts[m]}/${model.nodes[m].limit})`).join(', ')}`;
}

/**
 * Where a queue ends: the destination of its last `regionMove`, else `fallback` (the player's region).
 * @param {object[]} path - gameState path entries
 */
export function queueEndRegion(path, fallback = null) {
    for (let k = (path?.length ?? 0) - 1; k >= 0; k--) {
        if (path[k]?.type === 'regionMove') return path[k].destinationRegion;
    }
    return fallback;
}

/**
 * The plan of performing node `nodeId` once, or every remaining time.
 * @param {object} model - the runtime model (`actionModel`'s shape)
 * @param {object} input
 * @param {object} input.live            the live LoopState, its `mana` the pool's (Infinity: not modelled)
 * @param {object[]} [input.queue]       the Loops queue (`[]` outside Loop mode)
 * @param {number[]} [input.costs]       live prices by node index
 * @param {(id: string) => boolean} [input.isDiscovered]
 * @param {string|null} input.at         where the queue ends (Loop mode) or the player stands
 * @param {string[]} [input.startRegions] the loop start regions (`Menu`): a hop from one goes to the start node
 * @param {string} [input.unit]          the pool's unit for the texts ("h"; default none)
 * @param {(i: number) => {window: boolean, after: boolean}} [input.hidden]  AN-HOURS-1: what the case keeps back
 *   (knownHours.js): a node whose hidden window is early or late, or whose hidden `after` is not cleared, is refused
 *   "not now" (`not-now`), with no reason and no wait; default nothing hidden
 * @param {string} nodeId
 * @param {{times?: 1 | 'remaining'}} [opts]
 * @returns {{ok: false, code: string, text: string, state?: string}
 *   | {ok: true, nodeId: string, name: string, hops: Array<{from: string, to: string, exit: string}>, acts: number,
 *      wanted: number, capped: null | {by: string, text: string}, text: string}}
 */
export function planPerform(model, input, nodeId, { times = 1 } = {}) {
    if (!model) return { ok: false, code: PERFORM_REFUSALS.noWorld, text: 'no ActionNodes world is loaded' };
    // AN-EXITS-1: an exit node is planned as a move.
    if (model.regioned && model.exitIx.has(nodeId)) return planMove(model, input, nodeId);
    const i = model.nodeIx.get(nodeId);
    if (i === undefined) return { ok: false, code: PERFORM_REFUSALS.unknownNode, text: `'${nodeId}' is not a node of this world` };
    const node = model.nodes[i];
    const { live, queue = [], costs, isDiscovered = () => true, hidden = () => SHOWN } = input ?? {};
    const amount = amountOf(model, input);
    const end = queueEndState(model, live, queue, { costs, hidden });
    if (end.stoppedAt) return queueStopsRefusal(model, end);
    const state = end.state;
    const st = nodeStateOf(model, state, i, { costs, isDiscovered, hidden });
    const told = hidden(i) ?? SHOWN;
    const refuse = (code, text) => ({ ok: false, code, text, state: st.state });
    if (st.state === NODE_STATES.UNDISCOVERED) return refuse(PERFORM_REFUSALS.undiscovered, 'this node is not discovered yet');
    if (i === model.startIndex) return refuse(PERFORM_REFUSALS.start, `${node.name} is the start: it has no action`);
    if (st.state === NODE_STATES.NOT_REACHED && told.after) return refuse(PERFORM_REFUSALS.notNow, NOT_NOW.text);
    if (st.unmet?.code === NOT_NOW.code) return refuse(PERFORM_REFUSALS.notNow, NOT_NOW.text);
    if (st.state === NODE_STATES.NOT_REACHED) {
        return refuse(PERFORM_REFUSALS.notReached, `${node.name} is not reached this loop: ${unclearedAfterTextOf(model, state, i)}`);
    }
    if (st.state === NODE_STATES.DONE) return refuse(PERFORM_REFUSALS.done, `${node.name} is done this loop (${st.count}/${st.limit})`);
    // AN-EXITS-1: the moves there (none where the loop stands); no way: the no-way dialog.
    const region = model.regioned ? (node.region ?? -1) : -1;
    const way = movesTo(model, state, region);
    if (!way) return { ...refuse(PERFORM_REFUSALS.noWay, noOpenWayText(model.regions[region].name)), region: model.regions[region].id, regionName: model.regions[region].name };
    if (st.state === NODE_STATES.BLOCKED) {
        return { ...refuse(PERFORM_REFUSALS.blocked, `${node.name}: ${st.unmet?.text ?? 'blocked'}`), ...way.view };
    }

    // The performances, capped by what the state after the moves allows.
    const wanted = times === 'remaining' ? Math.max(0, node.limit - st.count) : 1;
    let s = way.state;
    let acts = 0;
    let capped = null;
    const waits = [];
    const prices = [];
    while (acts < wanted) {
        // AN-HOURS-1: a later performance that would wait for (or miss) a hidden window stops the plan, "not now".
        const why = maskWhy(whyNot(model, s, i, { costs, ignoreMana: !Number.isFinite(s.mana) }), told, waitOf(model, s, i));
        if (why) {
            capped = { by: why.code, text: why.text };
            break;
        }
        waits.push(waitOf(model, s, i));
        prices.push(priceOf(model, i, costs));
        s = perform(model, s, i, { costs });
        acts += 1;
    }
    const routed = routeOfHops(model, input, state, [...way.moves.map((m) => m.exitId), nodeId]);
    if (!routed.ok) return refuse(PERFORM_REFUSALS.noRoute, routed.text);
    const wait = waits.reduce((a, b) => a + b, 0);
    const hopCount = routed.legs.reduce((n, leg) => n + leg.length, 0);
    const route = hopCount ? `${hopCount} hop(s), then ` : '';
    // AN-EXITS-1: each move by its exit's label (no new words: the labels are the data's, "Go to …" by default).
    const moveText = way.moves.map((m) => `${m.label}, then `).join('');
    const waitText = wait > 0 ? `waits ${amount(wait)} (opens ${formatClock(model, node.from)}), then ` : '';
    const text = capped
        ? `${route}${moveText}${waitText}${node.name} ×${acts} of the ${wanted} left (stopped: ${capped.text})`
        : `${route}${moveText}${waitText}${node.name} ×${acts}`;
    return {
        ok: true, nodeId, name: node.name, hops: routed.legs.flat(), legs: routed.legs, acts, wanted, capped, text, waits, wait,
        prices, ...(model.regioned ? way.view : {}),
    };
}

/** The pool's amount printer for a plan's texts. */
const amountOf = (model, input) => (n) => formatPoolTime(n, { unit: input?.unit ?? '', minutesPerUnit: model?.clock?.minutesPerUnit });

/** A queue that already stops early: nothing after its stop would run. */
function queueStopsRefusal(model, end) {
    const stop = model.nodes[model.nodeIx.get(end.stoppedAt.nodeId)]?.name
        ?? model.exits?.[model.exitIx?.get(end.stoppedAt.nodeId)]?.label ?? end.stoppedAt.nodeId;
    return {
        ok: false, code: PERFORM_REFUSALS.queueStops,
        text: `the queue already stops at ${stop} (${end.stoppedAt.text}): nothing after it would run`,
    };
}

/**
 * AN-EXITS-1: the moves of the cheapest path from where `state` stands to region `region` (-1: none needed), each
 * `{exitId, label, cost}`, with the state after them (mana aside: the dialog shows the whole; the plan's own checks
 * decide). Null: no way. `view` is what the plan carries for the dialog: `moves`, and `elsewhere` (the region's id and
 * name) when there is any move.
 */
function movesTo(model, state, region) {
    const from = standsIn(model, state);
    if (region < 0 || from < 0 || region === from) return { moves: [], state, view: { moves: [] } };
    const path = model.paths[from][region];
    if (!path) return null;
    let s = state;
    const moves = path.moves.map((e) => {
        const x = model.exits[e];
        s = moveBy(model, s, e);
        return { exitId: x.id, label: x.label, cost: exitPriceOf(model, e) };
    });
    const r = model.regions[region];
    return { moves, state: s, view: { moves, elsewhere: { region: r.id, name: r.name } } };
}

/**
 * The free hops before each act of a plan (`targets`: the exit nodes of its moves, then the node), from where the
 * queue ends; `legs[k]` the hops to `targets[k]`. From the loop start (`Menu`, not a node) the first hop is
 * `Menu → start`. `{ok, legs}` or `{ok: false, text}`.
 */
function routeOfHops(model, input, state, targets) {
    const { at = null, startRegions = [] } = input ?? {};
    const startNode = model.nodes[model.startIndex].id;
    const isPlace = (id) => model.nodeIx.has(id) || !!model.exitIx?.has(id);
    const legs = [];
    let from = at;
    let lead = [];
    if (!isPlace(from) && from !== targets[0]) {
        if (from === null || !startRegions.includes(from)) {
            const t = targets[targets.length - 1];
            const name = model.nodes[model.nodeIx.get(t)]?.name ?? model.exits?.[model.exitIx?.get(t)]?.label ?? t;
            return { ok: false, text: `no route to ${name}: the queue ends in ${from ?? 'no region'}, not on a node` };
        }
        lead = [{ from, to: startNode, exit: `${from} -> ${startNode}` }];
        from = startNode;
    }
    for (const t of targets) {
        const hops = hopsBetween(model, state, from, t);
        if (!hops) return { ok: false, text: `no open route from ${from} to ${t}` };
        legs.push([...lead, ...hops]);
        lead = [];
        from = t;
    }
    return { ok: true, legs };
}

/**
 * AN-EXITS-1: the plan of taking exit node `exitId` once: the moves to the region it leaves (none where the loop
 * stands), then the exit itself. Refused when no way leads there, or the pool cannot cover the whole (`blocked`, "not
 * enough …", as a node short of mana).
 */
function planMove(model, input, exitId) {
    const e = model.exitIx.get(exitId);
    const x = model.exits[e];
    const { live, queue = [], costs, isDiscovered = () => true } = input ?? {};
    const end = queueEndState(model, live, queue, { costs });
    if (end.stoppedAt) return queueStopsRefusal(model, end);
    const state = end.state;
    const st = exitStateOf(model, state, e, { isDiscovered });
    const refuse = (code, text) => ({ ok: false, code, text, state: st.state });
    if (st.state === NODE_STATES.UNDISCOVERED) return refuse(PERFORM_REFUSALS.undiscovered, 'this node is not discovered yet');
    const way = movesTo(model, state, x.from);
    if (!way) return { ...refuse(PERFORM_REFUSALS.noWay, noOpenWayText(model.regions[x.from].name)), region: model.regions[x.from].id, regionName: model.regions[x.from].name };
    if (st.state === NODE_STATES.BLOCKED) return { ...refuse(PERFORM_REFUSALS.blocked, `${x.label}: ${st.unmet?.text ?? 'blocked'}`), ...way.view };
    const why = whyNotMove(model, way.state, e, { ignoreMana: !Number.isFinite(way.state.mana) });
    if (why) return { ...refuse(PERFORM_REFUSALS.blocked, `${x.label}: ${why.text}`), ...way.view };
    const routed = routeOfHops(model, input, state, [...way.moves.map((m) => m.exitId), exitId]);
    if (!routed.ok) return refuse(PERFORM_REFUSALS.noRoute, routed.text);
    const hopCount = routed.legs.reduce((n, leg) => n + leg.length, 0);
    const text = `${hopCount ? `${hopCount} hop(s), then ` : ''}${way.moves.map((m) => `${m.label}, then `).join('')}${x.label}`;
    return {
        ok: true, nodeId: exitId, exitId, name: x.label, hops: routed.legs.flat(), legs: routed.legs, acts: 1, wanted: 1,
        capped: null, text, waits: [0], wait: 0, prices: [exitPriceOf(model, e)], ...way.view,
    };
}

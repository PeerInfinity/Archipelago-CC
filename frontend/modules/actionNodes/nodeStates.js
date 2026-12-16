/**
 * actionNodes/nodeStates — **THE VISUAL STATE OF EVERY NODE** (design §4 "The visual states"; slice AN-3a).
 *
 * One pure function over the node data (a model in `actionModel`'s shape: the runtime's `runtimeModelOf`, or
 * `buildActionModel`) and one loop state. Each node is exactly one of:
 *
 * | state          | meaning                                                                                       |
 * |----------------|-----------------------------------------------------------------------------------------------|
 * | `undiscovered` | the discovery module has not discovered its region: the card shows the discovery placeholder |
 * | `not-reached`  | no `after` set is cleared this loop                                                           |
 * | `done`         | its limit is used up this loop (the start, cleared from the beginning, is always `done`)      |
 * | `blocked`      | reached, performances left, a requirement unmet — `unmet` names it. Short ONLY of mana:       |
 * |                | `blocked` with "not enough mana" (it can still be queued, ⚖ Q1)                               |
 * | `ready`        | reached, performances left, every requirement met, the mana covers it                         |
 *
 * Precedence is the table's order: discovery first (an undiscovered node reveals nothing, not even "not reached"),
 * then reach, then the limit, then requirements, then mana.
 *
 * ⛓ WHICH STATE (design §4): while a queue is being PLANNED the states are computed for the END of the queue
 * (`queueEndState`), so each click shows what the next click can do; while it RUNS they follow the live state.
 * `viewStateOf` makes that choice.
 *
 * Pure: no registry, no DOM, no I/O.
 */

import {
    applyWait, costVia, exitPriceOf, formatClock, isReached, moveBy, perform, poolWordOf, priceOf, routeThen, waitOf, whyNot,
    whyNotMove,
} from './actionModel.js';
import { noOpenWayText } from './regionWords.js';
import { NOT_NOW, SHOWN, maskWhy } from './knownHours.js';

/** Every state, in precedence order. */
export const NODE_STATES = Object.freeze({
    UNDISCOVERED: 'undiscovered',
    NOT_REACHED: 'not-reached',
    DONE: 'done',
    BLOCKED: 'blocked',
    READY: 'ready',
});

/** The `unmet.code` of a node short only of mana, and its text (design §4: "not enough mana"). */
export const NOT_ENOUGH_MANA = Object.freeze({ code: 'mana', text: 'not enough mana' });

/** The same, in the world's pool name (AN-TIME-2: "not enough time"); exactly `NOT_ENOUGH_MANA` with no `pool`. */
export function notEnoughOf(model) {
    return { code: NOT_ENOUGH_MANA.code, text: `not enough ${poolWordOf(model)}` };
}

const EPSILON = 1e-9;

/**
 * The state of node `i`.
 * @param {object} model - actionModel's shape
 * @param {object} state - a LoopState: `{counts, stats, resources, mana}` (mana may be Infinity: not modelled)
 * @param {number} i
 * @param {object} [opts]
 * @param {number[]} [opts.costs]               live prices by node index (default: each node's `time`)
 * @param {(nodeId: string) => boolean} [opts.isDiscovered]   default: every node is
 * @param {(i: number) => {window: boolean, after: boolean}} [opts.hidden]  AN-HOURS-1: what the case keeps back of node
 *   `i` (knownHours.js). A hidden window that is early or late is `blocked` "not now" (an early one is refused, not
 *   waited for, so it is never `ready`), with no `wait`; default: nothing hidden
 * @returns {{state: string, unmet: null | {code: string, text: string}, count: number, limit: number, price: number,
 *   wait?: number}} `wait` (AN-TIME-2, a windowed world only): how long a performance would wait first
 *
 * ⛓ ELSEWHERE (AN-EXITS-1, ⚖ D4): a node in another region than where `state` stands is judged as if the loop had
 * gone there by the cheapest path first (`routeThen`; its click asks before it goes), and is `ready` when the moves
 * and the node together fit the pool. `price` stays the node's own: no move is in it. With no way there: `blocked`,
 * "There is no open way to … yet."
 */
export function nodeStateOf(model, state, i, { costs, isDiscovered = () => true, hidden = () => SHOWN } = {}) {
    const node = model.nodes[i];
    const base = { count: state.counts[i] ?? 0, limit: node.limit, price: priceOf(model, i, costs) };
    const there = model.regioned && i !== model.startIndex ? routeThen(model, state, i, { ignoreMana: true }) : state;
    if (model.windowed) base.wait = waitOf(model, there ?? state, i);
    const out = (s, unmet = null) => ({ ...base, state: s, unmet });
    if (!isDiscovered(node.id)) return out(NODE_STATES.UNDISCOVERED);
    if (i === model.startIndex) return out(NODE_STATES.DONE);
    if (!isReached(model, state, i)) return out(NODE_STATES.NOT_REACHED);
    if (base.count >= node.limit) return out(NODE_STATES.DONE);
    if (!there) return out(NODE_STATES.BLOCKED, { code: 'no-way', text: noOpenWayText(model.regions[node.region].name) });
    const raw = whyNot(model, there, i, { costs, ignoreMana: true });
    const why = maskWhy(raw, hidden(i) ?? SHOWN, base.wait ?? 0);
    if (why === NOT_NOW) return { ...out(NODE_STATES.BLOCKED, { ...NOT_NOW }), ...(model.windowed ? { wait: 0 } : {}) };
    if (why) return out(NODE_STATES.BLOCKED, { code: why.code, text: why.text });
    const whole = model.regioned ? costVia(model, state, i, { costs }) : base.price + (base.wait ?? 0);
    if (state.mana <= EPSILON || state.mana + EPSILON < whole) return out(NODE_STATES.BLOCKED, notEnoughOf(model));
    return out(NODE_STATES.READY);
}

/**
 * AN-EXITS-1: the state of exit node `e` — `ready` when the loop can take it (from where it stands, or after the
 * cheapest path to the region it leaves, as for a node elsewhere), `blocked` when the pool cannot cover it ("not
 * enough …") or no way leads to where it leaves from. Never `done` or `not-reached`: a move can always be made again.
 * `{state, unmet, count: 0, limit: Infinity, price}` (the price is its own cost).
 */
export function exitStateOf(model, state, e, { exitCosts, isDiscovered = () => true } = {}) {
    const x = model.exits[e];
    const base = { count: 0, limit: Number.POSITIVE_INFINITY, price: exitPriceOf(model, e, exitCosts) };
    const out = (s, unmet = null) => ({ ...base, state: s, unmet });
    if (!isDiscovered(x.id)) return out(NODE_STATES.UNDISCOVERED);
    const path = model.paths[state.at ?? model.travelStart][x.from];
    if (!path) return out(NODE_STATES.BLOCKED, { code: 'no-way', text: noOpenWayText(model.regions[x.from].name) });
    let s = state;
    for (const m of path.moves) s = moveBy(model, s, m, { exitCosts });
    const whole = (s.clock ?? 0) - (state.clock ?? 0) + base.price;
    if (state.mana <= EPSILON || state.mana + EPSILON < whole) return out(NODE_STATES.BLOCKED, notEnoughOf(model));
    return out(NODE_STATES.READY);
}

/**
 * The state of every node, keyed by node id.
 * @returns {Object<string, ReturnType<typeof nodeStateOf>>}
 */
export function nodeStates(model, state, opts = {}) {
    // `opts.hidden` (AN-HOURS-1) is passed through to each node's `nodeStateOf`. AN-EXITS-1: every exit node too.
    return Object.fromEntries([
        ...model.nodes.map((n, i) => [n.id, nodeStateOf(model, state, i, opts)]),
        ...(model.regioned ? model.exits.map((x, e) => [x.id, exitStateOf(model, state, e, opts)]) : []),
    ]);
}

/**
 * The loop state at the END of a queue: every not-yet-completed `act` entry applied, in order, from `start`. A free
 * move between nodes changes nothing (A10); a move between REGIONS (AN-EXITS-1: an `act` on an exit node) pays its
 * cost and changes where the loop stands. A `wait` entry (AN-TIME-2) moves the clock and pays the pool; an `act` that would
 * still start before its window opens stops the walk as the start gate does (`too-early`). The walk stops where the queue would stop: at an act the start gate refuses (not
 * reached, limit, a requirement) — Loops stops the queue there — or at one the mana cannot finish (⚖ Q1: started
 * short, it does not complete and the loop ends).
 *
 * @param {object} model
 * @param {object} start - the live LoopState (its `mana` the pool's)
 * @param {Array<object>} entries - Loops queue entries (`{type, actionName, sourceRegion, params, completed}`)
 * @param {object} [opts]
 * @param {number[]} [opts.costs]
 * @param {string} [opts.actName='act']
 * @param {(i: number) => {window: boolean, after: boolean}} [opts.hidden]  AN-HOURS-1: a stop at a node whose window or
 *   `after` the case keeps back says "not now" (knownHours.js); where the walk stops is unchanged
 * @returns {{state: object, applied: number, stoppedAt: null | {nodeId: string, code: string, text: string}}}
 */
export function queueEndState(model, start, entries, { costs, actName = 'act', waitName = 'wait', hidden = () => SHOWN } = {}) {
    let state = start;
    let applied = 0;
    for (const e of entries ?? []) {
        if (e?.completed || e?.type !== 'customAction') continue;
        if (e.actionName === waitName) {
            state = applyWait(model, state, e.params?.units);
            continue;
        }
        if (e.actionName !== actName) continue;
        // AN-EXITS-1: a move (an `act` on an exit node) stops the walk where the start gate would refuse it.
        const exitIx = model.regioned ? model.exitIx.get(e.params?.exit ?? e.sourceRegion) : undefined;
        if (exitIx !== undefined) {
            const whyMove = whyNotMove(model, state, exitIx, { ignoreMana: !Number.isFinite(state.mana) });
            if (whyMove) return { state, applied, stoppedAt: { nodeId: model.exits[exitIx].id, code: whyMove.code, text: whyMove.text } };
            state = moveBy(model, state, exitIx);
            applied += 1;
            continue;
        }
        const nodeId = e.params?.nodeId ?? e.sourceRegion;
        const i = model.nodeIx.get(nodeId);
        if (i === undefined) continue;
        const why = whyNot(model, state, i, { costs, ignoreMana: !Number.isFinite(state.mana) });
        if (why) {
            const told = maskWhy(why, hidden(i) ?? SHOWN);
            return { state, applied, stoppedAt: { nodeId, code: told.code, text: told.text } };
        }
        if (waitOf(model, state, i) > 0) {
            if ((hidden(i) ?? SHOWN).window) return { state, applied, stoppedAt: { nodeId, ...NOT_NOW } };
            const text = `opens at ${formatClock(model, model.nodes[i].from)}: queue a wait first`;
            return { state, applied, stoppedAt: { nodeId, code: 'too-early', text } };
        }
        state = perform(model, state, i, { costs });
        applied += 1;
    }
    return { state, applied, stoppedAt: null };
}

/**
 * The state the card shows (design §4): the live state while the queue runs, else the end of the queue.
 * @param {object} model
 * @param {object} live - the live LoopState
 * @param {object} [opts]
 * @param {boolean} [opts.running]   the Loops queue is being processed (not paused, not idle)
 * @param {Array<object>} [opts.queue]
 * @param {number[]} [opts.costs]
 * @returns {{state: object, basis: 'live' | 'queue-end', stoppedAt: object|null}}
 */
export function viewStateOf(model, live, { running = false, queue = [], costs, hidden } = {}) {
    if (running) return { state: live, basis: 'live', stoppedAt: null };
    const end = queueEndState(model, live, queue, { costs, hidden });
    return { state: end.state, basis: end.applied ? 'queue-end' : 'live', stoppedAt: end.stoppedAt };
}

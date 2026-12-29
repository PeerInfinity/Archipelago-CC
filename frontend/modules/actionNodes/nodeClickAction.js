/**
 * actionNodes/nodeClickAction — **THE CLICK (`actionNodes.act`, perform ONCE) AND THE "PERFORM ALL REMAINING" BUTTON'S
 * EFFECT** (slice AN-3b).
 *
 * ⚖ the maintainer 2026-11-17T21:35:22Z: the default click performs ONCE; a separate button on a repeatable node performs all
 * remaining; no right click.
 *
 * `performNode(deps, nodeId, {times, panelId})` is the one effect behind both:
 *   1. the plan (`nodePerformPlan.planPerform`) over the runtime's model, the live state, the Loops queue (Loop mode
 *      only), the live prices, discovery, and where the queue ends (Loop mode) or the player stands;
 *   2. a refusal → nothing changes, the refusal is returned (and kept as `lastPerformResult`) by name;
 *   2b. AN-EXITS-1: a node (or exit node) in another region than where the queue ends / the player stands asks
 *      first (routeDialog.js: the moves of the cheapest path, the action, the total; Accept / Cancel). Only Accept
 *      goes on; the answer comes later (`lastPerformResult` then holds what was done). No way, or a route the pool
 *      cannot cover: the dialog says so, [OK], and nothing changes;
 *   3. IN Loop mode it QUEUES: the step `Menu → start` (when the queue is still there) as a `user:regionMove` under the
 *      planning source `actionNodes-plan-<panelId>`
 *      (`loops/loopModeExemptions.js` classifies it as planning, as `regionView-path-*` is: the path appends it and the
 *      strict gate lets it through), then one `act` entry per performance (`gameState.addCustomAction`);
 *      OUTSIDE Loop mode it does what that queue would do, AT ONCE: the same moves, then `runtime.actNow` per
 *      performance (which charges the shared pool), stopping at the first that does not complete.
 *
 * The click action is in the click-actions registry (`regionView/clickActions.js`) from the start and SHOWN only while an
 * ActionNodes world is loaded. It is on in the Region Graph until the player turns it off (`initial`; ⚖ the maintainer
 * 2026-11-17T21:35:22Z), and off in the Region Map, where one cell is a whole region. While on it runs INSTEAD of the
 * route ("extend path", `replaces`), whose steps a refused action would leave in the queue. A click on a region that is
 * no node (`Menu`, the Case, another substrate's) is not its own (`appliesTo`): the route runs there as ever.
 */

import { BUILT_IN_IDS, clickActionsChanged, getClickAction, registerClickAction } from '../regionView/clickActions.js';
import { ACT_ACTION } from './actionGraphCompiler.js';
import { WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';
import { formatClock } from './actionModel.js';
import { NODE_STATES } from './nodeStates.js';
import { PERFORM_REFUSALS, planPerform, wayIn } from './nodePerformPlan.js';
import { asksTheRoute, routeDialogOf, showRouteDialog } from './routeDialog.js';
import { ROUTE_ACCEPT } from './regionWords.js';

export const ACT_CLICK_ID = 'actionNodes.act';
export const ACT_CLICK_OWNER = 'actionNodes';

/** The `source` prefix of the moves this module queues in Loop mode (`loops/loopModeExemptions.js` plans on it). */
export const PLAN_SOURCE_PREFIX = 'actionNodes-plan';

/** The `source` of a move queued from `panelId` ('regionGraph', 'regionMap', 'nodeCard'). */
export function planSourceFor(panelId) {
    return `${PLAN_SOURCE_PREFIX}-${panelId ?? 'unknown'}`;
}

let _last = null;

/** The last `performNode` answer (tests and the console read it). */
export function lastPerformResult() {
    return _last;
}

/**
 * Perform (or queue) node `nodeId` once or every remaining time.
 * @param {object} deps
 * @param {object} deps.runtime                       the ActionNodes runtime
 * @param {() => object|null} deps.gameState
 * @param {() => object|null} [deps.loopState]        `getActionQueue()`
 * @param {(id: string) => boolean} [deps.isDiscovered]
 * @param {object|null} deps.dispatcher               publishes `user:regionMove`
 * @param {(r: object) => void} [deps.onResult]       told every answer (index.js logs a refusal)
 * @param {(dialog: object) => (string|Promise<string>)} [deps.askRoute]  AN-EXITS-1: shows the route dialog and answers
 *   with the button pressed (default `routeDialog.showRouteDialog`; tests answer it)
 * @param {string} nodeId
 * @param {{times?: 1|'remaining', panelId?: string, from?: string|null, write?: (edit: () => object) => object|undefined}} [opts]
 *   `from`: the loop's start region, for a click whose action takes the place of the whole queue (Loop mode): it is planned
 *   as at the start of a loop with an empty queue. `write` does the writing, once it is known what will be written; it may
 *   ask the player first, and then answers undefined.
 *   `block`: the place in the queue a click was made at (`loopState._blockForGame`): the action goes there
 * @returns {object} the plan's answer plus what was done: `{ok, ..., loopMode, queued?, performed?}`
 */
export function performNode(deps, nodeId, { times = 1, panelId = 'unknown', from = null, block = null, write = (edit) => edit() } = {}) {
    const { runtime } = deps;
    const gs = deps.gameState?.() ?? null;
    const loopMode = gs?.isLoopModeActive === true;
    const done = (r) => {
        _last = { ...r, nodeId, times, panelId, loopMode };
        try { deps.onResult?.(_last); } catch { /* a listener must not break the click */ }
        return _last;
    };
    if (!runtime?.isLoaded?.()) return done({ ok: false, code: 'no-world', text: 'no ActionNodes world is loaded' });
    if (block) return performInBlock(deps, gs, nodeId, block, done);
    const plan = planPerform(runtime.toldModel?.() ?? runtime.model, planInputOf(deps, gs, loopMode, from), nodeId, { times });
    const carry = () => write(() => done(carryOut(deps, gs, loopMode, plan, panelId))) ?? done({ ...plan, ok: false, code: 'new-loop-asked', text: null });
    // AN-EXITS-1: an action elsewhere is never gone to unasked — the route dialog asks first (or says there is no
    // way, or that the whole route cannot be paid for). Only Accept does the moves and the action.
    if (asksTheRoute(plan)) {
        const dialog = routeDialogOf(runtime.toldModel?.() ?? runtime.model, { ...plan, nodeId: plan.nodeId ?? nodeId }, { amount: (n) => (runtime.formatAmount ? runtime.formatAmount(n) : String(n)) });
        const ask = deps.askRoute ?? showRouteDialog;
        const asked = done({ ...plan, ok: false, code: plan.ok ? 'route-asked' : plan.code, ...(plan.ok ? { text: dialog.lines[0] } : {}), dialog });
        if (plan.ok) {
            Promise.resolve(ask(dialog)).then((answer) => {
                if (answer === ROUTE_ACCEPT) carry();
                else done({ ...plan, ok: false, code: 'route-cancelled', text: 'the route was not taken', dialog });
            }, () => {});
        } else {
            Promise.resolve(ask(dialog)).catch(() => {});
        }
        return asked;
    }
    if (!plan.ok) return done(plan);
    return carry();
}

/**
 * One performance at a place in the Loops queue: planned from what is played before it, put in with its wait. The place is in the
 * node's own region, so no move is needed and no route asked for. It is refused also when the rest of the queue performs the node
 * as often as a loop allows. In a block that nothing leads to there is no plan: the act stays there unplayed until something does.
 */
function performInBlock(deps, gs, nodeId, block, done) {
    const { runtime } = deps;
    const model = runtime.toldModel?.() ?? runtime.model;
    const input = { ...planInputOf(deps, gs, true, block.passed ? gs.getCurrentRegion() : null), queue: block.before, at: nodeId };
    const node = runtime.node(nodeId);
    const name = runtime.toldName(nodeId);
    const plan = !block.grey ? planPerform(model, input, nodeId)
        : input.isDiscovered(nodeId) ? { ok: true, nodeId, name, waits: [0], text: name }
            : { ok: false, code: PERFORM_REFUSALS.undiscovered, text: 'this node is not discovered yet' };
    if (!plan.ok) return done(plan);
    const queued = block.queue.filter((e) => !e.completed && e.actionName === ACT_ACTION && e.params?.nodeId === nodeId).length;
    const count = (input.live.counts[runtime.nodeIndex(nodeId)] ?? 0) + queued;
    if (count >= node.limit) return done({ ...plan, ok: false, code: PERFORM_REFUSALS.done, text: `${name} is done this loop (${count}/${node.limit})` });
    const waited = plan.waits[0];
    let answer = null;
    block.add([
        ...(waited > 0 ? [{ action: WAIT_ACTION, params: waitParamsOf(runtime, nodeId, waited) }] : []),
        { action: ACT_ACTION, params: { nodeId, label: node.name, regionName: nodeId } },
    ], (ok) => {
        answer = done(ok === false ? { ...plan, ok: false, code: 'queue-refused', text: 'the queue refused the act', queued: 0 } : { ...plan, ok: true, queued: 1, waited });
    });
    return answer ?? done({ ...plan, ok: false, code: 'new-loop-asked', text: null });
}

/** The Loops queue without the entries that do not fit: they are not played. */
export const queueThatFits = (loopState) => loopState?.fittingQueue?.() ?? loopState?.getActionQueue?.() ?? [];

/**
 * What a plan is made from: the live state, the queue (Loop mode only), and where the queue ends or the player stands; or, with
 * the loop's start region `from`, a new loop and an empty queue.
 */
function planInputOf(deps, gs, loopMode, from = null) {
    const { runtime } = deps;
    const here = gs?.getCurrentRegion?.() ?? null;
    return {
        live: from ? runtime.loopStartViewState() : runtime.liveViewState(),
        queue: loopMode && !from ? queueThatFits(deps.loopState?.()) : [],
        costs: runtime.liveCosts(),
        isDiscovered: deps.isDiscovered ?? (() => true),
        at: from ?? (loopMode ? (gs.getLastRegionInPath?.() ?? here) : here),
        startRegions: gs?.startRegions ?? [],
        unit: runtime.poolUnit?.() ?? '',
        // AN-HOURS-1: what the case keeps back (a learnt box; nothing for any other world).
        ...(runtime.hiddenByIndex ? { hidden: runtime.hiddenByIndex() } : {}),
    };
}

/**
 * AN-PANEL-1: would `performNode` do (or ask the way to) an action now? One walk of the queue for every action: the
 * panel's buttons are grey by it. Always the END of the queue, also while it runs: that is where a queued act goes.
 * @returns {(id: string) => boolean}
 */
export function performable(deps) {
    const { runtime } = deps;
    if (!runtime?.isLoaded?.()) return () => false;
    const gs = deps.gameState?.() ?? null;
    const input = planInputOf(deps, gs, gs?.isLoopModeActive === true);
    if (!wayIn(runtime.model, input, '').ok) return () => false;
    const { states, stoppedAt } = runtime.nodeStates({ queue: input.queue, isDiscovered: input.isDiscovered });
    return (id) => !stoppedAt && states[id]?.state === NODE_STATES.READY;
}

/**
 * Do what a plan says: the step into the world where one is needed (`plan.hops`, a `user:regionMove`), then each
 * move of the route (AN-EXITS-1, an `act` on its exit node), then the node's performances (a `wait` first where one
 * waits). In Loop mode it QUEUES them; outside it does them at once (`runtime.moveNow` / `runtime.actNow`), stopping at
 * the first that does not complete.
 */
function carryOut(deps, gs, loopMode, plan, panelId) {
    const { runtime, dispatcher } = deps;
    const source = planSourceFor(panelId);
    for (const hop of plan.hops ?? []) {
        dispatcher?.publish?.('user:regionMove', {
            sourceRegion: hop.from, targetRegion: hop.to, exitName: hop.exit, source,
        }, { initialTarget: 'bottom' });
    }
    const moves = plan.exitId ? [...(plan.moves ?? []), { exitId: plan.exitId, label: plan.name }] : (plan.moves ?? []);
    const nodeId = plan.exitId ? null : plan.nodeId;
    const label = nodeId ? (runtime.node(nodeId)?.name ?? nodeId) : null;
    if (loopMode) {
        let moved = 0;
        for (const m of moves) {
            if (gs.addCustomAction(ACT_ACTION, { exit: m.exitId, label: m.label, regionName: m.exitId }) === false) {
                return { ...plan, ok: false, code: 'queue-refused', text: `the queue refused the move after ${moved}`, queued: 0, moved };
            }
            moved += 1;
        }
        if (!nodeId) return { ...plan, ok: true, queued: 0, moved };
        let queued = 0;
        let waited = 0;
        for (let k = 0; k < plan.acts; k++) {
            // AN-TIME-2: an early performance is preceded by its `wait` entry (the start gate refuses an early act).
            const w = plan.waits?.[k] ?? 0;
            if (w > 0) {
                const params = waitParamsOf(runtime, nodeId, w);
                if (gs.addCustomAction(WAIT_ACTION, params) === false) break;
                waited += w;
            }
            if (gs.addCustomAction(ACT_ACTION, { nodeId, label, regionName: nodeId }) === false) break;
            queued += 1;
        }
        if (queued < plan.acts) {
            return { ...plan, ok: false, code: 'queue-refused', text: `the queue refused the act after ${queued}`, queued, moved };
        }
        return { ...plan, ok: true, queued, waited, moved };
    }
    let moved = 0;
    for (const m of moves) {
        const r = runtime.moveNow(m.exitId);
        if (!r.completed) return { ...plan, ok: false, code: r.code ?? 'not-moved', text: r.text ?? 'not moved', performed: 0, moved };
        moved += 1;
    }
    if (!nodeId) return { ...plan, ok: true, performed: 0, moved };
    let performed = 0;
    let stop = null;
    for (let k = 0; k < plan.acts; k++) {
        const r = runtime.actNow(nodeId);
        if (!r.completed) { stop = r; break; }
        performed += 1;
    }
    if (stop) return { ...plan, ok: false, code: stop.code ?? 'not-performed', text: stop.text ?? 'not performed', performed, moved };
    return { ...plan, ok: true, performed, moved };
}

/**
 * A `wait` entry's params before node `nodeId`: its length, the node, and the queue row's text
 * ("Wait 1 h (opens 12:00)"; AN-HOURS-1: "Wait 1 h" while the case keeps the node's window back).
 */
export function waitParamsOf(runtime, nodeId, units) {
    const node = runtime.node(nodeId);
    const hidden = runtime.hidden?.(nodeId)?.window === true;
    const opens = node && Number.isFinite(node.from) && !hidden ? ` (opens ${formatClock(runtime.model, node.from)})` : '';
    const amount = runtime.formatAmount ? runtime.formatAmount(units) : String(units);
    return { nodeId, units, regionName: nodeId, label: `Wait ${amount}${opens}` };
}

/**
 * The click action's descriptor. `deps` minus `dispatcher` (the clicking panel's handles bring theirs: `h.dispatcher`).
 */
export function actClickActionDescriptor(deps) {
    return {
        id: ACT_CLICK_ID,
        owner: ACT_CLICK_OWNER,
        label: 'Perform the node\'s action once',
        summary: 'perform once',
        target: 'region',
        kind: 'toggle',
        initial: (panelId) => panelId === 'regionGraph',
        replaces: BUILT_IN_IDS.route,
        shown: () => deps.runtime?.isLoaded?.() === true,
        appliesTo: ({ regionName }) => deps.runtime.nodeIndex(regionName) !== undefined || deps.runtime.exitIndex(regionName) !== undefined,
        run: (h, ctx) => performNode({ ...deps, dispatcher: h?.dispatcher ?? deps.dispatcher ?? null,
            gameState: deps.gameState ?? (() => h?.gameState ?? null) }, ctx.regionName, { times: 1, panelId: ctx.panelId }),
        // ⚖ the maintainer 2026-12-26 (65a1d37d): the panel clicked in says it; a dialog has said it already.
        refusalText: (r) => {
            if (!r || r.ok || r.dialog || r.code === 'unknown-node') return null;
            return r.code === PERFORM_REFUSALS.start ? 'Loops start here: this card has no action.' : r.text ?? null;
        },
    };
}

/** Register the click action (once), or tell the strips that a world was loaded or unloaded: they show it or not. */
export function syncClickAction(deps) {
    if (getClickAction(ACT_CLICK_ID)) clickActionsChanged();
    else registerClickAction(actClickActionDescriptor(deps));
}

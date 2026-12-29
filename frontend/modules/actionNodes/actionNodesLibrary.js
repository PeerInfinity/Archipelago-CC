/**
 * Substrate registry entry for **ActionNodes** (`action_nodes`) — the data half (slice AN-1) and the runtime half
 * (slice AN-2: `loopSupport`, `sharing`).
 *
 * One region is one node, one node is one task: a time cost in mana, stat and resource minimums, results, a limit
 * per loop (design `action-nodes.md`). A world is compiled from a graph document by `actionGraphCompiler.js`, not
 * grown by a layout driver, so this entry declares no build-time hooks.
 *
 * ⛓ WHAT THIS ENTRY DECLARES (AN-2, AN-3a), each backed by `actionNodesRuntime.js`:
 *   - `loopBot.planLoop(context)` (AN-3a): the whole loop's plan for the Playback Bot's loop runner, when every region
 *     of the loaded world is an ActionNodes node (`actionLoopBot.js`; the runner's seam,
 *     `playbackBot/substrateLoopPlanner.js`).
 *   - `loopSupport`: the queue verbs `regionMove`, `act` and (AN-TIME-2) `wait`, ENFORCED (`strictQueueActions`, AN-1b: no explore);
 *     `actionGate`, the start gate Loops asks before an entry
 *     starts; `authoredCosts`, so a cost pass (the pipeline's, the Loops panel's Generate Costs) copies the
 *     compiler's `loop_costs` entries instead of re-pricing them. NOT `manual`: a Manual block parks the queue for
 *     live play, and in Loop mode this substrate's panel QUEUES an `act` (every performance is a queue entry), so a
 *     park would wait for nothing. NOT `record` / `playback`: the strict action gate's pair; the start gate does
 *     that job. NOT `executeVia` / `botActsAtOnce`: they need the playback controller (slice 3).
 *     AN-TIME-2: `pool()`, the loaded world's name and unit for the pool (`{name, unit, amount}`: its `pool`, else "Mana";
 *     AN-UNITS-1 `amount(n)`, `poolAmountOf`: "30 min" in a world counted in half hours, "2 mana" with no unit),
 *     which the Loops and Resources panels show in place of "Mana" (`resourceChannels/poolName.js`), and `clockLine(mana)`, the Resources panel's Time line (null with no
 *     `clock`). On `loopSupport`, not `sharing.mana`: the registry validates `sharing.mana`'s fields (shared/).
 *   - `sharing`: `mana` (outside Loop mode the runtime charges the shared pool itself), `items` (its resources, so a
 *     cross-substrate grant lands in the ledger), `stats` and `resources` (the host ledger keeps them), each list read
 *     from the loaded world.
 *
 * ⛓ WHAT IT DOES NOT DECLARE YET:
 *   - `getPlaybackController`: not needed by the live bot (it plays through the Loops queue).
 *   - The click: AN-3b, a registered click action (after the click-actions series), not a `regionClick` hook.
 *   - `compositeMap.layoutGraph`: with the Region Map panel's click step (the panel is not on main). (AN-REGIONS-1
 *     declares `compositeMap.displayRegionOf` and `alwaysBoxed` for the Region Graph's boxes, and
 *     `loopSupport.placeLine`.)
 *   - `rulesJsonBlocks`: the `action_nodes[p]` block is graph-dependent and written by the compiler, which is the
 *     only producer; no pipeline driver realises an ActionNodes region.
 * The panel named by `panelComponentType` is `actionNodesPanel.js`.
 *
 * Node-importable: no DOM, no panel import (the runtime is pure).
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { REGION_GEOMETRY } from '../procgenCore/regionGeometry.js';
import { SIDE_AGNOSTIC_EXIT_SIDES } from '../procgenCore/exitSides.js';
import { envelopeExitNames, REQUIRED_ENVELOPE_FIELD } from '../procgenCore/sidecarFields.js';
import { ACTION_NODE_KINDS, knowledgeLocationNameOf } from './actionGraph.js';
import { ACTION_NODES_SUBSTRATE_ID, ACT_ACTION, CASE_PAYLOAD_KIND, EXIT_PAYLOAD_KIND } from './actionGraphCompiler.js';
import { poolAmountOf } from './actionModel.js';
import { getActionNodesRuntime } from './actionNodesRuntime.js';
import { planLiveLoop } from './actionLoopBot.js';
import { WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';

/** `{<knowledge id>: {name}}` (AN-TIME-1): a node's required or learned knowledge flags, names resolved. */
const NAMED_FLAGS = Object.freeze({
    type: 'object',
    additionalProperties: Object.freeze({
        type: 'object',
        required: Object.freeze(['name']),
        properties: Object.freeze({ name: Object.freeze({ type: 'string' }) }),
    }),
});

const NAMED_AMOUNTS = Object.freeze({
    type: 'object',
    additionalProperties: Object.freeze({
        type: 'object',
        required: Object.freeze(['name', 'amount']),
        properties: Object.freeze({ name: Object.freeze({ type: 'string' }), amount: Object.freeze({ type: 'integer' }) }),
    }),
});

/**
 * One descriptor per `playable_payload` key `compileActionGraph` writes (`payloadOf`). Every field is derived: the
 * payload is the graph's node entry with its names resolved, and an edit belongs in the graph.
 */
export const ACTION_NODES_SIDECAR_FIELDS = Object.freeze({
    node_id: Object.freeze({
        type: 'string', required: true, derived: true,
        description: 'The node\'s id in its graph, which is also the region name. Written by `compileActionGraph`.',
    }),
    name: Object.freeze({
        type: 'string', required: true, derived: true,
        description: 'The node\'s display name ("Do Chores"); the queue row and the node card show it. Written by `compileActionGraph`.',
    }),
    kind: Object.freeze({
        type: 'string', required: true, derived: true, enum: Object.freeze([...ACTION_NODE_KINDS, CASE_PAYLOAD_KIND, EXIT_PAYLOAD_KIND]),
        description: 'start | action | check | use | goal (design §1), or `case`: the region holding a linked mystery case\'s question locations (AN-MYST-2), or (AN-EXITS-1) `exit`: an exit node, one move between two regions; neither is a node. Written by `compileActionGraph`.',
    }),
    time: Object.freeze({
        type: 'integer', required: true, derived: true,
        description: 'Mana per performance, before any region-XP discount; also `loop_costs[p].regions[<node>].actions.act`. Written by `compileActionGraph`.',
    }),
    limit: Object.freeze({
        type: 'integer', required: true, derived: true,
        description: 'Performances per loop (A16: results after each; exits open after the last). Written by `compileActionGraph`.',
    }),
    requires: Object.freeze({
        type: 'object', required: true, derived: true,
        description: 'Minimums checked before each performance: `{stats, resources}`, each `{<id>: {name, amount}}`, and (AN-TIME-1, only when the node has it) `knowledge`, the flags that must be known, `{<id>: {name}}`, and (AN-MYST-4, only when the node has it) `solved`, the mystery questions that must be solved, `{<question id>: {name: <its location>}}`. Written by `compileActionGraph`.',
        schema: Object.freeze({
            required: Object.freeze(['stats', 'resources']),
            properties: Object.freeze({ stats: NAMED_AMOUNTS, resources: NAMED_AMOUNTS, knowledge: NAMED_FLAGS, solved: NAMED_FLAGS }),
        }),
    }),
    results: Object.freeze({
        type: 'object', required: true, derived: true,
        description: 'Added after each performance: `{stats, resources, mana}` (resources may be negative), and (AN-TIME-1, only when the node has it) `learns`, the knowledge flags it teaches, `{<id>: {name}}`, kept across loops. Written by `compileActionGraph`.',
        schema: Object.freeze({
            required: Object.freeze(['stats', 'resources', 'mana']),
            properties: Object.freeze({
                stats: NAMED_AMOUNTS, resources: NAMED_AMOUNTS, mana: Object.freeze({ type: 'integer' }), learns: NAMED_FLAGS,
            }),
        }),
    }),
    after: Object.freeze({
        type: 'array', required: true, derived: true,
        description: 'The node is reached when every node of one inner set is cleared this loop; empty for the start. Written by `compileActionGraph`.',
        schema: Object.freeze({ items: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }) }),
    }),
    window: Object.freeze({
        type: 'object', derived: true,
        description: 'AN-TIME-1: when a performance may START, `{from?, until?}` in units of time spent this loop; started before `from` it first waits until `from` (the wait paid from the pool); after `until`, too late. Absent on a node with no window. Written by `compileActionGraph`.',
        schema: Object.freeze({
            properties: Object.freeze({ from: Object.freeze({ type: 'integer' }), until: Object.freeze({ type: 'integer' }) }),
        }),
    }),
    shuts: Object.freeze({
        type: 'array', derived: true,
        description: 'AN-EFFECTS-1: the nodes this one shuts for the rest of the loop once performed (the graph\'s `shuts`, node ids). Absent on a node that shuts none. Written by `compileActionGraph`.',
        schema: Object.freeze({ items: Object.freeze({ type: 'string' }) }),
    }),
    region: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-REGIONS-1: the id of the region the node is in (the graph\'s `region`; the start\'s is `travel.start`; an exit node\'s is the region it leaves). AN-EXITS-1: a node elsewhere is reached only by moves (exit nodes) first. Absent in a world without regions. Written by `compileActionGraph`.',
    }),
    from: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-EXITS-1, on an `exit` payload only: the region id the move leaves (its `travel.exits` entry\'s `from`). Written by `compileActionGraph`.',
    }),
    to: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-EXITS-1, on an `exit` payload only: the region id the move goes to. Written by `compileActionGraph`.',
    }),
    to_name: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-EXITS-1, on an `exit` payload only: that region\'s name (`regions[<to>].name`). Written by `compileActionGraph`.',
    }),
    region_name: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-REGIONS-1: that region\'s name (`regions[<id>].name`), the display group the Region Graph boxes the node under and the card and Resources panel say. Absent in a world without regions. Written by `compileActionGraph`.',
    }),
    location: Object.freeze({
        type: 'string', derived: true,
        description: 'The AP location the node carries: a check node\'s or the goal\'s own name. Absent on a node with none. Written by `compileActionGraph`.',
    }),
    position: Object.freeze({
        type: 'object', derived: true,
        description: 'The graph\'s optional `{x, y}` layout hint, copied by `compileActionGraph`.',
        schema: Object.freeze({
            required: Object.freeze(['x', 'y']),
            properties: Object.freeze({ x: Object.freeze({ type: 'number' }), y: Object.freeze({ type: 'number' }) }),
        }),
    }),
    story: Object.freeze({
        type: 'string', derived: true,
        description: 'AN-MYST-2, on the `case` payload only: the linked mystery case\'s story id (`mystery.story`), the one the page\'s solve is asked for. Written by `compileActionGraph`.',
    }),
    questions: Object.freeze({
        type: 'array', derived: true,
        description: 'AN-MYST-2, on the `case` payload only: each question of the linked mystery case, `{question, location, goal, ways: [{items, requires}]}` — its id, its AP location (checked only by the mystery page\'s solve), whether it is the goal, and its ways in ITEM names, from the case\'s own logic (its export). Written by `compileActionGraph`.',
        schema: Object.freeze({
            items: Object.freeze({
                type: 'object',
                required: Object.freeze(['question', 'location', 'goal', 'ways']),
                properties: Object.freeze({
                    question: Object.freeze({ type: 'string' }),
                    location: Object.freeze({ type: 'string' }),
                    goal: Object.freeze({ type: 'boolean' }),
                    ways: Object.freeze({
                        type: 'array',
                        items: Object.freeze({
                            type: 'object',
                            required: Object.freeze(['items', 'requires']),
                            properties: Object.freeze({
                                items: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
                                requires: Object.freeze({ type: 'array', items: Object.freeze({ type: 'string' }) }),
                            }),
                        }),
                    }),
                }),
            }),
        }),
    }),
    exits: REQUIRED_ENVELOPE_FIELD,
});

/**
 * The payload's location names: the AP location it carries (or none), then (AN-TIME-1) one EVENT location per
 * knowledge flag it teaches, named as the compiler names them (`knowledgeLocationNameOf`).
 */
export function actionNodesApLocationNames(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const own = typeof payload.location === 'string' && payload.location ? [payload.location] : [];
    // AN-MYST-2: the Case region's locations are its questions'.
    if (payload.kind === CASE_PAYLOAD_KIND) return [...own, ...(payload.questions ?? []).map((q) => q.location)];
    const learns = payload.results?.learns && typeof payload.results.learns === 'object' ? Object.values(payload.results.learns) : [];
    return [...own, ...learns.map((f) => knowledgeLocationNameOf(payload.name, f.name))];
}

/** The warehouse's world for one node: the payload, with `exits` as a Map keyed by exit name. */
export function deserializeActionNode(payload) {
    if (!payload || typeof payload !== 'object' || typeof payload.node_id !== 'string') {
        throw new Error('action_nodes: a playable_payload needs a node_id');
    }
    const exits = new Map((payload.exits ?? []).map((e) => [e.exitName ?? e.exit_id, { ...e }]));
    const world = { ...payload, exits };
    if (payload.manaEnabled === true) world.manaEnabled = true;
    return world;
}

/** The inverse of `deserializeActionNode`. */
export function serializeActionNode(world) {
    const { exits, ...rest } = world;
    return { ...rest, exits: exits instanceof Map ? [...exits.values()].map((e) => ({ ...e })) : (exits ?? []) };
}

/** The mystery page glue (AN-MYST-2), installed by index.js with the live mystery module; null in node. */
let mysteryPageGlue = null;
export function setMysteryPageGlue(glue) { mysteryPageGlue = glue; }
export function getMysteryPageGlue() { return mysteryPageGlue; }

/**
 * A loop plan with the page glue's word on it: the page is asked for every open question, and a question it FAILED
 * turns a waiting plan into the runner's terminal `failed` kind, carrying the named failure (AN-MYST-3, ⚖ the maintainer
 * 2026-11-28: "a real 'failed' state when the page's solve fails"). This is the ONLY producer of `failed`: a waiting
 * plan with no failure stays `unreachable`, which the runner retries (non-final), and a plan that still has work to do
 * plays it — the run ends only when waiting on the page is all that is left.
 *
 * ⛓ THE HOLD (AN-MYST-5; planner ruling 2026-12-01: "hold only a plan that has no check to earn"). While a page
 * request is in flight (the glue's `asking`: sent, with no `done` + check, failure, stop or replacement yet), a plan
 * that would earn nothing (`planHasNothingToEarn`: a spend-for-XP or idle roll) is returned as a NON-final
 * `unreachable` wait (`key: 'page-asking'`, `heldFor` its kind), so the runner retries instead of rolling a loop that
 * also sends the page a `loop` change while its reader works. A plan that earns a check or learns something plays as
 * before. No deadlock: every request ends by name (the controller's no-answer and waiting timers, the page's own
 * `failed`, the glue's `capMs`), and a failed request is no longer `asking`, so the hold lifts. A held plan is never
 * turned into `failed` (the conversion above sees only the plan as made, before the hold).
 */
export function withPageGlue(plan, model, context, glue = mysteryPageGlue) {
    if (!glue || !model?.questions?.length) return plan;
    const status = glue.afterPlan(model, context);
    const failed = status.failed[0];
    if (failed && plan.kind === 'unreachable') {
        const reason = `the mystery page failed on "${failed.location}": ${failed.reason}`;
        return { ...plan, kind: 'failed', waitedAs: plan.planKind ?? plan.kind, reason, lines: [...(plan.lines ?? []), reason], pageFailure: failed };
    }
    if (!status.asking.length) return plan;
    if (planHasNothingToEarn(plan)) {
        const asked = status.asking.map((id) => model.questions.find((q) => q.id === id)?.location ?? id);
        const reason = `waiting for the mystery page to answer "${asked.join('", "')}"`;
        return { ...plan, kind: 'unreachable', heldFor: plan.kind, path: [], key: 'page-asking', reason,
            lines: [...(plan.lines ?? []), reason], pageAsking: status.asking };
    }
    return { ...plan, pageAsking: status.asking };
}

/**
 * AN-MYST-5: a playable plan that earns nothing — no check (`earns`) and nothing learned (`learns`): a spend-for-XP or
 * an idle roll. Read from the plan's own data. A plan that is not playable (done, failed, a wait) is not this.
 */
export function planHasNothingToEarn(plan) {
    if (!plan || plan.kind === 'done' || plan.kind === 'failed' || plan.kind === 'unreachable') return false;
    return !(plan.earns?.length) && !(plan.learns?.length);
}

export const substrateRegistryEntry = Object.freeze({
    id: ACTION_NODES_SUBSTRATE_ID,
    label: 'Action Nodes',
    panelComponentType: 'actionNodesPanel',
    loadRegionEvent: 'actionNodes:loadRegion',
    // Not built by any driver, so it realises no shared-library feature.
    supportedFeatures: Object.freeze([]),
    deserializeWorld: deserializeActionNode,
    serializeWorld: serializeActionNode,
    sidecarFields: ACTION_NODES_SIDECAR_FIELDS,
    apLocationNamesOf: actionNodesApLocationNames,
    apExitNamesOf: envelopeExitNames,
    // A node has no tiles: an exit is only an `after` edge.
    regionGeometry: REGION_GEOMETRY.SIDES,
    exitSides: SIDE_AGNOSTIC_EXIT_SIDES,
    // ⛓ The content-pack fill rules this substrate applies (procgenCore/fillRules.js `fillRulesOf`): every rule its
    // resolver can reach — R4 for a sum minimum a binding states, AN-flat for every v1-excluded form (PL-2's list,
    // moved onto the entry in AN-1b).
    fillRules: Object.freeze(['P1', 'T1', 'L1', 'L2', 'W1', 'B1', 'R4', 'AN1', 'AN2', 'AN-flat']),
    documentAssembler: () => import('../packStructure/actionNodesAssembly.js').then((m) => m.assembleActionGraph),
    loopSupport: Object.freeze({
        queueActions: Object.freeze(['regionMove', ACT_ACTION, WAIT_ACTION]),
        // ⚖ D6 (the maintainer 2026-11-16T19:59:48Z): no explore action in ActionNodes. The list above is ENFORCED: a custom
        // action it does not hold is refused at queue time and by the start gate (`loops/strictQueueActions.js`).
        strictQueueActions: true,
        // ⚖ the maintainer 2026-12-23 (94a2d9ae, 25ae679d): actions are subregions of the region that holds them. A region is one block of
        // the queue, each action with its own price and level; a move to another region (an act on an exit node) ends it.
        oneBlockPerDisplayRegion: true,
        samePlace: (a, b) => getActionNodesRuntime().samePlace(a, b),
        // ⚖ the maintainer 2026-12-27 (cbc203cd): moves inside a region are free, a move into another one costs as normal.
        whyNotWalk: (regionName) => getActionNodesRuntime().whyNotWalk(regionName),
        movesBefore: (regionName, path) => getActionNodesRuntime().movesBefore(regionName, path),
        shortWay: (steps) => getActionNodesRuntime().shortWay(steps),
        endsBlock: (entry) => entry?.type === 'customAction' && entry.actionName === ACT_ACTION && !!entry.params?.exit,
        leadsTo: (entry) => getActionNodesRuntime().leadsTo(entry),
        manual: false,
        authoredCosts: true,
        actionGate: (action) => getActionNodesRuntime().gate(action),
        // ⚖ the maintainer 2026-12-27 (979c1b56): a location is earned by its node's action, so "Add it to the Loops queue" queues that.
        queueCheck: ({ regionName, ...how }) => getActionNodesRuntime().queueCheck(regionName, how),
        pool: () => {
            const rt = getActionNodesRuntime();
            // AN-UNITS-1: `amount`, the world's own printer of an amount in a sentence (clock time in a clocked world;
            // "2 mana" with no unit — NOT `formatAmount`, whose unit-less form is the bare number).
            // AN-FRACPROGRESS-1: `progressSteps` (a minute) and `progressZero` ("0 min") only in a clocked world; any
            // other world's pool is the object it was, and its progress line counts tenths.
            if (!rt.isLoaded()) return null;
            const pool = { name: rt.poolName(), unit: rt.poolUnit(), amount: (n) => poolAmountOf(rt.model, n) };
            const steps = rt.progressSteps();
            if (steps) pool.progressSteps = steps;
            const zero = rt.progressZero();
            if (zero) pool.progressZero = zero;
            return pool;
        },
        clockLine: (mana) => getActionNodesRuntime().clockLine(mana),
        // AN-REGIONS-1: the Resources panel's "where you are" line (null in a world without regions).
        placeLine: () => getActionNodesRuntime().placeLine(),
    }),
    // ⛓ AN-REGIONS-1 (⚖ the maintainer 2026-12-07: "nodes are sub-regions, grouped into regions"; "Nested boxes for AN"). A node
    // of a world with regions folds under its region's NAME (the payload's `region_name`, written only for such a
    // world), so the Region Graph's group box is labelled by it; any other node is its own group. Those groups draw as
    // boxes in every Sub-regions view (`alwaysBoxed`; regionGraph/subRegionGroups.js `boxedGroupsOf`; ⚖ the maintainer
    // 2026-12-07: "just the Action Nodes regions to be displayed as boxes"), other substrates' groups by the setting. A
    // world without regions forms no group (each node folds to itself), so nothing is boxed.
    compositeMap: Object.freeze({
        displayRegionOf: (regionName, sidecar) => regionDisplayKeyOf(sidecar) ?? regionName,
        alwaysBoxed: true,
    }),
    // ⛓ The live bot (design §7, AN-3a). `context`: {startRegion, maxMana, inventory, checkedLocations, regionXp}.
    // AN-MYST-2: after each plan, the mystery page glue (mysteryPageGlue.js, installed by index.js) asks the page to
    // solve the questions now open; `onStop` ends a request in flight when the runner stops.
    loopBot: Object.freeze({
        planLoop: (context = {}) => {
            const rt = getActionNodesRuntime();
            if (!rt.isLoaded()) return { kind: 'unreachable', reason: 'no ActionNodes world is loaded', path: [], lines: [] };
            // AN-3b: a continuation (`context.continueFrom`) plans the rest of the running loop from the runtime's
            // live counts, stats and resources.
            const continueFrom = context.continueFrom ? { ...context.continueFrom, state: rt.liveState() } : null;
            // AN-HOURS-1: the windows the case keeps back now (texts only: the plan is the same).
            const hiddenWindows = rt.model.nodes.filter((n) => rt.hidden(n.id).window).map((n) => n.id);
            const plan = planLiveLoop({ ...context, model: rt.model, toldModel: rt.toldModel(), continueFrom, known: rt.knownIds(), unit: rt.poolUnit(), hiddenWindows });
            return withPageGlue(plan, rt.model, context);
        },
        onStop: () => { mysteryPageGlue?.stop(); },
        // MYSTERY-BOT-WAITS: does the page still owe the answer to a question it was asked? (The runner waits for it,
        // a few seconds at most, before the next loop's plan: an answer that came at a loop's end won the case.)
        owesAnswer: (context = {}) => (mysteryPageGlue?.pending(context.checkedLocations ?? []) ?? []).length > 0,
    }),
    sharing: Object.freeze({
        mana: Object.freeze({}),
        items: Object.freeze({ getTypes: () => getActionNodesRuntime().resourceIds() }),
        stats: Object.freeze({ getTypes: () => getActionNodesRuntime().statIds() }),
        resources: Object.freeze({ getTypes: () => getActionNodesRuntime().resourceIds() }),
    }),
});

/** The display key of an ActionNodes sidecar: its node's region name (AN-REGIONS-1), or null. */
export function regionDisplayKeyOf(sidecar) {
    const name = sidecar?.playable_payload?.region_name;
    return typeof name === 'string' && name ? name : null;
}

if (!substrateRegistry.has(substrateRegistryEntry.id)) {
    substrateRegistry.register(substrateRegistryEntry);
}

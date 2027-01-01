/**
 * actionNodes/actionNodesRuntime — **THE RUNTIME OF A LOADED ACTIONNODES WORLD** (design §2, §3, §5; slice AN-2).
 *
 * What it owns, per loop: how many times each node has been performed (`counts`), and through the host ledger
 * (`resourceChannels/resourceLedger.js`) the stats and resources. What persists across loops: the checks it has sent
 * and the nodes whose exits it has published as discovered (A2), both cleared only by a world load.
 *
 *   - **The start gate** (`gate(action)`, the registry entry's `loopSupport.actionGate`): an `act` entry may start
 *     when its node is reached this loop, its limit is not used up and every requirement is met. A `regionMove`
 *     (⚖ the maintainer 2026-11-16T17:41:55Z: "once a node becomes reachable in a loop, it stays reachable for the rest of the
 *     loop, and moving between nodes is free. Reachability resets when the loop resets"): ⛓ THE MULTI-ENTRY RULE
 *     (planner ruling, AN-3a): EVERY exit, forward or reverse, is open iff its TARGET is reached this loop (the start,
 *     or a node one of whose `after` sets is fully cleared). On a one-member set that is "the source is cleared"
 *     (AN-1b's forward rule); on `after: [[A, B]]` both A→N and B→N stay shut until A and B are cleared; on
 *     `after: [[A], [B]]` both open once either is. A move that names no exit of the node keeps "the source is
 *     cleared". So a multi-hop move between reached nodes (the Region
 *     Graph's path queueing) is never refused, and costs 0 (every node's `moveCost`). Mana is never part of it (⚖ Q1:
 *     a node may be started short of mana; Loops drains what is left).
 *   - **One performance** (`perform(nodeId)`): the results go to the ledger, `results.mana` to the pool
 *     (`gainMana`); the first time a node is cleared its forward exits are REVEALED (`env.revealExits`, the discovery
 *     module's `revealExits`: each exit, its target and the target's contents, and the target's move back — no random
 *     pick, ⚖ D6, AN-1b; until AN-1b this was a `loop:exploreCompleted`, which also ran explore's random pick); a check
 *     or goal node not yet checked sends its location once (A15: later loops repeat the action without it).
 *   - **In Loop mode** Loops runs the `act` entries (cost `loop_costs[p].regions[<node>].actions.act`) and publishes
 *     `loop:actionCompleted`; the runtime performs on it. **Outside Loop mode** `actNow(nodeId)` charges the same
 *     shared pool itself (`chargeMana`, the XP-adjusted price) and, at zero, fires the loop-reset teleport.
 *   - **Boosts (A4)**: an Archipelago item named in `action_nodes[p].boosts` counts from the moment it is held, in
 *     this loop and in every later one. The runtime only STATES what is held (`setBoosts`) and what each item's mana is
 *     (the gameState table, set on load in place of the flat +10): the ledger and gameState work the totals out, and
 *     nothing is added here, so an item that goes away and comes back is never counted twice.
 *   - **Both resets** (`gameState:loopReset`, `loopState:loopReset`) and a world load start a new loop: counts to
 *     zero, the ledger's own part to 0 (the held boosts stay).
 *
 * ⛓ TIME (AN-TIME-2). The runtime keeps the loop's CLOCK (time spent this loop: every price paid plus every wait,
 *   zero at each loop's start) and reads each node's `window` from its payload, so the gate and `whyNotAct` apply the
 *   model's window rule: past `until` is `too-late`. An `act` that would start before `from` is refused by the start
 *   gate as `too-early` (a hand-queued entry): the click and the bot queue a `wait` entry first
 *   (`shared/procgen/loopCustomActions.js`, priced by its own `params.units`, no region-XP discount); its completion
 *   advances the clock. Outside Loop mode `actNow` pays the wait with the price (E2).
 * ⛓ KNOWLEDGE (AN-TIME-2). The runtime keeps its own LEARNED set, filled by `perform` (a node's `results.learns`),
 *   held across loops and cleared by a world load; the gate reads it ("needs to know …"). The flag's event location
 *   carries `event_kind: 'substrate_state'`, so the state manager never collects it on reach; `perform` collects it
 *   (`env.collectEvent`, a forced local check), and a snapshot that holds a flag's event item adds it here (a reload,
 *   a /sync reset).
 * ⛓ COMPLETED BEFORE (AN-TIME-2, ⚖ the maintainer's Q6, minimal form). Each node performed at least once is kept with the loop
 *   it was FIRST performed in (`completedLoops`, node id → loop number; loop 1 is the load's). The card's marker and
 *   the panel show it for a node first performed in an EARLIER loop. Kept per world through `env.historyStore`.
 * ⛓ WHAT LED TO IT (AN-TIME-3, ⚖ the maintainer 2026-11-25, "the next step up"). The runtime logs each loop's steps as they
 *   HAPPEN (a performance, a wait; inside or outside Loop mode; never the queue's plan), and each node keeps where it
 *   was FIRST and most RECENTLY completed (`loopRecord.js`: a reference into a loop's log; the prefix up to it is what
 *   led to it). `loopRecordOf(nodeId)` reads it; it is saved with the set (v2 key; a v1 save still loads).
 * ⛓ REGIONS AND EXITS (AN-REGIONS-1, AN-EXITS-1; ⚖ the maintainer 2026-12-11, finding 208). The
 *   runtime keeps where the loop stands (`at`, the travel start at each loop's start). A move is an act of its own,
 *   on an EXIT NODE (`go_<from>_<to>`, payload kind `exit`, one per `travel.exits` entry): Loops runs it as an `act`
 *   entry `{exit, label, regionName}` priced the exit's cost (`loop_costs[p].regions[<exit>].actions.act`), and the
 *   runtime's `move` changes `at` (`moveNow` outside Loop mode). The gate refuses an act whose node is elsewhere
 *   ("{Region} is not where you are.") and a move that does not leave from where the loop stands; no price includes a
 *   way. A move is never a check, never a visit: it is logged as a step of its own and kept for the mystery record
 *   apart from the visits (`mysteryMoves`, merged in act order by `loopRecord.mysteryRecordOf`).
 *
 * The node data come from the compiled world: `action_nodes[p]` (the block) and each node's `playable_payload`.
 * The model has the shape `actionModel.buildActionModel` returns, so its pure rules (`whyNot`, `isReached`,
 * `isCleared`) are the ones the compiler's search and the bot use: ONE definition of "can this node be performed".
 *
 * No DOM. Every effect goes through the injected `env` (index.js wires the app's; the tests a fake).
 */

import {
    whyNot, isCleared, isReached, waitOf, formatClock, unitAmountOf, questionsPartOf, shutByOf, solvedFlagOf, travelPartOf,
    travelModelOf, regionNameOf, progressStepsOf, progressZeroOf, standsIn, whyNotMove, loopStartState,
} from './actionModel.js';
import { notWhereYouAreText, whereYouAreText } from './regionWords.js';
import { ACTION_GRAPH_REFUSALS, ActionGraphError, knowledgeItemNameOf, knowledgeLocationNameOf, solvedFlagIdOf } from './actionGraph.js';
import { nodeStates, viewStateOf } from './nodeStates.js';
import { NOT_NOW, hiddenOf, maskWhy, toldOfBlock } from './knownHours.js';
import { A_PAPER, A_QUESTION_SOLVED, growShown, isMystery, needKindIn, questionLocations, toldModelOf } from './mysteryNames.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { strictQueueRefusal } from '../loops/strictQueueActions.js';
import { ACTION_NODES_SUBSTRATE_ID, ACT_ACTION, CASE_PAYLOAD_KIND, EXIT_PAYLOAD_KIND } from './actionGraphCompiler.js';
import {
    emptyLoopRecords, appendStep, recordCompletion, recordOf, prune, parseLoopRecords,
    appendMysteryVisit, parseMysteryVisits, mysteryRecordOf, appendMysteryMove, parseMysteryMoves,
} from './loopRecord.js';
import { WAIT_ACTION, waitUnitsOf } from '../shared/procgen/loopCustomActions.js';
import { GOAL_ITEM } from '../procgenCore/goalItem.js';

/** The pool's name when the world names none (design §4). */
export const DEFAULT_POOL_NAME = 'Mana';

export const ACTION_NODES_STATE_EVENT = 'actionNodes:stateChanged';

export const RUNTIME_REFUSALS = Object.freeze({
    noWorld: 'no-world',
    unknownNode: 'unknown-node',
    wrongRegion: 'wrong-region',
    notCleared: 'not-cleared',
    targetNotReached: 'target-not-reached',
    tooEarly: 'too-early',
    // AN-EXITS-1: an `act` entry naming an exit node this world does not have.
    unknownExit: 'unknown-exit',
});

const amountPairs = (named, ix) => Object.entries(named ?? {})
    .filter(([id]) => ix.has(id))
    .map(([id, v]) => [ix.get(id), typeof v === 'number' ? v : v?.amount ?? 0]);

/** Is this `playable_payload` an exit node's (AN-EXITS-1: a move, read from the block's `travel.exits`), not a node's? */
export const isExitPayload = (payload) => payload?.kind === EXIT_PAYLOAD_KIND;

/** Is this `playable_payload` the mystery Case region's (AN-MYST-2), not a node's? */
export const isCasePayload = (payload) => payload?.kind === CASE_PAYLOAD_KIND;

/**
 * The model's mystery questions from the Case payload(s): each way's ITEM names mapped back to boon ids through the
 * block's `boosts` (item name → `boon_id`), so the planner reads the shape `buildActionModel` gives it.
 */
function questionsOfCasePayloads(block, payloads) {
    const boonOfItem = (item) => block.boosts?.[item]?.boon_id ?? item;
    return Object.entries(payloads ?? {}).filter(([, c]) => isCasePayload(c)).flatMap(([region, c]) => (c.questions ?? []).map((q) => ({
        id: q.question, name: q.location, location: q.location, goal: q.goal === true, story: c.story, regionId: region,
        ways: (q.ways ?? []).map((w) => ({ boons: (w.items ?? []).map(boonOfItem), requires: [...(w.requires ?? [])] })),
    })));
}

/**
 * Refuse, by the graph's own names (`ACTION_GRAPH_REFUSALS`), a world whose nodes stand nowhere. A block that names no regions at
 * all is one of an older version (`regions-missing`: the app tells the player); any other is a broken file.
 */
function refuseWithoutRegions(block, payloads, nodeIds) {
    const R = ACTION_GRAPH_REFUSALS;
    const refuse = (code, path, message) => { throw new ActionGraphError([{ code, path: `action_nodes: ${path}`, message }]); };
    const { regions, travel } = block;
    if (!regions && !travel) refuse(R.REGIONS_MISSING, 'regions', 'the block names no regions');
    if (!Object.hasOwn(regions ?? {}, travel?.start ?? '')) refuse(R.TRAVEL_START_UNKNOWN, 'travel.start', `no region '${travel?.start}'`);
    const lost = nodeIds.find((id) => id !== block.start && !Object.hasOwn(regions, payloads[id].region ?? ''));
    if (lost !== undefined) refuse(R.NODE_REGION_UNKNOWN, `${lost}.region`, `no region '${payloads[lost].region}'`);
}

/**
 * The runtime model of a compiled world, in `buildActionModel`'s shape, from `action_nodes[p]` and the per-node
 * payloads. Throws when the block or a payload is unusable. The Case region's payload (kind `case`, AN-MYST-2) is not
 * a node: it gives the model its `questions` instead.
 * @param {object} block - `action_nodes[p]`
 * @param {object} payloads - region name → `playable_payload`
 */
export function runtimeModelOf(block, payloads) {
    if (!block || typeof block !== 'object') throw new Error('action_nodes: no block for this player');
    const statIds = Object.keys(block.stats ?? {});
    const resourceIds = Object.keys(block.resources ?? {});
    const nodeIds = Object.keys(payloads ?? {}).filter((id) => !isCasePayload(payloads[id]) && !isExitPayload(payloads[id]));
    if (!nodeIds.includes(block.start)) throw new Error(`action_nodes: the start node '${block.start}' has no payload`);
    const statIx = new Map(statIds.map((id, i) => [id, i]));
    const resIx = new Map(resourceIds.map((id, i) => [id, i]));
    const nodeIx = new Map(nodeIds.map((id, i) => [id, i]));
    // AN-TIME-1/2: the knowledge flags (the block's table order, as the compiler's model) and each node's window.
    // AN-MYST-4: then one flag per question a node's `requires.solved` names (sorted, as the compiler's model), with
    // the question's location name from the payload.
    const solvedNames = new Map();
    for (const id of nodeIds) {
        const named = payloads[id]?.requires?.solved;
        for (const [q, v] of Object.entries(named && typeof named === 'object' ? named : {})) solvedNames.set(q, v?.name ?? q);
    }
    const solvedQids = [...solvedNames.keys()].sort();
    const knowledgeIds = [...Object.keys(block.knowledge ?? {}), ...solvedQids.map(solvedFlagIdOf)];
    const knowIx = new Map(knowledgeIds.map((id, i) => [id, i]));
    const flagsOf = (named, idOf = (k) => k) => Object.keys(named && typeof named === 'object' ? named : {})
        .map((k) => knowIx.get(idOf(k))).filter((k) => k !== undefined);
    // AN-EFFECTS-1: who shuts each node (a payload's `shuts`, written only when the node has it).
    const shutBy = shutByOf(nodeIds, (id) => (Array.isArray(payloads[id]?.shuts) ? payloads[id].shuts : []));
    // AN-REGIONS-1: the block's `regions` / `travel` and each payload's `region`.
    refuseWithoutRegions(block, payloads, nodeIds);
    const travelPart = travelPartOf(nodeIds, block.regions, block.travel, (id) => (id === block.start ? undefined : payloads[id]?.region));
    const nodes = nodeIds.map((id, i) => {
        const p = payloads[id];
        return Object.freeze({
            region: travelPart.nodeRegions[i],
            id,
            name: p.name ?? id,
            kind: p.kind,
            time: p.time ?? 0,
            limit: p.limit ?? 1,
            reqStats: amountPairs(p.requires?.stats, statIx),
            reqRes: amountPairs(p.requires?.resources, resIx),
            addStats: amountPairs(p.results?.stats, statIx),
            addRes: amountPairs(p.results?.resources, resIx),
            addMana: p.results?.mana ?? 0,
            after: (p.after ?? []).map((set) => set.map((ref) => nodeIx.get(ref)).filter((i) => i !== undefined)),
            location: typeof p.location === 'string' && p.location ? p.location : null,
            from: typeof p.window?.from === 'number' ? p.window.from : -Infinity,
            until: typeof p.window?.until === 'number' ? p.window.until : Infinity,
            reqKnow: [...flagsOf(p.requires?.knowledge), ...flagsOf(p.requires?.solved, solvedFlagIdOf)],
            learns: flagsOf(p.results?.learns),
            shutBy: shutBy[i],
            exits: (p.exits ?? []).map((e) => ({
                name: e.exitName ?? e.exit_id, target: e.targetRegion ?? e.exit_id, reverse: e.reverse === true,
            })),
        });
    });
    const boons = Object.entries(block.boosts ?? {}).map(([item, b]) => Object.freeze({
        id: b.boon_id ?? item,
        name: item,
        mana: typeof b.mana === 'number' ? b.mana : (block.mana_per_item_default ?? 0),
        stats: amountPairs(b.stats, statIx),
        resources: amountPairs(b.resources, resIx),
        gives: { stats: { ...(b.stats ?? {}) }, resources: { ...(b.resources ?? {}) }, mana: b.mana },
    }));
    const knowledge = [
        ...Object.keys(block.knowledge ?? {}).map((id, k) => Object.freeze({
            id,
            name: block.knowledge[id]?.name ?? id,
            item: block.knowledge[id]?.item ?? knowledgeItemNameOf(block.knowledge[id]?.name ?? id),
            learners: nodes.flatMap((n, i) => (n.learns.includes(k) ? [i] : [])),
        })),
        ...solvedQids.map((q) => solvedFlagOf(q, solvedNames.get(q))),
    ];
    return Object.freeze({
        graph: { stats: block.stats ?? {}, resources: block.resources ?? {} },
        block,
        statIds, resourceIds, nodeIds,
        statIx, resIx, nodeIx,
        nodes, boons,
        knowledgeIds, knowIx, knowledge,
        windowed: nodes.some((n) => n.from > -Infinity || n.until < Infinity),
        clock: block.clock ? { ...block.clock } : null,
        pool: block.pool ? { ...block.pool } : null,
        // AN-REC-1: the case has a typed present (the compiler checked the graph's `mystery.present` against the
        // export): the day's length in units, else null (every other world).
        mysteryDay: Number.isInteger(block.mystery?.present?.day) ? block.mystery.present.day : null,
        // AN-HOURS-1: which paper's item tells each node's window and `after` (a learnt box), else null. DISPLAY only:
        // the model's rules (`whyNot`) and the planners never read it (knownHours.js).
        told: toldOfBlock(block),
        startIndex: nodeIx.get(block.start),
        goalIndex: nodes.findIndex((n) => n.kind === 'goal'),
        loopMana: block.loop?.mana ?? 0,
        ...travelModelOf(travelPart),
        ...questionsPartOf(questionsOfCasePayloads(block, payloads)),
    });
}

/**
 * The per-item starting-mana table of a block: item name → mana.
 *
 * ⛓ THE GOAL ITEM GIVES 0 (AN-GOALMANA-1, ⚖ the maintainer 2026-12-08: "Victory gives 0 mana"). The block has no `boosts`
 * row for the goal item (`actionNodesBlockOf`), so the table once gave it `mana_per_item_default` (10): a world won
 * while visits remained (the goal's paper on a question slot) stretched the loop's day by ten (8 → 18). The table, not
 * the block, says 0, so no preset moves and `model.boons` (one Resources-panel row each) gains no Victory row.
 */
export function perItemManaTableOf(block) {
    return {
        ...Object.fromEntries(Object.entries(block?.boosts ?? {})
            .map(([item, b]) => [item, typeof b.mana === 'number' ? b.mana : block.mana_per_item_default])),
        [GOAL_ITEM]: 0,
    };
}

export class ActionNodesRuntime {
    /**
     * @param {object} env
     * @param {(event: string, data: object) => void} env.publish            event bus publish
     * @param {(event: string, data: object, opts?: object) => void} env.dispatch   dispatcher publish
     * @param {(regionName: string, exitNames: string[]) => void} [env.revealExits] discovery's reveal (no random pick)
     * @param {() => object|null} env.gameState                            the gameState singleton
     * @param {() => object} env.ledger                                     the host ledger
     * @param {(args: object) => {depleted: boolean}} env.chargeMana
     * @param {(args: object) => void} env.gainMana
     * @param {(base: number, region: string) => number} env.xpAdjustedCost
     * @param {(base: number, region: string) => number|null} [env.xpPriceLevel]  a region's level where it changes that price
     * @param {() => void} env.fireReset                                    the loop-reset teleport
     * @param {(level: string, msg: string) => void} [env.log]
     */
    constructor(env = {}) {
        this.env = env;
        this.unload();
    }

    setEnv(env) {
        this.env = { ...this.env, ...env };
    }

    _log(level, msg) {
        try { this.env.log?.(level, msg); } catch { /* ignore */ }
    }

    // ── World ────────────────────────────────────────────────────────────

    /** Forget the world (a world without an `action_nodes` block was loaded). */
    unload({ tooOld = false } = {}) {
        const hadWorld = !!this.model;
        this.tooOld = tooOld; // was the world refused for having no regions? (the panel says so)
        this.env.setNameGate?.(null);
        this.model = null;
        this.payloads = null;
        this.playerId = null;
        this.counts = [];
        this.held = new Map();
        this.snapshotSeen = false;
        this.sentChecks = new Set();
        this.discovered = new Set();
        this.cleared = new Set(); // every node cleared once since the world was loaded
        this.checked = new Set();
        // AN-REVEAL-1: what a mystery may name so far (mysteryNames.js), and which paper each item is.
        this.shown = { nodes: new Set(), questions: new Set() };
        this.madeSeen = 0;
        this.paperOfItem = new Map();
        this._told = null;
        this.clock = 0;
        this.at = null;
        this.known = new Set();
        this.loopNumber = 1;
        this.completedLoops = new Map();
        this.loopRecords = emptyLoopRecords();
        this.mysteryVisits = {};
        this.mysteryMoves = {};
        this.historyKey = null;
        this.earlierHistory = false;
        this.clearing = false;
        if (hadWorld) {
            try { this.env.ledger?.()?.clear(); } catch { /* ignore */ }
            try { this.env.gameState?.()?.setPerItemManaTable?.(null); } catch { /* ignore */ }
            try {
                const gs = this.env.gameState?.();
                if (gs?.getSubstrateMaxManaBonus?.(ACTION_NODES_SUBSTRATE_ID)) gs.setSubstrateMaxManaBonus(ACTION_NODES_SUBSTRATE_ID, 0);
            } catch { /* ignore */ }
            this._changed('unload');
        }
    }

    /**
     * Load a rules document. Returns true when it is an ActionNodes world for `playerId` (and the runtime now holds
     * it), false otherwise (and the runtime holds nothing).
     */
    loadWorld(rulesJson, playerId = '1') {
        const p = String(playerId);
        const block = rulesJson?.action_nodes?.[p];
        if (!block) {
            this.unload();
            return false;
        }
        const payloads = {};
        for (const [region, side] of Object.entries(rulesJson?.preset_sidecars?.[p] ?? {})) {
            if (side?.substrate === ACTION_NODES_SUBSTRATE_ID && side.playable_payload) payloads[region] = side.playable_payload;
        }
        this.unload();
        this.model = runtimeModelOf(block, payloads);
        // The NODE payloads only: the Case region's (AN-MYST-2) is not a node, so no node card, state or perform
        // reads it. Its questions are in `model.questions`.
        this.payloads = Object.freeze(Object.fromEntries(Object.entries(payloads).filter(([, pl]) => !isCasePayload(pl))));
        this.playerId = p;
        this.paperOfItem = new Map(Object.entries(rulesJson?.world?.[p]?.slot_data?.mystery?.items ?? {}));
        this.historyKey = historyKeyOf(rulesJson, p, block);
        this._loadHistory();
        // As it was loaded: what is done from here on is this game's.
        this.earlierHistory = this.loopNumber > 1 || this.completedLoops.size > 0
            || [this.mysteryVisits, this.mysteryMoves].some((byLoop) => Object.values(byLoop).some((list) => list?.length > 0));
        const ledger = this.env.ledger?.();
        ledger?.configure({
            owner: ACTION_NODES_SUBSTRATE_ID,
            label: block.name ?? 'Action Nodes',
            stats: block.stats ?? {},
            resources: block.resources ?? {},
        });
        this.env.gameState?.()?.setPerItemManaTable?.(perItemManaTableOf(block), block.mana_per_item_default);
        this._startLoop('load');
        this._refreshShown({ quiet: true });
        this.env.setNameGate?.(this.nameGate());
        return true;
    }

    isLoaded() {
        return this.model !== null;
    }

    statIds() { return this.model ? [...this.model.statIds] : []; }

    resourceIds() { return this.model ? [...this.model.resourceIds] : []; }

    /** The pool's display name: the world's `pool.name`, else "Mana" (design §4). */
    poolName() { return this.model?.pool?.name || DEFAULT_POOL_NAME; }

    /** The pool's unit ("h"), or '' when the world names none. */
    poolUnit() { return this.model?.pool?.unit || ''; }

    /** AN-FRACPROGRESS-1: the progress line's steps per unit (`progressStepsOf`: a minute when clocked), or null. */
    progressSteps() { return progressStepsOf(this.model); }

    /** AN-FRACPROGRESS-1: the progress line's text for nothing done (`progressZeroOf`: "0 min" when clocked), or null. */
    progressZero() { return progressZeroOf(this.model); }

    /** An amount of the pool with its unit: "2 h" (clock time in a clocked world: "30 min"), or "2" with no unit. */
    formatAmount(n) {
        return unitAmountOf(this.model, n);
    }

    /** The knowledge flag ids learned (this world, every loop so far). */
    knownIds() { return this.model ? this.model.knowledge.filter((f) => this.known.has(f.id)).map((f) => f.id) : []; }

    /**
     * The Resources panel's clock line (design §4, picture 1), or null when the world declares no `clock`:
     * `{now: '11:00', left: 6, leftText: '6 h', ends: '17:00'}` — `left` the pool's mana, `ends` the clock after
     * spending it all.
     * @param {number} [mana] - the pool's current mana (default: the gameState's)
     */
    clockLine(mana) {
        if (!this.model?.clock) return null;
        const left = typeof mana === 'number' ? mana : this.env.gameState?.()?.getCurrentMana?.();
        if (typeof left !== 'number' || !Number.isFinite(left)) return null;
        return {
            now: formatClock(this.model, this.clock), left, leftText: this.formatAmount(left),
            ends: formatClock(this.model, this.clock + Math.max(0, left)),
        };
    }

    /**
     * AN-REGIONS-1: the Resources panel's "where you are" line (`loopSupport.placeLine`), or null in a world without
     * regions: `{region, text}` — the region's name and the sentence (regionWords.js).
     */
    placeLine() {
        const name = this.model ? regionNameOf(this.model, this.liveState()) : null;
        return name ? { region: name, text: whereYouAreText(name) } : null;
    }

    /**
     * Nodes performed in an EARLIER loop than the current one (⚖ Q6, minimal form): `[{nodeId, name, loop}]`, by the
     * loop they were first performed in, then the graph's order.
     */
    completedBefore() {
        if (!this.model) return [];
        return this.model.nodes
            // AN-REVEAL-1: the saved history outlives a new game of the same seed; it names no visit still held back.
            .filter((n) => this.isNodeShown(n.id) || !this._discoveryOn())
            .filter((n) => (this.completedLoops.get(n.id) ?? Infinity) < this.loopNumber)
            .map((n) => ({ nodeId: n.id, name: n.name, loop: this.completedLoops.get(n.id) }))
            .sort((a, b) => a.loop - b.loop || this.nodeIndex(a.nodeId) - this.nodeIndex(b.nodeId));
    }

    /** The loop node `nodeId` was first performed in, when that is an earlier loop than this one; else null. */
    completedBeforeLoopOf(nodeId) {
        const n = this.completedLoops.get(nodeId);
        return n !== undefined && n < this.loopNumber ? n : null;
    }

    /**
     * What led to node `nodeId`'s completions (AN-TIME-3): `{first, latest, firstLoop, latestLoop}`, each prefix
     * `{loop, steps, omitted}` (`loopRecord.prefixOf`); `latest` null when it is `first`'s loop; a prefix null when its
     * steps were not recorded (a v1 save). Null when the node was never completed.
     */
    loopRecordOf(nodeId) {
        if (!this.model) return null;
        return recordOf(this.loopRecords, nodeId);
    }

    /**
     * AN-REC-1 (⚖ the maintainer 2026-12-03: every loop kept): the record a typed mystery page takes,
     * `[{loop, actions: [{visit, at}]}]` for EVERY loop from 1 to the present one (`loopRecord.mysteryRecordOf`).
     * Null for any world whose graph has no `mystery.present`, and when no world is loaded: the page adds loop tabs
     * for any case with visits, so an untyped case must get none. Pulled by the mystery bridge (mysteryArchipelago).
     */
    mysteryRecord() {
        if (this.model?.mysteryDay == null) return null;
        return mysteryRecordOf(this.mysteryVisits, this.loopNumber, { day: this.model.mysteryDay, moves: this.mysteryMoves });
    }

    _loadHistory() {
        this.completedLoops = new Map();
        this.loopRecords = emptyLoopRecords();
        this.mysteryVisits = {};
        this.mysteryMoves = {};
        this.loopNumber = 1;
        if (!this.historyKey) return;
        let saved = null;
        try { saved = this.env.historyStore?.load?.(this.historyKey) ?? null; } catch { saved = null; }
        if (!saved || typeof saved !== 'object') return;
        const known = new Set([...this.model.nodeIds, ...(this.model.exits ?? []).map((x) => x.id)]);
        for (const [id, n] of Object.entries(saved.completed ?? {})) {
            if (known.has(id) && Number.isInteger(n) && n > 0) this.completedLoops.set(id, n);
        }
        // v2 (AN-TIME-3): what led to each completion. A v1 save has none: its set survives with no records.
        this.loopRecords = parseLoopRecords(saved, known);
        // AN-REC-1: a typed mystery world's visits of every loop (no other world reads or writes them).
        if (this.model.mysteryDay != null) this.mysteryVisits = parseMysteryVisits(saved.mysteryVisits, new Set(this.model.nodeIds));
        // AN-EXITS-1: and its moves, apart (a move is never a visit).
        if (this.model.mysteryDay != null) {
            this.mysteryMoves = parseMysteryMoves(saved.mysteryMoves, new Set(this.model.regions.map((r) => r.id)));
        }
        // A reload starts a loop: after the saved one when something was done in it, else that same number.
        if (Number.isInteger(saved.loop) && saved.loop > 0) this.loopNumber = saved.loop + (saved.progressed ? 1 : 0);
    }

    /** Did this world's save hold anything when the world was loaded? No more once it is cleared. */
    hasEarlierHistory() { return this.earlierHistory; }

    /**
     * MYSTERY-CLEAR-1 (⚖ the maintainer 2026-12-24): forget every loop played (what was completed, what led to it, the visits
     * and moves) and begin again at loop 1. The loop in hand ends first, by the ordinary new loop, because the records
     * point into its log. Checks, items, knowledge and the names shown come from the state and stay. The save is
     * WRITTEN empty, not removed: without a v2 entry the store would read the old v1 one again (historyStore.js).
     */
    clearHistory() {
        if (!this.model) return;
        this.clearing = true;
        if (this._progressed()) {
            try { this.env.fireReset?.(); } catch (e) { this._log('warn', `[actionNodes] a new loop could not be started: ${e?.message ?? e}`); }
        }
        // No reset came of it (nothing done in this loop, or no way to start one).
        if (this.clearing) this._startCleared('cleared');
    }

    _startCleared(source) {
        this.clearing = false;
        this.earlierHistory = false;
        this.completedLoops = new Map();
        this.loopRecords = emptyLoopRecords();
        this.mysteryVisits = {};
        this.mysteryMoves = {};
        this.loopNumber = 1;
        this._startLoop(source);
        this._saveHistory();
    }

    _saveHistory() {
        if (!this.historyKey || !this.env.historyStore?.save) return;
        try {
            prune(this.loopRecords, this.loopNumber);
            this.env.historyStore.save(this.historyKey, {
                version: 2, loop: this.loopNumber, progressed: this._progressed(),
                completed: Object.fromEntries(this.completedLoops),
                records: this.loopRecords.records, logs: this.loopRecords.logs,
                // AN-REC-1: only for a typed mystery world, so every other world's save is byte-identical.
                ...(this.model?.mysteryDay != null ? { mysteryVisits: this.mysteryVisits } : {}),
                // AN-EXITS-1: only for a typed mystery world whose regions have exits (one parent region: no move to save).
                ...(this.model?.mysteryDay != null && this.model.exits?.length ? { mysteryMoves: this.mysteryMoves } : {}),
            });
        } catch (e) {
            this._log('warn', `[actionNodes] the history could not be saved: ${e?.message ?? e}`);
        }
    }

    // ── Loops, boosts ────────────────────────────────────────────────────

    /** Counts to zero (the start cleared), the ledger's own part to 0; the held boosts are stated again. */
    _startLoop(source) {
        if (!this.model) return;
        this.counts = this.model.nodes.map(() => 0);
        this.counts[this.model.startIndex] = this.model.nodes[this.model.startIndex].limit;
        this.clock = 0;
        // AN-REGIONS-1: a loop begins in the travel start.
        this.at = this.model.travelStart;
        this._applyLoopPool();
        this.env.ledger?.()?.resetRun({ source });
        this._publishBoosts();
        this._changed(source);
    }

    /**
     * ⛓ THE LOOP'S POOL (AN-TIME-2; found by the an-time rows). The shared pool starts at gameState's default (100)
     * plus the substrates' bonuses; nothing applied the graph's `loop.mana` before, which every committed world sets to
     * 100, so the two agreed by coincidence. A timed world's day is its `loop.mana` (the harbour fixture's is 8 h), so
     * the runtime states the difference as its substrate bonus, and refills the pool when the bonus moved (this is a
     * loop's start). A world at 100 sets a bonus of 0: no change at all.
     */
    _applyLoopPool() {
        const gs = this.env.gameState?.();
        if (!gs?.setSubstrateMaxManaBonus || typeof gs.defaultMaxMana !== 'number') return;
        const want = this.model.loopMana - gs.defaultMaxMana;
        if ((gs.getSubstrateMaxManaBonus?.(ACTION_NODES_SUBSTRATE_ID) ?? 0) === want) return;
        gs.setSubstrateMaxManaBonus(ACTION_NODES_SUBSTRATE_ID, want);
        // Every caller starts a loop here, so the pool is the loop's full starting pool.
        gs.refillMana?.();
    }

    /** A loop reset (either flow). */
    onLoopReset(source = 'reset') {
        if (!this.model) return;
        if (this.clearing) { this._startCleared(source); return; }
        // ⛓ A loop is numbered only when something was done in it: a world load's own `loopState:loopReset`
        // (`resetForNewRules`) and a reset straight after another one do not start a new number.
        const progressed = this._progressed();
        if (progressed) this.loopNumber += 1;
        this._startLoop(source);
        // Saved once the counts are cleared: nothing is done in the new loop yet, so a reload keeps its number.
        if (progressed) this._saveHistory();
    }

    /** Has anything been performed or waited this loop? */
    _progressed() {
        return this.clock > 0 || this.counts.some((c, i) => i !== this.model.startIndex && c > 0);
    }

    /**
     * A state snapshot: the inventory (boosts) and the checked locations. What is held is
     * stated to the ledger; a change counts at once (A4). gameState reads the same snapshot for the mana, before this.
     * The first snapshot after a load is one like any other (nothing guarantees one before the first performance).
     */
    onSnapshot(snapshot) {
        if (!this.model || !snapshot) return;
        this._takeSnapshot(snapshot);
        this._refreshShown();
    }

    _takeSnapshot(snapshot) {
        for (const loc of snapshot.checkedLocations ?? []) this.checked.add(loc);
        // A flag whose event item the app holds is known (a reload, a /sync reset: the state manager re-adds it).
        let learned = false;
        // AN-MYST-4: a solved-question flag is known from its `Solved:` event item, or once the question is checked.
        const questionLocation = (qid) => this.model.questions?.find((q) => q.id === qid)?.location;
        for (const f of this.model.knowledge) {
            if (!this.known.has(f.id) && ((snapshot.inventory?.[f.item] ?? 0) > 0
                || (f.solves && this.checked.has(questionLocation(f.solves))))) {
                this.known.add(f.id);
                learned = true;
            }
        }
        if (learned) this._changed('knowledge');
        const held = new Map();
        for (const b of this.model.boons) {
            const n = snapshot.inventory?.[b.name] ?? 0;
            if (n > 0) held.set(b.name, n);
        }
        const same = this.model.boons.every((b) => (held.get(b.name) ?? 0) === (this.held.get(b.name) ?? 0));
        const first = !this.snapshotSeen;
        this.snapshotSeen = true;
        if (same && !first) return;
        this.held = held;
        this._publishBoosts();
        this._changed('boost');
    }

    _publishBoosts() {
        const ledger = this.env.ledger?.();
        if (!ledger || !this.model) return;
        ledger.setBoosts(this.model.boons.map((b) => ({ item: b.name, held: this.held.get(b.name) ?? 0, gives: b.gives })));
    }

    /** A cross-substrate grant of one of this world's resources (`crossSubstrate:itemGranted` to action_nodes). */
    onItemGranted({ to, itemType, count = 1 } = {}) {
        if (!this.model || to !== ACTION_NODES_SUBSTRATE_ID) return;
        if (!this.model.resIx.has(itemType)) return;
        const res = this.env.ledger?.()?.apply({ resources: { [itemType]: count } }, { source: 'grant' });
        if (res && !res.ok) this._log('warn', `[actionNodes] grant refused: ${res.text}`);
        this._changed('grant');
    }

    // ── What a mystery may name (AN-REVEAL-1; mysteryNames.js) ───────────

    /** Was node `i` made once: its check is taken, or this session saw it cleared? From the state, not from the saved history (which outlives a new game). */
    _wasMade(i) {
        const n = this.model.nodes[i];
        return this.cleared.has(n.id) || (!!n.location && (this.checked.has(n.location) || this.sentChecks.has(n.location)));
    }

    _isHeld(item) { return (this.held.get(item) ?? 0) > 0; }

    /** Work out again what may show; when something new does, discovery makes the reveals it refused before. */
    _refreshShown({ quiet = false } = {}) {
        if (!isMystery(this.model)) return;
        this._told = null;
        const made = this.model.nodes.filter((_, i) => this._wasMade(i)).length;
        const newlyMade = made > this.madeSeen;
        this.madeSeen = made;
        const grew = growShown(this.model, this.liveState(), {
            wasMade: (i) => this._wasMade(i),
            isHeld: (item) => this._isHeld(item),
            isChecked: (loc) => this.checked.has(loc),
            paperOfItem: this.paperOfItem,
        }, this.shown);
        if (quiet || !(grew || newlyMade)) return;
        try { this.env.refreshReveals?.(); } catch (e) { this._log('warn', `[actionNodes] revealing what may show now failed — ${e?.message ?? e}`); }
        this._changed('shown');
    }

    /** The kind of need node `nodeId` still has: 'paper' | 'question' | 'both' | null (none, or not a mystery). */
    needKindOf(nodeId) {
        return this.model ? needKindIn(this.model, this.liveState(), this.nodeIndex(nodeId)) : null;
    }

    /** Whether visit `nodeId` may be named (always, in a world that is no mystery). */
    isNodeShown(nodeId) {
        return !isMystery(this.model) || this.shown.nodes.has(nodeId);
    }

    /** The model as a text may read it (`toldModelOf`): the same rules, held names left out. */
    toldModel() {
        if (!isMystery(this.model) || !this._discoveryOn()) return this.model;
        this._told ??= toldModelOf(this.model, {
            nodeShown: (id) => this.shown.nodes.has(id),
            paperNamed: (item) => !this.paperOfItem.has(item) || this._isHeld(item),
            questionShown: (q) => this.shown.questions.has(q),
        });
        return this._told;
    }

    _discoveryOn() { return this.env.discoveryOn?.() ?? true; }

    /** This world's name gate (`discovery/nameGate.js`), or null: no world, or no mystery. */
    nameGate() {
        if (!isMystery(this.model)) return null;
        const { model, shown } = this;
        const questionAt = questionLocations(model);
        const nodeAt = new Map(model.nodes.flatMap((n) => [
            ...(n.location ? [[n.location, n.id]] : []),
            ...n.learns.map((k) => [knowledgeLocationNameOf(n.name, model.knowledge[k].name), n.id]),
        ]));
        const holdsRegion = (id) => model.nodeIx.has(id) && !shown.nodes.has(id);
        return {
            isOn: () => this._discoveryOn(),
            holdsRegion,
            holdsLocation: (loc) => (questionAt.has(loc) ? !shown.questions.has(questionAt.get(loc)) : nodeAt.has(loc) && holdsRegion(nodeAt.get(loc))),
            holdsExit: (id, exitName) => {
                const target = this.node(id)?.exits.find((e) => e.name === exitName)?.target;
                return holdsRegion(id) || (target !== undefined && holdsRegion(target));
            },
            itemText: (item) => {
                if (this.paperOfItem.has(item)) return this._isHeld(item) ? item : A_PAPER;
                return questionAt.has(item) && !shown.questions.has(questionAt.get(item)) ? A_QUESTION_SOLVED : item;
            },
            earnedExits: () => model.nodes.filter((n, i) => i === model.startIndex || this._wasMade(i))
                .map((n) => ({ region: n.id, exits: n.exits.filter((e) => !e.reverse).map((e) => e.name) })),
        };
    }

    // ── The model's view of the live state ───────────────────────────────

    /** The live loop state, in actionModel's LoopState shape (mana not modelled: the pool is gameState's). */
    liveState() {
        const ledger = this.env.ledger?.();
        return {
            counts: this.counts.slice(),
            stats: this.model.statIds.map((id) => ledger?.getStat(id) ?? 0),
            resources: this.model.resourceIds.map((id) => ledger?.getResource(id) ?? 0),
            mana: Number.POSITIVE_INFINITY,
            spent: 0,
            clock: this.clock,
            known: this.model.knowledge.map((f) => (this.known.has(f.id) ? 1 : 0)),
            // AN-REGIONS-1: where the loop stands.
            at: this.at ?? this.model.travelStart,
        };
    }

    /** The live prices of every node: its `time` after the region-XP discount (the env's `xpAdjustedCost`). */
    liveCosts() {
        if (!this.model) return [];
        return this.model.nodes.map((n) => (this.env.xpAdjustedCost ? this.env.xpAdjustedCost(n.time, n.id) : n.time));
    }

    /** Node `nodeId`'s level where a level changes its price, else null (the card's "Level N"). */
    priceLevelOf(nodeId) {
        const node = this.node(nodeId);
        return node ? (this.env.xpPriceLevel?.(node.time, nodeId) ?? null) : null;
    }

    /** The live state with the shared pool's mana (Infinity when no pool is readable). */
    liveViewState() {
        const mana = this.env.gameState?.()?.getCurrentMana?.();
        return { ...this.liveState(), mana: typeof mana === 'number' ? mana : Number.POSITIVE_INFINITY };
    }

    /** The live state as it will be when the next loop begins: what is held and known now, nothing done, a full pool. */
    loopStartViewState() {
        const { boons, knowledge } = this.model;
        const items = Object.fromEntries([...boons.map((b) => [b.id, this.held.get(b.name) ?? 0]), ...knowledge.map((f) => [f.id, this.known.has(f.id)])]);
        return { ...loopStartState(this.model, items), mana: this.env.gameState?.()?.getMaxMana?.() ?? Number.POSITIVE_INFINITY };
    }

    /**
     * Every node's visual state (`nodeStates.js`, design §4): for the END of `queue` while it is being planned, for
     * the live state while it runs (`running`).
     * @param {{running?: boolean, queue?: object[], isDiscovered?: (id: string) => boolean}} [opts]
     * @returns {{states: object, basis: string, stoppedAt: object|null}}
     */
    nodeStates({ running = false, queue = [], isDiscovered } = {}) {
        if (!this.model) return { states: {}, basis: 'live', stoppedAt: null };
        const costs = this.liveCosts();
        const told = this.toldModel();
        const view = viewStateOf(told, this.liveViewState(), { running, queue, costs, hidden: this.hiddenByIndex() });
        return { states: nodeStates(told, view.state, { costs, isDiscovered, hidden: this.hiddenByIndex() }), basis: view.basis, stoppedAt: view.stoppedAt };
    }

    nodeIndex(nodeId) {
        return this.model?.nodeIx.get(nodeId);
    }

    /**
     * Is the action of `b` performed from `a` with no move (`loopSupport.samePlace`)? Both are of this world, and in one
     * region (an exit: the one it leaves; the start: the one a loop begins in).
     */
    samePlace(a, b) {
        if (![a, b].every((id) => this.nodeIndex(id) !== undefined || this.exitIndex(id) !== undefined)) return false;
        return this._placeOf(a) === this._placeOf(b);
    }

    /** A node of the region a queued move leads to (`loopSupport.leadsTo`); null for any other entry. */
    leadsTo(entry) {
        const to = this.exit(entry?.params?.exit)?.to;
        return this.model?.nodes.find((n) => this._placeOf(n.id) === to)?.id ?? null;
    }

    /** The region (its index) `id` is in: a node's own, the one an exit leaves, the start's; undefined for none. */
    _placeOf(id) {
        const i = this.nodeIndex(id);
        if (i === undefined) return this.model?.exits?.[this.exitIndex(id)]?.from;
        return i === this.model.startIndex ? this.model.travelStart : this.model.nodes[i].region;
    }

    /**
     * Why a plain move to `id` is no way there, or null (`loopSupport.whyNotWalk`). ⚖ the maintainer 2026-12-27 (cbc203cd):
     * a move between nodes is free inside a region; into another region leads only an exit node's act, which is paid. A plain
     * move there would leave the loop standing in the old region.
     */
    whyNotWalk(id) {
        const to = this._placeOf(id);
        if (!(to >= 0) || to === standsIn(this.model, this.liveState())) return null;
        return { code: 'elsewhere', text: notWhereYouAreText(this.model.regions[to].name) };
    }

    /**
     * The paid moves that belong before a planned plain move to `id` at the end of the queue `path`, as `addCustomAction`
     * takes them (`loopSupport.movesBefore`). None inside a region, and none where no way leads there: the start gate refuses
     * that move. `from`: the region the move leaves, when it is not the one `path` ends in; one that is in no region here
     * (a menu, another game) says nothing.
     */
    movesBefore(id, path, from = null) {
        const to = this._placeOf(id);
        if (!(to >= 0)) return [];
        const own = from === null ? undefined : this._placeOf(from);
        const at = own >= 0 ? own : path.reduce((r, e) => this.exit(e.params?.exit)?.to ?? r, this.model.travelStart);
        if (to === at) return [];
        return (this.model.paths[at][to]?.moves ?? []).map((e) => {
            const x = this.model.exits[e];
            return { actionName: ACT_ACTION, params: { exit: x.id, label: x.label, regionName: x.id } };
        });
    }

    /**
     * A planned way over the rules' exits without its hops through other regions (`loopSupport.shortWay`): the graph may lead
     * out of a region and back, and `movesBefore` would pay for each crossing. In their place stands one move, which names no
     * exit, from where the way comes into the world to the first node it needs in the target's region.
     */
    shortWay(steps) {
        const enters = steps.findIndex((s) => this._placeOf(s.sourceRegion) >= 0);
        if (enters < 0) return steps;
        const to = this._placeOf(steps.at(-1).targetRegion);
        let hop = steps.length - 1;
        while (hop > enters && this._placeOf(steps[hop].sourceRegion) === to) hop -= 1;
        if (hop === enters) return steps;
        const direct = { sourceRegion: steps[enters].sourceRegion, targetRegion: steps[hop].targetRegion, exitName: null };
        return [...steps.slice(0, enters), direct, ...steps.slice(hop + 1)];
    }

    node(nodeId) {
        const i = this.nodeIndex(nodeId);
        return i === undefined ? null : this.model.nodes[i];
    }

    /** Node `nodeId`'s name as a text may say it: "???" while a mystery keeps it back; an unknown id as it is. */
    toldName(nodeId) {
        const i = this.nodeIndex(nodeId);
        return i === undefined ? nodeId : this.toldModel().nodes[i].name;
    }

    /**
     * Why node `nodeId` cannot be performed now, or null, as the PLAYER is told it. Mana is not considered.
     * AN-HOURS-1: while the case keeps the node's window back (`hidden`), an early or late node is "not now" (an early
     * one is refused, not waited for), and while it keeps the `after` back a node not reached is "not now".
     */
    whyNotAct(nodeId) {
        const why = this._whyNotLogic(nodeId);
        const i = this.nodeIndex(nodeId);
        if (i === undefined || why?.code === RUNTIME_REFUSALS.noWorld) return why;
        return maskWhy(why, this.hidden(nodeId), waitOf(this.model, this.liveState(), i));
    }

    /** Why the Loops queue takes no check of a location of `regionName`. An answer of the Case has no action at all. */
    _whyNoCheck(regionName) {
        return this.nodeIndex(regionName) === undefined
            ? { code: 'no-action', reason: 'No action earns this check, so the Loops queue cannot take it.' }
            : { code: 'check-by-action', reason: 'This check is earned by its action. Queue the action instead.' };
    }

    /**
     * "Add it to the Loops queue" and "Add the check to the path" on a location of `regionName`: what a click on the node's card
     * does. `{ok, text?}`. `how`: `performNode`'s `from` and `write`, for a click that puts it in place of the whole queue, or
     * its `block`, for one that acts at a block.
     */
    queueCheck(regionName, how) {
        if (this.nodeIndex(regionName) === undefined) {
            const { code, reason } = this._whyNoCheck(regionName);
            return { ok: false, code, text: reason };
        }
        return this.env.queueAct?.(regionName, how) ?? { ok: false, code: RUNTIME_REFUSALS.noWorld, text: 'no ActionNodes world is loaded' };
    }

    /** The model's own answer (`actionModel.whyNot`), nothing hidden: what an act completing from the queue obeys. */
    _whyNotLogic(nodeId) {
        if (!this.model) return { code: RUNTIME_REFUSALS.noWorld, text: 'no ActionNodes world is loaded' };
        const i = this.nodeIndex(nodeId);
        if (i === undefined) return { code: RUNTIME_REFUSALS.unknownNode, text: `'${nodeId}' is not a node of this world` };
        return whyNot(this.toldModel(), this.liveState(), i, { ignoreMana: true });
    }

    /**
     * AN-HOURS-1: what the case keeps back of node `nodeId` now, `{window, after}`: each true while the paper that tells
     * it is not held (its item not in the inventory). Every node of a world without a learnt box: nothing.
     */
    hidden(nodeId) {
        return hiddenOf(this.model?.told ?? null, nodeId, (item) => (this.held.get(item) ?? 0) > 0);
    }

    /** `hidden` by node index, for the pure display functions (nodeStates, nodePerformPlan, the planners' lines). */
    hiddenByIndex() {
        return (i) => this.hidden(this.model?.nodes[i]?.id);
    }

    isCleared(nodeId) {
        const i = this.nodeIndex(nodeId);
        return i !== undefined && isCleared(this.model, this.liveState(), i);
    }

    isReached(nodeId) {
        const i = this.nodeIndex(nodeId);
        return i !== undefined && isReached(this.model, this.liveState(), i);
    }

    /** The exit of `nodeId` a move uses: by exit name, else by its destination; null when neither names one. */
    exitOf(nodeId, { exitName = null, destination = null } = {}) {
        const n = this.node(nodeId);
        if (!n) return null;
        return (exitName && n.exits.find((e) => e.name === exitName))
            ?? (destination && n.exits.find((e) => e.target === destination))
            ?? null;
    }

    /**
     * Whether a move out of `nodeId` is allowed, or the refusal. ⛓ The multi-entry rule (AN-3a): an exit of the node,
     * forward or reverse, is open iff its TARGET is reached this loop. A move that names no exit of the node is open
     * when `nodeId` is cleared this loop (A1: its exits open on the action).
     *
     * A forward exit refused while its own source is not cleared says so (`not-cleared`, with the count): on a
     * one-member `after` set that is the whole reason. Refused with the source cleared (a multi-member set), it names
     * the members still to clear (`target-not-reached`).
     * @param {string} nodeId
     * @param {{exitName?: string|null, destination?: string|null}} [move]
     */
    whyNotLeave(nodeId, move = {}) {
        const n = this.node(nodeId);
        if (!n) return null; // not a node of this world: not ours to refuse
        const exit = this.exitOf(nodeId, move);
        const i = this.nodeIndex(nodeId);
        const notCleared = () => ({
            code: RUNTIME_REFUSALS.notCleared,
            text: `${this.toldName(nodeId)} is not cleared this loop (${this.counts[i]}/${n.limit}): its exits open after the action`,
        });
        // A move that names no exit (`shortWay`): free between nodes reached this loop.
        if (!exit && !move.exitName && this.nodeIndex(move.destination) !== undefined && this.isReached(move.destination)) return null;
        if (!exit) return this.isCleared(nodeId) ? null : notCleared();
        // AN-EXITS-1: an exit node is always open (joined to the start node, which is always reached).
        if (this.isReached(exit.target) || this.exitIndex(exit.target) !== undefined) return null;
        // AN-HOURS-1: the case keeps the target's `after` back: refused, no reason given.
        if (this.hidden(exit.target).after) return { ...NOT_NOW };
        const target = this.toldName(exit.target);
        if (exit.reverse) {
            return {
                code: RUNTIME_REFUSALS.targetNotReached,
                text: `${target} is not reached this loop: a move back opens to a node reached this loop`,
            };
        }
        if (!this.isCleared(nodeId)) return notCleared();
        return {
            code: RUNTIME_REFUSALS.targetNotReached,
            text: `${target} is not reached this loop: ${this.unclearedAfterText(exit.target)}`,
        };
    }

    /** "still to clear: A (0/1), B (1/2)" for the `after` set of `nodeId` closest to cleared. */
    unclearedAfterText(nodeId) {
        const t = this.node(nodeId);
        if (!t?.after?.length) return 'it has no way in';
        const missing = t.after.map((set) => set.filter((m) => this.counts[m] < this.model.nodes[m].limit));
        const best = missing.reduce((a, b) => (b.length < a.length ? b : a));
        return `still to clear: ${best.map((m) => `${this.toldName(this.model.nodes[m].id)} (${this.counts[m]}/${this.model.nodes[m].limit})`).join(', ')}`;
    }

    // ── The start gate (loopSupport.actionGate) ──────────────────────────

    /**
     * May this Loops queue entry start? `{ok: true}` or `{ok: false, reason, code}`.
     * @param {object} action - a queue entry
     */
    gate(action) {
        if (!this.model) return { ok: true };
        if (action?.type === 'customAction' && action.actionName === ACT_ACTION) {
            // AN-EXITS-1: a move — an `act` on an exit node (`params.exit`, queued there).
            const exitId = action.params?.exit ?? (this.exitIndex(action.sourceRegion) !== undefined ? action.sourceRegion : null);
            if (exitId != null) {
                if (exitId !== action.sourceRegion) {
                    return {
                        ok: false, code: RUNTIME_REFUSALS.wrongRegion,
                        reason: `the entry names exit '${exitId}' but is queued in '${action.sourceRegion}'`,
                    };
                }
                const why = this.whyNotMove(exitId);
                return why ? { ok: false, reason: why.text, code: why.code } : { ok: true };
            }
            // AN-EXITS-1, ⚖ the maintainer 2026-12-12 (no backward compatibility): an entry queued before moves were acts of
            // their own may still say the way there (`params.travel`); it is dropped here, before Loops prices the
            // entry, so the old way is never charged. The act is then judged as any act (elsewhere: refused).
            if (action.params && Object.hasOwn(action.params, 'travel')) delete action.params.travel;
            const nodeId = action.params?.nodeId ?? action.sourceRegion;
            if (nodeId !== action.sourceRegion) {
                return {
                    ok: false, code: RUNTIME_REFUSALS.wrongRegion,
                    reason: `the entry names node '${nodeId}' but is queued in '${action.sourceRegion}'`,
                };
            }
            // AN-HOURS-1: as the player is told it — a hidden window early or late, a hidden `after`: "not now".
            const why = this.whyNotAct(nodeId);
            if (why) return { ok: false, reason: why.text, code: why.code };
            // AN-TIME-2: an act never waits silently. Early, it is refused: the click and the bot queue a `wait` first.
            const early = this.waitBefore(nodeId);
            if (early > 0) {
                const node = this.node(nodeId);
                return {
                    ok: false, code: RUNTIME_REFUSALS.tooEarly,
                    reason: `${this.toldName(node.id)} opens at ${formatClock(this.model, node.from)}: queue a wait first (${this.formatAmount(early)})`,
                };
            }
            return { ok: true };
        }
        if (action?.type === 'customAction') {
            // ⚖ D6 (the maintainer 2026-11-16T19:59:48Z): no explore — or any other custom action — in ActionNodes. The entry's
            // own `queueActions` is the list (`strictQueueActions`); refused by name, as at queue time.
            const entry = substrateRegistry.get(ACTION_NODES_SUBSTRATE_ID);
            const refusal = strictQueueRefusal(entry?.loopSupport ?? { strictQueueActions: true, queueActions: [ACT_ACTION] },
                action.actionName, { substrateLabel: entry?.label ?? 'Action Nodes', region: action.sourceRegion });
            if (refusal) return refusal;
        }
        // ⚖ the maintainer 2026-12-27 (688475b1): a location is earned by its node's action, never by a check entry.
        if (action?.type === 'locationCheck') return { ok: false, ...this._whyNoCheck(action.sourceRegion) };
        if (action?.type === 'regionMove') {
            const why = this.whyNotLeave(action.sourceRegion, { exitName: action.exitUsed, destination: action.destinationRegion })
                ?? this.whyNotWalk(action.destinationRegion);
            return why ? { ok: false, reason: why.text, code: why.code } : { ok: true };
        }
        return { ok: true };
    }

    /** AN-EXITS-1: the index of exit node `exitId` (`go_<from>_<to>`), or undefined. */
    exitIndex(exitId) {
        return this.model?.exitIx?.get(exitId);
    }

    /** AN-EXITS-1: exit node `exitId` (`{id, from, to, cost, label}`, region indices), or null. */
    exit(exitId) {
        const e = this.exitIndex(exitId);
        return e === undefined ? null : this.model.exits[e];
    }

    /** AN-EXITS-1: why exit `exitId` cannot be taken now (it does not leave where the loop stands), or null. Mana aside. */
    whyNotMove(exitId) {
        if (!this.model) return { code: RUNTIME_REFUSALS.noWorld, text: 'no ActionNodes world is loaded' };
        const e = this.exitIndex(exitId);
        if (e === undefined) return { code: RUNTIME_REFUSALS.unknownExit, text: `'${exitId}' is not an exit of this world` };
        return whyNotMove(this.model, this.liveState(), e, { ignoreMana: true });
    }

    /** AN-EXITS-1: an exit's live price — its cost after the region-XP discount of its own node, like any act. */
    _liveExitPrice(e) {
        const x = this.model.exits[e];
        return this.env.xpAdjustedCost ? this.env.xpAdjustedCost(x.cost, x.id) : x.cost;
    }

    /** How long node `nodeId` would wait now before it may start (0 inside or past its window). */
    waitBefore(nodeId) {
        const i = this.nodeIndex(nodeId);
        return i === undefined ? 0 : waitOf(this.model, this.liveState(), i);
    }

    // ── Performing ───────────────────────────────────────────────────────

    /**
     * Perform node `nodeId` once: results, discovery on the first clear, the check once. The caller has paid.
     * @returns {{ok: true, cleared: boolean, checkSent: string|null} | {ok: false, code: string, text: string}}
     */
    perform(nodeId, { fromLoop = false } = {}) {
        // The model's own rule (AN-HOURS-1: not the player's "not now"): an act the queue started completes by it.
        const why = this._whyNotLogic(nodeId);
        if (why) {
            this._log('warn', `[actionNodes] ${nodeId}: not performed — ${why.text}`);
            return { ok: false, ...why };
        }
        const i = this.nodeIndex(nodeId);
        const node = this.model.nodes[i];
        const delta = { stats: {}, resources: {} };
        for (const [s, n] of node.addStats) delta.stats[this.model.statIds[s]] = n;
        for (const [r, n] of node.addRes) delta.resources[this.model.resourceIds[r]] = n;
        const applied = this.env.ledger?.()?.apply(delta, { source: `act:${nodeId}` });
        if (applied && !applied.ok) {
            this._log('warn', `[actionNodes] ${nodeId}: the ledger refused the results — ${applied.text}`);
            return { ok: false, code: applied.code, text: applied.text };
        }
        // ⛓ The clock: the wait (outside Loop mode only: in Loop mode a `wait` entry ran first) plus the price paid.
        const firstThisLoop = !this._progressed();
        const live = this.liveState();
        const wait = waitOf(this.model, live, i);
        // AN-TIME-3: the log — a wait paid here (outside Loop mode) is its own step, then the act.
        if (wait > 0) appendStep(this.loopRecords, this.loopNumber, { wait, start: this.clock, end: this.clock + wait });
        const start = this.clock + wait;
        this.clock = start + this._livePrice(i);
        if (node.region >= 0) this.at = node.region;
        this.counts[i] += 1;
        const firstEver = !this.completedLoops.has(nodeId);
        if (firstEver) this.completedLoops.set(nodeId, this.loopNumber);
        const learned = this._learn(node);
        const willSend = !!node.location && !this.sentChecks.has(node.location) && !this.checked.has(node.location);
        const step = { node: nodeId, start, end: this.clock };
        if (willSend) step.check = node.location;
        if (learned.length) step.learned = learned;
        const idx = appendStep(this.loopRecords, this.loopNumber, step);
        const recordMoved = recordCompletion(this.loopRecords, nodeId, this.loopNumber, idx, step);
        // AN-REC-1: a typed mystery world keeps every visit of every loop, so each one is saved.
        const typed = this.model.mysteryDay != null;
        if (typed) appendMysteryVisit(this.mysteryVisits, this.loopNumber, nodeId, start);
        if (typed || firstEver || firstThisLoop || recordMoved) this._saveHistory();
        if (node.addMana > 0) this.env.gainMana?.({ substrateId: ACTION_NODES_SUBSTRATE_ID, amount: node.addMana });
        const cleared = this.counts[i] >= node.limit;
        if (cleared) this.cleared.add(nodeId);
        const forward = node.exits.filter((e) => !e.reverse);
        if (cleared && !this.discovered.has(nodeId) && forward.length) {
            this.discovered.add(nodeId);
            try {
                this.env.revealExits?.(nodeId, forward.map((e) => e.name));
            } catch (e) {
                this._log('warn', `[actionNodes] ${nodeId}: revealing its exits failed — ${e?.message ?? e}`);
            }
        }
        let checkSent = null;
        if (node.location && !this.sentChecks.has(node.location) && !this.checked.has(node.location)) {
            this.sentChecks.add(node.location);
            checkSent = node.location;
            this.env.dispatch?.('user:locationCheck', { locationName: node.location, regionName: nodeId, fromLoop }, { initialTarget: 'bottom' });
        }
        this._refreshShown();
        this._changed(`act:${nodeId}`);
        return { ok: true, cleared, checkSent, learned, wait };
    }

    /**
     * AN-EXITS-1: take exit `exitId` once (the caller has paid): the clock moves by its price and the loop stands in
     * its `to`. Logged as a step `{exit, start, end}`; in a typed mystery world noted as a MOVE (`{move: <region id>,
     * at}` in the record), never a visit. Never a check.
     * @returns {{ok: true, to: string} | {ok: false, code: string, text: string}}
     */
    move(exitId) {
        const why = this.whyNotMove(exitId);
        if (why) {
            this._log('warn', `[actionNodes] ${exitId}: not moved — ${why.text}`);
            return { ok: false, ...why };
        }
        const first = !this._progressed();
        const e = this.exitIndex(exitId);
        const x = this.model.exits[e];
        const start = this.clock;
        this.clock = start + this._liveExitPrice(e);
        this.at = x.to;
        appendStep(this.loopRecords, this.loopNumber, { exit: exitId, start, end: this.clock });
        const typed = this.model.mysteryDay != null;
        if (typed) {
            const k = this.mysteryVisits[this.loopNumber]?.length ?? 0;
            appendMysteryMove(this.mysteryMoves, this.loopNumber, this.model.regions[x.to].id, start, k);
        }
        if (typed || first) this._saveHistory();
        this._changed(`move:${exitId}`);
        return { ok: true, to: this.model.regions[x.to].id };
    }

    /**
     * Outside Loop mode, AN-EXITS-1: take exit `exitId` at once, charging the shared pool its live price as `actNow`
     * charges an act (short: what is left is spent and the loop ends, ⚖ Q1).
     * @returns {{ok: boolean, completed: boolean, code?: string, text?: string, price?: number}}
     */
    moveNow(exitId) {
        const why = this.whyNotMove(exitId);
        if (why) return { ok: false, completed: false, ...why };
        const e = this.exitIndex(exitId);
        const x = this.model.exits[e];
        const gs = this.env.gameState?.();
        const price = this._liveExitPrice(e);
        const have = gs?.getCurrentMana?.() ?? Number.POSITIVE_INFINITY;
        if (have + 1e-9 < price) {
            if (have > 0) this.env.chargeMana?.({ substrateId: ACTION_NODES_SUBSTRATE_ID, amount: have, regionId: exitId });
            this.env.fireReset?.();
            const pool = this.poolName().toLowerCase();
            return { ok: false, completed: false, code: 'mana', text: `short of ${pool}: ${x.label} costs ${this.formatAmount(price)}, ${this.formatAmount(have)} left — the loop ends`, price };
        }
        const charged = this.env.chargeMana?.({ substrateId: ACTION_NODES_SUBSTRATE_ID, amount: price, regionId: exitId }) ?? { depleted: false };
        const result = this.move(exitId);
        const empty = (gs?.getCurrentMana?.() ?? 1) <= 0 && !gs?.noManaDepletionReset;
        if (charged?.depleted && empty) this.env.fireReset?.();
        return { ...result, completed: result.ok, price };
    }

    _livePrice(i) {
        const n = this.model.nodes[i];
        return this.env.xpAdjustedCost ? this.env.xpAdjustedCost(n.time, n.id) : n.time;
    }

    /** Learn what node `node` teaches: the runtime's set, and the flag's event location collected in the app. */
    _learn(node) {
        const learned = [];
        for (const k of node.learns ?? []) {
            const flag = this.model.knowledge[k];
            if (!flag || this.known.has(flag.id)) continue;
            this.known.add(flag.id);
            learned.push(flag.id);
            try {
                this.env.collectEvent?.(knowledgeLocationNameOf(node.name, flag.name));
            } catch (e) {
                this._log('warn', `[actionNodes] ${node.id}: collecting '${flag.name}' failed — ${e?.message ?? e}`);
            }
        }
        return learned;
    }

    /** A `wait` entry completed: the clock moves on by its length (the queue charged the pool). */
    onWaitCompleted(units) {
        if (!this.model) return;
        const first = !this._progressed();
        const n = Math.max(0, Number(units) || 0);
        if (n > 0) appendStep(this.loopRecords, this.loopNumber, { wait: n, start: this.clock, end: this.clock + n });
        this.clock += n;
        if (first) this._saveHistory();
        this._changed('wait');
    }

    /** Loops' `loop:actionCompleted`: the queue paid for and ran one `act`. */
    onActionCompleted({ actionName, regionName, params } = {}) {
        if (!this.model) return null;
        if (actionName === WAIT_ACTION) {
            this.onWaitCompleted(waitUnitsOf({ params }));
            return { ok: true, waited: waitUnitsOf({ params }) };
        }
        if (actionName !== ACT_ACTION) return null;
        // AN-EXITS-1: a move (an `act` on an exit node).
        const exitId = params?.exit ?? (this.exitIndex(regionName) !== undefined ? regionName : null);
        if (exitId != null) return this.move(exitId);
        return this.perform(params?.nodeId ?? regionName, { fromLoop: true });
    }

    /**
     * Outside Loop mode: perform at once, charging the shared pool here (design §2). Short of mana, the node is
     * started anyway (⚖ Q1): what is left is spent (region XP), the action does not complete, and the loop resets.
     * @returns {{ok: boolean, completed: boolean, code?: string, text?: string, price?: number}}
     */
    actNow(nodeId) {
        const why = this.whyNotAct(nodeId);
        if (why) return { ok: false, completed: false, ...why };
        const node = this.node(nodeId);
        const gs = this.env.gameState?.();
        // E2: an early start waits for the window and pays the wait (no region-XP discount on it).
        const price = (this.env.xpAdjustedCost ? this.env.xpAdjustedCost(node.time, nodeId) : node.time) + this.waitBefore(nodeId);
        const have = gs?.getCurrentMana?.() ?? Number.POSITIVE_INFINITY;
        if (have + 1e-9 < price) {
            if (have > 0) this.env.chargeMana?.({ substrateId: ACTION_NODES_SUBSTRATE_ID, amount: have, regionId: nodeId });
            this.env.fireReset?.();
            const pool = this.poolName().toLowerCase();
            return { ok: false, completed: false, code: 'mana', text: `short of ${pool}: ${this.toldName(node.id)} costs ${this.formatAmount(price)}, ${this.formatAmount(have)} left — the loop ends`, price };
        }
        const charged = price > 0
            ? this.env.chargeMana?.({ substrateId: ACTION_NODES_SUBSTRATE_ID, amount: price, regionId: nodeId })
            : { depleted: false };
        const result = this.perform(nodeId, { fromLoop: false });
        // results.mana lands before the depletion check: a node that refills the pool does not end the loop
        const empty = (gs?.getCurrentMana?.() ?? 1) <= 0 && !gs?.noManaDepletionReset;
        if (charged?.depleted && empty) this.env.fireReset?.();
        return { ...result, completed: result.ok, price };
    }

    // ── Reporting ────────────────────────────────────────────────────────

    /** The state the panel and the tests read. */
    snapshot() {
        if (!this.model) return { loaded: false };
        const ledger = this.env.ledger?.();
        return {
            loaded: true,
            graphId: this.model.block.graph_id,
            name: this.model.block.name,
            playerId: this.playerId,
            nodes: this.model.nodes.map((n, i) => ({
                id: n.id, name: n.name, kind: n.kind, time: n.time, limit: n.limit, count: this.counts[i],
                cleared: isCleared(this.model, this.liveState(), i), reached: isReached(this.model, this.liveState(), i),
                location: n.location,
            })),
            ledger: ledger?.snapshot?.() ?? null,
            held: Object.fromEntries(this.held),
            sentChecks: [...this.sentChecks],
            discovered: [...this.discovered],
            clock: this.clock,
            clockText: this.model.clock || this.model.windowed ? formatClock(this.model, this.clock) : null,
            where: regionNameOf(this.model, this.liveState()),
            known: this.knownIds(),
            loop: this.loopNumber,
            completedBefore: this.completedBefore(),
            poolName: this.poolName(),
        };
    }

    _changed(source) {
        try { this.env.publish?.(ACTION_NODES_STATE_EVENT, { source, loaded: this.isLoaded() }); } catch { /* ignore */ }
    }
}

/**
 * The key a world's history is saved under: the graph, the generation seed and the slot (design §5: "keyed like the
 * game's save"). Null when the rules carry no graph id.
 */
export function historyKeyOf(rulesJson, playerId, block) {
    const graph = block?.graph_id;
    if (!graph) return null;
    const seed = rulesJson?.seed_name || rulesJson?.generation_seed || '';
    return `${graph}:${seed}:${playerId}`;
}

let _runtime = null;

/** The app's one runtime (created on first use; index.js injects the env). */
export function getActionNodesRuntime() {
    if (!_runtime) _runtime = new ActionNodesRuntime();
    return _runtime;
}

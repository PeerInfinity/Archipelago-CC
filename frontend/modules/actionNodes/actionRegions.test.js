/**
 * AN-REGIONS-1 / AN-EXITS-1: regions in ActionNodes, as a general feature (⚖ the maintainer 2026-12-07: "General feature",
 * "Where you are", "Group nodes by region"; 2026-12-11: a separate exit node per region transition, its cost the
 * transition's; no transition happens by selecting an action elsewhere, and no move is charged unasked).
 *
 * The world is the fixture `fixtures/regions-toy.json` (three regions, every direction listed with the town–quay–yard
 * costs of the game's Last Tide, a pool of 6 h). Its goal needs three visits and then the yard, and exactly ONE order
 * of them fits — and only with "An Extra Hour" (7 h): letter (town) → go to the quay (1) → notice → ferry (opens at
 * 3) → go to the yard (2) → boathouse. Every other order spends more on the road or misses the ferry.
 *
 * The search is held to an INDEPENDENT reference (`referenceWalk`, written here from the rule as the game states it:
 * moves are acts of their own, any exit at any time, full state, no merging, no cheapest-path shortcut) on random
 * graphs with regions (some pairs with no direct way, costs differing each way), windows and boons.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateActionGraph, ACTION_GRAPH_REFUSALS, exitIdOf } from './actionGraph.js';
import {
    buildActionModel, loopStartState, perform, whyNot, waitOf, applyWait, regionNameOf, routeOf, moveBy, whyNotMove,
    whyNotVia, performVia, stepsOf,
} from './actionModel.js';
import { deriveActionLogic, describeWitness, enumerateLoop, itemCombinations } from './actionSearch.js';
import { planLoop, relevantNodes, leastShortPlan, orderForMana } from './actionPlanner.js';
import { routeOfPlan, planLiveLoop } from './actionLoopBot.js';
import { compileActionGraph, EXIT_PAYLOAD_KIND } from './actionGraphCompiler.js';
import { ActionNodesRuntime, runtimeModelOf, RUNTIME_REFUSALS } from './actionNodesRuntime.js';
import { nodeStates, queueEndState } from './nodeStates.js';
import { nodeCardModel } from './nodeCard.js';
import { planPerform } from './nodePerformPlan.js';
import { routeDialogOf, ROUTE_DIALOG_KINDS } from './routeDialog.js';
import { substrateRegistryEntry, regionDisplayKeyOf } from './actionNodesLibrary.js';
import { goToText, notWhereYouAreText, noOpenWayText, whereYouAreText } from './regionWords.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { resourcesPanelModel } from '../resourceChannels/resourcesPanel.js';
import { ACT_ACTION, WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(join(HERE, f), 'utf8'));
const TOY = load('fixtures/regions-toy.json');
const P = '1';
const clone = (x) => JSON.parse(JSON.stringify(x));
const codesOf = (g) => validateActionGraph(g).errors.map((e) => e.code);
const R = ACTION_GRAPH_REFUSALS;
const ix = (m, id) => m.nodeIx.get(id);
const ex = (m, from, to) => m.exitIx.get(exitIdOf(from, to));
const exitOf = (g, from, to) => g.travel.exits.find((x) => x.from === from && x.to === to);

describe('the graph format: regions, exits and a node\'s region, refused by name', () => {
    it('the toy is valid', () => {
        expect(validateActionGraph(TOY)).toEqual({ ok: true, errors: [] });
    });
    const cases = [
        ['regions without travel', (g) => { delete g.travel; }, R.REGIONS_WITHOUT_TRAVEL],
        ['travel without regions', (g) => { delete g.regions; }, R.TRAVEL_WITHOUT_REGIONS],
        ['a region with no name', (g) => { g.regions.town = {}; }, R.BAD_REGIONS],
        ['a region with another field', (g) => { g.regions.town.places = []; }, R.BAD_REGIONS],
        ['two regions with one name', (g) => { g.regions.yard.name = 'the town'; }, R.DUPLICATE_NAME],
        ['travel with another field', (g) => { g.travel.speed = 2; }, R.BAD_TRAVEL],
        ['the old default cost, by name', (g) => { g.travel.cost = 1; }, R.TRAVEL_OLD_FIELD],
        ['the old pair table, by name', (g) => { g.travel.between = [{ a: 'quay', b: 'yard', cost: 2 }]; }, R.TRAVEL_OLD_FIELD],
        ['exits that are not a list', (g) => { g.travel.exits = {}; }, R.BAD_TRAVEL],
        ['an exit with another field', (g) => { g.travel.exits[0].speed = 1; }, R.BAD_TRAVEL],
        ['an unknown start', (g) => { g.travel.start = 'moon'; }, R.TRAVEL_START_UNKNOWN],
        ['an exit cost that is not a number', (g) => { g.travel.exits[0].cost = '2'; }, R.TRAVEL_COST_INVALID],
        ['an exit cost of 0 (no free move; no default)', (g) => { g.travel.exits[0].cost = 0; }, R.TRAVEL_COST_INVALID],
        ['an exit with no cost', (g) => { delete g.travel.exits[0].cost; }, R.TRAVEL_COST_INVALID],
        ['an empty label', (g) => { g.travel.exits[0].label = ' '; }, R.BAD_TRAVEL],
        ['an exit from an unknown region', (g) => { g.travel.exits[0].from = 'moon'; }, R.TRAVEL_EXIT_UNKNOWN_REGION],
        ['an exit to an unknown region', (g) => { g.travel.exits[0].to = 'moon'; }, R.TRAVEL_EXIT_UNKNOWN_REGION],
        ['a self-exit', (g) => { g.travel.exits[0].to = 'town'; }, R.TRAVEL_EXIT_SELF],
        ['a direction given twice', (g) => { g.travel.exits.push({ from: 'quay', to: 'yard', cost: 5 }); }, R.TRAVEL_EXIT_DUPLICATE],
        ['a region holding a node that no exits reach from the start', (g) => {
            g.travel.exits = g.travel.exits.filter((x) => x.to !== 'yard');
        }, R.TRAVEL_REGION_UNREACHABLE],
        ['an exit whose region is a node\'s', (g) => { g.nodes.go_town_quay = { ...g.nodes.letter, name: 'Another Letter' }; }, R.TRAVEL_EXIT_ID_TAKEN],
        ['region XP on in a world with regions (a move must have no effect beyond time and place)', (g) => {
            g.settings = { xpEffect: 'cost' };
        }, R.TRAVEL_XP_EFFECT],
        ['a node in an unknown region', (g) => { g.nodes.letter.region = 'moon'; }, R.NODE_REGION_UNKNOWN],
        ['a node with no region', (g) => { delete g.nodes.letter.region; }, R.NODE_REGION_MISSING],
        ['a region on a graph without regions', (g) => { delete g.regions; delete g.travel; for (const n of Object.values(g.nodes)) if (n.kind !== 'check') delete n.region; }, R.NODE_REGION_ON_PLAIN_GRAPH],
    ];
    it.each(cases)('%s', (_name, mutate, code) => {
        const g = clone(TOY);
        mutate(g);
        expect(codesOf(g)).toContain(code);
    });
    it('each direction is its own exit: the way back is no duplicate, and costs may differ each way', () => {
        const g = clone(TOY);
        exitOf(g, 'yard', 'quay').cost = 5;
        expect(validateActionGraph(g)).toEqual({ ok: true, errors: [] });
    });
    it('a pair with no entry has no direct way (valid while every node region is reached)', () => {
        const g = clone(TOY);
        g.travel.exits = g.travel.exits.filter((x) => !(x.from === 'town' && x.to === 'yard'));
        expect(validateActionGraph(g).ok).toBe(true);
        const m = buildActionModel(g);
        expect(m.paths[m.regionIx.get('town')][m.regionIx.get('yard')].moves.map((e) => m.exits[e].id)).toEqual(['go_town_quay', 'go_quay_yard']);
    });
    it('a region that cannot be left is a WARNING, not a refusal', () => {
        const g = clone(TOY);
        g.travel.exits = g.travel.exits.filter((x) => x.from !== 'yard');
        const v = validateActionGraph(g);
        expect(v.ok).toBe(true);
        expect(v.warnings.map((w) => [w.code, w.path])).toEqual([[R.TRAVEL_REGION_NO_EXIT, 'regions.yard']]);
    });
    it('region XP is allowed with one parent region and no exits: there is no move for it to touch', () => {
        const g = clone(TOY);
        g.regions = { town: g.regions.town };
        g.travel = { start: 'town', exits: [] };
        for (const n of Object.values(g.nodes)) if (n.region) n.region = 'town';
        g.settings = { xpEffect: 'cost' };
        expect(validateActionGraph(g)).toEqual({ ok: true, errors: [] });
    });
    it('the start may stand without a region', () => {
        expect(TOY.nodes.square.region).toBeUndefined();
        const g = clone(TOY);
        g.nodes.square.region = 'quay';
        expect(validateActionGraph(g).ok).toBe(true);
    });
});

describe('the model: state = counts + where the loop stands; a move is an act of its own', () => {
    const m = buildActionModel(TOY);
    it('a loop begins in travel.start; a graph without regions has no `at` at all', () => {
        expect(loopStartState(m).at).toBe(m.regionIx.get('town'));
        const plain = buildActionModel(load('fixtures/harbour-morning.json'));
        expect(plain.regioned).toBe(false);
        expect('at' in loopStartState(plain)).toBe(false);
    });
    it('the exits are the data\'s, in order, with their ids and labels ("Go to …" by default, else the data\'s)', () => {
        expect(m.exits.map((x) => [x.id, x.cost, x.label])).toEqual([
            ['go_town_quay', 1, 'Go to the quay'], ['go_quay_town', 1, 'Go to the town'], ['go_quay_yard', 2, 'Go to the yard'],
            ['go_yard_quay', 2, 'Go to the quay'], ['go_town_yard', 3, 'Go to the yard'], ['go_yard_town', 3, 'Go to the town'],
        ]);
        const g = clone(TOY);
        exitOf(g, 'town', 'quay').label = 'Walk down to the water';
        expect(buildActionModel(g).exits[0].label).toBe('Walk down to the water');
    });
    it('⛔ a node elsewhere is refused where the loop stands ("The quay is not where you are."); no price includes a way', () => {
        const s0 = loopStartState(m);
        const notice = ix(m, 'notice');
        expect(whyNot(m, s0, notice)).toEqual({ code: 'elsewhere', text: notWhereYouAreText('the quay'), region: m.regionIx.get('quay') });
        expect(notWhereYouAreText('the quay')).toBe('The quay is not where you are.');
        // the act's own price alone, wherever it is performed from: clock and pool pay its time, nothing else
        const direct = perform(m, s0, notice);
        expect([direct.clock, direct.mana]).toEqual([1, TOY.loop.mana - 1]);
        // the move first, priced its own cost, then the act
        const moved = moveBy(m, s0, ex(m, 'town', 'quay'));
        expect([moved.clock, moved.mana, moved.at]).toEqual([1, TOY.loop.mana - 1, m.regionIx.get('quay')]);
        expect(whyNot(m, moved, notice)).toBeNull();
        const s1 = perform(m, moved, notice);
        expect([s1.clock, s1.mana, s1.counts[notice], s1.at]).toEqual([2, TOY.loop.mana - 2, 1, m.regionIx.get('quay')]);
    });
    it('a move leaves only where the loop stands, and never to where it is (no self-exit exists)', () => {
        const s0 = loopStartState(m);
        expect(whyNotMove(m, s0, ex(m, 'quay', 'yard'))?.code).toBe('elsewhere');
        expect(whyNotMove(m, s0, ex(m, 'town', 'quay'))).toBeNull();
        expect(m.exits.some((x) => x.from === x.to)).toBe(false);
    });
    it('the path: cheapest total, then fewer moves (town → yard: the direct 3 beats town → quay → yard 1 + 2)', () => {
        const s0 = loopStartState(m);
        expect(routeOf(m, s0, ix(m, 'boathouse'))).toEqual({ moves: [ex(m, 'town', 'yard')], cost: 3 });
        expect(routeOf(m, s0, ix(m, 'letter'))).toEqual({ moves: [], cost: 0 });
    });
    it('a wait is measured from the ARRIVAL (the moves first, then the wait), and does not move the loop', () => {
        const s0 = loopStartState(m);
        const ferry = ix(m, 'ferry');
        expect(waitOf(m, s0, ferry)).toBe(3); // opens at 3, here at 0 (the wait alone, where it stands)
        const s1 = performVia(m, s0, ferry);
        expect(s1.clock).toBe(4); // 1 move + 2 wait + 1
        const waited = applyWait(m, s0, 2);
        expect(waited.at).toBe(s0.at);
    });
    it('too late counts the moves: at the quay at 3 the ferry starts; from the town at 3 it does not', () => {
        const s = { ...loopStartState(m), clock: 3 };
        expect(whyNotVia(m, s, ix(m, 'ferry'))?.code).toBe('too-late');
        expect(whyNot(m, { ...s, at: m.regionIx.get('quay') }, ix(m, 'ferry'))).toBeNull();
    });
    it('the pool covers the moves and the act: short by the rest', () => {
        const r = whyNotVia(m, { ...loopStartState(m), mana: 1.5 }, ix(m, 'notice'));
        expect(r?.code).toBe('mana');
        expect(r.short).toBeCloseTo(0.5);
        expect(whyNotVia(m, { ...loopStartState(m), mana: 0.5 }, ix(m, 'notice'))?.code).toBe('mana'); // the move itself
    });
    it('stepsOf puts the moves back into a plan, each beginning where the last act ended', () => {
        const steps = stepsOf(m, loopStartState(m, { 'extra-hour': 1 }), ['letter', 'notice', 'ferry', 'boathouse'].map((id) => ix(m, id)));
        expect(steps.map((st) => [st.exit !== undefined ? m.exits[st.exit].id : m.nodes[st.node].id, st.start])).toEqual([
            ['letter', 0], ['go_town_quay', 1], ['notice', 2], ['ferry', 3], ['go_quay_yard', 4], ['boathouse', 6],
        ]);
    });
    it('the region a state stands in, by name', () => {
        expect(regionNameOf(m, loopStartState(m))).toBe('the town');
        expect(regionNameOf(buildActionModel(load('fixtures/harbour-morning.json')), {})).toBeNull();
    });
});

describe('the logic: the search keys on counts AND position, and agrees with the rule', () => {
    const m = buildActionModel(TOY);
    const logic = deriveActionLogic(m);
    it('the toy: only the cheap route fits, and only with the Extra Hour', () => {
        const goal = logic.perform[ix(m, 'boathouse')].map((w) => describeWitness(m, w));
        expect(goal).toEqual([{
            items: { 'An Extra Hour': 1 }, plan: 'Post the Letter → Read the Notice on the Quay → Meet the Ferry → Open the Boathouse',
            steps: ['letter', 'notice', 'ferry', 'boathouse'], mana_left: 0,
        }]);
        for (const id of ['notice', 'letter', 'ferry']) expect(logic.perform[ix(m, id)].map((w) => w.items)).toEqual([[0, 0]]);
    });
    it('with a cheaper way to the yard the goal would need no item (so the moves are what the rule above is about)', () => {
        const g = clone(TOY);
        exitOf(g, 'quay', 'yard').cost = 1;
        const cheap = buildActionModel(g);
        expect(deriveActionLogic(cheap).perform[ix(cheap, 'boathouse')].map((w) => w.items)).toEqual([[0, 0]]);
    });

    it('random graphs with regions, exits, windows and boons: the derived logic is the full-state reference\'s', () => {
        let compared = 0;
        let differsFromCountsKey = 0;
        let keepsTwoPositions = 0;
        let multiMove = 0;
        for (let seed = 1; seed <= 300; seed += 1) {
            const g = randomRegionedGraph(seed);
            if (!validateActionGraph(g).ok) continue;
            const model = buildActionModel(g);
            if (model.paths.some((row) => row.some((p) => p && p.moves.length > 1))) multiMove += 1;
            const derived = deriveActionLogic(model);
            for (const items of itemCombinations(model)) {
                const ref = referenceWalk(g, items);
                model.nodes.forEach((n, i) => {
                    if (i === model.startIndex) return;
                    const viaLogic = derived.perform[i].some((w) => w.items.every((k, d) => k <= items[d]));
                    expect(viaLogic, `seed ${seed} node ${n.id} items ${items}`).toBe(ref.performed.has(n.id));
                });
                compared += 1;
                if (countsOnlyPerformable(model, items) !== ref.performed.size) differsFromCountsKey += 1;
                const ats = new Map();
                for (const e of enumerateLoop(model, { items }).entries) {
                    const k = e.state.counts.join(',');
                    if (!ats.has(k)) ats.set(k, new Set());
                    ats.get(k).add(e.state.at);
                }
                if ([...ats.values()].some((set) => set.size > 1)) keepsTwoPositions += 1;
            }
        }
        expect(compared).toBeGreaterThan(300);
        // The position is in the key: on some of these the search keeps one count vector at two positions.
        expect(keepsTwoPositions).toBeGreaterThan(0);
        // AN-EXITS-1, measured 2026-12-12: a counts-only key (earliest clock kept) found the same nodes on every graph
        // here (0 of 5,900 at 3,000 seeds) — a property of this generator, not a licence to drop the position.
        void differsFromCountsKey;
        // Not vacuous: some graphs have pairs with no direct way, so a path of several moves.
        expect(multiMove).toBeGreaterThan(20);
    });
});

describe('the planner and its cone respect the moves', () => {
    const m = buildActionModel(TOY);
    it('the plan takes the only order that fits', () => {
        const p = planLoop(m, { items: { 'extra-hour': 1 } });
        expect(p.kind).toBe('goal');
        expect(p.plan).toEqual(['letter', 'notice', 'ferry', 'boathouse']);
        expect(planLoop(m, {}).kind).not.toBe('goal');
    });
    it('the cone is exact (the same least shortfall as the whole graph)', () => {
        const s = loopStartState(m);
        for (let t = 0; t < m.nodes.length; t += 1) {
            if (t === m.startIndex) continue;
            const a = leastShortPlan(m, s, t, undefined);
            const b = leastShortPlan(m, s, t, undefined, undefined, { cone: false });
            expect(a?.short ?? null, m.nodes[t].id).toEqual(b?.short ?? null);
        }
    });
    it('a detour cheaper than the direct exit is the path itself (the target alone reaches the yard in 2, not 9)', () => {
        const g = clone(TOY);
        exitOf(g, 'town', 'yard').cost = 9;
        exitOf(g, 'quay', 'yard').cost = 1;
        g.nodes.stall = { name: 'Buy a Pie at the Quay', kind: 'action', time: 0, limit: 1, region: 'quay', after: [['square']] };
        g.nodes.yardcheck = { name: 'Count the Boats', kind: 'action', time: 1, limit: 1, region: 'yard', after: [['square']] };
        const nm = buildActionModel(g);
        const s = loopStartState(nm);
        const t = ix(nm, 'yardcheck');
        expect(routeOf(nm, s, t).cost).toBe(2); // town → quay → yard, not the direct 9
        expect(relevantNodes(nm, s, t)[t]).toBe(true);
        const best = leastShortPlan(nm, s, t);
        expect(best.short).toBe(0);
        expect(best.short).toBe(leastShortPlan(nm, s, t, undefined, undefined, { cone: false }).short);
        const alone = enumerateLoop(nm, { start: s, ignoreMana: true, allowed: nm.nodes.map((_, i) => i === t) });
        expect(Math.min(...alone.entries.filter((e) => e.via === t).map((e) => e.state.clock))).toBe(3);
    });
    it('a reorder for mana never takes a longer road', () => {
        const s = loopStartState(m);
        const plan = ['letter', 'notice', 'ferry', 'boathouse'].map((id) => ix(m, id));
        expect(orderForMana(m, s, plan)).toEqual(plan);
    });
});

describe('the live bot: each move an act on its exit node, then the visit', () => {
    // the runtime's model: its nodes carry the exits a route walks
    const rules = compileActionGraph(TOY).rules;
    const m = runtimeModelOf(rules.action_nodes[P], Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload])));
    const custom = (path) => path.filter((e) => e.type === 'customAction')
        .map((e) => [e.actionName, e.params.exit ?? e.params.nodeId, ...(e.params.units !== undefined ? [e.params.units] : [])]);
    it('routeOfPlan queues each move as its own act (on its exit node, its label), and no act states a way', () => {
        const path = routeOfPlan(m, loopStartState(m, { 'extra-hour': 1 }), ['letter', 'notice', 'ferry', 'boathouse'], null, { startRegion: 'Menu', unit: 'h' });
        expect(custom(path)).toEqual([
            [ACT_ACTION, 'letter'], [ACT_ACTION, 'go_town_quay'], [ACT_ACTION, 'notice'], [ACT_ACTION, 'ferry'],
            [ACT_ACTION, 'go_quay_yard'], [ACT_ACTION, 'boathouse'],
        ]);
        const move = path.find((e) => e.params?.exit === 'go_town_quay');
        expect(move).toMatchObject({ sourceRegion: 'go_town_quay', params: { exit: 'go_town_quay', label: 'Go to the quay', regionName: 'go_town_quay' } });
        expect(path.some((e) => e.params && 'travel' in e.params)).toBe(false);
        // and no step between nodes: the one into the world, then acts
        expect(path.filter((e) => e.type === 'regionMove').map((e) => [e.sourceRegion, e.destinationRegion])).toEqual([['Menu', 'square']]);
        const solo = routeOfPlan(m, loopStartState(m), ['ferry'], null, { startRegion: 'Menu', unit: 'h' });
        expect(custom(solo)).toEqual([[ACT_ACTION, 'go_town_quay'], [WAIT_ACTION, 'ferry', 2], [ACT_ACTION, 'ferry']]);
    });
});

/* ── the runtime ─────────────────────────────────────────────────────────────────────────────────────────────── */

const TOY_RULES = compileActionGraph(TOY).rules;
const payloadsOf = (rules) => Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload]));

function runtimeOf(rules, mana = 7) {
    const bus = { events: [], publish(name, data) { this.events.push({ name, data }); }, subscribe: () => () => {} };
    const gs = new GameState(bus);
    const ledger = new ResourceLedger();
    const charged = [];
    const rt = new ActionNodesRuntime({
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        chargeMana: ({ amount, regionId }) => { gs.deductMana(amount); charged.push([regionId, amount]); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        gainMana: ({ amount }) => gs.gainMana(amount), xpAdjustedCost: (base) => base, fireReset: () => gs.triggerLoopReset(),
        collectEvent: () => {},
    });
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    gs.maxMana = mana;
    gs.currentMana = mana;
    return { rt, gs, charged };
}
const actEntry = (nodeId, params = {}) => ({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: nodeId, params: { nodeId, ...params } });
const moveEntry = (exitId) => ({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: exitId, params: { exit: exitId, label: exitId, regionName: exitId } });

describe('the runtime: compiled regions and exit nodes, the live position, the gate', () => {
    it('the committed compiled toy (read by the Region Graph pins) is a fresh compile', () => {
        expect(load('fixtures/regions-toy.rules.json')).toEqual(TOY_RULES);
    });
    it('the block and payloads carry the regions and the exits; the runtime model is the compiler\'s', () => {
        const block = TOY_RULES.action_nodes[P];
        expect(block.regions).toEqual(TOY.regions);
        expect(block.travel).toEqual(TOY.travel);
        const pl = payloadsOf(TOY_RULES);
        expect([pl.notice.region, pl.notice.region_name]).toEqual(['quay', 'the quay']);
        expect(pl.square.region).toBe('town'); // the start stands in travel.start, for the display
        expect(pl.go_quay_yard).toMatchObject({ kind: EXIT_PAYLOAD_KIND, name: 'Go to the yard', time: 2, from: 'quay', to: 'yard', region: 'quay', region_name: 'the quay' });
        const rm = runtimeModelOf(block, pl);
        const bm = buildActionModel(TOY);
        expect(rm.nodeIds).toEqual(bm.nodeIds); // the exit nodes are not nodes
        expect(rm.exits).toEqual(bm.exits);
        expect(rm.paths).toEqual(bm.paths);
        expect(rm.travelStart).toBe(bm.travelStart);
        expect(rm.nodes.map((n) => n.region)).toEqual(bm.nodes.map((n) => n.region));
    });
    it('⛔ an exit node is an Archipelago region with NO location, joined to the start node both ways by True', () => {
        const regions = TOY_RULES.regions[P];
        const locations = Object.values(regions).flatMap((r) => r.locations);
        const plain = { ...TOY, travel: undefined, regions: undefined };
        expect(locations.length).toBe(4); // the three checks and the goal: the exits add none
        for (const x of TOY.travel.exits) {
            const id = exitIdOf(x.from, x.to);
            expect(regions[id].locations).toEqual([]);
            expect(regions[id].exits).toEqual([{ name: `${id} -> square`, connected_region: 'square', access_rule: { rule: 'True_' } }]);
            expect(regions.square.exits.find((e) => e.connected_region === id)?.access_rule).toEqual({ rule: 'True_' });
            expect(TOY_RULES.loop_costs[P].regions[id]).toMatchObject({ moveCost: 0, actions: { [ACT_ACTION]: x.cost } });
        }
        expect(plain).toBeTruthy();
    });
    it('a graph without regions compiles with no region key anywhere', () => {
        const rules = compileActionGraph(load('fixtures/harbour-morning.json')).rules;
        expect('regions' in rules.action_nodes[P] || 'travel' in rules.action_nodes[P]).toBe(false);
        expect(Object.values(payloadsOf(rules)).some((p) => 'region' in p || 'region_name' in p || p.kind === EXIT_PAYLOAD_KIND)).toBe(false);
    });
    it('a move: the clock pays its cost, the loop stands in its `to`; a reset brings it back to the start', () => {
        const { rt } = runtimeOf(TOY_RULES);
        expect(rt.placeLine()).toEqual({ region: 'the town', text: whereYouAreText('the town') });
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'go_town_quay', params: { exit: 'go_town_quay' } });
        expect([rt.clock, rt.placeLine().region, rt.snapshot().where]).toEqual([1, 'the quay', 'the quay']);
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'notice', params: { nodeId: 'notice' } });
        expect(rt.clock).toBe(2); // its own time only
        rt._startLoop('test');
        expect(rt.placeLine().region).toBe('the town');
    });
    it('the start gate: an act elsewhere is refused, "The quay is not where you are."; a move only from where it leaves', () => {
        const { rt } = runtimeOf(TOY_RULES);
        expect(rt.gate(actEntry('notice'))).toEqual({ ok: false, code: 'elsewhere', reason: notWhereYouAreText('the quay') });
        expect(rt.gate(actEntry('letter'))).toEqual({ ok: true });
        expect(rt.gate(moveEntry('go_town_quay'))).toEqual({ ok: true });
        expect(rt.gate(moveEntry('go_quay_yard'))).toEqual({ ok: false, code: 'elsewhere', reason: notWhereYouAreText('the quay') });
        expect(rt.gate({ ...moveEntry('go_town_quay'), sourceRegion: 'letter' }).code).toBe(RUNTIME_REFUSALS.wrongRegion);
        // too early counts from where it stands: at the quay at 1 the ferry opens at 3, so it waits 2
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'go_town_quay', params: { exit: 'go_town_quay' } });
        const early = rt.gate(actEntry('ferry'));
        expect([early.code, rt.waitBefore('ferry')]).toEqual([RUNTIME_REFUSALS.tooEarly, 2]);
    });
    it('an entry from before moves were acts (it states `params.travel`) has that dropped before it is priced: never charged', () => {
        const { rt } = runtimeOf(TOY_RULES);
        const old = actEntry('letter', { travel: 1 });
        expect(rt.gate(old)).toEqual({ ok: true });
        expect('travel' in old.params).toBe(false);
        const elsewhere = actEntry('notice', { travel: 1 });
        expect(rt.gate(elsewhere).code).toBe('elsewhere');
        expect('travel' in elsewhere.params).toBe(false);
    });
    it('outside Loop mode: actNow elsewhere is refused and charges nothing; moveNow charges the exit\'s cost, then the act its own', () => {
        const { rt, charged } = runtimeOf(TOY_RULES);
        const r = rt.actNow('notice');
        expect([r.completed, r.code, r.text]).toEqual([false, 'elsewhere', notWhereYouAreText('the quay')]);
        expect(charged).toEqual([]);
        expect(rt.moveNow('go_town_quay').completed).toBe(true);
        expect(rt.actNow('notice').completed).toBe(true);
        expect(charged).toEqual([['go_town_quay', 1], ['notice', 1]]);
        expect(rt.moveNow('go_town_quay')).toMatchObject({ completed: false, code: 'elsewhere' });
    });
    it('⛔ a move is never a check: no location is sent, no node is counted', () => {
        const sent = [];
        const { rt } = runtimeOf(TOY_RULES);
        rt.env.dispatch = (name, data) => sent.push([name, data]);
        rt.move('go_town_quay');
        expect(sent).toEqual([]);
        expect(rt.counts.reduce((a, b) => a + b, 0)).toBe(1); // the start alone
        expect(rt.sentChecks.size).toBe(0);
    });
    it('the live bot plans from the running loop\'s position', () => {
        const { rt } = runtimeOf(TOY_RULES);
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'go_town_quay', params: { exit: 'go_town_quay' } });
        const plan = planLiveLoop({ model: rt.model, startRegion: 'Menu', unit: 'h', maxMana: 6,
            continueFrom: { region: 'go_town_quay', mana: 6, state: rt.liveState() } });
        const acts = plan.path.filter((e) => e.actionName === ACT_ACTION);
        // from the quay: a quay node or a move out of the quay comes first, never an act in the town
        const first = acts[0];
        const where = first.params.exit ? rt.exit(first.params.exit).from : rt.model.nodes[rt.model.nodeIx.get(first.params.nodeId)].region;
        expect(where).toBe(rt.model.regionIx.get('quay'));
    });
});

describe('the display: the card, the click and its dialog, where you are, the grouping', () => {
    const { rt } = runtimeOf(TOY_RULES);
    const states = nodeStates(rt.model, { ...rt.liveState(), mana: 7 });
    it('no card says a way: the price is the node\'s own; a node elsewhere is judged after the cheapest path there', () => {
        expect(states.notice).toMatchObject({ state: 'ready', price: 1 });
        const card = nodeCardModel({ payload: payloadsOf(TOY_RULES).notice, state: states.notice, model: rt.model });
        expect('travel' in card).toBe(false);
        expect(card.mana).toBe('30 min');
        const ferry = nodeCardModel({ payload: payloadsOf(TOY_RULES).ferry, state: states.ferry, model: rt.model });
        expect(ferry.click).toBe('click: waits 1 h (opens 13:30), then 30 min'); // after the 1 move to the quay
        // short of the whole route: blocked, though the act alone would fit
        const short = nodeStates(rt.model, { ...rt.liveState(), mana: 1.5 });
        expect([short.notice.state, short.letter.state]).toEqual(['blocked', 'ready']);
    });
    it('an exit node\'s card: its label and its cost; ready from where it leaves, or after the path there', () => {
        expect(states.go_town_quay).toMatchObject({ state: 'ready', price: 1 });
        expect(states.go_quay_yard).toMatchObject({ state: 'ready', price: 2 });
        expect(nodeStates(rt.model, { ...rt.liveState(), mana: 2.5 }).go_quay_yard.state).toBe('blocked'); // 1 + 2 > 2.5
        const card = nodeCardModel({ payload: payloadsOf(TOY_RULES).go_town_quay, state: states.go_town_quay, model: rt.model });
        expect([card.title, card.mana, card.used, card.kind]).toEqual(['Go to the quay', '30 min', null, 'exit']);
    });
    it('the click on a node elsewhere plans the moves first and asks: the dialog\'s lines, in the world\'s words', () => {
        const plan = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'boathouse');
        expect(plan.code).toBe('not-reached');
        const notice = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'notice');
        expect(notice.ok).toBe(true);
        expect(notice.moves).toEqual([{ exitId: 'go_town_quay', label: 'Go to the quay', cost: 1 }]);
        expect(notice.elsewhere).toEqual({ region: 'quay', name: 'the quay' });
        expect(notice.hops).toEqual([]);
        const dialog = routeDialogOf(rt.model, notice, { amount: (n) => rt.formatAmount(n) });
        expect(dialog).toEqual({
            kind: ROUTE_DIALOG_KINDS.ROUTE, total: 2, buttons: ['Accept', 'Cancel'],
            lines: ['The quay is not where you are.', 'Go to the quay: 30 min', 'Read the Notice on the Quay: 30 min', 'Total: 1 h'],
        });
        const ferry = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'ferry');
        expect(routeDialogOf(rt.model, ferry, { amount: (n) => rt.formatAmount(n) }).lines).toEqual([
            'The quay is not where you are.', 'Go to the quay: 30 min', 'Meet the Ferry: waits 1 h (opens 13:30), then 30 min', 'Total: 2 h',
        ]);
        // a node where the loop stands asks nothing
        const letter = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'letter');
        expect([letter.ok, letter.moves, routeDialogOf(rt.model, letter, { amount: String })]).toEqual([true, [], null]);
    });
    it('the click on an exit node elsewhere: the path to where it leaves, then the exit', () => {
        const plan = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'go_quay_yard');
        expect([plan.ok, plan.exitId, plan.moves.map((x) => x.exitId)]).toEqual([true, 'go_quay_yard', ['go_town_quay']]);
        expect(routeDialogOf(rt.model, plan, { amount: (n) => rt.formatAmount(n) }).lines).toEqual([
            'The quay is not where you are.', 'Go to the quay: 30 min', 'Go to the yard: 1 h', 'Total: 1 h 30 min',
        ]);
    });
    it('no way there: "There is no open way to … yet." [OK]', () => {
        const g = clone(TOY);
        // the town can no longer be reached from the quay (no quay → town, no yard → town)
        g.travel.exits = g.travel.exits.filter((x) => x.to !== 'town');
        const rules = compileActionGraph(g).rules;
        const { rt: r2 } = runtimeOf(rules);
        r2.onActionCompleted({ actionName: ACT_ACTION, regionName: 'go_town_quay', params: { exit: 'go_town_quay' } });
        const plan = planPerform(r2.model, { live: { ...r2.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'letter');
        expect([plan.ok, plan.code, plan.text]).toEqual([false, 'no-way', noOpenWayText('the town')]);
        expect(routeDialogOf(r2.model, plan, { amount: String })).toEqual({ kind: ROUTE_DIALOG_KINDS.NO_WAY, lines: ['There is no open way to the town yet.'], buttons: ['OK'] });
    });
    it('the queue end follows the queued moves; an act queued elsewhere stops it as the gate would', () => {
        const live = { ...rt.liveState(), mana: 7 };
        const end = queueEndState(rt.model, live, [moveEntry('go_town_quay'), actEntry('notice')]);
        expect([end.stoppedAt, end.applied, end.state.clock, end.state.at]).toEqual([null, 2, 2, rt.model.regionIx.get('quay')]);
        const stuck = queueEndState(rt.model, live, [actEntry('notice')]);
        expect(stuck.stoppedAt).toEqual({ nodeId: 'notice', code: 'elsewhere', text: notWhereYouAreText('the quay') });
    });
    it('"Go to …" is the default label; "You are at …" on the Resources panel (absent for every other world)', () => {
        expect(goToText('the yard')).toBe('Go to the yard');
        const registry = { get: (id) => (id === substrateRegistryEntry.id ? { ...substrateRegistryEntry, loopSupport: { ...substrateRegistryEntry.loopSupport, placeLine: () => rt.placeLine() } } : null), getAll: () => [] };
        const ledger = new ResourceLedger().snapshot();
        const m = resourcesPanelModel({ ledger, mana: { current: 7, max: 7 }, substrates: [substrateRegistryEntry.id], registry });
        expect(m.placeText).toBe('You are at the town.');
        const none = { get: () => ({ loopSupport: {} }), getAll: () => [] };
        expect('placeText' in resourcesPanelModel({ ledger, mana: { current: 7, max: 7 }, substrates: ['x'], registry: none })).toBe(false);
    });
    it('nodes and exit nodes fold under their region\'s name (always boxed); a node of a world without regions folds to itself', () => {
        const sidecars = TOY_RULES.preset_sidecars[P];
        expect(substrateRegistryEntry.compositeMap.displayRegionOf('notice', sidecars.notice)).toBe('the quay');
        expect(substrateRegistryEntry.compositeMap.displayRegionOf('square', sidecars.square)).toBe('the town');
        expect(substrateRegistryEntry.compositeMap.displayRegionOf('go_quay_yard', sidecars.go_quay_yard)).toBe('the quay');
        expect(regionDisplayKeyOf({ playable_payload: {} })).toBeNull();
        expect(substrateRegistryEntry.compositeMap.alwaysBoxed).toBe(true);
        const plain = compileActionGraph(load('fixtures/harbour-morning.json')).rules;
        const any = Object.entries(plain.preset_sidecars[P])[0];
        expect(substrateRegistryEntry.compositeMap.displayRegionOf(any[0], any[1])).toBe(any[0]);
    });
});

/* ── the reference ───────────────────────────────────────────────────────────────────────────────────────────── */

/** A small seeded RNG (mulberry32). */
function rngOf(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A random graph with 2–3 regions, 4–6 nodes (some windowed, some repeatable), two boons that add time. */
function randomRegionedGraph(seed) {
    const r = rngOf(seed);
    const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
    const regionIds = ['a', 'b', 'c'].slice(0, int(2, 3));
    // Each direction drawn on its own: some pairs have no direct way, and a way's cost may differ each way.
    const exits = [];
    for (const from of regionIds) for (const to of regionIds) if (from !== to && r() < 0.7) exits.push({ from, to, cost: int(1, 4) });
    const nodes = { s: { name: 'Start', kind: 'start', time: 0, limit: 1 } };
    const ids = [];
    const n = int(4, 6);
    for (let k = 0; k < n; k += 1) {
        const id = `n${k}`;
        const before = ['s', ...ids];
        const after = [[before[int(0, before.length - 1)]]];
        if (r() < 0.3 && before.length > 2) after[0].push(before[int(1, before.length - 1)]);
        const node = {
            name: `Node ${k}`, kind: k === n - 1 ? 'goal' : (r() < 0.5 ? 'check' : 'action'), time: int(0, 2),
            limit: r() < 0.25 ? 2 : 1, region: regionIds[int(0, regionIds.length - 1)], after: [[...new Set(after[0])]],
        };
        if (r() < 0.35) {
            const from = int(0, 5);
            node.window = r() < 0.5 ? { from } : { from, until: from + int(0, 3) };
        }
        nodes[id] = node;
        ids.push(id);
    }
    const checks = Object.values(nodes).filter((x) => x.kind === 'check').length;
    const boons = {
        hour: { name: 'An Hour', count: 1, gives: { mana: int(1, 3) } },
        filler: { name: 'Filler', count: 1, gives: { mana: 0 } },
    };
    if (checks === 0) boons.hour.count = 0;
    return {
        kind: 'action-graph', schema_version: 1, graph_id: `rand-${seed}`, name: `Random ${seed}`,
        provenance: TOY.provenance, loop: { mana: int(3, 8) }, stats: {}, resources: {},
        regions: Object.fromEntries(regionIds.map((id) => [id, { name: `Region ${id}` }])),
        settings: { xpEffect: 'none' },
        travel: { start: regionIds[int(0, regionIds.length - 1)], exits },
        boons: checks === 0 ? { filler: boons.filler } : boons, filler: 'filler', start: 's', nodes,
    };
}

/**
 * THE REFERENCE, written from the rule as the game states it (docs/case-format.md § Regions; engine/loop.js, finding
 * 208): a loop begins in `travel.start` with the pool + the boons' time. An act is EITHER a move — any exit out of
 * where the loop stands, for its cost, ending within the pool — OR a node where the loop stands that it may start: it
 * is reached (one `after` set cleared — performed `limit` times), its limit is not used up, any wait for `from` has it
 * start no later than `until`, and the pool covers wait + time. Every sequence, depth first, the FULL state (no
 * merging, and NO cheapest-path shortcut: moves to no purpose and dearer ways are walked too). → the node ids ever
 * performed. `items` is the logic vector (the boons in the graph's order).
 */
function referenceWalk(g, items) {
    const ids = Object.keys(g.nodes);
    const boonIds = Object.keys(g.boons);
    let pool = g.loop.mana;
    boonIds.forEach((b, k) => { pool += (g.boons[b].gives?.mana ?? 0) * (items[k] ?? 0); });
    const performed = new Set();
    const seen = new Set();
    const go = (counts, at, clock) => {
        const key = `${ids.map((id) => counts[id]).join(',')}|${at}|${clock}`;
        if (seen.has(key)) return;
        seen.add(key);
        const left = pool - clock;
        if (left <= 1e-9) return;
        const cleared = (id) => counts[id] >= g.nodes[id].limit;
        for (const x of g.travel.exits) {
            if (x.from !== at || clock + x.cost > pool + 1e-9) continue;
            go(counts, x.to, clock + x.cost);
        }
        for (const id of ids) {
            const node = g.nodes[id];
            if (node.kind === 'start' || counts[id] >= node.limit || node.region !== at) continue;
            if (!(node.after ?? []).some((set) => set.every(cleared))) continue;
            const begin = Math.max(clock, node.window?.from ?? -Infinity);
            if (begin > (node.window?.until ?? Infinity) + 1e-9) continue;
            const end = begin + node.time;
            if (end > pool + 1e-9) continue;
            performed.add(id);
            go({ ...counts, [id]: counts[id] + 1 }, at, end);
        }
    };
    go(Object.fromEntries(ids.map((id) => [id, g.nodes[id].kind === 'start' ? 1 : 0])), g.travel.start, 0);
    return { performed };
}

/**
 * The pre-regions walk's key (the counts alone, earliest clock kept) over the regions model: how many nodes it would
 * find performable. Used only to show the position matters on the random set.
 */
function countsOnlyPerformable(model, items) {
    const start = loopStartState(model, items);
    let layer = [start];
    const seen = new Set([start.counts.join(',')]);
    const performed = new Set();
    while (layer.length) {
        const best = new Map();
        for (const state of layer) {
            for (let i = 0; i < model.nodes.length; i += 1) {
                if (whyNotVia(model, state, i)) continue;
                const next = performVia(model, state, i);
                performed.add(i);
                const key = next.counts.join(',');
                if (seen.has(key)) continue;
                const b = best.get(key);
                if (!b || next.clock < b.clock) best.set(key, next);
            }
        }
        layer = [...best.entries()].map(([k, s]) => { seen.add(k); return s; });
    }
    return performed.size;
}

it('the enumeration keys on position: two states at one count vector, in two regions, are both kept', () => {
    const m = buildActionModel(TOY);
    const { entries } = enumerateLoop(m, { items: [1, 0] });
    const both = entries.filter((e) => e.state.counts[ix(m, 'letter')] === 1 && e.state.counts[ix(m, 'notice')] === 1
        && e.state.counts[ix(m, 'ferry')] === 0 && e.state.counts[ix(m, 'boathouse')] === 0);
    expect(new Set(both.map((e) => e.state.at)).size).toBe(2);
});

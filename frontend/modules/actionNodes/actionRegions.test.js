/**
 * AN-REGIONS-1: regions and travel in ActionNodes, as a general feature (⚖ the maintainer 2026-12-07: "General feature",
 * "Added to the visit's price … as ONE action", "Travel on the card", "Where you are", "Group nodes by region").
 *
 * The world is the fixture `fixtures/regions-toy.json` (three regions, the town–quay–yard table of the game's Last
 * Tide, a pool of 6 h). Its goal needs three visits and then the yard, and exactly ONE order of them fits — and only
 * with "An Extra Hour" (7 h): letter (town) → notice (quay, 1 h away) → ferry (quay, opens at 3) → boathouse (yard,
 * 2 h from the quay). Every other order spends more on the road or misses the ferry.
 *
 * The search is held to an INDEPENDENT reference (`referenceWalk`, written here from the rule as the game states it,
 * full state, no merging) on random graphs with regions, windows and boons.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateActionGraph, ACTION_GRAPH_REFUSALS } from './actionGraph.js';
import {
    buildActionModel, loopStartState, perform, whyNot, waitOf, travelOf, applyWait, regionNameOf,
} from './actionModel.js';
import { deriveActionLogic, describeWitness, enumerateLoop, itemCombinations } from './actionSearch.js';
import { planLoop, relevantNodes, leastShortPlan, orderForMana } from './actionPlanner.js';
import { routeOfPlan, planLiveLoop } from './actionLoopBot.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { ActionNodesRuntime, runtimeModelOf, RUNTIME_REFUSALS } from './actionNodesRuntime.js';
import { nodeStates, queueEndState } from './nodeStates.js';
import { nodeCardModel } from './nodeCard.js';
import { planPerform } from './nodePerformPlan.js';
import { substrateRegistryEntry, regionDisplayKeyOf } from './actionNodesLibrary.js';
import { travelCardText, travelClickText, whereYouAreText, travelChangedText } from './regionWords.js';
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

describe('the graph format: regions, travel and a node\'s region, refused by name', () => {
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
        ['an unknown start', (g) => { g.travel.start = 'moon'; }, R.TRAVEL_START_UNKNOWN],
        ['a negative default cost', (g) => { g.travel.cost = -1; }, R.TRAVEL_COST_INVALID],
        ['a pair cost that is not a number', (g) => { g.travel.between[0].cost = '2'; }, R.TRAVEL_COST_INVALID],
        ['a pair naming an unknown region', (g) => { g.travel.between[0].a = 'moon'; }, R.TRAVEL_PAIR_UNKNOWN_REGION],
        ['a pair from a region to itself', (g) => { g.travel.between[0].b = 'quay'; }, R.TRAVEL_PAIR_SELF],
        ['a pair given twice, either order', (g) => { g.travel.between.push({ a: 'yard', b: 'quay', cost: 1 }); }, R.TRAVEL_PAIR_DUPLICATE],
        ['a node in an unknown region', (g) => { g.nodes.letter.region = 'moon'; }, R.NODE_REGION_UNKNOWN],
        ['a node with no region', (g) => { delete g.nodes.letter.region; }, R.NODE_REGION_MISSING],
        ['a region on a graph without regions', (g) => { delete g.regions; delete g.travel; for (const n of Object.values(g.nodes)) if (n.kind !== 'check') delete n.region; }, R.NODE_REGION_ON_PLAIN_GRAPH],
    ];
    it.each(cases)('%s', (_name, mutate, code) => {
        const g = clone(TOY);
        mutate(g);
        expect(codesOf(g)).toContain(code);
    });
    it('the start may stand without a region', () => {
        expect(TOY.nodes.square.region).toBeUndefined();
        const g = clone(TOY);
        g.nodes.square.region = 'quay';
        expect(validateActionGraph(g).ok).toBe(true);
    });
});

describe('the model: state = counts + where the loop stands', () => {
    const m = buildActionModel(TOY);
    it('a loop begins in travel.start; a graph without regions has no `at` at all', () => {
        expect(loopStartState(m).at).toBe(m.regionIx.get('town'));
        const plain = buildActionModel(load('fixtures/harbour-morning.json'));
        expect(plain.regioned).toBe(false);
        expect('at' in loopStartState(plain)).toBe(false);
    });
    it('the way there is priced INTO the one performance: clock and pool pay travel + time, and the loop stands there after', () => {
        const s0 = loopStartState(m);
        const notice = ix(m, 'notice');
        expect(travelOf(m, s0, notice)).toBe(1);
        const s1 = perform(m, s0, notice);
        expect(s1.clock).toBe(2); // 1 h to the quay + 1 h
        expect(s1.mana).toBe(TOY.loop.mana - 2);
        expect(s1.counts[notice]).toBe(1); // ONE performance
        expect(s1.at).toBe(m.regionIx.get('quay'));
        // in the same region: no way to pay
        expect(travelOf(m, s1, ix(m, 'ferry'))).toBe(0);
        // the pair table, either order: quay → yard 2, town → yard 3
        expect(travelOf(m, s1, ix(m, 'boathouse'))).toBe(2);
        expect(travelOf(m, s0, ix(m, 'boathouse'))).toBe(3);
    });
    it('a wait is measured from the ARRIVAL (the way first, then the wait), and does not move the loop', () => {
        const s0 = loopStartState(m);
        const ferry = ix(m, 'ferry');
        expect(waitOf(m, s0, ferry)).toBe(2); // opens at 3, arrives at 1
        const s1 = perform(m, s0, ferry);
        expect(s1.clock).toBe(4); // 1 travel + 2 wait + 1
        const waited = applyWait(m, s0, 2);
        expect(waited.at).toBe(s0.at);
    });
    it('too late counts the way: at the quay at 3 the ferry starts; from the town at 3 it does not', () => {
        const s = { ...loopStartState(m), clock: 3 };
        expect(whyNot(m, s, ix(m, 'ferry'))?.code).toBe('too-late');
        expect(whyNot(m, { ...s, at: m.regionIx.get('quay') }, ix(m, 'ferry'))).toBeNull();
    });
    it('the pool covers the way: short by the way and the time together', () => {
        const s = { ...loopStartState(m), mana: 3.5 };
        expect(whyNot(m, s, ix(m, 'boathouse'), { ignoreMana: false })).toBeTruthy(); // not reached anyway
        const r = whyNot(m, { ...loopStartState(m), mana: 1.5 }, ix(m, 'notice'));
        expect(r?.code).toBe('mana');
        expect(r.short).toBeCloseTo(0.5);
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
    it('with free travel the goal would need no item (so the travel is what the rule above is about)', () => {
        const g = clone(TOY);
        g.travel.cost = 0;
        g.travel.between = [];
        const free = buildActionModel(g);
        expect(deriveActionLogic(free).perform[ix(free, 'boathouse')].map((w) => w.items)).toEqual([[0, 0]]);
    });

    it('random graphs with regions, windows and boons: the derived logic is the full-state reference\'s', () => {
        let compared = 0;
        let differsFromCountsKey = 0;
        for (let seed = 1; seed <= 300; seed += 1) {
            const g = randomRegionedGraph(seed);
            if (!validateActionGraph(g).ok) continue;
            const model = buildActionModel(g);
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
            }
        }
        expect(compared).toBeGreaterThan(300);
        // The position matters: a counts-only key (the pre-regions walk) is wrong on some of these.
        expect(differsFromCountsKey).toBeGreaterThan(0);
    });
});

describe('the planner and its cone respect travel', () => {
    const m = buildActionModel(TOY);
    it('the plan takes the only order that fits', () => {
        const p = planLoop(m, { items: { 'extra-hour': 1 } });
        expect(p.kind).toBe('goal');
        expect(p.plan).toEqual(['letter', 'notice', 'ferry', 'boathouse']);
        expect(planLoop(m, {}).kind).not.toBe('goal');
    });
    it('a metric table keeps the cone exact (the same least shortfall as the whole graph)', () => {
        expect(m.metric).toBe(true);
        const s = loopStartState(m);
        for (let t = 0; t < m.nodes.length; t += 1) {
            if (t === m.startIndex) continue;
            const a = leastShortPlan(m, s, t, undefined);
            const b = leastShortPlan(m, s, t, undefined, undefined, { cone: false });
            expect(a?.short ?? null, m.nodes[t].id).toEqual(b?.short ?? null);
        }
    });
    it('a table that breaks the triangle inequality widens the cone to every node, and still agrees', () => {
        const g = clone(TOY);
        g.travel.between = [{ a: 'town', b: 'yard', cost: 9 }, { a: 'quay', b: 'yard', cost: 1 }]; // town→quay→yard = 2 < 9
        g.nodes.stall = { name: 'Buy a Pie at the Quay', kind: 'action', time: 0, limit: 1, region: 'quay', after: [['square']] };
        g.nodes.yardcheck = { name: 'Count the Boats', kind: 'action', time: 1, limit: 1, region: 'yard', after: [['square']] };
        const nm = buildActionModel(g);
        expect(nm.metric).toBe(false);
        const s = loopStartState(nm);
        const t = ix(nm, 'yardcheck');
        expect(relevantNodes(nm, s, t).every(Boolean)).toBe(true);
        // the stepping stone: the pie stall (0 h) makes the yard 2 h away instead of 9, so the 6 h pool covers it
        const best = leastShortPlan(nm, s, t);
        expect(best.short).toBe(0);
        expect(best.plan.map((i) => nm.nodes[i].id)).toContain('stall');
        expect(best.short).toBe(leastShortPlan(nm, s, t, undefined, undefined, { cone: false }).short);
        // with no stepping stone (the target alone) the yard is 9 + 1 away
        const noStall = enumerateLoop(nm, { start: s, ignoreMana: true, allowed: nm.nodes.map((_, i) => i === t) });
        expect(Math.min(...noStall.entries.filter((e) => e.via === t).map((e) => e.state.clock))).toBe(10);
    });
    it('a reorder for mana never takes a longer road', () => {
        const s = loopStartState(m);
        const plan = ['letter', 'notice', 'ferry', 'boathouse'].map((id) => ix(m, id));
        expect(orderForMana(m, s, plan)).toEqual(plan);
    });
});

describe('the live bot: one act entry per visit, the way there stated in it', () => {
    // the runtime's model: its nodes carry the exits a route walks
    const rules = compileActionGraph(TOY).rules;
    const m = runtimeModelOf(rules.action_nodes[P], Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload])));
    it('routeOfPlan states params.travel on an act that travels, and a wait counted from the arrival', () => {
        const path = routeOfPlan(m, loopStartState(m, { 'extra-hour': 1 }), ['letter', 'notice', 'ferry', 'boathouse'], null, { startRegion: 'Menu', unit: 'h' });
        const acts = path.filter((e) => e.actionName === ACT_ACTION).map((e) => [e.params.nodeId, e.params.travel ?? 0]);
        expect(acts).toEqual([['letter', 0], ['notice', 1], ['ferry', 0], ['boathouse', 2]]);
        expect(path.filter((e) => e.actionName === WAIT_ACTION)).toEqual([]); // the ferry is met at 3 exactly
        const solo = routeOfPlan(m, loopStartState(m), ['ferry'], null, { startRegion: 'Menu', unit: 'h' });
        expect(solo.filter((e) => e.type === 'customAction').map((e) => [e.actionName, e.params.units ?? e.params.travel])).toEqual([
            [WAIT_ACTION, 2], [ACT_ACTION, 1],
        ]);
        // an act that does not travel states nothing (every world without regions: the entry it always was)
        expect('travel' in path.find((e) => e.params?.nodeId === 'letter').params).toBe(false);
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
        chargeMana: ({ amount }) => { gs.deductMana(amount); charged.push(amount); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        gainMana: ({ amount }) => gs.gainMana(amount), xpAdjustedCost: (base) => base, fireReset: () => gs.triggerLoopReset(),
        collectEvent: () => {},
    });
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    gs.maxMana = mana;
    gs.currentMana = mana;
    return { rt, gs, charged };
}
const actEntry = (nodeId, travel) => ({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: nodeId, params: { nodeId, ...(travel ? { travel } : {}) } });

describe('the runtime: compiled regions, the live position, the gate price', () => {
    it('the committed compiled toy (read by the Region Graph pins) is a fresh compile', () => {
        expect(load('fixtures/regions-toy.rules.json')).toEqual(TOY_RULES);
    });
    it('the block and payloads carry the regions; the runtime model is the compiler\'s', () => {
        const block = TOY_RULES.action_nodes[P];
        expect(block.regions).toEqual(TOY.regions);
        expect(block.travel).toEqual(TOY.travel);
        const pl = payloadsOf(TOY_RULES);
        expect([pl.notice.region, pl.notice.region_name]).toEqual(['quay', 'the quay']);
        expect(pl.square.region).toBe('town'); // the start stands in travel.start, for the display
        const rm = runtimeModelOf(block, pl);
        const bm = buildActionModel(TOY);
        expect(rm.travel).toEqual(bm.travel);
        expect(rm.travelStart).toBe(bm.travelStart);
        expect(rm.nodes.map((n) => n.region)).toEqual(bm.nodes.map((n) => n.region));
    });
    it('a graph without regions compiles with no region key anywhere', () => {
        const rules = compileActionGraph(load('fixtures/harbour-morning.json')).rules;
        expect('regions' in rules.action_nodes[P] || 'travel' in rules.action_nodes[P]).toBe(false);
        expect(Object.values(payloadsOf(rules)).some((p) => 'region' in p || 'region_name' in p)).toBe(false);
    });
    it('perform: the clock pays the way, the loop stands there after; a reset brings it back to the start', () => {
        const { rt } = runtimeOf(TOY_RULES);
        expect(rt.placeLine()).toEqual({ region: 'the town', text: whereYouAreText('the town') });
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'notice', params: { nodeId: 'notice', travel: 1 } });
        expect(rt.clock).toBe(2);
        expect(rt.placeLine().region).toBe('the quay');
        expect(rt.snapshot().where).toBe('the quay');
        rt._startLoop('test');
        expect(rt.placeLine().region).toBe('the town');
    });
    it('the start gate: an act that states the way it has starts; another way is refused by name, never charged', () => {
        const { rt } = runtimeOf(TOY_RULES);
        expect(rt.gate(actEntry('notice', 1))).toEqual({ ok: true });
        const stale = rt.gate(actEntry('notice'));
        expect(stale.ok).toBe(false);
        expect(stale.code).toBe(RUNTIME_REFUSALS.travelChanged);
        expect(stale.reason).toBe(travelChangedText('Read the Notice on the Quay', '30 min', '0 h'));
        expect(rt.gate(actEntry('letter', 2)).code).toBe(RUNTIME_REFUSALS.travelChanged);
        // too early counts from the arrival: the ferry opens at 3, the way is 1, so it waits 2
        const early = rt.gate(actEntry('ferry', 1));
        expect([early.code, rt.waitBefore('ferry')]).toEqual([RUNTIME_REFUSALS.tooEarly, 2]);
    });
    it('outside Loop mode actNow charges the way inside the one price', () => {
        const { rt, charged } = runtimeOf(TOY_RULES);
        const r = rt.actNow('notice');
        expect(r.completed).toBe(true);
        expect(charged).toEqual([2]);
    });
    it('the live bot plans from the running loop\'s position', () => {
        const { rt } = runtimeOf(TOY_RULES);
        rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'notice', params: { nodeId: 'notice', travel: 1 } });
        const plan = planLiveLoop({ model: rt.model, startRegion: 'Menu', unit: 'h', maxMana: 5,
            continueFrom: { region: 'notice', mana: 5, state: rt.liveState() } });
        const firstAct = plan.path.find((e) => e.actionName === ACT_ACTION);
        // from the quay: the ferry (same region) states no way; anything in the town states 1
        expect(firstAct.params.travel ?? 0).toBe(travelOf(rt.model, rt.liveState(), rt.model.nodeIx.get(firstAct.params.nodeId)));
    });
});

describe('the display: the card, the click, where you are, the grouping', () => {
    const { rt } = runtimeOf(TOY_RULES);
    const states = nodeStates(rt.model, { ...rt.liveState(), mana: 7 });
    it('the card says the way there beside the price, in the world\'s words', () => {
        expect(states.notice.travel).toBe(1);
        expect(states.letter.travel).toBe(0);
        const card = nodeCardModel({ payload: payloadsOf(TOY_RULES).notice, state: states.notice, model: rt.model });
        // AN-UNITS-1: the toy counts in half hours (`clock.minutesPerUnit` 30), so its 1-unit way is 30 minutes
        expect(card.travel).toBe(travelCardText('30 min', 'the quay'));
        expect(card.travel).toBe('+30 min to get to the quay');
        expect('travel' in nodeCardModel({ payload: payloadsOf(TOY_RULES).letter, state: states.letter, model: rt.model })).toBe(false);
        const ferry = nodeCardModel({ payload: payloadsOf(TOY_RULES).ferry, state: states.ferry, model: rt.model });
        expect(ferry.click).toBe(`click: ${travelClickText('30 min', 'the quay')}, waits 1 h (opens 13:30), then 30 min`);
    });
    it('the click plans the way into its one act, and the queue end stops at a stale one', () => {
        const plan = planPerform(rt.model, { live: { ...rt.liveState(), mana: 7 }, queue: [], at: 'square', unit: 'h' }, 'notice');
        expect(plan.ok).toBe(true);
        expect(plan.travels).toEqual([1]);
        expect(plan.text).toContain(travelClickText('30 min', 'the quay'));
        const end = queueEndState(rt.model, { ...rt.liveState(), mana: 7 }, [actEntry('notice')]);
        expect(end.stoppedAt?.code).toBe('travel-changed');
        expect(queueEndState(rt.model, { ...rt.liveState(), mana: 7 }, [actEntry('notice', 1)]).stoppedAt).toBeNull();
    });
    it('"You are at …" on the Resources panel, from the substrate\'s placeLine (absent for every other world)', () => {
        const registry = { get: (id) => (id === substrateRegistryEntry.id ? { ...substrateRegistryEntry, loopSupport: { ...substrateRegistryEntry.loopSupport, placeLine: () => rt.placeLine() } } : null), getAll: () => [] };
        const ledger = new ResourceLedger().snapshot();
        const m = resourcesPanelModel({ ledger, mana: { current: 7, max: 7 }, substrates: [substrateRegistryEntry.id], registry });
        expect(m.placeText).toBe('You are at the town.');
        const none = { get: () => ({ loopSupport: {} }), getAll: () => [] };
        expect('placeText' in resourcesPanelModel({ ledger, mana: { current: 7, max: 7 }, substrates: ['x'], registry: none })).toBe(false);
    });
    it('nodes fold under their region\'s name (always boxed); a node of a world without regions folds to itself', () => {
        const sidecars = TOY_RULES.preset_sidecars[P];
        expect(substrateRegistryEntry.compositeMap.displayRegionOf('notice', sidecars.notice)).toBe('the quay');
        expect(substrateRegistryEntry.compositeMap.displayRegionOf('square', sidecars.square)).toBe('the town');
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
    const between = [];
    for (let i = 0; i < regionIds.length; i += 1) {
        for (let j = i + 1; j < regionIds.length; j += 1) if (r() < 0.6) between.push({ a: regionIds[i], b: regionIds[j], cost: int(0, 4) });
    }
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
        travel: { start: regionIds[int(0, regionIds.length - 1)], cost: int(0, 3), ...(between.length ? { between } : {}) },
        boons: checks === 0 ? { filler: boons.filler } : boons, filler: 'filler', start: 's', nodes,
    };
}

/**
 * THE REFERENCE, written from the rule as the game states it (docs/case-format.md § Regions; engine/loop.js): a loop
 * begins in `travel.start` with the pool + the boons' time; a node may start when the loop still has time, it is
 * reached (one `after` set cleared — performed `limit` times), its limit is not used up, the way there (the pair's
 * cost, else `cost`; 0 in the same region) then any wait for `from` has it start no later than `until`, and the pool
 * covers way + wait + time. Every sequence, depth first, the FULL state (no merging). → the node ids ever performed.
 * `items` is the logic vector (the boons in the graph's order).
 */
function referenceWalk(g, items) {
    const ids = Object.keys(g.nodes);
    const boonIds = Object.keys(g.boons);
    let pool = g.loop.mana;
    boonIds.forEach((b, k) => { pool += (g.boons[b].gives?.mana ?? 0) * (items[k] ?? 0); });
    const cost = (x, y) => {
        if (x === y) return 0;
        const p = (g.travel.between ?? []).find((q) => (q.a === x && q.b === y) || (q.a === y && q.b === x));
        return p ? p.cost : g.travel.cost;
    };
    const performed = new Set();
    const seen = new Set();
    const go = (counts, at, clock) => {
        const key = `${ids.map((id) => counts[id]).join(',')}|${at}|${clock}`;
        if (seen.has(key)) return;
        seen.add(key);
        const left = pool - clock;
        if (left <= 1e-9) return;
        const cleared = (id) => counts[id] >= g.nodes[id].limit;
        for (const id of ids) {
            const node = g.nodes[id];
            if (node.kind === 'start' || counts[id] >= node.limit) continue;
            if (!(node.after ?? []).some((set) => set.every(cleared))) continue;
            const arrive = clock + cost(at, node.region);
            const begin = Math.max(arrive, node.window?.from ?? -Infinity);
            if (begin > (node.window?.until ?? Infinity) + 1e-9) continue;
            const end = begin + node.time;
            if (end > pool + 1e-9) continue;
            performed.add(id);
            go({ ...counts, [id]: counts[id] + 1 }, node.region, end);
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
                if (whyNot(model, state, i)) continue;
                const next = perform(model, state, i);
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

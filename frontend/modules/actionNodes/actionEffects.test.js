/**
 * AN-EFFECTS-1: effects in ActionNodes — `needs.caused` as `after`, the never-said reason, and the `shuts` node field.
 *
 * ⚖ the maintainer 2026-12-06 (uuid 33713f1a, "I agree with the plan you described"): a visit that needs an effect is `after`
 * its causers, so discovery hides it until one is first made (no discovery change); the reason of such a need is never
 * said unless the case tells it (`after_told_in`, AN-HOURS-1's mechanism); `shuts` is a model rule of its own. ⚖ the maintainer
 * 2026-12-06 (uuid a4e63719, "Say which visit shut it (Recommended)"): a shut node's reason names its shutter.
 *
 * The world is the fixture `fixtures/effects-box.json` over its export `fixtures/effects-box.visits.json` (a neutral toy
 * in the shape of the game's count-at-ten; box "learnt"):
 *   lamp, oil  cause `lit`            key  causes `keyed`
 *   door       needs caused [lit, keyed], no after_told_in → after [[key, lamp], [key, oil]]; its need NEVER said
 *   cellar     needs caused [lit], after_told_in door_no   → after [[lamp], [oil]]; said once door_no's paper is held
 *   bell       shuts gate                                   gate, door_no: plain
 *
 * Pins: (a) the mapping, the cross product, the start not added, the refusals by name; (b) discovery hides a caused node
 * until a causer is first made, then it stays shown; (c) never-said vs said-once-held; (d) `shuts` refuses for the rest
 * of the loop and resets with it; (e) the search and the A6 proof agree with the model on `shuts`; (f) worlds without
 * effects or shuts are untouched (the byte-identical compile pins; the search deep-equal is the slow tier's).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { ACTION_COMPILE_REFUSALS, compileActionGraph, nodeExitsOf } from './actionGraphCompiler.js';
import { ACTION_GRAPH_REFUSALS, validateActionGraph } from './actionGraph.js';
import { buildActionModel, loopStartState, perform, whyNot } from './actionModel.js';
import { deriveActionLogic, enumerateLoop, planTo } from './actionSearch.js';
import {
    MYSTERY_CASE_REFUSALS, boxOf, caseLogicOf, checkCaseLinks, hasEffects, presentOf, visitLinksOf,
} from './mysteryCaseLogic.js';
import { NOT_NOW } from './knownHours.js';
import { planPerform } from './nodePerformPlan.js';
import { nodeCardModel } from './nodeCard.js';
import { nodeCardView } from './nodeCardOverlay.js';
import { performable } from './nodeClickAction.js';
import { actionNodesPanelModel } from './actionNodesPanel.js';
import { committedActionPresets, caseLinksForGraph } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { ACT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const P = '1';

const GRAPH = read('frontend/modules/actionNodes/fixtures/effects-box.json');
const EXPORT = read('frontend/modules/actionNodes/fixtures/effects-box.visits.json');
const LINKS = () => ({ links: visitLinksOf(EXPORT, GRAPH.start), visits: EXPORT });
const compile = (graph = GRAPH, { caseLinks = LINKS(), caseBox = boxOf(EXPORT) } = {}) => compileActionGraph(graph, {
    seed: 1, caseLogic: caseLogicOf(EXPORT), casePresent: presentOf(EXPORT), caseBox, caseLinks,
}).rules;
const RULES = compile();
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

const PAPER = (visit) => Object.entries(RULES.action_nodes[P].boosts).find(([, b]) => b.boon_id === `paper-${visit}`)[0];

function runtimeOf(rules = RULES, inventory = {}) {
    const gs = new GameState({ publish() {}, subscribe: () => () => {} });
    const ledger = new ResourceLedger();
    const revealed = [];
    const rt = new ActionNodesRuntime({
        publish: () => {}, dispatch: () => {}, revealExits: (region, exits) => revealed.push(...exits.map((e) => [region, e])),
        gameState: () => gs, ledger: () => ledger,
        gainMana: () => {}, chargeMana: () => ({ depleted: false }), fireReset: () => {}, xpAdjustedCost: (base) => base,
        collectEvent: () => {},
    });
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory, checkedLocations: [] });
    rt.revealed = revealed;
    return rt;
}
const hold = (rt, ...visits) => rt.onSnapshot({ inventory: Object.fromEntries(visits.map((v) => [PAPER(v), 1])), checkedLocations: [] });
const act = (rt, nodeId) => rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { nodeId } });
const actEntry = (nodeId) => ({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: nodeId, params: { nodeId } });
const plan = (rt, nodeId, extra = {}) => planPerform(rt.model, {
    live: rt.liveViewState(), costs: rt.liveCosts(), at: nodeId, hidden: rt.hiddenByIndex(), ...extra,
}, nodeId);
const card = (rt, nodeId) => nodeCardModel({
    payload: rt.payloads[nodeId], state: rt.nodeStates().states[nodeId], model: rt.model, hidden: rt.hidden(nodeId),
});
const panel = (rt, nodeId) => {
    const m = actionNodesPanelModel({ runtime: rt, view: nodeCardView({ runtime: rt }), loopMode: true, canDo: performable({ runtime: rt, gameState: () => null }) });
    const line = m.lines.find((l) => l.id === nodeId);
    const text = (cls) => line.text.find((t) => t.cls === cls)?.text ?? null;
    return { window: text('window'), whyNot: text('why'), canAct: line.canAct };
};
const ALL_PAPERS = () => Object.fromEntries(GRAPH.mystery && Object.keys(GRAPH.mystery.papers).map((b) => [PAPER(GRAPH.mystery.papers[b]), 1]));
const SHUT_TEXT = 'shut: "Ring the shop bell" was done this loop';

describe('(a) the mapping: needs.caused → after (mysteryCaseLogic.js visitLinksOf)', () => {
    it('the fixture: OR over causers, AND over effects, the start not added; shuts as is', () => {
        const links = visitLinksOf(EXPORT, GRAPH.start);
        expect(links.door).toEqual({ after: [['key', 'lamp'], ['key', 'oil']], shuts: [] });
        expect(links.cellar).toEqual({ after: [['lamp'], ['oil']], shuts: [] });
        expect(links.bell).toEqual({ after: [[GRAPH.start]], shuts: ['gate'] });
        for (const v of ['lamp', 'oil', 'key', 'door_no', 'gate']) expect(links[v], v).toEqual({ after: [[GRAPH.start]], shuts: [] });
        // The graph is the mapping, node for node (the compiler holds it to it: checkCaseLinks).
        for (const [id, l] of Object.entries(links)) {
            expect(GRAPH.nodes[id].after, id).toEqual(l.after);
            expect(GRAPH.nodes[id].shuts ?? [], id).toEqual(l.shuts);
        }
        expect(() => checkCaseLinks(GRAPH, links, EXPORT)).not.toThrow();
    });

    it('the cross product with the visit\'s own `after` (both must hold), de-duplicated', () => {
        const visit = (id, extra = {}) => ({ id, label: id, cost: 1, after: [], needs: { read: [], solved: [] }, ...extra });
        const exp = {
            effects: [{ id: 'e1', label: 'one' }, { id: 'e2', label: 'two' }],
            visits: [
                visit('a'), visit('b'), visit('c1', { causes: ['e1'] }), visit('c2', { causes: ['e1', 'e2'] }), visit('c3', { causes: ['e2'] }),
                visit('x', { after: [['a'], ['b']], needs: { read: [], solved: [], caused: ['e1', 'e2'] } }),
                visit('y', { needs: { read: [], solved: [], caused: ['e1', 'e1'] } }),
            ],
        };
        const links = visitLinksOf(exp, 's');
        expect(links.x.after).toEqual([
            ['a', 'c1', 'c2'], ['a', 'c1', 'c3'], ['a', 'c2'], ['a', 'c2', 'c3'],
            ['b', 'c1', 'c2'], ['b', 'c1', 'c3'], ['b', 'c2'], ['b', 'c2', 'c3'],
        ]);
        expect(links.y.after).toEqual([['c1'], ['c1', 'c2'], ['c2']]);
        expect(links.a.after).toEqual([['s']]);
    });

    it('refuses by name: an effect not named, a need no visit causes, a causer whose limit is not 1, a graph that is not the mapping', () => {
        const withVisit = (id, patch) => ({ ...EXPORT, visits: EXPORT.visits.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
        expect(codeOf(() => visitLinksOf(withVisit('lamp', { causes: ['smoke'] }), 'dawn'))).toBe(MYSTERY_CASE_REFUSALS.EFFECT_UNKNOWN);
        expect(codeOf(() => visitLinksOf(withVisit('key', { causes: [] }), 'dawn'))).toBe(MYSTERY_CASE_REFUSALS.EFFECT_NEVER_CAUSED);
        const g = structuredClone(GRAPH);
        g.nodes.lamp.limit = 2;
        expect(codeOf(() => compile(g))).toBe(MYSTERY_CASE_REFUSALS.EFFECT_CAUSER_LIMIT);
        const s = structuredClone(GRAPH);
        s.nodes.bell.limit = 2;
        expect(codeOf(() => compile(s))).toBe(MYSTERY_CASE_REFUSALS.EFFECT_CAUSER_LIMIT);
        const a = structuredClone(GRAPH);
        a.nodes.door.after = [[GRAPH.start]];
        expect(codeOf(() => compile(a))).toBe(MYSTERY_CASE_REFUSALS.LINKS_AFTER_MISMATCH);
        const b = structuredClone(GRAPH);
        delete b.nodes.bell.shuts;
        expect(codeOf(() => compile(b))).toBe(MYSTERY_CASE_REFUSALS.LINKS_SHUTS_MISMATCH);
    });

    // AN-REGIONS-1 narrowed this: a WHOLE travel (every visit in a listed region) is modelled (actionRegionsCase.test.js);
    // a travel that does not fit its regions, or a region with no travel, is still refused by name.
    it('refuses by name an export whose `travel` or visit `region` it cannot model (travel-not-modelled), wherever it is read', () => {
        const travel = { ...EXPORT, travel: { start: 'shop', cost: 1, between: [], regions: [] } };
        const region = { ...EXPORT, visits: EXPORT.visits.map((v) => ({ ...v, region: 'shop' })) };
        expect(MYSTERY_CASE_REFUSALS.TRAVEL_NOT_MODELLED).toBe('travel-not-modelled');
        for (const exp of [travel, region]) {
            expect(codeOf(() => visitLinksOf(exp, 'dawn'))).toBe('travel-not-modelled');
            expect(codeOf(() => boxOf(exp))).toBe('travel-not-modelled');
            expect(codeOf(() => boxOf({ ...exp, box: undefined }))).toBe('travel-not-modelled');
        }
    });

    it('every committed world: the CLI holds it to its case\'s links exactly when the export has effects', () => {
        // AN-REGIONS-2: The Last Tide is the first hosted case with effects (and travel); every other has neither.
        let withEffects = 0;
        for (const r of committedActionPresets()) {
            const graph = read(r.graph);
            if (!graph.mystery?.case) { expect(caseLinksForGraph(graph), r.graph).toBeNull(); continue; }
            const exp = read(join(GAME_SUBMODULE_PATH, graph.mystery.case, 'visits.json'));
            expect(() => visitLinksOf(exp, graph.start)).not.toThrow();
            if (!hasEffects(exp)) {
                expect(caseLinksForGraph(graph), r.graph).toBeNull();
                expect(exp.travel, r.graph).toBeUndefined();
                continue;
            }
            withEffects += 1;
            const links = caseLinksForGraph(graph);
            expect(links?.links, r.graph).toEqual(visitLinksOf(exp, graph.start));
            expect(() => checkCaseLinks(graph, links.links, links.visits), r.graph).not.toThrow();
        }
        expect(withEffects).toBeLessThan(committedActionPresets().length);
    });

    const COUNT = join(REPO, GAME_SUBMODULE_PATH, 'cases/miniatures/count-at-ten/visits.json');
    it.skipIf(!existsSync(COUNT))('reads the game\'s own effects case at the pin (test-only: it is not hosted)', () => {
        const exp = JSON.parse(readFileSync(COUNT, 'utf8'));
        const links = visitLinksOf(exp, 'start');
        expect(links.found.after).toEqual([['count_seven', 'stage_manager', 'watch']]);
        expect(links.found_locked.after).toEqual([['count_seven', 'watch']]);
        expect(links.watch_safe.after).toEqual([['count_again']]);
        expect(links.watch_warned.after).toEqual([['ask_lighting_operator']]);
        expect(links.count_again.shuts).toEqual(['watch']);
        expect(links.ask_lighting_operator.shuts).toEqual(['watch']);
        const box = boxOf(exp);
        expect(box.told.watch_safe.after).toBe(false);
        expect(box.told.watch_warned.after).toBe(false);
        expect(box.told.found.after).toBe('found_locked');
        expect(box.told.found_locked.after).toBe('treasurer_no');
    });
});

describe('(b) discovery hides a caused node until a causer is first made, then it stays shown (no discovery change)', () => {
    it('no exit into door or cellar leaves the start; the first causer made reveals them; a loop reset keeps them', () => {
        const starts = nodeExitsOf(GRAPH, GRAPH.start).map((e) => e.to);
        expect(starts).not.toContain('door');
        expect(starts).not.toContain('cellar');
        const rt = runtimeOf();
        const into = (target) => rt.revealed.filter(([, e]) => e.endsWith(`-> ${target}`));
        act(rt, 'door_no');
        act(rt, 'gate');
        expect(into('door')).toEqual([]);
        expect(into('cellar')).toEqual([]);
        act(rt, 'oil');
        expect(into('cellar')).toEqual([['oil', 'oil -> cellar']]);
        expect(into('door')).toEqual([['oil', 'oil -> door']]);
        rt.onLoopReset('loopState:loopReset');
        expect(rt.discovered.has('oil')).toBe(true);
        act(rt, 'key');
        expect(into('door').map(([r]) => r)).toEqual(['oil', 'key']);
    });
});

describe('(c) the reason of a need: never said, or said once its paper is held', () => {
    it('door (no after_told_in): "not now" in every channel, with every paper held, before and after a causer', () => {
        const rt = runtimeOf(RULES, ALL_PAPERS());
        expect(rt.hidden('door')).toEqual({ window: false, after: true });
        act(rt, 'key');
        expect(rt.whyNotAct('door')).toEqual(NOT_NOW);
        expect(rt.whyNotLeave('key', { destination: 'door' })).toEqual(NOT_NOW);
        expect(rt.gate(actEntry('door'))).toEqual({ ok: false, reason: 'not now', code: NOT_NOW.code });
        expect(plan(rt, 'door', { at: 'key' })).toMatchObject({ ok: false, code: NOT_NOW.code, text: 'not now' });
        // The card of a node not reached gives no reason at all (as AN-HOURS-1's): it names no causer.
        expect(card(rt, 'door')).toMatchObject({ state: 'not-reached', unmet: null });
        expect(JSON.stringify(card(rt, 'door'))).not.toMatch(/lamp|oil|Light the lamp|Fill the oil|still to clear/);
        expect(panel(rt, 'door').whyNot).toBe('not now');
        // The model's own rule is unchanged: the logic says `not-reached`, and with lamp made the door opens.
        expect(rt._whyNotLogic('door').code).toBe('not-reached');
        act(rt, 'lamp');
        expect(rt.whyNotAct('door')).toBeNull();
        expect(act(rt, 'door')).toMatchObject({ ok: true });
    });

    it('cellar (after_told_in door_no): "not now" until door_no\'s paper is held, then the ordinary reason', () => {
        const rt = runtimeOf();
        expect(rt.hidden('cellar')).toEqual({ window: false, after: true });
        expect(rt.whyNotAct('cellar')).toEqual(NOT_NOW);
        hold(rt, 'door_no');
        expect(rt.hidden('cellar')).toEqual({ window: false, after: false });
        expect(rt.whyNotAct('cellar').code).toBe('not-reached');
        expect(plan(rt, 'cellar').text).toMatch(/still to clear/);
    });

    it('the block carries `after: false` for a never-said need; the compiled logic is the same without the box', () => {
        expect(RULES.action_nodes[P].mystery.box.told).toEqual({ door: { after: false }, cellar: { after: 'paper-door_no' } });
        const off = compile(GRAPH, { caseBox: null });
        const stripped = structuredClone(RULES);
        delete stripped.action_nodes[P].mystery.box;
        expect(JSON.stringify(stripped)).toBe(JSON.stringify(off));
    });
});

describe('(d) `shuts`: refused for the rest of the loop once the shutter is made, open again next loop', () => {
    it('the model', () => {
        const model = buildActionModel(GRAPH, { questions: [] });
        const ix = (id) => model.nodeIx.get(id);
        const s0 = loopStartState(model);
        expect(whyNot(model, s0, ix('gate'))).toBeNull();
        const s1 = perform(model, s0, ix('bell'));
        expect(whyNot(model, s1, ix('gate'))).toEqual({ code: 'shut', text: SHUT_TEXT });
        const s2 = perform(model, s1, ix('lamp'));
        expect(whyNot(model, s2, ix('gate'))?.code).toBe('shut');
        expect(whyNot(model, loopStartState(model), ix('gate'))).toBeNull();
    });

    it('the runtime: every channel says which visit shut it (⚖ W1), and a loop reset opens it', () => {
        const rt = runtimeOf();
        act(rt, 'bell');
        expect(rt.whyNotAct('gate')).toEqual({ code: 'shut', text: SHUT_TEXT });
        expect(rt.gate(actEntry('gate'))).toMatchObject({ ok: false, reason: SHUT_TEXT });
        expect(plan(rt, 'gate', { at: 'bell' })).toMatchObject({ ok: false });
        expect(plan(rt, 'gate', { at: 'bell' }).text).toContain(SHUT_TEXT);
        expect(card(rt, 'gate')).toMatchObject({ state: 'blocked', unmet: { line: null, text: SHUT_TEXT } });
        expect(act(rt, 'gate')).toMatchObject({ ok: false, code: 'shut' });
        rt.onLoopReset('loopState:loopReset');
        expect(rt.whyNotAct('gate')).toBeNull();
        expect(act(rt, 'gate')).toMatchObject({ ok: true });
        // Made before the shutter: the shutter does not undo it.
        expect(act(rt, 'bell')).toMatchObject({ ok: true });
    });

    it('the validator refuses a `shuts` it cannot read, by name', () => {
        const refusal = (patch) => {
            const g = structuredClone(GRAPH);
            patch(g);
            return validateActionGraph(g).errors.map((e) => e.code);
        };
        expect(refusal((g) => { g.nodes.bell.shuts = ['nowhere']; })).toContain(ACTION_GRAPH_REFUSALS.SHUTS_UNKNOWN_NODE);
        expect(refusal((g) => { g.nodes.bell.shuts = ['bell']; })).toContain(ACTION_GRAPH_REFUSALS.SHUTS_SELF);
        expect(refusal((g) => { g.nodes.bell.shuts = [GRAPH.start]; })).toContain(ACTION_GRAPH_REFUSALS.SHUTS_START);
        expect(refusal((g) => { g.nodes[GRAPH.start].shuts = ['gate']; })).toContain(ACTION_GRAPH_REFUSALS.SHUTS_START);
        expect(refusal((g) => { g.nodes.bell.shuts = []; })).toContain(ACTION_GRAPH_REFUSALS.BAD_FIELD);
        expect(refusal((g) => { g.nodes.bell.shuts = ['gate', 'gate']; })).toContain(ACTION_GRAPH_REFUSALS.BAD_FIELD);
        expect(validateActionGraph(GRAPH).ok).toBe(true);
    });

    it('the payload carries `shuts` only where the node has it', () => {
        const payloads = Object.values(RULES.preset_sidecars[P]).map((sc) => sc.playable_payload).filter((pl) => pl?.node_id);
        expect(payloads.filter((pl) => 'shuts' in pl).map((pl) => [pl.node_id, pl.shuts])).toEqual([['bell', ['gate']]]);
    });
});

describe('(e) the search and the A6 proof agree with the model on `shuts`', () => {
    it('no state of the loop makes gate after bell; the logic still earns gate (gate first)', () => {
        const model = buildActionModel(GRAPH, { questions: [] });
        const bell = model.nodeIx.get('bell');
        const gate = model.nodeIx.get('gate');
        const { entries } = enumerateLoop(model, { ignoreMana: true });
        let both = 0;
        entries.forEach((_, k) => {
            const p = planTo(entries, k);
            if (p.includes(bell) && p.includes(gate)) {
                both += 1;
                expect(p.indexOf(gate)).toBeLessThan(p.indexOf(bell));
            }
        });
        expect(both).toBeGreaterThan(0);
        expect(deriveActionLogic(model).perform[gate].length).toBeGreaterThan(0);
    });

    it('a plan that needs gate after its shutter: the search finds none and the compiler refuses (check-never-earnable); without `shuts` it compiles', () => {
        const g = structuredClone(GRAPH);
        g.nodes.gate.after = [['bell']];
        const model = buildActionModel(g, { questions: [] });
        expect(deriveActionLogic(model).perform[model.nodeIx.get('gate')]).toEqual([]);
        expect(codeOf(() => compile(g, { caseLinks: null }))).toBe(ACTION_COMPILE_REFUSALS.CHECK_NEVER_EARNABLE);
        delete g.nodes.bell.shuts;
        expect(() => compile(g, { caseLinks: null })).not.toThrow();
    });
});

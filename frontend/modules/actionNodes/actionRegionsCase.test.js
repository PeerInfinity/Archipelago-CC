/**
 * AN-REGIONS-1: the mystery export's regions, mapped (⚖ the maintainer 2026-12-07, "General feature": the export's `travel`
 * maps onto the graph's regions), and a case with regions compiled and WON headlessly — the game's Last Tide (finding
 * 206: its last loop turns on regions). Test-only: no preset, no world, no in-app row (hosting it is AN-REGIONS-2).
 *
 * The case's graph is typed from its export here (`fixtures/typedGraphOfExport.js`, generic), compiled (A6: every
 * check earnable, the sphere log reaches the goal) and played to its goal by the headless bot. The model is held to
 * the GAME's own rule (`engine/loop.js` in the pinned submodule): with every paper held, the one-loop visit sets the
 * game allows are the model's, and every loop the game plays replays in the model at the same unit, visit by visit.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import {
    MYSTERY_CASE_REFUSALS, boxOf, caseLogicOf, caseTravelOf, checkCaseTravel, hasEffects, presentOf, refuseUnmodelled,
    visitLinksOf,
} from './mysteryCaseLogic.js';
import { validateActionGraph } from './actionGraph.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { buildActionModel, loopStartState, perform, travelOf, waitOf, whyNot } from './actionModel.js';
import { enumerateLoop } from './actionSearch.js';
import { playToGoal } from './actionPlanner.js';
import { placementsFromRules } from './actionGraphCompiler.js';
import { questionsOf } from './mysteryCaseLogic.js';
import { typedGraphOfExport } from './fixtures/typedGraphOfExport.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../..');
const CASE = 'cases/miniatures/last-tide';
const EXPORT = JSON.parse(readFileSync(join(REPO, GAME_SUBMODULE_PATH, CASE, 'visits.json'), 'utf8'));
const TOY = JSON.parse(readFileSync(join(HERE, 'fixtures/regions-toy.json'), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const codeOf = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };
const T = MYSTERY_CASE_REFUSALS.TRAVEL_NOT_MODELLED;

const GRAPH = typedGraphOfExport(EXPORT, { casePath: CASE, provenance: TOY.provenance });
const compileOpts = (exp, graph) => ({
    caseLogic: caseLogicOf(exp), casePresent: presentOf(exp), caseBox: boxOf(exp),
    caseLinks: hasEffects(exp) ? { links: visitLinksOf(exp, graph.start), visits: exp } : null,
    caseTravel: caseTravelOf(exp),
});

describe('the export\'s travel: modelled, and the rest still refused by name', () => {
    it('Last Tide\'s travel maps to the graph\'s regions', () => {
        const t = caseTravelOf(EXPORT);
        expect(t.travel).toEqual({ start: 'quay', cost: 1, between: [{ a: 'quay', b: 'yard', cost: 2 }, { a: 'town', b: 'yard', cost: 3 }] });
        expect(t.regions).toEqual({ quay: { name: 'the quay' }, town: { name: 'the upper town' }, yard: { name: 'the boatyard' } });
        expect(Object.keys(t.nodeRegions)).toEqual(EXPORT.visits.map((v) => v.id));
        expect(caseTravelOf({ ...EXPORT, travel: undefined, visits: EXPORT.visits.map(({ region: _r, ...v }) => v) })).toBeNull();
    });
    it.each([
        ['another key in travel', (e) => { e.travel.speed = 1; }],
        ['a region\'s places', (e) => { e.travel.regions[0].places = ['p.x']; }],
        ['another key on a pair', (e) => { e.travel.between[0].oneWay = true; }],
        ['a visit region travel does not list', (e) => { e.visits[0].region = 'moon'; }],
        ['a start travel does not list', (e) => { e.travel.start = 'moon'; }],
        ['a pair end travel does not list', (e) => { e.travel.between[0].b = 'moon'; }],
        ['a visit with no region under travel', (e) => { delete e.visits[0].region; }],
        ['a region with no travel', (e) => { delete e.travel; }],
        ['a travel without its start', (e) => { delete e.travel.start; }],
    ])('refused: %s', (_n, mutate) => {
        const e = clone(EXPORT);
        mutate(e);
        expect(codeOf(() => refuseUnmodelled(e))).toBe(T);
        expect(codeOf(() => caseTravelOf(e))).toBe(T);
    });
    it('a typed graph is held to the export\'s regions, by name', () => {
        const t = caseTravelOf(EXPORT);
        expect(() => checkCaseTravel(GRAPH, t)).not.toThrow();
        for (const mutate of [
            (g) => { g.travel.cost = 2; }, (g) => { g.travel.start = 'town'; }, (g) => { g.travel.between.pop(); },
            (g) => { g.regions.quay.name = 'the harbour'; }, (g) => { g.nodes[EXPORT.visits[0].id].region = 'yard'; },
            (g) => { delete g.regions; delete g.travel; },
        ]) {
            const g = clone(GRAPH);
            mutate(g);
            expect(codeOf(() => checkCaseTravel(g, t))).toBe(MYSTERY_CASE_REFUSALS.TRAVEL_MISMATCH);
        }
        // pairs compare unordered
        const g = clone(GRAPH);
        g.travel.between = g.travel.between.map(({ a, b, cost }) => ({ a: b, b: a, cost })).reverse();
        expect(() => checkCaseTravel(g, t)).not.toThrow();
        // and a graph with no regions over an export with none: nothing to hold
        expect(() => checkCaseTravel({ ...clone(GRAPH), regions: undefined, travel: undefined }, null)).not.toThrow();
    });
});

describe('Last Tide compiles and is won headlessly', () => {
    it('the typed graph is valid and compiles: every check earnable, the sphere log reaches the goal (A6)', () => {
        expect(validateActionGraph(GRAPH)).toEqual({ ok: true, errors: [] });
        const { rules, report } = compileActionGraph(GRAPH, compileOpts(EXPORT, GRAPH));
        expect(rules.action_nodes['1'].travel).toEqual(GRAPH.travel);
        expect(report.a6.sphere_log_reaches_goal).toBe(true);
    });
    it('the headless bot plays it to its goal', () => {
        const { rules } = compileActionGraph(GRAPH, compileOpts(EXPORT, GRAPH));
        const model = buildActionModel(GRAPH, { questions: questionsOf(GRAPH, caseLogicOf(EXPORT)) });
        const run = playToGoal(model, { placements: placementsFromRules(rules, model) });
        expect(run.reachedGoal).toBe(true);
    });
    it('without travel it would not turn on regions: the case\'s goal loop differs (the travel is what is modelled)', () => {
        const g = clone(GRAPH);
        delete g.regions;
        delete g.travel;
        for (const n of Object.values(g.nodes)) delete n.region;
        const free = buildActionModel(g);
        const withTravel = buildActionModel(GRAPH);
        const all = Object.fromEntries(withTravel.boons.map((b) => [b.id, 1]));
        const sets = (m) => new Set(enumerateLoop(m, { items: { ...all, ...Object.fromEntries(m.knowledge.map((k) => [k.id, 1])) } })
            .entries.map((e) => e.state.counts.join(',')));
        expect(sets(free).size).toBeGreaterThan(sets(withTravel).size);
    });
});

describe('the model is the game\'s rule (engine/loop.js), on Last Tide', async () => {
    const engine = await import(pathToFileURL(join(REPO, GAME_SUBMODULE_PATH, 'engine/loop.js')).href);
    const model = buildActionModel(GRAPH, { questions: questionsOf(GRAPH, caseLogicOf(EXPORT)) });
    const allPapers = new Set(EXPORT.visits.map((v) => v.paper?.id).filter(Boolean));
    const items = {
        ...Object.fromEntries(model.boons.map((b) => [b.id, b.id === 'filler' ? 0 : 1])),
        ...Object.fromEntries(model.knowledge.map((k) => [k.id, 1])),
    };
    const gameLoops = [...engine.loops(EXPORT, engine.loopStart(EXPORT, allPapers))];
    it('every loop the game plays replays in the model, each visit beginning at the game\'s unit', () => {
        expect(gameLoops.length).toBeGreaterThan(10);
        for (const end of gameLoops) {
            let s = loopStartState(model, items);
            for (const { visit, at } of end.made) {
                const i = model.nodeIx.get(visit);
                expect(whyNot(model, s, i), `${end.made.map((m) => m.visit).join('>')}`).toBeNull();
                expect(s.clock + travelOf(model, s, i) + waitOf(model, s, i)).toBe(at);
                s = perform(model, s, i);
            }
        }
    });
    it('the visit sets of one loop are the same in both', () => {
        const key = (ids) => [...ids].sort().join(',');
        const game = new Set(gameLoops.map((e) => key(e.made.map((m) => m.visit))));
        const ours = new Set(enumerateLoop(model, { items }).entries.map((e) => key(model.nodes
            .filter((n, i) => i !== model.startIndex && e.state.counts[i] > 0).map((n) => n.id))));
        expect(ours).toEqual(game);
    });
});

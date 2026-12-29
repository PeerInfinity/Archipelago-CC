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
import {
    buildActionModel, loopStartState, moveBy, perform, stepsOf, waitOf, whyNot, whyNotMove,
} from './actionModel.js';
import { exitIdOf } from './actionGraph.js';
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
        // AN-EXITS-1: the export's exits, one per direction, in its order (each an exit node of its own)
        expect(t.travel).toEqual({ start: 'quay', exits: EXPORT.travel.exits });
        expect(t.travel.exits.map(({ from, to, cost }) => `${from}>${to} ${cost}`)).toEqual([
            'quay>town 1', 'town>quay 1', 'quay>yard 2', 'yard>quay 2', 'town>yard 3', 'yard>town 3',
        ]);
        expect(t.regions).toEqual({ quay: { name: 'the quay' }, town: { name: 'the upper town' }, yard: { name: 'the boatyard' } });
        expect(Object.keys(t.nodeRegions)).toEqual(EXPORT.visits.map((v) => v.id));
        expect(caseTravelOf({ ...EXPORT, travel: undefined, visits: EXPORT.visits.map(({ region: _r, ...v }) => v) })).toBeNull();
    });
    it.each([
        ['another key in travel', (e) => { e.travel.speed = 1; }],
        ['a region\'s places', (e) => { e.travel.regions[0].places = ['p.x']; }],
        ['another key on an exit', (e) => { e.travel.exits[0].oneWay = true; }],
        ['the old pair table, by name', (e) => { e.travel.between = [{ a: 'quay', b: 'yard', cost: 2 }]; }],
        ['the old default cost, by name', (e) => { e.travel.cost = 1; }],
        ['no exits', (e) => { delete e.travel.exits; }],
        ['a visit region travel does not list', (e) => { e.visits[0].region = 'moon'; }],
        ['a start travel does not list', (e) => { e.travel.start = 'moon'; }],
        ['an exit end travel does not list', (e) => { e.travel.exits[0].to = 'moon'; }],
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
            (g) => { g.travel.exits[0].cost = 2; }, (g) => { g.travel.start = 'town'; }, (g) => { g.travel.exits.pop(); },
            (g) => { g.travel.exits[0].label = 'Walk up the hill'; },
            (g) => { g.travel.exits = [...g.travel.exits.slice(1), g.travel.exits[0]]; },
            (g) => { g.regions.quay.name = 'the harbour'; }, (g) => { g.nodes[EXPORT.visits[0].id].region = 'yard'; },
            (g) => { delete g.regions; delete g.travel; },
        ]) {
            const g = clone(GRAPH);
            mutate(g);
            expect(codeOf(() => checkCaseTravel(g, t))).toBe(MYSTERY_CASE_REFUSALS.TRAVEL_MISMATCH);
        }
        // the exits compare IN ORDER, labels too (the order is the path's last tie-break: the game's and ours)
        // and a graph with no regions over an export with none: nothing to hold
        expect(() => checkCaseTravel({ ...clone(GRAPH), regions: undefined, travel: undefined }, null)).not.toThrow();
    });
    it('an export without travel: ONE parent region with no exits is accepted, every other form refused by name', () => {
        const one = clone(GRAPH);
        one.regions = { harbour: { name: 'the harbour' } };
        one.travel = { start: 'harbour', exits: [] };
        for (const n of Object.values(one.nodes)) if (n.kind !== 'start') n.region = 'harbour';
        expect(validateActionGraph(one)).toEqual({ ok: true, errors: [] });
        expect(() => checkCaseTravel(one, null)).not.toThrow();
        for (const [what, mutate] of [
            ['a second region', (g) => { g.regions.yard = { name: 'the yard' }; }],
            ['an exit', (g) => { g.travel.exits.push({ from: 'harbour', to: 'harbour', cost: 1 }); }],
            ['no list of exits', (g) => { delete g.travel.exits; }],
            ['no travel', (g) => { delete g.travel; }],
            ['no regions', (g) => { delete g.regions; }],
        ]) {
            const g = clone(one);
            mutate(g);
            expect(codeOf(() => checkCaseTravel(g, null)), what).toBe(MYSTERY_CASE_REFUSALS.TRAVEL_MISMATCH);
        }
        // and it is no way round an export that HAS travel
        expect(codeOf(() => checkCaseTravel(one, caseTravelOf(EXPORT)))).toBe(MYSTERY_CASE_REFUSALS.TRAVEL_MISMATCH);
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
    it('in one region it would be another case: the case\'s goal loop differs (the travel is what is modelled)', () => {
        const g = clone(GRAPH);
        g.regions = { all: { name: 'the whole town' } };
        g.travel = { start: 'all', exits: [] };
        for (const n of Object.values(g.nodes)) n.region = 'all';
        const free = buildActionModel(g);
        const withTravel = buildActionModel(GRAPH);
        const all = Object.fromEntries(withTravel.boons.map((b) => [b.id, 1]));
        const sets = (m) => new Set(enumerateLoop(m, { items: { ...all, ...Object.fromEntries(m.knowledge.map((k) => [k.id, 1])) } })
            .entries.map((e) => e.state.counts.join(',')));
        expect(sets(free).size).toBeGreaterThan(sets(withTravel).size);
    });
});

/** A game record (`end.made`, `{visit, at} | {move, at}`) played in the model: `at` of every act checked. */
function replayInModel(model, items, made, label) {
    let s = loopStartState(model, items);
    for (const act of made) {
        if (act.move != null) {
            const e = model.exitIx.get(exitIdOf(model.regions[s.at].id, act.move));
            expect(e, `${label}: no exit to ${act.move}`).toBeDefined();
            expect(whyNotMove(model, s, e, { ignoreMana: true }), label).toBeNull();
            expect(s.clock, `${label}: move to ${act.move}`).toBe(act.at);
            s = moveBy(model, s, e);
        } else {
            const i = model.nodeIx.get(act.visit);
            expect(whyNot(model, s, i), label).toBeNull();
            expect(s.clock + waitOf(model, s, i), `${label}: ${act.visit}`).toBe(act.at);
            s = perform(model, s, i);
        }
    }
    return s;
}

/** A host plan (visit ids) as the game's record: each visit after the cheapest path there (`stepsOf`), each act at its start. */
function recordOfPlan(model, items, visitIds) {
    return stepsOf(model, loopStartState(model, items), visitIds.map((id) => model.nodeIx.get(id)))
        .map((st) => (st.exit !== undefined ? { move: model.regions[model.exits[st.exit].to].id, at: st.start } : { visit: model.nodes[st.node].id, at: st.start }));
}

describe('the model is the game\'s rule (engine/loop.js), on Last Tide', async () => {
    const engine = await import(pathToFileURL(join(REPO, GAME_SUBMODULE_PATH, 'engine/loop.js')).href);
    const model = buildActionModel(GRAPH, { questions: questionsOf(GRAPH, caseLogicOf(EXPORT)) });
    const allPapers = new Set(EXPORT.visits.map((v) => v.paper?.id).filter(Boolean));
    const items = {
        ...Object.fromEntries(model.boons.map((b) => [b.id, b.id === 'filler' ? 0 : 1])),
        ...Object.fromEntries(model.knowledge.map((k) => [k.id, 1])),
    };
    const gameLoops = [...engine.loops(EXPORT, engine.loopStart(EXPORT, allPapers))];
    it('every loop the game plays replays in the model, each act (move or visit) beginning at the game\'s unit', () => {
        expect(gameLoops.length).toBeGreaterThan(10);
        expect(gameLoops.some((end) => end.made.some((m) => m.move != null))).toBe(true);
        for (const end of gameLoops) replayInModel(model, items, end.made, end.made.map((m) => m.visit ?? `>${m.move}`).join(' '));
    });
    it('and the other way: each loop\'s visits, routed by the host, ARE the game\'s record (same moves, same units)', () => {
        for (const end of gameLoops) {
            const visits = end.made.filter((m) => m.visit != null).map((m) => m.visit);
            expect(recordOfPlan(model, items, visits)).toEqual(end.made);
        }
    });
    it('the visit sets of one loop are the same in both', () => {
        const key = (ids) => [...ids].sort().join(',');
        const game = new Set(gameLoops.map((e) => key(e.made.filter((m) => m.visit != null).map((m) => m.visit))));
        const ours = new Set(enumerateLoop(model, { items }).entries.map((e) => key(model.nodes
            .filter((n, i) => i !== model.startIndex && e.state.counts[i] > 0).map((n) => n.id))));
        expect(ours).toEqual(game);
    });
    it('a move to no purpose, and back: the game\'s replay() and the model agree on every unit (no visit is made)', () => {
        const actions = [{ move: 'town', at: 0 }, { move: 'quay', at: 1 }, { visit: 'keybook', at: 2 }];
        const r = engine.replay(EXPORT, allPapers, actions);
        expect([r.ok, r.state.spent, r.state.here, r.states.map((st) => st.spent)]).toEqual([true, 3, 'quay', [1, 2, 3]]);
        const s = replayInModel(model, items, actions, 'move, move back, visit');
        expect([s.clock, model.regions[s.at].id]).toEqual([r.state.spent, r.state.here]);
        expect(s.counts.reduce((a, b) => a + b, 0)).toBe(2); // the start and the one visit: the moves are not visits
    });
});

/*
 * THE MULTI-MOVE PATH PIN (AN-EXITS-1). A synthetic export — Last Tide's visits over four regions with: a pair with
 * NO exit either way (town ↔ yard), a tie on cost between a direct exit and a two-move path (quay → yard: 3 direct,
 * quay → lane → yard 1 + 2; the fewer moves win, and the two-move path's first exit comes EARLIER in the list, so a
 * chain that skipped "fewer moves" would take it), and pairs whose cost differs each way. The host's paths and the
 * game's `pathBetween` must be one path for every ordered pair; the game's `loops()` must replay in the model at the
 * same units; the host's routed plans must be the game's records; and those records must replay through `replay()`.
 */
describe('the multi-move path pin: host search and the game\'s pathBetween / loops() / replay() agree', async () => {
    const engine = await import(pathToFileURL(join(REPO, GAME_SUBMODULE_PATH, 'engine/loop.js')).href);
    const exp = clone(EXPORT);
    exp.travel.regions.push({ id: 'lane', label: 'the rope walk' });
    exp.travel.exits = [
        { from: 'quay', to: 'lane', cost: 1 }, { from: 'lane', to: 'yard', cost: 2 }, { from: 'quay', to: 'yard', cost: 3 },
        { from: 'yard', to: 'quay', cost: 1 }, { from: 'quay', to: 'town', cost: 1 }, { from: 'town', to: 'quay', cost: 2 },
        { from: 'lane', to: 'quay', cost: 1 },
    ];
    const graph = typedGraphOfExport(exp, { casePath: CASE, provenance: TOY.provenance });
    const model = buildActionModel(graph, { questions: questionsOf(graph, caseLogicOf(exp)) });
    const allPapers = new Set(exp.visits.map((v) => v.paper?.id).filter(Boolean));
    const items = {
        ...Object.fromEntries(model.boons.map((b) => [b.id, b.id === 'filler' ? 0 : 1])),
        ...Object.fromEntries(model.knowledge.map((k) => [k.id, 1])),
    };
    const ids = exp.travel.regions.map((r) => r.id);
    const hostPath = (a, b) => {
        const p = model.paths[model.regionIx.get(a)][model.regionIx.get(b)];
        return p && { moves: p.moves.map((e) => model.regions[model.exits[e].to].id), cost: p.cost };
    };
    const gamePath = (a, b) => {
        const p = engine.pathBetween(exp.travel, a, b);
        return p && { moves: p.moves.map((m) => m.to), cost: p.cost };
    };
    const gameLoops = [...engine.loops(exp, engine.loopStart(exp, allPapers))];
    it('the export is what the pin says it is', () => {
        expect(validateActionGraph(graph).ok).toBe(true);
        expect(exp.travel.exits.some((x) => (x.from === 'town' && x.to === 'yard') || (x.from === 'yard' && x.to === 'town'))).toBe(false);
        expect(hostPath('quay', 'yard')).toEqual({ moves: ['yard'], cost: 3 }); // the direct exit, not quay → lane → yard
        expect(gamePath('quay', 'lane').cost + gamePath('lane', 'yard').cost).toBe(3);
        expect([hostPath('quay', 'town').cost, hostPath('town', 'quay').cost]).toEqual([1, 2]);
        expect(hostPath('town', 'yard')).toEqual({ moves: ['quay', 'yard'], cost: 5 }); // ties town → quay → lane → yard 2+1+2: fewer moves
        expect(hostPath('yard', 'town')).toEqual({ moves: ['quay', 'town'], cost: 2 });
    });
    it('one path for every ordered pair: the host\'s is the game\'s pathBetween', () => {
        for (const a of ids) for (const b of ids) expect(hostPath(a, b), `${a} → ${b}`).toEqual(gamePath(a, b));
    });
    it('every loop the game plays replays in the model at the same units, and some take a path of several moves', () => {
        expect(gameLoops.length).toBeGreaterThan(10);
        const runs = (made) => {
            let longest = 0; let run = 0;
            for (const m of made) { run = m.move != null ? run + 1 : 0; longest = Math.max(longest, run); }
            return longest;
        };
        expect(gameLoops.some((end) => runs(end.made) >= 2)).toBe(true);
        for (const end of gameLoops) replayInModel(model, items, end.made, end.made.map((m) => m.visit ?? `>${m.move}`).join(' '));
    });
    it('the host\'s routed plans are the game\'s records, and replay() takes each one whole', () => {
        for (const end of gameLoops) {
            const record = recordOfPlan(model, items, end.made.filter((m) => m.visit != null).map((m) => m.visit));
            expect(record).toEqual(end.made);
            const r = engine.replay(exp, allPapers, record);
            expect(r.ok, JSON.stringify(record)).toBe(true);
            expect(r.state.spent).toBe(end.spent);
        }
    });
});

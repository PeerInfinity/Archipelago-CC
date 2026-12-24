/**
 * AN-REC-1: the mystery record (⚖ the maintainer 2026-12-03, Q2: "let's just keep every loop"). For a world whose case has a
 * typed present (`mystery.present: true`, checked against the export), the runtime keeps the visits of EVERY loop in
 * the v2 save (`mysteryVisits`) and `mysteryRecord()` gives the page's `record: [{loop, actions: [{visit, at}]}]`.
 * Every other world: `null`, and its save byte for byte what it was.
 *
 * The typed world here is The Same Monday's graph marked `present: true`, over its own export given a typed clock (a
 * COPY: no committed case has a typed present at the pinned game, and no committed graph is changed).
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ActionNodesRuntime, historyKeyOf } from './actionNodesRuntime.js';
import { ACTION_GRAPH_REFUSALS, validateActionGraph } from './actionGraph.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { MYSTERY_CASE_REFUSALS, caseLogicOf, checkTypedPresent, presentOf } from './mysteryCaseLogic.js';
import { appendMysteryVisit, mysteryRecordOf, parseMysteryVisits } from './loopRecord.js';
import { createHistoryStore, HISTORY_STORAGE_PREFIX, LEGACY_HISTORY_STORAGE_PREFIX } from './historyStore.js';
import { committedActionPresets, casePresentForGraph } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { WAIT_ACTION, ACT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const P = '1';

const SAME_MONDAY = read('frontend/modules/actionNodes/graphs/same-monday.json');
const EXPORT = read(join(GAME_SUBMODULE_PATH, SAME_MONDAY.mystery.case, 'visits.json'));
const LOGIC = caseLogicOf(EXPORT);
/** The export with a typed present: `day + 1` clock times (ids made up here; the page's are ordinary time ids). */
const TYPED_EXPORT = { ...EXPORT, span: 'loop', clock: Array.from({ length: EXPORT.day + 1 }, (_, u) => ({ id: `t.u${u}`, label: `unit ${u}` })) };
const PRESENT = presentOf(TYPED_EXPORT);
const TYPED = { ...SAME_MONDAY, mystery: { ...SAME_MONDAY.mystery, present: true } };

const compileTyped = (graph = TYPED, casePresent = PRESENT) => compileActionGraph(graph, { seed: 1, caseLogic: LOGIC, casePresent }).rules;
const TYPED_RULES = compileTyped();
const UNTYPED_RULES = compileActionGraph(SAME_MONDAY, { seed: 1, caseLogic: LOGIC }).rules;
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const codes = (graph) => validateActionGraph(graph).errors.map((e) => `${e.code} ${e.path}`);

function memoryStorage() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), keys: () => [...m.keys()], raw: m };
}

function runtimeOf(rules, storage = memoryStorage()) {
    const bus = { publish() {}, subscribe: () => () => {} };
    const gs = new GameState(bus);
    const ledger = new ResourceLedger();
    const rt = new ActionNodesRuntime({
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        gainMana: () => {}, xpAdjustedCost: (base) => base, collectEvent: () => {}, historyStore: createHistoryStore(storage),
    });
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    return { rt, storage };
}
const act = (rt, nodeId) => rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { nodeId } });
const wait = (rt, nodeId, units) => rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: nodeId, params: { nodeId, units } });
const savedOf = (rules, storage) => JSON.parse(storage.getItem(HISTORY_STORAGE_PREFIX + historyKeyOf(rules, P, rules.action_nodes[P])));

/** Three loops of The Same Monday: office, wait, inn | inn, office | (the present loop) office. */
function play(rt) {
    act(rt, 'office'); wait(rt, 'inn', 1); act(rt, 'inn');
    rt.onLoopReset('loopState:loopReset');
    act(rt, 'inn'); act(rt, 'office');
    rt.onLoopReset('loopState:loopReset');
    act(rt, 'office');
}
const PLAYED = [
    { loop: 1, actions: [{ visit: 'office', at: 0 }, { visit: 'inn', at: 2 }] },
    { loop: 2, actions: [{ visit: 'inn', at: 0 }, { visit: 'office', at: 1 }] },
    { loop: 3, actions: [{ visit: 'office', at: 0 }] },
];

describe('mysteryRecordOf (pure): the kept visits as the page\'s record', () => {
    it('each act maps to {visit: node, at: start}; every loop 1..present, ascending, an empty loop as actions: []', () => {
        const visits = {};
        appendMysteryVisit(visits, 3, 'inn', 2);
        appendMysteryVisit(visits, 1, 'office', 0);
        appendMysteryVisit(visits, 1, 'inn', 1);
        expect(mysteryRecordOf(visits, 4, { day: 3 })).toEqual([
            { loop: 1, actions: [{ visit: 'office', at: 0 }, { visit: 'inn', at: 1 }] },
            { loop: 2, actions: [] },
            { loop: 3, actions: [{ visit: 'inn', at: 2 }] },
            { loop: 4, actions: [] },
        ]);
    });
    it('drops an `at` that is not a whole unit of the day', () => {
        const visits = { 1: [['office', 0.5], ['inn', -1], ['watch', 3], ['pilot', 2], ['chandler', Number.NaN]] };
        expect(mysteryRecordOf(visits, 1, { day: 3 })).toEqual([{ loop: 1, actions: [{ visit: 'pilot', at: 2 }] }]);
    });
    it('returns fresh objects: changing the record does not change the kept list', () => {
        const visits = { 1: [['office', 0]] };
        const r = mysteryRecordOf(visits, 1, { day: 3 });
        r[0].actions[0].visit = 'x';
        r[0].actions.push({ visit: 'y', at: 1 });
        expect(visits).toEqual({ 1: [['office', 0]] });
    });
    it('a saved list keeps only well-formed pairs naming a node of the world', () => {
        const nodes = new Set(['office', 'inn']);
        expect(parseMysteryVisits({ 1: [['office', 0], ['gone', 1], ['inn'], 'x'], 0: [['office', 0]], two: [], 3: 'x' }, nodes))
            .toEqual({ 1: [['office', 0]] });
        expect(parseMysteryVisits(undefined, nodes)).toEqual({});
    });
});

describe('the runtime keeps EVERY loop\'s visits of a typed world (⚖ Q2: no pruning)', () => {
    it('waits drop; each act is {visit, at: its start}; the record is every loop, the present one last', () => {
        const { rt } = runtimeOf(TYPED_RULES);
        play(rt);
        expect(rt.mysteryRecord()).toEqual(PLAYED);
        expect(rt.mysteryRecord().at(-1).loop).toBe(rt.loopNumber);
    });
    it('after N loops every loop is still there (the step logs prune; the record does not)', () => {
        const { rt, storage } = runtimeOf(TYPED_RULES);
        const N = 12;
        for (let i = 0; i < N; i++) {
            act(rt, i % 2 ? 'inn' : 'office');
            rt.onLoopReset('loopState:loopReset');
        }
        const record = rt.mysteryRecord();
        expect(record.map((r) => r.loop)).toEqual(Array.from({ length: N + 1 }, (_, i) => i + 1));
        expect(record.slice(0, N).every((r, i) => r.actions.length === 1 && r.actions[0].visit === (i % 2 ? 'inn' : 'office'))).toBe(true);
        // The AN-TIME-3 logs still prune to the loops a record names (+ the present one).
        const saved = savedOf(TYPED_RULES, storage);
        expect(Object.keys(saved.logs).length).toBeLessThan(N);
        expect(Object.keys(saved.mysteryVisits).map(Number)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    });
    it('is saved with every act and read back on a reload (the present loop\'s visits included)', () => {
        const storage = memoryStorage();
        play(runtimeOf(TYPED_RULES, storage).rt);
        const saved = savedOf(TYPED_RULES, storage);
        expect(saved.mysteryVisits).toEqual({ 1: [['office', 0], ['inn', 2]], 2: [['inn', 0], ['office', 1]], 3: [['office', 0]] });
        const { rt } = runtimeOf(TYPED_RULES, storage);
        expect(rt.loopNumber).toBe(4);
        expect(rt.mysteryRecord()).toEqual([...PLAYED, { loop: 4, actions: [] }]);
    });
    it('a repeat in the same loop (nothing first about it) is saved too: a reload keeps it', () => {
        const graph = { ...TYPED, nodes: { ...TYPED.nodes, office: { ...TYPED.nodes.office, limit: 2 } } };
        const rules = compileTyped(graph);
        const storage = memoryStorage();
        const { rt } = runtimeOf(rules, storage);
        act(rt, 'office');
        act(rt, 'office');
        expect(rt.mysteryRecord()).toEqual([{ loop: 1, actions: [{ visit: 'office', at: 0 }, { visit: 'office', at: 1 }] }]);
        expect(savedOf(rules, storage).mysteryVisits).toEqual({ 1: [['office', 0], ['office', 1]] });
    });
    it('is deterministic: the same play gives the same record and the same save, byte for byte', () => {
        const a = runtimeOf(TYPED_RULES);
        const b = runtimeOf(TYPED_RULES);
        play(a.rt);
        play(b.rt);
        expect(JSON.stringify(a.rt.mysteryRecord())).toBe(JSON.stringify(b.rt.mysteryRecord()));
        expect([...a.storage.raw.values()]).toEqual([...b.storage.raw.values()]);
    });
});

describe('an untyped world: null, and its save is what it was', () => {
    it('mysteryRecord() is null for an untyped world and with no world', () => {
        const { rt } = runtimeOf(UNTYPED_RULES);
        play(rt);
        expect(rt.mysteryRecord()).toBeNull();
        expect(new ActionNodesRuntime({}).mysteryRecord()).toBeNull();
        rt.unload();
        expect(rt.mysteryRecord()).toBeNull();
    });
    it('the save has no visit list: its keys are AN-TIME-3\'s, and its bytes match the typed save without it', () => {
        const u = runtimeOf(UNTYPED_RULES);
        const t = runtimeOf(TYPED_RULES);
        play(u.rt);
        play(t.rt);
        const untyped = savedOf(UNTYPED_RULES, u.storage);
        expect(Object.keys(untyped)).toEqual(['version', 'loop', 'progressed', 'completed', 'records', 'logs']);
        const { mysteryVisits: _, ...typedRest } = savedOf(TYPED_RULES, t.storage);
        expect(JSON.stringify(untyped)).toBe(JSON.stringify(typedRest));
    });
    it('the compiled block carries `mystery.present` only for a typed graph', () => {
        expect(UNTYPED_RULES.action_nodes[P].mystery).toBeUndefined();
        expect(TYPED_RULES.action_nodes[P].mystery).toEqual({ present: { day: EXPORT.day } });
        // Every committed preset: only a typed graph's carries it (AN-REC-3: The Noon Bell is the first typed one).
        for (const r of committedActionPresets()) {
            const typed = read(r.graph).mystery?.present === true;
            const want = typed ? { present: { day: read(r.graph).loop.mana } } : undefined;
            // AN-REGIONS-2: a typed world whose case has a learnt box carries it beside `present` (actionKnownHours.test.js).
            const { box: _box, ...mystery } = read(r.out).action_nodes[P].mystery ?? {};
            expect(read(r.out).action_nodes[P].mystery === undefined ? undefined : mystery, r.out).toEqual(want);
        }
    });
});

describe('the typed flag: `mystery.present`, validated and held to the export', () => {
    it('absent = untyped; only `true` is accepted; a typed world is timed with region XP off', () => {
        expect(codes(TYPED)).toEqual([]);
        const B = ACTION_GRAPH_REFUSALS.BAD_MYSTERY;
        expect(codes({ ...TYPED, mystery: { ...TYPED.mystery, present: false } })).toEqual([`${B} mystery.present`]);
        const { clock: _c, ...untimed } = TYPED;
        expect(codes(untimed)).toContain(`${B} mystery.present`);
        expect(codes({ ...TYPED, settings: { xpEffect: 'cost' } })).toEqual([`${B} settings.xpEffect`]);
        expect(codes({ ...SAME_MONDAY, settings: { xpEffect: 'cost' } })).toEqual([]);
    });
    it('every committed typed world has xpEffect none', () => {
        for (const r of committedActionPresets()) {
            const graph = read(r.graph);
            if (graph.mystery?.present) expect(read(r.out).action_nodes[P].settings.xpEffect, r.graph).toBe('none');
        }
    });
    it('the compiler refuses a typed graph whose export has no typed present, another day, or other visits', () => {
        const R = MYSTERY_CASE_REFUSALS;
        expect(codeOf(() => compileTyped(TYPED, null))).toBe(R.NOT_TYPED);
        expect(codeOf(() => compileTyped(TYPED, presentOf(EXPORT)))).toBe(R.NOT_TYPED);
        expect(codeOf(() => compileTyped(TYPED, { ...PRESENT, clock: PRESENT.clock.slice(1) }))).toBe(R.DAY_MISMATCH);
        expect(codeOf(() => compileTyped({ ...TYPED, loop: { mana: EXPORT.day + 1 } }))).toBe(R.DAY_MISMATCH);
        expect(codeOf(() => compileTyped(TYPED, { ...PRESENT, visits: [...PRESENT.visits, 'harbour'] }))).toBe(R.VISIT_NODE_MISMATCH);
        expect(codeOf(() => compileTyped(TYPED, { ...PRESENT, visits: PRESENT.visits.filter((v) => v !== 'inn') }))).toBe(R.VISIT_NODE_MISMATCH);
        expect(checkTypedPresent(TYPED, PRESENT)).toBe(EXPORT.day);
    });
    it('the CLI reads the present only for a typed graph', () => {
        expect(casePresentForGraph(SAME_MONDAY, REPO)).toBeNull();
        // The pinned export has no typed present: the CLI gives null and the compiler refuses by name.
        expect(casePresentForGraph(TYPED, REPO)).toBeNull();
    });
});

describe('the play script takes a typed world (it builds the model from the graph; it never compiles)', () => {
    it('action-nodes-play.mjs plays a compiled typed world to its goal, pure and live', () => {
        const dir = mkdtempSync(join(tmpdir(), 'an-rec1-'));
        try {
            const graphFile = join(dir, 'typed.json');
            const rulesFile = join(dir, 'typed_rules.json');
            writeFileSync(graphFile, JSON.stringify(TYPED));
            writeFileSync(rulesFile, JSON.stringify(TYPED_RULES));
            const run = spawnSync(process.execPath, [join(REPO, 'scripts/procgen/action-nodes-play.mjs'), rulesFile, '--graph', graphFile, '--quiet'],
                { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
            expect(run.stderr).toBe('');
            expect(run.status, run.stdout).toBe(0);
            expect(run.stdout).toMatch(/^live bot path: goal in \d+ loop\(s\)$/m);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});

describe('node id = visit id, for every committed mystery graph', () => {
    const mysteryGraphs = [...new Set(committedActionPresets().map((r) => r.graph))]
        .map((g) => [g, read(g)]).filter(([, graph]) => graph.mystery);
    it('there are mystery graphs to hold', () => expect(mysteryGraphs.length).toBeGreaterThan(0));
    it.each(mysteryGraphs)('%s: its nodes but the start are exactly its case\'s visits', (_, graph) => {
        const visits = read(join(GAME_SUBMODULE_PATH, graph.mystery.case, 'visits.json')).visits.map((v) => v.id).sort();
        expect(Object.keys(graph.nodes).filter((id) => id !== graph.start).sort()).toEqual(visits);
    });
});

describe('clearing what was saved (MYSTERY-CLEAR-1)', () => {
    const again = (storage) => runtimeOf(TYPED_RULES, storage).rt;

    it('an earlier history is what the save held at the load, not what is done since', () => {
        const { rt, storage } = runtimeOf(TYPED_RULES);
        expect(rt.hasEarlierHistory()).toBe(false);
        act(rt, 'office');
        expect(rt.hasEarlierHistory()).toBe(false);
        expect(again(storage).hasEarlierHistory()).toBe(true);
        // Opened and nothing done: no history.
        const opened = runtimeOf(TYPED_RULES);
        opened.rt.onLoopReset('loopState:loopReset');
        expect(again(opened.storage).hasEarlierHistory()).toBe(false);
        // A wait alone is something done: the loop number says so.
        const waited = runtimeOf(TYPED_RULES);
        wait(waited.rt, 'inn', 1);
        waited.rt.onLoopReset('loopState:loopReset');
        expect(again(waited.storage).hasEarlierHistory()).toBe(true);
    });

    it('what is done since the app first loaded the world is no earlier history, also when the world is loaded again', () => {
        const { rt, storage } = runtimeOf(TYPED_RULES);
        play(rt);
        expect(rt.loadWorld(TYPED_RULES, P)).toBe(true); // joining the room of the file played offline
        expect([rt.hasEarlierHistory(), rt.completedBefore().length > 0]).toEqual([false, true]);
        // Of an earlier session it is, however often the world is loaded, until it is cleared.
        const next = again(storage);
        next.loadWorld(UNTYPED_RULES, P);
        next.loadWorld(TYPED_RULES, P);
        expect(next.hasEarlierHistory()).toBe(true);
        next.clearHistory();
        act(next, 'office');
        next.loadWorld(TYPED_RULES, P);
        expect(next.hasEarlierHistory()).toBe(false);
    });

    it('in the middle of a loop: a new loop starts, then everything is forgotten, and the number is 1', () => {
        const { rt, storage } = runtimeOf(TYPED_RULES);
        play(rt);
        rt.onSnapshot({ inventory: {}, checkedLocations: ['a check'] });
        let resets = 0;
        rt.env.fireReset = () => { resets += 1; rt.onLoopReset('gameState:loopReset'); };
        const shown = new Set(rt.shown.nodes);
        rt.clearHistory();
        expect(resets).toBe(1);
        expect([rt.loopNumber, rt.clock, rt.completedBefore(), rt.hasEarlierHistory()]).toEqual([1, 0, [], false]);
        expect(rt.mysteryRecord()).toEqual([{ loop: 1, actions: [] }]); // sent empty, never left out
        expect(rt.checked.has('a check')).toBe(true);
        expect(rt.shown.nodes).toEqual(shown);
        expect(savedOf(TYPED_RULES, storage)).toMatchObject({ version: 2, loop: 1, progressed: false, completed: {}, records: {}, logs: {}, mysteryVisits: {} });
        const next = again(storage);
        expect([next.loopNumber, next.hasEarlierHistory(), next.completedBefore()]).toEqual([1, false, []]);
        // The next loop is numbered as ever, and its log is its own.
        act(rt, 'office');
        rt.onLoopReset('gameState:loopReset');
        expect([rt.loopNumber, rt.completedBefore().map((c) => [c.nodeId, c.loop])]).toEqual([2, [['office', 1]]]);
    });

    it('with nothing done in the loop no new one is fired; one that cannot be fired is started here', () => {
        const { rt, storage } = runtimeOf(TYPED_RULES);
        play(rt);
        const next = again(storage);
        next.env.fireReset = () => { throw new Error('not asked for'); };
        expect(next.hasEarlierHistory()).toBe(true);
        next.clearHistory();
        expect([next.loopNumber, next.clock, next.hasEarlierHistory()]).toEqual([1, 0, false]);
        act(next, 'office');
        next.clearHistory();
        expect([next.loopNumber, next.clock, next.mysteryRecord()]).toEqual([1, 0, [{ loop: 1, actions: [] }]]);
    });

    it('an old v1 save does not come back', () => {
        const storage = memoryStorage();
        storage.setItem(LEGACY_HISTORY_STORAGE_PREFIX + historyKeyOf(TYPED_RULES, P, TYPED_RULES.action_nodes[P]),
            JSON.stringify({ version: 1, loop: 4, progressed: true, completed: { office: 2 } }));
        const { rt } = runtimeOf(TYPED_RULES, storage);
        expect([rt.hasEarlierHistory(), rt.loopNumber]).toEqual([true, 5]);
        rt.clearHistory();
        expect([again(storage).hasEarlierHistory(), again(storage).loopNumber]).toEqual([false, 1]);
    });
});

/**
 * AN-TIME-3: what led to each completion (⚖ the maintainer 2026-11-25, "the next step up"): the pure record
 * (`loopRecord.js`), the runtime that feeds it (what HAPPENED, inside and outside Loop mode), the v2 save and its v1
 * read, and the card/panel views. Over AN-TIME-1's harbour fixture, given the "Time"/"h" pool in a copy.
 *
 * The scenario every runtime pin uses (the maintainer's): loop 1 completes A (Walk the Harbour) then B (Watch the Ferry Come
 * In, after a wait to its window); loop 2 completes B again. B's first record is loop 1's [A, wait, B]; its latest is
 * loop 2's [wait, B].
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ActionNodesRuntime, historyKeyOf } from './actionNodesRuntime.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { createHistoryStore, HISTORY_STORAGE_PREFIX, LEGACY_HISTORY_STORAGE_PREFIX } from './historyStore.js';
import {
    LOOP_LOG_CAP, emptyLoopRecords, appendStep, recordCompletion, prefixOf, recordOf, prune, parseLoopRecords, prefixLines,
} from './loopRecord.js';
import { loopRecordView, nodeCardModel, NOT_RECORDED_TEXT } from './nodeCard.js';
import { nodeCardView } from './nodeCardOverlay.js';
import { actionNodesPanelModel } from './actionNodesPanel.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { WAIT_ACTION, ACT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const HARBOUR = JSON.parse(readFileSync(join(HERE, 'fixtures/harbour-morning.json'), 'utf8'));
const P = '1';
const RULES = compileActionGraph({ ...HARBOUR, pool: { name: 'Time', unit: 'h' } }).rules;
const untimedGraph = () => {
    const g = JSON.parse(JSON.stringify(HARBOUR));
    delete g.clock;
    delete g.pool;
    for (const n of Object.values(g.nodes)) delete n.window;
    return g;
};
const UNTIMED = compileActionGraph(untimedGraph()).rules;
const KEY = historyKeyOf(RULES, P, RULES.action_nodes[P]);
const A = 'walk';
const B = 'quay';

function memoryStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
        keys: () => [...m.keys()].sort(), raw: (k) => m.get(k),
    };
}

function runtimeOf(rules, { storage = null } = {}) {
    const bus = { publish() {}, subscribe: () => () => {} };
    const gs = new GameState(bus);
    const ledger = new ResourceLedger();
    const env = {
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        chargeMana: ({ amount }) => { gs.deductMana(amount); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        gainMana: ({ amount }) => gs.gainMana(amount), xpAdjustedCost: (base) => base, fireReset: () => {},
        collectEvent: () => {}, historyStore: storage ? createHistoryStore(storage) : undefined,
    };
    const rt = new ActionNodesRuntime(env);
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    gs.maxMana = 100;
    gs.currentMana = 100;
    return rt;
}
const loopAct = (rt, nodeId) => rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { nodeId } });
const loopWait = (rt, nodeId, units) => rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: nodeId, params: { nodeId, units } });

/** The maintainer's scenario: loop 1 A then (wait) B; loop 2 (wait) B again. Ends in loop 2. */
function scenario(rt) {
    expect(loopAct(rt, A).ok).toBe(true);
    loopWait(rt, B, rt.waitBefore(B));
    expect(loopAct(rt, B).ok).toBe(true);
    rt.onLoopReset('loopState:loopReset');
    loopWait(rt, B, rt.waitBefore(B));
    expect(loopAct(rt, B).ok).toBe(true);
}

const LOOP1 = [
    { node: A, start: 0, end: 1 },
    { wait: 2, start: 1, end: 3 },
    { node: B, start: 3, end: 4, check: RULES.preset_sidecars[P][B].playable_payload.location },
];
const LOOP2_B = [{ wait: 3, start: 0, end: 3 }, { node: B, start: 3, end: 4 }];

describe('the pure record: logs, first/latest references, prefixes', () => {
    it('first is set once; latest moves on the first completion in ANOTHER loop only', () => {
        const s = emptyLoopRecords();
        const i0 = appendStep(s, 1, { node: 'a', start: 0, end: 1 });
        expect(recordCompletion(s, 'a', 1, i0)).toBe(true);
        const i1 = appendStep(s, 1, { node: 'a', start: 1, end: 2 });
        expect(recordCompletion(s, 'a', 1, i1)).toBe(false); // a second completion in the same loop
        const j = appendStep(s, 2, { node: 'a', start: 0, end: 1 });
        expect(recordCompletion(s, 'a', 2, j)).toBe(true);
        expect(s.records.a).toEqual({ first: { loop: 1, idx: 0 }, latest: { loop: 2, idx: 0 } });
        expect(recordOf(s, 'a').first.steps).toEqual([{ node: 'a', start: 0, end: 1 }]);
    });

    it('prune keeps every referenced log and the current one; drops the rest', () => {
        const s = emptyLoopRecords();
        recordCompletion(s, 'a', 1, appendStep(s, 1, { node: 'a', start: 0, end: 1 }));
        appendStep(s, 2, { wait: 1, start: 0, end: 1 }); // a loop of waits only: no reference
        recordCompletion(s, 'a', 3, appendStep(s, 3, { node: 'a', start: 0, end: 1 }));
        appendStep(s, 4, { wait: 1, start: 0, end: 1 });
        prune(s, 4);
        expect(Object.keys(s.logs)).toEqual(['1', '3', '4']);
    });

    it('the cap: a log keeps its first LOOP_LOG_CAP steps; a completion past it keeps its own step and says how many were not kept', () => {
        const s = emptyLoopRecords();
        for (let k = 0; k < LOOP_LOG_CAP + 5; k++) appendStep(s, 1, { node: 'x', start: k, end: k + 1 });
        const step = { node: 'b', start: 105, end: 106 };
        const idx = appendStep(s, 1, step);
        recordCompletion(s, 'b', 1, idx, step);
        expect(s.logs[1].steps.length).toBe(LOOP_LOG_CAP);
        expect(s.logs[1].total).toBe(LOOP_LOG_CAP + 6);
        const p = prefixOf(s, s.records.b.first);
        expect(p.steps.length).toBe(LOOP_LOG_CAP + 1);
        expect(p.omitted).toBe(5);
        const lines = prefixLines(p, { nameOf: (id) => id, clock: null, amount: (u) => `${u}` });
        expect(lines.at(-2)).toMatchObject({ kind: 'omitted', text: '… 5 earlier steps not kept' });
        expect(lines.at(-1)).toMatchObject({ kind: 'act', text: 'b', me: true });
    });

    it('parse keeps only well-formed entries naming this world\'s nodes; a v1 save (no records) parses empty', () => {
        const ids = new Set(['a']);
        expect(parseLoopRecords({ version: 1, loop: 2, completed: { a: 1 } }, ids)).toEqual(emptyLoopRecords());
        const s = parseLoopRecords({
            logs: { 1: { steps: [{ node: 'a', start: 0, end: 1 }], total: 1 }, 2: { steps: [{ node: 'zz', start: 0, end: 1 }] }, x: {} },
            records: { a: { first: { loop: 1, idx: 0 } }, zz: { first: { loop: 2, idx: 0 } } },
        }, ids);
        expect(Object.keys(s.logs)).toEqual(['1']);
        expect(s.records).toEqual({ a: { first: { loop: 1, idx: 0 }, latest: { loop: 1, idx: 0 } } });
    });
});

describe('the runtime records what happened (the maintainer\'s scenario)', () => {
    it('B\'s first record is loop 1\'s [A, wait, B]; its latest is loop 2\'s [wait, B]; A has no latest', () => {
        const rt = runtimeOf(RULES);
        scenario(rt);
        const b = rt.loopRecordOf(B);
        expect(b.firstLoop).toBe(1);
        expect(b.first).toEqual({ loop: 1, steps: LOOP1, omitted: 0 });
        expect(b.latestLoop).toBe(2);
        expect(b.latest).toEqual({ loop: 2, steps: LOOP2_B, omitted: 0 });
        const a = rt.loopRecordOf(A);
        expect(a.first.steps).toEqual([LOOP1[0]]);
        expect(a.latest).toBeNull();
        expect(rt.loopRecordOf('accuse')).toBeNull();
    });

    it('outside Loop mode actNow records the same steps (its wait is its own step)', () => {
        const rt = runtimeOf(RULES);
        expect(rt.actNow(A).completed).toBe(true);
        expect(rt.actNow(B).completed).toBe(true);
        expect(rt.loopRecordOf(B).first.steps).toEqual(LOOP1);
    });

    it('the record survives a reload (v2 key), and a reload records no fake loop', () => {
        const storage = memoryStorage();
        const first = runtimeOf(RULES, { storage });
        scenario(first);
        // loop 3: A again — the save is made with loop 3 current, so loop 2's log stays only because B's latest names it
        first.onLoopReset('loopState:loopReset');
        loopAct(first, A);
        expect(storage.keys()).toEqual([HISTORY_STORAGE_PREFIX + KEY]);
        const saved = JSON.parse(storage.raw(HISTORY_STORAGE_PREFIX + KEY));
        expect(saved.version).toBe(2);
        expect(Object.keys(saved.logs).sort()).toEqual(['1', '2', '3']);
        const again = runtimeOf(RULES, { storage });
        expect(again.loopNumber).toBe(4);
        expect(again.loopRecordOf(A).latestLoop).toBe(3);
        expect(again.loopRecordOf(B)).toEqual({ first: { loop: 1, steps: LOOP1, omitted: 0 }, latest: { loop: 2, steps: LOOP2_B, omitted: 0 }, firstLoop: 1, latestLoop: 2 });
        // a load's own reset does not number a loop, and adds no log
        again.onLoopReset('loopState:loopReset');
        expect(again.loopNumber).toBe(4);
        const third = runtimeOf(RULES, { storage });
        expect(third.loopNumber).toBe(4);
    });

    it('a v1 save loads: the set and the numbering survive, the records are absent; v1 is never written or deleted; v2 wins', () => {
        const v1 = JSON.stringify({ version: 1, loop: 2, progressed: true, completed: { [A]: 1, [B]: 2 } });
        const storage = memoryStorage({ [LEGACY_HISTORY_STORAGE_PREFIX + KEY]: v1 });
        const rt = runtimeOf(RULES, { storage });
        expect(rt.loopNumber).toBe(3);
        expect(rt.completedBefore().map((c) => [c.nodeId, c.loop])).toEqual([[A, 1], [B, 2]]);
        expect(rt.loopRecordOf(A)).toBeNull();
        const view = loopRecordView(rt.model, rt.loopRecordOf(A), rt.completedBeforeLoopOf(A));
        expect(view.sections).toEqual([{ label: 'first', loop: 1, lines: [{ kind: 'none', text: NOT_RECORDED_TEXT, time: '' }] }]);
        loopAct(rt, A); // loop 3: A completed again → latest loop 3 (no first-loop steps: v1 had none)
        expect(storage.raw(LEGACY_HISTORY_STORAGE_PREFIX + KEY)).toBe(v1);
        expect(storage.keys()).toEqual([LEGACY_HISTORY_STORAGE_PREFIX + KEY, HISTORY_STORAGE_PREFIX + KEY].sort());
        const next = runtimeOf(RULES, { storage }); // both exist: v2 wins
        expect(next.loopNumber).toBe(4);
        expect(next.loopRecordOf(A).firstLoop).toBe(3);
    });
});

describe('the views: the card box and the panel read the runtime (pure == live)', () => {
    it('the card, open, lists the first and the latest loop with times and waits; closed it lists nothing', () => {
        const rt = runtimeOf(RULES);
        scenario(rt);
        rt.onLoopReset('loopState:loopReset');
        const payload = RULES.preset_sidecars[P][B].playable_payload;
        const base = { payload, state: rt.nodeStates().states[B], model: rt.model, completedBefore: rt.completedBeforeLoopOf(B) };
        expect(nodeCardModel(base).record).toBeUndefined();
        const card = nodeCardModel({ ...base, loopRecord: rt.loopRecordOf(B), recordOpen: true });
        const text = card.record.sections.map((s) => `${s.label} ${s.loop}: ${s.lines.map((l) => `${l.text} ${l.time}`).join(' | ')}`);
        expect(text).toEqual([
            'first 1: Walk the Harbour 09:00–10:00 | wait 10:00–12:00 (2 h) | Watch the Ferry Come In 12:00–13:00',
            'latest 2: wait 09:00–12:00 (3 h) | Watch the Ferry Come In 12:00–13:00',
        ]);
        expect(card.record).toEqual(loopRecordView(rt.model, rt.loopRecordOf(B), 1));
        const panel = actionNodesPanelModel({ runtime: rt, view: nodeCardView({ runtime: rt }), loopMode: true });
        expect(panel.loopRecords[B]).toEqual(card.record);
        expect(panel.completedBefore.map(({ text, ...c }) => c)).toEqual(rt.completedBefore());
    });

    it('an untimed world shows the pool spent per step, not a clock', () => {
        const rt = runtimeOf(UNTIMED);
        loopAct(rt, A);
        loopAct(rt, 'landlady');
        const lines = loopRecordView(rt.model, rt.loopRecordOf('landlady'), 1).sections[0].lines;
        expect(lines.map((l) => `${l.text}|${l.time}`)).toEqual(['Walk the Harbour|1 mana', 'Ask the Landlady|1 mana']);
    });
});

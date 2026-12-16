/**
 * AN-EXITS-1: a move in the mystery record (⚖ the maintainer 2026-12-11, finding 208: a move is an act of its own; the game
 * records it `{move: <region>, at}`). The runtime keeps the moves apart from the visits (`mysteryMoves`, each after
 * `k` visits of its loop) and `loopRecord.mysteryRecordOf` merges them in act order; `mysteryVisits` and the papers
 * stay visits-only.
 *
 *   (a) several moves after the same number of visits keep the order they were made in, and the merged record's
 *       order is its `at` order;
 *   (b) records the HOST makes, played on the committed The Last Tide preset through the runtime, are taken whole by
 *       the GAME's own `replay()` (`engine/loop.js` in the pinned submodule), unit for unit: move, visit, move, move,
 *       visit; and a move to no purpose and back, then a visit.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mysteryRecordOf, appendMysteryMove, appendMysteryVisit, parseMysteryMoves } from './loopRecord.js';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { createHistoryStore } from './historyStore.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { ACT_ACTION, WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../..');
const P = '1';
const RULES = JSON.parse(readFileSync(join(REPO, 'frontend/presets/action_nodes_last_tide/AP_1/AP_1_rules.json'), 'utf8'));
const EXPORT = JSON.parse(readFileSync(join(REPO, GAME_SUBMODULE_PATH, 'cases/miniatures/last-tide/visits.json'), 'utf8'));

describe('(a) the merge: moves after the same visit keep their order, and the record is in `at` order', () => {
    it('three moves before the first visit, one after it, one after the last', () => {
        const visits = {};
        const moves = {};
        appendMysteryMove(moves, 1, 'town', 0, 0);
        appendMysteryMove(moves, 1, 'quay', 1, 0);
        appendMysteryMove(moves, 1, 'yard', 2, 0);
        appendMysteryVisit(visits, 1, 'found', 10);
        appendMysteryMove(moves, 1, 'quay', 11, 1);
        expect(mysteryRecordOf(visits, 1, { day: 12, moves })).toEqual([{ loop: 1, actions: [
            { move: 'town', at: 0 }, { move: 'quay', at: 1 }, { move: 'yard', at: 2 }, { visit: 'found', at: 10 }, { move: 'quay', at: 11 },
        ] }]);
    });
    it('the array order decides (two moves after the first visit, not sorted by region)', () => {
        const moves = { 1: [['yard', 1, 1], ['quay', 3, 1]] };
        const visits = { 1: [['keybook', 0], ['found', 5]] };
        expect(mysteryRecordOf(visits, 1, { day: 12, moves })[0].actions).toEqual([
            { visit: 'keybook', at: 0 }, { move: 'yard', at: 1 }, { move: 'quay', at: 3 }, { visit: 'found', at: 5 },
        ]);
    });
    it('a saved move list is read back only where well formed, and a move outside the day is not dated', () => {
        const regions = new Set(['quay', 'town', 'yard']);
        expect(parseMysteryMoves({ 1: [['town', 0, 0], ['moon', 1, 0], ['quay', 2], ['yard', 'x', 0], ['quay', 3, -1]], x: [['town', 0, 0]] }, regions))
            .toEqual({ 1: [['town', 0, 0]] });
        expect(mysteryRecordOf({}, 1, { day: 12, moves: { 1: [['town', 12, 0]] } })).toEqual([{ loop: 1, actions: [] }]);
    });
});

function memoryStorage() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

/** The Last Tide's runtime with every item held, so only the order of the acts decides. */
function lastTide() {
    const gs = new GameState({ publish() {}, subscribe: () => () => {} });
    const ledger = new ResourceLedger();
    const rt = new ActionNodesRuntime({
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        gainMana: () => {}, xpAdjustedCost: (base) => base, collectEvent: () => {}, historyStore: createHistoryStore(memoryStorage()),
    });
    expect(rt.loadWorld(RULES, P)).toBe(true);
    rt.onSnapshot({ inventory: Object.fromEntries(Object.keys(RULES.items[P]).map((n) => [n, 1])), checkedLocations: [] });
    const play = (steps) => {
        for (const st of steps) {
            const res = st.move !== undefined
                ? rt.onActionCompleted({ actionName: ACT_ACTION, regionName: st.move, params: { exit: st.move } })
                : st.wait !== undefined
                    ? rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: st.before, params: { nodeId: st.before, units: st.wait } })
                    : rt.onActionCompleted({ actionName: ACT_ACTION, regionName: st.visit, params: { nodeId: st.visit } });
            expect(res?.ok, JSON.stringify(st)).toBe(true);
        }
    };
    return { rt, play };
}

describe('(b) records the host makes, taken whole by the game\'s replay()', async () => {
    const engine = await import(pathToFileURL(join(REPO, GAME_SUBMODULE_PATH, 'engine/loop.js')).href);
    const papers = new Set();

    it('move, visit, move, move, visit: the game replays it unit for unit, and lands where the host stands', () => {
        const { rt, play } = lastTide();
        play([
            { move: 'go_quay_town' }, { visit: 'ask_secretary' }, { move: 'go_town_quay' }, { move: 'go_quay_town' },
            { wait: 2, before: 'chairman_no' }, { visit: 'chairman_no' },
        ]);
        const [loop] = rt.mysteryRecord();
        expect(loop.actions).toEqual([
            { move: 'town', at: 0 }, { visit: 'ask_secretary', at: 1 }, { move: 'quay', at: 2 }, { move: 'town', at: 3 },
            { visit: 'chairman_no', at: 6 },
        ]);
        const r = engine.replay(EXPORT, papers, loop.actions);
        expect({ ok: r.ok, spent: r.state.spent, here: r.state.here, made: r.state.made }).toEqual({
            ok: true, spent: 7, here: 'town', made: loop.actions,
        });
        expect([rt.clock, rt.placeLine().region]).toEqual([r.state.spent, RULES.action_nodes[P].regions.town.name]);
        // ⛔ the moves are no visits: mysteryVisits holds the two visits only, and the record's `at` order is its order
        expect(rt.mysteryVisits[1].map(([id]) => id)).toEqual(['ask_secretary', 'chairman_no']);
        expect(loop.actions.map((a) => a.at)).toEqual([...loop.actions.map((a) => a.at)].sort((x, y) => x - y));
    });

    it('a move to no purpose and back, then a visit: the game replays it; no visit is made by the moves', () => {
        const { rt, play } = lastTide();
        play([{ move: 'go_quay_town' }, { move: 'go_town_quay' }, { visit: 'keybook' }]);
        const [loop] = rt.mysteryRecord();
        expect(loop.actions).toEqual([{ move: 'town', at: 0 }, { move: 'quay', at: 1 }, { visit: 'keybook', at: 2 }]);
        const r = engine.replay(EXPORT, papers, loop.actions);
        expect([r.ok, r.state.spent, r.state.here, r.states.map((s) => s.spent)]).toEqual([true, 3, 'quay', [1, 2, 3]]);
        expect(rt.clock).toBe(r.state.spent);
        expect(rt.mysteryVisits[1].map(([id]) => id)).toEqual(['keybook']);
        expect([...rt.sentChecks].length).toBe(1); // keybook's location alone
    });

    it('a second loop starts at the quay again, its record apart, each loop replayed whole', () => {
        const { rt, play } = lastTide();
        play([{ move: 'go_quay_yard' }]);
        rt.onLoopReset('loopState:loopReset');
        play([{ move: 'go_quay_town' }, { visit: 'ask_secretary' }]);
        expect(rt.mysteryRecord()).toEqual([
            { loop: 1, actions: [{ move: 'yard', at: 0 }] },
            { loop: 2, actions: [{ move: 'town', at: 0 }, { visit: 'ask_secretary', at: 1 }] },
        ]);
        for (const { actions } of rt.mysteryRecord()) expect(engine.replay(EXPORT, papers, actions).ok).toBe(true);
    });
});

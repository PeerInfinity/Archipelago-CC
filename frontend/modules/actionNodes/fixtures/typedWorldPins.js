/**
 * actionNodes/fixtures/typedWorldPins — **THE PINS OF A COMMITTED TYPED MYSTERY WORLD** (AN-REC-3, shared by AN-REC-5).
 *
 * `describeTypedWorld({graphPath, firstTimeRead, firstLoop})` holds one typed graph (`mystery.present: true`) to its
 * case's export at the pinned game, field by field, so a game bump that changes a visit, a window, the day or the
 * questions turns it red by name; the compile is byte-identical; the other committed worlds stay untyped; and the
 * runtime's record of two loops (the second waiting for a window) is every loop, each act at its start hour.
 *
 * The mapping (each graph's provenance says it too):
 *   - node id = visit id, plus the start; `time` = `cost`; `after` and `shuts` = `mysteryCaseLogic.js` `visitLinksOf`
 *     (AN-EFFECTS-1: an empty `after` = the start, else the case's own sets, crossed with each `needs.caused` effect's
 *     causers; the visit's `shuts`);
 *   - `needs.read` = holding that paper (`requires.stats {<paper>: 1}`); `needs.solved` = `requires.solved`;
 *   - a window `{from, to}` (the case's "from <= u < to") = `{from, until: to - 1}` (AN's "starts at most at until");
 *   - `loop.mana` = the export's `day`; `clock.start` = the hour of `clock[0]`, READ BY HAND (the export gives a time id
 *     and its prose, no hour: AN-REC-1), pinned by the caller as the pair it was read from (`firstTimeRead`);
 *     `clock.minutesPerUnit` = the export's `unit` in minutes (`UNIT_MINUTES`: a unit word not there is red by name);
 *   - AN-REGIONS-2: the export's `travel` = the graph's `regions` and `travel`, each visit's `region` its node's
 *     (`mysteryCaseLogic.js` `checkCaseTravel` against `caseTravelOf`); an export without travel: one parent
 *     region with no exits, which only names the place.
 *
 * The only per-world inputs are that hand reading and the first loop's acts (`firstLoop`, visit ids the world names).
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ActionNodesRuntime } from '../actionNodesRuntime.js';
import { createHistoryStore } from '../historyStore.js';
import { committedActionPresets } from '../../../../scripts/procgen/action-nodes-compile.mjs';
import { GAME_SUBMODULE_PATH } from '../../mysteryArchipelago/mysteryPage.js';
import { caseTravelOf, checkCaseTravel, isOneParentRegion, visitLinksOf } from '../mysteryCaseLogic.js';
import { exitPath } from './exitPath.js';
import { ResourceLedger } from '../../resourceChannels/resourceLedger.js';
import { GameState } from '../../gameState/state.js';
import { WAIT_ACTION, ACT_ACTION } from '../../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const P = '1';
/** The game's `delivery.unit` words a typed world has been hosted with, in minutes (the clock's `minutesPerUnit`). */
const UNIT_MINUTES = Object.freeze({ hour: 60, 'half hour': 30 });


/**
 * @param {object} o
 * @param {string} o.graphPath - the graph, repo-relative
 * @param {{id: string, label: string, start: string}} o.firstTimeRead - the export's first time, and the hour it says
 * @param {string[]} o.firstLoop - the first loop's acts (every paper held and every question solved, so order alone decides)
 */
export function describeTypedWorld({ graphPath, firstTimeRead, firstLoop }) {
    const GRAPH_PATH = graphPath;
    const GRAPH = read(GRAPH_PATH);
    const CASE_DIR = join(GAME_SUBMODULE_PATH, GRAPH.mystery.case);
    const EXPORT = read(join(CASE_DIR, 'visits.json'));
    const PRESET = committedActionPresets().find((r) => r.graph === GRAPH_PATH);

    const FIRST_TIME_READ = firstTimeRead;

    const visitNodes = () => Object.entries(GRAPH.nodes).filter(([id]) => id !== GRAPH.start);

    describe(`${GRAPH.name} graph is its case's export (pinned game)`, () => {
        it('is a committed preset, and names the export it was read from', () => {
            expect(PRESET, `${GRAPH_PATH}'s preset registered in preset_files.json`).toBeTruthy();
            expect(GRAPH.mystery.story).toBe(EXPORT.story);
            expect(GRAPH.mystery.version).toBe(EXPORT.version);
            expect(GRAPH.mystery.case).toBe(EXPORT.case);
        });
        it('is typed: mystery.present, a clock in the case\'s unit, the day in those units', () => {
            expect(GRAPH.mystery.present).toBe(true);
            expect(Object.keys(UNIT_MINUTES), `the export's unit '${EXPORT.unit}'`).toContain(EXPORT.unit);
            expect(GRAPH.clock.minutesPerUnit).toBe(UNIT_MINUTES[EXPORT.unit]);
            expect(GRAPH.loop.mana).toBe(EXPORT.day);
            expect(EXPORT.clock).toHaveLength(EXPORT.day + 1);
        });
        it('the clock starts at the hour read by hand from the export\'s first time', () => {
            expect({ id: EXPORT.clock[0].id, label: EXPORT.clock[0].label }).toEqual({ id: FIRST_TIME_READ.id, label: FIRST_TIME_READ.label });
            expect(GRAPH.clock.start).toBe(FIRST_TIME_READ.start);
            expect(GRAPH.nodes[GRAPH.start].name).toBe(EXPORT.clock[0].label);
        });
        it('one node per visit (node id = visit id), plus the start', () => {
            expect(visitNodes().map(([id]) => id).sort()).toEqual(EXPORT.visits.map((v) => v.id).sort());
            expect(GRAPH.nodes[GRAPH.start].kind).toBe('start');
        });
        // Visits that share a label are one line of the game's box (case-format.md); AN's node names are its location
        // names, one each, so such a visit's node is its label numbered " (n)" in the case's file order (the maintainer's ruling
        // "Separate, numbered", 2026-12-07); a label used once is the name as it stands.
        const sameLabel = (v) => EXPORT.visits.filter((o) => o.label === v.label);
        const sharedLabel = (v) => sameLabel(v).length > 1;
        const nameOf = (v) => (sharedLabel(v) ? `${v.label} (${sameLabel(v).indexOf(v) + 1})` : v.label);
        it.each(EXPORT.visits.map((v) => [v.id, v]))('%s: label, cost, after, needs and window as the case has them', (id, v) => {
            const n = GRAPH.nodes[id];
            expect(n.name).toBe(nameOf(v));
            expect(n.kind).toBe('check');
            expect(n.time).toBe(v.cost);
            expect(n.limit).toBe(1);
            const links = visitLinksOf(EXPORT, GRAPH.start)[id];
            expect(n.after).toEqual(links.after);
            expect(n.shuts ?? []).toEqual(links.shuts);
            expect(n.requires?.stats ?? {}).toEqual(Object.fromEntries(v.needs.read.map((p) => [p, 1])));
            expect(n.requires?.solved ?? []).toEqual(v.needs.solved);
            if (v.window === undefined) {
                expect(n.window).toBeUndefined();
            } else {
                // The case's window is "from <= u < to"; AN's starts at most at `until`.
                const want = {};
                if (v.window.from !== undefined) want.from = v.window.from;
                if (v.window.to !== undefined) want.until = v.window.to - 1;
                expect(n.window).toEqual(want);
            }
        });
        it('its regions and travel are the export\'s (one parent region with no exits where the export has none)', () => {
            const travel = caseTravelOf(EXPORT);
            expect(() => checkCaseTravel(GRAPH, travel)).not.toThrow();
            if (travel) expect(Object.keys(GRAPH.regions).sort()).toEqual(Object.keys(travel.regions).sort());
            else expect(isOneParentRegion(GRAPH), 'one parent region, no exits').toBe(true);
        });
        it('the node names are distinct, and only visits that share a label are numbered', () => {
            const names = Object.values(GRAPH.nodes).map((n) => n.name);
            expect(new Set(names).size).toBe(names.length);
            for (const v of EXPORT.visits) if (!sharedLabel(v)) expect(GRAPH.nodes[v.id].name).toBe(v.label);
        });
        it('the case has windows to hold (the pin is not vacuous)', () => {
            expect(EXPORT.visits.filter((v) => v.window).length).toBeGreaterThan(0);
        });
        it('the questions are the case\'s, named by each one\'s `ask` in the export; the goal is the case\'s', () => {
            expect(Object.keys(GRAPH.mystery.questions).sort()).toEqual(EXPORT.questions.map((q) => q.id).sort());
            const asks = Object.fromEntries(EXPORT.questions.map((q) => [q.id, q.ask]));
            for (const [id, q] of Object.entries(GRAPH.mystery.questions)) expect(q.name, id).toBe(asks[id]);
            expect(GRAPH.mystery.goal).toBe(EXPORT.goal.question);
        });
        it('one paper boon per visit\'s paper, titled as the case titles it', () => {
            const titles = Object.fromEntries(EXPORT.visits.map((v) => [v.paper.id, v.paper.title]));
            expect(Object.values(GRAPH.mystery.papers).sort()).toEqual(Object.keys(titles).sort());
            for (const [boon, paper] of Object.entries(GRAPH.mystery.papers)) {
                expect(GRAPH.boons[boon].name).toBe(titles[paper]);
                expect(GRAPH.boons[boon].gives.stats).toEqual({ [paper]: 1 });
            }
        });
    });

    describe('the compiled preset', () => {
        it('is byte-identical to the compile of the graph (the CLI, at its recorded seed)', () => {
            const dir = mkdtempSync(join(tmpdir(), 'an-typed-'));
            try {
                const out = join(dir, 'rules.json');
                const run = spawnSync(process.execPath, [join(REPO, 'scripts/procgen/action-nodes-compile.mjs'), GRAPH_PATH, '-o', out,
                    '--seed', String(PRESET.seed), '--quiet'], { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
                expect(run.status, run.stderr).toBe(0);
                expect(readFileSync(out, 'utf8')).toBe(readFileSync(join(REPO, PRESET.out), 'utf8'));
            } finally {
                rmSync(dir, { recursive: true, force: true });
            }
        });
        it('carries the typed day for the runtime; every other committed world stays untyped', () => {
            for (const r of committedActionPresets()) {
                const typed = read(r.graph).mystery?.present === true;
                const block = read(r.out).action_nodes[P];
                if (typed) expect(block.mystery?.present, r.out).toEqual({ day: read(r.graph).loop.mana });
                else expect(block.mystery?.present, r.out).toBeUndefined();
            }
            expect(read(PRESET.out).action_nodes[P].mystery.present).toEqual({ day: EXPORT.day });
        });
    });

    describe(`the runtime keeps ${GRAPH.name}'s record: every loop, each act at its start hour`, () => {
        function memoryStorage() {
            const m = new Map();
            return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
        }
        const rules = read(PRESET.out);
        const payloads = new Map(Object.values(rules.preset_sidecars[P]).map((sc) => sc.playable_payload)
            .filter((pl) => pl?.node_id).map((pl) => [pl.node_id, pl]));
        // Every paper held and every question solved, so the order below is the only thing that decides an act.
        const allHeld = Object.fromEntries(Object.keys(rules.items[P]).map((name) => [name, 1]));

        const travel = rules.action_nodes[P].travel;
        /**
         * AN-EXITS-1: a loop's steps with the moves put in — before each act, the moves of the path from where the
         * loop stands to its region (`exitPath`, the game's rule restated), each a step `{move: <exit node id>, to,
         * cost}` of its own (the loop starts at `travel.start`).
         */
        const withMoves = (steps) => {
            let at = travel?.start;
            const out = [];
            for (const st of steps) {
                if (st.act !== undefined) {
                    const r = payloads.get(st.act).region;
                    for (const m of exitPath(travel, at, r) ?? []) out.push({ move: m.id, to: m.to, cost: m.cost });
                    if (r !== undefined) at = r;
                }
                out.push(st);
            }
            return out;
        };
        /**
         * The record the world says a list of loops makes: each act at the time spent before it that loop — the waits,
         * the acts and (AN-EXITS-1) the moves before it; a move is recorded too, `{move: <region>, at}`, as the game
         * records one.
         */
        const expectedOf = (loops) => loops.map((steps, i) => {
            let spent = 0;
            const actions = [];
            for (const st of steps) {
                if (st.wait !== undefined) { spent += st.wait; continue; }
                if (st.move !== undefined) { actions.push({ move: st.to, at: spent }); spent += st.cost; continue; }
                actions.push({ visit: st.act, at: spent });
                spent += payloads.get(st.act).time;
            }
            return { loop: i + 1, actions };
        });

        it('two loops, one with a wait for a window: the record is every loop, in order, at the start hours', () => {
            const gs = new GameState({ publish() {}, subscribe: () => () => {} });
            const ledger = new ResourceLedger();
            const rt = new ActionNodesRuntime({
                publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
                gainMana: () => {}, xpAdjustedCost: (base) => base, collectEvent: () => {}, historyStore: createHistoryStore(memoryStorage()),
            });
            expect(rt.loadWorld(rules, P)).toBe(true);
            rt.onSnapshot({ inventory: allHeld, checkedLocations: [] });
            // A window that opens after the first hour, on a visit open from the start (its `after` is the start
            // alone): wait for it (world data, not a literal hour).
            const start = rules.action_nodes[P].start;
            const late = [...payloads.values()].find((pl) => (pl.window?.from ?? 0) > 0
                && JSON.stringify(pl.after ?? [[start]]) === JSON.stringify([[start]]));
            expect(late, 'a visit whose window opens after the first hour').toBeTruthy();
            const loops = [
                withMoves(firstLoop.map((act) => ({ act }))),
                withMoves([{ wait: late.window.from }, { act: late.node_id }]),
            ];
            loops.forEach((steps, i) => {
                if (i > 0) rt.onLoopReset('loopState:loopReset');
                for (const st of steps) {
                    const nodeId = st.move ?? st.act ?? late.node_id;
                    const res = st.wait !== undefined
                        ? rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: nodeId, params: { nodeId, units: st.wait } })
                        : st.move !== undefined
                            ? rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { exit: nodeId } })
                            : rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { nodeId } });
                    expect(res?.ok, `${nodeId}: ${res?.text ?? ''}`).toBe(true);
                }
            });
            const record = rt.mysteryRecord();
            expect(record).toEqual(expectedOf(loops));
            expect(record.map((r) => r.loop)).toEqual([1, 2]);
            const lateAct = record[1].actions.find((x) => x.visit === late.node_id);
            const lateMoves = exitPath(travel, travel?.start, late.region) ?? [];
            expect(lateAct.at).toBe(late.window.from + lateMoves.reduce((n, m) => n + m.cost, 0));
            // AN-EXITS-1: in a world with exits, some loop made a move (the pin is not vacuous), each recorded as the
            // game records one; and no move is a visit (`mysteryVisits` and the papers stay visits-only). With no exits,
            // no loop holds a move.
            if (!travel?.exits?.length) expect(record.flatMap((r) => r.actions).filter((x) => x.move !== undefined)).toEqual([]);
            else {
                expect(record.some((r) => r.actions.some((x) => x.move !== undefined)), 'some loop made a move').toBe(true);
                const moves = record.flatMap((r) => r.actions.filter((x) => x.move !== undefined));
                expect(moves.every((x) => x.visit === undefined && Object.keys(x).sort().join() === 'at,move')).toBe(true);
                expect(Object.values(rt.mysteryVisits ?? {}).flat().some((v) => String(v?.[0] ?? v).startsWith('go_'))).toBe(false);
            }
        });
    });
}

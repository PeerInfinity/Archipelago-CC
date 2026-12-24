/**
 * AN-HOURS-1: the case decides when a node's hours show (⚖ the maintainer 2026-12-06: "When its paper is held", "Say 'not
 * now', no wait", "Hide 'after' reasons too"; label grouping "Decide later"). Display only (knownHours.js).
 *
 * The world here is the fixture `fixtures/learnt-box.json` over its export `fixtures/learnt-box.visits.json` (a neutral
 * toy in the shape of the game's four-oclock-alarm: no hosted case has `box: "learnt"`). Its clock starts at 09:00,
 * an hour a unit. Its told table:
 *   quay        window told in the main story (null)       → shown from the start      window 09:00–10:00
 *   office      no window                                  → "any time"
 *   desk_early  window told in its own paper (desk_early)  → hidden until it is held   window 09:00–10:00
 *   desk_late   window told in desk_early's paper          → hidden until it is held   window 12:00–14:00
 *   bell        a window with no fact (no told_in)         → shown                     window 11:00–12:00
 *   yard        `after` [[quay, office]] told in yard_no's paper → its reason hidden until that is held
 *
 * Pins: (i) hours hidden until the paper's item is held, then shown; null → shown; no fact → shown. (ii) an `after`
 * reason hidden until `after_told_in`'s paper is held. (iii) a click outside a hidden window → "not now", no reason, no
 * auto-wait (early or already shut; the gate, actNow and the planner's lines too). (iv) a wait queued by hand (the
 * Loops API) lets the hidden early node start and complete. (v) the bot's and the planner's PLANS are the same with
 * the box and without it. (vi) a world with no box (every committed preset) is drawn exactly as before.
 * And: held → exactly today's behaviour, auto-wait included; the export reader on the game's own learnt case.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { MYSTERY_CASE_REFUSALS, boxOf, caseLogicOf, presentOf, toldBoonsOf } from './mysteryCaseLogic.js';
import { NOT_NOW, SHOWN, toldOfBlock } from './knownHours.js';
import { planPerform } from './nodePerformPlan.js';
import { performNode, performable, waitParamsOf } from './nodeClickAction.js';
import { nodeCardView } from './nodeCardOverlay.js';
import { nodeCardModel } from './nodeCard.js';
import { actionNodesPanelModel } from './actionNodesPanel.js';
import { nodeStates } from './nodeStates.js';
import { planLiveLoop } from './actionLoopBot.js';
import { committedActionPresets, caseBoxForGraph, caseLogicForGraph, casePresentForGraph } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { GAME_SUBMODULE_PATH } from '../mysteryArchipelago/mysteryPage.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';
import { ACT_ACTION, WAIT_ACTION } from '../shared/procgen/loopCustomActions.js';
import { strictQueueRefusal } from '../loops/strictQueueActions.js';
import { substrateRegistryEntry } from './actionNodesLibrary.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const P = '1';

const GRAPH = read('frontend/modules/actionNodes/fixtures/learnt-box.json');
const EXPORT = read('frontend/modules/actionNodes/fixtures/learnt-box.visits.json');
const compile = (caseBox) => compileActionGraph(GRAPH, {
    seed: 1, caseLogic: caseLogicOf(EXPORT), casePresent: presentOf(EXPORT), caseBox,
}).rules;
const ON = compile(boxOf(EXPORT));
const OFF = compile(null);

const PAPER = (visit) => ON.action_nodes[P].boosts && Object.entries(ON.action_nodes[P].boosts)
    .find(([, b]) => b.boon_id === `paper-${visit}`)[0];

function runtimeOf(rules, inventory = {}) {
    const gs = new GameState({ publish() {}, subscribe: () => () => {} });
    const ledger = new ResourceLedger();
    const rt = new ActionNodesRuntime({
        publish: () => {}, dispatch: () => {}, revealExits: () => {}, gameState: () => gs, ledger: () => ledger,
        gainMana: () => {}, chargeMana: () => ({ depleted: false }), fireReset: () => {}, xpAdjustedCost: (base) => base,
        collectEvent: () => {},
    });
    expect(rt.loadWorld(rules, P)).toBe(true);
    rt.onSnapshot({ inventory, checkedLocations: [] });
    return rt;
}
const hold = (rt, ...visits) => rt.onSnapshot({ inventory: Object.fromEntries(visits.map((v) => [PAPER(v), 1])), checkedLocations: [] });
const act = (rt, nodeId) => rt.onActionCompleted({ actionName: ACT_ACTION, regionName: nodeId, params: { nodeId } });
const wait = (rt, nodeId, units) => rt.onActionCompleted({ actionName: WAIT_ACTION, regionName: nodeId, params: { nodeId, units } });
const actEntry = (nodeId) => ({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: nodeId, params: { nodeId } });
const plan = (rt, nodeId, extra = {}) => planPerform(rt.model, {
    live: rt.liveViewState(), costs: rt.liveCosts(), at: nodeId, hidden: rt.hiddenByIndex(), ...extra,
}, nodeId);
const payloadOf = (rt, nodeId) => rt.payloads[nodeId];
const panel = (rt, nodeId) => {
    const m = actionNodesPanelModel({ runtime: rt, view: nodeCardView({ runtime: rt }), loopMode: true, canDo: performable({ runtime: rt, gameState: () => null }) });
    const line = m.lines.find((l) => l.id === nodeId);
    const text = (cls) => line.text.find((t) => t.cls === cls)?.text ?? null;
    return { window: text('window'), whyNot: text('why'), canAct: line.canAct };
};
const card = (rt, nodeId) => nodeCardModel({
    payload: payloadOf(rt, nodeId), state: rt.nodeStates().states[nodeId], model: rt.model, hidden: rt.hidden(nodeId),
});
/** A text that gives no hour away: no clock time, no "opens", no "too late", no "waits". */
const SAYS_NO_HOUR = /\d{1,2}:\d{2}|opens|too late|waits/;

describe('the export reader and the compiler mapping (display field `action_nodes[p].mystery.box`)', () => {
    it('reads told_in / after_told_in, key only where the export has the field', () => {
        expect(boxOf(EXPORT)).toEqual({
            kind: 'learnt',
            told: { quay: { window: null }, desk_early: { window: 'desk_early' }, desk_late: { window: 'desk_early' }, yard: { after: 'yard_no' } },
        });
        expect(boxOf({ ...EXPORT, box: undefined })).toBeNull();
    });

    it('carries it, as boons, into the block — and NOTHING else of the compiled world moves', () => {
        expect(ON.action_nodes[P].mystery.box).toEqual({
            kind: 'learnt',
            told: { quay: { window: null }, desk_early: { window: 'paper-desk_early' }, desk_late: { window: 'paper-desk_early' }, yard: { after: 'paper-yard_no' } },
        });
        const stripped = structuredClone(ON);
        delete stripped.action_nodes[P].mystery.box;
        expect(JSON.stringify(stripped)).toBe(JSON.stringify(OFF));
        expect(OFF.action_nodes[P].mystery).toEqual({ present: { day: EXPORT.day } });
    });

    it('refuses by name a box it cannot carry', () => {
        const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
        expect(codeOf(() => toldBoonsOf(GRAPH, { kind: 'other', told: {} }))).toBe(MYSTERY_CASE_REFUSALS.BOX_UNKNOWN_KIND);
        expect(codeOf(() => toldBoonsOf(GRAPH, { kind: 'learnt', told: { quay: { window: 'nowhere' } } }))).toBe(MYSTERY_CASE_REFUSALS.BOX_UNMAPPED_PAPER);
        expect(codeOf(() => toldBoonsOf(GRAPH, { kind: 'learnt', told: { nowhere: { window: null } } }))).toBe(MYSTERY_CASE_REFUSALS.BOX_UNKNOWN_VISIT);
    });

    const FOUR = join(REPO, GAME_SUBMODULE_PATH, 'cases/miniatures/four-oclock-alarm/visits.json');
    it.skipIf(!existsSync(FOUR))('reads the game\'s own learnt case at the pin (test-only: it is not hosted)', () => {
        const box = boxOf(JSON.parse(readFileSync(FOUR, 'utf8')));
        expect(box.kind).toBe('learnt');
        const tally = {};
        for (const row of Object.values(box.told)) if ('window' in row) tally[String(row.window)] = (tally[String(row.window)] ?? 0) + 1;
        expect(tally).toEqual({ null: 6, desk_early: 2, sam: 2, shop_late: 2 });
        expect(Object.entries(box.told).filter(([, r]) => 'after' in r).map(([v, r]) => [v, r.after])).toEqual([['sack', 'sack_no']]);
    });
});

describe('(i) a window\'s hours show once the paper that states them is held', () => {
    it('hidden until held, then shown; told in the main story or by no fact: shown from the start', () => {
        const rt = runtimeOf(ON);
        expect(rt.hidden('desk_late')).toEqual({ window: true, after: false });
        expect(panel(rt, 'desk_late').window).toBeNull();
        expect(card(rt, 'desk_late').window).toBeUndefined();
        expect(card(rt, 'desk_early').window).toBeUndefined();
        expect(panel(rt, 'quay').window).toBe('available 09:00–10:00');
        expect(card(rt, 'quay').window).toBe('available 09:00–10:00');
        expect(card(rt, 'bell').window).toBe('available 11:00–12:00');
        expect(card(rt, 'office').window).toBe('any time');
        hold(rt, 'desk_early');
        expect(rt.hidden('desk_late')).toEqual(SHOWN);
        expect(panel(rt, 'desk_late').window).toBe('available 12:00–14:00');
        expect(card(rt, 'desk_late').window).toBe('available 12:00–14:00');
        expect(card(rt, 'desk_early').window).toBe('available 09:00–10:00');
    });

    it('a hidden early node is blocked "not now" (not a green card that refuses its click), no click wait', () => {
        const rt = runtimeOf(ON);
        const c = card(rt, 'desk_late');
        expect(c.state).toBe('blocked');
        expect(c.unmet).toEqual({ line: null, text: 'not now' });
        expect(c.click).toBeUndefined();
        hold(rt, 'desk_early');
        expect(card(rt, 'desk_late').state).toBe('ready');
        expect(card(rt, 'desk_late').click).toBe('click: waits 3 h (opens 12:00), then 1 h');
    });
});

describe('(ii) an `after` reason shows once `after_told_in`\'s paper is held', () => {
    it('hidden: the click and a move into it say "not now"; held: today\'s "still to clear"', () => {
        const rt = runtimeOf(ON);
        act(rt, 'quay');
        expect(plan(rt, 'yard', { at: 'quay' })).toMatchObject({ ok: false, code: NOT_NOW.code, text: 'not now' });
        expect(rt.whyNotAct('yard')).toEqual(NOT_NOW);
        expect(rt.whyNotLeave('quay', { destination: 'yard' })).toEqual(NOT_NOW);
        expect(panel(rt, 'yard').whyNot).toBe('not now');
        hold(rt, 'yard_no');
        expect(plan(rt, 'yard', { at: 'quay' })).toMatchObject({
            ok: false, code: 'not-reached', text: 'Open the boat yard is not reached this loop: still to clear: Look in at the harbour office (0/1)',
        });
        expect(rt.whyNotLeave('quay', { destination: 'yard' }).text).toMatch(/still to clear: Look in at the harbour office/);
        expect(rt.whyNotAct('yard').code).toBe('not-reached');
    });
});

describe('(iii) outside a hidden window: "not now", no reason, no auto-wait', () => {
    it('early: the click plans nothing and queues nothing; actNow and the gate refuse', () => {
        const rt = runtimeOf(ON);
        const p = plan(rt, 'desk_late');
        expect(p).toMatchObject({ ok: false, code: NOT_NOW.code, text: 'not now' });
        expect(p.text).not.toMatch(SAYS_NO_HOUR);
        const added = [];
        const gs = { isLoopModeActive: true, getPath: () => [], getCurrentRegion: () => 'desk_late', getLastRegionInPath: () => 'desk_late', startRegions: [], addCustomAction: (...a) => { added.push(a); return true; } };
        const r = performNode({ runtime: rt, gameState: () => gs, dispatcher: null }, 'desk_late');
        expect(r).toMatchObject({ ok: false, code: NOT_NOW.code, text: 'not now' });
        expect(added).toEqual([]);
        expect(rt.actNow('desk_late')).toMatchObject({ ok: false, completed: false, ...NOT_NOW });
        expect(rt.clock).toBe(0);
        expect(rt.gate(actEntry('desk_late'))).toEqual({ ok: false, reason: 'not now', code: NOT_NOW.code });
        expect(panel(rt, 'desk_late')).toMatchObject({ whyNot: 'not now', canAct: false });
    });

    it('already shut while unknown: "not now", never "too late"', () => {
        const rt = runtimeOf(ON);
        act(rt, 'quay'); act(rt, 'office'); // 11:00: desk_early (09:00–10:00) has shut
        expect(rt.whyNotAct('desk_early')).toEqual(NOT_NOW);
        expect(plan(rt, 'desk_early', { at: 'office' })).toMatchObject({ ok: false, code: NOT_NOW.code, text: 'not now' });
        expect(card(rt, 'desk_early').unmet.text).toBe('not now');
        expect(rt.gate(actEntry('desk_early')).reason).toBe('not now');
        // A window known from the start says it as today.
        const shown = runtimeOf(ON);
        act(shown, 'office'); act(shown, 'bell');
        expect(shown.whyNotAct('quay').text).toMatch(/^too late: after 10:00/);
    });

    it('a queue stopped at a hidden node says "not now"; the planner\'s lines name no hidden hour', () => {
        const rt = runtimeOf(ON);
        const queue = [actEntry('desk_late')];
        expect(rt.nodeStates({ queue }).stoppedAt).toEqual({ nodeId: 'desk_late', ...NOT_NOW });
        const hiddenWindows = rt.model.nodes.filter((n) => rt.hidden(n.id).window).map((n) => n.id);
        expect(hiddenWindows.sort()).toEqual(['desk_early', 'desk_late']);
        const planned = planLiveLoop({ model: rt.model, inventory: {}, startRegion: 'Menu', hiddenWindows, unit: 'h' });
        for (const l of planned.lines) {
            for (const n of ['desk_early', 'desk_late']) {
                const name = rt.node(n).name;
                if (l.includes(name)) expect(l.split(name).slice(1).join(' ').split(';')[0]).not.toMatch(/opens|too late/);
            }
        }
        for (const e of planned.path.filter((x) => x.actionName === WAIT_ACTION && hiddenWindows.includes(x.params.nodeId))) {
            expect(e.params.label).not.toMatch(SAYS_NO_HOUR);
        }
        expect(waitParamsOf(rt, 'desk_late', 3).label).toBe('Wait 3 h');
    });
});

describe('(iv) a wait queued by hand keeps the logic\'s plan playable', () => {
    it('a `wait` entry (Loops API) then the act: the gate lets it start, and it completes in its window', () => {
        const rt = runtimeOf(ON);
        expect(rt.hidden('desk_late').window).toBe(true);
        const waitEntry = { type: 'customAction', actionName: WAIT_ACTION, sourceRegion: 'desk_late', params: { nodeId: 'desk_late', units: 3 } };
        // The app's registry entry offers `wait` (its strict queue list), so the Loops queue takes the entry.
        expect(strictQueueRefusal(substrateRegistryEntry.loopSupport, WAIT_ACTION, { region: 'desk_late' })).toBeNull();
        wait(rt, 'desk_late', 3);
        expect(rt.clock).toBe(3);
        expect(rt.gate(actEntry('desk_late'))).toEqual({ ok: true });
        expect(rt.whyNotAct('desk_late')).toBeNull();
        const r = act(rt, 'desk_late');
        expect(r).toMatchObject({ ok: true, wait: 0 });
        expect(r.checkSent).toBe(rt.node('desk_late').location);
        // A click after the hand-queued wait (the queue's end is inside the window) plans the act with no wait.
        const fresh = runtimeOf(ON);
        const p = planPerform(fresh.model, { live: fresh.liveViewState(), costs: fresh.liveCosts(), at: 'desk_late',
            queue: [waitEntry], hidden: fresh.hiddenByIndex() }, 'desk_late');
        expect(p).toMatchObject({ ok: true, acts: 1, wait: 0 });
    });
});

describe('held → exactly today\'s behaviour, auto-wait included', () => {
    it('the click waits for the window, actNow pays the wait, the gate asks for a wait first', () => {
        const rt = runtimeOf(ON);
        hold(rt, 'desk_early', 'yard_no');
        const off = runtimeOf(OFF, { [PAPER('desk_early')]: 1, [PAPER('yard_no')]: 1 });
        for (const id of ['desk_late', 'desk_early', 'yard', 'quay', 'bell']) {
            expect(plan(rt, id), id).toEqual(plan(off, id));
            expect(rt.whyNotAct(id), id).toEqual(off.whyNotAct(id));
            expect(card(rt, id), id).toEqual(nodeCardModel({ payload: payloadOf(off, id), state: off.nodeStates().states[id], model: off.model }));
        }
        expect(plan(rt, 'desk_late')).toMatchObject({ ok: true, waits: [3], text: 'waits 3 (opens 12:00), then Speak to the clerk at the desk ×1' });
        expect(rt.gate(actEntry('desk_late')).reason).toBe('Speak to the clerk at the desk opens at 12:00: queue a wait first (3 h)');
        expect(waitParamsOf(rt, 'desk_late', 3).label).toBe('Wait 3 h (opens 12:00)');
        expect(rt.actNow('desk_late')).toMatchObject({ ok: true, completed: true, wait: 3 });
    });
});

describe('(v) the bot and the planner play by the logic: the same plans with the box and without', () => {
    // Every combination of the three papers that tell something, and an empty and a full inventory.
    const items = Object.keys(ON.action_nodes[P].boosts).filter((n) => ON.action_nodes[P].boosts[n].mana === 0);
    const inventories = [{}, Object.fromEntries(items.map((n) => [n, 1]))];
    for (const v of ['desk_early', 'yard_no', 'quay']) inventories.push({ [PAPER(v)]: 1 });
    // And the late desk as the only open check, its paper not held: the bot must wait for a hidden window.
    const locations = Object.values(ON.regions[P]).flatMap((r) => (r.locations ?? []).map((l) => l.name));
    const open = [GRAPH.nodes.desk_late.name, GRAPH.mystery.questions[GRAPH.mystery.goal].name];
    const onlyLateDesk = locations.filter((l) => !open.includes(l));
    const scenarios = [...inventories.map((inventory) => ({ inventory, checked: [] })), { inventory: {}, checked: onlyLateDesk }];
    const planOf = (rules, { inventory, checked }) => {
        const rt = runtimeOf(rules, inventory);
        const hiddenWindows = rt.model.nodes.filter((n) => rt.hidden(n.id).window).map((n) => n.id);
        const p = planLiveLoop({ model: rt.model, inventory, checkedLocations: checked, startRegion: 'Menu', unit: 'h', hiddenWindows });
        return {
            kind: p.kind, plan: p.plan, attempt: p.attempt, earns: p.earns, key: p.key,
            path: p.path.map((e) => ({ ...e, params: e.params ? { ...e.params, label: undefined } : undefined })),
            labels: p.path.map((e) => e.params?.label ?? null),
        };
    };
    it('planLiveLoop: kind, plan, attempt, earns and route are identical; only a hidden wait\'s label loses "(opens …)"', () => {
        let sawHiddenWait = false;
        for (const inv of scenarios) {
            const on = planOf(ON, inv);
            const off = planOf(OFF, inv);
            expect({ ...on, labels: undefined }, JSON.stringify(inv)).toEqual({ ...off, labels: undefined });
            on.labels.forEach((l, k) => {
                if (l !== off.labels[k]) {
                    sawHiddenWait = true;
                    expect(off.labels[k]).toBe(`${l} ${off.labels[k].slice(l.length + 1)}`);
                    expect(off.labels[k].slice(l.length)).toMatch(/^ \(opens \d{2}:\d{2}\)$/);
                }
            });
        }
        // The pin bites only if the bot waits for a hidden window in one of these plans: it does (the late desk alone).
        expect(sawHiddenWait).toBe(true);
    });
    it('the model the bot plans with is the same but for the display table', () => {
        const on = runtimeOf(ON).model;
        const off = runtimeOf(OFF).model;
        expect(off.told).toBeNull();
        expect(on.told).toBeInstanceOf(Map);
        const strip = (m) => JSON.stringify({ ...m, block: undefined, told: undefined, nodeIx: [...m.nodeIx], statIx: [...m.statIx], resIx: [...m.resIx], knowIx: [...m.knowIx] });
        expect(strip(on)).toBe(strip(off));
    });
});

describe('(vi) a world with no learnt box is drawn exactly as before (every committed preset whose case has none)', () => {
    // AN-REGIONS-2: The Last Tide is the first committed world whose case has a learnt box; a preset carries a box
    // exactly when its case's export has one, and every other is drawn as before.
    const all = committedActionPresets();
    const presets = all.filter((r) => caseBoxForGraph(read(r.graph)) === null);
    it('a committed preset carries a box exactly when its case\'s export has one; most have none', () => {
        expect(presets.length).toBeGreaterThan(0);
        for (const r of all) {
            const rules = read(r.out);
            const hasBox = caseBoxForGraph(read(r.graph)) !== null;
            if (hasBox) expect(rules.action_nodes[P].mystery?.box?.kind, r.out).toBe('learnt');
            else {
                expect(rules.action_nodes[P].mystery?.box, r.out).toBeUndefined();
                expect(toldOfBlock(rules.action_nodes[P]), r.out).toBeNull();
            }
            void caseLogicForGraph; void casePresentForGraph;
        }
    });
    it('every node: nothing hidden; states, card and panel the same as with no `hidden` at all', () => {
        for (const r of presets) {
            const rules = read(r.out);
            const rt = runtimeOf(rules);
            for (const id of rt.model.nodeIds) {
                expect(rt.hidden(id), `${r.out} ${id}`).toBe(SHOWN);
                // AN-REVEAL-1: the texts of a mystery name no paper not held (`toldModel`; the model itself elsewhere).
                const plain = nodeStates(rt.toldModel(), rt.liveViewState(), { costs: rt.liveCosts() })[id];
                expect(rt.nodeStates().states[id], `${r.out} ${id}`).toEqual(plain);
                const payload = rt.payloads[id];
                expect(nodeCardModel({ payload, state: plain, model: rt.model, hidden: rt.hidden(id) }))
                    .toEqual(nodeCardModel({ payload, state: plain, model: rt.model }));
            }
        }
    });
});

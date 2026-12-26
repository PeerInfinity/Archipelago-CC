/**
 * AN-3b: the click action `actionNodes.act` (perform ONCE) and the button's effect (`performNode`), over the COMMITTED
 * example preset through a real runtime, with a fake gameState / Loops queue / dispatcher.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import {
    ACT_CLICK_ID, PLAN_SOURCE_PREFIX, actClickActionDescriptor, performNode, planSourceFor, syncClickAction,
} from './nodeClickAction.js';
import {
    BUILT_IN_IDS, getClickAction, listClickActions, onClickActionsChanged, registerClickAction, runClickActions,
    resetClickActionsForTests, unregisterClickAction, ORDER,
} from '../regionView/clickActions.js';
import { isLoopModePlanningSource } from '../loops/loopModeExemptions.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(join(HERE, '../../presets/action_nodes_example/AP_1/AP_1_rules.json'), 'utf8'));
const P = '1';
const BLOCK = RULES.action_nodes[P];
const PAYLOADS = Object.fromEntries(Object.entries(RULES.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload]));
const fromStart = (p) => p.after.some((s) => s.length === 1 && s[0] === BLOCK.start);
const needsNothing = (p) => !Object.keys(p.requires.resources).length && !Object.keys(p.requires.stats).length;
const REPEATABLE = Object.values(PAYLOADS).find((p) => fromStart(p) && p.limit > 1 && needsNothing(p));
const NEEDY = Object.values(PAYLOADS).find((p) => fromStart(p) && Object.keys(p.requires.resources).length);
const MENU = 'Menu';

/** A gameState with a path, a pool and Loop mode; addCustomAction appends like the real one. */
function fakeGameState({ loopMode }) {
    const g = {
        isLoopModeActive: loopMode, startRegions: [MENU], currentRegion: MENU, mana: BLOCK.loop.mana, path: [],
        getCurrentRegion: () => g.currentRegion, getPath: () => g.path, getCurrentMana: () => g.mana,
        setPerItemManaTable: () => {},
        addCustomAction: (actionName, params) => { g.path.push({ type: 'customAction', actionName, params, sourceRegion: params.regionName }); return true; },
    };
    return g;
}
/** A dispatcher whose user:regionMove does what gameState's handler does: the path (planning), the region. */
function fakeDispatcher(g) {
    const sent = [];
    return {
        sent,
        publish(event, data) {
            sent.push({ event, data });
            if (event !== 'user:regionMove') return;
            if (!g.isLoopModeActive || isLoopModePlanningSource(data.source)) {
                g.path.push({ type: 'regionMove', sourceRegion: data.sourceRegion, destinationRegion: data.targetRegion, exitUsed: data.exitName });
            }
            g.currentRegion = data.targetRegion;
        },
    };
}

let g, rt, dispatcher, deps, ledger;
function setUp(loopMode) {
    g = fakeGameState({ loopMode });
    ledger = new ResourceLedger();
    rt = new ActionNodesRuntime({
        ledger: () => ledger, publish: () => {}, dispatch: () => {}, gameState: () => g,
        chargeMana: ({ amount }) => { g.mana -= amount; return { depleted: g.mana <= 0 }; },
        gainMana: ({ amount }) => { g.mana += amount; },
        fireReset: () => {},
    });
    expect(rt.loadWorld(RULES, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    dispatcher = fakeDispatcher(g);
    // The queue: the path's entries (completed: none, the queue is planned).
    deps = { runtime: rt, gameState: () => g, loopState: () => ({ getActionQueue: () => g.path }), dispatcher };
}
const acts = () => g.path.filter((e) => e.type === 'customAction');
const moves = () => g.path.filter((e) => e.type === 'regionMove').map((e) => [e.sourceRegion, e.destinationRegion]);

afterEach(() => resetClickActionsForTests());

describe('⛓ IN Loop mode it QUEUES: the step into the world, then the act(s)', () => {
    beforeEach(() => setUp(true));

    it('perform once from the loop start: Menu → start, ONE act, under actionNodes-plan-<panel>', () => {
        const r = performNode(deps, REPEATABLE.node_id, { panelId: 'regionGraph' });
        expect(r.ok, r.text).toBe(true);
        expect(r.queued).toBe(1);
        expect(moves()).toEqual([[MENU, BLOCK.start]]);
        expect(acts()[0].sourceRegion).toBe(REPEATABLE.node_id);
        expect(acts()).toHaveLength(1);
        expect(acts()[0].params).toMatchObject({ nodeId: REPEATABLE.node_id, label: REPEATABLE.name });
        for (const { data } of dispatcher.sent) expect(data.source).toBe(planSourceFor('regionGraph'));
        expect(rt.counts[rt.nodeIndex(REPEATABLE.node_id)]).toBe(0); // nothing performed: queued only
    });

    it('a second click: no hops (the queue ends there), one more act; a third: refused, done by name', () => {
        performNode(deps, REPEATABLE.node_id);
        const n = moves().length;
        for (let k = 1; k < REPEATABLE.limit; k++) expect(performNode(deps, REPEATABLE.node_id).ok).toBe(true);
        expect(moves()).toHaveLength(n);
        expect(acts()).toHaveLength(REPEATABLE.limit);
        const r = performNode(deps, REPEATABLE.node_id);
        expect(r.ok).toBe(false);
        expect(r.code).toBe('done');
        expect(acts()).toHaveLength(REPEATABLE.limit);
    });

    it('perform all remaining: the route, then limit − count acts', () => {
        const r = performNode(deps, REPEATABLE.node_id, { times: 'remaining', panelId: 'nodeCard' });
        expect(r.queued).toBe(REPEATABLE.limit);
        expect(acts()).toHaveLength(REPEATABLE.limit);
    });

    it('a blocked node: refused by name, nothing queued or sent', () => {
        const r = performNode(deps, NEEDY.node_id);
        expect(r.ok).toBe(false);
        expect(r.code).toBe('blocked');
        expect(r.text).toContain(NEEDY.name);
        expect(g.path).toEqual([]);
        expect(dispatcher.sent).toEqual([]);
    });
});

describe('⛓ OUTSIDE Loop mode it does what the queue would do, AT ONCE', () => {
    beforeEach(() => setUp(false));

    it('perform once: the step into the world, then one performance charged to the pool', () => {
        const mana0 = g.mana;
        const r = performNode(deps, REPEATABLE.node_id);
        expect(r.ok, r.text).toBe(true);
        expect(r.performed).toBe(1);
        expect(g.currentRegion).toBe(BLOCK.start); // no step to the node
        expect(rt.counts[rt.nodeIndex(REPEATABLE.node_id)]).toBe(1);
        expect(g.mana).toBe(mana0 - REPEATABLE.time);
        expect(acts()).toEqual([]); // no queue entries
    });

    it('perform all remaining, capped by mana: as many as the pool finishes, and says so', () => {
        g.mana = REPEATABLE.time * (REPEATABLE.limit - 1) + 1;
        const r = performNode(deps, REPEATABLE.node_id, { times: 'remaining' });
        expect(r.ok).toBe(true);
        expect(r.performed).toBe(REPEATABLE.limit - 1);
        expect(r.capped.by).toBe('mana');
        expect(rt.counts[rt.nodeIndex(REPEATABLE.node_id)]).toBe(REPEATABLE.limit - 1);
    });
});

describe('⛓ the click action: shown only while an ActionNodes world is loaded', () => {
    beforeEach(() => setUp(true));

    const ids = (panelId) => listClickActions('region', panelId).map((x) => x.id);
    const NEW_PLAYER = { enabled: true, region: { [BUILT_IN_IDS.route]: { from: 'pathEnd' } }, location: {} };
    const click = (regionName, settings = NEW_PLAYER, panelId = 'regionGraph') =>
        runClickActions(panelId, 'region', { regionName }, settings, { dispatcher }).results.map((x) => [x.id, x.result.ok]);
    /** The built-in route, replaced by a marker: which action a click ran is what these rows ask. */
    const markRoute = () => {
        const route = getClickAction(BUILT_IN_IDS.route);
        unregisterClickAction(BUILT_IN_IDS.route);
        registerClickAction({ ...route, run: () => ({ ok: true }) });
    };

    it('registered once; shown on load, gone from the strip on unload; each change tells the strips', () => {
        let told = 0;
        const off = onClickActionsChanged(() => { told += 1; });
        rt.unload();
        syncClickAction(deps);
        expect(getClickAction(ACT_CLICK_ID)).toMatchObject({ owner: 'actionNodes', target: 'region', kind: 'toggle', order: ORDER.panel });
        expect(ids('regionGraph')).not.toContain(ACT_CLICK_ID);
        expect(rt.loadWorld(RULES, P)).toBe(true);
        syncClickAction(deps);
        expect(ids('regionGraph').at(-1)).toBe(ACT_CLICK_ID); // after path and checks
        expect(told).toBe(2);
        off();
    });

    it('a new player: on in the Region Graph, instead of the route; off in the Region Map', () => {
        syncClickAction(deps);
        markRoute();
        expect(click(REPEATABLE.node_id)).toEqual([[ACT_CLICK_ID, true]]);
        expect(acts()).toHaveLength(1);
        expect(dispatcher.sent.every(({ data }) => data.source === `${PLAN_SOURCE_PREFIX}-regionGraph`)).toBe(true);
        expect(click(REPEATABLE.node_id, NEW_PLAYER, 'regionMap')).toEqual([[BUILT_IN_IDS.route, true]]);
        expect(acts()).toHaveLength(1);
    });

    it('a player\'s own choice stands: "off" in the Graph stays off (the route runs), "on" in the Map stays on', () => {
        syncClickAction(deps);
        markRoute();
        const with_ = (v) => ({ ...NEW_PLAYER, region: { ...NEW_PLAYER.region, [ACT_CLICK_ID]: v } });
        expect(click(REPEATABLE.node_id, with_(false))).toEqual([[BUILT_IN_IDS.route, true]]);
        expect(acts()).toEqual([]);
        expect(click(REPEATABLE.node_id, with_(true), 'regionMap')).toEqual([[ACT_CLICK_ID, true]]);
        expect(acts()).toHaveLength(1);
    });

    // ⚖ the maintainer 2026-12-26 (65a1d37d): the panel clicked in says why a card's action was not done.
    it('a refused click carries its reason for the clicked panel; the start\'s card its own sentence; a done one none', () => {
        syncClickAction(deps);
        markRoute();
        const said = (regionName) => runClickActions('regionGraph', 'region', { regionName }, NEW_PLAYER, { dispatcher }).results.map((x) => x.refusal ?? null);
        const refused = performNode({ ...deps, dispatcher: fakeDispatcher(fakeGameState({ loopMode: true })) }, NEEDY.node_id);
        expect(said(NEEDY.node_id)).toEqual([refused.text]);
        expect(refused.text).toContain(NEEDY.name);
        expect(said(BLOCK.start)).toEqual(['Loops start here: this card has no action.']);
        expect(said(REPEATABLE.node_id)).toEqual([null]);
    });

    it('no sentence where a dialog already answered, or for a name that is no node', () => {
        const { refusalText } = actClickActionDescriptor(deps);
        expect([refusalText({ ok: false, code: 'blocked', text: 'x', dialog: true }), refusalText({ ok: false, code: 'unknown-node', text: 'x' }), refusalText(undefined)])
            .toEqual([null, null, null]);
    });

    it('a refused click leaves nothing in the queue, though "extend path" is on', () => {
        syncClickAction(deps);
        markRoute();
        expect(click(NEEDY.node_id)).toEqual([[ACT_CLICK_ID, false]]);
        expect(g.path).toEqual([]);
        expect(dispatcher.sent).toEqual([]);
    });

    it('a region that is no node (Menu, a maze room beside the world): the route, as today, or nothing when that is off', () => {
        syncClickAction(deps);
        markRoute();
        for (const region of [MENU, 'maze_room_3']) {
            expect(click(region), region).toEqual([[BUILT_IN_IDS.route, true]]);
            expect(click(region, { enabled: true, region: { [BUILT_IN_IDS.route]: false }, location: {} }), region).toEqual([]);
        }
        expect(acts()).toEqual([]);
    });

    it('the descriptor is a toggle labelled for the strip', () => {
        const d = actClickActionDescriptor(deps);
        expect(d.summary).toBe('perform once');
        expect(d.kind).toBe('toggle');
    });
});

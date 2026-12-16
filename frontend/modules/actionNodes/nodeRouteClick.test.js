/**
 * AN-EXITS-1: the click on a node in another region (⚖ the maintainer 2026-12-11: "Visible, clickable, and clicking it searches
 * for a path there, reports the cost of the path, and asks the player if they accept it"; the dialog "As described").
 * Driven through the module (`performNode` with the dialog answered by `deps.askRoute`) over the compiled regions toy
 * (`fixtures/regions-toy.json`: the town, the quay 1 away, the yard), a real runtime and a fake gameState / queue /
 * dispatcher. Nothing is queued or charged before Accept; Accept in Loop mode queues each move as an `act` on its exit
 * node and then the action; outside Loop mode it performs each move, then the action.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { performNode, lastPerformResult } from './nodeClickAction.js';
import { lastRouteDialog, showRouteDialog, ROUTE_DIALOG_KINDS } from './routeDialog.js';
import { ROUTE_ACCEPT, ROUTE_CANCEL, ROUTE_OK } from './regionWords.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { isLoopModePlanningSource } from '../loops/loopModeExemptions.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { ACT_ACTION } from '../shared/procgen/loopCustomActions.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOY = JSON.parse(readFileSync(join(HERE, 'fixtures/regions-toy.json'), 'utf8'));
const P = '1';
const MENU = 'Menu';
const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeGameState({ loopMode, mana }) {
    const g = {
        isLoopModeActive: loopMode, startRegions: [MENU], currentRegion: MENU, mana, path: [],
        getCurrentRegion: () => g.currentRegion, getPath: () => g.path, getCurrentMana: () => g.mana,
        setPerItemManaTable: () => {},
        addCustomAction: (actionName, params) => { g.path.push({ type: 'customAction', actionName, params, sourceRegion: params.regionName }); return true; },
    };
    return g;
}
function fakeDispatcher(g) {
    return {
        publish(event, data) {
            if (event !== 'user:regionMove') return;
            if (!g.isLoopModeActive || isLoopModePlanningSource(data.source)) {
                g.path.push({ type: 'regionMove', sourceRegion: data.sourceRegion, destinationRegion: data.targetRegion, exitUsed: data.exitName });
            }
            g.currentRegion = data.targetRegion;
        },
    };
}

function setUp({ loopMode, mana = 7, graph = TOY, answer = ROUTE_ACCEPT }) {
    const g = fakeGameState({ loopMode, mana });
    const ledger = new ResourceLedger();
    const charged = [];
    const rt = new ActionNodesRuntime({
        ledger: () => ledger, publish: () => {}, dispatch: () => {}, gameState: () => g,
        chargeMana: ({ amount, regionId }) => { g.mana -= amount; charged.push([regionId, amount]); return { depleted: g.mana <= 0 }; },
        gainMana: ({ amount }) => { g.mana += amount; }, xpAdjustedCost: (base) => base, fireReset: () => {},
    });
    expect(rt.loadWorld(compileActionGraph(graph).rules, P)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    const asked = [];
    const deps = {
        runtime: rt, gameState: () => g, loopState: () => ({ getActionQueue: () => g.path }), dispatcher: fakeDispatcher(g),
        askRoute: (dialog) => { asked.push(dialog); return Promise.resolve(answer); },
    };
    return { g, rt, deps, asked, charged };
}
const customOf = (g) => g.path.filter((e) => e.type === 'customAction').map((e) => [e.actionName, e.params.exit ?? e.params.nodeId]);

describe('in Loop mode: asked first, then each move queued as its own act, then the action', () => {
    let s;
    beforeEach(() => { s = setUp({ loopMode: true }); });

    it('the click asks with the route\'s lines, and queues nothing before the answer', async () => {
        const r = performNode(s.deps, 'notice', { panelId: 'regionGraph' });
        expect([r.ok, r.code]).toEqual([false, 'route-asked']);
        expect(s.asked).toEqual([{
            kind: ROUTE_DIALOG_KINDS.ROUTE, total: 2, buttons: [ROUTE_ACCEPT, ROUTE_CANCEL],
            lines: ['The quay is not where you are.', 'Go to the quay: 30 min', 'Read the Notice on the Quay: 30 min', 'Total: 1 h'],
        }]);
        expect(s.g.path).toEqual([]);
        await flush();
        expect(customOf(s.g)).toEqual([[ACT_ACTION, 'go_town_quay'], [ACT_ACTION, 'notice']]);
        const move = s.g.path.find((e) => e.params?.exit === 'go_town_quay');
        expect(move).toMatchObject({ sourceRegion: 'go_town_quay', params: { label: 'Go to the quay', regionName: 'go_town_quay' } });
        // the free hops: to the exit node (through the start), then on to the node
        expect(s.g.path.filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion)).toEqual(['square', 'go_town_quay', 'square', 'notice']);
        expect(lastPerformResult()).toMatchObject({ ok: true, queued: 1, moved: 1 });
        // the queue, run by the gate: every entry starts
        for (const e of s.g.path.filter((x) => x.type === 'customAction')) {
            expect(s.rt.gate(e)).toEqual({ ok: true });
            s.rt.onActionCompleted({ actionName: e.actionName, regionName: e.sourceRegion, params: e.params });
        }
        expect([s.rt.clock, s.rt.placeLine().region]).toEqual([2, 'the quay']);
    });
    it('Cancel: nothing queued, nothing charged', async () => {
        s = setUp({ loopMode: true, answer: ROUTE_CANCEL });
        performNode(s.deps, 'notice');
        await flush();
        expect(s.g.path).toEqual([]);
        expect(lastPerformResult()).toMatchObject({ ok: false, code: 'route-cancelled' });
    });
    it('a node where the loop stands asks nothing', () => {
        const r = performNode(s.deps, 'letter');
        expect(r.ok).toBe(true);
        expect(s.asked).toEqual([]);
        expect(customOf(s.g)).toEqual([[ACT_ACTION, 'letter']]);
    });
    it('a click on an exit node elsewhere: the path to where it leaves, then that exit', async () => {
        const r = performNode(s.deps, 'go_quay_yard');
        expect(r.code).toBe('route-asked');
        expect(s.asked[0].lines).toEqual(['The quay is not where you are.', 'Go to the quay: 30 min', 'Go to the yard: 1 h', 'Total: 1 h 30 min']);
        await flush();
        expect(customOf(s.g)).toEqual([[ACT_ACTION, 'go_town_quay'], [ACT_ACTION, 'go_quay_yard']]);
    });
    it('a click on an exit node that leaves from here asks nothing: one move, queued', () => {
        const r = performNode(s.deps, 'go_town_quay');
        expect(r.ok).toBe(true);
        expect(s.asked).toEqual([]);
        expect(customOf(s.g)).toEqual([[ACT_ACTION, 'go_town_quay']]);
    });
});

describe('outside Loop mode: Accept performs each move, then the action', () => {
    it('the pool pays the move and the act apart; the player stands in the quay after', async () => {
        const s = setUp({ loopMode: false });
        performNode(s.deps, 'notice');
        expect(s.charged).toEqual([]);
        await flush();
        expect(s.charged).toEqual([['go_town_quay', 1], ['notice', 1]]);
        expect([s.rt.clock, s.rt.placeLine().region]).toEqual([2, 'the quay']);
        expect(lastPerformResult()).toMatchObject({ ok: true, performed: 1, moved: 1 });
    });
});

describe('no way, and a route the pool cannot cover: [OK], nothing changes', () => {
    it('"There is no open way to the town yet."', async () => {
        const g = JSON.parse(JSON.stringify(TOY));
        g.travel.exits = g.travel.exits.filter((x) => x.to !== 'town');
        const s = setUp({ loopMode: true, graph: g, answer: ROUTE_OK });
        performNode(s.deps, 'go_town_quay');
        await flush();
        s.rt.onActionCompleted({ actionName: ACT_ACTION, regionName: 'go_town_quay', params: { exit: 'go_town_quay' } });
        s.g.path.length = 0;
        s.asked.length = 0;
        const r = performNode(s.deps, 'letter');
        expect([r.ok, r.code]).toEqual([false, 'no-way']);
        expect(s.asked).toEqual([{ kind: ROUTE_DIALOG_KINDS.NO_WAY, lines: ['There is no open way to the town yet.'], buttons: [ROUTE_OK] }]);
        await flush();
        expect(s.g.path).toEqual([]);
    });
    it('short of the whole route: the lines, the total, the refusal, [OK]', async () => {
        const s = setUp({ loopMode: false, mana: 1.5, answer: ROUTE_OK });
        s.rt.liveState = ((orig) => () => ({ ...orig.call(s.rt), mana: 1.5 }))(s.rt.liveState);
        const r = performNode(s.deps, 'notice');
        expect(r.ok).toBe(false);
        expect(s.asked[0].kind).toBe(ROUTE_DIALOG_KINDS.SHORT);
        expect(s.asked[0].buttons).toEqual([ROUTE_OK]);
        expect(s.asked[0].lines.slice(0, 4)).toEqual(['The quay is not where you are.', 'Go to the quay: 30 min', 'Read the Notice on the Quay: 30 min', 'Total: 1 h']);
        await flush();
        expect(s.charged).toEqual([]);
    });
});

describe('the dialog on screen: one at a time, answered by its buttons', () => {
    it('lastRouteDialog() is the open one; choose() answers it; a new one answers the old with its last button', async () => {
        const first = showRouteDialog({ kind: 'route', lines: ['a'], buttons: [ROUTE_ACCEPT, ROUTE_CANCEL] }, { doc: null });
        expect(lastRouteDialog().lines).toEqual(['a']);
        const second = showRouteDialog({ kind: 'no-way', lines: ['b'], buttons: [ROUTE_OK] }, { doc: null });
        expect(await first).toBe(ROUTE_CANCEL);
        lastRouteDialog().choose(ROUTE_OK);
        expect(await second).toBe(ROUTE_OK);
        expect(lastRouteDialog()).toBeNull();
    });
});

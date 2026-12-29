/**
 * A node is a subregion (⚖ the maintainer 2026-12-23, 94a2d9ae, 25ae679d): every committed Action Nodes world, read through the
 * app's own registry entry. One block of the Loops queue per region that holds nodes; each action keeps its own price and
 * its own level; a move out of the region ends the block. The rule itself is `loops/levelBlocks.js`, for any substrate.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { substrateRegistryEntry } from './actionNodesLibrary.js';
import { planLiveLoop } from './actionLoopBot.js';
import { performNode } from './nodeClickAction.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { resolveQueueBlocks } from '../loops/blockIdentity.js';
import { CostDataManager } from '../loops/costDataManager.js';
import { levelBlocksOf, NO_LEVELS } from '../loops/levelBlocks.js';
import { LoopState } from '../loops/loopState.js';
import { CostPlanner } from '../loopsCostDebugger/costPlanner.js';
import { documentStateManager } from '../loopsCostDebugger/documentStateManager.js';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));
const P = '1';
const registry = { get: (id) => (id === substrateRegistryEntry.id ? substrateRegistryEntry : null) };
const levelsOf = (rules) => levelBlocksOf({ rules, playerId: P, registry });
const WORLDS = committedActionPresets().map((r) => [r.graph.split('/').pop().replace('.json', ''), read(r.graph), read(r.out)]);
const world = (id) => WORLDS.find(([name]) => name === id);
const act = (id) => ({ type: 'customAction', actionName: 'act', sourceRegion: id, params: { nodeId: id }, instanceNumber: 1 });
const go = (id) => ({ type: 'customAction', actionName: 'act', sourceRegion: id, params: { exit: id }, instanceNumber: 1 });
const keysOf = (queue, levels) => resolveQueueBlocks(queue, levels, null).visits.map((v) => `${v.key}[${v.actions.length}]`);

describe.each(WORLDS)('%s', (_id, graph, rules) => {
    const levels = levelsOf(rules);
    const actions = [...Object.keys(graph.nodes).filter((n) => graph.nodes[n].kind !== 'start'),
        ...(graph.travel.exits ?? []).map((x) => `go_${x.from}_${x.to}`)];

    it('one block per region that holds nodes, under its name; Menu, the case and the start are not swallowed', () => {
        expect([...levels.groups.keys()].sort()).toEqual(Object.values(graph.regions).map((r) => r.name).sort());
        const inBlocks = [...levels.groups.values()].flat();
        for (const id of actions) expect(inBlocks, id).toContain(id);
        for (const name of Object.keys(rules.regions[P])) if (!graph.nodes[name] && !name.startsWith('go_')) expect(levels.keyOf(name)).toBe(name);
        expect(levels.keyOf('Menu')).toBe('Menu');
    });

    it('each action keeps its own price and its own level', () => {
        const authored = new CostDataManager();
        authored.setCostData(rules.loop_costs[P]);
        const costs = new CostDataManager();
        costs.setCostData(rules.loop_costs[P]);
        const ls = new LoopState();
        ls._setLevels(levels);
        ls.setCostDataManager(costs);
        const gs = new GameState({ publish: () => {} });
        gs.setXpKeyOf(levels.poolKeyOf);
        for (const id of actions) expect(costs.getRegionCost(id), id).toBe(authored.getRegionCost(id));
        const [a, b] = actions;
        gs.addRegionXP(a, 60);
        expect([...gs.regionXP.keys()]).toEqual([a]);
        expect(gs.getRegionXP(b).xp).toBe(0);
        expect(ls.getBlockXP(levels.keyOf(a))).toBeNull(); // the block has no level of its own to show
        expect(ls.getBlockXP('Menu')).not.toBeNull();
    });

    it('Generate Costs writes what it writes with a block per action: no action loses its price', async () => {
        const sm = await documentStateManager(rules, P);
        const generated = (withLevels) => {
            const planner = new CostPlanner({ stateManager: { ...sm, levels: withLevels }, eventBus: null });
            planner.useStateManager({ ...sm, levels: withLevels }, { playerId: P });
            planner.loadSphereLog(rules.sphere_log);
            planner.planAll();
            return planner.getCostData({ authoredBlock: rules.loop_costs[P] });
        };
        const now = generated(levels);
        for (const id of actions) expect(now.regions[id], id).toEqual(rules.loop_costs[P].regions[id]);
        const { generatedAt: _a, ...block } = now;
        const { generatedAt: _b, ...unfolded } = generated(NO_LEVELS);
        expect(block).toEqual(unfolded);
    });
});

describe('the blocks of a queue', () => {
    const planned = (rules) => {
        const rt = new ActionNodesRuntime({ ledger: () => new ResourceLedger(), publish: () => {}, dispatch: () => {} });
        rt.loadWorld(rules, P);
        return planLiveLoop({ model: rt.model, startRegion: 'Menu', unit: rt.poolUnit() }).path;
    };

    it('Omsi Town: the bot\'s whole loop is one Beginnersville block', () => {
        const [, , rules] = world('omsi-first-town');
        const path = planned(rules);
        expect(keysOf(path, levelsOf(rules))).toEqual(['Menu#1[1]', `Beginnersville#1[${path.length - 1}]`]);
    });

    it('The Last Tide: a way out ends the block, and belongs to it; back again is a second one', () => {
        const [, graph, rules] = world('last-tide');
        const levels = levelsOf(rules);
        const at = (region) => Object.keys(graph.nodes).find((n) => graph.nodes[n].region === region && graph.nodes[n].kind !== 'start');
        const queue = [act(at('quay')), go('go_quay_town'), act(at('town')), go('go_town_quay'), act(at('quay'))];
        expect(keysOf(queue, levels)).toEqual(['the quay#1[2]', 'the upper town#1[2]', 'the quay#2[1]']);
        expect(keysOf([go('go_quay_town'), go('go_town_quay'), go('go_quay_town')], levels))
            .toEqual(['the quay#1[1]', 'the upper town#1[1]', 'the quay#2[1]']);
    });

    it('a queue that ends inside a block asks nothing of Action Nodes: it saves no visit of its own and replays none', () => {
        expect(substrateRegistryEntry.closeVisitHere).toBeUndefined();
        expect(substrateRegistryEntry.takeLastRecording).toBeUndefined();
        expect(substrateRegistryEntry.getPlaybackController?.()?.replayActions).toBeUndefined();
    });

    it('two acts in two parts, with no move between, are one block', () => {
        const [, graph, rules] = world('omsi-first-town');
        const [a, b] = Object.keys(graph.nodes).filter((n) => graph.nodes[n].kind !== 'start');
        expect(keysOf([act(a), act(b), act(a)], levelsOf(rules))).toEqual(['Beginnersville#1[3]']);
    });
});

describe('a queue begins with any action of the place the loop starts in', () => {
    const HARBOUR = read('frontend/modules/actionNodes/fixtures/harbour-morning.json');
    const worlds = [...WORLDS, ['a world without regions', HARBOUR, compileActionGraph(HARBOUR).rules]];
    const loaded = (rules, gs = null) => {
        const rt = new ActionNodesRuntime({ ledger: () => new ResourceLedger(), publish: () => {}, dispatch: () => {}, gameState: () => gs });
        expect(rt.loadWorld(rules, P)).toBe(true);
        rt.onSnapshot({ inventory: {}, checkedLocations: [] });
        return rt;
    };

    it.each(worlds)('%s: the start is one place with the actions of its region, and with no other\'s', (_id, graph, rules) => {
        const rt = loaded(rules);
        const [start, here] = [graph.start ?? Object.keys(graph.nodes).find((n) => graph.nodes[n].kind === 'start'), graph.travel?.start];
        for (const [id, n] of Object.entries(graph.nodes)) {
            if (id !== start) expect(rt.samePlace(start, id), id).toBe(!graph.regions || !n.region || n.region === here);
        }
        for (const x of graph.travel?.exits ?? []) expect(rt.samePlace(start, `go_${x.from}_${x.to}`)).toBe(x.from === here);
        expect([rt.samePlace(start, 'Menu'), rt.samePlace('Menu', start)]).toEqual([false, false]);
    });

    /** A real path under the real rule: the loop starts on the start node (Menu skipped), or in `loopStart`. */
    const atStart = (rules, loopStart = null) => {
        const gs = new GameState({ publish: () => {} });
        const rt = loaded(rules, gs);
        const start = rt.model.nodes[rt.model.startIndex].id;
        const ls = new LoopState();
        ls._resolveLoopStartRegion = () => loopStart ?? start;
        ls._lookupSubstrateId = (r) => (rt.samePlace(r, r) ? substrateRegistryEntry.id : 'maze');
        const support = { ...substrateRegistryEntry.loopSupport, samePlace: (x, y) => rt.samePlace(x, y) };
        vi.spyOn(substrateRegistry, 'get').mockImplementation((id) => (id === substrateRegistryEntry.id ? { loopSupport: support } : { loopSupport: {} }));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        gs.setStartRegions(['Menu']);
        gs.setCurrentRegion(start);
        gs.setLoopModeActive(true);
        gs.setQueueStartRule({ start: () => loopStart ?? start, allows: (kind, r) => ls.actsFromLoopStart(kind, r) });
        const deps = { runtime: rt, gameState: () => gs, loopState: () => ({ getActionQueue: () => gs.getPath() }), dispatcher: { publish: () => { throw new Error('a move'); } } };
        const node = rt.model.nodes.find((n) => n.id !== start && rt.samePlace(start, n.id) && !rt.whyNotAct(n.id) && rt.waitBefore(n.id) === 0);
        return { gs, rt, start, node, deps };
    };
    afterEach(() => vi.restoreAllMocks());

    it.each(worlds)('%s: where the loop starts on the start node, a click on an empty queue queues its act alone', (_id, _graph, rules) => {
        const { gs, node, deps } = atStart(rules);
        expect(performNode(deps, node.id)).toMatchObject({ ok: true, queued: 1 });
        expect(gs.getPath().map((e) => [e.type, e.sourceRegion])).toEqual([['customAction', node.id]]);
        gs.clearPath();
        expect(performNode(deps, node.id)).toMatchObject({ ok: true, queued: 1 });
    });

    it.each(worlds)('%s: a move out of another node, and any action where the loop starts in another game\'s room, are refused', (_id, _graph, rules) => {
        const { gs, start, node } = atStart(rules);
        expect(gs.updatePath(start, 'back', node.id)).toBe(false);
        expect(gs.getPath()).toEqual([]);
        const mixed = atStart(rules, 'a maze room');
        expect(mixed.gs.addCustomAction('act', { nodeId: node.id, regionName: node.id })).toBe(false);
        expect(mixed.gs.getPath()).toEqual([]);
    });

    it('the registry entry answers from the loaded world; with none loaded nothing is one place', () => {
        const spy = vi.spyOn(ActionNodesRuntime.prototype, 'samePlace');
        expect(substrateRegistryEntry.loopSupport.samePlace('a', 'b')).toBe(false);
        expect(spy).toHaveBeenCalledWith('a', 'b');
    });

    it('The Last Tide: an action of another region does not begin a queue; the way there does', () => {
        const [, graph, rules] = world('last-tide');
        const { gs } = atStart(rules);
        const far = Object.keys(graph.nodes).find((n) => graph.nodes[n].region && graph.nodes[n].region !== graph.travel.start);
        const way = graph.travel.exits.find((x) => x.from === graph.travel.start);
        const id = `go_${way.from}_${way.to}`;
        expect(gs.addCustomAction('act', { nodeId: far, regionName: far })).toBe(false);
        expect(gs.addCustomAction('act', { exit: id, regionName: id })).not.toBe(false);
        expect(gs.getPath().map((e) => e.sourceRegion)).toEqual([id]);
    });
});

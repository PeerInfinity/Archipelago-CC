/**
 * A node is a subregion (⚖ the maintainer 2026-12-23, 94a2d9ae, 25ae679d): every committed Action Nodes world, read through the
 * app's own registry entry. One block of the Loops queue per region that holds nodes; each action keeps its own price and
 * its own level; a move out of the region ends the block. The rule itself is `loops/levelBlocks.js`, for any substrate.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { substrateRegistryEntry } from './actionNodesLibrary.js';
import { planLiveLoop } from './actionLoopBot.js';
import { resolveQueueBlocks } from '../loops/blockIdentity.js';
import { CostDataManager } from '../loops/costDataManager.js';
import { levelBlocksOf, NO_LEVELS } from '../loops/levelBlocks.js';
import { LoopState } from '../loops/loopState.js';
import { CostPlanner } from '../loopsCostDebugger/costPlanner.js';
import { documentStateManager } from '../loopsCostDebugger/documentStateManager.js';
import { GameState } from '../gameState/state.js';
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
const keysOf = (queue, levels) => resolveQueueBlocks(queue, levels).visits.map((v) => `${v.key}[${v.actions.length}]`);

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

    it('two acts in two parts, with no move between, are one block', () => {
        const [, graph, rules] = world('omsi-first-town');
        const [a, b] = Object.keys(graph.nodes).filter((n) => graph.nodes[n].kind !== 'start');
        expect(keysOf([act(a), act(b), act(a)], levelsOf(rules))).toEqual(['Beginnersville#1[3]']);
    });
});

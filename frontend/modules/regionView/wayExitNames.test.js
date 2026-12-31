/**
 * In Loop mode a way whose step names no exit is no way (`planWay`), so no world may lose one by that: over committed worlds, an Action
 * Nodes one among them, with the real PathFinder, every rule open, exits assumed two-way or not.
 *
 * Mutant (red): the exit of an assumed way back left without a name.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PathFinder } from '../shared/pathfinder.js';
import { addToPath } from './regionActions.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../presets/${name}/AP_1/AP_1_rules.json`, import.meta.url)));

describe.each(['seedling_playthrough_maze', 'action_nodes_closing_film'])('%s', (name) => {
    const own = read(name).regions['1'], names = Object.keys(own);
    const regions = new Map(names.map((n) => [n, { ...own[n], exits: (own[n].exits ?? []).map((e) => ({ ...e, access_rule: null })) }]));
    const snapshot = { regionReachability: Object.fromEntries(names.map((n) => [n, 'reachable'])), inventory: {} };
    it.each([false, true])('exits assumed two-way: %s — every way there is goes into the Loops queue, each step by a named exit', (assumeBidirectional) => {
        const stateManager = { getStaticData: () => ({ regions }), getLatestStateSnapshot: () => snapshot, getEffectiveBidirectionalSetting: () => ({ assumeBidirectional }) };
        const pathFinder = new PathFinder(stateManager), map = pathFinder.buildAccessibilityMap(stateManager.getStaticData(), snapshot, {});
        // building the map is most of a click's time here, and it is the same for all of them
        pathFinder.buildAccessibilityMap = () => map;
        const lost = [], unnamed = [];
        let ways = 0;
        for (const from of [names[0], names[names.length >> 1], names.at(-1)]) for (const to of names) {
            if (from === to || !pathFinder.findPath(from, to)?.length) continue;
            ways += 1;
            const moves = [];
            const gameState = { isLoopModeActive: true, getPath: () => [], getLastRegionInPath: () => from, getCurrentRegion: () => from,
                updatePath: (region, exitName, source) => moves.push({ region, exitName, source }) };
            const r = addToPath({ gameState, pathFinder, stateManager }, to, { source: 'test' });
            if (!r.ok || moves.at(-1)?.region !== to) lost.push(`${from} > ${to}`);
            unnamed.push(...moves.filter((m) => !m.exitName));
        }
        expect(ways).toBeGreaterThan(0);
        expect([lost, unnamed]).toEqual([[], []]);
    }, 60000);
});

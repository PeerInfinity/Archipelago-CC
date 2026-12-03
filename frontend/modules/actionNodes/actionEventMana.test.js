/**
 * AN-REC-3 (an AN-MYST-3 defect fixed): every item of a compiled ActionNodes world but the goal item has a `boosts`
 * row, and an EVENT item's row gives nothing (mana 0). Without one, the runtime's per-item mana table gave the event
 * `mana_per_item_default` (10): each `Solved:` stretched every later loop's day by ten units (The Noon Bell, in-app:
 * the pool went 4 → 14 → 24, and a visit was made after the typed day had ended).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileActionGraph } from './actionGraphCompiler.js';
import { perItemManaTableOf } from './actionNodesRuntime.js';
import { GOAL_ITEM } from '../procgenCore/goalItem.js';
import { GameState } from '../gameState/state.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const read = (rel) => JSON.parse(readFileSync(join(REPO, rel), 'utf8'));

const WORLDS = [
    ...committedActionPresets().map((r) => [r.out, read(r.out)]),
    // A world with `Knows:` events (no committed world has any yet).
    ['fixtures/visits-day.json (compiled)', compileActionGraph(read('frontend/modules/actionNodes/fixtures/visits-day.json'), { seed: 1 }).rules],
];
const eventsOf = (rules, p) => Object.values(rules.items[p]).filter((it) => it.event === true).map((it) => it.name);

describe('every item of a compiled ActionNodes world has a boosts row; an event item\'s gives nothing', () => {
    it('the worlds hold both kinds of event (the pin is not vacuous)', () => {
        const names = WORLDS.flatMap(([, rules]) => eventsOf(rules, Object.keys(rules.items)[0]));
        expect(names.some((n) => n.startsWith('Solved: ')), 'a Solved: event').toBe(true);
        expect(names.some((n) => n.startsWith('Knows: ')), 'a Knows: event').toBe(true);
    });
    it.each(WORLDS)('%s', (_, rules) => {
        const [p] = Object.keys(rules.action_nodes);
        const block = rules.action_nodes[p];
        const missing = Object.keys(rules.items[p]).filter((name) => name !== GOAL_ITEM && !Object.hasOwn(block.boosts, name));
        expect(missing, `items with no boosts row (every item needs one but the goal item, ${GOAL_ITEM}: it arrives when the world is won)`).toEqual([]);
        for (const name of eventsOf(rules, p)) {
            expect(block.boosts[name], name).toEqual({ boon_id: name, stats: {}, resources: {}, mana: 0 });
        }
    });
    it.each(WORLDS)('%s: receiving every event leaves the loop\'s starting mana where it was', (_, rules) => {
        const [p] = Object.keys(rules.action_nodes);
        const block = rules.action_nodes[p];
        const events = eventsOf(rules, p);
        const gs = new GameState({ publish() {}, subscribe: () => () => {} });
        gs.setPerItemManaTable(perItemManaTableOf(block), block.mana_per_item_default);
        gs.recalculateMaxMana({ inventory: {} });
        const before = gs.getMaxMana();
        gs.recalculateMaxMana({ inventory: Object.fromEntries(events.map((n) => [n, 1])) });
        expect(gs.getMaxMana(), `after ${events.length} event(s): ${events.join(', ')}`).toBe(before);
    });
});

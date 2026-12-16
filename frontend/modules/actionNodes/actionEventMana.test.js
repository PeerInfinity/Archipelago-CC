/**
 * AN-REC-3 (an AN-MYST-3 defect fixed): every item of a compiled ActionNodes world but the goal item has a `boosts`
 * row, and an EVENT item's row gives nothing (mana 0). Without one, the runtime's per-item mana table gave the event
 * `mana_per_item_default` (10): each `Solved:` stretched every later loop's day by ten units (The Noon Bell, in-app:
 * the pool went 4 → 14 → 24, and a visit was made after the typed day had ended).
 *
 * AN-GOALMANA-1 (⚖ the maintainer 2026-12-08, "Victory gives 0 mana"): the goal item keeps NO row (so no Resources-panel row),
 * but the runtime's per-item mana table gives it 0. Before, a world won while visits remained (Count at Ten's seed 1:
 * the goal's paper on a question slot) took the default 10, and the loop's starting mana went 8 → 18 mid-loop.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileActionGraph } from './actionGraphCompiler.js';
import { ActionNodesRuntime, perItemManaTableOf } from './actionNodesRuntime.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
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

/** A runtime over a real GameState and ledger, the world loaded and its baseline snapshot taken (nothing held). */
function loadedRuntime(rules, p) {
    const gs = new GameState({ publish() {}, subscribe: () => () => {} });
    const ledger = new ResourceLedger();
    const rt = new ActionNodesRuntime({
        publish() {}, dispatch() {}, revealExits() {},
        gameState: () => gs, ledger: () => ledger,
        chargeMana: ({ amount }) => { gs.deductMana(amount); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        gainMana: ({ amount }) => gs.gainMana(amount),
        xpAdjustedCost: (base) => base,
        fireReset: () => gs.triggerLoopReset(),
    });
    expect(rt.loadWorld(rules, p)).toBe(true);
    rt.onSnapshot({ inventory: {}, checkedLocations: [] });
    gs.recalculateMaxMana({ inventory: {} });
    return { rt, gs, ledger };
}

describe('the goal item gives 0 starting mana, with no boosts row (AN-GOALMANA-1)', () => {
    it.each(WORLDS)('%s: the per-item table gives the goal item 0; the block still has no row for it', (_, rules) => {
        const [p] = Object.keys(rules.action_nodes);
        const block = rules.action_nodes[p];
        expect(Object.hasOwn(block.boosts, GOAL_ITEM), `${GOAL_ITEM} has no boosts row`).toBe(false);
        expect(block.mana_per_item_default, 'the default the goal item would otherwise take (the pin is not vacuous)').toBeGreaterThan(0);
        expect(perItemManaTableOf(block)[GOAL_ITEM]).toBe(0);
    });
    it.each(WORLDS)('%s: receiving the goal item while visits remain keeps the loop\'s pool; the panel gains no row', (_, rules) => {
        const [p] = Object.keys(rules.action_nodes);
        const block = rules.action_nodes[p];
        const { rt, gs, ledger } = loadedRuntime(rules, p);
        // Visits remain: a check node has not been performed.
        expect(rt.model.nodes.some((n, i) => n.kind === 'check' && rt.counts[i] < n.limit), 'a visit remains').toBe(true);
        // Control: the per-item term is live — an item with no row adds the default.
        const control = gs.getMaxMana();
        gs.recalculateMaxMana({ inventory: { 'An item with no row': 1 } });
        expect(gs.getMaxMana(), 'an item with no row adds mana_per_item_default').toBe(control + block.mana_per_item_default);
        gs.recalculateMaxMana({ inventory: {} });
        const max = gs.getMaxMana();
        const current = gs.getCurrentMana();
        const counts = [...rt.counts];
        rt.onSnapshot({ inventory: { [GOAL_ITEM]: 1 }, checkedLocations: [] });
        gs.recalculateMaxMana({ inventory: { [GOAL_ITEM]: 1 } });
        expect(gs.getMaxMana(), `the loop's starting mana after ${GOAL_ITEM}`).toBe(max);
        expect(gs.getCurrentMana(), `the pool after ${GOAL_ITEM}`).toBe(current);
        expect(rt.counts, 'the loop was not restarted').toEqual(counts);
        // model.boons (one Resources-panel row each) has no goal entry: the panel is unchanged.
        expect(rt.model.boons.map((b) => b.name)).not.toContain(GOAL_ITEM);
        expect(ledger.snapshot().boosts.map((b) => b.item)).not.toContain(GOAL_ITEM);
        expect(ledger.snapshot().boosts.map((b) => b.item).sort()).toEqual(Object.keys(block.boosts).sort());
    });
});

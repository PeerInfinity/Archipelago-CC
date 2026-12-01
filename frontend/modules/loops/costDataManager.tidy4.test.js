/**
 * sdc-tidy-4 — items 9 and 10 of `rules-feature-inventory.md` § "Anything else found".
 *
 * Item 9: a rulesLoaded cycle's Loop costs come from the LOADED (in-memory, possibly server-overlaid) document;
 *         the rules file is refetched only when that document carried no `loop_costs` for the loaded slot.
 * Item 10: an explicit `defaultRegionCost` / `defaultLocationCost` of 0 is honoured (`??`, not `||`).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CostDataManager, DEFAULT_REGION_COST, DEFAULT_LOCATION_COST } from './costDataManager.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const bus = () => ({ events: [], publish(name, data) { this.events.push({ name, data }); } });
const costs = (move, extra = {}) => ({
    regions: { Forest: { moveCost: move } }, locations: { Loc1: 90 }, defaultRegionCost: 50, defaultLocationCost: 100, ...extra,
});

describe('sdc-tidy-4 item 9 — loadForRulesCycle reads the loaded document, the file only as the fallback', () => {
    let saved;
    beforeEach(() => { saved = globalThis.fetch; });
    afterEach(() => { globalThis.fetch = saved; });

    it('the in-memory document\'s loop_costs win over a file whose loop_costs differ; no refetch', async () => {
        const mgr = new CostDataManager(bus());
        globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ loop_costs: { 1: costs(999) } }) }));
        const inMemory = costs(30);
        mgr.applyEmbeddedLoopCosts(inMemory, './presets/x/AP_1/AP_1_rules.json');    // files:jsonLoaded
        const ok = await mgr.loadForRulesCycle({                                     // stateManager:rulesLoaded
            rulesPath: './presets/x/AP_1/AP_1_rules.json', playerId: '1', inMemoryLoopCosts: inMemory,
        });
        expect(ok).toBe(true);
        expect(globalThis.fetch).not.toHaveBeenCalled();
        expect(mgr.getRegionCost('Forest')).toBe(30);
    });

    it('slot 2: the in-memory slot-2 block stands (the file\'s slot-2 block differs)', async () => {
        const mgr = new CostDataManager(bus());
        globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ loop_costs: { 1: costs(1), 2: costs(222) } }) }));
        const two = costs(22);
        expect(await mgr.loadForRulesCycle({ rulesPath: '/r/AP_1_rules.json', playerId: '2', inMemoryLoopCosts: two })).toBe(true);
        expect(globalThis.fetch).not.toHaveBeenCalled();
        expect(mgr.getRegionCost('Forest')).toBe(22);
    });

    it('the in-memory apply still publishes costDataManager:loaded at rulesLoaded time (as the refetch did)', async () => {
        const b = bus();
        const mgr = new CostDataManager(b);
        globalThis.fetch = vi.fn();
        await mgr.loadForRulesCycle({ rulesPath: '/r/AP_1_rules.json', playerId: '1', inMemoryLoopCosts: costs(30) });
        expect(b.events.map((e) => e.name)).toContain('costDataManager:loaded');
        expect(mgr.loadedFrom).toBe('embedded:/r/AP_1_rules.json');
    });

    it('fallback: no in-memory block → the file is fetched and its loaded slot\'s block applied', async () => {
        const mgr = new CostDataManager(bus());
        globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ loop_costs: { 1: costs(1), 2: costs(77) } }) }));
        expect(await mgr.loadForRulesCycle({ rulesPath: '/r/AP_1_rules.json', playerId: '2', inMemoryLoopCosts: null })).toBe(true);
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
        expect(mgr.getRegionCost('Forest')).toBe(77);
    });

    it('no in-memory block and no path → nothing loaded, no fetch', async () => {
        const mgr = new CostDataManager(bus());
        globalThis.fetch = vi.fn();
        expect(await mgr.loadForRulesCycle({ rulesPath: null, playerId: '1' })).toBe(false);
        expect(await mgr.loadForRulesCycle({ rulesPath: 'procgenPipeline', playerId: '1' })).toBe(false);
        expect(globalThis.fetch).not.toHaveBeenCalled();
        expect(mgr.isLoaded()).toBe(false);
    });

    it('source pin: loops/index.js routes rulesLoaded through loadForRulesCycle with the in-memory block', () => {
        const src = fs.readFileSync(path.join(here, 'index.js'), 'utf8');
        expect(src).toMatch(/loadForRulesCycle\(\{[\s\S]*?inMemoryLoopCosts: _freshInMemoryCostLoad \? _inMemoryLoopCosts : null/);
        expect(src).toMatch(/_inMemoryLoopCosts = embedded;/);
        expect(src).not.toMatch(/_costDataManager\.tryLoadEmbedded\(/);
    });
});

describe('sdc-tidy-4 item 10 — an explicit 0 default is honoured', () => {
    it('defaultRegionCost 0 / defaultLocationCost 0 → 0 for an unlisted region / location and from the getters', () => {
        const mgr = new CostDataManager(bus());
        mgr.setCostData(costs(30, { defaultRegionCost: 0, defaultLocationCost: 0 }));
        expect(mgr.getRegionCost('Unlisted')).toBe(0);
        expect(mgr.getLocationCost('Unlisted')).toBe(0);
        expect(mgr.getDefaultRegionCost()).toBe(0);
        expect(mgr.getDefaultLocationCost()).toBe(0);
        expect(mgr.getRegionCost('Forest')).toBe(30);
    });

    it('absent defaults still fall back to the constants', () => {
        const mgr = new CostDataManager(bus());
        const data = costs(30);
        delete data.defaultRegionCost;
        delete data.defaultLocationCost;
        mgr.setCostData(data);
        expect(mgr.getRegionCost('Unlisted')).toBe(DEFAULT_REGION_COST);
        expect(mgr.getLocationCost('Unlisted')).toBe(DEFAULT_LOCATION_COST);
        expect(mgr.getDefaultRegionCost()).toBe(DEFAULT_REGION_COST);
        expect(mgr.getDefaultLocationCost()).toBe(DEFAULT_LOCATION_COST);
    });

    /**
     * ⛓ The three committed presets with `defaultRegionCost: 0` (census 2026-11-28). Every region of the slot's
     * `regions[p]` must cost the same under `??` as under the old `||` — i.e. each has its own `moveCost`, so the
     * default is never reached in play. The one visible change is `getDefaultRegionCost()` 50 → 0.
     */
    const ZERO_DEFAULT_PRESETS = [
        'frontend/presets/action_nodes_example/AP_1/AP_1_rules.json',
        'frontend/presets/action_nodes_omsi_town/AP_3/AP_3_rules.json',
        'frontend/presets/action_nodes_same_monday/AP_1/AP_1_rules.json',
    ];
    for (const rel of ZERO_DEFAULT_PRESETS) {
        it(`${rel.split('/')[2]}: getRegionCost is unchanged for every region of regions[p]`, () => {
            const doc = JSON.parse(fs.readFileSync(path.join(repo, rel), 'utf8'));
            const slots = Object.keys(doc.loop_costs ?? {});
            expect(slots.length).toBeGreaterThan(0);
            for (const p of slots) {
                const block = doc.loop_costs[p];
                expect(block.defaultRegionCost).toBe(0);
                const mgr = new CostDataManager(bus());
                expect(mgr.setCostData(block)).toBe(true);
                const names = Object.keys(doc.regions[p]);
                expect(names.length).toBeGreaterThan(0);
                for (const name of names) {
                    const own = block.regions?.[name]?.moveCost;
                    const before = typeof own === 'number' ? own : (block.defaultRegionCost || DEFAULT_REGION_COST);
                    expect([name, mgr.getRegionCost(name)]).toEqual([name, before]);
                }
                expect(mgr.getDefaultRegionCost()).toBe(0);   // the one visible change (was 50)
            }
        });
    }
});

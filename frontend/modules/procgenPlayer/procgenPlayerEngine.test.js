import { describe, it, expect, vi } from 'vitest';

import { WorldWarehouse, arrivedFromFor, buildWarehouse, findStartRegion, moveOnArrival, sharesWorld } from './procgenPlayerEngine.js';

// Minimal substrate registry mock — just the get() shape buildWarehouse
// uses. Tests construct it explicitly so we don't depend on real
// substrate modules being loaded.
function makeRegistry(entries) {
    const map = new Map();
    for (const e of entries) map.set(e.id, e);
    return {
        get: (id) => map.get(id),
        has: (id) => map.has(id),
        getAll: () => [...map.values()],
    };
}

const MAZE_ENTRY = {
    id: 'maze',
    loadRegionEvent: 'maze:loadRegion',
    deserializeWorld: (sidecar) => ({ kind: 'maze-world', from: sidecar }),
};

function makeRulesJson(overrides = {}) {
    return {
        start_regions: { 1: ['Menu'] },
        regions: {
            1: {
                Menu: {
                    name: 'Menu',
                    exits: [{ name: 'GameStart', connected_region: 'region_0_0' }],
                    locations: [],
                },
                region_0_0: { name: 'region_0_0', exits: [], locations: [] },
            },
        },
        preset_sidecars: {
            1: {
                region_0_0: { substrate: 'maze', playable_payload: { width: 4, height: 3 } },
            },
        },
        ...overrides,
    };
}

describe('buildWarehouse', () => {
    it('returns null when the rules.json has no preset_sidecars for the player', () => {
        const registry = makeRegistry([MAZE_ENTRY]);
        expect(buildWarehouse({ start_regions: { 1: ['Menu'] } }, '1', registry)).toBeNull();
    });

    it('returns null when preset_sidecars exists but the player has no entry', () => {
        const registry = makeRegistry([MAZE_ENTRY]);
        const rules = { preset_sidecars: { 2: {} } };
        expect(buildWarehouse(rules, '1', registry)).toBeNull();
    });

    it('builds a warehouse with one entry per sidecar region', () => {
        const registry = makeRegistry([MAZE_ENTRY]);
        const wh = buildWarehouse(makeRulesJson(), '1', registry);
        expect(wh).toBeInstanceOf(WorldWarehouse);
        expect(wh.size()).toBe(1);
        const entry = wh.get('region_0_0');
        expect(entry.substrate).toBe('maze');
        expect(entry.loadRegionEvent).toBe('maze:loadRegion');
        // deserializeWorld result is preserved as-is
        expect(entry.world).toEqual({ kind: 'maze-world', from: { width: 4, height: 3 } });
    });

    it('skips (with a warning) regions whose substrate is not in the registry', () => {
        const registry = makeRegistry([]); // empty — maze missing
        const warnings = [];
        const fakeLogger = { warn: (msg) => warnings.push(msg) };
        const wh = buildWarehouse(makeRulesJson(), '1', registry, { logger: fakeLogger });
        expect(wh.size()).toBe(0);
        expect(warnings.length).toBe(1);
        expect(warnings[0]).toMatch(/unknown substrate 'maze'/);
        // ⛓ …and REFUSED BY NAME: an old world naming a deleted substrate (runner).
        expect(wh.refused.get('region_0_0')).toMatch(/names substrate 'maze', which is not registered in this app/);
    });

    it('skips substrates whose entry lacks deserializeWorld', () => {
        const registry = makeRegistry([{ id: 'maze', loadRegionEvent: 'maze:loadRegion' }]);
        const warnings = [];
        const fakeLogger = { warn: (msg) => warnings.push(msg) };
        const wh = buildWarehouse(makeRulesJson(), '1', registry, { logger: fakeLogger });
        expect(wh.size()).toBe(0);
        expect(warnings[0]).toMatch(/no deserializeWorld/);
    });

    it('resolves jta_dataset_ref against the single-carrier region (dataset carriage)', () => {
        const JTA_ENTRY = {
            id: 'jta',
            loadRegionEvent: 'jta:loadRegion',
            deserializeWorld: (payload) => ({ ...payload }),
        };
        const doc = { dataset_id: 'synthetic-x-s1-z2', schema_version: 1, zones: [{}, {}] };
        const ref = { dataset_id: 'synthetic-x-s1-z2', schema_version: 1 };
        const rules = makeRulesJson({
            preset_sidecars: {
                1: {
                    region_0_0: {
                        substrate: 'jta',
                        playable_payload: { jtaZone: 0, jta_dataset: doc, jta_dataset_ref: ref },
                    },
                    region_1_0: {
                        substrate: 'jta',
                        playable_payload: { jtaZone: 1, jta_dataset_ref: ref },
                    },
                },
            },
        });
        const wh = buildWarehouse(rules, '1', makeRegistry([JTA_ENTRY]));
        // The carrier keeps its document; the ref-only region gets the SAME
        // document object attached (resolved host-side, not re-parsed).
        expect(wh.get('region_0_0').world.jta_dataset).toBe(doc);
        expect(wh.get('region_1_0').world.jta_dataset).toBe(doc);
        expect(wh.get('region_1_0').world.jtaZone).toBe(1);
    });

    it('warns when a jta_dataset_ref has no carrier and leaves the payload unresolved', () => {
        const JTA_ENTRY = {
            id: 'jta',
            loadRegionEvent: 'jta:loadRegion',
            deserializeWorld: (payload) => ({ ...payload }),
        };
        const warnings = [];
        const rules = makeRulesJson({
            preset_sidecars: {
                1: {
                    region_0_0: {
                        substrate: 'jta',
                        playable_payload: {
                            jtaZone: 0,
                            jta_dataset_ref: { dataset_id: 'missing-doc', schema_version: 1 },
                        },
                    },
                },
            },
        });
        const wh = buildWarehouse(rules, '1', makeRegistry([JTA_ENTRY]),
            { logger: { warn: (msg) => warnings.push(msg) } });
        expect(wh.get('region_0_0').world.jta_dataset).toBeUndefined();
        expect(warnings[0]).toMatch(/references dataset 'missing-doc'/);
    });
});

describe('findStartRegion', () => {
    function withWarehouse(rules, regionsInWarehouse) {
        const wh = new WorldWarehouse();
        for (const id of regionsInWarehouse) {
            wh.regions.set(id, { substrate: 'maze' });
        }
        return findStartRegion(rules, '1', wh);
    }

    it('returns a direct transition when the start region has a sidecar', () => {
        const rules = {
            start_regions: { 1: ['region_0_0'] },
            regions: { 1: { region_0_0: { exits: [] } } },
        };
        expect(withWarehouse(rules, ['region_0_0'])).toEqual({
            region: 'region_0_0', sourceRegion: null, exitName: null,
        });
    });

    it('handles the AP {default: [...]} shape for start_regions', () => {
        const rules = {
            start_regions: { 1: { default: ['region_0_0'] } },
            regions: { 1: { region_0_0: { exits: [] } } },
        };
        expect(withWarehouse(rules, ['region_0_0']).region).toBe('region_0_0');
    });

    it('walks Menu through its first exit, reporting Menu as sourceRegion', () => {
        const rules = makeRulesJson();
        expect(withWarehouse(rules, ['region_0_0'])).toEqual({
            region: 'region_0_0', sourceRegion: 'Menu', exitName: 'GameStart',
        });
    });

    it('returns null when no warehoused region is reachable', () => {
        const rules = makeRulesJson();
        expect(withWarehouse(rules, [])).toBeNull();
    });

    it('returns null when start_regions is missing entirely', () => {
        const rules = { regions: { 1: {} } };
        expect(withWarehouse(rules, [])).toBeNull();
    });

    it('skips Menu exits whose target is not in the warehouse and tries the next', () => {
        const rules = {
            start_regions: { 1: ['Menu'] },
            regions: {
                1: {
                    Menu: {
                        exits: [
                            { name: 'unbuilt', connected_region: 'region_does_not_exist' },
                            { name: 'GameStart', connected_region: 'region_real' },
                        ],
                    },
                },
            },
        };
        expect(withWarehouse(rules, ['region_real'])).toEqual({
            region: 'region_real', sourceRegion: 'Menu', exitName: 'GameStart',
        });
    });
});

describe('buildWarehouse — shared level world aliases (tile-primitives Stage 2)', () => {
    const registry = makeRegistry([{
        id: 'maze',
        loadRegionEvent: 'maze:loadRegion',
        deserializeWorld: (payload) => ({ tag: payload.tag }),
    }]);
    const rules = (extra = {}) => ({
        preset_sidecars: {
            1: {
                L__a: { substrate: 'maze', shared_world: 'L', playable_payload: { tag: 'level', shared_world: { key: 'L' } } },
                L__b: { substrate: 'maze', shared_world: 'L' },
                other: { substrate: 'maze', playable_payload: { tag: 'other' } },
                ...extra,
            },
        },
    });

    it('an alias resolves to the carrier\'s VERY SAME world object', () => {
        const w = buildWarehouse(rules(), '1', registry, { logger: { warn: () => {} } });
        expect(w.get('L__b').world).toBe(w.get('L__a').world);
        expect(w.get('L__b').sharedWorld).toBe('L');
        expect(sharesWorld(w, 'L__a', 'L__b')).toBe(true);
        expect(sharesWorld(w, 'L__a', 'other')).toBe(false);
        expect(sharesWorld(w, 'other', 'other')).toBe(false); // no shared world, so never "same world"
    });

    it('an alias whose carrier is absent is REFUSED by name, not loaded', () => {
        const warn = [];
        const w = buildWarehouse(rules({ M__x: { substrate: 'maze', shared_world: 'M' } }), '1', registry,
            { logger: { warn: (m) => warn.push(m) } });
        expect(w.has('M__x')).toBe(false);
        expect(w.refused.get('M__x')).toMatch(/alias of shared world 'M'.*no warehoused region carries/);
        expect(warn.some((m) => m.includes('M__x'))).toBe(true);
    });
});

/** ⛓ tile-arrival-fix: `arrivedFromFor` — procgenPlayer's `arrivedFrom`, factored out (pure). */
describe('arrivedFromFor', () => {
    const world = (exits, sharedWorld) => ({ exits: new Map(exits.map((e) => [e.exit_id, e])), ...(sharedWorld ? { sharedWorld } : {}) });
    it('no exit named → null; an unknown source → the bare exit_id + source_region', () => {
        expect(arrivedFromFor(new Map(), { sourceRegion: 'A' })).toBeNull();
        expect(arrivedFromFor(new Map(), { sourceRegion: 'A', exitName: 'e' })).toEqual({ exit_id: 'e', source_region: 'A' });
    });
    it('the source exit\'s targetExitId, its name, its arrivalTile, and a shared source world\'s regions', () => {
        const wh = new Map([['A', { world: world([{ exit_id: 'e', targetExitId: 'back', arrivalTile: { x: 3, y: 4 } }],
            { regions: ['A', 'A2'] }) }]]);
        expect(arrivedFromFor(wh, { sourceRegion: 'A', exitName: 'e' })).toEqual({
            exit_id: 'back', source_region: 'A', source_exit: 'e', source_regions: ['A', 'A2'], arrival_tile: { x: 3, y: 4 },
        });
    });
    it('an exit with no arrivalTile hands none (generated worlds unchanged)', () => {
        const wh = new Map([['A', { world: world([{ exit_id: 'e' }]) }]]);
        expect(arrivedFromFor(wh, { sourceRegion: 'A', exitName: 'e' })).toEqual({ exit_id: 'e', source_region: 'A', source_exit: 'e' });
    });
});

/** ⚖ the maintainer 2026-12-30 (4db32134): whoever lands on a pit falls on at once. */
describe('moveOnArrival', () => {
    const exitOnArrival = vi.fn((world) => world.pit ?? null), registry = makeRegistry([{ id: 'game', exitOnArrival }, { id: 'plain' }]);
    const room = (pit, more = {}) => ({ substrate: 'game', world: { exits: new Map(), pit }, ...more });
    const to = (targetRegion) => ({ exitName: `to ${targetRegion}`, targetRegion });
    it('the next move goes by the real exit and holds the one before it; the game is asked with the arrival', () => {
        const wh = new Map([['A', room(null)], ['B', room(to('C'))], ['C', room(null)], ['Text', { substrate: 'plain', world: {} }]]);
        const move = { sourceRegion: 'A', targetRegion: 'B', exitName: 'e' };
        exitOnArrival.mockClear();
        expect(moveOnArrival(wh, registry, move)).toEqual({ sourceRegion: 'B', targetRegion: 'C', exitName: 'to C', fell: move });
        expect(exitOnArrival.mock.calls).toEqual([[wh.get('B').world, { exit_id: 'e', source_region: 'A' }, 'B']]);
        expect(['A', 'C', 'Text', 'Menu', undefined].map((targetRegion) => moveOnArrival(wh, registry, { sourceRegion: 'B', targetRegion, exitName: 'e' }))).toEqual(Array(5).fill(null));
    });
    it('only an exit lands: not a walk between two regions of one level, not a new loop, not a move without an exit', () => {
        const world = { exits: new Map(), pit: to('C') }, own = { substrate: 'game', sharedWorld: 'L', world }, wh = new Map([['L1', own], ['L2', { ...own }]]);
        const move = { sourceRegion: 'L1', targetRegion: 'L2', exitName: 'e' };
        exitOnArrival.mockClear();
        for (const other of [{}, { sourceRegion: 'A', fromReset: true }, { sourceRegion: 'A', exitName: null }, { sourceRegion: null, exitName: null }]) expect(moveOnArrival(wh, registry, { ...move, ...other })).toBeNull();
        expect(exitOnArrival).not.toHaveBeenCalled();
        expect(moveOnArrival(wh, registry, { ...move, sourceRegion: 'A' })?.targetRegion).toBe('C');
    });
    it('pits that lead to each other: it ends before one is taken a second time', () => {
        const wh = new Map([['A', room(to('B'))], ['B', room(to('A'))]]), way = [];
        for (let m = { sourceRegion: 'Menu', targetRegion: 'A', exitName: 'e' }; m && way.length < 9; m = moveOnArrival(wh, registry, m)) way.push(m.targetRegion);
        expect(way).toEqual(['A', 'B', 'A']);
    });
});

import { describe, it, expect } from 'vitest';

import { substrateRegistryEntry, applyMazeContentModules } from './mazeRoomLibrary.js';
import {
    generateRegionCore,
    placeFromItems,
    placeFromRules,
    extractPathsAndObstacles,
    deserializeMazeWorld,
    createWorld,
    setTile,
    TILE_FLOOR,
} from './mazeRoomEngine.js';
import { createRng } from '../shared/rng.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { HAZARDS_PACK_ID, HAZARD_PLAN_FIELD } from './mazeHazardsGen.js';
import { HAZARDS_PACK_TOGGLE_CLASS, namesHazardsPack, setHazardsPackNamed } from './mazeProcgenParams.js';

/**
 * The few DOM calls a pipeline-param hook makes, without jsdom (the tree has
 * none): elements keep children, listeners and a parent, and `remove()` detaches.
 */
function withFakeDocument(fn) {
    const make = (tag) => {
        const el = {
            tagName: tag.toUpperCase(), children: [], parent: null, listeners: {}, style: {}, dataset: {},
            className: '', textContent: '', title: '',
            appendChild(child) { child.parent = el; el.children.push(child); return child; },
            remove() { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null; },
            addEventListener(type, handler) { (el.listeners[type] ??= []).push(handler); },
            fire(type) { for (const h of el.listeners[type] ?? []) h(); },
        };
        return el;
    };
    const saved = globalThis.document;
    globalThis.document = { createElement: make, createTextNode: (text) => ({ textContent: text }) };
    try { return fn(); } finally { globalThis.document = saved; }
}
const descendants = (el) => (el.children ?? []).flatMap((c) => [c, ...descendants(c)]);

describe('mazeRoomLibrary substrateRegistryEntry', () => {
    it('⛓ HAZ-2 — renderProcgenParams: the hazards shortcut names the hazards pack under exists, and the two number fields show only while it does', () => {
        withFakeDocument(() => {
            const params = { exists: ['furniture'], hazardCount: 2, hazardMaxConsecutiveFails: 10 };
            let saves = 0;
            const node = substrateRegistryEntry.renderProcgenParams({ params, onChange: () => { saves += 1; } });
            const box = () => descendants(node).find((el) => el.className === HAZARDS_PACK_TOGGLE_CLASS);
            const subFields = () => descendants(node).filter((el) => el.className === 'procgen-pipeline-hazard-fields');
            const numbers = () => subFields().flatMap(descendants).filter((el) => el.tagName === 'INPUT');
            expect(box().type).toBe('checkbox');
            expect(box().checked).toBe(false);
            expect(subFields()).toHaveLength(0);

            box().checked = true;
            box().fire('change');
            expect(params.exists).toEqual(['furniture', HAZARDS_PACK_ID]);
            expect(subFields()).toHaveLength(1);
            // ⚖ Q4: the wall-overlap option is gone — the count and the fail limit only.
            expect(numbers().map((el) => el.type)).toEqual(['number', 'number']);
            expect(descendants(node).filter((el) => el.tagName === 'INPUT').map((el) => el.type).filter((t) => t === 'checkbox')).toHaveLength(1);
            expect(numbers()[0].value).toBe('2');
            expect(saves).toBe(1);

            box().checked = false;
            box().fire('change');
            expect(params.exists).toEqual(['furniture']);
            expect(subFields()).toHaveLength(0);
            expect(saves).toBe(2);

            // ⚖ Q2: a stale `enableHazards: true` draws an unticked box and no fields.
            const stale = substrateRegistryEntry.renderProcgenParams({ params: { enableHazards: true, hazardCount: 3 } });
            expect(descendants(stale).find((el) => el.className === HAZARDS_PACK_TOGGLE_CLASS).checked).toBe(false);
            expect(descendants(stale).filter((el) => el.className === 'procgen-pipeline-hazard-fields')).toHaveLength(0);
        });
    });

    it('⛓ HAZ-2 — the shortcut\'s write keeps every other exists entry in its order, and deletes the key when the list ends up empty', () => {
        const p = { exists: ['a', HAZARDS_PACK_ID, 'b'] };
        expect(namesHazardsPack(p)).toBe(true);
        setHazardsPackNamed(p, false);
        expect(p.exists).toEqual(['a', 'b']);
        setHazardsPackNamed(p, true);
        expect(p.exists).toEqual(['a', 'b', HAZARDS_PACK_ID]);
        setHazardsPackNamed(p, true); // idempotent: named once
        expect(p.exists).toEqual(['a', 'b', HAZARDS_PACK_ID]);
        const q = {};
        setHazardsPackNamed(q, true);
        expect(q).toEqual({ exists: [HAZARDS_PACK_ID] });
        setHazardsPackNamed(q, false);
        expect(q).toEqual({});
        expect('exists' in q).toBe(false);
        setHazardsPackNamed(q, false);
        expect(q).toEqual({});
    });

    it('declares its pipeline params: hazard and library-connection defaults, the library regionParams in sphere mode only, the two render hooks', () => {
        expect(substrateRegistryEntry.defaultProcgenParams).toMatchObject({
            mazeRequireSameWall: false, mazeRequireTileAlign: false,
            hazardCount: 3, hazardMaxConsecutiveFails: 10,
        });
        expect(substrateRegistryEntry.defaultProcgenParams).not.toHaveProperty('enableHazards');
        expect(substrateRegistryEntry.defaultProcgenParams).not.toHaveProperty('hazardWallOverlapAllowed');
        const build = substrateRegistryEntry.buildLibraryRegionParams;
        expect(build({ params: { mazeRequireSameWall: 1 }, mode: 'sphere' }))
            .toEqual({ mazeRequireSameWall: true, mazeRequireTileAlign: false });
        expect(build({ params: { mazeRequireSameWall: true }, mode: 'topDown' })).toEqual({});
        expect(typeof substrateRegistryEntry.renderLibraryProcgenParams).toBe('function');
        expect(typeof substrateRegistryEntry.renderProcgenParams).toBe('function');
        // The flags are read only by a LIBRARY entry's instantiate, so the maze
        // contributes nothing to a quota-driven world's regionParams — ⛓ CONTENT SETS GEN-1: unless the world
        // sets a maze biome (or its tile numbers); with neither, still nothing, so every world is byte-equal.
        expect(substrateRegistryEntry.buildRegionParams({ params: { ...substrateRegistryEntry.defaultProcgenParams, seed: 3 }, mode: 'sphere' })).toEqual({});
        expect(substrateRegistryEntry.buildRegionParams({ params: { mazeBiome: 'scattered' }, mode: 'topDown' })).toEqual({ mazeBiome: 'scattered' });
    });

    it('declares the maze identity, panel type, and load event', () => {
        expect(substrateRegistryEntry.id).toBe('maze');
        expect(substrateRegistryEntry.panelComponentType).toBe('mazeRoomPanel');
        expect(substrateRegistryEntry.loadRegionEvent).toBe('maze:loadRegion');
    });

    it('declares the shared features the maze implements', () => {
        // Library-mapped features (filter the Library section).
        expect(substrateRegistryEntry.supportedFeatures).toContain('logic_gate');
        expect(substrateRegistryEntry.supportedFeatures).toContain('colored_doors_and_keys');
        // Source-shape features (required to drive the top-down
        // pipeline against an arbitrary AP rules.json).
        expect(substrateRegistryEntry.supportedFeatures).toContain('nesw_exits');
        expect(substrateRegistryEntry.supportedFeatures).toContain('region_topology_from_source');
        expect(substrateRegistryEntry.supportedFeatures).toContain('arbitrary_ap_locations');
        expect(substrateRegistryEntry.supportedFeatures).toContain('arbitrary_location_rules');
        expect(substrateRegistryEntry.supportedFeatures).toContain('arbitrary_exit_rules');
    });

    it('exposes deserializeWorld: the engine implementation, wrapped to carry `things` (content sets S2)', () => {
        // ⛓ S2 — `mazeThings.thingsDeserializer`: the engine's world, plus the payload's things (pinned in mazeThings.test.js).
        expect(typeof substrateRegistryEntry.deserializeWorld).toBe('function');
        expect(substrateRegistryEntry.deserializeWorld).not.toBe(deserializeMazeWorld);
    });

    it('exposes the build-time adapter slots, bound to maze implementations', () => {
        // ⛓ CONTENT SETS R2 — the core and the rule placer are the engine's, wrapped by the presentation pass
        // (`mazeContent.js`; pinned to call the engine and return its value in `mazeContent.test.js`).
        expect(typeof substrateRegistryEntry.generateRegionCore).toBe('function');
        expect(substrateRegistryEntry.generateRegionCore).not.toBe(generateRegionCore);
        expect(substrateRegistryEntry.placeFromItems).toBe(placeFromItems);
        expect(typeof substrateRegistryEntry.placeFromRules).toBe('function');
        expect(substrateRegistryEntry.placeFromRules).not.toBe(placeFromRules);
        expect(substrateRegistryEntry.extractPathsAndObstacles).toBe(extractPathsAndObstacles);
        // ⛓ CONTENT SETS S2 — the serializer is the engine's, wrapped to write `things` (`mazeThings.js`).
        expect(typeof substrateRegistryEntry.serializeWorld).toBe('function');
        expect(substrateRegistryEntry.serializeWorld).not.toBe(serializeMazeWorld);
    });

    it('exposes getPlaybackController for the bot to dispatch into', () => {
        // No panel mounted in the headless test environment, so the
        // resolver returns null. The controller delegation itself is
        // exercised in mazeRoomUI.test.js's "playback controller
        // adapter" describe block.
        expect(typeof substrateRegistryEntry.getPlaybackController).toBe('function');
        expect(substrateRegistryEntry.getPlaybackController()).toBeNull();
    });
});

describe('applyMazeContentModules — X1 consumable tiles', () => {
    function makeWorld() {
        const w = createWorld(6, 6, { entrance: { x: 0, y: 0 }, exit: { x: 5, y: 5 } });
        for (let y = 0; y < 6; y++) {
            for (let x = 0; x < 6; x++) setTile(w, x, y, TILE_FLOOR);
        }
        return w;
    }
    const POOL = [{ substrate: 'omsi', type: 'gold' }];

    it('draws NO rng when consumableTileOpts is absent (byte-inert default)', () => {
        // This is the property the whole byte-inert-default proof rests
        // on: with the knobs at defaults the pass must not advance the
        // shared rng stream, or every existing preset drifts.
        const w = makeWorld();
        let draws = 0;
        const rng = { next: () => { draws++; return 0.5; } };
        applyMazeContentModules(w, {}, rng);
        applyMazeContentModules(w, { consumableTileOpts: null }, rng);
        applyMazeContentModules(w, { consumableTileOpts: { consumableCount: 0, manaCount: 0 } }, rng);
        expect(draws).toBe(0);
        expect(w.consumableTiles.size).toBe(0);
        expect(w.manaTiles.size).toBe(0);
    });

    it('places tiles when the opts are active', () => {
        const w = makeWorld();
        applyMazeContentModules(
            w,
            { consumableTileOpts: { consumableCount: 2, pool: POOL, manaCount: 1, manaAmount: 40 } },
            createRng(1),
        );
        expect(w.consumableTiles.size).toBe(2);
        expect(w.manaTiles.size).toBe(1);
    });

    it('runs strictly after hazards, so enabling it cannot move hazard placement', () => {
        // Hazards draw first from the same rng. Same seed + same hazard
        // plan (⛓ HAZ-2: the only hazard source) must give identical hazards
        // whether or not consumable tiles are also requested.
        const plan = { shapeMix: [{ shape: 'linear', length: 2 }], count: 2, maxConsecutiveFails: 10 };
        const a = makeWorld();
        const b = makeWorld();
        a[HAZARD_PLAN_FIELD] = plan;
        b[HAZARD_PLAN_FIELD] = plan;
        applyMazeContentModules(a, {}, createRng(5));
        applyMazeContentModules(
            b,
            { consumableTileOpts: { consumableCount: 2, pool: POOL } },
            createRng(5),
        );
        expect(a.hazards?.length ?? 0).toBeGreaterThan(0);
        expect(JSON.stringify(b.hazards)).toBe(JSON.stringify(a.hazards));
        expect(b.consumableTiles.size).toBe(2);
    });
});

// ---------------------------------------------------------------------------
// Slice Q-b — the maze declares the registry's `describeAction` hook (Q-a A8).
//
// One owner of the wording: the panel's icon-row tooltips, loops'
// `blockAnnotations` item naming and a cross-substrate queue viewer all read
// this rather than each carrying a copy of "move E" / "check <name>".
// ---------------------------------------------------------------------------

describe('maze registry entry — describeAction', () => {
    const describe_ = substrateRegistryEntry.describeAction;

    it('is declared on the entry', () => {
        expect(typeof describe_).toBe('function');
    });

    it('says each verb out loud', () => {
        expect(describe_({ actionType: 'move', actionId: 'E' })).toBe('move E');
        expect(describe_({ actionType: 'wait', actionId: null })).toBe('wait');
        expect(describe_({ actionType: 'locationCheck', actionId: 'Sword Room' }))
            .toBe('check Sword Room');
    });

    it('the ×n suffix is the CALLER\'s — a folded entry describes as one action', () => {
        expect(describe_({ actionType: 'move', actionId: 'E', loops: 12 })).toBe('move E');
    });

    it('an entry it does not know falls back to actionType [+ actionId] rather '
        + 'than to nothing', () => {
        expect(describe_({ actionType: 'teleport', actionId: 'hub' })).toBe('teleport hub');
        expect(describe_({ actionType: 'teleport', actionId: null })).toBe('teleport');
    });

    it('junk is the empty string, never a throw', () => {
        expect(describe_(null)).toBe('');
        expect(describe_({})).toBe('');
    });
});

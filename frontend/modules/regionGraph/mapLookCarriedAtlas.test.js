/**
 * ⛓⛓ SC2 (lab-seedling-map-self-contained) — the Region Graph's map look (`mapLookLayer._ensureModel`) builds its
 * Region Map model through the same `hookCtxFor`, so a lab rules.json ALONE (no bundle, empty atlas cache) gets the
 * set's room shapes there too: before SC2 every cell was unsized; now extents = cells, and the cache stays empty.
 * A reference-only copy of the same rules (no `atlas_document`) still builds unsized cells, as before.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const sm = vi.hoisted(() => ({ rules: null }));
vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => null,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null, getStartRegions: () => [] },
    getLastRawJsonData: () => (sm.rules ? { rawJsonData: sm.rules, selectedPlayerInfo: { playerId: '1' } } : null),
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));

await import('../flashPanel/flashSeedlingLibrary.js');
const { MapLookLayer } = await import('./mapLookLayer.js');
const { atlasCache } = await import('../procgenCore/atlasCache.js');
const { ATLAS_DOCUMENT_KEY } = await import('../procgenCore/carriedAtlas.js');
const { loadRulesSchema } = await import('../procgenCore/jsonSchemaFiles.js');
const { compileRegionAtlas } = await import('../procgenPipeline/regionAtlasCompiler.js');
const { stampAtlasIdentity, validateRegionAtlas } = await import('../procgenPipeline/regionAtlasValidator.js');
const { tileTypeForPlacement } = await import('../flashPanel/seedlingSemantics.js');
const { TILE_SIZE } = await import('../seedlingDemo/levelWorld.js');
const { parseOelLevel } = await import('../seedlingDemo/procgenLevelOel.js');
const SA = await import('../seedlingDemo/seedlingSetAdapter.js');
const { emptyOverlay } = await import('../seedlingDemo/seedlingSetOverlay.js');
const { editorVanillaSet, reportOf } = await import('../seedlingDemo/watchSetEditor.js');
const { WATCH_SET_ATLAS, labSetIdentity } = await import('../seedlingDemo/watchSetIdentity.js');

const read = (p) => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8'));

let RULES;
beforeAll(() => {
    const deps = { parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, rulesSchema: loadRulesSchema(),
        atlas: WATCH_SET_ATLAS };
    const set = editorVanillaSet(read('../seedlingDemo/fixtures/seedling-vanilla-set.json'),
        read('../flashPanel/atlases/seedling-map.json')).set;
    const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
    const session = SA.createSetSession(SA.createSeedlingSetAdapter(deps), SA.setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    RULES = reportOf(session, deps, { compileRegionAtlas: lab.compileRegionAtlas, validateRegionAtlas }).rules;
});

const sizedOf = (layer) => [...layer.model.cells.values()].filter((c) => c.extent !== null).length;

describe('SC2 — the Region Graph map look, a lab rules.json alone', () => {
    it('rules carrying an atlas_document → every cell sized; the atlas cache stays EMPTY', () => {
        atlasCache.clear();
        sm.rules = RULES;
        const layer = new MapLookLayer({});
        expect(layer._ensureModel()).toBe(true);
        expect(layer.model.cells.size).toBeGreaterThan(0);
        expect(sizedOf(layer)).toBe(layer.model.cells.size);
        expect(layer.modelBuilds).toBe(1);
        expect(atlasCache.size).toBe(0);
    });
    it('reference-only rules (no atlas_document) → unsized cells, as before SC2', () => {
        atlasCache.clear();
        const ref = structuredClone(RULES);
        delete ref.region_atlas['1'][ATLAS_DOCUMENT_KEY];
        sm.rules = ref;
        const layer = new MapLookLayer({});
        expect(layer._ensureModel()).toBe(true);
        expect(layer.model.cells.size).toBeGreaterThan(0);
        expect(sizedOf(layer)).toBe(0);
    });
});

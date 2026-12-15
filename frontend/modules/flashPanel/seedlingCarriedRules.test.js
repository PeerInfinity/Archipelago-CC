/**
 * ⛓⛓⛓ SC (the self-contained lab set) — **THE PLAYER, ON A LAB rules.json ALONE.** The REAL `loadSeedlingRandomizer`
 * on both transports, with EMPTY caches (no bundle, no door, no library): the rules carry the set
 * (`level_set_document`) and the stamped atlas (`atlas_document`), and that is enough.
 *   · it plays: eligible, the delivered set is the lab set, room 10 has the lab's tree, the atlas came from the rules
 *     (`assets.atlas.url` = `rules:<id>`), and the atlas cache is still EMPTY (nothing filed from the rules);
 *   · cache FIRST: an atlas the host holds under the same id is used before the rules' copy, even a different body;
 *   · a carried atlas edited after its stamp → refused with its NAME (`stamp-mismatch`), not only the generic
 *     sentence; a carried set without an atlas → the generic sentence (the host holds no atlas under that id).
 * Mutants: the wiring stops reading the carried atlas → "it plays" reds; reads the rules' copy before the cache →
 * "cache first" reds; drops the name → "refused with its name" reds.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { tileTypeForPlacement } from './seedlingSemantics.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { createAtlasCache } from '../procgenCore/atlasCache.js';
import { ATLAS_DOCUMENT_KEY } from '../procgenCore/carriedAtlas.js';
import { createLevelSetCache } from '../procgenCore/levelSetCache.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity } from '../procgenPipeline/regionAtlasValidator.js';
import { TILE_SIZE } from '../seedlingDemo/levelWorld.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import * as SA from '../seedlingDemo/seedlingSetAdapter.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { editorVanillaSet } from '../seedlingDemo/watchSetEditor.js';
import { WATCH_SET_ATLAS, labSetIdentity } from '../seedlingDemo/watchSetIdentity.js';
import { loadSeedlingRandomizer } from './seedlingRandomizerWiring.js';

const FRONTEND = new URL('../../', import.meta.url);
const read = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, FRONTEND)), 'utf8'));
const diskFetch = async (u) => {
    if (!String(u).startsWith('file:')) throw new Error(`not fetchable here: ${u}`);
    return JSON.parse(readFileSync(fileURLToPath(u), 'utf8'));
};
const GAME_CONFIG = read('modules/flashPanel/games/seedling.json');
const MANIFEST = read('modules/flashPanel/wasm/builds.json');
const MAP = read('modules/flashPanel/atlases/seedling-map.json');
const VANILLA = editorVanillaSet(read('modules/seedlingDemo/fixtures/seedling-vanilla-set.json'), MAP).set;
const TREE = { type: 'tree', x: 16, y: 80 };
const DEPS = Object.freeze({
    parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, rulesSchema: loadRulesSchema(),
    atlas: WATCH_SET_ATLAS,
});

const WORLD = (() => {
    const set = structuredClone(VANILLA);
    set.rooms[10].source.record.entities.push({ ...TREE });
    const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
    const session = SA.createSetSession(SA.createSeedlingSetAdapter(DEPS), SA.setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    const out = SA.rulesJsonOf(session, DEPS, { compileRegionAtlas: lab.compileRegionAtlas });
    return { rules: out.rules, levelSet: SA.downloadSet(session).set, atlas: lab.atlasAtDoor(out.atlas, out.rules) };
})();
const ATLAS_ID = WORLD.rules.region_atlas['1'].atlas_id;

const locationsOf = (rules) => Object.fromEntries(Object.values(rules.regions['1'])
    .flatMap((r) => r.locations ?? []).map((l) => [l.name, l]));
const empty = () => ({ levelSets: createLevelSetCache(), atlases: createAtlasCache() });
const load = (rules, transport, host) => loadSeedlingRandomizer({
    flashPanel: rules.flash_panel?.['1'] ?? null, manifest: MANIFEST, transport, rawRules: rules,
    locations: locationsOf(rules), playerId: '1', gameConfig: GAME_CONFIG,
    baseUrl: pathToFileURL(fileURLToPath(FRONTEND)).href, fetchJson: diskFetch,
    importModule: (u) => import(/* @vite-ignore */ u), log: () => {}, ...host,
});
const hasTree = (room) => (room?.source?.record?.entities ?? [])
    .some((e) => e.type === TREE.type && e.x === TREE.x && e.y === TREE.y);
const roomOf = (set, id) => set.rooms.find((r) => r.id === id);

describe('SC — a lab rules.json ALONE plays (empty caches, no library), both runtimes', () => {
    for (const transport of ['js', 'wasm']) {
        it(`${transport}: the set and the atlas come from the rules; the atlas cache stays empty`, async () => {
            const host = empty();
            const r = await load(WORLD.rules, transport, host);
            expect(r.eligibility).toMatchObject({ eligible: true, arm: 'atlas' });
            expect(r.set.set_id).toBe(WORLD.levelSet.set_id);
            expect(hasTree(roomOf(r.set, 10))).toBe(true);
            expect(r.assets.atlas).toMatchObject({ ok: true, url: `rules:${ATLAS_ID}`, atlasId: ATLAS_ID });
            expect(host.atlases.ids()).toEqual([]);
            expect(host.levelSets.refs().map((x) => x.set_id)).toEqual([WORLD.levelSet.set_id]);
        });
    }
});

describe('SC — the host\'s cache comes FIRST; the rules\' copy is read only on a miss', () => {
    it('an atlas held under the same id is used, even a different body (the cache wins)', async () => {
        expect((await load(WORLD.rules, 'js', empty())).eligibility).toMatchObject({ eligible: true });
        const host = empty();
        // the same id over a DIFFERENT body, one the check table cannot use (tile_size 0): the load fails ONLY if the
        // cached body is the one read — the rules' own copy would have played (the line above)
        const other = structuredClone(WORLD.atlas);
        other.tile_space = { ...(other.tile_space ?? {}), tile_size: 0 };
        host.atlases.put(ATLAS_ID, other);
        let r = null;
        let thrown = null;
        try { r = await load(WORLD.rules, 'js', host); } catch (e) { thrown = e; }
        const said = thrown?.message ?? r?.why ?? '';
        expect(said).toMatch(/neither the atlas nor the map document names a tile_size|tile_size/);
        expect(r?.eligibility?.eligible === true && !thrown).toBe(false);
    });
});

describe('SC — a carried atlas that fails its check is refused BY NAME', () => {
    it('edited after its stamp → `stamp-mismatch` named in the refusal; nothing filed', async () => {
        const rules = structuredClone(WORLD.rules);
        rules.region_atlas['1'][ATLAS_DOCUMENT_KEY].regions[0].id = `${rules.region_atlas['1'][ATLAS_DOCUMENT_KEY].regions[0].id}-edited`;
        const host = empty();
        const r = await load(rules, 'js', host);
        expect(r.eligibility?.eligible).not.toBe(true);
        expect(r.why).toMatch(/the host holds no atlas under that id \(the rules' own copy is refused: stamp-mismatch\)$/);
        expect(host.atlases.ids()).toEqual([]);
    });
    it('a carried set with NO carried atlas → the generic sentence (no name to give)', async () => {
        const rules = structuredClone(WORLD.rules);
        delete rules.region_atlas['1'][ATLAS_DOCUMENT_KEY];
        const r = await load(rules, 'js', empty());
        expect(r.why).toMatch(/the host holds no atlas under that id$/);
    });
});

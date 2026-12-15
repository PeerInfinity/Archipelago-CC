/**
 * watchSetIdentityDoor — **THE LAB ATLAS DOOR, SHARED BY BOTH LABS** (document library B4, lab-maze-library-writer).
 *
 * B4 factored `labSetIdentity`'s body into `labAtlasDoor` (one copy of the stamping door: `map_source` over the rooms,
 * then the INJECTED `stampAtlasIdentity`, the door memory and `atlasAtDoor`), so the maze lab stamps its atlas the same
 * way. This file pins that the Seedling lab's ids did not move (values measured at origin/main 10bab178cf, before the
 * factoring), and the door's own rules on the maze lab's rooms.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tileTypeForPlacement } from '../flashPanel/seedlingSemantics.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { stableStringify } from '../procgenCore/contentIdentity.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { stampAtlasIdentity, validateRegionAtlas } from '../procgenPipeline/regionAtlasValidator.js';
import { TILE_SIZE } from './levelWorld.js';
import { parseOelLevel } from './procgenLevelOel.js';
import { createSeedlingSetAdapter, createSetSession, setRecord } from './seedlingSetAdapter.js';
import { emptyOverlay } from './seedlingSetOverlay.js';
import { editorVanillaSet, reportOf } from './watchSetEditor.js';
import { WATCH_SET_ATLAS, labSetIdentity } from './watchSetIdentity.js';

const readJson = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const VANILLA = readJson('./fixtures/seedling-vanilla-set.json');
const DEPS = Object.freeze({
    parseOel: parseOelLevel, tileSize: TILE_SIZE, tileTypeForPlacement, rulesSchema: loadRulesSchema(), atlas: WATCH_SET_ATLAS,
});
const VANILLA_SET = editorVanillaSet(VANILLA, MAP).set;
const md5 = (v) => createHash('md5').update(stableStringify(v)).digest('hex');

const seedlingDoorOf = (set) => {
    const lab = labSetIdentity({ compileRegionAtlas, stampAtlasIdentity });
    const session = createSetSession(createSeedlingSetAdapter(DEPS), setRecord(set, emptyOverlay()),
        { base: { kind: 'set', set_id: set.set_id } });
    const rep = reportOf(session, DEPS, { compileRegionAtlas: lab.compileRegionAtlas, validateRegionAtlas });
    const door = lab.atlasAtDoor(rep.atlas, rep.rules);
    return { id: rep.rules.region_atlas['1'].atlas_id, atlas: md5(door), rules: md5(rep.rules) };
};
const withTile = () => {
    const s = structuredClone(VANILLA_SET);
    const tiles = s.rooms[10].source.record.layers[0].tiles;
    tiles[0] = [tiles[0][0], tiles[0][1], tiles[0][2] === 48 ? 0 : 48, tiles[0][3]];
    return s;
};
const withTree = () => {
    const s = structuredClone(VANILLA_SET);
    s.rooms[10].source.record.entities.push({ type: 'tree', x: 16, y: 80 });
    return s;
};

describe('the Seedling lab door is byte-equal to base (B4 factoring)', () => {
    /** ⛓ Measured at origin/main 10bab178cf with the pre-B4 `labSetIdentity`: id, and md5s of the door's atlas and the rules. */
    const BASE = {
        vanilla: { id: 'seedling-lab-2730489e', atlas: '24c286e7d82d3da7a2274ec69aae269a', rules: 'a93534218bf9d2a5253a3bb1ef27bb19' },
        tile: { id: 'seedling-lab-db93eb8b', atlas: '83388bbc4ad6b2286562ba893c23c963', rules: 'a7224d945f8671490e2960ec0e8b8091' },
        tree: { id: 'seedling-lab-5b2b3fd2', atlas: '8ef0aee6dbf36f922e0835021385cd98', rules: '913e56417f148a74286700b8f9afb014' },
    };
    it('the vanilla set, one tile changed and one tree added: the same ids, door atlases and rules as before the factoring', () => {
        expect({
            vanilla: seedlingDoorOf(VANILLA_SET), tile: seedlingDoorOf(withTile()), tree: seedlingDoorOf(withTree()),
        }).toEqual(BASE);
    });
});

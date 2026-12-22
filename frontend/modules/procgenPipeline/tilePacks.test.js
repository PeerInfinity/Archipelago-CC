/**
 * A world's file names the packs whose rugs and pillars its rooms brought along, so that they have their pictures (⚖ the
 * maintainer 2026-12-20): written by the pipeline and the APWorld Editor, read by the two views, never by the generator.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { attachJobContent } from '../apworldEditor/regionGenerationRun.js';
import { regenerateRegionEntry } from '../apworldEditor/regionRegenerate.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { recordingContext } from '../mazeRoom/drawOpRecorder.js';
import { drawMazeCompositeRegion, mazeCompositeArtSettled, mazeCompositeStackOf, setMazeCompositeArtIoForTests } from '../mazeRoom/mazeCompositeMap.js';
import { substrateRegistryEntry as MAZE } from '../mazeRoom/mazeRoomLibrary.js';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { MAZE_TILE_PLACEHOLDER } from '../mazeRoom/mazeTileArt.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { appendSphere, importSphereEnvelope } from './sphereSteps.js';
import { grow, pack, payload } from './roomPack.fixture.js';
import { TILE_PACKS_KEY, WORLD_SETTING_KEYS, attachEnvelopeContent, documentTilePacksOf, recordedRegionParamKeys, tilePacksToRecord } from './worldContent.js';

const RUG = { x: 5, y: 1, kind: 'furniture:terrain/rug' };
const MAT = { x: 4, y: 1, kind: 'gone:terrain/mat' };
const maze = (extra) => ({ substrate: 'maze', playable_payload: payload(extra) });
const recorded = (doc) => doc.procgen_metadata['1'][TILE_PACKS_KEY];
const io = (missing = []) => {
    const disk = nodePackIo();
    return {
        ...disk,
        readJson: async (url) => {
            if (missing.some((id) => url.startsWith(`${disk.base}${id}/`))) throw new Error('HTTP 404');
            return disk.readJson(url);
        },
        decode: async () => ({ width: 64, height: 64 }),
        rasterise: async ({ w, h }) => ({ width: w, height: h }),
    };
};

afterEach(() => { setMazeCompositeArtIoForTests(null); vi.restoreAllMocks(); });

describe('what is written', () => {
    it('the packs of the rooms\' special tiles, sorted, once each, without those the world names', () => {
        const rooms = { a: maze({ tileKinds: [RUG, MAT] }), b: maze({ tileKinds: [RUG] }), c: maze(), d: { substrate: 'text_adventure', playable_payload: {} }, e: { substrate: 'maze' } };
        expect(tilePacksToRecord(rooms, {})).toEqual(['furniture', 'gone']);
        expect(tilePacksToRecord(rooms, { exists: ['furniture'] })).toEqual(['gone']);
        expect(tilePacksToRecord(rooms, { content: ['gone'] })).toEqual(['furniture']);
        // the numbers bring no pictures
        expect(tilePacksToRecord(rooms, { numbers: ['furniture'] })).toEqual(['furniture', 'gone']);
        expect(tilePacksToRecord(rooms, { exists: ['furniture'], content: ['gone'] })).toEqual([]);
    });

    it.each(['sphereGrowth', 'shuffledSpiral'])('%s names them, and writes no key without such a tile', async (mode) => {
        expect(recorded(await grow(mode, pack({ Hall: { tileKinds: [RUG] } })))).toEqual(['furniture']);
        const plain = await grow(mode, pack({ Hall: { wall: true } }));
        expect(Object.hasOwn(plain.procgen_metadata['1'], TILE_PACKS_KEY)).toBe(false);
    });

    it('no committed world would change: each names the packs of its special tiles already', () => {
        const presets = fileURLToPath(new URL('../../presets/', import.meta.url));
        let withTiles = 0;
        for (const f of readdirSync(presets, { recursive: true }).filter((name) => name.endsWith('_rules.json'))) {
            const text = readFileSync(`${presets}${f}`, 'utf8');
            if (!text.includes('"tileKinds"')) continue;
            const doc = JSON.parse(text);
            for (const [p, sidecars] of Object.entries(doc.preset_sidecars ?? {})) {
                const rooms = Object.fromEntries(Object.entries(sidecars).filter(([, s]) => s?.substrate === 'maze'));
                withTiles += Object.values(rooms).filter((s) => s.playable_payload?.tileKinds?.length > 0).length;
                expect(tilePacksToRecord(rooms, doc.procgen_metadata?.[p]), f).toEqual(doc.procgen_metadata?.[p]?.[TILE_PACKS_KEY] ?? []);
            }
        }
        expect(withTiles).toBeGreaterThan(0);
    });
});

describe('the APWorld Editor', () => {
    const doc = (extra, meta = { driver: 'sphere-growth' }) => ({
        regions: { 1: {}, 2: {} }, preset_sidecars: { 1: { r: maze(extra), s: maze() }, 2: { t: maze({ tileKinds: [MAT] }) } }, procgen_metadata: { 1: meta, 2: {} },
    });
    const put = (d, region, extra) => {
        const res = applyRulesDocOp(d, { op: 'set-region-sidecar', player: '1', region, entry: maze(extra) });
        expect(res.ok, res.error).toBe(true);
        return res.doc;
    };
    it('works them out again when a room is replaced: added, and gone with the last such tile', () => {
        const before = doc();
        const one = put(before, 'r', { tileKinds: [RUG] });
        expect([recorded(one), recorded(before)]).toEqual([['furniture'], undefined]);
        const two = put(one, 's', { tileKinds: [RUG] });
        expect(recorded(put(two, 'r', {}))).toEqual(['furniture']);
        const none = put(put(two, 'r', {}), 's', {});
        expect(none.procgen_metadata['1']).toEqual(before.procgen_metadata['1']);
        // another player's list is that player's
        expect(none.procgen_metadata['2']).toBe(before.procgen_metadata['2']);
    });
    it('changes no other key, and no slot without a block', () => {
        const before = doc();
        expect(put(before, 'r', { wall: true }).procgen_metadata).toBe(before.procgen_metadata);
        const bare = doc({}, undefined);
        delete bare.procgen_metadata;
        expect(put(bare, 'r', { tileKinds: [RUG] })).not.toHaveProperty('procgen_metadata');
    });
    it.each([
        ['`exists` is no list', (d) => { d.procgen_metadata[1].exists = 'furniture'; }],
        ['a room is null', (d) => { d.preset_sidecars[1].q = null; }],
        ['a special tile is null', (d) => { d.preset_sidecars[1].q = { substrate: 'maze', playable_payload: { tileKinds: [null] } }; }],
    ])('never stops an edit of another room: %s; the list stays as it was, and it is said', (_, spoil) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const before = doc({ tileKinds: [RUG] }, { driver: 'sphere-growth', tilePacks: ['furniture', 'old'] });
        spoil(before);
        expect(recorded(put(before, 's', { wall: true }))).toEqual(['furniture', 'old']);
        expect(warn.mock.calls.flat().join()).toContain("player 1's `tilePacks` list");
    });
    it('a room of a substrate that isn\'t registered: nobody can say, so the list stays', () => {
        const before = doc({ tileKinds: [RUG] }, { driver: 'sphere-growth', tilePacks: ['old'] });
        before.preset_sidecars[1].q = { substrate: 'not-registered', playable_payload: {} };
        expect(recorded(put(before, 's', { wall: true }))).toEqual(['old']);
    });
    it('leaves a document or a key that is put down whole as it was handed in', () => {
        const next = doc({ tileKinds: [RUG] });
        const res = applyRulesDocOp(doc(), { op: 'replace-document', document: next });
        expect(res.ok, res.error).toBe(true);
        expect(recorded(res.doc)).toBeUndefined();
        const key = applyRulesDocOp(doc(), { op: 'set-key', key: 'preset_sidecars', scope: 'player', player: '1', value: next.preset_sidecars['1'] });
        expect(key.ok, key.error).toBe(true);
        expect(recorded(key.doc)).toBeUndefined();
    });
});

describe('the views', () => {
    const world = (tileKinds, tilePacks) => {
        const p = payload({ tileKinds });
        return { region: { substrate: 'maze', playable_payload: MAZE.deserializeWorld(p) }, rules: { procgen_metadata: { 1: tilePacks === undefined ? {} : { tilePacks } } } };
    };
    const boxes = (log) => log.filter((op) => JSON.stringify(op).includes(MAZE_TILE_PLACEHOLDER.color)).length;
    const pictures = (log) => log.filter((op) => JSON.stringify(op).includes('drawImage')).length;
    /** The map cell once everything it asked for is there. */
    const cell = async ({ region, rules }, missing) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        setMazeCompositeArtIoForTests(io(missing));
        let log = [];
        const draw = () => {
            const ctx = recordingContext();
            drawMazeCompositeRegion(ctx, region, { offX: 0, offY: 0, tilePx: 16, source: { rules, playerId: '1' }, requestRedraw: draw });
            log = ctx.__log;
        };
        draw();
        if (rules.procgen_metadata?.[1]?.tilePacks !== undefined || !rules.procgen_metadata?.[1]) {
            // the map draws itself again when a named pack is there
            await vi.waitFor(() => expect(boxes(log) + pictures(log)).toBe(region.playable_payload.tileKinds.size));
        } else {
            await mazeCompositeArtSettled(mazeCompositeStackOf(region, { rules, playerId: '1' }));
            draw();
        }
        return log;
    };
    it('the map draws a rug from the pack the file names; without the name it is a box', async () => {
        const named = await cell(world([RUG], ['furniture']));
        const unnamed = await cell(world([RUG]));
        expect([boxes(named), boxes(unnamed)]).toEqual([0, 1]);
        expect([pictures(named), pictures(unnamed)]).toEqual([1, 0]);
    });
    it.each([
        ['the document has no block', {}],
        ['only another player has one', { procgen_metadata: { 2: { tilePacks: ['meta'] } } }],
    ])('%s: the rug is drawn from its own pack, on the map and in the panel', async (_, rules) => {
        const { region } = world([RUG]);
        const log = await cell({ region, rules });
        expect([boxes(log), pictures(log)]).toEqual([0, 1]);
        const panel = new MazeRoomUI(null, {});
        panel.render = vi.fn();
        panel.setTileArtSourceForTests(io());
        panel._loadedRules = () => ({ rules, player: '1' });
        await vi.waitFor(() => expect(panel._tilePackArt(RUG.kind)?.tileArt).toBeTruthy());
    });
    it('a host that hands in the art without the kinds: the rug is drawn as soon as they are known', async () => {
        const { region } = world([RUG]);
        setMazeCompositeArtIoForTests(io());
        let log = [];
        const draw = () => {
            const ctx = recordingContext();
            drawMazeCompositeRegion(ctx, region, { offX: 0, offY: 0, tilePx: 16, tileArt: null, requestRedraw: draw });
            log = ctx.__log;
        };
        draw();
        await vi.waitFor(() => expect([boxes(log), pictures(log)]).toEqual([0, 1]));
    });
    it('a pack that isn\'t installed costs its own tiles only', async () => {
        const all = await cell(world([RUG, MAT], ['furniture', 'gone']), ['gone']);
        expect([boxes(all), pictures(all)]).toEqual([1, 1]);
    });
    it('a list that is none is ignored, by name', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        for (const bad of ['furniture', [3], ['Bad Id'], { a: 1 }]) {
            warn.mockClear();
            const doc = { procgen_metadata: { 2: { tilePacks: bad } } };
            for (let draw = 0; draw < 3; draw++) expect(documentTilePacksOf(doc, '2')).toEqual([]);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain('player 2\'s `tilePacks` list');
        }
    });
    it('the Maze Room panel asks for the same pack, for its own player, and knows the kind', async () => {
        const panel = new MazeRoomUI(null, {});
        const { region, rules } = world([RUG, MAT], ['furniture']);
        panel.render = vi.fn();
        panel.setTileArtSourceForTests(io());
        panel.world = region.playable_payload;
        panel._loadedRules = () => ({ rules, player: '1' });
        panel.render.mockClear();
        expect(panel._tilePackArt(RUG.kind)).toBeUndefined();
        await vi.waitFor(() => expect(panel.render).toHaveBeenCalled());
        expect(panel._tilePackArt(RUG.kind).tileArt).toBeTruthy();
        expect(Object.keys(panel._declaredTileKinds())).toContain(RUG.kind);
        expect(panel._tilePackArt(MAT.kind)).toBe(null);
        rules.procgen_metadata[2] = {}; // a block without the key: its rooms brought nothing along
        panel._loadedRules = () => ({ rules, player: '2' });
        expect(panel._tilePackArt(RUG.kind)).toBe(null);
    });
});

describe('the generator', () => {
    it('has no setting of that name', () => {
        expect([...WORLD_SETTING_KEYS, ...recordedRegionParamKeys()]).not.toContain(TILE_PACKS_KEY);
    });
    it('appends the same sphere and regenerates the same room, with the list or without', async () => {
        const base = await grow('sphereGrowth', pack({ Hall: {} }), { count: 0, maze: 4 });
        const out = [];
        for (const packs of [null, ['hazards']]) {
            const doc = structuredClone(base);
            if (packs) doc.procgen_metadata['1'][TILE_PACKS_KEY] = packs;
            const { env } = importSphereEnvelope(structuredClone(doc), { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES, playerId: '1' });
            await attachEnvelopeContent(env, nodePackIo());
            await appendSphere(env, { items: ['key_red'] }, {});
            const [region] = Object.entries(doc.preset_sidecars['1']).find(([, s]) => s.substrate === 'maze');
            const made = regenerateRegionEntry(await attachJobContent({ doc, player: '1', region, substrate: 'maze', seed: 7, regionParams: {} }, nodePackIo()));
            expect(env.plan.spheres.at(-1).items).toContain('key_red');
            expect(made.ok, made.threw).toBe(true);
            out.push([JSON.stringify(env.compile.rulesJson), JSON.stringify(made)]);
        }
        expect(out[1]).toEqual(out[0]);
    });
});

/**
 * WHERE THE APP PUTS THE PLAYER FOLLOWS THE ROOMS THE GAME PLAYS (slice `rules-l3-app-landing`). The property, over every
 * committed preset with real Seedling rooms, through the panel's own load:
 *   · a preset that DELIVERS rooms: each door's app landing is the landing the delivered rooms' own reverse link names;
 *   · a preset on the BUILT-IN map: the app's table is the raw map's.
 * And the panel's own wiring of it (`_applyReturnSpawns`), in both arrival orders and after a refused delivery.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { playedRoomsOf } from '../../../scripts/procgen/seedlingPlayedRooms.js';
import { atlasRoomRegions } from '../seedlingDemo/seedlingAtlasCheckTable.js';
import { arrivalStandRefusal } from '../seedlingDemo/seedlingModelOracles.js';
import { patchedMapDocument } from '../seedlingDemo/seedlingSetPatches.js';
import { mapDocumentPath } from './mapDocumentPath.js';
import { levelsOfRecordSet, playedMapDocument, playedReturnSpawns } from './playedMapDocument.js';
import { resolveArrivalSpawn } from './seedlingRegionBinding.js';
import { MAX_RETURN_DISTANCE_TILES, RETURN_LINK_TYPES, returnKey, returnSpawnTable } from './seedlingReturnSpawns.js';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (rel) => JSON.parse(readFileSync(join(FRONTEND, rel), 'utf8'));
const PRESETS = readdirSync(join(FRONTEND, 'presets'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith('seedling'))
    .flatMap((d) => readdirSync(join(FRONTEND, 'presets', d.name)).map((s) => `presets/${d.name}/${s}/${s}_rules.json`))
    .filter((f) => existsSync(join(FRONTEND, f)))
    .map((f) => ({ f, rules: readJson(f) }))
    .filter(({ rules }) => rules.region_atlas?.['1'] && atlasRoomRegions(rules, '1').length > 0);
const exitsOf = (rules) => Object.entries(rules.preset_sidecars['1'])
    .filter(([, s]) => s.substrate === 'flash_seedling')
    .flatMap(([region, s]) => (s.playable_payload.exits ?? []).map((e) => ({ region, world: s.playable_payload, e })));
/** The landings the document's OWN links name for a door (independent of `returnSpawnTable`): nearest reverse link(s). */
function ownLandings(doc, level, tile) {
    const size = doc.tile_size;
    const linksOf = (n) => (doc.levels.find((l) => l.level === n)?.entities ?? []).filter((x) => RETURN_LINK_TYPES.includes(x.type));
    const doors = linksOf(level).filter((d) => Math.floor(d.x / size) === tile[0] && Math.floor(d.y / size) === tile[1]);
    return doors.flatMap((d) => {
        const backs = linksOf(Number(d.attrs.to)).filter((b) => Number(b.attrs.to) === level && Number(d.attrs.to) !== level)
            .map((b) => ({ x: Number(b.attrs.playerx), y: Number(b.attrs.playery) }))
            .map((p) => ({ ...p, d: Math.hypot(p.x - d.x, p.y - d.y) }))
            .filter((p) => p.d <= MAX_RETURN_DISTANCE_TILES * size).sort((p, q) => p.d - q.d);
        return backs.filter((p) => p.d === backs[0].d).map((p) => `${p.x},${p.y}`);
    });
}

describe('the app\'s landings are the played rooms\' own', () => {
    it('both kinds of preset are committed (neither half below is vacuous)', async () => {
        const sets = await Promise.all(PRESETS.map(async ({ rules }) => (await playedRoomsOf(rules)).set !== null));
        expect(new Set(sets)).toEqual(new Set([true, false]));
    });

    it.each(PRESETS)('$f', async ({ rules }) => {
        const { mapDoc, set, returnSpawns } = await playedRoomsOf(rules);
        const raw = readJson(mapDocumentPath(rules, '1').path);
        if (!set) {
            expect(mapDoc).toEqual(raw);
            expect(returnSpawns).toEqual(returnSpawnTable(raw));
            return;
        }
        let checked = 0;
        for (const { region, world, e } of exitsOf(rules)) {
            const own = ownLandings(mapDoc, world.level, (e.exit_tiles ?? [e.entrance_tile])[0]);
            if (own.length === 0) continue;
            const at = resolveArrivalSpawn(world, { exit_id: e.exit_id }, returnSpawns);
            expect(own, `${region}/${e.exit_id}`).toContain(`${at.x},${at.y}`);
            checked += 1;
        }
        expect(checked).toBeGreaterThan(0);
        // where the raw map answers something else, the player stands in the played room, and that spot is the patched map's
        const patched = returnSpawnTable(patchedMapDocument(raw));
        const moved = exitsOf(rules).map(({ region, world, e }) => ({ world, id: `${region}/${e.exit_id}`,
            was: resolveArrivalSpawn(world, { exit_id: e.exit_id }, returnSpawnTable(raw)),
            now: resolveArrivalSpawn(world, { exit_id: e.exit_id }, returnSpawns),
            fixed: resolveArrivalSpawn(world, { exit_id: e.exit_id }, patched) }))
            .filter(({ was, now }) => was.x !== now.x || was.y !== now.y);
        expect(moved.length, 'the delivered rooms move a landing (else this row proves nothing)').toBeGreaterThan(0);
        for (const m of moved) {
            const room = mapDoc.levels.find((l) => l.level === m.world.level);
            expect(arrivalStandRefusal(room, m.now.x, m.now.y), m.id).toBeNull();
            expect([m.now.x, m.now.y], m.id).toEqual([m.fixed.x, m.fixed.y]);
        }
    });
});

describe('playedMapDocument', () => {
    const doc = { tile_size: 16, levels: [{ level: 0, entities: [] }] };
    it('nothing delivered: the document itself', () => { expect(playedMapDocument(doc, null)).toBe(doc); });
    it('a delivered set: its records by position, the rest of the document kept', () => {
        const set = { set_id: 's', rooms: [{ source: { record: { level: 9, entities: [{ type: 'x' }] } } }] };
        expect(playedMapDocument(doc, set)).toEqual({ tile_size: 16, levels: [{ level: 0, entities: [{ type: 'x' }] }] });
    });
    it('a room with no record is refused by name', () => {
        expect(() => levelsOfRecordSet({ set_id: 's', rooms: [{ name: 'r', source: { embed: 'a' } }] }))
            .toThrow('the delivered level set "s": rooms[0] "r" is not record-sourced (source: ["embed"])');
    });
});

/* ── the panel's wiring: the real methods on a bare panel, the glue's binding a recorder ── */
const binding = { setReturnSpawns: vi.fn() };
vi.mock('./index.js', async (orig) => ({ ...(await orig()), getSeedlingRegionGlue: () => ({ binding }) }));

describe('the panel hands the binding the played rooms\' table', () => {
    const link = (x, y, to, playerx, playery) => ({ type: 'teleporter', x, y, attrs: { to: String(to), playerx: String(playerx), playery: String(playery) } });
    const rooms = (px) => [{ level: 0, entities: [link(0, 0, 1, 16, 16)] }, { level: 1, entities: [link(0, 0, 0, px, 0)] }];
    const doc = { tile_size: 16, levels: rooms(16) };
    const set = { set_id: 'delivered', rooms: rooms(0).map((record) => ({ source: { record } })) };
    const last = () => binding.setReturnSpawns.mock.calls.at(-1)?.[0].get(returnKey(0, 0, 0)).x;
    let panel;
    beforeEach(async () => {
        binding.setReturnSpawns.mockClear();
        const { FlashPanelUI } = await import('./flashPanelUI.js');
        panel = Object.assign(Object.create(FlashPanelUI.prototype), { _panelLog: () => {} });
    });

    it('the map first, then the delivery; and the delivery first, then the map', () => {
        panel._returnSpawnMap = { doc, path: 'p', source: 's' };
        panel._applyReturnSpawns();
        expect(last()).toBe(16);
        panel._seedlingRealSet = set;
        panel._seedlingDelivery = { state: 'armed' };
        panel._applyReturnSpawns();
        expect(last()).toBe(0);

        panel._returnSpawnMap = null;
        binding.setReturnSpawns.mockClear();
        panel._applyReturnSpawns();
        expect(binding.setReturnSpawns).not.toHaveBeenCalled();
        panel._returnSpawnMap = { doc, path: 'p', source: 's' };
        panel._applyReturnSpawns();
        expect(last()).toBe(0);
    });
    it('a refused delivery leaves the game on the built-in map', () => {
        Object.assign(panel, { _returnSpawnMap: { doc, path: 'p', source: 's' }, _seedlingRealSet: set, _seedlingDelivery: { state: 'refused' } });
        panel._applyReturnSpawns();
        expect(last()).toBe(16);
    });
    it('the same rooms through the helper', () => {
        expect(playedReturnSpawns(doc, set).get(returnKey(0, 0, 0)).x).toBe(0);
        expect(playedReturnSpawns(doc, null)).toEqual(returnSpawnTable(doc));
    });
});

/**
 * A room that goes back into a world is not closed while an object or a note of it has no free tile (⚖ the maintainer
 * 2026-12-22, 639edeb2, question 2 = A): for the Procgen Pipeline and the APWorld Editor, whatever took the tile.
 */
import { describe, expect, it } from 'vitest';
import { inspectRegionRoom } from '../apworldEditor/regionRoundTrip.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { LAB_DESTINATIONS, assertLoad } from '../procgenCore/labProtocol.js';
import { openPipelineRoom } from '../procgenPipeline/pipelineRoomEdit.js';
import { grow, pack, payload } from '../procgenPipeline/roomPack.fixture.js';
import { createMazeEditAdapter } from './mazeEditAdapter.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';
import { createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { mazeSetBindings } from './mazeSetLab.js';
import { freeFloorCells } from './mazeThings.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const adapter = createMazeEditAdapter({ tileKinds: () => ({ 'my:rug': { base: 'floor', pass: 'walkable' } }) });
const sign = { id: 's', x: 2, y: 1, kind: 'object', concept: 'my:object/sign', name: 'Old sign', color: '#c4c9d2', symbol: 'S', description: 'd', says: 's' };
const note = { ...sign, id: 'n', x: 3, y: 1, kind: 'info', concept: 'my:info/note', name: 'Torn note' };
const wall = (x, y) => ({ op: 'setTile', x, y, tile: 'wall' });
const floor = (x, y) => ({ op: 'setTile', x, y, tile: 'floor' });
const rug = (x, y) => ({ op: 'setTileKind', x, y, kind: 'my:rug' });
const button = (x, y) => ({ op: 'setMechButton', x, y, latch: false, signal: null });
const COVERS = { 'a wall': wall, 'a rug': rug };
/** The room with a wall on every free cell on which none of `things` stands. */
function crowded(things) {
    const p = payload({ things });
    for (const c of freeFloorCells(p)) if (!things.some((t) => t.x === c.x && t.y === c.y)) p.tiles[c.y * p.width + c.x] = 1;
    return p;
}
/** The lab, as its page wires it: `p` as region_2_3 of a world, handed over by the panel named in `destination`. */
function lab(p, destination) {
    const ctx = { regionId: 'region_2_3', payload: p };
    const { session } = mazeRegionRoundTrip.open(ctx);
    const sent = structuredClone(session.record.entries[0].payload);
    const set = createSetSession(createMazeSetAdapter(), setRecord(session.record));
    const room = createEditSession(adapter, deserializeMazeWorldWithKinds(sent));
    const { adapterFns } = mazeSetBindings({ openedForWorld: () => (destination ? { destination, payload: sent } : null) });
    return {
        room,
        does: (...ops) => { for (const op of ops) { const r = room.apply(op); expect(r.ok, r.description).toBe(true); } },
        close: () => {
            try { adapterFns.closeRoomSession(set, room, 0); return null; } catch (e) { return adapterFns.closeRefusalText(e, set, room, 0); }
        },
        inWorld: () => mazeRegionRoundTrip.savePayload(set.record(), ctx).payload,
        inSet: () => set.record().library.entries[0].payload,
    };
}
const NOT_CLOSED = 'Room 0 ("region_2_3") was not closed, and your edits are still open. ';
const refusal = (name) => `${NOT_CLOSED}No free tile is left for "${name}". Free a floor tile first.`;

describe.each(LAB_DESTINATIONS)('a room going back to: %s', (destination) => {
    it.each(Object.entries(COVERS))('%s on the last free tile: the room stays open, with its edit', (_, cover) => {
        const l = lab(crowded([sign]), destination);
        const before = JSON.stringify(l.inSet());
        l.does(cover(2, 1));
        expect(l.close()).toBe('Room 0 ("region_2_3") was not closed, and your edits are still open. No free tile is left for "Old sign". Free a floor tile first.');
        expect(JSON.stringify(l.inSet())).toBe(before);
        expect(l.room.ops()).toHaveLength(1);
    });
    it.each(Object.entries(COVERS))('%s: a tile freed, it closes and the object is in the world', (_, cover) => {
        const l = lab(crowded([sign]), destination);
        l.does(cover(2, 1), floor(4, 1));
        expect(l.close()).toBe(null);
        expect(l.inWorld().things).toEqual([{ ...sign, x: 4, y: 1 }]);
    });
    it.each(Object.entries(COVERS))('%s: UNDO brings the free tile back, and it closes', (_, cover) => {
        const l = lab(crowded([sign]), destination);
        l.does(cover(2, 1));
        l.room.undo();
        expect(l.close()).toBe(null);
        expect(l.inWorld().things).toEqual([sign]);
    });
    it('two without a tile: the first is named, and the second once the first has one', () => {
        const l = lab(crowded([sign, note]), destination);
        l.does(wall(2, 1), wall(3, 1));
        expect(l.close()).toBe(refusal('Old sign'));
        l.does(floor(4, 1));
        expect(l.close()).toBe(refusal('Torn note'));
        l.does(floor(5, 1));
        expect(l.close()).toBe(null);
        expect(l.inWorld().things.map((t) => t.name)).toEqual(['Old sign', 'Torn note']);
    });
    it('an object without a name is "something"', () => {
        const { name: _name, ...unnamed } = sign;
        const l = lab(crowded([unnamed]), destination);
        l.does(wall(2, 1));
        expect(l.close()).toBe(refusal('something'));
    });
    it('a room that came with its object on a covered tile stays open too, until a tile is freed', () => {
        const p = crowded([sign]);
        p.tiles[p.width + 2] = 1;
        const l = lab(p, destination);
        expect(l.close()).toBe(refusal('Old sign'));
        l.does(floor(4, 1));
        expect(l.close()).toBe(null);
        expect(l.inWorld().things).toEqual([{ ...sign, x: 4, y: 1 }]);
    });
    it('a view-only room closes: nobody can free a tile in it, and the original goes back', () => {
        const p = crowded([sign]);
        p.tiles[p.width + 2] = 1;
        p.exits = p.exits.map((e) => ({ ...e, side: null }));
        const l = lab(p, destination);
        expect(l.close()).toBe(null);
        expect(l.inWorld()).toEqual(p);
    });
});

it('both reasons at once: the free tile is asked for first, then the part', () => {
    const l = lab(crowded([sign]), 'pipeline');
    l.does(button(2, 1));
    expect(l.close()).toBe(refusal('Old sign'));
    l.does(floor(4, 1));
    expect(l.close()).toBe(`${NOT_CLOSED}It can't be used in a generated world: it would lose its buttons.`);
});

it('a part that the pipeline would refuse closes for the APWorld Editor, as before', () => {
    const l = lab(payload({ things: [sign] }), 'apworld-editor');
    l.does(button(5, 1));
    expect(l.close()).toBe(null);
    expect(l.inSet().buttons).toHaveLength(1);
});

it('a room of a set, which goes into no world, closes with its waiting object', () => {
    const l = lab(crowded([sign]), null);
    l.does(wall(2, 1));
    expect(l.close()).toBe(null);
    expect(l.inSet().things).toEqual([sign]);
});

it('neither panel hands over such a room: the APWorld Editor\'s Edit is off for it, and the pipeline\'s room has no such thing any more', async () => {
    const p = crowded([sign]);
    p.tiles[p.width + 2] = 1;
    const doc = await grow('sphereGrowth', pack({ Hall: {} }));
    const [name, sidecar] = Object.entries(doc.preset_sidecars['1']).find(([, e]) => e.substrate === 'maze');
    const ok = await inspectRegionRoom(doc, '1', name);
    const cell = freeFloorCells(sidecar.playable_payload)[0];
    const { fogEnabled, ...room } = sidecar.playable_payload; // the file's own order
    sidecar.playable_payload = { ...room, things: [{ id: sign.id, ...cell, kind: sign.kind, concept: sign.concept, name: sign.name }], fogEnabled };
    const seated = await inspectRegionRoom(doc, '1', name);
    sidecar.playable_payload.tiles[cell.y * sidecar.playable_payload.width + cell.x] = 1;
    const covered = await inspectRegionRoom(doc, '1', name);
    expect([ok.ok, seated.ok, covered.ok], seated.why).toEqual([true, true, false]);

    const live = substrateRegistryEntry.deserializeWorld(structuredClone(p));
    const piped = await openPipelineRoom({ region_id: 'r', substrate: 'maze', cell: { gx: 0, gy: 0 }, playable_payload: live, exits: live.exits, entrance: live.entrance, extracted_rules: substrateRegistryEntry.extractPathsAndObstacles(live, { regionId: 'r' }) });
    expect(piped.ok, piped.why).toBe(true);
    expect(piped.session.record.entries[0].payload.things).toBeUndefined();
});

it('each panel says where the room goes back to, in a load the lab takes', async () => {
    const world = await grow('sphereGrowth', pack({ Hall: {} }));
    const name = Object.keys(world.preset_sidecars['1']).find((n) => world.preset_sidecars['1'][n].substrate === 'maze');
    const inspection = await inspectRegionRoom(world, '1', name);
    expect(inspection.ok, inspection.why).toBe(true);
    const live = substrateRegistryEntry.deserializeWorld(structuredClone(world.preset_sidecars['1'][name].playable_payload));
    const piped = await openPipelineRoom({ region_id: name, substrate: 'maze', cell: { gx: 0, gy: 0 }, playable_payload: live, exits: live.exits, entrance: live.entrance, extracted_rules: substrateRegistryEntry.extractPathsAndObstacles(live, { regionId: name }) });
    expect(piped.ok, piped.why).toBe(true);
    expect([inspection.session.destination, piped.session.destination]).toEqual(['apworld-editor', 'pipeline']);
    for (const { destination } of [inspection.session, piped.session]) {
        expect(() => assertLoad({ substrate: 'maze', iframeId: 'x', payload: {}, destination })).not.toThrow();
    }
});

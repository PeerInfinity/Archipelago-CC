/**
 * ERASED STAYS ERASED (⚖ the maintainer 2026-12-24): what a person erases in the maze lab stays erased after CLOSE, for every
 * Edit button. `mazeRegionRoundTrip.restamp`: a field the lab got and left out was erased; one it never got comes back.
 * The committed rooms are `mazeErasedStaysErased.slow.test.js`'s.
 */
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildSidecarOp, inspectRegionRoom, sidecarOf } from '../apworldEditor/regionRoundTrip.js';
import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { createEditSession, rectCopy, rectPasteOps } from '../procgenCore/editCore.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { EDIT_DOORS, lostUnedited, visitRoom } from './mazeEditDoors.fixture.js';
import { stepsToFarthestGround } from './mazeGeometry.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { labRoundTrip } from './mazeLoadedRoomDoor.js';
import { clone, handRoom, presetRooms } from './mazePressWalk.fixture.js';
import { fieldsGiven, mazeRegionRoundTrip, restamp } from './mazeRegionRoundTrip.js';
import './mazeRoomLibrary.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const ROOM = handRoom(['##########', 'P........X', '#........#', '#........#', '#........#', '##########']);
const presetDoc = (game) => JSON.parse(readFileSync(new URL(`../../presets/${game}/AP_1/AP_1_rules.json`, import.meta.url), 'utf8'));
const did = (s, ops) => { for (const op of ops) { const r = s.apply(op); expect(r, r.description).toMatchObject({ ok: true }); } };
const erase = (x, y) => [{ op: 'clearEntity', x, y, thingsFirst: true }];
const WALL = [{ op: 'setTile', x: 6, y: 3, tile: 'wall' }];
const button = (x, y) => ({ op: 'setMechButton', x, y, latch: false, signal: null });
const signalOf = (s) => { did(s, [button(8, 4)]); const [b] = Object.values(s.record().buttonLib); return b.holds ?? b.latch; };
const strike = (feature) => ({ field: 'action_lib', put: () => [{ op: 'setStruck', x: 4, y: 3, feature, action: 'strike_1', item: 'Sword', key: null }] });

/** Each kind: the field it lives in, the ops that place one, and those that erase it (Erase at (4,3) by default). */
const KINDS = {
    block: { field: 'blocks', put: () => [{ op: 'setBlock', x: 4, y: 3 }] },
    button: { field: 'buttons', put: () => [button(4, 3)] },
    'arrow trap': { field: 'traps', put: (s) => [{ op: 'setArrowTrap', x: 4, y: 3, id: null, signal: signalOf(s), fires: 'while_active', lane: ['4,3'] }] },
    pulser: { field: 'pulsers', put: (s) => [{ op: 'setPulser', x: 4, y: 0, signal: signalOf(s), reach: ['4,1'] }], gone: erase(4, 0) },
    'trap that pulls': { field: 'pulls', put: () => [{ op: 'setPull', x: 4, y: 3, item: 'Dark Suit' }] },
    'place where blocks sink': { field: 'block_sinks', put: () => [{ op: 'toggleSink', x: 4, y: 3 }] },
    'one-sided lock': { field: 'entry_gates', put: () => [{ op: 'setSidedLock', x: 4, y: 3, side: 'W', item: 'Shield' }] },
    'entry gate': { field: 'entry_gates', put: () => [{ op: 'setEntryGate', x: 4, y: 3, dir: 'N', gate: null }], gone: [{ op: 'clearEntryGate', x: 4, y: 3, dir: 'N' }] },
    rock: strike('rock'),
    pole: strike('pole'),
    rope: strike('rope'),
    'moving hazard': { field: 'hazards', put: () => [{ op: 'setMovingHazard', x: 4, y: 3, shape: 'linear', length: 2, dir: 'E' }] },
};
const placed = ({ put }) => labRoundTrip('r', ROOM, (s) => did(s, put(s)));

afterEach(() => vi.restoreAllMocks());

describe('the last one of its kind, erased beside another edit, stays away', () => {
    /** ⛔ MUTANT: `restamp` copies back a field the lab got. */
    it.each(Object.entries(KINDS))('%s, in the Maze Room panel', (_, kind) => {
        const room = placed(kind);
        expect(room[kind.field]).toBeDefined();
        const back = labRoundTrip('r', room, (s) => did(s, [...(kind.gone ?? erase(4, 3)), ...WALL]));
        expect(back[kind.field]).toBeUndefined();
        expect(back.tiles[3 * back.width + 6]).toBe(1);
        // an erased thing leaves nothing behind that a later visit would trip over
        expect(labRoundTrip('r', back)).toEqual(back);
    });

    it('a character', () => {
        const room = { ...ROOM, things: [{ id: 't', x: 4, y: 3, kind: 'character', concept: 'c', name: 'Cat' }] };
        for (const door of Object.keys(EDIT_DOORS)) {
            expect(visitRoom('r', room, door).saved.things, door).toEqual(room.things);
            expect(visitRoom('r', room, door, (s) => did(s, erase(4, 3))).saved, door).not.toHaveProperty('things');
        }
    });

    it('over three visits: placed, erased, placed again', () => {
        const { put } = KINDS.block;
        for (const from of [ROOM, placed(KINDS.button)]) {
            const one = labRoundTrip('r', from, (s) => did(s, put(s)));
            const two = labRoundTrip('r', one, (s) => did(s, erase(4, 3)));
            expect(two).not.toHaveProperty('blocks');
            expect(labRoundTrip('r', two, (s) => did(s, put(s))).blocks).toEqual(one.blocks);
        }
    });

    it('placed and erased in one visit leaves the room as it was, by both ways in', () => {
        for (const door of Object.keys(EDIT_DOORS)) {
            const { saved } = visitRoom('r', ROOM, door, (s) => did(s, [...KINDS.block.put(s), ...erase(4, 3)]));
            expect(saved, door).toEqual(visitRoom('r', ROOM, door).saved);
        }
    });
});

/** The APWorld Editor's own Edit button on a room of a world: its check, the lab, CLOSE, and the edit it makes of the save. */
describe('through the APWorld Editor, a visit later (⚖ the maintainer 2026-12-24: it shows the whole room)', () => {
    const REGION = 'region_1_1';
    const roomIn = (doc) => sidecarOf(doc, '1', REGION).playable_payload;
    async function edit(doc, ops, region = REGION) {
        const inspection = await inspectRegionRoom(doc, '1', region);
        expect(inspection.ok, inspection.why).toBe(true);
        const set = createSetSession(createMazeSetAdapter(), { library: inspection.session.record, overlay: {} });
        const lab = createEditSession(mazeSetRoomEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
        did(lab, typeof ops === 'function' ? ops(lab) : ops);
        closeRoomSession(set, lab, 0);
        const { op, error } = await buildSidecarOp({ saved: set.record(), inspection });
        expect(error).toBeUndefined();
        const applied = applyRulesDocOp(structuredClone(doc), op);
        expect(applied.ok, applied.description).toBe(true);
        return applied.doc;
    }
    const world = () => presetDoc('procgen_maze');
    /** The signal of the room's button, placed at (5,3) if there is none yet. */
    const press = (s) => { if (!s.record().buttons?.size) did(s, [button(5, 3)]); return Object.values(s.record().buttonLib)[0].holds; };
    // the room's free floor: (6,1), (6,2), (6,3) and (5,3); (5,1) and (4,3) are wall
    const at = {
        block: (x, y) => () => [{ op: 'setBlock', x, y }],
        button: (x, y) => () => [button(x, y)],
        'arrow trap': (x, y) => (s) => [{ op: 'setArrowTrap', x, y, id: null, signal: press(s), fires: 'while_active', lane: [`${x},${y}`] }],
        'trap that pulls': (x, y) => () => [{ op: 'setPull', x, y, item: 'Dark Suit' }],
        'place where blocks sink': (x, y) => () => [{ op: 'toggleSink', x, y }],
        'one-sided lock': (x, y) => () => [{ op: 'setSidedLock', x, y, side: 'S', item: 'Shield' }],
        'entry gate': (x, y) => () => [{ op: 'setEntryGate', x, y, dir: 'N', gate: null }],
        rock: (x, y) => () => [{ op: 'setStruck', x, y, feature: 'rock', action: 'strike_1', item: 'Sword', key: null }],
        pole: (x, y) => () => [{ op: 'setStruck', x, y, feature: 'pole', action: 'strike_1', item: 'Sword', key: null }],
        rope: (x, y) => () => [{ op: 'setStruck', x, y, feature: 'rope', action: 'strike_1', item: 'Sword', key: null }],
    };
    const has = (list, x, y) => (list ?? []).some((o) => o.x === x && o.y === y);
    const listOf = (name, room) => (KINDS[name].field === 'action_lib' ? room.obstacles : room[KINDS[name].field]);
    const eraser = (name, x, y) => (name === 'entry gate' ? [{ op: 'clearEntryGate', x, y, dir: 'N' }] : erase(x, y));

    /** ⛔ MUTANT: a room opened from the APWorld Editor is captured without what the lab placed in it. */
    it.each(Object.keys(at))('a %s: it closes again, a second one keeps the first, and erased it is gone', async (name) => {
        const one = await edit(world(), at[name](6, 1));
        expect(has(listOf(name, roomIn(one)), 6, 1)).toBe(true);
        expect(roomIn(await edit(one, []))).toEqual(roomIn(one));

        const [x, y] = name === 'trap that pulls' ? [5, 3] : [6, 2]; // the tile beside such a trap belongs to it
        const two = roomIn(await edit(one, at[name](x, y)));
        expect([has(listOf(name, two), 6, 1), has(listOf(name, two), x, y)]).toEqual([true, true]);

        const gone = roomIn(await edit(one, eraser(name, 6, 1)));
        expect(has(listOf(name, gone), 6, 1)).toBe(false);
        if (name !== 'arrow trap') expect(gone).toEqual(roomIn(await edit(world(), []))); // nothing of it is left, a lock's closed sides neither
    });

    /**
     * WhiteCastle, BlackCastle, WhiteCastleVault, BlackCastleVault and CreditsRoomFarSide (⚖ the maintainer 2026-12-24: their button comes on).
     * ⛔ MUTANT: the save writes a room's entry gates in another order, which kept it off.
     */
    it('rooms with their own entry gates open, and closed without an edit the world is the same byte for byte', async () => {
        const doc = presetDoc('tile_kinds_demo');
        const gated = Object.entries(doc.preset_sidecars['1']).filter(([, e]) => e.playable_payload?.entry_gates?.length);
        expect(gated.length).toBeGreaterThan(0);
        for (const [region] of gated) expect(JSON.stringify(await edit(doc, [], region)), region).toBe(JSON.stringify(doc));
    });

    it('a pulser: the same, on a wall', async () => {
        const pulser = (x, y, reach) => (s) => [{ op: 'setPulser', x, y, signal: press(s), reach: [reach] }];
        const one = await edit(world(), pulser(5, 1, '6,1'));
        expect(roomIn(one).pulsers).toHaveLength(1);
        expect(roomIn(await edit(one, []))).toEqual(roomIn(one));
        expect(roomIn(await edit(one, erase(5, 1)))).not.toHaveProperty('pulsers');
        expect(roomIn(await edit(one, pulser(5, 2, '6,2'))).pulsers).toHaveLength(2);
    });
});

describe('what the lab never got comes back', () => {
    it('what counts as given is what the lab was handed, by both ways in', () => {
        for (const [door, opts] of Object.entries(EDIT_DOORS)) {
            for (const [name, kind] of Object.entries(KINDS)) {
                const room = placed(kind);
                expect([...fieldsGiven(room, { regionId: 'r', ...opts })].sort(), `${door}: ${name}`)
                    .toEqual(Object.keys(visitRoom('r', room, door).given).sort());
            }
        }
    });

    /** ⛔ MUTANT: `restamp` drops what is missing from the save without asking what the lab got. */
    it('fog, mana, a hand rule, an empty list, and a field nobody knows', () => {
        const extra = {
            fogEnabled: false, manaEnabled: true, loopModeMana: true, unknown_field: { a: [1] }, blocks: [], hazards: [],
            hand_rules: [{ id: 'h', at: { x: 4, y: 3 }, opens_from: null, covers: [], rule: { rule: 'False_' } }],
        };
        for (const door of Object.keys(EDIT_DOORS)) {
            const { saved } = visitRoom('r', { ...ROOM, ...extra }, door, (s) => did(s, WALL));
            expect(saved, door).toMatchObject(extra);
        }
    });

    /** ⛔ MUTANT: `NEVER_ERASED` is not asked. */
    it('which region owns each cell of a level is never lost, given to the lab or not', () => {
        const shared = { key: 'k', regions: ['r'], rows: Array(6).fill('A'.repeat(10)), entrances: { r: { x: 0, y: 1 } }, links: {} };
        const room = { ...ROOM, shared_world: shared };
        for (const door of Object.keys(EDIT_DOORS)) {
            expect(visitRoom('r', room, door, (s) => did(s, WALL)).saved.shared_world, door).toEqual(shared);
        }
        // a room with exits inside is handed over with it, and captured without it once the last of them is gone
        expect(restamp(clone(ROOM), room, new Set(Object.keys(room))).shared_world).toEqual(shared);
    });

    /** ⛔ MUTANTS: `arrival`, `consumableTiles`, `manaTiles` or `loopModeMana` is not in `NEVER_ERASED`. */
    it('where the room is entered, its Loop mode pickups and its Loop mode price, when another room is pasted over it in the lab', () => {
        // one pickup is under the pasted room's wall, the other on its floor
        const kept = {
            arrival: 'zone', consumableTiles: [{ x: 3, y: 2, substrate: 'omsi', type: 'gold', count: 2 }], manaTiles: [{ x: 5, y: 2, amount: 7 }],
            loopModeMana: true,
        };
        const room = { ...ROOM, ...kept };
        const other = handRoom(['##########', 'P........X', '#..#.....#', '#........#', '#........#', '##########']);
        for (const [door, opts] of Object.entries(EDIT_DOORS)) {
            const ctx = { regionId: 'r', payload: room, ...opts };
            const { record } = mazeRegionRoundTrip.open(ctx, opts).session;
            const adapter = createMazeSetAdapter();
            const set = createSetSession(adapter, { library: record, overlay: emptyMazeOverlay() });
            did(set, [{ op: 'add-room', payload: other, name: 'other' }]);
            did(set, [rectPasteOps(adapter, set.record(), rectCopy(adapter, set.record(), { x: 1, y: 0, w: 1, h: 1 }), 0, 0)]);
            const { payload } = mazeRegionRoundTrip.savePayload(set.record(), ctx);
            expect(payload.tiles[2 * payload.width + 3], door).toBe(1);
            expect(payload, door).toMatchObject(kept);
            expect(payload.longestShortestPath, door).toBe(stepsToFarthestGround(deserializeMazeWorldWithKinds(payload)));
            expect(visitRoom('r', payload, door).saved, door).toEqual(payload); // and the room opens again
        }
    });

    /** ⛔ MUTANT: the capture's refusal is let through, or counts as "everything was given". */
    it('a room whose capture fails: everything comes back, with a warning and no refusal', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const room = placed(KINDS.block);
        const ctx = { regionId: 'r', payload: room, captureDeps: LAB_CAPTURE_DEPS };
        const { record } = mazeRegionRoundTrip.open(ctx, ctx).session;
        const { blocks: _, ...edited } = record.entries[0].payload;
        const broken = { ...LAB_CAPTURE_DEPS, serialize: () => { throw new Error('no capture'); } };
        const back = mazeRegionRoundTrip.savePayload({ library: { entries: [{ payload: edited }] } }, { ...ctx, captureDeps: broken });
        expect(back.payload.blocks).toEqual(room.blocks);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('no capture');
    });
});

describe('entry gates beside a tile that can be entered from some sides only', () => {
    const [id, demo] = presetRooms('tile_kinds_demo').find(([, p]) => p.entry_gates?.length);
    const taken = new Set([demo.entrance, ...demo.exits, ...demo.items, ...demo.obstacles, ...demo.tileKinds].map((e) => `${e.x},${e.y}`));
    const i = demo.tiles.findIndex((t, at) => t === 0 && !taken.has(`${at % demo.width},${Math.floor(at / demo.width)}`));
    const own = { x: i % demo.width, y: Math.floor(i / demo.width), dir: 'N', gate: null };
    const has = (gates, g) => (gates ?? []).some((o) => o.x === g.x && o.y === g.y && o.dir === g.dir);

    /** ⛔ MUTANT: the document's gates are merged back in although the lab got them. */
    it('a gate of its own that is erased stays away, and the tile keeps its gates, by both ways in', () => {
        const room = { ...demo, entry_gates: [...demo.entry_gates, own] };
        for (const door of Object.keys(EDIT_DOORS)) {
            const { given, saved } = visitRoom(id, room, door, (s) => did(s, [{ op: 'clearEntryGate', x: own.x, y: own.y, dir: own.dir }]));
            expect(has(given.entry_gates, own), door).toBe(true);
            expect(has(saved.entry_gates, own), door).toBe(false);
            expect(demo.entry_gates.every((g) => has(saved.entry_gates, g)), door).toBe(true);
        }
    });

});

describe('an unedited visit loses nothing the lab got', () => {
    it.each(Object.keys(EDIT_DOORS))('%s: rooms with what no committed room carries', (door) => {
        const rare = {
            hazards: [{ shape: 'linear', length: 2, tiles: [{ x: 4, y: 3 }, { x: 5, y: 3 }], cycleLength: 2 }],
            consumableTiles: [{ x: 2, y: 2, substrate: 'omsi', type: 'gold', count: 3 }],
            manaTiles: [{ x: 3, y: 2, amount: 5 }],
            arrival: 'zone',
        };
        // the hand-made room lacks the two fields that every save works out; a room saved once has them
        const once = (room) => visitRoom('r', room, door).saved;
        const room = once({ ...ROOM, ...rare, fogEnabled: true });
        expect(visitRoom('r', room, door).given).toMatchObject(rare);
        expect(lostUnedited('r', room, door)).toEqual([]);
        for (const [name, kind] of Object.entries(KINDS)) expect(lostUnedited('r', once(placed(kind)), door), name).toEqual([]);
    });
});

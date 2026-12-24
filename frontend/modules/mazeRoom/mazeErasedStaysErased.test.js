/**
 * ERASED STAYS ERASED (⚖ the maintainer 2026-12-24): what a person erases in the maze lab stays erased after CLOSE, for every
 * Edit button. `mazeRegionRoundTrip.restamp`: a field the lab got and left out was erased; one it never got comes back.
 * The committed rooms are `mazeErasedStaysErased.slow.test.js`'s.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { rectCopy, rectPasteOps } from '../procgenCore/editCore.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { EDIT_DOORS, lostUnedited, visitRoom } from './mazeEditDoors.fixture.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { labRoundTrip } from './mazeLoadedRoomDoor.js';
import { clone, handRoom, presetRooms } from './mazePressWalk.fixture.js';
import { fieldsGiven, mazeRegionRoundTrip, restamp } from './mazeRegionRoundTrip.js';
import { createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';

const [PANEL, EDITOR] = Object.keys(EDIT_DOORS);
const ROOM = handRoom(['##########', 'P........X', '#........#', '#........#', '#........#', '##########']);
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
    'moving hazard': { field: 'hazards', put: () => [{ op: 'setMovingHazard', x: 4, y: 3, shape: 'linear', length: 2, dir: 'E' }], both: true },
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

    it.each(Object.entries(KINDS).filter(([, k]) => k.both))('%s, in the APWorld Editor', (_, kind) => {
        const { saved } = visitRoom('r', placed(kind), EDITOR, (s) => did(s, [...erase(4, 3), ...WALL]));
        expect(saved[kind.field]).toBeUndefined();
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

describe('what the lab never got comes back', () => {
    /** ⛔ MUTANT: "what the lab got" worked out with the other door's capture. */
    it.each(Object.entries(KINDS).filter(([, k]) => !k.both && k.field !== 'action_lib'))(
        'the APWorld Editor does not get a %s, so another edit there keeps it', (_, kind) => {
            const room = placed(kind);
            const { given, saved } = visitRoom('r', room, EDITOR, (s) => did(s, WALL));
            expect(given).not.toHaveProperty(kind.field);
            expect(saved[kind.field]).toEqual(room[kind.field]);
        });

    it('what counts as given is what the lab was handed, by both ways in', () => {
        for (const [door, opts] of Object.entries(EDIT_DOORS)) {
            for (const [name, kind] of Object.entries(KINDS).filter(([, k]) => k.field !== 'action_lib')) {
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

    /** ⛔ MUTANTS: `arrival`, `consumableTiles` or `manaTiles` is not in `NEVER_ERASED`. */
    it('where the room is entered and its Loop mode pickups, when another room is pasted over it in the lab', () => {
        // one pickup is under the pasted room's wall, the other on its floor
        const kept = {
            arrival: 'zone', consumableTiles: [{ x: 3, y: 2, substrate: 'omsi', type: 'gold', count: 2 }], manaTiles: [{ x: 5, y: 2, amount: 7 }],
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

    /** ⛔ MUTANT: the merge is dropped for every room. */
    it('a gate the lab did not get is kept when the edit brings the first such tile', () => {
        const { tileKinds: _k, entry_gates: _g, ...plain } = demo;
        const room = { ...plain, entry_gates: [own] };
        const ctx = { regionId: id, payload: room };
        expect(mazeRegionRoundTrip.open(ctx).session.record.entries[0].payload).not.toHaveProperty('entry_gates');
        const edited = { ...clone(plain), tileKinds: demo.tileKinds, entry_gates: demo.entry_gates };
        const { payload } = mazeRegionRoundTrip.savePayload({ library: { entries: [{ payload: edited }] } }, ctx);
        expect([own, ...demo.entry_gates].every((g) => has(payload.entry_gates, g))).toBe(true);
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
        if (door === PANEL) for (const [name, kind] of Object.entries(KINDS)) expect(lostUnedited('r', once(placed(kind)), door), name).toEqual([]);
    });
});

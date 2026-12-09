/**
 * nesRom/packWorld — a maze world as the bytes the NES engine reads, and back
 * (plan §2 "Room and tile data", README § Data layout).
 *
 * `packWorld(rules)` = feature check → `deserializeMazeWorld` per room →
 * manifest (ids by name) → one data blob → `manifest.rom_id` =
 * `romIdFor(game, blob)` (manifest.js says what is hashed). `unpackWorld(bytes)` reads the blob
 * into flat, C-shaped tables (typed arrays and integers), which is what
 * `packedStepper.js` runs on. `describeUnpacked(tables, manifest)` puts the
 * names back, only so the round-trip test can hold the result equal to the
 * maze's own world.
 *
 * ── Data layout, format version 1 (all multi-byte fields little-endian) ──
 *
 * Header, 32 bytes at offset 0:
 *   0x00 4  magic           ASCII "APMZ"
 *   0x04 1  format_version  1 (the engine refuses any other at boot)
 *   0x05 1  reserved        0
 *   0x06 2  room_count      rooms = regions, ids 1..room_count
 *   0x08 2  item_count      local item ids 1..item_count
 *   0x0A 2  location_count  ids 1..location_count (tombstones included: sizes the bit arrays)
 *   0x0C 2  exit_count
 *   0x0E 2  entrance_count
 *   0x10 2  gate_count
 *   0x12 2  start_entrance  entrance id (spec §8)
 *   0x14 2  goal_item       local item id whose receipt is the goal; 0 = no item goal
 *   0x16 2  off_rooms       room table
 *   0x18 2  off_items       item table
 *   0x1A 2  off_entrances   entrance table
 *   0x1C 2  off_gates       gate offset table
 *   0x1E 2  off_bytecode    rule bytecode (ruleBytecode.js), gate offsets are relative to it
 *
 * Room table: room_count × 8 bytes, room id r at index r-1:
 *   +0 u8 width   +1 u8 height   (width × height ≤ 256: a cell index fits a byte)
 *   +2 u8 entrance_x  +3 u8 entrance_y   (the room's own entrance cell)
 *   +4 u16 off_walls     1 bit per cell, cell i = y*width + x is byte i>>3, bit i&7 (LSB first); 1 = wall
 *   +6 u16 off_overlay   u8 n, then n × 6-byte entries sorted by (cell, kind)
 * Overlay entry (6 bytes): u8 cell, u8 kind, u16 arg, u16 arg2
 *   kind 1 GATE      arg = gate id                         arg2 = 0
 *   kind 2 LOCATION  arg = location id                     arg2 = vanilla item id (0 = another player's)
 *   kind 3 EXIT      arg = exit id                         arg2 = vanilla entrance id
 *   One cell may carry several entries (a door on a key's cell: procgen_maze AP_3 region_1_1 (2,3)).
 * Item table: item_count × 1 byte: max_count.
 * Entrance table: entrance_count × 4 bytes: u16 room id, u8 x, u8 y.
 * Gate offset table: gate_count × u16, the gate's code offset within the bytecode.
 * Bytecode: the gates' code, back to back (ruleBytecode.js § Encoding).
 */
import { TILE_FLOOR, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { checkWorldFeatures, ENGINE_FEATURES_V1 } from './features.js';
import { readMazeRules } from './worldInput.js';
import { buildManifest, hex32, romIdFor } from './manifest.js';
import { compileGateTable } from './ruleBytecode.js';
import { canonicalJson } from './hash.js';

import {
    DATA_FORMAT_VERSION, DATA_MAGIC, ENTRANCE_ENTRY_BYTES, HEADER_BYTES,
    KIND_EXIT, KIND_GATE, KIND_LOCATION, OVERLAY_ENTRY_BYTES, ROOM_ENTRY_BYTES,
} from './dataFormat.js';

export {
    DATA_FORMAT_VERSION, DATA_MAGIC, ENTRANCE_ENTRY_BYTES, HEADER_BYTES,
    KIND_EXIT, KIND_GATE, KIND_LOCATION, OVERLAY_ENTRY_BYTES, ROOM_ENTRY_BYTES,
};

class Writer {
    constructor() { this.bytes = []; }
    get at() { return this.bytes.length; }
    u8(v) {
        if (!Number.isInteger(v) || v < 0 || v > 0xFF) throw new Error(`packWorld: ${v} does not fit a byte`);
        this.bytes.push(v);
    }
    u16(v) {
        if (!Number.isInteger(v) || v < 0 || v > 0xFFFF) throw new Error(`packWorld: ${v} does not fit 16 bits`);
        this.bytes.push(v & 0xFF, v >> 8);
    }
    patch16(at, v) { this.bytes[at] = v & 0xFF; this.bytes[at + 1] = v >> 8; }
    raw(arr) { for (const b of arr) this.u8(b); }
}

/**
 * Pack a rules.json (one player). Throws, naming room and feature, when the
 * world needs a feature `engineFeatures` lacks.
 * @returns {{ bytes: Uint8Array, manifest, ids, sizes, input, built }}
 */
export function packWorld(rules, opts = {}) {
    const player = String(opts.player ?? '1');
    checkWorldFeatures(rules?.preset_sidecars?.[player] ?? {}, opts.engineFeatures ?? ENGINE_FEATURES_V1);
    const input = readMazeRules(rules, player);
    const built = buildManifest(input, { previous: opts.previous ?? null });
    const { manifest, ids, exitTable, gatesByRoom, locationCells } = built;
    const itemIdOf = (name) => ids.items.get(name);
    const gateCode = compileGateTable(manifest.gates, itemIdOf);

    const roomNames = manifest.regions.filter((r) => !r.retired);
    if (roomNames.length !== manifest.regions.length) throw new Error('packWorld: a retired room (region tombstone) is not packed in v1');

    const w = new Writer();
    // header, offsets patched below
    for (const c of DATA_MAGIC) w.u8(c.charCodeAt(0));
    w.u8(DATA_FORMAT_VERSION);
    w.u8(0);
    w.u16(manifest.regions.length);
    w.u16(manifest.items.length);
    w.u16(manifest.locations.length);
    w.u16(manifest.exits.length);
    w.u16(manifest.entrances.length);
    w.u16(manifest.gates.length);
    w.u16(manifest.start_entrance);
    w.u16(manifest.goal.kind === 'item' ? manifest.goal.item : 0);
    const offAt = w.at;
    for (let i = 0; i < 5; i++) w.u16(0);

    const sizes = { header: HEADER_BYTES };
    const offRooms = w.at;
    for (let i = 0; i < roomNames.length * ROOM_ENTRY_BYTES; i++) w.u8(0);
    sizes.room_table = w.at - offRooms;

    const offItems = w.at;
    for (const it of manifest.items) w.u8(Math.min(255, it.max_count ?? 0));
    sizes.item_table = w.at - offItems;

    const offEntrances = w.at;
    const entranceByName = new Map(exitTable.entrances.map((e) => [e.name, e]));
    for (const e of manifest.entrances) {
        const ent = e.retired ? null : entranceByName.get(e.name);
        w.u16(ent ? ids.regions.get(ent.region) : 0);
        w.u8(ent ? ent.x : 0);
        w.u8(ent ? ent.y : 0);
    }
    sizes.entrance_table = w.at - offEntrances;

    const offGates = w.at;
    for (const o of gateCode.offsets) w.u16(o);
    sizes.gate_table = w.at - offGates;
    const offBytecode = w.at;
    w.raw(gateCode.bytecode);
    sizes.bytecode = w.at - offBytecode;

    const exitsByRoom = new Map();
    for (const e of exitTable.exits) {
        if (!exitsByRoom.has(e.region)) exitsByRoom.set(e.region, []);
        exitsByRoom.get(e.region).push(e);
    }
    const locsByRoom = new Map();
    for (const [name, c] of locationCells) {
        if (!locsByRoom.has(c.room)) locsByRoom.set(c.room, []);
        locsByRoom.get(c.room).push({ name, ...c });
    }

    sizes.walls = 0;
    sizes.overlays = 0;
    for (const r of roomNames) {
        const world = input.rooms.get(r.name);
        const { width, height } = world;
        if (width * height > 256) throw new Error(`packWorld: room ${r.name} has ${width * height} cells, over 256`);
        const entryAt = offRooms + (r.id - 1) * ROOM_ENTRY_BYTES;
        w.bytes[entryAt] = width;
        w.bytes[entryAt + 1] = height;
        w.bytes[entryAt + 2] = world.entrance.x;
        w.bytes[entryAt + 3] = world.entrance.y;

        const offWalls = w.at;
        const wallBytes = new Uint8Array((width * height + 7) >> 3);
        for (let i = 0; i < width * height; i++) {
            const t = world.tiles[i];
            if (t !== TILE_FLOOR && t !== TILE_WALL) throw new Error(`packWorld: room ${r.name} cell ${i} has tile ${t}`);
            if (t === TILE_WALL) wallBytes[i >> 3] |= 1 << (i & 7);
        }
        w.raw(wallBytes);
        sizes.walls += w.at - offWalls;

        const cell = (x, y) => y * width + x;
        const entries = [];
        for (const g of gatesByRoom.get(r.name) ?? []) entries.push([cell(g.x, g.y), KIND_GATE, ids.gates.get(g.key), 0]);
        for (const l of locsByRoom.get(r.name) ?? []) entries.push([cell(l.x, l.y), KIND_LOCATION, l.id, l.vanillaItem]);
        for (const e of exitsByRoom.get(r.name) ?? []) {
            entries.push([cell(e.x, e.y), KIND_EXIT, ids.exits.get(e.name), ids.entrances.get(e.entrance)]);
        }
        entries.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        if (entries.length > 255) throw new Error(`packWorld: room ${r.name} has ${entries.length} overlay entries, over 255`);
        const offOverlay = w.at;
        w.u8(entries.length);
        for (const [c, kind, arg, arg2] of entries) { w.u8(c); w.u8(kind); w.u16(arg); w.u16(arg2); }
        sizes.overlays += w.at - offOverlay;

        w.patch16(entryAt + 4, offWalls);
        w.patch16(entryAt + 6, offOverlay);
    }
    if (w.at > 0xFFFF) throw new Error(`packWorld: data is ${w.at} bytes, over 64 KB`);
    [offRooms, offItems, offEntrances, offGates, offBytecode].forEach((o, i) => w.patch16(offAt + i * 2, o));
    sizes.total = w.at;
    const bytes = Uint8Array.from(w.bytes);
    // last: rom_id over (game, these bytes); nothing above reads it
    manifest.rom_id = hex32(romIdFor(manifest.game, bytes));
    return { bytes, manifest, ids, sizes, input, built };
}

/**
 * Read a data blob into flat tables. Refuses a wrong magic or format version.
 * Rooms are indexed by id - 1; per-room overlay columns are typed arrays.
 */
export function unpackWorld(bytes) {
    const u16 = (o) => bytes[o] | (bytes[o + 1] << 8);
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== DATA_MAGIC) throw new Error(`unpackWorld: magic "${magic}" is not ${DATA_MAGIC}`);
    if (bytes[4] !== DATA_FORMAT_VERSION) throw new Error(`unpackWorld: format version ${bytes[4]} is not ${DATA_FORMAT_VERSION}`);
    const t = {
        formatVersion: bytes[4],
        roomCount: u16(0x06),
        itemCount: u16(0x08),
        locationCount: u16(0x0A),
        exitCount: u16(0x0C),
        entranceCount: u16(0x0E),
        gateCount: u16(0x10),
        startEntrance: u16(0x12),
        goalItem: u16(0x14),
    };
    const offRooms = u16(0x16), offItems = u16(0x18), offEntrances = u16(0x1A), offGates = u16(0x1C), offBytecode = u16(0x1E);
    t.rooms = [];
    for (let r = 0; r < t.roomCount; r++) {
        const e = offRooms + r * ROOM_ENTRY_BYTES;
        const width = bytes[e], height = bytes[e + 1];
        const offWalls = u16(e + 4), offOverlay = u16(e + 6);
        const walls = new Uint8Array(width * height);
        for (let i = 0; i < width * height; i++) walls[i] = (bytes[offWalls + (i >> 3)] >> (i & 7)) & 1;
        const n = bytes[offOverlay];
        const ov = { n, cell: new Uint8Array(n), kind: new Uint8Array(n), arg: new Uint16Array(n), arg2: new Uint16Array(n) };
        for (let i = 0; i < n; i++) {
            const o = offOverlay + 1 + i * OVERLAY_ENTRY_BYTES;
            ov.cell[i] = bytes[o]; ov.kind[i] = bytes[o + 1]; ov.arg[i] = u16(o + 2); ov.arg2[i] = u16(o + 4);
        }
        t.rooms.push({ width, height, entranceX: bytes[e + 2], entranceY: bytes[e + 3], walls, overlay: ov });
    }
    t.itemMax = new Uint8Array(t.itemCount + 1);
    for (let i = 0; i < t.itemCount; i++) t.itemMax[i + 1] = bytes[offItems + i];
    t.entranceRoom = new Uint16Array(t.entranceCount + 1);
    t.entranceX = new Uint8Array(t.entranceCount + 1);
    t.entranceY = new Uint8Array(t.entranceCount + 1);
    for (let i = 0; i < t.entranceCount; i++) {
        const o = offEntrances + i * ENTRANCE_ENTRY_BYTES;
        t.entranceRoom[i + 1] = u16(o); t.entranceX[i + 1] = bytes[o + 2]; t.entranceY[i + 1] = bytes[o + 3];
    }
    t.gateOffset = new Uint16Array(t.gateCount + 1);
    for (let i = 0; i < t.gateCount; i++) t.gateOffset[i + 1] = u16(offGates + i * 2);
    t.bytecode = bytes.subarray(offBytecode, offBytecode + (t.rooms.length ? u16(offRooms + 4) - offBytecode : bytes.length - offBytecode));
    return t;
}

/**
 * Names back on unpacked tables, for comparison with the maze's own worlds:
 * `Map<roomName, { width, height, tiles: Int8Array, entrance, exits: [{exitName, x, y, targetRegion}],
 *   obstacles: Map<"x,y", ruleKey[]>, items: Map<"x,y", itemName>, itemLocationNames: Map<"x,y", name> }>`.
 */
export function describeUnpacked(t, manifest) {
    const byId = (table) => new Map(table.map((e) => [e.id, e]));
    const regions = byId(manifest.regions), items = byId(manifest.items), locations = byId(manifest.locations);
    const exits = byId(manifest.exits), gates = byId(manifest.gates);
    const out = new Map();
    t.rooms.forEach((room, i) => {
        const name = regions.get(i + 1).name;
        const tiles = new Int8Array(room.width * room.height);
        for (let c = 0; c < tiles.length; c++) tiles[c] = room.walls[c] ? TILE_WALL : TILE_FLOOR;
        const v = { width: room.width, height: room.height, tiles, entrance: { x: room.entranceX, y: room.entranceY },
            exits: [], obstacles: new Map(), items: new Map(), itemLocationNames: new Map() };
        for (let k = 0; k < room.overlay.n; k++) {
            const c = room.overlay.cell[k];
            const x = c % room.width, y = Math.floor(c / room.width);
            const pk = `${x},${y}`;
            const arg = room.overlay.arg[k], arg2 = room.overlay.arg2[k];
            if (room.overlay.kind[k] === KIND_GATE) {
                if (!v.obstacles.has(pk)) v.obstacles.set(pk, []);
                v.obstacles.get(pk).push(canonicalJson(gates.get(arg).rule));
            } else if (room.overlay.kind[k] === KIND_LOCATION) {
                v.itemLocationNames.set(pk, locations.get(arg).name);
                if (arg2) v.items.set(pk, items.get(arg2).name);
            } else if (room.overlay.kind[k] === KIND_EXIT) {
                const e = exits.get(arg);
                const target = regions.get(t.entranceRoom[arg2]).name;
                v.exits.push({ exitName: e.name.slice(name.length + 1), x, y, targetRegion: target });
            }
        }
        out.set(name, v);
    });
    return out;
}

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
 * ── Data layout, format version 7 (all multi-byte fields little-endian) ──
 *
 * Header, 72 bytes at offset 0:
 *   0x00 4  magic           ASCII "APMZ"
 *   0x04 1  format_version  7 (the engine refuses any other at boot)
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
 *   ── v2, the art (chr.js) ──
 *   0x20 2  off_palettes    32 bytes: the 4 background then the 4 sprite sub-palettes, 4 NES colours each
 *                           (byte 0 of each = the shared backdrop), in the PPU's $3F00 order
 *   0x22 2  off_metatiles   5 × look_count (v6: by column): every look's tile TL, then TR, BL, BR (CHR indices), then
 *                           its sub-palette 0..3
 *   0x24 2  off_chr         chr_tiles × 16: 2bpp tiles (8 bytes plane 0, 8 bytes plane 1); tile 0 is blank
 *   0x26 2  chr_tiles       1..256
 *   0x28 2  off_item_looks  item_count × 1: the look of item id i at index i-1 (0 = none)
 *   0x2A 2  off_loc_looks   location_count × 1: the look the location's cell shows while unchecked (0 = none)
 *   0x2C 1  look_count      looks are ids 1..look_count; 0 = no look
 *   0x2D 1  look_floor      the fixed looks (chr.js FIXED_LOOKS); equal recipes share an id
 *   0x2E 1  look_wall
 *   0x2F 1  look_exit
 *   0x30 1  look_entrance
 *   0x31 1  look_player
 *   ── v3, the item actions (S7) ──
 *   0x32 1  action_names    the world's distinct action ids, sorted (a room's action names its index 1..); 0 = no room
 *                           has item actions: no facing, no strike, and every v3 table below is absent (offsets 0)
 *   0x33 1  start_count     how many starting items follow the item table (0 = none)
 *   0x34 2  off_room_ext    room_count × 6 bytes (ROOM_EXT_BYTES), room id r at index r-1:
 *                           +0 u8 start_facing (0 N, 1 E, 2 S, 3 W; 0xFF = the room has no item actions: no facing)
 *                           +1 u8 n_actions   +2 u16 off_actions   +4 u16 off_rocks (0 = none)
 *   0x36 4  look_facing     the player's look facing N, E, S, W (0 = the plain player look; chr.js)
 *   0x3A 2  off_action_menu the pause menu's action entries (0 = no item actions): action_names × u16 icon item id
 *                           (1-based name order), then u8 wait_look, u8 marker_look (chr.js). ⚖ the maintainer 2026-12-14
 *                           bdd7c58b / 58f0a8b1 / c99a6f27: an action shows as its item's look; an action of several
 *                           items as the first of them no one-item action shows (Seedling's ghost sword: the Fusion);
 *                           Wait is an entry of its own (wait_look); '>' marks the selection (marker_look)
 *   ── v4, blocks, sinks and buttons (S8) ──
 *   0x3C 2  off_room_blocks 0 = no room has a block, a sink or a button; else 4 looks (u8 walk block, u8 struck block,
 *                           u8 button up, u8 button down; chr.js, 0 = none of that kind), then room_count × 8 bytes
 *                           (ROOM_BLOCKS_BYTES), room id r at index r-1: +0 u16 off_blocks (u8 n, n × 4: u16 cell, u8 flags (bit 0 walk-pushed),
 *                           u8 push_mask (bit k: the room's action k pushes it the way the player faces)), +2 u16
 *                           off_buttons (u8 n, n × 7: u16 cell, u8 token (1-based; 0 = holds none), u8 flags (bit 0
 *                           latch), u8 latch event item id (0 = none), v7 u16 check), +4 u16 off_sinks (a cell bitset
 *                           as the walls'; 0 = none), v7 +6 u16 off_openers (u8 n, n × 8: the key-side locks, below); each offset 0 when the room has none. Right after the room records:
 *                           ceil(gate_count / 8) bytes, bit id-1 = the gate's rule names a token (the ROM evaluates it
 *                           whatever gate_mode says: the host cannot see which buttons are pressed)
 *   0x3E 1  token_count     the world's tokens (manifest `tokens`), ids item_count + 1 .. item_count + token_count in
 *                           the rule bytecode; item_count + token_count ≤ 255
 *   0x3F 1  reserved        0
 *   ── v5, the shared level world and entry gates (S9) ──
 *   0x40 2  off_shared      0 = no shared world; else room_count × u8 world index (0 = none), u8 n_worlds, n_worlds ×
 *                           u16 off_world; a world: u8 n_members, n × u16 region id (member index i + 1), then
 *                           width × height bytes: the member index owning each cell (0 = no news, the maze's '.').
 *                           Every member's room record (walls, overlay; its own entrance cell), item-action record and
 *                           block record are its carrier's: one world, one visit. Walking onto a cell another member
 *                           owns is a CROSSING (spec §6.2: CROSS_TAKEN), not an exit
 *   ── v7, opened obstacles (S11) ──
 *   0x42 2  off_check_items 0 = no obstacle reports opening; else location_count × u8: the event item of a check an
 *                           opened obstacle reports (0 = an ordinary location). A ROM with no host grants it itself
 *   ── S15, arrow traps ──
 *   0x44 2  off_armed_palettes 0 = no room has an arrow trap; else 16 bytes: the background palettes while a room's lanes
 *                           are armed (off_palettes' own = while they are silent). S17: or no pull; else also a room's
 *                           pulls live (and inert): one block, a room has lanes or pulls
 *   ── S17, pulls ──
 *   0x46 2  off_pulls       0 = no room has a pull; else u8 n, n × (u16 the room's off_walls, u16 its table). A table: u8
 *                           traps (at most 8), traps × 12 bytes: u16 cell, u8 x, u8 y, u16 gate id (its clearance), u16
 *                           off_disc, u16 off_range (cell bitsets as the walls'; the disc holds the trap's cell; a trap
 *                           without a range has its disc), u16 off_steps (u8 n, n × (u16 the cell stepped onto, u8 mask:
 *                           bits 0-3 = the moves (N E S W) that PASS, bits 4-7 = those the trap YIELDS)). The rule:
 *                           packedStepper `pullStep`. A trap's index is its bit in the state's `armed` byte
 *
 * Room table: room_count × 8 bytes, room id r at index r-1:
 *   +0 u8 width   +1 u8 height   (a cell index is a u16 since v6; width × height ≤ 4096, the engine's tables)
 *   +2 u8 entrance_x  +3 u8 entrance_y   (the room's own entrance cell)
 *   +4 u16 off_walls     1 bit per cell, cell i = y*width + x is byte i>>3, bit i&7 (LSB first); 1 = wall
 *   +6 u16 off_overlay   u8 n, then n × 8-byte runs (v6) in the order of (first cell, kind)
 * Overlay run (8 bytes): u8 y, u8 x, u8 length, u8 kind, u16 arg, u16 arg2: the same entry on `length` cells of row y
 * from column x rightwards (a location is always length 1)
 *   kind 1 GATE      arg = gate id                         arg2 = the gate's look (v2; 0 = none: a plain logic gate off an exit; on an exit, the exit-blocked look, S4b)
 *   kind 2 LOCATION  arg = location id                     arg2 = vanilla item id (0 = another player's)
 *   kind 3 EXIT      arg = exit id                         arg2 = vanilla entrance id
 *   kind 5 ENTRY     arg = the gate id (0 = no entry at all)   arg2 = the moves it stands on (bit d: moving d, 0 N .. 3 W)
 *     an entry gate (v5): a move onto the cell by a move in arg2 is refused unless the gate is open (the maze's
 *     `shutEntryAt`); a block is never pushed onto it by such a move (`hasEntryGate`), whether open or not
 *   kind 6 OPEN      arg = the check (location id) reported when a step enters the cell (v7)    arg2 = 0
 *   kind 7 LANE      arg = the token of the room's trap group, + 256 = armed while it is NOT held   arg2 = the look (S15)
 *     a floor cell of an arrow trap's lane: a step that would end on it while the group is armed is refused; one group a
 *     room (features.js `trapLimits`). A lane's wall cells have no entry: they stay plain wall
 *   kind 8 PULL      arg = 0                               arg2 = the look (S17): a cell a pull reaches, or a trap's own
 *   kind 4 ROCK      arg = the rock's index in the room's rock list (v3)   arg2 = 0
 *     a struck obstacle's cell; it also carries the obstacle's GATE entry (its clearance rule and look), which is open
 *     while the rock is broken (this visit)
 *   One cell may carry several entries (a door on a key's cell: procgen_maze AP_3 region_1_1 (2,3)).
 * Item table: item_count × 1 byte: max_count; then start_count × 1 byte: the item ids the player starts with (an id as
 * often as it is held). The ROM gives them only when no host answers (VANILLA): a host sends them itself.
 * Entrance table: entrance_count × 4 bytes: u16 room id, u8 x, u8 y.
 * Gate offset table: gate_count × u16, the gate's code offset within the bytecode.
 * Bytecode: the gates' code, back to back (ruleBytecode.js § Encoding).
 * Then the rooms' wall maps and overlays, then the art blocks in header order (palettes, metatiles, item
 * looks, location looks, CHR).
 * v3, after the CHR, only when action_names > 0: the room ext table, then per room with actions its action list
 * (n_actions × 5: u8 name index, u16 off_code (an absolute data offset: the action's needed items as rule bytecode,
 * TRUE when it needs none), u16 off_footprint (absolute: N, E, S, W, each u8 n then n × (s8 dx, s8 dy)); the
 * `footprint`, else the faced cell), the codes and footprints (equal ones shared), and its rock list:
 * u8 n_rocks, then per rock u16 at_cell (the canonical cell its broken state is recorded at, `at` or its own cell),
 * u8 through_mask (bit k: the room's action k strikes it through its cells: struck_by and not named in struck_from),
 * u8 n_stances, v7 u16 check (the check its breaking reports, 0 = none), then n_stances × (u16 cell, u8 facing, u8 action
 * index k): the struck_from stances.
 *
 * v7, a KEY-SIDE LOCK (the maze's `sidedOpeners`), 8 bytes: u16 stand cell, u16 gate id (its clearance), u8 token, u8
 * event item id, u16 check. A step that ends on, or left, the stand cell with the gate open opens it for the visit: its
 * bit in the room's latched set is n_buttons + its index, its token is held, its check is reported. A rule that asks
 * for the event is also met by the token.
 *
 * v4, after the item actions, only when a room has a block, a sink or a button: the room block records, the token
 * gate bits, then per room its block list, button list and sink bitset.
 *
 * The art is part of the world data, so it is inside rom_id (manifest.js): a colour change gives a new id.
 * It is not in data_version (the id tables), which only moves when an id's meaning does.
 */
import { TILE_FLOOR, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { checkWorldFeatures, ENGINE_FEATURES_V1 } from './features.js';
import { readMazeRules } from './worldInput.js';
import { buildManifest, hex32, openedToken, openEvents, romIdFor } from './manifest.js';
import { struckButtons } from './strikeTokens.js';
import { ABSENT_ITEM, clearanceRule, compileGateTable, compileRule } from './ruleBytecode.js';
import { sharedWorldOwnerAt } from '../mazeRoom/mazeRoomEngine.js';
import { canonicalJson } from './hash.js';

import { buildArt } from './chr.js';

import {
    CHR_TILE_BYTES, DATA_FORMAT_VERSION, DATA_MAGIC, ENTRANCE_ENTRY_BYTES, HEADER_BYTES,
    KIND_EXIT, KIND_GATE, KIND_LOCATION, METATILE_ENTRY_BYTES, OVERLAY_ENTRY_BYTES, PALETTE_BYTES, ROOM_ENTRY_BYTES,
    KIND_ROCK, ROOM_EXT_BYTES, ACTION_ENTRY_BYTES, FACING_NAMES, NO_FACING, MAX_ROOM_ACTIONS, MAX_ROOM_ROCKS,
    ROOM_BLOCKS_BYTES, BLOCK_ENTRY_BYTES, BLOCK_WALK, BUTTON_ENTRY_BYTES, BUTTON_LATCH, BUTTON_STRUCK, MAX_ROOM_BLOCKS, MAX_ROOM_BUTTONS,
    NO_CELL, KIND_ENTRY, KIND_OPEN, KIND_LANE, KIND_PULL, PULL_ENTRY_BYTES, LANE_UNLESS, BG_PALETTE_BYTES, ENGINE_MAX_CELLS, OPENER_ENTRY_BYTES, ROCK_HEAD_BYTES,
} from './dataFormat.js';
import { actionItems, DEFAULT_FACING, hasItemActions, sidedOpeners } from '../mazeRoom/mazeRoomEngine.js';
import { LATCH_EVENT_PLAYED } from './features.js';

export {
    CHR_TILE_BYTES, DATA_FORMAT_VERSION, DATA_MAGIC, ENTRANCE_ENTRY_BYTES, HEADER_BYTES,
    KIND_EXIT, KIND_GATE, KIND_LOCATION, METATILE_ENTRY_BYTES, OVERLAY_ENTRY_BYTES, PALETTE_BYTES, ROOM_ENTRY_BYTES,
    KIND_ROCK, ROOM_EXT_BYTES, ACTION_ENTRY_BYTES, FACING_NAMES, NO_FACING, MAX_ROOM_ACTIONS, MAX_ROOM_ROCKS,
    ROOM_BLOCKS_BYTES, BLOCK_ENTRY_BYTES, BLOCK_WALK, BUTTON_ENTRY_BYTES, BUTTON_LATCH, MAX_ROOM_BLOCKS, MAX_ROOM_BUTTONS,
    NO_CELL, KIND_ENTRY, KIND_OPEN, ENGINE_MAX_CELLS, OPENER_ENTRY_BYTES, ROCK_HEAD_BYTES,
};

/**
 * v6: a room's overlay entries `[cell, kind, arg, arg2]` (sorted by cell) as runs `{ y, x, len, kind, arg, arg2 }`: equal
 * entries on consecutive cells of one row. A location is never joined (each is one cell's own), and gates on cells of
 * different rocks are not (a rock broken this visit opens its own cells: the engine asks a run's first cell for all of
 * it). S22: a GATE run also passes over wall cells between two of its cells: a wall refuses before its gates are read, a
 * block sinks without reading them, and a wall has its own look. In the order of their first cells, so the runs of a row are together and the first gate of a cell stays first.
 */
export function overlayRuns(entries, width, isWall = () => false) {
    const rockAt = new Map(entries.filter((e) => e[1] === KIND_ROCK).map((e) => [e[0], e[2]]));
    const runs = [];
    const last = new Map();
    for (const [c, kind, arg, arg2] of entries) {
        const y = Math.floor(c / width), x = c % width, k = `${kind}|${arg}|${arg2}|${kind === KIND_GATE ? rockAt.get(c) ?? '' : ''}`;
        const o = last.get(k);
        if (o && kind !== KIND_LOCATION && o.y === y && o.x + o.len === x) { o.len += 1; continue; }
        if (o && kind === KIND_GATE && !rockAt.has(c) && o.y === y) {
            let to = o.x + o.len;
            while (to < x && isWall(y * width + to)) to++;
            if (to === x) { o.len = x + 1 - o.x; continue; }
        }
        const run = { y, x, len: 1, kind, arg, arg2 };
        runs.push(run);
        last.set(k, run);
    }
    return runs;
}

/**
 * v4: one room's blocks, buttons and sinks, read off the maze world (`deserializeMazeWorld`'s `blocks`, `blockLib`,
 * `buttons`, `buttonLib`, `blockSinks`), in cell order. `null` when the room has none of them.
 * `blocks`: `[{ cell, walk, pushMask }]` (pushMask bit k = the room's action k, `roomItemActions`' sorted ids, moves it);
 * `buttons`: `[{ cell, token, latch, event }]` (token = the manifest token's name, event = the latch event item's name or
 * null; S20: a rope or a pole whose token the room reads has `rock`, its index in `roomItemActions`' rocks); `sinks`: sorted cells; `openers` (v7): the key-side locks `[{ stand, obstacleId, event }]`, in the maze's order
 * (one may open another: `noteLatches` takes them in turn).
 */
export function roomBlocks(world, room = 'room') {
    const blockCount = world.blocks?.size ?? 0, buttonCount = world.buttons?.size ?? 0, sinkCount = world.blockSinks?.size ?? 0;
    const sided = sidedOpeners(world);
    const struck = struckButtons(world);
    if (blockCount + buttonCount + sinkCount + sided.length + struck.length === 0) return null;
    if (world.width * world.height > ENGINE_MAX_CELLS) throw new Error(`packWorld: room ${room} has ${world.width * world.height} cells, over ${ENGINE_MAX_CELLS}`);
    const ci = (pk) => { const [x, y] = pk.split(',').map(Number); return y * world.width + x; };
    if (world.pulsers?.length) throw new Error(`packWorld: room ${room} has pulsers (not packed)`);
    const actionIds = hasItemActions(world) ? Object.keys(world.actionLib).sort() : [];
    const blocks = [...(world.blocks ?? new Map())].map(([pk, kind]) => {
        const e = world.blockLib ? world.blockLib[kind] : { walk: true, struckBy: [], pulsed: false, wake: null };
        if (!e) throw new Error(`packWorld: room ${room} block at ${pk} has no kind entry`);
        if (e.pulsed || e.wake) throw new Error(`packWorld: room ${room} block kind ${kind} is ${e.pulsed ? 'pulsed' : 'woken'} (not packed)`);
        let pushMask = 0;
        for (const id of e.struckBy) {
            const k = actionIds.indexOf(id);
            if (k < 0) throw new Error(`packWorld: room ${room} block kind ${kind} is struck by ${id}, not an action of the room`);
            const push = world.actionLib[id].push ?? 'facing';
            if (push !== 'facing') throw new Error(`packWorld: room ${room} action ${id} pushes "${push}" (not packed)`);
            pushMask |= 1 << k;
        }
        return { cell: ci(pk), walk: e.walk, pushMask };
    }).sort((a, b) => a.cell - b.cell);
    const buttons = [...(world.buttons ?? new Map())].map(([pk, id]) => {
        const e = world.buttonLib?.[id] ?? {};
        const event = e.latch?.event ?? null;
        if (event !== null && !LATCH_EVENT_PLAYED) throw new Error(`packWorld: room ${room} button ${id} latches by an event "${event}" (not packed: buttons:latch_event)`);
        return { cell: ci(pk), token: typeof e.holds === 'string' && e.holds !== '' ? e.holds : null, latch: !!e.latch, event };
    }).sort((a, b) => a.cell - b.cell);
    const sinks = [...(world.blockSinks ?? new Set())].map(ci).sort((a, b) => a - b);
    if (blocks.length > MAX_ROOM_BLOCKS) throw new Error(`packWorld: room ${room} has ${blocks.length} blocks, over ${MAX_ROOM_BLOCKS}`);
    if (buttons.length > MAX_ROOM_BUTTONS) throw new Error(`packWorld: room ${room} has ${buttons.length} buttons, over ${MAX_ROOM_BUTTONS}`);
    const openers = sided.map((o) => {
        return { stand: ci(o.stand), obstacleId: o.id, event: o.event, rule: o.rule }; // rule: S22, of two locks on one cell
    });
    if (struck.length) { // S20: after the pressed ones, in their rocks' order
        const rocks = roomItemActions(world, room)?.rocks ?? [];
        for (const s of struck) {
            const rock = rocks.findIndex((r) => r.at === s.at);
            if (rock < 0) throw new Error(`packWorld: room ${room} obstacle at ${s.at} activates "${s.token}" and is not struck (not packed)`);
            buttons.push({ cell: ci(s.at), token: s.token, latch: false, event: s.latch, rock });
        }
    }
    if (buttons.length + openers.length > MAX_ROOM_BUTTONS) throw new Error(`packWorld: room ${room} has ${buttons.length} buttons and ${openers.length} key-side locks, over ${MAX_ROOM_BUTTONS}`);
    return { blocks, buttons, sinks, openers };
}

/**
 * v3: one room's item actions and rocks, read off the maze world (`deserializeMazeWorld`'s `actionLib`, obstacles and
 * obstacle library), in the order the data carries them. `null` for a room without item actions.
 * `actions`: `[{ id, rule, footprint: [[dx, dy]…] ×4 (N, E, S, W) }]`, sorted by id (the maze's `worldInputs` order).
 * `rocks`: `[{ at: "x,y", cells: ["x,y"…], throughMask, stances: [{ x, y, facing, k }], event }]`, sorted by `at`'s cell
 * (`event` (v7): the event its breaking reports, or null).
 */
/**
 * Each action's icon item in the pause menu (⚖ the maintainer 2026-12-14 c99a6f27 Q-J), by name (1-based order):
 * an action of one item shows that item; an action of several shows the first of them (sorted) that no one-item
 * action shows (Seedling's ghost sword: the Ghost Sword Fusion), else the first. An action of no item is refused.
 */
export function actionIconItems(itemActions, actionNames) {
    const itemsOf = new Map();
    for (const [room, ia] of itemActions) {
        for (const a of ia?.actions ?? []) {
            const prev = itemsOf.get(a.id);
            if (prev && prev.join('|') !== a.items.join('|')) throw new Error(`packWorld: action ${a.id} needs different items in different rooms (${room})`);
            itemsOf.set(a.id, a.items);
        }
    }
    const single = new Set([...itemsOf.values()].filter((it) => it.length === 1).map((it) => it[0]));
    return actionNames.map((id) => {
        const items = itemsOf.get(id);
        if (!items?.length) throw new Error(`packWorld: action ${id} needs no item, so it has no item look for the pause menu (not packed yet)`);
        return items.length === 1 ? items[0] : (items.find((n) => !single.has(n)) ?? items[0]);
    });
}

export function roomItemActions(world, room = 'room') {
    if (!hasItemActions(world)) return null;
    const ids = Object.keys(world.actionLib).sort();
    if (ids.length > MAX_ROOM_ACTIONS) throw new Error(`packWorld: room ${room} has ${ids.length} actions, over ${MAX_ROOM_ACTIONS}`);
    const DIR = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
    const actions = ids.map((id) => {
        const entry = world.actionLib[id];
        for (const k of Object.keys(entry)) {
            if (!['item', 'rule', 'primitive', 'condition', 'key', 'footprint'].includes(k)) {
                throw new Error(`packWorld: room ${room} action ${id} key "${k}" is not packed`);
            }
        }
        const items = actionItems(entry);
        const rule = items.length === 0 ? { rule: 'True_' }
            : items.length === 1 ? { rule: 'Has', args: { item_name: items[0] } }
                : { rule: 'And', children: items.map((n) => ({ rule: 'Has', args: { item_name: n } })) };
        const footprint = FACING_NAMES.map((f) => (entry.footprint?.[f] ?? [DIR[f]]).map(([dx, dy]) => [dx, dy]));
        return { id, rule, footprint, items };
    });
    const cellOf = (pk) => pk.split(',').map(Number);
    const byAt = new Map();
    for (const [pk, obstacleId] of world.obstacles) {
        const entry = world.obstacleLib?.[obstacleId];
        if (!entry || (entry.struck_by === undefined && entry.at === undefined)) continue;
        const at = entry.at ?? pk;
        if (!byAt.has(at)) byAt.set(at, { at, cells: [], entry });
        const r = byAt.get(at);
        if (r.entry !== entry) throw new Error(`packWorld: room ${room} cell ${at} is the canonical cell of two obstacles`);
        r.cells.push(pk);
    }
    const cellIndex = (pk) => { const [x, y] = cellOf(pk); return y * world.width + x; };
    const rocks = [...byAt.values()].sort((a, b) => cellIndex(a.at) - cellIndex(b.at)).map((r) => {
        let throughMask = 0;
        const stances = [];
        actions.forEach((a, k) => {
            if (!(r.entry.struck_by ?? []).includes(a.id)) return;
            const from = r.entry.struck_from?.[a.id];
            if (from === undefined) { throughMask |= 1 << k; return; }
            for (const st of from) {
                const [x, y, f] = st.split(',');
                stances.push({ x: Number(x), y: Number(y), facing: FACING_NAMES.indexOf(f), k });
            }
        });
        if (stances.length > 255) throw new Error(`packWorld: room ${room} rock at ${r.at} has ${stances.length} stances, over 255`);
        return { at: r.at, cells: r.cells.sort((a, b) => cellIndex(a) - cellIndex(b)), throughMask, stances,
            // the maze reads the obstacle standing on the canonical cell (`obstacleEventsOpened`)
            event: r.entry.event ?? world.obstacleLib?.[world.obstacles.get(r.at)]?.events?.[0]?.name ?? null };
    });
    if (rocks.length > MAX_ROOM_ROCKS) throw new Error(`packWorld: room ${room} has ${rocks.length} rocks, over ${MAX_ROOM_ROCKS}`);
    return { startFacing: FACING_NAMES.indexOf(world.startFacing ?? DEFAULT_FACING), actions, rocks };
}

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

/** S17: one room's pull table (the header comment, `0x46`). Equal bitsets are written once. */
function writePulls(w, world, ids, room) {
    const { width, height, pulls } = world;
    const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return y * width + x; };
    const stepOf = (key) => { const [from, to] = key.split('>').map(cellOf); return { to, dir: [-width, 1, width, -1].indexOf(to - from) }; };
    w.u8(pulls.length);
    const at = w.at;
    for (const p of pulls) {
        w.u16(cellOf(`${p.x},${p.y}`));
        w.u8(p.x);
        w.u8(p.y);
        w.u16(ids.gates.get(canonicalJson(clearanceRule(world.obstacleLib[p.gate], `room ${room} pull ${p.gate}`))));
        for (let i = 0; i < 3; i++) w.u16(0); // the disc, the range, the steps: patched below
    }
    const written = new Map();
    const bitset = (field, cells) => {
        const bits = new Uint8Array((width * height + 7) >> 3);
        for (const c of cells) { const n = cellOf(c); bits[n >> 3] |= 1 << (n & 7); }
        const same = bits.join();
        if (!written.has(same)) { written.set(same, w.at); w.raw(bits); }
        w.patch16(field, written.get(same));
    };
    pulls.forEach((p, i) => {
        const e = at + i * PULL_ENTRY_BYTES;
        bitset(e + 6, p.disc);
        bitset(e + 8, p.range ?? p.disc);
        const masks = new Map(); // cell stepped onto → bits 0-3 the moves that pass, 4-7 those that yield
        for (const [keys, shift] of [[p.passes, 0], [p.yields, 4]]) {
            for (const key of keys) { const { to, dir } = stepOf(key); masks.set(to, (masks.get(to) ?? 0) | (1 << (dir + shift))); }
        }
        w.patch16(e + 10, w.at);
        w.u8(masks.size);
        for (const [to, mask] of [...masks].sort((a, b) => a[0] - b[0])) { w.u16(to); w.u8(mask); }
    });
}

/**
 * Pack a rules.json (one player). Throws, naming room and feature, when the
 * world needs a feature `engineFeatures` lacks, and (chr.js) when its looks do
 * not fit the NES palettes.
 * `opts.art` = the art sources, `{ font, frames }` (chr.js buildArt; in node
 * `scripts/nesrom/nesArt.mjs` `nesArtSources`). Required: the art is world data.
 * @returns {{ bytes: Uint8Array, manifest, ids, sizes, input, built, art, absentItems: string[] }}
 */
export function packWorld(rules, opts = {}) {
    const player = String(opts.player ?? '1');
    checkWorldFeatures(rules?.preset_sidecars?.[player] ?? {}, opts.engineFeatures ?? ENGINE_FEATURES_V1);
    const input = readMazeRules(rules, player);
    const built = buildManifest(input, { previous: opts.previous ?? null });
    const { manifest, ids, exitTable, gatesByRoom, locationCells } = built;
    // v4: a token's id in the bytecode is item_count + its token id (never an AP item: the engine derives it)
    const tokenCount = manifest.tokens?.length ?? 0;
    if (manifest.items.length + tokenCount > 255) throw new Error(`packWorld: ${manifest.items.length} items + ${tokenCount} tokens, over 255 ids`);
    const itemIdOf = (name) => ids.items.get(name) ?? (ids.tokens.has(name) ? manifest.items.length + ids.tokens.get(name) : undefined);
    // S10 (⚖ the maintainer 2026-12-15 92620a11 Q-S10-4): a gate may name an item this world does not have (a partial
    // atlas). Nobody can hold it, so its test is never met, as in the JS maze; the names are reported in `absentItems`.
    const absent = new Set();
    const ruleItemId = (name) => { const id = itemIdOf(name); if (id === undefined) { absent.add(name); return ABSENT_ITEM; } return id; };
    // v7: an event a key-side lock opens by is met by the lock's token too (open for the visit before the item is back)
    const openedTokenId = (name) => { const id = ids.tokens.get(openedToken(name)); return id === undefined ? undefined : manifest.items.length + id; };
    const gateCode = compileGateTable(manifest.gates, ruleItemId, 'compileGateTable', openedTokenId);
    // v4: the gates whose rule names a token (compiled again with a recording lookup: the one walk of the vocabulary)
    const tokenGates = new Uint8Array((manifest.gates.length + 7) >> 3);
    for (const g of manifest.gates) {
        if (g.retired || !tokenCount) continue;
        let names = false;
        compileRule(g.rule, (n) => { if (ids.tokens.has(n) || openedTokenId(n) !== undefined) names = true; return ruleItemId(n); }, `gate ${g.id}`);
        if (names) tokenGates[(g.id - 1) >> 3] |= 1 << ((g.id - 1) & 7);
    }
    if (!opts.art) throw new Error('packWorld: no art sources (opts.art = { font, frames }: nesArt.mjs nesArtSources); format 2 carries the art');
    const art = buildArt(input, built, opts.art);

    const roomNames = manifest.regions.filter((r) => !r.retired);
    if (roomNames.length !== manifest.regions.length) throw new Error('packWorld: a retired room (region tombstone) is not packed in v1');
    // v5: a shared world's members share its carrier's room bytes (one world: walls, overlay, actions, rocks, blocks)
    const carrierOf = (name) => input.carrier?.get(name) ?? name;
    const isCarrier = (name) => carrierOf(name) === name;
    // v3: each world's item actions and rocks (under its carrier); the world's distinct action ids name the actions (sorted)
    const itemActions = new Map(roomNames.filter((r) => isCarrier(r.name)).map((r) => [r.name, roomItemActions(input.rooms.get(r.name), r.name)]));
    const actionNames = [...new Set([...itemActions.values()].flatMap((ia) => ia?.actions.map((a) => a.id) ?? []))].sort();
    if (actionNames.length > 254) throw new Error(`packWorld: ${actionNames.length} action ids, over 254 (name n+1 is Wait)`);
    manifest.actions = actionNames;
    const iconItems = actionIconItems(itemActions, actionNames);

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
    const artAt = w.at; // 0x20
    for (let i = 0; i < 6; i++) w.u16(0);
    w.u8(art.looks.length);
    for (const k of ['floor', 'wall', 'exit', 'entrance', 'player']) w.u8(art.fixed[k]);
    w.u8(actionNames.length); // 0x32
    // S22 (engine 0.16.0, ⚖ the maintainer 2026-12-23): given only when no host answers
    const startItems = (rules.starting_items?.[input.player] ?? []).map((n) => ids.items.get(n)).filter(Boolean)
        .sort((a, b) => a - b).slice(0, 255);
    if (startItems.length && !(opts.engineFeatures ?? ENGINE_FEATURES_V1).includes('starting_items')) throw new Error('nesRom features: the engine does not implement what this world needs: starting_items');
    w.u8(startItems.length); // 0x33
    const roomExtAt = w.at; // 0x34
    w.u16(0);
    for (let f = 0; f < 4; f++) w.u8(art.facingLook?.[f] ?? 0); // 0x36
    const actionMenuAt = w.at; // 0x3A
    w.u16(0);
    const roomBlocksAt = w.at; // 0x3C
    w.u16(0);
    w.u8(tokenCount); // 0x3E
    w.u8(0); // 0x3F
    const sharedAt = w.at; // 0x40 (v5)
    w.u16(0);
    const checkItemsAt = w.at; // 0x42 (v7)
    while (w.at < HEADER_BYTES) w.u8(0);

    const sizes = { header: HEADER_BYTES };
    const offRooms = w.at;
    for (let i = 0; i < roomNames.length * ROOM_ENTRY_BYTES; i++) w.u8(0);
    sizes.room_table = w.at - offRooms;

    const offItems = w.at;
    for (const it of manifest.items) w.u8(Math.min(255, it.max_count ?? 0));
    for (const id of startItems) w.u8(id);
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

    const exitsByRoom = new Map(); // by world (a shared world's carrier): every member's exit tiles
    for (const e of exitTable.exits) {
        const k = carrierOf(e.region);
        if (!exitsByRoom.has(k)) exitsByRoom.set(k, []);
        exitsByRoom.get(k).push(e);
    }
    const locsByRoom = new Map();
    for (const [name, c] of locationCells) {
        const k = carrierOf(c.room);
        if (!locsByRoom.has(k)) locsByRoom.set(k, []);
        locsByRoom.get(k).push({ name, ...c });
    }

    sizes.walls = 0;
    sizes.overlays = 0;
    for (const r of roomNames) {
        if (!isCarrier(r.name)) continue; // v5: a member's record is its carrier's (copied below)
        const world = input.rooms.get(r.name);
        const { width, height } = world;
        if (width * height > ENGINE_MAX_CELLS) throw new Error(`packWorld: room ${r.name} has ${width * height} cells, over ${ENGINE_MAX_CELLS}`);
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
        for (const g of gatesByRoom.get(r.name) ?? []) {
            entries.push([cell(g.x, g.y), KIND_GATE, ids.gates.get(g.key), art.gateLook.get(`${r.name}|${g.x},${g.y}|${g.obstacleId}`)]);
        }
        for (const l of locsByRoom.get(r.name) ?? []) entries.push([cell(l.x, l.y), KIND_LOCATION, l.id, l.vanillaItem]);
        for (const e of exitsByRoom.get(r.name) ?? []) {
            entries.push([cell(e.x, e.y), KIND_EXIT, ids.exits.get(e.name), ids.entrances.get(e.entrance)]);
        }
        const ia = itemActions.get(r.name);
        ia?.rocks.forEach((rock, i) => {
            for (const pk of rock.cells) { const [x, y] = pk.split(',').map(Number); entries.push([cell(x, y), KIND_ROCK, i, 0]); }
        });
        // v7: an obstacle that opens when it is stepped onto (every one that is not struck) reports its event there
        for (const [pk, obstacleId] of world.obstacles) {
            const entry = world.obstacleLib?.[obstacleId];
            if (!entry?.events?.length || entry.struck_by) continue;
            // S22: of two locks on one cell the key-side one reports where the player stands (features.js `stackedLockPlayed`)
            const here = entry.events.length > 1 ? entry.events.filter((e) => !e.probe) : entry.events;
            if (here.length !== 1) throw new Error(`packWorld: room ${r.name} obstacle ${obstacleId} has ${entry.events.length} events (not packed: obstacle:events_stacked)`);
            const [x, y] = pk.split(',').map(Number);
            entries.push([cell(x, y), KIND_OPEN, ids.locations.get(here[0].name), 0]);
        }
        // S14: a remembered chest reports its place when it is stepped onto
        for (const [pk, name] of world.chestPlaces ?? []) {
            const [x, y] = pk.split(',').map(Number);
            if (entries.some((e) => e[0] === cell(x, y) && e[1] === KIND_OPEN)) throw new Error(`packWorld: room ${r.name} cell ${pk} is a remembered chest and opens an event (not packed)`);
            entries.push([cell(x, y), KIND_OPEN, ids.locations.get(name), 0]);
        }
        // v5: the entry gates, one entry per (cell, gate) with the moves it stands on as a mask
        const entryMasks = new Map();
        for (const [key, gate] of world.entryGates ?? []) {
            const [x, y, dir] = key.split(',');
            const k = `${cell(Number(x), Number(y))}|${gate ?? ''}`;
            entryMasks.set(k, (entryMasks.get(k) ?? 0) | (1 << FACING_NAMES.indexOf(dir)));
        }
        for (const [k, mask] of entryMasks) {
            const [c, gate] = k.split('|');
            const gid = gate === '' ? 0 : ids.gates.get(canonicalJson(clearanceRule(world.obstacleLib?.[gate], `room ${r.name} entry gate ${gate}`)));
            if (gate !== '' && !gid) throw new Error(`packWorld: room ${r.name} entry gate ${gate} has no gate id`);
            entries.push([Number(c), KIND_ENTRY, gid, mask]);
        }
        // S15: the floor cells of the arrow traps' lanes (one group a room: features.js `trapLimits`)
        if (world.traps?.length) {
            const group = world.trapLib[world.traps[0].id];
            const token = ids.tokens.get(group.active);
            if (!token) throw new Error(`packWorld: room ${r.name} trap token "${group.active}" is held by no button (not packed)`);
            for (const pk of world.trapLanes.keys()) {
                const look = art.laneLook.get(`${r.name}|${pk}`);
                if (look === undefined) continue; // a wall cell
                const [x, y] = pk.split(',').map(Number);
                entries.push([cell(x, y), KIND_LANE, token + (group.fires === 'unless_active' ? LANE_UNLESS : 0), look]);
            }
        }
        // S17: the look of the cells the room's pulls reach (the rule is in the pull table, below)
        for (const pk of new Set((world.pulls ?? []).flatMap((p) => [...p.disc]))) {
            const look = art.pullLook.get(`${r.name}|${pk}`);
            if (look === undefined) continue; // a wall cell
            const [x, y] = pk.split(',').map(Number);
            entries.push([cell(x, y), KIND_PULL, 0, look]);
        }
        entries.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const offOverlay = w.at;
        const runs = overlayRuns(entries, width, (c) => world.tiles[c] === TILE_WALL);
        if (runs.length > 255) throw new Error(`packWorld: room ${r.name} has ${runs.length} overlay runs, over 255`);
        w.u8(runs.length);
        for (const n of runs) { w.u8(n.y); w.u8(n.x); w.u8(n.len); w.u8(n.kind); w.u16(n.arg); w.u16(n.arg2); }
        sizes.overlays += w.at - offOverlay;

        w.patch16(entryAt + 4, offWalls);
        w.patch16(entryAt + 6, offOverlay);
    }
    // v5: a member's room record is its carrier's, byte for byte (the entrance cell it draws included: the maze draws
    // the world's one `entrance`, whichever region the player is in; where a member is ENTERED is the entrance table's)
    for (const r of roomNames) {
        if (isCarrier(r.name)) continue;
        const from = offRooms + (ids.regions.get(carrierOf(r.name)) - 1) * ROOM_ENTRY_BYTES;
        const to = offRooms + (r.id - 1) * ROOM_ENTRY_BYTES;
        for (let i = 0; i < ROOM_ENTRY_BYTES; i++) w.bytes[to + i] = w.bytes[from + i];
    }

    // S17: the pulls. The engine finds a room's table by its walls, which every member of a shared world has from its carrier.
    const pulling = roomNames.filter((r) => isCarrier(r.name) && input.rooms.get(r.name).pulls?.length);
    sizes.pulls = 0;
    if (pulling.length > 0) {
        const at = w.at;
        const wallsAt = (r) => { const o = offRooms + (r.id - 1) * ROOM_ENTRY_BYTES + 4; return w.bytes[o] | (w.bytes[o + 1] << 8); };
        w.patch16(0x46, at);
        w.u8(pulling.length);
        for (const r of pulling) { w.u16(wallsAt(r)); w.u16(0); }
        pulling.forEach((r, k) => { w.patch16(at + 1 + k * 4 + 2, w.at); writePulls(w, input.rooms.get(r.name), ids, r.name); });
        sizes.pulls = w.at - at;
    }

    // the art blocks (chr.js)
    const offPalettes = w.at;
    w.raw(art.palettes.bytes);
    if (art.palettes.armed) { w.patch16(0x44, w.at); w.raw(art.palettes.armed); }
    const offMetatiles = w.at;
    // v6: the table by column (every look's top-left tile, then top-right, bottom-left, bottom-right, sub-palette)
    for (let k = 0; k < METATILE_ENTRY_BYTES; k++) {
        for (let i = 0; i < art.looks.length; i++) w.u8(art.metatiles[i * METATILE_ENTRY_BYTES + k]);
    }
    const offItemLooks = w.at;
    for (let i = 1; i <= manifest.items.length; i++) w.u8(art.itemLook[i]);
    const offLocLooks = w.at;
    for (let i = 1; i <= manifest.locations.length; i++) w.u8(art.locationLook[i]);
    const offChr = w.at;
    w.raw(art.chr);
    sizes.palettes = PALETTE_BYTES + (art.palettes.armed?.length ?? 0);
    sizes.metatiles = art.metatiles.length;
    sizes.looks = offChr - offItemLooks;
    sizes.chr = art.chr.length;
    sizes.chr_tiles = art.tileCount;
    sizes.look_count = art.looks.length;

    // v3: the item actions, after the CHR, only on a world that has them
    sizes.item_actions = 0;
    if (actionNames.length > 0) {
        const extAt = w.at;
        for (let i = 0; i < roomNames.length * ROOM_EXT_BYTES; i++) w.u8(0);
        const shared = new Map(); // equal code / footprint bytes share one offset
        const blob = (arr) => {
            const k = arr.join(',');
            if (!shared.has(k)) { shared.set(k, w.at); w.raw(arr); }
            return shared.get(k);
        };
        for (const r of roomNames) {
            if (!isCarrier(r.name)) continue;
            const ia = itemActions.get(r.name);
            const e = extAt + (r.id - 1) * ROOM_EXT_BYTES;
            if (!ia) { w.bytes[e] = NO_FACING; continue; }
            const codes = ia.actions.map((a) => blob([...compileRule(a.rule, ruleItemId, `room ${r.name} action ${a.id}`, openedTokenId).code]));
            const prints = ia.actions.map((a) => blob(a.footprint.flatMap((list) => {
                if (list.length > 255) throw new Error(`packWorld: room ${r.name} action ${a.id} footprint over 255 cells`);
                return [list.length, ...list.flatMap(([dx, dy]) => {
                    if (dx < -128 || dx > 127 || dy < -128 || dy > 127) throw new Error(`packWorld: room ${r.name} action ${a.id} footprint offset (${dx}, ${dy})`);
                    return [dx & 0xFF, dy & 0xFF];
                })];
            })));
            const offActions = w.at;
            ia.actions.forEach((a, k) => { w.u8(actionNames.indexOf(a.id) + 1); w.u16(codes[k]); w.u16(prints[k]); });
            let offRocks = 0;
            if (ia.rocks.length > 0) {
                offRocks = w.at;
                const world = input.rooms.get(r.name);
                const ci = (x, y) => y * world.width + x;
                w.u8(ia.rocks.length);
                for (const rock of ia.rocks) {
                    const [ax, ay] = rock.at.split(',').map(Number);
                    w.u16(ci(ax, ay)); w.u8(rock.throughMask); w.u8(rock.stances.length);
                    w.u16(rock.event === null ? 0 : ids.locations.get(rock.event));
                    for (const st of rock.stances) { w.u16(ci(st.x, st.y)); w.u8(st.facing); w.u8(st.k); }
                }
            }
            w.bytes[e] = ia.startFacing;
            w.bytes[e + 1] = ia.actions.length;
            w.patch16(e + 2, offActions);
            w.patch16(e + 4, offRocks);
        }
        for (const r of roomNames) { // v5: a member's record is its carrier's
            if (isCarrier(r.name)) continue;
            const from = extAt + (ids.regions.get(carrierOf(r.name)) - 1) * ROOM_EXT_BYTES, to = extAt + (r.id - 1) * ROOM_EXT_BYTES;
            for (let i = 0; i < ROOM_EXT_BYTES; i++) w.bytes[to + i] = w.bytes[from + i];
        }
        w.patch16(roomExtAt, extAt);
        // the pause menu's action entries: each action's icon item, then the Wait and marker looks
        w.patch16(actionMenuAt, w.at);
        for (const name of iconItems) w.u16(ruleItemId(name)); // an item the world lacks: 0, and its action is never listed
        w.u8(art.waitLook); w.u8(art.markerLook);
        if (!art.waitLook || !art.markerLook) throw new Error('packWorld: an item-action world needs the Wait and marker looks (chr.js)');
        sizes.item_actions = w.at - extAt;
    }

    // v4: blocks, buttons, sinks, after the item actions, only on a world that has any
    sizes.blocks = 0;
    const blocksOf = new Map(roomNames.filter((r) => isCarrier(r.name)).map((r) => [r.name, roomBlocks(input.rooms.get(r.name), r.name)]));
    if ([...blocksOf.values()].some((b) => b !== null)) {
        const looksAt = w.at;
        for (const k of ['walk', 'struck', 'up', 'down']) w.u8(art.blockLooks?.[k] ?? 0);
        const recAt = w.at;
        for (let i = 0; i < roomNames.length * ROOM_BLOCKS_BYTES; i++) w.u8(0);
        w.raw(tokenGates);
        for (const r of roomNames) {
            const b = blocksOf.get(r.name);
            if (!b) continue; // v5: a member (no entry) is copied from its carrier below
            const e = recAt + (r.id - 1) * ROOM_BLOCKS_BYTES;
            if (b.blocks.length) {
                w.patch16(e, w.at);
                w.u8(b.blocks.length);
                for (const k of b.blocks) { w.u16(k.cell); w.u8(k.walk ? BLOCK_WALK : 0); w.u8(k.pushMask); }
            }
            if (b.buttons.length) {
                w.patch16(e + 2, w.at);
                w.u8(b.buttons.length);
                for (const k of b.buttons) {
                    w.u16(k.cell); w.u8(k.token === null ? 0 : ids.tokens.get(k.token)); w.u8(k.rock !== undefined ? BUTTON_STRUCK : k.latch ? BUTTON_LATCH : 0);
                    w.u8(k.event === null ? 0 : itemIdOf(k.event));
                    w.u16(k.rock ?? (k.event === null ? 0 : ids.locations.get(k.event)));
                }
            }
            if (b.sinks.length) {
                const world = input.rooms.get(r.name);
                const bits = new Uint8Array((world.width * world.height + 7) >> 3);
                for (const c of b.sinks) bits[c >> 3] |= 1 << (c & 7);
                w.patch16(e + 4, w.at);
                w.raw(bits);
            }
            if (b.openers.length) {
                const lib = input.rooms.get(r.name).obstacleLib;
                w.patch16(e + 6, w.at);
                w.u8(b.openers.length);
                for (const k of b.openers) {
                    w.u16(k.stand);
                    w.u16(ids.gates.get(canonicalJson(k.rule ?? clearanceRule(lib?.[k.obstacleId], `room ${r.name} obstacle ${k.obstacleId}`))));
                    w.u8(ids.tokens.get(openedToken(k.event))); w.u8(itemIdOf(k.event));
                    w.u16(ids.locations.get(k.event));
                }
            }
        }
        for (const r of roomNames) {
            if (isCarrier(r.name)) continue;
            const from = recAt + (ids.regions.get(carrierOf(r.name)) - 1) * ROOM_BLOCKS_BYTES, to = recAt + (r.id - 1) * ROOM_BLOCKS_BYTES;
            for (let i = 0; i < ROOM_BLOCKS_BYTES; i++) w.bytes[to + i] = w.bytes[from + i];
        }
        w.patch16(roomBlocksAt, looksAt);
        sizes.blocks = w.at - looksAt;
    }

    // v5: the shared level worlds, only on a world that has one: per room its world index (0 = none), u8 n_worlds,
    // n_worlds × u16 off_world; a world: u8 n_members, n × u16 region id (member index i + 1), then width × height bytes,
    // the member index owning each cell (0 = no news, the maze's '.')
    sizes.shared = 0;
    const sharedCarriers = roomNames.filter((r) => isCarrier(r.name) && input.rooms.get(r.name).sharedWorld).map((r) => r.name);
    if (sharedCarriers.length > 0) {
        if (sharedCarriers.length > 255) throw new Error(`packWorld: ${sharedCarriers.length} shared worlds, over 255`);
        const at = w.at;
        for (const r of roomNames) {
            const c = carrierOf(r.name);
            w.u8(sharedCarriers.includes(c) ? sharedCarriers.indexOf(c) + 1 : 0);
        }
        w.u8(sharedCarriers.length);
        const tableAt = w.at;
        for (let i = 0; i < sharedCarriers.length; i++) w.u16(0);
        sharedCarriers.forEach((c, i) => {
            const world = input.rooms.get(c);
            const sw = world.sharedWorld;
            if (sw.regions.length > 254) throw new Error(`packWorld: shared world ${sw.key} has ${sw.regions.length} regions, over 254`);
            w.patch16(tableAt + i * 2, w.at);
            w.u8(sw.regions.length);
            for (const m of sw.regions) w.u16(ids.regions.get(m));
            for (let y = 0; y < world.height; y++) {
                for (let x = 0; x < world.width; x++) {
                    const owner = sharedWorldOwnerAt(world, x, y);
                    w.u8(owner === null ? 0 : sw.regions.indexOf(owner) + 1);
                }
            }
        });
        w.patch16(sharedAt, at);
        sizes.shared = w.at - at;
    }

    // v7: the event item of every check an opened obstacle reports, only on a world that has one
    sizes.check_items = 0;
    const opened = openEvents(input.rooms);
    if (opened.length > 0) {
        const at = w.at;
        const itemOf = new Map(opened.map((n) => [ids.locations.get(n), itemIdOf(n) ?? 0]));
        for (let id = 1; id <= manifest.locations.length; id++) w.u8(itemOf.get(id) ?? 0);
        w.patch16(checkItemsAt, at);
        sizes.check_items = w.at - at;
    }

    if (w.at > 0xFFFF) throw new Error(`packWorld: data is ${w.at} bytes, over 64 KB`);
    [offRooms, offItems, offEntrances, offGates, offBytecode].forEach((o, i) => w.patch16(offAt + i * 2, o));
    [offPalettes, offMetatiles, offChr, art.tileCount, offItemLooks, offLocLooks].forEach((o, i) => w.patch16(artAt + i * 2, o));
    sizes.total = w.at;
    const bytes = Uint8Array.from(w.bytes);
    // last: rom_id over (game, these bytes); nothing above reads it
    manifest.rom_id = hex32(romIdFor(manifest.game, bytes));
    return { bytes, manifest, ids, sizes, input, built, art, absentItems: [...absent].sort() };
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
        const list = [];
        for (let i = 0; i < bytes[offOverlay]; i++) {
            const o = offOverlay + 1 + i * OVERLAY_ENTRY_BYTES;
            for (let k = 0; k < bytes[o + 2]; k++) list.push([bytes[o] * width + bytes[o + 1] + k, bytes[o + 3], u16(o + 4), u16(o + 6)]);
        }
        list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const n = list.length;
        const ov = { n, cell: Uint16Array.from(list, (e) => e[0]), kind: Uint8Array.from(list, (e) => e[1]), arg: Uint16Array.from(list, (e) => e[2]), arg2: Uint16Array.from(list, (e) => e[3]) };
        t.rooms.push({ width, height, entranceX: bytes[e + 2], entranceY: bytes[e + 3], walls, overlay: ov });
    }
    // S17: each room's pulls; the members of a shared world have their carrier's walls, so its pulls too
    const pullsAt = new Map();
    const offPulls = u16(0x46);
    for (let k = 0; offPulls && k < bytes[offPulls]; k++) {
        const o = u16(offPulls + 3 + k * 4);
        pullsAt.set(u16(offPulls + 1 + k * 4), Array.from({ length: bytes[o] }, (_, i) => {
            const e = o + 1 + i * PULL_ENTRY_BYTES, st = u16(e + 10);
            return { cell: u16(e), x: bytes[e + 2], y: bytes[e + 3], gate: u16(e + 4), disc: bytes.subarray(u16(e + 6)), range: bytes.subarray(u16(e + 8)),
                steps: Array.from({ length: bytes[st] }, (_s, j) => ({ cell: u16(st + 1 + j * 3), mask: bytes[st + 3 + j * 3] })) };
        }));
    }
    t.rooms.forEach((room, r) => { room.pulls = pullsAt.get(u16(offRooms + r * ROOM_ENTRY_BYTES + 4)) ?? []; });
    t.itemMax = new Uint8Array(t.itemCount + 1);
    for (let i = 0; i < t.itemCount; i++) t.itemMax[i + 1] = bytes[offItems + i];
    t.startItems = [...bytes.subarray(offItems + t.itemCount, offItems + t.itemCount + bytes[0x33])];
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
    const lookCount = bytes[0x2C];
    const offMetatiles = u16(0x22), offChr = u16(0x24), chrTiles = u16(0x26);
    const offItemLooks = u16(0x28), offLocLooks = u16(0x2A);
    t.art = {
        palettes: bytes.slice(u16(0x20), u16(0x20) + PALETTE_BYTES),
        armedPalettes: u16(0x44) ? bytes.slice(u16(0x44), u16(0x44) + BG_PALETTE_BYTES) : null, // S15
        lookCount,
        look: { floor: bytes[0x2D], wall: bytes[0x2E], exit: bytes[0x2F], entrance: bytes[0x30], player: bytes[0x31] },
        metatiles: Array.from({ length: lookCount + 1 }, (_, id) => (id === 0 ? null : {
            tiles: [0, 1, 2, 3].map((k) => bytes[offMetatiles + k * lookCount + id - 1]), sub: bytes[offMetatiles + 4 * lookCount + id - 1],
        })),
        chrTiles,
        chr: bytes.slice(offChr, offChr + chrTiles * CHR_TILE_BYTES),
        itemLook: Uint8Array.from([0, ...bytes.subarray(offItemLooks, offItemLooks + t.itemCount)]),
        locationLook: Uint8Array.from([0, ...bytes.subarray(offLocLooks, offLocLooks + t.locationCount)]),
        facingLook: Uint8Array.from(bytes.subarray(0x36, 0x3A)),
    };
    // v3: the menu's action entries (an item-action world only)
    const offActionMenu = u16(0x3A);
    t.actionMenu = null;
    if (bytes[0x32] > 0 && offActionMenu) {
        const n = bytes[0x32];
        t.actionMenu = {
            iconItem: Uint16Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : u16(offActionMenu + (i - 1) * 2))),
            waitLook: bytes[offActionMenu + n * 2], markerLook: bytes[offActionMenu + n * 2 + 1],
        };
    }
    // v3: the item actions. Each room gets { startFacing, actions: [{ name, offCode, footprint: [[dx, dy]…] ×4 }],
    // rocks: [{ atCell, throughMask, stances: [{ cell, facing, k }] }] } (startFacing NO_FACING and empty lists when none)
    t.data = bytes;
    t.actionNames = bytes[0x32];
    t.tokenCount = bytes[0x3E];
    const offRoomExt = u16(0x34);
    const s8 = (v) => (v > 127 ? v - 256 : v);
    t.rooms.forEach((room, r) => {
        room.startFacing = NO_FACING;
        room.actions = [];
        room.rocks = [];
        if (t.actionNames === 0) return;
        const e = offRoomExt + r * ROOM_EXT_BYTES;
        room.startFacing = bytes[e];
        const n = bytes[e + 1], offActions = u16(e + 2), offRocks = u16(e + 4);
        for (let k = 0; k < n; k++) {
            const a = offActions + k * ACTION_ENTRY_BYTES;
            let p = u16(a + 3);
            const footprint = [];
            for (let f = 0; f < 4; f++) {
                const m = bytes[p++];
                const list = [];
                for (let i = 0; i < m; i++) { list.push([s8(bytes[p]), s8(bytes[p + 1])]); p += 2; }
                footprint.push(list);
            }
            room.actions.push({ name: bytes[a], offCode: u16(a + 1), footprint });
        }
        if (offRocks) {
            let p = offRocks + 1;
            for (let i = 0; i < bytes[offRocks]; i++) {
                const rock = { atCell: u16(p), throughMask: bytes[p + 2], check: u16(p + 4), stances: [] };
                const m = bytes[p + 3];
                p += ROCK_HEAD_BYTES;
                for (let j = 0; j < m; j++) { rock.stances.push({ cell: u16(p), facing: bytes[p + 2], k: bytes[p + 3] }); p += 4; }
                room.rocks.push(rock);
            }
        }
    });
    // v4: blocks, buttons, sinks. Each room gets { blocks: [{ cell, walk, pushMask }], buttons: [{ cell, token, latch,
    // event, check, rock (S20: -1, or the rock that holds it down) }], sinks: Uint8Array(cells) (1 = sinks a block) } (empty lists and null sinks when none); t.tokenGate =
    // Uint8Array(gate_count + 1), 1 = the gate names a token.
    const offBlockLooks = u16(0x3C);
    const offRoomBlocks = offBlockLooks ? offBlockLooks + 4 : 0;
    t.art.blockLooks = { walk: offBlockLooks ? bytes[offBlockLooks] : 0, struck: offBlockLooks ? bytes[offBlockLooks + 1] : 0,
        up: offBlockLooks ? bytes[offBlockLooks + 2] : 0, down: offBlockLooks ? bytes[offBlockLooks + 3] : 0 };
    t.tokenGate = new Uint8Array(t.gateCount + 1);
    if (offRoomBlocks) {
        const tg = offRoomBlocks + t.roomCount * ROOM_BLOCKS_BYTES;
        for (let g = 1; g <= t.gateCount; g++) t.tokenGate[g] = (bytes[tg + ((g - 1) >> 3)] >> ((g - 1) & 7)) & 1;
    }
    t.rooms.forEach((room, r) => {
        room.blocks = [];
        room.buttons = [];
        room.sinks = null;
        room.openers = []; // v7: [{ stand, gate, token, event, check }]
        if (!offRoomBlocks) return;
        const e = offRoomBlocks + r * ROOM_BLOCKS_BYTES;
        const ob = u16(e), on = u16(e + 2), os = u16(e + 4);
        if (ob) for (let i = 0; i < bytes[ob]; i++) {
            const o = ob + 1 + i * BLOCK_ENTRY_BYTES;
            room.blocks.push({ cell: u16(o), walk: (bytes[o + 2] & BLOCK_WALK) !== 0, pushMask: bytes[o + 3] });
        }
        if (on) for (let i = 0; i < bytes[on]; i++) {
            const o = on + 1 + i * BUTTON_ENTRY_BYTES;
            const struck = (bytes[o + 3] & BUTTON_STRUCK) !== 0;
            room.buttons.push({ cell: u16(o), token: bytes[o + 2], latch: (bytes[o + 3] & BUTTON_LATCH) !== 0, event: bytes[o + 4],
                check: struck ? 0 : u16(o + 5), rock: struck ? u16(o + 5) : -1 });
        }
        const oo = u16(e + 6);
        if (oo) for (let i = 0; i < bytes[oo]; i++) {
            const o = oo + 1 + i * OPENER_ENTRY_BYTES;
            room.openers.push({ stand: u16(o), gate: u16(o + 2), token: bytes[o + 4], event: bytes[o + 5], check: u16(o + 6) });
        }
        if (os) {
            room.sinks = new Uint8Array(room.width * room.height);
            for (let i = 0; i < room.sinks.length; i++) room.sinks[i] = (bytes[os + (i >> 3)] >> (i & 7)) & 1;
        }
    });
    // v7: t.checkItem[location id] = the event item an opened obstacle's check stands for (0 = an ordinary location)
    const offCheckItems = u16(0x42);
    t.checkItem = new Uint8Array(t.locationCount + 1);
    if (offCheckItems) for (let i = 0; i < t.locationCount; i++) t.checkItem[i + 1] = bytes[offCheckItems + i];
    // v5: the shared level worlds. t.roomWorld[room id] = its world index (0 = none); t.worlds[w] = { members:
    // Uint16Array(n + 1) (member index → region id; 0 unused), owner: Uint8Array(cells) (the member index owning each
    // cell, 0 = no news) }, t.worlds[0] = null.
    const offShared = u16(0x40);
    t.roomWorld = new Uint8Array(t.roomCount + 1);
    t.worlds = [null];
    if (offShared) {
        for (let r = 0; r < t.roomCount; r++) t.roomWorld[r + 1] = bytes[offShared + r];
        const nw = bytes[offShared + t.roomCount];
        for (let i = 0; i < nw; i++) {
            const o = u16(offShared + t.roomCount + 1 + i * 2);
            const n = bytes[o];
            const members = new Uint16Array(n + 1);
            for (let k = 0; k < n; k++) members[k + 1] = u16(o + 1 + k * 2);
            const room = t.rooms[members[1] - 1];
            const cells = room.width * room.height;
            t.worlds.push({ members, owner: bytes.slice(o + 1 + n * 2, o + 1 + n * 2 + cells) });
        }
    }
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

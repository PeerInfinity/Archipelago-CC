/**
 * nesRom/dataFormat — the constants of the packed data layout (format version 8),
 * in a leaf module so the packed stepper needs no import of the maze engine.
 * The layout itself is documented in packWorld.js.
 *
 * Version 2 (slice S3c) adds the art: a 64-byte header (v1's 32 + the art fields), the
 * palettes, the metatile table, the item and location look tables, the CHR tiles, and a
 * gate overlay's arg2 = its look. An engine built for version 1 refuses it at boot (its
 * error screen), and this converter refuses a layout that names version 1.
 *
 * Version 3 (slice S7) adds the item actions: the facing, the actions a room's player can USE (each with the items it
 * needs as rule bytecode and a footprint per facing) and the rocks a use strikes (a ROCK overlay on each of a rock's
 * cells, and per room the rocks' canonical cells, the actions that strike them through their cells and the stances
 * that strike them from afar). A world without item actions packs as version 2 did, with the version byte 3 and the
 * new header fields 0.
 *
 * Version 4 (slice S8) adds blocks, block sinks and buttons: per room (header 0x3C off_room_blocks) its blocks (cell,
 * walk flag, the room actions that push it), its buttons (cell, the token it holds, latch flags) and a sink bitset; the
 * world's TOKENS (header 0x3E token_count: a button's `holds`, ids item_count + 1 .. item_count + token_count in the
 * rule bytecode, never an AP item); and which gates name a token (always evaluated by the ROM, whatever gate_mode
 * says: the host cannot see the world's stance). A world without any packs as version 3 did, with the version byte 4
 * and the new header fields 0.
 *
 * Version 5 (slice S9) adds the SHARED LEVEL WORLD and ENTRY GATES. The header grows to 72 bytes: 0x40 off_shared (0 =
 * no shared world): per room a world index, then each world's members (region ids) and its owner map (the member that
 * owns each cell, 0 = no news); every member's room record, item-action record and block record point at the same
 * bytes (one world, one visit). An ENTRY overlay entry (kind 5) refuses entering its cell by a move its arg2 names
 * unless its gate is open (arg 0: never). A latch button's event item (v4's byte, 0 until now) names a local item
 * after the AP items (manifest `event`), carried from the AP state through the ring.
 *
 * Version 6 (slice S10) holds rooms over one screen. A cell index is a u16 (block, button, rock and stance cells); a
 * room's overlay is a list of RUNS, equal entries on consecutive cells of one row (a Seedling gate covers many cells:
 * one entry a cell went past the list's one-byte count), each naming its row and column; and the metatile table is
 * stored by column (all the top-left tiles, then all the top-right ones, ...), which the engine indexes by look id
 * with no multiply. The header and the other tables are version 5's.
 *
 * Version 7 (slice S11) remembers opened obstacles. What a step opens is reported as a CHECK (a location id with no
 * cell): an OPEN overlay entry (kind 6) on each cell of an obstacle that reports when it is stepped onto, a check id on
 * each rock and each latching button, and per room a list of KEY-SIDE LOCKS (the cell the player must stand on, the gate
 * that says the key is held, the token that keeps it open for the visit). Header 0x42 off_check_items names the event
 * item of each such check, which a ROM with no host grants itself.
 *
 * Version 8 (slice S23) loads the data room by room: banks of 8 KB, each beginning with the same common tables, a region table
 * of (bank, address) and one record per room that names all its tables (the per-room tables of versions 3, 4, 5 and S17 are
 * gone); an ART SET per room and one for the pause menu; a shared world's owner map in 4 bits a cell. A world too large for one
 * bank fits; the engine shows a room's bank and set when it loads the room.
 */
export const DATA_MAGIC = 'APMZ';
export const DATA_FORMAT_VERSION = 8;
export const HEADER_BYTES = 72;
/** v8: a data bank: one 8 KB window at $8000. Every bank starts with the same common tables; a room lies in one bank. */
export const DATA_BANK_BYTES = 0x2000;
/** v8: region table entry: u8 bank, u16 off_room (the room record, in that bank). */
export const REGION_ENTRY_BYTES = 3;
/** v8: a room's record: see packWorld.js. */
export const ROOM_RECORD_BYTES = 28;
/**
 * v8: where room `id` (1-based) is in the packed data: `bank` = its bank's first byte, `at` = its record, `table(o)` = the place
 * the offset stored at `o` names (it counts from the bank's first byte), 0 when there is no such table.
 */
export function roomRecordAt(bytes, id) {
    const u = (o) => bytes[o] | (bytes[o + 1] << 8), e = u(0x16) + (id - 1) * REGION_ENTRY_BYTES;
    const bank = bytes[e] * DATA_BANK_BYTES, table = (o) => (u(o) ? bank + u(o) : 0);
    return { bank, at: bank + u(e + 1), table };
}
/** v8: an art set: 32 palette bytes, the 16 background ones while a room's lanes are armed, then the metatile table. */
export const ART_SET_HEAD_BYTES = 48;
/** v8: a shared world of up to this many members has an owner map of 4 bits a cell (0 = no news), a larger one a byte a cell. */
export const NIBBLE_OWNERS = 15;
/** v6: one overlay run: u8 y, u8 x, u8 length, u8 kind, u16 arg, u16 arg2. */
export const OVERLAY_ENTRY_BYTES = 8;
/** v6: the most cells of a room the engine's per-cell tables hold (features.js `ROOM_LIMIT` is the smaller, supported size). */
export const ENGINE_MAX_CELLS = 4096;
export const ENTRANCE_ENTRY_BYTES = 4;
export const PALETTE_BYTES = 32;
export const METATILE_ENTRY_BYTES = 5;
export const CHR_TILE_BYTES = 16;

export const KIND_GATE = 1;
export const KIND_LOCATION = 2;
export const KIND_EXIT = 3;
/** v3: a cell of a struck obstacle (a rock): arg = the rock's index in its room's rock list, arg2 = 0. */
export const KIND_ROCK = 4;
/** v5 (S9): an ENTRY GATE on entering the cell: arg = the gate id (0 = no entry at all), arg2 = the moves it stands on (bit d: moving d, 0 N .. 3 W). */
export const KIND_ENTRY = 5;
/** v7 (S11): stepping onto the cell opened its obstacle: arg = the check (location id) to report, arg2 = 0. */
export const KIND_OPEN = 6;
/**
 * S15 (engine 0.13.0, format 7 still): a cell of an ARROW TRAP's lane: arg = the token of the room's trap group, +
 * LANE_UNLESS when the group is armed while the token is NOT held (the maze's `fires: 'unless_active'`), arg2 = the look.
 * An art set's second palette block = the background palettes while the lanes are armed.
 */
export const KIND_LANE = 7;
export const LANE_UNLESS = 256;
/**
 * S17 (engine 0.14.0, format 7 still): a cell a PULL reaches, or its trap's own: arg = 0, arg2 = the look, nothing else. The
 * rule is in the room's pull table; one trap of it is PULL_ENTRY_BYTES.
 */
export const KIND_PULL = 8;
export const PULL_ENTRY_BYTES = 12;
/** The background half of the palette block. */
export const BG_PALETTE_BYTES = 16;

/** v3: one action of a room's list: u8 name index (1-based, the world's action ids sorted), u16 off_code, u16 off_footprint. */
export const ACTION_ENTRY_BYTES = 5;
/** v3: facings, the mailbox's `facing` numbering (spec §5): N 0, E 1, S 2, W 3. NO_FACING: a room without item actions. */
export const FACING_NAMES = Object.freeze(['N', 'E', 'S', 'W']);
export const NO_FACING = 0xFF;
/** v3: the most actions a room may carry (a rock's through-mask is one byte) and the most rocks (the broken bits, 4 bytes). */
export const MAX_ROOM_ACTIONS = 8;
export const MAX_ROOM_ROCKS = 32;

/** v4: one block of a room's list: u16 cell, u8 flags (bit 0 = walk-pushed), u8 push_mask (bit k: the room's action k pushes it, facing). */
export const BLOCK_ENTRY_BYTES = 4;
export const BLOCK_WALK = 1;
/** v4: one button of a room's list: u16 cell, u8 token (1-based), u8 flags (bit 0 = latch), u8 event item id (0 = none), v7 u16 check (0 = none). */
export const BUTTON_ENTRY_BYTES = 7;
export const BUTTON_LATCH = 1;
/**
 * S20 (engine 0.15.0, format 7 still): flag bit 1 = a STRUCK button, a rope or a light pole: it is down while its rock is
 * broken or its event item is carried, whatever stands on it, latches nothing and has no look. The check field is its rock's index.
 */
export const BUTTON_STRUCK = 2;
/** v4: the most blocks and buttons (v7: buttons and key-side locks together) a room may carry (the engine's per-visit state; packWorld refuses more, by name). */
export const MAX_ROOM_BLOCKS = 16;
/** v7: one key-side lock of a room's list: u16 stand cell, u16 gate id (its clearance), u8 token, u8 event item id, u16 check. */
export const OPENER_ENTRY_BYTES = 8;
/** v7: a rock's fixed part: u16 at_cell, u8 through_mask, u8 n_stances, u16 check (0 = none); its stances follow. */
export const ROCK_HEAD_BYTES = 6;
export const MAX_ROOM_BUTTONS = 32;
/** v4: a block cell that is gone (sunk this visit). */
export const NO_CELL = 0xFFFF;

/**
 * nesRom/dataFormat — the constants of the packed data layout (format version 3),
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
 */
export const DATA_MAGIC = 'APMZ';
export const DATA_FORMAT_VERSION = 3;
export const HEADER_BYTES = 64;
export const ROOM_ENTRY_BYTES = 8;
export const OVERLAY_ENTRY_BYTES = 6;
export const ENTRANCE_ENTRY_BYTES = 4;
export const PALETTE_BYTES = 32;
export const METATILE_ENTRY_BYTES = 5;
export const CHR_TILE_BYTES = 16;

export const KIND_GATE = 1;
export const KIND_LOCATION = 2;
export const KIND_EXIT = 3;
/** v3: a cell of a struck obstacle (a rock): arg = the rock's index in its room's rock list, arg2 = 0. */
export const KIND_ROCK = 4;

/** v3: the per-room item-action record (header 0x34 off_room_ext): u8 start_facing, u8 n_actions, u16 off_actions, u16 off_rocks. */
export const ROOM_EXT_BYTES = 6;
/** v3: one action of a room's list: u8 name index (1-based, the world's action ids sorted), u16 off_code, u16 off_footprint. */
export const ACTION_ENTRY_BYTES = 5;
/** v3: facings, the mailbox's `facing` numbering (spec §5): N 0, E 1, S 2, W 3. NO_FACING: a room without item actions. */
export const FACING_NAMES = Object.freeze(['N', 'E', 'S', 'W']);
export const NO_FACING = 0xFF;
/** v3: the most actions a room may carry (a rock's through-mask is one byte) and the most rocks (the broken bits, 4 bytes). */
export const MAX_ROOM_ACTIONS = 8;
export const MAX_ROOM_ROCKS = 32;

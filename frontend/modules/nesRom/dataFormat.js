/**
 * nesRom/dataFormat — the constants of the packed data layout (format version 2),
 * in a leaf module so the packed stepper needs no import of the maze engine.
 * The layout itself is documented in packWorld.js.
 *
 * Version 2 (slice S3c) adds the art: a 64-byte header (v1's 32 + the art fields), the
 * palettes, the metatile table, the item and location look tables, the CHR tiles, and a
 * gate overlay's arg2 = its look. An engine built for version 1 refuses it at boot (its
 * error screen), and this converter refuses a layout that names version 1.
 */
export const DATA_MAGIC = 'APMZ';
export const DATA_FORMAT_VERSION = 2;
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

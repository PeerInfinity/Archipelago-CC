/**
 * nesRom/dataFormat — the constants of the packed data layout (format version 1),
 * in a leaf module so the packed stepper needs no import of the maze engine.
 * The layout itself is documented in packWorld.js.
 */
export const DATA_MAGIC = 'APMZ';
export const DATA_FORMAT_VERSION = 1;
export const HEADER_BYTES = 32;
export const ROOM_ENTRY_BYTES = 8;
export const OVERLAY_ENTRY_BYTES = 6;
export const ENTRANCE_ENTRY_BYTES = 4;

export const KIND_GATE = 1;
export const KIND_LOCATION = 2;
export const KIND_EXIT = 3;

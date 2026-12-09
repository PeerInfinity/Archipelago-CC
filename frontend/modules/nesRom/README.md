# nesRom: a maze world as NES ROM data

The converter's data half for the `nes-maze-rom` arc: it turns a committed maze preset into the bytes a generic NES maze engine reads, plus the AP mailbox header and manifest the host needs. Everything here is pure, synchronous JavaScript with no DOM and no substrate named in its logic, so it runs in node, vitest and a page alike. No ROM is written yet: the C engine and its `engine.layout.json` arrive in a later slice, and until then the engine's facts come from placeholders (`ENGINE_FEATURES_V1`, `PLACEHOLDER_LAYOUT`).

The JS maze engine (`mazeRoom/mazeRoomEngine.js`) stays the reference. Every table here is read through the maze's own functions (`deserializeMazeWorld`, `resolveMazeArrival`), and the tests hold the results equal to the maze's own answers (`isObstacleCleared`, `step`).

## Files

| File | What it does |
|---|---|
| `features.js` | Maps every payload key, obstacle library key and room size to a feature, and refuses a world that needs one the engine lacks, naming the room and the feature. Unclassified keys are refused too (default deny). |
| `worldInput.js` | Reads one player's rules.json: each room through `deserializeMazeWorld`, plus the AP regions, items, item pool counts and completion condition. |
| `exitTable.js` | Exits (`<room>/<AP exit name>`) and entrances (`<room>@x,y`). An exit lands where `resolveMazeArrival` says; the start is `Menu → GameStart`'s room at its entrance. |
| `manifest.js` | The id tables of the mailbox spec §3, dense from 1 by name, with tombstones against a previous manifest. Also `data_version` (CRC-32) and `romIdFor` (SHA-1, see below). |
| `ruleBytecode.js` | Compiles a gate's clearance rule to the spec §9 ops and interprets the bytecode. Any other rule kind is refused by name. |
| `dataFormat.js` | The constants of the packed data layout. |
| `packWorld.js` | `packWorld` (rules.json → data blob + manifest + measured sizes), `unpackWorld` (blob → flat tables), `describeUnpacked` (names back, for the round-trip test). The layout is documented at the top of the file. |
| `packedStepper.js` | The engine's step over the unpacked tables: the executable spec the C engine is transcribed from. |
| `apHeader.js` | The 64-byte AP header (spec §2) with its CRC-16/CCITT-FALSE, the mailbox array layout (spec §5), and the host's header scan. |
| `hash.js` | CRC-32, CRC-16/CCITT-FALSE, SHA-1 and canonical JSON. |

The driver `scripts/nesrom/pack-maze-world.mjs <preset dir> [--json]` packs a preset and prints its ids per table, data bytes per table and mailbox bytes. It writes nothing.

## rom_id

⚖ Robert, 2026-12-08: `rom_id` is a hash of the game name and the world data, so no world needs to come from a preset to get its own id. It is the first 4 bytes, read big-endian, of SHA-1 over `utf8(game name) ‖ 0x00 ‖ packed world data`, where the packed world data is exactly the blob `packWorld` returns (the `APMZ` data header and every table after it). The 64-byte AP header is not hashed (it carries the rom_id), and neither is `data_version`. The packed data holds ids, not names, so two worlds that differ only in how their regions or items are named get the same rom_id and different `data_version`s. No preset path, seed or file name goes in. `buildManifest` leaves `rom_id` null; `packWorld` packs first and then sets it with `romIdFor(game, bytes)` from `manifest.js`, the same function a ROM builder calls. `buildHeader` writes the manifest's rom_id and refuses a manifest that has none.

## Rule bytecode

The ops are postfix, one opcode byte each, with little-endian operands:

| Byte | Op | Operands | Effect |
|---|---|---|---|
| `0x00` | END | — | End of this gate's code |
| `0x01` | HAS | `item:u16 count:u8` | push `inv[item] >= count` |
| `0x02` | AND | `n:u8` | pop n, push all true (n = 0 pushes true) |
| `0x03` | OR | `n:u8` | pop n, push any true (n = 0 pushes false) |
| `0x04` | TRUE | — | push true |
| `0x05` | FALSE | — | push false |

Compiled rule kinds are `Has` (with `count`), `HasAll`, `HasAny`, `And`, `Or`, `True_` and `False_`. A library door's `clear_set` (an OR of ANDs of held items) compiles as the same ops. The stack a gate needs is measured at compile time and refused above 16 slots.

## Data layout

The packed data starts with a 32-byte header (magic `APMZ`, format version 1, the table counts, the start entrance, the goal item and the table offsets). Then come the room table (8 bytes a room), the item table, the entrance table, the gate offset table and the bytecode. Each room has a 1-bit-per-cell wall map and an overlay list of 6-byte entries (gate, location and exit cells). The full byte-by-byte layout is in the comment at the top of `packWorld.js`.

## Tests

Each file has a vitest beside it. The four acceptance pins:

- `ruleBytecode.test.js`: the bytecode equals `isObstacleCleared` for every gate instance of every test world over its exhaustive inventory lattice.
- `packWorld.test.js`: `unpackWorld(packWorld(w))` equals `deserializeMazeWorld` on every v1 field of every room.
- `packedStepper.test.js`: the packed stepper equals `mazeRoomEngine.step` over every reachable (state, input, inventory) of every room, and reports the same location and exit.
- `features.test.js`: `seedling_atlas_maze/AP_1` is refused by room and feature.

The test worlds are `procgen_maze` AP_1–3 and `procgen_topdown` AP_1.

# nesRom: a maze world as NES ROM data

The converter's data half for the `nes-maze-rom` arc: it turns a committed maze preset into the bytes a generic NES maze engine reads, plus the AP mailbox header and manifest the host needs. Everything here is pure, synchronous JavaScript with no DOM and no substrate named in its logic, so it runs in node, vitest and a page alike. `romImage.js` writes a packed world into the released engine image (`engine/`, below) and gives a playable `.nes`; the world is passed as a rules.json object, never a path, so a world built in the app converts the same way as a committed preset.

## The engine release (`engine/`)

`engine/` is a git submodule: `PeerInfinity/ap-nes-maze-engine` (MIT), `branch = release`. That branch holds built files only, written by the engine repo's CI after its build and differential pass on `main`: `engine.nes` (MMC3, with an empty data slot and an empty AP header slot), `engine.layout.json` (the slots' file offsets, the mailbox and debug-mirror offsets, `image.sha256`) and `release.json` (the source commit, the llvm-mos pin, each file's size and sha256). A gitlink bump is a new engine version. `romImage.js` refuses a layout it does not know (`KNOWN_ENGINE_LAYOUTS`: engine name, spec, data format version, engine version, mapper) and an engine image whose sha256 is not the layout's, so the converter learns each new engine version in the same change as the pointer bump. The engine C source and its own differential are in that repository's `main` branch.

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
| `packedStepper.js` | The engine's step over the unpacked tables, and (S3b) the engine loop around it: `createEngine`, `engineInput` (location bits, vanilla grants, EXIT_PENDING), `engineCommand` (ARRIVE / PARK / STAY), `engineApplyItem` (the ring) and the goal. The executable spec the C engine is transcribed from. |
| `apnesHost.js` | The host side of the mailbox (spec §2–§7), pure over a `{ read, write }` memory: attach in spec order, the item ring (with backpressure), loc_checked / loc_known, the exit event and its answer (ARRIVE / PARK / STAY), reset detection, and the §7 resync after a save-state reload (resend an unacked answer, refill the ring). |
| `apHeader.js` | The 64-byte AP header (spec §2) with its CRC-16/CCITT-FALSE, the mailbox array layout (spec §5), and the host's header scan. |
| `hash.js` | CRC-32, CRC-16/CCITT-FALSE, SHA-1, SHA-256 and canonical JSON. |
| `romImage.js` | `buildRomImage({ engine, layout, rules })`: checks the layout (`checkEngineLayout`) and the engine image (`checkEngineImage`), packs the world, writes the data blob and the 64-byte AP header at `engine.layout.json`'s file offsets, and requires exactly one valid header at the slot, carrying the manifest's rom_id. The look is the engine's built-in placeholder CHR. |

The emulator is reached only through `../nesEmulator/nesEmulator.js` (jsnes 3.1.0, Apache-2.0, a pinned npm dependency): `createNesEmulator(bytes)` → `readMem(space, offset)` / `writeMem` (space 0 = console RAM, 1 = cartridge PRG-RAM, the spec's `mailbox_space` numbering), `setButtons([...])`, `frame()`, `saveState()` / `loadState()`. Nothing else imports jsnes.

The driver `scripts/nesrom/pack-maze-world.mjs <preset dir> [--json]` packs a preset and prints its ids per table, data bytes per table and mailbox bytes. It writes nothing.

`scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--out f.nes] [--check f.nes] [--json]` builds the ROM from the engine release (`--check` exits 1 on any byte difference). `scripts/nesrom/diff-nes-maze.mjs <preset dir> [--leg lattice|sphere|random|vanilla|stay-park|save-state|all] [--moves N] [--walks N] [--gate-mode rom|host|both] [--variant compound] [--mutant wallBit|andToOr] [--tapes dir] [--tape file]` is the ROM differential (`scripts/nesrom/nesMazeDiff.mjs`): the ROM in jsnes, attached by `apnesHost.js`, against the engine model in `packedStepper.js`, and the model against `mazeRoom` `step`, after every input and grant; the end mailbox hash is compared too. Legs: `lattice` (S3a's walls and gates, the inventory through the ring), `sphere` (every sphere_log location in order to goal = 1, each check echoed back as its item), `random` (seeded walks with random grants, exits answered with the vanilla ARRIVE), `vanilla` (no host: the ROM's own fallback to the goal), `stay-park`, `save-state`. `--variant compound` is AP_1 with a rule-tree door that uses every bytecode op (the only leg that catches an AND/OR mix-up). `NES_ENGINE_DIR=<dir>` runs against another release tree (a local engine build). A diverging walk's tape goes to `--tapes`; tapes are seedlingDemo envelopes, game `apnes-maze`, with a `grants` list beside the inputs. `scripts/nesrom/record-nes-tapes.mjs --check|--write` keeps the committed sphere-walk tapes in `tapes/`; a new engine release or a re-recorded preset needs `--write`.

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

- `romImage.test.js`: for `procgen_maze` AP_1, AP_3 and `procgen_topdown` AP_1, exactly one valid header at the slot with packWorld's rom_id, a byte-identical rebuild, an in-memory world giving the same bytes, nothing changed outside the two slots; the engine files equal `release.json`; unknown layouts are refused by name.
- `romDifferential.test.js` (bounded) and `romDifferential.slow.test.js` (S2's counts: 1,000 moves per inventory of each full lattice; S3b's random walks: AP_3 1,000 + 200 HOST_GATES, topdown AP_1 300): 0 divergences vs the engine model and `step`, plus two negative controls (one wall bit; AND → OR on the compound leg).
- `romWalks.test.js`: the sphere walks and the vanilla walks to goal = 1 on `procgen_maze` AP_3 and `procgen_topdown` AP_1, bounded random walks with grants, STAY / PARK, a save-state reload mid-EXIT_PENDING, and the committed tapes replayed.
- `packedEngine.test.js`: the engine loop model against `step`, host mode (random grants, every exit answer) and vanilla mode (`step` picking items up itself).
- `apnesHost.test.js`: the host against a fake memory: attach order, ring overflow, reset, save-state reloads.

The test worlds are `procgen_maze` AP_1–3 and `procgen_topdown` AP_1.

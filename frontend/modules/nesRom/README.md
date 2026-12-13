# nesRom: a maze world as NES ROM data

The converter's data half for the `nes-maze-rom` arc: it turns a committed maze preset into the bytes a generic NES maze engine reads, plus the AP mailbox header and manifest the host needs. Everything here is pure, synchronous JavaScript with no DOM and no substrate named in its logic, so it runs in node, vitest and a page alike. `romImage.js` writes a packed world into the released engine image (`engine/`, below) and gives a playable `.nes`; the world is passed as a rules.json object, never a path, so a world built in the app converts the same way as a committed preset.

## The engine release (`engine/`)

`engine/` is a git submodule: `PeerInfinity/ap-nes-maze-engine` (MIT), `branch = release`. That branch holds built files only, written by the engine repo's CI after its build and differential pass on `main`: `engine.nes` (MMC3, with an empty data slot and an empty AP header slot), `engine.layout.json` (the slots' file offsets, the mailbox and debug-mirror offsets, `image.sha256`) and `release.json` (the source commit, the llvm-mos pin, each file's size and sha256). A gitlink bump is a new engine version. `romImage.js` refuses a layout it does not know (`KNOWN_ENGINE_LAYOUTS`: engine name, spec, data format version, engine version, mapper) and an engine image whose sha256 is not the layout's, so the converter learns each new engine version in the same change as the pointer bump. The engine C source and its own differential are in that repository's `main` branch.

The JS maze engine (`mazeRoom/mazeRoomEngine.js`) stays the reference. Every table here is read through the maze's own functions (`deserializeMazeWorld`, `resolveMazeArrival`), and the tests hold the results equal to the maze's own answers (`isObstacleCleared`, `step`).

## Files

| File | What it does |
|---|---|
| `features.js` | Maps every payload key, obstacle library key and room size to a feature, and refuses a world that needs one the engine lacks, naming the room and the feature. Unclassified keys are refused too (default deny). A concept gate's `concept` and `placement` keys need no feature: the gate is a skin over the rule gate (S4). |
| `worldInput.js` | Reads one player's rules.json: each room through `deserializeMazeWorld`, plus the AP regions, items, item pool counts and completion condition. |
| `exitTable.js` | Exits (`<room>/<AP exit name>`) and entrances (`<room>@x,y`). An exit lands where `resolveMazeArrival` says; the start is `Menu → GameStart`'s room at its entrance. |
| `manifest.js` | The id tables of the mailbox spec §3, dense from 1 by name, with tombstones against a previous manifest. Also `data_version` (CRC-32) and `romIdFor` (SHA-1, see below). |
| `ruleBytecode.js` | Compiles a gate's clearance rule to the spec §9 ops and interprets the bytecode. Any other rule kind is refused by name. |
| `dataFormat.js` | The constants of the packed data layout. |
| `chr.js` | The art (S3c, ⚖ Q6 "Art key, else colour + letter"): the looks the world needs (floor, wall, exit, entrance, player, each gate, item and location; a plain rule gate has no look, except on an exit, where it gets the exit-blocked look: a flat `COLORS.exitBlocked` fill, S4b), each from its art key's PNG frame if the world's content stack has one, else a square in the row's colour with the first letter of its symbol cut out, from `SeedlingFont.png`. Then the NES quantiser (CIE76 nearest of 54 colours; distinct row colours stay distinct), the greedy background and sprite palette allocator around the wall's colour as the backdrop (a world that does not fit is refused with the numbers), the sprite budget (8 per line, 64 in all), the hud strip (S3d: a room at most 11 cells tall, so it ends above the strip), and the CHR writer (2bpp, deduplicated, tile 0 blank; a metatile = 4 tiles + a sub-palette). |
| `packWorld.js` | `packWorld` (rules.json → data blob + manifest + measured sizes), `unpackWorld` (blob → flat tables), `describeUnpacked` (names back, for the round-trip test). The layout is documented at the top of the file. |
| `packedStepper.js` | The engine's step over the unpacked tables, and (S3b) the engine loop around it: `createEngine`, `engineInput` (location bits, vanilla grants, EXIT_PENDING), `engineCommand` (ARRIVE / PARK / STAY), `engineApplyItem` (the ring) and the goal. The executable spec the C engine is transcribed from. |
| `apnesHost.js` | The host side of the mailbox (spec §2–§7), pure over a `{ read, write }` memory: attach in spec order, the item ring (with backpressure), loc_checked / loc_known, the exit event and its answer (ARRIVE / PARK / STAY), reset detection, and the §7 resync after a save-state reload (resend an unacked answer, refill the ring). |
| `apHeader.js` | The 64-byte AP header (spec §2) with its CRC-16/CCITT-FALSE, the mailbox array layout (spec §5), and the host's header scan. |
| `hash.js` | CRC-32, CRC-16/CCITT-FALSE, SHA-1, SHA-256 and canonical JSON. |
| `romScreen.testkit.js` | Test helper (not a test): what a ROM's screen must show, decoded from the image's own bytes (header offsets, palettes, metatiles, item and location looks, CHR), with each gate's state from the engine model; also `bootVanilla` (a ROM booted with no host into VANILLA) and `pathToRoom` (the engine model's shortest vanilla path to a room). |
| `romImage.js` | `buildRomImage({ engine, layout, rules, art })`: checks the layout (`checkEngineLayout`) and the engine image (`checkEngineImage`), packs the world, writes the data blob and the 64-byte AP header at `engine.layout.json`'s file offsets, and requires exactly one valid header at the slot, carrying the manifest's rom_id. Since data format 2 the art is in the data slot; the engine copies its CHR to CHR-RAM at boot. Engine 0.4.0 (S3d) also reads the item looks: the hud below the room shows the held items, and an open door is drawn as the cell beneath it. Engine 0.5.0 (S4b) applies at most one ring slot and repaints at most one door cell a frame (a burst no longer overruns the frame); `KNOWN_ENGINE_LAYOUTS` knows 0.5.0 only. |

The emulator is reached only through `../nesEmulator/nesEmulator.js` (jsnes 3.1.0, Apache-2.0, a pinned npm dependency): `createNesEmulator(bytes)` → `readMem(space, offset)` / `writeMem` (space 0 = console RAM, 1 = cartridge PRG-RAM, the spec's `mailbox_space` numbering), `setButtons([...])`, `frame()`, `saveState()` / `loadState()`. Nothing else imports jsnes.

The art sources come from `scripts/nesrom/nesArt.mjs` (node): `SeedlingFont.png` decoded by `decodePng`, and the world's content stack loaded by the maze's own `loadMazeTileArt` (`nesArtSources`, async), or `nesArtSourcesSync`, which refuses a world whose stack carries art. No committed procgen maze world has an art layer in its stack, so all their looks are colour + letter.

The driver `scripts/nesrom/pack-maze-world.mjs <preset dir> [--json]` packs a preset and prints its ids per table, data bytes per table and mailbox bytes. It writes nothing.

`scripts/nesrom/make-nes-maze-rom.mjs <preset dir> [--out f.nes] [--json]` builds the ROM from the engine release, on demand. ROMs are never committed (⚖ Robert 2026-12-09, "On demand, no hash": this reversed Q5's committed + checked ROM set); the build is deterministic (`romBuild.test.js`). `scripts/nesrom/diff-nes-maze.mjs <preset dir> [--leg lattice|sphere|random|vanilla|stay-park|save-state|all] [--moves N] [--walks N] [--gate-mode rom|host|both] [--variant compound] [--mutant wallBit|andToOr] [--tapes dir] [--tape file]` is the ROM differential (`scripts/nesrom/nesMazeDiff.mjs`): the ROM in jsnes, attached by `apnesHost.js`, against the engine model in `packedStepper.js`, and the model against `mazeRoom` `step`, after every input and grant; the end mailbox hash is compared too. Legs: `lattice` (S3a's walls and gates, the inventory through the ring), `sphere` (every sphere_log location in order to goal = 1, each check echoed back as its item), `random` (seeded walks with random grants, exits answered with the vanilla ARRIVE), `vanilla` (no host: the ROM's own fallback to the goal), `stay-park`, `save-state`. `--variant compound` is AP_1 with a rule-tree door that uses every bytecode op (the only leg that catches an AND/OR mix-up). `NES_ENGINE_DIR=<dir>` runs against another release tree (a local engine build). A diverging walk's tape goes to `--tapes`; tapes are seedlingDemo envelopes, game `apnes-maze`, with a `grants` list beside the inputs. `scripts/nesrom/record-nes-tapes.mjs --check|--write` keeps the committed sphere-walk tapes in `tapes/`; a new engine release or a re-recorded preset needs `--write`.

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

The packed data starts with a 64-byte header (magic `APMZ`, format version 2, the table counts, the start entrance, the goal item, the table offsets, and the art's offsets and fixed looks). Then come the room table (8 bytes a room), the item table, the entrance table, the gate offset table and the bytecode. Each room has a 1-bit-per-cell wall map and an overlay list of 6-byte entries (gate, location and exit cells; a gate's arg2 is its look). Then the art: 32 palette bytes, the metatile table (5 bytes a look), the item and location look tables and the CHR tiles. The art is inside rom_id; it is not in data_version. The full byte-by-byte layout is in the comment at the top of `packWorld.js`.

## Tests

Each file has a vitest beside it. The four acceptance pins:

- `ruleBytecode.test.js`: the bytecode equals `isObstacleCleared` for every gate instance of every test world over its exhaustive inventory lattice.
- `packWorld.test.js`: `unpackWorld(packWorld(w))` equals `deserializeMazeWorld` on every v1 field of every room.
- `packedStepper.test.js`: the packed stepper equals `mazeRoomEngine.step` over every reachable (state, input, inventory) of every room, and reports the same location and exit.
- `features.test.js`: `seedling_atlas_maze/AP_1` is refused by room and feature.

- `romImage.test.js`: for `procgen_maze` AP_1, AP_3 and `procgen_topdown` AP_1, exactly one valid header at the slot with packWorld's rom_id, a byte-identical rebuild, an in-memory world giving the same bytes, nothing changed outside the two slots; the engine files equal `release.json`; unknown layouts are refused by name.
- `romDifferential.test.js` (bounded) and `romDifferential.slow.test.js` (S2's counts: 1,000 moves per inventory of each full lattice; S3b's random walks: AP_3 1,000 + 200 HOST_GATES, topdown AP_1 300): 0 divergences vs the engine model and `step`, plus two negative controls (one wall bit; AND → OR on the compound leg).
- `romWalks.test.js`: the sphere walks and the vanilla walks to goal = 1 on `procgen_maze` AP_3 and `procgen_topdown` AP_1, bounded random walks with grants, STAY / PARK (both worlds since S4), a save-state reload mid-EXIT_PENDING, and the committed tapes replayed. The save-state leg reports `answer_kept`: when the play-on after the answer crosses another exit, the host's last answer is that exit's and it rightly does not resend; both ways are pinned.
- `romConceptMaze.test.js` (S4): the maze-only concept world `concept_maze` AP_1 (both gate concepts, guardian and water, in the maze; two coloured keys), built in memory at the unchanged engine release: every leg (sphere, random, vanilla, STAY / PARK, save state, the first inventories of the lattice) at 0 divergences, and the pixels: walked in VANILLA to each concept gate's room while it is closed, every pixel equals the ROM's bytes, and the gate shows its content-set colour (the maze's default content set), held in the ROM's palette bytes; likewise each concept item's sprite.
- `packedEngine.test.js`: the engine loop model against `step`, host mode (random grants, every exit answer) and vanilla mode (`step` picking items up itself).
- `apnesHost.test.js`: the host against a fake memory: attach order, ring overflow, reset, save-state reloads.
- `chr.test.js`: the palette is jsnes's, the quantiser is the CIE76 nearest, the font is read from the PNG equal to its producer's glyphs, the looks follow Q6, the allocator refuses a world with too many colours (with the numbers), the CHR decodes back to the looks.
- `romBuild.test.js`: the CLI spawned twice on `procgen_maze/AP_3` gives byte-identical images with exactly one valid header; a changed preset colour and a moved engine image each change the bytes, where expected.
- `romPixels.test.js`: the AP_3 ROM, built in memory, in jsnes (VANILLA), in its start room and in the first room with doors (walked to on the engine model's shortest path): every pixel of every cell equals the colour decoded from the image's own CHR, metatile and palette bytes, each cell's dominant colour equals chr.js's look, and each door shows its content-set colour.
- `romExitBlocked.test.js` (S4b, ⚖ Robert ad072db1): a locked exit looks locked. On concept_maze AP_1 and procgen_topdown AP_1, hosted ROMs, the screen decoded from the image's bytes: a closed plain rule gate on an exit shows the exit-blocked colour (`COLORS.exitBlocked` through chr.js's quantiser); after the grant that opens it (ROM_RULES and HOST_GATES) it shows the exit look; a room entered with the gate already open shows the exit look. Control: the same ROM with that gate's look byte zeroed draws the exit while the gate is still closed, so the look comes from the engine's gate-look path. ⚖ Robert a319ab15: a closed plain rule gate on a LOCATION cell gets the same red (`COLORS.locationBlocked`) under the item's sprite, so it shows through the sprite's cut-out letter (topdown AP_1's 4 such cells: red while closed, floor once open or on entry with it open).
- `romBurst.test.js` (S4b, engine 0.5.0, ⚖ Robert 1a2d2931): a burst of every item in one host poll, in every room of procgen_topdown AP_1: no overrun (the mailbox `tick` advances once a frame), the N items applied one a frame, and a 1-frame press around the burst moves the player as with no items. Engine 0.4.0 applied the whole ring in one frame and lost that press in the busiest room.
- `romDoorsHud.test.js` (S3d, engine 0.4.0): hosted ROMs, the screen decoded from the image's bytes as above (`romScreen.testkit.js`, shared with romPixels). A door is drawn while its gate is closed and as the cell beneath it (exit, entrance or floor) once open: the key arrives through the ring while the player stands in the room (ROM_RULES and HOST_GATES), and a room entered with its door already open. The hud: after each grant the strip below the room shows one look per held item id in id order, no count; past `slots` (procgen_topdown AP_1) only the first `slots` ids; the engine's `hud_slots` equals the number computed from the ROM's location looks.

The test worlds are `procgen_maze` AP_1–3, `procgen_topdown` AP_1 and (S4) `concept_maze` AP_1.

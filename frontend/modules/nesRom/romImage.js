/**
 * nesRom/romImage — a world + the released engine image → a playable .nes image.
 *
 * Pure, synchronous and browser-safe (no fs, no Buffer, no node:crypto), so a world
 * built in the app converts exactly as a committed preset does: the caller supplies
 * the world as a rules.json OBJECT, never a path (⚖ the maintainer 2026-12-08, "a system that
 * doesn't require the game data to come from a preset").
 *
 *   const { bytes } = buildRomImage({ engine, layout, rules, art });
 *
 *   engine  the engine image's bytes (the `frontend/modules/nesRom/engine/` submodule's
 *           engine.nes: the engine repo's `release` branch)
 *   layout  that release's engine.layout.json, parsed
 *   rules   a maze world's rules.json, parsed
 *   art     the world's art sources, `{ font, frames }` (chr.js; node: scripts/nesrom/nesArt.mjs)
 *
 * Steps: refuse a layout this converter does not know (checkEngineLayout); refuse an
 * engine image whose sha256/size is not the layout's, or whose two holes are not empty;
 * pack the world (packWorld: the data blob, the manifest, rom_id = romIdFor over the
 * packed bytes); write the data blob into the data slot and the 64-byte AP header
 * (buildHeader with the layout's mailbox space/offset, ring slots, tick and
 * capabilities) into the header slot, at engine.layout.json's FILE offsets; then scan
 * the result and require exactly one valid header, at the layout's slot, carrying
 * the manifest's rom_id. Nothing else in the image changes: since data format 2 (S3c) the
 * look (CHR tiles, palettes, metatiles) is in the data slot, and the engine copies it to
 * CHR-RAM at boot. The world's features are checked against the release's `features`
 * list (features.js).
 */
import { DATA_FORMAT_VERSION } from './dataFormat.js';
import { packWorld } from './packWorld.js';
import {
    buildHeader, headerCounts, mailboxLayout, scanHeader,
    CAP_ROM_RULES, CAP_HOST_GATES, CAP_VANILLA_FALLBACK, CAP_REALTIME, CAP_BATTERY_MAILBOX, HEADER_SIZE,
} from './apHeader.js';
import { SPEC_VERSION } from './manifest.js';
import { sha256, toHex } from './hash.js';
import { WorldRefusal } from './worldRefusal.js';

/** The engine layouts this converter knows. A gitlink bump to an engine with any other
 *  value is refused by name until this table (and the converter) learn it. */
export const KNOWN_ENGINE_LAYOUTS = Object.freeze({
    engine: 'ap-nes-maze-engine',
    spec: [SPEC_VERSION],
    data_format_version: [DATA_FORMAT_VERSION],
    // 0.2.0 (S3b): the ring, location checks, exits (EXIT_PENDING, ARRIVE/PARK/STAY), the
    // vanilla fallback and the goal flag; the mirror grew to 0x160 and the S2
    // harness-inventory block is gone, so a 0.1.0 release is refused (its harness differs).
    // 0.3.0 (S3c): the art. Data format 2 (the looks, palettes and CHR in the data slot);
    // no CHR-ROM (8 KiB CHR-RAM the engine fills at boot), so the image is 32 KiB + 16.
    // A 0.2.0 release reads data format 1 and is refused.
    // 0.4.0 (S3d): the HUD (the held items' looks, from the data's off_item_looks, layout "hud")
    // and an open door drawn as the cell beneath it, redrawn when its gate opens or closes. Same
    // data format 2; the mirror gains hud_slots. A 0.3.0 release draws no HUD and is refused.
    // 0.5.0 (S4b): at most one ring slot applied a frame and one door cell repainted a frame, so a
    // burst of items (a reconnect's refill) no longer overruns the frame and loses a press. Same data
    // format and mirror. A 0.4.0 release overruns on a burst and is refused.
    // 0.6.0 (S6): the hud strip is gone; Start opens a pause menu with every held item kind (layout "menu",
    // ⚖ the maintainer 2026-12-13 6fe6f0b0); the mirror's hud_slots byte (0x153) is menu_open now. Same data
    // format. A 0.5.0 release draws the strip and has no menu: refused.
    // 0.7.0 (S7, ⚖ the maintainer 2026-12-14 181d7db6 + 4f7f35ae): ITEM ACTIONS, data format 3: the facing (mailbox
    // 0x28; the player's look per facing with the maze's tick), TURN (B + d-pad), USE (A: the selected action;
    // Select: the next usable one), rocks a use breaks (per visit), a refused move turns the player; a 14-tall room
    // scrolled up 8 px. The mirror gains facing, sel_action, broken and room_actions (0x154..0x15A). A 0.6.0 release
    // reads data format 2 and has no item actions: refused.
    // 0.8.0 (S8, ⚖ the maintainer 2026-12-14 31a25dc5): BLOCKS, SINKS AND BUTTONS, data format 4: walk and struck
    // blocks, sinks that consume a block, hold and latch buttons whose tokens open gates (ROM-evaluated in both gate
    // modes), per visit; their looks; a press during a push's redraw held and applied after the last cell. The mirror
    // gains blocks, latched and push_hold (0x15B..0x16F); PRG-RAM gains the engine's state block. A 0.7.0 release
    // reads data format 3 and has no blocks: refused.
    // 0.9.0 (S9, ⚖ the maintainer 2026-12-14 bc3ffd02 + 31a25dc5; planner rulings 2026-12-14 Q1–Q5): the SHARED LEVEL
    // WORLD, ENTRY GATES, DOORS and LATCH EVENTS, data format 5: a level's regions share one world (one room record, one
    // visit; an owner map per cell); walking onto a cell another region owns is a crossing (CROSS_TAKEN, answered
    // ARRIVE / STAY, a press meanwhile held: ⚖ the maintainer 2026-12-14 2400afbb); entry gates refuse a move by its
    // direction; a latch's event item (sent by the host) keeps it down. The mirror gains pending_cross and cross_hold.
    // A 0.8.0 release reads data format 4 and has none of these: refused.
    // 0.10.0 (S10, ⚖ the maintainer 2026-12-15 92620a11 + 721b08af): SCROLLING, data format 6, 64 KiB of PRG: a room over
    // one screen (features.js ROOM_LIMIT) is shown through a camera that keeps the player centred and stops at the
    // room's edges, 4 frames a step; a press meanwhile is held and an item waits; a 15-wide room fills the picture; the
    // room is drawn from a look table (a shorter blank). The mirror's blocks move to 0x174 as 16 x u16. A 0.9.0 release
    // reads data format 5 and draws one screen: refused.
    // 0.11.0 (S11, ⚖ the maintainer 248d671d + 1b6adaa2): OPENED OBSTACLES, data format 7: a step reports the rock, latch,
    // key-side lock or stepped-onto obstacle it opened as a check with no cell. A 0.10.0 release reads data format 6: refused.
    // 0.12.0 (S12, ⚖ the maintainer 2026-12-16 691fd225): a refused exit changes nothing: STAY undoes its step and takes the
    // step's checks back, and loc_seq follows the exit's event. Data format 7 still; a 0.11.0 release keeps the step: refused.
    // 0.13.0 (S15, ⚖ the maintainer 2026-12-20 2817a95a): ARROW TRAPS: a step that would end on an armed lane is refused;
    // lanes red while armed, dark while silent, by swapping the bg palettes (header 0x44). Data format 7 still (a world
    // without traps packs to the same bytes); a 0.12.0 release does not know the lane entries: refused.
    // 0.14.0 (S17, ⚖ the maintainer 2026-12-20 a8132c46): PULLS: a step or a WAIT that a trap takes ends on the trap's cell, a
    // pass arms it; a step's crossing is the one of the cell it ENDS on. The pull table (header 0x46) and overlay kind 8; the
    // dots turn as the lanes do. Data format 7 still; the mirror gains pull_armed. A 0.13.0 release knows neither: refused.
    // 0.15.0 (S20, ⚖ the maintainer 2026-12-21): ROPES and LIGHT POLES: a STRUCK button (flag bit 1) is down while its rock is
    // broken or its event item is carried. Data format 7 and the mirror still. A 0.14.0 release would press it by standing on
    // the rope's cell: refused.
    // 0.16.0 (S22, ⚖ the maintainer 2026-12-23): STARTING ITEMS: header 0x33 and the list after the item table, given only
    // when no host answers; a strike in a room with many runs is faster. Data format 7 still. A 0.15.0 release ignores the
    // list without a word: refused.
    // 0.17.0 (S23, ⚖ the maintainer 2026-12-23 "A: the whole world"): data format 8, 128 KiB of PRG: the data in up to 11 banks
    // of 8 KiB, a room's bank and art set (palettes, metatiles) shown when it loads, the menu's when it opens. The mirror's
    // counts are written when they change. A 0.16.0 release reads data format 7 from one bank: refused.
    engine_version: ['0.17.0'],
    mapper: [4],
});

const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);

/** Throws, naming the field, unless `layout` is an engine.layout.json this converter knows. */
export function checkEngineLayout(layout) {
    const who = 'checkEngineLayout';
    if (!layout || typeof layout !== 'object') throw new Error(`${who}: no engine.layout.json`);
    const K = KNOWN_ENGINE_LAYOUTS;
    if (layout.engine !== K.engine) throw new Error(`${who}: engine "${layout.engine}" is not ${K.engine}`);
    for (const f of ['spec', 'data_format_version', 'engine_version']) {
        if (!K[f].includes(layout[f])) throw new Error(`${who}: unknown ${f} ${JSON.stringify(layout[f])} (known: ${K[f].join(', ')})`);
    }
    if (!K.mapper.includes(layout.board?.mapper)) throw new Error(`${who}: unknown board mapper ${layout.board?.mapper}`);
    for (const f of ['data_slot', 'header_slot', 'mailbox', 'image', 'capabilities', 'board', 'menu']) {
        if (!layout[f]) throw new Error(`${who}: layout has no ${f} (not a BUILT engine.layout.json?)`);
    }
    for (const f of ['file_size', 'data_slot_file_offset', 'header_slot_file_offset', 'sha256']) {
        if (layout.image[f] === undefined) throw new Error(`${who}: layout.image has no ${f}`);
    }
    if (num(layout.header_slot.size) !== HEADER_SIZE) throw new Error(`${who}: header slot is ${layout.header_slot.size}, the header is ${HEADER_SIZE} bytes`);
    return layout;
}

/** The apHeader layout object (mailbox space/offset, ring, tick, capability bits) of an engine layout. */
export function headerLayoutOf(layout) {
    const c = layout.capabilities;
    const capabilities = (c.ROM_RULES ? CAP_ROM_RULES : 0) | (c.HOST_GATES ? CAP_HOST_GATES : 0)
        | (c.VANILLA_FALLBACK ? CAP_VANILLA_FALLBACK : 0) | (c.REALTIME ? CAP_REALTIME : 0)
        | (c.BATTERY_MAILBOX ? CAP_BATTERY_MAILBOX : 0);
    return {
        mailbox_space: layout.mailbox.space,
        mailbox_offset: num(layout.mailbox.offset),
        ring_slots: layout.ring_slots,
        tick_hz: layout.tick_hz,
        capabilities,
    };
}

/** Throws unless `engine` is the image `layout` describes, with both holes empty. */
export function checkEngineImage(engine, layout) {
    const who = 'checkEngineImage';
    const img = layout.image;
    if (engine.length !== img.file_size) throw new Error(`${who}: engine image is ${engine.length} bytes, the layout says ${img.file_size}`);
    const got = toHex(sha256(engine));
    if (got !== img.sha256) throw new Error(`${who}: engine image sha256 ${got} is not the layout's ${img.sha256}`);
    const ds = img.data_slot_file_offset, hs = img.header_slot_file_offset;
    if (engine.subarray(ds, ds + num(layout.data_slot.max_size)).some((b) => b !== 0)) throw new Error(`${who}: data slot not empty`);
    if (engine.subarray(hs, hs + num(layout.header_slot.size)).some((b) => b !== 0)) throw new Error(`${who}: header slot not empty`);
}

/** PRG ROM bytes of an iNES image (the header scan reads PRG, spec §2). */
export function prgOf(image, layout) {
    return image.subarray(16, 16 + layout.board.prg_rom_kb * 1024);
}

/**
 * @param {{ engine: Uint8Array, layout: object, rules: object, art: object, player?: string, packOpts?: object }} args
 * @returns {{ bytes: Uint8Array, packed: object, manifest: object, header: Uint8Array,
 *             mailbox: object, scan: object, headerLayout: object }}
 */
export function buildRomImage({ engine, layout, rules, art, player = '1', packOpts = {} }) {
    const who = 'buildRomImage';
    checkEngineLayout(layout);
    const eng = engine instanceof Uint8Array ? engine : Uint8Array.from(engine);
    checkEngineImage(eng, layout);
    // the world's features are checked against the RELEASE's list (S3b: 0.2.0 implements
    // every v1 feature, so a world is refused by name only for something it truly lacks)
    if (!art) throw new Error(`${who}: no art sources ({ font, frames }: scripts/nesrom/nesArt.mjs)`);
    const packed = packWorld(rules, { engineFeatures: layout.features, ...packOpts, art, player });
    const slotMax = num(layout.data_slot.max_size);
    if (packed.bytes.length > slotMax) throw new WorldRefusal(`this world is too big for an NES ROM: it takes ${packed.bytes.length} bytes (at most ${slotMax})`);
    const headerLayout = headerLayoutOf(layout);
    const mailbox = mailboxLayout(headerCounts(packed.manifest), headerLayout);
    if (mailbox.total > num(layout.mailbox.max_size)) throw new WorldRefusal(`this world has too many checks and locks for an NES ROM: their lists take ${mailbox.total} bytes (at most ${num(layout.mailbox.max_size)})`);
    const header = buildHeader(packed.manifest, headerLayout);

    const bytes = Uint8Array.from(eng);
    bytes.set(packed.bytes, layout.image.data_slot_file_offset);
    bytes.set(header, layout.image.header_slot_file_offset);

    const scan = scanHeader(prgOf(bytes, layout)); // throws on 0 or >1 valid headers
    if (scan.offset !== num(layout.header_slot.prg_offset)) throw new Error(`${who}: header found at PRG 0x${scan.offset.toString(16)}, the layout's slot is ${layout.header_slot.prg_offset}`);
    if (`0x${scan.header.rom_id.toString(16).padStart(8, '0')}` !== packed.manifest.rom_id) throw new Error(`${who}: scanned rom_id differs from the manifest's`);
    return { bytes, packed, manifest: packed.manifest, header, mailbox, scan, headerLayout };
}

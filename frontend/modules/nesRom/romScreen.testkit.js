/**
 * nesRom/romScreen.testkit — what a ROM's screen must show, decoded INDEPENDENTLY from the ROM file's own
 * bytes (S3c's method, shared by romPixels.test.js and, since S3d, romDoorsHud.test.js).
 *
 * The data slot's header offsets, each art set (32 palette bytes, 16 armed ones, the metatile table), the set of
 * each room and of the menu, the item and location look tables and the 2bpp CHR are read here with a DataView from the image bytes, not through chr.js or
 * unpackWorld's art. Which look a cell shows is decided the way the engine does (src/engine.c cell_look):
 * a wall; else a CLOSED gate with a look; else an arrow trap's lane (S15) or a cell a pull reaches (S17); else an exit; else the room's entrance cell;
 * else floor. Whether a gate is open comes from the engine MODEL (packedStepper.gateOpen over the unpacked bytecode), never from
 * the ROM. Colours are compared as jsnes renders them (its NTSC table). ⛔ No preset-derived value is pinned.
 */
import { expect } from 'vitest';
import { NES_MASTER_RGB } from './chr.js';
import { KIND_EXIT, KIND_GATE, KIND_LANE, KIND_LOCATION, KIND_PULL } from './dataFormat.js';
import { createEngine, engineArrive, engineInput, gateOpen } from './packedStepper.js';
import { MB, ROM_STATE } from './apnesHost.js';
import { createNesEmulator, loadJsnes } from '../nesEmulator/nesEmulator.js';

// jsnes is loaded once, asynchronously (nesEmulator.js: no static import, so a page can use the vendored copy).
await loadJsnes();

/** the engine's room origin (src/engine.c ROOM_OX/ROOM_OY, in tiles): every cell is one 16×16 attribute quadrant */
export const ROOM_OX = 2;
export const ROOM_OY = 2;
/**
 * S7 (⚖ the maintainer 2026-12-14 181d7db6 Q3, the 8 px scroll the planner agreed): a 14-cell-tall room keeps its origin
 * (tile rows 2..29) and is shown scrolled up 8 px, its sprites with it, so it lands on screen rows 1..28, inside the
 * TV crop. Every shorter room is not scrolled. Stated here from the ruling, not read from the engine.
 */
export const TALL_ROOM_HEIGHT = 14;
/**
 * S10 (⚖ the maintainer 2026-12-15 92620a11 Q-S10-1 "smooth follow, player centred", 721b08af Q-S10-5 "scroll as
 * normal"): the view is the TV crop, 15 × 14 cells. Along an axis where the room is at least as big as the view, the first
 * cell shown is the player's less half the view, held inside the room; a smaller room rests at (ROOM_OX, ROOM_OY).
 * `cameraOf` = that first cell, `roomScroll` = how many px the room's origin is moved up and left at rest. Stated here
 * from the rulings, not read from the engine.
 */
export const VIEW = Object.freeze({ width: 15, height: TALL_ROOM_HEIGHT });
const cameraAxis = (at, size, view) => Math.max(0, Math.min(size - view, at - Math.floor(view / 2)));
export const cameraOf = (room, x, y) => ({ x: cameraAxis(x, room.width, VIEW.width), y: cameraAxis(y, room.height, VIEW.height) });
export const roomScroll = (room, x, y) => {
    const c = cameraOf(room, x, y);
    return { x: room.width >= VIEW.width ? c.x * 16 + 8 : 0, y: room.height >= VIEW.height ? c.y * 16 + 8 : 0 };
};
/** whether cell (cx, cy) lies wholly inside the view at rest */
export const inView = (room, x, y, cx, cy) => {
    const c = cameraOf(room, x, y);
    return cx >= c.x && cx < c.x + VIEW.width && cy >= c.y && cy < c.y + VIEW.height;
};
/** A one-screen room's vertical scroll (S7). */
export const roomScrollY = (room) => (room.height === TALL_ROOM_HEIGHT ? 8 : 0);
export const rgb = (nesIndex) => NES_MASTER_RGB[nesIndex & 0x3F];
/** jsnes's framebuffer is 0xBBGGRR */
export const fbRgb = (v) => ((v & 0xFF) << 16) | (v & 0xFF00) | ((v >> 16) & 0xFF);

export const dominant = (values) => {
    const n = new Map();
    for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
};

/** The art read straight from the ROM file (`layout` = the release's engine.layout.json). */
export function decodeRomArt(rom, layout) {
    const slot = layout.image.data_slot_file_offset;
    const d = new DataView(rom.buffer, rom.byteOffset + slot);
    const u16 = (o) => d.getUint16(o, true);
    expect(String.fromCharCode(rom[slot], rom[slot + 1], rom[slot + 2], rom[slot + 3])).toBe('APMZ');
    expect(rom[slot + 4]).toBe(layout.data_format_version);
    const itemCount = u16(0x08);
    const offArt = u16(0x20), setBytes = u16(0x22), offChr = u16(0x24), chrTiles = u16(0x26);
    const offItemLooks = u16(0x28), offLocLooks = u16(0x2A), lookCount = rom[slot + 0x2C];
    const fixed = { floor: rom[slot + 0x2D], wall: rom[slot + 0x2E], exit: rom[slot + 0x2F], entrance: rom[slot + 0x30], player: rom[slot + 0x31],
        // v3 (S7): the player's look per facing N E S W (0 = the plain player look)
        facing: [0, 1, 2, 3].map((f) => rom[slot + 0x36 + f]) };
    /** Art set `k`: its palettes, the background ones while a room's lanes are armed (S15), and a look's 16×16 2bpp values (0..3) with its sub-palette. */
    const readSet = (k) => {
        const at = slot + offArt + k * setBytes, offMeta = at + 48, cache = new Map();
        const readLook = (id) => {
            expect(id).toBeGreaterThan(0);
            expect(id).toBeLessThanOrEqual(lookCount);
            const m = offMeta + (id - 1);
            const v = new Uint8Array(256);
            for (let y = 0; y < 16; y++) {
                for (let x = 0; x < 16; x++) {
                    const t = rom[m + ((y >> 3) * 2 + (x >> 3)) * lookCount];
                    expect(t).toBeLessThan(chrTiles);
                    const b = slot + offChr + t * 16 + (y & 7);
                    v[y * 16 + x] = ((rom[b] >> (7 - (x & 7))) & 1) | (((rom[b + 8] >> (7 - (x & 7))) & 1) << 1);
                }
            }
            return { v, sub: rom[m + 4 * lookCount] };
        };
        return { palettes: Array.from(rom.subarray(at, at + 32)), armed: Array.from(rom.subarray(at + 32, at + 48)),
            look: (id) => cache.get(id) ?? cache.set(id, readLook(id)).get(id) };
    };
    const sets = Array.from({ length: rom[slot + 0x34] }, (_, k) => readSet(k));
    /** the art set of room `id` (1-based): the region table's bank and record, the record's byte 8 */
    const setOf = (id) => {
        const e = slot + u16(0x16) + (id - 1) * 3;
        return sets[rom[slot + rom[e] * 0x2000 + (rom[e + 1] | (rom[e + 2] << 8)) + 8]];
    };
    const menu = sets[rom[slot + 0x35]];
    // v4 (S8): header 0x3C → the four block / button looks (walk block, struck block, button up, button down); 0 = none
    const offBlocks = u16(0x3C);
    const blockLooks = offBlocks ? { walk: rom[slot + offBlocks], struck: rom[slot + offBlocks + 1], up: rom[slot + offBlocks + 2], down: rom[slot + offBlocks + 3] } : null;
    const locationLook = (locId) => rom[slot + offLocLooks + locId - 1];
    const itemLook = (itemId) => rom[slot + offItemLooks + itemId - 1];
    return { ...sets[0], sets, setOf, menu, fixed, locationLook, itemLook, itemCount, lookCount, blockLooks };
}

/**
 * The screen of a ROM in a running emulator. `fb()` = the last framebuffer, `mb(off)` = a mailbox byte,
 * `t` = unpackWorld of the data slot (room geometry and the gates' bytecode only), `art` = decodeRomArt,
 * `gates()` = { counts, gateMode, gateBits } for packedStepper.gateOpen: the model's inventory, not the ROM's; S15:
 * `armed` = the model says the room's lanes are armed or (S17) its pulls live (what `expectPixel` draws with until the next `roomCells()`).
 */
export function romScreen({ fb, mb, t, art, H, gates }) {
    const MB_REGION = 0x22, MB_X = 0x25, MB_Y = 0x26, MB_FACING = 0x28;
    const locDone = (id) => ((mb(H.off_loc_checked + ((id - 1) >> 3)) | mb(H.off_loc_known + ((id - 1) >> 3))) >> ((id - 1) & 7)) & 1;
    const roomId = () => mb(MB_REGION) | (mb(MB_REGION + 1) << 8);
    let set = art.sets[0], bgPalettes = set.palettes;

    /** The room on screen now, cell by cell: each cell's background look and its sprites, from the bytes alone. */
    function roomCells() {
        const id = roomId();
        const room = t.rooms[id - 1];
        const px = { x: mb(MB_X), y: mb(MB_Y) };
        const ov = room.overlay;
        const g = gates();
        set = art.setOf(id);
        bgPalettes = g.armed ? set.armed : set.palettes;
        const all = (cell, kind) => { const r = []; for (let i = 0; i < ov.n; i++) if (ov.cell[i] === cell && ov.kind[i] === kind) r.push(i); return r; };
        const cells = [];
        for (let cy = 0; cy < room.height; cy++) {
            for (let cx = 0; cx < room.width; cx++) {
                const c = cy * room.width + cx;
                const doors = all(c, KIND_GATE).filter((i) => ov.arg2[i]);
                // S7: a rock broken this visit is open (`g.broken`: its cells, from the model)
                const closed = g.broken?.has(c) ? undefined : doors.find((i) => !gateOpen(t, ov.arg[i], g.counts, g.gateMode ?? 0, g.gateBits ?? null));
                let bg = art.fixed.floor, why = 'floor';
                // S8: a block or a button (`g.live`: cell → look, from the model's blocks and buttons) over all but a wall
                if (room.walls[c]) { bg = art.fixed.wall; why = 'wall'; } else if (g.live?.has(c)) { bg = g.live.get(c); why = 'live'; } else if (closed !== undefined) { bg = ov.arg2[closed]; why = 'gate'; } else if (all(c, KIND_LANE).length) { bg = ov.arg2[all(c, KIND_LANE)[0]]; why = 'lane'; } else if (all(c, KIND_PULL).length) { bg = ov.arg2[all(c, KIND_PULL)[0]]; why = 'pull'; } else if (all(c, KIND_EXIT).length) { bg = art.fixed.exit; why = 'exit'; } else if (cx === room.entranceX && cy === room.entranceY) { bg = art.fixed.entrance; why = 'entrance'; }
                const sprites = [];
                if (cx === px.x && cy === px.y) {
                    const f = mb(MB_FACING);
                    sprites.push(f < 4 && art.fixed.facing?.[f] ? art.fixed.facing[f] : art.fixed.player);
                }
                for (const l of all(c, KIND_LOCATION)) if (art.locationLook(ov.arg[l]) && !locDone(ov.arg[l])) sprites.push(art.locationLook(ov.arg[l]));
                cells.push({ cx, cy, c, bg, why, sprites, doors: doors.map((i) => ({ gate: ov.arg[i], look: ov.arg2[i] })), gate: why === 'gate' ? bg : 0 });
            }
        }
        return { roomId: id, room, cells };
    }
    /** the colour (an NES index) of pixel i of a 16×16 cell: the first sprite with ink there, else the background look */
    const expectPixel = (bg, sprites, i) => {
        for (const sp of sprites) {
            const L = set.look(sp);
            if (L.v[i]) return set.palettes[16 + L.sub * 4 + L.v[i]];
        }
        if (!bg) return bgPalettes[0];
        const B = set.look(bg);
        return B.v[i] ? bgPalettes[B.sub * 4 + B.v[i]] : bgPalettes[0];
    };
    /** pixel i of the 16×16 block whose top-left tile is (tx, ty) */
    const scroll = () => { const r = t.rooms[roomId() - 1]; return r ? roomScroll(r, mb(MB_X), mb(MB_Y)) : { x: 0, y: 0 }; };
    const at = (tx, ty, i, sy = scroll()) => fbRgb(fb()[(ty * 8 - sy.y + (i >> 4)) * 256 + tx * 8 - sy.x + (i & 15)]);
    const cellTile = (cell) => [ROOM_OX + cell.cx * 2, ROOM_OY + cell.cy * 2];
    const shown = (tx, ty) => { const sy = scroll(); return Array.from({ length: 256 }, (_, i) => at(tx, ty, i, sy)); };
    /** how many of the block's 256 pixels differ from (bg look, sprite looks); and the first few */
    const mismatches = (tx, ty, bg, sprites) => {
        let bad = 0;
        const first = [];
        const sy = scroll();
        for (let i = 0; i < 256; i++) {
            if (at(tx, ty, i, sy) !== rgb(expectPixel(bg, sprites, i))) { bad += 1; if (first.length < 3) first.push(i); }
        }
        return { bad, first };
    };
    return { roomId, roomCells, expectPixel, at, cellTile, shown, mismatches };
}

const INPUT_NAMES = ['N', 'E', 'S', 'W', 'WAIT'];

/**
 * Boot `rom` in headless jsnes with no host: BOOT_WAIT times out into VANILLA and the start room is drawn.
 * `H` = the AP header (scanHeader), `layout` = engine.layout.json. Returns the mailbox reader, the framebuffer
 * box and `press(input)` (one joypad press, one frame down and one up, then settle). Moved here from
 * romPixels.test.js (S4: romConceptMaze.test.js uses it too).
 */
export function bootVanilla(rom, H, layout) {
    const box = { fb: null };
    const emu = createNesEmulator(rom, { onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    const mb = (o) => emu.readMem(H.mailbox_space, H.mailbox_offset + o);
    for (let i = 0; i < 600 && mb(MB.rom_state) !== ROM_STATE.VANILLA; i++) emu.frame();
    expect(mb(MB.rom_state)).toBe(ROM_STATE.VANILLA);
    const settle = () => { for (let i = 0; i < 30; i++) emu.frame(); }; // the room and the sprites drawn
    settle();
    const press = (input) => {
        emu.setButtons([layout.inputs.buttons[INPUT_NAMES[input]]]); emu.frame();
        emu.setButtons([]); settle();
    };
    return { mb, box, press, emu };
}

/**
 * The shortest vanilla input path (the engine model, packedStepper, from the start entrance) to the first state
 * in another room than the start for which `want(roomId, engine)` holds: `{ path, e }`, or null. Checks are taken on the
 * way (vanilla grants), so the model's counts are what the ROM will hold there.
 */
export function pathToRoom(t, want) {
    const e0 = createEngine(t, true);
    engineArrive(t, e0, t.startEntrance);
    const key = (e) => `${e.room},${e.x},${e.y},${e.locChecked.join('.')}`;
    const clone = (e) => ({ ...e, counts: Uint8Array.from(e.counts), locChecked: Uint8Array.from(e.locChecked), locKnown: Uint8Array.from(e.locKnown) });
    const seen = new Set([key(e0)]);
    let frontier = [{ e: e0, path: [] }];
    while (frontier.length) {
        const next = [];
        for (const { e, path } of frontier) {
            for (let input = 0; input < 4; input++) {
                const f = clone(e);
                if (engineInput(t, f, input) === null || seen.has(key(f))) continue;
                seen.add(key(f));
                if (f.room !== e0.room && want(f.room, f)) return { path: [...path, input], e: f };
                next.push({ e: f, path: [...path, input] });
            }
        }
        frontier = next;
    }
    return null;
}

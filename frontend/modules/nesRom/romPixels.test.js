/**
 * nes-maze-rom S3c acceptance 3: the pixels. The procgen_maze/AP_3 ROM, built on demand in memory
 * (buildRomImage over the engine release; ROMs are never committed, ⚖ Robert 2026-12-09), boots in
 * headless jsnes with no host, falls back to VANILLA and draws its start room. For every cell of that room:
 *   - the colour on screen equals the colour decoded INDEPENDENTLY from the ROM file's own bytes: the
 *     data header's art offsets, the palette bytes, the metatile table and the 2bpp CHR are read here from
 *     the image bytes
 *     with a DataView (not through chr.js or unpackWorld's art), the cell's look chosen the way the
 *     engine does (wall > gate look > exit > entrance > floor; the player and each unchecked location
 *     as a sprite on top). Checked per pixel, and as the cell's dominant colour;
 *   - the dominant colour equals chr.js's quantised colour for that look (buildArt on the same rules);
 *   - a door cell shows its content-set row's colour, and the ROM's palette bytes hold that colour.
 * Colours are compared as jsnes renders them (its NTSC table). ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createNesEmulator } from '../nesEmulator/nesEmulator.js';
import { KIND_EXIT, KIND_GATE, KIND_LOCATION } from './dataFormat.js';
import { unpackWorld } from './packWorld.js';
import { scanHeader } from './apHeader.js';
import { buildRomImage } from './romImage.js';
import { TRANSPARENT, buildArt, NES_MASTER_RGB } from './chr.js';
import { readMazeRules } from './worldInput.js';
import { buildManifest } from './manifest.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { MB, ROM_STATE } from './apnesHost.js';
import { createEngine, engineArrive, engineInput } from './packedStepper.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRESET = join(REPO, 'frontend/presets/procgen_maze/AP_3');
const rel = loadEngineRelease();
const RULES = readPresetRules(PRESET);
const ROM = buildRomImage({ engine: rel.engine, layout: rel.layout, rules: RULES, art: nesArtSourcesSync(RULES) }).bytes;
// the engine's room origin (src/engine.c ROOM_OX/ROOM_OY, in tiles): every cell is one 16×16 attribute quadrant
const ROOM_OX = 2, ROOM_OY = 2;
const rgb = (nesIndex) => NES_MASTER_RGB[nesIndex & 0x3F];
const fbRgb = (v) => ((v & 0xFF) << 16) | (v & 0xFF00) | ((v >> 16) & 0xFF); // jsnes framebuffer is 0xBBGGRR

/** The art read straight from the ROM file: the data slot's v2 header, palettes, metatiles, CHR. */
function decodeRomArt(rom) {
    const slot = rel.layout.image.data_slot_file_offset;
    const d = new DataView(rom.buffer, rom.byteOffset + slot);
    const u16 = (o) => d.getUint16(o, true);
    expect(String.fromCharCode(rom[slot], rom[slot + 1], rom[slot + 2], rom[slot + 3])).toBe('APMZ');
    expect(rom[slot + 4]).toBe(rel.layout.data_format_version);
    const offPal = u16(0x20), offMeta = u16(0x22), offChr = u16(0x24), chrTiles = u16(0x26);
    const offLocLooks = u16(0x2A), lookCount = rom[slot + 0x2C];
    const palettes = Array.from(rom.subarray(slot + offPal, slot + offPal + 32));
    const fixed = { floor: rom[slot + 0x2D], wall: rom[slot + 0x2E], exit: rom[slot + 0x2F], entrance: rom[slot + 0x30], player: rom[slot + 0x31] };
    /** a look's 16×16 2bpp values (0..3) and its sub-palette */
    const cache = new Map();
    const look = (id) => cache.get(id) ?? cache.set(id, readLook(id)).get(id);
    const readLook = (id) => {
        expect(id).toBeGreaterThan(0);
        expect(id).toBeLessThanOrEqual(lookCount);
        const m = slot + offMeta + (id - 1) * 5;
        const v = new Uint8Array(256);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const t = rom[m + (y >> 3) * 2 + (x >> 3)];
                expect(t).toBeLessThan(chrTiles);
                const b = slot + offChr + t * 16 + (y & 7);
                v[y * 16 + x] = ((rom[b] >> (7 - (x & 7))) & 1) | (((rom[b + 8] >> (7 - (x & 7))) & 1) << 1);
            }
        }
        return { v, sub: rom[m + 4] };
    };
    const locationLook = (locId) => rom[slot + offLocLooks + locId - 1];
    return { palettes, fixed, look, locationLook, lookCount };
}

function boot(rom, H) {
    const box = { fb: null };
    const emu = createNesEmulator(rom, { onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    const mb = (o) => emu.readMem(H.mailbox_space, H.mailbox_offset + o);
    for (let i = 0; i < 600 && mb(MB.rom_state) !== ROM_STATE.VANILLA; i++) emu.frame();
    expect(mb(MB.rom_state)).toBe(ROM_STATE.VANILLA);
    const settle = () => { for (let i = 0; i < 30; i++) emu.frame(); }; // the room and the sprites drawn
    settle();
    /** one joypad press (one frame down, one up), then settle */
    const press = (input) => {
        emu.setButtons([rel.layout.inputs.buttons[INPUT_NAMES[input]]]); emu.frame();
        emu.setButtons([]); settle();
    };
    return { mb, box, press };
}

const INPUT_NAMES = ['N', 'E', 'S', 'W', 'WAIT'];

/** The shortest vanilla input path (the engine model, packedStepper) to the first room showing a door. */
function pathToDoorRoom(t, hasDoor) {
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
                if (f.room !== e0.room && hasDoor(f.room)) return { path: [...path, input], e: f };
                next.push({ e: f, path: [...path, input] });
            }
        }
        frontier = next;
    }
    return null;
}

const dominant = (values) => {
    const n = new Map();
    for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
};

describe('the procgen_maze/AP_3 ROM on screen (S3c acceptance 3)', () => {
    const rules = RULES;
    const input = readMazeRules(rules, '1');
    const built = buildManifest(input);
    const art = buildArt(input, built, nesArtSourcesSync(rules));
    const byId = new Map(art.looks.map((l) => [l.id, l]));
    const { offset, header: H } = scanHeader(ROM.subarray(16));
    const t = unpackWorld(ROM.subarray(rel.layout.image.data_slot_file_offset, 16 + offset)); // geometry only
    const rom = decodeRomArt(ROM);
    const { mb, box, press } = boot(ROM, H);
    const locDone = (id) => (mb(H.off_loc_checked + ((id - 1) >> 3)) >> ((id - 1) & 7)) & 1;

    /** The room on screen now, cell by cell, its expected looks from the ROM's bytes alone. */
    function roomCells() {
        const roomId = mb(MB.region_id) | (mb(MB.region_id + 1) << 8); // room ids count from 1
        const room = t.rooms[roomId - 1];
        const px = { x: mb(MB.player_x), y: mb(MB.player_y) };
        const ov = room.overlay;
        const at = (cell, kind) => { for (let i = 0; i < ov.n; i++) if (ov.cell[i] === cell && ov.kind[i] === kind) return i; return -1; };
        const cells = [];
        for (let cy = 0; cy < room.height; cy++) {
            for (let cx = 0; cx < room.width; cx++) {
                const c = cy * room.width + cx;
                const g = at(c, KIND_GATE);
                let bg = rom.fixed.floor, why = 'floor';
                if (room.walls[c]) { bg = rom.fixed.wall; why = 'wall'; } else if (g >= 0 && ov.arg2[g]) { bg = ov.arg2[g]; why = 'gate'; } else if (at(c, KIND_EXIT) >= 0) { bg = rom.fixed.exit; why = 'exit'; } else if (cx === room.entranceX && cy === room.entranceY) { bg = rom.fixed.entrance; why = 'entrance'; }
                const sprites = [];
                if (cx === px.x && cy === px.y) sprites.push(rom.fixed.player);
                const l = at(c, KIND_LOCATION);
                if (l >= 0 && rom.locationLook(ov.arg[l]) && !locDone(ov.arg[l])) sprites.push(rom.locationLook(ov.arg[l]));
                cells.push({ cx, cy, bg, why, sprites, gate: why === 'gate' ? bg : 0 });
            }
        }
        return { roomId, room, cells };
    }
    const expectPixel = (cell, i) => {
        for (const sp of cell.sprites) {
            const L = rom.look(sp);
            if (L.v[i]) return rom.palettes[16 + L.sub * 4 + L.v[i]];
        }
        const B = rom.look(cell.bg);
        return B.v[i] ? rom.palettes[B.sub * 4 + B.v[i]] : rom.palettes[0];
    };
    const screen = (cell, i) => fbRgb(box.fb[((ROOM_OY + cell.cy * 2) * 8 + (i >> 4)) * 256 + (ROOM_OX + cell.cx * 2) * 8 + (i & 15)]);
    const shown = (cell) => Array.from({ length: 256 }, (_, i) => screen(cell, i));

    /** Every pixel = the ROM's own bytes; every cell's dominant colour = chr.js's look. */
    function checkRoom(label) {
        const { room, cells } = roomCells();
        let bad = 0;
        const first = [];
        for (const cell of cells) {
            for (let i = 0; i < 256; i++) {
                if (screen(cell, i) !== rgb(expectPixel(cell, i))) { bad += 1; if (first.length < 5) first.push(`(${cell.cx},${cell.cy}) px ${i} ${cell.why}`); }
            }
        }
        expect(cells.length).toBe(room.width * room.height);
        expect(bad, `${label}: ${first.join('; ')}`).toBe(0);
        for (const cell of cells) {
            const B = byId.get(cell.bg);
            const want = Array.from({ length: 256 }, (_, i) => {
                let v = B.pixels[i] === TRANSPARENT ? art.palettes.backdrop : B.pixels[i];
                for (const sp of [...cell.sprites].reverse()) { const S = byId.get(sp); if (S.pixels[i] !== TRANSPARENT) v = S.pixels[i]; }
                return rgb(v);
            });
            expect(dominant(shown(cell)), `${label} (${cell.cx},${cell.cy}) ${cell.why}`).toBe(dominant(want));
        }
        return cells;
    }

    it('the start room: VANILLA at the start entrance; every pixel from the ROM\'s bytes, every cell\'s dominant colour chr.js\'s', () => {
        const roomId = t.entranceRoom[t.startEntrance];
        expect(mb(MB.region_id) | (mb(MB.region_id + 1) << 8)).toBe(roomId);
        expect([mb(MB.player_x), mb(MB.player_y)]).toEqual([t.entranceX[t.startEntrance], t.entranceY[t.startEntrance]]);
        const cells = checkRoom('start room');
        expect(new Set(cells.map((c) => c.why)).size).toBeGreaterThanOrEqual(3);
        expect(cells.some((c) => c.sprites.length)).toBe(true);
    });

    it('a room with doors, walked to in VANILLA: the same per pixel, and each door shows its content-set colour, held in the ROM\'s palette bytes', () => {
        const hasDoor = (roomId) => {
            const ov = t.rooms[roomId - 1].overlay;
            for (let i = 0; i < ov.n; i++) if (ov.kind[i] === KIND_GATE && ov.arg2[i]) return true;
            return false;
        };
        const plan = pathToDoorRoom(t, hasDoor);
        expect(plan, 'no door room is reachable in vanilla').not.toBeNull();
        for (const inp of plan.path) press(inp);
        expect(mb(MB.region_id) | (mb(MB.region_id + 1) << 8)).toBe(plan.e.room);
        expect([mb(MB.player_x), mb(MB.player_y)]).toEqual([plan.e.x, plan.e.y]);
        const cells = checkRoom(`room ${plan.e.room}`);
        const doors = cells.filter((c) => c.why === 'gate' && c.sprites.length === 0);
        expect(doors.length).toBeGreaterThan(0);
        const rows = new Set(Object.values(DEFAULT_OBSTACLES).map((o) => o.color));
        for (const cell of doors) {
            const look = byId.get(cell.gate);
            expect(rows.has(look.colour), look.what).toBe(true);
            const nes = art.flat.get(look.colour);
            const L = rom.look(cell.gate);
            expect(rom.palettes.slice(L.sub * 4 + 1, L.sub * 4 + 4), look.what).toContain(nes);
            expect(dominant(shown(cell)), look.what).toBe(rgb(nes));
        }
    });
});

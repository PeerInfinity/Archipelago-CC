/**
 * nes-maze-rom S3c acceptance 3: the pixels. The procgen_maze/AP_3 ROM, built on demand in memory
 * (buildRomImage over the engine release; ROMs are never committed, ⚖ Robert 2026-12-09), boots in
 * headless jsnes with no host, falls back to VANILLA and draws its start room. For every cell of that room:
 *   - the colour on screen equals the colour decoded INDEPENDENTLY from the ROM file's own bytes: the
 *     data header's art offsets, the palette bytes, the metatile table and the 2bpp CHR are read here from
 *     the image bytes
 *     with a DataView (not through chr.js or unpackWorld's art), the cell's look chosen the way the
 *     engine does (wall > CLOSED gate look > exit > entrance > floor, a gate's state from the engine model
 *     over the ROM's held items; the player and each unchecked location as a sprite on top). Checked per
 *     pixel, and as the cell's dominant colour. The decoding lives in romScreen.testkit.js (S3d);
 *   - the dominant colour equals chr.js's quantised colour for that look (buildArt on the same rules);
 *   - a door cell shows its content-set row's colour, and the ROM's palette bytes hold that colour.
 * Colours are compared as jsnes renders them (its NTSC table). ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createNesEmulator } from '../nesEmulator/nesEmulator.js';
import { KIND_GATE } from './dataFormat.js';
import { unpackWorld } from './packWorld.js';
import { scanHeader } from './apHeader.js';
import { buildRomImage } from './romImage.js';
import { TRANSPARENT, buildArt } from './chr.js';
import { readMazeRules } from './worldInput.js';
import { buildManifest } from './manifest.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { MB, ROM_STATE } from './apnesHost.js';
import { createEngine, engineArrive, engineInput } from './packedStepper.js';
import { decodeRomArt, dominant, rgb, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRESET = join(REPO, 'frontend/presets/procgen_maze/AP_3');
const rel = loadEngineRelease();
const RULES = readPresetRules(PRESET);
const ROM = buildRomImage({ engine: rel.engine, layout: rel.layout, rules: RULES, art: nesArtSourcesSync(RULES) }).bytes;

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


describe('the procgen_maze/AP_3 ROM on screen (S3c acceptance 3)', () => {
    const rules = RULES;
    const input = readMazeRules(rules, '1');
    const built = buildManifest(input);
    const art = buildArt(input, built, nesArtSourcesSync(rules));
    const byId = new Map(art.looks.map((l) => [l.id, l]));
    const { offset, header: H } = scanHeader(ROM.subarray(16));
    const t = unpackWorld(ROM.subarray(rel.layout.image.data_slot_file_offset, 16 + offset)); // geometry only
    const rom = decodeRomArt(ROM, rel.layout);
    const { mb, box, press } = boot(ROM, H);
    // the ROM's held items (the mirror's inventory), for the MODEL's gateOpen: since engine 0.4.0 an open door
    // is drawn as the cell beneath it. VANILLA is ROM_RULES.
    const DBG = parseInt(rel.layout.debug_mirror.offset, 16), INV = parseInt(rel.layout.debug_mirror.fields.inventory, 16);
    const counts = () => Uint8Array.from({ length: t.itemCount + 1 }, (_, id) => (id ? mb(DBG - parseInt(rel.layout.mailbox.offset, 16) + INV + id) : 0));
    const scr = romScreen({ fb: () => box.fb, mb, t, art: rom, H, gates: () => ({ counts: counts() }) });
    const roomCells = scr.roomCells;
    const shown = (cell) => scr.shown(...scr.cellTile(cell));

    /** Every pixel = the ROM's own bytes; every cell's dominant colour = chr.js's look. */
    function checkRoom(label) {
        const { room, cells } = roomCells();
        let bad = 0;
        const first = [];
        for (const cell of cells) {
            const m = scr.mismatches(...scr.cellTile(cell), cell.bg, cell.sprites);
            bad += m.bad;
            if (m.bad && first.length < 5) first.push(`(${cell.cx},${cell.cy}) px ${m.first[0]} ${cell.why}`);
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

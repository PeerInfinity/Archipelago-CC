/**
 * nes-maze-rom S7 acceptance 2: a 14-cell-tall room (⚖ the maintainer 2026-12-14 181d7db6 Q3; the 8 px vertical scroll
 * the planner agreed). A constructed 15×14 room (itemActionWorld.testkit.js: one room, made in memory, nothing
 * committed) is built into a ROM and booted with no host. Every cell, decoded INDEPENDENTLY from the ROM file's
 * own bytes (romScreen.testkit.js), must show at its place scrolled up 8 px (roomScrollY), the player's facing look
 * and sprite moved up with it; then:
 *   - a door cell repaint (a key picked up) and a rock repaint (a strike) leave every other cell where it was
 *     (the screen does not jump: the NMI writes the scroll after every vblank update);
 *   - the pause menu (unscrolled) and its close redraw the room at the same place;
 *   - the bottom 8 px row (screen tile row 29, nametable C after the scroll) is the backdrop: it is blank, and it
 *     also lies inside the TV crop's bottom 8 px;
 *   - 15 tall and 16 wide need scrolling (S10: romScroll.test.js plays them).
 */
import { describe, expect, it } from 'vitest';
import { buildRomImage } from './romImage.js';
import { scanHeader } from './apHeader.js';
import { checkWorldFeatures } from './features.js';
import { unpackWorld } from './packWorld.js';
import { createEngine, engineArrive, enginePad, engineInput } from './packedStepper.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { itemActionPicture } from '../mazeRoom/mazeItemActions.fixtures.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { MB, ROM_STATE } from './apnesHost.js';
import { NES_CANDIDATES } from './chr.js';
import { createNesEmulator } from '../nesEmulator/nesEmulator.js';
import { decodeRomArt, fbRgb, rgb, romScreen, roomScrollY, TALL_ROOM_HEIGHT } from './romScreen.testkit.js';

const rel = loadEngineRelease();

/** 15 wide, 14 tall: the sword S, a rock r beside the door R it guards, the key K, the goal X on the bottom row. */
export const TALL_ROOM = Object.freeze([
    '###############',
    '#P..S.........#',
    '#.............#',
    '#..#..........#',
    '#.............#',
    '#.....#.......#',
    '#.............#',
    '#.........#...#',
    '#.............#',
    '#.............#',
    '#..K..........#',
    '#.............#',
    '#.......r.R.X.#',
    '###############',
]);

const build = (rows) => {
    const rules = oneRoomRules(itemActionPicture(rows), { game: 'Tall Room Fixture' });
    return buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
};

/** Boot with no host, then drive the pad with the model alongside (its counts / broken rocks give the expected looks). */
function bootTall(bytes) {
    const box = { fb: null };
    const emu = createNesEmulator(bytes, { onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    const { offset, header: H } = scanHeader(bytes.subarray(16));
    const mb = (o) => emu.readMem(H.mailbox_space, H.mailbox_offset + o);
    for (let i = 0; i < 600 && mb(MB.rom_state) !== ROM_STATE.VANILLA; i++) emu.frame();
    expect(mb(MB.rom_state)).toBe(ROM_STATE.VANILLA);
    const t = unpackWorld(bytes.subarray(rel.layout.image.data_slot_file_offset, 16 + offset));
    const model = createEngine(t, true);
    engineArrive(t, model, t.startEntrance);
    const settle = () => { for (let i = 0; i < 30; i++) emu.frame(); };
    settle();
    const room = () => t.rooms[model.room - 1];
    const brokenCells = () => new Set((room().rocks ?? []).filter((_, i) => (model.broken[i >> 3] >> (i & 7)) & 1).map((r) => r.atCell));
    const art = decodeRomArt(bytes, rel.layout);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: model.counts, broken: brokenCells() }) });
    const press = (keys) => { emu.setButtons(keys); emu.frame(); emu.setButtons([]); settle(); };
    const DIRS = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
    const pad = (ev) => {
        const input = enginePad(t, model, ev);
        if (input >= 0) engineInput(t, model, input);
        press(ev.a ? ['A'] : ev.select ? ['SELECT'] : [...(ev.bHeld ? ['B'] : []), DIRS[ev.dir]]);
    };
    /** every cell of the room: its 256 pixels = its looks, read at the scrolled place */
    const badCells = () => scr.roomCells().cells.map((cell) => ({ cell, ...scr.mismatches(...scr.cellTile(cell), cell.bg, cell.sprites) }))
        .filter((m) => m.bad > 0).map((m) => `(${m.cell.cx},${m.cell.cy}) ${m.cell.why}: ${m.bad} px`);
    return { emu, box, mb, t, model, art, scr, pad, press, settle, badCells, room };
}

describe('a 14-tall room on the NES screen (S7 acceptance 2)', () => {
    const built = build(TALL_ROOM);
    const g = bootTall(built.bytes);

    it('the room is 14 tall and scrolled 8 px; every cell is drawn, decoded from the ROM bytes, the facing player included', () => {
        expect(g.room().height).toBe(TALL_ROOM_HEIGHT);
        expect(roomScrollY(g.room())).toBe(8);
        expect(g.model.facing).toBeLessThan(4); // an item-action world: the player has a facing look
        expect(g.art.fixed.facing.every((l) => l > 0)).toBe(true);
        expect(g.badCells()).toEqual([]);
        // the same cells read UNscrolled do not match (the check sees the scroll)
        const { cells } = g.scr.roomCells();
        const unscrolled = cells.filter((c) => {
            const [tx, ty] = g.scr.cellTile(c);
            let bad = 0;
            for (let i = 0; i < 256; i++) if (g.scr.at(tx, ty, i, { x: 0, y: 0 }) !== rgb(g.scr.expectPixel(c.bg, c.sprites, i))) bad += 1;
            return bad > 0;
        });
        expect(unscrolled.length).toBeGreaterThan(0);
    });

    it('the bottom 8 px row (scrolled in from nametable C) is blank, and lies in the TV crop', () => {
        const backdrop = rgb(g.art.palettes[0]);
        let bad = 0;
        for (let y = 232; y < 240; y++) for (let x = 0; x < 256; x++) if (fbRgb(g.box.fb[y * 256 + x]) !== backdrop) bad += 1;
        expect(bad).toBe(0);
        // the room's last cell row ends at screen y 231: the crop's bottom 8 px (232..239) hold nothing of the room
        expect((2 + TALL_ROOM_HEIGHT * 2) * 8 - roomScrollY(g.room())).toBe(232);
    });

    it('a door repaint (the key picked up) and a rock repaint (a strike) do not move the screen; the menu round trip neither', () => {
        // walk: right to the sword (3 E), then down the column to the key's row and onto it
        const path = [1, 1, 1];
        for (const d of path) g.pad({ dir: d });
        expect(g.badCells()).toEqual([]);
        // to the key at (3,10): left 2, down 9 (column 2 is clear), right 1
        g.pad({ dir: 3 }); g.pad({ dir: 3 });
        for (let i = 0; i < 9; i++) g.pad({ dir: 2 });
        g.pad({ dir: 1 });
        expect([g.model.x, g.model.y]).toEqual([3, 10]);
        expect(g.badCells()).toEqual([]); // the door R is open now (drawn as floor), every other cell in place
        // to the rock's left at (7,12): down 2, right 4; face E and strike
        g.pad({ dir: 2 }); g.pad({ dir: 2 });
        for (let i = 0; i < 4; i++) g.pad({ dir: 1 });
        expect([g.model.x, g.model.y]).toEqual([7, 12]);
        // the selection at the room load was Wait (nothing held then): Select moves it to the sword (the one action)
        for (let i = 0; i < 3 && g.model.sel !== 1; i++) g.pad({ select: true });
        expect(g.model.sel).toBe(1);
        g.pad({ a: true });
        expect([...g.model.broken].some((b) => b !== 0)).toBe(true);
        expect(g.badCells()).toEqual([]);
        // the pause menu (unscrolled) and back
        g.press(['START']);
        g.press(['START']);
        expect(g.badCells()).toEqual([]);
    });

    it('every quantiser colour (chr.js NES_CANDIDATES) reaches the PPU unchanged through the engine\'s palette upload', () => {
        // the candidates written into the data's palette bytes (13 non-backdrop slots a boot); palette RAM read back
        const slot = rel.layout.image.data_slot_file_offset;
        const offPal = built.bytes[slot + 0x20] | (built.bytes[slot + 0x21] << 8);
        const slots = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15, 17];
        const changed = [];
        for (let k0 = 0; k0 < NES_CANDIDATES.length; k0 += slots.length) {
            const img = Uint8Array.from(built.bytes);
            const cols = NES_CANDIDATES.slice(k0, k0 + slots.length);
            cols.forEach((c, k) => { img[slot + offPal + slots[k]] = c; });
            const emu = createNesEmulator(img, {});
            for (let i = 0; i < 300; i++) emu.frame();
            const pal = emu.saveState().machine.ppu.vramMem;
            cols.forEach((c, k) => { if (pal[0x3F00 + slots[k]] !== c) changed.push(`${c.toString(16)} -> ${pal[0x3F00 + slots[k]].toString(16)}`); });
        }
        expect(changed).toEqual([]);
        // and the control: a colour the quantiser leaves out IS changed by the upload (the check sees it)
        const img = Uint8Array.from(built.bytes);
        img[slot + offPal + 3] = 0x2D;
        const emu = createNesEmulator(img, {});
        for (let i = 0; i < 300; i++) emu.frame();
        expect(emu.saveState().machine.ppu.vramMem[0x3F03]).not.toBe(0x2D);
    });

    it('15 tall and 16 wide need `scrolling`: an engine without it refuses them by name', () => {
        const tall15 = [...TALL_ROOM.slice(0, 13), '#.............#', TALL_ROOM[13]];
        expect(tall15.length).toBe(15);
        const without = rel.layout.features.filter((f) => f !== 'scrolling');
        const check = (rows) => checkWorldFeatures(oneRoomRules(itemActionPicture(rows)).preset_sidecars['1'], without);
        expect(() => check(tall15)).toThrow(/room room uses scrolling \(15×15 is over one screen \(at most 15 wide and 14 tall\)/);
        expect(() => check(TALL_ROOM)).not.toThrow();
        const wide16 = TALL_ROOM.map((r) => `${r.slice(0, 1)}.${r.slice(1)}`);
        expect(wide16[0].length).toBe(16);
        expect(() => check(wide16)).toThrow(/room room uses scrolling \(16×14 is over one screen/);
    });
});


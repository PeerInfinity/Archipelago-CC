/**
 * nes-maze-rom S6: the pause menu (⚖ the maintainer 2026-12-13 6fe6f0b0 Q1 "As proposed", Q2 "Remove the strip").
 *
 * Engine 0.6.0: Start opens a full-screen menu (only while PLAYING, or VANILLA in a room) and closes it. It is a flag
 * (debug mirror `menu_open`), not a rom_state, so the protocol and the step are unchanged. It shows one look per held
 * item id (count ≥ 1), in item id order, no count, slot k at the layout's `menu` grid; an item's look is a SPRITE look,
 * drawn as background with the data's sprite palettes loaded as the background palettes. While it is open the d-pad
 * and A do nothing, the ring still applies (a kind newly held appears), and ARRIVE / PARK close it first. Closing
 * draws the room again. The 0.4.0 hud strip below the room is gone.
 *
 * ROMs are built on demand in memory (never committed) and hosted through nesMazeDiff's rig, so the engine model
 * checks the ROM after every grant and command. Every expected pixel is decoded from the ROM file's own bytes
 * (romScreen.testkit.js). The frame is read whole (clipToTvSize false): the PPU's output, not a TV's crop.
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { CMD_ARRIVE, CMD_PARK } from './packedStepper.js';
import { MENU_SLOTS } from './chr.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, fbRgb, rgb, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const L = rel.layout;
const M = L.menu;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const MENU_OPEN = num(L.debug_mirror.fields.menu_open);
const INPUTS = num(L.debug_mirror.fields.inputs);
const worlds = new Map();
const world = (p) => worlds.get(p) ?? worlds.set(p, buildWorld({ engine: rel.engine, layout: L, rules: readPresetRules(join(REPO, 'frontend/presets', p)) })).get(p);
const WORLDS = ['procgen_maze/AP_3', 'procgen_topdown/AP_1', 'concept_maze/AP_1'];

/** A hosted boot at the start entrance, the whole frame readable. JS `step` comparisons are off (warps). */
function hosted(p, o = {}) {
    const w = world(p);
    const box = { fb: null };
    const rig = createRig(w, { gateMode: 0, vanilla: !!o.vanilla, emu: { clipToTvSize: false }, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    expect(rig.divergences).toEqual([]);
    rig.js = null;
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const dbg = (off) => rig.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + off);
    const dbg16 = (off) => dbg(off) | (dbg(off + 1) << 8);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: rig.model.counts }) });
    const frames = (n) => { for (let i = 0; i < n; i++) rig.frame(); };
    /** one press of a pad button (1 frame down, 1 up), then frames to draw */
    const tap = (button, after = 12) => { // a room draw (closing) takes several frames with rendering off
        rig.emu.setButtons([button]); rig.frame();
        rig.emu.setButtons([]); frames(after);
    };
    const command = (cmd, arg) => {
        rig.queue.push({ cmd, arg, js: null });
        rig.sendNext();
        rig.settle(`command ${cmd}(${arg})`);
        frames(4);
    };
    return { rig, t, art, scr, mb, dbg, dbg16, frames, tap, command, H, box };
}

const slotTile = (k) => [M.tile_x + (k % M.per_row) * M.pitch, M.tile_y + Math.floor(k / M.per_row) * M.pitch];

/** pixel i of the 16×16 block at tile (tx, ty) as the menu draws `look` (0 = blank): a sprite look on the bg with the sprite palettes */
const menuPixel = (art, look, i) => {
    if (!look) return art.menu.palettes[16];
    const Lk = art.menu.look(look);
    return Lk.v[i] ? art.menu.palettes[16 + Lk.sub * 4 + Lk.v[i]] : art.menu.palettes[16];
};

/**
 * The whole screen is the menu: every 16×16 block of the 32×30 tile screen (rows 0..27, the grid's) is the slot's look
 * (the k-th held id's, by id) or blank. Returns the ids shown.
 */
function expectMenu(s, label) {
    const held = [];
    for (let id = 1; id <= s.t.itemCount; id++) if (s.rig.model.counts[id] > 0 && s.art.itemLook(id)) held.push(id);
    const want = new Map();
    held.forEach((id, k) => { if (k < MENU_SLOTS) want.set(slotTile(k).join(','), s.art.itemLook(id)); });
    const bad = [];
    for (let ty = 0; ty + 1 < 30; ty += 2) {
        for (let tx = 0; tx < 32; tx += 2) {
            const look = want.get(`${tx},${ty}`) ?? 0;
            let n = 0;
            for (let i = 0; i < 256; i++) if (s.scr.at(tx, ty, i) !== rgb(menuPixel(s.art, look, i))) n += 1;
            if (n) bad.push(`tile (${tx},${ty}) ${look ? `look ${look}` : 'blank'}: ${n} px`);
        }
    }
    expect(bad, label).toEqual([]);
    expect(s.dbg(MENU_OPEN), `${label}: menu_open`).toBe(1);
    return held;
}

/** Every cell of the room on screen equals the ROM's bytes, per pixel; and nothing is drawn below the room. */
function expectRoom(s, label) {
    const { room, cells } = s.scr.roomCells();
    const bad = cells.map((c) => ({ c, m: s.scr.mismatches(...s.scr.cellTile(c), c.bg, c.sprites) })).filter((x) => x.m.bad);
    expect(bad.map((x) => `(${x.c.cx},${x.c.cy}) ${x.c.why}: ${x.m.bad} px`), label).toEqual([]);
    // no hud strip any more: every block below the room's last row is the backdrop
    const below = [];
    for (let ty = 2 + room.height * 2; ty + 1 < 30; ty += 2) {
        for (let tx = 0; tx < 32; tx += 2) {
            for (let i = 0; i < 256; i++) if (s.scr.at(tx, ty, i) !== rgb(s.art.palettes[0])) { below.push(`(${tx},${ty})`); break; }
        }
    }
    expect(below, `${label}: below the room`).toEqual([]);
    expect(s.dbg(MENU_OPEN), `${label}: menu_open`).toBe(0);
}

describe('the pause menu (S6, engine 0.6.0)', () => {
    it('the layout\'s menu grid is the one chr.js checks, it lies inside the TV-safe area, and has room for every committed world', () => {
        expect(M.rows * M.per_row).toBe(MENU_SLOTS);
        expect(M.per_row).toBeLessThanOrEqual(8);
        expect(M.pitch % 2).toBe(0); // a look is one attribute quadrant
        expect(M.tile_x % 2).toBe(0);
        expect(M.tile_y % 2).toBe(0);
        const [lx, ly] = slotTile(MENU_SLOTS - 1);
        expect(M.tile_x).toBeGreaterThanOrEqual(1); // the outer 8 px a TV crops
        expect(lx + 2).toBeLessThanOrEqual(31);
        expect(ly + 2).toBeLessThanOrEqual(29);
        for (const p of WORLDS) expect(world(p).built.packed.manifest.items.length, p).toBeLessThanOrEqual(MENU_SLOTS);
    });

    it('procgen_topdown/AP_1: every item granted (descending), Start: all of them at once in item id order; Start again: the room, bit for bit', () => {
        const s = hosted('procgen_topdown/AP_1');
        for (let id = s.t.itemCount; id >= 1; id--) s.rig.grant(id);
        s.frames(4);
        expectRoom(s, 'every item held, menu closed');
        const room = Uint32Array.from(s.box.fb);
        s.tap('START');
        const shown = expectMenu(s, 'menu open');
        expect(shown.length).toBe(s.t.itemCount);
        expect(shown.length, 'this world has more kinds than one menu row').toBeGreaterThan(M.per_row);
        s.tap('START');
        expectRoom(s, 'menu closed');
        expect(Array.from(s.box.fb).map(fbRgb)).toEqual(Array.from(room).map(fbRgb));
        expect(s.rig.divergences).toEqual([]);
    });

    for (const p of ['procgen_maze/AP_3', 'concept_maze/AP_1']) {
        it(`${p}: every item granted, Start: all of the world's kinds in item id order`, () => {
            const s = hosted(p);
            for (let id = s.t.itemCount; id >= 1; id--) s.rig.grant(id);
            s.frames(2);
            s.tap('START');
            expect(expectMenu(s, 'menu open').length).toBe(s.t.itemCount);
            expect(s.rig.divergences).toEqual([]);
        });
    }

    it('nothing held: the menu is empty; a ring grant while it is open appears in it, in id order', () => {
        const s = hosted('procgen_topdown/AP_1');
        s.tap('START');
        expect(expectMenu(s, 'empty')).toEqual([]);
        const order = [s.t.itemCount, 1, Math.ceil(s.t.itemCount / 2)];
        for (const id of order) {
            s.rig.grant(id); // the ring applies while the menu is open: rig.grant waits for items_processed
            s.frames(s.t.itemCount + 2); // one slot repainted a frame
            expectMenu(s, `after granting ${id}`);
        }
        expect(s.rig.divergences).toEqual([]);
    });

    it('the d-pad and A do nothing while the menu is open (no input counted, no move, the menu unchanged)', () => {
        const s = hosted('procgen_topdown/AP_1');
        s.rig.grant(1);
        s.tap('START');
        expectMenu(s, 'open');
        const before = { inputs: s.dbg16(INPUTS), x: s.rig.model.x, y: s.rig.model.y, turn: s.rig.model.turn };
        for (const b of ['UP', 'RIGHT', 'DOWN', 'LEFT', 'A', 'B', 'SELECT']) s.tap(b, 2);
        expectMenu(s, 'after the d-pad');
        expect(s.dbg16(INPUTS)).toBe(before.inputs);
        s.tap('START');
        expectRoom(s, 'closed');
        expect(s.rig.compare('after the menu')).toBe(true);
        expect([s.rig.model.x, s.rig.model.y, s.rig.model.turn]).toEqual([before.x, before.y, before.turn]);
        expect(s.rig.divergences).toEqual([]);
    });

    it('ARRIVE while the menu is open closes it and is carried out: the new room is drawn', () => {
        const s = hosted('procgen_topdown/AP_1');
        s.tap('START');
        expectMenu(s, 'open');
        const target = Array.from({ length: s.t.entranceCount }, (_, i) => i + 1).find((e) => s.t.entranceRoom[e] !== s.rig.model.room);
        s.command(CMD_ARRIVE, target);
        expect(s.scr.roomId()).toBe(s.t.entranceRoom[target]);
        expectRoom(s, 'after ARRIVE');
        expect(s.rig.compare('ARRIVE')).toBe(true);
        expect(s.rig.divergences).toEqual([]);
    });

    it('PARK while the menu is open closes it (PARKED); the next ARRIVE draws the room', () => {
        const s = hosted('procgen_topdown/AP_1');
        s.tap('START');
        s.command(CMD_PARK, 0);
        expect(s.dbg(MENU_OPEN)).toBe(0);
        expect(s.mb(num(L.mailbox.fixed.rom_state))).toBe(L.rom_states.PARKED);
        s.command(CMD_ARRIVE, s.t.startEntrance);
        expectRoom(s, 'after PARK, ARRIVE');
        expect(s.rig.divergences).toEqual([]);
    });

    it('VANILLA (no host): Start opens the menu with the vanilla grants, and closes it', () => {
        const s = hosted('procgen_maze/AP_3', { vanilla: true });
        s.tap('START');
        expectMenu(s, 'vanilla, open');
        s.tap('START');
        expectRoom(s, 'vanilla, closed');
        expect(s.rig.divergences).toEqual([]);
    });
});

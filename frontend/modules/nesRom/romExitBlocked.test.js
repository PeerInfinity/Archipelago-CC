/**
 * nes-maze-rom S4b (⚖ the maintainer ad072db1 Q-A): a locked exit looks locked on the NES, and turns into an exit when it
 * opens.
 *
 * The JS reference: mazeRoomRender drawWorld fills an exit cell that carries a CLOSED plain logic gate with
 * `COLORS.exitBlocked`, and draws the exit there once the gate is cleared. The converter gives such a gate the
 * exit-blocked look (chr.js `exitBlockedRecipe`: a flat fill of that colour, quantised with the world's other row
 * colours) as its overlay look (arg2); the engine (since 0.4.0; 0.5.0 repaints one cell a frame) draws a gate's look while the gate is closed
 * and the cell beneath (the exit) once it is open, redrawn through the vblank buffer with no blank frame.
 *
 * ROMs are built on demand in memory and run in headless jsnes, attached by the host through nesMazeDiff's rig (the
 * engine model checks the ROM after every grant). What each pixel must be is decoded INDEPENDENTLY from the ROM
 * file's bytes (romScreen.testkit.js); whether a gate is open comes from the engine MODEL, never from the ROM.
 * Three triggers on each world: (a) the key arrives through the ring while the player stands in the room (both
 * gate modes); (b) the player enters a room whose gate is already open; (c) the control: the same ROM with that
 * gate's look byte zeroed draws the exit while the gate is still closed, so the blocked look comes from the
 * engine's gate-look path and nowhere else.
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KIND_EXIT, KIND_GATE, KIND_LOCATION, OVERLAY_ENTRY_BYTES } from './dataFormat.js';
import { unpackWorld } from './packWorld.js';
import { gateOpen, CMD_ARRIVE } from './packedStepper.js';
import { flatColourMap, parseCssColour } from './chr.js';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, rgb, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const L = rel.layout;
const WORLDS = ['concept_maze/AP_1', 'procgen_topdown/AP_1'];
const worlds = new Map();
const world = (p) => worlds.get(p) ?? worlds.set(p, buildWorld({ engine: rel.engine, layout: L, rules: readPresetRules(join(REPO, 'frontend/presets', p)) })).get(p);
const hex = (c) => `#${parseCssColour(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The NES colour chr.js's quantiser gives COLORS.exitBlocked in this world (quantised with its other row colours). */
function blockedNes(w) {
    const looks = w.built.packed.art.looks;
    return flatColourMap(looks.filter((l) => l.source === 'colour' && !l.hashed).map((l) => l.colour)).get(hex(COLORS.exitBlocked));
}

/** A hosted boot at the start entrance, with the screen readable. `w` = buildWorld's result (its `rom` may be patched). */
function hosted(w, gateMode = 0) {
    const box = { fb: null };
    const rig = createRig(w, { gateMode, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    expect(rig.divergences).toEqual([]);
    rig.js = null; // warps: the JS `step` reference is off, the engine model stays on
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: rig.model.counts }) });
    const frames = (n) => { for (let i = 0; i < n; i++) rig.frame(); };
    const warp = (entrance) => {
        rig.queue.push({ cmd: CMD_ARRIVE, arg: entrance, js: null });
        rig.sendNext();
        rig.settle(`ARRIVE(${entrance})`);
        frames(2);
    };
    return { rig, t, art, scr, frames, warp };
}

/** Every cell of the room on screen equals the ROM's bytes, per pixel. */
function expectRoom(s, label) {
    const { cells } = s.scr.roomCells();
    const bad = cells.map((c) => ({ c, m: s.scr.mismatches(...s.scr.cellTile(c), c.bg, c.sprites) })).filter((x) => x.m.bad);
    expect(bad.map((x) => `(${x.c.cx},${x.c.cy}) ${x.c.why}: ${x.m.bad} px`), label).toEqual([]);
    return cells;
}

/** The ROM's own look `id` is one flat colour: that NES index (null if it is not flat). */
function flatColourOfLook(art, id) {
    const look = art.look(id);
    const c = new Set(Array.from(look.v, (v) => art.palettes[look.sub * 4 + v]));
    return c.size === 1 ? [...c][0] : null;
}

/**
 * A blocked exit to open: an entrance into a room (not the start room) with a gate on an exit cell whose look is the
 * ROM's exit-blocked fill, closed with nothing held, opened by one item, not on the arrival cell.
 */
function findBlockedExit(t, art, nes) {
    const empty = new Uint8Array(t.itemCount + 1);
    for (let e = 1; e <= t.entranceCount; e++) {
        const roomId = t.entranceRoom[e];
        if (e === t.startEntrance || roomId === t.entranceRoom[t.startEntrance]) continue;
        const room = t.rooms[roomId - 1];
        const ov = room.overlay;
        for (let i = 0; i < ov.n; i++) {
            if (ov.kind[i] !== KIND_GATE || !ov.arg2[i] || flatColourOfLook(art, ov.arg2[i]) !== nes) continue;
            const cell = ov.cell[i];
            let onExit = false;
            for (let j = 0; j < ov.n; j++) if (ov.kind[j] === KIND_EXIT && ov.cell[j] === cell) onExit = true;
            if (!onExit || cell === t.entranceY[e] * room.width + t.entranceX[e] || gateOpen(t, ov.arg[i], empty)) continue;
            for (let k = 1; k <= t.itemCount; k++) {
                const c = Uint8Array.from(empty); c[k] = 1;
                if (gateOpen(t, ov.arg[i], c)) return { entrance: e, roomId, index: i, gate: ov.arg[i], look: ov.arg2[i], cell, cx: cell % room.width, cy: Math.floor(cell / room.width), item: k };
            }
        }
    }
    return null;
}

/** The image with the overlay run holding the gate of cell `d.cell` in room `d.roomId` given look 0 (the control). */
function withoutLook(w, d) {
    const b = w.built.packed.bytes;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const ov = dv.getUint16(dv.getUint16(22, true) + (d.roomId - 1) * 8 + 6, true);
    // an overlay run (format 6): u8 y, u8 x, u8 length, u8 kind, u16 arg, u16 arg2
    const run = [...Array(b[ov]).keys()].map((i) => ov + 1 + i * OVERLAY_ENTRY_BYTES).find((o) => b[o] === d.cy && b[o + 1] <= d.cx
        && d.cx < b[o + 1] + b[o + 2] && b[o + 3] === KIND_GATE && dv.getUint16(o + 4, true) === d.gate);
    const at = run + 6;
    expect(dv.getUint16(at, true)).toBe(d.look);
    const rom = Uint8Array.from(w.rom);
    rom[L.image.data_slot_file_offset + at] = 0;
    rom[L.image.data_slot_file_offset + at + 1] = 0;
    return { ...w, rom };
}

const cellOf = (cells, d) => cells.find((c) => c.cx === d.cx && c.cy === d.cy);

for (const P of WORLDS) {
    describe(`${P}: a closed rule gate on an exit shows the exit-blocked colour, and the exit once it opens`, () => {
        const setup = () => {
            const w = world(P);
            const nes = blockedNes(w);
            expect(nes, 'COLORS.exitBlocked was quantised with the world\'s looks').toBeTypeOf('number');
            const art = decodeRomArt(w.rom, L);
            const d = findBlockedExit(unpackWorld(w.built.packed.bytes), art, nes);
            expect(d, 'no blocked exit opened by one item in this world').not.toBeNull();
            return { w, nes, d };
        };

        for (const gateMode of [0, 1]) {
            it(`(a) the key arrives through the ring while the player stands in the room (${gateMode ? 'HOST_GATES' : 'ROM_RULES'})`, () => {
                const { w, nes, d } = setup();
                const s = hosted(w, gateMode);
                s.warp(d.entrance);
                expect(s.scr.roomId()).toBe(d.roomId);
                let cells = expectRoom(s, 'before the grant');
                const before = cellOf(cells, d);
                expect([before.why, before.bg]).toEqual(['gate', d.look]);
                // the blocked colour on screen: every pixel of the cell (no sprite sits on an exit here)
                expect(before.sprites).toEqual([]);
                expect(new Set(s.scr.shown(...s.scr.cellTile(before))), 'the cell is the exit-blocked colour').toEqual(new Set([rgb(nes)]));
                // every other closed blocked cell of the room with nothing on top shows it whole (a location's sprite
                // covers all but its letter: that case is the describe below; expectRoom checked it per pixel)
                for (const c of cells.filter((x) => x.why === 'gate' && flatColourOfLook(s.art, x.bg) === nes && x.sprites.length === 0)) {
                    expect(new Set(s.scr.shown(...s.scr.cellTile(c))), `(${c.cx},${c.cy})`).toEqual(new Set([rgb(nes)]));
                }

                s.rig.grant(d.item);
                s.frames(2); // the redraw is queued in the grant's frame and written in the next vblank
                expect(s.rig.divergences).toEqual([]);
                cells = expectRoom(s, 'after the grant');
                const after = cellOf(cells, d);
                expect([after.why, after.bg]).toEqual(['exit', s.art.fixed.exit]);
                expect(s.scr.mismatches(...s.scr.cellTile(after), s.art.fixed.exit, after.sprites).bad).toBe(0);
                expect(new Set(s.scr.shown(...s.scr.cellTile(after)))).not.toContain(rgb(nes));
            });
        }

        it('(b) the player enters a room whose gate is already open: the exit look', () => {
            const { w, nes, d } = setup();
            const s = hosted(w);
            s.rig.grant(d.item); // held before the room is entered
            s.frames(2);
            s.warp(d.entrance);
            expect(s.scr.roomId()).toBe(d.roomId);
            const cell = cellOf(expectRoom(s, 'on entry'), d);
            expect([cell.why, cell.bg]).toEqual(['exit', s.art.fixed.exit]);
            expect(new Set(s.scr.shown(...s.scr.cellTile(cell)))).not.toContain(rgb(nes));
            expect(s.rig.divergences).toEqual([]);
        });

        it('(c) control: with that gate\'s look byte zeroed, the closed gate draws as the exit (the look is the engine\'s gate-look path)', () => {
            const { w, nes, d } = setup();
            const s = hosted(withoutLook(w, d));
            s.warp(d.entrance);
            expect(s.scr.roomId()).toBe(d.roomId);
            const tile = s.scr.cellTile(d);
            expect(gateOpen(s.t, d.gate, s.rig.model.counts)).toBe(false); // still closed
            expect(s.scr.mismatches(...tile, s.art.fixed.exit, []).bad).toBe(0);
            expect(new Set(s.scr.shown(...tile))).not.toContain(rgb(nes));
        });
    });
}

/**
 * ⚖ the maintainer a319ab15 ("Red letter, fold into S4b"): a CLOSED plain rule gate on a LOCATION cell has the blocked fill
 * (COLORS.locationBlocked) as its gate look, under the location's sprite. The sprite is a square of the item's colour
 * with its letter cut out (S3c), so the red shows through the letter only; the rest of the sprite is unchanged. Once
 * the gate opens the cell beneath is the floor (or the entrance), so the letter shows that. No outline is drawn.
 * Every such cell of the world is checked (found from the ROM's bytes, not named).
 */
function blockedLocations(t, art, nes) {
    const out = [];
    for (let roomId = 1; roomId <= t.rooms.length; roomId++) {
        const room = t.rooms[roomId - 1];
        const ov = room.overlay;
        for (let i = 0; i < ov.n; i++) {
            if (ov.kind[i] !== KIND_GATE || !ov.arg2[i] || flatColourOfLook(art, ov.arg2[i]) !== nes) continue;
            const cell = ov.cell[i];
            let loc = 0;
            for (let j = 0; j < ov.n; j++) if (ov.kind[j] === KIND_LOCATION && ov.cell[j] === cell) loc = ov.arg[j];
            if (!loc) continue;
            let entrance = 0;
            for (let e = 1; e <= t.entranceCount && !entrance; e++) {
                if (t.entranceRoom[e] === roomId && t.entranceY[e] * room.width + t.entranceX[e] !== cell) entrance = e;
            }
            out.push({ roomId, index: i, gate: ov.arg[i], look: ov.arg2[i], cell, cx: cell % room.width, cy: Math.floor(cell / room.width), loc, entrance });
        }
    }
    return out;
}

/** The sprite's cut-out (transparent) pixels of a location look, and the rest. */
function letterPixels(art, spriteLook) {
    const v = art.look(spriteLook).v;
    const holes = [], ink = [];
    for (let i = 0; i < 256; i++) (v[i] ? ink : holes).push(i);
    return { holes, ink };
}

describe('procgen_topdown/AP_1: a closed rule gate on a location cell shows through the item\'s letter in red (a319ab15)', () => {
    const P = 'procgen_topdown/AP_1';
    const setup = () => {
        const w = world(P);
        const nes = blockedNes(w);
        const t = unpackWorld(w.built.packed.bytes);
        const cells = blockedLocations(t, decodeRomArt(w.rom, L), nes);
        expect(cells.length, 'this world has rule gates on location cells').toBeGreaterThan(0);
        for (const d of cells) expect(d.entrance, `room ${d.roomId}: an entrance off the gate cell`).toBeGreaterThan(0);
        return { w, nes, cells };
    };
    /** the cell on screen: which look the sprite is, and the colours shown in its letter and its ink */
    const readCell = (s, d, label) => {
        const cells = expectRoom(s, label); // every cell of the room = the ROM's bytes, per pixel
        const c = cellOf(cells, d);
        const sprite = s.art.locationLook(d.loc);
        expect(sprite, `${label}: location ${d.loc} has a sprite look`).toBeGreaterThan(0);
        expect(c.sprites, `${label}: the location's sprite is drawn (not checked)`).toContain(sprite);
        const { holes, ink } = letterPixels(s.art, sprite);
        expect(holes.length, 'the sprite has a cut-out letter').toBeGreaterThan(0);
        const shown = s.scr.shown(...s.scr.cellTile(c));
        // the ink is the sprite's own colours whatever is beneath (the rest of the sprite unchanged)
        for (const i of ink) expect(shown[i], `${label}: ink pixel ${i}`).toBe(rgb(s.scr.expectPixel(0, [sprite], i)));
        return { c, letter: new Set(holes.map((i) => shown[i])) };
    };
    /** grant items in id order until the model opens the gate; every earlier state must still show the red letter */
    const openBy = (s, d, nes) => {
        for (let k = 1; k <= s.t.itemCount; k++) {
            if (gateOpen(s.t, d.gate, s.rig.model.counts)) return;
            s.rig.grant(k);
            s.frames(2);
            if (!gateOpen(s.t, d.gate, s.rig.model.counts)) expect(readCell(s, d, `after item ${k} (still closed)`).letter).toEqual(new Set([rgb(nes)]));
        }
        expect(gateOpen(s.t, d.gate, s.rig.model.counts), 'every item held opens the gate').toBe(true);
    };

    it('while closed the letter is the blocked red; after the grant that opens the gate it is the floor (ROM_RULES and HOST_GATES)', () => {
        const { w, nes, cells } = setup();
        for (const gateMode of [0, 1]) {
            for (const d of cells) {
                const where = `room ${d.roomId} (${d.cx},${d.cy}) mode ${gateMode}`;
                const s = hosted(w, gateMode);
                s.warp(d.entrance);
                expect(s.scr.roomId(), where).toBe(d.roomId);
                expect(gateOpen(s.t, d.gate, s.rig.model.counts), `${where}: closed with nothing held`).toBe(false);
                const before = readCell(s, d, `${where} before`);
                expect([before.c.why, before.c.bg], where).toEqual(['gate', d.look]);
                expect(before.letter, `${where}: the letter is the blocked red`).toEqual(new Set([rgb(nes)]));
                openBy(s, d, nes);
                const after = readCell(s, d, `${where} after`);
                expect(['floor', 'entrance'], where).toContain(after.c.why);
                expect(after.letter, `${where}: the letter shows the cell beneath`).toEqual(new Set([rgb(flatColourOfLook(s.art, after.c.bg))]));
                expect(after.letter).not.toContain(rgb(nes));
                expect(s.rig.divergences, where).toEqual([]);
            }
        }
    });

    it('entering a room whose location gate is already open shows the floor through the letter', () => {
        const { w, nes, cells } = setup();
        for (const d of cells) {
            const where = `room ${d.roomId} (${d.cx},${d.cy})`;
            const s = hosted(w);
            for (let k = 1; k <= s.t.itemCount; k++) s.rig.grant(k); // held before the room is entered
            s.frames(2);
            expect(gateOpen(s.t, d.gate, s.rig.model.counts), where).toBe(true);
            s.warp(d.entrance);
            expect(s.scr.roomId(), where).toBe(d.roomId);
            const on = readCell(s, d, `${where} on entry`);
            expect(['floor', 'entrance'], where).toContain(on.c.why);
            expect(on.letter, where).toEqual(new Set([rgb(flatColourOfLook(s.art, on.c.bg))]));
            expect(on.letter).not.toContain(rgb(nes));
            expect(s.rig.divergences, where).toEqual([]);
        }
    });
});

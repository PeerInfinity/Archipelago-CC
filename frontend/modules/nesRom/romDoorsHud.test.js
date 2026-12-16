/**
 * nes-maze-rom S3d acceptance 1: an opened door looks open. (Acceptance 2, the hud strip of held items, was removed
 * with the strip in engine 0.6.0, ⚖ the maintainer 2026-12-13 6fe6f0b0 Q2: the pause menu replaced it, romMenu.test.js.)
 *
 * ROMs are built on demand in memory (buildRomImage over the engine release; never committed, ⚖ the maintainer
 * 2026-12-09) and run in headless jsnes, attached by the host (apnesHost, through nesMazeDiff's rig, so
 * the engine model checks the ROM after every grant and input). What each pixel must be is decoded
 * INDEPENDENTLY from the ROM file's bytes (romScreen.testkit.js: header offsets, palettes, metatiles, item
 * and location looks, CHR); whether a gate is open comes from the engine MODEL (packedStepper.gateOpen),
 * never from the ROM.
 *
 * Doors (engine 0.4.0, src/engine.c cell_look + redraw_gates): a gate with a look is drawn while it is
 * CLOSED; once open the cell shows what is under it (exit, entrance or floor), because mazeRoomRender's
 * cleared door (a faint dashed outline) has no look of its own. Two triggers: (a) the key arrives through
 * the ring while the player stands in the door's room (both gate modes: ROM_RULES evaluates the bytecode,
 * HOST_GATES reads the host's gate bits); (b) the player enters a room whose door is already open.
 *
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KIND_GATE } from './dataFormat.js';
import { unpackWorld } from './packWorld.js';
import { gateOpen, CMD_ARRIVE } from './packedStepper.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const worlds = new Map();
const world = (p) => worlds.get(p) ?? worlds.set(p, buildWorld({ engine: rel.engine, layout: L, rules: readPresetRules(join(REPO, 'frontend/presets', p)) })).get(p);

/** A hosted boot at the start entrance, with the screen readable. JS `step` comparisons are off (warps). */
function hosted(p, gateMode = 0) {
    const w = world(p);
    const box = { fb: null };
    const rig = createRig(w, { gateMode, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    expect(rig.divergences).toEqual([]);
    rig.js = null;
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const dbg = (off) => rig.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: rig.model.counts }) }); // HOST_GATES: the rig's bits ARE gateOpen of these counts
    const frames = (n) => { for (let i = 0; i < n; i++) rig.frame(); };
    /** the host warps the player (ARRIVE while PLAYING) */
    const warp = (entrance) => {
        rig.queue.push({ cmd: CMD_ARRIVE, arg: entrance, js: null });
        rig.sendNext();
        rig.settle(`ARRIVE(${entrance})`);
        frames(2);
    };
    return { rig, t, art, scr, mb, dbg, frames, warp, H };
}

/** Every cell of the room on screen equals the ROM's bytes, per pixel. */
function expectRoom(s, label) {
    const { cells } = s.scr.roomCells();
    const bad = cells.map((c) => ({ c, m: s.scr.mismatches(...s.scr.cellTile(c), c.bg, c.sprites) })).filter((x) => x.m.bad);
    expect(bad.map((x) => `(${x.c.cx},${x.c.cy}) ${x.c.why}: ${x.m.bad} px`), label).toEqual([]);
    return cells;
}

/**
 * A door to open: an entrance whose room has a gate with a look, closed with nothing held, opened by one
 * item, not on the arrival cell. Found from the unpacked world and the model's gateOpen.
 */
function findDoor(t) {
    const empty = new Uint8Array(t.itemCount + 1);
    for (let e = 1; e <= t.entranceCount; e++) {
        if (e === t.startEntrance) continue;
        const roomId = t.entranceRoom[e];
        if (roomId === t.entranceRoom[t.startEntrance]) continue;
        const room = t.rooms[roomId - 1];
        const ov = room.overlay;
        for (let i = 0; i < ov.n; i++) {
            if (ov.kind[i] !== KIND_GATE || !ov.arg2[i]) continue;
            const cell = ov.cell[i];
            if (cell === t.entranceY[e] * room.width + t.entranceX[e] || gateOpen(t, ov.arg[i], empty)) continue;
            for (let k = 1; k <= t.itemCount; k++) {
                const c = Uint8Array.from(empty); c[k] = 1;
                if (gateOpen(t, ov.arg[i], c)) return { entrance: e, roomId, gate: ov.arg[i], look: ov.arg2[i], cell, cx: cell % room.width, cy: Math.floor(cell / room.width), item: k };
            }
        }
    }
    return null;
}

const cellOf = (cells, d) => cells.find((c) => c.cx === d.cx && c.cy === d.cy);

describe('an opened door is drawn as the cell beneath it (S3d acceptance 1)', () => {
    const P = 'procgen_maze/AP_3';
    for (const gateMode of [0, 1]) {
        it(`(a) the key arrives through the ring while the player stands in the room (${gateMode ? 'HOST_GATES' : 'ROM_RULES'})`, () => {
            const s = hosted(P, gateMode);
            const d = findDoor(s.t);
            expect(d, 'no door opened by one item in this world').not.toBeNull();
            s.warp(d.entrance);
            expect(s.scr.roomId()).toBe(d.roomId);
            let cells = expectRoom(s, 'before the grant');
            const before = cellOf(cells, d);
            expect(before.why).toBe('gate');
            expect(before.bg).toBe(d.look);
            expect(s.scr.mismatches(...s.scr.cellTile(before), d.look, before.sprites).bad).toBe(0);

            s.rig.grant(d.item);
            s.frames(2); // the redraw is queued in the grant's frame and written in the next vblank
            expect(s.rig.divergences).toEqual([]);
            cells = expectRoom(s, 'after the grant');
            const after = cellOf(cells, d);
            expect(['floor', 'exit', 'entrance']).toContain(after.why);
            expect(after.bg).not.toBe(d.look);
            expect(s.scr.mismatches(...s.scr.cellTile(after), after.bg, after.sprites).bad).toBe(0);
            // the door's own look is gone from the cell (it differs from the cleared look somewhere)
            expect(s.scr.mismatches(...s.scr.cellTile(after), d.look, after.sprites).bad).toBeGreaterThan(0);
            // and the player can walk onto it: the model and the ROM agree the gate is open
            const bits = s.dbg(num(L.debug_mirror.fields.gate_bits) + ((d.gate - 1) >> 3));
            expect((bits >> ((d.gate - 1) & 7)) & 1).toBe(1);
        });
    }

    it('(b) the player enters a room whose door is already open', () => {
        const s = hosted(P);
        const d = findDoor(s.t);
        s.rig.grant(d.item); // held before the room is entered
        s.frames(2);
        s.warp(d.entrance);
        expect(s.scr.roomId()).toBe(d.roomId);
        const cells = expectRoom(s, 'on entry');
        const cell = cellOf(cells, d);
        expect(['floor', 'exit', 'entrance']).toContain(cell.why);
        expect(s.scr.mismatches(...s.scr.cellTile(cell), d.look, cell.sprites).bad).toBeGreaterThan(0);
        expect(s.rig.divergences).toEqual([]);
    });
});

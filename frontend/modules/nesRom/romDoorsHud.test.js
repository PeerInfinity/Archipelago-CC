/**
 * nes-maze-rom S3d acceptance 1 and 2: an opened door looks open, and the held items show in the hud.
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
 * Hud (engine.layout.json `hud`): one look per item id held, in item id order, no count; the first `slots`
 * of them; slots = min(rows × per_row, 15 − the most location sprites in one room). Computed here from the
 * ROM's own location looks; the overflow case is the world with more items than slots.
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KIND_GATE, KIND_LOCATION } from './dataFormat.js';
import { unpackWorld } from './packWorld.js';
import { gateOpen, CMD_ARRIVE } from './packedStepper.js';
import { HUD_ROOM_MAX_HEIGHT } from './chr.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, romScreen } from './romScreen.testkit.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const L = rel.layout;
const HUD = L.hud;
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

describe('the hud shows the held items (S3d acceptance 2)', () => {
    /** slots from the ROM's own location looks, the way layout.json's hud comment says */
    const slotsOf = (s) => {
        let most = 0;
        for (const room of s.t.rooms) {
            let n = 0;
            for (let i = 0; i < room.overlay.n; i++) if (room.overlay.kind[i] === KIND_LOCATION && s.art.locationLook(room.overlay.arg[i])) n += 1;
            most = Math.max(most, n);
        }
        return Math.min(HUD.rows * HUD.per_row, Math.max(0, 15 - most));
    };
    const slotTile = (k) => [HUD.tile_x + (k % HUD.per_row) * 2, HUD.tile_y + Math.floor(k / HUD.per_row) * 2];
    /** every slot of the strip: the k-th held item id's look, then backdrop */
    const expectHud = (s, held, label) => {
        const slots = slotsOf(s);
        const ids = [...held].filter((id) => s.art.itemLook(id)).sort((a, b) => a - b).slice(0, slots);
        const bad = [];
        for (let k = 0; k < HUD.rows * HUD.per_row; k++) {
            const look = k < ids.length ? s.art.itemLook(ids[k]) : 0;
            const m = s.scr.mismatches(...slotTile(k), 0, look ? [look] : []);
            if (m.bad) bad.push(`slot ${k} (${look ? `item ${ids[k]}` : 'empty'}): ${m.bad} px`);
        }
        expect(bad, label).toEqual([]);
        return ids;
    };

    it('the strip lies below every room, and the engine\'s hud_slots is the one computed from the ROM\'s bytes', () => {
        expect(HUD_ROOM_MAX_HEIGHT).toBe((HUD.tile_y - 2) / 2); // chr.js refuses a taller room
        for (const p of ['procgen_maze/AP_3', 'procgen_topdown/AP_1']) {
            const s = hosted(p);
            for (const room of s.t.rooms) expect(room.height).toBeLessThanOrEqual(HUD_ROOM_MAX_HEIGHT);
            expect(s.dbg(num(L.debug_mirror.fields.hud_slots)), p).toBe(slotsOf(s));
            expectHud(s, [], `${p}: nothing held`);
        }
    });

    it('procgen_maze/AP_3: after each grant (out of id order, one twice) the strip shows the held ids in id order, one look each', () => {
        const s = hosted('procgen_maze/AP_3');
        const order = Array.from({ length: s.t.itemCount }, (_, i) => s.t.itemCount - i); // descending: the strip must re-sort
        order.splice(2, 0, order[0]); // a second copy: counts are not shown
        const held = new Set();
        for (const id of order) {
            s.rig.grant(id);
            s.frames(1);
            held.add(id);
            expectHud(s, held, `after granting ${id}`);
        }
        expect(slotsOf(s)).toBeGreaterThanOrEqual(held.size); // this world has room for everything
        expect(s.rig.divergences).toEqual([]);
    });

    it('procgen_topdown/AP_1: past the slot limit the strip shows the first slots by item id, the rest not drawn', () => {
        const s = hosted('procgen_topdown/AP_1');
        const slots = slotsOf(s);
        expect(slots).toBeGreaterThan(0);
        expect(s.t.itemCount, 'the overflow case needs more items than slots').toBeGreaterThan(slots);
        const held = new Set();
        for (let id = s.t.itemCount; id >= 1; id--) {
            s.rig.grant(id);
            held.add(id);
        }
        s.frames(1);
        const shown = expectHud(s, held, 'every item held');
        expect(shown.length).toBe(slots);
        expect(shown).toEqual([...held].sort((a, b) => a - b).slice(0, slots));
        expect(s.rig.divergences).toEqual([]);
    });
});

/**
 * nes-maze-rom S8: what the ROM DRAWS for blocks, sinks and buttons (⚖ the maintainer 2026-12-14 31a25dc5 Q-S8-2
 * "As described": a block, a struck block, a button up and a button down, the maze painter's shapes; a sunk block
 * leaves the cell's own look), and the push redraw (Q-S8-3 "Hold and apply": a push's cells are redrawn one a frame;
 * a press made meanwhile is held and applied once, on the first frame after the last cell).
 *
 * Every expected pixel is decoded from the ROM file's own bytes (romScreen.testkit.js: the data slot's header 0x3C
 * names the four looks; their CHR and palettes are read there). Which look a cell shows comes from the engine MODEL
 * (its blocks, its latches, the player), never from the ROM. The whole room is compared cell by cell.
 */
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { NO_CELL } from './dataFormat.js';
import { engineEffective, engineInput } from './packedStepper.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, romScreen } from './romScreen.testkit.js';
import { blockFixtureRules } from './blockWorld.testkit.js';

const rel = loadEngineRelease();
const L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const DBGF = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
const FIX = blockFixtureRules();
const N = 0, E = 1, S = 2, W = 3;

/** cell → look of every block and button in the model's room (the engine's order: a block, then a button) */
function liveLooks(t, art, m) {
    const room = t.rooms[m.room - 1];
    const live = new Map();
    room.buttons.forEach((b, i) => {
        const pressed = b.cell === m.y * room.width + m.x || [...m.blocks].includes(b.cell);
        const latched = b.latch && ((m.latched[i >> 3] >> (i & 7)) & 1);
        live.set(b.cell, pressed || latched ? art.blockLooks.down : art.blockLooks.up);
    });
    room.blocks.forEach((b, i) => {
        if (m.blocks[i] !== NO_CELL) live.set(m.blocks[i], b.walk ? art.blockLooks.walk : art.blockLooks.struck);
    });
    return live;
}

function hosted(rules) {
    const w = buildWorld({ engine: rel.engine, layout: L, rules });
    const box = { fb: null };
    const rig = createRig(w, { gateMode: 0, exits: 'manual', emu: { clipToTvSize: false }, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    expect(rig.divergences).toEqual([]);
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const dbg = (off) => rig.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: engineEffective(t, rig.model), live: liveLooks(t, art, rig.model) }) });
    /** every cell of the room as the model says it must look; returns the cells that differ */
    const wrongCells = () => {
        const { cells } = scr.roomCells();
        return cells.filter((c) => { const [tx, ty] = scr.cellTile(c); return scr.mismatches(tx, ty, c.bg, c.sprites).bad > 0; })
            .map((c) => `(${c.cx},${c.cy}) ${c.why}`);
    };
    const settle = () => { for (let i = 0; i < 4; i++) rig.frame(); };
    const cellOf = (x, y) => y * t.rooms[rig.model.room - 1].width + x;
    return { w, rig, t, art, scr, dbg, wrongCells, settle, cellOf, box };
}

describe('the block / button looks on the ROM screen (decoded from the ROM bytes)', () => {
    it('a pushed block, a latched button (down after the block and the player have left) and the button up', () => {
        const s = hosted(FIX.latch_shove);
        const looks = s.art.blockLooks;
        // four looks, distinct from each other and from the floor; the latch fixture has no struck block
        expect(looks.walk && looks.up && looks.down).toBeTruthy();
        expect(looks.struck).toBe(0);
        expect(new Set([looks.walk, looks.up, looks.down, s.art.fixed.floor]).size).toBe(4);
        s.settle();
        expect(s.wrongCells()).toEqual([]);
        const latch = s.t.rooms[0].buttons[0].cell;
        expect(s.scr.roomCells().cells.find((c) => c.c === latch).bg).toBe(looks.up); // nothing on it yet
        for (let k = 0; k < 3; k++) {
            s.rig.press(S); // the block goes down the column, over the latch and past it
            s.settle();
            expect(s.rig.divergences).toEqual([]);
            expect(s.wrongCells()).toEqual([]);
        }
        const m = s.rig.model;
        // the block stands two below the latch, the player one below; the latch stays DOWN (latched this visit)
        expect(m.blocks[0]).toBe(latch + 2 * s.t.rooms[0].width);
        expect(s.scr.roomCells().cells.find((c) => c.c === latch).bg).toBe(looks.down);
        expect(s.scr.roomCells().cells.find((c) => c.c === m.blocks[0]).bg).toBe(looks.walk);
    });

    it('a hold button pops up again once the block and the player have left it', () => {
        const s = hosted(FIX.hold_shove);
        const looks = s.art.blockLooks;
        const button = s.t.rooms[0].buttons[0].cell;
        s.settle();
        s.rig.press(S); s.settle();
        expect(s.scr.roomCells().cells.find((c) => c.c === button).bg).toBe(looks.walk); // the block on it: the block
        expect(s.wrongCells()).toEqual([]);
        s.rig.press(S); s.settle();
        expect(s.scr.roomCells().cells.find((c) => c.c === button).bg).toBe(looks.down); // the player on it: down
        expect(s.wrongCells()).toEqual([]);
        s.rig.press(S); s.settle();
        expect(s.rig.divergences).toEqual([]);
        expect(s.scr.roomCells().cells.find((c) => c.c === button).bg).toBe(looks.up);
        expect(s.wrongCells()).toEqual([]);
    });

    it('a sunk block: gone from the model and the screen, the sink cell keeps its own look', () => {
        const s = hosted(FIX.sink_lane);
        s.settle();
        const room = s.t.rooms[0];
        const sink = [...Array(room.width * room.height).keys()].find((c) => room.sinks[c]);
        const before = s.scr.roomCells().cells.find((c) => c.c === sink).bg;
        for (const d of [E, E, E, S, E, S]) { s.rig.press(d); s.settle(); }
        expect(s.rig.divergences).toEqual([]);
        expect(s.wrongCells()).toEqual([]);
        s.rig.press(W); // the lane block into the water
        s.settle();
        expect(s.rig.divergences).toEqual([]);
        expect(s.rig.model.blocks[0]).toBe(NO_CELL);
        expect(s.rig.tally.sinks).toBe(1);
        expect(s.scr.roomCells().cells.find((c) => c.c === sink).bg).toBe(before);
        expect(s.wrongCells()).toEqual([]);
    });
});

describe('the push redraw holds a press and applies it once, right after the last cell (Q-S8-3)', () => {
    /**
     * Drive the pad frame by frame: the push (DOWN, one frame), then RIGHT (a bump into the wall: an input, refused)
     * pressed on the frame after the push and held down for `holdFrames` frames. Per frame: the mirror's inputs counter
     * and push_hold, and whether the pushed cells already show their new looks. The push redraws two cells, one a
     * frame: the push frame queues the first, the next frame the last, so the press lands inside the hold.
     */
    function pushThenPress(holdFrames) {
        const s = hosted(FIX.latch_shove);
        s.rig.js = null; // driven by hand below: the model alone is the reference
        s.settle();
        const emu = s.rig.emu;
        const inputs = () => s.dbg(DBGF.inputs) | (s.dbg(DBGF.inputs + 1) << 8);
        const i0 = inputs();
        const frames = [];
        const room = s.t.rooms[0];
        const from = room.blocks[0].cell, to = from + room.width;
        const showing = () => {
            const cells = s.scr.roomCells().cells;
            return [from, to].every((c) => { const cell = cells.find((x) => x.c === c); const [tx, ty] = s.scr.cellTile(cell); return s.scr.mismatches(tx, ty, cell.bg, cell.sprites).bad === 0; });
        };
        // the push: DOWN for one frame
        emu.setButtons(['DOWN']); s.rig.frame(); emu.setButtons([]);
        engineInput(s.t, s.rig.model, S);
        frames.push({ inputs: inputs() - i0, hold: s.dbg(DBGF.push_hold) });
        for (let f = 0; f < 12; f++) {
            emu.setButtons(f < holdFrames ? ['RIGHT'] : []);
            s.rig.frame();
            frames.push({ inputs: inputs() - i0, hold: s.dbg(DBGF.push_hold), drawn: showing() });
        }
        return { s, frames };
    }

    it('one press during the redraw: applied once, on the first frame after the last cell was queued', () => {
        const { s, frames } = pushThenPress(1);
        expect(frames[0]).toMatchObject({ inputs: 1, hold: 1 }); // the push was taken and holds input
        // the frame that queued the last cell (push_hold 0 at its end); its vblank writes the cell
        const last = frames.findIndex((f) => f.hold === 0);
        expect(last).toBeGreaterThan(0); // the press (frame 1) was made while the hold lasted
        expect(last).toBeLessThanOrEqual(3); // ≤ 3 frames (the ruling's bound)
        // the press was NOT applied while the hold lasted …
        for (let f = 0; f <= last; f++) expect(frames[f].inputs).toBe(1);
        // … it was applied on the first frame after the last cell, exactly once
        expect(frames[last + 1].inputs).toBe(2);
        for (let f = last + 1; f < frames.length; f++) expect(frames[f].inputs).toBe(2);
        // the pushed cells were on screen by the frame the held press was applied, not before the last cell
        // (S10: the block's new cell is redrawn first; its old one is under the player)
        expect(frames[last - 1].drawn).toBe(false);
        expect(frames[last + 1].drawn).toBe(true);
        // the held RIGHT bumped the wall: the ROM equals the model that took the push and the bump
        expect(engineInput(s.t, s.rig.model, E)).toBe(null);
        s.rig.settle('after the held press');
        expect(s.rig.compare('after the held press')).toBe(true);
        expect(s.rig.divergences).toEqual([]);
    });

    it('a press during the redraw kept down for many frames: applied once, never repeated', () => {
        const { frames } = pushThenPress(10);
        expect(frames.at(-1).inputs).toBe(2);
    });
});

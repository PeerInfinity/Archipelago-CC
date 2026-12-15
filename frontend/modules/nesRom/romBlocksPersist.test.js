/**
 * nes-maze-rom S8: how long a room's blocks and latches last on the ROM. ⚖ the maintainer 2026-12-14 31a25dc5 Q-S8-1
 * "Per-visit now": as the maze (`createState` lays the room's blocks again and clears its latches on every visit),
 * the ROM's per-room state lasts one VISIT. Tested both ways for each of:
 *   - leaving and re-entering: within the visit the state stays (a latch stays down after its block and the player
 *     have left it); a new visit lays the room again (the block back on its cell, the latch up, its door shut);
 *   - a save state: one taken BEFORE a push brings the block back; one taken AFTER a sink / a latch brings the sunk
 *     block / the latch back after a new visit undid them;
 *   - a power cycle (a fresh console; `nesMazeSession.powerCycle`): the host's ARRIVE lays the room again, whether
 *     PRG-RAM (where the engine keeps the state) came back cleared or kept as a battery would keep it.
 * After every step the ROM must equal the packed model (debug mirror: blocks, latched, the tokens in the inventory),
 * the model must equal mazeRoom `step`, and the whole room must be drawn as the model says (romScreen.testkit.js).
 */
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { NO_CELL } from './dataFormat.js';
import { engineEffective } from './packedStepper.js';
import { SPACE_PRG_RAM } from '../nesEmulator/nesEmulator.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { decodeRomArt, romScreen } from './romScreen.testkit.js';
import { blockFixtureRules, twoRoomRules } from './blockWorld.testkit.js';

const rel = loadEngineRelease();
const L = rel.layout;
const FIX = blockFixtureRules();
const N = 0, E = 1, S = 2, W = 3;

function liveLooks(t, art, m) {
    const room = t.rooms[m.room - 1];
    const live = new Map();
    room.buttons.forEach((b, i) => {
        const down = b.cell === m.y * room.width + m.x || [...m.blocks].includes(b.cell) || (b.latch && ((m.latched[i >> 3] >> (i & 7)) & 1));
        live.set(b.cell, down ? art.blockLooks.down : art.blockLooks.up);
    });
    room.blocks.forEach((b, i) => { if (m.blocks[i] !== NO_CELL) live.set(m.blocks[i], b.walk ? art.blockLooks.walk : art.blockLooks.struck); });
    return live;
}

function hosted(rules, { world = null, prgRam = null } = {}) {
    const w = world ?? buildWorld({ engine: rel.engine, layout: L, rules });
    const box = { fb: null };
    const rig = createRig(w, { gateMode: 0, exits: 'vanilla-arrive', emu: { clipToTvSize: false }, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    // a battery-kept PRG-RAM: the old console's 8 KiB written into the fresh one before it boots
    if (prgRam) prgRam.forEach((v, i) => rig.emu.writeMem(SPACE_PRG_RAM, i, v));
    rig.boot();
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: engineEffective(t, rig.model), live: liveLooks(t, art, rig.model) }) });
    const room = t.rooms[rig.model.room - 1];
    const s = {
        w, rig, t, art, room,
        go(...dirs) { for (const d of dirs) { rig.press(d); for (let i = 0; i < 4; i++) rig.frame(); } expect(rig.divergences).toEqual([]); },
        /** the whole room as the model says, and the ROM equal to the model */
        expectDrawn(label) {
            for (let i = 0; i < 4; i++) rig.frame();
            expect(rig.compare(label)).toBe(true);
            const bad = scr.roomCells().cells.filter((c) => { const [tx, ty] = scr.cellTile(c); return scr.mismatches(tx, ty, c.bg, c.sprites).bad > 0; });
            expect(bad.map((c) => `(${c.cx},${c.cy}) ${c.why}`)).toEqual([]);
        },
        laid: () => [...rig.model.blocks].slice(0, room.blocks.length).every((c, i) => c === room.blocks[i].cell),
        latched: () => rig.model.latched.some((b) => b !== 0),
        prgRam: () => Array.from({ length: 0x2000 }, (_, i) => rig.emu.readMem(SPACE_PRG_RAM, i)),
    };
    s.expectDrawn('boot');
    expect(s.laid()).toBe(true);
    return s;
}

describe('the per-room state lasts one visit (Q-S8-1), on the ROM', () => {
    it('leaving and re-entering: kept within the visit, laid again on the next', () => {
        const s = hosted(twoRoomRules());
        s.go(S, S); // the block over the latch and one past it; the player on the latch
        s.go(S); // the player off the latch, the block further down: the latch stays down (latched this visit)
        expect(s.latched()).toBe(true);
        s.expectDrawn('latched, both off it');
        s.go(N, E, E, E); // back on the latch row, east through the door the latch opened
        const arrives = s.rig.tally.arrives;
        s.go(E); // onto the exit: the hall (arriving on its exit back, `resolveMazeArrival`)
        expect(s.rig.model.room).toBe(s.w.built.packed.ids.regions.get('hall'));
        s.go(W, E); // off the hall's exit and onto it again: back into the block room, a NEW visit
        expect(s.rig.tally.exits).toBe(2);
        expect(s.rig.tally.arrives).toBe(arrives + 2);
        expect(s.rig.model.room).toBe(s.w.built.packed.ids.regions.get('room'));
        expect(s.laid()).toBe(true);
        expect(s.latched()).toBe(false);
        s.expectDrawn('the next visit');
    });

    it('a save state taken BEFORE a push brings the block back; one taken AFTER a sink and a latch brings them back', () => {
        const a = hosted(FIX.sink_lane);
        const before = a.rig.snapshot();
        a.go(E, E, E, S, E, S, W); // the lane block into the water
        expect(a.rig.model.blocks[0]).toBe(NO_CELL);
        a.expectDrawn('sunk');
        const after = a.rig.snapshot();
        a.rig.restore(before);
        a.expectDrawn('loaded: before the push');
        expect(a.laid()).toBe(true);
        a.rig.restore(after);
        a.expectDrawn('loaded: after the sink');
        expect(a.rig.model.blocks[0]).toBe(NO_CELL);

        const b = hosted(twoRoomRules());
        b.go(S, S, S);
        const latched = b.rig.snapshot();
        b.go(N, E, E, E, E, W, E); // out and in again: the next visit undid the latch
        expect(b.rig.model.room).toBe(b.w.built.packed.ids.regions.get('room'));
        expect(b.latched()).toBe(false);
        b.rig.restore(latched);
        b.expectDrawn('loaded: latched');
        expect(b.latched()).toBe(true);
        expect(b.rig.model.blocks[0]).not.toBe(b.room.blocks[0].cell);
        b.go(N, E, E, E); // the latch still opens its door after the load
        expect(b.rig.model.x).toBe(6);
    });

    it('a power cycle lays the room again, with PRG-RAM cleared or kept', () => {
        for (const keep of [false, true]) {
            const s = hosted(FIX.latch_shove);
            s.go(S, S, S);
            expect(s.latched()).toBe(true);
            const ram = keep ? s.prgRam() : null;
            const fresh = hosted(null, { world: s.w, prgRam: ram }); // boots, attaches, ARRIVEs; expects laid + drawn
            expect(fresh.latched()).toBe(false);
            fresh.go(S, S, S); // and the room plays as on the first visit
            expect(fresh.latched()).toBe(true);
            fresh.expectDrawn(`power cycle (PRG-RAM ${keep ? 'kept' : 'cleared'})`);
        }
    });
});

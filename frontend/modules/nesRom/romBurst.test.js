/**
 * nes-maze-rom S4b (⚖ the maintainer 1a2d2931, "Fix it in S4b now"): a BURST of items no longer overruns the frame.
 *
 * A burst = every item handed to the host in one poll (a reconnect's refill of the items received while offline, a
 * co-op release): the host fills the ring with all of them at once (spec §6.3). Engine 0.4.0 applied every pending
 * slot in one frame, and with the gate re-evaluation and the door repaints that caused, procgen_topdown AP_1's busiest
 * room ran a main-loop iteration over one frame, so a 1-frame press on that frame was lost. Engine 0.5.0 applies at
 * most one slot a frame and repaints at most one door cell a frame.
 *
 * The overrun is read from the ROM's own clock, with no code address: the mailbox `tick` advances once per main-loop
 * iteration (src/engine.c frame_tick, after ppu_wait_nmi), so an iteration that runs past a frame shows as a frame in
 * which `tick` did not advance. Every room of the world that has an entrance is tried (none named). Pins:
 *   - 0 overruns: over the burst window `tick` advances exactly once per emulated frame;
 *   - N items over N frames: `items_processed` advances by exactly one a frame until all N are applied;
 *   - a 1-frame press on the frame the burst lands moves the player as it does with no items (the control).
 * ⛔ No preset-derived value is pinned.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { CMD_ARRIVE } from './packedStepper.js';
import { MB } from './apnesHost.js';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const L = rel.layout;
const P = 'procgen_topdown/AP_1';
const w = buildWorld({ engine: rel.engine, layout: L, rules: readPresetRules(join(REPO, 'frontend/presets', P)) });
const t = unpackWorld(w.built.packed.bytes);
const MB_REGION = 0x22, MB_X = 0x25, MB_Y = 0x26;
const DIRS = ['N', 'E', 'S', 'W'];

/** an entrance into each room (the first by id) */
const rooms = [];
for (let r = 1; r <= t.rooms.length; r++) {
    for (let e = 1; e <= t.entranceCount; e++) if (t.entranceRoom[e] === r) { rooms.push({ room: r, entrance: e }); break; }
}

/**
 * Boot, warp into the room, settle; then `n` frames. `burst`: every item id handed to the host before frame 0's poll
 * (so the ring is filled after frame 0 and the engine starts applying in frame 1). `press`: [frame, dir] held for that
 * one frame. Returns per frame (after it): tick, items_processed, region and position.
 */
function run({ entrance, burst, press = null, n = t.itemCount + 12 }) {
    const rig = createRig(w, {});
    rig.boot();
    rig.js = null;
    rig.queue.push({ cmd: CMD_ARRIVE, arg: entrance, js: null });
    rig.sendNext();
    rig.settle(`ARRIVE(${entrance})`);
    for (let i = 0; i < 6; i++) rig.frame();
    const mb = (o) => rig.emu.readMem(L.mailbox.space, o);
    const mb16 = (o) => mb(o) | (mb(o + 1) << 8);
    const mb32 = (o) => (mb16(o) | (mb16(o + 2) << 16)) >>> 0;
    if (burst) for (let id = 1; id <= t.itemCount; id++) rig.host.grant(id);
    const out = [];
    for (let i = 0; i < n; i++) {
        rig.emu.setButtons(press && press[0] === i ? [L.inputs.buttons[press[1]]] : []);
        rig.frame();
        out.push({ tick: mb32(MB.tick), processed: mb16(MB.items_processed), region: mb16(MB_REGION), pos: `${mb(MB_X)},${mb(MB_Y)}` });
    }
    rig.emu.setButtons([]);
    return { out, tick0: out[0].tick };
}

const bursts = new Map(); // room -> run({ burst: true }), shared by the pins
const burstOf = (r) => bursts.get(r.room) ?? bursts.set(r.room, run({ entrance: r.entrance, burst: true })).get(r.room);

describe(`${P}: a burst of every item in one host poll (S4b, engine 0.5.0)`, () => {
    it('every room: no overrun (the main loop completes every frame: tick advances once a frame)', () => {
        expect(rooms.length).toBeGreaterThan(1);
        const stalls = [];
        for (const r of rooms) {
            const { out } = burstOf(r);
            expect(out.every((f) => f.region === r.room), `room ${r.room}: the player stays in the room`).toBe(true);
            for (let i = 1; i < out.length; i++) if (out[i].tick - out[i - 1].tick !== 1) stalls.push(`room ${r.room} frame ${i}: tick +${out[i].tick - out[i - 1].tick}`);
        }
        expect(stalls, 'frames in which the main loop did not complete (an overrun)').toEqual([]);
    });

    it('every room: the N items are applied one a frame (N items over N frames)', () => {
        const bad = [];
        for (const r of rooms) {
            const { out } = burstOf(r);
            const first = out.findIndex((f) => f.processed > 0);
            const last = out.findIndex((f) => f.processed === t.itemCount);
            const steps = out.slice(1).map((f, i) => f.processed - out[i].processed);
            if (first < 0 || last < 0) bad.push(`room ${r.room}: applied ${out.at(-1).processed} of ${t.itemCount}`);
            else if (last - first + 1 !== t.itemCount || steps.some((d) => d > 1)) bad.push(`room ${r.room}: ${t.itemCount} items over ${last - first + 1} frame(s), per frame ${steps.join(',')}`);
        }
        expect(bad).toEqual([]);
    });

    it('every room: a 1-frame press on any frame around the burst moves the player as with no items', () => {
        // the frames around the one in which the engine starts applying the burst: the press lost at 0.4.0 lies in it
        const bad = [];
        let compared = 0;
        for (const r of rooms) {
            const landed = burstOf(r).out.findIndex((f) => f.processed > 0);
            const still = run({ entrance: r.entrance, burst: false }).out.at(-1).pos;
            const dir = DIRS.find((d) => run({ entrance: r.entrance, burst: false, press: [landed, d] }).out.at(-1).pos !== still);
            if (!dir) continue; // walls every way
            for (let at = Math.max(0, landed - 1); at <= landed + 2; at++) {
                const control = run({ entrance: r.entrance, burst: false, press: [at, dir] }).out.at(-1).pos;
                const b = run({ entrance: r.entrance, burst: true, press: [at, dir] }).out.at(-1).pos;
                if (b !== control) bad.push(`room ${r.room}: a ${dir} press on frame ${at} (burst applied from ${landed}) ends at ${b}, the control at ${control}`);
                compared += 1;
            }
        }
        expect(compared, 'presses compared').toBeGreaterThan(4);
        expect(bad).toEqual([]);
    });
});

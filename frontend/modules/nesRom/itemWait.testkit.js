/**
 * Test helper (not a test; nes-maze-rom S11): one-frame presses around a step and an item that arrives near it, on the
 * ROM, against the packed model. The item may be applied before the first step, between the two or after both (an item
 * waits out a step's frame and a scroll), so the end state must be the model's under ONE of those orders, with both
 * steps counted once and the item held once.
 */
import { CMD_ARRIVE, CMD_STAY, engineApplyItem, engineCommand, engineInput, enginePad } from './packedStepper.js';
import { DIR_BUTTONS } from './scroll.testkit.js';

const AFTER = 60;
/** Frames between the two presses (on the next frame a button pressed again is the same press, held). */
export const GAPS = Object.freeze([2, 3, 4, 5, 6, 7, 8, 9]);
/** The frame the item is sent on; the first press is frame 0. */
export const ITEM_FRAMES = Object.freeze([-2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
/** The step's own frame (⚖ the maintainer 2026-12-16 9b9100a7, 59d4df8d) and the 4 of a scroll (S10). */
export const MAX_ITEM_WAIT = 1 + 4;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);

/** The pad events a player can press in play: the four moves, A (the selected action; a sword strike, say) and Select. */
export const PADS = Object.freeze([{ dir: 0 }, { dir: 1 }, { dir: 2 }, { dir: 3 }, { a: true }, { select: true }]);
const buttonsOf = (p) => (p.a ? ['A'] : p.select ? ['SELECT'] : [DIR_BUTTONS[p.dir]]);

/** One pad event on the model, its crossing accepted and its exit refused. Returns the step, or null (refused, no input). */
export function padModel(t, m, pad) {
    const input = enginePad(t, m, pad);
    const r = input < 0 ? null : engineInput(t, m, input);
    if (r === null) return null;
    if (m.pendingCross) engineCommand(t, m, CMD_ARRIVE, 0);
    if (m.pendingExit) engineCommand(t, m, CMD_STAY, 0);
    return r;
}

/**
 * The shortest walk of pad events (no exits) from the model to a state where one more event is `wanted(step, before,
 * after)`: `{ path, pad }`, or null. Crossings on the way are accepted.
 */
export function walkTo(t, model, wanted, cap = 20000) {
    const key = (m) => [m.room, m.x, m.y, m.facing, m.sel, [...m.blocks].join('.'), [...m.latched].join('.'), [...m.broken].join('.')].join();
    const seen = new Set([key(model)]);
    for (const queue = [{ m: structuredClone(model), path: [] }]; queue.length && seen.size < cap;) {
        const s = queue.shift();
        for (const pad of PADS) {
            const m = structuredClone(s.m);
            const r = padModel(t, m, pad);
            if (r && wanted(r, s.m, m)) return { path: s.path, pad };
            if (r?.exit || seen.has(key(m))) continue;
            seen.add(key(m));
            queue.push({ m, path: [...s.path, pad] });
        }
    }
    return null;
}
export const walkToOpening = (t, model, cap) => walkTo(t, model, (r) => r.opens.length > 0, cap);
/** The walk to a move that crosses into another region and pushes a block, landing on no exit. */
export const walkToPushCross = (t, model, cap) => walkTo(t, model,
    (r, before, after) => r.cross !== 0 && !r.exit && [...before.blocks].join() !== [...after.blocks].join(), cap);

/** An event the model takes (no exit) after the event `pad`: a move, the same way on if it can. Null = none. */
export function followUp(t, model, pad) {
    for (const e of [pad, ...PADS]) {
        if (e.dir === undefined) continue;
        const m = structuredClone(model);
        padModel(t, m, pad);
        const r = padModel(t, m, e);
        if (r && !r.exit) return e;
    }
    return null;
}

/**
 * From the rig's present state: the pad event `d` pressed for one frame, the event `e` for one frame `gap` frames later, and
 * `item` sent on frame `at` (the first press is frame 0). `gaps` × `ats`, each from the same state. Returns
 * `{ rounds, bad, stalls, waits }`: `bad` = the rounds whose end state is none of the model's, `waits` = the frames from
 * each item's sending to its application, less one round with no press.
 */
export function pressesAround(world, rig, t, L, { d, e, item, gaps, ats }) {
    const H = world.built.scan.header;
    const F = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
    const base = num(L.debug_mirror.offset), M = L.mailbox.fixed;
    const dbg = (o) => rig.emu.readMem(L.debug_mirror.space, base + o);
    const mb = (o) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + o);
    const mb16 = (o) => mb(o) | (mb(o + 1) << 8);
    const tick = () => mb16(num(M.tick));
    const locBytes = Math.ceil(t.locationCount / 8);
    const sv = rig.snapshot();
    const stateOf = (o) => JSON.stringify(o);
    const want = new Set([0, 1, 2].map((k) => {
        const m = structuredClone(sv.model);
        const ops = [() => padModel(t, m, d), () => padModel(t, m, e)];
        ops.splice(k, 0, () => engineApplyItem(t, m, item));
        for (const f of ops) f();
        return stateOf({ room: m.room, x: m.x, y: m.y, turn: m.turn, latched: [...m.latched], loc: [...m.locChecked].slice(0, locBytes), held: m.counts[item] });
    }));
    const out = { rounds: 0, bad: [], stalls: 0, waits: [] };
    const run = (gap, at, press) => {
        rig.restore(sv);
        const processed = rig.host.received.length;
        let last = tick(), applied = null, stalls = 0;
        for (let f = Math.min(0, at); f < AFTER; f++) {
            if (f === at) rig.host.grant(item);
            rig.emu.setButtons(press && f === 0 ? buttonsOf(d) : press && f === gap ? buttonsOf(e) : []);
            rig.frame();
            stalls += ((tick() - last) & 0xFFFF) === 1 ? 0 : 1;
            last = tick();
            if (applied === null && mb16(num(M.items_processed)) > processed) applied = f - at;
        }
        return { stalls, applied };
    };
    for (const at of ats) {
        const still = run(0, at, false).applied;
        for (const gap of gaps) {
            const r = run(gap, at, true);
            out.rounds += 1;
            out.stalls += r.stalls;
            out.waits.push(r.applied === null ? Infinity : r.applied - still);
            const got = stateOf({ room: dbg(F.room) | (dbg(F.room + 1) << 8), x: dbg(F.x), y: dbg(F.y), turn: dbg(F.step) | (dbg(F.step + 1) << 8),
                latched: [0, 1, 2, 3].map((i) => dbg(F.latched + i)), loc: Array.from({ length: locBytes }, (_, i) => mb(H.off_loc_checked + i)), held: dbg(F.inventory + item) });
            if (!want.has(got)) out.bad.push({ gap, at, got, stalls: r.stalls });
        }
    }
    rig.restore(sv);
    rig.divergences.length = 0; // the rig's own model was not driven by these raw frames
    return { ...out, want: [...want] };
}

/**
 * nes-maze-rom S20: the rig and the searches of the rope legs (romRopes.test.js, romRopes.slow.test.js). Every step runs on
 * the ROM, the packed model and the maze's `step` at once (nesMazeDiff's rig, the broken rocks included).
 */
import { expect } from 'vitest';
import { IN_USE, stepPacked } from './packedStepper.js';
import { scrollRig } from './scroll.testkit.js';
import { pressInput } from './trapWorld.testkit.js';

const USE = IN_USE;

export function strikeRig(rules, rigOptions = {}, more = {}) {
    const s = scrollRig(rules, { ...more, rig: { exits: 'vanilla-arrive', ...rigOptions } });
    s.ids = s.world.built.packed.ids.items;
    s.settle = (n = 6) => { for (let i = 0; i < n; i++) s.rig.frame(); };
    s.expectLook = (why = '') => { s.settle(); expect(s.atRest(), why).toEqual({ bad: 0, first: null }); };
    s.give = (name) => s.rig.grant(s.ids.get(name));
    s.go = (...inputs) => inputs.map((i) => pressInput(s.rig, s.t, i));
    s.held = () => { const m = s.rig.model; return JSON.stringify([m.room, m.x, m.y, m.turn, m.facing, [...m.blocks], [...m.latched], [...m.broken], [...m.locChecked]]); };
    s.key = () => { const m = s.rig.model; return [m.romState, m.room, m.x, m.y, m.facing, m.blocks, m.latched, m.broken].join('|'); };
    return s;
}

/**
 * Every state of the room, reached with the counts held and the struck ropes and poles as they are, from which a use
 * changes a rope's or a pole's rock, and beside each such stance one use that does not: `[path, input, strikes, id]`.
 */
export function strikeLegs(s, cap = 60000) {
    const { t } = s, m = s.rig.model, room = t.rooms[m.room - 1];
    const watched = new Set(s.strikeCells);
    const rocks = room.rocks.flatMap((r, i) => (watched.has(r.atCell) ? [i] : []));
    const bit = (b, i) => (b[i >> 3] >> (i & 7)) & 1;
    const key = (n) => [n.room, n.x, n.y, n.facing, n.broken, n.blocks, n.latched].join('|');
    const s0 = { room: m.room, x: m.x, y: m.y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched };
    const seen = new Set([key(s0)]), queue = [[s0, []]], legs = new Map();
    for (let q = 0; q < queue.length && seen.size < cap; q++) {
        const [st, path] = queue[q];
        for (let i = 0; i < USE + room.actions.length; i++) {
            if (i === 4) continue;
            const r = stepPacked(t, st, i, m.counts);
            if (!r) continue;
            if (i >= USE) {
                const hit = rocks.filter((k) => bit(r.broken, k) && !bit(st.broken, k));
                const stance = `${st.x},${st.y},${st.facing},${i}`;
                const near = rocks.some((k) => { const c = room.rocks[k].atCell; return Math.abs(c % room.width - st.x) + Math.abs(Math.floor(c / room.width) - st.y) <= 3; });
                const id = hit.length ? `${stance}|hit ${hit}` : near ? `${stance}|miss` : null;
                if (id && !legs.has(id)) legs.set(id, [path, i, hit, id]);
                if (hit.length) continue; // the struck state is played after the leg, not searched
            }
            if (r.exit) continue;
            const n = { ...r, room: r.cross || st.room, turn: 0 }, k = key(n);
            if (!seen.has(k)) { seen.add(k); queue.push([n, [...path, i]]); }
        }
    }
    return [...legs.values()];
}

/** The shortest way to a cell beside (o.x, o.y) and the step onto it, or null. */
export function pathBeside(s, o) {
    const { t } = s, m = s.rig.model, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
    const s0 = { room: m.room, x: m.x, y: m.y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched };
    const seen = new Set([`${m.x},${m.y},${m.room}`]), queue = [[s0, []]];
    for (let q = 0; q < queue.length; q++) {
        const [st, path] = queue[q];
        for (let d = 0; d < 4; d++) {
            if (st.x + DX[d] === o.x && st.y + DY[d] === o.y) return [...path, d];
            const r = stepPacked(t, st, d, m.counts);
            if (!r || r.exit) continue;
            const n = { ...r, room: r.cross || st.room, turn: 0 }, k = `${n.x},${n.y},${n.room}`;
            if (!seen.has(k)) { seen.add(k); queue.push([n, [...path, d]]); }
        }
    }
    return null;
}

/**
 * Test helper (not a test; nes-maze-rom S17): rooms with PULLS (the maze's LavaTraps, `checkPulls`), each a rules.json made
 * in memory on the block pictures (blockWorld.testkit.js), and the tour of a level's pull edges the ROM legs run. Nothing
 * here is committed data, and nothing here reads a file: the in-app row plays one of these rooms in the browser.
 */
import { posKey } from '../mazeRoom/mazeRoomEngine.js';
import { IN_WAIT, stepPacked } from './packedStepper.js';
import { blockPayload, KEY } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';

export const PULL_GATE = 'pull_gate';
/** The gate every trap of a fixture waits for: the key, which lies in the room. */
const gateEntry = () => ({ id: PULL_GATE, kind: 'pull', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: KEY } } });
const cell = ([x, y]) => ({ x, y });
const move = ([x, y, tx, ty]) => ({ from: { x, y }, to: { x: tx, y: ty } });

/** A trap: `from`, `range` = lists of [x, y]; `passes`, `yields` = lists of [x, y, to x, to y]. */
export const trap = (x, y, from, { passes, yields, range } = {}) => ({
    x, y, gate: PULL_GATE, from: from.map(cell),
    ...(passes ? { passes: passes.map(move) } : {}), ...(yields ? { yields: yields.map(move) } : {}), ...(range ? { range: range.map(cell) } : {}),
});
/** Every cell within `r` of (x, y) by Chebyshev distance and inside the walls of a w × h room, but the trap's own. */
export const around = (x, y, r, w, h) => {
    const out = [];
    for (let cy = Math.max(1, y - r); cy <= Math.min(h - 2, y + r); cy++) for (let cx = Math.max(1, x - r); cx <= Math.min(w - 2, x + r); cx++) if (cx !== x || cy !== y) out.push([cx, cy]);
    return out;
};

/** A picture and its traps → a one-room rules.json. `mutate` edits the payload before the pulls are laid. */
export function pullRules(rows, pulls, name = 'pulls', mutate = null) {
    const p = blockPayload(rows);
    mutate?.(p);
    const rules = oneRoomRules(p, { isPayload: true, game: `Pull Fixture ${name}`, room: 'room' });
    const laid = rules.preset_sidecars['1'].room.playable_payload;
    laid.pulls = pulls;
    laid.obstacleLib = { ...laid.obstacleLib, [PULL_GATE]: gateEntry() };
    return rules;
}

/** One trap over a pit; the disc touches the way in from three sides. */
export const REEL_ROOM = Object.freeze(['#########', '#Pk.....#', '#...#...#', '#.......#', '#......X#', '#########']);
const REEL_DISC = [[4, 2], [5, 1], [5, 2], [5, 3], [3, 3], [4, 3], [7, 3]];
/** The trap of REEL_ROOM is on (6, 3); (3, 3) and (5, 1) are the far cells of its disc. */
const REEL_TRAP = [6, 3, REEL_DISC];
/** Two traps in a row whose discs share the middle cell. */
export const TWO_ROOM = Object.freeze(['#########', '#Pk.....#', '#.......#', '#.......#', '#......X#', '#########']);
const ROWS_1_TO_3 = Array.from({ length: 21 }, (_, i) => [1 + (i % 7), 1 + Math.floor(i / 7)]);
const but = (x, y) => ROWS_1_TO_3.filter(([a, b]) => a !== x || b !== y);
const TWO_TRAPS = () => [
    trap(3, 2, [[4, 2], [5, 2]], { passes: [[4, 1, 4, 2], [5, 1, 5, 2]], range: but(3, 2) }),
    trap(7, 2, [[6, 2], [5, 2]], { passes: [[6, 1, 6, 2]], yields: [[5, 1, 5, 2], [5, 3, 5, 2]], range: but(7, 2) }),
];

/** Every one-screen fixture, by name → a rules.json. */
export function pullFixtureRules() {
    return {
        // no pass, no range: the maze keeps no armed state
        reel: pullRules(REEL_ROOM, [trap(...REEL_TRAP)], 'reel'),
        // the way in from below and from the left passes; the range is wider than the disc, not the whole room
        pass: pullRules(REEL_ROOM, [trap(...REEL_TRAP, { passes: [[2, 3, 3, 3], [3, 4, 3, 3], [5, 4, 5, 3], [4, 1, 5, 1]], range: [...REEL_DISC, [2, 3], [3, 4], [4, 4], [5, 4], [4, 1]] })], 'pass'),
        // the player starts inside the disc: not pulled until out and in again
        inside: pullRules(['#########', '#.k.....#', '#...#...#', '#...P...#', '#......X#', '#########'], [trap(...REEL_TRAP)], 'inside'),
        // two armed traps over one cell: a step or a wait both would take is refused
        two: pullRules(TWO_ROOM, TWO_TRAPS(), 'two'),
    };
}

export const armedKeys = (room, armed) => room.pulls.filter((_, i) => (armed >> i) & 1).map((p) => posKey(p.x, p.y)).sort();
const DX = [0, 1, 0, -1, 0], DY = [-1, 0, 1, 0, 0];
const stateOf = (m) => ({ room: m.room, x: m.x, y: m.y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched, armed: m.armed ?? 0 });
const keyOf = (s) => [s.room, s.x, s.y, s.armed].join();

/**
 * Every (state, input) the pulls have to do with that play reaches from `m`'s state (exits are not walked through), found
 * by a full search of the model: `want` = the map `state|input` → what it is: 'reel', 'wait reel', 'pass', 'yield',
 * 'contested' (two takers: refused), 'armed' (any other step made while a trap is armed).
 */
export function pullEdges(t, m) {
    const bare = { ...t, rooms: t.rooms.map((r) => ({ ...r, pulls: [] })) };
    const s0 = stateOf(m), nodes = new Map([[keyOf(s0), []]]), want = new Map(), queue = [s0];
    for (let q = 0; q < queue.length; q++) {
        const s = queue[q], room = t.rooms[s.room - 1], outs = nodes.get(keyOf(s));
        for (let input = 0; input <= IN_WAIT; input++) {
            const r = stepPacked(t, s, input, m.counts);
            const to = (s.y + DY[input]) * room.width + s.x + DX[input], from = s.y * room.width + s.x;
            let kind = null;
            if (!r) { if (stepPacked(bare, s, input, m.counts)) kind = 'contested'; }
            else if (r.y * room.width + r.x !== to) kind = input === IN_WAIT ? 'wait reel' : 'reel';
            else if (r.armed & ~s.armed) kind = 'pass';
            else if (input !== IN_WAIT && room.pulls.some((p) => ((p.disc[to >> 3] >> (to & 7)) & 1) && !((p.disc[from >> 3] >> (from & 7)) & 1) && p.steps.some((st) => st.cell === to && (st.mask >> (4 + input)) & 1))) kind = 'yield';
            if (!kind && s.armed) kind = 'armed';
            if (kind) want.set(`${keyOf(s)}|${input}`, kind);
            if (!r || r.exit) continue;
            const n = { ...r, room: r.cross || s.room, turn: 0 }, k = keyOf(n);
            outs[input] = k;
            if (!nodes.has(k)) { nodes.set(k, []); queue.push(n); }
        }
    }
    return { nodes, want };
}

/**
 * Walk a rig over every pull edge, each time to the nearest one left. `after(kind, took)` runs after each pull edge.
 * Returns the tally by kind; the rig stops at its first divergence.
 */
export function pullTour(rig, t, after = () => {}) {
    const { nodes, want } = pullEdges(t, rig.model);
    const tally = {};
    const at = () => keyOf(stateOf(rig.model));
    const nearest = () => {
        const k0 = at(), from = new Map([[k0, null]]), queue = [k0];
        for (let q = 0; q < queue.length; q++) {
            const k = queue[q];
            for (let i = 0; i <= IN_WAIT; i++) {
                if (!want.has(`${k}|${i}`)) continue;
                const path = [i];
                for (let e = from.get(k); e; e = from.get(e[0])) path.unshift(e[1]);
                return path;
            }
            (nodes.get(k) ?? []).forEach((n, i) => { if (n && !from.has(n)) { from.set(n, [k, i]); queue.push(n); } });
        }
        return null;
    };
    for (;;) {
        const path = nearest();
        if (!path) break;
        for (const input of path) {
            const k = `${at()}|${input}`, kind = want.get(k), planned = nodes.get(at())?.[input];
            const took = rig.press(input);
            if (rig.divergences.length) return { tally, left: want.size };
            if (kind) { want.delete(k); tally[kind] = (tally[kind] ?? 0) + 1; after(kind, took); }
            if (took && at() !== planned) break; // a crossing the host refused: plan again from here
        }
    }
    return { tally, left: want.size };
}

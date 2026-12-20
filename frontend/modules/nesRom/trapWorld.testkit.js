/**
 * Test helper (not a test; nes-maze-rom S15): rooms with ARROW TRAPS, each a rules.json made in memory on the block
 * pictures (blockWorld.testkit.js), and the directed search the ROM legs run. Nothing here is committed data, and nothing
 * here reads a file: the in-app row plays one of these rooms in the browser.
 */
import { KIND_LANE } from './dataFormat.js';
import { IN_TURN, IN_USE, IN_WAIT, lanesArmed, stepPacked } from './packedStepper.js';
import { blockPayload, SPEAR, twoRoomRules } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';

export const FIRES = Object.freeze(['while_active', 'unless_active']);

const ROCK_COLOUR = '#7a6a55';
export const LATCH_EVENT = 'F flag: trap latch pressed';

/** The cells of a straight lane, from (x, y) to (x2, y2). */
export const line = (x, y, x2, y2) => Array.from({ length: Math.max(Math.abs(x2 - x), Math.abs(y2 - y)) + 1 },
    (_, i) => ({ x: x + Math.sign(x2 - x) * i, y: y + Math.sign(y2 - y) * i }));
/** One trap a lane, on the lane's first floor cell. */
export function addTraps(p, lanes, { active = 'sw_0', fires = 'while_active' } = {}) {
    p.traps = lanes.map((lane) => ({ ...lane.find((c) => !p.tiles[c.y * p.width + c.x]), id: 'trap', label: 'trap', lane }));
    p.trapLib = { trap: { kind: 'arrow_trap', name: 'trap', active, fires } };
    return p;
}
const one = (name, rows, lanes, traps = {}, mutate = null) => {
    const p = addTraps(blockPayload(rows), lanes, traps);
    mutate?.(p);
    return oneRoomRules(p, { isPayload: true, game: `Trap Fixture ${name}`, room: 'room' });
};

/** A block walked along a row: on the hold button and off it again; the lane crosses the row past the button. */
export const PUSH_ROW = Object.freeze(['#########', '#P.B.o..#', '#.......#', '#......X#', '#########']);
/** The player stands in the lane and the spear shoves the block off the button that silences it. */
export const SPEAR_ROOM = Object.freeze(['#########', '#PS.....#', '#..K....#', '#......X#', '#########']);
/** A latch arms the lane: for the visit, or (with its event) for good. */
export const LATCH_ROOM = Object.freeze(['#########', '#P.L....#', '#.......#', '#......X#', '#########']);
/**
 * Lanes over everything a cell can show: the entrance, an item, a rock, a closed door, the latch, two different exits side by side,
 * the walls at both ends, and a column that crosses both rows. r = a rock the spear breaks, > = an exit to the hall.
 */
export const MIXED_ROOM = Object.freeze([
    '#########',
    '#..Bo...#',
    '#P.rS.D.#',
    '#.......#',
    '#.>>..L.#',
    '#######X#',
]);

/** Every one-screen fixture, by name → a rules.json. */
export function trapFixtureRules() {
    const spearButton = (p) => { p.buttons = [{ x: 3, y: 2, id: 'button_0' }]; p.buttonLib = { button_0: { kind: 'button', holds: 'sw_0' } }; };
    const latchEvent = (p) => { p.buttonLib.button_L.latch = { event: LATCH_EVENT }; };
    const withEvent = (rules) => {
        rules.regions['1'].room.locations.push({ name: LATCH_EVENT, id: null, event_kind: 'game_state', item: { name: LATCH_EVENT, player: 1 } });
        return rules;
    };
    const mixed = (fires) => {
        const rules = twoRoomRules(MIXED_ROOM, `mixed_${fires}`);
        const p = addTraps(rules.preset_sidecars['1'].room.playable_payload, [line(0, 2, 8, 2), line(0, 4, 8, 4), line(3, 2, 3, 5)], { fires });
        // two exits, not one over two cells: each is an overlay run of its own, the second one after the lane's
        Object.assign(p.exits[1], { exit_id: 'to_hall_too', exitName: 'to_hall_too' });
        rules.regions['1'].room.exits.push({ name: 'to_hall_too', connected_region: 'hall' });
        p.obstacles.push({ x: 3, y: 2, id: 'rock' });
        p.obstacleLib.rock = { kind: 'rock', clear_set: [], struck_by: ['spear'], color: ROCK_COLOUR };
        p.obstacleLib.door.color = ROCK_COLOUR; // one colour: the lanes leave the palettes little room (a struck block would not fit beside them)
        return rules;
    };
    return {
        push_arms: one('push_arms', PUSH_ROW, [line(6, 1, 6, 3)]),
        push_silences: one('push_silences', PUSH_ROW, [line(6, 1, 6, 3)], { fires: 'unless_active' }),
        spear: one('spear', SPEAR_ROOM, [line(1, 2, 2, 2)], { fires: 'unless_active' }, spearButton),
        latch: one('latch', LATCH_ROOM, [line(5, 1, 5, 3)], { active: 'sw_L' }),
        latch_event: withEvent(one('latch_event', LATCH_ROOM, [line(5, 1, 5, 3)], { active: 'sw_L' }, latchEvent)),
        mixed_arms: mixed('while_active'),
        mixed_silences: mixed('unless_active'),
    };
}
export { SPEAR };

/** Is (x, y) of a room's overlay a lane cell? → the Set of them. */
export function laneCells(room) {
    const ov = room.overlay;
    return new Set(Array.from(ov.cell).filter((_, i) => ov.kind[i] === KIND_LANE));
}
/** The tables without their lanes: a step these take and the real ones refuse was refused by a lane. */
export const withoutLanes = (t) => ({ ...t, rooms: t.rooms.map((r) => ({ ...r, overlay: { ...r.overlay, kind: r.overlay.kind.map((k) => (k === KIND_LANE ? 0 : k)) } })) });

const stateKey = (s) => [s.room, s.x, s.y, s.facing, s.broken, s.blocks, s.latched].join('|');

/**
 * A level as the app plays it: its outward exits are exits again (into a small room with the goal, whose own exit leads
 * back to `arrival`: `{ x, y, start }`, `start` = the region that cell is in; absent: the level's entrance).
 */
export function levelWithExits(playthrough, level, arrival = null) {
    const rules = levelRules(playthrough, level);
    const sc = rules.preset_sidecars['1'], regions = rules.regions['1'];
    const carrier = Object.keys(sc).find((n) => sc[n].playable_payload);
    const p = sc[carrier].playable_payload, was = playthrough.preset_sidecars['1'][carrier].playable_payload;
    const back = arrival?.start ?? carrier;
    for (const r of Object.values(regions)) for (const l of [...r.locations]) {
        const m = /^(Goal|Away) @ (\d+),(\d+)$/.exec(l.name);
        if (!m) continue;
        const x = Number(m[2]), y = Number(m[3]), name = `out ${x},${y}`;
        r.locations = r.locations.filter((o) => o !== l);
        p.items = p.items.filter((i) => i.locationName !== l.name);
        p.exits.push({ ...structuredClone(was.exits.find((e) => e.x === x && e.y === y)), targetRegion: 'Elsewhere', exitName: name, exit_id: name });
        r.exits.push({ name, connected_region: 'Elsewhere' });
    }
    regions.Elsewhere = { name: 'Elsewhere', exits: [{ name: 'back', connected_region: back }],
        locations: [{ name: 'Goal spot', id: 999, item: { name: 'Goal', player: 1 } }] };
    sc.Elsewhere = { substrate: 'maze', playable_payload: { width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 2, y: 1 },
        exits: [{ exit_id: 'back', x: 1, y: 1, exitName: 'back', targetRegion: back, ...(arrival ? { arrivalTile: { x: arrival.x, y: arrival.y } } : {}) }],
        obstacles: [], items: [{ x: 3, y: 1, id: 'Goal', locationName: 'Goal spot' }], obstacleLib: {}, itemLib: { Goal: { kind: 'item' } } } };
    if (arrival?.start) regions.Menu.exits[0].connected_region = arrival.start;
    delete p.itemLib.Away;
    delete rules.items['1'].Away;
    delete rules.itempool_counts['1'].Away;
    return rules;
}

/**
 * Every different step the lanes have to do with, found by a full search of the model from `m`'s state (its room; exits
 * are not walked through): the lanes are armed before or after it (or refuse it), and it starts on, ends on or is refused
 * from a lane cell, or turns the lanes, or moves a block. One per (cell, input, armed before, armed after, outcome, block
 * moved), as `{ path, input, outcome: 'ok' | 'lane' | 'other', onto: the armed lane cell it would end on, or null }`.
 */
export function directedLegs(t, m, { cap = 400000 } = {}) {
    const bare = withoutLanes(t), room = t.rooms[m.room - 1], lane = laneCells(room), W = room.width, actions = room.actions.length;
    const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
    const s0 = { room: m.room, x: m.x, y: m.y, turn: 0, facing: m.facing, broken: m.broken, blocks: m.blocks, latched: m.latched };
    const from = new Map([[stateKey(s0), null]]), found = new Map();
    const queue = [s0];
    for (let q = 0; q < queue.length; q++) {
        const s = queue[q], before = lanesArmed(t, s, m.counts), at = s.y * W + s.x;
        for (let input = 0; input < IN_USE + actions; input++) {
            if (input === IN_WAIT || (input >= IN_TURN && !actions)) continue;
            const r = stepPacked(t, s, input, m.counts);
            const refusedByLane = !r && stepPacked(bare, s, input, m.counts) !== null;
            const after = r ? lanesArmed(t, r, m.counts) : before;
            const to = input < IN_WAIT ? (s.y + DY[input]) * W + s.x + DX[input] : at;
            const moved = r !== null && [...r.blocks].join() !== [...s.blocks].join();
            if ((before || after || refusedByLane) && (lane.has(at) || lane.has(to) || before !== after || moved)) {
                const outcome = r ? 'ok' : refusedByLane ? 'lane' : 'other', key = [at, input, before, after, outcome, moved].join();
                if (!found.has(key)) found.set(key, { key: stateKey(s), input, outcome, onto: input < IN_WAIT && lane.has(to) && (before || after) ? to : null });
            }
            if (!r || r.exit) continue;
            r.room = r.cross || s.room;
            const k = stateKey(r);
            if (from.has(k)) continue;
            from.set(k, [stateKey(s), input]);
            queue.push(r);
            if (from.size > cap) throw new Error(`directedLegs: over ${cap} states`);
        }
    }
    const pathTo = (k) => { const out = []; for (let e = from.get(k); e; e = from.get(e[0])) out.push(e[1]); return out.reverse(); };
    return { states: from.size, legs: [...found.values()].map((l) => ({ path: pathTo(l.key), input: l.input, outcome: l.outcome, onto: l.onto })) };
}

/** A model input as pad presses on a rig: a move, B + a direction (a turn), or Select up to the action and A. */
export function pressInput(rig, t, input) {
    if (input < IN_WAIT) return rig.press(input);
    if (input < IN_USE) return rig.pad({ dir: input - IN_TURN, bHeld: true });
    const { name } = t.rooms[rig.model.room - 1].actions[input - IN_USE];
    for (let n = 0; rig.model.sel !== name && n < 9; n++) rig.pad({ select: true });
    return rig.pad({ a: true });
}

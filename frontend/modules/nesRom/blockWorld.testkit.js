/**
 * Test helper (not a test; nes-maze-rom S8): the block / sink / button fixtures, ported from the maze's own pictures
 * (`mazeBlockSinks.test.js` LANE, `mazeLatchButtons.test.js` SHOVE / SEALED, `mazeStrikeBlocks.test.js` LINE) and a few
 * of this slice's own, each a ONE-ROOM rules.json made in memory (`oneRoomRules`); nothing here is committed data.
 *
 * Picture legend:
 *   #  wall          .  floor        P  entrance       X  exit (a one-room world: the goal location)
 *   B  walk block    K  spear block (walk false, struck by `spear`, pushed the way the player faces)
 *   o  hold button (holds sw_0)      L  latch button (holds sw_L; per visit)    h  hold button (holds sw_H)
 *   D  door (clear_set [[sw_0]])     E  door ([[sw_L]])                          G  door ([[sw_H]])
 *   w  water (Swim) that SINKS a block                 v  water that does not
 *   p  a pit: a wall that sinks a block (L63's)
 *   S  the spear (an item)           W  the swim (an item)          k  a key (an item)   R  door ([[key]])
 */
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { NO_CELL } from './packWorld.js';
import { posKey, sidedOpeners } from '../mazeRoom/mazeRoomEngine.js';

/** The engine features S8 plays (engine 0.8.0's list, the world half). */
export const S8_FEATURES = ['walls', 'moves', 'rule_gates', 'items_locations', 'exits', 'item_actions', 'blocks', 'block_sinks', 'buttons'];


export const SPEAR = 'Ghost Spear';
export const SWIM = 'Progressive Swim';
export const KEY = 'Small Key';

const FOOTPRINT_2 = { N: [[0, -2], [0, -1]], E: [[1, 0], [2, 0]], S: [[0, 1], [0, 2]], W: [[-2, 0], [-1, 0]] };

/** A picture → a maze sidecar payload (the maze's own serialized form; `deserializeMazeWorld` reads it). */
export function blockPayload(rows, { latch = {}, spearFootprint = FOOTPRINT_2 } = {}) {
    const height = rows.length;
    const width = rows[0].length;
    const at = (...chs) => {
        const out = [];
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (chs.includes(rows[y][x])) out.push({ x, y });
        return out;
    };
    const spear = at('K').length > 0 || at('S').length > 0;
    const blocks = [...at('B').map((c) => ({ ...c, ...(spear ? { kind: 'plain' } : {}) })), ...at('K').map((c) => ({ ...c, kind: 'spear' }))]
        .sort((a, b) => a.y - b.y || a.x - b.x);
    const buttons = [
        ...at('o').map((c) => ({ ...c, id: 'button_0' })),
        ...at('L').map((c) => ({ ...c, id: 'button_L' })),
        ...at('h').map((c) => ({ ...c, id: 'button_H' })),
    ].sort((a, b) => a.y - b.y || a.x - b.x);
    const items = [...at('S').map((c) => ({ ...c, id: SPEAR })), ...at('W').map((c) => ({ ...c, id: SWIM })), ...at('k').map((c) => ({ ...c, id: KEY }))];
    const sinks = at('w', 'p');
    return {
        width,
        height,
        tiles: rows.flatMap((r) => [...r].map((c) => (c === '#' || c === 'p' ? 1 : 0))),
        entrance: at('P')[0],
        exits: at('X').map((c) => ({ exit_id: 'exit', ...c })),
        obstacles: [
            ...at('D').map((c) => ({ ...c, id: 'door' })), ...at('E').map((c) => ({ ...c, id: 'door_L' })),
            ...at('G').map((c) => ({ ...c, id: 'door_H' })), ...at('R').map((c) => ({ ...c, id: 'door_key' })),
            ...at('w', 'v').map((c) => ({ ...c, id: 'water' })),
        ],
        items,
        obstacleLib: {
            door: { id: 'door', name: 'door', clear_set: [['sw_0']] },
            door_L: { id: 'door_L', name: 'door L', clear_set: [['sw_L']] },
            door_H: { id: 'door_H', name: 'door H', clear_set: [['sw_H']] },
            door_key: { id: 'door_key', name: 'key door', clear_set: [[KEY]] },
            water: { id: 'water', name: 'water', clear_set: [[SWIM]], color: '#36c' },
        },
        ...(items.length ? { itemLib: Object.fromEntries(items.map((i) => [i.id, { kind: 'item' }])) } : {}),
        ...(blocks.length ? { blocks } : {}),
        ...(spear && blocks.length ? { block_lib: { plain: { walk: true }, spear: { walk: false, struck_by: ['spear'] } } } : {}),
        ...(spear ? { action_lib: { spear: { item: SPEAR, primitive: 'strike', condition: 'strikes', key: 'x', footprint: spearFootprint } } } : {}),
        ...(buttons.length ? {
            buttons,
            buttonLib: {
                button_0: { kind: 'button', holds: 'sw_0' },
                button_L: { kind: 'button', holds: 'sw_L', ...(latch === null ? {} : { latch }) },
                button_H: { kind: 'button', holds: 'sw_H' },
            },
        } : {}),
        ...(sinks.length ? { block_sinks: sinks } : {}),
    };
}

/** L8's shape (`mazeBlockSinks.test.js` LANE): the lane block stands in the only corridor; the water beside it sinks it. */
export const SINK_LANE = Object.freeze([
    '#######',
    '#P...W#',
    '####..#',
    '###wB.#',
    '####.##',
    '####X##',
    '#######',
]);

/** `mazeLatchButtons.test.js` SHOVE: a block shoved down column 3 through the latch L keeps the door E open. */
export const LATCH_SHOVE = Object.freeze([
    '#########',
    '###P#####',
    '###B#####',
    '###L..EX#',
    '###.#####',
    '###.#####',
    '#########',
]);

/** `mazeLatchButtons.test.js` SEALED: the latch is walled in, nothing presses it this visit. */
export const LATCH_SEALED = Object.freeze([
    '########',
    '#P..EX##',
    '######L#',
    '########',
]);

/** `mazeStrikeBlocks.test.js` LINE + its button / water / door: a thrust over the wall moves the spear block. */
export const SPEAR_LINE = Object.freeze([
    '#########',
    '#PS#K.o.#',
    '#W...w.D#',
    '#######X#',
]);

/**
 * This slice's gadget room: two walk blocks, a spear block, a pit and water that sink, a hold button and a latch
 * opening two doors, water that does not sink, and the items each needs on the floor.
 */
export const GADGET = Object.freeze([
    '#########',
    '#P.B.o..#',
    '#S###D#.#',
    '#.K.L.wE#',
    '#W##p##X#',
    '#########',
]);

/** Two walk blocks in a row in a corridor: the first cannot be pushed into the second (nor the second into the wall). */
export const TWO_IN_A_ROW = Object.freeze([
    '########',
    '#P.BB..#',
    '#.####.#',
    '#......#',
    '######X#',
    '########',
]);

/** The worst case for RAM and the frame budget: 16 blocks (the cap), buttons, a latch, sinks, doors, 15 × 14. */
export const WORST_ROOM = Object.freeze([
    '###############',
    '#P............#',
    '#.B.B.B.B.B.B.#',
    '#.............#',
    '#.B.B.B.B.B.B.#',
    '#W............#',
    '#.B.B.B.B.....#',
    '#.o.L.h.......#',
    '#.............#',
    '#..wwwwwww....#',
    '#.............#',
    '#.....D.E.G...#',
    '#.............#',
    '#############X#',
]);

/** Every fixture of the S8 tests, by name → a rules.json (one room). */
export function blockFixtureRules() {
    const one = (rows, name, opts) => oneRoomRules(blockPayload(rows, opts), { isPayload: true, game: `Block Fixture ${name}`, room: 'room' });
    return {
        sink_lane: one(SINK_LANE, 'sink_lane'),
        latch_shove: one(LATCH_SHOVE, 'latch_shove'),
        hold_shove: one(LATCH_SHOVE, 'hold_shove', { latch: null }),
        latch_sealed: one(LATCH_SEALED, 'latch_sealed'),
        spear_line: one(SPEAR_LINE, 'spear_line'),
        gadget: one(GADGET, 'gadget'),
        two_in_a_row: one(TWO_IN_A_ROW, 'two_in_a_row'),
    };
}

export const worstRoomRules = () => oneRoomRules(blockPayload(WORST_ROOM), { isPayload: true, game: 'Block Fixture worst_room', room: 'room' });

/**
 * A TWO-room world for leaving and re-entering (the one-room fixtures have no exit: their X is the goal): `rows` is the
 * block room, where `>` is an exit to a 3-cell hall; the hall's own exit leads straight back (into the block room's
 * entrance `P`, `resolveMazeArrival`'s answer for an exit with no matching tile).
 */
export const LATCH_SHOVE_EXIT = Object.freeze([
    '#########',
    '###P#####',
    '###B#####',
    '###L..E>#',
    '###.#####',
    '###.#####',
    '#######X#',
]);
export function twoRoomRules(rows = LATCH_SHOVE_EXIT, name = 'two_rooms') {
    const rules = oneRoomRules(blockPayload(rows), { isPayload: true, game: `Block Fixture ${name}`, room: 'room' });
    const cells = [];
    rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '>') cells.push({ x, y }); }));
    const regions = rules.regions['1'];
    regions.room.exits = [{ name: 'to_hall', connected_region: 'hall' }];
    regions.hall = { name: 'hall', exits: [{ name: 'to_room', connected_region: 'room' }], locations: [] };
    const side = rules.preset_sidecars['1'];
    side.room.playable_payload.exits = cells.map((c) => ({ exit_id: 'to_hall', ...c, exitName: 'to_hall', targetRegion: 'hall' }));
    side.hall = {
        substrate: 'maze',
        playable_payload: {
            width: 4, height: 3, tiles: [1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 },
            exits: [{ exit_id: 'to_room', x: 2, y: 1, exitName: 'to_room', targetRegion: 'room' }],
            obstacles: [], items: [], obstacleLib: {}, itemLib: {},
        },
    };
    return rules;
}

const keyOf = (room, c) => posKey(c % room.width, Math.floor(c / room.width));

/** The maze's view of a packed S8 state: blocks (sorted posKeys), blockKinds (posKey → kind), latched (sorted posKeys). */
export function mazeView(world, room, s) {
    // the packed block i is the world's block on the room's laid cell i (kinds move with their block)
    const kinds = room.blocks.map((b) => world.blocks.get(keyOf(room, b.cell)));
    const blocks = [], blockKinds = {};
    for (let i = 0; i < room.blocks.length; i++) {
        if (s.blocks[i] === NO_CELL) continue;
        const k = keyOf(room, s.blocks[i]);
        blocks.push(k);
        blockKinds[k] = kinds[i];
    }
    const latched = [];
    room.buttons.forEach((b, i) => { if ((s.latched[i >> 3] >> (i & 7)) & 1) latched.push(keyOf(room, b.cell)); });
    // S11: a key-side lock opened this visit: its bit follows the buttons', its name is its own cell (the maze's order)
    const sided = sidedOpeners(world);
    room.openers.forEach((_, i) => { const n = room.buttons.length + i; if ((s.latched[n >> 3] >> (n & 7)) & 1) latched.push(sided[i].key); });
    const broken = [];
    room.rocks.forEach((r, i) => { if ((s.broken[i >> 3] >> (i & 7)) & 1) broken.push(keyOf(room, r.atCell)); });
    return { blocks: blocks.sort(), blockKinds, latched: latched.sort(), broken: broken.sort() };
}

/** 30 × 30, 200 one-cell gates of three kinds, 16 blocks, a push onto a button that starts a scroll */
export function worstRoom(vertical) {
    const w = 30, h = 30, cx = 15, cy = 15;
    const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')));
    let n = 0;
    for (let y = 1; y < h - 1 && n < 200; y++) {
        for (let x = 1 + (y & 1); x < w - 1 && n < 200; x += 2) {
            if (Math.abs(x - cx) < 5 && Math.abs(y - cy) < 5) continue;
            g[y][x] = 'DEGR'[n++ % 4];
        }
    }
    const [dx, dy] = vertical ? [0, 1] : [1, 0];
    g[cy][cx] = 'P'; g[cy + dy][cx + dx] = 'B'; g[cy + 2 * dy][cx + 2 * dx] = 'o'; g[cy + 3 * dy][cx + 3 * dx] = 'L';
    let b = 1;
    for (const [x, y] of [[-3, -3], [-1, -3], [1, -3], [3, -3], [-3, -1], [-3, 1], [-3, 3], [-1, 3], [1, -1], [-4, 0], [-4, 2], [-4, 4], [0, -4], [2, -4], [4, -4], [4, 4]]) {
        if (b < 16 && g[cy + y][cx + x] === '.') { g[cy + y][cx + x] = 'B'; b += 1; }
    }
    g[1][1] = 'X'; g[cy - 2][cx - 2] = 'W'; g[cy - 2][cx] = 'k'; g[cy + 2][cx - 2] = 'h';
    return { rows: g.map((r) => r.join('')), gates: n, blocks: b };
}

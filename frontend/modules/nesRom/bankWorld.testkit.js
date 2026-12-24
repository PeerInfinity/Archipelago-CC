/**
 * Test helper (not a test; nes-maze-rom S23): worlds made in memory for the data banks, the art sets and the owner maps, and the
 * pause menu's picture. Nothing here is committed data, and no number of the packer is written down: the tests read them back.
 *
 *   `bankRules()`     a ring of rooms full of closed doors, more than one bank holds, the doors in as many colours as one art
 *                     set takes, three kinds of them; a room's east exit leads to a room some places on, so to another bank
 *   `ownerRules(n)`   one room, every floor cell owned by one of `n` regions of a shared world
 *   `badMenuPixels`   the open menu against the ROM file's bytes
 */
import { SHARED_WORLD_ALPHABET } from '../mazeRoom/mazeRoomEngine.js';
import { MENU_SLOTS } from './chr.js';
import { engineEntries, waitName } from './packedStepper.js';
import { fbRgb, rgb } from './romScreen.testkit.js';
import { has, roomRules } from './reachedWorld.testkit.js';
import { rel } from './scroll.testkit.js';

export const PASS = 'Pass';
const W = 24, H = 16, ROOMS = 14, NEXT = 5;
const KINDS = [['#c02020', '#20c020', '#2040d0', '#d0c020', '#c020c0', '#20c0c0', '#e08020'],
    ['#702020', '#207020', '#202070', '#707020', '#702070', '#207070', '#805020'],
    ['#ff9090', '#90ff90', '#9090ff', '#ffff90', '#ff90ff', '#90ffff', '#ffc890']];
/** An item's colour goes with its room's doors, so no set but the menu's has them all. */
const ITEM_COLOURS = ['#ff3030', '#30ff30', '#4060ff'];
export const nameOf = (i) => `R${i}`;
export const nextOf = (i) => (i + NEXT) % ROOMS;
export const ROOM_COUNT = ROOMS;
/** From a room's middle to its east exit. */
export const EAST = Array(W - 1 - (W >> 1)).fill(1);

/** The ring. `later`: the first room has a row of doors less, so it is packed after the others, into a later bank; `starting`: the starting items. */
export function bankRules({ later = false, starting = [] } = {}) {
    const y = H >> 1, rooms = {};
    for (let i = 0; i < ROOMS; i++) {
        rooms[nameOf(i)] = {
            exits: [{ to: nameOf(nextOf(i)), x: W - 1, y }, { to: nameOf((i + ROOMS - NEXT) % ROOMS), x: 0, y, back: true }],
            items: [{ item: i === ROOMS - 1 ? 'Goal' : `Item${i % KINDS.length}`, x: (W >> 1) + 2, y }],
        };
    }
    const rules = roomRules(rooms, { width: W, height: H, spare: [PASS] });
    for (let i = 0; i < ROOMS; i++) {
        const p = rules.preset_sidecars['1'][nameOf(i)].playable_payload, colours = KINDS[i % KINDS.length];
        for (const it of p.items) p.itemLib[it.id] = { id: it.id, name: it.id, color: ITEM_COLOURS[i % KINDS.length] };
        colours.forEach((color, k) => {
            const id = `door_${k}`;
            p.obstacleLib[id] = { id, name: 'Door', kind: 'door', symbol: 'D', color, clear_set: [[PASS]] };
        });
        for (let cy = 1; cy < (later && i === 0 ? H - 2 : H - 1); cy++) {
            for (let cx = 1; cx < W - 1; cx++) if (Math.abs(cy - y) > 1 && (cx + cy) % 2) p.obstacles.push({ x: cx, y: cy, id: `door_${(cx + cy * 3 + i) % colours.length}` });
        }
    }
    rules.starting_items['1'] = starting;
    return rules;
}

/** One open room whose floor cells, along the way a boustrophedon walk takes them, belong to `n` regions in turn, `run` cells each. */
export function ownerRules(n, { width = 13, height = 12, run = 1, tests = 0, starting = [] } = {}) {
    const rules = roomRules({ A: { items: [{ item: 'Goal', x: width - 2, y: height - 2 }] } }, { width, height, spare: [PASS] });
    const p = rules.preset_sidecars['1'].A.playable_payload, regions = Array.from({ length: n }, (_, i) => (i ? `A${i}` : 'A'));
    const rows = Array.from({ length: height }, () => Array(width).fill('.'));
    let k = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (x === 0 || y === 0 || x === width - 1 || y === height - 1) p.tiles[y * width + x] = 1;
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) rows[y][y % 2 ? x : width - 1 - x] = SHARED_WORLD_ALPHABET[Math.floor(k++ / run) % n];
    p.entrance = { x: 1, y: 1 };
    const cellOf = (r) => { const c = SHARED_WORLD_ALPHABET[r], y = rows.findIndex((l) => l.includes(c)); return { x: rows[y].indexOf(c), y }; };
    const entrances = Object.fromEntries(regions.map((r, i) => [r, i ? cellOf(i) : p.entrance]));
    const own = rows.flatMap((r, y) => r.map((c, x) => [c, x, y])).filter(([c, x, y]) => c === SHARED_WORLD_ALPHABET[0] && !(x === 1 && y === 1))[0];
    Object.assign(p.items[0], { x: own[1], y: own[2] }); // the goal, on a cell of its region
    p.shared_world = { key: 'owners', regions, rows: rows.map((r) => r.join('')), entrances, links: {} };
    for (const r of regions) {
        rules.regions['1'][r] ??= { name: r, exits: [], locations: [] };
        rules.preset_sidecars['1'][r] = { ...(r === 'A' ? rules.preset_sidecars['1'].A : { substrate: 'maze' }), shared_world: 'owners' };
    }
    if (tests) { // one lock of many tests: the shared tables grow by 6 bytes with each
        const pairUp = (a, b) => (b - a === 1 ? has(PASS, 1 + (a % 200)) : { rule: 'Or', children: [pairUp(a, (a + b) >> 1), pairUp((a + b) >> 1, b)] });
        p.obstacleLib.lock = { id: 'lock', name: 'Lock', color: '#b06eb8', clear_set_type: 'rule', clear_rule: pairUp(0, tests) };
        p.obstacles.push({ x: 1, y: height - 2, id: 'lock' });
    }
    rules.starting_items['1'] = starting;
    return rules;
}

/** The pixels of the menu's grid that are not (S7) the usable actions' icons, Wait, then the other held items, in the menu's set. */
export function badMenuPixels(s) {
    const M = rel.layout.menu, rom = s.world.rom, slot = rel.layout.image.data_slot_file_offset, set = s.art.menu, m = s.rig.model;
    const n = rom[slot + 0x32], tab = slot + (rom[slot + 0x3A] | (rom[slot + 0x3B] << 8)), want = new Map(), icons = new Set();
    const rows = Math.ceil(n / M.per_row), wait = waitName(s.t);
    let k = 0, o = s.room().actions.length ? (rows + 1) * M.per_row : 0, bad = 0; // a room without actions: the items from the first row
    for (const name of s.room().actions.length ? engineEntries(s.t, m) : []) {
        if (name === wait) { want.set(rows * M.per_row, rom[tab + n * 2]); continue; }
        const icon = rom[tab + (name - 1) * 2] | (rom[tab + (name - 1) * 2 + 1] << 8);
        icons.add(icon);
        want.set(k++, s.art.itemLook(icon));
    }
    for (let id = 1; id <= s.t.itemCount; id++) if (m.counts[id] > 0 && s.art.itemLook(id) && !icons.has(id)) want.set(o++, s.art.itemLook(id));
    for (let at = 0; at < MENU_SLOTS; at++) {
        const tx = M.tile_x + (at % M.per_row) * M.pitch, ty = M.tile_y + Math.floor(at / M.per_row) * M.pitch;
        const look = want.has(at) ? set.look(want.get(at)) : null;
        for (let i = 0; i < 256; i++) {
            const got = fbRgb(s.box.fb[(ty * 8 + (i >> 4)) * 256 + tx * 8 + (i & 15)]);
            if (got !== rgb(set.palettes[look?.v[i] ? 16 + look.sub * 4 + look.v[i] : 16])) bad += 1;
        }
    }
    return { bad, shown: want.size };
}

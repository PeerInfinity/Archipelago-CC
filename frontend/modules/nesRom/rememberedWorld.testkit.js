/**
 * Test helper (not a test; nes-maze-rom S14): rooms with remembered rocks and chests, and the maze page's own answer about
 * them. Nothing here is committed data.
 *
 * `rememberedRules(way)`: the refused-exit world (refusedExit.testkit.js) where the chest on the exit's cell has no event
 * but a marked side (moving N), and two marked rocks of ONE library entry stand side by side in A's bottom row: one strike
 * from (2, 5) facing S breaks both. So one step onto the exit opens a latch (an event) and a remembered chest.
 */
import { createState, deserializeMazeWorld, getExitAt, isFloor, sharedWorldOwnerAt, step, TURN_PREFIX, worldInputs } from '../mazeRoom/mazeRoomEngine.js';
import { openCells, placeOf, placesOpened, rememberedCells, rememberedNames, withRememberedNames } from '../mazeRoom/mazeObstacleMemory.js';
import { SWORD } from '../mazeRoom/mazeItemActions.fixtures.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { EXIT_CELL, refusedExitRules } from './refusedExit.testkit.js';

export { SWORD };
export const KEY_OF_WORLD = 'cross-gate';
export const ROCK_CELLS = Object.freeze(['2,6', '3,6']);
export const ROCK_PLACES = Object.freeze(ROCK_CELLS.map((c) => `${KEY_OF_WORLD}|${c}`));
export const CHEST_PLACE = `${KEY_OF_WORLD}|${EXIT_CELL.x},${EXIT_CELL.y}`;
/** From the start: to (2, 5), the rocks' stance, reached facing E. */
export const TO_ROCKS = Object.freeze([2, 2, 2, 2, 1]);

export function rememberedRules(way) {
    const rules = refusedExitRules(way);
    const p = rules.preset_sidecars['1'].A.playable_payload;
    delete p.obstacleLib.chest.events;
    rules.regions['1'].B.locations = rules.regions['1'].B.locations.filter((l) => !/chest/.test(l.name));
    p.obstacleLib.side = { id: 'side', name: 'side', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'the chest is open' } }, memory: true };
    p.entry_gates = [...(p.entry_gates ?? []), { ...EXIT_CELL, dir: 'N', gate: 'side' }];
    p.obstacleLib.rock = { id: 'rock', name: 'rock', kind: 'rock', clear_set: [], struck_by: ['sword'], color: '#7a6a55', memory: true };
    for (const c of ROCK_CELLS) { const [x, y] = c.split(',').map(Number); p.obstacles.push({ x, y, id: 'rock' }); }
    p.action_lib.sword.footprint = { N: [[0, -1]], E: [[1, 0]], S: [[0, 1], [1, 1]], W: [[-1, 0]] };
    return rules;
}

const DXY = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const DIRS = Object.freeze(Object.keys(DXY));

/** The maze page on a room: the payload WITH its marks, its own state and evaluator over a list of places. */
export function pageRoom(payload, region) {
    const world = deserializeMazeWorld(payload);
    const marked = (id) => world.obstacleLib?.[id]?.memory === true;
    const rocks = [...world.obstacles].filter(([, id]) => marked(id)).map(([cell]) => cell);
    const sides = [...world.entryGates ?? []].filter(([, id]) => marked(id)).map(([at]) => at);
    const chests = [...new Set(sides.map((at) => at.slice(0, at.lastIndexOf(','))))];
    const place = (cell) => placeOf(world, region, cell);
    const evaluator = (inv, list) => ({
        evaluateRule: withRememberedNames((rule) => evaluateRuleAgainstInventory(rule, inv), rememberedNames(world, region, (p) => list.has(p))),
    });
    const visit = (list) => openCells(createState(world), rememberedCells(world, region, (p) => list.has(p)));
    return {
        world, rocks, chests, sides, place, visit,
        places: [...rocks, ...chests].map(place),
        step: (state, input, inv, list) => step(world, state, input, inv, evaluator(inv, list)),
        /** The moves a fresh visitor can make, as `x,y,dir`, over every floor cell. */
        moves(inv, list) {
            const out = [];
            for (let y = 0; y < world.height; y++) for (let x = 0; x < world.width; x++) {
                if (!isFloor(world, x, y)) continue;
                for (const dir of DIRS) if (step(world, { ...visit(list), player_pos: { x, y } }, dir, inv, evaluator(inv, list))) out.push(`${x},${y},${dir}`);
            }
            return out;
        },
        /** A step that opens the place of `cell`: `{ x, y, facing, input }`, found by asking the page. */
        opening(cell, inv, list = new Set()) {
            const [x, y] = cell.split(',').map(Number);
            for (let py = y - 3; py <= y + 3; py++) for (let px = x - 3; px <= x + 3; px++) {
                if (!isFloor(world, px, py) || rocks.includes(`${px},${py}`) || getExitAt(world, px, py)) continue;
                for (const facing of DIRS) for (const input of worldInputs(world)) {
                    if (input.startsWith(TURN_PREFIX)) continue;
                    const s = { ...visit(list), player_pos: { x: px, y: py }, ...(createState(world).facing === undefined ? {} : { facing }) };
                    const next = this.step(s, input, inv, list);
                    if (next && placesOpened(world, region, s, next).includes(place(cell))) return { x: px, y: py, facing, input };
                }
            }
            return null;
        },
        /** The move onto `cell` the place holds open: a rock's from a floor cell beside it, a chest's by a marked side. */
        entry(cell) {
            const [x, y] = cell.split(',').map(Number);
            for (const dir of DIRS) {
                if (chests.includes(cell) && !sides.includes(`${cell},${dir}`)) continue;
                const px = x - DXY[dir][0], py = y - DXY[dir][1];
                if (isFloor(world, px, py) && !rocks.includes(`${px},${py}`)) return { x: px, y: py, dir };
            }
            return null;
        },
    };
}

/** `rules` started in `at` (a cell of `carrier`'s world): the region that owns it is entered there. */
export function startedAt(rules, carrier, at) {
    const out = structuredClone(rules);
    const p = out.preset_sidecars['1'][carrier].playable_payload;
    const region = sharedWorldOwnerAt(deserializeMazeWorld(p), at.x, at.y) ?? carrier;
    p.entrance = { x: at.x, y: at.y };
    if (p.shared_world) p.shared_world.entrances = { ...p.shared_world.entrances, [region]: { x: at.x, y: at.y } };
    out.regions['1'].Menu.exits[0].connected_region = region;
    return Object.assign(out, { region });
}

/**
 * The room around a place of a level the ROM does not play, as a level of its own: floor, the marked obstacles and sides,
 * the actions; everything else is left out. At most one screen, the place in the middle where the level's edge allows it.
 */
export function cutOut(payload, cell) {
    const [cx, cy] = cell.split(',').map(Number);
    const width = Math.min(15, payload.width), height = Math.min(11, payload.height);
    const x0 = Math.max(0, Math.min(payload.width - width, cx - (width >> 1))), y0 = Math.max(0, Math.min(payload.height - height, cy - (height >> 1)));
    const inside = (o) => o.x >= x0 && o.y >= y0 && o.x < x0 + width && o.y < y0 + height;
    const move = (o) => ({ ...o, x: o.x - x0, y: o.y - y0 });
    const moveKey = (k) => { const [x, y, ...rest] = k.split(','); return [x - x0, y - y0, ...rest].join(','); };
    const marked = (id) => payload.obstacleLib[id]?.memory === true;
    const kept = new Set([...payload.obstacles.filter(inside).map((o) => o.id), ...(payload.entry_gates ?? []).filter(inside).map((g) => g.gate)].filter(marked));
    const lib = Object.fromEntries(Object.entries(payload.obstacleLib).filter(([id]) => kept.has(id)).map(([id, e]) => [id, {
        ...e,
        ...(e.at ? { at: moveKey(e.at) } : {}),
        ...(e.struck_from ? { struck_from: Object.fromEntries(Object.entries(e.struck_from).map(([a, l]) => [a, l.filter((k) => { const [x, y] = k.split(',').map(Number); return inside({ x, y }); }).map(moveKey)])) } : {}),
    }]));
    return {
        cell: `${cx - x0},${cy - y0}`,
        payload: {
            width, height, entrance: { x: 0, y: 0 }, items: [], exits: [], itemLib: {},
            tiles: Array.from({ length: width * height }, (_, i) => payload.tiles[(y0 + Math.floor(i / width)) * payload.width + x0 + (i % width)]),
            obstacles: payload.obstacles.filter((o) => marked(o.id) && inside(o)).map(move),
            obstacleLib: lib,
            entry_gates: (payload.entry_gates ?? []).filter((g) => marked(g.gate) && inside(g)).map(move),
            ...(payload.action_lib ? { action_lib: structuredClone(payload.action_lib) } : {}),
        },
    };
}

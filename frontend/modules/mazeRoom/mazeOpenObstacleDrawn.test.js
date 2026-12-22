/**
 * ⛓ AN OPEN OBSTACLE IS DRAWN OPEN (slice maze-open-obstacle-drawn; ⚖ the maintainer 2026-12-21 "Draw them open": the
 * drawing follows what the player can walk on; "Fix them too" for a button's lock; "Plain floor" for a rope or a pole). `drawWorld` is held equal to the engine's own answer (`step` /
 * `whyBlocked`) over every rope and pole of the committed playthrough preset, cell by cell: not cut, cut this visit, and
 * its event held (cut on an earlier visit); and over every lock a button's token opens. The populations are read off the
 * data (`struck_by` + `activates`; a `clear_set` naming a button's `holds`): no level list.
 *
 * In node, over the draw log (no pixels): `lookAt` names what `drawWorld` painted on one cell.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { recordingContext } from './drawOpRecorder.js';
import { TILE_WALL, createState, deserializeMazeWorld, getTile, ropeLatch, step, whyBlocked } from './mazeRoomEngine.js';
import { COLORS, TILE_PX, drawWorld, plainView } from './mazeRoomRender.js';

const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const MOVES = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

/** Every maze world of the preset, once per shared level. */
const WORLDS = new Map();
for (const [name, car] of Object.entries(RULES.preset_sidecars['1'])) {
    const key = car.shared_world ?? name;
    if (car.substrate === 'maze' && !WORLDS.has(key)) WORLDS.set(key, deserializeMazeWorld(car.playable_payload));
}

/** Every rope-shaped obstacle (a rope, a pole): `{ level, world, id, entry, cells, at }`. */
const ROPES = [];
for (const [level, world] of WORLDS) {
    const cellsOf = new Map();
    for (const [cell, id] of world.obstacles) cellsOf.set(id, [...(cellsOf.get(id) ?? []), cell]);
    for (const [id, cells] of cellsOf) {
        const entry = world.obstacleLib[id];
        if (entry?.struck_by && entry.activates) ROPES.push({ level, world, id, entry, cells, at: entry.at ?? cells[0] });
    }
}

/** The draw log of `world` in `state`, as the panel's view passes the state on. */
function drawn(world, state) {
    const ctx = recordingContext();
    drawWorld(ctx, world, plainView({
        playerPos: state.player_pos, inventory: state.inventory, broken: state.broken ?? null, facing: state.facing ?? null,
        blocks: state.blocks ?? null, latched: state.latched ?? null,
    }));
    return new Set(ctx.__log);
}

/** What the log painted for an obstacle on `cell`: 'closed' (the filled box), 'outline' (an opened door's), or 'floor'. */
function lookAt(log, cell) {
    const [x, y] = cell.split(',').map((n) => Number(n) * TILE_PX);
    if (log.has(`fillRect(${x + 2},${y + 2},${TILE_PX - 4},${TILE_PX - 4})`)) return 'closed';
    if (log.has(`strokeRect(${x + 3},${y + 3},${TILE_PX - 6},${TILE_PX - 6})`)) return 'outline';
    return 'floor';
}

/** The start state of `world` with the player on `pos`, holding `items`, and `broken` struck this visit. */
function stateOn(world, pos, { items = [], broken = [] } = {}) {
    const state = createState(world);
    state.player_pos = { ...pos };
    state.inventory = new Set(items);
    if (broken.length > 0) state.broken = [...broken];
    return state;
}

/** The stances beside `cell` the player can stand on, off the obstacle itself: `[{ pos, move }]`. */
function stancesOf(world, cell, own) {
    const [x, y] = cell.split(',').map(Number);
    return Object.entries(MOVES).map(([move, [dx, dy]]) => ({ move, pos: { x: x - dx, y: y - dy } }))
        .filter(({ pos }) => pos.x >= 0 && pos.y >= 0 && pos.x < world.width && pos.y < world.height
            && getTile(world, pos.x, pos.y) !== TILE_WALL && !own.includes(`${pos.x},${pos.y}`));
}

/** Per cell and stance of one rope: the look, and whether the engine lets the player step in. */
function compare(rope, how) {
    const rows = [];
    for (const cell of rope.cells) {
        for (const { pos, move } of stancesOf(rope.world, cell, rope.cells)) {
            const state = stateOn(rope.world, pos, how);
            rows.push({
                cell, move, look: lookAt(drawn(rope.world, state), cell),
                steps: step(rope.world, state, move) !== null, why: whyBlocked(rope.world, state, move),
            });
        }
    }
    return rows;
}

const name = ({ level, id }) => `${level} ${id}`;

describe('a rope or a pole is drawn as the player can walk on it', () => {
    it('the preset holds ropes and poles, some over several cells', () => {
        expect(new Set(ROPES.map((r) => r.entry.kind))).toEqual(new Set(['rope', 'pole']));
        expect(ROPES.some((r) => r.cells.length > 1)).toBe(true);
        for (const r of ROPES) expect(ropeLatch(r.entry), name(r)).toBeTruthy();
    });

    it.each(ROPES.map((r) => [name(r), r]))('%s: not cut, every cell is drawn closed and the step is refused', (_, rope) => {
        const rows = compare(rope, {});
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) expect({ ...r, why: / is shut/.test(r.why) }).toEqual({ ...r, look: 'closed', steps: false, why: true });
    });

    it.each(ROPES.map((r) => [name(r), r]))('%s: cut this visit, every cell is plain floor and the step is taken', (_, rope) => {
        const rows = compare(rope, { broken: [rope.at] });
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) expect(r).toEqual({ ...r, look: 'floor', steps: true, why: null });
    });

    it.each(ROPES.map((r) => [name(r), r]))('%s: its event held, every cell is plain floor and the step is taken', (_, rope) => {
        const rows = compare(rope, { items: [ropeLatch(rope.entry)] });
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) expect(r).toEqual({ ...r, look: 'floor', steps: true, why: null });
    });
});

/** Every lock a button's token opens: `{ level, world, id, cells, buttons: [{ key, entry }] }`. */
const LOCKS = [];
for (const [level, world] of WORLDS) {
    const cellsOf = new Map();
    for (const [cell, id] of world.obstacles) cellsOf.set(id, [...(cellsOf.get(id) ?? []), cell]);
    for (const [id, cells] of cellsOf) {
        const entry = world.obstacleLib[id];
        const buttons = [...(world.buttons ?? [])].map(([key, b]) => ({ key, entry: world.buttonLib[b] }))
            .filter((b) => (entry?.clear_set ?? []).some((combo) => combo.length === 1 && combo[0] === b.entry.holds));
        if (buttons.length > 0) LOCKS.push({ level, world, id, cells, buttons });
    }
}

/** From every stance off the lock's buttons: the look and the engine's shut-or-not answer for each cell of `lock`. */
function lockRows(lock, patch) {
    const pressed = new Set(lock.buttons.map((b) => b.key));
    return lock.cells.flatMap((cell) => stancesOf(lock.world, cell, lock.cells)
        .filter(({ pos }) => !pressed.has(`${pos.x},${pos.y}`))
        .map(({ pos, move }) => {
            const state = stateOn(lock.world, pos);
            // no block starts on a button here unless `patch` puts it there
            patch(state);
            const why = whyBlocked(lock.world, state, move);
            return { cell, move, look: lookAt(drawn(lock.world, state), cell), shut: why !== null && why.startsWith(`${lock.id} is shut`) };
        }));
}

describe('a lock a button opens is drawn as the player can walk on it', () => {
    it('the preset holds such locks, some with a latching button', () => {
        expect(LOCKS.length).toBeGreaterThan(0);
        expect(LOCKS.some((l) => l.buttons.some((b) => b.entry.latch))).toBe(true);
        expect(LOCKS.some((l) => l.buttons.every((b) => !b.entry.latch))).toBe(true);
    });

    it.each(LOCKS.map((l) => [name(l), l]))('%s: nothing on its button, every cell is drawn closed', (_, lock) => {
        const rows = lockRows(lock, () => {});
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) expect(r).toEqual({ ...r, look: 'closed', shut: true });
    });

    it.each(LOCKS.map((l) => [name(l), l]))('%s: the player on its button, every cell has the opened door\'s outline', (_, lock) => {
        for (const { key } of lock.buttons) {
            const [x, y] = key.split(',').map(Number);
            const log = drawn(lock.world, stateOn(lock.world, { x, y }));
            for (const cell of lock.cells) expect(lookAt(log, cell), `${cell} from ${key}`).toBe('outline');
        }
    });

    it.each(LOCKS.filter((l) => l.world.blocks?.size).map((l) => [name(l), l]))('%s: a block on its button, open to the step and drawn so', (_, lock) => {
        for (const { key } of lock.buttons) {
            const rows = lockRows(lock, (state) => { state.blocks = [key]; });
            for (const r of rows) expect(r).toEqual({ ...r, look: 'outline', shut: false });
        }
    });

    const latching = LOCKS.flatMap((l) => l.buttons.filter((b) => b.entry.latch).map((b) => [`${name(l)} by ${b.key}`, l, b]));
    it.each(latching)('%s: latched this visit, or its event held, open to the step and drawn so', (_, lock, { key, entry }) => {
        const ways = [(state) => { state.latched = [key]; }];
        if (entry.latch.event) ways.push((state) => { state.inventory = new Set([entry.latch.event]); });
        for (const way of ways) {
            const rows = lockRows(lock, way);
            expect(rows.length).toBeGreaterThan(0);
            for (const r of rows) expect(r).toEqual({ ...r, look: 'outline', shut: false });
        }
    });
});

describe('what the slice leaves as it was', () => {
    const DOOR = { door_red: { id: 'door_red', color: '#c33', clear_set: [['key_red']] } };
    const GATE = { gate: { id: 'gate', color: '#b06eb8', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key' } } } };
    /** A 5×3 corridor: the player at (1,1), `lib`'s one obstacle at (2,1), an exit on (3,1) or on the obstacle. */
    const corridor = (lib, exitX) => deserializeMazeWorld({
        width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 },
        exits: [{ exit_id: 'out', x: exitX, y: 1, side: 'E' }], items: [], obstacles: [{ x: 2, y: 1, id: Object.keys(lib)[0] }], obstacleLib: lib,
    });

    it('a colored door: closed without its key, the dashed outline with it', () => {
        const world = corridor(DOOR, 3);
        const look = (items) => lookAt(drawn(world, stateOn(world, { x: 1, y: 1 }, { items })), '2,1');
        expect(look([])).toBe('closed');
        expect(look(['key_red'])).toBe('outline');
    });

    it('an obstacle over two cells that activates nothing: one strike, recorded at its `at`, opens both to the step and the drawing', () => {
        // the preset has none (its ropes open by their token too), so the world is made here
        const lib = { rock: { id: 'rock', kind: 'rock', color: '#7a6a55', clear_set: [], struck_by: ['sword'], at: '2,1' } };
        const world = deserializeMazeWorld({
            width: 5, height: 4, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 },
            exits: [{ exit_id: 'out', x: 3, y: 1, side: 'E' }], items: [], obstacles: [{ x: 2, y: 1, id: 'rock' }, { x: 2, y: 2, id: 'rock' }],
            obstacleLib: lib, action_lib: { sword: { item: 'Sword', primitive: 'strike' } },
        });
        for (const y of [1, 2]) {
            for (const [broken, look, steps] of [[[], 'closed', false], [['2,1'], 'floor', true]]) {
                const state = stateOn(world, { x: 1, y }, { broken });
                expect([lookAt(drawn(world, state), `2,${y}`), step(world, state, 'E') !== null], `(2,${y}) ${broken}`).toEqual([look, steps]);
            }
        }
    });

    it('a rock whose clearing event is held keeps the dashed outline (it is no rope: it activates nothing)', () => {
        const rocks = [...WORLDS].flatMap(([level, world]) => [...world.obstacles]
            .map(([cell, id]) => ({ level, world, cell, entry: world.obstacleLib[id] }))
            .filter(({ entry }) => entry?.struck_by && !entry.activates && entry.clear_set?.length > 0));
        expect(rocks.length).toBeGreaterThan(0);
        for (const { level, world, cell, entry } of rocks) {
            const state = stateOn(world, world.entrance, { items: entry.clear_set[0] });
            expect(lookAt(drawn(world, state), cell), `${level} ${cell}`).toBe('outline');
        }
    });

    it('a rule gate on an exit: the red fill follows the panel\'s rule evaluator, whatever is held', () => {
        const world = corridor(GATE, 2);
        const state = stateOn(world, { x: 1, y: 1 }, { items: ['Key'] });
        const fills = (answer) => {
            const ctx = recordingContext();
            drawWorld(ctx, world, plainView({ playerPos: state.player_pos, inventory: state.inventory, ruleEvaluator: () => answer }));
            return ctx.__log.includes(`fillStyle="${COLORS.exitBlocked}"`);
        };
        expect(fills(false)).toBe(true);
        expect(fills(true)).toBe(false);
    });
});

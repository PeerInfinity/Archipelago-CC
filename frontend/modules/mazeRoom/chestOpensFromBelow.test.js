/**
 * ⛓ AN AP CHEST OPENS ONLY FROM THE TILE BELOW (slice rules-near-side-fixes; ⚖ the maintainer 2026-12-21 "Fix the maze").
 * The game opens a chest only for a player on the one-pixel line under its bottom edge (`APChest.as:75` = `Chest.as:66`); the
 * rules read that side from the overlay's `chest` row (`probe: 'S'`), and the maze projection now reads the same row
 * (`seedlingPlaythroughOverlay.overlayOpeningSide`) into the chest event's `raised_from: 'S'`. The pins, over EVERY chest
 * event of the committed `seedling_playthrough_maze` (read off the AP locations whose obstacle class is `chest`, no level named):
 *   - the DERIVER (`eventAdjacentCell`) raises the event from the south neighbour only, with every neighbour reached;
 *   - the PLAYED maze (`step` + `obstacleEventsOpened`) opens it by the step north from the cell below, and from no other side,
 *     even holding every real item;
 *   - the chest stays what it was everywhere else: not a lab lock (`isLockRecord`), dropped from a placed library room
 *     (`withoutEventNames`), not a sided opener (`sidedOpeners`), not a one-sided lock in the lab's feature census
 *     (`mazeFeaturesOfRecord`), so it carries neither `probe` nor `opens_from`.
 * Mutants (in the rows): the event without `raised_from` is raised from the NORTH cell (the old maze, LOOSER than the game); the
 * chest cell without its entry gates is entered, and opened, from the north.
 */
import { describe, it, expect } from 'vitest';

import { INPUT_E, INPUT_N, INPUT_S, INPUT_W, createState, isFloor, sidedOpeners, step } from './mazeRoomEngine.js';
import { obstacleEventsOpened } from './mazeObstacleEvents.js';
import { isLockRecord } from './mazeMechanisms.js';
import { withoutEventNames } from './mazeLibraryEntry.js';
import { mazeFeaturesOfRecord } from './mazeDerivationStatus.js';
import { eventAdjacentCell, gateEvents } from './tileSpike/deriveTileLogic.js';
import { overlayOpeningSide } from '../flashPanel/seedlingPlaythroughOverlay.js';
import { seedlingEventTiles } from '../flashPanel/seedlingAtlasAnalysis.js';
import { RULES, SIDECARS, WAREHOUSE } from './tileArrival.fixture.js';

const CHEST_EVENTS = Object.values(RULES.regions['1'])
    .flatMap((r) => (r.locations ?? []).filter((l) => l.event && l.obstacle?.class === 'chest').map((l) => l.name));
const REAL_ITEMS = new Map(Object.values(RULES.items['1']).filter((i) => !i.event).map((i) => [i.name, i.max_count ?? 1]));
/** Direction from the chest → [dx, dy] to that neighbour, and the input that steps from the neighbour onto the chest. */
const SIDES = Object.freeze({ N: [0, -1, INPUT_S], E: [1, 0, INPUT_W], S: [0, 1, INPUT_N], W: [-1, 0, INPUT_E] });
const OPENING = overlayOpeningSide({ type: 'chest' });

/** Each chest event's {name, world, cell, entry, carrier}: the shared world that holds its obstacle. */
const PLACES = [];
const seen = new Set();
for (const { world } of [...WAREHOUSE.keys()].map((r) => WAREHOUSE.get(r))) {
    if (seen.has(world)) continue;
    seen.add(world);
    for (const [cell, id] of world.obstacles) {
        const entry = world.obstacleLib[id];
        for (const ev of entry.events ?? []) if (CHEST_EVENTS.includes(ev.name)) PLACES.push({ name: ev.name, world, cell, entry });
    }
}
const carrierOf = (name) => Object.entries(SIDECARS).find(([, s]) => Object.values(s.playable_payload?.obstacleLib ?? {})
    .some((e) => (e.events ?? []).some((v) => v.name === name)))?.[1].playable_payload;

/** Every neighbour of every cell reached: the deriver's best case. */
const reachAll = (world) => {
    const cells = new Map();
    for (let y = 0; y < world.height; y += 1) for (let x = 0; x < world.width; x += 1) if (isFloor(world, x, y)) cells.set(`${x},${y}`, null);
    return { cells };
};
/** Stand on the neighbour at `side` of `cell` and step onto the chest: the events that step opens (null: refused or no move). */
function stepOnto(world, cell, side, inventory) {
    const [x, y] = cell.split(',').map(Number);
    const [dx, dy, input] = SIDES[side];
    const s = createState(world);
    s.player_pos = { x: x + dx, y: y + dy };
    const t = step(world, s, input, inventory);
    if (!t || t.player_pos.x !== x || t.player_pos.y !== y) return null;
    return obstacleEventsOpened(world, s, t);
}

describe('an AP chest opens only from the tile below (maze = game)', () => {
    it('the population: every chest event is placed once, and the overlay names the south side', () => {
        expect(OPENING).toBe('S');
        expect(CHEST_EVENTS.length).toBeGreaterThan(0);
        expect(PLACES.map((p) => p.name).sort()).toEqual([...CHEST_EVENTS].sort());
    });

    it('each chest event carries raised_from from the overlay row, and neither probe nor opens_from', () => {
        for (const p of PLACES) {
            const ev = p.entry.events.find((v) => v.name === p.name);
            expect(ev.raised_from, p.name).toBe(OPENING);
            expect(ev.probe, p.name).toBeUndefined();
            expect(ev.opens_from, p.name).toBeUndefined();
        }
    });

    it('the deriver raises the event from the south neighbour only (mutant: without raised_from, from another side)', () => {
        for (const p of PLACES) {
            const t = gateEvents(p.world).find((g) => g.event === p.name);
            const reach = reachAll(p.world);
            const [x, y] = p.cell.split(',').map(Number);
            const south = `${x},${y + 1}`;
            expect(reach.cells.has(south), p.name).toBe(true);
            expect(eventAdjacentCell(p.world, reach, t, []), p.name).toBe(south);
            const { raised_from: _gone, ...mutant } = t;
            const loose = eventAdjacentCell(p.world, reach, mutant, []);
            expect(loose, `${p.name}: the mutant fires from another side`).not.toBe(south);
        }
    });

    it('the played maze opens it by the step north from below, and from no other side, holding every real item', () => {
        let otherSides = 0;
        for (const p of PLACES) {
            const [x, y] = p.cell.split(',').map(Number);
            expect(stepOnto(p.world, p.cell, 'S', REAL_ITEMS), p.name).toContain(p.name);
            expect(stepOnto(p.world, p.cell, 'S', new Map()), `${p.name} (empty-handed)`).toContain(p.name);
            for (const side of ['N', 'E', 'W']) {
                const [dx, dy] = SIDES[side];
                if (!isFloor(p.world, x + dx, y + dy)) continue;
                otherSides += 1;
                expect(stepOnto(p.world, p.cell, side, REAL_ITEMS), `${p.name} from ${side}`).toBeNull();
            }
        }
        expect(otherSides).toBeGreaterThan(0); // not vacuous: some chest has a floor neighbour off its opening side
    });

    it('mutant: the chest cell without its entry gates is entered and opened from the north', () => {
        const p = PLACES.find((q) => {
            const [x, y] = q.cell.split(',').map(Number);
            return isFloor(q.world, x, y - 1);
        });
        expect(p).toBeDefined();
        const [x, y] = p.cell.split(',').map(Number);
        const world = { ...p.world, entryGates: new Map([...p.world.entryGates].filter(([k]) => !k.startsWith(`${x},${y},`))) };
        expect(stepOnto(world, p.cell, 'N', REAL_ITEMS)).toContain(p.name);
    });

    it('the projection reads the side off the overlay row: a chest gets raised_from, a BossLock keeps its probe, a rock neither', () => {
        const level = { level: 1, width: 10, height: 10, entities: [
            { type: 'chest', x: 32, y: 48, tag: 0 }, { type: 'bosslock', x: 64, y: 48, tag: 1 }, { type: 'breakablerock', x: 96, y: 48, tag: 2 }] };
        const ev = (cls, x) => ({ name: cls, side: 'r', mode: 'open', obstacle: { level: 1, class: cls, x, y: 48 } });
        const out = Object.fromEntries(seedlingEventTiles(level, [ev('chest', 32), ev('bosslock', 64), ev('breakablerock', 96)])
            .map((e) => [e.name, { probe: e.probe, raised_from: e.raised_from }]));
        expect(out).toEqual({
            chest: { probe: undefined, raised_from: 'S' },
            bosslock: { probe: 'S', raised_from: undefined },
            breakablerock: { probe: undefined, raised_from: undefined },
        });
    });

    it('a chest stays a chest: no lab lock, not a one-sided lock in the lab census, dropped from a placed library room, no sided opener', () => {
        for (const p of PLACES) {
            expect(isLockRecord(p.entry), p.name).toBe(false);
            expect(mazeFeaturesOfRecord({ kind: 'lib', name: 'obstacleLib' }, p.entry), p.name).toEqual(['rule_gate']);
            expect(sidedOpeners(p.world).some((o) => o.event === p.name), p.name).toBe(false);
            const placed = withoutEventNames(carrierOf(p.name));
            const names = Object.values(placed.obstacleLib).flatMap((e) => (e.events ?? []).map((v) => v.name));
            expect(names.some((n) => n.startsWith(p.name)), p.name).toBe(false);
        }
    });
});

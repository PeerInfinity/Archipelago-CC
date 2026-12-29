/**
 * ⛓ hammer-phase FLOOR-LOOKUP — `firstFloorTile` (the planner's pit / water / lava lookup) names the SAME tile as a walk
 * through the world's whole list: on every level of the atlas, with and without tile writes, and on lists built here.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { buildLevelWorld, firstFloorTile, rect, rectsOverlap, withTileWrites } from './levelWorld.js';
import { plannerObstacleAt } from './botDriverV2.js';
import { HAZARD_STATES } from './tapeFormat.js';

const MAP = JSON.parse(readFileSync(
    fileURLToPath(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url)), 'utf8'));
const NAMES = ['pitTiles', 'lethalTerrainTiles'];
const PROBES = 120;
const any = () => true;

function rng(seed) {
    let s = seed;
    return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}
/** The reference: the whole list, first match. */
const walkAll = (world, name, box, takes) => world[name].find((t) => takes(t) && rectsOverlap(box, t.rect)) ?? null;

describe('FLOOR-LOOKUP — the nearby lookup equals the walk through the whole list', () => {
    it('on every atlas level, plain and with tile writes: the same tile, by identity', () => {
        const rnd = rng(20261228);
        const pick = (a) => a[Math.floor(rnd() * a.length)];
        const tally = { worlds: 0, asked: 0, found: 0, bad: [] };
        for (const rec of MAP.levels) {
            const base = buildLevelWorld(rec);
            const worlds = [base];
            if (base.walkableTiles.length) {
                worlds.push(withTileWrites(base, new Map([HAZARD_STATES.water, HAZARD_STATES.pit, HAZARD_STATES.lava]
                    .map((t) => { const at = pick(base.walkableTiles); return [`${at.tx},${at.ty}`, t]; }))));
            }
            for (const w of worlds) {
                tally.worlds += 1;
                const floor = [...w.pitTiles, ...w.lethalTerrainTiles];
                const maxX = Math.max(0, ...w.tiles.map((t) => t.rect.right));
                const maxY = Math.max(0, ...w.tiles.map((t) => t.rect.bottom));
                for (let i = 0; i < PROBES; i += 1) {
                    const at = floor.length && rnd() < 0.7 ? pick(floor).rect : null;
                    // on a tile's own corners, off the grid, and past the level's edge
                    const x = at ? at.x + pick([-16, -10, -0.5, 0, 0.25, 8, 15.5, 16]) : rnd() * (maxX + 64) - 32;
                    const y = at ? at.y + pick([-16, -8, -0.5, 0, 0.25, 8, 15.5, 16]) : rnd() * (maxY + 64) - 32;
                    const box = rect(x, y, pick([2, 6, 10, 16, 40]), pick([2, 6, 10, 16, 40]));
                    const parity = pick([0, 1]);
                    const takes = pick([any, (t) => (t.tx + t.ty) % 2 === parity]);
                    for (const name of NAMES) {
                        const want = walkAll(w, name, box, takes);
                        tally.asked += 1;
                        if (want) tally.found += 1;
                        if (firstFloorTile(w, name, box, takes) !== want) tally.bad.push(`${rec.level} ${name} ${JSON.stringify(box)}`);
                    }
                }
            }
        }
        expect(tally.bad).toEqual([]);
        expect(tally.worlds).toBeGreaterThan(MAP.levels.length);
        expect(tally.found).toBeGreaterThan(tally.asked / 20);
    }, 120000);

    const tile = (id, x, y, w = 16, h = 16) => ({ id, rect: rect(x, y, w, h) });
    /** Tiles far off, so the list is long enough for the grid (a query wider than the list walks it whole). */
    const FAR = Array.from({ length: 80 }, (_, i) => tile(`far${i}`, 3200 + 16 * i, 3200));
    /** A world whose list is copied on every read, as the real getters do; `reads` counts them. */
    const worldOf = (list) => {
        const w = { reads: 0, get pitTiles() { w.reads += 1; return list.slice(); } };
        return w;
    };
    const ask = (w, box, takes = any) => firstFloorTile(w, 'pitTiles', box, takes)?.id ?? null;

    it('a tile that starts on the border of a grid cell is found from both sides, and touching is not overlapping', () => {
        const w = worldOf([tile('a', 64, 64), ...FAR]);
        expect(ask(w, rect(60, 70, 5, 4))).toBe('a');
        expect(ask(w, rect(79, 79, 40, 40))).toBe('a');
        expect(ask(w, rect(54, 64, 10, 10))).toBe(null);
        expect(ask(w, rect(80, 64, 10, 10))).toBe(null);
    });

    it('overlapping tiles: the first of the LIST wins, whatever the cell order, and a refused one passes the turn on', () => {
        const w = worldOf([tile('late', 32, 32), tile('wide', 0, 0, 48, 48), tile('early', 0, 0), ...FAR]);
        const all = rect(0, 0, 48, 48);
        expect(ask(w, all)).toBe('late');
        expect(ask(w, all, (t) => t.id !== 'late')).toBe('wide');
        expect(ask(w, all, (t) => t.id === 'early')).toBe('early');
        expect(ask(w, all, () => false)).toBe(null);
    });

    it('an empty list finds nothing, and the list is read once per world object', () => {
        expect(ask(worldOf([]), rect(0, 0, 16, 16))).toBe(null);
        const w = worldOf([tile('a', 0, 0)]);
        for (let i = 0; i < 5; i += 1) expect(ask(w, rect(4, 4, 4, 4))).toBe('a');
        expect(w.reads).toBe(1);
    });

    it('a tile write is a new world with its own list: the planner sees it there and not on the base', () => {
        const base = buildLevelWorld(MAP.levels.find((l) => l.level === 40));
        const free = base.walkableTiles.find((t) => plannerObstacleAt(base, t.x, t.y, null) === null);
        const wet = withTileWrites(base, new Map([[`${free.tx},${free.ty}`, HAZARD_STATES.water]]));
        expect(plannerObstacleAt(wet, free.x, free.y, null)).toMatchObject({ kind: 'lethal-terrain', blocker: { tx: free.tx, ty: free.ty } });
        expect(plannerObstacleAt(base, free.x, free.y, null)).toBe(null);
        expect(plannerObstacleAt(wet, free.x, free.y, null, { inventory: { canSwim: true } })).toBe(null);
    });
});

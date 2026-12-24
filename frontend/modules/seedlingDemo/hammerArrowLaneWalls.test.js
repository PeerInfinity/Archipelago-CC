/**
 * hammer-phase ARROWLANE-WALLS (`arrowLaneWalls.js`, ON): an arrow trap's lane ends where its arrows stop, as a danger
 * at the first wall tile and as a weapon at whatever stands there now. ⚖ the maintainer 2026-12-23.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import {
    ARROW_LANE_WALLS, ARROW_LANE_WALLS_DEFAULT, arrowLaneRectsUnder, dangerLaneRects, weaponLaneRects, withArrowLaneWalls,
} from './arrowLaneWalls.js';
import { laneCrossingFor } from './arrowLaneCrossing.js';
import { ARROW_TRAP, arrowLaneForPlacement, arrowLaneRect, arrowRect, createArrow, stepArrow } from './arrowTrap.js';
import { arrowDanger, arrowDangerDuringTransit, bodyKillRegions, dangerVolumes } from './dangerMap.js';
import { deliveredMap, sourceOf } from './fidelityLevelTiles.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { ANYTIME_PASSES, replayTape } from './jsRuntimeSolver.js';
import { buildLevelWorld, rect, rectsOverlap } from './levelWorld.js';
import { indexLevels } from './atlasSource.js';
import { ceilingKillRegions, deriveKillByCeiling } from './solverBot.js';
import { atlasEventGoal } from '../flashPanel/seedlingPlaybackController.js';
import { arrivalSolverGoal, arrivalSolveRequest } from './wasmArrival.js';
import { createInPlaceProduceService } from './wasmWalkTape.js';

const MAP = deliveredMap(JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8')));
const RECS = new Map(indexLevels(MAP));
const SRC = sourceOf(MAP);
const worldOf = (n) => buildLevelWorld(SRC(n), {});
/** Every level that places an arrow trap: derived, so a new one enrols. */
const TRAP_LEVELS = [...RECS.keys()].filter((n) => (SRC(n).entities ?? []).some((e) => e.type === 'arrowtrap'));
const whole = (w, t) => arrowLaneRect(arrowLaneForPlacement(t), w.world.height);

const TRAP = Object.freeze({ id: 'arrowtrap@32,16', t: 0, ex: 40, ey: 18 });
const FLOOR = 200;
const covers = (...rects) => (box) => {
    const hit = rects.find((r) => rectsOverlap(box, r));
    return hit ? { rect: hit, cls: null, tag: 'tile:Stone', x: hit.x, y: hit.y } : null;
};
const bare = arrowLaneRect(arrowLaneForPlacement(TRAP), FLOOR);

/** A run the readers can be asked about: `traps` armed, the cover as given. */
const runOf = (world, { arrowCoverAt = (box) => world.collidesArrowCover(box), at = { x: 0, y: 0 } } = {}) => ({
    level: world.level, world, worldFor: () => world, state: at, arrowCoverAt,
    entities: (k) => (k === 'armedArrowTraps' ? new Set(world.arrowTraps.map((t) => t.id)) : []),
});

describe('where a column ends', () => {
    it('nothing in the way: exactly the one rect to the floor', () => {
        expect(arrowLaneRectsUnder(TRAP, FLOOR, () => null)).toEqual([bare]);
    });

    it.each([0, 1, 2, 3, 4])('a wall whose top is at 100 + %i: the end is the box on the update the arrow stops, never past top + 5', (off) => {
        const top = 100 + off;
        const [lane, ...more] = arrowLaneRectsUnder(TRAP, FLOOR, covers(rect(32, top, 16, 16)));
        expect(more).toEqual([]);
        expect([lane.x, lane.right, lane.y]).toEqual([bare.x, bare.right, bare.y]);
        // the box bottoms are the spawn row + 2, then 5 px an update: the first one past the wall's top
        const phase = (lane.bottom - (TRAP.ey + ARROW_TRAP.spawnDY + 2)) % ARROW_TRAP.velocity.y;
        expect(phase).toBe(0);
        expect(lane.bottom).toBeGreaterThan(top);
        expect(lane.bottom).toBeLessThanOrEqual(top + 5);
    });

    it('a freeze pauses the arrow and does not move its end', () => {
        const coverAt = covers(rect(32, 103, 16, 16));
        const [lane] = arrowLaneRectsUnder(TRAP, FLOOR, coverAt);
        for (const every of [2, 3, 7]) {
            const a = createArrow('a', TRAP.ex, TRAP.ey + ARROW_TRAP.spawnDY, 0, ARROW_TRAP.velocity.y);
            for (let t = 0; !a.die; t += 1) stepArrow(a, { coverAt, frozen: t % every !== 0 });
            expect(arrowRect(a).bottom).toBe(lane.bottom);
        }
    });

    it.each([[0, 34, 38], [1, 38, 42], [2, 42, 46]])('a solid over column %i alone ends that column alone', (k, x0, x1) => {
        const lanes = arrowLaneRectsUnder(TRAP, FLOOR, covers(rect(x0, 100, 4, 16)));
        const ended = lanes.filter((l) => l.bottom < FLOOR);
        expect(ended.map((l) => [l.x, l.right])).toEqual([[x0, x1]]);
        // the other two keep the floor, and the three still tile the whole width
        expect(lanes.reduce((n, l) => n + (l.right - l.x), 0)).toBe(bare.right - bare.x);
        expect(lanes.filter((l) => l !== ended[0]).every((l) => l.bottom === FLOOR)).toBe(true);
    });

    it('cover above the row the arrows spawn on is never met', () => {
        const spawn = TRAP.ey + ARROW_TRAP.spawnDY;
        expect(arrowLaneRectsUnder(TRAP, FLOOR, covers(rect(32, spawn - 16, 16, 16)))).toEqual([bare]);
    });
});

describe('as a danger: only a wall tile ends it', () => {
    it.each(TRAP_LEVELS)('L%i: each lane is the old one or ends at a wall tile, whatever placed solid stands in it', (n) => {
        const world = worldOf(n);
        const walls = world.tiles.filter((t) => t.entityType !== 'Tile');
        for (const t of world.arrowTraps) {
            for (const lane of dangerLaneRects(world, t)) {
                const under = walls.filter((w) => w.rect.x < lane.right && w.rect.right > lane.x && w.rect.bottom > lane.y)
                    .map((w) => w.rect.y).sort((a, b) => a - b);
                if (under.length === 0) expect(lane.bottom).toBe(world.world.height);
                else {
                    expect(lane.bottom).toBeGreaterThan(under[0]);
                    expect(lane.bottom).toBeLessThanOrEqual(under[0] + 5);
                }
            }
        }
    });

    it('the population has both kinds of placed solid in a lane: one that breaks (L16) and one that is pushed (L8)', () => {
        const stops = (n, id) => {
            const w = worldOf(n);
            const t = w.arrowTraps.find((q) => q.id === id);
            const live = weaponLaneRects(runOf(w), t)[0].bottom;
            return { live, danger: dangerLaneRects(w, t)[0].bottom, floor: w.world.height };
        };
        const rock = stops(16, 'arrowtrap@96,32');
        expect(rock.live).toBeLessThan(rock.danger);
        const block = stops(8, 'arrowtrap@96,16');
        expect(block.live).toBeLessThan(block.danger);
        expect(block.danger).toBe(block.floor);
    });

    it('a bridge tile, which a spear opens, does not end it', () => {
        const world = { world: { height: FLOOR }, collidesArrowCover: (b) => {
            const h = covers(rect(32, 100, 16, 16))(b);
            return h && { ...h, bridgeId: '2,6' };
        } };
        expect(dangerLaneRects(world, TRAP)).toEqual([bare]);
    });

    it('every danger reader of the map asks it: under L16\'s new walls is calm, above them is not', () => {
        const run = replayTape({ staging: arrivalFromL17(), perTick: [], levelSource: SRC, scratchPersistence: true, equips: new Map() });
        const under = rect(118, 118, 4, 5);
        const above = rect(118, 60, 4, 5);
        for (const ask of [(b) => arrowDanger(run, b, 0), (b) => arrowDangerDuringTransit(run, b, 0, []),
            (b) => dangerVolumes(run, 0).filter((v) => v.why === 'an ARMED trap\'s lane' && rectsOverlap(b, v.rect))]) {
            expect(ask(under)).toEqual([]);
            expect(ask(above).map((s) => s.id)).toEqual(['arrowtrap@112,32']);
            expect(withArrowLaneWalls(false, () => ask(under)).map((s) => s.id)).toEqual(['arrowtrap@112,32']);
        }
    });

    it('a trap whose columns end apart is one trap: the map names it once, the crossing lists its id once', () => {
        const world = { level: 1, world: { height: FLOOR }, arrowTraps: [TRAP], collidesArrowCover: covers(rect(38, 100, 4, 16)) };
        const run = runOf(world, { at: { x: 40, y: 60 } });
        const box = rect(34, 60, 12, 5);
        expect(dangerLaneRects(world, TRAP)).toHaveLength(3);
        expect(arrowDanger(run, box, 0)).toHaveLength(1);
        expect(laneCrossingFor(run, { x: 0, y: 0 }, { boxAt: () => box, separates: () => false }))
            .toMatchObject({ ids: [TRAP.id], lanes: [TRAP.id], why: 'start' });
    });

    it('an edited level is a new world, so it is never answered from the old one', () => {
        const record = SRC(16);
        const before = worldOf(16);
        const trap = before.arrowTraps.find((t) => t.id === 'arrowtrap@112,32');
        const was = dangerLaneRects(before, trap);
        const wall = record.layers.flatMap((l) => l.tiles).find(([x, y]) => x === 7 && y === 6);
        const floorTile = record.layers.flatMap((l) => l.tiles).find(([x, y]) => x === 7 && y === 7);
        const edited = buildLevelWorld({ ...record, layers: record.layers.map((l) => ({ ...l,
            tiles: l.tiles.map((t) => (t === wall ? [7, 6, floorTile[2], floorTile[3]] : t)) })) }, {});
        expect(dangerLaneRects(edited, trap)[0].bottom).toBeGreaterThan(was[0].bottom);
        expect(dangerLaneRects(before, trap)).toBe(was);
    });
});

describe('as a weapon: it ends at what stands there now', () => {
    const world = worldOf(8);
    const trap = world.arrowTraps[0];
    const block = rect(96, 112, 16, 16);
    const pushedAway = runOf(world, { arrowCoverAt: (box) => {
        const hit = world.collidesArrowCover(box);
        return hit?.pushableId ? null : hit;
    }, at: { x: 72, y: 40 } });
    const run = runOf(world, { at: { x: 72, y: 40 } });

    it('L8\'s block shields what is below it until it is pushed away', () => {
        const [lane] = weaponLaneRects(run, trap);
        expect(lane.bottom).toBeGreaterThan(block.y);
        expect(lane.bottom).toBeLessThanOrEqual(block.y + 5);
        expect(weaponLaneRects(pushedAway, trap)).toEqual([whole(world, trap)]);
    });

    it('the bait\'s regions and the ceiling\'s regions are the weapon\'s lanes', () => {
        const lanes = weaponLaneRects(run, trap);
        expect(bodyKillRegions(run).filter((r) => r.kind === 'arrowLane').map((r) => r.rect)).toEqual(lanes);
        const weapon = { presser: { tag: 'button', x: 64, y: 48 }, arms: [trap] };
        expect(ceilingKillRegions(run, weapon).map((r) => r.rect)).toEqual(lanes);
    });

    it('a body under the block is no target of the ceiling: no presser covers it', () => {
        const at = (y) => ({ id: 'bob@96,144', tag: 'bob', x: 104, y });
        expect(deriveKillByCeiling(run, at(150), new Set()).why).toMatch(/no presser in level 8 arms a trap whose lane covers/);
        // above the block, or with the switch OFF, a presser is found and its stance is asked for
        const found = (fn) => { try { return !/no presser/.test(fn().why); } catch { return true; } };
        expect(found(() => deriveKillByCeiling(run, at(100), new Set()))).toBe(true);
        expect(found(() => withArrowLaneWalls(false, () => deriveKillByCeiling(run, at(150), new Set())))).toBe(true);
    });

    it('a run that cannot say what stands there fails by name', () => {
        for (const arrowCoverAt of [null, undefined]) {
            expect(() => weaponLaneRects({ ...run, arrowCoverAt }, trap)).toThrow(/offers no `arrowCoverAt`/);
        }
    });
});

describe('the switch', () => {
    it('is ON by default, and OFF every reader gets the one rect to the floor', () => {
        if (!process.env.SEEDLING_ARROW_LANE_WALLS) expect(ARROW_LANE_WALLS.enabled).toBe(ARROW_LANE_WALLS_DEFAULT);
        expect(TRAP_LEVELS.length).toBeGreaterThan(0);
        for (const n of TRAP_LEVELS) {
            const w = worldOf(n);
            for (const t of w.arrowTraps) {
                withArrowLaneWalls(false, () => {
                    expect(dangerLaneRects(w, t)).toEqual([whole(w, t)]);
                    expect(weaponLaneRects({ ...runOf(w), arrowCoverAt: null }, t)).toEqual([whole(w, t)]);
                });
            }
        }
    });
});

/** L16's arrival from L17, asked as the divergence sweep asks it: the Sword, the rope uncut. */
function arrivalFromL17() {
    const rt = createJsRuntime();
    rt.setVanilla(RECS);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [16, 112, 112] }]);
    rt.tick();
    const staging = structuredClone(rt.session.staging);
    staging.seam.items.hasSword = true;
    return staging;
}

function ask(goal, on) {
    const staging = arrivalFromL17();
    const mapped = arrivalSolverGoal(goal, { staging, levelSource: SRC, record: RECS.get(16) });
    const request = { ...arrivalSolveRequest({ staging, solverGoal: mapped.goal, levelSource: SRC, records: RECS,
        scratchPersistence: true }), passes: ANYTIME_PASSES };
    const result = withArrowLaneWalls(on, () => createInPlaceProduceService().start(request).result);
    if (!result.ok) return { result };
    const run = replayTape({ staging, perTick: result.plan.solution, levelSource: SRC, scratchPersistence: true,
        equips: new Map(result.plan.equipsAt ?? []) });
    return { result, run };
}

describe('L16 from L17\'s stairs, the rope uncut', () => {
    const exit = (tile, name) => ({ kind: 'exit', level: 16, tiles: [tile], name });
    it.each([
        ['back down to L17', exit([8, 7], 'level_16__r1c1 -> level_17'), (run) => run.level === 17],
        ['up to L15', exit([1, 4], 'level_16__r1c1 -> level_15__r1c9'), (run) => run.level === 15],
        ['to the rope', atlasEventGoal({ eventId: 'flag:L16:0', level: 16, tag: 0,
            obstacle: { class: 'rope', x: 32, y: 16 }, location: 'the rope' }),
            (run) => run.entities('pulledRopes').has('rope@32,16')],
    ])('%s: solved with no hit; OFF the arrival itself is refused', (_, goal, done) => {
        const { result, run } = ask(goal, true);
        expect(result.ok, result.message).toBe(true);
        expect([run.playerHits.length, run.playerDeaths.length]).toEqual([0, 0]);
        expect(done(run)).toBe(true);
        const off = ask(goal, false).result;
        expect(off.ok).toBe(false);
        expect(off.message).toMatch(/the danger map forbids \(120,120\) — arrowLane:arrowtrap@112,32/);
    });
});

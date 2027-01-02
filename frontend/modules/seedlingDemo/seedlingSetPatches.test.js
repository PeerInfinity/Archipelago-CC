/**
 * seedlingSetPatches — seedling fidelity MOONROCK, D2: the delivered set's
 * record patches, the table the delivery carries, and where it applies.
 *
 * ⚖ The user (2026-10-04): the moonrock event never fires on the delivered set.
 * The L110 repoint the same ruling approved is NOT in the table — the game
 * measured it sending the fall to L0 (`seedlingSetPatches.js`' header,
 * `fidelityMoonrock.test.js`) — so its two candidates are pinned here as
 * NAMED, UNAPPLIED patches whose arithmetic is right. ⚖ the maintainer 2027-01-01: the fall lands in L0, two tiles north
 * of the stairs (`l110-fall-north-of-stairs`, the table's last row).
 *
 * ⚖ The user (2026-10-10): the delivered set also drops L37's fallrock
 * (`l37-fallrock-removed`), so L38's button write builds nothing and L37 ↔ L38
 * stays open (`probe-seedling-l37-fallrock.mjs` is the game witness).
 *
 * ⚖ The user (2026-10-18), on fidelity ROCKMOVE: "Remove bundle" — L74's rock
 * + button, L39's rope rock, L29's rock + button (`ROCKMOVE_REMOVE_BUNDLE`;
 * `probe-seedling-rock-remove.mjs` is the game witness).
 *
 * ⚖ The user (2026-10-19, "Level-data patch"): the first `move` row —
 * `l32-bossrock-moved`, Bob's arena rock 24 px right, off L32's stairs
 * (`probe-seedling-l32-rock-move.mjs` is the game witness).
 *
 * ⚖ The user (2026-10-22, RULES rules-l39): "Remove that rock" — L43's
 * doorway rock only (`l43-fallrock-removed`; `probe-seedling-l39-pulser.mjs`'s
 * `l43-*` tapes are the game witness).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import {
    L16_LANE_WALLS,
    L16_STAIRS_MOVE,
    L37_STAIRS_TILES,
    L3_EXIT_TILES,
    L3_WEST_SHIFT,
    L3_WEST_TILES,
    PATCH_L0_ROCK_WEST,
    PATCH_L16_STAIRS_MOVED,
    PATCH_L16_WALL_EAST,
    PATCH_L16_WALL_MIDDLE,
    PATCH_L16_WALL_WEST,
    PATCH_L17_STAIRS_LANDING,
    PATCH_L110_FALL_NORTH_OF_STAIRS,
    PATCH_L110_FALL_OFF_STAIRS,
    PATCH_L110_FALL_TO_L2,
    PATCH_L3_EXIT_FLOOR_RIGHT,
    PATCH_L3_WALL_OVER_WATER,
    PATCH_L37_STAIRS_FLOOR_NORTH,
    PATCH_L37_WALL_EAST,
    PATCH_L37_WALL_NORTH,
    PATCH_L37_WALL_WEST,
    PATCH_L29_BUTTON_REMOVED,
    PATCH_L29_FALLROCK_REMOVED,
    PATCH_L32_BOSSROCK_MOVED,
    PATCH_L37_FALLROCK_REMOVED,
    PATCH_L39_FALLROCK_REMOVED,
    PATCH_L43_FALLROCK_REMOVED,
    PATCH_L73_LAVARUNNER_MOVED,
    PATCH_L74_BUTTON_REMOVED,
    PATCH_L74_FALLROCK_REMOVED,
    PATCH_MOONROCK_REMOVED,
    ROCKMOVE_REMOVE_BUNDLE,
    SEEDLING_SET_PATCHES,
    SET_PATCHES_BEFORE_L110_LANDING,
    SET_PATCH_IDS,
    SetPatchError,
    applySetPatches,
    patchedMapDocument,
    tileRow,
} from './seedlingSetPatches.js';
import { vanillaRecordSet } from './levelSetExporter.js';
import { buildLevelWorld } from './levelWorld.js';
import { fallDestination } from './playerPhysicsV2.js';
import { HITBOX, spawnFromBoot } from './playerPhysicsV1.js';
import { ENEMY_CLASSES } from './combat.js';
import { buildPlacementTable, rewriteRecordSet } from './apPlacementRewriter.js';
import { R7_GOAL_LEDGER } from './r7Acceptance.js';
import { assembleGeneratedSeedlingSet } from './seedlingGeneratedSet.js';
import { mountedRecordsOf } from './wasmWalkTape.js';
import { loadAtlas } from './levelSource.js';
import {
    buildAtlasCheckTable, itemOfEntityFrom, propertyLocationOfFrom,
} from './seedlingAtlasCheckTable.js';
import { PICKUP_CLEARS_OPTIONAL_TAG, tagOf } from './levelWorld.js';
import { placementTagId } from './procgenSeedling.js';
import { ITEM_FOR_KEY, ITEM_FOR_TAG, VICTORY_ITEM } from './seedlingAtlasDerivation.js';
import { placementKey } from './apPlacementRewriter.js';

const text = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const json = (rel) => JSON.parse(text(rel));
const MAP_TEXT = text('../flashPanel/atlases/seedling-map.json');
const MAP = () => JSON.parse(MAP_TEXT);
const EMBED = json('./fixtures/seedling-vanilla-set.json');
const rulesOf = (id) => json(`../../presets/${id}/AP_1/AP_1_rules.json`);

const moonrocksIn = (record) => record.entities.filter((e) => e.type === 'moonrock');
const fallrocksIn = (record) => record.entities.filter((e) => e.type === 'fallrock');
/** The coupling the L37 patch cuts: L38's button writes tset 4 into room 37, and L37's rock reads tset 0 tag 4. */
const L38_BUTTON = { type: 'buttonroom', x: 144, y: 288, attrs: { tset: '4', tag: '5', flip: '1', room: '37' } };
const controlIn = (record) => record.entities.find((e) => e.type === 'control');
const buttonsIn = (record) => record.entities.filter((e) => e.type === 'button');
/** Every entity of `record` in group `tset` that is not a button (a button PUBLISHES its group, the rest answer it). */
const respondersOf = (record, tset) => record.entities.filter((e) => e.type !== 'button' && e.attrs?.tset === tset);
/** The rooms the ROCKMOVE bundle touches, with the entities each loses and the ones that must stay. */
const BUNDLE_ROOMS = {
    74: { lost: [{ type: 'button', x: 288, y: 128, attrs: { tset: '0' } },
        { type: 'fallrock', x: 288, y: 144, attrs: { tset: '0', tag: '2' } }],
    door: { type: 'teleporter', x: 288, y: 144, to: '73' } },
    39: { lost: [{ type: 'fallrock', x: 144, y: 624, attrs: { tset: '6', tag: '10' } }],
        door: { type: 'teleporter', x: 144, y: 624, to: '38' } },
    29: { lost: [{ type: 'fallrock', x: 112, y: 112, attrs: { tset: '0', tag: '0' } },
        { type: 'button', x: 112, y: 128, attrs: { tset: '0' } }],
    door: { type: 'stairsdown', x: 112, y: 32, to: '31' } },
};
const PATCHED_ROOMS = [0, 3, 16, 17, 29, 32, 37, 39, 43, 73, 74, 110, 111];
/** L43's wand-dropped rocks (tset 0): the doorway one goes, the two pocket ones stay. */
const L43_DOORWAY_ROCK = { type: 'fallrock', x: 176, y: 384, attrs: { tset: '0', tag: '3' } };
const L43_POCKET_ROCKS = [{ type: 'fallrock', x: 96, y: 336, attrs: { tset: '0', tag: '2' } },
    { type: 'fallrock', x: 192, y: 336, attrs: { tset: '0', tag: '1' } }];
/** L32's Bob-arena rock (`Dungeon3/Boss`) and the stairs it sealed; boxes are [x0,x1)×[y0,y1) in px. */
const L32_ROCK = { type: 'fallrocklarge', x: 64, y: 128, attrs: { tset: '0', tag: '1', bossrock: '1', thirdboss: '1' } };
const L32_STAIRS = { type: 'stairsdown', x: 72, y: 136, attrs: { flip: '0', to: '30', playerx: '224', playery: '176' } };
const rockBox = (e) => [e.x, e.x + 32, e.y, e.y + 32];
const stairsBox = (e) => [e.x, e.x + 16, e.y, e.y + 16];
const overlaps = ([ax0, ax1, ay0, ay1], [bx0, bx1, by0, by1]) => ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1;
const largeRocksIn = (record) => record.entities.filter((e) => e.type === 'fallrocklarge');

/** The L3 west shift's rows: sixteen cells by column, the ghost rock, L111's landing. */
const L3_WEST_IDS = [[0, 5], [1, 1], [1, 2], [1, 3], [1, 5], [1, 6], [1, 7], [1, 4], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [3, 3], [3, 4], [3, 5]]
    .map(([x, y]) => `l3-west-${x}-${y}`).concat('l3-ghostrock-east', 'l111-door-landing');

describe('the table the delivery carries', () => {
    it('is the moonrock, L37 and ROCKMOVE bundle removals, the L32 move, L43\'s doorway rock, the L73 runner move, then L3\'s two tiles, L37\'s four, the five rows of the L16 stairs move, L0\'s east rock, the L3 west shift and the L110 landing — the two older L110 repoints stay unapplied', () => {
        expect(SEEDLING_SET_PATCHES.map((p) => p.id))
            .toEqual([SET_PATCH_IDS.moonrockRemoved, SET_PATCH_IDS.l37FallrockRemoved,
                'l74-fallrock-removed', 'l74-button-removed', 'l39-fallrock-removed',
                'l29-fallrock-removed', 'l29-button-removed', 'l32-bossrock-moved', 'l43-fallrock-removed',
                'l73-lavarunner-moved', 'l3-exit-floor-right', 'l3-wall-over-water',
                'l37-stairs-floor-north', 'l37-wall-north', 'l37-wall-west', 'l37-wall-east',
                'l16-stairs-moved', 'l16-wall-west', 'l16-wall-middle', 'l16-wall-east', 'l17-stairs-landing', 'l0-rock-west',
                ...L3_WEST_IDS, 'l110-fall-north-of-stairs']);
        expect(ROCKMOVE_REMOVE_BUNDLE.every((p) => p.op === 'remove' && Object.isFrozen(p))).toBe(true);
        expect(SEEDLING_SET_PATCHES).not.toContain(PATCH_L110_FALL_TO_L2);
        expect(SEEDLING_SET_PATCHES).not.toContain(PATCH_L110_FALL_OFF_STAIRS);
        expect(Object.isFrozen(SEEDLING_SET_PATCHES)).toBe(true);
    });

    it('L0 loses its moonrock and nothing else but its east rock\'s place changes; L110\'s control moves its yOff alone', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        expect(moonrocksIn(map.levels[0])).toEqual([{ type: 'moonrock', x: 240, y: 256, attrs: { tag: '0' } }]);
        expect(moonrocksIn(out[0])).toEqual([]);
        expect(out[0].entities).toEqual(map.levels[0].entities.filter((e) => e.type !== 'moonrock')
            .map((e) => (e.type === 'breakablerock' && e.x === 288 && e.y === 176 ? { ...e, x: 272 } : e)));
        expect(out[0].entities).toHaveLength(map.levels[0].entities.length - 1);
        // L0's stairs down to L2 (48,32) stay, and L2 still holds its pile entity (it appears only on {2,0})
        expect(out[0].entities).toContainEqual(expect.objectContaining({ type: 'stairsdown', x: 256, y: 272,
            attrs: expect.objectContaining({ to: '2', playerx: '48', playery: '32' }) }));
        expect(out[2]).toBe(map.levels[2]);
        expect(controlIn(map.levels[110]).attrs).toEqual({ fallthrough: '0', xOff: '-256', yOff: '-272' });
        expect(controlIn(out[110]).attrs).toEqual({ fallthrough: '0', xOff: '-256', yOff: '-240' });
        // every record the table does not name is the input's own object
        out.forEach((r, i) => { if (!PATCHED_ROOMS.includes(i)) expect(r).toBe(map.levels[i]); });
    });

    it('L37 loses its fallrock and nothing else; L38\'s button stays (its write now builds nothing)', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        expect(out[37].level).toBe(37);
        expect(fallrocksIn(map.levels[37])).toEqual([{ type: 'fallrock', x: 288, y: 32, attrs: { tset: '0', tag: '4' } }]);
        expect(fallrocksIn(out[37])).toEqual([]);
        expect(out[37].entities).toEqual(map.levels[37].entities.filter((e) => e.type !== 'fallrock'));
        expect(out[37].entities).toHaveLength(map.levels[37].entities.length - 1);
        // the coupling is exactly one pair: nothing else in L37 reads tset 0, nothing else in L38 writes tset 4 into 37
        expect(map.levels[37].entities.filter((e) => e.attrs?.tset === '0')).toEqual(fallrocksIn(map.levels[37]));
        expect(map.levels[38].entities.filter((e) => e.attrs?.room === '37')).toEqual([L38_BUTTON]);
        expect(out[38]).toBe(map.levels[38]);
        expect(out[38].entities).toContainEqual(L38_BUTTON);
        // L37's door to L38 and L38's return to L37 are untouched
        expect(out[37].entities).toContainEqual(expect.objectContaining({ type: 'teleporter', x: 288, y: 0,
            attrs: expect.objectContaining({ to: '38', playerx: '144', playery: '288' }) }));
        // the patch alone touches L37 only
        const alone = applySetPatches(map.levels, [PATCH_L37_FALLROCK_REMOVED]);
        alone.forEach((r, i) => { if (i !== 37) expect(r).toBe(map.levels[i]); });
    });

    for (const [level, { lost, door }] of Object.entries(BUNDLE_ROOMS).map(([l, v]) => [Number(l), v])) {
        it(`L${level} loses exactly ${lost.map((e) => `${e.type}@${e.x},${e.y}`).join(' + ')}; its door stays`, () => {
            const map = MAP();
            const out = applySetPatches(map.levels);
            expect(out[level].level).toBe(level);
            const isLost = (e) => lost.some((l) => l.type === e.type && l.x === e.x && l.y === e.y);
            for (const l of lost) expect(map.levels[level].entities).toContainEqual(l);
            expect(out[level].entities).toEqual(map.levels[level].entities.filter((e) => !isLost(e)));
            expect(out[level].entities).toHaveLength(map.levels[level].entities.length - lost.length);
            expect(fallrocksIn(out[level])).toEqual([]);
            expect(out[level].entities).toContainEqual(expect.objectContaining({ type: door.type, x: door.x, y: door.y,
                attrs: expect.objectContaining({ to: door.to }) }));
            // the bundle's rows for this level, alone, touch this level only
            const alone = applySetPatches(map.levels, ROCKMOVE_REMOVE_BUNDLE.filter((p) => p.level === level));
            alone.forEach((r, i) => { if (i !== level) expect(r).toBe(map.levels[i]); });
        });
    }

    it('L43 loses only its DOORWAY rock (11,24), between the arena and the L40 stairs; the two pocket rocks stay', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        expect(out[43].level).toBe(43);
        expect(fallrocksIn(map.levels[43])).toEqual([L43_POCKET_ROCKS[0], L43_POCKET_ROCKS[1], L43_DOORWAY_ROCK]);
        expect(fallrocksIn(out[43])).toEqual(L43_POCKET_ROCKS);
        expect(out[43].entities).toEqual(map.levels[43].entities.filter((e) => !(e.type === 'fallrock' && e.x === 176 && e.y === 384)));
        // the rocks answer the Wand's group (tset 0, `Wand.as:53-68`); the Wand and the stairs to L40 stay
        expect(out[43].entities).toContainEqual(expect.objectContaining({ type: 'wand', x: 144, y: 224 }));
        expect(out[43].entities).toContainEqual(expect.objectContaining({ type: 'stairsup', x: 176, y: 464,
            attrs: expect.objectContaining({ to: '40' }) }));
        // the doorway tile (11,24) is the one between them: the stairs (11,29) and the rock share column 11
        expect([L43_DOORWAY_ROCK.x / 16, L43_DOORWAY_ROCK.y / 16]).toEqual([11, 24]);
        // the row alone touches L43 only; idempotent; refuses by name when the extract moved
        const alone = applySetPatches(map.levels, [PATCH_L43_FALLROCK_REMOVED]);
        alone.forEach((r, i) => { if (i !== 43) expect(r).toBe(map.levels[i]); });
        expect(applySetPatches(alone, [PATCH_L43_FALLROCK_REMOVED])[43]).toBe(alone[43]);
        const moved = MAP();
        moved.levels[43].entities = moved.levels[43].entities.map((e) => (e.type === 'fallrock' && e.x === 176
            ? { ...e, attrs: { tset: '0', tag: '9' } } : e));
        expect(() => applySetPatches(moved.levels, [PATCH_L43_FALLROCK_REMOVED]))
            .toThrow(/l43-fallrock-removed — level 43 holds a fallrock@176,384 that is not/);
        const gone = MAP().levels.filter((r) => r.level !== 43);
        expect(() => applySetPatches(gone, [PATCH_L43_FALLROCK_REMOVED]))
            .toThrow(/l43-fallrock-removed — the levels hold 0 record\(s\) for level 43/);
    });

    it('L32\'s Bob-arena rock moves to (88,128), off the stairs, attrs untouched; nothing else in L32 changes', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        expect(out[32].level).toBe(32);
        expect(largeRocksIn(map.levels[32])).toEqual([L32_ROCK]);
        expect(largeRocksIn(out[32])).toEqual([{ ...L32_ROCK, x: 88, y: 128 }]);
        // the same entities in the same order, the rock's placement the only difference
        expect(out[32].entities).toEqual(map.levels[32].entities.map((e) => (e.type === 'fallrocklarge'
            ? { ...e, x: 88 } : e)));
        expect(out[32].entities).toContainEqual(L32_STAIRS);
        // vanilla's landed rock covers the stairs; the moved one clears them, and 24 px is the least that does
        expect(overlaps(rockBox(L32_ROCK), stairsBox(L32_STAIRS))).toBe(true);
        expect(overlaps(rockBox(largeRocksIn(out[32])[0]), stairsBox(L32_STAIRS))).toBe(false);
        expect(overlaps(rockBox({ x: 87, y: 128 }), stairsBox(L32_STAIRS))).toBe(true);
        // the arm test reads y alone (`p.y < fallTo − 16 − 8`), and y is kept
        expect(PATCH_L32_BOSSROCK_MOVED.to).toEqual({ x: 88, y: 128 });
        // the row alone touches L32 only, and the move stays a move (the rock is not dropped)
        const alone = applySetPatches(map.levels, [PATCH_L32_BOSSROCK_MOVED]);
        alone.forEach((r, i) => { if (i !== 32) expect(r).toBe(map.levels[i]); });
        expect(alone[32].entities).toHaveLength(map.levels[32].entities.length);
    });

    it('L73\'s lavarunner moves 40 px west, off the L74 door\'s landing, into the lava behind r1c3; attrs and the rest of L73 untouched', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        const runners = (r) => r.entities.filter((e) => e.type === 'lavarunner');
        // BEFORE: one runner at (72,24) on the pocket floor; AFTER: the same entity at (32,24)
        expect(runners(map.levels[73])).toEqual([{ type: 'lavarunner', x: 72, y: 24 }]);
        expect(runners(out[73])).toEqual([{ type: 'lavarunner', x: 32, y: 24 }]);
        expect(out[73].entities).toEqual(map.levels[73].entities.map((e) => (e.type === 'lavarunner' ? { ...e, x: 32 } : e)));
        expect(PATCH_L73_LAVARUNNER_MOVED).toMatchObject({ level: 73, op: 'move', to: { x: 32, y: 24 } });
        // the boxes, derived: the runner's contact box (`ENEMY_CLASSES.lavarunner`: centre + ctor offset, 12×12) and
        // the player's at the L74 door's landing (64,16) (`spawnFromBoot` + `HITBOX`)
        const lr = ENEMY_CLASSES.lavarunner;
        const runnerBox = (e) => { const cx = e.x + lr.ctor.dx; const cy = e.y + lr.ctor.dy;
            return [cx - lr.hitbox.ox, cx - lr.hitbox.ox + lr.hitbox.w, cy - lr.hitbox.oy, cy - lr.hitbox.oy + lr.hitbox.h]; };
        const c = spawnFromBoot({ x: 64, y: 16 });
        const player = [c.x - HITBOX.originX, c.x - HITBOX.originX + HITBOX.width, c.y - HITBOX.originY, c.y - HITBOX.originY + HITBOX.height];
        const gap = ([ax0, ax1, ay0, ay1], [bx0, bx1, by0, by1]) => Math.max(ax0 - bx1, bx0 - ax1, ay0 - by1, by0 - ay1);
        // vanilla: the boxes touch (gap 0) at the boot, inside one tick of a 1.5 px/tick homer — the game hit at t2
        expect(gap(runnerBox(runners(map.levels[73])[0]), player)).toBe(0);
        expect(lr.speed).toBe(1.5);
        expect(gap(runnerBox(runners(out[73])[0]), player)).toBe(24);
        // the destination holds terrain a LavaRunner survives (lava), and no solid under its box
        const world = buildLevelWorld(out[73]);
        const [x0, x1, y0, y1] = runnerBox(runners(out[73])[0]);
        const tilesUnder = world.tiles.filter((t) => t.tx * 16 < x1 && t.tx * 16 + 16 > x0 && t.ty * 16 < y1 && t.ty * 16 + 16 > y0);
        expect(new Set(tilesUnder.map((t) => t.name))).toEqual(new Set(['Lava']));
        expect(lr.terrain.lava).toBe('survives');
        // the row alone touches L73 only; idempotent; the move stays a move
        const alone = applySetPatches(map.levels, [PATCH_L73_LAVARUNNER_MOVED]);
        alone.forEach((r, i) => { if (i !== 73) expect(r).toBe(map.levels[i]); });
        expect(alone[73].entities).toHaveLength(map.levels[73].entities.length);
        expect(applySetPatches(alone, [PATCH_L73_LAVARUNNER_MOVED])[73]).toBe(alone[73]);
        // REFUSES BY NAME: the runner moved under the patch (neither BEFORE nor AFTER), and an occupied `to`
        const withL73 = (f) => { const m = MAP(); m.levels[73].entities = f(m.levels[73].entities); return m.levels; };
        const elsewhere = withL73((es) => es.map((e) => (e.type === 'lavarunner' ? { ...e, x: 80 } : e)));
        expect(() => applySetPatches(elsewhere, [PATCH_L73_LAVARUNNER_MOVED]))
            .toThrow(/l73-lavarunner-moved — level 73 holds no lavarunner@72,24 \{\} \(the BEFORE\) and 0 lavarunner@32,24 \{\} \(the AFTER\)/);
        const stacked = withL73((es) => [...es, { type: 'lavarunner', x: 32, y: 24 }]);
        expect(() => applySetPatches(stacked, [PATCH_L73_LAVARUNNER_MOVED]))
            .toThrow(/l73-lavarunner-moved — level 73 already holds a lavarunner@32,24/);
    });

    it('L3\'s exit gets a way off: (7,8) stone → the exit\'s floor, (7,7) water → stone; the exit, its rock and every other cell stay', () => {
        const map = MAP();
        const out = applySetPatches(map.levels, SEEDLING_SET_PATCHES.filter((p) => !L3_WEST_SHIFT.includes(p)));
        const grid = (r) => new Map(r.layers['0'].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        const [a, b] = [grid(map.levels[3]), grid(out[3])];
        const changed = [...a.keys()].filter((k) => a.get(k) !== b.get(k)).map((k) => `${k}:${a.get(k)}→${b.get(k)}`);
        expect(changed.sort()).toEqual(['7,7:32→48', '7,8:48→96']);
        expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
        expect(b.get('6,8')).toBe(96); // the exit tile's own floor, now also at (7,8)
        expect(out[3].entities).toBe(map.levels[3].entities);
        expect(out[3].entities).toContainEqual(expect.objectContaining({ type: 'teleporter', x: 96, y: 128 }));
        expect(out[3].entities).toContainEqual({ type: 'breakablerock', x: 96, y: 112, attrs: { tag: '0' } });
        // the whole room is one layer: nothing else to touch
        expect(Object.keys(out[3].layers)).toEqual(['0']);
    });

    it('L3\'s west part moves one tile right with its ghost rock, and L111\'s door lands on the exit; nothing else in either room changes', () => {
        const map = MAP();
        const [before, out] = [applySetPatches(map.levels, SEEDLING_SET_PATCHES.filter((p) => !L3_WEST_SHIFT.includes(p))), applySetPatches(map.levels)];
        expect(out.map((r, i) => i).filter((i) => out[i] !== before[i] && JSON.stringify(out[i]) !== JSON.stringify(before[i]))).toEqual([3, 111]);
        const grid = (r) => new Map(r.layers['0'].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        const [a, b] = [grid(before[3]), grid(out[3])];
        const wall = a.get('0,0');
        const floor = a.get('0,4');
        for (let y = 0; y < 9; y += 1) {
            // new columns 1 to 3 are old columns 0 to 2; the new column 0 is wall but for the exit and the tile under it
            for (const x of [1, 2, 3]) expect(b.get(`${x},${y}`), `${x},${y}`).toBe(a.get(`${x - 1},${y}`));
            expect(b.get(`0,${y}`), `0,${y}`).toBe(y === 4 || y === 5 ? floor : wall);
            for (let x = 4; x < 9; x += 1) expect(b.get(`${x},${y}`), `${x},${y}`).toBe(a.get(`${x},${y}`));
        }
        expect([...a.keys()].filter((k) => a.get(k) !== b.get(k))).toHaveLength(L3_WEST_TILES.length);
        // the ghost rock moves with its column, off the exit; its flag and every other entity stay
        const rock = (r) => r.entities.find((e) => e.type === 'breakablerockghost');
        const exit = out[3].entities.find((e) => e.type === 'teleporter' && e.attrs.to === '111');
        expect([rock(before[3]).x, rock(before[3]).y]).toEqual([exit.x, exit.y]);
        expect(rock(out[3])).toEqual({ ...rock(before[3]), x: exit.x + 16 });
        const rest = (r) => r.entities.filter((e) => e.type !== 'breakablerockghost');
        expect(rest(out[3])).toEqual(rest(before[3]));
        // L111's door lands on that exit; it is the only thing of L111 that changes
        const door = (r) => r.entities.find((e) => e.type === 'teleporter' && e.attrs.to === '3');
        expect([Number(door(out[111]).attrs.playerx), Number(door(out[111]).attrs.playery)]).toEqual([exit.x, exit.y]);
        expect(door(out[111])).toEqual({ ...door(before[111]), attrs: { ...door(before[111]).attrs, playerx: '0' } });
        expect(out[111].entities.filter((e) => e !== door(out[111]))).toEqual(before[111].entities.filter((e) => e !== door(before[111])));
        expect(out[111].layers).toBe(map.levels[111].layers);
    });

    it('L37\'s stairs get a way off: (36,8) lava → the stairs\' Igneous Stone, (36,7)/(35,8)/(37,8) lava → Dark Stone; the stairs, every entity and the cliffsides stay', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        const grid = (r, k) => new Map(r.layers[k].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        const [a, b] = [grid(map.levels[37], '0'), grid(out[37], '0')];
        expect(map.levels[37].layers['0'].name).toBe('tiles');
        const changed = [...a.keys()].filter((k) => a.get(k) !== b.get(k)).map((k) => `${k}:${a.get(k)}→${b.get(k)}`);
        expect(changed.sort()).toEqual(['35,8:304→272', '36,7:304→272', '36,8:304→288', '37,8:304→272']);
        expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
        expect(b.get('36,9')).toBe(288); // the stairs' own floor, now also north of them
        // the four cells' other neighbours stay lava, so nothing but the stairs reaches the new floor
        for (const k of ['36,6', '34,8', '38,8', '35,7', '37,7', '35,9', '37,9']) expect(b.get(k), k).toBe(304);
        expect(out[37].layers['1']).toBe(map.levels[37].layers['1']);
        const cliffs = new Set(map.levels[37].layers['1'].tiles.map((t) => `${t[0]},${t[1]}`));
        for (const k of ['36,8', '36,7', '35,8', '37,8']) expect(cliffs.has(k), k).toBe(false);
        expect(out[37].entities).toEqual(applySetPatches(map.levels, [PATCH_L37_FALLROCK_REMOVED])[37].entities);
        expect(out[37].entities).toContainEqual(expect.objectContaining({ type: 'stairsdown', x: 576, y: 144,
            attrs: expect.objectContaining({ to: '97' }) }));
    });

    it('L16\'s stairs move behind three walls under the arrow traps, and L17\'s stairs land beside them; nothing else in either room changes', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        const grid = (r) => new Map(r.layers['0'].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        const [a, b] = [grid(map.levels[16]), grid(out[16])];
        expect([...a.keys()].filter((k) => a.get(k) !== b.get(k)).sort()).toEqual(['6,6', '7,6', '8,6']);
        const at = (r, type) => r.entities.filter((e) => e.type === type).map((e) => [e.x / 16, e.y / 16]);
        const [sx, sy] = at(out[16], 'stairsdown')[0];
        // each trap's column is walled in row 6, with the room's own wall, and the walls meet the walls beside and above them
        const wall = a.get('0,0');
        expect(at(map.levels[16], 'arrowtrap').map(([x]) => `${x},6`)).toEqual(['6,6', '7,6', '8,6']);
        for (const k of ['6,6', '7,6', '8,6', '9,6', '8,5', `${sx + 1},${sy}`, `${sx},${sy + 1}`]) expect(b.get(k), k).toBe(wall);
        // the entities: the stairs' placement and L17's landing are all that moves
        const rest = (r, type) => r.entities.filter((e) => e.type !== type);
        expect(rest(out[16], 'stairsdown')).toEqual(rest(map.levels[16], 'stairsdown'));
        expect(rest(out[17], 'stairsup')).toEqual(rest(map.levels[17], 'stairsup'));
        expect(out[17].layers).toBe(map.levels[17].layers);
        const [was, now] = [map.levels[16], out[16]].map((r) => r.entities.find((e) => e.type === 'stairsdown'));
        expect(now).toEqual({ ...was, x: 128, y: 112 });
        // the landing is floor, one tile left of the stairs: beside them, not on them
        const up = out[17].entities.find((e) => e.type === 'stairsup');
        expect([Number(up.attrs.playerx) / 16, Number(up.attrs.playery) / 16]).toEqual([sx - 1, sy]);
        expect(b.get(`${sx - 1},${sy}`)).toBe(a.get('6,6'));
    });

    it('L0\'s east rock moves one tile left, off the landing of L12\'s west door, and still stands in the corridor', () => {
        const map = MAP();
        const out = applySetPatches(map.levels);
        const [was, now] = [map.levels[0], out[0]].map((r) => r.entities.find((e) => e.type === 'breakablerock' && e.attrs.tag === '1'));
        expect(now).toEqual({ ...was, x: was.x - 16 });
        // the landing (the door's own playerx/playery) was the rock's cell; the way back to L12 is the cell right of it
        const door = out[12].entities.find((e) => e.type === 'teleporter' && e.attrs.to === '0');
        expect([Number(door.attrs.playerx), Number(door.attrs.playery)]).toEqual([was.x, was.y]);
        const back = out[0].entities.find((e) => e.type === 'teleporter' && e.attrs.to === '12');
        expect([back.x, back.y]).toEqual([was.x + 16, was.y]);
        // the new cell is closed above and below by a tree or a pole, as the old one was: the room's own walls, untouched
        const covers = (e, x, y) => { const n = e.type === 'tree' ? 32 : e.type === 'pole' ? 16 : 0; return x >= e.x && x < e.x + n && y >= e.y && y < e.y + n; };
        for (const x of [was.x, now.x]) for (const dy of [-16, 16]) {
            expect(out[0].entities.some((e) => covers(e, x + 8, was.y + dy + 8)), `${x},${was.y + dy}`).toBe(true);
        }
    });

    it('the `move` op: idempotent, and REFUSES BY NAME — moved attrs, two matches, an occupied `to`, no `to`', () => {
        const once = applySetPatches(MAP().levels, [PATCH_L32_BOSSROCK_MOVED]);
        expect(applySetPatches(once, [PATCH_L32_BOSSROCK_MOVED])[32]).toBe(once[32]);
        const p = PATCH_L32_BOSSROCK_MOVED;
        const withL32 = (f) => { const m = MAP(); m.levels[32].entities = f(m.levels[32].entities); return m.levels; };
        // another tag at the source: neither BEFORE nor AFTER
        const retag = withL32((es) => es.map((e) => (e.type === 'fallrocklarge' ? { ...e, attrs: { ...e.attrs, tag: '9' } } : e)));
        expect(() => applySetPatches(retag, [p])).toThrow(SetPatchError);
        expect(() => applySetPatches(retag, [p])).toThrow(
            /l32-bossrock-moved — level 32 holds no fallrocklarge@64,128 .* \(the BEFORE\) and 0 fallrocklarge@88,128 .* \(the AFTER\)/);
        // two at the source
        const two = withL32((es) => [...es, ...es.filter((e) => e.type === 'fallrocklarge')]);
        expect(() => applySetPatches(two, [p])).toThrow(/l32-bossrock-moved — level 32 holds 2 fallrocklarge@64,128/);
        // one already at the destination while the source still stands: a move would stack two
        const stacked = withL32((es) => [...es, { ...L32_ROCK, x: 88 }]);
        expect(() => applySetPatches(stacked, [p])).toThrow(/l32-bossrock-moved — level 32 already holds a fallrocklarge@88,128/);
        // an applied record that ALSO holds another rock at the source is not "already applied"
        const half = withL32((es) => [...es.map((e) => (e.type === 'fallrocklarge' ? { ...e, x: 88 } : e)),
            { ...L32_ROCK, attrs: { tset: '0', tag: '7' } }]);
        expect(() => applySetPatches(half, [p])).toThrow(/l32-bossrock-moved — level 32 holds no fallrocklarge@64,128/);
        // a row with no `to`, and a missing level
        expect(() => applySetPatches(MAP().levels, [{ ...p, to: undefined }])).toThrow(/l32-bossrock-moved — a `move` names no `to`/);
        expect(() => applySetPatches(MAP().levels.filter((r) => r.level !== 32), [p]))
            .toThrow(/l32-bossrock-moved — the levels hold 0 record\(s\) for level 32/);
    });

    it('the RESPONDER CENSUS: each removed rock was its group\'s only responder bar L39\'s pulser, and no level writes into 29/39/74\'s rock tags', () => {
        const map = MAP();
        expect(respondersOf(map.levels[74], '0')).toEqual([BUNDLE_ROOMS[74].lost[1]]);
        expect(respondersOf(map.levels[29], '0')).toEqual([BUNDLE_ROOMS[29].lost[0]]);
        // L39's tset 6: the rope publishes it (the cut), the rock and the pulser answer it — the pulser keeps the rope
        expect(respondersOf(map.levels[39], '6').map((e) => `${e.type}@${e.x},${e.y}`))
            .toEqual(['rope@96,384', 'fallrock@144,624', 'pulser@64,96']);
        // the only cross-level writer into these rooms is L38's buttonroom into 39, and it writes {39,8} (the wandlock)
        const intoBundle = map.levels.flatMap((r) => r.entities.filter((e) => e.type === 'buttonroom'
            && ['29', '39', '74'].includes(e.attrs?.room)).map((e) => ({ level: r.level, ...e })));
        expect(intoBundle).toEqual([{ level: 38, type: 'buttonroom', x: 32, y: 48,
            attrs: { tset: '8', tag: '4', flip: '1', room: '39' } }]);
        expect(map.levels[39].entities.filter((e) => e.attrs?.tag === '8').map((e) => e.type)).toEqual(['wandlock']);
    });

    it('NO ORPHAN BUTTON: in every room the bundle touches, each surviving button\'s group still has a responder', () => {
        const out = applySetPatches(MAP().levels);
        for (const level of [29, 39, 74]) {
            const orphans = buttonsIn(out[level]).filter((b) => respondersOf(out[level], b.attrs.tset).length === 0);
            expect(orphans, `level ${level}`).toEqual([]);
        }
        // L39's rope survives with its pulser
        expect(respondersOf(out[39], '6').map((e) => e.type)).toEqual(['rope', 'pulser']);
    });

    it('the input is not mutated, and the map file is not touched', () => {
        const map = MAP();
        applySetPatches(map.levels);
        patchedMapDocument(map);
        expect(JSON.stringify(map)).toBe(JSON.stringify(JSON.parse(MAP_TEXT)));
        expect(moonrocksIn(map.levels[0])).toHaveLength(1);
        expect(fallrocksIn(map.levels[37])).toHaveLength(1);
        for (const level of [29, 39, 74]) expect(fallrocksIn(map.levels[level]), `level ${level}`).toHaveLength(1);
        expect(largeRocksIn(map.levels[32])).toEqual([L32_ROCK]);
    });

    it('is IDEMPOTENT — a patched document patches to itself', () => {
        const once = applySetPatches(MAP().levels);
        const twice = applySetPatches(once);
        expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
        const all = [...SET_PATCHES_BEFORE_L110_LANDING, PATCH_L110_FALL_TO_L2];
        const a = applySetPatches(MAP().levels, all);
        expect(JSON.stringify(applySetPatches(a, all))).toBe(JSON.stringify(a));
        // the L37 patch on its own, applied to its own output
        const l37 = applySetPatches(MAP().levels, [PATCH_L37_FALLROCK_REMOVED]);
        expect(applySetPatches(l37, [PATCH_L37_FALLROCK_REMOVED])[37]).toBe(l37[37]);
        // each bundle row on its own output
        for (const p of ROCKMOVE_REMOVE_BUNDLE) {
            const one = applySetPatches(MAP().levels, [p]);
            expect(applySetPatches(one, [p])[p.level], p.id).toBe(one[p.level]);
        }
    });

    it('REFUSES BY NAME when the extract moved under a patch', () => {
        const moved = MAP();
        moved.levels[0].entities = moved.levels[0].entities.map((e) => (e.type === 'moonrock'
            ? { ...e, attrs: { tag: '7' } } : e));
        expect(() => applySetPatches(moved.levels)).toThrow(SetPatchError);
        expect(() => applySetPatches(moved.levels)).toThrow(/moonrock-removed — level 0 holds a moonrock@240,256 that is not/);
        const noL0 = MAP().levels.filter((r) => r.level !== 0);
        expect(() => applySetPatches(noL0)).toThrow(/0 record\(s\) for level 0/);
        const otherControl = MAP();
        controlIn(otherControl.levels[110]).attrs = { fallthrough: '5', xOff: '0', yOff: '0' };
        expect(() => applySetPatches(otherControl.levels, [PATCH_L110_FALL_TO_L2]))
            .toThrow(/l110-fall-to-l2 — level 110 holds no control@64,64/);
        // L37's rock moved under the patch: another tag at the placement refuses by name, as does a missing L37
        const rock = MAP();
        rock.levels[37].entities = rock.levels[37].entities.map((e) => (e.type === 'fallrock'
            ? { ...e, attrs: { tset: '0', tag: '5' } } : e));
        expect(() => applySetPatches(rock.levels))
            .toThrow(/l37-fallrock-removed — level 37 holds a fallrock@288,32 that is not fallrock@288,32 \{"tset":"0","tag":"4"\}/);
        const twoRocks = MAP();
        twoRocks.levels[37].entities = [...twoRocks.levels[37].entities, ...fallrocksIn(twoRocks.levels[37])];
        expect(() => applySetPatches(twoRocks.levels)).toThrow(/l37-fallrock-removed — level 37 holds 2 fallrock@288,32/);
        const noL37 = MAP().levels.filter((r) => r.level !== 37);
        expect(() => applySetPatches(noL37)).toThrow(/l37-fallrock-removed — the levels hold 0 record\(s\) for level 37/);
        // every bundle row: another tag/tset at its placement, or a missing level, refuses by name
        for (const p of ROCKMOVE_REMOVE_BUNDLE) {
            const moved = MAP();
            moved.levels[p.level].entities = moved.levels[p.level].entities.map((e) => (
                e.type === p.match.type && e.x === p.match.x && e.y === p.match.y
                    ? { ...e, attrs: { ...e.attrs, tset: '9' } } : e));
            expect(() => applySetPatches(moved.levels), p.id).toThrow(new RegExp(
                `${p.id} — level ${p.level} holds a ${p.match.type}@${p.match.x},${p.match.y} that is not`));
            const gone = MAP().levels.filter((r) => r.level !== p.level);
            expect(() => applySetPatches(gone, [p]), p.id)
                .toThrow(new RegExp(`${p.id} — the levels hold 0 record\\(s\\) for level ${p.level}`));
        }
    });
});

describe('the `tile` op: one cell of one named layer, BEFORE → AFTER', () => {
    /** A synthetic row on L3's wall cell (7,8): stone (tx 48) → dungeon floor (tx 96). Not a table row. */
    const ROW = tileRow('test-l3-tile', 3, 'tiles', 7, 8, [48, 0], [96, 0], 'test');
    const tileAt = (record, layer, x, y) => Object.values(record.layers)
        .filter((l) => l.name === layer).flatMap((l) => l.tiles.filter((t) => t[0] === x && t[1] === y));
    const withL3 = (f) => { const m = MAP(); f(m.levels[3]); return m.levels; };

    it('re-tiles exactly the one cell, in a copy; every other cell, layer, entity and record is the input\'s own', () => {
        const levels = MAP().levels;
        const before = JSON.stringify(levels);
        const out = applySetPatches(levels, [ROW]);
        expect(JSON.stringify(levels)).toBe(before);
        expect(out).not.toBe(levels);
        expect(out[3]).not.toBe(levels[3]);
        expect(out[3].layers).not.toBe(levels[3].layers);
        expect(out[3].entities).toBe(levels[3].entities);
        expect(out.filter((r, i) => r !== levels[i]).map((r) => r.level)).toEqual([3]);
        expect(tileAt(out[3], 'tiles', 7, 8)).toEqual([[7, 8, 96, 0]]);
        const diff = (a, b) => a.filter((t, i) => JSON.stringify(t) !== JSON.stringify(b[i]));
        expect(diff(out[3].layers['0'].tiles, levels[3].layers['0'].tiles)).toEqual([[7, 8, 96, 0]]);
        expect(out[3].layers['0'].tiles).toHaveLength(levels[3].layers['0'].tiles.length);
        // a level with two layers: the untouched layer is the input's own object
        const l37 = applySetPatches(MAP().levels, [tileRow('t37', 37, 'tiles', 36, 8, [304, 0], [288, 0], 't')]);
        const src = MAP().levels[37];
        expect(l37[37].layers['1']).toEqual(src.layers['1']);
        expect(tileAt(l37[37], 'tiles', 36, 8)).toEqual([[36, 8, 288, 0]]);
    });

    it('is IDEMPOTENT: a cell already at the AFTER is left alone (the record is the input\'s own)', () => {
        const once = applySetPatches(MAP().levels, [ROW]);
        const twice = applySetPatches(once, [ROW]);
        expect(twice[3]).toBe(once[3]);
    });

    it('REFUSES BY NAME: a cell in neither state, a missing/doubled layer, an empty/doubled cell, a missing level, a malformed row', () => {
        expect(() => applySetPatches(withL3((r) => { tileAt(r, 'tiles', 7, 8)[0][2] = 32; }), [ROW]))
            .toThrow(SetPatchError);
        expect(() => applySetPatches(withL3((r) => { tileAt(r, 'tiles', 7, 8)[0][2] = 32; }), [ROW]))
            .toThrow(/test-l3-tile — level 3 holds \[32, 0\] at layer `tiles` cell \(7,8\), neither the BEFORE \[48,0\] nor the AFTER \[96,0\]/);
        expect(() => applySetPatches(MAP().levels, [{ ...ROW, layer: 'cliffsides' }]))
            .toThrow(/test-l3-tile — level 3 holds 0 layer\(s\) named `cliffsides`/);
        expect(() => applySetPatches(withL3((r) => { r.layers['1'] = { ...r.layers['0'] }; }), [ROW]))
            .toThrow(/test-l3-tile — level 3 holds 2 layer\(s\) named `tiles`/);
        expect(() => applySetPatches(MAP().levels, [tileRow('test-l3-tile', 3, 'tiles', 7, 9, [48, 0], [96, 0], 't')]))
            .toThrow(/test-l3-tile — level 3 holds 0 tile\(s\) at layer `tiles` cell \(7,9\)/);
        expect(() => applySetPatches(withL3((r) => { r.layers['0'].tiles.push([7, 8, 48, 0]); }), [ROW]))
            .toThrow(/test-l3-tile — level 3 holds 2 tile\(s\) at layer `tiles` cell \(7,8\)/);
        expect(() => applySetPatches(withL3((r) => { delete r.layers; }), [ROW]))
            .toThrow(/test-l3-tile — level 3's record has no `layers`/);
        expect(() => applySetPatches(MAP().levels.filter((r) => r.level !== 3), [ROW]))
            .toThrow(/test-l3-tile — the levels hold 0 record\(s\) for level 3/);
        expect(() => applySetPatches(MAP().levels, [{ ...ROW, cell: undefined }]))
            .toThrow(/test-l3-tile — a `tile` names a `layer`, a `cell: \{x, y\}`/);
        expect(() => applySetPatches(MAP().levels, [{ ...ROW, after: [96] }]))
            .toThrow(/test-l3-tile — a `tile` names a `layer`/);
    });

    it('the row is frozen, and its BEFORE/AFTER are copies of what it was given', () => {
        const before = [48, 0];
        const row = tileRow('x', 3, 'tiles', 7, 8, before, [96, 0], 'x');
        before[0] = 0;
        expect(row.before).toEqual([48, 0]);
        expect(Object.isFrozen(row) && Object.isFrozen(row.cell) && Object.isFrozen(row.before)).toBe(true);
    });
});

describe('the two L110 repoints (NOT in the table): the arithmetic of `checkFallingInPit`', () => {
    const pitFall = (patch) => {
        const levels = applySetPatches(MAP().levels, [patch]);
        const w = buildLevelWorld(levels[110]);
        // the room's only pit tile, every pixel the fall position can take inside it
        expect(w.pitTiles.map((t) => [t.tx, t.ty])).toEqual([[4, 4]]);
        const outs = new Set();
        for (let x = 64; x < 80; x += 1) {
            for (let y = 64; y < 80; y += 1) outs.add(JSON.stringify(fallDestination(w, { x, y })));
        }
        return { control: controlIn(levels[110]).attrs, outs: [...outs].map((s) => JSON.parse(s)) };
    };

    it('vanilla\'s control lands every pit pixel on L0\'s stairs tile (256,272)', () => {
        const w = buildLevelWorld(MAP().levels[110]);
        expect(fallDestination(w, { x: 72, y: 72 })).toEqual({ to_level: 0, ctor: { x: 256, y: 272 } });
    });

    it('the APPROVED repoint (fallthrough 2, xOff -48, yOff -32) lands every one at L2 (48,32)', () => {
        const { control, outs } = pitFall(PATCH_L110_FALL_TO_L2);
        expect(control).toEqual({ fallthrough: '2', xOff: '-48', yOff: '-32' });
        expect(outs).toEqual([{ to_level: 2, ctor: { x: 48, y: 32 } }]);
    });

    it('the OFF-STAIRS repoint (xOff -64, yOff -32) lands every one at L2 (64,32)', () => {
        const { control, outs } = pitFall(PATCH_L110_FALL_OFF_STAIRS);
        expect(control).toEqual({ fallthrough: '2', xOff: '-64', yOff: '-32' });
        expect(outs).toEqual([{ to_level: 2, ctor: { x: 64, y: 32 } }]);
    });

    it('the table\'s landing (yOff -240) lands every one at L0 (256,240), two tiles north of the stairs', () => {
        const { control, outs } = pitFall(PATCH_L110_FALL_NORTH_OF_STAIRS);
        expect(control).toEqual({ fallthrough: '0', xOff: '-256', yOff: '-240' });
        expect(outs).toEqual([{ to_level: 0, ctor: { x: 256, y: 240 } }]);
    });

    it('the table is PATCH_MOONROCK_REMOVED, PATCH_L37_FALLROCK_REMOVED, the five ROCKMOVE rows, the L32 move, the L43 rock, the L73 runner move, L3\'s two tiles, L37\'s four, the L16 stairs move, L0\'s east rock, the L3 west shift and the L110 landing, in order', () => {
        expect(SEEDLING_SET_PATCHES).toEqual([PATCH_MOONROCK_REMOVED, PATCH_L37_FALLROCK_REMOVED,
            PATCH_L74_FALLROCK_REMOVED, PATCH_L74_BUTTON_REMOVED, PATCH_L39_FALLROCK_REMOVED,
            PATCH_L29_FALLROCK_REMOVED, PATCH_L29_BUTTON_REMOVED, PATCH_L32_BOSSROCK_MOVED, PATCH_L43_FALLROCK_REMOVED,
            PATCH_L73_LAVARUNNER_MOVED, PATCH_L3_EXIT_FLOOR_RIGHT, PATCH_L3_WALL_OVER_WATER,
            PATCH_L37_STAIRS_FLOOR_NORTH, PATCH_L37_WALL_NORTH, PATCH_L37_WALL_WEST, PATCH_L37_WALL_EAST,
            PATCH_L16_STAIRS_MOVED, PATCH_L16_WALL_WEST, PATCH_L16_WALL_MIDDLE, PATCH_L16_WALL_EAST, PATCH_L17_STAIRS_LANDING,
            PATCH_L0_ROCK_WEST, ...L3_WEST_SHIFT, PATCH_L110_FALL_NORTH_OF_STAIRS]);
        expect(SET_PATCHES_BEFORE_L110_LANDING).toEqual(SEEDLING_SET_PATCHES.slice(0, -1));
        expect(ROCKMOVE_REMOVE_BUNDLE).toEqual(SEEDLING_SET_PATCHES.slice(2, 7));
        expect(L3_EXIT_TILES).toEqual(SEEDLING_SET_PATCHES.slice(10, 12));
        expect(L37_STAIRS_TILES).toEqual(SEEDLING_SET_PATCHES.slice(12, 16));
        expect(L16_STAIRS_MOVE).toEqual(SEEDLING_SET_PATCHES.slice(16, 21));
    });
});

describe('vanillaRecordSet carries the table — the single source of the delivery', () => {
    it('by default: room 0 has no moonrock, rooms 29/37/39/74 no fallrock, and the set says which patches it carries', () => {
        const { set, report } = vanillaRecordSet(EMBED, MAP());
        expect(moonrocksIn(set.rooms[0].source.record)).toEqual([]);
        for (const level of [29, 37, 39, 74]) expect(fallrocksIn(set.rooms[level].source.record), `${level}`).toEqual([]);
        const ids = ['moonrock-removed', 'l37-fallrock-removed', 'l74-fallrock-removed', 'l74-button-removed',
            'l39-fallrock-removed', 'l29-fallrock-removed', 'l29-button-removed', 'l32-bossrock-moved',
            'l43-fallrock-removed', 'l73-lavarunner-moved', 'l3-exit-floor-right', 'l3-wall-over-water',
            'l37-stairs-floor-north', 'l37-wall-north', 'l37-wall-west', 'l37-wall-east',
            'l16-stairs-moved', 'l16-wall-west', 'l16-wall-middle', 'l16-wall-east', 'l17-stairs-landing', 'l0-rock-west',
            ...L3_WEST_IDS, 'l110-fall-north-of-stairs'];
        expect(set.provenance.patches).toEqual(ids);
        expect(report.patches).toEqual(ids);
        expect(largeRocksIn(set.rooms[32].source.record)).toEqual([{ ...L32_ROCK, x: 88, y: 128 }]);
        expect(fallrocksIn(set.rooms[43].source.record)).toEqual(L43_POCKET_ROCKS);
        expect(set.rooms[73].source.record.entities.filter((e) => e.type === 'lavarunner')).toEqual([{ type: 'lavarunner', x: 32, y: 24 }]);
        // f5bdb07d → 5aeefc3c: the table gained L43's doorway rock (rules rules-l39)
        // 5aeefc3c → 23510f80: the table gained L73's runner move (rules rules-landing-contact-census)
        // 23510f80 → c6d92022: the table gained L3's two tiles (⚖ the maintainer 2026-12-20, fidelity leveltiles)
        // c6d92022 → 7b1d4437: the table gained L37's four tiles (the same ruling and slice)
        // 7b1d4437 → 416c4c0f: the table gained the L16 stairs move (⚖ the maintainer 2026-12-22, rules rules-l16-stairs-moved)
        // bf11c94c → c3e6e5b1: the table gained the L3 west shift (⚖ the maintainer 2026-12-23, rules rules-l3-west-shift)
        // c3e6e5b1 → e7b4027e: the table gained the L110 landing (⚖ the maintainer 2027-01-01, fidelity l110-landing)
        expect(set.set_id).toBe('seedling-vanilla-record-e7b4027e');
        // the delivery WITHOUT the L110 landing keeps the id before it, and every older control below leaves it out too
        expect(vanillaRecordSet(EMBED, MAP(), { patches: SET_PATCHES_BEFORE_L110_LANDING }).set.set_id).toBe('seedling-vanilla-record-c3e6e5b1');
        // the delivery WITHOUT the L3 west shift (its witness's control) keeps the id before it
        const noShift = SET_PATCHES_BEFORE_L110_LANDING.filter((p) => !L3_WEST_SHIFT.includes(p));
        expect(vanillaRecordSet(EMBED, MAP(), { patches: noShift }).set.set_id).toBe('seedling-vanilla-record-bf11c94c');
        // 416c4c0f → bf11c94c: the table gained L0's east rock, one tile left (⚖ the maintainer 2026-12-22, rules rules-l0-rock-west)
        // the delivery WITHOUT L0's rock move (its witness's control) keeps the id before it
        const noRockMove = noShift.filter((p) => p !== PATCH_L0_ROCK_WEST);
        expect(vanillaRecordSet(EMBED, MAP(), { patches: noRockMove }).set.set_id).toBe('seedling-vanilla-record-416c4c0f');
        // the delivery WITHOUT the L16 stairs move keeps the id before it, and every older control below leaves it out too
        const noMove = noRockMove.filter((p) => !L16_STAIRS_MOVE.includes(p));
        expect(vanillaRecordSet(EMBED, MAP(), { patches: noMove }).set.set_id).toBe('seedling-vanilla-record-7b1d4437');
        const noTiles = noMove.filter((p) => !L3_EXIT_TILES.includes(p) && !L37_STAIRS_TILES.includes(p));
        // the delivery WITHOUT L37's tiles keeps the L3-only id
        expect(vanillaRecordSet(EMBED, MAP(), {
            patches: noMove.filter((p) => !L37_STAIRS_TILES.includes(p)) }).set.set_id)
            .toBe('seedling-vanilla-record-c6d92022');
        // the delivery WITHOUT the L3 tiles (the leveltiles probe's control) keeps the pre-tile id
        expect(vanillaRecordSet(EMBED, MAP(), { patches: noTiles }).set.set_id).toBe('seedling-vanilla-record-23510f80');
        // the delivery WITHOUT the L73 row (the census's vanilla control) keeps the pre-move id
        expect(vanillaRecordSet(EMBED, MAP(), {
            patches: noTiles.filter((p) => p !== PATCH_L73_LAVARUNNER_MOVED) }).set.set_id)
            .toBe('seedling-vanilla-record-5aeefc3c');
        // the delivery WITHOUT the L43 row (and the later L73 row: the l43 probe's control) keeps the pre-L43 id
        expect(vanillaRecordSet(EMBED, MAP(), {
            patches: noTiles.filter((p) => p !== PATCH_L43_FALLROCK_REMOVED && p !== PATCH_L73_LAVARUNNER_MOVED) }).set.set_id)
            .toBe('seedling-vanilla-record-f5bdb07d');
        // the delivery WITHOUT the L32 move and the L43 row (the l32 probe's control) keeps the pre-move id
        expect(vanillaRecordSet(EMBED, MAP(), {
            patches: noTiles.filter((p) => p !== PATCH_L32_BOSSROCK_MOVED && p !== PATCH_L43_FALLROCK_REMOVED
                && p !== PATCH_L73_LAVARUNNER_MOVED) }).set.set_id)
            .toBe('seedling-vanilla-record-ce77a823');
        // the delivery WITHOUT the bundle (the rock-remove probe's control) keeps its pre-bundle id
        expect(vanillaRecordSet(EMBED, MAP(), {
            patches: noTiles.filter((p) => !ROCKMOVE_REMOVE_BUNDLE.includes(p)
                && p !== PATCH_L32_BOSSROCK_MOVED && p !== PATCH_L43_FALLROCK_REMOVED && p !== PATCH_L73_LAVARUNNER_MOVED) }).set.set_id)
            .toBe('seedling-vanilla-record-eb8cc643');
        // the moonrock-only delivery (the L37 probe's control) keeps its pre-L37 id
        expect(vanillaRecordSet(EMBED, MAP(), { patches: [PATCH_MOONROCK_REMOVED] }).set.set_id)
            .toBe('seedling-vanilla-record-329dd9d9');
    });

    it('`{patches: []}` is the unpatched vanilla, byte-identical to the pre-MOONROCK set', () => {
        const { set, report } = vanillaRecordSet(EMBED, MAP(), { patches: [] });
        expect(set.set_id).toBe('seedling-vanilla-record-1040ace1');
        expect(Object.hasOwn(set.provenance, 'patches')).toBe(false);
        expect(report.patches).toEqual([]);
        expect(moonrocksIn(set.rooms[0].source.record)).toHaveLength(1);
    });

    it('only the patched rooms (`PATCHED_ROOMS`) differ between the two', () => {
        const a = vanillaRecordSet(EMBED, MAP(), { patches: [] }).set;
        const b = vanillaRecordSet(EMBED, MAP()).set;
        const differ = a.rooms.filter((r, i) => JSON.stringify(r) !== JSON.stringify(b.rooms[i])).map((r) => r.id);
        expect(differ).toEqual(PATCHED_ROOMS);
    });

    it('the AP rewrite of the playthrough inherits it (the vanilla arm\'s delivery)', () => {
        const rules = rulesOf('seedling_playthrough');
        const [slot] = Object.keys(rules.regions);
        const placed = new Map();
        for (const region of Object.values(rules.regions[slot])) {
            for (const loc of region.locations ?? []) placed.set(loc.name, { name: loc.item.name, player: loc.item.player });
        }
        const { table } = buildPlacementTable({
            locationItemOf: (n) => placed.get(n) ?? null, ledger: R7_GOAL_LEDGER, rooms: MAP().levels, selfPlayer: 1, bossReport: true,
        });
        const { set } = rewriteRecordSet(vanillaRecordSet(EMBED, MAP()).set, table);
        const records = mountedRecordsOf(set);
        expect(moonrocksIn(records.get(0))).toEqual([]);
        expect(fallrocksIn(records.get(37))).toEqual([]);
        expect(records.get(38).entities).toContainEqual(L38_BUTTON);
        for (const level of [29, 39, 74]) expect(fallrocksIn(records.get(level)), `${level}`).toEqual([]);
        expect(fallrocksIn(records.get(43))).toEqual(L43_POCKET_ROCKS);
        expect(buttonsIn(records.get(29)).concat(buttonsIn(records.get(74)))).toEqual([]);
        // the moved rock is an `encounter`/`boss` row (rewrite: false): the rewrite keeps it, where the move put it
        expect(largeRocksIn(records.get(32))).toEqual([{ ...L32_ROCK, x: 88, y: 128 }]);
        expect(controlIn(records.get(110)).attrs).toEqual({ fallthrough: '0', xOff: '-256', yOff: '-240' });
    });
});

describe('where it does NOT apply', () => {
    it('the BUILT-IN map (`levelSource.loadAtlas`, every committed tape\'s world) keeps the moonrock and every removed rock and button', () => {
        const builtIn = loadAtlas();
        const byLevel = (n) => builtIn.levels.find((l) => l.level === n);
        expect(moonrocksIn(byLevel(0))).toHaveLength(1);
        expect(fallrocksIn(byLevel(37))).toEqual([{ type: 'fallrock', x: 288, y: 32, attrs: { tset: '0', tag: '4' } }]);
        for (const [level, { lost }] of Object.entries(BUNDLE_ROOMS)) {
            for (const e of lost) expect(byLevel(Number(level)).entities, `${level}`).toContainEqual(e);
        }
        expect(largeRocksIn(byLevel(32))).toEqual([L32_ROCK]);
        expect(fallrocksIn(byLevel(43))).toEqual([...L43_POCKET_ROCKS, L43_DOORWAY_ROCK]);
        // L3's cells keep the game's own tiles
        const l3 = new Map(byLevel(3).layers['0'].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        expect([l3.get('7,8'), l3.get('7,7')]).toEqual([48, 32]);
        for (const { cell, before } of L3_WEST_TILES) expect(l3.get(`${cell.x},${cell.y}`), `${cell.x},${cell.y}`).toBe(before[0]);
        // and L37's four keep the lava
        const l37 = new Map(byLevel(37).layers['0'].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
        expect(['36,8', '36,7', '35,8', '37,8'].map((k) => l37.get(k))).toEqual([304, 304, 304, 304]);
    });

    it('a GENERATED set is built without it (seedlingGeneratedSet → buildLevelSet)', () => {
        const { set } = assembleGeneratedSeedlingSet(rulesOf('seedling_generated_room'), { selfPlayer: 1 });
        expect(Object.hasOwn(set.provenance, 'patches')).toBe(false);
        expect(set.set_id.startsWith('seedling-vanilla-record')).toBe(false);
    });

    it('the four atlas presets allocate NO retag, so the atlas arm delivers no set to them', () => {
        const ATLASES = '../flashPanel/atlases/';
        const INDEX = json(`${ATLASES}atlas_files.json`);
        const GAME = json('../flashPanel/games/seedling.json');
        const map = MAP();
        for (const id of ['seedling_atlas', 'seedling_atlas_location', 'seedling_atlas_host', 'seedling_atlas_maze']) {
            const rules = rulesOf(id);
            const file = INDEX.atlases.find((a) => a.atlas_id === rules.region_atlas['1'].atlas_id).file;
            const byName = new Map();
            for (const r of Object.values(rules.regions['1'])) for (const l of r.locations ?? []) byName.set(l.name, l.item);
            const { retags } = buildAtlasCheckTable({
                rules, atlasDoc: json(`${ATLASES}${file}`), mapDoc: map, selfPlayer: 1,
                locationItemOf: (n) => { const it = byName.get(n); return it && typeof it.name === 'string' ? { name: it.name, player: it.player } : null; },
                placementKey, tagOf,
                itemOfEntity: itemOfEntityFrom({ itemForTag: ITEM_FOR_TAG, itemForKey: ITEM_FOR_KEY, victoryItem: VICTORY_ITEM }),
                propertyLocationOf: propertyLocationOfFrom(GAME, ITEM_FOR_TAG),
                allocateTag: placementTagId, optionalTagTypes: Object.keys(PICKUP_CLEARS_OPTIONAL_TAG),
            });
            expect(retags, id).toEqual([]);
        }
        // `seedling_atlas_sphere` names no region atlas: the atlas arm never reads it
        expect(rulesOf('seedling_atlas_sphere').region_atlas).toBeUndefined();
    });
});

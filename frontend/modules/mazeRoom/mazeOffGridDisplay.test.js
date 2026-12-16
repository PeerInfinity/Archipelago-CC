/**
 * mazeOffGridDisplay — slice tile-offgrid-display (⚖ the maintainer 2026-12-09 "Draw the 28 at true spots"), in node over the
 * COMMITTED map, packs and playthrough preset (no pixels). Display only: the Seedling-art mode draws the off-grid doors,
 * landings and pickups where the game has them; play, rules and presets are unchanged.
 *
 *   (a) THE SET, RECOMPUTED. The off-grid doors / landings / items of every playable payload are found here by a route
 *       of their own (the exit's `atlas_exit_id`, the raw map's entities), never from a literal list, and held equal
 *       to what the module and the sprites draw.
 *   (b) THE CELLS. Each of them sits on its FLOOR cell in the payload (exit, `arrivalTile`, item), so the cell play
 *       uses is the one it always was.
 *   (c) THE MUTANT. With the offsets off (no door boxes, no landing spots, no off-grid census rows), (a) and (e) go red.
 *   (e) THE DRAW OPS. For every door, item and landing of the set, the art-mode op lands at the game's pixels.
 *   (f) THE SNAP. After the first move the player's sprite is cell-centred again, and `player_pos` is the same with the
 *       landing draw on or off.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { loadPackStack } from '../contentPacks/contentPacks.js';
import { createArtLibrary } from '../artLibrary/artLibrary.js';
import { formatOp } from '../seedlingDemo/seedlingSkinRenderer.js';
import { levelStaticOps, levelWorldFor } from '../seedlingDemo/seedlingLevelBake.js';
import { patchedMapDocument } from '../seedlingDemo/seedlingSetPatches.js';
import { recordingContext } from './drawOpRecorder.js';
import { INPUT_E, INPUT_N, INPUT_S, INPUT_W, createState, deserializeMazeWorld, step } from './mazeRoomEngine.js';
import { drawWorld, plainView } from './mazeRoomRender.js';
import { censusEntityIds, seedlingCensus, seedlingSprites } from './mazeSeedlingSprites.js';
import {
    GAME_TILE, floorCell, isOffGrid, landingDrawAt, landingPlayerDraw, offGridDoorBoxes, offGridLandings,
} from './mazeOffGridDisplay.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const PACKS = pathToFileURL(`${join(ROOT, 'frontend/packs')}/`).href;
const fsJson = async (url) => JSON.parse(readFileSync(fileURLToPath(url), 'utf8'));
const MAP = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const RECORDS = new Map(patchedMapDocument(MAP).levels.map((r) => [r.level, r]));
const RAW = new Map(MAP.levels.map((r) => [r.level, r]));
const RULES = JSON.parse(readFileSync(join(ROOT, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json'), 'utf8'));
const PAYLOADS = Object.entries(RULES.preset_sidecars['1']).filter(([, v]) => v.playable_payload)
    .map(([region, v]) => ({ region, p: v.playable_payload }));
const worldOf = (p) => deserializeMazeWorld(JSON.parse(JSON.stringify(p)));
const ITEMS = RULES.items['1'];
const isEvent = (name) => ITEMS[name]?.event === true;
/** The pickups the half-tile design check counted (its `offgrid2.py` ITEMS): the oracle's own list, not the module's. */
const PICKUP_TAGS = new Set(['chest', 'bosskey', 'seed', 'ghostsword', 'ghostspear', 'firewand', 'darksuit', 'totempart',
    'heartpiece', 'key', 'sword', 'spear', 'wand', 'feather', 'conch', 'shield', 'map', 'bossitem', 'lantern', 'seal', 'sealpiece']);

let art;
beforeAll(async () => {
    art = createArtLibrary(await loadPackStack(['seedling', 'archipelago'], { base: PACKS, readJson: fsJson }));
});

// ── the oracle: the off-grid set by its own route ─────────────────────────
/** The raw door entity an exit's `atlas_exit_id` names (`out_<type>_<x>_<y>`), or null (a pit, an edge). */
function doorOf(level, exit) {
    const m = /^out_([a-z0-9]+)_(-?\d+)_(-?\d+)$/.exec(exit.atlas_exit_id ?? '');
    if (!m) return null;
    return RAW.get(level)?.entities.find((e) => e.type === m[1] && e.x === Number(m[2]) && e.y === Number(m[3])
        && e.attrs?.playerx !== undefined) ?? null;
}
function oracle() {
    const doors = [];
    const landings = [];
    const items = [];
    const onGridLandings = [];
    for (const { region, p } of PAYLOADS) {
        for (const exit of p.exits) {
            const door = doorOf(p.level, exit);
            if (!door) continue;
            if (isOffGrid(door.x, door.y)) doors.push({ region, level: p.level, exit, door });
            const { playerx, playery, to } = door.attrs;
            if (!exit.arrivalTile) continue;
            const row = { region, exit, door, to: Number(to), px: { x: Number(playerx), y: Number(playery) } };
            (isOffGrid(playerx, playery) ? landings : onGridLandings).push(row);
        }
        for (const [cell] of Object.entries(Object.fromEntries((p.items ?? []).map((i) => [`${i.x},${i.y}`, i])))) {
            for (const e of RAW.get(p.level)?.entities ?? []) {
                if (PICKUP_TAGS.has(e.type) && isOffGrid(e.x, e.y) && floorCell(e.x, e.y) === cell) items.push({ region, p, cell, e });
            }
        }
    }
    return { doors, landings, items, onGridLandings };
}
const O = oracle();

// ── what the art mode draws, with the offsets on (the module) or off (the mutant) ──
const ON = {
    doorBoxes: (record) => offGridDoorBoxes(record),
    landingAt: (level, tile) => landingDrawAt(MAP, level, tile),
    census: (world, record) => seedlingCensus(world, record),
};
const OFF = {
    doorBoxes: () => new Map(),
    landingAt: () => null,
    // the census without its off-grid item rows: those items fall back to their floor cell
    census: (world, record) => {
        const c = seedlingCensus(world, record);
        return { ...c, rows: c.rows.filter((r) => !(r.what === 'item' && isOffGrid(r.e.x, r.e.y))) };
    },
};
const centreOf = (op) => ({ x: op.dx + op.pivotX, y: op.dy + op.pivotY });

/** The exit marker's fillRect in a recorded art-mode draw of `world` (32 px cells). */
function exitMarkerRect(world, exitBoxes, cellKey) {
    const ctx = recordingContext();
    const view = plainView({ tilePx: 32 });
    view.seedlingSkin = { layer: { canvas: 'baked' }, markerAlpha: 0.5, sprites: null, exitBoxes };
    drawWorld(ctx, world, view);
    const log = ctx.__log;
    const [cx, cy] = cellKey.split(',').map(Number);
    // the exit fill: a fillRect right after a fillStyle of the exit colour
    const rects = [];
    for (let i = 1; i < log.length; i++) {
        if (log[i].startsWith('fillRect(') && /^fillStyle=/.test(log[i - 1])) rects.push({ style: log[i - 1], op: log[i] });
    }
    return { rects, cellRect: `fillRect(${cx * 32},${cy * 32},32,32)` };
}

/** Every door / item / landing of the set, drawn under `mode`; one line per mismatch (empty = all at the game's px). */
function drawMismatches(mode) {
    const bad = [];
    for (const { region, level, exit, door } of O.doors) {
        const world = worldOf(PAYLOADS.find((x) => x.region === region).p);
        const boxes = mode.doorBoxes(RECORDS.get(level));
        const { rects } = exitMarkerRect(world, boxes, `${exit.x},${exit.y}`);
        const want = `fillRect(${door.x * 2},${door.y * 2},32,32)`;
        if (!rects.some((r) => r.op === want)) bad.push(`door ${region} ${door.type}@${door.x},${door.y}: no ${want}`);
    }
    for (const { region, p, cell, e } of O.items) {
        const world = worldOf(p);
        const census = mode.census(world, RECORDS.get(p.level));
        const { ops } = seedlingSprites(census, art, { mazeWorld: world, view: plainView({ tilePx: 32 }), isEvent });
        const want = { x: e.x + GAME_TILE / 2, y: e.y + GAME_TILE / 2 };
        const hit = ops.find((op) => op.fallback?.rect && floorCell(op.fallback.rect.x, op.fallback.rect.y) === cell
            && op.sheetRef !== undefined && Math.abs(centreOf(op).x - want.x) < 1e-9 && Math.abs(centreOf(op).y - want.y) < 1e-9);
        if (!hit) bad.push(`item ${region} ${e.type}@${e.x},${e.y}: no sprite centred at (${want.x},${want.y})`);
    }
    for (const { region, exit, to, px } of O.landings) {
        const target = PAYLOADS.find((x) => x.p.level === to && x.p.width > exit.arrivalTile.x && x.p.height > exit.arrivalTile.y);
        const world = worldOf(target.p);
        const drawAt = mode.landingAt(to, exit.arrivalTile);
        const view = { ...plainView({ tilePx: 32, playerPos: { ...exit.arrivalTile } }), facing: 'S', ...(drawAt ? { playerDrawAt: drawAt } : {}) };
        const { player } = seedlingSprites({ rows: [], refusals: [] }, art, { mazeWorld: world, view, isEvent });
        const want = { x: px.x + GAME_TILE / 2, y: px.y + GAME_TILE / 2 };
        const got = player?.[0] ? centreOf(player[0]) : null;
        if (!got || got.x !== want.x || got.y !== want.y) bad.push(`landing ${region} → L${to} (${px.x},${px.y}): sprite at ${JSON.stringify(got)}`);
    }
    return bad;
}

describe('(a) the off-grid set, recomputed from the map and the preset', () => {
    it('finds doors, landings and items (each group non-empty; the 2026-12-09 census counted 8 / 10 / 10)', () => {
        expect(O.doors.length).toBeGreaterThan(0);
        expect(O.landings.length).toBeGreaterThan(0);
        expect(O.items.length).toBeGreaterThan(0);
        console.log(`[offgrid] doors ${O.doors.length}, landings ${O.landings.length}, items ${O.items.length}`);
    });

    it('the module\'s door boxes, at the payloads\' exit cells, are exactly the oracle\'s doors', () => {
        const got = new Set();
        for (const { region, p } of PAYLOADS) {
            const boxes = offGridDoorBoxes(RECORDS.get(p.level));
            for (const exit of p.exits) {
                const b = boxes.get(`${exit.x},${exit.y}`);
                if (b) got.add(`${region}|${exit.x},${exit.y}|${b.x},${b.y}`);
            }
        }
        const want = new Set(O.doors.map(({ region, exit, door }) => `${region}|${exit.x},${exit.y}|${door.x},${door.y}`));
        expect([...got].sort()).toEqual([...want].sort());
    });

    it('the module\'s landings are exactly the oracle\'s: an off-grid landing has its spot, an on-grid one has none', () => {
        for (const { to, exit, px } of O.landings) {
            expect(landingDrawAt(MAP, to, exit.arrivalTile), `L${to} ${JSON.stringify(exit.arrivalTile)}`)
                .toEqual({ x: px.x + GAME_TILE / 2, y: px.y + GAME_TILE / 2 });
        }
        for (const { to, exit } of O.onGridLandings) expect(landingDrawAt(MAP, to, exit.arrivalTile)).toBeNull();
        // every off-grid landing the module knows is a landing some exit carries, or an unreached door's
        const used = new Set(O.landings.map(({ to, exit }) => `${to}|${exit.arrivalTile.x},${exit.arrivalTile.y}`));
        for (const key of used) expect(offGridLandings(MAP).has(key)).toBe(true);
    });

    it('one landing tile never has two off-grid spots (the lookup needs no source door)', () => {
        expect(() => offGridLandings(MAP)).not.toThrow();
    });

    it('every off-grid item on a maze item cell has a census row on its own entity (the L115 seed included)', () => {
        for (const { p, cell, e } of O.items) {
            const c = seedlingCensus(worldOf(p), RECORDS.get(p.level));
            const row = c.rows.find((r) => r.what === 'item' && r.id === `${e.type}@${e.x},${e.y}`);
            expect(row?.cells, `${e.type}@${e.x},${e.y}`).toEqual([cell]);
        }
    });
});

describe('(b) the cells play uses are the floor cells, unchanged', () => {
    it('each door\'s exit, each landing\'s arrivalTile and each item sits on floor(px / 16)', () => {
        for (const { exit, door } of O.doors) expect(`${exit.x},${exit.y}`).toBe(floorCell(door.x, door.y));
        for (const { exit, px } of O.landings) expect(`${exit.arrivalTile.x},${exit.arrivalTile.y}`).toBe(floorCell(px.x, px.y));
        for (const { p, cell, e } of O.items) {
            expect(cell).toBe(floorCell(e.x, e.y));
            expect(worldOf(p).items.has(cell)).toBe(true);
        }
    });

    it('the seed row leaves the baked room of its level byte-equal (the bake hid every pickup already)', () => {
        for (const level of new Set(O.items.filter(({ e }) => e.type === 'seed').map(({ p }) => p.level))) {
            const p = PAYLOADS.find((x) => x.p.level === level).p;
            const c = seedlingCensus(worldOf(p), RECORDS.get(level));
            const { record, world } = levelWorldFor(MAP, level);
            const now = levelStaticOps(world, art, { level, record, excluded: censusEntityIds(c) }).map(formatOp);
            const before = levelStaticOps(world, art, {
                level, record, excluded: new Set([...censusEntityIds(c)].filter((id) => !id.startsWith('seed@'))),
            }).map(formatOp);
            expect(now).toEqual(before);
        }
    });
});

describe('(e) the art-mode draw ops land at the game\'s pixels, and (c) the mutant kills them', () => {
    it('with the offsets on: every door marker, item sprite and landing sprite is at the game\'s spot', () => {
        expect(drawMismatches(ON)).toEqual([]);
    });

    it('MUTANT, offsets off: every one of them is drawn on its cell instead (the pin is red)', () => {
        const bad = drawMismatches(OFF);
        expect(bad.length).toBe(O.doors.length + O.items.length + O.landings.length);
    });

    it('an exit with no off-grid door keeps its cell rectangle (the marker mode and on-grid doors are unchanged)', () => {
        const { region, level, exit } = O.doors[0];
        const world = worldOf(PAYLOADS.find((x) => x.region === region).p);
        const boxes = offGridDoorBoxes(RECORDS.get(level));
        const other = [...world.exits.values()].find((e) => !boxes.has(`${e.x},${e.y}`));
        expect(other).toBeTruthy();
        const { rects, cellRect } = exitMarkerRect(world, boxes, `${other.x},${other.y}`);
        expect(rects.some((r) => r.op === cellRect)).toBe(true);
        // and the off-grid one's cell rectangle is gone
        const off = exitMarkerRect(world, boxes, `${exit.x},${exit.y}`);
        expect(off.rects.some((r) => r.op === off.cellRect)).toBe(false);
    });
});

describe('(f) the landing sprite snaps on the first move; player_pos never sees the draw', () => {
    const DIRS = [INPUT_N, INPUT_E, INPUT_S, INPUT_W];
    const moveOff = (world, state) => {
        for (const d of DIRS) {
            const next = step(world, state, d);
            if (next && (next.player_pos.x !== state.player_pos.x || next.player_pos.y !== state.player_pos.y)) return next;
        }
        return null;
    };

    it('every landing: drawn at the game\'s spot, then cell-centred after a move, and the same positions with it off', () => {
        let moved = 0;
        for (const { exit, to, px } of O.landings) {
            const target = PAYLOADS.find((x) => x.p.level === to && x.p.width > exit.arrivalTile.x && x.p.height > exit.arrivalTile.y);
            const world = worldOf(target.p);
            const s0 = createState(world);
            s0.player_pos = { ...exit.arrivalTile };
            const before = JSON.stringify(s0);
            const first = landingPlayerDraw({ state: s0, cell: { ...exit.arrivalTile } }, s0, MAP, to);
            expect(first.drawAt).toEqual({ x: px.x + GAME_TILE / 2, y: px.y + GAME_TILE / 2 });
            expect(JSON.stringify(s0)).toBe(before);
            const s1 = moveOff(world, s0);
            if (!s1) continue;
            moved += 1;
            const after = landingPlayerDraw(first.landing, s1, MAP, to);
            expect(after).toEqual({ landing: null, drawAt: null });
            const view = { ...plainView({ tilePx: 32, playerPos: s1.player_pos }), facing: 'S' };
            const { player } = seedlingSprites({ rows: [], refusals: [] }, art, { mazeWorld: world, view, isEvent });
            expect(centreOf(player[0])).toEqual({ x: s1.player_pos.x * 16 + 8, y: s1.player_pos.y * 16 + 8 });
            // a visualizer move IN the same state object ends it too, and back on the cell it stays ended
            const inPlace = { ...first.landing };
            const moving = landingPlayerDraw(inPlace, { ...s0, player_pos: s1.player_pos }, MAP, to);
            expect(moving.landing).toBeNull();
            // the positions with the draw off are the same positions
            const off = createState(world);
            off.player_pos = { ...exit.arrivalTile };
            expect(moveOff(world, off).player_pos).toEqual(s1.player_pos);
        }
        expect(moved).toBeGreaterThan(0);
    });

    it('Reset Player (a fresh state on the same cell) ends the landing draw', () => {
        const { exit, to } = O.landings[0];
        const target = PAYLOADS.find((x) => x.p.level === to && x.p.width > exit.arrivalTile.x && x.p.height > exit.arrivalTile.y);
        const world = worldOf(target.p);
        const s0 = createState(world);
        s0.player_pos = { ...exit.arrivalTile };
        const fresh = createState(world);
        fresh.player_pos = { ...exit.arrivalTile };
        expect(landingPlayerDraw({ state: s0, cell: { ...exit.arrivalTile } }, fresh, MAP, to)).toEqual({ landing: null, drawAt: null });
    });
});

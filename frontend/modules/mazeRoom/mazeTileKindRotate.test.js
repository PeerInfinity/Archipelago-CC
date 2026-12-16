/**
 * ⛓⛓ CONTENT SETS LEDGE-1 — **A ONE-WAY TILE KIND TURNS PER PLACEMENT** (`rotate`; ⚖ the maintainer 2026-12-01: Q1 "A per-spot
 * pick", Q2 "Keep its direction", Q3 "Launch LEDGE-1"; ⚖ planner: `rotate: "quarter" | "half"` over the base `dirs`).
 *
 * The pins, each red under the mutation named on it:
 *   1. the turnings of a `dirs` set (`packStructure.dirsTurnings` / `mazeTileKinds.kindRotations`), deduped;
 *   2. the pick: a cell the base cannot take is taken by a turn (mutant: the turn loop removed); the first turn is the
 *      hash's HIGH bits (mutant: `% n`); deterministic; all four turns over a fixture room; laws (a)–(d) still hold;
 *      a kind without `rotate` places exactly as GEN-4's;
 *   3. the round trip: a turned room serializes, loads with 0 errors, and re-serializes byte-equal;
 *   4. drift: a turned placement is not drift, a wrong dir still is (mutant: drift against the base only);
 *   5. the editor: re-place and paste keep the turn, a dirs that is no allowed turn is refused, undo/redo keep it
 *      (mutant: the "already holds" check against the base);
 *   6. the art: turn 0 is op-identical, turns 1–3 rotate by the ANGLE (a `half` kind's [N] is 180°, never 90°).
 *
 * The packs are the test-only fixture `tilt` (`packStructure/fixtures/packs/tilt`, never shipped), so GEN-4's `slope`
 * rows do not move.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { dirsTurnings, turnDirs } from '../packStructure/packStructure.js';
import { createStructure } from '../packStructure/packStructure.js';
import { createPackConcepts } from '../packConcepts/packConcepts.js';
import { loadPackStack } from '../contentPacks/contentPacks.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { createEditSession, group } from '../procgenCore/editCore.js';
import { recordingContext } from './drawOpRecorder.js';
import { deserializeMazeWorld, extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { createMazeEditAdapter, mazeWriteOps, readMazeCell } from './mazeEditAdapter.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { drawMazeTile, resetMazeTilePlaceholderLogForTests } from './mazeTileArt.js';
import { drawMazeTileKinds, placedTurn } from './mazeTileKindOverlay.js';
import {
    TILE_KIND_REFUSALS, deserializeMazeWorldWithKinds, kindRotations, kindTurningOf, placedTileKindDrift, tileKindDirsAt,
} from './mazeTileKinds.js';
import {
    TILE_KIND_LAW, TILE_KIND_PLAN_FIELD, firstTurnIndex, generatedTileKinds, placeTileKinds, placedTurnings,
    tileKindLawBase, tileKindLawRefusal, tileKindsSerializer,
} from './mazeTileKindsGen.js';
import { hash32, hashIndex } from './mazeThings.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FIXTURES = new URL('../packStructure/fixtures/packs/', import.meta.url).href;
const LEDGE = 'tilt:terrain/ledge';
const CHUTE = 'tilt:terrain/chute';
const TILT_LEDGE = { kind: LEDGE, pass: 'one-way', dirs: ['S'], rotate: 'quarter' };
const FIXED = { kind: LEDGE, pass: 'one-way', dirs: ['S'] };
/** The declared table as `tileKindKeys` builds it (an art key, so the overlay's 'art' step is reachable). */
const DECLARED = Object.freeze({
    [LEDGE]: { artKey: 'tilt-ledge', base: 'marker', pack: 'tilt', pass: 'one-way', dirs: ['S'], rotate: 'quarter' },
    [CHUTE]: { artKey: 'tilt-chute', base: 'marker', pack: 'tilt', pass: 'one-way', dirs: ['S'], rotate: 'half' },
});

async function tiltSet() {
    const io = nodePackIo({ base: FIXTURES });
    const stack = await loadPackStack(['tilt'], { ...io, only: ['concepts'] });
    const structure = createStructure(await loadPackStack(['tilt'], { ...io, only: ['structure'] }));
    return { ids: ['tilt'], concepts: createPackConcepts(stack), structure, structureIds: ['tilt'] };
}

/**
 * THE NOOK (a fixture, 3×2): the entrance (0,1), a linked exit (2,1) (an arrival tile), the corridor cell (1,1), and a
 * dead-end nook (1,0) above it.
 *
 *     y0:  # . #
 *     y1:  E . X
 *
 * A ledge entered moving S on the nook has no way in (it is the top row): (a) refuses it. Entered moving N (turn 2) it
 * is entered from the corridor and holds the law. The corridor cell refuses every turn (it cuts a way off, or makes the
 * pair one-way). So a fixed-S kind places nothing here and a `quarter` kind places exactly one ledge, [N], on the nook.
 */
const NOOK = () => ({
    width: 3,
    height: 2,
    tiles: [1, 0, 1, 0, 0, 0],
    entrance: { x: 0, y: 1 },
    exits: [{ exit_id: 'east', x: 2, y: 1, side: 'E', exitName: 'east', targetRegion: 'elsewhere', targetExitId: 'nook', isBackExit: true, isTeleporter: false }],
    obstacles: [],
    items: [],
    obstacleLib: {},
    itemLib: {},
});

/** THE HALL (a fixture, 9×9 open floor): the entrance on the west wall, a linked exit on the east. Room for every turn. */
const HALL = () => ({
    width: 9,
    height: 9,
    tiles: new Array(81).fill(0),
    entrance: { x: 0, y: 4 },
    exits: [{ exit_id: 'east', x: 8, y: 4, side: 'E', exitName: 'east', targetRegion: 'elsewhere', targetExitId: 'hall', isBackExit: true, isTeleporter: false }],
    obstacles: [],
    items: [],
    obstacleLib: {},
    itemLib: {},
});

const plan = (kinds, seedKey, numbers = { percent: 100, cap: 8, min: 1 }) => ({ seedKey, kinds, numbers });
const rulesOf = (w, id) => ({ ...extractPathsAndObstacles(w, { regionId: id }), region_id: id });
/** Place `kinds` on a fresh `make()` world through the registry's serializer wrapper; the payload. */
function placed(make, id, kinds, seedKey, numbers) {
    const w = deserializeMazeWorld(make());
    const rules = rulesOf(w, id);
    w[TILE_KIND_PLAN_FIELD] = plan(kinds, seedKey, numbers);
    return tileKindsSerializer((world, r) => serializeMazeWorld(world, r))(w, rules);
}

afterEach(() => resetMazeTilePlaceholderLogForTests());

describe('1. the turnings of a dirs set', () => {
    it.each([
        // base, rotate, the distinct sets in turn order (each with its quarter-turn count)
        [['S'], 'quarter', [[['S'], 0], [['W'], 1], [['N'], 2], [['E'], 3]]],
        [['S'], 'half', [[['S'], 0], [['N'], 2]]],
        [['S', 'E'], 'quarter', [[['S', 'E'], 0], [['S', 'W'], 1], [['N', 'W'], 2], [['N', 'E'], 3]]],
        [['S', 'E'], 'half', [[['S', 'E'], 0], [['N', 'W'], 2]]],
        // a channel: turns 2 and 3 repeat 0 and 1, and are dropped
        [['N', 'S'], 'quarter', [[['N', 'S'], 0], [['E', 'W'], 1]]],
        [['N', 'S'], 'half', [[['N', 'S'], 0]]],
        [['N', 'S', 'E'], 'half', [[['N', 'S', 'E'], 0], [['N', 'S', 'W'], 2]]],
        [['S'], undefined, [[['S'], 0]]],
    ])('%j turned %s', (dirs, rotate, want) => {
        expect(dirsTurnings(dirs, rotate).map((r) => [r.dirs, r.turn])).toEqual(want);
    });

    it('a turn is clockwise (S → W → N → E), in the engine\'s order, and four turns are none', () => {
        expect([0, 1, 2, 3, 4].map((k) => turnDirs(['S'], k))).toEqual([['S'], ['W'], ['N'], ['E'], ['S']]);
        expect(turnDirs(['E', 'S'], 0)).toEqual(['S', 'E']);
    });

    it('kindRotations is the declared kind\'s turnings; any other pass has none; kindTurningOf finds by set', () => {
        expect(kindRotations(DECLARED[LEDGE]).map((r) => r.dirs)).toEqual([['S'], ['W'], ['N'], ['E']]);
        expect(kindRotations(FIXED)).toEqual([{ dirs: ['S'], turn: 0 }]);
        expect(kindRotations({ pass: 'blocked' })).toEqual([]);
        expect(kindTurningOf(DECLARED[CHUTE], ['N'])).toEqual({ dirs: ['N'], turn: 2 });
        expect(kindTurningOf(DECLARED[CHUTE], ['W'])).toBeNull();
        expect(kindTurningOf(FIXED, ['S'])).toEqual({ dirs: ['S'], turn: 0 });
    });

    it('the fixture: the generator offers the ledge with its rotate; the chute (no generate) is the editor\'s only', async () => {
        expect(generatedTileKinds(await tiltSet())).toEqual([TILT_LEDGE]);
    });
});

describe('2. the pick', () => {
    it('⛓ a cell the base cannot take is taken by a turn (MUTANT: the turn loop removed → nothing placed)', () => {
        const w = deserializeMazeWorld(NOOK());
        const base = tileKindLawBase(w, 'nook', ['one-way']);
        expect(tileKindLawRefusal(w, 1, 0, FIXED, 'nook', base)).toBe(TILE_KIND_LAW.cutsOffFloor);

        const one = { percent: 0, cap: 1, min: 1 };
        expect(placed(NOOK, 'nook', [FIXED], 7, one).tileKinds).toBeUndefined();
        const out = placed(NOOK, 'nook', [TILT_LEDGE], 7, one);
        expect(out.tileKinds).toEqual([{ x: 1, y: 0, kind: LEDGE, pass: 'one-way', dirs: ['N'] }]);
        expect(out.entry_gates.filter((g) => g.x === 1 && g.y === 0).map((g) => g.dir).sort()).toEqual(['E', 'S', 'W']);
    });

    it('⛓ the first turn is `hashIndex` (⛓ KPICK-1: the finalised hash\'s high bits), never `% n` (MUTANT: `% n` → red)', () => {
        const keys = [];
        for (let x = 0; x < 16; x++) keys.push(['7:hall', 0, x, 3]);
        const hi = keys.map(([s, i, x, y]) => firstTurnIndex(s, i, x, y, 4));
        expect(hi).toEqual(keys.map(([s, i, x, y]) => hashIndex(`${s}:${i}:${x},${y}:turn`, 4)));
        // the low bits are structured along a row; the high bits are not the same sequence
        expect(hi).not.toEqual(keys.map(([s, i, x, y]) => hash32(`${s}:${i}:${x},${y}:turn`) % 4));
        // and spread evenly: over 4,096 keys every bucket is within 10% of a quarter
        const buckets = [0, 0, 0, 0];
        for (let i = 0; i < 8; i++) for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) buckets[firstTurnIndex('s', i, x, y, 4)]++;
        for (const b of buckets) expect(Math.abs(b - 1024)).toBeLessThan(103);
    });

    it('deterministic, and all four turns appear over the hall', () => {
        const seen = { N: 0, S: 0, E: 0, W: 0 };
        for (let seedKey = 1; seedKey <= 12; seedKey++) {
            const a = placed(HALL, 'hall', [TILT_LEDGE], seedKey);
            expect(JSON.stringify(placed(HALL, 'hall', [TILT_LEDGE], seedKey))).toBe(JSON.stringify(a));
            for (const k of a.tileKinds) seen[k.dirs.join()]++;
        }
        for (const d of ['N', 'S', 'E', 'W']) expect(seen[d], JSON.stringify(seen)).toBeGreaterThan(0);
    });

    it('laws (a)–(d) still hold: the turned room\'s reach, walk, rules and every arrival\'s rules are the room\'s before', () => {
        const rooms = [[HALL, 'hall'], [NOOK, 'nook']];
        const sidecar = (rel, region) => {
            const doc = JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
            for (const regs of Object.values(doc.preset_sidecars)) if (regs[region]) return () => regs[region].playable_payload;
            throw new Error(`${rel}: no ${region}`);
        };
        rooms.push([sidecar('frontend/presets/procgen_topdown/AP_4/AP_4_rules.json', 'Region 3'), 'Region 3']);
        let turned = 0;
        for (const [make, id] of rooms) {
            for (const seedKey of [1, 2, 3]) {
                const out = placed(make, id, [TILT_LEDGE], seedKey);
                const before = tileKindLawBase(deserializeMazeWorld(make()), id, ['one-way']);
                const after = tileKindLawBase(deserializeMazeWorldWithKinds(out), id, ['one-way']);
                expect([...after.reach].sort(), `${id} ${seedKey} (a)`).toEqual([...before.reach].sort());
                expect(after.walk, `${id} ${seedKey} (c)`).toEqual(before.walk);
                expect(after.rules, `${id} ${seedKey} (b)`).toEqual(before.rules);
                expect(after.arrivals, `${id} ${seedKey} (d)`).toEqual(before.arrivals);
                turned += (out.tileKinds ?? []).filter((k) => k.dirs.join() !== 'S').length;
            }
        }
        expect(turned).toBeGreaterThan(0); // not vacuous
    });

    it('a kind without rotate places exactly as GEN-4 did: one turning, the kind itself, and no turn hash', () => {
        expect(placedTurnings(FIXED)).toEqual([FIXED]);
        expect(placedTurnings(FIXED)[0]).toBe(FIXED);
        for (let seedKey = 1; seedKey <= 4; seedKey++) {
            const out = placed(HALL, 'hall', [FIXED], seedKey);
            expect(out.tileKinds.every((k) => k.dirs.join() === 'S')).toBe(true);
        }
    });
});

describe('3. the round trip', () => {
    it('a turned room → serialize → load (0 errors) → the same baked dirs, and a re-serialize byte-equal', () => {
        const out = placed(HALL, 'hall', [TILT_LEDGE], 3);
        expect(new Set(out.tileKinds.map((k) => k.dirs.join())).size).toBeGreaterThan(1);
        const back = deserializeMazeWorldWithKinds(out); // throws by name on any load error
        for (const k of out.tileKinds) expect(tileKindDirsAt(back, k.x, k.y)).toEqual(k.dirs);
        const again = serializeMazeWorld(back, rulesOf(deserializeMazeWorld(HALL()), 'hall'));
        expect(JSON.stringify(again.tileKinds)).toBe(JSON.stringify(out.tileKinds));
        expect(JSON.stringify(again.entry_gates)).toBe(JSON.stringify(out.entry_gates));
    });
});

describe('4. drift', () => {
    it('no flag on a turned placement; a flag on a dir the kind does not allow (MUTANT: drift against the base → red)', () => {
        const out = placed(HALL, 'hall', [TILT_LEDGE], 3);
        const w = deserializeMazeWorldWithKinds(out);
        expect(placedTileKindDrift(w, DECLARED)).toEqual([]);
        // the same world read against a pack whose ledge has no rotate: every turned cell is drift, by name
        const fixed = { ...DECLARED, [LEDGE]: { ...DECLARED[LEDGE], rotate: undefined } };
        const turned = out.tileKinds.filter((k) => k.dirs.join() !== 'S');
        expect(placedTileKindDrift(w, fixed).map((d) => [d.x, d.y, d.reason])).toEqual(turned.map((k) => [k.x, k.y, 'tile-kind-pass-drift']));
        // a half-turn kind placed at a quarter turn is drift too
        const chute = deserializeMazeWorldWithKinds({ ...out, tileKinds: out.tileKinds.map((k) => ({ ...k, kind: CHUTE })) });
        const wrong = out.tileKinds.filter((k) => !['S', 'N'].includes(k.dirs.join()));
        expect(wrong.length).toBeGreaterThan(0);
        expect(placedTileKindDrift(chute, DECLARED).map((d) => [d.x, d.y])).toEqual(wrong.map((k) => [k.x, k.y]));
    });
});

describe('5. the editor keeps the turn (⚖ Q2)', () => {
    const turnedWorld = () => {
        const w = deserializeMazeWorld(HALL());
        expect(applyEditOp(w, { op: 'setTileKind', x: 4, y: 2, kind: LEDGE, dirs: ['W'] }, { tileKinds: DECLARED }).ok).toBe(true);
        return w;
    };

    it('an op\'s dirs places that turn; the resolved op carries it; a dirs no turn gives is refused by name', () => {
        const w = deserializeMazeWorld(HALL());
        const res = applyEditOp(w, { op: 'setTileKind', x: 4, y: 2, kind: LEDGE, dirs: ['W'] }, { tileKinds: DECLARED });
        expect(res.op).toEqual({ op: 'setTileKind', x: 4, y: 2, kind: LEDGE, dirs: ['W'] });
        expect(tileKindDirsAt(w, 4, 2)).toEqual(['W']);
        const bad = applyEditOp(w, { op: 'setTileKind', x: 5, y: 2, kind: CHUTE, dirs: ['W'] }, { tileKinds: DECLARED });
        expect(bad).toMatchObject({ ok: false, reason: 'dirs-not-a-turn' });
        expect(bad.description).toBe(TILE_KIND_REFUSALS.dirsNotATurn(CHUTE, ['W'], [['S'], ['N']]));
        // the base turn needs no dirs on the op (every op before LEDGE-1 is unchanged)
        expect(applyEditOp(w, { op: 'setTileKind', x: 5, y: 2, kind: CHUTE }, { tileKinds: DECLARED }).op)
            .toEqual({ op: 'setTileKind', x: 5, y: 2, kind: CHUTE });
    });

    it('re-placing the kind on a turned cell keeps the turn (MUTANT: "already holds" against the base → re-lowered S)', () => {
        const w = turnedWorld();
        const res = applyEditOp(w, { op: 'setTileKind', x: 4, y: 2, kind: LEDGE }, { tileKinds: DECLARED });
        expect(res.ok).toBe(true);
        expect(res.description).toMatch(/already holds/);
        expect(res.op.dirs).toEqual(['W']);
        expect(tileKindDirsAt(w, 4, 2)).toEqual(['W']);
    });

    it('copy → paste keeps the turn; without the declared kinds the descriptor is today\'s', () => {
        const w = turnedWorld();
        expect(readMazeCell(w, 4, 2)).toEqual({ tile: 'floor', entity: { tileKind: LEDGE } });
        const desc = readMazeCell(w, 4, 2, { tileKinds: DECLARED });
        expect(desc).toEqual({ tile: 'floor', entity: { tileKind: LEDGE, tileKindDirs: ['W'] } });
        const ops = mazeWriteOps(desc, 2, 6);
        expect(ops).toContainEqual({ op: 'setTileKind', x: 2, y: 6, kind: LEDGE, dirs: ['W'] });
        for (const op of ops) expect(applyEditOp(w, op, { tileKinds: DECLARED }).ok, JSON.stringify(op)).toBe(true);
        expect(tileKindDirsAt(w, 2, 6)).toEqual(['W']);
        // a base-turn cell's descriptor carries no dirs
        applyEditOp(w, { op: 'setTileKind', x: 6, y: 6, kind: LEDGE }, { tileKinds: DECLARED });
        expect(readMazeCell(w, 6, 6, { tileKinds: DECLARED }).entity).toEqual({ tileKind: LEDGE });
    });

    it('undo and redo of a kept-direction re-place, and of a turned paste, restore the same dirs (the adapter\'s session)', () => {
        const adapter = createMazeEditAdapter({ tileKinds: () => DECLARED });
        const s = createEditSession(adapter, turnedWorld());
        // the re-place keeps the turn, so it changes nothing and records no op
        expect(s.apply({ op: 'setTileKind', x: 4, y: 2, kind: LEDGE })).toMatchObject({ ok: true });
        expect(tileKindDirsAt(s.record(), 4, 2)).toEqual(['W']);
        expect(s.ops()).toHaveLength(0);
        expect(s.apply({ op: 'clearEntity', x: 4, y: 2 })).toMatchObject({ ok: true });
        expect(s.undo()).toBe(true);
        expect(tileKindDirsAt(s.record(), 4, 2)).toEqual(['W']);
        expect(s.redo()).toBe(true);
        expect(s.record().tileKinds?.has('4,2') ?? false).toBe(false);
        expect(s.undo()).toBe(true);
        expect(tileKindDirsAt(s.record(), 4, 2)).toEqual(['W']);
        // a paste through the adapter's own readCell / writeOps
        const ops = adapter.writeOps(adapter.readCell(s.record(), 4, 2), 1, 1);
        const pasted = s.apply(group('paste', ops));
        expect(pasted, JSON.stringify(pasted)).toMatchObject({ ok: true });
        expect(tileKindDirsAt(s.record(), 1, 1)).toEqual(['W']);
        expect(s.undo()).toBe(true);
        expect(s.record().tileKinds?.has('1,1') ?? false).toBe(false);
        expect(s.redo()).toBe(true);
        expect(tileKindDirsAt(s.record(), 1, 1)).toEqual(['W']);
    });
});

describe('6. the art turns by the angle', () => {
    const SHEET = { id: 'sheet' };
    const TILE_ART = {
        art: {
            has: (k) => k === 'tilt-ledge' || k === 'tilt-chute',
            frameRect: () => ({ sheetRef: 'tilt.png', sx: 0, sy: 0, sw: 16, sh: 16 }),
            packOf: () => 'tilt',
        },
        images: new Map([['tilt.png', SHEET]]),
    };
    const log = (fn) => {
        const ctx = recordingContext();
        fn(ctx);
        return ctx.__log;
    };
    const view = { tilePx: 16, fogEnabled: false, playerPos: null, tileArt: TILE_ART, tileKinds: DECLARED };

    it('turn 0 adds no op: the draw is today\'s single drawImage', () => {
        const unturned = log((ctx) => drawMazeTile(ctx, TILE_ART, LEDGE, 32, 16, 16, { artKey: 'tilt-ledge', base: 'marker' }));
        expect(log((ctx) => drawMazeTile(ctx, TILE_ART, LEDGE, 32, 16, 16, { artKey: 'tilt-ledge', base: 'marker', turn: 0 }))).toEqual(unturned);
        expect(unturned).toEqual([`drawImage(${JSON.stringify(SHEET)},0,0,16,16,32,16,16,16)`]);
    });

    it.each([1, 2, 3])('turn %i draws inside save / translate(centre) / rotate(k·π/2) / restore', (k) => {
        expect(log((ctx) => drawMazeTile(ctx, TILE_ART, LEDGE, 32, 16, 16, { artKey: 'tilt-ledge', turn: k }))).toEqual([
            'save()', 'translate(40,24)', `rotate(${(k * Math.PI) / 2})`,
            `drawImage(${JSON.stringify(SHEET)},0,0,16,16,-8,-8,16,16)`, 'restore()',
        ]);
    });

    it('a base or placeholder draw is never turned', () => {
        const plain = log((ctx) => drawMazeTile(ctx, null, LEDGE, 0, 0, 16, { base: 'marker' }));
        expect(log((ctx) => drawMazeTile(ctx, null, LEDGE, 0, 0, 16, { base: 'marker', turn: 1 }))).toEqual(plain);
    });

    it('the overlay turns each cell by its baked turn\'s ANGLE (a half kind\'s [N] is 2, MUTANT: the index → 1)', () => {
        expect(placedTurn(DECLARED, LEDGE, ['W'])).toBe(1);
        expect(placedTurn(DECLARED, LEDGE, ['E'])).toBe(3);
        expect(placedTurn(DECLARED, CHUTE, ['N'])).toBe(2);
        expect(placedTurn(DECLARED, CHUTE, ['W'])).toBe(0); // no allowed turn (drift): drawn unturned
        expect(placedTurn(DECLARED, LEDGE, null)).toBe(0);
        expect(placedTurn({}, LEDGE, ['W'])).toBe(0);

        const w = deserializeMazeWorld(HALL());
        for (const [x, kind, dirs] of [[1, LEDGE, ['S']], [3, LEDGE, ['W']], [5, CHUTE, ['N']]]) {
            expect(applyEditOp(w, { op: 'setTileKind', x, y: 1, kind, dirs }, { tileKinds: DECLARED }).ok).toBe(true);
        }
        const ops = log((ctx) => drawMazeTileKinds(ctx, w, view));
        expect(ops.filter((o) => o.startsWith('rotate('))).toEqual([`rotate(${Math.PI / 2})`, `rotate(${Math.PI})`]);
        // the S cell is one bare drawImage at its own corner, as before LEDGE-1
        expect(ops[0]).toBe(`drawImage(${JSON.stringify(SHEET)},0,0,16,16,16,16,16,16)`);
    });
});

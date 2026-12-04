/**
 * ⚖ seedling-js-hud-fixed (user, 2026-11-30, verbatim): "In Seedling, in JS mode, when the camera is set to "room",
 * I don't want the health meter to move along with the player. I want it to stay in the top right of the canvas."
 *
 * `Game.drawHealth` (`Game.as:1537-1546`) draws heart i at
 * `(FP.screen.width − sprHealth.width − (i % 2)·(sprHealth.width − 1), int(i / 2)·(sprHealth.height − 1))` in SCREEN
 * space: 12 px hearts, two columns, one pixel of overlap. In room mode the canvas IS the room, so the screen whose
 * top right the hearts hug is the one at `{ x: room.width − 160, y: 0 }` (`screenOps`' `hudTo`), wherever the model's
 * camera is. Every other overlay (the talk bars, the inventory, the covers) keeps the model's camera rect (⚖ the
 * user, 2026-10-21), and follow mode is unchanged. Both are pinned against `fixtures/seedling-js-hud-fixed-base-overlays.json`,
 * the overlays' formatted ops taken from the base module (`screenOps` before this slice) for three rooms × four cameras.
 *
 * The rows:
 *   1. room mode: the hearts' ops are the SAME for every camera, at `drawHealth`'s offsets from the canvas's top
 *      right (a room ≥ 160 px), or flush to it at the overlays' own scale (a narrower room);
 *   2. a MUTANT that draws the hearts in world space (on the camera's screen — the base behaviour) goes red on row 1;
 *   3. follow mode is the base's ops, line for line; room mode's other overlays are the base's too.
 *
 * ⚖ seedling-js-larger-hearts (user, 2026-12-03, option D, verbatim): "36 px, at the canvas's top-right corner, exactly
 * as Flash and the follow camera show them. In letterboxed rooms (36 of 116) they sit in the black margin, off the
 * map". Row 1's expectation is now ON THE CANVAS (`paintOps`' own mapping, `viewFit`): heart i at `drawHealth`'s
 * offsets × 3 (`Main.as:54` `FP.screen.scale = 3`) from the canvas's (480, 0), 36 px, at every room scale. New rows pin
 * the size at 0.5× and 1×, the cull exemption (with a mutant that draws zero hearts) and follow == room on the canvas.
 */
import { describe, expect, it, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPackStack } from '../contentPacks/contentPacks.js';
import { createArtLibrary } from '../artLibrary/artLibrary.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { loadAtlas } from './levelSource.js';
import { cameraView, paintOps, viewFit } from './seedlingSkinRenderer.js';
import { KEYS, effectSkinView, formatEffectOp, holdEffectSkin, holdOwed, hudRect, overlayRect, screenOps, stepEffectSkin } from './seedlingEffectSkin.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const PACKS = pathToFileURL(`${join(ROOT, 'frontend/packs')}/`).href;
const fsJson = async (url) => JSON.parse(readFileSync(fileURLToPath(url), 'utf8'));
const MAP = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const GAME = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/games/seedling.json'), 'utf8'));
const BASE = JSON.parse(readFileSync(join(HERE, 'fixtures/seedling-js-hud-fixed-base-overlays.json'), 'utf8'));
const AS3 = readFileSync(join(ROOT, 'vendor/seedling/src/Game.as'), 'utf8');
const ATLAS = loadAtlas();
const HEART = 12;
/** `Main.as:54` `FP.screen.scale = 3`: the original's heart on its 480 px page. */
const ORIGINAL = 3;
const CANVAS = Object.freeze({ width: 480, height: 480 });

let art;
beforeAll(async () => {
    art = createArtLibrary(await loadPackStack(['seedling', 'archipelago'], { base: PACKS, readJson: fsJson }));
});

/** A booted room three ticks in, with a typed-out talk page (so the overlays before the hearts are present). */
function roomWithTalk(level, [x, y]) {
    const rt = createJsRuntime({ onStateChanged: () => {}, log: () => {} });
    rt.game.configure(JSON.stringify({ classes: GAME.classes, state_properties: GAME.state_properties }));
    rt.setVanilla(MAP);
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
    let skin = null;
    for (let i = 0; i < 3; i += 1) {
        rt.tick(new Set());
        const v = effectSkinView(rt.run, { record: ATLAS.levels[rt.run.level] ?? null });
        skin = stepEffectSkin(skin, v, rt.ticks);
        while (holdOwed(skin)) skin = holdEffectSkin(skin, v);
    }
    const text = 'Hi.';
    const view = { ...effectSkinView(rt.run, { record: ATLAS.levels[rt.run.level] ?? null }), dialogue: { text, currentCharacter: text.length + 1 } };
    return { view, skin, room: view.room };
}

const ROOMS = [[10, [48, 48]], [16, [64, 64]], [40, [64, 64]]];
const isHeart = (op) => op.key === KEYS.heart || /Health/.test(formatEffectOp(op));
const hearts = (ops) => ops.filter(isHeart);
/** A sprite's drawn box (it scales about its pivot, as `paintOps` draws it). */
function box(op) {
    if (!op.sheetRef) return { x: op.rect.x, y: op.rect.y, w: op.rect.w, h: op.rect.h };
    const sx = op.scaleX ?? 1;
    const sy = op.scaleY ?? 1;
    return { x: op.dx + op.pivotX - op.pivotX * sx, y: op.dy + op.pivotY - op.pivotY * sy, w: op.sw * sx, h: op.sh * sy };
}

/** An op's drawn box on the canvas, through `paintOps`' own mapping (`viewFit`, whole-pixel rounding). */
function onCanvas(op, view, canvas = CANVAS) {
    const { scale, offX, offY } = viewFit(view, canvas);
    const X = (x) => offX + Math.round((x - view.x) * scale);
    const Y = (y) => offY + Math.round((y - view.y) * scale);
    const b = box(op);
    return { x: X(b.x), y: Y(b.y), w: X(b.x + b.w) - X(b.x), h: Y(b.y + b.h) - Y(b.y) };
}
/** `drawHealth`'s heart i on the original's 480 px page: (480 − (12 + (i % 2)·11)·3, int(i/2)·11·3), 36 px. */
const originalHeart = (i, canvas = CANVAS) => ({ x: canvas.width - (HEART + (i % 2) * (HEART - 1)) * ORIGINAL,
    y: Math.trunc(i / 2) * (HEART - 1) * ORIGINAL, w: HEART * ORIGINAL, h: HEART * ORIGINAL });
const roomView = (room) => ({ x: 0, y: 0, w: room.width, h: room.height });

/** The cameras a room can show: the boot's, the corners and a sweep through the middle. */
function camsFor(room, boot) {
    const span = (size) => [-Math.max(160 - size, 0) / 2, Math.max(size - 160, 0)];
    const [x0, x1] = span(room.width);
    const [y0, y1] = span(room.height);
    const cams = [boot, { x: x0, y: y0 }, { x: x1, y: y1 }, { x: x1, y: y0 }, { x: x0, y: y1 }];
    for (let s = 1; s < 8; s += 1) cams.push({ x: Math.round(x0 + ((x1 - x0) * s) / 8), y: Math.round(y0 + ((y1 - y0) * (8 - s)) / 8) });
    return cams;
}

/** Row 1's check, over any `draw(view, skin, cam, room)`: the violations (empty = the meter is pinned). */
function pinnedViolations(draw, rooms = ROOMS) {
    const bad = [];
    for (const [level, at] of rooms) {
        const { view, skin, room } = roomWithTalk(level, at);
        const n = skin.hearts.hitsMax;
        let first = null;
        for (const cam of camsFor(room, skin.cam)) {
            const hs = hearts(draw(view, skin, cam, room));
            if (hs.length !== n) { bad.push(`L${level} cam ${cam.x},${cam.y}: ${hs.length} hearts, want ${n}`); continue; }
            const lines = hs.map(formatEffectOp);
            if (first === null) first = lines;
            else if (lines.join('\n') !== first.join('\n')) bad.push(`L${level} cam ${cam.x},${cam.y}: the hearts MOVED (${lines[0]} vs ${first[0]})`);
            // ⚖ option D: `drawHealth`'s offsets × 3 from the CANVAS's top right, 36 px, painted with the whole room as the view
            hs.forEach((op, i) => {
                const got = onCanvas(op, roomView(room));
                const want = originalHeart(i);
                if (JSON.stringify(got) !== JSON.stringify(want)) {
                    bad.push(`L${level} cam ${cam.x},${cam.y} heart ${i}: on the canvas ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
                }
            });
        }
    }
    return bad;
}

describe('⚖ seedling-js-hud-fixed — in room mode the health meter stays at the canvas\'s top right', () => {
    it('the offsets are the AS3\'s: `drawHealth` draws at (FP.screen.width − w − (i % 2)·(w − 1), int(i/2)·(h − 1))', () => {
        const at = AS3.indexOf('public static function drawHealth');
        expect(at).toBeGreaterThan(0);
        const body = AS3.slice(at, AS3.indexOf('}', AS3.indexOf('sprHealth.render', at)));
        expect(body).toContain('const cols:int = 2;');
        expect(body).toContain('new Point(FP.screen.width - sprHealth.width - int(i % cols) * (sprHealth.width-1), int(i/2) * (sprHealth.height-1))');
    });

    it('room mode (`hudTo`): the hearts are the SAME ops for every camera, at `drawHealth`\'s offsets × 3 from the canvas\'s top right, 36 px (⚖ D)', () => {
        expect(pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room, hudTo: room, canvas: CANVAS }))).toEqual([]);
        // the default canvas is the original's 480 px page
        expect(pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room, hudTo: room }))).toEqual([]);
    });

    it('⛔ MUTANT — the hearts drawn in WORLD space (on the camera\'s screen: the base\'s room mode) goes red on that row', () => {
        const bad = pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room }));
        expect(bad.length).toBeGreaterThan(0);
        expect(bad.some((b) => b.includes('MOVED'))).toBe(true);
    });

    it('`hudRect` (⚖ D): the room-pixel square that `paintOps` puts on the canvas as 480 px, flush with the canvas\'s top right', () => {
        const near = (r, want) => Object.keys(want).forEach((k) => expect(r[k], k).toBeCloseTo(want[k], 9));
        // L40, 960 × 928 at 0.5×: an 8 px band above the room, so the square starts 16 room px above it
        near(hudRect({ width: 960, height: 928 }, CANVAS), { x: 0, y: -16, w: 960, h: 960 });
        // L12, 640 × 960 at 0.5×: an 80 px margin each side; the square's right edge is the canvas's, 160 room px past the room
        near(hudRect({ width: 640, height: 960 }, CANVAS), { x: -160, y: 0, w: 960, h: 960 });
        // L87, 480 × 320 at 1×: an 80 px band above; the square IS the canvas
        near(hudRect({ width: 480, height: 320 }, CANVAS), { x: 0, y: -80, w: 480, h: 480 });
        // a 112 px room (4.29×): the canvas again
        near(hudRect({ width: 112, height: 112 }, CANVAS), { x: 0, y: 0, w: 112, h: 112 });
    });

    it('⛓ follow mode is the BASE\'s ops, line for line (no `hudTo`, no `fitTo`: the camera\'s screen, as before)', () => {
        for (const [level, at] of ROOMS) {
            const { view, skin, room } = roomWithTalk(level, at);
            const base = BASE[level];
            expect(room).toEqual(base.room);
            base.cams.forEach((cam, c) => {
                expect(screenOps(view, art, { skin, cam }).map(formatEffectOp), `L${level} cam ${c}`).toEqual(base.follow[c]);
            });
        }
    });

    it('⛓ room mode\'s OTHER overlays (talk, covers) are the base\'s, line for line, in the base\'s order; only the hearts moved', () => {
        for (const [level, at] of ROOMS) {
            const { view, skin } = roomWithTalk(level, at);
            const base = BASE[level];
            base.cams.forEach((cam, c) => {
                const now = screenOps(view, art, { skin, cam, fitTo: base.room, hudTo: base.room });
                const nonHeart = (lines) => lines.filter((l) => !/Health/.test(l));
                expect(nonHeart(now.map(formatEffectOp)), `L${level} cam ${c}`).toEqual(nonHeart(base.room_mode[c]));
                // the hearts sit where the base's did in the list
                const idx = (lines) => lines.map((l, i) => (/Health/.test(l) ? i : -1)).filter((i) => i >= 0);
                expect(idx(now.map(formatEffectOp))).toEqual(idx(base.room_mode[c]));
            });
        }
    });

    it('the RECT fallback (a stack without the heart picture) is pinned too', () => {
        const noHeart = { ...art, has: (k) => k !== KEYS.heart && art.has(k) };
        const { view, skin, room } = roomWithTalk(40, [64, 64]);
        const rects = (cam) => screenOps(view, noHeart, { skin, cam, fitTo: room, hudTo: room, canvas: CANVAS }).filter((o) => !o.sheetRef && o.canvasAnchored);
        const a = rects({ x: 0, y: 0 });
        expect(a).toHaveLength(skin.hearts.hitsMax);
        a.forEach((op, i) => expect(onCanvas(op, roomView(room)), `heart ${i}`).toEqual(originalHeart(i)));
        expect(rects({ x: 800, y: 768 }).map(formatEffectOp)).toEqual(a.map(formatEffectOp));
    });
    // ⚖ seedling-js-larger-hearts: the rooms of the size pins — L12 (640 × 960) and L40 (960 × 928) at 0.5×, L87
    // (480 × 320) at 1×, L9 (176 × 48, the thin room) at 2.73×.
    const SIZE_ROOMS = [[12, [160, 256]], [40, [64, 64]], [87, [64, 64]], [9, [16, 16]]];

    it('⚖ D — the size pin: every heart is 36 × 36 canvas px at 0.5× (L12, L40), at 1× (L87) and in the thin L9', () => {
        const scales = {};
        for (const [level, at] of SIZE_ROOMS) {
            const { view, skin, room } = roomWithTalk(level, at);
            scales[level] = viewFit(roomView(room), CANVAS).scale;
            const hs = hearts(screenOps(view, art, { skin, cam: skin.cam, fitTo: room, hudTo: room, canvas: CANVAS }));
            expect(hs, `L${level}`).toHaveLength(skin.hearts.hitsMax);
            hs.forEach((op, i) => expect(onCanvas(op, roomView(room)), `L${level} heart ${i}`).toEqual(originalHeart(i)));
        }
        expect(scales).toEqual({ 12: 0.5, 40: 0.5, 87: 1, 9: 480 / 176 });
        // and row 1's camera-independence over these rooms too
        expect(pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room, hudTo: room, canvas: CANVAS }), SIZE_ROOMS)).toEqual([]);
    });

    /** The heart draws `paintOps` makes for `ops` on a recording ctx (the heart sheet's `drawImage` calls). */
    function paintedHearts(ops, view) {
        const calls = [];
        const ctx = new Proxy({}, { get: (t, k) => (...a) => calls.push([k, ...a]), set: () => true });
        const images = new Map(ops.filter((o) => o.sheetRef).map((o) => [o.sheetRef, { name: o.sheetRef }]));
        paintOps(ctx, ops, images, view, CANVAS);
        const sheets = new Set(ops.filter(isHeart).map((o) => o.sheetRef));
        return calls.filter((c) => c[0] === 'drawImage' && sheets.has(c[1].name));
    }

    it('⚖ D — the CULL EXEMPTION: in a letterboxed room the hearts lie outside the view and are drawn (`canvasAnchored`)', () => {
        for (const level of [12, 87]) {
            const [, at] = SIZE_ROOMS.find(([l]) => l === level);
            const { view, skin, room } = roomWithTalk(level, at);
            const ops = hearts(screenOps(view, art, { skin, cam: skin.cam, fitTo: room, hudTo: room, canvas: CANVAS }));
            // every heart lies outside the room (the view) — the margin, right of L12, above L87
            ops.forEach((op) => {
                const b = box(op);
                expect(b.x >= room.width || b.y + b.h <= 0, `L${level} outside the room`).toBe(true);
                expect(op.canvasAnchored).toBe(true);
            });
            expect(paintedHearts(ops, cameraView('room', { world: room }, { x: 0, y: 0 })), `L${level} drawn`).toHaveLength(skin.hearts.hitsMax);
        }
    });

    it('⛔ MUTANT — the cull exemption dropped (no `canvasAnchored`): ZERO hearts drawn in a letterboxed room', () => {
        for (const level of [12, 87]) {
            const [, at] = SIZE_ROOMS.find(([l]) => l === level);
            const { view, skin, room } = roomWithTalk(level, at);
            const ops = hearts(screenOps(view, art, { skin, cam: skin.cam, fitTo: room, hudTo: room, canvas: CANVAS }))
                .map(({ canvasAnchored, ...o }) => o);
            expect(ops).toHaveLength(skin.hearts.hitsMax);
            expect(paintedHearts(ops, roomView(room)), `L${level}`).toHaveLength(0);
        }
    });

    it('⚖ D — follow mode\'s hearts == room mode\'s hearts, on the canvas (place, size, frame), in every size room', () => {
        for (const [level, at] of [...ROOMS, ...SIZE_ROOMS]) {
            const { view, skin, room } = roomWithTalk(level, at);
            const follow = (cam) => hearts(screenOps(view, art, { skin, cam })).map((op) => ({ ...onCanvas(op, { ...cam, w: 160, h: 160 }), frame: op.sx }));
            const roomHearts = hearts(screenOps(view, art, { skin, cam: skin.cam, fitTo: room, hudTo: room, canvas: CANVAS }))
                .map((op) => ({ ...onCanvas(op, roomView(room)), frame: op.sx }));
            for (const cam of camsFor(room, skin.cam)) expect(follow(cam), `L${level} cam ${cam.x},${cam.y}`).toEqual(roomHearts);
        }
    });
});

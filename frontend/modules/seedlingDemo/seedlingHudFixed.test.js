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
 */
import { describe, expect, it, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPackStack } from '../contentPacks/contentPacks.js';
import { createArtLibrary } from '../artLibrary/artLibrary.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { loadAtlas } from './levelSource.js';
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
function pinnedViolations(draw) {
    const bad = [];
    for (const [level, at] of ROOMS) {
        const { view, skin, room } = roomWithTalk(level, at);
        const n = skin.hearts.hitsMax;
        let first = null;
        for (const cam of camsFor(room, skin.cam)) {
            const hs = hearts(draw(view, skin, cam, room));
            if (hs.length !== n) { bad.push(`L${level} cam ${cam.x},${cam.y}: ${hs.length} hearts, want ${n}`); continue; }
            const lines = hs.map(formatEffectOp);
            if (first === null) first = lines;
            else if (lines.join('\n') !== first.join('\n')) bad.push(`L${level} cam ${cam.x},${cam.y}: the hearts MOVED (${lines[0]} vs ${first[0]})`);
            // `drawHealth`'s offsets from the CANVAS's top right, at the overlays' scale k
            const k = Math.min(overlayRect(cam, room).w, overlayRect(cam, room).h) / 160;
            hs.forEach((op, i) => {
                const b = box(op);
                const want = { x: room.width - (HEART + (i % 2) * (HEART - 1)) * k, y: Math.trunc(i / 2) * (HEART - 1) * k };
                if (Math.abs(b.x - want.x) > 1e-9 || Math.abs(b.y - want.y) > 1e-9 || Math.abs(b.w - HEART * k) > 1e-9) {
                    bad.push(`L${level} cam ${cam.x},${cam.y} heart ${i}: at ${b.x},${b.y} w ${b.w}, want ${want.x},${want.y} w ${HEART * k}`);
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

    it('room mode (`hudTo`): the hearts are the SAME ops for every camera, at `drawHealth`\'s offsets from the canvas\'s top right', () => {
        expect(pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room, hudTo: room }))).toEqual([]);
    });

    it('⛔ MUTANT — the hearts drawn in WORLD space (on the camera\'s screen: the base\'s room mode) goes red on that row', () => {
        const bad = pinnedViolations((view, skin, cam, room) => screenOps(view, art, { skin, cam, fitTo: room }));
        expect(bad.length).toBeGreaterThan(0);
        expect(bad.some((b) => b.includes('MOVED'))).toBe(true);
    });

    it('`hudRect`: a room ≥ 160 px on both axes is the screen at { x: width − 160, y: 0 } itself (op for op)', () => {
        expect(hudRect(overlayRect({ x: 300, y: 200 }, { width: 960, height: 928 }), { width: 960, height: 928 })).toEqual({ x: 800, y: 0, w: 160, h: 160 });
        expect(hudRect(overlayRect({ x: -24, y: -24 }, { width: 112, height: 112 }), { width: 112, height: 112 })).toEqual({ x: 0, y: 0, w: 112, h: 112 });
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
        const rects = (cam) => screenOps(view, noHeart, { skin, cam, fitTo: room, hudTo: room }).filter((o) => !o.sheetRef && o.rect.w === HEART && o.rect.h === HEART);
        const a = rects({ x: 0, y: 0 });
        expect(a).toHaveLength(skin.hearts.hitsMax);
        expect(a[0].rect).toMatchObject({ x: room.width - HEART, y: 0 });
        expect(rects({ x: 800, y: 768 }).map(formatEffectOp)).toEqual(a.map(formatEffectOp));
    });
});

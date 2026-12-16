/**
 * nes-maze-rom S10 acceptance: a room over one screen on the NES (⚖ the maintainer 2026-12-15 92620a11: smooth follow, the
 * player centred; up to ROOM_LIMIT; 721b08af: a 15-wide room scrolls as normal, narrower rooms stay where they are).
 * Constructed rooms, made in memory. Every pixel inside the TV crop is compared with the ROM file's own bytes:
 *   - at rest in every corner of the camera's range, and on EVERY frame of a scroll in each direction (both seams of the
 *     nametable ring are crossed): 16, 12, 8, 4, 0 px to go, never another picture;
 *   - a 15-wide room shows all 15 columns; a narrower room is where 0.9.0 drew it;
 *   - a gate that opens off screen is drawn open when the view reaches it.
 * Input, items and the frame budget: romScrollInput.test.js.
 */
import { describe, expect, it } from 'vitest';
import { bigRoom, CROP, pictureRules, rel, scrollRig } from './scroll.testkit.js';
import { KEY } from './blockWorld.testkit.js';
import { cameraOf, roomScroll, VIEW } from './romScreen.testkit.js';

const [N, E, S, W] = [0, 1, 2, 3];
const settle = (s, n = 12) => { for (let i = 0; i < n; i++) s.rig.frame(); };
const walk = (s, dirs) => { for (const d of dirs) s.rig.pad({ dir: d }); settle(s); };

describe('the camera: every pixel of the view, at rest and in mid scroll', () => {
    it('a 40 × 30 room: each way from the middle to the edge, one scroll a step until the view stops, then none', () => {
        const s = scrollRig(pictureRules(bigRoom(40, 30), 'cross'));
        settle(s);
        expect(s.atRest()).toEqual({ bad: 0, first: null });
        const wrong = [];
        const tally = { scrolled: 0, still: 0 };
        // (not onto the goal cell: its look changes) east to the edge, back west past the middle to the other edge, back, north, south: both seams both ways
        const legs = [[E, 17], [W, 36], [E, 19], [N, 14], [S, 27]];
        for (const [d, n] of legs) {
            for (let k = 0; k < n; k++) {
                const r = s.scrollStep(d);
                if (!r.took) continue;
                const at = `dir ${d} step ${k} at ${s.mb(0x25)},${s.mb(0x26)}`;
                const good = r.seen.filter((v) => typeof v !== 'object');
                if (good.length !== r.seen.length) { wrong.push(`${at}: ${JSON.stringify(r.seen)}`); continue; }
                if (r.moved.x || r.moved.y) {
                    tally.scrolled += 1;
                    // the five pictures in order, each 4 px step on a frame of its own
                    if ([...new Set(good)].join() !== '16,12,8,4,0' || good.filter((v) => v === 12 || v === 8 || v === 4).length !== 3) wrong.push(`${at}: ${good}`);
                } else {
                    tally.still += 1;
                    if ([...new Set(good)].join() !== 'before,0') wrong.push(`${at}: ${good}`);
                }
                if (s.atRest().bad) wrong.push(`${at}: at rest ${JSON.stringify(s.atRest())}`);
            }
        }
        expect(wrong).toEqual([]);
        expect(tally.scrolled).toBeGreaterThan(60);
        expect(tally.still).toBeGreaterThan(10); // the view stopped at the room's edges
    });

    it('location sprites slide with the room and are cut at the view\'s edge', () => {
        const put = [[20, 13, 'k'], [27, 15, 'k'], [13, 15, 'k'], [20, 22, 'W']];
        const s = scrollRig(pictureRules(bigRoom(40, 30, put), 'sprites'));
        settle(s);
        expect(s.cells().filter((c) => c.sprites.length && !(c.cx === 20 && c.cy === 15)).length).toBeGreaterThanOrEqual(put.length);
        expect(s.atRest().bad).toBe(0);
        const wrong = [];
        for (const d of [E, E, E, W, W, W, W, W, W, N]) {
            const r = s.scrollStep(d);
            if (r.seen.some((v) => typeof v === 'object')) wrong.push(`dir ${d}: ${JSON.stringify(r.seen)}`);
        }
        expect(wrong).toEqual([]);
    });
});

describe('rooms up to the width of the view (⚖ the maintainer 2026-12-15 721b08af, Q-S10-5)', () => {
    it('a 15-wide room shows all 15 columns whole, and never moves sideways', () => {
        const s = scrollRig(pictureRules(bigRoom(15, 12), 'fifteen'));
        settle(s);
        const left = 16 - roomScroll(s.room(), 7, 6).x;
        expect([left, left + 15 * 16]).toEqual([CROP.x0, CROP.x1]); // the room fills the crop exactly
        expect(s.atRest()).toEqual({ bad: 0, first: null });
        for (const d of [E, E, E, W, W, W, W, W, N, S]) {
            const r = s.scrollStep(d);
            expect(r.moved).toEqual({ x: 0, y: 0 });
            expect(s.atRest().bad).toBe(0);
        }
        // the control: the same picture 8 px to the right (0.9.0's place) is NOT what is on screen
        expect(s.badPixels({ scroll: { x: 0, y: 0 }, player: { x: s.mb(0x25) * 16, y: s.mb(0x26) * 16 } }).bad).toBeGreaterThan(0);
    });

    it('a narrower, shorter room stays where 0.9.0 drew it: its corner cell at pixel (16, 16)', () => {
        for (const [w, h] of [[14, 13], [9, 7]]) {
            const s = scrollRig(pictureRules(bigRoom(w, h), `small ${w}`));
            settle(s);
            const p = { x: s.mb(0x25) * 16, y: s.mb(0x26) * 16 };
            expect(s.badPixels({ scroll: { x: 0, y: 0 }, player: p }), `${w}×${h}`).toEqual({ bad: 0, first: null });
            for (const d of [E, W, N, S]) expect(s.scrollStep(d).moved).toEqual({ x: 0, y: 0 });
            expect(s.atRest().bad).toBe(0);
        }
    });
});

describe('the look table', () => {
    it('a gate that opens off screen is drawn open when the view reaches it; one on screen is redrawn where it stands', () => {
        // key doors: two on screen, three beyond the view's right edge, one row
        const put = [[22, 14, 'R'], [24, 14, 'R'], [33, 14, 'R'], [35, 14, 'R'], [37, 14, 'R'], [2, 2, 'k']];
        const s = scrollRig(pictureRules(bigRoom(40, 30, put), 'doors'));
        settle(s);
        const doors = () => s.cells().filter((c) => c.why === 'gate').length;
        expect(doors()).toBe(5);
        expect(s.atRest().bad).toBe(0);
        s.rig.grant(s.world.built.packed.ids.items.get(KEY));
        settle(s, 20);
        expect(doors()).toBe(0); // the model: open
        expect(s.atRest()).toEqual({ bad: 0, first: null });
        walk(s, Array(15).fill(E));
        expect(s.camera().x).toBe(40 - VIEW.width);
        expect(s.atRest()).toEqual({ bad: 0, first: null });
        expect(s.rig.divergences).toEqual([]);
    });

    it('leaving the pause menu redraws the view where the camera stands', () => {
        const s = scrollRig(pictureRules(bigRoom(40, 30), 'menu'));
        settle(s);
        walk(s, [E, E, E, E, E]);
        const before = Uint32Array.from(s.box.fb);
        s.rig.pad({ start: true }); settle(s);
        expect(s.box.fb).not.toEqual(before);
        s.rig.pad({ start: true }); settle(s);
        expect(s.box.fb).toEqual(before);
        expect(s.atRest().bad).toBe(0);
        expect(s.rig.divergences).toEqual([]);
    });
});

describe('the view rule stated in the test kit', () => {
    it('the view rule of the engine is the one stated here (rooms at, under and over the view)', () => {
        expect(cameraOf({ width: 40, height: 30 }, 20, 15)).toEqual({ x: 13, y: 8 });
        expect(cameraOf({ width: 15, height: 14 }, 14, 13)).toEqual({ x: 0, y: 0 });
        expect(rel.layout.features).toContain('scrolling');
    });
});

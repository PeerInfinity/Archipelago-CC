/**
 * nes-maze-rom S10 acceptance: input, items and the frame budget around a scroll (the pictures: romScroll.test.js).
 * Constructed rooms, made in memory.
 *   - no press is lost across a scroll (⚖ the maintainer 2026-12-15 721b08af), and an item sent during one is applied once,
 *     at most 4 frames later than with no scroll;
 *   - a save state taken on any frame of a scroll goes on to the same picture;
 *   - the combined worst frames (a push, a scroll, gate redraws and items in a 30 × 30 room with 200 gates and 16 blocks)
 *     never stall the main loop.
 */
import { describe, expect, it } from 'vitest';
import { bigRoom, DIR_BUTTONS, pictureRules, scrollRig } from './scroll.testkit.js';
import { KEY } from './blockWorld.testkit.js';

const [E, S] = [1, 2];
const settle = (s, n = 12) => { for (let i = 0; i < n; i++) s.rig.frame(); };

describe('input and items during a scroll (⚖ the maintainer 2026-12-15 721b08af: no press is dropped, an item may wait)', () => {
    const DBG = (s, k) => s.dbg(s.DBF[k]) | (s.dbg(s.DBF[k] + 1) << 8);

    it('a press on any frame of a scroll is applied exactly once, after it', () => {
        const results = [];
        for (let delay = 1; delay <= 8; delay++) {
            const s = scrollRig(pictureRules(bigRoom(40, 30), 'press'));
            settle(s);
            const { emu } = s.rig;
            const x0 = s.mb(0x25), n0 = DBG(s, 'inputs');
            let holds = 0;
            for (let f = 0; f < 24; f++) {
                emu.setButtons(f === 0 || f === delay ? [DIR_BUTTONS[E]] : []);
                emu.frame();
                holds += s.dbg(s.DBF.push_hold) ? 1 : 0;
            }
            results.push({ delay, moved: s.mb(0x25) - x0, inputs: DBG(s, 'inputs') - n0, scrolled: holds > 0 });
        }
        // a press on the very next frame is the same press held down (the pad shows no release): one step
        expect(results.map((r) => [r.delay, r.moved, r.inputs, r.scrolled])).toEqual(results.map((r) => [r.delay, r.delay === 1 ? 1 : 2, r.delay === 1 ? 1 : 2, true]));
    });

    it('an item sent on any frame around a scroll is applied exactly once, at most 4 frames later than with no scroll', () => {
        const waits = [];
        for (let delay = 0; delay <= 8; delay++) {
            const took = [true, false].map((press) => {
                const s = scrollRig(pictureRules(bigRoom(40, 30, [[2, 2, 'k']]), 'item'));
                settle(s);
                s.rig.js = null;
                const key = s.world.built.packed.ids.items.get(KEY);
                const { emu, host } = s.rig;
                const seen = [];
                for (let f = 0; f < 24; f++) {
                    if (f === delay) host.grant(key);
                    emu.setButtons(f === 0 && press ? [DIR_BUTTONS[E]] : []);
                    emu.frame();
                    host.poll();
                    seen.push(s.dbg(s.DBF.inventory + key));
                }
                expect([Math.max(...seen), seen.at(-1)]).toEqual([1, 1]); // once
                expect(DBG(s, 'items_processed')).toBe(1);
                return seen.indexOf(1);
            });
            waits.push(took[0] - took[1]);
        }
        expect(Math.min(...waits)).toBe(0);
        expect(Math.max(...waits)).toBeGreaterThan(0); // it did wait: the scroll was in its way
        expect(Math.max(...waits)).toBeLessThanOrEqual(4);
    });

    it('a save state taken on each frame of a scroll goes on to the same picture', () => {
        const s = scrollRig(pictureRules(bigRoom(40, 30), 'save'));
        settle(s);
        const { emu } = s.rig;
        emu.setButtons([DIR_BUTTONS[E]]); emu.frame(); emu.setButtons([]);
        const saves = [];
        for (let i = 0; i < 6; i++) { saves.push(emu.saveState()); emu.frame(); }
        for (let i = 0; i < 12; i++) emu.frame();
        const end = Uint32Array.from(s.box.fb);
        expect(s.atRest().bad).toBe(0);
        for (const sv of saves) {
            emu.loadState(sv);
            for (let i = 0; i < 18; i++) emu.frame();
            expect(s.box.fb).toEqual(end);
        }
    });
});

describe('the frame budget: the main loop completes every frame (the mailbox tick moves by 1 a frame)', () => {
    /** 30 × 30, 200 one-cell gates of three kinds, 16 blocks, a push onto a button that starts a scroll */
    function worstRoom(vertical) {
        const w = 30, h = 30, cx = 15, cy = 15;
        const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')));
        let n = 0;
        for (let y = 1; y < h - 1 && n < 200; y++) {
            for (let x = 1 + (y & 1); x < w - 1 && n < 200; x += 2) {
                if (Math.abs(x - cx) < 5 && Math.abs(y - cy) < 5) continue;
                g[y][x] = 'DEGR'[n++ % 4];
            }
        }
        const [dx, dy] = vertical ? [0, 1] : [1, 0];
        g[cy][cx] = 'P'; g[cy + dy][cx + dx] = 'B'; g[cy + 2 * dy][cx + 2 * dx] = 'o'; g[cy + 3 * dy][cx + 3 * dx] = 'L';
        let b = 1;
        for (const [x, y] of [[-3, -3], [-1, -3], [1, -3], [3, -3], [-3, -1], [-3, 1], [-3, 3], [-1, 3], [1, -1], [-4, 0], [-4, 2], [-4, 4], [0, -4], [2, -4], [4, -4], [4, 4]]) {
            if (b < 16 && g[cy + y][cx + x] === '.') { g[cy + y][cx + x] = 'B'; b += 1; }
        }
        g[1][1] = 'X'; g[cy - 2][cx - 2] = 'W'; g[cy - 2][cx] = 'k'; g[cy + 2][cx - 2] = 'h';
        return { rows: g.map((r) => r.join('')), gates: n, blocks: b };
    }

    for (const vertical of [false, true]) {
        it(`the combined worst case (${vertical ? 'down' : 'right'}): a push, a scroll, gate redraws and items, at every offset of the items`, () => {
            const room = worstRoom(vertical);
            expect([room.gates, room.blocks]).toEqual([200, 16]);
            const stalls = [];
            const did = { scroll: 0, push: 0, gates: 0 };
            for (let delay = 0; delay < 8; delay++) {
                const s = scrollRig(pictureRules(room.rows, 'worst'));
                settle(s);
                const { emu, host } = s.rig;
                const tick = () => s.mb(8) | (s.mb(9) << 8);
                const bits = () => Array.from({ length: 32 }, (_, i) => s.dbg(s.DBF.gate_bits + i)).join();
                const blocks = () => Array.from({ length: 32 }, (_, i) => s.dbg(s.DBF.blocks + i)).join();
                const blocks0 = blocks(), g0 = bits(), c0 = s.camera();
                for (let id = 1; id <= s.t.itemCount; id++) host.grant(id);
                let last = tick();
                for (let f = 0; f < 70; f++) {
                    emu.setButtons(f === delay || f === delay + 40 ? [DIR_BUTTONS[vertical ? S : E]] : []);
                    s.rig.frame();
                    if (tick() - last !== 1) stalls.push(`items ${delay} frames early, frame ${f}: tick +${tick() - last}`);
                    last = tick();
                }
                const c1 = s.camera();
                did.scroll += c1.x !== c0.x || c1.y !== c0.y ? 1 : 0;
                did.push += blocks() !== blocks0 ? 1 : 0;
                did.gates += bits() !== g0 ? 1 : 0;
            }
            expect(stalls).toEqual([]);
            expect(did).toEqual({ scroll: 8, push: 8, gates: 8 });
        });
    }
});

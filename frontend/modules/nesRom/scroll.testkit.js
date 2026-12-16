/**
 * Test helper (not a test; nes-maze-rom S10): big rooms made in memory, a ROM rig whose whole PICTURE (every pixel inside
 * the TV crop) is compared with what the ROM file's own bytes say it must show, at rest and on every frame of a scroll,
 * and the derived list of the Seedling levels scrolling makes playable. The camera rule is stated in romScreen.testkit.js
 * (`cameraOf`, from the rulings), the cells' looks come from the packed MODEL, never from the ROM. No value is pinned.
 */
import { createRig, buildWorld } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { scanHeader } from './apHeader.js';
import { KIND_ROCK, NO_CELL, unpackWorld } from './packWorld.js';
import { engineEffective } from './packedStepper.js';
import { blockPayload } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { cameraOf, decodeRomArt, fbRgb, rgb, roomScroll, romScreen } from './romScreen.testkit.js';
import { checkWorldFeatures, worldFeatures } from './features.js';
import { S9_FEATURES, playthroughRules } from './sharedWorld.harness.testkit.js';

export const S10_FEATURES = [...S9_FEATURES, 'scrolling'];
export const rel = loadEngineRelease();

/** The TV crop: the outer 8 px of the 256 × 240 picture are hidden. */
export const CROP = Object.freeze({ x0: 8, x1: 248, y0: 8, y1: 232 });

/** A rows picture (blockWorld.testkit.js's letters) → a one-room rules.json. */
export const pictureRules = (rows, name) => oneRoomRules(blockPayload(rows), { isPayload: true, game: `Scroll Fixture ${name}`, room: 'room' });

/**
 * A w × h room with walls in a pattern no two neighbouring columns or rows share (so a wrong row, column or offset
 * shows), the player in the middle of a clear cross-shaped corridor, the goal in a corner. `put`: cells to overwrite.
 */
export function bigRoom(w, h, put = []) {
    const cx = w >> 1, cy = h >> 1;
    const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return '#';
        if (x === cx || y === cy) return '.';
        return (x * x + 3 * y * y + x * y) % 7 < 3 ? '#' : '.';
    }));
    g[cy][cx] = 'P';
    g[cy][w - 2] = 'X';
    for (const [x, y, c] of put) g[y][x] = c;
    return g.map((r) => r.join(''));
}

const CMD_OF = { N: 'UP', E: 'RIGHT', S: 'DOWN', W: 'LEFT' };
export const DIR_BUTTONS = Object.freeze(['N', 'E', 'S', 'W'].map((d) => CMD_OF[d]));
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

/** A booted rig with the screen. `rules` → the world; `engine`: another engine image (a mutant). */
export function scrollRig(rules, o = {}) {
    const world = o.world ?? buildWorld({ engine: o.engine ?? rel.engine, layout: rel.layout, rules });
    const box = { fb: null };
    const rig = createRig(world, { gateMode: 0, exits: 'cycle', ...o.rig, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    rig.boot();
    const { header: H } = scanHeader(world.built.bytes.subarray(16));
    const t = unpackWorld(world.built.packed.bytes);
    const art = decodeRomArt(world.rom, rel.layout);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const DBF = Object.fromEntries(Object.entries(rel.layout.debug_mirror.fields).map(([k, v]) => [k, Number(v)]));
    const dbg = (off) => rig.emu.readMem(1, Number(rel.layout.debug_mirror.offset) + off);
    const s = { world, rig, box, H, t, art, mb, dbg, DBF };
    s.room = () => t.rooms[rig.model.room - 1];
    /** the model's blocks and buttons as looks, its broken rocks, its tokens */
    const gates = () => {
        const e = rig.model, rm = s.room(), counts = engineEffective(t, e), live = new Map();
        const standing = (c) => c === e.y * rm.width + e.x || [...e.blocks].includes(c);
        rm.buttons.forEach((b, i) => {
            const down = standing(b.cell) || ((e.latched[i >> 3] >> (i & 7)) & 1) || (b.event && e.counts[b.event]);
            live.set(b.cell, down ? art.blockLooks.down : art.blockLooks.up);
        });
        rm.blocks.forEach((b, i) => { if (e.blocks[i] !== NO_CELL) live.set(e.blocks[i], b.walk ? art.blockLooks.walk : art.blockLooks.struck); });
        const broken = new Set();
        for (let i = 0; i < rm.overlay.n; i++) {
            const r = rm.overlay.arg[i];
            if (rm.overlay.kind[i] === KIND_ROCK && (e.broken[r >> 3] >> (r & 7)) & 1) broken.add(rm.overlay.cell[i]);
        }
        return { counts, gateMode: 0, live, broken };
    };
    s.scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates });
    s.cells = () => s.scr.roomCells().cells;
    /**
     * The pixels inside the TV crop that differ from the room's picture with its origin moved by `scroll` px and the
     * player's sprite (the first drawn) at `player` px of the room. `cells`: the looks to expect (default: the model's
     * now); `fb`: the frame; `stop`: the first wrong pixel is answer enough.
     */
    s.badPixels = ({ scroll, player, cells = s.cells(), fb = box.fb, stop = false }) => {
        const rm = s.room();
        const f = mb(0x28), pl = art.look(f < 4 && art.fixed.facing[f] ? art.fixed.facing[f] : art.fixed.player);
        const isPlayer = (c) => c.cx === mb(0x25) && c.cy === mb(0x26);
        let bad = 0, first = null;
        for (let y = CROP.y0; y < CROP.y1; y++) {
            for (let x = CROP.x0; x < CROP.x1; x++) {
                const wx = x + scroll.x - 16, wy = y + scroll.y - 16; // room px (the origin is tile 2,2)
                const cx = wx >> 4, cy = wy >> 4;
                let want = null;
                const px = wx - player.x, py = wy - player.y;
                if (px >= 0 && px < 16 && py >= 0 && py < 16) { const v = pl.v[py * 16 + px]; if (v) want = art.palettes[16 + pl.sub * 4 + v]; }
                if (want === null) {
                    const c = cx >= 0 && cy >= 0 && cx < rm.width && cy < rm.height ? cells[cy * rm.width + cx] : null;
                    want = c ? s.scr.expectPixel(c.bg, isPlayer(c) ? c.sprites.slice(1) : c.sprites, (wy & 15) * 16 + (wx & 15)) : art.palettes[0];
                }
                if (fbRgb(fb[y * 256 + x]) !== rgb(want)) { bad += 1; first ??= `(${x},${y}) cell ${cx},${cy}`; if (stop) return { bad, first }; }
            }
        }
        return { bad, first };
    };
    const at = () => ({ x: mb(0x25), y: mb(0x26) });
    s.camera = () => { const p = at(); return cameraOf(s.room(), p.x, p.y); };
    /** the picture at rest */
    s.atRest = () => { const p = at(); return s.badPixels({ scroll: roomScroll(s.room(), p.x, p.y), player: { x: p.x * 16, y: p.y * 16 } }); };
    /**
     * One 1-frame press of direction d, then `n` frames. Returns `{ moved: the camera's move, seen: per frame the px still
     * to scroll (16..0) whose picture the frame is ('before': the picture before a step that scrolls nothing), or the bad
     * px when it is none }`. The looks are those after the step, so a step that changes one is for `atRest`, not this.
     */
    s.scrollStep = (d, n = 9) => {
        const c0 = s.camera(), p0 = at();
        rig.emu.setButtons([DIR_BUTTONS[d]]);
        const fbs = [];
        for (let i = 0; i < n; i++) { rig.emu.frame(); rig.emu.setButtons([]); fbs.push(box.fb); }
        const p = at(), c = s.camera();
        const moved = { x: c.x - c0.x, y: c.y - c0.y };
        const took = p.x !== p0.x || p.y !== p0.y;
        const rest = roomScroll(s.room(), p.x, p.y);
        const cells = s.cells();
        const scrolls = moved.x !== 0 || moved.y !== 0;
        const picture = (left) => (left === 'before' ? { cells, scroll: rest, player: { x: p0.x * 16, y: p0.y * 16 } }
            : { cells, scroll: { x: rest.x - moved.x * left, y: rest.y - moved.y * left }, player: { x: p.x * 16 - moved.x * left, y: p.y * 16 - moved.y * left } });
        let guess = scrolls ? 16 : 'before', prev = null, prevAns = null;
        const seen = fbs.map((fb) => {
            if (prev && fb.every((v, i) => v === prev[i])) return prevAns; // the same picture as the frame before
            prev = fb;
            const order = scrolls ? [16, 12, 8, 4, 0] : ['before', 0];
            for (const left of [guess, ...order.slice(order.indexOf(guess) + 1), ...order.slice(0, order.indexOf(guess))]) {
                if (s.badPixels({ fb, ...picture(left), stop: true }).bad === 0) { guess = left; return (prevAns = left); }
            }
            return (prevAns = order.map((left) => ({ ...s.badPixels({ fb, ...picture(left) }), left })).sort((a, b) => a.bad - b.bad)[0]);
        });
        return { moved, took, seen, dir: [DX[d], DY[d]] };
    };
    return s;
}

/** A seeded generator (mulberry32). */
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let x = a;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

/** The Seedling levels scrolling makes playable: every feature in S10's list, not all in S9's (derived, not listed). */
export function s10Levels(rules = playthroughRules()) {
    const sc = rules.preset_sidecars['1'];
    const levels = [...new Set(Object.keys(sc).map((n) => n.split('__')[0]))];
    const of = (L) => Object.fromEntries(Object.keys(sc).filter((n) => n === L || n.startsWith(`${L}__`)).map((n) => [n, sc[n]]));
    const passes = (o, f) => { try { checkWorldFeatures(o, f); return true; } catch { return false; } };
    return levels.filter((L) => passes(of(L), S10_FEATURES) && worldFeatures(of(L)).some((f) => f.feature === 'scrolling'));
}

/** 30 × 30, 200 one-cell gates of three kinds, 16 blocks, a push onto a button that starts a scroll */
export function worstRoom(vertical) {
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

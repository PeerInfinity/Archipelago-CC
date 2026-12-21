/**
 * nes-maze-rom S17: a pull that ends in another region, through the session (⚖ the maintainer 2026-12-20 a8132c46 "Where
 * they land"). The app is a fake with the real one's contract that writes down every region move it is told. In a level
 * with pulls each of them must be a real link of the shared world (its exit name included), start in the region the app has
 * the player in, be told once a crossing, and end in the region that owns the cell the player landed on: by a step, by a
 * reel and by a wait's reel. Refused, nothing changes and the trap stays armed. Reset disarms.
 */
import { NES } from 'jsnes';
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { playthroughRules, s17Levels } from '../nesRom/sharedWorld.harness.testkit.js';
import { levelWithExits } from '../nesRom/trapWorld.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
/** The console made last (for its Reset button). */
let console_ = null;
const { reset } = NES.prototype;
NES.prototype.reset = function (...args) { console_ = this; reset.apply(this, args); };
const rel = loadEngineRelease(), L = rel.layout;
const LEVELS = s17Levels();
const BUTTONS = ['UP', 'RIGHT', 'DOWN', 'LEFT', 'A']; // A = wait (a room with pulls has no item action)

const worlds = new Map();
const worldOf = (level) => {
    if (!worlds.has(level)) {
        const rules = levelWithExits(playthroughRules(), level);
        worlds.set(level, { rules, built: buildRomImage({ engine: rel.engine, layout: L, rules, art: nesArtSourcesSync(rules) }) });
    }
    return worlds.get(level);
};

/** A session in `level`, every item held; `w.bad` = what the app was told that is wrong. */
function play(level, { tell = (m) => m, twice = false } = {}) {
    const { rules, built } = worldOf(level);
    const shared = Object.values(rules.preset_sidecars['1']).map((s) => s.playable_payload?.shared_world).find((s) => s?.links);
    const inventory = Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal').map((n) => [n, 2]));
    const w = { moves: [], bad: [], region: null, takes: () => true, shared };
    const isMember = (r) => shared.regions.includes(r);
    const hear = (m) => {
        w.moves.push(m);
        if (isMember(m.sourceRegion) && isMember(m.targetRegion)) {
            if (!m.exitName || shared.links[`${m.sourceRegion}>${m.targetRegion}`] !== m.exitName) w.bad.push(`no link ${m.sourceRegion} > ${m.targetRegion}: ${m.exitName}`);
        } else if (!m.exitName) w.bad.push(`no exit name ${m.sourceRegion} > ${m.targetRegion}`);
        if (w.region && w.region !== m.sourceRegion) w.bad.push(`told from ${m.sourceRegion}, the app has ${w.region}`);
    };
    const app = {
        checkLocation() {}, collectEvent() {}, remember: () => true, remembered: () => false, mayMove: () => true,
        moveRegion: (m) => {
            const told = tell(m, w);
            hear(told);
            if (twice) hear(told);
            if (w.takes(m)) w.region = m.targetRegion;
            return w.region;
        },
    };
    const s = w.s = createNesMazeSession({ rom: built.bytes, built, app, layout: L });
    s.applySnapshot({ inventory, checkedLocations: [] });
    const dbg = (k) => s.emu.readMem(L.debug_mirror.space, Number(L.debug_mirror.offset) + Number(L.debug_mirror.fields[k]));
    w.frames = (n) => { for (let i = 0; i < n; i++) s.frame(); };
    w.boot = () => { for (let i = 0; i < 400 && !(s.romState() === ROM_STATE.PLAYING && dbg('rom_state') === ROM_STATE.PLAYING); i++) w.frames(1); w.frames(60); };
    w.boot();
    w.region = s.region();
    w.armed = () => dbg('pull_armed');
    w.nes = console_;
    const owner = (x, y) => { const c = shared.rows[y]?.[x]; return c && c !== '.' ? shared.regions[c.charCodeAt(0) - 65] : null; };
    /** One press; → `{ crossed, reeled }`. */
    w.press = (input) => {
        const from = s.place(), told = w.moves.length;
        s.setButtons([BUTTONS[input]]);
        w.frames(1);
        s.setButtons([]);
        w.frames(14);
        const to = s.place(), moves = w.moves.slice(told);
        // a step may cross a border onto an exit: the crossing, then the exit (S12)
        const throughExit = moves.length === 2 && moves[0].targetRegion === moves[1].sourceRegion && !isMember(moves[1].targetRegion);
        if (!throughExit && moves.length !== (from.region === to.region ? 0 : 1) && w.takes(moves[0])) w.bad.push(`${moves.length} moves told, ${from.region} to ${to.region}`);
        if (w.region !== to.region) w.bad.push(`the app has ${w.region}, the ROM ${to.region}`);
        const own = isMember(to.region) ? owner(to.x, to.y) : null;
        if (own && own !== to.region) w.bad.push(`landed on (${to.x},${to.y}) of ${own} in ${to.region}`);
        const far = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
        return { crossed: from.region !== to.region, reeled: isMember(to.region) && isMember(from.region) && far > (input === 4 ? 0 : 1) };
    };
    /** Always the input made least often from here. `on` sees each press; it stops the walk by answering true. */
    w.walk = (presses, on = () => false) => {
        const seen = new Map();
        for (let n = 0; n < presses; n++) {
            const p = s.place(), k = [p.region, p.x, p.y, w.armed()].join();
            if (!seen.has(k)) seen.set(k, [0, 0, 0, 0, 0]);
            const v = seen.get(k), lo = Math.min(...v), least = [0, 1, 2, 3, 4].filter((i) => v[i] === lo), input = least[(n * 7 + 3) % least.length];
            v[input] += 1;
            if (on(input, w.press(input))) return;
        }
    };
    return w;
}

const PRESSES = 600;
const walks = new Map();
/** One walk of a level, made once: what it was told, and the presses up to its first reel into another region, by a step and by a wait. */
function walkOf(level) {
    if (walks.has(level)) return walks.get(level);
    const w = play(level), log = [], reels = {};
    w.walk(PRESSES, (input, r) => { log.push(input); if (r.crossed && r.reeled) reels[input === 4 ? 'wait' : 'step'] ??= [...log]; });
    walks.set(level, { bad: w.bad, moves: w.moves, reels });
    return walks.get(level);
}

describe('every region move told is a real link, once, from where the app is to the cell\'s owner', () => {
    for (const level of LEVELS) {
        it(level, () => {
            const w = walkOf(level);
            expect(w.bad).toEqual([]);
            expect(w.moves.length).toBeGreaterThan(0);
        }, 120_000);
    }
    it('some of them were reels, by a step and by a wait', () => {
        for (const kind of ['step', 'wait']) expect(LEVELS.filter((level) => walkOf(level).reels[kind]).length, kind).toBeGreaterThan(0);
    });
    it('the checks see a dropped exit name, a stale start and a move told twice', () => {
        const first = (o) => { for (const level of LEVELS) { const w = play(level, o); w.walk(PRESSES, () => w.bad.length > 0); if (w.bad.length) return w.bad[0]; } return null; };
        expect(first({ tell: (m) => ({ ...m, exitName: null }) })).toMatch(/no link|no exit name/);
        expect(first({ tell: (m, w) => (w.moves.length ? { ...m, sourceRegion: 'elsewhere' } : m) })).toMatch(/told from|no exit name/);
        expect(first({ twice: true })).toMatch(/told from|moves told/);
    }, 120_000);
});

describe('beside an armed trap whose reel ends in another region', () => {
    /** The first such place of a walk: a session at it, before the press that crosses, and that press. */
    const beside = (wait) => {
        const kind = wait ? 'wait' : 'step';
        const [level, presses] = LEVELS.map((l) => [l, walkOf(l).reels[kind]]).filter(([, p]) => p).sort((p, q) => p[1].length - q[1].length)[0];
        const w = play(level);
        for (const i of presses.slice(0, -1)) w.press(i);
        return { w, input: presses.at(-1) };
    };
    for (const wait of [false, true]) {
        it(`${wait ? 'a wait' : 'a step'}: refused by the app, the player and the armed trap are as before; asked again at the next press`, () => {
            const { w, input } = beside(wait);
            const before = [w.s.place(), w.armed()], told = w.moves.length;
            expect(before[1] !== 0 || !wait).toBe(true);
            w.takes = () => false;
            w.press(input);
            expect([w.s.place(), w.armed()]).toEqual(before);
            expect(w.moves.length).toBe(told + 1);
            w.takes = () => true;
            const r = w.press(input);
            expect(r).toEqual({ crossed: true, reeled: true });
            expect(w.moves[told + 1]).toEqual(w.moves[told]);
            expect(w.bad).toEqual([]);
        }, 120_000);
    }

    it('Reset: no trap is armed after it', () => {
        const { w } = beside(true);
        expect(w.armed()).not.toBe(0);
        w.nes.cpu.requestIrq(w.nes.cpu.IRQ_RESET);
        w.frames(3);
        w.boot();
        expect(w.s.romState()).toBe(ROM_STATE.PLAYING);
        expect(w.armed()).toBe(0);
        const p = w.s.place();
        w.press(4);
        expect(w.s.place()).toEqual(p);
    }, 120_000);
});

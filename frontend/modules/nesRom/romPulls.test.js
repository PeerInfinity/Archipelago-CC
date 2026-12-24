/**
 * nes-maze-rom S17: PULLS (LavaTraps) on the ROM (⚖ the maintainer 2026-12-20 a8132c46). Every step is run on the ROM, the
 * packed model and the maze's `step` at once (nesMazeDiff's rig, the armed traps included); the picture is read from the
 * ROM file's own bytes (romScreen.testkit.js) and whether the traps can pull from the MAZE's own gate, never from the ROM.
 *   - the built rooms (pullWorld.testkit.js) and the four Seedling levels: every pull edge play reaches, by a tour;
 *   - the look follows the state: the key, a load, the menu, a refused crossing, a new visit;
 *   - a table with one wrong byte is caught;
 *   - the frame budget: a reel across a scrolling room, an item in the frame of the press.
 */
import { describe, expect, it } from 'vitest';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { worldOfRegion } from '../../../scripts/nesrom/jsReference.mjs';
import { MB } from './apnesHost.js';
import { roomRecordAt } from './dataFormat.js';
import { stepPacked } from './packedStepper.js';
import { parseCssColour, quantise } from './chr.js';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { playthroughRules, s17Levels } from './sharedWorld.harness.testkit.js';
import { KEY } from './blockWorld.testkit.js';
import { fbRgb, rgb } from './romScreen.testkit.js';
import { bigRoom, scrollRig } from './scroll.testkit.js';
import { levelWithExits } from './trapWorld.testkit.js';
import { around, pullFixtureRules, pullRules, pullTour, REEL_ROOM, trap } from './pullWorld.testkit.js';

const FIX = pullFixtureRules();
const N = 0, E = 1, S = 2, W = 3, WAIT = 4;
const LIVE_NES = quantise(parseCssColour(COLORS.pullLive));
const LEVELS = s17Levels();
const levelRulesOf = (L) => levelWithExits(playthroughRules(), L);

function pullRig(rules, rigOptions = {}, more = {}) {
    const s = scrollRig(rules, { ...more, rig: { exits: 'cycle', ...rigOptions } });
    s.world_ = () => worldOfRegion(s.world.built.packed.input.rooms, s.world.built.packed.input.carrier, s.rig.js.room);
    /** the MAZE's answer: can the traps of this room pull? */
    s.live = () => { const w = s.world_(); return !!w.pulls?.length && isObstacleCleared(w.pulls[0].gate, s.rig.js.override ?? s.rig.js.state.inventory, w.obstacleLib); };
    s.orange = () => s.box.fb.reduce((n, v) => n + (fbRgb(v) === rgb(LIVE_NES)), 0);
    s.settle = (n = 6) => { for (let i = 0; i < n; i++) s.rig.frame(); };
    /** at rest: every pixel is the look the state has. The orange is asked for only where nothing else has that colour. */
    s.expectLook = (why = '') => { s.settle(); expect(s.atRest(), why).toEqual({ bad: 0, first: null }); };
    s.grantAll = () => { for (const i of s.world.built.packed.manifest.items) if (!i.event && !['Goal', 'Victory', 'Away'].includes(i.name)) s.rig.grant(i.id); };
    s.key = () => s.rig.grant(s.world.built.packed.ids.items.get(KEY));
    s.held = () => JSON.stringify([s.rig.model.room, s.rig.model.x, s.rig.model.y, s.rig.model.turn, s.rig.model.armed]);
    s.armed = () => s.dbg(s.DBF.pull_armed);
    return s;
}

describe('the built rooms: every pull edge, ROM = model = maze, and the whole picture after each', () => {
    for (const [name, rules] of Object.entries(FIX)) for (const gateMode of [0, 1]) {
        it(`${name}, ${gateMode ? 'the host\'s gates' : 'the ROM\'s own rules'}`, () => {
            const s = pullRig(rules, { gateMode });
            s.expectLook('at the start');
            expect(s.live()).toBe(false);
            const dark = s.orange(); // another look can have the colour too
            s.key();
            s.expectLook('the key held');
            expect(s.live()).toBe(true);
            expect(s.orange()).toBeGreaterThan(dark);
            const { tally, left } = pullTour(s.rig, s.t, (kind, took) => { s.expectLook(`${name} ${kind}`); if (kind === 'contested') expect(took).toBeNull(); });
            expect(s.rig.divergences).toEqual([]);
            expect(left).toBe(0);
            expect(tally.reel).toBeGreaterThan(0);
        }, 120_000);
    }
});

describe('the Seedling levels with pulls: every pull edge play reaches', () => {
    for (const L of LEVELS) for (const gateMode of [0, 1]) {
        it(`${L}, ${gateMode ? 'the host\'s gates' : 'the ROM\'s own rules, the look after each'}`, () => {
            const s = pullRig(levelRulesOf(L), { gateMode });
            s.grantAll();
            const { tally, left } = pullTour(s.rig, s.t, (kind) => { if (!gateMode) s.expectLook(`${L} ${kind} ${s.held()}`); });
            expect(s.rig.divergences).toEqual([]);
            expect(left).toBe(0);
            expect(tally.reel).toBeGreaterThan(0);
            console.log(L, gateMode, JSON.stringify(tally));
        }, 600_000);
    }
    it('without the suit no trap pulls: the dots stay dark over a walk of each level', () => {
        for (const L of LEVELS) {
            const s = pullRig(levelRulesOf(L));
            for (let k = 0; k < 40; k++) s.rig.press([E, S, E, N, W, S][k % 6]);
            s.expectLook(L);
            expect(s.rig.model.armed).toBe(0);
            expect(s.rig.divergences).toEqual([]);
        }
    }, 120_000);
});

describe('the armed state and the look follow the state back', () => {
    const armedRig = (rigOptions) => { const s = pullRig(FIX.pass, rigOptions); s.key(); for (const i of [S, S, E, E]) s.rig.press(i); expect(s.armed()).toBe(1); return s; };

    it('a load, both ways: armed is armed again and a wait reels, unarmed is unarmed; the START menu and back', () => {
        const s = pullRig(FIX.pass), dark = s.rig.snapshot();
        s.settle();
        const none = s.orange();
        s.key();
        const start = s.rig.snapshot();
        for (const i of [S, S, E, E]) s.rig.press(i);
        const armed = s.rig.snapshot();
        s.rig.press(WAIT);
        expect([s.rig.model.x, s.rig.model.y, s.armed()]).toEqual([6, 3, 0]);
        s.rig.restore(armed);
        s.expectLook('loaded: armed');
        expect(s.armed()).toBe(1);
        s.rig.press(WAIT);
        expect([s.rig.model.x, s.rig.model.y]).toEqual([6, 3]);
        s.rig.restore(start);
        s.expectLook('loaded: not armed');
        expect(s.armed()).toBe(0);
        s.rig.restore(dark);
        s.expectLook('loaded: no key');
        expect(s.orange()).toBe(none);
        s.rig.restore(armed);
        for (let i = 0; i < 2; i++) { s.rig.pad({ start: true }); s.settle(40); }
        s.expectLook('after the menu');
        expect(s.armed()).toBe(1);
        expect(s.rig.divergences).toEqual([]);
    });

    it('a new visit lays the room again: no trap is armed, a wait beside it is a wait', () => {
        const s = armedRig({ exits: 'manual' });
        // the host sends the player to the entrance (what Reset and a re-entry do)
        s.rig.host.send(1, s.t.startEntrance);
        s.settle(40);
        expect(s.armed()).toBe(0);
    });

    it('a crossing refused by the host, by a step and by a wait: the player is put back and the trap stays armed', () => {
        // a level whose reel ends in another region, reached with the trap armed (found by the tour, not named)
        let tried = 0;
        for (const L of LEVELS) {
            const s = pullRig(levelRulesOf(L), { exits: 'vanilla-arrive' });
            s.grantAll();
            const saves = [];
            const kinds = new Set();
            const press = s.rig.press;
            s.rig.press = (i) => { 
                const m = s.rig.model, r = m.armed ? stepPacked(s.t, m, i, m.counts) : null;
                if (r?.cross && Math.abs(r.x - m.x) + Math.abs(r.y - m.y) > (i === WAIT ? 0 : 1)) saves.push([i, s.rig.snapshot()]);
                return press(i);
            };
            pullTour(s.rig, s.t);
            s.rig.press = press;
            for (const [i, sv] of saves) {
                const kind = i === WAIT ? 'wait' : 'step';
                if (kinds.has(kind)) continue;
                s.rig.restore(sv);
                s.settle(2);
                const before = s.held(), room = s.rig.model.room;
                s.rig.exitsPolicy = 'cycle';
                s.rig.crossCycle = 1; // the next crossing is answered STAY
                const stays = s.rig.tally.stays;
                const r = press(i);
                expect(r).not.toBeNull();
                expect(s.rig.tally.stays).toBe(stays + 1);
                kinds.add(kind);
                tried += 1;
                expect(s.rig.divergences, `${L} ${kind}`).toEqual([]);
                expect(s.rig.model.room).toBe(room);
                expect(s.held()).toBe(before);
                expect(s.armed()).toBe(JSON.parse(before)[4]);
                expect(s.armed()).toBeGreaterThan(0);
                s.expectLook(`${L} after STAY`);
            }
            if (tried >= 2) break;
        }
        expect(tried).toBeGreaterThanOrEqual(2);
    }, 300_000);
});

describe('a ROM whose pull table has one wrong byte is caught', () => {
    const at = {
        'the trap\'s gate': (d, u, tb) => [tb + 4, 1],
        'a cell of the disc': (d, u, tb, to) => { const c = u(tb); return [to(tb + 6) + (c >> 3), 0xFF]; },
        'a passing step': (d, u, tb, to) => [to(tb + 10) + 3, 0x0F],
        'a cell of the range': (d, u, tb, to) => [to(tb + 8) + ((u(tb) - 4) >> 3), 0xFF],
        'the cell a reel lands on': (d, u, tb) => [tb + 2, 1],
    };
    for (const [name, where] of Object.entries(at)) {
        it(name, () => {
            const good = pullRig(FIX.pass), world = good.world, d = world.built.packed.bytes, u = (o) => d[o] | (d[o + 1] << 8);
            const room = roomRecordAt(d, good.t.rooms.findIndex((r) => r.pulls.length) + 1);
            const [o, bits] = where(d, u, room.table(room.at + 26) + 1, room.table);
            const rom = Uint8Array.from(world.rom);
            const slot = Buffer.from(rom).indexOf(Buffer.from(d.subarray(0, 64)));
            expect(slot).toBeGreaterThan(0);
            rom[slot + o] ^= bits;
            const s = pullRig(FIX.pass, { maxDivergences: 1 }, { world: { ...world, rom } });
            let caught = false;
            try { s.key(); pullTour(s.rig, s.t); caught = s.rig.divergences.length > 0; } catch { caught = true; }
            expect(caught).toBe(true);
        });
    }
});

describe('the frame budget: the main loop completes every frame (the mailbox tick moves by 1 a frame)', () => {
    // a big room, eight traps down its middle column; the reel moves the camera two cells
    const w = 30, h = 30, cx = w >> 1, cy = h >> 1;
    const rules = () => {
        const put = [];
        for (let y = 1; y < h - 1; y++) for (let x = cx - 3; x <= cx + 3; x++) put.push([x, y, '.']);
        put.push([cx, cy, 'P'], [cx - 3, cy, 'k'], [w - 2, cy, 'X']);
        const traps = Array.from({ length: 8 }, (_, i) => {
            const x = cx + 3, y = 2 + i * 3 + (2 + i * 3 >= cy - 1 ? 2 : 0);
            const disc = around(x, y, 1, w, h).filter(([a]) => a <= cx + 3);
            return trap(x, y, disc, { passes: disc.filter(([a]) => a === cx + 2).map(([a, b]) => [a - 1, b, a, b]), range: around(x, y, 4, w, h) });
        });
        return pullRules(bigRoom(w, h, put), traps, 'budget');
    };
    it('a pass, a reel, a wait\'s reel and a refusal, an item in the frame of the press or beside it', () => {
        const s = pullRig(rules(), { exits: 'manual' });
        s.key();
        const p = s.t.rooms[0].pulls.reduce((a, b) => (Math.abs(b.y - cy) < Math.abs(a.y - cy) ? b : a));
        const tick = () => s.mb(MB.tick), item = s.world.built.packed.ids.items.get(KEY), stalls = [];
        const go = (dir, n) => { for (let i = 0; i < n; i++) s.rig.press(dir); };
        go(p.y > cy ? S : N, Math.abs(p.y - cy));
        go(E, 1);
        const beside = s.rig.snapshot();
        for (const [name, inputs] of [['pass', ['RIGHT']], ['pass, then the reel by a step', ['RIGHT', 'RIGHT']], ['pass, then the reel by a wait', ['RIGHT', 'A']], ['pass, out and in', ['RIGHT', 'LEFT', 'RIGHT']]]) {
            for (const gap of [2, 3, 4, 5, 9]) for (const at of [-1, 0, 1, 2, 3, gap, gap + 1]) {
                s.rig.restore(beside);
                let last = tick();
                for (let f = Math.min(0, at); f < inputs.length * gap + 16; f++) {
                    if (f === at) s.rig.host.grant(item);
                    s.rig.emu.setButtons(f >= 0 && f % gap === 0 && inputs[f / gap] ? [inputs[f / gap]] : []);
                    s.rig.emu.frame();
                    s.rig.host.poll();
                    if (((tick() - last) & 0xFF) !== 1) stalls.push(`${name}, gap ${gap}, item on ${at}: frame ${f}`);
                    last = tick();
                }
            }
        }
        expect(stalls).toEqual([]);
        // the steps are the ones meant
        s.rig.restore(beside);
        s.rig.press(E);
        expect(s.rig.model.armed).not.toBe(0);
        const x = s.rig.model.x;
        s.rig.press(WAIT);
        expect(s.rig.model.x).toBeGreaterThan(x);
        s.expectLook('after the reel');
        expect(s.rig.divergences).toEqual([]);
    }, 180_000);
});

describe('an item that arrives in the frame of a step on a pull edge', () => {
    it('is applied after the step (a frame later in a room with pulls): the step is the maze\'s, then the item counts', () => {
        const s = pullRig(FIX.pass, { exits: 'manual' }), item = s.world.built.packed.ids.items.get(KEY);
        for (const i of [S, S]) s.rig.press(i); // (1, 3): the next two steps enter the disc
        s.rig.press(E);
        s.settle();
        const dark = s.orange();
        // no key yet: the key and the step into the disc come in one frame. The step is judged without it: a plain step
        s.rig.host.grant(item);
        s.rig.emu.setButtons(['RIGHT']);
        s.rig.frame();
        s.rig.emu.setButtons([]);
        s.settle(12);
        expect([s.dbg(s.DBF.x), s.dbg(s.DBF.y)]).toEqual([3, 3]);
        expect(s.armed()).toBe(0);
        expect(s.orange()).toBeGreaterThan(dark); // the dots turned with it
    });
});

it('the room is what the paths above say: a row of floor to the trap', () => expect(REEL_ROOM[3].slice(1, 8)).toBe('.......'));

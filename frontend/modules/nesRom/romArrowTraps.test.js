/**
 * nes-maze-rom S15: ARROW TRAPS on the ROM (⚖ the maintainer 2026-12-20 2817a95a "All as recommended."). Every step is run
 * on the ROM, the packed model and the maze's `step` at once (nesMazeDiff's rig); the picture is read from the ROM file's
 * own bytes (romScreen.testkit.js), the lanes' state from the MAZE (`armedTraps`), never from the ROM.
 *   - the built rooms (trapWorld.testkit.js): every reachable state × every press, the whole picture after each new one;
 *   - the Seedling levels: every step the lanes have to do with, found by a search, not by luck (`directedLegs`);
 *   - a step a lane refuses changes nothing; a refused exit, a load and a fresh console give the old look back;
 *   - the frame budget of the fullest step with five lanes turning.
 */
import { describe, expect, it } from 'vitest';
import { armedTraps } from '../mazeRoom/mazeRoomEngine.js';
import { worldOfRegion } from '../../../scripts/nesrom/jsReference.mjs';
import { MB } from './apnesHost.js';
import { LANE_ARMED_NES } from './chr.js';
import { lanesArmed } from './packedStepper.js';
import { playthroughRules } from './sharedWorld.harness.testkit.js';
import { blockPayload } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { fbRgb, rgb } from './romScreen.testkit.js';
import { DIR_BUTTONS, scrollRig } from './scroll.testkit.js';
import { refusedExitRules, WAYS, worstExitRules } from './refusedExit.testkit.js';
import {
    addTraps, directedLegs, FIRES, laneCells, LATCH_EVENT, levelWithExits, line, MIXED_ROOM, pressInput, PUSH_ROW, SPEAR, trapFixtureRules,
} from './trapWorld.testkit.js';

const FIX = trapFixtureRules();
const N = 0, E = 1, S = 2, W = 3;

/** scrollRig with what these tests ask: the maze's answer, the red on screen, the picture at rest. */
function trapRig(rules, rigOptions = {}) {
    const s = scrollRig(rules, { rig: { exits: 'vanilla-arrive', ...rigOptions } });
    s.mazeArmed = () => armedTraps(worldOfRegion(s.world.built.packed.input.rooms, s.world.built.packed.input.carrier, s.rig.js.room), s.rig.js.state, s.rig.js.override)?.some(Boolean) ?? false;
    s.red = () => s.box.fb.reduce((n, v) => n + (fbRgb(v) === rgb(LANE_ARMED_NES)), 0);
    s.settle = (n = 6) => { for (let i = 0; i < n; i++) s.rig.frame(); };
    /** at rest: the maze, the model and the screen agree on the lanes, and every pixel is the look the state has */
    s.expectLook = (why = '') => {
        s.settle();
        const armed = s.mazeArmed(), room = s.t.rooms[s.rig.model.room - 1];
        expect(lanesArmed(s.t, s.rig.model, s.rig.model.counts), why).toBe(armed && laneCells(room).size > 0);
        expect(s.atRest(), why).toEqual({ bad: 0, first: null });
        expect(s.red() > 0, why).toBe(armed && laneCells(room).size > 0);
    };
    s.grantAll = () => { for (const i of s.world.built.packed.manifest.items) if (!i.event && i.name !== 'Goal' && i.name !== 'Victory') s.rig.grant(i.id); };
    s.held = () => JSON.stringify([s.rig.model.x, s.rig.model.y, s.rig.model.turn, [...s.rig.model.blocks], [...s.rig.model.latched], [...s.rig.model.broken], [...s.rig.model.locChecked]]);
    return s;
}

describe('the built rooms: every reachable state × every press, ROM = model = maze, and the whole picture', () => {
    const CAP = 250;
    for (const [name, rules] of Object.entries(FIX)) {
        it(`${name}: 0 divergences; the lanes are seen armed and silent`, () => {
            const s = trapRig(rules, { exits: 'cycle' });
            s.expectLook('at the start');
            s.grantAll();
            const key = () => { const m = s.rig.model; return [m.romState, m.room, m.x, m.y, m.facing, m.blocks, m.latched, m.broken].join('|'); };
            const seen = new Set([key()]), looks = new Set(), queue = [s.rig.snapshot()];
            let refused = 0;
            while (queue.length) {
                const sv = queue.shift();
                const actions = () => s.t.rooms[s.rig.model.room - 1].actions.length;
                s.rig.restore(sv);
                const inputs = [N, E, S, W, ...(actions() ? [5, 6, 7, 8, 9] : [])];
                for (const input of inputs) {
                    s.rig.restore(sv);
                    s.settle(2);
                    const before = s.held();
                    const took = pressInput(s.rig, s.t, input);
                    expect(s.rig.divergences).toEqual([]);
                    if (!took) { refused += 1; expect(s.held()).toBe(before); }
                    if (seen.has(key()) || seen.size >= CAP) continue;
                    seen.add(key());
                    s.expectLook(`${name} ${key()}`);
                    looks.add(s.mazeArmed());
                    queue.push(s.rig.snapshot());
                }
            }
            expect(looks).toEqual(new Set([true, false]));
            expect(refused).toBeGreaterThan(0);
        }, 300_000);
    }
});

describe('a step a lane refuses changes nothing', () => {
    it('a move into an armed lane: the same cell, turn, blocks and picture (but the way the player faces)', () => {
        const s = trapRig(FIX.push_silences); // no item action: no facing either
        for (const d of [S, E, E, E, E]) s.rig.press(d); // beside the lane, armed
        expect(s.mazeArmed()).toBe(true);
        s.expectLook('beside it');
        const before = s.held(), picture = Uint32Array.from(s.box.fb);
        expect(s.rig.press(E)).toBeNull();
        s.settle();
        expect(s.held()).toBe(before);
        expect(s.box.fb).toEqual(picture);
        expect(s.rig.divergences).toEqual([]);
    });

    it('the spear pushing the block off the button that silences the lane the player stands in: the block stays', () => {
        const s = trapRig(FIX.spear);
        s.rig.grant(s.world.built.packed.ids.items.get(SPEAR));
        for (const d of [E, S]) s.rig.press(d); // (2, 2) is in the lane
        s.settle();
        s.rig.pad({ dir: E, bHeld: true });
        s.expectLook('in the silent lane');
        expect(s.mazeArmed()).toBe(false);
        const before = s.held(), picture = Uint32Array.from(s.box.fb);
        expect(pressInput(s.rig, s.t, 9)).toBeNull();
        s.settle();
        expect(s.held()).toBe(before);
        expect(s.box.fb).toEqual(picture);
        expect(s.rig.divergences).toEqual([]);
        // out of the lane the same thrust is taken, and arms it
        s.rig.press(N);
        s.rig.press(E);
        s.rig.pad({ dir: S, bHeld: true });
        expect(pressInput(s.rig, s.t, 9)).not.toBeNull();
        s.expectLook('thrust south from outside');
        expect(s.mazeArmed()).toBe(true);
    });
});

describe('the lanes\' look follows the state back', () => {
    for (const way of WAYS) {
        it(`a refused exit (STAY), ${way.name}: the pushed block leaves the button again, the lanes are as before`, () => {
            const rules = refusedExitRules(way), p = rules.preset_sidecars['1'].A.playable_payload;
            const token = p.buttonLib[p.buttons[0].id].holds;
            // a lane no step of the walk stands on
            const taken = new Set();
            let { x, y } = p.entrance;
            for (const d of way.walk) { taken.add(`${x},${y}`); x += [0, 1, 0, -1][d]; y += [-1, 0, 1, 0][d]; }
            taken.add(`${x},${y}`);
            const cells = [];
            for (let cy = 1; cy < p.height - 1; cy++) for (let cx = 1; cx < p.width - 1; cx++) {
                if (!p.tiles[cy * p.width + cx] && !taken.has(`${cx},${cy}`) && !p.exits.some((e) => e.x === cx && e.y === cy)) cells.push({ x: cx, y: cy });
            }
            addTraps(p, [cells.slice(0, 3)], { active: token });
            const s = trapRig(rules);
            for (const d of way.walk) s.rig.press(d);
            expect({ x: s.rig.model.x, y: s.rig.model.y }).toEqual(way.from);
            expect(s.mazeArmed()).toBe(false);
            s.expectLook('before the step');
            const before = s.held(), picture = Uint32Array.from(s.box.fb);
            // the crossing ARRIVE, the exit STAY
            s.rig.exitsPolicy = 'cycle'; s.rig.exitCycle = 1; s.rig.crossCycle = 0;
            s.rig.press(way.step);
            expect(s.rig.tally.stays).toBe(1);
            s.expectLook('after STAY');
            expect(s.held()).toBe(before);
            expect(s.mazeArmed()).toBe(false);
            if (!way.crosses) expect(s.box.fb).toEqual(picture);
            expect(s.rig.divergences).toEqual([]);
        }, 60_000);
    }

    it('a load, both ways; the START menu and back; a new visit lays the room again', () => {
        const s = trapRig(FIX.mixed_arms);
        const start = s.rig.snapshot();
        for (const d of [N, E, E]) s.rig.press(d); // the block onto the button
        expect(s.mazeArmed()).toBe(true);
        s.expectLook('armed');
        const armed = s.rig.snapshot();
        s.rig.restore(start);
        s.expectLook('loaded: silent');
        expect(s.mazeArmed()).toBe(false);
        s.rig.restore(armed);
        s.expectLook('loaded: armed');
        expect(s.mazeArmed()).toBe(true);
        for (let i = 0; i < 2; i++) { s.rig.pad({ start: true }); s.settle(40); } // open, shut
        s.expectLook('after the menu');
    });

    it('the menu shows no lane\'s red, whatever the lanes are', () => {
        const s = trapRig(FIX.mixed_arms);
        for (const d of [N, E, E]) s.rig.press(d);
        s.expectLook('armed');
        s.rig.pad({ start: true });
        s.settle(40);
        expect(s.red()).toBe(0);
    });

    it('a latch arms the lane for the visit; its event item, sent back by the host, for good', () => {
        const s = trapRig(FIX.latch_event);
        expect(s.mazeArmed()).toBe(false);
        const start = s.rig.snapshot();
        s.rig.press(E); s.rig.press(E); s.rig.press(W); // on the latch and off it
        s.expectLook('off the latch');
        expect(s.mazeArmed()).toBe(true);
        s.rig.restore(start);
        s.expectLook('before it');
        expect(s.mazeArmed()).toBe(false);
        s.rig.grant(s.world.built.packed.ids.items.get(LATCH_EVENT));
        s.expectLook('the event carried, nobody near the latch');
        expect(s.mazeArmed()).toBe(true);
        for (const d of [S, E, E, E]) expect(s.rig.press(d)).not.toBeNull(); // beside the lane
        expect(s.rig.press(E)).toBeNull(); // into it: refused, though the latch is up this visit
        expect(s.rig.divergences).toEqual([]);
    });
});

describe('the Seedling levels with traps: every step their lanes have to do with, directed', () => {
    const rules = playthroughRules();
    /** where the level is entered from (the second arrival reaches a part the first does not) */
    const JOBS = [
        ['level_4', null], ['level_4', { x: 4, y: 2 }],
        ['level_5', null], ['level_5', { x: 5, y: 2, start: 'level_5__r1c5' }], ['level_5', { x: 3, y: 6, start: 'level_5__r1c5' }],
        ['level_8', null], ['level_8', { x: 6, y: 11, start: 'level_8__r6c6' }],
        ['level_67', null], ['level_67', { x: 13, y: 7, start: 'level_67__r6c11' }],
    ];
    const tallies = new Map();
    for (const [level, arrival] of JOBS) {
        it(`${level}${arrival ? ` from (${arrival.x},${arrival.y})` : ''}, with no item and with every item: ROM = model = maze, and the look after each`, () => {
            for (const all of [false, true]) {
                const s = trapRig(levelWithExits(rules, level, arrival));
                if (all) s.grantAll();
                s.settle(4);
                const { legs } = directedLegs(s.t, s.rig.model);
                const start = s.rig.snapshot();
                for (const leg of legs) {
                    s.rig.restore(start);
                    s.settle(3);
                    for (const input of leg.path) pressInput(s.rig, s.t, input);
                    const before = s.held();
                    const took = pressInput(s.rig, s.t, leg.input);
                    expect(s.rig.divergences, `${level} ${JSON.stringify(leg)}`).toEqual([]);
                    expect(!!took, JSON.stringify(leg)).toBe(leg.outcome === 'ok');
                    if (!took) expect(s.held()).toBe(before);
                    s.expectLook(`${level} ${JSON.stringify(leg)}`);
                }
                const n = tallies.get(level) ?? { legs: 0, lane: 0, onto: 0 };
                n.legs += legs.length;
                n.lane += legs.filter((l) => l.outcome === 'lane').length;
                n.onto += legs.filter((l) => l.onto !== null).length;
                tallies.set(level, n);
            }
        }, 300_000);
    }
    it('the search found steps to run, and some a lane alone refuses', () => {
        console.log(`romArrowTraps directed legs: ${JSON.stringify([...tallies])}`);
        for (const [level, n] of tallies) expect(n.legs, level).toBeGreaterThan(0);
        expect([...tallies.values()].reduce((a, n) => a + n.lane, 0)).toBeGreaterThan(0);
    });
});

describe('every location sprite of a full room is drawn (all 64 hardware sprites)', () => {
    it('15 locations and the player', () => {
        const rows = ['#########', '#.......#', '#.......#', '#.......#', '#...P...#', '#.......#', '#.......#', '#......X#', '#########'];
        const p = blockPayload(rows);
        for (const [i, [x, y]] of [[1, 1], [3, 1], [5, 1], [1, 2], [3, 2], [5, 2], [1, 3], [3, 3], [5, 3], [1, 5], [3, 5], [5, 5], [1, 6], [3, 6]].entries()) p.items.push({ x, y, id: `key_${i % 4}` });
        p.itemLib = Object.fromEntries([0, 1, 2, 3].map((i) => [`key_${i}`, { kind: 'item' }]));
        const s = trapRig(oneRoomRules(p, { isPayload: true, game: 'Trap Fixture sprites', room: 'room' }));
        const drawn = () => s.cells().reduce((n, c) => n + c.sprites.length, 0);
        expect(drawn()).toBe(16);
        s.expectLook('16 of them');
        for (const d of [N, N, N, W, S]) { s.rig.press(d); s.expectLook(`after ${d}`); } // one is picked up on the way
        expect(drawn()).toBeLessThan(16);
        expect(s.rig.divergences).toEqual([]);
    });
});

describe('the frame budget with lanes: the main loop completes every frame (the mailbox tick moves by 1 a frame)', () => {
    for (const vertical of [false, true]) for (const fires of FIRES) {
        it(`the fullest step (a push, a scroll, openings, an exit) with five lanes turned by it, ${vertical ? 'south' : 'east'}, ${fires}`, () => {
            const rules = worstExitRules({ vertical }), p = rules.preset_sidecars['1'].room.playable_payload, c = p.entrance;
            const lanes = [0, 1, -1, 2, -2].map((d) => line(c.x + (vertical ? d : 1), c.y + (vertical ? 1 : d), c.x + (vertical ? d : 12), c.y + (vertical ? 12 : d)));
            addTraps(p, lanes, { active: p.buttonLib.button_0.holds, fires });
            const s = trapRig(rules, { exits: 'manual' });
            s.grantAll();
            const items = s.world.built.packed.manifest.items.filter((i) => !i.event);
            const start = s.rig.snapshot();
            expect(laneCells(s.t.rooms[s.rig.model.room - 1]).size).toBeGreaterThan(40);
            const tick = () => s.mb(MB.tick);
            const stalls = [];
            for (const at of [-1, 0, 1, 2, 3]) for (const gap of [2, 3, 4, 5]) for (const second of DIR_BUTTONS) {
                s.rig.restore(start);
                let last = tick();
                for (let f = Math.min(0, at); f < 16; f++) {
                    if (f === at) s.rig.host.grant(items[0].id);
                    s.rig.emu.setButtons(f === 0 ? [DIR_BUTTONS[vertical ? S : E]] : f === gap ? [second] : []);
                    s.rig.emu.frame();
                    s.rig.host.poll();
                    if (s.rig.host.pendingExit) s.rig.host.stay();
                    if (((tick() - last) & 0xFF) !== 1) stalls.push(`item on frame ${at}, ${second} on frame ${gap}: frame ${f}`);
                    last = tick();
                }
            }
            expect(stalls).toEqual([]);
            // the step is the one meant: taken when the push silences the lanes, refused by them when it arms them
            s.rig.restore(start);
            const r = s.rig.press(vertical ? S : E);
            expect(r !== null).toBe(fires === 'unless_active');
            expect(s.rig.divergences).toEqual([]);
        }, 120_000);
    }
});

it('the fixtures are what they say: PUSH_ROW has one button, MIXED_ROOM two exits side by side', () => {
    expect(PUSH_ROW.join('').match(/o/g)).toHaveLength(1);
    expect(MIXED_ROOM.some((r) => r.includes('>>'))).toBe(true);
});

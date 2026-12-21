/**
 * Seedling fidelity LEVELTILES — the DELIVERED rooms 3 and 37 let an arrival that lands ON its exit step off it and
 * leave (⚖ the maintainer 2026-12-20: `seedlingSetPatches.L3_EXIT_TILES`, `L37_STAIRS_TILES`).
 *
 *   · D1 (the solver, the delivered rooms): from the L11 landing in L3 and the L97 landing in L37, bare inventory, the
 *     solver's `reach-exit` steps off onto the new floor and walks back onto the door (`step-off`, `walk`), no death.
 *     The vanilla rooms (`atlasLevelSource()`, the game's own map) still refuse, by name: `fidelityStepOff.test.js`.
 *   · D2 (the game): `fixtures/leveltiles-witness/` (`probe-seedling-leveltiles.mjs --control --out=…`, build
 *     `seedling_bot_ap_p4h`, the `?rules=` page's OWN delivery read back): each arm crossed / ended where its row
 *     says, and the model replays its stream tick for tick on the delivered rooms.
 *   · D3 (the routes): with the Dark Suit the stairs' west, east and south lava ways still reach ground; the Sword
 *     dash from L37's north ground that crosses onto the stairs in TODAY's room (the game crosses at t26) does not
 *     in the delivered one.
 *
 * ── THE MUTATION LIST (run during development; copy + restore, md5-identical) ──
 *   m1 L37's three wall rows dropped from the table (the floor alone). PREDICTED green (wrong); MEASURED 2 red: the
 *        L37-dash witness replay and D3's dash row — on the floor alone the dash crosses to L97 at t26 with no death,
 *        exactly as in today's room. The walls are what shut it.
 *   m2 L3's `l3-exit-floor-right` dropped: 2 red — D1's L3 row (the solver refuses) and the L3 witness replay.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runTape } from './tapeRunner.js';
import { parseTape, PIN_NAMES } from './tapeFormat.js';
import {
    LEVELTILES_DOORS, SUIT_ARMS, compactTicks, dashTape, deliveredMap, levelTilesSolverArm, sourceOf, suitArmTape,
    withoutL37Tiles,
} from './fidelityLevelTiles.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAP = JSON.parse(readFileSync(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'));
const DEL = sourceOf(deliveredMap(MAP));
const TODAY = sourceOf(withoutL37Tiles(MAP));
const WITNESS = (id) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'leveltiles-witness', `${id}.json`), 'utf8'));
const tileOf = (mapDoc, level, x, y) => mapDoc.levels[level].layers['0'].tiles
    .find((t) => t[0] === Math.floor(x / 16) && t[1] === Math.floor(y / 16))?.[2];

/** D1's plans, measured: the door, the axis held, its ticks, the whole tape, the arrival in the next room. */
const PLANS = {
    'L3-exit': { door: 'teleporter@96,128', dir: 'right', ticks: 9, total: 12, at: [40, 24] },
    'L37-stairs': { door: 'stairs@576,144', dir: 'up', ticks: 10, total: 13, at: [40, 40] },
};

describe('LEVELTILES D1 — the solver leaves both arrivals on the DELIVERED rooms, bare', () => {
    it.each(LEVELTILES_DOORS.map((d) => [d.door, d]))('%s: step off onto the new floor, walk back onto the door, cross, no death', (id, d) => {
        const a = levelTilesSolverArm(d, DEL);
        const plan = PLANS[id];
        expect(a.run.level).toBe(d.to);
        expect(a.run.ledger('playerDeaths')).toEqual([]);
        expect(a.out.perTick).toHaveLength(plan.total);
        expect(a.out.trace.rows.map((r) => r.strategy?.verb).filter(Boolean)).toEqual(['step-off', 'walk']);
        expect(a.out.records[0].stepOff).toMatchObject({ door: plan.door, dir: plan.dir, ticks: plan.ticks, from: 0 });
        // the step-off cell is the new floor: (7,8) in L3, (36,8) in L37
        const { to } = a.out.records[0].stepOff;
        const want = id === 'L3-exit' ? [7, 8] : [36, 8];
        expect([Math.floor(to.x / 16), Math.floor(to.y / 16)]).toEqual(want);
    });
});

describe('LEVELTILES D2 — the game played every arm; the model replays its stream', () => {
    const ARMS = [
        ['L3-exit', () => levelTilesSolverArm(LEVELTILES_DOORS[0], DEL).tape, DEL],
        ['L37-stairs', () => levelTilesSolverArm(LEVELTILES_DOORS[1], DEL).tape, DEL],
        ...Object.keys(SUIT_ARMS).map((side) => [`L37-suit-${side}`, () => suitArmTape(side), DEL]),
        ['L37-dash', dashTape, DEL],
    ];
    it.each(ARMS)('%s: the witness is this tape, on p4h, on the app\'s own delivery, and the model gives the game\'s stream', (id, tapeOf, src) => {
        const w = WITNESS(id);
        expect(w).toMatchObject({ id, page: 'app', build: 'seedling_bot_ap_p4h', bootOk: true });
        expect(w.mounted).toBe(w.set_id);
        const tape = tapeOf();
        expect(w.tape.inputs).toEqual(tape.inputs);
        expect(w.tape.boot).toEqual(tape.boot);
        expect(w.ticks).toHaveLength(tape.tick_count + 1);
        const model = runTape(parseTape({ ...tape, pins: [...PIN_NAMES] }), { levelSource: src });
        expect(compactTicks(model.ticks)).toEqual(w.ticks);
        // every in-room jump in the game's stream is a death the model names at that tick (only the dash has one)
        expect(w.jumps.map((j) => j.t)).toEqual(model.playerDeaths.map((d) => d.t));
        expect(model.playerDeaths.length).toBe(id === 'L37-dash' ? 1 : 0);
    });
    it('the two arrivals cross on the game: L3 → L11 at t12, L37 → L97 at t13, at the next room\'s own landing', () => {
        for (const [id, to, t] of [['L3-exit', 11, 12], ['L37-stairs', 97, 13]]) {
            const w = WITNESS(id);
            expect(w.transitions, id).toEqual([{ t, from: Number(id.slice(1, id.indexOf('-'))), to, at: PLANS[id].at }]);
            expect(w.transitions[0].t, id).toBe(PLANS[id].total);
        }
    });
    it('the item arms held their item on the game (granted as the AP item: the app holds item flags to the AP inventory)', () => {
        for (const side of Object.keys(SUIT_ARMS)) expect(WITNESS(`L37-suit-${side}`).items.hasDarkSuit, side).toBe(true);
        expect(WITNESS('L37-dash').items.hasSword).toBe(true);
    });
});

describe('LEVELTILES D3 — the routes: the Dark Suit keeps its three lava ways; the dash onto the stairs is shut', () => {
    const delivered = deliveredMap(MAP);
    it.each(Object.keys(SUIT_ARMS))('Dark Suit %s: ends on ground in L37, no death, no crossing (model and game)', (side) => {
        const m = runTape(suitArmTape(side), { levelSource: DEL });
        const last = m.ticks.at(-1);
        expect(last.level).toBe(37);
        expect(tileOf(delivered, 37, last.x, last.y)).not.toBe(304);
        expect(m.playerDeaths).toEqual([]);
        expect(m.transitions).toEqual([]);
        const g = WITNESS(`L37-suit-${side}`);
        expect(g.transitions).toEqual([]);
        expect(g.final).toEqual([last.t, 37, last.x, last.y]);
    });
    it('the Sword dash from the north ground: TODAY\'s L37 crosses to L97 at t26 (model and game), the delivered L37 does not', () => {
        const today = runTape(dashTape(), { levelSource: TODAY });
        expect(today.transitions[0]).toEqual({ t: 26, from_level: 37, to_level: 97 });
        const control = WITNESS('L37-dash-control');
        expect(control).toMatchObject({ id: 'L37-dash-control', page: 'control', bootOk: true });
        expect(control.transitions[0]).toEqual({ t: 26, from: 37, to: 97, at: [40, 40] });
        expect(compactTicks(today.ticks).slice(0, 27)).toEqual(control.ticks.slice(0, 27));
        const now = runTape(dashTape(), { levelSource: DEL });
        expect(now.transitions).toEqual([]);
        // no Suit: the dash ends in the lava beside the new wall (35,7) and the player respawns on the north ground
        expect(now.playerDeaths).toEqual([{ t: 45, level: 37, source: 'lava', id: 'lava@560,112', hits: 0, respawn: { x: 552, y: 88 } }]);
        expect(WITNESS('L37-dash').transitions).toEqual([]);
    });
});

/**
 * nes-maze-rom S17: PULLS (LavaTraps) in the converter and the packed model (⚖ the maintainer 2026-12-20 a8132c46; the rule:
 * packedStepper.js `pullStep`). The packed step equals the maze's over every reachable state × input × inventory of the
 * built rooms, the armed traps included; what the engine does not play is refused by name; a world without a pull packs no
 * table. The ROM's side is romPulls.test.js; the Seedling levels are sharedWorldLevels.slow.test.js and romPulls.test.js.
 */
import { describe, expect, it } from 'vitest';
import { createState, step, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { KIND_PULL, roomRecordAt } from './dataFormat.js';
import { LOOK_PX, parseCssColour, PULL_ALPHA, PULL_COLOUR, pullDotPixels, quantise } from './chr.js';
import { checkWorldFeatures, MAX_ROOM_PULLS, worldFeatures } from './features.js';
import { arrive, CMD_ARRIVE, createEngine, engineArrive, engineCommand, engineInput, stepPacked } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { KEY } from './blockWorld.testkit.js';
import {
    armedNames, loopWalks, markedPlaythroughRules, packS9, playthroughRules, S15_FEATURES, S17_FEATURES, s17Levels, sharedDifferential,
} from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { pullEdges, pullFixtureRules, pullRules, REEL_ROOM, trap } from './pullWorld.testkit.js';

const FIX = pullFixtureRules();
const pack = (rules) => packS9(rules, S17_FEATURES);
const E = 1, S = 2, W = 3, WAIT = 4;
const payloadOf = (rules) => rules.preset_sidecars['1'].room.playable_payload;

describe('the packed step = the maze\'s, over every reachable state × input × inventory', () => {
    for (const [name, rules] of Object.entries(FIX)) {
        it(`${name}: 0 divergences`, () => {
            const { n, divergences, capped } = sharedDifferential({ ...pack(rules), rules });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.reels).toBeGreaterThan(0);
        });
        it(`${name}: the engine loop's seeded walks, hosted and vanilla`, () => {
            for (const vanilla of [false, true]) expect(loopWalks(rules, pack(rules), { walks: 6, inputs: 200, vanilla }).moves).toBeGreaterThan(0);
        }, 60_000);
    }

    it('the rooms hold every kind of pull edge', () => {
        const kinds = new Set();
        for (const rules of Object.values(FIX)) {
            const p = pack(rules), t = unpackWorld(p.bytes), e = createEngine(t, true);
            engineArrive(t, e, t.startEntrance);
            e.counts[p.ids.items.get(KEY)] = 1;
            for (const k of pullEdges(t, e).want.values()) kinds.add(k);
        }
        expect(kinds).toEqual(new Set(['reel', 'wait reel', 'pass', 'yield', 'contested', 'armed']));
    });
});

describe('the Seedling levels with pulls: seeded walks of the engine loop, crossings answered ARRIVE and STAY', () => {
    for (const L of s17Levels()) {
        it(`${L}: hosted and vanilla, every item its mechanisms name held`, () => {
            const rules = levelRules(playthroughRules(), L), p = pack(rules);
            const give = [...p.ids.items.keys()].filter((i) => i !== 'Goal' && i !== 'Away');
            const hosted = loopWalks(rules, p, { walks: 12, inputs: 400, vanilla: false, give });
            expect(hosted.crossStays).toBeGreaterThan(0);
            loopWalks(rules, p, { walks: 6, inputs: 400, vanilla: true, give });
        }, 60_000);
    }
});

describe('case by case', () => {
    /** the packed model and the maze over the same inputs, the key held from the start */
    const both = (rules, inputs, held = true) => {
        const p = pack(rules), t = unpackWorld(p.bytes), world = p.input.rooms.get('room'), counts = new Uint8Array(t.itemCount + 1);
        if (held) counts[p.ids.items.get(KEY)] = 1;
        const inv = new Map(held ? [[KEY, 1]] : []);
        let s = arrive(t, t.startEntrance, 0, counts), js = createState(world);
        for (const i of inputs) {
            s = stepPacked(t, s, i, counts);
            js = step(world, js, ['N', 'E', 'S', 'W', 'WAIT'][i], inv);
            if (!s || !js) { expect(s).toBeNull(); expect(js).toBeNull(); return null; }
            s.room = 1;
            expect([s.x, s.y, armedNames(t.rooms[0], s.armed)]).toEqual([js.player_pos.x, js.player_pos.y, js.pullArmed ?? []]);
        }
        return { x: s.x, y: s.y, armed: s.armed, turn: s.turn };
    };

    it('a step into the disc ends on the trap, one turn; without the gate it is a plain step', () => {
        expect(both(FIX.reel, [S, S, E, E])).toEqual({ x: 6, y: 3, armed: 0, turn: 4 });
        expect(both(FIX.reel, [S, S, E, E], false)).toMatchObject({ x: 3, y: 3 });
    });

    it('a pass arms, a wait then reels; leaving the range disarms', () => {
        expect(both(FIX.pass, [S, S, E, E])).toMatchObject({ x: 3, y: 3, armed: 1 });
        expect(both(FIX.pass, [S, S, E, E, WAIT])).toMatchObject({ x: 6, y: 3, armed: 0 });
        expect(both(FIX.pass, [S, S, E, E, E])).toMatchObject({ x: 6, y: 3, armed: 0 });
        expect(both(FIX.pass, [S, S, E, E, W])).toMatchObject({ x: 2, y: 3, armed: 1 });
        expect(both(FIX.pass, [S, S, E, E, W, W])).toMatchObject({ x: 1, y: 3, armed: 0 });
        expect(both(FIX.pass, [S, S, E, E, W, WAIT])).toMatchObject({ x: 2, y: 3, armed: 1 }); // in range, out of the disc
    });

    it('starting inside the disc is no pull, the way back in is', () => {
        expect(both(FIX.inside, [E])).toMatchObject({ x: 5, y: 3 });
        expect(both(FIX.inside, [W, W])).toMatchObject({ x: 2, y: 3 });
        expect(both(FIX.inside, [W, W, E])).toMatchObject({ x: 6, y: 3 });
    });

    it('two traps that would both take a step or a wait: refused, and the armed ones stay', () => {
        const into = [E, E, E, S]; // (4, 1) → (4, 2): a pass arms the left trap
        expect(both(FIX.two, into)).toMatchObject({ x: 4, y: 2, armed: 1 });
        expect(both(FIX.two, [...into, E])).toBeNull();
    });

    it('ARRIVE clears the armed traps', () => {
        const p = pack(FIX.pass), t = unpackWorld(p.bytes), e = createEngine(t, false);
        engineCommand(t, e, CMD_ARRIVE, t.startEntrance);
        e.counts[p.ids.items.get(KEY)] = 1;
        for (const i of [S, S, E, E]) engineInput(t, e, i);
        expect(e.armed).toBe(1);
        engineCommand(t, e, CMD_ARRIVE, t.startEntrance);
        expect(e.armed).toBe(0);
    });
});

describe('the converter', () => {
    it('the pull entries are the discs\' floor cells; the table is the maze\'s discs, ranges, passes and yields', () => {
        for (const [name, rules] of Object.entries(FIX)) {
            const p = pack(rules), t = unpackWorld(p.bytes), world = p.input.rooms.get('room'), room = t.rooms[0], ov = room.overlay;
            const num = (key) => { const [x, y] = key.split(',').map(Number); return y * world.width + x; };
            const cells = (bits) => Array.from({ length: world.width * world.height }, (_, c) => c).filter((c) => (bits[c >> 3] >> (c & 7)) & 1);
            const sorted = (keys) => [...keys].map(num).sort((a, b) => a - b);
            const floor = new Set(world.pulls.flatMap((q) => [...q.disc]).map(num).filter((c) => world.tiles[c] !== TILE_WALL));
            expect([...ov.cell].filter((_, i) => ov.kind[i] === KIND_PULL).sort((a, b) => a - b), name).toEqual([...floor].sort((a, b) => a - b));
            expect(room.pulls).toHaveLength(world.pulls.length);
            world.pulls.forEach((q, i) => {
                const r = room.pulls[i], keys = (shift) => r.steps.flatMap(({ cell, mask }) => [0, 1, 2, 3].filter((d) => (mask >> (d + shift)) & 1)
                    .map((d) => `${cell - [-world.width, 1, world.width, -1][d]}>${cell}`)).sort();
                const steps = (set) => [...set].map((k) => k.split('>').map(num).join('>')).sort();
                expect([r.x, r.y]).toEqual([q.x, q.y]);
                expect(cells(r.disc)).toEqual(sorted(q.disc));
                expect(cells(r.range)).toEqual(sorted(q.range ?? q.disc));
                expect(keys(0)).toEqual(steps(q.passes));
                expect(keys(4)).toEqual(steps(q.yields));
            });
        }
    });

    it('the dots are orange while the traps can pull and dark while they cannot, in one palette byte place; without a pull: no table, no orange', () => {
        const p = pack(FIX.pass), t = unpackWorld(p.bytes), live = t.art.armedPalettes, inert = t.art.palettes;
        const differ = [...live].flatMap((c, i) => (c === inert[i] ? [] : [[inert[i], c]]));
        expect(differ.length).toBeGreaterThan(0);
        expect(new Set(differ.map(String))).toEqual(new Set([String([quantise([0, 0, 0]), quantise(parseCssColour(COLORS.pullLive))])]));
        expect([...live, ...inert]).not.toContain(PULL_COLOUR);
        const bare = structuredClone(FIX.pass);
        delete payloadOf(bare).pulls;
        delete payloadOf(bare).obstacleLib.pull_gate;
        const plain = pack(bare);
        const r = roomRecordAt(plain.bytes, 1), u = unpackWorld(plain.bytes);
        expect(r.table(r.at + 26)).toBe(0);
        expect(u.rooms[0].pulls).toEqual([]);
        expect(u.art.armedPalettes).toEqual(u.art.palettes.slice(0, 16));
        expect(plain.bytes).toEqual(packS9(bare, S15_FEATURES).bytes); // the engine's new feature changes no other world
    });

    it('the dots: the share of a cell the page tints, more where discs overlap', () => {
        const share = (n) => pullDotPixels(n).length / LOOK_PX ** 2;
        for (const n of [1, 2, 3]) expect(Math.abs(share(n) - (1 - (1 - PULL_ALPHA) ** n))).toBeLessThanOrEqual(1 / 16);
        expect(share(2)).toBeGreaterThan(share(1));
        const looks = pack(FIX.two).art.looks.filter((l) => l.source === 'pull');
        expect(new Set(looks.map((l) => l.discs))).toEqual(new Set([0, 1, 2]));
        expect(looks.filter((l) => l.trap)).toHaveLength(1); // both traps look the same
    });
});

describe('what the engine does not play is refused by name', () => {
    const one = (mutate) => { const r = pullRules(REEL_ROOM, [trap(6, 3, [[5, 3], [4, 3]])]); mutate(payloadOf(r)); return { r: r.preset_sidecars['1'].room }; };
    const missing = (sc) => [...new Set(worldFeatures(sc).map((f) => f.feature))].filter((f) => !S17_FEATURES.includes(f));

    it('an engine without `pulls`; one with it takes the room', () => {
        expect(() => checkWorldFeatures(one(() => {}), S15_FEATURES)).toThrow(/room r uses pulls/);
        expect(missing(one(() => {}))).toEqual([]);
    });

    it('each limit by its own name', () => {
        const at = (x, y) => ({ x, y });
        const cases = [
            ['pull:period', (p) => { p.pulls[0].period = 3; }],
            ['pulls:count', (p) => { p.pulls = Array.from({ length: MAX_ROOM_PULLS + 1 }, () => p.pulls[0]); }],
            ['pulls:two_gates', (p) => {
                p.obstacleLib.other = { ...p.obstacleLib.pull_gate, id: 'other', clear_rule: { rule: 'Has', args: { item_name: 'Victory' } } };
                p.pulls.push({ ...trap(1, 4, [[2, 4]]), gate: 'other' });
            }],
            ['pulls:room', (p) => { p.buttons = [{ ...at(1, 4), id: 'b' }]; p.buttonLib = { b: { kind: 'button', holds: 'sw' } }; }],
            ['pulls:cell', (p) => { p.items.push({ ...at(6, 3), id: KEY, locationName: 'on the trap' }); }],
            ['pulls:cell', (p) => { p.items.push({ ...at(5, 3), id: KEY, locationName: 'in the disc' }); }],
            ['pulls:cell', (p) => { p.exits.push({ ...at(6, 3), exit_id: 'out', exitName: 'out', targetRegion: 'r' }); }],
        ];
        for (const [name, mutate] of cases) expect(missing(one(mutate)), name).toEqual([name]);
        // the same clearance under another id is one gate (the Seedling levels name one a trap)
        expect(missing(one((p) => { p.obstacleLib.other = { ...p.obstacleLib.pull_gate, id: 'other' }; p.pulls.push({ ...trap(1, 4, [[2, 4]]), gate: 'other' }); }))).toEqual([]);
        expect(MAX_ROOM_PULLS).toBe(8); // the state keeps one armed bit a trap in a byte
    });

    it('no Seedling level has one of them: every level with a pull packs, as it is and with the page\'s marks', () => {
        for (const rules of [playthroughRules(), markedPlaythroughRules()]) {
            const sc = rules.preset_sidecars['1'];
            const levels = [...new Set(Object.entries(sc).filter(([, s]) => s.playable_payload?.pulls?.length).map(([n]) => n.split('__')[0]))];
            expect(levels.length).toBeGreaterThan(0);
            expect(new Set(s17Levels(rules))).toEqual(new Set(levels));
            for (const L of levels) expect(unpackWorld(pack(levelRules(rules, L)).bytes).rooms.some((r) => r.pulls.length > 0), L).toBe(true);
        }
    });

});

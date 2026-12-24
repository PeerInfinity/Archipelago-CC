/**
 * nes-maze-rom S15: ARROW TRAPS in the converter and the packed model (⚖ the maintainer 2026-12-20 2817a95a "All as
 * recommended."; packedStepper.js, the S15 section). The packed step equals the maze's over every reachable state × input
 * × inventory of the built rooms; what the engine does not play is refused by name; a world without a trap packs no lane
 * and no second palette. The ROM's side is romArrowTraps.test.js; the Seedling levels are
 * sharedWorldLevels.slow.test.js and romArrowTraps.test.js.
 */
import { describe, expect, it } from 'vitest';
import { armedTraps, createState, standsInArmedLane, step, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { KIND_LANE, LANE_UNLESS } from './dataFormat.js';
import { LANE_ALPHA, LANE_ARMED_NES, LANE_COLOUR, laneDotPixels, LOOK_PX } from './chr.js';
import { checkWorldFeatures, worldFeatures } from './features.js';
import { arrive, IN_USE, lanesArmed, stepPacked } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { loopWalks, packS9, playthroughRules, S15_FEATURES, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { blockPayload } from './blockWorld.testkit.js';
import { addTraps, laneCells, LATCH_EVENT, line, MIXED_ROOM, PUSH_ROW, SPEAR, trapFixtureRules, withoutLanes } from './trapWorld.testkit.js';

const FIX = trapFixtureRules();
const pack = (rules) => packS9(rules, S15_FEATURES);

describe('the packed step = the maze\'s, over every reachable state × input × inventory', () => {
    for (const [name, rules] of Object.entries(FIX)) {
        it(`${name}: 0 divergences, and lanes refuse steps the same tables without them take`, () => {
            const packed = { ...pack(rules), rules };
            const { n, divergences, capped } = sharedDifferential(packed);
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.states).toBeGreaterThan(1);
            const t = unpackWorld(packed.bytes);
            expect(sharedDifferentialRefusals(t)).toBeGreaterThan(0);
        }, 120_000);
        it(`${name}: the engine loop's seeded walks, hosted and vanilla`, () => {
            for (const vanilla of [false, true]) expect(loopWalks(rules, pack(rules), { walks: 4, inputs: 200, vanilla }).moves).toBeGreaterThan(0);
        }, 60_000);
    }
});

/** How many (state, input) a lane alone refuses, over the states of every item held. */
function sharedDifferentialRefusals(t) {
    const bare = withoutLanes(t), counts = new Uint8Array(t.itemCount + 1).fill(1);
    let refused = 0;
    for (const full of [false, true]) {
        const inv = full ? counts : new Uint8Array(t.itemCount + 1);
        const key = (s) => [s.x, s.y, s.facing, s.broken, s.blocks, s.latched].join('|');
        const s0 = arrive(t, t.startEntrance, 0, inv), seen = new Set([key(s0)]), queue = [s0];
        while (queue.length) {
            const s = queue.shift(), actions = t.rooms[s.room - 1].actions.length;
            for (let k = 0; k < IN_USE + actions; k++) {
                const r = stepPacked(t, s, k, inv);
                if (!r) { if (stepPacked(bare, s, k, inv)) refused += 1; continue; }
                if (r.exit) continue;
                r.room = s.room;
                if (!seen.has(key(r))) { seen.add(key(r)); queue.push(r); }
            }
        }
    }
    return refused;
}

describe('what a lane asks, case by case (the maze\'s `armedTrapAt`)', () => {
    const ids = (rules) => { const p = pack(rules); const t = unpackWorld(p.bytes); return { p, t, counts: new Uint8Array(t.itemCount + 1) }; };
    const E = 1, S = 2, W = 3;
    /** the maze's answer to the same inputs: null once a step is refused */
    const maze = (p, inputs, inv = []) => {
        const world = [...p.input.rooms.values()][0];
        let s = { ...createState(world), inventory: new Set(inv) };
        for (const i of inputs) { s = step(world, s, i); if (!s) return null; }
        return { x: s.player_pos.x, y: s.player_pos.y, safe: !standsInArmedLane(world, s) };
    };
    const walk = (t, counts, inputs) => {
        let s = arrive(t, t.startEntrance, 0, counts);
        for (const i of inputs) { s = stepPacked(t, s, i, counts); if (!s) return null; s.room = 1; }
        return s;
    };

    it('the state after the step decides: a push that arms the lane is taken from outside it, and the lane is shut then', () => {
        const { p, t, counts } = ids(FIX.push_arms);
        const pushed = walk(t, counts, [E, E, E]); // the block onto the button, the player beside it
        expect(lanesArmed(t, pushed, counts)).toBe(true);
        const past = walk(t, counts, [E, E, E, E]); // the block off it, into the lane's cell; the player on the button
        expect(lanesArmed(t, past, counts)).toBe(true);
        expect(walk(t, counts, [E, E, E, E, S])).not.toBeNull(); // off the button, outside the lane: silent
        // off the button INTO the lane: the button is up after the step, so the lane is silent: taken
        const into = walk(t, counts, [E, E, E, E, E]);
        expect(into).not.toBeNull();
        expect(lanesArmed(t, into, counts)).toBe(false);
        expect(maze(p, ['E', 'E', 'E', 'E', 'E'])).toMatchObject({ x: into.x, y: into.y, safe: true });
    });

    it('a use that would leave the player in an armed lane is refused whole: the pushed block stays', () => {
        const { p, t, counts } = ids(FIX.spear);
        counts[p.ids.items.get(SPEAR)] = 1;
        const at = (x, y, facing) => ({ ...arrive(t, t.startEntrance, 0, counts), x, y, facing });
        const block = t.rooms[0].blocks[0].cell;
        for (const x of [1, 2]) {
            const s = at(x, 2, E); // in the lane, facing the block on the button
            expect(lanesArmed(t, s, counts)).toBe(false);
            expect(stepPacked(t, s, IN_USE, counts)).toBeNull();
            expect(stepPacked(withoutLanes(t), s, IN_USE, counts).blocks[0]).toBe(block + 1);
            expect(s.blocks[0]).toBe(block);
        }
        // a use that moves nothing is never a lane's business, even in an armed one
        const away = { ...at(1, 2, W), blocks: Uint16Array.from(arrive(t, 1, 0, counts).blocks).fill(block + 2, 0, 1) };
        expect(lanesArmed(t, away, counts)).toBe(true);
        expect(stepPacked(t, away, IN_USE, counts)).not.toBeNull();
    });

    it('a latch whose event item is carried arms the lane from the first step of the visit', () => {
        const { p, t, counts } = ids(FIX.latch_event);
        const s = arrive(t, t.startEntrance, 0, counts);
        expect(lanesArmed(t, s, counts)).toBe(false);
        counts[p.ids.items.get(LATCH_EVENT)] = 1;
        expect(lanesArmed(t, s, counts)).toBe(true);
        expect(maze(p, ['S', 'E', 'E', 'E', 'E'], [LATCH_EVENT])).toBeNull();
        expect(walk(t, counts, [S, E, E, E])).not.toBeNull();
        expect(walk(t, counts, [S, E, E, E, E])).toBeNull();
    });
});

describe('the converter', () => {
    it('the lane entries are the lanes\' floor cells, each with the group\'s token and how it fires', () => {
        for (const [name, rules] of Object.entries(FIX)) {
            const p = pack(rules), t = unpackWorld(p.bytes), world = p.input.rooms.get('room');
            const want = [...world.trapLanes.keys()].map((k) => k.split(',').map(Number)).map(([x, y]) => y * world.width + x)
                .filter((c) => world.tiles[c] !== TILE_WALL).sort((a, b) => a - b);
            const room = t.rooms[p.ids.regions.get('room') - 1], ov = room.overlay;
            expect([...laneCells(room)].sort((a, b) => a - b), name).toEqual(want);
            const group = world.trapLib.trap, token = p.ids.tokens.get(group.active);
            for (let i = 0; i < ov.n; i++) if (ov.kind[i] === KIND_LANE) expect(ov.arg[i]).toBe(token + (group.fires === 'unless_active' ? LANE_UNLESS : 0));
        }
    });

    it('a world with a trap has a second background palette that differs in the lanes\' dots alone; without one the two are the same', () => {
        const t = unpackWorld(pack(FIX.mixed_arms).bytes);
        const armed = t.art.armedPalettes, silent = t.art.palettes;
        expect(armed).toHaveLength(16);
        const differ = [...armed].flatMap((c, i) => (c === silent[i] ? [] : [[i, c]]));
        expect(differ.length).toBeGreaterThan(0);
        expect(new Set(differ.map(([, c]) => c))).toEqual(new Set([LANE_ARMED_NES]));
        expect([...silent, ...armed]).not.toContain(LANE_COLOUR); // the converter's own colour never reaches the ROM
        const bare = structuredClone(FIX.mixed_arms), p = bare.preset_sidecars['1'].room.playable_payload;
        delete p.traps;
        delete p.trapLib;
        const plain = unpackWorld(pack(bare).bytes);
        expect(plain.art.armedPalettes).toEqual(plain.art.palettes.slice(0, 16));
        expect(plain.rooms.some((r) => laneCells(r).size > 0)).toBe(false);
        expect(packS9(bare).bytes).toEqual(pack(bare).bytes); // the engine's new feature changes no other world
    });

    it('the dots: the share of a cell the maze page tints, spread evenly (every 4 × 4 block the same)', () => {
        const dots = laneDotPixels();
        expect(Math.abs(dots.length / LOOK_PX ** 2 - LANE_ALPHA)).toBeLessThanOrEqual(1 / 32);
        const blocks = new Map();
        for (const [x, y] of dots) { const k = `${x >> 2},${y >> 2}`; blocks.set(k, [...(blocks.get(k) ?? []), (y & 3) * 4 + (x & 3)]); }
        expect(blocks.size).toBe(16);
        expect(new Set([...blocks.values()].map((v) => v.sort().join())).size).toBe(1);
        expect(COLORS.laneArmed).toMatch(/^#/);
    });
});

describe('what the engine does not play is refused by name', () => {
    const payload = (mutate, rows = PUSH_ROW) => { const p = addTraps(blockPayload(rows), [line(6, 1, 6, 3)]); mutate?.(p); return { r: { substrate: 'maze', playable_payload: p } }; };
    const missing = (sc) => {
        const have = new Set(S15_FEATURES);
        return [...new Set(worldFeatures(sc).map((f) => f.feature))].filter((f) => !have.has(f));
    };
    const second = (entry) => (p) => {
        p.traps.push({ x: 1, y: 2, id: 'two', label: 'two', lane: line(1, 2, 5, 2) });
        p.trapLib.two = { ...p.trapLib.trap, ...entry };
    };

    it('an engine without `arrow_traps` refuses the room; one with it takes it', () => {
        expect(() => checkWorldFeatures(payload(), S15_FEATURES.filter((f) => f !== 'arrow_traps'))).toThrow(/room r uses arrow_traps/);
        expect(missing(payload())).toEqual([]);
    });

    it('two groups of traps in a room: other tokens, or armed the other way; two traps of one group are fine', () => {
        const held = (p) => { p.buttons.push({ x: 1, y: 3, id: 'button_L' }); };
        expect(missing(payload((p) => { second({ active: 'sw_L' })(p); held(p); }))).toEqual(['arrow_traps:two_groups']);
        expect(missing(payload(second({ fires: 'unless_active' })))).toEqual(['arrow_traps:two_groups']);
        expect(missing(payload(second({})))).toEqual([]);
        expect(() => checkWorldFeatures(payload(second({ fires: 'unless_active' })), S15_FEATURES))
            .toThrow(/room r uses arrow_traps:two_groups \(2 groups of traps: "sw_0" while_active, "sw_0" unless_active\)/);
    });

    it('a token no button of the room holds; a trap off its own lane or in a wall; a key of a trap the engine does not read', () => {
        expect(missing(payload((p) => { p.trapLib.trap.active = 'sw_9'; }))).toEqual(['arrow_traps:token']);
        expect(missing(payload((p) => { p.buttons = []; }))).toContain('arrow_traps:token');
        expect(missing(payload((p) => { Object.assign(p.traps[0], { x: 1, y: 1 }); }))).toEqual(['arrow_traps:cell']);
        expect(missing(payload((p) => { p.traps[0].lane.unshift({ x: 6, y: 0 }); p.traps[0].y = 0; }))).toEqual(['arrow_traps:cell']);
        expect(missing(payload((p) => { p.trapLib.trap.period = 3; }))).toEqual(['trap:period']);
    });

    it('a trap whose token has the name of an item the player can carry (the maze would count it as held): an AP item, an event item', () => {
        // the maze: with the item carried the lane is armed, nobody on the button
        const named = structuredClone(FIX.push_arms), p = named.preset_sidecars['1'].room.playable_payload;
        const world = [...pack(named).input.rooms.values()][0];
        expect(armedTraps(world, { ...createState(world), inventory: new Set(['sw_0']) })).toEqual([true]);
        expect(armedTraps(world, { ...createState(world), inventory: new Set() })).toEqual([false]);
        p.items.push({ x: 2, y: 3, id: 'sw_0', locationName: 'spot' });
        p.itemLib.sw_0 = { kind: 'item' };
        named.regions['1'].room.locations.push({ name: 'spot', id: 77, item: { name: 'sw_0', player: 1 } });
        named.items['1'].sw_0 = { name: 'sw_0', id: 1077, groups: [], advancement: true };
        named.itempool_counts['1'].sw_0 = 1;
        expect(() => pack(named)).toThrow(/room room button button_0 holds "sw_0", which is also an AP item/);

        const event = structuredClone(FIX.latch_event), q = event.preset_sidecars['1'].room.playable_payload;
        q.buttonLib.button_L.holds = LATCH_EVENT;
        q.trapLib.trap.active = LATCH_EVENT;
        expect(() => pack(event)).toThrow(/room room button button_L holds "F flag: trap latch pressed", which is also an event item/);
    });

    it('every Seedling level with a trap packs, or is refused for something that is no trap', () => {
        const rules = playthroughRules(), sc = rules.preset_sidecars['1'];
        const levels = [...new Set(Object.entries(sc).filter(([, s]) => s.playable_payload?.traps?.length).map(([n]) => n.split('__')[0]))];
        expect(levels.length).toBeGreaterThan(0);
        const packed = levels.filter((L) => {
            try { return laneCells(unpackWorld(pack(levelRules(rules, L)).bytes).rooms.find((r) => laneCells(r).size > 0)).size > 0; } catch (e) {
                expect(e.message, L).toMatch(/obstacle:kind=|struck_tokens/);
                return false;
            }
        });
        expect(packed.length).toBeGreaterThan(0);
    });

    it('the mixed room puts a lane on every kind of cell', () => {
        const p = pack(FIX.mixed_arms), looks = p.art.looks.filter((l) => l.source === 'lane');
        expect(new Set(looks.map((l) => l.base))).toEqual(new Set(['floor', 'exit', 'entrance']));
        expect(new Set(looks.map((l) => l.trap))).toEqual(new Set([true, false]));
        expect(MIXED_ROOM.join('')).toMatch(/>>/);
    });
});

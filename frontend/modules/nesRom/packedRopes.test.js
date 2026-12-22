/**
 * nes-maze-rom S20: ROPES, LIGHT POLES and doors another place's event opens, in the converter and the packed model (⚖ the
 * maintainer 2026-12-21; the rule: packedStepper.js, the split: strikeTokens.js). The packed step equals the maze's over
 * every reachable state × input × inventory of the built rooms; what the engine does not play is refused by name. The
 * ROM's side is romRopes.test.js; the Seedling levels are sharedWorldLevels.slow.test.js and romRopes.test.js.
 */
import { describe, expect, it } from 'vitest';
import { COLORS } from '../mazeRoom/mazeRoomRender.js';
import { createState, step, turnInput, useInput } from '../mazeRoom/mazeRoomEngine.js';
import { KIND_GATE } from './dataFormat.js';
import { worldFeatures } from './features.js';
import { arrive, IN_TURN, IN_USE, stepPacked } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { SPEAR } from './blockWorld.testkit.js';
import { loopWalks, markedPlaythroughRules, packS9, playthroughRules, S17_FEATURES, S20_FEATURES, s20Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { DOOR_COLOUR, ELSEWHERE_EVENT, POLE_COLOUR, POLE_EVENT, ROPE_COLOUR, ROPE_EVENT, ropeFixtureRules } from './ropeWorld.testkit.js';

const FIX = ropeFixtureRules();
const pack = (rules) => packS9(rules, S20_FEATURES);
const payloadOf = (rules) => rules.preset_sidecars['1'].room.playable_payload;
const E = 1, S = 2;

describe('the packed step = the maze\'s, over every reachable state × input × inventory', () => {
    for (const [name, rules] of Object.entries(FIX)) {
        it(`${name}: 0 divergences, and the engine loop's seeded walks, hosted and vanilla`, () => {
            const p = pack(rules), { n, divergences, capped } = sharedDifferential({ ...p, rules });
            expect(divergences.slice(0, 5)).toEqual([]);
            expect(capped).toBe(false);
            expect(n.opens > 0).toBe(!['pole_elsewhere', 'door'].includes(name)); // these two report nothing
            for (const vanilla of [false, true]) expect(loopWalks(rules, p, { walks: 6, inputs: 200, vanilla }).moves).toBeGreaterThan(0);
        }, 60_000);
    }
});

describe('the converter', () => {
    it('a token only its own obstacle reads is not packed: the gate asks for the event; any other is held by a struck button', () => {
        for (const [name, rules] of Object.entries(FIX)) {
            const p = pack(rules), room = unpackWorld(p.bytes).rooms[0], tokens = (p.manifest.tokens ?? []).map((t) => t.name);
            const own = ['rope', 'pole', 'door'].includes(name);
            expect(tokens.length > 0, name).toBe(!own);
            expect(room.buttons.length > 0, name).toBe(!own);
            for (const b of room.buttons) {
                expect(room.rocks[b.rock].atCell, name).toBe(b.cell);
                expect(b).toMatchObject({ latch: false, check: 0 });
            }
        }
        const rules = pack(FIX.rope).manifest.gates.map((g) => JSON.stringify(g.rule));
        expect(rules).toEqual([JSON.stringify({ rule: 'Has', args: { item_name: ROPE_EVENT } })]);
    });

    it('its own event is a check with no cell; an event of another place is an item only', () => {
        const of = (rules) => { const m = pack(rules).manifest; return [m.locations.filter((l) => l.opens === 'event').map((l) => l.name), m.items.filter((i) => i.event).map((i) => i.name)]; };
        expect(of(FIX.pole)).toEqual([[POLE_EVENT], [POLE_EVENT]]);
        expect(of(FIX.pole_elsewhere)).toEqual([[], [ELSEWHERE_EVENT]]);
    });

    it('the looks: a rope and a pole are the plain square of their colour, the door an event opens is the red of a shut exit', () => {
        const look = (rules, id) => {
            const p = pack(rules), t = unpackWorld(p.bytes), ov = t.rooms[0].overlay, o = payloadOf(rules).obstacles.find((c) => c.id === id);
            const i = [...ov.cell].findIndex((c, k) => c === o.y * t.rooms[0].width + o.x && ov.kind[k] === KIND_GATE);
            return p.art.looks[ov.arg2[i] - 1];
        };
        expect(look(FIX.rope, 'rope')).toMatchObject({ source: 'colour', colour: ROPE_COLOUR, letter: null });
        expect(look(FIX.pole, 'pole')).toMatchObject({ source: 'colour', colour: POLE_COLOUR, letter: null });
        const red = look(FIX.door, 'door_event');
        expect(JSON.stringify(red)).toContain(COLORS.exitBlocked);
        expect(JSON.stringify(red)).not.toContain(DOOR_COLOUR);
        // the same gate without the name of its event has no look, as before
        const plain = structuredClone(FIX.door);
        delete payloadOf(plain).obstacleLib.door_event.opened_by;
        expect(look(plain, 'door_event')).toBeUndefined();
    });

    it('refused by name', () => {
        const missing = (rules, mutate) => {
            const r = structuredClone(rules);
            mutate(payloadOf(r));
            return [...new Set(worldFeatures(r.preset_sidecars['1']).map((f) => f.feature))].filter((f) => !S20_FEATURES.includes(f));
        };
        expect(missing(FIX.rope, () => {})).toEqual([]);
        expect(missing(FIX.rope, (p) => { p.obstacleLib.rope.events = [{ name: 'another' }]; })).toEqual(['obstacle:events_stacked']);
        expect(missing(FIX.door, (p) => { p.obstacleLib.door_event.activates = 'sw'; })).toEqual(['obstacle:activates']);
        expect(missing(FIX.door, (p) => { p.obstacleLib.door_event.event = 'E'; })).toEqual(['obstacle:event']);
        expect(missing(FIX.rope_silences, (p) => { p.trapLib.trap.active = 'sw_other'; })).toEqual(['arrow_traps:token']);
        expect(() => packS9(FIX.rope, S17_FEATURES)).toThrow(/uses struck_tokens/);
        const clash = structuredClone(FIX.pole_door);
        clash.items['1'].lit = { name: 'lit', id: 5000 };
        expect(() => pack(clash)).toThrow(/activates "lit", which is also an item/);
    });

    it('a rope the maze page remembers is an event of its own name, and stays cut for the visit after', () => {
        const rules = structuredClone(FIX.rope_silences);
        const entry = payloadOf(rules).obstacleLib.rope;
        delete entry.event;
        entry.memory = true;
        rules.regions['1'].room.locations = rules.regions['1'].room.locations.filter((l) => l.name !== ROPE_EVENT);
        const m = pack(rules).manifest;
        expect(m.locations.filter((l) => l.opens).map((l) => l.opens)).toEqual(['memory']);
        const { divergences, n } = sharedDifferential({ ...pack(rules), rules });
        expect(divergences.slice(0, 3)).toEqual([]);
        expect(n.opens).toBeGreaterThan(0);
    });
});

describe('case by case: a use that cuts the rope and moves a block, standing in a lane', () => {
    const both = (rules, inputs) => {
        const p = pack(rules), t = unpackWorld(p.bytes), world = p.input.rooms.get('room'), counts = new Uint8Array(t.itemCount + 1);
        counts[p.ids.items.get(SPEAR)] = 1;
        const inv = new Set([SPEAR]);
        let s = arrive(t, t.startEntrance, 0, counts), js = createState(world);
        for (const i of inputs) {
            const next = stepPacked(t, s, i, counts), n = step(world, js, i >= IN_USE ? useInput('spear') : turnInput('NESW'[i - IN_TURN]), inv);
            expect(next === null).toBe(n === null);
            if (!next) return { refused: true, broken: s.broken[0], blocks: [...s.blocks].slice(0, 2) };
            s = { ...next, room: 1 };
            js = n;
        }
        return { refused: false, broken: s.broken[0], blocks: [...s.blocks].slice(0, 2) };
    };
    const start = both(FIX.rope_silences, []).blocks;

    it('the lane as the cut leaves it: silent, the use is taken; armed, the whole use is refused and the rope stays', () => {
        const cut = both(FIX.rope_silences, [IN_TURN + E, IN_USE]);
        expect(cut).toMatchObject({ refused: false, broken: 1 });
        expect(cut.blocks).not.toEqual(start);
        expect(both(FIX.rope_arms, [IN_TURN + E, IN_USE])).toEqual({ refused: true, broken: 0, blocks: start });
    });

    it('a use that only moves a block is judged by the lane as it is', () => {
        expect(both(FIX.rope_silences, [IN_TURN + S, IN_USE])).toEqual({ refused: true, broken: 0, blocks: start });
        expect(both(FIX.rope_arms, [IN_TURN + S, IN_USE]).refused).toBe(false);
    });
});

describe('the Seedling levels', () => {
    it('every level packs but those over the room limit, as it is and with the page\'s marks', () => {
        for (const rules of [playthroughRules(), markedPlaythroughRules()]) {
            const sc = rules.preset_sidecars['1'], levels = [...new Set(Object.keys(sc).map((n) => n.split('__')[0]))];
            const big = new Set(levels.filter((L) => worldFeatures(Object.fromEntries(Object.entries(sc).filter(([n]) => n.split('__')[0] === L))).some((f) => f.feature === 'room_size')));
            const refused = levels.filter((L) => { try { pack(levelRules(rules, L)); return false; } catch { return true; } });
            expect(refused).toEqual([...big]);
        }
    }, 120_000);

    it('seeded walks of the engine loop on the levels this slice adds, crossings answered ARRIVE and STAY', () => {
        expect(s20Levels().length).toBeGreaterThan(0);
        for (const L of s20Levels()) {
            const rules = levelRules(playthroughRules(), L), p = pack(rules);
            loopWalks(rules, p, { walks: 8, inputs: 300, vanilla: false, give: rules.granted });
            loopWalks(rules, p, { walks: 4, inputs: 300, vanilla: true, give: rules.granted });
        }
    }, 120_000);
});

/**
 * S7 acceptance 1 (the JS half): over EVERY reachable (position, facing, broken rocks) of every strike fixture, every
 * input `step` takes on an item-action world (the four moves, TURN_<d>, USE:<id> for each action, WAIT) and every
 * inventory of the actions' items (passed to `step` as `inventoryOverride`), the packed stepper equals
 * `mazeRoomEngine.step`: refusal, position, turn, facing and the broken set. A refused move turns the player in both
 * (`facingAfterBump` ⇔ `engineInput`). Then the engine loop in VANILLA (its own pickups) against `step` without an
 * override, on seeded random walks.
 */
import { describe, expect, it } from 'vitest';
import {
    createState, facingAfterBump, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step, turnInput, useInput,
} from '../mazeRoom/mazeRoomEngine.js';
import { FACING_NAMES, NO_FACING, packWorld, unpackWorld } from './packWorld.js';
import {
    arrive, createEngine, engineArrive, engineInput, IN_E, IN_N, IN_S, IN_TURN, IN_USE, IN_W, IN_WAIT, stepPacked,
} from './packedStepper.js';
import { STRIKE_ITEMS, strikeFixtureRules } from './itemActionWorld.testkit.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

export const S7_FEATURES = ['walls', 'moves', 'rule_gates', 'items_locations', 'exits', 'item_actions'];
const packFixture = (rules) => packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures: S7_FEATURES });

const MOVES = [[INPUT_N, IN_N], [INPUT_E, IN_E], [INPUT_S, IN_S], [INPUT_W, IN_W]];

/** The maze input ↔ packed input pairs of a room (its actions in the data's order, which is the sorted ids). */
export function roomInputs(world) {
    const ids = Object.keys(world.actionLib ?? {}).sort();
    return [
        ...MOVES,
        ...FACING_NAMES.map((f, d) => [turnInput(f), IN_TURN + d]),
        ...ids.map((id, k) => [useInput(id), IN_USE + k]),
        [INPUT_WAIT, IN_WAIT],
    ];
}

/** The maze's `broken` (sorted posKeys) of a packed broken bit set. */
export function brokenKeys(room, broken) {
    const out = [];
    room.rocks.forEach((r, i) => {
        if ((broken[i >> 3] >> (i & 7)) & 1) out.push(posKey(r.atCell % room.width, Math.floor(r.atCell / room.width)));
    });
    return out.sort();
}

function* subsets(names) {
    for (let m = 0; m < 1 << names.length; m++) yield names.filter((_, i) => (m >> i) & 1);
}

/** The exhaustive leg: returns counts and divergences. */
export function strikeDifferential(packed) {
    const { bytes, input, ids } = packed;
    const t = unpackWorld(bytes);
    const divergences = [];
    let transitions = 0, refusals = 0, bumps = 0, strikes = 0, states = 0;
    for (const [roomName, world] of input.rooms) {
        const roomId = ids.regions.get(roomName);
        const room = t.rooms[roomId - 1];
        const inputs = roomInputs(world);
        const actionItems = STRIKE_ITEMS.filter((n) => ids.items.has(n));
        for (const held of subsets(actionItems)) {
            const counts = new Uint8Array(t.itemCount + 1);
            for (const n of held) counts[ids.items.get(n)] = 1;
            const inv = new Map(held.map((n) => [n, 1]));
            const start = { room: roomId, x: world.entrance.x, y: world.entrance.y, turn: 0,
                facing: room.startFacing, broken: new Uint8Array(4) };
            const key = (s) => `${s.x},${s.y},${s.facing},${s.broken.join('.')}`;
            const seen = new Set([key(start)]);
            const queue = [start];
            while (queue.length) {
                const s = queue.shift();
                states++;
                const js0 = createState(world);
                js0.player_pos = { x: s.x, y: s.y };
                js0.facing = FACING_NAMES[s.facing];
                js0.broken = brokenKeys(room, s.broken);
                for (const [jsIn, pkIn] of inputs) {
                    transitions++;
                    const where = `${roomName} (${s.x},${s.y}) f${FACING_NAMES[s.facing]} broken[${js0.broken}] ${jsIn} held[${held}]`;
                    const js = step(world, js0, jsIn, inv);
                    const pk = stepPacked(t, s, pkIn, counts);
                    if ((js === null) !== (pk === null)) { divergences.push(`${where}: step ${js ? 'takes' : 'refuses'}, packed ${pk ? 'takes' : 'refuses'}`); continue; }
                    if (js === null) {
                        refusals++;
                        // the bump: the engine loop turns a refused move's player (facingAfterBump)
                        const faced = facingAfterBump(js0, jsIn);
                        if (faced) {
                            bumps++;
                            const e = createEngine(t, true);
                            Object.assign(e, { room: roomId, x: s.x, y: s.y, facing: s.facing, broken: s.broken, counts });
                            engineInput(t, e, pkIn);
                            if (FACING_NAMES[e.facing] !== faced.facing) divergences.push(`${where}: bump faces ${faced.facing}, engine ${FACING_NAMES[e.facing]}`);
                        }
                        continue;
                    }
                    const pkBroken = brokenKeys(room, pk.broken);
                    if (js.player_pos.x !== pk.x || js.player_pos.y !== pk.y || js.turn !== pk.turn
                        || js.facing !== FACING_NAMES[pk.facing] || js.broken.join(';') !== pkBroken.join(';')) {
                        divergences.push(`${where}: step → (${js.player_pos.x},${js.player_pos.y}) t${js.turn} f${js.facing} [${js.broken}], `
                            + `packed → (${pk.x},${pk.y}) t${pk.turn} f${FACING_NAMES[pk.facing]} [${pkBroken}]`);
                        continue;
                    }
                    if (pkBroken.length > js0.broken.length) strikes++;
                    const next = { room: roomId, x: pk.x, y: pk.y, turn: 0, facing: pk.facing, broken: pk.broken };
                    if (!seen.has(key(next))) { seen.add(key(next)); queue.push(next); }
                }
            }
        }
    }
    return { transitions, refusals, bumps, strikes, states, divergences };
}

/** Seeded VANILLA walks: the engine record (its own pickups, ROM_RULES) against `step` with no inventory override. */
export function strikeVanillaWalks(packed, { walks = 50, moves = 200, seed = 7 } = {}) {
    const { bytes, input, ids, manifest } = packed;
    const t = unpackWorld(bytes);
    let rnd = seed >>> 0;
    const next = () => { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; return rnd; };
    const divergences = [];
    let steps = 0;
    const itemName = new Map(manifest.items.map((it) => [it.id, it.name]));
    for (let w = 0; w < walks; w++) {
        const e = createEngine(t, true);
        engineArrive(t, e, t.startEntrance);
        const roomName = manifest.regions[e.room - 1].name;
        const world = input.rooms.get(roomName);
        const room = t.rooms[e.room - 1];
        const inputs = roomInputs(world);
        let js = createState(world);
        for (let m = 0; m < moves; m++) {
            const [jsIn, pkIn] = inputs[next() % inputs.length];
            steps++;
            const after = step(world, js, jsIn);
            const r = engineInput(t, e, pkIn);
            const held = [...e.counts].flatMap((c, id) => (c > 0 ? [itemName.get(id)] : [])).sort();
            const jsNext = after ?? (facingAfterBump(js, jsIn) ?? js);
            if ((after === null) !== (r === null) || jsNext.player_pos.x !== e.x || jsNext.player_pos.y !== e.y
                || jsNext.facing !== FACING_NAMES[e.facing] || jsNext.broken.join(';') !== brokenKeys(room, e.broken).join(';')
                || [...jsNext.inventory].sort().join(';') !== held.join(';')) {
                divergences.push(`walk ${w} move ${m} ${jsIn}: step (${jsNext.player_pos.x},${jsNext.player_pos.y}) f${jsNext.facing} `
                    + `[${jsNext.broken}] inv[${[...jsNext.inventory].sort()}] vs engine (${e.x},${e.y}) f${FACING_NAMES[e.facing]} `
                    + `[${brokenKeys(room, e.broken)}] inv[${held}]`);
                break;
            }
            js = jsNext;
        }
    }
    return { steps, divergences };
}

describe('the packed stepper strikes as `step` does (S7, data format 3)', () => {
    const fixtures = strikeFixtureRules();
    for (const [name, rules] of Object.entries(fixtures)) {
        it(`${name}: every reachable (position, facing, broken) × input × inventory equals step`, () => {
            const r = strikeDifferential(packFixture(rules));
            expect(r.divergences.slice(0, 5)).toEqual([]);
            expect(r.strikes).toBeGreaterThan(0);
            expect(r.bumps).toBeGreaterThan(0);
            expect(r.refusals).toBeGreaterThan(0);
            console.log(`[packedStrike] ${name}: ${r.states} states, ${r.transitions} transitions, ${r.refusals} refusals (${r.bumps} bumps), ${r.strikes} strikes, 0 divergences`);
        });
        it(`${name}: seeded VANILLA walks (the engine's own pickups) equal step`, () => {
            const r = strikeVanillaWalks(packFixture(rules));
            expect(r.divergences.slice(0, 3)).toEqual([]);
            console.log(`[packedStrike] ${name} vanilla: ${r.steps} steps, 0 divergences`);
        });
    }

    it('ARRIVE starts a fresh visit: the start facing (S) and nothing broken', () => {
        const p = packFixture(fixtures.rock_corridor);
        const t = unpackWorld(p.bytes);
        const s = arrive(t, t.startEntrance);
        expect(FACING_NAMES[s.facing]).toBe('S');
        expect([...s.broken]).toEqual([0, 0, 0, 0]);
    });

    it('a world without item actions has no facing: TURN and USE are refused, a move leaves facing NO_FACING', () => {
        const rules = fixtures.rock_corridor;
        const plain = structuredClone(rules);
        const payload = plain.preset_sidecars['1'].room.playable_payload;
        delete payload.action_lib;
        payload.obstacleLib.rock = { clear_set: [], color: '#7a6a55' };
        const t = unpackWorld(packWorld(plain, { art: nesArtSourcesSync(plain), engineFeatures: S7_FEATURES }).bytes);
        const s = arrive(t, t.startEntrance);
        expect(s.facing).toBe(NO_FACING);
        expect(t.actionNames).toBe(0);
        const counts = new Uint8Array(t.itemCount + 1);
        expect(stepPacked(t, s, IN_TURN, counts)).toBeNull();
        expect(stepPacked(t, s, IN_USE, counts)).toBeNull();
        expect(stepPacked(t, s, IN_E, counts).facing).toBe(NO_FACING);
    });
});

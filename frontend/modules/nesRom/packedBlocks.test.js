/**
 * S8 acceptance 1 (the JS half): over EVERY reachable (position, facing, blocks, latched, broken) of every block /
 * sink / button fixture (blockWorld.testkit.js, ported from the maze's own pictures), every input `step` takes there
 * and every inventory of the fixture's items (passed to `step` as `inventoryOverride`), the packed stepper equals
 * `mazeRoomEngine.step`: refusal, position, turn, facing, where each block stands (and its kind), the latched buttons
 * and the broken rocks. A refused move turns the player in both (`facingAfterBump` ⇔ `engineInput`). Then the engine
 * loop in VANILLA (its own pickups) against `step` without an override, on seeded random walks; and the per-visit
 * rule: ARRIVE is the room's own layout again (⚖ the maintainer 2026-12-14 31a25dc5: per-visit latches as the maze).
 */
import { describe, expect, it } from 'vitest';
import {
    createState, facingAfterBump, hasItemActions, hasLatches, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step,
    turnInput, useInput,
} from '../mazeRoom/mazeRoomEngine.js';
import { FACING_NAMES, NO_CELL, NO_FACING, packWorld, unpackWorld } from './packWorld.js';
import {
    arrive, createEngine, engineArrive, engineInput, IN_E, IN_N, IN_S, IN_TURN, IN_USE, IN_W, IN_WAIT, stepPacked,
} from './packedStepper.js';
import { blockFixtureRules } from './blockWorld.testkit.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { checkWorldFeatures } from './features.js';

export const S8_FEATURES = ['walls', 'moves', 'rule_gates', 'items_locations', 'exits', 'item_actions', 'blocks', 'block_sinks', 'buttons'];
export const packBlockFixture = (rules) => packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures: S8_FEATURES });

const MOVES = [[INPUT_N, IN_N], [INPUT_E, IN_E], [INPUT_S, IN_S], [INPUT_W, IN_W]];

function roomInputs(world) {
    if (!hasItemActions(world)) return [...MOVES, [INPUT_WAIT, IN_WAIT]];
    const ids = Object.keys(world.actionLib).sort();
    return [...MOVES, ...FACING_NAMES.map((f, d) => [turnInput(f), IN_TURN + d]), ...ids.map((id, k) => [useInput(id), IN_USE + k]), [INPUT_WAIT, IN_WAIT]];
}

const keyOf = (room, c) => posKey(c % room.width, Math.floor(c / room.width));

/** The maze's view of a packed S8 state: blocks (sorted posKeys), blockKinds (posKey → kind), latched (sorted posKeys). */
export function mazeView(world, room, s) {
    // the packed block i is the world's block on the room's laid cell i (kinds move with their block)
    const kinds = room.blocks.map((b) => world.blocks.get(keyOf(room, b.cell)));
    const blocks = [], blockKinds = {};
    for (let i = 0; i < room.blocks.length; i++) {
        if (s.blocks[i] === NO_CELL) continue;
        const k = keyOf(room, s.blocks[i]);
        blocks.push(k);
        blockKinds[k] = kinds[i];
    }
    const latched = [];
    room.buttons.forEach((b, i) => { if ((s.latched[i >> 3] >> (i & 7)) & 1) latched.push(keyOf(room, b.cell)); });
    const broken = [];
    room.rocks.forEach((r, i) => { if ((s.broken[i >> 3] >> (i & 7)) & 1) broken.push(keyOf(room, r.atCell)); });
    return { blocks: blocks.sort(), blockKinds, latched: latched.sort(), broken: broken.sort() };
}

/** The maze state of a packed state. */
function mazeState(world, room, s, inventory) {
    const js = createState(world);
    js.player_pos = { x: s.x, y: s.y };
    js.inventory = inventory;
    const v = mazeView(world, room, s);
    if (js.blocks !== undefined) js.blocks = v.blocks;
    if (js.blockKinds !== undefined) js.blockKinds = v.blockKinds;
    if (js.latched !== undefined) js.latched = v.latched;
    if (js.facing !== undefined) { js.facing = FACING_NAMES[s.facing]; js.broken = v.broken; }
    return js;
}

/** The fields to compare: the maze state's and the packed state's, in one shape. */
const sortedKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
function mazeFields(world, js) {
    return JSON.stringify({ x: js.player_pos.x, y: js.player_pos.y, facing: js.facing ?? null, blocks: js.blocks ?? [],
        kinds: world.blockLib ? sortedKeys(js.blockKinds) : null, latched: js.latched ?? [], broken: js.broken ?? [] });
}
function packedFields(world, room, s) {
    const v = mazeView(world, room, s);
    return JSON.stringify({ x: s.x, y: s.y, facing: s.facing === NO_FACING ? null : FACING_NAMES[s.facing], blocks: v.blocks,
        kinds: world.blockLib ? sortedKeys(v.blockKinds) : null, latched: hasLatches(world) ? v.latched : [], broken: hasItemActions(world) ? v.broken : [] });
}

function* subsets(names) {
    for (let m = 0; m < 1 << names.length; m++) yield names.filter((_, i) => (m >> i) & 1);
}

/** The exhaustive leg: every reachable packed state × input × inventory subset. */
export function blockDifferential(packed, { cap = 400000 } = {}) {
    const { bytes, input, ids } = packed;
    const t = unpackWorld(bytes);
    const divergences = [];
    const n = { states: 0, transitions: 0, refusals: 0, bumps: 0, pushes: 0, sinks: 0, latches: 0, strikePushes: 0 };
    for (const [roomName, world] of input.rooms) {
        const roomId = ids.regions.get(roomName);
        const room = t.rooms[roomId - 1];
        const inputs = roomInputs(world);
        const names = [...ids.items.keys()].filter((nm) => nm !== 'Victory').sort();
        for (const held of subsets(names)) {
            const counts = new Uint8Array(t.itemCount + 1);
            for (const nm of held) counts[ids.items.get(nm)] = 1;
            const inv = new Map(held.map((nm) => [nm, 1]));
            const start = arrive(t, t.startEntrance);
            // the start: ARRIVE ≡ createState (a latch stood on at once is latched)
            const js0 = createState(world);
            if (mazeFields(world, js0) !== packedFields(world, room, start)) divergences.push(`${roomName} start: ${mazeFields(world, js0)} vs ${packedFields(world, room, start)}`);
            const key = (s) => `${s.x},${s.y},${s.facing},${s.blocks.join('.')},${s.latched.join('.')},${s.broken.join('.')}`;
            const seen = new Set([key(start)]);
            const queue = [start];
            while (queue.length) {
                const s = queue.shift();
                n.states++;
                if (n.states > cap) throw new Error(`blockDifferential: over ${cap} states`);
                const jsS = mazeState(world, room, s, new Set());
                for (const [jsIn, pkIn] of inputs) {
                    n.transitions++;
                    const where = `${roomName} ${packedFields(world, room, s)} ${jsIn} held[${held}]`;
                    const js = step(world, jsS, jsIn, inv);
                    const pk = stepPacked(t, s, pkIn, counts);
                    if ((js === null) !== (pk === null)) { divergences.push(`${where}: step ${js ? 'takes' : 'refuses'}, packed ${pk ? 'takes' : 'refuses'}`); continue; }
                    if (js === null) {
                        n.refusals++;
                        const faced = facingAfterBump(jsS, jsIn);
                        if (faced) {
                            n.bumps++;
                            const e = createEngine(t, true);
                            Object.assign(e, { room: roomId, x: s.x, y: s.y, facing: s.facing, broken: s.broken, blocks: s.blocks, latched: s.latched, counts });
                            engineInput(t, e, pkIn);
                            if (FACING_NAMES[e.facing] !== faced.facing) divergences.push(`${where}: bump faces ${faced.facing}, engine ${FACING_NAMES[e.facing]}`);
                        }
                        continue;
                    }
                    if (js.turn !== pk.turn || mazeFields(world, js) !== packedFields(world, room, pk)) {
                        divergences.push(`${where}: step → ${mazeFields(world, js)} t${js.turn}, packed → ${packedFields(world, room, pk)} t${pk.turn}`);
                        continue;
                    }
                    const before = s.blocks.filter((c) => c !== NO_CELL).length, after = pk.blocks.filter((c) => c !== NO_CELL).length;
                    if (pk.blocks.join('.') !== s.blocks.join('.')) { n.pushes++; if (pkIn >= IN_USE) n.strikePushes++; }
                    if (after < before) n.sinks++;
                    if (pk.latched.join('.') !== s.latched.join('.')) n.latches++;
                    const next = { room: roomId, x: pk.x, y: pk.y, turn: 0, facing: pk.facing, broken: pk.broken, blocks: pk.blocks, latched: pk.latched };
                    if (!seen.has(key(next))) { seen.add(key(next)); queue.push(next); }
                }
            }
        }
    }
    return { ...n, divergences };
}

/** Seeded VANILLA walks: the engine record (its own pickups, ROM_RULES) against `step` with no inventory override. */
export function blockVanillaWalks(packed, { walks = 50, moves = 200, seed = 11 } = {}) {
    const { bytes, input, manifest } = packed;
    const t = unpackWorld(bytes);
    let rnd = seed >>> 0;
    const next = () => { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; return rnd; };
    const divergences = [];
    let steps = 0;
    const itemName = new Map(manifest.items.map((it) => [it.id, it.name]));
    for (let w = 0; w < walks; w++) {
        const e = createEngine(t, true);
        engineArrive(t, e, t.startEntrance);
        const world = input.rooms.get(manifest.regions[e.room - 1].name);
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
            if ((after === null) !== (r === null) || mazeFields(world, jsNext) !== packedFields(world, room, e)
                || [...jsNext.inventory].sort().join(';') !== held.join(';')) {
                divergences.push(`walk ${w} move ${m} ${jsIn}: step ${mazeFields(world, jsNext)} inv[${[...jsNext.inventory].sort()}] vs engine ${packedFields(world, room, e)} inv[${held}]`);
                break;
            }
            js = jsNext;
        }
    }
    return { steps, divergences };
}

describe('the packed stepper pushes, sinks and latches as `step` does (S8, data format 4)', () => {
    const fixtures = blockFixtureRules();
    for (const [name, rules] of Object.entries(fixtures)) {
        it(`${name}: every reachable (position, facing, blocks, latched, broken) × input × inventory equals step`, () => {
            const r = blockDifferential(packBlockFixture(rules));
            expect(r.divergences.slice(0, 5)).toEqual([]);
            expect(r.refusals).toBeGreaterThan(0);
            console.log(`[packedBlocks] ${name}: ${r.states} states, ${r.transitions} transitions, ${r.refusals} refusals (${r.bumps} bumps), `
                + `${r.pushes} pushes (${r.strikePushes} by a use), ${r.sinks} sinks, ${r.latches} latches, 0 divergences`);
        });
        it(`${name}: seeded VANILLA walks (the engine's own pickups) equal step`, () => {
            const r = blockVanillaWalks(packBlockFixture(rules));
            expect(r.divergences.slice(0, 3)).toEqual([]);
            console.log(`[packedBlocks] ${name} vanilla: ${r.steps} steps, 0 divergences`);
        });
    }

    it('each mechanism is exercised somewhere: a walk push, a use push, a sink, a latch, a bump', () => {
        const tot = { pushes: 0, strikePushes: 0, sinks: 0, latches: 0, bumps: 0 };
        for (const rules of Object.values(fixtures)) {
            const r = blockDifferential(packBlockFixture(rules));
            for (const k of Object.keys(tot)) tot[k] += r[k];
        }
        for (const k of Object.keys(tot)) expect(tot[k], k).toBeGreaterThan(0);
        expect(tot.pushes).toBeGreaterThan(tot.strikePushes);
    });

    it('per visit, as the maze: ARRIVE again is the room\'s own layout (blocks back, nothing latched)', () => {
        const p = packBlockFixture(fixtures.latch_shove);
        const t = unpackWorld(p.bytes);
        const e = createEngine(t, true);
        engineArrive(t, e, t.startEntrance);
        const fresh = { blocks: [...e.blocks], latched: [...e.latched] };
        for (const input of [IN_S, IN_S]) expect(engineInput(t, e, input)).not.toBeNull(); // the block through L into the pocket
        expect([...e.latched]).not.toEqual(fresh.latched);
        expect([...e.blocks]).not.toEqual(fresh.blocks);
        engineArrive(t, e, t.startEntrance);
        expect({ blocks: [...e.blocks], latched: [...e.latched] }).toEqual(fresh);
    });

    it('a latch that holds still opens its door after the block leaves it; a hold button does not', () => {
        for (const [name, open] of [['latch_shove', true], ['hold_shove', false]]) {
            const t = unpackWorld(packBlockFixture(fixtures[name]).bytes);
            const e = createEngine(t, true);
            engineArrive(t, e, t.startEntrance);
            // S S: the block passes L into the pocket, the player stands on L; then E E E toward the door
            for (const input of [IN_S, IN_S]) expect(engineInput(t, e, input)).not.toBeNull();
            expect(engineInput(t, e, IN_E)).not.toBeNull();
            expect(engineInput(t, e, IN_E)).not.toBeNull();
            expect(engineInput(t, e, IN_E) !== null, name).toBe(open);
        }
    });
});

describe('S8 refusals by name (features.js)', () => {
    const payload = (f) => { const r = blockFixtureRules().gadget; f(r.preset_sidecars['1'].room.playable_payload); return r.preset_sidecars['1']; };
    const refused = (sc) => { try { checkWorldFeatures(sc, S8_FEATURES); return []; } catch (e) { return [...new Set(e.missing.map((m) => m.feature))]; } };
    it('a latch event, a pulsed or woken kind, a push away: each by name; the plain gadget passes', () => {
        expect(refused(payload(() => {}))).toEqual([]);
        expect(refused(payload((p) => { p.buttonLib.button_L.latch = { event: 'L flag' }; }))).toEqual(['buttons:latch_event']);
        expect(refused(payload((p) => { p.block_lib.plain.pulsed = true; }))).toEqual(['block:pulsed']);
        expect(refused(payload((p) => { p.block_lib.spear.wake = { struck_by: ['spear'], becomes: 'plain' }; }))).toEqual(['block:wake']);
        expect(refused(payload((p) => { p.action_lib.spear.push = 'away'; }))).toEqual(['action:push=away']);
        expect(refused(payload((p) => { p.action_lib.spear.push = 'facing'; }))).toEqual([]);
        expect(refused(payload((p) => { p.pulsers = [{ x: 0, y: 0, token: 'sw_H', reach: [] }]; }))).toEqual(['pulsers']);
    });
});

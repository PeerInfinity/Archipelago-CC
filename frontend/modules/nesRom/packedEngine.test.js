/**
 * nes-maze-rom S3b: the ENGINE LOOP in packedStepper.js (createEngine, engineInput,
 * engineCommand, engineApplyItem) is the C main loop's spec, so it gets its own pins
 * against mazeRoom `step`, with no ROM in the loop:
 *   - host mode: seeded random walks with random grants (the ring's counts are `step`'s
 *     inventoryOverride) and exits answered in turn with ARRIVE (resolveMazeArrival's
 *     cell), STAY and PARK+ARRIVE;
 *   - vanilla mode: `step` with NO override picks items up itself; the engine grants each
 *     location's vanilla item once and follows its own exit table;
 *   - the sphere walk to the goal (host) and the scripted vanilla walk to the goal.
 * After every input: room, x, y, turn, the held items, goal, and the checked locations.
 * Properties only: no count measured from a preset is pinned as a literal.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { packWorld, unpackWorld } from './packWorld.js';
import {
    CMD_ARRIVE, CMD_PARK, CMD_STAY, COUNT_MAX, createEngine, engineApplyItem, engineArrive, engineCommand, engineInput,
    enginePlayable, RS_AWAIT_ARRIVAL, RS_EXIT_PENDING, RS_PARKED, RS_PLAYING, RS_VANILLA,
} from './packedStepper.js';
import {
    createJsWalker, jsArrive, jsGrant, jsHeld, jsInput, jsStay,
} from '../../../scripts/nesrom/jsReference.mjs';
import { planLeg, sphereOrder } from '../../../scripts/nesrom/sphereWalk.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let x = a;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

/** A world, its tables, an engine at the start and a JS walker beside it. */
function setup(p, vanilla) {
    const rules = load(p);
    const pk = packArt(rules);
    const t = unpackWorld(pk.bytes);
    const name = (table) => new Map(table.map((e) => [e.id, e.name]));
    const names = { region: name(pk.manifest.regions), item: name(pk.manifest.items), loc: name(pk.manifest.locations) };
    const e = createEngine(t, vanilla);
    engineArrive(t, e, t.startEntrance);
    const startRoom = names.region.get(e.room);
    const js = createJsWalker(pk.input.rooms, { vanilla, room: startRoom, x: e.x, y: e.y });
    const itemOfLoc = new Map();
    for (const r of Object.values(rules.regions['1'])) for (const l of r.locations ?? []) itemOfLoc.set(l.name, l.item?.name);
    return { rules, pk, t, e, js, names, itemOfLoc, vanilla };
}

/** The model against step: the list of fields that differ (empty = equal). */
function differs(w) {
    const { e, js, t, names, vanilla } = w;
    const bad = [];
    if (names.region.get(e.room) !== js.room) bad.push('room');
    if (js.state.player_pos.x !== e.x || js.state.player_pos.y !== e.y) bad.push('pos');
    if (js.state.turn !== e.turn) bad.push('turn');
    const held = jsHeld(js);
    for (let id = 1; id <= t.itemCount; id++) {
        const h = held.get(names.item.get(id)) ?? 0;
        if (vanilla ? (h > 0) !== (e.counts[id] > 0) : h !== e.counts[id]) bad.push(`held ${names.item.get(id)}`);
    }
    if (t.goalItem && (e.goal === 1) !== ((held.get(names.item.get(t.goalItem)) ?? 0) > 0)) bad.push('goal');
    const checked = [];
    for (let id = 1; id <= t.locationCount; id++) if ((e.locChecked[(id - 1) >> 3] >> ((id - 1) & 7)) & 1) checked.push(names.loc.get(id));
    if (checked.length !== js.checked.size || checked.some((n) => !js.checked.has(n))) bad.push('checked');
    return bad;
}

/**
 * One input on both. Host mode answers an exit by `answer` ('arrive' | 'stay' | 'park').
 * Returns { r, j } (refusals must agree).
 */
function input(w, k, answer = 'arrive') {
    const { t, e, js, pk } = w;
    const r = engineInput(t, e, k);
    const j = jsInput(js, k);
    if ((r === null) !== (j === null)) throw new Error(`refusal differs on input ${k}: engine ${r === null ? 'refuses' : 'moves'}`);
    if (r && r.exit) {
        if (pk.ids.exits.get(j.exit.name) !== r.exit) throw new Error(`exit ${r.exit} vs ${j.exit.name}`);
        if (!w.vanilla) {
            expect(e.romState).toBe(RS_EXIT_PENDING);
            expect(e.pendingExit).toBe(r.exit);
            const entrance = pk.ids.entrances.get(j.exit.arrival.entrance);
            if (answer === 'stay') { expect(engineCommand(t, e, CMD_STAY, 0)).toBe(1); jsStay(js); }
            else {
                if (answer === 'park') {
                    expect(engineCommand(t, e, CMD_PARK, 0)).toBe(1);
                    expect(e.romState).toBe(RS_PARKED);
                    expect(enginePlayable(e)).toBe(false);
                }
                expect(engineCommand(t, e, CMD_ARRIVE, entrance)).toBe(1);
                jsArrive(js, j.exit.arrival);
            }
            expect(e.romState).toBe(RS_PLAYING);
        }
    }
    return { r, j };
}

describe('the engine loop (packedStepper) = mazeRoom step, host mode', () => {
    for (const p of WORLDS) {
        it(`${p}: 60 seeded walks × 150 inputs, random grants, exits answered ARRIVE / STAY / PARK+ARRIVE`, () => {
            let moves = 0, exits = 0, stays = 0, parks = 0, checks = 0, grants = 0;
            for (let walk = 0; walk < 60; walk++) {
                const w = setup(p, false);
                const rnd = mulberry32(walk * 2654435761 + 17);
                for (let k = 0; k < 150; k++) {
                    if (rnd() < 0.06) {
                        const id = 1 + Math.floor(rnd() * w.t.itemCount);
                        engineApplyItem(w.t, w.e, id);
                        jsGrant(w.js, w.names.item.get(id));
                        grants++;
                    }
                    const answer = ['arrive', 'stay', 'park'][Math.floor(rnd() * 3)];
                    const { r, j } = input(w, Math.floor(rnd() * 5), answer);
                    moves++;
                    if (r?.exit) { exits++; if (answer === 'stay') stays++; if (answer === 'park') parks++; }
                    if (j?.loc) checks++;
                    const bad = differs(w);
                    if (bad.length) throw new Error(`${p} walk ${walk} input ${k}: ${bad.join(', ')}`);
                }
            }
            expect(moves).toBe(60 * 150);
            for (const n of [exits, stays, parks, checks, grants]) expect(n).toBeGreaterThan(0);
        });
    }
});

describe('the engine loop = mazeRoom step, vanilla mode (step picks items up itself)', () => {
    for (const p of WORLDS) {
        it(`${p}: 60 seeded walks × 150 inputs; each check grants its vanilla item once`, () => {
            let checks = 0, exits = 0;
            for (let walk = 0; walk < 60; walk++) {
                const w = setup(p, true);
                expect(w.e.romState).toBe(RS_VANILLA);
                const rnd = mulberry32(walk * 40503 + 3);
                for (let k = 0; k < 150; k++) {
                    const { r, j } = input(w, Math.floor(rnd() * 5));
                    if (j?.loc) checks++;
                    if (r?.exit) exits++;
                    const bad = differs(w);
                    if (bad.length) throw new Error(`${p} vanilla walk ${walk} input ${k}: ${bad.join(', ')}`);
                }
                expect(w.e.vanillaGrants).toBe(w.js.checked.size);
                expect(w.e.romState).toBe(RS_VANILLA);
            }
            expect(checks).toBeGreaterThan(0);
            expect(exits).toBeGreaterThan(0);
        });
    }
});

describe('sphere-order walks to the goal on the model (the ROM legs use the same plan)', () => {
    for (const p of ['procgen_maze/AP_3', 'procgen_topdown/AP_1']) {
        for (const vanilla of [false, true]) {
            it(`${p} ${vanilla ? 'vanilla' : 'host'}: every sphere location in order, goal = 1, 0 differences`, () => {
                const w = setup(p, vanilla);
                const order = sphereOrder(w.rules);
                expect(order.length).toBeGreaterThan(0);
                for (const s of order) {
                    if (w.js.checked.has(s.location)) continue;
                    const leg = planLeg(w.pk.input.rooms, { room: w.js.room, ...w.js.state.player_pos }, s.location, jsHeld(w.js));
                    expect(leg, `no route to ${s.location}`).not.toBeNull();
                    for (const k of leg.inputs) {
                        const { j } = input(w, k);
                        if (j?.loc && !vanilla) {
                            // the server's echo: the location's own item through the ring
                            const item = w.itemOfLoc.get(j.loc);
                            engineApplyItem(w.t, w.e, w.pk.ids.items.get(item));
                            jsGrant(w.js, item);
                        }
                        expect(differs(w)).toEqual([]);
                    }
                }
                expect(w.e.goal).toBe(1);
            });
        }
    }
});

describe('engine loop details', () => {
    const w = () => setup('procgen_maze/AP_3', false);

    it('the ring: an unknown id (0, above item_count, 0x8000+) is processed and grants nothing; counts saturate at 255', () => {
        const { t, e } = w();
        for (const id of [0, t.itemCount + 1, 0x8001]) engineApplyItem(t, e, id);
        expect(e.itemsProcessed).toBe(3);
        expect([...e.counts].every((c) => c === 0)).toBe(true);
        for (let i = 0; i < 300; i++) engineApplyItem(t, e, 1);
        expect(e.counts[1]).toBe(COUNT_MAX);
        expect(e.itemsProcessed).toBe(303);
    });

    it('goal: set when the goal item is held, never cleared; a world with no goal item never sets it', () => {
        const { t, e } = w();
        expect(t.goalItem).toBeGreaterThan(0);
        expect(e.goal).toBe(0);
        engineApplyItem(t, e, t.goalItem);
        expect(e.goal).toBe(1);
        e.counts[t.goalItem] = 0; // (nothing in the engine lowers a count; the flag stays anyway)
        engineApplyItem(t, e, 1);
        expect(e.goal).toBe(1);
        const noGoal = { ...t, goalItem: 0 };
        const e2 = createEngine(noGoal, false);
        for (let id = 1; id <= t.itemCount; id++) engineApplyItem(noGoal, e2, id);
        expect(e2.goal).toBe(0);
    });

    it('loc_known: a location the server already counts is done; stepping on it sets no loc_checked bit', () => {
        const s = w();
        const { t, e, pk } = s;
        // find a step from the start that lands on a location
        const order = sphereOrder(s.rules);
        const leg = planLeg(pk.input.rooms, { room: s.js.room, ...s.js.state.player_pos }, order[0].location, jsHeld(s.js));
        const locId = pk.ids.locations.get(order[0].location);
        e.locKnown[(locId - 1) >> 3] |= 1 << ((locId - 1) & 7);
        for (const k of leg.inputs) input(s, k);
        expect((e.locChecked[(locId - 1) >> 3] >> ((locId - 1) & 7)) & 1).toBe(0);
        expect(e.locSeq).toBe(0);
    });

    it('commands: ARRIVE outside 1..entrance_count, STAY outside EXIT_PENDING, PARK in AWAIT_ARRIVAL and any command in VANILLA are ignored', () => {
        const { t } = w();
        const e = createEngine(t, false);
        expect(e.romState).toBe(RS_AWAIT_ARRIVAL);
        expect(engineCommand(t, e, CMD_PARK, 0)).toBe(0);
        expect(engineCommand(t, e, CMD_STAY, 0)).toBe(0);
        expect(engineCommand(t, e, CMD_ARRIVE, 0)).toBe(0);
        expect(engineCommand(t, e, CMD_ARRIVE, t.entranceCount + 1)).toBe(0);
        expect(engineCommand(t, e, 9, 1)).toBe(0);
        expect(engineCommand(t, e, CMD_ARRIVE, t.startEntrance)).toBe(1);
        expect(engineCommand(t, e, CMD_STAY, 0)).toBe(0);
        expect(engineCommand(t, e, CMD_ARRIVE, t.startEntrance)).toBe(1); // a host warp while PLAYING
        const v = createEngine(t, true);
        engineArrive(t, v, t.startEntrance);
        expect(engineCommand(t, v, CMD_ARRIVE, t.startEntrance)).toBe(0);
        expect(engineCommand(t, v, CMD_PARK, 0)).toBe(0);
        expect(v.romState).toBe(RS_VANILLA);
    });

    it('a vanilla engine before its start arrival takes no input', () => {
        const { t } = w();
        const v = createEngine(t, true);
        expect(enginePlayable(v)).toBe(false);
        engineArrive(t, v, t.startEntrance);
        expect(enginePlayable(v)).toBe(true);
        const e = createEngine(t, false);
        for (const st of [RS_AWAIT_ARRIVAL, RS_EXIT_PENDING, RS_PARKED]) { e.romState = st; expect(enginePlayable(e)).toBe(false); }
    });
});

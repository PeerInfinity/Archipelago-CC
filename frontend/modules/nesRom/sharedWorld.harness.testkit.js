/**
 * Test helper (not a test; nes-maze-rom S9): the differential legs sharedWorld.test.js and
 * sharedWorldLevels.slow.test.js run (the exhaustive leg, the engine loop's seeded walks) and the derived list of the
 * Seedling levels S9 makes playable. See sharedWorld.test.js for what each leg compares.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
    createState, facingAfterBump, hasItemActions, hasLatches, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step,
    sharedWorldCrossing, turnInput, useInput, sidedOpeners,
} from '../mazeRoom/mazeRoomEngine.js';
import { FACING_NAMES, NO_CELL, NO_FACING, packWorld, unpackWorld } from './packWorld.js';
import {
    arrive, CMD_ARRIVE, CMD_PARK, CMD_STAY, createEngine, engineApplyItem, engineArrive, engineCommand, engineInput,
    IN_E, IN_N, IN_S, IN_TURN, IN_USE, IN_W, IN_WAIT, RS_EXIT_PENDING, RS_PLAYING, stepPacked,
} from './packedStepper.js';
import { withoutMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { stepOpens } from './rememberedPlaces.js';
import { openEvents } from './manifest.js';
import { mazeView, S8_FEATURES } from './blockWorld.testkit.js';
import { checkWorldFeatures } from './features.js';
import { EVENT, levelRules, payloadItemCounts, sharedGadgetRules } from './sharedWorld.testkit.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import {
    createJsWalker, jsArrive, jsCross, jsGrant, jsHeld, jsInput, jsStay, worldOfRegion,
} from '../../../scripts/nesrom/jsReference.mjs';

export const S9_FEATURES = [...S8_FEATURES, 'shared_world', 'entry_gates', 'latch_event'];
export const packS9 = (rules, engineFeatures = S9_FEATURES) => packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures });
/** S10's scrolling, then S11's opened obstacles. */
export const S10_FEATURES = [...S9_FEATURES, 'scrolling'];
export const S11_FEATURES = [...S10_FEATURES, 'obstacle_events'];
/** S15's arrow traps (engine 0.13.0). */
export const S15_FEATURES = [...S11_FEATURES, 'arrow_traps'];
/** S17's pulls (engine 0.14.0): the engine's world features now. */
export const S17_FEATURES = [...S15_FEATURES, 'pulls'];
/** S20's ropes and light poles (engine 0.15.0). */
export const S20_FEATURES = [...S17_FEATURES, 'struck_tokens'];
export const packS11 = (rules) => packS9(rules, S11_FEATURES);

const PLAYTHROUGH = fileURLToPath(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url));
let marked = null, playthrough = null;
/** The committed playthrough as it is, the maze page's obstacle memory marks included (S14). */
export const markedPlaythroughRules = () => (marked ??= JSON.parse(readFileSync(PLAYTHROUGH, 'utf8')));
/** The same WITHOUT the marks: what S9 to S11's legs play. The marked levels have legs of their own (rememberedPlaces). */
export const playthroughRules = () => (playthrough ??= plain(structuredClone(markedPlaythroughRules())));
function plain(rules) {
    for (const s of Object.values(rules.preset_sidecars['1'])) if (s.playable_payload) s.playable_payload = withoutMemory(s.playable_payload);
    return rules;
}
/** The levels with a remembered rock or chest, and those of them the ROM plays. */
export function rememberedLevels(rules = markedPlaythroughRules()) {
    return [...new Set(Object.entries(rules.preset_sidecars['1'])
        .filter(([, s]) => Object.values(s.playable_payload?.obstacleLib ?? {}).some((e) => e.memory === true)).map(([n]) => n.split('__')[0]))];
}

/** The Seedling levels S9 makes playable: every room's features in the S9 list, not all in S8's (derived, not listed). */
export const s9Levels = (rules) => newLevels(S9_FEATURES, S8_FEATURES, rules);
/** The levels remembering opened obstacles makes playable (S11). One may still not PACK (a sprite limit). */
export const s11Levels = (rules) => newLevels(S11_FEATURES, S10_FEATURES, rules);
/** The levels arrow traps make playable (S15). */
export const s15Levels = (rules) => newLevels(S15_FEATURES, S11_FEATURES, rules);
/** The levels pulls make playable (S17). */
export const s17Levels = (rules) => newLevels(S17_FEATURES, S15_FEATURES, rules);
/** The levels with a rope, a light pole or a door another place's event opens (S20) that the engine plays. */
export const s20Levels = (rules = playthroughRules()) => newLevels(S20_FEATURES, [], rules).filter((L) => Object.entries(rules.preset_sidecars['1'])
    .some(([n, s]) => n.split('__')[0] === L && Object.values(s.playable_payload?.obstacleLib ?? {}).some((e) => e.activates || e.opened_by)));
/** The room limit from S10 to S21: the levels over it are a list of their own (`s22Levels`), with legs bounded for their size. */
const S10_CELLS = 1200;
const isBig = (sidecars) => sidecars.some((s) => s.playable_payload && s.playable_payload.width * s.playable_payload.height > S10_CELLS);
/** The levels S22's room limit makes playable: every one with a room over the old limit that the engine's features cover. */
export const s22Levels = (rules) => newLevels(S20_FEATURES, [], rules, true);
/** S22 (engine 0.16.0): starting items are a feature of the world, not of a room. */
export const S22_FEATURES = [...S20_FEATURES, 'starting_items'];
function newLevels(have, had, rules = playthroughRules(), big = false) {
    const sc = rules.preset_sidecars['1'];
    const levels = [...new Set(Object.keys(sc).map((n) => n.split('__')[0]))];
    const passes = (names, f) => {
        try { checkWorldFeatures(Object.fromEntries(names.map((n) => [n, sc[n]])), f); return true; } catch { return false; }
    };
    const out = [];
    for (const L of levels) {
        const names = Object.keys(sc).filter((n) => n === L || n.startsWith(`${L}__`));
        if (isBig(names.map((n) => sc[n])) === big && passes(names, have) && !passes(names, had)) out.push(L);
    }
    return out;
}

const MOVES = [[INPUT_N, IN_N], [INPUT_E, IN_E], [INPUT_S, IN_S], [INPUT_W, IN_W]];
const DXY = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function worldInputs(world) {
    if (!hasItemActions(world)) return [...MOVES, [INPUT_WAIT, IN_WAIT]];
    const ids = Object.keys(world.actionLib).sort();
    return [...MOVES, ...FACING_NAMES.map((f, d) => [turnInput(f), IN_TURN + d]), ...ids.map((id, k) => [useInput(id), IN_USE + k]), [INPUT_WAIT, IN_WAIT]];
}

function mazeState(world, room, s) {
    const js = createState(world);
    js.player_pos = { x: s.x, y: s.y };
    js.inventory = new Set();
    const v = mazeView(world, room, s);
    if (js.blocks !== undefined) js.blocks = v.blocks;
    if (js.blockKinds !== undefined) js.blockKinds = v.blockKinds;
    if (js.latched !== undefined) js.latched = v.latched;
    if (js.facing !== undefined) { js.facing = FACING_NAMES[s.facing]; js.broken = v.broken; }
    if (js.pullArmed !== undefined) js.pullArmed = armedNames(room, s.armed);
    return js;
}
/** S17: the armed traps of a packed state as the maze names them. */
export const armedNames = (room, armed = 0) => room.pulls.filter((_, i) => (armed >> i) & 1).map((p) => posKey(p.x, p.y)).sort();
const sortedKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const mazeFields = (world, js) => JSON.stringify({ x: js.player_pos.x, y: js.player_pos.y, facing: js.facing ?? null, blocks: js.blocks ?? [],
    kinds: world.blockLib ? sortedKeys(js.blockKinds) : null, latched: js.latched ?? [], broken: js.broken ?? [], armed: js.pullArmed ?? [] });
function packedFields(world, room, s) {
    const v = mazeView(world, room, s);
    return JSON.stringify({ x: s.x, y: s.y, facing: s.facing === NO_FACING ? null : FACING_NAMES[s.facing], blocks: v.blocks,
        kinds: world.blockLib ? sortedKeys(v.blockKinds) : null, latched: hasLatches(world) ? v.latched : [], broken: hasItemActions(world) ? v.broken : [], armed: armedNames(room, s.armed) });
}
/** Every inventory of `maxes` (`[[name, max]]`): each item held 0..max times, as `[[name, count]]` without the zeros. */
function* inventories(maxes) {
    const total = maxes.reduce((n, [, max]) => n * (max + 1), 1);
    for (let m = 0; m < total; m++) {
        const held = [];
        let rest = m;
        for (const [name, max] of maxes) {
            const c = rest % (max + 1);
            rest = Math.floor(rest / (max + 1));
            if (c > 0) held.push([name, c]);
        }
        yield held;
    }
}

/**
 * The unpacked tables with one more entrance per member region of a shared world (its own `shared_world.entrances` cell,
 * where the app may land the player), after the manifest's: a level made a world of its own has no exit landing on them,
 * so the manifest lists the start only (S11: the probe cells of L19 and L68 were never reached from it).
 */
function withMemberEntrances(t, input, ids) {
    const room = Array.from(t.entranceRoom), x = Array.from(t.entranceX), y = Array.from(t.entranceY);
    const seen = new Set(room.map((r, i) => `${r},${x[i]},${y[i]}`));
    for (const world of input.rooms.values()) {
        for (const [region, at] of Object.entries(world.sharedWorld?.entrances ?? {})) {
            const id = ids.regions.get(region), k = `${id},${at.x},${at.y}`;
            if (!id || seen.has(k)) continue;
            seen.add(k);
            room.push(id); x.push(at.x); y.push(at.y);
        }
    }
    return { ...t, entranceCount: room.length - 1, entranceRoom: room, entranceX: x, entranceY: y };
}

/**
 * The exhaustive leg over every shared world of `packed` (and every plain room): from every entrance of the world (every
 * member region's own included), every reachable state × input × inventory (each item its mechanisms name held 0 up to
 * the largest count a rule asks). A successful move's crossing (packed `cross`, the region id) must be
 * `sharedWorldCrossing` of the region the state is in; the BFS follows it (the region changes, nothing else does).
 */
export function sharedDifferential(packed, { cap = 400000, only = () => true } = {}) {
    const { bytes, input, ids } = packed;
    const t = withMemberEntrances(unpackWorld(bytes), input, ids);
    const regionName = new Map([...ids.regions].map(([n, id]) => [id, n]));
    const divergences = [];
    const n = { states: 0, transitions: 0, refusals: 0, crossings: 0, nullLinkCrossings: 0, entryRefusals: 0, opens: 0, latches: 0, pushes: 0, pushCrossings: 0, pushExits: 0, subsets: 0, reels: 0, reelCrossings: 0 };
    const checkName = new Map([...ids.locations].map(([nm, id]) => [id, nm]));
    for (const [carrier, world] of input.rooms) {
        const inputs = worldInputs(world);
        const mech = payloadItemCounts(packed.rules?.preset_sidecars?.['1']?.[carrier]?.playable_payload ?? {});
        for (const ev of openEvents(new Map([[carrier, world]]))) if (!mech.has(ev)) mech.set(ev, 1);
        const maxes = [...mech].filter(([nm]) => ids.items.has(nm)).sort(([a], [b]) => (a < b ? -1 : 1));
        const entrances = [];
        for (let id = 1; id <= t.entranceCount; id++) {
            const region = regionName.get(t.entranceRoom[id]);
            if (worldOfRegion(input.rooms, input.carrier, region) === world) entrances.push(id);
        }
        for (const held of inventories(maxes)) {
            if (!only(held, maxes)) continue;
            n.subsets++;
            const counts = new Uint8Array(t.itemCount + 1);
            for (const [nm, c] of held) counts[ids.items.get(nm)] = c;
            const inv = new Map(held);
            const key = (s) => `${s.room},${s.x},${s.y},${s.facing},${s.blocks.join('.')},${s.latched.join('.')},${s.broken.join('.')},${s.armed ?? 0}`;
            const seen = new Set();
            const queue = [];
            for (const id of entrances) {
                const s = arrive(t, id, 0, counts);
                if (!seen.has(key(s))) { seen.add(key(s)); queue.push(s); }
            }
            while (queue.length) {
                const s = queue.shift();
                n.states++;
                if (n.states > cap) return { n, divergences, capped: true };
                const region = regionName.get(s.room);
                const room = t.rooms[s.room - 1];
                const jsS = mazeState(world, room, s);
                for (const [jsIn, pkIn] of inputs) {
                    n.transitions++;
                    const where = `${region} ${packedFields(world, room, s)} ${jsIn} held[${held.map(([nm, c]) => `${nm} x${c}`)}]`;
                    const js = step(world, jsS, jsIn, inv);
                    const pk = stepPacked(t, s, pkIn, counts);
                    if ((js === null) !== (pk === null)) { divergences.push(`${where}: step ${js ? 'takes' : 'refuses'}, packed ${pk ? 'takes' : 'refuses'}`); continue; }
                    if (js === null) {
                        n.refusals++;
                        if (pkIn <= IN_W && world.entryGates?.has(`${s.x + DXY[pkIn][0]},${s.y + DXY[pkIn][1]},${FACING_NAMES[pkIn]}`)) n.entryRefusals++;
                        const faced = facingAfterBump(jsS, jsIn);
                        if (faced) {
                            const e = createEngine(t, true);
                            Object.assign(e, { room: s.room, x: s.x, y: s.y, facing: s.facing, broken: s.broken, blocks: s.blocks, latched: s.latched, armed: s.armed ?? 0, counts });
                            engineInput(t, e, pkIn);
                            if (FACING_NAMES[e.facing] !== faced.facing) divergences.push(`${where}: bump faces ${faced.facing}, engine ${FACING_NAMES[e.facing]}`);
                        }
                        continue;
                    }
                    if (js.turn !== pk.turn || mazeFields(world, js) !== packedFields(world, room, pk)) {
                        divergences.push(`${where}: step → ${mazeFields(world, js)} t${js.turn}, packed → ${packedFields(world, room, pk)} t${pk.turn}`);
                        continue;
                    }
                    // S11: what the step opened, as names: the maze's own answer (nothing held is left out on either side)
                    // S22: of two locks on one cell the maze names both on the step onto it; the key-side one was told at its stand cell
                    // (it is latched) or is held, and the host sends a held one nowhere
                    const told = new Set(sidedOpeners(world).filter((o) => o.rule && (jsS.latched?.includes(o.key) || inv.has(o.event))).map((o) => o.event));
                    const jsOpens = stepOpens(world, jsS, js).filter((name) => !told.has(name)).sort().join('|');
                    const pkOpens = pk.opens.map((id) => checkName.get(id)).sort().join('|');
                    if (jsOpens !== pkOpens) { divergences.push(`${where}: step opens [${jsOpens}], packed [${pkOpens}]`); continue; }
                    if (jsOpens) n.opens++;
                    // the crossing: of the cell the step ends on (S17: a reel's too, on a wait as on a move)
                    const at = js.player_pos;
                    const c = world.sharedWorld && (at.x !== s.x || at.y !== s.y) ? sharedWorldCrossing(world, region, at.x, at.y) : null;
                    const pkTarget = pk.cross ? regionName.get(pk.cross) : null;
                    if ((c?.targetRegion ?? null) !== pkTarget) { divergences.push(`${where}: crossing ${c?.targetRegion ?? 'none'}, packed ${pkTarget ?? 'none'}`); continue; }
                    if (c) { n.crossings++; if (c.exitName === null) n.nullLinkCrossings++; }
                    if (pk.blocks.join('.') !== s.blocks.join('.')) {
                        n.pushes++;
                        // a step that pushes a block AND crosses or lands on an exit
                        if (pk.cross) n.pushCrossings++;
                        if (pk.exit) n.pushExits++;
                    }
                    if (pk.latched.join('.') !== s.latched.join('.')) n.latches++;
                    const next = { room: pk.cross || s.room, x: pk.x, y: pk.y, turn: 0, facing: pk.facing, broken: pk.broken, blocks: pk.blocks, latched: pk.latched, armed: pk.armed };
                    const [dx, dy] = pkIn <= IN_W ? DXY[pkIn] : [0, 0];
                    if (pk.x !== s.x + dx || pk.y !== s.y + dy) { n.reels++; if (pk.cross) n.reelCrossings++; }
                    if (!seen.has(key(next))) { seen.add(key(next)); queue.push(next); }
                }
            }
        }
    }
    return { n, divergences, capped: false };
}

// ── the engine loop ─────────────────────────────────────────────────────────────────────────────────────────────────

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

export function setupLoop(rules, pk, vanilla) {
    const t = unpackWorld(pk.bytes);
    const name = (table) => new Map(table.map((e) => [e.id, e.name]));
    const names = { region: name(pk.manifest.regions), item: name(pk.manifest.items), loc: name(pk.manifest.locations) };
    const e = createEngine(t, vanilla);
    engineArrive(t, e, t.startEntrance);
    const js = createJsWalker(pk.input.rooms, { vanilla, room: names.region.get(e.room), x: e.x, y: e.y, carrier: pk.input.carrier });
    return { rules, pk, t, e, js, names, vanilla };
}

export function loopDiffers(w) {
    const { e, js, t, names, vanilla } = w;
    const bad = [];
    if (names.region.get(e.room) !== js.room) bad.push(`room ${names.region.get(e.room)} vs ${js.room}`);
    if (js.state.player_pos.x !== e.x || js.state.player_pos.y !== e.y) bad.push('pos');
    if (js.state.turn !== e.turn) bad.push('turn');
    if (armedNames(t.rooms[e.room - 1], e.armed).join() !== (js.state.pullArmed ?? []).join()) bad.push('armed traps');
    const held = jsHeld(js);
    for (let id = 1; id <= t.itemCount; id++) {
        const h = held.get(names.item.get(id)) ?? 0;
        if (vanilla ? (h > 0) !== (e.counts[id] > 0) : h !== e.counts[id]) bad.push(`held ${names.item.get(id)}`);
    }
    const checked = [];
    for (let id = 1; id <= t.locationCount; id++) if ((e.locChecked[(id - 1) >> 3] >> ((id - 1) & 7)) & 1) checked.push(names.loc.get(id));
    if (checked.length !== js.checked.size || checked.some((nm) => !js.checked.has(nm))) bad.push('checked');
    return bad;
}

/**
 * One input on both; host mode answers a crossing (`crossAnswer` 'arrive' | 'stay') and then an exit (`answer`
 * 'arrive' | 'stay' | 'park'). Returns { r, j, crossed, exited }.
 */
export function loopInput(w, k, answer = 'arrive', crossAnswer = 'arrive') {
    const { t, e, js, pk } = w;
    const r = engineInput(t, e, k);
    const j = jsInput(js, k);
    if ((r === null) !== (j === null)) throw new Error(`refusal differs on input ${k}: engine ${r === null ? 'refuses' : 'moves'}`);
    if (!r) return { r, j };
    if ((r.cross !== 0) !== !!j.cross) throw new Error(`crossing differs: packed ${r.cross}, js ${j.cross?.targetRegion}`);
    if (r.cross && w.names.region.get(r.cross) !== j.cross.targetRegion) throw new Error(`crossing region ${w.names.region.get(r.cross)} vs ${j.cross.targetRegion}`);
    let exitStands = !!r.exit;
    if (r.cross && !w.vanilla) {
        expect(e.romState).toBe(RS_EXIT_PENDING);
        expect(e.pendingCross).toBe(r.cross);
        if (crossAnswer === 'stay') {
            expect(engineCommand(t, e, CMD_STAY, 0)).toBe(1);
            jsStay(js);
            exitStands = false; // the player is back on the from-cell: no exit is taken
        } else {
            expect(engineCommand(t, e, CMD_ARRIVE, 0)).toBe(1);
            jsCross(js, j.cross.targetRegion, j.cross.loc);
        }
    }
    if (exitStands) {
        if (pk.ids.exits.get(j.exit.name) !== r.exit) throw new Error(`exit ${r.exit} vs ${j.exit.name}`);
        if (!w.vanilla) {
            expect(e.romState).toBe(RS_EXIT_PENDING);
            expect(e.pendingExit).toBe(r.exit);
            const entrance = pk.ids.entrances.get(j.exit.arrival.entrance);
            if (answer === 'stay') { expect(engineCommand(t, e, CMD_STAY, 0)).toBe(1); jsStay(js); } else {
                if (answer === 'park') expect(engineCommand(t, e, CMD_PARK, 0)).toBe(1);
                expect(engineCommand(t, e, CMD_ARRIVE, entrance)).toBe(1);
                jsArrive(js, j.exit.arrival);
            }
        }
    }
    if (!w.vanilla) expect(e.romState).toBe(RS_PLAYING);
    return { r, j, crossed: !!r.cross, nullLink: !!r.cross && j.cross.exitName === null, exited: exitStands };
}

/** Seeded walks: `walks` × `inputs`, host (random grants, random answers) or vanilla. Returns the tallies. */
export function loopWalks(rules, pk, { walks, inputs, vanilla, seed = 17, give = [] }) {
    const n = { moves: 0, crossings: 0, crossStays: 0, nullLinkCrossings: 0, exits: 0, checks: 0, grants: 0 };
    for (let walk = 0; walk < walks; walk++) {
        const w = setupLoop(rules, pk, vanilla);
        // `give`: items held from the start (the level wrapper's grants, Q4 (a)); vanilla holds them in both inventories
        for (const nm of give) {
            const id = pk.ids.items.get(nm);
            if (vanilla) { w.e.counts[id] = 1; w.js.state.inventory.add(nm); } else { engineApplyItem(w.t, w.e, id); jsGrant(w.js, nm); }
        }
        const rnd = mulberry32(walk * 2654435761 + seed);
        const nIn = w.t.rooms.reduce((m, r) => Math.max(m, 5 + (r.actions?.length ? 4 + r.actions.length : 0)), 5);
        for (let k = 0; k < inputs; k++) {
            if (!vanilla && rnd() < 0.08) {
                const id = 1 + Math.floor(rnd() * w.t.itemCount);
                engineApplyItem(w.t, w.e, id);
                jsGrant(w.js, w.names.item.get(id));
                n.grants++;
            }
            const answer = ['arrive', 'stay', 'park'][Math.floor(rnd() * 3)];
            const crossAnswer = rnd() < 0.25 ? 'stay' : 'arrive';
            let input = Math.floor(rnd() * nIn);
            const room = w.t.rooms[w.e.room - 1];
            if (input >= 5) input = room.actions?.length ? input : Math.floor(rnd() * 5);
            const { r, j, crossed, nullLink, exited } = loopInput(w, input, answer, crossAnswer);
            n.moves++;
            if (crossed) { n.crossings++; if (crossAnswer === 'stay' && !vanilla) n.crossStays++; if (nullLink) n.nullLinkCrossings++; }
            if (exited) n.exits++;
            if (j?.loc) n.checks++;
            const bad = loopDiffers(w);
            if (bad.length) throw new Error(`walk ${walk} input ${k} (${input}${r ? '' : ' refused'}): ${bad.join(', ')}`);
        }
    }
    return n;
}


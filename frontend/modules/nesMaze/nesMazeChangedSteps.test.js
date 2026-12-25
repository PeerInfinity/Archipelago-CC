/**
 * lab-nes-changed-rooms (⚖ the maintainer 2026-12-13, c62a4131: the ROM is never looser than the maze): one edit of each lab tool, in
 * every committed world the ROM and the lab both take. The room is changed through the real door, the ROM's data built from what the
 * door hands the NES view, and its step played beside the maze's own on the room object the maze panel plays.
 *
 * Mutant: data built from the loaded rules differs for every tool that changes a step.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { createJsWalker, jsGrant } from '../../../scripts/nesrom/jsReference.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import '../mazeRoom/mazeRoomLibrary.js'; // registers the maze substrate
import { visitLab } from '../mazeRoom/labVisit.testkit.js';
import { _resetDoorForTests, rulesWithChangedRooms } from '../mazeRoom/mazeLoadedRoomDoor.js';
import { isDerivedPayload } from '../mazeRoom/mazeDerivedCopy.js';
import { laneFrom } from '../mazeRoom/mazeMechanisms.js';
import { EDIT_OPS } from '../mazeRoom/mazeRoomEditor.js';
import { engineApplyItem, engineArrive } from '../nesRom/packedStepper.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { loopDiffers, loopInput, setupLoop } from '../nesRom/sharedWorld.harness.testkit.js';
import { WorldRefusal } from '../nesRom/worldRefusal.js';
import { buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { checkNesBuildable, NesRomRefusal } from './nesMazeRom.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const release = loadEngineRelease();
const bytes = (o) => JSON.stringify(o);
const arts = new Map();
/** The ROM's data, or null when the world is refused. Anything else thrown is a fault. */
function build(rules, player) {
    try {
        checkNesBuildable(rules, player, release.layout);
        if (!arts.has(rules.regions)) arts.set(rules.regions, nesArtSourcesSync(rules, player)); // a copy with changed rooms shares it
        return buildRomImage({ engine: release.engine, layout: release.layout, rules, art: arts.get(rules.regions), player }).packed;
    } catch (e) {
        if (e instanceof NesRomRefusal || e instanceof WorldRefusal) return null;
        throw e;
    }
}

const NEXT = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const things = (p, k) => (p[k] ?? []).filter((o) => Number.isInteger(o.x));
const wall = (p, x, y) => x < 0 || y < 0 || x >= p.width || y >= p.height || p.tiles[y * p.width + x] !== 0;
const free = (p, x, y) => !wall(p, x, y) && ![p.entrance, ...['items', 'obstacles', 'blocks', 'buttons', 'exits'].flatMap((k) => things(p, k))].some((o) => o.x === x && o.y === y);
const beside = (p, x, y) => Object.entries(NEXT).find(([, [a, b]]) => !wall(p, x + a, y + b));
const onFree = (f) => (p, x, y, item) => (free(p, x, y) ? f(x, y, item, p) : null);
const inWall = (f) => (p, x, y, item) => (wall(p, x, y) && beside(p, x, y) ? f(x, y, item, p) : null);
/** With a button of its own on another free cell. */
const button = (p, x, y) => {
    const i = p.tiles.findIndex((_, n) => (n % p.width !== x || Math.floor(n / p.width) !== y) && free(p, n % p.width, Math.floor(n / p.width)));
    return { op: 'setMechButton', x: i % p.width, y: Math.floor(i / p.width), latch: false, signal: 'sig' };
};
const onDoor = (p, x, y) => (things(p, 'obstacles').some((o) => o.x === x && o.y === y) ? [{ op: 'clearEntity', x, y, thingsFirst: true }] : null);
const struck = (feature) => onFree((x, y, item) => [{ op: 'setStruck', x, y, feature, action: 'strike_1', item, key: null }]);
const world = (p) => substrateRegistry.get('maze').deserializeWorld(p);
/** tool → the ops of one use on a cell, or null where it has no use. */
const TOOLS = {
    floor: (p, x, y) => (wall(p, x, y) ? [{ op: 'setTile', x, y, tile: 'floor' }] : null),
    wall: onFree((x, y) => [{ op: 'setTile', x, y, tile: 'wall' }]),
    entrance: onFree((x, y) => [{ op: 'setEntrance', x, y }]),
    item: onFree((x, y, id) => [{ op: 'setItem', x, y, id }]),
    'key door': onFree((x, y) => [{ op: 'setObstacle', x, y, id: 'door_blue' }]),
    'a door erased': onDoor,
    block: onFree((x, y) => [{ op: 'setBlock', x, y }]),
    flag: onFree((x, y) => [{ op: 'setFlag', x, y }]),
    'entry gate': onFree((x, y) => [{ op: 'setEntryGate', x, y, dir: 'N', gate: 'door_blue' }]),
    'one-way step': onFree((x, y) => [{ op: 'setEntryGate', x, y, dir: 'N', gate: null }]),
    rock: struck('rock'), pole: struck('pole'), rope: struck('rope'),
    'rock with another item, struck by a second action too': onFree((x, y, item, p) => [struck('rock')(p, x, y, item)[0], { op: 'setStrikeItem', x, y, action: 'strike_1', item: 'No Such Item', key: null },
        { op: 'setStruckBy', x, y, action: 'strike_2', on: true, item, key: null }]),
    'rock struck from two tiles away': onFree((x, y, item, p) => {
        const far = Object.entries(NEXT).find(([, [a, b]]) => free(p, x + a, y + b) && free(p, x + 2 * a, y + 2 * b));
        return far ? [struck('rock')(p, x, y, item)[0], { op: 'setStance', x: x + 2 * far[1][0], y: y + 2 * far[1][1], dir: { N: 'S', E: 'W', S: 'N', W: 'E' }[far[0]], of: `${x},${y}`, action: 'strike_1' }] : null;
    }),
    'block moved by an item': onFree((x, y, item) => [{ op: 'setBlockKind', x, y, action: 'strike_1', item, key: null }]),
    button: onFree((x, y) => [{ op: 'setMechButton', x, y, latch: false }]),
    'button that stays down': onFree((x, y) => [{ op: 'setMechButton', x, y, latch: true }]),
    'door for a button': onFree((x, y, _i, p) => [button(p, x, y), { op: 'setSignalDoor', x, y, signal: 'sig' }]),
    'arrow trap on the floor': onFree((x, y, _i, p) => [button(p, x, y), { op: 'setArrowTrap', x, y, signal: 'sig', fires: 'while_active', lane: laneFrom(world(p), x, y, 'E') }]),
    'place where blocks sink': onFree((x, y) => [{ op: 'toggleSink', x, y }]),
    'trap that pulls': onFree((x, y, item) => [{ op: 'setPull', x, y, item }]),
    'trap that pulls from one tile less': onFree((x, y, item, p) => (free(p, x - 1, y) ? [{ op: 'setPull', x, y, item }, { op: 'togglePull', x: x - 1, y, of: `${x},${y}` }] : null)),
    'arrow trap with a shorter lane': onFree((x, y, _i, p) => {
        const lane = laneFrom(world(p), x, y, 'E');
        return lane.length > 1 ? [button(p, x, y), { op: 'setArrowTrap', x, y, signal: 'sig', fires: 'while_active', lane }, { op: 'toggleLane', x: +lane.at(-1).split(',')[0], y, of: `${x},${y}` }] : null;
    }),
    'lock with a rule': onFree((x, y, item) => [{ op: 'setRuleLock', x, y, rule: { rule: 'Has', args: { item_name: item } } }]),
};
/** What the NES has not got: the whole world is refused, never played looser. */
const NOT_ON_THE_NES = {
    exit: onFree((x, y) => [{ op: 'setExit', x, y }]),
    'one-sided lock': onFree((x, y, item, p) => (beside(p, x, y) ? [{ op: 'setSidedLock', x, y, side: beside(p, x, y)[0], item }] : null)),
    'arrow trap in a wall': inWall((x, y, _i, p) => [button(p, x, y), { op: 'setArrowTrap', x, y, signal: 'sig', fires: 'while_active', lane: laneFrom(world(p), x, y, beside(p, x, y)[0]) }]),
    pulser: inWall((x, y, _i, p) => [button(p, x, y), { op: 'setPulser', x, y, signal: 'sig', reach: [`${x + beside(p, x, y)[1][0]},${y + beside(p, x, y)[1][1]}`] }]),
    'moving hazard': onFree((x, y) => [{ op: 'setMovingHazard', x, y, shape: 'linear', length: 2, dir: 'E' }]),
};

/** Every committed world of maze rooms alone (one player) that is a ROM as loaded and has a room the lab changes; a world in two files once. */
function* worlds() {
    const seen = new Set();
    for (const f of readdirSync(PRESETS, { recursive: true }).filter((x) => x.endsWith('_rules.json')).sort()) {
        const text = readFileSync(PRESETS + f, 'utf8');
        if (!text.includes('"maze"')) continue;
        const rules = JSON.parse(text);
        for (const [player, side] of Object.entries(rules.preset_sidecars ?? {})) {
            const own = Object.entries(side).filter(([, s]) => s.substrate === 'maze' && s.playable_payload && !isDerivedPayload(s.playable_payload));
            if (Object.values(side).some((s) => s.substrate && s.substrate !== 'maze')) continue; // the walk below knows maze rooms only
            if (!own.length || seen.has(bytes(side)) || !build(rules, player)) continue;
            seen.add(bytes(side));
            yield { name: `${f.split('/').pop()} player ${player}`, rules, player, rooms: own.map(([region]) => region) };
        }
    }
}
/** The first use of the tool that the lab takes and that changes the room, in the first room that has a place for it. */
function change({ rules, player, rooms }, make) {
    const item = Object.keys(rules.items[player])[0];
    for (const region of rooms) {
        const p = rules.preset_sidecars[player][region].playable_payload;
        let tries = 0;
        for (let k = 0; k < p.tiles.length && tries < 6; k++) {
            const n = (k * 7 + 3) % p.tiles.length, ops = make(p, n % p.width, Math.floor(n / p.width), item);
            if (!ops) continue;
            tries += 1;
            const { regions } = buildWarehouse(rules, player, substrateRegistry);
            const panel = {
                loadedRoomForLab: () => ({ world: regions.get(region).world, regionId: region, rules, player, checked: new Set() }), holdsLoadedWorld: () => true,
                adoptRoomFromLab: (w, next) => { for (const key of Object.keys(w)) if (!(key in next)) delete w[key]; Object.assign(w, next); },
            };
            _resetDoorForTests();
            let done;
            try { done = visitLab(panel, ops); } catch { continue; } // no place for it after all
            if (done.ok && done.changed) return { region, warehouse: regions };
        }
    }
    return null;
}
const random = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) / 0x800000; };
/** Seeded walks from the changed room on, without items and with all; what differs, or null. */
function walk(rules, packed, region, warehouse, inputs = 120) {
    const played = new Map([...packed.input.rooms.keys()].map((r) => [r, warehouse.get(r).world]));
    for (const give of [false, true]) {
        const w = setupLoop(rules, packed, false), r = random(give ? 7 : 3), id = packed.ids.regions.get(region);
        engineArrive(w.t, w.e, [...w.t.entranceRoom].findIndex((room, n) => n > 0 && room === id));
        w.js = createJsWalker(played, { vanilla: false, room: region, x: w.e.x, y: w.e.y, carrier: packed.input.carrier });
        w.e.turn = w.js.state.turn;
        if (give) for (const i of packed.manifest.items) { engineApplyItem(w.t, w.e, i.id); jsGrant(w.js, i.name); }
        for (let k = 0; k < inputs; k++) {
            const n = w.t.rooms[w.e.room - 1].actions.length, q = r();
            const input = q < 0.65 || n === 0 ? Math.floor(r() * (q < 0.05 ? 5 : 4)) : q < 0.8 ? 5 + Math.floor(r() * 4) : 9 + Math.floor(r() * n);
            try { loopInput(w, input, 'stay', 'arrive'); } catch (e) { return e.message.split('\n')[0]; }
            const bad = loopDiffers(w);
            if (bad.length) return bad.join();
        }
    }
    return null;
}

const all = [];
beforeAll(() => { all.push(...worlds()); });

describe('one edit of each lab tool', () => {
    it('every op that places something is here', () => {
        const used = new Set();
        const note = (make) => { for (const { rules, player, rooms } of all) for (const region of rooms) {
            const p = rules.preset_sidecars[player][region].playable_payload;
            for (let n = 0; n < p.tiles.length; n++) for (const op of make(p, n % p.width, Math.floor(n / p.width), 'x') ?? []) used.add(op.op);
        } };
        for (const make of [...Object.values(TOOLS), ...Object.values(NOT_ON_THE_NES)]) note(make);
        expect(all.length).toBeGreaterThan(3);
        // the older button brush, which the lab doesn't offer; a tile kind, which needs a content pack; a pulser's reach, refused with the pulser; the rest take away
        const other = ['setButton', 'setTileKind', 'toggleReach'];
        expect(EDIT_OPS.filter((op) => /^set|^toggle/.test(op) && !used.has(op) && !other.includes(op))).toEqual([]);
    });

    it.each(Object.entries(TOOLS))('%s: the ROM steps as the maze does', (_tool, make) => {
        let played = 0;
        for (const w of all) {
            const c = change(w, make);
            if (!c) continue;
            const before = bytes(w.rules), rules = rulesWithChangedRooms(w.rules, w.player, [...c.warehouse.values()].map((e) => e.world));
            expect(rules, w.name).not.toBe(w.rules);
            const packed = build(rules, w.player);
            expect(bytes(w.rules) === before, w.name).toBe(true);
            if (!packed) continue; // refused, e.g. a pull trap beside an item
            expect(walk(rules, packed, c.region, c.warehouse), `${w.name} ${c.region}`).toBeNull();
            played += 1;
        }
        expect(played).toBeGreaterThan(0);
    }, 60000);

    it.each(Object.entries(NOT_ON_THE_NES))('%s: every world is refused', (_tool, make) => {
        let refused = 0;
        for (const w of all) {
            const c = change(w, make);
            if (!c) continue;
            expect(build(rulesWithChangedRooms(w.rules, w.player, [...c.warehouse.values()].map((e) => e.world)), w.player), w.name).toBeNull();
            refused += 1;
        }
        expect(refused).toBeGreaterThan(0);
    }, 60000);
});

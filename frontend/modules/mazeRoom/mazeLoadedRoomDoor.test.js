/**
 * mazeLoadedRoomDoor — the Maze Lab door for a loaded world's current room (maze panel redesign S4).
 *
 * The panel is the REAL `MazeRoomUI` (its two hooks, `loadedRoomForLab` / `adoptRoomFromLab`, run as shipped). The lab
 * page is a fake on the W4 page transport (`createPageLabBus`), and the reader's close is the lab's own
 * `closeRoomSession`, so `openLabRoomEditor`'s three phases and the real re-capture both run.
 * The whole-corpus sweep (every committed maze payload) is `mazeLoadedRoomDoor.slow.test.js`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import { MazeRoomUI } from './mazeRoomUI.js';
import './mazeRoomLibrary.js'; // registers the maze substrate (its `deserializeWorld` and `roomEditor`)
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createPageLabBus } from '../procgenLabPanel/labRoomEditor.js';
import { LAB_EVENTS } from '../procgenCore/labProtocol.js';
import { makeSetRecordEnvelope } from '../procgenCore/labRoomEnvelope.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { reseatThings } from './mazeThings.js';
import {
    _lastSavedPayloadOf, correctSavedPayload, openLoadedRoomInLab, roomBaseline,
} from './mazeLoadedRoomDoor.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const rulesOf = (rel) => JSON.parse(readFileSync(PRESETS + rel, 'utf8'));
const bytes = (o) => JSON.stringify(o);
const deserialize = (payload) => substrateRegistry.get('maze').deserializeWorld(payload);
const IFRAME = 'maze-door-test';

/** ⛓ A real panel on `region` of `rules`, as procgenPlayer leaves it: the warehouse's world object, adopted. */
function panelOn(rules, region, { world = null } = {}) {
    const sidecars = rules.preset_sidecars['1'];
    const panel = new MazeRoomUI(null, {});
    vi.spyOn(panel, 'render').mockImplementation(() => {});
    const w = world ?? deserialize(sidecars[region].playable_payload);
    panel.applyLoadedRegion({ region_id: region, world: w });
    panel._cachedRulesData = rules;
    panel._cachedRulesPlayer = '1';
    return panel;
}

/**
 * ⛓ A STUB panel for the rows that only ask whether the door OPENS (refusals, aliases on the 313-region playthrough
 * world): the door reads `loadedRoomForLab()` and uses the world only as its memory key. The real panel's hooks run in
 * every row that adopts.
 */
const stubPanel = (rules, regionId, world = {}) => ({
    loadedRoomForLab: () => ({ world, regionId, rules, player: '1' }),
    adoptRoomFromLab: () => true,
});

/** ⛓ The lab page, faked on the W4 page transport: it holds what it is handed and announces envelopes. */
function fakeLab() {
    const bus = createPageLabBus();
    const transport = {
        substrate: 'maze',
        iframeId: IFRAME,
        record: null,
        navigated: [],
        load(record) { this.record = record; return true; },
        navigate(search) { this.navigated.push(search); },
    };
    const announce = (room, record) => bus.publish(LAB_EVENTS.levelChanged, {
        substrate: 'maze', iframeId: IFRAME, payload: makeSetRecordEnvelope({ substrate: 'maze', room, record }),
    });
    return { bus, transport, announce };
}

/**
 * ⛓⛓ Drive the door end to end: open, the page holds the document, the door asks for room 0, the reader edits
 * (`edit(roomSession, world)`, optional) and CLOSES through the lab's own `closeRoomSession`.
 */
function drive(panel, edit = null) {
    const lab = fakeLab();
    const results = [];
    const res = openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport, onDone: (r) => results.push(r) });
    if (!res.ok) return { res, results, lab };
    const held = { library: lab.transport.record, overlay: {} };
    lab.announce(null, held);
    lab.announce(0, held);
    const set = createSetSession(createMazeSetAdapter(), held);
    const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
    const room = createEditSession(mazeEditAdapter, world);
    edit?.(room, world);
    closeRoomSession(set, room, 0);
    lab.announce(null, set.record());
    lab.announce(null, set.record()); // ⛔ a second announce after the close must not save twice
    return { res, results, lab };
}

/** ⛓ A floor cell no exit, entrance, item, obstacle or thing stands on — and, optionally, one that IS a thing's. */
function freeFloorCell(payload, skip = []) {
    const taken = new Set([
        ...(payload.exits ?? []).map((e) => `${e.x},${e.y}`),
        `${payload.entrance.x},${payload.entrance.y}`,
        ...(payload.items ?? []).map((i) => `${i.x},${i.y}`),
        ...(payload.obstacles ?? []).map((o) => `${o.x},${o.y}`),
        ...(payload.things ?? []).map((t) => `${t.x},${t.y}`),
        ...skip,
    ]);
    const at = payload.tiles.findIndex((t, i) => t === 0
        && !taken.has(`${i % payload.width},${Math.floor(i / payload.width)}`));
    return { x: at % payload.width, y: Math.floor(at / payload.width), at };
}
const paintWall = (x, y) => (room) => {
    const r = room.apply({ op: 'setTile', x, y, tile: 'wall' });
    expect(r.ok, r.description).toBe(true);
};

/* ══════════════════════════════════════════════════════════════════════ */

describe('⛓⛓ per committed maze world: the current room\'s open → no-edit close is byte-equal, or refused by name', () => {
    /**
     * ⛓ The brief's worlds plus meta_trial (the only committed things) and tile_kinds_demo (correction (c)).
     * `seedling_playthrough_maze` is pinned by its REFUSED rooms here and swept whole in the slow file.
     */
    const WORLDS = {
        'procgen_maze/AP_1/AP_1_rules.json': [],
        'procgen_maze/AP_2/AP_2_rules.json': [],
        'procgen_maze/AP_3/AP_3_rules.json': [],
        'seedling_atlas_maze/AP_1/AP_1_rules.json': [],
        'cloudberry_maze_mix_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json': [],
        'meta_trial/AP_1/AP_1_rules.json': [],
        'tile_kinds_demo/AP_1/AP_1_rules.json': [],
    };
    it.each(Object.keys(WORLDS))('%s: every maze room opens, and an unedited close leaves the panel\'s room untouched', (rel) => {
        const rules = rulesOf(rel);
        const rooms = Object.entries(rules.preset_sidecars['1'])
            .filter(([, e]) => e.substrate === 'maze' && e.playable_payload !== undefined);
        expect(rooms.length).toBeGreaterThan(0);
        for (const [region, e] of rooms) {
            expect(roomBaseline(region, e.playable_payload), region).toEqual({ ok: true });
            const panel = panelOn(rules, region);
            const before = bytes(e.playable_payload);
            const world = panel.world;
            const tiles = Int8Array.from(world.tiles);
            const { res, results } = drive(panel);
            expect(res.ok, res.why).toBe(true);
            expect(results, region).toEqual([{ ok: true, regionId: region, changed: false }]);
            expect(panel.world).toBe(world);
            expect([...panel.world.tiles]).toEqual([...tiles]);
            expect(bytes(e.playable_payload)).toBe(before);
            expect(_lastSavedPayloadOf(world)).toBeNull();
        }
    });

    /**
     * ⛔ Committed rooms the door REFUSES, pinned by name. All 13 are pinned in the slow file's whole-corpus sweep;
     * this tier keeps the CHEAP ones. The other six struck_from rooms cost up to ~30 s each to refuse under vitest
     * (level_16__r1c1, level_63__r0c1 the worst) and are pinned there only.
     */
    const REFUSED = Object.freeze({
        // the first derivation: a 2× item gate the block-world search (a SET inventory) cannot hold
        level_53__r2c2: 'Progressive Shield',
        level_71__r0c6: 'Progressive Shield',
        level_73__r0c4: 'Progressive Shield',
        // the lab's own room open, after capture: a strike obstacle names an item the captured room no longer carries
        level_30__r0c4: 'struck_from',
        level_62: 'struck_from',
        level_65__r0c2: 'struck_from',
        level_92__r1c7: 'struck_from',
    });
    it('⛔ seedling_playthrough_maze: the refused rooms are refused BY NAME, the door never opens them', () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        for (const [region, says] of Object.entries(REFUSED)) {
            const lab = fakeLab();
            const res = openLoadedRoomInLab(stubPanel(rules, region), { bus: lab.bus, transport: lab.transport });
            expect(res.ok, region).toBe(false);
            expect(res.why).toContain(region);
            expect(res.why).toContain(says);
            expect(lab.transport.record).toBeNull();
        }
    });
});

describe('⛓⛓⛓ one edit made in the lab comes back as exactly that edit in the panel\'s room', () => {
    it('a wall painted in the lab is the ONE tile that changed; the world keeps its identity, player and fog', () => {
        const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const region = Object.keys(rules.preset_sidecars['1'])[0];
        const original = rules.preset_sidecars['1'][region].playable_payload;
        const panel = panelOn(rules, region);
        const world = panel.world;
        const player = { ...panel.state.player_pos };
        const stateObj = panel.state;
        const { x, y, at } = freeFloorCell(original);
        const verify = vi.spyOn(panel, '_runVerifier');

        const { results } = drive(panel, paintWall(x, y));

        expect(results).toEqual([{ ok: true, regionId: region, changed: true }]);
        expect(panel.world).toBe(world);
        expect(panel.state).toBe(stateObj);
        expect(panel.state.player_pos).toEqual(player);
        expect(verify).toHaveBeenCalledTimes(1);
        const saved = _lastSavedPayloadOf(world);
        const changed = Object.keys({ ...saved, ...original }).filter((k) => bytes(saved[k]) !== bytes(original[k]));
        expect(changed).toEqual(['tiles']);
        const diff = saved.tiles.map((t, i) => (t !== original.tiles[i] ? i : -1)).filter((i) => i >= 0);
        expect(diff).toEqual([at]);
        expect(world.tiles[at]).toBe(saved.tiles[at]);
        expect(world.tiles[at]).not.toBe(original.tiles[at]);
        // ⛓ correction (a): the room's own longestShortestPath, though the edit moved its shortest paths
        expect(saved.longestShortestPath).toBe(original.longestShortestPath);
        // ⛓ correction (c): an EDITED room still comes back in the room's own key order
        expect(Object.keys(saved)).toEqual(Object.keys(original));
    });

    it('⛓ a second open of the same room starts from the first edit (the door\'s runtime memory)', () => {
        const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const region = Object.keys(rules.preset_sidecars['1'])[0];
        const original = rules.preset_sidecars['1'][region].playable_payload;
        const panel = panelOn(rules, region);
        const first = freeFloorCell(original);
        drive(panel, paintWall(first.x, first.y));
        const second = freeFloorCell(original, [`${first.x},${first.y}`]);
        const { results } = drive(panel, paintWall(second.x, second.y));
        expect(results).toEqual([{ ok: true, regionId: region, changed: true }]);
        const saved = _lastSavedPayloadOf(panel.world);
        const diff = saved.tiles.map((t, i) => (t !== original.tiles[i] ? i : -1)).filter((i) => i >= 0);
        expect(diff).toEqual([first.at, second.at].sort((a, b) => a - b));
    });

    it('⛓ tile_kinds_demo: an EDITED room still comes back with the edit, in its own key order (correction (c))', () => {
        const rules = rulesOf('tile_kinds_demo/AP_1/AP_1_rules.json');
        const region = 'WhiteCastle';
        const original = rules.preset_sidecars['1'][region].playable_payload;
        const panel = panelOn(rules, region);
        const { x, y, at } = freeFloorCell(original, (original.tileKinds ?? []).map((k) => `${k.x},${k.y}`));
        const { results } = drive(panel, paintWall(x, y));
        expect(results).toEqual([{ ok: true, regionId: region, changed: true }]);
        const saved = _lastSavedPayloadOf(panel.world);
        expect(Object.keys(saved)).toEqual(Object.keys(original));
        expect(saved.tiles[at]).not.toBe(original.tiles[at]);
        expect(bytes(saved.entry_gates)).toBe(bytes(original.entry_gates));
    });
});

describe('⛔ a closed room lands only in the panel\'s current room', () => {
    it('no other room, no rules.json, no stored key', () => {
        const rules = rulesOf('procgen_maze/AP_2/AP_2_rules.json');
        const [region, other] = Object.keys(rules.preset_sidecars['1']);
        const rulesBefore = bytes(rules);
        const otherWorld = deserialize(rules.preset_sidecars['1'][other].playable_payload);
        const otherTiles = [...otherWorld.tiles];
        const panel = panelOn(rules, region);
        const setItem = vi.fn();
        vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: setItem, clear: setItem });
        try {
            const original = rules.preset_sidecars['1'][region].playable_payload;
            const { x, y } = freeFloorCell(original);
            const { results } = drive(panel, paintWall(x, y));
            expect(results[0].changed).toBe(true);
        } finally {
            vi.unstubAllGlobals();
        }
        expect(bytes(rules)).toBe(rulesBefore);
        expect([...otherWorld.tiles]).toEqual(otherTiles);
        expect(_lastSavedPayloadOf(otherWorld)).toBeNull();
        expect(setItem).not.toHaveBeenCalled();
    });

    it('⛓ the edit lands in the room the door OPENED, even if the panel moved on before the close', () => {
        const rules = rulesOf('procgen_maze/AP_2/AP_2_rules.json');
        const [region, other] = Object.keys(rules.preset_sidecars['1']);
        const panel = panelOn(rules, region);
        const opened = panel.world;
        const original = rules.preset_sidecars['1'][region].playable_payload;
        const { x, y, at } = freeFloorCell(original);
        const lab = fakeLab();
        openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport });
        const held = { library: lab.transport.record, overlay: {} };
        lab.announce(null, held);
        lab.announce(0, held);
        const otherWorld = deserialize(rules.preset_sidecars['1'][other].playable_payload);
        const otherTiles = [...otherWorld.tiles];
        panel.applyLoadedRegion({ region_id: other, world: otherWorld });
        const set = createSetSession(createMazeSetAdapter(), held);
        const room = createEditSession(mazeEditAdapter,
            deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
        paintWall(x, y)(room);
        closeRoomSession(set, room, 0);
        lab.announce(null, set.record());
        expect(opened.tiles[at]).not.toBe(original.tiles[at]);
        expect([...otherWorld.tiles]).toEqual(otherTiles);
        expect(panel.world).toBe(otherWorld);
    });

    it('⛓ a shared-world alias opens its CARRIER\'s room', () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const sidecars = rules.preset_sidecars['1'];
        const [alias, a] = Object.entries(sidecars).find(([, e]) => e.shared_world && e.playable_payload === undefined
            && Object.entries(sidecars).some(([id, c]) => c.shared_world === e.shared_world && c.playable_payload
                && roomBaseline(id, c.playable_payload).ok));
        const [carrier, c] = Object.entries(sidecars)
            .find(([, e]) => e.shared_world === a.shared_world && e.playable_payload !== undefined);
        const lab = fakeLab();
        const res = openLoadedRoomInLab(stubPanel(rules, alias), { bus: lab.bus, transport: lab.transport });
        expect(res.ok, res.why).toBe(true);
        expect(lab.transport.record.entries[0].entry_id).toBe(carrier);
        // ⛓ the document is the PANEL's, by name and id (the lab files every close under it in Lab sets)
        expect(lab.transport.record.name).toBe(`${carrier} (from the Maze Room panel)`);
        expect(lab.transport.record.library_id).toMatch(new RegExp(`^maze-room-${carrier}-[0-9a-f]{8}$`));
        res.close();
    });
});

describe('⛓ things come back where they were, or move by reseatThings\' rule (content-9)', () => {
    const THING = (id, x, y) => ({
        id, x, y, kind: 'character', concept: 'meta:character/placeholder', name: `T${id}`, color: '#c4c9d2', symbol: 'P',
        description: 'fixture', says: 'fixture',
    });
    function thingRoom() {
        const rules = structuredClone(rulesOf('procgen_maze/AP_1/AP_1_rules.json'));
        const region = Object.keys(rules.preset_sidecars['1'])[0];
        const payload = rules.preset_sidecars['1'][region].playable_payload;
        const a = freeFloorCell(payload);
        const b = freeFloorCell(payload, [`${a.x},${a.y}`]);
        payload.things = [THING('thing_0', a.x, a.y), THING('thing_1', b.x, b.y)];
        return { rules, region, payload, a, b };
    }

    it('a no-edit close: the things are byte-equal, on their cells', () => {
        const { rules, region, payload } = thingRoom();
        expect(roomBaseline(region, payload)).toEqual({ ok: true });
        const panel = panelOn(rules, region);
        const { results } = drive(panel);
        expect(results[0].changed).toBe(false);
    });

    it('an edit elsewhere: the things are unchanged', () => {
        const { rules, region, payload } = thingRoom();
        const panel = panelOn(rules, region);
        const { x, y } = freeFloorCell(payload);
        drive(panel, paintWall(x, y));
        expect(bytes(_lastSavedPayloadOf(panel.world).things)).toBe(bytes(payload.things));
    });

    it('an edit covering a thing\'s cell: THAT thing moves to reseatThings\' pick; the other stays', () => {
        const { rules, region, payload, a, b } = thingRoom();
        const panel = panelOn(rules, region);
        drive(panel, paintWall(a.x, a.y));
        const saved = _lastSavedPayloadOf(panel.world);
        const [t0, t1] = saved.things;
        expect([t0.x, t0.y]).not.toEqual([a.x, a.y]);
        expect(saved.tiles[t0.y * saved.width + t0.x]).toBe(0);
        expect([t1.x, t1.y]).toEqual([b.x, b.y]);
        // the rule's own answer, on the edited tiles with the document's things
        const expected = reseatThings({ ...saved, things: payload.things }, region).things;
        expect(bytes(saved.things)).toBe(bytes(expected));
    });

    it('⛓ meta_trial (the committed things): both rooms round-trip byte-equal', () => {
        const rules = rulesOf('meta_trial/AP_1/AP_1_rules.json');
        for (const [region, e] of Object.entries(rules.preset_sidecars['1'])) {
            if (e.substrate !== 'maze') continue;
            expect(e.playable_payload.things?.length).toBeGreaterThan(0);
            expect(roomBaseline(region, e.playable_payload), region).toEqual({ ok: true });
        }
    });
});

describe('⛓ the three corrections, each on its own', () => {
    const original = { width: 1, tiles: [0], obstacleLib: {}, fogEnabled: true, entry_gates: [] };
    it('(a) the room\'s own longestShortestPath, or its absence', () => {
        expect(correctSavedPayload({ ...original, longestShortestPath: 9 }, original)).not.toHaveProperty('longestShortestPath');
        expect(correctSavedPayload({ ...original, longestShortestPath: 9 }, { ...original, longestShortestPath: 4 })
            .longestShortestPath).toBe(4);
    });
    it('(b) an empty itemLib the room did not carry is dropped; a non-empty one stays', () => {
        expect(correctSavedPayload({ ...original, itemLib: {} }, original)).not.toHaveProperty('itemLib');
        expect(correctSavedPayload({ ...original, itemLib: { x: { name: 'x' } } }, original).itemLib)
            .toEqual({ x: { name: 'x' } });
        expect(correctSavedPayload({ ...original, itemLib: {} }, { ...original, itemLib: {} })).toHaveProperty('itemLib');
    });
    it('(c) the room\'s own key order, with new keys appended', () => {
        const saved = { width: 1, tiles: [1], obstacleLib: {}, entry_gates: [], fogEnabled: true, tileKinds: [] };
        expect(Object.keys(correctSavedPayload(saved, original)))
            .toEqual(['width', 'tiles', 'obstacleLib', 'fogEnabled', 'entry_gates', 'tileKinds']);
    });
});

describe('⛔ the door refuses — a sentence, never a throw', () => {
    const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
    const region = Object.keys(rules.preset_sidecars['1'])[0];
    const open = (panel) => {
        const lab = fakeLab();
        return openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport });
    };
    it('no panel', () => {
        expect(open(null)).toMatchObject({ ok: false });
        expect(open(undefined).why).toMatch(/no room of a loaded world/);
    });
    it('no world / no current room (a stand-alone generated maze)', () => {
        const panel = new MazeRoomUI(null, {});
        expect(open(panel).why).toMatch(/no room of a loaded world/);
        panel.world = deserialize(rules.preset_sidecars['1'][region].playable_payload);
        panel.currentRegionId = null;
        expect(open(panel).why).toMatch(/no room of a loaded world/);
    });
    it('no loaded rules for the room', () => {
        const panel = panelOn(rules, region);
        panel._cachedRulesData = { preset_sidecars: { 1: {} } };
        expect(open(panel).why).toMatch(/no room for/);
    });
    it('no lab panel mounted (the app path, no transport)', () => {
        const panel = panelOn(rules, region);
        const res = openLoadedRoomInLab(panel, { bus: createPageLabBus() });
        expect(res.ok).toBe(false);
        expect(res.why).toMatch(/no Procgen Lab panel is mounted/);
    });
});

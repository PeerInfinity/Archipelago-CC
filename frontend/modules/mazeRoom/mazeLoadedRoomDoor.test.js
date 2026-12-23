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
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MazeRoomUI } from './mazeRoomUI.js';
import './mazeRoomLibrary.js'; // registers the maze substrate (its `deserializeWorld` and `roomEditor`)
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createPageLabBus } from '../procgenLab/labRoomEditor.js';
import { LAB_EVENTS } from '../procgenCore/labProtocol.js';
import { makeSetRecordEnvelope } from '../procgenCore/labRoomEnvelope.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { reseatThings } from './mazeThings.js';
import { recordingContext } from './drawOpRecorder.js';
import { truthCells } from './mazeDerivationStatus.fixture.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { COLORS } from './mazeRoomRender.js';
import {
    CONNECTED_REFUSAL_TEXT, VIEW_ONLY_ROOM_TEXT, _lastSavedPayloadOf, _resetDoorForTests, changedText, correctSavedPayload,
    forgetReplacedRooms, keptWhileConnectedText, labLoadRefusal, labRoundTrip, loadedRoomDoneText, openInLabText,
    openLoadedRoomInLab, otherWorldText, pressEditInLab, putBackChangedRooms, roomBaseline, unchangedText,
} from './mazeLoadedRoomDoor.js';
import { stampLibraryIdentity, validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { LAB_CAPTURE_DEPS, isDerivedWorld } from './mazeLabCapture.js';
import { derivedRoomCopyOf, viewOnlyKindOf } from './mazeDerivedCopy.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { applyRulesDocOp } from '../apworldEditor/rulesDocOps.js';
import { buildSidecarOp, inspectRegionRoom } from '../apworldEditor/regionRoundTrip.js';
import { rulesWithPlacedMazeItems } from '../procgenCore/placedMazeItems.js';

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
        load(record, { opening }) { this.record = record; this.opening = opening; return true; },
        navigate(search) { this.navigated.push(search); },
    };
    /** A room is `open`; no room is `held` before it was open and `closed` after: this page leaves a room by CLOSE only. */
    let opened = false;
    const announce = (room, record) => {
        opened = opened || room !== null;
        const state = room !== null ? 'open' : (opened ? 'closed' : 'held');
        bus.publish(LAB_EVENTS.levelChanged, {
            substrate: 'maze', iframeId: IFRAME,
            payload: makeSetRecordEnvelope({ substrate: 'maze', room, record, opening: { id: transport.opening.id, state } }),
        });
    };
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

describe('leave-lab-without-close — the room ended in the lab without a save', () => {
    const REGION = Object.entries(rulesOf('procgen_maze/AP_1/AP_1_rules.json').preset_sidecars['1'])
        .find(([, e]) => e.substrate === 'maze' && e.playable_payload !== undefined)[0];
    it.each([
        ['left', undefined, `"${REGION}" was left without CLOSE, so nothing was saved.`],
        ['refused', 'document', `"${REGION}" was not opened: the maze lab could not open it. The lab's status line says more.`],
    ])('%s: the Maze Room panel is told once, and the room being played stays as it is', (state, reason, why) => {
        const panel = panelOn(rulesOf('procgen_maze/AP_1/AP_1_rules.json'), REGION);
        const { world } = panel;
        const tiles = [...world.tiles];
        const lab = fakeLab();
        const results = [];
        expect(openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport, onDone: (r) => results.push(r) }).ok).toBe(true);
        if (state === 'left') {
            lab.announce(null, { library: lab.transport.record, overlay: {} });
            lab.announce(0, { library: lab.transport.record, overlay: {} });
        }
        const opening = { id: lab.transport.opening.id, state, ...(reason ? { reason } : {}) };
        for (let i = 0; i < 2; i += 1) {
            lab.bus.publish(LAB_EVENTS.stateChanged, {
                substrate: 'maze', iframeId: IFRAME, url: 'u', source: 'set', seed: null, step: null, identity: 'i',
                certified: null, edits: 0, directives: [], opening,
            });
        }
        expect(results).toEqual([{ ok: false, regionId: REGION, why }]);
        expect(panel.world).toBe(world);
        expect([...panel.world.tiles]).toEqual(tiles);
    });

    it('another room is open in the lab: refused at the press, with the sentence, and nothing is sent', () => {
        const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const lab = fakeLab();
        const press = () => openLoadedRoomInLab(panelOn(rules, REGION), { bus: lab.bus, transport: lab.transport });
        expect(press().ok).toBe(true);
        lab.announce(0, { library: lab.transport.record, overlay: {} });
        const sent = lab.transport.record;
        const second = press();
        expect([second.ok, second.why]).toEqual([false,
            `"${REGION}" was not opened, because another room is still open in the maze lab. CLOSE that one first.`]);
        expect(lab.transport.record).toBe(sent);
    });
});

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
     * ⛓⛓ THE 13 ROOMS S4 REFUSED (lab-maze-refused-rooms-fix, ⚖ the maintainer 2026-12-04): their ROUND TRIP is fixed — the
     * lab's capture, its close and the door's save give the committed payload back byte for byte. F1
     * lab-maze-interior-exits (⚖ the maintainer R3; ⚖ design-13 STOP B): a region library now declares their interior exits, so
     * the door OPENS them — VIEW-ONLY until F2: an unedited close is a no-op, and an edit is refused BY NAME (at the set
     * adapter's `replace-room`, and at the save). This tier keeps the cheap eleven; level_16__r1c1 and level_63__r0c1
     * (~30 s each) are in the slow file's corpus sweep.
     */
    const FORMERLY_REFUSED = Object.freeze({
        level_53__r2c2: 'counted', level_71__r0c6: 'counted', level_73__r0c4: 'counted',
        level_0__r2c13: 'struck_from', level_3__r0c4: 'struck_from', level_15__r1c5: 'struck_from',
        level_30__r0c4: 'struck_from', level_62: 'struck_from', level_65__r0c2: 'struck_from',
        level_92__r1c7: 'struck_from', level_101__r0c6: 'struck_from',
    });
    const VIEW_ONLY = /is derived from Seedling level \d+: the lab opens it VIEW-ONLY \(edit the level in the Seedling editor, or press 'Make an editable copy'\)\. Nothing was changed\./s;
    it('⛓ seedling_playthrough_maze: the rooms S4 refused round-trip byte-equal, and the door OPENS them, view-only', { timeout: 120_000 }, () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        for (const region of Object.keys(FORMERLY_REFUSED)) {
            const payload = rules.preset_sidecars['1'][region].playable_payload;
            const before = bytes(payload);
            expect(bytes(labRoundTrip(region, payload)), region).toBe(before);
            const panel = panelOn(rules, region);
            const world = panel.world;
            const { res, results, lab } = drive(panel);
            expect(res.ok, res.why).toBe(true);
            // ⛓ the lab holds the room's document: edge sides none, its interior exits counted
            const held = lab.transport.record.entries[0];
            expect(held.exit_sides, region).toEqual([]);
            expect(held.interior_exits, region).toBe(payload.exits.length);
            expect(results, region).toEqual([{ ok: true, regionId: region, changed: false }]);
            expect(panel.world).toBe(world);
            expect(_lastSavedPayloadOf(world)).toBeNull();
            expect(bytes(payload)).toBe(before);
        }
    });

    /**
     * ⛔⛔ VIEW-ONLY, BY NAME (⚖ design-13 b1/b2). MUTANT: drop the view-only gate (`viewOnlyRefusal` → null) → the
     * painted wall lands in the library and comes back to the panel; here it is refused at the close with the sentence.
     */
    it('⛔ an edit to a Seedling room is refused by name at the close, and the panel\'s room is untouched', () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const region = 'level_6';
        const payload = rules.preset_sidecars['1'][region].playable_payload;
        const before = bytes(payload);
        const panel = panelOn(rules, region);
        const { x, y } = freeFloorCell(payload);
        expect(() => drive(panel, paintWall(x, y))).toThrow(VIEW_ONLY);
        expect(_lastSavedPayloadOf(panel.world)).toBeNull();
        expect(bytes(payload)).toBe(before);
    });

    it('⛔ a save that carries an edit (from any route) is refused by the round trip\'s view-only save, by name', () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const region = 'level_6';
        const payload = rules.preset_sidecars['1'][region].playable_payload;
        const panel = panelOn(rules, region);
        const lab = fakeLab();
        const results = [];
        const res = openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport, onDone: (r) => results.push(r) });
        expect(res.ok, res.why).toBe(true);
        const held = { library: lab.transport.record, overlay: {} };
        lab.announce(null, held);
        lab.announce(0, held);
        const { at } = freeFloorCell(payload);
        const entry = held.library.entries[0];
        const tiles = [...entry.payload.tiles];
        tiles[at] = 1;
        const edited = { ...held, library: { ...held.library, entries: [{ ...entry, payload: { ...entry.payload, tiles } }] } };
        lab.announce(null, edited);
        expect(results).toHaveLength(1);
        expect(results[0].ok).toBe(false);
        expect(results[0].why).toMatch(/"level_6" is derived from Seedling level \d+: the lab opens it VIEW-ONLY \(edit the level in the Seedling editor, or press 'Make an editable copy'\)\. The save carries an edit, so it is REFUSED; nothing was changed\./s);
        expect(_lastSavedPayloadOf(panel.world)).toBeNull();
    });

    it('⛓ seedling_atlas_maze: every room opens (view-only), and none is touched', () => {
        const rules = rulesOf('seedling_atlas_maze/AP_1/AP_1_rules.json');
        const rooms = Object.entries(rules.preset_sidecars['1'])
            .filter(([, e]) => e.substrate === 'maze' && e.playable_payload !== undefined);
        expect(rooms.length).toBe(10);
        for (const [region, e] of rooms) {
            const before = bytes(e.playable_payload);
            expect(roomBaseline(region, e.playable_payload), region).toEqual({ ok: true });
            expect(bytes(e.playable_payload)).toBe(before);
        }
    });
});

describe('⛔⛔ the door checks its document with the hosted lab\'s REAL validator (a fake transport never hides a refusal)', () => {
    const docOf = (rel, region) => {
        const payload = rulesOf(rel).preset_sidecars['1'][region].playable_payload;
        return mazeRegionRoundTrip.open({ regionId: region, payload }, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
    };
    it('a procgen room\'s document is a valid region library; so is a Seedling room\'s, its exits interior (F1)', () => {
        const procgen = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const pRegion = Object.keys(procgen.preset_sidecars['1'])[0];
        expect(validateRegionLibrary(docOf('procgen_maze/AP_1/AP_1_rules.json', pRegion)).errors).toEqual([]);
        expect(labLoadRefusal(docOf('procgen_maze/AP_1/AP_1_rules.json', pRegion), pRegion)).toBeNull();
        const seed = docOf('seedling_playthrough_maze/AP_1/AP_1_rules.json', 'level_28__r0c6');
        expect(seed.entries[0].exit_sides).toEqual([]);
        expect(seed.entries[0].interior_exits).toBeGreaterThan(0);
        expect(validateRegionLibrary(seed).errors).toEqual([]);
        expect(labLoadRefusal(seed, 'level_28__r0c6')).toBeNull();
        // ⛔ MUTANT: the capture forgets `interior_exits` → `[]` alone is refused again, by today's sentence
        const { interior_exits: _n, ...bare } = seed.entries[0];
        expect(labLoadRefusal({ ...seed, entries: [bare] }, 'level_28__r0c6'))
            .toMatch(/"level_28__r0c6".*exit_sides must be a non-empty array/s);
    });
    it('⛔ a forced-invalid document: the refusal reaches the caller as the validator\'s sentence (no silent ok)', () => {
        const procgen = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const region = Object.keys(procgen.preset_sidecars['1'])[0];
        const doc = docOf('procgen_maze/AP_1/AP_1_rules.json', region);
        const broken = { ...doc, entries: [{ ...doc.entries[0], substrate: 'not-a-substrate' }] };
        expect(labLoadRefusal(broken, region)).toMatch(/is not a library substrate/);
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

describe('⛔⛔ the rooms S4 refused: an edit is refused BY NAME — view-only until F2 (F1, ⚖ design-13 STOP B)', () => {
    /**
     * ⛓ MOVED at F1 lab-maze-interior-exits (named in the as-built): lab-maze-refused-rooms-fix pinned that one edit in
     * each class came back as exactly that edit through `labRoundTrip` — a path no reader could reach (the hosted lab
     * refused every Seedling room's document). F1 opens these rooms, and design-13 ruled them VIEW-ONLY until F2's
     * "Make an editable copy": the same edit is now REFUSED by name at the set adapter's `replace-room`, and the
     * committed payload is untouched. The unedited round trip stays byte-faithful (the per-world block above and the
     * slow corpus sweep); edit fidelity returns with F2's copy.
     */
    const SPM = 'seedling_playthrough_maze/AP_1/AP_1_rules.json';
    const cellsOf = (payload) => [
        ...(payload.blocks ?? []), ...(payload.buttons ?? []), ...(payload.traps ?? []),
    ].map((c) => `${c.x},${c.y}`);
    const VIEW_ONLY = /replace-room REFUSED — room 0 \(".*"\) is derived from Seedling level \d+: the lab opens it VIEW-ONLY \(edit the level in the Seedling editor, or press 'Make an editable copy'\)\. Nothing was changed\./s;

    it.each([
        ['level_53__r2c2', 'counted + struck_from'],
        ['level_62', 'struck_from'],
    ])('%s (%s): a wall painted in the lab is refused by name, and the room is untouched', (region) => {
        const original = rulesOf(SPM).preset_sidecars['1'][region].playable_payload;
        const before = bytes(original);
        const { x, y } = freeFloorCell(original, cellsOf(original));
        expect(() => labRoundTrip(region, original, paintWall(x, y))).toThrow(VIEW_ONLY);
        expect(bytes(original)).toBe(before);
        // ⛓ and with NO edit the round trip is still the room, byte for byte
        expect(bytes(labRoundTrip(region, original))).toBe(before);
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

    /**
     * ⛓ Shared-world aliases exist only in the Seedling presets (lab-maze-refused-rooms-fix): the alias resolves to its
     * CARRIER, and the door opens the CARRIER's room (F1: view-only). The document's own name and id are pinned on a
     * procgen room (`asPanelDocument`, the in-app door row).
     */
    it('⛓ a shared-world alias resolves to its CARRIER\'s room, which the door opens (view-only)', () => {
        const rules = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json');
        const sidecars = rules.preset_sidecars['1'];
        const [alias, a] = Object.entries(sidecars).find(([, e]) => e.shared_world && e.playable_payload === undefined);
        const [carrier] = Object.entries(sidecars)
            .find(([, e]) => e.shared_world === a.shared_world && e.playable_payload !== undefined);
        expect(carrier).not.toBe(alias);
        const lab = fakeLab();
        const res = openLoadedRoomInLab(stubPanel(rules, alias), { bus: lab.bus, transport: lab.transport });
        expect(res.ok, res.why).toBe(true);
        expect(res.regionId).toBe(alias);
        expect(lab.transport.record.entries[0].entry_id).toBe(carrier);
        expect(lab.transport.record.entries[0].interior_exits).toBeGreaterThan(0);
    });

    it('⛓ the document is the PANEL\'s, by name and id (the lab files every close under it in Lab sets)', () => {
        const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const region = Object.keys(rules.preset_sidecars['1'])[0];
        const lab = fakeLab();
        const res = openLoadedRoomInLab(stubPanel(rules, region), { bus: lab.bus, transport: lab.transport });
        expect(res.ok, res.why).toBe(true);
        expect(lab.transport.record.entries[0].entry_id).toBe(region);
        expect(lab.transport.record.name).toBe(`${region} (from the Maze Room panel)`);
        expect(lab.transport.record.library_id).toMatch(new RegExp(`^maze-room-${region}-[0-9a-f]{8}$`));
        res.close();
    });
});

describe('⛓ things come back where they were, or move to a free tile (content-9)', () => {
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

    it('an edit covering a thing\'s cell: THAT thing moves to a free tile; the other stays', () => {
        const { rules, region, payload, a, b } = thingRoom();
        const panel = panelOn(rules, region);
        drive(panel, paintWall(a.x, a.y));
        const saved = _lastSavedPayloadOf(panel.world);
        const [t0, t1] = saved.things;
        expect([t0.x, t0.y]).not.toEqual([a.x, a.y]);
        expect(saved.tiles[t0.y * saved.width + t0.x]).toBe(0);
        expect([t1.x, t1.y]).toEqual([b.x, b.y]);
        // nothing but its tile changed, and the save found it on a free one
        expect({ ...t0, x: a.x, y: a.y }).toEqual(payload.things[0]);
        expect(reseatThings(saved, region).things).toEqual(saved.things);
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
        expect(res.why).toMatch(/no Maze Procgen Lab panel is mounted/);
    });
});

describe('a world with shuffled items (nes-maze-rom S13): play shows the placed items, the lab and the save keep the room\'s own', () => {
    // a committed world, its placements moved on by one location and every other one given to another player
    const shuffledRules = () => {
        const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
        const at = Object.values(rules.regions['1']).flatMap((r) => r.locations).filter((l) => l.item);
        const items = at.map((l) => l.item);
        at.forEach((l, i) => { l.item = { ...items[(i + 1) % items.length], player: i % 2 ? 2 : 1 }; });
        return rules;
    };
    const placedCells = (rules) => rulesWithPlacedMazeItems(rules, '1').preset_sidecars['1'];
    const SHUFFLED_ROOM = (() => {
        const rules = shuffledRules();
        const after = placedCells(rules);
        return Object.keys(after).find((r) => after[r] !== rules.preset_sidecars['1'][r] && bytes(after[r]).includes('other player: '));
    })();
    const cells = (items) => [...items].map(([k, id]) => `${k}=${id}`).sort();
    const own = (payload) => cells(payload.items.map((i) => [`${i.x},${i.y}`, i.id]));
    const placedWorld = (rules) => deserialize(placedCells(rules)[SHUFFLED_ROOM].playable_payload);

    it('the lab is handed the same record, byte for byte, as without placing; an unedited close touches nothing', () => {
        const rules = shuffledRules();
        const before = bytes(rules);
        const world = placedWorld(rules);
        const a = drive(panelOn(rules, SHUFFLED_ROOM, { world }));
        const b = drive(panelOn(rules, SHUFFLED_ROOM));
        expect(a.res.ok, a.res.why).toBe(true);
        expect(bytes(a.lab.transport.record)).toBe(bytes(b.lab.transport.record));
        expect(a.results).toEqual([{ ok: true, regionId: SHUFFLED_ROOM, changed: false }]);
        expect(_lastSavedPayloadOf(world)).toBeNull();
        expect(bytes(rules)).toBe(before);
    });

    it('an edited room comes back with the placed items in play, and is saved with its own', () => {
        const rules = shuffledRules();
        const payload = rules.preset_sidecars['1'][SHUFFLED_ROOM].playable_payload;
        const world = placedWorld(rules);
        const panel = panelOn(rules, SHUFFLED_ROOM, { world });
        const { x, y } = freeFloorCell(payload);
        const { res, results } = drive(panel, paintWall(x, y));
        expect(res.ok, res.why).toBe(true);
        expect(results).toEqual([{ ok: true, regionId: SHUFFLED_ROOM, changed: true }]);
        expect(panel.world.tiles[y * payload.width + x]).toBe(1);
        expect(cells(panel.world.items)).toEqual(cells(placedWorld(rules).items));
        expect(own(_lastSavedPayloadOf(panel.world))).toEqual(own(payload));
    });
});

describe('F6 lab-maze-hazards: a block and a place where it sinks, made in the lab, played on the panel', () => {
    // ⛓ a room with a straight way of four open tiles from its entrance to the east; the block goes on the second, the sink on the third
    const rules = rulesOf('procgen_maze/AP_1/AP_1_rules.json');
    const [R, { x: ex, y }] = Object.entries(rules.preset_sidecars['1']).map(([id, { playable_payload: p }]) => [id, p.entrance, p])
        .find(([, e, p]) => [0, 1, 2, 3].every((d) => e.x + d < p.width && p.tiles[e.y * p.width + e.x + d] === 0)
            && p.items.length === 0 && p.obstacles.length === 0);
    const author = (session) => {
        for (const op of [{ op: 'setBlock', x: ex + 1, y }, { op: 'toggleSink', x: ex + 2, y }]) expect(session.apply(op).ok).toBe(true);
    };
    /** The pushed block sinks, the tile is marked all along, and Reset Player brings the block back. */
    const plays = (panel) => {
        panel.rootElement ??= { focus() {} };
        panel.fogEnabled = false; // ⛓ fog hides the marker of a tile not seen yet, like everything on it
        const marks = () => {
            const ctx = recordingContext();
            panel._drawWorld({ getContext: () => ctx, width: 0, height: 0 }, null);
            return ctx.__log.filter((op) => op === `fillStyle=${bytes(COLORS.blockSink)}`).length;
        };
        panel._onResetPlayerClick();
        expect([panel.state.blocks, marks()]).toEqual([[`${ex + 1},${y}`], 1]);
        for (let i = 0; i < 2; i += 1) panel._handleKeydown({ key: 'ArrowRight', shiftKey: false, preventDefault: () => {} });
        expect([panel.state.player_pos, panel.state.blocks, marks()]).toEqual([{ x: ex + 2, y }, [], 1]);
        panel._onResetPlayerClick();
        expect([panel.state.player_pos, panel.state.blocks]).toEqual([{ x: ex, y }, [`${ex + 1},${y}`]]);
    };

    it('through the loaded room\'s own door, which no button of the app calls yet', () => {
        const panel = panelOn(rules, R);
        const { res, results } = drive(panel, author);
        expect(res.ok, res.why).toBe(true);
        expect(results).toEqual([{ ok: true, regionId: R, changed: true }]);
        plays(panel);
    });

    /** The APWorld Editor's Edit ▸ on `region`, the lab's own close, and the one op the editor makes of it: the changed world. */
    async function editedInEditor(region, edit) {
        const inspection = await inspectRegionRoom(rules, '1', region);
        expect(inspection.why ?? null).toBeNull();
        const set = createSetSession(createMazeSetAdapter(), { library: structuredClone(inspection.session.record), overlay: {} });
        const session = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
        edit(session);
        closeRoomSession(set, session, 0);
        const { op, error } = await buildSidecarOp({ saved: set.record(), inspection });
        expect(error).toBeUndefined();
        const changed = applyRulesDocOp(rules, op);
        expect(changed.ok, changed.error).toBe(true);
        return JSON.parse(bytes(changed.doc));
    }

    it('through the APWorld Editor, the way a person has: Edit ▸ on the region, close the room, then load the changed world', async () => {
        const changed = await editedInEditor(R, author);
        plays(panelOn(changed, R));
        expect((await inspectRegionRoom(changed, '1', R)).why ?? null).toBeNull(); // ⛓ and Edit ▸ takes the room again
    });

    /* ⛓ region_1_0's one way to exit_1 runs north through (4,3), (4,2), (4,1) and then east: a block on (4,3) can only be pushed
     *   north, into the corner that shuts the way. The sink on (4,2) is what keeps it open. */
    it.each([
        ['a sink', [{ op: 'toggleSink', x: 4, y: 2 }], { '': true, key_red: true }],
        ['a sink under a red door', [{ op: 'setObstacle', x: 4, y: 2, id: 'door_red' }, { op: 'toggleSink', x: 4, y: 2 }], { '': false, key_red: true }],
        ['no sink (the control)', [], { '': false, key_red: false }],
    ])('…and the changed world has the rules of the room as edited, with %s in the block\'s way', async (_, ops, way) => {
        const changed = await editedInEditor('region_1_0', (session) => {
            for (const op of [{ op: 'setBlock', x: 4, y: 3 }, ...ops]) expect(session.apply(op).ok).toBe(true);
        });
        const { exits, locations } = changed.regions['1'].region_1_0;
        const payload = changed.preset_sidecars['1'].region_1_0.playable_payload;
        const at = new Map([...payload.exits.map((e) => [e.exit_id, e]), ...payload.items.map((i) => [i.locationName, i])]);
        expect(exits.length + locations.length).toBe(4);
        for (const held of ['', 'key_red']) {
            const inv = new Set(held ? [held] : []);
            const { cells, capped } = truthCells(deserialize(structuredClone(payload)), inv); // ⛓ the engine, from the region's entrance
            expect(capped).toBeFalsy();
            for (const e of [...exits, ...locations]) {
                const { x, y: ey } = at.get(e.name);
                expect(Boolean(evaluateRuleAgainstInventory(e.access_rule, inv)), `${e.name} holding "${held}"`).toBe(cells.has(`${x},${ey}`));
            }
            expect(Boolean(evaluateRuleAgainstInventory(exits.find((e) => e.name === 'exit_1').access_rule, inv)), held).toBe(way[held]);
        }
    });
});

/* ══════════════════════════════════════════════════════════════════════ */

describe('⛓⛓ S5 maze-panel-edit-in-lab: the press, the connection and another world', () => {
    const PM = 'procgen_maze/AP_1/AP_1_rules.json';
    const SPM = 'seedling_playthrough_maze/AP_1/AP_1_rules.json';
    const pmRegions = () => Object.keys(rulesOf(PM).preset_sidecars['1']);
    const payloadIn = (rules, region) => rules.preset_sidecars['1'][region].playable_payload;
    beforeEach(() => _resetDoorForTests());

    /** A panel whose connection and loaded world the row sets, as the app's panel answers them. */
    function onlinePanel(rel, region, { panel = null } = {}) {
        const rules = rulesOf(rel);
        const p = panelOn(rules, region);
        const net = panel?.net ?? { on: false, gone: new Set() };
        p.isConnectedToServer = () => net.on;
        p.holdsLoadedWorld = (world) => !net.gone.has(world);
        return Object.assign(p, { net });
    }
    /** Press, and hold the room open in the lab; `close(edit)` is the reader's CLOSE. */
    function openHeld(panel) {
        const lab = fakeLab();
        lab.transport.raise = vi.fn();
        const results = [];
        const res = openLoadedRoomInLab(panel, { bus: lab.bus, transport: lab.transport, onDone: (r) => results.push(r) });
        if (!res.ok) return { res, results, lab };
        const held = { library: lab.transport.record, overlay: {} };
        lab.announce(null, held);
        lab.announce(0, held);
        return {
            res, results, lab,
            close(edit = null) {
                const set = createSetSession(createMazeSetAdapter(), held);
                const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
                const room = createEditSession(mazeEditAdapter, world);
                edit?.(room, world);
                closeRoomSession(set, room, 0);
                lab.announce(null, set.record());
                return results;
            },
        };
    }
    const fieldsOf = (world) => ({ ...world });

    it('changed offline, then connected: the room is as it was loaded, and its changes come back after a disconnect', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const { world } = panel;
        const { x, y, at } = freeFloorCell(payloadIn(rulesOf(PM), region));
        const asLoaded = fieldsOf(world);
        const { results } = drive(panel, paintWall(x, y));
        expect(loadedRoomDoneText(results[0])).toBe(changedText(region));
        const changed = _lastSavedPayloadOf(world);
        expect(world.tiles[at]).toBe(changed.tiles[at]);

        panel.net.on = true;
        expect(putBackChangedRooms(panel)).toEqual([{ regionId: region, world, text: keptWhileConnectedText(region) }]);
        expect(panel.world).toBe(world);
        // (the engine's own lazy lookup, `_exitsByPos`, may have been built meanwhile, from these same exits)
        expect(Object.keys(world).filter((k) => !k.startsWith('_')).sort()).toEqual(Object.keys(asLoaded).filter((k) => !k.startsWith('_')).sort());
        for (const k of Object.keys(asLoaded)) expect(world[k], k).toBe(asLoaded[k]);
        expect(putBackChangedRooms(panel)).toEqual([]); // a second login has nothing to put back
        expect(openLoadedRoomInLab(panel).why).toBe(CONNECTED_REFUSAL_TEXT);

        // ⛔ disconnect, press, CLOSE without a new edit: compared with the room in play, so the changes are back
        panel.net.on = false;
        const again = drive(panel);
        expect(again.results).toEqual([{ ok: true, regionId: region, changed: true }]);
        expect(loadedRoomDoneText(again.results[0])).toBe(changedText(region));
        expect(bytes(_lastSavedPayloadOf(world))).toBe(bytes(changed));
        expect(world.tiles[at]).toBe(changed.tiles[at]);
        // …and the next login puts it back again
        panel.net.on = true;
        expect(putBackChangedRooms(panel).map((r) => r.regionId)).toEqual([region]);
        expect(world.tiles[at]).toBe(asLoaded.tiles[at]);
    });

    it('changed, connected, disconnected, changed again, connected again: the loaded room is back, byte for byte', () => {
        const rules = rulesOf(PM);
        const region = pmRegions().find((r) => payloadIn(rules, r).obstacles?.length > 0);
        const original = payloadIn(rules, region);
        const panel = onlinePanel(PM, region);
        const { world } = panel;
        const fresh = deserialize(original);
        const captured = (w) => bytes(LAB_CAPTURE_DEPS.serialize(w, LAB_CAPTURE_DEPS.extract(w, { regionId: region })));
        const loaded = captured(fresh);
        const expectLoaded = () => {
            expect(captured(world)).toBe(loaded);
            for (const k of Object.keys(fresh)) if (!k.startsWith('_')) expect(world[k], k).toEqual(fresh[k]);
        };
        const cells = [freeFloorCell(original)];
        cells.push(freeFloorCell(original, [`${cells[0].x},${cells[0].y}`]));
        const door = original.obstacles[0];
        const edits = [
            // a tile, and an entry of a map the loaded world holds
            (room) => {
                paintWall(cells[0].x, cells[0].y)(room);
                expect(room.apply({ op: 'clearEntity', x: door.x, y: door.y }).ok).toBe(true);
            },
            paintWall(cells[1].x, cells[1].y),
        ];
        for (const edit of edits) {
            panel.net.on = false;
            expect(drive(panel, edit).results).toEqual([{ ok: true, regionId: region, changed: true }]);
            expect(captured(world)).not.toBe(loaded);
            panel.net.on = true;
            expect(putBackChangedRooms(panel)).toHaveLength(1);
            expectLoaded();
        }
    });

    it('connected while the room is open in the lab: CLOSE uses nothing and keeps the work', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const { x, y, at } = freeFloorCell(payloadIn(rulesOf(PM), region));
        const before = fieldsOf(panel.world);
        const held = openHeld(panel);
        expect(held.res.text).toBe(openInLabText(region));
        panel.net.on = true;
        const [r] = held.close(paintWall(x, y));
        expect(r).toEqual({ ok: false, regionId: region, why: keptWhileConnectedText(region) });
        expect(fieldsOf(panel.world)).toEqual(before);
        panel.net.on = false;
        expect(drive(panel).results).toEqual([{ ok: true, regionId: region, changed: true }]);
        expect(panel.world.tiles[at]).not.toBe(before.tiles[at]);
    });

    it('kept changes that are undone in the lab are not kept any longer', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const original = payloadIn(rulesOf(PM), region);
        const { x, y } = freeFloorCell(original);
        drive(panel, paintWall(x, y));
        panel.net.on = true;
        putBackChangedRooms(panel);
        panel.net.on = false;
        const back = drive(panel, (room) => expect(room.apply({ op: 'setTile', x, y, tile: 'floor' }).ok).toBe(true));
        expect(back.results).toEqual([{ ok: true, regionId: region, changed: false }]);
        expect(loadedRoomDoneText(back.results[0])).toBe(unchangedText(region));
        expect(drive(panel).results).toEqual([{ ok: true, regionId: region, changed: false }]);
        expect(bytes(_lastSavedPayloadOf(panel.world))).toBe(bytes(original));
    });

    it('two changed rooms are both put back, each with its own sentence; an unchanged one is not named', () => {
        const [a, b, c] = pmRegions();
        const first = onlinePanel(PM, a);
        const second = onlinePanel(PM, b, { panel: first });
        const third = onlinePanel(PM, c, { panel: first });
        for (const p of [first, second]) {
            const { x, y } = freeFloorCell(p.world === first.world ? payloadIn(rulesOf(PM), a) : payloadIn(rulesOf(PM), b));
            drive(p, paintWall(x, y));
        }
        drive(third);
        expect(putBackChangedRooms(first).map((r) => r.text)).toEqual([keptWhileConnectedText(a), keptWhileConnectedText(b)]);
    });

    it('another world was loaded before CLOSE: not used, and said; the changed rooms of the old world are forgotten', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const { x, y } = freeFloorCell(payloadIn(rulesOf(PM), region));
        const adopt = vi.spyOn(panel, 'adoptRoomFromLab');
        const held = openHeld(panel);
        panel.net.gone.add(panel.world);
        expect(held.close(paintWall(x, y))).toEqual([{ ok: false, regionId: region, why: otherWorldText(region) }]);
        expect(adopt).not.toHaveBeenCalled();

        const other = onlinePanel(PM, region);
        drive(other, paintWall(x, y));
        forgetReplacedRooms(other); // the loaded world still holds the room: kept
        other.net.on = true;
        expect(putBackChangedRooms(other)).toHaveLength(1);
        other.net.on = false;
        drive(other);
        other.net.gone.add(other.world);
        forgetReplacedRooms(other);
        other.net.gone.clear();
        expect(putBackChangedRooms(other)).toEqual([]);
    });

    it('an unedited CLOSE says so, connected or not', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const held = openHeld(panel);
        panel.net.on = true;
        expect(loadedRoomDoneText(held.close()[0])).toBe(unchangedText(region));
    });

    it('a Seedling room opens while connected, says that the lab only shows it, and its CLOSE changes nothing', () => {
        const panel = onlinePanel(SPM, 'level_6');
        panel.net.on = true;
        const held = openHeld(panel);
        expect([held.res.ok, held.res.text]).toEqual([true, VIEW_ONLY_ROOM_TEXT]);
        expect(held.close()).toEqual([{ ok: true, regionId: 'level_6', changed: false }]);
    });

    it('the same room pressed again: the lab comes forward, nothing is sent, and CLOSE still answers once', () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const held = openHeld(panel);
        const sent = held.lab.transport.record;
        held.lab.transport.raise.mockClear();
        const again = openLoadedRoomInLab(panel, { bus: held.lab.bus, transport: held.lab.transport });
        expect([again.ok, again.again]).toEqual([true, true]);
        expect(held.lab.transport.raise).toHaveBeenCalledTimes(1);
        expect(held.lab.transport.record).toBe(sent);
        expect(held.close()).toEqual([{ ok: true, regionId: region, changed: false }]);
        expect(openHeld(panel).res.again).toBeUndefined();
    });

    it('the press opens the lab\'s tab when there is none; refused while connected, it opens no tab', async () => {
        const [region] = pmRegions();
        const panel = onlinePanel(PM, region);
        const enableModule = vi.fn(async () => {});
        const host = { api: { enableModule }, timeoutMs: 0, sleep: async () => {} };
        panel.net.on = true;
        expect((await pressEditInLab(panel, { host })).why).toBe(CONNECTED_REFUSAL_TEXT);
        expect(enableModule).not.toHaveBeenCalled();
        panel.net.on = false;
        const res = await pressEditInLab(panel, { host });
        expect(enableModule).toHaveBeenCalledTimes(1);
        expect(res.ok).toBe(false); // the row's module manager mounts nothing, and that is said
        expect(res.why).toMatch(/did not appear/);
        // creating the tab throws: still an answer
        enableModule.mockRejectedValueOnce(new Error('no layout'));
        expect(await pressEditInLab(panel, { host })).toMatchObject({ ok: false, why: 'no layout' });
    });
});

describe('⛔ S5: an editable copy never takes the view-only path', () => {
    it('a copy of a Seedling room, edited and closed, is captured in full and comes back with its edit', () => {
        const payload = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json').preset_sidecars['1'].level_6.playable_payload;
        const { entry } = derivedRoomCopyOf(payload, { regionId: 'level_6' });
        const library = stampLibraryIdentity({ schema_version: 1, library_id: 'copy', name: 'copy', entries: [entry] });
        const set = createSetSession(createMazeSetAdapter(), { library, overlay: {} });
        const room = createEditSession(mazeEditAdapter, deserializeMazeWorldWithKinds(entry.payload));
        const { x, y, at } = freeFloorCell(entry.payload);
        paintWall(x, y)(room);
        closeRoomSession(set, room, 0);
        const after = set.record().library.entries[0];
        expect(viewOnlyKindOf(after)).toBeNull();
        expect(after.payload.tiles[at]).not.toBe(payload.tiles[at]);
        const world = deserializeMazeWorldWithKinds(after.payload);
        expect(isDerivedWorld(world)).toBe(false);
        expect(bytes(LAB_CAPTURE_DEPS.extract(world, { regionId: 'level_6' })))
            .toBe(bytes(extractPathsAndObstacles(world, { regionId: 'level_6' })));
    });
});

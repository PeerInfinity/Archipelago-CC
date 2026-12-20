/**
 * nes-maze-rom S13: a maze cell shows the item that is really there (⚖ the maintainer 2026-12-20, "All as recommended."),
 * in every view that plays or draws the loaded world, and in nothing else: rules, checks, recordings and every path that
 * writes a room out keep what they had. The world is the NES converter's own small one (`shuffledWorld.testkit.js`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { overlayServerData } from '../client/core/localRulesOverlay.js';
import { GEM, KEY, PLACES, ROOM, shuffledRules } from '../nesRom/shuffledWorld.testkit.js';
import { readMazeRules } from '../nesRom/worldInput.js';
import { drawOtherPlayersItem, OTHER_PLAYERS_ITEM_LOOK, otherPlayersItemId, worldWithOwnItems } from '../procgenCore/placedMazeItems.js';
import { buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { buildRegionMapModel } from '../regionMap/regionMapModel.js';
import { reconstructResultFromSidecars } from '../procgenPipeline/compositeMapDocument.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { ACTION_MOVE } from '../shared/actionQueue/actionTypes.js';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { createState } from './mazeRoomEngine.js';
import './mazeRoomLibrary.js';
import { TILE_PX } from './mazeRoomRender.js';
import { mazeWorldDigest, refuseReplayPreconditions, stampRecordingPreconditions } from './mazeQueueExecutor.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { MazeRoomUI } from './mazeRoomUI.js';

const maze = substrateRegistry.get('maze');
const payloadOf = (rules) => rules.preset_sidecars['1'][ROOM].playable_payload;
const played = (rules) => buildWarehouse(rules, '1', substrateRegistry).regions.get(ROOM).world;
const asDocument = (rules) => maze.deserializeWorld(payloadOf(rules));
const cellOf = (p) => `${p.x},${p.y}`;
const REAL = new Map(Object.values(PLACES).map((p) => [cellOf(p), p.player === 1 ? p.item : otherPlayersItemId(p.item)]));

/** The same world from the server: no item ids in its cells, the placements from the room's scouts. */
function connected(rules) {
    const doc = structuredClone(rules);
    const scouts = doc.regions['1'][ROOM].locations.map((l) => ({
        locationId: l.id, itemId: 1, itemName: l.item.name, player: l.item.player, progression: true,
    }));
    for (const l of doc.regions['1'][ROOM].locations) delete l.item;
    for (const i of payloadOf(doc).items) delete i.id;
    return overlayServerData(doc, '1', { slot: 1, names: { 1: 'One', 2: 'Two' }, seedName: 'S', scouts });
}

afterEach(() => vi.restoreAllMocks());

describe('one picture of a cell, everywhere the world is played or drawn', () => {
    it('maze panel, Region Map and NES view hold the same item in the same cell, for a file and for a connected room', () => {
        for (const rules of [shuffledRules(), connected(shuffledRules())]) {
            expect([...played(rules).items].sort()).toEqual([...REAL].sort());
            const node = [...buildRegionMapModel({ rules, player: '1' }).cells.values()].find((c) => c.region?.playable_payload?.items);
            expect([...node.region.playable_payload.items].sort()).toEqual([...REAL].sort());
            expect([...readMazeRules(rules).rooms.get(ROOM).items].sort()).toEqual([...REAL].sort());
        }
    });

    it('every other player\'s item has one colour and symbol, its row keeps the real name', () => {
        const rules = shuffledRules({ places: { ...PLACES, Gem: { ...PLACES.Gem, item: 'Hookshot', player: 3 } } });
        const { itemLib } = played(rules);
        const a = itemLib[otherPlayersItemId(KEY)];
        const b = itemLib[otherPlayersItemId('Hookshot')];
        expect([a.color, a.symbol]).toEqual([b.color, b.symbol]);
        expect([a.name, b.name]).toEqual([KEY, 'Hookshot']);
        expect([a.color, a.symbol]).not.toEqual([itemLib[KEY].color, itemLib[KEY].symbol]);
    });
});

describe('the picture of another player\'s item', () => {
    /** What a painter fills: the white squares (x, y, w, h), and the colours of the discs. */
    function canvas() {
        const seen = { squares: [], discs: [] };
        const state = { fillStyle: null };
        const ctx = new Proxy(state, {
            get: (t, k) => {
                if (k === 'fillRect') return (...r) => { if (t.fillStyle === OTHER_PLAYERS_ITEM_LOOK.color) seen.squares.push(r); };
                if (k === 'arc') return () => { t.arc = true; };
                if (k === 'fill') return () => { if (t.arc) seen.discs.push(t.fillStyle); t.arc = false; };
                if (k === 'measureText') return () => ({ width: 1 });
                return k in t ? t[k] : () => {};
            },
        });
        return { ctx, seen };
    }
    /** The squares the mark is, at the cell of the world whose top left is (x, y). */
    function mark(x, y, px) {
        const { ctx, seen } = canvas();
        drawOtherPlayersItem(ctx, x, y, px);
        return seen.squares;
    }

    it('the maze panel and the Region Map draw the same mark on that cell and no disc; an own item keeps its disc', () => {
        const rules = shuffledRules();
        const world = played(rules);
        const own = world.itemLib[KEY].color;
        const px = TILE_PX;
        const panel = canvas();
        const ui = new MazeRoomUI(null, {});
        ui.render = () => {};
        ui.fogEnabled = false;
        ui.applyLoadedRegion({ region_id: ROOM, world });
        ui._drawWorld({ getContext: () => panel.ctx });
        ui.destroy();
        expect(panel.seen.squares).toEqual(mark(PLACES.Other.x * px, PLACES.Other.y * px, px));
        expect(panel.seen.discs).toContain(own);
        expect(panel.seen.discs).not.toContain(OTHER_PLAYERS_ITEM_LOOK.color);

        const cell = [...buildRegionMapModel({ rules, player: '1' }).cells.values()].find((c) => c.region?.playable_payload?.items);
        const map = canvas();
        maze.compositeMap.drawRegion(map.ctx, cell.region, { offX: 0, offY: 0, tilePx: px, tileArt: null, tileKinds: null });
        expect(map.seen.squares).toEqual(mark(PLACES.Other.x * px, PLACES.Other.y * px, px));
        expect(map.seen.discs).toContain(own);
        expect(map.seen.discs).not.toContain(OTHER_PLAYERS_ITEM_LOOK.color);
    });
});

describe('look only', () => {
    it('a gate, plain or counted, answers the same with the document\'s cells and with the placed ones', () => {
        const rules = shuffledRules();
        const counted = { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: KEY, count: 2 } } };
        for (const world of [asDocument(rules), played(rules)]) {
            world.obstacleLib = { ...world.obstacleLib, counted };
            const door = [...world.obstacles.values()][0];
            const open = (inv) => [door, 'counted'].map((id) => isObstacleCleared(id, inv, world.obstacleLib));
            expect(open(new Map())).toEqual([false, false]);
            expect(open(new Map([[KEY, 1]]))).toEqual([true, false]);
            expect(open(new Map([[KEY, 2]]))).toEqual([true, true]);
            expect(open(new Map([[otherPlayersItemId(KEY), 2], [GEM, 2]]))).toEqual([false, false]);
        }
    });

    it('every location is still found at its cell', () => {
        const rules = shuffledRules();
        expect(played(rules).itemLocationNames).toEqual(asDocument(rules).itemLocationNames);
    });

    it('reading the world for play changes nothing in the loaded document', () => {
        for (const rules of [shuffledRules(), connected(shuffledRules())]) {
            const before = JSON.stringify(rules);
            played(rules);
            buildRegionMapModel({ rules, player: '1' });
            readMazeRules(rules);
            expect(JSON.stringify(rules)).toBe(before);
        }
    });

    it('a connected document keeps its maze cells as the server sent them', () => {
        for (const item of payloadOf(connected(shuffledRules())).items) expect(item).not.toHaveProperty('id');
    });
});

describe('every path that writes a room out keeps the room\'s own items', () => {
    const own = new Map(Object.values(PLACES).map((p) => [cellOf(p), p.old]));
    const cells = (payload) => payload.items.map((i) => [`${i.x},${i.y}`, i.id]).sort();

    it('the Maze Lab door and the APWorld Editor\'s room editor open and save the document\'s room', () => {
        const payload = payloadOf(shuffledRules());
        const ctx = { regionId: ROOM, payload, captureDeps: LAB_CAPTURE_DEPS };
        const opened = mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS });
        expect(opened.ok, opened.why).not.toBe(false);
        expect(JSON.stringify(opened.session.record)).not.toContain('other player: ');
        expect(cells(payload)).toEqual([...own].sort());
    });

    it('the pipeline\'s map of the loaded world, which its edits and exports start from, holds the room\'s own items', () => {
        const rules = shuffledRules();
        rules.preset_sidecars['1'][ROOM].grid_cell = { gx: 0, gy: 0 };
        const result = reconstructResultFromSidecars(rules, { playerId: '1' });
        const room = result.grid.getRegion({ gx: 0, gy: 0 });
        const world = room.playable_payload;
        expect([...world.items].sort()).toEqual([...own].sort());
        expect(cells(maze.serializeWorld(world))).toEqual([...own].sort());
    });
});

describe('recordings', () => {
    const walk = ['W', 'W', 'E'].map((d) => ({ actionType: ACTION_MOVE, actionId: d, loops: 1 }));
    const record = (world, level) => stampRecordingPreconditions({ actions: walk }, world, createState(world), { level });

    it('a run recorded before the cells showed the placed items still replays, byte for byte the same recording', () => {
        const rules = shuffledRules();
        const before = asDocument(rules);
        const old = record(before, before);
        const now = played(rules);
        const bytes = JSON.stringify(old);
        // the digest covers the cells, so the level has to be the document's
        expect(mazeWorldDigest(now)).not.toBe(old.worldDigest);
        const level = worldWithOwnItems(now, rules, '1', ROOM);
        expect(refuseReplayPreconditions(old, { world: now, level })).toBe(null);
        expect(JSON.stringify(old)).toBe(bytes);
        expect(record(now, level).worldDigest).toBe(old.worldDigest);
        // an edited level is still another level
        const moved = { ...now, tiles: now.tiles.slice() };
        moved.tiles[0] = moved.tiles[0] ? 0 : 1;
        expect(refuseReplayPreconditions(old, { world: moved, level: worldWithOwnItems(moved, rules, '1', ROOM) })).toMatch(/different level/);
    });

    it('a run recorded in a connected room fits after a reconnect to the same room', () => {
        const join = () => connected(shuffledRules());
        const [first, again] = [join(), join()];
        const was = played(first);
        const rec = record(was, worldWithOwnItems(was, first, '1', ROOM));
        const now = played(again);
        expect(refuseReplayPreconditions(rec, { world: now, level: worldWithOwnItems(now, again, '1', ROOM) })).toBe(null);
        expect(JSON.stringify(again)).toBe(JSON.stringify(first)); // and the saved queues are filed under the same hash
    });

    it('a room of a shared level finds its carrier\'s items', () => {
        const rules = shuffledRules();
        rules.preset_sidecars['1'][ROOM].shared_world = 'L';
        rules.preset_sidecars['1'].alias = { substrate: 'maze', shared_world: 'L' };
        expect(mazeWorldDigest(worldWithOwnItems(played(rules), rules, '1', 'alias'))).toBe(mazeWorldDigest(asDocument(rules)));
    });

    it('the panel replays that old recording', () => {
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
        const rules = shuffledRules();
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel.applyLoadedRegion({ region_id: ROOM, world: played(rules) });
        panel._cachedRulesData = rules;
        panel._cachedRulesPlayer = '1';
        const before = asDocument(rules);
        expect(panel._refuseReplayPreconditions(record(before, before))).toBe(null);
        panel.destroy();
    });
});

describe('the walker\'s words and events carry the real name', () => {
    it('the log, the check and the visit name the item, never the cell\'s id', () => {
        const sent = [];
        vi.spyOn(MazeRoomUI.prototype, 'apis', 'get').mockReturnValue({
            dispatcher: { publish: (name, data) => { if (name === 'system:locationCheck') sent.push([data.locationName, data.itemId]); } },
        });
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
        vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
        const rules = shuffledRules();
        const panel = new MazeRoomUI(null, {});
        panel.rootElement = { focus() {}, querySelector: () => null };
        panel.render = () => {};
        panel.applyLoadedRegion({ region_id: ROOM, world: played(rules) });
        panel._cachedRulesData = rules;
        panel._cachedRulesPlayer = '1';
        panel._handleWalkToCommand({ kind: 'tile', x: PLACES.Other.x, y: PLACES.Other.y });
        panel._visualizerWalk('instant');
        expect(sent).toContainEqual(['Other', KEY]);
        const log = JSON.stringify(panel._visualizer.getState());
        expect(log).toContain("(another player's item).");
        expect(log).toContain(`Picked up ${KEY}`);
        expect(log).not.toContain('other player: ');
        panel.destroy();
    });
});

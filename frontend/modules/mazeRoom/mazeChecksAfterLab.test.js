/**
 * lab-placed-items (⚖ the maintainer 2026-12-24, 059a7b85): after CLOSE a check of the played room has its item and its lock again,
 * and the Maze Room panel says what a placed item does and which check can't be made. The panel is the real `MazeRoomUI`; the
 * lab page is a fake on the page transport, closing through the lab's own `closeRoomSession` and `placedItemsSince`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { centralRegistry } from '../../app/core/centralRegistry.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import './mazeRoomLibrary.js'; // registers the maze substrate
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createPageLabBus } from '../procgenLab/labRoomEditor.js';
import { LAB_EVENTS } from '../procgenCore/labProtocol.js';
import { makeSetRecordEnvelope } from '../procgenCore/labRoomEnvelope.js';
import { createOpeningKeeper, isOpeningReport } from '../procgenCore/labOpening.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { isOtherPlayersItemId, placedMazePayload } from '../procgenCore/placedMazeItems.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, placedItemsSince } from './mazeSetAdapter.js';
import { NATIVE_MARKER } from './mazeDerivedCopy.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import {
    CHECK_KEEPS_ITEM_TEXT, ITEMS_ONLY_DRAWN_TEXT, OTHER_PLAYER_WAITS_TEXT, _lastSavedPayloadOf, _resetDoorForTests, changedText,
    coveredCheckText, labRoundTrip, loadedRoomDoneText, openLoadedRoomInLab, otherWorldText, roomBaseline, unchangedText,
} from './mazeLoadedRoomDoor.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const rulesOf = (rel) => JSON.parse(readFileSync(PRESETS + rel, 'utf8'));
const bytes = (o) => JSON.stringify(o);
const same = (a, b) => a.x === b.x && a.y === b.y;
const AP2 = 'procgen_maze/AP_2/AP_2_rules.json';
const MULTI = 'multiworld/AP_05594871498841892311/AP_05594871498841892311_P1_rules.json';
const LOCKED = 'procgen_topdown/AP_1/AP_1_rules.json';

const checksOf = (p) => p.items.filter((i) => i.locationName);
const lockAt = (p, c) => p.obstacles.find((o) => same(o, c));
/** The first maze room of `rules` with a check that `test(check, payload, region)` takes: `{region, payload, check}`. */
function roomWith(rules, test) {
    for (const [region, e] of Object.entries(rules.preset_sidecars['1'])) {
        const payload = e.substrate === 'maze' ? e.playable_payload : null;
        const check = payload && checksOf(payload).find((c) => test(c, payload, region));
        if (check) return { region, payload, check };
    }
    throw new Error('no such room');
}
const shownId = (rules, payload, c) => placedMazePayload(rules, '1', payload).items.find((i) => same(i, c)).id;
const freeCells = (p) => p.tiles.flatMap((t, i) => {
    const c = { x: i % p.width, y: Math.floor(i / p.width) };
    return t === 0 && ![p.entrance, ...p.exits, ...p.items, ...p.obstacles].some((o) => same(o, c)) ? [c] : [];
});

/** The lab opens this room again with an exit at `c`: the exit cuts nothing off. */
const opensWithExitAt = (region, p, c) => roomBaseline(region, labRoundTrip(region, p, (session) => {
    session.apply(erase(c));
    expect(session.apply({ op: 'setExit', x: c.x, y: c.y }).ok).toBe(true);
}), { loaded: p }).ok;

function panelOn(rules, region) {
    const panel = new MazeRoomUI(null, {});
    vi.spyOn(panel, 'render').mockImplementation(() => {});
    const world = substrateRegistry.get('maze').deserializeWorld(rules.preset_sidecars['1'][region].playable_payload);
    panel.applyLoadedRegion({ region_id: region, world });
    panel._cachedRulesData = rules;
    panel._cachedRulesPlayer = '1';
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => ({ regions: new Map([[region, { world }]]) }));
    return panel;
}

/** One visit to the lab: open, `edit(press, session)`, CLOSE. Its answer, and the panel's line. `beforeClose` runs in between. */
function visit(panel, edit = null, { beforeClose = null } = {}) {
    const bus = createPageLabBus();
    const keeper = createOpeningKeeper();
    let record = null;
    const transport = { substrate: 'maze', iframeId: 'placed-items', load(r, { opening }) { record = r; keeper.begin(opening); return true; }, navigate() {} };
    const results = [];
    const res = openLoadedRoomInLab(panel, { bus, transport, onDone: (r) => results.push(r) });
    expect(res.ok, res.why).toBe(true);
    const say = (room, rec) => {
        expect(isOpeningReport(keeper.report())).toBe(true);
        bus.publish(LAB_EVENTS.levelChanged, { substrate: 'maze', iframeId: 'placed-items', payload: makeSetRecordEnvelope({ substrate: 'maze', room, record: rec, opening: keeper.report() }) });
    };
    const set = createSetSession(createMazeSetAdapter(), { library: record, overlay: {} });
    say(null, set.record());
    keeper.roomOpened(0);
    say(0, set.record());
    const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
    const opened = new Map(world.items);
    const session = createEditSession(mazeSetRoomEditAdapter, world);
    edit?.((op) => { const r = session.apply(op); expect(r.ok, r.description).toBe(true); return r; }, session);
    closeRoomSession(set, session, 0);
    keeper.roomEnded({ closed: true, placed: placedItemsSince(opened, session.record()) });
    beforeClose?.();
    say(null, set.record());
    expect(results).toHaveLength(1);
    return { ...results[0], text: loadedRoomDoneText(results[0]), report: keeper.report() };
}
const erase = (c) => ({ op: 'clearEntity', x: c.x, y: c.y, thingsFirst: true });
const item = (c, id = 'key_red') => ({ op: 'setItem', x: c.x, y: c.y, id });
const presses = (...ops) => (press) => ops.forEach(press);
/** What the room is now: what the door keeps of it, or the loaded one. */
const roomNow = (panel, payload) => _lastSavedPayloadOf(panel.world) ?? payload;

beforeEach(() => _resetDoorForTests());

describe('a check keeps its item', () => {
    const rules = rulesOf(AP2);
    const { region, payload, check } = roomWith(rules, (c, p) => !lockAt(p, c));
    const other = Object.keys({ key_red: 1, key_blue: 1 }).find((id) => id !== shownId(rules, payload, check));
    const [spot] = freeCells(payload);

    it('erased: it is back, the room is the loaded one, and only the sentence about checks is said', () => {
        const panel = panelOn(rules, region);
        const items = [...panel.world.items];
        const r = visit(panel, presses(erase(check)));
        expect(r).toMatchObject({ ok: true, changed: false });
        expect(r.text).toBe(CHECK_KEEPS_ITEM_TEXT);
        expect(_lastSavedPayloadOf(panel.world)).toBeNull();
        expect([...panel.world.items]).toEqual(items);
        expect([...panel.world.itemLocationNames.values()]).toContain(check.locationName);
    });

    it('replaced by another item: the same, and the panel does not say that the room was not changed', () => {
        const panel = panelOn(rules, region);
        const r = visit(panel, presses(erase(check), item(check, other)));
        expect(r.text).toBe(CHECK_KEEPS_ITEM_TEXT);
        expect(_lastSavedPayloadOf(panel.world)).toBeNull();
    });

    it('erased, and the very item that lies there put back: nothing was replaced', () => {
        const r = visit(panelOn(rules, region), presses(erase(check), item(check, shownId(rules, payload, check))));
        expect(r.text).toBe(unchangedText(region));
    });

    it('moved: the original lies in its old place, the moved one is a picture, and both sentences are said in order', () => {
        const panel = panelOn(rules, region);
        const r = visit(panel, presses(erase(check), item(spot)));
        expect(r.text).toBe(`${changedText(region)} ${ITEMS_ONLY_DRAWN_TEXT} ${CHECK_KEEPS_ITEM_TEXT}`);
        const now = roomNow(panel);
        expect(now.items.find((i) => same(i, check))).toEqual(check);
        expect(now.items.find((i) => same(i, spot)).locationName).toBeNull();
    });

    it('moved away and back, or undone: nothing is said', () => {
        const slot = (session) => session.record().items.get(`${check.x},${check.y}`);
        const r = visit(panelOn(rules, region), (press, session) => {
            const id = slot(session);
            [erase(check), item(spot, id), erase(spot), item(check, id)].forEach(press);
        });
        expect(r.text).toBe(unchangedText(region));
        expect(r.report.placed).toBeUndefined();
        const undone = visit(panelOn(rules, region), (press, session) => {
            presses(erase(check), item(check, other), item(spot))(press);
            while (session.undo());
        });
        expect(undone.text).toBe(unchangedText(region));
        expect(undone.report.placed).toBeUndefined();
    });

    it('an item on an empty spot: only drawn; the next visit does not say it again', () => {
        const panel = panelOn(rules, region);
        expect(visit(panel, presses(item(spot))).text).toBe(`${changedText(region)} ${ITEMS_ONLY_DRAWN_TEXT}`);
        const kept = bytes(roomNow(panel));
        expect(visit(panel).text).toBe(unchangedText(region));
        expect(visit(panel, presses(erase(check))).text).toBe(CHECK_KEEPS_ITEM_TEXT);
        expect(bytes(roomNow(panel))).toBe(kept);
    });

    it('an unedited room, and an edit that has nothing to do with items or checks, say no more than before', () => {
        const panel = panelOn(rules, region);
        expect(visit(panel).text).toBe(unchangedText(region));
        expect(_lastSavedPayloadOf(panel.world)).toBeNull();
        expect(visit(panel, presses({ op: 'setTile', ...spot, tile: 'wall' })).text).toBe(changedText(region));
        expect(roomNow(panel).items).toEqual(payload.items);
    });

    it('a check made by the time of CLOSE: its item is back, and nothing is said about it', () => {
        const panel = panelOn(rules, region);
        const made = () => { panel.externalCheckedLocations = new Set([check.locationName]); };
        expect(visit(panel, presses(erase(check)), { beforeClose: made }).text).toBe(unchangedText(region));
        expect(visit(panel, presses(erase(check), { op: 'setTile', ...check, tile: 'wall' })).text).toBe(changedText(region));
        expect(roomNow(panel).items.some((i) => same(i, check))).toBe(false);
        visit(panel, presses({ op: 'setTile', ...check, tile: 'floor' }));
        expect(bytes(roomNow(panel))).toBe(bytes(payload));
    });

    it('another world was loaded before CLOSE: that is said, not a sentence about a room that is gone', () => {
        const panel = panelOn(rules, region);
        panel.holdsLoadedWorld = () => false;
        expect(visit(panel, presses(erase(check))).text).toBe(otherWorldText(region));
    });
});

describe('something stands in the check\'s place', () => {
    const rules = rulesOf(AP2);
    const { region, payload, check } = roomWith(rules, (c, p, id) => !lockAt(p, c) && opensWithExitAt(id, p, c));
    const [spot] = freeCells(payload);
    it.each([
        ['a wall', { op: 'setTile', tile: 'wall' }, { op: 'setTile', tile: 'floor' }],
        ['a door', { op: 'setObstacle', id: 'door_blue' }, { op: 'clearEntity', thingsFirst: true }],
        ['an exit', { op: 'setExit' }, { op: 'clearExit' }],
        ['a lock with a rule', { op: 'setRuleLock', rule: { rule: 'Has', args: { item_name: 'key_blue' } } }, { op: 'clearEntity', thingsFirst: true }],
    ])('%s: the check is named; it is named again until the spot is clear, and then the item is back', (_what, cover, clear) => {
        const panel = panelOn(rules, region);
        const at = { x: check.x, y: check.y };
        const said = coveredCheckText(check.locationName);
        expect(visit(panel, presses(erase(check), { ...cover, ...at })).text).toBe(`${changedText(region)} ${said}`);
        expect(roomNow(panel).items.some((i) => same(i, check))).toBe(false);
        expect(visit(panel).text).toBe(said);
        expect(visit(panel, presses({ ...clear, ...at })).text).toBe(`${changedText(region)} ${CHECK_KEEPS_ITEM_TEXT}`);
        const now = roomNow(panel);
        expect(now.items).toEqual(payload.items);
        expect([now.tiles, now.obstacles, now.exits]).toEqual([payload.tiles, payload.obstacles, payload.exits]);
    });

    it('an item laid on the cleared spot in the second visit gives way to the check\'s own', () => {
        const panel = panelOn(rules, region);
        visit(panel, presses(erase(check), { op: 'setTile', x: check.x, y: check.y, tile: 'wall' }));
        const r = visit(panel, presses({ op: 'setTile', x: check.x, y: check.y, tile: 'floor' }, item(check, 'key_blue'), item(spot)));
        expect(r.text).toBe(`${changedText(region)} ${ITEMS_ONLY_DRAWN_TEXT} ${CHECK_KEEPS_ITEM_TEXT}`);
        expect(roomNow(panel).items.find((i) => same(i, check))).toEqual(check);
    });

    /** ⛓ lab-moving-hazards: nothing can be put on a hazard's path. ⛔ MUTANT: `pressRefusalBy` without `pathRefusal` puts the item there. */
    it('a moving hazard whose path crosses the check: the check is named, and with the hazard gone the room is the loaded one', () => {
        // ⛓ from the check, two tiles straight on
        const pathFrom = (c, p) => Object.entries({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] })
            .map(([dir, [dx, dy]]) => ({ dir, tiles: [1, 2].map((n) => ({ x: c.x + n * dx, y: c.y + n * dy })) }))
            .find(({ tiles }) => tiles.every((t) => freeCells(p).some((f) => same(f, t))));
        const room = roomWith(rules, (c, p) => !lockAt(p, c) && pathFrom(c, p));
        const { dir, tiles } = pathFrom(room.check, room.payload);
        const hazard = { op: 'setMovingHazard', x: room.check.x, y: room.check.y, shape: 'linear', length: 3, dir };
        const panel = panelOn(rules, room.region);
        const said = coveredCheckText(room.check.locationName);
        expect(visit(panel, presses(erase(room.check), hazard)).text).toBe(`${changedText(room.region)} ${said}`);
        expect(roomNow(panel).items.some((i) => same(i, room.check))).toBe(false);
        expect(visit(panel).text).toBe(said);
        expect(visit(panel, presses(erase(tiles[1]))).text).toBe(`${changedText(room.region)} ${CHECK_KEEPS_ITEM_TEXT}`);
        expect(bytes(roomNow(panel))).toBe(bytes(room.payload));
    });

    it('an entrance does not cover a check: the item lies there again', () => {
        const panel = panelOn(rules, region);
        expect(visit(panel, presses(erase(check), { op: 'setEntrance', x: check.x, y: check.y })).text).toBe(`${changedText(region)} ${CHECK_KEEPS_ITEM_TEXT}`);
        expect(roomNow(panel).items).toEqual(payload.items);
    });
});

/** ⚖ the maintainer 2026-12-24 (6f6895ef): a placed exit has no side, which the lab otherwise takes for a Seedling room's. */
describe('a room an exit was placed in', () => {
    const rules = rulesOf(AP2);
    const spotIn = (p, id) => freeCells(p).find((c) => opensWithExitAt(id, p, c));
    const { region, payload } = roomWith(rules, (_c, p, id) => spotIn(p, id) !== undefined);
    const spot = spotIn(payload, region);
    const i = payload.tiles.indexOf(1);
    const elsewhere = { x: i % payload.width, y: Math.floor(i / payload.width) };
    const exit = { op: 'setExit', ...spot };
    const dig = { op: 'setTile', ...elsewhere, tile: 'floor' };

    it('opens for editing again, stays byte for byte the same when nothing is edited, and takes an edit', () => {
        const panel = panelOn(rules, region);
        visit(panel, presses(exit));
        const placed = roomNow(panel);
        expect(placed.exits).toHaveLength(payload.exits.length + 1);
        expect(visit(panel).text).toBe(unchangedText(region));
        expect(bytes(roomNow(panel))).toBe(bytes(placed));
        expect(visit(panel, presses(dig)).text).toBe(changedText(region));
        const now = roomNow(panel);
        expect(now.tiles[i]).toBe(0);
        expect(now.exits).toEqual(placed.exits);
        expect(bytes(now)).not.toContain(NATIVE_MARKER);
        expect(panel.world.tiles[i]).toBe(0);
    });

    it('the exit can be taken away, and the room is the loaded one again', () => {
        const panel = panelOn(rules, region);
        visit(panel, presses(exit));
        visit(panel, presses({ op: 'clearExit', ...spot }));
        expect(bytes(roomNow(panel))).toBe(bytes(payload));
    });

    it('an exit without a side in the loaded rules: the room is only shown, as before', () => {
        const loaded = labRoundTrip(region, payload, (session) => { expect(session.apply(exit).ok).toBe(true); });
        const world = rulesOf(AP2);
        world.preset_sidecars['1'][region].playable_payload = loaded;
        expect(visit(panelOn(world, region)).text).toBe(unchangedText(region));
        expect(() => visit(panelOn(world, region), presses(dig))).toThrow(/VIEW-ONLY/);
    });

    it('a room of a Seedling level is only shown, whatever its loaded exits were, and is saved as it is', () => {
        const [id, e] = Object.entries(rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json').preset_sidecars['1'])
            .find(([, s]) => s.substrate === 'maze' && s.playable_payload?.shared_world && s.playable_payload.tiles?.length < 600);
        const room = e.playable_payload;
        const noExits = { ...room, exits: [] };
        expect(bytes(labRoundTrip(id, room, null, noExits))).toBe(bytes(room));
        const at = room.tiles.indexOf(1);
        const floor = { op: 'setTile', x: at % room.width, y: Math.floor(at / room.width), tile: 'floor' };
        expect(() => labRoundTrip(id, room, (session) => session.apply(floor), noExits)).toThrow(/VIEW-ONLY/);
    });
});

describe('whose item it is', () => {
    it.each([['another player\'s', MULTI, true, ` ${OTHER_PLAYER_WAITS_TEXT}`], ['the player\'s own', AP2, false, '']])('%s item', (_whose, world, others, more) => {
        const rules = rulesOf(world);
        const { region, check } = roomWith(rules, (c, p) => isOtherPlayersItemId(shownId(rules, p, c)) === others && !lockAt(p, c));
        const r = visit(panelOn(rules, region), presses(erase(check), { op: 'setTile', x: check.x, y: check.y, tile: 'wall' }));
        expect(r.text).toBe(`${changedText(region)} ${coveredCheckText(check.locationName)}${more}`);
    });
});

describe('the lock on a check\'s own tile', () => {
    const rules = rulesOf(LOCKED);
    const { region, payload, check } = roomWith(rules, (c, p) => p.obstacleLib?.[lockAt(p, c)?.id]?.clear_set_type === 'rule');
    const lock = lockAt(payload, check);

    it.each([
        ['erased with its item', [erase(check)]],
        ['gone under another item', [erase(check), item(check, 'key_blue')]],
        ['given another rule', [{ op: 'setRuleLock', x: check.x, y: check.y, rule: { rule: 'True_' } }]],
    ])('%s: the loaded lock is back with its record', (_what, ops) => {
        const panel = panelOn(rules, region);
        const r = visit(panel, presses(...ops));
        expect(r.text).toBe(CHECK_KEEPS_ITEM_TEXT);
        expect(bytes(roomNow(panel, payload))).toBe(bytes(payload));
        expect(panel.world.obstacles.get(`${check.x},${check.y}`)).toBe(lock.id);
        expect(panel.world.obstacleLib[lock.id]).toEqual(payload.obstacleLib[lock.id]);
    });

    it('no tool puts a lock on a tile that holds an item, so a check without a lock never gets one', () => {
        const free = roomWith(rulesOf(AP2), (c, p) => !lockAt(p, c));
        visit(panelOn(rulesOf(AP2), free.region), (_press, session) => {
            for (const op of [{ op: 'setObstacle', id: 'door_blue' }, { op: 'setRuleLock', rule: { rule: 'False_' } }, { op: 'setSidedLock', side: 'N', item: 'key_red' },
                { op: 'setStruck', feature: 'rock', item: 'key_red', action: 'strike_1' }]) {
                expect(session.apply({ ...op, x: free.check.x, y: free.check.y }), op.op).toMatchObject({ ok: false, reason: 'occupied' });
            }
        });
    });

    it('moved to another tile: the loaded one is back on the check, and the moved one stays', () => {
        const panel = panelOn(rules, region);
        const [spot] = freeCells(payload);
        visit(panel, presses(erase(check), { op: 'setObstacle', ...spot, id: lock.id }));
        const now = roomNow(panel);
        expect(lockAt(now, check)).toEqual(lock);
        expect(lockAt(now, spot).id).toBe(lock.id);
    });

    /** A lock of each kind that has records beside its own, set by the lab's tools on a free tile that then becomes a check's. */
    const plain = roomWith(rulesOf(AP2), (c, p) => !lockAt(p, c));
    const [first, second] = freeCells(plain.payload).filter((c) => c.x > 0 && c.y > 0 && plain.payload.tiles[(c.y - 1) * plain.payload.width + c.x] === 0);
    it.each([
        ['a rock', (c) => [{ op: 'setStruck', ...c, feature: 'rock', item: 'key_red', action: 'strike_1' },
            { op: 'setStance', x: c.x, y: c.y - 1, dir: 'S', of: `${c.x},${c.y}`, action: 'strike_1' }]],
        ['a one-sided lock', (c) => [{ op: 'setSidedLock', ...c, side: 'N', item: 'key_red' }]],
    ])('%s: it is back with everything it names', (_what, opsAt) => {
        const base = labRoundTrip(plain.region, plain.payload, (session) => {
            for (const op of [first, second].flatMap(opsAt)) { const r = session.apply(op); expect(r.ok, r.description).toBe(true); }
        });
        const loaded = { ...base, items: [...base.items, { x: first.x, y: first.y, id: 'key_blue', locationName: 'made up' }] };
        const world = rulesOf(AP2);
        world.preset_sidecars['1'][plain.region].playable_payload = loaded;
        const panel = panelOn(world, plain.region);
        expect(visit(panel, presses(erase(first))).text).toBe(CHECK_KEEPS_ITEM_TEXT);
        expect(bytes(roomNow(panel, loaded))).toBe(bytes(loaded));
        visit(panel, presses(erase(first), { op: 'setTile', ...first, tile: 'wall' }));
        visit(panel, presses({ op: 'setTile', ...first, tile: 'floor' }));
        expect(bytes(roomNow(panel))).toBe(bytes(loaded));
    });

    describe('beside a rock with a strike of its own', () => {
        const strike = (c, action, by) => ({ op: 'setStruck', ...c, feature: 'rock', item: by, action });
        /** A panel on the room with a struck lock (Sword) on a check at `first` and a rock (Fire) at `second`. */
        function struckRoom() {
            const base = labRoundTrip(plain.region, plain.payload, (session) => {
                for (const op of [strike(first, 'strike_1', 'Sword'), strike(second, 'strike_2', 'Fire')]) expect(session.apply(op).ok).toBe(true);
            });
            const loaded = { ...base, items: [...base.items, { x: first.x, y: first.y, id: 'key_blue', locationName: 'made up' }] };
            const world = rulesOf(AP2);
            world.preset_sidecars['1'][plain.region].playable_payload = loaded;
            return { loaded, panel: panelOn(world, plain.region) };
        }

        /** ⛔ MUTANTS: every strike of the loaded room comes back with a check; none does. */
        it.each([['the lock', first], ['another check', plain.check]])('%s and the rock erased: the lock keeps its strike, and the rock\'s stays away', (_what, at) => {
            const { loaded, panel } = struckRoom();
            expect(visit(panel, presses(erase(at), erase(second))).text).toContain(CHECK_KEEPS_ITEM_TEXT);
            const now = roomNow(panel);
            expect(lockAt(now, first)).toEqual(lockAt(loaded, first));
            expect(now.action_lib).toEqual({ strike_1: loaded.action_lib.strike_1 });
            expect(Object.keys(panel.world.actionLib)).toEqual(['strike_1']); // the panel has a button for each strike
        });

        /** ⛔ MUTANT: the strike of this close wins over the lock's own. */
        it('a new rock that took the name of the lock\'s strike: the lock keeps the item it is struck with', () => {
            const { loaded, panel } = struckRoom();
            const spot = freeCells(loaded).find((c) => ![first, second].some((o) => same(o, c)));
            visit(panel, presses(erase(second), erase(first), { op: 'setTile', ...first, tile: 'wall' }));
            visit(panel, presses(strike(spot, 'strike_1', 'Fire'))); // the name is free while the check is covered
            visit(panel, presses({ op: 'setTile', ...first, tile: 'floor' }));
            expect(lockAt(roomNow(panel), first)).toEqual(lockAt(loaded, first));
            expect(roomNow(panel).action_lib).toEqual({ strike_1: loaded.action_lib.strike_1 });
        });

        it('a strike that the lock and an erased rock share stays', () => {
            const { panel } = struckRoom();
            visit(panel, presses(erase(second), strike(second, 'strike_1', 'Sword')));
            visit(panel, presses(erase(first), erase(second)));
            expect(Object.keys(roomNow(panel).action_lib)).toEqual(['strike_1']);
        });
    });
});

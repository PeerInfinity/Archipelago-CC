/**
 * ⛓ OBSTACLE EVENTS — the runtime collector (`seedlingEventCollector.js`) and its place in the region glue.
 *
 * The events are the committed playthrough's (`runtimeEventsOf`). A game-state event is collected when the GAME's
 * flag is set — a live `pendingCheck` clear (both runtimes report one) or the load read of
 * `botStatus.persistence_cleared` — and never because its region is reachable. The glue collects it as a LOCAL event
 * check (`collectEvent`), never through `user:locationCheck` (whose connected path drops an id-less location).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { SeedlingEventCollector } from './seedlingEventCollector.js';
import { CONNECTED_STATE_APPLIED_EVENT, RULES_RELOADED_IN_PLACE_EVENT, SNAPSHOT_UPDATED_EVENT,
    SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { runtimeEventsOf } from './seedlingPlaybackController.js';
import { FLASH_SEEDLING_LOAD_REGION_EVENT } from './flashSeedlingLibrary.js';

const PT = JSON.parse(readFileSync(fileURLToPath(new URL(
    '../../presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
const { events: EVENTS } = runtimeEventsOf(PT, '1');
const ROCK = EVENTS.find((e) => e.eventId === 'flag:L0:4');
const WALL = EVENTS.find((e) => e.eventId === 'flag:L11:0'); // a second event (rules-l0-rock-west: L0 has one now)
const clear = (seq, level, tag) => `${seq}|${level}|${tag}|0`;
const restore = (seq, level, tag) => `${seq}|${level}|${tag}|1`;
const collector = (over = {}) => new SeedlingEventCollector({ getEvents: () => EVENTS, ...over });

describe('the events the collector reads', () => {
    it('the playthrough\'s game_state events, each with its flag {level, tag}', () => {
        // ⛓ RULES lock-events added the 11 latching bosslocks (L12:3/4/5/11, L19:1, L30:0/2, L31:0, L40:8, L48:1, L68:0);
        //   RULES l38-button-event the L38 press that clears L39's plug (L39:8 — its event sits in level_38's region);
        //   RULES watcher-event the L114 Watcher's talk the FinalDoor reads (L114:0);
        //   RULES darktrap-events the L61 and L63 presses that light L63's and L62's poles (L63:1 in level_61's region,
        //   L62:0 in level_63's — region order, so L63:1 comes first);
        //   RULES rope-events the two minted rope cuts (L16:0 silences L16's arrow traps, L28:0 drops the rock that
        //   holds L28's button);
        //   RULES l63-darktrap the in-room poles only their room's Spear lights (L63:7 in level_63__r6c9, L63:6 in
        //   r10c2, L65:0 in level_65__r0c8, L101:0 in level_101__r4c2 — region order)
        //   RULES sided-openers the two latching ShieldLocks (L12:10 in level_12__r0c19, L20:0 in level_20__r1c4)
        //   RULES l20-button-latch L20's in-room press (L20:4, the button's own tag, in level_20__r1c12)
        //   tile-lay-l40-latches L40's three in-room presses (L40:1, L40:7 in level_40__r0c53; L40:12 in r48c54 — region order)
        //   rules-l26-rocklock-pocket the three encounter locks a door pocket cannot clear (L18:0 in level_18__r1c1, L26:0 in
        //   level_26__r2c4, L53:2 in level_53__r9c10 — the room side that clears them)
        //   rules-l60-l71-killlock the encounter lock a door pocket clears only across it (L60:0 in level_60__r5c0, the room side)
        //   tile-rules-automation-r-a5 L40:1 moves to level_40__r4c4 (its button's new sub-region), after r0c53's L40:7
        //   rules-l99-sided-killlock the encounter lock the west pocket cannot clear (L99:0 in level_99__r2c7, the lower floor)
        //   rules-ap-chest-solid the chest LATCH events (L11:0, L25:0, L38:1: an opened AP chest stays open, minted where a far side
        //   with a landing re-enters; each in its chest's probe-side sub-region)
        //   rules-l0-rock-west L0:1 leaves (its rock stands one tile off L12's landing now, so no arrival is inside it)
        expect(EVENTS.map((e) => e.eventId)).toEqual(['flag:L0:4', 'flag:L11:0', 'flag:L12:4', 'flag:L12:5', 'flag:L12:10', 'flag:L12:11',
            'flag:L12:3', 'flag:L12:7', 'flag:L12:12', 'flag:L16:0', 'flag:L18:0', 'flag:L19:1', 'flag:L20:0', 'flag:L20:4', 'flag:L24:0', 'flag:L25:0', 'flag:L26:0', 'flag:L28:0', 'flag:L30:0', 'flag:L30:2', 'flag:L31:0',
            'flag:L39:8', 'flag:L38:1', 'flag:L40:7', 'flag:L40:1', 'flag:L40:8', 'flag:L40:12', 'flag:L48:1', 'flag:L53:2', 'flag:L58:1', 'flag:L60:0', 'flag:L63:1', 'flag:L62:0', 'flag:L63:7', 'flag:L63:6', 'flag:L65:0',
            'flag:L68:0', 'flag:L71:2', 'flag:L99:0', 'flag:L101:0', 'flag:L112:1', 'flag:L113:0', 'flag:L114:0']);
        expect(ROCK).toMatchObject({ location: 'L0 flag 4: breakablerock@80,112 cleared', level: 0, tag: 4 });
    });
});

describe('SeedlingEventCollector — LIVE (a pendingCheck clear)', () => {
    it('the flag set → the event collected, once (a re-clear is a repeat)', () => {
        const c = collector();
        expect(c.onStateReport('pendingCheck', clear(1, 0, 4))).toEqual([{ type: 'eventCollect', location: ROCK.location,
            eventId: 'flag:L0:4', level: 0, tag: 4, at: 'live' }]);
        expect(c.onStateReport('pendingCheck', clear(2, 0, 4))).toEqual([]);
        expect(c.stats).toMatchObject({ live: 1, repeats: 1 });
    });

    it('a slot that is no event\'s flag, a restore, another property, an empty boot report: nothing', () => {
        const c = collector();
        expect(c.onStateReport('pendingCheck', clear(1, 0, 9))).toEqual([]);
        expect(c.onStateReport('pendingCheck', restore(2, 0, 4))).toEqual([]);
        expect(c.onStateReport('level', 0)).toEqual([]);
        expect(c.onStateReport('pendingCheck', '')).toEqual([]);
        expect(c.stats).toMatchObject({ other: 1, restores: 1, live: 0 });
    });

    it('a clear inside a host botStart\'s arming window is a tape DECLARATION, not the player\'s doing', () => {
        const c = collector({ insideHostStart: (seq) => seq > 10 && seq <= 12 });
        expect(c.onStateReport('pendingCheck', clear(11, 0, 4))).toEqual([]);
        expect(c.stats.armingWindow).toBe(1);
        expect(c.onStateReport('pendingCheck', clear(13, 0, 4))).toHaveLength(1);
    });
});

describe('⛓ EVENT GOALS — RECONCILE: a write the single report slot lost is still the game\'s flag', () => {
    const PLUG = EVENTS.find((e) => e.eventId === 'flag:L39:8');

    it('liveClears counts every clear outside the arming window (an event\'s slot or not); a restore or a declaration is none', () => {
        const c = collector({ insideHostStart: (seq) => seq === 5 });
        c.onStateReport('pendingCheck', clear(1, 38, 4));
        c.onStateReport('pendingCheck', restore(2, 38, 4));
        c.onStateReport('pendingCheck', clear(5, 0, 4));
        expect(c.liveClears).toBe(1);
    });

    it('onReconcile collects an event flag in the table that no report named (at: reconcile), once', () => {
        const c = collector();
        c.onStateReport('pendingCheck', clear(1, 0, 4));
        expect(c.onReconcile([{ level: 0, tag: 4 }, { level: 38, tag: 4 }, { level: 39, tag: 8 }])).toEqual([{
            type: 'eventCollect', location: PLUG.location, eventId: 'flag:L39:8', level: 39, tag: 8, at: 'reconcile' }]);
        expect(c.onReconcile([{ level: 39, tag: 8 }])).toEqual([]);
        expect(c.onReconcile(null)).toEqual([]);
        expect(c.stats).toMatchObject({ live: 1, reconcile: 1, reconcileReads: 2, repeats: 0 });
    });
});

describe('two boss locks opened on one walk (the original game\'s cleared table, `second-try-witness/l12-two-locks`)', () => {
    const W = JSON.parse(readFileSync(fileURLToPath(new URL(
        '../seedlingDemo/fixtures/second-try-witness/l12-two-locks.json', import.meta.url)), 'utf8'));
    const slot = (flag) => { const [level, tag] = flag.split(',').map(Number); return { level, tag }; };
    it('L12 flag 4 and L12 flag 5 are each collected once, as local events', () => {
        const table = W.clearedAtBoot.map(slot);
        const h = harness({ cleared: table });
        h.glue.attachAdapter(h.adapter);
        h.emitLoad({ region_id: 'level_12__r0c19', world: null });
        const atLoad = h.collected.length;
        expect(h.collected.filter((l) => /^L12 flag [45]:/.test(l))).toEqual([]);
        W.clears.forEach(([, flag], i) => {
            const { level, tag } = slot(flag);
            table.push({ level, tag }); // the glue re-reads the table after each clear
            h.adapter.onStateReport('pendingCheck', clear(i + 1, level, tag));
        });
        expect(h.collected.slice(atLoad)).toEqual(['L12 flag 4: bosslock@416,240 cleared', 'L12 flag 5: bosslock@432,240 cleared']);
        expect(h.published.filter((p) => p.name === 'user:locationCheck')).toEqual([]);
    });
});

describe('SeedlingEventCollector — AT LOAD (botStatus.persistence_cleared)', () => {
    it('a save where the rock is already broken collects at load; other cleared slots are not events', () => {
        const c = collector();
        expect(c.onLoad([{ level: 86, tag: 0 }, { level: 0, tag: 4 }, { level: 11, tag: 0 }]).map((e) => [e.location, e.at]))
            .toEqual([[ROCK.location, 'load'], [WALL.location, 'load']]);
        // the live clear of a flag the load already collected is a repeat
        expect(c.onStateReport('pendingCheck', clear(1, 0, 4))).toEqual([]);
    });

    it('no readout (a page with no persistence_cleared) is not a read; a new game re-reads', () => {
        const c = collector();
        expect(c.onLoad(undefined)).toEqual([]);
        expect(c.stats.loadReads).toBe(0);
        c.onLoad([{ level: 0, tag: 4 }]);
        c.onGameRestart();
        expect(c.onLoad([{ level: 0, tag: 4 }])).toHaveLength(1);
    });

    it('requires its events source', () => {
        expect(() => new SeedlingEventCollector({})).toThrow(/getEvents/);
    });
});

/** The glue with a collector, a fake game (its botStatus) and a dispatcher that records what is published. */
function harness({ cleared = [] } = {}) {
    const subs = new Map();
    const eventBus = { subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish: () => {} };
    const published = [];
    const collected = [];
    const glue = new SeedlingRegionGlue({
        eventBus,
        getDispatcher: () => ({ publish: (name, data) => published.push({ name, data }) }),
        loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
        getPanel: () => ({ _panelLog: () => {} }),
        getEvents: () => EVENTS,
        collectEvent: (location) => { collected.push(location); return Promise.resolve(true); },
    });
    glue.start();
    const game = { botStatus: vi.fn(() => JSON.stringify({ level: 0, x: 16, y: 128, persistence_cleared: cleared })) };
    const adapter = { teleport: vi.fn(() => true), onStateReport: null, _getFlash: () => game };
    return { glue, adapter, game, published, collected, emitLoad: (p) => subs.get(FLASH_SEEDLING_LOAD_REGION_EVENT)(p) };
}

describe('the region glue — the collector is the third reader of the reports', () => {
    it('a live clear of the rock\'s flag → collectEvent(location), never a user:locationCheck', () => {
        const h = harness();
        h.glue.attachAdapter(h.adapter);
        h.adapter.onStateReport('pendingCheck', clear(1, 0, 4));
        expect(h.collected).toEqual([ROCK.location]);
        expect(h.published.filter((p) => p.name === 'user:locationCheck')).toEqual([]);
        expect(h.glue.stats.eventsCollected).toBe(1);
    });

    it('the FIRST region load reads botStatus once: a save where the rock is broken collects at load', () => {
        const h = harness({ cleared: [{ level: 0, tag: 4 }] });
        h.glue.attachAdapter(h.adapter);
        expect(h.collected).toEqual([]);
        h.emitLoad({ region_id: 'level_0__r7c6', world: null });
        expect(h.collected).toEqual([ROCK.location]);
        h.emitLoad({ region_id: 'level_0__r7c6', world: null });
        expect(h.game.botStatus).toHaveBeenCalledTimes(1);
        // an AP load landing re-reads (setCheckBinding), and collects nothing twice
        h.glue.setCheckBinding({ hostOwnedLocations: () => new Set(), onStateReport: () => [], onGameRestart: () => {} });
        expect(h.collected).toEqual([ROCK.location]);
    });

    it('⛔ NEVER ON REACHABILITY: a region load INTO the event\'s own region, flag not set, collects nothing', () => {
        const h = harness({ cleared: [] });
        h.glue.attachAdapter(h.adapter);
        h.emitLoad({ region_id: ROCK.side, world: null });
        h.emitLoad({ region_id: ROCK.across[0], world: null });
        expect(h.collected).toEqual([]);
    });

    it('⛓ EVENT GOALS — L38\'s press is REPORTED as {38,4} alone (ButtonRoom\'s second write); {39,8} is collected off the table', () => {
        const PLUG = EVENTS.find((e) => e.eventId === 'flag:L39:8');
        const h = harness({ cleared: [{ level: 38, tag: 4 }, { level: 39, tag: 8 }] });
        h.glue.attachAdapter(h.adapter);
        h.adapter.onStateReport('pendingCheck', clear(1, 38, 4));
        expect(h.collected).toEqual([PLUG.location]);
        expect(h.game.botStatus).toHaveBeenCalledTimes(1);
        // a restore, another property, a declaration inside a host start's arming window: no re-read
        h.glue.checkBinding = { insideHostStart: (seq) => seq === 3, onStateReport: () => [], onGameRestart: () => {} };
        h.adapter.onStateReport('pendingCheck', restore(2, 38, 4));
        h.adapter.onStateReport('pendingCheck', clear(3, 38, 4));
        h.adapter.onStateReport('level', 38);
        expect(h.game.botStatus).toHaveBeenCalledTimes(1);
        expect(h.collected).toEqual([PLUG.location]);
    });

    it('a glue built without the collector deps has none (today\'s behaviour)', () => {
        const glue = new SeedlingRegionGlue({ eventBus: { subscribe: () => () => {} }, loadRegionEvent: 'x' });
        expect(glue.eventCollector).toBeNull();
        expect(glue.syncEventsFromGame()).toBeNull();
    });
});

/**
 * ⛓⛓ RE1 — A RECONNECT RE-DERIVES THE GAME-STATE EVENTS (⚖ the maintainer 2026-11-14, "Yes, do RE1 (Recommended)";
 * in short: the `Connected` reset replaces the state manager's checked set, the game keeps its flags,
 * the panel does not re-mount, and the collector's memo blocked a re-collect — measured on upstream 0.6.9 at slots 1
 * and 2). After the reset is APPLIED the glue re-applies the game's flags ∪ what it collected ∪ what the state
 * manager had checked, through the same local event check, bypassing the memo; the state manager dedupes.
 */
describe('RE1 — re-derive after a reset', () => {
    const BOSS = EVENTS.find((e) => e.eventId === 'flag:L12:4'); // a BossLock: restorable by the game
    function re1Harness({ cleared = [], identity = 'server:S:P1|1' } = {}) {
        const subs = new Map();
        const eventBus = { subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish: () => {} };
        const collected = [];
        const ids = { identity };
        const game = { cleared, botStatus: vi.fn(() => JSON.stringify({ level: 0, persistence_cleared: game.cleared })) };
        const glue = new SeedlingRegionGlue({
            eventBus,
            getDispatcher: () => ({ publish: () => {} }),
            loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
            getPanel: () => ({ _panelLog: () => {} }),
            getEvents: () => EVENTS,
            collectEvent: (location) => { collected.push(location); return Promise.resolve(true); },
            getRulesIdentity: () => ids.identity,
        });
        glue.start();
        const adapter = { teleport: vi.fn(() => true), onStateReport: null, _getFlash: () => game };
        glue.attachAdapter(adapter);
        return { glue, adapter, game, collected, ids, subs, emit: (name, payload) => subs.get(name)?.(payload) };
    }
    const snapshot = (checked) => ({ snapshot: { checkedLocations: checked } });

    it('subscribes the applied-Connected, in-place-reload and snapshot events only when it has a collector', () => {
        const h = re1Harness();
        for (const name of [CONNECTED_STATE_APPLIED_EVENT, RULES_RELOADED_IN_PLACE_EVENT, SNAPSHOT_UPDATED_EVENT]) {
            expect(h.subs.has(name), name).toBe(true);
        }
        h.glue.stop();
        expect(h.subs.has(CONNECTED_STATE_APPLIED_EVENT)).toBe(false);
        const subs = new Map();
        const bare = new SeedlingRegionGlue({ eventBus: { subscribe: (n, fn) => { subs.set(n, fn); return () => {}; } }, loadRegionEvent: 'x' });
        bare.start();
        expect(subs.has(CONNECTED_STATE_APPLIED_EVENT)).toBe(false);
        expect(bare.rederiveEvents()).toBeNull();
    });

    it('the measured loss: collected live, then the applied Connected re-collects it — the memo does not block it', () => {
        const h = re1Harness();
        h.adapter.onStateReport('pendingCheck', clear(1, 0, 4));
        h.game.cleared = [{ level: 0, tag: 4 }];
        expect(h.collected).toEqual([ROCK.location]);
        // before RE1 the load read was the only re-read, and the memo said "already collected"
        expect(h.glue.syncEventsFromGame()).toEqual([]);
        h.emit(CONNECTED_STATE_APPLIED_EVENT, { slot: 1, team: 0 });
        expect(h.collected).toEqual([ROCK.location, ROCK.location]);
        expect(h.glue.lastRederive).toEqual({ reason: 'connected', flags: 1, events: [ROCK.location] });
        // a second reset re-applies it again (the state manager dedupes, `already_checked`)
        h.emit(CONNECTED_STATE_APPLIED_EVENT, { slot: 1, team: 0 });
        expect(h.collected.filter((l) => l === ROCK.location)).toHaveLength(3);
    });

    it('a flag the game holds but nothing collected (a clear inside a host start\'s window) is re-applied too', () => {
        const h = re1Harness({ cleared: [{ level: 11, tag: 0 }] });
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([WALL.location]);
    });

    it('⚖ Q4 — a RE-CLOSED lock still counts: the flag is gone (wasm/Flash live flag), the records keep it', () => {
        const h = re1Harness();
        h.adapter.onStateReport('pendingCheck', clear(1, 12, 4)); // collected live
        h.adapter.onStateReport('pendingCheck', restore(2, 12, 4)); // the game writes the slot back
        h.game.cleared = []; // the live table no longer has it
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([BOSS.location, BOSS.location]);
        expect(h.glue.eventCollector.stats.restores).toBe(1);
    });

    it('the state manager\'s own record: an event it had checked (not via this collector) is re-applied; non-events are ignored', () => {
        const h = re1Harness();
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([BOSS.location, 'Level 010 - Sword']));
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([])); // the reset's own snapshot: the record only grows
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([BOSS.location]);
        expect([...h.glue.eventCollector.smChecked]).toEqual([BOSS.location]);
    });

    it('the union, deduped: flag + memo + state-manager record of one event is ONE collect per reset', () => {
        const h = re1Harness();
        h.adapter.onStateReport('pendingCheck', clear(1, 0, 4));
        h.game.cleared = [{ level: 0, tag: 4 }, { level: 11, tag: 0 }];
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([ROCK.location, BOSS.location]));
        h.collected.length = 0;
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected.sort()).toEqual([ROCK.location, WALL.location, BOSS.location].sort());
    });

    it('a rules reload that re-mounted nothing re-derives the same way', () => {
        const h = re1Harness({ cleared: [{ level: 0, tag: 4 }] });
        h.emit(RULES_RELOADED_IN_PLACE_EVENT, { pinned: false });
        expect(h.collected).toEqual([ROCK.location]);
        expect(h.glue.lastRederive.reason).toBe('rules-reload');
    });

    it('⛔ js-18 — the rules\' IDENTITY changed (same rooms, another slot): nothing carried over, only the game\'s flags', () => {
        const h = re1Harness({ identity: 'server:S:P1|1' });
        h.adapter.onStateReport('pendingCheck', clear(1, 12, 4)); // memo
        h.adapter.onStateReport('pendingCheck', restore(2, 12, 4));
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([BOSS.location])); // state-manager record
        h.game.cleared = [{ level: 0, tag: 4 }];
        h.collected.length = 0;
        h.ids.identity = 'server:S:P2|2';
        h.emit(RULES_RELOADED_IN_PLACE_EVENT, {});
        expect(h.collected).toEqual([ROCK.location]);
        expect(h.glue.eventCollector.stats.forgets).toBe(1);
        // a stale snapshot of the old state manager after the switch is still read under the NEW identity (no
        // second forget), and the SAME identity's next reset keeps what was re-applied under it
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([ROCK.location, ROCK.location]);
        expect(h.glue.eventCollector.stats.forgets).toBe(1);
    });

    it('the same document reloaded (same identity) keeps the records', () => {
        const h = re1Harness();
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([BOSS.location]));
        h.emit(RULES_RELOADED_IN_PLACE_EVENT, {});
        expect(h.collected).toEqual([BOSS.location]);
        expect(h.glue.eventCollector.stats.forgets).toBe(0);
    });

    it('a NEW adapter (a re-mount: a new game) drops both records; its load read decides', () => {
        const h = re1Harness();
        h.adapter.onStateReport('pendingCheck', clear(1, 0, 4));
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([BOSS.location]));
        const game2 = { botStatus: () => JSON.stringify({ persistence_cleared: [] }) };
        h.glue.attachAdapter({ teleport: vi.fn(() => true), onStateReport: null, _getFlash: () => game2 });
        h.collected.length = 0;
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([]);
    });

    it('no game readout (no adapter): the records alone are re-applied; flags = null in the readout', () => {
        const h = re1Harness();
        h.emit(SNAPSHOT_UPDATED_EVENT, snapshot([BOSS.location]));
        h.glue.detachAdapter();
        h.emit(CONNECTED_STATE_APPLIED_EVENT, {});
        expect(h.collected).toEqual([BOSS.location]);
        expect(h.glue.lastRederive.flags).toBeNull();
    });
});

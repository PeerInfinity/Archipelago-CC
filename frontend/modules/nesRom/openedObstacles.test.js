/**
 * nes-maze-rom S11: opened obstacles. The packed stepper reports what a step opened exactly as the maze's
 * `obstacleEventsOpened` does (sharedDifferential compares the names after every step), keeps a key-side lock open for
 * the visit, and tells a host about a crossing step's openings only once the crossing is answered.
 * Fixture worlds made in memory, and one check over every Seedling level this slice makes playable (capped here; the
 * slow tier runs them uncapped). Properties only.
 */
import { describe, expect, it } from 'vitest';
import { sidedOpeners } from '../mazeRoom/mazeRoomEngine.js';
import { checkWorldFeatures } from './features.js';
import { openEvents } from './manifest.js';
import { unpackWorld } from './packWorld.js';
import {
    arrive, CMD_ARRIVE, CMD_STAY, createEngine, engineApplyItem, engineArrive, engineCommand, engineInput, IN_E, IN_N,
    IN_S, IN_W, RS_EXIT_PENDING, RS_PLAYING, stepPacked,
} from './packedStepper.js';
import { packS11, playthroughRules, s11Levels, S11_FEATURES, sharedDifferential } from './sharedWorld.harness.testkit.js';
import { EVENT, levelRules, sharedGadgetRules } from './sharedWorld.testkit.js';

const KEY = 'Key';
const LOCK_EVENT = 'F flag: lock opened';
const CHEST_EVENT = 'F flag: chest opened';
const has = (item_name) => ({ rule: 'Has', args: { item_name } });

/**
 * The gadget with two obstacles that remember: at (6,1) (in the top row, on the way to B) a lock that opens from its
 * west side with the Key (its east side costs the event), and at `chestAt` a chest anybody can step onto.
 */
function rememberRules({ chestAt = { x: 3, y: 5 }, mutate = null } = {}) {
    const rules = sharedGadgetRules();
    const p = rules.preset_sidecars['1'].A.playable_payload;
    p.obstacles = p.obstacles.filter((o) => o.id !== 'lock');
    p.obstacles.push({ x: 6, y: 1, id: 'keylock' }, { ...chestAt, id: 'chest' });
    delete p.obstacleLib.lock;
    p.obstacleLib.keylock = { id: 'keylock', name: 'keylock', clear_set_type: 'rule', clear_rule: has(KEY), events: [{ name: LOCK_EVENT, probe: 'W' }] };
    p.obstacleLib.chest = { id: 'chest', name: 'chest', clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: CHEST_EVENT }] };
    p.obstacleLib.opened = { id: 'opened', name: 'opened', clear_set_type: 'rule', clear_rule: has(LOCK_EVENT) };
    p.entry_gates.push({ x: 6, y: 1, dir: 'W', gate: 'opened' });
    for (const [region, name] of [['B', LOCK_EVENT], ['C', CHEST_EVENT]]) {
        rules.regions['1'][region].locations.push({ name, id: null, event_kind: 'game_state', item: { name, player: 1 } });
    }
    mutate?.(p, rules);
    return rules;
}
const pack = (rules) => ({ ...packS11(rules), rules });
const stateAt = (t, pk, region, x, y) => ({ ...arrive(t, t.startEntrance), room: pk.ids.regions.get(region), x, y });
const names = (pk, opens) => opens.map((id) => pk.manifest.locations.find((l) => l.id === id).name).sort();

describe('the packed stepper reports and remembers as the maze does', () => {
    it('the gadget, exhaustively: positions, latches, crossings and reported events equal step and obstacleEventsOpened', () => {
        const r = sharedDifferential(pack(rememberRules()));
        expect(r.divergences.slice(0, 5)).toEqual([]);
        expect(r.capped).toBe(false);
        expect(r.n.opens).toBeGreaterThan(0);
        expect(r.n.latches).toBeGreaterThan(0);
    });

    it('a key-side lock opens on its own side only with the key, then lets the other side through for the visit', () => {
        const pk = pack(rememberRules());
        const t = unpackWorld(pk.bytes);
        const world = pk.input.rooms.get('A');
        expect(sidedOpeners(world).length).toBe(1);
        const counts = new Uint8Array(t.itemCount + 1);
        const far = stateAt(t, pk, 'B', 7, 1);
        expect(stepPacked(t, far, IN_W, counts)).toBe(null);
        counts[pk.ids.items.get(KEY)] = 1;
        expect(stepPacked(t, far, IN_W, counts)).toBe(null); // the key does not open it from the far side
        const on = stepPacked(t, stateAt(t, pk, 'A', 4, 1), IN_E, counts);
        expect(names(pk, on.opens)).toEqual([LOCK_EVENT]);
        expect(stepPacked(t, { ...on, x: 7, y: 1 }, IN_W, counts)).not.toBe(null);
        const held = Uint8Array.from(counts);
        held[pk.ids.items.get(LOCK_EVENT)] = 1;
        expect(stepPacked(t, far, IN_W, held)).not.toBe(null); // a later visit: the event item
        expect(stepPacked(t, stateAt(t, pk, 'A', 4, 1), IN_E, held).opens).toEqual([]);
    });

    it('a refused step reports nothing and ARRIVE opens no lock: the first step on the stand cell does', () => {
        const pk = pack(rememberRules());
        const t = unpackWorld(pk.bytes);
        const counts = new Uint8Array(t.itemCount + 1);
        counts[pk.ids.items.get(KEY)] = 1;
        const stand = t.rooms[0].openers[0].stand;
        const w = t.rooms[0].width;
        const more = { ...t, entranceRoom: [...t.entranceRoom, 1], entranceX: [...t.entranceX, stand % w], entranceY: [...t.entranceY, Math.floor(stand / w)], entranceCount: t.entranceCount + 1 };
        const s = arrive(more, more.entranceCount, 0, counts);
        expect([...s.latched].every((b) => b === 0)).toBe(true);
        const left = stepPacked(more, s, IN_W, counts);
        expect(names(pk, left.opens)).toContain(LOCK_EVENT); // it left the stand cell with the key
        const e = createEngine(more);
        engineArrive(more, e, more.entranceCount);
        engineInput(more, e, IN_N); // a wall
        expect([...e.locChecked].every((b) => b === 0)).toBe(true);
    });
});

describe('the engine loop', () => {
    /** The chest on the cell where walking S from B enters C: one step crosses and opens. */
    function crossing() {
        const pk = pack(rememberRules({ chestAt: { x: 7, y: 4 } }));
        const t = unpackWorld(pk.bytes);
        const e = createEngine(t);
        engineArrive(t, e, t.startEntrance);
        Object.assign(e, { room: pk.ids.regions.get('B'), x: 7, y: 3 });
        const id = pk.ids.locations.get(CHEST_EVENT);
        return { pk, t, e, checked: () => (e.locChecked[(id - 1) >> 3] >> ((id - 1) & 7)) & 1 };
    }

    it('a crossing step reports on ARRIVE(0), before the exit it also stands on; a refused crossing reports nothing', () => {
        const a = crossing();
        expect(engineInput(a.t, a.e, IN_S).opens.length).toBe(1);
        expect(a.e.romState).toBe(RS_EXIT_PENDING);
        expect(a.checked()).toBe(0);
        engineCommand(a.t, a.e, CMD_STAY, 0);
        expect(a.e.romState).toBe(RS_PLAYING);
        expect(a.checked()).toBe(0);
        engineInput(a.t, a.e, IN_S);
        engineCommand(a.t, a.e, CMD_ARRIVE, 0);
        expect(a.checked()).toBe(1);
    });

    it('a ROM with no host gives itself the event item, once', () => {
        const pk = pack(rememberRules());
        const t = unpackWorld(pk.bytes);
        const e = createEngine(t, true);
        engineArrive(t, e, t.startEntrance);
        Object.assign(e, { room: pk.ids.regions.get('C'), x: 2, y: 5 });
        const item = pk.ids.items.get(CHEST_EVENT);
        engineInput(t, e, IN_E);
        expect(e.counts[item]).toBe(1);
        engineInput(t, e, IN_W);
        engineInput(t, e, IN_E);
        expect(e.counts[item]).toBe(1);
        engineApplyItem(t, e, 0); // an unknown id grants nothing
    });
});

describe('what is packed, and what is refused', () => {
    it('every opener event is a check with no cell, marked so, whose item is an event item', () => {
        const pk = pack(rememberRules());
        const t = unpackWorld(pk.bytes);
        const events = openEvents(pk.input.rooms);
        expect(events).toEqual([CHEST_EVENT, EVENT, LOCK_EVENT].sort());
        for (const l of pk.manifest.locations) {
            expect(l.opens === 'event').toBe(events.includes(l.name));
            expect(t.checkItem[l.id]).toBe(events.includes(l.name) ? pk.ids.items.get(l.name) : 0);
        }
        for (const n of events) expect(pk.manifest.items.find((i) => i.name === n).event).toBe(true);
    });

    it('a stacked event and an event with a rule of its own are refused by name', () => {
        const missing = (rules) => {
            try { checkWorldFeatures(rules.preset_sidecars['1'], S11_FEATURES); return []; } catch (e) { return [...new Set(e.missing.map((m) => m.feature))]; }
        };
        expect(missing(rememberRules())).toEqual([]);
        expect(missing(rememberRules({ mutate: (p) => p.obstacleLib.chest.events.push({ name: 'second' }) }))).toEqual(['obstacle:events_stacked']);
        expect(missing(rememberRules({ mutate: (p) => { p.obstacleLib.keylock.events[0].rule = has(KEY); } }))).toEqual(['obstacle:event_rule']);
    });

    it('the Seedling levels this slice adds (derived): those that pack equal the maze on a first stretch of states', () => {
        let played = 0;
        for (const L of s11Levels()) {
            const rules = levelRules(playthroughRules(), L);
            let pk;
            try { pk = pack(rules); } catch (e) { expect(e.name, `${L}: ${e.message}`).toBe('NesArtError'); continue; }
            const { divergences, n } = sharedDifferential(pk, { cap: 1500 });
            expect(divergences.slice(0, 3), L).toEqual([]);
            expect(n.states).toBeGreaterThan(0);
            played++;
        }
        expect(played).toBeGreaterThan(0);
    });
});

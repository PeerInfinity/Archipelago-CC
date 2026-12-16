/**
 * OBSTACLE EVENTS after a reconnect, against a real state manager fed the way the client feeds it: the `Connected`
 * reset is handed over first, `client:connectedStateApplied` follows, and the snapshot is still the one before.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StateManager } from '../stateManager/stateManager.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { EVENT_RECONNECT_SUBSCRIPTIONS, mazeGameStateEvents, startEventReconnect } from './mazeEventReconnect.js';
import { RULES } from './tileArrival.fixture.js';

const EVENTS = mazeGameStateEvents(RULES, '1');
const STRUCK = 'L0 flag 4: breakablerock@80,112 cleared';
const PICKUP = 'L58 flag 1: yeti@56,56 cleared';

let sm;
let bus;
let snapshot;
let collected;
const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
const takeSnapshot = () => { snapshot = { checkedLocations: [...sm.checkedLocations], inventory: { ...sm.inventory } }; };
const publish = (event, data) => { for (const h of bus.get(event) ?? []) h(data); };
const loadRules = () => {
    sm = new StateManager(evaluateRule, quiet);
    sm.loadFromJSON(structuredClone(RULES), '1');
    takeSnapshot();
};
/** The client's sequence for one connect. `reload`: its connect flow loaded rules first. */
function connect({ address = 'ws://host:1', seed = 'S1', slot = 1, team = 0, reload = false } = {}) {
    publish('connection:open', { serverAddress: address });
    publish('game:roomInfo', { seed_name: seed });
    if (reload) {
        loadRules();
        publish('stateManager:rawJsonDataLoaded', { rawJsonData: RULES });
    }
    sm.applyRuntimeState({ serverCheckedLocationNames: [], serverUncheckedLocationNames: [], startingItemsFromServer: true });
    publish('client:connectedStateApplied', { slot, team });
    takeSnapshot();
}
const open = (name) => { sm.checkLocation(name, true, true); takeSnapshot(); };
const held = () => EVENTS.filter((n) => sm.checkedLocations.has(n) && sm.inventory[n] === 1);

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    bus = new Map();
    collected = [];
    loadRules();
    startEventReconnect({
        subscribe: (event, handler) => { bus.set(event, [...(bus.get(event) ?? []), handler]); },
        getSnapshot: () => snapshot,
        getEvents: () => EVENTS,
        collect: async (name) => { collected.push(name); return sm.checkLocation(name, true, true); },
    });
    return () => vi.restoreAllMocks();
});

describe('the maze\'s events across a server connect', () => {
    it('knows every event of the maze world, and only those of maze regions', () => {
        expect(EVENTS).toContain(STRUCK);
        expect(EVENTS).toContain(PICKUP);
        const other = structuredClone(RULES);
        for (const sidecar of Object.values(other.preset_sidecars['1'])) sidecar.substrate = 'flash_seedling';
        expect(mazeGameStateEvents(other, '1')).toEqual([]);
        expect(mazeGameStateEvents(null, '1')).toEqual([]);
    });

    it('the same room and slot again: what was open is put back once, the pick-up events too', () => {
        connect();
        open(STRUCK);
        open(PICKUP);
        connect();
        expect(held().sort()).toEqual([STRUCK, PICKUP].sort());
        expect(collected.sort()).toEqual([STRUCK, PICKUP].sort());
        collected.length = 0;
        connect();
        expect(held()).toHaveLength(2);
        expect(collected).toHaveLength(2);
    });

    it('a first connect after offline play carries nothing in, and neither does the reconnect after it', () => {
        open(STRUCK);
        connect();
        expect(held()).toEqual([]);
        connect();
        expect(held()).toEqual([]);
        expect(collected).toEqual([]);
    });

    for (const [what, other] of [
        ['another slot', { slot: 2 }],
        ['another team', { team: 1 }],
        ['another seed at the same address', { seed: 'S2' }],
        ['the same seed at another address', { address: 'ws://host:2' }],
    ]) {
        it(`${what}: nothing is put back, and going back to the first room neither`, () => {
            connect();
            open(STRUCK);
            connect(other);
            expect(held()).toEqual([]);
            connect();
            expect(held()).toEqual([]);
            expect(collected).toEqual([]);
        });
    }

    it('a room with no seed is never the same room', () => {
        connect({ seed: '' });
        open(STRUCK);
        connect({ seed: '' });
        expect(collected).toEqual([]);
    });

    for (const event of ['stateManager:rawJsonDataLoaded', 'stateManager:rulesLoaded']) {
        it(`a rules load (${event}) puts nothing back, and forgets the room`, () => {
            connect();
            open(STRUCK);
            publish(event, {});
            expect(collected).toEqual([]);
            connect();
            expect(collected).toEqual([]);
        });
    }

    it('rules loaded by the connect itself: nothing is put back', () => {
        connect();
        open(STRUCK);
        connect({ reload: true });
        expect(collected).toEqual([]);
    });

    it('listens to the event after the reset, not to game:connected', () => {
        expect([...bus.keys()].sort()).toEqual([...EVENT_RECONNECT_SUBSCRIPTIONS].sort());
        expect(EVENT_RECONNECT_SUBSCRIPTIONS).not.toContain('game:connected');
    });
});

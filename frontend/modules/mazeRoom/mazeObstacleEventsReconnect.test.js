/**
 * OBSTACLE EVENTS after a server reconnect: the maze has no mechanism of its own, it RELIES on the real-game panel's
 * (RE1, `flashPanel/seedlingRegionGlue.js`), whose event list is every game-state event of the loaded slot, whatever
 * substrate its region is. This holds that it covers a maze world, with no game and no Flash panel: the real glue and
 * collector, a real state manager, and the committed `seedling_playthrough_maze`.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CONNECTED_STATE_APPLIED_EVENT, SNAPSHOT_UPDATED_EVENT, SeedlingRegionGlue } from '../flashPanel/seedlingRegionGlue.js';
import { runtimeEventsOf } from '../flashPanel/seedlingPlaybackController.js';
import { StateManager } from '../stateManager/stateManager.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { RULES } from './tileArrival.fixture.js';

const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };
let glue;

beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { glue?.stop?.(); vi.restoreAllMocks(); });

it('the maze\'s opened obstacles, the pick-up ones too, come back after the same room\'s Connected reset', () => {
    const sm = new StateManager(evaluateRule, quiet);
    sm.loadFromJSON(structuredClone(RULES), '1');
    const handlers = new Map();
    const eventBus = {
        subscribe: (event, handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); return () => {}; },
        unsubscribe() {},
        publish() {},
    };
    const publish = (event, payload) => { for (const h of handlers.get(event) ?? []) h(payload); };
    const snapshot = () => publish(SNAPSHOT_UPDATED_EVENT, { snapshot: { checkedLocations: [...sm.checkedLocations] } });

    const { events } = runtimeEventsOf(RULES, '1');
    glue = new SeedlingRegionGlue({
        eventBus,
        getEvents: () => events,
        collectEvent: (name) => sm.checkLocation(name, true, true),
        getRulesIdentity: () => 'preset|1',
    });
    glue.start();
    snapshot();

    // one opened by a step, one pick-up cell: what the maze panel's two ways of collecting leave in the state manager
    const opened = ['L0 flag 4: breakablerock@80,112 cleared', 'L58 flag 1: yeti@56,56 cleared'];
    for (const name of opened) expect(sm.checkLocation(name, true, true).success).toBe(true);
    snapshot();

    sm.applyRuntimeState({ serverCheckedLocationNames: [], serverUncheckedLocationNames: [], startingItemsFromServer: true });
    expect(opened.filter((n) => sm.checkedLocations.has(n))).toEqual([]);
    publish(CONNECTED_STATE_APPLIED_EVENT, { slot: 1, team: 0 });

    expect(glue.adapter).toBeNull();
    expect(events.map((e) => e.location).filter((n) => sm.checkedLocations.has(n)).sort()).toEqual([...opened].sort());
    expect(opened.map((n) => sm.inventory[n])).toEqual([1, 1]);
});

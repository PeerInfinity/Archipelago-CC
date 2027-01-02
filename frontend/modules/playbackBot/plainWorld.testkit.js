/**
 * A small world without rooms, for the bot's unit rows: the real bot, route finder, two-way detection and Menu panel over stand-ins for the
 * state manager and the game state.
 */
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { initialize as initializeMenu, restart as menuRestart, _testOnly_resetModuleState as resetMenu } from '../menuPanel/index.js';
import { FakeElement } from '../procgenCore/fakeEditorDom.testkit.js';
import { PathFinder } from '../shared/pathfinder.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { StateManagerProxy } from '../stateManager/stateManagerProxy.js';
import { PlaybackBotUI, TARGET_SOURCES } from './playbackBotUI.js';

class El extends FakeElement {
    classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    insertBefore(c, before) { c.parentNode = this; this.children.splice(this.children.indexOf(before), 0, c); return c; }
}
/** The page and the clock of these rows; call it once in the file. */
export function usePlainWorlds() {
    const { Worker } = globalThis;
    beforeAll(() => { globalThis.Worker = class { postMessage() {} terminate() {} addEventListener() {} }; });
    afterAll(() => { globalThis.Worker = Worker; });
    beforeEach(() => { vi.useFakeTimers(); globalThis.document = { createElement: (t) => new El(t) }; });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); delete globalThis.document; resetMenu(); });
}

export const has = (item) => ({ rule: 'Has', args: { item_name: item } });
/** The way into the Cave has none back: by its shape, this world counts as both ways. */
export const CAVE = { Menu: [['Start', 'Field']], Field: [['Cave', 'Cave']], Cave: [] };

/**
 * `exits`: region → [name, to, rule]; one location in each region, "<region> chest". `goals`: the regions to check, in order; `twoWay`: the
 * world's own setting; `held`: what is held (the row may change it); `rooms`: the regions a controller plays, which refuses all;
 * `exitsShown`: the regions whose exits the panels show, else the found ones; `start`: the start region; `flag`: the world says itself that a Restart leads to the menu. The bot's Restart is the real Menu panel's.
 */
export function world({ exits = CAVE, goals = ['Cave', 'Field'], twoWay, held = [], here = 'Menu', loop = false, found = null, rooms = [], start = 'Menu', flag = false, exitsShown = (r) => found.has(r) } = {}) {
    const w = { here, held: new Set(held), checked: [], moves: [], told: [], restarts: 0, cleared: 0, loop };
    const regions = new Map(Object.entries(exits).map(([name, list]) => [name, {
        name, locations: [{ name: `${name} chest`, id: 1 }], exits: list.map(([exit, to, rule]) => ({ name: exit, connected_region: to, ...(rule ? { access_rule: rule } : {}) })),
    }]));
    const staticData = { regions, playerId: '1', exporter: twoWay === undefined ? {} : { 1: { assume_bidirectional_exits: twoWay } } };
    const rules = {
        regions: { 1: Object.fromEntries(regions) },
        start_regions: { 1: { default: [start], available: [] } }, exporter: flag ? { 1: { return_to_menu: true } } : {},
        preset_sidecars: { 1: Object.fromEntries(rooms.map((r) => [r, { substrate: 'maze' }])) },
    };
    const snapshot = () => ({ inventory: Object.fromEntries([...w.held].map((i) => [i, 1])), checkedLocations: [...w.checked],
        regionReachability: Object.fromEntries([...regions.keys()].map((r) => [r, 'reachable'])), locationReachability: {} });
    const proxy = new StateManagerProxy({ publish() {}, subscribe: () => () => {} });
    proxy.staticDataCache = staticData;
    const pathFinder = new PathFinder({ getStaticData: () => staticData, getLatestStateSnapshot: snapshot,
        getEffectiveBidirectionalSetting: () => proxy.getEffectiveBidirectionalSetting() });
    const controller = { walkTo: (t) => { w.told.push(t); return false; }, play() {}, stop() {}, step() {}, instant() {}, setInstant() {}, setRate() {}, reset() {} };
    w.bot = new PlaybackBotUI({
        getSphereData: () => goals.map((r, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [`${r} chest`] })),
        getStaticData: () => staticData, getRulesJson: () => rules,
        getActiveController: () => (rooms.includes(w.here) ? controller : null), pathFinder,
        stateManagerProxy: { pingWorker: async () => {}, getLatestStateSnapshot: snapshot, getEffectiveBidirectionalSetting: () => proxy.getEffectiveBidirectionalSetting() },
        getCurrentRegion: () => w.here, isLoopModeActive: () => w.loop, restart: () => { w.restarts += 1; return menuRestart(); },
        discovery: found && {
            isActive: () => true, contentSettings: () => ({}), ruleHolds: (rule) => !rule || evaluateRule(rule, createSnapshotInterface(snapshot(), staticData)) === true,
            state: () => ({ isRegionDiscovered: (n) => found.has(n), isExitDiscovered: exitsShown, isLocationDiscovered: (n) => found.has(n.replace(' chest', '')) }),
        },
        publish: (event, d) => w.publish(event, d),
    });
    w.publish = (event, d) => {
        if (event === 'user:locationCheck') { w.checked.push(d.locationName); w.onCheck?.(d.locationName); w.bot.onLocationCheck(d); return; }
        w.moves.push(d.fromReset ? `Restart > ${d.targetRegion}` : `${d.sourceRegion} > ${d.targetRegion} by ${d.exitName}`);
        w.here = d.targetRegion;
        found?.add(w.here);
        w.bot.onRegionMove(d);
    };
    const game = { getCurrentRegion: () => w.here, getState: () => ({ startRegions: [start] }), clearPath: () => { w.cleared += 1; }, isStartRegion: (r) => r === start };
    for (const [name, fn] of Object.entries(game)) centralRegistry.registerPublicFunction('gameState', name, fn);
    initializeMenu('menuPanel', 0, { getEventBus: () => ({ publish() {}, subscribe: () => () => {} }), getDispatcher: () => ({ publish: (...a) => w.publish(...a) }) });
    w.bot.onRegionMove({ targetRegion: here });
    if (found) w.bot.setTargetSource(TARGET_SOURCES.discovery);
    w.time = () => vi.advanceTimersByTimeAsync(20000);
    w.play = async () => { w.bot.instant(); await w.time(); return w.bot.getStatus(); };
    return w;
}

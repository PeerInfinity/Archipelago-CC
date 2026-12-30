/**
 * The bot goes back the way its own route goes: through the way in of the region it stands in, where the world counts exits as both
 * ways and has no real exit back. The real bot, route finder and two-way detection, in small worlds without rooms.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const { Worker } = globalThis;
beforeAll(() => { globalThis.Worker = class { postMessage() {} terminate() {} addEventListener() {} }; });
afterAll(() => { globalThis.Worker = Worker; });
beforeEach(() => { vi.useFakeTimers(); globalThis.document = { createElement: (t) => new El(t) }; });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); delete globalThis.document; });

const has = (item) => ({ rule: 'Has', args: { item_name: item } });
/** The way into the Cave has none back: by its shape, this world counts as both ways. */
const CAVE = { Menu: [['Start', 'Field']], Field: [['Cave', 'Cave']], Cave: [] };

/**
 * `exits`: region → [name, to, rule]; one location in each region, "<region> chest". `goals`: the regions to check, in order; `twoWay`: the
 * world's own setting; `held`: what is held (the row may change it); `rooms`: the regions a controller plays, which refuses all.
 */
function world({ exits = CAVE, goals = ['Cave', 'Field'], twoWay, held = [], here = 'Menu', loop = false, found = null, rooms = [] } = {}) {
    const w = { here, held: new Set(held), checked: [], moves: [], told: [] };
    const regions = new Map(Object.entries(exits).map(([name, list]) => [name, {
        name, locations: [{ name: `${name} chest` }], exits: list.map(([exit, to, rule]) => ({ name: exit, connected_region: to, ...(rule ? { access_rule: rule } : {}) })),
    }]));
    const staticData = { regions, playerId: '1', exporter: twoWay === undefined ? {} : { 1: { assume_bidirectional_exits: twoWay } } };
    const snapshot = () => ({ inventory: Object.fromEntries([...w.held].map((i) => [i, 1])), checkedLocations: [...w.checked],
        regionReachability: Object.fromEntries([...regions.keys()].map((r) => [r, 'reachable'])), locationReachability: {} });
    const proxy = new StateManagerProxy({ publish() {}, subscribe: () => () => {} });
    proxy.staticDataCache = staticData;
    const pathFinder = new PathFinder({ getStaticData: () => staticData, getLatestStateSnapshot: snapshot,
        getEffectiveBidirectionalSetting: () => proxy.getEffectiveBidirectionalSetting() });
    const controller = { walkTo: (t) => { w.told.push(t); return false; }, play() {}, stop() {}, step() {}, instant() {}, setInstant() {}, setRate() {}, reset() {} };
    w.bot = new PlaybackBotUI({
        getSphereData: () => goals.map((r, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [`${r} chest`] })),
        getStaticData: () => staticData, getRulesJson: () => ({ preset_sidecars: { 1: Object.fromEntries(rooms.map((r) => [r, { substrate: 'maze' }])) } }),
        getActiveController: () => (rooms.includes(w.here) ? controller : null), pathFinder,
        stateManagerProxy: { pingWorker: async () => {}, getLatestStateSnapshot: snapshot },
        getCurrentRegion: () => w.here, isLoopModeActive: () => loop,
        discovery: found && {
            isActive: () => true, contentSettings: () => ({}), ruleHolds: (rule) => !rule || evaluateRule(rule, createSnapshotInterface(snapshot(), staticData)) === true,
            state: () => ({ isRegionDiscovered: (n) => found.has(n), isExitDiscovered: (n) => found.has(n), isLocationDiscovered: (n) => found.has(n.replace(' chest', '')) }),
        },
        publish: (event, d) => {
            if (event === 'user:locationCheck') { w.checked.push(d.locationName); w.onCheck?.(d.locationName); w.bot.onLocationCheck(d); return; }
            w.moves.push(`${d.sourceRegion} > ${d.targetRegion} by ${d.exitName}`);
            w.here = d.targetRegion;
            found?.add(w.here);
            w.bot.onRegionMove(d);
        },
    });
    w.bot.onRegionMove({ targetRegion: here });
    if (found) w.bot.setTargetSource(TARGET_SOURCES.discovery);
    w.time = () => vi.advanceTimersByTimeAsync(20000);
    w.play = async () => { w.bot.instant(); await w.time(); return w.bot.getStatus(); };
    return w;
}
const IN = ['Menu > Field by Start', 'Field > Cave by Cave'];
const BACK = 'Cave > Field by Cave';
const NO_EXIT = 'error: Cave has no exit "Cave" in the static data';

describe('a run goes back the way it came', () => {
    it('where the shape of the world says that exits go both ways', async () => {
        const w = world();
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK]);
        expect(w.checked).toEqual(['Cave chest', 'Field chest']);
    });

    // Every region has a way out here, and most ways are listed in both directions: the shape alone would say no.
    const LISTED = { Menu: [['Start', 'Field']], Field: [['Cave', 'Cave'], ['Hill', 'Hill'], ['Menu', 'Menu']], Hill: [['Down', 'Field'], ['Slide', 'Cave']], Cave: [['Up', 'Hill']] };
    it('where the world says so itself, whatever its shape', async () => {
        const w = world({ exits: LISTED, twoWay: true });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK]);
        const byShape = world({ exits: LISTED });
        expect(await byShape.play()).toMatch(/^finished/);
        expect(byShape.moves).toEqual([...IN, 'Cave > Hill by Up', 'Hill > Field by Down']);
    });

    it('not where the world says that they do not', async () => {
        const w = world({ twoWay: false });
        expect(await w.play()).toBe('error: no path from Cave to Field');
        expect(w.moves).toEqual(IN);
    });

    it('not through a way in that is closed by now', async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave', has('Lamp')]] }, held: ['Lamp'] });
        w.onCheck = () => w.held.delete('Lamp');
        expect(await w.play()).toBe('error: no path from Cave to Field');
        expect(w.moves).toEqual(IN);
    });

    it('by the real exit back where there is one, and only when its own rule allows it', async () => {
        const exits = { ...CAVE, Cave: [['Ladder', 'Field', has('Rope')]] };
        const shut = world({ exits, twoWay: true });
        expect(await shut.play()).toBe('error: no path from Cave to Field');
        expect(shut.moves).toEqual(IN);
        const open = world({ exits, twoWay: true, held: ['Rope'] });
        expect(await open.play()).toMatch(/^finished/);
        expect(open.moves).toEqual([...IN, 'Cave > Field by Ladder']);
    });

    it('to the region of the route, though an exit of the same name leads elsewhere', async () => {
        const w = world({ exits: { ...CAVE, Cave: [['Cave', 'Deep']], Deep: [] }, goals: ['Cave', 'Field', 'Deep'] });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual([...IN, BACK, 'Field > Cave by Cave', 'Cave > Deep by Cave']);
    });

    it('by the open one of two ways in from the same region', async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave', has('Lamp')], ['Hole', 'Cave']] } });
        expect(await w.play()).toMatch(/^finished/);
        expect(w.moves).toEqual(['Menu > Field by Start', 'Field > Cave by Hole', 'Cave > Field by Hole']);
    });
});

describe('who else goes there', () => {
    it('a click on a location does', async () => {
        const w = world({ here: 'Cave' });
        expect(w.bot.sendByClick({ kind: 'location', name: 'Field chest', regionName: 'Field' })).toEqual({ ok: true });
        await w.time();
        expect(w.moves).toEqual([BACK]);
        expect(w.checked).toEqual(['Field chest']);
    });

    it('a click on an exit goes by real exits only', () => {
        const w = world({ here: 'Cave' });
        expect(w.bot.sendByClick({ kind: 'exit', name: 'Cave', regionName: 'Cave' })).toEqual({ ok: false, reason: NO_EXIT });
        expect(w.moves).toEqual([]);
    });

    it('a Manual walk-to says that there is no exit', async () => {
        const w = world({ here: 'Cave' });
        w.bot.walkToLocation('Field chest');
        await w.time();
        expect(w.bot.getStatus()).toBe(NO_EXIT);
        expect(w.moves).toEqual([]);
    });

    it('nobody in Loop mode', async () => {
        const w = world({ here: 'Cave', goals: ['Field'], loop: true });
        expect(await w.play()).toBe('waiting: Cave is a plain region in loop mode — the bot does not play loop mode yet');
        expect(w.moves).toEqual([]);
    });

    it('not the bot itself in a room: its controller gets the target as ever, and its refusal stands', async () => {
        const w = world({ here: 'Cave', goals: ['Field'], rooms: ['Cave'] });
        expect(await w.play()).toBe('error: Cave has no tile for exit "Cave" — the router picked a target the substrate cannot reach');
        expect(w.told).toEqual([{ kind: 'exit', name: 'Cave' }]);
        expect(w.moves).toEqual([]);
    });
});

describe('with Discovery as the source', () => {
    it('a run ends in the dead end, as ever', async () => {
        const w = world({ found: new Set(['Menu']) });
        expect(await w.play()).toMatch(/^finished — nothing reachable left/);
        expect(w.moves).toEqual(IN);
    });

    it("a click's way back is no exit taken; a real exit is, though both sides have the same name", async () => {
        const w = world({ exits: { ...CAVE, Field: [['Cave', 'Cave'], ['Gate', 'Yard']], Yard: [['Gate', 'Field']] }, here: 'Cave', found: new Set(['Cave']) });
        w.bot.sendByClick({ kind: 'location', name: 'Yard chest', regionName: 'Yard' });
        await w.time();
        expect(w.moves).toEqual([BACK, 'Field > Yard by Gate']);
        expect(w.bot.getTakenExits()).toEqual([['Field', 'Gate', 'Yard']]);
    });

    it("the player's own way back counts as it did", () => {
        const w = world({ here: 'Cave', found: new Set(['Cave']) });
        w.here = 'Field';
        w.bot.onRegionMove({ sourceRegion: 'Cave', targetRegion: 'Field', exitName: 'Cave' });
        expect(w.bot.getTakenExits()).toEqual([['Cave', 'Cave', 'Field']]);
    });
});

/** What the maze tells Loops about a visit before it is played (`mazeQueuePrices.js`). The walks themselves: `mazeWalkForecast.test.js`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { markedPlaythroughRules } from '../nesRom/sharedWorld.harness.testkit.js';
import { buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { regionOf } from './botInMaze.testkit.js';
import { mazeStepPrices } from './mazeQueuePrices.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';
import { mazeObstacleMemory, rememberedCells } from './mazeObstacleMemory.js';
import { stepPrice } from './mazeStepCharge.js';
import { HELD, STATIC, WAREHOUSE, check, move, run, visit, worldOf, anyExit } from './mazeWalkForecast.testkit.js';
import { doorInto, regions } from './playthroughMaze.testkit.js';

const BOB = 'Level 032 - Bob Boss', L32 = regionOf(BOB), IN32 = doorInto(L32), OUT = move(L32, IN32.sourceRegion);
const others = regions[L32].locations.map((l) => l.name).filter((n) => n !== BOB);
let snap, gs;
const ask = (more = {}) => mazeStepPrices.visitPlan({ warehouse: WAREHOUSE, region: L32, door: IN32, entries: [check(BOB), OUT], checked: new Set(), savedQueues: [], arrivalKey: 'x', ...more });
const made = (asked) => { const g = asked.plan(); let r = g.next(); while (!r.done) r = g.next(); return r.value; };

beforeEach(() => {
    _testOnly_resetGameStateSingleton();
    gs = createGameStateSingleton(null);
    snap = { inventory: { ...HELD }, checkedLocations: [], events: [], flags: [] };
    vi.spyOn(stateManager, 'getSnapshot').mockImplementation(() => snap);
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
});
afterEach(() => vi.restoreAllMocks());

it('the maze declares it', () => expect(substrateRegistryEntry.loopSupport.stepPrices).toBe(mazeStepPrices));

describe('a visit\'s plan', () => {
    it('is the forecast\'s, from the door that led in, over what the player holds now', () => {
        const { stops, within: _within, ...want } = run(visit(IN32, L32, [check(BOB), OUT]));
        expect(made(ask())).toEqual(want);
        expect([stops > 0, want.rows.every((r) => r?.length > 0)]).toEqual([true, true]);
        snap = { ...snap, inventory: {} };
        expect(made(ask({ region: regionOf('Level 012 - Witch'), door: doorInto(regionOf('Level 012 - Witch')), entries: [check('Level 012 - Witch')] })).rows).toEqual([null]);
    });
    it('an exit under its longer name is the same way in', () => {
        const longer = { ...IN32, exitName: `${IN32.sourceRegion}__${[...worldOf(IN32.sourceRegion).exits.values()].find((e) => e.targetRegion === L32).exit_id}` };
        const short = { ...IN32, exitName: longer.exitName.slice(IN32.sourceRegion.length + 2) };
        expect(ask({ door: longer }).key).toBe(ask({ door: short }).key);
    });
    it('null while nothing is known of the player\'s items, and for a region without a room', () => {
        expect(ask({ region: 'Menu' })).toBe(null);
        snap = null;
        expect(ask()).toBe(null);
    });
});

describe('equal keys, equal walks', () => {
    const key = (more) => ask(more).key;
    it('asked twice, the same; and an entry\'s own key does not depend on the ones after it', () => {
        expect(key()).toBe(key());
        const [one, two] = [ask({ entries: [check(BOB)] }), ask()];
        expect([one.key, one.entryKeys]).toEqual([two.key, two.entryKeys.slice(0, 1)]);
        expect(two.entryKeys[0]).not.toBe(two.entryKeys[1]);
    });
    it('a move into another part of the level: its key names the check there that follows at once, open or not', () => {
        const chest = 'Level 067 - Boss Key 4', part = regionOf(chest), from = regions[part].exits[0].connected_region, into = move(from, part);
        const keys = (entries, checked = []) => ask({ region: from, door: doorInto(from), entries, checked: new Set(checked) });
        const [alone, both, later, done] = [keys([into]), keys([into, check(chest)]), keys([into, move(part, from), check(chest)]), keys([into, check(chest)], [chest])];
        expect([alone.key === both.key, both.entryKeys[0] === alone.entryKeys[0], later.entryKeys[0], done.entryKeys[0]]).toEqual([true, false, alone.entryKeys[0], alone.entryKeys[0]]);
        expect(made(both).rows[0].length).toBeGreaterThan(made(alone).rows[0].length);
    });
    it('another way in, an item, an event, a location of this level checked: another key; one checked elsewhere: the same', () => {
        const was = key(), keys = [key({ door: null }), key({ checked: new Set([others[0]]) })];
        snap = { ...snap, inventory: { ...HELD, Something: 1 } };
        keys.push(key());
        snap = { ...snap, inventory: { ...HELD }, events: ['broken'] };
        keys.push(key());
        snap = { ...snap, events: [] };
        expect(new Set([was, ...keys]).size).toBe(5);
        expect(key({ checked: new Set(['Level 010 - Sword']) })).toBe(was);
    });
    it('what the obstacle memory holds for this level', () => {
        const warehouse = buildWarehouse(markedPlaythroughRules(), '1', substrateRegistry); // the kit's has no marks
        const region = warehouse.keys().find((r) => rememberedCells(warehouse.get(r).world, r, () => true).length > 0);
        const of = () => key({ warehouse, region, door: null, entries: [] }), was = of();
        vi.spyOn(mazeObstacleMemory, 'has').mockReturnValue(true);
        expect(of()).not.toBe(was);
    });
    it('the exit a cheaper saved queue took, of several to one region', () => {
        const next = 'level_30__r2c10', exits = [...worldOf(L32).exits.values()].filter((e) => e.targetRegion === next);
        const visitOf = (savedQueues) => ask({ entries: [anyExit(L32, next)], savedQueues });
        const saved = (exit) => ({ arrivalExitId: 'x', departureExitId: exit.exit_id, manaAtEntry: 9, manaMin: 5 });
        const [plain, first, last] = [visitOf([]), visitOf([saved(exits[0])]), visitOf([saved(exits.at(-1))])];
        expect([exits.length > 1, new Set([plain, first, last].map((v) => v.entryKeys[0])).size, plain.key === last.key]).toEqual([true, 3, true]);
        expect([made(first).exit.exit_id, made(last).exit.exit_id]).toEqual([exits[0].exit_id, exits.at(-1).exit_id]);
    });
});

it('a room charges by the step always, never, or while Loop mode is on', () => {
    const of = () => [{ manaEnabled: true }, {}, null, { loopModeMana: true }].map(mazeStepPrices.charges);
    expect(of()).toEqual([true, false, false, false]);
    gs.isLoopModeActive = true;
    expect(of()).toEqual([true, false, false, true]);
});

it('a step\'s price is the one that is paid, and `base` leaves the XP out', () => {
    centralRegistry.publicFunctions.get('loops')?.delete('getCostDataManager');
    centralRegistry.registerPublicFunction('loops', 'getCostDataManager', () => ({ isLoaded: () => true, getRegionCost: () => 50, getLocationCost: () => 30 }));
    const world = { longestShortestPath: 10 }, steps = [{ world, region: 'A' }, { world, region: 'A', check: 'x' }];
    gs.addRegionXP('A', 100); // level 1
    expect(steps.map(mazeStepPrices.priceOf)).toEqual([{ base: 5, cost: stepPrice(steps[0]) }, { base: 30, cost: stepPrice(steps[1]) }]);
    expect(stepPrice(steps[0])).toBeLessThan(5);
    centralRegistry.publicFunctions.get('loops').delete('getCostDataManager');
});

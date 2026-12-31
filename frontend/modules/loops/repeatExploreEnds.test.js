/**
 * "Repeat" on an Explore ends when an Explore has nothing left to do: it cost no mana and found nothing (⚖ the maintainer 2026-12-31,
 * 31b752aa). One that costs mana goes on until the mana is out, also with everything found: mana for XP (3b39fb84). Rooms that the timer
 * plays; real GameState, LoopState, discovery and dispatcher. In a maze: `mazeRoom/mazeRepeatExplore.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { LoopState } from './loopState.js';
import { findAll, hiddenIn, withRealDiscovery } from './realDiscovery.testkit.js';
import { installRafShim, uninstallRafShim } from './testHarness.js';

const region = (name, locations, exits) => [name, { name, locations: locations.map((n) => ({ name: n })), exits: exits.map((to) => ({ name: `to ${to}`, connected_region: to })) }];
/** A hides three things, Empty has nothing in it. */
const STATIC = { regions: new Map([region('Menu', [], ['A', 'Empty']), region('A', ['x', 'y'], ['Menu']), region('Empty', [], [])]) };
let gs, ls, clock, spent;

/** An Explore of `room` with Repeat ticked, at `price`. */
function start(room, { price, mana = 1000, found = false, autoRemove = false }) {
  [clock, spent] = [1000, 0];
  const subs = new Map();
  const bus = { subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; }, publish: (n, d) => (subs.get(n) ?? []).forEach((f) => f(d)) };
  gs = new GameState(bus);
  ls = new LoopState();
  const api = { getState: () => gs };
  for (const f of ['getPath', 'getCurrentRegion', 'clearPath', 'removePathEntry', 'insertCustomActionAt', 'addCustomAction', 'updatePath']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, gameState: api, dispatcher: { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, d); }, publishToNextModule: () => {} },
    stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => STATIC, getStartRegions: () => ['Menu'] } });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => price / 2, getLocationCost: () => 10, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  ls._rulesHash = () => 'h';
  withRealDiscovery(ls, STATIC, { onChange: () => { if (ls.autoRemoveCompleted) { ls.disableRepeatForExploredRegions(); ls.removeCompletedActions(); } } });
  if (found) findAll(STATIC, room);
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.defaultMaxMana = gs.maxMana = gs.currentMana = mana;
  const deduct = gs.deductMana.bind(gs);
  gs.deductMana = (n, ...a) => { spent += Math.min(n, gs.currentMana); return deduct(n, ...a); };
  ls.autoRestartQueue = false;
  ls.autoRemoveCompleted = autoRemove;
  gs.updatePath(room, `to ${room}`, 'Menu');
  gs.addCustomAction('explore', { regionName: room });
  ls.setRepeatExplore(room, true);
  ls.startProcessing();
}
const explores = () => gs.getPath().filter((e) => e.actionName === 'explore').length;
/** Frames until the queue stands, or `limit` Explores are in it. */
const play = (limit = 60) => { for (let i = 0; i < 20000 && ls.isProcessing && explores() < limit; i += 1) { clock += 16; ls._processFrame(clock); } };
const totalXp = (r) => { const { level, xp } = gs.getRegionXP(r); return 10 * level * level + 90 * level + xp; };

beforeEach(() => {
  installRafShim();
  for (const f of ['log', 'warn', 'info', 'error']) vi.spyOn(console, f).mockImplementation(() => {});
  substrateRegistry.clear();
});
afterEach(() => { ls?.stopProcessing(); uninstallRafShim(); vi.restoreAllMocks(); });

describe('free Explores', () => {
  it('go on while they find something; one more finds nothing and ends Repeat; those done stay in the list', () => {
    start('A', { price: 0 });
    const things = hiddenIn(STATIC, 'A').length;
    expect(things).toBe(3);
    play();
    expect([hiddenIn(STATIC, 'A'), explores(), ls.getRepeatExplore('A'), ls.getProcessingState(), spent]).toEqual([[], things + 1, false, 'completed', 0]);
  });
  it('with everything found before: the first one ends it', () => {
    start('A', { price: 0, found: true });
    play();
    expect([explores(), ls.getRepeatExplore('A'), ls.getProcessingState()]).toEqual([1, false, 'completed']);
  });
  it('mana gained during one is no spend', () => {
    start('A', { price: 0, found: true });
    ls.eventBus.subscribe('loopState:newActionStarted', () => gs.gainMana(5));
    ls.eventBus.subscribe('loopState:actionCompleted', () => gs.gainMana(5));
    play();
    expect([explores(), ls.getRepeatExplore('A')]).toEqual([1, false]);
  });
  it('one that the game itself charged for counts as paid, also when it gained as much', () => {
    start('A', { price: 0, found: true });
    let times = 0;
    const advance = ls._advanceActionProgress.bind(ls);
    ls._advanceActionProgress = (dt) => { if (ls.currentAction.actionName === 'explore' && (times += 1) <= 2) { gs.deductMana(5); gs.gainMana(5); } advance(dt); };
    play();
    expect([explores(), ls.getRepeatExplore('A')]).toEqual([3, false]);
  });
  it.each([true, false])('in a room with nothing in it, "Auto-remove completed" %s: Repeat ends', (autoRemove) => {
    start('Empty', { price: 0, autoRemove });
    play();
    expect([explores() < 3, ls.getRepeatExplore('Empty'), ls.getProcessingState()]).toEqual([true, false, 'completed']);
  });
});

describe('Explores that cost mana, with everything found', () => {
  it('go on until the mana is out, and all of it is XP', () => {
    start('A', { price: 100, mana: 1010, found: true });
    let done = 0;
    ls.eventBus.subscribe('loopState:actionCompleted', ({ action }) => { if (action.actionName === 'explore') done += 1; });
    play();
    expect([done > 5, gs.loopResetCount > 0 || gs.currentMana === gs.maxMana, ls.getRepeatExplore('A')]).toEqual([true, true, true]);
    expect(spent).toBeCloseTo(1010, 6);
    // the move out of Menu is free
    expect(totalXp('A')).toBeCloseTo(spent, 6);
  });
  it('Instant as well', () => {
    start('A', { price: 100, mana: 1010, found: true });
    ls.instantMode = true;
    play();
    expect(ls.getRepeatExplore('A')).toBe(true);
    expect(totalXp('A')).toBeCloseTo(1010, 6);
  });
});

it('an Explore that was passed over, or that others told of, says nothing about it', () => {
  for (const how of [{ passedOver: true }, { alreadyTold: true }]) {
    start('A', { price: 0, found: true });
    ls.currentActionIndex = 1;
    ls.currentAction = ls.getActionQueue()[1];
    ls._completeCurrentAction(how);
    expect(ls.getRepeatExplore('A')).toBe(true);
    ls.stopProcessing();
  }
});

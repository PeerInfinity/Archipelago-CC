/**
 * A block on Record without a way out, in which the player did less than was planned, or nothing: what was recorded
 * leaves it with fewer steps. What stands behind it in the queue and does not fit was not played, and no mark may come on it.
 */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { LoopState } from './loopState.js';
import { _testOnly_clearAll } from './savedQueueStore.js';
import { installRafShim, makeStubStateManager, uninstallRafShim } from './testHarness.js';

const ROOMS = ['Menu', 'O', 'K', 'W', 'X'];
const exits = (from) => ROOMS.filter((to) => to !== from && to !== 'Menu').map((to) => ({ name: `>${to}`, connected_region: to }));
let gs, ls, clock;

beforeEach(() => {
  installRafShim();
  _testOnly_clearAll();
  clock = 1000;
  const subs = new Map();
  const bus = { subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; }, publish: (n, d) => { for (const cb of subs.get(n) ?? []) cb(d); } };
  gs = new GameState(bus);
  ls = new LoopState();
  const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'removeMoveAt', 'addLocationCheck']) api[f] = (...a) => gs[f](...a);
  const dispatcher = { publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, { ...d }); }, publishToNextModule: () => {} };
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager({}, { regions: new Map(ROOMS.map((name) => [name, { name, locations: [], exits: exits(name) }])) }), dispatcher, gameState: api });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getExplicitRegionCost: () => 1, getExplicitLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  ls._cachedRulesData = { seed: 'empty-recorded', regions: { 1: {} } };
  substrateRegistry.clear();
  substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
    loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true }, getPlaybackController: () => ({}) });
  for (const f of ['getRegionInfo', 'getWarehouse']) centralRegistry.publicFunctions.get('procgenPlayer')?.delete(f);
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'O' ? { substrate: 'game', manaEnabled: true } : null));
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e), ...(ls.drawnWay ? { drawn: () => ls.drawnWay() } : {}) });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  ls.setAutoRestartQueue(false);
});
afterEach(() => { ls.stopProcessing(); substrateRegistry.clear(); uninstallRafShim(); });

const play = () => { for (let i = 0; i < 400 && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); } };
const move = (from, to) => gs.updatePath(to, `>${to}`, from);
const ticked = () => ls.getActionQueue().filter((a) => a.completed).map((a) => a.locationName ?? `${a.sourceRegion}>${a.destinationRegion}`);
/** Menu > O (`checks`), then K (k) > W (w); the way from O to K is taken out with ✕. The queue waits for the player in O, on Record. */
function toTheRoom(...checks) {
  move('Menu', 'O');
  for (const check of checks) gs.addLocationCheck(check, 'O');
  move('O', 'K');
  gs.addLocationCheck('k', 'K');
  move('K', 'W');
  gs.addLocationCheck('w', 'W');
  gs.removeMoveAt(checks.length + 1);
  ls.setBlockMode('O', 1, 'record');
  ls.startProcessing();
  play();
  expect([gs.getCurrentRegion(), ls.livePlayRegion()]).toEqual(['O', 'O']);
}

it('the player leaves to a room that is not queued: nothing behind the block is done', () => {
  toTheRoom('c1');
  gs.setCurrentRegion('Menu', { sourceRegion: 'O', exitName: '>Menu' });
  play();
  expect([ticked(), gs.getCurrentRegion()]).toEqual([['Menu>O'], 'Menu']);
});

it('the player leaves to the room behind the block: the queue goes on there, with its first entry', () => {
  toTheRoom('c1');
  gs.setCurrentRegion('K', { sourceRegion: 'O', exitName: '>K' });
  play();
  expect([ticked(), gs.getCurrentRegion()]).toEqual([['Menu>O', 'k', 'K>W', 'w'], 'W']);
});

it('off the queue after it, and back in the room before it: the move that led here is not played a second time', () => {
  toTheRoom('c1');
  gs.setCurrentRegion('Menu', { sourceRegion: 'O', exitName: '>Menu' });
  gs.setCurrentRegion('O', { sourceRegion: 'Menu', exitName: '>O' });
  play();
  expect([ticked(), ls.isOffQueue(), ls.livePlayRegion()]).toEqual([['Menu>O'], true, 'O']);
});

it('one of three checks was done: it is all that is left of the block, and its mark comes on nothing behind it', () => {
  toTheRoom('c1', 'c2', 'c3');
  ls.noteLocationChecked('c2');
  expect(ticked()).toEqual(['Menu>O', 'c2']);
  ls._liveCaptureBuffer.push({ type: 'locationCheck', locationName: 'c2' });
  gs.setCurrentRegion('Menu', { sourceRegion: 'O', exitName: '>Menu' });
  play();
  expect([ticked(), ls.getActionQueue().map((a) => a.locationName ?? a.destinationRegion).join(' ')]).toEqual([['Menu>O', 'c2'], 'O c2 k W w']);
});

it('from a room that is not queued, back to the one before the block: nothing of the queue begins again there', () => {
  toTheRoom('c1');
  const told = [];
  ls.eventBus.subscribe('loopState:queueLeftPlan', ({ actualRegion, expectedRegion, goesOnIn }) => told.push([actualRegion, expectedRegion, goesOnIn]));
  gs.setCurrentRegion('X', { sourceRegion: 'O', exitName: '>X' });
  expect(told).toEqual([['X', null, null]]); // no way out was planned
  expect([gs.getCurrentRegion(), ls.isOffQueue()]).toEqual(['X', true]);
  gs.setCurrentRegion('Menu', { sourceRegion: 'X', exitName: '>Menu' });
  play();
  expect([ticked(), gs.getCurrentRegion(), ls.isOffQueue()]).toEqual([['Menu>O'], 'Menu', true]);
});

it.each([['X', []], ['K', ['k', 'K>W', 'w']]])('the block is the first of the queue, and the player leaves to %s', (to, done) => {
  ls._resolveLoopStartRegion = () => 'O';
  gs.setQueueStartRule({ start: () => 'O', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e), ...(ls.drawnWay ? { drawn: () => ls.drawnWay() } : {}) });
  gs.setStartRegions(['O']);
  gs.setCurrentRegion('O');
  gs.addLocationCheck('c1', 'O');
  move('O', 'K');
  gs.addLocationCheck('k', 'K');
  move('K', 'W');
  gs.addLocationCheck('w', 'W');
  gs.removeMoveAt(1);
  ls.setBlockMode('O', 1, 'record');
  ls.startProcessing();
  play();
  expect(ls.livePlayRegion()).toBe('O');
  gs.setCurrentRegion(to, { sourceRegion: 'O', exitName: `>${to}` });
  play();
  expect([ticked(), ls.isOffQueue()]).toEqual([done, to === 'X']);
});

it('set to Record when the queue had played two of its three checks: the recording is shorter, and nothing behind it is done', () => {
  toTheRoom('c1', 'c2', 'c3');
  ls.currentActionIndex = 3; // as after two checks that the queue played itself
  ls.currentAction = ls.getActionQueue()[3];
  ls._liveCaptureBuffer.push({ type: 'locationCheck', locationName: 'c3' });
  gs.setCurrentRegion('X', { sourceRegion: 'O', exitName: '>X' });
  play();
  expect(ticked()).toEqual(['Menu>O', 'c3']);
});

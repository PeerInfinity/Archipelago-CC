/**
 * ⛓ sdc-player1-leftovers item 2 — the `[INACCESSIBLE LOCATION DETECTED]` sphere logs carry the LOADED slot's
 * id. The line was `snapshotBefore?.player?.id || '1'`: a snapshot that names no player wrote player 1's id into
 * a slot-2 client's diagnostic and regression logs. It now reads the snapshot's `player.id` / `playerId`, then
 * the loaded rules' `staticData.playerId`, then the slot this client connected as; `'1'` only when nothing
 * names a slot.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const connectionMock = vi.hoisted(() => ({ isConnected: vi.fn(() => true), send: vi.fn(() => true) }));
vi.mock('./apClient.js', () => ({ default: connectionMock }));

const smState = vi.hoisted(() => ({ reachability: {}, snapPlayer: undefined, staticData: null, checks: [] }));
vi.mock('../../stateManager/index.js', () => {
  const snap = () => ({
    locationReachability: smState.reachability, inventory: {}, regionReachability: {},
    ...(smState.snapPlayer !== undefined ? { player: { id: smState.snapPlayer } } : {}),
  });
  const proxy = {
    pingWorker: async () => true,
    getLatestStateSnapshot: snap,
    getSnapshot: snap,
    getStaticData: () => smState.staticData,
    checkLocation: async (name, addItems, force) => {
      smState.checks.push({ name, addItems, force });
      smState.reachability[name] = 'checked';
    },
    clearInventory: () => {},
    invalidateCache: () => {},
    notifyUI: () => {},
  };
  return { getLastRawJsonData: () => null, stateManagerProxySingleton: proxy };
});

vi.mock('../utils/idMapping.js', () => ({
  getItemNameFromServerId: () => null,
  getLocationNameFromServerId: (id) => (id === 300000008 ? 'Add Eggs' : `Location ${id}`),
  getServerLocationId: async () => null,
  getItemNameForGame: () => null,
  getLocationNameForGame: () => null,
  initializeMappingsFromDataPackage: () => true,
}));
const sphere = vi.hoisted(() => ({ diag: [], regr: [] }));
vi.mock('../utils/debugSphereLogger.js', () => ({
  generateInaccessibleLocationSphereLog: (o) => { sphere.diag.push(o.playerId); return 'diag'; },
  generateRegressionTestSphereLog: (o) => { sphere.regr.push(o.playerId); return 'regr'; },
  createSphereLogDownloadUrl: () => 'blob:x',
  generateSphereLogFilename: (n, k) => `${n}-${k}.jsonl`,
}));

import messageHandler from './messageHandler.js';

beforeEach(() => {
  smState.reachability = { 'Add Eggs': 'unreachable' };
  smState.snapPlayer = undefined;
  smState.staticData = null;
  smState.checks = [];
  sphere.diag = [];
  sphere.regr = [];
  messageHandler.eventBus = { publish: () => {} };
  messageHandler.dispatcher = { publishToNextModule: vi.fn() };
  messageHandler.clientSlot = null;
  messageHandler.clientTeam = 0;
  messageHandler._sentLocationIds = new Set();
  messageHandler._slotReleased = false;
  messageHandler._goalReported = false;
  messageHandler._syncedLocationIds = new Set();
  messageHandler._serverBuild = null;
  messageHandler._rulesWait = null;
  messageHandler._heldGameChecks = [];
});

// A genuine server/client mismatch: the server says 'Add Eggs' was checked; the loaded logic says unreachable.
async function sphereLogPlayer() {
  await messageHandler._syncLocationsFromServer([300000008]);
  expect(smState.checks).toEqual([{ name: 'Add Eggs', addItems: false, force: true }]);
  expect(sphere.diag).toHaveLength(1);
  expect(sphere.regr).toEqual(sphere.diag);
  return sphere.diag[0];
}

describe('⛓ sdc-player1-leftovers — the sphere log names the loaded slot', () => {
  it('slot 2 named by the loaded rules (staticData.playerId), snapshot names none: "2"', async () => {
    smState.staticData = { playerId: '2' };
    expect(await sphereLogPlayer()).toBe('2');
  });
  it('slot 2 named only by the connected slot: "2"', async () => {
    messageHandler.clientSlot = 2;
    expect(await sphereLogPlayer()).toBe('2');
  });
  it('the loaded rules win over the connected slot', async () => {
    smState.staticData = { playerId: '3' };
    messageHandler.clientSlot = 2;
    expect(await sphereLogPlayer()).toBe('3');
  });
  it('slot 2 named by the snapshot: "2" (as before)', async () => {
    smState.snapPlayer = '2';
    expect(await sphereLogPlayer()).toBe('2');
  });
  it('control: slot 1 is unchanged', async () => {
    smState.snapPlayer = '1';
    smState.staticData = { playerId: '1' };
    messageHandler.clientSlot = 1;
    expect(await sphereLogPlayer()).toBe('1');
  });
  it('control: nothing names a slot — "1"', async () => {
    expect(await sphereLogPlayer()).toBe('1');
  });
});

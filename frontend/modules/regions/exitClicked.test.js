/**
 * A click in the Exits panel set to "Go through it now" takes the player through, also with "Show All" ticked in the Regions panel
 * (⚖ the maintainer 2026-12-27, 79e0d346). An exit that is not open is refused as before.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const events = [];
let reach = {};
let here = 'Here';
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined, getSettings: async () => ({}) } }));
vi.mock('./regionUI.js', () => ({ RegionUI: class {} }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {
  getStaticData: () => ({ regions: new Map([['Here', { exits: [{ name: 'Door', connected_region: 'There' }] }], ['There', { exits: [] }], ['Hall', { exits: [{ name: 'In', connected_region: 'Here' }] }]]) }),
  getEffectiveBidirectionalSetting: () => ({ assumeBidirectional: false }), getLatestStateSnapshot: () => ({ regionReachability: reach }),
} }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ getCurrentRegion: () => here, getLastRegionInPath: () => here, updatePath: () => {} }) }));

let click;
beforeEach(async () => {
  events.length = 0;
  here = 'Here';
  reach = { Here: 'reachable', There: 'reachable', Hall: 'reachable' };
  const { register, initialize } = await import('./index.js');
  const api = new Proxy({}, { get: (_, name) => (name === 'registerDispatcherReceiver'
    ? (id, event, handler) => { if (event === 'user:exitClicked') click = () => handler({ exitName: 'Door', sourceRegion: 'Here', destinationRegion: 'There' }, {}); }
    : () => {}) });
  register(api);
  const eventBus = { publish: (name, data) => events.push([name, data]), subscribe: () => () => {} };
  await initialize('regions', 0, { getEventBus: () => eventBus, getDispatcher: () => ({ publish: (name, data) => events.push([name, data]) }) });
});
afterEach(() => vi.unstubAllGlobals());

for (const checked of [false, true]) {
  it(`"Show All" ${checked ? 'ticked' : 'not ticked'}: the click moves the player and shows no region`, async () => {
    vi.stubGlobal('document', { querySelector: (sel) => (sel === '#show-all-regions' ? { checked } : null) });
    click();
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
    expect(events.map(([name]) => name)).toEqual(['user:regionMove']);
    expect(events[0][1]).toMatchObject({ sourceRegion: 'Here', targetRegion: 'There', exitName: 'Door' });
  });

  it(`"Show All" ${checked ? 'ticked' : 'not ticked'}: an exit that is not open does nothing`, async () => {
    vi.stubGlobal('document', { querySelector: (sel) => (sel === '#show-all-regions' ? { checked } : null) });
    reach.There = 'unreachable';
    click();
    await new Promise((r) => { setTimeout(r, 20); });
    expect(events).toEqual([]);
  });
}

// ⚖ the maintainer 2026-12-30: whatever moves the player leaves a valid path
it('from another region: first the way to the exit\'s region, then through it; no way: nobody moves, and the answer is told once', () => {
  vi.stubGlobal('document', { querySelector: () => null });
  here = 'Hall';
  click();
  expect(events.map(([name, d]) => [name, d.sourceRegion, d.exitName, d.targetRegion])).toEqual([['user:regionMove', 'Hall', 'In', 'Here'], ['user:regionMove', 'Here', 'Door', 'There']]);
  events.length = 0;
  here = 'There';
  click();
  expect(events).toEqual([['regions:exitNotTaken', { exitName: 'Door', sourceRegion: 'Here', text: 'There\'s no path from There to Here, so you stay here.' }]]);
});

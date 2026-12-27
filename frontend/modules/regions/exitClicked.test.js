/**
 * A click in the Exits panel set to "Go through it now" takes the player through, also with "Show All" ticked in the Regions panel
 * (⚖ the maintainer 2026-12-27, 79e0d346). An exit that is not open is refused as before.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const events = [];
let reach = {};
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined, getSettings: async () => ({}) } }));
vi.mock('./regionUI.js', () => ({ RegionUI: class {} }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {
  getStaticData: () => ({ regions: new Map() }), getLatestStateSnapshot: () => ({ regionReachability: reach }),
} }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ getCurrentRegion: () => 'Here' }) }));

let click;
beforeEach(async () => {
  events.length = 0;
  reach = { Here: 'reachable', There: 'reachable' };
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

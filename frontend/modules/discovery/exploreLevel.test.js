/** What an Explore reveals (`loop:exploreCompleted`): one hidden thing, drawn from every region it names (⚖ the maintainer 2026-12-30, 8c2c707a). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import * as discovery from './index.js';
import known from './singleton.js';

const region = (name, locations, exits) => [name, { name, locations: locations.map((n) => ({ name: n })), exits: exits.map((to) => ({ name: `${name}>${to}`, connected_region: to })) }];
const REGIONS = new Map([region('a', ['a1'], ['b']), region('b', ['b1', 'b2'], ['out']), region('c', ['c1'], [])]);
let done;
discovery.register({ registerEventBusPublisher() {}, registerSettingsSchema() {}, registerPublicFunction() {},
  registerDispatcherReceiver: (_m, event, fn) => { if (event === 'loop:exploreCompleted') done = fn; } });

known.setDependencies({ eventBus: { publish() {}, subscribe: () => () => {} }, stateManager });

const found = () => [...REGIONS.values()].flatMap((r) => [...r.locations.map((l) => l.name).filter((n) => known.isLocationDiscovered(n)), ...r.exits.map((e) => e.name).filter((n) => known.isExitDiscovered(r.name, n))]);
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(stateManager, 'getStaticData').mockReturnValue({ regions: REGIONS });
  known.discoveredRegions.clear(); known.discoveredExits.clear(); known.discoveredLocations.clear();
});

describe('an Explore of several regions', () => {
  it('reveals one thing each time, of every one of them, and of no other', () => {
    for (let n = 1; n <= 5; n += 1) { done({ regionName: 'a', regions: ['a', 'b'] }); expect(found().length).toBe(n); }
    expect(found().sort()).toEqual(['a1', 'a>b', 'b1', 'b2', 'b>out'].sort());
    done({ regionName: 'a', regions: ['a', 'b'] });
    expect(found().length).toBe(5);
  });
  it('each hidden thing is drawn as likely as another', () => {
    const got = [0, 1, 2, 3, 4].map((i) => { known.discoveredRegions.clear(); known.discoveredExits.clear(); known.discoveredLocations.clear(); vi.spyOn(Math, 'random').mockReturnValue((i + 0.5) / 5); done({ regionName: 'a', regions: ['a', 'b'] }); return found()[0]; });
    expect(new Set(got).size).toBe(5);
  });
  it('without a list: the region alone, as before', () => {
    for (let n = 0; n < 6; n += 1) done({ regionName: 'b' });
    expect(found().sort()).toEqual(['b1', 'b2', 'b>out']);
  });
});

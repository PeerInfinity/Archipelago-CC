/**
 * The real discovery module behind the real dispatcher, for a LoopState under test: an Explore of its queue uncovers something there, as in
 * the app, before `publish` returns. `staticData`: `{regions: Map}`, what there is to find.
 */
import { vi } from 'vitest';
import EventDispatcher from '../../app/core/eventDispatcher.js';
import * as discovery from '../discovery/index.js';
import known from '../discovery/singleton.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';

const handlers = new Map();
discovery.register({
  registerEventBusPublisher() {}, registerSettingsSchema() {}, registerPublicFunction() {},
  registerDispatcherReceiver: (moduleId, name, handlerFunction) => { handlers.set(name, [{ moduleId, handlerFunction }]); },
});

/** @returns the discovery state, with nothing discovered. `onChange`: called at every `discovery:changed`. */
export function withRealDiscovery(ls, staticData, { onChange = () => {} } = {}) {
  vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => staticData);
  ls.stateManager.getStaticData = () => staticData;
  for (const k of ['discoveredRegions', 'discoveredExits', 'discoveredLocations']) known[k].clear();
  known.setDependencies({ eventBus: { publish: (name) => { if (name === 'discovery:changed') onChange(); }, subscribe: () => () => {} }, stateManager });
  const dispatcher = new EventDispatcher(() => handlers, () => ['discovery', 'loops'], () => true), own = ls.dispatcher, publish = own.publish;
  own.publish = (name, data, ...more) => {
    dispatcher.publish('loops', name, data, ...more);
    return publish.call(own, name, data, ...more);
  };
  return known;
}

/** What `region` of `staticData` hides: `[name of a location or exit]`. */
export function hiddenIn(staticData, region) {
  const { locations = [], exits = [] } = staticData.regions.get(region);
  return [...locations.filter((l) => !known.isLocationDiscovered(l.name)), ...exits.filter((e) => !known.isExitDiscovered(region, e.name))].map((x) => x.name);
}

/** Everything in `region` is found already. */
export function findAll(staticData, region) {
  const { locations = [], exits = [] } = staticData.regions.get(region);
  known.discoverRegion(region);
  for (const l of locations) known.discoverLocation(l.name);
  for (const e of exits) known.discoverExit(region, e.name);
}

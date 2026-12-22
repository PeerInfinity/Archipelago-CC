/**
 * What a new loop sends (⚖ the maintainer 2026-12-20, 7d9421b6-cb82-4dc2-9ea9-d12dd09843d9: a new loop takes the player to
 * the start): Restart, Clear Queue and "Rebuild" each publish exactly ONE reset move to the loop start, also when the
 * player stands there (⚖ the maintainer 2026-12-21, 0abe1df1): that loads its room anew. The queue's own first move (`Menu` → the first room) is another matter, counted apart.
 * The real LoopState and GameState; in the maze world the real procgenPlayer too.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRafShim, makeWired, uninstallRafShim } from './testHarness.js';
import { register, initialize, _testOnly_resetModuleState } from '../procgenPlayer/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  _testOnly_resetModuleState();
  substrateRegistry.clear();
  centralRegistry.publicFunctions.clear();
});

const FIRST = 'region_0_0';
const LATER = 'region_0_1';
const REGIONS = { Menu: { exits: [{ name: 'GameStart', connected_region: FIRST }] },
  [FIRST]: { exits: [{ name: 'east', connected_region: LATER }], locations: [] }, [LATER]: { exits: [], locations: [] } };
const PLAIN = { start_regions: { 1: ['Menu'] }, regions: { 1: REGIONS } };
const MAZE = { ...PLAIN, preset_sidecars: { 1: { [FIRST]: { substrate: 'maze', playable_payload: {} }, [LATER]: { substrate: 'maze', playable_payload: {} } } } };

/** The world loaded in Loop mode with a queue Menu → first → later, the player in `here`. */
async function world(rules, here) {
  const w = makeWired();
  const moves = [];
  const loads = [];
  let receive = null;
  const dispatcher = {
    publish: (name, data) => { if (name === 'user:regionMove') { moves.push(data); if (receive) receive(data); else w.gs.setCurrentRegion(data.targetRegion); } },
    publishToNextModule: (_m, name, data) => { if (name === 'user:regionMove') w.gs.setCurrentRegion(data.targetRegion); },
  };
  w.loopState.dispatcher = dispatcher;
  w.loopState._cachedRulesData = rules;
  w.loopState._cachedPlayerId = '1';
  if (rules.preset_sidecars) {
    substrateRegistry.register({ id: 'maze', label: 'Maze', panelComponentType: 'mazeRoomPanel', loadRegionEvent: 'maze:loadRegion', deserializeWorld: () => ({}) });
    centralRegistry.registerPublicFunction('gameState', 'getCurrentRegion', () => w.gs.getCurrentRegion());
    const subs = new Map();
    const bus = { publish: (e, d) => { if (e === 'maze:loadRegion') loads.push(d.region_id); for (const cb of subs.get(e) ?? []) cb(d); },
      subscribe: (e, cb) => { subs.set(e, [...(subs.get(e) ?? []), cb]); return () => {}; }, registerPublisher: () => {} };
    register({ registerDispatcherReceiver: (...a) => { if (a[1] === 'user:regionMove') receive = a[2]; }, registerDispatcherSender: () => {},
      registerPublicFunction: (m, f, fn) => centralRegistry.registerPublicFunction(m, f, fn), registerEventBusPublisher: () => {} });
    await initialize('procgenPlayer', 0, { getEventBus: () => bus, getDispatcher: () => dispatcher,
      getLogger: () => ({ warn: () => {}, info: () => {}, error: () => {} }), getModuleFunction: () => null });
    bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
    bus.publish('stateManager:rulesLoaded', {});
  }
  w.gs.setLoopModeActive(true);
  const queue = () => { w.gs.updatePath(FIRST, 'GameStart', 'Menu'); w.gs.updatePath(LATER, 'east', FIRST); };
  queue();
  w.gs.setCurrentRegion(here);
  moves.length = 0;
  loads.length = 0;
  return { ...w, moves, loads, queue };
}

const PRESSES = {
  Restart: (w) => w.loopState.restartFromStart(),
  'Restart, paused (the Menu panel)': (w) => w.loopState.restartFromStart({ autoStart: false }),
  'Clear Queue': (w) => w.loopState.clearQueue(),
  // loopEvents.js rebuildQueueToLocation / -ToExit: one clearQueue(), then updatePath, which moves nobody
  '"Rebuild"': (w) => { w.loopState.clearQueue(); w.queue(); },
};

for (const [name, rules, start] of [['a plain world', PLAIN, 'Menu'], ['a maze world', MAZE, FIRST]]) {
  describe(name, () => {
    for (const [press, act] of Object.entries(PRESSES)) {
      it(`${press} from a later region: exactly one move, a reset move to the start`, async () => {
        const w = await world(rules, LATER);
        act(w);
        expect(w.moves).toEqual([{ sourceRegion: LATER, targetRegion: start, fromReset: true, updatePath: false, restart: true }]);
        expect(w.gs.getCurrentRegion()).toBe(start);
        expect(w.loads).toEqual(rules === MAZE ? [FIRST] : []);
      });
      it(`${press} at the start: the same one move, and it is told as a reload while it is sent`, async () => {
        const w = await world(rules, start);
        const during = [];
        const { publish } = w.loopState.dispatcher;
        w.loopState.dispatcher.publish = (...a) => { during.push(w.loopState.isStartReload()); publish(...a); };
        act(w);
        expect(w.moves).toEqual([{ sourceRegion: start, targetRegion: start, fromReset: true, updatePath: false, restart: true }]);
        expect(w.loads).toEqual(rules === MAZE ? [FIRST] : []);
        expect([during, w.loopState.isStartReload()]).toEqual([[true], false]);
      });
    }
    it('the queue\'s own first move is separate: one, from Menu, not a reset', async () => {
      const w = await world(rules, LATER);
      w.loopState.restartFromStart();
      w.moves.length = 0;
      w.loads.length = 0;
      w.loopState._applyActionEffects(w.loopState.getActionQueue()[0]);
      expect(w.moves.map((m) => [m.sourceRegion, m.targetRegion, m.fromLoop ?? false, m.fromReset ?? false])).toEqual([['Menu', FIRST, true, false]]);
      expect(w.loads).toEqual(rules === MAZE ? [FIRST] : []);
    });
  });
}

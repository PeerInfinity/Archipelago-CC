/** The Loops panel draws an empty block that the queue passes over in grey. The real renderer on a real GameState and LoopState; the page is a list. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installRafShim, uninstallRafShim, makeWired } from './testHarness.js';

const held = vi.hoisted(() => ({ ls: null }));
const REGIONS = new Map(['Menu', 'A', 'B', 'C'].map((name, _i, all) => [name, { name, locations: [], exits: all.filter((to) => to !== name).map((to) => ({ name: `>${to}`, connected_region: to })) }]));
vi.mock('./loopStateSingleton.js', () => ({ default: new Proxy({}, { get: (_t, k) => { const v = held.ls[k]; return typeof v === 'function' ? v.bind(held.ls) : v; } }) }));
vi.mock('./index.js', () => ({ getCostDataManager: () => null }));
vi.mock('../discovery/singleton.js', () => ({ default: { discoveredRegions: new Set(['Menu']) } }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getSnapshot: () => ({}), getStaticData: () => ({ regions: REGIONS }) } }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
const { LoopRenderer } = await import('./loopRenderer.js');

let gs, ls;
beforeEach(() => {
  for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});
  installRafShim();
  ({ loopState: ls, gs } = makeWired({ staticData: { regions: REGIONS } }));
  held.ls = ls;
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels() });
  gs.setLoopModeActive(true);
});
afterEach(() => { uninstallRafShim(); vi.restoreAllMocks(); });

function drawn() {
  const area = { innerHTML: '', blocks: [], appendChild(b) { this.blocks.push(b); } };
  const build = (name, _static, _actions, _s, _si, _c, _e, _i, _a, instance) => { const classes = new Set(); return { name: `${name}#${instance}`, classes, classList: { add: (c) => classes.add(c) } }; };
  const r = new LoopRenderer({ isRegionExpanded: () => false }, { getColorblindMode: () => false }, { querySelector: (s) => (s === '#loop-regions-area' ? area : null) }, build, { gameStateAPI: { getState: () => gs, isStartRegion: () => false }, getPrimaryStartRegion: () => 'Menu' });
  for (const f of ['_hideNoCostDataMessage', '_hideInactiveMessage', 'updateManaDisplay', '_refreshCurrentActionDisplay']) r[f] = () => {};
  r.renderLoopPanel(true, ls.getActionQueue(), ls);
  return area.blocks.map((b) => `${b.name}${b.classes.has('state-unfit') ? ' grey' : ''}`);
}

it('the room that an exit led to before it was changed stays, grey; the new one is not', () => {
  gs.updatePath('A', '>A', 'Menu');
  gs.updatePath('B', '>B', 'A');
  expect(drawn()).toEqual(['Menu#1', 'A#1', 'B#1']);
  ls.setBlockExit('A', 1, '>C');
  expect(drawn()).toEqual(['Menu#1', 'A#1', 'C#1', 'B#1 grey']);
});

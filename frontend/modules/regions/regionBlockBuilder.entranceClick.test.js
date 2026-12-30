/**
 * A click on an entrance in the Regions panel is a move back, and it says that the Regions panel made it: Loops tells a
 * way out by a panel from a room's own door by that tag (`isPanelMove`).
 *
 * Mutant: the `source` left out of the entrance's move.
 */
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isPanelMove } from '../loops/loopModeExemptions.js';

const moves = [];
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined, getSettings: async () => ({}) } }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {
  getStaticData: () => null, getLatestStateSnapshot: () => null, getEffectiveBidirectionalSetting: () => ({ assumeBidirectional: false }),
} }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ getCurrentRegion: () => 'Hub' }) }));
vi.mock('../discovery/singleton.js', () => ({ default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true } }));
vi.mock('../commonUI/index.js', () => ({ default: { createRegionLink: () => document.createElement('span') }, renderLogicTree: () => null }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null, moduleDispatcher: { publish: (name, data) => moves.push([name, data]) } }));

const made = [];
const element = () => {
  const on = {};
  const el = { style: {}, dataset: {}, children: [], on, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild: (c) => el.children.push(c), insertBefore: (c) => el.children.push(c), addEventListener: (e, f) => { on[e] = f; }, closest: () => null };
  made.push(el);
  return el;
};
beforeEach(() => vi.stubGlobal('document', { createElement: element, createTextNode: (textContent) => ({ textContent }), querySelector: () => null }));
afterEach(() => vi.unstubAllGlobals());

it('the entrance click moves back through the return exit, tagged as the Regions panel', async () => {
  const { RegionBlockBuilder } = await import('./regionBlockBuilder.js');
  const regions = new Map(Object.entries({
    Hub: { name: 'Hub', exits: [{ name: 'Back', connected_region: 'Next' }] },
    Next: { name: 'Next', exits: [{ name: 'In', connected_region: 'Hub' }] },
  }));
  const snapshot = { regionReachability: { Hub: 'reachable', Next: 'reachable' } };
  const clicked = [];
  const ui = { rootElement: null, handleExitClick: (way, goThrough) => { clicked.push(way); goThrough(); } };
  new RegionBlockBuilder(ui).addEntrances(element(), [{ name: 'Hub', data: regions.get('Hub') }], { regions }, snapshot, {}, false);
  const clickable = made.filter((el) => el.on.click);
  expect(clickable).toHaveLength(1);
  clickable[0].on.click({ target: { classList: { contains: () => false } } });
  await vi.waitFor(() => expect(moves).toHaveLength(1));
  expect(moves[0]).toEqual(['user:regionMove', expect.objectContaining({ sourceRegion: 'Hub', targetRegion: 'Next', exitName: 'Back', source: 'regionBlockBuilder' })]);
  expect(clicked).toEqual([{ name: 'Back', region: 'Hub', connected_region: 'Next', access_rule: undefined }]);
  expect(isPanelMove(moves[0][1])).toBe(true);
});

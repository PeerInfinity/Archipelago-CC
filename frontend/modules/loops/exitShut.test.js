/**
 * The exits that no walk ever takes (⚖ the maintainer 2026-12-30, 986eaa73): the room's own substrate says so, and the list of the Loops
 * panel shows them grey with that line and without a click. The maze's answer: `mazeRoom/mazeWalkGoals.js`.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { exitPassedBy, exitShutWhy } from './exitShut.js';
import { LoopBlockBuilder } from './loopBlockBuilder.js';
import loopState from './loopStateSingleton.js';

class El {
  constructor() { this.children = []; this.style = {}; this.className = ''; this.textContent = ''; this.on = []; this.classList = { add: (c) => { this.className += ` ${c}`; } }; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(name) { this.on.push(name); }
}
const WORLD = {}, ROOMS = new Map([['A', { substrate: 'game', world: WORLD }], ['Text', {}]]), asked = vi.fn((world, { exitUsed }) => (exitUsed === 'Pit 1' ? 'is shut' : null));
let support;
beforeEach(() => {
  asked.mockClear();
  support = { exitShut: asked };
  vi.stubGlobal('document', { createElement: () => new El() });
  vi.spyOn(substrateRegistry, 'get').mockImplementation((id) => (id === 'game' ? { loopSupport: support } : null));
  centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => ROOMS);
  vi.spyOn(loopState, 'isInnerMove').mockReturnValue(false);
});
afterEach(() => { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('the substrate is asked with its room and the move; a region without a room, or whose game says nothing of it, has none', () => {
  expect([exitShutWhy('A', 'Pit 1', 'B'), exitShutWhy('A', 'Pit 2', 'B')]).toEqual(['is shut', null]);
  expect(asked.mock.calls[0]).toEqual([WORLD, { sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'Pit 1' }, ROOMS]);
  expect(exitShutWhy('A', 'Pit 1', 'B')).toBe('is shut');
  support = {};
  expect(['A', 'Text', 'Menu'].map((r) => exitShutWhy(r, 'Pit 1', 'B'))).toEqual([null, null, null]);
});

it('ONE-EXPLORE1: an exit into a level names the level, not the part it leads to', () => {
  vi.spyOn(loopState, 'blockNameOf').mockImplementation((r) => r.split('__')[0]);
  const builder = new LoopBlockBuilder({ isDiscoveryModeActive: false }), el = new El();
  vi.spyOn(builder, '_supportsQueueAction').mockReturnValue(true);
  vi.spyOn(builder, '_exitMoveCost').mockReturnValue(1);
  builder.addExits(el, [{ part: 'A', exitDef: { name: 'Door', connected_region: 'B__east' }, isReachable: true }], { regionReachability: { B__east: 'reachable' } }, {}, { region: 'A', instance: 1 });
  expect(el.children.at(-1).children[0].children[0].textContent).toBe('Door → B');
});

it('an exit that everybody falls past: asked in the same way, and no other answer than true counts', () => {
  const passed = vi.fn((world, { exitUsed }) => (exitUsed === 'Pit 1' ? true : exitUsed === 'Pit 2' ? 'words' : false));
  expect(exitPassedBy('A', 'Pit 1', 'B')).toBe(false); // the game says nothing of it
  support = { exitPassedBy: passed };
  expect(['Pit 1', 'Pit 2', 'Pit 3'].map((e) => exitPassedBy('A', e, 'B'))).toEqual([true, false, false]);
  expect(passed.mock.calls[0]).toEqual([WORLD, { sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'Pit 1' }, ROOMS]);
  expect(['Text', 'Menu'].map((r) => exitPassedBy(r, 'Pit 1', 'B'))).toEqual([false, false]);
});

it('the list: grey, its line instead of price and status, no click; the other exits as before; an undiscovered one tells nothing', () => {
  const rows = (discovery) => {
    const builder = new LoopBlockBuilder({ isDiscoveryModeActive: discovery });
    vi.spyOn(builder, '_supportsQueueAction').mockReturnValue(true);
    vi.spyOn(builder, '_exitMoveCost').mockReturnValue(1);
    const el = new El();
    builder.addExits(el, ['Pit 1', 'Pit 2'].map((name) => ({ part: 'A', exitDef: { name, connected_region: 'B' }, isReachable: true })), { regionReachability: { B: 'reachable' } }, {}, { region: 'A', instance: 1 });
    return el.children.at(-1).children.map((li) => [li.className, li.children.map((c) => c.textContent), li.on]);
  };
  // two to one place: a queued move is told by the exit's name (`exitNames.js`), which the list shows as it is
  vi.spyOn(loopState, 'exitsOfBlock').mockReturnValue(['Pit 1', 'Pit 2'].map((name) => ({ sourceRegion: 'A', name, to: 'B' })));
  expect(loopState.exitLabel({ sourceRegion: 'A', name: 'Pit 2', to: 'B' })).toBe('B (Pit 2)');
  const [pit, other] = rows(false);
  expect(pit).toEqual([expect.stringContaining('exit-shut'), ['Pit 1 → B', 'is shut'], []]);
  expect(other).toEqual([expect.not.stringContaining('exit-shut'), ['Pit 2 → B', '1.0', 'Available'], ['click']]);
  vi.spyOn(discoveryStateSingleton, 'isRegionDiscovered').mockReturnValue(true);
  vi.spyOn(discoveryStateSingleton, 'isExitDiscovered').mockReturnValue(false);
  const hidden = rows(true)[0];
  expect([hidden[0].includes('exit-shut'), hidden[1].join().includes('is shut')]).toEqual([false, false]);
});

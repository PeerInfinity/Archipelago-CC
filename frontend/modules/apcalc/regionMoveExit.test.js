/** The calculator's move names the exit it goes by, where the world has one (⚖ the maintainer 2026-12-30, 8c9dad59). */
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ staticData: null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getStaticData: () => world.staticData, getLatestStateSnapshot: () => null } }));
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { initialize, register } = await import('./index.js');
const { GameState } = await import('../gameState/state.js');

const exits = (from, ...to) => [from, { exits: to.map((t) => ({ name: `${from} -> ${t}`, connected_region: t })) }];
let gs, sent, calc;

beforeEach(async () => {
  sent = [];
  gs = new GameState(null);
  gs.setStartRegions(['C']);
  world.staticData = { playerId: '1', world: { 1: { slot_data: { nodes: { R1: { value: 5, layer: 0, location_name: 'Check 1' } }, edges: [], starting_buttons: {} } } },
    regions: new Map([exits('C', 'R1', 'R2'), exits('R1', 'R2'), exits('R2')]) };
  centralRegistry.registerPublicFunction('gameState', 'getCurrentRegion', () => gs.getCurrentRegion());
  globalThis.document = { head: { appendChild() {} }, createElement: () => ({}) };
  const functions = {};
  const dispatcher = { publish: (name, d) => { sent.push([name, d]); gs.updatePath(d.targetRegion, d.exitName ?? null, d.sourceRegion ?? null); gs.setCurrentRegion(d.targetRegion); } };
  register(new Proxy({}, { get: () => (...a) => { if (typeof a[2] === 'function') functions[a[1]] = a[2]; } }));
  await initialize('apcalc', 0, { getEventBus: () => ({ subscribe() {}, publish() {} }), getDispatcher: () => dispatcher, getModuleFunction: () => null });
  calc = functions.getGameState();
});

it('names the exit from the number before; a number no exit leads to keeps its step, without one', () => {
  for (const to of ['R1', 'R2', 'R1']) calc.onRegionMove(to);
  expect(gs.getPath().map((e) => [e.sourceRegion, e.destinationRegion, e.exitUsed])).toEqual([['C', 'R1', 'C -> R1'], ['R1', 'R2', 'R1 -> R2'], ['R2', 'R1', null]]);
  expect(sent.at(-1)).toEqual(['user:regionMove', { targetRegion: 'R1', source: 'apcalc' }]);
});

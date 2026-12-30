/**
 * The numbers of `trimPath` and `trimmedBy`: 0 is the visit a path begins with, before every move (⚖ the maintainer 2026-12-29, 8369d4f7);
 * from 1 on they are the moves into the region, as every other caller passes them.
 */
import { expect, it, vi } from 'vitest';
import { GameState } from './state.js';

vi.spyOn(console, 'warn').mockImplementation(() => {});
const ROUTE = ['A', 'Menu', 'A', 'X', 'B'];
function made(loop) {
  const told = [];
  const gs = new GameState({ publish: (name, data) => told.push([name, data]) });
  gs.setStartRegions(['Menu']);
  gs.setLoopModeActive(loop);
  let from = 'Menu';
  for (const to of ROUTE) { gs.updatePath(to, `${from}>${to}`, from); from = to; }
  gs.currentRegion = 'B';
  told.length = 0;
  return { gs, told };
}

// what stays of the five moves; in Loop mode the start is the first visit and the return the second
it.each([
  [false, 'Menu', 1, 2], [false, null, 1, 2], [false, null, undefined, 2], [false, 'Menu', 2, 0], [false, 'A', 1, 1], [false, 'A', 2, 3], [false, 'X', 1, 4], [false, 'X', 2, 5], [false, 'C', 1, 5],
  [true, 'Menu', 1, 0], [true, null, undefined, 0], [true, 'Menu', 2, 2], [true, 'A', 1, 1], [true, 'A', 2, 3], [true, 'X', 1, 4], [true, 'X', 2, 5], [true, 'C', 1, 5],
  [false, 'Menu', 0, 0], [false, 'X', 0, 0], [true, 'Menu', 0, 0], [true, 'X', 0, 0],
])('Loop mode %s, %s number %s: %i moves stay, and `trimmedBy` names the others', (loop, region, n, left) => {
  const { gs, told } = made(loop);
  expect(gs.trimmedBy(region, n)).toEqual([0, 1, 2, 3, 4].slice(left));
  gs.trimPath(region, n);
  expect(gs.getPath().map((e) => e.destinationRegion)).toEqual(ROUTE.slice(0, left));
  expect(gs.getCurrentRegion()).toBe(loop || left === 5 ? 'B' : (ROUTE[left - 1] ?? region));
  const paths = told.filter(([name]) => name === 'gameState:pathUpdated').map(([, d]) => d.cutTo ?? null);
  expect(paths).toEqual(left === 5 ? [] : [!loop && left === 0 ? region : null]);
});

/**
 * `LoopState.exitIsFree`: the only exits a panel's click goes through by itself in Loop mode (⚖ the maintainer 2026-12-27,
 * 688475b1): those whose game says that the move is free (`loopSupport.whyNotWalk`), with the player in that game.
 */
import { it, expect } from 'vitest';
import { LoopState } from './loopState.js';

// n* = nodes of a game with free moves, `far` of them behind a paid way; room = a game's room without any; Menu = no game
const EXITS = { n1: ['n2', 'far', 'room', 'Menu'], room: ['room2', 'n1'], Menu: ['n1'] };
function at(here) {
  const ls = new LoopState();
  ls.gameState = { getCurrentRegion: () => here };
  ls.stateManager = { getStaticData: () => ({ regions: new Map(Object.entries(EXITS).map(([r, to]) => [r, { exits: to.map((t) => ({ name: `to ${t}`, connected_region: t })) }])) }) };
  const nodes = { whyNotWalk: (to) => (to === 'far' ? { code: 'elsewhere' } : null) };
  ls._loopSupportFor = (r) => (r === 'Menu' ? null : r.startsWith('room') ? { manual: true } : nodes);
  return ls;
}

it.each([
  ['n1', 'n1', 'n2', true, 'a free move'],
  ['n2', 'n1', 'n2', true, 'the player at another node of the game'],
  [null, 'n1', 'n2', true, 'the player is nowhere yet'],
  ['n1', 'n1', 'far', false, 'the game has a paid way there'],
  ['n1', 'n1', 'room', false, 'out of the game'],
  ['n1', 'n1', 'Menu', false, 'to where no game plays'],
  ['Menu', 'n1', 'n2', false, 'the player is where no game plays'],
  ['room', 'n1', 'n2', false, 'the player is in another game'],
  ['room', 'room', 'room2', false, 'a room without free moves, the player in it'],
  ['room', 'room', 'n1', false, 'into the game from another'],
  ['Menu', 'Menu', 'n1', false, 'into the game from the start'],
  ['n1', 'n1', 'nowhere', false, 'an exit that is not there'],
])('player in %s, exit %s to %s: %s (%s)', (here, from, to, free) => {
  expect(at(here).exitIsFree(from, `to ${to}`)).toBe(free);
});

it('has a world free moves at all?', () => {
  expect([['Menu', 'room'], ['Menu', 'n1'], []].map((r) => at('n1').hasFreeExits(r))).toEqual([false, true, false]);
});

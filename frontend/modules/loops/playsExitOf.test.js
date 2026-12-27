/**
 * `LoopState.playsExitOf`: which exits a panel's click may go through by itself in Loop mode. The click moves the player out
 * of the room they are in, whichever room the exit is in.
 */
import { it, expect } from 'vitest';
import { LoopState } from './loopState.js';

// none = a room no game plays; free1/free2 = a game whose rooms the gate does not guard; lvl__a/lvl__b = one level's parts
const guarded = (r) => !!r && r !== 'none' && !r.startsWith('free');
function at(here) {
  const ls = new LoopState();
  ls.gameState = { getCurrentRegion: () => here };
  ls.gamePlays = (r) => r !== 'none';
  ls._panelClicksGated = guarded;
  ls.blockNameOf = (r) => r.replace(/__.*/, '');
  return (r) => ls.playsExitOf(r);
}

it.each([
  ['A', 'A', true, 'its own room'],
  ['A', 'C', false, 'a far room'],
  ['lvl__a', 'lvl__b', true, 'another part of the same level'],
  ['none', 'none', false, 'no game plays'],
  ['none', 'A', false, 'the player is where no game plays'],
  ['none', 'free1', false, 'the player is where no game plays, the exit in a room the gate does not guard'],
  ['A', 'none', false, 'the exit is where no game plays'],
  ['free1', 'free2', true, 'rooms the gate does not guard'],
  ['free1', 'A', false, 'into a guarded room from one that is not'],
  ['A', 'free1', false, 'out of a guarded room by one that is not'],
  [null, 'A', true, 'the player is nowhere yet'],
])('player in %s, exit of %s: %s (%s)', (here, exitOf, may) => {
  expect(at(here)(exitOf)).toBe(may);
});

it('an exit into a place the game has a paid way to is not gone through, by the name of the exit', () => {
  const ls = new LoopState();
  ls.gameState = { getCurrentRegion: () => 'free1' };
  ls.gamePlays = () => true;
  ls._panelClicksGated = () => false;
  ls.blockNameOf = (r) => r;
  ls.stateManager = { getStaticData: () => ({ regions: new Map([['free1', { exits: [{ name: 'far', connected_region: 'free2' }, { name: 'near', connected_region: 'free3' }] }]]) }) };
  ls._loopSupportFor = () => ({ whyNotWalk: (to) => (to === 'free2' ? { code: 'elsewhere' } : null) });
  expect([ls.playsExitOf('free1', 'far'), ls.playsExitOf('free1', 'near'), ls.playsExitOf('free1')]).toEqual([false, true, true]);
});

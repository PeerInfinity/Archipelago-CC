/**
 * The calculator's Clear (`gameState:trimPath` without a region): the calculator is back at its start, and so is the player, in Loop
 * mode too, whether or not a new loop began (⚖ the maintainer 2026-12-27, 78d66532).
 */
import { beforeEach, expect, it } from 'vitest';
import { register } from './index.js';
import { createGameStateSingleton } from './singleton.js';

const receivers = {};
let gs;
beforeEach(async () => {
  await register(new Proxy({}, { get: (_t, name) => (...a) => { if (name === 'registerDispatcherReceiver') receivers[a[1]] = a[2]; } }));
  gs = createGameStateSingleton({ publish() {} });
  gs.setLoopModeActive(false);
  gs.reset();
  gs.setStartRegions(['Menu']);
  gs.updatePath('A', '>A', 'Menu');
  gs.setCurrentRegion('A');
});

it.each([[true], [false]])('the player is at the start again, the queue is empty (Loop mode %s)', (loops) => {
  gs.setLoopModeActive(loops);
  const [mana, count] = [gs.currentMana, gs.loopResetCount];
  receivers['gameState:trimPath']({});
  expect([gs.getCurrentRegion(), gs.getPath().length, gs.currentMana, gs.loopResetCount]).toEqual(['Menu', 0, mana, count]);
});

it('a trim at a named room moves nobody in Loop mode', () => {
  gs.updatePath('B', '>B', 'A');
  gs.setLoopModeActive(true);
  gs.setCurrentRegion('B');
  receivers['gameState:trimPath']({ regionName: 'A' });
  expect([gs.getCurrentRegion(), gs.getPath().length]).toEqual(['B', 1]);
});

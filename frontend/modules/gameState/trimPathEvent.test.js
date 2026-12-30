/**
 * The calculator's Clear (`gameState:trimPath` without a region): the calculator is back at its start, and so is the player, in Loop
 * mode too, whether or not a new loop began (⚖ the maintainer 2026-12-27, 78d66532).
 */
import { beforeEach, expect, it } from 'vitest';
import { register } from './index.js';
import { createGameStateSingleton } from './singleton.js';

const receivers = {}, functions = {};
let gs;
beforeEach(async () => {
  await register(new Proxy({}, { get: (_t, name) => (...a) => { if (name === 'registerDispatcherReceiver') receivers[a[1]] = a[2]; if (name === 'registerPublicFunction') functions[a[1]] = a[2]; } }));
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

it('with Loop mode off the whole path goes, also when it has come back to the start (⚖ the maintainer 2026-12-29, bee20100)', () => {
  gs.updatePath('Menu', '>Menu', 'A');
  gs.updatePath('B', '>B', 'Menu');
  gs.setCurrentRegion('B');
  receivers['gameState:trimPath']({});
  expect([gs.getCurrentRegion(), gs.getPath().length]).toEqual(['Menu', 0]);
});

it('in Loop mode it cuts what the question before it has named, and a named room keeps its number', () => {
  const walk = (...moves) => { gs.path = []; gs.regionInstanceCounts.clear(); for (const [from, to] of moves) gs.updatePath(to, `>${to}`, from); };
  gs.setLoopModeActive(true);
  gs.setQueueStartRule({ start: () => 'X' }); // the queue's start is no declared start: the way to the menu has number 1 here too
  walk(['X', 'Menu'], ['Menu', 'B']);
  const left = gs.getPath().length - gs.trimmedBy().length;
  receivers['gameState:trimPath']({});
  expect([left, gs.getPath().length]).toEqual([1, 1]);
  gs.setLoopModeActive(false);
  walk(['Menu', 'A'], ['A', 'Menu'], ['Menu', 'B']);
  receivers['gameState:trimPath']({ regionName: 'Menu' });
  expect(gs.getPath().length).toBe(2);
});

it('a trim at a named room moves nobody in Loop mode', () => {
  gs.updatePath('B', '>B', 'A');
  gs.setLoopModeActive(true);
  gs.setCurrentRegion('B');
  receivers['gameState:trimPath']({ regionName: 'A' });
  expect([gs.getCurrentRegion(), gs.getPath().length]).toEqual(['B', 1]);
});

it('`clearPath` tells which region the player is cut back to only when it is given one: a load and Loops draw as before', () => {
  const told = [];
  gs.eventBus = { publish: (name, data) => { if (name === 'gameState:pathUpdated') told.push([data.path.length, 'cutTo' in data ? data.cutTo : 'none']); } };
  functions.clearPath('Menu');
  functions.clearPath();
  gs.reset();
  expect(told).toEqual([[0, 'Menu'], [0, 'none'], [0, 'none']]);
});

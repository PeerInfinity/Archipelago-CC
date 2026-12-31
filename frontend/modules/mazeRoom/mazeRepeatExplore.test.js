/**
 * "Repeat" on an Explore in a maze whose steps cost mana (`loops/repeatExploreEnds.test.js` has the rule): with everything in reach seen, an
 * Explore takes no step and costs nothing. Real panel, both views, gameState, Loops queue, discovery and dispatcher; "Auto-remove completed" off.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findAll, hiddenIn, withRealDiscovery } from '../loops/realDiscovery.testkit.js';
import { closeRigs, makeRig, plain } from '../nesMaze/loopModeRig.testkit.js';
import { staticDataOf } from './botInMaze.testkit.js';
import { RULES, STATIC } from './mazeWalkForecast.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

/** An Explore of `region` with Repeat ticked, under way. `R.done`: per Explore done, what it paid and found. */
async function explore(rules, staticData, region, { mana, found = false, ...opts } = {}) {
  const R = await makeRig(rules, { start: region, ...opts });
  const known = withRealDiscovery(R.ls, staticData);
  // what the rig's `gameState` leaves out and the queue asks for when it adds an entry
  R.ls.gameState = new Proxy(R.ls.gameState, { get: (t, k) => t[k] ?? (typeof R.gs[k] === 'function' ? R.gs[k].bind(R.gs) : R.gs[k]) });
  R.ls.actionQueueManager.gameStateAPI = R.ls.gameState;
  R.p.fogEnabled = true;
  R.ls.autoRemoveCompleted = false;
  R.ls.autoRestartQueue = false;
  await R.enter(region);
  known.discoverRegion(region); // as the way in does
  if (found) findAll(staticData, region);
  R.ls.setRepeatExplore(region, true);
  R.done = [];
  let paid = 0, count = known.countDiscovered();
  const pay = R.gs.deductMana;
  R.gs.deductMana = function counted(n, ...more) { paid += n; return pay.call(this, n, ...more); };
  R.ls.eventBus.subscribe('loopState:actionCompleted', ({ action }) => {
    if (action.actionName !== 'explore') return;
    R.done.push({ paid, found: known.countDiscovered() - count });
    [paid, count] = [0, known.countDiscovered()];
  });
  R.queue([{ explore: region }], 'bot', mana ? { mana } : {});
  return R;
}
const rows = (R) => R.ls.getActionQueue().length;
const ticked = (R, region) => R.ls.getRepeatExplore(region);
/** Until the queue stands or `limit` rows are there. */
const play = async (R, limit = 30) => { for (let s = 0; s < 120 && R.ls.isProcessing && rows(R) < limit; s += 1) await R.run(1000); };
const nothing = (e) => e.paid === 0 && e.found === 0;
const PLAIN = staticDataOf(plain);

describe.each(['js', 'nes'])('a small room, %s view', (view) => {
  it('goes on while an Explore walks or finds something, and ends with the first that does neither', async () => {
    const R = await explore(plain, PLAIN, 'A', { view });
    await play(R);
    expect(R.done[0].paid).toBeGreaterThan(0);
    expect([R.done.findIndex(nothing), rows(R), hiddenIn(PLAIN, 'A')]).toEqual([R.done.length - 1, R.done.length, []]);
    expect([ticked(R, 'A'), R.ls.getProcessingState()]).toEqual([false, 'completed']);
    if (view === 'nes') expect(!!R.p._nesView).toBe(true);
  });

  it('stopped by Pause in the middle: what it paid before counts, so there is one more', async () => {
    const R = await explore(plain, PLAIN, 'A', { view, found: true });
    await R.run(900);
    const before = R.gs.manaSpends;
    expect([before > 0, R.done.length]).toEqual([true, 0]);
    R.ls.setPaused(true);
    await R.run(3000);
    expect([R.done.length, ticked(R, 'A')]).toEqual([0, true]);
    R.ls.setPaused(false);
    await play(R);
    expect([R.done.length, rows(R), R.done[0].paid > 0, R.done[0].found, nothing(R.done[1])]).toEqual([2, 2, true, 0, true]);
    expect([ticked(R, 'A'), R.ls.getProcessingState()]).toEqual([false, 'completed']);
  });

  it('the mana runs out in the middle: a new loop, and the tick stays', async () => {
    const R = await explore(plain, PLAIN, 'A', { view, mana: 15 });
    for (let s = 0; s < 40 && R.gs.loopResetCount === 0; s += 1) await R.run(250);
    expect([R.gs.loopResetCount, R.done.length, ticked(R, 'A')]).toEqual([1, 0, true]);
  });
});

it('steps that cost nothing: one Explore sees all there is in reach, a second one could see no more', async () => {
  const R = await explore(plain, PLAIN, 'A');
  R.ls.costDataManager.getRegionCost = R.ls.costDataManager.getRegionMoveCost = () => 0;
  const seen = () => R.p._seenInLevel().size, at = [];
  R.ls.eventBus.subscribe('loopState:actionCompleted', () => at.push(seen()));
  await play(R);
  expect([new Set(at).size, ticked(R, 'A'), R.ls.getProcessingState()]).toEqual([1, false, 'completed']);
});

describe('the playthrough maze', () => {
  it.each([['level_42', 'walks'], ['level_57', 'is free'], ['level_68__r3c1', 'is free']])('%s, whose first Explore %s: ends with the first that is free and finds nothing', async (region, first) => {
    const R = await explore(RULES, STATIC, region);
    await play(R);
    expect([R.done[0].paid > 0, R.done[0].found > 0]).toEqual([first === 'walks', true]); // free, but not for nothing: it goes on
    expect([R.done.findIndex(nothing), rows(R), hiddenIn(STATIC, region)]).toEqual([R.done.length - 1, R.done.length, []]);
    expect([ticked(R, region), R.ls.getProcessingState()]).toEqual([false, 'completed']);
  }, 60000);
});

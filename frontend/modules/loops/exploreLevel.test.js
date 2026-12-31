/**
 * One Explore for a level of several regions (⚖ the maintainer 2026-12-30, 8c2c707a): it finds something in any part that the rules let the
 * player reach from where the level was come in by. "Repeat" and "all found" count for the whole level.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import discovery from '../discovery/singleton.js';
import { NO_LEVELS } from './levelBlocks.js';
import { installRafShim, makeWired, uninstallRafShim } from './testHarness.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const KEY = { rule: 'Has', args: { item_name: 'Key' } };
const REGIONS = new Map(Object.entries({
  Menu: [['L__a']], L__a: [['L__b'], ['L__c', KEY], ['X']], L__b: [['L__a']], L__c: [['L__d']], L__d: [], X: [['L__d']],
}).map(([name, exits]) => [name, { name, locations: [{ name: `${name} chest` }], exits: exits.map(([to, access_rule]) => ({ name: `to ${to}`, connected_region: to, access_rule })) }]));
const PARTS = ['L__a', 'L__b', 'L__c', 'L__d'];
const LEVELS = { ...NO_LEVELS, groups: new Map([['L', PARTS]]), keyOf: (r) => (PARTS.includes(r) ? 'L' : r), partsOf: (k) => (k === 'L' ? PARTS : [k]) };

let ls, gs, told;
function wire({ held = {}, levels = LEVELS } = {}) {
  const snapshot = { inventory: held, checkedLocations: [], flags: [], events: [] };
  const w = makeWired({ snapshot, staticData: { regions: REGIONS, locations: new Map(), items: new Map(), groups: {} } });
  [ls, gs, told] = [w.loopState, w.gs, []];
  ls._levels = levels;
  ls._resolveLoopStartRegion = () => 'Menu';
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
  gs.setLoopModeActive(true);
  w.dispatcher.publish = (event, data) => told.push([event, data]);
}
beforeEach(() => { for (const f of ['log', 'warn', 'info']) vi.spyOn(console, f).mockImplementation(() => {}); wire(); });

/** The parts that an Explore of `part`, the queue's last entry behind the moves to `rooms`, can find something in. */
function explored(part, ...rooms) {
  gs.clearPath();
  let from = 'Menu';
  for (const to of rooms) { gs.updatePath(to, `to ${to}`, from); from = to; }
  gs.addCustomAction('explore', { regionName: part });
  const queue = ls.getActionQueue();
  ls.currentActionIndex = queue.length - 1;
  ls.currentAction = queue.at(-1);
  told.length = 0;
  ls._applyActionEffects(ls.currentAction);
  expect(told.map(([event]) => event)).toEqual(['loop:exploreCompleted']);
  return told[0][1].regions;
}

describe('the parts an Explore finds something in', () => {
  it('those in reach by the rules, no further than the level', () => {
    expect(ls.partsInReach('L__a')).toEqual(['L__a', 'L__b']);
    wire({ held: { Key: 1 } });
    expect(ls.partsInReach('L__a')).toEqual(['L__a', 'L__b', 'L__c', 'L__d']);
    expect(ls.partsInReach('L__c')).toEqual(['L__c', 'L__d']);
    expect(ls.partsInReach('X')).toEqual(['X']);
  });
  it('without levels, or in a place whose parts have pools of their own: the region alone', () => {
    wire({ levels: NO_LEVELS });
    expect(ls.partsInReach('L__a')).toEqual(['L__a']);
    wire({ levels: { ...LEVELS, hasSubregions: () => true } });
    expect(ls.partsInReach('L__a')).toEqual(['L__a']);
  });
  it.each([['no block of its own', NO_LEVELS], ['a block of its own', { ...LEVELS, groups: new Map([['L', ['L__a']]]), keyOf: (r) => (r === 'L__a' ? 'L' : r), partsOf: (k) => (k === 'L' ? ['L__a'] : [k]) }]])('a level of one part, %s: that part, and its moves stay in the queue', (_what, levels) => {
    wire({ levels });
    expect(ls.partsInReach('L__a')).toEqual(['L__a']);
    expect(explored('L__a', 'L__a')).toEqual(['L__a']);
    expect(explored('L__a', 'L__a', 'X')).toEqual(['L__a']);
    expect(gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion)).toEqual(['L__a', 'X']);
    ls.setRepeatExplore('L__a', true);
    expect(['L__a', 'X'].map((r) => ls.getRepeatExplore(r))).toEqual([true, false]);
  });
  it('from where the level is come in by, whatever part the entry names', () => {
    expect(explored('L__b', 'L__a')).toEqual(['L__b', 'L__a']);
    expect(explored('L__a', 'L__a')).toEqual(['L__a', 'L__b']);
    wire({ held: { Key: 1 } });
    expect(new Set(explored('L__d', 'L__a'))).toEqual(new Set(PARTS));
    expect(explored('L__d', 'L__a', 'X', 'L__d')).toEqual(['L__d']);
    expect(explored('X', 'L__a', 'X')).toEqual(['X']);
  });
});

describe('for the whole level', () => {
  it('Repeat', () => {
    ls.setRepeatExplore('L__a', true);
    expect(['L__a', 'L__d', 'L', 'X'].map((r) => ls.getRepeatExplore(r))).toEqual([true, true, true, false]);
  });
  it('all is found only when every part has nothing hidden', () => {
    const spies = [vi.spyOn(discovery, 'isLocationDiscovered').mockImplementation((n) => n !== hidden), vi.spyOn(discovery, 'isExitDiscovered').mockReturnValue(true)];
    let hidden = 'L__d chest';
    expect(['L__a', 'X'].map((r) => ls._isRegionFullyExplored(r))).toEqual([false, true]);
    hidden = null;
    expect(ls._isRegionFullyExplored('L__a')).toBe(true);
    spies.forEach((s) => s.mockRestore());
  });
});

describe('"Auto-remove completed" on, and a part out of reach hides something', () => {
  let hidden;
  /** The queue: in by the part a, then `rows` (a part to explore in, or a check); Repeat is on, and the entry `at` is done. What Repeat says then, and the Explores in the queue. */
  function done(rows, at, { levels = LEVELS, held = {}, auto = true } = {}) {
    wire({ held, levels });
    vi.spyOn(discovery, 'isLocationDiscovered').mockImplementation((n) => !hidden.includes(n));
    vi.spyOn(discovery, 'isExitDiscovered').mockReturnValue(true);
    gs.clearPath();
    gs.updatePath('L__a', 'to L__a', 'Menu');
    for (const part of rows) gs.addCustomAction('explore', { regionName: part });
    ls.autoRemoveCompleted = auto;
    ls.setRepeatExplore('L__a', true);
    ls.currentActionIndex = at;
    ls.currentAction = ls.getActionQueue()[at];
    ls.isProcessing = true;
    gs.deductMana(1); // it cost something: a free one that finds nothing ends Repeat by itself (repeatExploreEnds.test.js)
    ls._completeCurrentAction();
    return [ls.getRepeatExplore('L__a'), explores()];
  }
  const explores = () => ls.getActionQueue().filter((a) => a.actionName === 'explore').length;
  beforeEach(() => { hidden = ['L__d chest']; });

  it('Repeat ends when no part in reach hides anything, and goes on while one does', () => {
    expect(done(['L__a'], 1)).toEqual([false, 1]);
    hidden.push('L__b chest');
    expect(done(['L__a'], 1)).toEqual([true, 2]);
  });
  it('with the part in reach an Explore finds something there again, and Repeat goes on', () => {
    expect(done(['L__a'], 1, { held: { Key: 1 } })).toEqual([true, 2]);
    expect(told.at(-1)[1].regions).toContain('L__d');
  });
  it('off, and in a room of its own: as ever', () => {
    expect(done(['L__a'], 1, { auto: false })).toEqual([true, 2]);
    hidden = [];
    const alone = { ...LEVELS, groups: new Map([['L', ['L__a']]]), keyOf: (r) => (r === 'L__a' ? 'L' : r), partsOf: (k) => (k === 'L' ? ['L__a'] : [k]) };
    expect(done(['L__a'], 1, { levels: alone })).toEqual([true, 2]);
  });
  it('a place whose parts have pools of their own: what another part hides does not count, though it is in reach', () => {
    const levels = { ...LEVELS, hasSubregions: () => true };
    hidden = ['L__b chest'];
    expect(done(['L__a'], 1, { levels })).toEqual([false, 1]);
    hidden = ['L__a chest'];
    expect(done(['L__a'], 1, { levels })).toEqual([true, 2]);
  });
  it('an Explore that is done is taken out of the queue; one still to come stays, for the way can open before it', () => {
    done(['L__a', 'L__a', 'L__a'], 1);
    expect([explores(), ls.currentActionIndex]).toEqual([3, 2]);
    ls.removeCompletedActions();
    expect([explores(), ls.currentActionIndex]).toEqual([2, 1]);
    hidden = [];
    ls.isProcessing = false;
    ls.removeCompletedActions();
    expect(explores()).toBe(0);
  });
});

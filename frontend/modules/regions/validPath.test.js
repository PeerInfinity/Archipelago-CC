/**
 * WHATEVER MOVES THE PLAYER LEAVES A VALID PATH (⚖ the maintainer 2026-12-30), with Loop mode off: each step of the path is an exit
 * of the region before it, and the player stands in the path's last region. The clicks that move by a way, over four committed
 * worlds, with the app's own state, search, path and move handler; stubbed: the page.
 *
 * A game that counts as "both ways" lets its player go back through a one-way exit: there an added way back, known by the exit's
 * name, is a step too (⚖ the maintainer 2026-12-30). Everywhere else only a real exit is.
 *
 * Mutants (each red): a click on an exit from elsewhere without the walk; the walk's answer not looked at; an empty path extended by
 * one move without an exit; the first region of the file taken for the start; no line, or the player moved, when there is no way.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

for (const m of ['log', 'info', 'warn', 'debug', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
const w = vi.hoisted(() => ({ proxy: {}, dispatcher: null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: w.proxy, getLastRawJsonData: () => null }));
vi.mock('./index.js', () => ({ get moduleDispatcher() { return w.dispatcher; }, getModuleEventBus: () => null }));

const { StateManager } = await import('../stateManager/stateManager.js');
const { StateManagerProxy } = await import('../stateManager/stateManagerProxy.js');
const { evaluateRule } = await import('../shared/ruleEngine.js');
const { createSnapshotInterface } = await import('../shared/snapshotInterface.js');
const { PathFinder } = await import('../shared/pathfinder.js');
const gameStateModule = await import('../gameState/index.js');
const { createGameStateSingleton } = await import('../gameState/singleton.js');
const { addToPath, overwritePath, primaryStartRegion } = await import('../regionView/regionActions.js');
const { goThroughExit, noWayText } = await import('./goThroughExit.js');

const gs = createGameStateSingleton({ publish() {}, subscribe: () => () => {}, getStickyRecord: () => null });
let receive;
await gameStateModule.register(new Proxy({}, { get: (_t, n) => (...a) => { if (n === 'registerDispatcherReceiver' && a[1] === 'user:regionMove') receive = a[2]; } }));
w.dispatcher = { publish: (_name, data) => receive(data, {}) };
const handles = () => ({ gameState: gs, stateManager: w.proxy, dispatcher: w.dispatcher, pathFinder: new PathFinder(w.proxy) });

const quiet = new Proxy({}, { get: () => () => {} });
function open(file) {
  const doc = JSON.parse(readFileSync(new URL(`../../presets/${file}`, import.meta.url)));
  const sm = new StateManager(evaluateRule, quiet);
  sm.loadFromJSON(doc, '1');
  const staticData = sm.getStaticGameData();
  const snapshot = sm.getSnapshot();
  const bothWays = StateManagerProxy.prototype.getEffectiveBidirectionalSetting.call({ staticDataCache: staticData });
  const use = () => Object.assign(w.proxy, { getStaticData: () => staticData, getLatestStateSnapshot: () => snapshot, getEffectiveBidirectionalSetting: () => bothWays });
  use();
  const finder = new PathFinder(w.proxy);
  const open = finder.buildAccessibilityMap(staticData, snapshot, createSnapshotInterface(snapshot, staticData));
  const inReach = [...staticData.regions.keys()].filter((r) => finder.isRegionReachable(r, snapshot));
  const exits = (r) => staticData.regions.get(r)?.exits ?? [];
  const openExits = inReach.flatMap((region) => exits(region).filter((e) => open.get(region).some((c) => c.exitName === e.name && c.region === e.connected_region))
    .map((e) => ({ name: e.name, region, connected_region: e.connected_region })));
  return { use, staticData, exits, inReach, openExits, bothWays: bothWays.assumeBidirectional, start: primaryStartRegion(handles()),
    outOfReach: [...staticData.regions.keys()].find((r) => !inReach.includes(r)) };
}

/** What is wrong with the path, and how many of its steps are added ways back. */
function look(world) {
  const wrong = [];
  let added = 0;
  let at = null;
  const steps = gs.getPath().filter((e) => e.type === 'regionMove');
  for (const { sourceRegion: from, destinationRegion: to, exitUsed } of steps) {
    if (at !== null && from !== at) wrong.push(`a gap: ${at} | ${from}`);
    if (!world.exits(from).some((e) => e.name === exitUsed && e.connected_region === to)) {
      const back = world.bothWays && !world.exits(from).some((e) => e.connected_region === to) && world.exits(to).some((e) => e.name === exitUsed && e.connected_region === from);
      if (back) added += 1;
      else wrong.push(`no exit: ${from} > ${to} by ${exitUsed}`);
    }
    at = to;
  }
  if (at !== null && at !== gs.getCurrentRegion()) wrong.push(`the path ends in ${at}, the player is in ${gs.getCurrentRegion()}`);
  return { wrong, added, steps };
}
const standIn = (region) => { gs.path = []; gs.regionInstanceCounts.clear(); gs.currentRegion = region; };
/** At most `n` of `list`, spread over all of it. */
const some = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]));

const DEFAULT = (game) => `${game}/AP_14089154938208861744/AP_14089154938208861744_rules.json`;
describe.each([['the maze', 'seedling_playthrough_maze/AP_1/AP_1_rules.json', false], ['kdl3', DEFAULT('kdl3'), true], ['ladx', DEFAULT('ladx'), true], ['A Link to the Past', DEFAULT('alttp'), true]])('%s', (name, file, bothWays) => {
  const world = open(file);
  beforeAll(() => { world.use(); gs.setStartRegions(world.staticData.startRegions); });

  it('its start is the one the rules declare, and it counts as "both ways" or not', () => {
    expect([world.start, world.bothWays]).toEqual([(world.staticData.startRegions.default ?? world.staticData.startRegions)[0], bothWays]);
  });

  it('a click on an exit of any region: the walk there and the step through, or nobody moves and the panel says so', () => {
    const seen = { walked: 0, none: 0, added: 0 };
    for (const here of some(world.inReach, 9)) {
      for (const exit of some(world.openExits, 25)) {
        standIn(here);
        const r = goThroughExit(exit, { source: 'test', uid: 1 });
        const { wrong, added, steps } = look(world);
        const label = `from ${here}: ${exit.name} of ${exit.region}`;
        expect(wrong, label).toEqual([]);
        if (r.ok) {
          seen.walked += 1;
          expect([steps[0].sourceRegion, steps.at(-1).sourceRegion, steps.at(-1).exitUsed, gs.getCurrentRegion()], label).toEqual([here, exit.region, exit.name, exit.connected_region]);
        } else {
          seen.none += 1;
          expect([r.text, steps, gs.getCurrentRegion()], label).toEqual([noWayText(here, exit.region), [], here]);
        }
        seen.added += added;
      }
    }
    expect(seen.walked).toBeGreaterThan(0);
    expect(seen.none > 0).toBe(!bothWays);
    if (!bothWays) expect(seen.added).toBe(0);
  });

  it('one click after another: the path goes on from its end, and stays valid', () => {
    standIn(world.start);
    for (const exit of some(world.openExits, 30)) {
      const before = JSON.stringify(gs.getPath());
      const r = goThroughExit(exit, { source: 'test', uid: 1 });
      expect(look(world).wrong, exit.name).toEqual([]);
      if (!r.ok) expect(JSON.stringify(gs.getPath())).toBe(before);
    }
    expect(gs.getPath().length).toBeGreaterThan(1);
  });

  it('a map click with an empty path: a way from where the player is, or nobody moves; out of reach too', () => {
    for (const here of some(world.inReach, 6)) {
      for (const target of [...some(world.inReach, 15), world.outOfReach]) {
        standIn(here);
        const r = addToPath(handles(), target, { source: 'test' });
        expect(look(world).wrong, `${here} > ${target}`).toEqual([]);
        expect(gs.getCurrentRegion(), `${here} > ${target}`).toBe(r.ok ? target : here);
        if (target === world.outOfReach) expect(r).toEqual({ ok: false, reason: 'no-path', from: here });
      }
    }
  });

  it('the player is NOT where the path ends (a teleport, Loop mode off with a queue half done): the path goes on from its end, and the player comes along', () => {
    const seen = { there: 0, walked: 0, none: 0 };
    for (const exit of some(world.openExits.filter((e) => e.region !== world.start), 12)) {
      for (const away of some(world.inReach.filter((r) => r !== exit.region), 2)) {
        for (const end of [exit.region, ...some(world.inReach.filter((r) => r !== exit.region && r !== world.start), 12)]) {
          standIn(world.start);
          expect(addToPath(handles(), end, { source: 'test' }).ok, end).toBe(true);
          gs.setCurrentRegion(away);
          const before = JSON.stringify(gs.getPath());
          const r = goThroughExit(exit, { source: 'test', uid: 1 });
          const label = `the path ends in ${end}, the player is in ${away}: ${exit.name} of ${exit.region}`;
          if (!r.ok) {
            seen.none += 1;
            expect([r.text, JSON.stringify(gs.getPath()), gs.getCurrentRegion()], label).toEqual([noWayText(end, exit.region), before, away]);
            continue;
          }
          seen[end === exit.region ? 'there' : 'walked'] += 1;
          expect([look(world).wrong, gs.getCurrentRegion()], label).toEqual([[], exit.connected_region]);
        }
      }
    }
    expect([seen.there > 0, seen.walked > 0, seen.none > 0]).toEqual([true, true, !bothWays]);
  });

  it('a step of the walk that another module swallows: the later steps still come, and the path stays valid', () => {
    const dispatcher = w.dispatcher;
    try {
      const way = world.openExits.find((e) => { standIn(world.start); return goThroughExit(e, { source: 'test' }).ok && gs.getPath().length > 3; });
      const all = gs.getPath().length;
      for (let lost = 0; lost < all; lost += 1) {
        standIn(world.start);
        let n = 0;
        w.dispatcher = { publish: (_name, data) => { if (n++ !== lost) receive(data, {}); } };
        goThroughExit(way, { source: 'test' });
        expect(n, `step ${lost} lost`).toBe(all);
        expect(look(world).wrong, `step ${lost} lost`).toEqual([]);
        expect(gs.getCurrentRegion(), `step ${lost} lost`).toBe(lost === all - 1 ? way.region : way.connected_region);
      }
    } finally { w.dispatcher = dispatcher; }
  });

  it('"from the start": every region in reach has a way, and it begins at the declared start', () => {
    for (const target of some(world.inReach.filter((r) => r !== world.start), 40)) {
      standIn(world.inReach.at(-1));
      expect(overwritePath(handles(), target, { source: 'test' }).ok, target).toBe(true);
      const { wrong, steps } = look(world);
      expect([wrong, steps[0].sourceRegion, gs.getCurrentRegion()], target).toEqual([[], world.start, target]);
    }
  });
});

it('Loop mode on: an exit that is free is gone through as it is, no walk is written', () => {
  const sent = [];
  const dispatcher = w.dispatcher;
  w.dispatcher = { publish: (_name, data) => sent.push([data.sourceRegion, data.targetRegion, data.exitName]) };
  standIn('Here');
  gs.setLoopModeActive(true);
  const exit = { name: 'gate', region: 'There', connected_region: 'Next' };
  goThroughExit(exit, { source: 'test' });
  goThroughExit(exit, { source: 'test', freeFrom: 'There' });
  gs.setLoopModeActive(false);
  w.dispatcher = dispatcher;
  expect([sent, gs.getPath()]).toEqual([[['Here', 'Next', 'gate'], ['There', 'Next', 'gate']], []]);
});

it.each([false, true])('the move handler reads a move that says `updatePath: true` like one that says nothing (Loop mode %s)', (loopMode) => {
  const after = [{}, { updatePath: true }].map((said) => {
    standIn('There');
    gs.setLoopModeActive(loopMode);
    receive({ sourceRegion: 'There', sourceUID: 1, targetRegion: 'Next', exitName: 'gate', source: 'regionBlockBuilder', ...said }, {});
    const seen = { path: gs.getPath().map((e) => ({ ...e })), at: gs.getCurrentRegion() };
    gs.setLoopModeActive(false);
    return seen;
  });
  expect(after[1]).toEqual(after[0]);
  expect([after[0].path.length, after[0].at]).toEqual([loopMode ? 0 : 1, 'Next']);
});

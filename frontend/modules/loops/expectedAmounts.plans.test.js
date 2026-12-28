/**
 * What Loops expects at the start of a block, held against a real run of the same plan: random plans with the real LoopState,
 * GameState, store and meter; the games are stand-ins with invented numbers. The rows of the queue and the list of saved
 * queues use the same sum (⚖ the maintainer 2026-12-26, eb0b63e9; 2026-12-27, 8ce0e1c5).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { analyzeFittingQueue } from '../loopStats/fittingAnalysis.js';
import { placeEntries, statsRows } from '../loopStats/statsRows.js';
import { GameState } from '../gameState/state.js';
import { LoopState } from './loopState.js';
import { _testOnly_clearAll, saveQueue, getSavedQueues } from './savedQueueStore.js';
import { installRafShim, makeStubStateManager, makeTicker, uninstallRafShim } from './testHarness.js';
import { shortOf } from './expectedAmounts.js';

/** `keeps` begins a loop with some items, `fresh` with none (as Idle Loops does). */
const SUB = { A: 'keeps', B: 'keeps', C: 'fresh', D: 'fresh' }; // N, Menu: no game of their own
const REGIONS = ['A', 'B', 'C', 'D', 'N'];
function world() {
  const subs = {}, bus = { publish: (e, d) => { for (const h of [...(subs[e] ?? [])]) h(d); }, subscribe: (e, h) => { (subs[e] ??= []).push(h); return () => {}; } };
  const gs = new GameState(bus), ls = new LoopState();
  const bags = { keeps: {}, fresh: {} };
  const W = { gs, ls, bus, bags, seen: [], ended: [], loops: 0, start: {} };
  const move = (d) => { const old = gs.getCurrentRegion(); gs.currentRegion = d.targetRegion; bus.publish('gameState:regionChanged', { ...d, oldRegion: old, newRegion: d.targetRegion }); };
  W.move = move;
  const statics = { regions: new Map(['Menu', ...REGIONS].map((r) => [r, { exits: REGIONS.filter((x) => x !== r).map((x) => ({ name: `to ${x}`, connected_region: x })), locations: [] }])) };
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager({}, statics), dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') move(d); }, publishToNextModule: () => {} },
    gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.maxMana,
      refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath() } });
  gs.setStartRegions(['Menu']); gs.setCurrentRegion('Menu'); gs.isLoopModeActive = true;
  ls._cachedRulesData = { seed: 'try', regions: { 1: {} } };
  vi.spyOn(ls, 'getRegionXP').mockReturnValue({ level: 0, xp: 0 });
  ls.instantMode = true; ls.autoRestartQueue = false;
  bus.subscribe('gameState:loopReset', () => { W.loops++; bags.keeps = { ...W.start }; bags.fresh = {}; });
  substrateRegistry.clear();
  for (const id of ['keeps', 'fresh']) substrateRegistry.register({ id, label: id, panelComponentType: `${id}P`, loadRegionEvent: `${id}:load`,
    loopSupport: { queueActions: ['regionMove'], manual: true, record: true, playback: true }, takeLastRecording: () => null,
    getPlaybackController: () => ({ replayActions: (actions, { departureExitId, onStepMissed }) => {
      W.seen.push({ mana: gs.currentMana, bags: structuredClone(bags), region: gs.getCurrentRegion() });
      const loops = W.loops; let missed = false;
      for (const { params: s } of actions) {
        if (s.mana) { if (s.mana < 0) gs.deductMana(-s.mana); else gs.gainMana(s.mana); if (W.loops !== loops) { W.ended.push('mana'); return; } continue; }
        const owner = s.to ?? id;
        if ((bags[owner][s.item] ?? 0) + s.n < 0) { missed = true; onStepMissed(); continue; }
        bags[owner][s.item] = (bags[owner][s.item] ?? 0) + s.n;
        if (s.to) bus.publish('crossSubstrate:itemGranted', { to: s.to, itemType: s.item, count: s.n });
        else bus.publish('substrate:itemsChanged', { substrateId: id, changes: { [s.item]: { net: s.n, lowest: Math.min(0, s.n) } } });
      }
      W.ended.push(missed ? 'item' : 'end');
      move({ sourceRegion: gs.getCurrentRegion(), targetRegion: departureExitId.slice(3), exitName: departureExitId, fromLoop: true });
    } }) });
  for (const f of ['getRegionInfo', 'getWarehouse', 'getResolvedStartRegion']) centralRegistry.publicFunctions.get('procgenPlayer')?.delete(f);
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (SUB[r] ? { substrate: SUB[r], manaEnabled: true } : null));
  centralRegistry.registerPublicFunction('procgenPlayer', 'getResolvedStartRegion', () => 'Menu');
  W.play = (mana) => { W.seen = []; W.ended = []; gs.defaultMaxMana = mana; gs._itemCount = 0; gs.maxMana = mana; ls.isPaused = false; ls.restartFromStart(); W.loops = 0;
    const tick = makeTicker(); for (let i = 0; i < 400 && ls.isProcessing && W.loops === 0; i++) tick(ls); };
  return W;
}
let rnd; const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (l) => l[int(0, l.length - 1)];
const steps = (own) => Array.from({ length: int(1, 5) }, () => { const r = rnd();
  return { actionType: 'x', actionId: 's', loops: 1, params: r < 0.55 ? { mana: r < 0.45 ? -int(1, 40) : int(1, 30) } : r < 0.9 ? { item: pick(['p', 'q']), n: pick([-2, -1, 1, 1, 2]) } : { item: 'p', n: 1, to: own === 'keeps' ? 'fresh' : 'keeps' } }; });
beforeEach(() => { installRafShim(); _testOnly_clearAll(); for (const m of ['log', 'info', 'warn']) vi.spyOn(console, m).mockImplementation(() => {}); });
afterEach(() => { uninstallRafShim(); vi.restoreAllMocks(); substrateRegistry.clear(); });

/** The run with rooms played by hand: a reason for an item is never given to a queue whose items were there. */
function judge(W, { mana, mine, said, n, where }) {
  const { ls, gs } = W;
  W.seen = []; W.ended = []; gs.defaultMaxMana = mana; gs.maxMana = mana; ls.isPaused = false; ls.restartFromStart(); W.loops = 0;
  const tick = makeTicker(); let at = -1;
  for (let i = 0; i < 400 && W.loops === 0; i++) {
    const v = ls._manualActionEntered ? mine.find((m) => m.actions.some((a) => a.index === ls.currentActionIndex)) : null;
    if (v && W.byHand.has(v.key) && ls.currentActionIndex !== at) { // by hand: some items for both games, and out as planned
      at = ls.currentActionIndex; W.ended.push('hand');
      for (const to of ['keeps', 'fresh']) for (const k of ['p', 'q']) {
        const c = int(0, 3);
        if (!c) continue;
        W.bags[to][k] = (W.bags[to][k] ?? 0) + c;
        W.bus.publish('crossSubstrate:itemGranted', { to, itemType: k, count: c });
      }
      const m = v.actions.at(-1).pathEntry;
      W.move({ sourceRegion: m.sourceRegion, targetRegion: m.destinationRegion, exitName: m.exitUsed });
      continue;
    }
    if (!ls.isProcessing) break;
    tick(ls);
  }
  W.ended.forEach((e, i) => {
    const before = W.ended.slice(0, i);
    if (e === 'hand' || !before.includes('hand') || before.some((x) => x !== 'end' && x !== 'hand')) return;
    n.afterHand++;
    if (said[i].some((x) => x.key !== null) && e === 'end') n.wrong.push(['by hand', where, i, said[i]]);
  });
}

const kept = (W) => { for (const [substrateId, bag] of [['keeps', W.start], ['fresh', {}]]) W.bus.publish('substrate:itemsChanged', { substrateId, kept: bag }); };

it('random plans: the amounts are those of a real run, the reasons are what happens, and the rows go on from the same sum', () => {
  const n = { plans: 0, blocks: 0, shortOfMana: 0, shortOfItems: 0, ends: 0, afterHand: 0, savedRows: 0, wrong: [] };
  for (let seed = 1; seed <= 600; seed++) {
    rnd = seeded(seed); _testOnly_clearAll();
    const W = world(), { ls, gs } = W; const hash = ls._rulesHash();
    let from = 'Menu'; const path = [];
    for (let i = int(3, 9); i--;) { const to = pick(REGIONS.filter((r) => r !== from)); gs.updatePath(to, `to ${to}`, from); path.push([from, to]); from = to; }
    for (const v of ls.taggedBlocks()) {
      ls.setBlockMode(v.name, v.instance, 'playback'); ls.setBlockInstant(v.name, v.instance, true);
      const move = v.actions.at(-1)?.pathEntry;
      if (!SUB[v.name] || !move) continue;
      const id = saveQueue(hash, { regionName: v.name, substrate: SUB[v.name], arrivalExitId: v.arrivalKey, ordinal: v.ordinal, leftBy: move.exitUsed, departureExitId: move.exitUsed, actions: [{ actionType: 'x', actionId: `id${v.key}`, loops: 1, params: { mana: -1 } }, ...steps(SUB[v.name])] }).entry.recordedAt;
      ls.setBlockPick(v.name, v.instance, id);
    }
    W.start = { p: 30, q: 30 }; W.play(1e6); // the numbers come from this run
    const measured = getSavedQueues(hash, 'A', 'keeps');
    const visits = ls.taggedBlocks(), mine = visits.filter((v) => SUB[v.name] && v.actions.length);
    const played = mine.map((v) => ls.savedQueuesOf(v.name, v.instance, v).played);
    if (played.some((q) => !q?.annotations?.mana)) continue; // a step was missed in the first run: no true numbers
    n.plans++;
    const mana = int(20, 260); W.start = { p: int(0, 3), q: int(0, 3) };
    gs.maxMana = mana; ls.restartFromStart({ autoStart: false });
    kept(W);
    const look = () => {
      const analysis = analyzeFittingQueue(ls.getActionQueue(), ls, gs), exp = mine.map((v) => ls.expectedAtBlock(v, analysis));
      return { analysis, exp, said: played.map((q, i) => shortOf(q, exp[i])) };
    };
    const { analysis, exp, said } = look();
    if (Math.abs(analysis.startingMana - analysis.totalCost - analysis.finalMana) > 1e-6) n.wrong.push(['total', seed]);
    const rows = statsRows(placeEntries(analysis, ls.getActionQueue(), ls), null, ls, { blockName: (r) => r, exitText: (_r, e) => e.to }).filter((r) => r.kind === 'saved' || r.kind === 'entry'); // Loop Stats: they add up, and each goes on from the last
    let left = analysis.startingMana;
    for (const { cost, left: after } of rows.map((r) => (r.kind === 'saved' ? r : { cost: r.entry.finalCost, left: r.entry.manaAfterAction }))) if (Math.abs((left -= cost) - after) > 1e-6) n.wrong.push(['rows', seed]);
    if (Math.abs(left - analysis.finalMana) > 1e-6) n.wrong.push(['rows, end', seed]);
    const red = rows.filter((r) => r.kind === 'saved').map((r) => r.needs !== null), want = said.map((why) => why.some((x) => x.key === null)); // red where the list of saved queues says it
    if (red.join() !== want.join()) n.wrong.push(['red', seed, red, want]);
    n.savedRows += rows.filter((r) => r.kind === 'saved').length;
    W.byHand = new Set(mine.filter(() => rnd() < 0.2).map((v) => v.key));
    for (const v of mine) if (W.byHand.has(v.key)) ls.setBlockMode(v.name, v.instance, 'manual');
    judge(W, { mana, mine, said: look().said, n, where: [seed, path.join(' ')] });
    for (const v of mine) ls.setBlockMode(v.name, v.instance, 'playback');
    W.play(mana);
    W.seen.forEach((s, i) => {
      if (W.ended.slice(0, i).some((e) => e !== 'end')) return; // behind a queue that did not finish nothing is true any more
      n.blocks++;
      const id = SUB[mine[i].name], held = (k) => s.bags[id][k] ?? 0;
      const same = Math.abs(s.mana - exp[i].mana) < 1e-6 && ['p', 'q'].every((k) => exp[i].itemCount(`${id}/${k}`) === held(k));
      const says = said[i].length === 0 ? 'end' : said[i][0].key === null ? 'mana' : 'item';
      if (says === 'mana') n.shortOfMana++; else if (says === 'item') n.shortOfItems++;
      if (!same || says !== W.ended[i]) n.wrong.push([seed, i, s.mana, exp[i].mana, s.bags, says, W.ended[i], path.join(' ')]);
    });
    if (W.loops === 0 && W.ended.every((e) => e === 'end')) {
      n.ends++;
      if (Math.abs(gs.currentMana - analysis.finalMana) > 1e-6) n.wrong.push(['final', seed, gs.currentMana, analysis.finalMana, path.join(' ')]);
    }
  }
  expect(n.wrong.slice(0, 3)).toEqual([]);
  for (const [what, least] of Object.entries({ plans: 200, blocks: 500, shortOfMana: 50, shortOfItems: 30, ends: 30, afterHand: 50, savedRows: 500 })) expect([what, n[what] >= least]).toEqual([what, true]);
});

describe('what the list is given', () => {
  let ls, gs;
  const go = (...way) => way.slice(1).forEach((to, i) => gs.updatePath(to, `to ${to}`, way[i]));
  const at = (name) => ls.taggedBlocks().find((v) => v.name === name);
  beforeEach(() => { ({ ls, gs } = world()); go('Menu', 'A', 'N', 'B'); });

  it('"less than": when an Explore without a price comes before the block, also before one that no row follows', () => {
    const rows = [{ index: 0, manaBeforeAction: 100, costLeftOut: false }, { index: 1, manaBeforeAction: 90, costLeftOut: true }];
    const less = (name, costLeftOut) => { const e = ls.expectedAtBlock(at(name), { entries: rows, finalMana: 70, costLeftOut }); return [e.mana, e.less]; };
    expect([less('Menu', true), less('A', false), less('N', true), less('N', false)]).toEqual([[100, false], [90, true], [70, true], [70, false]]);
  });

  it('the mana is no reason while the loop goes on without any', () => {
    const ends = () => ls.expectedAtBlock(at('A'), { entries: [], finalMana: 1, costLeftOut: false }).manaEnds;
    expect(ends()).toBe(true);
    gs.noManaDepletionReset = true;
    expect(ends()).toBe(false);
  });

  it('another plan: another entry, mode or picked queue; not what the queue has done meanwhile', () => {
    const texts = [ls.planText()], next = (change) => { change(); texts.push(ls.planText()); };
    next(() => ls.setBlockMode('A', 1, 'manual'));
    next(() => ls.blockPicks.set(at('A').key, 7));
    next(() => go('B', 'A'));
    expect(new Set(texts).size).toBe(4);
    gs.getPath()[0].completed = true;
    ls.currentActionIndex = 1;
    expect(ls.planText()).toBe(texts.at(-1));
  });

  it('a loop is under way while the queue plays or waits for the player, but not before its walks have their prices', () => {
    const runs = () => ls.isLoopRunning();
    expect(runs()).toBe(false);
    ls.isProcessing = true;
    expect(runs()).toBe(true);
    ls.isProcessing = false; ls._manualActionEntered = true;
    expect(runs()).toBe(true);
    ls._walkPrices._waiting.set('queue', {});
    expect(runs()).toBe(false);
  });
});

/**
 * The Loops save: one per world, and the save every minute (⚖ the maintainer 2026-12-29, 8e43eb30: "keep Load Game and
 * protect the old save"). A real LoopState and GameState over a bus that delivers; `page()` is one page of the browser,
 * the storage stays between two of them.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEPT_WORLDS, SAVE_PREFIX, savedGameOf, writeSave } from './loopSaves.js';
import { LoopState } from './loopState.js';
import { GameState } from '../gameState/state.js';
import { installRafShim, makeStubStateManager, uninstallRafShim } from './testHarness.js';

const MINUTE = 60000;
const WORLD_1 = { seed_name: 'one', regions: { 1: { Menu: {}, Cave: {} } } };
const pages = [];

function makeBus() {
  const subs = new Map();
  return {
    subscribe: (name, cb) => { subs.set(name, [...(subs.get(name) ?? []), cb]); return () => {}; },
    publish: (name, data) => { for (const cb of subs.get(name) ?? []) cb(data); },
  };
}

/** A page with `rules` loaded, as the app does it: the rules are told, gameState is reset, then Loops. */
function page(rules = WORLD_1, player = '1') {
  const bus = makeBus();
  const gs = new GameState(bus);
  gs.setStartRegions(['Menu']);
  const ls = new LoopState();
  ls.setDependencies({
    eventBus: bus, stateManager: makeStubStateManager(), dispatcher: { publish: () => {}, publishToNextModule: () => {} },
    gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), clearPath: () => gs.clearPath() },
  });
  ls._gameStateInstance = gs;
  ls.initialize();
  const told = (r = rules, p = player) => bus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: r, selectedPlayerInfo: { playerId: p } });
  const reset = () => { gs.reset(); ls.resetForNewRules(); };
  const load = (r, p) => { told(r, p); reset(); };
  const xp = (region = 'Cave') => gs.regionXP.get(region)?.xp ?? 0;
  load();
  const made = { bus, gs, ls, told, reset, load, xp, close: () => ls.dispose() };
  pages.push(made);
  return made;
}

beforeAll(installRafShim);
afterAll(uninstallRafShim);
beforeEach(() => {
  vi.useFakeTimers();
  const store = Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
  vi.stubGlobal('localStorage', store);
});
afterEach(() => {
  for (const p of pages.splice(0)) p.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const WORLD_2 = { seed_name: 'two', regions: { 1: { Menu: {}, Cave: {} } } };
const saves = () => Object.keys(localStorage).filter((k) => k.startsWith(SAVE_PREFIX));
const minute = () => vi.advanceTimersByTime(MINUTE);
const numbers = (p) => [p.xp(), p.gs.getCurrentMana()];
/** 30 XP and 60 of 100 mana. */
const play = (p) => { p.ls.addRegionXP('Cave', 30); p.gs.deductMana(40); };
const saved = (...world) => { const p = page(...world); play(p); p.ls.saveToStorage(); p.close(); };

describe('the save every minute', () => {
  it('after a reload with nothing played, the old save is still there', () => {
    saved();
    const after = page();
    minute();
    expect(after.ls.loadFromStorage()).toBe(true);
    expect(numbers(after)).toEqual([30, 60]);
  });

  it('play, a minute, reload, Load Game: XP and mana are back, and the next minute saves again', () => {
    const before = page();
    play(before);
    minute();
    before.close();
    const after = page();
    expect([after.ls.loadFromStorage(), ...numbers(after)]).toEqual([true, 30, 60]);
    after.gs.deductMana(10);
    minute();
    after.close();
    const last = page();
    last.ls.loadFromStorage();
    expect(numbers(last)).toEqual([30, 50]);
  });

  it.each([
    ['XP', (p) => p.ls.addRegionXP('Cave', 1)],
    ['mana spent', (p) => p.gs.deductMana(1)],
    ['mana spent and filled up again', (p) => { p.gs.deductMana(1); p.gs.refillMana(); }],
    ['an entry in the queue', (p) => p.gs.updatePath('Cave', 'door', 'Menu')],
    ['Save Game', (p) => p.ls.saveToStorage()],
    ['Load Game or Import', (p) => p.ls.loadFromSerializedState({ gameSpeed: 5 })],
  ])('%s: it saves', (_what, act) => {
    const p = page();
    act(p);
    localStorage.removeItem(saves()[0]);
    minute();
    expect(saves()).toHaveLength(1);
  });

  it('once something was played it goes on, also with the queue emptied again', () => {
    const p = page();
    p.gs.updatePath('Cave', 'door', 'Menu');
    minute();
    p.gs.clearPath();
    localStorage.removeItem(saves()[0]);
    minute();
    expect(saves()).toHaveLength(1);
  });

  it.each([
    ['items that arrive', (p) => p.gs.recalculateMaxMana({ inventory: { Sword: 3 } })],
    ['items with their own mana', (p) => { p.gs.recalculateMaxMana({ inventory: { Sword: 3 } }); p.gs.setPerItemManaTable({ Sword: 25 }); }],
    ['a game\'s bonus, and a filled pool', (p) => { p.gs.setSubstrateMaxManaBonus('jta', 50); p.gs.refillMana(); }],
    ['mana that is given', (p) => p.gs.gainMana(20)],
    ['a new loop', (p) => { p.gs.recalculateMaxMana({ inventory: { Sword: 3 } }); p.gs.triggerLoopReset(); }],
    ['a look at a region without XP', (p) => p.ls.getRegionXP('Cave')],
    ['a mode and the speed', (p) => { p.ls.setBlockMode('Cave', 1, 'bot'); p.ls.gameSpeed = 7; }],
  ])('%s: nothing is saved', (_what, act) => {
    const p = page();
    act(p);
    minute();
    expect(saves()).toEqual([]);
  });

  it('the move the load itself puts into the queue doesn\'t count, a further one does', () => {
    const p = page();
    p.told();
    p.gs.reset();
    p.gs.updatePath('Cave', 'start', 'Menu');
    p.ls.resetForNewRules();
    minute();
    expect(saves()).toEqual([]);
    p.gs.updatePath('Menu', 'back', 'Cave');
    minute();
    expect(saves()).toHaveLength(1);
  });
});

describe('one save per world', () => {
  it('Load Game never loads another world\'s, nor another player\'s of the same file', () => {
    saved(WORLD_1, '1');
    for (const other of [page(WORLD_2, '1'), page(WORLD_1, '2')]) expect([other.ls.loadFromStorage(), ...numbers(other)]).toEqual([false, 0, 100]);
    expect(page(WORLD_1, '1').ls.loadFromStorage()).toBe(true);
  });

  it('another world in the same page: nothing is saved or loaded until it is reset, and it begins anew', () => {
    const p = page();
    play(p);
    p.told(WORLD_2);
    minute();
    expect([p.ls.saveToStorage(), p.ls.loadFromStorage(), saves()]).toEqual([false, false, []]);
    p.reset();
    minute();
    expect(saves()).toEqual([]);
    play(p);
    minute();
    expect(saves()).toHaveLength(1);
    p.load(WORLD_1);
    expect(p.ls.loadFromStorage()).toBe(false);
  });

  it('the same world loaded anew in the page: its save stays', () => {
    const p = page();
    play(p);
    minute();
    p.load(WORLD_1);
    minute();
    expect([p.ls.loadFromStorage(), ...numbers(p)]).toEqual([true, 30, 60]);
  });

  it('before any rules: no save, no load', () => {
    const p = page(null, null);
    play(p);
    minute();
    expect([p.ls.saveToStorage(), p.ls.loadFromStorage(), saves()]).toEqual([false, false, []]);
  });

  it('the one save of before is not read, and not touched', () => {
    localStorage.setItem('archipelago_loop_state', '{"ownMana":7}');
    const p = page();
    expect(p.ls.loadFromStorage()).toBe(false);
    play(p);
    minute();
    expect(localStorage.getItem('archipelago_loop_state')).toBe('{"ownMana":7}');
  });

  it('an entry that can\'t be read: no save, no throw', () => {
    saved();
    localStorage.setItem(saves()[0], '{');
    expect(page().ls.loadFromStorage()).toBe(false);
  });

  it('a storage that refuses: said by the answer', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(page().ls.saveToStorage()).toBe(false);
  });
});

describe('the name of the game in a save', () => {
  const gameAfter = (...world) => { saved(...world); return savedGameOf(localStorage.getItem(saves()[0])); };

  it.each([
    ['one player', [{ ...WORLD_1, game_name: 'A Short Hike', world: { 1: { game: 'A Short Hike' } } }], 'A Short Hike'],
    ['a multiworld: the player\'s own', [{ ...WORLD_1, game_name: 'Multiworld', world: { 1: { game: 'A Short Hike' }, 2: { game: 'Adventure' } } }, '2'], 'Adventure'],
    ['a file without the player\'s entry: the file\'s', [{ ...WORLD_1, game_name: 'Adventure' }], 'Adventure'],
    ['a file that names none', [WORLD_1], undefined],
  ])('%s', (_what, world, game) => {
    expect(gameAfter(...world)).toBe(game);
  });

  it('a save from before the name was kept is loaded, and gets its name when the world is saved again', () => {
    const rules = { ...WORLD_1, world: { 1: { game: 'A Short Hike' } } };
    saved(rules);
    const [key] = saves();
    const { savedAt, state } = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ savedAt, state }));
    expect(savedGameOf(localStorage.getItem(key))).toBe(undefined);
    const p = page(rules);
    expect([p.ls.loadFromStorage(), ...numbers(p)]).toEqual([true, 30, 60]);
    minute();
    expect(savedGameOf(localStorage.getItem(key))).toBe('A Short Hike');
  });
});

describe('how many worlds are kept', () => {
  it('the ones saved last; never the one being saved, and no other key', () => {
    localStorage.setItem('loops:savedQueues:v1', '{}');
    const key = (i) => `${SAVE_PREFIX}w${i}:1`;
    for (let i = 0; i < KEPT_WORLDS; i++) writeSave(key(i), {}, undefined, 1000 + i);
    writeSave(key(0), {}, undefined, 5000); // saved again: not the oldest any more
    expect(saves()).toHaveLength(KEPT_WORLDS);
    writeSave(key(99), {}, undefined, 1); // a clock set back
    expect(saves()).toHaveLength(KEPT_WORLDS);
    expect([key(99), key(0), key(1), key(2)].map((k) => localStorage.getItem(k) !== null)).toEqual([true, true, false, true]);
    expect(localStorage.getItem('loops:savedQueues:v1')).toBe('{}');
  });

  it('an entry that can\'t be read goes first', () => {
    localStorage.setItem(`${SAVE_PREFIX}bad:1`, 'x');
    for (let i = 0; i < KEPT_WORLDS; i++) writeSave(`${SAVE_PREFIX}w${i}:1`, {}, undefined, 1000 + i);
    expect(saves()).toHaveLength(KEPT_WORLDS);
    expect(localStorage.getItem(`${SAVE_PREFIX}bad:1`)).toBe(null);
  });
});

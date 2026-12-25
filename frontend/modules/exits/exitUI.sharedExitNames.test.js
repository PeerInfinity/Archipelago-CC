/**
 * The Exits panel shows EVERY exit (exits-every-exit, ⚖ the maintainer 2026-12-25): rooms that share an exit name each
 * get their own card, with their own room, target, rule and state.
 *
 * The defect: the panel listed `staticData.exits`, a Map keyed by exit NAME, so only the last of several exits with one
 * name had a card, and that could be one out of reach while the one in reach was missing.
 *
 * The chain is the real one up to the panel: StateManager → the worker's static data → StateManagerProxy → `ExitUI`,
 * with the real rule engine. Only the DOM, the settings and Discovery are fakes.
 *
 * Mutants: list by name again (`[...staticData.exits.values()]`), keep the first world's list (`this.exitList ??=` in the
 * proxy), and order by name again (compare
 * `exitList.findIndex((e) => e.name === …)` in the original order or in its tie-break).
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

let snapshot = null;
let staticData = null;
let exitList = null;
const known = { regions: new Set(), exits: new Set() };
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined } }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getLatestStateSnapshot: () => snapshot, getStaticData: () => staticData, getExitList: () => exitList },
}));
vi.mock('../discovery/singleton.js', () => ({
  default: {
    isRegionDiscovered: (region) => known.regions.has(region),
    isExitDiscovered: (region, exit) => known.exits.has(`${region}|${exit}`),
  },
}));
vi.mock('../commonUI/index.js', () => ({
  default: { applyColorblindSymbol: () => {}, createRegionLink: () => node() },
  debounce: (f) => f,
  renderLogicTree: () => node(),
  resetUnknownEvaluationCounter: () => {},
  logAndGetUnknownEvaluationCounter: () => 0,
}));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));

/** An element that keeps its children, classes and dataset; any other method does nothing. */
function node() {
  const classes = new Set();
  const n = {
    children: [], dataset: {}, style: {}, textContent: '',
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    appendChild(c) { n.children.push(c); return c; },
  };
  return new Proxy(n, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'symbol' ? undefined : () => node())),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}
globalThis.document = { createElement: () => node(), createDocumentFragment: () => node(), createTextNode: () => node() };
globalThis.Worker ??= class { postMessage() {} terminate() {} addEventListener() {} };

const { ExitUI } = await import('./exitUI.js');
const { StateManager } = await import('../stateManager/stateManager.js');
const { getStaticGameData } = await import('../stateManager/core/statePersistence.js');
const { StateManagerProxy } = await import('../stateManager/stateManagerProxy.js');
const { evaluateRule } = await import('../shared/ruleEngine.js');
const { workerLoggerInstance } = await import('../../app/core/universalLogger.js');

const newProxy = () => new StateManagerProxy({ publish: () => {}, subscribe: () => () => {} });
/** Load a rules document the way the app does, on a page's own proxy; the panel then reads what the proxy holds. */
function load(rules, proxy = newProxy()) {
  const sm = new StateManager(evaluateRule, workerLoggerInstance);
  sm.loadFromJSON(structuredClone(rules), '1');
  sm.computeReachableRegions();
  proxy.handleWorkerMessage({
    type: 'rulesLoadedConfirmation', playerId: '1', gameName: 'Test',
    initialSnapshot: structuredClone(sm.getSnapshot()), newStaticData: structuredClone(getStaticGameData(sm)),
  });
  snapshot = proxy.getLatestStateSnapshot();
  staticData = proxy.getStaticData();
  exitList = proxy.getExitList();
}

/** The cards of the panel, in order. */
function cards({ sort = 'original', search = '', discovery = null } = {}) {
  const controls = {
    '#exit-show-traversable': { checked: true }, '#exit-show-non-traversable': { checked: true },
    '#exit-show-explored': { checked: true }, '#exit-show-undiscovered': { checked: true },
    '#exit-sort-select': { value: sort }, '#exit-search': { value: search },
  };
  const ui = Object.assign(Object.create(ExitUI.prototype), {
    isInitialized: true, rootElement: { querySelector: (sel) => controls[sel] ?? null }, exitsGrid: node(),
    columns: 2, colorblindSettings: false, isDiscoveryModeActive: !!discovery, discoverySettings: discovery ?? {},
  });
  ui.updateExitDisplay();
  return (ui.exitsGrid.children[0]?.children ?? []).map((card) => {
    const exit = JSON.parse(decodeURIComponent(card.dataset.exit));
    return {
      id: `${exit.parentRegion}|${exit.name}`, to: exit.connectedRegion, rule: exit.access_rule,
      open: card.classList.contains('traversable'), shown: card.children[0].textContent,
    };
  });
}
const ids = (rows) => rows.map((r) => r.id);

const FREE = { rule: 'True_' };
const KEY = { rule: 'Has', args: { item_name: 'Key' } };
const region = (name, exits) => ({ name, locations: [], exits: exits.map(([exit, to, access_rule]) => ({ name: exit, connected_region: to, access_rule })) });
/** `door` is an exit of the Hall (open) and of the Cellar (which nobody can reach without the Key). */
const SHARED = {
  schema_version: 3, game_name: 'Test', player_names: { 1: 'P' }, start_regions: { 1: { default: ['Hall'], available: [] } },
  items: { 1: { Key: { name: 'Key', id: 1, advancement: true } } }, itempool_counts: { 1: {} }, settings: { 1: { game: 'Test' } },
  regions: { 1: {
    Hall: region('Hall', [['door', 'Garden', FREE], ['stairs', 'Cellar', KEY]]),
    Garden: region('Garden', [['back', 'Hall', FREE]]),
    Cellar: region('Cellar', [['door', 'Vault', KEY], ['up', 'Hall', FREE]]),
    Vault: region('Vault', []),
  } },
};
const HALL = 'Hall|door';
const CELLAR = 'Cellar|door';

describe('Exits panel: rooms that share an exit name', () => {
  it('each exit has its own card: room, target, rule and state', () => {
    load(SHARED);
    const doors = cards().filter((c) => c.id.endsWith('|door'));
    expect(doors).toEqual([
      { id: HALL, to: 'Garden', rule: FREE, open: true, shown: 'door' },
      { id: CELLAR, to: 'Vault', rule: KEY, open: false, shown: 'door' },
    ]);
  });

  it('every sort keeps both; the original order is room by room, equal names in the order of their rooms', () => {
    load(SHARED);
    expect(ids(cards())).toEqual([HALL, 'Hall|stairs', 'Garden|back', CELLAR, 'Cellar|up']);
    expect(ids(cards({ sort: 'name' }))).toEqual(['Garden|back', HALL, CELLAR, 'Hall|stairs', 'Cellar|up']);
    // Open ones first, then the rule that fails, the locked room with an open rule, the locked room with a failing one.
    expect(ids(cards({ sort: 'accessibility' }))).toEqual(['Garden|back', HALL, 'Hall|stairs', 'Cellar|up', CELLAR]);
    expect(ids(cards({ sort: 'accessibility_original' }))).toEqual([HALL, 'Garden|back', 'Hall|stairs', 'Cellar|up', CELLAR]);
  });

  it("inside one state 'Sort by Accessibility (Original)' keeps the rooms' order too", () => {
    const rules = structuredClone(SHARED);
    for (const r of Object.values(rules.regions[1])) for (const e of r.exits) e.access_rule = FREE; // all open
    load(rules);
    expect(ids(cards({ sort: 'accessibility_original' }))).toEqual(ids(cards()));
    expect(ids(cards({ sort: 'accessibility_original' })).indexOf(CELLAR)).toBeGreaterThan(1);
  });

  it('the search finds both by name, and one of them by its room or its target', () => {
    load(SHARED);
    expect(ids(cards({ search: 'door' }))).toEqual([HALL, CELLAR]);
    expect(ids(cards({ search: 'vault' }))).toEqual([CELLAR]);
    expect(ids(cards({ search: 'garden' }))).toEqual([HALL, 'Garden|back']);
  });

  it('in Discovery mode one can be known and the other not', () => {
    load(SHARED);
    known.regions = new Set(['Hall', 'Cellar']);
    known.exits = new Set([HALL]);
    const shown = (discovery) => Object.fromEntries(cards({ discovery }).filter((c) => c.id.endsWith('|door')).map((c) => [c.id, c.shown]));
    expect(shown({ undiscoveredDisplay: 'hidden' })).toEqual({ [HALL]: 'door', [CELLAR]: '???' });
    known.regions = new Set(['Hall']);
    expect(shown({ undiscoveredDisplay: 'hidden' })).toEqual({ [HALL]: 'door' });
    expect(shown({ undiscoveredDisplay: 'placeholder' })).toEqual({ [HALL]: 'door', [CELLAR]: '???' });
  });

  it("another world loaded on the same page: the cards are the new world's, both ways", () => {
    const proxy = newProxy();
    const plain = structuredClone(SHARED);
    plain.regions[1] = { Hall: region('Hall', [['gate', 'Yard', FREE]]), Yard: region('Yard', [['home', 'Hall', FREE]]) };
    load(SHARED, proxy);
    const first = ids(cards());
    load(plain, proxy);
    expect(ids(cards())).toEqual(['Hall|gate', 'Yard|home']);
    load(SHARED, proxy);
    expect(ids(cards())).toEqual(first);
  });

  it("the static data other readers copy is as it was: no second list in it", () => {
    load(SHARED);
    expect(Object.values(staticData)).not.toContain(exitList);
    expect(staticData.exits.size).toBe(new Set(exitList.map((e) => e.name)).size);
  });

  it('a world without repeated names shows what the list by name showed, in the same order', () => {
    load(JSON.parse(readFileSync(new URL('../../presets/procgen_topdown/AP_2/AP_2_rules.json', import.meta.url), 'utf8')));
    const byName = [...staticData.exits.values()].map((e) => `${e.parentRegion}|${e.name}`);
    expect(new Set(exitList.map((e) => e.name)).size).toBe(exitList.length); // the premise
    expect(ids(cards())).toEqual(byName);
  });
});

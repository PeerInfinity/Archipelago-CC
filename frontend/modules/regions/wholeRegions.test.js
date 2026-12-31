/**
 * WHOLE REGIONS (REGIONS-PANEL-LEVELS-1): the Regions panel shows a level that the rules split into several regions as
 * one block. The real panel code renders into the fake DOM of `cssSelectorDom.testkit.js`: `RegionUI.renderAllRegions`,
 * the navigation manager, the renderer and the block builder. Stubbed: the state, the dispatcher, the links.
 *
 * The world: level_0 and level_2 are whole; level_1 has three parts, a, b and c. Only a leads to level_0, only b to
 * level_2; c has nothing but its way back to b.
 *
 * Mutants (each red): inner exits listed with the switch off; an outer exit left out; the header green by the first part
 * only; an exit's or a check's click sent to the first part; checks counted twice; "Subregions" folding; a second visit
 * merged into the first; an inner exit that takes a click; `navigateToRegion` of a part finding no block; the fold kept over a load.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setNameGate } from '../discovery/nameGate.js';
import { fakeDocument, el, installGlobals, FakeEl } from '../commonUI/cssSelectorDom.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug', 'error']) vi.spyOn(console, m).mockImplementation(() => {});

const w = vi.hoisted(() => ({
  raw: null, regions: new Map(), snapshot: null, current: null, moves: [], published: [], hookCalls: 0, discovered: null, loopMode: false,
}));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: {
    getLatestStateSnapshot: () => w.snapshot,
    getStaticData: () => ({ regions: w.regions, items: new Map() }),
    getOriginalRegionOrder: () => [...w.regions.keys()],
    getEffectiveBidirectionalSetting: () => ({ assumeBidirectional: false }),
  },
  getLastRawJsonData: () => w.raw,
}));
vi.mock('../shared/procgen/substrateRegistry.js', () => ({
  substrateRegistry: { get: (id) => (id === 'levels' ? { compositeMap: { displayRegionOf: (name) => { w.hookCalls++; return name.replace(/__.*/, ''); } } } : null) },
}));
vi.mock('../pathAnalyzer/index.js', () => ({ PathAnalyzerUI: class {} }));
vi.mock('../commonUI/index.js', () => {
  const link = (text) => { const s = globalThis.document.createElement('span'); s.textContent = String(text); return s; };
  return {
    default: { createRegionLink: link, createLocationLink: link },
    renderLogicTree: () => globalThis.document.createElement('div'),
    debounce: (fn) => fn,
    resetUnknownEvaluationCounter: () => {},
    logAndGetUnknownEvaluationCounter: () => 0,
  };
});
vi.mock('../client/core/messageHandler.js', () => ({ default: {} }));
vi.mock('../discovery/singleton.js', () => ({
  default: {
    isRegionDiscovered: (n) => !w.discovered || w.discovered.has(n),
    isExitDiscovered: (n) => !w.discovered || w.discovered.has(n),
    isLocationDiscovered: () => !w.discovered,
  },
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined, getSettings: async () => ({}) } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ isLoopModeActive: w.loopMode, getCurrentRegion: () => w.current, getLastRegionInPath: () => w.current, updatePath: () => {} }) }));
vi.mock('./index.js', () => ({
  getModuleEventBus: () => ({ publish: (name, data) => w.published.push([name, data]) }),
  moduleDispatcher: { publish: (name, data) => w.moves.push([name, data]) },
}));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: (rule) => rule.value }));

const { RegionUI } = await import('./regionUI.js');
const { RegionBlockBuilder, INSIDE_HEADING } = await import('./regionBlockBuilder.js');
const { RegionRenderer } = await import('./regionRenderer.js');
const { NavigationManager } = await import('./navigationManager.js');
const { ExpansionStateManager } = await import('./expansionStateManager.js');
const { levelFoldOf, mostDirectPart, NO_FOLD } = await import('./levelFold.js');
const { DisplaySettingsManager } = await import('./displaySettingsManager.js');
const { EventCoordinator } = await import('./eventCoordinator.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');

// what the builder needs of an element beyond the testkit's selectors
FakeEl.prototype.addEventListener = function on(type, fn) { (this.handlers ??= {})[type] = fn; };
FakeEl.prototype.insertBefore = function before(c, ref) { this.appendChild(c); if (ref) { this.childNodes.pop(); this.childNodes.splice(this.childNodes.indexOf(ref), 0, c); } return c; };
Object.defineProperty(FakeEl.prototype, 'firstChild', { get() { return this.childNodes[0] ?? null; }, configurable: true });
const click = (e) => e.handlers.click({ target: e, preventDefault() {}, stopPropagation() {} });

it('after a load the one block is the region the player is in; a region of another world, or none, gives the start', () => {
  const drawnFor = (current) => { w.current = current; w.regions = new Map([['Menu', {}], ['level_0', {}]]); return RegionUI.prototype.regionAtLoad.call({ stateManager: { getStaticData: () => ({ regions: w.regions, startRegions: { default: ['Menu'] } }) }, getPrimaryStartRegion: RegionUI.prototype.getPrimaryStartRegion }); };
  expect(['level_0', 'elsewhere', null].map(drawnFor)).toEqual(['level_0', 'Menu', 'Menu']);
});

const yes = { value: true };
const exit = (from, to, rule = yes) => ({ name: `${from} -> ${to}`, connected_region: to, access_rule: rule });
const region = (name, exits, locations = []) => [name, { name, exits: exits.map((e) => exit(name, ...[e].flat())), locations: locations.map((l) => ({ name: l, access_rule: yes })) }];
const SPLIT = () => new Map([
  region('level_0', ['level_1__a']),
  region('level_1__a', ['level_0', 'level_1__b'], ['Check A']),
  region('level_1__b', ['level_1__a', 'level_1__c', 'level_2'], ['Check B']),
  region('level_1__c', ['level_1__b']),
  region('level_2', ['level_1__b'], ['Check 2']),
]);
const PLAIN = () => new Map([region('Hub', ['Next'], ['Chest']), region('Next', ['Hub'])]);

let restore; let ui; let settings; let stored;
function load(regions, { unreachable = [], checked = [] } = {}) {
  w.regions = regions;
  w.raw = { rawJsonData: { preset_sidecars: { 1: Object.fromEntries([...regions.keys()].map((n) => [n, { substrate: 'levels' }])) } }, selectedPlayerInfo: { playerId: '1' } };
  w.snapshot = {
    inventory: {}, checkedLocations: checked,
    regionReachability: Object.fromEntries([...regions.keys()].map((n) => [n, unreachable.includes(n) ? 'unreachable' : 'reachable'])),
  };
}
beforeEach(() => {
  Object.assign(w, { moves: [], published: [], hookCalls: 0, discovered: null, current: null, loopMode: false });
  const doc = fakeDocument();
  doc.createDocumentFragment = () => new FakeEl(doc, 'fragment');
  restore = installGlobals(doc);
  const root = el(doc, doc.body, 'div', 'regions-panel');
  const control = (id, values) => Object.assign(el(doc, root, 'input', '', { id }), values);
  control('region-sort-select', { value: 'original' });
  control('region-search', { value: '' });
  control('region-show-reachable', { checked: true });
  control('region-show-unreachable', { checked: true });
  control('show-all-regions', { checked: false });
  const container = el(doc, root, 'div', '', { id: 'region-details-container' });
  for (const id of ['accessibility-sorted-sections', 'available-content', 'unavailable-content', 'available-regions-section',
    'unavailable-regions-section', 'general-sorted-list-section', 'general-sorted-list-content']) el(doc, container, 'div', '', { id });
  settings = { wholeRegions: true, showInnerExits: false };
  stored = {};
  ui = Object.create(RegionUI.prototype);
  Object.assign(ui, {
    rootElement: root, regionsContainer: container, isInitialized: true, showAll: false, showPaths: true, visitedRegions: [], nextUID: 1,
    navigationTarget: null, isDiscoveryModeActive: false, originalRegionOrder: [], stateManager: { getStartRegions: () => [], getStaticData: () => ({ regions: w.regions }) },
    discoverySettings: { undiscoveredDisplay: 'hidden', clickDiscoversLocation: true, showUndiscoveredDetails: false },
    displaySettings: { getSetting: (k) => settings[k], setSetting: (k, v, persist) => { settings[k] = v; if (persist) stored[k] = v; }, getRegionDisplayElements: (r) => [{ type: 'name', text: r.name ?? r }] },
    expansionState: new ExpansionStateManager(), navigationManager: new NavigationManager(null), pathAnalyzer: null,
    clicks: { run: vi.fn((ctx, h, target) => { if (target === 'exit') h.takeExitNow({}); }), putsChecksInQueue: () => false },
  });
  Object.defineProperty(ui, 'eventBus', { value: null, configurable: true });
  ui.regionBlockBuilder = new RegionBlockBuilder(ui);
  ui.regionRenderer = new RegionRenderer(ui.regionBlockBuilder);
});
afterEach(() => { restore(); vi.useRealTimers(); });

const blocks = () => ui.regionsContainer.querySelectorAll('.region-block');
const block = (name) => blocks().filter((b) => b.dataset.region === name).at(-1);
const names = () => blocks().map((b) => b.dataset.region);
const exitsOf = (b) => b.querySelectorAll('.exit-wrapper').map((e) => /level_\S+ -> level_\w+|\w+ -> \w+/.exec(e.textContent)[0]);
const exitRow = (b, name) => b.querySelectorAll('.exit-wrapper').find((e) => e.textContent.includes(name));
const header = (b) => b.querySelector('.region-header');
const isGreen = (b) => header(b).classList.contains('accessible');
const showAll = () => { ui.showAll = true; ui.expandAllRegions(); };
/** Walk the path through `route`, as gameState reports it; each region with its own instance number. */
function walk(...route) {
  const seen = {};
  const path = route.slice(1).map((to, i) => ({
    type: 'regionMove', sourceRegion: route[i], destinationRegion: to, exitUsed: `${route[i]} -> ${to}`, instanceNumber: (seen[to] = (seen[to] ?? 0) + 1),
  }));
  w.current = route.at(-1);
  ui.updateFromGameStatePath(path, new Map());
}

describe('one block per level', () => {
  it('Show All: a split level is one block at the place of its first part; the others are as they were', () => {
    load(SPLIT()); showAll();
    expect(names()).toEqual(['level_0', 'level_1', 'level_2']);
  });

  it('its exits are the outer ones of ALL parts; none between its parts, and no heading for them', () => {
    load(SPLIT()); showAll();
    expect(exitsOf(block('level_1'))).toEqual(['level_1__a -> level_0', 'level_1__b -> level_2']);
    expect(block('level_1').textContent).not.toContain(INSIDE_HEADING);
  });

  it('the second switch lists the inner exits under their own heading, and never the inner entrances', () => {
    load(SPLIT()); settings.showInnerExits = true; showAll();
    expect(exitsOf(block('level_1'))).toEqual(['level_1__a -> level_0', 'level_1__b -> level_2',
      'level_1__a -> level_1__b', 'level_1__b -> level_1__a', 'level_1__b -> level_1__c', 'level_1__c -> level_1__b']);
    expect(block('level_1').querySelectorAll('h4').filter((h) => h.textContent === INSIDE_HEADING)).toHaveLength(1);
    expect(block('level_1').querySelectorAll('.entrance-wrapper')).toHaveLength(2); // from level_0 and level_2
  });

  it('its checks are those of all parts, each counted once', () => {
    load(SPLIT(), { checked: ['Check B'] }); showAll();
    expect(block('level_1').querySelectorAll('.location-item').map((l) => /Check \w/.exec(l.textContent)[0])).toEqual(['Check A', 'Check B']);
    expect(header(block('level_1')).textContent).toMatch(/1\s*\/\s*2/);
  });

  it('the header is green as soon as ANY part can be reached; what belongs to the others stays red', () => {
    load(SPLIT(), { unreachable: ['level_1__a'] }); showAll();
    expect(isGreen(block('level_1'))).toBe(true);
    const red = (name) => exitRow(block('level_1'), name).parentElement.classList.contains('inaccessible');
    expect([red('level_1__a -> level_0'), red('level_1__b -> level_2')]).toEqual([true, false]);
    load(SPLIT(), { unreachable: ['level_1__a', 'level_1__b', 'level_1__c'] }); ui.renderAllRegions();
    expect(isGreen(block('level_1'))).toBe(false);
  });

  it('the search finds a level by its own name and by a part\'s', () => {
    load(SPLIT()); showAll();
    const search = ui.rootElement.querySelector('#region-search');
    for (const term of ['level_1', 'level_1__c']) { search.value = term; ui.renderAllRegions(); expect(names()).toEqual(['level_1']); }
  });
});

describe('the path', () => {
  it('steps inside a level are one block, open when the path ends there', () => {
    load(SPLIT()); walk('level_0', 'level_1__a', 'level_1__b');
    expect(names()).toEqual(['level_0', 'level_1']);
    expect(block('level_1').classList.contains('expanded')).toBe(true);
  });

  it('leaving and coming back is a second block, "(2)"', () => {
    load(SPLIT()); walk('level_0', 'level_1__a', 'level_1__b', 'level_2', 'level_1__b');
    expect(names()).toEqual(['level_0', 'level_1', 'level_2', 'level_1']);
    const [first, , second] = blocks().slice(1);
    expect(header(first).textContent).not.toContain('(2)');
    expect(header(second).textContent).toContain('(2)');
    expect([first, second].map((b) => b.classList.contains('expanded'))).toEqual([false, true]);
  });

  it('the header opens and closes the block, and tells Discovery about every part', () => {
    load(SPLIT()); walk('level_0', 'level_1__a', 'level_1__b');
    click(header(block('level_1')));
    expect(block('level_1').classList.contains('expanded')).toBe(false);
    expect(w.published.filter(([n]) => n === 'ui:regionHeaderClicked').map(([, d]) => d.regionName)).toEqual(['level_1__a', 'level_1__b', 'level_1__c']);
  });
});

describe('clicks go to the exact part', () => {
  it('an exit of another part: its own name and target, after the step into that part', () => {
    load(SPLIT()); walk('level_0', 'level_1__a');
    click(exitRow(block('level_1'), 'level_1__b -> level_2'));
    expect(ui.clicks.run).toHaveBeenCalledWith({ regionName: 'level_1__b', exitName: 'level_1__b -> level_2' }, expect.anything(), 'exit');
    expect(w.moves.map(([name, d]) => [name, d.sourceRegion, d.exitName, d.targetRegion])).toEqual([['user:regionMove', 'level_1__a', 'level_1__a -> level_1__b', 'level_1__b'],
      ['user:regionMove', 'level_1__b', 'level_1__b -> level_2', 'level_2']]);
  });

  it('an exit between two parts takes no click and doesn\'t look clickable; an outer one does; in "Subregions" both do', () => {
    load(SPLIT()); settings.showInnerExits = true; walk('level_0', 'level_1__a');
    const looks = (b, name) => { const e = exitRow(b, name); return [e.style.cursor, Object.keys(e.handlers ?? {})]; };
    const clickable = ['pointer', ['mouseenter', 'mouseleave', 'click']];
    expect(looks(block('level_1'), 'level_1__a -> level_1__b')).toEqual(['default', []]);
    expect(exitRow(block('level_1'), 'level_1__a -> level_1__b').textContent).toContain('Available');
    expect(looks(block('level_1'), 'level_1__b -> level_2')).toEqual(clickable);
    settings.wholeRegions = false; walk('level_0', 'level_1__a');
    expect(looks(block('level_1__a'), 'level_1__a -> level_1__b')).toEqual(clickable);
  });

  it('a check of another part: that part\'s region', () => {
    load(SPLIT()); walk('level_0', 'level_1__a');
    click(block('level_1').querySelectorAll('.location-wrapper').find((l) => l.textContent.includes('Check B')));
    expect(ui.clicks.run).toHaveBeenCalledWith({ regionName: 'level_1__b', locationName: 'Check B' }, expect.anything());
  });

  it('another panel asks for a part: the level\'s block opens; Show All stays off when the level is in the path', () => {
    vi.useFakeTimers();
    load(SPLIT()); walk('level_0', 'level_1__a', 'level_1__b', 'level_2');
    ui.navigateToRegion('level_1__c'); vi.advanceTimersByTime(0);
    expect(ui.showAll).toBe(false);
    expect(stored).toEqual({});
    expect(block('level_1').classList.contains('expanded')).toBe(true);
    expect(block('level_1').scrolledIntoView).toBe(1);
  });

  it('… and with the level not in the path, Show All goes on and its block opens', () => {
    vi.useFakeTimers();
    load(SPLIT()); walk('level_2', 'level_0');
    ui.navigateToRegion('level_1__b'); vi.advanceTimersByTime(0);
    expect(ui.showAll).toBe(true);
    expect(block('level_1').classList.contains('expanded')).toBe(true);
    expect([settings.showAll, stored]).toEqual([true, { showAll: true }]); // as ticked by hand: kept by the next setting, and over a reload
  });

  it('"Trim Path": each visit has its button, and with Show All no block has one (⚖ the maintainer 2026-12-27)', () => {
    load(SPLIT()); walk('level_0', 'level_1__a', 'level_0', 'level_2');
    const buttons = () => { ui.expandAllRegions(); return [blocks().length, ui.regionsContainer.querySelectorAll('.trim-path-btn').length, ui.regionsContainer.querySelectorAll('.analyze-paths-btn').length]; };
    expect(buttons()).toEqual([4, 4, 4]);
    ui.showAll = true;
    expect(buttons()).toEqual([3, 0, 3]);
    ui.showAll = false;
    expect(buttons()).toEqual([4, 4, 4]);
  });
});

describe('Discovery mode', () => {
  it('a level is discovered when one part is; the undiscovered parts\' exits stay hidden or "???"', () => {
    load(SPLIT()); ui.isDiscoveryModeActive = true; w.discovered = new Set(['level_1__b']);
    showAll();
    expect(header(block('level_1')).textContent).toContain('level_1');
    expect(block('level_1').textContent).not.toContain('level_1__a -> level_0');
    expect(block('level_1').textContent).toContain('level_1__b -> level_2');
    expect(header(block('level_2')).textContent).not.toContain('level_2');
  });
});

describe('Subregions, and worlds without split levels', () => {
  it('"Subregions": one block per part, with its inner exits, whatever the second switch says', () => {
    load(SPLIT()); settings.wholeRegions = false; showAll();
    expect(names()).toEqual([...w.regions.keys()]);
    expect(exitsOf(block('level_1__b'))).toEqual(['level_1__b -> level_1__a', 'level_1__b -> level_1__c', 'level_1__b -> level_2']);
    expect(block('level_1__b').querySelectorAll('.entrance-wrapper')).toHaveLength(3);
    const off = ui.regionsContainer.textContent;
    settings.showInnerExits = true; ui.renderAllRegions();
    expect(ui.regionsContainer.textContent).toBe(off);
  });

  it('a world without split levels looks the same in every setting', () => {
    const seen = new Set();
    for (const wholeRegions of [true, false]) for (const showInnerExits of [true, false]) {
      load(PLAIN()); Object.assign(settings, { wholeRegions, showInnerExits }); showAll();
      expect(names()).toEqual(['Hub', 'Next']);
      seen.add(ui.regionsContainer.textContent);
    }
    expect(seen.size).toBe(1);
    expect(ui.levelFold()).toBe(NO_FOLD);
  });
});

describe('a level with one part', () => {
  const LONE = () => new Map([region('level_0', ['level_3__a']), region('level_3__a', ['level_0', 'level_4'], ['Check A']), region('level_4', ['level_3__a'])]);

  it('is shown by the level\'s name in both lists; its clicks name the region', () => {
    load(LONE()); showAll();
    expect(names()).toEqual(['level_0', 'level_3', 'level_4']);
    click(exitRow(block('level_3'), 'level_4'));
    expect(ui.clicks.run).toHaveBeenLastCalledWith({ regionName: 'level_3__a', exitName: 'level_3__a -> level_4' }, expect.anything(), 'exit');
    ui.showAll = false;
    walk('level_0', 'level_3__a', 'level_0', 'level_3__a');
    expect(names()).toEqual(['level_0', 'level_3', 'level_0', 'level_3']);
  });

  it('has nothing under the second switch, and its part\'s name in the "Subregions" setting', () => {
    load(LONE()); showAll();
    const off = ui.regionsContainer.textContent;
    settings.showInnerExits = true; ui.renderAllRegions();
    expect(ui.regionsContainer.textContent).toBe(off);
    settings.wholeRegions = false; ui.renderAllRegions();
    expect(names()).toEqual(['level_0', 'level_3__a', 'level_4']);
  });
});

describe('the fold', () => {
  it('is worked out once for the loaded world, and again after a load', () => {
    load(SPLIT()); ui.levelFold();
    const calls = w.hookCalls;
    expect(calls).toBeGreaterThan(0);
    ui.levelFold(); ui.renderAllRegions();
    expect(w.hookCalls).toBe(calls);
    load(PLAIN());
    expect(ui.levelFold()).toBe(NO_FOLD);
    load(SPLIT());
    expect([...ui.levelFold().groups.keys()]).toEqual(['level_1']);
  });

  it('takes no group that the Region Graph always draws as a box', () => {
    const rules = { preset_sidecars: { 1: { 'x__1': { substrate: 's' }, 'x__2': { substrate: 's' } } } };
    const registry = (alwaysBoxed) => ({ get: () => ({ compositeMap: { displayRegionOf: () => 'x', alwaysBoxed } }) });
    expect(levelFoldOf(['x__1', 'x__2'], { rules, registry: registry(true) })).toBe(NO_FOLD);
    expect([...levelFoldOf(['x__1', 'x__2'], { rules, registry: registry(false) }).groups]).toEqual([['x', ['x__1', 'x__2']]]);
  });
});

describe('mostDirectPart', () => {
  const ways = { s: ['m', 'p3'], m: ['p1'], p3: [] };
  const world = { current: 's', isReachable: () => false, openExitsOf: (n) => ways[n] ?? [] };
  it('the player\'s own part, else the fewest open exits, else the first reachable, else the first', () => {
    const parts = ['p1', 'p2', 'p3'];
    expect(mostDirectPart(parts, { ...world, current: 'p2' })).toBe('p2');
    expect(mostDirectPart(parts, world)).toBe('p3');
    expect(mostDirectPart(parts, { ...world, openExitsOf: () => [], isReachable: (n) => n === 'p2' })).toBe('p2');
    expect(mostDirectPart(parts, { ...world, openExitsOf: () => [] })).toBe('p1');
  });
});

describe('"Not reachable yet": why an item is red though its own rule is met', () => {
  const LINE = 'Not reachable yet: level_1__b';
  const lines = () => ui.regionsContainer.querySelectorAll('.part-not-reachable').map((l) => [l.parentElement.classList.contains('exit-wrapper') ? 'exit' : 'check', l.textContent]);
  const no = { value: false };

  it('on the exits and checks of a part that can\'t be reached, and on no others', () => {
    load(SPLIT(), { unreachable: ['level_1__b'] }); showAll();
    expect(lines()).toEqual([['exit', LINE], ['check', LINE]]);
    expect(exitRow(block('level_1'), 'level_1__b -> level_2').textContent).toContain(LINE);
    load(SPLIT()); ui.renderAllRegions();
    expect(lines()).toEqual([]);
  });

  it('not where the item\'s own rule is not met, and not on a checked location', () => {
    const world = SPLIT();
    world.get('level_1__b').exits[2].access_rule = no;
    world.get('level_1__b').locations[0].access_rule = no;
    load(world, { unreachable: ['level_1__b'] }); showAll();
    expect(lines()).toEqual([]);
    load(SPLIT(), { unreachable: ['level_1__b'], checked: ['Check B'] }); ui.renderAllRegions();
    expect(lines()).toEqual([['exit', LINE]]);
  });

  it('not in "Subregions", and not in the block of a level that is one region', () => {
    load(SPLIT(), { unreachable: ['level_1__b', 'level_2'] }); settings.wholeRegions = false; showAll();
    expect(lines()).toEqual([]);
    settings.wholeRegions = true; ui.renderAllRegions();
    expect(lines()).toEqual([['exit', LINE], ['check', LINE]]);
  });

  it('a part whose name the world still keeps back is "???" in the line, in Loop mode too', () => {
    load(SPLIT(), { unreachable: ['level_1__b'] });
    setNameGate({ isOn: () => true, holdsRegion: (r) => r === 'level_1__b', holdsLocation: () => false, holdsExit: () => false });
    try {
      for (const on of [false, true]) {
        w.loopMode = on; showAll();
        expect(lines().map(([, text]) => text)).toEqual(['Not reachable yet: ???', 'Not reachable yet: ???']);
      }
    } finally { setNameGate(null); w.loopMode = false; }
  });

  it('not on a "???" item: it would name an undiscovered part', () => {
    load(SPLIT(), { unreachable: ['level_1__b'] }); ui.isDiscoveryModeActive = true; w.discovered = new Set(['level_1__a']);
    ui.discoverySettings.undiscoveredDisplay = 'placeholder';
    showAll();
    expect(block('level_1').textContent).toContain('???');
    expect(ui.regionsContainer.textContent).not.toContain('level_1__b');
  });
});

/**
 * ONE-EXPLORE1 (⚖ the maintainer 2026-12-30, 3b634186, 986eaa73): in Loop mode the panel shows whole regions only, and every block of
 * the Loops panel as one, a place of Action Nodes (which it draws by its parts otherwise) among them.
 */
describe('Loop mode', () => {
  const loops = (groups) => {
    const levels = { groups: new Map(Object.entries(groups)) };
    centralRegistry.registerPublicFunction('loops', 'getLoopState', () => ({ levels: () => levels }));
  };
  beforeEach(() => { w.loopMode = true; loops({}); });
  afterEach(() => centralRegistry.publicFunctions.get('loops')?.delete('getLoopState'));

  it('whole regions and no inner exits, whatever the two switches say; the player\'s own choice comes back with Loop mode off', () => {
    load(SPLIT()); Object.assign(settings, { wholeRegions: false, showInnerExits: true }); showAll();
    expect(names()).toEqual(['level_0', 'level_1', 'level_2']);
    expect(exitsOf(block('level_1'))).toEqual(['level_1__a -> level_0', 'level_1__b -> level_2']);
    w.loopMode = false; ui.renderAllRegions();
    expect(names()).toEqual(['level_0', 'level_1__a', 'level_1__b', 'level_1__c', 'level_2']);
    settings.wholeRegions = true; showAll();
    expect(block('level_1').textContent).toContain(INSIDE_HEADING);
    expect(stored).toEqual({});
  });

  it('a block of the Loops panel is one here too, with the exits and checks of all its regions; outside Loop mode it is as before', () => {
    load(PLAIN()); loops({ 'the town': ['Hub', 'Next'] }); showAll();
    expect(names()).toContain('the town');
    expect(names()).not.toContain('Hub');
    const inside = exitsOf(block('the town')).filter((e) => /-> (Hub|Next)$/.test(e));
    expect(inside).toEqual([]);
    w.loopMode = false; showAll();
    expect(names()).toEqual(expect.arrayContaining(['Hub', 'Next']));
  });

  it('a click on a check of such a block names the Loops block, from any part, and no row', () => {
    load(SPLIT()); loops({ level_1: ['level_1__a', 'level_1__b', 'level_1__c'] });
    const L = { region: 'level_1', instance: 2 };
    ui.updateFromGameStatePath([], new Map(), [{ region: 'level_1__a', instance: 2, exitUsed: null, leftBy: null, entered: true, grey: null, block: L, wayEnd: true }]);
    for (const check of block('level_1').querySelectorAll('.location-wrapper')) click(check);
    expect(ui.clicks.run.mock.calls.map(([ctx]) => [ctx.regionName, ctx.loopBlock])).toEqual([['level_1__a', L], ['level_1__b', L]]);
  });

  it('the controls are told when the panel starts to listen and at each switch of Loop mode, and what it is then', () => {
    const told = [], subs = new Map();
    const panel = { isLoopMode: () => ui.isLoopMode(), loopModeChanged: ui.loopModeChanged, displaySettings: { setWholeOnly: (on) => told.push(on) }, update: () => {} };
    new EventCoordinator({ subscribe: (name, f) => { subs.set(name, f); return () => {}; } }, panel).subscribeToEvents();
    for (const on of [false, true]) { w.loopMode = on; subs.get('gameState:loopModeChanged')({ active: on }); }
    expect(told).toEqual([true, false, true]);
  });

  it('the controls: "Subregions" and the inner exits are greyed with a line why, and what the player chose is neither lost nor overwritten', () => {
    const doc = globalThis.document;
    const root = el(doc, doc.body, 'div');
    const select = el(doc, root, 'select', '', { id: 'region-levels-select' });
    const [whole, parts] = ['whole', 'parts'].map((value) => el(doc, select, 'option', '', { value }));
    const inner = el(doc, el(doc, root, 'label'), 'input', '', { id: 'show-inner-exits' });
    const why = el(doc, root, 'div', '', { id: 'region-levels-why' });
    const controls = new DisplaySettingsManager({}, root);
    Object.assign(controls.settings, { wholeRegions: false, showInnerExits: true });
    const seen = () => [select.value, !!parts.disabled, !!whole.disabled, inner.checked, !!inner.disabled, why.style.display];
    const own = ['parts', false, false, true, false, 'none'];
    controls.syncToUI();
    expect(seen()).toEqual(own);
    controls.setWholeOnly(true);
    expect(seen()).toEqual(['whole', true, false, false, true, 'block']);
    controls.syncToUI();
    controls.syncFromUI();
    expect(controls.settings).toMatchObject({ wholeRegions: false, showInnerExits: true });
    controls.setWholeOnly(false);
    expect(seen()).toEqual(own);
    select.value = 'whole';
    inner.checked = false;
    controls.syncFromUI();
    expect(controls.settings).toMatchObject({ wholeRegions: true, showInnerExits: false });
  });
});

/**
 * QUEUE-GREY-1: in Loop mode the panel gets the rooms of the whole Loops queue (`loops/drawnWay.js`), grey ones too.
 * Mutants (each red): a grey block opened by itself; the last block of the list taken for the end of the way; one cut for the way
 * and the grey together; a grey stay of a level folded into the one beside it; the used exit read off the next block; "Trim Path" on
 * a grey block that no move leads into; the panel's own count in place of the number Loops has; a click that names no block, or
 * the first one of its room, or names one with "Show All" on.
 */
describe('the rooms of the Loops queue', () => {
  const row = (name, more = {}) => ({ region: name, instance: 1, exitUsed: null, leftBy: null, entered: true, grey: null, block: { region: name, instance: 1 }, ...more });
  const grey = (name, more = {}) => row(name, { grey: "doesn't fit", ...more });
  /** The way ends in the last room that is not grey, unless a row says so itself. */
  const show = (...rows) => {
    const end = rows.find((r) => r.wayEnd) ?? rows.findLast((r) => !r.grey);
    ui.updateFromGameStatePath([], new Map(), rows.map((r) => (r === end ? { ...r, wayEnd: true } : r)));
  };
  const word = (b) => b.querySelector('.region-queue-state')?.textContent ?? null;
  const open = () => blocks().filter((b) => b.classList.contains('expanded')).map((b) => header(b).textContent);
  const used = (b) => b.querySelectorAll('.exit-wrapper').filter((e) => e.classList.contains('path-used')).map((e) => /\w+ -> \w+/.exec(e.textContent)[0]);

  it('a grey block has the word of the Loops panel and is closed; open is the end of the way', () => {
    load(PLAIN());
    show(row('Hub'), row('Next', { instance: 2, block: { region: 'Next', instance: 2 } }), grey('Hub', { instance: 3, block: { region: 'Hub', instance: 3 } }), grey('Next', { grey: 'skipped' }));
    expect(blocks().map((b) => [b.classList.contains('state-unfit'), word(b)])).toEqual([[false, null], [false, null], [true, "doesn't fit"], [true, 'skipped']]);
    expect(open()).toHaveLength(1);
    expect(open()[0]).toContain('Next (2)');
    expect(blocks().map((b) => /Hub|Next/.exec(header(b).textContent)[0] + (/ \(\d\)/.exec(header(b).textContent)?.[0] ?? ''))).toEqual(['Hub', 'Next (2)', 'Hub (3)', 'Next']);
  });

  it('a grey block opens by a click on its header, that one alone', () => {
    load(PLAIN());
    show(row('Hub'), row('Next'), grey('Next', { instance: 2, block: { region: 'Next', instance: 2 } }));
    header(blocks()[2]).handlers.click({ target: header(blocks()[2]), preventDefault() {}, stopPropagation() {} });
    expect(blocks().map((b) => b.classList.contains('expanded'))).toEqual([false, true, true]);
  });

  it('the way can end in a room that is not the last one listed: that one is open, and the one shown without "Show Paths"', () => {
    load(PLAIN());
    const list = [row('Hub'), row('Next', { wayEnd: true }), row('Hub', { instance: 2 })];
    show(...list);
    expect(blocks().map((b) => b.classList.contains('expanded'))).toEqual([false, true, false]);
    ui.showPaths = false;
    show(...list);
    expect(names()).toEqual(['Next']);
  });

  it('without "Show Paths" the end of the way is shown, never a grey block', () => {
    load(PLAIN()); ui.showPaths = false;
    show(row('Hub'), row('Next'), grey('Hub', { instance: 2 }));
    expect([names(), blocks()[0].classList.contains('state-unfit')]).toEqual([['Next'], false]);
  });

  it('a long queue: the way and the grey are cut each on its own, so the end of the way stays', () => {
    load(PLAIN()); // two regions: more than four blocks are cut to two and two
    const many = (n, make, from) => Array.from({ length: n }, (_, i) => make(i % 2 ? 'Next' : 'Hub', { instance: from + i, block: { region: 'x', instance: from + i } }));
    show(...many(7, row, 1), ...many(9, grey, 20));
    const text = blocks().map((b) => (b.classList.contains('skip-indicator') ? b.textContent : `${b.classList.contains('state-unfit') ? 'grey' : 'way'} ${/\((\d+)\)/.exec(header(b).textContent)?.[1] ?? 1}`));
    expect(text).toEqual(['way 1', 'way 2', '... 3 regions skipped ...', 'way 6', 'way 7', 'grey 20', 'grey 21', '... 5 regions skipped ...', 'grey 27', 'grey 28']);
    expect(open()).toHaveLength(1);
    show(...many(3, row, 1), ...many(4, grey, 20)); // neither is too long
    expect(blocks()).toHaveLength(7);
  });

  it('a level: a grey stay beside one of the way is a block of its own', () => {
    load(SPLIT());
    const L = (instance) => ({ block: { region: 'level_1', instance } });
    show(row('level_0'), row('level_1__a', L(1)), row('level_1__b', L(1)), grey('level_1__a', { instance: 2, ...L(2) }));
    expect(blocks().map((b) => [b.dataset.region, b.classList.contains('state-unfit')])).toEqual([['level_0', false], ['level_1', false], ['level_1', true]]);
  });

  it('the used exit is the one its row names, not the way into the next block', () => {
    load(PLAIN());
    show(row('Hub', { leftBy: null }), grey('Next', { exitUsed: 'Hub -> Next', leftBy: 'Next -> Hub' }));
    blocks().forEach((b) => { if (!b.classList.contains('expanded')) click(header(b)); });
    expect(blocks().map(used)).toEqual([[], ['Next -> Hub']]);
  });

  it('"Trim Path" cuts behind a move into the room: a grey room without one has no such button', () => {
    load(PLAIN());
    show(row('Hub', { entered: false }), grey('Next'), grey('Hub', { instance: 2, entered: false }));
    blocks().forEach((b) => { if (!b.classList.contains('expanded')) click(header(b)); });
    expect(blocks().map((b) => b.querySelectorAll('.trim-path-btn').length)).toEqual([1, 1, 0]);
  });

  it('a click names the block it was made in: an exit, an entrance and a location, on the way and grey, not with "Show All" on', () => {
    load(PLAIN());
    ui.clicks.run = vi.fn((ctx, h, target) => { if (target === 'exit') h.takeExitNow({ loopQueue: 'append' }); else w.moves.push(['location', ctx]); });
    const at = (region, instance) => ({ instance, block: { region, instance } });
    const clickAll = (b) => { for (const part of ['.exit-wrapper', '.entrance-wrapper', '.location-wrapper']) for (const e of b.querySelectorAll(part)) click(e); };
    const said = () => w.moves.splice(0).map(([n, d]) => [n, d.sourceRegion ?? d.regionName, d.loopBlock]);
    show(row('Hub', at('Hub', 1)), row('Next', at('Next', 1)), row('Hub', at('Hub', 3)), grey('Hub', at('Hub', 2)));
    blocks().forEach((b) => { if (!b.classList.contains('expanded')) click(header(b)); });
    for (const [i, instance] of [[0, 1], [2, 3], [3, 2]]) {
      const block = { region: 'Hub', instance };
      clickAll(blocks()[i]);
      expect(said()).toEqual([['user:exitClicked', 'Hub', block], ['user:exitClicked', 'Hub', block], ['location', 'Hub', block]]);
    }
    showAll();
    clickAll(block('Hub'));
    expect(said().every(([, , named]) => named === undefined)).toBe(true);
  });

  it('a click in a level names the level\'s block and the part', () => {
    load(SPLIT());
    ui.clicks.run = vi.fn((ctx, h) => h.takeExitNow({ loopQueue: 'append' }));
    const L = (instance) => ({ block: { region: 'level_1', instance } });
    show(row('level_0'), row('level_1__a', L(1)), row('level_1__b', L(1)), grey('level_1__a', { instance: 2, ...L(2) }));
    blocks().forEach((b) => { if (!b.classList.contains('expanded')) click(header(b)); });
    for (const b of blocks().slice(1)) click(exitRow(b, 'level_1__b -> level_2'));
    expect(w.moves.map(([, d]) => [d.sourceRegion, d.loopBlock])).toEqual([['level_1__b', L(1).block], ['level_1__b', L(2).block]]);
  });

  it('a level that Loops does not fold: its steps are one stay, numbered here, and a click acts at the block of the part', () => {
    load(SPLIT());
    ui.clicks.run = vi.fn((ctx, h) => h.takeExitNow({ loopQueue: 'append' }));
    const part = (name, instance, make = row) => make(name, { instance, block: { region: name, instance } });
    show(part('level_1__a', 1), part('level_1__b', 1), part('level_1__a', 2), row('level_0'), part('level_1__b', 2, grey), part('level_1__c', 1, grey));
    expect(blocks().map((b) => `${b.dataset.region}${/ \(\d+\)/.exec(header(b).textContent)?.[0] ?? ''}${b.classList.contains('state-unfit') ? ' grey' : ''}`))
      .toEqual(['level_1', 'level_0', 'level_1 (2) grey']);
    blocks().forEach((b) => { if (!b.classList.contains('expanded')) click(header(b)); });
    const [first, , second] = blocks();
    for (const [b, name] of [[first, 'level_1__a -> level_0'], [first, 'level_1__b -> level_2'], [second, 'level_1__b -> level_2'], [second, 'level_1__a -> level_0']]) click(exitRow(b, name));
    expect(w.moves.map(([, d]) => d.loopBlock)).toEqual([{ region: 'level_1__a', instance: 2 }, { region: 'level_1__b', instance: 1 }, { region: 'level_1__b', instance: 2 }, undefined]);
  });

  it('... a grey step beside a step of the way is a block of its own', () => {
    load(SPLIT());
    show(row('level_0'), row('level_1__a'), grey('level_1__b'));
    expect(blocks().map((b) => [b.dataset.region, word(b)])).toEqual([['level_0', null], ['level_1', null], ['level_1', "doesn't fit"]]);
  });

  it('... and the block is open when the way ends in a step that is not listed last', () => {
    load(SPLIT());
    show(row('level_1__a', { wayEnd: true }), row('level_1__b'), row('level_0'));
    expect(open()).toEqual([expect.stringMatching(/^level_1/)]);
  });

  it('a level the queue is in twice in a row, by its own numbers: two blocks', () => {
    load(SPLIT());
    const L = (instance) => ({ instance, block: { region: 'level_1', instance } });
    show(row('level_1__a', L(1)), row('level_1__a', L(3)), row('level_0'));
    expect(blocks().map((b) => /level_\d(?: \(\d\))?/.exec(header(b).textContent)[0])).toEqual(['level_1', 'level_1 (3)', 'level_0']);
  });

  describe('which blocks are open after the queue has changed (⚖ the maintainer 2026-12-29, f82c633e)', () => {
    const at = (name, instance = 1, more = {}) => row(name, { instance, block: { region: name, instance }, ...more });
    const greyAt = (name, instance = 1) => at(name, instance, { grey: "doesn't fit" });
    const FOUR = () => new Map([region('A', ['B']), region('B', ['C', 'D'], ['Chest']), region('C', ['D']), region('D', ['B'])]);
    const nth = (name, n = 0) => blocks().filter((b) => b.dataset.region === name)[n];
    const toggle = (name, n) => click(header(nth(name, n)));
    const openOnes = () => blocks().map((b, i) => [`${b.dataset.region}${/ \(\d+\)/.exec(header(b).textContent)?.[0] ?? ''}`, b.classList.contains('expanded'), i]).filter(([, is]) => is).map(([name]) => name);
    const before = () => show(at('A'), at('B'), at('C'), at('D'));
    const after = () => show(at('A'), at('B'), at('D', 2), greyAt('C'), greyAt('D'));

    it('those the player opened stay open, on the way and grey; the one that opened by itself closes when the way ends elsewhere', () => {
      load(FOUR());
      before();
      expect(openOnes()).toEqual(['D']);
      after();
      expect(openOnes()).toEqual(['D (2)']);
      before();
      toggle('B'); toggle('C');
      after();
      expect(openOnes()).toEqual(['B', 'D (2)', 'C']);
      toggle('C');
      before();
      expect(openOnes()).toEqual(['B', 'D']);
    });

    describe('over an empty queue, as "Clear Queue" and each loop of the Playback Bot leave it', () => {
      const empty = () => show(at('A', 1, { entered: false }));

      it('the start alone is shown, open; the next queue has open what the player had open, and closed what they closed', () => {
        load(FOUR());
        before();
        toggle('B'); toggle('C'); toggle('C');
        empty();
        expect([names(), openOnes()]).toEqual([['A'], ['A']]);
        empty(); // told twice: nothing is lost
        before();
        expect(openOnes()).toEqual(['B', 'D']);
        toggle('B');
        empty(); before();
        expect(openOnes()).toEqual(['D']);
      });

      it('one that is not in the next queue is forgotten with it', () => {
        load(FOUR());
        before();
        toggle('B'); toggle('C');
        empty();
        show(at('A'), at('C'), at('D'));
        expect([names(), openOnes()]).toEqual([['A', 'C', 'D'], ['C', 'D']]);
        before();
        expect(openOnes()).toEqual(['C', 'D']);
      });

      it('only over an empty one: a queue with nothing but a check in the start forgets them', () => {
        load(FOUR());
        before();
        toggle('B');
        ui.updateFromGameStatePath([{ type: 'locationCheck', sourceRegion: 'A' }], new Map(), [at('A', 1, { entered: false, wayEnd: true })]);
        before();
        expect(openOnes()).toEqual(['D']);
      });

      it.each([['another world', () => ui.clear()], ['a walk outside Loop mode', () => walk('A', 'B')]])('%s forgets them', (_, forget) => {
        load(FOUR());
        before();
        toggle('C');
        empty();
        forget();
        before();
        expect(openOnes()).toEqual(['D']);
      });

      it('outside Loop mode an empty path changes nothing', () => {
        load(FOUR());
        walk('A', 'B', 'C');
        const [was, open] = [names(), openOnes()];
        ui.updateFromGameStatePath([], new Map());
        expect([names(), openOnes()]).toEqual([was, open]);
      });
    });

    it('they are known by their number, not by their place in the list', () => {
      load(FOUR());
      show(at('A'), at('B', 1), at('C'), at('B', 2), at('D'));
      toggle('B', 1);
      show(at('A'), at('D', 2), at('B', 1), at('C'), at('B', 2), at('D'));
      expect(openOnes()).toEqual(['B (2)', 'D']);
    });

    it.each([
      ['clicked an exit in it', () => click(nth('B').querySelector('.exit-wrapper'))],
      ['clicked a location in it', () => click(nth('B').querySelector('.location-wrapper'))],
      ['opened it by hand', () => { toggle('B'); toggle('B'); }],
      ['pressed Expand All', () => ui.expandAllRegions()],
    ])('the one the way ends in stays open once the player has %s', (_, use) => {
      load(FOUR());
      ui.clicks.run = vi.fn();
      show(at('A'), at('B'));
      expect(openOnes()).toEqual(['B']);
      use();
      show(at('A'), at('B'), at('C'));
      expect(openOnes()).toEqual(expect.arrayContaining(['B', 'C']));
    });

    it('one the player opened stays open when the way has ended in it and then goes on', () => {
      load(FOUR());
      show(at('A'), at('B'), at('C'));
      toggle('B');
      show(at('A'), at('B'));
      show(at('A'), at('B'), at('C'));
      expect(openOnes()).toEqual(['B', 'C']);
    });

    it('a click in another block does not keep it', () => {
      load(FOUR());
      ui.clicks.run = vi.fn();
      before();
      toggle('B');
      click(nth('B').querySelector('.exit-wrapper'));
      after();
      expect(openOnes()).toEqual(['B', 'D (2)']);
    });

    it('a level that is one block in Loops: open or closed as a whole, whichever step stands for it', () => {
      load(SPLIT());
      const L = (instance = 1) => ({ block: { region: 'level_1', instance } });
      show(row('level_0'), row('level_1__a', L()), row('level_1__b', L()), row('level_2'));
      toggle('level_1');
      show(row('level_0'), row('level_1__a', L()), row('level_0', at('level_0', 2)), grey('level_1__b', { instance: 2, ...L(2) }));
      expect(openOnes()).toEqual(['level_1', 'level_0 (2)']);
      toggle('level_1');
      show(row('level_0'), row('level_1__a', L()), row('level_1__b', L()), row('level_2'));
      expect(openOnes()).toEqual(['level_2']);
      toggle('level_1');
      toggle('level_1');
      show(row('level_0'), row('level_1__a', L()), row('level_2'));
      expect(openOnes()).toEqual(['level_2']);
    });

    it('a level that Loops does not fold: open while one of its steps is still in it', () => {
      load(SPLIT());
      show(row('level_0'), at('level_1__a'), at('level_1__b'), row('level_2'));
      toggle('level_1');
      show(row('level_0'), at('level_1__a'), row('level_0', at('level_0', 2)));
      expect(openOnes()).toEqual(['level_1', 'level_0 (2)']);
    });
  });

  it('a free move out of the last room of the way is no way back, with grey blocks behind it', () => {
    load(PLAIN());
    const trims = [];
    Object.defineProperty(ui, 'eventBus', { value: { publish: (name) => trims.push(name) }, configurable: true });
    show(row('Hub'), row('Next'), grey('Hub', { instance: 2 }));
    ui.moveToRegion('Next', 'Hub', 2);
    expect(trims).toEqual([]);
    ui.moveToRegion('Hub', 'Next', 1);
    expect(trims).toEqual(['gameState:trimPath']);
  });
});

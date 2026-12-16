/**
 * The Locations panel's waiting state (sdc-waiting-screen item 1): while this slot's rules are pending (a builder
 * build, an overlay, or the logged-in wait), the REAL `updateLocationDisplay` lists none of the loaded (boot)
 * rules' locations and shows the notice instead; once cleared, it renders the loaded rules' locations as usual — the
 * same grid, no remount.
 *
 * Mutant: delete the `getSlotRulesPending()` gate in `updateLocationDisplay` and every pending row lists the boot
 * locations (red); drop the `clearRulesPendingNotice` call and the notice survives into the "after" row only when
 * the grid is not re-emptied — the "after" row asserts both the notice gone and the slot's cards present.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn']) vi.spyOn(console, m).mockImplementation(() => {});

let snapshot = null;
let staticData = null;
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined } }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: {
    getStaticData: () => staticData,
    getLatestStateSnapshot: () => snapshot,
    getOriginalLocationOrder: () => [...(staticData?.locations?.keys() ?? [])],
  },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../discovery/singleton.js', () => ({
  default: { isLocationDiscovered: () => true, isRegionDiscovered: () => true },
}));
vi.mock('../commonUI/index.js', () => ({
  default: { resetUnknownEvaluationCounter: () => {}, applyColorblindSymbol: () => {}, createRegionLink: () => cardNode() },
  debounce: (f) => f,
  renderLogicTree: () => cardNode(),
  applyColorblindSymbol: () => {},
  resetUnknownEvaluationCounter: () => {},
  logAndGetUnknownEvaluationCounter: () => 0,
}));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null, getDispatcher: () => null }));

/** A permissive node (cards and their parts): real `children`/`dataset`/`textContent`, every other method a no-op. */
function cardNode() {
  const node = { children: [], dataset: {}, style: {}, textContent: '', className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { node.children.push(c); return c; } };
  return new Proxy(node, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'symbol' ? undefined : () => cardNode())),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}
globalThis.document = { createElement: () => cardNode(), createDocumentFragment: () => cardNode(), createTextNode: () => cardNode() };

const { LocationUI } = await import('./locationUI.js');

const BOOT = ['Adventure: Boot Location 1', 'Adventure: Boot Location 2'];
const SLOT = ['Baking: Flour Shelf', 'Baking: Oven'];
function loadRules(names) {
  staticData = {
    locations: new Map(names.map((name) => [name, { name, region: 'Menu', parent_region_name: 'Menu', access_rule: null }])),
    items: new Map(),
    regions: new Map([['Menu', { name: 'Menu' }]]),
  };
  snapshot = { checkedLocations: [], regionReachability: { Menu: 'reachable' } };
}

function panel() {
  const doc = fakeDocument();
  const controls = {
    '#sort-select': { value: 'original' }, '#location-search': { value: '' },
    '#show-checked': { checked: true }, '#show-reachable': { checked: true }, '#show-unreachable': { checked: true },
    '#show-explored': { checked: true }, '#show-undiscovered': { checked: true }, '#show-pending': { checked: true },
  };
  const ui = Object.create(LocationUI.prototype);
  Object.assign(ui, {
    isInitialized: true,
    rootElement: { querySelector: (sel) => controls[sel] ?? cardNode() },
    locationsGrid: doc.createElement('div'),
    originalLocationOrder: [],
    pendingLocations: new Set(),
    columns: 2,
    colorblindSettings: false,
    isDiscoveryModeActive: false,
    discoverySettings: {},
  });
  return ui;
}
/** The location names the grid's cards carry (`data-location`, URI-encoded JSON). */
const cardNames = (grid) => grid.children.flatMap((c) => (c.children ?? []))
  .map((card) => card.dataset?.location).filter(Boolean)
  .map((s) => JSON.parse(decodeURIComponent(s)).name);
const listed = (ui) => JSON.stringify(cardNames(ui.locationsGrid)) + ui.locationsGrid.textContent;

afterEach(() => setSlotRulesPending(null));

describe('Locations panel while this slot\'s rules are pending', () => {
  it.each(['builder', 'overlay', 'wait'])('%s: the notice, and no boot location', (kind) => {
    loadRules(BOOT);
    const ui = panel();
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    ui.updateLocationDisplay();
    expect(notices(ui.locationsGrid)).toHaveLength(1);
    expect(ui.locationsGrid.textContent).toContain("This room's Baking Adventure rules are not loaded yet.");
    expect(listed(ui)).not.toMatch(/Adventure: Boot/);
    expect(ui.locationsGrid.children).toHaveLength(1); // the notice only
  });

  it('after the load (flag cleared, the slot\'s rules loaded): the same grid lists the slot\'s locations, no notice', () => {
    loadRules(BOOT);
    const ui = panel();
    const grid = ui.locationsGrid;
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    ui.updateLocationDisplay();
    setSlotRulesPending(null);
    loadRules(SLOT);
    ui.updateLocationDisplay();
    expect(ui.locationsGrid).toBe(grid);
    expect(notices(grid)).toHaveLength(0);
    expect(grid.children).toHaveLength(1); // the fragment of cards
    expect(cardNames(grid)).toEqual(SLOT);
  });

  it('no pending: unchanged (the loaded rules are listed)', () => {
    loadRules(BOOT);
    const ui = panel();
    ui.updateLocationDisplay();
    expect(notices(ui.locationsGrid)).toHaveLength(0);
    expect(cardNames(ui.locationsGrid)).toEqual(BOOT);
  });
});

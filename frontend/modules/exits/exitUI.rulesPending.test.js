/**
 * The Exits panel's waiting state (sdc-waiting-screen item 1): while this slot's rules are pending, the REAL
 * `updateExitDisplay` lists none of the loaded (boot) rules' exits and shows the notice; once cleared, the same grid
 * lists the slot's exits.
 *
 * Mutant: delete the `getSlotRulesPending()` gate in `updateExitDisplay` and the pending rows list the boot exits.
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
    getLatestStateSnapshot: () => snapshot,
    getStaticData: () => staticData,
    getOriginalExitOrder: () => [...(staticData?.exits?.keys() ?? [])],
  },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../discovery/singleton.js', () => ({
  default: { isRegionDiscovered: () => true, isExitDiscovered: () => true },
}));
vi.mock('../commonUI/index.js', () => ({
  default: { applyColorblindSymbol: () => {}, createRegionLink: () => node() },
  debounce: (f) => f,
  renderLogicTree: () => node(),
  resetUnknownEvaluationCounter: () => {},
  logAndGetUnknownEvaluationCounter: () => 0,
}));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));

function node() {
  const n = { children: [], dataset: {}, style: {}, textContent: '', className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { n.children.push(c); return c; } };
  return new Proxy(n, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'symbol' ? undefined : () => node())),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}
globalThis.document = { createElement: () => node(), createDocumentFragment: () => node(), createTextNode: () => node() };

const { ExitUI } = await import('./exitUI.js');

const BOOT = ['Adventure: Boot Exit'];
const SLOT = ['Baking: Kitchen Door', 'Baking: Pantry Door'];
function loadRules(names) {
  staticData = {
    exits: new Map(names.map((name) => [name, { name, parentRegion: 'Menu', connectedRegion: 'Menu', access_rule: null }])),
    items: new Map(),
    regions: new Map([['Menu', { name: 'Menu' }]]),
  };
  snapshot = { regionReachability: { Menu: 'reachable' }, checkedLocations: [] };
}
function panel() {
  const controls = {
    '#exit-show-traversable': { checked: true }, '#exit-show-non-traversable': { checked: true },
    '#exit-show-explored': { checked: true }, '#exit-show-undiscovered': { checked: true },
    '#exit-sort-select': { value: 'original' }, '#exit-search': { value: '' },
  };
  const ui = Object.create(ExitUI.prototype);
  Object.assign(ui, {
    isInitialized: true,
    rootElement: { querySelector: (sel) => controls[sel] ?? null },
    exitsGrid: fakeDocument().createElement('div'),
    originalExitOrder: [], columns: 2, colorblindSettings: false, isDiscoveryModeActive: false, discoverySettings: {},
  });
  return ui;
}
const cardNames = (grid) => grid.children.flatMap((c) => (c.children ?? []))
  .map((card) => card.dataset?.exit).filter(Boolean).map((s) => JSON.parse(decodeURIComponent(s)).name);

afterEach(() => setSlotRulesPending(null));

describe("Exits panel while this slot's rules are pending", () => {
  it.each(['builder', 'overlay', 'wait'])('%s: the notice, and no boot exit', (kind) => {
    loadRules(BOOT);
    const ui = panel();
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    ui.updateExitDisplay();
    expect(notices(ui.exitsGrid)).toHaveLength(1);
    expect(cardNames(ui.exitsGrid)).toEqual([]);
    expect(ui.exitsGrid.textContent).not.toContain('Boot Exit');
  });

  it("after the load: the same grid lists the slot's exits, no notice", () => {
    loadRules(BOOT);
    const ui = panel();
    const grid = ui.exitsGrid;
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    ui.updateExitDisplay();
    setSlotRulesPending(null);
    loadRules(SLOT);
    ui.updateExitDisplay();
    expect(ui.exitsGrid).toBe(grid);
    expect(notices(grid)).toHaveLength(0);
    expect(cardNames(grid)).toEqual(SLOT);
  });
});

/**
 * The Regions panel's navigation with region and location NAMES that are not CSS-safe (sdc-client-cleanups).
 *
 * Committed seed-1 presets carry such names: undertale's regions `Papyrus" Home` and `Undyne"s Home`, and osrs's
 * location `Activate the "Protect Item" Prayer`. `RegionUI.navigateToRegion` / `_scrollToRegionBlock` /
 * `navigateToLocation` and `EventCoordinator.handleNavigateToLocation` interpolated the name into
 * `[data-region="…"]` / `[data-location="…"]` / `[data-location-name="…"]`, so a quote made the selector a SyntaxError
 * (a throw out of a click handler or a timer) and a backslash matched nothing. Now each name goes through `CSS.escape`.
 * The elements were already built with `dataset`, so the attributes always held the exact name.
 *
 * The DOM is `cssSelectorDom.testkit.js` (a selector parser that throws as a browser does; `CSS.escape` per CSSOM).
 *
 * Mutants (each red): drop the `CSS.escape` at regionUI's `.expanded` lookup → the navigateToRegion row; at
 * `_scrollToRegionBlock` → the scroll row; at navigateToLocation's region lookup or location lookup → the
 * navigateToLocation row; at eventCoordinator's lookup → the coordinator row.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDocument, el, installGlobals, AWKWARD_NAMES } from '../commonUI/cssSelectorDom.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug', 'error']) vi.spyOn(console, m).mockImplementation(() => {});

const sm = vi.hoisted(() => ({ regions: new Map() }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: {
    getLatestStateSnapshot: () => ({ inventory: {} }),
    getStaticData: () => ({ regions: sm.regions, items: new Map() }),
    getOriginalRegionOrder: () => [],
  },
  getLastRawJsonData: () => null,
}));
vi.mock('../pathAnalyzer/index.js', () => ({ PathAnalyzerUI: class {} }));
vi.mock('../commonUI/index.js', () => ({
  default: {},
  debounce: (fn) => fn,
  resetUnknownEvaluationCounter: () => {},
  logAndGetUnknownEvaluationCounter: () => 0,
}));
vi.mock('../client/core/messageHandler.js', () => ({ default: {} }));
vi.mock('../discovery/singleton.js', () => ({ default: {} }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined } }));
vi.mock('./index.js', () => ({ moduleDispatcher: null, getModuleEventBus: () => null }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));

const { RegionUI } = await import('./regionUI.js');
const { EventCoordinator } = await import('./eventCoordinator.js');

let restore;
/** A regions container holding one block per region name, each with its locations, built as the real builder does (dataset). */
function regionsDom(regions) {
  const doc = fakeDocument();
  restore = installGlobals(doc);
  const root = el(doc, doc.body, 'div', 'regions-panel');
  const container = el(doc, root, 'div', 'regions-container');
  const blocks = new Map(); const links = new Map(); const items = new Map();
  for (const [region, locations] of regions) {
    const block = el(doc, container, 'div', 'region-block expanded');
    block.dataset.region = region;
    blocks.set(region, block);
    const ul = el(doc, block, 'ul');
    for (const loc of locations) {
      const li = el(doc, ul, 'li', 'location-item');
      li.dataset.locationName = loc;
      items.set(loc, li);
      const wrapper = el(doc, li, 'div', 'location-wrapper');
      const link = el(doc, wrapper, 'span', 'location-link');
      link.dataset.location = loc;
      link.dataset.region = region;
      links.set(loc, link);
    }
  }
  sm.regions = new Map([...regions.keys()].map((r) => [r, {}]));
  const ui = Object.create(RegionUI.prototype);
  Object.assign(ui, {
    rootElement: root, regionsContainer: container, isInitialized: true, showAll: false, visitedRegions: [],
    renderAllRegions: vi.fn(), navigationTarget: null, displaySettings: { getSetting: () => undefined },
  });
  return { doc, ui, blocks, links, items };
}

/** One region per awkward name, each holding one location per awkward name (prefixed so they stay distinct). */
const REGIONS = new Map(AWKWARD_NAMES.map((r) => [r, AWKWARD_NAMES.map((l) => `${l} @ ${r}`)]));

describe('Regions panel navigation: names that are not CSS-safe (sdc-client-cleanups)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); restore?.(); });

  it('the fake DOM throws on an unescaped quoted name, as a browser does (the premise)', () => {
    const { ui } = regionsDom(REGIONS);
    expect(() => ui.regionsContainer.querySelector('.region-block[data-region="Papyrus" Home"]')).toThrow(SyntaxError);
  });

  it.each(AWKWARD_NAMES)('navigateToRegion(%j): finds the expanded block (no re-render) and scrolls to it', (region) => {
    const { ui, blocks } = regionsDom(REGIONS);
    expect(() => ui.navigateToRegion(region)).not.toThrow();
    expect(ui.renderAllRegions).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(blocks.get(region).scrolledIntoView).toBe(1);
    expect([...blocks.values()].reduce((n, b) => n + b.scrolledIntoView, 0)).toBe(1);
  });

  it.each(AWKWARD_NAMES)('navigateToLocation in region %j: finds and scrolls to the exact location', (region) => {
    const { ui, links } = regionsDom(REGIONS);
    const target = `${AWKWARD_NAMES[1]} @ ${region}`; // osrs's quoted location name, in this region
    expect(() => ui.navigateToLocation(target, region)).not.toThrow();
    expect(links.get(target).scrolledIntoView).toBe(1);
    expect(links.get(target).closest('.location-wrapper').classList.contains('highlight-location')).toBe(true);
    expect([...links.values()].reduce((n, l) => n + l.scrolledIntoView, 0)).toBe(1);
  });

  it.each(AWKWARD_NAMES)('EventCoordinator ui:navigateToLocation for %j: scrolls the location item', (loc) => {
    const region = AWKWARD_NAMES[2];
    const target = `${loc} @ ${region}`;
    const { items } = regionsDom(REGIONS);
    const regionUI = { navigateToRegion: vi.fn() };
    const coordinator = new EventCoordinator(null, regionUI);
    coordinator.handleNavigateToLocation({ regionName: region, locationName: target });
    expect(regionUI.navigateToRegion).toHaveBeenCalledWith(region);
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(items.get(target).scrolledIntoView).toBe(1);
    expect([...items.values()].reduce((n, i) => n + i.scrolledIntoView, 0)).toBe(1);
  });
});

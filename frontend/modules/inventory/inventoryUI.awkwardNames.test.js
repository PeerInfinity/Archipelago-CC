/**
 * The Inventory panel with item NAMES that are not CSS-safe (sdc-client-cleanups).
 *
 * The defect (found in passing by sdc-multiclient-osrs, 2026-12-02): OSRS has an item named `"Nostalgia"`, quotes
 * included. `updateDisplay` looked each item's buttons up with `.item-button[data-item="${itemName}"]`, a SyntaxError
 * for that name, which ended the render. There were 2 page errors per OSRS page, the same on main. `createItemDiv` built the button
 * by interpolating the name into markup, so a quote ended the `data-item`/`title` attribute early. Now the button is
 * built with the DOM API, and `updateDisplay` matches buttons by `dataset.item` in code, never by a selector string.
 *
 * The DOM is `cssSelectorDom.testkit.js`: its querySelectorAll throws SyntaxError on a malformed selector and decodes
 * CSS escapes as a browser does, and its innerHTML parses attributes by the HTML rules. So both halves of the old code
 * fail here the way they failed in a page.
 *
 * Mutants (all red): put back the per-name `querySelectorAll(`.item-button[data-item="${itemName}"]`)` → every awkward
 * row throws SyntaxError (or, for the backslash name, matches nothing); put back the innerHTML button →
 * data-item/title no longer hold the quoted names; drop the `hasOwnProperty` guard → the stray-button row is red.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDocument, el, installGlobals, AWKWARD_NAMES } from '../commonUI/cssSelectorDom.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const sm = vi.hoisted(() => ({ inventory: {} }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getLatestStateSnapshot: () => ({ inventory: sm.inventory }), getStaticData: () => null },
}));
vi.mock('../client/core/messageHandler.js', () => ({ default: {} }));
vi.mock('./index.js', () => ({ getDispatcher: () => null, getModuleEventBus: () => null }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { InventoryUI } = await import('./inventoryUI.js');
const { setNameGate } = await import('../discovery/nameGate.js');

let restore;
/** The panel's skeleton with the REAL render path: `createItemDiv` for each name, then `updateDisplay`. */
function panel(names, { showUnowned = true } = {}) {
  const doc = fakeDocument();
  restore = installGlobals(doc);
  const root = el(doc, doc.body, 'div', 'inventory-panel-container');
  el(doc, root, 'div', 'inventory-controls');
  const grouped = el(doc, root, 'div', '', { id: 'inventory-groups' });
  const flat = el(doc, root, 'div', '', { id: 'inventory-flat' });
  const flatItems = el(doc, el(doc, flat, 'div', 'inventory-group'), 'div', 'inventory-items');
  const ui = Object.create(InventoryUI.prototype);
  Object.assign(ui, {
    rootElement: root, groupedContainer: grouped, flatContainer: flat, showCategories: false, showUnowned,
    useSubstitutedNames: false, itemData: Object.fromEntries(names.map((n) => [n, { name: n, groups: [] }])),
  });
  names.forEach((n) => ui.createItemDiv(flatItems, n));
  return { ui, root };
}
const buttons = (root) => root.querySelectorAll('.item-button');
const badge = (button) => button.closest('.item-container').querySelector('.count-badge');

describe('Inventory panel: item names that are not CSS-safe (sdc-client-cleanups)', () => {
  beforeEach(() => { sm.inventory = {}; });
  afterEach(() => restore?.());

  it('the fake DOM throws on the old selector, as a browser does (the premise)', () => {
    const { root } = panel(['"Nostalgia"']);
    expect(() => root.querySelectorAll('.item-button[data-item=""Nostalgia""]')).toThrow(SyntaxError);
  });

  it('each button carries its exact name in data-item, title and text', () => {
    const { root } = panel(AWKWARD_NAMES);
    expect(buttons(root).map((b) => b.dataset.item)).toEqual(AWKWARD_NAMES);
    expect(buttons(root).map((b) => b.title)).toEqual(AWKWARD_NAMES);
    expect(buttons(root).map((b) => b.textContent)).toEqual(AWKWARD_NAMES);
  });

  it('updateDisplay renders without throwing and marks every owned awkward name, with its count', () => {
    const { ui, root } = panel([...AWKWARD_NAMES, 'Plain Item']);
    sm.inventory = Object.fromEntries(AWKWARD_NAMES.map((n) => [n, 2]));
    expect(() => ui.updateDisplay()).not.toThrow();
    const byName = new Map(buttons(root).map((b) => [b.dataset.item, b]));
    for (const n of AWKWARD_NAMES) {
      expect(byName.get(n).classList.contains('active'), n).toBe(true);
      expect(badge(byName.get(n)).textContent, n).toBe('2');
    }
    expect(byName.get('Plain Item').classList.contains('active')).toBe(false);
  });

  it('a name later reported unowned goes inactive, and with "show unowned" off it is hidden', () => {
    const { ui, root } = panel(['"Nostalgia"', 'C:\\Path'], { showUnowned: false });
    sm.inventory = { '"Nostalgia"': 1, 'C:\\Path': 1 };
    ui.updateDisplay();
    sm.inventory = { 'C:\\Path': 1 };
    ui.updateDisplay();
    const [nostalgia, path] = buttons(root);
    expect(nostalgia.classList.contains('active')).toBe(false);
    expect(nostalgia.closest('.item-container').style.display).toBe('none');
    expect(path.classList.contains('active')).toBe(true);
    expect(path.closest('.item-container').style.display).toBe('');
  });

  it('a button whose item is not in this catalog is left alone', () => {
    const { ui, root } = panel(['"Nostalgia"']);
    const stray = el(root.ownerDocument, el(root.ownerDocument, root.querySelector('.inventory-items'), 'div', 'item-container'),
      'button', 'item-button', { 'data-item': 'toString' });
    sm.inventory = { toString: 3 };
    ui.updateDisplay();
    expect(stray.classList.contains('active')).toBe(false);
    expect(badge(stray)).toBeNull();
  });

  it('a group heading shows its name as text, not markup', () => {
    const { ui, root } = panel([]);
    ui.createGroupDiv(root.querySelector('#inventory-groups'), '<b>Bold</b> "Group"', [['"Nostalgia"', {}]]);
    const heading = root.querySelector('#inventory-groups .inventory-group h3');
    expect(heading.textContent).toBe('<b>Bold</b> "Group"');
    expect(heading.children).toHaveLength(0);
  });
});

describe('Inventory panel: an event item the world keeps back (AN-REVEAL-1)', () => {
  afterEach(() => { setNameGate(null); restore?.(); });

  it('reads as the gate tells it, each on its own line; its name comes when the gate lets it go', () => {
    const { ui, root } = panel([]);
    const items = root.querySelector('.inventory-items');
    ui.itemData = {
      'Solved: A': { name: 'Solved: A', event: true },
      'Solved: B': { name: 'Solved: B', event: true },
      Paper: { name: 'Paper' },
    };
    const held = new Set(Object.keys(ui.itemData));
    setNameGate({ isOn: () => true, itemText: (n) => (held.has(n) ? 'a question solved' : n) });
    for (const n of Object.keys(ui.itemData)) ui.createItemDiv(items, n);
    ui.tellEventNames();
    ui.updateDisplay();
    const texts = () => buttons(root).map((b) => [b.dataset.item, b.textContent, b.title]);
    // A plain item keeps its name: only events ask the gate here.
    expect(texts()).toEqual([
      ['Solved: A', 'a question solved', 'a question solved'],
      ['Solved: B', 'a question solved', 'a question solved'],
      ['Paper', 'Paper', 'Paper'],
    ]);
    held.delete('Solved: B');
    ui.tellEventNames();
    expect(texts()[1]).toEqual(['Solved: B', 'Solved: B', 'Solved: B']);
    expect(texts()[0][1]).toBe('a question solved');
  });
});

/**
 * The Menu panel's waiting state (sdc-waiting-screen-3 (a)). Before: while this slot's rules were pending, the panel
 * showed the LOADED rules' title ("Adventure" at boot), seed, and the start region's exits as BUTTONS that move the
 * player in those rules. Now the REAL `render` (construction, rawJson / rulesLoaded / region / path events, and the 2
 * pending events) shows only the notice and the skip-menu setting; the clear renders the menu as usual.
 *
 * Mutants: drop the `getSlotRulesPending()` branch → red (the pending rows show the title and exit buttons); drop
 * the subscription → red (the event and destroy rows). Dropping `clearRulesPendingNotice` stays GREEN by design:
 * render() rebuilds the whole root (replaceChildren), so the notice goes with it and a later wait makes a new one;
 * the clear only drops the helper's WeakMap entry. The destroy row pins that the panel's own _onDestroy (every
 * _subscribe) covers the new events.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { FakeEl, notices } from '../commonUI/rulesPendingNotice.testkit.js';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const bus = vi.hoisted(() => {
  const subs = new Map();
  return {
    subs,
    subscribe(event, cb) {
      if (!subs.has(event)) subs.set(event, new Set());
      subs.get(event).add(cb);
      return () => subs.get(event).delete(cb);
    },
    emit(event, data) {
      for (const cb of [...(subs.get(event) || [])]) cb(data);
    },
  };
});
const content = vi.hoisted(() => ({ more: {} }));
vi.mock('./index.js', () => ({
  getMenuContent: () => ({
    gameName: 'Adventure', seedName: '14089154938208861744', atStartRegion: true, startRegions: ['Menu'],
    currentRegion: 'Menu', exits: [{ name: 'GameStart', targetRegion: 'Overworld' }], hasMenu: true, ...content.more,
  }),
  getModuleEventBus: () => bus,
  isSkipMenuEnabled: () => false,
  loopModeActive: () => false,
  setSkipMenuEnabled: () => {},
  takeExit: () => {},
  restart: () => {},
}));

const { MenuPanelUI } = await import('./menuPanelUI.js');

/** The testkit's element plus the DOM calls the menu makes. */
class DomEl extends FakeEl {
  constructor(doc, tag) {
    super(doc, tag);
    this.dataset = {};
    this.classList = { add: (...c) => { this.className = [this.className, ...c].filter(Boolean).join(' '); } };
  }
  addEventListener() {}
  replaceChildren(...cs) {
    this.textContent = '';
    cs.forEach((c) => this.appendChild(c));
  }
}
const domDocument = () => {
  const doc = { createElement: (tag) => new DomEl(doc, tag) };
  return doc;
};
const exitButtons = (root) => root.descendants().filter((d) => d.className.includes('menu-panel-exit-button'));

describe("Menu panel while this slot's rules are pending (sdc-waiting-screen-3)", () => {
  beforeEach(() => {
    vi.stubGlobal('document', domDocument());
    bus.subs.clear();
  });
  afterEach(() => {
    setSlotRulesPending(null);
    vi.unstubAllGlobals();
  });

  it('opened mid-wait: the notice and the skip setting only — no title, no exit buttons', () => {
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    const ui = new MenuPanelUI(null, {}, 'menuPanel');
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(exitButtons(ui.rootElement)).toHaveLength(0);
    expect(ui.rootElement.descendants().some((d) => d.className === 'menu-panel-title')).toBe(false);
    expect(ui.rootElement.descendants().some((d) => d.className === 'menu-panel-skip')).toBe(true);
  });

  it('the events: a wait hides the menu, the clear brings it back, a second wait shows the notice again', () => {
    const ui = new MenuPanelUI(null, {}, 'menuPanel');
    expect(exitButtons(ui.rootElement)).toHaveLength(1);
    setSlotRulesPending({ game: null, kind: 'lookup' });
    bus.emit('client:slotRulesPending', {});
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(exitButtons(ui.rootElement)).toHaveLength(0);
    bus.emit('gameState:regionChanged', {}); // a render during the wait keeps it
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(exitButtons(ui.rootElement)).toHaveLength(0);
    setSlotRulesPending(null);
    bus.emit('client:slotRulesPendingCleared', {});
    expect(notices(ui.rootElement)).toHaveLength(0);
    expect(exitButtons(ui.rootElement)).toHaveLength(1);
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'builder' });
    bus.emit('client:slotRulesPending', {});
    expect(notices(ui.rootElement)).toHaveLength(1);
    expect(notices(ui.rootElement)[0].textContent).toContain('building them');
  });

  it('destroy unsubscribes the pending events too', () => {
    let onDestroy;
    new MenuPanelUI({ on: (e, cb) => { if (e === 'destroy') onDestroy = cb; } }, {}, 'menuPanel');
    expect(bus.subs.get('client:slotRulesPending').size).toBe(1);
    onDestroy();
    expect(bus.subs.get('client:slotRulesPending').size).toBe(0);
    expect(bus.subs.get('client:slotRulesPendingCleared').size).toBe(0);
  });
});

/** ⚖ the maintainer 2026-12-30: the words of a world whose start is not called "Menu", at the start and away from it. */
describe('Menu panel of a world without a menu', () => {
  beforeEach(() => vi.stubGlobal('document', domDocument()));
  afterEach(() => { content.more = {}; vi.unstubAllGlobals(); });

  it.each([['Entry', true], ['Tutorial', false]])('the player in %s: the one sentence, no exits, Restart stays', (currentRegion, atStartRegion) => {
    content.more = { hasMenu: false, startRegions: ['Entry'], currentRegion, atStartRegion, exits: [] };
    const all = new MenuPanelUI(null, {}, 'menuPanel').rootElement.descendants(), of = (name) => all.filter((d) => d.className === name);
    expect(of('menu-panel-instructions').map((d) => d.textContent))
      .toEqual(['This game has no menu. It begins in Entry. Restart takes you back there.']);
    expect(all.filter((d) => /exit|note/.test(d.className))).toEqual([]);
    expect(all.filter((d) => d.className.includes('menu-panel-restart-button'))).toHaveLength(1);
    expect(of('menu-panel-position')).toHaveLength(1);
  });
});

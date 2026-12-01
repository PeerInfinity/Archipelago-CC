/**
 * sdc-waiting-screen-2 (b): the Console's "AP Server:" status line while this slot's rules are pending.
 *
 * Before: through the whole logged-in wait (a build, an overlay, or the wait for the player's rules.json) it read
 * "Connecting..." — game:connected is published only once the rules load. Now, once the server has logged the
 * client in (a slot), it says what it waits for; before login it is still "Connecting...", and when the rules load
 * (the pending clear, then game:connected) it is "Connected".
 *
 * The REAL MainContentUI.prototype.updateConnectionStatus / setConnectionState / _loggedInRulesPending run on a bare
 * instance (Object.create) with a fake status element; the panel's heavy imports are mocked.
 *
 * Mutants (all red): drop the logged-in branch → the wait rows read "Connecting..."; drop the slot test in
 * _loggedInRulesPending → the pre-login rows read "Logged in"; subscribe to nothing → the constructor row stays
 * "Connecting..."; drop messageHandler's client:slotLoggedIn publish → messageHandler.noPresetRefusal's row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('./consoleUI.js', () => ({ default: class {} }));
vi.mock('../../stateManager/index.js', () => ({ stateManagerProxySingleton: {} }));
vi.mock('../core/messageHandler.js', () => ({ default: { getClientSlot: () => slotOf.slot } }));
vi.mock('../core/apClient.js', () => ({ default: { isConnected: () => false } }));
vi.mock('../core/storage.js', () => ({ default: { getItem: () => null, setItem: () => {} } }));
const bus = vi.hoisted(() => {
  const subs = new Map();
  return {
    subs,
    subscribe(event, cb) {
      if (!subs.has(event)) subs.set(event, []);
      subs.get(event).push(cb);
    },
    unsubscribe() {},
    publish(event, data) {
      for (const cb of subs.get(event) || []) cb(data);
    },
  };
});
const slotOf = vi.hoisted(() => ({ slot: null }));
vi.mock('../index.js', () => ({ setMainContentUIInstance: () => {}, getClientModuleEventBus: () => bus }));
vi.mock('../../../app/core/centralRegistry.js', () => ({ centralRegistry: {} }));
vi.mock('../../../app/config/docsBase.js', () => ({ docsBase: '' }));
vi.mock('../../commonUI/checksLine.js', () => ({ mountChecksLine: () => ({ dispose() {} }) }));
vi.mock('./offerTabMarker.js', () => ({ createOfferTabMarker: () => ({ dispose() {} }) }));

import MainContentUI from './mainContentUI.js';
import { setSlotRulesPending, rulesPendingText } from '../../commonUI/rulesPendingNotice.js';

const BAKING = 'Baking Adventure';

/** A bare panel: the real prototype, a fake status element and button, and a messageHandler with `slot`. */
function panel(slot = null) {
  const ui = Object.create(MainContentUI.prototype);
  ui.statusIndicator = { textContent: '', style: {}, title: '' };
  ui.connectButton = { textContent: '' };
  ui.messageHandler = { getClientSlot: () => slot };
  ui._connectionDetail = '';
  return ui;
}

describe('MainContentUI status line while the slot rules are pending (sdc-waiting-screen-2 (b))', () => {
  afterEach(() => setSlotRulesPending(null));

  it('logged in, the logged-in wait: "Logged in; waiting for <game> rules", Disconnect, the notice text as tooltip', () => {
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    const ui = panel(2);
    ui.setConnectionState('connecting');
    expect(ui.statusIndicator.textContent).toBe(`Logged in; waiting for ${BAKING} rules`);
    expect(ui.statusIndicator.title).toBe(rulesPendingText({ game: BAKING, kind: 'wait' }));
    expect(ui.connectButton.textContent).toBe('Disconnect');
    expect(ui._connectionState).toBe('connecting'); // the toggle still disconnects (it reads the state)
  });

  it.each(['builder', 'overlay'])('logged in, a %s build: "Logged in; loading <game> rules..."', (kind) => {
    setSlotRulesPending({ game: BAKING, kind });
    const ui = panel(1);
    ui.setConnectionState('connecting');
    expect(ui.statusIndicator.textContent).toBe(`Logged in; loading ${BAKING} rules...`);
  });

  // sdc-waiting-screen-3 (d): the 'lookup' state carried across a reconnect has no game yet. Mutant: drop the
  // lookup branch → "Logged in; loading rules..." (red).
  it("logged in, the carried lookup (game null): \"Logged in; looking for this room's rules...\", no 'null'", () => {
    setSlotRulesPending({ game: null, kind: 'lookup' });
    const ui = panel(1);
    ui.setConnectionState('connecting');
    expect(ui.statusIndicator.textContent).toBe("Logged in; looking for this room's rules...");
    expect(ui.statusIndicator.title).toBe(rulesPendingText({ game: null, kind: 'lookup' }));
    expect(ui.statusIndicator.title).not.toMatch(/null|undefined|  /);
    // Before login (the usual case: a socket reopen resets the slot) it is plain "Connecting...".
    const before = panel(null);
    before.setConnectionState('connecting');
    expect(before.statusIndicator.textContent).toBe('Connecting...');
  });

  it('pending but NOT logged in yet (between RoomInfo and Connected): still "Connecting..."', () => {
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    const ui = panel(null);
    ui.setConnectionState('connecting');
    expect(ui.statusIndicator.textContent).toBe('Connecting...');
    expect(ui.connectButton.textContent).toBe('Cancel');
  });

  it('the rules load (pending cleared, then game:connected): back to "Connected"', () => {
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    const ui = panel(1);
    ui.setConnectionState('connecting');
    setSlotRulesPending(null);
    ui.updateConnectionStatus(ui._connectionState); // the client:slotRulesPendingCleared repaint
    expect(ui.statusIndicator.textContent).toBe('Connecting...');
    ui.setConnectionState('connected'); // game:connected
    expect(ui.statusIndicator.textContent).toBe('Connected');
    expect(ui.statusIndicator.title).toBe('');
  });

  it('a disconnect or an error is never dressed as the wait', () => {
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    const ui = panel(1);
    ui.setConnectionState('disconnected');
    expect(ui.statusIndicator.textContent).toBe('Not Connected');
    ui.setConnectionState('error', 'boom');
    expect(ui.statusIndicator.textContent).toBe('boom');
  });

  it('the real constructor subscribes: client:slotLoggedIn and the pending events repaint the line', () => {
    vi.stubGlobal('window', {});
    const ui = new MainContentUI({ on() {}, element: {} }, {});
    ui.statusIndicator = { textContent: '', style: {}, title: '' };
    ui.connectButton = { textContent: '' };
    vi.unstubAllGlobals();
    ui.setConnectionState('connecting');
    // RoomInfo: the wait starts, not logged in yet.
    setSlotRulesPending({ game: BAKING, kind: 'overlay' });
    bus.publish('client:slotRulesPending', { game: BAKING, kind: 'overlay' });
    expect(ui.statusIndicator.textContent).toBe('Connecting...');
    // The Connected arrives during the build.
    slotOf.slot = 1;
    bus.publish('client:slotLoggedIn', { slot: 1, team: 0, game: BAKING });
    expect(ui.statusIndicator.textContent).toBe(`Logged in; loading ${BAKING} rules...`);
    // No rules came: the wait.
    setSlotRulesPending({ game: BAKING, kind: 'wait' });
    bus.publish('client:slotRulesPending', { game: BAKING, kind: 'wait' });
    expect(ui.statusIndicator.textContent).toBe(`Logged in; waiting for ${BAKING} rules`);
    // The player loads them: cleared, then game:connected.
    setSlotRulesPending(null);
    bus.publish('client:slotRulesPendingCleared', {});
    bus.publish('game:connected', { slot: 1, team: 0, players: [{ slot: 1, name: 'Baker' }] });
    expect(ui.statusIndicator.textContent).toBe('Connected');
    slotOf.slot = null;
  });
});

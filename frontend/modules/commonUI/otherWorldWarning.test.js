/** The question before a person loads rules that are not the connected slot's (⚖ the maintainer 2026-12-19). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  confirmRulesLoad, otherWorldQuestion, otherWorldText, setConnectedSlotSource, OTHER_WORLD_OVERLAY_CLASS,
} from './otherWorldWarning.js';

const doc = (over = {}) => ({
  game_name: 'Maze', seed_name: '77', player_names: { 1: 'Ann', 2: 'Ben' }, world: { 1: { game: 'Maze' }, 2: { game: 'Maze' } }, ...over,
});
const ben = (over = {}) => ({
  name: 'Ben', game: 'Maze', seed: '77', waitingForRules: false, loaded: null, disconnect: vi.fn(), ...over,
});

describe('when it asks', () => {
  const asks = (slot, rules, player) => otherWorldQuestion(slot, rules, player);

  it('not when logged out, not for a load without rules, not for the slot\'s own world', () => {
    expect(asks(null, doc(), 1)).toBeNull();
    expect(asks(ben(), undefined, 1)).toBeNull();
    expect(asks(ben(), doc(), 2)).toBeNull();
  });

  it('for another player, another game, another room', () => {
    expect(asks(ben(), doc(), '1')).toEqual({ load: { name: 'Ann', game: 'Maze' }, otherRoom: false });
    expect(asks(ben(), doc({ world: { 2: { game: 'Chess' } } }), 2)).toEqual({ load: { name: 'Ben', game: 'Chess' }, otherRoom: false });
    expect(asks(ben(), doc({ seed_name: '78' }), 2)).toEqual({ load: { name: 'Ben', game: 'Maze' }, otherRoom: true });
  });

  it('what is not known is no difference', () => {
    const nameless = doc({ player_names: undefined });
    expect(asks(ben(), nameless, 1)).toBeNull();
    expect(asks(ben(), doc({ seed_name: '' }), 2)).toBeNull();
    expect(asks(ben({ seed: null }), doc(), 2)).toBeNull();
    expect(asks(ben(), { ...nameless, seed_name: '78' }, 1).load.name).toBe('Player 1');
  });

  it('not again for the world the page already shows', () => {
    const loaded = { rulesData: doc(), playerId: '1' };
    expect(asks(ben({ loaded }), doc(), '1')).toBeNull();
    expect(asks(ben({ loaded }), doc({ seed_name: '78' }), '1')).not.toBeNull();
    expect(asks(ben({ loaded: { rulesData: doc(), playerId: '2' } }), doc(), '1')).not.toBeNull();
  });

  it('while the client waits for this slot\'s rules: only another game, or a document that holds the slot elsewhere', () => {
    const waiting = ben({ waitingForRules: true });
    const local = doc({ seed_name: '1', player_names: { 1: 'Player1' }, world: { 1: { game: 'Maze' } } });
    expect(asks(waiting, local, 1)).toBeNull();
    expect(asks(ben(), local, 1)).not.toBeNull();
    expect(asks(waiting, doc({ seed_name: '78' }), 2)).toBeNull();
    expect(asks(waiting, doc(), 1)).not.toBeNull();
    expect(asks(waiting, { ...local, world: { 1: { game: 'Chess' } } }, 1)).not.toBeNull();
  });
});

describe('the words', () => {
  const words = (rules, player) => otherWorldText(ben(), otherWorldQuestion(ben(), rules, player));

  it('another player', () => {
    expect(words(doc({ world: { 1: { game: 'Chess' } } }), 1)).toEqual({
      title: "Load another player's world?",
      text: "You're connected to the server as Ben (Maze). This would load Ann (Chess). If you stay connected, checks you "
        + "make there can be sent to the server as Ben's checks, and that can't be undone.",
      cancel: 'Cancel', disconnect: 'Disconnect and load', load: 'Load anyway',
    });
  });

  it('another room', () => {
    expect(words(doc({ seed_name: '78' }), 2).text).toContain('This would load Ben (Maze) from another room. If you stay');
  });
});

describe('the window', () => {
  // The few DOM calls the window makes.
  let body; let listeners;
  const element = (tag) => {
    const el = {
      tag, style: {}, attributes: {}, children: [], listeners: {}, textContent: '', parent: null,
      setAttribute(k, v) { el.attributes[k] = v; },
      addEventListener(type, fn) { el.listeners[type] = fn; },
      append(...kids) { for (const k of kids) { k.parent = el; el.children.push(k); } },
      contains(other) { return other === el || el.children.some((k) => k.contains(other)); },
      remove() { el.parent?.children.splice(el.parent.children.indexOf(el), 1); },
      focus() { globalThis.document.activeElement = el; fire('focusin', { target: el }); },
    };
    return el;
  };
  const fire = (type, event) => { for (const [t, fn] of [...listeners]) if (t === type) fn(event); };
  const overlays = () => body.children.filter((c) => c.className === OTHER_WORLD_OVERLAY_CLASS);
  const buttons = () => overlays()[0].children[0].children[2].children;
  const press = (choice) => buttons().find((b) => b.attributes['data-choice'] === choice).listeners.click();
  let slot;

  beforeEach(() => {
    body = element('body');
    listeners = [];
    vi.stubGlobal('document', {
      body, createElement: element,
      addEventListener: (type, fn) => listeners.push([type, fn]),
      removeEventListener: (type, fn) => { listeners = listeners.filter(([t, f]) => t !== type || f !== fn); },
    });
    slot = ben();
    setConnectedSlotSource(() => slot);
  });
  afterEach(() => { setConnectedSlotSource(null); vi.unstubAllGlobals(); });

  it('answers at once, without a window, when there is nothing to ask', () => {
    expect(confirmRulesLoad(doc(), 2)).toBe(true);
    slot = null;
    expect(confirmRulesLoad(doc(), 1)).toBe(true);
    setConnectedSlotSource(null);
    expect(confirmRulesLoad(doc(), 1)).toBe(true);
    expect(overlays()).toHaveLength(0);
  });

  it.each([['cancel', false, 0], ['load', true, 0], ['disconnect', true, 1]])('%s', async (choice, loads, disconnects) => {
    const answer = confirmRulesLoad(doc(), 1);
    expect(overlays()).toHaveLength(1);
    expect(document.activeElement.attributes['data-choice']).toBe('cancel');
    press(choice);
    expect(await answer).toBe(loads);
    expect(slot.disconnect).toHaveBeenCalledTimes(disconnects);
    expect(overlays()).toHaveLength(0);
    expect(listeners).toEqual([]);
  });

  it('Escape and a click outside are Cancel; a click inside is nothing', async () => {
    const byKey = confirmRulesLoad(doc(), 1);
    fire('keydown', { key: 'Escape', stopPropagation() {} });
    expect(await byKey).toBe(false);
    const byClick = confirmRulesLoad(doc(), 1);
    const [overlay] = overlays();
    overlay.listeners.click({ target: overlay.children[0] });
    expect(overlays()).toHaveLength(1);
    overlay.listeners.click({ target: overlay });
    expect(await byClick).toBe(false);
  });

  it('a second load cancels the first question: never two windows', async () => {
    const first = confirmRulesLoad(doc(), 1);
    const second = confirmRulesLoad(doc(), 1);
    expect(overlays()).toHaveLength(1);
    expect(await first).toBe(false);
    expect(confirmRulesLoad(doc(), 2)).toBe(true); // a load that needs no question replaces it too
    expect(await second).toBe(false);
    expect(overlays()).toHaveLength(0);
  });

  it('another window opened under it does not get the keys; it has the focus afterwards', async () => {
    const answer = confirmRulesLoad(doc(), 1);
    const under = element('button');
    body.append(under);
    under.focus();
    expect(document.activeElement.attributes['data-choice']).toBe('cancel');
    press('cancel');
    expect(await answer).toBe(false);
    expect(document.activeElement).toBe(under);
  });

  it('the connection drops while it is open: the window stays, and Load anyway loads', async () => {
    const answer = confirmRulesLoad(doc(), 1);
    const before = slot;
    slot = null;
    expect(overlays()).toHaveLength(1);
    slot = before; // reconnected
    press('load');
    expect(await answer).toBe(true);
    expect(before.disconnect).not.toHaveBeenCalled();
  });
});

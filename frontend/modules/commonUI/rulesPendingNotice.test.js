/**
 * The waiting state's flag and notice (sdc-waiting-screen item 1, design A).
 *
 * Mutants: make `clearRulesPendingNotice` unhide everything it finds hidden (not only what it hid) and the
 * "restores only what it touched" row goes red; drop the re-create when an `empty` host lost the notice and the
 * "a list host that empties itself" row does; make the text ignore `kind` and the per-kind row does.
 */
import { describe, it, expect, afterEach } from 'vitest';
import {
  getSlotRulesPending, setSlotRulesPending, rulesPendingText, showRulesPendingNotice, clearRulesPendingNotice,
  RULES_PENDING_EVENTS,
} from './rulesPendingNotice.js';
import { fakeDocument, el, notices } from './rulesPendingNotice.testkit.js';

afterEach(() => setSlotRulesPending(null));

describe('the slot-rules-pending flag', () => {
  it('set, read, cleared; the events are the two the client publishes', () => {
    expect(getSlotRulesPending()).toBe(null);
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    expect(getSlotRulesPending()).toEqual({ game: 'Baking Adventure', kind: 'wait' });
    setSlotRulesPending(null);
    expect(getSlotRulesPending()).toBe(null);
    expect(RULES_PENDING_EVENTS).toEqual(['client:slotRulesPending', 'client:slotRulesPendingCleared']);
  });

  it('the text names the game and says why, per kind', () => {
    const wait = rulesPendingText({ game: 'Baking Adventure', kind: 'wait' });
    expect(wait).toMatch(/^This room's Baking Adventure rules are not loaded yet\. The server did not send them: load this room's rules\.json \(the Files panel\)\./);
    expect(rulesPendingText({ game: 'APCalc', kind: 'builder' })).toContain("building them from the server's data");
    expect(rulesPendingText({ game: 'X', kind: 'overlay' })).toContain("applying the server's data");
    // sdc-waiting-screen-3 (d): the carried lookup has no game. Mutant: drop its branch → "building them" (red).
    const lookup = rulesPendingText({ game: null, kind: 'lookup' });
    expect(lookup).toMatch(/^This room's rules are not loaded yet\. The client is looking for this room's rules\. /);
    expect(lookup).not.toMatch(/null|undefined|  /);
    for (const kind of ['wait', 'builder', 'overlay', 'lookup']) {
      expect(rulesPendingText({ game: 'X', kind })).toContain("The rules loaded before are not this slot's, so they are not listed here.");
    }
  });
});

describe('the notice keeps the skeleton', () => {
  it('hides / covers / empties only what it is given, and restores only what it touched', () => {
    const doc = fakeDocument();
    const host = el(doc, 'host');
    const section = el(doc, 'section', host);
    const content = el(doc, 'content', section);
    el(doc, 'boot-loc', content);
    const already = el(doc, 'already', host);
    already.hidden = true; // hidden by the panel itself: not the notice's to show again
    const canvas = el(doc, 'canvas', host);
    canvas.style.visibility = 'visible';

    showRulesPendingNotice(host, { empty: [content], hide: [section, already], cover: [canvas] },
      { game: 'G', kind: 'wait' });
    showRulesPendingNotice(host, { empty: [content], hide: [section, already], cover: [canvas] },
      { game: 'G', kind: 'wait' }); // idempotent
    expect(notices(host)).toHaveLength(1);
    expect(host.children[0].className).toBe('rules-pending-notice');
    expect(content.children).toHaveLength(0);
    expect(host.querySelector('#boot-loc')).toBe(null);
    expect(section.hidden).toBe(true);
    expect(canvas.style.visibility).toBe('hidden');
    // The skeleton is still there.
    expect(host.querySelector('#section')).toBe(section);
    expect(host.querySelector('#content')).toBe(content);

    clearRulesPendingNotice(host);
    expect(notices(host)).toHaveLength(0);
    expect(section.hidden).toBe(false);
    expect(already.hidden).toBe(true);
    expect(canvas.style.visibility).toBe('visible');
    clearRulesPendingNotice(host); // a second clear is a no-op
    expect(section.hidden).toBe(false);
  });

  it('a list host that empties itself gets the notice back on the next show; the text follows the state', () => {
    const doc = fakeDocument();
    const grid = el(doc, 'grid');
    showRulesPendingNotice(grid, { empty: [grid] }, { game: 'G', kind: 'builder' });
    showRulesPendingNotice(grid, { empty: [grid] }, { game: 'G', kind: 'wait' });
    expect(notices(grid)).toHaveLength(1);
    expect(grid.textContent).toContain('The server did not send them');
  });

  it('a host that never showed the notice is not touched by a clear', () => {
    const doc = fakeDocument();
    const host = el(doc, 'host');
    const hiddenByPanel = el(doc, 'x', host);
    hiddenByPanel.hidden = true;
    clearRulesPendingNotice(host);
    clearRulesPendingNotice(null);
    expect(hiddenByPanel.hidden).toBe(true);
  });

  it('overlay: the notice sits over the host instead of in its flow', () => {
    const doc = fakeDocument();
    const host = el(doc, 'host');
    const n = showRulesPendingNotice(host, { overlay: true }, { game: 'G', kind: 'wait' });
    expect(n.style.position).toBe('absolute');
    expect(n.style.zIndex).toBe('1001');
  });
});

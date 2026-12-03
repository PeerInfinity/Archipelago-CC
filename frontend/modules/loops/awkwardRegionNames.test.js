/**
 * The Loops panel's region XP display with region NAMES that are not CSS-safe (sdc-client-cleanups).
 *
 * `LoopUI._updateRegionXPDisplay` looked its block up with `.loop-region-block[data-region="${regionName}"]`. For
 * undertale's committed region `Papyrus" Home` that is a SyntaxError, and a backslash name matched nothing. The
 * neighbouring `[data-region-instance]` lookup (:2153) already used `CSS.escape`. Now this one does too.
 *
 * Mutant (red): drop the `CSS.escape` in `_updateRegionXPDisplay` → every quoted/backslash row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LoopUI } from './loopUI.js';
import loopState from './loopStateSingleton.js';
import { fakeDocument, el, installGlobals, AWKWARD_NAMES } from '../commonUI/cssSelectorDom.testkit.js';

let restore;
afterEach(() => { restore?.(); vi.restoreAllMocks(); });

describe('Loops panel region XP: names that are not CSS-safe (sdc-client-cleanups)', () => {
  it.each(AWKWARD_NAMES)('_updateRegionXPDisplay(%j) updates that block\'s header and no other', (region) => {
    const doc = fakeDocument();
    restore = installGlobals(doc);
    const root = el(doc, doc.body, 'div', 'loops-panel');
    const texts = new Map(AWKWARD_NAMES.map((r) => {
      const block = el(doc, root, 'div', 'loop-region-block');
      block.dataset.region = r;
      return [r, el(doc, block, 'span', 'region-header-xp-text')];
    }));
    vi.spyOn(loopState, 'getRegionXP').mockImplementation((r) => (r === region ? { xp: 5, xpForNextLevel: 10, level: 2 } : null));
    const ui = Object.create(LoopUI.prototype);
    ui.rootElement = root;
    expect(() => ui._updateRegionXPDisplay(region)).not.toThrow();
    expect(texts.get(region).textContent).toBe('5 / 10 XP');
    expect([...texts.values()].filter((t) => t.textContent).length).toBe(1);
  });
});

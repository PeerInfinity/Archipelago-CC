/**
 * The Region Map's waiting state (sdc-waiting-screen item 1): while this slot's rules are pending, the map builds no
 * model from the loaded (boot) rules (`_rulesOf` → null) and the notice covers the canvas (visibility only: the
 * canvas keeps its box); cleared, the map reads the loaded rules again and the canvas shows.
 *
 * Mutant: delete the pending gate in `_rulesOf` and the pending rows get the boot rules back.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, notices } from '../commonUI/rulesPendingNotice.testkit.js';

const raw = vi.hoisted(() => ({ doc: null }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getStaticData: () => null, getLatestStateSnapshot: () => null },
  getLastRawJsonData: () => (raw.doc ? { rawJsonData: raw.doc, selectedPlayerInfo: { playerId: '1' } } : null),
}));

const { RegionMapUI } = await import('./regionMapUI.js');

function panel() {
  const doc = fakeDocument();
  const p = Object.create(RegionMapUI.prototype);
  p.wrap = doc.createElement('div');
  p.canvas = doc.createElement('canvas');
  p.wrap.appendChild(p.canvas);
  return p;
}

afterEach(() => { setSlotRulesPending(null); raw.doc = null; });

describe("Region Map while this slot's rules are pending", () => {
  it.each(['builder', 'overlay', 'wait'])('%s: no rules for the model, the notice over a covered canvas', (kind) => {
    raw.doc = { game_name: 'Adventure', regions: { 1: { 'Adventure Boot Region': {} } } };
    const p = panel();
    setSlotRulesPending({ game: 'Baking Adventure', kind });
    expect(p._rulesOf()).toBe(null);
    p._applyRulesPending();
    p._applyRulesPending();
    expect(notices(p.wrap)).toHaveLength(1);
    expect(p.wrap.children[0].style.position).toBe('absolute');
    expect(p.canvas.style.visibility).toBe('hidden');
    expect(p.wrap.children).toContain(p.canvas);
  });

  it('cleared: the loaded rules are read again, the notice gone, the same canvas shown', () => {
    const p = panel();
    const canvas = p.canvas;
    setSlotRulesPending({ game: 'Baking Adventure', kind: 'wait' });
    p._applyRulesPending();
    setSlotRulesPending(null);
    raw.doc = { game_name: 'Baking Adventure' };
    p._applyRulesPending();
    expect(p._rulesOf()).toEqual({ rules: raw.doc, playerId: '1' });
    expect(notices(p.wrap)).toHaveLength(0);
    expect(p.canvas).toBe(canvas);
    expect(canvas.style.visibility).toBe('');
  });
});

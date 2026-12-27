/** A click in the Spoiler Checklist in Loop mode: nothing, and the panel says so. */
import { it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getStaticData: () => null } }));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../commonUI/index.js', () => ({ default: {}, debounce: (f) => f }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null, getCrossPlayerItemSync: () => null }));
vi.mock('./crossPlayerItemSync.js', () => ({ compareSphereIndex: () => 0 }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined } }));

const { SpoilerChecklistUI } = await import('./spoilerChecklistUI.js');
const CA = await import('../regionView/clickActions.js');

let on;
beforeEach(() => {
  on = true;
  CA.setLoopRules({ isOn: () => on, exitIsFree: () => true, hasFreeExits: () => true, queueCheck: () => undefined });
});
afterEach(() => CA.resetClickActionsForTests());

it('switched off; the line goes with the next click that counts', () => {
  const sent = [];
  const ui = Object.assign(Object.create(SpoilerChecklistUI.prototype), { dispatcher: { publish: (...a) => sent.push(a) }, refusalLine: { style: {}, textContent: '' } });
  expect(ui.handleLocationClick('L', 'R')).toBe(false);
  expect([sent, ui.refusalLine.textContent, ui.refusalLine.style.display]).toEqual([[], CA.CHECKS_BY_THE_QUEUE, 'block']);
  on = false;
  ui.handleLocationClick('L', 'R');
  expect(ui.refusalLine.style.display).toBe('none');
  expect(sent).toEqual([['user:locationCheck', { locationName: 'L', regionName: 'R', originator: 'SpoilerChecklistClick' }, { initialTarget: 'bottom' }]]);
});

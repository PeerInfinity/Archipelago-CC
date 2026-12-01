/**
 * The Dungeons panel's waiting state (sdc-waiting-screen item 1): while this slot's rules are pending, the REAL
 * `renderAllDungeons` lists none of the loaded (boot) rules' dungeons and shows the notice; once cleared, the same
 * container lists the slot's dungeons.
 *
 * Mutant: delete the `getSlotRulesPending()` gate in `renderAllDungeons` and the pending rows list the boot dungeon.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { setSlotRulesPending } from '../commonUI/rulesPendingNotice.js';
import { fakeDocument, notices } from '../commonUI/rulesPendingNotice.testkit.js';

let snapshot = null;
let staticData = null;
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async () => undefined } }));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: { getLatestStateSnapshot: () => snapshot, getStaticData: () => staticData },
}));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../commonUI/index.js', () => ({ default: {}, debounce: (f) => f, renderLogicTree: () => null }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null }));

const { DungeonUI } = await import('./dungeonUI.js');

function loadRules(names) {
  staticData = { dungeons: new Map(names.map((name) => [name, { name, regions: [] }])) };
  snapshot = {};
}
function panel() {
  const ui = Object.create(DungeonUI.prototype);
  Object.assign(ui, {
    isInitialized: true,
    rootElement: { querySelector: () => ({ value: '' }) },
    dungeonsContainer: fakeDocument().createElement('div'),
    dungeonStates: {},
    // The block builder is not under test: a block names its dungeon.
    buildDungeonBlock: (dungeon) => {
      const b = fakeDocument().createElement('div');
      b.className = 'dungeon-block';
      b.textContent = dungeon.name;
      return b;
    },
  });
  return ui;
}
const blocks = (c) => c.children.filter((x) => x.className === 'dungeon-block').map((b) => b.textContent);

afterEach(() => setSlotRulesPending(null));

describe("Dungeons panel while this slot's rules are pending", () => {
  it.each(['builder', 'overlay', 'wait'])('%s: the notice, and no boot dungeon', (kind) => {
    loadRules(['Adventure Boot Dungeon']);
    const ui = panel();
    setSlotRulesPending({ game: 'A Link to the Past', kind });
    ui.renderAllDungeons();
    expect(notices(ui.dungeonsContainer)).toHaveLength(1);
    expect(blocks(ui.dungeonsContainer)).toEqual([]);
    expect(ui.dungeonsContainer.textContent).not.toContain('Boot Dungeon');
  });

  it("after the load: the same container lists the slot's dungeons, no notice", () => {
    loadRules(['Adventure Boot Dungeon']);
    const ui = panel();
    const c = ui.dungeonsContainer;
    setSlotRulesPending({ game: 'A Link to the Past', kind: 'wait' });
    ui.renderAllDungeons();
    setSlotRulesPending(null);
    loadRules(['Eastern Palace', 'Desert Palace']);
    ui.renderAllDungeons();
    expect(ui.dungeonsContainer).toBe(c);
    expect(notices(c)).toHaveLength(0);
    expect(blocks(c)).toEqual(['Eastern Palace', 'Desert Palace']);
  });
});

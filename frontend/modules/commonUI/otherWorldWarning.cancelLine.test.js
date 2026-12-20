/** Cancel in "Load another player's world?": Presets and a tutorial step say "Load cancelled." and publish nothing. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

var answer;
vi.mock('./otherWorldWarning.js', () => ({ confirmRulesLoad: () => answer }));

const { PresetUI } = await import('../presets/presetUI.js');
const { buildContext } = await import('../tutorials/tutorialContext.js');

const RULES = { game_name: 'Maze', player_names: { 1: 'Ann' } };
let published; let status; let eventBus;

beforeEach(() => {
  answer = Promise.resolve(false);
  published = [];
  status = { innerHTML: '' };
  eventBus = { publish: (event) => { published.push(event); }, subscribe: () => () => {} };
  vi.stubGlobal('document', { getElementById: (id) => (id === 'preset-status' ? status : null) });
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => RULES }));
});
afterEach(() => vi.unstubAllGlobals());

const loads = () => published.filter((event) => event === 'files:jsonLoaded').length;

describe('the cancel line', () => {
  it('Presets: an own file', async () => {
    const panel = { componentState: {}, eventBus };
    await PresetUI.prototype.processManuallyLoadedRules.call(panel, RULES, 'x_rules.json', '1');
    expect(status.innerHTML).toContain('Load cancelled.');
    expect(panel.componentState).toEqual({});
    expect(loads()).toBe(0);
  });

  it('Presets: a listed preset', async () => {
    const panel = {
      componentState: {}, eventBus, _loadIdCounter: 0, _inflightLoad: null, escapeHtml: String,
      resolvePlayerIdInteractive: async () => '1',
    };
    await PresetUI.prototype.loadRulesFile.call(panel, 'maze', 'AP_1', 'AP_1_rules.json', '1');
    expect(status.innerHTML).toContain('Load cancelled.');
    expect(panel.componentState).toEqual({});
    expect(loads()).toBe(0);
  });

  it('a tutorial step fails with it, and asks again when it is done again', async () => {
    const ctx = buildContext({ eventBus });
    await expect(ctx.loadRulesPath('./x.json')).rejects.toThrow(/^Load cancelled\.$/);
    expect(loads()).toBe(0);
    let asked = 0;
    answer = { then: (resolve) => { asked++; resolve(false); } };
    await expect(ctx.loadRulesPath('./x.json')).rejects.toThrow('Load cancelled.');
    expect(asked).toBe(1);
  });
});

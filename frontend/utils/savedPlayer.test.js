/** The player stored in a saved file (⚖ the maintainer 2026-12-16): what saving writes, and page start's use of it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SAVED_PLAYER_KEY, readSavedPlayer, storeSavedPlayer } from './savedPlayer.js';
import { loadCombinedModeData } from '../app/mode/modeDataLoader.js';

const rulesConfig = { player_names: { 1: 'One', 2: 'Two' } };
const loadedAs = (playerId) => ({ selectedPlayerInfo: { playerId } });

describe('saving', () => {
  const saved = (data, world) => { storeSavedPlayer(data, world); return data; };

  it('stores the loaded player beside the rules, and reading gives it back', () => {
    const file = JSON.parse(JSON.stringify(saved({ rulesConfig }, loadedAs(2))));
    expect(file).toEqual({ rulesConfig, [SAVED_PLAYER_KEY]: '2' });
    expect(readSavedPlayer(file)).toBe('2');
  });

  it('adds nothing without rules, or before a world is loaded', () => {
    for (const data of [{}, { userSettings: {} }, { rulesConfig: undefined }]) {
      expect(saved({ ...data }, loadedAs('2'))).toEqual(data);
    }
    expect(saved({ rulesConfig }, null)).toEqual({ rulesConfig });
    expect(saved({ rulesConfig }, {})).toEqual({ rulesConfig });
  });
});

describe('page start with a saved mode', () => {
  const quiet = { info() {}, warn() {}, error() {}, debug() {} };
  const otherRules = { player_names: { 1: 'Other' } };
  let store;
  const start = async (blob, search = '') => {
    store.archipelagoToolSuite_modeData_default = JSON.stringify(blob);
    const { combinedModeData } = await loadCombinedModeData({
      urlParams: new URLSearchParams(`mode=default${search}`),
      modesConfig: { default: { rulesConfig: { path: './x_rules.json', enabled: true } } },
      currentActiveMode: 'default',
      skipLocalStorageLoad: false,
      fetchJson: async (path) => (path.endsWith('_rules.json') ? otherRules : null),
      log() {},
      logger: quiet,
      isValidLayoutObject: () => true,
      getDefaultLayoutConfig: () => ({}),
    });
    return combinedModeData;
  };

  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', { getItem: (key) => store[key] ?? null, setItem() {}, removeItem() {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('its rules open as the stored player', async () => {
    const data = await start({ rulesConfig, savedPlayerId: '2' });
    expect(data.rulesConfig).toEqual(rulesConfig);
    expect(data.playerId).toBe('2');
  });

  it('an older mode, and a player its rules do not have: no player is named, as before', async () => {
    expect((await start({ rulesConfig })).playerId).toBeUndefined();
    expect((await start({ rulesConfig, savedPlayerId: '7' })).playerId).toBeUndefined();
  });

  it('?player= wins over the stored player', async () => {
    expect((await start({ rulesConfig, savedPlayerId: '2' }, '&player=1')).playerId).toBe(1);
  });

  it('rules from the address or from the mode\'s file do not take the stored player', async () => {
    const fromAddress = await start({ rulesConfig, savedPlayerId: '2' }, '&rules=./y_rules.json');
    expect(fromAddress.rulesConfig).toEqual(otherRules);
    expect(fromAddress.playerId).toBeUndefined();
    const withoutRules = await start({ savedPlayerId: '2' });
    expect(withoutRules.rulesConfig).toEqual(otherRules);
    expect(withoutRules.playerId).toBeUndefined();
  });
});

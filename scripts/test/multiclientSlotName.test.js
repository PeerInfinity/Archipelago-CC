/**
 * The multiclient spec's slot name (sdc-client-cleanups): `resolveMulticlientSlotName` over the COMMITTED presets,
 * plus a fake reader for the fallbacks.
 *
 * The defect: `test_json/e2e/multiclient.spec.js` hardcoded `playerName=Player1`, so alttp_vanilla (slot
 * "VanillaPlando") got InvalidSlot and its multiclient run had to be driven by hand.
 *
 * Mutants (each red): answer DEFAULT_SLOT_NAME always → the alttp_vanilla row; skip the env override → the env row;
 * read player_names["2"] (the wrong slot) → the multiworld row; let a blank TEST_PLAYER_NAME win → the blank-env row.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveMulticlientSlotName, presetRulesPath, DEFAULT_SLOT_NAME } from './multiclientSlotName.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SEED1 = 'AP_14089154938208861744';
const at = (game, env = {}) => resolveMulticlientSlotName({ game, seedId: SEED1, env, root: ROOT });

describe('multiclient spec slot name (sdc-client-cleanups)', () => {
  it('alttp_vanilla: the preset\'s slot, VanillaPlando (was InvalidSlot as Player1)', () => {
    expect(at('alttp_vanilla')).toMatchObject({ name: 'VanillaPlando', source: 'preset' });
  });

  it('adventure (the on-push job): still Player1, now read from its preset', () => {
    expect(at('adventure')).toMatchObject({ name: 'Player1', source: 'preset' });
  });

  it('multiworld: slot 1\'s name, not another slot\'s', () => {
    const doc = JSON.parse(fs.readFileSync(presetRulesPath('multiworld', SEED1, ROOT), 'utf8'));
    expect(Object.keys(doc.player_names).length).toBeGreaterThan(1);
    expect(at('multiworld')).toMatchObject({ name: doc.player_names['1'], source: 'preset' });
  });

  it('TEST_PLAYER_NAME wins over the preset', () => {
    expect(at('alttp_vanilla', { TEST_PLAYER_NAME: 'Someone Else' })).toMatchObject({ name: 'Someone Else', source: 'env' });
  });

  it('a blank TEST_PLAYER_NAME is ignored', () => {
    expect(at('alttp_vanilla', { TEST_PLAYER_NAME: '  ' })).toMatchObject({ name: 'VanillaPlando', source: 'preset' });
  });

  it('no preset doc: the Player1 default, naming why', () => {
    const r = at('no_such_game_dir');
    expect(r).toMatchObject({ name: DEFAULT_SLOT_NAME, source: 'default' });
    expect(r.detail).toContain('ENOENT');
  });

  it.each([
    ['unparsable', '{ not json'],
    ['no player_names', '{}'],
    ['no slot 1', '{"player_names":{"2":"P2"}}'],
    ['empty name', '{"player_names":{"1":""}}'],
  ])('%s: the Player1 default', (_label, text) => {
    const r = resolveMulticlientSlotName({ game: 'g', seedId: 's', env: {}, readFile: () => text });
    expect(r).toMatchObject({ name: DEFAULT_SLOT_NAME, source: 'default' });
  });

  it('every committed seed-1 preset resolves to its own player_names["1"] (the census behind the as-built)', () => {
    const presets = path.join(ROOT, 'frontend', 'presets');
    const rows = fs.readdirSync(presets)
      .filter((g) => fs.existsSync(presetRulesPath(g, SEED1, ROOT)))
      .map((g) => [g, at(g)]);
    expect(rows.length).toBeGreaterThan(100);
    for (const [g, r] of rows) expect(r.source, g).toBe('preset');
    const notPlayer1 = rows.filter(([, r]) => r.name !== 'Player1').map(([g, r]) => `${g}=${r.name}`);
    expect(notPlayer1).toContain('alttp_vanilla=VanillaPlando');
  });
});

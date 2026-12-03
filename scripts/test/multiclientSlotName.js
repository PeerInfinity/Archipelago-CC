/**
 * The slot the multiclient spec (`test_json/e2e/multiclient.spec.js`) connects both pages to (sdc-client-cleanups).
 *
 * The spec used to hardcode `playerName=Player1`, so a preset whose slot 1 has another name could not run under it:
 * the server answered InvalidSlot. alttp_vanilla is one (`VanillaPlando`). Now the name comes from, in order:
 *   1. `TEST_PLAYER_NAME`, when set and non-empty (a hand run, or a runner that knows better);
 *   2. the committed preset's rules doc, `frontend/presets/<game>/<seedId>/<seedId>_rules.json` → `player_names["1"]`,
 *      the slot the spec tests (the exporter writes it from the same multidata the server loads);
 *   3. `Player1`, the old default, when neither says otherwise (no doc, an unreadable doc, no slot-1 name).
 * The answer carries its source, so the spec can log where the name came from.
 */
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_SLOT_NAME = 'Player1';
export const TESTED_SLOT = '1';

/** The committed rules doc's path for a preset game directory and seed id. */
export function presetRulesPath(game, seedId, root = '.') {
  return path.join(root, 'frontend', 'presets', game, seedId, `${seedId}_rules.json`);
}

/**
 * @param {{ game: string, seedId: string, env?: Record<string, string|undefined>, root?: string,
 *           readFile?: (p: string) => string }} opts
 * @returns {{ name: string, source: 'env' | 'preset' | 'default', detail: string }}
 */
export function resolveMulticlientSlotName({ game, seedId, env = process.env, root = '.', readFile = (p) => fs.readFileSync(p, 'utf8') }) {
  const fromEnv = env.TEST_PLAYER_NAME;
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return { name: fromEnv, source: 'env', detail: 'TEST_PLAYER_NAME' };
  const rulesPath = presetRulesPath(game, seedId, root);
  let doc;
  try {
    doc = JSON.parse(readFile(rulesPath));
  } catch (e) {
    return { name: DEFAULT_SLOT_NAME, source: 'default', detail: `${rulesPath}: ${e.code ?? e.name}` };
  }
  const name = doc?.player_names?.[TESTED_SLOT];
  if (typeof name === 'string' && name !== '') return { name, source: 'preset', detail: `${rulesPath} player_names["${TESTED_SLOT}"]` };
  return { name: DEFAULT_SLOT_NAME, source: 'default', detail: `${rulesPath}: no player_names["${TESTED_SLOT}"]` };
}


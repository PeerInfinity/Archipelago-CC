/**
 * The saves Load Game reads: one storage entry per world, the last `KEPT_WORLDS` of them (⚖ the maintainer 2026-12-29,
 * 8e43eb30). A world is the rules' fingerprint AND the player: a multiworld file has one fingerprint for all its players.
 */
export const SAVE_PREFIX = 'archipelago_loop_state:';
export const KEPT_WORLDS = 20;

/** The entry of a world, or null while one of the two isn't known. */
export function saveKeyOf(rulesHash, playerId) {
  return rulesHash && playerId != null ? `${SAVE_PREFIX}${rulesHash}:${playerId}` : null;
}

/** The state saved under `key`, or null. */
export function readSave(key) {
  return JSON.parse(localStorage.getItem(key))?.state ?? null;
}

/** The game a stored entry is of, for its row in the Storage panel; undefined in a save from before the name was kept. */
export function savedGameOf(text) {
  return JSON.parse(text).game;
}

/**
 * Saves `state` under `key`, with the name of its game; the worlds saved longest ago go when there are too many. Throws
 * when the storage is full.
 */
export function writeSave(key, state, game, savedAt = Date.now()) {
  localStorage.setItem(key, JSON.stringify({ savedAt, game, state }));
  const others = Object.keys(localStorage).filter((k) => k.startsWith(SAVE_PREFIX) && k !== key);
  if (others.length < KEPT_WORLDS) return;
  const age = new Map(others.map((k) => [k, savedAtOf(k)]));
  others.sort((a, b) => age.get(b) - age.get(a));
  for (const k of others.slice(KEPT_WORLDS - 1)) localStorage.removeItem(k);
}

/** 0 (the oldest) for an entry that can't be read. */
function savedAtOf(key) {
  try { return Number(JSON.parse(localStorage.getItem(key)).savedAt) || 0; } catch { return 0; }
}

/**
 * The player a saved file was saved as (⚖ the maintainer 2026-12-16): a file that holds rules also names
 * the player whose world it was, and opens as that player. A file without the key opens as before.
 *
 * ⛔ The key is not `playerId`: page start reads that field of a saved mode whatever rules it loads, so a
 * `?rules=` address would open another world as the stored player.
 */
import { getPlayersFromRules } from './playerInference.js';

export const SAVED_PLAYER_KEY = 'savedPlayerId';

/**
 * Adds the player to data about to be saved. Without rules, or before a world is loaded, nothing is added.
 * @param {object} data - the selected data, edited in place
 * @param {{selectedPlayerInfo?: {playerId?: string|number}}|null} loadedWorld - getLastRawJsonData()
 */
export function storeSavedPlayer(data, loadedWorld) {
  const playerId = loadedWorld?.selectedPlayerInfo?.playerId;
  if (data.rulesConfig && playerId !== undefined && playerId !== null) data[SAVED_PLAYER_KEY] = String(playerId);
}

/**
 * The stored player, if the data's own rules have that player.
 * @param {object} data - a saved file or saved mode
 * @returns {string|null}
 */
export function readSavedPlayer(data) {
  const stored = data?.[SAVED_PLAYER_KEY];
  if (stored === undefined || stored === null) return null;
  const playerId = String(stored);
  return getPlayersFromRules(data.rulesConfig).some((player) => player.id === playerId) ? playerId : null;
}

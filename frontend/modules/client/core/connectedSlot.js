/**
 * The slot this client is logged in as, for the question before another world is loaded
 * (commonUI/otherWorldWarning.js). Reads the connection; changes nothing but what `disconnect` is asked to.
 */
import { getSlotRulesPending } from '../../commonUI/rulesPendingNotice.js';

/**
 * @param {object} messageHandler
 * @param {object} connection
 * @param {() => ({rawJsonData: object, selectedPlayerInfo: {playerId: string}}|null)} getLoaded - getLastRawJsonData
 * @returns {import('../../commonUI/otherWorldWarning.js').ConnectedSlot|null} null = not logged in
 */
export function connectedSlot(messageHandler, connection, getLoaded) {
  const slot = messageHandler.getClientSlot();
  if (slot === null || slot === undefined) return null;
  const info = messageHandler.slotInfo?.[String(slot)];
  const loaded = getLoaded();
  return {
    name: info?.name ?? messageHandler.clientSlotName ?? null,
    game: info?.game ?? messageHandler.clientGameName ?? null,
    seed: messageHandler.roomInfo?.seed_name || null,
    waitingForRules: getSlotRulesPending() !== null,
    loaded: loaded?.rawJsonData
      ? { rulesData: loaded.rawJsonData, playerId: loaded.selectedPlayerInfo?.playerId }
      : null,
    disconnect: () => connection.disconnect(),
  };
}

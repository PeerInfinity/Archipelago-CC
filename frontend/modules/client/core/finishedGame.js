// client/core/finishedGame.js
//
// Is the game on the page finished, and would connecting bring the server anything new?
// ⚖ the maintainer 2026-12-17: "Show the warning if the local data shows the game already completed. This doesn't
// require any information from the server." Finished = the goal is marked as reached, or every check is done.
// No question when there is nothing new to send ("Don't ask then"), judged from what this page remembers of its
// earlier connection.
//
// Nothing here looks at HOW a check was made (a player, a bot, the Spoiler Test): the same ruling forbids it.
//
// Pure functions only: the caller reads the loaded document and the snapshot, and remembers the earlier connection.

import { evaluateRuleWithInventory } from '../../shared/procgen/library.js';
import { deriveUpstreamGoal } from './upstreamGoal.js';

const present = (v) => v !== undefined && v !== null && v !== '';

/** A location id that names a real server location (0 and null are "none"; as offlineProgress.js). */
const realId = (id) => present(id) && Number(id) !== 0 && !Number.isNaN(Number(id));

function numberedLocations(doc, p) {
  const names = [];
  for (const region of Object.values(doc.regions?.[p] || {})) {
    for (const location of region?.locations || []) {
      if (location?.name && realId(location.id)) names.push(location.name);
    }
  }
  return names;
}

/**
 * Whether the goal is marked as reached: its event location is checked, or the goal rule holds over the items on
 * the page. A rule that holds with no items at all says nothing, and one that items cannot answer (it needs a
 * game's own code) is not a yes.
 */
function goalMarked(doc, p, checked, inventory, goalLocation) {
  if (goalLocation !== null && checked.has(goalLocation)) return true;
  const rule = doc.game_info?.[p]?.completion_condition;
  const progression = doc.progression_mapping?.[p] ?? null;
  const holds = (items) => evaluateRuleWithInventory(rule, items, p, null, progression);
  return holds(new Map()) === false && holds(new Map(Object.entries(inventory ?? {}))) === true;
}

/**
 * The game on the page.
 *
 * @param {object|null} doc - the loaded rules document (getLastRawJsonData().rawJsonData)
 * @param {string|number|null} player - the loaded player (selectedPlayerInfo.playerId)
 * @param {{checkedLocations?: Iterable<string>, inventory?: Object<string, number>}|null} snapshot
 * @returns {{finished: boolean, goal: boolean, allChecks: boolean, playerName: string|null}}
 */
export function pageGame(doc, player, snapshot) {
  const none = { finished: false, goal: false, allChecks: false, playerName: null };
  if (!doc || !present(player) || !snapshot) return none;
  const p = String(player);
  const checked = new Set(snapshot.checkedLocations || []);
  const goalLocation = deriveUpstreamGoal(doc, p).goal?.location ?? null;
  const goal = goalMarked(doc, p, checked, snapshot.inventory, goalLocation);
  const numbered = numberedLocations(doc, p);
  const allChecks = numbered.length > 0 && numbered.every((name) => checked.has(name));
  return { finished: goal || allChecks, goal, allChecks, playerName: doc.player_names?.[p] ?? `Player ${p}` };
}

/**
 * Whether connecting could bring a server something it does not have yet, as far as this page can know.
 *
 * `known` is what the page remembers of its earlier connection, or null. It counts only for the same server address,
 * seed and player. ⚠ A fresh room of the same seed at the same address looks like the old one (accepted as a rare gap).
 * A document without a seed describes no room: its checks are never sent (offlineProgress.js), so nothing is new.
 *
 * @param {object} doc
 * @param {string|number} player
 * @param {{checkedLocations?: Iterable<string>}} snapshot
 * @param {string} address - the server about to be connected to
 * @param {{address: string, seedName: string, player: string, names: Set<string>, goalOpen: boolean}|null} known
 *   names: checks the server confirmed or this page sent; goalOpen: the app can report this goal and has not
 */
export function hasSomethingNew(doc, player, snapshot, address, known) {
  if (!doc || !present(player) || !present(doc.seed_name)) return false;
  const p = String(player);
  const checked = new Set(snapshot?.checkedLocations || []);
  const same =
    !!known && known.address === address && known.seedName === String(doc.seed_name) && known.player === p;
  if (numberedLocations(doc, p).some((name) => checked.has(name) && !(same && known.names.has(name)))) return true;
  const goalLocation = deriveUpstreamGoal(doc, p).goal?.location ?? null;
  return goalLocation !== null && checked.has(goalLocation) && (!same || known.goalOpen);
}

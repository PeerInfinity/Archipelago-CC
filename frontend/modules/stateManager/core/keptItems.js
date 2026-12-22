/**
 * KEPT ITEMS: the items of offline checks the server does not have yet (⚖ the maintainer 2026-12-16).
 *
 * A connect replaces the inventory with the server's. The client names, in that same update, the checks made
 * offline that this room has and the server lacks (`payload.offline`, client/core/messageHandler.js). The
 * reachability pass then takes in each one that is in logic, with its item, the way it collects events: it starts
 * from the server's items, so an item never supports its own check, and what is not in logic stays away.
 * The locations are NOT marked checked: the server's confirmation does that.
 *
 * `sm.keptItems` (location → item) remembers what was taken in, so that the server's own copy is not added again.
 *
 * @module stateManager/core/keptItems
 */

import { forEachTiedOnce } from './creditTies.js';
import { autoCollectsEvent } from './eventKinds.js';

/** The item `location` gives THIS player, or null. An item without an id is null too: the server never returns one. */
function ownItem(sm, location) {
  const item = location?.item;
  if (typeof item?.name !== 'string') return null;
  if (item.player !== undefined && String(item.player) !== String(sm.playerId)) return null;
  return sm.itemData?.[item.name]?.id == null ? null : item.name;
}

/**
 * Takes the update's offline checks and opened things into account; the next reachability pass uses them up.
 *
 * Opened things (events the server does not know) are split by kind:
 * - `game_state` (a rock broken in Seedling): set again at once, in logic or not. The Seedling glue does exactly
 *   that right after every connect (flashPanel/seedlingRegionGlue.js), so the final state is the same.
 * - `substrate_state` (an ActionNodes "Knows: ..."): nothing sets it again, so it is taken in only when in logic.
 *
 * @param {Object} sm
 * @param {{checks?: string[], events?: string[]}|undefined} offline
 * @param {Array} [received] - the update's received items: a check whose item is among them is not offline any more
 */
export function beginKeptItems(sm, offline, received = []) {
  sm.keptItems = new Map();
  sm.offlineToTake = [];
  if (!offline) return;
  const returned = new Set((received ?? []).filter((d) => d?.fromOwnLocation).map((d) => d.locationNameToMark));
  for (const name of offline.checks ?? []) {
    const location = sm.locations.get(name);
    const item = ownItem(sm, location);
    if (item && !returned.has(name) && !sm.checkedLocations.has(name)) sm.offlineToTake.push({ name, location, item, event: false });
  }
  for (const name of offline.events ?? []) {
    const location = sm.locations.get(name);
    if (!location?.item?.name || autoCollectsEvent(location) || sm.checkedLocations.has(name)) continue;
    if (location.event_kind === 'game_state') {
      sm.checkedLocations.add(name);
      sm._addItemToInventory(location.item.name, 1);
    } else if (location.event_kind === 'substrate_state') {
      sm.offlineToTake.push({ name, location, item: location.item.name, event: true });
    }
  }
}

/**
 * One round of the reachability pass: takes in what is in logic now.
 * @returns {boolean} whether an item was added (the pass then goes on)
 */
export function takeOfflineInLogic(sm) {
  if (!sm.offlineToTake?.length) return false;
  let added = false;
  sm.offlineToTake = sm.offlineToTake.filter(({ name, location, item, event }) => {
    if (event && sm.checkedLocations.has(name)) return false; // its event's other place was taken in (creditTies.js)
    if (!sm.knownReachableRegions.has(location.region) || !sm.isLocationAccessible(location)) return true;
    sm._addItemToInventory(item, 1);
    if (event) sm.checkedLocations.add(name);
    else sm.keptItems.set(name, item);
    added = true;
    return false;
  });
  return added;
}

/** A check that gives its item now: true when that item is in the inventory already (its entry is used up). */
export function settleKept(sm, locationName) {
  return sm.keptItems?.delete(locationName) === true;
}

/**
 * A received item: true when it is the one kept for that place, so nothing is to be added. `fromOwnLocation` says the
 * item comes from our own slot's real location (a place NUMBER alone can be another slot's). When the server holds
 * another item there than our rules say, ours is taken off and the caller adds the server's.
 */
export function takeReceivedItem(sm, detail) {
  if (!detail?.fromOwnLocation) return false;
  const kept = sm.keptItems?.get(detail.locationNameToMark);
  if (kept === undefined) return false;
  sm.keptItems.delete(detail.locationNameToMark);
  if (kept === detail.itemName) return true;
  sm._removeItemFromInventory(kept, 1);
  return false;
}

/** The server holds another player's item at these places: nothing will come back for them, so the kept ones go. */
export function dropKept(sm, locationNames) {
  for (const name of locationNames ?? []) {
    const kept = sm.keptItems?.get(name);
    if (kept === undefined) continue;
    sm.keptItems.delete(name);
    sm._removeItemFromInventory(kept, 1);
  }
}

const worldKey = (sm) => {
  const p = String(sm.playerId);
  return JSON.stringify([sm.rules?.seed_name ?? null, p, sm.rules?.world?.[p]?.game ?? null]);
};

/**
 * What to carry into a load of the SAME world again (the client reloads the room's rules before login, to mark the
 * goal). Left out: what the new load gives by itself, the starting items and the collected events. The goal, until
 * now an ordinary event, is thereby left out too.
 */
export function captureCarry(sm) {
  if (!sm.rules || !sm.locations || !sm.inventory) return null;
  const items = new Map(Object.entries(sm.inventory).filter(([, n]) => n > 0));
  const less = (name) => { if (items.has(name)) items.set(name, items.get(name) - 1); };
  for (const name of sm.rules.starting_items?.[sm.playerId] ?? []) less(name);
  const checked = new Set(sm.checkedLocations);
  const collected = [];
  for (const map of [sm.eventLocations, sm.localItemLocations]) {
    for (const location of map?.values() ?? []) {
      if (autoCollectsEvent(location) && checked.delete(location.name)) collected.push(location);
    }
  }
  forEachTiedOnce(sm, collected, (location) => less(location.item?.name)); // an event's credits hold no second copy
  return { world: worldKey(sm), items, checked, kept: new Map(sm.keptItems ?? []) };
}

/** Puts a captured state into the freshly loaded world. @returns {boolean} false when it is another world's */
export function restoreCarry(sm, carry) {
  if (!carry || carry.world !== worldKey(sm)) return false;
  for (const [name, n] of carry.items) for (let i = 0; i < n; i += 1) sm._addItemToInventory(name, 1);
  for (const name of carry.checked) sm.checkedLocations.add(name);
  sm.keptItems = carry.kept;
  sm.invalidateCache();
  sm.computeReachableRegions();
  return true;
}

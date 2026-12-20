/**
 * ⛓ ANY REACHABLE LOCATION — what the bot's `reachable` source may check, and which one a loop goes for. Needs no sphere
 * log, so it works in any world.
 *
 * Pure: the caller supplies the topology and what is checkable now.
 */

import { playerChecksEvent } from '../stateManager/core/eventKinds.js';

/**
 * Is this an event location, which the state manager collects by itself? Read off the item's `event` flag, not off
 * `id === null`: that only means the server is not told (DLCQuest's coin pickups have no id and are checked by hand).
 * An event the player checks like a location (`event_kind` 'goal': an add-on slot's goal) is not one of these.
 *
 * @param {Object} loc a static-data location
 * @param {Map|Object} itemData item name → item data
 */
export function isAutoCollectedEvent(loc, itemData) {
    const name = loc?.item?.name;
    if (!name || playerChecksEvent(loc)) return false;
    const item = itemData instanceof Map ? itemData.get(name) : itemData?.[name];
    return item?.event === true;
}

/**
 * The locations the player checks (never an auto-collected event) that the snapshot does not hold as checked.
 *
 * @param {{locations?: Map, items?: Map|Object}|null} staticData
 * @param {{checkedLocations?: string[]}|null} snapshot
 * @returns {Array<{name: string, region: string|null}>}
 */
export function uncheckedLocations(staticData, snapshot) {
    const checked = new Set(snapshot?.checkedLocations ?? []);
    const out = [];
    for (const loc of staticData?.locations?.values?.() ?? []) {
        if (!loc?.name || checked.has(loc.name) || isAutoCollectedEvent(loc, staticData.items)) continue;
        out.push({ name: loc.name, region: loc.parent_region ?? loc.region ?? null });
    }
    return out;
}

/** The `view` a ReachableChecker reads: how many locations are unchecked, and those of them reachable now. */
export function reachableView(staticData, snapshot) {
    const unchecked = uncheckedLocations(staticData, snapshot);
    const reach = snapshot?.locationReachability ?? {};
    return { left: unchecked.length, reachable: unchecked.filter((l) => reach[l.name] === 'reachable') };
}

/**
 * Check many locations at once: one pass in the state manager's worker, then the server is told of them all.
 *
 * @param {string[]} names
 * @param {Object} deps
 * @param {Object} deps.stateManager  the state manager proxy
 * @param {(names: string[]) => Promise} [deps.sendToServer]  the client's `sendBatchLocationChecks`
 */
export async function checkInOneBatch(names, { stateManager, sendToServer = null }) {
    await stateManager.batchCheckLocations(names);
    await sendToServer?.(names);
}

/**
 * The checkable location nearest to `startRegion`: fewest region changes over the exits open now, ties in the region's
 * own order, the goal's location only when nothing else is left. A location no exit leads to from there comes after
 * every one with a route (the loop runner then names it), the goal included.
 *
 * @param {Object} args
 * @param {string} args.startRegion
 * @param {Iterable<{name: string, region: string}>} args.locations  every checkable location
 * @param {(region: string) => Array<{to: string}>} args.exitsOf     the exits open now
 * @param {(location: string) => boolean} [args.isGoal]
 * @returns {{locationName: string, regionName: string}|null}
 */
export function nearestReachable({ startRegion, locations, exitsOf, isGoal = () => false }) {
    const open = [...locations];
    if (open.length === 0) return null;
    const hops = new Map([[startRegion, 0]]);
    const order = [startRegion];
    for (let i = 0; i < order.length; i += 1) {
        for (const exit of exitsOf(order[i]) ?? []) {
            if (!exit?.to || hops.has(exit.to)) continue;
            hops.set(exit.to, hops.get(order[i]) + 1);
            order.push(exit.to);
        }
    }
    const rank = (loc) => [hops.has(loc.region) ? 0 : 1, isGoal(loc.name) ? 1 : 0, hops.get(loc.region) ?? 0];
    const before = (a, b) => {
        for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
        return false;
    };
    let best = null;
    for (const loc of open) {
        const r = rank(loc);
        if (!best || before(r, best.r)) best = { loc, r };
    }
    return { locationName: best.loc.name, regionName: best.loc.region };
}

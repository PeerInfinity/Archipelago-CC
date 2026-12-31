/**
 * Discovery planner — the Playback Bot's goal choice for the DISCOVERY target source (slice bot-discovery-mode).
 * Pure: no DOM, no eventBus, no registry. The glue that reads the live game is `playbackBotUI.js`
 * `_discoveryView()`.
 *
 * ⚖ The user's rulings (2026-11-30T02:26:21Z, 02:39:23Z): the bot plays a world in discovery mode using ONLY what
 * it currently has available: the world's LOGIC (what each discovered location and exit needs) and its own
 * inventory. It never reads which item is at a location, the spoiler or the sphere log. Each time it needs a target:
 *   a. a DISCOVERED, unchecked location whose rule holds, reachable over known exits → the nearest one;
 *   b. else a discovered exit whose rule holds and that the bot has NOT TAKEN yet → the nearest one, an exit whose
 *      destination the bot does not know first (it discovers a region; that is the ruling's purpose);
 *   c. else stop: nothing reachable is left in the discovered area.
 *
 * ⚖ The planner's GO (archipelago-cc-23, 2026-11-30): NO PEEKING at where an exit leads. A route may cross an exit
 * only when its destination is KNOWN to the bot: the bot took it, or the UI shows the destination (the Regions
 * panel's rule: the exit is discovered and its destination region is discovered). An exit whose destination is
 * unknown can only be the FINAL hop of an exit goal. The view hands such an exit over with `to: null`, so the
 * planner cannot read it even by mistake.
 *
 * Cost = hop count (region transitions) from the bot's region, breadth-first over known, discovered exits whose
 * rule holds. Ties break by breadth-first order (the region order the search reached them in, exits taken in
 * rules.json order), then by the location's or exit's own rules.json order. Deterministic: the same view gives the
 * same goal.
 *
 * Nothing here is game-specific: the topology comes in as callbacks over any rules.json.
 */
import { findRoute } from './loopDriver.js';

/**
 * @typedef {{name: string, to: string|null, discovered: boolean, accessible: boolean}} DiscoveryExit
 *   `to` is the destination ONLY when the bot knows it (taken, or shown as discovered); null otherwise.
 *   `accessible`: the exit's access rule holds on the bot's current inventory.
 * @typedef {{from: string, to: string|null, exit: string}} DiscoveryHop   loopDriver's LoopHop; `to` null = unknown
 * @typedef {Object} DiscoveryView
 * @property {string} here                                        the bot's region
 * @property {(region: string) => DiscoveryExit[]} exitsOf        every exit of a region, in rules.json order
 * @property {(region: string) => string[]} locationsOf           a region's location names, in rules.json order
 * @property {(location: string) => boolean} isLocationDiscovered
 * @property {(location: string) => boolean} isLocationCheckable  unchecked AND its access rule holds now
 * @property {(region: string, exit: string) => boolean} isTaken  the bot traversed it this run
 * @property {number} [checkedCount]                              for the stop status
 * @property {number} [regionsFound]                              for the stop status
 * @property {string|null} [hint]                                 why the area may look empty (a setting is off)
 */

/** The exits the bot may route THROUGH: discovered, rule holds, destination known. */
function routable(exit) {
    return !!exit && exit.discovered === true && exit.accessible === true && typeof exit.to === 'string' && !!exit.to;
}

/**
 * Breadth-first over routable exits from `here`: the regions the bot can reach, in search order, with their
 * distance. The hop lists come from `findRoute` (loopDriver's own BFS, the same tie-break), so a region's route is
 * exactly what loopDriver would walk.
 */
export function reachableArea(view) {
    const exitsOf = (region) => (view.exitsOf(region) ?? []).filter(routable);
    const order = [view.here];
    const dist = new Map([[view.here, 0]]);
    for (let i = 0; i < order.length; i += 1) {
        for (const exit of exitsOf(order[i])) {
            if (dist.has(exit.to)) continue;
            dist.set(exit.to, dist.get(order[i]) + 1);
            order.push(exit.to);
        }
    }
    const hopsTo = (region) => findRoute(view.here, region, exitsOf) ?? [];
    return { order, dist, hopsTo };
}

/**
 * Choose the bot's next goal.
 * @param {DiscoveryView} view
 * @returns {{kind: 'location', regionName: string, locationName: string, cost: number, hops: DiscoveryHop[], reason: string}
 *   | {kind: 'exit', regionName: string, exitName: string, to: string|null, toKnown: boolean, cost: number,
 *      hops: DiscoveryHop[], reason: string}
 *   | {kind: 'stop', checked: number|null, regionsFound: number|null, reason: string}}
 *   `hops` lead from `view.here`; an exit goal's list ENDS with the exit itself (its `to` null when unknown), so the
 *   whole list is the planned path.
 */
export function planDiscoveryGoal(view) {
    const { order, dist, hopsTo } = reachableArea(view);
    // a. The nearest discovered, checkable location (BFS order is nondecreasing in distance: the first is cheapest).
    for (const region of order) {
        for (const location of view.locationsOf(region) ?? []) {
            if (!view.isLocationDiscovered(location) || !view.isLocationCheckable(location)) continue;
            const hops = hopsTo(region);
            return {
                kind: 'location', regionName: region, locationName: location, cost: dist.get(region), hops,
                reason: `check "${location}" in ${region} (${dist.get(region)} hop${dist.get(region) === 1 ? '' : 's'})`,
            };
        }
    }
    // b. The best untaken exit: unknown destination first, then distance, then search order, then rules.json order.
    let best = null;
    order.forEach((region, regionIndex) => {
        (view.exitsOf(region) ?? []).forEach((exit, exitIndex) => {
            if (!exit || exit.discovered !== true || exit.accessible !== true) return;
            if (view.isTaken(region, exit.name)) return;
            const toKnown = typeof exit.to === 'string' && !!exit.to;
            const key = [toKnown && !exit.byLevel ? 1 : 0, dist.get(region), regionIndex, exitIndex];
            if (!best || lexLess(key, best.key)) best = { key, region, exit, toKnown };
        });
    });
    if (best) {
        const { region, exit, toKnown } = best;
        const hops = [...hopsTo(region), { from: region, to: toKnown ? exit.to : null, exit: exit.name }];
        return {
            kind: 'exit', regionName: region, exitName: exit.name, to: toKnown ? exit.to : null, toKnown,
            cost: hops.length, hops,
            reason: `take untaken exit "${exit.name}" in ${region} → ${toKnown ? exit.to : '???'}`,
        };
    }
    // c. Nothing left.
    const checked = Number.isFinite(view.checkedCount) ? view.checkedCount : null;
    const found = Number.isFinite(view.regionsFound) ? view.regionsFound : null;
    const counts = `${checked ?? '?'} location${checked === 1 ? '' : 's'} checked, ${found ?? '?'} region${found === 1 ? '' : 's'} found`;
    return {
        kind: 'stop', checked, regionsFound: found,
        reason: `nothing reachable left in the discovered area: ${counts}${view.hint ? ` (${view.hint})` : ''}`,
    };
}

function lexLess(a, b) {
    for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) return a[i] < b[i];
    }
    return false;
}

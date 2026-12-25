/**
 * LOOP EVENT GOAL — which game-state event (`procgenCore/eventRoute.js`) a Loop-mode loop goes and breaks when the way
 * is blocked (⚖ the maintainer 2026-12-25, f933efc2). Pure.
 *
 * A loop is planned over the exits open when it starts, so an event met by CROSSING its obstacle does not help it: the
 * exit behind is still closed. The shared planner is therefore asked with its crossing credit off, and every event the
 * way needs comes back as a BREAK at its own place, the fewest first. The first of them is reachable now with its rule
 * held: nothing before it was broken.
 *
 * The shared planner searches over sets of broken events, so a target no set opens costs it every set. `opensWith`
 * answers that question first, by growth: break all that can be broken, look again, until nothing changes.
 */
import { gameStateEventsOf, planEventRoute } from '../procgenCore/eventRoute.js';

/** The one made-up region of `eventOpeningAny`: every wanted location is an exit to it. */
const ANY = '\u0000any wanted location';

/** Does breaking events, as many as it takes, open a way from `from` to `to`? Rules only gain by an event. */
export function opensWith({ from, to, regions, events, ruleHolds, held = [] }) {
    const have = new Set(held);
    const broken = new Set();
    const reached = new Set([from]);
    for (let grew = true; grew;) {
        grew = false;
        for (const region of reached) {
            for (const exit of regions[region]?.exits ?? []) {
                const next = exit.connected_region;
                if (!regions[next] || reached.has(next)) continue;
                if (exit.access_rule && !ruleHolds(exit.access_rule, broken)) continue;
                reached.add(next);
                grew = true;
            }
        }
        if (reached.has(to)) return true;
        for (const e of events) {
            if (have.has(e.item) || broken.has(e.item) || !reached.has(e.region)) continue;
            if (e.rule && !ruleHolds(e.rule, broken)) continue;
            broken.add(e.item);
            grew = true;
        }
    }
    return false;
}

/** The first event to break on the way `from` → `to`, or null: none is needed, or none helps. */
function firstBreak(args) {
    if (args.events.length === 0 || !args.regions?.[args.from] || !args.regions[args.to] || !opensWith(args)) return null;
    return planEventRoute({ ...args, credit: false })?.breaks[0] ?? null;
}

/**
 * @param {object} args
 * @param {object} args.rules            the rules document
 * @param {string} args.playerId
 * @param {(rule: object, extra: Set<string>) => boolean} args.ruleHolds  with the event items `extra` added
 * @param {string[]} args.held           the items held now
 * @param {string[]} [args.checked]      the locations checked now: an event checked already is never broken again
 * @returns {{eventBefore: Function, eventOpeningAny: Function}|null}  null: no game-state event left in the slot
 */
export function loopEventGoals({ rules, playerId, ruleHolds, held, checked = [] }) {
    const done = new Set(checked);
    const events = gameStateEventsOf(rules, playerId).filter((e) => !done.has(e.name));
    const regions = rules?.regions?.[String(playerId)];
    if (events.length === 0) return null;
    const base = { regions, events, ruleHolds, held };
    return {
        /** The event to break first on the way to `region`. */
        eventBefore: (from, region) => firstBreak({ ...base, from, to: region }),
        /** The event to break first to make any of `locations` (names) checkable. */
        eventOpeningAny: (from, locations) => {
            const wanted = new Set(locations);
            const withAny = { [ANY]: {} };
            for (const [name, region] of Object.entries(regions)) {
                const ways = (region?.locations ?? []).filter((l) => wanted.has(l?.name))
                    .map((l) => ({ name: l.name, connected_region: ANY, access_rule: l.access_rule ?? null }));
                withAny[name] = ways.length ? { ...region, exits: [...(region.exits ?? []), ...ways] } : region;
            }
            return firstBreak({ ...base, regions: withAny, from, to: ANY });
        },
    };
}

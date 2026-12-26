/**
 * LOOP EVENT GOAL — which game-state event (`event_kind: 'game_state'`, `procgenCore/eventRoute.js` `gameStateEventsOf`) a
 * Loop-mode loop goes and breaks when the way is blocked (⚖ the maintainer 2026-12-25, f933efc2). Pure.
 *
 * Every loop starts at the start region, over the exits open then. So what counts is the SET of events broken so far, not
 * the walk that breaks them, and an event met by crossing its obstacle helps no loop: it is broken at its own place.
 * Direct play's planner (`planEventRoute`) walks on from each break: it finds no way that a one-way drop cuts. Not used here.
 * How the events are chosen: `procgenCore/eventsNeeded.js`.
 */
import { gameStateEventsOf } from '../procgenCore/eventRoute.js';
import { eventsNeededFinder } from '../procgenCore/eventsNeeded.js';

/** The one made-up region of `eventOpeningAny`: every wanted location is an exit to it. */
const ANY = '\u0000any wanted location';

/**
 * @param {object} args
 * @param {object} args.rules            the rules document
 * @param {string} args.playerId
 * @param {(rule: object, extra: Set<string>) => boolean} args.ruleHolds  with the event items `extra` added; rules only
 *   gain by one
 * @param {string[]} args.held           the items held now
 * @param {string[]} [args.checked]      the locations checked now: an event checked already is never broken again
 * @returns {{eventsBefore: Function, eventBefore: Function, eventOpeningAny: Function}|null}  null: no game-state event
 *   left in the slot
 */
export function loopEventGoals({ rules, playerId, ruleHolds, held, checked = [] }) {
    const done = new Set([...checked, ...held]);
    const events = gameStateEventsOf(rules, playerId).filter((e) => !done.has(e.name) && !done.has(e.item));
    const regions = rules?.regions?.[String(playerId)];
    if (events.length === 0) return null;

    const needed = eventsNeededFinder(events, ruleHolds);

    return {
        /** The events to break on the way to `region`, in order; none: the way is open, or no event helps. */
        eventsBefore: (from, region) => needed(regions, from, region),
        /** The event to break first on the way to `region`, or null. */
        eventBefore: (from, region) => needed(regions, from, region)[0] ?? null,
        /** The event to break first to make any of `locations` (names) checkable, or null. */
        eventOpeningAny: (from, locations) => {
            const wanted = new Set(locations);
            const withAny = { [ANY]: {} };
            for (const [name, region] of Object.entries(regions)) {
                const ways = (region?.locations ?? []).filter((l) => wanted.has(l?.name))
                    .map((l) => ({ name: l.name, connected_region: ANY, access_rule: l.access_rule ?? null }));
                withAny[name] = ways.length ? { ...region, exits: [...(region.exits ?? []), ...ways] } : region;
            }
            return needed(withAny, from, ANY)[0] ?? null;
        },
    };
}

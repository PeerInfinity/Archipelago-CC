/**
 * LOOP EVENT GOAL — which game-state event (`event_kind: 'game_state'`, `procgenCore/eventRoute.js` `gameStateEventsOf`) a
 * Loop-mode loop goes and breaks when the way is blocked (⚖ the maintainer 2026-12-25, f933efc2). Pure.
 *
 * Every loop starts at the start region, over the exits open then. So what counts is the SET of events broken so far, not
 * the walk that breaks them, and an event met by crossing its obstacle helps no loop: it is broken at its own place.
 * Direct play's planner (`planEventRoute`) walks on from each break and searches over sets of events: it finds no way
 * that a one-way drop cuts, and took over a minute on a committed world with every item held (2026-12-25). Not used here.
 *
 *   GROW    break all that can be broken from the start, round by round, until the way is open (never: no event helps).
 *   REDUCE  leave out each of those events, the latest round's first, that the way opens without.
 *
 * Every event that is left is needed: without any one of them the way is closed. They are not proven to be the fewest.
 * The first of them can be broken now. Only events are ever added: a way that an item closes stays closed.
 */
import { gameStateEventsOf } from '../procgenCore/eventRoute.js';

/** The one made-up region of `eventOpeningAny`: every wanted location is an exit to it. */
const ANY = '\u0000any wanted location';

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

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

    // A verdict depends on the broken events a rule names, so each is asked for once.
    const quoted = events.map((e) => [e.item, JSON.stringify(e.item)]);
    const verdicts = new Map();
    const holds = (rule, broken) => {
        if (!rule) return true;
        let of = verdicts.get(rule);
        if (!of) {
            const text = JSON.stringify(rule);
            verdicts.set(rule, (of = { names: quoted.filter(([, q]) => text.includes(q)).map(([item]) => item), by: new Map() }));
        }
        const names = of.names.filter((n) => broken.has(n));
        const key = names.join('\u0000');
        if (!of.by.has(key)) of.by.set(key, ruleHolds(rule, new Set(names)) === true);
        return of.by.get(key);
    };

    /** The events of `pool` broken until a way `from` → `to` is open, in order; null when it never is. */
    const grow = (within, from, to, pool) => {
        const broken = new Set();
        const order = [];
        const reached = new Set([from]);
        for (;;) {
            for (let size = -1; size !== reached.size;) {
                size = reached.size;
                for (const region of reached) {
                    for (const exit of within[region]?.exits ?? []) {
                        const next = exit.connected_region;
                        if (within[next] && !reached.has(next) && holds(exit.access_rule, broken)) reached.add(next);
                    }
                }
            }
            if (reached.has(to)) return order;
            const round = pool.filter((e) => !broken.has(e.item) && reached.has(e.region) && holds(e.rule, broken)).sort(byName);
            if (round.length === 0) return null;
            for (const e of round) { broken.add(e.item); order.push(e); }
        }
    };
    const needed = (within, from, to) => {
        if (!within?.[from] || !within[to]) return [];
        let pool = grow(within, from, to, events) ?? [];
        for (const e of [...pool].reverse()) {
            const less = pool.filter((x) => x !== e);
            if (grow(within, from, to, less)) pool = less;
        }
        return grow(within, from, to, pool) ?? [];
    };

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

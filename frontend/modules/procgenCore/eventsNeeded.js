/**
 * EVENTS NEEDED: which game-state events (`eventRoute.js` `gameStateEventsOf`) open the way from one region to another. Pure.
 *
 *   GROW    break all that can be broken from the start, round by round, until the way is open (never: no event helps).
 *   REDUCE  leave out each of those events, the latest round's first, that the way opens without.
 *
 * Every event that is left is needed: without any one of them the way is closed. They are not proven to be the fewest.
 * The first of them can be broken now. Only events are ever added: a way that an item closes stays closed.
 *
 * What counts is the SET of events broken so far, as if every break were made from the start. So one walk that breaks them
 * all may not exist (a one-way drop can cut it). Loop mode starts every loop at the start (`playbackBot/loopEventGoal.js`) and
 * needs none; direct play's planner (`eventRoute.js` `planEventRoute`) looks for that walk itself.
 */
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * @param {object[]} events  the events that may be broken (`gameStateEventsOf`'s, none of them held)
 * @param {(rule: object, extra: Set<string>) => boolean} ruleHolds  with the event items `extra` added; rules only gain by one
 * @returns {(within: object, from: string, to: string) => object[]}  over the regions `within`, the events in the order they
 *   can be broken; none: the way is open, or no event helps
 */
export function eventsNeededFinder(events, ruleHolds) {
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
    return (within, from, to) => {
        if (!within?.[from] || !within[to]) return [];
        let pool = grow(within, from, to, events) ?? [];
        for (const e of [...pool].reverse()) {
            const less = pool.filter((x) => x !== e);
            if (grow(within, from, to, less)) pool = less;
        }
        return grow(within, from, to, pool) ?? [];
    };
}

/**
 * THE WALK THROUGH A LEVEL (⚖ the maintainer 2026-12-30, 8c2c707a: the Loops queue has no moves between the parts of a level). An entry of
 * the queue can be in another part than the player is. The maze then walks there by itself, part by part, and asks anew after each part:
 * what it opened on the way counts. The panel, which makes the walk, and the forecast of its price ask here. Pure.
 */

/** The parts to walk through from `from` to `to`, `to` the last one, by the fewest lines; null without a way. `next(part)`: where a part's exits lead. */
function fewestLines(from, to, next) {
    const before = new Map([[from, null]]);
    for (const part of before.keys()) {
        if (part === to) break;
        for (const other of next(part)) if (!before.has(other)) before.set(other, part);
    }
    if (from === to || !before.has(to)) return null;
    const parts = [];
    for (let part = to; part !== from; part = before.get(part)) parts.unshift(part);
    return parts;
}

/**
 * The parts from `from` to `to`, two parts of one level: over the exits that are open now. Where the rules show no way, as the level is
 * built: what is in the way may be opened in passing, and a walk that can't fails there and stops the queue.
 *
 * @param {string} from
 * @param {string} to
 * @param {object} level
 * @param {string[]} level.parts
 * @param {(part: string) => Array<{to: string, rule?: object}>} level.exitsOf   the exits by the rules
 * @param {(rule: object) => boolean} level.holds
 * @param {boolean} [openOnly]   only over what is open now
 * @returns {string[]|null}
 */
export function partsOnTheWay(from, to, { parts, exitsOf, holds }, openOnly = false) {
    const inLevel = (part) => exitsOf(part).filter((e) => parts.includes(e.to));
    return fewestLines(from, to, (part) => inLevel(part).filter((e) => !e.rule || holds(e.rule)).map((e) => e.to))
        ?? (openOnly ? null : fewestLines(from, to, (part) => inLevel(part).map((e) => e.to)));
}

/** The exits of `part` as `partsOnTheWay` takes them, from the state manager's static data. */
export const exitsByTheRules = (regions, part) => (regions?.get?.(part)?.exits ?? []).map((e) => ({ to: e.connected_region, rule: e.access_rule }));

/** The step into the part `to`, as the walker takes a queued move there. */
const legInto = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to });

/**
 * One entry of the queue under way. `next(here)`: what to walk now, `{action, next}`, `action` with `leg: true` beside it when it is a
 * part of the way and not the entry itself. A part come to for a second time ends the legs: the way goes in circles, and the entry is
 * walked as it is. `asks(here)`: will `next(here)` ask `oneWalk`? A caller that searches in slices has the answer ready then.
 *
 * @param {object} entry
 * @param {object|null} after   the queue's entry behind it
 * @param {object} ask
 * @param {(region: string) => boolean} ask.inLevel
 * @param {(from: string, to: string, openOnly: boolean) => string[]|null} ask.partsTo
 * @param {(entry: object) => boolean|undefined} ask.oneWalk   is there one walk to the whole entry from here? It can need what the parts on
 *   the way would use up. Undefined: too long to tell. After a no it goes part by part only where the rules say the way is open now; else it
 *   fails here, before any step and without another search
 */
export function levelTrip(entry, after, { inLevel, partsTo, oneWalk }) {
    const been = new Set();
    const asks = (here) => entry.type !== 'customAction' && here !== entry.sourceRegion && !been.has(here) && inLevel(here) && inLevel(entry.sourceRegion);
    return {
        entry,
        asks,
        next(here) {
            const to = entry.sourceRegion, whole = { action: entry, next: after, leg: false };
            if (!asks(here)) return whole;
            been.add(here);
            const one = oneWalk(entry);
            if (one) return whole;
            const parts = partsTo(here, to, one === false);
            if (!parts) return whole;
            return { action: legInto(here, parts[0]), next: parts.length > 1 ? legInto(parts[0], parts[1]) : entry, leg: true };
        },
    };
}

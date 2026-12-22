/**
 * CREDIT TIES: an event and its credits are checked together (⚖ the maintainer 2026-12-21, "Check with event").
 *
 * A location whose `credit_of` names another location is a second AP place of the same event: it holds the same item
 * and stands for the same thing happening (e.g. one lock that can be opened from either side). So when one place of
 * the event is checked, every place of it is, whichever came first.
 *
 * THE ONE PLACE: `StateManager.checkedLocations` is always a `TiedCheckedSet`. The class's setter wraps every set that
 * is assigned to it, and the set's own `add` marks the tied places. So a check path cannot miss the tie, whether it
 * adds one name (a check, an event collected on reach, a server's new checks) or replaces the whole set (a connect,
 * a loaded save).
 *
 * The tie marks places only. It never touches the inventory: the event's item came with the place that was really
 * checked. The paths that count items per checked place go through `forEachTiedOnce`, or skip a place that is checked
 * already, so an event's item is counted once however many places it has.
 *
 * Archipelago's own state has no tie: it collects each place in its own step and counts a copy of the item for each. A
 * rule that asks for two copies of a credited event's item would therefore never be met here (none does).
 *
 * @module stateManager/core/creditTies
 */

const NONE = Object.freeze([]);

/**
 * name -> the other places of the same event, for every place in a tie. A `credit_of` that names no location of these
 * rules ties nothing.
 *
 * @param {Map<string, {credit_of?: string}>} locations
 * @returns {Map<string, string[]>}
 */
export function buildCreditTies(locations) {
  const groupOf = new Map();
  for (const [name, location] of locations) {
    const event = location?.credit_of;
    if (typeof event !== 'string' || event === name || !locations.has(event)) continue;
    // Joined as groups, so several credits of one event (or a credit of a credit) are one tie.
    const a = groupOf.get(event) ?? new Set([event]);
    const b = groupOf.get(name) ?? new Set([name]);
    for (const member of b) a.add(member);
    for (const member of a) groupOf.set(member, a);
  }
  return new Map([...groupOf].map(([name, group]) => [name, [...group].filter((n) => n !== name)]));
}

/** The other places of `name`'s event; none for an ordinary location. */
export function tiedPlaces(sm, name) {
  return sm.creditTies?.get(name) ?? NONE;
}

/** The set of checked location names. Adding a name adds every place tied to it. */
export class TiedCheckedSet extends Set {
  #placesOf;

  /**
   * @param {Iterable<string>|null|undefined} names
   * @param {(name: string) => Iterable<string>} placesOf
   */
  constructor(names, placesOf) {
    super(); // not super(names): that calls add() before #placesOf exists
    this.#placesOf = placesOf;
    for (const name of names ?? []) this.add(name);
  }

  add(name) {
    super.add(name);
    for (const place of this.#placesOf(name)) super.add(place);
    return this;
  }
}

/**
 * Calls `visit(location)` for each of `locations`, but once per event: a place tied to one already visited is left out.
 * For the paths that count an item per checked place.
 */
export function forEachTiedOnce(sm, locations, visit) {
  const done = new Set();
  for (const location of locations) {
    if (done.has(location.name)) continue;
    visit(location);
    for (const place of tiedPlaces(sm, location.name)) done.add(place);
  }
}

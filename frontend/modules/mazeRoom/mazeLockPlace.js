/**
 * WHICH PLACE a lock belongs to. A location's rule may ask about "this location" (`location.parent_region…`, as A Link
 * to the Past's boss rules do). The lock on the item's cell carries that rule, but the library's evaluator is handed the
 * rule only, so the place is found from the rule OBJECT: loading a room spreads its library without copying the entries,
 * and `mazeLockPlace.test.js` pins that.
 */

/**
 * The location a lock's `rule` guards in `world` as it is NOW, or null: no lock of this room (an exit's lock, a side
 * gate, a rule from elsewhere), or one entry standing on cells of different places.
 */
export function lockPlaceOf(world, rule) {
    const names = world?.itemLocationNames;
    if (!rule || !names?.size) return null;
    const guards = (cell) => world.obstacleLib?.[world.obstacles?.get(cell)]?.clear_rule === rule;
    const place = [...names].find(([cell]) => guards(cell))?.[1] ?? null;
    if (place === null) return null;
    for (const cell of world.obstacles.keys()) if (guards(cell) && names.get(cell) !== place) return null;
    return place;
}

/**
 * A rule evaluator that knows a lock's place. `makeInterface(context)` makes the snapshot interface; one per place is
 * kept for the life of this evaluator, which is one snapshot. `worldNow()` is asked at each call, because a walker's
 * evaluator outlives a room change and an editor changes the room on screen.
 */
export function withLockPlaces(evaluate, makeInterface, locationOf, worldNow) {
    const plain = makeInterface({});
    const byPlace = new Map();
    return (rule) => {
        const name = lockPlaceOf(worldNow(), rule);
        const location = name === null ? null : locationOf(name);
        if (!location) return evaluate(rule, plain);
        if (!byPlace.has(name)) byPlace.set(name, makeInterface({ location }));
        return evaluate(rule, byPlace.get(name));
    };
}

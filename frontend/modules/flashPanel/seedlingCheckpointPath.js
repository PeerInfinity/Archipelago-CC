/**
 * The path that leads to a checkpoint, made from what its run has saved (⚖ the maintainer 2026-12-30, 8c9dad59: "2C if possible").
 * A record holds the region of an arrival and where the player came from (`ap.regionId`, `ap.arrivedFrom`); a run keeps them in order.
 * PURE: everything about the world comes in as functions.
 *
 * A step is one the player made. Between two arrivals there can be more: moves inside a level, and arrivals nobody recorded. There the
 * way is a possible one, by the app's own search, not the one walked.
 */

/**
 * The exit by which `arrival` left its source region, or null. `exit_id` is mostly the exit on the side of the arrival, so it is
 * compared with the exits' own names first and then with where each of them leads (`landsAt`).
 */
function exitOf({ region, from }, { exitsOf, landsAt }) {
    const exits = exitsOf(from.source_region).filter((e) => e.connected_region === region).map((e) => e.name);
    const named = [from.source_exit, from.exit_id].find((n) => exits.includes(n));
    if (named) return named;
    const landing = exits.filter((n) => landsAt(from.source_region, n) === from.exit_id);
    const left = landing.length ? landing : exits;
    return left.length === 1 ? left[0] : null;
}

/**
 * The steps from the start of the game to the last of `records`, `{sourceRegion, targetRegion, exitName}` each, or null when there is
 * no way there. A Restart isn't saved: it is taken from an arrival that comes out of the game's first region (`home`) while the player was in
 * another level. The way begins anew there; for a player who had walked back it is shorter than theirs, and as valid.
 *
 * @param {object[]} records   the run's records up to the checkpoint, in order
 * @param {object} world
 * @param {string} world.start   the region a game begins in
 * @param {string|null} world.home   the first region with a room, when `start` has none
 * @param {(region: string) => {name: string, connected_region: string}[]} world.exitsOf
 * @param {(region: string, exitName: string) => string|null} world.landsAt   the exit on the other side
 * @param {(region: string) => unknown} world.levelOf   the level a region is in
 * @param {(from: string, to: string) => object[]|null} world.wayBetween   the app's search, `[]` for the same region
 */
export function wayToCheckpoint(records, world) {
    const { start, home = null, levelOf, wayBetween } = world;
    const found = new Map();
    const way = (from, to) => {
        const key = JSON.stringify([from, to]);
        if (!found.has(key)) {
            const steps = from === to ? [] : wayBetween(from, to);
            found.set(key, steps?.every((s) => s.exitName) ? steps : null);
        }
        return found.get(key);
    };
    let path = []; // null: no way to the arrival before this one is known
    for (const { ap } of records) {
        const { regionId: region, arrivedFrom: from } = ap;
        const source = from?.source_region ?? null;
        const exitName = source ? exitOf({ region, from }, world) : null;
        const step = exitName ? { sourceRegion: source, targetRegion: region, exitName } : null;
        const to = step ? source : region;
        const at = path?.at(-1)?.targetRegion ?? start;
        const restarted = at !== start && at !== to && source === home && levelOf(at) !== levelOf(home);
        const gap = path && !restarted ? way(at, to) : null;
        const fromStart = gap ? null : way(start, to);
        if (gap) path = [...path, ...gap];
        else path = fromStart && [...fromStart];
        if (path && step) path.push(step);
        else if (!path) path = way(start, region) && [...way(start, region)];
    }
    return path;
}

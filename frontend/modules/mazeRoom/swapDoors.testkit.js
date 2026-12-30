/**
 * A committed Seedling maze world with two of its staircases swapped, for tests: `a ⇄ b` and `c ⇄ d` become `a ⇄ d` and `c ⇄ b`, in
 * the rules and in the rooms. Changes `world` itself (a loaded copy). The exits keep their names, their places and their rules. Throws
 * where one of the four doors is not there once.
 */
export function swapDoors(world, [a, b], [c, d], player = '1') {
    const regions = world.regions[player];
    const doors = Object.values(world.preset_sidecars[player]).flatMap((s) => s.playable_payload?.exits ?? []);
    const one = (list, what) => { if (list.length !== 1) throw new Error(`${what}: ${list.length} doors, not one`); return list[0]; };
    const find = (from, to) => {
        const exit = one((regions[from]?.exits ?? []).filter((e) => e.connected_region === to), `${from} -> ${to} in the rules`);
        return { exit, door: one(doors.filter((e) => e.exitName === exit.name), `${exit.name} in the rooms`) };
    };
    const pairs = [[find(a, b), find(c, d)], [find(b, a), find(d, c)]];
    for (const [p, q] of pairs) {
        [p.exit.connected_region, q.exit.connected_region] = [q.exit.connected_region, p.exit.connected_region];
        [p.door.targetRegion, q.door.targetRegion] = [q.door.targetRegion, p.door.targetRegion];
        [p.door.arrivalTile, q.door.arrivalTile] = [q.door.arrivalTile, p.door.arrivalTile];
    }
    return world;
}

/**
 * With these two swapped, every item held and nothing opened, the way from the start to Level 17 needs Level 20's lock opened, and the
 * search for one walk that opens it and goes on ends at its limit (`EVENT_ROUTE_ENTRIES`; 400,000 entries don't find it either). From the `pocket`, a room of another level, no walk leads to the lock, whatever is opened on it.
 */
export const POCKET = 'level_42';
export const LOCK_FIRST = [['level_0__r7c6', 'level_13'], ['level_18__r7c10', 'level_19__r5c5']];

/** A room of the committed maze with nothing to check and, with nothing held, no way out. */
export const NO_WAY_OUT = 'level_50';

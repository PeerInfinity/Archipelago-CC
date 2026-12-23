/**
 * procgenCore/entranceLayout — **A LAYOUT OF SHUFFLED ENTRANCES, WRITTEN INTO A RULES DOCUMENT** (slice
 * rules-er-layout-to-client; ⚖ the maintainer 2026-12-22 "Build it").
 *
 * A layout is told in the two shapes a rules document already has for an entrance randomization (`rules.schema.json`,
 * `entranceRandomizationCheck.js`): `er`, what each exit is, keyed by exit name; and the slot's `entrance_randomization`
 * block, whose `placements` say which exit each one is placed at. `{exit: D, target: E}` = D lands where the exit that
 * leads back from E lands in the ORIGINAL layout, on the arrival beside E.
 *
 * `layOutEntrances` moves what depends on it, and nothing else:
 *   - each placed exit's `connected_region`, and every named exit's `er`;
 *   - the rooms (`preset_sidecars`): a door's `targetRegion / targetExitId / target_level / target_spawn`, which
 *     `seedlingDemo/entranceRetarget.js` reads to retarget the delivered rooms, and what the arrival there says of the
 *     door that lands on it. A room whose doors don't say where they land (a maze room's don't) is REFUSED by name:
 *     its door would keep leading where the original's does;
 *   - the slot's block. The access rules stay: a shuffled exit's rule belongs to where it stands.
 *
 * The document may be the original layout or an already shuffled one (its own block says where each exit lands now).
 *
 * The Python copy is `lay_out` in `world_generator/ext_template/_entrance_shuffle.py` (what a room sends and what an
 * export carries). Both are held to the producer's own compile of a layout, the committed `seedling_er`
 * (`entranceLayout.test.js`, `test/test_seedling_staircase_shuffle.py`).
 *
 * ⛔ PURE, imports nothing (the law of this directory).
 */

export class EntranceLayoutError extends Error {
    constructor(message) {
        super(message);
        this.name = 'EntranceLayoutError';
    }
}

const fail = (message) => { throw new EntranceLayoutError(message); };
const LANDING_FIELDS = Object.freeze(['targetRegion', 'targetExitId', 'target_level', 'target_spawn']);
const ARRIVAL_FIELDS = Object.freeze(['targetExitId', 'target_level', 'target_spawn']);
const pick = (from, fields) => structuredClone(Object.fromEntries(fields.map((f) => [f, from[f]])));
const some = (names) => [...names].slice(0, 3).join(', ');

/** The slot's placements as a map exit → target; empty for the original layout. */
export function placementsOf(doc, player) {
    return new Map((doc?.entrance_randomization?.[String(player)]?.placements ?? []).map((p) => [p.exit, p.target]));
}

/** Whether `doc` is laid out as `block` says: the same exits, each placed at the same target. */
export function hasLayout(doc, player, block) {
    const has = placementsOf(doc, player);
    return block.placements.length === has.size && block.placements.every((p) => has.get(p.exit) === p.target);
}

/** Move the rooms' doors, in place. `now`: exit → the target it is placed at in these rooms; `next`: the same, wanted. */
function layOutRooms(sidecars, now, next) {
    const doors = new Map();
    const arrivals = new Map();
    for (const [region, sidecar] of Object.entries(sidecars)) {
        for (const door of sidecar?.playable_payload?.exits ?? []) {
            if (door.exitName === null || door.exitName === undefined) {
                arrivals.set(`${region}|${door.exit_id}`, door);
            } else if (next.has(door.exitName)) {
                if (doors.has(door.exitName)) fail(`the exit "${door.exitName}" is a door of two rooms`);
                if (LANDING_FIELDS.some((f) => door[f] === null || door[f] === undefined)) {
                    fail(`the door "${door.exitName}" doesn't say where it lands, so it can't be moved`);
                }
                doors.set(door.exitName, door);
            }
        }
    }
    const roomless = [...next.keys()].filter((name) => !doors.has(name));
    if (roomless.length) fail(`no room has a door for ${some(roomless)}`);
    const landing = new Map([...now].map(([exit, target]) => [target, pick(doors.get(exit), LANDING_FIELDS)]));
    const beside = new Map([...landing].map(([target, l]) => [target, arrivals.get(`${l.targetRegion}|${l.targetExitId}`)
        ?? fail(`no room has the arrival ${l.targetExitId} of ${l.targetRegion}`)]));
    const says = new Map([...now].map(([exit, target]) => [exit, pick(beside.get(target), ARRIVAL_FIELDS)]));
    for (const [exit, target] of next) {
        Object.assign(doors.get(exit), structuredClone(landing.get(target)));
        Object.assign(beside.get(target), says.get(exit));
    }
}

/**
 * A copy of `doc` laid out as `{er, block}` says. Throws `EntranceLayoutError` naming what the document lacks; nothing
 * half-laid-out is ever returned.
 *
 * @param {object} doc  a rules document
 * @param {string|number} player
 * @param {{er: Object<string, {group, type, reverse, shuffle}>, block: {placements: Array<{exit, target}>}}} layout
 * @returns {object}
 */
export function layOutEntrances(doc, player, { er, block }) {
    const p = String(player);
    const out = structuredClone(doc);
    const exits = new Map();
    for (const region of Object.values(out.regions?.[p] ?? {})) {
        for (const exit of region?.exits ?? []) if (Object.hasOwn(er, exit.name)) exits.set(exit.name, exit);
    }
    const unknown = Object.keys(er).filter((name) => !exits.has(name));
    if (unknown.length) fail(`these rules have no exit ${some(unknown)}`);
    const next = new Map(block.placements.map((row) => [row.exit, row.target]));
    const own = placementsOf(out, p);
    const now = own.size ? own : new Map([...next.keys()].map((name) => [name, er[name]?.reverse]));
    const targets = (m) => [...m.values()].sort().join('\n');
    const names = [...next.keys()].sort().join('\n');
    if (names !== [...now.keys()].sort().join('\n') || names !== targets(now) || names !== targets(next)) {
        fail('these rules shuffle other exits than the layout does');
    }
    const lands = new Map([...now].map(([exit, target]) => [target, exits.get(exit).connected_region]));
    for (const [name, exit] of exits) exit.er = { ...er[name] };
    for (const [exit, target] of next) exits.get(exit).connected_region = lands.get(target);
    if (out.preset_sidecars?.[p]) layOutRooms(out.preset_sidecars[p], now, next);
    out.entrance_randomization = { ...(out.entrance_randomization ?? {}), [p]: structuredClone(block) };
    return out;
}

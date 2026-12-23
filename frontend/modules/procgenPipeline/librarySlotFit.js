/**
 * DOES A READY-MADE ROOM SUIT A PLACE IN THE SPHERE PLAN (⚖ the maintainer 2026-12-19)? The plan says what a player holds
 * when they first reach a node and when they first go on to each child; the room says what its openings and item places
 * need. A room suits when the player can get back out, reach the places the node's items take, and go on to every child,
 * and when no place needs an item the world lacks. Each substrate reads its own rooms and asks here; the engine passes
 * over a room that doesn't suit and says why when none does.
 */
import { DEFAULT_OBSTACLES, evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { compileAccessRule } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { TILE_FLOOR } from '../shared/procgen/mazeAlgorithms/gridTiles.js';

/** Does `held` (item name → count) satisfy the rule? No rule is a free way. */
export const ruleHolds = (rule, held) => evaluateRuleAgainstInventory(rule ?? { rule: 'True_' }, held);

/**
 * Why a room doesn't suit, as a person reads it after the room's name. `stage` is the check it failed: the later, the
 * closer the room came (a stop names the closest rooms first).
 * @typedef {{stage: number, reason: string}} SlotMiss
 */
const miss = (stage, reason) => Object.freeze({ stage, reason });
export const SLOT_MISS = Object.freeze({
    inside: miss(0, 'it has exits that are not at its edge'),
    openings: miss(0, 'it has too few openings'),
    places: miss(0, 'it has too few item places'),
    back: miss(1, 'you could not go back the way you came'),
    reach: (n, all) => miss(2, `${n > 0 ? `only ${n} of its ${all} item places can`
        : all === 1 ? "its item place can't" : `none of its ${all} item places can`} be reached with what the player has by then`),
    missing: (n) => miss(3, n === 1 ? "an item place needs an item this world doesn't have" : `${n} item places need items this world doesn't have`),
    wall: miss(4, 'it has no opening on a wall that needs one ("Require same wall" is ticked)'),
    onward: (n) => miss(5, `${n === 1 ? "the way on can't be opened" : "not every way on can be opened"} with what the player has by then`),
});

/** One room's sentence in the stop text (`libraryEntryLoss.noRoomSuitsSentence`). */
export const slotMissSentence = (entry, { reason }) => `"${entry.name ?? entry.entry_id}": ${reason}.`;

/**
 * The plan's side of one node. All are maps item name → count.
 * @param {object} plan the sphere plan
 * @param {object} node
 * @param {object[]} nodes the whole tree
 * @param {{startingItems?: string[], heldAt: (node: object) => ({items: object}|null)}} opts `heldAt`: what is
 *   collectable when a node is first reached (`sphereHeldItems`)
 * @returns {{held: Map, sure: Map, world: Map, onward: (child: object) => Map}} `held`: what the player can have on
 *   first reaching the node; `sure`: what they certainly carry there, the locks on the way and the starting items, so
 *   the way back may ask for no more; `world`: every item there is; `onward(child)`: what they can have when the plan
 *   first takes them to that child
 */
export function sphereSlot(plan, node, nodes, { startingItems = [], heldAt }) {
    const plus = (counts, more) => {
        const m = new Map(counts);
        for (const i of more) m.set(i, (m.get(i) ?? 0) + 1);
        return m;
    };
    const locksTo = (from) => {
        const m = plus([], startingItems);
        for (let n = from; n; n = n.parent == null ? null : nodes.find((x) => x.index === n.parent)) {
            for (const i of n.gate ?? []) m.set(i, Math.max(m.get(i) ?? 0, n.gateCounts?.[i] ?? 1));
        }
        return m;
    };
    const at = (n) => {
        const held = heldAt(n);
        return held ? plus(Object.entries(held.items), startingItems) : locksTo(n);
    };
    return {
        held: at(node),
        sure: locksTo(node),
        world: plus([], [...startingItems, ...plan.spheres.flatMap((s) => [...(s.items ?? []), ...(s.introduced ?? [])])]),
        onward: at,
    };
}

/**
 * The openings and places one room gives one node, entered one way.
 * @param {object} o
 * @param {{held: Map, world: Map}} o.slot
 * @param {number} o.nItems how many items the node puts here
 * @param {object[]} o.places one rule per item place
 * @param {{id: string, side: string, need: object, keepsThing?: boolean}[]} o.exits the openings left for the ways on;
 *   `keepsThing`: what stands on it can't give way to a lock (`lockMayReplace`)
 * @param {{side: string, held: Map, rule?: object, gate?: string[]}[]} o.children
 * @param {boolean} [o.sameWall] a child takes only an opening on its own wall
 * @param {string} [o.wayInSide] the wall of the opening the player comes in by, which is not in `exits`
 * @returns {{exits: Map<string, string>, places: number[]} | {miss: SlotMiss}} `exits`: opening → the child side it
 *   serves; `places`: the reachable ones, in order
 */
export function placeInSlot({ slot, nItems, places, exits, children, sameWall = false, wayInSide = null }) {
    if (exits.length < children.length) return { miss: SLOT_MISS.openings };
    if (places.length < nItems) return { miss: SLOT_MISS.places };
    const open = places.map((_, i) => i).filter((i) => ruleHolds(places[i], slot.held));
    if (open.length < nItems) return { miss: SLOT_MISS.reach(open.length, places.length) };
    const shut = places.filter((rule) => !ruleHolds(rule, slot.world)).length;
    if (shut > 0) return { miss: SLOT_MISS.missing(shut) };
    const onOwnWall = (e, c) => (e.side === c.side ? 1 : 0);
    const locked = (c) => (c.rule ? c.rule.rule !== 'True_' : (c.gate ?? []).length > 0);
    const can = children.map((c) => exits.filter((e) => ruleHolds(e.need, c.held) && (!sameWall || e.side === c.side)
        && !(e.keepsThing && locked(c)))
        .sort((a, b) => onOwnWall(b, c) - onOwnWall(a, c)));
    // every way to share the openings out (a room has few); the one with most children on their own wall, first found wins
    let best = null;
    const used = new Map();
    const share = (i, score) => {
        if (best && score + (children.length - i) <= best.score) return;
        if (i === children.length) { best = { score, exits: new Map(used) }; return; }
        for (const e of can[i]) {
            if (used.has(e.id)) continue;
            used.set(e.id, children[i].side);
            share(i + 1, score + onOwnWall(e, children[i]));
            used.delete(e.id);
        }
    };
    share(0, 0);
    if (best) return { exits: best.exits, places: open };
    // openings there are, but too few can take the plan's lock
    if (exits.filter((e) => !e.keepsThing).length < children.filter(locked).length) return { miss: SLOT_MISS.openings };
    const bare = sameWall ? children.filter((c) => !exits.some((e) => e.side === c.side)) : [];
    if (bare.some((c) => c.side !== wayInSide)) return { miss: SLOT_MISS.wall };
    // the wall has an opening, and the player came in by it: this way in leaves one too few, another may do better
    if (bare.length > 0) return { miss: SLOT_MISS.openings };
    return { miss: SLOT_MISS.onward(children.length) };
}

// What a door that only asks for items is made of. Any other field means it does more than that (a button, rope or pole
// opens it, it remembers, it raises an event, it is struck or pulled), and a new kind counts as more until it is named here.
const ITEM_DOOR_FIELDS = new Set(['id', 'name', 'color', 'display', 'feature', 'clear_set_type', 'clear_set', 'clear_rule']);

/** Every name something in the room sends by itself: a door that asks for one is no item door. */
function roomSignals({ obstacleLib, buttonLib }) {
    return new Set([
        ...Object.values(buttonLib ?? {}).flatMap((b) => [b?.holds, b?.latch?.event]),
        ...Object.values(obstacleLib ?? {}).flatMap((e) => [e?.activates, e?.event, e?.opened_by, ...(e?.events ?? []).map((v) => v?.name)]),
    ].filter((n) => typeof n === 'string'));
}

/** Is `rule` surely at least as strict as `other`? Read off their shape: `false` can also mean "not seen". */
function asksAtLeast(rule, other) {
    if (other.rule === 'True_' || rule.rule === 'False_' || JSON.stringify(rule) === JSON.stringify(other)) return true;
    if (rule.rule === 'Or') return rule.children.every((r) => asksAtLeast(r, other));
    if (other.rule === 'And') return other.children.every((o) => asksAtLeast(rule, o));
    return (rule.rule === 'And' && rule.children.some((r) => asksAtLeast(r, other)))
        || (other.rule === 'Or' && other.children.some((o) => asksAtLeast(rule, o)));
}

/**
 * May a lock with `rule` stand in the place of obstacle `id`? Only of a door that asks for items and does nothing else, and
 * only when `rule` surely asks for all of them. Anything else stays where it is.
 * @param {{obstacleLib?: object, buttonLib?: object}} room a room's payload or world
 * @param {string|null|undefined} id
 * @param {object|null} rule the lock's rule, or a rule it will hold (the room's own need at that exit)
 */
export function lockMayReplace(room, id, rule) {
    if (id == null) return true;
    const lib = { ...DEFAULT_OBSTACLES, ...room.obstacleLib };
    const entry = lib[id];
    if (!entry || Object.keys(entry).some((k) => !ITEM_DOOR_FIELDS.has(k))) return false;
    const asks = compileAccessRule([{ obstacles: [id] }], lib);
    const said = JSON.stringify(asks);
    if ([...roomSignals(room)].some((n) => said.includes(JSON.stringify(n)))) return false;
    return asksAtLeast(rule ?? { rule: 'True_' }, asks);
}

/**
 * The floor cells beside a cell of a tile room: the steps a player has who comes in there. A step onto a door's cell IS the
 * crossing, so when each of them is a door the plan locks, whoever comes in is shut in.
 * @param {{width: number, height: number, tiles: number[]}} room
 * @param {{x: number, y: number}} cell
 * @returns {string[]} `"x,y"`
 */
export function floorBeside({ width, height, tiles }, { x, y }) {
    return [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]]
        .filter(([cx, cy]) => cx >= 0 && cy >= 0 && cx < width && cy < height && tiles[cy * width + cx] === TILE_FLOOR)
        .map(([cx, cy]) => `${cx},${cy}`);
}

/**
 * The first way in that suits, or the miss of the one that came closest.
 * @template W
 * @param {W[]} ways
 * @param {(way: W) => ({miss: SlotMiss}|object)} tryWay
 */
export function firstWayThatFits(ways, tryWay) {
    let closest = SLOT_MISS.openings;
    for (const way of ways) {
        const fit = tryWay(way);
        if (!fit.miss) return { ...fit, way };
        if (fit.miss.stage > closest.stage) closest = fit.miss;
    }
    return { miss: closest };
}

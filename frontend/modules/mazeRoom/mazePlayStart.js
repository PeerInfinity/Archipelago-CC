/**
 * mazeRoom/mazePlayStart — **THE ENGINE'S RULES, HELD TO WHAT PLAY GIVES FROM THE SAME START** (maze-export-play-start).
 *
 * In a room with a block, a button or a strike item the engine's rule search (`mazeRoomEngine.blockWorldAccessRules`)
 * lets the player step back onto the exit they came in by and go on, with the button down or the block moved. In play that
 * step LEAVES the room, and coming back finds it reset. So such a rule could promise a target play can't reach. ⚖ The
 * maintainer 2026-12-07: where the maze must differ from the game, the stricter rule.
 *
 * Play's own walk is `playWalk`: `step` with waiting, ended by every exit a move lands on, the one the player stands on at the
 * start too. Each rule is asked at its smallest item sets. All reached: the rule stays, byte for byte.
 * Else it becomes the smallest item sets that satisfy the engine's rule AND reach the target in play; none: `False_`.
 * It can only get stricter. As in the engine's search, more items are taken to only open more.
 *
 * ⛓ The search's bounds never refuse a room here: a set play's walk can't finish within its cap counts as not reached, and
 *   past `BLOCK_WORLD_MAX_ITEMS` items only the rule's own smallest sets are kept (each stricter, never looser).
 * ⛓ THE BUDGET: the save runs on the page, and 12 items are 4,096 sets. So the room is asked in three passes: every rule's own
 *   sets, and all items together, without a budget (what play keeps, stays, and a way that is there is not lost); then, within
 *   `PLAY_START_MAX_STATES`, one smallest set for each broken rule, by leaving out one item at a time; then all sets, with what
 *   is left. What is found by then is kept: stricter, never looser. It counts states, not time, so every computer writes the
 *   same rule.
 * ⛓ COUNTS: the engine's search never tries an ENTRY GATE's items, so a gate asking for two keys gets this far. An item is
 *   tried at the highest count the room asks for, and the rule names that count.
 *
 * A room without a block, button or strike item has no state besides the player's place, so stepping back adds nothing: it
 * comes back as it is. So does a room whose start is no exit: there the engine's search ends at every exit, as play does.
 *
 * ⛓ WHO CALLS IT: the APWorld Editor's room save (`mazeRegionRoundTrip.save`), the one path whose saved world keeps the
 *   room's buttons, blocks and strike items. The lab's export does not: a finished file holds the room flattened to walls and
 *   one gate per exit or item, where the engine's rule is right and this one would shut a working exit.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only calls the engine; nothing in the closure imports it.
 */
import {
    BLOCK_WORLD_MAX_ITEMS, BLOCK_WORLD_MAX_STATES, INPUT_WAIT, createState, getExitAt, mazeVisitedKey, step, worldInputs,
} from './mazeRoomEngine.js';
import { askedItems, ruleItemCounts } from './mazeHandRule.js';
import { worldIsPriced } from './mazeDerivationStatus.js';
import { makeAndRule, makeHasRule, makeOrRule } from '../shared/rulesJsonBuilder.js';

const cellKey = (p) => `${p.x},${p.y}`;
/** An item set is a list of `[name, count]`. `big` holds everything `small` does. */
const within = (small, big) => small.every(([n, c]) => big.some(([m, d]) => m === n && d >= c));

/**
 * The item sets of a rule the block-world search wrote (`Or` of `And`s of `Has`), as it wrote them: already the smallest. It
 * writes no count and no other kind: an obstacle that asks for one is refused by the engine before a rule exists.
 */
function setsOf(rule) {
    switch (rule.rule) {
        case 'True_': return [[]];
        case 'False_': return [];
        case 'Has': return [[[rule.args.item_name, 1]]];
        case 'And': return [rule.children.map((c) => [c.args.item_name, 1])];
        case 'Or': return rule.children.flatMap(setsOf);
        default: throw new Error(`mazePlayStart: the block-world search wrote a rule of kind "${rule.rule}"`);
    }
}

function* setsOfSize(items, k, from = 0, acc = []) {
    if (acc.length === k) { yield [...acc]; return; }
    for (let i = from; i <= items.length - (k - acc.length); i++) yield* setsOfSize(items, k, i + 1, [...acc, items[i]]);
}

/** ⛓ What passes 2 and 3 may cost in one room, in states: a quarter of ONE search of the engine's at its cap. */
export const PLAY_START_MAX_STATES = BLOCK_WORLD_MAX_STATES / 4;

/**
 * Play's walk from the room's entrance with `set` in hand: `step` with waiting, ended by every exit a move lands on. It is
 * `mazeHazardRule.hazardReachCells` without hazards (a row holds the two together), but it STOPS once every cell of `wanted` is
 * reached, which in a room full of blocks is long before the last state.
 *
 * @returns {{cells: Set<string>, states: number, whole: boolean}} `whole`: a cell that isn't in `cells` is not reached. A search
 *   that hits `maxStates` is whole too: what it did not find counts as not reached.
 */
export function playWalk(world, set, wanted, maxStates = BLOCK_WORLD_MAX_STATES) {
    const w = { ...world, items: new Map() }; // AP mode: a pickup grants nothing
    const first = createState(w);
    first.inventory = new Map(set);
    const inputs = [...new Set([...worldInputs(w), INPUT_WAIT])];
    const seen = new Set([mazeVisitedKey(first)]);
    const cells = new Set([cellKey(first.player_pos)]);
    const missing = new Set(wanted);
    missing.delete(cellKey(first.player_pos));
    const queue = [first];
    for (let i = 0; i < queue.length; i++) {
        if (missing.size === 0) return { cells, states: seen.size, whole: false };
        const { x, y } = queue[i].player_pos;
        for (const input of inputs) {
            const next = step(w, queue[i], input);
            if (next === null) continue;
            const p = next.player_pos;
            cells.add(cellKey(p));
            missing.delete(cellKey(p));
            if ((p.x !== x || p.y !== y) && getExitAt(w, p.x, p.y) !== null) continue; // the room is left
            const k = mazeVisitedKey(next);
            if (seen.has(k)) continue;
            if (seen.size >= maxStates) return { cells, states: seen.size, whole: true };
            seen.add(k);
            queue.push(next);
        }
        queue[i] = null; // its successors are queued: let it go
    }
    return { cells, states: seen.size, whole: true };
}

/**
 * @param {object} world a deserialized room; the start is its `entrance`
 * @param {object} extracted `extractPathsAndObstacles(world)`, not mutated
 * @param {{walk?: Function, budget?: number}} [seams] for the rows: play's walk, and another budget
 * @returns {object} `extracted` itself when play keeps every rule, else a copy with the stricter `access_rule`s
 */
export function heldToPlay(world, extracted, { walk = playWalk, budget = PLAY_START_MAX_STATES } = {}) {
    // where the start is no exit, nothing is let off: the engine's search too ends at every exit
    if (!worldIsPriced(world) || getExitAt(world, world.entrance.x, world.entrance.y) === null) return extracted;
    const walks = new Map();
    let left = null; // no budget yet
    const reaches = (set, target, wanted = [target]) => {
        const k = JSON.stringify([...set].sort());
        const known = walks.get(k);
        if (known?.cells.has(target)) return true;
        if (known?.whole || (left !== null && left <= 0)) return false;
        const r = left === null ? walk(world, set, wanted) : walk(world, set, wanted, left);
        if (left !== null) left -= r.states;
        walks.set(k, r);
        return r.cells.has(target);
    };
    // pass 1: every rule's own sets, each set asked once for all the targets it is said to reach
    const targets = [...extracted.exits, ...extracted.locations].map((t) => ({ t, engine: setsOf(t.access_rule), at: cellKey(t.position) }));
    const wantedOf = (set) => targets.filter((x) => x.engine.some((s) => within(s, set) && within(set, s))).map((x) => x.at);
    for (const x of targets) {
        x.kept = x.engine.filter((s) => reaches(s, x.at, wantedOf(s)));
        x.found = [];
    }
    const broken = targets.filter((x) => x.kept.length < x.engine.length);
    if (broken.length === 0) return extracted;

    const named = new Map(askedItems(world).items);
    for (const { t } of targets) for (const n of ruleItemCounts(t.access_rule).keys()) if (!named.has(n)) named.set(n, 1);
    const items = [...named].sort(([a], [b]) => (a < b ? -1 : 1));
    /** Not said yet by a set that is kept, and inside the engine's rule. */
    const asks = (x, set) => ![...x.kept, ...x.found].some((s) => within(s, set)) && x.engine.some((s) => within(s, set));
    // with everything in hand, up to the engine's own cap: the budget must not turn a way that is there into "never"
    const ats = broken.map((x) => x.at);
    const open = items.length <= BLOCK_WORLD_MAX_ITEMS ? broken.filter((x) => reaches(items, x.at, ats)) : [];
    left = budget;
    // pass 2: one smallest set for each broken rule
    for (const x of open) {
        let set = items;
        for (const i of items) {
            const less = set.filter((o) => o !== i);
            if (x.engine.some((s) => within(s, less)) && reaches(less, x.at)) set = less;
        }
        if (asks(x, set)) x.found.push(set);
    }
    // pass 3: every set, smallest first
    for (const x of open) {
        for (let k = 0; k <= items.length && left > 0; k++) {
            for (const set of setsOfSize(items, k)) if (asks(x, set) && reaches(set, x.at)) x.found.push(set);
        }
    }
    const place = (set) => set.map(([n]) => String(items.findIndex(([m]) => m === n)).padStart(2, '0')).join();
    const held = new Map(broken.map(({ t, kept, found }) => {
        const all = [...kept, ...found.sort((a, b) => a.length - b.length || (place(a) < place(b) ? -1 : 1))];
        // a rule of the engine's kept beside a smaller set found here would be said twice
        const least = all.filter((s) => !all.some((o) => o !== s && o.length < s.length && within(o, s)));
        return [t, { ...t, access_rule: least.length === 0 ? { rule: 'False_' } : makeOrRule(least.map((s) => makeAndRule(s.map(([n, c]) => makeHasRule(n, c))))) }];
    }));
    const hold = (t) => held.get(t) ?? t;
    return { ...extracted, exits: extracted.exits.map(hold), locations: extracted.locations.map(hold) };
}

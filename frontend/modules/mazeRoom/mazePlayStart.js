/**
 * mazeRoom/mazePlayStart — **THE ENGINE'S RULES, HELD TO WHAT PLAY GIVES FROM THE SAME START** (maze-export-play-start).
 *
 * In a room with a block, a button or a strike item the engine's rule search (`mazeRoomEngine.blockWorldAccessRules`)
 * lets the player step back onto the exit they came in by and go on, with the button down or the block moved. In play that
 * step LEAVES the room, and coming back finds it reset. So such a rule could promise a target play can't reach. ⚖ The
 * maintainer 2026-12-07: where the maze must differ from the game, the stricter rule.
 *
 * Play's own walk is `mazeHazardRule.hazardReachCells`: `step` with waiting, ended by every exit a move lands on, the one the
 * player stands on at the start too. Each rule is asked at its smallest item sets. All reached: the rule stays, byte for byte.
 * Else it becomes the smallest item sets that satisfy the engine's rule AND reach the target in play; none: `False_`.
 * It can only get stricter. As in the engine's search, more items are taken to only open more.
 *
 * ⛓ The search's bounds never refuse a room here: a set play's walk can't finish within its cap counts as not reached, and
 *   past `BLOCK_WORLD_MAX_ITEMS` items only the rule's own smallest sets are kept (each stricter, never looser).
 *
 * A room without a block, button or strike item has no state besides the player's place, so stepping back adds nothing: it
 * comes back as it is.
 *
 * ⛓ WHO CALLS IT: the APWorld Editor's room save (`mazeRegionRoundTrip.save`), the one path whose saved world keeps the
 *   room's buttons, blocks and strike items. The lab's export does not: a finished file holds the room flattened to walls and
 *   one gate per exit or item, where the engine's rule is right and this one would shut a working exit.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only calls the engine; nothing in the closure imports it.
 */
import { BLOCK_WORLD_MAX_ITEMS } from './mazeRoomEngine.js';
import { askedItems, ruleItemCounts } from './mazeHandRule.js';
import { worldIsPriced } from './mazeDerivationStatus.js';
import { hazardReachCells } from './mazeHazardRule.js';
import { makeAndRule, makeHasRule, makeOrRule } from '../shared/rulesJsonBuilder.js';

const cellKey = (p) => `${p.x},${p.y}`;
const within = (small, big) => small.every((i) => big.includes(i));

/** The item sets of a rule the block-world search wrote (`Or` of `And`s of `Has`), as it wrote them: already the smallest. */
function setsOf(rule) {
    switch (rule.rule) {
        case 'True_': return [[]];
        case 'False_': return [];
        case 'Has': return [[rule.args.item_name]];
        case 'And': return [rule.children.map((c) => c.args.item_name)];
        case 'Or': return rule.children.flatMap(setsOf);
        default: throw new Error(`mazePlayStart: the block-world search wrote a rule of kind "${rule.rule}"`);
    }
}

function* setsOfSize(items, k, from = 0, acc = []) {
    if (acc.length === k) { yield [...acc]; return; }
    for (let i = from; i <= items.length - (k - acc.length); i++) yield* setsOfSize(items, k, i + 1, [...acc, items[i]]);
}

/**
 * @param {object} world a deserialized room; the start is its `entrance`
 * @param {object} extracted `extractPathsAndObstacles(world)`, not mutated
 * @returns {object} `extracted` itself when play keeps every rule, else a copy with the stricter `access_rule`s
 */
export function heldToPlay(world, extracted) {
    if (!worldIsPriced(world)) return extracted;
    const cells = new Map();
    const reaches = (set, target) => {
        const k = JSON.stringify([...set].sort());
        if (!cells.has(k)) {
            const r = hazardReachCells(world, world.entrance, new Set(set), []);
            cells.set(k, r.capped ? new Set() : r.cells);
        }
        return cells.get(k).has(target);
    };
    const targets = [...extracted.exits, ...extracted.locations];
    if (targets.every((t) => setsOf(t.access_rule).every((s) => reaches(s, cellKey(t.position))))) return extracted;

    const named = new Set(askedItems(world).items.keys());
    for (const t of targets) for (const n of ruleItemCounts(t.access_rule).keys()) named.add(n);
    const items = [...named].sort();
    const hold = (t) => {
        const engine = setsOf(t.access_rule);
        const at = cellKey(t.position);
        const kept = engine.filter((s) => reaches(s, at));
        if (kept.length === engine.length) return t;
        if (items.length <= BLOCK_WORLD_MAX_ITEMS && reaches(items, at)) {
            for (let k = 0; k <= items.length; k++) {
                for (const set of setsOfSize(items, k)) {
                    if (kept.some((s) => within(s, set)) || !engine.some((s) => within(s, set))) continue;
                    if (reaches(set, at)) kept.push(set);
                }
            }
        }
        // a rule of the engine's kept beside a smaller set found here would be said twice
        const least = kept.filter((s) => !kept.some((o) => o !== s && o.length < s.length && within(o, s)));
        return { ...t, access_rule: least.length === 0 ? { rule: 'False_' } : makeOrRule(least.map((s) => makeAndRule(s.map((i) => makeHasRule(i))))) };
    };
    return { ...extracted, exits: extracted.exits.map(hold), locations: extracted.locations.map(hold) };
}

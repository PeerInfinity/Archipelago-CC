/**
 * ⛓⛓ THE GATE QUOTIENT (session tile-k-bprime-lure, ⚖ design-13 2026-12-08 "build M2, the quotient memo"): the level-world
 * reach memo (`cachedReach`) keyed by what an inventory DOES rather than what it IS, for the items the engine reads only
 * through rule gates.
 *
 * WHY. K-b′'s moving lure gates L40's chaser cells with Or(Sword, Ghost Spear, Wand, Shield×1) / Or(…, Shield×2) — the
 * only rules in L40 that name the Wand or the Shield — so those two items join L40's lattice (512 → 3,072 points) though
 * every point that holds the same gate TRUTHS walks the same world. Keying the memo by those truths makes the rank walk
 * search each distinct world once (L40 laid: 9,504 → 2,731 searches) with the answer byte-identical.
 *
 * THE PROOF IS STRUCTURAL (`gateOnlyItems`), not a string search over the world's text. An axis item is QUOTIENTED only
 * if EVERY place it occurs in the data the engine reads — the world (its Maps included), the tile helpers and the tile
 * library — is the `args.item_name` of a `Has` node inside the `clear_rule` of a PURE rule gate: an `obstacleLib` entry
 * with `clear_set_type: 'rule'` and no key beyond `PURE_GATE_KEYS`, which the engine reads in exactly one way,
 * `isObstacleCleared` → `evaluateRuleAgainstInventory(clear_rule, inventory)` (`shared/procgen/library.js`). The entry's
 * `name` is a label there (`isObstacleCleared` never reads it for a rule entry). An occurrence ANYWHERE else — an action's
 * `item` (the engine strikes with it), a combo list, a button's token, a latch's event, a rule outside `obstacleLib`, a
 * helper, the tile library, a counted rule kind this walk does not take apart — is a DIRECT read, and the item is kept
 * whole, with that path named (`why`). The engine names no item in its own code, so the data IS its item-reading surface.
 *
 * WHAT HOLDS "NAMES NO ITEM" (`gateQuotient.test.js`): no string LITERAL in the whole relative import closure of the walk's
 * modules (static, side-effect and dynamic imports; comments stripped) is an item the proof admits in any corpus world,
 * but for an exact list of generation-time names (the concept catalogue, a template default). It does NOT cover: a name
 * COMPUTED at run time (concatenated, a template with `${…}`, built from parts); a name from data loaded at run time outside
 * the world/helpers/tile library (a fetch, a file read); a bare-package import (none in the closure today); an item the
 * proof admits only in a world outside the committed corpus. Any of those is a review question, not a pinned one.
 *
 * THE KEY (`gateQuotientKey`). For a lattice point: the items NOT quotiented, verbatim, and each gate that names a
 * quotiented item as its RESIDUAL rule — every quotiented `Has` replaced by the engine's own answer for that point
 * (`evaluateRuleAgainstInventory` on `inventoryOf(point)`: counts as the engine counts them), every other literal the point
 * already satisfies replaced by true, the rest kept, And/Or simplified. The engine evaluates a gate on the EFFECTIVE inventory
 * (the point plus the tokens a held button, a cut rope or a pressed latch adds — it only adds): a quotiented item is never
 * such a token (a token's name is a direct read above), so its literal answers the same with or without them; a literal the
 * point satisfies stays satisfied; the kept literals are read on the tokens and the point's own non-quotiented items, which
 * the key holds verbatim. So two points with equal keys clear every gate alike in every state, nothing else reads a
 * quotiented item, and the two walks are the same walk.
 */

import { evaluateRuleAgainstInventory } from '../../shared/procgen/library.js';
import { regionItems, inventoryOf } from './deriveTileLogic.js';

/** The keys a PURE rule gate may carry: the engine reads it only through `isObstacleCleared`. */
export const PURE_GATE_KEYS = Object.freeze(['id', 'name', 'clear_set_type', 'clear_rule', 'color', 'display']);

const isPureGate = (entry) => entry && typeof entry === 'object' && entry.clear_set_type === 'rule' && entry.clear_rule
    && Object.keys(entry).every((k) => PURE_GATE_KEYS.includes(k));

/** Every string leaf of `value` that is one of `names`, as `[name, path]` — Maps, Sets, arrays and plain objects walked. */
function occurrences(value, names, path, out, seen) {
    if (typeof value === 'string') {
        if (names.has(value)) out.push([value, path]);
        return out;
    }
    if (value === null || typeof value !== 'object' || seen.has(value)) return out;
    seen.add(value);
    if (value instanceof Map) {
        for (const [k, v] of value) { occurrences(k, names, [...path, '<key>'], out, seen); occurrences(v, names, [...path, String(k)], out, seen); }
    } else if (value instanceof Set) {
        for (const v of value) occurrences(v, names, [...path, '<member>'], out, seen);
    } else if (Array.isArray(value)) {
        value.forEach((v, i) => occurrences(v, names, [...path, String(i)], out, seen));
    } else {
        for (const [k, v] of Object.entries(value)) occurrences(v, names, [...path, k], out, seen);
    }
    return out;
}

/** The node at `path` under `root` (plain objects and arrays only — `obstacleLib` is one). */
const at = (root, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), root);

/**
 * Is the occurrence at `path` (under the walked `{world, helpers, tileLib}`) a gate read — the `item_name` of a `Has`
 * inside a pure gate's `clear_rule` — or that gate's label? Returns `'gate'`, `'label'` or `null` (a direct read).
 */
function siteOf(roots, path) {
    if (path[0] !== 'world' || path[1] !== 'obstacleLib') return null;
    const entry = roots.world.obstacleLib?.[path[2]];
    if (!isPureGate(entry)) return null;
    if (path.length === 4 && path[3] === 'name') return 'label';
    if (path[3] !== 'clear_rule' || path.at(-1) !== 'item_name' || path.at(-2) !== 'args') return null;
    const node = at(entry, path.slice(3, -2));
    return node?.rule === 'Has' && Object.keys(node.args).every((k) => k === 'item_name' || k === 'count') ? 'gate' : null;
}

/**
 * Which of the world's axis items (`regionItems`) the engine reads ONLY through pure rule gates: `{items, gates, why}` —
 * `items` the quotiented ones (sorted), `gates` `[[id, clear_rule]…]` every pure gate naming one of them (sorted by id),
 * `why` item → the first path that reads it directly (the items kept whole; an item with no occurrence at all is kept
 * whole too: nothing to quotient). `force` (MUTANTS ONLY): items quotiented whatever the proof says.
 */
export function gateOnlyItems(world, helpers = null, tileLib = null, { force = [] } = {}) {
    const axis = regionItems(world);
    const names = new Set(axis);
    const roots = { world, helpers, tileLib };
    const hits = occurrences(roots, names, [], [], new Set());
    const direct = new Map();
    const gated = new Set();
    for (const [item, path] of hits) {
        const site = siteOf(roots, path);
        if (site === null) { if (!direct.has(item)) direct.set(item, path.join('.')); } else if (site === 'gate') gated.add(item);
    }
    const why = new Map();
    for (const item of axis) {
        if (direct.has(item)) why.set(item, `read directly at ${direct.get(item)}`);
        else if (!gated.has(item)) why.set(item, 'no gate names it');
    }
    const items = axis.filter((i) => !why.has(i) || force.includes(i));
    const Q = new Set(items);
    const gates = Object.entries(world.obstacleLib ?? {})
        .filter(([, e]) => isPureGate(e) && occurrences(e.clear_rule, Q, [], [], new Set()).length > 0)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([id, e]) => [id, e.clear_rule]);
    return { items, gates, why };
}

const TRUE = Object.freeze({ rule: 'True_' });
const FALSE = Object.freeze({ rule: 'False_' });

/**
 * `rule` as the point `inv` leaves it: a quotiented `Has` replaced by its answer on `inv`; any other `Has` that `inv` already
 * satisfies replaced by true (the engine's effective inventory only ADDS to the point — a held button, a cut rope, a pressed
 * latch — so it stays true in every state; one `inv` does not satisfy is kept, a token may satisfy it); And/Or simplified;
 * any other node verbatim.
 */
export function residualRule(rule, Q, inv) {
    if (rule?.rule === 'Has') {
        if (Q.has(rule.args?.item_name)) return evaluateRuleAgainstInventory(rule, inv) ? TRUE : FALSE;
        return evaluateRuleAgainstInventory(rule, inv) ? TRUE : rule;
    }
    if (rule?.rule !== 'And' && rule?.rule !== 'Or') return rule;
    const and = rule.rule === 'And';
    const kept = [];
    for (const child of rule.children ?? []) {
        const r = residualRule(child, Q, inv);
        if (r.rule === (and ? 'False_' : 'True_')) return r;
        if (r.rule !== (and ? 'True_' : 'False_')) kept.push(r);
    }
    if (kept.length === 0) return and ? TRUE : FALSE;
    return kept.length === 1 ? kept[0] : { rule: rule.rule, children: kept };
}

/**
 * The memo key for a level world's lattice points, or `null` when nothing is quotiented (the memo keys the point itself).
 * `(point) => string`: the point's non-quotiented items in order, then each quotient gate's residual rule. `opts` as
 * `gateOnlyItems`'s.
 */
export function gateQuotientKey(world, helpers = null, tileLib = null, opts = {}) {
    const { items, gates } = gateOnlyItems(world, helpers, tileLib, opts);
    if (items.length === 0) return null;
    const Q = new Set(items);
    return (point) => {
        const inv = inventoryOf(point);
        return `${point.filter((i) => !Q.has(i)).join('\u0001')}|q:${gates.map(([, r]) => JSON.stringify(residualRule(r, Q, inv))).join(';')}`;
    };
}

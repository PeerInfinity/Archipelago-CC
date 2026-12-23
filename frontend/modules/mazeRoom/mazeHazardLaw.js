/**
 * mazeRoom/mazeHazardLaw — **A GENERATED HAZARD SET IS KEPT ONLY IF IT IS NEUTRAL** (⛓ CONTENT SETS HAZ-1; ⚖ the maintainer
 * 2026-12-05, Q3 "Only harmless placements": "A hazard set is kept only if, with waiting allowed, every entrance, exit
 * and item in the room stays reachable exactly as without it (the same rule ledges follow)").
 *
 * THE LAW (design-11's measurable form). For every ENTRY of the room, every TARGET, and every inventory of the room's
 * own ITEM AXIS, the autopather's time-expanded search (`findPath` with `hazards` and `allowWait`) reaches the target
 * exactly when the same search without hazards does. Waiting is bounded by the LCM of the cycles: the search's state
 * is `(x, y, t mod LCM)`, waiting is one of its moves, so it is finite.
 *
 *   · ENTRIES — the entrance and EVERY exit tile. The arrival tiles (the exits a linked reverse exit lands on) are not
 *     known when the content modules run, and every exit is a superset of them: the law errs stricter.
 *   · TARGETS — every exit tile and every location (`world.items`' keys). Exits are dead ends (`excludeOtherExits`),
 *     as the extractor treats them.
 *   · THE AXIS — every item the room's obstacles and entry gates name (a `clear_set` combination, `opened_by`, a
 *     `clear_rule`'s `Has`), less the HELD tokens (a button's `holds`, an obstacle's `activates`, a pulser's token, a
 *     trap's `active`): those are derived per step, never carried. Inventories: every subset. A room whose axis the
 *     law cannot read (a counted `Has`, a rule kind other than Has/And/Or/True_/False_) or whose axis is over
 *     `HAZARD_LAW_MAX_AXIS` gets no hazards: a SKIP, recorded, never a throw.
 *   · THE ARRIVAL PHASE. Entries are reserved (`applyHazards`: no hazard path holds the entrance, an exit or a
 *     location), so waiting on an entry is always legal: an arrival at any phase can wait to phase 0. Checking from
 *     t = 0 therefore checks every arrival phase.
 *
 * Both sides use the SAME search with the same oracle (its clearance judgement, its exit rule), so whatever the
 * autopather does not model cancels: the law measures only what the hazards change.
 *
 * ⛔ OUTSIDE THE ENGINE CLOSURE: it only CALLS the autopather and `hazardPathGen`.
 */
import { findPath } from './mazeAutopather.js';
import { worldIsPriced } from './mazeDerivationStatus.js';
import { generateHazards } from '../shared/procgen/contentModules/hazardPathGen.js';

/** ⛔ The largest item axis the law enumerates (2^n inventories); a larger room gets no hazards. */
export const HAZARD_LAW_MAX_AXIS = 10;

/**
 * Why a room gets no hazards at all (recorded on the world's shortfall, apart from the law's own rejections).
 * ⚖ planner (HAZ-1): a room the ENGINE PRICES gets none — `mazeDerivationStatus.worldIsPriced`, the definition
 * `derivationContext` uses (an item action, a block or a button): the runtime refuses hazards in an item-action world
 * by name (`planItemActions`), and the autopather the law runs does not model blocks or buttons.
 */
export const HAZARD_ROOM_SKIPS = Object.freeze({
    priced: 'the room is priced (an item action, a block or a button): the runtime refuses hazards with item actions, and the law\'s search does not model blocks or buttons',
    axisUnreadable: 'the law cannot read the room\'s item axis',
    axisTooLarge: `the room's item axis is over ${HAZARD_LAW_MAX_AXIS} items`,
});

const key = (x, y) => `${x},${y}`;

/** The `Has` items of a clear rule; null when the rule is one the law cannot read. */
function ruleItems(rule, out) {
    switch (rule?.rule) {
        case 'True_': case 'False_': return out;
        case 'Has':
            if ((rule.args?.count ?? 1) > 1 || typeof rule.args?.item_name !== 'string') return null;
            out.add(rule.args.item_name);
            return out;
        case 'And': case 'Or':
            for (const child of rule.children ?? []) if (!ruleItems(child, out)) return null;
            return out;
        default:
            return null;
    }
}

function libEntryItems(entry, out) {
    if (!entry) return out;
    if ((entry.clear_set_type ?? 'combo_list') === 'rule') {
        if (entry.clear_rule && !ruleItems(entry.clear_rule, out)) return null;
    } else {
        for (const combo of entry.clear_set ?? []) for (const i of combo) out.add(i);
    }
    if (entry.opened_by) out.add(entry.opened_by);
    return out;
}

/**
 * ⛓ The SIGNALS the room derives for itself (a held button's, an obstacle's `activates`, a pulser's token, a trap's
 * `active`): never an AP item, so never on the axis. Exported for the lab's hand-rule check (F7), which reads the
 * same set rather than a second spelling of it.
 */
export function lawHeldSignals(world) {
    const lib = world.obstacleLib ?? {};
    const held = new Set(Object.values(world.buttonLib ?? {}).map((b) => b?.holds).filter(Boolean));
    for (const e of Object.values(lib)) if (e?.activates) held.add(e.activates);
    for (const p of world.pulsers ?? []) if (p?.token) held.add(p.token);
    for (const t of Object.values(world.trapLib ?? {})) if (t?.active) held.add(t.active);
    return held;
}

/**
 * **THE ROOM'S ITEM AXIS**, sorted: `{ items }`, or `{ skip }` (a `HAZARD_ROOM_SKIPS` reason) when the law cannot
 * enumerate it.
 */
export function hazardLawAxis(world) {
    const lib = world.obstacleLib ?? {};
    const out = new Set();
    const ids = new Set(world.obstacles?.values() ?? []);
    for (const g of world.entryGates?.values() ?? []) if (g) ids.add(g);
    for (const id of ids) if (!libEntryItems(lib[id], out)) return { skip: HAZARD_ROOM_SKIPS.axisUnreadable };
    const held = lawHeldSignals(world);
    const items = [...out].filter((i) => !held.has(i)).sort();
    if (items.length > HAZARD_LAW_MAX_AXIS) return { skip: HAZARD_ROOM_SKIPS.axisTooLarge, size: items.length };
    return { items };
}

/** Every subset of `items`, as Sets, the empty one first. */
export function axisInventories(items) {
    const out = [];
    for (let m = 0; m < (1 << items.length); m++) out.push(new Set(items.filter((_, i) => m & (1 << i))));
    return out;
}

/** The room's ENTRIES (entrance + every exit tile) and TARGETS (every exit tile + every location), de-duplicated. */
export function hazardLawEnds(world) {
    const exits = [];
    for (const e of world.exits?.values() ?? []) if (typeof e?.x === 'number' && typeof e?.y === 'number') exits.push({ x: e.x, y: e.y });
    const uniq = (cells) => [...new Map(cells.map((c) => [key(c.x, c.y), c])).values()];
    const locations = [...(world.items?.keys() ?? [])].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; });
    return {
        entries: uniq([...(world.entrance ? [{ x: world.entrance.x, y: world.entrance.y }] : []), ...exits]),
        targets: uniq([...exits, ...locations]),
    };
}

/**
 * **WHAT THE ROOM REACHES**: one bit per (entry, inventory, target), `'1'` reached, `'0'` not, as a string. With
 * `hazards` non-empty the search is time-expanded and may wait; with none, the plain search. A target that is the
 * entry itself is reached (a path of length 0).
 */
export function reachSignature(world, { entries, targets }, inventories, hazards = null) {
    const withHazards = Array.isArray(hazards) && hazards.length > 0;
    let bits = '';
    for (const from of entries) {
        for (const inventory of inventories) {
            for (const t of targets) {
                const opts = {
                    inventory, obstacleLib: world.obstacleLib ?? undefined, excludeOtherExits: true,
                    ...(withHazards ? { hazards, allowWait: true } : {}),
                };
                bits += findPath(world, from, { kind: 'tile', x: t.x, y: t.y }, opts) ? '1' : '0';
            }
        }
    }
    return bits;
}

/**
 * **THE LAW, ASKED ONCE**: is `hazards` neutral in `world`? `{ neutral, skip? }`. A priced room, or one whose axis the
 * law cannot enumerate, is `{ neutral: false, skip }`.
 */
export function hazardsNeutral(world, hazards) {
    const ctx = hazardLawContext(world);
    if (ctx.skip) return { neutral: false, skip: ctx.skip };
    return { neutral: ctx.neutral(hazards) };
}

/**
 * The law's per-room context: the baseline (no hazards) measured once, and `neutral(hazards)` comparing a candidate
 * set against it. `{ skip }` for a room the law skips.
 */
export function hazardLawContext(world) {
    if (worldIsPriced(world)) return { skip: HAZARD_ROOM_SKIPS.priced };
    const axis = hazardLawAxis(world);
    if (axis.skip) return { skip: axis.skip };
    const ends = hazardLawEnds(world);
    const inventories = axisInventories(axis.items);
    const baseline = reachSignature(world, ends, inventories, null);
    return {
        axis: axis.items,
        ends,
        baseline,
        neutral: (hazards) => reachSignature(world, ends, inventories, hazards.map((h) => ({ ...h, phase: 0 }))) === baseline,
    };
}

/**
 * **PLACE HAZARDS UNDER THE LAW.** `hazardPathGen.generateHazards` (a shape from `shapeMix`, a path by its generator,
 * the path's tiles reserved once kept, a stop after `maxConsecutiveFails` failed attempts in a row) with the law as its
 * `accept` test: a candidate is kept only if the kept set plus it is neutral; a refused one counts as a failed attempt.
 * A room the law skips (`HAZARD_ROOM_SKIPS`) draws nothing.
 *
 * @returns {{ hazards: Array, stopReason: string, rejectedByLaw: number, skip?: string }}
 */
export function placeNeutralHazards(world, opts, rng) {
    if ((opts?.count ?? 0) <= 0 || !(opts?.shapeMix?.length)) return { hazards: [], stopReason: 'no_request', rejectedByLaw: 0 };
    const ctx = hazardLawContext(world);
    if (ctx.skip) return { hazards: [], stopReason: 'skipped', rejectedByLaw: 0, skip: ctx.skip };
    let rejectedByLaw = 0;
    const accept = (candidate, placed) => {
        if (ctx.neutral([...placed, candidate])) return true;
        rejectedByLaw++;
        return false;
    };
    const { hazards, stopReason } = generateHazards(world, { ...opts, accept }, rng);
    return { hazards, stopReason, rejectedByLaw };
}

/** No item is spelt with it. */
const CONDITION = '\u00a7condition ';

/**
 * Conditions the law can't read, each as an item of its own that is there or not; the same condition, the same item.
 *   · `swap(rule)` / `swapIn(world)` put the items in (`swapIn` returns a copy with its own `obstacleLib`);
 *   · `back(rule)` puts the conditions back;
 *   · `offAxis(rule, axis)` is the first condition in a swapped rule that the axis does not hold, or null.
 */
export function conditionItems() {
    const names = new Map(); // the condition as text → its item
    const conditions = new Map(); // the item → the condition
    // An And or Or can carry its parts under `args` instead of `children`: one condition, like any other the law can't read.
    const parts = (rule) => ((rule?.rule === 'And' || rule?.rule === 'Or') && Array.isArray(rule.children) ? rule.children : null);
    const read = (rule) => rule.rule !== 'And' && rule.rule !== 'Or' && ruleItems(rule, new Set()) !== null;
    const swap = (rule) => {
        if (parts(rule)) return { ...rule, children: parts(rule).map(swap) };
        if (!rule || read(rule)) return rule;
        const text = JSON.stringify(rule);
        if (!names.has(text)) {
            names.set(text, `${CONDITION}${names.size}`);
            conditions.set(names.get(text), rule);
        }
        return { rule: 'Has', args: { item_name: names.get(text) } };
    };
    const back = (rule) => {
        if (parts(rule)) return { ...rule, children: parts(rule).map(back) };
        const condition = rule?.rule === 'Has' ? conditions.get(rule.args.item_name) : undefined;
        return condition ? structuredClone(condition) : rule;
    };
    const offAxis = (rule, axis) => {
        for (const part of parts(rule) ?? []) {
            const found = offAxis(part, axis);
            if (found) return found;
        }
        const name = rule?.rule === 'Has' ? rule.args.item_name : null;
        return conditions.has(name) && !axis.includes(name) ? conditions.get(name) : null;
    };
    const swapIn = (world) => ({
        ...world,
        obstacleLib: Object.fromEntries(Object.entries(world.obstacleLib ?? {})
            .map(([id, e]) => [id, e?.clear_rule ? { ...e, clear_rule: swap(e.clear_rule) } : e])),
    });
    return { swap, swapIn, back, offAxis };
}

/**
 * Do the room's hazards keep someone who comes in by the entrance or an exit from an exit or a place they could walk to
 * without them (the law above)? A condition the law can't read counts as an item that is there or not. False for a room
 * the law skips all the same: priced, or more than `HAZARD_LAW_MAX_AXIS` items.
 *
 * A lock on an exit's own cell is not asked about: the search never walks on over an exit, so it decides only whether that
 * exit can be entered. If nobody is kept from anything with it open, nobody is with it shut.
 */
export function hazardsBlock(world) {
    if (!world.hazards?.length) return false;
    const onExit = new Set([...(world.exits?.values() ?? [])].map((e) => key(e.x, e.y)));
    const obstacles = new Map([...(world.obstacles ?? [])].filter(([cell]) => !onExit.has(cell)));
    const law = hazardLawContext(conditionItems().swapIn({ ...world, obstacles }));
    return !law.skip && !law.neutral(world.hazards);
}

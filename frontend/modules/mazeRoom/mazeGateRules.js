/**
 * mazeRoom/mazeGateRules — **A TARGET ALSO ASKS FOR THE GATES IN ITS WAY.**
 *
 * A finished room is the author's walls plus a gate, for its rule, on every exit and item. In the author's room the player
 * walks over an item whose rule does not hold; in the finished room its gate stands in the way of whatever lies behind it.
 * So an exit or item there also asks for what opens the gates (⚖ the maintainer 2026-12-23, "stricter rules instead").
 *
 * What a target asks for, over the finished room: for EVERY way in, the least sets of gates that open a way to it; one of
 * them has to be open. A gate is read as laid, the engine's rule and the author's together, and opens by its finished rule:
 * the items' answers are worked out together, from "nothing asked" on, until nothing changes, so two items in each other's
 * way ask for each other's rule once. An item without a rule that comes to ask for one has a gate from then on.
 *
 * Behind a gate that can never open, whatever can be reached only through it is "never" too.
 *
 * Everything is ANDed on: no rule gets looser. Where even with every gate open no way leads, nothing is added; that is
 * not a gate's doing. ⛔ A rule asking for an item the world does not have is not known to be one that never holds.
 */
import { simplifyRule } from '../procgenPipeline/regionAtlasAnalyzer.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { TILE_WALL } from '../shared/procgen/mazeAlgorithms/gridTiles.js';
import { smallestSets } from './mazeRuleSets.js';

const FALSE = Object.freeze({ rule: 'False_' });
const NEIGHBOURS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Ways kept to one target: a room with more keeps the ones with the fewest gates, those with a gate that never opens last. That
 * only makes a rule stricter, and never "never". */
const MAX_WAYS = 16;

/** Can `rule` never hold, whatever is held: `False_`, one inside an `And`, an `Or` of nothing else, too few left of an `AtLeast`. */
export function neverHolds(rule) {
    if (rule?.rule === 'AtLeast' && Array.isArray(rule.children)) return rule.children.filter((c) => !neverHolds(c)).length < rule.count;
    const parts = rule?.children ?? rule?.args?.rules; // ⛓ a condition kept as it was written has its parts under `args`
    if (rule?.rule === 'And') return !!parts?.some(neverHolds);
    if (rule?.rule === 'Or') return !!parts?.every(neverHolds);
    return rule?.rule === 'False_';
}
const isFree = (rule) => !rule || rule.rule === 'True_';

/* ── sets of gates, as numbers with one bit per gate ── */
const NONE = Object.freeze({ bits: 0n, size: 0 });
const setOf = (bits) => { let size = 0; for (let b = bits; b > 0n; b &= b - 1n) size += 1; return { bits, size }; };
const union = (a, b) => ((a.bits | b.bits) === a.bits ? a : setOf(a.bits | b.bits));
const without = (s, g) => (g !== null && (s.bits >> BigInt(g)) & 1n ? setOf(s.bits ^ (1n << BigInt(g))) : s);
const numbersOf = ({ bits }) => { const out = []; for (let b = bits, g = 0; b > 0n; b >>= 1n, g += 1) if (b & 1n) out.push(g); return out; };
/** The sets none of the others is part of, the smallest first; the ones with a gate of `dead` after all others. */
function least(sets, dead = 0n) {
    const out = [];
    const late = (s) => ((s.bits & dead) === 0n ? 0 : 1);
    for (const s of [...sets].sort((a, b) => late(a) - late(b) || a.size - b.size)) {
        if (out.some((o) => (o.bits & s.bits) === o.bits)) continue;
        out.push(s);
        if (out.length === MAX_WAYS) break;
    }
    return out;
}
const both = (a, b) => (b.length === 1 && b[0].size === 0 ? a : least(a.flatMap((x) => b.map((y) => union(x, y)))));
const sameSets = (a, b) => a.length === b.length && a.every((s) => b.some((o) => o.bits === s.bits));

const conjuncts = (rule) => (rule?.rule === 'And' ? rule.children.flatMap(conjuncts) : [JSON.stringify(rule)]);
const readable = (r) => !(r?.rule === 'Has' && !Number.isInteger(r.args?.count ?? 1))
    && !(/^Has(All|Any)$/.test(r?.rule) && !Array.isArray(r.args?.item_names)) && (r?.children ?? []).every(readable);

/** Does `rule` ask for one of `ways` (each a list of rules) already: by its text, whatever the kinds, or by its smallest item sets? */
function asksAlready(rule, ways) {
    const own = new Set(conjuncts(rule));
    if (ways.some((way) => way.every((r) => conjuncts(r).every((c) => own.has(c))))) return true;
    const sets = readable(rule) ? smallestSets(rule) : null;
    return sets !== null && sets.every((held) => ways.some((way) => way.every((r) => readable(r) && evaluateRuleAgainstInventory(r, held))));
}

/**
 * @param {{payload: object, exits: {id: string, x: number, y: number, rule?: object, leaves: boolean}[], items: {name: string,
 *   x: number, y: number, rule?: object}[], entrance: {x: number, y: number}, arrivals: {x: number, y: number}[]}} room the
 *   walls; the exits (`leaves`: the player can leave by it) and the marked items, each with its rule as laid; the cells the
 *   player starts on
 * @returns {{exits: Map<string, {rule: object, ways: string[][]}>, items: Map<string, {rule: object, ways: string[][]}>}} what
 *   each target asks for beside its own rule, and the items whose gates it asks for, one list per way; `False_` with the
 *   items whose gates never open. A target that asks for nothing more is absent.
 */
export function gateRulesOf(room) {
    // an item without a rule that comes to ask for one has a gate from then on: all is asked again
    for (const gated = new Set(room.items.filter((i) => !isFree(i.rule)).map((i) => i.name)); ;) {
        const result = gated.size === 0 ? { exits: new Map(), items: new Map() } : asked(room, gated);
        const more = [...result.items.keys()].filter((name) => !gated.has(name));
        if (more.length === 0) return result;
        for (const name of more) gated.add(name);
    }
}

function asked({ payload, exits, items, entrance, arrivals }, gated) {
    const { width, height, tiles } = payload;
    const at = ({ x, y }) => y * width + x;
    const gates = items.filter((i) => gated.has(i.name));
    const gateAt = new Map(gates.map((g, n) => [at(g), n]).reverse());
    const shut = new Set(gates.flatMap((g, n) => (neverHolds(g.rule) ? [n] : [])));
    const exitCells = new Set(exits.filter((e) => e.leaves).map(at));
    const next = (c) => {
        const x = c % width;
        const y = (c - x) / width;
        return NEIGHBOURS.map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
            .filter((n) => n.x >= 0 && n.y >= 0 && n.x < width && n.y < height && tiles[at(n)] !== TILE_WALL).map(at);
    };
    const passing = (c) => (gateAt.has(c) ? setOf(1n << BigInt(gateAt.get(c))) : NONE);

    // the places of the walk: every gate and every exit is one, and every stretch of free floor between them
    const placeOf = new Map();
    const places = [];
    const alone = (c) => gateAt.has(c) || exitCells.has(c);
    for (const first of tiles.keys()) {
        if (tiles[first] === TILE_WALL || placeOf.has(first)) continue;
        const cells = new Set([first]);
        for (const c of cells) {
            placeOf.set(c, places.length);
            if (!alone(first)) for (const n of next(c)) if (!alone(n)) cells.add(n);
        }
        places.push([...cells]);
    }
    const beside = places.map((cells, p) => [...new Set(cells.flatMap(next).map((c) => placeOf.get(c)))].filter((q) => q !== p));

    const home = at(entrance);
    const starts = [...new Set([entrance, ...arrivals].map(at))];

    // The gates that never open: the ones shut by their own rule, and the ones that lie, from some way in, behind such gates
    // only. Found by walking, before any way is dropped; ways through one of them are kept last.
    const dead = new Set(shut);
    const walk = (start, closed) => {
        const first = placeOf.get(start);
        const seen = new Set([first]);
        for (const p of seen) {
            if (p !== first && exitCells.has(places[p][0])) continue;
            for (const q of beside[p]) if (!closed.has(gateAt.get(places[q][0]))) seen.add(q);
        }
        return seen;
    };
    const anyWay = starts.map((start) => walk(start, new Set()));
    for (let before = -1; before !== dead.size;) {
        before = dead.size;
        const now = starts.map((start) => walk(start, dead));
        gates.forEach((g, n) => {
            const p = placeOf.get(at(g));
            if (starts.some((_, i) => anyWay[i].has(p) && !now[i].has(p))) dead.add(n);
        });
    }
    const deadBits = [...dead].reduce((bits, n) => bits | (1n << BigInt(n)), 0n);

    /** The least sets of gates on the ways from `start` to each place, its own included. An exit ends the way. */
    const waysFrom = (start) => {
        const first = placeOf.get(start);
        const ways = new Map([[first, [NONE]]]);
        const queue = new Set([first]);
        for (const p of queue) {
            queue.delete(p);
            if (p !== first && exitCells.has(places[p][0])) continue;
            for (const q of beside[p]) {
                if (q === first) continue;
                const had = ways.get(q) ?? [];
                const own = passing(places[q][0]);
                const now = least([...had, ...ways.get(p).map((s) => union(s, own))], deadBits);
                if (sameSets(had, now)) continue;
                ways.set(q, now);
                queue.add(q);
            }
        }
        return ways;
    };
    const from = new Map(starts.map((start) => [start, waysFrom(start)]));

    /** The gates on the ways from `start` to `cell`, or null: no way, or none is needed. */
    const waysBetween = (start, ways, cell, own) => {
        if (start !== cell) return ways.get(placeOf.get(cell)) ?? null;
        // the entrance on an exit is left by it: one step off and on again
        if (own !== null || start !== home || !exitCells.has(cell)) return null;
        const around = next(cell).filter((n) => !exitCells.has(n)).map(passing);
        return around.length > 0 ? around : null;
    };
    /** What those ways ask for, as alternative sets of gates; `own` = the target's own gate, not in its own way. */
    const askedOn = (here, own, asks) => least(here.flatMap((set) => {
        const others = without(set, own);
        const gatesOnIt = numbersOf(others);
        if ((others.bits & deadBits) !== 0n) return [];
        return gatesOnIt.reduce((way, g) => both(way, asks[g]), [others]);
    }));
    const waysTo = (cell, own, asks) => {
        let out = [NONE];
        for (const [start, ways] of from) {
            const here = waysBetween(start, ways, cell, own);
            if (here !== null) out = both(out, askedOn(here, own, asks));
        }
        return least(out.map((s) => without(s, own)));
    };
    let asks = gates.map(() => [NONE]);
    for (let settled = false; !settled;) {
        const now = gates.map((g, n) => both(asks[n], waysTo(at(g), n, asks))); // only ever more is asked, so it ends
        settled = now.every((sets, n) => sameSets(sets, asks[n]));
        asks = now;
    }

    /** The gates that never open on the ways to a target nobody can reach; with none right there, the ones further back. */
    const shutBefore = (cell, own, seen = new Set()) => {
        const found = new Set();
        const further = new Set();
        for (const [start, ways] of from) {
            const here = waysBetween(start, ways, cell, own);
            if (here === null || askedOn(here, own, asks).length > 0) continue;
            for (const g of here.flatMap(numbersOf)) if (g !== own) (shut.has(g) ? found : further).add(g);
        }
        if (found.size > 0) return found;
        for (const g of further) {
            if (seen.has(g) || !dead.has(g)) continue;
            seen.add(g);
            for (const f of shutBefore(at(gates[g]), g, seen)) found.add(f);
        }
        return found;
    };
    const names = (numbers) => numbers.map((g) => gates[g].name);

    const more = (target, own) => {
        if (neverHolds(target.rule)) return null;
        const ways = own === null ? waysTo(at(target), null, asks) : asks[own];
        if (ways.length === 0) return { rule: FALSE, ways: [names([...shutBefore(at(target), own)].sort((a, b) => a - b))] };
        const rules = ways.map((s) => numbersOf(s).map((g) => gates[g].rule).filter((r) => !isFree(r)));
        if (rules.some((way) => way.length === 0) || asksAlready(target.rule ?? { rule: 'True_' }, rules)) return null;
        const rule = simplifyRule({ rule: 'Or', children: rules.map((children) => simplifyRule({ rule: 'And', children })) });
        return { rule, ways: ways.map((s) => names(numbersOf(s))) };
    };
    const number = new Map(gates.map((g, n) => [g.name, n]));
    const collect = (list, id, ownOf) => new Map(list.map((t) => [t[id], more(t, ownOf(t))]).filter(([, m]) => m !== null));
    return { exits: collect(exits, 'id', () => null), items: collect(items, 'name', (i) => number.get(i.name) ?? null) };
}

function quoted(names) {
    const all = names.map((n) => `"${n}"`);
    return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}

/** ⚖ REPORT's wording for a check nobody can reach any more. */
const NEVER_IN_LOGIC = Object.freeze({ exit: 'never open in logic', check: 'never in logic' });

/** ⚖ REPORT's line for one target (`kind` 'exit' or 'check') that `gateRulesOf` answered `more` for. */
export function gateRuleSentence(kind, name, { rule, ways }) {
    const target = `${kind} "${name}"`;
    if (neverHolds(rule)) {
        const [gates] = ways;
        return gates.length === 1 ? `the gate on check ${quoted(gates)} never opens and stands in the way: ${target} is ${NEVER_IN_LOGIC[kind]}`
            : `the gates on checks ${quoted(gates)} never open and stand in the way: ${target} is ${NEVER_IN_LOGIC[kind]}`;
    }
    if (ways.length > 1) return `every way to ${target} leads over a check with a gate: it now also asks for what opens one of the ways`;
    const [gates] = ways;
    return gates.length === 1 ? `the gate on check ${quoted(gates)} stands in the way: ${target} now also asks for what opens it`
        : `${target} now also asks for what opens the gates on checks ${quoted(gates)}`;
}

export const GATE_NOTE_KIND = 'item_gate_in_the_way';

export const HAZARD_NOTE_KIND = 'hazard_blocks';

/** The compile notes the REPORT box prints: the gates in the way, what moving hazards block, and what became of a hand rule (⚖ the maintainer 9696ab76 Q3, 2026-12-11). */
export const REPORT_NOTE_KINDS = Object.freeze([GATE_NOTE_KIND, HAZARD_NOTE_KIND, 'hand_rule_looser', 'hand_rule_unverified', 'hand_rule_unused']);

/** REPORT's rows for those notes of a compile report: `[kind] room: line`, as a compile report prints a note. */
export const noteReportRows = (report) => (report?.maze_notes ?? []).filter((n) => REPORT_NOTE_KINDS.includes(n.kind))
    .map((n) => ({ severity: 'warn', kind: n.kind, text: `${n.region_id}: ${n.message}` }));

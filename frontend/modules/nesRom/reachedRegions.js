/**
 * nesRom/reachedRegions: "that room is already in logic" (`CanReachRegion`) on a lock, written out as the item rule it is equal
 * to (⚖ the maintainer 2026-12-23: locks and a way back for every entrance; a way back asks this of the room it leads to).
 *
 * Whether a region is in logic depends on the items held and on the rules of the ways to it. Both are in the rules.json, so the
 * ROM needs no new op, no host and no hidden item: the lock is an ordinary item rule and opens with its last item.
 *
 * The answer is the state manager's (`stateManager/core/reachabilityEngine.js`): the start regions are in logic, and a region is
 * when an exit of a region in logic leads to it and its rule holds. It is the SMALLEST solution: every region starts as "never",
 * so ways that only ask for each other stay shut. `reachedRegions.test.js` holds the two equal.
 *
 * A region's answer is an OR of terms, a term the least counts of some items; a term another one covers is dropped. Only the
 * regions a named one depends on are read. ⛔ A way whose rule does not compile (`ruleBytecode.js`) is refused by name, and so is
 * a region the world does not have: never guessed. Only locks that name a region are touched, so every other world keeps its bytes.
 */
import { walkRule } from './ruleBytecode.js';
import { WorldRefusal } from './worldRefusal.js';

/**
 * The work one world may cost: terms joined plus terms compared, so the same on every machine. It is about time, for a page
 * waits while a ROM is built: this many took about 1.3 s in node, and the costliest generated world that is not refused
 * (earthbound) needs 2.1 million, 0.15 s (measured 2026-12-23).
 */
export const MAX_WORK = 5_000_000;
/** The most item tests a written-out lock may have: a test is 4 bytes, and all locks lie in one data bank of 8,192 (pinned to the layout). */
export const MAX_TESTS = 2048;

const NEVER = Object.freeze([]);
const ALWAYS = Object.freeze([Object.freeze([])]);
const STEP = 256; // a need = item index × STEP + count (1..255)
const isAlways = (terms) => terms.length === 1 && terms[0].length === 0;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

class TooBig extends Error {}

/** Does term `a` ask no more than term `b`? Both sorted by item. */
function covers(a, b) {
    let j = 0;
    for (const need of a) {
        const item = Math.floor(need / STEP);
        while (j < b.length && Math.floor(b[j] / STEP) < item) j += 1;
        if (j === b.length || Math.floor(b[j] / STEP) !== item || b[j] < need) return false;
        j += 1;
    }
    return true;
}

/** Both terms at once: each item with the larger count. */
function joined(a, b) {
    const out = [];
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
        const x = i < a.length ? Math.floor(a[i] / STEP) : Infinity, y = j < b.length ? Math.floor(b[j] / STEP) : Infinity;
        out.push(x === y ? Math.max(a[i], b[j]) : x < y ? a[i] : b[j]);
        if (x <= y) i += 1;
        if (y <= x) j += 1;
    }
    return out;
}

/** The start regions as the state manager reads them: a list, or `{ default: list }`. */
function startRegions(rules, player) {
    const s = rules.start_regions?.[player];
    if (!s) return [];
    const list = Array.isArray(s) ? s : s.default;
    if (!Array.isArray(list)) throw new WorldRefusal('start_regions has no default list');
    return list;
}

/** One player's regions, solved as they are asked for. */
export function createReachedRegions(rules, player = '1') {
    const p = String(player);
    const regions = rules.regions?.[p] ?? {};
    const starts = new Set(startRegions(rules, p));
    const solved = new Map([...starts].map((r) => [r, ALWAYS]));
    const names = [], index = new Map();
    let work = 0;
    const spend = (n) => { work += n; if (work > MAX_WORK) throw new TooBig(); };

    let ways = null; // region -> [{ from, rule }]
    const waysInto = (region) => {
        if (!ways) {
            ways = new Map();
            for (const [from, r] of Object.entries(regions)) {
                for (const e of r.exits ?? []) {
                    const to = e.connected_region !== undefined ? e.connected_region : e.connectedRegion;
                    if (!ways.has(to)) ways.set(to, []);
                    ways.get(to).push({ from, rule: e.access_rule });
                }
            }
        }
        return ways.get(region) ?? [];
    };

    /** Without the terms another one covers. A term comes after every other one that covers it: fewer items first, then lower counts. */
    function smallest(terms) {
        const sum = (t) => t.reduce((n, x) => n + x, 0);
        const list = [...new Map(terms.map((t) => [t.join(), t])).values()].sort((a, b) => a.length - b.length || sum(a) - sum(b));
        const out = [];
        for (const t of list) {
            spend(out.length + 1);
            if (!out.some((o) => covers(o, t))) out.push(t);
        }
        return out;
    }
    function both(a, b) {
        if (isAlways(a)) return b;
        if (isAlways(b)) return a;
        spend(a.length * b.length);
        return smallest(a.flatMap((x) => b.map((y) => joined(x, y))));
    }
    const need = (item, count) => {
        if (!index.has(item)) { index.set(item, names.length); names.push(item); }
        return index.get(item) * STEP + count;
    };

    /** A rule as terms; `reached(region)` answers its CanReachRegion. */
    function termsOf(rule, who, reached) {
        const stack = [];
        walkRule(rule, who, (kind, x) => {
            if (kind === 'TRUE') stack.push(ALWAYS);
            else if (kind === 'FALSE') stack.push(NEVER);
            else if (kind === 'HAS') stack.push(x.count === 0 ? ALWAYS : [[need(x.item, x.count)]]);
            else if (kind === 'REACHED') stack.push(reached(x.region));
            else {
                const kids = stack.splice(stack.length - x.n, x.n);
                stack.push(kind === 'AND' ? kids.reduce(both, ALWAYS) : smallest(kids.flat()));
            }
        }, { reached: true });
        return stack[0];
    }

    function checkRegion(region, who) {
        if (!Object.hasOwn(regions, region) && !starts.has(region)) throw new WorldRefusal(`${who}: region "${region}" is not in this world`);
    }

    /** The regions a rule names, each one checked. */
    function regionsNamed(rule, who) {
        const out = new Set();
        walkRule(rule, who, (kind, x) => { if (kind === 'REACHED') { checkRegion(x.region, who); out.add(x.region); } }, { reached: true });
        return out;
    }

    /** Solve `region` and everything it depends on that is not solved yet. */
    function solve(region, who) {
        const readers = new Map(); // region -> the regions whose answer reads it
        const open = [region];
        const now = new Map();
        while (open.length) {
            const r = open.pop();
            if (solved.has(r) || now.has(r)) continue;
            now.set(r, NEVER);
            for (const { from, rule } of waysInto(r)) {
                let asked = [];
                if (rule) {
                    try { asked = regionsNamed(rule, who); } catch (e) {
                        if (e.asks === undefined) throw e;
                        throw new WorldRefusal(`${who}: the NES game can't check "${e.asks}", which a way into region "${r}" needs`);
                    }
                }
                for (const d of [from, ...asked]) {
                    if (!readers.has(d)) readers.set(d, new Set());
                    readers.get(d).add(r);
                    open.push(d);
                }
            }
        }
        const answer = (r) => solved.get(r) ?? now.get(r) ?? NEVER;
        const todo = new Set(now.keys());
        const keyOf = (terms) => `${terms.length}:${terms.map((t) => t.join()).sort().join(';')}`;
        for (const r of todo) { // a Set: what is added while it runs is visited too
            todo.delete(r);
            const before = now.get(r);
            const after = smallest([...before, ...waysInto(r).flatMap(({ from, rule }) => {
                const there = answer(from);
                return there.length === 0 ? [] : rule ? both(there, termsOf(rule, who, answer)) : there;
            })]);
            if (keyOf(after) === keyOf(before)) continue;
            now.set(r, after);
            for (const d of readers.get(r) ?? []) todo.add(d);
        }
        for (const [r, terms] of now) solved.set(r, terms);
    }

    const has = (n) => {
        const count = n % STEP;
        return { rule: 'Has', args: { item_name: names[Math.floor(n / STEP)], ...(count === 1 ? {} : { count }) } };
    };
    const order = (a, b) => byText(names[Math.floor(a / STEP)], names[Math.floor(b / STEP)]) || a - b;

    /** Terms as a rule tree: the need most of them share is taken out in front, again and again. `{ kind, kids }`, or a need. */
    function tree(terms) {
        const kids = [];
        let left = terms;
        while (left.length) {
            const uses = new Map();
            for (const t of left) for (const n of t) uses.set(n, (uses.get(n) ?? 0) + 1);
            const [top, count] = [...uses].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && order(b[0], a[0]) < 0) ? b : a));
            spend(left.length);
            if (count === 1) { kids.push(...left.map((t) => ({ kind: 'And', kids: [...t].sort(order) }))); break; }
            const inside = left.filter((t) => t.includes(top)).map((t) => t.filter((n) => n !== top));
            kids.push({ kind: 'And', kids: [top, ...(inside.some((t) => t.length === 0) ? [] : [tree(inside)])] });
            left = left.filter((t) => !t.includes(top));
        }
        return { kind: 'Or', kids };
    }

    /** The tree as rules.json rules, two parts at a time and the part that needs the most stack first: a rule of any width runs on a small stack. */
    function written(node) {
        let tests = 0;
        const build = (n) => {
            if (typeof n === 'number') {
                tests += 1;
                if (tests > MAX_TESTS) throw new TooBig();
                return { rule: has(n), stack: 1 };
            }
            const parts = n.kids.map(build);
            parts.sort((a, b) => b.stack - a.stack); // stable: equal parts keep their order
            return parts.reduce((a, b) => ({ rule: { rule: n.kind, children: [a.rule, b.rule] }, stack: Math.max(a.stack, b.stack + 1) }));
        };
        return build(node).rule;
    }

    return {
        /** What it has cost so far (`MAX_WORK`). */
        get work() { return work; },
        /** `rule` with every CanReachRegion written out: an item rule with the state manager's answer. */
        writeOut(rule, who) {
            let region = null;
            try {
                for (region of regionsNamed(rule, who)) if (!solved.has(region)) solve(region, who);
                const terms = termsOf(rule, who, (r) => solved.get(r));
                if (terms.length === 0) return { rule: 'False_' };
                return isAlways(terms) ? { rule: 'True_' } : written(tree(terms));
            } catch (e) {
                if (!(e instanceof TooBig)) throw e;
                throw new WorldRefusal(`${who}: the rule for reaching region "${region}" is too big for the NES game`);
            }
        },
    };
}

/** Does a rule tree name a region anywhere? */
export function namesRegion(rule) {
    if (!rule || typeof rule !== 'object') return false;
    if (rule.rule === 'CanReachRegion') return true;
    return Object.values(rule).some(namesRegion);
}

/** Write out every lock of the rooms that names a region. The worlds are the converter's own; the document is not touched. */
export function writeOutReachedRegions(rooms, rules, player) {
    let reached = null;
    for (const [room, world] of rooms) {
        for (const [id, entry] of Object.entries(world.obstacleLib ?? {})) {
            if (entry?.clear_set_type !== 'rule' || !namesRegion(entry.clear_rule)) continue;
            reached ??= createReachedRegions(rules, player);
            const clear_rule = reached.writeOut(entry.clear_rule, `room ${room} obstacle ${id}`);
            world.obstacleLib = { ...world.obstacleLib, [id]: { ...entry, clear_rule } };
        }
    }
}

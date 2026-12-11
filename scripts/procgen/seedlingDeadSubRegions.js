/**
 * ⛓ DEAD SUB-REGIONS (slice tile-dead-prune, PROTOTYPE). A sub-region is DEAD when it is EMPTY and adds no path.
 *
 * EMPTY, from data only:
 *   - the compiled AP region holds no location (event locations included);
 *   - the atlas binds no exit of any kind to it (doors, stairs, teleporters, pits and their landings: every arm's
 *     exits and landings are the atlas's, and ER only re-pairs them);
 *   - it is not the start sub-region;
 *   - no AP row into or out of it leaves its level.
 *
 * ADDS NO PATH (seed-free, inside the level): for every row P→X (rule a) and every row X→Q (rule b), Q ≠ P, P reaches Q
 * inside the level, without X and without the members already ruled dead, under EVERY inventory satisfying a∧b.
 *   - EXACT, not sampled: every rule kind is checked monotone first (Has, Has+count, And, Or, True_, False_); a member
 *     touched by any other kind is KEPT, by name. Monotone ⇒ checking the minimal terms of a∧b (its DNF) is enough.
 *   - A DNF over `maxTerms` is not sampled: the member is KEPT, with its term count.
 *   - EVENTS are atoms: an event holds only if the term names it; the walk mints nothing. That is stricter (fewer dead).
 *   - The walk stays inside the level (a way out and back in is not counted): stricter again.
 *
 * ITERATIVE to a fixed point: once X is dead it is gone for every later check, and a member that failed is re-tried
 * after more members fell (a failing pair may lose its P or Q). The order is a parameter so it can be measured; the
 * default is the member name, sorted.
 *
 * Removing a dead member removes only its rows: no surviving row changes, so the rules get STRICTER (exits only go)
 * and reach stays EQUAL.
 */

const MONOTONE = new Set(['Has', 'And', 'Or', 'True_', 'False_']);

/** The minimal terms of a monotone rule: arrays of Map(name → count). null when over `maxTerms`. */
export function minimalTerms(rule, maxTerms = 4096) {
    const minimize = (terms) => {
        const out = [];
        const sorted = [...terms].sort((x, y) => x.size - y.size);
        for (const t of sorted) {
            if (out.some((o) => covers(t, o))) continue;
            out.push(t);
        }
        return out;
    };
    // t ⊇ o: every requirement of o is met by t
    const covers = (t, o) => [...o].every(([n, c]) => (t.get(n) ?? 0) >= c);
    const rec = (r) => {
        if (!r || r.rule === 'True_') return [new Map()];
        if (r.rule === 'False_') return [];
        if (r.rule === 'Has') return [new Map([[r.args.item_name, r.args.count ?? 1]])];
        if (r.rule === 'Or') {
            const acc = [];
            for (const c of r.children ?? []) {
                const t = rec(c);
                if (t === null) return null;
                acc.push(...t);
                if (acc.length > maxTerms * 4) return null;
            }
            const m = minimize(acc);
            return m.length > maxTerms ? null : m;
        }
        if (r.rule === 'And') {
            let acc = [new Map()];
            for (const c of r.children ?? []) {
                const t = rec(c);
                if (t === null) return null;
                const next = [];
                for (const a of acc) {
                    for (const b of t) {
                        const m = new Map(a);
                        for (const [n, k] of b) m.set(n, Math.max(m.get(n) ?? 0, k));
                        next.push(m);
                    }
                    if (next.length > maxTerms * 4) return null;
                }
                acc = minimize(next);
                if (acc.length > maxTerms) return null;
            }
            return acc;
        }
        throw new Error(`minimalTerms: rule kind ${r.rule} is not monotone-known`);
    };
    return rec(rule);
}

/** Every rule kind (with its arg keys) in a rule. */
function kindsOf(rule, into = new Set()) {
    if (!rule) return into;
    into.add(rule.rule);
    for (const c of rule.children ?? []) kindsOf(c, into);
    return into;
}

function evalRule(rule, inv) {
    if (!rule || rule.rule === 'True_') return true;
    if (rule.rule === 'False_') return false;
    if (rule.rule === 'Has') return (inv.get(rule.args.item_name) ?? 0) >= (rule.args.count ?? 1);
    if (rule.rule === 'And') return (rule.children ?? []).every((c) => evalRule(c, inv));
    if (rule.rule === 'Or') return (rule.children ?? []).some((c) => evalRule(c, inv));
    throw new Error(`evalRule: ${rule.rule}`);
}

const levelPrefix = (name) => (name.includes('__') ? `${name.split('__')[0]}__` : null);

/**
 * @param {object} apRegions   the compiled AP regions of one player: `{name: {exits:[{connected_region, access_rule}], locations}}`
 * @param {object} atlas       the atlas document (`regions[].subgraph`, `regions[].exits[].sub_region`, `vanilla_layout`)
 * @param {object} [opts]      `order(names) → names`, `maxTerms`, `alsoOwned` (member names another arm binds something to)
 * @returns {{dead: object[], kept: object[], empty: string[]}}
 */
export function findDeadSubRegions(apRegions, atlas, { order = (xs) => [...xs].sort(), maxTerms = 4096, alsoOwned = [] } = {}) {
    const memberName = (region, sub) => `${region.region_id}__${sub}`;
    const owned = new Set();
    const members = [];
    for (const region of atlas.regions) {
        if (!region.subgraph) continue;
        for (const e of region.exits ?? []) if (e.sub_region) owned.add(memberName(region, e.sub_region));
        for (const s of region.subgraph.sub_regions) members.push(memberName(region, s));
    }
    // another arm's binder may stand a location or exit in a member the atlas binds elsewhere (the maze projection's
    // plain binder vs the playthrough's physics model): such a member is OWNED too (stricter: fewer dead)
    for (const n of alsoOwned) owned.add(n);
    const vl = atlas.vanilla_layout;
    if (vl?.start_region && vl.start_sub_region) owned.add(`${vl.start_region}__${vl.start_sub_region}`);

    const into = new Map();
    for (const [from, reg] of Object.entries(apRegions)) {
        for (const e of reg.exits ?? []) {
            if (!into.has(e.connected_region)) into.set(e.connected_region, []);
            into.get(e.connected_region).push({ from, rule: e.access_rule });
        }
    }
    const empty = [];
    const kept = [];
    for (const X of members) {
        const reg = apRegions[X];
        if (!reg) continue; // pruned before AP (unreachable)
        if ((reg.locations ?? []).length > 0 || owned.has(X)) continue;
        const lvl = levelPrefix(X);
        const ins = into.get(X) ?? [];
        const outs = (reg.exits ?? []).map((e) => ({ to: e.connected_region, rule: e.access_rule }));
        if (ins.some((i) => !i.from.startsWith(lvl)) || outs.some((o) => !o.to.startsWith(lvl))) continue;
        empty.push(X);
        const odd = new Set();
        for (const r of [...ins, ...outs]) for (const k of kindsOf(r.rule)) if (!MONOTONE.has(k)) odd.add(k);
        if (odd.size) kept.push({ name: X, why: 'non-monotone rule kind', kinds: [...odd] });
    }
    const nonMonotone = new Set(kept.map((k) => k.name));

    const gone = new Map(); // name → iteration
    const lastFail = new Map();
    const reach = (P, Q, X, inv) => {
        const lvl = levelPrefix(X);
        const seen = new Set([P]);
        const stack = [P];
        while (stack.length) {
            const r = stack.pop();
            if (r === Q) return true;
            for (const e of apRegions[r]?.exits ?? []) {
                const t = e.connected_region;
                if (t === X || gone.has(t) || seen.has(t) || !t.startsWith(lvl)) continue;
                if (!evalRule(e.access_rule, inv)) continue;
                seen.add(t);
                stack.push(t);
            }
        }
        return false;
    };
    const test = (X) => {
        const ins = (into.get(X) ?? []).filter((i) => !gone.has(i.from));
        const outs = (apRegions[X].exits ?? []).filter((o) => !gone.has(o.connected_region));
        for (const i of ins) {
            for (const o of outs) {
                const P = i.from;
                const Q = o.connected_region;
                if (P === Q) continue;
                const terms = minimalTerms({ rule: 'And', children: [i.rule ?? { rule: 'True_' }, o.access_rule ?? { rule: 'True_' }] }, maxTerms);
                if (terms === null) return { fail: 'dnf-overflow', P, Q };
                for (const t of terms) {
                    if (!reach(P, Q, X, t)) return { fail: 'path', P, Q, term: Object.fromEntries(t) };
                }
            }
        }
        return null;
    };
    let iteration = 0;
    let changed = true;
    while (changed) {
        changed = false;
        iteration += 1;
        for (const X of order(empty)) {
            if (gone.has(X) || nonMonotone.has(X)) continue;
            const f = test(X);
            if (f) { lastFail.set(X, f); continue; }
            gone.set(X, iteration);
            lastFail.delete(X);
            changed = true;
        }
    }
    for (const [X, f] of lastFail) {
        kept.push(f.fail === 'dnf-overflow'
            ? { name: X, why: 'dnf-overflow', P: f.P, Q: f.Q, maxTerms }
            : { name: X, why: 'a way through', P: f.P, Q: f.Q, term: f.term });
    }
    const dead = [...gone].map(([name, it]) => {
        const reg = apRegions[name];
        const rowsIn = (into.get(name) ?? []).length;
        return { name, iteration: it, rowsIn, rowsOut: (reg.exits ?? []).length, reason: 'empty + adds no path' };
    });
    return { dead, kept, empty };
}

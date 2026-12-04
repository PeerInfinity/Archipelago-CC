#!/usr/bin/env node
// Closure diff of two rules.json files, per level. An edge-level diff (rulediff.mjs) is confounded when the prototype
// RE-PARTITIONS a level (a new region appears, a merged one splits): a row can "tighten" while the same passage stays
// open through the new region. This tool compares what each level LETS YOU DO: for every item state over the items
// named on the level's edges, which other-level neighbours and which of the level's locations are reachable from each
// node that exists in both files (external neighbours first — their meaning cannot change with the partition).
//   node closurediff.mjs <old.json> <new.json> <level> [<level> …]
import { readFileSync } from 'node:fs';
import { evalRule } from './rulediff.mjs';

const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
const lvl = (rn) => (rn.match(/^level_(\d+)/) || [])[1];

function graph(rules, L) {
    const slot = Object.keys(rules.regions)[0];
    const edges = [], locs = [], nodes = new Set();
    for (const [rn, reg] of Object.entries(rules.regions[slot])) {
        for (const e of reg.exits ?? []) {
            const to = e.connected_region;
            if (lvl(rn) !== L && lvl(to) !== L) continue;
            edges.push({ from: rn, to, rule: e.access_rule ?? null }); nodes.add(rn); nodes.add(to);
        }
        if (lvl(rn) === L) for (const l of reg.locations ?? []) locs.push({ region: rn, name: l.name, rule: l.access_rule ?? null });
    }
    return { edges, locs, nodes };
}

function itemsOf(rule, acc) {
    if (!rule || typeof rule !== 'object') return acc;
    if (rule.rule === 'Has') acc.set(rule.args.item_name, Math.max(acc.get(rule.args.item_name) ?? 1, rule.args.count ?? 1));
    if (rule.rule === 'HasAll' || rule.rule === 'HasAny') for (const n of rule.args.item_names) acc.set(n, Math.max(acc.get(n) ?? 1, 1));
    for (const c of rule.children ?? []) itemsOf(c, acc);
    return acc;
}

function reach(g, from, st, L) {
    const seen = new Set([from]), q = [from];
    while (q.length) {
        const n = q.shift();
        if (lvl(n) !== L && n !== from) continue; // an external node is a sink: we do not follow other levels
        for (const e of g.edges) if (e.from === n && !seen.has(e.to) && evalRule(e.rule, st)) { seen.add(e.to); q.push(e.to); }
    }
    const out = new Set([...seen].filter((n) => lvl(n) !== L).map((n) => `→${n}`));
    for (const l of g.locs) if (seen.has(l.region) && evalRule(l.rule, st)) out.add(`LOC ${l.name}`);
    return out;
}

export function closureDiff(A, B, L) {
    const ga = graph(A, L), gb = graph(B, L);
    const names = new Map();
    for (const g of [ga, gb]) { for (const e of g.edges) itemsOf(e.rule, names); for (const l of g.locs) itemsOf(l.rule, names); }
    const keys = [...names.keys()];
    if (keys.length > 14) throw new Error(`level ${L}: ${keys.length} items, too many for a truth table`);
    const common = [...ga.nodes].filter((n) => gb.nodes.has(n));
    const starts = [...common.filter((n) => lvl(n) !== L), ...common.filter((n) => lvl(n) === L)];
    const res = new Map(); // `${start} ${target}` -> {lost:[states], gained:[states]}
    const fmt = (st) => keys.filter((k) => st.get(k)).map((k) => (names.get(k) > 1 ? `${k}×${st.get(k)}` : k)).join('+') || '∅';
    const rec = (i, st) => {
        if (i === keys.length) {
            for (const s of starts) {
                const ra = reach(ga, s, st, L), rb = reach(gb, s, st, L);
                for (const t of ra) if (!rb.has(t)) { const k = `${s} ${t}`; const r = res.get(k) ?? { lost: [], gained: [] }; r.lost.push(fmt(st)); res.set(k, r); }
                for (const t of rb) if (!ra.has(t)) { const k = `${s} ${t}`; const r = res.get(k) ?? { lost: [], gained: [] }; r.gained.push(fmt(st)); res.set(k, r); }
            }
            return;
        }
        for (let c = 0; c <= names.get(keys[i]); c += 1) { st.set(keys[i], c); rec(i + 1, st); }
        st.delete(keys[i]);
    };
    rec(0, new Map());
    return { items: keys, starts, onlyOld: [...ga.nodes].filter((n) => !gb.nodes.has(n)), onlyNew: [...gb.nodes].filter((n) => !ga.nodes.has(n)), moved: [...res].map(([k, v]) => ({ pair: k, verdict: v.lost.length && v.gained.length ? 'MIXED' : v.lost.length ? 'TIGHTEN' : 'LOOSEN', ...v })) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const [fa, fb, ...levels] = process.argv.slice(2);
    const A = load(fa), B = load(fb);
    for (const L of levels) {
        const d = closureDiff(A, B, L);
        console.log(`== level ${L}: items [${d.items.join(', ')}]; regions only-old [${d.onlyOld.join(' ')}] only-new [${d.onlyNew.join(' ')}]`);
        for (const m of d.moved) {
            const ex = (m.lost.length ? m.lost : m.gained);
            console.log(`${m.verdict.padEnd(8)} ${m.pair}   ${m.lost.length ? `lost in ${m.lost.length} state(s)` : `gained in ${m.gained.length} state(s)`}, e.g. ${ex.slice(0, 3).join(' ; ')}`);
        }
        console.log(`level ${L}: ${d.moved.length} closure pair(s) moved (TIGHTEN ${d.moved.filter((m) => m.verdict === 'TIGHTEN').length}, LOOSEN ${d.moved.filter((m) => m.verdict === 'LOOSEN').length}, MIXED ${d.moved.filter((m) => m.verdict === 'MIXED').length})`);
    }
}

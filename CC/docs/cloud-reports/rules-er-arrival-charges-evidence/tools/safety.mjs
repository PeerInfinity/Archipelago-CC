#!/usr/bin/env node
/**
 * safety — is a free staircase arrival safe? For EVERY pool arrival Y, in one layout: put a player beside Y straight from the
 * start (an edge start → Y's region), once at the charge the old rules put on landing there and once free, and compare
 * which CHECKS (item locations) and regions the rules grant, over many item sets (slice rules-er-arrival-charges).
 *
 *   node safety.mjs --before=<dump dir of the base> --after=<dump dir of the slice> --layout=<name> --out=<file>
 *
 * CHARGED arm = the base's compiled rules, with the edge at `charge(Y)` = the rule a free staircase carries in the base when it
 * lands beside Y. FREE arm = the slice's rules, edge True_. Items are held FIXED (no pickups); events are collected.
 *   --door: Y's own staircase leads back to the start (`coupled`, what a coupled pair is), or keeps its layout partner (`kept`,
 *   an UNCOUPLED join: reported to show what the coupled precondition carries).
 * L101's arrival was freed by the slice before this one; its historic charge Or(Ghost Spear, the pole event) is priced as well
 * (census table row 49), as `L101 (historic charge)`.
 *
 * MUTANTS, per arrival, in BOTH arms (the room itself changes): `crossing` = every internal way out of Y's region is free;
 * `door` = Y's region gets a free door to the goal region; `location` = Y's region gets a free check. SEEN = charged and free differ.
 * `guard` = whether the producer's own `unsealedTurnRounds` test (every way out but the door back, every location, costs ≥ charge)
 * would refuse the mutant.
 */
import fs from 'node:fs';
import path from 'node:path';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z]+)=(.*)$/.exec(a); if (!m || !['before', 'after', 'layout', 'out'].includes(m[1])) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
const load = (d) => JSON.parse(fs.readFileSync(path.join(d, `${argv.layout}.json`), 'utf8'));
const B = load(argv.before); const A = load(argv.after);
const START = B.start;
const TRUE = { rule: 'True_' };

// ── item sets ──────────────────────────────────────────────────────────────
const levels = new Map(); // item → the counts the rules name
const events = new Set();
for (const D of [B, A]) for (const r of Object.values(D.regions)) for (const l of r.locations ?? []) if (l.event || l.item?.type === 'Event') events.add(l.item.name);
(function scan(x) {
    if (!x || typeof x !== 'object') return;
    if (x.rule === 'Has' && !events.has(x.args.item_name)) { const n = x.args.count ?? 1; (levels.get(x.args.item_name) ?? levels.set(x.args.item_name, new Set()).get(x.args.item_name)).add(n); }
    for (const v of Object.values(x)) scan(v);
})([B.regions, A.regions]);
const atoms = [...levels].flatMap(([i, ns]) => [...ns].sort((a, b) => a - b).map((n) => [i, n]));
const items = [...levels.keys()].sort();
const top = Object.fromEntries(items.map((i) => [i, Math.max(...levels.get(i))]));
const sets = new Map();
const add = (o) => sets.set(JSON.stringify(Object.entries(o).sort()), o);
const merge = (...as) => { const o = {}; for (const [i, n] of as) o[i] = Math.max(o[i] ?? 0, n); return o; };
add({}); add(top);
for (const a of atoms) { add(merge(a)); for (const b of atoms) add(merge(a, b)); }
for (const i of items) { const o = { ...top }; delete o[i]; add(o); for (const j of items) { const q = { ...o }; delete q[j]; add(q); } }
let s = 1; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
while (sets.size < 1218) { const p = 0.2 + 0.6 * rnd(); add(merge(...atoms.filter(() => rnd() < p))); }
const SETS = [...sets.values()];

// ── reach ──────────────────────────────────────────────────────────────────
const ids = new Map(); const idOf = (n) => { if (!ids.has(n)) ids.set(n, ids.size); return ids.get(n); };
for (const i of items) idOf(i);
function comp(rule) {
    const r = rule ?? TRUE;
    switch (r.rule) {
    case 'True_': return () => true;
    case 'False_': return () => false;
    case 'Has': { const i = idOf(r.args.item_name); const n = r.args.count ?? 1; return (h) => (h[i] ?? 0) >= n; }
    case 'And': { const cs = r.children.map(comp); return (h) => { for (const c of cs) if (!c(h)) return false; return true; }; }
    case 'Or': { const cs = r.children.map(comp); return (h) => { for (const c of cs) if (c(h)) return true; return false; }; }
    default: throw new Error(`rule kind ${r.rule}`);
    }
}
function graph(regions) {
    const names = Object.keys(regions); const ix = new Map(names.map((n, i) => [n, i]));
    return { names, ix,
        ex: names.map((n) => (regions[n].exits ?? []).map((e) => ({ name: e.name, to: ix.get(e.connected_region), f: comp(e.access_rule), rule: e.access_rule ?? TRUE }))),
        ev: names.map((n) => (regions[n].locations ?? []).filter((l) => events.has(l.item?.name)).map((l) => ({ i: idOf(l.item.name), f: comp(l.access_rule), name: l.name, rule: l.access_rule ?? TRUE }))),
        lo: names.map((n) => (regions[n].locations ?? []).filter((l) => !events.has(l.item?.name)).map((l) => ({ name: l.name, f: comp(l.access_rule), rule: l.access_rule ?? TRUE }))) };
}
/** Reach: the regions (bitmap) and the checks (sorted names). */
function reach(g, start, held) {
    const h = held.slice(); const seen = new Uint8Array(g.names.length); seen[start] = 1;
    const list = [start];
    for (let grew = true; grew;) {
        grew = false;
        for (let k = 0; k < list.length; k += 1) {
            for (const e of g.ex[list[k]]) if (!seen[e.to] && e.f(h)) { seen[e.to] = 1; list.push(e.to); grew = true; }
            for (const v of g.ev[list[k]]) if (!h[v.i] && v.f(h)) { h[v.i] = 1; grew = true; }
        }
    }
    const checks = [];
    for (const r of list) for (const l of g.lo[r]) if (l.f(h)) checks.push(l.name);
    return { seen, checks: checks.sort().join('|') };
}
const gB = graph(B.regions); const gA = graph(A.regions);
if (gB.names.join() !== gA.names.join()) throw new Error('the two trees have different regions');
const HELD = SETS.map((o) => { const h = []; for (const [i, n] of Object.entries(o)) h[idOf(i)] = n; for (let i = 0; i < ids.size; i += 1) h[i] ??= 0; return h; });

// ── arrivals ───────────────────────────────────────────────────────────────
const exitIn = (D, name) => Object.entries(D.regions).flatMap(([from, r]) => (r.exits ?? []).filter((e) => e.name === name).map((e) => ({ from, ...e })))[0];
const byId = new Map(B.stairs.map((x) => [x.id, x]));
const stairsA = new Map(A.stairs.map((x) => [x.id, x]));
// The departure part of each staircase IN THE BASE: over the base's dumped layouts, the rule every other one implies. (The
// base charged L16's own door the cut as well, whatever it led to: that is its departure part, never its partner's charge.)
const impl = (r, w) => { if (w.rule === 'True_') return true; if (w.rule === 'And') return w.children.every((x) => impl(r, x)); if (r.rule === 'And' && r.children.some((x) => impl(x, w))) return true;
    if (r.rule === 'Or') return r.children.every((x) => impl(x, w)); if (w.rule === 'Or') return w.children.some((x) => impl(r, x));
    return r.rule === 'Has' && w.rule === 'Has' && r.args.item_name === w.args.item_name && (r.args.count ?? 1) >= (w.args.count ?? 1); };
const depPart = new Map();
for (const f of fs.readdirSync(argv.before).filter((n) => n.endsWith('.json'))) {
    const D = JSON.parse(fs.readFileSync(path.join(argv.before, f), 'utf8'));
    const ruleOf = new Map(Object.values(D.regions).flatMap((r) => (r.exits ?? []).map((e) => [e.name, e.access_rule ?? TRUE])));
    for (const x of D.stairs) { const r = ruleOf.get(x.exit); const was = depPart.get(x.id); if (!was || impl(was, r)) depPart.set(x.id, r); }
}
/** land(Y) in the base: what the staircase landing beside Y pays there beyond its own departure part. */
function chargeOf(y) {
    const x = B.stairs.find((q) => q.partner === y.id);
    const rule = exitIn(B, x.exit).access_rule ?? TRUE;
    const own = JSON.stringify(depPart.get(x.id));
    if (JSON.stringify(rule) === own) return TRUE;
    if (own === JSON.stringify(TRUE)) return rule;
    const rest = (rule.rule === 'And' ? rule.children : [rule]).filter((c) => JSON.stringify(c) !== own);
    return rest.length === 1 ? rest[0] : { rule: 'And', children: rest };
}
const POLE = { rule: 'Or', children: [{ rule: 'Has', args: { item_name: 'Ghost Spear' } }, { rule: 'Has', args: { item_name: 'L101 flag 0: lightpole@144,64 cleared' } }] };
if (![...events].includes(POLE.children[1].args.item_name)) throw new Error('the L101 pole event has another name');

const START_IX = gB.ix.get(START);
/** One arm: graph `g` with the edge start → R at `rule`, Y's own staircase back to the start (coupled) or kept, and a mutant. */
function arm(g, R, rule, back, door, mutant) {
    const ex = g.ex.slice(); const lo = g.lo.slice();
    ex[START_IX] = [...ex[START_IX], { name: 'COUPLE', to: R, f: comp(rule) }];
    if (door === 'coupled') ex[R] = ex[R].map((e) => (e.name === back ? { ...e, to: START_IX } : e));
    const level = g.names[R].split('__')[0];
    if (mutant === 'crossing') ex[R] = ex[R].map((e) => (e.name !== back && g.names[e.to].split('__')[0] === level ? { ...e, f: () => true } : e));
    if (mutant === 'door') ex[R] = [...ex[R], { name: 'MUTANT', to: g.ix.get('level_115__r4c4') ?? g.ix.get('level_115__r9c4'), f: () => true }];
    if (mutant === 'location') lo[R] = [...lo[R], { name: 'MUTANT', f: () => true }];
    return { ...g, ex, lo };
}
function compare(y, charge, door, mutant = null) {
    const back = byId.get(y.id).exit;
    const backA = stairsA.get(y.id).exit;
    const R = gB.ix.get(exitIn(B, back).from);
    const c = arm(gB, R, charge, back, door, mutant); const f = arm(gA, R, TRUE, backA, door, mutant);
    let checksDiffer = 0; let regionsDiffer = 0; const extra = new Set(); let ex = null;
    for (let k = 0; k < HELD.length; k += 1) {
        const a = reach(c, START_IX, HELD[k]); const b = reach(f, START_IX, HELD[k]);
        if (a.checks !== b.checks) { checksDiffer += 1; ex ??= { items: SETS[k], charged: a.checks.split('|').length, free: b.checks.split('|').length }; }
        let d = false;
        for (let i = 0; i < a.seen.length; i += 1) if (a.seen[i] !== b.seen[i]) { d = true; extra.add(`${b.seen[i] ? '+' : '-'}${gB.names[i]}`); }
        if (d) regionsDiffer += 1;
    }
    return { checksDiffer, regionsDiffer, extra: [...extra].sort(), ex };
}
const t0 = Date.now();
const rows = [];
for (const y of B.stairs) {
    const charge = chargeOf(y);
    const arrivals = [[y.id, charge]];
    if (y.id === 'L101:out_stairsup_144_96') arrivals.push([`${y.id} (historic charge)`, POLE]);
    for (const [id, ch] of arrivals) {
        const charged = JSON.stringify(ch) !== JSON.stringify(TRUE);
        const region = exitIn(B, y.exit).from;
        const row = { arrival: id, pinned: y.pinned, region, charge: ch, coupled: compare(y, ch, 'coupled') };
        if (charged) row.kept = compare(y, ch, 'kept');
        const crossings = (A.regions[region].exits ?? []).filter((e) => e.name !== stairsA.get(y.id).exit && e.connected_region.split('__')[0] === region.split('__')[0]);
        row.mutants = {};
        for (const m of ['crossing', 'door', 'location']) {
            if (m === 'crossing' && crossings.length === 0) { row.mutants[m] = { none: 'the region has no internal way out' }; continue; }
            const r = compare(y, ch, 'coupled', m);
            row.mutants[m] = { seen: r.checksDiffer > 0, checksDiffer: r.checksDiffer, guard: charged ? !impl(TRUE, ch) : 'no charge: nothing to guard' };
        }
        rows.push(row);
    }
}
fs.writeFileSync(argv.out, `${JSON.stringify({ layout: argv.layout, itemSets: SETS.length, items, rows }, null, 1)}\n`);
const ch = rows.filter((r) => r.charge.rule !== 'True_');
console.log(`${argv.layout}: ${rows.length} arrival rows, ${SETS.length} item sets, ${((Date.now() - t0) / 1000).toFixed(1)}s; checks differ (coupled) on ${rows.filter((r) => r.coupled.checksDiffer).length} row(s)`);
for (const r of ch) {
    console.log(`  ${r.arrival} [${r.region}] charge ${JSON.stringify(r.charge)}`);
    console.log(`     coupled: checks differ ${r.coupled.checksDiffer}, regions differ ${r.coupled.regionsDiffer} ${JSON.stringify(r.coupled.extra)}; kept door: checks differ ${r.kept.checksDiffer} ${JSON.stringify(r.kept.extra.slice(0, 6))}`);
    console.log(`     mutants: ${Object.entries(r.mutants).map(([m, v]) => `${m} ${v.none ?? (v.seen ? `SEEN (${v.checksDiffer})` : 'NOT SEEN')}`).join(', ')}`);
}

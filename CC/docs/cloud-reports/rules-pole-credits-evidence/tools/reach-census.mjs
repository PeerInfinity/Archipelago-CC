// Reachable checks over random item sets, old rules.json against new (slice rules-near-side-fixes gate).
// node reach-census.mjs <old_rules.json> <new_rules.json> [sets=1500] [seed=1]
// Per item set: hold the items (non-event pool items, each at a random count 0..its pool count), collect EVENTS to a fixed
// point (an event location is collected once its region is reached and its rule holds; its item is then held), and list the
// NON-event locations reachable. Old and new are compared set by set: a location lost or gained is printed with the set.
// Also prints the same for regions. Set 0 is empty, set 1 is the whole pool.
import { readFileSync } from 'node:fs';
const [oldF, newF, nArg = '1500', seedArg = '1'] = process.argv.slice(2);
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
const O = load(oldF), N = load(newF);
function evalRule(rule, inv) {
    if (!rule) return true;
    const has = (n, k = 1) => (inv.get(n) ?? 0) >= k;
    switch (rule.rule) {
        case 'True_': return true;
        case 'False_': return false;
        case 'Has': return has(rule.args.item_name, rule.args.count ?? 1);
        case 'HasAll': return rule.args.item_names.every((n) => has(n));
        case 'HasAny': return rule.args.item_names.some((n) => has(n));
        case 'HasAllCounts': return Object.entries(rule.args.item_counts).every(([n, k]) => has(n, k));
        case 'HasAnyCount': return Object.entries(rule.args.item_counts).some(([n, k]) => has(n, k));
        case 'And': return rule.children.every((c) => evalRule(c, inv));
        case 'Or': return rule.children.some((c) => evalRule(c, inv));
        default: throw new Error(`unknown rule ${rule.rule}`);
    }
}
function model(doc) {
    const regions = doc.regions['1'];
    const start = doc.start_regions['1'].default[0];
    const locs = [];
    for (const [rn, r] of Object.entries(regions)) for (const l of r.locations ?? []) locs.push({ region: rn, ...l });
    return { regions, start, locs };
}
function reach(m, held) {
    const inv = new Map(held);
    const got = new Set();
    for (;;) {
        const seen = new Set([m.start]);
        const q = [m.start];
        while (q.length) {
            const r = q.pop();
            for (const e of m.regions[r]?.exits ?? []) {
                if (seen.has(e.connected_region) || !evalRule(e.access_rule, inv)) continue;
                seen.add(e.connected_region); q.push(e.connected_region);
            }
        }
        let fresh = false;
        for (const l of m.locs) {
            if (!l.event || got.has(l.name) || !seen.has(l.region) || !evalRule(l.access_rule, inv)) continue;
            got.add(l.name); fresh = true;
            const it = l.item?.name ?? l.name;
            // an event item is held once, however many of its locations are reached (a credit holds the same item)
            if (!inv.has(it)) inv.set(it, 1);
        }
        if (!fresh) {
            const checks = m.locs.filter((l) => !l.event && seen.has(l.region) && evalRule(l.access_rule, inv)).map((l) => l.name);
            return { checks: new Set(checks), regions: seen };
        }
    }
}
const pool = Object.entries(O.itempool_counts['1']).filter(([n]) => !(O.items['1'][n]?.event));
let s = Number(seedArg) >>> 0 || 1;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
const sets = [new Map(), new Map(pool)];
while (sets.length < Number(nArg)) sets.push(new Map(pool.map(([n, c]) => [n, Math.floor(rnd() * (c + 1))]).filter(([, k]) => k > 0)));
const mo = model(O), mn = model(N);
let lost = 0, gained = 0, rLost = 0, rGained = 0;
const examples = [];
for (const [i, held] of sets.entries()) {
    const a = reach(mo, held), b = reach(mn, held);
    const L = [...a.checks].filter((x) => !b.checks.has(x)), G = [...b.checks].filter((x) => !a.checks.has(x));
    const RL = [...a.regions].filter((x) => !b.regions.has(x)), RG = [...b.regions].filter((x) => !a.regions.has(x));
    lost += L.length > 0; gained += G.length > 0; rLost += RL.length > 0; rGained += RG.length > 0;
    if ((L.length || G.length || RL.length || RG.length) && examples.length < 8) examples.push({ set: i, held: [...held].map(([n, k]) => (k > 1 ? `${n}x${k}` : n)), lost: L, gained: G, regionsLost: RL, regionsGained: RG });
}
console.log(`${oldF} -> ${newF}`);
console.log(`item sets: ${sets.length} (set 0 empty, set 1 whole pool; pool items ${pool.length}); checks old/new at the whole pool: ${reach(mo, sets[1]).checks.size}/${reach(mn, sets[1]).checks.size} of ${mo.locs.filter((l) => !l.event).length}/${mn.locs.filter((l) => !l.event).length} non-event locations; event locations ${mo.locs.filter((l) => l.event).length}/${mn.locs.filter((l) => l.event).length}`);
console.log(`sets losing a check: ${lost}; gaining a check: ${gained}; losing a region: ${rLost}; gaining a region: ${rGained}`);
for (const e of examples) console.log(JSON.stringify(e));

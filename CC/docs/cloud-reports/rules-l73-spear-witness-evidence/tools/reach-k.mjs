#!/usr/bin/env node
// rules-k-too-strict-witness Q4: what would move for seeds if a set of Rule-K rows dropped their arm term? A reachability
// diff on a committed AP_1 rules export, K as committed vs the condition applied. NOT wired: nothing is written to a preset.
//
// For each loosened atlas row (level, from, to; both directions when the row is bidirectional) the exit
// `level_L__from -> level_L__to` (and its ` #n` twins) has every arm Or (K's ARM or ARM') inside its rule replaced by
// True_. Then AP's sphere sweep (`seedlingDarkTrapGateCensus.sphereSweep`: sphere k = the locations reachable with the
// items of spheres < k, events included) runs on both, and the diff lists every location / region whose first sphere moves,
// plus, per moved location, the smallest item set it needs before vs after (a greedy probe: the inventory of the sphere it
// first appears in).
//
//   node tools/reach.mjs <rules.json> <loosen.txt (dstar.py output)> [--out=<json>]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const { sphereSweep, evalRule } = await import(join(R, 'scripts/procgen/seedlingDarkTrapGateCensus.js'));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const rules = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const loosen = readFileSync(process.argv[3], 'utf8').split('\n').map((l) => l.match(/^\s+L(\d+) (r\d+c\d+)-(r\d+c\d+)\s+(bidir|dir)\b/)).filter(Boolean)
    .map(([, l, a, b, bd]) => ({ level: +l, from: a, to: b, bidir: bd === 'bidir' }));
const has = (r, n, c = 1) => r?.rule === 'Has' && r.args?.item_name === n && (r.args.count ?? 1) === c;
const isArmOr = (r) => r?.rule === 'Or' && ['Progressive Sword', 'Ghost Spear'].every((n) => r.children.some((c) => has(c, n)))
    && r.children.some((c) => has(c, 'Progressive Shield', 2));
function dropArm(r) {
    if (!r || typeof r !== 'object') return r;
    if (isArmOr(r)) return { rule: 'True_' };
    if (!Array.isArray(r.children)) return r;
    const ch = r.children.map(dropArm);
    if (r.rule === 'And') { const k = ch.filter((c) => c.rule !== 'True_'); return k.length === 0 ? { rule: 'True_' } : k.length === 1 ? k[0] : { ...r, children: k }; }
    if (r.rule === 'Or' && ch.some((c) => c.rule === 'True_')) return { rule: 'True_' };
    return { ...r, children: ch };
}
const slot = '1';
const RG = rules.regions[slot];
function model(patch) {
    const regions = new Map(); const locations = []; let patched = 0;
    for (const [name, reg] of Object.entries(RG)) {
        regions.set(name, { exits: (reg.exits ?? []).map((e) => {
            let rule = e.access_rule ?? { rule: 'True_' };
            if (patch.has(`${name}>${e.connected_region}`)) { const nr = dropArm(rule); if (JSON.stringify(nr) !== JSON.stringify(rule)) patched += 1; rule = nr; }
            return { to: e.connected_region, rule };
        }) });
        for (const l of reg.locations ?? []) locations.push({ name: l.name, item: l.item?.name ?? null, sources: [{ region: name, rule: l.access_rule ?? { rule: 'True_' } }] });
    }
    return { regions, locations, patched };
}
const start = rules.start_regions?.[slot]?.default?.[0] ?? 'Menu';
const patch = new Set(loosen.flatMap((r) => {
    const a = `level_${r.level}__${r.from}`, b = `level_${r.level}__${r.to}`;
    return r.bidir ? [`${a}>${b}`, `${b}>${a}`] : [`${a}>${b}`];
}));
const base = model(new Set());
const looser = model(patch);
const A = sphereSweep({ ...base, start });
const B = sphereSweep({ ...looser, start });
const isEvent = new Map(Object.values(RG).flatMap((r) => (r.locations ?? []).map((l) => [l.name, !!(l.event || l.event_kind)])));
const locMoves = [...new Set([...A.sphereOf.keys(), ...B.sphereOf.keys()])].sort()
    .filter((n) => A.sphereOf.get(n) !== B.sphereOf.get(n))
    .map((n) => ({ location: n, event: isEvent.get(n), before: A.sphereOf.get(n) ?? null, after: B.sphereOf.get(n) ?? null }));
const regMoves = [...new Set([...A.regionSphere.keys(), ...B.regionSphere.keys()])].sort()
    .filter((n) => A.regionSphere.get(n) !== B.regionSphere.get(n))
    .map((n) => ({ region: n, before: A.regionSphere.get(n) ?? null, after: B.regionSphere.get(n) ?? null }));
// Per loosened exit: is the arm the binding term on it? (with the arm items removed from an all-items inventory, does the
// exit's rule hold before / after)
const allItems = new Map(); for (const l of base.locations) if (l.item) allItems.set(l.item, (allItems.get(l.item) ?? 0) + 2);
const noArm = new Map(allItems); for (const n of ['Progressive Sword', 'Ghost Spear', 'Wand', 'Progressive Shield']) noArm.delete(n);
const exits = [...patch].map((k) => { const [a, b] = k.split('>'); const e = (RG[a]?.exits ?? []).filter((x) => x.connected_region === b);
    return { exit: k, found: e.length, beforeNoArm: e.some((x) => evalRule(x.access_rule, noArm)), afterNoArm: e.some((x) => evalRule(dropArm(x.access_rule), noArm)) }; });
// The ARMLESS closure: every item but the four arm items held (events collected as reached), from the start. A region or
// location in it AFTER and not BEFORE is one a fill may now place behind no arm.
function closure(m, inv0) {
    const inv = new Map(inv0); const reach = new Set([start]); const got = new Set(); let grew = true;
    while (grew) {
        grew = false; const q = [...reach];
        while (q.length) { const r = q.pop(); for (const e of m.regions.get(r)?.exits ?? []) if (!reach.has(e.to) && evalRule(e.rule, inv)) { reach.add(e.to); q.push(e.to); grew = true; } }
        for (const l of m.locations) if (!got.has(l.name) && l.sources.some((x) => reach.has(x.region) && evalRule(x.rule, inv))) {
            got.add(l.name); grew = true; if (l.item && isEvent.get(l.name)) inv.set(l.item, (inv.get(l.item) ?? 0) + 1); }
    }
    return { reach, got };
}
const noArmItems = new Map([...noArm].filter(([n]) => !isEvent.get(n)));
const cA = closure(base, noArmItems), cB = closure(looser, noArmItems);
const armless = { regionsBefore: cA.reach.size, regionsAfter: cB.reach.size, locsBefore: cA.got.size, locsAfter: cB.got.size,
    newRegions: [...cB.reach].filter((r) => !cA.reach.has(r)).sort(), newLocations: [...cB.got].filter((l) => !cA.got.has(l)).sort() };
const out = { armless, rules: process.argv[2], game: rules.game_name, loosenRows: loosen.length, exitsPatched: looser.patched, exitsMissing: exits.filter((e) => !e.found).map((e) => e.exit),
    spheres: { before: Math.max(...A.sphereOf.values()), after: Math.max(...B.sphereOf.values()) },
    reachable: { before: A.sphereOf.size, after: B.sphereOf.size }, locMoves, regMoves, exits };
console.log(JSON.stringify({ game: out.game, loosenRows: out.loosenRows, exitsPatched: out.exitsPatched, exitsMissing: out.exitsMissing, spheres: out.spheres, reachable: out.reachable,
    locMoves: locMoves.length, regMoves: regMoves.length, armless: { ...armless, newRegions: armless.newRegions.length, newLocations: armless.newLocations.length } }));
for (const r of armless.newRegions) console.log('  ARMLESS-REGION', r);
for (const l of armless.newLocations) console.log('  ARMLESS-LOC', l);
for (const m of locMoves) console.log('  LOC', m.event ? 'event' : 'item ', `${m.before} -> ${m.after}`, m.location);
for (const m of regMoves) console.log('  REG', `${m.before} -> ${m.after}`, m.region);
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(out, null, 1));

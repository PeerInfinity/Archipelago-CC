#!/usr/bin/env node
// rules-l73-spear-witness Q5: what moves for a seed if named exits get a STRICTER rule? NOT wired (nothing is written).
// Each patch `level_L__a>level_L__b=<rule json>` replaces that exit's access_rule. AP's sphere sweep
// (`seedlingDarkTrapGateCensus.sphereSweep`) runs on both; then, per "closure" holding (every item except a named set, events
// collected as reached), the regions / locations reachable before and after.
//   node tools/reach.mjs <rules.json> <patch.json> [--without=Progressive Sword,Ghost Spear,Wand,Progressive Shield]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const { sphereSweep, evalRule } = await import(join(R, 'scripts/procgen/seedlingDarkTrapGateCensus.js'));
const rules = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const patches = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const RG = rules.regions['1'];
const start = rules.start_regions?.['1']?.default?.[0] ?? 'Menu';
function model(p) {
  const regions = new Map(); const locations = [];
  for (const [name, reg] of Object.entries(RG)) {
    regions.set(name, { exits: (reg.exits ?? []).map((e) => ({ to: e.connected_region, rule: p[`${name}>${e.connected_region}`] ?? e.access_rule ?? { rule: 'True_' } })) });
    for (const l of reg.locations ?? []) locations.push({ name: l.name, item: l.item?.name ?? null, sources: [{ region: name, rule: l.access_rule ?? { rule: 'True_' } }] });
  }
  return { regions, locations };
}
const isEvent = new Map(Object.values(RG).flatMap((r) => (r.locations ?? []).map((l) => [l.name, !!(l.event || l.event_kind)])));
const A = model({}), B = model(patches);
const SA = sphereSweep({ ...A, start }), SB = sphereSweep({ ...B, start });
const moves = (ka, kb, f) => [...new Set([...ka.keys(), ...kb.keys()])].filter((n) => ka.get(n) !== kb.get(n)).map((n) => `${n}: ${ka.get(n) ?? '-'} -> ${kb.get(n) ?? '-'}`);
console.log('patched exits:', Object.keys(patches).join(', '));
console.log('location sphere moves:', JSON.stringify(moves(SA.sphereOf, SB.sphereOf)));
console.log('region sphere moves:', JSON.stringify(moves(SA.regionSphere, SB.regionSphere)));
console.log('reachable locations:', SA.sphereOf.size, '->', SB.sphereOf.size, '; reachable regions:', SA.regionSphere.size, '->', SB.regionSphere.size);
function closure(m, inv0) {
  const inv = new Map(inv0); const reach = new Set([start]); const got = new Set(); let grew = true;
  while (grew) { grew = false; const q = [...reach];
    while (q.length) { const r = q.pop(); for (const e of m.regions.get(r)?.exits ?? []) if (!reach.has(e.to) && evalRule(e.rule, inv)) { reach.add(e.to); q.push(e.to); grew = true; } }
    for (const l of m.locations) if (!got.has(l.name) && l.sources.some((x) => reach.has(x.region) && evalRule(x.rule, inv))) { got.add(l.name); grew = true; if (l.item && isEvent.get(l.name)) inv.set(l.item, (inv.get(l.item) ?? 0) + 1); } }
  return { reach, got };
}
const all = new Map(); for (const l of A.locations) if (l.item) all.set(l.item, (all.get(l.item) ?? 0) + 2);
for (const w of (process.argv.find((a) => a.startsWith('--without='))?.slice(10) ?? 'Progressive Sword,Ghost Spear,Wand,Progressive Shield').split(';')) {
  const inv = new Map(all); for (const n of w.split(',').filter(Boolean)) inv.delete(n);
  const a = closure(A, inv), b = closure(B, inv);
  console.log(`closure without [${w}]: regions ${a.reach.size} -> ${b.reach.size}, locations ${a.got.size} -> ${b.got.size}; lost regions: ${[...a.reach].filter((x) => !b.reach.has(x)).join(' ') || 'none'}; lost locations: ${[...a.got].filter((x) => !b.got.has(x)).join(' ') || 'none'}`);
  // rules-l72-weapon-witness: SHOW=level_72__,level_73__ prints how many regions of each prefix the closure holds (so a "no loss"
  // that only means "never reached" is visible)
  for (const pre of (process.env.SHOW ?? '').split(',').filter(Boolean)) console.log(`   ${pre}* in closure: ${[...a.reach].filter((x) => x.startsWith(pre)).length} -> ${[...b.reach].filter((x) => x.startsWith(pre)).length}`);
}
// rules-l72-weapon-witness: LOCAL closure. --local=<region> --holds=<items;items;…> (each holding = EXACTLY those items, comma
// list, 'Progressive Shield*2' for a count): the regions reachable from <region> with that holding, before and after the patch,
// restricted to SHOW's prefixes (default: the start region's level).
const local = process.argv.find((a) => a.startsWith('--local='))?.slice(8);
if (local) {
  const pre = (process.env.SHOW ?? local.replace(/__.*/, '__')).split(',');
  const reachFrom = (m, inv) => { const seen = new Set([local]); const q = [local]; while (q.length) { const r = q.pop(); for (const e of m.regions.get(r)?.exits ?? []) if (!seen.has(e.to) && evalRule(e.rule, inv)) { seen.add(e.to); q.push(e.to); } } return seen; };
  for (const h of (process.argv.find((a) => a.startsWith('--holds='))?.slice(8) ?? '').split(';')) {
    const inv = new Map(h.split(',').filter(Boolean).map((x) => { const [n, c] = x.split('*'); return [n, Number(c ?? 1)]; }));
    const a = reachFrom(A, inv), b = reachFrom(B, inv);
    const f = (s) => [...s].filter((x) => pre.some((p) => x.startsWith(p))).sort();
    console.log(`local from ${local} holding [${h || 'nothing'}]: ${f(a).length} -> ${f(b).length}; lost: ${f(a).filter((x) => !b.has(x)).join(' ') || 'none'}; gained: ${f(b).filter((x) => !a.has(x)).join(' ') || 'none'}`);
  }
}

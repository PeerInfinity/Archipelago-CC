#!/usr/bin/env node
// rules-l72-weapon-witness: CENSUS ONLY (nothing is wired). Which levels would a per-class weapon-effect fact move?
// Builds the producer's atlas (which fills `playthroughChaserGuards`, rule K's guard bodies per level), then lists, per level,
// the guard bodies by class, and counts the exit rows of the committed AP_1 rules on that level whose rule names the Wand.
//   node tools/classcensus.mjs <rules.json> [tag=lavarunner]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
P.buildPlaythroughAtlas();
const tag = process.argv[3] ?? 'lavarunner';
const rules = JSON.parse(readFileSync(process.argv[2], 'utf8')).regions['1'];
const names = (r, acc = new Set()) => { if (!r) return acc; if (r.args?.item_name) acc.add(r.args.item_name); for (const k of Object.keys(r.args?.item_counts ?? {})) acc.add(k); for (const c of r.children ?? []) names(c, acc); return acc; };
const rowsOn = (lv) => Object.entries(rules).filter(([k]) => k.startsWith(`level_${lv}__`)).flatMap(([k, reg]) => (reg.exits ?? []).filter((e) => e.connected_region.startsWith(`level_${lv}__`)).map((e) => ({ from: k, to: e.connected_region, items: names(e.access_rule) })));
const out = [];
for (const [lv, g] of [...P.playthroughChaserGuards.entries()].sort((a, b) => a[0] - b[0])) {
  const bodies = (g.guards ?? []).map((x) => x.body);
  const by = {}; for (const b of bodies) { const t = b.split('@')[0]; by[t] = (by[t] ?? 0) + 1; }
  if (!by[tag]) continue;
  const rows = rowsOn(lv);
  out.push({ level: lv, guards: by, bodies: bodies.filter((b) => b.startsWith(tag)), internalRows: rows.length, rowsNamingWand: rows.filter((r) => r.items.has('Wand')).length,
    rowsNamingWandNotSuit: rows.filter((r) => r.items.has('Wand') && !r.items.has('Dark Suit')).length });
}
for (const o of out) console.log(JSON.stringify(o));
console.log('TOTAL', JSON.stringify({ tag, levels: out.length, rowsNamingWand: out.reduce((a, o) => a + o.rowsNamingWand, 0) }));

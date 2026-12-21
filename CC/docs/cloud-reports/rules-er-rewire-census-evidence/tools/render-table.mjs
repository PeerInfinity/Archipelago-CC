#!/usr/bin/env node
/**
 * render-table — the stair table (analyze.mjs's stair-table.json) as Markdown rows, plus the per-layout CONTROL counts
 * (pool exits whose compiled rule differs from vanilla: a layout that compiled nothing new would read 0).
 *   node render-table.mjs --analysis=<dir> --layouts=<dir>
 */
import fs from 'node:fs';
import path from 'node:path';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
for (const k of Object.keys(argv)) if (!['analysis', 'layouts'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const { table } = JSON.parse(fs.readFileSync(path.join(argv.analysis, 'stair-table.json'), 'utf8'));
const short = (s) => {
    const r = JSON.parse(s);
    const f = (x) => (x.rule === 'True_' ? 'True' : x.rule === 'Has' ? `${x.args.item_name}${x.args.count ? `×${x.args.count}` : ''}`
        : `${x.rule}(${x.children.map(f).join(', ')})`);
    return f(r);
};
const part = (p) => (p.length ? p.map((c) => `${short(c.conjunct)} [${c.sources.join(', ')}]`).join(' ∧ ') : '—');
console.log('| # | stair (departure) | vanilla partner | class | vanilla rule | departure part [writer] | landing part of the vanilla landing [writer] | land(this stair): what every arrival beside it pays [writer] | rules seen in the fit |');
console.log('|---|---|---|---|---|---|---|---|---|');
table.forEach((t, i) => {
    console.log(`| ${i + 1} | \`${t.exit}\` | \`${t.vanillaPartner}\` | ${t.class} | ${short(t.vanillaRule)} | ${part(t.departurePart)} | ${part(t.landingPartOfVanillaLanding)} | `
        + `${t.landingPartGivenToArrivals.length ? `${t.landingPartGivenToArrivals.map(short).join(' ∧ ')} [${t.landingPartSources.join(', ')}]` : '—'} | ${t.distinctRulesInFit.length} over ${t.partnersSeenInFit} partner(s) |`);
});
const files = fs.readdirSync(argv.layouts).filter((f) => /^(cyclic|seed|random)-\d+\.json$/.test(f));
const V = JSON.parse(fs.readFileSync(path.join(argv.layouts, 'cyclic-0.json'), 'utf8'));
const rows = files.map((f) => {
    const L = JSON.parse(fs.readFileSync(path.join(argv.layouts, f), 'utf8'));
    const differ = Object.keys(V.pool).filter((x) => L.pool[x].rule !== V.pool[x].rule).length;
    const retargeted = Object.keys(V.pool).filter((x) => L.pool[x].partner !== V.pool[x].partner).length;
    return { f, differ, retargeted, moved: L.moved.length };
}).sort((a, b) => a.f.localeCompare(b.f, 'en', { numeric: true }));
console.log('\nCONTROL (per layout: pool exits retargeted / moved / whose rule differs from vanilla):');
console.log(rows.map((r) => `${r.f.replace('.json', '')} ${r.retargeted}/${r.moved}/${r.differ}`).join('; '));

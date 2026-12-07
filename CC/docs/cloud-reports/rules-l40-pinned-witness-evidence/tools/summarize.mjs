#!/usr/bin/env node
// One line per game page (<dir>/*.game<N>.json): verdict, hits, contact ticks, first contact and the body nearest the
// player at that tick (the game's own botMobiles sample), end, cleared tags.   node summarize.mjs <dir> [filter-substring]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const [dir, filt = ''] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((f) => /\.game\d+\.json$/.test(f) && f.includes(filt)).sort()) {
    const g = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const r = g.row;
    let who = '';
    if (r.firstContact) {
        const s = g.samples.reduce((a, b) => (Math.abs(b.t - r.firstContact.t) < Math.abs(a.t - r.firstContact.t) ? b : a), g.samples[0]);
        const near = (s?.bodies ?? []).map((b) => ({ ...b, d: Math.hypot(b.x - s.x, b.y - s.y) })).sort((a, b) => a.d - b.d)[0];
        who = near ? `${near.c}@(${near.x},${near.y}) d=${near.d.toFixed(1)}` : 'no body sampled';
    }
    console.log([f.replace('.json', ''), r.verdict, `hits=${r.maxHits}`, `ct=${r.contactTicks}`, `ticks=${r.tick_count}`,
        r.firstContact ? `first@t${r.firstContact.t}(${r.firstContact.x},${r.firstContact.y}) by ${who}` : '-', `end=L${r.end?.level}(${Math.round(r.end?.x)},${Math.round(r.end?.y)})`, `cleared=${JSON.stringify((r.cleared ?? []).map((c) => c.tag))}`].join('  '));
}

#!/usr/bin/env node
/**
 * rules-l5-water-arrival — ONE PICTURE PER ARM: the game's drained positions (page 1's witness) plotted over the L5
 * grid of the variant the page mounted (an SVG; NOT a rendered frame — the probe's channel is headless logic-only,
 * no pixels). Water blue, wall grey, floor beige, the candidate's new floor green; the doors and the button marked;
 * the path black, a respawn (in-level jump) a red ring, the last L5 tick before a crossing a green ring.
 *
 * Run: node plot.mjs <evidence dir>   (reads <dir>/witness/*#1.json, writes <dir>/pictures/<arm@cand>.svg)
 * @own-argv
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as A from './l5arms.mjs';

const DIR = process.argv[2];
if (!DIR) { console.error('usage: node plot.mjs <evidence dir>'); process.exit(2); }
const S = 40; // px per tile
const K = S / 16;
const COL = { [A.TX.water]: '#5b9bd5', [A.TX.wall]: '#777', [A.TX.floor80]: '#e8dcc0', [A.TX.floor]: '#d9c9a3' };
mkdirSync(join(DIR, 'pictures'), { recursive: true });
let n = 0;
for (const f of readdirSync(join(DIR, 'witness')).filter((x) => x.endsWith('#1.json')).sort()) {
    const w = JSON.parse(readFileSync(join(DIR, 'witness', f), 'utf8'));
    const rec = A.mapFor(w.cand).levels.find((r) => r.level === 5);
    const newCells = new Set(A.CANDIDATE_CELLS[w.cand].map((c) => c.join(',')));
    const Wd = rec.width * S;
    const Ht = rec.height * S;
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${Wd + 340}" height="${Ht + 40}" font-family="monospace" font-size="11">`,
        `<rect width="100%" height="100%" fill="#fff"/>`];
    for (const t of rec.layers[0].tiles) {
        const fill = newCells.has(`${t[0]},${t[1]}`) ? '#7fc97f' : (COL[t[2]] ?? '#f0f');
        out.push(`<rect x="${t[0] * S}" y="${t[1] * S}" width="${S}" height="${S}" fill="${fill}" stroke="#333" stroke-width="0.5"/>`,
            `<text x="${t[0] * S + 2}" y="${t[1] * S + 10}" fill="#222" font-size="8">${t[0]},${t[1]}</text>`);
    }
    for (const e of rec.entities) {
        const x = Number(e.x) * K;
        const y = Number(e.y) * K;
        if (/stairs|teleporter/.test(e.type)) out.push(`<rect x="${x + 3}" y="${y + 3}" width="${S - 6}" height="${S - 6}" fill="none" stroke="#a0a" stroke-width="2"/><text x="${x + 4}" y="${y + S - 5}" fill="#a0a" font-size="9">→L${e.attrs.to}</text>`);
        if (e.type === 'button') out.push(`<circle cx="${x + S / 2}" cy="${y + S / 2}" r="6" fill="none" stroke="#c00"/>`);
        if (e.type === 'arrowtrap') out.push(`<text x="${x + S - 12}" y="${y + 20}" fill="#c00" font-size="9">↓a</text>`);
        if (e.type === 'bob') out.push(`<circle cx="${x + S / 2}" cy="${y + S / 2}" r="4" fill="#393"/>`);
    }
    const l5 = w.ticks.filter((o) => o[1] === 5);
    const pts = l5.map((o) => `${(o[2] * K).toFixed(1)},${(o[3] * K).toFixed(1)}`).join(' ');
    out.push(`<polyline points="${pts}" fill="none" stroke="#000" stroke-width="1.2"/>`);
    for (const o of l5) out.push(`<circle cx="${(o[2] * K).toFixed(1)}" cy="${(o[3] * K).toFixed(1)}" r="1.2" fill="#000"/>`);
    for (const j of w.jumps) out.push(`<circle cx="${(j.to[0] * K).toFixed(1)}" cy="${(j.to[1] * K).toFixed(1)}" r="7" fill="none" stroke="#d00" stroke-width="2"/>`);
    for (const tr of w.transitions.filter((x) => x.from === 5)) {
        const last = w.ticks[tr.t - 1];
        out.push(`<circle cx="${(last[2] * K).toFixed(1)}" cy="${(last[3] * K).toFixed(1)}" r="7" fill="none" stroke="#0a0" stroke-width="2"/>`);
    }
    const lines = [`${w.id} (game, page 1)`, `set ${w.set_id}`, `inv ${w.inv} · ${w.observations} obs`,
        `crossings: ${w.transitions.map((x) => `L${x.from}→L${x.to} t${x.t}`).join(', ') || 'none'}`,
        `respawns (jumps): ${w.jumps.map((j) => `t${j.t}`).join(',') || 'none'}`, `hits ${w.hits}`,
        `final ${JSON.stringify(w.final)}`, `model: ${w.model.match ? 'MATCH' : w.model.stop ? `stops t${w.model.stop.t}` : 'DIVERGES'}`,
        'plot of drained positions,', 'not a rendered frame'];
    lines.forEach((s, i) => out.push(`<text x="${Wd + 10}" y="${20 + i * 15}">${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`));
    out.push('</svg>');
    writeFileSync(join(DIR, 'pictures', `${w.id}.svg`), `${out.join('\n')}\n`);
    n += 1;
}
console.log(`wrote ${n} picture(s) to ${join(DIR, 'pictures')}`);

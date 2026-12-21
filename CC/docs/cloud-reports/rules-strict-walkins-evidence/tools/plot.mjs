#!/usr/bin/env node
// rules-strict-walkins: a PICTURE OF THE GAME'S OWN TRAIL (not a rendered frame: in this cloud container the WebGPU
// device is lost at the first present, `__swfGpu = {lost: 1}`, with the pixel flags too, so no page renders).
//   node plot.mjs <run.json> <out.svg>
// Draws the room's analysed grid (the producer's `playthroughGridFor`: wall #, open, sink, gated, directional), the
// event's entity tile, the player's drained per-tick path (`botDrain`), and the player's 4x5 hitbox (`Player.as:295`)
// at the tick the flag cleared (green) or, if it never did, at its deepest point over the entity (red), plus the chest's
// probe line (`APChest.as:75`) for a chest row.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const rows = JSON.parse(readFileSync(new URL('./rows.json', import.meta.url), 'utf8'));
const [file, out] = process.argv.slice(2);
const d = JSON.parse(readFileSync(file, 'utf8'));
const row = rows.find((r) => r.id === d.row);
const L = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === row.level);
const g = P.playthroughGridFor(L);
const S = 4; // px per game px
const T = 16;
const COL = { wall: '#444', open: '#e8e8e8', sink: '#222', gated: '#9cc3e6', directional: '#e6c07b', latch: '#e6c07b' };
const parts = [];
for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
    const c = g.cells[y * g.width + x];
    parts.push(`<rect x="${x * T * S}" y="${y * T * S}" width="${T * S}" height="${T * S}" fill="${COL[c?.kind] ?? '#f0f'}" stroke="#bbb" stroke-width="1"/>`);
}
const [ex, ey] = row.event.split('@')[1].split(' ')[0].split(',').map(Number);
parts.push(`<rect x="${ex * S}" y="${ey * S}" width="${T * S}" height="${T * S}" fill="none" stroke="#c00" stroke-width="4"/>`);
if (/chest/.test(row.event)) parts.push(`<line x1="${(ex + 2) * S}" y1="${(ey + 17) * S}" x2="${(ex + 12) * S}" y2="${(ey + 17) * S}" stroke="#c00" stroke-width="3" stroke-dasharray="6,4"/>`);
const tr = d.trail.filter((t) => t[1] === row.level);
parts.push(`<polyline fill="none" stroke="#1565c0" stroke-width="2" points="${tr.map((t) => `${t[2] * S},${t[3] * S}`).join(' ')}"/>`);
let at;
let colour;
if (d.clear) { at = tr.find((t) => t[0] === d.clear.tick) ?? [d.clear.tick, row.level, d.clear.x, d.clear.y]; colour = '#2e7d32'; } else {
    at = tr.reduce((a, t) => ((t[2] + 2 > ex && t[2] - 2 < ex + 16 && (!a || t[3] > a[3])) ? t : a), null) ?? tr.at(-1); colour = '#c62828';
}
parts.push(`<rect x="${(at[2] - 2) * S}" y="${(at[3] - 2) * S}" width="${4 * S}" height="${5 * S}" fill="${colour}"/>`);
const W = g.width * T * S;
const H = g.height * T * S;
const label = `${d.row} ${d.arm} (${d.set}, page ${d.page}): ${d.clear ? `flag ${d.flag} CLEARED at tick ${d.clear.tick}, player (${d.clear.x.toFixed(1)}, ${d.clear.y.toFixed(1)}) cell ${d.clear.cell}` : `flag ${d.flag} NOT cleared; box shown at its deepest over the entity, tick ${at[0]}`}`;
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 40}" viewBox="0 0 ${W} ${H + 40}">
<rect width="${W}" height="${H + 40}" fill="#fff"/>${parts.join('')}
<text x="4" y="${H + 16}" font-family="monospace" font-size="12">${label}</text>
<text x="4" y="${H + 32}" font-family="monospace" font-size="11">PLOT of the game's drained positions (no rendered frame: WebGPU device lost in this container). Red box: the event's entity; dashed: the chest's probe line.</text>
</svg>\n`);
console.log('wrote', out, label);

#!/usr/bin/env node
/**
 * emit-dash-tapes — the DASH witnesses (slice rules-axe-arc-scout): for each census direction BLOCKED at walk speed,
 * walk its corridors with the sword dash chain (`axe-walk.mjs` `dash`, chain every 8/12/20 ticks) over every stall;
 * the first hitless member becomes `tapes-dash/<name>-dash-yes.json`; a direction with none gets four members (stalls
 * 0, ¼, ½, ¾ of the period, chain 12) as `-dash-no`. Writes tapes-dash/index.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const { walkOnce } = await import(join(HERE, 'axe-walk.mjs'));
const C = JSON.parse(readFileSync(join(HERE, '..', 'census.json'), 'utf8'));
const OUT = join(HERE, '..', 'tapes-dash');
mkdirSync(OUT, { recursive: true });
const index = [];
const only = new Set((process.argv.find((a) => a.startsWith('--levels='))?.slice(9) ?? '61,71,75').split(',').map(Number));
for (const row of C) for (const t of row.transits) for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
    const v = t.dirs[name];
    if (!only.has(row.level) || v.verdict !== 'blocked' || t.dirs[other].verdict !== 'passable') continue;
    const period = Math.round(360 / Math.abs(row.axe.rate));
    const put = (w, kind, extra) => {
        const nm = `${w.tape.name}-e${extra.every}-c${extra.corridor}-${kind}`;
        writeFileSync(join(OUT, `${nm}.json`), JSON.stringify({ ...w.tape, name: nm }, null, 1));
        index.push({ tape: `${nm}.json`, level: row.level, axe: row.axe.id, rate: row.axe.rate, dir: name, kind, ...extra, s: w.s,
            model: { ticks: w.ticks, reached: w.reached, hits: w.hits.map((h) => `t${h.t} ${h.source}`) } });
    };
    let found = null;
    outer: for (const [ci, c] of v.corridors.entries()) for (const every of [8, 12, 20]) for (let s = 0; s < period; s++) {
        const w = walkOnce({ level: row.level, axe: row.axe, cells: [...c.lead, ...c.cells], s, dash: { every } });
        if (w.reached && w.hits.length === 0) { found = { w, every, corridor: ci }; break outer; }
    }
    if (found) put(found.w, 'dash-yes', { every: found.every, corridor: found.corridor });
    else {
        const c = v.corridors[0];
        for (const q of [0, 1, 2, 3]) put(walkOnce({ level: row.level, axe: row.axe, cells: [...c.lead, ...c.cells], s: Math.floor((q * period) / 4), dash: { every: 12 } }), 'dash-no', { every: 12, corridor: 0 });
    }
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1));
for (const r of index) console.log(`${r.tape}: L${r.level} ${r.dir} ${r.kind} s=${r.s} model ${r.model.reached ? 'reached' : 'NOT reached'} t=${r.model.ticks} hits [${r.model.hits.slice(0, 3).join(', ')}]`);

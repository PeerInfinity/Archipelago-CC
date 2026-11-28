#!/usr/bin/env node
/**
 * emit-witness-tapes — the game-witness tapes of slice rules-axe-arc-scout, out of `census.json`: for each DIRECTIONAL
 * transit (one direction passable, the other blocked), the passable direction's first clean member (stall s, its corridor)
 * and FOUR members of the blocked direction (its first corridor at stalls 0, ¼, ½, ¾ of the period: four distinct
 * timings of the line, plus its other corridors' s=0 when it has more). Writes tapes/<name>.json + tapes/index.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const { walkOnce } = await import(join(HERE, 'axe-walk.mjs'));
const C = JSON.parse(readFileSync(join(HERE, '..', 'census.json'), 'utf8'));
const OUT = join(HERE, '..', 'tapes');
mkdirSync(OUT, { recursive: true });
const index = [];
for (const row of C) for (const t of row.transits) for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
    const v = t.dirs[name];
    if (v.verdict !== 'blocked' || t.dirs[other].verdict !== 'passable') continue;
    const period = Math.round(360 / Math.abs(row.axe.rate));
    const yes = t.dirs[other].corridors.find((c) => c.clean > 0);
    const emit = (cells, s, kind, corridor) => {
        const w = walkOnce({ level: row.level, axe: row.axe, cells, s });
        const nm = `${w.tape.name}-c${corridor}-${kind}`;
        writeFileSync(join(OUT, `${nm}.json`), JSON.stringify({ ...w.tape, name: nm }, null, 1));
        index.push({ tape: `${nm}.json`, level: row.level, axe: row.axe.id, rate: row.axe.rate, dir: kind === 'yes' ? other : name, kind, corridor, s,
            model: { ticks: w.ticks, reached: w.reached, hits: w.hits.map((h) => `t${h.t} ${h.source}`) } });
    };
    emit([...yes.lead, ...yes.cells], yes.firstClean.s, 'yes', 0);
    const c0 = v.corridors[0];
    for (const q of [0, 1, 2, 3]) emit([...c0.lead, ...c0.cells], Math.floor((q * period) / 4), 'no', 0);
    v.corridors.slice(1, 3).forEach((c, i) => emit([...c.lead, ...c.cells], 0, 'no', i + 1));
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1));
for (const r of index) console.log(`${r.tape}: L${r.level} ${r.dir} ${r.kind} s=${r.s} model ${r.model.reached ? 'reached' : 'NOT reached'} t=${r.model.ticks} hits [${r.model.hits.slice(0, 3).join(', ')}]`);

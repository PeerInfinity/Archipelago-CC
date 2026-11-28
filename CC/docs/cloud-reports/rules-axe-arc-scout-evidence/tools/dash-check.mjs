#!/usr/bin/env node
// dash-check — the census's BLOCKED directions re-walked with a sword dash chain (`axe-walk.mjs` `dash`), every stall
// 0 … period−1, chain periods 8/12/20 ticks: is any member hitless at dash speed? (slice rules-axe-arc-scout)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const { walkCorridor, walkOnce } = await import(join(HERE, 'axe-walk.mjs'));
const C = JSON.parse(readFileSync(join(HERE, '..', 'census.json'), 'utf8'));
for (const row of C) for (const t of row.transits) for (const [name, v] of Object.entries(t.dirs)) {
    if (v.verdict === 'passable' || !v.corridors.length) continue;
    for (const [ci, c] of v.corridors.entries()) for (const every of [8, 12, 20]) {
        const w = walkCorridor({ level: row.level, axe: row.axe, cells: [...c.lead, ...c.cells], dash: { every } });
        const base = walkOnce({ level: row.level, axe: row.axe, cells: [...c.lead, ...c.cells], s: 0 });
        const dashed = walkOnce({ level: row.level, axe: row.axe, cells: [...c.lead, ...c.cells], s: 0, dash: { every } });
        console.log(`L${row.level} ${row.axe.id} ${name} corridor ${ci} dash every ${every}: ${w.members} member(s), crossed ${w.crossed}, 0 hits ${w.clean}, 0 axe hits ${w.axeClean}`
            + ` | s=0 first axe hit walk t${base.hits.find((h) => /axe/.test(h.source))?.t ?? '-'} vs dash t${dashed.hits.find((h) => /axe/.test(h.source))?.t ?? '-'}`);
    }
}

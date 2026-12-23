#!/usr/bin/env node
/** One markdown row per case of `fixtures/l3west-witness/`: node witness-table.mjs */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'frontend/modules/seedlingDemo/fixtures/l3west-witness');
console.log('| Case | Page | Items | Crossings | Rock hit / gone | Drownings (model) | Hits | Runs agree, model equal |\n|---|---|---|---|---|---|---|---|');
for (const f of readdirSync(DIR).sort()) {
    const w = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
    const [a] = w.runs;
    const same = w.runs.every((r) => JSON.stringify(r.crossings) === JSON.stringify(a.crossings) && r.hitsAtEnd === a.hitsAtEnd && r.model.match);
    console.log(`| ${w.id} | ${w.page} | ${w.items.map((i) => i.replace(/^(has|can)/, '')).join(' ') || '-'} | ${a.crossings.map((c) => `${c.from}→${c.to}@${c.t}`).join(' ') || '-'} | `
        + `${a.rocksBroken.map(([id, h, g]) => `${id.includes('ghost') ? 'ghost' : 'plain'} ${h}/${g}`).join(' ') || '-'} | ${a.model.deaths.map((d) => d.t ?? d).join(' ') || '-'} | `
        + `${a.hitRises.length} | ${same ? `yes, ${w.runs.length} runs` : 'NO'} |`);
}

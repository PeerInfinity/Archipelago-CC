#!/usr/bin/env node
// Summarise the ROW lines bulb.mjs --play printed: one line per tape, one cell per fresh page.
//   F/U = tape finished / not; L = level at the end; h = hits; c = contact ticks; t = ticks; d = deaths;
//   Bulb(x,y)[X][@t] = the last Bulb sample (X = dead in lava, @t = gone by tick t); [..] = flags cleared.
//   node summarize.mjs <play.log> [<play.log> …]
import { readFileSync } from 'node:fs';

const m = new Map();
for (const f of process.argv.slice(2)) {
    for (const l of readFileSync(f, 'utf8').split('\n')) {
        if (!l.startsWith('ROW ')) continue;
        const r = JSON.parse(l.slice(4));
        const cell = r.error ? `ERROR ${r.error}` : r.skipped ? `SKIPPED ${r.skipped}`
            : `${r.finished ? 'F' : 'U'} L${r.end?.level} h${r.hits} c${r.contactTicks} t${r.tick_count} d${r.deaths ?? 0} ${r.bulbLast ?? ''}${r.bulbGoneBy != null ? `@${r.bulbGoneBy}` : ''} [${(r.clears || []).join(',')}]`;
        m.set(r.tape, [...(m.get(r.tape) ?? []), cell]);
    }
}
for (const [k, v] of [...m].sort()) console.log(k.padEnd(26), v.join(' | '));

// SCRATCH (pkb-wba): per-step diff of two survey JSONs (same route): verdict, ticks, replay hits. Usage: node diff-surveys.cjs <a.json> <b.json>
const fs = require('fs');
const [fa, fb] = process.argv.slice(2);
const A = JSON.parse(fs.readFileSync(fa, 'utf8')).rows; const B = JSON.parse(fs.readFileSync(fb, 'utf8')).rows;
const cell = (r) => !r ? 'MISSING' : r.verdict === 'SOLVED' ? `SOLVED ${r.ticks}t ${r.replay?.hits ?? '?'}h` : `${r.verdict} ${String(r.reason ?? r.why ?? r.refusal ?? r.message ?? '').replace(/\s+/g, ' ').slice(0, 150)}`;
const byStep = (rows) => new Map(rows.map((r) => [r.step, r]));
const a = byStep(A); const b = byStep(B);
const steps = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x - y);
let moved = 0;
for (const s of steps) {
    const ra = a.get(s); const rb = b.get(s);
    const same = ra && rb && ra.verdict === rb.verdict && ra.ticks === rb.ticks && (ra.replay?.hits ?? null) === (rb.replay?.hits ?? null);
    if (same) continue;
    moved += 1;
    console.log(`step ${s} L${(ra ?? rb).level} goals=${JSON.stringify((ra ?? rb).goals ?? (ra ?? rb).goal ?? '').slice(0, 120)}\n   A: ${cell(ra)}\n   B: ${cell(rb)}`);
}
console.log(`## ${fa.split('/').pop()} -> ${fb.split('/').pop()}: ${steps.length} steps, ${moved} moved; solved ${A.filter((r) => r.verdict === 'SOLVED').length} -> ${B.filter((r) => r.verdict === 'SOLVED').length}`);

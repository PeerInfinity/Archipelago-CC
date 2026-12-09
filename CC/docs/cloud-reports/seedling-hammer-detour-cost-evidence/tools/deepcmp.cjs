// MEASURE-ONLY: per-step deep compare of two survey.json files, every *ms* / timing field stripped.
const [a, b] = process.argv.slice(2).map((f) => require(require('path').resolve(f)));
const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (/ms$|Ms$|^ms|elapsed|wall|seconds/i.test(k) ? undefined : v)));
const B = new Map(b.rows.map((r) => [r.step, r])); let same = 0; const diff = [];
for (const r of a.rows) { const q = B.get(r.step); if (q && JSON.stringify(strip(r)) === JSON.stringify(strip(q))) same++; else diff.push(r.step); }
console.log(`${same} of ${a.rows.length} rows identical (b has ${b.rows.length})`, diff.length ? 'DIFF steps ' + diff.join(',') : '');

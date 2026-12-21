// Condense the certifier outputs (tools/certify-seed.mjs) into one file: per seed, the problems,
// the accepted rows with their excuses, and the counts; plus the rows that differ from the vanilla control.
// Usage (repo root): node <this> [--in=.cache/census/certify] [--out=<evidence>/data/certify-condensed.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const argv = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const inDir = argv.in || '.cache/census/certify';
const out = argv.out || path.join(here, '..', 'data', 'certify-condensed.json');
const seeds = fs.readdirSync(inDir).filter(f => /^certify-seed-\d+\.json$/.test(f))
  .map(f => +f.match(/\d+/)[0]).sort((a, b) => a - b);
const per = {};
for (const s of seeds) {
  const j = JSON.parse(fs.readFileSync(path.join(inDir, `certify-seed-${s}.json`), 'utf8'));
  const r = j.result;
  per[s] = {
    atlas_id: j.atlas_id, moved: j.moved.length, permissive: j.permissive.length,
    counts: { problems: r.problems.length, accepted: r.accepted.length, acceptedRows: r.acceptedRows.length,
      skipped: r.skipped.length, impossibleSkipped: r.impossibleSkipped.length, lines: r.lines.length,
      threw: Array.isArray(r.threw) ? r.threw.length : r.threw, clean: r.clean },
    problems: r.problems,
    acceptedRows: r.acceptedRows.map(a => ({ label: a.label, source: a.source, by: a.by })),
  };
}
const base = per[0];
const diff = {};
if (base) for (const s of seeds) if (s !== 0) {
  const bp = new Set(base.problems), sp = new Set(per[s].problems);
  const ba = new Set(base.acceptedRows.map(a => JSON.stringify(a))), sa = new Set(per[s].acceptedRows.map(a => JSON.stringify(a)));
  diff[s] = {
    problemsAdded: [...sp].filter(x => !bp.has(x)), problemsGone: [...bp].filter(x => !sp.has(x)),
    acceptedAdded: [...sa].filter(x => !ba.has(x)).map(x => JSON.parse(x)),
    acceptedGone: [...ba].filter(x => !sa.has(x)).map(x => JSON.parse(x)),
  };
}
fs.writeFileSync(out, JSON.stringify({ seeds, perSeed: per, diffFromVanilla: diff }, null, 1));
for (const s of seeds) console.log(`seed ${s}: ${JSON.stringify(per[s].counts)}` + (diff[s] ? ` +problems ${diff[s].problemsAdded.length} -problems ${diff[s].problemsGone.length} +acc ${diff[s].acceptedAdded.length} -acc ${diff[s].acceptedGone.length}` : ''));

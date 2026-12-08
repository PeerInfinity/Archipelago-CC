// MEASURE-ONLY: one shifted solve of the first anytime pass, unbudgeted, with a shouldStop that only COUNTS the asks
// per deadline site (the work unit) — where the work goes.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, d] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveFromTape, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const SP = await import(`${ROOT}/frontend/modules/seedlingDemo/phaseSeriesPartial.js`);
const req = JSON.parse(JSON.stringify(row.requests[Number(process.env.REQ ?? 1)].request)); req.staging.seam.time += Number(d);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const pass = passes[0];
const counts = {}; let n = 0; const seq = [];
const out = solveFromTape({ ...tape, source, levelSource: levelSourceFromAtlas(source.records), dashMode: pass.dashMode, adds: pass.adds ?? null,
  shouldStop: (site) => { counts[site] = (counts[site] ?? 0) + 1; n += 1; if (seq.at(-1)?.[0] === site) seq.at(-1)[1] += 1; else seq.push([site, 1]); return false; } });
console.log('pass', pass.pass, 'ok', out.ok, 'asks', n, JSON.stringify(counts));
console.log('sequence', seq.map(([s, k]) => `${s}x${k}`).join(' '));
console.log('series', JSON.stringify(SP.PHASE_SERIES_PARTIAL_COUNTS));
console.log('keys', Object.keys(out), out.plan ? Object.keys(out.plan) : '');
const segs = out.plan?.segments ?? out.segments ?? out.trace ?? null;
const esc = [];
const walk = (o, depth = 0) => { if (!o || typeof o !== 'object' || depth > 6) return; if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
  if (o.rung && (o.previews !== undefined || o.stall !== undefined)) esc.push(o); for (const v of Object.values(o)) walk(v, depth + 1); };
walk(out);
for (const e of esc) console.log(JSON.stringify(e).slice(0, 260));
const v = out.plan?.verbs ?? out.verbs; console.log('verbs', Array.isArray(v) ? v.length : typeof v);
for (const x of (Array.isArray(v) ? v : [])) console.log(JSON.stringify(x).slice(0, 400));

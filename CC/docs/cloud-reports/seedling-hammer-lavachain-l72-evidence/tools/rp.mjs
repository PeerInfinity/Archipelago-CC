// replay one captured request through solveFromTape (one pass), dump the refusal's rows.
const R='/home/user/Archipelago-CC/';
import { readFileSync } from 'node:fs';
const { restoreRequest } = await import(R+'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R+'frontend/modules/seedlingDemo/atlasSource.js');
const js = await import(R+'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const [file, id, i, pass='dashless'] = process.argv.slice(2);
const leg = readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).find(l=>l.id===Number(id));
const c = leg.requests.find(r=>r.i===Number(i));
const req = restoreRequest(c.request);
const { passes, source, budgetWork, upgradeWindowWork, ...tape } = req;
const levelSource = levelSourceFromAtlas(source.records);
const p = passes.find(x=>x.pass===pass);
const a = js.solveFromTape({ ...tape, source, levelSource, dashMode: p.dashMode, adds: p.adds ?? null, clock: ()=>Date.now() });
globalThis.__A = a;
console.log('ok', a.ok, 'kind', a.kind, 'keys', Object.keys(a));
console.log('MSG', String(a.message).slice(0,600));
if (a.ok) console.log('ticks', a.plan.solution.length, 'hits', JSON.stringify(a.plan.modelHits));
const ex = a.refusal ?? a.error ?? a;
for (const k of Object.keys(ex)) { const s = JSON.stringify(ex[k]); console.log('--', k, s?.length, s?.slice(0, 300)); }
if (process.env.ROWS) { const rows = ex.rows ?? ex.detail?.rows ?? []; for (const r of rows) console.log('ROW', JSON.stringify(r).slice(0, Number(process.env.ROWS))); }

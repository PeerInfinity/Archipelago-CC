import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ASKS, KEY, B] = process.argv;
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const r = rows.find((x) => x.key.endsWith(KEY));
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const P = await M('solveProgress.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
let q = r.request; try { q = restoreRequest(q); } catch {}
const { passes = J.ANYTIME_PASSES, ...t } = q; t.perTick = t.perTick.map((k) => new Set(k));
const seen = new Map();
const walk = (n, path) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { n.forEach((c) => walk(c, path)); return; }
  if (n.label && /time|shove/.test(n.label) && (n.rejected || n.rejections || n.why)) seen.set(path + '/' + n.label, JSON.stringify(n).slice(0, 300));
  for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') walk(v, path + '/' + (n.label ?? k)); };
let last = null;
const x = P.withSolveProgress((site, peek) => { if (site === 'rung' || site === 'done') { last = peek(); walk(last, ''); } }, () => J.solveAnytime({ ...t, budgetWork: +B, levelSource }, { passes }));
console.log(x.ok);
for (const [k, v] of seen) console.log(k, '\n   ', v);
console.log(Object.keys(last ?? {}));

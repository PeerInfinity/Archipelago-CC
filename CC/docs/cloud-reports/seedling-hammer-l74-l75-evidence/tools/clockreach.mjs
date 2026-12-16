// does the arrival's Game.time reach the room? digest of an idle run of N ticks for each shift d
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, ROOT, ASKS, KEY, N, DS] = process.argv;
const rows = zlib.gunzipSync(fs.readFileSync(ASKS)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const r = rows.find((x) => x.key.endsWith(KEY));
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const seen = new Map();
for (const d of DS.split(',').map(Number)) {
  const req = JSON.parse(JSON.stringify(r.request)); req.staging.seam.time += d;
  let q = req; try { q = restoreRequest(q); } catch {}
  const run = J.replayTape({ staging: q.staging, perTick: q.perTick.map((k) => new Set(k)), levelSource, scratchPersistence: q.scratchPersistence === true, equips: q.equips ?? null, capabilities: q.capabilities ?? null });
  const ents = [];
  for (let i = 0; i < +N; i++) { run.advance(new Set()); }
  const ch = (run.entities('chasers') ?? []).map((c) => `${c.id}:${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ');
  const key = ch + ' | hits ' + run.playerHits.length;
  if (!seen.has(key)) seen.set(key, []); seen.get(key).push(d);
}
console.log('distinct room states after', N, 'idle ticks:', seen.size);
for (const [k, v] of seen) console.log(v.join(','), '=>', k.slice(0, 300));

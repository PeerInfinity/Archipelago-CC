import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { createHash } from 'node:crypto';
const T=process.argv[2]; const R=T+'/frontend/modules/seedlingDemo/';
const { restoreRequest } = await import(T+'/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { solveAnytime } = await import(R + 'jsRuntimeSolver.js');
for (const f of ['hammer-l40-flip/leg377-l42-l40','hammer-pit-west/leg403-l40-l43']) {
  const c = JSON.parse(gunzipSync(readFileSync(R + `fixtures/${f}-request.json.gz`)).toString()); const q=(c.requests?.[0]?.request)??c.request??c;
  const { passes, source, ...tape } = restoreRequest(q);
  const a = solveAnytime({ ...tape, levelSource: levelSourceFromAtlas(source.records) }, { passes });
  console.log(f, a.ok, a.work, a.plan.solution.length, createHash('sha1').update(JSON.stringify(a.plan.solution.map((k) => [...k]))).digest('hex').slice(0, 12));
}

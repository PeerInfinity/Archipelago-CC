#!/usr/bin/env node
/** l40-solve-work — the L40 solve requests of legs 377 and 403, solved at today's defaults in a given tree: work units, ticks, plan digest.
 *   @own-argv  node l40-solve-work.mjs <repo root> */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
const root = resolve(process.argv[2] ?? '.');
const at = (p) => import(join(root, p));
const { restoreRequest } = await at('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await at('frontend/modules/seedlingDemo/atlasSource.js');
const { solveAnytime } = await at('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const DIR = join(root, 'frontend/modules/seedlingDemo/fixtures');
for (const f of ['hammer-l40-flip/leg377-l42-l40-request.json.gz', 'hammer-pit-west/leg403-l40-l43-request.json.gz']) {
    const c = JSON.parse(gunzipSync(readFileSync(join(DIR, f))).toString()).requests[0].request;
    const { passes, source, ...tape } = restoreRequest(c);
    const a = solveAnytime({ ...tape, levelSource: levelSourceFromAtlas(source.records) }, { passes });
    console.log(f, JSON.stringify({ ok: a.ok, work: a.work, ticks: a.plan?.solution?.length ?? null,
        plan: a.plan && createHash('sha1').update(JSON.stringify(a.plan.solution.map((k) => [...k]))).digest('hex').slice(0, 12) }));
}

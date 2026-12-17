import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const ROOT = process.argv[2]; const M = (p) => import(`${ROOT}/${p}`);
const BS = await M('frontend/modules/seedlingDemo/bulbShove.js'); BS.BULB_SHOVE.share = null;
const { restoreRequest } = await M('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('frontend/modules/seedlingDemo/atlasSource.js');
const { ANYTIME_PASSES, solveAnytime } = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const c0 = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/hammer-cpair/leg367-l40-l43-request.json.gz`)).toString('utf8')).requests[0].request;
for (const B of process.argv[3].split(',').map(Number)) {
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(c0);
  BS.resetBulbShoveCounts();
  const x = solveAnytime({ ...tape, budgetWork: B, levelSource: levelSourceFromAtlas(source.records) }, { passes: passes.slice(0, 1) });
  console.log(B, x.ok, x.work, BS.BULB_SHOVE_COUNTS.previews, BS.BULB_SHOVE_COUNTS.deadline, String(x.message ?? '').slice(0, 260));
}

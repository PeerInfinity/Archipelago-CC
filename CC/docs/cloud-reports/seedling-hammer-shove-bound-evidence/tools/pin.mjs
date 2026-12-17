import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const [ROOT, ARM, SEAM] = process.argv.slice(2); const M = (p) => import(`${ROOT}/${p}`);
const SB = await M('frontend/modules/seedlingDemo/solverBot.js');
const BS = await M('frontend/modules/seedlingDemo/bulbShove.js');
const { restoreRequest } = await M('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('frontend/modules/seedlingDemo/atlasSource.js');
const { ANYTIME_PASSES, solveAnytime } = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
if (ARM.startsWith('share=')) BS.BULB_SHOVE.share = ARM.slice(6) === 'null' ? null : +ARM.slice(6);
if (BS.BULB_SHOVE_TRACE) BS.BULB_SHOVE_TRACE.on = true;
const c0 = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/hammer-l40-spinner-walls/chest-L39-request.json.gz`)).toString('utf8')).requests[0].request;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest({ ...c0, staging: { ...c0.staging, seam: { ...c0.staging.seam, time: +SEAM } } });
const ls = levelSourceFromAtlas(source.records);
const x = SB.withPressKillHold(false, () => SB.withPressKillHoldModelUndo(false, () => SB.withKillStanceSight(false, () => BS.withBulbShove(ARM !== 'off', () => solveAnytime({ ...tape, levelSource: ls }, { passes })))));
console.log(JSON.stringify({ arm: ARM, ok: x.ok, ticks: x.plan?.solution.length, work: x.work, budget: tape.budgetWork, pass: x.pass ?? x.plan?.pass, attempts: (x.attempts ?? x.passes ?? []).map?.((a) => ({ pass: a.pass ?? a.name, ok: a.ok, work: a.work, ticks: a.ticks ?? a.plan?.solution?.length, cut: a.cut ?? a.stop ?? null })),
  keys: Object.keys(x), trace: (BS.BULB_SHOVE_TRACE?.rows ?? []).map((a) => ({ id: a.id, seg: a.seg, units: a.units, left: a.left, share: a.share, over: a.over })) }));

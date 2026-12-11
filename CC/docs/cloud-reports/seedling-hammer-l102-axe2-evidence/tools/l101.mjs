// MEASURE-ONLY: the L101 turn-side witness's request (hammerAxeTurnSide.test fixture) with AXE_TURN_SIDE on, DOORSTEP_KEEP off/on
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const R = (process.env.ROOT ?? '/home/user/Archipelago-CC') + '/frontend/modules/seedlingDemo/';
const ROW = JSON.parse(gunzipSync(readFileSync(R + 'fixtures/hammer-l101-axe/l101-leg-request.json.gz')).toString('utf8'));
const { restoreRequest } = await import(R + '../../../scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js'); const JR = await import(R + 'jsRuntimeSolver.js');
const TS = await import(R + 'axeTurnSide.js'); const DK = await import(R + 'axeDoorstepKeep.js');
for (const on of [false, true]) {
  const { passes = JR.ANYTIME_PASSES, source, ...tape } = restoreRequest(ROW.request); const levelSource = levelSourceFromAtlas(source.records);
  DK.resetAxeDoorstepKeepCounts();
  const a = TS.withAxeTurnSide(true, () => DK.withAxeDoorstepKeep(on, () => JR.solveAnytime({ ...tape, source, levelSource }, { passes })));
  console.log(JSON.stringify({ dk: on, ok: a.ok, ticks: a.ok ? a.plan.solution.length : null, work: a.work,
    answer: a.ok ? createHash('sha1').update(JSON.stringify(a.plan.solution.map((k) => [...k]))).digest('hex').slice(0, 12) : String(a.message).slice(0, 80), kept: DK.AXE_DOORSTEP_KEEP_COUNTS.kept, cut: DK.AXE_DOORSTEP_KEEP_COUNTS.cut }));
}

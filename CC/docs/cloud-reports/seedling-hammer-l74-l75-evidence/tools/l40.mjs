// L40 chest-from-L39 request at arrival clocks, BULB_SHOVE OFF vs ON, at full defaults and at the train row's pins
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const ROOT = process.argv[2];
const clocks = process.argv[3].split(',').map(Number);
const mode = process.argv[4]; // 'defaults' | 'pinned'
const M = (p) => import(`${ROOT}/${p}`);
const { withKillStanceSight, withPressKillHold, withPressKillHoldModelUndo } = await M('frontend/modules/seedlingDemo/solverBot.js');
const { withBulbShove, BULB_SHOVE_COUNTS, resetBulbShoveCounts } = await M('frontend/modules/seedlingDemo/bulbShove.js');
const { restoreRequest } = await M('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('frontend/modules/seedlingDemo/atlasSource.js');
const { ANYTIME_PASSES, replayTape, solveAnytime } = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const c0 = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/hammer-l40-spinner-walls/chest-L39-request.json.gz`)).toString('utf8')).requests[0].request;
for (const seam of clocks) for (const on of [false, true]) {
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest({ ...c0, staging: { ...c0.staging, seam: { ...c0.staging.seam, time: seam } } });
    const levelSource = levelSourceFromAtlas(source.records);
    resetBulbShoveCounts();
    const ask = () => withBulbShove(on, () => solveAnytime({ ...tape, levelSource }, { passes }));
    const t0 = Date.now();
    const answer = mode === 'pinned'
        ? withPressKillHold(false, () => withPressKillHoldModelUndo(false, () => withKillStanceSight(false, ask)))
        : ask();
    const row = { seam, mode, shove: on, ok: answer.ok, work: answer.work, sec: (Date.now() - t0) / 1000, counts: { asked: BULB_SHOVE_COUNTS.asked, previews: BULB_SHOVE_COUNTS.previews, kept: BULB_SHOVE_COUNTS.kept, driven: BULB_SHOVE_COUNTS.driven, refusedIds: [...new Set(BULB_SHOVE_COUNTS.rows.map((r) => r.id))] } };
    if (answer.ok) {
        const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
        const h0 = run.playerHits.length;
        for (let k = 0; k < answer.plan.solution.length; k += 1) { const s = answer.plan.equipsAt?.get?.(k); if (s !== undefined) run.equipNow(s); run.advance(answer.plan.solution[k]); }
        Object.assign(row, { ticks: answer.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length, level: run.level });
    } else row.msg = String(answer.message).slice(0, 1500);
    console.log(JSON.stringify(row));
}

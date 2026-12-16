// A fixture request (requests[0]) at full defaults, BULB_SHOVE OFF vs ON, page order: 640 then a held 2560 retry.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const [ROOT, FILE, SEAMS] = process.argv.slice(2);
const M = (p) => import(`${ROOT}/${p}`);
const BS = await M('frontend/modules/seedlingDemo/bulbShove.js');
const { restoreRequest } = await M('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('frontend/modules/seedlingDemo/atlasSource.js');
const { ANYTIME_PASSES, replayTape, solveAnytime } = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const c0 = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/${FILE}`)).toString('utf8')).requests[0].request;
for (const seamS of (SEAMS ?? 'own').split(',')) for (const on of [false, true]) {
    const seam = seamS === 'own' ? c0.staging.seam.time : +seamS;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest({ ...c0, staging: { ...c0.staging, seam: { ...c0.staging.seam, time: seam } } });
    const levelSource = levelSourceFromAtlas(source.records);
    const tries = [];
    for (const B of [640, 2560]) {
        BS.resetBulbShoveCounts();
        const t0 = Date.now();
        let x;
        try { x = BS.withBulbShove(on, () => solveAnytime({ ...tape, budgetWork: B, levelSource }, { passes })); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
        const t = { B, ok: !!x.ok, work: x.work, sec: (Date.now() - t0) / 1000, previews: BS.BULB_SHOVE_COUNTS.previews, kept: BS.BULB_SHOVE_COUNTS.kept, driven: BS.BULB_SHOVE_COUNTS.driven };
        if (x.ok) {
            const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
            const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
            for (let k = 0; k < x.plan.solution.length; k += 1) { const s = x.plan.equipsAt?.get?.(k); if (s !== undefined) run.equipNow(s); run.advance(x.plan.solution[k]); }
            Object.assign(t, { ticks: x.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level });
        } else t.msg = String(x.message).slice(0, 300);
        tries.push(t);
        if (x.ok) break;
    }
    console.log(JSON.stringify({ file: FILE, seam, shove: on, tries }));
}

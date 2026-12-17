// node meas.mjs <tree> <arm off|on|share=F> <spec> [trace]
// spec: fx:<fixture path>@<seam|own>[,<seam>...]  |  ask:<asks.jsonl.gz>@<name regexp>
// Page order: 640, then a held 2560 retry. One JSON row per request and arm. Hits on a fresh replay of the plan.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const [ROOT, ARM, SPEC, TRACE] = process.argv.slice(2);
const M = (p) => import(`${ROOT}/${p}`);
const BS = await M('frontend/modules/seedlingDemo/bulbShove.js');
const { restoreRequest } = await M('scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('frontend/modules/seedlingDemo/atlasSource.js');
const { ANYTIME_PASSES, replayTape, solveAnytime } = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const on = ARM !== 'off';
if (ARM.startsWith('share=')) BS.BULB_SHOVE.share = ARM.slice(6) === 'null' ? null : Number(ARM.slice(6));
if (TRACE && BS.BULB_SHOVE_TRACE) BS.BULB_SHOVE_TRACE.on = true;

const jobs = [];
const [kind, rest] = [SPEC.slice(0, SPEC.indexOf(':')), SPEC.slice(SPEC.indexOf(':') + 1)];
const [file, sel] = rest.split('@');
if (kind === 'fx') {
    const c0 = JSON.parse(gunzipSync(readFileSync(`${ROOT}/frontend/modules/seedlingDemo/fixtures/${file}`)).toString('utf8')).requests[0].request;
    for (const s of sel.split(',')) {
        const seam = s === 'own' ? c0.staging.seam.time : +s;
        jobs.push({ name: file, seam, req: () => {
            const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest({ ...c0, staging: { ...c0.staging, seam: { ...c0.staging.seam, time: seam } } });
            return { passes, tape, levelSource: levelSourceFromAtlas(source.records) };
        } });
    }
} else if (kind === 'cut') {
    // cut:<asks.jsonl.gz>@<key>@<ds|nods>@<k0,k9,...>  — phases2.mjs's arrival: the recorded prefix cut to k ticks
    const [, key, sh, cuts] = rest.split('@');
    const rows = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
    const r = rows.find((x) => x.key.endsWith(key));
    const J = await M('frontend/modules/seedlingDemo/jsRuntimeSolver.js');
    const { levelSource } = (await M('frontend/modules/seedlingDemo/declineIdleReaskRig.js')).totemAsks(ROOT);
    for (const spec of cuts.split(',')) {
        const cut = +spec.slice(1);
        jobs.push({ name: `${key}-${sh}-${spec}`, seam: r.request.staging.seam?.time, req: () => {
            const req = JSON.parse(JSON.stringify(r.request));
            req.perTick = req.perTick.slice(0, cut);
            req.staging.seam.items.hasDarkShield = sh === 'ds';
            if (sh === 'nods' && req.staging.deliveries) req.staging.deliveries = req.staging.deliveries.filter((x) => !(x.change?.property === 'hasDarkShield'));
            let q = req; try { q = restoreRequest(q); } catch { /* restored */ }
            const { passes = ANYTIME_PASSES, ...t } = q; t.perTick = t.perTick.map((k) => new Set(k));
            const r0 = J.replayTape({ staging: t.staging, perTick: t.perTick, levelSource, scratchPersistence: t.scratchPersistence === true, equips: t.equips ?? null, capabilities: t.capabilities ?? null });
            t.live = J.liveOf(r0);
            return { passes, tape: t, levelSource, start: { level: r0.level, hits: r0.playerHits.length } };
        } });
    }
} else {
    const rows = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
    const { levelSource } = (await M('frontend/modules/seedlingDemo/declineIdleReaskRig.js')).totemAsks(ROOT);
    for (const r of rows.filter((r) => new RegExp(sel).test(r.request.name ?? ''))) {
        jobs.push({ name: `ask${r.key.slice(-4)}`, seam: r.request.staging.seam?.time, req: () => {
            let q = r.request; try { q = restoreRequest(q); } catch { /* restored */ }
            const { passes = ANYTIME_PASSES, source, ...t } = q; t.perTick = t.perTick.map((k) => new Set(k));
            return { passes, tape: t, levelSource };
        } });
    }
}
for (const j of jobs) {
    const tries = [];
    for (const B of (process.env.MEAS_BUDGETS ?? "640,2560").split(",").map(Number)) {
        const { passes, tape, levelSource, start } = j.req();
        BS.resetBulbShoveCounts();
        if (BS.BULB_SHOVE_TRACE) BS.BULB_SHOVE_TRACE.rows.length = 0;
        const t0 = Date.now();
        let x;
        try { x = BS.withBulbShove(on, () => solveAnytime({ ...tape, budgetWork: B, levelSource }, { passes })); } catch (e) { x = { ok: false, message: 'THROW ' + e.message }; }
        const C = BS.BULB_SHOVE_COUNTS;
        const t = { B, start, ok: !!x.ok, work: x.work, sec: (Date.now() - t0) / 1000, asked: C.asked, previews: C.previews, kept: C.kept, driven: C.driven, threw: C.threw ?? null, dl: C.deadline ?? null };
        if (x.ok) {
            const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null, capabilities: tape.capabilities ?? null });
            const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
            for (let k = 0; k < x.plan.solution.length; k += 1) { const s = x.plan.equipsAt?.get?.(k); if (s !== undefined) run.equipNow(s); run.advance(x.plan.solution[k]); }
            let h = 2166136261; for (const k of x.plan.solution) for (const c of [...k].sort().join('+') + '|') h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
            t.keys = x.plan.solution.map((k) => [...k].join('+')); t.equips = x.plan.equipsAt ? [...x.plan.equipsAt] : [];
            Object.assign(t, { ticks: x.plan.solution.length, hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0, level: run.level, plan: h.toString(16) });
        } else t.msg = String(x.message).replace(/\s+/g, ' ').slice(0, 400);
        if (TRACE && BS.BULB_SHOVE_TRACE) t.trace = BS.BULB_SHOVE_TRACE.rows.map((r) => ({ ...r }));
        tries.push(t);
        if (x.ok) break;
    }
    console.log(JSON.stringify({ name: j.name, seam: j.seam, arm: ARM, tries }));
}

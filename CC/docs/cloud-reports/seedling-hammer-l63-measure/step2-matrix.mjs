// Measure-only probe (slice seedling-hammer-l63-measure), step 2 — THE DISCRIMINATOR. Run from the repo root:
//   node CC/docs/cloud-reports/seedling-hammer-l63-measure/step2-matrix.mjs <base> <swap> <caps>
// <base>  s1      = S1 37:8 (re-measure-10's captured L63 held retry; the page's arrival state at 36 checks)
//         a5:<i>  = re-measure-14 A5's leg-37 request i (needs A5_REQUESTS=<path to A5.requests-37-38-39.jsonl.gz>)
// <swap>  comma list of staging fields taken from the END survey's step-184 staged boot (SURVEY_BOOT=<step-184-boot.json>,
//         written by `survey-seedling-route.mjs --through=end --only=184`): time (seam.time), rng, primary (seam.primary,
//         inventory_slots), persistence, all (every staging field); or `none`. Also `time=<n>` sets seam.time to n, `primary=<n>` the equipped primary slot
//         (seam.primary) to n, `idle=<k>` a held-room prefix of k no-input ticks at the arrival (the axe's visit clock
//         runs k updates before the solve starts: the only way the axe's phase at the crossing moves).
// <caps>  page   = the page's policy: 640, and if that attempt is CUT at its budget, the held retry at 640×4 = 2560
//                  over `passesAfter(passes, answered)` (jsRuntimeSolver `retryHeld`);
//         none   = no work cap (budgetWork 0: `passShouldStop` installs no deadline);
//         <n>    = one attempt at n work units;
//         fullfirst = `page`, but a retry after a cut FIRST pass asks the full pass first (the proposal's probe).
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { replayOnce } from '../../../../scripts/procgen/replay-seedling-solve-request.mjs';
import { passesAfter, ANYTIME_PASSES } from '../../../../frontend/modules/seedlingDemo/jsRuntimeSolver.js';
import { SOLVE_RETRY_BUDGET_FACTOR } from '../../../../frontend/modules/seedlingDemo/wasmPlayback.js';
const [baseArg, swapArg = 'none', caps = 'page'] = process.argv.slice(2);
const gz = (p) => gunzipSync(readFileSync(p)).toString().trim().split('\n').map((l) => JSON.parse(l));
let req;
if (baseArg === 's1') {
    const legs = gz(new URL('../../../../frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz', import.meta.url));
    req = legs.find((l) => l.id === 37).requests.find((r) => r.i === 8).request;
} else {
    const i = Number(baseArg.split(':')[1]);
    req = gz(process.env.A5_REQUESTS).find((l) => l.id === 37).requests.find((r) => r.i === i).request;
}
req = structuredClone(req);
req.passes = ANYTIME_PASSES.map((p) => ({ ...p })); // a fresh ask (the page's first attempt), not the captured retry's slice
const sv = swapArg === 'none' || /^(time|primary|idle)=\d+$/.test(swapArg) ? null : JSON.parse(readFileSync(process.env.SURVEY_BOOT, 'utf8'));
const st = req.staging;
for (const s of swapArg.split(',')) {
    if (s === 'none') continue;
    if (/^time=\d+$/.test(s)) { st.seam = { ...st.seam, time: Number(s.slice(5)) }; continue; }
    if (/^idle=\d+$/.test(s)) { req.perTick = Array.from({ length: Number(s.slice(5)) }, () => ({ __set: [] })); continue; }
    if (/^primary=\d+$/.test(s)) { st.seam = { ...st.seam, primary: Number(s.slice(8)) }; continue; }
    if (s === 'time') st.seam = { ...st.seam, time: sv.seam.time };
    else if (s === 'rng') st.rng = sv.rng;
    else if (s === 'primary') { st.seam = { ...st.seam, primary: sv.seam.primary, secondary: sv.seam.secondary }; delete st.inventory_slots; }
    else if (s === 'persistence') st.persistence = sv.persistence;
    else if (s === 'all') { for (const k of ['boot', 'noclip', 'noDamage', 'noHazards', 'grants', 'persistence', 'equips', 'pins', 'save', 'rng', 'seam']) st[k] = sv[k]; delete st.inventory_slots; st.despawn = []; }
    else throw new Error(`unknown swap ${s}`);
}
// A swap moves the arrival, so the page's `live` digest (what the shadow must reproduce) is re-derived from the swapped
// staging exactly as the page derives it (`liveOf` of the replayed run); on `none` it must equal the captured one.
{
    const { restoreRequest } = await import('../../../../scripts/procgen/seedlingSolveRequestCodec.js');
    const { levelSourceFromAtlas } = await import('../../../../frontend/modules/seedlingDemo/atlasSource.js');
    const { replayTape, liveOf } = await import('../../../../frontend/modules/seedlingDemo/jsRuntimeSolver.js');
    const r0 = restoreRequest(structuredClone(req));
    const live = liveOf(replayTape({ staging: r0.staging, perTick: r0.perTick, levelSource: levelSourceFromAtlas(r0.source.records),
        scratchPersistence: r0.scratchPersistence === true, equips: r0.equips ?? null, capabilities: r0.capabilities ?? null }));
    if (swapArg === 'none' && live.digest !== req.live.digest) throw new Error('re-derived live digest differs from the captured one');
    req.live = JSON.parse(JSON.stringify(live));
}
const attempts = [];
let budget = caps === 'page' || caps === 'fullfirst' ? 640 : caps === 'none' ? 0 : Number(caps);
if (!Number.isFinite(budget)) throw new Error(`unknown caps ${caps}`);
let r = await replayOnce({ ...req, budgetWork: budget });
attempts.push({ budget, ok: r.ok, kind: r.kind, work: r.work, answer: r.answer, passes: r.passes });
if ((caps === 'page' || caps === 'fullfirst') && !r.ok && r.passes.some((p) => p.limit === 'budget')) {
    const answered = r.passes.filter((p) => !p.limit).length; // a pass the cut left unanswered is re-run
    budget *= SOLVE_RETRY_BUDGET_FACTOR;
    let passes = passesAfter(req.passes, answered);
    // PROPOSAL PROBE (not built): when the cut attempt's FIRST pass was the one the budget cut, the retry asks the
    // last (fullest) pass first, then the rest — the order a `RETRY_FULL_PASS_FIRST` switch would ask in.
    if (caps === 'fullfirst' && r.passes[0]?.limit === 'budget' && passes.length > 1) passes = [passes.at(-1), ...passes.slice(0, -1)];
    r = await replayOnce({ ...req, budgetWork: budget, passes });
    attempts.push({ budget, ok: r.ok, kind: r.kind, work: r.work, answer: r.answer, passes: r.passes });
}
const full = r.passes.find((p) => p.ok) ?? null;
console.log(JSON.stringify({ base: baseArg, swap: swapArg, caps, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('SEEDLING_'))),
    verdict: r.ok ? 'SOLVED' : 'REFUSED', ticks: full?.ticks ?? null, hits: full?.modelHits?.hits ?? null, answer: r.answer, attempts,
    message: r.message ? r.message.slice(0, 260) : null }));

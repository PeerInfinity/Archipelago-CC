// MEASURE-ONLY (phase-partial-audit): every captured request of every leg in <requests.jsonl>, solved as captured
// (its own budgetWork, its own seam), with the AUDIT-TEMP instrument (`globalThis.__PPA`: each PHASE-arm own partial
// driven, with the hits its drive took) and PHASE_PARTIAL_PREFIX's instrument; ok plans replayed on a fresh run.
// node legreplay.mjs <requests.jsonl>      (SEEDLING_* env set as the solve should see it; ROOT_DIR = the tree)
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = process.env.ROOT_DIR ?? '/home/user/Archipelago-CC';
const [file] = process.argv.slice(2);
globalThis.__PPA = [];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const PP = await import(`${ROOT}/frontend/modules/seedlingDemo/phasePartialPrefix.js`);
const SP = await import(`${ROOT}/frontend/modules/seedlingDemo/phaseSeriesPartial.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const spC = () => { const c = Object.values(SP).find((v) => v && typeof v === 'object' && 'kept' in v && !('enabled' in v)); return c ? { spKept: c.kept, spDriven: c.driven } : {}; };
const spReset = Object.entries(SP).find(([k, v]) => typeof v === 'function' && /^reset/.test(k))?.[1];
for (const l of readFileSync(file, 'utf8').split('\n')) {
  if (!l.trim()) continue;
  const row = JSON.parse(l);
  for (const [k, r] of (row.requests ?? []).entries()) {
    const req = JSON.parse(JSON.stringify(r.request));
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    PP.resetPhasePartialPrefixCounts(); spReset?.(); globalThis.__PPA.length = 0;
    let a;
    try { a = solveAnytime({ ...tape, source, levelSource }, { passes }); } catch (e) { console.log(JSON.stringify({ key: row.key, k, error: String(e).slice(0, 200) })); continue; }
    const out = { key: row.key, k, budget: req.budgetWork, ok: a.ok, work: a.work, ...spC(),
      ppa: globalThis.__PPA.map(({ h0, ...x }) => x), ppAsked: PP.PHASE_PARTIAL_PREFIX_COUNTS.asked, ppRefused: PP.PHASE_PARTIAL_PREFIX_COUNTS.refused,
      ppRows: PP.PHASE_PARTIAL_PREFIX_COUNTS.rows.map((x) => ({ ...x, metIdx: x.met.tick === null ? null : x.met.tick - x.t - 1,
        inStall: x.met.tick !== null && x.met.tick - x.t - 1 >= x.at && x.met.tick - x.t - 1 < x.at + x.ticks })) };
    if (a.ok) {
      const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
      const h0 = run.playerHits.length;
      for (const [i, held] of a.plan.solution.entries()) { const s = a.plan.equipsAt?.get(i); if (s !== undefined) run.equipNow(s); run.advance(held); }
      Object.assign(out, { ticks: a.plan.solution.length, hits: run.playerHits.length - h0, level: run.level, answer: sha(JSON.stringify(a.plan.solution.map((x) => [...x]))) });
    } else out.why = String(a.message ?? '').slice(0, 160);
    console.log(JSON.stringify(out));
  }
}

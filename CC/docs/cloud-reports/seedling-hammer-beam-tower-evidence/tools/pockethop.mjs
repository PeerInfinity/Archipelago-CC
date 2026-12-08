// MEASURE-ONLY (beam tower): arrival shifted by D. A prefix (PREFIX=axe: the ON solve's kept axe partial on the planner
// corridor; none: from the arrival), then LEGS (JSON: [[[x,y],...], ...]), each walked by the solver's own walker
// (previewWalk) after a stall of s ticks at its start. DFS over s in 0..SMAX per leg (smallest first); a leg is clean
// when a FRESH run driven over everything so far takes no hit through the leg's end; the last leg must transition.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs');
const SB = await import(R + 'solverBot.js');
const D = Number(process.env.D ?? 0); const SMAX = Number(process.env.SMAX ?? 89); const GOAL = Number(process.env.GOAL ?? 102);
const LEGS = JSON.parse(process.env.LEGS).map((l) => (Array.isArray(l[0][0]) ? l : [l]).map((a) => a.map(([x, y]) => ({ x, y }))));
const { req, make } = load();
const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
let prefix = [];
if (process.env.PREFIX === 'axe') {
  const { solveAnytime, ANYTIME_PASSES } = await import(R + 'jsRuntimeSolver.js');
  const PS = await import(R + 'axePartialStall.js');
  const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
  const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
  const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[Number(process.env.REQ ?? 1)].request;
  raw.staging.seam.time += D; raw.budgetWork = 2560;
  const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw);
  PS.resetAxePartialStallCounts();
  PS.withAxePartialStall(true, () => solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes }));
  const kept = PS.AXE_PARTIAL_STALL_COUNTS.rows[0];
  const wps = JSON.parse(process.env.PLANNER).map(([x, y]) => ({ x, y }));
  const first = SB.previewWalk(make(st), wps, 1, { stall: { at: kept.at, ticks: kept.ticks } });
  prefix = first.samples.slice(0, kept.at + kept.ticks).map((s) => s.held);
}
let evals = 0; const MAXE = Number(process.env.MAXE ?? 4000);
function drive(keys) { const r = make(st); for (const k of keys) r.advance(new Set(k)); return r; }
function check(keys, from) { // first hit at/after index `from`, or transition
  const r = make(st);
  for (let i = 0; i < keys.length; i++) { const h0 = r.playerHits.length; const { transition } = r.advance(new Set(keys[i]));
    if (i >= from && r.playerHits.length > h0) return { hit: `${r.playerHits.at(-1).id}@${r.ticksCompleted}` };
    if (r.playerHits.length > h0) return { hit: 'prefix' };
    if (transition) return { transition: r.level, i }; }
  return { ok: true };
}
const firstHits = []; let deepest = -1; const legHits = [];
function dfs(k, keys) {
  if (evals > MAXE) return null;
  const base = drive(keys);
  for (let s = 0; s <= SMAX; s++) for (const [ai, alt] of LEGS[k].entries()) {
    evals += 1; if (evals > MAXE) return null;
    const w = SB.previewWalk(base, alt, 1, s ? { stall: { at: 0, ticks: s } } : {});
    const all = [...keys, ...w.samples.map((x) => x.held)];
    const c = check(all, keys.length);
    if (process.env.TRACE) console.error(`leg${k} s${s} ${JSON.stringify(c)} trunc=${w.truncated?.kind ?? '-'} end=(${w.samples.at(-1)?.x.toFixed(1)},${w.samples.at(-1)?.y.toFixed(1)})`);
    deepest = Math.max(deepest, k);
    if (c.hit) { (legHits[k] ??= {}); const id = c.hit.replace(/@\d+$/, ''); legHits[k][id] = (legHits[k][id] ?? 0) + 1; continue; }
    const last = k === LEGS.length - 1;
    if (last) { if (c.transition === GOAL) return [LEGS[k].length > 1 ? `${s}a${ai}` : s]; continue; }
    if (c.transition !== undefined) continue;
    if (w.truncated) continue;
    const rest = dfs(k + 1, all); if (rest) return [LEGS[k].length > 1 ? `${s}a${ai}` : s, ...rest];
    if (evals > MAXE) return null;
  }
  return null;
}
const pc = check(prefix, 0);
const sol = pc.hit ? null : dfs(0, prefix);
console.log(JSON.stringify({ D, ok: !!sol, stalls: sol, evals, prefix: prefix.length, prefixHit: pc.hit ?? null, deepest, legHits }));

// MEASURE-ONLY: per captured leash cut (WLLS_CUTS file), the solver's own answer for the rest from the cut (gate2's rest).
import { readFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const JR = await import(R + 'jsRuntimeSolver.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js'); const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const [cap, cutsFile] = process.argv.slice(2); const D = Number(process.env.D);
const raw = JSON.parse(readFileSync(cap, 'utf8').split('\n')[0]).requests[1].request; raw.staging.seam.time += D; raw.budgetWork = Number(process.env.BW ?? 2560);
const { passes: P0 = JR.ANYTIME_PASSES, source: SRC, live: _l, ...TAPE } = restoreRequest(raw); const LS = levelSourceFromAtlas(SRC.records);
const want = process.env.STALLS ? new Set(process.env.STALLS.split(',').map(Number)) : null;
const cuts = readFileSync(cutsFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse).filter((c) => !want || want.has(c.stall));
for (const c of cuts) {
  const perTick = c.held.map((h) => new Set(h));
  const run = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null });
  const a = JR.solveAnytime({ ...TAPE, perTick, live: JR.liveOf(run), source: SRC, levelSource: LS }, { passes: P0 });
  let v;
  if (!a.ok) v = 'R:' + (String(a.message).match(/— (hazard:\S+|\S+)/)?.[1] ?? '?');
  else { const r2 = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null }); const h0 = r2.playerHits.length;
    for (const [i, held] of a.plan.solution.entries()) { const e = a.plan.equipsAt?.get(i); if (e !== undefined) r2.equipNow(e); r2.advance(held); }
    v = r2.playerHits.length === h0 && r2.level === 104 ? 'SOLVED' : 'BAD'; }
  const recs = a.ok ? (a.plan.records ?? a.plan.trace?.records ?? []) : [];
  console.log(JSON.stringify({ stall: c.stall, cut: c.cut, v, work: a.work, ...(process.env.RECS && a.ok ? { recs: recs.map((x) => x.strategy ?? x.kind ?? Object.keys(x).join('/')).join(' '), keys: Object.keys(a.plan), dash: a.plan.dashMode, passes: a.passes, ticks: a.plan.solution.length } : {}) }));
}
if (process.env.TRACE) {
  const c = cuts[0]; const perTick = c.held.map((h) => new Set(h));
  const run = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null });
  const a = JR.solveAnytime({ ...TAPE, perTick, live: JR.liveOf(run), source: SRC, levelSource: LS }, { passes: P0 });
  const r2 = JR.replayTape({ staging: TAPE.staging, perTick, levelSource: LS, equips: null }); const out = [];
  for (const [i, held] of a.plan.solution.entries()) { if (i % 10 === 0) out.push(`${r2.ticksCompleted}:${r2.state.x.toFixed(0)},${r2.state.y.toFixed(0)}[${[...held].join('')}]`); r2.advance(held); }
  console.log(out.join(' '));
}

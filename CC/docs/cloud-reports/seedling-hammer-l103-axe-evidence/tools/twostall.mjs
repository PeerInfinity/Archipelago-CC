// MEASURE-ONLY (l103): arrival shifted by D; the ON solve's kept axe partial (at, ticks) replayed on the planner corridor,
// then a SECOND stall of 0..N-1 ticks at sample AT2 (the beam doorstep), each candidate driven on a fresh run; the first
// hit (id@tick) or OK. Answers: does any single beam stall after the axe partial clear the rest of the corridor?
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const R = ROOT + '/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs');
const SB = await import(R + 'solverBot.js');
const { solveAnytime, ANYTIME_PASSES } = await import(R + 'jsRuntimeSolver.js');
const PS = await import(R + 'axePartialStall.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const D = Number(process.env.D ?? 0); const AT2 = Number(process.env.AT2 ?? 265); const N = Number(process.env.N ?? 180);
const { req, make } = load();
const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const raw = JSON.parse(readFileSync(process.env.CAP ?? '/tmp/claude-0/s/908718170335/scratchpad/req-A.jsonl', 'utf8').split('\n')[0]).requests[1].request;
raw.staging.seam.time += D; raw.budgetWork = 2560;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw);
PS.resetAxePartialStallCounts();
const a = PS.withAxePartialStall(true, () => solveAnytime({ ...tape, source, levelSource: levelSourceFromAtlas(source.records) }, { passes }));
const kept = PS.AXE_PARTIAL_STALL_COUNTS.rows[0];
console.log('D', D, 'solve ok', a.ok, 'kept', JSON.stringify(kept));
const wps = [[136, 72], [136, 136], [104, 136], [104, 248], [200, 248], [200, 152], [312, 152], [304, 144]].map(([x, y]) => ({ x, y }));
const first = SB.previewWalk(make(st), wps, 1, { stall: { at: kept.at, ticks: kept.ticks } });
const prefix = first.samples.slice(0, kept.at + kept.ticks).map((s) => s.held);
const res = [];
for (let s = 0; s < N; s += 1) {
  const r0 = make(st); for (const k of prefix) r0.advance(new Set(k));
  const wpAt = first.samples[prefix.length - 1].wp ?? 0;
  const rest = SB.previewWalk(r0, wps.slice(wpAt), 1, s ? { stall: { at: AT2 - prefix.length, ticks: s } } : {});
  const r = make(st); let hit = null; let done = false;
  for (const k of [...prefix, ...rest.samples.map((x) => x.held)]) {
    const h0 = r.playerHits.length; const { transition } = r.advance(new Set(k));
    if (r.playerHits.length > h0) { hit = `${r.playerHits.at(-1).id}@${r.ticksCompleted}`; break; }
    if (transition) { done = r.level === 102; break; }
  }
  res.push(`${s}:${hit ? hit.replace('beamtower@', 'B').replace('spinningaxe@112,144', 'AXE').replace('flyer@', 'F') : done ? 'OK' : 'end'}`);
}
console.log(res.join(' '));
console.log('OK stalls', res.filter((x) => x.endsWith('OK')).length, 'of', N);

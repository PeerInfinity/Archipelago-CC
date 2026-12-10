// MEASURE-ONLY: per arrival phase d, the arm ARMED with its first k distinct cuts passed over (k = 0..K-1), the
// series wrapper bypassed (`nested`): which k solves at the budget, and each try's first refusal.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = process.env.ROOT; const R = ROOT + '/frontend/modules/seedlingDemo/';
const [file, ...ds] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(R + 'jsRuntimeSolver.js');
const LS = await import(R + 'wallLaneLeashStall.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const K = Number(process.env.K ?? 4); const B = Number(process.env.BW ?? 2560);
for (const d of ds.map(Number)) {
  const tries = [];
  for (let k = 0; k < K; k += 1) {
    const req = JSON.parse(JSON.stringify(row.requests[1].request)); req.budgetWork = B; req.staging.seam.time += d;
    const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
    const levelSource = levelSourceFromAtlas(source.records);
    LS.resetWallLaneLeashStallCounts();
    const a = LS.withWallLaneLeashSelect({ armed: true, skip: k, nested: true }, () => solveAnytime({ ...tape, source, levelSource }, { passes }));
    const kept = LS.WALL_LANE_LEASH_STALL_COUNTS.kept; const cut = LS.WALL_LANE_LEASH_STALL_COUNTS.rows.find((r) => r.kept);
    const t = { k, ok: a.ok, work: a.work ?? a.plan?.work, kept, cut: cut ? { stall: cut.stall, past: cut.past ?? cut.walked ?? cut.upto } : null };
    if (a.ok) {
      const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
      const h0 = run.playerHits.length;
      for (const [i, held] of a.plan.solution.entries()) { const e = a.plan.equipsAt?.get(i); if (e !== undefined) run.equipNow(e); run.advance(held); }
      Object.assign(t, { hits: run.playerHits.length - h0, level: run.level, answer: sha(JSON.stringify(a.plan.solution.map((x) => [...x]))) });
    } else {
      const m = String(a.message ?? ''); t.why = m.match(/danger at \([^)]*\) — (hazard:\S+|\S+)/)?.[1] ?? m.slice(0, 80); t.deadline = /DEADLINE|stopped at the deadline/.test(m);
    }
    tries.push(t);
    if (a.ok || kept === 0) break;
  }
  console.log(JSON.stringify({ d, tries }));
}

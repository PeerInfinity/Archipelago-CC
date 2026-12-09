// MEASURE-ONLY: deriveChaserDetour OFF vs ON on the l103 fixture's arrival run, synthetic certifies.
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { restoreRequest } = await import('/home/user/Archipelago-CC/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { replayTape } = await import(R + 'jsRuntimeSolver.js');
const SB = await import(R + 'solverBot.js');
const L = await import(R + 'detourLazyVias.js');
const row = JSON.parse(gunzipSync(readFileSync(R + 'fixtures/hammer-l103-axe/l103-leg-request.json.gz')).toString());
const { source, ...tape } = restoreRequest(row.request);
const mk = () => replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource: levelSourceFromAtlas(source.records), scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
const run = mk();
console.log('at', run.level, run.state.x, run.state.y, run.world.width, run.world.height);
const aim = JSON.parse(process.env.AIM ?? "{\"x\":312,\"y\":152}");
const certs = {
  clean: () => ({ hit: null, truncated: null, ticks: 1 }),
  prefixHit: () => ({ hit: { t: 1 }, hitWp: 0, truncated: null, ticks: 1 }),
  tailHit: (w) => ({ hit: { t: 1 }, hitWp: w.length, truncated: null, ticks: 1 }),
  // clean only for a corridor with a waypoint far from the straight line (depth): by its length
  long: (w) => { let n = 0, a = { x: run.state.x, y: run.state.y }; for (const p of w) { n += Math.hypot(p.x - a.x, p.y - a.y); a = p; } return n > 330 ? { hit: null, truncated: null, ticks: 1 } : { hit: { t: 1 }, hitWp: w.length, truncated: null, ticks: 1 }; },
};
for (const [name, cf] of Object.entries(certs)) for (const opts of [{}, { maxPreviews: 7 }]) {
  const res = [];
  for (const on of [false, true]) {
    const seq = []; L.resetDetourLazyViasCounts();
    const t0 = performance.now();
    const out = L.withDetourLazyVias(on, () => SB.deriveChaserDetour(run, { aim, planOpts: SB.solverPlanOpts(run, new Set()), certify: (w) => { seq.push(JSON.stringify(w)); return cf(w); }, ...opts }));
    res.push({ out: JSON.stringify(out), seq: JSON.stringify(seq), ms: Math.round(performance.now() - t0), counts: { ...L.DETOUR_LAZY_VIAS.counts }, o: out });
  }
  console.log(name, JSON.stringify(opts), 'same out', res[0].out === res[1].out, 'same certify seq', res[0].seq === res[1].seq, 'ms', res[0].ms, res[1].ms, JSON.stringify(res[1].counts), 'wps?', !!res[0].o.wps, res[0].o.previews, res[0].o.planned, JSON.stringify(res[0].o.bound), (res[0].o.why ?? '').slice(0, 90));
}

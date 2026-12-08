// MEASURE-ONLY (beam tower): idle the captured arrival (shifted by D) for N ticks; print the tower's fire windows
// (visit ticks) and the beam's y band in each, for tower ID.
const { load } = await import('./lib.mjs');
const D = Number(process.env.D ?? 0), N = Number(process.env.N ?? 700), ID = process.env.ID ?? 'beamtower@208,248';
const { req, make } = load();
const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
const run = make(st);
const t0 = run.ticksCompleted;
for (let i = 0; i < N; i++) run.advance(new Set());
const rows = run.beamTowerTrace.filter((r) => r.id === ID);
let w = null; const out = [];
for (const r of rows) {
  if (r.beam) { if (!w) w = { from: r.t - t0, to: r.t - t0, ylo: r.beam.y, yhi: r.beam.y + r.beam.h, g: r.gameTime }; else { w.to = r.t - t0; w.ylo = Math.min(w.ylo, r.beam.y); w.yhi = Math.max(w.yhi, r.beam.y + r.beam.h); } }
  else if (w) { out.push(w); w = null; }
}
if (w) out.push(w);
console.log(`D=${D} t0=${t0} seam=${st.seam.time} rows=${rows.length} x of beam=${JSON.stringify(rows.find(r=>r.beam)?.beam)}`);
console.log(out.map((o) => `[${o.from}-${o.to}] y ${o.ylo.toFixed(2)}..${o.yhi.toFixed(2)}`).join('  '));

// MEASURE-ONLY (beam tower): per arrival shift d, the tower's fire windows (idle trace) and, per window, the free
// centre-y in the row [YLO, YHI] once the band's WHOLE-WINDOW union is blocked (box [y-2,y+3] inclusive => [r.y-3, r.y+h+2]).
// Also the per-UPDATE free set (a stance that may move within the window), as "inst".
const { load } = await import('./lib.mjs');
const ID = process.env.ID ?? 'beamtower@208,248', N = Number(process.env.N ?? 700);
const YLO = Number(process.env.YLO ?? 242), YHI = Number(process.env.YHI ?? 253);
const [d0, d1] = (process.env.DR ?? '0,89').split(',').map(Number);
const W0 = Number(process.env.W0 ?? 0), W1 = Number(process.env.W1 ?? 700);
const { req, make } = load();
const summary = [];
for (let D = d0; D <= d1; D++) {
  const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
  const run = make(st); const t0 = run.ticksCompleted;
  for (let i = 0; i < N; i++) run.advance(new Set());
  const rows = run.beamTowerTrace.filter((r) => r.id === ID);
  const wins = []; let w = null;
  for (const r of rows) { if (r.beam) { (w ??= { from: r.t - t0, ys: [] }).ys.push(r.beam); w.to = r.t - t0; } else if (w) { wins.push(w); w = null; } }
  const cells = [];
  for (const win of wins.filter((x) => x.from >= W0 && x.from <= W1)) {
    const lo = Math.min(...win.ys.map((b) => b.y - 3)), hi = Math.max(...win.ys.map((b) => b.y + b.h + 2));
    const above = lo - YLO, below = YHI - hi; // free px above / below the union
    cells.push(`${win.from}:${above > 0 ? 'A' + above.toFixed(1) : ''}${below > 0 ? 'B' + below.toFixed(1) : ''}${above <= 0 && below <= 0 ? 'X' : ''}`);
  }
  console.log(`d=${D} ${cells.join(' ')}`);
}

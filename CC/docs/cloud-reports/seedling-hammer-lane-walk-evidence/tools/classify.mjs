// MEASURE-ONLY (lane walk): per arrival shift d, the fire windows of ID in visit ticks [W0, W1] (idle trace; the beam
// does not read the player) and, per window, whether a PER-UPDATE lane exists for the whole window: every update's
// blocked centre-y [by-3, by+h+2] leaves free centre-y on ONE side (the same side all window) inside the row's floor
// [LO, HI] (strict: the planner's 241..252; loose: the physics' no-fall 238.45..255, exclusive). Prints one line per d.
const { load } = await import('./lib.mjs');
const ID = process.env.ID ?? 'beamtower@208,248', N = Number(process.env.N ?? 700);
const [d0, d1] = (process.env.DR ?? '0,179').split(',').map(Number);
const W0 = Number(process.env.W0 ?? 280), W1 = Number(process.env.W1 ?? 480);
const BOUNDS = { strict: [241, 252, false], loose: [238.45, 255, true] };
const { req, make } = load();
for (let D = d0; D <= d1; D++) {
  const st = JSON.parse(JSON.stringify(req.staging)); st.seam.time += D;
  const run = make(st); const t0 = run.ticksCompleted;
  for (let i = 0; i < N; i++) run.advance(new Set());
  const rows = run.beamTowerTrace.filter((r) => r.id === ID);
  const wins = []; let w = null;
  for (const r of rows) { if (r.beam) { (w ??= { from: r.t - t0, ys: [] }).ys.push(r.beam); w.to = r.t - t0; } else if (w) { wins.push(w); w = null; } }
  const cells = [];
  for (const win of wins.filter((x) => x.from >= W0 && x.from <= W1)) {
    const tag = {};
    for (const [k, [LO, HI, excl]] of Object.entries(BOUNDS)) {
      // above: y in [LO, by-3) for every update  → by-3 > LO (excl: also y > LO strictly, same test)
      const above = win.ys.every((b) => b.y - 3 > LO);
      const below = win.ys.every((b) => b.y + b.h + 2 < HI);
      const aMin = Math.min(...win.ys.map((b) => b.y - 3 - LO)), bMin = Math.min(...win.ys.map((b) => HI - (b.y + b.h + 2)));
      tag[k] = above ? `A${aMin.toFixed(1)}` : below ? `B${bMin.toFixed(1)}` : 'X';
    }
    cells.push(`${win.from}:${tag.strict}/${tag.loose}`);
  }
  console.log(`d=${D} ${cells.join(' ')}`);
}

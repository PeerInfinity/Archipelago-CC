// MEASURE-ONLY (detour-cost): one unbudgeted dashless pass (like stagecount) with the uncommitted __detourCensus hook;
// per DETOUR call: room cells, reachable vias, pops, previews, legs planned, the answer's vias and their distance from
// the straight corridor, and how many root legs a LAZY via set would plan (bound <= the last popped est, + popped v2s).
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, d, B] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveFromTape, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[Number(process.env.REQ ?? 1)].request)); req.staging.seam.time += Number(d);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const pass = passes[Number(process.env.PASS ?? 0)];
const calls = [];
globalThis.__detourCensus = (c) => calls.push(c);
let n = 0; const site = {};
const budget = B ? Number(B) : Infinity;
const t0 = performance.now();
const out = solveFromTape({ ...tape, source, levelSource: levelSourceFromAtlas(source.records), dashMode: pass.dashMode, adds: pass.adds ?? null,
  fineCheckpoints: true, shouldStop: (s) => { n += 1; site[s] = (site[s] ?? 0) + 1; return n > budget; } });
const ms = performance.now() - t0;
console.log(JSON.stringify({ d: Number(d), ok: out.ok, asks: n, site, ms: Math.round(ms) }));
for (const c of calls) console.log(JSON.stringify(summarise(c)));
export function summarise(c) {
  const h = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const F = [c.from.x, c.from.y], A = [c.aim.x, c.aim.y];
  const maxEst = Math.max(...c.pops.map((p) => p.est));
  // every lattice cell but home, with its straight-line lower bound
  let lazyRoots = 0;
  for (let ty = 0; ty < c.rows; ty++) for (let tx = 0; tx < c.cols; tx++) {
    if (tx === c.home.tx && ty === c.home.ty) continue;
    const v = [tx * c.pitch + c.pitch / 2, ty * c.pitch + c.pitch / 2];
    if (h(F, v) + h(v, A) <= maxEst + 1e-6) lazyRoots += 1;
  }
  const v2 = new Set(c.pops.filter((p) => p.seq.length > 1).map((p) => p.seq.at(-1).join(',')));
  const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return h(p, [a[0] + t * dx, a[1] + t * dy]); };
  const distLine = (p) => segDist(p, F, A);
  return { ok: c.ok, cells: c.cells, vias: c.vias, pops: c.pops.length, previews: c.previews, planned: c.planned,
    viaSetMs: Math.round(c.t1 - c.t0), loopMs: Math.round(c.t2 - c.t1), maxEst: +maxEst.toFixed(1),
    straight: +h(F, A).toFixed(1), lazyRoots, popV2: v2.size,
    ans: c.ans ?? null, ansDist: c.ans ? c.ans.map((v) => Math.round(distLine(v))) : null, unasked: c.unasked ?? null,
    from: F, aim: A };
}

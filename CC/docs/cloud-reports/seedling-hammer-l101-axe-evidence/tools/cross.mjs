// MEASURE-ONLY: a waypoint-following controller in the model (the captured L101 arrival: axe, flyers), swept over a stall.
// route: [{x,y,stall?:true,tol?}] ; pass-through on intermediate waypoints (within tol on both axes), stop at the stall one.
import { load, AXE, axeCanReach, playerBoxAt } from './lib.mjs';
const { make } = load();
const TOL = Number(process.env.TOL ?? 1.0);
function keysToward(s, w, tol) {
  const k = [];
  if (w.x - s.x > tol) k.push('right'); else if (s.x - w.x > tol) k.push('left');
  if (w.y - s.y > tol) k.push('down'); else if (s.y - w.y > tol) k.push('up');
  return k;
}
export function play(route, { maxT = 900, log = false, goalLevel = 102, prefix = [] } = {}) {
  const run = make();
  const keys = [];
  for (const k of prefix) { run.advance(new Set(k)); keys.push(k); }
  let wi = 0, waited = 0, inReach = 0, firstIn = null, lastIn = null;
  while (run.ticksCompleted < maxT && run.level === 101 && wi < route.length) {
    const s = run.state; const w = route[wi];
    let k = keysToward(s, w, w.tol ?? TOL);
    if (k.length === 0) {
      if (w.stall && waited < (w.stallN ?? 0)) { waited++; k = []; }
      else { wi++; waited = 0; continue; }
    }
    if (w.hold) k = w.hold;
    const h0 = run.playerHits.length;
    run.advance(new Set(k)); keys.push(k);
    const s2 = run.state;
    const r = run.level === 101 && axeCanReach(AXE, playerBoxAt(s2.x, s2.y));
    if (r) { inReach++; firstIn ??= run.ticksCompleted; lastIn = run.ticksCompleted; }
    if (log) console.log(run.ticksCompleted, wi, k.join('+'), s2.x.toFixed(2), s2.y.toFixed(2), r ? 'R' : '', run.playerHits.length > h0 ? 'HIT ' + JSON.stringify(run.playerHits.at(-1)).slice(0, 120) : '');
    if (run.playerHits.length > h0) return { ok: false, t: run.ticksCompleted, why: 'hit ' + (run.playerHits.at(-1).source ?? '') + ':' + (run.playerHits.at(-1).id ?? '') + ` @(${s2.x.toFixed(1)},${s2.y.toFixed(1)})`, inReach, firstIn, lastIn, keys };
  }
  return { ok: run.level === goalLevel && run.playerHits.length === 0, level: run.level, t: run.ticksCompleted, hits: run.playerHits.length, inReach, firstIn, lastIn, keys, end: [run.state.x, run.state.y] };
}
if (process.argv[1]?.endsWith('cross.mjs')) {
  const route = JSON.parse(process.argv[2]);
  const n = Number(process.env.NSTALL ?? 72);
  const stalls = process.env.STALL ? [Number(process.env.STALL)] : [...Array(n).keys()];
  const res = [];
  for (const st of stalls) {
    const r = play(route.map((w) => (w.stall ? { ...w, stallN: st } : w)), { log: !!process.env.LOG });
    res.push(`${st}:${r.ok ? 'OK' : (r.why ?? 'L' + r.level).replace(/ @.*/, '').replace('hit ', '')}@${r.t}`);
    if (process.env.STALL) console.log(JSON.stringify({ ...r, keys: r.keys.length }));
  }
  console.log(res.join(' '));
}

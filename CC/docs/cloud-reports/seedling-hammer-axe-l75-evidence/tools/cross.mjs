// MEASURE-ONLY: a waypoint-following controller in the model (real L75: axe, chains, runners), swept over a doorstep stall.
import { load, AXE } from './walk.mjs';
const R = '/home/user/Archipelago-CC/';
const { axeCanReach } = await import(R + 'frontend/modules/seedlingDemo/spinningAxe.js');
const { playerBoxAt } = await import(R + 'frontend/modules/seedlingDemo/playerPhysicsV2.js');
const { make } = load();
const tol = Number(process.env.TOL ?? 1.0);
function keysToward(s, w) {
  const k = [];
  if (w.x - s.x > tol) k.push('right'); else if (s.x - w.x > tol) k.push('left');
  if (w.y - s.y > tol) k.push('down'); else if (s.y - w.y > tol) k.push('up');
  return k;
}
// route: list of {x,y, stall?:true} ; the stall waypoint waits `stall` ticks on arrival
export async function play(route, stall, { maxT = 600, log = false, extra = null } = {}) {
  const run = make();
  const pre = process.env.PREFIX ? JSON.parse((await import('node:fs')).readFileSync(process.env.PREFIX, 'utf8')) : [];
  const keys = [];
  for (const k of pre) { run.advance(new Set(k)); keys.push(k); }
  if (run.playerHits.length) return { ok: false, t: run.ticksCompleted, why: 'prefix hit', keys };
  let wi = 0, waited = 0; let inReach = 0, firstIn = null;
  while (run.ticksCompleted < maxT && run.level === 75 && wi < route.length) {
    const s = run.state; const w = route[wi];
    let k = keysToward(s, w);
    if (k.length === 0) {
      const need = w.stallN ?? stall;
      if (w.stall && waited < need) { waited++; k = []; }
      else { wi++; waited = 0; continue; }
    }
    if (extra) k = extra(run.ticksCompleted, k);
    const h0 = run.playerHits.length;
    run.advance(new Set(k)); keys.push(k);
    const s2 = run.state;
    if (axeCanReach(AXE, playerBoxAt(s2.x, s2.y))) { inReach++; firstIn ??= run.ticksCompleted; }
    if (log) console.log(run.ticksCompleted, k.join('+'), s2.x.toFixed(2), s2.y.toFixed(2), run.playerHits.length > h0 ? 'HIT ' + run.playerHits.at(-1).source : '');
    if (run.playerHits.length > h0 && !process.env.KEEPGOING) return { ok: false, t: run.ticksCompleted, why: 'hit ' + run.playerHits.at(-1).source + ` @(${s2.x.toFixed(1)},${s2.y.toFixed(1)})`, inReach, firstIn, keys };
  }
  return { ok: run.level === 71 && run.playerHits.length === 0, level: run.level, t: run.ticksCompleted, hits: run.playerHits.length, inReach, firstIn, keys, end: [run.state.x, run.state.y] };
}
if (process.argv[1]?.endsWith('cross.mjs')) {
  const route = JSON.parse(process.argv[2]);
  const stalls = process.env.STALL ? [Number(process.env.STALL)] : [...Array(Number(process.env.NSTALL ?? 60)).keys()];
  for (const st of stalls) {
    const r = await play(route, st, { log: !!process.env.LOG });
    console.log('STALL', st, JSON.stringify({ ...r, keys: r.keys.length }));
  }
}

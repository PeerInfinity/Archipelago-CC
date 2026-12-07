// MEASURE-ONLY: the solver's own walker (previewWalk, full stop at every waypoint unless STEER=pass) over a corridor,
// a stall sweep at sample AT; each candidate driven on a fresh run (the run's own hits are the verdict).
import { load, AXE, axeCanReach, playerBoxAt } from './lib.mjs';
const SB = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/solverBot.js');
const { passThroughSteer } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/axeHubHug.js');
const { waypointReached } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js');
const { make } = load();
const wps = JSON.parse(process.argv[2]).map(([x, y]) => ({ x, y }));
const tol = Number(process.env.TOL ?? 1);
const at = Number(process.env.AT ?? 100);
const steer = process.env.STEER === 'pass' ? passThroughSteer(tol, (st, wp) => waypointReached(st, wp, tol, false)) : null;
const out = [];
const N = Number(process.env.NSTALL ?? 72);
for (let s = 0; s < N; s++) {
  const run = make();
  const w = SB.previewWalk(run, wps, tol, { ...(s ? { stall: { at, ticks: s } } : {}), ...(steer ? { steer } : {}) });
  const inr = w.samples.filter((x) => axeCanReach({ ...AXE }, playerBoxAt(x.x, x.y))).length;
  const r2 = make();
  let hit = null; let lvl = Number(process.env.LVL ?? 101);
  for (const sm of w.samples) { const h0 = r2.playerHits.length; const { transition } = r2.advance(new Set(sm.held)); if (r2.playerHits.length > h0) { hit = `${r2.playerHits.at(-1).id}@${r2.ticksCompleted}`; break; } if (transition) { lvl = r2.level; break; } }
  out.push(`${s}:${hit ? hit.replace('spinningaxe@80,224', 'axe').replace('flyer@120,240', 'FLY') : (r2.level !== Number(process.env.LVL ?? 101) ? 'OK' : 'end' + w.samples.length + (w.truncated ? w.truncated.kind : ''))}/${inr}`);
}
console.log(out.join(' '));

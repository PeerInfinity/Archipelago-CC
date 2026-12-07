// MEASURE-ONLY: the bent-via search (deriveChaserDetour) from the captured arrival, its candidates logged in ask order.
// planOpts {} (an approximation of the walk's solverPlanOpts); certify answers "hit" so every candidate is asked.
import { load } from './lib.mjs';
const SB = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/solverBot.js');
const { make } = load();
const run = make();
const asked = [];
const maxPlanned = Number(process.env.MAXPLANNED ?? 500);
const r = SB.deriveChaserDetour(run, { aim: { x: 56, y: 104 }, allowTeleporter: 1, planOpts: {}, maxPlanned, maxPreviews: Number(process.env.MAXPREV ?? 60),
  certify: (wps) => { asked.push(wps.map((w) => `${w.x},${w.y}`).join(' ')); return { hit: { sources: [] }, hitWp: 0, truncated: null, ticks: 0 }; } });
console.log('planned', r.planned, 'previews', r.previews, 'why', r.why);
const south = (s) => / 72,248| 88,248/.test(' ' + s);
asked.forEach((a, i) => { if (i < 12 || south(a)) console.log(i, south(a) ? 'TURN-SIDE' : '', a); });
console.log('first turn-side at', asked.findIndex(south), 'of', asked.length);

// MEASURE-ONLY: the solver's own walker (`previewWalk`, a full stop at every waypoint) vs a pass-through controller,
// over the same corridors from the 40:2 walk's state at t62 (the AXE arm's ask): ticks in the axe's reach.
import { readFileSync } from 'node:fs';
import { load, AXE } from './walk.mjs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { previewWalk } = await import(R + 'solverBot.js');
const { axeCanReach } = await import(R + 'spinningAxe.js');
const { playerBoxAt } = await import(R + 'playerPhysicsV2.js');
const { make } = load();
const pre = JSON.parse(readFileSync('/tmp/claude-0/s/558417204513/scratchpad/pre62.json', 'utf8'));
const C = {
  planner: [[56,136],[104,136],[104,168],[72,168],[72,184],[56,184],[56,216],[72,216],[72,232]],
  hugInterior: [[56,136],[100,140],[100,164],[76,164],[72,184],[56,184],[56,216],[72,216],[72,232]],
  hugAll: [[62,139],[100,140],[100,164],[76,164],[79,170],[56,184],[56,216],[72,216],[72,232]],
};
for (const [name, c] of Object.entries(C)) {
  const run = make(); for (const k of pre) run.advance(new Set(k));
  const wps = c.map(([x, y]) => ({ x, y }));
  const w = previewWalk(run, wps, 1.0, {});
  const inr = w.samples.map((s) => axeCanReach(AXE, playerBoxAt(s.x, s.y)));
  const first = inr.indexOf(true), last = inr.lastIndexOf(true);
  const stops = w.samples.filter((s, i) => i > first && i < last && s.vx === 0 && s.vy === 0).length;
  console.log(name.padEnd(12), 'walk', w.samples.length, 't, in reach', inr.filter(Boolean).length, `(samples ${first}..${last}), stationary samples in reach`, stops);
}

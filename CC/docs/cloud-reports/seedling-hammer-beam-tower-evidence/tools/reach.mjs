// MEASURE-ONLY (l103): along the planner's corridor (the solver's own walker, no stall), which samples each hazard can
import { axeCanReach, playerBoxAt } from './lib.mjs';
// reach: the axe (axeCanReach) and each beam tower (dangerMap.phaseHazardCanReach, every side it turns to).
import { load } from './lib.mjs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const SB = await import(R + 'solverBot.js');
const { phaseHazardCanReach } = await import(R + 'dangerMap.js');
const { make } = load();
const wps = JSON.parse(process.argv[2]).map(([x, y]) => ({ x, y }));
const run = make();
const w = SB.previewWalk(run, wps, 1, {});
const hz = run.world.combat.hazards;
const axes = hz.filter((h) => h.tag === 'spinningaxe'); const towers = hz.filter((h) => h.tag === 'beamtower');
let prev = ''; const spans = [];
w.samples.forEach((sm, i) => {
  const box = playerBoxAt(sm.x, sm.y);
  const tags = [...axes.filter((a) => axeCanReach({ cx: a.cx, cy: a.cy }, box)).map(() => 'AXE'),
    ...towers.filter((t) => phaseHazardCanReach(t, box, run.world.world)).map((t) => `beam@${t.x},${t.y}`)].join('+') || '-';
  if (tags !== prev) { spans.push(`${i}(${sm.x.toFixed(0)},${sm.y.toFixed(0)}):${tags}`); prev = tags; }
});
console.log(spans.join('  '));

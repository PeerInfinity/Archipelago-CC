const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs'); const SB = await import(R + 'solverBot.js');
const { make } = load(); const run = make();
const { plannerObstacleAt } = await import(R + 'botDriverV2.js').catch(() => ({}));
const f = SB.plannerObstacleAt ?? plannerObstacleAt;
const opts = SB.solverPlanOpts ? SB.solverPlanOpts(run, new Set(), {}) : {};
for (const x of [104, 120, 136, 150, 168, 190, 200]) { const ok = []; for (let y = 236; y <= 270; y += 0.5) if (f(run.world, x, y, null, opts) === null) ok.push(y); console.log(x, ok.length ? `${ok[0]}..${ok.at(-1)} (${ok.length})` : 'none', ok.join(',').slice(0,300)); }

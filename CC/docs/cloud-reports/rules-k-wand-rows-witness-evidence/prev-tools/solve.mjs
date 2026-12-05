// Production solver (jsRuntimeSolver.solveFromTape, main's defaults) from a staged boot with given holdings to a door;
// writes a staged tape (fresh-page slot array) if it answers. The solver refuses a wand shot on a chaser, so a plan it
// returns crosses the LavaRunners WITHOUT hitting them (avoidance only).
//   node solve.mjs --hold=wandonly --boot=75,64,16 (--exit=64,224 | --collect=48,32) --name=<n> --out=<dir> [--cap=N]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const { settleSolve, solveFromTape, replayTape, liveOf } = await M('jsRuntimeSolver.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const { stagingFor } = await import('./wl.mjs');
const SETS = l25Sets(R);
const [lv, bx, by] = arg('boot').split(',').map(Number);
const goal = arg('collect') ? { kind: 'collect-placement', placement: Object.fromEntries(arg('collect').split(',').map((v, i) => [i ? 'y' : 'x', +v])) }
    : (() => { const [ex, ey] = arg('exit').split(',').map(Number); return { kind: 'reach-exit', exit: { x: ex, y: ey } }; })();
const staging = { ...stagingFor({ hold: arg('hold'), boot: { level: lv, x: bx, y: by } }), equips: [] };
const levelSource = SETS.deliveredSource;
const live = liveOf(replayTape({ staging, perTick: [], levelSource }));
let work = 0; const cap = Number(arg('cap') ?? 0);
const t0 = Date.now();
const answer = settleSolve(() => solveFromTape({ staging, perTick: [], live, levelSource, solverGoal: goal,
    shouldStop: cap ? () => { work += 1; return work > cap; } : null }));
console.log(JSON.stringify({ ok: answer.ok, ms: Date.now() - t0, message: answer.ok ? null : String(answer.message ?? answer.error ?? '').slice(0, 800),
    ticks: answer.plan?.solution?.length ?? null, equipsAt: answer.plan?.equipsAt ?? null, last: answer.plan?.expected?.at(-1) ?? null }));
if (answer.ok && arg('out')) {
    const equips = (answer.plan.equipsAt ?? []).map(([t, slot]) => ({ t, slot }));
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: answer.plan.solution.map((k) => new Set(k)), name: arg('name') });
    writeFileSync(join(arg('out'), `${arg('name')}.tape.json`), JSON.stringify(tape));
}

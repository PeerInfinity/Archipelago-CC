// MEASURE-ONLY: the solver walks the top of L75 to a stand-in exit (a teleporter added at TX,TY); its keys are the prefix.
import { readFileSync, writeFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/';
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const { solveAnytime, ANYTIME_PASSES } = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const row = readFileSync(S0(), 'utf8').split('\n').filter(Boolean).map(JSON.parse).find((r) => r.id === 40);
function S0() { return '/tmp/claude-0/s/558417204513/scratchpad/cap/A1-40.jsonl'; }
const req = restoreRequest(row.requests[2].request);
const [tx, ty] = (process.env.T ?? '48,112').split(',').map(Number);
const recs = new Map(req.source.records);
const l75 = recs.get(75);
recs.set(75, { ...l75, entities: [...l75.entities, { type: 'teleporter', x: tx, y: ty, attrs: { to: '71', playerx: '96', playery: '16', show: '0', tag: '-1', invert: '0' } }] });
const { passes = ANYTIME_PASSES, source, ...tape } = req;
const src2 = { ...source, records: recs };
const ans = solveAnytime({ ...tape, solverGoal: { kind: 'reach-exit', exit: { x: tx, y: ty } }, budgetWork: Number(process.env.B ?? 10240), source: src2, levelSource: levelSourceFromAtlas(recs) }, { passes });
console.log('ok', ans.ok, ans.kind, ans.work, ans.ok ? ans.plan.solution.length : String(ans.message).slice(0, 600));
if (ans.ok) writeFileSync(process.env.OUT ?? '/tmp/claude-0/s/558417204513/scratchpad/top.json', JSON.stringify(ans.plan.solution.map((k) => [...k])));

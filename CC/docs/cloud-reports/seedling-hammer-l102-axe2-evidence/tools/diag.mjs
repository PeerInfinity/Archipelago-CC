// MEASURE-ONLY: one phase at one budget, OFF's ladder (the arm's switches as the env gives), the full refusal + axe counts
import { readFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const [file, d] = process.argv.slice(2);
const row = JSON.parse(readFileSync(file, 'utf8').split('\n')[0]);
const { levelSourceFromAtlas } = await M('atlasSource.js');
const JR = await M('jsRuntimeSolver.js');
const PS = await M('axePartialStall.js'); const TS = await M('axeTurnSide.js');
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[1].request));
req.budgetWork = Number(process.env.BW ?? 2560); req.staging.seam.time += Number(d);
const { passes = JR.ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const levelSource = levelSourceFromAtlas(source.records);
let last = null; globalThis.__AXEDBG = process.env.AXEDBG ? [] : undefined; globalThis.__DBG = (o) => { last = o; };
PS.resetAxePartialStallCounts(); TS.resetAxeTurnSideCounts();
const a = JR.solveAnytime({ ...tape, source, levelSource }, { passes });
console.log(JSON.stringify({ d: Number(d), ok: a.ok, work: a.work, pass: a.pass, rows: a.rows ?? a.passes,
  partial: { ...PS.AXE_PARTIAL_STALL_COUNTS }, turn: { ...TS.AXE_TURN_SIDE_COUNTS } }));
if (!a.ok) console.log(a.message);
if (process.env.DUMP && last) { (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify(last)); }
if (process.env.AXEDBG) (await import('node:fs')).writeFileSync(process.env.AXEDBG, globalThis.__AXEDBG.map((r) => JSON.stringify(r)).join(String.fromCharCode(10)));

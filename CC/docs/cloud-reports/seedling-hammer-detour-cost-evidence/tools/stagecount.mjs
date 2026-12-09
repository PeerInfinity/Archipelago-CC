// MEASURE-ONLY (l104-cost): one shifted solve of pass 0 (dashless), fine checkpoints, a shouldStop that only COUNTS
// (budget B trips like the page if given). Each ask is attributed: site + the innermost "stage" function on the stack.
import { readFileSync } from 'node:fs';
const ROOT = '/home/user/Archipelago-CC';
const [file, d, B] = process.argv.slice(2);
const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveFromTape, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const req = JSON.parse(JSON.stringify(row.requests[Number(process.env.REQ ?? 1)].request)); req.staging.seam.time += Number(d);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req);
const pass = passes[0];
Error.stackTraceLimit = 400;
const FRAMES = (process.env.FRAMES ?? '').split(',').filter(Boolean);
const bySite = {}; const byStack = {}; let n = 0; const seq = [];
const budget = B ? Number(B) : Infinity;
const out = solveFromTape({ ...tape, source, levelSource: levelSourceFromAtlas(source.records), dashMode: pass.dashMode, adds: pass.adds ?? null,
  fineCheckpoints: true,
  shouldStop: (site) => {
    n += 1; bySite[site] = (bySite[site] ?? 0) + 1;
    const st = new Error().stack.split('\n').slice(2).map((l) => l.trim().match(/^at (?:new )?([\w$.<>]+)/)?.[1]).filter(Boolean);
    // outermost-first chain of "interesting" names
    const chain = st.reverse().filter((f) => !/^(Array|Object|Map|Set|Function|withPhase|with[A-Z]|settle|run|eval|ModuleJob|async)/.test(f));
    const key = `${site} <- ${chain.slice(-Number(process.env.DEPTH ?? 6)).join('>')}`;
    byStack[key] = (byStack[key] ?? 0) + 1;
    if (seq.at(-1)?.[0] === site) seq.at(-1)[1] += 1; else seq.push([site, 1]);
    return n > budget;
  } });
console.log(JSON.stringify({ d: Number(d), ok: out.ok, asks: n, bySite, why: out.ok ? null : String(out.message ?? '').slice(0, 160) }));
for (const [k, v] of Object.entries(byStack).sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOP ?? 25))) console.log(String(v).padStart(6), k);
if (process.env.SEQ) console.log('seq', seq.map(([s, k]) => `${s}x${k}`).join(' '));

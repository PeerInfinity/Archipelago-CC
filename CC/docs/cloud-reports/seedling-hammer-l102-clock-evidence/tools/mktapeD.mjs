// MEASURE-ONLY (beam tower; l103-axe's mktapeD generalised): the solve of request REQ of CAP at an arrival shifted by D
// (staging.seam.time + D), under the env as given → a staged tape (+20 idle ticks) in OUTDIR. node mktapeD.mjs <name>
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC'; const R = ROOT + '/frontend/modules/seedlingDemo/';
const { buildStagedTape } = await import(R + 'botDriverV1.js');
const { replayTape, solveAnytime, ANYTIME_PASSES } = await import(R + 'jsRuntimeSolver.js');
const { parseTape, gameVisibleTape } = await import(R + 'tapeFormat.js');
const { levelSourceFromAtlas } = await import(R + 'atlasSource.js');
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const D = Number(process.env.D); const name = process.argv[2];
const raw = JSON.parse(readFileSync(process.env.CAP, 'utf8').split('\n')[0]).requests[Number(process.env.REQ ?? 1)].request;
raw.staging.seam.time += D; if (process.env.BW) raw.budgetWork = Number(process.env.BW);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(raw);
const levelSource = levelSourceFromAtlas(source.records);
const a = solveAnytime({ ...tape, source, levelSource }, { passes });
if (!a.ok) throw new Error('not solved: ' + String(a.message).slice(0, 200));
const perTick = [...a.plan.solution.map((k) => new Set(k)), ...Array.from({ length: 20 }, () => new Set())];
const run = replayTape({ staging: tape.staging, perTick, levelSource });
console.log('D', D, 'seam.time', tape.staging.seam.time, 'plan', a.plan.solution.length, 'work', a.work, 'replay level', run.level, 'hits', run.playerHits.length);
const t = buildStagedTape({ staging: tape.staging, perTick, name });
parseTape(JSON.stringify(t)); gameVisibleTape(t);
writeFileSync(`${process.env.OUTDIR}/${name}.tape.json`, JSON.stringify(t, null, 1) + '\n');

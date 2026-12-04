// solve one captured request with solveAnytime (its own budgets) under the env, dump the keys + equips + the model's hits.
import { readFileSync, writeFileSync } from 'node:fs';
const R='/home/user/Archipelago-CC/';
const { restoreRequest } = await import(R+'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R+'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R+'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const P = await import(R+'frontend/modules/seedlingDemo/phasePartialPrefix.js');
const [file, id, i, out] = process.argv.slice(2);
const leg = readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).find(l=>l.id===Number(id));
const { passes, source, ...tape } = restoreRequest(leg.requests.find(r=>r.i===Number(i)).request);
const levelSource = levelSourceFromAtlas(source.records);
const a = J.solveAnytime({ ...tape, source, levelSource }, { passes });
console.log('ok', a.ok, 'pass', a.plan?.pass, 'ticks', a.plan?.solution?.length, 'modelHits', JSON.stringify(a.plan?.modelHits ?? null), 'work', a.work, 'verbs', JSON.stringify(a.plan?.verbs ?? null));
console.log('PPP counts', JSON.stringify(P.PHASE_PARTIAL_PREFIX_COUNTS));
if (!a.ok) { console.log('MSG', String(a.message).slice(0, 400)); process.exit(0); }
const keys = [...tape.perTick, ...a.plan.solution].map((s) => [...s]);
const pre = tape.perTick.length;
const equips = [...(a.plan.equipsAt ?? [])].map(([t, s]) => [t + pre + 1, s]);
// the model replay: hits and the level at the end
const run = J.replayTape({ staging: tape.staging, perTick: [...tape.perTick, ...a.plan.solution], levelSource, scratchPersistence: true,
  equips: new Map([...(tape.equips ?? new Map()), ...equips]) });
console.log('replay hits', JSON.stringify((run.ledger('playerHits') ?? []).map((h) => `${h.source}:${h.id}@${h.t}`)), 'deaths', (run.ledger('playerDeaths') ?? []).length, 'end', JSON.stringify(J.liveOf(run).row));
writeFileSync(out, JSON.stringify({ keys, equips }));

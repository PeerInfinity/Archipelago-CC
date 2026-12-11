// Row diff of a drained game run against the model (row 0 = boot). Usage: node wcmp.mjs <chain.json> <drain.json>
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const R = '/home/user/Archipelago-CC/';
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const legsIn = gunzipSync(readFileSync(R + 'frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz')).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const { source, ...tape0 } = restoreRequest(legsIn.find((l) => l.id === 37).requests.find((r) => r.i === 8).request);
const levelSource = levelSourceFromAtlas(source.records);
const chain = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { obs, status, rises } = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const run = J.replayTape({ staging: tape0.staging, perTick: [], levelSource, scratchPersistence: true });
const eq = new Map(chain.equips); const rows = [[run.level, run.state.x, run.state.y]];
chain.perTick.forEach((h, i) => { const s = eq.get(i); if (s !== undefined) run.equipNow(s); run.advance(new Set(h)); rows.push([run.level, run.state.x, run.state.y]); });
let first = -1; const levels = [];
for (let i = 0; i < Math.min(obs.length, rows.length); i++) { const o = obs[i], m = rows[i]; if (!levels.includes(o.level)) levels.push(o.level);
  if (o.level !== m[0] || Math.abs(o.x - m[1]) > 1e-9 || Math.abs(o.y - m[2]) > 1e-9) { first = i; break; } }
console.log('rows game', obs.length, 'model', rows.length, 'levels', JSON.stringify(levels), 'first differing row', first);
if (first >= 0) for (let i = Math.max(0, first - 1); i < Math.min(obs.length, first + 3); i++) console.log(' ', i, JSON.stringify(obs[i]), JSON.stringify(rows[i]));
console.log('game end', JSON.stringify(obs.at(-1)), 'model end', JSON.stringify(rows.at(-1)), 'game hits', status.hits, 'rises', JSON.stringify(rises ?? null), 'model hits', run.ledger('playerHits').map((h) => `${h.source}:${h.id}@t${h.t}`));

// the model's Game.time on the first L75 tick of a chain tape (prefix + L74 plan), minus the 22 a staged boot adds before tick 1
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const [,, ROOT, ASKS, L74, ask, spec, shield] = process.argv;
const M = (p) => import(`${ROOT}/frontend/modules/seedlingDemo/${p}`);
const J = await M('jsRuntimeSolver.js'); const { levelSource } = (await M('declineIdleReaskRig.js')).totemAsks(ROOT);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const r = gunzipSync(readFileSync(ASKS)).toString().trim().split('\n').map(JSON.parse).find((x) => x.key.endsWith(ask));
const s74 = readFileSync(L74, 'utf8').trim().split('\n').map(JSON.parse).find((x) => x.spec === spec && x.ok);
const req = JSON.parse(JSON.stringify(r.request)); if (s74.cut !== null) req.perTick = req.perTick.slice(0, s74.cut); req.staging.seam.items.hasDarkShield = shield === 'ds';
const q = restoreRequest(req); const run = J.replayTape({ staging: q.staging, perTick: [], levelSource, scratchPersistence: true });
const pt = [...q.perTick.map((k) => new Set(k)), ...s74.keys.map((k) => new Set(k ? k.split('+') : []))];
for (const h of pt) { run.advance(h); if (run.level === 75) break; }
console.log(run.gameTime - 22);

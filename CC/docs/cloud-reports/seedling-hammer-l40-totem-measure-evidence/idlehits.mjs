// Does standing still take a hit? For the B (re-arrival) and C (continuation) states: the tick of the first model hit
// / death while the player stands still from the ask moment, up to 90 idle ticks.
import { readFileSync } from 'node:fs';
const [root, inputs] = process.argv.slice(2);
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const d = JSON.parse(readFileSync(inputs, 'utf8'));
const levelSource = F.l25Sets(root).deliveredSource;
const restore = (r) => ({ ...r, perTick: (r.perTick ?? []).map((h) => new Set(h)), equips: Array.isArray(r.equips) ? new Map(r.equips) : r.equips });
const r50 = restore(d.asks['50'].request), r51 = restore(d.asks['51'].request);
for (const [name, r, pre] of [['B (re-arrival, k from boot)', r51, []], ['C (continuation, k from flag 7)', r50, r50.perTick.slice(0, r50.perTick.length - 5)]]) {
  const run = S.replayTape({ staging: r.staging, perTick: pre, levelSource, scratchPersistence: r.scratchPersistence, equips: r.equips ?? null, capabilities: r.capabilities });
  const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
  let first = null;
  for (let k = 1; k <= 90; k += 1) { run.advance(new Set()); if (first === null && (run.playerHits.length > h0 || run.playerDeaths.length > d0)) first = { k, hit: run.playerHits.at(-1) ?? null }; }
  console.log(`${name}: standing still from k=0, first hit/death at idle tick ${first ? first.k : 'none within 90'} ${first ? JSON.stringify(first.hit) : ''}`);
}

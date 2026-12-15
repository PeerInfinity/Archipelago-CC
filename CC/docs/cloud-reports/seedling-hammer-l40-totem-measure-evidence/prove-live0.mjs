// Asks 49/51/52 are arrival asks (perTick 0): a fresh run of their staging must equal their recorded live digest.
import { readFileSync } from 'node:fs';
const [root, inputs] = process.argv.slice(2);
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const d = JSON.parse(readFileSync(inputs, 'utf8'));
const levelSource = F.l25Sets(root).deliveredSource;
for (const k of ['49', '51', '52']) {
  const r = d.asks[k].request;
  const run = S.replayTape({ staging: r.staging, perTick: [], levelSource, scratchPersistence: r.scratchPersistence, equips: null, capabilities: r.capabilities });
  const got = S.runDigest(run);
  console.log(`${got === d.asks[k].live.digest ? 'MATCH' : 'DIFF '} ask ${k}: fresh staging run vs live.digest (seam.time ${r.staging.seam.time}, boot ${JSON.stringify(r.staging.boot)})`);
}

import { readFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { atlasLevelSource } = await import(R + 'levelSource.js');
const { parseTape } = await import(R + 'tapeFormat.js');
const { solveStaging, stagingFromTape } = await import(R + 'tapeRunner.js');
const { replayTape } = await import(R + 'jsRuntimeSolver.js');
const { withContactFidelity } = await import(R + 'contactFidelity.js');
for (const file of process.argv.slice(2)) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const staging = solveStaging(stagingFromTape(parseTape(raw)));
  const keys = Array.from({ length: raw.tick_count }, () => new Set());
  for (const i of raw.inputs) for (let t = i.from; t < i.to; t += 1) keys[t].add(i.key);
  const equips = new Map(raw.equips.map((e) => [e.t, e.slot]));
  const o = withContactFidelity({ wandShotChaserHit: true }, () => {
    const run = replayTape({ staging, perTick: keys, levelSource: atlasLevelSource(), equips: null, scratchPersistence: true });
    return { level: run.level, x: run.state.x, y: run.state.y, hits: run.ledger('playerHits').length, deaths: run.ledger('playerDeaths').length,
      wch: (run.wandChaserHits ?? []).map((w) => ({ t: w.t, id: w.id, landed: w.landed })), equipsFired: run.ledger('equipsFired'), weapon: run.progress('primaryWeapon') };
  });
  console.log(file.split('/').at(-1), JSON.stringify(o));
}

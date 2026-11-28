// MEASUREMENT-ONLY: the tb-hitless-pit / tb-hitless-door stagings at a given seed, OFF vs grid ON (via solveSegment, the unit-row path).
const ROOT = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo';
const { readFileSync } = await import('node:fs');
const { atlasLevelSource } = await import(`${ROOT}/levelSource.js`);
const { parseTape } = await import(`${ROOT}/tapeFormat.js`);
const { createRunForStaging, stagingFromTape } = await import(`${ROOT}/tapeRunner.js`);
const { withContactFidelity } = await import(`${ROOT}/contactFidelity.js`);
const { solveSegment } = await import(`${ROOT}/solverBot.js`);
const { withTentacleHitlessGrid } = await import(`${ROOT}/tentacleHitlessGrid.js`);
const SRC = atlasLevelSource();
const goals = [{ kind: 'clear-tag', tag: { level: 57, tag: 0 }, at: { x: 80, y: 48 }, obstacle: 'tentaclebeast@80,48' }, { kind: 'reach-exit', exit: { x: 96, y: 64 } }];
const [name, ...seeds] = process.argv.slice(2);
const w = JSON.parse(readFileSync(`${ROOT}/fixtures/tentaclebeast-witness/${name}.json`, 'utf8'));
for (const seed of seeds.map(Number)) for (const on of [false, true]) {
  const t0 = Date.now();
  const out = withTentacleHitlessGrid(on, () => withContactFidelity({ tentacleBeastFight: true, tentacleHitlessFirst: true }, () => {
    const staging = stagingFromTape(parseTape(JSON.stringify({ ...w.tape, rng: { ...w.tape.rng, seed }, inputs: [], tick_count: 0 })));
    const run = createRunForStaging(staging, SRC);
    try {
      const o = solveSegment({ run, goals, name: `pit-s${seed}`, boot: staging.boot, forkRun: () => createRunForStaging(staging, SRC) });
      const rec = o.records.find((r) => r.verb === 'tentaclebeast');
      return { ticks: o.perTick.length, hits: (run.ledger('playerHits') ?? []).map((h) => `${h.t}:${h.source}`), level: run.level, choice: rec.choice, tried: rec.tried.map((t) => t.hits) };
    } catch (e) { return { refused: String(e.message).slice(0, 160) }; }
  }));
  console.log(JSON.stringify({ name, seed, grid: on, ms: Date.now() - t0, ...out }));
}

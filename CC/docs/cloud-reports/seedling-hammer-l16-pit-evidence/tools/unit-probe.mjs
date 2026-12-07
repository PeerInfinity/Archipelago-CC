const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { atlasLevelSource } = await import(R + 'levelSource.js');
const { createRunForStaging, stagingFromTape } = await import(R + 'tapeRunner.js');
const { loadTape } = await import(R + 'fixtures/index.js');
const { solveSegment } = await import(R + 'solverBot.js');
const { withPitLandingPick, PIT_LANDING_PICK_COUNTS } = await import(R + 'pitLandingPick.js');
const ls = atlasLevelSource();
const base = stagingFromTape(loadTape('r9-solve-15'));
const [bx, by] = (process.argv[2] ?? '232,88').split(',').map(Number);
const staging = { ...base, boot: { level: 16, x: bx, y: by } };
const goal = { kind: 'reach-pit', pit: { tx: 12, ty: 3, x: 192, y: 48 } };
for (const on of [false, true]) {
    const out = withPitLandingPick(on, () => solveSegment({ run: createRunForStaging(staging, ls), goals: [goal], name: 'u', boot: staging.boot,
        forkRun: () => createRunForStaging(staging, ls) }));
    const run = createRunForStaging(staging, ls);
    for (const h of out.perTick) run.advance(h);
    console.log(on, out.perTick.length, run.level, run.state.x, run.state.y, JSON.stringify(run.playerHits.map((h) => [h.t, h.level, h.id])),
        JSON.stringify(out.records?.filter?.((r) => r.goal === 'reach-pit').map((r) => r.landingPick ?? null)));
}
console.log(JSON.stringify(PIT_LANDING_PICK_COUNTS));

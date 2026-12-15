/**
 * ⛓⛓ hammer-phase 24:3 TENTACLE HIT — the shared row helper for `tentacleHitlessGrid.test.js` (default tier) and
 * `hammerTentacleHitlessGrid.train.test.js` (train tier). Test support only: no app module imports it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { atlasLevelSource } from './levelSource.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { withContactFidelity } from './contactFidelity.js';
import { solveSegment } from './solverBot.js';
import { withTentacleHitlessGrid } from './tentacleHitlessGrid.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = atlasLevelSource();
const GOALS = [
    { kind: 'clear-tag', tag: { level: 57, tag: 0 }, at: { x: 80, y: 48 }, obstacle: 'tentaclebeast@80,48' },
    { kind: 'reach-exit', exit: { x: 96, y: 64 } },
];

/**
 * Solve the L57 fight from a committed witness's staging at `seed` (the unit path the existing HITLESS rows use).
 * `capabilities` is the build the run models (`modelBuild.js`): p4g by default, because the 24:3 hit and the ±512
 * draw band are p4g draw states (the page's walk ran on p4g). Under p4h (the default build since P2) those same states
 * hold a hitless variant, so the switch never asks the grid there — the p4h rows say so.
 */
export function solveTentacleAt(name, seed, grid, { capabilities = P4G_CAPABILITIES } = {}) {
    const w = JSON.parse(readFileSync(join(HERE, 'fixtures', 'tentaclebeast-witness', `${name}.json`), 'utf8'));
    return withTentacleHitlessGrid(grid, () => withContactFidelity({ tentacleBeastFight: true, tentacleHitlessFirst: true }, () => {
        const staging = stagingFromTape(parseTape(JSON.stringify({ ...w.tape, rng: { ...w.tape.rng, seed }, inputs: [], tick_count: 0 })));
        const run = createRunForStaging(staging, SRC, { capabilities });
        const out = solveSegment({ run, goals: GOALS, name: `grid-${name}-s${seed}`, boot: staging.boot,
            forkRun: () => createRunForStaging(staging, SRC, { capabilities }) });
        const rec = out.records.find((r) => r.verb === 'tentaclebeast');
        return { ticks: out.perTick.length, hits: (run.ledger('playerHits') ?? []).map((h) => `${h.t}:${h.source}`),
            level: run.level, deaths: run.playerDeaths.length, choice: rec.choice, tried: rec.tried.map((t) => t.hits) };
    }));
}


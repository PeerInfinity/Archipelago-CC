/**
 * ⛓⛓⛓ hammer-phase L69 LIGHTS COST — `LIGHTS_ROLLOUT_SHARE` ON solves the game-witnessed Lights fights with the SAME
 * tapes and the SAME portfolio ledger as OFF (`fidelityLights.slow.test.js`'s portfolio rows, switch ON): the trunk forks once
 * in each (the sword's two branches then tie at 507 | 507, the spear's split 421 | 239), so the trunk, the fork and both
 * branches are pinned against the recorded tapes. Slow tier: each solve runs the fight's forecast.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseTape } from './tapeFormat.js';
import { atlasLevelSource } from './levelSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import { twoPassSolve } from './twoPassSolve.js';
import { buildStagedTape } from './botDriverV1.js';
import {
    LIGHTS_ROLLOUT_SHARE_COUNTS, resetLightsRolloutShareCounts, withLightsRolloutShare,
} from './lightsRolloutShare.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const witness = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'lights-witness', `${name}.json`), 'utf8'));
const levelSource = atlasLevelSource();
const GOALS = [
    { kind: 'clear-tag', tag: { level: 69, tag: 0 }, at: { x: 72, y: 72 }, obstacle: 'lightbosscontroller@72,72' },
    { kind: 'reach-exit', exit: { x: 72, y: 72 } },
];

describe('LIGHTS_ROLLOUT_SHARE ON — the witnessed solves, unchanged', () => {
    for (const [name, ledger, forks] of [
        ['lights-solve-sword', [507, 507], 1],
        ['lights-solve-spear-portfolio', [421, 239], 1],
    ]) {
        it(`${name}: the tape key for key, the ledger ${ledger.join(' | ')}, ${forks} fork`, async () => {
            const tape = parseTape(JSON.stringify(witness(name).tape));
            const staging = solveStaging(stagingFromTape(tape));
            resetLightsRolloutShareCounts();
            const solved = await withLightsRolloutShare(true, () => withContactFidelity({ lightsBossFight: true }, () => twoPassSolve({
                makeRun: (p) => createRunForStaging({ ...staging, persistence: p }, levelSource),
                goals: GOALS, name: 'lights-solve', boot: staging.boot, dashMode: 'all',
                persistence: staging.persistence, log: () => {},
            })));
            const rebuilt = buildStagedTape({ staging, perTick: [...solved.out.perTick], name: 'lights-solve' });
            expect(rebuilt.inputs).toEqual(witness(name).tape.inputs);
            expect(rebuilt.tick_count).toBe(witness(name).tape.tick_count);
            const lights = solved.out.records.find((r) => r.goal === 'clear-tag');
            expect(lights.portfolio.tried.map((p) => p.ticks)).toEqual(ledger);
            expect(LIGHTS_ROLLOUT_SHARE_COUNTS.portfolios).toBeGreaterThan(0);
            expect(LIGHTS_ROLLOUT_SHARE_COUNTS.portfolios).toBe(1);
            expect(LIGHTS_ROLLOUT_SHARE_COUNTS.forks).toBe(forks);
        }, 120000);
    }
});

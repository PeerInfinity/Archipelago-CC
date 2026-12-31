/**
 * seedlingDemo/hammerL40Chest.train.test — ⛓⛓ SEEDLING HAMMER-PHASE L40-CHEST (`CHASER_ORBIT_FIRST` and `orbitFreeAim`,
 * both ON by default), TRAIN tier: whole Level 40 solves at the SHIPPED defaults. The rows of the other hammer and
 * fidelity files that pin these solves tick for tick name both OFF (`withL40Chest(false, …)`), as they were recorded;
 * here is what holds of the plans the Bot makes now, the last three as properties, driven on a FRESH run (⚖ 30(c)).
 *   - Boss Key 2 from L40LATCH's latch boot: solved, and the plan is the game's own recording `l40latch-orbit-chest`,
 *     input for input (whole, hitless, 0 px: `fidelityL40Latch.test.js`).
 *   - The chest from L39 (`hammerShoveBound.train.test.js`'s request) and flag 12 from L39 (leg 871): solved, hitless.
 *   - Flag 12 from L43 (leg 872): solved with at most the one hit the plan takes with both OFF.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { L40BK2B_BODY } from './fidelityL40Bk2b.js';
import { L40LATCH_WITNESS_DIR, l40LatchOrbitChestTape } from './fidelityL40Latch.js';
import { ANYTIME_PASSES, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { CHASER_ORBIT_FIRST_COUNTS, resetChaserOrbitFirstCounts } from './solverBot.js';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('hammer-phase L40-CHEST: whole Level 40 solves at the shipped defaults (train)', () => {
    it('Boss Key 2 from the latch: solved, and the plan is the game\'s recording `l40latch-orbit-chest`', async () => {
        resetChaserOrbitFirstCounts();
        const w = JSON.parse(readFileSync(join(L40LATCH_WITNESS_DIR, 'l40latch-orbit-chest.json'), 'utf8'));
        const tape = await l40LatchOrbitChestTape(); // throws where the solve refuses
        expect(tape.tick_count).toBe(w.tape.tick_count);
        expect(tape.inputs).toEqual(w.tape.inputs);
        expect(tape.equips).toEqual(w.tape.equips);
        // no staging cell on the latch, so the orbit is asked where it always was: this plan moved by `orbitFreeAim` alone
        expect(CHASER_ORBIT_FIRST_COUNTS.asks).toEqual([]);
    }, 900_000);

    /** A committed page request at the held retry's limit, solved, its plan driven on a fresh run. */
    function solveRequest(...fixture) {
        const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(JSON.parse(gunzipSync(readFileSync(
            join(HERE, 'fixtures', ...fixture))).toString('utf8')).requests[0].request);
        const levelSource = levelSourceFromAtlas(source.records);
        resetChaserOrbitFirstCounts();
        const answer = solveAnytime({ ...tape, budgetWork: 2560, levelSource }, { passes });
        expect(answer.message ?? null).toBeNull();
        expect(answer.ok).toBe(true);
        expect(CHASER_ORBIT_FIRST_COUNTS.asks.some((a) => a.id === L40BK2B_BODY && a.killed)).toBe(true);
        const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource,
            scratchPersistence: tape.scratchPersistence === true, equips: tape.equips ?? null, holds: tape.holds ?? null });
        const before = [run.playerHits.length, run.playerDeaths.length];
        answer.plan.solution.forEach((held, k) => {
            const slot = answer.plan.equipsAt?.get?.(k);
            if (slot !== undefined) run.equipNow(slot);
            run.advance(held);
        });
        const end = answer.plan.expected.at(-1);
        expect([run.level, run.state.x, run.state.y]).toEqual([end.level, end.x, end.y]);
        return { hits: run.playerHits.length - before[0], deaths: run.playerDeaths.length - before[1],
            clears: (run.ledger('earnedClears') ?? []).map((c) => `${c.level}:${c.tag}`) };
    }

    it('the chest from L39: solved, hitless on a fresh run', () => {
        expect(solveRequest('hammer-l40-spinner-walls', 'chest-L39-request.json.gz')).toMatchObject({ hits: 0, deaths: 0 });
    }, 900_000);

    it('leg 871, flag 12 from L39: solved, hitless on a fresh run, the flag earned', () => {
        const r = solveRequest('hammer-cleartag-chain', 'leg871-l39-l40-request.json.gz');
        expect(r).toMatchObject({ hits: 0, deaths: 0 });
        expect(r.clears).toContain('40:12');
    }, 900_000);

    it('leg 872, flag 12 from L43: solved on a fresh run with no more hits than before the change (1), the flag earned', () => {
        const r = solveRequest('hammer-cleartag-chain', 'leg872-l43-l40-request.json.gz');
        expect(r.deaths).toBe(0);
        expect(r.hits).toBeLessThanOrEqual(1); // the plan with both switches OFF takes one hit too
        expect(r.clears).toContain('40:12');
    }, 900_000);
});

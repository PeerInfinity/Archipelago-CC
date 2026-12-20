/**
 * ⛓ SEEDLING HAMMER-PHASE L72→L73 LAVACHAIN — the train-tier witness of `PHASE_PARTIAL_PREFIX` (four ~10 s solves).
 *
 * Whole-game entry 39's wall (re-measure-14, run A5): request `wasm-exit-72` 39:4, `reach-exit (176,0)->L73` from
 * L72's arrival (24,264), the request's own 2560 / 85 budgets, the base defaults. The request is committed beside this
 * file (`fixtures/whole-game-wasm-remeasure-14-evidence/A5.request-39-4.jsonl.gz`: that one request, cut from
 * `Archipelago-CC-history@7d98b1d`'s `A5.requests-37-38-39.jsonl.gz`).
 *   - OFF: REFUSED at 2530 units — the PHASE arm's `partial` stall (offset 227, 6 t) glides into
 *     `lavachain@224,160`'s arm on update 229 (the model bills it; so does the game, p4h), the drive guard hands
 *     back, and the next WAIT gate refuses inside the arm's volume. `partialDodgeReprobe` ON alone: the same refusal.
 *   - `PHASE_PARTIAL_PREFIX` ON alone: that partial is refused by its prefix (the instrument's one row), and the clean
 *     stall that follows walks the rest of the corridor UNPROBED (fidelity's `partialDodgeReprobe`, OFF) — the ladder
 *     is exhausted later. Not a plan.
 *   - BOTH ON: SOLVED in the dashless pass, 803 t, 0 model hits, ending on L73's arrival (40,136); a fresh replay of
 *     the plan takes no hit. (The p4h game witness of these keys: 803/803 ticks equal, 0 game hits — the report §6.)
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withContactFidelity } from './contactFidelity.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { ANYTIME_PASSES, liveOf, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { PHASE_PARTIAL_PREFIX_COUNTS, resetPhasePartialPrefixCounts, withPhasePartialPrefix } from './phasePartialPrefix.js';
import { withPhaseDodgeAskPerPreview } from './phaseDodgeAskPerPreview.js';
import { withPhaseSeriesPartial } from './phaseSeriesPartial.js';
import { withL102Switches } from './l102SwitchesRig.js';
import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = join(HERE, 'fixtures', 'whole-game-wasm-remeasure-14-evidence', 'A5.request-39-4.jsonl.gz');
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

const captured = gunzipSync(readFileSync(FILE)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l))
    .find((l) => l.id === 39).requests.find((r) => r.i === 4).request;
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(captured);
const levelSource = levelSourceFromAtlas(source.records);
// ⛓ recorded at the defaults before L72 SERIES STAND: wrapped with PHASE_SERIES_PARTIAL and PHASE_DODGE_ASK_PER_PREVIEW
// OFF since their flip (at the new defaults the OFF arms of this file no longer refuse; report seedling-hammer-l72-series-stand.md)
// and without the L102-L104 switches since theirs (DETOUR_LAZY_VIAS and the axe arms spend other units on this leg)
const solve = ({ prefix, reprobe }) => withL102Switches(() => withPhaseSeriesPartial(false, () => withPhaseDodgeAskPerPreview(false,
    () => withContactFidelity({ partialDodgeReprobe: reprobe }, () => withPhasePartialPrefix(prefix, () => {
        resetPhasePartialPrefixCounts();
        const a = solveAnytime({ ...tape, source, levelSource }, { passes });
        return { a, counts: structuredClone(PHASE_PARTIAL_PREFIX_COUNTS) };
    })))));

describe('L72 → L73 (176,0), whole-game 39:4 (wasm-exit-72), the base defaults', () => {
    it('the request is the wall: L72\'s arrival, the exit to L73, 2560 units', () => {
        expect(tape.solverGoal).toEqual({ kind: 'reach-exit', exit: { x: 176, y: 0 } });
        expect(tape.budgetWork).toBe(2560);
        expect(tape.staging.boot).toEqual({ level: 72, x: 16, y: 256 });
        expect(tape.perTick.length).toBe(0);
    });

    it('OFF: refused at the WAIT gate inside lavachain@224,160\'s arm, after the partial stall\'s hit', () => {
        const { a, counts } = solve({ prefix: false, reprobe: false });
        expect(a.ok).toBe(false);
        expect(a.work).toBe(2530);
        expect(a.message).toMatch(/the danger map forbids \(229\.45\d*,204\.25\d*\) — hazard:lavachain@224,160 \(avoid \(phase-band\)/);
        expect(counts.asked).toBe(0);
    });

    it('partialDodgeReprobe ON alone: the same refusal (the hit is inside the stall, before the re-probe)', () => {
        const { a } = solve({ prefix: false, reprobe: true });
        expect(a.ok).toBe(false);
        expect(a.message).toMatch(/the danger map forbids \(229\.45\d*,204\.25\d*\) — hazard:lavachain@224,160/);
    });

    it('PHASE_PARTIAL_PREFIX ON alone: the partial is refused by its prefix, and the leg still refuses', () => {
        const { a, counts } = solve({ prefix: true, reprobe: false });
        expect(a.ok).toBe(false);
        expect(counts.refused).toBeGreaterThanOrEqual(1);
        expect(counts.rows[0]).toEqual({ t: 0, level: 72, at: 227, ticks: 6, stop: 287,
            met: { tick: 229, ids: ['lavachain@224,160'] } });
    });

    it('BOTH ON: solved hitless in the dashless pass, 803 t, on L73\'s arrival; a fresh replay takes no hit', () => {
        const { a, counts } = solve({ prefix: true, reprobe: true });
        expect(a.ok).toBe(true);
        expect(a.plan.pass).toBe('dashless');
        expect(a.plan.solution.length).toBe(803);
        expect(a.plan.modelHits).toEqual({ hits: 0, deaths: 0 });
        expect(sha(JSON.stringify(a.plan.solution.map((k) => [...k])))).toBe('99928382f622');
        expect(counts).toMatchObject({ asked: 2, refused: 1 });
        const run = replayTape({ staging: tape.staging, perTick: a.plan.solution, levelSource, scratchPersistence: true });
        expect(run.ledger('playerHits')).toEqual([]);
        expect(liveOf(run).row).toEqual({ level: 73, x: 40, y: 136, deaths: 0 });
    });
});

/**
 * ⛓ hammer-phase L40 TOTEM — the witness of `APITEM_START_WAIT`'s HIT REFUSAL (⚖ the maintainer 2026-12-19; train tier:
 * one solve of a captured page request, ~50 s).
 *
 * The L40 Totem Part (64,144), a continuation at t1449 the solver refuses with the switch OFF. ON, the 25-tick wait finds a
 * route whose body takes one bomb hit (1097 t). A route found only by waiting is kept only when it takes no hit: the try
 * is refused, and this request stays refused.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { ANYTIME_PASSES, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { restoreRequest } from '../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { APITEM_START_WAIT_COUNTS, resetApitemStartWaitCounts, withApitemStartWait } from './solverBot.js';

const FILE = './fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz';

describe('APITEM_START_WAIT — a route found only by waiting is refused when it takes a hit', () => {
    it('the L40 Totem continuation: the 25-tick wait solves with a hit, the try is refused, no hit plan is shipped', () => {
        const doc = JSON.parse(gunzipSync(readFileSync(new URL(FILE, import.meta.url))).toString('utf8').split('\n')[0]);
        const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(doc.requests[10].request);
        expect([tape.solverGoal.kind, tape.perTick.length]).toEqual(['collect-placement', 1449]);
        const base = atlasLevelSource();
        const own = new Map((doc.levels ?? []).map(([level, record]) => [level, restoreRequest(record)]));
        const levelSource = source?.records ? levelSourceFromAtlas(source.records) : (level) => own.get(level) ?? base(level);
        resetApitemStartWaitCounts();
        const answer = withApitemStartWait(true, () => solveAnytime({ ...tape, source, levelSource }, { passes }));
        // the route with the hit was found, so this row is about the refusal
        expect(APITEM_START_WAIT_COUNTS.tries[0]).toMatchObject({ t: 1449, wait: 25, ok: false, hit: true });
        expect(answer.ok).toBe(false);
    }, 480_000);
});

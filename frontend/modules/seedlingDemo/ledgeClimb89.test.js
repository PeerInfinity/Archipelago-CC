/**
 * ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29) — LEVEL 89: THE PLAYER GETS BACK UP FROM THE FEATHER. The rules give the Feather's
 * ledge two ways up, for two Progressive Swims (`canSwim` + `hasFeather`). No leg of the divergence sweep starts there: its legs
 * start at doors. So the solver plays them here, from the Feather's own tile, each to the door beyond, without a hit; and with one
 * Swim (`canSwim` alone) it finds neither.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { createJsRuntime } from './jsRuntimeCore.js';
import { ANYTIME_PASSES } from './jsRuntimeSolver.js';
import { createRunForStaging } from './tapeRunner.js';
import { arrivalSolverGoal, arrivalSolveRequest } from './wasmArrival.js';
import { createInPlaceProduceService } from './wasmWalkTape.js';

const RECS = new Map(indexLevels(JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'))));
const SRC = levelSourceFromAtlas(RECS);
const LEDGE = [10, 6];

function climb(tile, items) {
    const rt = createJsRuntime();
    rt.setVanilla(RECS);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [89, LEDGE[0] * 16, LEDGE[1] * 16] }]);
    rt.tick();
    const s = rt.session.staging, staging = { ...s, seam: { ...s.seam, items: { ...s.seam.items, hasSword: true, ...items } } };
    const { goal } = arrivalSolverGoal({ kind: 'exit', level: 89, tiles: [tile], name: `the door at ${tile}` }, { staging, levelSource: SRC, record: RECS.get(89) });
    const { result } = createInPlaceProduceService().start({ ...arrivalSolveRequest({ staging, solverGoal: goal, levelSource: SRC, records: RECS, scratchPersistence: true }), passes: ANYTIME_PASSES });
    if (!result.ok) return { ok: false, why: result.message };
    const run = createRunForStaging(staging, SRC);
    for (const held of result.plan.solution) run.advance(new Set(held));
    return { ok: true, level: run.level, hits: run.playerHits.length, deaths: run.playerDeaths.length };
}

describe.each([['the top pool, and on to Level 91', [13, 0], 91], ['the pool on the right, and on to Level 90', [16, 0], 90]])('from the Feather up to %s', (_name, tile, level) => {
    it('with two Swims: solved, no hit, no death', () => {
        const got = climb(tile, { canSwim: true, hasFeather: true });
        expect(got).toMatchObject({ ok: true, level, hits: 0, deaths: 0 });
    }, 120_000);
    it('with one: no way', () => {
        const got = climb(tile, { canSwim: true, hasFeather: false });
        expect(got.ok).toBe(false);
    }, 120_000);
});

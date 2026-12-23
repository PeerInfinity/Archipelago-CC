/**
 * ⛓ hammer-phase PIT RUNG CATCH (inside `PIT_LANDING_PICK`, ON by default; slice `seedling-hammer-pit-rung`, report
 * `CC/docs/cloud-reports/seedling-hammer-pit-rung.md`) — the rows' shared solve: a divergence leg solved the way
 * `seedling-divergence-bare.mjs`'s `oneLeg` solves it (the empty dump: atlas records; the leg's staged events; the
 * worker's `ANYTIME_PASSES` through the in-place produce service), in process so the rung's note can be read.
 * Used by `seedlingPitRungWitness.test.js` (default tier) and `frontend/modules/seedlingDemo/pitRungWitness.slow.test.js`.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bareExitGoal, legRulesPath, withStagedFlags } from './seedling-divergence-bare.mjs';
import { createJsRuntime } from '../../frontend/modules/seedlingDemo/jsRuntimeCore.js';
import { arrivalSolverGoal, arrivalSolveRequest } from '../../frontend/modules/seedlingDemo/wasmArrival.js';
import { createInPlaceProduceService } from '../../frontend/modules/seedlingDemo/wasmWalkTape.js';
import { ANYTIME_PASSES, SOLVER_UPGRADE_WINDOW_WORK, solveAnytime } from '../../frontend/modules/seedlingDemo/jsRuntimeSolver.js';
import { indexLevels, levelSourceFromAtlas } from '../../frontend/modules/seedlingDemo/atlasSource.js';
import { PIT_LANDING_PICK_COUNTS, resetPitLandingPickCounts, withPitLandingPick }
    from '../../frontend/modules/seedlingDemo/pitLandingPick.js';
import { createRunForStaging } from '../../frontend/modules/seedlingDemo/tapeRunner.js';
import { pageLadder } from '../../frontend/modules/seedlingDemo/hammerHitPlanRetryRows.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A produce request without its `passes` (the worker's split: the passes drive `solveAnytime`, the rest is the tape). */
// eslint-disable-next-line no-unused-vars
const tapeOf = ({ passes, ...tape }) => tape;

/** The bare-pit slice's one mover (`seedling-hammer-bare-pit.md` § 7): a USE of a leg, never a constant of the rung. */
export const PIT_RUNG_WITNESS = 'level_16__r1c9 <- in_L17_32_48 ~> level_16__r1c1 -> exit:out_pit_7_3';

/** The seedling_playthrough leg list (`seedling-divergence-legs.mjs`, a temp file), its row `key`; and the atlas source. */
export function loadWitnessLeg(key = PIT_RUNG_WITNESS) {
    const tmp = mkdtempSync(join(tmpdir(), 'pit-rung-'));
    try {
        const legs = join(tmp, 'legs.jsonl');
        execFileSync(process.execPath, [join(REPO, 'scripts/procgen/seedling-divergence-legs.mjs'),
            '--presets=seedling_playthrough', `--out=${legs}`], { stdio: 'ignore' });
        const leg = readFileSync(legs, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.key === key);
        const MAP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
        const RECS = new Map(indexLevels(MAP));
        // The rows solve on the BUILT-IN rooms (RECS), so the leg lands where the built-in map's door puts it: a delivered-set
        // patch may move the landing (`seedlingSetPatches.js`, L17's stairs up), and that spot belongs to the patched room.
        const [, from, x, y] = /^in_L(\d+)_(\d+)_(\d+)\b/.exec(leg.arrive.via).map(Number);
        const door = RECS.get(from).entities.find((e) => e.x === x && e.y === y && e.attrs?.playerx !== undefined);
        leg.arrive = { ...leg.arrive, x: Number(door.attrs.playerx), y: Number(door.attrs.playery) };
        return { leg, RECS, SRC: levelSourceFromAtlas(RECS) };
    } finally {
        rmSync(tmp, { recursive: true, force: true });
    }
}

/**
 * The leg solved as the bare pass solves it (`narrow` replaces the goal's `pitSiblings`, the source guard's field).
 * ⛓ PIT RUNG BUDGET (slice `seedling-hammer-pit-budget`): `budgetWork` solves it at the PAGE's budget instead — the same
 * request through `solveAnytime` with that budget and the page's upgrade window (one attempt, no held retry); absent =
 * the in-place service exactly as before.
 * ⛓ PIT HITLESS COST (slice `seedling-hammer-pit-cost`): `page: true` (with `budgetWork`) solves it through the page's
 * expiry branch (`hammerHitPlanRetryRows.pageLadder`: a budget-cut answer → `expiryAction` → the held retry at 4× on the
 * passes left unanswered); the result then carries `ladder: {outcome, retries, attempts}`.
 */
export function solveWitnessLeg({ leg, RECS, SRC }, on, narrow = null, { budgetWork = null, page = false } = {}) {
    return withPitLandingPick(on, () => {
        resetPitLandingPickCounts();
        let goal = bareExitGoal(leg, (p) => JSON.parse(readFileSync(legRulesPath(REPO, p), 'utf8')));
        if (narrow) goal = { ...goal, pitSiblings: narrow };
        const rt = createJsRuntime();
        rt.setVanilla(RECS);
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [leg.level, leg.arrive.x, leg.arrive.y] }]);
        rt.tick();
        const staging = withStagedFlags(rt.session.staging, leg.stagedEvents ?? []);
        const mapped = arrivalSolverGoal(goal, { staging, levelSource: SRC, record: RECS.get(leg.level) });
        const req = { ...arrivalSolveRequest({ staging, solverGoal: mapped.goal, levelSource: SRC, records: RECS,
            scratchPersistence: true }), passes: ANYTIME_PASSES };
        const at = (b, ps) => solveAnytime({ ...tapeOf(req), budgetWork: b, upgradeWindowWork: SOLVER_UPGRADE_WINDOW_WORK },
            { passes: ps });
        let ladder = null;
        let res;
        if (budgetWork === null) res = createInPlaceProduceService().start(req).result;
        else if (page) {
            const l = pageLadder(at, { budgetWork, passes: req.passes });
            res = l.res;
            ladder = { outcome: l.outcome, retries: l.retries, attempts: l.attempts };
        } else res = at(budgetWork, req.passes);
        const notes = PIT_LANDING_PICK_COUNTS.rows.map((r) => structuredClone(r));
        if (!res.ok) return { res, notes, ladder };
        const sol = res.plan.solution;
        const run = createRunForStaging(staging, SRC);
        for (const h of sol) run.advance(new Set(h));
        return { res, notes, ladder, ticks: sol.length, level: run.level, hits: run.playerHits.map((h) => [h.t, h.level, h.id]),
            hash: createHash('md5').update(JSON.stringify(sol)).digest('hex') };
    });
}

/**
 * ⛓ P2 JS-RUNTIME PIN (⚖ the maintainer: "Pin p4g in P2 (Recommended)") — THE JS RUNTIME MODELS p4g BY NAME UNDER A p4h DEFAULT.
 *
 * P2 moved the default build to p4h (`modelBuild.js`: `P4H_CAPABILITIES`), and every caller that names no build moved
 * with it. The JS runtime names one: `jsRuntimeCore` builds its session for `P4G_CAPABILITIES`, the session carries it
 * (`watchManual.createManualSession` → `session.capabilities`), and the runtime solver stamps it on every solve request
 * (`createRuntimeSolver.start`), so the worker's shadow and every fork it builds model p4g too.
 *
 * The model reads its build only at construction (`createLevelRun({capabilities})` → `declaresBossDraws`; no tape field
 * can switch it), so a JS runtime whose every construction receives p4g's list IS the p4g model. These rows spy on that
 * one construction (`levelRun.createLevelRun`) and hold:
 *   1. the premise: the default is p4h (otherwise the pin proves nothing);
 *   2. a tape played through the JS runtime builds only p4g runs, and its shadow (by default the session's build)
 *      reproduces the live run;
 *   3. a solver walk: every request carries p4g's list (a copy), and every shadow and fork the solve builds is p4g's;
 *   4. THE REPLAY FACES — a session's fold round trip (`watchManual.foldRoundTrip` → `watchOverlays.collectRun` →
 *      `tapeRunner.createTapeStepper`) replays on the session's build, `collectRun` forwards a named build untouched
 *      (none → null), and `jsRuntimeSequence.walkChainModel` (the JS model's sequence, compared with the core's frame)
 *      stages window 0 for the core's build, p4g.
 * ⛓ fidelity JSCHEST (⚖ the maintainer 2026-12-31): the list is p4g's plus `apchest` (`JS_RUNTIME_MODEL_CAPABILITIES`);
 * "p4g" below names that list. ⛓ hammer-owl (⚖ the maintainer 2027-01-01): and `bossdraws`, which overrides the pin for
 * the L57 and L112 fights: both read p4h's fixed patterns here.
 * MUTANTS (measured when this file was written): with the pin's `capabilities: P4G_CAPABILITIES` removed from
 * jsRuntimeCore, rows 2 and 3 go red (the session, its requests and the worker's runs are built for the default);
 * with only the request's stamp removed (`createRuntimeSolver.start`), row 3 goes red (the worker's shadow and forks);
 * with `foldRoundTrip`'s `capabilities` removed, the fold row goes red; with `createTapeStepper`'s or `collectRun`'s
 * forwarding removed, the fold, forwarding and walkChainModel rows go red; with `walkChainModel`'s default made null,
 * its row goes red.
 *
 * ⛓ COUPLED: `scripts/procgen/probe-seedling-js-vs-wasm-tape.mjs` compares this runtime against the p4g wasm build
 * (`--build=`'s default) for this pin. Move the two together.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const seen = vi.hoisted(() => ({ caps: [] }));
/**
 * The spy sits on `levelRun.createLevelRun`, the one construction every run goes through. (`tapeRunner`'s own
 * stepper calls `createRunForStaging` inside its module, where a module mock cannot see it.)
 */
vi.mock('./levelRun.js', async (importOriginal) => {
    const m = await importOriginal();
    return {
        ...m,
        createLevelRun: (opts, ...rest) => {
            seen.caps.push(opts?.capabilities ?? null);
            return m.createLevelRun(opts, ...rest);
        },
    };
});
/** ⛓ THE FORKS — one forced fork per segment (discarded), so a fork that dropped the build cannot pass unseen. */
vi.mock('./solverBot.js', async (importOriginal) => {
    const m = await importOriginal();
    return { ...m, solveSegment: (args) => { args.forkRun?.(); return m.solveSegment(args); } };
});

import { createJsRuntime } from './jsRuntimeCore.js';
import { createManualSession, foldRoundTrip, heldFromCodes } from './watchManual.js';
import { stagingFromTape } from './tapeRunner.js';
import { collectRun } from './watchOverlays.js';
import { walkChainModel } from './jsRuntimeSequence.js';
import { WALK_STATES } from './jsRuntimeWalker.js';
import { createInPlaceSolveService, replayShadow, runDigest } from './jsRuntimeSolver.js';
import { gameVisibleTape, parseTape } from './tapeFormat.js';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { declaresBossDraws, JS_RUNTIME_MODEL_CAPABILITIES, modelBuildDefault, P4G_CAPABILITIES, P4H_CAPABILITIES } from './modelBuild.js';
import { returnKey, returnSpawnTable } from '../flashPanel/seedlingReturnSpawns.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const GAME = readJson('frontend/modules/flashPanel/games/seedling.json');
const SRC = levelSourceFromAtlas(indexLevels(MAP));
const PLAYTHROUGH = readJson('frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json').preset_sidecars['1'];
const RETURNS = returnSpawnTable(MAP);
/** ⛓ fidelity JSCHEST: the JS runtime's build is p4g's list plus `apchest` and `bossdraws`, and nothing else of p4h's. */
const P4G = [...JS_RUNTIME_MODEL_CAPABILITIES];

beforeEach(() => { seen.caps.length = 0; });

describe('the premise: the default build is p4h', () => {
    it('modelBuild\'s default is P4H_CAPABILITIES, and a caller that names no build reads the boss patterns', () => {
        expect([...modelBuildDefault()]).toEqual([...P4H_CAPABILITIES]);
        expect(declaresBossDraws(null)).toBe(true);
        // ⛓ hammer-owl (⚖ the maintainer 2027-01-01): the JS runtime reads the patterns too.
        expect(declaresBossDraws(P4G)).toBe(true);
        expect(P4G).toEqual([...P4G_CAPABILITIES, 'apchest', 'bossdraws']);
    });
});

describe('a tape on the JS runtime builds only p4g runs', () => {
    it('r6-owl-kill (L112) played the lab\'s way: every construction p4g, the session names p4g, its shadow agrees', () => {
        const rt = createJsRuntime();
        rt.game.configure(JSON.stringify({ classes: GAME.classes, state_properties: GAME.state_properties }));
        rt.setVanilla(MAP);
        const raw = readJson('frontend/modules/seedlingDemo/fixtures/tapes/r6-owl-kill.json');
        expect(rt.game.botLoadTape(JSON.stringify(gameVisibleTape(parseTape(raw))))).toBe('ok');
        expect(rt.game.botStart()).toBe('ok');
        let st = JSON.parse(rt.game.botStatus());
        for (let i = 0; i < 5000 && !st.finished; i += 1) { rt.tick(new Set()); st = JSON.parse(rt.game.botStatus()); }
        expect(st.finished).toBe(true);
        expect(rt.run.level).toBe(112);
        expect(rt.session.capabilities).toEqual(P4G);
        expect(seen.caps.length).toBeGreaterThan(0);
        expect(seen.caps).toEqual(seen.caps.map(() => P4G));
        // the shadow models the session's build by default — and reproduces the live run
        expect(runDigest(replayShadow(rt.session, SRC))).toBe(runDigest(rt.run));
        expect(seen.caps.at(-1)).toEqual(P4G);
    });
});

describe('a solver walk on the JS runtime: the requests and the worker\'s runs are p4g\'s', () => {
    it('L6 bare, BAIT past the bobs: every request carries p4g (a copy); every shadow and fork is p4g', () => {
        const requests = [];
        const inner = createInPlaceSolveService();
        const solveService = { ...inner, start(request) { requests.push(request); return inner.start(request); } };
        const pl = PLAYTHROUGH.level_6.playable_payload;
        const from = pl.exits.find((e) => e.exit_id === 'in_L5_48_112');
        const spawn = RETURNS.get(returnKey(pl.level, ...from.exit_tiles[0])) ?? from.entrance_spawn;
        const to = pl.exits.find((e) => e.exit_id === 'out_stairsup_224_32');
        const rt = createJsRuntime({ solveService });
        rt.setVanilla(MAP);
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [pl.level, spawn.x, spawn.y] }]);
        rt.tick();
        expect(rt.playback.walkTo({ kind: 'exit', level: pl.level, tiles: to.exit_tiles })).toEqual({ ok: true });
        rt.playback.play();
        for (let t = 0; t < 150; t += 1) rt.tick();
        const before = seen.caps.length;
        rt.playback.setSolverWalk(true);
        for (let t = 0; t < 3000 && ![WALK_STATES.DONE, WALK_STATES.FAILED].includes(rt.playback.state); t += 1) rt.tick();
        expect(rt.playback.state).toBe(WALK_STATES.DONE);
        expect(rt.playback.solverStats.solves).toBe(1);
        expect(requests.length).toBeGreaterThan(0);
        for (const r of requests) {
            expect(r.capabilities).toEqual(P4G);
            expect(r.capabilities).not.toBe(rt.session.capabilities);   // a copy: the worker cannot alias the session's
        }
        const solveCaps = seen.caps.slice(before);
        expect(solveCaps.length).toBeGreaterThanOrEqual(2);          // the worker's shadow + at least the forced fork
        expect(solveCaps).toEqual(solveCaps.map(() => P4G));
    });
});

describe('THE REPLAY FACES — a fold, collectRun and the JS model\'s sequence replay on the named build', () => {
    const OWL = () => readJson('frontend/modules/seedlingDemo/fixtures/tapes/r6-owl-kill.json');
    it('a p4g session\'s fold round trip replays on p4g (every construction), and is faithful', () => {
        const staging = stagingFromTape(parseTape(readFileSync(join(ROOT, 'frontend/modules/seedlingDemo/fixtures/tapes/r8-solve-4.json'), 'utf8')));
        const s = createManualSession({ levelSource: SRC, staging, name: 'm', capabilities: P4G });
        for (const [codes, ticks] of [[['ArrowRight'], 30], [['ArrowLeft', 'ArrowUp'], 20], [[], 10]]) {
            for (let i = 0; i < ticks; i += 1) s.step(heldFromCodes(codes));
        }
        seen.caps.length = 0;
        const trip = foldRoundTrip(s, SRC);
        expect(trip.mismatches).toEqual([]);
        expect(trip.faithful).toBe(true);
        expect(seen.caps.length).toBeGreaterThan(0);
        expect(seen.caps).toEqual(seen.caps.map(() => P4G));
    });
    it('collectRun forwards a named build untouched to the run it stages; none stays null (the default)', () => {
        collectRun(OWL(), SRC, { capabilities: P4G });
        expect(seen.caps).toEqual([P4G]);
        seen.caps.length = 0;
        collectRun(OWL(), SRC);
        expect(seen.caps).toEqual([null]);
    });
    it('walkChainModel stages window 0 for the JS core\'s build (p4g), unless told otherwise', () => {
        walkChainModel([OWL()], SRC);
        expect(seen.caps).toEqual([P4G]);
        seen.caps.length = 0;
        walkChainModel([OWL()], SRC, { capabilities: null });
        expect(seen.caps).toEqual([null]);
    });
});

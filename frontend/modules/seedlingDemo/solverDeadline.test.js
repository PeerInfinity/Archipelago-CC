/**
 * ⛓⛓⛓ SEEDLING FIDELITY SF — the solver's BUDGET items, witnessed
 * deterministically.
 *
 * ⚖ The user's idea (2026-10-04): *"first search for solutions that don't
 * involve sword dashes, then if it finds a dashless solution, and runs out of
 * time while searching the dash options, it falls back on the solution it
 * already found. This same pattern might work for other expensive and optional
 * strategies."*
 *
 * ⛔ NO CLOCK IS READ HERE. SF2's hook is a callback the CALLER owns; a wall
 * clock would make these rows depend on machine load, so every trip below is a
 * COUNTER, and every row is a pure function of where it tripped.
 *
 * - SF2 `sword-dash`: `r9-solve-2`'s own room plans ONE dash window (23 t
 *   against the undashed 47 t). A counter that trips anywhere inside that scan
 *   plays the DASHLESS plan — the `dashMode: 'none'` keys exactly, in L0, with
 *   no death — and the trace names `deadline`. A counter that never trips is
 *   byte-identical to no hook at all.
 * - SF2 `block-route`: `r8-solve-4`'s shove is the plan, so a trip there is a
 *   REFUSAL, and it says so by name.
 * - SF3: two slow refusals proved before their scans — L16's pit `(13,4)`
 *   (relaxed reachability) and swordless L14's chaser arm (no sword).
 * - fidelity CHECKPOINTS: the FINE sites (`time`, `walk`, `detour` in its via
 *   set) are asked only under `fineCheckpoints: true`, change nothing when they
 *   do not trip, and each trip does what its docblock says — `time` falls
 *   through to the next rung, `walk` refuses the segment, the via set's
 *   `detour` refuses the rung.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseTape } from './tapeFormat.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { ROLES } from './levelWorld.js';
import {
    DEADLINE_SITES, SolverRefusal, WALK_CHECK_TICKS, deriveBlockRoute, deriveKillByChaser, solveSegment,
    withSolveDeadline,
    withBaitForecast, withDashKeepPartial,
} from './solverBot.js';
import { withDetourLazyVias } from './detourLazyVias.js';
import { DEFAULT_TOLERANCE } from './botDriverV1.js';
import { DEFAULT_CHECK_EVERY, chebyshevHeuristic, findEarliestArrival } from './mover.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TAPES = join(HERE, 'fixtures', 'tapes');
const levelSource = atlasLevelSource();

function runFromCommitted(name) {
    const t = parseTape(JSON.parse(readFileSync(join(TAPES, `${name}.json`), 'utf8')));
    const run = createLevelRun({
        levelSource, boot: t.boot, noclip: false, noHazards: t.noHazards,
        noDamage: false, grants: t.grants, persistence: t.persistence, despawn: [],
        equips: t.equips, pins: t.pins ?? [], save: t.save ?? null,
        rng: t.rng ?? null, seam: t.seam ?? null, roles: ROLES,
    });
    return { run, committed: t };
}

/** The exit entity the atlas places toward `to`, off the boot level's own record. */
const exitToward = (level, to) => (levelSource(level).entities ?? [])
    .find((e) => Number(e.attrs?.to) === to);

/** One solve of a committed room's `reach-exit`, with `over` spread on top. */
function solveRoom(tape, to, over = {}) {
    const { run, committed } = runFromCommitted(tape);
    const exit = exitToward(committed.boot.level, to);
    const out = solveSegment({
        run, goals: [{ kind: 'reach-exit', exit: { x: exit.x, y: exit.y } }],
        name: tape, boot: committed.boot, ...over,
    });
    return {
        out, run,
        keys: out.perTick.map((h) => [...h].sort().join('+')),
        json: JSON.stringify(out.trace),
    };
}

/** A deterministic deadline: answers false `n` times, then true. */
function counter(n) {
    const asked = [];
    const shouldStop = (site) => { asked.push(site); return asked.length > n; };
    return { shouldStop, asked };
}

const freshRun = (boot, grants = []) => createLevelRun({
    levelSource, boot, noclip: false, noHazards: [], noDamage: false, grants,
    despawn: [], roles: ROLES,
});

describe('SF2: the anytime deadline — `sword-dash` is an UPGRADE, so a trip keeps the dashless plan', () => {
    const DASH_ROOM = ['r9-solve-2', 0];

    it('no hook, a `null` hook and a counter that never trips are byte-identical', () => {
        const bare = solveRoom(...DASH_ROOM);
        const nulled = solveRoom(...DASH_ROOM, { shouldStop: null });
        const never = counter(Number.MAX_SAFE_INTEGER);
        const asked = solveRoom(...DASH_ROOM, { shouldStop: never.shouldStop });
        // the room really dashes, so the scan is what the counter sat inside
        expect(bare.out.trace.rows.some((r) => r.strategy?.swordDash?.planned)).toBe(true);
        expect(never.asked.length).toBeGreaterThan(1);
        expect(never.asked.every((s) => s === 'sword-dash')).toBe(true);
        for (const other of [nulled, asked]) {
            expect(other.keys).toEqual(bare.keys);
            expect(other.json).toBe(bare.json);
            expect('deadline' in other.out).toBe(false);
        }
    });

    // ⛓ dash flip (the user, 2026-10-16): `DASH_KEEP_PARTIAL` ships ON, so a `sword-dash` trip keeps the windows already
    // accepted (`hammerDashShape.test.js` (iii)). This row pins the drop-the-schedule scan it was written for (OFF).
    it('a counter that trips ANYWHERE in the scan plays the `dashMode: none` plan, in L0, with no death, and says `deadline`', () => withDashKeepPartial(false, () => {
        const total = counter(Number.MAX_SAFE_INTEGER);
        const full = solveRoom(...DASH_ROOM, { shouldStop: total.shouldStop });
        const dashless = solveRoom(...DASH_ROOM, { dashMode: 'none' });
        expect(dashless.keys.length).toBeGreaterThan(full.keys.length);
        const n = total.asked.length;
        for (const k of [0, Math.floor(n / 2), n - 1]) {
            const c = counter(k);
            const got = solveRoom(...DASH_ROOM, { shouldStop: c.shouldStop });
            expect(got.keys, `trip after ${k} consult(s)`).toEqual(dashless.keys);
            expect(got.run.level).toBe(0);
            expect(got.run.playerDeaths.length).toBe(0);
            expect(got.out.deadline).toEqual({
                tripped: true, first: 'sword-dash', sites: { 'sword-dash': 1 },
            });
            // ⛓ it LATCHES: asked k times false, once true, and never again
            expect(c.asked.length).toBe(k + 1);
            const walk = got.out.trace.rows.find((r) => r.strategy?.swordDash);
            expect(walk.strategy.swordDash).toMatchObject({ planned: false, why: 'deadline' });
        }
    }));

    it('the site is named, so a caller that bounds only OTHER sites leaves the dash untouched', () => {
        const bare = solveRoom(...DASH_ROOM);
        const got = solveRoom(...DASH_ROOM, { shouldStop: (site) => site !== 'sword-dash' });
        expect(got.json).toBe(bare.json);
        // ⛓ hammer-phase A appended `hammer-escape` (asked only with `HAMMER_ESCAPE` on), and B1
        // `hammer-approach` (asked only with `HAMMER_APPROACH` on), and B2 `hammer-fight` (only with `HAMMER_FIGHT` on)
        expect(DEADLINE_SITES).toEqual(['sword-dash', 'stance-hypothesis', 'block-route',
            'kill-chaser', 'detour', 'axe-dodge', 'time', 'walk', 'phase-dodge', 'hammer-escape',
            'hammer-approach', 'hammer-fight', 'crusher-fork', 'orbit-fork']);
        // ⛓ seedling-fidelity-bobsoldier2 D3 appended `crusher-fork` (a FINE site: only under `fineCheckpoints`).
        // ⛓ fidelity L40LATCH (W32 flip) appended `orbit-fork`, the orbit kill's fork tries (FINE, as `crusher-fork`).
    });

    it('a deadline that is not a callback is refused by name', () => {
        expect(() => solveRoom(...DASH_ROOM, { shouldStop: 5000 }))
            .toThrow(/shouldStop must be a function/);
    });
});

describe('SF2: the anytime deadline — a REQUIRED rung that trips is a refusal, and says so', () => {
    it('`r8-solve-4`: its shove is the plan, so a trip in the block-route search refuses BY NAME', () => {
        const solved = solveRoom('r8-solve-4', 5);
        expect(solved.run.level).toBe(5);
        let err = null;
        try { solveRoom('r8-solve-4', 5, { shouldStop: () => true }); } catch (e) { err = e; }
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(err.message).toMatch(/hit `deadline`/);
        expect(err.message).toMatch(/⏱ DEADLINE/);
        expect(err.deadline).toMatchObject({ tripped: true, first: 'block-route' });
    });
});

describe('SF3: bounded refusals — the refusal is proved before the scan', () => {
    it('L16\'s pit (13,4): unreachable even in the RELAXED room, so the block-route search is not run', () => {
        const boot = { level: 16, x: 32, y: 64 };
        const run = freshRun(boot);
        const row = run.world.pushables.find((p) => p.id === 'pushableblock@256,80');
        const r = deriveBlockRoute(run, row,
            { kind: 'clear-path', aim: { x: 216, y: 72 }, allowTeleporter: null }, new Set());
        expect(r.steps).toBeNull();
        expect(r.expansions).toBe(0);
        // the EXHAUSTED shape ("there is none"), never a bound ("I could not decide")
        expect(r.refused.bound).toBeNull();
        expect(r.refused.why).toMatch(/every pushable removed.*SF3/);
        // and the solve it served is still a refusal
        expect(() => solveSegment({
            run: freshRun(boot), name: 'sf3-l16-pit', boot,
            goals: [{ kind: 'reach-pit', pit: { tx: 13, ty: 4, x: 208, y: 64 } }],
        })).toThrow(SolverRefusal);
    });

    it('swordless L14: the chaser arm refuses on the missing sword without its stance scan; DETOUR then solves; with the sword it still solves', () => {
        // ⛓ fidelity L14 (the DETOUR rung) turned this arrival from a refusal into a solve:
        // KILL's SF3 refusal now shows as the trace's rejected `kill` row, ahead of `detour`.
        const boot = { level: 14, x: 160, y: 64 };
        const exit = exitToward(14, 15);
        const goals = [{ kind: 'reach-exit', exit: { x: exit.x, y: exit.y } }];
        const bare = freshRun(boot);
        const out = solveSegment({ run: bare, goals, name: 'sf3-l14', boot });
        expect(bare.level).toBe(15);
        const row = out.trace.rows.find((r) => r.strategy?.rung === 'detour');
        const kill = row.rejected.find((r) => r.option === 'kill');
        expect(JSON.stringify(kill)).toMatch(/chaser arm: this run holds no sword.*stance scan was not run \(SF3\)/s);
        const run = freshRun(boot, [{ level: 14, items: ['sword'] }]);
        solveSegment({ run, goals, name: 'sf3-l14-sword', boot });
        expect(run.level).toBe(15);
        expect(run.playerDeaths.length).toBe(0);
    });
});

describe('the `detour` deadline site — the DETOUR rung is bounded by the same hook', () => {
    it('`detour` is a named site, and a trip there refuses swordless L14 BY NAME (no hook: it solves)', () => {
        expect(DEADLINE_SITES).toContain('detour');
        const boot = { level: 14, x: 160, y: 64 };
        const exit = exitToward(14, 15);
        const goals = [{ kind: 'reach-exit', exit: { x: exit.x, y: exit.y } }];
        const tripAt = (n) => {
            let asked = 0;
            try {
                solveSegment({ run: freshRun(boot), goals, name: 'detour-deadline', boot,
                    shouldStop: (site) => site === 'detour' && ++asked > n });
            } catch (e) { return e; }
            return null;
        };
        // the first consult is before the via set is planned: nothing of the search runs
        const before = tripAt(0);
        expect(before).toBeInstanceOf(SolverRefusal);
        expect(before.message).toMatch(/reached before the DETOUR search, so it was not run/);
        expect(before.message).toMatch(/⏱ DEADLINE/);
        expect(before.deadline).toMatchObject({ tripped: true, first: 'detour' });
        // a later consult is before a preview: the rung reports the work it had done
        const during = tripAt(3);
        expect(during).toBeInstanceOf(SolverRefusal);
        expect(during.message).toMatch(/DETOUR search after 2 preview\(s\)/);
        expect(during.deadline).toMatchObject({ tripped: true, first: 'detour' });
        // a callback that bounds only the OTHER sites leaves the rung, and the solve, untouched
        const run = freshRun(boot);
        solveSegment({ run, goals, name: 'detour-other-sites', boot,
            shouldStop: (site) => site === 'block-route' });
        expect(run.level).toBe(15);
    });
});

describe('fidelity CHECKPOINTS — the FINE sites are opt-in, inert until they trip, and say what a trip does', () => {
    const DASH_ROOM = ['r9-solve-2', 0];

    it('opted in, a counter that never trips is byte-identical to no hook, and is asked `walk` too; opted out it never is', () => {
        const bare = solveRoom(...DASH_ROOM);
        const fine = counter(Number.MAX_SAFE_INTEGER);
        const coarse = counter(Number.MAX_SAFE_INTEGER);
        const a = solveRoom(...DASH_ROOM, { shouldStop: fine.shouldStop, fineCheckpoints: true });
        const b = solveRoom(...DASH_ROOM, { shouldStop: coarse.shouldStop });
        for (const other of [a, b]) {
            expect(other.keys).toEqual(bare.keys);
            expect(other.json).toBe(bare.json);
            expect('deadline' in other.out).toBe(false);
        }
        expect(fine.asked).toContain('walk');
        // the opt-out sequence is the opt-in one with the fine asks removed — nothing else moved
        expect(fine.asked.filter((x) => x !== 'walk' && x !== 'time')).toEqual(coarse.asked);
        expect(coarse.asked.every((x) => x === 'sword-dash')).toBe(true);
        // the drive is asked every WALK_CHECK_TICKS ticks: at least once per that many ticks walked
        expect(fine.asked.filter((x) => x === 'walk').length)
            .toBeGreaterThanOrEqual(Math.floor(bare.keys.length / WALK_CHECK_TICKS));
    });

    it('`fineCheckpoints` that is not a boolean is refused by name', () => {
        expect(() => solveRoom(...DASH_ROOM, { shouldStop: () => false, fineCheckpoints: 'yes' }))
            .toThrow(/fineCheckpoints must be a boolean/);
    });

    it('`walk`: a trip REFUSES the segment by name — at a walk\'s first attempt, and inside the drive — and latches', () => {
        const tripWalkAt = (n) => {
            const asked = [];
            try {
                solveRoom(...DASH_ROOM, { fineCheckpoints: true, shouldStop: (site) => {
                    asked.push(site);
                    return site === 'walk' && asked.filter((x) => x === 'walk').length > n;
                } });
            } catch (e) { return { e, asked }; }
            return { e: null, asked };
        };
        const first = tripWalkAt(0);
        expect(first.e).toBeInstanceOf(SolverRefusal);
        expect(first.e.message).toMatch(/at the `walk` site before .*corridor \(attempt 1\)/);
        expect(first.e.message).toMatch(/⏱ DEADLINE/);
        expect(first.e.deadline).toEqual({ tripped: true, first: 'walk', sites: { walk: 1 } });
        // the drive's own ask: every walk ask up to the last one passes, the last trips mid-drive
        const all = counter(Number.MAX_SAFE_INTEGER);
        solveRoom(...DASH_ROOM, { shouldStop: all.shouldStop, fineCheckpoints: true });
        const walks = all.asked.filter((x) => x === 'walk').length;
        const late = tripWalkAt(walks - 1);
        expect(late.e).toBeInstanceOf(SolverRefusal);
        expect(late.e.message).toMatch(/at the `walk` site after \d+ (tick\(s\) of the segment's drive|sample\(s\) of the corridor's danger probe)/);
        // latched: the tripping ask is the last `walk` ask the callback ever hears
        expect(late.asked.filter((x) => x === 'walk').length).toBe(walks);
    });

    it('`time`: the mover asks every DEFAULT_CHECK_EVERY expansions, a never-true hook leaves the certificate alone, a trip is a NEGATIVE named `deadline`', () => {
        const HOME = { x: 100000, y: 100000, vx: 0, vy: 0 };
        const search = (shouldStop) => findEarliestArrival({
            start: HOME, accept: (st) => st.x >= HOME.x + 8,
            heuristic: chebyshevHeuristic({ x: HOME.x + 8, y: HOME.y }),
            stepOpts: { terrainStateAt: () => 0, world: { width: 1e7, height: 1e7 } },
            limits: { maxTicks: 200, maxExpansions: 60000 }, shouldStop,
        });
        const bare = search(null);
        let asks = 0;
        const never = search(() => { asks += 1; return false; });
        expect(bare.ok).toBe(true);
        expect(JSON.stringify(never)).toBe(JSON.stringify(bare));
        expect(asks).toBe(Math.floor(bare.expansions / DEFAULT_CHECK_EVERY));
        expect(asks).toBeGreaterThan(1);
        let n = 0;
        const cut = search(() => ++n >= 2);
        expect(cut.ok).toBe(false);
        expect(cut.expansions).toBe(2 * DEFAULT_CHECK_EVERY);
        expect(cut.bound).toMatch(/^deadline after 500 expansion\(s\), asked every 250$/);
    });

    it('`time` in a solve: bare L6 from (208,32) runs the TIME rung\'s search; a trip there FALLS THROUGH to BAIT, and the climb says why', () => {
        const boot = { level: 6, x: 208, y: 32 };
        const goals = [{ kind: 'reach-exit', exit: { x: 32, y: 0 } }];
        // ⛓ wave-12 harvest: pinned with `baitForecast` OFF — ON (the shipped default since then) moves the bait stance for
        // bob@112,48 to (120,24), and the nested climb's aim is then 51 px away, so the TIME rung's search (the site this
        // row trips) is not reached. The row is about the site, not the bait.
        const tripTimeAt = (n) => {
            const asked = [];
            try {
                withBaitForecast(false, () => solveSegment({ run: freshRun(boot), goals, name: 'time-deadline', boot, fineCheckpoints: true,
                    shouldStop: (site) => {
                        asked.push(site);
                        return site === 'time' && asked.filter((x) => x === 'time').length > n;
                    } }));
            } catch (e) { return { e, asked }; }
            return { e: null, asked };
        };
        const entry = tripTimeAt(0);
        expect(entry.e).toBeInstanceOf(SolverRefusal);
        expect(entry.e.message).toMatch(/time: deadline — .*before the TIME rung's search, so it was not run/);
        expect(entry.e.message).toMatch(/bait \(bob@112,48\)/); // the ladder went on past TIME
        expect(entry.e.deadline).toEqual({ tripped: true, first: 'time', sites: { time: 1 } });
        const inside = tripTimeAt(2);
        expect(inside.e.message).toMatch(/time: the search returned a NEGATIVE.*deadline after 500 expansion\(s\), asked every 250/);
        expect(inside.asked.filter((x) => x === 'time').length).toBe(3);
        // (opted out, `time` is never asked: the first row of this block. Untripped, this search
        // runs ~13 s with no ask — the stretch the site exists for, so it is not re-run here.)
    }, 60000);

    it('`detour` in its via set: opted in, the first ask after the rung\'s own refuses it with the legs it had planned', () => {
        const boot = { level: 14, x: 160, y: 64 };
        const exit = exitToward(14, 15);
        const goals = [{ kind: 'reach-exit', exit: { x: exit.x, y: exit.y } }];
        const tripAt = (n, fineCheckpoints) => {
            let asked = 0;
            try {
                solveSegment({ run: freshRun(boot), goals, name: 'detour-via-deadline', boot, fineCheckpoints,
                    shouldStop: (site) => site === 'detour' && ++asked > n });
            } catch (e) { return e; }
            return null;
        };
        // the via SET is built ahead of the loop only without DETOUR_LAZY_VIAS (which plans each via as the loop comes to it)
        const via = withDetourLazyVias(false, () => tripAt(5, true));
        expect(via).toBeInstanceOf(SolverRefusal);
        expect(via.message).toMatch(/while the DETOUR search built its via set, after 4 leg\(s\)/);
        expect(via.deadline).toMatchObject({ tripped: true, first: 'detour' });
        // opted out, the same counter is asked only by the loop (SF2's row above, unchanged)
        expect(withDetourLazyVias(false, () => tripAt(3, false)).message).toMatch(/DETOUR search after 2 preview\(s\)/);
    }, 60000);
});

/**
 * ⛓ FIDELITY CHECKPOINTS, the kill-chaser stance scan (asked for by the JS arc's
 * recalibration: L12's sphere-2.2 leg ran 663 s ask-free inside ONE derivation's
 * per-cell `corridorPlans`). Driven one layer in, as slice 12b′'s rows drive it:
 * L14's boot, six real bobs, `bob@32,32` (its derived stance (40,24), 106 t; (40,56)/115 before the wave-14 flip of
 * `strikeIframeLapse`, ⚖ user 2026-10-12 — fidelity FLIP14).
 */
describe('the kill-chaser stance scan asks once per cell (opt-in)', () => {
    const l14 = () => createLevelRun({
        levelSource, boot: { level: 14, x: 160, y: 64 }, noclip: false, noHazards: [],
        noDamage: false, grants: [], persistence: [], despawn: [], equips: [],
        pins: ['dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] },
        rng: null, seam: { items: { hasSword: true } }, roles: ROLES,
    });
    const derive = () => {
        const run = l14();
        const body = run.strikeBodies.find((b) => b.id === 'bob@32,32');
        return deriveKillByChaser(run, { ...body }, new Set(),
            { aim: null, allowTeleporter: null, tolerance: DEFAULT_TOLERANCE });
    };
    const counter = (tripAt = Infinity) => {
        const asks = [];
        return { asks, shouldStop: (site) => { asks.push(site); return asks.length >= tripAt; } };
    };

    it('untripped, opted out: one ask (the entry), the stance unchanged; opted in: one ask per cell and per candidate, the stance unchanged', () => {
        const bare = derive();
        expect(bare.stance).toEqual({ x: 40, y: 24 });
        const coarse = counter();
        const outCoarse = withSolveDeadline({ shouldStop: coarse.shouldStop }, derive);
        expect(coarse.asks).toEqual(['kill-chaser']);
        expect([outCoarse.stance, outCoarse.ticks]).toEqual([bare.stance, bare.ticks]);
        const fine = counter();
        const outFine = withSolveDeadline({ shouldStop: fine.shouldStop, fineCheckpoints: true }, derive);
        expect(fine.asks.every((x) => x === 'kill-chaser')).toBe(true);
        expect(fine.asks.length).toBeGreaterThan(2);
        expect([outFine.stance, outFine.ticks]).toEqual([bare.stance, bare.ticks]);
    });

    it('a trip at the 2nd ask (the first scanned cell) refuses the rung by name, the scan cut', () => {
        const c = counter(2);
        const out = withSolveDeadline({ shouldStop: c.shouldStop, fineCheckpoints: true }, derive);
        expect(out.stance).toBeNull();
        expect(out.why).toMatch(/reached during this rung's stance scan, after 0 cell\(s\)/);
        expect(out.deadline).toMatchObject({ first: 'kill-chaser' });
    });
});

/**
 * jsRuntimeArrivalOnDoor — an ARRIVAL that stands the player INSIDE the goal's
 * teleporter (solver-walk S5; plan `seedling-js-solver-walk-plan.md` §3 S5,
 * §1.3's "L3 r8c6: both the walker and the solver stall on the spawn cell").
 *
 * A teleporter fires only on an ENTRY (`Teleporter.check()` latches the one a
 * boot stands on; `playerPhysicsV2.updateTeleporters` clears it the tick the box
 * is off). A walk to a point the player already stands on is zero-length, so
 * the walker steps OFF to the nearest standable cell clear of every teleporter
 * and back ON. ⛓ STEP-OFF RETIRE — the solver mode no longer hands the latched
 * phase to the walker: `solverGoalFor` maps the latched door to its plain
 * `reach-exit`, and `solveSegment` steps off and walks back itself (fidelity
 * STEP-OFF, a `step-off` verb); the walker steps off only on a tick IT drives.
 *
 * The rows are DERIVED from the committed presets: every Seedling vanilla
 * arrival the region binding resolves (`resolveArrivalSpawn`, the return-spawn
 * table) is booted and its latch read (`initialLatch` at `spawnFromBoot`, the
 * model's own). `ARRIVALS_ON_A_DOOR` must name exactly that set, so a new preset
 * that lands on a door enrols here and fails until it is classified.
 *
 * ── THE MUTATION LIST (run during development, each row's catcher named) ──
 *
 *   m1 resolve ignores the latch (no step-off)
 *        -> every 'crosses' row and the L3 round trip red (stalls on the door)
 *   m2 a step-off candidate need not END on its cell (the planner's snap)
 *        -> 'a CLOSED pocket fails by name' reds (L3 walks to the off-map
 *           (104,152), which the planner snaps back onto the door)
  *   m3 the walker hand-off back on (`solverGoalFor` answers a latched exit
 *      `{walker}`, S5's arm)
 *        -> 9 red (measured; the base's walker + solver, or only the solver's
 *           arm put back): every solver-ON 'crosses' row (5), the L3 round
 *           trip, both solver-ON closed rows and the mapping row (the walker
 *           steps off: `stepOffs` 1, the solve is a bare `walk`, no decline)
 *   (an explicit "the step-off box overlaps no teleporter" filter was DEAD:
 *   `isWalkableTile` with no teleporter allowed refuses every teleporter cell —
 *   measured over every door of the map, none differs. The row
 *   'no step-off cell overlaps a teleporter' keeps that property pinned.)
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createJsRuntime } from './jsRuntimeCore.js';
import { WALK_STATES, stepOffPoint } from './jsRuntimeWalker.js';
import { replayShadow, runDigest, solverGoalFor } from './jsRuntimeSolver.js';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { initialLatch, playerBoxAt } from './playerPhysicsV2.js';
import { spawnFromBoot } from './playerPhysicsV1.js';
import { rectsOverlap, TILE_SIZE } from './levelWorld.js';
import { returnSpawnTable } from '../flashPanel/seedlingReturnSpawns.js';
import { playedRoomsOf } from '../../../scripts/procgen/seedlingPlayedRooms.js';
import { resolveArrivalSpawn } from '../flashPanel/seedlingRegionBinding.js';
import { IDLE_REASK_CAP_TICKS, withDeclineIdleReask } from './declineIdleReask.js';

/** These rows pin a refusal's OWN outcome, at once; ON (the default) it comes after the idle re-asks (`declineIdleReask.test.js`). */
const reaskOff = (fn) => withDeclineIdleReask(false, fn);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const MAP = readJson('frontend/modules/flashPanel/atlases/seedling-map.json');
const SRC = levelSourceFromAtlas(indexLevels(MAP));
const RETURNS = returnSpawnTable(MAP);
const SETTLED = [WALK_STATES.DONE, WALK_STATES.FAILED];

/**
 * Every committed arrival that boots LATCHED on a door, by `level|x|y` (the
 * arrival's OEL spawn), and what the bot does there. `crosses`: steps off and
 * back on, solver ON and OFF. `closed`: no standable cell rings the door — a
 * named refusal at once. Every one is a GAME landing (the atlas compiler's
 * `arrivalSpawn`: a door tile is a spawn only where a game link lands on it).
 * ⛓ The rules arc's arrival-spawns change moved the binding's fallbacks off the
 * doors the game never lands on: `34|128|0` (lock), `43|144|64` and
 * `100|288|96` (pit), `58|80|16` (deactivated), and ⚖ L101/L106/L109 — those
 * three door tiles live on below as STAGED boots.
 */
const ARRIVALS_ON_A_DOOR = {
    '3|96|128': 'closed',        // L11 → L3: the pocket under breakablerock@96,112 (bare); the round trip below opens it
    '37|576|144': 'closed',      // L97's stairs → L37: ringed by lava (the solver's NAME: `hazard-floor`, below)
    '87|432|304': 'crosses',
    '102|224|96': 'crosses',
    '3|0|64': 'crosses',         // L111 → L3's west exit, in the DELIVERED rooms only (`rules-l3-west-shift`)
};

/**
 * STAGED boots on a door tile no committed arrival lands on any more (the ⚖
 * L101/L106/L109 move, rules arc 2026-10-04: (96,16)→(96,0), (64,48)→(48,48),
 * (160,48)→(144,48)). Not arrivals — they stay because each is a step-off over
 * different geometry than the two natural witnesses. A row here that a committed
 * arrival lands on again belongs in ARRIVALS_ON_A_DOOR (pinned below).
 */
const STAGED_ON_A_DOOR = ['101|96|16', '106|64|48', '109|160|48'];

/**
 * One booted world per level. The latch is geometry (`initialLatch`), so any
 * arrival that boots the level serves; an arrival whose own first tick HALTS
 * (L112's Owl `rng.split`, a J3 HALT-roster row) does not condemn the level —
 * the next arrival is tried. Null only while no arrival of it has booted.
 */
const worlds = new Map();
const worldKey = (level, doc) => `${doc === MAP ? 'built-in' : 'delivered'}|${level}`;
function worldOf(level, x, y, doc = MAP) {
    const k = worldKey(level, doc);
    if (!worlds.get(k)) {
        const rt = createJsRuntime();
        rt.setVanilla(doc);
        rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
        rt.tick();
        worlds.set(k, rt.run && rt.halted === null ? rt.run.world : null);
    }
    return worlds.get(k);
}

/**
 * Every Seedling vanilla arrival of every committed preset: `{key, preset, region, exitId, level, x, y, doc}`. This file's
 * rooms are the built-in map (`doc` = MAP). ⛓ rules-l3-app-landing: a preset that DELIVERS changed rooms lands the
 * player where those say (`playedRoomsOf`, the panel's own load); an arrival they move is ALSO enrolled, on them.
 */
async function committedArrivals() {
    const out = [];
    const dir = join(ROOT, 'frontend/presets');
    for (const preset of readdirSync(dir)) {
        const f = join(dir, preset, 'AP_1/AP_1_rules.json');
        if (!existsSync(f)) continue;
        const rules = JSON.parse(readFileSync(f, 'utf8'));
        const side = rules.preset_sidecars?.['1'] ?? {};
        const played = rules.region_atlas ? await playedRoomsOf(rules) : null;
        for (const [region, v] of Object.entries(side)) {
            const pl = v?.playable_payload;
            if (!pl || pl.gameId !== 'seedling' || pl.generated) continue;
            for (const ex of pl.exits ?? []) {
                const s = resolveArrivalSpawn(pl, { exit_id: ex.exit_id }, RETURNS);
                const enrol = (at, doc) => out.push({ key: `${at.level}|${at.x}|${at.y}`, preset, region, exitId: ex.exit_id, payload: pl, doc, ...at });
                if (s) enrol(s, MAP);
                const d = played?.set ? resolveArrivalSpawn(pl, { exit_id: ex.exit_id }, played.returnSpawns) : null;
                if (d && (d.x !== s?.x || d.y !== s?.y)) enrol(d, played.mapDoc);
            }
        }
    }
    return out;
}

/** A runtime booted at an OEL spawn, optionally with items. */
function bootAt(level, x, y, items = [], doc = MAP) {
    const rt = createJsRuntime();
    rt.setVanilla(doc);
    if (items.length) rt.queueItems(items.map((p) => ({ class: 'Main', property: p, value: true })));
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [level, x, y] }]);
    rt.tick();
    return rt;
}

/** Walk `goal` with the solver ON or OFF until it settles; the crossings seen. */
function walk(rt, goal, solver, maxTicks = 3000) {
    rt.playback.setSolverWalk(solver);
    expect(rt.playback.walkTo(goal)).toEqual({ ok: true });
    rt.playback.play();
    const crossings = [];
    let t = 0;
    for (; t < maxTicks && !SETTLED.includes(rt.playback.state); t += 1) {
        const out = rt.tick();
        if (out.crossing) crossings.push(out.crossing);
    }
    return { crossings, ticks: t };
}

/** The door the run stands latched on, as an exit goal over its tile. */
function latchedDoorGoal(rt) {
    const [index] = [...rt.run.state.latched];
    const tp = rt.run.world.teleporters[index];
    return { tp, goal: { kind: 'exit', level: rt.run.level, tiles: [[Math.floor(tp.x / TILE_SIZE), Math.floor(tp.y / TILE_SIZE)]] } };
}

const ARRIVALS = await committedArrivals();
const ON_A_DOOR = new Map();
const HALTED = new Set();
for (const a of ARRIVALS) worldOf(a.level, a.x, a.y, a.doc);
for (const a of ARRIVALS) {
    const world = worlds.get(worldKey(a.level, a.doc));
    if (!world) { HALTED.add(a.level); continue; }
    const spawn = spawnFromBoot(a);
    if (initialLatch(world, spawn.x, spawn.y).size > 0 && !ON_A_DOOR.has(a.key)) ON_A_DOOR.set(a.key, a);
}

/** The rooms an arrival (or a STAGED boot) is played on. */
const docOf = (key) => ON_A_DOOR.get(key)?.doc ?? MAP;

describe('S5 — the committed arrivals that land ON a door (derived)', () => {
    it('the set is exactly ARRIVALS_ON_A_DOOR (a new one enrols here)', () => {
        expect(ARRIVALS.length).toBeGreaterThan(200);
        expect([...ON_A_DOOR.keys()].sort()).toEqual(Object.keys(ARRIVALS_ON_A_DOOR).sort());
    });
    it('every STAGED door boot is staged: no committed arrival lands on it, and it does boot latched', () => {
        const committed = new Set(ARRIVALS.map((a) => a.key));
        for (const key of STAGED_ON_A_DOOR) {
            expect(committed.has(key), key).toBe(false);
            const [level, x, y] = key.split('|').map(Number);
            expect(bootAt(level, x, y).run.state.latched.size, key).toBe(1);
        }
    });
    // ⛓ Swim R4 modelled L40's IceTurret: L40 left this set (it was [40, 112]).
    // ⛓ seedling-js-boot-rng-clock: L112 left this set too (it was [112]). A JS room boot now DECLARES its stream
    // (`JS_BOOT_RNG`: a live seed, `split: true`), so the Owl's premises hold at an L112 boot and its first tick runs.
    it('every level a committed arrival names boots (L112, the Owl, too, since the JS boot declares its stream)', () => {
        expect([...HALTED].sort((a, b) => a - b)).toEqual([]);
    });
});

describe('S5 — step off and back on: the bot crosses from the arrival', () => {
    const natural = Object.entries(ARRIVALS_ON_A_DOOR).filter(([, kind]) => kind === 'crosses').map(([k]) => k);
    const crossing = [...natural, ...STAGED_ON_A_DOOR];
    for (const key of crossing) {
        for (const solver of [false, true]) {
            it(`${key}${STAGED_ON_A_DOOR.includes(key) ? ' (STAGED)' : ''} → the latched door, solver ${solver ? 'ON' : 'OFF'}`, () => {
                const [level, x, y] = key.split('|').map(Number);
                const rt = bootAt(level, x, y, [], docOf(key));
                const { tp, goal } = latchedDoorGoal(rt);
                const { crossings } = walk(rt, goal, solver);
                expect(rt.playback.state, rt.playback.reason).toBe(WALK_STATES.DONE);
                expect(crossings).toHaveLength(1);
                expect(crossings[0]).toMatchObject({ from: level, x: tp.x, y: tp.y });
                // ⛓ STEP-OFF RETIRE — the walker steps off only when IT drives (solver OFF).
                expect(rt.playback.stats.stepOffs).toBe(solver ? 0 : 1);
                expect(rt.halted).toBeNull();
                expect(rt.deaths).toHaveLength(0);
                // The live run is still its own session's tape replayed.
                expect(runDigest(replayShadow(rt.session, docOf(key) === MAP ? SRC : levelSourceFromAtlas(indexLevels(docOf(key)))))).toBe(runDigest(rt.run));
                const s = rt.playback.solverStats;
                if (solver) {
                    // The step-off AND the walk back are the solver's: one plan from the arrival.
                    expect(s.declines).toBe(0);
                    expect(s.refutations).toBe(0);
                    expect(s.solves).toBe(1);
                    expect(s.lastSolve).toMatchObject({ level, goal: { kind: 'reach-exit', exit: { x: tp.x, y: tp.y } },
                        verbs: ['step-off', 'walk'] });
                    expect(s.played).toBe(s.lastSolve.keys);
                } else {
                    expect(s.solves).toBe(0);
                }
            });
        }
    }

    it('no step-off cell overlaps a teleporter, and each is off its own door', () => {
        for (const key of crossing) {
            const [level, x, y] = key.split('|').map(Number);
            const rt = bootAt(level, x, y, [], docOf(key));
            const [index] = [...rt.run.state.latched];
            const p = stepOffPoint(rt.run, index);
            expect(p, key).not.toBeNull();
            const box = playerBoxAt(p.x, p.y);
            expect(rt.run.world.teleporters.some((tp) => rectsOverlap(box, tp.rect)), key).toBe(false);
        }
    });

    it('L3 r8c6 — the vanilla round trip: break the rock, L11, back into the pocket, step off and back on (solver OFF and ON)', () => {
        for (const solver of [false, true]) {
            // L4 → L3 lands in the main room; the solver breaks breakablerock@96,112 to reach the pocket's door.
            const rt = bootAt(3, 112, 48, ['hasSword']);
            const toL11 = { kind: 'exit', level: 3, tiles: [[6, 8]] };
            const first = walk(rt, toL11, true);
            expect(first.crossings.map((c) => [c.from, c.to])).toEqual([[3, 11]]);
            expect(rt.playback.solverStats.lastSolve.verbs).toContain('break');
            // L11's only door lands back ON L3's (96,128) door: latched.
            const back = walk(rt, { kind: 'exit', level: 11, tiles: [[2, 0]] }, solver);
            expect(back.crossings.map((c) => [c.from, c.to])).toEqual([[11, 3]]);
            expect(rt.run.level).toBe(3);
            expect([...rt.run.state.latched]).toEqual([2]);
            const solvesBefore = rt.playback.solverStats.solves;
            // The arrival: step off (the rock is gone — (104,120) is floor) and back on.
            const { crossings } = walk(rt, toL11, solver);
            expect(rt.playback.state, rt.playback.reason).toBe(WALK_STATES.DONE);
            expect(crossings.map((c) => [c.from, c.to, c.x, c.y])).toEqual([[3, 11, 96, 128]]);
            expect(rt.playback.stats.stepOffs).toBe(solver ? 0 : 1);
            expect(rt.deaths).toHaveLength(0);
            expect(runDigest(replayShadow(rt.session, SRC))).toBe(runDigest(rt.run));
            if (solver) {
                expect(rt.playback.solverStats.solves).toBe(solvesBefore + 1);
                expect(rt.playback.solverStats.lastSolve).toMatchObject({ level: 3, verbs: ['step-off', 'walk'] });
            }
        }
    });
});

/** What the SOLVER names each closed arrival (`SolverRefusal.obstacle`): a walled pocket, or a floor the item would open. */
const SOLVER_OBSTACLE = {
    '3|96|128': { kind: 'closed' },
    '37|576|144': { kind: 'hazard-floor', floors: ['lava'] },
};

describe('S5 — a closed pocket fails by NAME, at once (no 1800-tick stall, no solve)', () => {
    it('with the idle re-asks ON (the default): the same named failure, at the schedule\'s last offset, the player never moved', () => {
        const rt = bootAt(3, 96, 128);
        const { goal } = latchedDoorGoal(rt);
        const at = { x: rt.run.state.x, y: rt.run.state.y };
        const { ticks } = withDeclineIdleReask(true, () => walk(rt, goal, true));
        expect(rt.playback.state).toBe(WALK_STATES.FAILED);
        expect(ticks).toBeLessThan(IDLE_REASK_CAP_TICKS);
        expect(rt.playback.reason).toMatch(/; the solver declined: .*closed — the run stands LATCHED on/);
        expect(rt.playback.solverStats).toMatchObject({ solves: 0, declines: 1 });
        expect(rt.run.state).toMatchObject(at);
    });

    // ⛓ STEP-OFF RETIRE — solver ON, the SOLVER is asked first and refuses by its own name
    // (`closed — the run stands LATCHED …`: one decline, no plan); the walker then fails by its own.
    for (const key of Object.entries(ARRIVALS_ON_A_DOOR).filter(([, k]) => k === 'closed').map(([k]) => k)) {
        for (const solver of [false, true]) {
            it(`${key}, solver ${solver ? 'ON' : 'OFF'}`, () => reaskOff(() => {
                const [level, x, y] = key.split('|').map(Number);
                const rt = bootAt(level, x, y);
                const { tp, goal } = latchedDoorGoal(rt);
                const { ticks } = walk(rt, goal, solver);
                expect(rt.playback.state).toBe(WALK_STATES.FAILED);
                expect(ticks).toBeLessThanOrEqual(1);
                const walkerSaid = `level ${level}: the run stands latched on the teleporter at `
                    + `(${tp.x}, ${tp.y}) and no cell next to it can be walked to — a crossing needs the player `
                    + 'to step off it and back on';
                expect(rt.playback.solverStats.solves).toBe(0);
                if (solver) {
                    expect(rt.playback.solverStats.declines).toBe(1);
                    expect(rt.playback.reason.startsWith(`${walkerSaid}; the solver declined: `), rt.playback.reason).toBe(true);
                    expect(rt.playback.reason).toMatch(new RegExp(`closed — the run stands LATCHED on (teleporter|stairs)@${tp.x},${tp.y} `
                        + `in level ${level}`));
                    // ⛓ SLOTS CONSUMER — pinned on the refusal's NAME (fidelity STEPOFF2's `obstacle.kind`).
                    expect(rt.playback.solverStats.lastDeclineObstacle).toMatchObject(SOLVER_OBSTACLE[key]);
                } else {
                    expect(rt.playback.reason).toBe(walkerSaid);
                    expect(rt.playback.solverStats.declines).toBe(0);
                }
            }));
        }
    }
});

describe('S5 — the solver goal mapping', () => {
    it('⛓ STEP-OFF RETIRE — an exit resolved LATCHED (or as the walker\'s step-off) maps to the door\'s reach-exit, as off the door', () => {
        const rt = bootAt(87, 432, 304);
        const { tp } = latchedDoorGoal(rt);
        const index = rt.run.world.teleporters.indexOf(tp);
        const goal = { kind: 'exit', level: 87, tiles: [[27, 19]] };
        const door = { goal: { kind: 'reach-exit', exit: { x: tp.x, y: tp.y } } };
        expect(solverGoalFor(goal, { run: rt.run, resolved: { target: { x: 0, y: 0 }, allowTeleporter: index, latched: {} } })).toEqual(door);
        expect(solverGoalFor(goal, { run: rt.run, resolved: { target: { x: 0, y: 0 }, allowTeleporter: index, stepOff: true } })).toEqual(door);
        expect(solverGoalFor(goal, { run: rt.run, resolved: { allowTeleporter: index } })).toEqual(door);
    });
});

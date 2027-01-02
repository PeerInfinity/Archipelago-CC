/**
 * seedlingDemo/hammerOrbitFloor.slow.test — ⛓ SEEDLING HAMMER-PHASE ORBIT-FLOOR (`ORBIT_FLOOR_CLEAR`, ON): the circle round a
 * soldier keeps off pits.
 *
 * `fixtures/orbit-floor/walk.json` is one recorded ask of a game with items and doors shuffled: Level 28's way to Level 30,
 * with a soldier across a floor of pits. `opened` is the start of its plan, up to the tick the way to the soldier is open.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as BOT from './solverBot.js';
import { deadlyFloorAt, plannerObstacleAt } from './botDriverV2.js';
import { replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const WALK = JSON.parse(readFileSync(new URL('./fixtures/orbit-floor/walk.json', import.meta.url), 'utf8'));
const ATLAS = atlasLevelSource();
/** The rooms the game was played in: the atlas's, with the recorded room's own AP items in the places they replace. */
const rooms = (level) => {
    const room = ATLAS(level);
    if (level !== WALK.level) return room;
    const at = (e) => WALK.apItems.find((a) => a.x === e.x && a.y === e.y);
    return { ...room, entities: room.entities.map((e) => at(e) ?? e) };
};
const ticks = (rows) => rows.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : [])));
const start = (extra = []) => replayTape({ staging: structuredClone(WALK.staging), levelSource: rooms,
    perTick: [...ticks(WALK.keys), ...ticks(extra)], capabilities: WALK.capabilities, scratchPersistence: true });
const hits = (run) => (run.ledger('playerHits') ?? []).length + (run.ledger('playerDeaths') ?? []).length;
const soldier = (run) => run.entities('chasers').find((c) => c.tag === 'bobsoldier');

/** One orbit candidate played from the opened way: how it ends, and whether the player ever stood on a pit. */
function orbit(enabled, cand) {
    return BOT.withOrbitFloorClear(enabled, () => {
        const run = start(WALK.opened);
        const { id } = soldier(run);
        const before = hits(run);
        const strike = BOT.strikePolicyFor(run, {});
        let pit = false;
        for (let i = 0; i < BOT.ORBIT_KILL.ticks; i += 1) {
            const held = BOT.orbitKillPolicy(run, id, cand, strike);
            if (held === null) return { end: 'killed', pit };
            run.advance(held);
            pit ||= deadlyFloorAt(run.world, run.state.x, run.state.y, BOT.solverPlanOpts(run, new Set()));
            if (hits(run) !== before) return { end: 'hit', pit };
        }
        return { end: 'bound', pit };
    });
}

describe('ORBIT_FLOOR_CLEAR', () => {
    it('ships ON, the env channel carries it, and the wrapper toggles it', () => {
        expect(BOT.ORBIT_FLOOR_CLEAR_DEFAULT).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_ORBIT_FLOOR_CLEAR');
        const was = BOT.ORBIT_FLOOR_CLEAR.enabled;
        expect(BOT.withOrbitFloorClear(!was, () => BOT.ORBIT_FLOOR_CLEAR.enabled)).toBe(!was);
        expect(BOT.ORBIT_FLOOR_CLEAR.enabled).toBe(was);
    });

    it('`deadlyFloorAt` says what the planner says of a pit, over the whole room', () => {
        const run = start();
        const opts = { ...BOT.solverPlanOpts(run, new Set()), avoidVolumes: false };
        let pits = 0;
        for (let y = 8; y < (run.world.height - 1) * 16; y += 4) {
            for (let x = 8; x < (run.world.width - 1) * 16; x += 4) {
                const planner = plannerObstacleAt(run.world, x, y, null, opts);
                const floor = deadlyFloorAt(run.world, x, y, opts);
                if (planner === null) expect(floor).toBe(false);
                if (planner?.kind === 'pit' || planner?.kind === 'lethal-terrain') { pits += 1; expect(floor).toBe(true); }
            }
        }
        expect(pits).toBeGreaterThan(0);
    });

    it('OFF every try walks into a pit; ON none does, and one kills the soldier with no hit', () => {
        const all = (enabled) => BOT.ORBIT_KILL_CANDIDATES.slice(0, 8).map((c) => orbit(enabled, c));
        for (const o of all(false)) expect(o).toEqual({ end: 'hit', pit: true });
        const on = all(true);
        expect(on.some((o) => o.pit)).toBe(false);
        expect(on.some((o) => o.end === 'killed')).toBe(true);
    }, 120000);

    it('the recorded ask is solved with no hit, and the plan reaches the next room', () => {
        const a = BOT.withOrbitFloorClear(true, () => solveAnytime({ live: { digest: runDigest(start()) },
            staging: structuredClone(WALK.staging), perTick: ticks(WALK.keys), levelSource: rooms, solverGoal: WALK.goal,
            name: 'orbit-floor', capabilities: WALK.capabilities, scratchPersistence: true }));
        expect(a.ok).toBe(true);
        const run = start();
        const before = hits(run);
        for (const k of a.plan.solution) run.advance(new Set(k));
        expect(run.level).not.toBe(WALK.level);
        expect(hits(run)).toBe(before);
    }, 120000);
});

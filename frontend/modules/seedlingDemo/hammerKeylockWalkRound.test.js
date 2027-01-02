/**
 * seedlingDemo/hammerKeylockWalkRound.test — ⛓ SEEDLING HAMMER-PHASE KLWR (`KEYLOCK_WALK_ROUND`, ON): a slower chaser beside
 * a key lock is walked round while the lock fades.
 *
 * `fixtures/keylock-walk-round/walk.json` is one recorded ask of a shuffled game: Level 12's chest with Fire, Torch and the
 * Red Key held and no weapon, `puncher@416,256` beside the red locks.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { WALK_ROUND, beamWalk, distanceAt, distanceFlood, latticeWindow } from './keylockWalkRound.js';
import * as BOT from './solverBot.js';
import { replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const WALK = JSON.parse(readFileSync(new URL('./fixtures/keylock-walk-round/walk.json', import.meta.url), 'utf8'));
const ATLAS = atlasLevelSource();
/** The rooms the game was played in: the atlas's, with the recorded room's own AP items in the places they replace. */
const rooms = (level) => {
    const room = ATLAS(level);
    if (level !== WALK.level) return room;
    const at = (e) => WALK.apItems.find((a) => a.x === e.x && a.y === e.y);
    return { ...room, entities: room.entities.map((e) => at(e) ?? e) };
};
const keys = () => WALK.keys.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : [])));
const start = () => replayTape({ staging: structuredClone(WALK.staging), levelSource: rooms, perTick: keys(),
    capabilities: WALK.capabilities, scratchPersistence: true });
/** The page's own ask, solved on from the keys already played. */
const solve = () => solveAnytime({ live: { digest: runDigest(start()) }, staging: structuredClone(WALK.staging), perTick: keys(),
    levelSource: rooms, solverGoal: WALK.goal, name: 'keylock-walk-round', capabilities: WALK.capabilities, scratchPersistence: true });
const hits = (run) => (run.ledger('playerHits') ?? []).length;

describe('KEYLOCK_WALK_ROUND', () => {
    it('ships ON, the env channel carries it, and the wrapper toggles it', () => {
        expect(BOT.KEYLOCK_WALK_ROUND_DEFAULT).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_KEYLOCK_WALK_ROUND');
        const was = BOT.KEYLOCK_WALK_ROUND.enabled;
        expect(BOT.withKeylockWalkRound(!was, () => BOT.KEYLOCK_WALK_ROUND.enabled)).toBe(!was);
        expect(BOT.KEYLOCK_WALK_ROUND.enabled).toBe(was);
    });

    it('the recorded chest: refused OFF; ON it is reached with no hit, and the body is alive', () => {
        const off = BOT.withKeylockWalkRound(false, solve);
        expect(off.ok).toBe(false);
        BOT.resetKeylockWalkRoundCounts();
        const on = BOT.withKeylockWalkRound(true, solve);
        expect(on.ok).toBe(true);
        expect(BOT.KEYLOCK_WALK_ROUND_COUNTS.asks.filter((a) => a.kept)).toHaveLength(1);
        const run = start();
        const before = hits(run);
        for (const k of on.plan.solution) run.advance(new Set(k));
        expect(hits(run)).toBe(before);
        expect(run.entities('openActivators').has('bosslock@432,240')).toBe(true);
        expect(run.entities('chasers').find((c) => c.id === 'puncher@416,256')?.hits).toBe(0);
    }, 60000);

    it('the walking pace is measured, and the puncher is slower', () => {
        expect(BOT.walkPace()).toBeGreaterThan(1);
        expect(BOT.walkPace()).toBeLessThan(3);
    });
});

describe('the search', () => {
    const at = { x: 128, y: 128 };
    // a wall at x 128 to 136 with one gap at y 200 to 208
    const isFree = (x, y) => !(x > 128 && x < 136) || (y > 200 && y < 208);

    it('the flood goes round a wall, and a cell off the window is infinitely far', () => {
        const w = latticeWindow(at, isFree);
        const d = distanceFlood(w, 160, 128);
        expect(distanceAt(w, d, 158, 130)).toBeLessThan(2 * WALK_ROUND.cell);
        expect(distanceAt(w, d, 100, 128)).toBeGreaterThan(150);
        expect(distanceAt(w, d, 9999, 0)).toBe(Infinity);
    });

    const walker = { mark: () => {}, asks: () => false, group: () => '',
        step: (st, held) => ({ x: st.x + (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), y: st.y + (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0) }),
        rank: (n) => Math.hypot(n.st.x - 40, n.st.y - 20), done: (n) => n.st.x >= 40 };

    it('the keys of a found walk, played, end where the node stands, and no step of it is unsafe', () => {
        const safe = (n) => !(n.st.x > 15 && n.st.x < 25 && n.st.y < 12);
        const [end] = beamWalk({ st: { x: 0, y: 0 }, bodies: null }, 200, { ...walker, safe });
        let st = { x: 0, y: 0 };
        for (const k of end.keys) { expect(safe({ st })).toBe(true); st = walker.step(st, k); }
        expect(st).toEqual(end.st);
        expect(st.x).toBe(40);
    });

    it('answers nothing when it is stopped, when nothing is safe, and past its bound', () => {
        const root = { st: { x: 0, y: 0 }, bodies: null };
        expect(beamWalk(root, 200, { ...walker, safe: () => true, asks: () => true })).toEqual([]);
        expect(beamWalk(root, 200, { ...walker, safe: () => false })).toEqual([]);
        expect(beamWalk(root, 16, { ...walker, safe: () => true })).toEqual([]);
    });
});

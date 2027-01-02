/**
 * seedlingDemo/hammerFireRockRoute.test — ⛓ SEEDLING HAMMER-PHASE FIRE-ROCK-ROUTE (`FIRE_ROCK_ROUTE`, ON): a block's route
 * may break a rock with Fire.
 *
 * `fixtures/fire-rock-route/walk.json` is one recorded ask of an items-shuffled game: Level 15's way down with Fire and Torch
 * held, where the block reaches its button only past two breakable rocks.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as BOT from './solverBot.js';
import { replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const WALK = JSON.parse(readFileSync(new URL('./fixtures/fire-rock-route/walk.json', import.meta.url), 'utf8'));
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
    levelSource: rooms, solverGoal: WALK.goal, name: 'fire-rock-route', capabilities: WALK.capabilities, scratchPersistence: true });
const hits = (run) => (run.ledger('playerHits') ?? []).length;

describe('FIRE_ROCK_ROUTE', () => {
    it('ships ON, the env channel carries it, and the wrapper toggles it', () => {
        expect(BOT.FIRE_ROCK_ROUTE_DEFAULT).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_FIRE_ROCK_ROUTE');
        const was = BOT.FIRE_ROCK_ROUTE.enabled;
        expect(BOT.withFireRockRoute(!was, () => BOT.FIRE_ROCK_ROUTE.enabled)).toBe(!was);
        expect(BOT.FIRE_ROCK_ROUTE.enabled).toBe(was);
    });

    it('the recorded exit: refused OFF; ON the block is on its way and the exit is taken with no hit', () => {
        const off = BOT.withFireRockRoute(false, solve);
        expect(off.ok).toBe(false);
        expect(off.message).toMatch(/Strategy 'shove' failed to apply/);
        const on = BOT.withFireRockRoute(true, solve);
        expect(on.ok).toBe(true);
        const run = start();
        const before = hits(run);
        for (const k of on.plan.solution) run.advance(new Set(k));
        expect(run.level).not.toBe(WALK.level);
        expect(hits(run)).toBe(before);
    }, 60000);

    it('the route breaks both rocks with Fire, each from a free cell, and with a Sword in hand nothing changes', () => {
        const run = start();
        const row = run.world.pushables[0];
        const route = (r) => BOT.deriveBlockRoute(r, row, { kind: 'press', onto: { tx: 7, ty: 2 } }, new Set(), []).steps;
        const steps = BOT.withFireRockRoute(true, () => route(run));
        const breaks = steps.filter((s) => s.verb === 'break');
        expect(breaks).toHaveLength(2);
        for (const s of breaks) expect(s.weapon).toBe('fire');
        // no stance is the cell the block rests on at that point of the route
        let block = { tx: row.x / 16, ty: row.y / 16 };
        for (const s of steps) {
            expect([Math.floor(s.stance.x / 16), Math.floor(s.stance.y / 16)]).not.toEqual([block.tx, block.ty]);
            if (s.to) block = s.to;
        }
        expect(BOT.withFireRockRoute(false, () => route(run))).toBeNull();
    }, 60000);
});

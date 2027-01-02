/**
 * seedlingDemo/hammerReentryWalks.test — ⛓ SEEDLING HAMMER-PHASE L40-COMBAT, rules 14 to 16 (`STAND_CELL`, `OPEN_NO_VOLUME`,
 * `FINE_IF_TOUCHES`, all OFF): three walks of one recorded game the solver refused, so the Bot went back to the entrance.
 *
 * `fixtures/reentry-walks/walks.json` holds each one's start, its room's AP items, the keys played before the ask and the exit asked for.
 * The fourth of the kind, Level 43's woken boss, is `AWAKE_BOSS_FIRST`'s (`hammerAwakeBossFirst.test.js`).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as BOT from './solverBot.js';
import { atlasLevelSource } from './levelSource.js';
import { replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';

const WALKS = JSON.parse(readFileSync(new URL('./fixtures/reentry-walks/walks.json', import.meta.url), 'utf8'));
const WITH = { STAND_CELL: BOT.withStandCell, OPEN_NO_VOLUME: BOT.withOpenNoVolume, FINE_IF_TOUCHES: BOT.withFineIfTouches };
const ATLAS = atlasLevelSource();
/** The rooms the game was played in: the atlas's, with the walk's own AP items in the places they replace. */
const roomsOf = (walk) => (level) => {
    const room = ATLAS(level);
    if (level !== walk.level) return room;
    const at = (e) => walk.apItems.find((a) => a.x === e.x && a.y === e.y && e.type !== 'apchest');
    return { ...room, entities: room.entities.map((e) => at(e) ?? e) };
};

const keysOf = (walk) => walk.keys.flatMap(([k, n]) => Array.from({ length: n }, () => new Set(k ? k.split('+') : [])));
const start = (walk) => replayTape({ staging: structuredClone(walk.staging), levelSource: roomsOf(walk), perTick: keysOf(walk),
    capabilities: walk.capabilities, scratchPersistence: true });
/** The page's own ask: the walk solved on from the keys already played. */
const solve = (walk) => solveAnytime({ live: { digest: runDigest(start(walk)) }, staging: structuredClone(walk.staging), perTick: keysOf(walk), levelSource: roomsOf(walk),
    solverGoal: { kind: 'reach-exit', exit: walk.exit }, name: 'reentry', capabilities: walk.capabilities, scratchPersistence: true });
const hits = (run) => (run.ledger('playerHits') ?? []).length;
/** `rule` as given, the other two OFF. */
const only = (rule, on, fn) => Object.entries(WITH).reduce((f, [k, w]) => () => w(k === rule && on, f), fn)();

describe.each(WALKS.map((w) => [`${w.rule}, Level ${w.level}`, w]))('the way back out: %s', (_, walk) => {
    it('OFF the exit is refused; ON the rule alone walks out with no hit', () => {
        const refused = only(walk.rule, false, () => solve(walk));
        expect(refused.ok).toBe(false);
        expect(refused.message).toMatch(/^solverBot/);
        const answer = only(walk.rule, true, () => solve(walk));
        expect(answer.ok).toBe(true);
        const run = start(walk);
        const before = hits(run);
        for (const k of answer.plan.solution) run.advance(new Set(k));
        expect(run.level).not.toBe(walk.level);
        expect(hits(run)).toBe(before);
    }, 60000);

    it('the other two rules do not answer it', () => {
        for (const other of Object.keys(WITH)) {
            if (other !== walk.rule) expect(only(other, true, () => solve(walk)).ok, other).toBe(false);
        }
    }, 60000);
});

describe('corridorTouchesSolid', () => {
    it('sees a solid between two waypoints, and nothing on a clear leg', () => {
        const walk = WALKS.find((w) => w.rule === 'FINE_IF_TOUCHES');
        const run = start(walk);
        // `yeti@56,56` stands up and to the right of the player: the diagonal leg meets it, the one straight up passes it
        expect(BOT.corridorTouchesSolid(run, [{ x: 72, y: 24 }])).toBe(true);
        expect(BOT.corridorTouchesSolid(run, [{ x: run.state.x, y: 24 }])).toBe(false);
        // the second leg starts where the first ends
        expect(BOT.corridorTouchesSolid(run, [{ x: run.state.x, y: 24 }, { x: run.state.x, y: 40 }])).toBe(false);
        expect(BOT.corridorTouchesSolid(run, [{ x: run.state.x, y: 32 }, { x: 72, y: 72 }])).toBe(true);
        expect(BOT.corridorTouchesSolid(run, [])).toBe(false);
    });
});

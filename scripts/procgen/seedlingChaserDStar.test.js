/**
 * ⛓⛓ tile-k-dstar-loosen — RULE K's NO-WEAPON TERM, NotC2 ∧ D* ≥ θ (`seedlingChaserPursuitGuard.js` § D*; the producer's
 * `applyChaserPinch` → `chaserDStarOfRow`). ⚖ the maintainer 2026-12-07: "A: clock-robust, 18 rows (Recommended)".
 *
 * Unit rows on the pure half (each with a mutant that reds it) and on the producer's naked walk (`chaserNakedWalk`): θ from
 * the hitboxes, the clock phases from the scheduled hazards, the arrivals order-free, and the clock pins (a chain-free level
 * is clock-invariant; a chain level is not, which is why it is swept). The delivered 18-row set is pinned in
 * `seedlingChaserPinch.test.js`, beside ARM', on the same producer build.
 * ⛓ tile-k-dstar-flag: the term is OFF by default (⚖ the maintainer 2026-12-08 "Flag, off; nightly check on"), so the rows that walk
 * (the production walk below) run only with `SEEDLING_RULE_K_DSTAR=on`, as the nightly `probe-rule-k-dstar-on.mjs` runs
 * them; a push runs the pure rows, which import no producer.
 */
import { beforeAll, describe, expect, it } from 'vitest';

import {
    DSTAR_LANE_FLAGS, NAKED_WALK, SCHEDULE_PERIOD, contactGapOf, crossingTilesAllWays, dStarOf, dstarClocksFor, dstarMayLoosen, dstarThetaFor,
    lanePath, nakedArrivals, nakedWalkScore, walkableCells,
} from './seedlingChaserPursuitGuard.js';
import { KILL_ARM_ITEMS } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { ENEMY_CLASSES } from '../../frontend/modules/seedlingDemo/combat.js';
import { HITBOX } from '../../frontend/modules/seedlingDemo/playerPhysicsV1.js';
import { LAVA_CHAIN, TIME_PER_FRAME } from '../../frontend/modules/seedlingDemo/lavaChain.js';
import { GENERATED_BOOT_TIME } from '../../frontend/modules/seedlingDemo/procgenOracle.js';

describe('D* — θ from the hitboxes', () => {
    it('the LavaRunner\'s max-axis contact gap is 9 px (below: (5−2)+6), so θ = 9 + 16 = 25', () => {
        expect(HITBOX).toEqual({ width: 4, height: 5, originX: 2, originY: 2 }); // Player.as:295 normalHitbox
        expect(ENEMY_CLASSES.lavarunner.hitbox).toEqual({ w: 12, h: 12, ox: 6, oy: 6 }); // LavaRunner.as:36
        expect(contactGapOf('lavarunner')).toBe(9);
        expect(dstarThetaFor(['lavarunner'])).toBe(25);
        // mutant: a player box 4 tall (h = 4) makes every gap 8 and θ 24
        expect(contactGapOf('lavarunner', { player: { ...HITBOX, height: 4 } })).toBe(8);
        // a class with no hitbox is refused by name
        expect(() => contactGapOf('lavarunner', { classes: { lavarunner: {} } })).toThrow(/no ENEMY_CLASSES hitbox/);
    });
});

describe('D* — the clock phases', () => {
    const chain = { type: 'lavachain', x: 0, y: 0 };
    it('a LavaChain\'s period is TIME_PER_FRAME × loops (90); a room without a scheduled hazard has one phase', () => {
        expect(SCHEDULE_PERIOD.LavaChain).toBe(TIME_PER_FRAME * LAVA_CHAIN.loops);
        expect(SCHEDULE_PERIOD.LavaChain).toBe(90);
        expect(dstarClocksFor([{ type: 'lavarunner' }], 4800)).toEqual([4800]);
        const ph = dstarClocksFor([chain, { type: 'lavarunner' }], 4800);
        expect(ph.length).toBe(90);
        expect([ph[0], ph.at(-1)]).toEqual([4800, 4889]);
        // mutant: a scheduled class with no period row is refused (beamtower is on the world clock in PUZZLEMENT_HAZARDS)
        expect(() => dstarClocksFor([{ type: 'beamtower' }], 4800)).toThrow(/no SCHEDULE_PERIOD row/);
        // mutant: a second scheduled class's period joins by lcm
        expect(dstarClocksFor([chain, { type: 'beamtower' }], 1, { periods: { LavaChain: 90, BeamTower: 60 } }).length).toBe(180);
        // a self-timed class (pulser counts from its own spawn) adds no phase
        expect(dstarClocksFor([{ type: 'pulser' }], 4800)).toEqual([4800]);
    });
});

describe('D* — the arrivals are order-free (c3)', () => {
    const cr = { tiles: [[5, 5]], conditionSets: [{ tiles: [[5, 5]] }, { tiles: [[6, 6], [6, 7]] }], manualWays: [] };
    it('every way\'s tiles, sorted: reordering the ways moves nothing', () => {
        const all = crossingTilesAllWays(cr).map((t) => t.join(','));
        expect(all).toEqual(['5,5', '6,6', '6,7']);
        // mutant: reversed ways, the first way now the second's
        const rev = { ...cr, conditionSets: [...cr.conditionSets].reverse(), tiles: cr.conditionSets[1].tiles };
        expect(crossingTilesAllWays(rev)).toEqual(crossingTilesAllWays(cr));
        // the first way's tiles alone are NOT order-free (what ARM' reads): the reason the term reads all of them
        expect(rev.tiles).not.toEqual(cr.tiles);
    });
    it('arrivals: every entry tile, its nearest standable source tile; arrival from the row\'s own destination is not a start', () => {
        const src = [[1, 1], [2, 1], [3, 1]];
        const ok = new Set(['1,1', '2,1', '3,1']);
        const entries = [{ why: 'from rA', c: '1,1' }, { why: 'from rA', c: '3,1' }, { why: 'from rB', c: '9,1' }, { why: 'landing x', c: '2,1' }];
        const got = nakedArrivals({ src, entries, ok, to: 'rB' }).map(([c]) => c).sort();
        expect(got).toEqual(['1,1', '2,1', '3,1']);
        // mutant: reversed entry order gives the same cells
        expect(nakedArrivals({ src, entries: [...entries].reverse(), ok, to: 'rB' }).map(([c]) => c).sort()).toEqual(got);
        // no entry: the first three standable source tiles
        expect(nakedArrivals({ src, entries: [], ok, to: 'rB' }).map(([c]) => c)).toEqual(['1,1', '2,1', '3,1']);
    });
});

describe('D* — the score', () => {
    it('a hit of any source, a refusal or no arrival scores 0; D* = the worse direction of the best arrivals', () => {
        expect(nakedWalkScore({ tEnd: 30, minD: 40, hits: 0 })).toBe(40);
        expect(nakedWalkScore({ tEnd: 30, minD: 40, hits: 1 })).toBe(0);
        expect(nakedWalkScore({ tEnd: null, minD: 40, hits: 0 })).toBe(0);
        expect(nakedWalkScore({ tEnd: 30, minD: 40, hits: 0, refused: 'x' })).toBe(0);
        const w = (minD) => ({ tEnd: 1, minD, hits: 0 });
        expect(dStarOf([[w(10), w(30)], [w(26), w(5)]])).toBe(26);
        // mutant: one direction with no clean arrival zeroes the row
        expect(dStarOf([[w(10), w(30)], [{ tEnd: null, minD: 50 }]])).toBe(0);
        // rules-no-wand-kills (PROTOTYPE): the lane flags are the kill weapons (`killArmsFor`), not every hit arm
        expect([...DSTAR_LANE_FLAGS].sort()).toEqual(Object.keys(KILL_ARM_ITEMS).filter((f) => KILL_ARM_ITEMS[f].killWeapon).sort());
        expect(NAKED_WALK).toEqual({ maxTicks: 900, perCell: 120, tol: 0.75, afterContact: 240 });
    });
    it('tile-base-walls: a row that still asks for the Dark Suit is never loosened; a naked row may be', () => {
        // mutant: `dstarMayLoosen = () => true` loosens L72 r11c11 -> r5c4 to the Dark Suit alone once the chain bases are
        // walls (the nightly probe names it as an extra row)
        expect(dstarMayLoosen({ suit: true })).toBe(false);
        expect(dstarMayLoosen({ suit: false })).toBe(true);
    });
    it('the lane is the first BFS path over the walkable cells', () => {
        const grid = { width: 3, cells: [{ kind: 'open' }, { kind: 'gated', conditions: [{ flag: 'hasSword' }] }, { kind: 'open' },
            { kind: 'open' }, { kind: 'wall' }, { kind: 'open' }] };
        expect(lanePath(walkableCells(grid, { hasSword: true }), '0,0', ['2,0'])).toEqual(['0,0', '1,0', '2,0']);
        // mutant: without the arm the gated cell is not entered, and with the wall there is no lane
        expect(lanePath(walkableCells(grid, {}), '0,0', ['2,0'])).toBe(null);
    });
});

const DSTAR_ON = process.env.SEEDLING_RULE_K_DSTAR === 'on';

describe.runIf(DSTAR_ON)('D* — the clock, on the production walk (flag ON only)', () => {
    let P;
    beforeAll(async () => { P = await import('./make-seedling-playthrough-rules.mjs'); }, 120_000);
    it('a chain-free level (L73, no scheduled hazard) is clock-invariant', () => {
        // L73 r0c4 -> r1c6's arrival 4,1 (D* 33.8)
        const path = ['4,1', '5,1', '6,1'];
        const at = (time) => P.chaserNakedWalk(73, path[0], path, [path.at(-1)], { time });
        const base = at(GENERATED_BOOT_TIME);
        expect(nakedWalkScore(base)).toBeGreaterThanOrEqual(25);
        for (const t of [GENERATED_BOOT_TIME + 1, GENERATED_BOOT_TIME + 37, GENERATED_BOOT_TIME + 3786]) expect(at(t)).toEqual(base);
    });
    it('a chain level (L72) is NOT: the same walk is hit at one phase and clean at another, one period apart identical', () => {
        // L72 r11c11 -> r5c4's arrival 11,12 with the Dark Suit (rules-k-too-strict-witness's GAME YES line)
        const path = ['11,12', '11,11', '11,10', '11,9', '11,8', '11,7'];
        const at = (time) => P.chaserNakedWalk(72, path[0], path, [path.at(-1)], { suit: true, time });
        const hit = at(4800); const clean = at(4803);
        expect(nakedWalkScore(hit)).toBe(0);
        expect(nakedWalkScore(clean)).toBeGreaterThanOrEqual(25);
        expect(at(4800 + SCHEDULE_PERIOD.LavaChain)).toEqual(hit);
    });
});

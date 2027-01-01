/**
 * SEEDLING HAMMER-PHASE WEDGED-DRIVE: a walk held against a solid that stays put (a wall tile, a chest) is given up after
 * `STUCK_TICKS`, not at its tick budget, so the plan doesn't keep the ticks spent pushing. One request of a played game:
 * the chest of Level 15, whose corner the walk along its lower edge catches.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STUCK_TICKS } from './arrivalSolid.js';
import { indexLevels, levelSourceFromAtlas } from './atlasSource.js';
import { drive } from './botDriverV2.js';
import { replayTape, solveAnytime } from './jsRuntimeSolver.js';

const REQUEST = JSON.parse(readFileSync(new URL('./fixtures/hammer-wedged-drive/l15-request.json', import.meta.url), 'utf8'));
/** The original levels with Level 15's chest as a played game holds it: an item of the multiworld in a chest's place. */
const levels = indexLevels(JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8')));
levels.set(15, { ...levels.get(15), entities: levels.get(15).entities.map((e) => (e.type === 'chest'
    ? { ...e, type: 'apitem', attrs: { ...e.attrs, look: 'chest', kind: 'chest' } } : e)) });
const levelSource = levelSourceFromAtlas(levels);
const requestOf = () => {
    const r = structuredClone(REQUEST);
    return { ...r, perTick: r.perTick.map((k) => new Set(k)), levelSource };
};

/** A run that never moves: `hit` is what holds the player. */
const heldBy = (hit) => ({
    level: 0, state: { x: 50, y: 50, vx: 1, vy: 0 }, entities: () => null,
    advance: () => ({ transition: null, hitX: hit, hitY: null }),
});
const ticksUntilLost = (hit, maxTicks = 200) => {
    const perTick = [];
    expect(() => drive(heldBy(hit), { x: 90, y: 50 }, perTick, { until: 'arrival', tolerance: 1, maxTicks,
        what: 'walk', avoidVolumes: false, grazes: [] })).toThrow(/not reached within \d+ ticks; stalled at/);
    return perTick.length;
};

describe('drive, held in place', () => {
    it('by a wall tile or a chest: lost after STUCK_TICKS', () => {
        for (const hit of [{ tag: 'tile:Stone', x: 64, y: 50 }, { tag: 'chest', x: 64, y: 50 }]) {
            expect(ticksUntilLost(hit)).toBe(STUCK_TICKS);
        }
    });
    it('by something that may give way, or by nothing named: the whole budget, as before', () => {
        for (const hit of [{ tag: 'tile:Bridge', bridgeId: '4,3', x: 64, y: 50 }, { tag: 'lock', x: 64, y: 50 },
            { tag: 'pushableblock', x: 64, y: 50 }, null]) {
            expect(ticksUntilLost(hit)).toBe(200);
        }
    });
});

describe('the played game\'s Level 15 chest', () => {
    it('no longer pushes against the corner for its budget, and takes no hit', () => {
        const a = solveAnytime(requestOf());
        expect(a.ok).toBe(true);
        const r = requestOf();
        const run = replayTape({ ...r, perTick: r.perTick });
        let still = 0; let longest = 0;
        for (const keys of a.plan.solution) {
            const { x, y } = run.state;
            const { hitX, hitY } = run.advance(new Set(keys));
            still = (hitX || hitY) && run.state.x === x && run.state.y === y ? still + 1 : 0;
            longest = Math.max(longest, still);
        }
        expect(longest).toBeGreaterThan(0); // the walk still meets the corner
        expect(longest).toBeLessThanOrEqual(STUCK_TICKS);
        expect(run.playerHits).toEqual([]);
    }, 60_000);
});

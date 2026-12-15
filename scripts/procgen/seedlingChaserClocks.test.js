/**
 * K-b′'s moving lure (`seedlingChaserPursuitGuard.js` § K-b′, the producer's `chaserLureWalk`) is swept over the room's
 * clock phases and bounded by the walk's tick limits. These rows pin the two helpers it reads (ported from the dropped
 * tile-k-dstar-loosen): the phases from the scheduled hazards, and the walk bounds. Each row carries a mutant that reds it.
 */
import { describe, expect, it } from 'vitest';

import { NAKED_WALK, SCHEDULE_PERIOD, dstarClocksFor } from './seedlingChaserPursuitGuard.js';
import { LAVA_CHAIN, TIME_PER_FRAME } from '../../frontend/modules/seedlingDemo/lavaChain.js';

describe('K-b′ lure — the clock phases', () => {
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
    it('the walk bounds', () => {
        expect(NAKED_WALK).toEqual({ maxTicks: 900, perCell: 120, tol: 0.75, afterContact: 240 });
    });
});

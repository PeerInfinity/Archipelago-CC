/**
 * ⛓⛓ hammer-phase 24:3 TENTACLE HIT (`TENTACLE_HITLESS_GRID`, ON since hammer-owl) — the band rows (train tier: each fight is played
 * five times on forks, then the grid's, and a fruitless grid plays 64 more).
 *
 * The witnesses are the committed `tentaclebeast-witness` stagings at draw states from the slice's ±512-draw band around
 * A1 24:3's arrival (`CC/docs/cloud-reports/seedling-hammer-tentacle-243.md` § 3): of 1025 states, 18 have no hitless
 * policy variant and ship a swipe OFF, and ON all 18 are hitless. Three of them are pinned here, one of them the band's
 * two-hit state; the door staging at seed 35 (no variant of the whole 128-row grid is hitless, measured) pins that a
 * fruitless search leaves the OFF choice standing: a hit is never turned into a refusal.
 *
 * Mutants (predicted, copy + restore): M2 (`tentacleHitlessGrid.test.js`) accept the first `ok` row whatever its hits →
 * the ON rows' hits red; M5 refuse (throw) after a fruitless search → the door row reds.
 */
import { describe, expect, it } from 'vitest';
import { solveTentacleAt } from './hammerTentacleHitlessGridRows.js';

describe('hammer-phase 24:3 TENTACLE HIT — band draw states, OFF vs grid ON', () => {
    it.each([
        // [band shift, seed, OFF swipes]
        [12, 1722883202, ['626:tentacle']],
        [-458, 844588895, ['642:tentacle']],
        [401, 2146576228, ['273:tentacle', '773:tentacle']],
    ])('pit staging, band %i (seed %i): OFF ships %j, ON the grid fights hitless', (_shift, seed, offHits) => {
        const off = solveTentacleAt('tb-hitless-pit', seed, false);
        expect([off.choice.rule, off.hits, off.level]).toEqual(['fewest-hits', offHits, 58]);
        const on = solveTentacleAt('tb-hitless-pit', seed, true);
        expect([on.choice.rule, on.choice.hits, on.hits, on.deaths, on.level]).toEqual(['hitless-grid', 0, [], 0, 58]);
        expect(on.tried).toEqual(off.tried);
    }, 300000);

    it('door staging, seed 35: no grid row is hitless either — the fewest-hits choice stands, the solve completes', () => {
        const on = solveTentacleAt('tb-hitless-door', 35, true);
        expect(on.choice).toEqual({ rule: 'fewest-hits', variant: 3, hits: 1, tried: 5, hitless: 0 });
        expect([on.hits, on.level, on.deaths]).toEqual([['169:tentacle'], 58, 0]);
    }, 300000);
});

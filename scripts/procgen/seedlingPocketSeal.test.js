/**
 * ⛓⛓ rules-near-side-fixes (⚖ the maintainer 2026-12-21, "All three") — `pocketSeal`, on a synthetic room: a pocket door is
 * free only when the REST of the pocket's sub-region is shut by the rules themselves, and the pocket gets a CREDIT only
 * when it holds a stance, is not the event's place, and nobody stands beyond in it without the event. Each case below
 * flips ONE premise and must keep the gate (or drop the credit). The real rooms: seedlingPlaythroughObstacleEvents.test.js.
 */
import { describe, expect, it } from 'vitest';

import { pocketSeal, sealImplies } from './make-seedling-playthrough-rules.mjs';

const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const and = (...children) => ({ rule: 'And', children });
const SPEAR = has('Ghost Spear');
const EVENT = has('L9 flag 0: lightpole@0,0 cleared');
const CROSSING = and(has('Ghost Sword Fusion'), SPEAR, has('Progressive Sword'));

/** A level-9 room: sub-regions a (the event's place) and p (the pocket's, (1,1)–(1,2), plus a far part at (5,5)). */
const room = ({ internal = [{ from: 'a', to: 'p', bidirectional: true, access_rule: CROSSING }], exits = [], locations = [], subAt = 'p' } = {}) => ({
    region_id: 'level_9', map_ref: 9,
    subgraph: { sub_regions: ['a', 'p', 'c'], internal_exits: internal },
    exits: [
        { exit_id: 'in_L8_16_16', sub_region: 'p', entrance_tile: [1, 1] },
        { exit_id: 'out_stairs_16_32', sub_region: 'p', entrance_tile: [1, 2] },
        ...exits,
    ],
    locations,
    subAt,
});
const seal = (r, { place = { region_id: 'level_9', sub_region: 'a', side: 'level_9__a' }, stances = [{ tile: [1, 1] }] } = {}) => {
    const B = { regionOf: () => r, key: ([x, y]) => `${x},${y}`, subRegionAt: () => r.subAt, arm: SPEAR };
    const v = { sub: 'p', tiles: new Set(['1,1', '1,2']), pocketStances: stances };
    return pocketSeal(B, 'level_9', v, place, EVENT);
};
const INTO = { region_id: 'level_8', exit_id: 'out_down_16_16', arm: true };
const OUT = { region_id: 'level_9', exit_id: 'out_stairs_16_32', arm: false };

describe('pocketSeal — a pocket door is free only where the barrier stands between nothing the rules open', () => {
    it('L101\'s shape: entered beyond only from the place with the Spear, left beyond only for the Spear → both doors free, a credit in p', () => {
        const s = seal(room());
        expect(s.doorFree(INTO)).toMatch(/costs/);
        expect(s.doorFree(OUT)).toMatch(/brings the event/);
        expect(s.credit).toEqual({ region_id: 'level_9', sub_region: 'p', side: 'level_9__p' });
    });

    it('a crossing that does not cost the Spear: both doors keep their gates, no credit', () => {
        const s = seal(room({ internal: [{ from: 'a', to: 'p', bidirectional: true, access_rule: has('Wand') }] }));
        expect(s.doorFree(INTO)).toBeNull();
        expect(s.doorFree(OUT)).toBeNull();
        expect(s.credit).toBeNull();
    });

    it('a crossing into p from ANOTHER sub-region than the place (the Spear held, the event not earned there): the way out stays gated, no credit', () => {
        const s = seal(room({ internal: [{ from: 'a', to: 'p', bidirectional: false, access_rule: CROSSING },
            { from: 'c', to: 'p', bidirectional: false, access_rule: CROSSING }] }));
        expect(s.doorFree(OUT)).toBeNull();
        expect(s.credit).toBeNull();
    });

    it('a landing in p beyond the pocket: the way out stays gated, no credit (the way in is still free)', () => {
        const s = seal(room({ exits: [{ exit_id: 'in_L7_80_80', sub_region: 'p', entrance_tile: [5, 5] }] }));
        expect(s.doorFree(OUT)).toBeNull();
        expect(s.credit).toBeNull();
        expect(s.doorFree(INTO)).toMatch(/costs/);
    });

    it('something of p beyond the pocket cheaper than the barrier (a free location, a free door): the way in stays gated', () => {
        expect(seal(room({ locations: [{ name: 'a chest', tile: [5, 5], access_rule: null }] })).doorFree(INTO)).toBeNull();
        expect(seal(room({ exits: [{ exit_id: 'out_far_80_80', sub_region: 'p', entrance_tile: [5, 5] }] })).doorFree(INTO)).toBeNull();
        // the same location in ANOTHER sub-region is not p's
        expect(seal(room({ locations: [{ name: 'a chest', tile: [5, 5], access_rule: null }], subAt: 'a' })).doorFree(INTO)).toMatch(/costs/);
    });

    it('no credit without a stance in the pocket, or when the pocket\'s sub-region is the event\'s own place', () => {
        expect(seal(room(), { stances: [] }).credit).toBeNull();
        expect(seal(room(), { place: { region_id: 'level_9', sub_region: 'p', side: 'level_9__p' } }).credit).toBeNull();
    });
});

describe('sealImplies — sound, structural', () => {
    it('And needs one child to imply; Or needs every child; a wanted Or is any of its children; counts compare', () => {
        expect(sealImplies(CROSSING, SPEAR)).toBe(true);
        expect(sealImplies(CROSSING, { rule: 'Or', children: [EVENT, SPEAR] })).toBe(true);
        expect(sealImplies({ rule: 'Or', children: [SPEAR, has('Wand')] }, SPEAR)).toBe(false);
        expect(sealImplies({ rule: 'Or', children: [SPEAR, CROSSING] }, SPEAR)).toBe(true);
        expect(sealImplies({ rule: 'True_' }, SPEAR)).toBe(false);
        expect(sealImplies(has('Progressive Sword'), { rule: 'Has', args: { item_name: 'Progressive Sword', count: 2 } })).toBe(false);
    });
});

/**
 * ⛓ RULES location-crossing — a LOCATION pays the necessary cost of the solid it sits in.
 *
 * A pickup is taken only on overlap. L19's Boss Key 0 lies wholly inside `shieldboss@80,32`'s 48x48 body
 * (`ShieldBoss.as:47-49`, a "ShieldBoss" type `Mobile.as:17` blocks on), so the game hands it over only once the
 * Sword has killed the boss (probe-seedling-l19-bosskey). It shipped True_ for two reasons: the generator charged
 * exits only, and `gameGatedSolidTiles` read the overlay-gated bodies as `manual`. An overlay row marked
 * `solidBody` now counts as an item-gated solid, and a location inside one is charged its own cell.
 *
 * Each row BUILDS the atlas fresh, so a regression reds here and not only in a `--check`.
 */
import { describe, it, expect, beforeAll } from 'vitest';

import {
    buildPlaythroughAtlas, sealedDoorsCharged, sealedLocationsCharged, permissiveBindings, locationsRebound,
} from './make-seedling-playthrough-rules.mjs';
import { PLAYTHROUGH_ENTITY_OVERLAY } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';

let atlas;
beforeAll(() => { atlas = buildPlaythroughAtlas(); }, 120_000);

const regionOf = (id) => atlas.regions.find((r) => r.region_id === id);
const exitOf = (id, exitId) => regionOf(id).exits.find((e) => e.exit_id === exitId);
const locationOf = (id, name) => regionOf(id).locations.find((l) => l.name === name);
const has = (item_name, count) => ({ rule: 'Has', args: count === undefined ? { item_name } : { item_name, count } });

describe('the overlay bodies the game makes solid and only an item removes', () => {
    it('marks exactly the ShieldBoss, the FinalDoor and Karlore, each a GATED row citing its source', () => {
        const marked = Object.entries(PLAYTHROUGH_ENTITY_OVERLAY).filter(([, row]) => row.solidBody);
        expect(marked.map(([tag]) => tag).sort()).toEqual(['finaldoor', 'karlore', 'shieldboss']);
        for (const [tag, row] of marked) {
            expect(row.kind, tag).toBe('gated');
            expect(row.solidBody, tag).toMatch(/\.as:\d+/);
        }
    });
});

describe('a location INSIDE an item-gated solid is charged that solid', () => {
    it('L19: Boss Key 0 lies inside the ShieldBoss body and costs the Sword', () => {
        expect(locationOf('level_19', 'Level 019 - Boss Key 0').access_rule).toEqual(has('Progressive Sword'));
    });

    it('it is the ONLY location charged', () => {
        expect(sealedLocationsCharged).toEqual(['level_19/Level 019 - Boss Key 0']);
    });

    it('control: a location on a free cell stays free (L10 Sword, L20 Shield)', () => {
        expect(locationOf('level_10', 'Level 010 - Sword').access_rule).toBeUndefined();
        expect(locationOf('level_20', 'Level 020 - Shield').access_rule).toBeUndefined();
    });

    // ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29): L89's Feather was the example (r9c6 → r1c10, one Swim). Its water is a place of its own now, so it is bound there, free.
    it('a location bound through gated ways is REBOUND to its cheapest one and charged it; L89\'s Feather lies free on its own ledge', () => {
        const loc = locationOf('level_89', 'Level 089 - Feather');
        expect(loc.sub_region).toBe('r6c10');
        expect(loc.access_rule).toBeUndefined();
        // ⛓ rules-ap-chest-solid: + the two AP chests whose cell is now a one-sided crossing reached only through Dark Suit
        // cells (L63's (14,5), L80's (1,8)): bound to the sub-region beside the open side, charged that crossing.
        // ⛓ rules-l8-weapon: + L36's chest, its one open side is the sand trap's tile; its sub-region stays, the trap's weapon is the charge.
        expect(locationsRebound).toEqual([
            'level_36/Level 036 - Chest: r1c1 → r1c1',
            'level_63/Level 063 - Chest: r6c15 → r6c15',
            'level_80/Level 080 - Chest: r6c5 → r6c5',
        ]);
        expect(permissiveBindings).not.toContain('level_89/Level 089 - Feather');
    });
});

describe('the sealed exits keep their charges', () => {
    // ⛓ rules-l3-west-shift (⚖ the maintainer 2026-12-23): L3's door to L111 leaves the list, the ghost rock stands beside it now, not on it.
    it('the same departures are charged their own cell, plus L113\'s two now from the general rule', () => {
        expect([...sealedDoorsCharged].sort()).toEqual([
            'level_113/out_teleporter_112_0',
            'level_113/out_teleporter_128_0',
            'level_24/out_teleporter_32_144',
            'level_24/out_teleporter_48_144',
            'level_30/out_pit_3_34',
            'level_32/out_pit_14_5',
            'level_32/out_pit_15_5',
            'level_34/out_teleporter_128_0',
            'level_56/out_pit_6_10',
            // ⛓ rules-l66-l57-probe: under the off-grid bosslock@72,64 {keyType 4} (`offGridGatedSolids`)
            'level_66/out_teleporter_72_64',
            'level_98/out_stairsup_112_112',
        ]);
    });

    it('L113: the two exits into the Seed room carry exactly Has(Seal, 16), as the retired hand rows did', () => {
        expect(exitOf('level_113', 'out_teleporter_112_0').access_rule).toEqual(has('Seal', 16));
        expect(exitOf('level_113', 'out_teleporter_128_0').access_rule).toEqual(has('Seal', 16));
    });

    it('L24: the teleporters inside the burnable tree still cost Fire alone', () => {
        expect(exitOf('level_24', 'out_teleporter_32_144').access_rule).toEqual(has('Fire'));
        expect(exitOf('level_24', 'out_teleporter_48_144').access_rule).toEqual(has('Fire'));
    });
});

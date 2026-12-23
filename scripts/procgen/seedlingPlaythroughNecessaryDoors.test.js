/**
 * ⛓ RULES certifier-tail — a door EVERY way onto which pays a condition costs that condition.
 *
 * Found on L3's teleporter to L111 (`out_teleporter_0_64`), which stood UNDER the ghost rock and one water tile west of
 * the dry lane: the rules charged the rock and dropped the Swim (`probe-seedling-certifier-tail.mjs`). ⛓ rules-l3-west-shift
 * (⚖ the maintainer 2026-12-23) gave that exit two tiles of floor of its own (level_3__r4c0), so the door is free there and the rock
 * and the water are priced on the way INTO the pocket instead: the second test below.
 * The charge is the analyzer's `necessary` (every way onto the tile, landings included — a landing on gated material
 * paying that cell), so no row here names a level in the producer.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildPlaythroughAtlas, necessaryDoorsCharged, permissiveBindings } from './make-seedling-playthrough-rules.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const has = (item_name) => ({ rule: 'Has', args: { item_name } });
const SWIM = has('Progressive Swim');

let atlas;
beforeAll(() => { atlas = buildPlaythroughAtlas(); }, 300_000);

const exitOf = (region, id) => atlas.regions.find((r) => r.region_id === region).exits.find((e) => e.exit_id === id);

describe('doors charged what every way onto them pays', () => {
    it('L3\'s door to L111 is free from its own two tiles: nothing stands on it or before it', () => {
        expect(exitOf('level_3', 'out_teleporter_0_64').access_rule ?? { rule: 'True_' }).toEqual({ rule: 'True_' });
        expect(necessaryDoorsCharged).not.toContain('level_3/out_teleporter_0_64');
    });

    // L12's door to L83 and L82's arena door are reached the same way, but their rules already ask for all of it (a
    // condition the rule implies is never written twice).
    it('the census: 12 departures, and the producer\'s permissive bound is empty', () => {
        expect(necessaryDoorsCharged).toEqual([
            'level_0/out_teleporter_240_0', 'level_49/out_teleporter_32_128',
            'level_51/out_teleporter_144_0', 'level_51/out_teleporter_256_256', 'level_54/out_teleporter_128_464',
            'level_54/out_teleporter_144_0', 'level_55/out_teleporter_80_48', 'level_56/out_teleporter_0_112',
            'level_58/out_teleporter_48_112', 'level_58/out_teleporter_64_112', 'level_89/out_teleporter_160_304',
            'level_91/out_teleporter_16_144',
        ]);
        // ⛓ RULES l89-feather: L89's Feather leaves the bound (rebound to its cheapest way, `cheapestLocationBinding`).
        // ⛓ tile-door-sink: 1 → 0. L66's out_teleporter_72_64 binding is whole now: its door tile is a sink, so the binding's
        // ways are its own cell's ([[Yellow Key]]) where the unsunk grid priced no way onto manual cell (4,4) ([]); same rule.
        expect(permissiveBindings).toEqual([]);
    });

    it('the committed rules price the way into the pocket, both ways: the ghost rock AND the water', () => {
        const rules = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
        const R = rules.regions['1'];
        const ruleOf = (from, to) => R[from].exits.find((e) => e.connected_region === to)?.access_rule;
        const flat = (r) => (r.rule === 'And' ? r.children.flatMap(flat) : [r]).map((x) => JSON.stringify(x));
        const cost = [has('Ghost Sword Fusion'), has('Ghost Spear'), has('Progressive Sword'), SWIM].map((x) => JSON.stringify(x)).sort();
        for (const inside of ['level_3__r0c4', 'level_3__r8c6']) {
            expect(flat(ruleOf(inside, 'level_3__r4c0')).sort(), inside).toEqual(cost);
            expect(flat(ruleOf('level_3__r4c0', inside)).sort(), inside).toEqual(cost);
            expect(ruleOf(inside, 'level_111'), inside).toBeUndefined();
        }
        expect(ruleOf('level_3__r4c0', 'level_111')).toEqual({ rule: 'True_' });
        expect(ruleOf('level_111', 'level_3__r4c0')).toEqual({ rule: 'True_' });
    });
});

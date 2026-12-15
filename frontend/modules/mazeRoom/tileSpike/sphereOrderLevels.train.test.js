/**
 * ⛓ SPHERE ORDER, L40 — the MUTANT that holds the corpse's ruling. The door (32,30) and L40's crossing cells take Fire AND a weapon
 * (`sphereOrderLevels.slow.test.js`, which keeps the positive row on push: the cells as laid, L37–L40 certify clean). Put those cells back
 * at Fire alone and the certifier must catch the world LOOSER than the atlas, as before the ruling.
 * TRAIN tier: moved from `sphereOrderLevels.test.js` (default tier, on push; that file is now `sphereOrderLevels.slow.test.js`) by tile-k-bprime-main (⚖ rules-16, "T"), unchanged:
 * under K-b′'s 12-region L40 it took 84–86 s of CI, the row that kept that file over 1.5× main. This file compiles L37–L40 itself
 * (the push file's compile is shared with its positive row), so its row pays the compile too.
 *
 *   npm run test:unit:train -- frontend/modules/mazeRoom/tileSpike/sphereOrderLevels.train.test.js
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPlaythroughMaze } from '../../../../scripts/procgen/make-seedling-playthrough-maze.mjs';
import { certifyPlaythroughMaze } from './certifyPlaythroughMaze.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };

const ATLAS = JSON.parse(readFileSync(new URL('../../flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const compile = (levels) => JSON.parse(buildPlaythroughMaze({ levels }).text);

describe('L40 — the corpse\'s kill rides on its annotated lock and the crossing cells, from the rules\' own ruling', () => {
    // ⛓ rules-ap-chest-solid: + L37 (L38's lower half is entered only from it)
    const LV = ['level_37', 'level_38', 'level_39', 'level_40'];
    const AND = { rule: 'And', children: [{ rule: 'Has', args: { item_name: 'Fire' } }, { rule: 'Or', children: [
        { rule: 'Has', args: { item_name: 'Progressive Sword' } }, { rule: 'Has', args: { item_name: 'Ghost Spear' } }] }] };
    const l40 = (rules) => rules.preset_sidecars['1'].level_40__r0c53.playable_payload;

    it('a mutant world with the cells back at Fire alone is caught LOOSER, as before the ruling', () => {
        const rules = compile(LV);
        const p = l40(rules);
        for (const entry of Object.values(p.obstacleLib)) {
            if (JSON.stringify(entry.clear_rule) === JSON.stringify(AND)) entry.clear_rule = { rule: 'Has', args: { item_name: 'Fire' } };
        }
        const out = certifyPlaythroughMaze(rules, HELPERS, { native: true, atlas: ATLAS });
        // ⛓ tile-rules-automation-r-a5: L40's body is r26c13 (r23c29 is the t2-button column since its wand lock costs flag 12).
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates): the arrivals' side is level_40__r35c20 now; the SAME mutant, caught LOOSER from it.
        expect(out.problems.filter((x) => x.startsWith('level_40__r35c20 → ') && x.includes('holding [Fire]: derived true, atlas false')).length,
            JSON.stringify(out.problems)).toBeGreaterThan(0);
    }, 300_000);
});

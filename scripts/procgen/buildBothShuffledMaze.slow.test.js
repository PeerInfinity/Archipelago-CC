/**
 * build-both-shuffled-maze — a seed's items and staircases as one Maze world (slice playthrough-both1; ⚖ the maintainer 2026-12-30).
 * The seed is hand-made: the pool's staircases joined one further on, two places' items exchanged. Slow tier: it compiles a whole
 * layout and its maze. The parts it is made of are pinned in `seedlingApworldShuffle.test.js` and `playSeedlingMazeWholeGame.test.js`.
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, it } from 'vitest';

import { shuffledMazeOf } from './build-both-shuffled-maze.mjs';
import { MAZE_RULES, mazeModeOf, placesByName } from './play-seedling-maze-whole-game.mjs';
import { staircaseContext } from './seedlingErStaircaseRules.js';
import { ruleDifferences, shuffleEffectOf } from './sweep-seedling-apworld-shuffle.mjs';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const AP1 = read(new URL('../../frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url));
const EFFECT = shuffleEffectOf(AP1);
const itemsOf = (rules) => Object.fromEntries([...placesByName(rules)].map(([name, row]) => [name, row.item.name]));

/** The pool's downs joined to its ups one further on. */
const [downs, ups] = Object.keys(EFFECT.target_groups).map((group) => EFFECT.exits.filter((e) => e.group === group));
const pairs = downs.map((down, i) => [down, ups[(i + 1) % ups.length]]);
const spoiler = `x\n\nEntrances:\n\n${pairs.map(([a, b]) => `${a.label} <=> ${b.label}`).join('\n')}\n\nLocations:\n\n`;

/** The original rules with the staircases of `joined` re-joined and the items of two places exchanged. */
function seedOf(joined) {
    const rules = structuredClone(AP1);
    const partner = new Map(joined.flatMap(([a, b]) => [[a.exit, b.exit], [b.exit, a.exit]]));
    const standsIn = new Map(Object.entries(AP1.regions['1']).flatMap(([region, r]) => (r.exits ?? []).map((e) => [e.name, region])));
    for (const region of Object.values(rules.regions['1'])) {
        for (const exit of region.exits ?? []) if (partner.has(exit.name)) exit.connected_region = standsIn.get(partner.get(exit.name));
    }
    const rows = [...placesByName(rules).values()];
    const other = rows.find((l) => l.item.name !== rows[0].item.name);
    [rows[0].item, other.item] = [other.item, rows[0].item];
    return rules;
}

let ctx;
beforeAll(async () => { ctx = await staircaseContext(); }, 300_000);

describe('the Maze world of a seed with both shuffles', () => {
    it('has the seed\'s items at its places and the seed\'s ways, by the seed\'s rules', () => {
        const rules = seedOf(pairs);
        const { world, problems } = shuffledMazeOf({ ctx, vanilla: AP1, rules, spoiler });
        expect(problems).toEqual([]);
        expect(itemsOf(world)).toEqual(itemsOf(rules));
        expect(itemsOf(world)).not.toEqual(itemsOf(AP1));
        expect(ruleDifferences(rules, world).problems).toEqual([]);
        expect(mazeModeOf(world, read(MAZE_RULES))).toBe('maze-items-er');
    }, 300_000);
    it('MUTANT: a spoiler that is not the layout of the rules gives no world, by name', () => {
        const { world, problems } = shuffledMazeOf({ ctx, vanilla: AP1, rules: seedOf([]), spoiler });
        expect(world).toBeNull();
        expect(problems[0]).toMatch(/leads to .*, not /);
    });
});

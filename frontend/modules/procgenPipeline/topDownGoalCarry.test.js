// TOPDOWN-GOAL-1 — A TOP-DOWN WORLD COMPLETES ON ITS SOURCE'S GOAL ITEM (⚖ the maintainer 2026-12-08).
//
// `buildRulesJson` used to leave a top-down compile on the scaffold's constant-true completion, so every
// procgen_topdown world (and tile_kinds_demo) was "won" on load although the source's goal item sat placed on its
// own goal location. A compile with a `source` now carries the source's `item_check` goal, when the compiled world
// holds that item; an unplaced goal item, or a source goal that is not an `item_check`, keeps constant-true. An
// explicit `completionConditionItem` (grid growth) is written as before and never overridden.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import '../mazeRoom/mazeRoomLibrary.js';
import { buildRulesJson, sourceGoalOf } from './procgenPipelineEngine.js';
import { buildTopDownEnvelope, runTopDownToStep } from './topDownSteps.js';
import { copiesOf, unplacedGoalSentence } from '../procgenCore/goalItem.js';

const presetFile = (game, id) => JSON.parse(readFileSync(new URL(
    `../../presets/${game}/${id}/${id}_rules.json`, import.meta.url,
), 'utf8'));
const SEED1 = 'AP_14089154938208861744';
const CONSTANT_TRUE = { type: 'constant', value: true };
const goalOf = (doc) => doc.game_info['1'].completion_condition;

async function quietly(fn) {
    const saved = ['log', 'info', 'debug', 'warn'].map((k) => [k, console[k]]);
    for (const [k] of saved) console[k] = () => {};
    try {
        return await fn();
    } finally {
        for (const [k, f] of saved) console[k] = f;
    }
}

describe('committed top-down presets complete on their source\'s goal item', () => {
    // One per source game; the source file is the recipe's (scripts/utils/generated_commands.sh).
    const cases = [
        { preset: 'AP_1', source: 'adventure', item: 'Victory' },
        { preset: 'AP_4', source: 'apcalc', item: 'Victory' },
        { preset: 'AP_7', source: 'alttp', item: 'Triforce' },
    ];
    for (const { preset, source, item } of cases) {
        it(`procgen_topdown/${preset} (${source}) completes on item_check ${item}, read off its source`, () => {
            const doc = presetFile('procgen_topdown', preset);
            const src = presetFile(source, SEED1);
            expect(sourceGoalOf(src, '1')).toEqual({ type: 'item_check', item });
            expect(goalOf(doc)).toEqual({ type: 'item_check', item });
            expect(unplacedGoalSentence(doc, '1')).toBeNull();
        });
    }

    it('tile_kinds_demo (a top-down compile of adventure) completes on Victory', () => {
        const doc = presetFile('tile_kinds_demo', 'AP_1');
        expect(goalOf(doc)).toEqual({ type: 'item_check', item: 'Victory' });
        expect(unplacedGoalSentence(doc, '1')).toBeNull();
    });

    it('mystery_street_test (a top-down compile of a mystery case + a street) completes on Victory', () => {
        // Its goal is held (on the case's own goal location) but NOT in its last sphere: the carry asks only that
        // the item be placed, never where in the sphere order it falls.
        const doc = presetFile('mystery_street_test', SEED1);
        expect(goalOf(doc)).toEqual({ type: 'item_check', item: 'Victory' });
        expect(unplacedGoalSentence(doc, '1')).toBeNull();
    });

    // The Seedling fixtures with a deliberate constant-true goal are not top-down compiles and keep it.
    for (const dir of ['seedling_atlas', 'seedling_atlas_maze', 'seedling_generated_chestdoor',
        'seedling_generated_room', 'seedling_spiral_room']) {
        it(`${dir} keeps its constant-true completion`, () => {
            expect(goalOf(presetFile(dir, 'AP_1'))).toEqual(CONSTANT_TRUE);
        });
    }
});

describe('buildRulesJson — the source-goal carry and its fallbacks', () => {
    const source = presetFile('adventure', SEED1);
    let env;

    beforeAll(async () => {
        env = buildTopDownEnvelope({
            source, seed: 1, gridDims: { width: 6, height: 6 },
            regionSizeBase: { width: 8, height: 6 }, substrateMix: { maze: 1 },
        });
        await quietly(() => runTopDownToStep(env, 'compile'));
    }, 60_000);

    /** ④'s own buildRulesJson call re-issued over ③'s output, no log; `extra` overrides. */
    const recompile = (extra = {}) => {
        const c = env.compileIn;
        return buildRulesJson(env.finalize.grid, {
            startCell: env.finalize.startCell, seed: c.seed, embedSphereLog: false,
            assumeBidirectional: c.assumeBidirectional, startingItems: c.startingItems,
            sourceItems: c.sourceItemDefs, menuRegion: env.finalize.menuRegion,
            source: env.source, ...extra,
        });
    };
    const withGoal = (cond) => {
        const s = structuredClone(source);
        s.game_info['1'].completion_condition = cond;
        return s;
    };

    it('the pipeline\'s own compile carries the source goal (Victory)', () => {
        expect(goalOf(env.compile.rulesJson)).toEqual({ type: 'item_check', item: 'Victory' });
    });

    it('a source goal item the compiled world does NOT hold keeps constant-true', () => {
        const doc = recompile({ source: withGoal({ type: 'item_check', item: 'No Such Goal Item' }) });
        expect(goalOf(doc)).toEqual(CONSTANT_TRUE);
    });

    describe('a goal of several copies (⚖ the maintainer 2026-12-23)', () => {
        /** The compile's own source with `n` of its placed items turned into tokens, compiled anew. */
        const compiledWithTokens = async (n, cond, startingItems = []) => {
            const s = withGoal(cond);
            const spots = Object.values(s.regions['1']).flatMap((region) => region.locations ?? [])
                .filter((loc) => loc.item && loc.item.name !== 'Victory').slice(0, n);
            expect(spots).toHaveLength(n);
            for (const loc of spots) loc.item = { ...loc.item, name: 'Token' };
            s.items['1'].Token = { name: 'Token', id: 987654, advancement: true, classification: 'progression', groups: [] };
            const e = buildTopDownEnvelope({
                source: s, seed: 1, gridDims: { width: 6, height: 6 },
                regionSizeBase: { width: 8, height: 6 }, substrateMix: { maze: 1 }, startingItems,
            });
            await quietly(() => runTopDownToStep(e, 'compile'));
            return e.compile.rulesJson;
        };
        const tokens = (count) => ({ type: 'item_check', item: 'Token', count });

        it('keeps its number, from a plain count and from the exporter\'s constant', async () => {
            for (const count of [4, { type: 'constant', value: 4 }]) {
                const doc = await compiledWithTokens(4, tokens(count));
                expect(copiesOf(doc, 'Token')).toBe(4);
                expect(goalOf(doc)).toEqual(tokens(4));
            }
        }, 60_000);

        it('one copy too few in the world keeps constant-true', async () => {
            const doc = await compiledWithTokens(3, tokens(4));
            expect(copiesOf(doc, 'Token')).toBe(3);
            expect(goalOf(doc)).toEqual(CONSTANT_TRUE);
        }, 60_000);

        it('a count of one is written as before, without a count', () => {
            for (const count of [1, { type: 'constant', value: 1 }]) {
                const doc = recompile({ source: withGoal({ type: 'item_check', item: 'Victory', count }) });
                expect(JSON.stringify(doc)).toBe(JSON.stringify(recompile()));
            }
        });

        it('a count that is no fixed number has no certain goal: constant-true', () => {
            const count = { type: 'name', name: 'needed' };
            expect(goalOf(recompile({ source: withGoal({ type: 'item_check', item: 'Victory', count }) })))
                .toEqual(CONSTANT_TRUE);
        });

        it('copiesOf counts places and starting items, by name', () => {
            const doc = {
                regions: { 1: { A: { locations: [{ item: 'Token' }, { item: { name: 'Token' } }, { item: null }, {}] }, B: {} } },
                starting_items: { 1: ['Token', { name: 'Token' }, 'Other'] },
            };
            expect(copiesOf(doc, 'Token')).toBe(4);
            expect(copiesOf(doc, 'Token', 2)).toBe(0);
        });
    });

    it('a source goal that is not an item_check keeps constant-true', () => {
        expect(goalOf(recompile({ source: withGoal(CONSTANT_TRUE) }))).toEqual(CONSTANT_TRUE);
        expect(goalOf(recompile({ source: withGoal({ type: 'and', conditions: [] }) }))).toEqual(CONSTANT_TRUE);
        expect(goalOf(recompile({ source: withGoal({ type: 'count_check', item: 'Victory', count: 1 }) })))
            .toEqual(CONSTANT_TRUE);
        expect(goalOf(recompile({ source: null }))).toEqual(CONSTANT_TRUE);
    });

    it('grid growth\'s explicit completionConditionItem wins, unchecked, as before', () => {
        // The explicit path never consulted placement and still does not: an unplaced explicit item stands, and
        // the source's own goal does not replace it.
        expect(goalOf(recompile({ completionConditionItem: 'Grid Victory' })))
            .toEqual({ type: 'item_check', item: 'Grid Victory' });
        expect(goalOf(recompile({ completionConditionItem: 'Grid Victory', source: null })))
            .toEqual({ type: 'item_check', item: 'Grid Victory' });
    });
});

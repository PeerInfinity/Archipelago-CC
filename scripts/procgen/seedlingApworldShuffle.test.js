/**
 * ⛓⛓ rules-er-apworld-shuffle (⚖ the maintainer 2026-12-22) — **THE POOL THE APWORLD SHUFFLES IS THE ER MODE'S OWN, AND THE
 * SAMPLE CHECK SEES WHAT IT IS FOR.** The pool (`staircaseShuffleEffect`) against the classification the committed `seedling_er` carries (its hooks' own); the parts
 * of `sweep-seedling-apworld-shuffle.mjs` that read a generated seed, on a hand-made layout, each with its mutant. The shuffle
 * itself is Python's: `test/test_seedling_staircase_shuffle.py`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

import {
    connectionProblems, doorwaysOf, excuse, layoutOf, matchingOf, plainRule, ruleDifferences, sandTrapCharges, shuffleEffectOf, spoilerPairs,
} from './sweep-seedling-apworld-shuffle.mjs';
import { compileMatching, cyclicMatching, staircaseContext } from './seedlingErStaircaseRules.js';
import { KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { IN_SCOPE_CLASSES, OPPOSITE } from './seedlingErDoorCensus.js';
import { apExitNamesByEndpoint } from '../../frontend/modules/procgenPipeline/entranceRandomizationReach.js';

const AP1 = JSON.parse(readFileSync(new URL('../../frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const ER_DIR = new URL('../../frontend/presets/seedling_er/', import.meta.url);
const ER = (() => { const [seed] = readdirSync(ER_DIR).filter((f) => f.startsWith('AP_')); return JSON.parse(readFileSync(new URL(`${seed}/${seed}_rules.json`, ER_DIR), 'utf8')); })();
const EFFECT = shuffleEffectOf(AP1);
const SWIM = { rule: 'Has', args: { item_name: 'Progressive Swim' } };

let ctx;
beforeAll(async () => { ctx = await staircaseContext(); }, 300_000);

describe('the pool', () => {
    it('is every staircase the ER mode leaves free, in the same pairs; the pinned ones are the fixed ones', () => {
        // by atlas endpoint: a moved staircase has another AP name in seedling_er
        const names = apExitNamesByEndpoint(ER);
        const erOf = new Map(Object.values(ER.regions['1']).flatMap((r) => (r.exits ?? []).filter((e) => e.er).map((e) => [e.name, e.er])));
        const endOf = new Map([...names].filter(([, n]) => erOf.has(n)).map(([end, n]) => [n, end]));
        const rows = [...endOf].map(([n, end]) => ({ end, back: endOf.get(erOf.get(n).reverse), ...erOf.get(n) }));
        const mine = new Map([...apExitNamesByEndpoint(AP1)].filter(([, n]) => n).map(([end, n]) => [n, end]));
        const free = rows.filter((r) => r.shuffle);
        expect(free.length).toBeGreaterThan(0);
        expect(EFFECT.exits.map((e) => [mine.get(e.exit), mine.get(e.reverse), e.group]).sort()).toEqual(free.map((r) => [r.end, r.back, r.group]).sort());
        expect(EFFECT.fixed.map((e) => [mine.get(e.exit), mine.get(e.reverse), e.group]).sort()).toEqual(rows.filter((r) => !r.shuffle).map((r) => [r.end, r.back, r.group]).sort());
        expect(EFFECT.fixed.length).toBeGreaterThan(0);
        expect(EFFECT.target_groups).toEqual(Object.fromEntries(IN_SCOPE_CLASSES.map((c) => [c, [OPPOSITE[c]]])));
    });
    it('says which level each staircase stands in: all the regions of one level are one place', () => {
        const levelOf = (exit) => Object.values(AP1.preset_sidecars['1']).find((s) => s.playable_payload.exits.some((d) => d.exitName === exit)).playable_payload.level;
        const levels = new Map();
        for (const e of EFFECT.exits) levels.set(e.place, new Set([...(levels.get(e.place) ?? []), levelOf(e.exit)]));
        expect([...levels.values()].every((s) => s.size === 1)).toBe(true);
        expect(levels.size).toBe(new Set(EFFECT.exits.map((e) => levelOf(e.exit))).size);
    });
    it('names the atlas it is of', () => expect(EFFECT.source).toEqual({ atlas_id: ctx.atlas.atlas_id }));
    it('is derived from the atlas it is asked about: the committed one gives the committed pool', () => {
        expect(ctx.P.staircaseShuffleEffect(ctx.atlas, structuredClone(AP1))).toEqual(EFFECT);
    });
    it('follows a room edit: a staircase that is gone from the atlas is gone from the pool, with its partner', () => {
        const edited = structuredClone(ctx.atlas);
        const { doorway, exit, reverse } = EFFECT.exits[0];
        const [level, id] = [/^L(\d+):/.exec(doorway)[1], doorway.split(':')[1]];
        const conns = edited.vanilla_layout.connections;
        const gone = conns.filter((c) => c.from.join('/') === `level_${level}/${id}`);
        expect(gone).toHaveLength(1);
        const back = EFFECT.exits.find((e) => e.exit === reverse).doorway;
        const isBack = (c) => c.from.join('/') === `level_${/^L(\d+):/.exec(back)[1]}/${back.split(':')[1]}`;
        edited.vanilla_layout.connections = conns.filter((c) => c !== gone[0] && !isBack(c));
        expect(ctx.P.staircaseShuffleEffect(edited, structuredClone(AP1)).exits).toEqual(EFFECT.exits.filter((e) => e.exit !== exit && e.exit !== reverse));
    });
    it('is on the vanilla compile only: a shuffled layout (seedling_er\'s) declares no option', () => {
        const { rules } = compileMatching(ctx, cyclicMatching(ctx.downs.length, 1));
        expect(rules.world['1'].options).not.toHaveProperty(EFFECT.option);
        expect(rules.world['1'].option_effects.map((e) => e.kind)).not.toContain('entrance_shuffle');
    });
    it('refuses a staircase whose exit carries another door too', () => {
        const rules = structuredClone(AP1);
        const e = EFFECT.exits[0];
        const names = apExitNamesByEndpoint(rules);
        const [other] = [...names].find(([, n]) => n && n !== e.exit && n !== e.reverse);
        const text = JSON.stringify(rules).replaceAll(`"${names.get(other)}"`, `"${e.exit}"`);
        expect(() => ctx.P.staircaseShuffleEffect(ctx.atlas, JSON.parse(text))).toThrow(/also carries|lands in/);
    });
});

/** The pool's downs joined to its ups one further on: a layout, as the spoiler writes it. */
const joined = () => {
    const [down, up] = Object.keys(EFFECT.target_groups).map((g) => EFFECT.exits.filter((e) => e.group === g));
    return down.map((d, i) => [d, up[(i + 1) % up.length]]);
};
const spoiler = (rows, arrow = '<=>') => `x\n\nEntrances:\n\n${rows.map(([a, b]) => `${a.label} ${arrow} ${b.label}`).join('\n')}\n\nLocations:\n\n`;

describe('the layout a seed lists', () => {
    it('is read from the spoiler, each pair both ways', () => {
        const { partner, problems } = layoutOf(spoilerPairs(spoiler(joined())), EFFECT);
        expect(problems).toEqual([]);
        expect(partner.size).toBe(EFFECT.exits.length);
        for (const [a, b] of partner) expect(partner.get(b)).toBe(a);
    });
    it('MUTANT: an uncoupled layout is named', () => {
        expect(layoutOf(spoilerPairs(spoiler(joined(), '=>')), EFFECT).problems[0]).toMatch(/one way only: the shuffle is not coupled/);
    });
    it('MUTANT: a pool with the pinned pair in it is named, and so is a staircase left out or listed twice', () => {
        const rows = joined();
        const pinned = { label: 'Level 000 - stairs down at 256,272' };
        expect(EFFECT.exits.map((e) => e.label)).not.toContain(pinned.label);
        const { problems } = layoutOf(spoilerPairs(spoiler([[pinned, rows[0][1]], [rows[0][0], rows[1][1]], ...rows.slice(1)])), EFFECT);
        expect(problems).toContainEqual(`"${pinned.label}" is not a staircase of the pool`);
        expect(problems).toContainEqual(`"${rows[1][1].label}" is listed twice`);
        expect(problems).toContainEqual(`"${rows[0][1].label}" is missing from the spoiler`);
    });
    it('an empty spoiler section is every staircase missing, never a pass', () => {
        expect(layoutOf(spoilerPairs('no entrances here'), EFFECT).problems).toHaveLength(EFFECT.exits.length);
    });
});

describe('a generated seed\'s rules against the recompile of its layout', () => {
    /** The exported document of a layout: the vanilla compile, the staircases re-joined, their rules where they were. */
    const exportOf = (partner) => {
        const doc = structuredClone(AP1);
        const at = new Map(Object.entries(AP1.regions['1']).flatMap(([r, x]) => (x.exits ?? []).map((e) => [e.name, r])));
        for (const r of Object.values(doc.regions['1'])) for (const e of r.exits ?? []) if (partner.has(e.name)) e.connected_region = at.get(partner.get(e.name));
        return doc;
    };
    const setup = () => {
        const { partner } = layoutOf(spoilerPairs(spoiler(joined())), EFFECT);
        const sigma = matchingOf(ctx, doorwaysOf(ctx, apExitNamesByEndpoint(AP1)), partner);
        return { partner, exported: exportOf(partner), recompiled: compileMatching(ctx, sigma).rules };
    };
    it('are equal, rule by rule, and the connections are the layout', () => {
        const { partner, exported, recompiled } = setup();
        const { problems, compared } = ruleDifferences(exported, recompiled);
        expect(problems).toEqual([]);
        expect(compared).toBeGreaterThan(EFFECT.exits.length);
        expect(connectionProblems(exported, AP1, partner)).toEqual([]);
        expect(connectionProblems(AP1, AP1, partner).length).toBeGreaterThan(0);
    });
    it('MUTANT: a staircase rule that charges its arrival is named', () => {
        const { partner, exported, recompiled } = setup();
        // the charge the L5 water would put on whatever staircase lands beside it
        const [name] = partner.keys();
        const region = Object.keys(exported.regions['1']).find((r) => exported.regions['1'][r].exits?.some((e) => e.name === name));
        const exit = exported.regions['1'][region].exits.find((e) => e.name === name);
        exit.access_rule = { rule: 'And', children: [exit.access_rule, SWIM] };
        expect(ruleDifferences(exported, recompiled).problems).toEqual([`${region} → ${exit.connected_region}: the generated rule is stricter than the JS recompile's`]);
    });
});

describe('the exported rule kinds', () => {
    it('read as Has / And / Or, and an unknown one is refused', () => {
        const has = (item_name, count = 1) => ({ rule: 'Has', args: { item_name, count } });
        expect(plainRule(undefined)).toEqual({ rule: 'True_' });
        expect(plainRule({ rule: 'HasAny', args: { item_names: ['A', 'B'] } })).toEqual({ rule: 'Or', children: [has('A'), has('B')] });
        expect(plainRule({ rule: 'And', children: [{ rule: 'HasAllCounts', args: { item_counts: { A: 2 } } }, { rule: 'Has', args: { item_name: 'B' } }] }))
            .toEqual({ rule: 'And', children: [{ rule: 'And', children: [has('A', 2)] }, has('B')] });
        expect(() => plainRule({ rule: 'CanReachRegion', args: {} })).toThrow(/CanReachRegion/);
    });
});

describe('the certifier rows excused by name', () => {
    const o = { landings: new Set(['level_16__r3c7']), ways: new Set(['level_98__r3c3 → level_16__r3c7', 'level_4 → level_5__r1c5']) };
    it('are a staircase of the layout into a freed arrival, on the stricter side only', () => {
        expect(excuse('level_98__r3c3 → level_16__r3c7 holding [Fire]: AP enters, but the arrival stands in an armed lane', o)).toBe('free arrival level_16__r3c7');
        expect(excuse('level_98__r3c3 → level_16__r3c7 (walk-in from level_98__r1c1) holding []: derived false, atlas true', o)).toBe('free arrival level_16__r3c7');
    });
    it.each([
        ['the looser side', 'level_98__r3c3 → level_16__r3c7 holding [Fire]: derived true, atlas false'],
        ['an arrival the producer did not free', 'level_4 → level_5__r1c5 holding []: derived false, atlas true'],
        ['a way that is no staircase of the layout', 'level_16__r1c1 → level_16__r3c7 holding []: derived false, atlas true'],
        ['a location', 'level_16__r3c7 @ Level 016 - Chest (from level_16__r1c1) holding []: derived false, atlas true'],
    ])('⛔ not %s', (_, row) => expect(excuse(row, o)).toBeNull());
});

describe('the certifier rows excused at a live sand trap (rules-l8-weapon)', () => {
    const charges = () => sandTrapCharges(AP1, new Set([...ctx.P.playthroughSandTrapCuts].filter(([, cuts]) => cuts.length).map(([level]) => level)),
        plainRule(ctx.P.playthroughAnalyzerOptions.resolveCondition(KILL_ARM_CONDITION)));
    const o = () => ({ landings: new Set(), ways: new Set(), traps: charges() });
    it('the charges are read from the compile: L8 from the south, the chest of L36, the drills both ways and the rope one sees', () => {
        expect([...charges()].sort()).toEqual(['L28 flag 0: rope@160,64 cleared', 'Level 036 - Chest',
            'level_28__r0c6 → level_28__r6c0', 'level_28__r6c0 → level_28__r0c6', 'level_88__r0c2 → level_88__r9c7', 'level_88__r9c7 → level_88__r0c2',
            'level_8__r6c6 → level_8__r1c6', 'level_91__r1c9 → level_91__r4c1', 'level_91__r4c1 → level_91__r1c9'].sort());
    });
    it('the charged way, the charged location, and a row walked in over the way, on the looser side', () => {
        expect(excuse('level_8__r6c6 → level_8__r1c6 holding []: derived true, atlas false', o())).toBe('sand trap: level_8__r6c6 → level_8__r1c6');
        expect(excuse('level_8__r1c6 → level_16__r1c1 (walk-in from level_8__r6c6) holding []: derived true, atlas false', o())).toBe('sand trap: level_8__r6c6 → level_8__r1c6');
        expect(excuse('level_36 @ Level 036 - Chest (landing 2,7) holding []: derived true, atlas false', o())).toBe('sand trap: Level 036 - Chest');
        expect(excuse('level_28__r0c6 @ L28 flag 0: rope@160,64 cleared holding [Fire]: derived true, atlas false', o())).toBe('sand trap: L28 flag 0: rope@160,64 cleared');
    });
    it.each([
        ['the stricter side', 'level_8__r6c6 → level_8__r1c6 holding []: derived false, atlas true'],
        ['the free way', 'level_8__r1c6 → level_8__r6c6 holding []: derived true, atlas false'],
        ['another way out, not walked in over the trap', 'level_8__r1c6 → level_7 holding []: derived true, atlas false'],
        ['another location of the level', 'level_36 @ Level 036 - Other (landing 2,7) holding []: derived true, atlas false'],
        ['another level', 'level_98__r3c3 → level_16__r3c7 holding [Fire]: derived true, atlas false'],
    ])('⛔ not %s', (_, row) => expect(excuse(row, o())).toBeNull());
});

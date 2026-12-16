/**
 * ⛓ rules-empty-checks — `probe-seedling-er-sweep.mjs`, the ER seeds' beatability check, CAN FAIL.
 *
 * The check it replaces tested `stats.unbeatable`, a field `runPresetHeadless` never sets, so it passed whatever the seed
 * was. Pinned here, on the committed `seedling_er` preset (seed 1) and one fresh build through the instrument's own door:
 *   - the committed preset passes, every location swept, and the goal is read off the data, not typed;
 *   - the fresh seed-1 build IS the committed preset (same text, same digest): the door is the preset's;
 *   - MUTANTS: (a) a goal rule that is never true fails, naming the goal; (b) the goal's location removed fails, naming
 *     the goal item; (c) an `unbeatable` count in `stats` has no influence on either verdict; and a build that threw,
 *     one with no rulesJson, or one whose goal condition this cannot read, each fail by name.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';

const S = await import('./probe-seedling-er-sweep.mjs');
const { SEEDLING_ER_PRESET } = await import('./make-seedling-er-preset.mjs');

const TEXT = readFileSync(SEEDLING_ER_PRESET, 'utf8');
const fresh = () => JSON.parse(TEXT);
const P = '1';
const goalItem = () => fresh().game_info[P].completion_condition.item;
const allLocations = (doc) => Object.values(doc.regions[P]).flatMap((r) => r.locations ?? []);
const goalHolders = (doc) => allLocations(doc).filter((l) => l.item?.name === goalItem());

describe('the committed seedling_er preset', () => {
    it('passes: the goal read off the data is collected, every location swept', () => {
        const doc = fresh();
        expect(S.goalItemsOf(doc)).toEqual([goalItem()]);
        expect(goalHolders(doc).length).toBeGreaterThan(0);
        const v = S.verdictForRun({ rulesJson: doc });
        expect(v.problems).toEqual([]);
        expect(v.pass).toBe(true);
        expect(v.total).toBe(allLocations(doc).length);
        expect(v.swept).toBe(v.total);
        expect(v.missing).toEqual([]);
        expect(v.goal).toEqual([{ item: goalItem(), locations: goalHolders(doc).map((l) => l.name) }]);
        expect(v.digest).toMatch(/^[0-9a-f]{16}$/);
    });
    it('the digest moves when a placement moves', () => {
        const doc = fresh();
        const [a, b] = allLocations(doc).filter((l) => !l.event);
        [a.item, b.item] = [b.item, a.item];
        expect(S.placementDigest(doc)).not.toBe(S.placementDigest(fresh()));
    });
});

describe('MUTANTS: the check fails, by name', () => {
    it('(a) a goal rule that is never true', () => {
        const doc = fresh();
        for (const l of goalHolders(doc)) l.access_rule = { rule: 'False_' };
        const v = S.verdictForRun({ rulesJson: doc });
        expect(v.pass).toBe(false);
        expect(v.problems).toHaveLength(1);
        expect(v.problems[0]).toContain(`the goal item "${goalItem()}" is never collected`);
        for (const l of goalHolders(doc)) {
            expect(v.problems[0]).toContain(l.name);
            expect(v.missing).toContain(l.name);
        }
    });
    it('(a\') the goal region cut off: its every way in is never true', () => {
        const doc = fresh();
        const [holder] = goalHolders(doc);
        const region = Object.values(doc.regions[P]).find((r) => (r.locations ?? []).includes(holder));
        let cut = 0;
        for (const r of Object.values(doc.regions[P])) {
            for (const e of r.exits ?? []) if (e.connected_region === region.name) { e.access_rule = { rule: 'False_' }; cut += 1; }
        }
        expect(cut).toBeGreaterThan(0);
        const v = S.verdictForRun({ rulesJson: doc });
        expect(v.pass).toBe(false);
        expect(v.problems.join('\n')).toContain(holder.name);
    });
    it('(b) the goal location is gone', () => {
        const doc = fresh();
        for (const r of Object.values(doc.regions[P])) r.locations = (r.locations ?? []).filter((l) => l.item?.name !== goalItem());
        const v = S.verdictForRun({ rulesJson: doc });
        expect(v.pass).toBe(false);
        expect(v.problems).toEqual([`no location holds the goal item "${goalItem()}"`]);
    });
    it('(c) an `unbeatable` count in stats has no influence', () => {
        const base = S.verdictForRun({ rulesJson: fresh() });
        for (const stats of [{ unbeatable: 0 }, { unbeatable: 40 }, { unbeatable: 0, beatable: true }]) {
            expect(S.verdictForRun({ rulesJson: fresh(), stats })).toEqual(base);
        }
        const broken = fresh();
        for (const l of goalHolders(broken)) l.access_rule = { rule: 'False_' };
        expect(S.verdictForRun({ rulesJson: broken, stats: { unbeatable: 0 } }).pass).toBe(false);
    });
    it('a build that threw, one with no rulesJson, and a goal this cannot read', () => {
        expect(S.verdictForRun({ error: 'boom' })).toMatchObject({ pass: false, problems: ['the build threw: boom'] });
        expect(S.verdictForRun({ stats: {} })).toMatchObject({ pass: false, problems: ['the build yielded no rulesJson'] });
        expect(S.verdictForRun(null).pass).toBe(false);
        const noGoal = fresh();
        delete noGoal.game_info[P].completion_condition;
        expect(S.verdictForRun({ rulesJson: noGoal }).problems).toEqual([`no completion_condition in game_info[${P}]`]);
        const other = fresh();
        other.game_info[P].completion_condition = { type: 'location_check', location: 'x' };
        expect(S.verdictForRun({ rulesJson: other }).problems[0]).toMatch(/^unsupported completion_condition/);
    });
    it('an unknown rule in the data fails the sweep instead of passing it', () => {
        const doc = fresh();
        goalHolders(doc)[0].access_rule = { rule: 'MutantRule' };
        const v = S.verdictForRun({ rulesJson: doc });
        expect(v.pass).toBe(false);
        expect(v.problems[0]).toMatch(/the sweep threw: evalRule: unknown rule "MutantRule"/);
    });
});

describe('the instrument\'s own build door', () => {
    let run;
    beforeAll(async () => { run = await S.buildErSeed(1); }, 300_000);
    it('seed 1 through buildErSeed is the committed preset, text and digest', async () => {
        expect(run.error).toBeUndefined();
        const { stringifyRulesJson } = await import('../../frontend/modules/shared/rulesJsonBuilder.js');
        expect(stringifyRulesJson(run.rulesJson) === TEXT).toBe(true);
        const v = S.verdictForRun(run);
        expect(v.pass).toBe(true);
        expect(v.digest).toBe(S.placementDigest(fresh()));
    });
});

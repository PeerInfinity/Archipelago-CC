/**
 * ⛓ feather-ledge1 (⚖ the maintainer 2026-12-29) — THE LEDGE COSTS NO CHECK. In every committed world with Level 89's ledge, the
 * same rules with the Feather put back on the part above it (where they had it before: one Swim, no place of its own) reach the
 * same checks for every set of held items tried, over the same rooms (`compare-seedling-reach.mjs`).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareReach, reached, ruleHolds } from './compare-seedling-reach.mjs';

const PRESETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/presets');
const FEATHER = 'Level 089 - Feather', ABOVE = 'level_89__r1c10';
const files = fs.readdirSync(PRESETS).filter((d) => d.startsWith('seedling')).flatMap((d) => fs.readdirSync(path.join(PRESETS, d))
    .map((seed) => path.join(d, seed, `${seed}_rules.json`))).filter((f) => fs.existsSync(path.join(PRESETS, f)));
const read = (f) => JSON.parse(fs.readFileSync(path.join(PRESETS, f), 'utf8'));
const holderOf = (rules) => Object.keys(rules.regions['1']).find((n) => rules.regions['1'][n].locations?.some((l) => l.name === FEATHER));
const worlds = files.map((f) => [f, read(f)]).filter(([, rules]) => holderOf(rules)?.startsWith('level_89__'));

/** The same rules without the ledge: the Feather on the part above it for what the way down costs. */
function withoutTheLedge(rules) {
    const own = structuredClone(rules), regions = own.regions['1'], ledge = holderOf(own);
    const [feather] = regions[ledge].locations;
    feather.access_rule = regions[ABOVE].exits.find((e) => e.connected_region === ledge).access_rule;
    regions[ABOVE].locations.push(feather);
    delete regions[ledge];
    for (const r of Object.values(regions)) r.exits = r.exits.filter((e) => e.connected_region !== ledge);
    return own;
}

describe('Level 89\'s ledge moves no check', () => {
    it('there are worlds to test, and each has the ledge', () => {
        expect(new Set(worlds.map(([f]) => f.split('/')[0]))).toEqual(new Set(['seedling_playthrough', 'seedling_playthrough_maze', 'seedling_er']));
        for (const [f, rules] of worlds) expect(holderOf(rules), f).not.toBe(ABOVE);
    });

    it.each(worlds)('%s: nothing lost, nothing gained, the same rooms', (_f, rules) => {
        const r = compareReach(withoutTheLedge(rules), rules);
        expect([r.lost, r.gained, r.rooms, r.placesNew, r.placesGone]).toEqual([[], [], [], [holderOf(rules)], []]);
    });

    it('it can tell a difference: a ledge that costs two Swims to get to loses the Feather for one', () => {
        const [, rules] = worlds[0], dearer = structuredClone(rules), ledge = holderOf(rules);
        for (const r of Object.values(dearer.regions['1'])) for (const e of r.exits) if (e.connected_region === ledge) e.access_rule = { rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } };
        const r = compareReach(rules, dearer);
        expect(r.differ).toBe(true);
        expect(r.lost).toContain(FEATHER);
        expect(compareReach(dearer, rules).gained).toContain(FEATHER);
    });

    it('a missing room is a difference; an unknown rule kind is refused by name', () => {
        const [, rules] = worlds[0], fewer = structuredClone(rules);
        for (const [n, s] of Object.entries(fewer.preset_sidecars['1'])) if (s.playable_payload?.level === 90) delete fewer.preset_sidecars['1'][n];
        expect(compareReach(rules, fewer, { count: 0 }).rooms).toEqual(['-90']);
        expect(() => ruleHolds({ rule: 'Mystery' }, new Map())).toThrow(/"Mystery"/);
        expect(reached(rules, []).places.size).toBeGreaterThan(0);
    });
});

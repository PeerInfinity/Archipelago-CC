/**
 * rules-er-layout-to-client — a layout of shuffled entrances, written into a rules document (`entranceLayout.js`).
 *
 * The oracle is the producer's own compile of a shuffled layout, the committed `seedling_er`: the same rooms as
 * `seedling_playthrough/AP_1`, its exits named after where they lead there, so names are matched by where a door stands.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

import { EntranceLayoutError, hasLayout, layOutEntrances, placementsOf } from './entranceLayout.js';
import { entranceRandomizationProblems } from './entranceRandomizationCheck.js';

const preset = (dir, seed = readdirSync(new URL(`../../presets/${dir}/`, import.meta.url)).find((f) => f.startsWith('AP_'))) =>
    JSON.parse(readFileSync(new URL(`../../presets/${dir}/${seed}/${seed}_rules.json`, import.meta.url), 'utf8'));
const AP1 = preset('seedling_playthrough', 'AP_1');
const ER = preset('seedling_er');

const doorsOf = (doc) => Object.entries(doc.preset_sidecars['1']).flatMap(([r, s]) => (s.playable_payload?.exits ?? []).map((d) => [`${r}|${d.exit_id}`, d]));
const here = new Map(doorsOf(AP1).filter(([, d]) => d.exitName).map(([at, d]) => [at, d.exitName]));
/** seedling_er's exit name → AP_1's. */
const mine = new Map(doorsOf(ER).filter(([, d]) => d.exitName).map(([at, d]) => [d.exitName, here.get(at)]));
const erBlock = ER.entrance_randomization['1'];
const LAYOUT = {
    er: Object.fromEntries(Object.values(ER.regions['1']).flatMap((r) => r.exits.filter((e) => e.er)
        .map((e) => [mine.get(e.name), { ...e.er, reverse: mine.get(e.er.reverse) }]))),
    block: { ...erBlock, placements: erBlock.placements.map((p) => ({ exit: mine.get(p.exit), target: mine.get(p.target) })) },
};
const exitsOf = (doc) => new Map(Object.values(doc.regions['1']).flatMap((r) => r.exits.map((e) => [e.name, e])));

describe('layOutEntrances', () => {
    const out = layOutEntrances(AP1, '1', LAYOUT);

    it('writes the rooms the producer compiles for that layout, door by door', () => {
        const rooms = (doc) => doorsOf(doc).map(([at, { exitName, ...d }]) => [at, d]);
        expect(rooms(out)).toEqual(rooms(ER));
        expect(rooms(out)).not.toEqual(rooms(AP1));
    });
    it('leads every exit where the producer\'s leads, with its er field', () => {
        const [now, theirs] = [exitsOf(out), exitsOf(ER)];
        for (const [name, to] of mine) {
            expect(now.get(to).connected_region).toBe(theirs.get(name).connected_region);
            expect(now.get(to).er).toEqual(LAYOUT.er[to]);
        }
        expect(out.entrance_randomization).toEqual({ 1: LAYOUT.block });
        expect(entranceRandomizationProblems(out, '1')).toEqual([]);
    });
    it('moves nothing else: undone, it is the document it was given', () => {
        const undone = structuredClone(out);
        delete undone.entrance_randomization;
        const was = exitsOf(AP1);
        for (const [name, e] of exitsOf(undone)) { delete e.er; if (LAYOUT.er[name]) e.connected_region = was.get(name).connected_region; }
        const doors = new Map(doorsOf(AP1));
        for (const [at, d] of doorsOf(undone)) for (const f of ['targetRegion', 'targetExitId', 'target_level', 'target_spawn']) if (f in d) d[f] = doors.get(at)[f];
        expect(undone).toEqual(AP1);
    });
    it('leaves the document it was given alone', () => {
        const before = structuredClone(AP1);
        layOutEntrances(AP1, '1', LAYOUT);
        expect(AP1).toEqual(before);
    });
    it('gives the same document from one that is laid out another way already', () => {
        const [first, second] = Object.values(Object.groupBy(LAYOUT.block.placements, (p) => LAYOUT.er[p.exit].group));
        const downs = first.map((p) => p.exit);
        const ups = second.map((p) => p.exit);
        const other = { er: LAYOUT.er, block: { ...LAYOUT.block, placements: downs.flatMap((d, i) => {
            const u = ups[(i + 5) % ups.length];
            return [{ exit: d, target: u }, { exit: u, target: d }];
        }) } };
        const elsewhere = layOutEntrances(AP1, '1', other);
        expect(hasLayout(elsewhere, '1', LAYOUT.block)).toBe(false);
        expect(layOutEntrances(elsewhere, '1', LAYOUT)).toEqual(out);
    });
    it('knows a document that has the layout', () => {
        expect(hasLayout(out, '1', LAYOUT.block)).toBe(true);
        expect(hasLayout(AP1, '1', LAYOUT.block)).toBe(false);
        expect(placementsOf(AP1, '1').size).toBe(0);
    });
});

describe('⛔ what can\'t be laid out is refused by name', () => {
    const name = LAYOUT.block.placements[0].exit;
    const edited = (edit) => { const doc = structuredClone(AP1); edit(doc); return doc; };
    const door = (doc) => doorsOf(doc).find(([, d]) => d.exitName === name)[1];
    it.each([
        ['a door that does not say where it lands', edited((d) => { delete door(d).target_spawn; }), /doesn't say where it lands/],
        ['an exit no room has a door for', edited((d) => { door(d).exitName = 'elsewhere'; }), /no room has a door for/],
        ['rules without the exit', edited((d) => { exitsOf(d).get(name).name = 'renamed'; }), /these rules have no exit/],
    ])('%s', (_, doc, why) => {
        expect(() => layOutEntrances(doc, '1', LAYOUT)).toThrow(EntranceLayoutError);
        expect(() => layOutEntrances(doc, '1', LAYOUT)).toThrow(why);
    });
    it('a layout that leaves an exit out', () => {
        const block = { ...LAYOUT.block, placements: LAYOUT.block.placements.slice(1) };
        expect(() => layOutEntrances(AP1, '1', { er: LAYOUT.er, block })).toThrow(/shuffle other exits/);
    });
    it('the committed maze rooms: their doors don\'t say where they land', () => {
        expect(() => layOutEntrances(preset('seedling_playthrough_maze'), '1', LAYOUT)).toThrow(/doesn't say where it lands/);
    });
});

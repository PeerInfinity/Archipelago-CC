/**
 * conceptLibraryPanel/conceptLibrary — grouping, the source of every text, the filters; over small packs made here, and
 * over the committed packs (every text there has a source). The mutants change the real source text and must turn their
 * assertion red.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { PACK_CONCEPT_KINDS } from '../packConcepts/packConcepts.js';
import { CONCEPTS, instancesOf } from '../procgenCore/concepts.js';
import { conceptSourceOf } from '../procgenCore/conceptSources.js';
import { importClosure } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';
import * as LIB from './conceptLibrary.js';

const {
    APP_SET, KIND_LABELS, MARKS, SOURCE_FILTERS, buildEntries, entryMarks, filterChoices, filterEntries, isUnreviewed, loadLibrary, markOf, sourceLine, textsOf,
} = LIB;

const APPROVED = { by: 'someone', date: '2026-01-02' };
const SOURCES = {
    game: { type: 'game', name: 'A Game', path: 'x.json', credit: 'By its author', licence: 'Free' },
    changed: { type: 'game', name: 'A Game', path: 'x.json', reworded_by: { model: 'claude-opus-5-6', date: '2026-01-01' }, approved: APPROVED },
    model: { type: 'model', model: 'claude-opus-5-5', date: '2026-01-01' },
    checked: { type: 'model', model: 'unrecorded', family: 'Claude Opus', date: '2026-01-01', approved: APPROVED },
    person: { type: 'person', name: 'An Artist' },
    personChanged: { type: 'person', name: 'An Artist', reworded_by: { model: 'claude-opus-5-6', date: '2026-01-01' } },
    hand: { type: 'authored', by: 'someone' },
    fill: { type: 'derived', from: ['game'], by: 'R1@1' },
};
const provenance = (dflt, groups = {}) => ({ sources: SOURCES, default: dflt, groups });

/** Two sets: `base` (a game's) and `skin` (other names for it, one text reworded, one text left to the base). */
function files() {
    return {
        'packs.json': { schema_version: 1, packs: [{ id: 'base', name: 'Base', title: 'Base, the long title' }, { id: 'skin', name: 'Skin' }] },
        'base/pack.json': { schema_version: 1, id: 'base', title: 'b', licence: 'L', credit: 'C', layers: { concepts: 'c.json', text: 't.json', art: 'never-read.json' } },
        'base/c.json': { schema_version: 1, provenance: provenance('game'), concepts: {
            'base:place/town': { kind: 'place', name: 'Town', text: { icon: 'base:town/icon', tooltip: 'base:town/tip' } },
            'base:task/dig': { kind: 'task', name: 'Dig', text: { description: 'base:dig/text' } },
        } },
        'base/t.json': { schema_version: 1, provenance: provenance('game'), strings: {
            'base:town/icon': 'T', 'base:town/tip': 'One<br>two {someThing}', 'base:town/tip/maze': 'In the maze', 'base:dig/text': 'Dig a hole', 'base:title': 'The Game',
        } },
        'skin/pack.json': { schema_version: 1, id: 'skin', title: 's', licence: 'L', layers: { concepts: 'c.json', text: 't.json' } },
        'skin/c.json': { schema_version: 1, provenance: provenance('model'), concepts: {
            'skin:place/town': { kind: 'place', name: 'Stage', presents: 'base:place/town', text: { tooltip: 'skin:town/tip' } },
            'skin:task/dig': { kind: 'task', name: 'Drum', presents: 'base:task/dig', src: 'checked', text: { description: 'base:dig/text' } },
            'skin:object/gate': { kind: 'object', name: 'Gate', presents: 'guardian' },
        } },
        'skin/t.json': { schema_version: 1, provenance: provenance('changed'), strings: { 'skin:town/tip': 'Changed' } },
    };
}
const io = (f = files()) => ({ base: 'mem:/packs/', readJson: async (url) => {
    const name = url.slice('mem:/packs/'.length);
    if (!(name in f)) throw new Error(`no ${name}`);
    return structuredClone(f[name]);
} });
const load = async (lib = LIB, f = files()) => lib.buildEntries((await lib.loadLibrary(io(f))).sets);
const byId = (entries, id) => entries.find((e) => e.id === id);
const marksOf = (entry, lib = LIB) => entry.versions.map((v) => v.texts.map((t) => `${t.label}: ${lib.markOf(t.source)}`));

const FILE = fileURLToPath(new URL('./conceptLibrary.js', import.meta.url));
let n = 0;
async function mutantOf(from, to) {
    const src = readFileSync(FILE, 'utf8');
    expect(src.split(from).length - 1, from).toBe(1);
    const file = FILE.replace(/\.js$/, `.mutant-${process.pid}-${n += 1}.mjs`);
    writeFileSync(file, src.replace(from, to));
    try { return await import(/* @vite-ignore */ pathToFileURL(file).href); } finally { rmSync(file); }
}

describe('grouping', () => {
    it('one entry per thing, its versions inside, named by the first set', async () => {
        const town = byId(await load(), 'base:place/town');
        expect([town.name, town.also, town.kind, town.symbol]).toEqual(['Town', ['Stage'], 'place', 'T']);
        expect(town.versions.map((v) => v.title)).toEqual(['Base', 'Skin']);
    });
    it('a text the set takes from the set below it is shown, with that set\'s source', async () => {
        const dig = byId(await load(), 'base:task/dig');
        expect(dig.versions[1].texts.map((t) => [t.text, markOf(t.source)])).toEqual([['Drum', 'ai'], ['Dig a hole', 'game']]);
    });
    it('a variant of a text is in its version; a text of no entry is an entry under Other texts', async () => {
        const entries = await load();
        expect(byId(entries, 'base:place/town').versions[0].texts.map((t) => t.label)).toEqual(['Name', 'Symbol', 'Hover text', 'Hover text (maze)']);
        expect(byId(entries, 'base:title')).toMatchObject({ kind: 'other', name: 'The Game' });
    });
    it('a line break and a placeholder read as such', async () => {
        const tip = byId(await load(), 'base:place/town').versions[0].texts.find((t) => t.slot === 'tooltip');
        expect(tip).toMatchObject({ text: 'One\ntwo [some thing]', bracketed: true });
    });
    it('the app\'s own concepts: in a set\'s entry when one shows them, else an entry of their own; the rules both ways round', async () => {
        const entries = await load();
        for (const id of Object.keys(CONCEPTS)) expect(byId(entries, id), id).toBeTruthy();
        expect(byId(entries, 'guardian').versions.map((v) => v.set)).toEqual(['skin']);
        expect(byId(entries, 'guardian').rules[0].text).toBe('It is defeated with: Sword.');
        expect(byId(entries, 'sword').rules[0].text).toBe('It defeats: Gate.');
        expect(byId(entries, 'door').rules[0].text).toBe('It is opened with: Key (of the same colour).');
        expect(byId(entries, 'key').versions[0].set).toBe(APP_SET.id);
        expect(byId(entries, 'key').versions[0].texts).toHaveLength(1 + instancesOf(CONCEPTS.key).length);
    });
    it('every concept kind has a heading', () => {
        for (const kind of PACK_CONCEPT_KINDS) expect(KIND_LABELS[kind], kind).toBeTruthy();
    });
});

describe('where a text comes from', () => {
    it('one mark per source type; a missing source is "Source unknown"', () => {
        const got = Object.fromEntries(Object.entries(SOURCES).map(([id, s]) => [id, markOf(s)]));
        expect(got).toEqual({ game: 'game', changed: 'reworded', model: 'ai', checked: 'ai', person: 'person', personChanged: 'personReworded', hand: 'authored', fill: 'derived' });
        for (const nothing of [null, undefined, {}, { type: 'rumour' }]) expect(markOf(nothing)).toBe('unknown');
        expect(new Set(Object.values(MARKS)).size).toBe(Object.keys(MARKS).length);
    });
    it('"not reviewed yet" is for AI\'s words without a recorded review, and only for them', () => {
        expect(Object.keys(SOURCES).filter((id) => isUnreviewed(SOURCES[id]))).toEqual(['model', 'personChanged']);
    });
    it('a mixed entry: three marks, each on its own text', async () => {
        const town = byId(await load(), 'base:place/town');
        expect(marksOf(town)).toEqual([['Name: game', 'Symbol: game', 'Hover text: game', 'Hover text (maze): game'], ['Name: ai', 'Hover text: reworded']]);
        expect(entryMarks(town)).toEqual(['game', 'reworded', 'ai']);
    });
    it('the source lines', () => {
        expect(sourceLine(SOURCES.game)).toBe('Original game: A Game. By its author. Licence: Free.');
        expect(sourceLine(SOURCES.changed)).toBe('Game, reworded by AI: A Game, reworded by Claude Opus 5.6, 2026-01-01. Reviewed 2026-01-02.');
        expect(sourceLine(SOURCES.model)).toBe('AI: written by Claude Opus 5.5, 2026-01-01. Not reviewed yet.');
        expect(sourceLine(SOURCES.checked)).toBe('AI: written by Claude Opus (exact model not recorded), 2026-01-01. Reviewed 2026-01-02.');
        expect(sourceLine(null)).toBe('Source unknown.');
    });
    it('a source with no credit or licence of its own has the pack\'s', async () => {
        const f = files();
        f['base/c.json'].provenance.sources = { ...SOURCES, game: { type: 'game', name: 'A Game', path: 'x.json' } };
        const own = byId(await load(LIB, f), 'base:place/town').versions[0].texts[0].source;
        expect([own.credit, own.licence]).toEqual(['C', 'L']);
    });
});

describe('a broken pack', () => {
    it('is one failed row; the rest works, and a text it held is shown as missing, not as of unknown source', async () => {
        const f = files();
        delete f['base/t.json'];
        const { sets, failed, nothingLoaded } = await loadLibrary(io(f));
        expect([sets.map((s) => s.id), failed.map((x) => x.title), nothingLoaded]).toEqual([['skin'], ['Base'], false]);
        const entries = buildEntries(sets);
        const dig = byId(entries, 'base:task/dig');
        expect(dig.versions[0].texts.map((t) => [t.text, t.missing])).toEqual([['Drum', false], ['(not loaded)', true]]);
        expect(entryMarks(dig)).toEqual(['ai']);
        expect(filterChoices(entries, sets).sources.map(([id]) => id)).not.toContain('unknown');
        for (const f of [{ source: 'unknown' }, { search: 'not loaded' }]) expect(filterEntries(entries, f)).toEqual([]);
        expect(filterEntries(entries, { described: true })).not.toContain(dig);
    });
    it('a pack its own reader refuses is broken too; all broken is said', async () => {
        const f = files();
        f['skin/c.json'].concepts['skin:place/town'].kind = 'nonsense';
        expect((await loadLibrary(io(f))).failed.map((x) => x.id)).toEqual(['skin']);
        delete f['base/pack.json'];
        expect((await loadLibrary(io(f))).nothingLoaded).toBe(true);
    });
});

describe('the filters', () => {
    const ids = (entries, f) => filterEntries(entries, f).map((e) => e.id);
    it('kind, set, source, description, search', async () => {
        const e = await load();
        expect(ids(e, {})).toHaveLength(e.length);
        expect(ids(e, { kind: 'place' })).toEqual(['base:place/town']);
        expect(ids(e, { set: 'skin' })).toEqual(['base:place/town', 'guardian', 'base:task/dig']);
        expect(ids(e, { source: 'reworded' })).toEqual(['base:place/town']);
        expect(ids(e, { set: 'base', source: 'reworded' })).toEqual([]);
        expect(ids(e, { source: 'unreviewed', set: 'skin' })).toEqual(['base:place/town', 'guardian']);
        expect(ids(e, { described: true })).toEqual(['base:place/town', 'base:task/dig', 'base:title']);
        expect(ids(e, { search: ' SOME THING ' })).toEqual(['base:place/town']);
    });
    it('a thing of two kinds is found under each, and stands in the first set\'s group', async () => {
        const f = files();
        f['skin/c.json'].concepts['skin:object/town'] = { ...f['skin/c.json'].concepts['skin:place/town'], kind: 'object', presents: 'thing' };
        f['base/c.json'].concepts['base:character/town'] = { kind: 'character', name: 'T', presents: 'thing' };
        const e = await load(LIB, f);
        expect(byId(e, 'thing').kind).toBe('character');
        for (const kind of ['character', 'object']) expect(ids(e, { kind })).toContain('thing');
    });
    it('offers only the choices that find something', async () => {
        const { sets } = await loadLibrary(io());
        const e = buildEntries(sets);
        const c = filterChoices(e, sets);
        expect(c.sets).toEqual([['base', 'Base'], ['skin', 'Skin'], [APP_SET.id, APP_SET.title]]);
        for (const [field, list] of [['kind', c.kinds], ['set', c.sets], ['source', c.sources]]) {
            for (const [value] of list) expect(ids(e, { [field]: value }).length, value).toBeGreaterThan(0);
        }
        expect(c.sources.map(([id]) => id)).not.toContain('person');
        expect(Object.keys(SOURCE_FILTERS)).toContain('person');
    });
});

describe('an entry about a thing of another set', () => {
    const withNotes = (about) => {
        const f = files();
        f['packs.json'].packs.push({ id: 'notes', name: 'Notes' });
        f['notes/pack.json'] = { schema_version: 1, id: 'notes', title: 'n', licence: 'L', layers: { concepts: 'c.json', text: 't.json' } };
        f['notes/c.json'] = { schema_version: 1, provenance: provenance('model'), concepts: { 'notes:place/a': { kind: 'place', name: 'Town', about, text: { story: 'notes:a' } } } };
        f['notes/t.json'] = { schema_version: 1, provenance: provenance('model'), strings: { 'notes:a': 'A story' } };
        return f;
    };
    const storyHolders = async (lib, about) => (await load(lib, withNotes(about))).filter((e) => textsOf(e).some((t) => t.slot === 'story')).map((e) => e.id);
    it('is a version of that thing, and adds no thing of its own', async () => {
        const without = await load();
        for (const about of ['base:place/town', 'guardian']) {
            expect((await load(LIB, withNotes(about))).map((e) => e.id)).toEqual(without.map((e) => e.id));
            expect(await storyHolders(LIB, about)).toEqual([about]);
        }
    });
    it('about nothing known: the set is refused by name, the rest works', async () => {
        for (const about of ['nothing', 'base:place/nowhere', 'skin:place/town', 'notes:place/a']) {
            const { sets, failed } = await loadLibrary(io(withNotes(about)));
            expect(failed.map((x) => x.id), about).toEqual(['notes']);
            expect(failed[0].error.message).toContain(`concept "notes:place/a" is about "${about}"`);
            expect(sets.map((x) => x.id)).toEqual(['base', 'skin']);
        }
    });
    it('about a thing of a set that did not load: not its fault, it is shown', async () => {
        const f = withNotes('base:place/town');
        delete f['base/c.json'];
        const { failed } = await loadLibrary(io(f));
        expect(failed.map((x) => x.id)).toEqual(['base']);
    });
    it('mutant: `about` ignored', async () => {
        const m = await mutantOf('c.presents ?? c.about ?? key', 'c.presents ?? key');
        expect(await storyHolders(m, 'guardian')).not.toEqual(['guardian']);
    });
});

describe('the committed packs', () => {
    it('no entry that is about a thing adds a thing', async () => {
        const { sets } = await loadLibrary(nodePackIo());
        const isAbout = ({ pack }) => Object.values(pack.layers.concepts?.concepts ?? {}).some((c) => c.about);
        expect(sets.some(isAbout)).toBe(true);
        expect(buildEntries(sets).map((e) => e.id)).toEqual(buildEntries(sets.filter((x) => !isAbout(x))).map((e) => e.id));
    });
    const all = () => loadLibrary(nodePackIo());
    it('all load, and every string and concept of every one is shown with a known source', async () => {
        const { sets, failed } = await all();
        expect(failed).toEqual([]);
        const entries = buildEntries(sets);
        const shown = entries.flatMap(textsOf);
        expect(shown.filter((t) => t.missing || markOf(t.source) === 'unknown')).toEqual([]);
        // Every text of a pack is in one of its versions (a placeholder counts as such, whatever it reads as).
        for (const { id, pack } of sets) {
            const bare = (t) => t.replace(/<br\s*\/?>/gi, '\n').replace(/\{[^}]*\}|\[[^\]]*\]/g, '…');
            const words = new Set(entries.flatMap((e) => e.versions).filter((v) => v.set === id).flatMap((v) => v.texts.map((t) => bare(t.text))));
            const raw = [...Object.values(pack.layers.text?.strings ?? {}), ...Object.values(pack.layers.concepts?.concepts ?? {}).flatMap((c) => [c.name, c.description ?? c.name])];
            const lost = raw.filter((t) => !words.has(bare(t)));
            expect(lost, id).toEqual([]);
        }
    });
    /** The texts marked AI that are, in the same place of the same thing, the game's own. */
    const wronglyAi = (sets) => buildEntries(sets).flatMap((e) => {
        const texts = e.versions.flatMap((v) => v.texts);
        return texts.filter((t) => markOf(t.source) === 'ai' && texts.some((g) => markOf(g.source) === 'game' && g.slot === t.slot && g.text === t.text))
            .map((t) => `${e.id}/${t.slot}`);
    });
    it('no text marked AI is the game\'s own text for the same thing; a record without its groups is caught', async () => {
        expect(wronglyAi((await all()).sets)).toEqual([]);
        const base = nodePackIo();
        const { sets } = await loadLibrary({ ...base, readJson: async (url) => {
            const json = await base.readJson(url);
            const p = json.provenance;
            // A set whose usual source is a model: without its groups, all it holds is the model's.
            return p?.groups && p.sources[p.default].type === 'model' ? { ...json, provenance: { ...p, groups: {} } } : json;
        } });
        expect(wronglyAi(sets)).not.toEqual([]);
    });
    it('the note about brackets is true: no committed text has brackets of its own', async () => {
        for (const { pack } of (await all()).sets) expect(JSON.stringify(Object.values(pack.layers.text?.strings ?? {})).slice(1, -1)).not.toMatch(/[[\]]/);
    });
    it('a source whose note says a text was reworded has the field', async () => {
        for (const { id, pack } of (await all()).sets) {
            for (const layer of Object.values(pack.layers)) {
                for (const [sid, s] of Object.entries(layer.provenance.sources)) {
                    if (s.type === 'game' && /reworded/.test(s.note ?? '')) expect(s.reworded_by, `${id}/${sid}`).toBeTruthy();
                }
            }
        }
    });
});

describe('the app\'s own concepts have a source', () => {
    it('each concept and each instance: AI, with no review recorded, and its commit in the note', () => {
        for (const [id, c] of Object.entries(CONCEPTS)) {
            for (const s of [conceptSourceOf(id), ...(c.params ? instancesOf(c).map((i) => conceptSourceOf(id, i.id)) : [])]) {
                expect([markOf(s), isUnreviewed(s)], id).toEqual(['ai', true]);
                expect(s.note).toMatch(/[0-9a-f]{7,}.*Co-Authored-By/);
            }
            // An instance the record does not know would fall to the table's own source: the first colours are older.
            if (c.params) for (const i of instancesOf(c)) expect(conceptSourceOf(id, i.id), i.id).not.toBe(conceptSourceOf(id));
        }
    });
    it('⛔ the engine closure does not reach the record', () => {
        expect(importClosure().filter((f) => /conceptSources|contentPacks/.test(f))).toEqual([]);
    });
});

describe('mutants of the real source', () => {
    const mutant = mutantOf;
    const townMarks = async (lib) => lib.entryMarks(byId(await load(lib), 'base:place/town'));

    it('everything "game"', async () => {
        const m = await mutant("case 'model': return 'ai';", "case 'model': return 'game';");
        expect(await townMarks(m)).not.toEqual(await townMarks(LIB));
    });
    it('`reworded_by` ignored', async () => {
        const m = await mutant("return source.reworded_by ? 'reworded' : 'game';", "return 'game';");
        expect(await townMarks(m)).not.toEqual(await townMarks(LIB));
    });
    it('the review state dropped', async () => {
        const m = await mutant(' && !source.approved;', ';');
        expect(m.isUnreviewed(SOURCES.checked)).not.toBe(isUnreviewed(SOURCES.checked));
    });
    it('a missing text counted among the sources', async () => {
        const m = await mutant('texts.filter((t) => !t.missing)', 'texts');
        const f = files();
        delete f['base/t.json'];
        expect(m.entryMarks(byId(await load(m, f), 'base:task/dig'))).toContain('unknown');
    });
    it('an unknown source called the game\'s', async () => {
        const m = await mutant("default: return 'unknown';", "default: return 'game';");
        expect(m.markOf(null)).not.toBe(markOf(null));
    });
});

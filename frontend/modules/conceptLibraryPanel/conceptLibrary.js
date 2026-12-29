/**
 * conceptLibraryPanel/conceptLibrary — **THE LIBRARY'S DATA, DOM-FREE.** Loads the `concepts` and `text` layers of every
 * content pack, puts the entries that are the same thing (`presents`) or say something about it (`about`) into ONE entry
 * with its versions inside, and says of every text where it comes from.
 *
 *   entry    { id, kind, kinds, name, also, symbol, rules: [text], versions: [version] }
 *   version  { set, title, texts: [text] }        one per content set that has this thing
 *   text     { slot, label, text, source, bracketed, missing }
 *
 * ⛓ `source` is the pack's own provenance record with the pack's credit and licence as the fallback, or null when there
 * is none: a text without a source is SHOWN, as "Source unknown"; it is never left out and never called a game's.
 * A `missing` text is one whose set did not load: its place is shown, with no mark, for its source is not unknown, only
 * not here; the marks and the filters pass over it.
 *
 * ⛔ No pack, game or author is named here: titles, credits and licences are the packs' own.
 */
import { loadPackStack, parseRegistry } from '../contentPacks/contentPacks.js';
import { checkLayerProvenance } from '../contentPacks/provenance.js';
import { parseConceptsManifest } from '../packConcepts/packConcepts.js';
import { parseTextManifest } from '../textLibrary/textLibrary.js';
import { CONCEPTS, RELATIONS, instancesOf } from '../procgenCore/concepts.js';
import { conceptSourceOf } from '../procgenCore/conceptSources.js';

/** The groups of the list, in order: concept kind → heading. */
export const KIND_LABELS = Object.freeze({
    place: 'Places', character: 'Characters', object: 'Things', info: 'Information', task: 'Tasks',
    resource: 'Items and resources', boon: 'Perks', stat: 'Skills', terrain: 'Tiles', hazard: 'Hazards', other: 'Other texts',
});

/** The set of the concepts that only the app's own table has. */
export const APP_SET = Object.freeze({ id: 'app', title: 'Built into the app' });

export const NOT_REVIEWED = 'not reviewed yet';
const MISSING_TEXT = '(not loaded)';

const SLOT_LABELS = Object.freeze({
    name: 'Name', icon: 'Symbol', plural: 'Plural', colour: 'Colour', description: 'Description', tooltip: 'Hover text',
    checkMessage: 'When found', blocked: 'When blocked', passedWith: 'When passed', says: 'Says', body: 'Text',
    rules: 'What it does in the rules',
});
/** The slots that only name a thing; any other one describes it. */
const NAMING_SLOTS = Object.freeze(['name', 'icon', 'plural', 'colour']);

/** `someWord` / `some-word` → `some word`. */
const plainWords = (id) => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const labelOf = (slot) => SLOT_LABELS[slot] ?? capital(plainWords(slot));

/** A text as a player reads it: `<br>` is a line break, a placeholder is its own words in brackets. */
function shownText(raw) {
    const joined = Array.isArray(raw) ? raw.join(', ') : raw;
    const text = joined.replace(/<br\s*\/?>/gi, '\n').replace(/\{([A-Za-z0-9_-]+)\}/g, (_, name) => `[${plainWords(name)}]`);
    return { text, bracketed: /\{[A-Za-z0-9_-]+\}/.test(joined) };
}
const makeText = (slot, raw, source, label = labelOf(slot)) => Object.freeze({ slot, label, source, missing: false, ...shownText(raw) });
const missingText = (slot) => Object.freeze({ ...makeText(slot, MISSING_TEXT, null), missing: true });

/* ── where a text comes from ── */

export const MARKS = Object.freeze({
    game: 'Original game', reworded: 'Game, reworded by AI', personReworded: 'Person, reworded by AI', ai: 'AI', person: 'Person',
    authored: 'Made for this app', derived: 'Calculated', unknown: 'Source unknown',
});

/** The mark of a source: a key of `MARKS`. "Reworded" comes from the field `reworded_by` only, never from a note. */
export function markOf(source) {
    switch (source?.type) {
        case 'game': return source.reworded_by ? 'reworded' : 'game';
        case 'person': return source.reworded_by ? 'personReworded' : 'person';
        case 'model': return 'ai';
        case 'authored': return 'authored';
        case 'derived': return 'derived';
        default: return 'unknown';
    }
}

/** Did AI write or change this, with no review recorded? */
export const isUnreviewed = (source) => ['ai', 'reworded', 'personReworded'].includes(markOf(source)) && !source.approved;

/** `claude-opus-5-5` → `Claude Opus 5.5`. */
const modelName = (id) => id.split('-').map(capital).join(' ').replace(/(\d+) (\d+)$/, '$1.$2');
const sentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
const reviewLine = (s) => (s.approved ? `Reviewed ${s.approved.date}.` : `${capital(NOT_REVIEWED)}.`);
const writerOf = (s) => `${s.model === 'unrecorded' ? `${s.family} (exact model not recorded)` : modelName(s.model)}, ${s.date}`;

/** The full source line of a card. */
export function sourceLine(source) {
    const mark = markOf(source);
    const rights = [source?.credit && sentence(source.credit), source?.licence && sentence(`Licence: ${source.licence}`)];
    const line = (...parts) => parts.filter(Boolean).join(' ');
    switch (mark) {
        case 'game': case 'person': return line(sentence(`${MARKS[mark]}: ${source.name}`), ...rights);
        case 'reworded': case 'personReworded':
            return line(`${MARKS[mark]}: ${source.name}, reworded by ${modelName(source.reworded_by.model)}, ${source.reworded_by.date}.`,
                reviewLine(source), ...rights);
        case 'ai': return line(`AI: written by ${writerOf(source)}.`, reviewLine(source));
        case 'authored': return sentence(`Made for this app by ${source.by}`);
        case 'derived': return source.rulesBy
            ? line(`Calculated by the app from its own rules, which were written by ${writerOf(source.rulesBy)}.`, reviewLine(source.rulesBy))
            : sentence(`Calculated by ${source.by} from ${source.from.join(', ')}`);
        default: return 'Source unknown.';
    }
}

/* ── loading ── */

/** The thing a pack concept belongs to. */
const thingOf = (key, c) => c.presents ?? c.about ?? key;

/** Why a set's `about` names nothing, or null. A thing of a pack that did not load is not here to be asked for. */
function aboutRefusal(pack, things, lost) {
    for (const [key, { about }] of Object.entries(pack.layers.concepts?.concepts ?? {})) {
        if (about === undefined || things.has(about) || lost.has(about.split(':')[0])) continue;
        return `pack "${pack.id}" concept "${key}" is about "${about}", which is no concept of the app's table and no thing of any pack`;
    }
    return null;
}

const LAYERS = Object.freeze(['concepts', 'text']);

/**
 * Read the packs through `io` (`{ base, readJson }`). Each pack loads alone, so a broken one is a row of `failed`
 * (`{ id, title }`) and the others still load. Throws only when the list of packs itself cannot be read.
 */
export async function loadLibrary(io) {
    const registry = parseRegistry(await io.readJson(new URL('packs.json', io.base).href));
    const results = await Promise.all(registry.packs.map(async (id) => {
        const title = registry.names[id];
        try {
            const [pack] = await loadPackStack([id], { ...io, only: LAYERS });
            if (pack.layers.concepts) parseConceptsManifest(pack.layers.concepts, id);
            if (pack.layers.text) parseTextManifest(pack.layers.text, id);
            return { id, title, pack };
        } catch (error) {
            return { id, title, error };
        }
    }));
    const lost = new Set(results.filter((r) => r.error).map((r) => r.id));
    const things = new Set([...Object.keys(CONCEPTS), ...results.flatMap((r) => Object.entries(r.pack?.layers.concepts?.concepts ?? {}))
        .filter(([, c]) => c.about === undefined).map(([key, c]) => thingOf(key, c))]);
    for (const r of results) {
        const why = r.pack && aboutRefusal(r.pack, things, lost);
        if (why) { r.error = new Error(why); delete r.pack; }
    }
    const failed = results.filter((r) => r.error);
    return { sets: results.filter((r) => r.pack?.layers.concepts || r.pack?.layers.text), failed, nothingLoaded: failed.length === results.length };
}

/** One loaded set's texts and concepts, each with a way to ask for its source. */
function readSet({ id, title, pack }) {
    const sourcesOf = (layer) => {
        const json = pack.layers[layer];
        if (!json) return () => null;
        const { block, sourceOf } = checkLayerProvenance(id, layer, json);
        const complete = new Map(Object.entries(block.sources).map(([sid, s]) => [sid, Object.freeze({
            ...s, credit: s.credit ?? pack.pack.credit, licence: s.licence ?? pack.pack.licence,
        })]));
        return (key) => complete.get(sourceOf.get(key)) ?? null;
    };
    return {
        id, title,
        concepts: Object.entries(pack.layers.concepts?.concepts ?? {}),
        conceptSource: sourcesOf('concepts'),
        texts: new Map(Object.entries({ ...pack.layers.text?.strings, ...pack.layers.text?.lists })),
        textSource: sourcesOf('text'),
    };
}

/* ── grouping ── */

/** What the app's rules say about a concept: `[words before the names, the other concepts' ids]`, both ways round. */
const RELATION_WORDS = Object.freeze({
    weakness: ['It is defeated with', 'It defeats'],
    crossedWith: ['It is crossed with', 'It crosses'],
    openedBy: ['It is opened with', 'It opens'],
});

function ruleTexts(id, concepts, nameOf) {
    const lines = [];
    const say = (words, others) => {
        if (!others.length) return;
        const names = others.map((o) => `${nameOf(o)}${concepts[id].params?.length && concepts[o].params?.length
            ? ` (of the same ${concepts[o].params.map((p) => p.key).join(', ')})` : ''}`);
        lines.push(`${words}: ${names.join(', ')}.`);
    };
    for (const relation of RELATIONS) {
        const [forward, back] = RELATION_WORDS[relation];
        say(forward, concepts[id].relations?.[relation] ?? []);
        say(back, Object.keys(concepts).filter((o) => concepts[o].relations?.[relation]?.includes(id)));
    }
    if (!lines.length) return [];
    return [makeText('rules', lines.join('\n'), Object.freeze({ type: 'derived', rulesBy: conceptSourceOf(id) }))];
}

/** The version the app's own table gives a concept no set has. */
function appVersion(id, concept) {
    const instances = concept.params?.length
        ? instancesOf(concept).map((i) => makeText('colour', concept.presentation[i.id].name, conceptSourceOf(id, i.id),
            capital(concept.params.map((p) => p.key).join(', ')))) : [];
    return { set: APP_SET.id, title: APP_SET.title, kind: 'object', texts: [makeText('name', capital(plainWords(id)), conceptSourceOf(id)), ...instances] };
}

/**
 * The entries of the loaded sets, in the order of `KIND_LABELS`, then of the sets.
 * @param {Array} sets `loadLibrary(...).sets`
 */
export function buildEntries(sets, concepts = CONCEPTS) {
    const read = sets.map(readSet);
    const versionsOf = new Map();   // thing id → versions
    const used = new Map();         // text key → [{ slot, texts }]: the versions that show it
    const add = (thing, version) => versionsOf.set(thing, [...(versionsOf.get(thing) ?? []), version]);

    for (const set of read) {
        for (const [key, c] of set.concepts) {
            const own = set.conceptSource(key);
            const texts = [makeText('name', c.name, own)];
            if (c.description) texts.push(makeText('description', c.description, own));
            for (const [slot, ref] of Object.entries(c.text ?? {})) {
                // ⛓ A set may point at a text of the set it goes on top of: it is that set's text, with that set's source.
                const holder = set.texts.has(ref) ? set : read.find((s) => s.texts.has(ref));
                texts.push(holder ? makeText(slot, holder.texts.get(ref), holder.textSource(ref)) : missingText(slot));
                used.set(ref, [...(used.get(ref) ?? []), { slot, texts }]);
            }
            add(thingOf(key, c), { set: set.id, title: set.title, kind: c.kind, texts });
        }
    }
    // The texts no entry names: a variant (`<a text's key>/<where>`) belongs to that text's version; any other is an entry of its own.
    for (const set of read) {
        for (const [key, raw] of set.texts) {
            if (used.has(key)) continue;
            const base = [...used.keys()].filter((k) => key.startsWith(`${k}/`)).sort((a, b) => b.length - a.length)[0];
            const source = set.textSource(key);
            if (base) {
                const where = plainWords(key.slice(base.length + 1));
                for (const { slot, texts } of used.get(base)) texts.push(makeText(slot, raw, source, `${labelOf(slot)} (${where})`));
            } else {
                add(key, { set: set.id, title: set.title, kind: 'other', texts: [makeText('text', raw, source, capital(plainWords(key.split(/[:/]/).pop())))] });
            }
        }
    }
    for (const [id, concept] of Object.entries(concepts)) if (!versionsOf.has(id)) add(id, appVersion(id, concept));

    const nameOf = (id) => versionsOf.get(id)[0].texts[0].text;
    const slotOrder = Object.keys(SLOT_LABELS);
    const rank = (t) => (slotOrder.includes(t.slot) ? slotOrder.indexOf(t.slot) : slotOrder.length);
    const entries = [...versionsOf].map(([id, versions]) => {
        const names = [...new Set(versions.map((v) => v.texts[0].text))];
        return Object.freeze({
            id, kind: versions[0].kind, kinds: [...new Set(versions.map((v) => v.kind))],
            name: names[0], also: names.slice(1),
            symbol: versions[0].texts.find((t) => t.slot === 'icon')?.text ?? '',
            rules: concepts[id] ? ruleTexts(id, concepts, nameOf) : [],
            versions: versions.map((v) => Object.freeze({ set: v.set, title: v.title, texts: [...v.texts].sort((a, b) => rank(a) - rank(b)) })),
        });
    });
    const kinds = Object.keys(KIND_LABELS);
    return entries.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
}

/** Every text of an entry, the rules line included. */
export const textsOf = (entry) => [...entry.rules, ...entry.versions.flatMap((v) => v.texts)];
const present = (texts) => texts.filter((t) => !t.missing);

/** The marks an entry contains, in the order of `MARKS`; the rules line is the app's note about it, not a version. */
export function entryMarks(entry) {
    const found = new Set(present(entry.versions.flatMap((v) => v.texts)).map((t) => markOf(t.source)));
    return Object.keys(MARKS).filter((m) => found.has(m));
}

/* ── the filters ── */

/** The source filter's choices: id → `{ label, test(source) }`. */
export const SOURCE_FILTERS = Object.freeze({
    game: { label: 'From the original game', test: (s) => markOf(s) === 'game' },
    reworded: { label: 'Reworded by AI', test: (s) => ['reworded', 'personReworded'].includes(markOf(s)) },
    ai: { label: 'Written by AI', test: (s) => markOf(s) === 'ai' },
    unreviewed: { label: `Written by AI, ${NOT_REVIEWED}`, test: isUnreviewed },
    person: { label: 'Written by a person', test: (s) => markOf(s) === 'person' },
    authored: { label: 'Made for this app', test: (s) => markOf(s) === 'authored' },
    derived: { label: 'Calculated', test: (s) => markOf(s) === 'derived' },
    unknown: { label: 'Source unknown', test: (s) => markOf(s) === 'unknown' },
});

/** The choices that find something: `{ kinds, sets, sources }`, each `[[value, label]]`; `sets` in the order they were loaded. */
export function filterChoices(entries, sets = []) {
    const has = (kind) => entries.some((e) => e.kinds.includes(kind));
    const sources = present(entries.flatMap(textsOf)).map((t) => t.source);
    return {
        kinds: Object.entries(KIND_LABELS).filter(([k]) => has(k)),
        sets: [...sets, APP_SET].filter((s) => entries.some((e) => e.versions.some((v) => v.set === s.id))).map((s) => [s.id, s.title]),
        sources: Object.entries(SOURCE_FILTERS).filter(([, f]) => sources.some(f.test)).map(([id, f]) => [id, f.label]),
    };
}

/** The entries that pass; an empty filter passes all. A set and a source together ask for a text of that set with that source. */
export function filterEntries(entries, { search = '', kind = '', set = '', source = '', described = false } = {}) {
    const words = search.trim().toLowerCase();
    const wanted = SOURCE_FILTERS[source]?.test;
    return entries.filter((e) => {
        if (kind && !e.kinds.includes(kind)) return false;
        const texts = present(set ? e.versions.filter((v) => v.set === set).flatMap((v) => v.texts) : textsOf(e));
        return texts.length > 0
            && (!wanted || texts.some((t) => wanted(t.source)))
            && (!described || texts.some((t) => !NAMING_SLOTS.includes(t.slot) && t.slot !== 'rules'))
            && (!words || present(textsOf(e)).some((t) => t.text.toLowerCase().includes(words)));
    });
}

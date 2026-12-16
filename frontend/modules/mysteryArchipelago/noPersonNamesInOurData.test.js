/**
 * AN-ROLES-1: NO PERSON'S NAME IN OUR DATA (⚖ the maintainer 2026-12-10, "Roles everywhere": the names may stay in the game's
 * own files and stories, never in what Archipelago-CC keeps, ids included).
 *
 * The names are read AT TEST TIME from the game submodule: every person (`kind: "person"`) of every case the game marks
 * as hosted (a case with `world/export-ids.json`). Nothing here names one. The match rule is the game's own
 * (`engine/export-ids.js` `makeExport(...).names`), tightened by its owner (mpa-4, 2026-12-11):
 *   - a name's words are the words of a person's name that are no title (Mr, Mrs, Dr, Captain…) and no word of their
 *     role, plus the person's id;
 *   - TEXT: a person's FULL name (as written, first + last, or title + surname) is always a hit; a capitalised single
 *     word of a name is a hit unless it stands inside a phrase listed below for the case the name is from;
 *   - IDS: a lowercase word of a name, alone between separators (`_ . - /`) or as a whole quoted string, is a hit unless
 *     listed below as an ordinary word for the case the name is from.
 *   - An allowance never applies in a file of its own case (that case's graph, preset or world).
 * The scan covers our mystery and ActionNodes data: the graphs, fixtures and tests, the presets and worlds of the
 * hosted cases, the in-app test rows and their config, and the procgen and module docs; the zlib `.archipelago` of a
 * preset is read inflated.
 *
 * ⛔ NO SILENT PASS: a missing submodule, a missing `entities.json`, no hosted case or an empty name list FAILS by
 * name. This test never skips.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { makeExport } from '../mystery-clue-game/engine/export-ids.js';

const REPO = path.resolve(__dirname, '../../..');
export const GAME = 'frontend/modules/mystery-clue-game';

/**
 * What may stand although it is also a word of a name, by the case the name is from. Lowercase words (ids and
 * plain words) and phrases (where a capitalised word of a name is part of something else). One reason each.
 */
export const ALLOWED = {
    'count-at-ten': {
        words: { bell: 'a bell: The Noon Bell\'s own id (noon-bell) and its bell, and the Custom House\'s q.bell' },
        phrases: { 'Noon Bell': 'the title of another case, The Noon Bell' },
    },
    'noon-bell': {
        words: { job: 'a CI job' },
        phrases: { '| Job |': 'a table heading in the Flash docs: a CI job' },
    },
};

/** The files scanned: repo-relative directories (every file under them) and single files. */
const SCAN_DIRS = [
    'frontend/modules/actionNodes',
    'frontend/modules/mysteryArchipelago',
    'frontend/modules/tests/testCases',
    'docs/json/developer/procgen',
    'docs/json/modules',
];
const SCAN_FILES = ['frontend/presets/preset_files.json', 'frontend/test-configs/playwright_tests_config-substrates.json'];
const SCAN_PREFIXES = [['frontend/presets', /^(action_nodes_|mystery_)/], ['worlds', /^mystery_/]];
const TEXT = /\.(js|mjs|cjs|py|json|jsonl|md|txt|yaml|yml|html|css)$/;

const TITLES = new Set(['mr', 'mrs', 'miss', 'ms', 'dr', 'captain', 'the', 'of', 'in', 'a', 'an', 'and']);
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The hosted cases and their people, read from the submodule. Throws, naming the path, when anything is missing. */
export function hostedPeople(game = GAME) {
    const casesDir = path.join(REPO, game, 'cases');
    if (!fs.existsSync(casesDir)) throw new Error(`the game submodule is not checked out: ${path.join(game, 'cases')} is missing`);
    const hosted = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!e.isDirectory()) continue;
            const d = path.join(dir, e.name);
            if (fs.existsSync(path.join(d, 'world', 'export-ids.json'))) hosted.push(d);
            else walk(d);
        }
    };
    walk(casesDir);
    if (hosted.length === 0) throw new Error(`no hosted case (a case with world/export-ids.json) under ${path.join(game, 'cases')}`);
    return hosted.map((d) => {
        const file = path.join(d, 'world', 'entities.json');
        const rel = path.relative(REPO, file);
        if (!fs.existsSync(file)) throw new Error(`a hosted case has no ${rel}`);
        const entities = JSON.parse(fs.readFileSync(file, 'utf8')).entities ?? [];
        const people = entities.filter((e) => e.kind === 'person');
        if (people.length === 0) throw new Error(`${rel} names no person`);
        const ids = JSON.parse(fs.readFileSync(path.join(d, 'world', 'export-ids.json'), 'utf8'));
        return { name: path.basename(d), dir: d, entities, ids, people };
    });
}

/**
 * Whether a person's id counts as a word of their name. Before finding 209 every id was name-derived; the hosted
 * miniatures' ids are now role slugs (`printers_apprentice`), while the Custom House keeps name-derived internal ids
 * (finding 209, the maintainer's ruling). So an id is a name word UNLESS every part of it (split on non-letters,
 * lowercased, through the same plain() as the role) is a word of that person's role. The role is read twice, as written
 * and with its apostrophes dropped, so a possessive role word matches its slug (`printer's` → `printers`).
 * keeper/gatekeeper/figure never count (as before).
 */
export function idCountsAsName(p) {
    if (/^(keeper|gatekeeper|figure)$/.test(p.id)) return false;
    const role = plain(p.role ?? '').toLowerCase();
    const roleWords = new Set([...role.split(/[^a-z]+/), ...role.replace(/['’]/g, '').split(/[^a-z]+/)].filter(Boolean));
    const idParts = plain(p.id).toLowerCase().split(/[^a-z]+/).filter(Boolean);
    return !(idParts.length > 0 && idParts.every((w) => roleWords.has(w)));
}

/** The words of each person's name (the game's rule) and each full name, with the cases they are from. */
export function nameTokens(cases) {
    const words = new Map(); // word as written → Set(case)
    const full = new Map(); // full name → Set(case)
    const add = (m, k, c) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(c); };
    for (const c of cases) {
        for (const p of c.people) {
            const own = new Set(plain(p.role ?? '').toLowerCase().split(/[^a-z]+/));
            const parts = plain(p.name).split(/[^A-Za-z.]+/).filter(Boolean);
            const bare = parts.map((w) => w.replace(/\./g, ''));
            const named = bare.filter((w) => !TITLES.has(w.toLowerCase()) && !own.has(w.toLowerCase()));
            for (const w of named) add(words, w, c.name);
            if (idCountsAsName(p)) add(words, p.id, c.name);
            // A full name: as written when it has two words or more, and a title with the surname.
            if (named.length === 0) continue;
            if (bare.length >= 2) add(full, plain(p.name), c.name);
            const surname = named[named.length - 1];
            for (const t of ['Mr', 'Mrs', 'Miss', 'Ms', 'Dr', 'Captain']) { add(full, `${t}. ${surname}`, c.name); add(full, `${t} ${surname}`, c.name); }
        }
    }
    return { words, full };
}

/** The case a file of ours belongs to, if any (its graph, preset or world). */
export function caseOfFile(rel) {
    const g = /^frontend\/modules\/actionNodes\/graphs\/([a-z0-9-]+)\.json$/.exec(rel);
    if (g) return g[1];
    const p = /^frontend\/presets\/action_nodes_([a-z0-9_]+)\//.exec(rel);
    if (p) return p[1].replace(/_/g, '-');
    if (/^(frontend\/presets|worlds)\/mystery_(custom_house_fire|street_test)\//.test(rel)) return 'custom-house-fire';
    const w = /^worlds\/mystery_([a-z0-9_]+)\//.exec(rel);
    if (w) return w[1].replace(/_/g, '-');
    return null;
}

/** Every hit in one text: `[{word, kind, at}]`. `own`: the case the file belongs to (no allowance of it applies). */
export function hitsIn(text, { words, full }, own = null, allowed = ALLOWED) {
    const t = plain(text);
    const hits = [];
    const lineOf = (i) => t.slice(0, i).split('\n').length;
    // The cases a word (any case of letters) is from.
    const casesOf = new Map();
    for (const [w, from] of words) for (const c of from) {
        const k = w.toLowerCase();
        if (!casesOf.has(k)) casesOf.set(k, new Set());
        casesOf.get(k).add(c);
    }
    // Where each case's phrases stand in this text.
    const phraseSpans = new Map();
    for (const [c, a] of Object.entries(allowed)) {
        const spans = [];
        for (const ph of Object.keys(a.phrases ?? {})) for (let j = t.indexOf(ph); j !== -1; j = t.indexOf(ph, j + 1)) spans.push([j, j + ph.length]);
        phraseSpans.set(c, spans);
    }
    const allowedAt = (w, i, kind) => {
        const from = casesOf.get(w.toLowerCase()) ?? new Set();
        if (own && from.has(own)) return false;
        return [...from].every((c) => (kind === 'id'
            ? Object.hasOwn(allowed[c]?.words ?? {}, w)
            : (phraseSpans.get(c) ?? []).some(([s, e]) => s <= i && i < e)));
    };
    const alt = (list) => new RegExp(`(^|[^A-Za-z])(${list.sort((x, y) => y.length - x.length).map(esc).join('|')})(?![A-Za-z])`, 'g');
    // Full names: always a hit.
    const fulls = [...full.keys()];
    if (fulls.length) for (const m of t.matchAll(alt(fulls))) hits.push({ word: m[2], kind: 'full name', at: lineOf(m.index) });
    // A capitalised word of a name, as a word.
    const caps = [...words.keys()].filter((w) => /^[A-Z]/.test(w));
    if (caps.length) for (const m of t.matchAll(alt(caps))) {
        const i = m.index + m[1].length;
        if (!allowedAt(m[2], i, 'text')) hits.push({ word: m[2], kind: 'text', at: lineOf(i) });
    }
    // Ids: a lowercase word of a name between separators, or a quoted id.
    for (const m of t.matchAll(/[a-z0-9_.\-/]+/g)) {
        const lead = /^[_.\-/]*/.exec(m[0])[0].length;
        const run = m[0].replace(/^[_.\-/]+|[_.\-/]+$/g, '');
        if (!run) continue;
        const i = m.index + lead;
        if (/[A-Za-z]/.test(t[i - 1] ?? '')) continue; // the tail of a camelCase word
        const pre = t[i - 1], post = t[i + run.length];
        const quoted = pre && /['"`]/.test(pre) && pre === post;
        if (!/[_.\-/]/.test(run) && !quoted) continue;
        for (const w of run.split(/[^a-z]+/)) {
            if (w && casesOf.has(w) && !allowedAt(w, i, 'id')) hits.push({ word: w, kind: 'id', at: lineOf(i) });
        }
    }
    return hits;
}

/** The repo-relative files scanned. */
export function scannedFiles() {
    const out = [];
    const walk = (rel) => {
        const abs = path.join(REPO, rel);
        if (!fs.existsSync(abs)) return;
        const st = fs.statSync(abs);
        if (st.isFile()) { out.push(rel); return; }
        for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
            if (e.name === '__pycache__' || e.name === 'node_modules' || e.isSymbolicLink()) continue;
            walk(path.join(rel, e.name));
        }
    };
    for (const d of SCAN_DIRS) walk(d);
    for (const f of SCAN_FILES) walk(f);
    for (const [dir, re] of SCAN_PREFIXES) for (const e of fs.readdirSync(path.join(REPO, dir))) if (re.test(e)) walk(path.join(dir, e));
    return out.filter((f) => TEXT.test(f) || f.endsWith('.archipelago')).sort();
}

/** A file's text: an `.archipelago` is one version byte, then zlib. */
export function textOf(rel) {
    const buf = fs.readFileSync(path.join(REPO, rel));
    return rel.endsWith('.archipelago') ? zlib.inflateSync(buf.subarray(1)).toString('latin1') : buf.toString('utf8');
}

describe('AN-ROLES-1: no person\'s name in our data (⚖ the maintainer 2026-12-10, "Roles everywhere")', () => {
    const cases = hostedPeople();
    const tokens = nameTokens(cases);

    it('reads the names from the game, and the list is not empty', () => {
        expect(cases.length).toBeGreaterThan(0);
        expect(tokens.words.size).toBeGreaterThan(cases.length);
        expect(tokens.full.size).toBeGreaterThan(0);
    });

    it('agrees with the game\'s own rule: makeExport flags every word taken as a name, in its own case', () => {
        for (const c of cases) {
            const X = makeExport(c.entities, c.ids);
            const mine = [...tokens.words].filter(([, from]) => from.has(c.name)).map(([w]) => w.toLowerCase());
            for (const w of mine) expect(X.names(`x.${w}`).length, `${c.name}: ${w}`).toBeGreaterThan(0);
        }
    });

    it('a person\'s id is a name word unless every part of it is a word of their role (finding 209)', () => {
        const one = (p) => nameTokens([{ name: 'synthetic', people: [p] }]).words;
        const slug = one({ id: 'printers_apprentice', role: 'printer\'s apprentice', name: 'X Y' });
        expect(slug.has('printers_apprentice')).toBe(false);
        const named = one({ id: 'xavier', role: 'clerk', name: 'Xavier Y' });
        expect(named.has('xavier')).toBe(true);
        // The Custom House keeps name-derived ids: they stay name words at the pinned game.
        const chf = cases.find((c) => c.name === 'custom-house-fire');
        expect(chf, 'custom-house-fire is a hosted case').toBeTruthy();
        const chfIds = chf.people.map((p) => p.id).filter((id) => tokens.words.get(id)?.has('custom-house-fire'));
        expect(chfIds.length).toBeGreaterThan(0);
    });

    it('a missing submodule or entities.json fails by name (never a skip)', () => {
        expect(() => hostedPeople('frontend/modules/no-such-game')).toThrow('frontend/modules/no-such-game/cases is missing');
    });

    it('the scan covers the hosted worlds\' graphs, presets, world and the inflated .archipelago', () => {
        const files = scannedFiles();
        for (const f of ['frontend/modules/actionNodes/graphs/noon-bell.json', 'frontend/presets/action_nodes_noon_bell/AP_1/AP_1_rules.json',
            'worlds/mystery_custom_house_fire/Items.py', 'worlds/mystery_last_tide/Items.py', 'docs/json/developer/procgen/action-nodes.md',
            'frontend/modules/tests/testCases/actionNodesMysteryTests.js', 'frontend/modules/actionNodes/fixtures/units-before.strings.json']) {
            expect(files, f).toContain(f);
        }
        // Each world is its own case's file: that case's allowances do not apply to it.
        for (const f of files.filter((x) => x.startsWith('worlds/mystery_'))) expect(cases.map((c) => c.name), f).toContain(caseOfFile(f));
        const arch = files.filter((f) => f.endsWith('.archipelago'));
        expect(arch.length).toBeGreaterThan(0);
        // Inflated, the multidata carries the item names in clear (not vacuous: the reader reads through the zlib).
        for (const f of arch) expect(textOf(f), f).toContain('Nothing new');
    });

    it('every allowance is used, and allows only a lowercase word or a phrase', () => {
        const all = scannedFiles().map(textOf).map(plain).join('\n');
        for (const [c, a] of Object.entries(ALLOWED)) {
            for (const [w, why] of Object.entries(a.words ?? {})) {
                expect(w, `${c}: ${w}`).toMatch(/^[a-z]+$/);
                expect(why.length, `${c}: ${w} has a reason`).toBeGreaterThan(5);
                expect(tokens.words.get(w)?.has(c) || [...tokens.words].some(([k, v]) => k.toLowerCase() === w && v.has(c)), `${c}: ${w} is a word of a name there`).toBe(true);
                expect(new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(all), `${c}: ${w} still occurs`).toBe(true);
            }
            for (const [ph, why] of Object.entries(a.phrases ?? {})) {
                expect(why.length, `${c}: "${ph}" has a reason`).toBeGreaterThan(5);
                expect(all.includes(ph), `${c}: "${ph}" still occurs`).toBe(true);
            }
        }
    });

    it('no file of ours holds a person\'s name, in a text or an id', () => {
        const found = [];
        for (const f of scannedFiles()) {
            for (const h of hitsIn(textOf(f), tokens, caseOfFile(f))) found.push(`${f}:${h.at}: ${h.kind} "${h.word}"`);
        }
        expect([...new Set(found)]).toEqual([]);
    });
});

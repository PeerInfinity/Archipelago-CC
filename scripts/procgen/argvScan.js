/**
 * argvScan — **WHAT ONE INSTRUMENT ACCEPTS, DERIVED FROM ITS OWN TEXT** (R9
 * slice P4a, ⚖ ruling 47b (4); ⚖ ruling 38 (6): read out of the file, never a
 * hand list).
 *
 * ⛔⛔ WHY THIS IS A MODULE OF ITS OWN, AND IT IS THE SAME ARGUMENT
 * `gateRoster.js` MAKES ABOUT ITS CLASSIFIER: **there is one scanner because
 * there is one question.** These scans were written for
 * `reference/instruments.mjs`, which asks them of all 260 files at once and
 * pays for a full document sweep to do it. `argvHelp()` asks the identical
 * question of ONE file on the startup path of every instrument that prints
 * `--help`, and `reference/sources.mjs` — which `instruments.mjs` imports —
 * dynamically imports EIGHTEEN frontend modules at module scope. A `--help`
 * that loaded the whole procgen core to find out what its own flags are would
 * be the very side effect ⚖ 47b (4) exists to remove. So the scan lives here,
 * with no dependency beyond `node:` builtins, and the index imports it.
 *
 * ⛓ THE PROSE BELOW IS THE ORIGINAL's, MOVED NOT REWRITTEN — every ⛔ in it
 * records a measurement that killed an earlier cut of the same scan, and a
 * paraphrase would quietly drop the evidence.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';

import { maskComments } from './maskComments.js';

/**
 * ⛓⛓ THE FLAG PATTERNS — PUBLISHED, because a table of "what this accepts" is
 * only as good as the regex behind it. Each one is a script READING ARGV
 * DIRECTLY.
 */
export const FLAG_PATTERNS = Object.freeze([
    Object.freeze({ id: 'includes', re: /\bincludes\(\s*'--([a-zA-Z][a-zA-Z0-9-]*)'/g }),
    Object.freeze({ id: 'startsWith', re: /startsWith\(\s*[`']--([a-zA-Z][a-zA-Z0-9-]*)=/g }),
    /* ⛓ the `switch (a) { case '--seed': … }` parser the headless pipeline
     *  drivers (`sphere-step.js`, `dump-sphere-growth.js`, …) are written in —
     *  without it their `--help` reported "reads no argv" (§5au item 2). */
    Object.freeze({ id: 'case', re: /\bcase\s+'--([a-zA-Z][a-zA-Z0-9-]*)'\s*:/g }),
    /* ⛓ a flag TABLE keyed by the flag — `'--seed': W.seed,` — the form the
     *  pipeline drivers declare for `cliFlags.js` `parseFlags` (§5au item 6).
     *  A key at the start of its line only, so a flag quoted mid-line in an
     *  object of spawn arguments is not read as accepted. */
    Object.freeze({ id: 'table', re: /^\s*'--([a-zA-Z][a-zA-Z0-9-]*)'\s*:/gm }),
]);

/**
 * ⛓⛓⛓ …AND THE HELPERS EACH FILE DEFINES FOR ITSELF, FOUND RATHER THAN
 * LISTED.
 *
 * ⛔ THE FIRST CUT LISTED THREE NAMES — `arg`, `flag`, `num` — and the
 * SPOT-CHECK killed it: `generate-seedling-level.mjs` also defines `has()` and
 * `list()`, so the table said it does not accept `--families=`, `--templates=`,
 * `--json` or `--cost`, four flags its own `Run:` block shows a reader typing.
 * A hand list of helper names is the same defect as a hand list of anything
 * else in this directory.
 *
 * So a helper is DISCOVERED: a top-level `const <name> = (<param>…) =>` whose
 * next few lines mention both `argv` and a `--${…}` template. Then every
 * `<name>('x')` call in the file is a flag.
 */
export const HELPER_DECL_RE = /^\s*(?:export )?const ([a-zA-Z][a-zA-Z0-9]*) = (?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[a-zA-Z_$][\w$]*\s*=>)/gm;

/** ⛓ The local name a file gives `process.argv` — `args`, `argv`, … A helper
 *  written over one of these never mentions `argv` itself. */
export const ARGV_ALIAS_RE = /const ([a-zA-Z][a-zA-Z0-9]*) = process\.argv\b/g;
export const HELPER_WINDOW = 400;

/** ⛓ `import { arg, flag } from './reference/lib.mjs'` — a named import from a
 *  RELATIVE module. */
const RELATIVE_IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*'(\.[^']*)'/g;

export function argvHelpersIn(text, { file = null } = {}) {
    const decls = allOf2(text, HELPER_DECL_RE)
        .map((m) => ({ name: m[1], window: text.slice(m.index, m.index + HELPER_WINDOW) }));
    const aliases = allOf2(text, ARGV_ALIAS_RE).map((m) => m[1]);
    const readsArgv = new RegExp(`\\bargv\\b${aliases.map((a) => `|\\b${a}\\b`).join('')}`);
    /** ⛓ …and LOOKS one up: a `--` literal, or one of the four ways this tree
     *  searches an argument list. `const has = (flag) => argv.includes(flag);`
     *  names no `--` at all — the caller supplies it. */
    const looksUp = /--\$\{|--'|--"|\.includes\(|\.indexOf\(|\.find\(|startsWith\(/;
    const found = new Set();
    for (const d of decls) {
        if (readsArgv.test(d.window) && looksUp.test(d.window)) found.add(d.name);
    }
    /**
     * ⛓⛓⛓ …TO A FIXED POINT, which is P3a's projection lesson in this file's
     * spelling. `const num = (name, fallback) => Number(arg(name, fallback));`
     * never mentions `argv` — it delegates — so the first cut lost every
     * numeric flag in the directory (`--count=`, `--seed=`, `--tries=`,
     * `--k=`, `--cellbudget=`). A helper that CALLS a helper IS one.
     */
    /**
     * ⛓⛓ …AND ONE LEVEL ACROSS FILES. `generate-procgen-reference.mjs` reads
     * `--check` and `--out=` through `arg`/`flag` IMPORTED from
     * `reference/lib.mjs`, so nothing in its own text declares a helper and
     * the table said it takes no flags — about the very file that writes the
     * table. A named import from a RELATIVE module counts as a helper when
     * that module declares it as one. ⛔ One level, deliberately: a helper
     * imported through two modules is not a shape this directory has.
     */
    if (file) {
        for (const m of allOf2(text, RELATIVE_IMPORT_RE)) {
            const target = resolvePath(dirname(file), m[2]);
            if (!existsSync(target)) continue;
            const theirs = new Set(argvHelpersIn(readFileSync(target, 'utf8')));
            for (const name of m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop())) {
                if (theirs.has(name)) found.add(name);
            }
        }
    }

    let changed = true;
    while (changed) {
        changed = false;
        for (const d of decls) {
            if (found.has(d.name)) continue;
            for (const h of found) {
                if (!new RegExp(`\\b${h}\\(`).test(d.window)) continue;
                found.add(d.name);
                changed = true;
                break;
            }
        }
    }
    return [...found].sort();
}

export const allOf2 = (text, re) => {
    const out = [];
    const r = new RegExp(re.source, re.flags);
    let m = r.exec(text);
    while (m) { out.push(m); m = r.exec(text); }
    return out;
};

/**
 * ⛓ What the file's own `Run:` / `Usage:` block SHOWS a reader typing.
 *
 * ⛔⛔ THE TRAILING DELIMITER IS A LOOKAHEAD, AND IT HAS TO BE (R9 slice 10).
 * It used to be a consuming `[=\s]`, which requires a character AFTER the flag
 * name — and the LAST flag in a usage block has none: the captured text ends
 * where the docblock does. ⇒ every instrument whose usage block's final line
 * ended in a bare flag reported that flag as UNDOCUMENTED, silently, in the
 * generated index. Measured by swapping two usage lines in
 * `census-seedling-campaign.mjs` and watching which of the two disappeared: the
 * one that moved to the end, both times. `(?=[=\s]|$)` consumes nothing and
 * accepts end-of-text, so a flag is documented wherever it is written.
 */
export const DOCUMENTED_FLAG_RE = /--([a-zA-Z][a-zA-Z0-9-]*)(?=[=\s]|$)/g;

const allOf = (text, re) => {
    const out = [];
    const r = new RegExp(re.source, re.flags);
    let m = r.exec(text);
    while (m) { out.push(m[1]); m = r.exec(text); }
    return out;
};

/* ══════════════════════════════════════════════════════════════════════
 * FLAG-REFUSAL-1 — THE READ FORMS THAT NEED ARGV CONTEXT
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛔⛔ WHY (FLAG-REFUSAL-1, ⚖ the maintainer 2026-12-11 "Do it now"). Once every
 * instrument REFUSES a flag this scan does not find (`argvStrict.js`), a read
 * the scan misses is no longer a gap in a table: it is a caller refused on day
 * one. Phase 0 measured the forms behind five such callers: `a ===
 * '--substrate'` (report-content-gaps, entrance-step), `indexOf('--out')`
 * (three probes), `flags.has('--json')` (show-seedling-trace),
 * `includes('--drive=fork-prefix')` (rewind-exactness),
 * `some((a) => a.startsWith('--dump'))`, a `new Set(['--region', …])` consulted
 * against argv (region-atlas-analyze), a `const SEGMENTS_FLAG = '--segments'`
 * passed to `includes`, and single-dash `-o`.
 *
 * ⛓⛓ THESE FORMS ARE NOT ABOUT ARGV BY THEMSELVES. `out.includes('--tier=…')`
 * reads a child's OUTPUT and `argv[argv.indexOf('--out') + 1] = out` edits a
 * CHILD'S argv — the two over-reads the Phase 0 prototype made. So each form
 * counts only where its RECEIVER (`X.indexOf(…)`, `X.has(…)`, …) is argv as a
 * COLLECTION, or its OPERAND (`X === '--x'`, `X.startsWith('--x')`) is an
 * ELEMENT of argv. No line window, no list of names: a name is classified by
 * its NEAREST PRECEDING declaration, so the `const argv = [...e.argv]` inside a
 * loop shadows the module's alias exactly where it is in force.
 *
 *   COLLECTION  `process.argv`; a name declared as `process.argv`,
 *               `collection.slice/filter/map(…)`, `new Set(collection…)`,
 *               `[...collection]`, or the `...rest` of a destructured one; a
 *               parameter whose function is called here with a collection, whose
 *               default is `process.argv`, or — the function EXPORTED — spelled
 *               `argv`/`args` (its caller is in another file).
 *   ELEMENT     `collection[i]`; a name declared as one, or by
 *               `for (… of collection)`, or as the first parameter of a
 *               `collection.filter/map/some/find/every/forEach/findIndex`
 *               callback, or as a destructured element of a collection.
 */
const IDENT = '[A-Za-z_$][\\w$]*';
const LONG = '--([a-zA-Z][a-zA-Z0-9-]*)';
const SHORT = '-([a-zA-Z])';
const esc = (s) => s.replace(/\$/g, '\\$');
const CALLBACKS = 'filter|map|some|find|every|forEach|findIndex|flatMap';

/** The `{…}` body that follows `at` (a parameter list), brace-matched; '' if none. */
function bodyAfter(code, at) {
    const open = code.indexOf('{', at);
    if (open < 0 || open - at > 400) return '';
    let depth = 0;
    for (let j = open; j < code.length; j += 1) {
        if (code[j] === '{') depth += 1;
        else if (code[j] === '}') { depth -= 1; if (depth === 0) return code.slice(open, j + 1); }
    }
    return code.slice(open);
}

/**
 * The initializer that starts at `at`: to the `;`, `,` or `)` that closes it at
 * depth 0, or to a line end whose next line does not continue it (`.map(…)`
 * on its own line does).
 */
function initAt(code, at) {
    let depth = 0;
    let quote = null;
    for (let j = at; j < code.length; j += 1) {
        const c = code[j];
        if (quote) { if (c === '\\') j += 1; else if (c === quote) quote = null; continue; }
        if (c === "'" || c === '"' || c === '`') quote = c;
        else if ('([{'.includes(c)) depth += 1;
        else if (')]}'.includes(c)) { if (depth === 0) return code.slice(at, j); depth -= 1; }
        else if (depth === 0 && (c === ';' || c === ',')) return code.slice(at, j);
        else if (depth === 0 && c === '\n' && !/^\s*(?:\?\.|\.|\?|:|\|\||&&|\+|-(?!-))/.test(code.slice(j + 1, j + 80))) {
            return code.slice(at, j);
        }
    }
    return code.slice(at);
}

/** Every declaration in MASKED `code`, each classified collection / element / neither. */
export function argvDeclarationsIn(code) {
    /* ⛓ EXACT SHORT-CUT. Every role starts at `process.argv` or at an
     *  EXPORTED function's first parameter named `argv`/`args` (everything else
     *  only propagates a role). A file with neither has no argv collection and
     *  no element, so the walk below cannot assign one — and on a 2.3 MB module
     *  (`solverBot.js`, imported by `measure-seedling-cleartag-patch.mjs`) the
     *  walk took 11.5 s, which pushed that instrument's `--help` past
     *  `check-procgen-help`'s 15 s ceiling. */
    if (!/process\.argv/.test(code)
        && !new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function\\s*\\*?\\s*${IDENT}\\s*\\(|(?:const|let|var)\\s+${IDENT}\\s*=\\s*(?:async\\s*)?\\(?)\\s*(?:argv|args)\\b`).test(code)) {
        return { decls: [], resolve: () => null, roleOf: () => null, receiverAt: () => null };
    }
    const decls = [];
    const push = (name, index, kind, extra = {}) => decls.push({ name, index, kind, role: null, ...extra });
    for (const m of code.matchAll(new RegExp(`\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*`, 'g'))) {
        push(m[1], m.index, 'var', { init: initAt(code, m.index + m[0].length) });
    }
    /* ⛓ `for (let i = 0, argv = process.argv.slice(2); …)` and a destructured
     *   default `{ argv = process.argv, … }`. */
    for (const m of code.matchAll(new RegExp(`[,{(]\\s*(${IDENT})\\s*=\\s*(?=process\\.argv\\b)`, 'g'))) {
        push(m[1], m.index + 1, 'var', { init: initAt(code, m.index + m[0].length) });
    }
    for (const m of code.matchAll(new RegExp(`\\b(?:const|let|var)\\s+\\[([^\\]]*)\\]\\s*=\\s*([^;\\n]*)`, 'g'))) {
        m[1].split(',').forEach((p) => {
            const pm = new RegExp(`^\\s*(\\.\\.\\.)?(${IDENT})\\s*$`).exec(p);
            if (pm) push(pm[2], m.index, 'destructure', { init: m[2], rest: !!pm[1] });
        });
    }
    for (const m of code.matchAll(new RegExp(`\\bfor\\s*\\(\\s*(?:const|let|var)\\s+(${IDENT})\\s+of\\s+`, 'g'))) {
        /* ⛓ the iterable runs to the `for (`'s own close paren, nested calls included. */
        let depth = 1;
        let j = m.index + m[0].length;
        for (; j < code.length && depth > 0; j += 1) {
            if (code[j] === '(') depth += 1;
            else if (code[j] === ')') depth -= 1;
        }
        push(m[1], m.index, 'of', { init: code.slice(m.index + m[0].length, j - 1) });
    }
    /* ⛓ A parameter list may hold ONE level of parentheses, so a default that is
     *  a call, `function main(argv = process.argv.slice(2))` (verify-hand-rules),
     *  is read whole. `[^)]*` stopped at `slice(2`'s `)`: the parameter got a
     *  truncated default, so no role, and as the nearest declaration it
     *  shadowed the right one — defect (8), found by the trial merge. */
    const PARAMS = '((?:[^()]|\\([^()]*\\))*)';
    const paramLists = [
        new RegExp(`\\b(export\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${IDENT})?\\s*\\(${PARAMS}\\)`, 'g'),
        new RegExp(`\\b(export\\s+)?(?:const|let|var)\\s+(${IDENT})\\s*=\\s*(?:async\\s*)?\\(${PARAMS}\\)\\s*=>`, 'g'),
        new RegExp(`\\b(export\\s+)?(?:const|let|var)\\s+(${IDENT})\\s*=\\s*(?:async\\s+)?(${IDENT})\\s*=>`, 'g'),
        new RegExp(`()()\\(([^()]*)\\)\\s*=>`, 'g'),
        new RegExp(`()()(?<![\\w$.])(${IDENT})\\s*=>`, 'g'),
    ];
    const seen = new Set();
    for (const re of paramLists) {
        for (const m of code.matchAll(re)) {
            const at = m.index + m[0].lastIndexOf(m[3]);
            if (seen.has(at)) continue;
            seen.add(at);
            /* ⛓ the callee of an inline callback: `collection.filter((a, i) => …` */
            const before = code.slice(Math.max(0, m.index - 160), m.index + (m[0].indexOf('(') === 0 ? 0 : 0));
            const cb = new RegExp(`((?:process\\.argv|${IDENT})(?:\\.slice\\([^()]*\\))?)\\s*\\.\\s*(?:${CALLBACKS})\\(\\s*$`).exec(before);
            m[3].split(',').forEach((p, i) => {
                const pm = new RegExp(`^\\s*(?:\\.\\.\\.)?(${IDENT})\\s*(=\\s*(.*))?$`).exec(p);
                if (!pm) return;
                push(pm[1], at, 'param', { fn: m[2] || null, exported: !!m[1], position: i,
                    init: pm[3] ?? null, callbackOf: i === 0 && cb ? cb[1] : null, paramsEnd: at + m[3].length });
            });
        }
    }
    decls.sort((a, b) => a.index - b.index);
    const byName = new Map();
    for (const d of decls) (byName.get(d.name) ?? byName.set(d.name, []).get(d.name)).push(d);
    const resolve = (name, at) => {
        let hit = null;
        for (const d of byName.get(name) ?? []) { if (d.index < at) hit = d; else break; }
        return hit;
    };
    /** What an EXPRESSION (its leading chain) is at `at`: 'collection' | 'element' | null. */
    const roleOf = (expr, at) => {
        const m = new RegExp(`^\\s*(?:new Set\\(\\s*|\\[\\s*\\.\\.\\.\\s*)?(process\\.argv|${IDENT})`
            + '((?:\\s*\\.\\s*(?:slice|filter|map)\\b\\([^()]*(?:\\([^()]*\\)[^()]*)*\\))*)\\s*(\\[[^\\]]*\\])?'
            + '(?=\\s*(?:[,;)\\]}:]|&&|\\|\\||\\?(?![?.])|$))').exec(expr ?? '');
        if (!m) return null;
        const base = m[1] === 'process.argv' ? 'collection' : resolve(m[1], at)?.role ?? null;
        if (base === 'collection') return m[3] ? 'element' : 'collection';
        if (base === 'element' && !m[2] && !m[3]) return 'element';
        return null;
    };
    for (let pass = 0; pass < 3; pass += 1) {
        for (const d of decls) {
            if (d.role) continue;
            if (d.kind === 'var') {
                /* ⛓ only the shapes named in the docblock: a value read OFF argv
                 *   (`X.find(…)`, `X.includes(…)`) is neither — `roleOf` refuses
                 *   an expression that goes on past its argv chain. */
                const r = roleOf(d.init, d.index);
                if (r) d.role = r;
                continue;
            }
            if (d.kind === 'destructure') {
                if (roleOf(d.init, d.index) === 'collection') d.role = d.rest ? 'collection' : 'element';
                continue;
            }
            if (d.kind === 'of') { if (roleOf(d.init, d.index) === 'collection') d.role = 'element'; continue; }
            if (d.callbackOf) { if (roleOf(d.callbackOf, d.index) === 'collection') d.role = 'element'; continue; }
            if (d.init && roleOf(d.init, d.index) === 'collection') { d.role = 'collection'; continue; }
            if (d.fn && d.exported && d.position === 0 && /^(?:argv|args)$/.test(d.name)
                /* ⛓ the BODY starts after the parameter list: a destructured
                 *  `{ subcommand = false } = {}` parameter is not it (cliFlags.parseFlags) */
                && /['"`]--?[a-zA-Z]/.test(bodyAfter(code, d.paramsEnd ?? d.index))) { d.role = 'collection'; continue; }
            if (!d.fn) continue;
            for (const c of code.matchAll(new RegExp(`(?<![\\w$.])(?<!function\\s+)(?<!function\\s*\\*\\s*)${esc(d.fn)}\\(`, 'g'))) {
                const args = code.slice(c.index + c[0].length, c.index + c[0].length + 200).split(',');
                const r = roleOf(args[d.position] ?? '', c.index);
                if (r) { d.role = r; break; }
            }
        }
    }
    /** The role of the expression ENDING right before `end` (a receiver: `X.has(` → X). */
    const receiverAt = (end) => {
        const before = code.slice(Math.max(0, end - 120), end);
        const m = new RegExp(`((?:process\\.argv|${IDENT})(?:\\s*\\.\\s*(?:slice|filter|map)\\([^()]*(?:\\([^()]*\\)[^()]*)*\\))*(?:\\[[^\\]]*\\])?)\\s*$`).exec(before);
        return m ? roleOf(m[1], end) : null;
    };
    return { decls, resolve, roleOf, receiverAt };
}

/**
 * ⛓⛓ THE CONTEXT FORMS — published beside `FLAG_PATTERNS`. `re(L)` is built
 * for a LONG (`--name`) or SHORT (`-o`) literal, group 1 the name; `site`
 * says what must be argv at the match: the `receiver` (collection) or the
 * `operand` (element). `list` and `const` are two-step: a declaration of flag
 * literals, counted only where it is consulted against argv.
 */
const Q = `['"\`]`;
export const CONTEXT_FORMS = Object.freeze([
    Object.freeze({ id: 'equals', site: 'operand',
        re: (L) => new RegExp(`(?:===|!==)\\s*${Q}${L}${Q}|${Q}${L}${Q}\\s*(?:===|!==)`, 'g') }),
    Object.freeze({ id: 'indexOf', site: 'receiver', re: (L) => new RegExp(`\\.\\s*(?:lastIndexOf|indexOf)\\(\\s*${Q}${L}${Q}\\s*\\)`, 'g') }),
    Object.freeze({ id: 'has', site: 'receiver', re: (L) => new RegExp(`\\.\\s*has\\(\\s*${Q}${L}${Q}\\s*\\)`, 'g') }),
    Object.freeze({ id: 'includes=', site: 'receiver', re: (L) => new RegExp(`\\.\\s*includes\\(\\s*${Q}${L}=`, 'g') }),
    Object.freeze({ id: 'startsWith', site: 'operand', re: (L) => new RegExp(`\\.\\s*startsWith\\(\\s*${Q}${L}${Q}\\s*\\)`, 'g') }),
    Object.freeze({ id: 'list', two: 'list' }),
    Object.freeze({ id: 'const', two: 'const' }),
]);

/** `const NAME = [ '--a', '-o', … ]` / `new Set([…])` of flag literals only. */
function flagListsIn(code) {
    const out = [];
    const re = new RegExp(`\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*(?:Object\\.freeze\\(\\s*)?(?:new Set\\(\\s*)?\\[([^\\]]*)\\]`, 'g');
    for (const m of code.matchAll(re)) {
        const items = m[2].split(',').map((s) => s.trim()).filter(Boolean);
        if (!items.length || !items.every((s) => /^(['"])--?[a-zA-Z][a-zA-Z0-9-]*\1$/.test(s))) continue;
        out.push({ name: m[1], flags: items.map((s) => s.slice(1, -1)) });
    }
    return out;
}

/** `const NAME = '--x'` here, or imported by name from a relative module that declares one. */
function flagConstsIn(code, file) {
    const out = [];
    const re = new RegExp(`\\b(?:export\\s+)?const\\s+(${IDENT})\\s*=\\s*(['"])(--?[a-zA-Z][a-zA-Z0-9-]*)\\2\\s*;`, 'g');
    for (const m of code.matchAll(re)) out.push({ name: m[1], flag: m[3] });
    if (file) {
        for (const m of allOf2(code, RELATIVE_IMPORT_RE)) {
            const target = resolvePath(dirname(file), m[2]);
            if (!existsSync(target)) continue;
            const theirs = flagConstsIn(maskComments(readFileSync(target, 'utf8')), null);
            for (const spec of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
                const [orig, local = orig] = spec.split(/\s+as\s+/);
                const hit = theirs.find((c) => c.name === orig);
                if (hit) out.push({ name: local, flag: hit.flag });
            }
        }
    }
    return out;
}

/** The operand of an `===` site: the expression on the OTHER side of the operator. */
function operandOf(code, m) {
    const s = m[0];
    if (/^(?:===|!==)/.test(s)) {
        const before = code.slice(Math.max(0, m.index - 120), m.index);
        return { expr: /((?:process\.argv|[A-Za-z_$][\w$]*)(?:\s*\.\s*(?:slice|filter|map)\([^()]*\))*(?:\[[^\]]*\])?)\s*$/.exec(before)?.[1] ?? '', at: m.index };
    }
    return { expr: code.slice(m.index + s.length, m.index + s.length + 120), at: m.index };
}

/**
 * The flags `code` (masked) reads through a CONTEXT FORM: `{ long: Map<name,
 * ids[]>, short: Map<letter, ids[]> }`. `forms` narrows the set — the mutation
 * tests remove one form and watch a named file's flags shrink.
 */
export function contextFlagsIn(code, { file = null, forms = CONTEXT_FORMS, inherited = false } = {}) {
    const ctx = argvDeclarationsIn(code);
    /* ⛓ An IMPORTED module's reads inside its own entry guard
     *  (`if (process.argv[1] === fileURLToPath(import.meta.url)) { … }`,
     *  `if (isEntryPoint(…)) { … }`) are its CLI's, never its importer's:
     *  `repoPython.js --generate` was credited to the seven roundtrip gates that
     *  import it. */
    const guarded = inherited ? entryGuardedRanges(code) : [];
    const inGuard = (i) => guarded.some(([a, b]) => i >= a && i < b);
    const long = new Map();
    const short = new Map();
    const add = (flag, id) => {
        const m = /^(--?)(.+)$/.exec(flag);
        const [map, name] = m[1] === '--' ? [long, m[2]] : [short, m[2]];
        if (!map.has(name)) map.set(name, []);
        if (!map.get(name).includes(id)) map.get(name).push(id);
    };
    /** `NAME` consulted against argv: `NAME.has(element)`, `collection.includes(NAME)`, `element === NAME`, … */
    const consulted = (name) => {
        const n = esc(name);
        for (const u of code.matchAll(new RegExp(`(?<![\\w$.])${n}\\s*\\.\\s*(?:has|includes)\\(\\s*([^)]*)\\)`, 'g'))) {
            if (ctx.roleOf(u[1], u.index) === 'element') return true;
        }
        for (const u of code.matchAll(new RegExp(`\\.\\s*(?:includes|indexOf|lastIndexOf|has)\\(\\s*${n}\\s*\\)`, 'g'))) {
            if (ctx.receiverAt(u.index) === 'collection') return true;
        }
        for (const u of code.matchAll(new RegExp(`(?:===|!==)\\s*${n}\\b`, 'g'))) {
            if (ctx.roleOf(operandOf(code, { 0: '===', index: u.index }).expr, u.index) === 'element') return true;
        }
        for (const u of code.matchAll(new RegExp(`\\.\\s*startsWith\\(\\s*\`\\$\\{${n}\\}`, 'g'))) {
            const op = /((?:[A-Za-z_$][\w$]*)(?:\[[^\]]*\])?)\s*$/.exec(code.slice(Math.max(0, u.index - 80), u.index))?.[1];
            if (ctx.roleOf(op, u.index) === 'element') return true;
        }
        return false;
    };
    for (const f of forms) {
        if (f.two === 'list') {
            for (const l of flagListsIn(code)) if (consulted(l.name)) l.flags.forEach((x) => add(x, f.id));
            continue;
        }
        if (f.two === 'const') {
            for (const c of flagConstsIn(code, file)) if (consulted(c.name)) add(c.flag, f.id);
            continue;
        }
        for (const [L, prefix] of [[LONG, '--'], [SHORT, '-']]) {
            for (const m of code.matchAll(f.re(L))) {
                const name = m[1] ?? m[2];
                let ok = false;
                if (f.site === 'receiver') ok = ctx.receiverAt(m.index) === 'collection';
                if (f.site === 'operand') {
                    if (f.id === 'equals') ok = ctx.roleOf(operandOf(code, m).expr, m.index) === 'element';
                    else {
                        const op = /((?:process\.argv|[A-Za-z_$][\w$]*)(?:\[[^\]]*\])?)\s*$/.exec(code.slice(Math.max(0, m.index - 80), m.index))?.[1];
                        ok = ctx.roleOf(op, m.index) === 'element';
                    }
                }
                if (ok && !inGuard(m.index)) add(`${prefix}${name}`, f.id);
            }
        }
    }
    return { long, short };
}

/** `[start, end)` of every `if (…entry check…) { … }` block in masked `code`. */
export function entryGuardedRanges(code) {
    const out = [];
    const re = /\bif\s*\(([^{};]*?(?:process\.argv\[1\]|isEntryPoint\()[^{};]*)\)\s*\{/g;
    for (const m of code.matchAll(re)) {
        let depth = 0;
        for (let j = m.index + m[0].length - 1; j < code.length; j += 1) {
            if (code[j] === '{') depth += 1;
            else if (code[j] === '}') { depth -= 1; if (depth === 0) { out.push([m.index, j + 1]); break; } }
        }
    }
    return out;
}

/** The single-dash flags (`o` for `-o`) a file reads, sorted. */
export function shortFlagsIn(text, { file = null } = {}) {
    const code = maskComments(text);
    const out = new Set(contextFlagsIn(code, { file }).short.keys());
    for (const name of shortTableKeysIn(code)) out.add(name);
    return [...out].sort();
}

/**
 * ⛓ The single-dash keys of a FLAG TABLE — `'-o': W.out,` at a line start with
 * a `'--name':` key within three lines (the long `table` form's neighbour;
 * `sphere-step.js`, `spiral-step.js`, `topdown-step.js`, `dump-sphere-growth.js`
 * hand that table to `parseFlags`). Found by the callers census: without it,
 * the `-i`/`-o` their own `Run:` blocks and two gates pass were refused.
 */
export function shortTableKeysIn(code) {
    const lines = code.split('\n');
    const out = new Set();
    lines.forEach((line, i) => {
        const m = /^\s*'-([a-zA-Z])'\s*:/.exec(line);
        if (m && lines.slice(Math.max(0, i - 3), i + 4).some((l) => /^\s*'--[a-zA-Z][a-zA-Z0-9-]*'\s*:/.test(l))) out.add(m[1]);
    });
    return [...out];
}

/* ══════════════════════════════════════════════════════════════════════
 * THE HEADER AND ITS DOCBLOCK
 * ══════════════════════════════════════════════════════════════════════ */

/** Everything before the first EXECUTABLE line. */
export function headerOf(text) {
    const out = [];
    let inBlock = false;
    for (const line of text.split('\n')) {
        const t = line.trim();
        if (inBlock) { out.push(line); if (t.includes('*/')) inBlock = false; continue; }
        if (t === '' || t.startsWith('#!') || t.startsWith('//')) { out.push(line); continue; }
        if (t.startsWith('/*')) { out.push(line); if (!t.includes('*/')) inBlock = true; continue; }
        if (/^(import|export)\b/.test(t) || /^[)}\]];?$/.test(t) || /^['"]/.test(t)) {
            out.push(line);
            continue;
        }
        break;
    }
    return out.join('\n');
}

/** The first comment block in a header, as plain text, with its style. */
export function docblockOf(header) {
    const block = /\/\*\*?([\s\S]*?)\*\//.exec(header);
    if (block) {
        return {
            style: 'block',
            text: block[1].split('\n').map((l) => l.replace(/^\s*\*ims?/, '')
                .replace(/^\s*\*\s?/, '')).join('\n').trim(),
        };
    }
    const line = /(?:^|\n)((?:[ \t]*\/\/[^\n]*\n)+)/.exec(header);
    if (line) {
        return {
            style: 'line',
            text: line[1].split('\n').map((l) => l.replace(/^\s*\/\/\s?/, '')).join('\n').trim(),
        };
    }
    return null;
}

/* ══════════════════════════════════════════════════════════════════════
 * THE TWO QUESTIONS A CALLER ACTUALLY ASKS
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ Every flag a file READS OUT OF ITS OWN ARGV, with how each was found —
 * the loop `reference/instruments.mjs` has always run, lifted verbatim so
 * `argvHelp()` and the index cannot drift apart.
 *
 * @param {string} text  the file's source
 * @param {object} [o]
 * @param {string} [o.file]  its absolute path, for the one-hop helper import
 * @returns {{name: string, how: string[]}[]}
 */
export function flagsIn(text, { file = null, forms = CONTEXT_FORMS, inherited = false } = {}) {
    const flags = new Set();
    const how = new Map();
    /**
     * ⛔⛔ R9 SLICE P4a — **A FLAG CALL MUST BE CODE; A HELPER'S EVIDENCE MAY
     * BE PROSE.** The scan below reads the MASKED text, because
     * `reference/instruments.mjs`'s own docblock writes
     * `process.argv.includes('--x')` to explain the pattern and every
     * instrument that imports that module was credited with a flag called
     * `--x`. But `argvHelpersIn` keeps the RAW text on purpose: it discovers a
     * helper by asking whether the 400 characters after its declaration
     * mention `argv` and a `--` at all, and for `generate-seedling-level.mjs`'s
     * `list()` that evidence is in the comment beside it. Masking there loses
     * `--families=` and `--templates=` — two flags the file's own `Run:` block
     * shows a reader typing, which is the exact false report the helper
     * discovery was written to end. Discovery is a heuristic about intent;
     * a CALL is a fact about code. Measured: one file moves either way, and
     * this split is the one where neither moves wrongly.
     */
    const code = maskComments(text);
    let helpers = argvHelpersIn(text, file ? { file } : {});
    /* ⛓ FLAG-REFUSAL-1: read as an IMPORT, a helper counts only when its own
     *  declaration reads argv. The 400-char window is a heuristic about the
     *  file's own intent; across an import it credited `argvStrict.js`'s
     *  local `push('dynamic', at)` to `ci-gates.mjs` as three flags. */
    if (inherited) {
        const aliases = [...code.matchAll(ARGV_ALIAS_RE)].map((m) => m[1]);
        const readsArgv = new RegExp(`process\\.argv|\\b(?:argv|args${aliases.map((a) => `|${a}`).join('')})\\b`);
        helpers = helpers.filter((h) => {
            const d = new RegExp(`^\\s*(?:export )?const ${h} = `, 'm').exec(code);
            return !d || readsArgv.test(initAt(code, d.index + d[0].length));  // no local declaration: an import (lib's `arg`)
        });
    }
    const patterns = [
        ...FLAG_PATTERNS,
        ...helpers.map((h) => ({
            id: h,
            /** ⛓ `--` OPTIONAL: `flag('source')` and `flag('--source')` are
             *  both this directory's spelling, and the second one is how
             *  every `indexOf(name)` helper is called. */
            re: new RegExp(`\\b${h}\\(\\s*'(?:--)?([a-zA-Z][a-zA-Z0-9-]*)'`, 'g'),
        })),
    ];
    for (const p of patterns) {
        for (const name of allOf(code, p.re)) {
            /** ⛓ FLAG-REFUSAL-1: the bare patterns only. A HELPER CALL with a
             *  literal is a read — `arg('name')` (14 probes) and `arg('n', '3')`
             *  (replay-seedling-solve-request) were being dropped here, which a
             *  refusing instrument turns into exit 2 for its own documented flag. */
            if ((name === 'name' || name === 'n') && !helpers.includes(p.id)) continue;
            flags.add(name);
            if (!how.has(name)) how.set(name, []);
            if (!how.get(name).includes(p.id)) how.get(name).push(p.id);
        }
    }
    /* ⛓ FLAG-REFUSAL-1 — the context forms (see `CONTEXT_FORMS`). */
    for (const [name, ids] of contextFlagsIn(code, { file, forms, inherited }).long) {
        flags.add(name);
        if (!how.has(name)) how.set(name, []);
        for (const id of ids) if (!how.get(name).includes(id)) how.get(name).push(id);
    }
    return [...flags].sort().map((name) => ({ name, how: how.get(name).sort() }));
}

/** ⛓ What the file's own `Run:` / `Usage:` block SHOWS a reader typing. */
export function documentedFlagsIn(docText) {
    const runBlock = docText
        ? (/(?:^|\n)\s*(?:Run|Usage|USAGE|RUN):([\s\S]*?)(?:\n\s*\n|$)/.exec(docText)
            ?? [])[1] ?? ''
        : '';
    return [...new Set(allOf(runBlock, DOCUMENTED_FLAG_RE))].sort();
}

/**
 * ⛓⛓⛓ R9 SLICE P4a — **AN INHERITED FLAG, ATTRIBUTED TO THE FILE THAT
 * ACCEPTS IT AND CREDITED TO THE FILE THAT PARSES IT** (§48.13 item 2 /
 * §50.11 item 2).
 *
 * ⛔ THE DEFECT: the scan above attributes a flag to whoever READS ARGV for
 * it, which is a true statement about where the parse lives and a MISLEADING
 * one about what a file accepts. `--wait-for-box=<sec>` is parsed inside
 * `boxLock.js`'s `takeBoxLockOrExit`, so ninety-six instruments accept it and
 * the table said none of them did. Same for `--help` once `argvHelp.js` owns
 * that parse.
 *
 * ⛓ ONE HOP, AND THE SPELLING IS THE DETECTOR — the module-path law
 * `gateRoster.js` states for `SIBLING_RE` and R9 slice 12j paid for twice:
 * `'./boxLock.js'` in an import RESOLVES; `scripts/procgen/boxLock.js` in a
 * docblock READS. Only a real relative import counts, and only the flags that
 * module reads out of ITS own argv are passed on — a flag the importer also
 * reads itself stays the importer's own.
 *
 * @returns {{name: string, from: string}[]}
 */
export function inheritedFlagsIn(text, { file }) {
    if (!file) return [];
    const own = new Set(flagsIn(text, { file }).map((f) => f.name));
    const out = new Map();
    /* ⛓ …and an import written inside a comment is not an import. */
    for (const m of allOf2(maskComments(text), RELATIVE_IMPORT_RE)) {
        const target = resolvePath(dirname(file), m[2]);
        if (!existsSync(target)) continue;
        let theirs;
        try { theirs = readFileSync(target, 'utf8'); } catch { continue; }
        for (const f of flagsIn(theirs, { file: target, inherited: true })) {
            if (own.has(f.name) || out.has(f.name)) continue;
            out.set(f.name, { name: f.name, from: target.split('/').pop() });
        }
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * ⛓⛓⛓ R9 SLICE P4a — **WHERE A FILE'S BODY BEGINS**, which is the only place
 * a guard can be inserted and still preempt the file's own module scope.
 *
 * ⛔⛔ AND IT IS NOT `headerOf`'s END. `headerOf` walks LINE BY LINE and stops
 * at the first line that is not blank, `#!`, a comment or a line STARTING with
 * `import`/`export` — so a multi-line import stops it on its second line. That
 * is harmless for the docblock, which is what `headerOf` is for. As an
 * INSERTION ANCHOR it is a defect: measured on this directory, splicing at
 * `headerOf`'s end broke **33 of 260** files by landing inside an import's
 * brace list, every one caught by `node --check`.
 *
 * ⛔ AND IT IS NOT "AFTER THE LAST IMPORT" EITHER — trap 906. Three `verify-*`
 * files keep their header docblock BELOW their imports, and a bulk insert
 * after the last import landed above it, so the instruments index took the
 * inserted lines as those files' `oneLiner`.
 *
 * ⛓ SO THE RULE IS STATED POSITIVELY AND HAS NO EXCEPTIONS: the body starts at
 * the first line of the MASKED source that is not blank, not a `#!`, and not
 * part of an `import`/`export … from` statement. Comments are already blank in
 * the masked text, so a docblock keeps its place wherever it sits; a
 * multi-line import is followed to its terminator by brace depth; and a file
 * whose first statement is `export const SITES = Object.freeze([` gets the
 * anchor ABOVE it — which `headerOf` did not, because its line rule accepts a
 * bare `export` as header. Measured on this directory: the `headerOf` anchor
 * broke 33 of 260 files, the last-import anchor broke 2, this one breaks 0,
 * and `node --check` over all 262 is the control that says so.
 *
 * @param {string} text
 * @returns {number} a 0-based LINE index to splice at
 */
export function bodyStartLine(text) {
    const code = maskComments(text).split('\n');
    let depth = 0;
    let inImport = false;
    for (let i = 0; i < code.length; i++) {
        const l = code[i];
        if (inImport) {
            for (const c of l) {
                if ('([{'.includes(c)) depth++;
                else if (')]}'.includes(c)) depth--;
            }
            if (depth === 0 && /;\s*$|['"]\s*$/.test(l)) inImport = false;
            continue;
        }
        /* ⛓ a comment is already blank here, so a docblock BELOW the imports
         *   costs nothing — which is exactly trap 906's three `verify-*` files. */
        if (l.trim() === '' || l.startsWith('#!')) continue;
        if (/^\s*import\s/.test(l) || /^\s*export\s[^=]*\bfrom\s*['"]/.test(l)) {
            for (const c of l) {
                if ('([{'.includes(c)) depth++;
                else if (')]}'.includes(c)) depth--;
            }
            if (!(depth === 0 && /;\s*$|['"]\s*$/.test(l))) inImport = true;
            continue;
        }
        return i;
    }
    return code.length;
}

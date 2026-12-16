/**
 * argvStrict — **AN INSTRUMENT THAT DOES NOT KNOW A FLAG REFUSES IT, BY NAME,
 * BEFORE IT STARTS ANYTHING** (HOST-CLEANUP-1, ⚖ the maintainer 2026-12-10: "Finish the
 * --host cleanup").
 *
 * ── ⛔ WHY ─────────────────────────────────────────────────────────────
 *
 * `node scripts/procgen/ci-gates.mjs --set=browser --host=… --list` IGNORED the
 * `--list` it does not read and ran the whole browser battery under the box
 * lock (HOST-FLAG-1, 2026-12-10). A flag nobody parses is a request nobody
 * heard, and the caller cannot tell from the outside.
 *
 * ── ⛓ WHERE THE KNOWN FLAGS COME FROM: ONE PLACE, AND IT IS NOT A LIST ──
 *
 * `knownFlagsOf(file)` is the file's OWN reads, derived by `argvScan.js`
 * (`flagsIn` + `inheritedFlagsIn`) — the same derivation `--help` prints and the
 * generated instruments table publishes. A flag the file reads is known because
 * the file reads it; there is no second, typed table to fall out of step.
 *
 * ⛔ Kept OUT of `argvHelp.js` on purpose: a CODE change there (or in
 * `reference/lib.mjs`) moves the input key of every one of the 206 keyed
 * standing rows, measured. Giving every instrument this refusal for free through
 * `argvHelp()` is a follow-up slice that pays that re-bank.
 *
 * ── ⛓ AND THE GATES' OWN `--name=` READERS ───────────────────────────
 *
 * `localValueReadersIn` finds a helper a file declares for itself that reads a
 * `--${name}=` value off argv — the shape `./reference/lib.mjs`'s `arg` already
 * is. A gate that keeps one says why in its docblock: `@own-argv <reason>`
 * (`ownArgvIn`), the way `@own-server` is declared. The pin is
 * `gateArgv.test.js`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './argvHelp.js';
import {
    HELPER_DECL_RE, allOf2, argvDeclarationsIn, argvHelpersIn, flagsIn, inheritedFlagsIn, shortFlagsIn,
} from './argvScan.js';
import { maskComments } from './maskComments.js';

/**
 * Every flag name `file` accepts: what it reads itself, what a module it
 * imports parses for it, and `help` (`argvHelp`). Sorted, no `--`; a
 * SINGLE-DASH flag is listed with its dash (`-o`), FLAG-REFUSAL-1.
 * @param {string} file  absolute path
 * @param {string} [text]  its source, if already read
 * @returns {string[]}
 */
export function knownFlagsOf(file, text = readFileSync(file, 'utf8')) {
    return [...new Set([
        ...flagsIn(text, { file }).map((f) => f.name),
        ...inheritedFlagsIn(text, { file }).map((f) => f.name),
        ...shortFlagsIn(text, { file }).map((s) => `-${s}`),
        'help',
    ])].sort();
}

/**
 * The arguments in `args` (argv after the script) that `known` does not
 * accept: a `--name` / `--name=value` whose name is not known, a single-dash
 * switch not listed as `-x`, and — unless the file reads positionals — any
 * positional at all.
 * @param {string[]} args
 * @param {string[]} known  names without `--`; single-dash ones as `-x`
 * @param {{positionals?: boolean}} [o]
 * @returns {string[]} the offending arguments, verbatim
 */
export function unknownArgsOf(args, known, { positionals = false } = {}) {
    const ok = new Set(known);
    return args.filter((a) => {
        const long = /^--([^=]+)(?:=|$)/.exec(a);
        if (long) return !ok.has(long[1]);
        if (/^-[^-]/.test(a)) return !ok.has(a.replace(/=.*$/, ''));
        return !positionals;
    });
}

/**
 * ⛓ `argvHelp()` CALLS THIS for every instrument (FLAG-REFUSAL-1; before that
 * only `ci-gates.mjs` did, HOST-CLEANUP-1). When this file is the entry point
 * and argv holds an argument it does not read, it prints the offenders and the
 * known flags on stderr and exits 2 — no lock taken, nothing started. A file
 * that declares `@argv-open` is not refused. Otherwise it returns `false`.
 *
 * ⚠ ESM imports are hoisted: this preempts the CALLER's body, not module-scope
 * work in what it imports (the same bound `argvHelp` states).
 *
 * @param {string} metaUrl  the caller's `import.meta.url`
 * @returns {false}
 */
export function refuseUnknownFlags(metaUrl, {
    argv = process.argv,
    exit = (code) => process.exit(code),
    write = (s) => process.stderr.write(s),
} = {}) {
    if (!isEntryPoint(metaUrl, argv)) return false;
    const file = fileURLToPath(metaUrl);
    const text = readFileSync(file, 'utf8');
    if (argvOpenIn(text, { file })) return false;
    const known = knownFlagsOf(file, text);
    const bad = unknownArgsOf(argv.slice(2), known, { positionals: readsPositionalsIn(text, { file }) });
    if (!bad.length) return false;
    write(`${basename(file)}: REFUSED — it does not read ${bad.map((a) => `\`${a}\``).join(', ')}. `
        + `Nothing was started and no lock was taken.\n`
        + `  known: ${known.map((n) => (n.startsWith('-') ? n : `--${n}`)).join(' ')}\n`
        + '  (derived from the file by argvScan.js — see --help)\n');
    exit(2);
    return false;
}

/* ── @argv-open: the instruments whose reads no scan can see ──────────── */

/**
 * ⚖ the maintainer 2026-12-11 (31a198ec, "Yes, exempt these 5 (Recommended)"):
 * EXACTLY five instruments are exempt from the refusal, each because the flags
 * it accepts are not written in its own source: ci-vitest-summary (forwards to
 * ci-summary), export-seedling-view (any page URL parameter), the two
 * profile-seedling-hammer-* (`--script=<path> [args…]`), seedling-control-for
 * (any input of the sweep workflow). A sixth is a new question to the maintainer, not a
 * new line: `argvRefusal.test.js` pins the set from both ends —
 * `@argv-open` ⇔ an argv read this module cannot classify.
 */
const ARGV_OPEN_LINE_RE = /^[ \t]*\*[ \t]*@argv-open\b(.*)$/gm;

/** The `@argv-open` reason `text` declares, or `null`; an empty or second one throws. */
export function argvOpenIn(text, { file = '(text)' } = {}) {
    const hits = [...text.matchAll(ARGV_OPEN_LINE_RE)];
    if (!hits.length) return null;
    if (hits.length > 1) {
        throw new Error(`argvStrict: ${file} declares ${hits.length} @argv-open lines — one reason`);
    }
    const reason = hits[0][1].trim();
    if (!reason) {
        throw new Error(`argvStrict: ${file} has a malformed @argv-open line — expected `
            + '`@argv-open <why no scan can see the flags it reads>`');
    }
    return { reason };
}

/* ── positionals, derived ──────────────────────────────────────────────── */

/**
 * The positional READS in `text`: each `{form, at}`. A file with none refuses
 * every positional. The forms (on code, argv classified by `argvDeclarationsIn`):
 *   index      `argv[2]`, `rest[0]` — a literal index into argv (not `process.argv[0|1]`)
 *   value      `argv[i + 1]`, `argv[++i]`, `argv[i += 1]`, `argv[i - 1]` — a space-separated value
 *   pick       `argv.find/filter((a) => !a.startsWith('-…'))`, `.endsWith('.png')`
 *   count      `args.length < 2` — a positional count
 *   destructure `const [cmd, …] = argv`
 */
export function positionalReadsIn(text) {
    const code = maskComments(text);
    const ctx = argvDeclarationsIn(code);
    const out = [];
    const C = '(process\\.argv|[A-Za-z_$][\\w$]*)';
    for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${C}\\s*\\[([^\\]]*)\\]`, 'g'))) {
        if (ctx.roleOf(m[1], m.index) !== 'collection') continue;
        const ix = m[2].trim();
        const raw = m[1] === 'process.argv' || /^\s*process\.argv\s*$/.test(ctx.resolve(m[1], m.index)?.init ?? '');
        if (/^\d+$/.test(ix)) { if (!(raw && Number(ix) < 2)) out.push({ form: 'index', at: m.index }); continue; }
        if (/[+-]=?\s*1\b|\+\+|--/.test(ix)) out.push({ form: 'value', at: m.index });
    }
    for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${C}((?:\\s*\\.\\s*slice\\([^()]*\\))?)\\s*\\.\\s*(?:find|filter|findIndex|some)\\(\\s*\\(?\\s*([A-Za-z_$][\\w$]*)[^)]*\\)?\\s*=>\\s*!\\s*\\3\\s*\\.\\s*startsWith\\(\\s*['"\`]-`, 'g'))) {
        if (ctx.roleOf(m[1] + m[2], m.index) === 'collection') out.push({ form: 'pick', at: m.index });
    }
    for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${C}((?:\\s*\\.\\s*slice\\([^()]*\\))?)\\s*\\.\\s*(?:find|filter)\\(\\s*\\(?\\s*([A-Za-z_$][\\w$]*)[^)]*\\)?\\s*=>\\s*\\3\\s*\\.\\s*endsWith\\(`, 'g'))) {
        if (ctx.roleOf(m[1] + m[2], m.index) === 'collection') out.push({ form: 'pick', at: m.index });
    }
    for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${C}\\s*\\.\\s*length\\s*(?:<|>|<=|>=|===|!==|==|!=)\\s*\\d`, 'g'))) {
        if (ctx.roleOf(m[1], m.index) === 'collection') out.push({ form: 'count', at: m.index });
    }
    for (const d of ctx.decls) {
        if (d.kind === 'destructure' && !d.rest && d.role === 'element') out.push({ form: 'destructure', at: d.index });
    }
    return out;
}

/** Does `text` read any positional? */
export function readsPositionalsIn(text, { file = null } = {}) {
    return positionalReadsIn(text).length > 0 || (file !== null && positionalHandoffsIn(text, { file }).length > 0);
}

/**
 * ⛓ The positional readers this file HANDS argv to: a call of a name it imports
 * from a relative module, with an argv COLLECTION as an argument, where that
 * module itself reads positionals (one hop). `sphere-step.js` →
 * `parseFlags(argv, …)` in `cliFlags.js`, which reads the subcommand and every
 * space-separated value. Found by the node re-bank: without it the refusal
 * turned `check-cli-sphere-config.mjs`'s `sphere-step.js plan --items Right
 * arrow=1 …` into exit 2 — a positional the census could not see, because the
 * gate builds that argv in a variable.
 */
export function positionalHandoffsIn(text, { file }) {
    const code = maskComments(text);
    const ctx = argvDeclarationsIn(code);
    const out = [];
    for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']*)'/g)) {
        const target = resolvePath(dirname(file), m[2]);
        if (!existsSync(target)) continue;
        const names = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean);
        let theirs = null;
        for (const name of names) {
            for (const c of code.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\(`, 'g'))) {
                const args = code.slice(c.index + c[0].length, c.index + c[0].length + 300).split(',');
                if (!args.some((a) => ctx.roleOf(a, c.index) === 'collection')) continue;
                theirs ??= readFileSync(target, 'utf8');
                if (positionalReadsIn(theirs).length) out.push({ name, from: basename(target) });
                break;
            }
        }
    }
    return out;
}

/* ── the pin's question: is every argv read one the scan can see? ─────── */

/**
 * Every argv read in `text` that `argvScan.js` cannot classify, each
 * `{why, at, line}`:
 *   dynamic   a `--${…}` built at a read site outside a discovered helper, or a
 *             discovered helper called with a non-literal name — the name is
 *             decided at run time.
 *   stripped  an element's dashes cut off (`a.slice(2)`, `/^--([\w-]+)/`) — the
 *             names are then compared bare, which no flag literal shows.
 *   handoff   argv passed to, or spread into, something that is not this file,
 *             not a relative procgen import whose own reads are classifiable,
 *             and not one of the argv plumbing calls (`argvHelp`, …).
 * A file with any of these must declare `@argv-open` (and only such a file may).
 */
export function unclassifiedArgvReadsIn(text, { file = null, depth = 0 } = {}) {
    const code = maskComments(text);
    const ctx = argvDeclarationsIn(code);
    const out = [];
    const lineOf = (i) => code.slice(code.lastIndexOf('\n', i - 1) + 1, (code.indexOf('\n', i) + 1 || code.length + 1) - 1).trim();
    const push = (why, at) => out.push({ why, at, line: lineOf(at).slice(0, 160) });
    /* ⛓ only helpers that TAKE A FLAG NAME: `argvHelpersIn` also finds
     *  `check`/`say` (their 400-character window mentions argv), and a call of
     *  one of those with a variable is not a dynamic flag. A helper takes a
     *  name when the scan read at least one flag through it. */
    const helpers = argvHelpersIn(text, file ? { file } : {});
    const naming = new Set(flagsIn(text, file ? { file } : {}).flatMap((f) => f.how));
    const spans = [];
    for (const m of allOf2(code, HELPER_DECL_RE)) {
        if (helpers.includes(m[1])) spans.push([m.index, m.index + statementAt(code, m.index).length]);
    }
    const inHelper = (i) => spans.some(([a, b]) => i >= a && i < b);
    const roleBefore = (i) => {
        const m = /((?:process\.argv|[A-Za-z_$][\w$]*)(?:\s*\.\s*(?:slice|filter|map)\([^()]*\))*(?:\[[^\]]*\])?)\s*$/.exec(code.slice(Math.max(0, i - 120), i));
        return m ? ctx.roleOf(m[1], i) : null;
    };
    /* dynamic */
    for (const m of code.matchAll(/\.\s*(?:startsWith|includes|indexOf|has)\(\s*`(?:--)?\$\{/g)) {
        if (inHelper(m.index)) continue;
        if (roleBefore(m.index)) push('dynamic', m.index);
    }
    for (const m of code.matchAll(/(?:===|!==)\s*`(?:--)?\$\{/g)) {
        if (!inHelper(m.index) && roleBefore(m.index) === 'element') push('dynamic', m.index);
    }
    for (const h of helpers.filter((x) => naming.has(x))) {
        for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${h}\\(\\s*(?![\\s'"\`)])([A-Za-z_$][\\w$]*)?`, 'g'))) {
            if (inHelper(m.index)) continue;
            /* ⛓ `['tape', 'file'].filter((k) => arg(k) …)`: the name is a
             *  callback parameter over string literals — literal after all. */
            const p = m[1] && ctx.resolve(m[1], m.index);
            if (p && p.kind === 'param' && /\[\s*(?:'[^']*'\s*,?\s*)+\]\s*\.\s*\w+\(\s*\(?\s*$/.test(
                code.slice(Math.max(0, p.index - 200), p.index))) continue;
            push('dynamic', m.index);
        }
    }
    /* stripped */
    for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*(?:\[[^\]]*\])?)\s*\.\s*(?:slice\(\s*2\s*\)|replace\(\s*\/\^--?)/g)) {
        if (ctx.roleOf(m[1], m.index) !== 'element') continue;
        /* ⛓ a strip GUARDED by a flag list on its line (`if (BOOL_FLAGS.has(arg))
         *  { opts[arg.slice(2)] = true; }`) only keys what the list allowed. */
        const el = m[1].replace(/[[\]$]/g, '\\$&');
        const guard = new RegExp(`\\.\\s*(?:has|includes)\\(\\s*${el}\\s*\\)`);
        if (guard.test(lineOf(m.index)) || enclosingConditions(code, m.index).some((c) => guard.test(c))) continue;
        push('stripped', m.index);
    }
    for (const m of code.matchAll(/\/\^--\??\(\[?[^/]*\/[gimsuy]*\s*\.\s*exec\(\s*([A-Za-z_$][\w$]*(?:\[[^\]]*\])?)\s*\)/g)) {
        if (ctx.roleOf(m[1], m.index) === 'element') push('stripped', m.index);
    }
    /* handoff */
    const self = file ? basename(file) : null;
    const PLUMBING = /^(?:argvHelp|refuseUnknownFlags|isEntryPoint|takeBoxLockOrExit|wantsHelp|new Set|Set|String|JSON\.stringify|console\.\w+)$/;
    /* ⛓ not after a single `.` (a member), but after `...` (a spread) yes. */
    for (const m of code.matchAll(/(?<![\w$])(?<!(?:^|[^.])\.)(process\.argv|[A-Za-z_$][\w$]*)((?:\s*\.\s*slice\([^()]*\))?)/g)) {
        if (ctx.roleOf(m[1] + m[2], m.index) !== 'collection') continue;
        const after = code.slice(m.index + m[0].length, m.index + m[0].length + 2);
        const before = code.slice(Math.max(0, m.index - 200), m.index);
        const spread = /\.\.\.\s*$/.test(before);
        const callee = /([A-Za-z_$][\w$.]*)\s*\(\s*(?:[^()]*,\s*)?(?:\(\s*\)\s*=>\s*[A-Za-z_$][\w$]*\(\s*)?$/.exec(before);
        if (!spread && !callee) continue;
        /* ⛓ an object KEY (`{ argv: v.argv }`) is not a read, and `for (…, argv = …)` is not a call. */
        if (/^\s*:(?!:)/.test(code.slice(m.index + m[0].length, m.index + m[0].length + 3)) && /[{,]\s*$/.test(before)) continue;
        if (!spread && /^(?:for|if|while|switch|return|catch|typeof|await)$/.test(callee[1])) continue;
        if (!spread && /^\s*[.[]/.test(after)) continue;
        if (spread) {
            /* ⛓ a REST binding (`const [cmd, ...rest] = argv`, `({ a, ...rest }) =>`) is a declaration. */
            if (/^\s*[\]}]\s*(?:=(?!=)|\)\s*=>)/.test(code.slice(m.index + m[0].length, m.index + m[0].length + 20))) continue;
            /* ⛓ a spread goes somewhere only as a call ARGUMENT — `f(...argv)` or
             *  `spawn(x, [..., ...argv])`; `[...out].sort()` is a local copy (and a
             *  `const args = [...argv]` later passed on is caught as that call). */
            const arr = enclosingArray(code, m.index);
            const direct = !arr && /\(\s*(?:[^()]*,\s*)?\.\.\.\s*$/.test(before);
            const argArray = arr && /[(,]\s*$/.test(code.slice(Math.max(0, m.index - arr.length - 40), m.index - arr.length));
            if (!direct && !argArray) continue;
            /* ⛓ a forward to ITSELF (the enclosing `[…]` names this file) keeps
             *  every read in this file, where the scan sees it. */
            if (new RegExp(`${self ? `${self.replace(/\./g, '\\.')}|` : ''}\\bSELF\\b|fileURLToPath\\(\\s*import\\.meta\\.url\\s*\\)|process\\.argv\\[1\\]`)
                .test(enclosingArray(code, m.index))) continue;
            push('handoff', m.index);
            continue;
        }
        const fn = callee[1];
        if (PLUMBING.test(fn)) continue;
        if (new RegExp(`(?:function\\s+${fn.replace(/\$/g, '\\$')}\\b|(?:const|let|var)\\s+${fn.replace(/\$/g, '\\$')}\\s*=)`).test(code)) continue;
        const imp = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*'(\\.[^']*)'`, 'g');
        let target = null;
        for (const i of code.matchAll(imp)) {
            const names = i[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop());
            if (names.includes(fn) && file) target = resolvePath(dirname(file), i[2]);
        }
        if (target && existsSync(target) && /\/scripts\/procgen\//.test(target) && depth < 1) {
            if (!unclassifiedArgvReadsIn(readFileSync(target, 'utf8'), { file: target, depth: depth + 1 })
                .some((r) => r.why !== 'handoff')) continue;
        }
        push('handoff', m.index);
    }
    /* ⛓ the REST of the line handed on (`argv.slice(i + 1)`), and argv rewritten for another instrument. */
    for (const m of code.matchAll(/(?<![\w$.])(process\.argv|[A-Za-z_$][\w$]*)\s*\.\s*slice\(\s*([^)]*?)\s*\)/g)) {
        if (/^\d*$/.test(m[2])) continue;
        if (ctx.roleOf(m[1], m.index) === 'collection') push('handoff', m.index);
    }
    for (const m of code.matchAll(/(?<![\w$.])process\.argv\s*=(?!=)/g)) push('handoff', m.index);
    return out.sort((a, b) => a.at - b.at);
}

/** The conditions of the `if (…) {` blocks that enclose `at`, innermost first (up to 4). */
function enclosingConditions(code, at) {
    const out = [];
    let depth = 0;
    for (let j = at - 1; j >= 0 && out.length < 4 && at - j < 4000; j -= 1) {
        if (code[j] === '}') depth += 1;
        else if (code[j] === '{') {
            if (depth > 0) { depth -= 1; continue; }
            const head = /\bif\s*\(([^{}]*)\)\s*$/.exec(code.slice(Math.max(0, j - 300), j));
            if (head) out.push(head[1]);
        }
    }
    return out;
}

/** The text of the `[ … ]` literal that encloses `at`, or ''. */
function enclosingArray(code, at) {
    let depth = 0;
    for (let j = at - 1; j >= 0 && at - j < 2000; j -= 1) {
        const c = code[j];
        if (')]}'.includes(c)) depth += 1;
        else if ('([{'.includes(c)) {
            if (depth === 0) {
                if (c !== '[') return '';
                return code.slice(j, at);
            }
            depth -= 1;
        }
    }
    return '';
}

/* ── gates: their own `--name=` readers, and the reason they keep one ──── */

const OWN_ARGV_LINE_RE = /^[ \t]*\*[ \t]*@own-argv\b(.*)$/gm;

/**
 * The `@own-argv` reason a gate declares, or `null`. ⛔ An empty reason and a
 * second declaration are refusals by name.
 * @returns {{reason: string}|null}
 */
export function ownArgvIn(text, { file = '(text)' } = {}) {
    const hits = [...text.matchAll(OWN_ARGV_LINE_RE)];
    if (!hits.length) return null;
    if (hits.length > 1) {
        throw new Error(`argvStrict: ${file} declares ${hits.length} @own-argv lines — one reader, one reason`);
    }
    const reason = hits[0][1].trim();
    if (!reason) {
        throw new Error(`argvStrict: ${file} has a malformed @own-argv line — expected `
            + '`@own-argv <why this gate cannot read its flags with ./reference/lib.mjs\'s arg>`, got '
            + `${JSON.stringify(hits[0][0].trim())}`);
    }
    return { reason };
}

/** ⛓ A whole line that opens or continues a comment — blanked, so prose that
 *  QUOTES a helper is never read as one (the `readsFlag` lesson). */
const COMMENT_LINE_RE = /^[ \t]*(?:\/\*|\*|\/\/).*$/gm;

/** The text from `i` to the end of the statement that starts there: the first
 *  `;` (or end of line with nothing open) at bracket depth 0, strings skipped. */
function statementAt(code, i) {
    const stack = [];
    let depth = 0;
    for (let j = i; j < code.length; j += 1) {
        const c = code[j];
        const top = stack[stack.length - 1];
        if (top) {
            if (c === '\\') j += 1;
            else if (c === top) stack.pop();
            continue;
        }
        if (c === "'" || c === '"' || c === '`') stack.push(c);
        else if ('([{'.includes(c)) depth += 1;
        else if (')]}'.includes(c)) depth -= 1;
        else if (c === ';' && depth <= 0) return code.slice(i, j + 1);
    }
    return code.slice(i);
}

/**
 * The names of the helpers `text` declares, at ANY depth, that read a
 * `--${name}=` value off argv (`startsWith(\`--${x}=\`)` over `argv`,
 * `process.argv` or a local alias of it). Comment-blind.
 * @returns {string[]} sorted
 */
export function localValueReadersIn(text) {
    const code = text.replace(COMMENT_LINE_RE, '');
    const aliases = [...code.matchAll(/const ([a-zA-Z][a-zA-Z0-9]*) = process\.argv\b/g)].map((m) => m[1]);
    const readsArgv = new RegExp(`\\bargv\\b${aliases.map((a) => `|\\b${a}\\b`).join('')}`);
    const out = new Set();
    for (const m of allOf2(code, HELPER_DECL_RE)) {
        const body = statementAt(code, m.index);
        if (/startsWith\(\s*`--\$\{[^}]+\}=`\s*\)/.test(body) && readsArgv.test(body)) out.add(m[1]);
    }
    return [...out].sort();
}

/** Does `text` declare a local binding named `arg` (const/let/var/function), on a code line? */
export const declaresLocalArg = (text) => /^[ \t]*(?:export\s+)?(?:const|let|var|function)\s+arg\b/m
    .test(text.replace(COMMENT_LINE_RE, ''));

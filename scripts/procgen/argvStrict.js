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

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './argvHelp.js';
import { HELPER_DECL_RE, allOf2, flagsIn, inheritedFlagsIn } from './argvScan.js';

/**
 * Every flag name `file` accepts: what it reads itself, what a module it
 * imports parses for it, and `help` (`argvHelp`). Sorted, no `--`.
 * @param {string} file  absolute path
 * @param {string} [text]  its source, if already read
 * @returns {string[]}
 */
export function knownFlagsOf(file, text = readFileSync(file, 'utf8')) {
    return [...new Set([
        ...flagsIn(text, { file }).map((f) => f.name),
        ...inheritedFlagsIn(text, { file }).map((f) => f.name),
        'help',
    ])].sort();
}

/**
 * The arguments in `args` (argv after the script) that `known` does not
 * accept: a `--name` / `--name=value` whose name is not known, and anything
 * else at all (a positional, a single-dash switch) — the caller of this reads
 * no positionals.
 * @param {string[]} args
 * @param {string[]} known  names without `--`
 * @returns {string[]} the offending arguments, verbatim
 */
export function unknownArgsOf(args, known) {
    const ok = new Set(known);
    return args.filter((a) => {
        const m = /^--([^=]+)(?:=|$)/.exec(a);
        return !m || !ok.has(m[1]);
    });
}

/**
 * ⛓ CALL THIS RIGHT AFTER `argvHelp(import.meta.url)`, before the file does
 * anything. When this file is the entry point and argv holds an argument it
 * does not read, it prints the offenders and the known flags on stderr and
 * exits 2 — no lock taken, nothing started. Otherwise it returns `false`.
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
    const known = knownFlagsOf(file);
    const bad = unknownArgsOf(argv.slice(2), known);
    if (!bad.length) return false;
    write(`${basename(file)}: REFUSED — it does not read ${bad.map((a) => `\`${a}\``).join(', ')}. `
        + `Nothing was started and no lock was taken.\n`
        + `  known: ${known.map((n) => `--${n}`).join(' ')}\n`
        + '  (derived from the file by argvScan.js — see --help)\n');
    exit(2);
    return false;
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

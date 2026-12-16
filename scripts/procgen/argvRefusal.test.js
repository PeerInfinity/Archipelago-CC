/**
 * argvRefusal — **EVERY INSTRUMENT REFUSES A FLAG IT DOES NOT READ, AND NO
 * CALLER PASSES ONE** (FLAG-REFUSAL-1, ⚖ the maintainer 2026-12-11: "Do it now").
 *
 * `argvHelp()` calls `argvStrict.refuseUnknownFlags` for every instrument, so a
 * mistyped `--hots=` exits 2 by name instead of running against the default
 * host (the MAIN tree's server). That is only safe while the scan that decides
 * what a file reads (`argvScan.js`) sees every read — so this file pins it from
 * three sides, with no list of scripts and no list of flags:
 *
 *   1. THE CENSUS — every flag a caller passes an instrument is one the
 *      instrument reads: the standing rows, CI's gate arms, the workflows,
 *      `package.json`, every tracked script that names it, and its own `Run:`
 *      block. A positional is passed only to a file that reads one.
 *   2. COMPLETE OR DECLARED — a file whose argv reads the scan cannot classify
 *      (`unclassifiedArgvReadsIn`) declares `@argv-open <reason>`, and only such
 *      a file does. ⚖ the maintainer 2026-12-11 (31a198ec, "Yes, exempt these 5
 *      (Recommended)"): exactly five. A sixth is a new question to the maintainer.
 *   3. THE FORMS — each read form `argvScan.js` learned has a fixture, and a
 *      MUTANT: the form removed, a named real file loses the flag it reads.
 *
 * And `arg`: an instrument imports `./reference/lib.mjs`'s, or keeps its own
 * with `@own-argv <reason>` (HOST-CLEANUP-1 pinned this for gates; here, every
 * instrument).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    CONTEXT_FORMS, contextFlagsIn, docblockOf, flagsIn, headerOf, inheritedFlagsIn, shortFlagsIn,
} from './argvScan.js';
import {
    argvOpenIn, declaresLocalArg, knownFlagsOf, ownArgvIn, positionalHandoffsIn, positionalReadsIn, readsPositionalsIn,
    unclassifiedArgvReadsIn, unknownArgsOf,
} from './argvStrict.js';
import { ciGateArms } from './ciGatePlan.js';
import { REPO, SCRIPT_DIR } from './gateRoster.js';
import { maskComments } from './maskComments.js';
import { standingRows } from './standingValues.js';

const DIR = join(REPO, SCRIPT_DIR);
const TRACKED = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\n').filter(Boolean);

/** Every instrument: a tracked `scripts/procgen` source whose CODE calls `argvHelp(import.meta.url)`. */
const ENTRIES = TRACKED
    .filter((f) => f.startsWith(`${SCRIPT_DIR}/`) && /\.m?js$/.test(f) && !/\.test\.m?js$/.test(f))
    .filter((f) => !['argvHelp.js', 'argvStrict.js'].includes(basename(f)))
    .map((rel) => ({ rel, abs: join(REPO, rel), name: basename(rel), text: readFileSync(join(REPO, rel), 'utf8') }))
    .filter((e) => /argvHelp\(\s*import\.meta\.url/.test(maskComments(e.text)));
for (const e of ENTRIES) {
    e.known = new Set(knownFlagsOf(e.abs, e.text));
    e.open = argvOpenIn(e.text, { file: e.rel });
    e.positionals = readsPositionalsIn(e.text, { file: e.abs });
}
const BY_NAME = new Map();
for (const e of ENTRIES) (BY_NAME.get(e.name) ?? BY_NAME.set(e.name, []).get(e.name)).push(e);
const BY_REL = new Map(ENTRIES.map((e) => [e.rel, e]));

/* ══════════════════════════════════════════════════════════════════════
 * 1. THE CENSUS
 * ══════════════════════════════════════════════════════════════════════ */

/** ⛓ `(?<![\w=-])`: `--args=--check` passes `--args`; the `--check` is its VALUE. */
const FLAG_RE = /(?<![\w=-])(--[a-z][a-z0-9-]*|-[a-zA-Z])(?=[=\s'"`\],)]|$)/g;

/** Shell words of one command segment (quotes respected, no expansion). */
function words(segment) {
    return [...segment.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

/**
 * The calls in ONE shell command line: `{entry, flags, positionals}` for each
 * `scripts/procgen/<instrument>` it runs. Segments split at `&&`, `||`, `;`,
 * `|`; a redirect and its target are not arguments.
 */
function shellCalls(line) {
    const out = [];
    for (const seg of line.replace(/\$\{\{[^}]*\}\}/g, '$GH').split(/&&|\|\||;|\|/)) {
        const w = words(seg);
        const at = w.findIndex((x) => BY_REL.has(x.replace(/^\.\//, '')));
        if (at < 0) continue;
        const call = { entry: BY_REL.get(w[at].replace(/^\.\//, '')), flags: [], positionals: [] };
        for (let i = at + 1; i < w.length; i += 1) {
            const x = w[i];
            /* `${X:+--flag=…}` passes `--flag` when X is set; any other `$…` word is unknown here */
            const cond = /^\$\{\w+:\+(--?[a-zA-Z][\w-]*)/.exec(x);
            if (cond) { call.flags.push(cond[1]); continue; }
            if (x.startsWith('$') || x === ')') continue;
            if (/^\d?>>?&?\d?$|^<$/.test(x)) { i += 1; continue; }
            if (/^\d?>/.test(x)) continue;
            if (/^--?[a-zA-Z]/.test(x)) call.flags.push(x.replace(/=.*$/s, ''));
            else call.positionals.push(x);
        }
        out.push(call);
    }
    return out;
}

/** Every caller, `{where, entry, flags, positionals|null}` (`null`: a source that cannot say). */
function callers() {
    const out = [];
    const add = (where, c) => out.push({ where, ...c });

    for (const r of standingRows()) {
        for (const c of shellCalls(r.command)) add(`standingRows[${r.key}]`, c);
    }
    for (const a of ciGateArms({ set: 'all' })) {
        const entry = a.gate && BY_REL.get(a.gate.path);
        if (!entry) continue;
        add(`ciGateArms[${a.key}]`, {
            entry,
            flags: a.argv.filter((x) => /^--?[a-zA-Z]/.test(x)).map((x) => x.replace(/=.*$/s, '')),
            positionals: a.argv.filter((x) => !/^--?[a-zA-Z]/.test(x)),
        });
    }
    const wfDir = join(REPO, '.github/workflows');
    for (const f of readdirSync(wfDir).filter((x) => /\.ya?ml$/.test(x))) {
        const text = readFileSync(join(wfDir, f), 'utf8').replace(/^[ \t]*#.*$/gm, '').replace(/\\\n/g, ' ');
        for (const line of text.split('\n')) for (const c of shellCalls(line)) add(`.github/workflows/${f}`, c);
    }
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
    for (const [k, v] of Object.entries(pkg.scripts ?? {})) for (const c of shellCalls(v)) add(`package.json:${k}`, c);

    /* ⛓ code: every tracked script that NAMES an instrument, where the flags
     *  sit in the SAME literal as the name — the string that is the command
     *  (`'node scripts/procgen/x.mjs --a'`) or the array that is the argv
     *  (`[X, 'x.mjs', '--a']`). Flags only (a positional in code is a
     *  variable, not a fact). A flag in a neighbouring field is not a caller:
     *  `{ probe: 'x.mjs', args: '--onyl=W' }` is a test's deliberate typo. */
    const NAMED = new RegExp(`(?<![\\w.-])(${[...BY_NAME.keys()].map((n) => n.replace(/\./g, '\\.')).join('|')})(?![\\w.-])`, 'g');
    for (const rel of TRACKED) {
        if (!/\.(?:m?js|cjs|py|sh)$/.test(rel) || rel === `${SCRIPT_DIR}/argvRefusal.test.js`) continue;
        if (/^(?:worlds|vendor|frontend\/presets|frontend\/modules\/procgenDocs\/generated)\//.test(rel)) continue;
        let text;
        try { text = readFileSync(join(REPO, rel), 'utf8'); } catch { continue; }
        if (!NAMED.test(text)) continue;
        NAMED.lastIndex = 0;
        if (rel.endsWith('.sh')) {
            const sh = text.replace(/^[ \t]*#.*$/gm, '').replace(/\\\n/g, ' ').replace(/\$\(/g, ' ');
            for (const line of sh.split('\n')) {
                for (const c of shellCalls(line)) if (c.entry.rel !== rel && c.flags.length) add(rel, { ...c, positionals: null });
            }
            continue;
        }
        const code = /\.py$|\.sh$/.test(rel) ? text.replace(/^[ \t]*#.*$/gm, '') : maskComments(text);
        for (const m of code.matchAll(NAMED)) {
            const candidates = BY_NAME.get(m[1]);
            const entry = candidates.length === 1 ? candidates[0]
                : candidates.find((e) => code.slice(Math.max(0, m.index - 120), m.index).includes(e.rel.replace(/[^/]*$/, '')));
            if (!entry || entry.rel === rel) continue;
            const tail = literalTail(code, m.index + m[1].length);
            if (tail === null) continue;
            const flags = [...tail.matchAll(FLAG_RE)].map((x) => x[1]);
            if (flags.length) add(rel, { entry, flags, positionals: null });
        }
    }
    /* ⛓ its own `Run:` block: the lines that run THIS file. */
    for (const e of ENTRIES) {
        const doc = docblockOf(headerOf(e.text));
        const run = doc && (/(?:^|\n)\s*(?:Run|Usage|USAGE|RUN):([\s\S]*?)(?:\n\s*\n|$)/.exec(doc.text) ?? [])[1];
        if (!run) continue;
        for (const line of run.split('\n')) {
            const at = line.indexOf(e.name);
            if (at < 0 || line[at - 1] === '=') continue;  // `gh … -f probes=x.mjs`: gh's flags, not ours
            const flags = [...line.slice(at + e.name.length).split(/\s#\s|\s{2,}#/)[0].matchAll(FLAG_RE)].map((x) => x[1]);
            if (flags.length) add(`${e.rel} (its own Run:)`, { entry: e, flags, positionals: null });
        }
    }
    return out;
}

/**
 * The rest of the literal the name at `at` sits in, up to that literal's end
 * (a following script name ends it too) — or null when it sits in neither a
 * string nor an array literal on its line.
 */
function literalTail(code, at) {
    const ls = code.lastIndexOf('\n', at) + 1;
    const before = code.slice(ls, at);
    let quote = null;
    for (const ch of before) { if (quote) { if (ch === quote) quote = null; } else if (`'"\``.includes(ch)) quote = ch; }
    let rest;
    let arrayFrom = at;
    if (quote) {
        const close = code.indexOf(quote, at);
        rest = code.slice(at, close < 0 ? at + 300 : close);
        if (rest.trim()) {
            /* a command STRING: `node <path>` before the name, or it is prose */
            const open = before.lastIndexOf(quote);
            if (!/(?:^|\s)node\s+\S*$/.test(before.slice(open + 1))) return null;
            quote = 'string';
        } else arrayFrom = close + 1;
    }
    if (quote !== 'string') {
        at = arrayFrom;
        /* back to the `[` that opens the array — stepping out of call parens
         *  (`[join(HERE, 'x.mjs'), '--a']`), never out of a `{` */
        let depth = 0;
        let open = -1;
        let parens = 0;
        for (let j = at - 1; j >= Math.max(0, at - 400); j -= 1) {
            const ch = code[j];
            if (ch === ']' || ch === ')' || ch === '}') depth += 1;
            else if (ch === '{') { if (depth === 0) break; depth -= 1; } else if (ch === '(') {
                if (depth === 0) parens += 1; else depth -= 1;
            } else if (ch === '[') {
                if (depth === 0) { open = j; break; }
                depth -= 1;
            }
        }
        if (open < 0) return null;
        depth = parens;
        let j = at;
        for (; j < code.length && j < at + 600; j += 1) {
            const ch = code[j];
            if ('[({'.includes(ch)) depth += 1;
            else if (')}'.includes(ch)) depth -= 1;
            else if (ch === ']') { if (depth <= 0) break; depth -= 1; }
        }
        rest = code.slice(at, j);
    }
    const next = rest.search(/[\w-]+\.(?:m?js|py|sh)\b/);
    return next < 0 ? rest : rest.slice(0, next);
}

const accepts = (entry, flag) => (flag.startsWith('--') ? entry.known.has(flag.slice(2)) : entry.known.has(flag));

describe('the callers census', () => {
    const CALLS = callers();

    it('reads instruments and callers from every source', () => {
        expect(ENTRIES.length).toBeGreaterThan(500);
        for (const src of ['standingRows[', 'ciGateArms[', '.github/workflows/', '(its own Run:)']) {
            expect(CALLS.some((c) => c.where.includes(src)), src).toBe(true);
        }
        expect(CALLS.some((c) => c.where.endsWith('.test.js'))).toBe(true);
    });

    it('every flag a caller passes is one the instrument reads (or it is @argv-open)', () => {
        const bad = new Map();
        for (const c of CALLS) {
            if (c.entry.open) continue;
            for (const f of c.flags) {
                if (accepts(c.entry, f)) continue;
                const k = `${c.entry.rel} ${f}`;
                bad.set(k, [...(bad.get(k) ?? []), c.where]);
            }
        }
        expect([...bad].map(([k, w]) => `${k} — passed by ${[...new Set(w)].join(', ')}`),
            'the instrument now REFUSES that caller: fix the caller, or make the read visible to argvScan.js')
            .toEqual([]);
    });

    it('a positional goes only to an instrument that reads one', () => {
        const bad = CALLS.filter((c) => c.positionals?.length && !c.entry.open && !c.entry.positionals)
            .map((c) => `${c.entry.rel} ${JSON.stringify(c.positionals)} — passed by ${c.where}`);
        expect(bad).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * 2. COMPLETE OR DECLARED
 * ══════════════════════════════════════════════════════════════════════ */

describe('every instrument\'s argv reads are classified, or it is @argv-open', () => {
    const unclassified = ENTRIES.map((e) => ({ e, reads: unclassifiedArgvReadsIn(e.text, { file: e.abs }) }));

    it('a file the scan cannot fully read declares @argv-open', () => {
        expect(unclassified.filter((u) => u.reads.length && !u.e.open)
            .map((u) => `${u.e.rel}: ${u.reads[0].why} — ${u.reads[0].line}`)).toEqual([]);
    });

    it('no stale @argv-open: a declared file really has a read the scan cannot classify', () => {
        expect(unclassified.filter((u) => !u.reads.length && u.e.open).map((u) => u.e.rel)).toEqual([]);
    });

    it('⚖ the maintainer 2026-12-11 (31a198ec): exactly five instruments are exempt — a sixth is a new question to the maintainer', () => {
        expect(ENTRIES.filter((e) => e.open).length).toBe(5);
    });

    /** ⛓ The ruling names them; so does this pin. A swap keeps the count and
     *  fails here, by name. */
    it('…and they are exactly the five the ruling names', () => {
        expect(ENTRIES.filter((e) => e.open).map((e) => e.name).sort()).toEqual([
            'ci-vitest-summary.mjs',
            'export-seedling-view.mjs',
            'profile-seedling-hammer-approach.mjs',
            'profile-seedling-hammer-escape.mjs',
            'seedling-control-for.mjs',
        ]);
    });

    it('ci-vitest-summary.mjs is never refused: its whole argv is ci-summary.mjs\'s', () => {
        const r = spawnSync(process.execPath, [join(DIR, 'ci-vitest-summary.mjs'), '--help'], { encoding: 'utf8' });
        expect(r.status).toBe(0);
        expect(r.stderr).not.toMatch(/REFUSED/);
    });

    it('an @argv-open line needs its reason, once', () => {
        expect(() => argvOpenIn('/**\n * @argv-open\n */')).toThrow(/malformed @argv-open/);
        expect(() => argvOpenIn('/**\n * @argv-open a\n * @argv-open b\n */')).toThrow(/2 @argv-open lines/);
    });
});

describe('`arg`: lib\'s, or a declared copy — every instrument', () => {
    it('no instrument declares a local `arg` unless it declares `@own-argv <reason>`', () => {
        expect(ENTRIES.filter((e) => declaresLocalArg(e.text) && !ownArgvIn(e.text, { file: e.rel }))
            .map((e) => e.rel)).toEqual([]);
    });

    it('an `@own-argv` instrument that is not a gate still keeps its copy (no stale exemption)', () => {
        expect(ENTRIES.filter((e) => !/\/check-[^/]*\.mjs$/.test(e.rel) && ownArgvIn(e.text, { file: e.rel })
            && !declaresLocalArg(e.text)).map((e) => e.rel)).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * 3. THE FORMS — fixture, and mutant on a real file
 * ══════════════════════════════════════════════════════════════════════ */

const formsWithout = (id) => CONTEXT_FORMS.filter((f) => f.id !== id);
const readsOf = (rel, opts = {}) => {
    const abs = join(REPO, SCRIPT_DIR, rel);
    return flagsIn(readFileSync(abs, 'utf8'), { file: abs, ...opts }).map((f) => f.name);
};
const ctxOf = (src) => {
    const c = contextFlagsIn(maskComments(src));
    return [...[...c.long.keys()].map((n) => `--${n}`), ...[...c.short.keys()].map((n) => `-${n}`)].sort();
};

describe.each([
    ['equals', 'const argv = process.argv.slice(2);\nfor (const a of argv) { if (a === \'--atlas\') x(); }\n',
        'const out = run();\nif (out === \'--atlas\') x();\n', 'entrance-step.js', 'atlas'],
    ['indexOf', 'const i = process.argv.indexOf(\'--out\');\n',
        'const child = [...e.argv];\nchild[child.indexOf(\'--out\') + 1] = o;\n', 'probe-seedling-rng.mjs', 'out'],
    ['has', 'const flags = new Set(process.argv.slice(2));\nif (flags.has(\'--json\')) x();\n',
        'const seen = new Set(rows);\nif (seen.has(\'--json\')) x();\n', 'show-seedling-trace.mjs', 'json'],
    ['includes=', 'if (process.argv.includes(\'--drive=fork-prefix\')) x();\n',
        'const out = run();\nif (out.includes(\'--drive=fork-prefix\')) x();\n', 'check-seedling-rewind-exactness.mjs', 'drive'],
    ['startsWith', 'if (process.argv.some((a) => a.startsWith(\'--dump\'))) x();\n',
        'if (lines.some((a) => a.startsWith(\'--dump\'))) x();\n', 'probe-seedling-collider-cells.mjs', 'dump'],
    ['list', 'const VALUE_FLAGS = new Set([\'--region\', \'-o\']);\nfor (const a of process.argv) if (VALUE_FLAGS.has(a)) x();\n',
        'const VALUE_FLAGS = new Set([\'--region\', \'-o\']);\nif (VALUE_FLAGS.has(name)) x();\n', 'region-atlas-analyze.mjs', 'quiet'],
    ['const', 'const SEGMENTS_FLAG = \'--segments\';\nif (process.argv.includes(SEGMENTS_FLAG)) x();\n',
        'const SEGMENTS_FLAG = \'--segments\';\nif (out.includes(SEGMENTS_FLAG)) x();\n', 'rerecord-seedling-campaign.mjs', 'check'],
])('the %s form', (id, reads, notArgv, realFile, realFlag) => {
    it('reads its flag at an argv site', () => {
        expect(ctxOf(reads)).toContain(`--${/'--([a-z-]+)/.exec(reads)[1]}`);
    });
    it('reads nothing where the receiver/operand is not argv (the over-read Phase 0 measured)', () => {
        expect(ctxOf(notArgv)).toEqual([]);
    });
    it(`MUTANT: without it, ${realFile} no longer reads --${realFlag}`, () => {
        expect(readsOf(realFile)).toContain(realFlag);
        expect(readsOf(realFile, { forms: formsWithout(id) })).not.toContain(realFlag);
    });
});

describe('single-dash flags', () => {
    it('are read by the same forms, and known as `-x`', () => {
        expect(ctxOf('for (const a of process.argv) if (a === \'-o\' || a === \'--out\') x();\n')).toEqual(['--out', '-o']);
        for (const rel of ['entrance-step.js', 'region-atlas-compile.mjs']) {
            const abs = join(DIR, rel);
            expect(shortFlagsIn(readFileSync(abs, 'utf8'), { file: abs }), rel).toContain('o');
            expect(knownFlagsOf(abs), rel).toContain('-o');
        }
    });
    it('MUTANT: without the equals form, entrance-step.js no longer reads -o', () => {
        const abs = join(DIR, 'entrance-step.js');
        const c = contextFlagsIn(maskComments(readFileSync(abs, 'utf8')), { file: abs, forms: formsWithout('equals') });
        expect([...c.short.keys()]).not.toContain('o');
    });
});

describe('an imported module\'s entry-guarded reads are not inherited', () => {
    const SRC = 'if (process.argv[1] === fileURLToPath(import.meta.url)) {\n'
        + '    const args = process.argv.slice(2);\n    if (args[0] !== \'--generate\') process.exit(2);\n}\n';
    it('fixture: inside the guard, inherited → nothing; read as the file itself → the flag', () => {
        expect([...contextFlagsIn(maskComments(SRC), { inherited: true }).long.keys()]).toEqual([]);
        expect([...contextFlagsIn(maskComments(SRC)).long.keys()]).toEqual(['generate']);
    });
    it('MUTANT on real files: repoPython.js reads --generate itself; check-cloudberry-embed.mjs does not inherit it', () => {
        expect(readsOf('repoPython.js')).toContain('generate');
        const abs = join(DIR, 'check-cloudberry-embed.mjs');
        expect(inheritedFlagsIn(readFileSync(abs, 'utf8'), { file: abs }).map((f) => f.name)).not.toContain('generate');
    });
});

describe('positionals, derived', () => {
    it.each([
        ['index', 'const f = process.argv[2];\n'],
        ['value', 'const argv = process.argv.slice(2);\nfor (let i = 0; i < argv.length; i += 1) { const v = argv[i + 1]; }\n'],
        ['pick', 'const file = process.argv.slice(2).find((a) => !a.startsWith(\'--\'));\n'],
        ['pick', 'const out = process.argv.find((a) => a.endsWith(\'.png\'));\n'],
        ['count', 'const args = process.argv.slice(2);\nif (args.length < 2) usage();\n'],
        ['destructure', 'const [cmd, ...rest] = process.argv.slice(2);\n'],
    ])('%s', (form, src) => {
        expect(positionalReadsIn(src).map((p) => p.form)).toContain(form);
    });
    it('none: process.argv[0|1] and flag reads are not positionals', () => {
        expect(positionalReadsIn('if (process.argv[1] === x) main();\nconst J = process.argv.includes(\'--json\');\n'))
            .toEqual([]);
    });
    it('HANDED OFF: sphere-step.js reads none itself, but hands argv to cliFlags.parseFlags, which does', () => {
        const abs = join(DIR, 'sphere-step.js');
        const text = readFileSync(abs, 'utf8');
        expect(positionalReadsIn(text)).toEqual([]);
        expect(positionalHandoffsIn(text, { file: abs })).toEqual([{ name: 'parseFlags', from: 'cliFlags.js' }]);
        expect(readsPositionalsIn(text, { file: abs })).toBe(true);
        /* the defect the node re-bank found: `sphere-step.js plan --items Right arrow=1 …` refused as positionals.
         * ⛓ sphere-step is a cliRun driver, so at run time its OWN parser refuses (exit 1, `usage`; see
         * "the cliRun drivers" below) and argvStrict's verdict is asserted here directly. */
        const known = knownFlagsOf(abs, text);
        expect(unknownArgsOf(['plan', '--items', 'Right arrow=1', '--zzz'], known, { positionals: true }))
            .toEqual(['--zzz']);
        const r = spawnSync(process.execPath, [abs, 'plan', '--zzz'], { encoding: 'utf8' });
        expect(r.status).toBe(1);
        expect(r.stderr).toMatch(/ERROR \(usage\): unknown flag: --zzz/);
    });
    it('MUTANT: an exported parser whose destructured last parameter hid its body is still a collection', () => {
        const src = "export function parse(argv, { sub = false } = {}) {\n"
            + "    for (let i = 0; i < argv.length; i++) { if (argv[i] === '--x') { const v = argv[++i]; } }\n}\n";
        expect(positionalReadsIn(src).map((p) => p.form)).toContain('value');
    });
    /** Defect (8), found by the trial merge: verify-hand-rules.mjs (lab slice F7) declares its
     *  collection as a DEFAULT PARAMETER whose default is a call; the parameter list stopped at
     *  `slice(2`'s paren, and its fixture path was refused. */
    it.each([
        ['a call', 'function main(argv = process.argv.slice(2)) {\n'],
        ['bare', 'function main(argv = process.argv) {\n'],
        ['an arrow, a call', 'const main = (argv = process.argv.slice(2)) => {\n'],
    ])('a default-parameter collection (%s) is a collection: its pick is a positional', (_, head) => {
        const src = `${head}    const paths = argv.filter((a) => !a.startsWith('--'));\n    return paths;\n}\n`;
        expect(positionalReadsIn(src).map((p) => p.form)).toContain('pick');
        expect(readsPositionalsIn(src, {})).toBe(true);
        expect(ctxOf(`${head}    const i = argv.indexOf('--out');\n}\n`)).toEqual(['--out']);
    });

    it('a file that reads none refuses a positional; one that reads one does not', () => {
        expect(unknownArgsOf(['foo'], ['json'])).toEqual(['foo']);
        expect(unknownArgsOf(['foo'], ['json'], { positionals: true })).toEqual([]);
        expect(unknownArgsOf(['-o', '-x', '--json', '--jsno'], ['json', '-o'])).toEqual(['-x', '--jsno']);
    });
});

describe('unclassified reads — each kind', () => {
    it.each([
        ['dynamic', 'const want = (n) => process.argv.find((a) => a.startsWith(`--${n}=`));\nconst a = want(\'a\');\nconst x = want(name);\n'],
        ['stripped', 'for (const a of process.argv.slice(2)) opts[a.slice(2)] = true;\n'],
        ['handoff', 'spawnSync(process.execPath, [join(HERE, \'other.mjs\'), ...process.argv.slice(2)]);\n'],
        ['handoff', 'const rest = process.argv.slice(i + 1);\n'],
    ])('%s', (why, src) => {
        expect(unclassifiedArgvReadsIn(src).map((r) => r.why)).toContain(why);
    });
    it('classified: a forward to itself, a guarded strip, a literal list', () => {
        expect(unclassifiedArgvReadsIn('spawnSync(node, [SELF, ...process.argv.slice(2), \'--x\']);\n')).toEqual([]);
        expect(unclassifiedArgvReadsIn('const F = new Set([\'--a\']);\nfor (const a of process.argv) '
            + 'if (F.has(a)) { o[a.slice(2)] = 1; }\n')).toEqual([]);
        expect(unclassifiedArgvReadsIn('const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`));\n'
            + 'const v = [\'tape\', \'file\'].filter((k) => arg(k));\n')).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * THE REAL THING
 * ══════════════════════════════════════════════════════════════════════ */

describe('a real instrument refuses an unknown flag before it does anything', () => {
    /** ⛓ report-content-gaps.mjs: node only, reads nothing at module scope beyond its imports. */
    const SCRIPT = join(DIR, 'report-content-gaps.mjs');

    it('`--hots=x` → exit 2, named, empty stdout, no file written in its cwd', () => {
        const cwd = mkdtempSync(join(tmpdir(), 'argv-refusal-'));
        try {
            const r = spawnSync(process.execPath, [SCRIPT, '--hots=x'], { cwd, encoding: 'utf8' });
            expect(r.status).toBe(2);
            expect(r.stdout).toBe('');
            expect(r.stderr).toMatch(/REFUSED — it does not read `--hots=x`/);
            expect(r.stderr).toMatch(/known: .*--substrate/);
            expect(readdirSync(cwd)).toEqual([]);
        } finally { rmSync(cwd, { recursive: true, force: true }); }
    });

    it('`--help` still prints and exits 0 (help comes first), and a known flag is not refused', () => {
        expect(spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' }).status).toBe(0);
        const r = spawnSync(process.execPath, [SCRIPT, '--json', '--substrate=__none__'], { encoding: 'utf8' });
        expect(r.stderr).not.toMatch(/REFUSED/);
    });

    it('an @argv-open instrument is never refused by the shared check', () => {
        const e = ENTRIES.find((x) => x.open);
        expect(existsSync(e.abs)).toBe(true);
        expect(argvOpenIn(e.text).reason.length).toBeGreaterThan(10);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * THE cliRun DRIVERS — help only; their own parser refuses
 * ══════════════════════════════════════════════════════════════════════ */

/**
 * ⛓ The seven `runCli` pipeline drivers already refused an unknown flag before
 * this slice, through cliRun/cliFlags: exit 1, outcome `usage`, and the
 * `--json-status` file their callers read. argvHelp's generic refusal (exit 2,
 * which cliRun reserves for `oracle_mismatch`, and no status) must not run
 * first, so they call `if (wantsHelp()) argvHelp(import.meta.url);`. They
 * still refuse a flag they do not read, exactly as main did, so this is not
 * an exemption: they are not `@argv-open`, and the census above still holds
 * every caller to the flags they read.
 *
 * Pinned from both ends: the guarded call ⇔ a file that is a cliRun driver
 * (`runCli('<tool>', import.meta.url, …)` and `parseOrUsage(`).
 */
const GUARDED_HELP_RE = /\bif\s*\(\s*wantsHelp\(\s*\)\s*\)\s*argvHelp\(\s*import\.meta\.url\s*\)/;
const isGuarded = (text) => GUARDED_HELP_RE.test(maskComments(text));
const isCliRunDriver = (text) => {
    const code = maskComments(text);
    return /\brunCli\(\s*(['"`])[^'"`]+\1\s*,\s*import\.meta\.url\b/.test(code) && /\bparseOrUsage\(/.test(code);
};
/** The files where the two disagree — the pin's whole verdict. */
const guardMismatches = (entries) => entries
    .filter((e) => isGuarded(e.text) !== isCliRunDriver(e.text)).map((e) => e.rel);

const CLI_RUN_DRIVERS = [
    'dump-grid-growth.js', 'dump-shuffled-spiral.js', 'dump-sphere-growth.js', 'list-substrates.js',
    'sphere-step.js', 'spiral-step.js', 'topdown-step.js',
];
const BARE_CALL = 'argvHelp(import.meta.url);';
const GUARDED_CALL = 'if (wantsHelp()) argvHelp(import.meta.url);';

describe('the cliRun drivers call argvHelp for help only; their own parser refuses', () => {
    it('the guarded call ⇔ a cliRun driver, in every instrument', () => {
        expect(guardMismatches(ENTRIES)).toEqual([]);
    });

    it('…and that set is exactly the seven drivers', () => {
        expect(ENTRIES.filter((e) => isGuarded(e.text)).map((e) => e.name).sort()).toEqual(CLI_RUN_DRIVERS);
        expect(ENTRIES.filter((e) => isCliRunDriver(e.text)).map((e) => e.name).sort()).toEqual(CLI_RUN_DRIVERS);
    });

    it('MUTANT: a driver with the guard removed is red, by name', () => {
        const e = ENTRIES.find((x) => x.name === 'dump-grid-growth.js');
        expect(e.text).toContain(GUARDED_CALL);
        const mutant = { ...e, text: e.text.replace(GUARDED_CALL, BARE_CALL) };
        expect(guardMismatches([mutant])).toEqual([e.rel]);
    });

    it('MUTANT: an ordinary instrument given the guard is red, by name', () => {
        const e = ENTRIES.find((x) => x.name === 'report-content-gaps.mjs');
        expect(e.text).toMatch(/^argvHelp\(import\.meta\.url\);$/m);
        const mutant = { ...e, text: e.text.replace(/^argvHelp\(import\.meta\.url\);$/m, GUARDED_CALL) };
        expect(guardMismatches([mutant])).toEqual([e.rel]);
    });

    /** cliContract.test.js covers one of them (dump-grid-growth); this covers all seven. */
    it.each(CLI_RUN_DRIVERS)('%s: `--nope` → exit 1, `usage`, a status naming it, nothing on stdout', (name) => {
        const cwd = mkdtempSync(join(tmpdir(), 'argv-clirun-'));
        try {
            const status = join(cwd, 'status.json');
            const r = spawnSync(process.execPath, [join(DIR, name), '--nope', '--json-status', status],
                { cwd, encoding: 'utf8' });
            expect(r.status, r.stderr.slice(-400)).toBe(1);
            expect(r.stdout).toBe('');
            expect(r.stderr).not.toMatch(/REFUSED/);
            const s = JSON.parse(readFileSync(status, 'utf8'));
            expect(s.outcome).toBe('usage');
            expect(s.error.message).toMatch(/--nope/);
        } finally { rmSync(cwd, { recursive: true, force: true }); }
    }, 60_000);

    it.each(CLI_RUN_DRIVERS)('%s: `--help` and `--help --nope` print the same help and exit 0', (name) => {
        const help = spawnSync(process.execPath, [join(DIR, name), '--help'], { encoding: 'utf8' });
        expect(help.status).toBe(0);
        expect(help.stdout.startsWith(`${name} — `)).toBe(true);
        const both = spawnSync(process.execPath, [join(DIR, name), '--help', '--nope'], { encoding: 'utf8' });
        expect(both.status).toBe(0);
        expect(both.stdout).toBe(help.stdout);
    }, 60_000);
});

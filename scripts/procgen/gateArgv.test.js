/**
 * gateArgv — **A GATE READS ITS `--name=` FLAGS WITH `./reference/lib.mjs`'s
 * `arg`, AND `ci-gates.mjs` REFUSES A FLAG IT DOES NOT READ** (HOST-CLEANUP-1,
 * ⚖ the maintainer 2026-12-10: "Finish the --host cleanup").
 *
 * ⛓ No list of gates and no list of flags here. The gates are every
 * `check-*.mjs` (`gateRoster.isGateFile`); the one exemption is a gate's own
 * `@own-argv <reason>` docblock line (`argvStrict.ownArgvIn`). The flags
 * `ci-gates.mjs` knows are derived from its source (`argvStrict.knownFlagsOf`),
 * and the flags its callers pass are read out of the workflows and scripts that
 * call it.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    declaresLocalArg, knownFlagsOf, localValueReadersIn, ownArgvIn, refuseUnknownFlags, unknownArgsOf,
} from './argvStrict.js';
import { docblockOf, documentedFlagsIn, headerOf } from './argvScan.js';
import { isGateFile, REPO, SCRIPT_DIR } from './gateRoster.js';

const DIR = join(REPO, SCRIPT_DIR);
const GATES = readdirSync(DIR).filter(isGateFile).sort()
    .map((file) => ({ file, text: readFileSync(join(DIR, file), 'utf8') }));
const CI_GATES = join(DIR, 'ci-gates.mjs');

describe('no gate carries its own copy of `arg`', () => {
    it('reads every gate', () => {
        expect(GATES.length).toBeGreaterThan(50);
    });

    it('no gate declares a local `arg` unless it declares `@own-argv <reason>`', () => {
        const local = GATES.filter((g) => declaresLocalArg(g.text) && !ownArgvIn(g.text, { file: g.file }))
            .map((g) => g.file);
        expect(local, 'import { arg } from \'./reference/lib.mjs\' instead of declaring a copy — or, if its '
            + 'answer must differ (null when absent, a space-separated value), say why with `@own-argv <reason>`')
            .toEqual([]);
    });

    it('no gate declares ANY helper that reads a `--${name}=` value off argv, unless `@own-argv`', () => {
        const readers = GATES.map((g) => ({ file: g.file, names: localValueReadersIn(g.text) }))
            .filter((r) => r.names.length
                && !ownArgvIn(GATES.find((g) => g.file === r.file).text, { file: r.file }))
            .map((r) => `${r.file}: ${r.names.join(', ')}`);
        expect(readers, 'a renamed copy is still a copy').toEqual([]);
    });

    it('every `@own-argv` gate really keeps a reader of its own (no stale exemption)', () => {
        const stale = GATES.filter((g) => ownArgvIn(g.text, { file: g.file })
            && !declaresLocalArg(g.text) && !localValueReadersIn(g.text).length).map((g) => g.file);
        expect(stale).toEqual([]);
    });
});

describe('the detectors', () => {
    const LIB_COPY = 'const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))\n'
        + '    ?? `--${name}=${fallback}`).slice(`--${name}=`.length);\n';

    it('find a top-level copy, a nested copy, a renamed copy and one over an argv alias', () => {
        expect(declaresLocalArg(LIB_COPY)).toBe(true);
        expect(localValueReadersIn(LIB_COPY)).toEqual(['arg']);
        expect(localValueReadersIn(`async function main() {\n    ${LIB_COPY}}\n`)).toEqual(['arg']);
        expect(localValueReadersIn(LIB_COPY.replace('const arg', 'const opt'))).toEqual(['opt']);
        expect(localValueReadersIn('const ARGV = process.argv.slice(2);\nconst val = (n) => {\n'
            + '    const hit = ARGV.find((a) => a.startsWith(`--${n}=`));\n    return hit ? hit.slice(n.length + 3) : null;\n};\n'))
            .toEqual(['val']);
    });

    it('are comment-blind, and do not count an import or a space-form reader', () => {
        const prose = `/**\n * ${LIB_COPY.split('\n').join('\n * ')}\n */\n// ${LIB_COPY.split('\n')[0]}\n`;
        expect(declaresLocalArg(prose)).toBe(false);
        expect(localValueReadersIn(prose)).toEqual([]);
        expect(declaresLocalArg('import { arg } from \'./reference/lib.mjs\';\n')).toBe(false);
        expect(localValueReadersIn('const argv = process.argv.slice(2);\n'
            + 'const spaced = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };\n'))
            .toEqual([]);
    });

    it('`@own-argv` needs a reason, and only one', () => {
        expect(ownArgvIn('/**\n * @own-argv absent must read as null\n */')).toEqual({ reason: 'absent must read as null' });
        expect(() => ownArgvIn('/**\n * @own-argv\n */', { file: 'x.mjs' })).toThrow(/x\.mjs has a malformed @own-argv/);
        expect(() => ownArgvIn('/**\n * @own-argv a\n * @own-argv b\n */', { file: 'x.mjs' }))
            .toThrow(/declares 2 @own-argv lines/);
    });
});

/* ── ci-gates.mjs ─────────────────────────────────────────────────────── */

const KNOWN = knownFlagsOf(CI_GATES);
const COMMENT_LINE_RE = /^[ \t]*(?:\/\*|\*|\/\/|#).*$/gm;
const FLAG_RE = /(?<![\w-])--([a-z][a-z0-9-]*)/g;

/**
 * Every flag a CALLER passes `ci-gates.mjs`, with where: the workflows' run
 * lines (a `\`-continued command joined), and the code lines of the scripts
 * that spawn or quote it — never a comment, never this file, never ci-gates
 * itself.
 */
function callerFlags() {
    const out = [];
    const wfDir = join(REPO, '.github/workflows');
    for (const f of readdirSync(wfDir).filter((x) => /\.ya?ml$/.test(x))) {
        const code = readFileSync(join(wfDir, f), 'utf8').replace(COMMENT_LINE_RE, '').replace(/\\\n/g, ' ');
        for (const line of code.split('\n')) {
            const at = line.indexOf('ci-gates.mjs');
            if (at < 0) continue;
            for (const m of line.slice(at).matchAll(FLAG_RE)) out.push({ flag: m[1], where: `.github/workflows/${f}` });
        }
    }
    const self = new Set(['gateArgv.test.js', 'ci-gates.mjs']);
    for (const f of readdirSync(DIR).filter((x) => /\.(m?js)$/.test(x) && !self.has(x))) {
        const code = readFileSync(join(DIR, f), 'utf8').replace(COMMENT_LINE_RE, '');
        for (let at = code.indexOf('ci-gates.mjs'); at >= 0; at = code.indexOf('ci-gates.mjs', at + 1)) {
            const tail = code.slice(at, at + 300);
            /* ⛓ the command ends at `]`, `;`, or a `)` that is not `join(…ci-gates.mjs'), '--x'`'s
             *  — so prose like `(ci-gates.mjs --write-costs), or … --key=` stops at its `)`. */
            const end = tail.search(/[\];]|\)(?!\s*,\s*['"`]--)/);
            for (const m of tail.slice(0, end < 0 ? undefined : end).matchAll(FLAG_RE)) {
                out.push({ flag: m[1], where: `${SCRIPT_DIR}/${f}` });
            }
        }
    }
    return out;
}

describe('`ci-gates.mjs` knows every flag its callers pass', () => {
    const callers = callerFlags();

    it('finds callers in the workflows AND in the scripts', () => {
        expect(callers.some((c) => c.where.startsWith('.github/'))).toBe(true);
        expect(callers.some((c) => c.where.startsWith(SCRIPT_DIR))).toBe(true);
    });

    it.each([...new Set(callers.map((c) => c.flag))].sort().map((f) => [f]))('--%s', (flag) => {
        expect(KNOWN, `passed by ${callers.filter((c) => c.flag === flag).map((c) => c.where).join(', ')}, `
            + 'but ci-gates.mjs reads no such flag, so it would now REFUSE that caller').toContain(flag);
    });

    it('…and every flag its own Run: block documents', () => {
        const doc = docblockOf(headerOf(readFileSync(CI_GATES, 'utf8')));
        const documented = documentedFlagsIn(doc ? doc.text : '');
        expect(documented.length).toBeGreaterThan(0);
        expect(documented.filter((f) => !KNOWN.includes(f))).toEqual([]);
    });
});

describe('the refusal', () => {
    it('names an unknown flag, a positional and a single-dash switch; passes known ones, `=` or bare', () => {
        expect(unknownArgsOf(['--set=browser', '--json', '--list', 'browser', '-v', '--host='], ['host', 'json', 'set']))
            .toEqual(['--list', 'browser', '-v']);
    });

    it('acts only for the entry point, and then exits 2 naming the offender', () => {
        const url = new URL(`file://${CI_GATES}`).href;
        const calls = [];
        const io = { exit: (c) => calls.push(['exit', c]), write: (s) => calls.push(['write', s]) };
        refuseUnknownFlags(url, { argv: ['node', join(DIR, 'other.mjs'), '--list'], ...io });
        expect(calls).toEqual([]);
        refuseUnknownFlags(url, { argv: ['node', CI_GATES, '--plan'], ...io });
        expect(calls).toEqual([]);
        refuseUnknownFlags(url, { argv: ['node', CI_GATES, '--plan', '--list'], ...io });
        expect(calls.map((c) => c[0])).toEqual(['write', 'exit']);
        expect(calls[0][1]).toMatch(/REFUSED — it does not read `--list`/);
        expect(calls[1][1]).toBe(2);
    });

    /**
     * ⛓ The real file, spawned. `--plan` keeps this safe even if the refusal
     * broke: the plan path prints a matrix and takes no lock.
     */
    it('`ci-gates.mjs --plan --list` exits 2 before printing a plan', () => {
        const r = spawnSync(process.execPath, [CI_GATES, '--plan', '--list'], { cwd: REPO, encoding: 'utf8' });
        expect(r.status).toBe(2);
        expect(r.stdout).toBe('');
        expect(r.stderr).toMatch(/ci-gates\.mjs: REFUSED — it does not read `--list`/);
        expect(r.stderr).toMatch(/known: .*--set\b/);
    });
});

/**
 * gateHostFlag — **EVERY BROWSER GATE CAN BE POINTED AT ANOTHER SERVER BY THE
 * ROSTER** (HOSTFLAG-1, ⚖ the maintainer 2026-12-10: "Test plumbing (--host)").
 *
 * `standing-values --write --host=` and CI's `ci-gates.mjs --host=` reach a
 * gate only through `argvFor`, and `argvFor` adds `--host=` only to a gate
 * whose `flags` say it reads one (`gateRoster.readsFlag`: `arg('host', …)` on
 * a CODE line). Until this slice 23 browser gates read no flag the roster
 * could see, so a worktree could not re-measure them without taking over
 * :8000 (REDS-1, 2026-12-07, skipped its re-bank for exactly that reason), and
 * 5 more were counted only because a COMMENT spelled `arg('host')`.
 *
 * ⛓ The rows below are read out of `gateRoster()`. There is no list of gates
 * here: the one exemption is a gate's own `@own-server <reason>` docblock
 * line (`gateRoster.ownServerIn`), the way `@ci-box` is declared.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { codeLinesOf, gateRoster, LOCAL_HOST, ownServerIn, readsFlag, REPO } from './gateRoster.js';

const ROSTER = gateRoster();
const BROWSER = ROSTER.filter((g) => g.browser);
const codeOf = (g) => codeLinesOf(readFileSync(join(REPO, g.path), 'utf8'));

/**
 * The text of every `arg('<name>', <default>)` call's DEFAULT on code lines —
 * a balanced scan, because a default is often a template literal whose
 * `${…}` holds parentheses of its own.
 */
function defaultsOf(code, name) {
    const out = [];
    const re = new RegExp(`\\barg\\(\\s*'${name}'\\s*,`, 'g');
    for (let m = re.exec(code); m; m = re.exec(code)) {
        let i = m.index + m[0].length;
        let depth = 0;
        const start = i;
        const stack = [];
        for (; i < code.length; i += 1) {
            const c = code[i];
            const top = stack[stack.length - 1];
            if (top === "'" || top === '"') {
                if (c === '\\') i += 1;
                else if (c === top) stack.pop();
                continue;
            }
            if (top === '`') {
                if (c === '\\') i += 1;
                else if (c === '`') stack.pop();
                else if (c === '$' && code[i + 1] === '{') { stack.push('${'); i += 1; }
                continue;
            }
            if (c === "'" || c === '"' || c === '`') { stack.push(c); continue; }
            if (c === '{' ) { stack.push('{'); continue; }
            if (c === '}') { stack.pop(); continue; }
            if (c === '(') depth += 1;
            else if (c === ')') {
                if (depth === 0) break;
                depth -= 1;
            }
        }
        out.push(code.slice(start, i).trim());
    }
    return out;
}

/**
 * EVALUATE a default the way a bare `node check-….mjs` would see it: no
 * environment, no argv, `LOCAL_HOST` in scope. Any OTHER identifier is a stub:
 * calling it returns `undefined` (a missing `--port`), using it as a value
 * throws, so a default that leans on a gate-local constant is reported, not
 * guessed at.
 */
function evaluateDefault(expr) {
    const stub = (id) => new Proxy(() => undefined, {
        get: (_t, p) => {
            if (p === Symbol.toPrimitive || p === 'toString' || p === 'valueOf') {
                return () => { throw new Error(`the default reads \`${id}\`, a value this pin cannot see`); };
            }
            return undefined;
        },
    });
    const known = { LOCAL_HOST, process: { env: {}, argv: [] }, Number, String };
    const scope = new Proxy({}, {
        has: (_t, k) => k !== 'expr',
        get: (_t, k) => (k === Symbol.unscopables ? undefined : (k in known ? known[k] : stub(String(k)))),
    });
    // eslint-disable-next-line no-new-func
    return new Function('scope', `with (scope) { return (${expr}); }`)(scope);
}

describe('every browser gate reads `--host=` or `--root=` the roster\'s way', () => {
    it('…or declares `@own-server <reason>` itself', () => {
        const blind = BROWSER.filter((g) => !g.flags.includes('host') && !g.flags.includes('root')
            && !g.ownServer).map((g) => g.file);
        expect(blind, 'these browser gates read no `arg(\'host\', …)`/`arg(\'root\', …)` on a code '
            + 'line, so `argvFor` cannot point them at a worktree\'s server — read it with '
            + '`arg` from `./reference/lib.mjs`, or declare `@own-server <reason>`').toEqual([]);
    });

    it('…and none of them parses `--host=` by hand beside (or instead of) `arg`', () => {
        const hand = BROWSER.filter((g) => /startsWith\(\s*['"`]--host=/.test(codeOf(g)))
            .map((g) => g.file);
        expect(hand, 'a hand-parsed `--host=` is invisible to the roster').toEqual([]);
    });

    it('an `@own-server` gate reads no host (the exemption is not a second spelling)', () => {
        const both = BROWSER.filter((g) => g.ownServer && (g.flags.includes('host')
            || g.flags.includes('root'))).map((g) => g.file);
        expect(both).toEqual([]);
    });
});

describe('the DEFAULT is the long-running dev server', () => {
    /**
     * ⛓ A gate whose default is EMPTY (`arg('host', '')` — it brings its own
     * server or derives one later) or `null` is not a pinned default; every
     * other default must evaluate, with no env and no argv, to `LOCAL_HOST`
     * (`--root=` to `LOCAL_HOST/frontend`).
     */
    const rows = BROWSER.flatMap((g) => ['host', 'root'].flatMap((name) => defaultsOf(codeOf(g), name)
        .map((expr) => ({ file: g.file, name, expr }))));

    it('finds a default for every gate that reads a flag', () => {
        const readers = BROWSER.filter((g) => g.flags.includes('host') || g.flags.includes('root'));
        const seen = new Set(rows.map((r) => r.file));
        expect(readers.filter((g) => !seen.has(g.file)).map((g) => g.file)).toEqual([]);
    });

    it.each(rows.map((r) => [`${r.file} --${r.name}=`, r]))('%s', (_label, { name, expr }) => {
        const v = evaluateDefault(expr);
        if (v === '' || v === null || v === undefined) return;
        expect(String(v).replace(/\/+$/, '')).toBe(name === 'root' ? `${LOCAL_HOST}/frontend` : LOCAL_HOST);
    });
});

describe('the detector reads CODE, not prose', () => {
    it('`arg(\'host\')` in a docblock or a line comment is not a read', () => {
        const prose = [
            '/**',
            " * @ci-box it reads `--host=` by hand rather than via `arg('host')`.",
            ' */',
            "// arg('host', 'http://localhost:8000')",
            "const HOST = (process.argv.find((a) => a.startsWith('--host=')) ?? '').slice(7);",
        ].join('\n');
        expect(readsFlag(prose, 'host')).toBe(false);
        expect(readsFlag(`${prose}\nconst H = arg('host', 'http://localhost:8000');`, 'host')).toBe(true);
    });

    it('the default evaluator resolves the spellings the gates use', () => {
        expect(evaluateDefault("'http://localhost:8000'")).toBe(LOCAL_HOST);
        expect(evaluateDefault('LOCAL_HOST')).toBe(LOCAL_HOST);
        expect(evaluateDefault("`http://localhost:${process.env.SEEDLING_PORT || '8000'}`")).toBe(LOCAL_HOST);
        expect(evaluateDefault("`http://localhost:${Number(opt('--port') ?? process.env.TEST_PORT ?? 8000)}`"))
            .toBe(LOCAL_HOST);
        expect(evaluateDefault("process.env.PROCGEN_UI_HOST ?? 'http://localhost:8000'")).toBe(LOCAL_HOST);
        expect(() => evaluateDefault('`http://localhost:${PORT}`')).toThrow(/PORT/);
        expect(defaultsOf("const H = arg('host', `http://x:${f(1) ?? 2}`).replace(/a/, '');", 'host'))
            .toEqual(['`http://x:${f(1) ?? 2}`']);
    });
});

describe('`@own-server` is a declaration with a reason', () => {
    it('reads the reason', () => {
        expect(ownServerIn(' * @own-server it starts serveRepoRoot() itself\n'))
            .toEqual({ reason: 'it starts serveRepoRoot() itself' });
        expect(ownServerIn(' * nothing here\n')).toBe(null);
    });

    it('⛔ refuses an empty reason, by file', () => {
        expect(() => ownServerIn(' * @own-server\n', { file: 'check-x.mjs' }))
            .toThrow(/check-x\.mjs has a malformed @own-server line/);
        expect(() => ownServerIn(' * @own-server    \n', { file: 'check-x.mjs' }))
            .toThrow(/malformed @own-server/);
    });

    it('⛔ refuses two', () => {
        expect(() => ownServerIn(' * @own-server a\n * @own-server b\n', { file: 'check-x.mjs' }))
            .toThrow(/2 @own-server lines/);
    });
});

/**
 * workflowVariableCallers — **A WORKFLOW THAT RUNS A SCRIPT NAMED BY A VARIABLE
 * PASSES IT NO FLAG IT MIGHT REFUSE** (slice seedling-probe-host-arg).
 *
 * ⛔ WHY. `argvRefusal.test.js` checks the workflows' calls by the script's
 * literal name. `seedling-probe.yml` ran `node "scripts/procgen/$PROBE"
 * --host=…`, which names no script, so the census never saw that most probes
 * refuse that flag. This file takes the calls that one cannot:
 *
 *   (a) the variable is set to a literal in the same `run:` block: the script is
 *       known, and every flag on the call must be one it reads (`knownFlagsOf`);
 *   (b) anything else — no such literal, two assignments, a script that is not
 *       on disk or not JavaScript: the script is unknown, so the call may carry
 *       no fixed `--flag` at all. Pass a derived list in a variable instead
 *       (`seedlingProbeBatteries.js --job-args`).
 *
 * Bound: calls through `node`/`python`/`bash`/`sh`, and long flags (`--x`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { knownFlagsOf } from './argvStrict.js';
import { REPO } from './gateRoster.js';

const blank = (s) => s.replace(/[^\n]/g, ' ');

/** Every `run:` script in a workflow's text: `{ code, line }`, offsets kept (comment lines and `\`-newlines blanked). */
function runBlocks(yaml) {
    const lines = yaml.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i += 1) {
        const m = /^(\s*)(-\s+)?run:\s*(.*)$/.exec(lines[i]);
        if (!m) continue;
        if (!/^[|>][-+0-9]*\s*(?:#.*)?$/.test(m[3])) { out.push({ code: m[3], line: i + 1 }); continue; }
        const indent = m[1].length + (m[2]?.length ?? 0);
        let j = i + 1;
        while (j < lines.length && (!lines[j].trim() || /^\s*/.exec(lines[j])[0].length > indent)) j += 1;
        const code = lines.slice(i + 1, j).map((l) => (/^\s*#/.test(l) ? blank(l) : l)).join('\n');
        out.push({ code, line: i + 2 });
        i = j - 1;
    }
    return out;
}

/** The end of the shell command that `from` is inside: `;`, `|`, `&`, a bare newline or the `)` that closes it, outside quotes and `$(…)`. */
function commandEnd(code, from) {
    const stack = [];
    for (let i = from; i < code.length; i += 1) {
        const c = code[i];
        const top = stack[stack.length - 1];
        if (c === '\\') { i += 1; continue; }
        if (top === "'") { if (c === "'") stack.pop(); continue; }
        if (c === '"') { if (top === '"') stack.pop(); else stack.push('"'); continue; }
        if (c === '$' && (code[i + 1] === '(' || code[i + 1] === '{')) { stack.push(code[i + 1] === '(' ? ')' : '}'); i += 1; continue; }
        if (top && c === top) { stack.pop(); continue; }
        if (top === '"') continue;
        if (c === "'") { stack.push("'"); continue; }
        if (!stack.length && (/[;|\n)]/.test(c) || (c === '&' && code[i - 1] !== '>'))) return i;
    }
    return code.length;
}

/** The value of `$name` at `at`: the block's ONE assignment, a literal, made before the call; else null. */
function literalValue(code, name, at) {
    const sets = [...code.matchAll(new RegExp(`(?<![\\w$\\{-])(?:${name}\\+?=|for\\s+${name}\\s+in\\b|read\\b[^\\n;|]*\\s${name}\\b)`, 'g'))];
    if (sets.length !== 1 || sets[0].index > at || !sets[0][0].endsWith(`${name}=`)) return null;
    const v = /^(?:"([^"$`\\\n]*)"|'([^'\n]*)'|([\w./-]+))(?=\s|;|$)/.exec(code.slice(sets[0].index + sets[0][0].length));
    return v ? v[1] ?? v[2] ?? v[3] : null;
}

/** Every call of a script whose path holds a variable: `{ at, script (null = unknown), flags }`. */
function variableCallers(yaml, { exists = (p) => existsSync(join(REPO, p)) } = {}) {
    const out = [];
    for (const { code: raw, line } of runBlocks(yaml)) {
        /* both replacements keep every offset, so a match's index is also its place in `raw` */
        const code = raw.replace(/\$\{\{[\s\S]*?\}\}/g, (m) => `$${'_'.repeat(m.length - 1)}`).replace(/\\\n/g, '  ');
        /* ⛓ a word is the script only if no inline-code or module switch (`-e`, `-p`, `-c`, `-m`) precedes it. */
        for (const m of code.matchAll(/(?<![\w./$-])(?:node|python3?|bash|sh)((?:\s+--?[\w-]+(?:=\S+)?)*)\s+("[^"\n]*"|[^\s"'|;&()]+)/g)) {
            const word = m[2].replace(/^"|"$/g, '');
            if (/\s-{1,2}(?:e|p|c|m|pe|eval|print)(?:\s|$)/.test(m[1]) || !word.includes('$') || /\s/.test(word)) continue;
            let known = true;
            const path = word.replace(/\$(?:\{(\w+)\}|(\w+))/g, (_, a, b) => {
                const v = literalValue(code, a ?? b, m.index);
                if (v === null) known = false;
                return v ?? '';
            });
            const script = known && !path.includes('$') && /\.m?js$/.test(path) && exists(path) ? path : null;
            const args = code.slice(m.index + m[0].length, commandEnd(code, m.index + m[0].length));
            /* `--args=--check` passes `--args`; the second is its value */
            const flags = [...args.matchAll(/(?<![\w=-])--([a-zA-Z][\w-]*)/g)].map((f) => f[1]);
            out.push({ line: line + raw.slice(0, m.index).split('\n').length - 1, word, script, flags });
        }
    }
    return out;
}

/** The flags a call may not carry: (a) what the script does not read; (b) every fixed flag when the script is unknown. */
function refusedFlags(call, known = (script) => knownFlagsOf(join(REPO, script))) {
    if (call.script === null) return call.flags;
    const reads = new Set(known(call.script));
    return call.flags.filter((f) => !reads.has(f));
}

const FILES = execFileSync('git', ['ls-files', '--', '.github'], { cwd: REPO, encoding: 'utf8' })
    .split('\n').filter((f) => /\.ya?ml$/.test(f));
const CALLS = FILES.flatMap((file) => variableCallers(readFileSync(join(REPO, file), 'utf8')).map((c) => ({ file, ...c })));
const PROBE_WF = '.github/workflows/seedling-probe.yml';
const problems = (calls) => calls.filter((c) => refusedFlags(c).length)
    .map((c) => `${c.file}:${c.line} ${c.word} (${c.script ?? 'unknown script'}): --${refusedFlags(c).join(' --')}`);

describe('every workflow that runs a script named by a variable', () => {
    it('passes it only flags the script reads, and no fixed flag when the script is unknown', () => {
        expect(problems(CALLS)).toEqual([]);
    });
    it('both kinds are really seen: a script resolved from its literal, and the probe job\'s unknown one', () => {
        expect(CALLS.some((c) => c.script !== null && c.flags.length > 0)).toBe(true);
        expect(CALLS.some((c) => c.file === PROBE_WF && c.word.includes('$PROBE') && c.script === null)).toBe(true);
    });
    it('every interpreter line that names a script through a variable is one the scan took', () => {
        /* A second, cruder reading: `scripts/…$` or `"$X"` right after node/python, anywhere in a workflow. */
        const crude = FILES.flatMap((file) => readFileSync(join(REPO, file), 'utf8').split('\n')
            .map((l, i) => ({ file, line: i + 1, l }))
            .filter(({ l }) => !/^\s*#/.test(l) && /\b(?:node|python3?)\s+"?(?:[\w./-]*\/)?\$[\w{]/.test(l))
            .map(({ line }) => `${file}:${line}`));
        expect(crude.length).toBeGreaterThan(0);
        expect(crude.filter((c) => !CALLS.some((k) => `${k.file}:${k.line}` === c))).toEqual([]);
    });
    it('the probe job asks for its own flags, then passes them', () => {
        const run = runBlocks(readFileSync(join(REPO, PROBE_WF), 'utf8')).find((b) => b.code.includes('"scripts/procgen/$PROBE"')).code;
        const ask = run.indexOf('JOB_ARGS=$(node scripts/procgen/seedlingProbeBatteries.js --job-args "$PROBE")');
        const call = run.indexOf('node "scripts/procgen/$PROBE" $JOB_ARGS $ARGS');
        expect(ask).toBeGreaterThanOrEqual(0);
        expect(call).toBeGreaterThan(ask);
        /* ⛓ a failed lookup must stop the step, so it runs before errexit is switched off */
        expect(run.indexOf('set +e')).toBeGreaterThan(ask);
    });
});

describe('the rule, on fixtures', () => {
    const wf = (...lines) => ['jobs:', '  x:', '    steps:', '      - name: s', '        run: |', ...lines.map((l) => `          ${l}`)].join('\n');
    const only = (yaml) => {
        const calls = variableCallers(yaml, { exists: (p) => p === 'scripts/a.mjs' });
        expect(calls).toHaveLength(1);
        return { ...calls[0], refused: refusedFlags(calls[0], () => ['host', 'out']) };
    };
    it('(b) a fixed flag to a script the file does not name', () => {
        expect(only(wf('node "scripts/procgen/$PROBE" --host=http://x $ARGS | tee l'))).toMatchObject({ script: null, refused: ['host'], line: 6 });
    });
    it('(b) no fixed flag: allowed', () => {
        expect(only(wf('node "scripts/procgen/$PROBE" $JOB_ARGS $ARGS | tee --append l')).refused).toEqual([]);
    });
    it('(a) a literal in the same block: its flags are checked against the script', () => {
        expect(only(wf('P=scripts/a.mjs', 'node "$P" --host=x \\', '  ${O:+--out="$O"}'))).toMatchObject({ script: 'scripts/a.mjs', flags: ['host', 'out'], refused: [] });
        expect(only(wf('S=scripts', 'node $S/a.mjs --host=x $([ -f c ] && echo "--nope=$C") > l')).refused).toEqual(['nope']);
    });
    it.each([
        ['never set', ['node "$P" --host=x']],
        ['set from a command', ['P=$(pick)', 'node "$P" --host=x']],
        ['set from a variable', ['P="$Q"', 'node "$P" --host=x']],
        ['set twice', ['P=scripts/a.mjs', 'P=scripts/b.mjs', 'node "$P" --host=x']],
        ['set after the call', ['node "$P" --host=x', 'P=scripts/a.mjs']],
        ['a loop variable', ['for P in scripts/a.mjs; do', '  node "$P" --host=x', 'done']],
        ['a script that is not there', ['P=scripts/gone.mjs', 'node "$P" --host=x']],
        ['a script that is not JavaScript', ['P=scripts/a.py', 'python "$P" --host=x']],
        ['an Actions expression', ['node "scripts/${{ matrix.probe }}" --host=x']],
    ])('a script it cannot resolve or find counts as (b), never as a pass: %s', (_, lines) => {
        expect(only(wf(...lines))).toMatchObject({ script: null, refused: ['host'] });
    });
});

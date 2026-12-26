/**
 * The personal-info hooks, driven by real git operations in scratch repositories.
 *
 * ⛔ The guard is a STUB that looks for a harmless marker word, put in by a path override:
 * the real one lives outside every repository, with the strings it searches for, and is
 * only ever run by hand.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GUARD_ENV, GUARD_SCRIPT_ENV, MODES } from './personalInfoGuard.js';
import { HEADER, markdownMarkers } from '../procgen/reference/lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const HIT = 'a line with MARKERWORD in it';
const REFUSED = '⛔ personal-info guard (pre-commit): COMMIT REFUSED';

/** The guard's interface: added lines holding the marker as file:line:text, exit 1; the cleaner's: --paths. */
const STUB_GUARD = `#!/usr/bin/env bash
[ "$2" = --added ] || exit 2
if [ "$3" = --cached ]; then r=(--cached); else r=("\${3%%..*}" "\${3#*..}"); fi
hits=$(git -C "$1" -c core.quotePath=false diff "\${r[@]}" -U0 -M --src-prefix=a/ --dst-prefix=b/ | perl -ne '
  if (/^\\+\\+\\+ b\\/(.*)/) { $f = $1 } elsif (/^@@ -\\S+ \\+(\\d+)/) { $n = $1 }
  elsif (s/^\\+//) { print "$f:$n:$_" if /MARKERWORD/; $n++ }')
[ -z "$hits" ] && exit 0
printf '%s\\n' "$hits"; exit 1
`;
const STUB_CLEANER = `#!/usr/bin/env bash
commit=
while [ $# -gt 0 ]; do case $1 in
  --repo) shift ;; --commit) commit=1 ;; --paths) ;; *) files+=("$1") ;;
esac; shift; done
sed -i s/MARKERWORD/cleaned/ -- "\${files[@]}" || exit 2
[ -z "$commit" ] || git commit -q -m cleaned -- "\${files[@]}"
`;

let ROOT;
let GUARD;
let ENV;
let REPO;
let n = 0;

function git(args, { env = {}, cwd = REPO } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...ENV, ...env } });
  return { exit: r.status, out: `${r.stdout}${r.stderr}` };
}
function ok(args, opts) {
  const r = git(args, opts);
  expect(r.exit, `git ${args.join(' ')}\n${r.out}`).toBe(0);
  return r.out;
}
const write = (file, ...lines) => {
  mkdirSync(dirname(join(REPO, file)), { recursive: true });
  writeFileSync(join(REPO, file), `${lines.join('\n')}\n`);
};
/** Commit `lines` as `file`, past every hook. */
function plant(file, ...lines) {
  write(file, ...lines);
  ok(['add', '--', file]);
  ok(['commit', '-q', '--no-verify', '-m', `plant ${file}`]);
}
function commit(file, ...lines) {
  write(file, ...lines);
  ok(['add', '--', file]);
  return git(['commit', '-q', '-m', `edit ${file}`]);
}
function stub(name, body) {
  const p = join(ROOT, name);
  writeFileSync(p, body);
  chmodSync(p, 0o755);
  return p;
}

beforeAll(() => {
  ROOT = mkdtempSync(join(tmpdir(), 'g2-hook-'));
  GUARD = stub('check_personal_info.sh', STUB_GUARD);
  stub('clean_personal_info', STUB_CLEANER);
  const config = join(ROOT, 'gitconfig');
  writeFileSync(config, '[user]\nname = t\nemail = t@example.invalid\n[init]\ndefaultBranch = main\n'
    + `[core]\nhooksPath = ${HERE}\neditor = true\n`);
  ENV = { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1', GIT_EDITOR: 'true',
    XDG_CACHE_HOME: join(ROOT, 'cache'), [GUARD_SCRIPT_ENV]: GUARD, [GUARD_ENV]: '' };
});
beforeEach(() => {
  n += 1;
  REPO = join(ROOT, `repo${n}`);
  mkdirSync(REPO);
  ok(['init', '-q']);
  plant('f.txt', 'base');
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe('pre-commit', () => {
  it('all three hooks are executable, and a merge is the one that only warns', () => {
    for (const h of Object.keys(MODES)) expect(statSync(join(HERE, h)).mode & 0o111, h).not.toBe(0);
    expect(MODES).toEqual({ 'pre-commit': 'refuse', 'pre-merge-commit': 'warn', 'pre-push': 'refuse' });
  });

  it('refuses an added hit by file:line, without its text', () => {
    const r = commit('new.txt', 'clean', HIT);
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain(REFUSED);
    expect(r.out).toContain('new.txt:2\n');
    expect(r.out).toContain(`${GUARD_ENV}=warn git commit`);
    expect(r.out).not.toContain('MARKERWORD');
  });

  it('passes a clean commit silently, also in a file that already holds a hit', () => {
    plant('old.txt', HIT);
    expect(commit('old.txt', HIT, 'clean')).toEqual({ exit: 0, out: '' });
  });

  it('charges `git commit -a` and `git commit <path>` with what they really commit', () => {
    plant('g.txt', 'base');
    write('g.txt', HIT);
    write('f.txt', 'clean');
    expect(git(['commit', '-q', '-m', 'one path', '--', 'f.txt']).exit).toBe(0);
    expect(git(['commit', '-qam', 'all']).out).toContain('g.txt:1\n');
  });

  it('the printed fix works as pasted: in a linked worktree, from a subdirectory, with an awkward path', () => {
    const wt = join(ROOT, `wt ${n}`);
    ok(['worktree', 'add', '-q', '-b', 'side', wt]);
    mkdirSync(join(wt, 'sub dir'));
    writeFileSync(join(wt, 'sub dir', "it's é.txt"), `${HIT}\n`);
    const cwd = join(wt, 'sub dir');
    ok(['add', '.'], { cwd });
    const refused = git(['commit', '-q', '-m', 'x'], { cwd });
    expect(refused.exit).not.toBe(0);
    const fix = /^ {3}fix {7}(.*)$/m.exec(refused.out)[1];
    const ran = spawnSync('bash', ['-c', fix], { cwd: ROOT, encoding: 'utf8', env: ENV });
    expect(ran.status, `${fix}\n${ran.stderr}`).toBe(0);
    expect(git(['commit', '-q', '-m', 'x'], { cwd })).toEqual({ exit: 0, out: '' });
  });
});

describe('(a) lines that came in from the other side', () => {
  /** main and side both rewrite f.txt, and side brings hits: in f.txt, and in a file of its own. */
  function diverge() {
    ok(['switch', '-qc', 'side']);
    plant('incoming.txt', HIT);
    plant('f.txt', 'side', `${HIT} too`);
    ok(['switch', '-q', 'main']);
    plant('f.txt', 'main');
  }
  const resolve = (...lines) => { write('f.txt', ...lines); ok(['add', 'f.txt']); };
  const concluding = {
    'merge, git commit': [['merge', '-q', 'side'], ['commit', '-q', '-m', 'm']],
    'merge --continue': [['merge', '-q', 'side'], ['merge', '--continue']],
    'cherry-pick --continue': [['cherry-pick', 'side'], ['cherry-pick', '--continue']],
    'cherry-pick, git commit': [['cherry-pick', 'side'], ['commit', '-q', '-m', 'm']],
    'rebase, git commit': [['rebase', '-q', 'main', 'side'], ['commit', '-q', '-m', 'm']],
  };
  for (const [name, [start, conclude]] of Object.entries(concluding)) {
    it(`${name}: concluded; a hit typed while resolving still refuses`, () => {
      diverge();
      expect(git(start).exit).not.toBe(0);
      resolve('main', `${HIT} too`, `${HIT} typed here`);
      const r = git(conclude);
      expect(r.exit).not.toBe(0);
      expect(r.out).toContain(`${REFUSED}: personal info in lines this commit adds:\n     f.txt:3\n   fix`);
      resolve('main', `${HIT} too`);
      const done = git(conclude);
      expect(done.out).not.toContain('personal-info guard');
      expect(done.exit).toBe(0);
    });
  }

  it.each([['--continue', ['revert', '--continue']], ['git commit', ['commit', '-q', '-m', 'r']]])(
    'a conflicted revert that brings an old line back, %s: the same', (_, conclude) => {
      plant('f.txt', 'old', HIT);
      plant('f.txt', 'cleaned');
      plant('f.txt', 'later');
      expect(git(['revert', '--no-edit', 'HEAD~1']).exit).not.toBe(0);
      resolve('old', HIT, `${HIT} typed here`);
      expect(git(conclude).out).toContain('     f.txt:3\n   fix');
      resolve('old', HIT);
      expect(git(conclude).exit).toBe(0);
    });

  it('follows a file main renamed: the incoming line is still incoming', () => {
    const body = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    plant('old name.txt', ...body);
    ok(['switch', '-qc', 'side']);
    plant('old name.txt', ...body, HIT);
    plant('f.txt', 'side');
    ok(['switch', '-q', 'main']);
    ok(['mv', 'old name.txt', 'new name.txt']);
    ok(['commit', '-q', '-m', 'rename']);
    plant('f.txt', 'main');
    expect(git(['merge', '-q', 'side']).exit).not.toBe(0);
    resolve('both');
    expect(readFileSync(join(REPO, 'new name.txt'), 'utf8')).toContain(HIT);
    expect(git(['commit', '-q', '-m', 'm'])).toEqual({ exit: 0, out: '' });
  });
});

describe('(b) generated lines warn and never refuse', () => {
  it('a module stamped by its producer', () => {
    const r = commit('frontend/modules/procgenDocs/generated/docsIndex.js', HEADER, HIT);
    expect(r.exit).toBe(0);
    expect(r.out).toContain('generated: clean the source and regenerate');
    expect(r.out).toContain('docsIndex.js:2\n');
    expect(r.out).toContain('scripts/procgen/generate-procgen-reference.mjs');
  });

  it('a partly generated document: its region warns, its prose refuses', () => {
    const { begin, end } = markdownMarkers('a-table');
    expect(commit('docs/x.md', 'prose', begin, HIT, end).exit).toBe(0);
    const r = commit('docs/x.md', `${HIT} by hand`, begin, `${HIT} again`, end);
    expect(r.exit).not.toBe(0);
    expect(r.out).toMatch(/WARNING, not refused: personal info in GENERATED lines:\n {5}docs\/x\.md:3\n/);
    expect(r.out).toContain(`${REFUSED}: personal info in lines this commit adds:\n     docs/x.md:1\n   fix`);
  });
});

describe('(c) and (d) no guard, a broken guard, the override', () => {
  const staged = (env) => {
    write('new.txt', HIT);
    ok(['add', 'new.txt']);
    return git(['commit', '-q', '-m', 'x'], { env });
  };
  it('no guard on the machine: silent, even with the override set', () => {
    expect(staged({ [GUARD_SCRIPT_ENV]: join(ROOT, 'absent'), [GUARD_ENV]: 'warn' })).toEqual({ exit: 0, out: '' });
  });
  it('a usage error from the guard, or a crash, warns and does not refuse', () => {
    const r = staged({ [GUARD_SCRIPT_ENV]: stub('usage.sh', '#!/bin/sh\nexit 2\n') });
    expect(r.exit).toBe(0);
    expect(r.out).toContain('could not check this (exit 2): NOT CHECKED, not refused');
    ok(['reset', '-q', '--soft', 'HEAD~1']);
    const k = staged({ [GUARD_SCRIPT_ENV]: stub('killed.sh', '#!/bin/sh\nkill -9 $$\n') });
    expect(k).toMatchObject({ exit: 0, out: expect.stringContaining('SIGKILL') });
  });
  it(`${GUARD_ENV}=warn passes and says so`, () => {
    const r = staged({ [GUARD_ENV]: 'warn' });
    expect(r.exit).toBe(0);
    expect(r.out).toContain(`${GUARD_ENV}=warn USED`);
    expect(r.out).toContain('new.txt:1\n');
  });
  it(`${GUARD_ENV}=off passes and says so, and only that`, () => {
    const r = staged({ [GUARD_ENV]: 'off' });
    expect(r).toEqual({ exit: 0, out: expect.stringContaining(`${GUARD_ENV}=off USED`) });
    expect(r.out).not.toContain('new.txt');
  });
  it('an unknown value is named and does not switch the guard off', () => {
    const r = staged({ [GUARD_ENV]: 'no' });
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain(`${GUARD_ENV}=no is not refuse, warn or off`);
  });
});

describe('pre-merge-commit warns and pre-push refuses', () => {
  /** A bare origin holding main, and a clone's view of it. */
  function origin() {
    const bare = join(ROOT, `origin${n}.git`);
    ok(['init', '-q', '--bare', bare]);
    ok(['remote', 'add', 'origin', bare]);
    ok(['push', '-q', '--no-verify', '-u', 'origin', 'main']);
  }

  it('a merge bringing hits in warns; merging main into a slice does not', () => {
    origin();
    ok(['switch', '-qc', 'slice']);
    plant('slice.txt', HIT);
    ok(['switch', '-q', 'main']);
    plant('main.txt', `${HIT} on main`);
    ok(['push', '-q', '--no-verify']);
    const landing = git(['merge', '-q', '--no-ff', '-m', 'm', 'slice']);
    expect(landing.exit).toBe(0);
    expect(landing.out).toContain('(pre-merge-commit): WARNING, not refused');
    expect(landing.out).toContain('     slice.txt:1\n   fix');
    ok(['reset', '-q', '--hard', 'HEAD~1']);
    ok(['switch', '-q', 'slice']);
    expect(git(['merge', '-q', '-m', 'm', 'main'])).toEqual({ exit: 0, out: '' });
  });

  it('a first push to another remote is measured against origin\'s main', () => {
    plant('old.txt', HIT);
    origin();
    const other = join(ROOT, `other${n}.git`);
    ok(['init', '-q', '--bare', other]);
    plant('f.txt', 'clean');
    expect(git(['push', '-q', other, 'main'])).toEqual({ exit: 0, out: '' });
    ok(['remote', 'add', 'other', other]);
    expect(git(['push', '-q', 'other', 'main:again'])).toEqual({ exit: 0, out: '' });
  });

  it('a push is refused for the lines it adds, not for main\'s; the override and a deletion pass', () => {
    plant('old.txt', HIT);
    origin();
    ok(['switch', '-qc', 'slice']);
    plant('slice.txt', 'clean');
    expect(git(['push', '-q', 'origin', 'slice'])).toEqual({ exit: 0, out: '' });
    ok(['switch', '-q', 'main']);
    plant('main.txt', `${HIT} on main`);
    ok(['push', '-q', '--no-verify']);
    ok(['switch', '-q', 'slice']);
    ok(['merge', '-q', '-m', 'm', 'main']);
    expect(git(['push', '-q', 'origin', 'slice'])).toEqual({ exit: 0, out: '' });
    plant('slice.txt', HIT);
    const r = git(['push', '-q', 'origin', 'slice']);
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain('⛔ personal-info guard (pre-push): PUSH REFUSED');
    expect(r.out).toMatch(/lines this push adds \(against origin\/slice at [0-9a-f]{10}\):\n {5}slice\.txt:1\n {3}fix/);
    expect(r.out).toContain(`${GUARD_ENV}=warn git push`);
    expect(r.out).not.toContain('MARKERWORD');
    const over = git(['push', '-q', 'origin', 'slice'], { env: { [GUARD_ENV]: 'warn' } });
    expect(over.exit).toBe(0);
    expect(over.out).toContain('(pre-push): WARNING, not refused');
    expect(git(['push', '-q', 'origin', '--delete', 'slice']).out).not.toContain('personal-info guard');
  });

  /** The refusal's numbered steps, run as pasted, from a directory outside the repository. */
  function follow(out, cwd = ROOT) {
    const steps = [...out.matchAll(/^ {5}\d\. (.*)$/gm)].map((m) => m[1]);
    for (const step of steps) {
      const ran = spawnSync('bash', ['-c', step], { cwd, encoding: 'utf8', env: ENV });
      expect(ran.status, `${step}\n${ran.stderr}`).toBe(0);
    }
    return steps;
  }
  const onOrigin = (ref, file) => ok(['--git-dir', join(ROOT, `origin${n}.git`), 'show', `${ref}:${file}`]);

  it.each([
    ['a local branch', () => {}, 'branch slice', 3],
    ['a branch another work tree has checked out', () => ok(['worktree', 'add', '-q', join(ROOT, `side ${n}`), 'slice']), 'branch slice', 2],
    ['a commit no branch names', () => ok(['branch', '-qD', 'slice']), 'branch x', 3],
    ['a commit no branch names, and the name is taken', () => ok(['branch', '-qM', 'slice', 'x'])
      + ok(['branch', '-qf', 'x', 'main']), 'branch x', 3],
  ])('a pushed commit that is not checked out, %s: the printed steps clean and push it', (_, arrange, named, count) => {
    origin();
    ok(['switch', '-qc', 'slice']);
    plant('slice.txt', HIT);
    const sha = ok(['rev-parse', 'HEAD']).trim();
    ok(['switch', '-q', 'main']);
    arrange();
    const r = git(['push', '-q', 'origin', `${sha}:refs/heads/x`]);
    expect(r.exit).not.toBe(0);
    expect(r.out).toMatch(/\(against origin\/main, forked at [0-9a-f]{10}\)/);
    expect(r.out).toContain(`the pushed commit is not checked out here. Clean it on ${named}:`);
    expect(follow(r.out)).toHaveLength(count);
    expect(onOrigin('x', 'slice.txt')).toContain('cleaned');
  });

  /** A train of `members` ([name, line]), pushed from a detached HEAD, and an owner's clone. */
  function train(members) {
    origin();
    for (const [name, text] of members) {
      ok(['switch', '-qc', name, 'main']);
      plant(`${name}.txt`, text);
      ok(['push', '-q', '--no-verify', 'origin', name]);
    }
    ok(['switch', '-q', '--detach', 'main']);
    for (const [m] of members) ok(['merge', '-q', '--no-ff', '--no-verify', '-m', `train: ${m}`, m]);
    const owner = join(ROOT, `owner${n}`);
    ok(['clone', '-q', join(ROOT, `origin${n}.git`), owner]);
    return owner;
  }
  const push = (to, env) => git(['push', '-q', 'origin', `HEAD:refs/heads/${to}`], { env });
  const STOP = 'a train: STOP and send this text to the coordinator;';

  it.each([['the owner has no local branch', false], ['the owner\'s branch is behind', true]])(
    'a train of two, one with a hit: it stops, and names that one; %s', (_, exists) => {
      const owner = train([['one', 'clean'], ['two', HIT]]);
      if (exists) ok(['branch', '-q', 'two', 'origin/two~1'], { cwd: owner });
      const head = ok(['rev-parse', 'HEAD']);
      let r;
      for (const to of ['js-land/t', 'main']) {
        r = push(to);
        expect(r.exit).not.toBe(0);
        expect(r.out).toContain(`${STOP} the member's owner cleans two in their own tree, then the train is rebuilt\n`
          + '     (for the owner of two, in their own tree)\n     1. ');
        expect(r.out).not.toContain('owner of one');
        expect(r.out).toContain('override: not for a train or main; send this to the coordinator');
        expect(r.out).not.toContain(GUARD_ENV);
        expect(r.out.slice(r.out.indexOf(STOP), r.out.indexOf('by hand'))).not.toContain(REPO);
      }
      expect(follow(r.out, owner)).toHaveLength(3);
      expect(onOrigin('two', 'two.txt')).toContain('cleaned');
      expect(ok(['rev-parse', 'HEAD'])).toBe(head);
    });

  it('main, no train: it stops with nothing to run and no override offered; the override still works and says so', () => {
    origin();
    plant('new.txt', HIT);
    const r = push('main');
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain('     new.txt:1\n   fix       main moves only by train: STOP and send this text to the coordinator\n   by hand');
    expect(r.out).toContain('override: not for a train or main; send this to the coordinator');
    expect(r.out).not.toContain(GUARD_ENV);
    expect(r.out).not.toContain('clean_personal_info');
    const over = push('main', { [GUARD_ENV]: 'warn' });
    expect(over.exit).toBe(0);
    expect(over.out).toContain(`${GUARD_ENV}=warn USED`);
    expect(over.out).toContain('     new.txt:1\n');
    expect(onOrigin('main', 'new.txt')).toContain('MARKERWORD');
  });

  it('a train of two, both with hits: both are named, each with its own file', () => {
    const owner = train([['one', HIT], ['two', HIT]]);
    const r = push('js-land/t');
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain(`${STOP} the members' owners clean one and two in their own trees, then the train is rebuilt`);
    expect(r.out).toMatch(/owner of one,[^]*--paths one\.txt --commit[^]*owner of two,[^]*--paths two\.txt --commit/);
    expect(follow(r.out, owner)).toHaveLength(6);
    for (const b of ['one', 'two']) expect(onOrigin(b, `${b}.txt`)).toContain('cleaned');
  });

  it('a train with a commit of its own still names the member; a hit of the train\'s own is listed apart', () => {
    train([['one', HIT]]);
    plant('own.txt', HIT);
    const r = push('js-land/t');
    expect(r.exit).not.toBe(0);
    expect(r.out).toContain('(for the owner of one, in their own tree)');
    expect(r.out).toContain('in no member, so made on the train itself:\n     own.txt:1\n');
  });
});

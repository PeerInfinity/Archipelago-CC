/**
 * THE PERSONAL-INFO GUARD ON THE LINES A COMMIT, MERGE OR PUSH ADDS — the logic
 * behind scripts/git-hooks/{pre-commit,pre-merge-commit,pre-push}.
 *
 * The guard itself lives OUTSIDE every repository (CONTRIBUTING.md § Paths outside
 * this repository), because it holds the strings it searches for. ⛔ So nothing
 * here, in the tests or in a message names one: a hit is printed as file:line,
 * never as its text. With no guard on the machine (CI, a cloud session, somebody
 * else's clone) every hook is silent and passes.
 *
 * This repo's `core.hooksPath` wins over the global one, so the global hooks never
 * run here and these call the guard themselves. They do not reuse the global hook
 * script: it charges a commit with every line that differs from HEAD, and here two
 * kinds of added line are not the committer's to fix:
 *  · a line that CAME IN from the other side: it is already in the same file in a
 *    source tree (`sourceTrees`). What was typed while resolving is in none of
 *    them, and still counts;
 *  · a GENERATED line (generatedLines.js): it warns, naming the producer.
 *
 * Which operations get here (measured, git 2.43): a conflicted merge, cherry-pick or
 * revert is concluded through pre-commit, by `git commit` and by `--continue` alike.
 * A merge with no conflict runs pre-merge-commit only. A cherry-pick or revert with no
 * conflict, `git am`, `git rebase` and a fast-forward run none of the three. pre-push
 * sees their lines. `cherry-pick -n` and `merge --squash` leave no source to read, so
 * their lines count as the commit's own.
 *
 * A push counts what is not on main yet, also when another branch of the fork has it
 * already: cloud sessions have no guard, so the push is the last check before main.
 */

import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { generatedSpans, producerOfLine } from './generatedLines.js';

/** What a hit does in each hook: pushes refuse, merges warn (⚖ the maintainer 2026-12-26). */
export const MODES = {
  'pre-commit': 'refuse',
  'pre-merge-commit': 'warn',
  'pre-push': 'refuse',
};

/** The override for one command: `warn` or `off` (`refuse` is accepted too). */
export const GUARD_ENV = 'PERSONAL_INFO_GUARD';
/** Another guard script, for the tests (a stub). */
export const GUARD_SCRIPT_ENV = 'PERSONAL_INFO_GUARD_SCRIPT';
/** Names the guard's per-repo allowlist, so a clone of a local path gets the right one too. */
const REPO_NAME = 'Archipelago-CC';
const ZERO = /^0+$/;
const SHOWN = 40;

const say = (s) => console.error(s);
/* latin1 keeps every byte, so a line compares equal whatever its encoding. */
const utf8 = (latin1) => Buffer.from(latin1, 'latin1').toString('utf8');

function git(args, { input, cwd } = {}) {
  const r = spawnSync('git', args, { cwd, input, encoding: 'latin1', maxBuffer: 2 ** 30,
    stdio: ['pipe', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout : null;
}
const gitLine = (args, opts) => git(args, opts)?.trim() || null;

/** The blobs `specs` (`<tree>:<path>`, latin1) name, in one git call: Map spec -> text, or null. */
function readBlobs(specs, cwd) {
  const out = new Map(specs.map((s) => [s, null]));
  const list = [...out.keys()];
  if (list.length === 0) return out;
  const raw = git(['cat-file', '--batch'], { cwd, input: Buffer.from(`${list.join('\n')}\n`, 'latin1') }) ?? '';
  let at = 0;
  for (const spec of list) {
    const eol = raw.indexOf('\n', at);
    if (eol < 0) break;
    const head = /^\S+ (\S+) (\d+)$/.exec(raw.slice(at, eol));
    at = eol + 1;
    if (!head) continue;                                        // "<spec> missing"
    if (head[1] === 'blob') out.set(spec, raw.slice(at, at + Number(head[2])));
    at += Number(head[2]) + 1;
  }
  return out;
}

/** The commits a state file (MERGE_HEAD …) names; none when that operation is not under way. */
function stateCommits(name, cwd) {
  const file = gitLine(['rev-parse', '--path-format=absolute', '--git-path', name], { cwd });
  try {
    return readFileSync(utf8(file), 'utf8').split('\n').filter((l) => /^[0-9a-f]{40,64}$/.test(l));
  } catch {
    return [];
  }
}

/** `<remote>`'s default branch as this clone last saw it, or null. */
function defaultRef(remote, cwd) {
  return [`refs/remotes/${remote}/HEAD`, `refs/remotes/${remote}/main`, `refs/remotes/${remote}/master`]
    .find((r) => gitLine(['rev-parse', '-q', '--verify', `${r}^{commit}`], { cwd })) ?? null;
}

/**
 * The trees a commit's lines may have come from.
 *  · pre-commit: HEAD, plus the other side of the operation being concluded.
 *  · pre-merge-commit: HEAD plus what is already on the default branch. ⛓ NOT the merged
 *    branch itself: a merge with no conflict adds no line of its own, so a branch
 *    bringing hits in (a cloud session's) is the one thing this hook can report, and
 *    merging main into a slice stays quiet.
 */
export function sourceTrees({ hook, cwd, env }) {
  const trees = ['HEAD'];
  if (hook === 'pre-commit') {
    trees.push(...stateCommits('MERGE_HEAD', cwd), ...stateCommits('CHERRY_PICK_HEAD', cwd),
      /* a `git commit` typed inside a stopped rebase: the replayed commit's own lines */
      ...stateCommits('REBASE_HEAD', cwd));
    for (const c of stateCommits('REVERT_HEAD', cwd)) {
      trees.push(...(gitLine(['rev-parse', `${c}^@`], { cwd })?.split('\n') ?? []));
    }
  } else {
    const main = defaultRef('origin', cwd);
    if (main) {
      trees.push(main);
      /* git names the incoming heads in GITHEAD_<sha>; MERGE_HEAD is not written yet */
      for (const k of Object.keys(env).filter((n) => /^GITHEAD_[0-9a-f]{40,64}$/.test(n))) {
        const base = gitLine(['merge-base', main, k.slice('GITHEAD_'.length)], { cwd });
        if (base) trees.push(base);
      }
    }
  }
  return [...new Set(trees)];
}

/**
 * Split the guard's hits: `own` (the committer's to fix), `generated` (a producer's
 * output) and `incoming` (already in the same file in a source tree).
 * `target` is the checked side: '' for the index, or a commit.
 */
export function classify({ hits, trees, target, cwd }) {
  const paths = [...new Set(hits.map((h) => h.path))];
  const blobs = readBlobs([...trees, target].flatMap((t) => paths.map((p) => `${t}:${p}`)), cwd);
  /* a file the other side knows under its old name is still the same file */
  const renames = new Map();
  const oldName = (tree, path) => {
    if (!renames.has(tree)) {
      const f = (git(['diff', ...(target ? [tree, target] : ['--cached', tree]), '-M', '--diff-filter=R',
        '--name-status', '-z', '--'], { cwd }) ?? '').split('\0');
      const map = new Map();
      for (let i = 0; i + 2 < f.length; i += 3) map.set(f[i + 2], f[i + 1]);
      renames.set(tree, map);
    }
    return renames.get(tree).get(path);
  };
  const lineSets = new Map();
  const linesOf = (tree, path) => {
    const key = `${tree}:${path}`;
    if (!lineSets.has(key)) {
      let text = blobs.get(key);
      if (text === null) {
        const old = oldName(tree, path);
        text = old ? readBlobs([`${tree}:${old}`], cwd).get(`${tree}:${old}`) : null;
      }
      lineSets.set(key, new Set((text ?? '').replaceAll('\0', '').split('\n')));
    }
    return lineSets.get(key);
  };
  const spans = new Map(paths.map((p) => [p, generatedSpans(utf8(p), utf8(blobs.get(`${target}:${p}`) ?? ''))]));
  const out = { own: [], generated: [], incoming: [] };
  for (const h of hits) {
    const by = producerOfLine(spans.get(h.path), h.line);
    if (trees.some((t) => linesOf(t, h.path).has(h.text))) out.incoming.push(h);
    else if (by) out.generated.push({ ...h, by });
    else out.own.push(h);
  }
  return out;
}

/** What a push adds: `[{range, tip, trees, fork, ref, against}]` (`ref`: the remote's name for it;
 * `against`: the base, in words) from the hook's stdin. Deletions and tags of non-commits are skipped. */
function pushRanges({ stdin, remote, cwd }) {
  /* a remote never fetched (or given as a URL) is measured against origin's main, not against nothing */
  const main = defaultRef(remote, cwd) ?? defaultRef('origin', cwd);
  const short = (r) => r.replace(/^refs\/(heads|remotes|tags)\//, '');
  const named = gitLine(['config', '--get', `remote.${remote}.url`], { cwd }) ? remote : 'the remote\'s';  // a typed URL may hold a password
  const out = [];
  for (const line of stdin.split('\n').filter(Boolean)) {
    const [, tip, ref, had] = line.split(' ');
    if (!tip || ZERO.test(tip) || !gitLine(['rev-parse', '-q', '--verify', `${tip}^{commit}`], { cwd })) continue;
    const fork = main && gitLine(['merge-base', main, tip], { cwd });
    const known = !ZERO.test(had) && gitLine(['rev-parse', '-q', '--verify', `${had}^{commit}`], { cwd });
    const base = known || fork || gitLine(['hash-object', '-t', 'tree', '--stdin'], { cwd, input: '' });
    if (base === tip) continue;
    /* ⛓ `fork` is a source too: a branch that merged main is not charged with main's lines */
    out.push({ range: `${base}..${tip}`, tip, ref, fork, trees: [...new Set([base, fork].filter(Boolean))],
      against: known ? `${named}/${short(ref)} at ${known.slice(0, 10)}`
        : fork ? `${short(main)}, forked at ${fork.slice(0, 10)}` : 'nothing: no main to compare with' });
  }
  return out;
}

/** A path as it can be pasted into a shell: ~/… for the home directory, quoted only where it must be. */
function shellPath(p) {
  const quote = (s) => (/^[\w@%+=:,./-]*$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);
  const home = homedir();
  return p.startsWith(`${home}/`) ? `~/${quote(p.slice(home.length + 1))}` : quote(p);
}

function listHits(hits) {
  const shown = hits.slice(0, SHOWN).map((h) => `     ${utf8(h.path)}:${h.line}`);
  if (hits.length > SHOWN) shown.push(`     … and ${hits.length - SHOWN} more`);
  return shown.join('\n');
}

/** Where commit `c` can be cleaned: its branch's name, and the work tree that has it checked out (or null). */
function branchOf(c, cwd) {
  const refs = gitLine(['for-each-ref', `--points-at=${c}`, '--format=%(refname)', 'refs/heads', 'refs/remotes'], { cwd })
    ?.split('\n').filter((r) => !r.endsWith('/HEAD')) ?? [];
  const local = refs.filter((r) => r.startsWith('refs/heads/'));
  const at = new Map((git(['worktree', 'list', '--porcelain'], { cwd }) ?? '').split('\n\n')
    .map((w) => [/^branch (.*)$/m.exec(w)?.[1], utf8(/^worktree (.*)$/m.exec(w)?.[1] ?? '')])
    .filter(([b, dir]) => b && existsSync(dir)));
  const ref = local.find((r) => at.has(r)) ?? local[0] ?? refs[0];
  return { name: ref && utf8(ref.replace(/^refs\/(heads|remotes\/[^/]+)\//, '')), local: local.includes(ref), dir: at.get(ref) ?? null };
}

/** A push the finisher makes: to main, or a train on its way there. */
const landing = ({ ref }) => /^refs\/heads\/(main$|js-land\/)/.test(ref);

/**
 * The members of a train that brought `hits`, in merge order: `[{c, hits}]`; null when `check`
 * is no train. A train is merges on top of main. Pushed to main or js-land/ it may
 * hold commits of its own too; under another name that is an ordinary branch.
 */
function trainMembers({ check, tip, hits, cwd }) {
  const members = [];
  for (let c = tip; c && c !== check.fork;) {
    const [, first, second] = gitLine(['rev-list', '--parents', '-n1', c], { cwd })?.split(' ') ?? [];
    if (!second && !landing(check)) return null;
    if (second && git(['merge-base', '--is-ancestor', second, check.fork ?? second], { cwd }) === null) members.unshift(second);
    c = first;
  }
  if (members.length === 0 && !check.ref.startsWith('refs/heads/js-land/')) return null;
  return members.map((c) => ({ c, hits: classify({ hits, trees: [c], target: tip, cwd }).incoming }))
    .filter((m) => m.hits.length);
}

/**
 * How to clean what a push was refused for, as steps that work when pasted. The cleaner
 * rewrites what is CHECKED OUT, so a pushed commit that is not (`git push origin <sha>:…`)
 * is checked out first. A train is never cleaned: whoever pushes it stops, and the owner
 * of each member cleans that branch in their own tree, so those steps name no tree.
 */
function pushFix({ check, hits, top, remote, clean, cwd }) {
  const commit = gitLine(['rev-parse', `${check.tip}^{commit}`], { cwd });
  const named = gitLine(['config', '--get', `remote.${remote}.url`], { cwd });   // a typed URL may hold a password
  const numbered = (steps) => steps.map((s, i) => `     ${i + 1}. ${s}`).join('\n');

  const members = trainMembers({ check, tip: commit, hits, cwd });
  if (members) {
    const from = named ? shellPath(remote) : 'origin';
    const onRemote = (b) => gitLine(['rev-parse', '-q', '--verify', `refs/remotes/${named ? remote : 'origin'}/${b}`], { cwd });
    const each = members.map((m) => ({ ...m, name: branchOf(m.c, cwd).name }));
    const names = each.map((m) => m.name ?? m.c).join(' and ');
    const who = each.length > 1 ? `the members' owners clean ${names} in their own trees`
      : `the member's owner cleans ${names || 'it'} in their own tree`;
    const rest = hits.filter((h) => !members.some((m) => m.hits.includes(h)));
    return [`   fix       a train: STOP and send this text to the coordinator; ${who}, then the train is rebuilt`,
      ...each.map(({ c, name, hits: mine }) => `     (for the owner of ${name ?? c}, in their own tree)\n${numbered([
        /* `git switch` takes a branch that is there (it may be behind), and makes one that only the remote has */
        `git fetch ${from} && git switch ${name ? shellPath(name) : `--detach ${c}`}`
          + (name && onRemote(name) ? ` && git merge --ff-only ${from}/${shellPath(name)}` : ''),
        `(${clean('"$(git rev-parse --show-toplevel)"', mine)} --commit)`,
        name ? `git push ${from} HEAD:refs/heads/${shellPath(name)}` : 'push it to its branch',
      ])}`),
      ...(rest.length ? [`     in no member, so made on the train itself:\n${listHits(rest)}`] : [])].join('\n');
  }

  if (check.ref === 'refs/heads/main') {
    return '   fix       main moves only by train: STOP and send this text to the coordinator';
  }
  if (commit === gitLine(['rev-parse', 'HEAD'], { cwd })) {
    return `   fix       (${clean(shellPath(top), hits)} --commit)\n             then push again`;
  }
  const pushed = /^refs\/heads\/(.*)$/.exec(check.ref)?.[1];
  const branch = branchOf(commit, cwd);
  const name = branch.name ?? pushed;
  const dir = shellPath(branch.dir ?? top);
  const taken = name && !branch.local && gitLine(['rev-parse', '-q', '--verify', `refs/heads/${name}`], { cwd });
  let checkout = `switch --detach ${commit}`;
  if (branch.local) checkout = `switch ${shellPath(name)}`;
  else if (name && !taken) checkout = `switch --no-track -c ${shellPath(name)} ${commit}`;
  return `   fix       the pushed commit is not checked out here. Clean it on ${name ? `branch ${name}` : `commit ${commit}`}:\n${numbered([
    ...(branch.dir ? [] : [`git -C ${dir} ${checkout}`]),
    `(${clean(dir, hits)} --commit)`,
    named && pushed
      ? `git -C ${dir} push ${shellPath(remote)} HEAD:refs/heads/${shellPath(pushed)}`
      : 'then push again',
  ])}`;
}

/** Run one hook's check: print, and return the exit code. */
export function main(hook, { env = process.env, cwd = process.cwd(), args = process.argv.slice(2),
  readStdin = () => readFileSync(0, 'utf8') } = {}) {
  const guard = env[GUARD_SCRIPT_ENV] || join(homedir(), 'CC', 'local-tools', 'check_personal_info.sh');
  try { accessSync(guard, constants.X_OK); } catch { return 0; }
  const tag = `personal-info guard (${hook})`;

  let mode = MODES[hook];
  if (env[GUARD_ENV]) {
    const asked = env[GUARD_ENV];
    const known = ['refuse', 'warn', 'off'].includes(asked);
    if (known) mode = asked;
    say(`# ${tag}: ${GUARD_ENV}=${asked} ${known ? 'USED' : `is not refuse, warn or off: ignored, the mode is ${mode}`}`);
  }
  if (mode === 'off') return 0;
  const toplevel = gitLine(['rev-parse', '--show-toplevel'], { cwd });
  if (!toplevel) return 0;
  const top = utf8(toplevel);

  const checks = hook === 'pre-push'
    ? pushRanges({ stdin: readStdin(), remote: args[0] ?? 'origin', cwd })
    : [{ range: '--cached', tip: '', trees: null }];
  const own = [];
  const refusedChecks = [];
  const generated = [];
  for (const check of checks) {
    const { range, tip, trees } = check;
    const r = spawnSync(guard, [top, '--added', range],
      { cwd, env: { ...env, PI_REPO_NAME: REPO_NAME }, encoding: 'latin1', maxBuffer: 2 ** 30, stdio: ['ignore', 'pipe', 'ignore'] });
    if (r.status === 0) continue;
    if (r.status !== 1) {
      say(`# ${tag}: the guard could not check this (${r.error?.code ?? r.signal ?? `exit ${r.status}`}): NOT CHECKED, not refused`);
      continue;
    }
    /* git ends the diff header of a path holding a space with a TAB, and the guard passes it on */
    const hits = r.stdout.split('\n').map((l) => /^([^:]*?)\t?:(\d+):([^]*)$/.exec(l)).filter(Boolean)
      .map(([, path, line, text]) => ({ path, line: Number(line), text }));
    if (hits.length === 0) {
      say(`# ${tag}: the guard reported hits this hook could not read: NOT CHECKED, not refused`);
      continue;
    }
    const split = classify({ hits, trees: trees ?? sourceTrees({ hook, cwd, env }), target: tip, cwd });
    own.push(...split.own);
    if (split.own.length) refusedChecks.push({ check, hits: split.own });
    generated.push(...split.generated);
  }

  if (generated.length) {
    say(`⚠ ${tag}: WARNING, not refused: personal info in GENERATED lines:\n${listHits(generated)}\n`
      + '   generated: clean the source and regenerate:\n'
      + [...new Set(generated.map((h) => h.by))].map((by) => `     ${by}`).join('\n'));
  }
  if (own.length === 0) return 0;
  const refused = mode === 'refuse';
  const fileList = (hits) => [...new Set(hits.map((h) => shellPath(utf8(h.path))))].join(' ');
  const clean = (dir, hits) => `cd ${dir} && ${shellPath(join(dirname(guard), 'clean_personal_info'))}`
    + ` --repo ${REPO_NAME} --paths ${fileList(hits)}`;
  let fix = `   fix       (${clean(shellPath(top), own)} --commit)`;
  if (hook === 'pre-commit') fix = `   fix       (${clean(shellPath(top), own)} && git add -- ${fileList(own)})`;
  if (hook === 'pre-push') {
    fix = refusedChecks.map((r) => pushFix({ ...r, top, remote: args[0] ?? 'origin', clean, cwd })).join('\n');
  }
  const verb = { 'pre-commit': 'commit', 'pre-merge-commit': 'merge', 'pre-push': 'push' }[hook];
  const against = hook === 'pre-push' ? ` (against ${[...new Set(refusedChecks.map((r) => r.check.against))].join('; ')})` : '';
  const override = refusedChecks.some((r) => r.check.ref && landing(r.check))
    ? 'override: not for a train or main; send this to the coordinator'
    : `override  ${GUARD_ENV}=warn git ${verb} …   (one command; it is printed when used)`;
  say(`${refused ? `⛔ ${tag}: ${verb.toUpperCase()} REFUSED` : `⚠ ${tag}: WARNING, not refused`}: `
    + `personal info in lines this ${verb} adds${against}:\n${listHits(own)}\n`
    + `${fix}\n`
    + (fix.includes('clean_personal_info')
      ? '             (it rewrites the WHOLE of each file, old hits too, and lists what needs a hand edit)\n' : '')
    + "   by hand   write 'the maintainer' for the name, and repo-relative or ~/ paths"
    + (hook === 'pre-push' ? '\n   trains    a branch with hits (a cloud session\'s, say) is cleaned BEFORE it joins a train' : '')
    + (refused ? `\n   ${override}` : ''));
  return refused ? 1 : 0;
}

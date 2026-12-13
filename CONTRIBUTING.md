# Contributing

This page is for people working on Archipelago JSON Tools in this repository, Archipelago-CC. To set up a checkout and run something, start with
[Getting Started for Developers](docs/json/developer/getting-started.md); none of the detail below is needed for that.
Unfamiliar words are in the [glossary](docs/GLOSSARY.md).

## How changes land

- The project is developed almost entirely by [Claude Code](https://claude.ai/code) sessions under the maintainer's
  direction ([README](README.md#how-this-project-is-developed)). [`CLAUDE.md`](CLAUDE.md) at the root is the
  instruction file for those sessions: workflow rules, test commands and the traps they keep hitting. It is written
  for this repository's own agent sessions, not as instructions for anyone else's tools.
- Work lands on `main` directly. There are no pull requests. A piece of work (a *slice*) is done on its own branch
  in its own git worktree (`scripts/dev/new-worktree.sh <name>`). Finished slices are merged onto a landing branch
  (`js-land/…`), gated in CI at the merged commit, and pushed to `main` as `train: <slice> <sha>` commits.
- A push to `main` deploys the development site to GitHub Pages
  ([`.github/workflows/deploy-gh-pages.yml`](.github/workflows/deploy-gh-pages.yml)).
- Original Archipelago files and the upstream worlds in `worlds/` are not edited, except for the changes listed in
  [Repository Changes](docs/json/developer/diffs/repository-changes.md). This keeps the next upstream merge small.
- The test suites and how to read a run are in [`CLAUDE.md`](CLAUDE.md) § Testing and the
  [testing pipeline guide](docs/json/developer/guides/testing-pipeline.md).

## Submodules

Nine directories are git submodules, each its own repository (the list is in [`.gitmodules`](.gitmodules)). Clone with
`--recurse-submodules`, or run `git submodule update --init` in an existing clone. A change inside a submodule is
committed and pushed in that submodule first. The commit that moves this repository's pointer to it comes after, as
a separate commit.

## Paths outside this repository

The maintainer's machine keeps tools and state next to the checkout, and `CLAUDE.md` and some scripts refer to them.
None of them is needed to build the frontend or run the tests in CI. Tracked files name paths inside the repository
relative to its root.

| Path | What it is | Written by |
|---|---|---|
| `~/.cache/seedling-box/lock.json` | The box lock: a lock that heavy local runs take (`npm test` takes it before Playwright starts) | `scripts/test/run-tests.js` and the other box-lock users |
| `~/.cache/worktree-cleanup/` | Logs of the worktree cleanup rounds | `scripts/dev/remove-worktree.py` |
| `~/.cache/<slice-name>/` | A slice's bulk CI downloads (job logs, artifacts) | the session that ran them |
| `../Archipelago-CC-wt-<name>/` | One git worktree per slice, next to the primary checkout | `scripts/dev/new-worktree.sh` |
| `~/.claude/hooks/block-pattern-kill.sh` | The `PreToolUse(Bash)` hook that refuses pattern kills (`pkill`, `killall`, `xargs … kill`) in Claude Code sessions; see `CLAUDE.md` | the maintainer's Claude Code setup, not this repository |
| `~/.claude/hooks/test-block-pattern-kill.py` | That hook's regression tests | the maintainer's Claude Code setup, not this repository |
| `~/CC/local-tools/check_personal_info.sh` | The personal-info guard: finds personal info (the maintainer's name, absolute home paths) in a repository's tracked files. It lives outside every repository because it holds the strings it searches for; see `CLAUDE.md` | the maintainer's local tools, not this repository |
| `~/CC/local-tools/hooks/` | The global git hooks that run that guard on the lines a commit, merge or push adds | the maintainer's local tools, not this repository |

## Where session records live

The Claude Code sessions' plans are in [`CC/docs/plans/`](CC/docs/plans/README.md). The reports of cloud sessions
are in the history repo, [`PeerInfinity/Archipelago-CC-history`](https://github.com/PeerInfinity/Archipelago-CC-history),
at the same relative paths they had here (`CC/docs/cloud-reports/<slice>.md`); see
[`CC/docs/cloud-reports/README.md`](CC/docs/cloud-reports/README.md) for how a report gets there. Keep a clone of it at
`~/CC/Archipelago-CC-history` if you harvest cloud reports.

## Dependency notes

- **`typing_extensions>=4.15.0,<5`** in [`requirements.txt`](requirements.txt) is a range on purpose; upstream pins
  `==4.15.0`. In CI, `ModuleUpdate --force` runs `pip install -r <file> --upgrade` for every requirements file, and
  `worlds/zillion/requirements.txt` (`typing-extensions>=4.7,<5`) then upgrades `typing_extensions` to its newest
  release after the core pin is installed. When 4.16.0 was released (2026-07-07), the installed version stopped
  satisfying `==4.15.0`, and every `unittests` job died during setup before running a test. A range stays satisfied
  whatever version zillion upgrades to. Revisit it at the next upstream sync (commit `687794a90e`).

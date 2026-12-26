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

Eleven directories are git submodules, each its own repository (the list is in [`.gitmodules`](.gitmodules)). Clone with
`--recurse-submodules`, or run `git submodule update --init` in an existing clone. A change inside a submodule is
committed and pushed in that submodule first. The commit that moves this repository's pointer to it comes after, as
a separate commit.

Four pointers are more than a pointer move (moved from `CLAUDE.md`):

- `frontend/modules/mystery-clue-game/` (the mystery clue game, `PeerInfinity/mystery-clue-game`, branch `main`, framed
  by the Mystery Game panel): `mysteryArchipelago/mysteryPin.test.js` holds its `cases/custom-house-fire/rules.json`
  equal to the committed mystery world's `slot_data.mystery`, so moving it past a case-version change is a world
  rebuild, not a pointer bump.
- `frontend/modules/nesRom/engine/` (the NES maze engine RELEASE, `PeerInfinity/ap-nes-maze-engine`, `branch = release`):
  an orphan branch of built files only (`engine.nes`, `engine.layout.json`, `release.json`), one commit per engine
  `main` commit, written by that repo's CI after its differential. `nesRom/romImage.js` writes a world into it and
  refuses an `engine.layout.json` it does not know (`KNOWN_ENGINE_LAYOUTS`), so a pointer bump to a new engine version
  is a converter change too.
- `vendor/seedling/` (the Seedling AS3 source, `PeerInfinity/Seedling`) is pinned at the default build's source commit;
  `scripts/procgen/check-seedling-source-pin.mjs` holds the two together, so a pin move there is a rebuild question.
- `frontend/modules/flashPanel/wasm/` (the SWFRecomp Seedling builds, `PeerInfinity/seedling-wasm`): its pointer is
  pinned by a CI gate, so a bump is a pins re-record; sessions ask the maintainer first.

`frontend/modules/swfRecompilerPanel/browser/` (SWFRecomp-CC's built in-browser recompiler page,
`PeerInfinity/swfrecomp-browser`, latest release only, ~5 MB, driven by the SWF Recompiler panel) IS a plain pointer
bump: `check-seedling-source-pin.mjs` row (iv) holds only that its `release.json` `source.commit` names the full
SWFRecomp-CC commit the release was built from. It need not equal the wasm builds' `source.recompiler`, which each build
names in `builds.json` (row (iv-r)); ⚖ the maintainer 2026-11-30, slice pin-row-iv-relax. So moving it to another
stamped release is a pointer bump, and moving the wasm build forces no re-release.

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
| `~/CC/local-tools/check_personal_info.sh` | The personal-info guard: finds personal info (the maintainer's name, absolute home paths) in a repository's tracked files. It lives outside every repository because it holds the strings it searches for. This repository's tracked hooks (`scripts/git-hooks/`) run it on added lines: `pre-commit` and `pre-push` refuse, `pre-merge-commit` warns, and where the script does not exist they do nothing. The hooks are the checked-out tree's own, so a tree refuses pushes only once it has merged that change. A push takes a fraction of a second to check, but a NEW branch pushed with a very old or missing `origin/main` takes 30 to 104 s (measured); `git fetch` cures it. Override for one command: `PERSONAL_INFO_GUARD=warn git …` | the maintainer's local tools, not this repository |
| `~/CC/local-tools/clean_personal_info` | The cleaner that rewrites what the guard finds; a refused commit or push prints the commands to run | the maintainer's local tools, not this repository |
| `~/CC/local-tools/hooks/` | The global git hooks that run that guard in the maintainer's other repositories. They never run here, because this repository's `core.hooksPath` is `scripts/git-hooks`; a submodule does use them | the maintainer's local tools, not this repository |

## Where session records live

The Claude Code sessions' active plans live in the maintainer's local, gitignored plans directory; [`CC/docs/plans/`](CC/docs/plans/README.md) is the archive of older tracked plans. The reports of cloud sessions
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

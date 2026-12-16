# Cloud report: `rules-empty-checks`

Base `origin/main` = `74e53e386da6ec2312bfdcf2fab0d394ef70c539` (train: pi-clean-engine). Branch
`claude/rules-empty-checks-seedling-gho2sh`. **Last code commit (land this one): `cf2aa3964e251f3fc7fa9a75ba3fa6ae4f5d59ae`.**
This report commit comes after it and is not part of the landing.

Ruling: ⚖ the maintainer 2026-12-16, "Fix empty checks". No rule, preset, atlas, world or table change (see §5).

## Answer table

| # | Question | Answer | Evidence |
|---|----------|--------|----------|
| 1 | Is there now a tracked ER seed sweep that can fail? | **YES**: `scripts/procgen/probe-seedling-er-sweep.mjs` (commit `2fe969c6`) | Mutants (a) goal rule never true, (b) goal location gone, (c) `stats.unbeatable` has no influence. All three plus the error/no-rulesJson/unreadable-goal/unknown-rule cases are pinned in `probeSeedlingErSweep.test.js`: 9/9 green |
| 1b | Are the 40 ER seeds beatable by an independent sweep? | **YES, 40/40.** Every seed sweeps **92/92** locations. No seed is missing any location. 40 distinct placement digests | Full run in this container: `40/40 seed(s) pass; 0 fail; wall 1694.5s` (28 min 15 s; it shared the CPU with the vitest gates). Log: `rules-empty-checks-evidence/er-sweep-40.txt` |
| 1c | Is the sweep's build the preset's? | **YES.** Seed 1 through `buildErSeed` gives the committed `seedling_er/AP_1` text byte for byte, with the same digest (`b27a04873877f31d`) | `probeSeedlingErSweep.test.js` "the instrument's own build door" |
| 2 | Does "the permissive bound …" now prove that the `source` path reads the compile's own layer? | **YES**, through a test-side gadget. Producer code is unchanged | New case `GADGET: …` in `seedlingErSource.test.js` (commit `c29104fe`). 27/27 green. Two hand mutants turn it red while the old vacuous case stays green (§2) |
| 3 | Is the comment in `seedlingLethalArrivals.js` corrected? | **YES**, comment only (commit `cf2aa396`) | §3. Behaviour unchanged |
| 3b | Is the file in a hashed closure? | `engineMd5`: **NO**. Hand-rule verifier source md5: **NO**. Differential `FINGERPRINT` / `fullTierKey`: **YES** (raw bytes, every `seedlingDemo/*.js`). Standing-row input keys: only `procgen-reference`'s | §3 |
| — | Real problem found by a repaired check? | **NONE.** No seed fails. Today the permissive bound is honestly empty | — |

Game questions (GAME YES / GAME NO / UNWITNESSED): this slice ran **no game witness**. Item 3 corrects a comment from a
witness that already exists (history `2bb9434`, read with `curl` from the public history repo). It takes that report's
facts as given: **UNWITNESSED here**. `WASM_PAGE` on this base is `../flashPanel/wasm/seedling_bot_ap_p4h/game.html` (p4h).

## 1. The ER seed sweep

`node scripts/procgen/probe-seedling-er-sweep.mjs [--seeds=N | --seed=K] [--out=<dir>]` (default N = 40). The argument
parser is `arg` from `reference/lib.mjs`. An unknown flag exits 2: `--sedes=2` was checked and refused by name.

- **Build.** It takes `seedlingErState()` with `params.seed` replaced, then `loadPipelineSubstrates()` and
  `runPresetHeadless(await prepareRunFromState({mode, params}, {io: nodePackIo()}))`. A throw becomes `{error}`.
- **Sweep.** The start region is `start_regions[p].default[0]` and the starting items come from `starting_items[p]` (both
  read from the data). The sweep uses `seedlingDarkTrapGateCensus.js`'s `sphereSweep`, with its `evalRule`, over every
  region exit and every location. Events are included because each event location carries its own item. I wrote no new
  evaluator. An unknown rule kind throws, and the seed then FAILS by name (pinned).
- **Goal.** The goal is read from `game_info[p].completion_condition`. Only `{type: 'item_check', item}` is read; any
  other shape FAILS by name. A seed PASSES only if some location holding a goal item is collected. It FAILS if the
  build threw, if there is no rulesJson, if there is no or an unreadable completion condition, or if no location holds
  the goal item.
- **`stats` are never read.** Mutant (c) gives `unbeatable: 0/40` and gets identical verdicts. A broken goal with
  `unbeatable: 0` still fails.
- **Output per seed:** PASS/FAIL, `swept k/total`, a 16-hex sha256 digest over the sorted `location\titem` lines plus
  `entrance_randomization[p].placements`, the goal and its holders, the problems and the missing locations. The run
  exits 1 on any failure.

The full run (`er-sweep-40.txt`) passed all 40 seeds, each 92/92 with the goal at `Level 115 - The Seed`. Each seed took
28.6–62.3 s. All 40 digests are distinct. Seed 1's digest equals the committed preset's.

## 2. `seedlingErSource.test.js`, "the permissive bound …"

**Seam.** The rules producer takes no input through which a test could hand it a permissive binding.
`buildPlaythroughAtlas()` has no parameters, and `permissiveBindings` is refilled only from the committed levels'
analysis. So the seam is in the test file: `vi.mock('./make-seedling-playthrough-rules.mjs')` re-exports the real module
and wraps the maze module's `buildPlaythroughAtlas`. Only while `GADGET.binding` is set does the wrapper push one entry
onto the producer's own `permissiveBindings` array. That is the same array object `playthroughPermissiveLocations`
returns a copy of. With it unset, which is the case for every other test in the file, the build is untouched. **No
producer code changed.**

**Case.** The binding is a real departure of the rooms atlas, derived and in `<region>/<binding>` form; it came out as
`level_0/out_teleporter_0_128`. The source is a clone of the shuffled atlas with a fresh `atlas_id` (a `SOURCE_EXEMPT`
identity field). That forces the `source` path to build its own layer rather than hit the cache that the earlier cases
filled. The case asserts four things: the gadget build ran; `er` equals `[binding]`; `er` equals vanilla; and before
injection the bound is `[]`. The producer's array is restored in `finally`. The two original live assertions are kept,
and their comment now says what they show: both sources report the empty bound. It also says what they cannot show:
an empty list cannot tell a read from a skipped one.

**Mutants** (temporary edits to `playthroughPermissiveLocations`, reverted; the diffs are in the evidence directory):

| Mutant | Old vacuous case | New GADGET case |
|--------|------------------|-----------------|
| A: the source path skips its own layer (`return [...permissiveBindings]` before `wholeEventLayer`) | green | **red**: `expected 0 to be greater than 0` (no gadget build) |
| B: the source path answers from a copy taken before its build | green | **red**: `expected [] to deeply equal [ 'level_0/out_teleporter_0_128' ]` |

## 3. `seedlingLethalArrivals.js`, the comment (lines 16–21 → 16–26)

The old comment said the wasm game drowns L54 (144,16) and L58 (48,96) under a held left. That was the reason it gave
for dropping the walk-off exemption. Per history `2bb9434` `CC/docs/cloud-reports/seedling-fidelity-l54axe.md` §7, a
fresh-page game witness found the body ALIVE at both under a held left, and the model agrees (ends (130.4,24) and
(34.0,104.0)). The old deaths came from a reused game page. The new wording keeps the 2026-10-06 decision. It says the
first reason was wrong. It says both landings are lethal IDLE by the model's measure (`arrivalIsLethal`), so the idle
charge stays, and that this is STRICTER than the game there by choice. Code, behaviour and rules are unchanged.

**Hashed closures:**
- `engineMd5` (`seedlingDerivedRuleTable.js --print-engine-closure`, 43 files, root `certifyPlaythroughMaze.js`,
  `78e5a689…`): **not a member**. So `HAND_RULE_ENGINE_MD5` and the derived-rule table's staleness are untouched.
- Hand-rule `VERIFIER_SOURCE` (`mazeHandRule.js`, `mazeHazardRule.js`, `mazeHazardLaw.js`): **not a member**.
- **Member:** the bot differential's `FINGERPRINT` (`check-seedling-bot-differential.mjs` `modelFingerprint`, raw bytes
  of every `.js` under `seedlingDemo/`). That makes it a member of `fullTierKey` too. Effect: the next
  `seedling-full-tier` run at a tree containing this commit RE-DRIVES instead of quoting an earlier green. It is a
  cache key, not a committed pin, so no test goes red.
- Standing-row input keys: I ran `standing-values.mjs --keys` with and without the edit. Only
  `identity: generate-procgen-reference.mjs` and `gate: procgen-reference` differ, and both are already MOVED by the new
  instrument.
- The playthrough rules producer imports the file, but its output (atlas, presets) depends on behaviour, not bytes.
  `generate-procgen-reference.mjs --check` passes.

## 4. Gates run (all bounded, in this container)

- `npx vitest run --maxWorkers=3 scripts/procgen/probeSeedlingErSweep.test.js`: 9/9 (70 s; the build-door case builds
  seed 1).
- `npx vitest run --maxWorkers=3 scripts/procgen/seedlingErSource.test.js`: 27/27 (196 s).
- The censuses a new `scripts/procgen` file enrols in, plus the touched files' neighbours: `argvRefusal`, `argvHelp`,
  `boxLock`, `checkProcgenHelp`, `dashMode`, `gateArgv`, `gateRoster`, `headlessChromium`, `producerSegments`,
  `rowInputKey`, `seedlingSource`, `standingValues`, `walkMoves`, `scripts/test/trainShardPlan`, `procgenDocs/generated`,
  `seedlingLethalLandings`, `fullTierKey`, and the plans-path guard. Result: **17/18 files, 484/485 tests.** The one red is
  `standingValues.test.js` › "a gate that sleeps past the deadline is KILLED …": after the group kill the fixture's pid
  still answers `kill(pid, 0)`. The fixture runs in its own temp repo and touches none of this slice's files. This
  container does not reap killed children (zombies are visible in `ps`), which fits a pid that still answers.
  **Classified as environmental, not this slice's.** I could not get a clean A/B on main here: a scratch worktree
  needed the full submodule and venv setup. CI's `JavaScript Unit Tests` run at the tip is the arbiter.
- `node --check` on every touched JS file. `generate-procgen-reference.mjs` was run (it wrote `instruments.js` and
  `architecture.md`'s instruments region), and `--check` passes.
- CI at `cf2aa396`: `unittests` 49851818744 success. `JavaScript Unit Tests` 49851818842 was queued when this report
  was written.

## 5. Scope check

`git diff --stat origin/main` at `cf2aa396` touches six files: `docs/json/developer/procgen/architecture.md` (generated
region), `frontend/modules/procgenDocs/generated/instruments.js` (generated),
`frontend/modules/seedlingDemo/seedlingLethalArrivals.js` (comment), `scripts/procgen/probe-seedling-er-sweep.mjs`
(new), `scripts/procgen/probeSeedlingErSweep.test.js` (new), and `scripts/procgen/seedlingErSource.test.js`. There is no
preset, atlas, world, table or rule file, and no gitlink (`git diff --raw origin/main HEAD | grep 160000` is empty).
The personal-info guard was not installed in this container. No override was used.

## Evidence (`CC/docs/cloud-reports/rules-empty-checks-evidence/`)

- `er-sweep-40.txt`: the full 40-seed run's per-seed lines, summary and `time` output.
- `mutant-A-source-skips-layer.diff` and `mutant-B-source-reads-stale-copy.diff`: the two hand mutants of §2.

# rules-near-side-fixes — evidence

The report is `../cloud-report-rules-near-side-fixes.md`. The paths below are relative to this folder. In the run logs,
`./` is the repository root, `<scratch>` is the session's scratch folder, and `<base-worktree>` / `<on-worktree>` are
throwaway detached worktrees (the base `2abf3412`, and this branch for the rule-k-dstar ON arm).

## tools/
| File | What it does |
|---|---|
| `chest-census.mjs` | Part 1: the certifier on every level holding a chest event, maze preset old vs new (problems, accepted rows, every changed line). |
| `level-certify.mjs` | The certifier on the named levels, two maze presets side by side. |
| `rules-census.py` | `OLD.json NEW.json`: every exit, location, item and pool count that differs between two rules exports. |
| `reach-census.mjs` | `OLD NEW [sets] [seed]`: checks and regions reachable over random item sets (events collected to a fixed point), old vs new. |
| `part2-mutants.mjs` | The Part 2 mutants: apply one source edit, run the named bounded tests, expect RED, restore. |

## runs/
| File | What it holds |
|---|---|
| `part1-chest-census.txt` | Part 1: L11, L25 (×2), L38 problems go; the 8 lines that change. |
| `part1-mutant-old-preset.txt` | Part 1: the chest tests against the old preset go red. |
| `part2-mutants.txt` | 13 Part 2 mutants, all RED. |
| `part2-rules-write.log` | The rules producer's write log: the 2 credits, the 2 freed doors, the 2 NOT LANDED (L65). |
| `rules-census.txt` | AP rules, base → HEAD, for the 4 presets (6 changes each), and Part 1 alone (0). |
| `reach-census.txt` | 1500 item sets per preset, base → HEAD: 0 checks or regions lost or gained. |
| `derived-probe-off.log` | The derived-rule probe (OFF, container, 2 shards) that made the committed table. |
| `on-1…on-4` | The nightly rule-k-dstar-on job's steps, run in the container on this branch. |
| `er-certify-off.log` | The whole-game certifier, ER arm, OFF. |
| `er-sweep-seeds-1-6.txt` | `probe-seedling-er-sweep.mjs --seed=N`, N = 1..6, base and HEAD, one process each. |
| `regen-write.log`, `regen-check-after-2b.log` | `regen-seedling.mjs --write`, then `regen-seedling.mjs` (check) after Part 2b. |
| `vitest-preset-readers.txt` | The bounded vitest over every default-tier test that reads the Seedling presets or imports the touched readers. |

## patches/
`L65-pocket-doors-not-landed.md`: the two L65 pocket doors that the general pocket test would free. They are outside the
licensed table, so they stay gated (unwitnessed).

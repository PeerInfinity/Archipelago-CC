# rules-checker-fixes — evidence

| Path | What |
|---|---|
| `patches/remove-f3-walkins.patch` | Applied on top of the last code commit, it REMOVES F3 (walk-ins): code, tests, the maze.md bullet, the generated docs index, and F3's part of the four expected files, the derived-rule table's `engineMd5`, `HAND_RULE_ENGINE_MD5` and `VERIFIER_SOURCE` (all re-measured on that tree). `git apply` it from the repo root. It also plants one pinned row in `wholeGameTools.test.js`'s "vanished problem" mutant, because the ER pin has no problem row once F3 is gone. |
| `patches/walkin-credit-collected-events.patch` | The rejected variant of F3: it judges a walk-in's AP side holding the events the closure collected on the walk. |
| `plants/p*.json` | The rules-checker-leftovers plants, copied unchanged from that report's evidence. |
| `plants/out/before.txt`, `after.txt` | `tools/plantrun.mjs` on origin/main 1d342997d8 and on this slice's tree (the same compiled rules document). |
| `walkins.txt` | `tools/walkinwitness.mjs` for each of F3's seven rows: the live AP rules (the member's own and every in-world crossing), the maze rule from the walking root, and each witness's end cell, owner and path. |
| `tools/plantrun.mjs` | Re-runs the plants against any tree (`--repo`), with no instrumentation. |
| `tools/walkinwitness.mjs` | The per-row walk-in witness (above). |
| `tools/pairfoot.mjs` | One level world's pairs under the owned-cells reading and the foothold rule. |
| `tools/leveltime.mjs` | Per-level certifier time with walk-ins on and off. |
| `tools/mapprint.mjs` | Copied from the rules-checker-leftovers evidence (a level's cells by owner). |

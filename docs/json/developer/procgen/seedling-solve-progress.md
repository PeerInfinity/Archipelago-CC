# The Seedling Solver's Progress Stream

What the Seedling solver reports while it solves: one hook, called at fixed points in the search, and a snapshot that holds a tree of the solver's goals and rungs, a tile map of the states it previewed, and its work counts. The solver half lives in `frontend/modules/seedlingDemo/solveProgress.js`. The worker → page transport and the `flashPanel` display belong to the JS arc and are built against this page. `scripts/procgen/probe-seedling-solve-progress.mjs` prints the stream of a real solve in node.

⚖ The user (2026-10-11), on the progress display: *"Both, plus extras"*: a tree with attempts, successes and rejection tallies on each node; a tile map with a count and an earliest-arrival tick per tile; and a work-budget meter. All three come over one channel and are shown live. (The rate was about once a second until 2026-10-17; it is now the setting `flashPanel.seedlingSolveProgressIntervalMs`, §7.)

## 1. The hook

| | |
|---|---|
| Install | `withSolveProgress(onProgress, fn, {pass?})` runs `fn` with the hook active. Nested installs restore the outer one, the same way `withSolveDeadline` works. `solveSegment({…, onProgress})` installs it for one segment. |
| Signature | `onProgress(site, peek)`. `site` is the name of the point that called. `peek()` builds a snapshot and returns it (or `null` before the first segment starts). |
| When it is called | Only at fixed points in the search: every deadline site (`DEADLINE_SITES`, coarse and fine, whether or not a deadline is installed) and the count points in §3, the heartbeat among them (§3.1). It is never called on a timer, and the solver never reads a clock. |
| Throttling | The caller throttles. The JS worker reads its own clock in the hook, and at most once per `progressIntervalMs` (the panel's setting `flashPanel.seedlingSolveProgressIntervalMs`: 1000, 250, 100 or 50 ms, default 100) it calls `peek()` and posts `{type: 'solve-progress', id, snapshot, final}` (§7). The interval is a ceiling: the hook runs only at the solver's own sites, so a long stretch between two sites posts nothing. |
| Cost | With no hook installed, each count point is one null check (`activeProgress !== null`). With a hook installed, the counts are kept, and `peek()` does the materialising. |
| Observation only | Every count is read from a value the solver had already computed. Nothing is read back. A hook that throws is ignored. With and without the hook, every plan, trace, record and verdict is byte-identical (§6). |
| Off unless subscribed | Nothing goes into the request stamp, and no committed artifact changes. |

A snapshot is a copy. It is plain JSON (structured-clone safe), built fresh on each `peek()`, so mutating it does not touch the solver or the next snapshot.

Where the JS arc installs it: `solveAnytime` runs one `solveSegment` per pass, synchronously. So `withSolveProgress(hook, () => solveAnytime(…))` in the worker covers every pass. Alternatively, `solveFromTape` can hand `onProgress` to `solveSegment`. Each `solveSegment` under the install is one **segment** (§2). `segment.index` counts them from 0, so a caller that knows its pass order can map the index to a pass name, or install with `{pass}` around each pass.

## 2. The snapshot (`v: 2`)

```
{ v: 2,
  seq,
  segment: { name, index, level, pass?, outcome },
  tree:    { key, role, label, attempts, successes, rejections: { <reason>: n }, rejectionKinds: { <kind>: n },
             active, children: [ … ] },
  tiles:   { level, tile: 16, cols, rows, cells: [ [col, row, reached, firstTick], … ] } | null,
  budget:  { asks: { <site>: n }, work: { <unit>: n } },
  lastWhy: { why, kind, key, name } | null,
  frame:   { key, target, stance: [col, row] | null,
             danger: { source, tick, kind, at: [col, row] | null } | null } | null,
  caches:  { stringPull: { hits, misses } | null,
             escapeCrossPass: { hits, crossPassHits, misses, stored, tripped, digestMoved, cap, bypassed } | null },
  churn:   { opened, succeeded, rejected, moved },
  heartbeat?: { at, count } }
```

`heartbeat` is present once the install has beaten at least once (§3.1). It is an optional field added under `v: 1`: a reader that does not know it loses nothing. `v: 2` (hammer-phase RK, the first Tier C slice) adds `rejectionKinds` on every node and `lastWhy`; every v1 field is the same bytes (§5, §6). Hammer-phase RK2 adds, within `v: 2`, the kind `precondition` and `lastWhy.name` (§5, "v2 additions (RK2)"). Hammer-phase TC2 adds, within `v: 2`, `frame` (§5, "v2 additions (TC2)"). Hammer-phase PR adds, within `v: 2`, the kind `soft-lock`, `caches` and `churn` (§5, "v2 additions (PR)").

### `seq`

How many times this install has called `onProgress`, counting the call in progress. It counts across segments and never resets within one install, so it strictly rises from one hook call to the next. Two `peek()`s inside the same call return the same `seq`. The page uses it to order snapshots and drop duplicates (the JS arc's request). It is a count of hook calls, not a clock.

### `segment`

| Field | Meaning |
|---|---|
| `name` | the tape name the segment solves (`solveSegment`'s `name`) |
| `index` | which top-level `solveSegment` under this install, from 0. Each anytime pass is one segment, and so is each pass of `twoPassSolve`. A segment nested inside another solve is a `segment` node in the tree, not a new index |
| `level` | the level the run stands on now: the run's level after the last driven tick, or the boot level before the first one |
| `pass` | present only when the installer passed `{pass}` |
| `outcome` | `running`, `solved`, `refused` (a `SolverRefusal`), or `threw` (any other error, a `PendingDeclaration` included) |

A new top-level segment starts a fresh tree, tile map and budget.

### `tree`

Nodes are keyed by **role**, not by call. Repeating a derivation at the same place in the tree updates the same node. `key` is the path of role keys from the root (`segment/goal#0/walk/climb/rung:kill/arm:chaser`), so it is stable across snapshots and unique in the tree.

| Field | Meaning |
|---|---|
| `role` | `segment`, `goal`, `walk`, `verb`, `climb`, `rung`, `arm` or `search` (§3) |
| `label` | the role's name: the goal's kind and target, the verb, the rung, the arm or the search phase. Aggregated nodes carry no per-call detail |
| `attempts` | the times the role was entered at this place |
| `successes` | the times it returned (a walk arrived, a rung produced a corridor or changed the world, a search found its certificate) |
| `rejections` | `{reason: count}`, the times it refused or threw, keyed as below |
| `rejectionKinds` | `{kind: count}`, the same rejections by **kind** (below). Each rejection has exactly one kind, so on every node the two sum to the same count. `v: 2` |
| `active` | the node is on the path the solver is working on now |
| `children` | in the order they were first entered |

`attempts − successes − Σ rejections` is the count still open (an active node) or **passed over**: a rung that was asked and did not apply (the PULL rung in a room with no lane silencer) writes no row, so it has neither a success nor a rejection.

**Rejection reasons** use the words the solver already wrote; no text is invented. In order:
1. an error's `code` (`HAMMER_SAFETY`, `STRIKE_BOUND_EXHAUSTED`) or a search's `bound` (`exhausted`, `deadline`, `expansions`, `horizon`, `start`);
2. a named code that the sentence leads with or puts in parentheses (`STANCE_REENTRY —`, `(LIGHT_REENTRY)`);
3. otherwise the sentence that decides. The walk's own label (`solverBot(<tape>) … : `) is dropped. The text is cut at the first ` — `, `: `, `; `, ` (`, `. ` or line break, every number becomes `#`, and it is capped at 96 characters.

Rule 3 is why the same reason met at two positions counts as one key: `breakablerock@#,# cannot be broken by this run`.

**Rejection kinds** (`v: 2`, `solveProgress.progressKind`). The key is a *reason*: two refusals of the same class at two different sentences are two keys, and the cut drops the sentence's tail. The kind is a *class*, from a closed list (`REFUSAL_KINDS`), each named with a word the solver already uses for it. It is read from the same payload as the key (the error, the refused rung's row, or the search result), but on the **verbatim** sentence, never on the cut key: a refusal raised after a deadline trip carries the solver's `deadlineClause` (`⏱ DEADLINE: …`) at its end, past every separator the key cuts at. The first rule that matches decides:

| Kind | From the solver's fields | From the verbatim sentence |
|---|---|---|
| `deadline` | a search's `bound: 'deadline'` | `⏱ DEADLINE`, `anytime deadline`, `caller's deadline`, `at the deadline`; PR: the bare word `deadline` (`planSwordDash`'s own report after a reached deadline) (checked right after `pending`, so a refusal after a trip is the deadline's) |
| `pending` | a `PendingDeclaration`, a refusal's `pending`, `levelRun`'s `undeclaredKillLock` (the two-pass loop's by-design first pass) | — |
| `danger` | `code: HAMMER_SAFETY`; `obstacle.kind: 'danger'` (the ARROWLANE and AXETIMING refusals); search bounds `start`, `window`, `death`, `approach`, `train` | `probes dangerous` / `probes DANGEROUS`, `was HIT`, `HIT at dwell`, `danger map forbids`, `UNBILLED DAMAGE`, `fires a spit before` (RK2) |
| `bound` | `code: STRIKE_BOUND_EXHAUSTED`; search bounds `expansions`, `horizon` | `UPPER BOUND`, `maxPerSegment`, `bound`; RK2: `bounded at` (the opener chain's `NESTED_OPENER_DEPTH`), `strategies for one goal` and `cleared … obstacle(s) and` (both `MAX_STRATEGIES_PER_GOAL`) |
| `exhausted` | search bound `exhausted`; a `clear-tag` refusal's `unresolved`, unless its words are a state gate's (`precondition`) | `no walkable` / `admissible` / `stance` / `stall` / `side` / `state` / `kill` / `strike` / `forced hit` / `corridor` / `path` / `cell` (RK2; `NO` too), `NO LIVE BODY`, `found nothing`, `none of`, `plans no corridor`, `left no corridor`, `every input from here is hit`, `EXHAUSTED` (*no REACHABLE stance* counts: one word may sit between `no` and the noun); RK2: `removed every body it could`, `would be the first one again` (`LIGHT_REENTRY`); PR: `failed to apply` (a registered strategy whose resolver resolved nothing, as its frontier sibling's *"no corridor … failed to apply"* already read) |
| `does-not-apply` | search bounds `body`, `dying`, `line`, `no-landing`; `clear-tag` reasons `wrong-level`, `cross-room-presser` | the QUESTION is the wrong one for the target: `question` (*"That is a KILL question"*), `STATIC census body`, `` `speed 0` ``, `is not a live body`, `is not a body` (RK2), `is dying`, `holds no`, `has no … tile`, `is not a presser`, `does not hold`, `resolves to NOTHING` |
| `precondition` (RK2) | `clear-tag` reasons `prerequisite`, `cannot-act`; an `unresolved` whose verbatim why carries one of these words | a **state gate**: the action is the right one, but the run or the world is not in the state it needs, whatever the search does: `the door cannot open in this state:` (the approach resolver's stable lead-in; never its predicate clauses), `only for a player holding`, `this run holds no` / `holds none` / `does not hold`, `with this run's bag`, `cannot be pushed` / `burned` / `opened` / `broken` / `struck by this run`, `the inventory has no … slot`, `has no weapon`, `holds no sword`, `holds NOTHING`, `is a SUB-ORDER`, `reachable only once`, `needs … discharged`, `plans from parks` (a crusher still charging), `until that solid is gone`, `does not act from inside a solid` |
| `already-true` | — | `already true`, `is ALREADY` |
| `unmodelled` | `obstacle.kind` `unmodelled-*` / `unbilled-*`; search bound `unmodelled`; `clear-tag` reason `no-verb` | `unmodelled`, `not modelled`, `does not model`, `unpriced`, `does not price`, `no strategy row`, `NOT REGISTERED`, `executor is registered`, `executor does not run`; RK2: `UNMODELLED`, `NOT registered`, `this run does not step`, `no choreography` (the crusher ordering search), `nothing computed the consequence` (the kill-lock ledgers) |
| `diverged` | `clear-tag` reason `not-written` | the run did not do what the plan said: `diverge`, `and the RUN rests`, `does not ARRIVE`, `does not land`, `never played` / `came to rest` / `armed` / `touched` / `ended` / `opened`, `still standing`, `still shut`, `is not open by`, `disagree`, `crossed to` / `from level`, `crossed a door`, `left level`, `press still down`, `is not dead` / `dying`, `still counted`, `is not in reach`; RK2, the executors: `never comes to rest`, `came` / `comes to rest at`, `the walk rests` / `settled at`, `does not settle`, `still frozen after`, `still open after`, `ticks without the`, `ticks of the … and no`, `is not complete`, `added nothing`, `as route step … requires`, `before the thrust`, `ticks after the thrust`, `left the player facing` / `at`, `did not fire`; PR: `is NOT latched in the live run` (the rope's pull) |
| `error` | any other thrown error that is not a refusal (a `SolverBotError` with no code, a module's own error, a `TypeError`) | — |
| `model-limit` (hammer-phase MODEL-LIMIT REFUSAL) | `obstacle.kind` `model-limit`: a `levelRun` `ModelLimit` (`modelLimit.js`, an honest "this run cannot place / cannot model this" limit, e.g. a WandShot meeting an Enemy-typed body the run holds no box for) that the solver NAMED under `SEEDLING_MODEL_LIMIT_REFUSAL` (OFF). Named where the solve's own advance first sees it, so every frame it unwinds through reads this kind, and a `SolverRefusal` at the outermost segment (outcome `refused`). OFF nothing carries this obstacle: the same throw is `error`, outcome `threw`, `lastWhy.name` `ModelLimit` | — |
| `soft-lock` (PR) | — | the sentence's own claim that the action would wedge the **game**: `is a soft-lock` / `is a SOFT-LOCK` (the Watcher's live Seed collected by a frozen box, `execTalk`; `levelRun`'s two Seed throws: a stance on the live Seed, and a plain Seed rebooting into a level with no `seed` object). Neither damage (`danger`) nor a missing state (`precondition`): the run arrived where it meant to, and going on from there is what the game forbids. Never the bare noun: `resolveTalkStrategy`'s *"… (a soft-lock), and N plan no corridor"* is a search that found no stance, and stays `exhausted`. Checked right after `already-true`; a plain `Error` that claims one is `soft-lock`, with its class in `lastWhy.name` |
| `other` | the residue: a refusal or row that no rule recognises | — |

The field rules come first (the deadline's sentence second), then the sentence's rules in the table's order. The search bounds (`BOUND_KINDS`) and the `clear-tag` reasons (`CLEAR_TAG_KINDS`) are read out of the solver's source by a gate row, so a bound or reason added later without a kind fails it. No rung or verb name enters a rule: a rung's refusals are classified by their own words, so a rung that exists only behind a fidelity switch (`axeTimingRung`, `arrowLaneCrossing`, `sealDoorApproach`'s `approach`) classifies the same ON or OFF. OFF, it is just absent. On the committed solves (L18's hammer room, L40's kill rung, L6's climb, L3's walk) every rejection has a kind and none is `other` (§6). Over the solver's whole source the rules are a census, not a proof. RK counted 75 of `solverBot.js`'s 365 refusal and rejection sites whose fixed words no rule named (on each site's first ~200 source characters), beside 41 wrappers whose sentence is another's (`${what}: ${why}`, `why = detour.why`), whose kind is the inner sentence's. RK2 reads each site's whole sentence (its literals joined) and names the families: 4 sites are left, and each is named in the RK2 report — one soft-lock (no kind is honest for it), one `planSwordDash` row that never reaches the tree, and two whose words match at run time but not in a static head (`as route step ${i + 1} requires`). PR reads every module of `solverBot.js`'s and `twoPassSolve.js`'s import closure (63 files with a site) and every **run-time spelling** of each site (each `${…}` expanded to each string literal inside it and to a value): only `solverBot.js` builds a `SolverRefusal`, so only its sentences can be `other`; the soft-lock takes its kind, and two sites RK2's head hid take theirs (`:16920`, whose head read `bound` off the variable `${bound}`, and `:23599`'s `failed to apply` branch). The run-time residue is 0; the PR report names each site.

⚠ **Not every kind the investigation listed reaches the tree.** `not-faster`, `leg-bound`, `stalled`, `crossing`, `shake-room`, `unpriced-hit` and the window `danger` are `planSwordDash`'s per-window rows (`row.kind`). A window rejected inside a dash plan is not a rejection of a tree node, and `planSwordDash` has no count point (§3). The deadline's `window` and `budget` are the JS arc's `limit.first`, which the tap knows and the solver does not. The solver sees only that its caller's `shouldStop` said yes, so its kind is `deadline`, and the first site that tripped is in the verbatim sentence (*first at `walk`*).

### `lastWhy`

The segment's **last** rejection, `{why, kind, key, name}`, or `null` before the first one (`v: 2`; `name` is RK2's, added after the other three, which keep their names and order).

| Field | Meaning |
|---|---|
| `why` | the rejection's sentence, **verbatim**: an error's `message`, a refused row's or a search's `why` (a search with no `why` gives its `bound`). Nothing is cut, masked or capped |
| `kind` | its kind (above) |
| `key` | the node it landed on: a refused rung's node, a search's leaf, or, for an error, the **deepest** frame it was thrown under |
| `name` | for a **thrown** rejection, the error's class as the error names itself (`SolverRefusal`, `PendingDeclaration`, `SolverBotError`, `Error`, `TypeError`, …), read off the error object, never its message; `null` for a refused rung's row or a search leaf, which are not errors. It keeps the class beside the kind: a thrown non-refusal whose words match a rule (the planner's *"no walkable tile path"*, an `Error`) takes that rule's kind, and `name` says it was an `Error` |

It is one object per segment, overwritten at each rejection, never a list, so the snapshot does not grow with the solve. An error that unwinds through several frames is one rejection. It keeps the deepest node, but its words are re-read at each frame, because they can grow on the way out: inside a segment that installed its own `shouldStop`, `withSolveDeadline` appends the deadline clause to a refusal raised after a trip.

### `caches` and `churn`

Two bounded objects of **counts** (hammer-phase PR, within `v: 2`), one per segment, recomputed at each `peek()`. Counts only, never ratios: a hit rate is `hits / (hits + misses)`, the view's arithmetic. Neither grows with the solve: each is a fixed set of integers.

| Field | Meaning |
|---|---|
| `caches.stringPull` | `{hits, misses}`: `botDriverV2.planWaypoints`' string-pull memo (`STRING_PULL_FAST`, ON by default). One ask is one point of the pull's `plannerObstacleAt` queries; a **hit** is a point already asked in the same `planWaypoints` call, a **miss** is computed. `null` until the memo is first asked in the segment, so it is `null` with the switch OFF (no memo is built) or when the segment plans nothing |
| `caches.escapeCrossPass` | the cross-pass escape cache (`solverBot.ESCAPE_CROSS_PASS_CACHE`, ON by default since the XC flip): what `ESCAPE_CROSS_PASS_CACHE_COUNTS` moved by during this segment. `hits` and `misses` are the lookups (`crossPassHits` is the hits stored by another pass's run); a miss is `stored`, or not stored because a deadline tripped during it (`tripped`), the run's state digest moved under it (`digestMoved`) or the scope is full (`cap`), so `misses = stored + tripped + digestMoved + cap`. `bypassed` counts the calls after a trip, which neither read nor store. `null` when the switch is OFF or no scope is in hand (below) |
| `churn.opened` | the frames opened under the segment's root (`goal`, `walk`, `verb`, `climb`, `arm`, a nested `segment`) |
| `churn.succeeded`, `churn.rejected` | the frames closed by returning, and by a rejection (an error unwinding through several frames closes each). On a closed segment `succeeded + rejected = opened` |
| `churn.moved` | the times a climb's cursor moved: a rung began, or a row moved the cursor to another rung or onto an arm |

What churn measures: how often the solver abandons a path and takes another. `rejected / opened` is the share of frames it gave up on, and `moved` is the ladder's rung-to-rung traffic. A rung row, a search leaf or a refused rung's own rejection opens no frame and is not in it (the tree's `rejections` count those).

Both are read after the solver computed them. The string-pull count is one line in the memo behind `activeProgress !== null`. The escape cache's counters are handed in once at the segment's start (`solveProgress.progressCaches(counts)`; the first call wins) and subtracted at each peek. Neither calls a hook, asks a `shouldStop` or counts work.

**Who hands the escape counters in.** `solveSegmentUnder`, in one line beside `progressReaders`: `progressCaches(ESCAPE_CROSS_PASS_CACHE.enabled && activeEscapeScope !== null ? ESCAPE_CROSS_PASS_CACHE_COUNTS : null)`. It landed with the XC flip, once XC's "ON is OFF" rows (`escapeCrossPassCache.slow.test.js`) compared the progress stream without `caches` (a member that reports the switch differs by design). The first call in a segment wins. An installer's hook at site `segment` runs before that line, so an installer that calls `progressCaches` there overrides the solver's hand-in.

### `frame`

The **active frame's detail** (hammer-phase TC2, within `v: 2`): what the frame the solver is working in now is aimed at, for the tile map to mark. It is the innermost open frame that has detail. It is `null` when no open frame has any: before the first climb, verb or strike, on a plain walk, and on every segment's final snapshot (a closed segment has no open frame). It is one object, recomputed at each `peek()` and overwritten as the active path moves. It is never a list and never aggregated.

| Field | Meaning |
|---|---|
| `key` | the frame's active node: for a climb, its cursor (the rung or arm it is on, `…/climb/rung:kill/arm:chaser`); for a verb or an arm, its own node. It is always an `active` node of the `tree` it rides with |
| `target` | the id the frame acts on, in the solver's own trace word (`strategy.target`): a body (`puncher@128,624`, `spinner@48,96`), or for a frontier verb its obstacle (`lock@144,112`); a rope for the PULL rung. `null` when the frame has none (the AVOID and TIME rungs) |
| `stance` | `[col, row]`, the tile of the stance the frame's derivation chose: a kill or bait rung's stance, a light arm's pole stance, a verb's resolved stance, or the press arm's strike cell. Same tiles as `tiles.cells` (`col = floor(x / 16)` of the player's point). `null` when none is chosen yet |
| `danger` | the danger blocking the corridor, for a climb: the walk probe's hit that opened it (`probeCorridor`). `null` for a frame with no climb (a verb, the press arm) |
| `danger.source` | the probe's first source id: the same id as the trace row's `obstacle.id` |
| `danger.tick` | the absolute run tick of the previewed sample that met it |
| `danger.kind` | `forecast` (a body stepped or carried to that tick: an arrow, a chaser, a spinner, a spit, a bomb's blast), `volume` (a static volume: a hazard's census volume, a static enemy, a crusher, a lethal tile or pit, an armed lane), or `phase` (a chain's or beam's rect, or an axe's blade, at that tick). It is read off the source's own fields (`phase` / `axe`, then `kind`), never by asking the probe again |
| `danger.at` | `[col, row]`, the tile of the sample that met it |

Which frames carry which values:

| Frame | `target` | `stance` | `danger` | Written where (`solverBot.js`) |
|---|---|---|---|---|
| a climb (`climb`, its cursor) | the rung row's `target`; the chaser arm's hunted body as soon as it is chosen | the rung row's `stance` | the climb's `hit` | `climbLadderUnder`'s head; `rowFor`'s `extra` (via `progressRow`); the chaser arm, after `interceptOrder` |
| a frontier verb (`verb:*`) | `plan.obstacle.id` | `plan.resolved.stance` | — | after its `progressEnter` |
| the press arm (`arm:press`) | the strike's body (`plan.id`) | the strike's cell | — | where `execKillByPressOnce` adopts a strike (the seeded and approach strikes, and each derived one) |
| a walk, a goal, a search | — | — | — | — |

A climb's `target` and `stance` belong to its rung: they reset to `null` when the cursor moves to another rung, and the climb's `danger` stays. Every value is one the solver had already computed, and `solveProgress.progressFrame` only copies it. Like the count points, each site is one line behind `activeProgress !== null`, and it calls no hook, asks no `shouldStop` and counts no work.

### `tiles`

The map holds the **previewed player states** of the level the solver previewed in most recently. `null` until the first preview.

| Field | Meaning |
|---|---|
| `level` | the level these cells are in. A segment keeps one map per level, and the snapshot carries the most recent one |
| `tile` | 16 (px), the A* tile |
| `cols`, `rows` | the level's size in tiles (`world.width`, `world.height`) |
| `cells` | `[col, row, reached, firstTick]`, sorted by row then column, only for tiles reached at least once. `col = floor(x / 16)`, `row = floor(y / 16)` of the player's point |
| `reached` | how many previewed states fell in the tile, summed over every preview so far |
| `firstTick` | the earliest **run tick** (`ticksCompleted`, the clock dead frames advance too) of any previewed state in the tile. It can only fall |

**Why the previewed state.** It is the solver's search unit everywhere. Every corridor is certified by previewing it (`previewWalk`), and so is every dodge stall, detour candidate and dash window. The press kill's escape and approach searches step real states too (`spaceTimeReach`). Both are already computed with an absolute tick: `previewWalk`'s samples carry `{x, y, tick}`, and `spaceTimeReach`'s index `i` is the player at the top of tick `ticksCompleted + i`. So the count costs no simulation. The other two candidates were weaker. A `spaceTimeReach` expansion alone would leave plain walks blank, because only the hammer searches use it. The driven ticks are the plan, not the search.

### `budget`

| Field | Meaning |
|---|---|
| `asks` | `{site: n}`: how many times each deadline site's ask point was reached, coarse and fine, with or without a deadline. ⚠ The three hammer sites (`hammer-escape`, `-approach`, `-fight`) and `time` are asked from inside a search, which is handed a `shouldStop` only when a deadline is installed. Without one, they never appear here |
| `work.shouldStop` | the calls made to the caller's `shouldStop`. **This is the JS arc's work unit** (`jsRuntimeSolver.createWorkClock` ticks once per call), so under the page's budgeted pass it is the work spent by this segment. 0 with no deadline installed |
| `work.ticks` | ticks the segment drove (`advance` calls, including any a rewind later discarded) |
| `work.previews`, `work.previewStates` | `previewWalk` calls, and the samples they returned (the tile map's input) |
| `work.searchStates` | states the space-time searches kept (`spaceTimeReach`'s `nodes`), the tile map's other input |
| `work.expansions` | the space-time searches' expansions (`spaceTimeReach`'s, and `deriveFight`'s own queue) |
| `work.waypointsPlanned`, `work.replans`, `work.dashesPressed` | the segment's own counters, the same numbers its result reports |

`budget.limit` is not written by the solver: the budget belongs to the caller (`budgetWork`, `upgradeWindowWork` in `solveAnytime`). A page that wants a meter adds `limit: {shouldStop: budgetWork}` to the snapshot it posts.

## 3. The count points

| Role / site | Where (`solverBot.js` unless named) | What one count is |
|---|---|---|
| `segment` | `solveSegment` → `solveProgress.progressSegment` | one `solveSegment` call |
| `goal` | `solveSegmentUnder`, the goal loop | one goal of the list, keyed `goal#<index>`. A goal stays open until the next one starts or the segment ends |
| `walk` | `walkTo` (a wrapper around `walkToUnder`) | one walk to an aim. Stance walks nest under the verb, rung or arm that asked for them |
| `verb` | `walkToUnder`, the frontier branch | one frontier strategy applied (`verb:shove`, `verb:kill`, …): its stance walk and its executor |
| `climb` | `climbLadder` (a wrapper around `climbLadderUnder`) | one climb of the combat ladder |
| `rung` | `climbLadderUnder`: a marker at each rung's start, and `rowFor` | one rung asked. The rejection is the refusal the next rung's row carries (`refused.why`), or the climb's last `considered` reason when it exhausts |
| `arm` | `rowFor`'s `extra.arm` (`light`, `static-sword`, `press`, `chaser`); `execKill` (the frontier kill's `press` and `chaser` arms, counted at the caller) | one arm tried |
| `search` | `pressEscapeOnce`'s `traced` (`escape-<phase>`); `deriveApproach` (`approach`); `deriveFight`'s `done` (`fight`) | one space-time search. Its `bound` is the rejection |
| `preview` | `previewWalk`'s return | one walk preview (the tiles) |
| `heartbeat` | `previewWalk`'s `combatBefore`; `deriveKillByChaser`'s `scoreAll` (§3.1) | every `HEARTBEAT_EVERY[at]`-th pass of a long loop. Emit-only: not an ask, not a work unit |
| a deadline site | `deadlineReached`, `fineDeadlineReached`, and the `walk` check every `WALK_CHECK_TICKS` driven ticks | one ask point reached |
| `done` | `progressSegment` | the segment's last call, after its outcome is known |

`frame`'s six setter lines (§2) are not count points: they call no hook and count nothing, and only record the detail a later `peek()` reads. Nor is `caches`' line in `botDriverV2`'s string-pull memo (`progressStringPull`, hammer-phase PR): it calls no hook, and only counts a hit or a miss for a later `peek()`.

Under C2 and the fidelity waves, no count point sits inside `spinnerFightForecast`, `spinnerForecastWithPress`, `deriveStrike`, `execKillByPress`, `execClearTag`, `pendingEarnedClears` or `planSwordDash`. Their callers count them.

### 3.1 The heartbeat (hammer-phase HB)

The sites above are where the solver's work changes shape, and some of its loops run long between two of them. On L40's kill rung (`r5-l40-part5` toward the totem part at (160,640)) the investigation measured 211 hook calls and 86 % of the solve in gaps over 100 ms, so a tap that posts at most once per interval had nothing to post on. The heartbeat is a count point inside those loops: `progressHeartbeat(at)` counts one pass of loop `at`, and every `HEARTBEAT_EVERY[at]`-th pass calls the hook with site `heartbeat`. The tap reads its own clock on that call and posts if its interval is due. A hook that ignores the site (or posts only at its interval) needs no change.

| `at` | Where | `HEARTBEAT_EVERY` | Why that N |
|---|---|---|---|
| `preview-sample` | `solverBot.js`: `previewWalk`'s `combatBefore`: its transit, stall and dwell loops each call it once a sample | 512 | a sample is ~45 µs on the 4-core cloud box (L40: 15,970 samples in ~0.7 s of preview) and ~3.5× that on the box the investigation measured: 512 samples are ~23 ms here and ~80 ms there, ~10 Hz |
| `kill-stance` | `solverBot.js`: `deriveKillByChaser`'s `scoreAll`, after each candidate's `planWaypointsOrNull` | 1 | one candidate's plan is ~130 ms here and ~450 ms there (L40 plans 20) |
| `plan-pull` | `botDriverV2.js`: `planWaypoints`' string-pull, before each `controllerPathClear` ask | 8 | an ask is ~3.3 ms here (881 over the L40 solve, ~73 % of each kill-rung gap): every 8th is ~26 ms here and ~90 ms on the investigation's box |

What it is not:
- ⛔ not a deadline site. It asks no `shouldStop`, is never counted in `budget.asks` or `budget.work`, and the solver reads nothing it writes. The JS arc's work units (the 640 / 85 budgets, the 300 s backstop) are the same with it as without.
- ⛔ not a clock. The count decides when it calls; only the hook reads a clock.
- With no hook installed, each site is one null check (`activeProgress !== null`) with a literal key.

`snapshot.heartbeat` is `{at, count}`: the loop that beat last, and how many beats this install has emitted.

⚠ **The planner's string-pull.** On L40, ~70 % of each kill-rung gap is one call to `botDriverV2.planWaypoints`, in its string-pull (`controllerPathClear`, 881 calls over the solve). One call cannot be split from the solver's side, so the two solver sites alone take the gap share only from ~80 % to ~63 % on the cloud box. The `plan-pull` beat inside that loop (added at HB's harvest; `planWaypoints` is shared, and the page's walker calls it with no hook, so it is one null check there) takes it to ~4–15 %. `solveProgressHeartbeat.test.js` pins `planWaypoints`' plan byte-identical hooked and unhooked. The report is `CC/docs/cloud-reports/seedling-hammer-heartbeat.md`.

## 4. A worked example

L18's hammer room is `r9-solve-18`'s staging, with the hammers phased to residue 21 (`hammerEscape.test.js`'s witness `hammer-a-l18-escape21`), solved toward the exit at (176,112). It runs under a deadline that never trips, with the fine checkpoints on (the page's budgeted pass):

```
node scripts/procgen/probe-seedling-solve-progress.mjs --tape=r9-solve-18 --goal=exit:176,112 --residue=21 \
    --deadline=never --every=200 --out=l18.jsonl
r9-solve-18 L18 hook=peek deadline=never run 1/1: 8278 ms — SOLVED 445 t (3 pass(es))
  answer 230dc0ff7300b9741e5559abc26ef70f · hook calls 1441 · snapshots 8 · final 1960 bytes · peek ms median 0.098 max 4.479
```

The solve takes three passes. Pass 1 discovers the kill lock and pass 2 measures it, so the third segment (`index: 2`) solves in 445 ticks, the witness tape's own length. Its final snapshot, with the cells cut to six (shown as v1 emitted it; v2 adds `"rejectionKinds"` beside each `"rejections"`, here `{}` everywhere but the last leaf's `{ "exhausted": 1 }`, and `"lastWhy"`: that leaf's verbatim *"depth first (deepest 35) and then breadth first: no state reachable from index 31 survives to index 37 …"*, kind `exhausted`):

```json
{ "v": 1,
  "seq": 1441,
  "segment": { "name": "r9-solve-18", "index": 2, "level": 19, "outcome": "solved" },
  "tree": { "key": "segment", "role": "segment", "label": "r9-solve-18", "attempts": 1, "successes": 1,
    "rejections": {}, "active": false, "children": [
    { "key": "segment/goal#0", "role": "goal", "label": "reach-exit (176,112)", "attempts": 1, "successes": 1,
      "rejections": {}, "active": false, "children": [
      { "key": "segment/goal#0/walk", "role": "walk", "label": "walk", "attempts": 1, "successes": 1,
        "rejections": {}, "active": false, "children": [
        { "key": "segment/goal#0/walk/search:escape-free", "role": "search", "label": "escape-free",
          "attempts": 1, "successes": 1, "rejections": {}, "active": false, "children": [] },
        { "key": "segment/goal#0/walk/verb:kill", "role": "verb", "label": "kill", "attempts": 1, "successes": 1,
          "rejections": {}, "active": false, "children": [
          { "key": "segment/goal#0/walk/verb:kill/arm:press", "role": "arm", "label": "press", "attempts": 1,
            "successes": 1, "rejections": {}, "active": false, "children": [
            { "key": "segment/goal#0/walk/verb:kill/arm:press/search:escape-free", "role": "search",
              "label": "escape-free", "attempts": 14, "successes": 13, "rejections": { "exhausted": 1 },
              "active": false, "children": [] } ] } ] } ] } ] } ] },
  "tiles": { "level": 18, "tile": 16, "cols": 12, "rows": 9,
    "cells": [ [6,1,13,135], [7,1,19,135], [1,2,14,1], [2,2,19,55], [3,2,12,55], [6,2,455,122] ] },
  "budget": {
    "asks": { "walk": 18, "hammer-escape": 37, "sword-dash": 9 },
    "work": { "shouldStop": 64, "ticks": 445, "previews": 411, "previewStates": 26472, "searchStates": 18362,
      "expansions": 10444, "waypointsPlanned": 1, "replans": 0, "dashesPressed": 6 } } }
```

How to read it:
- The walk met the spinner on its frontier. The frontier's admission ran one escape search (the `search` directly under `walk`), and the `kill` verb's press arm then ran 14 more. One of those was `exhausted`, and the strike went ahead uncertified (hammer-phase A3's preference).
- `shouldStop` 64 = 18 + 37 + 9, the three sites' asks. That is the work this segment spent in the page's unit.
- The map has 39 cells. Tile (6,2) was previewed 455 times, first at tick 122.

The same snapshot with `--deadline=none` differs only in its budget: no `hammer-escape` asks, and `shouldStop` 0. The answer digest is the same both ways.

A longer climb, for the tree's ladder shape: `r5-l40-part5`'s staging toward the totem part at (160,640) solves in 675 ticks. Its tree is `goal#0 → walk → climb → rung:avoid · rung:pull · rung:time · rung:bait · rung:kill → arm:chaser → walk`. Four rungs reject or pass over with the ladder's own words (*"the danger-forbidden corridor STILL probes dangerous at"*, *"no stance within puncher@#,#'s leash"*, …), and the kill rung's chaser arm succeeds.

## 5. What changed from the draft (v0)

| v0 | v1 | Why |
|---|---|---|
| `segment: {name, level, pass?}` | `+ index`, `+ outcome` | a solve is several segments (anytime passes, two-pass discovery), and `pass` is not the solver's to know. `index` lets the caller name the pass, and `outcome` tells the last snapshot from a stalled stream |
| `tree.key` | a path of role keys | unique in the tree and stable across snapshots, so a panel can diff two snapshots by key |
| roles segment → goal → rung → arm/strike-cycle | `+ walk`, `+ verb`, `+ climb`, `+ search`; no `strike-cycle` | the rungs belong to a climb, and climbs to a walk; frontier verbs are not rungs. The strike cycles live inside `execKillByPress` (C2's), so they are counted as the searches the kill makes |
| `tiles: {…}` | `| null`, and per level | there is nothing to show before the first preview, and a segment can cross a level |
| `budget.limit?` | not written by the solver | the budget is the caller's (`budgetWork`) |
| `budget.work` | named units, plus `shouldStop` | `shouldStop` is the JS arc's work unit, measured where it is spent |

### v1 → v2 (hammer-phase RK, 2026-10-18)

| Field | v1 | v2 | Why |
|---|---|---|---|
| `v` | 1 | **2** | the first Tier C field; later Tier C slices add fields to v2 without changing `v` again |
| `tree.*.rejectionKinds` | — | `{kind: n}` beside `rejections` | the reason key splits one class of refusal into one key per sentence and cuts away the tail. The kind gives the class, from a closed list read on the verbatim sentence |
| `lastWhy` | — | `{why, kind, key} \| null` | the verbatim sentence the key cuts down. One per segment, overwritten, so the snapshot stays bounded |
| `tree.*.rejections` and every other v1 field | | **unchanged, byte for byte** | pinned: the v1 projection of every segment's final snapshot (no `v`, no `lastWhy`, no `rejectionKinds`) has the md5 measured with the v1 emitter, on L18, L40, L6 and L3 (§6) |
| the S3 tap stamps (§7: `budget.spent`, `budget.limit`, `budget.wallBySite`, `budget.rate`, `request`, `best`, `progressAttempt`) | | **unchanged at v2** | they are the tap's, written on the posted copy; v2 does not touch the tap, the worker or the service |

No consumer gates on `v`: the view, the tap, the worker and the service read fields by name, so a v2 snapshot shows in the v1 view with the new fields ignored. The view half (kind tallies on each node, the last `why` line) is the JS arc's slice.

### v2 additions (hammer-phase RK2, 2026-10-18)

Additive within `v: 2` (`v` stays 2: no consumer gates on it, and a reader that does not know a field or a kind loses nothing).

| Field | before | now | Why |
|---|---|---|---|
| `REFUSAL_KINDS` | 11 kinds | `+ precondition`, after `does-not-apply` (`other` stays last) | a STATE GATE (the L113 door's 0-of-16 seals, the Witch's WAND, a key or a weapon the bag lacks, an opener not yet discharged) is not a search that ran out (`exhausted`) and not the wrong question (`does-not-apply`). `prerequisite` is the solver's word for one of them only (an opener to discharge first), so the kind takes the closest word for all of them, `precondition` (the solver's crusher module writes it as a field: `precondition: 'run.crushersParked'`) |
| `clear-tag` `unresolved` | `exhausted` | `exhausted`, or `precondition` when its verbatim why carries a state gate's words | `unresolved` is the resolver's generic outcome; the door's refusal reaches the tree wrapped in it |
| `clear-tag` `prerequisite`, `cannot-act` | `does-not-apply` | `precondition` | both are state gates by their own field |
| `lastWhy` | `{why, kind, key}` | `{why, kind, key, name}` | the thrown class beside the kind (`null` for a row or a search). `why`, `kind` and `key` are unchanged |
| the sentence rules | 75 static sites unnamed (RK's count) | 4 (RK2's fuller read: 42 → 4) | the families in the table above, each marked RK2 |
| every v1 field; RK's kind totals on the committed solves | | **unchanged** | the v1 projection md5s and the per-solve kind totals are RK's pins, unmoved. One pinned kind moved, by design: the real `sealDoorApproach`-ON row (L113's door), `exhausted` → `precondition` |

### v2 additions (hammer-phase TC2, 2026-10-18)

Additive within `v: 2`, for the same reason as RK2's.

| Field | before | now | Why |
|---|---|---|---|
| `frame` | — | `{key, target, stance, danger} \| null` at the top level | the investigation's hammer #2 / fidelity #6: what the active frame is aimed at, for the tile map. One object for the current frame only, so the snapshot stays bounded |
| `frame.key` | — | the active node's key | ties the detail to the `tree` row it belongs to |
| `frame.target` | — | an id or `null` | the solver's trace already writes it (`strategy.target`) |
| `frame.stance` | — | `[col, row]` or `null` | the tile map's own cells, so the view needs no second grid |
| `frame.danger` | — | `{source, tick, kind, at}` or `null` | a bounded summary of the climb's hit: one source (the trace's `obstacle.id`), never the source list |
| every other field of every snapshot | | **unchanged, byte for byte** | pinned: the md5 of every snapshot of a peek-at-every-call stream with `frame` dropped is the base's, on L18, L40, L6 and L3 (§6), and so are RK's v1 projection md5s and kind totals |

### v2 additions (hammer-phase PR, 2026-10-19)

Additive within `v: 2`, for the same reason as RK2's.

| Field | before | now | Why |
|---|---|---|---|
| `REFUSAL_KINDS` | 12 kinds | `+ soft-lock`, immediately before `other` (`other` stays last; the view's chips follow the list) | ⚖ the user (2026-10-18). RK2 left the Watcher's live-Seed refusal `other`, because no kind was honest. Two more sentences claim a soft-lock in their own words (`levelRun`'s plain `Error`s, `error` before) |
| the sentence rules | 4 static sites unnamed (RK2's count) | 0 at run time | `soft-lock`; `failed to apply` (`exhausted`), `is NOT latched in the live run` (`diverged`), the bare word `deadline` (`deadline`); RK2's two `as route step ${i + 1} requires` sites already matched at run time |
| `caches` | — | `{stringPull, escapeCrossPass}` at the top level | the two caches' hits and misses, as counts, for the view's rates; `null` per member with its switch OFF or no data. `escapeCrossPass` is handed in by the solver (`progressCaches`, above) |
| `churn` | — | `{opened, succeeded, rejected, moved}` at the top level | the active path's turnover, from the frames the emitter already opens and closes |
| every other field of every snapshot | | **unchanged, byte for byte** | pinned: RK's v1 projection md5s (now dropping `caches` and `churn` too) and kind totals, and TC2's stream md5 (`frame`, `caches` and `churn` dropped), on L18, L40, L6 and L3 (§6) |

## 6. Pins

`frontend/modules/seedlingDemo/solveProgressHeartbeat.test.js` covers the heartbeat (§3.1): `previewWalk`'s output is byte-identical with a hook and without, on solverBot.test.js's L6 room; on L18 and L40 the answer digest and the `shouldStop` count are equal with no hook and under the real tap at 1000, 100, 50 and 0 ms; `budget.asks` holds deadline sites only and sums to the unhooked `shouldStop` count; L40 beats at least 40 times; with no hook the heartbeat never runs; and every call site is one null check with a literal key. Its three mutants are named in its header.

`frontend/modules/seedlingDemo/solveProgress.slow.test.js` covers:
- byte-identity with and without a hook (a peeking hook and a silent one) on the L18 hammer room, an L40 climb and a plain walk;
- that roles are stable keys, that `tiles` counts never fall, and that `firstTick` never rises across a stream;
- that a snapshot survives `structuredClone`, and that mutating it leaves the next snapshot unchanged.
- **`v: 2` (hammer-phase RK).** On L18 and L40 under a deadline that never trips, the answer digest is equal hooked and unhooked, and the `shouldStop` totals (165, 167) and each segment's `budget.asks` are the values the v1 emitter gave. Unhooked, no kind is looked up (`kindEntered()` does not move). On L18, L40, L6 and L3, the v1 projection of every segment's final snapshot has the md5 the v1 emitter gave. Every node's kinds sum to its rejections, none is `other`, and each solve's kind totals are pinned (L18 `pending` 10 + `exhausted` 3, L40 `danger`/`bound`/`exhausted` 1 each, L6 `exhausted`/`bound` 1 each, L3 none; ≥ 15 rejections in ≥ 4 kinds). `lastWhy` is the thrown error's `message` on L18's refused first pass (`pending`, under the press arm), and a row of the solve's own trace on L40 and L6. It is always one `{why, kind, key}` object whose key is a node of its tree. `progressKind` reads a deadline clause at a sentence's end (the cut key cannot). Every search bound and `clear-tag` reason in the source has a kind. The three fidelity switches' rungs classify the same ON and OFF, never as `other`. `solverBot.js` never calls the lookup, and the lookup reads no deadline or clock. Its four mutants are named in its header.
- **v2 additions (hammer-phase RK2).** The real `sealDoorApproach`-ON refusal (L113's 0-seal door, clear-tag `unresolved`) is `precondition`, and its `lastWhy.name` is `SolverRefusal`. `lastWhy.name` per segment: L18 `Error` (`levelRun`'s undeclared kill lock), `PendingDeclaration`, `null` (the escape search's leaf); L40 and L6 `null` (a rung's row); L3 has no rejection. `lastWhy` keeps RK's three keys first, in order. A row per family reads one real sentence out of `solverBot.js` (its literals joined, each `${…}` filled) and pins its kind, so a reworded site turns red instead of falling to `other`. `prerequisite` and `cannot-act` are `precondition`; `unresolved` is `precondition` only by the door's lead-in (with any predicate clause after it), and the resolver's generic outcomes stay `exhausted`. Each family's sentence has the same kind under every rung name the solver writes, and the lookup reads no `.rung`. `progressErrorName` reads the error object, never its message. Its three mutants are named in the RK2 header.
- **`frame` (hammer-phase TC2).** On L18 and L40 under a deadline that never trips, the answer digest is equal hooked and unhooked, the `shouldStop` totals and `budget.asks` are RK's, and each segment's final `budget.work` is the base's, unit for unit. Unhooked, no frame is read (`frameEntered()` does not move). On L18, L40, L6 and L3, the md5 of every snapshot of a peek-at-every-call stream with `frame` dropped is the base's, and `frame` is `null` or one object of the declared shape at every snapshot, never a list: its key is an active node of its tree, its cells are two integers, and a danger's kind is `forecast`, `volume` or `phase`. Every segment's final `frame` is `null`. On L40's kill rung, the chaser arm's frame names a body of the room (`puncher@128,624`), a walkable stance tile (`[8, 38]`) and the trace row's danger, and the rungs below it carry that danger and no target. On L18, every press-arm frame is a strike the kill's record kept (its body and its cell), shown in the record's order. The danger's kind is read off the source's fields, over every source kind `dangerMap.js` writes. Every setter site in `solverBot.js` is one guarded line, and the setter reads no deadline, clock or probe. Its three mutants are named in the TC2 header.
- **v2 additions (hammer-phase PR).** `soft-lock` is immediately before `other`, and the earlier kinds keep their places. The Watcher's live-Seed refusal (RK2's re-pinned family row) and `levelRun`'s two Seed throws, read out of the source, are `soft-lock`, the throws with `lastWhy.name` `Error`; `resolveTalkStrategy`'s no-stance refusal, which names a soft-lock as the reason some stances were left out, stays `exhausted`. The sites RK2's instrument left or hid take their kinds (`:16920` `diverged` on both branches, `:23599`'s three branches `exhausted` / `unmodelled` / `unmodelled`, `deadline`, `:8959`'s filled sentence `diverged`). On L18 and L40 the answer digest, the `shouldStop` totals and `budget.asks` are RK's, hooked and unhooked; unhooked, no cache count is read (`cacheEntered()`). On L18, L40, L6 and L3, `caches` and `churn` are one bounded object of counts at every snapshot, never falling within a segment, and every closed segment closed every frame it opened. With the string pull ON (the default), L40's and L6's memo hits and misses, frames opened and cursor moves are non-zero. L18's two refused passes plan nothing (`stringPull` `null`), and the error unwinding them closes their frames as `rejected`. With the cross-pass cache ON (the default since the XC flip; the member handed in by the solver), L18's three segments' `escapeCrossPass` sum to the solve's own delta of the process-wide counters, field by field, with hits and cross-pass hits non-zero, `misses = stored + tripped + digestMoved + cap`, and the answer equal to the OFF one. With the switch OFF the member is `null`, and an installer's `null` at site `segment` wins over the solver's counters. The memo's count point is one guarded line, `solverBot.js` hands the escape counters in at exactly one line inside the segment's `if (activeProgress !== null)` block right after `progressReaders`, and the counters read no deadline or clock. Its six mutants are named in the PR header. `stringPullFast.test.js`'s OFF-vs-ON stream rows compare the stream without `caches`, and check that the member is `null` OFF and counted ON.

`scripts/procgen/probe-seedling-solve-progress.mjs --compare` checks byte-identity for any staging. `--hook=tap` solves under the JS worker's own tap and prints its posts and the time spent inside it.

The JS half (§7):
- `jsRuntimeSolveProgress.test.js` runs real solves through the real worker. With and without a subscriber the request is byte-identical, and so is the plan (the session's keys and the end digest). With no subscriber, no `solve-progress` message is posted. Posts are at most one per the envelope's `progressIntervalMs` plus the final one, and the final snapshot meters the attempt's whole `work`. At 100 ms and at 1000 ms the request, the plan, the end digest and each attempt's `work` (its `shouldStop` total) are identical; only the envelope differs. A stale solve's message never reaches a listener, and the envelope carries the fastest interval any listener asked.
- `solveProgressTap.test.js` covers the throttle on a fake clock at every listed interval, the clamp to the list, `peek()` only for a post, the meter's sum across segments, and the window stamp.
- `flashPanel/seedlingSolveProgressView.test.js` covers the view's incremental rendering over a recording DOM: one render per frame, no render while hidden (and a catch-up when shown), a canvas resize only on a size change with only changed cells painted, and the tree's rows diffed. It also covers Tier A (§7): the asks by site and the work counters, the active path and its climb depth, the rung reasons shown inline only on an active climb, and tile recency, which survives a redraw and starts over with a new segment or solve. And it covers what the view draws from `v: 2` (§7): the kind chips in `REFUSAL_KINDS`' order with an unknown kind after them, the refusals by kind counted once on a tree where a sum over every node gives more, the last why clamped from 900+ characters, every why written as text, and a v1 stream drawn byte for byte as before (the md5 of its DOM, measured before the change). And it covers what the view draws from `frame` (§7): each mark from a hand-built frame, the id-to-tile parse (a body, a lock, a rope, `tile:` and `pit:`), a glyph per kind with an unknown kind as `?`, the level guard, the clear on `null`, a redraw only on a change, and the outline on the one row whose key is `frame.key`. A frame-less stream (v1, v2 without stamps, and stamped) draws the stamps view's bytes: its DOM, every canvas fill and resize, and every node made, against md5s measured before the change. The in-app row `seedling-js-runtime-solve-progress-view` logs how many of a real L6 solve's posts carried a frame and asserts that its final frame is `null` with no mark left. It does not assert that a frame was posted: L6's frames are a short stretch between the 100 ms posts, so that is timing (0 of 8 posts on CI, 2 or 3 of 6 to 8 on a desktop). And it covers what the view draws from `caches`, `churn` and `soft-lock` (§7): each line from hand-built counts (the hit rates, a `null` member as `—`, the miss outcomes, `open`), a PR stream's DOM against measured md5s, the caches lines last in the meter whichever of them and the stamps came first, the lines emptied by a later snapshot without them, the soft-lock chip, kinds entry and last why in the danger colour and nothing else in it, and every note deep-frozen and unchanged after its render. Streams without the fields make no caches node, and v1, v2 and stamped streams still draw the md5s measured before. The in-app row asserts that the real L6 solve's final snapshot carries `caches` and `churn`, that both lines read the model's text of it with the caches last in the meter, and that the finished segment reads `open 0`.
- `flashPanel/seedlingSolveProgress.test.js` uses D1's real streams to cover ordering, the stale drop, the segment reset, collapse and the cap, the tiles, and the rule that `close()` unsubscribes.

- **The route (PANEL-ROUTE).** `solveProgressTap.test.js` pins `planRoute` (the order, the dropped duplicates, the cut at the first level change, each dash read from row `t − 1`, `[]` and `null`, and the thinning that keeps both ends) and the tap's stamping (one route per plan, `best`'s first three keys unchanged, `passRoutes` never naming `best`'s pass, each post its own copy, a `dashTicksOf` that throws costing only the route). Six mutants (its header's r1–r6) each red a row. `jsRuntimeSolveProgress.test.js`'s *PANEL-ROUTE* rows run the L6 and L4 worker legs with and without a subscriber. They pin the posted plans' bytes (`v8.serialize` of the plan, Maps and Sets included, wall-clock fields aside), every pass's answer, the work totals and the end digest as equal. They also pin the final post's `best.route` against the posted plan's own rows (the arrival first, the last tile on its level last, no duplicates, the boot level, every cell and dash a tile of the plan, inside the tile map) and the dash count against the solver's `dashesPressed`. A recorder that puts the presses on the plan reds the byte rows.

## 7. The JS half: the worker, the service and the panel

The JS arc's half carries the stream from the solve worker to the flashPanel and shows it there.

| Piece | File | What it does |
|---|---|---|
| The ask | `jsRuntimeSolveService.js` | `subscribeProgress(listener, {intervalMs})` returns the unsubscribe. While a listener exists, each solve started puts `progress: true` on the solve message's **envelope**, and beside it `progressIntervalMs`: the fastest interval any listener asked (a number, or a function read at that start), clamped to the list. The request itself is unchanged, so the plan is too. |
| The tap | `solveProgressTap.js`, installed by `jsRuntimeSolveWorker.js` | Only when the envelope asks: `withSolveProgress(tap.hook, () => solveAnytime(…))`. It reads the worker's clock and posts at most once per `progressIntervalMs` (`progressIntervalMs()` clamps the envelope's value to `SOLVE_PROGRESS_INTERVALS_MS`; absent means the default, 100 ms). It calls `peek()` only for a post, once at each segment's `done` (to bank that segment's work), and once after the solve for the **final** snapshot, which is posted just before `result`. |
| The stamps | the tap, on the posted copy | `budget.spent = {shouldStop}`: the attempt's work units, summed over its segments (each segment's `shouldStop` is banked at its `done`). `budget.limit = {shouldStop: budgetWork, window?}`. `window` is present only while it bounds the pass that is running (the `full` pass with a plan in hand). `segment.pass` is the anytime pass that is running. |
| Wall by site (S3) | the tap, on the posted copy | `budget.wallBySite = {'<from>→<to>': ms}`. Each hook call charges the gap since the previous call to the pair of sites it spans. The first gap starts at `start` (the tap is built just before the solve), and `finish()` charges the last one to `end`. It is summed over the **attempt**, like `budget.spent`: the tap does not `peek()` between posts, so it cannot tell segments apart. Every call is charged, posted or not, so the sum is the attempt's wall ms so far. It is read from the tap's own clock, and the heartbeat's site (`heartbeat`) is charged like any other, without touching `budget.asks`. |
| Rate and ETA (S3) | the tap, on the posted copy | `budget.rate = {unitsPerSec, toWindowMs?, toLimitMs?}`. `unitsPerSec` is `budget.spent.shouldStop` over the attempt's wall clock. `toWindowMs` and `toLimitMs` are the ms left at that rate to `budget.limit.window` and to `budget.limit.shouldStop` (0 once passed). Each is present only when its limit is. No ETA while nothing has been spent, and no `rate` at all at 0 ms. It is a wall-clock projection on this machine, never a budget: the budgets stay in work units. |
| The plan in hand (S3) | the tap, from `onPass` | `best = {ok, ticks, pass}`: the best answer so far (`solveAnytime`'s `best`, not the pass's own answer). `ticks` is the plan's length, or null for a refusal. It is absent until a pass has landed, and a skipped pass does not change it. |
| The route (PANEL-ROUTE) | the tap, from `onPass` | `best.route = {level, cells, dashes, thinned?}`: the tile path of the plan `best` names, after `ok`, `ticks` and `pass` (their bytes and order unchanged). Present only while `best.ok`. `best.passRoutes = {<pass>: route}`: the same for each other pass that landed a plan (never the pass `best` names); absent when there is none. The full rules are under *The route*, below. |
| The request (S3) | the worker (`requestIdentity`), posted by the tap | `request = {name, level, seamTime, goal, passes, budgetWork, windowAt, switches, attempt?}`, on the solve's **first** post only. `level` is the staging's boot level, `seamTime` is `staging.seam.time` (null when absent), and `switches` holds those of the five off-default stamps (`killLockBodies`, `contactFidelity`, `axeDodgeAskPerPreview`, `dashShape`, `dashOnlyWindow`; `SOLVE_PROGRESS_SWITCH_KEYS`) that the request carries. An empty `switches` means the defaults. The fields are read from the request the worker received, and nothing is written back. |
| The retry label (S3) | the service, on the envelope | `progressAttempt = {retry, budgets}` beside `progressIntervalMs`, only while a listener exists. The worker puts it into `request.attempt`, with `label` (`640 → 2560`, `attemptLabel`). The **caller** says which attempt a start is: `start(request, {attempt: {retry, budgets}})`. The wasm playback tells it on every start (`retry: 0`) and on every held retry (`retrySolve`: its retry count and every budget so far), and the JS runtime's solver tells it on each start (`retry: 0`) and, since `seedling-js-held-retry`, on its held retry (`retry: 1`, `[640, 2560]`). A told attempt wins, even when the retry's request was rebuilt from new objects. A caller that says nothing (a probe, a node row) gets the **recognition** instead: the same `staging` and `solverGoal` objects and the same `perTick` length as the start before, asked at a larger `budgetWork`, chained from the previous start whether that one was told or recognised. Anything else is `retry: 0`. The attempt is metadata: the request, its budgets and the plan are unchanged, and with no listener the envelope is too (`jsRuntimeSolveProgress.test.js`). |
| The routing | the service | `listener({solveId, snapshot, final})` is called only for the solve in flight. A message from a cancelled, superseded or answered solve is dropped and counted in `stats.progressDropped`. |
| The view | `flashPanel/seedlingSolveProgress.js` (the model), `seedlingSolveProgressView.js` (the DOM) | The view's mode is the panel's collapsible **Solver** section: open = `always` (shown), closed = `listen` (hidden, still subscribed); `off` (unsubscribed) is the panel's teardown. In `listen` and `always` the view subscribes to the JS page's service and to each wasm engine's service, and re-resolves them every second. `off` unsubscribes from all of them. Every accepted note also reaches the panel's progress line under the game (`SolveProgressLine`), open or closed. The section replaced the setting `moduleSettings.flashPanel.seedlingSolveProgressView` (`off`/`auto`/`always`) and its **Solve Progress** button (slice `seedling-panel-layout`, 2026-10-24): a saved `always` (or `true`) opens the section the first time, and the key is not read again. The rate is a second setting, `moduleSettings.flashPanel.seedlingSolveProgressIntervalMs` (1000, 250, 100 or 50 ms; default 100), which the view passes to each service it subscribes to. It applies from the next solve and covers both runtimes, since the wasm engines use the same worker service. |

**The route** (hammer-phase PANEL-ROUTE, ⚖ the user 2026-11-11: *"Panel route data"*). A tap stamp like S3's: `v` stays 2, and a reader that does not know `best.route` loses nothing.

```
best: { ok: true, ticks: 227, pass: 'full',
        route: { level: 4, cells: [[1,1],[1,2],[1,3],[1,4],[2,4],[3,4],[3,3],[4,3],[4,2]],
                 dashes: [[1,1],[1,2],[1,3],[3,4],[3,3],[4,2]] },
        passRoutes: { dashless: { level: 4, cells: [...], dashes: [] } } }
```

- **Where it comes from.** The plan's own per-tick rows, `plan.expected` (`{level, x, y, deaths}` after each tick; row 0 is the arrival), which `solveFromTape` records for every plan. The dash presses come from the same recorder (`recordingRun`). It reads `run.progress('slashInfo').state.slashDashed` before and after each advance, and a false → true change is a press: the test `solveSegment` uses for its own `dashesPressed`. It records them **only while a progress hook is installed**, and it keeps them in a WeakMap beside the plan (`jsRuntimeSolver.planDashTicks(plan)`), never on it. So the plan, its JSON and the clone the worker posts are the same bytes with progress on or off (`jsRuntimeSolveProgress.test.js`, *PANEL-ROUTE*). The worker hands `planDashTicks` to the tap as `dashTicksOf`.
- **`cells`.** `[col, row]` of each row's `(x, y)`, `floor(/16)`: the player's point on the tile map's grid (`tiles.cells`, `PROGRESS_TILE`). They are in order, with consecutive duplicates dropped. The first cell is the arrival's tile and the last is the last tile on `level`.
- **`level`.** The arrival's level (row 0). ⚖ **A plan that changes level keeps only the cells before its first change.** The tile map is the level the segment searched, and the view draws a route only on that level, so a second level's cells would land on the wrong room. For an exit goal the last cell is therefore the tile the player stood on before the exit tick: on L18 (exit at (176,112), tile (11,7)) the route ends at (10,7).
- **`dashes`.** The tile each press was made **from** (row `t − 1` for a press on tick `t`), on `level`, with consecutive duplicates dropped. A plan that presses none has `[]`. `null` means the presses were not recorded (a plan built without a hook installed). On the measured legs the recorder's count equals the solver's own `dashes.count` (L18 7, L40 3, L6 and L3 0) and the final segment's `dashesPressed` (L4 6).
- **The bound.** At most `ROUTE_MAX_CELLS` (256) cells. A longer route is thinned evenly to 256, keeping the first and the last, and says so: `thinned` is the count before. The largest measured is L40's kill-rung leg (679 ticks): 44 cells, 401 bytes. L18 gives 23 cells (209 B), L6 15, L3 16, and the worker's L4 kit leg 9.
- **The cost.** One `planRoute` per plan, in `onPass` (a WeakMap keyed by the plan, so a plan kept as `best` across passes is routed once): 6–31 µs on the measured legs. Each post copies the stamp (`structuredClone`) so no two posts share arrays. The recorder adds two `slashInfo` reads per driven tick, only under a hook.

The Tier B stamps (S3) are optional fields under `v: 1`: each is read from the tap's clock or from what the worker already holds, so a reader that does not know them loses nothing. The view draws them (*What the view shows from the tap's stamps*, below).

The meter reconciles two clocks. `budget.work.shouldStop` counts per segment, but the page's work clock counts per attempt, across every pass. So the meter shows `budget.spent` (the attempt's sum) against `budget.limit`, and marks the window when one is set. The tree and the tiles reset with each new `segment.index`. The final snapshot's `budget.spent.shouldStop` equals the attempt's `work` in its result (`jsRuntimeSolveProgress.test.js`).

The view drops a note of an older solve than the one it shows, and, within a solve, a `seq` older than or equal to the last (a repeated final is the exception). A finished subtree is collapsed until the viewer opens it, and the list is capped at `SOLVE_PROGRESS_TREE_CAP` rows. The tile map is one canvas, shaded on a log scale of the count, and hovering over a tile names its count and earliest tick. The header shows *last update N s ago*, because the solver reports only at its own sites: a quiet stretch shows as quiet.

**Incremental rendering** (⚖ the user, 2026-10-17; the faster rates depend on it). A note updates the view's state, and its show/hide lifecycle, at once. The drawing happens at most once per animation frame, so the notes that arrive within one frame are drawn once, as the newest state. A hidden view draws nothing, and draws the newest state when it is shown again. The canvas is resized only when the room's size changes, because a resize clears it, and only the cells whose colour changed are painted, one `fillStyle` per colour. The tree keeps its row elements and writes a row only when its text, colour, tooltip or key changed. `view.stats` counts the notes, renders, coalesced and hidden-skipped notes, resizes, cells painted and rows written.

**What else the view shows (Tier A, 2026-10-17).** These read only what a v1 snapshot already carries; the snapshot, the tap, the worker and the request are unchanged.
- **Asks by site.** Under the meter, the segment's `budget.asks`, the most asked site first, and their sum. Under a deadline the asks are the work units. The sum equals the segment's `work.shouldStop` at its end, and runs one ahead of it while an ask is in progress (D1's three streams).
- **The work counters.** The segment's other `budget.work` counters, in §2's order. `shouldStop` stays with the meter. A unit the view does not know is shown by its own name.
- **The active path.** One line above the tree: the active node at each step from the goal down, and the **climb depth**, which is how many `climb` nodes are on that path. A climb inside a kill rung's stance walk is depth 2. When nothing is active, the line says so (`finished` once the final note has arrived).
- **Rung reasons inline.** A rung whose parent is an active climb, and that has rejections, shows them in its row (`4× … · 1× …`, the most frequent first). Every row keeps them in its tooltip too.
- **Tile recency.** A cell whose count rose since the map was last drawn is painted in a second, gold palette, shaded by how much it rose. So the map shows where the search is now, on top of where it has been in total. The rise is the difference between two drawn snapshots of the same solve, segment and level. Redrawing the same snapshot keeps it, and a new segment or solve starts from nothing. The line under the map counts the cells that rose, and hovering over a tile names its rise.

**What the view shows from `v: 2` (2026-10-18).** It reads hammer-phase RK's two fields. A v1 snapshot has neither, so it draws exactly what it drew before.
- **Kind chips.** Each tree row shows its `rejectionKinds` as small chips (`danger 1`), between its counts and its inline reasons. They come in `REFUSAL_KINDS`' order (the view imports the list), and a kind not in the list still shows, after the listed ones, by name. A row with no rejections has no chips. The reason keys stay in the tooltip.
- **Refusals by kind.** One line under the active path: the segment's refusals by kind, **each counted once**. It is not a sum over every node, because a thrown error is tallied on every frame it unwinds through (L18's `levelRun` refusal sits on five nodes), and a climb that unwinds also tallies its rung and arm. Each node counts, per kind, only what its children do not already hold. That counts every rung-row refusal and search bound (no child holds them) and each error once, at the deepest node it was tallied on. It can undercount only where a frame's own refusal has the same kind as refusals its children took and survived.
- **The last why.** Under that line: `last why: ‹kind› at ‹key›: ‹why›`, clamped to one line of 200 characters with an ellipsis. The tooltip holds the whole sentence, and a click opens or closes it. `lastWhy: null` draws no line. Fields the line does not name are ignored. Every why, key and kind is written as text, never parsed as HTML.

**What the view shows from the tap's stamps (2026-10-18).** It reads S3's Tier B stamps above. A snapshot without them draws exactly what it drew before: the lines are added on the first snapshot that carries one.
- **The request.** One line under the header: the tape name, the boot level, `seamTime` (when the staging has one), the goal kind and the passes, then the off-default `switches` (nothing when `switches` is `{}`, the defaults) and the attempt (`request.attempt.label`, with `retry N` for a held retry). The tap stamps the request on the solve's first post only, so the view keeps it for the rest of that solve and forgets it when a new solve starts.
- **The plan in hand.** Under it: `best: ok · N ticks (pass P)`, `best: refused (pass P)`, or `best: none yet`. The pass is `best.pass`, the pass that found the best answer so far, not the pass running now.
- **The rate and ETA.** Beside the meter, under its own line: `N units/s · ≈ T to window · ≈ T to limit`, read from `budget.rate` as written, never recomputed. Each ETA appears only when the tap wrote it (the window's only while it bounds the pass), and `0` reads `reached`. With nothing spent there is no line.
- **Where the time went.** Under that: `wall by site (this attempt): …`, the `from→to` pairs with the most wall first, in ms or s, and `Σ`, the sum over every pair, which is the attempt's wall so far. It is per attempt, unlike the asks below it (per segment). The line lists the first six pairs and counts the rest; its tooltip lists them all. It is clipped to one line, so its changing numbers never change its height.
- Every line is written only when its text changes, and solver text is written as text only.

**What the view shows from `frame` (2026-10-18).** It reads hammer-phase TC2's `frame` (§2). A snapshot whose `frame` is absent or `null` draws exactly what it drew before: the marks are added on the first snapshot that carries one.
- **The marks.** While `frame` is not `null`, the tile map marks the **stance** tile (a cyan square), the **target** (a white cross) and the **danger** (an orange box at `danger.at`, the tile where the corridor met it, with a glyph for its kind, `»` forecast, `■` volume or `◐` phase, and its source id beside it). A kind the view does not know draws `?`, and fields it does not know are ignored. The target is drawn at the tile its id names: a `tag@x,y` id (a body, a lock or a rope) at `[floor(x / 16), floor(y / 16)]`, which is the census placement, not the body's live position; a `tile:col,row` or `pit:col,row` id is already a tile; an id with neither (`tile:Stone`) draws no cross. A mark outside the room is not drawn.
- **The row.** The tree row whose key is `frame.key` is outlined. That is the frame's active node, which can be an ancestor of the deepest active node (§2).
- **The line.** Under the map, the same in words: `frame: stance (c,r) · target ‹id› at (c,r) · danger ‹glyph› ‹kind› ‹source› at (c,r) t‹tick›`.
- **The level guard.** The marks are drawn only when `tiles.level` equals `segment.level`, because a crossing can leave the map one level behind. Otherwise the line says the map is another level, and the row is still outlined.
- A `null` frame clears the marks, the line and the outline. The marks are on a second canvas over the map, so the cells' incremental painting is unchanged, and they are redrawn only when what they show or the map's size changes. `view.stats` counts the notes that carried a frame (`framesReceived`), the renders that marked one (`framesMarked`) and the marks canvas's redraws (`marksDrawn`).

**What the view shows from `caches`, `churn` and `soft-lock` (2026-10-20).** It reads hammer-phase PR's additions (§2, §5). The snapshot, the tap and the worker are unchanged: the solver hands the escape counters in itself (`progressCaches`, above), so the view calls nothing and reads only what is posted. A snapshot without `caches` and `churn` draws exactly what it drew before: the lines are made on the first snapshot that carries either.
- **The caches.** At the end of the meter: `caches (this segment): string-pull H hit / M miss (P% hit) · escape cross-pass H hit (C cross-pass) / M miss (P% hit) [stored …, tripped …, digest moved …, cap …] · bypassed B`. The emitter posts counts only, so the view computes the hit rate, and leaves it out when nothing was looked up. The cross-pass hits, the miss outcomes and the bypassed calls are listed only when non-zero. A `null` member (its switch OFF, or nothing asked in the segment yet) reads `—`.
- **The churn.** Under it: `churn (this segment): opened N · succeeded N · rejected N (P% of opened) · open N · climb moves N`. `open` is `opened − succeeded − rejected`, the frames still open, so a finished segment reads `open 0`. A field that is not a count is left out, along with anything derived from it.
- **`soft-lock` in the danger colour.** A `soft-lock` refusal says the action would wedge the game, not that the search failed. Wherever the view draws a kind, `soft-lock` is in the frame view's danger orange: its chip on a tree row, its entry in the refusals by kind, and the last why when that is its kind. The kinds line stays one text write when no soft-lock is listed.
- A later snapshot without the fields (a v1 solve after a v2 one) empties both lines. Each line is written only when its text changes.

**What the open view costs** (`probe-seedling-solve-progress.mjs --hook=tap`, node, 2026-10-11, on an 8-core box at load average ~14). The time spent inside the tap (its clock reads, peeks and one `structuredClone` per post) was 0.15–0.21% of the L18 hammer solve (23–43 posts and 26–46 peeks over 22–43 s) and 0.02–0.04% of the L40 climb (37–43 posts over 102–123 s), in two runs each. The answer digests matched the no-hook runs. The solver's own counting under an installed hook is D1's measurement. A wall-clock A/B on that box is noise: the same L18 solve with no hook took 19.9 s in one run and 45.2 s in another.

**The ahead chain: when it stops, and when it starts again** (2026-12-15). `solveAheadCore.js` (`createSolveAhead`) solves the rooms of the bot's route one after another, each from the request and plan of the room before. An ahead plan is used only when its request equals the one the game really sends (`requestDiff`), so nothing below can change a plan, only how often one is ready.

The chain **stops** (`state` `'stopped'`, `stopReason`) when the solve of the bot's room gives no plan, when an ahead solve gives none, or when no request can be predicted for the next room. The common case is the last one: after a check, the chain can start from the plan that has just finished, which does not lead to the next room.

A stopped chain **starts again at the bot's next live solve** (⚖ the maintainer 2026-12-15, slice `seedling-js-chain-resume`; counter `stats.resumed`, event `{type: 'resumed', level}`). All of these must hold:
- It is a first ask, not a held retry.
- It is in the room of the route's first goal, and the route has more rooms after it.
- No finished ahead plan is still unused. Such a plan may still fit: the JS page can ask once as a continuation before the arrival that takes the plan. A plan leaves by being used, discarded as not matching (the chain restarts there anyway), passed, or replaced with the route, so it never holds the stop for good.

There is at most one restart per ask and none from the timer, so a room that stops the chain every time is tried ahead again only when the bot asks again. No ahead solve of the chain's rooms is running at a stop, so a restart cancels nothing. With no route, or after stop, reset or a new world, the chain is idle, not stopped, and only a new route starts it.

⚠ The chain cannot tell who asked: with a bot route still set, a click-to-walk solve in the route's first room can restart it. That costs ahead work only.

Pins: `solveAheadResume.test.js` (with its mutation list).

### The watcher view (2026-11-11)

⚖ the maintainer (2026-11-11, the readability design of session `seedling-solver-panel-readability`): the view above is hard to read for someone watching the bot play. The Solver section now opens on a **watcher view** (`seedlingSolveWatch.js`, the model; `seedlingSolveWatchView.js`, the DOM), and everything above (every line the view drew) sits **unchanged** under a closed **Developer details** (`<details class="flash-panel-solve-details">`). The developer view's DOM is byte-for-byte what it was, so its pins hold. The watcher view reads only what the stream already carries: the solver, the tap, the worker and the stream are unchanged. Top to bottom:
- **The headline** (`headlineOf`), coloured by phase: running (cyan) *Planning a route on level 12 to the exit…* with *A route is already in hand (561 ticks). Now looking for sword-dash shortcuts.*; solved (green) *✓ Solved in 1.4 s* with *Found a 328-tick route (10.9 s of play) with 33 sword-dashes, 233 ticks faster than the plain walk (561).*; gave up (orange) *✗ Gave up after N s* with *Couldn't find a safe way to the exit on level 6.* A solve is **solved** when its final note has a plan in hand (`best.ok`) or a solved last segment, so a full pass cut by its window still reads solved. The level is the request's boot level (`segment.level` moves with the run). The elapsed time is `budget.wallBySite`'s Σ, or the page clock from the solve's first note to its last. The progress line under the game (`SolveProgressLine`) writes the same sentence: `‹head› · ‹sub›`, or `solver: no solve yet`. While the solve runs, the time since its last update follows the headline: `‹head› · last update N s ago · ‹sub›`. The view's feed redraws it once a second, because the solver posts only at its checkpoints, which can be tens of seconds apart.
- **The pass stepper** (`passStepsOf`): one step per pass in `request.passes`. `✓ 1 · Plain walk · 561 ticks` (done; once finished, `· used` or `· not used`), `● 2 · With dashes · searching` (now), `2 · With dashes · not tried` (never ran), `✗ 1 · Plain walk` (failed; `· out of effort` when its refusal was `deadline`). The ticks of each pass are the plan `best` held while `best.pass` was that pass, so the view remembers them across notes (`observeWatch`).
- **Trying now** (`tryingNowOf`), while running: the active path's deepest node in words (a rung `time` is *waiting for an opening*, a walk in the full pass *a walk, with sword-dashes allowed*, …), with *near (c, r)* from `frame.stance`. When the stream carries a `frame.label` (the hammer planner's optional follow-up), it is used verbatim.
- **The effort bar** (`effortOf`): the meter relabelled, *Search effort 108 of 640*, the window captioned *dash search stops at 85* (after the solve, *stopped at 85 (kept what it found)* when it reached it), the elapsed wall time, and *≈ T left at most* (`budget.rate.toLimitMs`) **only while running**. A gave-up solve that spent its budget says *budget used up* in orange.
- **The map**: the room's tiles in the JS runtime page's own ink (`rectPalette.js`, from the page's `view().world` on that level; on the wasm path there is no JS world and the map has no room), the searched cells over them (gold: rose since the last drawn update, only while running; red: searched), the stance (cyan, while running), the goal ✕ (the goal node's `(x,y)`), and, on a gave-up `danger` refusal, ⚠ on the blocker's tile (`frame.danger.at`, the last one the solve showed). **The route** (slice `seedling-solver-panel-route`, the design's "Room + route"): the plan in hand, `best.route` (`routeOf`), as a white line through the centres of its cells, dashed while running and solid once the solve is final. A gold ◆ with a dark edge sits on each dash press's tile (`dashes`; none when it is `[]` or `null`). The other pass's route (`best.passRoutes`, never `best.pass`'s own) is drawn faint and dotted under it, so a solved L12 shows the plain walk beside the dashing route that replaced it. Each route is drawn only when its `level` equals the map's `tiles.level` (`mapRoutesOf`), because a route on another level would land on the wrong room. The legend names what is drawn: *white dashes: the route in hand* or *white line: the final route*, with *(simplified from N points)* when the tap thinned it (`thinned`), *gold ◆: a sword-dash*, and *faint: the plain walk pass's route*. Only well-formed cells are drawn, and a marker outside the map is skipped.
- **The why box** (`whyOf`), on a gave-up solve only (a solved solve's refusals were dropped options; they stay under the details): `Why:` and a template sentence per refusal kind (`WHY_TEMPLATES`, one per `REFUSAL_KINDS` entry; an unknown kind reads as `other`), with a place for a `danger` refusal (the blocker's tile and source) or a kind about a place (`PLACE_KINDS`: the frame's stance or target). Under it, `‹kind› at ‹key› · show solver text ▸`; a click shows the raw `lastWhy.why`, written as text.
- Plans are counted in **ticks**, the solver's own unit, and the solved sentence adds the game time at 30 ticks a second (*10.9 s of play*); elapsed and ETA are wall seconds.

The watcher view hears every accepted note (the developer view's `onState`, beside the progress line), keeps its memory at once, and draws at most once per animation frame, only while the section is open. Its pins are `seedlingSolveWatch.test.js`; its route rows pin `routeOf` present, absent and on another level, `thinned`, the ◆ markers and the line's dash pattern by phase, and the header's mutants m8–m11 each red one.

### Following the solver, and how far ahead it is (2026-12-15)

⚖ The maintainer (2026-12-15, slice `seedling-solver-follow-ui`): the Solver section always shows the solve running now, in whatever room it is, and says how many levels the solver is ahead of the bot. This replaces the rule of 2026-12-14 (slice `seedling-solve-ahead-ui-handover`: the section showed the solve of the room the bot was in, and switched to an ahead solve when the bot adopted its plan). That rule is now what the button **Show the bot's level** holds the section on.

- **What the view hears.** The panel's feed (`FlashPanelUI._solveFeedServices`) adds each runtime's ahead service (marked `isAhead`, so its notes come tagged `ahead: true`) to the live ones. Stop and "a solve in flight" still read the live services alone. The view re-checks its services on every chain event, so it is listening before the first ahead solve starts.
- **Which solve is shown** (`seedlingSolveHandover.js`, DOM-free; `shown(facts, {held})`). *Following* (the default): the live solve while one runs (the bot is waiting for it), else the ahead solve running now, else the last solve that ended. A cancelled solve sends no final note, so "running" also asks its service (`busy`, and that its `currentSolveId` is this solve). *Held*: the live services' newest solve, or the ahead solve the bot's room adopted. The button's state is kept in memory only: it survives a closed section, a room change, stop, a new world and a runtime swap, and a reloaded page follows. The line under the game always follows the solver, also while the section is held.
- **A solve's room** (`stateLevel`) is the chain's word for an ahead solve (its `solving` event), else the level its search covers, its plan's arrival level, and last the request's level: that one is the session's BOOT level, an earlier room on a continuation. The headline names the same room.
- **The first line and the count** (`solverPosition(facts)`, one pure function over the chain's `goals`, `entries`, `state` and `stopReason`). The count is the finished plans (`ready` entries) in a row after the bot's room. The bot's room is the last `consumed` entry, else the route's first goal; once the bot has crossed and not asked yet, it is one entry further on, so the number drops once at a crossing and never comes back up. A room visited twice counts twice; logical links never become goals; an entry being solved or refused is not counted; a discarded plan leaves 0. A finished plan can still be discarded at arrival: the number is "plans ready", not a promise.

| state | first line |
|---|---|
| solving ahead | *3 levels ahead of the bot (bot in level 39). Solving level 46 now.* |
| solving the bot's room, or the bot waits for a running ahead solve | *Solving the bot's level (39) now. The bot is waiting.* |
| a route in hand, nothing being solved yet | *0 levels ahead of the bot (bot in level 39).* |
| the whole route planned, up to a check | *… Every level up to the next check has a plan.* |
| the whole route planned, and it does not end at a check | *… The whole route has a plan.* |
| the next check is in the bot's room | *The next check is in the bot's level (39), so there is nothing to solve ahead.* |
| the chain stopped | *… Solving ahead stopped at level 48: no plan was found in time.* (any other reason: *… stopped at level 48.*) |
| no route | *The bot has no route, so nothing is being solved ahead.* |

- **The line under it** (`.flash-panel-solve-source`). Following, in order of precedence: the discarded ahead plan (*The plan solved ahead for level 40 did not match the game (differs at: …), so it is being solved again here.*, until the in-room solve ends); *Solving ahead (started while the bot was in level 39). The bot waits for this solve.*; the two "not recorded" forms, for an ahead solve that started before the panel listened; *Last solve: level 46. Nothing is being solved now.* Held (`handoverLine`): the discard and waiting lines, *Solved ahead while the bot was in level 39.* for an adopted plan, and *This is level 39's solve. Level 40 has no solve yet.*
- **The map.** A room the bot is not in is drawn from the page's level record (`seedlingRoomSketch.js`: `buildLevelWorld` with nothing cleared, the model loaded on first use) under the caption *Level 46 as it first loads (the bot is in level 39).* The wasm page has no room tiles, so it has no caption.
- **Nothing jumps.** With a chain, the empty rows keep their height, the button keeps one width, and the map's box and the text rows keep their tallest height for `MAP_HEIGHT_HOLD_MS`: many ahead solves take under a second. The chain tells of a discard before it drops its own entries, so the lines are read again at the next frame.
- **The line under the game** starts with the count: *3 ahead · Planning a route on level 46 to the exit… · last update 2 s ago*. With no route it has no such start.
- **No chain, no line.** The Flash version and a page without workers show neither the first line nor the button.
- **A retried ahead solve** (slice `seedling-ahead-retry`, ⚖ the maintainer 2026-12-16): an ahead solve cut at its work limit is asked once more at 4× the limit, by the rule of the room's own held retry (`solveAheadRetry.js`; the chain in `solveAheadCore.js`). The retry is a new solve of the same room, so the section follows it with the texts above, and a room already waiting for the first attempt waits for the retry. If the retry finds no plan either, solving ahead stops at that level, and the same request is not retried again in that page's lifetime (a new world or a changed solver switch forgets it). The bot's room takes a retried answer over as if its own retry had given it: the same plan, or the same refusal.
- Every text is in `HANDOVER_TEXTS`, and only there. Display only: no request, plan or solve reads any of it. Pins: `seedlingSolveHandover.test.js` (held, following, the count, every text), `seedlingSolveProgressView.test.js` (*UI HANDOVER*: the view wired as the panel wires it, the button), `seedlingRoomSketch.test.js`, and in the app the solve-ahead rows (`seedlingSolveAheadRow`).

**Auto-show** (⚖ the user, 2026-10-15), **retired by the panel layout** (⚖ the user, 2026-10-24). The view stays subscribed while it is hidden: the progress ask rides the solve's envelope, so a listener added mid-solve would only hear the next solve. Auto-show's `auto` showed the view on a solve's first note and hid it on the final one; now no note shows or hides it, only the Solver section does, and the progress line under the game carries every solve. The view mirrors its state on its element as `data-*` attributes (`mode`, `visible`, `listening`, `shows`, `hides`, `shown-at`, `hidden-at`, `final`, `outcome`), and the line on its own (`solve-id`, `seq`, `final`, `outcome`, `updates`, `updated-at`). Every panel solve carries `progress: true`. The request and the plan are unchanged (`seedlingSolveProgressModes.test.js` runs the L6 solve with the view `off`, `listen` and `always`). The panel can stage that solve itself: the bus event `flashPanel:stageSolveDemo` (`{demo: 'l6-enemy-room'}`, `seedlingSolveDemo.js`) teleports the JS runtime page into L6 at the game's return spawn from L5 and walks the solver to the stairs. The feature check `seedling-solve-progress-line` uses it.

⚠ **A solve already running when the view opens does not report.** Its worker is busy until it answers, so it cannot be told to start. The view starts reporting from the next solve. A view closed during a solve drops the rest of that solve's stream at the service.

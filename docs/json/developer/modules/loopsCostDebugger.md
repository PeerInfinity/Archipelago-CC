# Loops Cost Debugger Module

**Module ID:** `loopsCostDebugger`

**Purpose:** Plan loop-mode mana costs one action queue at a time from a sphere
log, showing the reasoning behind every assignment, and verify an existing cost
sidecar against the same formula. It is a *debugger*, not the production cost
generator — see [one loop-cost engine, one store](../procgen/gotchas.md#one-loop-cost-engine-one-store--and-the-debugger-is-its-inspector)
for how it relates to `shared/procgen/loopCostGenerator.js`. ⚠ Its `costPlanner.js`
is nevertheless what the **runtime** runs for Generate Costs and for the
auto-generate on entering loop mode.

⚖ **Since 2026-09-06 it carries no algorithm of its own.** `costPlanner.js`
extends `shared/procgen/loopCostPlanner.js` — the one cost model, which the
procgen pipeline drives too — and supplies only what a pure module cannot know:
the state manager (turned into a topology), the player id via `sphereState`, and
each region's substrate via `procgenPlayer.getRegionInfo`. Its `getCostData()`
applies the same write-by-class rule the pipeline does, so **what Generate Costs
stamps into the store is the block the pipeline would have embedded**;
`scripts/procgen/check-loop-costs-one-model.mjs` asserts that over six
documents. Before that it was a second, disagreeing model.

## Key Files

- `frontend/modules/loopsCostDebugger/index.js` — registration, the `CostPlanner`
  singleton, and `getSphereLog()`
- `frontend/modules/loopsCostDebugger/costPlanner.js` — the app-side DRIVER of
  the shared model (no DOM, no game engine); the model is
  `shared/procgen/loopCostPlanner.js`
- `frontend/modules/procgenCore/openWays.js` — which ways are open when ([Open ways](#open-ways))
- `frontend/modules/loopsCostDebugger/documentStateManager.js` — a rules.json
  working copy wearing the state manager's face (H5), and the source of the
  region → substrate map for a document the app has never applied
- `frontend/modules/loopsCostDebugger/costDebuggerUI.js` — the panel
- `frontend/modules/loopsCostDebugger/costDebugger.css` — panel styles

## One engine, two drivers, and a third caller

⚖ There is exactly **one** cost algorithm — `shared/procgen/loopCostPlanner.js`.
Everything below is a way of pointing it at a world; none of them is a model.

| Caller | Path | What it does with the plan |
|--------|------|----------------------------|
| **Cost Debugger panel** (driver) | `costDebuggerUI.js` → `loopsCostDebugger/costPlanner.js` | Load / Plan Step / Plan Sphere / Plan All / Reset / Verify. Nothing is written to the live cost store; the plan is for reading, and the panel is the algorithm's INSPECTOR. |
| **Loop mode, headless** (driver) | `loops/loopUI.js` → `_handleGenerateCostsInline()` → the same `costPlanner.js` | When a world has no cost sidecar, runs the same planner and stamps `getCostData()` into the live store via `costDataManager.setCostData(costData, 'costPlanner')`. Reached from the panel's "Generate Costs" button and from `loops/eventCoordinator.js` when loop mode is entered without cost data. ⚠ Since write-by-class, **what it stamps is the block the pipeline would have embedded**. |
| **The procgen pipeline** (third caller) | `procgenPipelineEngine.js` → `shared/procgen/loopCostGenerator.js` `generateLoopCosts()` | At BUILD time, when `enableLoopMode && embedSphereLog`: topology from `rulesJson` instead of from a state manager, then the same plan and the same write-by-class, embedded into the world's `loop_costs`. |

`scripts/procgen/check-loop-costs-one-model.mjs` is the standing proof that the
last two produce byte-identical blocks (modulo `generatedAt` / `generatedFrom`)
over six documents. A second model can only come back by RED-ing there.

## Open ways

⚖ (the maintainer 2026-12-24: "change it everywhere") A plan's way to a check goes only through exits that can be passed
with what is held after the entries before it. One module does this for every caller, `frontend/modules/procgenCore/openWays.js`:

| Caller | How |
|--------|-----|
| This planner: the panel, Generate Costs, the auto-generate on entering loop mode | `costPlanner.js` `_planAlongOpenWays`, on every load and reset |
| `buildRulesJson` | its callers hand in `openWaysFor`; with `enableLoopMode` it refuses without it. The engine doesn't import the module, because that brings the state manager, and standalone pages (the maze lab) import the engine |
| The APWorld Editor's "initialise a slot", the preset writers (`scripts/test/presetLoopCosts.mjs`) | `generateLoopCosts({…, preparePlanner: openWaysFor({rulesJson, sphereLog, playerId})})` |
| A substrate's `priceRegions` hook (Noiz2sa) | the `preparePlanner` it is given |

- **What is held** comes from a StateManager of the module's own over a copy of the rules document: the checks of the plan
  so far, the events collected on the way, the starting items, and the items the sphere log says other players sent. The
  running game is not read, so Generate Costs pressed in the middle of a game prices the same as at its start.
- **An exit is open** when the game's own reachability would pass it. A rule that throws or gives no answer is closed.
- **No open way** to a check: the shortest way is planned, locked or not, and the log names the check in a warning.
- `generateLoopCosts` without `preparePlanner` ignores locks: the shared module cannot read access rules by itself.
- **Worlds made before this keep their stored prices.** In such a world, where a short way is locked when the plan needs
  it, Plan All gives other prices than the stored ones, and Verify shows the differences.
- JtA is not concerned: `jtaCostDebugger` prices the tasks inside the JtA game with a planner of its own.

A split maze level is planned as one region here (`foldTopology`, [Level blocks](../procgen/loop-recording.md#level-blocks)). The pipeline's
caller prices each part; no world it builds has a split level.

## Data flow

```
                 ── THE APP ──                              ── THE BUILD ──

sphereState (raw log, all players)                       rulesJson + its sphere log
        │                                                          │
   getSphereLog()                                       topologyFromRulesJson()
        │                                                          │
stateManagerProxySingleton ─┐                                      │
  .getStaticData()          ├─→ topologyFromStaticData()           │
  .getLatestStateSnapshot() │            │                         │
procgenPlayer               │            │                         │
  .getRegionInfo() ─────────┘            │                         │
   (or documentStateManager,             ↓                         ↓
    for an H5 working copy)         the topology  {startRegion, regions, locations,
                                                   adjacency, regionSubstrates}
                                              │
                                              ↓
                          ┌─────── shared/procgen/loopCostPlanner.js ────────┐
                          │  ONE algorithm: plan the walk, price every       │
                          │  region as coarse (⚖ i)                          │
                          └──────────────────────┬───────────────────────────┘
                                                  ↓
                                     writeCostsByClass()  ← the substrate decides
                                       COARSE numbers · NATIVE nothing · SUMMARY drain
                                                  │
        ┌────────────────────┬────────────────────┴───────────────┐
        ↓                    ↓                                    ↓
  panel display        costDataManager                     the world's `loop_costs`
  (labels each         (Generate Costs / loop-mode          (generateLoopCosts, at
   number by class)     entry — the SAME block)              pipeline build time)
```

The topology is the whole seam: the pipeline builds the same shape with
`topologyFromRulesJson`, so neither side re-implements the parse and the two
provably plan the same walk. It is rebuilt on every `loadSphereLog()` and
`reset()`, which is how a rules reload or a player switch is picked up instead
of replanning against the previous world.

## The plan is not the block — and the panel says which is which

⚖ (i) The walk prices **every** region as if it were coarse, because that is how
the numbers are derived at all. `writeCostsByClass` then decides what reaches
the block, per the region's substrate. So a readout that printed the walk's
number as a price would be stating a cost nothing charges, and every cost the
panel renders is labelled by two independent facts:

| | what it answers | resolved by |
|---|---|---|
| **class** | what the BLOCK says about the region | `classifyRegions()` (shared), over the planner's own topology |
| **capture shape** | who CHARGES it at run time | `loopState.getSubstrateCaptureShape(substrateId)` — the runtime's one resolver |

| class | block entry | the panel prints | why |
|---|---|---|---|
| COARSE | `{moveCost, xpEffect}` + location costs | the number | the block's number is the price |
| NATIVE (jta, omsi) | *none* | **own economy** | the substrate runs its own mana pool; the loop queue charges nothing |
| SUMMARY (bounce, noiz2sa, cloudberry) | `{timeDrainPerSecond, xpEffect}` | **time-priced** | priced by how long a visit takes; a per-action cost applies only where the input block named one |

**A SUMMARY region's rate** is, in order: the input block's explicit `timeDrainPerSecond`, else the rate the region's
PAYLOAD names (`playable_payload.timeDrainPerSecond`, carried by the topology as `regionDrainRates`), else the default
1. A substrate that prices its regions at generation time writes the payload rate (Noiz2sa since bulletml N5: its
`priceRegions` hook, [noiz2sa.md](../procgen/noiz2sa.md#pricing-n5)). Both drivers see it: the pipeline's topology
reads it off the document (`regionDrainRatesFromRulesJson`), and this planner off the working copy
(`documentStateManager.regionDrainRates`) or the applied state (`procgenPlayer.getRegionInfo(region).timeDrainPerSecond`),
so Generate Costs stamps the rate the pipeline embedded. Bounce and Cloudberry payloads name none, so their regions keep
the default. `check-loop-costs-one-model.mjs` holds the two drivers together on `noiz2sa_priced_test` (a document it
skips by name while the shared submodule predates the rule).

⚠ **The two axes are not the same question, and maze is why.** Maze is COARSE
(the block carries its `moveCost`) *and* FINE (`mazeStepCharge.stepPrice`
divides that cost by the room's longest shortest path and charges it natively).
The panel's Simulated Queue therefore carries a **Charged by** column — *the
queue* / *the substrate* / *time (drain)* — separate from whether a cost exists.

### Adoption: the later hand-off wins (P1b′)

Adopting a hand-off is ASYNC — `_adoptWorkingCopy` awaits `documentStateManager`
(4–306 ms over the committed corpus) before it re-points the planner — so two
hand-offs close together can resolve OUT OF ORDER. Every call takes the next
number before its `await` (so does **Use applied state**, a gesture that
outranks a hand-off still being read); a completion whose number is no longer
the latest is **dropped**: the planner is not re-pointed, the working copy and
the status stay the later one's, and the panel logs one `info` line naming both
(*"Dropped hand-off #3 ("JtA Schedule Test", player 1): hand-off #4 ("Omsi
Substrate Test", player 1) arrived while it was being read …"*). A stale
FAILURE is dropped the same way. Pinned by `costDebuggerAdoption.test.js`.

⚠ **The status prefix is not an adoption signal.** The `[working copy · … —
N regions, M locations]` prefix stays on screen from the PREVIOUS adoption until
the next one lands (the hub's door awaits an import before it publishes), so a
driver that waits on the prefix alone reads the previous hand-off. The in-app
rows wait for `el.__costDebugger._workingCopy.jsonData` to BE the document they
handed over (`debuggerAdoptedHandOff`); the working copy also records its `seq`.
This is what made the L4 Send row red about 1 run in 3 (trap 1478).

### Sending a plan back to a document (L4)

⚖ *(user, 2026-09-06)* **"the debugger's plan comes back as ONE op"**. When the
APWorld editor hands a working copy over through its `loop_costs` door, the
payload carries an `onSave` beside the document, and the panel offers **Send
costs to the document**: one press writes `getCostData()` — the BLOCK, not the
walk — into the hub as a single PLAYER-scope `set-key loop_costs` naming the
working copy's slot (`loop_costs` is per player since APWORLD SUBSTRATE CHANGE
P1a), which the hub applies through its own `_acceptEditorOp` (schema veto, slot
stamp, undo step) and which **one Undo there takes back out whole**.

`sendCostsRefusal({workingCopy, planner})` is the rule, pure and exported, and it
answers with a SENTENCE rather than a boolean because every refusal is a state a
person can leave:

| state | what it says |
|---|---|
| no working copy | this panel is on APPLIED state, which the app owns |
| a working copy with no `onSave` | it arrived without a way back — re-open it from the hub |
| the planner rejects the document | the planner's own sentence, quoted (it already answers *"No sphere log loaded"*) |
| a plan that is not COMPLETE | press Plan All — a partial plan's block prices some regions and silently falls back for the rest |
| otherwise | `null`, and the button is live |

The button is **hidden** on applied state (the gesture does not exist there) and
**shown-and-disabled with the reason in its `title`** once a document is adopted.

Two facts the panel states because nothing else does:

- **`generatedFrom` names the DOOR.** The planner stamps `'loopsCostDebugger'`,
  which is true of the store; a block written into a *document* is provenance
  somebody reads later, so it carries the hand-off's own source label (*"the
  APWorld editor"*) — never a file path an unsaved working copy does not have.
- **A slot's `loop_costs` block's PRESENCE is the loop-mode switch**, so sending
  costs to a slot that carried none turns loop mode ON for that slot's world
  (`loops/index.js handleRulesLoaded` auto-enables on
  `costDataManager.isLoaded()`, i.e. `costData !== null`). The status line says
  so on a successful send, and the hub's row says it beside the block.

⛓ **R-a — a Send into a document the hub has REPLACED is refused, and the panel
prints the refusal.** L4 named this as the thing neither side could check:
`onSave` applied into whatever session the hub had open *now*, so handing a
document over, loading a different preset in the hub, and only then pressing Send
wrote this plan into that document. The hub now carries a document identity (a
monotonic `_documentToken` stamped at its one session boundary, bound into the
`onSave` closure), and the answer comes back `{accepted: false}` with *"this plan
was made for a document the editor has since replaced — load it again and Send
again."* ⛔ Nothing on this side changed: the panel already printed the hub's
answer rather than assuming one, which is what made the refusal reportable the
moment the hub could state it.

⛔ **The hub's schema veto still cannot check the block's MEANING — but it is no
longer type-only.** Measured at L4, `rules.schema.json`'s `loop_costs` definition
refused a location cost that was not a number or a region entry that was not an
object, and ACCEPTED a `moveCost` on a summary region, a missing
`defaultRegionXpEffect`, an entry for a native region, an undeclared root key,
`{}`, and an `xpEffect` of `"banana"`. R-a tightened it (⚖ user, 2026-09-06):
`required` on the four keys every block on disk carries, an `enum` on both
XP-effect fields pinned to `VALID_REGION_XP_EFFECTS`, and
`additionalProperties: false` at the root and on a region entry — so the last
four of those are refused by path now. The first three are not, and cannot be: a
region entry declares `moveCost` and `timeDrainPerSecond` as siblings because a
summary entry legitimately carries both, and no schema can see that a NATIVE
region has an entry it should not. What keeps the block RIGHT is still
`check-loop-costs-one-model.mjs` and `loopCostGenerator.test.js`.

### What Verify scores, and what it only reports

Verify replays each planned step through the live loop state and compares the
spend. Two rules keep that honest:

1. **A NATIVE region is charged nothing during the replay.**
   `loopState._calculateActionCost` has no `fine` branch — the runtime's shape
   test lives in its callers — so calling it directly bills a jta region the
   store's `defaultRegionCost`. Measured: before this rule, Verify scored the
   runtime wrong by up to **375.7 mana** on `omsi_substrate_test` and reported
   **1/32 within tolerance** on `jta_schedule_test`, on worlds where charging
   nothing is the design.
2. **A step is SCORED only where the block states a price** (`priced`), not
   where the queue does the charging. Scoring by the charger swallows maze,
   whose block-priced steps verify at **10/10, max delta 0.0**.

Steps the block leaves unpriced are replayed and reported — with the region's
own label — and excluded from the tally, which names how many it excluded.

`getSphereLog()` prefers `sphereState.getRawSphereLog()` — the literal parsed
entries, every player's slice intact, which the planner then filters itself. A
*verbose*-format log's raw entries carry cumulative `inventory_details` rather
than the incremental `new_inventory_details` the planner reads, so those fall
back to a cumulative→delta reconstruction from `getSphereData()` (current player
only). Both produce the same entry shape.

## Player-slice semantics

The planner works on **one player's slice of a multiworld log against one
player's static data**, and that is sound: per-player slices are computed
against the full multiworld fill (`exporter/sphere_logger.py`). Spheres are
multiworld playthrough spheres, `sphere_locations` filters by *location* owner,
and `base_items` filters by *item* owner — so items received from other worlds
are included and the cross-player dependencies are already baked into the sphere
ordering. Single-player planning needs no cross-player reasoning of its own.

What is *not* sound is planning the **wrong** player. The failure is silent by
nature: a log with no slice for the loaded player yields zero entries, and a log
for the wrong seed yields entries whose locations are all absent from this
player's static data. Either way the planner still emits a complete
defaults-only cost set. The module therefore reports, rather than absorbs, each
mismatch:

- The player id comes from `sphereState.getCurrentPlayerId()`, falling back to
  `staticData.playerId`; there is **no** fallback to player 1. With neither
  available, extraction refuses by name.
- `getLogDiagnostics()` records the resolved id, the players the log actually
  contains, and how many `state_update` entries matched — the panel surfaces
  "available players: [...]" when the count is zero.
- `getSkippedForeignEntries()` counts sphere-log locations missing from this
  player's world; the panel warns on any, and loudly when it is all of them.
- `getPlanRejectionReason()` returns a single human-readable cause (or null).
  **The headless path must call it and refuse to `setCostData` when it is
  non-null** — that is the only thing standing between a mismatch and a wrong
  cost set installed as if it were real.
- Planning guards (10000 steps for `planAll`, 1000 for `planCurrentSphere`)
  record a truncation instead of reporting a complete plan.

The panel marks a loaded plan stale on `sphereState:dataLoaded` (a player switch
re-slices the retained log) and on `stateManager:rulesLoaded`; `reset()`
re-derives the entries, the start region and the adjacency map so a replan never
uses the previous world's topology.

## Public Functions

Registered with `centralRegistry`:

| Function | Returns | Description |
|----------|---------|-------------|
| `getCostPlanner()` | `CostPlanner\|null` | The shared planner instance (also `window.costPlanner`) |
| `getPlannedSteps()` | `Array` | Steps planned so far |
| `getCostData()` | `Object\|null` | The cost set the current plan implies |
| `getSphereLog()` | `Array\|null` | Sphere log in raw JSONL entry shape |

## Events Published

| Event | Data | Description |
|-------|------|-------------|
| `loopsCostDebugger:stepPlanned` | `{ step, stepIndex }` | One action queue planned. The panel draws the planned steps once a frame at most, and only while it is shown |
| `loopsCostDebugger:allPlanned` | `{ steps, total, truncated }` | `planAll()` finished; `truncated` is non-null when a guard cut it short |
| `loopsCostDebugger:reset` | `{}` | Planner returned to its pre-planning state |

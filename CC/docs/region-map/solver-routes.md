# Solver routes on the tiles (slice `region-tiles-solver-path`)

**What the user asked** (session 84c8ab35):

- **2026-11-30T02:26:21.441Z:** *"If possible, I want to update the region graph and region map to show the solver path on
  the tiles in the nodes, in the same way that it shows the solver path in the Seedling panel. I want it to show the path
  for all of the regions whose path is already computed, and if possible I want it to show a live view of the path
  currently being processed by the solver."*
- **2026-11-30T02:39:23.575Z:** "Quick wins first" — this is item 4. In the same answer: *"I withdraw the request to change
  the graphics in the solver view, unless that helps with setting up the solver view in the nodes."* So the Seedling
  panel's own solver view is unchanged; the slice only reads from it.

**What it does now.** On a Seedling world, the Region Map and the Region Graph (merged sub-regions, map node look) draw
the solver's route on each room's tile, the way the Seedling panel's Solver section draws it:

- a solid white line for a room whose route is final;
- white dashes for the room being solved right now (the route in hand while the solver still searches);
- a gold ◆ at each sword-dash press;
- the other pass's route faint;
- ✕ at the goal.

Every room solved while a map panel is open keeps its last final route. A control in each panel turns it off:
**Show solver routes on tiles** (on by default).

| | |
|---|---|
| Region Map, finals (L5, L6) beside the Seedling panel's own watcher view — the same L6 route | ![](solver-routes-shots/region-map-finals-and-watcher-view.png) |
| Region Map canvas at the moment of a **live** solve: L6's plain walk in hand (dashes) while the dash pass searches | ![](solver-routes-shots/region-map-live-canvas.png) |
| Region Graph (merged, map look), finals on L5/L6/L7, drawn on its first show (it was hidden during the walks) | ![](solver-routes-shots/region-graph-finals.png) |
| … with the Playback Bot's plan ring (STAGED on the bot's own event): the ring stays outside the cell, the routes inside | ![](solver-routes-shots/region-graph-routes-with-bot-plan-staged.png) |
| Region Graph with its toggle off: no route | ![](solver-routes-shots/region-graph-toggle-off.png) |
| 390 px phone, Region Map on L5 (no horizontal scroll: `scrollWidth` 390 = `innerWidth`) | ![](solver-routes-shots/phone-390-region-map.png) |

The shots come from `solver-routes-shots/shots.mjs` (`node shots.mjs <outDir> [port]`), with its
`measurements.json` next to them.

## How it works

- **The store** (`flashPanel/seedlingSolveRoutes.js`) is a read-only tap on the solver's existing progress notes. It
  reuses the same feed (`createSolveProgressFeed`), the same ordering (`applyProgress`) and the same route reading
  (`mapRoutesOf`, `goalTileOf`) as the Seedling panel's watcher. Per level (room) it keeps:
  - the last **final** route; a newer final replaces it, and a refusal leaves it in place;
  - the **live** route of the solve in flight.

  Notes are ordered per solve service, so the JS page and a wasm engine never drop each other's notes. The store is
  cleared on a new world (`stateManager:rulesLoaded`) and on a runtime swap (a service it listened to is gone). Each
  change publishes `seedlingSolve:routesUpdated` `{level, final}`, registered as a flashPanel publisher; consumers read
  the store.
- **Fed on demand.** The first `want` opens one feed and the last release closes it. A panel wants the routes while it
  exists and its toggle is on (for the Region Graph, also while the map look is on). With no want, the tap holds no
  listener on any solve service (pinned).
- **The rate.** A service asks its worker for the fastest rate any listener asked for. The tap asks for the slowest
  (1000 ms), so it can never make the stream faster than the Seedling panel's own request (pinned on a real service:
  panel at its default 100 ms + tap → 100 ms). The Seedling panel keeps its own subscription whenever it is mounted
  (`listen` mode), so in normal play the tap adds no stream at all.
- **The drawing: one place, one transform.** The Seedling painter (`seedlingCompositeMap.js`) owns the letterbox the art
  is drawn with. That arithmetic moved into `letterboxOf`, and `drawRegion`'s output is byte-identical (an ops digest
  taken against the base file, pinned). `levelFrameOf` places the level through the same letterbox, and `drawRoute`
  draws the store's route for the cell's level there.
  - `regionMapCellDraw.drawCellRoute` calls it with exactly `drawCellArt`'s transform, for both panels.
  - A painter that declares no `drawRoute` (any other game) draws nothing new.
  - Both Seedling library entries declare `compositeMap.drawRoute` and `compositeMap.solverRoutes`, so the map panels
    import no Seedling code (`regionMap/solverRouteConsumer.js`).
- **Order on the tile:** over the art and the location squares, under the markers and labels. The bot plan's outline
  ring (bot-plan-path) is unchanged and still shows outside the cell.
- **Shown vs hidden.**
  - On a shown panel, an update asks for one paint through the panel's own rAF coalescing (at most 1 per frame).
  - A hidden panel asks for none. It only remembers the change and paints once when shown; the store keeps being fed
    meanwhile.
  - The toggle off removes the want, the listener and the draw pass.
- **Searched cells: not drawn.** At cell size (often 30–60 px per room) the watcher's gold/red search shading would cover
  the art and the route. That is left as a later option.

## What a room shows, honestly

- **A room solved before any map panel was open shows nothing.** The route object exists only while someone listens
  (the worker's tap builds it), and the walker keeps no route per room. Measured: `jsRuntimeSolver` holds plans, not
  per-level routes. This slice adds no retention to the walker.
- **The live view starts at the next solve:** a listener made mid-solve hears only the solve after it (the service's
  own rule).
- **The live view needs a solve that holds a route while it still searches:** the plain walk is in hand while the dash
  pass runs, which in practice means with the sword. A solve that finishes in one pass goes straight to final.
- **Sub-regions** (js-28's item 2) do not arise in either panel. Both panels draw cells from the Region Map model, which
  strips `atlas_sub_region` (`regionMapModel.js`: a display group is drawn as its whole level, undimmed). So a route is
  always drawn on a whole, undimmed level: the route belongs to the room.
- **Wasm draws too.** The wasm engine's solve service is the same worker service (`createWorkerSolveService`), so it
  emits the same notes. The engine builds its service lazily at its first solve, so the very first wasm solve can go
  unheard (the tap re-resolves its services once a second).

## Cost on the solver (archipelago-cc-23's edit 1)

Measured in-app with a temporary row (not committed): seedling_playthrough L5 / L6 / L7 with the sword, JS runtime,
6 reps × 4 arms. Figure: the median over reps of the total solve wait (ms) across the three rooms.

| arm | median |
|---|---|
| no listener at all | 580 |
| the tap alone (1000 ms) | 564 |
| the Seedling panel alone (100 ms) | 598 |
| panel + tap | 615.5 (+2.9 % on the panel alone; noise — the worker's envelope is identical in that pair) |

Under the 5 % stop line.

## Proof

- **Vitest — the store, the tap, the transform and both pins** (`flashPanel/seedlingSolveRoutes.test.js`, 15 rows):
  - finals kept per level, replaced, kept through a refusal; live; clear; stale notes dropped; two services interleaved;
  - 0 wants = 0 listeners on a REAL `createWorkerSolveService`; the rate pin; the runtime swap clears;
  - `letterboxOf`; route tile → art tile;
  - `drawRegion` digest `58a926b6645ba9a2` (equal on the base file and the new one);
  - the watcher view's digest `94fac6b7bc3db55b` (its files untouched).

  Mutants s1–s6 each red a row.
- **Vitest — the panels** (`regionGraph/solverRoutesTiles.test.js`, frozen seedling_playthrough):
  - toggle on → one `drawCellRoute` per shown cell; off → none and no want;
  - graph look → no want; dispose → the tap closed;
  - hidden → no paint asked, show → exactly one;
  - the Region Map's `_drawRoute` goes through the shared call;
  - both keys are in their schemas.

  Its three mutants each red a row.
- **In-app** (local, port 8153):
  - `seedling-js-solver-routes-on-tiles-playthrough`: 33–50 s in CI. It runs in the **feature-checks** batch (manual
    and nightly), category `Seedling solver walks: on request` (⚖ the maintainer 2026-12-01T16:30:00.818Z, "Move long test":
    on push it cost seedling-js-solver +36–43 s).
    - bot-walks was tried first and read 73 % of its budget with the row in it.
    - The row is registered in its own file, `testCases/solverRouteTilesTests.js`, LAST in discovery, because it leaves
      a JS page on the vanilla map. Run just before `feature-check-seedling-solve-progress-line`, that row's demo
      staging took the outgoing page as up and reported "the page did not reach level 6".
    - The row sets its own state: it turns discovery mode off (rows before it left undiscovered rooms drawn as fog).
      It retries a lost teleport and an accepted walk that sits idle, and logs every retry as `RE-ASK`.

    Three real rooms, solved with the sword:
    - final routes on levels 7, 6 and 5, each equal to its region payload's level;
    - drawn on exactly `level_5`, `level_6` and `level_7` in the Region Map and in the Region Graph;
    - the Region Graph was hidden during the walks: it deferred every update and painted once on show;
    - live notes carried a dashed route, and the Region Map painted it;
    - each toggle off → no route; both off → the tap closed.
  - `…-generated` (7 s): seedling_generated_room, levels 0/1 on `region_0_0`/`region_0_1` only.
  - `seedling-wasm-solver-routes-on-tiles` (8.5 s, seedling-wasm batch): the wasm solve reaches level 86, drawn on
    `starting_house` only.
- **Bounded vitest** (⚖ 52) at `1a7472b10b`: regionMap/, regionGraph/, storagePanel/, tests/, the solve-progress and
  watcher suites and every test importing a touched file — 120 files, 2122 tests green.

## Gates

- **Static:** 0 gitlinks. Closure ∩ diff = ∅ (`seedlingDerivedRuleTable.js --print-engine-closure`). engineMd5
  `8626ed2f79ca3dd501c2df8e0777e469` = origin/main's committed value. The diff reaches no solverBot, hammer, fidelity,
  generator, `tileStep`, worker, walker or `jsRuntimeSolveService` file.
- **CI at the merge tip `1544c902c0`** (origin/main `97111bd72e` merged in), all green:
  - JSUT 46725344371: suite 31480 passed / 0 skipped / 0 failed; slow 469/469.
  - unittests 46725344401.
  - TT 46725340228, every job.
  - Bundled legs: seedling-js 46725358085, seedling-js-solver 46725364051, playback-bot 46725369010.
  - feature-checks 46725344667 (unbundled) and 46725350501 (bundled), 14/14 each, the playthrough row last.
- **Headroom** vs main's median of 3 TT runs:

  | batch | main median | tip | Δ |
  |---|---|---|---|
  | seedling-js-solver | 192.0 s | 191.9 s | −0.1 s (the playthrough row moved off push) |
  | seedling-wasm | 254.1 s | 272.9 s (45 %) | the wasm row is 19.1 s; main's own range is 227–313 s |
  | fast | 213.6 s | 204.1 s | −9.5 s |
  | seedling-js | 335.6 s | 328.3 s | −7.3 s |
  | playback-bot | 250.0 s | 247.5 s | −2.5 s |
  | feature-checks | last nightly 232.5 s | 257.0 s (43 %) | the playthrough row is 28.3 s |
- **The stageSolveDemo race** found on the way is reported to js-28 (`flashPanelUI.js`, not this slice's file). It
  takes a page already on the vanilla map as up before a preset load replaces it.

## Files

| side | files |
|---|---|
| flashPanel (js-28 reviewed the exact diff before commit) | `seedlingSolveRoutes.js` (new), `seedlingCompositeMap.js`, `index.js`, `flashSeedlingLibrary.js`, `flashSeedlingGenLibrary.js` |
| map panels | `regionMap/solverRouteConsumer.js` (new), `regionMapCellDraw.js`, `regionMapUI.js`, `regionMapSettings.js`; `regionGraph/mapLookLayer.js`, `regionGraphUI.js`, `layoutControlsManager.js`, `index.js` |
| rows | `tests/testCases/seedlingJsRuntimeTests.js`, the substrates config |

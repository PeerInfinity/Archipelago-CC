**46 of 48, not finished: stopped in Level 110 -> Level 0, on the way to entry 47 "Level 112 - Owl" (AP region `level_110`). Wall time 7,119 s (1 h 59 min); the last 300 s are the stall window, so 6,819 s of play.**

One game, wasm, seed 1, default walk order, no switches, on main `9386c279fa`, wasm submodule `51e1e57a0e`. Work branch: `claude/seedling-whole-game-wasm-owgtaj` (pinned by the harness). Set-up needed no repair. The in-app row reads PASSED; the result is the `[MEASURE end]` line:

```
t=7122s botQueue=48 botCursor=46 botChecked=46 botHead="Level 112 - Owl" botRegion="level_110" transport=wasm walkEnd=failed
status="Sphere 15.5 → routing via "level_110 -> level_2" → level_112__r2c2 (47/48)"
why="done check threw: the app shows it cannot finish: the Playback Bot has said "…" for 300 s"
```

## Cause: the playback froze the game halfway through a two-step fall

**Not a solver refusal, and the game did not leave the plan.** The solver accepted the plan, and the game followed it as far as the playback let it.

1. Level 110's pit drops into **Level 0**, right above the stairs at (256,272). Those stairs fire during the fall and lead to **Level 2**. This is the game's own route (`seedling-bot.md`, "A door the descent crosses fires").
2. The plan knew it. Replaying the captured request offline twice gives the page's own answer (`73d72d9d292e`): 173 ticks, Level 110 -> Level 0 at tick 134 -> Level 2 (56,40) at tick 173, no hits.
3. The game arrived in Level 0 at (256,272). The page logged at 23:28:49 UTC:
   > [region atlas] the game moved from level 110 to level 0, which region "level_110" has no marked exit to. The atlas covers part of the map by design, so the AP region was NOT moved […]
4. The wasm playback took Level 0 for the landing and held the game there, so the stairs never fired. Logged when the walk was torn down, 23:33:50:
   > [wasm playback] the glue asked for a world swap while level 0 was held — released so it can land
5. The bot went on waiting for Level 2. Nothing failed by name, so only the 300 s stall rule ended the run.

Where in the code (read, not tested by a change): `holdArrival` in `frontend/modules/flashPanel/seedlingWasmPlayback.js` holds the first new level an exit plan reaches and marks the leg done. Its guards (`crossingArrivalVerdict` and `legEndRefusal` in `frontend/modules/seedlingDemo/wasmPlayback.js`) only reject a landing in the level being *left* (110). They do not compare the landing with the level the plan *ends* in (2), so a stop in between passes as the landing. That the leg was marked done is inferred: the status loses its "playing tick" part at that moment, but the page does not log it.

By the repo's own census (`fidelityDescent.test.js`), Level 110's is the only pit that lands under a door. Nothing in this run depends on luck or load at that point: the solve took 0.1 s.

## The fights

"Planned hits" are the solver's, for the plans it accepted. Nothing in the log or requests shows a hit or death in the real game (see Limits).

| Fight | Reached | Result |
|---|---|---|
| Shieldspire (Level 19) | yes | won in the 508-tick plan; 0 planned hits, 0 deaths, no retry |
| Times / Bob Boss (Level 32) | yes | won, 818 ticks; 0 planned hits, 0 deaths, no retry |
| Tentacled Beast (Level 57) | yes | won, 1,491 ticks; 0 planned hits, 0 deaths, no retry |
| Totem of Lacste (Level 43) | yes | won in the 1,056-tick exit plan; 0 planned hits, 0 deaths. The first exit solve was refused, then one forced re-arrival |
| King of Fire (Level 82) | yes | won, 1,079 ticks; 0 planned hits, 0 deaths. The first plan was not shipped (player not at the start row), then one forced re-arrival |
| Owl (Level 112) | **no** | Levels 104, 105, 106 (Ghostsword) and 109 (Firewand) passed without trouble. Stopped one fall before it; Levels 112 and 113 never entered |

Also won: Lights (Level 69), 0 planned hits.

## Deaths, hits, Restarts, re-arrivals, refusals

- **Deaths: 0 seen** (the live `deaths` count was 0 in every captured request). **Hits in the real game: none seen**, not measured directly.
- **Restart: 1**, by route and not by death: Level 49 after the Conch ("no walk from level_49"), entry 17.
- **Game left the plan: 3**, all at tick 1 by 0.25 px, each recovered by re-entering the room: Level 50, Level 51, Level 52 (entry 23).
- **Forced re-arrivals after a refusal or an unshipped plan: 10**, all recovered:

| Level, leg | Why |
|---|---|
| 20 -> 13 | no corridor; obstacle `shieldlocknorm@176,16` |
| 38 -> 37 | no reachable stance in `buttonroom@144,288` |
| 58 -> 46 | not reached within 400 ticks, stuck on `yeti@56,56` |
| 40, Boss Key 2 | 640, then 2560 work units used up |
| 40 -> 43 | hold target `wandlock@208,128` already open |
| 43 -> 37 | not reached within 400 ticks (`magicallock@144,112`) |
| 71 -> 72 | combat ladder exhausted (`igneous@11,17`) |
| 82 -> 96, twice | arrival plan not shipped: game at (168,280), plan starts at (160,184) |
| 101 -> 102 | primary pressed on the first tick while the Ghostsword was being delivered |

- **Held retries at 2560 work units: 12**: Levels 22, 28, 53, 40 (four), 61 (twice), 71 (twice), 74.
- The solver's 300 s wall limit was never hit; the longest solve was about 56 s (Level 40 - Chest).

## Time

- Wall: walk 7,119 s, whole run 7,133 s. Sum of solve time, all passes of all 310 requests: 519 s (7 %).
- Most solve time: Level 40 152.6 s, Level 12 46.4 s, Level 71 24.0 s, Level 22 19.5 s, Level 32 17.3 s.
- wasm memory at the end 655 MB, the same on every line of the log; JS heap 202 MB.

## Limits

- One game, so nothing about how often it ends this way. The stop itself should repeat (same plan, same code), but I did not rerun it.
- I did not check why the JS version gets through this fall, and tried no fix.
- Nothing is known about the Owl fight or "Level 115 - The Seed" in wasm.
- Hits in the real game are not logged by this instrument; "none seen" rests on the plans and on the game not leaving them.
- Progress commits moved HEAD during the run (report files only), so the results JSON says `treeMoved: true`.
- Machine: 4 CPUs (Xeon 2.10 GHz), 16 GB. WebGPU adapter: google / swiftshader, a software fallback, Chromium 159.

## Evidence, in `seedling-whole-game-wasm-owl/`

`20270101T233351Z-wasm.json` (result), `wasm.log.gz` (whole log, checkout path made relative), `wasm.requests.jsonl.xz` (all 310 solve requests; 164 MB unpacked). Left out: the in-app results JSON and the Playwright report, which only repeat the PASSED row.

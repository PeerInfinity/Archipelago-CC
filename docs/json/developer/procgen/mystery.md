# Mystery Substrate

The mystery substrate (`frontend/modules/mysteryArchipelago/mysterySubstrateLibrary.js`, id `mystery`) makes one case of the mystery clue game a procgen region: the office. The game is the git submodule `frontend/modules/mystery-clue-game/`, framed as a page by the Mystery Game panel.

This page covers what is built: the registry entry, its build-time half, the bridge and panel reading a case from its region, the Playback Bot's controller, loop mode, and one committed test world. The last section lists what is not built.

## One case is one region

- Each question of the case is a location of the region.
- Each paper of the case is an item of the world. A paper may be placed anywhere in the world, and a question's check may hold anything.
- The access rules are the case's own: which papers a question needs. The substrate authors no rule.

The case is content, so the substrate generates nothing. It is given a region that already is the case and answers with the region's payload.

## Two ways a world gets a mystery region

Top-down realises a source world that already holds the case, with its papers wherever that world's fill put them (below). The shuffled spiral places the office whole, as one self-contained content cell (*The office placed whole*, further down). Sphere growth cannot place a case yet.

## How a world gets a mystery region: top-down

The top-down driver realises the regions of a source world and keeps their rules ([architecture](./architecture.md)). For a mystery region the source is a generated, filled world of the case: its locations carry their items. The committed preset `frontend/presets/mystery_custom_house_fire/` is one. Top-down keeps placements; it does not make them, so the case's bare export (no placements) is not a usable source.

Three calls from the library set a run up:

| Call | What it does |
|---|---|
| `mysteryConfigFromSource(rules, player)` | Reads the case document off the source: its `world[player].slot_data.mystery` block. |
| `entry.applyPipelineConfig({caseDoc, lock})` | Installs the case and the lock for the run. `applyPipelineConfig({})` clears them. |
| `mysteryRegionsOfSource(rules, player)` | The driver's `substrateByRegion` entries: each source region whose location names are exactly the case's. |

The driver then hands `generateZoneForSpecs` the region's locations by their source names. The entry refuses, by name (`MYSTERY_SUBSTRATE_REFUSALS`):

| Reason | When |
|---|---|
| `mystery-no-case-installed` | A region was given to the substrate and no case document is installed. |
| `mystery-case-document-malformed` | The installed document lacks a story, a location map or an item map, or two locations name one question. |
| `mystery-lock-unknown` | The lock is not one of the three below. |
| `mystery-location-is-not-a-question-of-the-case` | The region holds a location the case does not name, so a maze room cannot be given to this substrate. |
| `mystery-question-of-the-case-has-no-location` | The region lacks one of the case's questions. |
| `mystery-payload-malformed` | At load: a sidecar payload with no story or no maps. That region is skipped. |

The entry declares `ownContentOnly`, so no driver or editor offers it as a target for a planned region: only a caller that names the case's region reaches it.

A source may hold other regions beside the case. Each keeps the substrate the caller gives it, and the exits between them are kept.

## The payload

`MYSTERY_SIDECAR_FIELDS` declares it. Besides the engine's `exits`:

| Field | Meaning |
|---|---|
| `story`, `version`, `case` | The case, its version and its directory for the page's `?case=`. |
| `goal`, `answers` | As the case's export has them, when it has them. |
| `ap_locations` | Question id → location name. The host turns a solved question into a check through it. |
| `papers` | Item name → paper id. An item of the world that is not a key here is not a paper of this case. |
| `lock` | What is locked while the player is not in the region. |

The installed config is also recorded in `procgen_metadata[player].substrate_configs.mystery`.

## The lock

`lock` is the world's rule, not a client setting. It says what is locked while the player is not in the case's region:

| Value | Locked away from the region |
|---|---|
| `actions` (default) | Every player action: linking, trust, and with them answering. Everything can be read anywhere. |
| `new-reading` | The actions, and reading that is new. What was already read stays readable. |
| `everything` | The whole game: it is shown only in the region. |

The logic is the same under all three: the questions are the region's checks either way.

## At play

The module `mysteryArchipelago` is on by default, so the entry and the bridge are there at boot. Its panel (Mystery Game) is not in the layout; Quick Launch opens it.

- **Which case.** `currentMysteryBlock` (`mysteryArchipelagoLogic.js`) answers the page about a `mystery` region of the loaded world when there is one, read off the runtime player's warehouse. A world with no such region falls back to its slot's `slot_data.mystery` (the committed non-generated world). Among several cases it takes the story the page asked for, else the region the player is in, else the first.
- **The state.** For a region's case `mystery:state` carries two more fields: `lock`, and `inOffice` (whether the player is in the case's region and may play it by hand). A new state goes out when the player moves (`procgen:activeSubstrateChanged`). A slot's case carries neither.
- **`newGame` and `history`** (MYSTERY-CLEAR-1, ⚖ the maintainer 2026-12-24) are for the page's question "Clear what was saved?", asked when a game played before in this browser starts again with nothing checked. `newGame` is `true`, `false`, or `null` while it is not known (the app connects, or the server's checks are not in the snapshot yet; at most 20 s, then `false`); `newGame.js` decides it and lists what is no new game: a page reload, a dropped connection, a panel closed and opened, a room the app is about to send checks to that were made offline (the client's `offlineChecksToSend`: those in logic). `history` is whether the ActionNodes runtime's save held anything when the app FIRST loaded the world: loops made since then never count, also after joining the room of the file played offline (offline and room share one save there). The page sends `mystery:requestState` with `settled: true` once it has started, asked or not. Until then the Playback Bot's requests wait, and a walk that waits 30 s fails with a reason of its own (`PAGE_ASKS`). `mystery:clearSaved` ("Clear it", and the page's "Start over...") makes the host clear its history (`clearHistory`), never a check or an item. The panel frames the page anew when another game begins at the same address (`frameNumber`): the case loaded again, or a room joined.
- **`loop`.** A world played in numbered loops (an ActionNodes world, whose runtime holds it) adds `loop`, the day the page is played on, to every state (`getLoopNumber`; `LOOP_NUMBER_EVENTS` re-send it). Any other world sends none. The ActionNodes side is [The mystery link](./action-nodes.md#the-mystery-link).
- **`record`.** A world whose case has a typed present (the ActionNodes runtime's `mysteryRecord()` is an array) adds `record`, every loop played: `[{loop, actions: [{visit, at} | {move, at}]}]`, each visit by its visits.json id and the whole unit of the day it began at, and (AN-EXITS-1, a world with regions) each move by the region it went to, as the game records one (`getLoopRecord`). Every loop is kept, none pruned (the maintainer, 2026-12-03: "For now, let's just keep every loop"). It is re-read on the same `LOOP_NUMBER_EVENTS`, and any other world sends none. The page draws the looper's visits on its timeline from it. The first committed world that sends it is The Noon Bell (`action_nodes_noon_bell`, AN-REC-3; [ActionNodes](./action-nodes.md#the-mystery-link)); the row `an-mystery-noon-bell-record` holds the page's `window.__loops.record()` equal to it. The second is The Closing Film (`action_nodes_closing_film`, AN-REC-5), held the same way by `an-mystery-closing-film-record`; the third The Last Tide (`action_nodes_last_tide`, AN-REGIONS-2, the first with regions: each move is an act of its own in the record, `{move, at}`, as in the game's own loop), by `an-mystery-last-tide-record`; the fourth Count at Ten (`action_nodes_count_at_ten`, AN-COUNTTEN-1), by `an-mystery-count-at-ten-record`.
- **In loop mode** `inOffice` is true only while the Loops queue is parked for live play on the office (`inOfficeNow`, from the loops public functions `isLoopModeActive` and `livePlayRegion`). At any other time the strict action gate would refuse the check, so the page is told not to offer it. The events in `LIVE_PLAY_EVENTS` re-send the state.
- **Answering.** A `mystery:questionSolved` that arrives while `inOffice` is false is not turned into a check, under every lock. The page sends a solved question again while the state lacks it, so it is checked once the player is back.
- **The panel** frames the region's case and follows the player. Under `everything` it frames the case only in its region and says where the office is otherwise.

Under `actions` and `new-reading` the page itself holds the player's actions and new reading back; the host only tells it. The page does this from the game repository's commit `35bb7fe` on (the submodule's pin): away from the office it takes no move, sends no solved question and says so in a line above the page (`body.ap-locked`, `#ap-lock`). Under `new-reading` it shuts every paper not yet begun, since the page keeps no record of when a paper came. The game's own check is `scripts/bridge-lock-check.mjs` in that repository, against its stand-in host. In this app the row `mystery-real-page-lock` reads the real page's mark on the street world: locked in the street, not in the office, locked again after leaving.

## With no server

A mystery world loaded as a preset plays with no Archipelago server. The host answers offline as it does connected (`connected: false`, `game: "offline:<seed>:<world>:<player>"`, where `<world>` is `worldFingerprintOf`: a 16-hex-digit hash of the world's game name, seed name and every location's placed item; committed and generated worlds share seed names, empty or seed 1's, so the seed alone gave every world one page save), a solved question is a check in the app's own state, and the item on its location is granted locally. The page starts on a state whose `game` begins `offline:` (from the game repository's commit `7d34080`, the submodule's pin) and keeps a save of its own for it. The feature check `mystery-local-play` (Tutorial panel; walk row `feature-check-mystery-local-play`) loads the committed mystery world, opens Mystery Game and asks the page for its careful reader (`mystery:autoSolve`), which plays the whole case.

## The Playback Bot

⚖ the maintainer, 2026-11-27: the bot drives the page. The entry's `getPlaybackController` returns the controller `mysteryPlaybackController.js` makes (installed by the module's `index.js`; null headless).

- **A question.** `walkTo({kind: 'location', name})` asks the page for its careful reader on that one question: `mystery:autoSolve {story, question, instant?}`. The page reads, links and answers on its own timeline and sends the solved question as it always does, and the bridge turns that into the check the bot waits for. The page's word comes back as `mystery:autoSolveStatus {story, question, state}` (`running`, `done`, `waiting`, `failed`, `stopped`).
- **The pace.** The Playback Bot calls the controller's optional `setInstant(on)` before each `walkTo` (`playbackBotUI.js`). Instant asks for the question in one burst (`instant: true`); Play leaves the pace to the page. The bot's clock commands (`play`, `step`, `instant`) say nothing of the pace here.
- **The page must be open.** A walk opens the Mystery Game panel when the page has not asked for a state, as Quick Launch would, and waits for it.
- **`inOffice` while it drives.** While a request is open the controller's `walking()` names the region, and the bridge sends `inOffice: true` (`livePlay.botRegion`), so a lock or loop mode's park rule does not stop the reader the bot asked for.
- **One request at a time.** The page sends a solved question before it says `done`, so the bot names its next target while the last request is closing. That target waits its turn and is asked at `done`.
- **Never a silent wait.** A walk the page cannot do ends as `playback:walkFailed` with a named reason (`MYSTERY_WALK_FAILURES`): no page, no answer (asked twice), the page's `failed` or `stopped`, or a `waiting` that lasts `waitingMs`. The page's `failed` carries its why as `failed: {move, why}` (a bare string is read too), and the reason names it: `the mystery page's careful reader failed: <why>` (AN-MYST-3; until then the object was dropped and the reason was only the prefix). A target it cannot take at all is refused in `lastRefusal` (`MYSTERY_WALK_REFUSALS`).
  A failure names the question the bot is on, not a solved one whose request was still closing.
- **After a stop** the page's reader takes a moment to end, and it refuses another request meanwhile. A walk begun then waits for the page's last word (`closingMs` at most, then `NO_ANSWER`), so Stop and then Play goes on. The bot forgets a stopped target, so Play asks for it again.
- **Whoever checked it, it is checked.** A question somebody else checks (a server's release, another client) has no check of its own to come: the bot sees it in the snapshot and goes on, and it never asks for one that is checked already.
- **A panel set to "Send the bot"** asks the bot for that location, and the bot asks the page for the question. The answer is the one check that goes out; it carries `fromBot` while such a request is open (`answering()`). A question the player solves by hand is the player's check, and simply counts: the bot takes nobody's checks (⚖ the maintainer 488d067e).
- **An exit.** `walkTo({kind: 'exit', name})` publishes `user:regionMove` through the host; the page knows nothing of the world around the case.
- **A loops Bot block** calls `perform`, which always asks for one burst.
- **A question by name** (AN-MYST-2). `solveQuestion({story, question, location?, regionId?, instant?, onEnd?})` is the same request with no region check, for a world whose case is not a `mystery` region: an ActionNodes world's `Case` region ([The mystery link](./action-nodes.md#the-mystery-link)). It shares the ONE walk slot with `walkTo` (`next`, the latest wins) and its contract (false + `lastRefusal`; `NO_QUESTION`), and its caller hears how its own request ended (`onEnd`: `done`, `failed` with the reason, `stopped`, or `replaced`). The module exposes it as `mysteryArchipelago.solveQuestion` (with `isSolving` and `stopSolving`); without its own `instant` a request takes the `botSolvePace` setting (`visible`, the default, or `instant`), since in Loop mode the bot's Instant is Play. An ActionNodes world's block is the slot's, so its states carry no `lock` or `inOffice`: the page is never locked there.

### A case in a plain region

⚖ the maintainer, 2026-12-16 (1062cedc-c180-4350-a41c-8d97496495a2, 6fe0f68e-2e98-49f6-a3c8-161548b78376, 154410d7-286f-498f-a593-d5ff575393cf). The committed mystery world (`mystery_custom_house_fire`, also what `?mode=mystery&case=custom-house-fire` opens) has no `mystery` region: its questions are locations of a plain region, which the bot otherwise plays by its own direct checks. `playbackBotUI.js` takes its questions from the slot's `slot_data.mystery` block and has the page solve each one by name (`solveQuestion`). It never checks one itself: a page that cannot be asked is the same named stop as above. The bot's ☑ Instant box is the pace.

**The finishing read.** When the last check of the run is in, the bot asks for the rest of the case: `mysteryArchipelago.finishCase({story, instant?, onEnd?})`, the page's `mystery:autoSolve` with no question. The reader answers what the goal did not need and reads the story to its end.

| The bot's status | When |
|---|---|
| `finishing the case on the mystery page` | While the page reads. |
| `finished — <n> locations visited` | The case is finished. |
| `stopped — the case is not finished. Press Play to go on.` | Stop during the read. Play asks for the rest again. |
| `finished — <n> locations visited. The case still needs papers that have not arrived.` | The page waits for a paper for `waitingMs`: the bot ends, and Play later asks again. |
| `error: the mystery page could not finish the case — <reason>` | Any other end of the read: a click on the page, no page, no answer. |

A case in a `mystery` region has no finishing read, and neither has an Action Nodes case.

## Loop mode

The entry is a coarse substrate, like the text adventure: `loopSupport` offers `regionMove` and `locationCheck` as queue actions, each priced by `loop_costs` and run by the generic executor, with Manual, Record, Playback and Instant. `record` and `playback` arm the strict action gate, so a question is answered by hand only while the queue is parked on the office. A Bot block hands each move and check to the controller's `perform` (`executeVia: 'solver'`), which asks the page for the question in one burst. The mystery page has no time rules of its own.

## The test world

`frontend/presets/mystery_street_test/` is the long case's office beside one maze region, "The street", which holds one of the case's papers. `scripts/test/generate-mystery-street-test-preset.mjs` writes it from the committed mystery world, and `generate-mystery-street-test-preset.test.js` holds the committed file equal to what the generator writes. The in-app row `mystery-region-office-and-street` plays it with a stand-in page. `mystery-playback-bot-plays-the-case` has the Playback Bot play it to the end, and `mystery-playback-bot-loop-mode` does the same in loop mode (the row adds `manaEnabled` and the `loop_costs` block a loop-mode build would write).

## The office placed whole: the shuffled spiral

⚖ the maintainer, 2026-11-27: the papers stay inside the office. The entry is a spiral content source with one zone, the installed case (`zoneCount`, `extractZoneRules` → `mysteryZoneRules`).

- **What is installed.** `mysteryPlacedConfigFromSource(rulesJson)` reads `{caseDoc, caseWorld}` off a FILLED source world (the committed `mystery_custom_house_fire` preset is one). `caseWorld` is each question's location with the source's own access rule and the item the source's fill put on it, and the class of each item. A bare export, with nothing placed, gives none. `applyPipelineConfig` checks it against the case document (`mystery-case-world-malformed`), and it is recorded in `substrate_configs` like the rest.
- **The region.** Every question keeps its rule and its item, so the case's papers stand on its own questions in an order its rules allow. Nothing outside the office matters to the case, and the case gates nothing outside.
- **The world's items.** The office can hold as many dealt items as it has spare questions, the ones that give its filler (`spiralItemCapacity`). They take those questions in the case's order. More than that is refused (`mystery-more-items-than-spare-questions`).
- **The goal.** Dealt to the office, the world's `Victory` stands where the case's own goal stood. When the engine places the goal elsewhere, the case's own becomes its filler.
- **Starting papers.** The papers a case starts with (the source's `starting_items`) are not items of a spiral world: the spiral has no starting-item channel. No rule names one, and the page holds them itself, so the case plays the same.
- **With nothing installed** the entry reads as having no zone (`zoneCount` 0), no item and no goal, so a quota that names it is refused.

`mysterySubstrateLibrary.test.js` builds a spiral world of three maze rooms and the office and holds its sphere log to every location; the in-app row `mystery-spiral-office-played` builds the same world in the page and has the Playback Bot play it to the end.

## Not built yet

- **Sphere growth** cannot place a case. The office's own chain of papers (a question opens on a paper another question gives) adds spheres the sphere plan did not schedule, and the plan is sphere growth's oracle. It needs the planner's support first, as `itemIntroduction` has for one key. `goalCapability.test.js` lists the entry among the sphere gaps, marked as not built and not as a ruling.
- **Papers out in a spiral or sphere world** (in other regions' locations) are not built: the pipeline's deal does not know which papers a question needs.
- The Procgen Pipeline panel has no control for choosing a case; a caller installs the config (`growthParams.substrateConfig.mystery`, which the stepped spiral's first step applies).
- Top-down does not install a substrate's config by itself, and the Procgen Pipeline panel cannot assign a region to this substrate from a source's case, so a caller makes the three calls above (the generator script does).

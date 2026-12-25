# Mystery Game

The Mystery Game panel opens the mystery clue game for the world you have loaded, and connects it to Archipelago. The game itself is a separate page from the repository `mystery-clue-game`. This app carries its own copy of that repository, and this panel frames the page from it.

## Opening it

Open **Mystery Game** from Quick Launch.

- If the loaded world is a mystery case, the panel shows that case.
- If it is any other world, the panel says so and shows nothing. Load or connect to a mystery world and the case opens.

A link of the form `?mode=mystery&case=<case>` opens one hosted case in the mystery mode, which starts with only Mystery Game, Action Nodes, Loops, Inventory, Locations, Console, Playback Bot, Region Graph, Quick Launch and [Tutorial](tutorials.md). The cases are `custom-house-fire`, `noon-bell`, `closing-film`, `same-monday`, `before-the-poll`, `last-tide` and `count-at-ten`. Loop mode is on for the cases played on [Action Nodes](actionNodes.md) and off for Custom House Fire.

## Playing in a multiworld

For step-by-step instructions, from generating to connecting, see [Play a mystery case in a multiworld](../mystery-multiworld.md).

- Each question of the case is a location. When you solve a question in the game, its check is sent.
- Each paper of the case is an item. Papers you have received appear in the game; papers still out in the multiworld do not.
- Connecting to a server, the game waits for the connection before it starts. It keeps a separate save for each multiworld slot.
- If the game says the world is for another story or another version of the case, the world was generated from a different version of the case than the page has. Nothing is sent in that state. The app's own copy of the game is kept at the version of the mystery world that ships with the app, so this happens only with a world generated elsewhere or a changed page address.
- If you have played the same game before in this browser and it starts again with nothing checked, the game asks whether to clear what was saved. Until you answer, it shows nothing of the case, and the Playback Bot waits.

## Playing with no server

A mystery world loaded as a preset plays without a server: the app keeps the checks and hands out the papers itself, and the game starts at once. This local game has a save of its own, apart from any multiworld's. The feature check **Mystery: a case played through with no server** (Tutorial panel) shows it: the game's own careful reader plays the whole case.

## A case as one place in a larger world

A generated world can hold the case as one region, its office, beside other regions. Then:

- Questions can be answered only while you are in the office.
- The world says what else is locked while you are elsewhere: your actions on the case (linking, trust), or also reading that is new, or the whole game. Reading what you have is never locked by the first of these.
- Papers can be anywhere in that world, and you may receive one while you are away from the office.

While you are away from the office the game's page greys what is locked and says so in a line at its top. Under the rule that also locks new reading, a paper you have not begun stays shut until you are back.

In loop mode the office counts only while the Loops queue is parked on it for you to play by hand. The Playback Bot can play a case's region: for each question it asks the page's own careful reader to solve it, so the timeline, links and answers are made on the page as you would make them. With Play the reader works at a pace you can watch; with Instant it solves each question in one burst.

The Playback Bot also works in the `?mode=mystery` links. In the Action Nodes cases it asks the page's reader to solve the questions too. Custom House Fire opened by its link is a world of its own, not a region beside others. There too the page's reader solves each question, and its check is sent when the page shows it solved. Once the goal is reached, the bot has the reader finish the case: the questions that are left, and the story to its end. At the pace you can watch, the whole case takes about a quarter of an hour; with the bot's **Instant** box ticked, under a minute.

In Custom House Fire opened by its link, the Loops panel's **Generate Costs** button turns Loop mode on. Questions you solve on the page still count there, but the Playback Bot plays the Loops queue instead of the page. Press **Exit Loop Mode** in the Loops panel's controls to have it play the page again.

If you click on the page while the bot is playing, the reader stops and the bot says so. Press Stop and then Play to go on. On a server, papers may still be with other players when the bot is done: it then says that the case still needs them, and you can press Play again later.

## Setting

**Page address** (`moduleSettings.mysteryArchipelago.pageUrl`): where the game's page is. The default is the app's own copy, `./modules/mystery-clue-game/index.html`. The panel adds the case of the loaded world to it. The game is also published at `https://peerinfinity.github.io/mystery-clue-game/`; that page follows the game's newest version, so it may refuse a world this app's copy accepts.

**Bot solve pace** (`moduleSettings.mysteryArchipelago.botSolvePace`): how the page's careful reader plays a question the Playback Bot asks for in an ActionNodes world whose goal is the case's question (The Same Monday). `visible` (the default) shows its cursor, captions and speed strip; `instant` solves it in one burst.

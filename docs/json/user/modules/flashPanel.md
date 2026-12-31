# Flash Panel

The Flash Panel plays **Seedling** — the original Flash game, recompiled to run in the browser — as part of an Archipelago world. Opening a chest or picking up an item in the game checks that location, and the items the world gives you appear in the game. It plays the whole original game as the world *Seedling Playthrough*, and it plays the Seedling rooms of a world from the [Procgen Pipeline](procgenPipeline.md).

## Starting the game

1. Load a world that has Seedling in it — for example **Seedling Playthrough** (seed 1) in the [Presets](presets.md) panel, or the page with `?game=seedling_playthrough&seed=1`.
2. Open the **Flash Panel** tab. The status beside its title (the game's name) reads *loading config…*, then *loading wasm page…*, then *click ▶ Start in the game*. The first time, the browser has to fetch the game, which takes a moment.
3. Press **▶ Start** in the game. While the world's rooms load, the game is covered by a note such as *delivering N randomized room(s)…*; the status moves on to *configured* and then *ready*.

With a world that has no Seedling in it, the status reads *no game configured*.

## The panel

From top to bottom:

- **The title and the status.** The title is the game's name.
- **The game.** On a narrow screen, such as a phone, the game is scaled down to fit the panel's width. It is never drawn larger than its own size.
- **The solver's progress line** (Seedling only). While the [Playback Bot](playbackBot.md)'s solver plans a room, this line shows its work so far against its budget, an estimate of the time left, and the best plan it has found. When the solve ends, the line shows the result.
- **Solver** (Seedling only), **Settings** and **Tools**: three sections that open and close when you click their titles. They all start closed. The panel remembers which ones you opened, in this browser.

## Playing

Click the game first: it hears the keyboard only while it has the focus. The controls are the original game's. When you click elsewhere the game lets go of any key you were holding, so the player does not keep walking.

**On a phone or tablet**, on-screen controls appear with the game: a d-pad (it reads diagonals) and the game's buttons — for Seedling **X** (your primary item, and talk), **C** (your secondary item), **V** (the inventory) and, on the *wasm* runtime, **Esc** (the pause menu). They press the same keys the keyboard does, so you can hold a direction and press a button at once. They sit under the game when the screen is upright and on either side of it when it is turned on its side. The **Touch controls** setting shows or hides them.

- **Checks.** Opening a chest or picking up an item in the game checks the location it stands for. The world decides what you get for it, so the item the game would have given you is taken back, and the world's item arrives instead.
- **Items.** The items you hold in the app are the ones you hold in the game — the sword, the shield, keys and the rest. The [Inventory](inventory.md) panel is in charge: an item removed there is taken out of the game too.
- **Found items.** A box in the **Tools** section appears with your first find and lists what you have found, and for whom: *N placement(s) found*, then *item → you @ location* (or another player's name, in a multiworld).
- **The log**, at the bottom of the **Tools** section, keeps every message in order: location checks in cyan, items in green, warnings in yellow, errors in red.

## Letting the bot play

The [Playback Bot](playbackBot.md) plays Seedling in this panel: open the Playback Bot tab, press **▶** (Play), and come back here to watch it walk the player to each chest. The Flash Panel has no bot controls of its own. Loading a Seedling region brings the Flash Panel to the front.

In a world made of game regions the game is covered while you aren't in one of its regions: on the menu it says *You aren't in one of this game's regions.*, and in another game's region it says *Currently playing …* and offers a button to open that game's panel. A covered game takes no keys and stands still until you are back (only the real Flash Player plays on under the cover), and its **Go** and **Resume** buttons are grey. The cover comes only after you pressed **Start** and the rooms are loaded.

## Solver

The **Solver** section shows everything the solver is doing while it plans a room: the goals and steps it tried and how often each worked, the tiles its search reached, and the work it spent. Closed, it still keeps up, so opening it during a solve or after one shows that solve. How often it updates is a setting (see below).

## Tools

The **Tools** section is for looking at how the panel and the game talk to each other; you do not need it to play.

- **Wire Check**, **Read State** and **Configure Bridge** write what the game reports into the log, or set the connection up again.
- **Teleport** (a level, x and y) and **Location** (a location) with **Go** move the player there at once. This is only for testing: a teleport isn't added to the path, so the path no longer fits where you are.

## Settings

The **Settings** section holds the settings you are most likely to change. Each one is the same setting as in the Settings panel (under *flashPanel*), so a change in either place shows in both.

- **Runtime** chooses which version of the game plays. It lists only the versions this game has: *auto* (the default, which plays the recompiled WebAssembly version and says so), *wasm*, *flash* (the original Flash file, played by Ruffle) and, for Seedling, *js* (a JavaScript copy of the game). The tutorials stay on *auto*. Changing it restarts the game.
- **Graphics**, **Camera** and **Lights** (the *js* runtime only) change how the game is drawn, at once: rectangles or the original pictures, the whole room or the original game's view that follows the player, and the night lighting.
- **Game speed** (the *js* runtime only) plays the game at any speed from *0.25×* to *16×* in steps of 0.05 — type it in the box (Enter applies it) or press *1×* (the default, the original speed), *2×* or *4×*. Fades are included. It changes only how fast the game is shown: the game, the bot and the solver do exactly the same things, frame for frame. It takes effect at once. A speed outside the range or between the steps is refused with the reason shown under the box; nothing is changed. Beside the box, *achieved* shows the speed the game is really running at; when your browser cannot keep up with a high speed it says so, and the game then runs as fast as it can (no frame of the game is skipped, only screen updates). Sound effects play at their normal pitch at every speed; at high speeds a sound that repeats quickly is cut short by its own next play. A speed saved as *1x* / *2x* / *4x* by an older version is converted automatically.
- **Sound** and **Volume** (the *js* runtime only) turn the original game's sound effects on or off and set
  the master volume (the sound effects and the music). The JS game waits for its **▶ Start** button, like the wasm
  game: the tap is what lets a browser (a phone above all) play sound. Sound never changes the game: the bot and the
  solver do exactly the same things with it on or off. Both take effect at once.
- **Music** and **Music volume** (the *js* runtime only) turn the original game's music on or off and set its own
  volume, separately from the sound effects: each room's song, the boss music and the pickup and seal jingles,
  changed on the tick the game changes them. Fades follow the game speed; a song keeps its own pitch and tempo at
  every speed. The ▶ Start tap starts it. Music never changes the game. Both take effect at once.
- **Use the save** (shown when the *js* runtime is chosen, or the *wasm* runtime on a build that can keep its save; off by default) keeps the game's progress in this room (the broken rocks, keys, seals, totem parts, slot order and the time of day, on both runtimes) in your browser, and brings it back the next time the same room is loaded. Off, the save is neither read nor written. Turning it on takes effect at once: your progress is written from then on, and a save already stored is read at the next load. Turning it off stops the writing at once, and never rewinds the game you are playing: what it restored at this load stays. The row says so: *takes effect on the next game load*. **Clear this room's save**, under it, removes the stored save of the room that is loaded (only that room's, for both runtimes), with the save on or off; the panel's log says what it removed. The game you are playing keeps its progress until it is loaded again. The Seedling tutorials press it first, so each run starts with no save.
- **Use the save** (shown when the *flash* runtime is chosen on Seedling; off by default; its own setting) is the same switch for the Flash (Ruffle) game's own save, which Ruffle keeps in your browser as `…/shrumsave`. That is one save for the site's Seedling SWF, shared by every room and seed. Off, the game starts with no save and nothing it saves is kept. A save stored before is set aside, untouched, and comes back when you turn it on. On, the game reads and writes its save as it always did. A change takes effect at the game's next load (the row says so: *takes effect on the next game load*): a game that has already read its save keeps it, and two tabs share the one save. **Clear the Flash save**, under it, removes that save (and any save set aside), with the switch on or off; the panel's log says what it removed. A game running when you press it keeps its progress until it is loaded again, and nothing it saves after the press is kept. The Seedling tutorials press it first on the Flash runtime. A native Flash Player keeps its own save files, which these do not reach.
- **Touch controls** (a game with on-screen controls, such as Seedling): *auto* (the default) shows them on a touch screen, *on* and *off* show or hide them anywhere. It takes effect at once.
- **Bot uses the solver** (Seedling) lets the Playback Bot plan each room with the solver, and **Progress refresh** sets how often the solver's progress is shown.

To teleport with a click in another panel, tick **Teleport there in Flash** or **Teleport to it in Flash** in that panel's **On click** strip ([Region Graph](regionGraph.md), [Region Map](regionMap.md), [Locations](locations.md), [Regions](regions.md)). It is there while the game can teleport, and off at first. These teleports are only for testing too: the path no longer fits where you are. In Loop mode the player only moves with the queue: these options do nothing, and the panel's own **Go** buttons are grey, and so is **Resume** on a checkpoint.

The other settings in the Settings panel tune the bot's planning, for developers.

## Learn more

- Tutorials: [watch the bot play](../tutorials/seedling-bot.md), [Seedling rooms](../tutorials/procgen-seedling.md) in a generated world, and [recompile the original game in your browser](../tutorials/seedling-recompile.md) with the [SWF Recompiler](swfRecompilerPanel.md).
- For developers: [the Flash Panel README](../../../../frontend/modules/flashPanel/README.md) and [Seedling in the pipeline](../../developer/procgen/flash.md).

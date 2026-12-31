# Maze Room Panel

The Maze Room is where a generated world's **maze** regions are played. Each maze region is a small grid of floor and walls: walk to the pickups to check their locations, use keys on their doors, and leave through an exit to the next region. The [Playback Bot](playbackBot.md) walks the mazes here too, so this is also where you watch it.

## When it shows a maze

The panel shows the maze region you are in. When you are in another kind of region — a text adventure, a bounce zone, … — it says *Currently playing …* and offers a button to open that kind's panel; while you are in no game's region — on the menu, for one — it says *You aren't in one of this game's regions.* A covered game takes no keys, and the NES game stands still until you are back. The same with no generated world loaded. Entering a maze region brings the panel to the front.

To try it: in the [Procgen Pipeline](procgenPipeline.md), choose the preset **Maze demo (sphere growth)**, press **Run all**, then **Load into frontend**.

## Playing

Click into the panel so it has the keyboard, then:

| Key | What it does |
|---|---|
| **Arrow keys** or **W A S D** | Move one tile. |
| **Space** | Wait one turn. |
| **Backspace** | Delete the last action that has not run yet. |

- **Picking up**: step onto an item to check its location.
- **What a tile shows**: the item that is really there, also when the items were shuffled. The NES view shows the same. The picture is only a picture: you hold an item once the AP state gives it to you.
- **Doors**: a coloured door is solid until you hold its key; then it is drawn as a faint dashed outline and you can walk through.
- **Leaving**: step onto an exit (green) to go to the region it leads to. An exit drawn red is closed until you have what it needs.
- **Hazards**: red paths with arrows. A move into a hazard's path is refused (the turn still passes). If no move is safe, you are sent back to where you came in.

### What the map shows

| Mark | Meaning |
|---|---|
| Blue circle | You. |
| Green border | Where you came in. |
| Green tile / red tile | An exit, open / closed. |
| Coloured circle | An item. A red border means its location is behind something you do not have yet. |
| White Archipelago logo | An item for another player. In a Seedling room it is the colour logo. |
| Coloured block / dashed outline | A door, shut / open. |
| Diamond | A mana pickup (Loop mode). |
| Tan square | A block you push by walking into it. |
| Red square | A block you move by striking it (Fire pushes it away from you; the spear pushes it the way you face). |
| Pale blue disc | An ice turret. Strike it with a weapon and it becomes a block that Fire moves (a red square). |
| Yellow ring | A button: filled while you or a block stand on it. |
| Yellow disc with a red / grey tint round it | A pulser and its reach. Red while its button is held: it pushes blocks out of the tinted cells, and you cannot step into them. Grey while it is quiet. |
| Black | Fog: tiles you have not seen yet (with **Fog of war** on). |

In the Seedling playthrough maze, an obstacle that the original game keeps open stays open once you have opened it:

- The ones the world's logic tracks, such as the key locks, are part of the saved game.
- The other rocks stay broken, and the other chests let you pass from every side, until you load another world or reload the page. Resetting the player or the loop keeps them. To put them in a saved file, tick **Maze: Opened Rocks and Chests** in the [JSON panel](./json.md).
- Two rocks in a late room come back on each visit, as they do in the game.
- If a rock opens or closes while you are somewhere else (you loaded a file, for example), you see it the next time you enter its room.

The [NES view](#the-nes-view) keeps both groups too.

In a Seedling world, the room is drawn in the original Seedling graphics, with the marks above on top. See **Seedling art** below.

## The controls

The map comes first. Under it are the view switches and a status line, then sections you can fold and unfold by clicking their titles: **Runtime** first, then the rest. **Action queue** starts open; the others start folded.

### Under the map

- **Fog of war** hides what you have not seen yet. You see your own tile and its four neighbours. In a Seedling level that is split into several regions, a tile you have seen stays shown when you walk on into another region of the level.
- **Seedling art** (shown only in a Seedling world, such as the Seedling playthrough maze presets): draws the room in the original Seedling graphics, from the same art library the Seedling JS runtime uses. The maze is then drawn at 32 pixels a tile, and the marks above sit on top of the picture, slightly see-through. It is on by default. Untick it for the plain grid. The picture has no animation. The things the maze tracks are drawn as their own sprites, as they stand right now: you, facing the way you last moved or turned; rocks, locks, burnable trees and dark traps until you clear them; pushed blocks where you pushed them, each kind as its own sprite (an ice turret you strike turns into its broken shell); pulsers; buttons pressed while you or a block stand on them; arrow traps; and each item as its own Seedling picture (the Archipelago logo for an item with no Seedling picture), gone once you take it. Anything with no picture in the art library, such as a rope, keeps its mark. Hover the checkbox for the art's credit. A few doors, landings and items sit half a tile off Seedling's grid. With the art on, they are drawn where the game has them: the mark of such a door covers the door's own spot, an item is pictured on its spot, and when you land on such a spot you are drawn there until your first move. The tile you stand on and step onto is still the whole tile underneath, as in the plain grid, which keeps every mark on its tile.
- The **status line** names the region you are in ("Loaded region: …"). In a world with item actions it also holds their buttons: the turn arrows and one button per action (such as **Z: sword**), then the way you face. Your inventory follows.

### Runtime

**Runtime** picks how the panel plays a maze: **JS** (the panel's own canvas, the default) or **NES** (the [NES view](#the-nes-view)). It is the same setting as **Maze Room › View** in the Settings panel, and it is saved. A change takes effect at the next region load; until then a line under the status line says **NES view starts at the next region** (or **ends**). Going back to JS, the NES view first finishes the step it is in: what that step opened or picked up is counted, and a step that crosses into another part of a level and onto an exit takes that exit, so the JS view starts in the room behind it. If the exit is refused, the JS view starts at the crossing. The line appears however the setting changed: here, in the Settings panel, or from a tutorial.

### Action queue

Every move you make is an entry here: ↑ ↓ → ← for moves, ◌ for waits, ✓ for checks. Click an entry to insert your next moves before it; **Clear pending** removes the ones not yet run. In a Loop-mode world, saved best paths for this room appear as buttons below, to replay one.

### Play this room

- **Explore** walks to the nearest tile you have not seen, again and again, until the room is uncovered. It stays in the room: it never walks onto an exit. When nothing else is left, it walks up to the exits you have not seen and stops beside them. In a Seedling level that is split into several regions, it uncovers the whole level. (With fog off, there is nothing to uncover.)
- **Reset Player** starts your visit to this room again: you go back to where you came in (in Loop mode, to the room's entrance), and blocks you pushed, obstacles you struck and buttons you latched are back where the room starts them. Explore, the playback bar and the Playback Bot go on from there too. In a Seedling level that is split into several regions, you go back to the entrance you came into the level by, also when you have walked on into another of its regions; the path is cut back to the step that brought you into the level. If you came in by no entrance (the game started or was reloaded here), you go to the room's entrance, or in a split level to the entrance of the region you are in. In Loop mode you stay in the region you are in, also in a split level. The NES view doesn't have this button; its own **Reset** is described under [The NES view](#the-nes-view). While the Loops queue walks you, the button does nothing. The movement keys and the item buttons do nothing during any automatic walk.
- A walker that plays **this room only**: it fetches the room's items, then visits its exits. **⏭** Instant, **⏯** Step, **▶** Play, **⏹** Stop, **↺** Reset, at the chosen **Speed** (actions per second). Its step log is shown below it. **↺** makes **▶** forget which exits it has used here and whether it was done or stuck, and empties the step log. You stay where you are, and the room stays as it is; **▶** then plays the room from there, without fetching items you already have. If a block you pushed shuts every way out, use **Reset Player**. While something walks you, ↺ is grey; press **⏹** first. When you leave the room before the walk does (**Restart** in the Menu panel, or a move from another panel), an Explore or a **▶** walk ends; press again to start another.
- **Whole world: Playback Bot ▸** brings the [Playback Bot](playbackBot.md) forward, reopening it first if its tab was closed, to play a whole world instead, following its solution from region to region.

### Edit this room

- **Edit in Maze Lab ▸** opens the room you are playing in the [maze lab](procgenLab.md). Change it there and press **CLOSE**: the room in your game changes, and you go on from where you stand. The changes last until a world is loaded again. They don't change the world's logic, so a wall in the wrong place can cut off a check. Items you place are only drawn: walking over them gives you nothing. A check keeps its own item, and its lock if it had one, unless you put something else in its place; the panel then names the check. A room made from a Seedling level is only shown; change it in the Seedling editor, or make a copy.
- The **Verifier** lists the room's exits and locations with what each one needs, and warns when one can't be reached from the room's entrance. It checks by itself when a change comes back from the lab, and when you press **Rerun**. In another room it is empty until you press **Rerun** there.

### Rules as data

The **Paths & obstacles** and **Compiled rules** boxes show the room's rules as data, for the curious.

To build a maze of its own, outside any world (for trying the wall biomes), use the maze lab's **WALL MAZE** line in the [Procgen Lab](procgenLab.md).

## In Loop mode

In a world built with **Enable loop mode**, a **Mana** line appears: every step and wait costs mana, also when **Explore**, the play button, the Playback Bot, the queue or a recording makes it, and when it runs out the loop starts over (see [Loops](loops.md#mana-and-experience)). While the [Loops](loops.md) panel is running its queue, it drives the maze — your keys, the queue and **Explore** wait until it stops. An **Explore Region** of that queue does what **Explore** does here: it uncovers the room and stays in it.

A level that is split into several regions is one block of that queue: you, a recording or the bot can walk over the lines inside it and back, and only leaving the level goes on to the next block.

The panel remembers fog, Seedling art, and which sections you opened or folded.

## The NES view

Pick **NES** in the **Runtime** section (or set **Maze Room › View** to **nes** in the Settings panel). At the next region load, the panel then plays the loaded world as an NES ROM, built in your browser, in place of its own canvas. Nothing else changes: checks, items, exits and the goal go to and from the same AP state as the JS view, and only one view plays at a time.

The NES screen is at the top of the panel. Under it are three sections you can fold: **NES ROM** (open at first: Build ROM, Download .nes, Pause, Reset, Save state, Load state, and the ROM's status and message lines), **Keys** (the key help) and **Runtime** (the same chooser as in the JS view), both folded at first. The panel remembers which you opened or folded. A line between the screen and the sections says **NES view ends at the next region** while Runtime says JS.

- **Keys** (click the screen first): arrows or WASD move, Space or Z waits (A), X is B, Enter is Start, Shift is Select. They work only while the panel has the keyboard.
- **Build ROM** builds the ROM again for the loaded world (a world generated in the app included) and starts it in the room you are in, at the place where you entered it. It is greyed out while the Playback Bot, the Loops queue or a recording walks for you. **Download .nes** saves that ROM as `<game>-<rom id>.nes`, for any NES emulator.
- **Worlds that also have other kinds of rooms** (a text adventure, for example) play in the NES view too. The NES game holds the maze rooms.
  - When you leave a maze for another kind of room, the NES game waits and that room's own panel plays. When you come back, you stand where the JS view would put you.
  - If the world starts in another kind of room, the NES game starts at the first maze room you enter. The **Reset** button under **NES ROM** in such a world restarts the NES game in the room you are in.
  - The status line counts only the checks in the maze rooms, for example **checks 2/2 in the maze rooms**.
  - There is no **Download .nes** for such a world: the file would be only a part of it.
- **Rooms you changed in the maze lab** ([Edit in Maze Lab ▸](#edit-this-room)) are in the NES game too.
  - The NES game is built with your changes at the next region load that starts the NES view, and each time you press **Build ROM**. The message line then says **It has your changes from the maze lab.** The .nes file you download has them as well.
  - If you change a room while an NES game runs, that game keeps the old room. A line under the ROM's buttons says so, until you press **Build ROM**.
  - The NES can't play some of the things you can place. With one of these in any room, the panel shows the JS view for the whole world and says why:
    - pulsers, one-sided locks, moving hazards, arrow traps in a wall, and exits;
    - a wall, or anything else that covers a check;
    - a trap that pulls you in, when an item or a check is within its reach, or when the same room has a block, a button, something you strike (a rock, a pole or a rope), or another such trap that needs a different item;
    - rocks, poles, ropes or blocks that take the same action but need different items in different rooms.
  - After a refused **Build ROM** you go on from where you came into the room, and the room starts afresh. Erase the thing in the lab, and the NES view is back at the next region.
  - Your changes don't change the world's logic, in the NES view as in the JS view. A wall in the wrong place can make the game impossible to finish, also in the .nes file.
  - If you open a way to an item that normally needs something first, you can reach it too early. Without a server connection the NES view then takes the item off the floor and you don't get it, until you press **Build ROM** or change the view. With a server connection the check is sent.
- **Pause**, **Reset** (a power cycle: the ROM asks again for every item it was given) and **Save state** / **Load state** (in this tab only). After Reset or Load state you are in the NES game's room everywhere in the app, not only on the NES screen. After Reset the path is cut back to your last stay in that room; Load state adds a step that names no exit. Checks stay checked.
  - **In loop mode** you stay in the loop's room. Reset restarts the NES game in the room you are in. Load state does not load a state that was saved in another room, and says so on the message line.
- **The Playback Bot** plays the NES game by pressing its buttons. It walks as in the JS view, as fast as the game goes.
  - While it walks, the arrows, A, B and Select do nothing. **Stop** ends the walk after the step it is in. You can hardly pause during a walk: the next step closes the pause menu and starts a paused game again.
  - The item action the walk used last stays selected.
  - While the NES game is being built, nobody moves. The walk begins when it is ready.
  - If you change **Runtime** during a walk, the walk goes on in the new view from the next region on. In a split level the player then starts where they entered the region.
  - If the NES game did not start, or no longer answers, the Bot stops and says so, and what to press.
  - ▶, Step, Instant and Explore of the JS view do not play the NES game. A walk you started with one of them ends when the NES view comes up.
- **Recordings** (Record and Playback blocks of the Loops queue) work in the NES view as in the JS view. A recording made in one view plays in the other, and each step costs the same mana.
  - **While a recording plays,** a key stops it after the step it is in, and that key is your own next step. Start, Select, **Pause** and **Save state** don't stop it. **Reset** and **Load state** do, and the message line says so.
  - If you change **Runtime** while a recording plays, the new view comes at the next room. Inside a split level it comes when the recording is over; if the recording stops early there, it comes when you walk into the next part or room.
  - **While you record a visit,** **Reset** or **Build ROM** starts the recording over if it puts you back where you came into the room. Otherwise nothing of this visit is recorded.
  - **Load state**, or a change of view after your first step, also means that this visit isn't recorded, and the Loops panel says so. **Reset** can start the recording over.
- **In Loop mode** a step costs the same mana as in the JS view, whoever makes it: you, a Bot block of the Loops queue or the Playback Bot. In some mazes your own steps cost mana with Loop mode off too, as in the JS view. When the mana runs out, a new loop begins and the NES game jumps to the start room.
  - Pressing A with nothing marked is a wait, and a wait costs a step.
  - Load state does not give back the mana you spent since you saved.
  - With Loop mode off, a check you step onto with your last mana is not given, as in the JS view, unless it is in the start room. On an ordinary tile the NES game restarts then. You can collect the check on a later visit.
  - When your last mana goes on a step into the next part of a level, you see that part for a moment before you are at the start.
  - If the NES game does not answer or did not start, a Bot block stops the queue, and the line in the Loops panel says which button to press.
  - A maze with mana pickups is not built as an NES game; it plays in the JS view.
- **Start** (Enter) opens the **pause menu**: the whole screen shows one picture for each kind of item you hold, in item order, without counts. Items that arrive still appear in it. Start again closes it and the room comes back. (The feature check **NES maze view** in the Tutorials panel shows it.)
- **Item actions** (in a room where items can be used, such as a Seedling room with rocks):
  - You face a direction. Your picture has a small square on that side, as in the JS view.
  - The arrows move you and turn you; a blocked move still turns you. Hold **B** (X) and press an arrow to turn without moving.
  - **A** uses the selected action toward the way you face. A sword, for example, breaks the rocks it reaches. A broken rock stays open until you leave the room.
  - **Select** (Shift) picks the next action. The actions you can choose are the ones you can use now, plus **Wait**, which only lets a turn pass. In a room you enter, your choice stays if you can still use it; otherwise the first one is chosen.
  - The pause menu then has rows:
    - the actions you can use now, each as its item's picture (an action that needs several items shows the one item only it needs);
    - Wait, a grey square with a W;
    - the other items you hold.
  - A **>** marks the selected action in the menu. The arrows move it, and moving it selects. A does nothing in the menu.
  - In a room without item actions, A waits, as before.
- **Blocks and buttons**:
  - Walk into a block to push it one cell, if the cell beyond is free. A block that only an item moves (a spear block, for example) moves when you use that item with the block in its reach.
  - A block pushed into water or a pit that takes blocks is gone.
  - A button is down while you or a block stand on it. A latching button stays down from the first press until you leave the room. A door a button opens is open while its button is down.
  - Blocks and latches are set up again each time you enter the room, as in the JS view.
  - A block is a square in the block colour (a block only an item moves has its own colour). A button is a ring, filled while it is down.
  - After a push, the two cells are drawn again over the next frame or two. A button you press in that time is not lost: it acts right after.
  - Some latching buttons set an event, as in Seedling. Once the AP state holds the event, the button stays down every time you enter the room. A door it opens stays open.
- **Obstacles that stay open**: where the JS view keeps an obstacle open once you have opened it, the NES view does too: after you leave the room and come back, after **Reset**, and after **Load state**.
  - These are the ones the world's logic tracks (some rocks, chests, trees, locks and buttons), and the other rocks and chests the maze remembers. What you opened in one view is open in the other.
  - If the list of the other rocks and chests gets shorter (you loaded a file, for example), the ROM shuts them at the next **Reset** or **Build ROM**.
  - Some locks open only from one side. Once open, you can walk through from both.
- **Levels with several regions**: a Seedling level can be one room split between several AP regions.
  - Walking into another region's part of the room asks the app, as an exit does. If the app moves you (in loop mode it may refuse), the ROM carries on in that region. If it refuses, you go back to the cell you came from.
  - A location on the cell you walked onto counts only once the app has moved you there.
  - A button you press while the app answers is not lost: it acts right after.
  - Some cells can be entered from one side only, or only with an item (for example Swim from above). Blocks cannot be pushed onto them either.
- Items arrive one per frame, in the order the AP state gave them. Opening an exit asks the app where you go: the ROM follows only when the app moved you.
- **The ROM follows you.** When something else moves you to a room (another panel, a walk along a path, a loop reset), the ROM goes there too, to the place where the JS view would put you. The room is set up fresh, as at any entry, also when it is the room you were in. While the ROM is paused, it goes there when you press Play. A move between two regions of the room you are in leaves you where you stand, and the app shows the new region until you next walk into another region or take an exit.
- If you load another world while a ROM is being built, the ROM of the world you loaded last is the one that starts.
- **Big rooms scroll.** The screen shows 15 by 14 cells. In a bigger room the view follows you, keeps you in the middle, and stops at the room's edges.
  - The view slides one cell in a few frames. A button you press in that time is not lost: it acts right after. An item that arrives then is added when the slide ends.
  - A room can have up to 3,480 cells and be up to 64 cells wide or tall.
- A door that needs an item the world does not have never opens, as in the JS view.
- A Seedling room is drawn in the plain look: coloured squares with letters, not Seedling's pictures.
- A world the ROM cannot hold shows the JS view instead, with one line that says why. If it comes from something you changed in the maze lab, the line says that too. Examples: a room that is too big (over 3,480 cells), more than three checks on one row of a room, a rule the NES game can't check, or a mechanism the ROM does not have yet, such as pulsers.
- **Arrow traps** work as in the JS view: a step that would end in an armed trap's lane is refused. The lane's floor has red dots while the trap is armed and dark dots while it is silent, and a yellow bar marks the trap's own cell. A room with two groups of traps shows the JS view instead.
- **Ropes and light poles** work as in the JS view: stand beside one, face it and use the item that strikes it. A rope is a plain square and a light pole a plain yellow square. Once cut or lit, its cells are drawn as floor and you can walk over them. If the world keeps it open, it is still open after you leave the room, after **Reset** and in the other view.
- **A door that something elsewhere opens** is a red square until the AP state holds the event that opens it.
- **Lava traps** work as in the JS view: a step into a trap's reach ends on the trap's own cell, once you hold what it asks for. A step that only skims the reach leaves you there, and the next step or wait (A) beside the trap ends on it. The floor the trap reaches has orange dots while it can pull you and dark dots while it cannot, and the trap has a dark mouth. The NES view does not say which trap is ready, and gives no reason when a step between two of them is refused.
- **The .nes file on its own**, in an emulator with nothing connected to it: no step costs mana and there are no loops. The ROM gives you your own items as you find them, and nothing on a tile that holds another player's item. So a world made for two or more players may not be possible to finish that way: an item you need can be in another player's world. It has the world's starting items from the start. It begins in one start room only, and it doesn't get what the app collects by itself. A world that needs either can still be stuck in its first room.
- When the ROM reaches its goal it says **Goal reached.** Your goal is still counted from the AP state, as it is in the JS view.

To go back, pick **JS** in **Runtime**. The canvas returns at the next region load.

## Learn more

- Tutorials: [the Guided Tour](../guided-tour.md) and [Procgen: Sphere growth](../tutorials/procgen-sphere-growth.md).
- [The procgen substrates](../../features/procgen-substrates.md).
- For developers: [the maze substrate](../../developer/procgen/maze.md); the NES view and the ROM: `frontend/modules/nesRom/README.md`.

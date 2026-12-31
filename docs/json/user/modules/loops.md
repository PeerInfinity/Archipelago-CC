# Loops Panel

The Loops panel runs **Loop mode**, which turns a world into an incremental game. Instead of acting directly, you build a **queue** of actions — move to a region, explore it, check a location — and the queue runs, spending **mana**. When the mana runs out the loop starts over from the beginning, but the **experience** each region earned stays, so every loop gets a little further. It works with any world, and generated worlds can be built for it.

## Starting Loop mode

- A world generated with **Enable loop mode** in the [Procgen Pipeline](procgenPipeline.md) — for example the preset **Maze hazards + loop mode (sphere growth)** — turns Loop mode on when you load it. If there is no Loops tab, it opens by itself, behind the tab you are looking at. Loading a world that brings no costs turns Loop mode off again.
- For any other world, the panel first says **No cost data loaded** and offers two buttons. **Generate Costs** works out each action's cost from the world's solution; **Accept Defaults** gives every move and every check a fixed cost. Either one enters Loop mode.
- **Enter Loop Mode** / **Exit Loop Mode** (under **Controls**) switches it by hand. A world that only works in Loop mode (one with Journey to Ascension or Idle Loops zones) cannot leave it.
- When you leave Loop mode before the queue is done, the queue stops, and the path is cut to where you are: the moves you really made stay, and the entries that weren't done go. The panel then says how many. Your recordings and custom queues stay. If the visit is being recorded, the recording goes on and is saved when you leave the room.

## Mana and experience

- Each loop starts with a full **Mana** bar: 100, plus 10 for each item you have received (some kinds of zone add more). Every action spends mana while it runs; the bar shows what is left.
- When the mana reaches 0, a new loop starts: you go back to the start region, mana refills, and the queue goes back to its first action. With **Auto-restart when queue complete** off, the queue then stops, the line under the mana bar says that the mana ran out, and **Start** or **Resume** goes on. A **Bot** block in a maze stops like that with it on, too.
- Each region gains **experience** as you spend mana in it. Every level makes that region's actions 5% cheaper (the **+N%** beside the level). Experience survives resets.
- In a maze, every step costs the same mana whoever makes it: you, **Explore**, the play button, the Playback Bot, a **Bot** block or a recording. It is paid in the room where the step is made. If the mana runs out during an **Explore**, a new loop starts, as with your own steps. If a recording costs as much as your mana or more, it runs out part way each time; with **Auto-restart when queue complete** on, the queue tries again by itself until the experience makes the room cheap enough, or you press **Pause**.
- Where a maze's steps cost mana, the queue shows what each walk will cost, worked out beforehand, with the unchecked locations it picks up on its way. A price can change a moment after you add an action. **Explore** shows **–**: how far it walks isn't known. After an Explore, **<** before the mana left means that it will be less than shown.

## A new loop

A new loop starts when the mana reaches 0, and when you press **Restart** or **Clear Queue**. You go back to the start region,
collected mana tiles in a maze are there again, and games such as Journey to Ascension and Idle Loops start their own run again:
what you did in the current run is lost, as when the mana runs out. Journey to Ascension keeps its perks and maximum energy; Idle
Loops keeps what you explored, its skills and the action lists you wrote. Experience, discovered places and checked locations stay.

A new loop also starts at once when you remove the queue entries that brought you to where you are: with **✕** on a move already
made, with **Trim Path** at an earlier region, with a map click that begins the path at the start, or when you
**Use** a saved queue that leaves an earlier room by another exit. If the queue was running, it
runs again from its first action; if it was paused, it stays paused. Removing a check, or an action that hasn't been played yet,
starts no new loop. If you remove the action that is being played in a maze, the player stops where they are.

A new loop starts as well with a route click on a map while you are playing yourself and not the queue: the way is written into the queue, and the
queue runs from its first action (see [Clicks in other panels](#clicks-in-other-panels)). A recording you are making then is not saved.

You are asked before such a click starts a new loop; if you cancel, nothing changes. **Trim Path** at a region you
haven't reached yet only shortens the queue.

A walk you started yourself in a maze ends when a new loop starts, also in the start region.

## Idle Loops rooms

Within one loop an Idle Loops room stays as you left it: smashed pots and picked locks are used up until the next loop, also when you
come back to the room. Your gold, your other items and your stat levels go along from room to room.

Each visit in the queue has its own action list in the game. A new visit begins with an empty list, and an empty list stops the game:
write the list, then press Play. Playing a recording or the **Bot** does not change the list you wrote; it is there again when you set
the visit back to **Manual**. The list keeps the step into the next room too, so with Play
pressed the next loop plays the room and leaves it by itself. Put new steps before that step: what stands behind it is never played.
If you change the queue to another exit, change it in the list as well; until then you leave by the old one.

The numbers of a recording are those of its last playback. If one recording is used for two visits of a room in one loop, the second
costs more, because less is left there. The list then shows the higher number, and may say **May not finish** although a first visit
would cost less. You can use the recording all the same.

## The queue

Below the mana bar there is one block per region the queue visits, starting with the region you start in. Each block's header shows the region's name, its **Level**, its discount and an experience bar; click the header to open or fold it. A maze level that is split into several regions is one block, under the level's name: the queue has no moves from part to part, because the maze walks there by itself. Leaving the level costs its price once (in a maze where every step costs mana, each step costs as usual), and the level has one Level and one experience bar. Opened, the block has one **Explore Region** for the whole level, one list of the exits that leave it and one of its locations. The same goes for a place of an Action Nodes world, which has no Explore. The queued actions are listed in the block they run in, each with its cost, the mana that will be left after it (red when there will not be enough), and how long it will take. **✕** removes an action; removing a move keeps what comes after it; entries that no longer fit are grey, and the queue skips them. An entry fits when you are in its room, whichever way you came in. Only a recording needs its entrance.

In a maze, a queued move takes the exit it names, also when another one to the same place is nearer. If there is no way to that exit, the queue stops; where several exits lead to the same place, the panel says which exit it was. A queue saved before this rule keeps the exits it names, so it can take a longer way and cost more than it did.

Open a block to add actions:

- **Explore Region** queues an explore of that region. It earns experience and uncovers the region's hidden exits and locations, one each time, in a level from any part you can get to: Loop mode turns Discovery mode on (unless the world's own **Discovery mode** says Off — see the [Discovery panel guide](discoveryPanel.md#loop-mode-and-a-worlds-own-discovery-mode)), so what you have not discovered yet is shown as **???**. Tick **Repeat** to queue it again each time it finishes. It goes on while an explore costs mana or finds something; after one that did neither, the tick goes off.
- **Exits** — click an available exit to change where the block leaves to. The rest of the queue stays; what no longer fits turns grey. In a level of Seedling each exit has a name that says what it is: *level_15 (stairs)*, *(edge)* for a way off the level's edge, *(door)*, *(pit)*, or *(boss)* for a way that opens when the boss there is beaten. Where several of one kind lead to the same place, the row and column of the tile come with it, counted from 0: *level_17 (pit r3 c12)*. In other games, where a region has several exits to the same place, a queued move shows the exit's own name in brackets. An exit in grey with the line *can't be reached: only pits and walls around it* is one that nobody can walk to, whatever they hold. No click queues it.
- **Locations** — click an available location to queue checking it in that block, before its way out.

If the queue has already been through the block, such a click starts a new loop. You are asked first; if you cancel, nothing changes. The same goes for the **✕** of an action and for **Use** of a saved queue.

### Clicks in other panels

The [Locations](locations.md), [Exits](exits.md) and [Regions](regions.md) panels and both maps ([Region Graph](regionGraph.md), [Region Map](regionMap.md)) each have an **On click** strip. While Loop mode is on, it has one more row, **In Loop mode**, for a click on a location or an exit:

- **Same as above** (the default) — the click does what the strip says otherwise, if Loop mode allows it (below). A click does not send the Playback Bot in Loop mode.
- **Add it to the Loops queue** — the click adds the one action to the end of the queue. The queue has to end in that region; if it doesn't, the Loops panel says so. In the Regions panel, with **Show All Regions** off, the click acts at the block you clicked in: an exit changes where it leaves to, a location is added there.
- **Rebuild the Loops queue up to it** — each click clears the queue and puts a path to the clicked place there. The panel asks once, when you choose it. Without a way there the queue stays as it is, and the Loops panel says so.

In Loop mode nothing goes past the queue, so some choices of the strip are switched off. They stay chosen, say *(not in Loop mode)*, and count again when Loop mode is off:

- Both **Teleport … in Flash** options, everywhere. The [Flash panel's](flashPanel.md) own teleports too.
- **Go through it now**, **Check it now** and a map's **Check all accessible locations there**, everywhere, also in a region you are playing yourself. A click there does nothing, and the panel names the choice to make: **Add it to the Loops queue**. The [Spoiler Checklist](spoilerChecklist.md) checks nothing either.
- In an Action Nodes world, moving inside one of its regions is free, so **Go through it now** works there. A move to another region costs, and only the queue makes it. A check is earned by its action, so **Add it to the Loops queue** queues that action. In the Regions panel, with **Show All Regions** off, the action goes into the block you clicked in, before the move out of it. An exit you click there replaces that move, if there is one; one that leads to another region changes where the whole region is left.

In a region you are playing yourself, leave by the game's own exits; a click set to **Add it to the Loops queue** adds to the queue there too. Each panel's choice is its own. A button in the Menu panel adds the way there to the end of the queue. You go there when the queue runs.

In a Journey to Ascension zone, the first exit in each loop needs the zone's Travel task. The zone's other tasks are then locked until the next loop.

A route set in a map's strip (*Extend the path from its end*, *Restart the path from the start*) only writes the queue in Loop mode. You go there when the queue runs, and pay as usual:

- A queue that hasn't started waits for **Start**. A running one goes on by itself to what was added, a paused one stays paused, and one that has ended waits, unless **Auto-resume** is ticked.
- While you are playing yourself and not the queue, the click starts a new loop, and the queue runs from its first action. It stops again at a room you play by hand. You are asked first; if you cancel, nothing of the click happens.
- *Restart the path from the start* puts the new way in place of the whole queue. Once a move has been made that starts a new loop too, and you are asked first.
- *Add the check to the path* does the same with the check behind the way. If there is no way to the region, nothing is added.
- Rooms on the way are discovered when the queue gets there.

A check a game makes itself (a question solved in the mystery game, a treasure picked up in a maze) is never put into the queue by these settings.

Queues and Loops saves from before the levels were one block may hold moves from part to part. They are left out when such a queue is loaded.

## Running it

The queue always begins in the start region. While it is empty, a click that would add something in a later region is ignored, and the
panel says so. **Start** takes you back to the start region when the queue begins from its first action; **Resume** leaves you where you
are. Hard Reset takes you there too. When the queue stopped at a later entry, or **Step** took it there, **Start** and **Resume** go on
with that entry if you are in its room: no new loop, the mana is not refilled, and nothing already done is played or paid again.

When a block's turn comes and its game's panel is not open, Loops opens it. A panel you closed yourself stays closed; the line under the
mana bar then says that the queue waits for it, and how to open it. The same line says when the Bot could not finish an entry.

| Control | What it does |
|---|---|
| **Start** / **Pause** / **Resume** | Run the queue, or pause it. In a maze, **Pause** stops the player at the next step, also while a recording plays; the button says **Pausing…** until they stand still. **Resume** goes on from there. Until then the movement keys and **Reset Player** do nothing. |
| **Restart** | Start a new loop: a walk under way stops, you go back to the start region, the mana is refilled, and the queue runs from its first action. |
| **Step** | Run the next action, then pause. A recording is played to the end of its room, and a room you play by hand waits until you leave it. At the end of the queue it becomes **Reset**: back to the start, mana refilled, paused. |
| **Clear Queue** | Remove every action and start a new loop: a walk under way stops, you go back to the start region and the mana is refilled. |
| **Expand All** / **Collapse All** | Open or fold every block. |
| **Compact View** | Show the queue as one table. |

The line under the mana bar says what is running: *Action N of M: …* with its progress, or *Queue idle*, *Queue paused*, *Queue complete*.

## Controls

Click **▼ Controls** to unfold the rest:

- **Speed** — how fast actions run (100× to start with). **Instant** finishes each action at once.
- **Auto-restart when queue complete** — keep looping on its own after each reset. A new loop also starts each time the queue ends.
- **Auto-resume on new action** — a finished queue carries on as soon as you add an action.
- **Auto-remove completed actions** — drop actions from the list once they have run.
- **Auto-open games** — entering a room brings its game to the front. Without the tick, the panel you are looking at stays, also when a room waits for you to play it by hand. It is the same switch as **Auto-open** in the row under the [Mana line](quickLaunch.md#mini-panels). Some games do not begin while their tab is behind another: Seedling waits for its **▶ Start**, and in Firefox some games stand still. If such a game has not begun 15 seconds after its block's turn came, Loops says so: *The queue waits for the Flash Panel. Open its tab.* The line can also show for a moment while a game loads slowly or the Bot works out a long way.
- **Save Game** / **Load Game** keep the loop's progress — mana, experience, block settings — in your browser. Each world has its own save, for the last 20 worlds you saved, and once you have played, Loops also saves by itself every minute. **Export** / **Import** save it to or load it from a file; with nothing saved, or a file that can't be read, the panel says so. **Hard Reset** clears the queue, all experience and what has been discovered, and refills the mana (it asks first).
- **Clear Explore Actions** removes every queued explore.

## Generated worlds: playing a region yourself, or by the bot

In a generated world, each region's block has a **Mode**:

| Mode | What happens when the queue reaches the region |
|---|---|
| **Manual** | The queue stops so you can play the region yourself in its panel (the [Maze Room](mazeRoom.md), [Bounce Demo](bounceDemo.md), [Noiz2sa](noiz2sa.md), …). Leaving by the exit the queue expects carries it on. Any other exit skips to the next entry that fits; if none does, you play on by hand. |
| **Record** | Like Manual, but your visit is recorded: the actions, mana and time it took. In the maze, steps it walks for you (Explore, the play button) are recorded too. Every recording is kept until you delete it. The newest one from the same entrance is used, and "Change queue…" picks another. If it leaves by another exit than planned, the queue goes on at the next entry of the room it leads to. If no recording starts from the entrance you come in by, the queue waits for you to play the room. The same actions again only update the numbers. A room without a list of actions (Bounce, for example) still keeps only its last result. In the maze, **Reset Player** (**Reset** in the NES view) starts the recording over if it puts you back where you came in; otherwise this visit isn't recorded. |
| **Playback** | Replays the recorded visit (available once there is a recording — **● recorded**). In a maze every step costs mana again, as when you made it. In a Journey to Ascension zone it does the Travel task before it leaves, unless the zone is already finished in this loop. If the recording stops before the exit, play the rest by hand; the next loop plays it again. **Record next time**, beside the message, sets the block to Record. |
| **Bot** | The bot plays the region in its panel. The line above the blocks names the entry it plays. |

New blocks start in **Record**, and switch to **Playback** after a recording (**Auto-switch to Playback after recording**). Under **Controls**, **Default block mode**, **Set all blocks** and **Set all Instant** change every block at once; a block's own **Instant** box replays it at once. In an opened block, **Change queue…** lists the saved queues that start where you come in; **Use** picks one, and the plan then leaves by its exit.

An opened saved queue shows its steps: arrows and signs for the maze, the game's own pictures for Idle Loops, each with how often it is done. ⇥ is the way out, and a pale picture is a step that is switched off in the game's list. Point at a step to read what it is, or tap it: the words then stand under the row until you tap it again or tap another one.

Beside a saved queue you see what it changed: the mana and the items it gained or lost, and what it **needs** at the start. When a queue has been played to its end, these are the numbers of that last run. A room you have already played in the same loop can cost less, because some things there are paid only once.

The **Remaining** column goes on from these real numbers after a room that plays a measured recording, not from its listed price.

Under **May not finish** stand the queues that need more than Loops expects you to have in that room, each with the reason, for example "needs 95 mana, 60 expected". You can still use them. It is an estimate: what you start a new loop with (not what you may still hold from before), plus the changes from the blocks before. If an amount isn't known, for example your items after a room you play by hand, the queue stays above without a word, so a queue above isn't promised to finish either. At exactly 0 mana the loop is over. Items that a queue lacks often mean only that a step is left out. The numbers of a queue you haven't played for a while can be too high; one full playback puts them right.

To let the bot do all of it — choose what to queue, loop after loop, until the world is finished — use the [Playback Bot](playbackBot.md#in-loop-mode).

## Learn more

- The [Loop Stats](loopStats.md) panel shows each queued action's cost and the mana left, this loop and the last.
- Tutorials: [Journey to Ascension in Loop mode](../tutorials/procgen-loop-mode-jta.md) and [everything, in Loop mode](../tutorials/procgen-loop-mode-everything.md).
- [Loop mode, the feature](../../features/loops.md).
- For developers: [loop recording](../../developer/procgen/loop-recording.md).

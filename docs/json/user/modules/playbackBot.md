# Playback Bot Panel

The Playback Bot plays the loaded world for you. It follows the world's sphere log — the solution path, sphere by sphere — walking to each location in order and checking it, moving between regions on the way. In a generated world it drives each room's own game: it walks the mazes, plays the text adventures, jumps through the bounce zones, survives the Noiz2sa runs and plays the Seedling and Journey to Ascension rooms. Open the room's panel beside it to watch.

## Before you start

The bot needs a world with a sphere log. Either:

- generate one in the [Procgen Pipeline](procgenPipeline.md) and press **Load into frontend**, or
- load a preset that has a sphere log in the [Presets](presets.md) panel.

Until then the panel says **No sphere log loaded.** Once one is loaded, the status line reads *Sphere log loaded: N entries.* Without one, **Check next: Any reachable location** still works (see below), so the bot stays usable under the note.

## A first run

1. In the Procgen Pipeline, choose the preset **Maze demo (sphere growth)**, press **Run all**, then **Load into frontend**.
2. Open the **Playback Bot** tab and press **▶|** (Step). The bot takes one action and stops; the status line says what it is doing, for example *Sphere 0.1 → walking to "…" (1/5)*.
3. Open the **Maze Room** in another column, then press **▶** (Play) to watch the bot walk the rest of the world. **⏹** stops it.

When it is done, the status reads *finished — N locations visited* and the world's Victory has been found.

## The controls

### The Bot bar

| Control | What it does |
|---|---|
| **▶\|** Step | Takes one action — one step towards the next target — and stops. |
| **▶** Play | Plays the run at the chosen speed. |
| **⏹** Stop | Pauses. **▶** carries on from the same place. |
| **☑ Instant** | A box, not a button. While it is ticked, **▶** and **▶\|** run every leg at once, so the run cannot be watched. Only the box turns it off: **▶**, **▶\|**, **⏹** and the **Speed** leave it as it is. It starts unticked when the page loads. |

**Speed** sets how many actions the bot takes per second (0.5 to 30 Hz; 4 to start with). Drag the slider or type a number.

### Sending the bot with a click

A click in another panel can send the bot. Each panel has its own setting for that, in its **On click** strip:

- the [Locations](locations.md#the-on-click-strip) panel, the [Region Graph](regionGraph.md#the-on-click-strip) and the [Region Map](regionMap.md#the-on-click-strip): **Check the location** → *Send the bot to check it*;
- the [Exits](exits.md#the-on-click-strip) panel: **Take the exit** → *Send the bot through it* (an exit of the region you are in).

The bot goes to the place you clicked, checks or takes only that, and stops. It works in a game without rooms too: the bot then goes from region to region by itself. A newer click replaces an older one, and **⏹** ends it. A place the bot cannot go to is refused, and the strip's second line says why. If the Playback Bot panel is closed, the click opens it.

While the bot is in a run, a click does not send it and the run goes on; press **⏹** Stop first. In Loop mode a click never sends the bot.

With any other choice the bot leaves your clicks alone. It never takes a check that a game makes by itself.

### Manual walk-to

Pick a region, type a cell's **x** and **y**, and press **Go**: the bot walks the player there, across other regions if it must. Useful for looking at one room. **⏹** ends the walk, and so do **▶**, **⏯**, turning Loop mode on and choosing another target source. It is greyed out while a run is playing.

### Target and status

- **Target:** the location the bot is heading for (— when it has none).
- The **status line** says what the bot is doing now; the log below it keeps every status in order, so you can scroll back to see what happened.

**The planned path.** While it walks toward a goal, the bot holds its plan: the hops still to take, then the goal (a location to check, or an exit to take). The plan shrinks as each hop lands, is replaced whenever the bot chooses again, and is cleared on Stop or a new world. The [Region Graph](regionGraph.md) draws it in magenta (its **Show the Playback Bot's planned path** checkbox, on by default). The **Discovery: only what it has found** source plans from only what the bot has found, so an exit it has not taken shows as `→ ???`. The **Sphere log, in order** source shows the route it has already chosen to its next location; this is only a display and changes nothing it does. **Any reachable location (timer)** and Manual walk-to have no plan. In Loop mode the bot's walk is the Loops queue, which the graph already draws in purple.

If the bot cannot do something, the status says so — for example *blocked: the check of "…" did not land*, or *error: no path from …* when the next location cannot be reached.

**When no walk leads on.** In a game without rooms, outside Loop mode, the bot then restarts from the menu and walks on from there, in a run and after a click that sends it to a location. The log says *restarting (no walk from …) → …*. It only restarts when the start has a way to the place. With **Discovery: only what it has found** it first walks back out the way it came, and restarts when no way it has found leads to anything new; it can't know a way it hasn't found. The bot goes by the game's data, which doesn't say whether you could go back to the start in the real game at that moment. A Manual walk-to never restarts there.

While connected to a server, a check counts once the server confirms it (its echo marks the location checked here a moment after the send), so the status can read *waiting for the server to confirm the check of "…"* for that moment. A check the client refused as out of logic still reads *did not land*.

## In Loop mode

In a world built with **Enable loop mode** (see the [Loops](../../features/loops.md) feature), the bot does not move the player itself. Each loop, it writes the Loops panel's queue for you — the moves to its target, then the check, or an explore when the target is not discovered yet — runs it until the mana runs out, and plans the next loop. **▶|** then plays one whole loop, and the **Instant** box changes nothing; the Loops panel's own speed settings apply instead of the bot's **Speed**. The status shows the loop number, the action and the mana left. If it says *waiting: Generate Costs first (Loops panel)*, do that in the Loops panel.

**Loop mode, when a task is not affordable** chooses what the bot does when the next check costs more mana than one loop has:

| Choice | What the bot does |
|---|---|
| **Explore as far as mana allows** (the default) | Goes as far along the way as the mana allows and spends the rest exploring there, which earns experience and discovers more. |
| **Explore the target region only** | Goes straight for the task; when even the moves cost too much, explores the start region to earn experience. |
| **Keep attempting the task** | Queues the whole task anyway; the mana it spends still earns experience. |
| **Random task each loop** | Picks a random explore or check that is available, a different one from the last loop's when it can. |

When a walk finds no way to the exit the bot queued, the bot puts that exit aside, takes another way or does something else, and tries the exit again once you hold something new or something has opened.

The bot keeps going loop after loop until the world is finished or you press **⏹**. It also ends when only exits it put aside lead on; the status then names them: *finished — 12 loops; put aside: level_17 (pit r3 c12)*.

## Any reachable location

**Check next** chooses what the bot checks:

- **Sphere log, in order** (the default) — the solution path, as described above.
- **Any reachable location** — no sphere log needed, so it works in any game, online or offline. Outside Loop mode the bot checks the locations directly, without walking to them:
  - **▶** checks the locations that are reachable now, one at a time at the bot's **Speed**, in the **Walk order** (below). It goes on as more become reachable.
  - With **Instant** ticked it checks everything that is reachable at once, again and again. Use this for a big game. You can tick it while the bot runs.
  - **▶|** checks one reachable location. **⏹** stops.
  - When nothing is reachable, the bot waits for the next item while you are connected to a server, until you press **⏹**. When you are not connected, it ends and says how many locations are left.
  - In Loop mode this choice plays loops instead: each loop goes for the reachable location nearest to where loops start, with the goal's location last. Turning Loop mode on while the bot checks directly stops it; press **▶** again to play loops.

Switching **Check next** stops whatever is running. The panel remembers your choice.

## Walk order

With **Check next** set to the sphere log, **Walk order** chooses which of its locations the bot walks to next. With **Any reachable location**, it chooses which reachable location the bot checks next, one at a time (Instant checks them all at once, so there it changes nothing). The bot does not move between those checks, so every route is counted from where the player stands. **Sphere log, in order** then means the sphere log's order where one is loaded, and the game's own list for the rest; the orders that look at a sphere treat every location as one sphere when no sphere log is loaded.

- **Sphere log, in order** (the default) — exactly as listed.
- **Cheapest in the current sphere** — any location of the lowest sphere not yet finished, the one with the cheapest route first: the fewest returns to the menu, then the fewest region changes. Inside one sphere every location was reachable before any of them was collected, so any order there is still a valid playthrough. Before returning to the menu from a place it cannot walk out of, the bot first collects anything else it can walk to from there.
- **Cheapest reachable location** — the cheapest route among every location reachable now, from any sphere.
- **Cheapest in the current sphere, grabbing on the way** — as **Cheapest in the current sphere**, and when the route to the chosen location passes another location the bot can check now, at no extra region change, it checks that one on the way first.
- **Cheapest reachable, avoiding pockets its item does not open** — as **Cheapest reachable location**, but a location in a place the bot could not walk out of, even holding the item found there, counts as costing one extra return to the menu, so such places are visited later.
- **Cheapest reachable, avoiding pockets, grabbing on the way** — both of the above.
- **Cheapest reachable, looking two locations ahead** — as **Cheapest reachable location**, but each location is judged by the cheapest pair of locations that starts with it: the route there, plus the cheapest route on to a second location from there, with the first location's item already in hand.
- **Avoid the menu** — plans the whole game ahead, from where the player stands, trying to stay out of the menu, and then follows that plan. For that it reads where the items of this world lie. It clears some obstacles early, where that saves a return to the menu later, and it may walk more than the other orders. Where no order without the menu exists, the plan has few returns, which is not always the fewest possible. When the plan no longer fits, for example after an item came from another player, an obstacle could not be cleared, or you moved the player yourself, the bot makes a new one. Loop mode keeps its own order.

The orders after **Cheapest reachable location** are optional; the default stays **Sphere log, in order**. All the cheapest orders keep the location that holds the goal for last. Measured on the Seedling playthrough of 2026-10-25 (returns to the menu / region changes): in order 4 / 383, **Cheapest reachable location** 0 / 299, looking two ahead **0 / 294** (the best there), **Cheapest in the current sphere** 0 / 367, and with grabbing on the way 0 / 313. Looking ahead is not always better: on Wargroove it walks 46 region changes where cheapest reachable walks 44, and on Coding Adventure it is 2–4 worse. Known gap, not yet explained: on Seedling's second dungeon the offline measure predicts a different visiting order for looking two ahead than the bot takes in the game. In the game it checks the same locations in the same order as the other cheapest orders: no returns to the menu and 39 region changes to the Shield. Avoiding pockets measured worse on Seedling too (0 / 318 on 2026-10-24). Seedling's level exits mostly lead one way, so most deep rooms cannot walk back to the start and are counted as pockets, and the order then detours around them. The line under the target shows the run's counts: restarts, region transitions and legs. Loop mode always follows the sphere order. Changing the walk order stops a running walk, and the panel remembers your choice.

## Clear the route's events first

**Clear the route's events first** (off by default; the panel remembers it) adds one step to a sphere-log walk. Some games remember an obstacle you cleared (a door opened, a rock broken), and a later location's room can depend on it even when no access rule says so. With this on, before walking to a location the bot first walks to each such event that the solution path cleared earlier in the same room set, in the solution path's order. It skips one it already holds, one whose own rule it cannot meet yet, and one it cannot reach, and it says which in its log. If the walk to one fails, the bot drops that event for that location and walks to the location as before. Only games whose world exports these events and which room set each region belongs to are affected (today, the Seedling presets); for any other game the option changes nothing.

## The mini view

The full panel's **⤡ Mini** button, at its top right, shrinks the bot into a **mini row** above the middle column (so does **Make mini** in the [Quick Launch](quickLaunch.md) panel's **Mini panels** section): its five buttons and its status line (cut short — hover it for all of it), on one row when the column is wide enough, and **⤢**, which expands it back into the full panel. The run carries on untouched either way. With **Checks** on too, the "Checked: …" line rides in the same row.

## Without a generated world

In an ordinary game's preset (one that is not procgen, such as Adventure), the bot has no rooms to walk: it checks each location and moves between regions directly, one action per tick at the chosen speed.

## Learn more

- Tutorials: [settings and the Playback Bot](../tutorials/procgen-settings-and-bot.md), [a mixed world](../tutorials/procgen-mixed-world.md), [Journey to Ascension in Loop mode](../tutorials/procgen-loop-mode-jta.md), [everything, in Loop mode](../tutorials/procgen-loop-mode-everything.md), [Seedling: watch the bot play](../tutorials/seedling-bot.md) and [from a generated world to a multiworld](../tutorials/procgen-to-multiworld.md), where the bot's checks go to a real Archipelago server.
- For developers: [playback and debugging](../../developer/procgen/playback-and-debugging.md).

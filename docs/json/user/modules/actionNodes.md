# Action Nodes

Action Nodes is a puzzle played in loops. The world is a map of actions, each with a price, and a loop gives you only so much to spend. When it is spent the loop begins again, and you try a better plan with what you have learned and received. The six time loop cases of the [mystery game](mysteryArchipelago.md) are played on it: there an action is a visit, and the price is time.

## Opening a world

To play a mystery case, open its link:

| Case | Link |
|---|---|
| The Noon Bell | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=noon-bell) |
| The Closing Film | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=closing-film) |
| The Count at Ten | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=count-at-ten) |
| The Last Tide | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=last-tide) |
| The Same Monday | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=same-monday) |
| Before the Poll | [play](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&case=before-the-poll) |

Two worlds are not mysteries: [the small example](https://peerinfinity.github.io/Archipelago-CC/?game=action_nodes_example&seed=1), and [Omsi Town](https://peerinfinity.github.io/Archipelago-CC/?game=action_nodes_omsi_town&seed=3), modelled on the first town of Idle Loops.

They turn Loop mode on when they load. These links open a world to play alone, with no server. The six mystery cases can also be played in a multiworld: see [Play a mystery case in a multiworld](../mystery-multiworld.md).

## The panels

- **Region Graph** is the map. Each card is one action.
- **Loops** holds the queue of what you have planned, and runs it.
- **Action Nodes** lists all the actions of the place you are in, indented under the action that opens them, with a button that does what a click on the card does. Click an action's name to see what it needs and gives. The ways to other places stand last, under **Exits**. **Expand All** opens every line, **View in Region Graph** shows this place on the map, and the **Completed before** tick box shows or hides what you did in earlier loops.
- **Mystery Game** (mystery cases only) shows the story. A visit brings a paper there, and questions are answered there.
- When you open a case from the links above, **Playback Bot** can play the world for you.

## Reading a card

A card shows the action's name, how many times you have done it this loop out of how many are allowed, its price, what it needs and what it gives. Where doing an action again makes it cheaper, the card also shows the action's **Level**. A check mark means its location has been checked.

- **???** is an action you have not discovered. Doing an action reveals what it leads to. In a mystery case a visit also keeps its name back until what it needs is there: *??? needs a paper*, *??? needs a question solved*. Some questions are kept back the same way. The Inventory's *Show unowned items* lists every paper by name, so leave it off if you don't want hints.
- A **blocked** card marks the need that is not met.
- In a timed case a card may also show its hours, such as *available 12:00–13:00*.
- *completed before · loop 1* means you did it in an earlier loop. Click it to see what you did to get there.

## Playing a loop

1. **Click a card** in the Region Graph to add the action to the queue, once. If it cannot be done, the card says why and nothing is added.
2. Repeat until you have planned the loop.
3. Press **Start** in the Loops panel.
4. When the time or mana runs out, the loop ends. Plan the next one.

An action that can be done more than once has a **Perform all remaining** button, which queues as many as you can afford.

All the actions of a place are open to you while you are there: nothing needs to be walked to, and the Loops panel shows the place as one block. An action that needs another one done first still does.

To have a click plan a route instead, turn off **Perform the node's action once** in the Region Graph's **On click** strip.

**What a new loop resets:** how often each action was done, and any stats and resources gained.

**What you keep:** items received, checks sent, what you have discovered, and what you have learned.

## Time and places

In a mystery case the pool is the day. Two more things matter:

- **Hours.** Some visits are open only at certain times. If you are early, the wait is added and paid for. If you are too late, try again next loop. Some cases say only *not now* until you have learned the hours.
- **Places.** In The Last Tide the town has three parts, and going from one to another is an action of its own, such as *Go to the upper town*. Clicking a visit somewhere else shows the way there and the total time, and asks before adding it.

## Coming back later

Opening a case's link again starts a new loop. What you did in earlier loops still shows as *completed before*, but the checks start again from none, because without a server nothing keeps them.

In a multiworld the server keeps your checks and the items you have received. Connecting again starts a new loop with all of them.

If you have played a mystery before in this browser and open it anew with nothing checked, the game first asks whether to clear what was saved. **Clear it** forgets your timeline in the game and the earlier loops, and you begin at loop 1. **Keep it** leaves everything as it was. Reloading the page doesn't ask. The game's own **Start over…**, in its Settings, clears the same things at any time; checks you have made and papers you have received stay.

## More

How it works inside, and how a world is written: the developer page [ActionNodes Substrate](../../developer/procgen/action-nodes.md).

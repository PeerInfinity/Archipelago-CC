# Loop Stats Panel

The Loop Stats panel is a ledger for the [Loops](loops.md) queue: for each queued action, what it costs and how much mana will be left after it — in this loop, and as it was at the start of the last one, so you can see the experience you earned making actions cheaper. It is only useful in Loop mode.

## Reading it

The rows stand under a heading for each room or level, with the same name as in the Loops panel; a second visit has its own, like *Cave (2)*. Each row is one queued action, with two columns:

- **Curr** — what the action costs, or the mana left after it, in the current loop.
- **Prev** — the same, as it was at the start of the previous loop. It shows **—** until the first loop reset, and wherever the last loop had another action in that place: after you add an entry at the front, that is the whole column until the next loops have run.

A row is drawn red when the mana will run out before or during that action, has a blue edge while it is running, and is faded once done. Click a row to open its details: the action's **Base cost**, the discount from the region's **Level**, the **Final cost**, and the mana **Remaining** after it.

At the bottom, **Total Cost** adds up the queue and **Final Mana** is what will be left when it ends — red when the queue costs more than one loop has.

A room that plays a saved queue is one row, *Saved queue, leaves to …*, with the mana its last full playback really cost. A line under it says what else it changes, like *Idle Loops: gold −10*. It is red, with *needs …*, when you would have less mana than that at its start, so that the mana would run out on the way. **Final Mana** can still be green then: a saved queue may also bring mana, and at its end there would be enough. It has no details to open. A saved queue that was never measured is listed action by action, with the usual prices.

An entry that the queue passes over stays in the list, grey, with *skipped* or *doesn't fit*. It has no numbers and does not count in the sums.

Where a maze's steps cost mana, an **Explore** shows **–** instead of numbers, because its cost isn't known beforehand. It is left out of the sums: **>** before the total cost means that the queue costs more than shown, and **<** before the mana left that less will be left.

## Options

- **Show mana cost** — show each action's cost in the columns.
- **Show remaining mana** (on by default) — show the mana left after each action.
- **Show headings** (on by default) — the headings of the rooms. Without them the rows stand in queue order.
- **Show extra lines** (on by default) — the lines under a saved queue, and the grey entries. A red row stays red without them.

With both numbers on, each cell reads *cost / remaining*. The **Inventory** tab beside **Mana Costs** is not in use yet.

## Learn more

- [Loops](loops.md) — the queue, mana and experience.
- [Loop mode, the feature](../../features/loops.md).

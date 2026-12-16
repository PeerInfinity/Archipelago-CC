# Play a mystery case in a multiworld

This guide sets up one case of the [mystery clue game](https://peerinfinity.github.io/mystery-clue-game/start.html) as one player's game in an Archipelago multiworld. The other players can play any Archipelago games.

Seven cases can be played this way. Each is a game of its own:

| Game | Checks | Its world |
|---|---|---|
| `Mystery - The Fire at the Custom House` | 25 | in the repository |
| `Mystery - The Last Tide` | 12 | in the repository |
| `Mystery - The Noon Bell` | 14 | you build it, [step 2](#2-build-the-cases-world) |
| `Mystery - The Closing Film` | 15 | you build it |
| `Mystery - The Same Monday` | 6 | you build it |
| `Mystery - Before the Poll` | 9 | you build it |
| `Mystery - The Count at Ten` | 13 | you build it |

**The Fire at the Custom House** is the longer case:

- **Each question is a check**: `Question 01` to `Question 24`, and `The case solved`, which is the goal. Solving a question in the story sends its item to whoever it belongs to.
- **The papers are items.** You hold four from the start. The other twenty are shuffled into the multiworld, so a statement you need may be in a friend's treasure chest. Four filler items called `Nothing new` make up the number.

**The other six are time loop cases**, played on [Action Nodes](modules/actionNodes.md):

- **Visits and questions are checks.** Some visits hold more than one. The goal is the case's main question, such as `Where is the wages box now?`.
- **The papers are items**, and you start with none of them. Some cases add filler items called `A loose note`.

## Who needs what

| Person | Needs |
|---|---|
| The **host**, who generates the multiworld | A copy of this project's repository, because the cases are in it and not in the standard Archipelago release |
| The **detective**, who plays the case | A web browser |
| Everyone else | Whatever their own game normally needs |

One person can be both host and detective.

## 1. Set up the host's copy

```
git clone --recurse-submodules https://github.com/PeerInfinity/Archipelago-CC.git
cd Archipelago-CC
python scripts/setup/setup_dev_environment.py
```

Then activate the Python environment the script made: `source .venv/bin/activate` on Linux and macOS, `.venv\Scripts\activate` on Windows. The [Getting Started guide](../developer/getting-started.md) has the details.

## 2. Build the case's world

Skip this step for The Fire at the Custom House and The Last Tide.

For any other case, run its command in the repository's folder. It turns the case's rules file into a world Archipelago can use, an `.apworld` file, and puts it in the `custom_worlds` folder, where `Generate.py` looks for it. Build each case you want to play; once is enough until you update the repository.

The Noon Bell:

```
python -m world_generator frontend/presets/action_nodes_noon_bell/AP_1/AP_1_rules.json --apworld custom_worlds --game-name "Mystery - The Noon Bell" --victory-location
```

The Closing Film:

```
python -m world_generator frontend/presets/action_nodes_closing_film/AP_1/AP_1_rules.json --apworld custom_worlds --game-name "Mystery - The Closing Film" --victory-location
```

The Same Monday:

```
python -m world_generator frontend/presets/action_nodes_same_monday/AP_1/AP_1_rules.json --apworld custom_worlds --game-name "Mystery - The Same Monday" --victory-location
```

Before the Poll:

```
python -m world_generator frontend/presets/action_nodes_before_the_poll/AP_1/AP_1_rules.json --apworld custom_worlds --game-name "Mystery - Before the Poll" --victory-location
```

The Count at Ten:

```
python -m world_generator frontend/presets/action_nodes_count_at_ten/AP_1/AP_1_rules.json --apworld custom_worlds --game-name "Mystery - The Count at Ten" --victory-location
```

An ordinary copy of Archipelago can generate with the file too: put it in that copy's `custom_worlds` folder. Generating works on a clean Archipelago 0.6.8; the case tested was The Closing Film.

## 3. Write the player files

Make a folder called `MysteryPlayers` and put one `.yaml` file in it for each player. The detective's, `Detective.yaml`:

```yaml
name: Detective
game: Mystery - The Fire at the Custom House
Mystery - The Fire at the Custom House: {}
```

For another case, put its game name from the table above in both places. `{}` takes the default options. The name is the slot name the detective connects with.

Every other player supplies the file for their own game as usual. To try this on your own, use APQuest, a small game that comes with Archipelago, as `Friend.yaml`:

```yaml
name: Friend
game: APQuest
APQuest: {}
```

## 4. Generate

```
python Generate.py --player_files_path MysteryPlayers
```

This writes `output/AP_<seed>.zip`. Inside is a spoiler log that lists where every item went; don't open it if you are playing.

If The Noon Bell is the only game in your multiworld, generating sometimes fails with a FillError (2 of the 60 seeds we tried). Run the command again: it uses a new seed each time.

## 5. Host

**On your own computer:**

```
python MultiServer.py output/AP_<seed>.zip
```

It listens on port 38281. Leave it running. The address is `ws://localhost:38281`.

**For players elsewhere,** upload the `.zip` on the [Archipelago website's host page](https://archipelago.gg/uploads) and create a room. The room's page gives an address such as `archipelago.gg:12345`.

If you set a room password, give it to the detective. The Console panel asks for it.

## 6. Connect the detective

Open this link, with your own slot name in place of `Detective`:

```
https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&autoConnect=true&server=ws://localhost:38281&playerName=Detective
```

The link is the same for every case: the app finds your game by your slot name.

**If the server is on your own computer,** Chrome asks whether the site may reach devices or apps on your local network. Choose **Allow**, or the connection fails. Chrome does not ask this for a room on the Archipelago website.

For a room on the Archipelago website, put its address in `server=`, for example `server=archipelago.gg:12345`.

To connect by hand instead:

1. Open [the app in mystery mode](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery).
2. In the **Console** tab, type the address in **Server Address** and press **Connect**.
3. Type your slot name when asked.

Either way, the Console's status turns to *Connected*, and the **Mystery Game** panel opens the case for that slot. You do not need to load a rules file; the server sends the case's rules.

## 7. Play

In every case:

- Read the story and the papers you hold, and link the evidence until a question is answered. The game's own [How to play](https://peerinfinity.github.io/mystery-clue-game/guide.html) explains the page.
- When a question is solved, its check is sent and the Console says who got what.
- A paper someone else finds for you appears among your papers by itself.
- If you are stuck, the evidence you need may not have arrived. The **Locations** panel shows which checks your papers let you make now. `!hint` and a paper's name, typed in the Console, asks the server where that paper is: `!hint What the night watch told me`.
- Solving the main question completes your goal.

In a time loop case you also plan your visits, loop by loop, as [Action Nodes](modules/actionNodes.md#playing-a-loop) explains:

- A visit sends its check the first time you make it. Making it again in a later loop sends nothing.
- A paper that arrives in the middle of a loop can be used at once, and you keep it when the loop begins again.

You can close the page and come back: connect again with the same address and slot name. The game keeps a separate save for each multiworld slot in that browser, and the server remembers your checks and papers. A time loop case starts a new loop.

## If something goes wrong

| What you see | What to do |
|---|---|
| *Failed to connect to wss://localhost:38281* | Type the address with `ws://` in front. Without it the app makes a secure connection, which a server on your own computer does not offer. |
| *Failed to connect to ws://localhost:38281* | Check that `MultiServer.py` is still running. If it is, the browser is probably blocking the page: open the site settings from the icon beside the address, allow local network access, and reload. Or run the app from your own copy, which needs no permission: `python -m http.server 8000` in the repository, then open `http://localhost:8000/frontend/?mode=mystery`. |
| The connection to another computer on your network fails | A page opened over `https` may use plain `ws://` only for `localhost`. Host on the Archipelago website, or run the app from your own copy, as above. |
| The Console refuses the slot name | Use the `name:` from the detective's player file exactly, capitals included. |
| The game says the world is for another version of the case | The multiworld was generated with a different version of the case than the page has. Update your copy of the repository (`git pull --recurse-submodules`), build the case's world again if it is one you build, and generate again. |
| `Generate.py` says *No world found to handle game* | For a case you build, run its command in [step 2](#2-build-the-cases-world) first, and check the game's name in the player file. For the other two, you are running another copy of Archipelago: run it from this repository's folder. |

## More

- [Mystery Game](modules/mysteryArchipelago.md): the panel and its settings.
- [Action Nodes](modules/actionNodes.md): the map, the loops and the cards of the time loop cases.
- [Mystery: a case in a multiworld](tutorials/mystery-multiworld.md): the one-player version of this, as a tutorial inside the app.

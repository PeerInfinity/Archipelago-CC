# Play a mystery case in a multiworld

This guide sets up **The Fire at the Custom House**, the longer case of the [mystery clue game](https://peerinfinity.github.io/mystery-clue-game/start.html), as one player's game in an Archipelago multiworld. The other players can play any Archipelago games.

In the multiworld, the case is the game `Mystery - The Fire at the Custom House`:

- **Each question is a check.** The case has 25: `Question 01` to `Question 24`, and `The case solved`, which is the goal. Solving a question in the story sends its item to whoever it belongs to.
- **The papers are items.** You hold four from the start. The other twenty are shuffled into the multiworld, so a statement you need may be in a friend's treasure chest. Four filler items called `Nothing new` make up the number.

Only this case can be played in a multiworld today. See [The other cases](#the-other-cases).

## Who needs what

| Person | Needs |
|---|---|
| The **host**, who generates the multiworld | A copy of this project's repository, because the case's world is in it (`worlds/mystery_custom_house_fire`) and not in the standard Archipelago release |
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

## 2. Write the player files

Make a folder called `MysteryPlayers` and put one `.yaml` file in it for each player. The detective's, `Detective.yaml`:

```yaml
name: Detective
game: Mystery - The Fire at the Custom House
Mystery - The Fire at the Custom House: {}
```

`{}` takes the default options. The name is the slot name the detective connects with.

Every other player supplies the file for their own game as usual. To try this on your own, use APQuest, a small game that comes with Archipelago, as `Friend.yaml`:

```yaml
name: Friend
game: APQuest
APQuest: {}
```

## 3. Generate

```
python Generate.py --player_files_path MysteryPlayers
```

This writes `output/AP_<seed>.zip`. Inside is a spoiler log that lists where every item went; don't open it if you are playing.

## 4. Host

**On your own computer:**

```
python MultiServer.py output/AP_<seed>.zip
```

It listens on port 38281. Leave it running. The address is `ws://localhost:38281`.

**For players elsewhere,** upload the `.zip` on the [Archipelago website's host page](https://archipelago.gg/uploads) and create a room. The room's page gives an address such as `archipelago.gg:12345`.

Do not set a room password: the web client has no place to type one.

## 5. Connect the detective

Open this link, with your own slot name in place of `Detective`:

```
https://peerinfinity.github.io/Archipelago-CC/?mode=mystery&autoConnect=true&server=ws://localhost:38281&playerName=Detective
```

**If the server is on your own computer,** Chrome asks whether the site may reach devices or apps on your local network. Choose **Allow**, or the connection fails. Chrome does not ask this for a room on the Archipelago website.

For a room on the Archipelago website, put its address in `server=`, for example `server=archipelago.gg:12345`.

To connect by hand instead:

1. Open [the app in mystery mode](https://peerinfinity.github.io/Archipelago-CC/?mode=mystery).
2. In the **Console** tab, type the address in **Server Address** and press **Connect**.
3. Type your slot name when asked.

Either way, the Console's status turns to *Connected*, and the **Mystery Game** panel opens the case for that slot. You do not need to load a rules file; the server sends the case's rules.

## 6. Play

- Read the story and the papers you hold, and link the evidence until a question is answered. The game's own [How to play](https://peerinfinity.github.io/mystery-clue-game/guide.html) explains the page.
- When a question is solved, its check is sent and the Console says who got what.
- A paper someone else finds for you appears among your papers by itself.
- If you are stuck, the evidence you need may not have arrived. The **Locations** panel shows which questions your papers can answer now. `!hint What the night watch told me`, typed in the Console, asks the server where a paper is.
- Solving the main question, `The case solved`, completes your goal.

You can close the page and come back: connect again with the same address and slot name. The game keeps a separate save for each multiworld slot in that browser, and the server remembers your checks and papers.

## If something goes wrong

| What you see | What to do |
|---|---|
| *Failed to connect to wss://localhost:38281* | Type the address with `ws://` in front. Without it the app makes a secure connection, which a server on your own computer does not offer. |
| *Failed to connect to ws://localhost:38281* | Check that `MultiServer.py` is still running. If it is, the browser is probably blocking the page: open the site settings from the icon beside the address, allow local network access, and reload. Or run the app from your own copy, which needs no permission: `python -m http.server 8000` in the repository, then open `http://localhost:8000/frontend/?mode=mystery`. |
| The connection to another computer on your network fails | A page opened over `https` may use plain `ws://` only for `localhost`. Host on the Archipelago website, or run the app from your own copy, as above. |
| The Console refuses the slot name | Use the `name:` from the detective's player file exactly, capitals included. |
| The game says the world is for another version of the case | The multiworld was generated with a different version of the case than the page has. Update your copy of the repository (`git pull --recurse-submodules`) and generate again. |
| `Generate.py` says the game is unknown | You are running another copy of Archipelago. Run it from this repository's folder. |

## The other cases

Six time loop cases are hosted in the app as well: The Noon Bell, The Closing Film, The Same Monday, Before the Poll, The Last Tide and The Count at Ten. They are played on [Action Nodes](modules/actionNodes.md), and for now only alone, with no server: the repository has no Archipelago world for them.

## More

- [Mystery Game](modules/mysteryArchipelago.md): the panel and its settings.
- [Mystery: a case in a multiworld](tutorials/mystery-multiworld.md): the one-player version of this, as a tutorial inside the app.

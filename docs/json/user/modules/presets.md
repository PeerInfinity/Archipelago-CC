# Presets Panel

The Presets panel is the primary way to load a game into the application. It lists all predefined game configurations and lets you load custom files from your computer.

## Loading a Preset

The panel displays a list of available games. Each game row shows:

- **Game name**
- **Seed buttons** — Click a seed number to load that preset. Seeds with vanilla item placement are marked with a purple "V" badge.
- **Test badges** — Five mini badges (MS, FS, MC, MW, SF) showing test results for each preset. Hover over a badge for details including pass/fail counts.

Click a seed button to load its rules file. The preset details view shows the available files, and the rules are automatically loaded into the state manager.

## Multiworld Presets

Multiworld seeds have a different layout. Instead of a single seed button, you see individual **player buttons** for each player in the seed (P1, P2, etc.), each showing the player name and game. Click a player button to load that player's specific ruleset.

## Loading a Custom File

Click **Load File** at the top to load a rules file from your computer. The panel accepts:

- **`.json` files** — Parsed directly as a rules configuration.
- **`.archipelago` files** — ZIP archives from Archipelago generation. The panel automatically extracts the `_rules.json` file from the archive.
- **`.zip` bundles** — the labs' *Download bundle*: the rules plus the level set, overlay and region atlas. The rules are loaded; the level set and the atlas are kept for the Flash panel and the Region Map; a notification names each document and what was done with it.

## Lab sets

The **Lab sets** section, under the toolbar, lists the sets the procgen labs saved in this browser's document library (today the Seedling lab saves there by itself: a numbered version at each room close, REPORT, download or hand-over, and one rolling draft while you edit). It is closed until you open it, and the library is read only then.

- Opening the section reads the library. **Refresh** reads it again. The list does not update by itself while it is open.
- Each saved set is one row, newest first, with its number of versions and drafts. Open a row to see its versions, newest first: the version number, when it was saved, why (`room-close`, `report`, `download`, `handover`), the set's name and its room count.
- **Drafts** are listed too, marked **DRAFT**. A draft holds only the set and its overlay, with no rules, so its **Load** is disabled and the reason is shown beside it. A draft that won't play (for example, two rooms with the same name) shows why.
- **Load** reads every document of that version from the library by its fingerprint, then loads them exactly as a downloaded bundle file is loaded (see below): the rules are loaded, and the version's level set and region atlas are handed to the Flash panel and the Region Map. If any document is missing or does not match its fingerprint, nothing is loaded and the row says which document and why.
- Loading a version while a game is running does what loading a bundle file does then: the Flash panel starts the newly loaded version. Saving a new version in the lab never changes a running game by itself; only a press here (or any other load) does.
- **Play it** (Flash panel, after **Edit ▸**): when you close a room in the lab that the Flash panel's Edit ▸ opened, the Flash panel offers "saved as version N of … — Play it". Pressing it loads that version just as **Load** here does. If the game you were playing was loaded from **Lab sets**, the close becomes the next version of THAT set (version 2, 3, …), listed under the same entry here. If it came from anywhere else (a preset, the original game, a bundle file, even one with the same content), the close starts a new set, version 1. It needs the Presets panel to be in the layout; without it, the press says so and loads nothing.
- When nothing has been saved yet, or the browser has no storage for it, the section says so.

## Loading while connected to a server

If you are connected to a server and load rules for another player, another game or another room, the app asks first, because checks you make there can be sent to the server as yours. You can cancel, disconnect and load, or load anyway. The same question comes up wherever you load rules, for example in the JSON panel, the editors and the tutorials.

## After Loading

Once a preset or file is loaded, the game data flows into the state manager and all panels update to reflect the new game — the Regions panel shows the world structure, the Inventory panel shows available items, etc.

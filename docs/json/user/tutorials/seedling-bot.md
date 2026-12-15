# Seedling: watch the bot play

*Seedling Playthrough* is the whole map of the original game as an Archipelago world: its 113 levels are the regions, its chests and bosses the locations. The Playback Bot plays it from the world's solution, sphere by sphere, by driving the real game.

Seedling rooms play in the **wasm** build of the original game by default. The **Settings** panel's Flash runtime setting (`moduleSettings.flashPanel.runtime`) can switch them to the **JS** runtime; this tutorial works in either, and uses whichever you have set.

## Play

1. Load **Seedling Playthrough — the whole map as a world** (seed 1) — in the **Presets** panel, or by opening the page with `?game=seedling_playthrough&seed=1`. **Do it** loads it for you.
2. Open the **Flash Panel** tab.
3. Start from no save: in the panel's **Settings** section, press **Clear this room's save** on the **JS** runtime (or a **wasm** build that keeps a save), or **Clear the Flash save** on the **Flash** (Ruffle) runtime (the panel's log says what it removed). On a wasm build that keeps no save there is nothing to press.
4. Open the **Flash Panel** tab and wait for the game page: the panel's status reads *click ▶ Start in the game*, or, on the JS runtime, *JS runtime loaded* or *configured* (the first time, the browser fetches the game's runtime).
5. Press **▶ Start** in the game, if the game shows one. The panel's status moves on to *configured*, and it loads the world's Seedling rooms into the game.
6. Open the **Playback Bot** tab. It says "Sphere log loaded" — the world's solution, sphere by sphere.
7. Press **⤡ Mini** at the top of the Playback Bot: it shrinks to one row above the middle column — its buttons and status line — and the middle column shows the **Region Graph** again. **⤢** at the end of that row brings the full panel back.
8. Press **▶** (Play) in the bot's mini row, then open the **Flash Panel** tab: the bot walks the player to the first sphere's chests. Watch it make its first check.
9. In the bot's mini row, press **⏹** (Stop): the bot pauses where it is, and **▶** would resume it. The *Seedling: the bot through the whole game* tutorial lets it run to the end.

<!-- GENERATED from frontend/modules/tutorials/content/seedling/seedling.js by scripts/tutorials/generate-tutorial-docs.mjs — edit the tutorial, then run the generator; a hand edit here fails the pin. -->

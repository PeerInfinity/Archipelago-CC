### Module: `Presets`

- **ID:** `presets`
- **Purpose:** Provides a UI to load predefined game configurations (`rules.json` files) from the server, load `.archipelago` archive files, or load a custom `rules.json` file from the user's local machine. It acts as a primary entry point for getting game logic into the application.

---

#### Key Files

- `frontend/modules/presets/index.js`: The module entry point for registration.
- `frontend/modules/presets/presetUI.js`: The UI class that renders the panel and handles the file loading logic.
- `frontend/modules/presets/documentBundle.js`: reads and writes the labs' `.zip` bundles (`readBundle`, `classifyDocument`, `BUNDLE_KINDS`).
- `frontend/modules/presets/foldedJsonView.js`: the "Loaded: <file>" view's closed **Show the file's JSON** toggle — the file's JSON is built only on its first open (see Responsibilities).
- `frontend/modules/presets/labSetsSection.js`: the **Lab sets** section's DOM (document library B6), imported at its first open.
- `frontend/modules/procgenCore/labSetList.js`: the section's pure, game-neutral rules (rows, Load blocks, the load plan).
- `frontend/presets/preset_files.json`: The index file that this module reads to discover all available predefined presets.

#### Responsibilities

- **Discover Presets:** On initialization, it fetches and parses `preset_files.json` to build a list of available games and their corresponding preset seeds.
- **Render Game List:** Displays games as rows with columns for game name, seed buttons, and test result badges. Games are grouped by display name (variants like `alttp` and `alttp_vanilla` share a row).
- **Seed Buttons:** Each seed appears as a clickable button showing the seed ID. Seeds with vanilla item placement are marked with a purple "V" badge.
- **Test Result Badges:** Each game row displays five mini badges for test types: Minimal Spoiler (MS), Full Spoiler (FS), Multi-client (MC), Multi-world (MW), and Spoiler Fuzz (SF). Badge states: checkmark (passed), X (failed), or ? (no data). Rich tooltips show pass/fail counts, first failure info, and other details.
- **Multi-World Presets:** Multiworld seeds have a distinct layout with per-player buttons (P1, P2, etc.) showing player name and game name. Each player button loads that player's specific ruleset.
- **Load Predefined Presets:** When a user selects a preset, it constructs the file path, fetches the appropriate `rules.json` from the `presets/` directory, and publishes its content. For multiworld, it tries player-specific `_P{id}_rules.json` first, falling back to standard `_rules.json`.
- **Load Custom Files:** Provides a **"Load File"** button that accepts:
  - `.json` files: Parsed directly as JSON.
  - `.archipelago` files: ZIP archives loaded via dynamically-loaded JSZip library. The module searches the archive for `_rules.json` or `rules.json` and extracts it.
- **A loaded file's view (`displayLoadedJsonFileDetails`):** names the file and holds its JSON behind a CLOSED "Show the file's JSON" toggle (`foldedJsonView.js`), built on the first open from a snapshot of the file as loaded. Nothing is stringified or put in the DOM until then: the old view wrote the whole file, indented, into a `<pre>` on every load, and every later page layout paid for it (seconds a load for a rules.json that carries its own level set). Pinned by `foldedJsonView.test.js`.
- **Bundle member intake (`intakeBundleMembers`):** ONE function for what a bundle's members do once read: region atlases → `putAtlases` (the Region Map's `atlasCache`), level sets → `putLevelSets` (`levelSetCache`, under the computed content hash), one `ui:notification` naming what was cached and what was skipped, then the rules member → `displayLoadedJsonFileDetails`. Its two callers are the zip branch of `loadDocumentFile` and the Lab sets list (through `intakeLibraryVersion`, which classifies a version's members by shape and orders them by `BUNDLE_KINDS`, as `readBundle` does). The zip path's notification text and cache contents are pinned in `presetIntake.test.js`.
- **Lab sets (document library B6):** a closed `<details id="lab-sets-section">` in the games list. At its first open, `presetUI._openLabSets` imports `labSetsSection.js` by a document-relative URL (raw on both boots, so a boot that never opens it fetches nothing new) and hands it the panel's library front (`procgenCore/levelSetLibrary.js` `createLibraryFront`: the `levelSetLibrarySource.dbName` seam ahead of `libraryDbNameOf`) and the intake. The section lists `inventory()` + `entriesOf()` newest first, drafts marked; a won't-play or rules-less entry is listed with Load disabled. Load reads every member by fingerprint (`get({idKey, docId, contentHash})`); any answer other than `held` is shown by name and nothing is put. The connection is closed after every read. Nothing listens for saves (follow-live is a later slice). Rows: `presets/labSetsSection.test.js`, `procgenCore/labSetList.test.js`, and the in-app `seedling-{js,wasm}-runtime-lab-sets-list-loads-version`.
- **`presets.loadLabVersion({lineage_id, entry_id})` (document library B7):** the public function the Flash panel's **Play it** calls after an Edit ▸ close. It answers `{ok, why, name}` through the mounted `PresetUI` (set at construction, cleared at `onPanelDestroy`): `presetUI.loadLabVersion` → the section's `loadEntry` → its own `load`, so it is the Lab sets Load on exactly that entry (never the lineage's newest), with the same refusals and the same intake. With no Presets panel mounted it answers a named refusal and never throws.
- **`presets.labOriginOf({set_id, content_hash, rules})` (F3, lab-edit-version-lineage):** which Lab sets version the game is playing, for the Flash panel's Edit ▸. A Lab sets Load (the list's, or `loadLabVersion`'s) records `{lineage_id, entry_id}` in `presetUI.js` module state beside the very rules object it handed to `files:jsonLoaded` and the level sets it cached; runtime only, never persisted. It answers `{origin: {lineage_id, entry_id}, why: null}` only when `rules` IS that object and the set ref is one of those sets, else `{origin: null, why}`; never throws. Any other load publishes another rules object, and `intakeBundleMembers` (the zip door) clears the record, so a bundle with the same content is never "from Lab sets". Rows: `labSetsSection.test.js` (F3).
- ⚠ Partial put (pre-existing in the zip path, unchanged): the intake puts the atlases before the level sets, so a throw inside `putLevelSets` would leave the atlases put. "A refusal loads nothing" covers the refusals made before any put: a member that is not `held`, a document of no known kind, two of one kind, no rules member.
- **Publish Loaded Data:** After loading a rules file (either from a preset or a custom file), publishes the parsed JSON data on the `files:jsonLoaded` event.

#### Events Published

- `files:jsonLoaded`: Published with the content of the newly loaded `rules.json` and the selected player ID. Payload: `{ jsonData, selectedPlayerId, sourceName }`.
- `ui:notification`: Published on success or error with user-friendly messages.
- `rules:loaded`: Published after successful load as a trigger for offline play enablement. Payload: `{}`.

#### Events Subscribed To

- `app:readyForUiDataLoad`: Listens for this event to trigger its initial fetch of `preset_files.json`.

#### Public Functions (`centralRegistry`)

This module does not register any public functions.

#### Dependencies & Interactions

- **`init.js`**: The `Presets` module relies on `init.js` to listen for the `files:jsonLoaded` event. When `init.js` receives this event, it commands the `StateManager` to load the new rules.
- **StateManager**: Does not interact with the `StateManager` directly. The data it publishes is consumed by the `StateManager` via the `init.js` handler.
- **JSZip**: Dynamically loaded from `./libs/jszip/jszip.min.js` when processing `.archipelago` archive files.
- **Server File Structure**: Depends on a correctly configured `frontend/presets/` directory on the web server, containing a `preset_files.json` index and subdirectories for each game's preset files.

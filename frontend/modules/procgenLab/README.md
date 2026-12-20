# `procgenLab` — the frontend hosts the substrate lab pages

Two panels, one per procgen substrate, each mounting that substrate's
**standalone lab page** in an iframe and talking to it over the existing
`iframeAdapter` bridge. Since slice `procgen-lab-split` (⚖ the maintainer
2026-12-14) they are three modules:

| module | what it is | the page it hosts | standalone URL |
|---|---|---|---|
| `mazeProcgenLabPanel` | the **Maze Procgen Lab** panel | `frontend/modules/mazeRoom/lab.html` | `…/frontend/modules/mazeRoom/lab.html?seed=3&count=4&run=1` |
| `seedlingProcgenLabPanel` | the **Seedling Procgen Lab** panel | `frontend/modules/seedlingDemo/watch.html` | `…/frontend/modules/seedlingDemo/watch.html?source=generate&seed=3` |
| `procgenLab` (this directory) | **Procgen Labs (shared)**: the shared code and the lab-sets database; no panel, its Enabled box always on | — | — |

Each lab module's `index.js` is a few lines: it registers the shared panel
class with its substrate fixed (`registerLab.labPanelClass`) and its own bus
declarations (`registerLab.registerLabBus`). ⛔ The shared module registers no
bus event: a disabled module is never registered, and the labs must work
whatever its box says. `labModules.js` is the one table from a substrate to its
module id, panel type and title (the tab title, the phone tab, the refusals).

Why two modules and not one opened twice: every catalogue in the app (Modules
panel, Quick Launch, phone tabs, Mobile Layout, `ui:activatePanel`) is keyed by
module or componentType, so a second instance of one module had no entry of its
own, and on a phone the Seedling lab could not be opened at all.

⛔ **This module owns no page.** Both lab pages are complete standalone
documents that work with no host at all, and they stay that way: the in-page
bridge (`mazeRoom/mazeLabBridge.js`, `seedlingDemo/watchBridge.js`) is
**dynamically imported, and only when `?iframeId=` is in the URL** — a
standalone load never fetches it. That is measured, not asserted:
`scripts/procgen/check-procgen-lab-hosting.mjs` claim 9 watches the network.

⚖ Constructive-mode arc, slice 4 —
the constructive-mode kickoff §3.5, ruling 6 (*"the
iframe is the way to keep the layout consistent between the two modes"*).
Layout consistency between hosted and standalone is free here because it is
**the same document**.

## The vocabulary lives in ONE file

`frontend/modules/procgenCore/labProtocol.js` — event names, payload shapes as
frozen field lists, and one `assert*` validator per event. Imported by both
bridges AND by this panel, so there is no second spelling of any field.

| direction | event | payload |
|---|---|---|
| host → page | `procgenLab:load` | `{substrate, iframeId, payload}`, optional `opening: {id, room}` |
| host → page | `procgenLab:navigate` | `{substrate, iframeId, search}` |
| host → page | `procgenLab:requestState` | `{substrate, iframeId}` |
| host → page | `procgenLab:release` | `{substrate, iframeId, opening}` |
| page → host | `procgenLab:ready` | `{substrate, iframeId, url}` |
| page → host | `procgenLab:stateChanged` | `{substrate, iframeId, url, source, seed, step, identity, certified, edits, directives, opening}` |
| page → host | `procgenLab:levelChanged` | `{substrate, iframeId, payload}` |
| page → host | `procgenLab:selectTile` | `{substrate, iframeId, tx, ty}` |
| page → host | `procgenLab:openInApworldEditor` | `{substrate, iframeId, rules, source}` |

They are ordinary eventBus events carried over the adapter's existing
`SUBSCRIBE_EVENT_BUS`/`PUBLISH_EVENT_BUS` — ⛔ **no new `MessageTypes`**, so
`shared/communicationProtocol.js` (and the `shared` submodule) is untouched.

**Every payload carries `{substrate, iframeId}`.** Two panels can be open at
once and they share one bus: the adapter forwards a host publish to EVERY
subscribed iframe, and an iframe publish reaches EVERY host subscriber. The
`iframeId` is the address; `labProtocol.addressedTo` is the one routing
predicate.

**One name asks the app to DO something** (APWorld
editor hub, H4c). The others are a host driving a page and a page reporting
what it shows; `procgenLab:openInApworldEditor` carries the document the page
itself compiled and asks for the APWorld Editor to be opened on it. It is a
lab-protocol name rather than a direct publish because a lab page has no app
`eventBus` at all — `apworldEditor:loadRules` exists only on the host side of the
iframe boundary, and this vocabulary is the one transport across it. The panel
FORWARDS it (`apworldEditor:loadRules`, then `ui:activatePanel`) and does not
interpret it; `source` is the PAGE's own word for where the document came from,
and the hub files the session under it. Both are registered publishers of this
module — the bus drops an unregistered publisher with a warn line and no throw.

⚠ `certified` is `true` / `false` / **`null`**. `null` is *"nobody has asked"*
and `false` is *"the oracle said no"* — different facts, kept apart end to end
(the panel prints `CERTIFIED` / `UNCERTIFIED` / `CERTIFIED?`).

## The resend, and why it is not optional

`eventBus` has no replay, and `publish` returns early when an event has no
subscribers at all. A `load` sent before the frame's bridge has subscribed
reaches nobody and leaves no trace. So the panel **queues** a `load`/`navigate`
issued while disconnected and flushes it on `iframe:appReady` (and on
`procgenLab:ready`, which also covers a frame that reloaded). The queue is
one-deep per verb and the last send wins; `navigate` flushes before `load`.

This is `architecture_init_event_races`' mechanism 2 (re-publish on ready) —
not a third catch-up.

## The panel's v1 UI

A status line (`connected · <the page's own identity line> · CERTIFIED? ·
N edit(s)`), an **open standalone** link — the frame's *current* URL minus
`iframeId`/`hostOrigin`, read off the last `stateChanged` rather than off the
initial `src` — and a payload textarea with **SEND** (`load`) and **TAKE** (the
last `levelChanged`).

## The ROOM-EDITOR DOOR (editor integration, W3)

`labRoomEditor.js` beside this file is the host half of the **room-editor
contract** (the editor-integration plan §3.2, §9): a substrate whose
registry entry declares `roomEditor: {kind: 'lab', page, arm}` gets an
`Edit ▸`-shaped door with **no second editor written**, because the door is the
lab page this panel already hosts. Three moves:

1. a SET document in over `load`, with the opening `{id, room}` beside it — each page sniffs it through the ONE
   classifier it already has, so it lands on that page's SET arm;
2. ONE room over `navigate` with the page's own `?source=<arm>&room=<n>`;
3. the folded document back out over `levelChanged`, whose payload is a
   `procgenCore/labRoomEnvelope` (`{kind:'set-record', substrate, room, record}`)
   for as long as a SET arm holds a session. `onSave` fires only when the
   page reports THIS opening as `closed`, which only its CLOSE button does.

⚖ the maintainer 2026-12-20: **only CLOSE saves.** A source switch, a reload, a
closed lab panel or another document is `onLeft()`; a page that did not open the
room is `onRefused(reason, page)`. Exactly one of the three is called, and none
after the host's own `close()`, which tells the page over `release`. The page's
half is `procgenCore/labOpening.js`, the sentences are `labOpeningTexts.js`, and
the states are in `docs/json/developer/procgen/stepped-pipeline.md` § *When an
edited room is saved*.

⛔ **`ui:activatePanel` RAISES THE FIRST PANEL OF A TYPE.** Each lab has its
own type now, but a reader may still open a second lab of the same kind
(`allowMultipleInstances`). Hence two things here: `ProcgenLabPanelUI.raise()` goes through Golden Layout's
own API on the item CONTAINING *this* instance's root (with the event kept as a
fallback), and `labRoomEditor` holds an INSTANCE registry the panel writes
itself into per MOUNT and drops in `destroy()` — a remount that kept the old
entry would hand a caller an iframe that is already `about:blank`.

⚠ It is not cosmetic: Golden Layout hides a non-active stack member with
`display: none`, and `getBoundingClientRect()` on a hidden element is all
zeros — an unraised lab is a canvas the page itself refuses to map a click onto.

`levelChanged` therefore has TWO consumers now: this panel's TAKE box, and
`labRoomEditor`'s wait for the end of its opening.

## Registering it (the two places)

1. `frontend/module-configs/modules.json` — `moduleDefinitions` **and**
   `loadPriority`, all three modules (`procgenLab` first).
2. `frontend/layout-configs/layout_presets.json` — one entry per lab in the
   `full` preset's stack (`mazeProcgenLabPanel`, then `seedlingProcgenLabPanel`),
   with no componentState: the lab's class carries its substrate.

The title, icon, name and column the mobile layout shows come from each lab
module's own `moduleInfo` (`registerLab.labModuleInfo`).

Plus `frontend/init-bundled.js` (`__BUNDLED_MODULES__` + the static import) —
a module enabled in `modules.json` but missing there gets dynamically imported
in bundled mode and duplicates every singleton
(`reference_bundled_modules_registration`).

## Gates

```bash
npx vitest run frontend/modules/procgenLab frontend/modules/procgenCore/labProtocol.test.js \
                frontend/modules/procgenCore/labRoomEnvelope.test.js
node scripts/procgen/check-procgen-lab-hosting.mjs      # boots the frontend, both frames
```

The vitest rows gate registration, addressing, validation, the status
sentence, "open standalone" and the resend, against a minimal DOM stand-in.
They do **not** gate that an iframe loads, that the adapter forwards anything,
or that a page reconstructs a level — the browser row is the instrument for
those.

# seedling-js-hud-fixed — before / after

⚖ The user, 2026-11-30: *"In Seedling, in JS mode, when the camera is set to "room", I don't want the health meter
to move along with the player. I want it to stay in the top right of the canvas."*

`jsRuntime.html?graphics=seedling&camera=room`, standalone (480 × 480 canvas), driven to `Game(12, 160, 256)` —
L12, 640 × 960, drawn at scale 0.5 and centred, so the room picture spans canvas x 80…400. Then ArrowRight is held
until the model's follow camera has moved 80 px (x 88 → 181).

| shot | the hearts (room px, heart 0) |
|---|---|
| `before-1-start.png` / `before-2-walked-right.png` | on the model camera's screen: (329, 184) after the walk — they ride the player |
| `after-1-start.png` / `after-2-walked-right.png` | (628, 0) in both — `drawHealth`'s offset (`Game.as:1544`: 12 px from the right, y 0) from the room's top right |

"Top right of the canvas" is read as the top right of the ROOM PICTURE on the canvas: where the room is letterboxed
(as here), the hearts hug the picture's corner, not the black margin's. Talk bars, the inventory and the covers keep
the model camera's rect (⚖ the user, 2026-10-21); follow mode is unchanged.

## In the real Flash panel (JS runtime, camera "room")

The app at `/frontend/`, `flashPanel.runtime = js`, graphics `seedling`, camera `room`, `seedling_atlas_location`
loaded; the panel's page (iframe `#FlashPanelSWF_1`, 480 × 480, `jsRuntime.html?graphics=seedling`) is then moved
to `Game(12, 160, 256)` through its own `__swfBridge` and ArrowRight is held until the model camera moves 80 px.

The panel's page is ONE canvas (`#game`, 480 × 480) plus the `#status` line. There is no separate full-level image
and no moving canvas element: the whole room is painted into `#game` every frame, and what moved was the 160 × 160
OVERLAY SCREEN that the page drew on the model's follow-camera rect inside the room picture. In `room` mode the
hearts were drawn on that screen.

| shots (iframe element) | heart 0, client px (left, top, right, bottom) |
|---|---|
| `panel-before-1-start.png` → `panel-before-2-walked-right.png` | (1092, 142, 1098, 148) → (1139, 142, 1145, 148): moved +47 px with the player |
| `panel-after-1-start.png` → `panel-after-2-walked-right.png` | (1288, 50, 1294, 56) both: the room picture's top-right corner (canvas x 400, y 0; iframe at client x 894, y 50) |

"Before" is this tree with the page's `hudTo` argument removed: `screenOps` without `hudTo` is byte-identical to
base (`seedlingHudFixed.test.js` pins it against goldens taken from base).

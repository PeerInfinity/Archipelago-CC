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

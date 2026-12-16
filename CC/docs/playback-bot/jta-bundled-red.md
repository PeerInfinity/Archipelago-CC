# Playback Bot × JtA: the bundled-boot red (2026-11-30)

**Rows:** `playback-bot-loop-mode-jta`, `playback-bot-loop-mode-jta-start`
(`frontend/modules/tests/testCases/playbackBotTests.js`).
**Symptom:** on the bundled boot only (`test-substrates-manual.yml -f batch=playback-bot -f bundled=true`), both rows
went STUCK at *"loop 3: pass through region_1_0 via exit_S"*, and the finally-block check *"the JtA game is not left
in instant mode"* failed. This was pre-existing at origin/main `ca489c80b2`. The unbundled boot passed.

**Ruling:** the maintainer, 2026-11-30T04:16:54.535Z, "Yes, fix it (Recommended)" (start the slice), and
2026-11-30T04:31:32.323Z, "Fix the app (Recommended)": *when a game's frame connects or reconnects, the bot's
pending walk is sent again, so it is never lost.* The test stays strict, so the row proves the fix.

## Cause 1: a walk sent before the frame listens is lost (the app)

The JtA iframe is created at boot on both boots. On the unbundled boot, ~11 s of ES-module loading pass before the
tests start, so the JtA bridge has connected by then. On the bundled boot the tests start ~2 s after load, before the
bridge connects. In the measured bundled log the bridge joined during loop 3 (its first initial state carried
`hostResetCount=2`).

A walk is `PlaybackProxy.walkTo` → a fire-and-forget eventBus publish on `jta:playbackControl`. With no frame
subscribed, the adapter forwards it to nobody and does not queue it (`iframeHandshake.js`). procgenPlayer re-publishes
the region on the frame's `iframe:appReady`, but nothing re-sent the walk. The bundled log has 0 *"walkTo: zone
playing toward exit"* lines (the unbundled one has 10), so the zone sat unautomated and the loop never ended.

The bundle registration was not the cause: `jtaSubstrateWrapper` is imported and registered in `init-bundled.js`.

**Fix** (`frontend/modules/textAdventureSubstrateWrapper/playbackProxy.js`, the proxy shared by every framed
substrate: jta, omsi, the text adventure, bounce, noiz2sa):
- The proxy keeps the walk in progress: the latest `exit`/`location` walkTo, with the pacing it was sent under (the
  latest `instant(on)`, and `play(rate)` while playing).
- On the `iframe:appReady` of a frame that listens on its control event (by the adapter's own subscription record),
  it re-sends the pacing and then the walk.
- **No double send.** appReady comes once per page load, after that page's subscriptions, and a fresh page holds no
  walk.
- **When the walk ends.** It ends on stop, reset, a newer walk, its completion (a real region move; for a location
  walk, the snapshot holds the location checked) or a `playback:walkFailed` for its target. A tile walk has no
  completion the host can see, so it is not held.
- **One live proxy per control event**, so a module re-initialised in the page cannot re-send a stale walk; the proxy
  has a public `dispose()`.
- **Cloudberry** keeps its own held walk (`cloudberryDemo/heldWalkTo.js`) and opts out.

**Found on the way.** The first version re-sent the walk, but the row still failed: the walk overtook procgenPlayer's
region re-publish on the same appReady (*"walkTo ignored — no active jta region"*, then *"loaded region"*), because the
proxy had subscribed first. The re-send is now deferred by a microtask. This relies on two things: the eventBus
dispatches all handlers of one publish synchronously, and the region re-publish is synchronous. A real-eventBus row
in `playbackProxy.test.js` pins both. Patching the bus to dispatch each handler as its own microtask makes that row
fail.

## Cause 2: the instant-mode check read a postMessage round trip too early (the test)

`botTestSpeed`'s restore sends `instant(false)` by postMessage, and the row read `isInstantMode()` straight after. On
the unbundled boot, the `await import('…/test-helpers.js')` in between was a real network fetch, which hid the
round trip. On the bundled boot the import resolves from the bundle at once, and a read right after the restore gave
instant=true (measured). The row now polls the readback (3 s). This one is test-side: it is not a race a player meets.

## Evidence (tip `4daec18d8a`)

| What | Base `ca489c80b2` | Tip `4daec18d8a` |
|---|---|---|
| CI repeat ×8, bundled, `-jta` | Rate 0/8 (46353440625) | Rate 8/8 (46355494373) |
| CI repeat ×8, bundled, `-jta-start` | Rate 0/8 (46353443576) | Rate 8/8 (46355496674) |
| playback-bot batch, bundled (manual) | red (reported) | success (46355499903) |
| playback-bot batch, unbundled (test-templates.yml dispatch) | green | success (46355586332) |
| playback-bot job wall time | main median of 3: 297 s | 259 s |
| JSUT suite | 1499 files / 31033 tests | 1499 files / 31049 tests, 0 failed (46355485637) |

Local runs at the tip: each row 3/3 on both boots, and the playback-bot batch 23/23 on both boots. Bundled solo times
went from STUCK (120/180 s) to 10–14 s. Unbundled times are unchanged (6–9 s).

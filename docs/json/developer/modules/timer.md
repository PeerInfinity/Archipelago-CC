### Module: `Timer`

-   **ID:** `timer`
-   **Purpose:** The multiplayer test's location checker: it checks every location that is reachable now in one batch, until nothing new is. It is **headless** and no user control starts it: the Playback Bot's **Any reachable location** does its own checking (`playbackBot/reachableChecker.js`). `begin()`, `stop()` and `determineAndDispatchQuickCheck()` are called by the timer and multiclient test cases only.

---

#### Key Files

-   `frontend/modules/timer/index.js`: The module's entry point: registration and the `TimerLogic` instance.
-   `frontend/modules/timer/timerLogic.js`: The `TimerLogic` class: the timer loop, the delays, and picking the next location to check.

The "Checked: …, Reachable: …" counter that used to sit beside the timer's buttons is `frontend/modules/commonUI/checksLine.js`, a widget the Console mounts.

#### Responsibilities

-   **Timer loop:** `begin()` starts it; each tick waits a random delay in `[minCheckDelay, maxCheckDelay]` seconds (0 by default: as fast as it can), then checks. It stops by itself once every manually-checkable location is checked, or when nothing is reachable (after a short grace period in zero-delay mode, so a just-received item can land).
-   **Location checking:** A tick checks every accessible, unchecked location at once (`stateManager.batchCheckLocations`, and `client.sendBatchLocationChecks` when online).
-   **Quick check:** `determineAndDispatchQuickCheck()` dispatches one `user:locationCheck` for the first accessible, unchecked location, and returns whether it found one.
-   Every `user:locationCheck` it dispatches carries `fromBot: true`, so the Playback Bot's **Route clicks to bot** intercept passes it through.

#### Events Published

-   **`eventBus`**:
    -   `timer:started`: When a countdown to the next check begins.
    -   `timer:stopped`: When the timer is stopped or finishes.
    -   `timer:progressUpdate`: Periodically while running (nothing draws it at present).
    -   `ui:notification`: Quick-check messages.
-   **`eventDispatcher`**:
    -   `user:locationCheck`: Each quick check.

#### Public Functions (`centralRegistry`)

-   **`getTimerLogic()`:** The `TimerLogic` instance (the timer and multiclient test cases drive it through this).

#### Dependencies & Interactions

-   **StateManager**: Reads the snapshot and static data to find which locations are accessible and unchecked.
-   **EventDispatcher**: Initiates `user:locationCheck`, the core action for checking a location.

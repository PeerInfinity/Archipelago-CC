/**
 * ⛓ The event-bus names of the PlaybackController contract that are not
 * method calls (`docs/json/developer/procgen/substrate-registry.md#playback`).
 * Import-free, so a substrate module and the Playback Bot can both name them
 * without importing each other.
 */

/**
 * `{ substrate, target, reason }` — a controller ACCEPTED a `walkTo` and only
 * later found it cannot be walked (Seedling JS J2: the panel came up on a
 * runtime with no feet; the live walk gave up). The Playback Bot turns it into
 * the same terminal, named `error:` status a synchronous `false` gets, so an
 * asynchronous refusal is never a silent wait.
 */
export const PLAYBACK_WALK_FAILED_EVENT = 'playback:walkFailed';

/**
 * ⛓ solver-walk S2 — `{ substrate, target, note, hold? }`: a controller's walk
 * is still live but has something the user should see beside the bot's own
 * status — the JS runtime's solver mode is `solving… 1:52 · limit 5:00 ·
 * budget 640 work units` (the room is held while a worker thinks; the elapsed
 * time ticks once a second), declined and walking, or asking the solver
 * again. `note: null` clears it. Never terminal: a walk that ends badly is
 * `PLAYBACK_WALK_FAILED_EVENT`. ⛓ SHOW THE HOLD — a held solve's note also
 * carries `hold: {elapsedMs, limitMs, budgetWork}` (limitMs 0 = no limit);
 * the bot shows a Stop beside it that calls the controller's `stopSolve`.
 */
export const PLAYBACK_WALK_NOTE_EVENT = 'playback:walkNote';

/**
 * `{ locationName }` — "Route clicks to bot" took a `user:locationCheck` that was not the bot's: it goes no further (the
 * bot walks to the location instead), so nothing was checked or sent. For a sender that keeps account of what it sent
 * (the mystery bridge's checks on their way to a server).
 */
export const PLAYBACK_CHECK_INTERCEPTED_EVENT = 'playback:checkIntercepted';

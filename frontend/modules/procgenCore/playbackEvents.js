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
 * `cause` (optional) is for the player: a key the Loops panel has a sentence for, never a text. `'notRunning'`: the game
 * was not there to take the walk (not started, its panel closed). `'noWay'`: its solver looked for a way and found none
 * within its limits (work budget and time included; not for a player who arrived inside something solid: only a Restart helps there).
 * Without it, or with another, Loops says its general sentence; the Bot's own line reads `reason` alone.
 * The Bot's Discovery source takes `'noWay'` as `noPath`: it puts the target aside and goes on (`playbackBot/setAside.js`).
 * `noPath: true` (optional, the maze's walker) is for the Bot: it searched, and there is no way from where the player stands. For an
 * exit the Bot wants, it then restarts once and walks there from the start.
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

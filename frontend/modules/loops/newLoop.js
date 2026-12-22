/**
 * THE ORDER OF A NEW LOOP (⚖ the maintainer 2026-12-21, 0abe1df1, 6dbfdb3c: at every new loop, however it starts, every
 * game starts its own run again). Both ways in run it: Loops' own (`LoopState._resetLoop`) and a game whose mana ran out
 * (`resourceChannels.fireLoopResetTeleport`).
 *   1 `reset`     the mana is full and `gameState:loopReset` goes out ONCE: every game resets, and a walk under way ends;
 *   2 `move`      the player is sent to the loop start, also when already there: that loads its room anew;
 *   3 `announce`  `loopState:loopReset` goes out ONCE, and what was parked goes on: the room is new by then.
 */
export function runNewLoop({ reset, move, announce }) {
  reset();
  announce(move() === true);
}

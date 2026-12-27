/**
 * The Bounce page's play clock (`loopSupport.playClock`): the seconds the game played on this visit, counted in its own
 * steps, so a page that stands still (a browser gives a hidden page no frames) or is still loading costs no mana
 * (⚖ the maintainer 2026-12-26, d515a1c6). It reports at the start of a visit, once per whole second played, and as stopped
 * just before a check or an exit is sent, so Loops charges what was played before the visit can end.
 * @param {(running: boolean, stats: {gameSeconds: number}) => void} report the bridge's `setPlayClock`
 */
export function createPlayClock(report) {
    let ticksPerSecond = 60, ticks = 0, running = false;
    const say = (now) => {
        running = now;
        report(running, { gameSeconds: ticks / ticksPerSecond });
    };
    return {
        /** A visit begins: the count starts over, at the room's own step rate. */
        start(rate) {
            ticksPerSecond = rate;
            ticks = 0;
            say(true);
        },
        /** One step of the game. */
        step() {
            ticks++;
            if (!running || ticks % ticksPerSecond === 0) say(true);
        },
        /** A check or an exit follows. The next step, if there is one, says that the game goes on. */
        settle() { say(false); },
    };
}

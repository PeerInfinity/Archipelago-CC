/**
 * actionNodes/fixtures/skippedVisits — **A VISIT THE RUN NEVER MADE, ALLOWED ONLY ONCE THE CASE WAS WON** (AN-COUNTTEN-1,
 * The maintainer's ruling 20abbdf8: "Allow it; fix the test"), for the typed record rows (`typedRecordByPage`).
 *
 * The record holds the visits the run made. A visit it never made (its first loop known only from its paper,
 * `byPaper` in `mysteryFirstLoops.js`) is allowed only when the case was won in the last loop played, so no loop was
 * left for it. The won-at loop is the run's own: the host's loop when the goal question's `questionSolved` came. A run
 * that skips a visit without being won, or plays on past the win, is refused.
 *
 * Pure: no registry, no DOM, no I/O (the browser row imports it too).
 * @param {{notMade: string[], wonLoop: number|undefined, lastLoop: number}} run
 * @returns {{ok: boolean, why: string}}
 */
export function skippedVisitsVerdict({ notMade, wonLoop, lastLoop }) {
    if (notMade.length === 0) return { ok: true, why: 'every visit was made' };
    if (!Number.isInteger(wonLoop)) return { ok: false, why: `not made: ${notMade.join(', ')}, and the case was never won` };
    if (wonLoop !== lastLoop) {
        return { ok: false, why: `not made: ${notMade.join(', ')}; won in L${wonLoop}, but the run went on to L${lastLoop}` };
    }
    return { ok: true, why: `not made: ${notMade.join(', ')}; the case was won in L${wonLoop}, the last loop played` };
}

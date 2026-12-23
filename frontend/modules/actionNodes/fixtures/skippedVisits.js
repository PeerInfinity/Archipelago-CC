/**
 * actionNodes/fixtures/skippedVisits — **A VISIT THE RUN NEVER MADE, ALLOWED ONLY ONCE THE CASE WAS WON** (AN-COUNTTEN-1,
 * The maintainer's ruling 20abbdf8: "Allow it; fix the test"), for the typed record rows (`typedRecordByPage`).
 *
 * The record holds the visits the run made. A visit it never made (its first loop known only from its paper,
 * `byPaper` in `mysteryFirstLoops.js`, or not at all: its paper not held either) is allowed only when the case was won in the last loop played, so no loop was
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

/**
 * AN-SKIPOBS-1 (⚖ the maintainer 2026-12-13, 489f1789: "Exempt it"): the observations a run that skipped visits need not
 * place. Exempt only when ALL hold: the skipped-visit verdict is ok; every `from` entry rests on visits not made (none
 * on the story, a `{solved}`, or a visit made); and the derived first loop is null. The last clause is the planner's,
 * tighter than the ruling's wording: a fact in a not-made visit's FILE is still placed, by its paper (`byPaper`), so
 * only a present entry (`met:<visit>:<who>@<t>`, that visit begun at that unit) of a visit not made reads null, and an
 * observation the rule still places is never excused.
 *
 * Pure (the browser row imports it too).
 * @param {{observations: Map<string, {loop: number|null}>, observationVisits: Map<string, (string[]|null)[]>,
 *   notMade: string[], ok: boolean}} run `observations` / `observationVisits` as `expectedFirstLoops` gives them
 * @returns {string[]} the exempt observation ids, in the case's order
 */
export function exemptObservations({ observations, observationVisits, notMade, ok }) {
    if (!ok || notMade.length === 0) return [];
    const skipped = new Set(notMade);
    return [...observationVisits].filter(([id, sources]) => observations.get(id)?.loop == null
        && sources.length > 0 && sources.every((vs) => Array.isArray(vs) && vs.length > 0 && vs.every((v) => skipped.has(v))))
        .map(([id]) => id);
}

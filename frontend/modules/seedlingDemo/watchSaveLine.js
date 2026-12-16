/**
 * The Seedling lab's save line (`#editLibraryStatus`) when a NEW set session starts.
 *
 * ⛔ A MODULE OF ITS OWN, IMPORTED STATICALLY, AND IT IMPORTS NOTHING. `watchViewer.js` imports the library writer
 * (`watchLibrary*.js`) only at the first save, and `check-seedling-lab-library.mjs` part 0 holds a standalone boot to
 * zero library requests; this rule has to run synchronously inside `takeLevelSet`, before any save can write the line,
 * so it cannot live behind that dynamic import.
 */

/**
 * ⛓ The line `takeLevelSet` shows when a set session starts. `takeLevelSet` is the ONE door every load goes through:
 * the LOAD box, a file, the VANILLA button, Recent sets ▸ Open, an overlay re-open, a hand-over and its re-mount.
 * ⚖ the maintainer 2026-12-03 Q2 "Status-line fix, then replan" and 2026-12-04 "Every new set": "Saved: version N of …" names a
 * save of the set the lab WAS editing, so any load that starts a new set clears it to '' (never hidden: '' is what a
 * fresh page and a reload show). A hand-over that named a version shows its lineage line (`handedLineageLineOf`)
 * instead. An arm switch without a load never comes here and leaves the line. The next save writes the line as always
 * (`watchLibraryCore.statusLineOf`).
 * @param {{fromHost: boolean, hostLine?: string|null}} start  `hostLine`: the hand-over's lineage line, if it named a version
 * @returns {string}
 */
export function statusLineAtTake({ fromHost, hostLine = null }) {
    return fromHost && hostLine ? hostLine : '';
}

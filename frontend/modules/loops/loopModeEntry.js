// loopModeEntry.js - should this boot enter loop mode? (slice frontend-firstload-fixes)
//
// `?mode=loops` or the stored `loopModeEnabled` setting asks for loop mode at boot. The check used to live only in
// LoopUI's init (a panel class), so a layout without the Loops tab never entered loop mode. The loops MODULE now
// asks this too, and opens the Loops panel on demand when the layout has none; LoopUI keeps the same check.
//
// Pure, so it is pinned without a browser.

/** The `?mode=` value that asks for loop mode. */
export const LOOP_MODE_URL_MODE = 'loops';

/**
 * @param {object} input
 * @param {string} [input.search=''] - `window.location.search`.
 * @param {boolean} [input.loopModeEnabled=false] - the `loopModeEnabled` display setting.
 * @returns {boolean}
 */
export function shouldAutoEnterLoopMode({ search = '', loopModeEnabled = false } = {}) {
    if (loopModeEnabled === true) return true;
    try {
        return new URLSearchParams(search || '').get('mode') === LOOP_MODE_URL_MODE;
    } catch {
        return false;
    }
}

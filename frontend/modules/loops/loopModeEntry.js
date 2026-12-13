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

export const LOOPS_PANEL = 'loopsPanel';

/**
 * At boot: when loop mode is asked for and the layout has no Loops tab, open it (no focus steal); LoopUI's own init
 * then enters loop mode, as it does in a layout that has the tab. ⚖ the maintainer 2026-12-13 (Q4): "Auto-open the
 * Loops tab", Loops only.
 * @param {object} input
 * @param {string} [input.search]
 * @param {boolean} [input.loopModeEnabled]
 * @param {object|null} input.opener - the panel manager (panelOpener.getPanelOpener()).
 * @returns {Promise<'not-asked'|'no-layout'|'has-tab'|'opened'>}
 */
export async function openLoopsPanelForLoopMode({ search = '', loopModeEnabled = false, opener = null } = {}) {
    if (!shouldAutoEnterLoopMode({ search, loopModeEnabled })) return 'not-asked';
    if (!opener) return 'no-layout';
    if (opener.hasPanel(LOOPS_PANEL)) return 'has-tab';
    await opener.ensurePanel(LOOPS_PANEL, { focus: false });
    return 'opened';
}

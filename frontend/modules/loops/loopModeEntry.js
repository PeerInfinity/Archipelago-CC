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

/**
 * A world that brings its own costs was loaded: ask for Loop mode, and see to it that the request is heard. The Loops
 * panel hears it, so a layout without its tab gets the tab first (no focus steal), and then the request again.
 * ⚖ the maintainer 2026-12-25: loading such a world opens the Loops tab, not in front, and Loop mode starts.
 *
 * `isCurrent` is asked after the wait: a newer world, with or without costs, answers for itself. `isLoopModeOn` keeps
 * the second request from one that is on already (the phone keeps a closed tab's panel, which heard the first).
 * @param {object} input
 * @param {() => void} input.request - publishes the request.
 * @param {(fn: () => void) => void} input.whenPanelsCanOpen - runs `fn` once the boot is over.
 * @param {() => object|null} input.getOpener - the panel manager (panelOpener.getPanelOpener).
 * @param {() => boolean} input.isCurrent - is this world, with its costs, still the loaded one?
 * @param {() => boolean} input.isLoopModeOn
 * @returns {Promise<'has-tab'|'newer-world'|'was-on'|'started'>}
 */
export function startLoopModeForWorld({ request, whenPanelsCanOpen, getOpener, isCurrent, isLoopModeOn }) {
    request();
    return new Promise((resolve, reject) => {
        whenPanelsCanOpen(() => {
            const open = async () => {
                if (!isCurrent()) return 'newer-world';
                const opener = getOpener();
                // A tab that is found has its panel, which heard the request: Golden Layout runs the panel's constructor (it
                // subscribes) before it adds the item, and the phone makes both in one go. Until then `ensurePanel` waits.
                if (!opener || opener.hasPanel(LOOPS_PANEL)) return 'has-tab';
                await opener.ensurePanel(LOOPS_PANEL, { focus: false });
                if (!isCurrent()) return 'newer-world';
                if (isLoopModeOn()) return 'was-on';
                request();
                return 'started';
            };
            open().then(resolve, reject);
        });
    });
}

/**
 * A world without costs was loaded while Loop mode was on: ask for its end. Without a Loops panel nobody hears that,
 * and Loop mode ends here, with the discovery settings it had set (⚖ the maintainer 2026-12-25).
 * @param {object} input
 * @param {() => void} input.request - publishes the request.
 * @param {{isLoopModeActive: boolean, setLoopModeActive: (on: boolean) => void}} input.gameState
 * @param {(state: {loopActive: boolean}) => void} [input.syncDiscovery]
 */
export function endLoopModeForWorld({ request, gameState, syncDiscovery }) {
    request();
    if (!gameState.isLoopModeActive) return;
    gameState.setLoopModeActive(false);
    syncDiscovery?.({ loopActive: false });
}

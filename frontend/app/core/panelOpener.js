/**
 * panelOpener.js — the open-on-demand entry points for code OUTSIDE the panel
 * manager (S1 frontend first load). ⛔ IMPORTS NOTHING, on purpose: the
 * activate-then-navigate callers (regions, commonUI, regionView, locations,
 * presets) are also imported by the procgen CLIs, and importing panelManager.js
 * there constructs its singleton, which logs to stdout and loads Golden Layout
 * (CI 48192941074: the procgen-help gate's HELP/IMPORT SIDE EFFECT and
 * cliContract's empty-stdout rows went red). panelManager.js registers itself
 * here when it is evaluated; without it (a CLI, a unit test) there is no layout
 * to open anything in and `afterPanelOpen` runs its callback at once.
 */

let opener = null;

/** Called by panelManager.js with its singleton. */
export function setPanelOpener(manager) {
  opener = manager ?? null;
}

/** The panel manager, once panelManager.js has been evaluated (null before). */
export function getPanelOpener() {
  return opener;
}

/**
 * Run `fn` once `panelId` is open — at once (synchronously, as before S1) when
 * it already is or when there is no panel manager, else after `ensurePanel`
 * settles. A refusal still runs `fn`: the navigate went out before S1 whether
 * or not anyone heard it. For the activate-then-navigate callers (design check
 * §2.3).
 *
 * @param {string} panelId
 * @param {() => void} fn
 * @param {object} [manager] the panel manager (tests pass their own)
 * @returns {Promise<void>}
 */
export function afterPanelOpen(panelId, fn, manager = opener) {
  if (!manager || manager.hasPanel(panelId)) {
    fn();
    return Promise.resolve();
  }
  return manager.ensurePanel(panelId, { focus: false }).then(() => fn(), () => fn());
}

/**
 * Run `fn` once panels can be opened on demand: at once when the boot is over (`window.moduleManagerApi`, assigned
 * right AFTER `app:readyForUiDataLoad` is published, initialization/index.js), else one tick after that event.
 * For module code that opens a panel by rule at boot (frontend-firstload-fixes: Loops for `?mode=loops`, Dungeons
 * on a world with dungeons); `ensurePanel` refuses NO_LAYOUT before then. `subscribeReady(handler)` subscribes to
 * the sticky `app:readyForUiDataLoad` with replay (eventBus.subscribeWithReplay; passed in, so this file still
 * imports nothing) and returns its unsubscribe.
 *
 * @param {() => void} fn
 * @param {(handler: () => void) => (() => void)|void} subscribeReady
 * @param {object} [win] the window (tests pass their own)
 */
export function whenPanelsCanOpen(fn, subscribeReady, win = typeof window !== 'undefined' ? window : null) {
  if (!win || win.moduleManagerApi) {
    fn();
    return;
  }
  let done = false;
  let unsubscribe = null;
  unsubscribe = subscribeReady(() => {
    if (done) return;
    done = true;
    if (typeof unsubscribe === 'function') unsubscribe();
    setTimeout(fn, 0);
  });
  if (done && typeof unsubscribe === 'function') unsubscribe(); // the replay ran before the handle came back
}

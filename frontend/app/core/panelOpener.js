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

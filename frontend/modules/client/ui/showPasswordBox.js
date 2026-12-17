/**
 * The room password box must be seen when it is needed: if it can't be, the app switches to the Console tab
 * (⚖ the maintainer 2026-12-16, f83077f9-b558-4a21-ba02-e6f78d8b73b3). A box already on screen moves nothing.
 *
 * @param {object} deps
 * @param {() => object|null} deps.getRequest  the open password request (messageHandler.getPasswordRequest)
 * @param {() => object|null} deps.getPanel    the Console panel, if there is one
 * @param {() => object|null} deps.getOpener   the panel manager (panelOpener.getPanelOpener)
 * @param {(fn: () => void) => void} deps.whenReady  runs `fn` once panels can be opened (a link connects during the boot)
 */
export function showPasswordBox({ getRequest, getPanel, getOpener, whenReady }) {
  if (!getRequest()) return;
  whenReady(async () => {
    await null; // the panel draws the box on the same event, perhaps after this runs
    if (!getRequest() || getPanel()?.isPasswordBoxVisible()) return;
    try {
      await getOpener()?.ensurePanel('clientPanel');
    } catch {
      return; // the layout has no Console to show
    }
    getPanel()?.focusPasswordBox();
  });
}

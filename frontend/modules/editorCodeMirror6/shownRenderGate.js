/**
 * editorCodeMirror6/shownRenderGate — **RENDER ONLY WHILE SHOWN.** The Editor panel used to replace its whole document
 * on every content change, shown or not; a loaded rules.json of several megabytes (a world that carries its own level
 * set) cost seconds per load while the panel sat in a hidden tab. The gate makes a change that arrives while the panel
 * is hidden a note ("stale"), and the panel renders once when it is shown again.
 *
 *   request()  a content change: render now if shown, else mark stale (nothing is rendered or read);
 *   onShow()   the panel became visible: render if stale;
 *   flush()    something is about to READ the panel's document (Apply, the legacy getContent): render if stale, so
 *              it never reads, or writes back, a document older than the service's content.
 *
 * Pure: `isShown` and `render` are the panel's. Panel- and game-neutral.
 */

/**
 * @param {{ isShown: () => boolean, render: () => void }} deps
 * @returns {{ request: () => boolean, onShow: () => boolean, flush: () => boolean, readonly stale: boolean }}
 *   each call answers whether it rendered
 */
export function createShownRenderGate({ isShown, render }) {
    let stale = false;
    const renderNow = () => {
        stale = false;
        render();
        return true;
    };
    return {
        request() {
            if (isShown()) return renderNow();
            stale = true;
            return false;
        },
        onShow() {
            return stale ? renderNow() : false;
        },
        flush() {
            return stale ? renderNow() : false;
        },
        get stale() {
            return stale;
        },
    };
}

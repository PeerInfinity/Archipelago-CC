/**
 * presets/foldedJsonView — **A LOADED FILE'S JSON, BUILT ONLY WHEN ASKED** (⚖ the maintainer 2026-11-30, "Fold the Presets
 * file view"). The Presets panel's "Loaded: <file>" view used to put the whole file, indented, in a `<pre>` on every
 * load. A rules.json that carries its own level set is ~6 MB of text that way, and every later layout of the page paid
 * for it (measured: the lab-sets row +8.5 s, all of it this `<pre>`). Now the JSON sits behind a CLOSED toggle; the
 * text is made and put in the DOM on the first open, and never before.
 *
 *   foldedJsonViewHtml()                       the closed `<details>` with an EMPTY `<pre>` (static markup)
 *   wireFoldedJsonView(details, value, opts)   fill the `<pre>` on the first open, once
 *
 * The value is SNAPSHOT at wiring (structuredClone), so the text shown is the file AS LOADED — what the eager
 * `JSON.stringify` showed — though it is made later. A value that cannot be cloned is kept as given (it is shown as
 * JSON.stringify sees it at the open). Panel- and game-neutral; DOM use is `addEventListener`, `open`, `querySelector`,
 * `textContent` only.
 */

export const FOLDED_JSON_SUMMARY = "Show the file's JSON";
export const FOLDED_JSON_CLASS = 'loaded-file-json';

/** The closed toggle. Its `<pre>` is empty until the first open. */
export function foldedJsonViewHtml() {
    return `<details class="${FOLDED_JSON_CLASS}"><summary>${FOLDED_JSON_SUMMARY}</summary>`
        + '<pre style="max-height: 300px; overflow: auto; background: #111; padding: 10px; border-radius: 4px;"></pre>'
        + '</details>';
}

/**
 * @param {{open: boolean, addEventListener: Function, removeEventListener?: Function, querySelector: Function}|null} details
 * @param {*} value the loaded document
 * @param {{stringify?: (v: *) => string}} [opts] `stringify` defaults to JSON at indent 2 (the view's old text)
 * @returns {{filled: () => boolean}|null} null when there is no toggle to wire
 */
export function wireFoldedJsonView(details, value, { stringify = (v) => JSON.stringify(v, null, 2) } = {}) {
    if (!details) return null;
    let snapshot = value;
    try {
        snapshot = structuredClone(value);
    } catch {
        // not cloneable: shown as JSON.stringify sees the value at the open
    }
    let filled = false;
    const fill = () => {
        if (filled || !details.open) return;
        filled = true;
        details.removeEventListener?.('toggle', fill);
        const pre = details.querySelector('pre');
        if (!pre) return;
        let text;
        try {
            text = stringify(snapshot);
        } catch (e) {
            text = `Could not display this file's JSON: ${e.message}`;
        }
        pre.textContent = text;
        snapshot = null;
    };
    details.addEventListener('toggle', fill);
    return { filled: () => filled };
}

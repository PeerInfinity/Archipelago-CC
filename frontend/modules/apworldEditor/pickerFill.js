/**
 * apworldEditor/pickerFill — **A NAME PICKER THAT GETS ITS LIST WHEN IT IS USED** (APWORLD-EDITOR-SPEED-1, ⚖ the
 * maintainer 2026-12-19, 64806fbd-b963-4638-a7bb-df67297f62e5). The Regions tab has one destination picker per exit, each
 * offering every region: on the big maze world that was 182,952 of the tab's 269,614 elements.
 *
 * ⛓ A closed picker holds its blank option, the name it shows, and the WIDEST name, which keeps it exactly as wide as the
 * full list would. It fills itself on `focus` or `mousedown`, both of which come before the list opens, and every way of
 * using a picker gives it focus (`_makePlacementSelect` has the measurement behind that pattern). ⛔ So code that looks
 * for a picker BY ITS OPTIONS must not expect them before it is used; that is why the rule-type picker stays filled.
 */

const MEASURED = new WeakMap();
let canvas = null;

/** What the pickers need of one name list, worked out once per list (the array object is the key). */
function factsOf(names, font) {
    const had = MEASURED.get(names);
    if (had?.font === font) return had;
    canvas ??= document.createElement('canvas').getContext?.('2d') ?? null;
    if (canvas) canvas.font = font;
    const widthOf = (n) => (canvas ? canvas.measureText(n).width : n.length);
    let widest = null;
    let most = -1;
    for (const n of names) {
        const w = widthOf(n);
        if (w > most) { most = w; widest = n; }
    }
    const facts = { font, known: new Set(names), widest };
    MEASURED.set(names, facts);
    return facts;
}

/**
 * Put the options into `select`, the full list only once it is used.
 *
 * @param {HTMLSelectElement} select empty, with its font size set
 * @param {{names: string[], current: string, placeholder: string, font: string}} opts `names` — the live list, the SAME
 *   array for every picker over it; `font` — the CSS font the options are shown in
 */
export function fillOnUse(select, { names, current, placeholder, font }) {
    const option = (value, text = value) => {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        return o;
    };
    const { known, widest } = factsOf(names, font);
    // A name that no longer exists keeps an option of its own, so the dangling reference is visible.
    const head = () => {
        select.appendChild(option('', placeholder));
        if (!current || known.has(current)) return;
        const missing = option(current, `${current} (missing)`);
        missing.style.color = '#c44';
        select.appendChild(missing);
    };
    head();
    if (known.has(current)) select.appendChild(option(current));
    if (widest !== null && widest !== current) select.appendChild(option(widest));
    select.value = current;

    const fill = () => {
        if (select.dataset.filled === 'true') return;
        select.dataset.filled = 'true';
        const keep = select.value;
        select.textContent = '';
        head();
        for (const n of names) select.appendChild(option(n));
        select.value = keep;
    };
    select.addEventListener('focus', fill);
    select.addEventListener('mousedown', fill);
}

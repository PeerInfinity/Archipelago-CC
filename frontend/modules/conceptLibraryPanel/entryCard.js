/**
 * conceptLibraryPanel/entryCard — **ONE ENTRY'S CARD** (`conceptLibrary.js`'s entry → DOM): what it does in the rules, one
 * box per version, every text on a line of its own with its mark, and below them each source in full. It knows no panel, so
 * another panel can show the same card.
 *
 * ⛔ Every word goes in through `textContent`: the texts are pack data.
 */
import { MARKS, NOT_REVIEWED, entryMarks, isUnreviewed, markOf, sourceLine, textsOf } from './conceptLibrary.js';

export function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/** The small label that says where a text comes from. */
export function markEl(mark) {
    const node = el('span', 'cl-mark', MARKS[mark]);
    node.dataset.mark = mark;
    return node;
}

export const unreviewedEl = () => el('span', 'cl-mark cl-unreviewed', NOT_REVIEWED);

/** An entry's row in a list: its names, and on the right the marks it contains. It is the `summary` of a `details`. */
export function createEntryRow(entry) {
    const row = el('summary', 'cl-row');
    const names = el('span', 'cl-names');
    names.append(el('span', 'cl-name', [entry.symbol, entry.name].filter(Boolean).join(' ')));
    if (entry.also.length) names.append(el('span', 'cl-also', `also: ${entry.also.join(', ')}`));
    const marks = el('span', 'cl-row-marks');
    marks.append(...entryMarks(entry).map(markEl));
    if (textsOf(entry).some((t) => isUnreviewed(t.source))) marks.append(unreviewedEl());
    row.append(names, marks);
    return row;
}

function textRow(text) {
    const row = el('div', 'cl-text');
    row.dataset.slot = text.slot;
    const marks = el('span', 'cl-text-marks');
    if (!text.missing) marks.append(markEl(markOf(text.source)));
    if (isUnreviewed(text.source)) marks.append(unreviewedEl());
    row.append(el('span', 'cl-label', text.label), el('span', 'cl-words', text.text), marks);
    return row;
}

function box(title, texts) {
    const node = el('div', 'cl-version');
    if (title) node.append(el('div', 'cl-version-title', title));
    node.append(...texts.map(textRow));
    for (const line of new Set(texts.filter((t) => !t.missing).map((t) => sourceLine(t.source)))) node.append(el('div', 'cl-source', line));
    return node;
}

export function createEntryCard(entry) {
    const card = el('div', 'cl-card');
    if (entry.rules.length) card.append(box('', entry.rules));
    for (const v of entry.versions) card.append(box(v.title, v.texts));
    if (textsOf(entry).some((t) => t.bracketed)) card.append(el('div', 'cl-note', 'Words in [brackets] are filled in by the game.'));
    return card;
}

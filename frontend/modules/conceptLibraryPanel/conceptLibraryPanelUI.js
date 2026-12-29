/**
 * conceptLibraryPanel/conceptLibraryPanelUI — **THE PANEL**: the filters, the grouped list, and an entry's card in place
 * below its row.
 *
 * ⛓ NOTHING IS READ BEFORE THE PANEL IS ON THE SCREEN. Tabs are built hidden (every one of them in the `full` layout, and
 * on the phone), so mounting is no sign of being seen; one IntersectionObserver on the panel's root is, however it was
 * opened. After the first sight the packs are read once; Try again reads them again.
 */
import { browserPackIo } from '../procgenPipeline/worldContent.js';
import { KIND_LABELS, buildEntries, entryMarks, filterChoices, filterEntries, isUnreviewed, loadLibrary, textsOf } from './conceptLibrary.js';
import { createEntryCard, el, markEl, unreviewedEl } from './entryCard.js';

export const WORDS = Object.freeze({
    search: 'Search names and texts', anyKind: 'Every kind', anySet: 'Every set', anySource: 'Any source',
    described: 'only with a description', loading: 'Loading the library…', nothing: 'Nothing matches.', clear: 'Clear the filters',
    failed: 'The library could not be loaded.', retry: 'Try again',
    setFailed: (title) => `${title} could not be loaded. The other sets are shown.`,
    count: (shown, all) => `${shown} of ${all} entries`,
});

const button = (text, onClick) => {
    const b = el('button', 'cl-button', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
};

export class ConceptLibraryPanelUI {
    /** `packIo` is replaced by tests; the app reads the packs by fetch. */
    constructor(container, componentState, componentType, { packIo = browserPackIo } = {}) {
        this.packIo = packIo;
        this.entries = [];
        this.sets = [];
        this.opened = new Set();   // entry ids whose card is open
        this.folded = new Set();   // kinds whose group is folded
        this.rootElement = el('div', 'concept-library');
        this._buildBar();
        this.noticeEl = el('div', 'cl-notices');
        this.listEl = el('div', 'cl-list');
        this.rootElement.append(this.barEl, this.noticeEl, this.listEl);

        this.observer = new IntersectionObserver((seen) => {
            if (!seen.some((s) => s.isIntersecting)) return;
            this.observer.disconnect();
            this.load();
        });
        this.observer.observe(this.rootElement);
        container?.on?.('destroy', () => this.observer.disconnect());
    }

    getRootElement() { return this.rootElement; }

    _buildBar() {
        this.barEl = el('div', 'cl-bar');
        this.searchEl = el('input', 'cl-search');
        this.searchEl.type = 'search';
        this.searchEl.placeholder = WORDS.search;
        this.searchEl.setAttribute('aria-label', WORDS.search);
        const select = (name, label) => {
            const s = el('select', `cl-filter-${name}`);
            s.setAttribute('aria-label', label);
            return s;
        };
        this.kindEl = select('kind', WORDS.anyKind);
        this.setEl = select('set', WORDS.anySet);
        this.sourceEl = select('source', WORDS.anySource);
        this.describedEl = el('input', 'cl-described');
        this.describedEl.type = 'checkbox';
        const described = el('label', 'cl-described-label');
        described.append(this.describedEl, el('span', '', WORDS.described));
        this.countEl = el('div', 'cl-count');
        for (const c of [this.searchEl, this.kindEl, this.setEl, this.sourceEl, this.describedEl]) c.addEventListener('input', () => this.draw());
        this.barEl.append(this.searchEl, this.kindEl, this.setEl, this.sourceEl, described, this.countEl);
        this._fillChoices();
    }

    _fillChoices() {
        const { kinds, sets, sources } = filterChoices(this.entries, this.sets);
        for (const [select, any, choices] of [[this.kindEl, WORDS.anyKind, kinds], [this.setEl, WORDS.anySet, sets], [this.sourceEl, WORDS.anySource, sources]]) {
            const before = select.value;
            select.replaceChildren(...[['', any], ...choices].map(([value, label]) => {
                const o = el('option', '', label);
                o.value = value;
                return o;
            }));
            select.value = choices.some(([value]) => value === before) ? before : '';
        }
    }

    async load() {
        this.noticeEl.replaceChildren(el('div', 'cl-notice', WORDS.loading));
        const again = () => button(WORDS.retry, () => this.load());
        const notice = (text, ...more) => {
            const n = el('div', 'cl-notice cl-failed');
            n.append(el('span', '', text), ...more);
            return n;
        };
        let library = null;
        try {
            library = await loadLibrary(this.packIo());
            if (!library.nothingLoaded) {
                this.sets = library.sets;
                this.entries = buildEntries(library.sets);
            }
        } catch (err) {
            console.error('[conceptLibraryPanel] the library could not be loaded:', err);
            library = null;
        }
        if (!library || library.nothingLoaded) {
            this.noticeEl.replaceChildren(notice(WORDS.failed, again()));
            return;
        }
        for (const f of library.failed) console.error(`[conceptLibraryPanel] ${f.id}:`, f.error);
        this.noticeEl.replaceChildren(...library.failed.map((f) => notice(WORDS.setFailed(f.title), again())));
        this._fillChoices();
        this.draw();
    }

    clearFilters() {
        for (const c of [this.searchEl, this.kindEl, this.setEl, this.sourceEl]) c.value = '';
        this.describedEl.checked = false;
        this.draw();
    }

    draw() {
        if (!this.entries.length) return;
        const shown = filterEntries(this.entries, {
            search: this.searchEl.value, kind: this.kindEl.value, set: this.setEl.value, source: this.sourceEl.value, described: this.describedEl.checked,
        });
        this.countEl.textContent = WORDS.count(shown.length, this.entries.length);
        if (!shown.length) {
            const empty = el('div', 'cl-notice');
            empty.append(el('span', '', WORDS.nothing), button(WORDS.clear, () => this.clearFilters()));
            this.listEl.replaceChildren(empty);
            return;
        }
        this.listEl.replaceChildren(...Object.keys(KIND_LABELS).map((kind) => [kind, shown.filter((e) => e.kind === kind)])
            .filter(([, list]) => list.length).map(([kind, list]) => this._group(kind, list)));
    }

    /** A fold that remembers its state in `set` (which holds the ids whose state is not the usual one). */
    _fold(className, id, usuallyOpen, set, onOpen = null) {
        const fold = el('details', className);
        fold.dataset.id = id;
        fold.open = set.has(id) !== usuallyOpen;
        if (fold.open) onOpen?.(fold);
        fold.addEventListener('toggle', () => {
            if (fold.open === usuallyOpen) set.delete(id); else set.add(id);
            if (fold.open) onOpen?.(fold);
        });
        return fold;
    }

    _group(kind, list) {
        const group = this._fold('cl-group', kind, true, this.folded);
        const head = el('summary', 'cl-group-title', KIND_LABELS[kind]);
        head.append(el('span', 'cl-group-count', String(list.length)));
        group.append(head, ...list.map((e) => this._entry(e)));
        return group;
    }

    _entry(entry) {
        const row = el('summary', 'cl-row');
        const names = el('span', 'cl-names');
        names.append(el('span', 'cl-name', [entry.symbol, entry.name].filter(Boolean).join(' ')));
        if (entry.also.length) names.append(el('span', 'cl-also', `also: ${entry.also.join(', ')}`));
        const marks = el('span', 'cl-row-marks');
        marks.append(...entryMarks(entry).map(markEl));
        if (textsOf(entry).some((t) => isUnreviewed(t.source))) marks.append(unreviewedEl());
        row.append(names, marks);
        let card = null;
        const node = this._fold('cl-entry', entry.id, false, this.opened, (fold) => {
            if (card) return;
            card = createEntryCard(entry);
            fold.append(card);
        });
        node.prepend(row);
        return node;
    }
}

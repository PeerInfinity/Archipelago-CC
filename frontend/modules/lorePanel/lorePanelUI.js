/**
 * lorePanel/lorePanelUI — **THE PANEL**: one row per thing of the running world that has a lore text. A locked one is "???",
 * an unlocked one opens to its lore text, drawn as a card of the Concept Library.
 *
 * ⛔ A locked row carries nothing of its thing: no name, id or kind, in no attribute either.
 * ⛓ The packs are read when the panel is first on the screen AND the world has something to show (one IntersectionObserver
 * on the root: tabs are built hidden).
 */
import { browserPackIo } from '../procgenPipeline/worldContent.js';
import { buildEntries, loadLibrary } from '../conceptLibraryPanel/conceptLibrary.js';
import { createEntryCard, createEntryRow, el } from '../conceptLibraryPanel/entryCard.js';

/** The content pack that holds the texts; an entry has lore when this pack has a version of it. */
export const LORE_PACK = 'lore';

export const WORDS = Object.freeze({
    count: (open, all) => `${open} of ${all} unlocked`, locked: '???',
    noWorld: 'No world is loaded.', none: 'No lore for this world yet.',
    where: 'In the Procgen Pipeline, the presets "Concept trial (maze + text adventure)" and "Meta theme trial (maze + text adventure)" make worlds with lore.',
    loading: 'Loading the lore…', failed: 'The lore could not be loaded.', retry: 'Try again',
    forget: 'Forget unlocked lore', ask: 'Forget the lore you unlocked in this world?', yes: 'Forget', no: 'Keep',
});

/**
 * An entry with its lore version alone (⚖ the maintainer 2026-12-29): the card would else tell what beats a guardian
 * before the player can. The row's names and marks are then the lore's too.
 */
const loreOnly = (e) => ({ ...e, also: [], rules: [], versions: e.versions.filter((v) => v.set === LORE_PACK) });

const button = (text, onClick) => {
    const b = el('button', 'cl-button', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
};
const notice = (...lines) => {
    const n = el('div', 'cl-notice');
    n.append(...lines.map((l) => (typeof l === 'string' ? el('div', '', l) : l)));
    return n;
};

export class LorePanelUI {
    /** `packIo` is replaced by tests; the app reads the packs by fetch. */
    constructor(container, tracker, { packIo = browserPackIo } = {}) {
        this.tracker = tracker;
        this.packIo = packIo;
        this.entries = null;       // every thing that has a lore text; null: not read yet
        this.state = 'waiting';    // 'waiting' | 'loading' | 'failed' | 'ready'
        this.seen = false;
        this.asking = false;
        this.opened = new Set();   // ids whose card is open
        this.rootElement = el('div', 'lore-panel');
        this.stopListening = tracker.onChange(() => { this.asking = false; this.draw(); });
        this.observer = new IntersectionObserver((views) => {
            if (!views.some((v) => v.isIntersecting)) return;
            this.observer.disconnect();
            this.seen = true;
            this.draw();
        });
        this.observer.observe(this.rootElement);
        container?.on?.('destroy', () => { this.observer.disconnect(); this.stopListening(); });
    }

    getRootElement() { return this.rootElement; }

    async load() {
        this.state = 'loading';
        this.draw();
        try {
            const { sets, failed } = await loadLibrary(this.packIo());
            for (const f of failed) console.error(`[lorePanel] ${f.id}:`, f.error);
            if (!sets.some((s) => s.id === LORE_PACK)) throw new Error(`the pack "${LORE_PACK}" did not load`);
            this.entries = buildEntries(sets).map(loreOnly).filter((e) => e.versions.length);
            this.state = 'ready';
        } catch (err) {
            console.error('[lorePanel] the lore could not be loaded:', err);
            this.state = 'failed';
        }
        this.draw();
    }

    draw() {
        if (this.seen) this.rootElement.replaceChildren(...this._content());
    }

    _content() {
        if (!this.tracker.hasWorld()) return [notice(WORDS.noWorld)];
        const things = this.tracker.things();
        if (!things.size) return [notice(WORDS.none, WORDS.where)];
        if (this.state === 'waiting') { this.load(); return [notice(WORDS.loading)]; }
        if (this.state === 'loading') return [notice(WORDS.loading)];
        if (this.state === 'failed') return [notice(WORDS.failed, button(WORDS.retry, () => this.load()))];
        const entries = this.entries.filter((e) => things.has(e.id));
        if (!entries.length) return [notice(WORDS.none, WORDS.where)];

        const unlocked = this.tracker.unlocked();
        const open = entries.filter((e) => unlocked.has(e.id)).length;
        const bar = el('div', 'cl-bar');
        if (this.asking) {
            bar.append(el('span', 'lore-ask', WORDS.ask), button(WORDS.yes, () => this.tracker.forget()),
                button(WORDS.no, () => { this.asking = false; this.draw(); }));
        } else {
            bar.append(el('span', 'lore-count', WORDS.count(open, entries.length)));
            if (open) bar.append(button(WORDS.forget, () => { this.asking = true; this.draw(); }));
        }
        const list = el('div', 'cl-list');
        list.append(...entries.map((e) => (unlocked.has(e.id) ? this._unlocked(e) : el('div', 'lore-locked', WORDS.locked))));
        return [bar, list];
    }

    _unlocked(entry) {
        const node = el('details', 'cl-entry');
        node.dataset.id = entry.id;
        node.append(createEntryRow(entry));
        const showCard = () => { if (node.children.length === 1) node.append(createEntryCard(entry)); };
        node.open = this.opened.has(entry.id);
        if (node.open) showCard();
        node.addEventListener('toggle', () => {
            if (node.open) { this.opened.add(entry.id); showCard(); } else this.opened.delete(entry.id);
        });
        return node;
    }
}

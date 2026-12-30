/** The Storage panel reads the storage again when it comes to the front, and a save's row names its game. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDocument, installGlobals } from '../commonUI/cssSelectorDom.testkit.js';
import { savedGameOf, SAVE_PREFIX, writeSave } from '../loops/loopSaves.js';
import { normalizeDeclarations } from './storageModel.js';

vi.mock('./declarationSource.js', () => ({ collectDeclarations: vi.fn(), resetDeclarationCache: () => {} }));
const { collectDeclarations } = await import('./declarationSource.js');
const { StoragePanelUI, dialogs } = await import('./storagePanelUI.js');

/** The fake DOM with the calls this panel makes besides. */
function panelDocument() {
    const doc = fakeDocument();
    const make = doc.createElement;
    doc.createElement = (tag) => {
        const node = make(tag);
        const find = node.querySelector.bind(node);
        return Object.assign(node, {
            append: (...kids) => kids.forEach((kid) => node.appendChild(kid)),
            replaceChildren: (...kids) => { node.clear(); node.append(...kids); },
            addEventListener: (type, f) => { node[type] = f; },
            querySelector: (sel) => (sel.startsWith(':scope > ') ? node.children.find((c) => c.matches(sel.slice(9))) ?? null : find(sel)),
        });
    };
    return doc;
}

/** localStorage: its keys are its own properties, its calls are not. */
const storage = () => Object.create({
    get length() { return Object.keys(this).length; },
    key(i) { return Object.keys(this)[i] ?? null; },
    getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; },
    setItem(k, v) { this[k] = String(v); },
    removeItem(k) { delete this[k]; },
});

const LABEL = 'Your Loops save, one per world';
let panel;
let restore;
let lists; // the waiting reads of the browser's databases: a draw ends when its own is answered
const label = (key) => panel.rootElement.querySelector(`tr[data-key="${key}"] .sp-label`)?.textContent ?? null;
const note = () => panel.rootElement.querySelector('.sp-library-note')?.textContent;
const header = () => panel.headerEl.textContent.split(' ·')[0];
const settle = () => new Promise((r) => { setTimeout(r); });
const answerAll = async () => { for (let i = 0; i < 5; i++) { for (const answer of lists.splice(0)) answer([]); await settle(); } };

beforeEach(() => {
    lists = [];
    restore = installGlobals(panelDocument());
    vi.stubGlobal('localStorage', storage());
    vi.stubGlobal('indexedDB', { databases: () => new Promise((r) => { lists.push(r); }) });
    collectDeclarations.mockResolvedValue({ errors: [], failures: [], ...normalizeDeclarations([
        { moduleId: 'loops', storage: [{ prefix: SAVE_PREFIX, kind: 'user', label: LABEL, detail: (text) => savedGameOf(text) }, { idb: 'db', kind: 'user', label: 'A database' }] }]) });
    panel = new StoragePanelUI(null, {});
});
afterEach(() => { vi.unstubAllGlobals(); restore(); });

describe('a save\'s row', () => {
    it('names the game; a save without a name, or one that can\'t be read, has the label alone', async () => {
        writeSave(`${SAVE_PREFIX}a:1`, {}, 'A Short Hike');
        writeSave(`${SAVE_PREFIX}b:1`, {});
        localStorage.setItem(`${SAVE_PREFIX}c:1`, '{');
        void panel.onMount();
        await answerAll();
        expect(['a', 'b', 'c'].map((w) => label(`${SAVE_PREFIX}${w}:1`))).toEqual([`${LABEL} · A Short Hike`, LABEL, LABEL]);
    });
});

describe('Clear\'s question', () => {
    it('names the game of the save; without a name it is the key alone', async () => {
        writeSave(`${SAVE_PREFIX}a:1`, {}, 'A Short Hike');
        writeSave(`${SAVE_PREFIX}b:1`, {});
        void panel.onMount();
        await answerAll();
        const ask = vi.spyOn(dialogs, 'confirm').mockReturnValue(false);
        for (const w of ['a', 'b']) panel.rootElement.querySelector(`tr[data-key="${SAVE_PREFIX}${w}:1"] .sp-row-clear`).click();
        expect(ask.mock.calls.map(([text]) => text.split(' key (')[0])).toEqual([
            `Clear "${SAVE_PREFIX}a:1" (A Short Hike): remove 1`, `Clear "${SAVE_PREFIX}b:1": remove 1`]);
        ask.mockRestore();
    });
});

describe('the panel comes to the front', () => {
    it('it shows what was saved meanwhile', async () => {
        void panel.onMount();
        await answerAll();
        expect(header()).toBe('0 keys');
        writeSave(`${SAVE_PREFIX}a:1`, {}, 'A Short Hike');
        expect(header()).toBe('0 keys');
        panel.onShow();
        await answerAll();
        expect([header(), label(`${SAVE_PREFIX}a:1`)]).toEqual(['1 key', `${LABEL} · A Short Hike`]);
    });

    it('what the last draw said is still there', async () => {
        panel._databaseNotes = { db: 'Cleared the database "db".' };
        void panel.onMount();
        await answerAll();
        panel.onShow();
        await answerAll();
        expect(note()).toBe('Cleared the database "db".');
        await Promise.all([panel.render(), answerAll()]); // Refresh
        expect(note()).toBe('');
    });

    it('while a draw runs that read before a save: it ends, with what it says, and is drawn once more', async () => {
        panel._databaseNotes = { db: 'Cleared the database "db".' };
        void panel.onMount();
        await settle();
        const drawn = panel.bodyEl.children[0];
        localStorage.setItem('late', 'x');
        panel.onShow();
        await settle();
        expect([panel.bodyEl.children[0] === drawn, header()]).toEqual([true, '0 keys']);
        await answerAll();
        expect([header(), note()]).toEqual(['1 key', 'Cleared the database "db".']);
        const last = panel.bodyEl.children[0];
        await answerAll();
        expect(panel.bodyEl.children[0]).toBe(last);
    });
});

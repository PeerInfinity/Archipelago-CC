// @vitest-environment jsdom
/** The Storage panel reads the storage again when it comes to the front, and a save's row names its game. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savedGameOf, SAVE_PREFIX, writeSave } from '../loops/loopSaves.js';
import { normalizeDeclarations } from './storageModel.js';

vi.mock('./declarationSource.js', () => ({ collectDeclarations: vi.fn(), resetDeclarationCache: () => {} }));
const { collectDeclarations } = await import('./declarationSource.js');
const { StoragePanelUI } = await import('./storagePanelUI.js');

const LABEL = 'Your Loops save, one per world';
let panel;
let lists; // the waiting reads of the browser's databases: a draw ends when its own is answered
const label = (key) => panel.rootElement.querySelector(`tr[data-key="${key}"] .sp-label`)?.textContent ?? null;
const note = () => panel.rootElement.querySelector('.sp-library-note')?.textContent;
const header = () => panel.headerEl.textContent.split(' ·')[0];
const settle = () => new Promise((r) => { setTimeout(r); });
const answerAll = async () => { for (let i = 0; i < 5; i++) { for (const answer of lists.splice(0)) answer([]); await settle(); } };

beforeEach(() => {
    lists = [];
    localStorage.clear();
    vi.stubGlobal('indexedDB', { databases: () => new Promise((r) => { lists.push(r); }) });
    collectDeclarations.mockResolvedValue({ errors: [], failures: [], ...normalizeDeclarations([
        { moduleId: 'loops', storage: [{ prefix: SAVE_PREFIX, kind: 'user', label: LABEL, detail: (text) => savedGameOf(text) }, { idb: 'db', kind: 'user', label: 'A database' }] }]) });
    panel = new StoragePanelUI(null, {});
});
afterEach(() => { vi.unstubAllGlobals(); });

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
        const drawn = panel.bodyEl.firstChild;
        localStorage.setItem('late', 'x');
        panel.onShow();
        await settle();
        expect([panel.bodyEl.firstChild === drawn, header()]).toEqual([true, '0 keys']);
        await answerAll();
        expect([header(), note()]).toEqual(['1 key', 'Cleared the database "db".']);
        const last = panel.bodyEl.firstChild;
        await answerAll();
        expect(panel.bodyEl.firstChild).toBe(last);
    });
});

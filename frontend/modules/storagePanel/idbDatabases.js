/**
 * ⛓⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08: "let's add indexed db to the storage panel") — **THE STORAGE PANEL'S
 * INDEXEDDB DATABASES**, apart from the document library's own reader: list the site's databases, read a checkpoint
 * database's summary, and DELETE a database, a delete that another open connection BLOCKS answered by name instead of
 * hanging.
 *
 * ⛔ NEVER OPENS A DATABASE BY A NAME IT FOUND: `indexedDB.open` of a name that does not exist CREATES it, so a generic
 * row shows a database's name and version (`indexedDB.databases()`) and only a module's own reader (here, the
 * checkpoint database's `summary`) opens anything. Pure of the DOM; the factory is injectable (node tests pass a fake).
 */

/** Published (registered in `index.js`) after the panel deleted a database: `{dbName}`. */
export const DATABASE_CLEARED_EVENT = 'storagePanel:databaseCleared';

function factoryOf(explicit) {
    if (explicit !== undefined) return explicit;
    return typeof globalThis.indexedDB === 'undefined' ? null : globalThis.indexedDB;
}

/** The site's databases `[{name, version}]`, sorted by name; `null` when the browser cannot list them. */
export async function listDatabases({ indexedDB } = {}) {
    const factory = factoryOf(indexedDB);
    if (!factory || typeof factory.databases !== 'function') return null;
    const list = await factory.databases();
    return list.filter((d) => typeof d?.name === 'string').map((d) => ({ name: d.name, version: d.version ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Delete the database `name`. Resolves:
 *  · `{status: 'deleted'}`;
 *  · `{status: 'blocked', later}` as soon as the browser reports another connection holding it open — the delete
 *    stays queued and `later` resolves `{status: 'deleted'}` if that connection closes (or `{status: 'failed', why}`);
 *  · `{status: 'unavailable', why}` (no indexedDB) or `{status: 'failed', why}`.
 */
export function deleteDatabase(name, { indexedDB } = {}) {
    const factory = factoryOf(indexedDB);
    if (!factory) return Promise.resolve({ status: 'unavailable', why: 'no indexedDB in this browser context' });
    return new Promise((resolve) => {
        let answered = false;
        let settleLater = null;
        const later = new Promise((r) => { settleLater = r; });
        const answer = (a) => {
            if (!answered) { answered = true; resolve(a); }
            settleLater(a.status === 'blocked' ? { status: 'failed', why: 'blocked' } : a);
        };
        let req;
        try {
            req = factory.deleteDatabase(name);
        } catch (e) {
            answer({ status: 'failed', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` });
            return;
        }
        req.onblocked = () => {
            if (answered) return;
            answered = true;
            resolve({ status: 'blocked', later });
        };
        req.onsuccess = () => {
            if (!answered) { answered = true; resolve({ status: 'deleted' }); }
            settleLater({ status: 'deleted' });
        };
        req.onerror = () => {
            const e = req.error;
            answer({ status: 'failed', why: `${e?.name ?? 'Error'}: ${e?.message ?? e}` });
        };
    });
}

/** The confirm of a database Clear, in the panel's wording ("… This cannot be undone."). */
export function databaseConfirmText(name, { owner = null, detail = null } = {}) {
    return `Clear the IndexedDB database "${name}"${owner ? ` (${owner})` : ''}: delete it${detail ? ` — ${detail}` : ''} `
        + "from this site's browser storage? This cannot be undone.";
}

/** What the panel says when a delete was blocked: by name, what to do. */
export function blockedText(name, owner) {
    return `Not cleared yet: "${name}" is in use by ${owner || 'another page or tab'} (a connection to it is open). `
        + 'Close it (or the other tab) and the clear completes; or press Clear again.';
}

/** The checkpoint database's summary line: rooms, runs, checkpoints, bytes. */
export function checkpointSummaryText(s) {
    if (!s) return 'not read';
    const p = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    return `${p(s.rooms, 'room')}, ${p(s.runs, 'run')}, ${p(s.checkpoints, 'checkpoint')} · ${Number(s.bytes).toLocaleString('en-US')} bytes`;
}

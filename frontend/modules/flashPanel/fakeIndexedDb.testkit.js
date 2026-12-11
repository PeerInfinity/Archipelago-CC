/**
 * TEST KIT (node only, never imported by the app) — a small in-memory IDBFactory for the checkpoint database's and the
 * Storage panel's node rows: `open` (with `onupgradeneeded`), object stores with out-of-line keys (arrays compare as
 * IndexedDB compares them: element by element, numbers before strings before arrays), one index by key path,
 * `get/put/delete/getAll/getAllKeys` on a store and an index, transactions that complete when their last request
 * settles, `databases()`, and `deleteDatabase` that fires `versionchange` on open connections and is BLOCKED (then
 * completes) while one stays open.
 */

function typeRank(v) {
    if (typeof v === 'number') return 0;
    if (typeof v === 'string') return 2;
    if (Array.isArray(v)) return 3;
    return 1;
}

/** IndexedDB key order. */
export function compareKeys(a, b) {
    const ra = typeRank(a);
    const rb = typeRank(b);
    if (ra !== rb) return ra - rb;
    if (Array.isArray(a)) {
        for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
            const c = compareKeys(a[i], b[i]);
            if (c) return c;
        }
        return a.length - b.length;
    }
    return a < b ? -1 : a > b ? 1 : 0;
}

const keyText = (k) => JSON.stringify(k);
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function createFakeIndexedDb() {
    /** name → {version, stores: Map(name → {rows: Map(keyText → {key, value}), indexes: Map(name → keyPath)}), conns: Set} */
    const dbs = new Map();
    const stats = { opens: 0, closes: 0 };

    function request() {
        return { result: undefined, error: null, onsuccess: null, onerror: null };
    }
    function settle(req, fn) {
        setTimeout(() => {
            try { req.result = fn(); req.onsuccess?.({ target: req }); } catch (e) { req.error = e; req.onerror?.({ target: req }); }
        }, 0);
        return req;
    }

    function connection(name, db) {
        const conn = {
            closed: false,
            onversionchange: null,
            objectStoreNames: { contains: (s) => db.stores.has(s) },
            createObjectStore(s) {
                const store = { rows: new Map(), indexes: new Map() };
                db.stores.set(s, store);
                return { createIndex: (iname, keyPath) => { store.indexes.set(iname, keyPath); } };
            },
            close() { if (!conn.closed) { conn.closed = true; db.conns.delete(conn); stats.closes += 1; db.onConnClosed?.(); } },
            transaction(storeName, mode) {
                if (conn.closed) throw Object.assign(new Error('the connection is closed'), { name: 'InvalidStateError' });
                const store = db.stores.get(storeName);
                let pending = 0;
                let done = false;
                const tx = { oncomplete: null, onabort: null, onerror: null, error: null, mode };
                const check = () => setTimeout(() => { if (!done && pending === 0) { done = true; tx.oncomplete?.(); } }, 0);
                const op = (fn) => {
                    pending += 1;
                    const req = request();
                    setTimeout(() => {
                        try { req.result = fn(); req.onsuccess?.({ target: req }); } catch (e) { req.error = e; req.onerror?.({ target: req }); }
                        pending -= 1;
                        check();
                    }, 0);
                    return req;
                };
                const sorted = () => [...store.rows.values()].sort((x, y) => compareKeys(x.key, y.key));
                const byIndex = (iname, q) => sorted().filter((r) => r.value?.[store.indexes.get(iname)] === q);
                const writable = () => { if (mode !== 'readwrite') throw Object.assign(new Error('read-only'), { name: 'ReadOnlyError' }); };
                tx.objectStore = () => ({
                    get: (k) => op(() => clone(store.rows.get(keyText(k))?.value)),
                    put: (v, k) => op(() => { writable(); store.rows.set(keyText(k), { key: clone(k), value: clone(v) }); return k; }),
                    delete: (k) => op(() => { writable(); store.rows.delete(keyText(k)); }),
                    clear: () => op(() => { writable(); store.rows.clear(); }),
                    getAll: () => op(() => sorted().map((r) => clone(r.value))),
                    getAllKeys: () => op(() => sorted().map((r) => clone(r.key))),
                    index: (iname) => ({
                        getAll: (q) => op(() => byIndex(iname, q).map((r) => clone(r.value))),
                        getAllKeys: (q) => op(() => byIndex(iname, q).map((r) => clone(r.key))),
                    }),
                });
                tx.abort = () => { if (!done) { done = true; tx.onabort?.(); } };
                check();
                return tx;
            },
        };
        db.conns.add(conn);
        stats.opens += 1;
        return conn;
    }

    const factory = {
        stats,
        dbs,
        open(name, version = 1) {
            const req = request();
            setTimeout(() => {
                let db = dbs.get(name);
                const upgrading = !db || db.version < version;
                if (db && db.version > version) {
                    req.error = { name: 'VersionError', message: `requested ${version}, have ${db.version}` };
                    req.onerror?.({ target: req });
                    return;
                }
                if (!db) { db = { version, stores: new Map(), conns: new Set() }; dbs.set(name, db); }
                db.version = version;
                req.result = connection(name, db);
                if (upgrading) req.onupgradeneeded?.({ target: req });
                req.onsuccess?.({ target: req });
            }, 0);
            return req;
        },
        async databases() {
            return [...dbs].map(([name, db]) => ({ name, version: db.version }));
        },
        deleteDatabase(name) {
            const req = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null };
            setTimeout(() => {
                const db = dbs.get(name);
                if (!db) { req.onsuccess?.({ target: req }); return; }
                for (const c of [...db.conns]) c.onversionchange?.({});
                const finish = () => { dbs.delete(name); db.onConnClosed = null; req.onsuccess?.({ target: req }); };
                if (db.conns.size === 0) { finish(); return; }
                db.onConnClosed = () => { if (db.conns.size === 0) finish(); };
                req.onblocked?.({ target: req });
            }, 0);
            return req;
        },
        /** Test seam: a raw connection held open (a page that never closes it), to block a delete. */
        holdOpen(name) {
            const db = dbs.get(name);
            if (!db) throw new Error(`no database ${name}`);
            return connection(name, db);
        },
    };
    return factory;
}

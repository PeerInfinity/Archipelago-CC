/**
 * ⛓⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08: "just indexed db … both the saving and loading automatic, for the
 * full set"; Q1 "Keep both") — **THE CHECKPOINT DATABASE**: the IndexedDB backend of `seedlingCheckpointStore.js`.
 *
 *  · ONE DATABASE, `archipelago-cc-seedling-checkpoints` (v1), ONE OBJECT STORE `runs`. A row is ONE RUN of one room:
 *    its key is `[mountHash, runId]` (out of line; `mountHash` = `roomKeyHash(mountKey)`, `runId` = the run's first
 *    arrival's epoch ms, made unique per room), its value is the set container the export file carries
 *    (`{kind, version, mount, entries}`, `packCheckpointSet`), so a stored run and an exported run are the same bytes.
 *    The index `mount` (on the value's `mount`) lists a room's runs.
 *  · A CONNECTION PER OPERATION: every call opens, does its one transaction and closes, so nothing of this module ever
 *    holds the database open (the Storage panel's Clear is a `deleteDatabase`, which a held connection BLOCKS); a
 *    `versionchange` closes an open one at once.
 *  · `unavailable` BY NAME when there is no `indexedDB` (node, some private modes) or the open fails: the call rejects
 *    with that reason and the store reads it as an empty room with `lastError` set.
 *  · ⛓ seedling-checkpoints-limits: `deleteRun` (one run) and `roomsNewest` (each room's newest run id, from the keys)
 *    are what the runs and rooms limits delete and order by (`seedlingCheckpointStore.js`).
 *  · Pure of the app: no DOM, no app module. The factory is injectable (node tests pass a fake).
 */

export const CHECKPOINTS_DB_NAME = 'archipelago-cc-seedling-checkpoints';
export const CHECKPOINTS_DB_VERSION = 1;
export const CHECKPOINTS_DB_STORE = 'runs';
export const CHECKPOINTS_DB_MOUNT_INDEX = 'mount';

const req2promise = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
});

function factoryOf(explicit) {
    if (explicit !== undefined) return explicit;
    return typeof globalThis.indexedDB === 'undefined' ? null : globalThis.indexedDB;
}

/**
 * @param {{indexedDB?: IDBFactory|null, dbName?: string}} [options]
 * @returns {{dbName: string, getRuns(mountHash: string): Promise<Array<{runId: number, value: object}>>,
 *   putRun(mountHash: string, runId: number, value: object): Promise<void>, deleteRuns(mountHash: string): Promise<number>}}
 */
export function createCheckpointIdbBackend({ indexedDB, dbName = CHECKPOINTS_DB_NAME } = {}) {
    function open() {
        const factory = factoryOf(indexedDB);
        if (!factory) return Promise.reject(new Error('no indexedDB in this browser context'));
        return new Promise((resolve, reject) => {
            let req;
            try {
                req = factory.open(dbName, CHECKPOINTS_DB_VERSION);
            } catch (e) {
                reject(new Error(`indexedDB.open threw: ${e?.name ?? 'Error'}: ${e?.message ?? e}`));
                return;
            }
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(CHECKPOINTS_DB_STORE)) {
                    const store = db.createObjectStore(CHECKPOINTS_DB_STORE);
                    store.createIndex(CHECKPOINTS_DB_MOUNT_INDEX, 'mount', { unique: false });
                }
            };
            req.onsuccess = () => {
                const db = req.result;
                db.onversionchange = () => db.close();
                resolve(db);
            };
            req.onerror = () => {
                const e = req.error;
                reject(new Error(e?.name === 'VersionError'
                    ? 'the checkpoint database has a newer schema than this page knows'
                    : `open failed: ${e?.name ?? 'Error'}: ${e?.message ?? e}`));
            };
            req.onblocked = () => { /* another tab upgrading: the open waits for it */ };
        });
    }

    /** Open, run `fn(store)` in one transaction, await its completion, close. */
    async function withStore(mode, fn) {
        const db = await open();
        try {
            const t = db.transaction(CHECKPOINTS_DB_STORE, mode);
            const done = new Promise((resolve, reject) => {
                t.oncomplete = () => resolve();
                t.onabort = () => reject(t.error ?? new Error('AbortError: the transaction was aborted'));
                t.onerror = () => { /* the abort that follows carries the error */ };
            });
            done.catch(() => {});
            let result;
            try {
                result = await fn(t.objectStore(CHECKPOINTS_DB_STORE));
            } catch (e) {
                try { t.abort(); } catch { /* already finished */ }
                throw e;
            }
            await done;
            return result;
        } finally {
            db.close();
        }
    }

    return {
        dbName,
        /** The room's runs, `[{runId, value}]`, in key order (oldest run first). */
        getRuns(mountHash) {
            return withStore('readonly', async (store) => {
                const index = store.index(CHECKPOINTS_DB_MOUNT_INDEX);
                const [keys, values] = await Promise.all([req2promise(index.getAllKeys(mountHash)), req2promise(index.getAll(mountHash))]);
                return keys.map((key, i) => ({ runId: key[1], value: values[i] })).sort((a, b) => a.runId - b.runId);
            });
        },
        /** Write (or overwrite) one run of one room. */
        putRun(mountHash, runId, value) {
            return withStore('readwrite', (store) => req2promise(store.put(value, [mountHash, runId])).then(() => undefined));
        },
        /** Delete every run of one room (and nothing else); answers how many were deleted. */
        deleteRuns(mountHash) {
            return withStore('readwrite', async (store) => {
                const keys = await req2promise(store.index(CHECKPOINTS_DB_MOUNT_INDEX).getAllKeys(mountHash));
                await Promise.all(keys.map((k) => req2promise(store.delete(k))));
                return keys.length;
            });
        },
        /** Delete ONE run of one room (⛓ seedling-checkpoints-limits: a run past the runs limit). */
        deleteRun(mountHash, runId) {
            return withStore('readwrite', (store) => req2promise(store.delete([mountHash, runId])).then(() => undefined));
        },
        /**
         * Every room in the database with its NEWEST run's id, `[{mount, newestRunId}]` (⛓ seedling-checkpoints-limits:
         * the rooms limit orders rooms by their newest run). Read off the keys alone: no stored run is read.
         */
        roomsNewest() {
            return withStore('readonly', async (store) => {
                const keys = await req2promise(store.getAllKeys());
                const newest = new Map();
                for (const [mount, runId] of keys) if (!newest.has(mount) || runId > newest.get(mount)) newest.set(mount, runId);
                return [...newest].map(([mount, newestRunId]) => ({ mount, newestRunId }));
            });
        },
        /** Every row of the database, `[{key, value}]` (the in-app isolation's snapshot). */
        allRows() {
            return withStore('readonly', async (store) => {
                const [keys, values] = await Promise.all([req2promise(store.getAllKeys()), req2promise(store.getAll())]);
                return keys.map((key, i) => ({ key, value: values[i] }));
            });
        },
        /** Make the database hold exactly `rows` (the in-app isolation's restore; `[]` empties it). */
        replaceAllRows(rows) {
            return withStore('readwrite', async (store) => {
                await req2promise(store.clear());
                await Promise.all((rows ?? []).map((r) => req2promise(store.put(r.value, r.key))));
            });
        },
        /** The whole database's rows, for the Storage panel: `{rooms, runs, checkpoints, bytes}` (bytes = JSON length). */
        summary() {
            return withStore('readonly', async (store) => {
                const values = await req2promise(store.getAll());
                const rooms = new Set(values.map((v) => v?.mount));
                return {
                    rooms: rooms.size,
                    runs: values.length,
                    checkpoints: values.reduce((n, v) => n + (Array.isArray(v?.entries) ? v.entries.length : 0), 0),
                    bytes: values.reduce((n, v) => n + JSON.stringify(v ?? null).length, 0),
                };
            });
        },
    };
}

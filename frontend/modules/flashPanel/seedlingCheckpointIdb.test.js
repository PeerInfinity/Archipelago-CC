/**
 * ⛓ seedling-checkpoints-idb — the checkpoint database over a fake IDBFactory (`fakeIndexedDb.testkit.js`): the schema
 * it creates, a room's runs round-tripped through the store, another room's never read, every run of a room deleted
 * and nothing else, a connection never left open (so the Storage panel's delete is not blocked by it), and
 * "unavailable" by name.
 */
import { describe, expect, it } from 'vitest';
import {
    CHECKPOINTS_DB_MOUNT_INDEX, CHECKPOINTS_DB_NAME, CHECKPOINTS_DB_STORE, CHECKPOINTS_DB_VERSION, createCheckpointIdbBackend,
} from './seedlingCheckpointIdb.js';
import { createCheckpointStore, packCheckpointSet } from './seedlingCheckpointStore.js';
import { makeCheckpointRecord } from './seedlingCheckpointResume.js';
import { roomKeyHash } from './seedlingJsSave.js';
import { compareKeys, createFakeIndexedDb } from './fakeIndexedDb.testkit.js';
import { checkpointDbIsolation, isolatesJsSaves } from '../tests/jsSaveIsolation.js';

const MOUNT = JSON.stringify({ player: '1', rooms: [['r', { big: 'y'.repeat(500) }]] });
const OTHER = JSON.stringify({ player: '2' });
const cpAt = (level) => ({
    kind: 'seedling-js-checkpoint', version: 1, set: null, ctor: { level, x: 48, y: 32 }, at: { level, x: 48, y: 32 },
    rngState: 77, time: 900 + level, digest: `d${level}`, flags: {}, keys: [], totems: [], carried: [], collected: [], seals: [], slots: [],
});
const entryAt = (level) => ({
    record: makeCheckpointRecord({ ap: { checked: [`loc ${level}`], events: [], regionId: `r${level}`, arrivedFrom: null }, cp: cpAt(level), mountKey: MOUNT }),
    info: { n: level, level, region: `r${level}` },
});

describe('the checkpoint database (fake IndexedDB)', () => {
    it('is named, versioned and shaped as declared: one store of out-of-line [mountHash, runId] keys, a mount index', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        expect(backend.dbName).toBe('archipelago-cc-seedling-checkpoints');
        expect(CHECKPOINTS_DB_NAME).toBe(backend.dbName);
        await backend.putRun('aaaa', 5, { mount: 'aaaa', entries: [] });
        const db = idb.dbs.get(CHECKPOINTS_DB_NAME);
        expect(db.version).toBe(CHECKPOINTS_DB_VERSION);
        expect([...db.stores.keys()]).toEqual([CHECKPOINTS_DB_STORE]);
        expect([...db.stores.get(CHECKPOINTS_DB_STORE).indexes]).toEqual([[CHECKPOINTS_DB_MOUNT_INDEX, 'mount']]);
        expect([...db.stores.get(CHECKPOINTS_DB_STORE).rows.values()].map((r) => r.key)).toEqual([['aaaa', 5]]);
    });
    it('the store round-trips a room\'s runs (newest first), never reads another room\'s, and clears only its own', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        const mine = createCheckpointStore({ mountKey: MOUNT, backend });
        const other = createCheckpointStore({ mountKey: OTHER, backend });
        await other.saveRun({ id: 9, entries: [] });
        await mine.saveRun({ id: 100, entries: [entryAt(1)] });
        await mine.saveRun({ id: 20, entries: [entryAt(1), entryAt(2)] });
        await mine.saveRun({ id: 100, entries: [entryAt(1), entryAt(3)] }); // the same run again: overwritten
        const runs = await mine.load();
        expect(runs.map((r) => r.id)).toEqual([100, 20]);
        expect(JSON.stringify(runs[0].entries)).toBe(JSON.stringify([entryAt(1), entryAt(3)]));
        expect(mine.lastError).toBe(null);
        expect(await mine.clear()).toEqual({ removed: true, runs: 2 });
        expect(await mine.load()).toEqual([]);
        expect((await other.load()).map((r) => r.id)).toEqual([9]);
        expect(await mine.clear()).toEqual({ removed: false, runs: 0 });
    });
    it('a stored row IS the export file\'s container (the same bytes a run exports)', async () => {
        const idb = createFakeIndexedDb();
        const store = createCheckpointStore({ mountKey: MOUNT, backend: createCheckpointIdbBackend({ indexedDB: idb }) });
        await store.saveRun({ id: 1, entries: [entryAt(4)] });
        const row = [...idb.dbs.get(CHECKPOINTS_DB_NAME).stores.get(CHECKPOINTS_DB_STORE).rows.values()][0];
        expect(row.key).toEqual([roomKeyHash(MOUNT), 1]);
        expect(JSON.stringify(row.value)).toBe(JSON.stringify(packCheckpointSet([entryAt(4)], MOUNT)));
    });
    it('every operation closes its connection (a delete of the database is never blocked by this module)', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        await backend.putRun('h', 1, { mount: 'h', entries: [] });
        await backend.getRuns('h');
        await backend.summary();
        await backend.deleteRuns('h');
        expect(idb.stats.opens).toBe(4);
        expect(idb.stats.closes).toBe(4);
        expect(idb.dbs.get(CHECKPOINTS_DB_NAME).conns.size).toBe(0);
    });
    it('summary counts rooms, runs, checkpoints and bytes of the whole database', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        await createCheckpointStore({ mountKey: MOUNT, backend }).saveRun({ id: 1, entries: [entryAt(1), entryAt(2)] });
        await createCheckpointStore({ mountKey: MOUNT, backend }).saveRun({ id: 2, entries: [entryAt(1)] });
        await createCheckpointStore({ mountKey: OTHER, backend }).saveRun({ id: 3, entries: [] });
        const s = await backend.summary();
        expect([s.rooms, s.runs, s.checkpoints]).toEqual([2, 3, 3]);
        expect(s.bytes).toBeGreaterThan(0);
    });
    it('no indexedDB (node) → the store reads empty, named; a write answers false through report', async () => {
        const reports = [];
        const store = createCheckpointStore({ mountKey: MOUNT, backend: createCheckpointIdbBackend({ indexedDB: null }), report: (r) => reports.push(r) });
        expect(await store.load()).toEqual([]);
        expect(store.lastError).toBe('could not read the checkpoint database: no indexedDB in this browser context');
        expect(await store.saveRun({ id: 1, entries: [] })).toBe(false);
        expect(reports.length).toBe(1);
    });
    it('a newer schema on disk → unavailable by name', async () => {
        const idb = createFakeIndexedDb();
        idb.dbs.set(CHECKPOINTS_DB_NAME, { version: 2, stores: new Map(), conns: new Set() });
        const store = createCheckpointStore({ mountKey: MOUNT, backend: createCheckpointIdbBackend({ indexedDB: idb }) });
        expect(await store.load()).toEqual([]);
        expect(store.lastError).toMatch(/newer schema/);
    });
    it('the fake orders keys as IndexedDB does (numbers before strings before arrays; arrays element by element)', () => {
        expect([['b', 2], ['a', 10], ['a', 9], 'z', 3].sort(compareKeys)).toEqual([3, 'z', ['a', 9], ['a', 10], ['b', 2]]);
    });

    it('the in-app isolation: a row starts with an EMPTY database and the person\'s runs are back afterwards (the row\'s gone)', async () => {
        const idb = createFakeIndexedDb();
        const prev = checkpointDbIsolation.backend;
        checkpointDbIsolation.backend = () => createCheckpointIdbBackend({ indexedDB: idb });
        try {
            const theirs = createCheckpointStore({ mountKey: MOUNT, backend: checkpointDbIsolation.backend() });
            await theirs.saveRun({ id: 1, entries: [entryAt(1)] });
            const before = JSON.stringify(await checkpointDbIsolation.backend().allRows());
            let seen = null;
            const storage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
            await isolatesJsSaves(async () => {
                seen = await theirs.load();
                await theirs.saveRun({ id: 2, entries: [entryAt(2)] }); // the row records
            }, storage)({});
            expect(seen).toEqual([]);
            expect(JSON.stringify(await checkpointDbIsolation.backend().allRows())).toBe(before);
        } finally {
            checkpointDbIsolation.backend = prev;
        }
    });
});

// ── ⛓ seedling-checkpoints-limits: what the runs / rooms limits delete and order by ──────────────────────────────────
describe('the checkpoint database: the limits\' operations (fake IndexedDB)', () => {
    const O2 = JSON.stringify({ player: '3' });
    const O3 = JSON.stringify({ player: '4' });
    it('deleteRun removes ONE run of one room (the same run id in another room stays); a connection is never left open', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        const mine = createCheckpointStore({ mountKey: MOUNT, backend });
        const other = createCheckpointStore({ mountKey: OTHER, backend });
        for (const id of [1, 2, 3]) await mine.saveRun({ id, entries: [entryAt(id)] }); // eslint-disable-line no-await-in-loop
        await other.saveRun({ id: 1, entries: [] });
        expect(await mine.deleteRuns([1, 3])).toBe(2);
        expect((await mine.load()).map((r) => r.id)).toEqual([2]);
        expect((await other.load()).map((r) => r.id)).toEqual([1]);
        expect(await mine.deleteRuns([])).toBe(0);
        expect(idb.dbs.get(CHECKPOINTS_DB_NAME).conns.size).toBe(0);
    });
    it('roomsNewest: each room with its NEWEST run id, off the keys', async () => {
        const backend = createCheckpointIdbBackend({ indexedDB: createFakeIndexedDb() });
        await backend.putRun('aaaa', 10, { mount: 'aaaa', entries: [] });
        await backend.putRun('aaaa', 500, { mount: 'aaaa', entries: [] });
        await backend.putRun('bbbb', 50, { mount: 'bbbb', entries: [] });
        const rooms = (await backend.roomsNewest()).sort((a, b) => compareKeys(a.mount, b.mount));
        expect(rooms).toEqual([{ mount: 'aaaa', newestRunId: 500 }, { mount: 'bbbb', newestRunId: 50 }]);
    });
    it('trimRooms(M): the rooms whose newest run is oldest lose every run; never the store\'s own (loaded) room; 0 = no limit', async () => {
        const backend = createCheckpointIdbBackend({ indexedDB: createFakeIndexedDb() });
        const st = (m) => createCheckpointStore({ mountKey: m, backend });
        await st(MOUNT).saveRun({ id: 1, entries: [] }); // the loaded room: the oldest newest-run of all
        await st(OTHER).saveRun({ id: 50, entries: [] });
        await st(O2).saveRun({ id: 10, entries: [] });
        await st(O2).saveRun({ id: 500, entries: [] }); // first run oldest, newest the newest: stays
        await st(O3).saveRun({ id: 300, entries: [] });
        expect(await st(MOUNT).trimRooms(0)).toBe(0);
        expect((await backend.roomsNewest()).length).toBe(4);
        expect(await st(MOUNT).trimRooms(3)).toBe(1);
        expect((await st(OTHER).load()).length).toBe(0);
        expect((await st(O2).load()).map((r) => r.id)).toEqual([500, 10]);
        expect((await st(MOUNT).load()).map((r) => r.id)).toEqual([1]);
        expect(await st(MOUNT).trimRooms(1)).toBe(2);
        expect((await backend.roomsNewest()).map((r) => r.mount)).toEqual([roomKeyHash(MOUNT)]);
    });
});

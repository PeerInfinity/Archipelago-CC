/**
 * ⛓ seedling-checkpoints-idb — the Storage panel's IndexedDB databases over a fake IDBFactory: listing, the delete
 * (and a delete another open connection BLOCKS, answered by name at once and finished when that connection closes),
 * the confirm/blocked wording, the checkpoint database deleted whole, and the cleared event REGISTERED by the module
 * (the app bus drops an unregistered publish; a fake bus would deliver it).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    DATABASE_CLEARED_EVENT, blockedText, checkpointLimits, checkpointLimitsLine, checkpointLimitsText, checkpointSummaryText, databaseConfirmText,
    deleteDatabase, listDatabases,
} from './idbDatabases.js';
import { CHECKPOINT_DB_READER } from './storagePanelUI.js';
import { CHECKPOINTS_DB_NAME, createCheckpointIdbBackend } from '../flashPanel/seedlingCheckpointIdb.js';
import * as checkpointStoreModule from '../flashPanel/seedlingCheckpointStore.js';
import { createCheckpointStore } from '../flashPanel/seedlingCheckpointStore.js';
import { createFakeIndexedDb } from '../flashPanel/fakeIndexedDb.testkit.js';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('the Storage panel\'s IndexedDB databases', () => {
    it('lists the site\'s databases by name and version; null where the browser cannot list them', async () => {
        const idb = createFakeIndexedDb();
        await createCheckpointIdbBackend({ indexedDB: idb }).putRun('h', 1, { mount: 'h', entries: [] });
        expect(await listDatabases({ indexedDB: idb })).toEqual([{ name: CHECKPOINTS_DB_NAME, version: 1 }]);
        expect(await listDatabases({ indexedDB: { open() {} } })).toBe(null);
        expect(await listDatabases({ indexedDB: null })).toBe(null);
    });
    it('Clear deletes the checkpoint database whole: every room\'s runs are gone', async () => {
        const idb = createFakeIndexedDb();
        const backend = createCheckpointIdbBackend({ indexedDB: idb });
        await createCheckpointStore({ mountKey: 'room A', backend }).saveRun({ id: 1, entries: [] });
        await createCheckpointStore({ mountKey: 'room B', backend }).saveRun({ id: 2, entries: [] });
        expect(await deleteDatabase(CHECKPOINTS_DB_NAME, { indexedDB: idb })).toEqual({ status: 'deleted' });
        expect(await listDatabases({ indexedDB: idb })).toEqual([]);
        expect(await createCheckpointStore({ mountKey: 'room A', backend }).load()).toEqual([]);
    });
    it('a delete another open connection BLOCKS answers "blocked" at once, and completes when that connection closes', async () => {
        const idb = createFakeIndexedDb();
        await createCheckpointIdbBackend({ indexedDB: idb }).putRun('h', 1, { mount: 'h', entries: [] });
        const held = idb.holdOpen(CHECKPOINTS_DB_NAME); // a page that never closes its connection
        const a = await deleteDatabase(CHECKPOINTS_DB_NAME, { indexedDB: idb });
        expect(a.status).toBe('blocked');
        expect(idb.dbs.has(CHECKPOINTS_DB_NAME)).toBe(true);
        held.close();
        expect(await a.later).toEqual({ status: 'deleted' });
        expect(idb.dbs.has(CHECKPOINTS_DB_NAME)).toBe(false);
    });
    it('no indexedDB → unavailable, by name', async () => {
        expect(await deleteDatabase('x', { indexedDB: null })).toEqual({ status: 'unavailable', why: 'no indexedDB in this browser context' });
    });
    it('the wording: the confirm names the database, its owner and what goes; a block names who holds it', () => {
        expect(databaseConfirmText(CHECKPOINTS_DB_NAME, { owner: 'Flash Panel', detail: '1 room, 2 runs, 3 checkpoints · 1,234 bytes' }))
            .toBe(`Clear the IndexedDB database "${CHECKPOINTS_DB_NAME}" (Flash Panel): delete it — 1 room, 2 runs, 3 checkpoints · 1,234 bytes `
                + "from this site's browser storage? This cannot be undone.");
        expect(blockedText('db', 'Flash Panel')).toMatch(/^Not cleared yet: "db" is in use by Flash Panel \(a connection to it is open\)\./);
        expect(blockedText('db', null)).toMatch(/in use by another page or tab/);
        expect(checkpointSummaryText({ rooms: 1, runs: 2, checkpoints: 1, bytes: 1234 })).toBe('1 room, 2 runs, 1 checkpoint · 1,234 bytes');
    });
    it('the panel\'s checkpoint reader names the database flashPanel declares and opens', () => {
        expect(CHECKPOINT_DB_READER.dbName).toBe(CHECKPOINTS_DB_NAME);
        expect(readFileSync(join(HERE, '..', CHECKPOINT_DB_READER.module.replace('./modules/', '')), 'utf8')).toMatch(/export function createCheckpointIdbBackend/);
    });
    it('the cleared event is REGISTERED: the Storage panel as its publisher, the Flash Panel as a subscriber', async () => {
        const { register } = await import('./index.js');
        const calls = { publishers: [], components: [] };
        register({
            registerPanelComponent: (id) => calls.components.push(id),
            registerEventBusPublisher: (e) => calls.publishers.push(e),
        });
        expect(DATABASE_CLEARED_EVENT).toBe('storagePanel:databaseCleared');
        expect(calls.publishers).toContain(DATABASE_CLEARED_EVENT);
        // flashPanel/index.js needs a DOM to import: its registration is read from source (the in-app row hears the
        // event on the app's own bus)
        const flash = readFileSync(join(HERE, '..', 'flashPanel', 'index.js'), 'utf8');
        expect(flash).toMatch(/registerEventBusSubscriberIntent\('storagePanel:databaseCleared'\)/);
    });
});

/**
 * ⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13) — the checkpoint database's limits line: its numbers
 * are the two SETTINGS as the trim reads them (`readLimit`), never literals.
 */
describe('the Storage panel\'s checkpoint limits line', () => {
    const settings = (o) => async (key) => o[key];
    const { CHECKPOINTS_RUNS_KEPT_KEY: RUNS, CHECKPOINTS_ROOMS_KEPT_KEY: ROOMS } = checkpointStoreModule;
    it('the defaults (nothing stored): 3 runs per room and 3 rooms', async () => {
        const l = await checkpointLimits(settings({}), checkpointStoreModule);
        expect(l).toEqual({ runs: checkpointStoreModule.CHECKPOINTS_LIMIT_DEFAULT, rooms: checkpointStoreModule.CHECKPOINTS_LIMIT_DEFAULT });
        expect(checkpointLimitsText(l)).toBe('Limits: keeps 3 runs per room and 3 rooms (Options: checkpoint runs kept per room, checkpoint rooms kept).');
    });
    it('follows the settings: 1 and 7 read "1 run per room and 7 rooms"; 0 reads "every"', async () => {
        expect(checkpointLimitsText(await checkpointLimits(settings({ [RUNS]: 1, [ROOMS]: 7 }), checkpointStoreModule)))
            .toBe('Limits: keeps 1 run per room and 7 rooms (Options: checkpoint runs kept per room, checkpoint rooms kept).');
        expect(checkpointLimitsText(await checkpointLimits(settings({ [RUNS]: 0, [ROOMS]: 1 }), checkpointStoreModule)))
            .toBe('Limits: keeps every run per room and 1 room (Options: checkpoint runs kept per room, checkpoint rooms kept).');
        expect(checkpointLimitsText({ runs: 2, rooms: 0 })).toContain('2 runs per room and every room');
    });
    it('the panel\'s line: the limits text; a getSetting that throws gives "Limits: not read (<its message>)"', async () => {
        expect(await checkpointLimitsLine(settings({ [RUNS]: 2 }), checkpointStoreModule))
            .toBe('Limits: keeps 2 runs per room and 3 rooms (Options: checkpoint runs kept per room, checkpoint rooms kept).');
        const throwing = async () => { throw new Error('settings unavailable'); };
        expect(await checkpointLimitsLine(throwing, checkpointStoreModule)).toBe('Limits: not read (settings unavailable)');
    });
    it('a value the trim reads as the default (−1, 2.5, "4") reads as the default here too', async () => {
        expect(await checkpointLimits(settings({ [RUNS]: -1, [ROOMS]: '4' }), checkpointStoreModule)).toEqual({ runs: 3, rooms: 3 });
        expect(await checkpointLimits(settings({ [RUNS]: 2.5, [ROOMS]: 5 }), checkpointStoreModule)).toEqual({ runs: 3, rooms: 5 });
    });
});

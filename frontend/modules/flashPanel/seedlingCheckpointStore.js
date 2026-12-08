/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan; ⚖ Robert 2026-12-04: "Browser + export/import",
 * "On by default") and ⛓⛓ seedling-checkpoints-idb (⚖ Robert 2026-12-08: "just indexed db, and make both the saving
 * and loading automatic, for the full set"; Q1 "Keep both": a new walk is a NEW RUN beside the old ones, nothing is
 * erased until "Clear checkpoints") — **A ROOM'S CHECKPOINT RUNS, IN INDEXEDDB, AND THE EXPORT FILE.** Pure of the app:
 * no DOM, no app module, nothing of the JS model.
 *
 *  · THE RECORD is S2's (`seedlingCheckpointResume.makeCheckpointRecord`, version `CHECKPOINT_RECORD_VERSION`): this
 *    module never builds one and never adds a field to one. Beside each record an entry carries `info`, what the
 *    Checkpoints table shows (level/region, checks n/N, sphere, clock, the build the page reports, when).
 *  · THE ROOM is the panel's mount key (`_apLoadKey`, `seedlingMountKey`), hashed as RE2's save (`roomKeyHash`).
 *    ⚠ The mount key is the whole sidecar payload (hundreds of KB), so a record is STORED without it and the set
 *    carries its hash (`mount`) once; a read gives every record back the mount key of the room it was read for.
 *  · THE SET CONTAINER (one run, stored and exported alike): `{kind: CHECKPOINT_SET_KIND, version: CHECKPOINT_SET_VERSION,
 *    mount: <hash>, entries: [{record (no mountKey), info}]}`. An imported record that DOES carry a `mountKey` must carry
 *    this room's. The export file is one run in this container — the file format S3 wrote, readable both ways.
 *  · THE RUNS of a room (⚖ Q1 "Keep both"): `[{id, startedAt, entries}]`, NEWEST FIRST. Stored one row per run in
 *    `seedlingCheckpointIdb.js` (key `[mountHash, runId]`). ⛓ `CHECKPOINT_RUN_POLICY = 'keep'` is the one rule: a store
 *    write touches ONE run; only `clear()` (Clear checkpoints) deletes, and it deletes every run of the room.
 *  · NO localStorage. The S3 keys (`seedlingCheckpoints_<hash>`, `CHECKPOINTS_LEGACY_PREFIX`) are deleted, not
 *    migrated (⚖ "Just delete them"), by `purgeLegacyCheckpointKeys` once at the Flash Panel module's boot.
 *  · NEVER AUTO-APPLIED (the plan's §4): reading the runs lists them; only the Resume button resumes one. The RE2 save
 *    keys (`seedlingJsSave_*`) are not touched, and `JS_SAVE_VERSION` is not read.
 */
import { checkpointRecordRefusal, makeCheckpointRecord } from './seedlingCheckpointResume.js';
import { roomKeyHash } from './seedlingJsSave.js';
import { createCheckpointIdbBackend } from './seedlingCheckpointIdb.js';

/** The S3 localStorage keys' prefix — read only to DELETE them (`purgeLegacyCheckpointKeys`). */
export const CHECKPOINTS_LEGACY_PREFIX = 'seedlingCheckpoints_';
/** ⚖ Q1 "Keep both" (2026-12-08): a new walk is a new run; nothing is erased until Clear checkpoints. The only policy. */
export const CHECKPOINT_RUN_POLICY = 'keep';
/** The owner the Storage panel's quota notice names. */
export const CHECKPOINTS_OWNER = 'Flash Panel (Seedling checkpoints)';
export const CHECKPOINT_SET_KIND = 'seedling-checkpoint-set';
export const CHECKPOINT_SET_VERSION = 1;

/** ⛓ RECORD — the setting (`moduleSettings.flashPanel.seedlingCheckpointsRecord`), default ON (⚖ "On by default"). */
export const CHECKPOINTS_SETTING_PROP = 'seedlingCheckpointsRecord';
export const CHECKPOINTS_SETTING_KEY = `moduleSettings.flashPanel.${CHECKPOINTS_SETTING_PROP}`;
export const CHECKPOINTS_DEFAULT = true;

/** The schema prop (the Settings panel's row and the default's one source). */
export function checkpointsSchemaProps() {
    return {
        [CHECKPOINTS_SETTING_PROP]: {
            type: 'boolean',
            default: CHECKPOINTS_DEFAULT,
            label: 'Seedling JS: record checkpoints',
            description: "Runtime 'js' only. On (the default): every level arrival of a walk is recorded as a checkpoint "
                + "(the game's state, the AP state, and what the solver and the Playback Bot do next), kept in this "
                + "browser's IndexedDB per room and listed in the Flash panel's Checkpoints section, where Resume starts "
                + 'the game again from one. Each walk is a run of its own, kept beside the earlier ones (newest first); '
                + 'a walk resumed from checkpoint #k is a new run that starts with #1…#k. Nothing is erased until Clear '
                + 'checkpoints. Checkpoints are never applied by themselves. Off: nothing is recorded (the stored runs stay).',
        },
    };
}

/** The set keeping entries `0 … k-1` and then `entry` (a run resumed from #k: its #1…#k, then the new arrival). Pure. */
export function replaceFrom(entries, k, entry) {
    const keep = Math.max(0, Math.min(Number.isInteger(k) ? k : 0, entries.length));
    return [...entries.slice(0, keep), entry];
}

/** An entry as stored: the record without its mount key (the set's `mount` names the room). */
function packEntry({ record, info }) {
    const { mountKey: _m, ...rest } = record;
    return { record: JSON.parse(JSON.stringify(rest)), info: info ? JSON.parse(JSON.stringify(info)) : null };
}

/** The set container for `entries` of the room `mountKey` (storage and export alike). */
export function packCheckpointSet(entries, mountKey) {
    return {
        kind: CHECKPOINT_SET_KIND,
        version: CHECKPOINT_SET_VERSION,
        mount: roomKeyHash(mountKey),
        entries: (entries ?? []).map(packEntry),
    };
}

/**
 * Read a set container (an object or its JSON text) for the room `mountKey`: `{ok: true, entries}` with each record
 * whole again (its `mountKey` the room's), or `{ok: false, reason}` naming the first thing wrong. Every record is held
 * to `checkpointRecordRefusal` (S2's own shape check). Pure.
 */
export function unpackCheckpointSet(data, mountKey) {
    let set = data;
    if (typeof data === 'string') {
        try { set = JSON.parse(data); } catch (err) { return { ok: false, reason: `the file is not JSON (${err.message})` }; }
    }
    if (!set || typeof set !== 'object') return { ok: false, reason: 'the set is not an object' };
    if (set.kind !== CHECKPOINT_SET_KIND) return { ok: false, reason: `the set's kind is ${JSON.stringify(set.kind)}, not ${CHECKPOINT_SET_KIND}` };
    if (set.version !== CHECKPOINT_SET_VERSION) {
        return { ok: false, reason: `the set is version ${JSON.stringify(set.version)}, this host reads ${CHECKPOINT_SET_VERSION}` };
    }
    if (typeof mountKey !== 'string' || !mountKey) return { ok: false, reason: 'no room is loaded (no mount key)' };
    if (set.mount !== roomKeyHash(mountKey)) {
        return { ok: false, reason: 'the set is for another mount (another seed, slot or level set): its mount is not the one playing' };
    }
    if (!Array.isArray(set.entries)) return { ok: false, reason: 'the set has no entries list' };
    const entries = [];
    for (let i = 0; i < set.entries.length; i += 1) {
        const e = set.entries[i];
        const r = e?.record;
        if (!r || typeof r !== 'object') return { ok: false, reason: `checkpoint #${i + 1} holds no record` };
        if (r.mountKey !== undefined && r.mountKey !== mountKey) {
            return { ok: false, reason: `checkpoint #${i + 1} is for another mount (another seed, slot or level set)` };
        }
        const raw = { ...JSON.parse(JSON.stringify(r)), mountKey };
        const why = checkpointRecordRefusal(raw);
        if (why) return { ok: false, reason: `checkpoint #${i + 1}: ${why}` };
        // valid: the record S2's builder makes of it (its field order, nothing else), so a read is the record written
        const record = makeCheckpointRecord(raw);
        const info = e.info && typeof e.info === 'object' ? JSON.parse(JSON.stringify(e.info)) : null;
        entries.push({ record, info });
    }
    return { ok: true, entries };
}

/**
 * Delete every S3 localStorage key (`seedlingCheckpoints_*`) and nothing else (⚖ "Just delete them"). Answers the keys
 * removed. Called once at the Flash Panel module's boot (`index.js initialize`).
 */
export function purgeLegacyCheckpointKeys(storage = globalThis.localStorage) {
    const keys = [];
    try {
        for (let i = 0; i < storage.length; i += 1) {
            const k = storage.key(i);
            if (typeof k === 'string' && k.startsWith(CHECKPOINTS_LEGACY_PREFIX)) keys.push(k);
        }
        for (const k of keys) storage.removeItem(k);
    } catch { /* no storage (a sandboxed frame): nothing to purge */ }
    return keys;
}

/** A run id for a new run of `runs` at `now` ms: the time, bumped past any run already holding it. */
export function newRunId(runs, now) {
    let id = Math.floor(Number(now) || 0);
    const taken = new Set((runs ?? []).map((r) => r.id));
    while (taken.has(id)) id += 1;
    return id;
}

/**
 * One room's runs in IndexedDB (`seedlingCheckpointIdb.js`). Every method is async.
 *  · `load()` → the runs `[{id, startedAt, entries}]`, newest first; a run that does not read (another kind, version,
 *    a bad record) is left out and named on `lastError`; a database that does not open reads `[]`, named too.
 *  · `saveRun(run)` writes that ONE run; a failed write goes to `report` (the Storage panel's notice) and answers false.
 *    Writes are queued: they land in call order.
 *  · `clear()` deletes every run of this room and nothing else (another room's runs, the RE2 save).
 */
export function createCheckpointStore({ mountKey, backend = createCheckpointIdbBackend(), report = null, log = () => {} } = {}) {
    const mount = roomKeyHash(mountKey);
    let queue = Promise.resolve();
    const enqueue = (fn) => {
        const p = queue.then(fn, fn);
        queue = p.catch(() => {});
        return p;
    };
    const store = {
        mountKey,
        mount,
        dbName: backend.dbName,
        lastError: null,
        async load() {
            let rows;
            try {
                rows = await enqueue(() => backend.getRuns(mount));
            } catch (err) {
                store.lastError = `could not read the checkpoint database: ${err?.message ?? err}`;
                log(`[checkpoints] ${store.lastError}`, 'error');
                return [];
            }
            const runs = [];
            const bad = [];
            for (const { runId, value } of rows) {
                const r = unpackCheckpointSet(value, mountKey);
                if (!r.ok) { bad.push(`run ${runId}: ${r.reason}`); continue; }
                runs.push({ id: runId, startedAt: new Date(runId).toISOString(), entries: r.entries });
            }
            store.lastError = bad.length ? `stored run(s) not read — ${bad.join('; ')}` : null;
            if (bad.length) log(`[checkpoints] ${store.lastError}`, 'error');
            return runs.sort((a, b) => b.id - a.id);
        },
        saveRun(run) {
            const value = packCheckpointSet(run.entries, mountKey);
            return enqueue(() => backend.putRun(mount, run.id, value)).then(() => true, (error) => {
                report?.({ key: `${backend.dbName} / ${mount} / ${run.id}`, value: JSON.stringify(value), error, owner: CHECKPOINTS_OWNER });
                log(`[checkpoints] run ${run.id} was NOT written: ${error?.message ?? error}`, 'error');
                return false;
            });
        },
        clear() {
            return enqueue(() => backend.deleteRuns(mount)).then((n) => ({ removed: n > 0, runs: n }), (err) => {
                log(`[checkpoints] this room's runs could not be cleared: ${err?.message ?? err}`, 'error');
                return { removed: false, runs: 0, error: err?.message ?? String(err) };
            });
        },
    };
    return store;
}

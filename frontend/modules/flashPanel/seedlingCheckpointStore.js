/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan; ⚖ the maintainer 2026-12-04: "Browser + export/import",
 * "On by default") and ⛓⛓ seedling-checkpoints-idb (⚖ the maintainer 2026-12-08: "just indexed db, and make both the saving
 * and loading automatic, for the full set"; Q1 "Keep both": a new walk is a NEW RUN beside the old ones) and
 * ⛓⛓ seedling-checkpoints-limits (⚖ the maintainer 2026-12-10: the newest N runs per room and the newest M rooms are kept,
 * default 3 each, 0 = no limit; this REPLACES "nothing is erased until Clear checkpoints") — **A ROOM'S CHECKPOINT RUNS,
 * IN INDEXEDDB, AND THE EXPORT FILE.** Pure of the app: no DOM, no app module, nothing of the JS model.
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
 *    `seedlingCheckpointIdb.js` (key `[mountHash, runId]`). A store write touches ONE run; `clear()` (Clear
 *    checkpoints) deletes every run of the room.
 *  · ⛓ THE LIMITS (`CHECKPOINT_RUN_POLICY = 'keep-newest'`; slice `seedling-checkpoints-limits`): two settings,
 *    `seedlingCheckpointsRunsKept` (N) and `seedlingCheckpointsRoomsKept` (M), integers ≥ 0, default 3, 0 = no limit
 *    (a value that is not an integer ≥ 0 reads as the DEFAULT, never as 0: `readLimit`). Inside a room the newest N runs
 *    by run id (= start time) stay, and the live run (the one recording) always stays and counts as one of the N
 *    (`runsToDrop`). Across the database the newest M rooms by their NEWEST run stay, and the loaded room always stays
 *    and counts as one of the M (`roomsToDrop`). The recorder trims when a new run opens (an arrival's first save, or
 *    an import) and when a limit is lowered; another room's runs are trimmed when it next records. The run a resume
 *    came from is not protected (its #1…#k live on in the new run). A trim is silent but for one note
 *    (`trimNoteText`: counts and the limit, never ids).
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
/** ⚖ the maintainer 2026-12-10 (replacing Q1's "nothing is erased until Clear"): the newest runs and rooms are kept, the rest deleted. */
export const CHECKPOINT_RUN_POLICY = 'keep-newest';
/** The owner the Storage panel's quota notice names. */
export const CHECKPOINTS_OWNER = 'Flash Panel (Seedling checkpoints)';
export const CHECKPOINT_SET_KIND = 'seedling-checkpoint-set';
export const CHECKPOINT_SET_VERSION = 1;

/** ⛓ RECORD — the setting (`moduleSettings.flashPanel.seedlingCheckpointsRecord`), default ON (⚖ "On by default"). */
export const CHECKPOINTS_SETTING_PROP = 'seedlingCheckpointsRecord';
export const CHECKPOINTS_SETTING_KEY = `moduleSettings.flashPanel.${CHECKPOINTS_SETTING_PROP}`;
export const CHECKPOINTS_DEFAULT = true;

/** ⛓ THE LIMITS — runs kept per room and rooms kept (⚖ the maintainer 2026-12-10: default 3 both; 0 = no limit). */
export const CHECKPOINTS_RUNS_KEPT_PROP = 'seedlingCheckpointsRunsKept';
export const CHECKPOINTS_RUNS_KEPT_KEY = `moduleSettings.flashPanel.${CHECKPOINTS_RUNS_KEPT_PROP}`;
export const CHECKPOINTS_ROOMS_KEPT_PROP = 'seedlingCheckpointsRoomsKept';
export const CHECKPOINTS_ROOMS_KEPT_KEY = `moduleSettings.flashPanel.${CHECKPOINTS_ROOMS_KEPT_PROP}`;
export const CHECKPOINTS_LIMIT_DEFAULT = 3;
/** The limit that keeps everything. */
export const CHECKPOINTS_NO_LIMIT = 0;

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
                + 'a walk resumed from checkpoint #k is a new run that starts with #1…#k. Older runs and rooms are deleted '
                + 'beyond the two limits (checkpoint runs kept per room, checkpoint rooms kept); Clear checkpoints deletes '
                + 'every run of the room. Checkpoints are never applied by themselves. Off: nothing is recorded (the stored runs stay).',
        },
        [CHECKPOINTS_RUNS_KEPT_PROP]: {
            type: 'integer',
            default: CHECKPOINTS_LIMIT_DEFAULT,
            minimum: 0,
            label: 'Seedling JS: checkpoint runs kept per room (0 = no limit)',
            description: "Runtime 'js' only. How many runs of checkpoints each room keeps (default 3). When a new run starts "
                + "in a room (a walk's first arrival, or an import), that room's oldest runs beyond this number are deleted. "
                + 'The run being recorded is never deleted, and it counts as one of them. Lowering the number trims the '
                + 'loaded room right away; other rooms are trimmed the next time they record. 0 keeps every run.',
        },
        [CHECKPOINTS_ROOMS_KEPT_PROP]: {
            type: 'integer',
            default: CHECKPOINTS_LIMIT_DEFAULT,
            minimum: 0,
            label: 'Seedling JS: checkpoint rooms kept (0 = no limit)',
            description: "Runtime 'js' only. How many rooms (each loaded world is a room) keep checkpoints in this browser "
                + '(default 3). When a new run starts, the rooms beyond this number whose newest run was recorded longest '
                + 'ago lose all their checkpoints. The loaded room is never deleted, and it counts as one of them. '
                + 'Lowering the number applies right away. 0 keeps every room.',
        },
    };
}

/** A limit setting's value as the trim reads it: an integer ≥ 0 as it is (0 = no limit), anything else the default. */
export function readLimit(value, fallback = CHECKPOINTS_LIMIT_DEFAULT) {
    return Number.isInteger(value) && value >= 0 ? value : fallback;
}

/**
 * The runs to delete so that `keep` stay (newest first by id), never `liveId` (it stays and counts as one of `keep`).
 * `keep` 0 = no limit (nothing). Answers ids, oldest first. Pure.
 */
export function runsToDrop(runs, keep, liveId = null) {
    if (!Number.isInteger(keep) || keep <= 0) return [];
    const ids = (runs ?? []).map((r) => (typeof r === 'object' ? r.id : r)).sort((a, b) => b - a);
    const live = ids.includes(liveId) ? liveId : null;
    const others = ids.filter((id) => id !== live);
    const room = Math.max(0, keep - (live === null ? 0 : 1));
    return others.slice(room).sort((a, b) => a - b);
}

/**
 * The rooms to delete so that `keep` stay, ordered by their NEWEST run (`[{mount, newestRunId}]`), never `loaded`
 * (it stays and counts as one of `keep`). `keep` 0 = no limit. Answers mounts, the longest-ago first. Pure.
 */
export function roomsToDrop(rooms, keep, loaded = null) {
    if (!Number.isInteger(keep) || keep <= 0) return [];
    const all = (rooms ?? []).slice().sort((a, b) => b.newestRunId - a.newestRunId);
    const hasLoaded = all.some((r) => r.mount === loaded);
    const others = all.filter((r) => r.mount !== loaded);
    const room = Math.max(0, keep - (hasLoaded ? 1 : 0));
    return others.slice(room).reverse().map((r) => r.mount);
}

/**
 * The one note a trim leaves (⚖ "Same note style"): counts and the limit, never ids; '' when nothing was deleted.
 * `{runs: n deleted, runsLimit, rooms: n deleted, roomsLimit}`.
 */
export function trimNoteText({ runs = 0, runsLimit = 0, rooms = 0, roomsLimit = 0 } = {}) {
    const parts = [];
    if (runs > 0) parts.push(`${runs} older run${runs === 1 ? '' : 's'} deleted (limit ${runsLimit})`);
    if (rooms > 0) parts.push(`Checkpoints of ${rooms} older room${rooms === 1 ? '' : 's'} deleted (limit ${roomsLimit} rooms)`);
    return parts.join('; ');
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
 *  · ⛓ THE LIMITS: `deleteRuns(ids)` deletes those runs of THIS room (answers how many); `trimRooms(keep)` deletes
 *    every run of each room past the rooms limit (`roomsToDrop`), never this one (the loaded room), and answers how
 *    many rooms. Both are queued behind the writes, and a failure is logged and answers 0.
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
        deleteRuns(ids) {
            const list = [...(ids ?? [])];
            if (!list.length) return Promise.resolve(0);
            return enqueue(async () => { for (const id of list) await backend.deleteRun(mount, id); return list.length; }).catch((err) => {
                log(`[checkpoints] older runs could not be deleted: ${err?.message ?? err}`, 'error');
                return 0;
            });
        },
        trimRooms(keep) {
            if (!Number.isInteger(keep) || keep <= 0) return Promise.resolve(0);
            return enqueue(async () => {
                const drop = roomsToDrop(await backend.roomsNewest(), keep, mount);
                for (const m of drop) await backend.deleteRuns(m);
                return drop.length;
            }).catch((err) => {
                log(`[checkpoints] older rooms could not be deleted: ${err?.message ?? err}`, 'error');
                return 0;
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

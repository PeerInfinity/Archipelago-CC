/**
 * ⛓⛓ seedling-checkpoints-panel (S3 of the Seedling checkpoints plan; ⚖ Robert 2026-12-04: "Browser + export/import",
 * "On by default", "a new recording for the same seed replaces the old set") — **THE CHECKPOINT SET: ONE localStorage
 * KEY PER ROOM, AND ITS EXPORT FILE.** Pure: no DOM, no app module, nothing of the JS model.
 *
 *  · THE RECORD is S2's (`seedlingCheckpointResume.makeCheckpointRecord`, version `CHECKPOINT_RECORD_VERSION`): this
 *    module never builds one and never adds a field to one. Beside each record an entry carries `info`, what the
 *    Checkpoints table shows (level/region, checks n/N, sphere, clock, the build the page reports, when).
 *  · THE ROOM is the panel's mount key (`_apLoadKey`, `seedlingMountKey`), as RE2's save: the key is
 *    `seedlingCheckpoints_<roomKeyHash(mountKey)>`. ⚠ The mount key is the whole sidecar payload (hundreds of KB), so a
 *    record is STORED without it and the set carries its hash (`mount`) once; a read gives every record back the
 *    mount key of the room it was read for. The record a caller holds is always the whole record.
 *  · THE SET CONTAINER (storage and the export file alike): `{kind: CHECKPOINT_SET_KIND, version: CHECKPOINT_SET_VERSION,
 *    mount: <hash>, entries: [{record (no mountKey), info}]}`. An imported record that DOES carry a `mountKey` must
 *    carry this room's.
 *  · NEVER AUTO-APPLIED (the plan's §4): reading the set shows it; only the Resume button resumes one. The RE2 save
 *    keys (`seedlingJsSave_*`) are not touched, and `JS_SAVE_VERSION` is not read.
 */
import { checkpointRecordRefusal, makeCheckpointRecord } from './seedlingCheckpointResume.js';
import { roomKeyHash } from './seedlingJsSave.js';

export const CHECKPOINTS_KEY_PREFIX = 'seedlingCheckpoints_';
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
                + "browser per room and listed in the Flash panel's Checkpoints section, where Resume starts the game "
                + 'again from one. A new recording of the same room replaces the old set from its first arrival; a walk '
                + 'resumed from checkpoint #k replaces #k+1 onward. Checkpoints are never applied by themselves. '
                + 'Off: nothing is recorded (the stored set stays).',
        },
    };
}

/** The localStorage key of a room's set (`seedlingMountKey`'s string). */
export function checkpointsKey(mountKey) {
    return `${CHECKPOINTS_KEY_PREFIX}${roomKeyHash(mountKey)}`;
}

/** The set keeping entries `0 … k-1` and then `entry` (a walk resumed from #k records #k+1 onward). Pure. */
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
 * One room's set in `storage`. `load()` reads it (a bad stored set reads as empty, named on `lastError`), `save(entries)`
 * writes it (a failed write goes to `report`, the Storage panel's notice), `clear()` removes the key and nothing else.
 */
export function createCheckpointStore({ mountKey, storage = globalThis.localStorage, report = null, log = () => {} } = {}) {
    const key = checkpointsKey(mountKey);
    const store = {
        key,
        mountKey,
        lastError: null,
        load() {
            let raw = null;
            try { raw = storage?.getItem(key) ?? null; } catch (err) { store.lastError = `could not read ${key}: ${err.message}`; return []; }
            if (raw === null) { store.lastError = null; return []; }
            const r = unpackCheckpointSet(raw, mountKey);
            store.lastError = r.ok ? null : r.reason;
            if (!r.ok) log(`[checkpoints] the stored set (${key}) was not read — ${r.reason}`, 'error');
            return r.ok ? r.entries : [];
        },
        save(entries) {
            const text = JSON.stringify(packCheckpointSet(entries, mountKey));
            try {
                storage.setItem(key, text);
                return true;
            } catch (error) {
                report?.({ key, value: text, error, owner: CHECKPOINTS_OWNER });
                log(`[checkpoints] the set was NOT written (${key}): ${error?.message ?? error}`, 'error');
                return false;
            }
        },
        clear() {
            let removed = false;
            try {
                removed = storage.getItem(key) !== null;
                storage.removeItem(key);
            } catch (err) {
                log(`[checkpoints] the set (${key}) could not be cleared: ${err.message}`, 'error');
                return { key, removed: false, error: err.message };
            }
            return { key, removed };
        },
    };
    return store;
}

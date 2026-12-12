/**
 * actionNodes/historyStore — **THE PER-WORLD "COMPLETED BEFORE" SAVE** (AN-TIME-2, ⚖ the maintainer's Q6; v2 AN-TIME-3).
 *
 * The runtime keeps, per world, the loop each node was first performed in, the current loop number and (v2,
 * AN-TIME-3) what led to each completion (`loopRecord.js`: `{records, logs}`), saved by
 * `ActionNodesRuntime._saveHistory`: `{version: 2, loop, progressed, completed: {<node id>: <loop>}, records, logs}`,
 * plus (AN-REC-1) `mysteryVisits: {<loop>: [[visit, at], …]}` for a world whose case has a typed present only.
 * This is the `env.historyStore` index.js injects: one localStorage key per world,
 * `actionNodesHistory_v2_<graph>:<seed>:<slot>` (`historyKeyOf`), declared in `moduleInfo.storage`.
 *
 * ⛓ v1 (AN-TIME-2's `actionNodesHistory_v1_…`, `{version: 1, loop, progressed, completed}`) is READ when no v2 entry
 * exists, so its set and its loop numbering survive (with no records). It is never written and never deleted
 * (planner ruling, AN-TIME-3: a rolled-back build still finds its set; deleting a save is one-way). When both exist,
 * v2 wins. A failed write is reported (`reportStorageWriteFailure`) and the runtime keeps everything in memory; a
 * missing or unreadable entry is an empty history.
 */

import { reportStorageWriteFailure } from '../../app/core/storageQuota.js';

/** The localStorage key family written (declared in index.js's `moduleInfo.storage`). */
export const HISTORY_STORAGE_PREFIX = 'actionNodesHistory_v2_';
/** AN-TIME-2's key family: read when no v2 entry exists, never written (declared as legacy). */
export const LEGACY_HISTORY_STORAGE_PREFIX = 'actionNodesHistory_v1_';
/** Every key family a world's history may sit under (newest first). */
export const HISTORY_STORAGE_PREFIXES = Object.freeze([HISTORY_STORAGE_PREFIX, LEGACY_HISTORY_STORAGE_PREFIX]);

/**
 * A history store over `storage` (default: the page's localStorage).
 * @param {Storage|null} [storage]
 * @returns {{load: (key: string) => object|null, save: (key: string, data: object) => void}}
 */
export function createHistoryStore(storage = globalThis.localStorage ?? null) {
    return {
        load(key) {
            for (const prefix of HISTORY_STORAGE_PREFIXES) {
                try {
                    const raw = storage?.getItem(prefix + key);
                    if (raw) return JSON.parse(raw);
                } catch { /* unreadable: try the older family */ }
            }
            return null;
        },
        save(key, data) {
            const value = JSON.stringify(data);
            try {
                storage?.setItem(HISTORY_STORAGE_PREFIX + key, value);
            } catch (error) {
                reportStorageWriteFailure({ key: HISTORY_STORAGE_PREFIX + key, value, error, owner: 'Action Nodes history' });
            }
        },
    };
}

/**
 * flashPanel/seedlingRoomSketch — a room of the JS runtime page AS IT FIRST LOADS, for the Solver section's map when
 * the solver works on a room the bot is not in (slice `seedling-solver-follow-ui`; ⚖ the maintainer 2026-12-15, "Draw
 * that level"). The page's own level record (`runtime.roomRecord(level)`, read only) is built once by the game
 * model's `buildLevelWorld` with nothing cleared: a block already broken or a lock already opened can still be drawn,
 * and the map's caption says so. ⛔ Display only: the world built here is never handed to a run or a solve.
 *
 * `load()` → the model module (`levelWorld.js`), asked for on the first use only (it is large): until it is here `get`
 * answers null, and `onReady` fires once it is.
 */
export function createRoomSketch({ load, onReady = () => {} }) {
    let model = null;
    let asked = false;
    /** level record -> its world, or null when the model refuses it (a mount makes new records: nothing goes stale) */
    const worlds = new WeakMap();

    const build = (record) => {
        const rec = model.apChestRecord?.(record) ?? record;
        try { return model.buildLevelWorld(rec, { roles: model.ROLES }); } catch { /* a role this room cannot carry */ }
        try { return model.buildLevelWorld(rec); } catch { return null; }
    };

    return {
        /** The room's world for `record`, or null (no record, the model still loading, or a room it refuses). */
        get(record) {
            if (!record || typeof record !== 'object') return null;
            if (!model) {
                if (!asked) {
                    asked = true;
                    Promise.resolve().then(load).then((m) => { model = m; onReady(); }, () => { asked = false; });
                }
                return null;
            }
            if (!worlds.has(record)) worlds.set(record, build(record));
            return worlds.get(record);
        },
    };
}

/**
 * ⛓ seedling-checkpoint-order-compare — A STAGING AS THE CHECKPOINT COMPARISON READS IT.
 *
 * `staging.persistence` is a SET of cleared slots (`[{level, tag}]`): a played game lists them in the order it cleared
 * them, and a resumed one in the sorted order of the checkpoint's `carried`. The two digests a resume compares (the
 * arrival staging's, `jsRuntimeCore.stagingDigest`; the first solve request's, `seedlingCheckpointResume.
 * solveRequestIdentity`) read the staging through this one function, so that order is not a difference.
 *
 * The order is `carried`'s own (level, then tag), so a checkpoint recorded from an already sorted list keeps its digest.
 * ⛔ Nothing is dropped: a repeated entry stays, and still differs from a single one.
 * ⛔ `persistence` ONLY. Every other list keeps its order: in `save.seal_parts` and `inventory_slots` the position is the
 * value, and `deliveries` and `equips` are timed.
 * ⛔ A COPY, for hashing: the staging a boot or a solve uses is never reordered. No imports: the flash panel (bundled)
 * reads this file too, and must not load the JS model.
 */
export function stagingForCompare(staging) {
    if (!Array.isArray(staging?.persistence)) return staging;
    return { ...staging, persistence: [...staging.persistence].sort((a, b) => a.level - b.level || a.tag - b.tag) };
}

/**
 * ⛓ seedling-checkpoints-panel (S3) — the pure parts: the set's replace-from-#k, the set container's round trip and the
 * import validation (by name), the recorder's tap rules against fakes. ⛓ seedling-checkpoints-idb — the store over an
 * injected backend (runs per room, never another room's, a bad run named), the legacy-key purge, the recorder's RUNS
 * (⚖ Q1 "Keep both": a 2nd walk keeps run 1; a resume is a new run; Clear empties every run) and its LOAD GATE.
 */
import { describe, expect, it } from 'vitest';
import {
    CHECKPOINTS_DEFAULT, CHECKPOINTS_LEGACY_PREFIX, CHECKPOINTS_SETTING_KEY, CHECKPOINT_RUN_POLICY, CHECKPOINT_SET_KIND,
    CHECKPOINT_SET_VERSION, CHECKPOINTS_LIMIT_DEFAULT, CHECKPOINTS_ROOMS_KEPT_KEY, CHECKPOINTS_RUNS_KEPT_KEY,
    checkpointsSchemaProps, createCheckpointStore, newRunId, packCheckpointSet, purgeLegacyCheckpointKeys, readLimit,
    replaceFrom, roomsToDrop, runsToDrop, trimNoteText, unpackCheckpointSet,
} from './seedlingCheckpointStore.js';
import { createCheckpointRecorder, matchVerdict } from './seedlingCheckpointRecorder.js';
import { CHECKPOINT_RECORD_VERSION, makeCheckpointRecord } from './seedlingCheckpointResume.js';
import { JS_SAVE_KEY_PREFIX, jsSaveKey, roomKeyHash } from './seedlingJsSave.js';
import { matchCell, readoutText } from './seedlingCheckpointsSection.js';

const MOUNT = JSON.stringify({ player: '1', rooms: [['r', { big: 'x'.repeat(2000) }]] });
const OTHER = JSON.stringify({ player: '2' });

const cpAt = (level, rngState = 1234, extra = {}) => ({
    kind: 'seedling-js-checkpoint', version: 1, set: null, ctor: { level, x: 48, y: 32 }, at: { level, x: 48, y: 32 },
    rngState, time: 900 + level, digest: `d${level}`, flags: { hasSword: level > 1 }, keys: [], totems: [], carried: [],
    collected: [], seals: [], slots: [], ...extra,
});
const entryAt = (level, region = `region_${level}`) => ({
    record: makeCheckpointRecord({ ap: { checked: [`loc ${level}`], events: [], regionId: region, arrivedFrom: { exit_id: `e${level}` } },
        cp: cpAt(level), mountKey: MOUNT }),
    info: { n: level, level, region, checks: 1, total: 48, sphere: null, clock: 900 + level },
});

function memoryStorage(init = {}) {
    const m = new Map(Object.entries(init));
    return {
        m,
        get length() { return m.size; },
        key: (i) => [...m.keys()][i] ?? null,
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
    };
}

/** The store's backend in memory (the IndexedDB one has its own rows): `[hash, runId]` → the stored JSON. */
function memoryBackend() {
    const m = new Map();
    const gate = { hold: null };
    const wait = async () => { if (gate.hold) await gate.hold; };
    return {
        dbName: 'memory-checkpoints',
        m,
        gate,
        writes: [],
        async getRuns(hash) {
            await wait();
            return [...m].filter(([k]) => JSON.parse(k)[0] === hash).map(([k, v]) => ({ runId: JSON.parse(k)[1], value: JSON.parse(v) }));
        },
        async putRun(hash, runId, value) { this.writes.push([hash, runId]); m.set(JSON.stringify([hash, runId]), JSON.stringify(value)); },
        async deleteRuns(hash) {
            let n = 0;
            for (const k of [...m.keys()]) if (JSON.parse(k)[0] === hash) { m.delete(k); n += 1; }
            return n;
        },
        async deleteRun(hash, runId) { m.delete(JSON.stringify([hash, runId])); },
        async roomsNewest() {
            const newest = new Map();
            for (const k of m.keys()) {
                const [h, id] = JSON.parse(k);
                if (!newest.has(h) || id > newest.get(h)) newest.set(h, id);
            }
            return [...newest].map(([mount, newestRunId]) => ({ mount, newestRunId }));
        },
    };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('the legacy localStorage sets: deleted, not migrated', () => {
    it('purgeLegacyCheckpointKeys removes ONLY seedlingCheckpoints_* (a JS save and an unrelated key survive)', () => {
        const storage = memoryStorage({
            [`${CHECKPOINTS_LEGACY_PREFIX}${roomKeyHash(MOUNT)}`]: '{"kind":"seedling-checkpoint-set"}',
            [`${CHECKPOINTS_LEGACY_PREFIX}0123456789abcdef`]: '{}',
            [jsSaveKey(MOUNT)]: '{"keep":1}',
            flashPanel_sections: '{"checkpoints":true}',
            xseedlingCheckpoints_: 'not ours',
        });
        const removed = purgeLegacyCheckpointKeys(storage);
        expect(removed.sort()).toEqual([`${CHECKPOINTS_LEGACY_PREFIX}0123456789abcdef`, `${CHECKPOINTS_LEGACY_PREFIX}${roomKeyHash(MOUNT)}`].sort());
        expect([...storage.m.keys()].sort()).toEqual([jsSaveKey(MOUNT), 'flashPanel_sections', 'xseedlingCheckpoints_'].sort());
        expect(jsSaveKey(MOUNT).startsWith(JS_SAVE_KEY_PREFIX)).toBe(true);
        expect(purgeLegacyCheckpointKeys(storage)).toEqual([]); // once is enough: a second boot finds none
    });
    it('no storage (a sandboxed frame) purges nothing and does not throw', () => {
        expect(purgeLegacyCheckpointKeys({ get length() { throw new Error('denied'); } })).toEqual([]);
    });
});

describe('the runs: one policy, ids', () => {
    it('the one policy is keep-newest (⚖ the maintainer 2026-12-10: the limits replace "nothing is erased until Clear")', () => {
        expect(CHECKPOINT_RUN_POLICY).toBe('keep-newest');
    });
    it('a new run id is the time, bumped past a run already holding it', () => {
        expect(newRunId([], 1000)).toBe(1000);
        expect(newRunId([{ id: 1000 }, { id: 1001 }], 1000)).toBe(1002);
    });
    it('the Record setting defaults ON, and the schema is that default\'s one source', () => {
        expect(CHECKPOINTS_DEFAULT).toBe(true);
        expect(CHECKPOINTS_SETTING_KEY).toBe('moduleSettings.flashPanel.seedlingCheckpointsRecord');
        expect(checkpointsSchemaProps().seedlingCheckpointsRecord).toMatchObject({ type: 'boolean', default: CHECKPOINTS_DEFAULT });
    });
});

describe('replace from #k (a resumed run: #1…#k, then the new arrival)', () => {
    const set = [entryAt(1), entryAt(2), entryAt(3), entryAt(4)];
    it('keeps #1…#k, then the entry', () => {
        const next = replaceFrom(set, 2, entryAt(9));
        expect(next.map((e) => e.info.level)).toEqual([1, 2, 9]);
    });
    it('k = 0 starts from the entry alone', () => {
        expect(replaceFrom(set, 0, entryAt(9)).map((e) => e.info.level)).toEqual([9]);
    });
    it('k = the set\'s length appends', () => {
        expect(replaceFrom(set, 4, entryAt(9)).map((e) => e.info.level)).toEqual([1, 2, 3, 4, 9]);
    });
    it('is pure (the input is untouched)', () => {
        replaceFrom(set, 1, entryAt(9));
        expect(set.length).toBe(4);
    });
});

describe('the set container (storage and export)', () => {
    const set = [entryAt(1), entryAt(2)];
    it('round-trips deep-equal, the records whole again', () => {
        const packed = packCheckpointSet(set, MOUNT);
        expect(packed).toMatchObject({ kind: CHECKPOINT_SET_KIND, version: CHECKPOINT_SET_VERSION, mount: roomKeyHash(MOUNT) });
        const r = unpackCheckpointSet(JSON.stringify(packed), MOUNT);
        expect(r.ok).toBe(true);
        expect(r.entries).toEqual(set);
        // byte for byte too: a read gives the record S2's builder writes (its field order — measured: a spread moved
        // `mountKey` to the end, and the in-app round trip compares JSON)
        expect(JSON.stringify(r.entries)).toBe(JSON.stringify(set));
    });
    it('stores the mount key ONCE, as its hash (a record is stored without it)', () => {
        const text = JSON.stringify(packCheckpointSet(set, MOUNT));
        expect(text.includes('x'.repeat(2000))).toBe(false);
        expect(JSON.parse(text).entries.every((e) => !('mountKey' in e.record))).toBe(true);
    });
    it('the record is S2\'s, version unchanged', () => {
        expect(set[0].record.version).toBe(CHECKPOINT_RECORD_VERSION);
    });
});

describe('import validation, refused by name', () => {
    const good = packCheckpointSet([entryAt(1), entryAt(2)], MOUNT);
    const refusal = (data, mount = MOUNT) => unpackCheckpointSet(typeof data === 'string' ? data : JSON.stringify(data), mount);
    it('not JSON', () => { expect(refusal('{nope').reason).toMatch(/not JSON/); });
    it('another set kind / version', () => {
        expect(refusal({ ...good, kind: 'x' }).reason).toMatch(/kind/);
        expect(refusal({ ...good, version: 2 }).reason).toMatch(/version 2/);
    });
    it('another mount (the set\'s)', () => {
        expect(refusal(good, OTHER).reason).toMatch(/another mount/);
    });
    it('another mount (a record carrying its own mount key)', () => {
        const bad = JSON.parse(JSON.stringify(good));
        bad.entries[1].record.mountKey = OTHER;
        expect(refusal(bad).reason).toMatch(/checkpoint #2 is for another mount/);
    });
    it('a record carrying THIS room\'s mount key is read', () => {
        const ok = JSON.parse(JSON.stringify(good));
        ok.entries[0].record.mountKey = MOUNT;
        expect(refusal(ok).ok).toBe(true);
    });
    it('a record with a bad version is refused by S2\'s own check, named with its number', () => {
        const bad = JSON.parse(JSON.stringify(good));
        bad.entries[1].record.version = 99;
        expect(refusal(bad).reason).toBe('checkpoint #2: the record is version 99, this host reads 1');
    });
    it('a record whose checkpoint has no stream state is refused', () => {
        const bad = JSON.parse(JSON.stringify(good));
        bad.entries[0].record.cp.rngState = 0;
        expect(refusal(bad).reason).toMatch(/^checkpoint #1: the checkpoint's rngState/);
    });
    it('no room loaded', () => { expect(refusal(good, null).reason).toMatch(/no room is loaded/); });
});

describe('createCheckpointStore (IndexedDB rows over an injected backend)', () => {
    it('saves a run, loads it back deep-equal, clears every run of ITS room only', async () => {
        const backend = memoryBackend();
        const other = createCheckpointStore({ mountKey: OTHER, backend });
        await other.saveRun({ id: 5, entries: [] });
        const store = createCheckpointStore({ mountKey: MOUNT, backend });
        expect(await store.load()).toEqual([]);
        expect(await store.saveRun({ id: 1000, entries: [entryAt(1)] })).toBe(true);
        expect(await store.saveRun({ id: 2000, entries: [entryAt(1), entryAt(2)] })).toBe(true);
        const runs = await store.load();
        expect(runs.map((r) => [r.id, r.entries.length])).toEqual([[2000, 2], [1000, 1]]); // newest first
        expect(JSON.stringify(runs[1].entries)).toBe(JSON.stringify([entryAt(1)]));
        expect(runs[0].startedAt).toBe(new Date(2000).toISOString());
        // the stored row is the export file's container, the mount key stored once (hashed)
        const raw = JSON.parse(backend.m.get(JSON.stringify([roomKeyHash(MOUNT), 1000])));
        expect(raw).toMatchObject({ kind: CHECKPOINT_SET_KIND, version: CHECKPOINT_SET_VERSION, mount: roomKeyHash(MOUNT) });
        expect(JSON.stringify(raw).includes('x'.repeat(2000))).toBe(false);
        expect(await store.clear()).toEqual({ removed: true, runs: 2 });
        expect(await store.load()).toEqual([]);
        expect([...backend.m.keys()]).toEqual([JSON.stringify([roomKeyHash(OTHER), 5])]);
    });
    it('another room\'s runs are never read', async () => {
        const backend = memoryBackend();
        await createCheckpointStore({ mountKey: OTHER, backend }).saveRun({ id: 7, entries: [] });
        expect(await createCheckpointStore({ mountKey: MOUNT, backend }).load()).toEqual([]);
    });
    it('a bad stored run reads as absent, named on lastError (the good runs still read)', async () => {
        const backend = memoryBackend();
        const store = createCheckpointStore({ mountKey: MOUNT, backend });
        await store.saveRun({ id: 1, entries: [entryAt(1)] });
        const bad = packCheckpointSet([entryAt(2)], MOUNT);
        bad.entries[0].record.version = 99;
        await backend.putRun(roomKeyHash(MOUNT), 2, bad);
        const runs = await store.load();
        expect(runs.map((r) => r.id)).toEqual([1]);
        expect(store.lastError).toBe('stored run(s) not read — run 2: checkpoint #1: the record is version 99, this host reads 1');
    });
    it('a database that does not open reads empty, named', async () => {
        const store = createCheckpointStore({ mountKey: MOUNT, backend: { dbName: 'x', getRuns: async () => { throw new Error('no indexedDB in this browser context'); } } });
        expect(await store.load()).toEqual([]);
        expect(store.lastError).toBe('could not read the checkpoint database: no indexedDB in this browser context');
    });
    it('a failed write goes to the quota notice, named with its owner, and answers false', async () => {
        const reports = [];
        const backend = { ...memoryBackend(), putRun: async () => { throw new Error('QuotaExceededError'); } };
        const store = createCheckpointStore({ mountKey: MOUNT, backend, report: (r) => reports.push(r) });
        expect(await store.saveRun({ id: 1, entries: [entryAt(1)] })).toBe(false);
        expect(reports[0]).toMatchObject({ owner: 'Flash Panel (Seedling checkpoints)' });
        expect(reports[0].key).toBe(`memory-checkpoints / ${roomKeyHash(MOUNT)} / 1`);
    });
});

// ── the recorder, against fakes ──────────────────────────────────────────────────────────────────────────────────
function fakeWorld() {
    const listeners = new Set();
    const timers = [];
    const w = {
        region: 'start', level: 0, cpN: 0,
        binding: { active: true, region: 'start', pendingArrival: null, arrivedFrom: null, arrivedByStartHop: true },
        checked: [],
        runtime: null, glue: null, bot: null, requests: [], published: [],
    };
    w.runtime = {
        halted: null, tape: { armed: false },
        get run() { return { level: w.level }; },
        playback: { state: 'idle', solveService: { start(req) { w.requests.push(req); return 'started'; } } },
        onSaveChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        exportCheckpoint: () => cpAt(w.level, 1000 + w.cpN),
        arrivalStagingDigest: () => `d${w.level}`,
    };
    w.glue = { binding: w.binding, isBotWalking: () => false, eventCollector: { getEvents: () => [] } };
    w.bot = { _publishWalkTo(t) { w.published.push(t); } };
    w.boot = (level) => { w.level = level; w.cpN += 1; for (const fn of listeners) fn('boot'); };
    w.cross = (region, level) => {
        w.binding.region = region; w.binding.arrivedFrom = { exit_id: `to ${region}` }; w.binding.arrivedByStartHop = false;
        w.binding.pendingArrival = { level }; w.region = region;
    };
    w.land = () => { w.binding.pendingArrival = null; };
    w.timers = {
        setTimeout: (fn) => { timers.push(fn); return timers.length; },
        clearTimeout: (id) => { timers[id - 1] = null; },
    };
    w.flush = async () => {
        for (let i = 0; i < 20; i += 1) {
            const fns = timers.splice(0).filter(Boolean);
            if (!fns.length) break;
            for (const fn of fns) fn();
            // eslint-disable-next-line no-await-in-loop
            await Promise.resolve();
        }
        await new Promise((r) => setTimeout(r, 0));
    };
    w.listenerCount = () => listeners.size;
    return w;
}

function recorderOn(w, extra = {}, backend = memoryBackend()) {
    let t = 1_000_000;
    const store = createCheckpointStore({ mountKey: MOUNT, backend });
    const rec = createCheckpointRecorder({
        runtime: w.runtime, glue: w.glue, mountKey: MOUNT, store, getBot: () => w.bot,
        getSnapshot: () => ({ checkedLocations: w.checked }), readRegion: () => w.region,
        digestOf: async (id) => `h:${id.staging.boot.level}:${id.solverGoal}`, timers: w.timers, now: () => (t += 1), ...extra,
    });
    return { rec, store, backend };
}
const walk = async (w, steps) => {
    for (const [r, l] of steps) {
        w.cross(r, l); w.bot._publishWalkTo({ kind: 'exit', name: `from ${r}` }); w.boot(l);
        w.runtime.playback.solveService.start({ staging: { boot: { level: l } }, solverGoal: `g${l}` });
        w.land(); await w.flush(); // eslint-disable-line no-await-in-loop
    }
};

describe('the recorder', () => {
    it('records AFTER the arrival boot, not at the region move; the start hop is not a checkpoint', async () => {
        const w = fakeWorld();
        const { rec, store } = recorderOn(w);
        await rec.whenLoaded;
        w.boot(0);
        await w.flush();
        expect(rec.entries).toEqual([]); // the start hop
        w.cross('house', 86);
        await w.flush();
        expect(rec.entries).toEqual([]); // moved, no boot yet
        w.boot(86);
        await w.flush();
        expect(rec.entries).toEqual([]); // booted, the binding's arrival not landed
        w.land();
        await w.flush();
        expect(rec.entries.map((e) => [e.info.level, e.record.ap.regionId, e.record.cp.ctor.level])).toEqual([[86, 'house', 86]]);
        await settle();
        expect((await store.load())[0].entries).toEqual(rec.entries);
    });
    it('a re-boot of the SAME arrival records nothing', async () => {
        const w = fakeWorld();
        const { rec } = recorderOn(w);
        w.cross('house', 86); w.boot(86); w.land(); await w.flush();
        w.boot(86); await w.flush();
        expect(rec.entries.length).toBe(1);
        expect(rec.skips.at(-1).why).toMatch(/same arrival/);
    });
    it('fills the first request (hashed over its identity, by level) and the first target in the arrival\'s region', async () => {
        const w = fakeWorld();
        const { rec } = recorderOn(w);
        w.bot._publishWalkTo({ kind: 'exit', name: 'to house' }); // in start: not this arrival's
        w.cross('house', 86);
        w.bot._publishWalkTo({ kind: 'location', name: 'chest' }); // the crossing's republish, before the boot
        w.boot(86);
        w.runtime.playback.solveService.start({ staging: { boot: { level: 85 } }, solverGoal: 'stale' }); // another level: not it
        w.runtime.playback.solveService.start({ staging: { boot: { level: 86 } }, solverGoal: 'chest', perTick: [1, 2, 3], live: [9] });
        w.land();
        await w.flush();
        const [e] = rec.entries;
        expect(e.record.firstTarget).toEqual({ kind: 'location', name: 'chest' });
        expect(e.record.firstRequestDigest).toBe('h:86:chest');
        expect(e.info.firstRequestPerTick).toBe(3);
        expect(w.requests.length).toBe(2); // passed through
        expect(w.published.length).toBe(2);
    });
    it('a resume of run R\'s #k records nothing, fills the readout; the next arrival opens a NEW run (R\'s #1…#k + it), R untouched', async () => {
        const w = fakeWorld();
        const { rec, store } = recorderOn(w);
        await rec.whenLoaded;
        await walk(w, [['house', 86], ['start2', 0], ['owls', 2]]);
        expect(rec.runs.length).toBe(1);
        expect(rec.entries.map((e) => e.info.level)).toEqual([86, 0, 2]);
        const runR = rec.runs[0];
        await settle();
        const storedR = JSON.stringify((await store.load())[0]);
        // resume #2 of R
        rec.beginResume();
        w.cross('start2', 0); w.boot(0); w.land();
        rec.markResumed(2, { ok: true, digest: 'd0', stagingMatches: true }, runR.id);
        await w.flush();
        expect(rec.runs.length).toBe(1); // a resume alone opens no run
        w.bot._publishWalkTo({ kind: 'exit', name: 'from start2' });
        w.runtime.playback.solveService.start({ staging: { boot: { level: 0 } }, solverGoal: 'g0' });
        await w.flush();
        expect(rec.readout).toMatchObject({ k: 2, runId: runR.id, staging: { matches: true }, request: { matches: true }, target: { matches: true } });
        expect(readoutText(rec.readout)).toBe('Resumed #2 — staging ✓ · first request ✓ · first target ✓');
        expect(matchCell(rec.readout, 2, runR.id)).toBe('matches ✓');
        // the walk goes on: a NEW run, R's #1…#2 copied, then the new arrival
        w.cross('cave', 7); w.boot(7); w.land(); await w.flush();
        expect(rec.runs.length).toBe(2);
        expect(rec.runs[0].entries.map((e) => e.info.level)).toEqual([86, 0, 7]);
        expect(JSON.stringify(rec.runs[0].entries.slice(0, 2))).toBe(JSON.stringify(runR.entries.slice(0, 2)));
        expect(rec.runs[1]).toBe(runR);
        expect(runR.entries.map((e) => e.info.level)).toEqual([86, 0, 2]); // R untouched
        await settle();
        const stored = await store.load();
        expect(stored.length).toBe(2);
        expect(JSON.stringify(stored[1])).toBe(storedR); // R's row byte-identical
    });
    it('a 2nd walk (a fresh recorder: an AP load) keeps run 1 byte-identical: runs = 2', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        const first = recorderOn(w, {}, backend);
        await first.rec.whenLoaded;
        await walk(w, [['house', 86], ['owls', 2]]);
        first.rec.dispose();
        await settle();
        const run1 = [...backend.m.values()];
        expect(run1.length).toBe(1);
        const second = recorderOn(w, { now: () => 9_000_000 }, backend);
        await second.rec.whenLoaded;
        expect(second.rec.runs.length).toBe(1); // listed, nothing applied, nothing written
        expect(backend.writes.length).toBe(2 * 2); // the first walk's writes only (record + fill per arrival)
        await walk(w, [['cave', 7]]);
        await settle();
        expect(second.rec.runs.map((r) => r.entries.map((e) => e.info.level))).toEqual([[7], [86, 2]]);
        expect(backend.m.size).toBe(2);
        expect([...backend.m.values()]).toContain(run1[0]);
    });
    it('THE LOAD GATE: an arrival while the stored runs are still being read loses none of them', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        const seed = createCheckpointStore({ mountKey: MOUNT, backend });
        await seed.saveRun({ id: 500, entries: [entryAt(1), entryAt(2)] });
        const storedBefore = backend.m.get(JSON.stringify([roomKeyHash(MOUNT), 500]));
        let release;
        backend.gate.hold = new Promise((r) => { release = r; });
        const { rec } = recorderOn(w, {}, backend);
        await walk(w, [['house', 86]]); // arrives before the read lands
        expect(rec.loaded).toBe(false);
        expect(backend.writes.length).toBe(1); // only the seed: nothing written before the read
        release();
        await rec.whenLoaded;
        await settle();
        expect(rec.runs.map((r) => r.entries.map((e) => e.info.level))).toEqual([[86], [1, 2]]);
        expect(backend.m.get(JSON.stringify([roomKeyHash(MOUNT), 500]))).toBe(storedBefore);
        expect(backend.m.size).toBe(2);
    });
    it('a run opened during the read that shares a stored run\'s id moves to a free id; the stored run stays', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await createCheckpointStore({ mountKey: MOUNT, backend }).saveRun({ id: 1_001_000, entries: [entryAt(1)] });
        let release;
        backend.gate.hold = new Promise((r) => { release = r; });
        const { rec } = recorderOn(w, { now: () => 1_001_000 }, backend); // the clock reads the stored run's id
        await walk(w, [['house', 86]]);
        release();
        await rec.whenLoaded;
        await settle();
        expect(rec.runs.map((r) => r.id)).toEqual([1_001_001, 1_001_000]);
        expect(rec.runs[1].entries.map((e) => e.info.level)).toEqual([1]);
        expect(backend.m.size).toBe(2);
    });
    it('Import adds a run (nothing erased); Clear empties every run of the room (and only this room)', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await createCheckpointStore({ mountKey: OTHER, backend }).saveRun({ id: 3, entries: [] });
        const { rec, store } = recorderOn(w, {}, backend);
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        rec.addRun([entryAt(4), entryAt(5)]);
        await settle();
        expect(rec.runs.map((r) => r.entries.length)).toEqual([2, 1]);
        expect((await store.load()).length).toBe(2);
        const r = await rec.clear();
        expect(r).toEqual({ removed: true, runs: 2 });
        expect(rec.runs).toEqual([]);
        expect(await store.load()).toEqual([]);
        expect([...backend.m.keys()]).toEqual([JSON.stringify([roomKeyHash(OTHER), 3])]);
        // the next arrival is run 1 of an empty room
        await walk(w, [['owls', 2]]);
        expect(rec.runs.map((x) => x.entries.length)).toEqual([1]);
    });
    it('forget (the Storage panel deleted the database) empties the table and writes nothing', async () => {
        const w = fakeWorld();
        const { rec, backend } = recorderOn(w);
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await settle();
        const n = backend.writes.length;
        rec.forget();
        expect(rec.runs).toEqual([]);
        await settle();
        expect(backend.writes.length).toBe(n);
    });
    it('recording off records nothing; dispose removes every tap it installed', async () => {
        const w = fakeWorld();
        const svc = w.runtime.playback.solveService;
        const origStart = svc.start;
        const origPublish = w.bot._publishWalkTo;
        const { rec } = recorderOn(w, { enabled: () => false });
        w.bot._publishWalkTo({ kind: 'exit', name: 'x' }); // installs the bot tap (at create)
        w.cross('house', 86); w.boot(86); w.land(); await w.flush();
        expect(rec.entries).toEqual([]);
        rec.dispose();
        expect(svc.start).toBe(origStart);
        expect(w.bot._publishWalkTo).toBe(origPublish);
        expect(w.listenerCount()).toBe(0);
    });
    it('matchVerdict: null when either side is missing', () => {
        expect(matchVerdict(null, 'a')).toBe(null);
        expect(matchVerdict({ a: 1 }, { a: 1 })).toBe(true);
        expect(matchVerdict('a', 'b')).toBe(false);
    });
});

// ── ⛓⛓ seedling-checkpoints-limits (⚖ the maintainer 2026-12-10): the newest N runs per room, the newest M rooms ─────────────
describe('the limits: settings and the pure rules', () => {
    it('two integer settings ≥ 0, default 3 (the schema is the default\'s one source); Record no longer says "nothing is erased"', () => {
        expect(CHECKPOINTS_RUNS_KEPT_KEY).toBe('moduleSettings.flashPanel.seedlingCheckpointsRunsKept');
        expect(CHECKPOINTS_ROOMS_KEPT_KEY).toBe('moduleSettings.flashPanel.seedlingCheckpointsRoomsKept');
        const p = checkpointsSchemaProps();
        for (const k of ['seedlingCheckpointsRunsKept', 'seedlingCheckpointsRoomsKept']) {
            expect(p[k]).toMatchObject({ type: 'integer', default: 3, minimum: 0 });
            expect(p[k].label).toMatch(/\(0 = no limit\)$/);
        }
        expect(CHECKPOINTS_LIMIT_DEFAULT).toBe(3);
        expect(p.seedlingCheckpointsRecord.description).not.toMatch(/Nothing is erased/);
        expect(p.seedlingCheckpointsRecord.description).toMatch(/Older runs and rooms are deleted beyond the two limits/);
    });
    it('readLimit: an integer ≥ 0 as it is (0 = no limit); negative, fractional, text or absent → the DEFAULT, never 0', () => {
        expect([3, 0, 7].map((v) => readLimit(v))).toEqual([3, 0, 7]);
        expect([-1, 2.5, '2', null, undefined, NaN, Infinity].map((v) => readLimit(v))).toEqual([3, 3, 3, 3, 3, 3, 3]);
    });
    it('runsToDrop: the oldest beyond N; the live run stays and counts as one of the N, even when it is the oldest; 0 = no limit', () => {
        const runs = [4, 2, 3, 1].map((id) => ({ id }));
        expect(runsToDrop(runs, 3)).toEqual([1]);
        expect(runsToDrop(runs, 2)).toEqual([1, 2]);
        expect(runsToDrop(runs, 3, 1)).toEqual([2]); // the live run (oldest by id) is kept: 4, 3 and it
        expect(runsToDrop(runs, 1, 2)).toEqual([1, 3, 4]);
        expect(runsToDrop(runs, 0)).toEqual([]);
        expect(runsToDrop(runs, 5)).toEqual([]);
    });
    it('roomsToDrop: by NEWEST run, longest-ago first; the loaded room stays and counts as one of the M; 0 = no limit', () => {
        const rooms = [{ mount: 'a', newestRunId: 10 }, { mount: 'b', newestRunId: 50 }, { mount: 'c', newestRunId: 30 }, { mount: 'd', newestRunId: 20 }];
        expect(roomsToDrop(rooms, 3)).toEqual(['a']);
        expect(roomsToDrop(rooms, 2)).toEqual(['a', 'd']);
        expect(roomsToDrop(rooms, 3, 'a')).toEqual(['d']);
        expect(roomsToDrop(rooms, 1, 'a')).toEqual(['d', 'c', 'b']);
        expect(roomsToDrop(rooms, 0)).toEqual([]);
    });
    it('the note: counts and the limit, never ids (⚖ "Same note style")', () => {
        expect(trimNoteText({ runs: 2, runsLimit: 3 })).toBe('2 older runs deleted (limit 3)');
        expect(trimNoteText({ runs: 1, runsLimit: 3 })).toBe('1 older run deleted (limit 3)');
        expect(trimNoteText({ rooms: 1, roomsLimit: 3 })).toBe('Checkpoints of 1 older room deleted (limit 3 rooms)');
        expect(trimNoteText({ rooms: 2, roomsLimit: 1 })).toBe('Checkpoints of 2 older rooms deleted (limit 1 rooms)');
        expect(trimNoteText({ runs: 1, runsLimit: 3, rooms: 1, roomsLimit: 3 }))
            .toBe('1 older run deleted (limit 3); Checkpoints of 1 older room deleted (limit 3 rooms)');
        expect(trimNoteText({})).toBe('');
    });
});

describe('the limits: the recorder trims', () => {
    const O2 = JSON.stringify({ player: '3' });
    const O3 = JSON.stringify({ player: '4' });
    const idsOf = (backend, mountKey) => [...backend.m.keys()].map((k) => JSON.parse(k))
        .filter(([h]) => h === roomKeyHash(mountKey)).map(([, id]) => id).sort((a, b) => a - b);
    const seed = async (backend, mountKey, ids) => {
        const st = createCheckpointStore({ mountKey, backend });
        for (const id of ids) await st.saveRun({ id, entries: [entryAt(1)] }); // eslint-disable-line no-await-in-loop
    };
    const limited = (w, backend, lim, extra = {}) => {
        const notes = [];
        const r = recorderOn(w, { limits: () => lim, onNote: (n) => notes.push(n), ...extra }, backend);
        return { ...r, notes };
    };
    /** The id the recorder gave its live run (the fake clock's). */
    const LIVE = (rec) => rec.state().current;
    const done = async (rec) => { await rec.trimmed; await settle(); };

    it('runs limit: N+1 runs → the oldest goes (memory and IndexedDB), the note names the count and the limit', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [100, 200, 300]);
        const { rec, notes } = limited(w, backend, { runs: 3, rooms: 0 });
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        expect(rec.runs.map((r) => r.id)).toEqual([LIVE(rec), 300, 200]);
        expect(idsOf(backend, MOUNT)).toEqual([200, 300, LIVE(rec)]);
        expect(notes).toEqual(['1 older run deleted (limit 3)']);
        expect(rec.state().lastNote).toBe('1 older run deleted (limit 3)');
        // a 2nd arrival of the same run opens nothing: no trim, no note
        await walk(w, [['owls', 2]]);
        await done(rec);
        expect(notes.length).toBe(1);
    });
    it('the live run is never deleted, even when it is not the newest by id', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [5e9, 6e9, 7e9]); // stored runs "from the future": the live run is the oldest id
        const { rec } = limited(w, backend, { runs: 2, rooms: 0 });
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        const live = rec.state().current;
        expect(live).toBeGreaterThan(1_000_000);
        expect(rec.runs.map((r) => r.id).sort((a, b) => a - b)).toEqual([LIVE(rec), 7e9]);
        expect(idsOf(backend, MOUNT)).toEqual([LIVE(rec), 7e9]);
        // and it keeps recording into the run that stayed
        await walk(w, [['owls', 2]]);
        await settle();
        expect(rec.runs.find((r) => r.id === LIVE(rec)).entries.length).toBe(2);
    });
    it('0 = no limit, for both: nothing is deleted, no note', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [1, 2, 3, 4]);
        await seed(backend, OTHER, [5]);
        await seed(backend, O2, [6]);
        await seed(backend, O3, [7]);
        const { rec, notes } = limited(w, backend, { runs: 0, rooms: 0 });
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        expect(rec.runs.length).toBe(5);
        expect(backend.m.size).toBe(8);
        expect(notes).toEqual([]);
    });
    it('lowering the runs limit trims the open room at once; raising it deletes nothing', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [1, 2, 3]);
        const lim = { runs: 0, rooms: 0 };
        const { rec, notes } = limited(w, backend, lim);
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        expect(rec.runs.length).toBe(4);
        lim.runs = 2;
        const r = await rec.applyLimits();
        await settle();
        expect(r).toMatchObject({ runs: 2, rooms: 0 });
        expect(rec.runs.map((x) => x.id)).toEqual([LIVE(rec), 3]);
        expect(idsOf(backend, MOUNT)).toEqual([3, LIVE(rec)]);
        expect(notes).toEqual(['2 older runs deleted (limit 2)']);
        lim.runs = 5;
        const r2 = await rec.applyLimits();
        expect(r2).toMatchObject({ runs: 0, rooms: 0, note: '' });
        expect(idsOf(backend, MOUNT)).toEqual([3, LIVE(rec)]);
        expect(notes.length).toBe(1);
    });
    it('an import is a run like any other: it counts and triggers the trim', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [10, 20, 30]);
        const { rec, notes } = limited(w, backend, { runs: 3, rooms: 0 });
        await rec.whenLoaded;
        const run = rec.addRun([entryAt(4)]);
        await done(rec);
        expect(rec.runs.map((r) => r.id)).toEqual([run.id, 30, 20]);
        expect(idsOf(backend, MOUNT)).toEqual([20, 30, run.id]);
        expect(notes).toEqual(['1 older run deleted (limit 3)']);
    });
    it('a runs trim never touches another room\'s runs', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [1, 2, 3]);
        await seed(backend, OTHER, [1, 2, 3, 4, 5]);
        const { rec } = limited(w, backend, { runs: 2, rooms: 0 });
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        expect(idsOf(backend, MOUNT)).toEqual([3, LIVE(rec)]);
        expect(idsOf(backend, OTHER)).toEqual([1, 2, 3, 4, 5]);
    });
    it('rooms limit: M+1 rooms → the room whose NEWEST run is oldest goes, all its runs (not the room whose first run is oldest)', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, OTHER, [50]); // newest 50: the one to go
        await seed(backend, O2, [10, 500]); // first run 10 (oldest of all), newest 500: stays
        await seed(backend, O3, [300]);
        const { rec, notes } = limited(w, backend, { runs: 0, rooms: 3 });
        await rec.whenLoaded;
        await walk(w, [['house', 86]]);
        await done(rec);
        expect(idsOf(backend, OTHER)).toEqual([]);
        expect(idsOf(backend, O2)).toEqual([10, 500]);
        expect(idsOf(backend, O3)).toEqual([300]);
        expect(idsOf(backend, MOUNT)).toEqual([LIVE(rec)]);
        expect(notes).toEqual(['Checkpoints of 1 older room deleted (limit 3 rooms)']);
    });
    it('the loaded room is never deleted, even when its newest run is the oldest of all (a lowered rooms limit, at once)', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [1]);
        await seed(backend, OTHER, [50]);
        await seed(backend, O2, [60]);
        const lim = { runs: 0, rooms: 0 };
        const { rec, notes } = limited(w, backend, lim);
        await rec.whenLoaded;
        lim.rooms = 2;
        await rec.applyLimits();
        await settle();
        expect(idsOf(backend, MOUNT)).toEqual([1]);
        expect(idsOf(backend, OTHER)).toEqual([]);
        expect(idsOf(backend, O2)).toEqual([60]);
        expect(rec.runs.map((r) => r.id)).toEqual([1]);
        expect(notes).toEqual(['Checkpoints of 1 older room deleted (limit 2 rooms)']);
    });
    it('a run opened before the load gate opened is trimmed once the stored runs are read', async () => {
        const w = fakeWorld();
        const backend = memoryBackend();
        await seed(backend, MOUNT, [100, 200, 300]);
        let release;
        backend.gate.hold = new Promise((r) => { release = r; });
        const { rec, notes } = limited(w, backend, { runs: 3, rooms: 0 });
        await walk(w, [['house', 86]]);
        expect(rec.loaded).toBe(false);
        release();
        await rec.whenLoaded;
        await done(rec);
        expect(rec.runs.map((r) => r.id)).toEqual([LIVE(rec), 300, 200]);
        expect(idsOf(backend, MOUNT)).toEqual([200, 300, LIVE(rec)]);
        expect(notes).toEqual(['1 older run deleted (limit 3)']);
    });
});

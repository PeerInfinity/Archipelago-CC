/**
 * ⛓ seedling-checkpoints-panel (S3) — the pure parts: the store key, the set's replace-from-#k, the set container's
 * round trip and the import validation (by name), the recorder's tap rules against fakes.
 */
import { describe, expect, it } from 'vitest';
import {
    CHECKPOINTS_DEFAULT, CHECKPOINTS_KEY_PREFIX, CHECKPOINTS_SETTING_KEY, CHECKPOINT_SET_KIND, CHECKPOINT_SET_VERSION,
    checkpointsKey, checkpointsSchemaProps, createCheckpointStore, packCheckpointSet, replaceFrom, unpackCheckpointSet,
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

function memoryStorage() {
    const m = new Map();
    return {
        m,
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => { m.set(k, String(v)); },
        removeItem: (k) => { m.delete(k); },
    };
}

describe('the checkpoint store key', () => {
    it('is the prefix + the room hash RE2 uses, under its OWN prefix (never a JS save key)', () => {
        expect(checkpointsKey(MOUNT)).toBe(`${CHECKPOINTS_KEY_PREFIX}${roomKeyHash(MOUNT)}`);
        expect(CHECKPOINTS_KEY_PREFIX).toBe('seedlingCheckpoints_');
        expect(checkpointsKey(MOUNT).startsWith(JS_SAVE_KEY_PREFIX)).toBe(false);
        expect(checkpointsKey(MOUNT).slice(CHECKPOINTS_KEY_PREFIX.length)).toBe(jsSaveKey(MOUNT).slice(JS_SAVE_KEY_PREFIX.length));
    });
    it('another mount is another key', () => {
        expect(checkpointsKey(OTHER)).not.toBe(checkpointsKey(MOUNT));
    });
    it('the Record setting defaults ON, and the schema is that default\'s one source', () => {
        expect(CHECKPOINTS_DEFAULT).toBe(true);
        expect(CHECKPOINTS_SETTING_KEY).toBe('moduleSettings.flashPanel.seedlingCheckpointsRecord');
        expect(checkpointsSchemaProps().seedlingCheckpointsRecord).toMatchObject({ type: 'boolean', default: CHECKPOINTS_DEFAULT });
    });
});

describe('replace from #k', () => {
    const set = [entryAt(1), entryAt(2), entryAt(3), entryAt(4)];
    it('a walk resumed from #k replaces #k+1 onward', () => {
        const next = replaceFrom(set, 2, entryAt(9));
        expect(next.map((e) => e.info.level)).toEqual([1, 2, 9]);
    });
    it('k = 0 (a new recording) replaces the whole set', () => {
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

describe('createCheckpointStore', () => {
    it('saves, loads, clears its own key only', () => {
        const storage = memoryStorage();
        storage.setItem(jsSaveKey(MOUNT), '{"keep":1}');
        const store = createCheckpointStore({ mountKey: MOUNT, storage });
        expect(store.load()).toEqual([]);
        expect(store.save([entryAt(1)])).toBe(true);
        expect(store.load()).toEqual([entryAt(1)]);
        expect(store.clear()).toEqual({ key: checkpointsKey(MOUNT), removed: true });
        expect(storage.m.get(jsSaveKey(MOUNT))).toBe('{"keep":1}');
        expect([...storage.m.keys()]).toEqual([jsSaveKey(MOUNT)]);
    });
    it('a failed write goes to the quota notice, named with its owner', () => {
        const reports = [];
        const storage = { ...memoryStorage(), setItem: () => { throw new Error('quota'); } };
        const store = createCheckpointStore({ mountKey: MOUNT, storage, report: (r) => reports.push(r) });
        expect(store.save([entryAt(1)])).toBe(false);
        expect(reports[0]).toMatchObject({ key: checkpointsKey(MOUNT), owner: 'Flash Panel (Seedling checkpoints)' });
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

function recorderOn(w, extra = {}) {
    const storage = memoryStorage();
    const store = createCheckpointStore({ mountKey: MOUNT, storage });
    const rec = createCheckpointRecorder({
        runtime: w.runtime, glue: w.glue, mountKey: MOUNT, store, getBot: () => w.bot,
        getSnapshot: () => ({ checkedLocations: w.checked }), readRegion: () => w.region,
        digestOf: async (id) => `h:${id.staging.boot.level}:${id.solverGoal}`, timers: w.timers, ...extra,
    });
    return { rec, store, storage };
}

describe('the recorder', () => {
    it('records AFTER the arrival boot, not at the region move; the start hop is not a checkpoint', async () => {
        const w = fakeWorld();
        const { rec, store } = recorderOn(w);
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
        expect(store.load()).toEqual(rec.entries);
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
    it('a resume of #k records nothing, fills the readout, and the next arrival replaces #k+1 onward', async () => {
        const w = fakeWorld();
        const { rec } = recorderOn(w);
        for (const [r, l] of [['house', 86], ['start2', 0], ['owls', 2]]) {
            w.cross(r, l); w.bot._publishWalkTo({ kind: 'exit', name: `from ${r}` }); w.boot(l);
            w.runtime.playback.solveService.start({ staging: { boot: { level: l } }, solverGoal: `g${l}` });
            w.land(); await w.flush(); // eslint-disable-line no-await-in-loop
        }
        expect(rec.entries.map((e) => e.info.level)).toEqual([86, 0, 2]);
        // resume #1
        rec.beginResume();
        w.cross('house', 86); w.boot(86); w.land();
        rec.markResumed(1, { ok: true, digest: 'd86', stagingMatches: true });
        await w.flush();
        expect(rec.entries.length).toBe(3);
        w.bot._publishWalkTo({ kind: 'exit', name: 'from house' });
        w.runtime.playback.solveService.start({ staging: { boot: { level: 86 } }, solverGoal: 'g86' });
        await w.flush();
        expect(rec.readout).toMatchObject({ k: 1, staging: { matches: true }, request: { matches: true }, target: { matches: true } });
        expect(readoutText(rec.readout)).toBe('Resumed #1 — staging ✓ · first request ✓ · first target ✓');
        expect(matchCell(rec.readout, 1)).toBe('matches ✓');
        // the walk goes on: the next arrival is #2, replacing #2 and #3
        w.cross('cave', 7); w.boot(7); w.land(); await w.flush();
        expect(rec.entries.map((e) => e.info.level)).toEqual([86, 7]);
    });
    it('a new recording keeps the stored set visible until its first arrival, then replaces it', async () => {
        const w = fakeWorld();
        const first = recorderOn(w);
        w.cross('house', 86); w.boot(86); w.land(); await w.flush();
        first.rec.dispose();
        const store = createCheckpointStore({ mountKey: MOUNT, storage: first.storage });
        const rec = createCheckpointRecorder({ runtime: w.runtime, glue: w.glue, mountKey: MOUNT, store, getBot: () => w.bot,
            getSnapshot: () => ({ checkedLocations: [] }), readRegion: () => w.region, digestOf: async () => 'h', timers: w.timers });
        expect(rec.entries.length).toBe(1);
        w.cross('owls', 2); w.boot(2); w.land(); await w.flush();
        expect(rec.entries.map((e) => e.info.level)).toEqual([2]);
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

/**
 * ⛓⛓ seedling-checkpoint-resume (S2) — the pure parts and the ORDER of the resume, node-level.
 *
 * WHAT THESE ROWS PIN:
 *   - the record's shape (`checkpointRecordRefusal`) and the runtime checkpoint's kind/version restated here equal to
 *     `jsRuntimeCore`'s (the host does not import the JS model);
 *   - every context refusal is named and decided BEFORE anything is written (no publish, no restore);
 *   - the glue's `resumeArrival`: the AP move has the warp's shape (no door, never the start hop), the binding is armed
 *     for the checkpoint's CONSTRUCTOR (not `seedlingStartSpawn`, not a door's spawn), the arrival is booted by the
 *     restore (no `adapter.teleport`), its level report is swallowed, and any other load clears the override;
 *   - `resumeSeedlingCheckpoint` runs refuse → ap → items → arrival → events → report, and the restore comes only after
 *     the page holds the checkpoint's items.
 * The live witness is the in-app pair `seedling-js-runtime-checkpoint-resume{,-refusals}` (seedling-js batch).
 * The deep record (⚖ the maintainer 2026-12-07, "Retry until settled"): its sorted checks are not an accessible order, so the
 * AP step re-sends in passes; live witness `seedling-js-runtime-checkpoint-deep-resume` (the L69 record, seedling-js batch).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { JS_CHECKPOINT_KIND, JS_CHECKPOINT_VERSION, stagingDigest } from '../seedlingDemo/jsRuntimeCore.js';
import { CHECKPOINT_RESUME_SOURCE, SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { seedlingStartSpawn, resolveArrivalSpawn } from './seedlingRegionBinding.js';
import { substrateRegistryEntry as seedlingEntry, FLASH_SEEDLING_LOAD_REGION_EVENT } from './flashSeedlingLibrary.js';
import {
    CHECKPOINT_RECORD_KIND, CHECKPOINT_RECORD_VERSION, RESUME_STEPS, RUNTIME_CHECKPOINT_KIND, RUNTIME_CHECKPOINT_VERSION,
    checkpointRecordRefusal, itemMismatches, makeCheckpointRecord, resumeContextRefusal, resumeSeedlingCheckpoint,
    solveRequestIdentity,
} from './seedlingCheckpointResume.js';

const PRESET = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../presets/seedling_atlas/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
const SIDECARS = PRESET.preset_sidecars['1'];
const worldFor = (id) => seedlingEntry.deserializeWorld(SIDECARS[id].playable_payload);
const START = 'overworld_start__r8c0';
const OWLS = 'owls_nest_entrance'; // level 2
const CHEST = 'Starting House - Chest';

vi.spyOn(console, 'warn').mockImplementation(() => {});
vi.spyOn(console, 'info').mockImplementation(() => {});

/** The owl's nest arrival through its stairs: what an ordinary crossing's arrival boots at. */
const owlsDoorSpawn = () => resolveArrivalSpawn(worldFor(OWLS), { exit_id: 'stairs_up', source_region: START }, null);

function cpAt(ctor, extra = {}) {
    return { kind: JS_CHECKPOINT_KIND, version: JS_CHECKPOINT_VERSION, set: 'S', carried: [], collected: [], keys: [3],
        seals: [], totems: [], slots: null, flags: { hasSword: true, hasShield: false }, ctor: { ...ctor }, at: { ...ctor },
        rngState: 12345, time: null, digest: 'D-REC', ...extra };
}

function recordAt(ctor, extra = {}) {
    return makeCheckpointRecord({ ap: { checked: [CHEST], events: [], regionId: OWLS,
        arrivedFrom: { exit_id: 'stairs_up', source_region: START } }, cp: cpAt(ctor), mountKey: 'MK', ...extra });
}

/**
 * The glue between stand-ins for procgenPlayer (a move loads its target, `arrivedFrom` as procgenPlayer resolves it)
 * and the state manager (a `user:locationCheck` checks the location; the item reaches the page `deliverAfter` polls
 * later). The game is at the start, reporting.
 */
function harness({ loop = false, deliverAfter = 2, accept = () => true } = {}) {
    const subs = new Map();
    const eventBus = { subscribe: (n, fn) => { subs.set(n, fn); return () => subs.delete(n); }, publish: () => {} };
    const moves = [];
    const order = [];
    let here = 'Menu';
    const checked = new Set();
    const warehouse = new Map(Object.entries(SIDECARS).map(([id, sc]) => [id, { substrate: sc.substrate, world: worldFor(id) }]));
    const runtime = {
        flags: { hasSword: false, hasShield: false },
        keys: [],
        ticks: 0,
        halted: null,
        playback: { state: 'idle' },
        tape: { armed: false },
        mounted: { set: { set_id: 'S' } },
        roomRecord: (level) => (Number.isInteger(level) ? { level } : null),
        bootSnapshot() { return { keys: [...this.keys], totems: [] }; },
        restoreCheckpoint: vi.fn(() => { order.push('restore'); return { ok: true, digest: 'D-REC' }; }),
    };
    let deliveries = 0;
    const tickTimer = setInterval(() => {
        runtime.ticks += 1;
        if (checked.has(CHEST) && ++deliveries >= deliverAfter && !runtime.flags.hasSword) {
            runtime.flags = { ...runtime.flags, hasSword: true };
            runtime.keys = [3];
            order.push('items');
        }
    }, 20);
    const dispatcher = {
        publish: (name, data) => {
            if (name === 'user:locationCheck') {
                order.push(`check:${data.locationName}`);
                // the state manager's gate: a check it cannot reach is rejected (`not_accessible`), not queued
                if (accept(data.locationName, checked)) checked.add(data.locationName);
                return;
            }
            if (name !== 'user:regionMove') return;
            moves.push(data);
            order.push(`move:${data.targetRegion}`);
            here = data.targetRegion;
            const exit = data.exitName && SIDECARS[data.sourceRegion] ? worldFor(data.sourceRegion).exits.get(data.exitName) : null;
            subs.get(FLASH_SEEDLING_LOAD_REGION_EVENT)({ region_id: data.targetRegion, world: worldFor(data.targetRegion),
                arrivedFrom: exit?.targetExitId ? { exit_id: exit.targetExitId, source_region: data.sourceRegion } : null,
                ...(data.sourceRegion === 'Menu' ? { startHop: true } : {}) });
        },
    };
    const glue = new SeedlingRegionGlue({
        eventBus,
        getDispatcher: () => dispatcher,
        loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
        getPanel: () => ({ _panelLog: () => {} }),
        getProcgen: () => ({
            getRegionInfo: (r) => (warehouse.has(r) ? { substrate: warehouse.get(r).substrate } : null),
            getWarehouse: () => warehouse,
        }),
        getLoop: () => ({ isLoopModeActive: () => loop, getCurrentRegion: () => here }),
    });
    glue.start();
    const adapter = { teleport: vi.fn(() => true), pushNow: vi.fn(() => true), onStateReport: null, invokeQueue: [] };
    glue.attachAdapter(adapter);
    const report = (p, v) => adapter.onStateReport(p, v);
    dispatcher.publish('user:regionMove', { sourceRegion: 'Menu', targetRegion: START, exitName: 'GameStart' });
    report('level', 0);
    adapter.teleport.mockClear();
    moves.length = 0;
    order.length = 0;
    const sm = {
        getLatestStateSnapshot: () => ({ checkedLocations: [...checked] }),
        pingWorker: vi.fn(async () => {}),
    };
    const panel = { transport: 'js', _apLoadResult: { ok: true }, _apLoadKey: 'MK', adapter };
    return { glue, adapter, moves, order, report, runtime, sm, panel, checked, dispatcher, region: () => here,
        stop: () => clearInterval(tickTimer) };
}

describe('the record', () => {
    it('restates the runtime checkpoint\'s kind and version (jsRuntimeCore\'s exports)', () => {
        expect([RUNTIME_CHECKPOINT_KIND, RUNTIME_CHECKPOINT_VERSION]).toEqual([JS_CHECKPOINT_KIND, JS_CHECKPOINT_VERSION]);
    });

    it('a made record is valid, versioned, and a copy of its inputs', () => {
        const cp = cpAt({ level: 2, x: 48, y: 16 });
        const ap = { checked: ['b', 'a'], events: ['a'], regionId: OWLS, arrivedFrom: null };
        const r = makeCheckpointRecord({ ap, cp, mountKey: 'MK', firstRequestDigest: 'Q', firstTarget: { kind: 'exit', name: 'x' } });
        expect(checkpointRecordRefusal(r)).toBe(null);
        expect(r).toMatchObject({ kind: CHECKPOINT_RECORD_KIND, version: CHECKPOINT_RECORD_VERSION, mountKey: 'MK',
            stagingDigest: 'D-REC', firstRequestDigest: 'Q', firstTarget: { kind: 'exit', name: 'x' } });
        expect(r.ap.checked).toEqual(['a', 'b']);
        cp.ctor.level = 9;
        expect(r.cp.ctor.level).toBe(2);
    });

    it.each([
        ['no object', () => null, 'not an object'],
        ['another kind', (r) => ({ ...r, kind: 'x' }), 'kind'],
        ['another version', (r) => ({ ...r, version: 2 }), 'version 2'],
        ['no mount key', (r) => ({ ...r, mountKey: '' }), 'mount key'],
        ['an event not checked', (r) => ({ ...r, ap: { ...r.ap, events: ['E'] } }), 'ap.events'],
        ['no region', (r) => ({ ...r, ap: { ...r.ap, regionId: null } }), 'ap.regionId'],
        ['a checkpoint of another kind', (r) => ({ ...r, cp: { ...r.cp, kind: 'seedling-js-save' } }), 'checkpoint\'s kind'],
        ['a non-integer ctor', (r) => ({ ...r, cp: { ...r.cp, ctor: { level: 2, x: 1.5, y: 0 } } }), 'ctor'],
        ['rngState 0', (r) => ({ ...r, cp: { ...r.cp, rngState: 0 } }), 'rngState'],
    ])('refused by name: %s', (_, edit, why) => {
        expect(checkpointRecordRefusal(edit(recordAt({ level: 2, x: 48, y: 16 })))).toContain(why);
    });

    it('the first-request identity leaves out the wall-clock ticks (perTick, live)', () => {
        const id = solveRequestIdentity({ staging: { a: 1 }, perTick: [[], []], live: { x: 1 }, solverGoal: { kind: 'g' }, name: 'n' });
        expect(Object.keys(id).sort()).toEqual(['budgetWork', 'capabilities', 'equips', 'name', 'scratchPersistence', 'solverGoal',
            'staging', 'upgradeWindowWork']);
    });

    it('itemMismatches names every flag, key and totem the page does not hold yet', () => {
        expect(itemMismatches(cpAt({ level: 2, x: 0, y: 0 }), { hasSword: false, hasShield: false }, { keys: [], totems: [] }))
            .toEqual(['flag hasSword: false ≠ true', 'key 3']);
        expect(itemMismatches(cpAt({ level: 2, x: 0, y: 0 }), { hasSword: true, hasShield: false }, { keys: [3], totems: [] })).toEqual([]);
    });
});

describe('context refusals — decided before anything is written', () => {
    const ok = () => {
        const h = harness();
        h.stop();
        return { record: recordAt(owlsDoorSpawn()), panel: h.panel, runtime: h.runtime, glue: h.glue, checked: new Set() };
    };

    it('nothing to refuse on the happy context', () => {
        expect(resumeContextRefusal(ok())).toBe(null);
    });

    it.each([
        ['another mount', (c) => { c.record.mountKey = 'OTHER'; }, 'another mount'],
        ['the wasm runtime', (c) => { c.panel.transport = 'wasm'; }, 'JS runtime only'],
        ['a walk in flight (the page)', (c) => { c.runtime.playback.state = 'walking'; }, 'walk is in flight'],
        ['a walk in flight (the controllers)', (c) => { c.glue.isBotWalking = () => true; }, 'walk is in flight'],
        ['a tape armed', (c) => { c.runtime.tape.armed = true; }, 'tape is armed'],
        ['another level set', (c) => { c.runtime.mounted.set.set_id = 'T'; }, 'level set S'],
        ['a level the rooms lack', (c) => { c.runtime.roomRecord = () => null; }, 'no level 2'],
        ['the binding parked', (c) => { c.glue.binding.active = false; }, 'parked'],
        ['a swap in flight', (c) => { c.glue.binding.pendingArrival = { level: 5, at: Date.now() }; }, 'swap'],
        ['checks the checkpoint does not hold', (c) => { c.checked = new Set([CHEST, 'Later']); }, 'cannot uncheck'],
    ])('%s', (_, edit, why) => {
        const c = ok();
        edit(c);
        expect(resumeContextRefusal(c)).toContain(why);
    });

    it('a refusal publishes nothing and restores nothing', async () => {
        const h = harness();
        try {
            const r = await resumeSeedlingCheckpoint(h.panel, recordAt(owlsDoorSpawn(), { mountKey: 'OTHER' }),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 500 });
            expect(r).toMatchObject({ ok: false, step: 'refuse' });
            expect(r.reason).toContain('another mount');
            expect(h.order).toEqual([]);
            expect(h.runtime.restoreCheckpoint).not.toHaveBeenCalled();
            expect(h.glue.binding.region).toBe(START);
        } finally { h.stop(); }
    });
});

describe('the glue\'s resumeArrival — the AP region follows the checkpoint\'s arrival, no start hop', () => {
    // a constructor that is NEITHER the door's spawn NOR the start hop's, so the witness tells the three apart
    const CTOR = { level: 2, x: 96, y: 48 };

    it('the move has the warp\'s shape: no door, the resume\'s source, never the start hop', () => {
        const h = harness();
        try {
            const boot = vi.fn(() => ({ ok: true, digest: 'D' }));
            const d = h.glue.resumeArrival({ region: OWLS, arrival: CTOR, arrivedFrom: null, boot, token: 't1' });
            expect(d).toMatchObject({ taken: true, why: null, from: START, region: OWLS });
            expect(h.moves).toEqual([{ sourceRegion: START, targetRegion: OWLS, exitName: null, source: CHECKPOINT_RESUME_SOURCE,
                fromReset: true, updatePath: false }]);
            expect(h.glue.binding.arrivedByStartHop).toBe(false);
        } finally { h.stop(); }
    });

    it('the binding is armed for the CONSTRUCTOR (not the start spawn, not the door\'s), and the restore boots it — no host teleport', () => {
        const h = harness();
        try {
            const boot = vi.fn(() => ({ ok: true, digest: 'D' }));
            h.glue.resumeArrival({ region: OWLS, arrival: CTOR, arrivedFrom: { exit_id: 'stairs_up', source_region: START }, boot, token: 't2' });
            const door = owlsDoorSpawn();
            const start = seedlingStartSpawn({ world: worldFor(START) });
            expect([door.x, door.y]).not.toEqual([CTOR.x, CTOR.y]);
            expect([start.level, start.x, start.y]).not.toEqual([CTOR.level, CTOR.x, CTOR.y]);
            expect(boot).toHaveBeenCalledTimes(1);
            expect(boot.mock.calls[0][0]).toEqual(CTOR);
            expect(h.adapter.teleport).not.toHaveBeenCalled();
            const b = h.glue.binding;
            expect(b.region).toBe(OWLS);
            expect({ level: b.pendingArrival?.level, x: b.pendingArrival?.x, y: b.pendingArrival?.y }).toEqual(CTOR);
            expect(b._arrivalSpawn()).toMatchObject({ ...CTOR, source: 'checkpoint' });
            expect(b.arrivedFrom).toEqual({ exit_id: 'stairs_up', source_region: START });
            expect(h.glue.lastResume).toMatchObject({ token: 't2', region: OWLS, landing: CTOR, booted: { ok: true, digest: 'D' } });
            expect(h.glue.stats.checkpointResumes).toBe(1);
        } finally { h.stop(); }
    });

    it('the boot\'s level report is its own echo: swallowed, no crossing, no warning', () => {
        const h = harness();
        try {
            h.glue.resumeArrival({ region: OWLS, arrival: CTOR, boot: () => ({ ok: true }), token: 't3' });
            h.report('level', 2);
            expect(h.moves).toHaveLength(1);
            expect(h.glue.stats.warnings).toBe(0);
            expect(h.glue.binding.pendingArrival).toBe(null);
            expect(h.glue.binding.lastLevel).toBe(2);
        } finally { h.stop(); }
    });

    it('any later ordinary load clears the override: the door\'s spawn answers again', () => {
        const h = harness();
        try {
            h.glue.resumeArrival({ region: OWLS, arrival: CTOR, boot: () => ({ ok: true }), token: 't4' });
            h.report('level', 2);
            h.dispatcher.publish('user:regionMove', { sourceRegion: OWLS, targetRegion: START, exitName: `${OWLS} -> ${START}` });
            expect(h.glue.binding.arrivalOverride).toBe(null);
            expect(h.glue.binding._arrivalSpawn().source).not.toBe('checkpoint');
        } finally { h.stop(); }
    });

    it('a logical move into the SAME region still pending does not swallow the resume\'s load (it boots)', () => {
        const h = harness();
        try {
            h.glue.binding.pendingLogical = [{ region: OWLS, at: Date.now() }];
            const boot = vi.fn(() => ({ ok: true, digest: 'D' }));
            h.glue.resumeArrival({ region: OWLS, arrival: CTOR, boot, token: 't6' });
            expect(boot).toHaveBeenCalledTimes(1);
            expect(h.glue.lastResume.booted.ok).toBe(true);
            expect(h.glue.binding._arrivalSpawn().source).toBe('checkpoint');
        } finally { h.stop(); }
    });

    it('a logical move into ANOTHER region still pending is still swallowed (no teleport) and ends the resume by name', () => {
        const h = harness();
        try {
            const X = 'dungeon1_room1__r0c4';
            h.glue.binding.pendingLogical = [{ region: X, at: Date.now() }];
            const boot = vi.fn(() => ({ ok: true }));
            // the resume's move is published, but the logical move's load arrives FIRST (the resume's never comes)
            const realPublish = h.dispatcher.publish;
            h.dispatcher.publish = () => {};
            h.glue.resumeArrival({ region: OWLS, arrival: CTOR, boot, token: 't7' });
            h.dispatcher.publish = realPublish;
            h.dispatcher.publish('user:regionMove', { sourceRegion: START, targetRegion: X, exitName: null });
            expect(boot).not.toHaveBeenCalled();
            expect(h.adapter.teleport).not.toHaveBeenCalled();
            expect(h.glue.binding.region).toBe(X);
            expect(h.glue.lastResume.booted.reason).toContain(`not "${OWLS}"`);
        } finally { h.stop(); }
    });

    it('a load of ANOTHER region ends the pending resume, named, and boots nothing', () => {
        const h = harness();
        try {
            const boot = vi.fn(() => ({ ok: true }));
            h.glue._resume = { region: OWLS, arrival: CTOR, boot, token: 't5' };
            h.dispatcher.publish('user:regionMove', { sourceRegion: START, targetRegion: 'dungeon1_room1__r0c4', exitName: null });
            expect(boot).not.toHaveBeenCalled();
            expect(h.glue.lastResume.booted.reason).toContain('not "owls_nest_entrance"');
            expect(h.glue._resume).toBe(null);
        } finally { h.stop(); }
    });

    it.each([
        ['loop mode', { loop: true }, (g) => g, 'loop mode'],
        ['the binding parked', {}, (g) => { g.binding.active = false; }, 'parked'],
        ['a region not ours', {}, (g) => g, 'not a Seedling region'],
    ])('declined by name: %s (nothing published)', (name, opts, edit, why) => {
        const h = harness(opts);
        try {
            edit(h.glue);
            const d = h.glue.resumeArrival({ region: name === 'a region not ours' ? 'Menu' : OWLS, arrival: CTOR,
                boot: () => ({ ok: true }), token: 'x' });
            expect(d.taken).toBe(false);
            expect(d.why).toContain(why);
            expect(h.moves).toEqual([]);
        } finally { h.stop(); }
    });
});

describe('resumeSeedlingCheckpoint — the order', () => {
    it('refuse → ap → items → arrival → events → report; the restore only after the page holds the items', async () => {
        const h = harness({ deliverAfter: 3 });
        try {
            const record = recordAt(owlsDoorSpawn());
            const r = await resumeSeedlingCheckpoint(h.panel, record, { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            expect(r).toMatchObject({ ok: true, digest: 'D-REC', stagingMatches: true });
            expect(r.steps).toEqual(RESUME_STEPS);
            expect(h.order).toEqual([`check:${CHEST}`, 'items', `move:${OWLS}`, 'restore']);
            expect(h.runtime.restoreCheckpoint).toHaveBeenCalledWith(record.cp);
            expect(h.glue.binding.region).toBe(OWLS);
            expect(h.region()).toBe(OWLS);
        } finally { h.stop(); }
    });

    it('⛓ seedling-checkpoint-order-compare — slots cleared out of sorted order, resumed from the sorted list: the staging matches', async () => {
        const stagingOf = (pairs) => ({ boot: { level: 2 }, persistence: pairs.map(([level, tag]) => ({ level, tag })) });
        const record = recordAt(owlsDoorSpawn(), { stagingDigest: stagingDigest(stagingOf([[12, 3], [0, 4], [0, 1]])) });
        const resumeInto = async (restored) => {
            const h = harness({ deliverAfter: 1 });
            try {
                h.runtime.restoreCheckpoint = vi.fn(() => ({ ok: true, digest: stagingDigest(stagingOf(restored)) }));
                return await resumeSeedlingCheckpoint(h.panel, record, { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            } finally { h.stop(); }
        };
        expect(await resumeInto([[0, 1], [0, 4], [12, 3]])).toMatchObject({ ok: true, stagingMatches: true });
        expect(await resumeInto([[0, 1], [12, 3]])).toMatchObject({ ok: true, stagingMatches: false });
    });

    it('items that never reach the page: refused at "items", the game NOT moved', async () => {
        const h = harness({ deliverAfter: 1e9 });
        try {
            const r = await resumeSeedlingCheckpoint(h.panel, recordAt(owlsDoorSpawn()),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 300 });
            expect(r).toMatchObject({ ok: false, step: 'items' });
            expect(r.reason).toContain('flag hasSword');
            expect(h.runtime.restoreCheckpoint).not.toHaveBeenCalled();
            expect(h.moves).toEqual([]);
        } finally { h.stop(); }
    });

    it('a staging digest that differs from the recorded one is reported (information, not a refusal)', async () => {
        const h = harness({ deliverAfter: 1 });
        try {
            h.runtime.restoreCheckpoint = vi.fn(() => ({ ok: true, digest: 'D-OTHER' }));
            const r = await resumeSeedlingCheckpoint(h.panel, recordAt(owlsDoorSpawn()),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            expect(r).toMatchObject({ ok: true, digest: 'D-OTHER', stagingMatches: false });
        } finally { h.stop(); }
    });
});

/**
 * ⚖ the maintainer 2026-12-07 ("Retry until settled"): the record's `checked` is SORTED, so a deep checkpoint's order is not an
 * accessible one. The L69 witness (hammer-l69-s2): four chests sorted before the checks that open them, rejected
 * `not_accessible`, and the single settle refused at 'ap'. The resume re-sends the still-missing names in passes.
 */
describe('resumeSeedlingCheckpoint — a deep record (sorted order is not an accessible order)', () => {
    // GATE (an event) opens KEY, KEY opens the chest; the names sort the chest FIRST and its chain after it.
    const KEY = 'Z1 - Key';
    const GATE = 'Z2 - Gate';
    const gated = (name, checked) => (name === CHEST ? checked.has(KEY) : name === KEY ? checked.has(GATE) : true);
    const deepRecord = () => recordAt(owlsDoorSpawn(), { ap: { checked: [GATE, KEY, CHEST], events: [GATE], regionId: OWLS,
        arrivedFrom: { exit_id: 'stairs_up', source_region: START } } });
    const wireEvents = (h, accept) => {
        h.glue.collectEvent = vi.fn(async (n) => {
            h.order.push(`event:${n}`);
            if (accept(n, h.checked)) h.checked.add(n);
        });
    };

    it('the record sorts the chest before what gates it (the shape the rows below need)', () => {
        expect(deepRecord().ap.checked).toEqual([CHEST, KEY, GATE]);
    });

    it('settles in passes: refuse → ap → items → arrival → events → report', async () => {
        const h = harness({ deliverAfter: 1, accept: gated });
        try {
            wireEvents(h, gated);
            const r = await resumeSeedlingCheckpoint(h.panel, deepRecord(),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            expect(r).toMatchObject({ ok: true, digest: 'D-REC' });
            expect(r.steps).toEqual(RESUME_STEPS);
            expect([...h.checked].sort()).toEqual([CHEST, KEY, GATE]);
            // pass 1 sends all three in sorted order (only the gate lands), pass 2 the two still missing (the key),
            // pass 3 the chest alone
            expect(h.order.slice(0, 6)).toEqual([`check:${CHEST}`, `check:${KEY}`, `event:${GATE}`, `check:${CHEST}`, `check:${KEY}`,
                `check:${CHEST}`]);
            expect(h.sm.pingWorker).toHaveBeenCalledWith('checkpoint-resume', 5000);
            expect(h.runtime.restoreCheckpoint).toHaveBeenCalledTimes(1);
        } finally { h.stop(); }
    });

    it('never re-publishes a name that already landed', async () => {
        const h = harness({ deliverAfter: 1, accept: gated });
        try {
            wireEvents(h, gated);
            h.checked.add(GATE); // landed before the resume (part of the record, so no "cannot uncheck")
            const r = await resumeSeedlingCheckpoint(h.panel, deepRecord(),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            expect(r.ok).toBe(true);
            const sent = h.order.filter((o) => o.startsWith('check:') || o.startsWith('event:'));
            expect(sent).toEqual([`check:${CHEST}`, `check:${KEY}`, `check:${CHEST}`]);
            expect(sent).not.toContain(`event:${GATE}`);
        } finally { h.stop(); }
    });

    it('a check that never becomes accessible: refused at "ap" by name, in bounded passes, the game NOT moved', async () => {
        const NEVER = 'Z9 - Never';
        const accept = (n, c) => n !== NEVER && gated(n, c);
        const h = harness({ deliverAfter: 1, accept });
        try {
            wireEvents(h, accept);
            const record = recordAt(owlsDoorSpawn(), { ap: { checked: [GATE, KEY, CHEST, NEVER], events: [GATE], regionId: OWLS,
                arrivedFrom: null } });
            const settleMs = 200;
            const t0 = Date.now();
            const r = await resumeSeedlingCheckpoint(h.panel, record, { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs });
            const took = Date.now() - t0;
            expect(r).toMatchObject({ ok: false, step: 'ap', steps: ['refuse'] });
            expect(r.reason).toBe(`the AP state did not settle: ${NEVER} still unchecked (the checks that did land stay; the game was not moved)`);
            expect([...h.checked].sort()).toEqual([CHEST, KEY, GATE]);
            // passes: 3 that land one name each, then 1 that lands none (the fixed point) — never past checks + 1
            expect(h.order.filter((o) => o === `check:${NEVER}`)).toHaveLength(4);
            expect(h.sm.pingWorker).toHaveBeenCalledTimes(4);
            // only the fixed-point pass waits out settleMs
            expect(took).toBeLessThan(settleMs * 2 + 500);
            expect(h.runtime.restoreCheckpoint).not.toHaveBeenCalled();
            expect(h.moves).toEqual([]);
        } finally { h.stop(); }
    });

    it('a 1-check record takes one pass, exactly as before (one publish, one ping)', async () => {
        const h = harness({ deliverAfter: 1 });
        try {
            const r = await resumeSeedlingCheckpoint(h.panel, recordAt(owlsDoorSpawn()),
                { glue: h.glue, runtime: h.runtime, stateManager: h.sm, settleMs: 3000 });
            expect(r.steps).toEqual(RESUME_STEPS);
            expect(h.order.filter((o) => o.startsWith('check:'))).toEqual([`check:${CHEST}`]);
            expect(h.sm.pingWorker.mock.calls.filter((c) => c[0] === 'checkpoint-resume')).toHaveLength(1);
        } finally { h.stop(); }
    });
});

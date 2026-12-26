// The glue that turns SeedlingRegionBinding's effects into real adapter calls
// and dispatcher events (region-atlas Phase 4). The state machine's own rules
// are pinned in seedlingRegionBinding.test.js; these cover the wiring — that a
// teleport reaches the adapter's invocation queue, that a crossing is published
// in the dispatcher dialect the substrate bridges use, and that the two feed
// each other WITHOUT looping.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ACTIVE_SUBSTRATE_EVENT, AP_ITEM_FOUND_EVENT, SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { seedlingStartSpawn } from './seedlingRegionBinding.js';
import {
    substrateRegistryEntry as seedlingEntry,
    FLASH_SEEDLING_LOAD_REGION_EVENT,
    FLASH_SEEDLING_SUBSTRATE_ID,
} from './flashSeedlingLibrary.js';
import {
    substrateRegistryEntry as seedlingGenEntry,
    FLASH_SEEDLING_GEN_SUBSTRATE_ID,
} from './flashSeedlingGenLibrary.js';

const PRESET = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../presets/seedling_atlas/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
const worldFor = (id) => seedlingEntry.deserializeWorld(PRESET.preset_sidecars['1'][id].playable_payload);

/** Minimal stand-ins for the two hosts the glue talks to. */
function makeHarness() {
    const subs = new Map();
    const busPublished = [];
    const eventBus = {
        subscribe: (name, fn) => {
            subs.set(name, fn);
            return () => subs.delete(name);
        },
        unsubscribe: (name) => subs.delete(name),
        publish: (name, data) => busPublished.push({ name, data }),
    };
    const published = [];
    const dispatcher = { publish: (name, data, opts) => published.push({ name, data, opts }) };
    // A stand-in for FlashBridgeAdapter's teleport surface: the real one pushes
    // onto invokeQueue, which the push loop drains into the game.
    const adapter = { teleport: vi.fn(() => true), onStateReport: null };
    const panelLines = [];
    const keyReleases = [];
    const glue = new SeedlingRegionGlue({
        eventBus,
        getDispatcher: () => dispatcher,
        loadRegionEvent: FLASH_SEEDLING_LOAD_REGION_EVENT,
        getPanel: () => ({
            _panelLog: (m, cls) => panelLines.push({ m, cls }),
            releaseHeldKeys: (why) => keyReleases.push(why),
        }),
    });
    glue.start();
    return {
        glue,
        adapter,
        published,
        busPublished,
        panelLines,
        keyReleases,
        emitLoad: (payload) => subs.get(FLASH_SEEDLING_LOAD_REGION_EVENT)(payload),
        subscribed: () => subs.has(FLASH_SEEDLING_LOAD_REGION_EVENT),
        // ⛓ procgenPlayer's own payload shape (`buildActiveSubstratePayload`).
        emitActive: (substrate, regionId) => subs.get(ACTIVE_SUBSTRATE_EVENT)(
            substrate === null ? null
                : { substrate, componentType: 'flashPanel', label: substrate, regionId },
        ),
        activeSubscribed: () => subs.has(ACTIVE_SUBSTRATE_EVENT),
    };
}

let h;
beforeEach(() => {
    h = makeHarness();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const loadRegion = (id, arrivedFrom = null) =>
    h.emitLoad({ region_id: id, world: worldFor(id), arrivedFrom });

describe('wiring', () => {
    it('subscribes the substrate load event on start and drops it on stop', () => {
        expect(h.subscribed()).toBe(true);
        h.glue.stop();
        expect(h.subscribed()).toBe(false);
    });

    /**
     * ⛔ EDITOR INTEGRATION W6 (H2). MEASURED at W5: `flashPanel/` held ZERO
     * occurrences of this event. Both subscriptions go up together and come
     * down together — a glue that heard only `loadRegion` is exactly the
     * pre-W6 state, and it is the shape that reads as wired while the game
     * keeps publishing crossings out of a region that is no longer current.
     */
    it('ALSO subscribes procgen:activeSubstrateChanged, and drops it on stop', () => {
        expect(h.activeSubscribed()).toBe(true);
        h.glue.stop();
        expect(h.activeSubscribed()).toBe(false);
    });

    /**
     * ⛓ SEEDLING GENERATED G1 — BOTH entries that play in this panel are ours:
     * `flash_seedling` (a real room) and `flash_seedling_gen` (a generated one)
     * share the load event, so one glue serves both. Taken from the two
     * registry entries' own constants, never literals.
     */
    it('takes its substrate ids from the two registry entries, not literals', () => {
        expect([...h.glue.substrateIds].sort()).toEqual([FLASH_SEEDLING_GEN_SUBSTRATE_ID, FLASH_SEEDLING_SUBSTRATE_ID].sort());
        expect(seedlingEntry.id).toBe(FLASH_SEEDLING_SUBSTRATE_ID);
        expect(seedlingGenEntry.id).toBe(FLASH_SEEDLING_GEN_SUBSTRATE_ID);
        expect(seedlingGenEntry.loadRegionEvent).toBe(seedlingEntry.loadRegionEvent);
        // a caller that names ONE id gets exactly that one
        const one = new SeedlingRegionGlue({ loadRegionEvent: 'x', substrateId: FLASH_SEEDLING_SUBSTRATE_ID });
        expect([...one.substrateIds]).toEqual([FLASH_SEEDLING_SUBSTRATE_ID]);
    });

    it('a generated-room region RESUMES the glue exactly as a real room does', () => {
        h.emitActive('maze', 'mz.a');
        expect(h.glue.binding.active).toBe(false);
        h.emitActive(FLASH_SEEDLING_GEN_SUBSTRATE_ID, 'region_0_0');
        expect(h.glue.binding.active).toBe(true);
        h.emitActive('maze', 'mz.a');
        expect(h.glue.binding.active).toBe(false);
    });

    it('installs its report hook on the adapter and removes it on detach', () => {
        h.glue.attachAdapter(h.adapter);
        expect(typeof h.adapter.onStateReport).toBe('function');
        h.glue.detachAdapter();
        expect(h.adapter.onStateReport).toBeNull();
    });
});

describe('arrival', () => {
    it('teleports through the adapter once the game starts reporting', () => {
        h.glue.attachAdapter(h.adapter);
        loadRegion('starting_house', { exit_id: 'door' });
        expect(h.adapter.teleport).not.toHaveBeenCalled(); // no baseline yet
        h.adapter.onStateReport('level', 0);               // the game boots
        expect(h.adapter.teleport).toHaveBeenCalledWith({ level: 86, x: 48, y: 64 });
        expect(h.glue.stats.teleports).toBe(1);
    });

    it('warns loudly instead of throwing when no adapter is attached', () => {
        // Force a teleport effect with no adapter: the binding is past baseline
        // only via a report, so drive the effect directly.
        h.glue.apply([{ type: 'teleport', level: 1, x: 2, y: 3, region: 'r' }]);
        expect(h.glue.stats.teleports).toBe(0);
        expect(h.glue.stats.warnings).toBe(1);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('no flash adapter'));
        expect(h.panelLines.at(-1).cls).toBe('error');
    });
});

describe('crossing', () => {
    const boot = () => {
        h.glue.attachAdapter(h.adapter);
        loadRegion('overworld_start__r8c0', null);
        h.adapter.onStateReport('level', 0);   // baseline
        h.adapter.onStateReport('level', 0);   // the arrival teleport, same level
        h.adapter.teleport.mockClear();
    };

    it('publishes user:regionMove with initialTarget bottom', () => {
        boot();
        h.adapter.onStateReport('level', 2);
        expect(h.published).toEqual([{
            name: 'user:regionMove',
            data: {
                sourceRegion: 'overworld_start__r8c0',
                targetRegion: 'owls_nest_entrance',
                exitName: 'overworld_start__r8c0 -> owls_nest_entrance',
                source: 'seedlingRegionGlue',
            },
            opts: { initialTarget: 'bottom' },
        }]);
        expect(h.glue.stats.regionMoves).toBe(1);
    });

    it('does NOT publish a second move for its own arrival teleport (the echo)', () => {
        boot();
        h.adapter.onStateReport('level', 2);          // the player walks
        expect(h.glue.stats.regionMoves).toBe(1);     // positive count FIRST
        // procgen answers by loading the target region; the glue teleports...
        loadRegion('owls_nest_entrance', { exit_id: 'stairs_up' });
        expect(h.adapter.teleport).toHaveBeenCalledWith({ level: 2, x: 48, y: 16 });
        // ...and the level report that teleport causes must be swallowed.
        h.adapter.onStateReport('level', 2);
        expect(h.glue.stats.regionMoves).toBe(1);
        expect(h.published).toHaveLength(1);
    });

    it('warns and publishes nothing for a level the atlas does not cover', () => {
        boot();
        h.adapter.onStateReport('level', 42);
        expect(h.published).toEqual([]);
        expect(h.glue.stats.warnings).toBe(1);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('no marked exit to'));
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE PARK — another substrate owns the region (W6, H2)
 * ══════════════════════════════════════════════════════════════════════ */

describe('the park', () => {
    /**
     * ⛓ T2b F3 — the park releases the keys the GAME still holds (a door fired
     * mid-hold), once per park, never on a resume or a repeated park.
     */
    it('a park asks the panel to release the game\'s held keys — once, and not on a resume', () => {
        h.emitActive('maze', 'mz.a');
        h.emitActive('maze', 'mz.b');   // still parked: not a second park
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'r');
        expect(h.keyReleases).toEqual(['the flash substrate parked']);
        h.emitActive(null, null);        // null parks too
        expect(h.keyReleases).toEqual(['the flash substrate parked', 'the flash substrate parked']);
    });

    const boot = () => {
        h.glue.attachAdapter(h.adapter);
        loadRegion('overworld_start__r8c0', null);
        h.adapter.onStateReport('level', 0);   // baseline
        h.adapter.onStateReport('level', 0);   // the arrival teleport, same level
        h.adapter.teleport.mockClear();
    };

    /**
     * ⛔⛔ **THE DEFECT, AS A ROW.** Pre-W6 this published a `user:regionMove`
     * out of `overworld_start__r8c0` — a region the player had already left,
     * because a MAZE region never publishes `flashSeedling:loadRegion` and so
     * never rewrote `this.region`.
     */
    it('a level report while ANOTHER substrate is active moves nothing and warns nothing', () => {
        boot();
        h.emitActive('maze', 'mz.mz_cross');
        expect(h.glue.stats.parks).toBe(1);
        h.adapter.onStateReport('level', 2);    // a real, mapped crossing target
        h.adapter.onStateReport('level', 42);   // and an unmapped one
        expect(h.published).toEqual([]);
        expect(h.glue.stats.regionMoves).toBe(0);
        expect(h.glue.stats.warnings).toBe(0);
        // ⛔ NOT VACUOUS — the SAME report moves the region when unparked.
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'overworld_start__r8c0');
        h.adapter.onStateReport('level', 2);
        expect(h.glue.stats.regionMoves).toBe(1);
    });

    /**
     * ⛓ THE RETURN LEG, IN THE ORDER THE HOST REALLY SENDS IT: procgenPlayer
     * publishes the target's `loadRegion` and THEN `activeSubstrateChanged`
     * (`publishLoadRegion`), so the arrival lands one event early and is queued.
     */
    it('queues an arrival that lands while parked, and releases it on resume — ONCE', () => {
        boot();   // ⚠ boot() itself teleports once (its own arrival)
        const before = h.glue.stats.teleports;
        h.emitActive('maze', 'mz.mz_cross');
        loadRegion('owls_nest_entrance', { exit_id: 'stairs_up' });
        expect(h.adapter.teleport).not.toHaveBeenCalled();   // parked: held
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'owls_nest_entrance');
        expect(h.adapter.teleport).toHaveBeenCalledWith({ level: 2, x: 48, y: 16 });
        expect(h.glue.stats.teleports).toBe(before + 1);
        expect(h.glue.stats.resumes).toBe(1);
        // ⛔ RELEASED ONCE. A repeat of the same broadcast is not a transition,
        // and even a park/resume round trip has nothing left queued.
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'owls_nest_entrance');
        h.emitActive('maze', 'mz.mz_cross');
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'owls_nest_entrance');
        expect(h.glue.stats.teleports).toBe(before + 1);
    });

    it('a NULL broadcast parks too — nothing owning the player is not us owning it', () => {
        boot();
        h.emitActive(null);
        expect(h.glue.stats.parks).toBe(1);
        h.adapter.onStateReport('level', 2);
        expect(h.published).toEqual([]);
    });

    it('another flash-FAMILY substrate in the same panel still parks us', () => {
        // ⛓ the discriminating case for "compare the substrate, not the
        //   componentType": bounce renders in a flash panel too.
        boot();
        h.emitActive('bounce', 'bn.tower');
        expect(h.glue.stats.parks).toBe(1);
        h.adapter.onStateReport('level', 2);
        expect(h.published).toEqual([]);
    });

    it('a preset that never broadcasts behaves exactly as it did — active by default', () => {
        boot();
        h.adapter.onStateReport('level', 2);
        expect(h.glue.stats.regionMoves).toBe(1);
        expect(h.glue.stats.parks).toBe(0);
        expect(h.glue.stats.resumes).toBe(0);
    });

    it('re-broadcasting OUR OWN substrate is not a transition and counts nothing', () => {
        boot();
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'overworld_start__r8c0');
        h.emitActive(FLASH_SEEDLING_SUBSTRATE_ID, 'overworld_start__r8c0');
        expect(h.glue.stats.resumes).toBe(0);
        expect(h.glue.stats.parks).toBe(0);
    });
});


/**
 * ⛓⛓ **H6's WIRING** (EDITOR INTEGRATION M1). The check binding's own rules are
 * pinned in `seedlingCheckBinding.test.js`; these cover what the glue does with
 * them — that BOTH bindings see every report through the adapter's ONE hook,
 * that a check reaches the dispatcher in the same dialect the adapter's own
 * location path uses, that the readout is published, and that the adapter is
 * told which locations to stand down on.
 */
describe('H6 — the check binding, wired', () => {
    /** A stand-in that reports whatever it is asked to, in report order. */
    const checkStub = (effects = []) => ({
        seen: [],
        restarts: 0,
        owned: new Set(['Level 019 - Boss Key', 'Level 030 - Torch']),
        onStateReport(property, value) {
            this.seen.push([property, value]);
            return property === 'pendingCheck' ? effects : [];
        },
        hostOwnedLocations() { return this.owned; },
        onGameRestart() { this.restarts += 1; },
    });

    it('BOTH bindings see every report — the adapter has ONE hook, so the glue fans out', () => {
        const h = makeHarness();
        const check = checkStub();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(check);
        h.adapter.onStateReport('level', 3);
        h.adapter.onStateReport('pendingCheck', '1|19|4|0');
        expect(check.seen).toEqual([['level', 3], ['pendingCheck', '1|19|4|0']]);
    });

    /**
     * ⛔ THE MUTANT THIS ROW IS FOR: a second consumer that ASSIGNED
     * `adapter.onStateReport` instead of being fanned out would silently
     * replace the region binding, and every crossing would stop working while
     * every check kept working.
     */
    it('and the region binding still works with a check binding attached', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(checkStub());
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null });
        h.adapter.onStateReport('level', 86);   // baseline releases the queued arrival
        expect(h.adapter.teleport).toHaveBeenCalled();
    });

    it('a locationCheck reaches the dispatcher in the adapter\'s own dialect', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(checkStub([
            { type: 'locationCheck', location: 'Level 019 - Boss Key', ledgerId: 'bosskey0@L19' },
        ]));
        h.adapter.onStateReport('pendingCheck', '1|19|4|0');
        const check = h.published.find((p) => p.name === 'user:locationCheck');
        expect(check).toBeTruthy();
        expect(check.data).toMatchObject({ locationName: 'Level 019 - Boss Key', originator: 'FlashPanel' });
        expect(check.opts).toEqual({ initialTarget: 'bottom' });
        expect(h.glue.stats.locationChecks).toBe(1);
    });

    it('"found X for Player Y" reaches the panel AND the event bus', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(checkStub([
            { type: 'apItemFound', location: 'Level 019 - Boss Key', item: 'Hookshot',
                player: 3, forSelf: false },
        ]));
        h.adapter.onStateReport('pendingCheck', '1|19|4|0');
        const line = h.panelLines.at(-1).m;
        expect(line).toContain('Hookshot');
        expect(line).toContain('Player 3');
        const evt = h.busPublished.find((e) => e.name === AP_ITEM_FOUND_EVENT);
        expect(evt.data).toMatchObject({ item: 'Hookshot', player: 3, forSelf: false });
        expect(h.glue.stats.itemsFound).toBe(1);
    });

    it('an item for THIS slot says "you", not "Player <n>"', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(checkStub([
            { type: 'apItemFound', location: 'Level 030 - Torch', item: 'Light',
                player: 1, forSelf: true },
        ]));
        h.adapter.onStateReport('pendingCheck', '1|30|7|0');
        expect(h.panelLines.at(-1).m).toContain('found Light for you');
    });

    it('hands the adapter the locations it must stand down on — and CLEARS them when unset', () => {
        const h = makeHarness();
        const adapter = { ...h.adapter, setHostOwnedLocations: vi.fn() };
        const check = checkStub();
        h.glue.attachAdapter(adapter);
        h.glue.setCheckBinding(check);
        expect(adapter.setHostOwnedLocations).toHaveBeenLastCalledWith(check.owned);
        h.glue.setCheckBinding(null);
        expect(adapter.setHostOwnedLocations).toHaveBeenLastCalledWith(new Set());
    });

    it('a glue with NO check binding drives the adapter exactly as it always has', () => {
        const h = makeHarness();
        const adapter = { ...h.adapter, setHostOwnedLocations: vi.fn() };
        h.glue.attachAdapter(adapter);
        expect(adapter.setHostOwnedLocations).toHaveBeenCalledWith(new Set());
        h.adapter.onStateReport?.('pendingCheck', '1|19|4|0');
        expect(h.published.filter((p) => p.name === 'user:locationCheck')).toHaveLength(0);
        expect(h.glue.stats.locationChecks).toBe(0);
    });

    it('an adapter with no setHostOwnedLocations is not a crash — older adapters exist', () => {
        const h = makeHarness();
        expect(() => h.glue.setCheckBinding(checkStub())).not.toThrow();
        expect(() => h.glue.attachAdapter(h.adapter)).not.toThrow();
    });

    /**
     * ⛔ A FRESH ADAPTER IS A FRESH PAGE: nothing is mounted in it, so the check binding the OLD page's AP load
     * set is dropped (and stood down), not restarted — this page's own AP load binds again
     * (`flashPanelUI`: `_attachRegionGlue` → bridge ready → `_startSeedlingRandomizer`).
     */
    it('a fresh adapter DROPS the previous page\'s check binding and stands the adapter down on nothing', () => {
        const h = makeHarness();
        const check = checkStub();
        h.glue.attachAdapter(h.adapter);
        h.glue.setCheckBinding(check);
        const next = { teleport: vi.fn(), onStateReport: null, setHostOwnedLocations: vi.fn() };
        h.glue.attachAdapter(next);
        expect(h.glue.checkBinding).toBeNull();
        expect(next.setHostOwnedLocations).toHaveBeenLastCalledWith(new Set());
        next.onStateReport('pendingCheck', '1|19|4|0');
        expect(check.seen).toEqual([]);
    });
});

/**
 * ⛔⛔ WHAT A PAGE WAS DELIVERED DIES WITH THE PAGE (main CI, `test-substrates --batch=fast`: the two JS atlas rows red
 * in the batch, green alone). The generated preset's randomized load set the glue's delivery, check binding and
 * start set; the atlas preset loaded next delivers nothing (its arm only binds), so all three survived into it, and
 * the start set's `start` — level 0 at the generated room's first door, (128, 32) — placed the atlas start hop's
 * arrival instead of the starting house.
 */
describe('a preset switch: the new page starts from what IT was delivered', () => {
    const GENERATED_START = { level: 0, x: 128, y: 32 };

    it('the previous page\'s delivered start does NOT place the next page\'s start-hop arrival', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setStartSet({ start: GENERATED_START });      // the generated preset's randomized load
        h.glue.setDelivery({ gateLoadRegion: () => ({ proceed: true, sent: false }) });
        const next = { teleport: vi.fn(() => true), onStateReport: null };
        h.glue.attachAdapter(next);                            // the atlas preset's fresh page
        expect(h.glue.binding.startSet).toBeNull();
        expect(h.glue.delivery).toBeNull();
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null, startHop: true });
        next.onStateReport('level', 0);                        // the page's first frame releases the arrival
        const want = seedlingStartSpawn({ world: worldFor('starting_house') });
        expect(want.level).toBe(86);
        expect(next.teleport).toHaveBeenCalledTimes(1);
        expect(next.teleport).toHaveBeenCalledWith({ level: want.level, x: want.x, y: want.y });
    });

    it('…while on ONE page, the delivered start still answers a Restart\'s start hop', () => {
        const h = makeHarness();
        h.glue.attachAdapter(h.adapter);
        h.glue.setStartSet({ start: GENERATED_START });
        h.adapter.onStateReport('level', 0);
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null, startHop: true, restart: true });
        expect(h.adapter.teleport).toHaveBeenLastCalledWith(GENERATED_START);
    });
});

describe('⛓ W7 — swapState(): the glue query the wasm engine asks before it HOLDS an arrival', () => {
    /** The adapter's own shape: a teleport is an invocation on `invokeQueue`, drained by the push loop. */
    const queueingAdapter = () => {
        const a = { invokeQueue: [], onStateReport: null, invocationPushes: 0, lastInvocationPush: null };
        a.teleport = vi.fn((p) => { a.invokeQueue.push({ invocation: 'new_instance', className: 'Game', args: [p.level, p.x, p.y] }); return true; });
        a.push = (begin) => { a.invokeQueue = []; a.invocationPushes += 1; a.lastInvocationPush = { seq: a.invocationPushes, begin }; };
        return a;
    };
    it('quiet: no marks, nothing queued, nothing pushed', () => {
        const a = queueingAdapter();
        h.glue.attachAdapter(a);
        expect(h.glue.swapState()).toEqual({ marks: [], queued: 0, pushedOn: null, pushes: 0, toLevel: null });
    });
    it('an arrival teleport: QUEUED (and its cross-level echo MARK) until pushed; then the push STAMP names the begin record it went under', () => {
        const a = queueingAdapter();
        h.glue.attachAdapter(a);
        loadRegion('starting_house', { exit_id: 'door' });
        a.onStateReport('level', 0); // baseline → the arrival teleport into 86
        expect(h.glue.swapState()).toMatchObject({ marks: ['arrival teleport to level 86'], queued: 1, pushedOn: null });
        const B = { 'begin.level': 0, 'save.time': 10 };
        a.push(B);
        expect(h.glue.swapState()).toMatchObject({ queued: 0, pushedOn: B, pushes: 1 });
        a.onStateReport('level', 86); // the echo lands: the mark clears
        expect(h.glue.swapState().marks).toEqual([]);
    });
    it('⛓ RESTART ARRIVAL — `toLevel`: the queued teleport\'s level, else the last pushed one\'s; an adapter that cannot tell → null', () => {
        const a = queueingAdapter();
        a.queuedSwapLevel = () => a.invokeQueue.at(-1)?.args[0] ?? null;
        h.glue.attachAdapter(a);
        a.lastInvocationPush = { seq: 1, begin: null, level: 5 };
        expect(h.glue.swapState().toLevel).toBe(5);
        a.teleport({ level: 0, x: 1, y: 1 });
        expect(h.glue.swapState()).toMatchObject({ queued: 1, toLevel: 0 });
        a.queuedSwapLevel = undefined;
        expect(h.glue.swapState().toLevel).toBeNull();
    });
    it('a PARKED substrate is a mark (its game is not the AP region\'s)', () => {
        h.glue.attachAdapter(queueingAdapter());
        h.emitActive('maze', 'region_2_3');
        expect(h.glue.swapState().marks).toEqual(['parked']);
    });
    it('no adapter: an empty queue, never a throw', () => {
        expect(h.glue.swapState()).toEqual({ marks: [], queued: 0, pushedOn: null, pushes: 0, toLevel: null });
    });
    it('⛓ WALK IDENTITY — a Restart\'s start-hop load (startHop + restart) pushes its teleport in the load\'s own turn; any other load does not', () => {
        const pushNow = vi.fn(() => true);
        h.glue.attachAdapter({ ...queueingAdapter(), pushNow });
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null, startHop: true });
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null });
        expect(pushNow).not.toHaveBeenCalled();
        h.emitLoad({ region_id: 'starting_house', world: worldFor('starting_house'), arrivedFrom: null, startHop: true, restart: true });
        expect(pushNow).toHaveBeenCalledTimes(1);
        expect(h.glue.stats.restartPushes).toEqual([{ at: 'start-hop' }]);
    });
    it('⛓ ARRIVAL JITTER — pushQueuedTeleports() asks the adapter to push NOW (its answer); no adapter → false', () => {
        expect(h.glue.pushQueuedTeleports()).toBe(false);
        const pushNow = vi.fn(() => true);
        h.glue.attachAdapter({ ...queueingAdapter(), pushNow });
        expect(h.glue.pushQueuedTeleports()).toBe(true);
        expect(pushNow).toHaveBeenCalledTimes(1);
    });
});

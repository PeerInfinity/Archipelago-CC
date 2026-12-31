/**
 * Targeted tests for LoopBlockBuilder additions. Full integration of
 * buildHeader pulls in loopState + discoveryStateSingleton + DOM, so
 * these tests focus on the substrate-label lookup helper introduced
 * for the substrate-aware region-block work, and on the loopSupport
 * capability lookups that gate the per-region loop-mode affordances.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { LoopBlockBuilder } from './loopBlockBuilder.js';
import { LoopUI } from './loopUI.js';
import { getActionDescription } from '../shared/queueAnalysis.js';
import loopState from './loopStateSingleton.js';
import { NO_LEVELS } from './levelBlocks.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { stateManagerProxySingleton } from '../stateManager/index.js';
import { formatAnnotations } from './blockAnnotations.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

describe('LoopBlockBuilder._getSubstrateLabel', () => {
    let builder;
    let registeredGetRegionInfo;

    beforeEach(() => {
        builder = new LoopBlockBuilder({});
        registeredGetRegionInfo = null;
    });

    afterEach(() => {
        // centralRegistry is a singleton — clean up any stub we installed.
        if (registeredGetRegionInfo) {
            const moduleFns = centralRegistry.publicFunctions.get('procgenPlayer');
            if (moduleFns) moduleFns.delete('getRegionInfo');
        }
    });

    function stubGetRegionInfo(fn) {
        registeredGetRegionInfo = fn;
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', fn);
    }

    it('returns the label from getRegionInfo when one is available', () => {
        stubGetRegionInfo(() => ({ substrate: 'maze', label: 'Maze', manaEnabled: true }));
        expect(builder._getSubstrateLabel('region_0_0')).toBe('Maze');
    });

    it('returns an empty string when the region has no substrate (AP-native)', () => {
        stubGetRegionInfo(() => null);
        expect(builder._getSubstrateLabel('Menu')).toBe('');
    });

    it('returns an empty string when getRegionInfo is not registered', () => {
        // Don't register — simulates non-procgen rules / bare test env.
        // centralRegistry returns null from getPublicFunction in that case.
        expect(builder._getSubstrateLabel('whatever')).toBe('');
    });

    it('returns an empty string when getRegionInfo returns info without a label', () => {
        stubGetRegionInfo(() => ({ substrate: 'custom', manaEnabled: false }));
        expect(builder._getSubstrateLabel('region_0_0')).toBe('');
    });

    it('forwards the region name to the looked-up function', () => {
        const calls = [];
        stubGetRegionInfo((name) => {
            calls.push(name);
            return { substrate: 'maze', label: 'Maze', manaEnabled: false };
        });
        builder._getSubstrateLabel('region_xyz');
        expect(calls).toEqual(['region_xyz']);
    });
});

describe('LoopBlockBuilder — loopSupport capability gating', () => {
    let builder;
    let registeredGetRegionInfo;

    beforeEach(() => {
        builder = new LoopBlockBuilder({});
        registeredGetRegionInfo = null;
        substrateRegistry.clear();
    });

    afterEach(() => {
        if (registeredGetRegionInfo) {
            const moduleFns = centralRegistry.publicFunctions.get('procgenPlayer');
            if (moduleFns) moduleFns.delete('getRegionInfo');
        }
        substrateRegistry.clear();
    });

    function stubRegionSubstrate(substrateId) {
        registeredGetRegionInfo = () => ({ substrate: substrateId, label: substrateId });
        centralRegistry.registerPublicFunction(
            'procgenPlayer', 'getRegionInfo', registeredGetRegionInfo);
    }

    it('returns null for AP-native regions (no substrate) — default affordances', () => {
        stubRegionSubstrate(null);
        expect(builder._getLoopSupport('Menu')).toBeNull();
        expect(builder._supportsQueueAction('Menu', 'regionMove')).toBe(true);
        expect(builder._supportsQueueAction('Menu', 'locationCheck')).toBe(true);
        expect(builder._supportsQueueAction('Menu', 'explore')).toBe(true);
    });

    it('returns null when getRegionInfo is not registered (non-procgen rules)', () => {
        expect(builder._getLoopSupport('whatever')).toBeNull();
        expect(builder._supportsQueueAction('whatever', 'explore')).toBe(true);
    });

    it('getModeOffers gates Record on declared record + playback', () => {
        substrateRegistry.register({
            id: 'rec', label: 'Rec', panelComponentType: 'p', loadRegionEvent: 'x',
            loopSupport: { queueActions: ['regionMove'], manual: true, record: true, playback: true },
        });
        stubRegionSubstrate('rec');
        const offers = builder.getModeOffers('R');
        expect(offers).toMatchObject({ offersManual: true, offersRecord: true, hasRow: true });
    });

    it('getModeOffers withholds Record when only manual/playback are declared', () => {
        substrateRegistry.register({
            id: 'norec', label: 'NoRec', panelComponentType: 'p', loadRegionEvent: 'x',
            loopSupport: { queueActions: ['regionMove'], manual: true },
        });
        stubRegionSubstrate('norec');
        const offers = builder.getModeOffers('R');
        expect(offers.offersManual).toBe(true);
        expect(offers.offersRecord).toBe(false);
    });

    it('getModeOffers gates Instant (M3) on the declared instant capability', () => {
        substrateRegistry.register({
            id: 'inst', label: 'Inst', panelComponentType: 'p', loadRegionEvent: 'x',
            loopSupport: { queueActions: ['regionMove'], manual: true, playback: true, instant: true },
        });
        substrateRegistry.register({
            id: 'noinst', label: 'NoInst', panelComponentType: 'p', loadRegionEvent: 'y',
            loopSupport: { queueActions: ['regionMove'], manual: true, playback: true },
        });
        stubRegionSubstrate('inst');
        expect(builder.getModeOffers('R').offersInstant).toBe(true);
        // Re-stub to the non-instant substrate.
        registeredGetRegionInfo = () => ({ substrate: 'noinst', label: 'noinst' });
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', registeredGetRegionInfo);
        expect(builder.getModeOffers('R').offersInstant).toBe(false);
    });

    it('getModeOffers offersInstant is false for AP-native regions', () => {
        stubRegionSubstrate(null);
        expect(builder.getModeOffers('Menu').offersInstant).toBe(false);
    });

    it('reads loopSupport from the substrate registry entry', () => {
        substrateRegistry.register({
            id: 'maze',
            loopSupport: {
                queueActions: ['regionMove', 'locationCheck', 'explore'],
                manual: true,
            },
        });
        stubRegionSubstrate('maze');
        const support = builder._getLoopSupport('region_0_0');
        expect(support.manual).toBe(true);
        expect(builder._supportsQueueAction('region_0_0', 'explore')).toBe(true);
    });

    it('excludes undeclared queue actions for substrate regions (bounce has no explore)', () => {
        substrateRegistry.register({
            id: 'bounce',
            loopSupport: {
                queueActions: ['regionMove', 'locationCheck'],
                manual: true,
            },
        });
        stubRegionSubstrate('bounce');
        expect(builder._supportsQueueAction('region_1_0', 'regionMove')).toBe(true);
        expect(builder._supportsQueueAction('region_1_0', 'locationCheck')).toBe(true);
        expect(builder._supportsQueueAction('region_1_0', 'explore')).toBe(false);
    });

    it('grants NO affordances for a substrate that declares no loopSupport', () => {
        substrateRegistry.register({ id: 'mystery' });
        stubRegionSubstrate('mystery');
        const support = builder._getLoopSupport('region_2_0');
        expect(support.manual).toBe(false);
        expect(builder._supportsQueueAction('region_2_0', 'regionMove')).toBe(false);
        expect(builder._supportsQueueAction('region_2_0', 'locationCheck')).toBe(false);
        expect(builder._supportsQueueAction('region_2_0', 'explore')).toBe(false);
    });

    it('real substrate entries declare the agreed capability matrix', async () => {
        substrateRegistry.clear();
        // Importing the libraries re-registers their entries as a side
        // effect (idempotent has() guard — registry was just cleared).
        const maze = (await import('../mazeRoom/mazeRoomLibrary.js')).substrateRegistryEntry;
        const tasw = (await import('../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js')).substrateRegistryEntry;
        const jta = (await import('../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js')).substrateRegistryEntry;
        const bounce = (await import('../bounceDemo/bounceDemoLibrary.js')).substrateRegistryEntry;
        const cloudberry = (await import('../cloudberryDemo/cloudberryLibrary.js')).substrateRegistryEntry;
        // The factory's bare shape (not registered: there is no generic `flash` entry).
        const flash = (await import('../flashSubstrate/flashSubstrateLibrary.js'))
            .createFlashSubstrateEntry({ id: 'flash_factory_probe' });
        const omsi = (await import('../omsiSubstrateWrapper/omsiSubstrateWrapperLibrary.js')).substrateRegistryEntry;

        // M2: maze + textAdventure DECLARE record + playback (Record requires
        // both). M4: jta additionally DECLARES record + playback + instant
        // (fine-grained via the fork recorder; executor replay + stepTick
        // pump). M5: bounce (+ cloudberry, P1) declare record + playback + instant too,
        // as the SUMMARY category (`summaryRecording`) — no recorder, so they
        // are not fine-grained. Arc D1: omsi joins as the third FINE-GRAINED
        // substrate. Only the bare flash factory entry still doesn't declare.
        expect(maze.loopSupport).toMatchObject({
            manual: true, record: true, playback: true, instant: true,
        });
        expect([...maze.loopSupport.queueActions]).toEqual(['regionMove', 'locationCheck', 'explore']);

        expect(tasw.loopSupport).toMatchObject({
            manual: true, record: true, playback: true, instant: true,
        });
        expect([...tasw.loopSupport.queueActions]).toContain('explore');

        // M4: jta declares record + playback + instant. regionMove remains its only
        // queue-grade action — the fine script lives in the saved recording.
        // requiresLoopMode: jta's native reset-to-zone-0 economy is the
        // loop-mode reset teleport once zones are host regions — a general
        // contract flag (omsi/future loop-games adopt it), not a jta special
        // case; loops refuses a manual loop-mode disable while it is loaded.
        expect(jta.loopSupport).toMatchObject({
            manual: true, record: true, playback: true,
            instant: true, requiresLoopMode: true,
        });
        expect([...jta.loopSupport.queueActions]).toEqual(['regionMove']);

        // Arc D1: omsi is the second loop-GAME substrate — record + playback
        // (which arms the strict gate for its regions) + requiresLoopMode,
        // and regionMove as its only queue-grade action, jta's shape.
        //
        // Arc D2 slice 2 adds executeVia 'solver': the Bot is the fork's own
        // automation planner, engaged by the bridge for the duration of a
        // walkTo. Paired with queueActions, it scopes the solver to EXIT
        // walks — a locationCheck still falls through to normal handling.
        //
        // Instant-policy pass slice 1 adds `instant`, superseding the old
        // "the fork has no fast-step surface" reading: it has `step(n)`, and
        // the bridge already owns the clock that calls it — Instant is that
        // clock declining to consult wall time (a PUMP, not a skip). The
        // declaration is not independently shippable from the Bot half: omsi
        // already satisfies regionBotHonorsInstant's other two conditions
        // (executeVia 'solver' + a fine capture shape), so this one field
        // lights up BOTH per-block checkboxes at once.
        expect(omsi.loopSupport).toMatchObject({
            manual: true, record: true, playback: true,
            instant: true, requiresLoopMode: true, executeVia: 'solver',
        });
        expect([...omsi.loopSupport.queueActions]).toEqual(['regionMove']);
        expect(omsi.loopSupport.summaryRecording ?? false).toBe(false);
        // FINE-GRAINED: the recorder hook is what classifies it (a coarse
        // omsi would be charged loop_costs on top of its native mana mirror).
        expect(typeof omsi.takeLastRecording).toBe('function');
        // …and those three together are exactly regionBotHonorsInstant's
        // conditions, so omsi's BOT Instant checkbox is offered. Asserted as
        // an implication because the failure mode is a VACUOUS CONTROL: drop
        // any one of them and the checkbox silently changes meaning, which is
        // what the per-capability ruling exists to prevent.
        expect({
            declaresInstant: omsi.loopSupport.instant === true,
            walkToSolver: omsi.loopSupport.executeVia === 'solver',
            fineShape: typeof omsi.takeLastRecording === 'function',
        }).toEqual({ declaresInstant: true, walkToSolver: true, fineShape: true });

        // The other substrates do NOT require loop mode (non-loop-game or
        // native-standalone economies).
        expect(maze.loopSupport.requiresLoopMode ?? false).toBe(false);
        expect(tasw.loopSupport.requiresLoopMode ?? false).toBe(false);
        expect(bounce.loopSupport.requiresLoopMode ?? false).toBe(false);
        expect(flash.loopSupport.requiresLoopMode ?? false).toBe(false);

        // M5: bounce + cloudberry are the SUMMARY substrates — field-for-field
        // equal declarations (one implementation, two declaration sites;
        // cloudberry took runner's place when runner was deleted, P4b).
        // They declare `summaryRecording` and NO recorder; `instant` is
        // declared for the focus-suppression seam (summary playback is
        // inherently instant, so no per-block Instant checkbox is offered).
        for (const [name, entry] of [['bounce', bounce], ['cloudberry', cloudberry]]) {
            expect(entry.loopSupport, name).toMatchObject({
                manual: true,
                record: true, playback: true, instant: true, summaryRecording: true,
                executeVia: 'solver',
            });
            expect([...entry.loopSupport.queueActions], name)
                .toEqual(['regionMove', 'locationCheck']);
            expect([...entry.loopSupport.queueActions], name).not.toContain('explore');
            // Not fine-grained: no full-visit recorder to pull a stream from.
            expect(typeof entry.takeLastRecording, name).not.toBe('function');
            // Ruling 7: bounce/cloudberry are NOT loop games — no native
            // "resource out → restart run" economy — so they must not
            // cargo-cult jta's loop-game contract flag.
            expect(entry.loopSupport.requiresLoopMode ?? false, name).toBe(false);
        }

        expect(flash.loopSupport).toMatchObject({ manual: true });
        expect(flash.loopSupport.instant ?? false).toBe(false);
        expect([...flash.loopSupport.queueActions]).toEqual(['regionMove']);
        // The bare flash factory entry declares no solver: a per-game entry opts in.
        expect(flash.loopSupport.executeVia).toBeUndefined();

        // Seedling loop mode: flash_seedling (built on the flash factory) is
        // the per-game entry that opts in — a Bot block walks its queued exits
        // AND locations through the Seedling playback controller (⚖ user
        // 2026-10-11: a check loop queues the location; JtA/omsi stay move-only).
        const seedling = (await import('../flashPanel/flashSeedlingLibrary.js')).substrateRegistryEntry;
        expect(seedling.loopSupport).toMatchObject({
            manual: true, executeVia: 'solver',
        });
        expect([...seedling.loopSupport.queueActions]).toEqual(['regionMove', 'locationCheck']);
        expect(seedling.loopSupport.requiresLoopMode ?? false).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// M4 slice 5 — recording-exists indicator / Playback gating / badge rule
// ---------------------------------------------------------------------------

describe('LoopBlockBuilder.getBlockPlayableContent (M4)', () => {
    let builder;

    beforeEach(() => {
        builder = new LoopBlockBuilder({});
        substrateRegistry.clear();
    });

    afterEach(() => {
        const moduleFns = centralRegistry.publicFunctions.get('procgenPlayer');
        if (moduleFns) moduleFns.delete('getRegionInfo');
        substrateRegistry.clear();
    });

    function stub(substrateId, { recorder = false, summary = false } = {}) {
        substrateRegistry.register({
            id: substrateId, label: substrateId, panelComponentType: 'p',
            loadRegionEvent: `${substrateId}:load`,
            ...(recorder ? { takeLastRecording: () => null } : {}),
            loopSupport: {
                queueActions: ['regionMove'], manual: true, record: true, playback: true,
                ...(summary ? { summaryRecording: true } : {}),
            },
        });
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo',
            () => ({ substrate: substrateId, label: substrateId }));
    }

    const move = { pathEntry: { type: 'regionMove' } };
    const check = { pathEntry: { type: 'locationCheck' } };

    it('FINE-GRAINED: content means a bound store recording, never the interior', () => {
        stub('fine', { recorder: true });
        // A fine-grained block's queued interior is NOT its recording — the
        // recording lives in savedQueueStore. With none bound, a block full
        // of queued actions still has nothing to play back.
        expect(builder.getBlockPlayableContent('R', 1, [move, check, move]))
            .toEqual({ shape: 'fine', fineGrained: true, hasContent: false });
    });

    it('COARSE-ONLY: content means a non-empty interior (boundary moves do not count)', () => {
        stub('coarse');
        expect(builder.getBlockPlayableContent('R', 1, [move, move]))
            .toEqual({ shape: 'coarse', fineGrained: false, hasContent: false });
        expect(builder.getBlockPlayableContent('R', 1, [move, check, move]))
            .toEqual({ shape: 'coarse', fineGrained: false, hasContent: true });
    });

    it('SUMMARY (M5): content means a bound summary, never the interior', () => {
        stub('summary_sub', { summary: true });
        // Like a fine-grained block, a summary block's interior is a
        // readability projection of what was recorded — not the thing
        // Playback runs. With no summary bound there is nothing to apply,
        // however many actions the block holds.
        expect(builder.getBlockPlayableContent('R', 1, [move, check, move]))
            .toEqual({ shape: 'summary', fineGrained: true, hasContent: false });
    });

    it('reads the capture shape off the registry, not off the region name', () => {
        stub('coarse');
        expect(builder.getBlockPlayableContent('R', 1, []).shape).toBe('coarse');
        expect(loopState.isFineGrainedRegion('R')).toBe(false);
        substrateRegistry.clear();
        stub('fine', { recorder: true });
        expect(builder.getBlockPlayableContent('R', 1, []).shape).toBe('fine');
        expect(loopState.isFineGrainedRegion('R')).toBe(true);
        substrateRegistry.clear();
        stub('summary_sub', { summary: true });
        expect(builder.getBlockPlayableContent('R', 1, []).shape).toBe('summary');
        // A summary substrate is NOT fine-grained: it has no recorder, so
        // nothing may pull a fine stream from it.
        expect(loopState.isFineGrainedRegion('R')).toBe(false);
    });
});

describe('M4 annotation display rule', () => {
    it('shows NET deltas whenever nonzero and strips the owner namespace', () => {
        const { nets } = formatAnnotations({
            items: {
                'jta/Food': { net: 3, min: 0 },
                'maze/Gem': { net: -2, min: -2 },
                'jta/Rope': { net: 0, min: 0 },
            },
            xp: { net: 0 },
        });
        expect(nets).toEqual(['+3 Food', '-2 Gem']);
    });

    it('shows a minimum ONLY when it went below zero, as "needs ≥X at start"', () => {
        const { needs } = formatAnnotations({
            items: {
                'jta/Food': { net: 3, min: 0 },     // never dipped → no badge
                'jta/Potion': { net: 1, min: -4 },  // dipped → the useful hint
            },
            xp: { net: 0 },
        });
        expect(needs).toEqual(['needs ≥4 Potion at start']);
    });

    it('keeps XP out of the badges but in the detail view', () => {
        const { nets, needs, detail } = formatAnnotations({
            items: {}, xp: { net: 137.4 },
        });
        expect(nets).toEqual([]);
        expect(needs).toEqual([]);
        expect(detail).toBe('XP earned: 137');
    });

    it('renders nothing for an absent or empty annotation', () => {
        expect(formatAnnotations(null)).toEqual({ nets: [], needs: [], detail: '', inOrder: false });
        expect(formatAnnotations({ items: {}, xp: { net: 0 } }).nets).toEqual([]);
    });

    describe('the tooltip says that the worst order was taken', () => {
        afterEach(() => vi.unstubAllGlobals());
        const tooltip = (annotations) => {
            const el = () => ({ style: {}, appendChild(kid) { this.kid = kid; } });
            vi.stubGlobal('document', { createElement: el });
            const details = el();
            LoopBlockBuilder.prototype.addAnnotationBadges.call({}, details, 'A', 1, { played: { annotations } });
            return details.kid.title;
        };
        const items = { 'jta/Food': { net: 1, min: -4 } };
        it('of a recording from before the mana was counted', () => {
            expect(tooltip({ items, xp: { net: 0 } })).toMatch(/Minimums assume the worst ordering/);
        });
        it('not of one that was counted as it happened, whatever the game', () => {
            expect(tooltip({ items, xp: { net: 0 }, mana: { net: 0, min: 0 } })).not.toMatch(/Minimums/);
        });
    });
});

describe('LoopBlockBuilder.blockName — a level of several parts', () => {
    afterEach(() => { loopState._setLevels(NO_LEVELS); vi.restoreAllMocks(); });

    it('the level is named once a part is discovered; a part nobody discovered stays ???', () => {
        loopState._setLevels({ groups: new Map([['L', ['A', 'A2']]]), keyOf: (n) => (/^A/.test(n) ? 'L' : n), partsOf: (n) => (n === 'L' ? ['A', 'A2'] : [n]) });
        const known = new Set();
        vi.spyOn(discoveryStateSingleton, 'isRegionDiscovered').mockImplementation((r) => known.has(r));
        const builder = new LoopBlockBuilder({ isDiscoveryModeActive: true, discoverySettings: {} });
        const names = () => ['L', 'A', 'A2'].map((n) => builder.blockName(n).displayName);
        expect(names()).toEqual(['???', '???', '???']);
        known.add('A2');
        expect(names()).toEqual(['L', '???', 'A2']);
    });
});

describe('LoopBlockBuilder.buildContent — the order in an opened block', () => {
    afterEach(() => { loopState._setLevels(NO_LEVELS); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    const orderOf = (block, regions, { starts = [] } = {}) => {
        vi.stubGlobal('document', { createElement: (tag) => ({ appendChild(el) { if (/^h\d$/.test(el.tag)) order.push(`heading ${el.textContent}`); }, tag }) });
        vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockReturnValue({ regions: new Map(Object.entries(regions)) });
        const builder = new LoopBlockBuilder({ isLoopModeActive: true, gameStateAPI: { isStartRegion: (r) => starts.includes(r) } });
        const order = [];
        builder._getLoopSupport = () => ({ manual: true, record: true, playback: true, queueActions: ['explore'] });
        for (const [name, what] of Object.entries({ addExploreButton: 'Explore', addModeRadios: 'Mode', addAnnotationBadges: 'badges' })) {
            builder[name] = (_el, of) => order.push(`${what} ${of}`);
        }
        const listed = (what, def) => (_el, rows) => order.push(`${what}: ${rows.map((r) => `${r.part}.${r[def].name}${r.isReachable ? '' : ' (shut off)'}`).join(', ')}`);
        builder.addExits = listed('exits', 'exitDef');
        builder.addLocations = listed('locations', 'locationDef');
        builder.buildContent(block, regions[block] ?? Object.values(regions)[0], [], { regionReachability: { R: 'reachable', A: true } }, null, false, true, 0);
        return order;
    };
    const oneLevel = () => loopState._setLevels({ groups: new Map([['L', ['A', 'A2']]]), keyOf: (n) => (/^A/.test(n) ? 'L' : n), partsOf: (n) => (n === 'L' ? ['A', 'A2'] : [n]) });
    const out = (name, to) => ({ name, connected_region: to });
    const PARTS = {
        A: { exits: [out('in1', 'A2'), out('door', 'B')], locations: [{ name: 'l1' }] },
        A2: { exits: [out('pit', 'B'), out('in2', 'A')], locations: [{ name: 'l2' }] },
    };

    it('an unsplit region: Explore first, as before levels were one block', () => {
        expect(orderOf('R', { R: { exits: [out('e', 'B')], locations: [{ name: 'l' }] } })).toEqual(['Explore R', 'Mode R', 'badges R', 'exits: R.e', 'locations: R.l']);
    });

    it('a level with one part: the same, by the level\'s name', () => {
        loopState._setLevels({ ...NO_LEVELS, groups: new Map([['L', ['L__a']]]), partsOf: (n) => (n === 'L' ? ['L__a'] : [n]) });
        expect(orderOf('L', { L__a: { exits: [out('e', 'B')], locations: [{ name: 'l' }] } })).toEqual(['Explore L', 'Mode L', 'badges L', 'exits: L__a.e (shut off)', 'locations: L__a.l (shut off)']);
    });

    it('a level: one Explore, one list of the exits that leave it and one of its locations, no heading for a part', () => {
        oneLevel();
        expect(orderOf('L', PARTS)).toEqual(['Explore L', 'Mode L', 'badges L', 'exits: A.door, A2.pit (shut off)', 'locations: A.l1, A2.l2 (shut off)']);
    });

    it('a level without a way out or a check has no such list', () => {
        oneLevel();
        expect(orderOf('L', { A: { exits: [out('in1', 'A2')], locations: [] }, A2: { exits: [out('in2', 'A')], locations: [] } })).toEqual(['Explore L', 'Mode L', 'badges L']);
    });

    it('no Explore where a loop starts, but in a level of which only one part is that', () => {
        const explores = (...args) => orderOf(...args).filter((l) => l.startsWith('Explore'));
        expect(explores('R', { R: {} }, { starts: ['R'] })).toEqual([]);
        oneLevel();
        expect(explores('L', PARTS, { starts: ['A'] })).toEqual(['Explore L']);
        expect(explores('L', PARTS, { starts: ['A', 'A2'] })).toEqual([]);
    });
});

describe('LoopBlockBuilder.buildHeader: the level', () => {
    const had = globalThis.document;
    afterEach(() => { globalThis.document = had; vi.restoreAllMocks(); });

    it('is shown for a block with one, and left out, bar and all, for a block whose parts have their own', () => {
        globalThis.document = { createElement: () => ({ innerHTML: '', classList: { add() {} } }) };
        const builder = new LoopBlockBuilder({});
        vi.spyOn(builder, 'blockName').mockImplementation((name) => ({ displayName: name, showAsPlaceholder: false }));
        vi.spyOn(loopState, 'getBlockXP').mockImplementation((name) => (name === 'one' ? { level: 2, xp: 5, xpForNextLevel: 10 } : null));
        expect(builder.buildHeader('one', true).innerHTML).toMatch(/Level 2[\s\S]*5 \/ 10 XP/);
        const none = builder.buildHeader('many', true).innerHTML;
        expect(none).toContain('many');
        expect(none).not.toMatch(/Level|XP/);
    });
});

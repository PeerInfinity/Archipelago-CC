/**
 * ⛓ CA-S4: FLASH'S MAP-CLICK TELEPORT (`flashClickActions.js`, `flashPanelUI.js`).
 * ⚖ user, session 84c8ab35, 2026-11-20T16:29:00Z, *"Per-map option (Recommended)"*: each map's "On click" strip has its
 * own "Teleport in Flash". PANEL-CLICKS-2: off in every panel at first; the Flash panel's box is gone.
 *
 * PINNED:
 *   - registration: `_setupTeleportUI` registers `flash.teleport` + `flash.teleportLocation` when the game can teleport,
 *     registers nothing (and unregisters) when it cannot; the teardown unregisters; a second panel never steals them;
 *   - the initial value: off in every panel;
 *   - the run: a region click → `_teleportToRegion`, a location click → `_teleportToLocation`; no game → `no-game`;
 *   - another panel's check never teleports by itself (source scan);
 *   - the panel no longer subscribes to `regionGraph:nodeSelected` (source scan).
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./index.js', async (importOriginal) => ({ ...(await importOriginal()), getSeedlingRegionGlue: () => null }));
const { FlashPanelUI } = await import('./flashPanelUI.js');
const CA = await import('../regionView/clickActions.js');
const { makeFlashTeleportActions } = await import('./flashClickActions.js');

const ID = CA.PANEL_ACTION_IDS;

/** A FlashPanelUI stand-in: the fields `_setupTeleportUI` and the teleports touch, nothing else. */
function standIn({ teleport = true, adapter = true } = {}) {
    const p = Object.create(FlashPanelUI.prototype);
    const el = () => ({ style: {}, innerHTML: '', appendChild() {}, append() {} });
    Object.assign(p, {
        gameConfig: { teleport, region_coords: {}, location_coords: {} },
        adapter: adapter ? {} : null,
        teleportRow: el(), teleportRegionSelect: el(), teleportLocationSelect: el(),
        calls: [],
        _panelLog: () => {},
    });
    p._teleportToRegion = (r) => p.calls.push(['region', r]);
    p._teleportToLocation = (l) => p.calls.push(['location', l]);
    return p;
}

beforeEach(() => {
    CA.resetClickActionsForTests();
    globalThis.document ??= { createElement: () => ({}) };
});
afterEach(() => CA.resetClickActionsForTests());

describe('registration follows the game\'s teleport', () => {
    it('a teleport-capable game registers both actions; a teardown unregisters them', () => {
        const p = standIn();
        p._setupTeleportUI();
        expect(CA.getClickAction(ID.flashTeleport)?.owner).toBe('flash');
        expect(CA.getClickAction(ID.flashTeleportLocation)?.target).toBe('location');
        expect(CA.getClickAction(ID.flashTeleport).order).toBe(CA.ORDER.select);
        p._setupTeleportUI(); // a re-setup is idempotent (no duplicate-id throw)
        expect(CA.listClickActions('region').filter((d) => d.owner === 'flash')).toHaveLength(1);
        p._unregisterClickActions();
        expect(CA.getClickAction(ID.flashTeleport)).toBeNull();
        expect(CA.getClickAction(ID.flashTeleportLocation)).toBeNull();
    });

    it('a game that cannot teleport registers nothing, and unregisters what an earlier game registered', () => {
        const p = standIn();
        p._setupTeleportUI();
        p.gameConfig = { teleport: false };
        p._setupTeleportUI();
        expect(CA.getClickAction(ID.flashTeleport)).toBeNull();
        const q = standIn({ teleport: false });
        q._setupTeleportUI();
        expect(CA.getClickAction(ID.flashTeleport)).toBeNull();
    });

    it('a second Flash panel never takes the first one\'s actions, nor unregisters them', () => {
        const a = standIn();
        const b = standIn();
        a._setupTeleportUI();
        b._setupTeleportUI();
        b._unregisterClickActions();
        expect(CA.getClickAction(ID.flashTeleport)).not.toBeNull();
        CA.runClickActions('regionGraph', 'region', { regionName: 'R' }, { enabled: true, region: { [ID.flashTeleport]: true } }, {});
        expect(a.calls).toEqual([['region', 'R']]);
        expect(b.calls).toEqual([]);
    });
});

it('off at first in every panel, and then what the panel holds', () => {
    const p = standIn();
    p._setupTeleportUI();
    for (const panel of ['regionGraph', 'regionMap', 'locations', 'regions']) {
        for (const d of makeFlashTeleportActions(() => p)) expect(d.initial(panel)).toBe(false);
        CA.runClickActions(panel, 'location', { regionName: 'R', locationName: 'L' }, { enabled: true, location: {} }, {});
        CA.runClickActions(panel, 'region', { regionName: 'R' }, { enabled: true, region: {} }, {});
    }
    expect(p.calls).toEqual([]);
});

describe('the run', () => {
    it('a region click teleports to the region, a location click to the location', () => {
        const p = standIn();
        p._setupTeleportUI();
        const on = { enabled: true, region: { [ID.flashTeleport]: true }, location: { [ID.flashTeleportLocation]: true } };
        const r = CA.runClickActions('regionMap', 'region', { regionName: 'R' }, on, {});
        const l = CA.runClickActions('regionMap', 'location', { regionName: 'R', locationName: 'L' }, on, {});
        expect(p.calls).toEqual([['region', 'R'], ['location', 'L']]);
        expect(r.results).toEqual([{ id: ID.flashTeleport, owner: 'flash', result: { ok: true, region: 'R' } }]);
        expect(l.results).toEqual([{ id: ID.flashTeleportLocation, owner: 'flash', result: { ok: true, location: 'L' } }]);
    });

    it('no game up: no teleport, `no-game`', () => {
        const p = standIn({ adapter: false });
        for (const d of makeFlashTeleportActions(() => p)) CA.registerClickAction(d);
        const r = CA.runClickActions('regionGraph', 'region', { regionName: 'R' }, { enabled: true, region: { [ID.flashTeleport]: true } }, {});
        expect(r.results[0].result).toEqual({ ok: false, reason: 'no-game' });
        expect(p.calls).toEqual([]);
    });
});

describe('switched off in Loop mode', () => {
    afterEach(() => vi.restoreAllMocks());

    it('the click options do nothing and say why; out of Loop mode they teleport', () => {
        const p = standIn();
        p._setupTeleportUI();
        let on = true;
        CA.setLoopRules({ isOn: () => on, exitIsFree: () => true, hasFreeExits: () => true, queueCheck: () => undefined });
        const wanted = { enabled: true, region: { [ID.flashTeleport]: true }, location: { [ID.flashTeleportLocation]: true } };
        const click = () => ['region', 'location'].map((t) => CA.runClickActions('regionMap', t, { regionName: 'R', locationName: 'L' }, wanted, {}).results[0].refusal);
        expect(click()).toEqual([CA.ONLY_BY_THE_QUEUE, CA.ONLY_BY_THE_QUEUE]);
        expect(p.calls).toEqual([]);
        on = false;
        expect(click()).toEqual([undefined, undefined]);
        expect(p.calls).toHaveLength(2);
    });

    it('the panel\'s own three teleports refuse before the game is asked; its buttons grey, with the reason', async () => {
        const { centralRegistry } = await import('../../app/core/centralRegistry.js');
        let on = true;
        vi.spyOn(centralRegistry, 'getPublicFunction').mockImplementation((m, f) => (m === 'loops' && f === 'isLoopModeActive' ? () => on : null));
        const log = [];
        const asked = [];
        const buttons = [{ style: {} }, { style: {} }, { style: {} }];
        const line = { style: {} };
        const p = Object.assign(Object.create(FlashPanelUI.prototype), {
            adapter: new Proxy({}, { get: (_, k) => { asked.push(k); return () => ({ ok: true }); } }), _panelLog: (t) => log.push(t),
            rootElement: { querySelectorAll: () => buttons, querySelector: () => line },
        });
        p._manualTeleport(); p._teleportToRegion('R'); p._teleportToLocation('L');
        expect(asked).toEqual([]);
        expect(log).toEqual(Array(3).fill(`teleport: ${CA.ONLY_BY_THE_QUEUE}`));
        p._showTeleportOff();
        expect([buttons.map((b) => b.disabled), line.style.display]).toEqual([[true, true, true], '']);
        on = false;
        p._showTeleportOff();
        expect([buttons.map((b) => b.disabled), line.style.display]).toEqual([[false, false, false], 'none']);
        expect(p._refuseTeleport()).toBe(false);
    });

    it('"Resume" on a checkpoint refuses before the bot is stopped or anything is looked up; out of Loop mode it goes on', async () => {
        const { centralRegistry } = await import('../../app/core/centralRegistry.js');
        let on = true;
        vi.spyOn(centralRegistry, 'getPublicFunction').mockImplementation((m, f) => (m === 'loops' && f === 'isLoopModeActive' ? () => on : null));
        const did = [];
        const p = Object.assign(Object.create(FlashPanelUI.prototype), { rootElement: { dataset: {} },
            _renderCheckpoints: (t) => did.push(t), _checkpointsSupport: () => { did.push('looked'); return { supported: false, why: 'x' }; },
            _playbackBot: () => { did.push('bot'); } });
        expect(await p.resumeCheckpoint(1)).toEqual({ ok: false, reason: CA.ONLY_BY_THE_QUEUE, step: 'panel' });
        expect(did).toEqual([`Resume refused: ${CA.ONLY_BY_THE_QUEUE}`]);
        on = false;
        expect((await p.resumeCheckpoint(1)).reason).toBe('x');
        expect(did[1]).toBe('looked');
    });

    it('after a resume the path leads to the checkpoint; with no way there it stays, and the panel says so', async () => {
        const { stateManagerProxySingleton } = await import('../stateManager/index.js');
        const { createGameStateSingleton, _testOnly_resetGameStateSingleton } = await import('../gameState/singleton.js');
        const { PathFinder } = await import('../shared/pathfinder.js');
        _testOnly_resetGameStateSingleton();
        const gs = createGameStateSingleton({ publish: () => {}, subscribe: () => () => {} });
        gs.setStartRegions(['Menu']);
        const exit = (name, to) => ({ name, connected_region: to });
        const regions = new Map([['Menu', { exits: [exit('new', 'Home')] }], ['Home', { exits: [exit('door', 'Cave')] }], ['Cave', { exits: [] }], ['Island', { exits: [] }]]);
        vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockReturnValue({ startRegions: ['Menu'], regions, locations: new Map() });
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ checkedLocations: [] });
        vi.spyOn(PathFinder.prototype, 'findPath').mockImplementation((a, b) => (a === 'Menu' && b === 'Home' ? { steps: [a, b] } : null));
        vi.spyOn(PathFinder.prototype, 'buildAccessibilityMap').mockReturnValue(new Map());
        vi.spyOn(PathFinder.prototype, 'findExitBetweenRegions').mockReturnValue('new');
        const p = Object.create(FlashPanelUI.prototype);
        const record = (regionId, source_region) => ({ ap: { regionId, arrivedFrom: { exit_id: 'x', source_region } } });
        gs.setCurrentRegion('Cave');
        expect(p._leadPathTo([record('Cave', 'Home')])).toBe(true);
        const way = () => gs.getPath().map((e) => [e.sourceRegion, e.exitUsed, e.destinationRegion]);
        expect([way(), gs.getCurrentRegion()]).toEqual([[['Menu', 'new', 'Home'], ['Home', 'door', 'Cave']], 'Cave']);
        gs.setCurrentRegion('Island');
        expect(p._leadPathTo([record('Cave', 'Home'), record('Island', 'Cave')])).toBe(false);
        expect(p._leadPathTo([record('Cave', 'Home')])).toBe(false); // the player isn't there
        expect(way()).toHaveLength(2);
        vi.restoreAllMocks();
        _testOnly_resetGameStateSingleton();
    });
});

describe('no box, and no ear for another panel\'s check', () => {
    it('the panel has no "TP on UI click" and the module receives no location check', () => {
        for (const f of ['./flashPanelUI.js', './index.js']) {
            const src = readFileSync(new URL(f, import.meta.url), 'utf8');
            expect(src, f).not.toMatch(/TP on UI click|teleportOnClick|handleUserLocationCheck/);
        }
        expect(FlashPanelUI.prototype.handleUserLocationCheck).toBeUndefined();
    });
});

describe('the regionGraph:nodeSelected listener is gone', () => {
    it('flashPanelUI.js and index.js neither subscribe to it nor register the intent', () => {
        for (const f of ['./flashPanelUI.js', './index.js']) {
            const src = readFileSync(new URL(f, import.meta.url), 'utf8');
            expect(src, f).not.toMatch(/subscribe\(\s*'regionGraph:nodeSelected'/);
            expect(src, f).not.toMatch(/SubscriberIntent\(\s*'regionGraph:nodeSelected'/);
        }
    });
});

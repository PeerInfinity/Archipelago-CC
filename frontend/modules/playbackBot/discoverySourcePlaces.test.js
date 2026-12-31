/**
 * The Playback Bot and places whose rule asks about "this location" (A Link to the Past's bosses). The Discovery source
 * asks each rule itself, through the panel's real `ruleHolds`: it must answer as logic does. The other two sources read
 * the state manager's own answers.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaceLogic, asksForPlace, worldsThatAskForPlaces } from '../mazeRoom/mazeLockPlace.testkit.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { PlaybackBotPanel } from './playbackBotPanel.js';
import { PlaybackBotUI } from './playbackBotUI.js';
import { planDiscoveryGoal } from './discoveryPlanner.js';
import { reachableView } from './reachableTargets.js';
import { noRoomsLoaded } from './noRoomsLoaded.testkit.js';

noRoomsLoaded();
const SHARES = [0, 0.25, 0.5, 0.75, 0.9, 1];

describe.each(worldsThatAskForPlaces())('$name', ({ doc }) => {
    let ap;
    let discovery;
    let loop;
    let found;
    const locations = Object.values(doc.regions['1']).flatMap((r) => r.locations ?? []);
    const exits = Object.entries(doc.regions['1']).flatMap(([region, r]) => (r.exits ?? []).map((e) => ({ region, ...e })));
    /** The bot's view of what it has found, standing in `here`. */
    const view = (here = 'Menu') => PlaybackBotUI.prototype._discoveryView.call({
        _discovery: { ...discovery, state: () => ({
            isRegionDiscovered: () => true, isLocationDiscovered: (n) => found.has(n), isExitDiscovered: () => false,
        }) },
        _getStaticData: () => ap.staticData,
        _stateManagerProxy: { getLatestStateSnapshot: () => ap.snapshot },
        _checkedSoFar: new Set(), _takenExits: new Map(), _currentRegion: here, _discoveryHint: () => null, _foundWaysBack: () => new Map(),
    });

    beforeAll(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); ap = new PlaceLogic(doc); });
    beforeEach(() => {
        vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockImplementation(() => ap.staticData);
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(() => ap.snapshot);
        const panel = { _sphereDataSubscriptions: [], _bot: null, _cachedRulesJson: null, _cachedPlayerId: '1' };
        discovery = PlaybackBotPanel.prototype._discoveryDeps.call(panel);
        loop = PlaybackBotPanel.prototype._loopRunnerDeps.call(panel);
        found = new Set(locations.map((l) => l.name));
    });
    afterEach(() => vi.restoreAllMocks());

    it('in a room the player can stand in, a place is checkable exactly when logic says so; the other sources go by logic\'s own answer', () => {
        const boss = new Set();
        for (const share of SHARES) {
            ap.hold(share);
            const v = view();
            const direct = new Set(reachableView(ap.staticData, ap.snapshot).reachable.map((l) => l.name));
            for (const l of locations) {
                const at = ap.staticData.locations.get(l.name);
                if (!ap.sm.isRegionReachable(at.parent_region ?? at.region)) continue;
                const logic = ap.snapshot.locationReachability[l.name] === 'reachable';
                const label = `${l.name} with ${share} of the items`;
                expect(v.isLocationCheckable(l.name), label).toBe(logic);
                expect(loop.isLocationCheckable(l.name), `loop mode, ${label}`).toBe(logic);
                if (l.id) expect(direct.has(l.name), `any reachable location, ${label}`).toBe(logic);
                if (asksForPlace(l.access_rule)) boss.add(logic);
            }
        }
        expect([...boss].sort()).toEqual([false, true]);
    });

    it('exits are asked as before: without a place', () => {
        const asked = [];
        const real = discovery.ruleHolds;
        discovery.ruleHolds = (rule, ...rest) => { asked.push(rest[0] ?? null); return real(rule, ...rest); };
        const v = view();
        for (const { region, name, access_rule: rule } of exits) {
            const exit = v.exitsOf(region).find((e) => e.name === name);
            expect(exit.accessible, name).toBe(rule === null || rule === undefined || real(rule));
        }
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.every((place) => place === null)).toBe(true);
    });

    it('a boss is the goal once it is found, not before, and nothing is left without it', () => {
        ap.hold(1);
        const bosses = locations.filter((l) => asksForPlace(l.access_rule) && !ap.snapshot.checkedLocations.includes(l.name));
        expect(bosses.length).toBeGreaterThan(0);
        for (const { name } of bosses) {
            const at = ap.staticData.locations.get(name);
            const here = at.parent_region ?? at.region;
            found = new Set();
            expect(planDiscoveryGoal(view(here)), name).toMatchObject({ kind: 'stop' });
            found = new Set([name]);
            expect(planDiscoveryGoal(view(here)), name).toMatchObject({ kind: 'location', locationName: name, hops: [] });
        }
    });
});

/**
 * The path after "Resume" of a checkpoint, when something is unusual (⚖ the maintainer 2026-12-30, 8c9dad59): Loop mode goes on
 * while the resume is under way, places nobody has found, records of another world. The real path finder and gameState.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const during = vi.hoisted(() => ({ resume: () => {} }));
vi.mock('./index.js', async (importOriginal) => ({ ...(await importOriginal()), getSeedlingRegionGlue: () => null }));
vi.mock('./seedlingCheckpointResume.js', async (importOriginal) => ({
    ...(await importOriginal()), jsRuntimeOf: () => null, resumeSeedlingCheckpoint: async () => { during.resume(); return { ok: true }; },
}));
const { FlashPanelUI, NO_WAY_TO_CHECKPOINT } = await import('./flashPanelUI.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { stateManagerProxySingleton: proxy } = await import('../stateManager/index.js');
const { createGameStateSingleton, _testOnly_resetGameStateSingleton: resetGameState } = await import('../gameState/singleton.js');
const { default: discovery } = await import('../discovery/singleton.js');

const exit = (name, to) => ({ name, connected_region: to });
const record = (regionId, source_region) => ({ record: { ap: { regionId, arrivedFrom: source_region ? { exit_id: 'x', source_region } : null } } });
const STEPS = [['Menu', 'new', 'Home'], ['Home', 'door', 'Hall'], ['Hall', 'gate', 'Cave']];
let gs, said, played, cuts;

/** The panel, with a run of `entries`. */
function panel(entries) {
    said = []; played = 0;
    return Object.assign(Object.create(FlashPanelUI.prototype), {
        rootElement: { dataset: {} }, _covered: false,
        _renderCheckpoints: (t) => { if (t) said.push(t); },
        _checkpointsSupport: () => ({ supported: true }),
        _playbackBot: async () => ({ stop() {}, reset() {}, play: async () => { played += 1; } }),
        _ckptRecorder: { runs: [{ id: 1, entries }], beginResume() {}, abortResume() {}, markResumed() {} },
    });
}
const way = () => gs.getPath().map((e) => [e.sourceRegion, e.exitUsed, e.destinationRegion]);

beforeEach(() => {
    resetGameState();
    cuts = [];
    gs = createGameStateSingleton({ publish: (e, d) => { if (e === 'gameState:pathUpdated') cuts.push([d.path.length, d.cutTo ?? null]); }, subscribe: () => () => {} });
    gs.setStartRegions(['Menu']);
    const regions = new Map([['Menu', { exits: [exit('new', 'Home')] }], ['Home', { exits: [exit('door', 'Hall')] }], ['Hall', { exits: [exit('gate', 'Cave')] }],
        ['Cave', { exits: [] }], ['Island', { exits: [] }]]);
    vi.spyOn(proxy, 'getStaticData').mockReturnValue({ startRegions: ['Menu'], regions, locations: new Map() });
    vi.spyOn(proxy, 'getLatestStateSnapshot').mockReturnValue({ checkedLocations: [], inventory: {}, regionReachability: Object.fromEntries([...regions.keys()].map((r) => [r, 'reachable'])) });
    vi.spyOn(proxy, 'getEffectiveBidirectionalSetting').mockReturnValue({ assumeBidirectional: false });
    centralRegistry.registerPublicFunction('loops', 'isLoopModeActive', () => gs.isLoopModeActive);
    during.resume = () => gs.setCurrentRegion('Cave');
});
afterEach(() => { vi.restoreAllMocks(); resetGameState(); });

describe('Resume and the path', () => {
    it('the way the run doesn\'t hold is found, and Play is pressed', async () => {
        expect((await panel([record('Cave', 'Hall')]).resumeCheckpoint(1)).ok).toBe(true);
        expect([way(), played]).toEqual([STEPS, 1]);
        expect(said.join()).not.toContain(NO_WAY_TO_CHECKPOINT);
    });

    it('a checkpoint in the first region: no step is left, and the event names that region for the Regions panel', async () => {
        gs.updatePath('Home', 'new', 'Menu');
        during.resume = () => { gs.setCurrentRegion('Menu'); cuts.length = 0; };
        expect((await panel([record('Menu', null)]).resumeCheckpoint(1)).ok).toBe(true);
        expect([way(), cuts, said.join().includes(NO_WAY_TO_CHECKPOINT)]).toEqual([[], [[0, 'Menu']], false]);
    });

    it('a record that isn\'t whole: the path stays as it was, and nothing is told', async () => {
        gs.updatePath('Home', 'new', 'Menu');
        during.resume = () => { gs.setCurrentRegion('Home'); cuts.length = 0; };
        await panel([{ record: {} }, record('Home', 'Menu')]).resumeCheckpoint(2);
        expect([way(), cuts]).toEqual([[STEPS[0]], []]);
    });

    it('Loop mode goes on while the resume is under way: the queue stays as it is', async () => {
        const queue = [{ type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Home', exitUsed: 'new', instanceNumber: 1 }];
        during.resume = () => { gs.setCurrentRegion('Cave'); gs.setLoopModeActive(true); gs.setPath(queue); };
        expect((await panel([record('Cave', 'Hall')]).resumeCheckpoint(1)).ok).toBe(true);
        expect([gs.isLoopModeActive, way()]).toEqual([true, [STEPS[0]]]);
        expect(said.join()).not.toContain(NO_WAY_TO_CHECKPOINT); // the queue isn't where the player has been
    });

    it('Discovery on, nothing on the way found: the path is the same, and finds nothing', async () => {
        const found = () => ['Menu', 'Home', 'Hall', 'Cave'].filter((r) => discovery.isRegionDiscovered(r));
        const before = found();
        expect(before).not.toContain('Hall');
        await panel([record('Cave', 'Hall')]).resumeCheckpoint(1);
        expect([way(), found()]).toEqual([STEPS, before]);
    });

    it.each([
        ['a region this world doesn\'t have, before the checkpoint', [record('Nowhere', 'Gone'), record('Cave', 'Hall')], true],
        ['the checkpoint\'s own source is unknown', [record('Cave', 'Gone')], true],
        ['no way in at all', [record('Island', null), record('Cave', 'Island')], true],
        ['no source', [record('Cave', null)], true],
        ['no `ap` before the checkpoint', [{ record: {} }, record('Cave', 'Hall')], false],
        ['an empty record before it', [{ record: null }, record('Cave', 'Hall')], false],
    ])('%s: Resume goes on to Play', async (_what, entries, led) => {
        expect((await panel(entries).resumeCheckpoint(entries.length)).ok).toBe(true);
        expect([way(), played, said.join().includes(NO_WAY_TO_CHECKPOINT)]).toEqual([led ? STEPS : [], 1, !led]);
    });
});

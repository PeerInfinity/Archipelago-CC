/**
 * One Step plays one recording, or waits for one room played by hand; then the queue pauses if an entry is left
 * (⚖ the maintainer 2026-12-26, 09108ef6). In every game: here one whose visit is a summary, and one that replays its own actions,
 * both with their real registry entries. The maze: `nesMaze/nesMazePause.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installRafShim, makeStubStateManager, uninstallRafShim } from './testHarness.js';

const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const { GameState } = await import('../gameState/state.js');
const { LoopState } = await import('./loopState.js');
const { substrateRegistryEntry: noiz2sa } = await import('../noiz2saSubstrate/noiz2saSubstrateLibrary.js');
const { substrateRegistryEntry: jta } = await import('../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js');

let gs, ls, clock, played;

/** The queue Menu > A > B > C in `entry`'s game, A and B on `mode`; Menu is of no game and costs nothing to wait for. */
function wire(entry, mode) {
  installRafShim();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  clock = 1000;
  played = [];
  const subs = new Map();
  const bus = {
    subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
    publish: (n, d) => { for (const cb of subs.get(n) ?? []) cb(d); },
  };
  gs = new GameState(bus);
  ls = new LoopState();
  const dispatcher = {
    publish: (n, d) => { if (n === 'user:regionMove') gs.setCurrentRegion(d.targetRegion, { exitName: d.exitName, fromLoop: !!d.fromLoop, fromReset: !!d.fromReset }); },
    publishToNextModule: () => {},
  };
  const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
  for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana']) api[f] = (...a) => gs[f](...a);
  ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: api });
  ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
  ls._resolveLoopStartRegion = () => 'Menu';
  substrateRegistry.clear();
  substrateRegistry.register({ ...entry, getPlaybackController: () => ({ replayActions: (_actions, { departureExitId }) => { played.push([gs.getCurrentRegion(), departureExitId]); } }) });
  centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
  centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' ? null : { substrate: entry.id, manaEnabled: true }));
  gs.setQueueStartRule({ start: () => 'Menu', levels: () => ls.levels(), inner: (e) => ls.isInnerMove(e) });
  gs.setStartRegions(['Menu']);
  gs.setCurrentRegion('Menu');
  gs.setLoopModeActive(true);
  gs.maxMana = gs.currentMana = 1e6;
  for (const r of 'ABC') gs.updatePath(r, `>${r}`, gs.getLastRegionInPath());
  for (const r of 'AB') ls.setBlockMode(r, 1, mode);
  const bound = (region) => ({ actions: [{ kind: 'x' }], departureExitId: region === 'A' ? '>B' : '>C', summary: { durationSeconds: 1, checks: [] } });
  vi.spyOn(ls, '_lookupBoundRecording').mockImplementation((r) => (mode === 'playback' && ls._captureShapeForRegion(r) === 'fine' ? bound(r) : null));
  vi.spyOn(ls, '_lookupBoundSummary').mockImplementation((r) => (mode === 'playback' && ls._captureShapeForRegion(r) === 'summary' ? bound(r) : null));
}
const frames = (n = 400) => { for (let i = 0; i < n && ls.isProcessing; i += 1) { clock += 100; ls._processFrame(clock); } };
const at = () => `${gs.getCurrentRegion()} ${ls.getProcessingState()}`;
/** The room is left by its exit: by the player, or by the recording that plays there. */
const leave = (to) => { gs.setCurrentRegion(to, { exitName: `>${to}` }); frames(); };

afterEach(() => { ls.stopProcessing(); substrateRegistry.clear(); uninstallRafShim(); vi.restoreAllMocks(); });

const GAMES = [['a game with summaries', noiz2sa], ['a game that replays its actions', jta]];
describe.each(GAMES)('%s', (_what, entry) => {
  /** Does the room need somebody to leave it, or does Loops play it out in one call? */
  const waits = (mode) => mode !== 'playback' || entry === jta;

  it.each(['manual', 'record', 'playback'])('%s: one Step, one room; at the last entry it ends as a run does', (mode) => {
    wire(entry, mode);
    ls.step(); frames();
    expect(at()).toBe('A paused');
    ls.step(); frames();
    if (waits(mode)) {
      expect([gs.getCurrentRegion(), ls._manualActionEntered, ls.isPaused]).toEqual(['A', true, false]);
      leave('B');
    }
    expect([at(), ls._manualActionEntered, ls.currentActionIndex]).toEqual(['B paused', false, 2]); // nothing of B has begun
    frames();
    expect(played).toEqual(mode === 'playback' && entry === jta ? [['A', '>B']] : []);
    ls.step(); frames();
    if (waits(mode)) leave('C');
    const end = at();
    expect(ls.isPaused).toBe(false);
    ls.stopProcessing();
    vi.restoreAllMocks();
    wire(entry, mode);
    ls.startProcessing(); frames();
    if (waits(mode)) { leave('B'); leave('C'); }
    expect(at()).toBe(end);
  });

  it.each(['manual', 'record', 'playback'].filter(waits))('%s: Start after the Step runs on', (mode) => {
    wire(entry, mode);
    ls.step(); frames();
    ls.step(); frames();
    ls.setPaused(false);
    leave('B');
    expect([ls._manualRegionName, ls.isPaused]).toEqual(['B', false]);
  });
});

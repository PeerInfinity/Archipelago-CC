/**
 * "Trim Path" in the Regions panel (⚖ the maintainer 2026-12-29, 8369d4f7): in the block the path begins with it cuts everything back to
 * the start, in a later one behind the move into it. The real button code over a real GameState; Loops' question is a stub.
 *
 * Mutants (each red): the first block taken for the last return; the first room of a skipped menu refused; a click with nothing to cut
 * moves the player; the way in not told in a later block, or told of another visit; a start block of Loop mode known by its place, not its mark; the start not drawn after the cut, or drawn at a load.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({ gs: null }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => w.gs }));
vi.mock('./index.js', () => ({ getModuleEventBus: () => null, moduleDispatcher: null }));
vi.mock('../commonUI/index.js', () => ({ default: {}, renderLogicTree: () => null, debounce: (fn) => fn }));
for (const m of ['log', 'info', 'warn', 'debug', 'error']) vi.spyOn(console, m).mockImplementation(() => {});

const { GameState } = await import('../gameState/state.js');
const { centralRegistry } = await import('../../app/core/centralRegistry.js');
const { RegionBlockBuilder } = await import('./regionBlockBuilder.js');
const { EventCoordinator } = await import('./eventCoordinator.js');

let gs, subs, moved, asked, reply, shown;
const publish = (name, data) => { for (const f of subs.get(name) ?? []) f(data); };
beforeEach(() => {
  [subs, moved, asked, reply, shown] = [new Map(), [], [], true, []];
  const bus = { publish, subscribe: (n, f) => { subs.set(n, [...(subs.get(n) ?? []), f]); return () => {}; }, getStickyRecord: () => null };
  w.gs = gs = new GameState(bus);
  gs.setStartRegions(['Menu']);
  const ask = (indexes, _options, then) => { asked.push(indexes); if (reply) then(indexes); };
  centralRegistry.publicFunctions.get('loops')?.delete('askNewLoop');
  centralRegistry.registerPublicFunction('loops', 'askNewLoop', ask);
  new EventCoordinator(bus, {
    loopModeChanged: () => {},
    updateFromGameStatePath: (path) => { if (path.length > 0) shown = path.map((e) => e.destinationRegion); },
    showStartRegion: (region) => { shown = [`${region} alone`]; },
  }).subscribeToEvents();
  subs.set('gameState:regionChanged', [(d) => moved.push(d.newRegion)]);
});
afterEach(() => centralRegistry.publicFunctions.get('loops')?.delete('askNewLoop'));

const walk = (first, ...route) => { let from = first; gs.setCurrentRegion(first); for (const to of route) { gs.updatePath(to, `${from}>${to}`, from); if (!gs.isLoopModeActive) gs.setCurrentRegion(to); from = to; } moved.length = 0; };
/** The panel's own rows: with Loop mode off the start without a number, then a row per move. */
const rowsOff = () => [gs.path[0]?.sourceRegion ?? 'Menu', ...gs.path.filter((e) => e.type === 'regionMove')].map((e, i) => (i === 0 ? { name: e, uid: 1 } : { name: e.destinationRegion, uid: i + 1, instanceNumber: e.instanceNumber }));
/** As `loops/drawnWay.js` gives them. */
const rowsOn = () => rowsOff().map((r, i) => ({ instanceNumber: 1, ...r, block: {}, ...(i === 0 ? { begins: true } : {}) }));
async function click(uid, rows = gs.isLoopModeActive ? rowsOn() : rowsOff()) {
  let press;
  RegionBlockBuilder.prototype.setupTrimPathButton.call({ regionUI: { visitedRegions: rows } }, { addEventListener: (_n, f) => { press = f; } }, [rows.find((r) => r.uid === uid).name], uid);
  press({ preventDefault() {}, stopPropagation() {} });
  await vi.dynamicImportSettled();
  await new Promise((r) => { setTimeout(r, 0); });
}
const now = () => `${gs.path.map((e) => e.destinationRegion ?? `.${e.locationName}`).join(' ')} | ${gs.getCurrentRegion()}`;

describe('Loop mode off', () => {
  it.each([
    [['A', 'B'], 1, ' | Menu'], [['A', 'B', 'Menu'], 1, ' | Menu'], [['A', 'Menu', 'A', 'B'], 1, ' | Menu'],
    [['A', 'Menu', 'A', 'B'], 3, 'A Menu | Menu'], [['A', 'Menu', 'A', 'Menu', 'B'], 5, 'A Menu A Menu | Menu'], [['A', 'Menu', 'A', 'B'], 2, 'A | A'], [['A', 'B', 'A', 'B'], 4, 'A B A | A'],
  ])('Menu %j, block %i: %s', async (route, uid, want) => {
    walk('Menu', ...route);
    await click(uid);
    expect(now()).toBe(want);
  });

  it('a later block tells by which exit the path came in, so the game puts the player at that door; the first block tells none', async () => {
    const told = [];
    subs.get('gameState:regionChanged').push((d) => told.push([d.newRegion, d.exitName ?? null, d.sourceRegion ?? null]));
    walk('Menu', 'A', 'B', 'C', 'B', 'A');
    told.length = 0;
    await click(5);
    expect(told[0]).toEqual(['B', 'C>B', 'C']);
    walk('A', 'C');
    told.length = 0;
    await click(3);
    expect(told[0]).toEqual(['B', 'A>B', 'A']);
    told.length = 0;
    await click(1);
    expect(told[0]).toEqual(['Menu', null, null]);
  });

  it('the first room of a world that begins past its menu is no declared start, and is cut back to as well', async () => {
    walk('X', 'A', 'X', 'B');
    await click(1);
    expect(now()).toBe(' | X');
    expect(shown).toEqual(['X alone']);
  });

  it('the start is drawn alone after the cut; an empty path without a cut, as at a load, draws nothing', async () => {
    walk('Menu', 'A', 'B');
    expect(shown).toEqual(['A', 'B']);
    gs.reset();
    gs.clearPath();
    expect(shown).toEqual(['A', 'B']);
    walk('Menu', 'A', 'B');
    await click(1);
    expect(shown).toEqual(['Menu alone']);
  });

  it('nothing to cut: nobody is moved and nobody is asked', async () => {
    gs.setCurrentRegion('A');
    moved.length = 0;
    await click(1);
    expect([now(), moved, asked]).toEqual([' | A', [], []]);
  });
});

describe('Loop mode on', () => {
  beforeEach(() => gs.setLoopModeActive(true));

  it.each([[['A', 'B'], 1, 0], [['A', 'Menu', 'B'], 1, 0], [['A', 'Menu', 'B'], 3, 2], [['A', 'B'], 2, 1]])('Menu %j, block %i: %i entries stay, nobody is moved by the cut', async (route, uid, left) => {
    walk('Menu', ...route);
    await click(uid);
    expect([gs.path.length, gs.getCurrentRegion(), moved]).toEqual([left, 'Menu', []]);
    expect(asked).toEqual([[...Array(route.length).keys()].slice(left)]);
  });

  it('checks in the start\'s block go too, and Cancel changes nothing', async () => {
    gs.addLocationCheck('c', 'Menu');
    walk('Menu', 'A', 'B');
    reply = false;
    await click(1);
    expect(now()).toBe('.c A B | Menu');
    reply = true;
    await click(1);
    expect([now(), asked]).toEqual([' | Menu', [[0, 1, 2], [0, 1, 2]]]);
  });

  it('a queue that begins in a room that is no declared start', async () => {
    gs.setQueueStartRule({ start: () => 'X' });
    walk('X', 'A');
    await click(1);
    expect(gs.path).toEqual([]);
  });

  it('a block without the mark is none the queue begins with, though no move leads into it', async () => {
    walk('Menu', 'A', 'B');
    await click(2, [{ name: 'Menu', uid: 1, instanceNumber: 1, block: {}, begins: true }, { name: 'C', uid: 2, instanceNumber: 1, block: {} }]);
    expect(gs.path).toHaveLength(2);
  });
});

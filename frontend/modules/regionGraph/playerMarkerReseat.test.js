/**
 * ⛓ THE PLAYER MARKER FOLLOWS EVERY LAYOUT. The marker is a LOCKED node: no layout moves it. Every layout run therefore
 * ends by putting it back at its usual place at the player's region (`onLayoutSettled`), not only the first run and
 * the Direction-aware one. Left behind by a Re-layout, it could lie on another region and take that region's taps.
 *
 * On the panel's vendored Cytoscape, headless, through the real `startLayout` → settle → `onLayoutSettled` →
 * `updatePlayerLocation`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const published = vi.hoisted(() => []);
const start = vi.hoisted(() => ({ regions: ['Menu'] }));
vi.mock('./index.js', () => ({
  getNodeLabelProvider: () => null,
  getEdgeVisibilityFilter: () => null,
  getAccessibilityVisibilityFilter: () => null,
  getModuleEventBus: () => ({ publish: (name) => published.push(name) }),
  moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
  stateManagerProxySingleton: {
    getStaticData: () => null,
    getLatestStateSnapshot: () => ({}),
    getStartRegions: () => start.regions,
  },
  getLastRawJsonData: () => null,
}));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({ default: { isRegionDiscovered: () => true } }));

const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { NavigationManager } = await import('./navigationManager.js');
const { viewRegions } = await import('./regionsView.js');
const { startLayout, whenLayoutSettled } = await import('./layoutRun.js');
const { groupNodeId, GROUP_CLASS, MERGED_CLASS } = await import('./subRegionGroups.js');
const { loadCytoscape } = await import('./regionGraphElements.testkit.js');

const GROUP = groupNodeId('Castle');
const HOME = { Menu: { x: 0, y: 0 }, Town: { x: 200, y: 0 }, Cave: { x: 400, y: 0 }, [GROUP]: { x: 600, y: 0 } };
/** Town lands where the marker of a player in Town stood before (200 + 30, 0 - 30) and Cave takes its place. */
const MOVED = { Menu: { x: 50, y: 900 }, Town: { x: -300, y: 500 }, Cave: { x: 230, y: -30 }, [GROUP]: { x: 80, y: -700 } };

function makeUi(region) {
  const cy = loadCytoscape()({ headless: true, styleEnabled: true });
  for (const [id, position] of Object.entries(HOME)) {
    const merged = id === GROUP;
    cy.add({ data: { id, ...(merged ? { merged: true, groupKey: 'Castle', members: ['Castle Hall', 'Castle Yard'] } : {}) },
      classes: merged ? `${GROUP_CLASS} ${MERGED_CLASS}` : 'region', position: { ...position } });
  }
  cy.add({ data: { id: 'menu-town', source: 'Menu', target: 'Town', exitName: 'Road' } });
  const ui = {
    cy, region, currentPath: [], coloured: 0, runs: 0,
    mergedNodeOf: new Map([['Castle Hall', GROUP], ['Castle Yard', GROUP]]),
    saveNodePositions() {}, updateStatus() {},
    dataManager: { reseatLocationNodes() {}, onStateUpdate: () => { ui.coloured += 1; } },
    getCurrentPlayerLocation: () => ui.region,
  };
  const gim = new GraphInteractionManager(ui);
  const nav = new NavigationManager(ui);
  ui.highlightCurrentRegion = (r) => gim.highlightCurrentRegion(r);
  ui.updatePlayerLocation = (r) => nav.updatePlayerLocation(r);
  ui.onLayoutSettled = () => gim.onLayoutSettled();
  cy.on('layoutstart', () => { ui.runs += 1; });
  return ui;
}
const layout = (positions, extra = {}) => ({ name: 'preset', positions: (n) => positions[n.id()], animate: false, fit: false, ...extra });
const marker = (ui) => ui.cy.getElementById('player');

beforeEach(() => { published.length = 0; start.regions = ['Menu']; });

describe('⛓ the player marker is re-seated when a layout finishes', () => {
  it('a later layout moves the region away: the marker follows it, and lies on no other region', () => {
    const ui = makeUi('Town');
    ui.updatePlayerLocation('Town');
    expect(marker(ui).position()).toEqual({ x: 230, y: -30 });
    startLayout(ui, layout(MOVED));
    expect(ui.cy.getElementById('Cave').position()).toEqual({ x: 230, y: -30 }); // where the old marker stood
    expect(marker(ui).position()).toEqual({ x: -270, y: 470 });
    expect(marker(ui).length).toBe(1);
    expect(marker(ui).locked()).toBe(true);
    expect(ui.cy.nodes('.current').map((n) => n.id())).toEqual(['Town']);
  });

  it('an animated layout too, once its nodes have landed', async () => {
    const ui = makeUi('Town');
    ui.updatePlayerLocation('Town');
    startLayout(ui, layout(MOVED, { animate: true, animationDuration: 60 }));
    await whenLayoutSettled(ui);
    expect(marker(ui).position()).toEqual({ x: -270, y: 470 });
  });

  it('a player who came in by an exit: the marker goes back to its place on that connection', () => {
    const ui = makeUi('Town');
    ui.currentPath = [{ destinationRegion: 'Menu' }, { destinationRegion: 'Town', exitUsed: 'Road' }];
    startLayout(ui, layout(HOME));
    ui.updatePlayerLocation('Town');
    expect(marker(ui).position()).toEqual({ x: 170, y: 0 });
    startLayout(ui, layout(MOVED));
    const { x, y } = marker(ui).position(); // 85 % of the way from Menu to Town
    expect(x).toBeCloseTo(50 + (-300 - 50) * 0.85, 6);
    expect(y).toBeCloseTo(900 + (500 - 900) * 0.85, 6);
  });

  it('a player inside a merged node: the marker follows the node that draws the region', () => {
    const ui = makeUi('Castle Yard');
    ui.updatePlayerLocation('Castle Yard');
    startLayout(ui, layout(MOVED));
    expect(marker(ui).position()).toEqual({ x: 110, y: -730 });
    expect(ui.cy.nodes('.current').map((n) => n.id())).toEqual([GROUP]);
  });

  it('it only re-seats: no event, no change to the player or the path, no second layout', () => {
    const ui = makeUi('Town');
    ui.currentPath = [{ destinationRegion: 'Menu' }, { destinationRegion: 'Town', exitUsed: 'Road' }];
    const path = structuredClone(ui.currentPath);
    ui.updatePlayerLocation('Town');
    startLayout(ui, layout(MOVED));
    expect(published).toEqual([]);
    expect(ui.region).toBe('Town');
    expect(ui.currentPath).toEqual(path);
    expect(ui.runs).toBe(1);
    expect(ui.coloured).toBe(0); // the first placement's recolour does not repeat
  });

  it('the first placement works as before: placed once, the nodes recoloured, the pending region cleared', () => {
    const ui = makeUi('Town');
    ui.initialPlayerRegion = 'Town';
    startLayout(ui, layout(MOVED));
    expect(marker(ui).position()).toEqual({ x: -270, y: 470 });
    expect(ui.initialPlayerRegion).toBe(null);
    expect(ui.coloured).toBe(1);
  });

  it('with regions held in view (regionsView.js): the marker follows AND the view ends on the regions', async () => {
    const ui = makeUi('Town');
    ui.cy.width = () => 800;
    ui.cy.height = () => 600;
    ui.updatePlayerLocation('Town');
    viewRegions(ui, ['Town']);
    startLayout(ui, layout(MOVED, { fit: true }));
    expect(marker(ui).position()).toEqual({ x: -270, y: 470 });
    await vi.waitFor(() => expect(ui.cy.animated()).toBe(false), { timeout: 3000 });
    const { x, y } = ui.cy.getElementById('Town').renderedPosition();
    expect([Math.round(x), Math.round(y)]).toEqual([400, 300]); // Town alone, in the middle: not the fit of everything
    expect(marker(ui).position()).toEqual({ x: -270, y: 470 });
  });

  it('no player region yet: no marker and no throw', () => {
    const ui = makeUi(null);
    startLayout(ui, layout(MOVED));
    expect(marker(ui).length).toBe(0);
  });
});

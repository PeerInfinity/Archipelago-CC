// ⛓ lab-moving-hazards (⚖ the maintainer 2026-12-24) — the in-app row for THE LAB'S TOOL "MOVING HAZARD", PLAYED: `procgen_maze` AP_1 is
// loaded, the Maze Room panel stands in its first room, and its button "Edit in Maze Lab ▸" opens that room in the hosted lab (on the
// row's OWN database). The tool places a hazard that goes back and forth over two free tiles; a wall on one of them is refused; CLOSE.
// In the Maze Room panel a key press moves the hazard. Reset Player starts the visit again with the hazard back at its start, and the
// next press moves it again. Erase then takes the hazard out, through the same door.
//
// ⛓ The row SETS its own state (⚖): the world, the frame and the database are put back at the end.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getPanelInstance as mazePanelInstance } from '../../mazeRoom/index.js';
import { changedText, openInLabText } from '../../mazeRoom/mazeLoadedRoomDoor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-moving-hazard-tool';
const WAIT = 20000;
const PRESET = './presets/procgen_maze/AP_1/AP_1_rules.json';
const json = (v) => JSON.stringify(v);

/** Two free tiles beside each other, as far from the player as the room allows: the first one, and which way the second lies. */
export function freePair(world, player) {
  const things = [world.entrance, ...['exits', 'items', 'obstacles', 'blocks', 'buttons'].flatMap((k) => [...(world[k]?.values() ?? [])]
    .map((v, i) => (typeof v === 'object' ? v : (([x, y]) => ({ x: +x, y: +y }))([...world[k].keys()][i].split(',')))))];
  const free = (x, y) => x < world.width && y < world.height && world.tiles[y * world.width + x] === 0 && !things.some((t) => t.x === x && t.y === y);
  const far = ({ x, y }) => Math.abs(x - player.x) + Math.abs(y - player.y);
  const pairs = [];
  for (let y = 0; y < world.height; y += 1) {
    for (let x = 0; x < world.width; x += 1) {
      for (const [dir, dx, dy] of [['E', 1, 0], ['S', 0, 1]]) {
        const to = { x: x + dx, y: y + dy };
        if (free(x, y) && free(to.x, to.y)) pairs.push({ from: { x, y }, to, dir, far: Math.min(far({ x, y }), far(to)) });
      }
    }
  }
  return pairs.sort((a, b) => b.far - a.far)[0] ?? null;
}

/**
 * `body` in the first room of `PRESET`, which the Maze Room panel plays, with the hosted lab on the row's own database; then
 * everything is put back. `body` gets the panel, the room's name and what a person does: open, click, choose, close.
 */
export async function inPlayedRoomAndLab(tc, rowId, body) {
  const dbName = dbNameOf(rowId);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  let folded = [];
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  const holds = async (label, test) => {
    const ok = !!await tc.pollForCondition(test, label, WAIT, 50);
    if (!ok) tc.log(`${label}: the lab says "${status()}"`, 'warn');
    tc.reportCondition(label, ok);
    return ok;
  };
  try {
    clearCaches();
    await startRowDb(tc, dbName);
    lab.iframe.src = `${bootSrc}&libraryDb=${encodeURIComponent(dbName)}`;
    if (!await tc.pollForCondition(() => {
      try {
        return win()?.location?.search?.includes(`libraryDb=${dbName}`) && win().document.readyState === 'complete' && !!doc()?.getElementById('labSetPalette');
      } catch { return false; }
    }, 'the maze lab frame reloaded on the row\'s database', 60000, 100)) {
      tc.reportCondition('the maze lab frame reloaded on the row\'s database', false);
      return tc.getOverallResult();
    }

    // ── the Maze Room panel in the world's first room ──
    await ctx.loadRulesPath(PRESET);
    await tc.stateManager.pingWorker?.(`${rowId}-load`, 5000);
    const gs = getGameStateSingleton();
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
    const { getLastRawJsonData } = await import('../../stateManager/index.js');
    const room = Object.keys(getLastRawJsonData()?.rawJsonData?.preset_sidecars?.['1'] ?? {})[0] ?? null;
    window.eventDispatcher?.publish(rowId, 'user:regionMove', { sourceRegion: gs.getCurrentRegion?.() ?? null, targetRegion: room, exitName: null }, { initialTarget: 'bottom' });
    const panel = await tc.pollForValue(() => {
      const p = mazePanelInstance();
      return p?.currentRegionId === room && p.world?.tiles?.length > 0 && p.state && p.externalInventory !== null
        && p.loadedRoomForLab?.()?.rules?.preset_sidecars ? p : null;
    }, `the Maze Room panel stands in ${room}`, WAIT, 100);
    tc.reportCondition(`the Maze Room panel stands in ${room}`, !!panel);
    if (!panel) return tc.getOverallResult();
    const { world } = panel;

    folded = ['edit', 'play'].filter((s) => !panel.expandedSections.has(s)); // where its two buttons are
    for (const s of folded) panel.expandedSections.add(s);
    panel.render();
    const says = () => panel.rootElement.querySelector('.maze-room-lab-text')?.textContent ?? null;
    const click = ({ x, y }) => {
      const canvas = doc().getElementById('canvas');
      const r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new (win().MouseEvent)('click', {
        bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / world.width, clientY: r.top + ((y + 0.5) * r.height) / world.height,
      }));
    };
    const openInLab = async () => {
      panel.rootElement.querySelector('.maze-room-edit-in-lab').click();
      return holds(`${room} is open in the lab`, () => S()?.openRoom === 0 && S()?.mounted === true && S()?.openRoomOps === 0);
    };
    const close = async () => {
      doc().getElementById('editRoomClose').click();
      await tc.pollForCondition(() => says() !== openInLabText(room), 'the panel answered the close', WAIT, 50);
      tc.assertEqual('the panel says that the room has the changes', changedText(room), says());
      await holds('the Maze Room panel is in front again', () => panel.rootElement.getClientRects().length > 0);
    };
    const palette = (type) => doc().querySelector(`#labSetPalette button[data-type="${type}"]`).click();

    const box = () => doc().getElementById('labSetFeatureTools');
    const field = (name) => box().querySelector(`select[data-feature="${name}"], input[data-feature="${name}"]`);
    const choose = (name, label) => {
      const el = field(name);
      el.value = el.options ? [...el.options].find((o) => o.textContent === label).value : label;
      el.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    };
    const tool = (label) => [...box().querySelectorAll('button')].find((b) => b.textContent.includes(label)).click();
    await body({ panel, room, world, doc, S, status, holds, click, openInLab, close, palette, box, field, choose, tool });
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
  } finally {
    for (const s of folded) mazePanelInstance()?.expandedSections.delete(s);
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

const testMazeLabMovingHazardTool = (tc) => inPlayedRoomAndLab(tc, ROW_ID, async ({ panel, room, world, S, status, holds, click, openInLab, close, palette, box, field, choose, tool }) => {
  const lane = freePair(world, panel.state.player_pos);
  tc.reportCondition(`premise: ${room} has no hazard, and two free tiles beside each other`, !!lane && !world.hazards?.length);
  if (!lane) return;

  // ── the tool ──
  if (!await openInLab()) return;
  tool('Moving hazard');
  if (!await holds('the tool shows its list', () => !!field('hazardPath'))) return;
  choose('hazardPath', '2 tiles, back and forth');
  choose('hazardGoes', lane.dir);
  tc.reportCondition('the sentence under the list', box().textContent.includes('Hazards stand still when you walk here in the lab. They move when you play the room.'));
  click(lane.from);
  const [a, b] = [lane.from, lane.to].map(({ x, y }) => `(${x},${y})`);
  await holds('the hazard is placed', () => S()?.openRoomOps === 1 && status().includes(`Placed a moving hazard at ${a}. It goes to ${b} and back.`));
  palette('wall');
  click(lane.to);
  await holds('a wall on its path is refused', () => status().includes(`${b} is on the path of the moving hazard at ${a}, so nothing can be put there.`));
  tc.assertEqual('…and the room has the one edit', 1, S()?.openRoomOps);
  await close();

  // ── played ──
  const phase = () => panel.world.hazards?.[0]?.phase ?? null;
  const at = () => { const h = panel.world.hazards?.[0]; return h ? json(h.tiles[h.phase % h.tiles.length]) : null; };
  const wait = () => panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  tc.assertEqual('the room played has the hazard, at its start', `0 ${json(lane.from)}`, `${phase()} ${at()}`);
  wait();
  tc.assertEqual('a key press moves it', `1 ${json(lane.to)}`, `${phase()} ${at()}`);
  panel.rootElement.querySelector('.maze-room-reset-player-btn').click();
  tc.assertEqual('Reset Player starts the visit again, the hazard is back at its start', `${json({ x: world.entrance.x, y: world.entrance.y })} 0 ${json(lane.from)}`,
    `${json({ x: panel.state.player_pos.x, y: panel.state.player_pos.y })} ${phase()} ${at()}`);
  wait();
  tc.assertEqual('the next press moves it again', `1 ${json(lane.to)}`, `${phase()} ${at()}`);

  // ── Erase, from the path's other tile ──
  if (!await openInLab()) return;
  palette('erase');
  click(lane.to);
  await holds('Erase takes the whole hazard', () => S()?.openRoomOps === 1 && status().includes(`Erased moving hazard at ${a}.`));
  await close();
  tc.assertEqual('the room played has no hazard any more', 0, panel.world.hazards?.length ?? 0);
});

registerTest({
  id: ROW_ID,
  name: 'Maze panel → the lab\'s "Moving hazard" tool: a placed hazard moves when the room is played, and Erase takes it out',
  description: 'procgen_maze AP_1 loaded, its first room opened by "Edit in Maze Lab ▸" on the row\'s own database. The tool places a hazard on two free tiles, '
    + 'a wall on its path is refused, CLOSE; in the Maze Room panel each key press moves the hazard, and Reset Player puts it back at its start. '
    + 'Then Erase takes it out through the same door. The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabMovingHazardTool,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

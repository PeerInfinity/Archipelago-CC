// ⛓ lab-nes-changed-rooms (⚖ the maintainer 2026-12-24, 70f7bc50) — the in-app row for THE NES VIEW IN A ROOM CHANGED IN THE MAZE LAB:
// `procgen_maze` AP_1's first room is open in the hosted lab (on the row's OWN database) with a wall opened, and the NES view starts
// before CLOSE. The running ROM still has the wall, and a line says so; after Build ROM the player walks through the new way. An exit
// placed at a second visit leads nowhere: the JS view, with the reason and where it comes from.
//
// ⛓ The row SETS its own state (⚖): Loop mode off, the view, the world, the frame and the database; all are put back at the end.
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import panelManager from '../../../app/core/panelManager.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { inPlayedRoomAndLab } from './labMazeMovingHazardTests.js';
import { nesViewFor, padReleased, placeIn, walkKeys, withView } from './nesMazePanelTests.js';

const ROW_ID = 'nes-maze-changed-room';
const GAME = 'Procgen Maze';
const KEYS = [['ArrowUp', 0, -1], ['ArrowRight', 1, 0], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0]];

/** A wall between two floor cells, and the keys to it, into it and out on its other side: `{wall, to, into, out}`, each key `[key, cell]`. */
export function wayToOpen(world, start) {
  const cell = (k) => k.split(',').map(Number);
  const isWall = ([x, y]) => x < 0 || y < 0 || x >= world.width || y >= world.height || world.tiles[y * world.width + x] !== 0;
  const exits = new Set([...world.exits.values()].map((e) => `${e.x},${e.y}`));
  const from = (k) => KEYS.map(([key, dx, dy]) => [key, `${cell(k)[0] + dx},${cell(k)[1] + dy}`]);
  const ways = new Map([[`${start.x},${start.y}`, []]]);
  for (const k of ways.keys()) for (const [key, to] of from(k)) if (!isWall(cell(to)) && !exits.has(to) && !ways.has(to)) ways.set(to, [...ways.get(k), [key, to]]);
  for (const [k, to] of ways) for (const into of from(k)) {
    const [x, y] = cell(into[1]);
    if (!isWall([x, y]) || x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 1) continue;
    const out = from(into[1]).find(([, n]) => n !== k && ways.has(n));
    if (out) return { wall: { x, y }, to, into, out };
  }
  return null;
}

const nesPlaysAChangedRoom = (tc) => withView(tc, 'js', () => inPlayedRoomAndLab(tc, ROW_ID, async ({ panel, room, world, doc, S, holds, click, openInLab, close, palette, tool }) => {
  const gs = getGameStateSingleton();
  if (gs.isLoopModeActive) gs.setLoopModeActive(false);
  /** The view a region load brings now. */
  const show = async (view) => { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); await panel.syncView(); };
  const way = wayToOpen(world, panel.state.player_pos);
  tc.reportCondition(`premise: ${room} has a wall between two floor cells`, !!way);
  if (!way) return;

  // ── a wall opened in the lab; the NES view starts before CLOSE ──
  if (!await openInLab()) return;
  palette('floor');
  click(way.wall);
  if (!await holds('the wall is open in the lab', () => S()?.openRoomOps === 1)) return;
  await panelManager.ensurePanel('mazeRoomPanel');
  await show('nes');
  if (!await nesViewFor(tc, GAME)) { tc.reportCondition('the NES view is up', false); return; }
  const view = panel._nesView;
  const line = () => panel.rootElement.querySelector('.nes-maze-changed')?.textContent ?? null;
  tc.assertEqual('no line before CLOSE', '', line());
  doc().getElementById('editRoomClose').click();
  await holds('the line under the NES screen says that the ROM is older than the change',
    () => line() === `You changed "${room}" after this ROM was built. Press Build ROM to play it.`);
  if (!await holds('the Maze Room panel is in front again', () => panel.rootElement.getClientRects().length > 0)) return;
  if (!await walkKeys(tc, 'nes', 'up to the wall', way.to)) return;
  const inFront = placeIn(panel);
  for (const type of ['keydown', 'keyup']) {
    panel.rootElement.dispatchEvent(new KeyboardEvent(type, { key: way.into[0], bubbles: true }));
    await padReleased(tc, panel);
  }
  tc.assertEqual('the running ROM still has the wall', inFront, placeIn(panel));

  // ── Build ROM: through the way opened in the lab ──
  panel.rootElement.querySelector('.nes-maze-build').click();
  await holds('Build ROM says that the ROM has the changes', () => !view.building && view.message.startsWith('Built ') && view.message.endsWith(' It has your changes from the maze lab.'));
  tc.assertEqual('…and the line is gone', '', line());
  if (!await walkKeys(tc, 'nes', 'through the way opened in the lab', [...way.to, way.into, way.out])) return;

  // ── an exit placed in the lab leads nowhere: the JS view, and why ──
  await show('js');
  if (!await openInLab()) return;
  tool('Exit (interior)');
  click(way.wall);
  if (!await holds('the exit is placed', () => S()?.openRoomOps === 1)) return;
  await close();
  await show('nes');
  tc.assertEqual('the JS view is up', null, panel._nesView);
  const said = panel._nesNotice ?? '';
  tc.reportCondition(`the panel says why, and that it comes from the lab: "${said}"`, said.startsWith(`NES view unavailable (exit ${room}/`)
    && said.endsWith(' leads nowhere); showing the JS view. This comes from your changes in the maze lab.') && panel.rootElement.textContent.includes(said));
}));

registerTest({
  id: ROW_ID,
  name: 'Maze panel, NES view: a wall opened in the maze lab is open in the ROM after Build ROM, and an exit placed there brings back the JS view',
  description: 'procgen_maze AP_1, its first room opened by "Edit in Maze Lab ▸" on the row\'s own database and a wall opened. The NES view starts, then CLOSE: a '
    + 'line says that the room was changed after this ROM was built, and the wall still stands. After Build ROM the player walks through it. Then an exit is '
    + 'placed in the lab: the JS view, with the reason and where it comes from. View, frame and world are put back, the database deleted.',
  testFunction: nesPlaysAChangedRoom,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

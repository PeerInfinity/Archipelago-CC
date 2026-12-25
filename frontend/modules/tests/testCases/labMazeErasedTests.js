// ⛓ lab-erased-stays-erased (⚖ the maintainer 2026-12-24) — the in-app row for WHAT A PERSON ERASES IN THE LAB, PLAYED: the first room of
// `procgen_maze` AP_1 gets a block and a one-sided lock beside it through "Edit in Maze Lab ▸". In a second visit the block, the only one,
// is erased and a wall is put in its place; in a third the lock is erased and the wall taken away again. After each CLOSE the room played is as it was left.
import { registerTest } from '../testRegistry.js';
import { freePair, inPlayedRoomAndLab } from './labMazeMovingHazardTests.js';

const ROW_ID = 'maze-lab-erased-stays-erased';
const ITEM = 'Shield';

const testMazeLabErasedStaysErased = (tc) => inPlayedRoomAndLab(tc, ROW_ID, async ({ panel, room, world, S, status, holds, click, openInLab, close, palette, field, choose, tool }) => {
  const pair = freePair(world, panel.state.player_pos);
  const counts = () => ['blocks', 'entryGates', 'obstacles'].map((k) => panel.world[k]?.size ?? 0);
  const [, , before] = counts();
  tc.reportCondition(`premise: ${room} has no block and no lock, and two free tiles beside each other`, !!pair && counts()[0] === 0 && counts()[1] === 0);
  if (!pair) return;
  const { from: block, to: lock } = pair;
  const tile = ({ x, y }) => panel.world.tiles[y * panel.world.width + x];
  const at = ({ x, y }) => `(${x},${y})`;

  // ── a block, and a lock that opens from the block's side ──
  if (!await openInLab()) return;
  palette('block');
  click(block);
  await holds('the block is placed', () => S()?.openRoomOps === 1);
  tool('One-sided lock');
  choose('lockItem', 'Other item…');
  choose('lockItemOther', ITEM);
  choose('lockSide', pair.dir === 'E' ? 'W' : 'N');
  click(lock);
  await holds('the lock is placed', () => S()?.openRoomOps === 2 && status().includes(`Placed a one-sided lock at ${at(lock)}. It opens with ${ITEM}`));
  await close();
  const [blocks, gates, obstacles] = counts();
  tc.reportCondition('the room played has the block and the lock', blocks === 1 && gates > 0 && obstacles === before + 1);

  // ── the only block, erased, and a wall in its place ──
  if (!await openInLab()) return;
  palette('erase');
  click(block);
  await holds('the block is erased', () => S()?.openRoomOps === 1 && status().includes(`Erased block at ${at(block)}.`));
  palette('wall');
  click(block);
  await holds('a wall is put there', () => S()?.openRoomOps === 2);
  await close();
  tc.assertEqual('the room played has no block, and still the lock', `0 ${gates} ${before + 1}`, counts().join(' '));
  tc.assertEqual('…and the wall', 1, tile(block));

  // ── the only lock, erased, and the wall beside it taken away ──
  if (!await openInLab()) return;
  palette('erase');
  click(lock);
  await holds('the lock is erased', () => S()?.openRoomOps === 1 && status().includes(`at ${at(lock)}.`));
  palette('floor');
  click(block);
  await holds('the wall is taken away', () => S()?.openRoomOps === 2);
  await close();
  tc.assertEqual('the room played has no lock any more, and nothing it kept shut', `0 0 ${before}`, counts().join(' '));
  tc.assertEqual('…and no wall', 0, tile(block));
});

registerTest({
  id: ROW_ID,
  name: 'Maze panel → "Edit in Maze Lab ▸": the last block and the last one-sided lock, erased, stay away after CLOSE',
  description: 'procgen_maze AP_1 loaded, its first room opened by "Edit in Maze Lab ▸" on the row\'s own database. A block and a one-sided lock are placed, CLOSE; '
    + 'the block is erased and a wall put in its place, CLOSE; the lock is erased and the wall taken away, CLOSE. After each, the room played is as it was left. '
    + 'The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabErasedStaysErased,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ lab-close-once (⚖ the maintainer 2026-12-25) — A ROOM WITH TWO BLOCKS keeps its edit and its rules when it is closed: the panel shows the
// rules a new search finds, after each of two visits that change one thing. ⛔ MUTANTS (`mazeKeptSearch.js`): the blocks or the tiles left out of the
// key, or a Map written into it as nothing → the rules after the second visit are the first one's: red.
const BLOCKS_ROW_ID = 'maze-lab-two-blocks-close';

const testMazeLabTwoBlocksClose = (tc) => inPlayedRoomAndLab(tc, BLOCKS_ROW_ID, async ({ panel, room, world, S, holds, click, openInLab, close, palette }) => {
  const { extractPathsAndObstacles } = await import(/* @vite-ignore */ new URL('./modules/mazeRoom/mazeRoomEngine.js', document.baseURI).href);
  const pair = freePair(world, panel.state.player_pos);
  tc.reportCondition(`premise: ${room} has no block, and two free tiles beside each other`, !!pair && (panel.world.blocks?.size ?? 0) === 0);
  if (!pair) return;
  const { from, to } = pair;
  const key = ({ x, y }) => `${x},${y}`;
  const blocks = () => [...panel.world.blocks.keys()].sort().join(' ');
  /** The rules the panel shows are those of a new search of the room it plays. */
  const rulesAreNew = (label) => {
    const plain = ({ exits, locations }) => JSON.stringify([exits, locations]);
    tc.assertEqual(`${label}: the panel's rules are the room's`, plain(extractPathsAndObstacles(panel.world)), plain(panel._rulesReadoutData().extracted));
  };

  if (!await openInLab()) return;
  palette('block');
  click(from);
  click(to);
  if (!await holds('two blocks are placed', () => S()?.openRoomOps === 2)) return;
  await close();
  tc.assertEqual('the room played has the two blocks', [from, to].map(key).sort().join(' '), blocks());
  rulesAreNew('two blocks');

  if (!await openInLab()) return;
  palette('erase');
  click(to);
  palette('wall');
  click(to);
  if (!await holds('one block is a wall now', () => S()?.openRoomOps === 2)) return;
  await close();
  tc.assertEqual('the room played has the other block', key(from), blocks());
  tc.assertEqual('…and the wall', 1, panel.world.tiles[to.y * panel.world.width + to.x]);
  rulesAreNew('one block and a wall');
});

registerTest({
  id: BLOCKS_ROW_ID,
  name: 'Maze panel → "Edit in Maze Lab ▸": a room with two blocks keeps its edit and its rules after CLOSE',
  description: 'procgen_maze AP_1 loaded, its first room opened by "Edit in Maze Lab ▸" on the row\'s own database. Two blocks are placed, CLOSE; one is erased and a '
    + 'wall put in its place, CLOSE. After each, the room played is as it was left, and the rules the panel shows are those of a new search. '
    + 'The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabTwoBlocksClose,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

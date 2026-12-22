// ⛓ lab-world-reload (⚖ the maintainer 2026-12-21) — the in-app row for A CHANGED WORLD THAT GOES ON WORKING: the hosted maze lab on the
// row's OWN database (asserted absent) and a world of a level set and a maze library. One Seedling room is edited in the real Seedling
// page and closed; the next one still opens, is edited and closed; the downloaded file loads again with both edits, and its rooms
// open. Then the same with a change in the maze part only. ⛔ MUTANTS: `openForeignRoomAt` hands the held set over with its old stamp →
// the second room does not open; `worldDownloadMembers` keeps the parts' old ids → the file is not loaded again.
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after the row for the person's own work.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { worldRig } from './labMazeWorldRig.js';

const ROW_ID = 'maze-lab-changed-world-loads-again';

const testChangedWorldLoadsAgain = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'world_reload', name: 'world reload row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, clickCell, doc, ops }) => {
  const { zip, levels, set, wait, load, openSeedling, tiles, paint, closeSeedling, download } = await worldRig(tc, { library, doc },
    ({ emptyLevel, buildLevelSet }) => buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'world-reload', link: true }).set);
  const MAZE_ROOM = levels.rooms.length; // the maze's one room comes after the level set's

  /* ── 1. a change in each Seedling room ── */
  if (!await load(zip, 'the lab holds the world')) return;
  const painted = [];
  for (const room of levels.rooms.keys()) {
    if (!await openSeedling(room, `Seedling room ${room} opens`)) return;
    const now = await paint(`Seedling room ${room} has one edit`);
    if (now === null || !await closeSeedling(`Seedling room ${room} is closed into the world`)) return;
    painted.push(now);
  }
  const changed = await download('the changed world is downloaded');
  if (!changed || !await load(changed, 'the downloaded world loads again')) return;
  for (const room of levels.rooms.keys()) {
    if (!await openSeedling(room, `loaded again: Seedling room ${room} opens`)) return;
    tc.assertEqual(`…with its edit (room ${room})`, painted[room], tiles());
    if (!await closeSeedling(`loaded again: Seedling room ${room} is closed`)) return;
  }

  /* ── 2. a change in the maze part only ── */
  if (!await load(zip, 'the lab holds the first world again')) return;
  const mazeRoom = async (label) => {
    doc().getElementById(`editSetRowOpen_${MAZE_ROOM}`).click();
    return wait(() => set().openRoom === MAZE_ROOM, label);
  };
  if (!await mazeRoom('the maze room opens')) return;
  doc().getElementById('labSetPalette').querySelector('button[data-type="wall"]').click();
  clickCell(2, 1);
  if (!await wait(() => ops() === 1, 'the maze room has one edit')) return;
  doc().getElementById('editRoomClose').click();
  if (!await wait(() => set().openRoom === null, 'the maze room is closed')) return;
  const mazeChanged = await download('the world with a changed maze room is downloaded');
  if (!mazeChanged || !await load(mazeChanged, 'maze change only: the downloaded world loads again')) return;
  if (!await openSeedling(0, 'maze change only: a Seedling room opens')) return;
  await closeSeedling('maze change only: the Seedling room is closed');
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab: a changed world goes on opening its Seedling rooms, and its download loads again with the edits',
  description: 'lab-world-reload (⚖ the maintainer 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent), a world of a '
    + 'level set and a maze library. Each Seedling room in turn is opened in the real Seedling page, painted and closed; the downloaded file '
    + 'loads again and every room opens with its edit. The same for a world changed in its maze room only. Frame put back; world reloaded; database deleted.',
  testFunction: testChangedWorldLoadsAgain,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

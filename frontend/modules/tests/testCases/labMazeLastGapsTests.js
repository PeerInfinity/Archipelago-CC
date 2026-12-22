// ⛓ lab-last-gaps (⚖ the maintainer 2026-12-22) — in-app rows for what the hosted maze lab says and shows when a world's Seedling room
// comes back: the hosted maze lab on the row's OWN database (asserted absent), and the real Seedling page in its frame.
// ⛓ The rows SET their own state (⚖), through `labMazeMechanismTests.inMazeLab`.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { worldRig } from './labMazeWorldRig.js';
import { namedRooms } from './labMazeWrongRoomTests.js';

const ENTRY = { category: 'Lab sets: maze', enabled: false }; // off by default — runs only in the test-substrates mode
const inWorld = (tc, rowId, libraryId, body) => inMazeLab(tc, {
  rowId, libraryId, name: `${libraryId}: a corridor`, rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, doc }) => {
  const rig = await worldRig(tc, { library, doc }, namedRooms(rowId));
  const at = (id) => doc().getElementById(id);
  await body({ ...rig, at, said: () => at('status').textContent });
});

const OTHERS_ROW = 'maze-lab-world-says-what-stays-behind';
const BACK = 'room 1 came back from the flash_seedling editor as ONE `replace-room`';
const UNCHANGED = 'room 1 came back UNCHANGED — the reader closed it with no edit, so no `replace-room` was minted (an op that changes nothing is not an edit)';
const GONE = '"second" is no longer in this world, so its edits were not saved.';
const OTHERS = 'Your other changes to its set were not taken into this world.';

// ⛔ MUTANTS: `takeForeignRoom` without `othersNotTaken` → the frame's other changes go without a word; the sentence always said → the plain
// CLOSE of case 1 says it too.
const testSaysWhatStaysBehind = (tc) => inWorld(tc, OTHERS_ROW, 'world_stays_behind', async (rig) => {
  const { zip, load, wait, openSeedling, paint, closeSeedling, framed, at, said } = rig;
  const inFrame = (id) => framed().document.getElementById(id);
  const rooms = () => framed().__editorEdit.set.rooms;
  /** Room 1 opened in a fresh world, `edit`ed or not, the frame's list changed by `list`, and CLOSE: what the lab says. */
  const close = async (label, { edit = true, list = null, meanwhile = null }) => {
    if (!await load(zip, `${label}: the lab holds the world`) || !await openSeedling(1, `${label}: the room opens`)) return null;
    if (edit && await paint(`${label}: it has one edit`) === null) return null;
    if (list && !await list()) return null;
    if (meanwhile) meanwhile();
    return await closeSeedling(`${label}: the room is closed`) ? said() : null;
  };
  const addRoom = async () => {
    const n = rooms();
    inFrame('editSetAddRoom').click();
    return wait(() => rooms() === n + 1, 'a room is added in the frame\'s own list');
  };
  const moveAndBack = async () => {
    const orderNow = () => framed().__editorEdit.set.openRoom;
    inFrame('editSetRowDown_1').click();
    if (!await wait(() => orderNow() === 2, 'the open room is moved down in the frame')) return false;
    inFrame('editSetRowUp_2').click();
    return wait(() => orderNow() === 1, '…and up again');
  };

  tc.assertEqual('only the room was edited: the line of before, and no more', BACK, await close('an edit', {}));
  tc.assertEqual('a room moved there and moved back: no more either', BACK, await close('moved and back', { list: moveAndBack }));
  tc.assertEqual('a room added there: said after the line', `${BACK}. Only the room came back. ${OTHERS}`, await close('an edit and an ADD', { list: addRoom }));
  tc.assertEqual('…also when the room itself has no edit', `${UNCHANGED}. Only the room came back. ${OTHERS}`, await close('an ADD alone', { edit: false, list: addRoom }));
  const remove = () => at('editSetRowRemove_1').click();
  tc.assertEqual('the room is gone from the world: only that the others were not taken', `${GONE} ${OTHERS}`, await close('gone, and an ADD', { list: addRoom, meanwhile: remove }));
  tc.assertEqual('…and without other changes the line of before', GONE, await close('gone', { meanwhile: remove }));
});

registerTest({
  id: OTHERS_ROW,
  name: 'Maze lab: a world says when it took only the room of the Seedling set that came back',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted maze lab on the row\'s own database (asserted absent), a world of Seedling rooms and a maze room. '
    + 'After CLOSE in the real Seedling page the lab says that the frame\'s other set changes were not taken, by exact text, and says nothing when there were none.',
  testFunction: testSaysWhatStaysBehind,
  ...ENTRY,
});

const DOORS_ROW = 'maze-lab-world-door-lists-after-close';

// ⛔ MUTANT: `takeForeignRoom` without `fillDoorSelects` → the lists of the box that connects two parts still offer the deleted door.
const testDoorListsAfterClose = (tc) => inWorld(tc, DOORS_ROW, 'world_door_lists', async ({ zip, load, wait, openSeedling, closeSeedling, clickAt, framed, at }) => {
  const DOOR = 'out_teleporter_64_64';
  const offered = (id) => [...at(id).options].map((o) => o.value);
  if (!await load(zip, 'the lab holds the world')) return;
  for (const [room, exit] of [['labDoorFromRoom', 'labDoorFromExit'], ['labDoorToRoom', 'labDoorToExit']]) {
    at(room).value = '1';
    at(room).dispatchEvent(new (at(room).ownerDocument.defaultView.Event)('change', { bubbles: true }));
    if (!await wait(() => offered(exit).includes(DOOR), `${exit} offers the door of "second"`)) return;
  }
  if (!await openSeedling(1, '"second" opens')) return;
  const w = framed();
  const tool = w.document.getElementById('genEditTool');
  tool.value = 'remove';
  tool.dispatchEvent(new w.Event('change', { bubbles: true }));
  const { width, height } = w.__editorEdit.level;
  clickAt(w.document.getElementById('canvas'), 4.5 / width, 4.5 / height);
  if (!await wait(() => w.__editorEdit.edits === 1, 'its door is deleted in the room') || !await closeSeedling('the room is closed')) return;
  for (const [room, exit] of [['labDoorFromRoom', 'labDoorFromExit'], ['labDoorToRoom', 'labDoorToExit']]) {
    tc.assertEqual(`${room} still names "second"`, '1', at(room).value);
    tc.reportCondition(`${exit} no longer offers it (${offered(exit).join(', ') || 'nothing'})`, !offered(exit).includes(DOOR));
  }
});

registerTest({
  id: DOORS_ROW,
  name: 'Maze lab: the lists for connecting two parts of a world know the doors of a room that came back',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted maze lab on the row\'s own database (asserted absent), a world of Seedling rooms and a maze room. '
    + 'A door deleted in the real Seedling page is gone from both exit lists right after CLOSE, without picking the room again.',
  testFunction: testDoorListsAfterClose,
  ...ENTRY,
});

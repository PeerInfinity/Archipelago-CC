// ⛓ lab-maze-wrong-room (⚖ the maintainer 2026-12-20, 2026-12-21) — the in-app row for A WORLD'S SEEDLING ROOM THAT IS SAVED INTO THE ROOM
// THAT WAS OPENED: the hosted maze lab on the row's OWN database (asserted absent) and a world of four Seedling rooms and a maze
// room. A room is painted in the real Seedling page while the world's list changes around it: another room is removed, that REMOVE is
// undone, the room itself is removed. The downloaded world shows which room was written. ⛔ MUTANTS: `foldForeignRoom` writes at the
// old number → the neighbour is painted; the doors aren't renumbered → the room's door leads elsewhere.
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after the row for a changed world.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { worldRig } from './labMazeWorldRig.js';

const ROW_ID = 'maze-lab-world-room-comes-back';
const NAMES = Object.freeze(['first', 'second', 'third', 'home']);

const testWorldRoomComesBack = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'world_room_back', name: 'world room row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, doc }) => {
  // ⛓ "second" has a door to "third", so a REMOVE of "first" moves both numbers. The game starts in "home", so the others can go
  const { zip, levels, wait, load, openSeedling, tiles, paint, closeSeedling, download, levelSetIn } = await worldRig(tc, { library, doc },
    ({ emptyLevel, buildLevelSet, stampLevelSetIdentity }) => {
      const door = { type: 'teleporter', x: 64, y: 64, attrs: { to: '2', playerx: '32', playery: '32', sign: '0' } };
      const { set } = buildLevelSet(NAMES.map((name, level) => {
        const record = emptyLevel({ level });
        return level === 1 ? { ...record, entities: [...(record.entities ?? []), door] } : record;
      }), { setId: 'world-room-back' });
      const home = NAMES.indexOf('home');
      return stampLevelSetIdentity({
        ...set, rooms: set.rooms.map((r, i) => ({ ...r, name: NAMES[i] })), start: { ...set.start, level: home }, menu_rooms: [home],
      });
    });
  const status = () => doc().getElementById('status')?.textContent ?? '';
  const rowCount = () => doc().querySelectorAll('[id^="editSetRowRemove_"]').length;
  const all = levels.rooms.length + 1; // the maze's one room comes after them
  const press = async (id, rooms, label) => {
    doc().getElementById(id).click();
    return wait(() => rowCount() === rooms, label);
  };
  const plain = JSON.stringify(levels.rooms[0].source.record.layers);
  /** `[name, painted, where its door leads]` of every Seedling room in the downloaded world. */
  const roomsNow = async (label, painted) => {
    const bytes = await download(label);
    if (!bytes) return null;
    return (await levelSetIn(bytes)).rooms.map(({ name, source: { record } }) => {
      const now = JSON.stringify(record.layers);
      const to = (record.entities ?? []).find((e) => e.type === 'teleporter')?.attrs.to;
      return [name, now === painted ? 'painted' : now === plain ? 'plain' : 'other', to === undefined ? null : Number(to)];
    });
  };
  /** Open Seedling room `room` and paint one tile; the painted tiles, or null. */
  const paintIn = async (room, label) => (await openSeedling(room, `${label}: the room opens`) ? paint(`${label}: it has one edit`) : null);

  /* ── 1. another room is removed while the room is open ── */
  if (!await load(zip, 'the lab holds the world')) return;
  let painted = await paintIn(1, 'a REMOVE before it');
  if (painted === null || !await press('editSetRowRemove_0', all - 1, 'the room before it is removed')) return;
  tc.assertEqual('…and the open room keeps its edit', painted, tiles());
  if (!await closeSeedling('a REMOVE before it: the room is closed')) return;
  tc.assertEqual('a REMOVE before it: the room that was opened is written, and its door leads to the same room',
    JSON.stringify([['second', 'painted', 1], ['third', 'plain', null], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('a REMOVE before it: the world is downloaded', painted)));

  /* ── 2. the room is opened after a REMOVE, and that REMOVE is undone ── */
  if (!await load(zip, 'the lab holds the first world again')) return;
  if (!await press('editSetRowRemove_0', all - 1, 'the first room is removed')) return;
  painted = await paintIn(0, 'an UNDO');
  if (painted === null || !await press('editSetUndo', all, 'the REMOVE is undone')) return;
  if (!await closeSeedling('an UNDO: the room is closed')) return;
  tc.assertEqual('an UNDO: the room that was opened is written, and its door leads to the same room',
    JSON.stringify([['first', 'plain', null], ['second', 'painted', 2], ['third', 'plain', null], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('an UNDO: the world is downloaded', painted)));

  /* ── 3. the open room itself is removed ── */
  if (!await load(zip, 'the lab holds the first world once more')) return;
  painted = await paintIn(1, 'its own REMOVE');
  if (painted === null || !await press('editSetRowRemove_1', all - 1, 'the open room is removed')) return;
  if (!await closeSeedling('its own REMOVE: the room is closed')) return;
  tc.assertEqual('its own REMOVE: the lab says that nothing was saved', '"second" is no longer in this world, so its edits were not saved.', status());
  tc.assertEqual('its own REMOVE: no room is written', JSON.stringify([['first', 'plain', null], ['third', 'plain', null], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('its own REMOVE: the world is downloaded', painted)));
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab: a world\'s Seedling room is saved into the room that was opened, also when the rooms around it change',
  description: 'lab-maze-wrong-room (⚖ the maintainer 2026-12-20, 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent), '
    + 'a world of Seedling rooms and a maze room. A Seedling room is painted in the real Seedling page while another room is removed, while '
    + 'that REMOVE is undone, and while it is removed itself; the downloaded world shows which room was written and where its door leads. '
    + 'Frame put back; world reloaded; database deleted.',
  testFunction: testWorldRoomComesBack,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

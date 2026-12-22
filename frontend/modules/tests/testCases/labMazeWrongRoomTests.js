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

/** ⛓ Four rooms: "second" has a door to "third" (and "third" one to "home"), so a REMOVE of "first" moves the numbers. The game starts in "home", so the others can go */
export const namedRooms = (setId) => ({ emptyLevel, buildLevelSet, stampLevelSetIdentity }) => {
  const doorTo = (to) => ({ type: 'teleporter', x: 64, y: 64, attrs: { to: String(to), playerx: '32', playery: '32', sign: '0' } });
  const { set } = buildLevelSet(NAMES.map((name, level) => {
    const record = emptyLevel({ level });
    return level === 1 || level === 2 ? { ...record, entities: [...(record.entities ?? []), doorTo(level + 1)] } : record;
  }), { setId });
  const home = NAMES.indexOf('home');
  return stampLevelSetIdentity({
    ...set, rooms: set.rooms.map((r, i) => ({ ...r, name: NAMES[i] })), start: { ...set.start, level: home }, menu_rooms: [home],
  });
};

const testWorldRoomComesBack = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'world_room_back', name: 'world room row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, doc }) => {
  const { zip, levels, wait, load, openSeedling, tiles, paint, clickAt, framed, closeSeedling, download, levelSetIn } = await worldRig(tc, { library, doc },
    namedRooms('world-room-back'));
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
    JSON.stringify([['second', 'painted', 1], ['third', 'plain', 2], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('a REMOVE before it: the world is downloaded', painted)));

  /* ── 2. the room is opened after a REMOVE, and that REMOVE is undone ── */
  if (!await load(zip, 'the lab holds the first world again')) return;
  if (!await press('editSetRowRemove_0', all - 1, 'the first room is removed')) return;
  painted = await paintIn(0, 'an UNDO');
  if (painted === null || !await press('editSetUndo', all, 'the REMOVE is undone')) return;
  if (!await closeSeedling('an UNDO: the room is closed')) return;
  tc.assertEqual('an UNDO: the room that was opened is written, and its door leads to the same room',
    JSON.stringify([['first', 'plain', null], ['second', 'painted', 2], ['third', 'plain', 3], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('an UNDO: the world is downloaded', painted)));

  /* ── 3. the open room itself is removed ── */
  if (!await load(zip, 'the lab holds the first world once more')) return;
  const note = () => doc().getElementById('labSetRoomNote').textContent;
  const label = '"second" (no longer in this world)';
  /** Both ways to open another room: a Seedling room, then the maze's. */
  const refusals = () => ['editSetRowOpen_0', `editSetRowOpen_${all - 2}`].map((id) => { doc().getElementById(id).click(); return status(); });
  if (!await openSeedling(1, 'its own REMOVE: the room opens') || !await press('editSetRowRemove_1', all - 1, 'the open room is removed')) return;
  tc.reportCondition('its own REMOVE, no edit: the note above the frame names the room', note().startsWith(`${label} (part "seed") is open in the `));
  const [other, maze] = refusals();
  tc.reportCondition(`its own REMOVE, no edit: another Seedling room is refused by that name ("${other}")`, other.startsWith(`⛔ ${label} is already open in the `));
  tc.reportCondition(`its own REMOVE, no edit: the maze room is refused by that name ("${maze}")`, maze.startsWith(`⛔ ${label} is open in the `));
  painted = await paint('its own REMOVE: it has one edit');
  if (painted === null) return;
  const keep = '"second" is no longer in this world, but it is still open with 1 edit(s). To keep them, undo world changes until it is back. '
    + 'CLOSE drops them.';
  if (!await wait(() => note() === keep, 'its own REMOVE, one edit: the note above the frame says how to keep it')) return;
  tc.assertEqual('its own REMOVE, one edit: another room is refused with the same words', JSON.stringify([keep, keep]), JSON.stringify(refusals()));
  if (!await closeSeedling('its own REMOVE: the room is closed')) return;
  tc.assertEqual('its own REMOVE: the lab says that nothing was saved', '"second" is no longer in this world, so its edits were not saved.', status());
  tc.assertEqual('its own REMOVE: no room is written', JSON.stringify([['first', 'plain', null], ['third', 'plain', 2], ['home', 'plain', null]]),
    JSON.stringify(await roomsNow('its own REMOVE: the world is downloaded', painted)));

  /* ── 4. a room without edits is removed ── */
  if (!await openSeedling(0, 'no edit: the room opens') || !await press('editSetRowRemove_0', all - 2, 'no edit: the open room is removed')) return;
  if (!await closeSeedling('no edit: the room is closed')) return;
  tc.reportCondition(`no edit: the lab names the room that came back ("${status()}")`,
    status().startsWith('"first" (no longer in this world) came back UNCHANGED — '));

  /* ── 5. the open room's door is connected in the world, and deleted in the room. ⛔ MUTANT: the sentence said before the set's render ── */
  if (!await load(zip, 'the lab holds the first world for the last time')) return;
  const map = doc().getElementById('editSetMapView');
  if (map.checked) map.click(); // the strip: one cell for each room, so a click needs no map geometry
  if (!await openSeedling(1, 'its own door: the room opens')) return;
  const w = framed();
  const tool = w.document.getElementById('genEditTool');
  tool.value = 'remove';
  tool.dispatchEvent(new w.Event('change', { bubbles: true }));
  const { width, height } = w.__editorEdit.level;
  clickAt(w.document.getElementById('canvas'), 4.5 / width, 4.5 / height);
  if (!await wait(() => w.__editorEdit.edits === 1, 'its own door: it is deleted in the room')) return;
  const identity = () => doc().getElementById('editSetIdentity').textContent;
  const before = identity();
  doc().getElementById('editSetGesture').click();
  for (const room of [1, 2]) clickAt(doc().getElementById('editSetOverview'), (room + 0.5) / all, 0.5);
  if (!await wait(() => identity() !== before, 'its own door: "second" and "third" are connected in the world')) return;
  const picked = doc().getElementById('editSetExitList');
  tc.reportCondition(`its own door: it is the one picked in the exit list ("${picked.value}")`, picked.value !== '' && picked.options.length === 1);
  if (!await closeSeedling('its own door: the room is closed')) return;
  const kept = '"second" was saved with your own change to its door at (4,4). The door in "third" still leads to "second".';
  tc.assertEqual('its own door: the lab says what still leads to the room', kept, status());
  const writer = () => doc().defaultView.__labLibrary;
  await wait(() => writer().saves.at(-1).why === 'close' && writer().inFlight === 0, 'its own door: the CLOSE is saved');
  tc.assertEqual('…and that line still stands', kept, status());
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

const SAVED_ROW = 'maze-lab-world-room-is-saved';

// ⛔ MUTANTS: `takeForeignRoom` without its save → nothing is under "Recent sets"; a save after every CLOSE → the unchanged and the removed
// room write one too; `partIdsOf` reading the keys → the world opens with the maze part first. ⛓ A room the world refuses can't be made by hand: `mazeForeignRoom.test.js` holds that nothing changes then.
const testWorldRoomIsSaved = (tc) => inMazeLab(tc, {
  rowId: SAVED_ROW, libraryId: 'world_room_saved', name: 'saved room row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, doc }) => {
  const { zip, zipWith, upload, loadNote, set, wait, load, openSeedling, tiles, paint, closeSeedling } = await worldRig(tc, { library, doc }, namedRooms('world-room-saved'));
  const at = (id) => doc().getElementById(id);
  const writer = () => doc().defaultView.__labLibrary ?? null;
  const said = () => at('status').textContent;
  const line = () => at('editLibraryStatus').textContent;
  const landed = () => (writer()?.saves ?? []).filter((s) => s.status === 'saved').length;
  const saved = (n, label) => wait(() => landed() === n && writer().inFlight === 0 && !writer().draftPending, label);
  const none = async (label, n, says) => {
    if (!await closeSeedling(`${label}: the room is closed`)) return;
    tc.reportCondition(`${label}: the lab says so ("${said()}")`, says(said()));
    // ⛓ A save starts in the CLOSE itself, so one that was wrongly made is in flight here or has landed
    tc.assertEqual(`${label}: nothing is saved`, `${n}/0/${n}`, `${landed()}/${writer().inFlight}/${writer().saves.length}`);
  };
  const paintIn = async (room, label) => await openSeedling(room, `${label}: the room opens`) ? paint(`${label}: it has one edit`) : null;

  /* ── 1. the page's first change is a room that came back ── */
  if (!await load(zip, 'the lab holds the world')) return;
  tc.assertEqual('nothing was saved on this page yet', null, writer());
  const painted = await paintIn(1, 'the first change');
  if (painted === null || !await closeSeedling('the first change: the room is closed')) return;
  const back = said();
  tc.reportCondition(`the first change: the lab says what came back ("${back}")`, back.startsWith('room 1 came back from the ') && back.endsWith('ONE `replace-room`'));
  if (!await saved(1, 'the first change: the world is saved')) return;
  tc.assertEqual('…and that line still stands', back, said());
  tc.reportCondition(`…and the library's own line says that it saved ("${line()}")`, /^(Saved: version 1 of |Draft saved)/.test(line()));

  /* ── 2. "Recent sets" has it, with the edit ── */
  at('labSetRecent').click();
  if (!await wait(() => writer().recent?.length === 1, '"Recent sets" lists one set')) return;
  at('labSetLoadNote').textContent = '';
  at('labSetRecentList').querySelector('button').click();
  if (!await wait(() => at('labSetLoadNote').textContent.startsWith('LOADED the world'), '…and the world opens from there')) return;
  // ⛓ The library writes the parts sorted by name; the world's own order says that the level set still comes first
  if (!await openSeedling(1, 'opened again: the room has its number, and opens')) return;
  tc.assertEqual('…with its edit', painted, tiles());

  /* ── 3. closed without a change ── */
  await none('unchanged', 1, (t) => t.startsWith('room 1 came back UNCHANGED — '));
  if (!await load(zip, 'the lab holds the first world again')) return;

  /* ── 4. the opened room itself is gone ── */
  if (await paintIn(0, 'removed') === null) return;
  at('editSetRowRemove_0').click();
  if (!await saved(2, 'its REMOVE is saved, as ever')) return;
  await none('removed', 2, (t) => t === '"first" is no longer in this world, so its edits were not saved.');

  /* ── 5. a file whose own order of the parts is wrong ── */
  const held = set().world;
  upload(await zipWith({ part_order: ['seed', 'seed'] }));
  await wait(() => loadNote().textContent !== '', 'a world whose list of parts is wrong: the lab answers');
  tc.assertEqual('…it is not loaded, and the lab says why', '⛔ NOT LOADED — this world\'s "part_order" must name each of its parts exactly once. '
    + 'Its parts are seed, mz; the list says seed, seed.', loadNote().textContent);
  tc.assertEqual('…and the world of before is still held', JSON.stringify(held), JSON.stringify(set().world));
});

registerTest({
  id: SAVED_ROW,
  name: 'Maze lab: a world is saved when its Seedling room comes back with an edit',
  description: 'lab-quick-repair (⚖ the maintainer 2026-12-22): the hosted maze lab on the row\'s own database (asserted absent), a world of Seedling rooms and a maze room. '
    + 'A Seedling room is painted in the real Seedling page and closed, and nothing else is changed: the world is under "Recent sets" and opens from there with the edit. '
    + 'A room that comes back unchanged, or was removed from the world, saves nothing. Frame put back; world reloaded; database deleted.',
  testFunction: testWorldRoomIsSaved,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

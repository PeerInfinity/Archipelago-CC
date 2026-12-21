// ⛓ lab-maze-wrong-room (⚖ the maintainer 2026-12-21) — the in-app rows for A ROOM THAT IS OPEN WITH EDITS WHILE THE SET AROUND IT
// CHANGES, one per lab: a move, a REMOVE of another room and their UNDO leave it open; its own REMOVE is said, refuses what would
// drop its edits, and an UNDO brings it back; CLOSE writes it at its number of now. Then the same for a room a waiting panel asked
// for. The cases themselves are `procgenCore/setEditorView.test.js` and `procgenLab/labOpeningRoundTrip.test.js`; what the rows show is
// that both pages are wired. ⛔ MUTANTS: `setRoomNow` / `roomNow` answer the old number → CLOSE writes the neighbour; `opening.follow`
// not called → the panel reads the neighbour; `overGoneText` not asked → the refusal says "CLOSE it first".
//
// ⛓ The rows SET their own state (⚖), through `inMazeLab` and `inSeedlingLab`. No game is started.
import { registerTest } from '../testRegistry.js';
import { openLabRoomEditor } from '../../procgenLab/labRoomEditor.js';
import { overGoneText } from '../../procgenLab/labOpeningTexts.js';
import { goneWithEditsText } from '../../procgenCore/setRoomTexts.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { inSeedlingLab } from './labSeedlingKeepWorkTests.js';

const WAIT = 20000;
const j = JSON.stringify;

/**
 * What a person does, the same in both labs. `lab`: `{at, status, wait, set, edits, open, edit, close, source, name}`;
 * `open(room, label)`, `edit(label)`; `close(label)` answers `[number of the opened room, edited]` in the saved document.
 */
async function openRoomStays(tc, lab) {
  const { at, wait, set, edits, name } = lab;
  const rooms = () => at('editSetRowRemove_0').ownerDocument.querySelectorAll('[id^="editSetRowRemove_"]').length;
  const all = rooms();
  /** One press in the set, and where the room is afterwards. */
  const press = async (id, now, label, count = all) => {
    at(id).click();
    return wait(() => rooms() === count && set().openRoom === now && !set().openRoomGone && edits() === 1, label);
  };
  if (!await lab.open(0, 'room 0 is open') || !await lab.edit('it has one edit')
    || !await press('editSetRowUp_1', 1, 'the next room moves in front of it: it stays open with its edit, as room 1')
    || !await press('editSetRowRemove_0', 0, 'that room is removed: it stays open with its edit, as room 0', all - 1)
    || !await press('editSetUndo', 1, 'the REMOVE is undone')) return null;

  /* its own REMOVE */
  at('editSetRowRemove_1').click();
  if (!await wait(() => rooms() === all - 1 && set().openRoomGone && edits() === 1, 'the open room is removed: its edit is still there')) return null;
  const gone = goneWithEditsText(name, 1, 'set');
  at('editSetRowOpen_1').click();
  await wait(() => `${lab.status()} ${at('editSetNote')?.textContent}`.includes(gone), 'the room that has its number now is refused, with the sentence');
  tc.assertEqual('…and the edit is still there', '1/true', `${edits()}/${set().openRoomGone}`);
  const menu = at('source').value;
  lab.source('generate');
  await wait(() => lab.status() === overGoneText('source', gone), 'the SOURCE menu is refused, with the sentence');
  tc.assertEqual('…and the menu and the edit are as before', `${menu}/1`, `${at('source').value}/${edits()}`);
  if (!await press('editSetUndo', 1, 'the REMOVE is undone: the room is back, with its edit')) return null;
  return lab.close('CLOSE');
}

/** The same through a panel that waits for the room: what its `onSave` gets. */
async function panelWaits(tc, lab, page, record) {
  const { at, wait, set, edits } = lab;
  const got = [];
  const handle = openLabRoomEditor({
    page, arm: page === 'maze' ? 'set' : 'edit', room: 0, record, bus: tc.eventBus,
    onSave: (saved, how) => got.push(['saved', saved, how]), onLeft: (how) => got.push(['left', how]), onRefused: (why) => got.push(['refused', why]),
  });
  try {
    if (!await wait(() => set()?.openRoom === 0 && handle.isOpen(), 'a panel\'s Edit ▸ opens its room') || !await lab.edit('the panel\'s room has one edit')) return null;
    at('editSetRowUp_1').click();
    if (!await wait(() => set().openRoom === 1 && edits() === 1, 'the next room moves in front of it')) return null;
    tc.assertEqual('…and the panel still waits', 0, got.length);
    at('editRoomClose').click();
    if (!await wait(() => got.length === 1, 'CLOSE reaches the panel')) return null;
    const [[what, saved, how]] = got;
    tc.assertEqual('…as a save, and it says which number each room has now', j(['saved', [1, 0]]), j([what, how?.numbers?.slice(0, 2)]));
    return saved;
  } finally {
    handle.close?.();
  }
}

/* ── the maze lab ── */
const MAZE_ROW = 'maze-lab-open-room-stays';
const WALL = Object.freeze({ x: 2, y: 1 });

const testMazeOpenRoomStays = (tc) => inMazeLab(tc, {
  rowId: MAZE_ROW, libraryId: 'open_room_stays', name: 'open room row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, paste, closeRoom, clickCell, doc, ops }) => {
  const win = () => doc().defaultView;
  const at = (id) => doc().getElementById(id);
  const set = () => win().__mazeLab?.set ?? null;
  const wait = async (fn, label) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, WAIT, 50);
    tc.reportCondition(label, ok);
    if (!ok) tc.log(`${label}: status "${at('status').textContent}" · note "${at('labSetRoomNote')?.textContent}" · ${j([set()?.openRoom, set()?.openRoomGone, ops()])}`, 'warn');
    return ok;
  };
  const id = library.entries[0].entry_id;
  /** `[its number, has it the wall]` in a saved library. */
  const found = (saved) => {
    const i = saved.entries.findIndex((e) => e.entry_id === id);
    return [i, saved.entries[i]?.payload.tiles[WALL.y * 7 + WALL.x] === 1];
  };
  const lab = {
    at, wait, set, edits: ops, name: library.entries[0].name || id,
    status: () => at('status').textContent,
    open: async (room, label) => { at(`editSetRowOpen_${room}`).click(); return wait(() => set()?.openRoom === room, label); },
    edit: async (label) => {
      at('labSetPalette').querySelector('button[data-type="wall"]').click();
      clickCell(WALL.x, WALL.y);
      // ⛓ 00f69d36 item 6: the note promises nothing about MOVE UP any more
      const note = `room ${set()?.openRoom} — 1 unwritten edit(s); CLOSE folds them into ONE \`replace-room\``;
      return wait(() => ops() === 1 && at('labSetRoomNote').textContent === note, label);
    },
    close: async (label) => found(await closeRoom(label)),
    source: (value) => { at('source').value = value; at('source').dispatchEvent(new (win().Event)('change', { bubbles: true })); },
  };
  if (!await paste(library, 'the SET arm holds the one-room library')) return;
  for (const n of [2, 3]) {
    at('editSetAddRoom').click();
    if (!await wait(() => set().rooms === n, `a room is added: ${n}`)) return;
  }
  tc.assertEqual('CLOSE writes the room that was opened, at its number of now', j([1, true]), j(await openRoomStays(tc, lab)));

  const two = { ...library, entries: [library.entries[0], { ...library.entries[0], entry_id: 'other', name: 'other' }] };
  const { stampLibraryIdentity } = await import(/* @vite-ignore */ new URL('./modules/procgenPipeline/regionLibraryValidator.js', document.baseURI).href);
  const saved = await panelWaits(tc, lab, 'maze', stampLibraryIdentity(two));
  tc.assertEqual('…and that is where its edit is', j([1, true]), j(saved && found(saved.library ?? saved)));
});

/* ── the Seedling lab ── */
const SEEDLING_ROW = 'seedling-lab-open-room-stays';

/**
 * ⛓ ccd35b64 item 8: a door the set connects while its room is open. "first" and "second" each have a door to "home"; the CONNECT
 * gesture joins the two. Left alone, the set's door counts after CLOSE; deleted in the room, the room's counts, and it is said.
 * ⛔ MUTANT: CLOSE writes the open room's own doors.
 */
async function doorsOfNow(tc, ui, makeSet) {
  const AT = { tx: 7, ty: 4 };
  const door = { type: 'teleporter', x: AT.tx * 16, y: AT.ty * 16, attrs: { to: '2', playerx: '32', playery: '32', sign: '0' }, nodes: [] };
  const doors = makeSet('open-room-doors', [door, door]);
  const click = (canvas, fx, fy) => {
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (ui.win().MouseEvent)('click', { bubbles: true, clientX: box.left + fx * box.width, clientY: box.top + fy * box.height }));
  };
  const doorTo = () => (ui.ed().level.entities ?? []).filter((e) => e.type === 'teleporter').map((e) => Number(e.attrs.to));
  const connect = async () => {
    const n = ui.ed().set.edits;
    ui.at('editSetGesture').click();
    click(ui.at('editSetOverview'), 0.5 / 3, 0.5);
    click(ui.at('editSetOverview'), 1.5 / 3, 0.5);
    return ui.wait(() => ui.ed().set.edits === n + 1, 'the doors of "first" and "second" are connected in the set');
  };
  ui.loadBox(doors);
  if (!await ui.wait(() => ui.ed()?.set?.set_id === doors.set_id, 'the lab holds a set with two doors')) return false;
  // the strip: one cell for each room, so a click needs no map geometry
  const map = ui.at('editSetMapView');
  if (map.checked) map.click();

  if (!await ui.openRoom(0, 'doors: "first" is open')) return false;
  ui.fire('genEditTool', 'remove');
  const { width, height } = ui.ed().level;
  click(ui.at('canvas'), (AT.tx + 0.5) / width, (AT.ty + 0.5) / height);
  if (!await ui.wait(() => ui.ed().edits === 1 && doorTo().length === 0, 'its door is deleted') || !await connect() || !await ui.close('doors: CLOSE')) return false;
  const said = `"first" was saved with your own change to its door at (${AT.tx},${AT.ty}). The door in "second" still leads to "first".`;
  tc.reportCondition(`deleted in the room: the lab says what still leads here ("${ui.status()}")`, ui.status().includes(said));
  if (!await ui.openRoom(0, '"first" is open again')) return false;
  tc.assertEqual('…and the door stays deleted', '[]', j(doorTo()));
  if (!await ui.close('"first" is closed again')) return false;

  const rows = ui.ed().set.edits;
  ui.at('editSetUndo').click();
  ui.at('editSetUndo').click();
  if (!await ui.wait(() => ui.ed().set.edits === rows - 2, 'the set is as it was loaded') || !await ui.openRoom(0, 'doors: "first" is open once more')
    || !await ui.paint('it has one edit, and its door is left alone') || !await connect() || !await ui.close('doors: CLOSE again')) return false;
  tc.reportCondition('left alone in the room: nothing is said about a door', !ui.status().includes('your own change'));
  if (!await ui.openRoom(0, '"first" is open for the last time')) return false;
  tc.assertEqual('…and its door leads where the set connected it', '[1]', j(doorTo()));
  return ui.close('"first" is closed for the last time');
}

const testSeedlingOpenRoomStays = (tc) => inSeedlingLab(tc, SEEDLING_ROW, async (ui) => {
  const from = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
  const [{ buildLevelSet }, { emptyLevel }, { stampLevelSetIdentity }] = await Promise.all([
    from('./modules/seedlingDemo/levelSetExporter.js'), from('./modules/seedlingDemo/procgenLevel.js'), from('./modules/seedlingDemo/levelSetValidator.js'),
  ]);
  // ⛓ the game starts in "home", so the others can go
  const NAMES = ['first', 'second', 'home'];
  const makeSet = (setId, doors = []) => {
    const { set } = buildLevelSet(NAMES.map((_, level) => {
      const record = emptyLevel({ level });
      return doors[level] ? { ...record, entities: [...(record.entities ?? []), doors[level]] } : record;
    }), { setId });
    return stampLevelSetIdentity({ ...set, rooms: set.rooms.map((r, i) => ({ ...r, name: NAMES[i] })), start: { ...set.start, level: 2 }, menu_rooms: [2] });
  };
  const mine = makeSet('open-room-stays');
  const plain = j(mine.rooms[0].source.record.layers);
  const found = (saved) => {
    const { rooms } = saved.set ?? saved;
    const i = rooms.findIndex((r) => r.name === 'first');
    return [i, j(rooms[i]?.source.record.layers) !== plain];
  };
  const lab = {
    at: ui.at, wait: ui.wait, set: () => ui.ed()?.set ?? null, edits: () => ui.ed()?.edits, name: 'first', status: ui.status,
    open: ui.openRoom, edit: ui.paint, source: ui.sourceTo,
    close: async (label) => {
      if (!await ui.close(label)) return null;
      const layers = async (room) => (await ui.openRoom(room, `room ${room} is open again`) ? j(ui.ed().level.layers) : null);
      const [zero, one] = [await layers(0), await ui.close('it is closed') && await layers(1)];
      await ui.close('it is closed too');
      return [one !== plain && zero === plain ? 1 : 0, one !== plain];
    },
  };
  ui.loadBox(mine);
  if (!await ui.wait(() => ui.ed()?.set?.set_id === mine.set_id, 'the lab holds a set of three rooms')) return;
  tc.assertEqual('CLOSE writes the room that was opened, at its number of now', j([1, true]), j(await openRoomStays(tc, lab)));

  // ⛓ a set that was not downloaded is never replaced by another panel's room
  ui.at('editDownloadSet').click();
  if (!await doorsOfNow(tc, ui, makeSet)) return;
  ui.at('editDownloadSet').click();
  const saved = await panelWaits(tc, lab, 'seedling', makeSet('open-room-panel'));
  tc.assertEqual('…and that is where its edit is', j([1, true]), j(saved && found(saved)));
});

registerTest({
  id: MAZE_ROW,
  name: 'Maze lab: a room that is open with edits stays open when the set around it changes',
  description: 'lab-maze-wrong-room (⚖ the maintainer 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent). A room with a '
    + 'wall stays open through a move, a REMOVE of another room and an UNDO; its own REMOVE is said, OPEN and SOURCE are refused, and an UNDO brings '
    + 'it back; CLOSE writes it at its number of now. Then the same for a room a panel waits for. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeOpenRoomStays,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
  id: SEEDLING_ROW,
  name: 'Seedling lab: a room that is open with edits stays open when the set around it changes',
  description: 'lab-maze-wrong-room (⚖ the maintainer 2026-12-21): the hosted Seedling lab on the row\'s own database (asserted absent). A painted '
    + 'room stays open through a move, a REMOVE of another room and an UNDO; its own REMOVE is said, OPEN and SOURCE are refused, and an UNDO brings '
    + 'it back; CLOSE writes it at its number of now. A door the set connects meanwhile is kept, unless it was changed in the room. Then a room a '
    + 'panel waits for. No game. Frame put back; database deleted.',
  testFunction: testSeedlingOpenRoomStays,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

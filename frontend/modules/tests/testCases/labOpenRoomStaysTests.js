// ⛓ lab-maze-wrong-room (⚖ the maintainer 2026-12-21) — the in-app rows for A ROOM THAT IS OPEN WITH EDITS WHILE THE SET AROUND IT
// CHANGES, one per lab: a move, a REMOVE of another room and their UNDO leave it open; its own REMOVE is said, refuses what would
// drop its edits, and an UNDO brings it back; CLOSE writes it at its number of now. Then the same for a room a waiting panel asked
// for. The cases themselves are `procgenCore/setEditorView.test.js` and `procgenLab/labOpeningRoundTrip.test.js`; what the rows show is
// that both pages are wired. ⛔ MUTANTS: `setRoomNow` / `roomNow` answer the old number → CLOSE writes the neighbour; `opening.follow`
// not called → the panel reads the neighbour; `followRoomNote` not called → the refused download names the old number; `overGoneText` not asked → the refusal says "CLOSE it first"; the panel's document
// taken back with its number of the hand-over → the neighbour opens; Seedling only: `copied` not handed on → PASTE names another room;
// `changedHere` always false → the panel's changed set does not come back; always true → a set with a wrong stamp is taken.
//
// ⛓ The rows SET their own state (⚖), through `inMazeLab` and `inSeedlingLab`. No game is started.
import { registerTest } from '../testRegistry.js';
import { openLabRoomEditor } from '../../procgenLab/labRoomEditor.js';
import { loadRefusedText, overGoneText } from '../../procgenLab/labOpeningTexts.js';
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
    if (!await wait(() => rooms() === count && set().openRoom === now && !set().openRoomGone && edits() === 1, label)) return false;
    tc.assertEqual('…and the refused download names its number of now', `⛔ NOT DOWNLOADED — room ${now} is open with 1 unwritten edit(s).`, at('editSetNote').textContent.split(' Press CLOSE')[0]);
    return true;
  };
  if (!await lab.open(0, 'room 0 is open') || !await lab.edit('it has one edit')) return null;
  at('editDownloadSet').click();
  if (!await press('editSetRowUp_1', 1, 'the next room moves in front of it: it stays open with its edit, as room 1')
    || !await press('editSetRowRemove_0', 0, 'that room is removed: it stays open with its edit, as room 0', all - 1)
    || !await press('editSetUndo', 1, 'the REMOVE is undone')) return null;

  /* OPEN of another room is refused by the room's number: on the note line in the Seedling lab, on the status line in the maze lab. No change of the set leaves an old number there */
  const shown = () => `${lab.status()} ${at('editSetNote').textContent}`;
  for (const [id, was, now, count = all] of [
    ['editSetRowUp_1', 1, 0], ['editSetUndo', 0, 1], ['editSetRowDown_1', 1, 2], ['editSetUndo', 2, 1], ['editSetRowRemove_0', 1, 0, all - 1], ['editSetUndo', 0, 1],
  ]) {
    at(`editSetRowOpen_${was === 0 ? 1 : 0}`).click();
    if (!await wait(() => shown().includes(`room ${was} is open with 1 unwritten edit(s). CLOSE it`), `room ${was} is open: another one is refused`)) return null;
    at(id).click();
    if (!await wait(() => rooms() === count && set().openRoom === now && edits() === 1, `${id}: it is room ${now}`)) return null;
    tc.assertEqual('…and its old number is no longer shown', false, shown().includes(`room ${was} is open with`));
  }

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
  at('editDownloadSet').click(); // ⛓ refused with the sentence for a room that is gone: that line stays
  at('editSetUndo').click();
  if (!await wait(() => rooms() === all && set().openRoom === 1 && !set().openRoomGone && edits() === 1, 'the REMOVE is undone: the room is back, with its edit')) return null;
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

/**
 * The same room without an edit, and the person looks at another SOURCE: the panel is told that it was left. Back again, the
 * document has the set changes, and the room the panel asked for is open, at its number of now.
 */
async function sourceAndBack(tc, lab, page, record) {
  const { at, wait, set, edits } = lab;
  const got = [];
  const handle = openLabRoomEditor({
    page, arm: page === 'maze' ? 'set' : 'edit', room: 0, record, bus: tc.eventBus,
    onSave: () => got.push('saved'), onLeft: (how) => got.push(['left', how]), onRefused: (why) => got.push(['refused', why]),
  });
  try {
    if (!await wait(() => set()?.openRoom === 0 && handle.isOpen(), 'SOURCE: a panel\'s Edit ▸ opens its room')) return false;
    at('editSetRowUp_1').click();
    if (!await wait(() => set().openRoom === 1 && edits() === 0, 'SOURCE: the next room moves in front of it')) return false;
    tc.assertEqual('…and the panel still waits', 0, got.length);
    await lab.loadRefused();
    const view = at('source').value;
    lab.source('generate');
    if (!await wait(() => got.length > 0 && lab.shows('generate'), 'another SOURCE: the panel hears of it')) return false;
    tc.assertEqual('…that its room was left', j([['left', { gone: false }]]), j(got));
    lab.source(view);
    if (!await wait(() => lab.shows(view) && set()?.openRoom === 1 && edits() === 0, 'back again: its room is open, at its number of now')) return false;
    return true;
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
    shows: (source) => (set()?.mounted === true) === (source === 'set'),
    loadRefused: async () => {
      at('labSetLoad').click();
      await wait(() => at('labSetLoadNote').textContent === loadRefusedText(id), 'the LOAD box is refused, and names the room by its number of now');
    },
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

  if (!await sourceAndBack(tc, lab, 'maze', stampLibraryIdentity({ ...two, name: 'two rooms, and another view' })) || !await lab.edit('it has one edit')) return;
  tc.assertEqual('…and it is the room the panel asked for: CLOSE writes it there', j([1, true]), j(await lab.close('CLOSE after the way back')));

  // ⛓ what was copied in a maze room has no room number: it is pasted as it was, over a set change
  const key = (k) => doc().dispatchEvent(new (win().KeyboardEvent)('keydown', { key: k, bubbles: true }));
  if (!await lab.open(1, 'the room with the wall is open')) return;
  key('r');
  clickCell(WALL.x, WALL.y);
  clickCell(WALL.x, WALL.y);
  at('editSetRowUp_1').click();
  if (!await wait(() => set().openRoom === 0, 'it moves in front')) return;
  key('p');
  clickCell(5, 1);
  if (!await wait(() => ops() === 1, 'the copied wall is pasted')) return;
  const pasted = await closeRoom('CLOSE after the paste');
  tc.assertEqual('…and saved: both walls, in that room only', j(['1', '1', '0', '0']),
    j([0, 1].flatMap((n) => [WALL.x, 5].map((x) => String(pasted.entries[n].payload.tiles[7 + x])))));
});

/* ── the Seedling lab ── */
const SEEDLING_ROW = 'seedling-lab-open-room-stays';

/** What a person does with doors on the canvas. */
const doorTools = (ui) => {
  const click = (canvas, fx, fy) => {
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (ui.win().MouseEvent)('click', { bubbles: true, clientX: box.left + fx * box.width, clientY: box.top + fy * box.height }));
  };
  const cell = (tx, ty) => click(ui.at('canvas'), (tx + 0.5) / ui.ed().level.width, (ty + 0.5) / ui.ed().level.height);
  const attrsTo = (to) => ({ to: String(to), playerx: '32', playery: '32', sign: '0' });
  return {
    click, cell, attrsTo,
    body: (tx, ty, to) => ({ type: 'teleporter', x: tx * 16, y: ty * 16, attrs: attrsTo(to), nodes: [] }),
    /** The rooms the open room's doors lead to, in the order of the level. */
    doorTo: () => (ui.ed().level.entities ?? []).filter((e) => e.type === 'teleporter').map((e) => Number(e.attrs.to)),
    place: (tx, ty, to) => {
      ui.fire('genEditTool', 'place');
      ui.fire('genEditType', 'teleporter');
      ui.fire('genEditAttrs', j(attrsTo(to)));
      cell(tx, ty);
    },
    gesture: (name, ...cells) => {
      ui.at(`genEditGesture_${name}`).click();
      cells.forEach(([tx, ty]) => cell(tx, ty));
    },
  };
};

/**
 * ⛓ A door in the open room, a copy of it and a moved one lead to a room that is then removed: none ever names another room, also one
 * PASTED from what was copied before; the lists, SOLVE and PLAY work; an UNDO brings the number back; CLOSE leaves them out and says so.
 */
async function doorsToARemovedRoom(tc, ui, makeSet) {
  const { cell, doorTo, place, gesture } = doorTools(ui);
  const mine = makeSet('open-room-gone-door');
  const press = async (id, rooms, doors, label) => {
    ui.at(id).click();
    return ui.wait(() => ui.ed().set.rooms === rooms && ui.ed().set.openRoom === 0 && j(doorTo()) === j(doors), label);
  };
  const shows = (doors, label) => ui.wait(() => j(doorTo()) === j(doors), label);
  const roomList = () => [...ui.at('editSetRoom').options].map((o) => o.textContent);
  ui.loadBox(mine);
  if (!await ui.wait(() => ui.ed()?.set?.set_id === mine.set_id, 'gone door: the lab holds a set') || !await ui.openRoom(0, 'gone door: "first" is open')) return false;
  place(6, 4, 1);
  if (!await shows([1], 'its door leads to "second", room 1')) return false;
  gesture('rect', [6, 4], [6, 4]);
  if (!await press('editSetRowRemove_1', 2, [2], '"second" is removed: the door has a number that no room has')) return false;
  gesture('paste', [3, 6]);
  if (!await shows([2, 2], 'what was copied before is pasted with that number, not with that of "home", which is room 1 now')) return false;
  tc.assertEqual('the list of rooms has the two that are there', j(['0 · first', '1 · home']), j(roomList()));
  tc.assertEqual('SOLVE offers each door, with its number of now', j([true, true]), j([...ui.at('editSolveGoal').options].map((o) => o.textContent.includes('leads to level 2'))));
  ui.at('genEditSolve').click();
  await ui.wait(() => ui.status().startsWith('SOLVE refused — the <teleporter> at (96,64) leads to level 2,'), 'SOLVE answers');
  ui.at('loadJs').click();
  await ui.wait(() => ui.at('wasmStage').textContent.includes('waiting for ▶ Start'), 'PLAY gets the set as far as ▶ Start', 60000);
  tc.assertEqual('…and the room is still open with its edits', '0/2', `${ui.ed().set.openRoom}/${ui.ed().edits}`);
  if (!await press('editSetAddRoom', 3, [3, 3], 'a room is added: it does not get the doors')) return false;
  gesture('rect', [3, 6], [3, 6]);
  if (!await press('editSetUndo', 2, [3, 3], 'the ADD is undone: still a number that no room has') || !await press('editSetUndo', 3, [1, 1], 'the REMOVE is undone: both lead to "second" again')) return false;
  gesture('move', [8, 5]);
  if (!await shows([1, 1], 'the one that was selected before is moved, and leads there too')) return false;
  if (!await press('editSetRowRemove_1', 2, [2, 2], '"second" is removed once more')) return false;
  // ⛓ the form takes any number, also the one no room has
  place(2, 2, 2);
  if (!await shows([2, 2, 2], 'a typed number that no room has is taken')) return false;
  gesture('rect', [2, 2], [2, 2]);
  if (!await ui.close('gone door: CLOSE')) return false;
  for (const at of ['(6,4)', '(8,5)', '(2,2)']) {
    const said = `"first" was saved without its door at ${at}, because "second" is no longer in this set.`;
    tc.reportCondition(`CLOSE says that the door at ${at} was left out ("${ui.status()}")`, ui.status().includes(said));
  }
  if (!await ui.openRoom(0, 'gone door: "first" is open again')) return false;
  tc.assertEqual('…and no door leads anywhere', '[]', j(doorTo()));
  gesture('paste', [3, 3]);
  await ui.wait(() => ui.status().startsWith('nothing to paste'), '…and what was copied before the CLOSE is not there any more');
  tc.assertEqual('…so it brings no door back', '[]', j(doorTo()));
  return ui.close('gone door: "first" is closed again');
}

/**
 * ⛓ Two edits of one door that cancel each other, then the set disconnects that door: they fit nothing any more, so the room stays as
 * it is on the screen, also over the next set change. CLOSE takes the set's word for the door and keeps the other edit.
 */
async function editsThatFitNoMore(tc, ui, makeSet) {
  const { cell, attrsTo, body, doorTo } = doorTools(ui);
  const mine = makeSet('open-room-no-fit', [body(6, 4, 2)]);
  const plain = j(mine.rooms[0].source.record.layers);
  ui.loadBox(mine);
  if (!await ui.wait(() => ui.ed()?.set?.set_id === mine.set_id, 'no fit: the lab holds a set') || !await ui.openRoom(0, 'no fit: "first" is open')
    || !await ui.paint('no fit: one painted tile')) return false;
  ui.fire('genEditTool', 'attrs');
  for (const to of [1, 2]) {
    ui.fire('genEditAttrs', j(attrsTo(to)));
    cell(6, 4);
    if (!await ui.wait(() => j(doorTo()) === j([to]), `its door is changed to lead to room ${to}`)) return false;
  }
  const listed = () => ui.at('genEdits').children.length;
  const before = `${ui.ed().edits}/${listed()}`;
  ui.at('editSetDisconnect').click();
  if (!await ui.wait(() => ui.ed().set.edits === 1, 'the set disconnects that door')) return false;
  tc.assertEqual('…the open room keeps its edits, their list and what it shows', j([before, [2]]), j([`${ui.ed().edits}/${listed()}`, doorTo()]));
  ui.at('editSetRowRemove_1').click();
  if (!await ui.wait(() => ui.ed().set.rooms === 2 && j(doorTo()) === '[1]', 'another set change: the door has "home"\'s number of now')) return false;
  tc.assertEqual('…and the edits are still there', before, `${ui.ed().edits}/${listed()}`);
  if (!await ui.close('no fit: CLOSE') || !await ui.openRoom(0, 'no fit: "first" is open again')) return false;
  tc.assertEqual('the door is gone, as in the set, and the painted tile is saved', j([[], true]), j([doorTo(), j(ui.ed().level.layers) !== plain]));
  return ui.close('no fit: "first" is closed again');
}

/**
 * ⛓ The way over another SOURCE with a panel's set that was changed here, whose stamp is that of before. ⛔ Only that one may come back:
 * a set with a wrong stamp from outside is refused, in the LOAD box and from a panel.
 */
async function changedSetComesBack(tc, ui, lab, makeSet) {
  const { body, doorTo } = doorTools(ui);
  const roomList = () => [...ui.at('editSetRoom').options].map((o) => o.textContent);
  if (!await sourceAndBack(tc, lab, 'seedling', makeSet('open-room-source', [body(6, 4, 2)]))) return false;
  tc.assertEqual('…with the set changes, and it is the room the panel asked for', j([['0 · second', '1 · first', '2 · home'], [2]]), j([roomList(), doorTo()]));
  tc.assertEqual('…and the address has that number', '1', new URLSearchParams(ui.win().location.search).get('room'));
  // the person's own set now: over another SOURCE once more, then downloaded, and what was downloaded loads
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'another SOURCE again')) return false;
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'back again') || !await ui.wait(() => ui.ed()?.set?.rooms === 3 && ui.ed().set.openRoom === null, 'the set is there, with no room open')) return false;
  tc.assertEqual('…with the set changes', j(['0 · second', '1 · first', '2 · home']), j(roomList()));
  ui.at('editDownloadSet').click();
  const file = JSON.parse(j(ui.win().__editorSetOut ?? null));
  ui.loadBox(file);
  if (!await ui.wait(() => ui.ed()?.set?.set_id === file?.set_id && ui.ed().set.edits === 0, 'the downloaded set loads')) return false;

  const wrong = { ...makeSet('open-room-wrong-stamp'), title: 'changed after its stamp' };
  const held = ui.ed().set.set_id;
  ui.loadBox(wrong);
  await ui.wait(() => ui.status().startsWith('the LOAD box was REFUSED') && ui.status().includes('content_hash'), 'a set with a wrong stamp is refused in the LOAD box');
  const got = [];
  const handle = openLabRoomEditor({
    page: 'seedling', arm: 'edit', room: 0, record: wrong, bus: tc.eventBus,
    onSave: () => got.push('saved'), onLeft: () => got.push('left'), onRefused: (why) => got.push(why),
  });
  await ui.wait(() => got.length > 0, 'and from a panel', 60000);
  handle.close?.();
  tc.assertEqual('…both times the set of before is still there', j([['document'], held]), j([got, ui.ed()?.set?.set_id]));
  return true;
}

/**
 * ⛓ ccd35b64 item 8: a door the set connects while its room is open. "first" and "second" each have a door to "home"; the CONNECT
 * gesture joins the two. Left alone, the set's door counts after CLOSE; deleted in the room, the room's counts, and it is said.
 * ⛔ MUTANT: CLOSE writes the open room's own doors.
 */
async function doorsOfNow(tc, ui, makeSet) {
  const AT = { tx: 7, ty: 4 };
  const { click, cell, doorTo, body } = doorTools(ui);
  const door = body(AT.tx, AT.ty, 2);
  const doors = makeSet('open-room-doors', [door, door]);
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
  cell(AT.tx, AT.ty);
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
    shows: (source) => ui.win().__editorArm?.source === source,
    loadRefused: async () => {
      ui.loadBox(mine);
      await ui.wait(() => ui.status().includes('room 1 was HANDED OVER by another panel'), 'the LOAD box is refused, and names the room by its number of now');
    },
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
  if (!await doorsOfNow(tc, ui, makeSet) || !await editsThatFitNoMore(tc, ui, makeSet) || !await doorsToARemovedRoom(tc, ui, makeSet)) return;
  ui.at('editDownloadSet').click();
  const saved = await panelWaits(tc, lab, 'seedling', makeSet('open-room-panel'));
  tc.assertEqual('…and that is where its edit is', j([1, true]), j(saved && found(saved)));
  await changedSetComesBack(tc, ui, lab, makeSet);
});

registerTest({
  id: MAZE_ROW,
  name: 'Maze lab: a room that is open with edits stays open when the set around it changes',
  description: 'lab-maze-wrong-room (⚖ the maintainer 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent). A room with a '
    + 'wall stays open through a move, a REMOVE of another room and an UNDO; its own REMOVE is said, OPEN and SOURCE are refused, and an UNDO brings '
    + 'it back; CLOSE writes it at its number of now. Then the same for a room a panel waits for, also over another SOURCE. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeOpenRoomStays,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
  id: SEEDLING_ROW,
  name: 'Seedling lab: a room that is open with edits stays open when the set around it changes',
  description: 'lab-maze-wrong-room (⚖ the maintainer 2026-12-21): the hosted Seedling lab on the row\'s own database (asserted absent). A painted '
    + 'room stays open through a move, a REMOVE of another room and an UNDO; its own REMOVE is said, OPEN and SOURCE are refused, and an UNDO brings '
    + 'it back; CLOSE writes it at its number of now. A door the set connects meanwhile is kept, unless it was changed in the room; doors, copies and '
    + 'typed numbers that lead to a removed room name no other one. Then a room a panel waits for, also over another SOURCE. No game is played. Frame put back; database deleted.',
  testFunction: testSeedlingOpenRoomStays,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

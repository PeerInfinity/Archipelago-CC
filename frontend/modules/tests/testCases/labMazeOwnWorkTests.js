// ⛓ lab-maze-older-issues (⚖ the maintainer 2026-12-20, 2026-12-21) — the in-app row for A PERSON'S OWN WORK IN THE MAZE LAB: the hosted
// lab on the row's OWN database (asserted absent) and the real APWorld Editor in front of it. A changed set whose save fails is not
// replaced by the editor's Edit ▸, and both say why; pressed again, the set is a draft in the library when the editor's room is in its
// place. An own room with an edit refuses Edit ▸ and the lab's own Load, writing nothing. ⛔ MUTANTS: the page declares no `keepOwnWork`
// → the first press replaces the set; `loadFromHost` without BOTH its `loadRefusedOverEdits` → SEND replaces the room;
// that and no `ownRoomEdits` → the last Edit ▸ does too (either check alone still refuses it).
// …and the same for a world's SEEDLING room, open in the real Seedling page inside the lab: an edit there refuses both, its undo
// neither. ⛔ MUTANT: `__editorEdit.edits` renamed or left at 0 in `watchViewer.js` → the edit is lost again, and this row is red.
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after the sink tool's row.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { LOAD_OVER_EDITS_TEXT, SEND_NOT_LOADED_TEXT, SOURCE_OVER_EDITS_TEXT, notOpenedText } from '../../procgenLab/labOpeningTexts.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { LAB_EVENTS, addressedTo } from '../../procgenCore/labProtocol.js';
import { OPENING_LEFT } from '../../procgenCore/labOpening.js';
import { SET_NOT_KEPT_TEXT } from '../../mazeRoom/mazeKeepOwnWork.js';

const ROW_ID = 'maze-lab-own-work-kept';
const WAIT = 20000;
const HUB_WORLD = './presets/procgen_maze/AP_1/AP_1_rules.json';
const HUB = '.apworld-editor-panel';

/** The real APWorld Editor over a world with a maze region: `edit()` presses that region's Edit ▸. Null when it isn't there. */
async function editorWithMaze(tc, tag) {
  await tc.loadRulesFromFile(HUB_WORLD);
  await tc.stateManager.pingWorker(tag, 8000);
  tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' });
  const hub = await tc.pollForValue(() => {
    const p = document.querySelector(HUB)?.__panel;
    return p?.rulesDoc ? p : null;
  }, 'the APWorld Editor holds a document', WAIT, 50);
  const region = hub && Object.entries(hub.rulesDoc.preset_sidecars[hub.playerId]).find(([, e]) => e.substrate === 'maze')?.[0];
  tc.reportCondition(`the APWorld Editor holds a maze region (${region})`, !!region);
  if (!region) return null;
  return {
    hub,
    region,
    edit() {
      hub._selectTab('regions');
      document.querySelector(`${HUB} .apworld-region-block[data-region-name="${region}"] .apworld-edit-room`)?.click();
    },
    async says(label, want) {
      await tc.pollForCondition(() => hub._opMessage === want, label, WAIT, 50);
      tc.assertEqual(label, want, String(hub._opMessage));
    },
  };
}

const mazeLabPanel = () => labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe);

/**
 * The editor gives up its room, and the lab has said so. The message takes a few milliseconds to reach the frame; until
 * then the lab's own load buttons refuse, and say so. ⛔ One wait for the lab's own word, then ONE press: pressing until
 * it works would hide a refusal that stays.
 */
async function editorGivesUpItsRoom(tc, hub) {
  const lab = mazeLabPanel();
  let state = null;
  const onState = (data) => { if (addressedTo(data, lab.iframeId)) state = data.opening?.state ?? null; };
  tc.eventBus.subscribe(LAB_EVENTS.stateChanged, onState, 'tests');
  try {
    hub._closeRoomEditor();
    const label = 'the lab says that the editor no longer waits for its room';
    tc.reportCondition(label, !!await tc.pollForCondition(() => state === OPENING_LEFT, label, WAIT, 50));
  } finally {
    tc.eventBus.unsubscribe(LAB_EVENTS.stateChanged, onState, 'tests');
  }
}

/** The maze lab panel's own SEND, with `value` in its box. */
function panelSend(value) {
  const root = mazeLabPanel().getRootElement();
  const at = (role) => root.querySelector(`[data-role="${role}"]`);
  return {
    press() { at('payload').value = JSON.stringify(value); at('send').click(); },
    note: () => at('note').textContent,
  };
}

const testMazeLabOwnWorkKept = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'own_work', name: 'own work row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, paste, openRoom, closeRoom, clickCell, says, doc, ops }) => {
  const win = () => doc().defaultView;
  const set = () => win().__mazeLab?.set ?? null;
  const saves = () => win().__labLibrary?.saves ?? [];
  const wait = (fn, label) => tc.pollForCondition(fn, label, WAIT, 50);

  const editor = await editorWithMaze(tc, ROW_ID);
  if (!editor) return;
  const { hub, region, edit, says: editorSays } = editor;
  try {
    /* ── 1. a changed set, and a save that fails ── */
    if (!await paste(library, 'the SET arm holds the person\'s set')) return;
    win().__labLibraryFailNext = 'own work row: no room';
    doc().getElementById('editSetAddRoom').click();
    tc.assertEqual('a room was added to it', 2, set()?.rooms);
    edit();
    await editorSays('not saved: the editor says its room was not opened', notOpenedText(region, 'maze', 'unsaved-work'));
    await says('…and the lab\'s status line says why', SET_NOT_KEPT_TEXT);
    tc.assertEqual('…and the set is still there', `${library.library_id}/2`, `${set()?.library_id}/${set()?.rooms}`);

    /* ── 2. pressed again: saved, then replaced ── */
    edit();
    const label = 'the lab holds the editor\'s room open';
    tc.reportCondition(label, !!await wait(() => set()?.openRoom === 0 && set().library_id?.startsWith(`hub-${region}-`), label));
    const saved = saves().filter((s) => s.status === 'saved');
    tc.assertEqual('the person\'s set was saved once, as a draft', 'draft', saved.map((s) => s.kind).join());
    doc().getElementById('labSetRecent').click();
    doc().getElementById('labSetRecent').click(); // ⚖ the maintainer 2026-12-22: each set once, however often it is pressed
    const listed = () => [...doc().querySelectorAll('#labSetRecentList .recentSet')].map((l) => l.dataset.lineage);
    await wait(() => listed().length > 0, 'Recent sets lists it');
    await new Promise((r) => setTimeout(r, 500)); // the other press's reading has ended too
    tc.assertEqual('…and Recent sets, pressed twice, lists it once', saved.map((s) => s.lineage_id).join(), listed().join());

    /* ── 3. an own room with an edit ── */
    await editorGivesUpItsRoom(tc, hub);
    if (!await paste(library, 'the SET arm holds the person\'s set again') || !await openRoom('the person\'s own')) return;
    doc().getElementById('labSetPalette').querySelector('button[data-type="wall"]').click();
    clickCell(2, 1);
    tc.reportCondition('the room has one edit', !!await wait(() => ops() === 1, 'one edit'));
    const before = saves().length;
    edit();
    await editorSays('the editor\'s Edit ▸ is refused', notOpenedText(region, 'maze', 'room-open'));
    doc().getElementById('labSetLoad').click();
    const note = () => doc().getElementById('labSetLoadNote').textContent;
    await wait(() => note() === LOAD_OVER_EDITS_TEXT, 'the lab\'s own Load is refused');
    tc.assertEqual('the lab\'s own Load is refused', LOAD_OVER_EDITS_TEXT, note());
    /* the lab panel's SEND: refused in the panel and in the lab */
    const send = panelSend(library);
    doc().getElementById('labSetLoadNote').textContent = '';
    send.press();
    await wait(() => send.note() === LOAD_OVER_EDITS_TEXT && note() === LOAD_OVER_EDITS_TEXT, 'the panel\'s SEND is refused');
    tc.assertEqual('the panel\'s SEND is refused, in the panel and in the lab', `${LOAD_OVER_EDITS_TEXT}|${LOAD_OVER_EDITS_TEXT}`, `${send.note()}|${note()}`);
    tc.assertEqual('the room is still open with its edit, and nothing was saved', `${library.library_id}/0/1/${before}`,
      `${set()?.library_id}/${set()?.openRoom}/${ops()}/${saves().length}`);
    /* the room open again without an edit: SEND loads, and says what it always said */
    await closeRoom('the edited room');
    if (!await openRoom('the room without an edit')) return;
    send.press();
    await wait(() => set()?.openRoom == null && note() !== LOAD_OVER_EDITS_TEXT, 'no edit: the panel\'s SEND loads');
    tc.assertEqual('no edit: the panel\'s SEND loads and says so', `${library.library_id}/true/true`,
      `${set()?.library_id}/${set()?.openRoom == null}/${send.note().startsWith('SENT')}`);
  } finally {
    hub._closeRoomEditor();
    win().__labLibraryFailNext = null;
  }
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab and APWorld Editor: Edit ▸ never costs a person their own changed set or an open room with edits',
  description: 'lab-maze-older-issues (⚖ the maintainer 2026-12-20, 2026-12-21): the hosted maze lab on the row\'s own database (asserted '
    + 'absent), the real APWorld Editor in front. A changed set whose save fails stays, with the approved sentences in both; pressed again it is '
    + 'saved once and listed under Recent sets, and the editor\'s room opens. An own room with an edit refuses Edit ▸, the lab\'s own Load and the lab panel\'s SEND; without an edit SEND loads. '
    + 'Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabOwnWorkKept,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

const FRAME_ROW_ID = 'maze-lab-own-seedling-room-kept';

const testMazeLabOwnSeedlingRoomKept = (tc) => inMazeLab(tc, {
  rowId: FRAME_ROW_ID, libraryId: 'own_seedling', name: 'own Seedling room row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, doc }) => {
  const at = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
  const [{ writeBundle }, { loadJSZipBrowser, JSZIP_SCRIPT }, { emptyWorld }, { emptyMazeOverlay }, { emptyOverlay }, { buildLevelSet }, { emptyLevel }] = await Promise.all([
    at('./modules/presets/documentBundle.js'), at('./modules/presets/loadJSZipBrowser.js'), at('./modules/procgenCore/worldDocument.js'),
    at('./modules/mazeRoom/mazeAtlasDerivation.js'), at('./modules/seedlingDemo/seedlingSetOverlay.js'),
    at('./modules/seedlingDemo/levelSetExporter.js'), at('./modules/seedlingDemo/procgenLevel.js'),
  ]);
  const levels = buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'own-seedling-room', link: true }).set;
  const world = emptyWorld([
    { id: 'seed', kind: 'level-set', overlay: emptyOverlay(), substrate: 'flash_seedling', doc_id: levels.set_id },
    { id: 'mz', kind: 'region-library', overlay: emptyMazeOverlay(), substrate: 'maze', doc_id: library.library_id },
  ]);
  const zip = await writeBundle([{ kind: 'world', doc: world }, { kind: 'level-set', doc: levels }, { kind: 'region-library', doc: library }],
    { jszip: await loadJSZipBrowser({ src: JSZIP_SCRIPT }) });

  const win = () => doc().defaultView;
  const set = () => win().__mazeLab?.set ?? null;
  const frames = () => [...doc().querySelectorAll('#labSetForeignFrame iframe')];
  const framed = () => frames()[0]?.contentWindow ?? null;
  const wait = async (fn, label, ms = WAIT) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, ms, 50);
    tc.reportCondition(label, ok);
    return ok;
  };
  const note = () => doc().getElementById('labSetLoadNote').textContent;
  const editor = await editorWithMaze(tc, FRAME_ROW_ID);
  if (!editor) return;
  const { hub, region, edit, says: editorSays } = editor;

  const openWorldRoom = async () => {
    mazeLabPanel().raise(); // ⛓ the editor stands in the same stack: behind it the canvas has no size, and a click no tile
    const upload = doc().getElementById('labSetUpload');
    const files = new (win().DataTransfer)();
    files.items.add(new (win().File)([zip], 'world.zip', { type: 'application/zip' }));
    upload.files = files.files;
    upload.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    if (!await wait(() => set()?.world != null && set().mounted, 'the lab holds the world')) return false;
    doc().getElementById('editSetRowOpen_0').click();
    return wait(() => framed()?.__editorEdit?.set?.openRoom === 0 && !framed().document.getElementById('editRoomClose').disabled
      && mazeLabPanel().iframe.getBoundingClientRect().width > 0 && framed().document.getElementById('canvas').getBoundingClientRect().width > 0,
      'its Seedling room is open in the Seedling page', 60000);
  };
  /** One painted tile: the first terrain that changes it. */
  const place = async () => {
    const w = framed();
    const pick = (id, value) => {
      const e = w.document.getElementById(id);
      e.value = value;
      for (const type of ['input', 'change']) e.dispatchEvent(new w.Event(type, { bubbles: true }));
    };
    pick('genEditTool', 'paint');
    const terrain = [...w.document.getElementById('genEditTerrain').options].map((o) => o.value);
    const canvas = w.document.getElementById('canvas');
    const box = canvas.getBoundingClientRect();
    for (const t of terrain) {
      pick('genEditTerrain', t);
      canvas.dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: box.left + 0.3 * box.width, clientY: box.top + 0.3 * box.height }));
      if (w.__editorEdit.editList.length > 0) break;
    }
    return wait(() => w.__editorEdit.editList.length === 1, 'one edit in the Seedling page');
  };
  const upload = (value) => { doc().getElementById('labSetText').value = JSON.stringify(value); doc().getElementById('labSetLoad').click(); };

  try {
    if (!await openWorldRoom() || !await place()) return;
    edit();
    await editorSays('an edit there: the editor\'s Edit ▸ is refused', notOpenedText(region, 'maze', 'room-open'));
    upload(library);
    await wait(() => note() === LOAD_OVER_EDITS_TEXT, 'an edit there: the lab\'s own Load is refused');
    tc.assertEqual('…and the room is still open with its edit', '1/1', `${frames().length}/${framed()?.__editorEdit?.editList.length}`);

    framed().document.getElementById('genEditUndo').click();
    await wait(() => framed().__editorEdit.editList.length === 0, 'the edit is undone');
    upload(library);
    await wait(() => set()?.library_id === library.library_id && frames().length === 0, 'undone: the lab\'s own Load loads');

    if (!await openWorldRoom() || !await place()) return;
    framed().document.getElementById('genEditUndo').click();
    await wait(() => framed().__editorEdit.editList.length === 0, 'the edit is undone again');
    edit();
    await wait(() => set()?.openRoom === 0 && set().library_id?.startsWith(`hub-${region}-`), 'undone: the editor\'s Edit ▸ opens its room');
    await editorGivesUpItsRoom(tc, hub);

    if (!await openWorldRoom() || !await place()) return;
    const source = () => framed().document.getElementById('source');
    const leave = () => {
      source().value = 'generate';
      source().dispatchEvent(new (framed().Event)('change', { bubbles: true }));
    };
    const where = framed().location.search;
    leave();
    tc.assertEqual('an edit there: its SOURCE menu is refused and goes back, the room open with its edit, the address the same',
      `${SOURCE_OVER_EDITS_TEXT}|edit|0/1|true`, `${framed().document.getElementById('status').textContent}|${source().value}|`
      + `${framed().__editorEdit?.set?.openRoom}/${framed().__editorEdit?.editList.length}|${framed().location.search === where}`);
    framed().document.getElementById('genEditUndo').click();
    await wait(() => framed().__editorEdit.editList.length === 0, 'the edit is undone once more');
    leave();
    upload(library); // at once, while the page there is still switching
    await wait(() => set()?.library_id === library.library_id && frames().length === 0, 'left through its SOURCE menu: the lab\'s own Load loads');
  } finally {
    hub._closeRoomEditor();
  }
});

registerTest({
  id: FRAME_ROW_ID,
  name: 'Maze lab: a world\'s Seedling room open in the real Seedling page, with an edit, is not lost to Edit ▸ or to another load; undone, nothing is refused',
  description: 'lab-maze-older-issues (⚖ the maintainer 2026-12-20, 2026-12-21): the hosted maze lab on the row\'s own database (asserted '
    + 'absent), the real APWorld Editor in front, a world of a level set and a maze library. The Seedling page\'s own count of edits, read by the maze '
    + 'page, refuses both, and that page\'s SOURCE menu, with the approved sentences; at 0, or once the room there was left through its SOURCE menu, they go on. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabOwnSeedlingRoomKept,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

const SOURCE_ROW_ID = 'maze-lab-source-keeps-room';

/** ⛔ MUTANTS: the SOURCE menu of `mazeLabView.js` doesn't ask → the room is left; the refusal without `render` → the menu stays on GENERATE. */
const testMazeLabSourceKeepsRoom = (tc) => inMazeLab(tc, {
  rowId: SOURCE_ROW_ID, libraryId: 'source_menu', name: 'source menu row: a corridor', rows: ['#######', '#......', '#.....#', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, paste, openRoom, closeRoom, arm, pick, field, change, clickCell, doc, ops }) => {
  const win = () => doc().defaultView;
  const set = () => win().__mazeLab?.set ?? null;
  const at = (id) => doc().getElementById(id);
  const to = (value) => {
    at('source').value = value;
    at('source').dispatchEvent(new (win().Event)('change', { bubbles: true }));
  };
  const state = () => `${at('source').value}/${set()?.library_id}/${set()?.openRoom}/${ops()}`;
  const awayAndBack = (label) => {
    to('generate');
    tc.assertEqual(`${label}: SOURCE changes`, 'generate', at('source').value);
    to('set');
    tc.assertEqual(`…and back, the set is there with no room open`, `set/${library.library_id}/null`, `${at('source').value}/${set()?.library_id}/${set()?.openRoom}`);
  };
  const refused = (label) => {
    const [where, before] = [win().location.search, state()];
    at('status').textContent = '';
    to('generate');
    tc.assertEqual(`${label}: SOURCE is refused, and the lab says why`, SOURCE_OVER_EDITS_TEXT, at('status').textContent);
    tc.assertEqual('…the menu, the room, its edit and the address are as before', `${before}|true`, `${state()}|${win().location.search === where}`);
  };
  mazeLabPanel().raise();
  if (!await paste(library, 'the SET arm holds the set') || !await openRoom('without an edit')) return;
  awayAndBack('a room without edits');

  /* a wall */
  if (!await openRoom('for a wall')) return;
  at('labSetPalette').querySelector('button[data-type="wall"]').click();
  clickCell(2, 2);
  tc.reportCondition('the room has one edit', !!await tc.pollForCondition(() => ops() === 1, 'one edit', WAIT, 50));
  refused('a wall');
  /* a single level by SEND loses nothing here: the page stays where it is */
  const level = win().__mazeLab.payload;
  const before = state();
  const send = panelSend(level);
  send.press();
  await tc.pollForCondition(() => at('status').textContent.startsWith('loaded a '), 'a level by SEND is loaded', WAIT, 50);
  tc.assertEqual('a single level by SEND: the room stays open with its edit', `${before}|true`, `${state()}|${send.note().startsWith('SENT')}`);
  await closeRoom('the room with a wall');
  for (const [what, broken] of [['level', { hello: 1 }], ['set', { ...library, entries: [{}] }]]) {
    const other = panelSend(broken);
    at('status').textContent = '';
    other.press();
    await tc.pollForCondition(() => other.note() === SEND_NOT_LOADED_TEXT, `a broken ${what} by SEND: the panel answers`, WAIT, 50);
    tc.assertEqual(`a broken ${what} by SEND: the panel says it was not loaded, and the status line says why`, `${SEND_NOT_LOADED_TEXT}|true`,
      `${other.note()}|${at('status').textContent !== ''}`);
  }
  awayAndBack('after CLOSE');

  /* a trap that pulls you in: its placing is an edit like any other */
  if (!await openRoom('for a trap')) return;
  arm('hazardPull');
  pick('pullItem', 'Other item…');
  field('pullItemOther').value = 'Dark Suit';
  change(field('pullItemOther'));
  clickCell(3, 2);
  tc.reportCondition('a trap that pulls you in is one edit', !!await tc.pollForCondition(() => ops() === 1, 'the trap is placed', WAIT, 50));
  refused('a trap that pulls you in');
  doc().dispatchEvent(new (win().KeyboardEvent)('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  tc.reportCondition('Ctrl+Z undoes it', !!await tc.pollForCondition(() => ops() === 0 && set()?.openRoom === 0, 'the trap is undone', WAIT, 50));
  awayAndBack('undone');
});

registerTest({
  id: SOURCE_ROW_ID,
  name: 'Maze lab: the SOURCE menu does not leave a room that is open with edits',
  description: 'lab-leave-set-view (⚖ the maintainer 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent). SOURCE over a room '
    + 'with an edit (a wall; a trap that pulls you in) is refused with the approved sentence, and the menu, the room, its edit and the address stay. '
    + 'Without edits, undone or after CLOSE it changes, and the set is there on the way back. A single level by SEND leaves the room as it is. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabSourceKeepsRoom,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

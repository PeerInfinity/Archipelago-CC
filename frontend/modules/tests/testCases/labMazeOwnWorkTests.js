// ⛓ lab-maze-older-issues (⚖ the maintainer 2026-12-20, 2026-12-21) — the in-app row for A PERSON'S OWN WORK IN THE MAZE LAB: the hosted
// lab on the row's OWN database (asserted absent) and the real APWorld Editor in front of it. A changed set whose save fails is not
// replaced by the editor's Edit ▸, and both say why; pressed again, the set is a draft in the library when the editor's room is in its
// place. An own room with an edit refuses Edit ▸ and the lab's own Load, writing nothing. ⛔ MUTANTS: the page declares no `keepOwnWork`
// → the first press replaces the set; no `ownRoomEdits` → the last Edit ▸ replaces the room.
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after the sink tool's row.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { notOpenedText } from '../../procgenLab/labOpeningTexts.js';
import { LOAD_OVER_EDITS_TEXT, SET_NOT_KEPT_TEXT } from '../../mazeRoom/mazeKeepOwnWork.js';

const ROW_ID = 'maze-lab-own-work-kept';
const WAIT = 20000;
const HUB_WORLD = './presets/procgen_maze/AP_1/AP_1_rules.json';
const HUB = '.apworld-editor-panel';

const testMazeLabOwnWorkKept = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'own_work', name: 'own work row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, paste, openRoom, clickCell, says, doc, ops }) => {
  const win = () => doc().defaultView;
  const set = () => win().__mazeLab?.set ?? null;
  const saves = () => win().__labLibrary?.saves ?? [];
  const wait = (fn, label) => tc.pollForCondition(fn, label, WAIT, 50);

  /* ── the editor, with a maze region ── */
  await tc.loadRulesFromFile(HUB_WORLD);
  await tc.stateManager.pingWorker(ROW_ID, 8000);
  tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' });
  const hub = await tc.pollForValue(() => {
    const p = document.querySelector(HUB)?.__panel;
    return p?.rulesDoc ? p : null;
  }, 'the APWorld Editor holds a document', WAIT, 50);
  const region = hub && Object.entries(hub.rulesDoc.preset_sidecars[hub.playerId]).find(([, e]) => e.substrate === 'maze')?.[0];
  tc.reportCondition(`the APWorld Editor holds a maze region (${region})`, !!region);
  if (!region) return;
  const edit = () => {
    hub._selectTab('regions');
    document.querySelector(`${HUB} .apworld-region-block[data-region-name="${region}"] .apworld-edit-room`)?.click();
  };
  const editorSays = async (label, want) => {
    await wait(() => hub._opMessage === want, label);
    tc.assertEqual(label, want, String(hub._opMessage));
  };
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
    const listed = () => [...doc().querySelectorAll('#labSetRecentList .recentSet')].map((l) => l.dataset.lineage);
    await wait(() => listed().length > 0, 'Recent sets lists it');
    tc.assertEqual('…and Recent sets lists it', saved.map((s) => s.lineage_id).join(), listed().join());

    /* ── 3. an own room with an edit ── */
    hub._closeRoomEditor();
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
    tc.assertEqual('the room is still open with its edit, and nothing was saved', `${library.library_id}/0/1/${before}`,
      `${set()?.library_id}/${set()?.openRoom}/${ops()}/${saves().length}`);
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
    + 'saved once and listed under Recent sets, and the editor\'s room opens. An own room with an edit refuses Edit ▸ and the lab\'s own Load. '
    + 'Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabOwnWorkKept,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

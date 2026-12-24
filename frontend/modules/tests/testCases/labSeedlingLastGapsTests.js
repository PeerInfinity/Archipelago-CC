// ⛓ lab-last-gaps (⚖ the maintainer 2026-12-22) — in-app rows for a person's work in the hosted Seedling lab that was still lost or changed
// on the way: the lab on the row's OWN database, its own buttons, and the lab panel's own SEND. No game is started.
// ⛔ MUTANTS (red here): see the list in front of each row.
import { registerTest } from '../testRegistry.js';
import { SEND_NOT_LOADED_TEXT } from '../../procgenLab/labOpeningTexts.js';
import { inSeedlingLab, paintMadeIn } from './labSeedlingKeepWorkTests.js';

const BOOT_WAIT = 60000; // the page boots in the frame, or its GENERATE view solves a level
const ENTRY = { category: 'Seedling JS lab', enabled: false }; // off by default — runs only in the test-substrates mode

const STEP_ROW = 'seedling-lab-made-level-loads-again';

// ⛔ MUTANTS: `payloadStep` reading the form's target → a file of step 0 comes back as the last step; the load stopping at a step that kept
// nothing → a file made past one comes back short, and DIFFERS; no `updateEditButtons` after the replayed edits → UNDO is dead after the load.
const testMadeLevelLoadsAgain = (tc) => inSeedlingLab(tc, STEP_ROW, async (ui) => {
  const { wait, win, at } = ui;
  const made = () => win().__editorGenerate;
  const file = () => JSON.parse(JSON.stringify(win().__editorGenerated));
  const idle = () => !at('genRunAll').disabled && !at('genReset').disabled;
  const paint = paintMadeIn(tc, ui);
  const press = async (id, step, label) => { at(id).click(); return wait(() => made().step === step && made().edits === 0 && idle(), label, BOOT_WAIT); };
  /** What is on the screen, downloaded and sent back: the same step, edits, directives and level, and the page says so. */
  const live = () => ['genEditUndo', 'genEditRedo', 'genEditSolve'].filter((id) => !at(id).disabled).join();
  /** ⚖ the maintainer 2026-12-22: UNDO can be pressed at once when the loaded file has an edit, and only then. */
  const undoes = async (label) => {
    const edited = file().edits.length > 0;
    tc.assertEqual(`${label}: UNDO can be pressed ${edited ? 'at once' : 'by nobody: no edit'}, and there is nothing to REDO`, `${edited}/false`,
      `${!at('genEditUndo').disabled}/${!at('genEditRedo').disabled}`);
    if (!edited) return true;
    tc.reportCondition('…and SOLVE can be pressed', !at('genEditSolve').disabled);
    at('genEditUndo').click();
    if (!await wait(() => made().edits === 0 && idle(), '…a press takes the edit back')) return false;
    tc.assertEqual('…then UNDO is grey and REDO is not', 'genEditRedo,genEditSolve', live());
    return true;
  };
  const comesBack = async (label) => {
    const sent = file();
    at('genDownload').click(); // its edits are kept, so SEND is free
    const before = win().__editorGenerate;
    ui.send(sent);
    if (!await wait(() => made() && made() !== before && made().payloadCheck && idle() && ui.panelNote().startsWith('SENT'), `${label}: it is loaded`, BOOT_WAIT)) return false;
    const now = file();
    tc.assertEqual(`${label}: at its step, with its edits and directives`, `${sent.step}/${sent.edits.length}/${sent.directives.length}`,
      `${now.step}/${now.edits.length}/${now.directives.length}`);
    tc.assertEqual('…the same level', JSON.stringify(sent.level), JSON.stringify(now.level));
    tc.assertEqual('…and the page finds no difference', '', made().payloadCheck.differences.join());
    return undoes(label);
  };
  /** The same file by `?gen=`: the address names it, and the frame's own `fetch` answers for it. */
  const comesByGen = async (label, sent) => {
    const FILE = '/__made-level-loads-again.json';
    const real = win().fetch;
    win().fetch = (url, ...rest) => (String(url).endsWith(FILE) ? Promise.resolve(new (win().Response)(JSON.stringify(sent))) : real.call(win(), url, ...rest));
    try {
      ui.answers(true);
      ui.sourceTo('edit');
      if (!await ui.arrives('edit', `${label}: EDIT is up`)) return false;
      const q = new URLSearchParams(win().location.search);
      q.set('gen', FILE);
      win().history.replaceState(null, '', `${win().location.pathname}?${q}`);
      win().__editorGenerate = null;
      ui.sourceTo('generate');
      if (!await wait(() => made()?.payloadCheck && idle(), `${label}: it is loaded`, BOOT_WAIT)) return false;
      tc.assertEqual(`${label}: at its step, with its edits`, `${sent.step}/${sent.edits.length}`, `${file().step}/${file().edits.length}`);
      return await undoes(label);
    } finally {
      win().fetch = real;
    }
  };

  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'GENERATE is up') || !await wait(idle, 'nothing runs', BOOT_WAIT)) return;
  const last = Number(at('genCount').value);
  // ⛓ lab-small-things (⚖ the maintainer 2026-12-24): in a room just opened, with no step and no edit, SOLVE can be pressed, and UNDO and REDO can't.
  // ⛔ MUTANT: the editor's `onChange` without its `updateEditButtons` (it runs when the editor is mounted) → SOLVE stays grey.
  tc.assertEqual('a new room has no step and no edit, and only SOLVE can be pressed', '0/0/genEditSolve', `${made().step}/${made().edits}/${live()}`);
  at('genEditCert').textContent = '';
  at('genEditSolve').click();
  await wait(() => at('genEditCert').textContent.startsWith('✔ CERTIFIED') && idle(), 'a press on SOLVE gives the result', BOOT_WAIT);
  tc.assertEqual('…and changes nothing else', '0/0/genEditSolve', `${made().step}/${made().edits}/${live()}`);
  ui.answers(true);
  if (!await press('genReset', 0, 'the skeleton') || !await paint('step 0 has one edit')) return;
  const first = file();
  if (!await comesBack('step 0')) return;
  tc.assertEqual('…and the form still asks for as many obstacles', String(last), at('genCount').value);
  if (!await press('genReset', 0, 'RESET after the load') || !await comesBack('step 0 after RESET, no edit')) return;
  if (!await press('genStep', 1, 'step 1') || !await paint('step 1 has one edit')) return;
  const second = file();
  if (!await comesBack('step 1')) return;
  ui.fire('genCount', String(last)); // a file of step 1 asks for one obstacle
  if (!await press('genRunAll', last, 'the last step') || !await paint('the last step has one edit') || !await comesBack('the last step')) return;

  /* a directed attempt on the skeleton */
  if (!await press('genReset', 0, 'the skeleton again')) return;
  at('genRoster').querySelector('button[data-attempt]').click();
  if (!await wait(() => file().directives.length === 1 && idle(), 'one directed attempt on the skeleton', BOOT_WAIT) || !await comesBack('step 0 with a directive')) return;

  /* a step past one that kept nothing: seed 2 with one try has one on the way to 6 */
  for (const [id, value] of [['genSeed', '2'], ['genCount', '6'], ['genTries', '1'], ['genK', '1']]) ui.fire(id, value);
  if (!await press('genReset', 0, 'another form')) return;
  let short = 0;
  for (let step = 1; step <= 6; step += 1) {
    if (!await press('genStep', step, `STEP to ${step}`)) return;
    if (step < 6 && ui.status().includes('SATURATED')) short += 1;
  }
  tc.reportCondition(`a step on the way kept nothing (${short})`, short > 0);
  if (!await comesBack('past it')) return;

  /* the same files, named by the address */
  if (!await comesByGen('?gen= at step 0', first) || !await comesByGen('?gen= at step 1', second)) return;
  /* a file whose level isn't the one its edits make: DIFFERS, and the buttons are right all the same */
  if (!await comesByGen('?gen= of another level', { ...first, level: second.level }) || !await comesByGen('?gen= without an edit', { ...second, edits: [] })) return;
  tc.reportCondition('…both are said to differ', made().payloadCheck.differences.includes('level'));
});

registerTest({
  id: STEP_ROW,
  name: 'Seedling lab: a generated level comes back at the step it was made at',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted Seedling lab on the row\'s own database (asserted absent). A level of GENERATE at the first, second and last step, '
    + 'each with an edit, one with a directed attempt and one past a step that kept nothing are downloaded and sent back by the panel\'s SEND: the same step, edits and level, and no DIFFERS. By SEND and by ?gen=, UNDO '
    + 'can be pressed at once when the file has an edit, takes it back, and stays grey when it has none. Before all that, SOLVE is pressed in the new, empty room and gives its result.',
  testFunction: testMadeLevelLoadsAgain,
  ...ENTRY,
});

const OPEN_ROW = 'seedling-lab-keeps-made-in-edit';
const LEVEL = 900; // the number every generated level has
const ask = (what) => `Level ${LEVEL} has unsaved edits. Discard them and ${what}?`;
const oelFirst = (head, press) => `The ${head}, because level ${LEVEL} has unsaved edits. Press "Download the ROOM as OEL", then press ${press} again.`;

// ⛔ MUTANTS: the hand-over without `unkept` → every way out drops GENERATE's edits; `unkept` as "has edits" → a level downloaded in GENERATE
// still asks; the PAYLOAD counted as a download → SOURCE is free after it, and nothing brings the edits back.
const testKeepsMadeInEdit = (tc) => inSeedlingLab(tc, OPEN_ROW, async (ui) => {
  const { wait, win, at, ed, level, makeSet, overlay } = ui;
  const atlasBase = ed().base;
  const [mine, theirs] = [makeSet('made-in-edit-mine'), makeSet('made-in-edit-theirs')];
  const idle = () => !at('genRunAll').disabled && !at('genReset').disabled;
  const paintMade = paintMadeIn(tc, ui);
  /** GENERATE, its level painted or not, and "Open in editor". */
  const openMade = async (label, { edit = true, first = () => {} } = {}) => {
    ui.answers(true);
    ui.sourceTo('generate');
    if (!await ui.arrives('generate', `${label}: GENERATE is up`) || !await wait(idle, `${label}: nothing runs`, BOOT_WAIT)) return false;
    if (edit && !await paintMade(`${label}: the level has one edit`)) return false;
    first();
    win().__editorArm = null;
    at('genOpenEditor').click();
    ui.answers(false);
    return await ui.arrives('edit', `${label}: it is open in EDIT`) && wait(() => ed().base.kind === 'generate' && ed().edits === 0, `${label}: as a level of GENERATE`);
  };
  const free = async (label) => {
    ui.answers(false);
    ui.sourceTo('generate');
    if (!await ui.arrives('generate', `${label}: SOURCE changes`)) return;
    tc.assertEqual('…without a question', 0, ui.asked.length);
  };

  /* ── 1. every way out, with GENERATE's edit unsaved and a set held ── */
  ui.loadBox(mine);
  if (!await wait(() => ed()?.set?.set_id === mine.set_id, 'the lab holds a set') || !await openMade('edited')) return;
  tc.assertEqual('the level has its number', LEVEL, ed().level.level);
  const doors = async (label) => {
    await ui.cancelled(`${label}: the SOURCE menu`, () => ui.fire('source', 'generate'), ask('change the source'));
    await ui.cancelled(`${label}: another level`, () => ui.fire('editLevel', '3'), ask('open level 3'));
    await ui.cancelled(`${label}: OPEN of a room`, () => at('editSetRowOpen_0').click(), ask('open room 0'));
    await ui.cancelled(`${label}: a level in the LOAD box`, () => ui.loadBox({ base: { ...atlasBase, level: 5 }, edits: [] }), ask('load this level'));
    await ui.refused(`${label}: a level by SEND`, () => ui.send(level), oelFirst('level was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
    await ui.refused(`${label}: a set by SEND`, () => ui.send(theirs), oelFirst('set was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
    await ui.refused(`${label}: an overlay by SEND`, () => ui.send(overlay), oelFirst('overlay was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
    await ui.editRefused(`${label}: a panel's Edit ▸`, theirs, oelFirst('room was not opened', 'Edit ▸'));
  };
  await doors('from GENERATE');

  /* ── 2. what frees it, and what doesn't ── */
  if (!await ui.paint('one more edit, made in EDIT') || !await ui.undo('…and undone')) return;
  await ui.cancelled('UNDO of EDIT\'s own edit: SOURCE still asks', () => ui.fire('source', 'generate'), ask('change the source'));
  at('editDownload').click();
  await ui.cancelled('the PAYLOAD downloaded: SOURCE still asks', () => ui.fire('source', 'generate'), ask('change the source'));
  at('editDownloadOel').click();
  if (!await ui.paint('the OEL downloaded, then an edit in EDIT')) return;
  await ui.refused('…that edit is named the same way', () => ui.send(level), oelFirst('level was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  if (!await ui.undo('it is undone')) return;
  await free('the OEL downloaded');

  /* ── 3. nothing to lose: no question ── */
  if (!await openMade('unedited', { edit: false })) return;
  await free('a level without edits');
  if (!await openMade('downloaded in GENERATE', { first: () => at('genDownload').click() })) return;
  await free('downloaded in GENERATE');

  /* ── 4. OK drops it, and the next level is clean ── */
  if (!await openMade('discarded')) return;
  ui.answers(true);
  ui.fire('editLevel', '3');
  if (!await wait(() => ed().base.kind === 'atlas' && ed().base.level === 3, 'OK: level 3 is open')) return;
  tc.assertEqual('…after the question', ask('open level 3'), ui.asked.join('|'));
  await free('level 3, unedited');
});

registerTest({
  id: OPEN_ROW,
  name: 'Seedling lab: edits made in GENERATE are not lost in EDIT without a question',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted Seedling lab on the row\'s own database (asserted absent). A level painted in GENERATE and opened in EDIT asks at the '
    + 'SOURCE menu, another level, a room and the LOAD box, and refuses SEND and Edit ▸; the OEL download frees it, the payload and an UNDO do not; without unsaved edits nothing is asked.',
  testFunction: testKeepsMadeInEdit,
  ...ENTRY,
});

const LATE_ROW = 'seedling-lab-saves-after-edit-is-left';

// ⛔ MUTANTS: the late writer not made → the changed set is under no "Recent sets"; the returned EDIT not waiting for it → its next save opens
// a second entry; the saves copied instead of taken → one change is saved twice; an outdated reading of
// "Recent sets" that still writes → a double press lists every set twice.
const testSavesAfterEditIsLeft = (tc) => inSeedlingLab(tc, LATE_ROW, async (ui) => {
  const { wait, win, at, ed, makeSet } = ui;
  const [MINE, LATE, FLUSHED] = ['late-save-first', 'late-save-again', 'late-save-with-writer'];
  const saves = () => win().__labLibrary?.saves ?? [];
  // ⛓ by its name: the stamp in a set's id is another one once it was saved with a change
  const holds = (name, rooms, label) => wait(() => ed()?.set?.set_id.startsWith(name) && ed().set.rooms === rooms, label);
  const landed = (n, label) => wait(() => saves().length === n && saves().every((s) => s.status === 'saved') && win().__labLibrary.inFlight === 0, label);
  /** A room added, and in the same moment another view: the writer had no time to load for this EDIT. */
  const addAndLeave = (label) => {
    at('editSetAddRoom').click();
    ui.sourceTo('replay');
    return ui.arrives('replay', label);
  };
  const back = async (label) => { ui.sourceTo('edit'); return ui.arrives('edit', label); };

  /* the library's worker, whose saves can be held back */
  const Real = win().Worker;
  const held = [];
  let holding = false;
  win().Worker = class extends Real {
    postMessage(msg, ...rest) {
      if (holding && msg.type === 'save') held.push(() => super.postMessage(msg, ...rest));
      else super.postMessage(msg, ...rest);
    }
  };
  ui.answers(false);

  /* ── 1. left, saved, and back ── */
  ui.loadBox(makeSet(MINE));
  if (!await holds(MINE, 2, 'the lab holds a set')) return;
  tc.reportCondition('the library\'s writer has not loaded yet', !win().__labLibrary);
  if (!await addAndLeave('a room is added, and REPLAY is up') || !await landed(1, 'the changed set is saved all the same')) return;
  const line = at('editLibraryStatus')?.textContent ?? '';
  tc.assertEqual('…and nothing is said about it in this view', '', line);
  if (!await back('EDIT is back') || !await holds(MINE, 3, '…with the changed set')) return;
  at('editLoadRecent').click();
  await wait(() => win().__labLibrary.recent?.length === 1, '"Recent sets" lists one set');
  tc.assertEqual('…and coming back saved nothing more', 1, saves().length);
  at('editSetAddRoom').click();
  if (!await landed(2, 'the next change is saved')) return;
  tc.assertEqual('…into the same entry', saves()[0].lineage_id, saves()[1].lineage_id);

  /* ── 2. EDIT back while the first save of a set is running, and left once more: with no writer up when it was left, and with one ── */
  const leftTwice = async (name, before) => {
    ui.loadBox(makeSet(name));
    if (!await holds(name, 2, `${name}: it is loaded`)) return false;
    holding = true;
    if (!await addAndLeave(`${name}: a room is added, and REPLAY is up`) || !await wait(() => held.length === 1, '…its save is running')) return false;
    if (!await back('…EDIT is back while it runs') || !await holds(name, 3, '…with that set')) return false;
    if (!await addAndLeave('…one more room, and REPLAY again')) return false;
    tc.assertEqual('…the second save waits for the first', 1, held.length);
    holding = false;
    held.splice(0).forEach((go) => go());
    if (!await landed(before + 2, '…both are saved, each once')) return false;
    const entries = saves().map((s) => s.lineage_id);
    tc.assertEqual('…into one entry', entries[before], entries[before + 1]);
    tc.reportCondition('…of its own', !entries.slice(0, before).includes(entries[before]));
    return await back('…EDIT is back') && holds(name, 4, '…with both rooms');
  };
  ui.sourceTo('replay');
  if (!await ui.arrives('replay', 'REPLAY is up') || !await back('an EDIT that has saved nothing yet') || !await leftTwice(LATE, 2)) return;
  at('editSetAddRoom').click();
  if (!await landed(5, 'one more change: the writer is up') || !await leftTwice(FLUSHED, 5)) return;

  /* ── 3. what was saved ── */
  for (const [name, rooms] of [[MINE, 4], [LATE, 5], [FLUSHED, 4]]) {
    win().__labLibrary.recent = null; // ⛓ the list of before is still shown while this one is read
    at('editLoadRecent').click();
    at('editLoadRecent').click(); // ⚖ the maintainer 2026-12-22: each set once, however often it is pressed
    const rows = () => [...at('editRecentList').children].filter((r) => r.textContent.includes(name));
    if (!await wait(() => win().__labLibrary.recent?.length === 3 && rows().length === 1, `${name}: "Recent sets" lists it once, among three`)) return;
    await new Promise((r) => setTimeout(r, 500)); // the other press's reading has ended too
    tc.assertEqual('…pressed twice, each set is there once', '3/1', `${at('editRecentList').children.length}/${rows().length}`);
    rows()[0].querySelector('button').click();
    if (!await holds(name, rooms, '…and it opens with its new rooms')) return;
  }
  tc.assertEqual('no question was asked', 0, ui.asked.length);
});

registerTest({
  id: LATE_ROW,
  name: 'Seedling lab: a changed set is saved although EDIT was left in the same moment',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted Seedling lab on the row\'s own database (asserted absent). A set is changed and the view with it, before the library\'s '
    + 'writer has loaded: the set is under "Recent sets" once, and a person who comes back while the save runs goes on in the same entry.',
  testFunction: testSavesAfterEditIsLeft,
  ...ENTRY,
});

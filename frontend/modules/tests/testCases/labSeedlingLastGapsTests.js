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
// nothing → a file made past one comes back short, and DIFFERS.
const testMadeLevelLoadsAgain = (tc) => inSeedlingLab(tc, STEP_ROW, async (ui) => {
  const { wait, win, at } = ui;
  const made = () => win().__editorGenerate;
  const file = () => JSON.parse(JSON.stringify(win().__editorGenerated));
  const idle = () => !at('genRunAll').disabled && !at('genReset').disabled;
  const paint = paintMadeIn(tc, ui);
  const press = async (id, step, label) => { at(id).click(); return wait(() => made().step === step && made().edits === 0 && idle(), label, BOOT_WAIT); };
  /** What is on the screen, downloaded and sent back: the same step, edits, directives and level, and the page says so. */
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
    return true;
  };

  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'GENERATE is up') || !await wait(idle, 'nothing runs', BOOT_WAIT)) return;
  const last = Number(at('genCount').value);
  ui.answers(true);
  if (!await press('genReset', 0, 'the skeleton') || !await paint('step 0 has one edit') || !await comesBack('step 0')) return;
  tc.assertEqual('…and the form still asks for as many obstacles', String(last), at('genCount').value);
  if (!await press('genReset', 0, 'RESET after the load') || !await comesBack('step 0 after RESET, no edit')) return;
  if (!await press('genStep', 1, 'step 1') || !await paint('step 1 has one edit') || !await comesBack('step 1')) return;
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
  await comesBack('past it');
});

registerTest({
  id: STEP_ROW,
  name: 'Seedling lab: a generated level comes back at the step it was made at',
  description: 'lab-last-gaps (⚖ the maintainer 2026-12-22): the hosted Seedling lab on the row\'s own database (asserted absent). A level of GENERATE at the first, second and last step, '
    + 'each with an edit, one with a directed attempt and one past a step that kept nothing are downloaded and sent back by the panel\'s SEND: the same step, edits and level, and no DIFFERS.',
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

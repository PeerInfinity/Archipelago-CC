// ⛓ lab-last-gaps (⚖ the maintainer 2026-12-22) — in-app rows for a person's work in the hosted Seedling lab that was still lost or changed
// on the way: the lab on the row's OWN database, its own buttons, and the lab panel's own SEND. No game is started.
// ⛔ MUTANTS (red here): see the list in front of each row.
import { registerTest } from '../testRegistry.js';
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

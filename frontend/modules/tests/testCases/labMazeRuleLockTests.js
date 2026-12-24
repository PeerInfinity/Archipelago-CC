// ⛓ F8 lab-maze-rule-locks (⚖ the maintainer 2026-12-22, 21ddceee) — the in-app rows for the tool "Lock with a rule" and the two lists
// beside the Obstacle and Item brushes, one per page of the hosted maze lab. The cases are `mazeRoom/mazeRuleLocks.test.js` and
// `mazeRoom/mazeLabRuleLockTools.test.js`; the rows show that the pages are wired: the form keeps the field being typed in, a changed
// rule stops every approved way out until it is saved or cancelled, and what is saved is in the file, the set and the export.
// ⛔ MUTANTS: `refusedOverRuleLock` → never → each way out reds; `renderRuleLockForm` always building again → "the field keeps the
// focus" reds; `renderPalette` without its focus line → "the list keeps the focus" reds.
//
// ⛓ The rows SET their own state (⚖): the frame is loaded by the row and put back on its boot `src`; the set row has its own database.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { inRoomPage } from './labMazeRoomPageThingsTests.js';

const ROOM_ROW = 'maze-lab-rule-lock-room-page';
const SET_ROW = 'maze-lab-rule-lock-set';
const UNSAVED = 'The lock\'s rule isn\'t saved yet. Press "Change this tile" or "Cancel" first.';
const has = (item_name) => ({ rule: 'Has', args: { item_name } });

/** The drivers of one page's form and lists: `box`/`palette` are the ids of its boxes, `at` finds an element of the page. */
function formOf(at, box, palette) {
  const q = (sel) => at(box).querySelector(sel);
  const fire = (el, type) => el.dispatchEvent(new (el.ownerDocument.defaultView.Event)(type, { bubbles: true }));
  return {
    shown: () => !at(box).hidden,
    text: (name) => q(`[data-feature="${name}"]`)?.textContent ?? '',
    button: (name) => q(`button[data-feature="${name}"]`),
    item: () => q('input[type="text"]'),
    count: () => q('input[type="number"]'),
    type: (el, value) => { el.focus(); el.value = value; fire(el, 'input'); },
    places: (type) => at(palette).querySelector(`select[data-places="${type}"]`),
    brush: (type) => at(palette).querySelector(`button[data-type="${type}"]`),
    choose: (sel, value) => { sel.focus(); sel.value = value; fire(sel, 'change'); },
  };
}

const LOCK = Object.freeze({ x: 4, y: 1 });
const TWIN = Object.freeze({ x: 4, y: 3 });
const NEW = Object.freeze({ x: 2, y: 3 });
/** Two rows of floor; one lock on two tiles; a character where the new lock goes. */
const ROOM = Object.freeze({
  width: 7, height: 5, tiles: ['#######', '#......', '#######', '#.....#', '#######'].flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))),
  entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'exit_0', x: 6, y: 1 }], items: [], obstacles: [{ ...LOCK, id: 'M' }, { ...TWIN, id: 'M' }],
  obstacleLib: { M: { id: 'M', name: 'Gate', clear_set_type: 'rule', clear_rule: has('Shield'), color: '#123456' } },
  things: [{ id: 'thing_0', ...NEW, kind: 'character', concept: 'row:character/guard', name: 'Guard', color: '#12ab34', symbol: 'G', description: 'A guard.', says: 'Halt!' }],
});
const OTHER = Object.freeze({ width: 5, height: 3, tiles: Array(15).fill(0), entrance: { x: 0, y: 1 }, exits: [{ exit_id: 'exit_0', x: 4, y: 1 }], obstacles: [], items: [] });

const testRoomPage = (tc) => inRoomPage(tc, async ({ lab, at, said, level, things, wait, clickCell, source, upload, download, open }) => {
  const form = formOf(at, 'labRuleLockForm', 'labPalette');
  const ruleOn = (p) => level().obstacleLib?.[(level().obstacles ?? []).find((o) => o.x === p.x && o.y === p.y)?.id]?.clear_rule ?? null;
  const shows = (p, item) => JSON.stringify(ruleOn(p)) === JSON.stringify(has(item));
  const send = (room) => { lab.box.value = JSON.stringify(room); lab.sendButton.click(); };
  // ⛓ the button switches the tool off again, and a load leaves the tool as it was
  const arm = () => { if (!form.shown()) at('labFeatureTools').querySelector('button[data-feature="ruleLock"]').click(); };
  const isRoom = () => level().width === ROOM.width && level().obstacleLib?.M !== undefined;
  at('labText').value = JSON.stringify(ROOM);
  at('labLoad').click();
  if (!await wait(isRoom, 'the row\'s room is loaded')) return;

  // ── the lists ──
  tc.assertEqual('the lists start with what the brushes place', JSON.stringify(['door_red', 'victory']), JSON.stringify([form.places('obstacle').value, form.places('item').value]));
  // ⛓ lab-small-things (⚖ the maintainer 2026-12-24): the lists show the name with the id. ⛔ MUTANT: `placesChoices` labels with the id alone.
  const shown = (type) => form.places(type).selectedOptions[0].textContent;
  tc.assertEqual('…and show its name, with the id in brackets', JSON.stringify(['Red Door (door_red)', 'Victory (victory)']), JSON.stringify([shown('obstacle'), shown('item')]));
  const list = form.places('obstacle');
  form.choose(list, 'door_blue');
  form.brush('obstacle').click();
  clickCell({ x: 3, y: 1 });
  await wait(() => level().obstacles.some((o) => o.x === 3 && o.y === 1 && o.id === 'door_blue'), 'the Obstacle brush places the door that was chosen');
  form.places('obstacle').focus();
  arm();
  tc.reportCondition('the list keeps the focus when the page draws', at('labPalette').ownerDocument.activeElement === form.places('obstacle') && list === form.places('obstacle'));

  // ── a new lock, on a character's tile ──
  tc.assertEqual('the form is the next lock\'s', 'New lock. It opens with:', form.text('ruleLockHeading'));
  tc.reportCondition('…without the note on hand rules, which this page does not have', !form.text('ruleLockNotes').includes('hand rule'));
  clickCell(NEW);
  await wait(() => said() === 'Choose the item that opens the lock first.' && ruleOn(NEW) === null, 'no item: refused, and nothing is placed');
  const field = form.item();
  form.type(field, 'Sword');
  clickCell(NEW);
  await wait(() => said().includes(`Placed a lock at (${NEW.x},${NEW.y}), opened by Sword.`) && shows(NEW, 'Sword'), 'the lock is placed');
  tc.reportCondition('…its character stands on another tile', things().length === 1 && (things()[0].x !== NEW.x || things()[0].y !== NEW.y));
  tc.reportCondition('…and the field keeps the focus, for the next one', form.item() === field && field.ownerDocument.activeElement === field);

  // ── the shared lock, a changed rule, and the ways out ──
  clickCell(LOCK);
  await wait(() => form.text('ruleLockHeading') === 'This lock opens with:' && form.item().value === 'Shield', 'a click on a lock shows its rule');
  tc.reportCondition('…and that two tiles share it', form.text('ruleLockNotes').includes('2 tiles share this lock.'));
  tc.reportCondition('…with nothing to change yet', form.button('ruleLockThis').disabled && form.button('ruleLockAll').disabled);
  form.type(form.item(), 'Wand');
  tc.reportCondition('a changed rule can be saved', !form.button('ruleLockThis').disabled && !form.button('ruleLockAll').disabled);
  const before = JSON.stringify(level());
  const ways = [
    ['the SOURCE menu', () => source('generate')], ['"Open"', open], ['Load from box', () => { at('labText').value = JSON.stringify(OTHER); at('labLoad').click(); }],
    ['an upload', () => upload(JSON.stringify(OTHER))], ['SEND', () => send(OTHER)],
    ['a click on another lock', () => clickCell(NEW)],
  ];
  for (const [way, press] of ways) {
    at('status').textContent = '';
    press();
    await wait(() => said() === UNSAVED && JSON.stringify(level()) === before && form.shown() && form.item().value === 'Wand' && at('source').value === 'edit',
      `${way} is refused, with the sentence; room and form stay`);
  }
  await wait(() => lab.noteEl.textContent === 'The lab did not load this. Its status line says why.', 'the panel says that its SEND was not loaded');
  at('status').textContent = '';
  clickCell(LOCK);
  tc.assertEqual('a click on the same lock keeps the change, without a message', JSON.stringify(['Wand', '—']), JSON.stringify([form.item().value, said()]));
  form.type(form.item(), 'Shield');
  tc.reportCondition('the old rule typed again is no change', form.button('ruleLockThis').disabled);
  form.type(form.item(), 'Wand');
  form.button('ruleLockThis').click();
  await wait(() => said().includes(`The lock at (${LOCK.x},${LOCK.y}) now opens with Wand.`) && shows(LOCK, 'Wand') && shows(TWIN, 'Shield'), '"Change this tile" changes this one only');
  at('labUndo').click();
  await wait(() => shows(LOCK, 'Shield') && form.item().value === 'Shield', 'UNDO takes it back, in the form too');
  form.type(form.item(), 'Wand');
  form.button('ruleLockAll').click();
  await wait(() => said().includes('2 locks now open with Wand.') && shows(LOCK, 'Wand') && shows(TWIN, 'Wand'), '"Change all 2 tiles" changes both');

  // ── a count that is none ──
  form.type(form.count(), '1.5');
  form.button('ruleLockAll').click();
  await wait(() => said() === 'A count must be a whole number, 1 or more.' && shows(LOCK, 'Wand'), 'a count of 1.5 is refused');
  form.button('ruleLockCancel').click();
  tc.assertEqual('"Cancel" gives the brush\'s form back', JSON.stringify(['New lock. It opens with:', 'Sword']), JSON.stringify([form.text('ruleLockHeading'), form.item().value]));

  // ── the file, and SEND after Cancel ──
  const file = await download();
  const saved = JSON.stringify(level());
  tc.reportCondition('the file holds the edits with their record ids', JSON.stringify(JSON.parse(file).edits).includes('"op":"setRuleLock"'));
  send(OTHER);
  if (!await wait(() => level().width === OTHER.width, 'after "Cancel" the same SEND goes through')) return;
  upload(file);
  await wait(() => JSON.stringify(level()) === saved, 'the file uploaded again gives the same room');

  // ── a load of the app itself is never refused ──
  arm();
  clickCell(LOCK);
  await wait(() => form.item()?.value === 'Wand', 'the lock of the loaded room is selected');
  form.type(form.item(), 'Bow');
  lab.load(OTHER);
  await wait(() => level().width === OTHER.width, 'a load by the app itself goes through, and the changed rule goes with its room');
  source('generate');
  await wait(() => at('source').value === 'generate' && said() !== UNSAVED, '…so nothing holds the page any more');
});

const testSet = (tc) => inMazeLab(tc, {
  rowId: SET_ROW, libraryId: 'rule_locks', name: 'F8 rule lock row: a corridor', rows: ['#########', '#........', '#########'],
  item: { x: 7, y: 1, name: 'Past the lock' }, exit: { x: 8, y: 1 },
}, async ({ library, paste, reportRules, openRoom, closeRoom, arm, clickCell, says, doc, lab, ops }) => {
  const at = (id) => doc().getElementById(id);
  const form = formOf(at, 'labSetRuleLockForm', 'labSetPalette');
  const { stampLibraryIdentity } = await import(/* @vite-ignore */ new URL('./modules/procgenPipeline/regionLibraryValidator.js', document.baseURI).href);
  const two = stampLibraryIdentity({ ...library, entries: [library.entries[0], { ...structuredClone(library.entries[0]), entry_id: 'second', name: 'second' }] });
  if (!await paste(two, 'the SET arm holds the two-room library')) return;
  if (!await openRoom('author')) return;

  tc.assertEqual('the lists start with what the brushes place', JSON.stringify(['door_red', 'victory']), JSON.stringify([form.places('obstacle').value, form.places('item').value]));
  arm('ruleLock');
  tc.reportCondition('the form says what a hand rule is', form.text('ruleLockNotes') === 'This rule opens the lock in the room. A hand rule only changes what the export asks for.');
  form.type(form.item(), 'Sword');
  clickCell(LOCK.x, LOCK.y);
  await says('the lock is placed', `Placed a lock at (${LOCK.x},${LOCK.y}), opened by Sword.`);
  clickCell(LOCK.x, LOCK.y);
  tc.assertEqual('a click on it selects it, and is no edit', JSON.stringify(['This lock opens with:', 1]), JSON.stringify([form.text('ruleLockHeading'), ops()]));
  form.type(form.item(), 'Wand');
  for (const [way, press] of [
    ['CLOSE', () => at('editRoomClose').click()], ['opening the other room', () => at('editSetRowOpen_1').click()],
    ['the SOURCE menu', () => { at('source').value = 'generate'; at('source').dispatchEvent(new (doc().defaultView.Event)('change', { bubbles: true })); }],
  ]) {
    at('status').textContent = '';
    press();
    await says(`${way} is refused`, UNSAVED);
    tc.assertEqual('…room, edits and form stay', JSON.stringify([0, 1, 'Wand', 'set']), JSON.stringify([doc().defaultView.__mazeLab.set.openRoom, ops(), form.item().value, at('source').value]));
  }
  form.button('ruleLockThis').click();
  await says('the rule is changed', `The lock at (${LOCK.x},${LOCK.y}) now opens with Wand.`);
  form.type(form.item(), 'Bow');
  form.button('ruleLockCancel').click();
  at('editSetRowOpen_1').click();
  tc.reportCondition('after "Cancel" the older reason speaks: the room has edits', at('status').textContent.includes('room 0 is open with 2 unwritten edit(s)'));
  const closed = await closeRoom('after "Cancel"');
  const lockIn = (lib) => { const p = lib?.entries?.[0]?.payload; return p?.obstacleLib?.[p.obstacles.find((o) => o.x === LOCK.x)?.id]?.clear_rule ?? null; };
  tc.assertEqual('the saved set holds the changed rule', JSON.stringify(has('Wand').args), JSON.stringify(lockIn(closed)?.args));
  if (!await paste(stampLibraryIdentity({ ...library, entries: [closed.entries[0]] }), 'the changed room as a set of its own')) return;
  const { rules, library: kept } = await reportRules('locked');
  const text = JSON.stringify(rules?.regions ?? '');
  tc.reportCondition('rules.json asks for the Wand, and for nothing else the row typed', text.includes('Wand') && !text.includes('Sword') && !text.includes('Bow'));
  if (!kept || !await paste(kept, 'the saved set, pasted again') || !await openRoom('again')) return;
  arm('ruleLock');
  clickCell(LOCK.x, LOCK.y);
  tc.assertEqual('…has the lock with its rule', 'Wand', form.item()?.value);

  // ── ⚖ the maintainer 2026-12-23: a changed rule stops every way a person has to load a set; after "Cancel" the same press loads ──
  const view = doc().defaultView;
  const held = () => view.__mazeLab.set;
  const note = () => at('labSetLoadNote').textContent;
  const [{ writeBundle }, { loadJSZipBrowser, JSZIP_SCRIPT }] = await Promise.all(['documentBundle', 'loadJSZipBrowser']
    .map((name) => import(/* @vite-ignore */ new URL(`./modules/presets/${name}.js`, document.baseURI).href)));
  const zip = await writeBundle([{ kind: 'region-library', doc: kept }], { jszip: await loadJSZipBrowser({ src: JSZIP_SCRIPT }) });
  const upload = (content, name) => {
    const files = new view.DataTransfer();
    files.items.add(new view.File([content], name));
    at('labSetUpload').files = files.files;
    at('labSetUpload').dispatchEvent(new view.Event('change', { bubbles: true }));
  };
  const select = () => { if (!form.shown()) arm('ruleLock'); clickCell(LOCK.x, LOCK.y); };
  const loads = [
    ['the box', () => { at('labSetText').value = JSON.stringify(kept); at('labSetLoad').click(); }],
    ['a file', () => upload(JSON.stringify(kept), 'set.json')],
    ['a bundle', () => upload(zip, 'set.zip')],
    ['the panel\'s SEND', () => { lab.box.value = JSON.stringify(kept); lab.sendButton.click(); }],
    ['Recent sets', async () => {
      at('labSetRecentList').textContent = '';
      at('labSetRecent').click();
      (await tc.pollForValue(() => at('labSetRecentList').querySelector('.recentSet button'), 'Recent sets lists a set', 20000, 50))?.click();
    }],
    ['a served pack', () => at('labLibraryLoad').click()],
  ];
  for (const [way, press] of loads) {
    form.type(form.item(), 'Bow');
    at('status').textContent = '';
    at('labSetLoadNote').textContent = '';
    await press();
    await says(`a set from ${way} is refused`, UNSAVED);
    tc.assertEqual('…set, room and form stay, and the upload field is empty', JSON.stringify([kept.library_id, 0, 0, 'Bow', '']),
      JSON.stringify([held().library_id, held().openRoom, ops(), form.item()?.value, at('labSetUpload').value]));
    if (!way.includes('SEND')) tc.assertEqual('…and the note beside the load says so', UNSAVED, note());
    form.button('ruleLockCancel')?.click();
    await press();
    const loaded = !!await tc.pollForCondition(() => held()?.openRoom === null && held().mounted === true && note() !== UNSAVED, `after "Cancel", ${way} loads`, 30000, 50);
    tc.reportCondition(`after "Cancel" the same press loads the set from ${way}`, loaded);
    if (!loaded || !await paste(kept, 'the saved set again') || !await openRoom(`after ${way}`)) return;
    select();
    tc.assertEqual('…the room opened again has the saved rule', 'Wand', form.item()?.value);
  }
  if (!await paste(kept, 'an unchanged form does not stop a set') || !await openRoom('for the app')) return;

  // ── the app's own load is not refused, and a field that had the focus says nothing to a room that is gone ──
  // ⛓ typed as a person types: only then does the browser send the field's `change` when the field goes away
  select();
  form.item().focus();
  form.item().select();
  doc().execCommand('insertText', false, 'Bow');
  tc.assertEqual('…typed into the field', 'Bow', form.item().value);
  const thrown = [];
  const heard = (e) => thrown.push(e.message);
  view.addEventListener('error', heard);
  try {
    lab.load(kept);
    await tc.pollForCondition(() => held()?.openRoom === null, 'a load by the app closes the room', 30000, 50);
    tc.assertEqual('a load by the app goes through, without an error', JSON.stringify([null, []]), JSON.stringify([held().openRoom ?? null, thrown]));
  } finally { view.removeEventListener('error', heard); }

  // ── a counted lock beside a button: the note on the export, but not when a hand rule covers the lock ──
  const NOTE = 'The room can be played, but not exported';
  for (const covered of [false, true]) {
    const next = structuredClone(kept);
    const { payload } = next.entries[0];
    const id = payload.obstacles.find((o) => o.x === LOCK.x).id;
    payload.obstacleLib[id].clear_rule.args.count = 2;
    Object.assign(payload, { buttons: [{ x: 2, y: 1, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sw_A0' } } });
    if (covered) payload.hand_rules = [{ id: 'row_rule', at: { ...LOCK }, opens_from: null, covers: [{ lib: 'obstacleLib', id }], rule: has('Wand') }];
    if (!await paste(stampLibraryIdentity(next), `a counted lock, ${covered ? 'with' : 'without'} a hand rule`) || !await openRoom('counted')) return;
    arm('ruleLock');
    clickCell(LOCK.x, LOCK.y);
    tc.assertEqual('…the form shows its count, and the note only without a hand rule', JSON.stringify(['2', !covered]), JSON.stringify([form.count()?.value, form.text('ruleLockNotes').includes(NOTE)]));
    await closeRoom('counted, unchanged');
  }
});

registerTest({
  id: ROOM_ROW,
  name: 'Maze lab: a lock with its own rule on the single-room page, and the lists of the Obstacle and Item brushes',
  description: 'F8 lab-maze-rule-locks (⚖ the maintainer 2026-12-22): the hosted maze lab, single-room page. The brush places the door chosen in '
    + 'its list; a lock with a rule is placed on a character\'s tile; a lock on two tiles is changed on one, undone, and on both; while a changed '
    + 'rule waits, the SOURCE menu, "Open", Load from box, an upload, SEND and a click on another lock are refused with the sentence, and after "Cancel" SEND goes '
    + 'through; a count of 1.5 is refused; the downloaded file gives the same room. Frame put back.',
  testFunction: testRoomPage,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
  id: SET_ROW,
  name: 'Maze lab: a lock with its own rule in a room of a set, saved, exported and pasted again',
  description: 'F8 lab-maze-rule-locks (⚖ the maintainer 2026-12-22): the hosted maze lab on the row\'s own database (asserted absent). A lock with '
    + 'a rule is placed and changed; while the changed rule waits, CLOSE, opening the other room, the SOURCE menu and every way to load a set are refused with the '
    + 'sentence; after "Cancel" the room closes, rules.json asks for the item, and the saved set pasted again has the lock. Frame put back; '
    + 'world reloaded; database deleted.',
  testFunction: testSet,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

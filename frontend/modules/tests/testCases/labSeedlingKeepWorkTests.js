// ⛓ lab-leave-set-view (⚖ the maintainer 2026-12-21) — the in-app rows for A PERSON'S WORK IN THE SEEDLING LAB: the hosted lab on the row's
// OWN database (asserted absent), its own menus and boxes, and the lab panel's own SEND. The cases themselves are
// `seedlingDemo/watchKeepWork.test.js`; what these rows show is that the page asks at every door, before anything changes.
// ⛔ MUTANTS (red here): see the list in front of each row.
//
// ⛓ The rows SET their own state (⚖): a fresh frame on their own database, `window.confirm` of the frame recorded and answered, and at
// the end the frame back on its boot query and the database deleted. No game is started.
import { registerTest } from '../testRegistry.js';
import { labPanelInstances, openLabRoomEditor } from '../../procgenLab/labRoomEditor.js';
import { LEVEL_OVER_EDITS_TEXT, LOAD_OVER_EDITS_TEXT, OVERLAY_OVER_EDITS_TEXT, SEND_NOT_LOADED_TEXT, SOURCE_OVER_EDITS_TEXT } from '../../procgenLab/labOpeningTexts.js';
import { OVERLAY_OVER_SET_TEXT, SET_OVER_WORK_ELSEWHERE_TEXT, SET_OVER_WORK_TEXT, BY_EDIT, NOTHING_HELD, keepWorkVerdict } from '../../seedlingDemo/watchKeepWork.js';
import { ensureRoomEditorHost } from '../../procgenPipeline/regionEditors.js';
import { freshLabPage } from './labEditPlayItTests.js';
import { dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';

const WAIT = 20000;
const BOOT_WAIT = 60000; // the page boots in the frame, or its GENERATE view solves a level

/** The hosted Seedling lab in EDIT on the row's database, with what a person does there. Puts everything back. */
export async function inSeedlingLab(tc, rowId, body) {
  const dbName = dbNameOf(rowId);
  const lab = () => labPanelInstances().find((p) => p.substrate === 'seedling') ?? null;
  const win = () => lab()?.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab()?.iframe?.contentDocument ?? null; } catch { return null; } };
  const ed = () => { try { return win()?.__editorEdit ?? null; } catch { return null; } };
  const at = (id) => doc().getElementById(id);
  try {
    await startRowDb(tc, dbName);
    const host = await ensureRoomEditorHost('flash_seedling');
    tc.reportCondition('a Seedling lab panel is on screen', !!host?.ok && !!lab());
    if (!lab()) return tc.getOverallResult();
    lab().raise?.();
    if (!await freshLabPage(tc, lab, 'before the row')) return tc.getOverallResult();
    const wait = async (fn, label, ms = WAIT) => {
      const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, ms, 50);
      tc.reportCondition(label, ok);
      if (!ok) tc.log(`${label}: status "${at('status')?.textContent}" · set note "${at('editSetNote')?.textContent}" · load note "${at('editLoadNote')?.textContent}"`, 'warn');
      return ok;
    };
    const fire = (id, value) => {
      at(id).value = value;
      for (const type of ['input', 'change']) at(id).dispatchEvent(new (win().Event)(type, { bubbles: true }));
    };
    // ⛓ REPLAY without a tape draws the game's start and reports no finished mount
    const arrived = (source) => (source === 'replay' || win().__editorArm?.source === source) && at('source').value === source && win().__watch?.source === source;
    /** The frame's own question, recorded and answered. */
    const asked = [];
    let answer = false;
    const answers = (yes) => { answer = yes; asked.length = 0; win().confirm = (text) => { asked.push(String(text)); return answer; }; };
    const ui = {
      asked, answers, lab, win, at, ed, wait, fire,
      status: () => at('status').textContent,
      sourceTo: (value) => { win().__editorArm = null; fire('source', value); },
      arrives: (source, label) => wait(() => arrived(source), label, BOOT_WAIT),
      loadBox: (value) => { at('editLoad').value = typeof value === 'string' ? value : JSON.stringify(value); at('editLoadGo').click(); },
      loadFile: (content, name) => {
        const files = new (win().DataTransfer)();
        files.items.add(new (win().File)([content], name));
        at('editLoadFile').files = files.files;
        at('editLoadFile').dispatchEvent(new (win().Event)('change', { bubbles: true }));
      },
      openRoom: async (room, label) => {
        at(`editSetRowOpen_${room}`).click();
        return wait(() => ed()?.set?.openRoom === room && at('canvas').getBoundingClientRect().width > 0, label);
      },
      /** One painted tile: the first terrain that changes it. */
      paint: async (label) => {
        const n = ed().edits;
        fire('genEditTool', 'paint');
        const box = at('canvas').getBoundingClientRect();
        for (const t of [...at('genEditTerrain').options].map((o) => o.value)) {
          fire('genEditTerrain', t);
          at('canvas').dispatchEvent(new (win().MouseEvent)('click', { bubbles: true, clientX: box.left + 0.3 * box.width, clientY: box.top + 0.3 * box.height }));
          if (ed().edits > n) break;
        }
        return wait(() => ed().edits === n + 1, label);
      },
      undo: async (label, n = 0) => { at('genEditUndo').click(); return wait(() => ed().edits === n, label); },
      close: async (label) => { at('editRoomClose').click(); return wait(() => ed()?.set?.openRoom === null, label); },
      /** The lab panel's own SEND, with `value` in its box. */
      send: (value) => {
        const root = lab().getRootElement();
        root.querySelector('[data-role="payload"]').value = JSON.stringify(value);
        root.querySelector('[data-role="send"]').click();
      },
      panelNote: () => lab().getRootElement().querySelector('[data-role="note"]').textContent,
      /** Everything a refusal must leave alone. */
      state: () => JSON.stringify({
        source: at('source').value, side: at('side').value, url: win().location.search, base: ed()?.base ?? null, edits: ed()?.editList ?? null,
        set: ed()?.set ? [ed().set.set_id, ed().set.overlay_id, ed().set.rooms, ed().set.edits, ed().set.openRoom] : null,
        saves: win().__labLibrary?.saves.length ?? 0,
      }),
    };
    /** `press` is refused with `text` on the status line, and nothing else moved. `panel`: what the lab panel says to its SEND. */
    ui.refused = async (label, press, text, panel = null) => {
      const before = ui.state();
      at('status').textContent = '';
      press();
      await wait(() => ui.status() !== '', `${label}: the lab answers`);
      tc.assertEqual(`${label}: refused, and the status line says why`, text, ui.status());
      tc.assertEqual('…and everything is as before', before, ui.state());
      if (panel === null) return;
      await tc.pollForCondition(() => ui.panelNote() === panel, `${label}: the panel says so`, WAIT, 50);
      tc.assertEqual('…and the panel says so', panel, ui.panelNote());
    };

    /** `press` asks `text`; Cancel, and nothing moved. */
    ui.cancelled = async (label, press, text) => {
      const before = ui.state();
      answers(false);
      press();
      await wait(() => asked.length > 0, `${label}: the lab asks`);
      tc.assertEqual(`${label}: the question`, text, asked.join('|'));
      tc.assertEqual('…Cancel, and everything is as before', before, ui.state());
    };

    /* a level the GENERATE view made: what the panel's SEND hands over */
    const src = new URL(lab().initialSrc, location.href);
    for (const [key, value] of Object.entries({ source: 'generate', seed: '1', libraryDb: dbName })) src.searchParams.set(key, value);
    win().location.replace(src.href);
    if (!await wait(() => win().location.search.includes('libraryDb=') && arrived('generate') && win().__watch.payload, 'the lab made a level', BOOT_WAIT)) return tc.getOverallResult();
    const level = JSON.parse(JSON.stringify(win().__watch.payload));
    ui.sourceTo('edit');
    if (!await ui.arrives('edit', 'the lab is in EDIT')) return tc.getOverallResult();
    const from = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
    const [{ buildLevelSet }, { emptyLevel }, { emptyOverlay }, { writeBundle }, { loadJSZipBrowser, JSZIP_SCRIPT }] = await Promise.all([
      from('./modules/seedlingDemo/levelSetExporter.js'), from('./modules/seedlingDemo/procgenLevel.js'), from('./modules/seedlingDemo/seedlingSetOverlay.js'),
      from('./modules/presets/documentBundle.js'), from('./modules/presets/loadJSZipBrowser.js'),
    ]);
    const bundleOf = async (set) => writeBundle([{ kind: 'level-set', doc: set }], { jszip: await loadJSZipBrowser({ src: JSZIP_SCRIPT }) });
    const makeSet = (id) => buildLevelSet([0, 1].map((n) => emptyLevel({ level: n })), { setId: id, link: true }).set;
    await body({ ...ui, level, makeSet, bundleOf, overlay: { ...emptyOverlay(), overlay_id: 'keeps-work-overlay' } });
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
  } finally {
    try { tc.reportCondition('the lab frame is back on its boot query', !!await freshLabPage(tc, lab, 'after the row')); } catch { /* best effort */ }
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

const ROW_ID = 'seedling-lab-keeps-work';
const overLevel3 = (head, press) => `The ${head}, because level 3 has unsaved edits. Download the level or undo its edits, then press ${press} again.`;
const TRUE_START = 'fixtures/tapes/'; // the last thing EDIT fetches before it takes a set
const LEVEL_LOAD_ASK = 'Level 3 has unsaved edits. Discard them and load this level?';
const LEVEL_SOURCE_ASK = 'Level 3 has unsaved edits. Discard them and change the source?';

// ⛔ MUTANTS: `wireSourceSelector` without its question → the room is left; without `showSourceFor` → the menu stays on GENERATE;
// `hostLoad` without its question for a level → SEND takes the room away; `editedLevel` always null → SOURCE, SEND and
// Edit ▸ drop the level's edit.
const testSeedlingLabKeepsWork = (tc) => inSeedlingLab(tc, ROW_ID, async (ui) => {
  const { wait, win, ed, at, level, makeSet, bundleOf, overlay } = ui;
  const mine = makeSet('keeps-work-mine');
  const theirs = makeSet('keeps-work-theirs');
  const zip = await bundleOf(theirs);
  const openLevel = async (label) => {
    ui.fire('editLevel', '3');
    return wait(() => ed()?.base?.kind === 'atlas' && ed().base.level === 3 && ed().edits === 0, label);
  };

  /* ── 0. a level edited without a set ── */
  if (!await openLevel('level 3 is open') || !await ui.paint('level 3 has one edit')) return;
  await ui.cancelled('the SOURCE menu', () => ui.fire('source', 'generate'), LEVEL_SOURCE_ASK);
  await ui.cancelled('the SIDE menu', () => ui.fire('side', 'wasm'), LEVEL_SOURCE_ASK);
  await ui.refused('a level by SEND', () => ui.send(level), overLevel3('level was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  await ui.refused('a set by SEND', () => ui.send(theirs), overLevel3('set was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  await ui.refused('an overlay by SEND', () => ui.send(overlay), overLevel3('overlay was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  /* another panel's Edit ▸, through its real opener */
  const editRefused = async (label, text) => {
    const refusals = [];
    let door = null;
    await ui.refused(label, () => {
      door = openLabRoomEditor({ page: 'seedling', arm: 'edit', room: 0, record: theirs, bus: tc.eventBus, transport: ui.lab(), onSave() {}, onLeft() {}, onRefused: (why) => refusals.push(why) });
    }, text);
    await wait(() => refusals.join() === 'unsaved-work', `${label}: the panel is told that the lab holds unsaved work`);
    door.close?.();
  };
  await editRefused('a panel\'s Edit ▸', overLevel3('room was not opened', 'Edit ▸'));
  /* a level in the LOAD box, as a payload */
  const pasted = { base: { ...ed().base, level: 5 }, edits: [] };
  await ui.cancelled('a level in the LOAD box', () => ui.loadBox(pasted), LEVEL_LOAD_ASK);
  ui.answers(false);
  at('editLoadNote').textContent = '';
  ui.loadBox({ base: { ...pasted.base, level: 999 }, edits: [] });
  await wait(() => at('editLoadNote').textContent !== '', 'a level that does not exist is not loaded over the edited level');
  tc.assertEqual('…it is refused without a question, and the edit stays', '0/3/1', `${ui.asked.length}/${ed().base.level}/${ed().edits}`);
  ui.answers(true);
  ui.loadBox(pasted);
  if (!await wait(() => ed()?.base?.level === 5 && ed().edits === 0, 'OK: the pasted level is open') || !await openLevel('level 3 is open after it')
    || !await ui.paint('level 3 has one edit after it')) return;
  /* another level, and the question answered OK: free */
  ui.answers(true);
  ui.fire('editLevel', '4');
  if (!await wait(() => ed()?.base?.level === 4 && ed().edits === 0, 'another level is picked') || !await openLevel('level 3 is open once more')
    || !await ui.paint('level 3 has one edit once more')) return;

  ui.answers(false);
  at('editDownload').click();
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'downloaded: SOURCE changes')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'back in EDIT') || !await openLevel('level 3 is open again') || !await ui.paint('level 3 has one edit again')) return;
  ui.answers(true);
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'OK: SOURCE changes')) return;
  tc.assertEqual('…after the question', LEVEL_SOURCE_ASK, ui.asked.join('|'));
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'back in EDIT once more')) return;

  ui.loadBox(mine);
  if (!await wait(() => ed()?.set?.set_id === mine.set_id, 'the lab holds the person\'s set')) return;

  /* ── 1. a room open with an edit ── */
  if (!await ui.openRoom(0, 'room 0 is open') || !await ui.paint('room 0 has one edit')) return;
  await ui.refused('the SOURCE menu', () => ui.fire('source', 'generate'), SOURCE_OVER_EDITS_TEXT);
  await ui.refused('the SIDE menu', () => ui.fire('side', 'wasm'), SOURCE_OVER_EDITS_TEXT);
  await ui.refused('a level by SEND', () => ui.send(level), LEVEL_OVER_EDITS_TEXT, LEVEL_OVER_EDITS_TEXT);
  await ui.refused('an overlay by SEND', () => ui.send(overlay), OVERLAY_OVER_EDITS_TEXT, SEND_NOT_LOADED_TEXT);
  /* the page's own loads */
  await ui.refused('a set in the LOAD box', () => ui.loadBox(theirs), LOAD_OVER_EDITS_TEXT);
  await ui.refused('an overlay in the LOAD box', () => ui.loadBox(overlay), OVERLAY_OVER_EDITS_TEXT);
  await ui.refused('the button for the original levels', () => at('editLoadVanilla').click(), LOAD_OVER_EDITS_TEXT);
  await ui.refused('a set as a file', () => ui.loadFile(JSON.stringify(theirs), 'theirs.json'), LOAD_OVER_EDITS_TEXT);
  await ui.refused('a bundle', () => ui.loadFile(zip, 'theirs.zip'), LOAD_OVER_EDITS_TEXT);
  await ui.refused('a level in the LOAD box', () => ui.loadBox(pasted), LEVEL_OVER_EDITS_TEXT);
  if (!await ui.undo('the edit is undone')) return;
  /* over a room without edits it loads, and the room is ended: CLOSE has nothing to write */
  const rooms = ed().set.edits;
  ui.loadBox({ base: { ...pasted.base, level: 999 }, edits: [] });
  await wait(() => at('editLoadNote').textContent !== '', 'a level that does not exist is not loaded');
  tc.assertEqual('…and the room is still open', 0, ed().set.openRoom);
  ui.loadBox(pasted);
  await wait(() => ed()?.base?.level === 5 && ed().set.openRoom === null, 'the pasted level is open, and no room of the set is');
  at('editRoomClose').click();
  tc.assertEqual('…CLOSE writes nothing into the set', `${rooms}/5`, `${ed().set.edits}/${ed().base.level}`);
  ui.sourceTo('generate');
  await ui.arrives('generate', 'undone: SOURCE changes');

  /* ── 2. the set is there on the way back ── */
  const told = () => JSON.stringify(ui.lab().lastLevel);
  const held = () => `${ed()?.set?.set_id}/${ed()?.set?.rooms}/${ed()?.set?.edits}/${ed()?.set?.openRoom}/${new URLSearchParams(win().location.search).has('room')}`;
  const back = async (label) => { ui.sourceTo('edit'); return ui.arrives('edit', label); };
  if (!await back('back in EDIT')) return;
  tc.assertEqual('an unchanged set is still held, with no room open', `${mine.set_id}/2/0/null/false`, held());
  if (!await ui.openRoom(0, 'room 0 opens again') || !await ui.paint('room 0 has one edit again') || !await ui.close('room 0 is closed')) return;
  const saves = () => (win().__labLibrary?.saves ?? []).filter((s) => s.status === 'saved');
  await wait(() => saves().length === 1, 'the close is a version in the library');
  const envelope = told();
  for (const view of ['generate', 'replay']) {
    ui.sourceTo(view);
    if (!await ui.arrives(view, `${view.toUpperCase()} is up`)) return;
    tc.reportCondition(`…and it does not show the person's set`, told() !== envelope || win().__watch.payload === null);
  }
  if (!await back('back in EDIT from two other views')) return;
  tc.assertEqual('the changed set is still held, with its change and no room open', `${mine.set_id}/2/1/null/false`, held());
  await wait(() => told() === envelope, 'the panel is told the same about it as before');
  at('editSetAddRoom').click();
  await wait(() => saves().length === 2, 'a further change is saved');
  tc.assertEqual('…into the same entry of the library', saves()[0]?.lineage_id, saves()[1]?.lineage_id);
  for (const n of [1, 0]) {
    at('editSetUndo').click();
    await wait(() => ed().set.edits === n, `UNDO works past the switch (${n} left)`);
  }

  /* a level edited while the set is held, no room open */
  if (!await openLevel('level 3 is open beside the set') || !await ui.paint('level 3 has one edit')) return;
  await ui.cancelled('a set held too: the SOURCE menu', () => ui.fire('source', 'generate'), LEVEL_SOURCE_ASK);
  await ui.refused('a set held too: a set by SEND', () => ui.send(theirs), overLevel3('set was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  if (!await ui.undo('the level\'s edit is undone')) return;

  /* ── 3. SEND that the lab does not take, and SEND that it does ── */
  at('editSetAddRoom').click();
  await wait(() => ed().set.edits === 1, 'the set is changed');
  await ui.refused('a set by SEND over a changed set', () => ui.send(theirs), SET_OVER_WORK_TEXT, SEND_NOT_LOADED_TEXT);
  await ui.refused('an overlay by SEND over a changed set', () => ui.send(overlay), OVERLAY_OVER_SET_TEXT, SEND_NOT_LOADED_TEXT);
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'GENERATE is up, and the changed set is kept')) return;
  await ui.refused('a set by SEND over a changed set, from GENERATE', () => ui.send(theirs), SET_OVER_WORK_ELSEWHERE_TEXT, SEND_NOT_LOADED_TEXT);
  await editRefused('a panel\'s Edit ▸ over a changed set, from GENERATE', keepWorkVerdict({ by: BY_EDIT, what: 'levelset', setId: theirs.set_id },
    { ...NOTHING_HELD, heldSetId: mine.set_id, unsaved: true, elsewhere: true }).refuse);
  await ui.refused('an overlay by SEND over a changed set, from GENERATE', () => ui.send(overlay), OVERLAY_OVER_SET_TEXT, SEND_NOT_LOADED_TEXT);
  if (!await back('back in EDIT with the changed set')) return;
  at('editSetUndo').click();
  await wait(() => ed().set.edits === 0, 'the change is undone');
  const notLoaded = async (label, value, line) => {
    at('status').textContent = '';
    ui.send(value);
    await wait(() => ui.status().startsWith(line) && ui.panelNote() === SEND_NOT_LOADED_TEXT, `${label}: not loaded, and both say so`, BOOT_WAIT);
  };
  await notLoaded('a broken set by SEND', { ...theirs, rooms: [{ name: 'broken' }] }, 'the LOAD box was REFUSED — ');
  tc.assertEqual('…and the person\'s set is still held', `${mine.set_id}/2/0/null/false`, held());
  await notLoaded('a broken overlay by SEND', { ...overlay, rooms: { 0: { typo: 1 } } }, 'the LOAD box was REFUSED — ');
  tc.assertEqual('…and the person\'s set is still held', `${mine.set_id}/2/0/null/false`, held());
  await notLoaded('a broken level by SEND', { hello: 1 }, 'the generate arm failed — ');
  if (!await back('back in EDIT after the broken level')) return;
  tc.assertEqual('…and the person\'s set is still held', `${mine.set_id}/2/0/null/false`, held());
  ui.send(theirs);
  await wait(() => ed()?.set?.set_id === theirs.set_id && ui.panelNote().startsWith('SENT'), 'a set by SEND over an unchanged set is loaded, and the panel keeps "SENT"');

  /* ── 4. the way to keep the changes and take an overlay ── */
  at('editSetAddRoom').click();
  await wait(() => ed().set.edits === 1, 'their set is changed');
  const saved = saves().length;
  at('editDownloadSet').click();
  await wait(() => win().__editorSetOut && saves().length > saved, 'the changed set is downloaded, and that is a version too');
  await ui.refused('the download alone does not free it', () => ui.send(overlay), OVERLAY_OVER_SET_TEXT, SEND_NOT_LOADED_TEXT);
  ui.loadBox(win().__editorSetOut);
  if (!await wait(() => ed().set.rooms === 3 && ed().set.edits === 0, 'the downloaded set is loaded') || !await ui.openRoom(0, 'its room 0 is open')) return;
  const before = win().__editorEdit;
  ui.send(overlay);
  await wait(() => ed() !== before && ed()?.set?.overlay_id === overlay.overlay_id && ed().set.rooms === 3, 'an overlay by SEND goes onto the unchanged set');
  tc.assertEqual('…and no room is open', null, ed().set.openRoom);

  /* ── 5. a room of the set, through the LOAD box: a level like any other ── */
  const setId = ed().set.set_id;
  const pasteRoom = async (label) => {
    ui.loadBox({ base: { kind: 'set-room', set_id: setId, room: 1 }, edits: [] });
    return wait(() => ed()?.base?.kind === 'set-room' && ed().base.room === 1 && ed().edits === 0 && ed().set.openRoom === null, label);
  };
  if (!await pasteRoom('room 1 is pasted as a level')) return;
  ui.answers(false);
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'without edits SOURCE changes')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);
  if (!await back('back in EDIT for the pasted room') || !await pasteRoom('room 1 is pasted again') || !await ui.paint('it has one edit')) return;
  const shown = at('editLevel').value;
  tc.assertEqual('the level box shows its number', '1', shown);
  await ui.cancelled('a pasted room: the SOURCE menu', () => ui.fire('source', 'generate'), LEVEL_SOURCE_ASK.replace('3', shown));
  await ui.refused('a pasted room: a level by SEND', () => ui.send(level), overLevel3('level was not loaded', 'SEND').replace('3', shown), SEND_NOT_LOADED_TEXT);
  await editRefused('a pasted room: a panel\'s Edit ▸', overLevel3('room was not opened', 'Edit ▸').replace('3', shown));
  ui.answers(false);
  at('editDownload').click();
  ui.sourceTo('generate');
  if (!await ui.arrives('generate', 'the pasted room downloaded: SOURCE changes')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);

  /* ── 6. a set by SEND whose EDIT view doesn't finish: the person's set stays ── */
  const stillHeld = async (label) => {
    if (win().__watch?.source !== 'generate' || at('source').value !== 'generate') {
      ui.sourceTo('generate');
      if (!await ui.arrives('generate', `${label}: GENERATE is up`)) return false;
    }
    if (!await back(`${label}: back in EDIT`)) return false;
    tc.assertEqual(`${label}: the person's set is still held`, `${setId}/3/0/null/false`, held());
    ui.sourceTo('generate');
    return ui.arrives('generate', `${label}: GENERATE again`);
  };
  const notSent = (label) => wait(() => ui.panelNote() === SEND_NOT_LOADED_TEXT, `${label}: the panel says it was not loaded`, BOOT_WAIT);
  const fetchFirst = win().fetch;
  const startFetch = (instead) => {
    win().fetch = (...args) => (String(args[0]?.url ?? args[0]).includes(TRUE_START) ? instead(() => fetchFirst.apply(win(), args)) : fetchFirst.apply(win(), args));
  };
  /* left while it is still loading */
  let release = null;
  let waiting = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  startFetch((go) => { waiting += 1; return gate.then(go); });
  ui.send(mine);
  await wait(() => at('source').value === 'edit' && waiting > 0, 'EDIT is loading for the sent set');
  ui.fire('source', 'generate');
  win().fetch = fetchFirst;
  release();
  await notSent('left while loading');
  if (!await ui.arrives('generate', 'left while loading: GENERATE is up')) return;
  const left = win().__editorLifetime.retired.at(-1);
  tc.assertEqual('…and the EDIT view that was left stopped there: it reports nothing', 'edit/0', `${left.name}/${left.suppressed.length}`);
  if (!await stillHeld('left while loading')) return;
  /* a file it needs doesn't come */
  startFetch(() => Promise.reject(new Error('the row: no file')));
  ui.send(mine);
  await wait(() => ui.status().startsWith('the edit arm failed'), 'EDIT fails for the sent set', BOOT_WAIT);
  await notSent('a missing file');
  win().fetch = fetchFirst;
  if (!await stillHeld('a missing file')) return;
  /* it breaks after the sent set has replaced the kept one */
  const line = at('editLibraryStatus');
  Object.defineProperty(line, 'textContent', { configurable: true, get: () => '', set: () => { throw new Error('the row: no line'); } });
  ui.send(mine);
  await wait(() => ui.status().startsWith('the edit arm failed'), 'EDIT breaks half way', BOOT_WAIT);
  await notSent('half way');
  delete line.textContent;
  if (!await stillHeld('half way')) return;
  /* the address can't be written */
  win().history.replaceState = () => { throw new Error('the row: no address'); };
  ui.send(mine);
  await notSent('no address');
  delete win().history.replaceState;
  await stillHeld('no address');
});

registerTest({
  id: ROW_ID,
  name: 'Seedling lab: a person\'s set, room and level are not lost to the SOURCE menu',
  description: 'lab-leave-set-view (⚖ the maintainer 2026-12-21): the hosted Seedling lab on the row\'s own database (asserted absent). Over a room open '
    + 'with an edit the SOURCE menu, the SIDE menu and a level by the panel\'s SEND are refused with the approved sentences, and nothing else moves; undone, SOURCE changes.',
  testFunction: testSeedlingLabKeepsWork,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

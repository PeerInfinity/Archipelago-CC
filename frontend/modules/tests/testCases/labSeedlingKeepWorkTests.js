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
import { DISCARD_GENERATED_TEXT, ROOM_CLOSED_TEXT, ROOM_ENDED_TEXT, OVERLAY_OVER_SET_TEXT, SET_OVER_WORK_ELSEWHERE_TEXT, SET_OVER_WORK_TEXT, BY_EDIT, NOTHING_HELD, keepWorkVerdict } from '../../seedlingDemo/watchKeepWork.js';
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
      /** …and its own save has landed: it must not come between the two looks of a refusal. */
      close: async (label) => { at('editRoomClose').click(); return wait(() => ed()?.set?.openRoom === null && win().__labLibrary?.inFlight === 0, label); },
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
        made: at('source').value === 'generate' ? [win().__editorGenerate?.step, win().__editorGenerate?.seed, win().__editorGenerated?.edits, win().__editorGenerated?.level] : null,
      }),
    };
    /** No save on its way, and no draft waiting: `state` counts the saves. */
    const quiet = (label) => wait(() => !win().__labLibrary || (win().__labLibrary.inFlight === 0 && !win().__labLibrary.draftPending), `${label}: nothing is being saved`);
    /** `press` is refused with `text` on the status line, and nothing else moved. `panel`: what the lab panel says to its SEND. */
    ui.refused = async (label, press, text, panel = null) => {
      await quiet(label);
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

    /** Another panel's Edit ▸ on room 0 of `record`, through its real opener: refused with `text`, and that panel is told. */
    ui.editRefused = async (label, record, text) => {
      const refusals = [];
      let door = null;
      await ui.refused(label, () => {
        door = openLabRoomEditor({ page: 'seedling', arm: 'edit', room: 0, record, bus: tc.eventBus, transport: ui.lab(), onSave() {}, onLeft() {}, onRefused: (why) => refusals.push(why) });
      }, text);
      await wait(() => refusals.join() === 'unsaved-work', `${label}: the panel is told that the lab holds unsaved work`);
      door.close?.();
    };

    /** `press` asks `text`; Cancel, and nothing moved. */
    ui.cancelled = async (label, press, text) => {
      await quiet(label);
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
  const editRefused = (label, text) => ui.editRefused(label, theirs, text);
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

const REOPEN_ROW = 'seedling-lab-keeps-rooms';
const ROOM_0_NOTE = '⛔ room 0 is open with 1 unwritten edit(s). CLOSE it into the SET first (that is ONE `replace-room-xml`), or its edits '
  + 'go nowhere — a room session is the only place they live until then.';

// ⛔ MUTANTS: `openRoomAt` refusing only for another room → the edit is gone; `BY_ROOM` answering null → the level is replaced without a question;
// `roomOver` never `closed` → the closed room takes the stroke; never `ended` in `discardRoom` → the removed room and the one under another set
// take it; `openPasted` without `replaced` → the pasted room is refused; the status line not put back → REMOVE says DISARMED; `earlySaves` written as the set of now → "Recent sets" lacks the first set.
const testSeedlingLabKeepsRooms = (tc) => inSeedlingLab(tc, REOPEN_ROW, async (ui) => {
  const { wait, ed, at, win, makeSet } = ui;
  const [mine, theirs] = [makeSet('keeps-rooms-mine'), makeSet('keeps-rooms-theirs')];
  const atlasSet = ed().base.set_id;
  const holds = (set, label) => wait(() => ed()?.set?.set_id === set.set_id, label);

  /* ── 0. the page's first change of a set, and another set in the same moment ── */
  ui.loadBox(mine);
  if (!await holds(mine, 'the lab holds a set')) return;
  at('editSetAddRoom').click();
  tc.reportCondition('the library\'s writer has not loaded yet', !win().__labLibrary);
  ui.loadBox(theirs);
  if (!await holds(theirs, 'another set is loaded')) return;
  await wait(() => win().__labLibrary?.saves.length === 1 && win().__labLibrary.saves[0].status === 'saved', 'one save has landed');
  at('editLoadRecent').click();
  await wait(() => win().__labLibrary.recent?.length === 1, '"Recent sets" lists one set');
  tc.reportCondition('…the changed one', win().__labLibrary.recent?.[0]?.label.includes('keeps-rooms-mine'));
  at('editRecentList').querySelector('button').click();
  if (!await wait(() => ed()?.set?.set_id.startsWith('keeps-rooms-mine') && ed().set.rooms === 3, '…and it opens with its change')) return;

  /* ── 1. the open room opened again ── */
  if (!await ui.openRoom(0, 'room 0 is open') || !await ui.paint('room 0 has one edit')) return;
  const refusedAgain = (label, press) => {
    const before = ui.state();
    at('editSetNote').textContent = '';
    press();
    tc.assertEqual(`${label}: refused, and the set's note says why`, ROOM_0_NOTE, at('editSetNote').textContent);
    tc.assertEqual('…and everything is as before', before, ui.state());
  };
  refusedAgain('OPEN in the list', () => at('editSetRowOpen_0').click());
  refusedAgain('the OPEN button', () => { ui.fire('editSetRoom', '0'); at('editSetOpen').click(); });
  refusedAgain('OPEN of another room', () => at('editSetRowOpen_1').click());
  at('editSetRowDown_0').click();
  await wait(() => ed().set.openRoom === 1, 'the room moves down');
  tc.assertEqual('…and the note names its number of now', ROOM_0_NOTE.replace('room 0', 'room 1'), at('editSetNote').textContent);
  at('editSetUndo').click();
  await wait(() => ed().set.openRoom === 0, 'the move is undone');
  tc.assertEqual('…and so does the note', ROOM_0_NOTE, at('editSetNote').textContent);
  if (!await ui.undo('the edit is undone')) return;
  const session = ed();
  at('editSetRowOpen_0').click();
  await wait(() => ed() !== session && ed().set.openRoom === 0 && at('editSetNote').textContent.startsWith('OPEN: '), 'without edits the room opens again');

  /* ── 2. the room on screen after CLOSE ── */
  if (!await ui.paint('room 0 has one edit again')) return;
  tc.assertEqual('the paint tool is up', 'paint', at('genEditTool').value);
  if (!await ui.close('room 0 is closed')) return;
  tc.assertEqual('…CLOSE puts the tool down', 'off', at('genEditTool').value);
  const strokeRefused = (text) => () => {
    ui.fire('genEditTool', 'paint');
    const box = at('canvas').getBoundingClientRect();
    for (const t of [...at('genEditTerrain').options].map((o) => o.value)) {
      ui.fire('genEditTerrain', t);
      at('canvas').dispatchEvent(new (win().MouseEvent)('click', { bubbles: true, clientX: box.left + 0.6 * box.width, clientY: box.top + 0.6 * box.height }));
      if (at('status').textContent === text) break;
    }
  };
  /** `button`: UNDO or REDO, the one this room has something for. */
  const isOver = async (label, text, button) => {
    tc.assertEqual(`${label}: the tool is down`, 'off', at('genEditTool').value);
    await ui.refused(`${label}: a stroke`, strokeRefused(text), text);
    await ui.refused(`${label}: ${button}`, () => at(`genEdit${button}`).click(), text);
    ui.fire('genEditTool', 'off'); // the stroke took it up
  };
  await isOver('the closed room', ROOM_CLOSED_TEXT, 'Undo');
  if (!await ui.openRoom(0, 'room 0 is open after CLOSE') || !await ui.paint('…and can be edited') || !await ui.undo('…and undone')) return;

  /* ── 3. a room that ended without CLOSE ── */
  const rooms = ed().set.rooms;
  const removed = (label) => wait(() => ed().set.rooms === rooms - 1 && ed().set.openRoom === null, label);
  if (!await ui.openRoom(2, 'the last room is open') || !await ui.paint('…and can be edited') || !await ui.undo('…and undone')) return;
  at('editSetRowRemove_2').click();
  if (!await removed('it is removed')) return;
  tc.reportCondition(`…and the status line speaks of no tool ("${ui.status()}")`, !ui.status().includes('DISARMED'));
  await isOver('the removed room', ROOM_ENDED_TEXT, 'Redo');
  at('editSetUndo').click();
  if (!await wait(() => ed().set.rooms === rooms, 'UNDO: it is back in the list')) return;
  await isOver('the room that is back in the list', ROOM_ENDED_TEXT, 'Redo');
  if (!await ui.openRoom(2, 'OPEN on it') || !await ui.paint('…and it can be edited') || !await ui.close('…and closed')) return;
  at('editSetRowRemove_2').click();
  if (!await removed('the closed room is removed')) return;
  await isOver('closed, then removed', ROOM_CLOSED_TEXT, 'Undo');
  if (!await ui.openRoom(0, 'room 0 is open once more') || !await ui.paint('…and can be edited') || !await ui.undo('…and undone')) return;
  ui.loadBox(theirs);
  if (!await holds(theirs, 'another set is loaded over a room without edits')) return;
  await isOver('the room under another set', ROOM_ENDED_TEXT, 'Redo');
  if (!await ui.openRoom(0, 'a room of that set is open')) return;
  ui.loadBox({ base: { kind: 'set-room', set_id: theirs.set_id, room: 1 }, edits: [] });
  if (!await wait(() => ed().base.room === 1 && ed().edits === 0 && ed().set.openRoom === null, 'a room of the set comes through the LOAD box, over the open one') || !await ui.paint('…and can be edited') || !await ui.undo('…and undone')) return;

  /* ── 4. a room opened over an edited level ── */
  if (!await ui.openRoom(1, 'room 1 is open') || !await ui.close('room 1 is closed')) return;
  ui.loadBox({ base: { kind: 'atlas', set_id: atlasSet, level: 3 }, edits: [] });
  if (!await wait(() => ed()?.base?.kind === 'atlas' && ed().base.level === 3, 'level 3 is open') || !await ui.paint('level 3 has one edit')) return;
  await ui.cancelled('OPEN of a room', () => at('editSetRowOpen_0').click(), 'Level 3 has unsaved edits. Discard them and open room 0?');
  at('editDownload').click();
  ui.answers(false);
  if (!await ui.openRoom(0, 'downloaded: the room opens')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);
  ui.loadBox({ base: { kind: 'atlas', set_id: atlasSet, level: 3 }, edits: [] });
  if (!await wait(() => ed()?.base?.kind === 'atlas', 'level 3 is open again') || !await ui.paint('level 3 has one edit again')) return;
  ui.answers(true);
  if (!await ui.openRoom(1, 'OK: the room opens')) return;
  tc.assertEqual('…after the question', 'Level 3 has unsaved edits. Discard them and open room 1?', ui.asked.join('|'));
});

registerTest({
  id: REOPEN_ROW,
  name: 'Seedling lab: a room\'s edits are not lost by opening it again, nor made on a closed room',
  description: 'lab-leave-set-view (⚖ the maintainer 2026-12-21): the hosted Seedling lab on the row\'s own database (asserted absent). The open room opened again is refused while it '
    + 'has edits; a closed room takes no stroke, nor does one that was removed or that another set came over; a room opened over an edited level asks; a changed set is under "Recent sets" though another was loaded in the same moment.',
  testFunction: testSeedlingLabKeepsRooms,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/** One painted tile on GENERATE's level, once the page is idle again. */
export const paintMadeIn = (tc, { wait, win, at, fire }) => async (label) => {
  const made = () => win().__editorGenerate;
  const n = made().edits;
  fire('genEditTool', 'paint');
  const box = at('canvas').getBoundingClientRect();
  for (const t of [...at('genEditTerrain').options].map((o) => o.value)) {
    fire('genEditTerrain', t);
    at('canvas').dispatchEvent(new (win().MouseEvent)('click', { bubbles: true, clientX: box.left + 0.45 * box.width, clientY: box.top + 0.45 * box.height }));
    if (await tc.pollForCondition(() => made().edits > n, `${label}: ${t}`, 700, 25)) break;
  }
  return wait(() => made().edits === n + 1 && !at('genRunAll').disabled && !at('genReset').disabled, label);
};

const MADE_ROW = 'seedling-lab-keeps-generated';
const overMade = (head, press) => `The ${head}, because the generated level has unsaved edits. Download the level or undo its edits, then press ${press} again.`;

// ⛔ MUTANTS: `BY_REMAKE` answering null → STEP drops the edit; `generated` always false → SEND and Edit ▸ take the level away; `keptLevel` never set
// → a downloaded level still asks; the question put after `readForm` took the form → Cancel leaves another seed.
const testSeedlingLabKeepsGenerated = (tc) => inSeedlingLab(tc, MADE_ROW, async (ui) => {
  const { wait, win, ed, at, level, makeSet, overlay } = ui;
  const [mine, theirs] = [makeSet('keeps-made-mine'), makeSet('keeps-made-theirs')];
  const made = () => win().__editorGenerate;
  const idle = () => !at('genRunAll').disabled && !at('genReset').disabled;
  const toGenerate = async (label) => { ui.sourceTo('generate'); return await ui.arrives('generate', label) && wait(idle, `${label}, and nothing runs`, BOOT_WAIT); };
  const paintMade = paintMadeIn(tc, ui);

  /* ── 1. what would make the level anew, or leave it ── */
  if (!await toGenerate('GENERATE is up') || !await paintMade('the level has one edit')) return;
  const presses = [
    ['SOURCE to EDIT', () => ui.fire('source', 'edit')], ['the SIDE menu', () => ui.fire('side', 'wasm')], ['STEP', () => at('genStep').click()],
    ['RUN-ALL', () => at('genRunAll').click()], ['RESET', () => at('genReset').click()], ['CLEAR the directives', () => at('genDirectivesClear').click()],
  ];
  for (const [label, press] of presses) {
    await ui.cancelled(label, press, DISCARD_GENERATED_TEXT);
    if (made().edits !== 1 || ui.asked.length !== 1) return;
  }
  /* Cancel takes nothing from the form: CLEAR, below, makes the level from what the page took, without reading the form */
  const seed = at('genSeed').value;
  ui.fire('genSeed', '2');
  await ui.cancelled('STEP with another seed in the form', () => at('genStep').click(), DISCARD_GENERATED_TEXT);
  ui.fire('genWidth', '1');
  ui.answers(false);
  at('genStep').click();
  if (!await wait(() => at('status').textContent.startsWith('⛔ the form was REFUSED'), 'a form that is wrong is refused')) return;
  tc.assertEqual('…without a question, and the edit stays', '0/1', `${ui.asked.length}/${made().edits}`);
  ui.fire('genWidth', String(level.level.width));
  await ui.refused('a level by SEND', () => ui.send(level), overMade('level was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  await ui.refused('a set by SEND', () => ui.send(theirs), overMade('set was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  await ui.refused('an overlay by SEND', () => ui.send(overlay), overMade('overlay was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  await ui.editRefused('a panel\'s Edit ▸', theirs, overMade('room was not opened', 'Edit ▸'));

  /* ── 2. nothing to lose: no question ── */
  ui.answers(false);
  at('genEditUndo').click();
  if (!await wait(() => made().edits === 0 && idle(), 'the edit is undone') || !await paintMade('the level has one edit for CLEAR')) return;
  ui.answers(true);
  at('genDirectivesClear').click();
  if (!await wait(() => at('status').textContent.includes('CLEARED 0 directive(s) and 1 manual edit(s)') && idle(), 'OK: CLEAR goes on, and says what it said before')) return;
  tc.assertEqual('…with the seed of before the cancelled STEP', seed, String(made().seed));
  ui.answers(false);
  ui.fire('genSeed', seed);
  at('genReset').click();
  if (!await wait(() => win().__editorGenerate.step === 0 && idle(), 'undone: RESET goes on')) return;
  if (!await paintMade('the level has one edit again')) return;
  const payload = JSON.parse(JSON.stringify(win().__editorGenerated));
  at('genDownload').click();
  at('genStep').click();
  if (!await wait(() => made().edits === 0 && made().step === 1 && idle(), 'downloaded: STEP goes on', BOOT_WAIT)) return;
  tc.assertEqual('…neither asked', 0, ui.asked.length);
  if (!await paintMade('step 1 has one edit')) return;
  ui.answers(true);
  at('genReset').click();
  if (!await wait(() => made().edits === 0 && made().step === 0 && idle(), 'OK: RESET goes on', BOOT_WAIT)) return;
  tc.assertEqual('…after the question', DISCARD_GENERATED_TEXT, ui.asked.join('|'));
  /* the buttons that try the level */
  if (!await paintMade('the skeleton has one edit')) return;
  ui.answers(false);
  win().__editorArm = null;
  at('genToSolve').click();
  if (!await ui.arrives('solve', 'SOLVE takes the level along')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);

  /* ── 3. the downloaded file comes back by SEND: its edits are not unsaved ── */
  ui.send(payload);
  if (!await wait(() => win().__watch?.source === 'generate' && made()?.edits === 1 && idle(), 'the downloaded level is back, with its edit', BOOT_WAIT)) return;
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'SOURCE changes')) return;
  tc.assertEqual('…without a question', 0, ui.asked.length);

  /* ── 4. a changed set AND an edited generated level: both can be kept ── */
  ui.loadBox(mine);
  if (!await wait(() => ed()?.set?.set_id === mine.set_id, 'the lab holds the person\'s set')) return;
  at('editSetAddRoom').click();
  if (!await wait(() => ed().set.edits === 1, 'the set is changed')) return;
  if (!await toGenerate('GENERATE is up beside the changed set') || !await paintMade('its level has one edit')) return;
  await ui.refused('the set is named first: a set by SEND', () => ui.send(theirs), SET_OVER_WORK_ELSEWHERE_TEXT, SEND_NOT_LOADED_TEXT);
  await ui.cancelled('the way out it names, SOURCE to EDIT', () => ui.fire('source', 'edit'), DISCARD_GENERATED_TEXT);
  ui.answers(false);
  at('genDownload').click();
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'the level downloaded: SOURCE changes')) return;
  tc.assertEqual('…without a question, and the changed set is there', `0/${mine.set_id}/1`, `${ui.asked.length}/${ed().set.set_id}/${ed().set.edits}`);
  at('editDownloadSet').click();
  if (!await wait(() => win().__editorSetOut, 'the set is downloaded')) return;
  if (!await toGenerate('GENERATE is up beside the downloaded set') || !await paintMade('its new level has one edit')) return;
  await ui.refused('now the generated level is named', () => ui.send(theirs), overMade('set was not loaded', 'SEND'), SEND_NOT_LOADED_TEXT);
  at('genEditUndo').click();
  if (!await wait(() => made().edits === 0 && idle(), 'its edit is undone')) return;
  ui.send(theirs);
  if (!await wait(() => ed()?.set?.set_id === theirs.set_id && ui.panelNote().startsWith('SENT'), 'the set by SEND is loaded', BOOT_WAIT)) return;
});

registerTest({
  id: MADE_ROW,
  name: 'Seedling lab: the edits of a generated level are not lost without a question',
  description: 'lab-leave-set-view (⚖ the maintainer 2026-12-21): the hosted Seedling lab on the row\'s own database (asserted absent). Over an edited level in GENERATE the SOURCE and SIDE menus, '
    + 'STEP, RUN-ALL, RESET and CLEAR ask, SEND and Edit ▸ are refused; downloaded or undone, everything goes on; with a changed set beside it both can be kept.',
  testFunction: testSeedlingLabKeepsGenerated,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

const FILE_ROW = 'seedling-lab-closed-room-loads-edits';

// ⛔ MUTANTS: `openBase` replays the edits with the closed room still closed → a file with edits is refused; the room not closed again after a
// load that failed → it takes the stroke. ⛓ SEND is a control: it opens GENERATE anew and never met the closed room.
const testSeedlingLabClosedRoomLoadsEdits = (tc) => inSeedlingLab(tc, FILE_ROW, async (ui) => {
  const { wait, win, ed, at, makeSet } = ui;
  const mine = makeSet('closed-loads-mine');
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const file = () => copy({ base: ed().base, edits: ed().editList });
  /** Room 0 opened and closed: the closed room is on the screen. */
  const closed = async (label) => await ui.openRoom(0, `${label}: room 0 is open`) && ui.close(`${label}: room 0 is closed`);
  const holdsEdit = (from) => ed()?.edits === 1 && JSON.stringify(ed().editList) === JSON.stringify(from.edits) && ed().set.openRoom === null;

  /* ── 0. three files with one edit each: a level GENERATE made, an original level, a room of a set ── */
  ui.sourceTo('generate');
  const idle = () => !at('genRunAll').disabled && !at('genReset').disabled;
  if (!await ui.arrives('generate', 'GENERATE is up') || !await wait(idle, 'nothing runs', BOOT_WAIT)) return;
  at('genReset').click();
  if (!await wait(() => win().__editorGenerate.step === 0 && idle(), 'its first step is up')
    || !await paintMadeIn(tc, ui)('the generated level has one edit')) return;
  const made = copy(win().__editorGenerated);
  ui.answers(true);
  ui.sourceTo('edit');
  if (!await ui.arrives('edit', 'back in EDIT')) return;
  ui.fire('editLevel', '3');
  if (!await wait(() => ed()?.base?.kind === 'atlas' && ed().base.level === 3 && ed().edits === 0, 'level 3 is open') || !await ui.paint('level 3 has one edit')) return;
  const level3 = file();
  if (!await ui.undo('it is undone')) return;
  ui.loadBox(mine);
  if (!await wait(() => ed()?.set?.set_id === mine.set_id, 'the lab holds a set') || !await ui.openRoom(1, 'room 1 is open') || !await ui.paint('room 1 has one edit')) return;
  const room1 = file();
  if (!await ui.undo('it is undone too')) return;

  /* ── 1. after CLOSE, each loads with its edit, and can be edited ── */
  if (!await closed('a room of the set')) return;
  ui.loadBox(room1);
  if (!await wait(() => ed()?.base?.kind === 'set-room' && ed().base.room === 1 && holdsEdit(room1), 'a room of the set, in the LOAD box: it is open with its edit')
    || !await ui.undo('…and the edit can be undone')) return;
  if (!await closed('an original level')) return;
  ui.loadFile(JSON.stringify(level3), 'level3.json');
  if (!await wait(() => ed()?.base?.kind === 'atlas' && ed().base.level === 3 && holdsEdit(level3), 'an original level, as a file: it is open with its edit')
    || !await ui.undo('…and the edit can be undone')) return;

  /* ── 2. a file whose edits really don't fit: refused, and the closed room stays closed ── */
  if (!await closed('a broken file')) return;
  tc.assertEqual('…three CLOSEs so far, one save each and no other', 'close,close,close', win().__labLibrary.saves.map((x) => x.why).join());
  const before = ui.state(); // ⛓ after `closed`: its save has landed
  at('status').textContent = '';
  ui.loadBox({ ...level3, edits: [...level3.edits, { op: 'no-such-edit' }] });
  await wait(() => ui.status().startsWith('the payload\'s edit list would not fold — '), 'a broken file is refused');
  tc.reportCondition(`…for what is wrong in it ("${ui.status()}")`, ui.status().includes('no-such-edit'));
  tc.assertEqual('…and everything is as before', before, ui.state());
  await ui.refused('a stroke on the closed room', () => {
    ui.fire('genEditTool', 'paint');
    const box = at('canvas').getBoundingClientRect();
    for (const t of [...at('genEditTerrain').options].map((o) => o.value)) {
      ui.fire('genEditTerrain', t);
      at('canvas').dispatchEvent(new (win().MouseEvent)('click', { bubbles: true, clientX: box.left + 0.6 * box.width, clientY: box.top + 0.6 * box.height }));
      if (ui.status() === ROOM_CLOSED_TEXT || ed().edits > 0) break;
    }
  }, ROOM_CLOSED_TEXT);

  /* ── 3. by SEND ── */
  ui.send(made);
  await wait(() => win().__watch?.source === 'generate' && win().__editorGenerate?.edits === 1 && ui.panelNote().startsWith('SENT'), 'a level by SEND: it is there with its edit', BOOT_WAIT);
});

registerTest({
  id: FILE_ROW,
  name: 'Seedling lab: after CLOSE a file with edits loads, and one that is broken leaves the room closed',
  description: 'lab-quick-repair (⚖ the maintainer 2026-12-22): the hosted Seedling lab on the row\'s own database (asserted absent). With a closed room on the screen, a room of the '
    + 'set (LOAD box) and an original level (file) load with their edits; a file whose edits do not fit is refused, and the closed room still takes no stroke; a level by SEND loads.',
  testFunction: testSeedlingLabClosedRoomLoadsEdits,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

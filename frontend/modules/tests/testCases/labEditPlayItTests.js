// Document library B7, trimmed (⚖ the maintainer 2026-12-02 "Just the 'Play it' button") — the in-app row for EDIT ▸ CLOSE →
// "saved as version N — Play it". A lab set plays (the Seedling lab's own writer files v1 into the row's OWN database,
// asserted absent at the start, and the Lab sets list's Load plays it); Edit ▸ opens room 10 in the hosted Seedling lab;
// ONE tile is changed there with the lab's own PAINT tool, and the room is closed with the lab's own CLOSE. The Flash panel
// then offers "saved as version 1 of … — Play it", and NOTHING has swapped; the press plays that version (its set's
// content hash, room 10's edited tiles), and the Lab sets list shows it under its lineage, saved because of the close.
//
// ⛓ The row's database reaches the hosted lab through Edit ▸'s REAL opener (`openRoomEditor` → `openLabRoomEditor`),
//   handed a `transport` that is the mounted lab panel with `&libraryDb=<row db>` appended to its ONE navigate: Edit ▸'s
//   navigate is `?source=edit&room=10`, which would drop the seam, and under webdriver the lab would then write a
//   per-page-load database the app never reads. No product file knows about it.
// ⛓ The row SETS its own state (⚖): its own database (deleted at the end), the runtime setting restored, the lab frame
//   navigated back to its boot query, the world reloaded, the game stopped and the Flash panel closed (J4). Registered
//   after the lab door-set rows and before `solverRouteTilesTests.js`, which stays LAST.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { LAB_EVENTS } from '../../procgenCore/labProtocol.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { openRoomEditor } from '../../procgenPipeline/regionEditors.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, labWriter, playLoad, startRowDb, stopAndMeasure, withLibrary } from './labLibraryPlayTests.js';
import { openLineage } from './labSetsListTests.js';

const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const ROW_ID = 'seedling-js-runtime-lab-edit-play-it';
const tilesOf = (record) => JSON.stringify(record?.layers ?? null);

async function editCloseOffersPlayIt(tc) {
  const dbName = dbNameOf(ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  let previous = 'auto';
  try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
  let writer = null;
  let off = () => {};
  const lab = () => labPanelInstances().find((p) => p.substrate === 'seedling') ?? null;
  const win = () => lab()?.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab()?.iframe?.contentDocument ?? null; } catch { return null; } };
  try {
    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT: the library starts empty
    await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });

    // ── a lab set plays: the lab's writer files v1, and the Lab sets list's Load plays it ──
    writer = await labWriter(dbName);
    const v = await writer.save(1);
    const playingLineage = v.answer.lineage_id;
    const loadLabVersion = centralRegistry.getPublicFunction('presets', 'loadLabVersion');
    tc.reportCondition('the Presets module registers presets.loadLabVersion', typeof loadLabVersion === 'function');
    if (typeof loadLabVersion !== 'function') return tc.getOverallResult();
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
    const rules1 = tc.waitForEvent('stateManager:rulesLoaded', 20000);
    const first = await loadLabVersion({ lineage_id: playingLineage, entry_id: v.answer.entry_id });
    await rules1;
    await tc.stateManager.pingWorker?.('lab-edit-play-it-v1', 5000);
    tc.assertEqual('the lab set\'s v1 loaded through the Lab sets Load', 'true/null', `${first.ok}/${first.why}`);
    const panel = await playLoad(tc, 'js', staleAdapter, staleLoad);
    if (!panel) return tc.getOverallResult();
    tc.assertEqual('the game plays the lab set (its id)', v.set.set_id, panel._seedlingRealSet?.set_id ?? null);
    const originalTiles = tilesOf(panel._seedlingRealSet?.rooms?.[10]?.source?.record);

    // ── a FRESH lab page: its writer fixes its database at its first use for the life of the page, and an in-page
    //    navigate does not reload it, so a lab an earlier row already saved from would file this close elsewhere ──
    const fresh = await freshLabPage(tc, lab, 'before Edit ▸');
    tc.reportCondition('the hosted lab is a fresh page with no library writer yet (its database is read at its first save)', !!fresh);
    if (!fresh) return tc.getOverallResult();

    // ── Edit ▸ room 10, through the real opener, the hosted lab pointed at the row's database ──
    panel.adapter.teleport({ level: 10, x: 48, y: 48 });
    const in10 = await tc.pollForCondition(() => {
      try { return JSON.parse(panel.adapter.bot('botStatus'))?.level === 10; } catch { return false; }
    }, 'the game is in room 10', 20000, 200);
    tc.reportCondition('the game is in room 10', !!in10);
    if (!in10) return tc.getOverallResult();
    let announced = null;
    const handler = (data) => {
      const p = data?.payload;
      if (p?.substrate === 'seedling' && p.room === 10 && p.record?.set) announced = p;
    };
    tc.eventBus.subscribe(LAB_EVENTS.levelChanged, handler, 'tests');
    off = () => tc.eventBus.unsubscribe?.(LAB_EVENTS.levelChanged, handler, 'tests');
    const transport = {
      get substrate() { return lab()?.substrate; },
      get iframeId() { return lab()?.iframeId; },
      load: (d, beside) => lab().load(d, beside),
      release: (opening) => lab().release(opening),
      navigate: (search) => lab().navigate(`${search}&libraryDb=${dbName}`),
      raise: () => lab()?.raise?.(),
      _note: (...a) => lab()?._note?.(...a),
    };
    const answer = await panel._editHeldSetRoom({
      open: (substrate, session) => openRoomEditor(substrate, { ...session, transport }),
    });
    tc.assertEqual('Edit ▸ handed room 10 of the playing set to the lab', `true/10/${v.set.set_id}`,
      `${answer?.ok}/${answer?.room}/${answer?.set_id}`);
    if (!answer?.ok) { tc.log(`Edit ▸: ${answer?.why}`, 'error'); return tc.getOverallResult(); }
    const seen = await tc.pollForValue(() => announced, 'the lab announces room 10 open', 60000, 250);
    tc.reportCondition('the lab opened room 10 (its own announce)', !!seen);
    const ready = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.__editorEdit?.status === 'ok'
          && w.__editorEdit.level && !doc().getElementById('editRoomClose')?.disabled ? w : null;
      } catch { return null; }
    }, 'the hosted lab holds room 10 open, on the row\'s database', 60000, 250);
    tc.reportCondition('the hosted lab holds room 10 open, on the row\'s database', !!ready);
    if (!ready) return tc.getOverallResult();

    // ── ONE tile changed with the lab's own PAINT tool (a palette chip, then a click on a cell), then CLOSE ──
    const tool = doc().getElementById('genEditTool');
    tool.value = 'paint';
    tool.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    const chip = await tc.pollForValue(() => doc().querySelector('#genEditTileArt canvas[data-column="3"]'),
      'the lab\'s tile palette is drawn', 30000, 100);
    tc.reportCondition('the lab\'s PAINT tool is armed with a tile from its palette', tool.value === 'paint' && !!chip);
    if (!chip) return tc.getOverallResult();
    chip.dispatchEvent(new (win().MouseEvent)('click', { bubbles: true }));
    const canvas = doc().getElementById('canvas');
    const editsBefore = win().__editorEdit.edits;
    let painted = null;
    for (const [tx, ty] of [[2, 2], [3, 2], [4, 2], [2, 3], [5, 5], [8, 4]]) {
      canvas.scrollIntoView({ block: 'center' });
      const r = canvas.getBoundingClientRect();
      const lv = win().__editorEdit.level;
      const at = { bubbles: true, clientX: r.left + ((tx + 0.5) * r.width) / lv.width, clientY: r.top + ((ty + 0.5) * r.height) / lv.height };
      canvas.dispatchEvent(new (win().MouseEvent)('click', at));
      painted = await tc.pollForValue(() => (win().__editorEdit.edits > editsBefore ? { tx, ty } : null),
        `a PAINT click at (${tx},${ty}) made an edit`, 2000, 50);
      if (painted) break;
    }
    tc.reportCondition(`one PAINT click in the lab changed a tile of room 10 (${JSON.stringify(painted)}; edits ${win().__editorEdit.edits})`,
      !!painted && win().__editorEdit.edits === editsBefore + 1);
    if (!painted) return tc.getOverallResult();
    const editedTiles = tilesOf(JSON.parse(JSON.stringify(win().__editorEdit.level)));
    tc.reportCondition('the lab\'s room 10 differs from the playing room 10 (the edit is real)', editedTiles !== originalTiles);
    const adapter = panel.adapter;
    const load = panel._apLoadResult;
    const key = panel._apLoadKey;
    const tClose = performance.now();
    const tCloseWall = Date.now();
    doc().getElementById('editRoomClose').click();

    // ── the offer: "saved as version 1 of … — Play it", and NOTHING has swapped ──
    const found = await tc.pollForValue(() => panel._playIt?.found ?? null, 'the Flash panel offers the saved version', 30000, 50);
    const latencyMs = Math.round(performance.now() - tClose);
    const lineText = panel.playItText?.textContent ?? '';
    tc.log(`close → offer ${latencyMs} ms; stampedSetOf on the page ${panel._playIt?.hashMs?.toFixed?.(1)} ms; line: ${lineText}`);
    tc.reportCondition(`the panel offers the version the close saved: "${lineText}"`, !!found
      && /^Edit ▸ the lab closed room 10 of \S+: saved as version 1 of ".+" —$/.test(lineText));
    if (!found) {
      tc.log(`offer state: ${lineText} | log: ${(document.querySelector('.flash-panel-log')?.textContent ?? '').split('\n').slice(-8).join(' | ')}`, 'error');
      await explainNoOffer(tc, dbName, panel._playIt?.setHash ?? null, tCloseWall, doc);
      return tc.getOverallResult();
    }
    tc.reportCondition('the Play it button is shown and enabled', panel.playItButton?.style.display === '' && !panel.playItButton.disabled);
    tc.reportCondition(`F3: the close is version 1 of a NEW lineage (not the playing set's ${playingLineage})`,
      found.seq === 1 && found.lineage_id !== playingLineage);
    await new Promise((r) => setTimeout(r, 2000));
    tc.assertEqual('NO SWAP before the press: the same adapter, AP load, mount key and rooms',
      `true/true/true/${v.set.set_id}/${originalTiles}`,
      `${panel.adapter === adapter}/${panel._apLoadResult === load}/${panel._apLoadKey === key}/`
        + `${panel._seedlingRealSet?.set_id ?? null}/${tilesOf(panel._seedlingRealSet?.rooms?.[10]?.source?.record)}`);
    const entry = await withLibrary(dbName, (lib) => lib.getEntry(found.entry_id));
    const setMember = entry?.entry?.members?.find((m) => m.role === 'set') ?? null;
    tc.log(`the lab filed the version ${entry?.entry?.saved_at - tCloseWall} ms after CLOSE was pressed (close → version)`);
    tc.assertEqual('the offered entry is a room-close version of the row\'s database', 'room-close/false/1',
      `${entry?.entry?.saved_because}/${entry?.entry?.draft}/${entry?.entry?.seq}`);

    // ── the press: the game plays version 1, and its room 10 shows the edited tile ──
    const rules2 = tc.waitForEvent('stateManager:rulesLoaded', 20000);
    panel.playItButton.click();
    await rules2;
    await tc.stateManager.pingWorker?.('lab-edit-play-it-press', 5000);
    const played = await playLoad(tc, 'js', adapter, load);
    if (!played) return tc.getOverallResult();
    tc.assertEqual('the game plays THE OFFERED version (its set\'s content hash)', setMember?.content_hash ?? 'no member',
      played._seedlingRealSet?.provenance?.content_hash ?? null);
    tc.reportCondition('…and its room 10 has the lab\'s edited tiles, not the original\'s',
      tilesOf(played._seedlingRealSet?.rooms?.[10]?.source?.record) === editedTiles && editedTiles !== originalTiles);
    const rt = document.getElementById(played.flashObjectId)?.contentWindow?.__seedlingJsRuntime ?? null;
    const mounted = rt?.mounted?.records?.get(10) ?? null;
    tc.reportCondition('the JS page MOUNTED the edited room 10 (its tiles)', tilesOf(mounted) === editedTiles);

    // ── the Lab sets list shows it: version 1 under its lineage, saved because of the room close ──
    const open = await openLineage(tc, 'play-it list', dbName, found.lineage_id, 1);
    if (open) {
      const row = open.versions[0];
      tc.assertEqual('the Lab sets list shows v1 under the offered lineage, saved: room-close', '1/true',
        `${row.seq}/${/saved: room-close/.test(row.el.textContent)}`);
    }
    await stopAndMeasure(tc, 'js', null, null);
  } catch (e) {
    tc.reportCondition(`the Edit ▸ Play it row ran without throwing: ${e.message}`, false);
  } finally {
    off();
    getActivePanelInstance()?._heldSetEditHandle?.close?.();
    await stopAndMeasure(tc, 'js', null, null);
    try { await writer?.close(); } catch { /* best effort */ }
    // the lab frame RELOADED on its boot query: its writer's connection to the row's database goes with the page, and
    // the next row's lab reads its own database at its first save
    try {
      if (lab()) tc.reportCondition('the lab frame is a fresh page on its boot query again', !!await freshLabPage(tc, lab, 'after the row'));
    } catch { /* best effort */ }
    clearCaches();
    await endRowDb(tc, dbName);
    try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    await restoreWorld(tc, ctx, before);
  }
  return tc.getOverallResult();
}

/**
 * Reload the hosted lab's frame on its boot query (the panel's own `initialSrc`) and wait for the NEW page's
 * `procgenLab:ready` (the panel stays "connected" across a reload, so its queue alone would not wait): a fresh page
 * whose library writer has not started. Answers the new window, or null.
 */
export async function freshLabPage(tc, lab, when) {
  const l = lab();
  const old = l?.iframe?.contentWindow ?? null;
  if (!l || !old) return null;
  try { old.__playItOldPage = true; } catch { return null; }
  const ready = tc.waitForEvent(LAB_EVENTS.ready, 60000).catch(() => null);
  old.location.replace(new URL(l.initialSrc, location.href).href);
  await ready;
  return tc.pollForValue(() => {
    try {
      const w = l.iframe?.contentWindow;
      return w && !w.__playItOldPage && w.document.readyState === 'complete' && w.__labLibrary === undefined
        && !w.location.search.includes('libraryDb=') ? w : null;
    } catch { return null; }
  }, `the lab frame reloaded on its boot query, no writer yet (${when})`, 60000, 100);
}

/**
 * When no offer came: what the row's database holds (each entry: lineage, seq, draft, why saved, when relative to
 * CLOSE, whether its set member is the edited set's hash), read again for up to 45 s, and the lab's save line. A
 * diagnosis for the log only: it reports no condition.
 */
export async function explainNoOffer(tc, dbName, setHash, tCloseWall, doc) {
  const describe = async () => withLibrary(dbName, async (lib) => {
    const inv = await lib.inventory();
    const out = [];
    for (const l of inv.lineages ?? []) {
      for (const e of (await lib.entriesOf(l.lineage_id)).entries ?? []) {
        const h = e.members?.find((m) => m.role === 'set')?.content_hash ?? null;
        out.push(`${l.lineage_id.slice(0, 8)} seq=${e.seq} draft=${e.draft} why=${e.saved_because} at=${e.saved_at - tCloseWall}ms`
          + ` hash=${h === setHash ? 'SAME' : (h ?? 'none').slice(0, 12)}${e.wont_play ? ` wont_play=${JSON.stringify(e.wont_play).slice(0, 120)}` : ''}`);
      }
    }
    return out;
  }).catch((e) => [`read failed: ${e?.message ?? e}`]);
  const t0 = Date.now();
  let rows = await describe();
  while (Date.now() - t0 < 45000 && !rows.some((r) => r.includes('why=room-close'))) {
    await new Promise((r) => setTimeout(r, 1000));
    rows = await describe();
  }
  const d = doc();
  tc.log(`no offer — the panel's setHash ${setHash?.slice(0, 12) ?? null}; the lab's save line: `
    + `"${d?.getElementById('editLibraryStatus')?.textContent ?? '(none)'}" / "${d?.getElementById('editLibraryPersist')?.textContent ?? '(none)'}"; `
    + `the row's database after ${Date.now() - t0} ms more: ${rows.join(' ; ') || '(empty)'}`, 'error');
}

registerTest({
  id: ROW_ID,
  name: 'Seedling JS runtime: Edit ▸, one tile changed and the room closed in the lab — the panel offers "Play it", and the press plays that version',
  description: 'document library B7 (trimmed, ⚖ the maintainer 2026-12-02): a lab set plays (the lab writer\'s v1, loaded by the '
    + 'Lab sets Load); Edit ▸ room 10 → the hosted Seedling lab on the row\'s database; one PAINT click, CLOSE; the Flash '
    + 'panel says "saved as version 1 of … — Play it" and nothing swaps; the press plays that version (its content hash, '
    + 'room 10\'s edited tiles, mounted by the JS page); the Lab sets list shows v1, saved: room-close.',
  testFunction: editCloseOffersPlayIt,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

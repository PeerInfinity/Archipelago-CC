// F3, slice lab-edit-version-lineage (⚖ the maintainer 2026-12-03 "Versions, then maze fix") — the in-app row for EDIT ▸ OF A
// LAB SETS VERSION CONTINUES ITS LINEAGE. A lab set's v1 (the lab writer's, in the row's OWN database, asserted absent at
// the start) is played through the Lab sets Load; Edit ▸ room 10 hands it to the hosted Seedling lab, which confirms
// the named version in its own library and says so; ONE tile painted, CLOSE. The Flash panel offers "saved as version
// 2 of …" and nothing has swapped; the Lab sets list shows v1 and v2 under ONE lineage; the press plays v2 with the
// edited tile. CONTROL: v1's members loaded as a BUNDLE (the zip door, through `loadDocumentFile`) is not "from Lab sets":
// its Edit ▸ close is version 1 of a NEW lineage.
//
// ⛓ The hosted lab is reloaded on its boot query WITH `&libraryDb=<row db>` before Edit ▸: its check reads the named
//   version at the hand-over, BEFORE the room navigate (which B7's transport also points at the row's database). The
//   lab page fixes its writer's database at its first save (B7 delta 5), so the row reloads the frame again at its end.
// ⛓ The row SETS its own state (⚖): its own database (deleted at the end), the runtime setting restored, the lab frame
//   reloaded on its boot query, the world restored, the game stopped and the Flash panel closed (J4). Registered after
//   `labEditPlayItTests.js` and before `solverRouteTilesTests.js`, which stays LAST.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import { LAB_EVENTS } from '../../procgenCore/labProtocol.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { openRoomEditor } from '../../procgenPipeline/regionEditors.js';
import { writeBundle } from '../../presets/documentBundle.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, labWriter, playLoad, startRowDb, stopAndMeasure, withLibrary } from './labLibraryPlayTests.js';
import { openLineage } from './labSetsListTests.js';
import { explainNoOffer, freshLabPage } from './labEditPlayItTests.js';

const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const ROW_ID = 'seedling-js-runtime-lab-edit-version-lineage';
const tilesOf = (record) => JSON.stringify(record?.layers ?? null);

/** Reload the hosted lab on its boot query PLUS `libraryDb=<dbName>`, and wait for the new page (no writer yet). */
async function labPageOnDb(tc, lab, dbName) {
  const l = lab();
  const old = l?.iframe?.contentWindow ?? null;
  if (!l || !old) return null;
  try { old.__lineageOldPage = true; } catch { return null; }
  const url = new URL(l.initialSrc, location.href);
  url.searchParams.set('libraryDb', dbName);
  const ready = tc.waitForEvent(LAB_EVENTS.ready, 60000).catch(() => null);
  old.location.replace(url.href);
  await ready;
  return tc.pollForValue(() => {
    try {
      const w = l.iframe?.contentWindow;
      return w && !w.__lineageOldPage && w.document.readyState === 'complete' && w.__labLibrary === undefined
        && w.location.search.includes(`libraryDb=${dbName}`) ? w : null;
    } catch { return null; }
  }, 'the lab frame reloaded on its boot query with the row\'s database, no writer yet', 60000, 100);
}

/**
 * Edit ▸ room 10 of what the panel plays, through the REAL opener (B7's transport: the mounted lab panel, its ONE
 * navigate on the row's database); one PAINT click; CLOSE; the offer. Answers `{answer, found, lineText, statusLine,
 * editedTiles, adapter, load, key}` or null (each failure reported).
 */
async function editPaintClose(tc, leg, panel, lab, dbName) {
  const win = () => lab()?.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab()?.iframe?.contentDocument ?? null; } catch { return null; } };
  panel.adapter.teleport({ level: 10, x: 48, y: 48 });
  const in10 = await tc.pollForCondition(() => {
    try { return JSON.parse(panel.adapter.bot('botStatus'))?.level === 10; } catch { return false; }
  }, `[${leg}] the game is in room 10`, 20000, 200);
  tc.reportCondition(`[${leg}] the game is in room 10`, !!in10);
  if (!in10) return null;
  const transport = {
    get substrate() { return lab()?.substrate; },
    get iframeId() { return lab()?.iframeId; },
    load: (d, o) => (o ? lab().load(d, o) : lab().load(d)),
    release: (opening) => lab().release(opening),
    navigate: (search) => lab().navigate(`${search}&libraryDb=${dbName}`),
    raise: () => lab()?.raise?.(),
    _note: (...a) => lab()?._note?.(...a),
  };
  const answer = await panel._editHeldSetRoom({
    open: (substrate, session) => openRoomEditor(substrate, { ...session, transport }),
  });
  tc.reportCondition(`[${leg}] Edit ▸ handed room 10 of the playing set to the lab`, answer?.ok === true && answer.room === 10);
  if (!answer?.ok) { tc.log(`[${leg}] Edit ▸: ${answer?.why}`, 'error'); return null; }
  const ready = await tc.pollForValue(() => {
    try {
      const w = win();
      return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.__editorEdit?.status === 'ok'
        && w.__editorEdit.level && !doc().getElementById('editRoomClose')?.disabled ? w : null;
    } catch { return null; }
  }, `[${leg}] the hosted lab holds room 10 open, on the row's database`, 60000, 250);
  tc.reportCondition(`[${leg}] the hosted lab holds room 10 open, on the row's database`, !!ready);
  if (!ready) return null;
  const statusLine = doc().getElementById('editLibraryStatus')?.textContent ?? '';

  const tool = doc().getElementById('genEditTool');
  tool.value = 'paint';
  tool.dispatchEvent(new (win().Event)('change', { bubbles: true }));
  const chip = await tc.pollForValue(() => doc().querySelector('#genEditTileArt canvas[data-column="3"]'),
    `[${leg}] the lab's tile palette is drawn`, 30000, 100);
  if (!chip) { tc.reportCondition(`[${leg}] the lab's PAINT tool is armed`, false); return null; }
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
      `[${leg}] a PAINT click at (${tx},${ty}) made an edit`, 2000, 50);
    if (painted) break;
  }
  tc.reportCondition(`[${leg}] one PAINT click in the lab changed a tile of room 10`, !!painted);
  if (!painted) return null;
  const editedTiles = tilesOf(JSON.parse(JSON.stringify(win().__editorEdit.level)));
  const adapter = panel.adapter;
  const load = panel._apLoadResult;
  const key = panel._apLoadKey;
  const tCloseWall = Date.now();
  doc().getElementById('editRoomClose').click();
  const found = await tc.pollForValue(() => panel._playIt?.found ?? null, `[${leg}] the Flash panel offers the saved version`, 30000, 50);
  const lineText = panel.playItText?.textContent ?? '';
  tc.log(`[${leg}] lab line at the hand-over: "${statusLine}"; offer: "${lineText}"`);
  if (!found) {
    tc.reportCondition(`[${leg}] the Flash panel offers the saved version ("${lineText}")`, false);
    await explainNoOffer(tc, dbName, panel._playIt?.setHash ?? null, tCloseWall, doc);
    return null;
  }
  return { answer, found, lineText, statusLine, editedTiles, adapter, load, key };
}

async function editOfLabSetsVersionContinuesLineage(tc) {
  const dbName = dbNameOf(ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  let previous = 'auto';
  try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
  let writer = null;
  const lab = () => labPanelInstances().find((p) => p.substrate === 'seedling') ?? null;
  try {
    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT: the library starts empty
    await settingsManager.updateSetting(RUNTIME_KEY, 'js', { persist: false });

    // ── v1 of a lab set, played through the Lab sets Load ──
    writer = await labWriter(dbName);
    const v = await writer.save(1);
    const lineageId = v.answer.lineage_id;
    const loadLabVersion = centralRegistry.getPublicFunction('presets', 'loadLabVersion');
    const labOriginOf = centralRegistry.getPublicFunction('presets', 'labOriginOf');
    tc.reportCondition('the Presets module registers presets.loadLabVersion and presets.labOriginOf',
      typeof loadLabVersion === 'function' && typeof labOriginOf === 'function');
    if (typeof loadLabVersion !== 'function' || typeof labOriginOf !== 'function') return tc.getOverallResult();
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
    const rules1 = tc.waitForEvent('stateManager:rulesLoaded', 20000);
    const first = await loadLabVersion({ lineage_id: lineageId, entry_id: v.answer.entry_id });
    await rules1;
    await tc.stateManager.pingWorker?.('lab-edit-version-lineage-v1', 5000);
    tc.assertEqual('the lab set\'s v1 loaded through the Lab sets Load', 'true/null', `${first.ok}/${first.why}`);
    const panel = await playLoad(tc, 'js', staleAdapter, staleLoad);
    if (!panel) return tc.getOverallResult();
    tc.assertEqual('the game plays the lab set (its id)', v.set.set_id, panel._seedlingRealSet?.set_id ?? null);
    const originalTiles = tilesOf(panel._seedlingRealSet?.rooms?.[10]?.source?.record);

    // ── the hosted lab on the row's database, then Edit ▸ → paint → CLOSE ──
    tc.reportCondition('the hosted lab is a fresh page on the row\'s database', !!await labPageOnDb(tc, lab, dbName));
    const one = await editPaintClose(tc, 'Lab sets v1', panel, lab, dbName);
    if (!one) return tc.getOverallResult();
    tc.assertEqual('Edit ▸ named the playing version as the lineage to continue',
      JSON.stringify({ lineageId, parent: v.answer.entry_id }), JSON.stringify(one.answer.lineage ?? null));
    tc.reportCondition(`the lab confirmed it in its own library and said so: "${one.statusLine}"`,
      /^Edits here save as the next version of ".+" \(after version 1, the version the game is playing\)\.$/.test(one.statusLine));
    tc.reportCondition(`the offer says version 2 of the set: "${one.lineText}"`,
      /^Edit ▸ the lab closed room 10 of \S+: saved as version 2 of ".+" —$/.test(one.lineText));
    tc.assertEqual('the close is version 2 of THE PLAYING LINEAGE', `2/${lineageId}`, `${one.found.seq}/${one.found.lineage_id}`);
    const entry = await withLibrary(dbName, (lib) => lib.getEntry(one.found.entry_id));
    tc.assertEqual('…a room-close version whose parent is v1', `room-close/false/${v.answer.entry_id}`,
      `${entry?.entry?.saved_because}/${entry?.entry?.draft}/${entry?.entry?.parent}`);
    const lineages = await withLibrary(dbName, (lib) => lib.inventory());
    tc.assertEqual('the row\'s library holds ONE lineage (no new entry was minted)', 1, lineages?.lineages?.length ?? null);
    await new Promise((r) => setTimeout(r, 1500));
    tc.assertEqual('NO SWAP before the press: the same adapter, AP load, mount key and room 10',
      `true/true/true/${originalTiles}`,
      `${panel.adapter === one.adapter}/${panel._apLoadResult === one.load}/${panel._apLoadKey === one.key}/`
        + `${tilesOf(panel._seedlingRealSet?.rooms?.[10]?.source?.record)}`);

    // ── the Lab sets list: v1 and v2 under ONE lineage ──
    const listed = await openLineage(tc, 'lineage list', dbName, lineageId, 2);
    if (listed) {
      tc.assertEqual('the Lab sets list shows v2 and v1 under the one lineage', '2,1',
        listed.versions.map((x) => x.seq).join(','));
    }

    // ── the press: v2 plays, with the edited tile ──
    const setMember = entry?.entry?.members?.find((m) => m.role === 'set') ?? null;
    const rules2 = tc.waitForEvent('stateManager:rulesLoaded', 20000);
    panel.playItButton.click();
    await rules2;
    await tc.stateManager.pingWorker?.('lab-edit-version-lineage-press', 5000);
    const played = await playLoad(tc, 'js', one.adapter, one.load);
    if (!played) return tc.getOverallResult();
    tc.assertEqual('the press plays v2 (its set\'s content hash)', setMember?.content_hash ?? 'no member',
      played._seedlingRealSet?.provenance?.content_hash ?? null);
    tc.reportCondition('…with the lab\'s edited room 10',
      tilesOf(played._seedlingRealSet?.rooms?.[10]?.source?.record) === one.editedTiles && one.editedTiles !== originalTiles);
    const heldV2 = played._heldSetEdit;
    const originV2 = labOriginOf({ ...heldV2, rules: getLastRawJsonData()?.rawJsonData ?? null });
    tc.assertEqual('the press is a Lab sets load: the Presets module now names v2', one.found.entry_id, originV2?.origin?.entry_id ?? null);

    // ── CONTROL: v1's own members as a BUNDLE (the zip door; the same content as a library version, and rooms that
    //    differ from v2's, so the game re-mounts) — not "from Lab sets": a NEW entry, version 1 ──
    const presets = document.getElementById('presets-panel')?.__panel ?? null;
    tc.reportCondition('the Presets panel is live (its zip door)', !!presets && typeof presets.loadDocumentFile === 'function');
    if (!presets) return tc.getOverallResult();
    const bytes = await writeBundle([
      { kind: 'rules', doc: v.rules },
      { kind: 'level-set', doc: v.set },
      ...(v.atlas ? [{ kind: 'region-atlas', doc: v.atlas }] : []),
    ], { jszip: await presets.loadJSZip() });
    const zip = new File([bytes], 'lineage-control.zip', { type: 'application/zip' });
    const rules3 = tc.waitForEvent('stateManager:rulesLoaded', 20000);
    await presets.loadDocumentFile(zip);
    await rules3;
    await tc.stateManager.pingWorker?.('lab-edit-version-lineage-bundle', 5000);
    const bundled = await playLoad(tc, 'js', played.adapter, played._apLoadResult);
    if (!bundled) return tc.getOverallResult();
    tc.assertEqual('the bundle plays the same set as the library\'s v1 (same content hash)', v.set.provenance?.content_hash ?? 'no stamp',
      bundled._seedlingRealSet?.provenance?.content_hash ?? null);
    const two = await editPaintClose(tc, 'bundle', bundled, lab, dbName);
    if (!two) return tc.getOverallResult();
    tc.assertEqual('a bundle\'s Edit ▸ names NO lineage', 'null', JSON.stringify(two.answer.lineage ?? null));
    tc.reportCondition(`…and says why in its log: "${two.answer.why}"`,
      / as a new lab set \(the game was not loaded from Lab sets\)$/.test(two.answer.why));
    // ⚖ the maintainer Q2 2026-12-03 (status-line fix): a hand-over that names no lab set CLEARS the lab's save line, which
    //   would otherwise still name Lab sets version 2 (leg 1's close).
    tc.reportCondition(`the bundle's hand-over names no lab set, so the lab's save line is cleared: "${two.statusLine}"`,
      two.statusLine === '');
    tc.reportCondition(`the bundle's close is version 1 of a NEW lineage: "${two.lineText}"`,
      two.found.seq === 1 && two.found.lineage_id !== lineageId
      && /: saved as version 1 of ".+" —$/.test(two.lineText));
    await stopAndMeasure(tc, 'js', null, null);
  } catch (e) {
    tc.reportCondition(`the Edit ▸ version-lineage row ran without throwing: ${e.message}`, false);
  } finally {
    getActivePanelInstance()?._heldSetEditHandle?.close?.();
    await stopAndMeasure(tc, 'js', null, null);
    try { await writer?.close(); } catch { /* best effort */ }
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

registerTest({
  id: ROW_ID,
  name: 'Seedling JS runtime: Edit ▸ of a Lab sets version saves its close as the next version of that set; a bundle\'s starts a new set',
  description: 'F3 (⚖ the maintainer 2026-12-03 "Versions, then maze fix"): a lab set\'s v1 plays through the Lab sets Load; Edit ▸ '
    + 'room 10 names that version, the hosted Seedling lab confirms it in its own library and says so; one PAINT click, '
    + 'CLOSE; the Flash panel says "saved as version 2 of …" and nothing swaps; Lab sets lists v1 and v2 under one '
    + 'lineage; Play it plays v2 with the edited tile, and the Presets module then names v2. Control: v1\'s members as '
    + 'a bundle (the zip door): its Edit ▸ names no lineage and its close is version 1 of a new lineage.',
  testFunction: editOfLabSetsVersionContinuesLineage,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

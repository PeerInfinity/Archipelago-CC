// Document library B6 (⚖ the maintainer 2026-11-29, Q1 "Hang fix, then B6, then replan") — the in-app row for THE APP'S "LAB
// SETS" LIST (study §7's gate): the Seedling lab's own writer (`watchLibraryEngine`, B5's `labWriter`) saves v1 and v2
// of a small edit into the row's OWN database (asserted absent at the start, so the library starts EMPTY), plus one
// won't-play draft; the Presets panel's "Lab sets" section lists them, newest first, the draft marked and its Load
// disabled with the reason; Load v1 → the Flash panel plays v1's rooms and the Region Map draws v1's atlas; Load v2 —
// pressed WHILE v1's game runs (the follow-live measurement: a press, the same intake a bundle file gets) — then plays
// v2 and the map draws v2's.
//
// ⛓ Region Map (archipelago-cc-23's four checks): the zip door and the list call ONE intake (`intakeBundleMembers`);
//   the map is read through the door-A rows' own reader (`regionMapStats`: it waits until the map has REBUILT on the
//   app's current rules and painted — the map's own state, no timer); and v1's atlas is identified by its `atlas_id`,
//   which v2's atlas does not share (asserted first: the atlas id is stamped over the rooms, so the edit moves it).
// ⛓ Each row SETS its own state (⚖): its own database, the front emptied first and after, the runtime setting
//   restored, the world reloaded, the Region Map closed if it opened it, the game stopped and the Flash panel closed
//   (J4). This file is LAST in testDiscovery / init-bundled.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { getPanelInstances } from '../../regionMap/index.js';
import { atlasCache } from '../../procgenCore/atlasCache.js';
import { levelSetCache } from '../../procgenCore/levelSetCache.js';
import { writeBundle } from '../../presets/documentBundle.js';
import { closeRegionMap, raiseFlashPanel, regionMapStats, restoreWorld } from './labApworldDoorTests.js';
import {
  clearCaches, dbNameOf, endRowDb, labWriter, playLoad, startRowDb, stopAndMeasure, treesIn,
} from './labLibraryPlayTests.js';

const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const WAIT = 20000;
const rawRules = () => getLastRawJsonData()?.rawJsonData ?? null;
const room10 = (set) => treesIn(set?.rooms?.[10]?.source?.record);

/** The Presets panel, live and on its games list (the row's own state: whatever screen it was on, the list is drawn). */
async function presetsOnList(tc) {
  tc.eventBus.publish('ui:activatePanel', { panelId: 'presetsPanel' }, 'tests');
  const presets = await tc.pollForValue(() => {
    const p = document.getElementById('presets-panel')?.__panel;
    return p && typeof p.renderGamesList === 'function' && p.presets ? p : null;
  }, 'the Presets panel is live (its index loaded)', 15000, 50);
  tc.reportCondition('the Presets panel is live (its index loaded)', !!presets);
  if (!presets) return null;
  presets.renderGamesList();
  return presets;
}

/**
 * Open the "Lab sets" section (its first open imports it) and the lineage; wait until its versions are drawn with
 * their room counts. Returns `{presets, section, lineageEl, versions: [{seq, draft, el, load, block, rooms}]}` or null.
 */
export async function openLineage(tc, label, dbName, lineageId, want) {
  const presets = await presetsOnList(tc);
  if (!presets) return null;
  const details = document.getElementById('lab-sets-section');
  tc.reportCondition('the Presets panel shows a "Lab sets" section, closed until opened', !!details && !details.open);
  if (!details) return null;
  const readsBefore = presets._labSets?.state().reads ?? 0;
  details.querySelector('summary').click();
  const lineageEl = await tc.pollForValue(() => {
    const st = presets._labSets?.state();
    if (!st || st.reads <= readsBefore || st.status === 'reading') return null;
    return details.querySelector(`.lab-sets-lineage[data-lineage-id="${lineageId}"]`);
  }, `[${label}] the section re-read the library on open and lists the row's lineage`, WAIT, 50);
  tc.reportCondition(`[${label}] the section re-read the library on open and lists the row's lineage`, !!lineageEl);
  if (!lineageEl) {
    tc.log(`[${label}] section state ${JSON.stringify(presets._labSets?.state() ?? null)?.slice(0, 600)}`, 'error');
    return null;
  }
  const db = details.querySelector('.lab-sets-db')?.textContent ?? '';
  tc.reportCondition(`[${label}] the section read the ROW's database (${db})`, db === `library: ${dbName}`);
  lineageEl.querySelector('.lab-sets-lineage-details > summary').click();
  const versions = await tc.pollForValue(() => {
    const els = [...lineageEl.querySelectorAll('.lab-sets-version')];
    if (els.length !== want) return null;
    const rows = els.map((el) => ({
      el, seq: el.dataset.seq ?? null, draft: el.dataset.draft === 'true', load: el.querySelector('.lab-sets-load'),
      block: el.querySelector('.lab-sets-block')?.textContent ?? null, rooms: el.querySelector('.lab-sets-rooms')?.textContent ?? '',
    }));
    return rows.filter((r) => !r.draft).every((r) => r.rooms) ? rows : null;
  }, `[${label}] the lineage opens to its ${want} entries, with room counts`, WAIT, 50);
  tc.reportCondition(`[${label}] the lineage opens to its entries, with room counts`, !!versions);
  return versions ? { presets, section: presets._labSets, lineageEl, versions } : null;
}

/** Press a version's Load and wait for the rules it loads to reach the state manager. */
async function pressLoad(tc, label, open, seq) {
  const v = open.versions.find((x) => x.seq === String(seq));
  if (!v) { tc.reportCondition(`[${label}] v${seq} is listed`, false); return null; }
  const loaded = tc.waitForEvent('stateManager:rulesLoaded', WAIT);
  v.load.click();
  await loaded;
  await tc.stateManager.pingWorker?.(`lab-sets-load-v${seq}`, 5000);
  const last = open.section.state().lastLoad;
  return last;
}

/** The Region Map, through the door-A rows' reader, drawing `atlas` (by its id, which the other version's lacks). */
async function mapDraws(tc, label, atlas, otherAtlasId, before) {
  const got = await regionMapStats(tc);
  const p = getPanelInstances()[0] ?? null;
  if (before) {
    // ⛓ cc-23 (b): the map was open before the press, so its OWN counters must move: a rebuild and a paint after it
    const moved = await tc.pollForCondition(() => (p?.counters?.modelBuilds ?? 0) > before.modelBuilds
      && (p?.counters?.paints ?? 0) > before.paints, `[${label}] the Region Map rebuilt AND painted after the press`, WAIT, 50);
    tc.reportCondition(`[${label}] the Region Map rebuilt AND painted after the press (builds ${before.modelBuilds}→`
      + `${p?.counters?.modelBuilds}, paints ${before.paints}→${p?.counters?.paints})`, !!moved);
  }
  const named = p?.source?.rules?.region_atlas?.['1']?.atlas_id ?? null;
  const ctxAtlases = p?._hookCtx?.()?.atlases ?? {};
  tc.assertEqual(`[${label}] the Region Map REBUILT on the loaded rules and names this version's atlas (${atlas.atlas_id})`,
    `${atlas.atlas_id}/true`, `${named}/${p?.source?.rules === rawRules()}`);
  tc.assertEqual(`[${label}] the map's loaded state holds this version's atlas body and NOT the other version's (${otherAtlasId})`,
    `true/false`, `${ctxAtlases[atlas.atlas_id] === atlasCache.get(atlas.atlas_id) && !!ctxAtlases[atlas.atlas_id]}/${otherAtlasId in ctxAtlases}`);
  const s = got.stats;
  tc.reportCondition(`[${label}] …and drew with it: the substrate's hook layout, every cell sized (${JSON.stringify(s)})`,
    !!s && s.source === 'hook' && s.cells > 0 && s.sized === s.cells);
  return got.opened;
}

/** Wait for the Flash panel's NEXT AP load (after `staleLoad`); on wasm a fresh adapter asks for ▶ Start once. */
async function nextLoad(tc, runtime, staleLoad) {
  if (!await raiseFlashPanel(tc)) return null;
  let started = false;
  const done = await tc.pollForValue(() => {
    const panel = getActivePanelInstance();
    if (!panel || panel.transport !== runtime) return null;
    if (runtime === 'wasm' && !started && panel.statusElement?.textContent === 'click ▶ Start in the game') {
      try {
        const btn = document.getElementById(panel.flashObjectId)?.contentWindow?.document?.querySelector('#btn-start');
        if (btn) { btn.click(); started = true; }
      } catch { /* not ready yet */ }
      return null;
    }
    return panel._apLoadResult && panel._apLoadResult !== staleLoad && panel._seedlingRealSet ? panel : null;
  }, `[${runtime}] the Flash panel ran its next AP load`, runtime === 'wasm' ? 120000 : 60000, 250);
  tc.reportCondition(`[${runtime}] the Flash panel ran its next AP load (ok)`, !!done?._apLoadResult?.ok);
  return done?._apLoadResult?.ok ? done : null;
}

const listLoadsVersion = (runtime) => async (tc) => {
  const rowId = `seedling-${runtime}-runtime-lab-sets-list-loads-version`;
  const dbName = dbNameOf(rowId);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  let previous = 'auto';
  try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
  let writer = null;
  let mapOpened = false;
  try {
    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT: the library starts empty
    await settingsManager.updateSetting(RUNTIME_KEY, runtime, { persist: false });

    // ── the lab's writer: v1, v2, then one won't-play draft (two rooms share a name) ──
    writer = await labWriter(dbName);
    const v1 = await writer.save(1);
    const v2 = await writer.save(2);
    const lineageId = v1.answer.lineage_id;
    tc.assertEqual(`[${runtime}] the lab saved v1 then v2 in ONE lineage`, `1/2/${lineageId}`,
      `${v1.answer.seq}/${v2.answer.seq}/${v2.answer.lineage_id}`);
    tc.reportCondition(`[${runtime}] precondition: v1 and v2 differ in set id, room 10 and ATLAS id `
      + `(${v1.atlas?.atlas_id} vs ${v2.atlas?.atlas_id})`,
      v1.set.set_id !== v2.set.set_id && room10(v1.set) !== room10(v2.set)
        && !!v1.atlas?.atlas_id && !!v2.atlas?.atlas_id && v1.atlas.atlas_id !== v2.atlas.atlas_id);
    const wont = await writer.saveEdited((set) => { set.rooms[1].name = set.rooms[0].name; });
    tc.reportCondition(`[${runtime}] a set that does not validate is saved as a won't-play DRAFT (${wont.status})`,
      wont.status === 'saved' && wont.seq === null);
    tc.assertEqual(`[${runtime}] the front and the atlas cache are empty before any Load`, '0/0',
      `${levelSetCache.size}/${atlasCache.size}`);

    // ── the list: both versions with the right numbers, newest first; the draft marked, its Load disabled ──
    const open1 = await openLineage(tc, `${runtime} list`, dbName, lineageId, 3);
    if (!open1) return tc.getOverallResult();
    tc.assertEqual(`[${runtime}] newest first: the draft, v2, v1`, 'draft/2/1',
      open1.versions.map((v) => (v.draft ? 'draft' : v.seq)).join('/'));
    const draft = open1.versions.find((v) => v.draft);
    tc.reportCondition(`[${runtime}] the draft is marked DRAFT and its Load is disabled with the reason (${draft?.block})`,
      !!draft && draft.el.querySelector('.lab-sets-draft')?.textContent === 'DRAFT' && draft.load.disabled === true
        && /^won't play: /.test(draft.block ?? '') && draft.load.title === draft.block);
    tc.reportCondition(`[${runtime}] both versions show their room count (${open1.versions.filter((v) => !v.draft).map((v) => v.rooms).join(', ')})`,
      open1.versions.filter((v) => !v.draft).every((v) => v.rooms === `${v1.set.rooms.length} rooms`));
    tc.reportCondition(`[${runtime}] both versions' Load is enabled`, open1.versions.filter((v) => !v.draft).every((v) => !v.load.disabled));

    // ── Load v1 → play it, and the Region Map draws v1's atlas ──
    const staleAdapter = getActivePanelInstance()?.adapter ?? null;
    const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
    const l1 = await pressLoad(tc, `${runtime} v1`, open1, 1);
    tc.assertEqual(`[${runtime}] Load v1 read every member by fingerprint and took the bundle intake`,
      `true/${v1.answer.entry_id}/set,overlay,rules,atlas`, `${l1?.ok}/${l1?.entry_id}/${(l1?.docs ?? []).join(',')}`);
    tc.assertEqual(`[${runtime}] the intake put v1's atlas and v1's set (under the hash v1's rules name)`,
      `${v1.atlas.atlas_id}/held`,
      `${(l1?.put?.atlases ?? []).join(',')}/${levelSetCache.get(v1.set.set_id, v1.rules.region_atlas['1'].level_set.content_hash).status}`);
    tc.reportCondition(`[${runtime}] the app's rules are v1's (they name v1's set)`,
      rawRules()?.region_atlas?.['1']?.level_set?.set_id === v1.set.set_id);
    mapOpened = await mapDraws(tc, `${runtime} v1`, v1.atlas, v2.atlas.atlas_id);
    const panel = await playLoad(tc, runtime, staleAdapter, staleLoad);
    if (!panel) return tc.getOverallResult();
    tc.assertEqual(`[${runtime}] STOP-check: the game plays v1 (its id; room 10 has v1's trees, not v2's)`,
      `${v1.set.set_id}/${room10(v1.set)}`, `${panel._seedlingRealSet?.set_id ?? null}/${room10(panel._seedlingRealSet)}`);
    await panel._levelSetHold?.ready;
    tc.log(`[${runtime}] v1's hold: ${JSON.stringify(panel._levelSetHoldState ?? null)}`);

    // ── Load v2 WHILE v1 plays (follow-live: the press does what a bundle file load does in this state) ──
    const runningAdapter = panel.adapter;
    const runningLoad = panel._apLoadResult;
    const open2 = await openLineage(tc, `${runtime} v2 list`, dbName, lineageId, 3);
    if (!open2) return tc.getOverallResult();
    tc.assertEqual(`[${runtime}] (no swap without a press) opening the list changed nothing in the running game`,
      `true/true/${v1.set.set_id}`, `${panel.adapter === runningAdapter}/${panel._apLoadResult === runningLoad}/`
        + `${panel._seedlingRealSet?.set_id ?? null}`);
    const mapBefore = { ...(getPanelInstances()[0]?.counters ?? {}) };
    const l2 = await pressLoad(tc, `${runtime} v2`, open2, 2);
    tc.assertEqual(`[${runtime}] Load v2 took the bundle intake`, `true/${v2.answer.entry_id}`, `${l2?.ok}/${l2?.entry_id}`);
    // ⛓ cc-23: the map is open from the v1 check, so its counters MUST be there — a missing one fails, never a skip
    tc.reportCondition(`[${runtime}] the Region Map exposes its counters before the v2 press`,
      Number.isInteger(mapBefore.modelBuilds) && Number.isInteger(mapBefore.paints));
    mapOpened = (await mapDraws(tc, `${runtime} v2`, v2.atlas, v1.atlas.atlas_id, mapBefore)) || mapOpened;
    const panel2 = await nextLoad(tc, runtime, runningLoad);
    if (!panel2) return tc.getOverallResult();
    tc.log(`[${runtime}] FOLLOW-LIVE MEASURED: Load v2 pressed while v1 played → the Flash panel ran a new AP load `
      + `(adapter ${panel2.adapter === runningAdapter ? 'KEPT' : 'REPLACED'}), as for a bundle file loaded in that state`);
    tc.assertEqual(`[${runtime}] the game now plays v2 (its id; room 10 has v2's trees)`,
      `${v2.set.set_id}/${room10(v2.set)}`, `${panel2._seedlingRealSet?.set_id ?? null}/${room10(panel2._seedlingRealSet)}`);

    // ── the CONTROL: a bundle FILE of v1 loaded in the same state (v2 playing) — the same press, the same answer ──
    const presets = await presetsOnList(tc);
    if (!presets) return tc.getOverallResult();
    const bytes = await writeBundle([{ kind: 'rules', doc: v1.rules }, { kind: 'level-set', doc: v1.set },
      { kind: 'region-atlas', doc: v1.atlas }], { jszip: await presets.loadJSZip() });
    const bundleAdapter = panel2.adapter;
    const bundleStale = panel2._apLoadResult;
    const bundleLoaded = tc.waitForEvent('stateManager:rulesLoaded', WAIT);
    await presets.loadDocumentFile(new File([bytes], 'lab-sets-control-v1.zip', { type: 'application/zip' }));
    await bundleLoaded;
    await tc.stateManager.pingWorker?.('lab-sets-control-bundle', 5000);
    const panel3 = await nextLoad(tc, runtime, bundleStale);
    if (!panel3) return tc.getOverallResult();
    const listAnswer = panel2.adapter === runningAdapter ? 'KEPT' : 'REPLACED';
    const fileAnswer = panel3.adapter === bundleAdapter ? 'KEPT' : 'REPLACED';
    tc.log(`[${runtime}] FOLLOW-LIVE CONTROL: a bundle FILE loaded while v2 played → a new AP load, adapter ${fileAnswer}`);
    tc.assertEqual(`[${runtime}] follow-live: Load from the list during play does what a bundle file load does then `
      + '(a new AP load; the adapter answer is the same)', `true/${listAnswer}/${v1.set.set_id}`,
      `${!!panel3._apLoadResult?.ok}/${fileAnswer}/${panel3._seedlingRealSet?.set_id ?? null}`);
    await stopAndMeasure(tc, runtime, dbName, lineageId);
  } catch (e) {
    tc.reportCondition(`[${runtime}] the Lab sets row ran without throwing: ${e.message}`, false);
  } finally {
    await stopAndMeasure(tc, runtime, null, null);
    try { await writer?.close(); } catch { /* best effort */ }
    clearCaches();
    await closeRegionMap(tc, mapOpened);
    await endRowDb(tc, dbName);
    try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    await restoreWorld(tc, ctx, before);
  }
  return tc.getOverallResult();
};

for (const [rt, label] of [['js', 'JS'], ['wasm', 'wasm']]) {
  registerTest({
    id: `seedling-${rt}-runtime-lab-sets-list-loads-version`,
    name: `Seedling ${label} runtime: the Presets panel's Lab sets list loads a saved version, and the game and the Region Map are THAT version`,
    description: 'document library B6 (study §7): from an EMPTY library the lab\'s writer saves v1, v2 and a won\'t-play '
      + 'draft; the Lab sets section lists them newest first (the draft marked, its Load disabled with the reason); '
      + 'Load v1 plays v1 and the Region Map draws v1\'s atlas; Load v2, pressed while v1 plays, then plays v2 and the '
      + 'map draws v2\'s; a bundle file of v1 loaded in the same state is answered the same way (the control). Own database; Region Map closed if opened; Flash panel closed (J4).',
    testFunction: listLoadsVersion(rt),
    category: rt === 'js' ? 'Seedling JS lab' : 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
  });
}

/**
 * ⛓⛓⛓ SC (the self-contained lab set; ⚖ the maintainer 2026-11-29 "Self-contained lab Seedling, then B4/B7", then "Play first,
 * map next") — **ONE LAB rules.json, ALONE, PLAYS.**
 *
 * The row sets its own state: an EMPTY `levelSetCache` and `atlasCache`, and the row's own document-library database,
 * asserted ABSENT (an empty library). Then ONE file goes in through the Presets panel's file door: the rules.json the
 * lab writes (`stringifyRulesJson` of the lab compile's rules, which carry `region_atlas[1].level_set_document` and
 * `atlas_document`), with NO bundle, NO atlas or level-set member and NO library. Asserted:
 *  · the Flash panel's log says the RULES' OWN COPY filled the set (source `rules`, never the library);
 *  · it plays: the AP load is ok, the delivered set is the lab set's id, and its room 10 has the lab's tree (the set's
 *    own room, not the original game's);
 *  · the library database was never made (nothing read from it, nothing written), and the atlas cache is still
 *    EMPTY (the player read the rules' atlas on a miss and filed nothing);
 *  · the Region Map draws the set's room shapes from the rules ALONE: every room a cell, EVERY one sized (SC2: the
 *    map's `hookCtxFor` reads the rules' own atlas on a cache miss), and the atlas cache is still EMPTY after it drew.
 * The CONTROL leg loads the same world as a BUNDLE (rules + region-atlas + level-set members) on fresh caches: the same
 * delivered set id and the same room-10 record, and the Region Map now sizes every cell.
 * ⛔ MUTANT: the reader ignores `level_set_document` → G's refusal instead of a game (this row reds on "it plays").
 */
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { writeBundle } from '../../presets/documentBundle.js';
import { atlasCache, atlasFallbackWhy } from '../../procgenCore/atlasCache.js';
import panelManager from '../../../app/core/panelManager.js';
import { getPanelInstances } from '../../regionMap/index.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import { levelSetCache } from '../../procgenCore/levelSetCache.js';
import { LEVEL_SET_DOCUMENT_KEY, levelSetContentHash } from '../../procgenCore/levelSetReference.js';
import { stringifyRulesJson } from '../../shared/rulesJsonBuilder.js';
import { isolatesJsSaves } from '../jsSaveIsolation.js';
import {
  buildWatchSet, closeRegionMap, hasHeldTree, regionMapStats, restoreWorld,
} from './labApworldDoorTests.js';
import { dbNameOf, endRowDb, playLoad, rowDbExists, startRowDb, stopAndMeasure } from './labLibraryPlayTests.js';

const RUNTIME_KEY = 'moduleSettings.flashPanel.runtime';
const clearCaches = () => { atlasCache.clear(); levelSetCache.clear(); };
const panelLog = () => document.querySelector('.flash-panel-log')?.textContent ?? '';

/** The Presets panel's file door, for one File; resolves once the app's rules are the file's. */
export async function loadFile(tc, file) {
  tc.eventBus.publish('ui:activatePanel', { panelId: 'presetsPanel' }, 'tests');
  const presets = await tc.pollForValue(() => {
    const p = document.getElementById('presets-panel')?.__panel;
    return p && typeof p.loadDocumentFile === 'function' ? p : null;
  }, 'the Presets panel is live', 15000, 50);
  if (!presets) return null;
  const loaded = tc.waitForEvent('stateManager:rulesLoaded', 20000);
  // ⛓ The lab downloads `rules.json`, which the file door does not recognise by name, so it asks the person
  // "Is this a rules.json file for a game?". The row answers OK, as a person would, and only for this one load.
  const asked = [];
  const realConfirm = window.confirm;
  window.confirm = (q) => { asked.push(q); return true; };
  try { await presets.loadDocumentFile(file); } finally { window.confirm = realConfirm; }
  if (file.type === 'application/json') {
    tc.reportCondition(`the file door asked whether ${file.name} is a rules file, and was answered OK (${JSON.stringify(asked)})`,
      asked.length === 1);
  }
  await loaded;
  await tc.stateManager.pingWorker('after-rules-load', 5000);
  return presets;
}

/** One leg: load `file` on empty caches, play it on `runtime`; `{set, room10, log}` or null (every failure reported). */
async function playFile(tc, runtime, leg, file, ref) {
  clearCaches();
  tc.assertEqual(`[${runtime}] [${leg}] the row's own state: an EMPTY levelSetCache and atlasCache`, '0/0',
    `${levelSetCache.size}/${atlasCache.ids().length}`);
  const staleAdapter = getActivePanelInstance()?.adapter ?? null;
  const staleLoad = getActivePanelInstance()?._apLoadResult ?? null;
  if (!await loadFile(tc, file)) return null;
  const panel = await playLoad(tc, runtime, staleAdapter, staleLoad);
  if (!panel) return null;
  const set = panel._seedlingRealSet ?? null;
  return { set, room10: JSON.stringify(set?.rooms?.[10]?.source?.record ?? null), log: panelLog() };
}

const rulesAlonePlays = (runtime) => async (tc) => {
  const rowId = `seedling-${runtime}-runtime-lab-rules-alone-plays`;
  const dbName = dbNameOf(rowId);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  let previous = 'auto';
  try { previous = await settingsManager.getSetting(RUNTIME_KEY, 'auto'); } catch { /* keep auto */ }
  let opened = false;
  try {
    await startRowDb(tc, dbName); // asserts the database is ABSENT: an empty library
    await settingsManager.updateSetting(RUNTIME_KEY, runtime, { persist: false });
    const built = await buildWatchSet({ withTree: true });
    const slot = built.rules.region_atlas['1'];
    const body = slot[LEVEL_SET_DOCUMENT_KEY];
    tc.reportCondition(`[${runtime}] the lab's rules carry the set itself (${body?.set_id}), and it passes the reference's hash`,
      !!body && body.set_id === slot.level_set.set_id && levelSetContentHash(body) === slot.level_set.content_hash
        && hasHeldTree(body.rooms?.[10]?.source?.record));

    // ── ONE file: the rules.json the lab writes ──
    const text = stringifyRulesJson(built.rules, { indent: 2 });
    tc.log(`[${runtime}] the rules.json is ${text.length} bytes`);
    const alone = await playFile(tc, runtime, 'rules.json alone', new File([text], 'rules.json', { type: 'application/json' }), slot.level_set);
    if (!alone) return tc.getOverallResult();
    tc.reportCondition(`[${runtime}] the panel says the RULES' OWN COPY filled the set (never the library)`,
      alone.log.includes(`the rules' own copy filled level set ${body.set_id}`) && !alone.log.includes('the document library filled'));
    tc.assertEqual(`[${runtime}] it PLAYS the lab set (its id), not the original rooms`, body.set_id, alone.set?.set_id ?? null);
    tc.reportCondition(`[${runtime}] the delivered room 10 has the lab's tree (the set's own room)`,
      hasHeldTree(alone.set?.rooms?.[10]?.source?.record));
    tc.assertEqual(`[${runtime}] the library database was never made (nothing read, nothing written)`, false,
      await rowDbExists(dbName));
    tc.assertEqual(`[${runtime}] the atlas cache is still EMPTY: the player read the rules' own atlas and filed nothing`, 0,
      atlasCache.ids().length);
    const mapAlone = await regionMapStats(tc);
    opened = opened || mapAlone.opened;
    const rooms = Object.keys(built.rules.preset_sidecars?.['1'] ?? {}).length;
    tc.log(`[${runtime}] Region Map, rules alone: ${JSON.stringify(mapAlone.stats)}`);
    tc.reportCondition(`[${runtime}] the Region Map, rules ALONE: every room a cell, EVERY one sized from the rules' `
      + `own atlas (SC2) — ${mapAlone.stats?.cells} cells, ${mapAlone.stats?.sized} sized`,
      mapAlone.stats?.cells > 0 && mapAlone.stats.cells >= rooms - 1 && mapAlone.stats.sized === mapAlone.stats.cells);
    tc.assertEqual(`[${runtime}] …and the atlas cache is still EMPTY after the map drew (nothing filed)`, 0, atlasCache.size);
    if (!await stopAndMeasure(tc, runtime, null, null)) return tc.getOverallResult();

    // ── the CONTROL: the same world as a BUNDLE ──
    const bytes = await writeBundle([{ kind: 'rules', doc: built.rules }, { kind: 'region-atlas', doc: built.atlas },
      { kind: 'level-set', doc: built.levelSet }], { jszip: await document.getElementById('presets-panel')?.__panel?.loadJSZip() });
    const bundled = await playFile(tc, runtime, 'bundle (control)',
      new File([bytes], 'lab-set.zip', { type: 'application/zip' }), slot.level_set);
    if (!bundled) return tc.getOverallResult();
    tc.assertEqual(`[${runtime}] the bundle delivers the SAME set and the SAME room 10 as the rules alone`,
      `${alone.set?.set_id}/${alone.room10.length}/true`,
      `${bundled.set?.set_id ?? null}/${bundled.room10.length}/${bundled.room10 === alone.room10}`);
    tc.reportCondition(`[${runtime}] the bundle's set is its MEMBER's (filed at intake): this panel never says the rules' own copy filled it`,
      bundled.log !== '' && !bundled.log.includes("the rules' own copy filled"));
    const mapBundle = await regionMapStats(tc);
    opened = opened || mapBundle.opened;
    tc.log(`[${runtime}] Region Map, bundle: ${JSON.stringify(mapBundle.stats)}`);
    tc.reportCondition(`[${runtime}] the Region Map, bundle: the same cells, EVERY one sized (the atlas member) — `
      + `${mapBundle.stats?.cells} cells, ${mapBundle.stats?.sized} sized`,
      mapBundle.stats?.cells === mapAlone.stats?.cells && mapBundle.stats.sized === mapBundle.stats.cells);
  } catch (e) {
    tc.reportCondition(`[${runtime}] the rules-alone row ran without throwing: ${e.message}`, false);
  } finally {
    await stopAndMeasure(tc, runtime, null, null);
    await closeRegionMap(tc, opened);
    clearCaches();
    await endRowDb(tc, dbName);
    try { await settingsManager.updateSetting(RUNTIME_KEY, previous, { persist: false }); } catch { /* best effort */ }
    await restoreWorld(tc, ctx, before);
  }
  return tc.getOverallResult();
};

for (const [rt, label] of [['js', 'JS'], ['wasm', 'wasm']]) {
  registerTest({
    id: `seedling-${rt}-runtime-lab-rules-alone-plays`,
    name: `Seedling ${label} runtime: one lab rules.json, alone, plays its own rooms`,
    description: 'SC (the self-contained lab set): an EMPTY levelSetCache, atlasCache and library (the row\'s own '
      + 'database, asserted absent); ONE lab rules.json through the Presets file door (no bundle, no library): the '
      + 'rules\' own copies fill the set and the atlas, the game plays the lab set (room 10\'s tree), the library is never '
      + 'made, the atlas cache stays empty, and the Region Map sizes every room from the rules\' own atlas (SC2). Control: the same world as a bundle delivers '
      + 'the same set and room 10, and the map sizes every cell. Flash panel closed (J4), Region Map closed if opened.',
    testFunction: isolatesJsSaves(rulesAlonePlays(rt)),
    category: rt === 'js' ? 'Seedling JS lab' : 'Seedling wasm restart and lab',
    enabled: false, // off by default — runs only in the test-substrates mode
  });
}

/**
 * ⛓⛓ SC2 (lab-seedling-map-self-contained) — **ONE LAB rules.json, ALONE, DRAWS ITS ROOM SHAPES on the Region Map.**
 * No Flash panel: the map half only, in the Region Map's own batch (so it runs on BOTH boots: `npm test` and
 * `npm test -- --bundled`). Own state, asserted at the start: an EMPTY `atlasCache` and `levelSetCache` (no library is
 * read by this path). The Region Map is opened (or raised) BEFORE the load, and the wait is on its own state: its
 * `source.rules` is the app's current raw rules and its `counters.modelBuilds` rose.
 *  · rules ALONE: every room a cell, extents = cells, squares on the substrate's tiles; `atlasFallbackWhy` = `embedded`;
 *    the atlas cache is STILL EMPTY after the map drew (the reader never files);
 *  · CONTROL: the same world as a BUNDLE (rules + region-atlas member) on fresh caches: the same cells, every one sized,
 *    `atlasFallbackWhy` = `cache` — the rules-alone map equals the bundle's.
 * ⛔ MUTANT: `hookCtxFor` never reads the rules' atlas → the rules-alone leg draws 0 sized and reds.
 */
const RULES_ALONE_MAP_ID = 'region-map-lab-rules-alone-seedling-set';
const regionMapPanel = () => getPanelInstances()[0] ?? null;

async function openRegionMap(tc) {
  const opened = getPanelInstances().length === 0;
  if (opened) await panelManager.createPanelForComponent('regionMapPanel', 'Region Map', 2);
  tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
  const ok = await tc.pollForCondition(() => !!regionMapPanel(), 'the Region Map is mounted', 15000, 50);
  tc.reportCondition('the Region Map is mounted (opened if none was)', !!ok);
  return opened;
}

/** Load `file` on empty caches with the map open; → the map's stats after it rebuilt on THESE rules, or null. */
async function mapLeg(tc, leg, file) {
  clearCaches();
  tc.assertEqual(`[${leg}] the row's own state: an EMPTY levelSetCache and atlasCache`, '0/0',
    `${levelSetCache.size}/${atlasCache.size}`);
  const buildsBefore = regionMapPanel()?.counters?.modelBuilds ?? 0;
  if (!await loadFile(tc, file)) return null;
  // the file door raised the Presets panel: raise the map again, so it paints
  tc.eventBus.publish('ui:activatePanel', { panelId: 'regionMapPanel' }, 'tests');
  const raw = () => getLastRawJsonData()?.rawJsonData ?? null;
  const drawn = await tc.pollForCondition(() => {
    const p = regionMapPanel();
    return !!p?.model && p.source?.rules === raw() && p.counters.modelBuilds > buildsBefore && p.model.cells.size > 0
      && p.getDebugState()?.lastPaint?.cells > 0;
  }, `[${leg}] the Region Map rebuilt on THESE rules (its own source) and painted`, 20000, 100);
  tc.reportCondition(`[${leg}] the Region Map rebuilt on these rules (source.rules is the app's) and painted`, !!drawn);
  if (!drawn) {
    const p = regionMapPanel();
    tc.log(`[${leg}] map state: model ${!!p?.model}, own source ${p?.source?.rules === raw()}, builds `
      + `${p?.counters?.modelBuilds} (before ${buildsBefore}), cells ${p?.model?.cells?.size}, `
      + `lastPaint ${JSON.stringify(p?.getDebugState?.()?.lastPaint ?? null)}`, 'error');
    return null;
  }
  const p = regionMapPanel();
  const cells = [...p.model.cells.values()];
  const stats = {
    cells: cells.length,
    sized: cells.filter((c) => c.extent).length,
    onTiles: cells.filter((c) => c.tileSource === 'substrate').length,
    unplaced: p.model.unplaced.length,
    why: atlasFallbackWhy(raw(), p.source.playerId),
    rebuilds: p.counters.modelBuilds - buildsBefore,
    modelMs: Math.round(p.counters.modelMs),
  };
  tc.log(`[${leg}] Region Map: ${JSON.stringify(stats)}`);
  return stats;
}

async function testRegionMapLabRulesAlone(tc) {
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  let opened = false;
  try {
    const built = await buildWatchSet();
    const slot = built.rules.region_atlas['1'];
    tc.reportCondition(`the lab's rules carry the atlas itself (${slot.atlas_document?.atlas_id}), under the slot's id`,
      !!slot.atlas_document && slot.atlas_document.atlas_id === slot.atlas_id);
    opened = await openRegionMap(tc);

    // ── ONE file: the rules.json the lab writes ──
    const text = stringifyRulesJson(built.rules, { indent: 2 });
    const alone = await mapLeg(tc, 'rules.json alone', new File([text], 'rules.json', { type: 'application/json' }));
    if (!alone) return tc.getOverallResult();
    tc.reportCondition(`rules ALONE: every room a cell, EVERY one sized from the rules' own atlas (${alone.sized}/${alone.cells})`,
      alone.cells > 0 && alone.sized === alone.cells);
    tc.reportCondition(`rules ALONE: squares on the substrate's own tiles in every cell (${alone.onTiles}/${alone.cells})`,
      alone.onTiles === alone.cells);
    tc.assertEqual('rules ALONE: the map read the rules\' own copy (atlasFallbackWhy)', 'embedded', alone.why);
    tc.assertEqual('rules ALONE: the atlas cache is STILL EMPTY after the map drew (the reader files nothing)', 0, atlasCache.size);

    // ── the CONTROL: the same world as a BUNDLE ──
    const bytes = await writeBundle([{ kind: 'rules', doc: built.rules }, { kind: 'region-atlas', doc: built.atlas }],
      { jszip: await document.getElementById('presets-panel')?.__panel?.loadJSZip() });
    const bundled = await mapLeg(tc, 'bundle (control)', new File([bytes], 'lab-set.zip', { type: 'application/zip' }));
    if (!bundled) return tc.getOverallResult();
    tc.assertEqual('CONTROL (bundle): the map read the cache (the atlas member, filed at intake)', 'cache', bundled.why);
    tc.assertEqual('the rules-alone map equals the bundle\'s (cells / sized / on tiles / not on map)',
      `${bundled.cells}/${bundled.sized}/${bundled.onTiles}/${bundled.unplaced}`,
      `${alone.cells}/${alone.sized}/${alone.onTiles}/${alone.unplaced}`);
  } catch (e) {
    tc.reportCondition(`the rules-alone Region Map row ran without throwing: ${e.message}`, false);
  } finally {
    clearCaches();
    await closeRegionMap(tc, opened);
    await restoreWorld(tc, ctx, before);
  }
  return tc.getOverallResult();
}

registerTest({
  id: RULES_ALONE_MAP_ID,
  name: 'Region Map: one lab rules.json, alone, draws its rooms\' shapes',
  description: 'SC2 (the self-contained lab map): EMPTY atlasCache and levelSetCache; the Region Map open; ONE lab '
    + 'rules.json through the Presets file door (no bundle): every room a cell, every cell sized from the rules\' own '
    + 'atlas (atlasFallbackWhy embedded), and the atlas cache still empty after the map drew. Control: the same world as '
    + 'a bundle reads the cache and draws the same map. Region Map closed if opened; reloads the world loaded before.',
  testFunction: testRegionMapLabRulesAlone,
  category: 'Region Map: Seedling',
  enabled: false, // off by default — runs only in the test-substrates mode
});

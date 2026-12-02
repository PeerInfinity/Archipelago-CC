/**
 * ⛓⛓⛓ SC (the self-contained lab set; ⚖ Robert 2026-11-29 "Self-contained lab Seedling, then B4/B7", then "Play first,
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
 *  · the Region Map draws what Phase 0 measured for rules ALONE: every room a cell, NONE sized (the map does not read
 *    the rules' atlas yet — that is SC2's).
 * The CONTROL leg loads the same world as a BUNDLE (rules + region-atlas + level-set members) on fresh caches: the same
 * delivered set id and the same room-10 record, and the Region Map now sizes every cell.
 * ⛔ MUTANT: the reader ignores `level_set_document` → G's refusal instead of a game (this row reds on "it plays").
 */
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getActivePanelInstance } from '../../flashPanel/index.js';
import { writeBundle } from '../../presets/documentBundle.js';
import { atlasCache } from '../../procgenCore/atlasCache.js';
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
    tc.reportCondition(`[${runtime}] the Region Map, rules ALONE: every room a cell, none sized (the map does not read `
      + `the rules' atlas yet; SC2) — ${mapAlone.stats?.cells} cells, ${mapAlone.stats?.sized} sized`,
      mapAlone.stats?.cells > 0 && mapAlone.stats.cells >= rooms - 1 && mapAlone.stats.sized === 0);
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
      + 'made, the atlas cache stays empty, and the Region Map draws every room unsized (the map\'s reader is SC2\'s). Control: the same world as a bundle delivers '
      + 'the same set and room 10, and the map sizes every cell. Flash panel closed (J4), Region Map closed if opened.',
    testFunction: isolatesJsSaves(rulesAlonePlays(rt)),
    category: rt === 'js' ? 'Seedling JS runtime' : 'Seedling wasm runtime',
    enabled: false, // off by default — runs only in the test-substrates mode
  });
}

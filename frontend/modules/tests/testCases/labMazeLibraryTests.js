// Document library B4 (⚖ the maintainer 2026-11-29, "Self-contained lab Seedling, then B4/B7") — the in-app row for THE MAZE
// LAB'S WRITER: the hosted maze lab, on the row's OWN database (asserted absent at the start, so the library starts
// EMPTY), saves v1 (the demo pack closed into a ring, REPORT) and v2 (one wall tile of room 0 opened, room CLOSE) in
// ONE lineage; the app's "Lab sets" list (B6, no maze special case) shows both under that lineage; Load v2, then Load
// v1 → the app's rules are v1's, the maze player stands in room 0 on v1's tiles, and the Region Map draws v1's atlas
// (by its `atlas_id`, which v2's does not share: the lab door stamps it over the rooms) with the same cells and extents
// as v2's (the two versions have the same regions).
//
// ⛓ The frame is RELOADED onto `?source=set&libraryDb=<row db>` (a real navigation of the iframe, the panel's own
//   address kept): the maze page's host `navigate` is a `replaceState`, and the writer fixes its database at the
//   page's first save, so only a fresh page is certain to write the row's database. The frame goes back to its boot
//   `src` at the end (its worker with it), and the database is deleted.
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back, the world
//   reloaded, the Region Map closed if it opened it. Registered after the lab door-set rows and before
//   `solverRouteTilesTests` (LAST) in testDiscovery / init-bundled.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import { getPanelInstances } from '../../regionMap/index.js';
import { getPanelInstance as mazePanelInstance } from '../../mazeRoom/index.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
// ⛓ STATIC, never `appUrl`: the door reads the app's `substrateRegistry` and `labRoomEditor`'s lab panels. On the
//   bundled boot a document-relative import evaluates a SECOND module graph with its own, EMPTY copies of both (measured:
//   registry 0 entries, 0 lab panels → "the maze substrate is not registered…"). Pinned by
//   `testCaseUrlImports.test.js`.
import { changedText, openInLabText, openLoadedRoomInLab } from '../../mazeRoom/mazeLoadedRoomDoor.js';
import { atlasCache } from '../../procgenCore/atlasCache.js';
import { closeRegionMap, regionMapStats, restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb, withLibrary } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-sets-two-versions';
const WAIT = 20000;
const PACK_ID = 'demo-maze-pack-a5a4a62d';
/** The demo pack closed into a ring (each room's east exit to the next room's west), so a REPORT compiles rules. */
const RING = [[0, 'exit_1', 1, 'exit_3'], [1, 'exit_1', 2, 'exit_3'], [2, 'exit_1', 3, 'exit_3'], [3, 'exit_0', 0, 'exit_2']];
/** v2's edit: room 0's wall at (1, 0) becomes floor (still one floor component; the derived regions do not move). */
const EDIT = { room: 0, x: 1, y: 0, type: 'floor' };
const ROOM0_REGION = 'mz_cross';
/** Room 0's grid (the demo pack's rooms are 11×11), for the canvas click. */
const ROOM0_SIZE = Object.freeze({ width: 11, height: 11 });
/**
 * ⛓ The maze overlay and the list's member reader, loaded by a DOCUMENT-RELATIVE dynamic import (B5's `labWriter`
 * recipe), so one row adds no import of its own to the app bundle. (The bundle holds `mazeAtlasDerivation.js` anyway,
 * through the static door import above and the lab's hand-rule and strike tools.)
 * ⛔ Only for STATELESS modules: on the bundled boot such an import is a second module graph, so a module whose closure
 * reaches the app's singletons (the substrate registry, the lab panels) must be imported statically (the door, above).
 */
const appUrl = (rel) => new URL(rel, document.baseURI).href;
const rowModules = async () => {
  const [{ emptyMazeOverlay }, { memberReadsOf, loadBlockOf }] = await Promise.all([
    import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeAtlasDerivation.js')),
    import(/* @vite-ignore */ appUrl('./modules/procgenCore/labSetList.js')),
  ]);
  return { emptyMazeOverlay, memberReadsOf, loadBlockOf };
};
const rawRules = () => getLastRawJsonData()?.rawJsonData ?? null;
const tilesOf = (rules) => rules?.preset_sidecars?.['1']?.[ROOM0_REGION]?.playable_payload?.tiles ?? null;
const json = (v) => JSON.stringify(v);

/** The Presets panel, live and on its games list. */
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

/** Open "Lab sets" and the lineage; wait for `want` entries. Returns `{section, versions: [{seq, draft, load}]}`. */
async function openLineage(tc, dbName, lineageId, want) {
  const presets = await presetsOnList(tc);
  if (!presets) return null;
  const details = document.getElementById('lab-sets-section');
  if (!details) { tc.reportCondition('the Presets panel shows a "Lab sets" section', false); return null; }
  const readsBefore = presets._labSets?.state().reads ?? 0;
  if (details.open) details.querySelector('summary').click(); // closed first: the open is what re-reads
  details.querySelector('summary').click();
  const lineageEl = await tc.pollForValue(() => {
    const st = presets._labSets?.state();
    if (!st || st.reads <= readsBefore || st.status === 'reading') return null;
    return details.querySelector(`.lab-sets-lineage[data-lineage-id="${lineageId}"]`);
  }, 'the Lab sets section re-read the library and lists the maze lineage', WAIT, 50);
  tc.reportCondition('the Lab sets section re-read the library and lists the maze lineage', !!lineageEl);
  if (!lineageEl) return null;
  const db = details.querySelector('.lab-sets-db')?.textContent ?? '';
  tc.assertEqual('the section read the ROW\'s database', `library: ${dbName}`, db);
  tc.assertEqual('ONE lineage in the row\'s library (both versions under it)', 1,
    details.querySelectorAll('.lab-sets-lineage').length);
  lineageEl.querySelector('.lab-sets-lineage-details > summary').click();
  const versions = await tc.pollForValue(() => {
    const els = [...lineageEl.querySelectorAll('.lab-sets-version')];
    return els.length === want ? els.map((el) => ({
      seq: el.dataset.seq ?? null, draft: el.dataset.draft === 'true', load: el.querySelector('.lab-sets-load'),
    })) : null;
  }, `the lineage opens to its ${want} entries`, WAIT, 50);
  tc.reportCondition('the lineage opens to its entries', !!versions);
  return versions ? { section: presets._labSets, versions } : null;
}

/** Press a version's Load; wait for its rules to reach the state manager. */
async function pressLoad(tc, open, seq) {
  const v = open.versions.find((x) => x.seq === String(seq) && !x.draft);
  if (!v) { tc.reportCondition(`v${seq} is listed`, false); return null; }
  const loaded = tc.waitForEvent('stateManager:rulesLoaded', WAIT);
  v.load.click();
  await loaded;
  await tc.stateManager.pingWorker?.(`maze-lab-sets-load-v${seq}`, 5000);
  return open.section.state().lastLoad;
}

/** The Region Map's model, as cells + extents (sorted by region), read off the map the reader drew. */
function mapCells() {
  const m = getPanelInstances()[0]?.model;
  if (!m) return null;
  return [...m.cells.entries()].map(([id, c]) => [id, c.extent ?? null]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** The maze player standing in room 0's region; its world's tiles. */
async function mazePlayerTiles(tc, label) {
  const { getGameStateSingleton } = await import('../../gameState/singleton.js');
  const gs = getGameStateSingleton();
  tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
  window.eventDispatcher?.publish(ROW_ID, 'user:regionMove',
    { sourceRegion: gs.getCurrentRegion?.() ?? null, targetRegion: ROOM0_REGION, exitName: null }, { initialTarget: 'bottom' });
  const panel = await tc.pollForValue(() => {
    const p = mazePanelInstance();
    return p?.currentRegionId === ROOM0_REGION && p.world?.tiles?.length > 0 && p.state ? p : null;
  }, `[${label}] the maze player stands in ${ROOM0_REGION}`, WAIT, 100);
  tc.reportCondition(`[${label}] the maze player stands in ${ROOM0_REGION} (room 0)`, !!panel);
  if (!panel) tc.log(`[${label}] maze panel: region ${mazePanelInstance()?.currentRegionId ?? null}, world ${Object.keys(mazePanelInstance()?.world ?? {}).join(',')}`, 'error');
  return panel ? Array.from(panel.world.tiles) : null;
}

async function testMazeLabSetsTwoVersions(tc) {
  const dbName = dbNameOf(ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  let mapOpened = false;
  try {
    const { emptyMazeOverlay, memberReadsOf } = await rowModules();
    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT: the library starts empty

    // ── the frame, fresh, on the row's database: the SET arm ──
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labLibraryPick')?.options?.length > 0 ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database, with no writer yet', !!fresh && L() === null);
    if (!fresh) return tc.getOverallResult();

    // ── the pack, then the ring (an overlay through the LOAD box: a new session, so a new lineage) ──
    const pick = doc().getElementById('labLibraryPick');
    const opt = [...pick.options].find((o) => o.value.includes('demo-maze-pack') || o.textContent.includes('Demo Maze Pack'));
    tc.reportCondition('the served packs offer the demo maze pack', !!opt);
    if (!opt) return tc.getOverallResult();
    pick.value = opt.value;
    doc().getElementById('labLibraryLoad').click();
    const held = await tc.pollForCondition(() => S()?.library_id === PACK_ID && S()?.mounted === true,
      'the SET arm holds the demo pack', 30000, 100);
    tc.reportCondition('the SET arm holds the demo pack', !!held);
    if (!held) return tc.getOverallResult();
    const overlay = { ...emptyMazeOverlay(), links: RING.map(([a, ea, b, eb]) => ({ from: [a, ea], to: [b, eb], one_way: false })) };
    doc().getElementById('labSetText').value = json(overlay);
    doc().getElementById('labSetLoad').click();
    const ringed = await tc.pollForCondition(() => S()?.links === RING.length && S()?.mounted === true,
      'the ring is drawn (four links)', 30000, 100);
    tc.reportCondition('the ring is drawn (four links)', !!ringed);
    if (!ringed) return tc.getOverallResult();

    // ── v1: REPORT ──
    const savedN = (n) => tc.pollForValue(() => {
      const r = L();
      const s = r?.saves?.filter((x) => x.status === 'saved' && x.draft === false) ?? [];
      return s.length >= n && r.inFlight === 0 ? s[n - 1] : null;
    }, `the lab saved version ${n}`, WAIT, 100);
    doc().getElementById('editSetReport').click();
    const v1 = await savedN(1);
    tc.assertEqual('REPORT saved version 1 (the status line says so)', `1/report/Saved: version 1 of Demo Maze Pack`,
      `${v1?.seq}/${v1?.savedBecause}/${doc().getElementById('editLibraryStatus')?.textContent ?? ''}`);
    if (!v1) return tc.getOverallResult();

    // ── v2: room 0 opened, one wall tile painted floor, CLOSE ──
    doc().getElementById(`editSetRowOpen_${EDIT.room}`).click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === EDIT.room, `room ${EDIT.room} opens`, WAIT, 100);
    tc.reportCondition(`room ${EDIT.room} opens in the SET arm`, !!opened);
    if (!opened) return tc.getOverallResult();
    doc().querySelector(`#labSetPalette button[data-type="${EDIT.type}"]`)?.click();
    const canvas = doc().getElementById('canvas');
    const r = canvas.getBoundingClientRect();
    const { width: w, height: h } = ROOM0_SIZE;
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true, clientX: r.left + ((EDIT.x + 0.5) * r.width) / w, clientY: r.top + ((EDIT.y + 0.5) * r.height) / h,
    }));
    const edited = await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the room took ONE edit', WAIT, 50);
    tc.reportCondition(`one tile of room ${EDIT.room} painted ${EDIT.type} (${EDIT.x}, ${EDIT.y})`, !!edited);
    if (!edited) return tc.getOverallResult();
    doc().getElementById('editRoomClose').click();
    const v2 = await savedN(2);
    tc.assertEqual('room CLOSE saved version 2 in the SAME lineage', `2/room-close/${v1.lineage_id}`,
      `${v2?.seq}/${v2?.savedBecause}/${v2?.lineage_id}`);
    if (!v2) return tc.getOverallResult();

    // ── what the two versions hold, read back by fingerprint ──
    const read = (save) => withLibrary(dbName, async (lib) => {
      const out = {};
      const got = await lib.getEntry(save.entry_id);
      for (const { role, ref } of memberReadsOf(got?.entry ?? got)) {
        const doc = await lib.get(ref);
        out[role] = doc.status === 'held' ? doc.doc : null;
      }
      return out;
    });
    const d1 = await read(v1);
    const d2 = await read(v2);
    const id1 = d1.atlas?.atlas_id ?? null;
    const id2 = d2.atlas?.atlas_id ?? null;
    tc.reportCondition(`the two versions' atlas ids differ (${id1} vs ${id2}), both stamped by the lab door`,
      !!id1 && !!id2 && id1 !== id2 && /^maze-lab-[0-9a-f]{8}$/.test(id1) && /^maze-lab-[0-9a-f]{8}$/.test(id2));
    tc.reportCondition('…and the two atlases have the SAME regions (only the rooms\' tiles moved the id)',
      json(d1.atlas?.regions) === json(d2.atlas?.regions));
    const t1 = tilesOf(d1.rules);
    const t2 = tilesOf(d2.rules);
    const at = EDIT.y * w + EDIT.x;
    tc.assertEqual(`precondition: room 0's tile (${EDIT.x}, ${EDIT.y}) is wall in v1's rules and floor in v2's`, '1/0',
      `${t1?.[at]}/${t2?.[at]}`);

    // ── the app's list (B6): one lineage, v2 then v1 ──
    const open = await openLineage(tc, dbName, v1.lineage_id, 2);
    if (!open) return tc.getOverallResult();
    tc.assertEqual('newest first: v2, v1', '2/1', open.versions.map((v) => (v.draft ? 'draft' : v.seq)).join('/'));

    // ── Load v2, then Load v1 ──
    const l2 = await pressLoad(tc, open, 2);
    tc.assertEqual('Load v2 took the bundle intake and put v2\'s atlas', `true/${id2}`, `${l2?.ok}/${(l2?.put?.atlases ?? []).join(',')}`);
    const got2 = await regionMapStats(tc);
    mapOpened = got2.opened;
    const cells2 = mapCells();
    const l1 = await pressLoad(tc, open, 1);
    tc.assertEqual('Load v1 took the bundle intake and put v1\'s atlas', `true/${id1}`, `${l1?.ok}/${(l1?.put?.atlases ?? []).join(',')}`);
    tc.assertEqual('the app\'s rules are v1\'s (they name v1\'s atlas; room 0 has v1\'s tiles)', `${id1}/${json(t1)}`,
      `${rawRules()?.region_atlas?.['1']?.atlas_id}/${json(tilesOf(rawRules()))}`);
    tc.assertEqual('the atlas cache holds BOTH versions\' atlases (two ids, no overwrite)', 'true/true',
      `${atlasCache.has(id1)}/${atlasCache.has(id2)}`);

    // ── the Region Map draws v1's atlas, with v2's cells and extents (the same regions) ──
    const got1 = await regionMapStats(tc);
    mapOpened ||= got1.opened;
    const p = getPanelInstances()[0] ?? null;
    const ctxAtlases = p?._hookCtx?.()?.atlases ?? {};
    tc.assertEqual('the Region Map names v1\'s atlas and its loaded state holds v1\'s body, not v2\'s',
      `${id1}/true/false`, `${p?.source?.rules?.region_atlas?.['1']?.atlas_id}/${ctxAtlases[id1] === atlasCache.get(id1)}/${id2 in ctxAtlases}`);
    const cells1 = mapCells();
    tc.log(`Region Map: v2 ${json(got2.stats)} · v1 ${json(got1.stats)} · cells ${json(cells1)}`);
    tc.reportCondition(`the Region Map draws every cell (${json(got1.stats)})`,
      !!got1.stats && got1.stats.cells > 0 && got1.stats.cells === got1.stats.sized);
    tc.assertEqual('the Region Map\'s cells and extents are the same for v1 and v2', json(cells2), json(cells1));

    // ── the maze player plays v1's room 0 ──
    const played = await mazePlayerTiles(tc, 'v1');
    tc.assertEqual('the maze player\'s room 0 is v1\'s tiles (not v2\'s)', `${json(t1)}/false`,
      `${json(played)}/${json(played) === json(t2)}`);

    // ── the PAGE's own door names the same stamped id (rules.json, a download save point → v3, the same atlas as v2) ──
    const presses = win().__editorSetRulesPresses ?? 0;
    doc().getElementById('editDownloadRules').click();
    const pageRules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
      'the frame\'s rules.json download ran', WAIT, 50);
    const v3 = await savedN(3);
    tc.assertEqual('the page\'s rules.json names v2\'s stamped atlas (the held session), and the download saved v3 with it',
      `${id2}/3/download/${id2}`,
      `${pageRules?.region_atlas?.['1']?.atlas_id}/${v3?.seq}/${v3?.savedBecause}/${v3?.members?.find((m) => m.role === 'atlas')?.doc_id}`);
  } catch (e) {
    tc.reportCondition(`the maze lab-sets row ran without throwing: ${e.message}`, false);
  } finally {
    // the frame back to its boot src (its worker goes with the page), the map, the world, the database
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await closeRegionMap(tc, mapOpened);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: ROW_ID,
  name: 'Maze lab: two saved versions of one set, listed under one lineage, and each loads its own rooms and atlas',
  description: 'document library B4: the hosted maze lab, on the row\'s own database (asserted absent), saves v1 (the '
    + 'demo pack ringed, REPORT) and v2 (one wall of room 0 opened, room CLOSE) in one lineage; the app\'s Lab sets '
    + 'list shows both; Load v2 then Load v1: the rules and the maze player\'s room 0 are v1\'s, the atlas cache holds '
    + 'both stamped atlases (different ids, same regions), and the Region Map names v1\'s atlas with the same cells '
    + 'and extents as v2\'s. The frame is put back, the Region Map closed if opened, the database deleted.',
  testFunction: testMazeLabSetsTwoVersions,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * maze panel redesign S4 — THE DOOR FOR A LOADED WORLD'S CURRENT ROOM
 * ══════════════════════════════════════════════════════════════════════
 *
 * Load `procgen_maze` AP_1; the maze panel stands in its start room; its real button "Edit in Maze Lab ▸" (S5
 * maze-panel-edit-in-lab) hands that room to the hosted maze lab, which opens it in its SET arm; one wall is painted on
 * a free floor cell; the lab's real CLOSE → the panel's world (the SAME object) has that one tile changed, the player
 * stands where it stood, the Verifier re-ran, and the Maze Room panel is in front with its sentence. After it the player
 * goes to another room: the Verifier is empty there, and the sentence is still shown. ⛓ The frame runs on the row's OWN library database (asserted
 * absent, deleted at the end), so the lab writer's room-close save never reaches the reader's library.
 */
const DOOR_ROW_ID = 'maze-loaded-room-lab-door';
// ⛓ ⚖ the maintainer 2026-12-04 (A): the lab files the close, as at every lab door (a lone room: a won't-play draft, measured);
//   the row asserts it is, in the row's own database.
const DOOR_PRESET = './presets/procgen_maze/AP_1/AP_1_rules.json';

/** A floor cell no exit, entrance, item or obstacle of the world stands on (the panel's own world, its own Maps). */
function freeFloorOf(world) {
  const taken = new Set([`${world.entrance?.x},${world.entrance?.y}`]);
  for (const coll of [world.exits, world.items, world.obstacles]) {
    for (const v of (coll instanceof Map ? coll.values() : (coll ?? []))) taken.add(`${v.x},${v.y}`);
  }
  for (let i = 0; i < world.tiles.length; i++) {
    const x = i % world.width;
    const y = Math.floor(i / world.width);
    if (world.tiles[i] === 0 && !taken.has(`${x},${y}`)) return { x, y, at: i };
  }
  return null;
}

async function testMazeLoadedRoomLabDoor(tc) {
  const dbName = dbNameOf(DOOR_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  let editWasOpen = true;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  try {
    clearCaches();
    await startRowDb(tc, dbName);

    // ── the frame, fresh, on the row's database ──
    lab.iframe.src = `${bootSrc}&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetPalette') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    // ── the world, and the maze panel standing in its start room ──
    await ctx.loadRulesPath(DOOR_PRESET);
    await tc.stateManager.pingWorker?.('maze-loaded-room-lab-door-load', 5000);
    const target = Object.keys(rawRules()?.preset_sidecars?.['1'] ?? {})[0] ?? null;
    tc.reportCondition(`precondition: procgen_maze AP_1 is loaded, its first room ${target}`, !!target);
    if (!target) return tc.getOverallResult();
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
    window.eventDispatcher?.publish(DOOR_ROW_ID, 'user:regionMove',
      { sourceRegion: gs.getCurrentRegion?.() ?? null, targetRegion: target, exitName: null }, { initialTarget: 'bottom' });
    const panel = await tc.pollForValue(() => {
      const p = mazePanelInstance();
      return p?.currentRegionId === target && p.world?.tiles?.length > 0 && p.state
        && p.loadedRoomForLab?.()?.rules?.preset_sidecars ? p : null;
    }, 'the maze panel stands in a room of procgen_maze AP_1', WAIT, 100);
    tc.reportCondition('the maze panel stands in a room of procgen_maze AP_1, with its rules', !!panel);
    if (!panel) return tc.getOverallResult();
    const region = panel.currentRegionId;
    const world = panel.world;
    const cell = freeFloorOf(world);
    tc.reportCondition(`precondition: room ${region} has a free floor cell`, !!cell);
    if (!cell) return tc.getOverallResult();
    const tilesBefore = Array.from(world.tiles);
    const playerBefore = json(panel.state.player_pos);
    const verifierBefore = panel._verifierResult ?? null;

    // ── the button ──
    editWasOpen = panel.expandedSections.has('edit');
    panel.expandedSections.add('edit');
    panel.render();
    const inPanel = (sel) => panel.rootElement.querySelector(sel);
    const says = () => inPanel('.maze-room-lab-text')?.textContent ?? null;
    const shown = (el) => !!el && el.getClientRects().length > 0;
    inPanel('.maze-room-edit-in-lab').click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true,
      'the lab holds the room and has it OPEN', WAIT, 100);
    tc.reportCondition(`the lab opened ${region} in its SET arm (room 0 of the door's one-room library)`, !!opened);
    tc.assertEqual('the panel says where the room is open', openInLabText(region), says());
    if (!opened) return tc.getOverallResult();
    tc.reportCondition('the lab is in front', !!await tc.pollForCondition(() => shown(lab.iframe), 'the lab is in front', WAIT, 50));

    // ⛓ The door's `navigate ?source=set&room=0` keeps the row's `?libraryDb=` (lab-maze-small-fixes), and the writer
    //   fixes its database at its FIRST save (this close), so the close lands in the row's database (asserted below).
    tc.assertEqual('the lab\'s address still names the row\'s database after the door\'s navigate', dbName,
      new URL(win().location.href).searchParams.get('libraryDb'));

    // ── one wall, on that cell ──
    doc().querySelector('#labSetPalette button[data-type="wall"]')?.click();
    const canvas = doc().getElementById('canvas');
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true,
      clientX: r.left + ((cell.x + 0.5) * r.width) / world.width,
      clientY: r.top + ((cell.y + 0.5) * r.height) / world.height,
    }));
    const edited = await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the room took ONE edit', WAIT, 50);
    tc.reportCondition(`one wall painted at (${cell.x}, ${cell.y}) in the lab`, !!edited);
    if (!edited) return tc.getOverallResult();
    doc().getElementById('editRoomClose').click();

    // ── the panel's room is the edited one ──
    await tc.pollForCondition(() => says() !== openInLabText(region), 'the panel answered the close', WAIT, 50);
    tc.assertEqual('the panel says that the room has the changes', changedText(region), says());
    tc.reportCondition('the Maze Room panel is in front again',
      !!await tc.pollForCondition(() => shown(panel.rootElement), 'the Maze Room panel is in front again', WAIT, 50));
    const changed = Array.from(world.tiles).map((t, i) => (t !== tilesBefore[i] ? i : -1)).filter((i) => i >= 0);
    tc.assertEqual('exactly the painted tile changed in the panel\'s room', json([cell.at]), json(changed));
    tc.assertEqual('…in the SAME world object the panel plays (and procgenPlayer holds)', true, panel.world === world);
    tc.assertEqual('the player stands where it stood', playerBefore, json(panel.state.player_pos));
    tc.reportCondition('the Verifier re-ran on the edited room',
      !!panel._verifierResult && panel._verifierResult !== verifierBefore && !panel._verifierResult.error);
    tc.reportCondition('…and shows it', shown(inPanel('.maze-room-verifier-summary')));
    const next = [...world.exits.values()].map((e) => e.targetRegion).find((r2) => r2 && r2 !== region
      && rawRules()?.preset_sidecars?.['1']?.[r2]?.substrate === 'maze') ?? null;
    window.eventDispatcher?.publish(DOOR_ROW_ID, 'user:regionMove',
      { sourceRegion: region, targetRegion: next, exitName: null }, { initialTarget: 'bottom' });
    await tc.pollForCondition(() => panel.currentRegionId === next && panel.world !== world, 'the player is in another room', WAIT, 50);
    tc.assertEqual('in another room the Verifier is empty, and the sentence about the changes stays',
      json([next, 'Press Rerun to check this room.', changedText(region)]),
      json([panel.currentRegionId, inPanel('.maze-room-verifier .maze-room-hint')?.textContent ?? null, says()]));

    // ── ⚖ the maintainer 2026-12-04 (A), "Yes, like every lab door": the lab's writer FILES the close, as at every lab door.
    //    MEASURED: a lone room (a one-entry library, no links) derives no atlas, so the writer files it as a WON'T-PLAY
    //    DRAFT (savedBecause 'draft', why 'close'), exactly as it does for the APWorld door's maze room. ──
    const L = () => win()?.__labLibrary ?? null;
    const filed = await tc.pollForValue(() => {
      const lib = L();
      const v = lib?.saves?.find((x) => x.status === 'saved' && x.why === 'close');
      return v && lib.inFlight === 0 ? v : null;
    }, 'the lab filed the close', WAIT, 100);
    if (!filed) tc.log(`lab writer: ${json({ saves: L()?.saves ?? null, inFlight: L()?.inFlight ?? null })}`, 'error');
    tc.assertEqual('the lab filed the close under the panel\'s document, as a won\'t-play draft (a lone room compiles no rules)',
      `close/true/true/${region} (from the Maze Room panel)`,
      `${filed?.why}/${filed?.draft}/${/atlas does not derive/.test(filed?.wontPlay ?? '')}/${filed?.label}`);
    tc.assertEqual('the lab\'s writer used the ROW\'s database', dbName, L()?.dbName ?? null);
    if (filed) {
      const inDb = await withLibrary(dbName, async (lib) => {
        const got = await lib.getEntry(filed.entry_id);
        return got?.entry?.entry_id ?? null;
      });
      tc.assertEqual('…an IndexedDB record in the ROW\'s library database (no stored key, not the reader\'s library)',
        filed.entry_id, inDb);
    }
  } catch (e) {
    tc.reportCondition(`the maze loaded-room door row ran without throwing: ${e.message}`, false);
  } finally {
    if (!editWasOpen) mazePanelInstance()?.expandedSections.delete('edit');
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: DOOR_ROW_ID,
  name: 'Maze panel → "Edit in Maze Lab ▸": the loaded world\'s current room opens in the lab, and one edit comes back',
  description: 'maze panel redesign S4, S5: procgen_maze AP_1 loaded, the maze panel in its start room; its real button hands '
    + 'that room to the hosted maze lab (on the row\'s own database), one wall is painted and the room CLOSEd; the '
    + 'panel\'s world (the same object) has exactly that tile changed, the player unmoved, the Verifier re-run, '
    + 'the panel in front with its sentence, and the lab filed the close (a lone room: a won\'t-play draft) in the row\'s database. The frame is put back, the world '
    + 'reloaded, the database deleted.',
  testFunction: testMazeLoadedRoomLabDoor,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * lab-maze-refused-rooms-fix — A ROOM S4 REFUSED, THROUGH THE SAME DOOR
 * ══════════════════════════════════════════════════════════════════════
 *
 * Load `seedling_playthrough_maze` AP_1 and stand the maze panel in `level_53__r2c2`: a Dark Shield gate the lab's
 * block-world search cannot count (`Has('Progressive Shield', count: 2)`) AND a fire rock whose `struck_from` names an
 * action S4's capture dropped — both causes the slice fixed in the round trip. The room is Seedling-derived: every exit
 * is INTERIOR (side null). S4's door answered ok and the lab never held it (a SILENT refusal); fix-13 refused it BY NAME.
 * F1 lab-maze-interior-exits (⚖ the maintainer R3; ⚖ design-13 STOP B): a region library declares interior exits, so the lab
 * LOADS it and opens it VIEW-ONLY (F2: its sentence names its Seedling level and the copy) — it says so, lists every exit (interior), refuses a painted wall by name with
 * no op taken, and the close comes back unchanged; the panel's room, obstacles, actions and player are untouched and its
 * Verifier still refuses the count with the engine's sentence (parity). The frame runs on the row's OWN library database
 * (asserted absent, deleted at the end). The row's id is kept (a rename is an enrolment).
 */
const REFUSED_ROW_ID = 'maze-loaded-room-lab-door-counted-room';
const REFUSED_PRESET = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const REFUSED_ROOM = 'level_53__r2c2';

async function testMazeLoadedRoomLabDoorCountedRoom(tc) {
  let pageDb = null;
  const dbName = dbNameOf(REFUSED_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  try {
    clearCaches();
    await startRowDb(tc, dbName);

    // ── the frame, fresh, on the row's database ──
    lab.iframe.src = `${bootSrc}&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetPalette') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    // ── the world, and the maze panel standing in the counted room ──
    await ctx.loadRulesPath(REFUSED_PRESET);
    await tc.stateManager.pingWorker?.('maze-loaded-room-lab-door-counted-room-load', 5000);
    const committed = rawRules()?.preset_sidecars?.['1']?.[REFUSED_ROOM]?.playable_payload ?? null;
    tc.reportCondition(`precondition: seedling_playthrough_maze AP_1 is loaded, with ${REFUSED_ROOM}'s payload`, !!committed);
    if (!committed) return tc.getOverallResult();
    const { getGameStateSingleton } = await import('../../gameState/singleton.js');
    const gs = getGameStateSingleton();
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'tests');
    window.eventDispatcher?.publish(REFUSED_ROW_ID, 'user:regionMove',
      { sourceRegion: gs.getCurrentRegion?.() ?? null, targetRegion: REFUSED_ROOM, exitName: null }, { initialTarget: 'bottom' });
    const panel = await tc.pollForValue(() => {
      const p = mazePanelInstance();
      return p?.currentRegionId === REFUSED_ROOM && p.world?.tiles?.length > 0 && p.state
        && p.loadedRoomForLab?.()?.rules?.preset_sidecars ? p : null;
    }, `the maze panel stands in ${REFUSED_ROOM}`, WAIT, 100);
    tc.reportCondition(`the maze panel stands in ${REFUSED_ROOM}, with its rules`, !!panel);
    if (!panel) return tc.getOverallResult();
    const world = panel.world;
    const tilesBefore = json(Array.from(world.tiles));
    const libBefore = json(world.obstacleLib);
    const actionsBefore = json(world.actionLib);
    const playerBefore = json(panel.state.player_pos);
    // ⛓ parity: the panel's own Verifier cannot count the gate either — the engine's sentence, today and after
    panel._runVerifier?.(); // ⛓ re-run on THIS room (the result on the panel may be a previous room's)
    tc.reportCondition('precondition: the panel\'s Verifier refuses the counted gate with the engine\'s sentence',
      /needs 2× 'Progressive Shield'/.test(panel._verifierResult?.error ?? ''));

    // ── the door: F1 lab-maze-interior-exits (⚖ the maintainer R3; ⚖ design-13 STOP B) — a region library declares interior
    //    exits, so the hosted lab LOADS the Seedling room's document and opens it VIEW-ONLY. (fix-13: the
    //    door refused it by name, `exit_sides … no boundary side`; S4: ok, then the lab silently never held it.) ──
    const results = [];
    const res = openLoadedRoomInLab(panel, { onDone: (r) => results.push(r) });
    tc.reportCondition(`the door OPENS ${REFUSED_ROOM} (${res.why ?? 'ok'})`, res.ok === true && res.regionId === REFUSED_ROOM);
    if (!res.ok) return tc.getOverallResult();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true,
      'the lab holds the room and has it OPEN', WAIT, 100);
    tc.reportCondition(`the lab opened ${REFUSED_ROOM} in its SET arm (room 0 of the door's one-room library)`, !!opened);
    if (!opened) return tc.getOverallResult();
    const status = () => doc()?.getElementById('status')?.textContent ?? '';
    // ⛓ F2 (⚖ the maintainer Q1, § 5.4 #4): the sentence names the Seedling level and the copy, no longer "until F2"
    const VIEW_ONLY = /is derived from Seedling level 53: the lab opens it VIEW-ONLY \(edit the level in the Seedling editor, or press 'Make an editable copy'\)\. Nothing was changed\./;
    tc.reportCondition('the lab SAYS the room is open view-only, naming its Seedling level and the copy',
      /^OPENED room 0 \("level_53__r2c2"\) VIEW-ONLY — /.test(status()) && VIEW_ONLY.test(status()));
    // ⛓ the exit list names every exit INTERIOR — no side shown or inferred (⚖ design-13 b3)
    const options = [...(doc()?.getElementById('editSetExitList')?.options ?? [])].map((o) => o.textContent);
    tc.assertEqual('the exit list holds every exit of the room', committed.exits.length, options.length);
    tc.reportCondition(`every exit is labelled (interior): ${json(options.slice(0, 3))}`,
      options.length > 0 && options.every((t) => / \(interior\) → /.test(t)));

    // ── a wall painted on the canvas is REFUSED by name, and the room takes no edit ──
    const cell = (() => {
      const taken = new Set([...committed.exits, committed.entrance, ...(committed.items ?? []), ...(committed.blocks ?? []),
        ...(committed.buttons ?? []), ...(committed.traps ?? []), ...(committed.obstacles ?? [])].map((c) => `${c.x},${c.y}`));
      const at = committed.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % committed.width},${Math.floor(i / committed.width)}`));
      return { x: at % committed.width, y: Math.floor(at / committed.width) };
    })();
    doc().querySelector('#labSetPalette button[data-type="wall"]')?.click();
    const canvas = doc().getElementById('canvas');
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true,
      clientX: r.left + ((cell.x + 0.5) * r.width) / committed.width,
      clientY: r.top + ((cell.y + 0.5) * r.height) / committed.height,
    }));
    const said = await tc.pollForCondition(() => /^⛔ /.test(status()) || S()?.openRoomOps > 0,
      'the paint answered', WAIT, 50);
    tc.reportCondition(`the painted wall is REFUSED by name (${status().slice(0, 120)})`,
      !!said && S()?.openRoomOps === 0 && VIEW_ONLY.test(status()));

    // ── CLOSE: an unedited close is a no-op — the panel's room is untouched ──
    doc().getElementById('editRoomClose').click();
    const back = await tc.pollForValue(() => (results.length ? results[0] : null), 'the door answered the close', WAIT, 50);
    tc.assertEqual('the close came back UNCHANGED', `true/false/${REFUSED_ROOM}`, `${back?.ok}/${back?.changed}/${back?.regionId}`);
    const L = () => win()?.__labLibrary ?? null;
    // ⛓ ⚖ design-13 b1 / ⚖ the maintainer 920710cc: the writer never files a PLAYABLE version of a view-only room — the close
    //   is filed as a WON'T-PLAY draft, as at every lab door whose set does not export (MEASURED: one save, draft)
    const filed = await tc.pollForValue(() => {
      const lib = L();
      const v = lib?.saves?.find((x) => x.status === 'saved' && x.why === 'close');
      return v && lib.inFlight === 0 ? v : null;
    }, 'the lab filed the close', WAIT, 100);
    tc.log(`lab writer after the view-only close: ${json({ saves: (L()?.saves ?? []).map((x) => ({ status: x.status, why: x.why, draft: x.draft ?? null, wontPlay: x.wontPlay ?? null })) })}`);
    tc.reportCondition('the lab\'s writer filed the close as a WON\'T-PLAY draft, never a playable version',
      !!filed && filed.draft === true && (L()?.saves ?? []).every((x) => x.status !== 'saved' || x.draft === true));
    tc.assertEqual('the panel\'s room tiles are byte-for-byte what they were', tilesBefore, json(Array.from(world.tiles)));
    tc.assertEqual('…its obstacles (the counted Shield gate) are unchanged', libBefore, json(world.obstacleLib));
    tc.assertEqual('…its item actions (the rock\'s strike) are unchanged', actionsBefore, json(world.actionLib));
    tc.assertEqual('…in the SAME world object the panel plays', true, panel.world === world);
    tc.assertEqual('the player stands where it stood', playerBefore, json(panel.state.player_pos));
    tc.assertEqual('the committed payload in the loaded rules is untouched', json(committed),
      json(rawRules()?.preset_sidecars?.['1']?.[REFUSED_ROOM]?.playable_payload ?? null));
  } catch (e) {
    tc.reportCondition(`the counted-room door row ran without throwing: ${e.message}`, false);
  } finally {
    // ⛓ read the writer's database before the frame goes back: the door's navigate keeps the row's
    try { pageDb = win()?.__labLibrary?.dbName ?? null; } catch { /* the frame may be gone */ }
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    tc.assertEqual('the page filed in the row\'s own database', dbName, pageDb);
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: REFUSED_ROW_ID,
  name: 'Maze panel → Maze Lab door: a Seedling room with interior exits opens view-only, and an edit is refused by name',
  description: 'F1 lab-maze-interior-exits: seedling_playthrough_maze AP_1 loaded, the maze panel in level_53__r2c2 (a counted '
    + 'Progressive Shield gate, a fire rock\'s struck_from, every exit interior — side null). The door OPENS it in the hosted lab '
    + 'VIEW-ONLY (fix-13 refused it by name; S4 failed silently): the lab says so, every exit is listed (interior), a '
    + 'painted wall is refused by name with no op taken, and the close comes back unchanged; the panel\'s room, obstacles, '
    + 'actions and player are unchanged and its Verifier still refuses the count with the engine\'s sentence. The frame is '
    + 'put back, the world reloaded, the database deleted.',
  testFunction: testMazeLoadedRoomLabDoorCountedRoom,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * F2 lab-maze-derived-view-copy — APWorld editor → Edit ▸ → THE BANNER → "MAKE AN EDITABLE COPY" → A NEW LAB SET
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⚖ the maintainer Q1 ("Refuse, point to preset"), Q2 ("New Lab set, say where"), Q4 ("Proposed wording"), 2026-12-07; ⚖ js-35
 * (a)–(f): the APWorld editor holds seedling_playthrough_maze AP_1; its Edit ▸ on `level_4` (traps, buttons, blocks,
 * sinks, shared_world) opens the room in the HOSTED maze lab — reloaded on the row's OWN library database (asserted
 * absent) — VIEW-ONLY, with the room's ORIGINAL sent beside the document. The lab draws the banner (exact text), the
 * Seedling link (the map the document declares) and "Make an editable copy". Two presses file TWO new Lab sets (two
 * lineages, each a won't-play draft named "level_4 (editable copy)") and say where, by exact text; the held document is
 * not touched (the room stays open, no op), the unedited close comes back "No change", and the committed payload is
 * byte-equal. The filed set holds the copy alone — no original, no instance identity. The frame is put back, the world
 * reloaded, the database deleted. Registered right after the counted-room row (the lab door-set rows stay first;
 * `solverRouteTilesTests` stays LAST).
 */
const COPY_ROW_ID = 'maze-lab-derived-room-editable-copy';
const COPY_PRESET = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const COPY_ROOM = 'level_4';
const HUB_SELECTOR = '.apworld-editor-panel';

async function testMazeLabDerivedRoomEditableCopy(tc) {
  const dbName = dbNameOf(COPY_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  let copyDb = null;
  try {
    clearCaches();
    await startRowDb(tc, dbName);
    lab.iframe.src = `${bootSrc}&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labDerivedBanner') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    // ── the APWorld editor holds the document ──
    await ctx.loadRulesPath(COPY_PRESET);
    await tc.stateManager.pingWorker?.('maze-lab-derived-room-editable-copy-load', 5000);
    const committed = json(rawRules()?.preset_sidecars?.['1']?.[COPY_ROOM]?.playable_payload ?? null);
    tc.reportCondition(`precondition: seedling_playthrough_maze AP_1 is loaded, with ${COPY_ROOM}'s payload`, committed !== 'null');
    tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' }, 'tests');
    const hub = await tc.pollForValue(() => {
      const p = document.querySelector(HUB_SELECTOR)?.__panel;
      return p?.rulesDoc?.preset_sidecars?.['1']?.[COPY_ROOM] ? p : null;
    }, 'the APWorld editor holds the document', WAIT, 100);
    tc.reportCondition('the APWorld editor holds the document', !!hub);
    if (!hub) return tc.getOverallResult();
    const select = document.querySelector(`${HUB_SELECTOR} .apworld-player-select`);
    if (select && select.value !== '1') { select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); }
    hub._selectTab('regions');
    const opsBefore = hub.session.ops().length;
    const btn = await tc.pollForValue(() => document.querySelector(
      `${HUB_SELECTOR} .apworld-region-block[data-region-name="${COPY_ROOM}"] .apworld-edit-room`), `${COPY_ROOM}'s Edit ▸`, WAIT, 100);
    tc.reportCondition(`${COPY_ROOM}'s Edit ▸ is offered and enabled`, !!btn && !btn.disabled);
    if (!btn) return tc.getOverallResult();
    btn.click();

    // ── the lab opens it VIEW-ONLY, with the original beside it ──
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true
      && S()?.derivedBanner?.kind === 'derived', 'the lab holds the room, open, with its banner', WAIT, 100);
    tc.reportCondition(`the hosted lab opened ${COPY_ROOM} (room 0 of the hub's one-room library)`, !!opened);
    if (!opened) return tc.getOverallResult();
    tc.assertEqual('the host sent the room\'s ORIGINAL beside the document (its id only is read out)', COPY_ROOM,
      S()?.heldOriginal?.region_id ?? null);
    tc.assertEqual('the status line: the ruled view-only sentence (§ 5.4 #4)',
      'OPENED room 0 ("level_4") VIEW-ONLY — room 0 ("level_4") is derived from Seedling level 4: the lab opens it VIEW-ONLY '
        + '(edit the level in the Seedling editor, or press \'Make an editable copy\'). Nothing was changed.', status());
    const d = doc();
    tc.reportCondition('the banner is shown', d.getElementById('labDerivedBanner')?.hidden === false);
    tc.assertEqual('the banner text (Q4, exact)', 'Seedling level 4 (room \'level_4\'): derived from the Seedling game, '
      + 'VIEW-ONLY. Change it in the Seedling editor, or make an editable maze copy.', d.getElementById('labDerivedText')?.textContent);
    const a = d.getElementById('labDerivedLink');
    tc.assertEqual('the Seedling link\'s label (Q4)', 'open level 4 in the Seedling editor ↗', a?.textContent);
    tc.reportCondition(`the link opens level 4 in the Seedling editor (${a?.href})`,
      /\/modules\/seedlingDemo\/watch\.html\?source=edit&level=4$/.test(a?.href ?? '') && a?.hidden === false);
    tc.reportCondition('"Make an editable copy" is offered', d.getElementById('labDerivedCopy')?.hidden === false);
    tc.reportCondition('the room\'s features are drawn (the readout of the drawn cells)',
      !!S()?.openRoomFeatures?.drawn && Object.keys(S().openRoomFeatures.cells ?? {}).length > 0);

    // ── two presses: two NEW Lab sets, the lab says where, the held document untouched ──
    const press = async (n) => {
      const was = S()?.copy ?? null;
      d.getElementById('labDerivedCopy').click();
      return tc.pollForValue(() => (S()?.copy && S().copy !== was && json(S().copy) !== json(was) ? S().copy : null),
        `press ${n} answered`, WAIT, 100);
    };
    const one = await press(1);
    tc.reportCondition(`press 1 filed a copy, hosted, not opened here (${json(one)})`,
      one?.ok === true && one.hosted === true && one.opened === false && one.draft === true && one.name === 'level_4 (editable copy)');
    tc.assertEqual('the lab says where the copy went (Q2, exact)',
      'Filed an editable copy in Lab sets as \'level_4 (editable copy)\': open it from Recent sets.', status());
    tc.reportCondition('…and the held room is untouched: still open, no op, still the derived banner',
      S()?.openRoom === 0 && S()?.openRoomOps === 0 && S()?.derivedBanner?.kind === 'derived');
    const two = await press(2);
    tc.reportCondition('press 2 filed a SECOND copy, in its own lineage', two?.ok === true && !!two.lineageId
      && two.lineageId !== one?.lineageId);
    // ⛓ lab-maze-export-worker (lab-18 option (a)): the copy is saved in a library worker of its own, never on the
    //   page's thread (a version save derives the export, which has no time limit now) — and never silently in-process
    tc.assertEqual('the copies were filed through a library worker', 'worker', S()?.copyVia ?? null);

    // ── the unedited close is "No change"; nothing in the document or the preset moved ──
    d.getElementById('editRoomClose').click();
    const answered = await tc.pollForCondition(() => /^(No change|Save refused)/.test(String(hub._opMessage ?? '')),
      'the hub answered the close', WAIT, 100);
    tc.reportCondition(`the unedited close is NO CHANGE (${String(hub._opMessage ?? '').slice(0, 100)})`,
      answered && String(hub._opMessage).startsWith('No change'));
    tc.assertEqual('…the hub took no op', String(opsBefore), String(hub.session.ops().length));
    tc.assertEqual('the committed payload in the loaded rules is byte-equal', committed,
      json(rawRules()?.preset_sidecars?.['1']?.[COPY_ROOM]?.playable_payload ?? null));

    // ── the row's database: the two copies, each its own lineage, each the copy alone ──
    // ⛓ the copies went to the PAGE's own database — the one its writer and Recent sets use (`libraryDbName`, fixed at
    //   its first use), which is the row's: the door's navigate keeps `?libraryDb=`. Read where the page says it filed,
    //   and check that the page's writer (it filed the close) uses the same one.
    copyDb = one?.dbName ?? null;
    tc.reportCondition(`both presses filed in ONE database, the page writer's (${copyDb})`, !!copyDb && two?.dbName === copyDb
      && (await tc.pollForValue(() => win()?.__labLibrary?.dbName ?? null, 'the page writer filed the close', WAIT, 100)) === copyDb);
    const filed = await withLibrary(copyDb ?? dbName, async (lib) => {
      const out = [];
      for (const c of [one, two]) {
        const got = await lib.getEntry(c.entryId);
        const e = got?.entry ?? null;
        const bodies = [];
        for (const m of e?.members ?? []) {
          const r = await lib.get({ idKey: m.id_key ?? m.idKey ?? null, docId: m.doc_id, contentHash: m.content_hash });
          bodies.push(json(r?.doc ?? null));
        }
        out.push({ lineage: e?.lineage_id ?? null, draft: e?.draft ?? null, label: e?.label ?? null, bodies });
      }
      return out;
    });
    tc.log(`filed: ${json(filed.map((f) => ({ lineage: f.lineage, draft: f.draft, label: f.label, members: f.bodies.length })))}`);
    tc.reportCondition('both copies are in that database, in the lineages the presses named, as drafts',
      filed[0]?.lineage === one?.lineageId && filed[1]?.lineage === two?.lineageId && filed.every((f) => f.draft === true));
    tc.reportCondition('the filed sets hold the copy, never the original (no "original", no instance identity)',
      filed.every((f) => f.bodies.length > 0 && f.bodies.some((b) => b.includes('level_4 (editable copy)'))
        && f.bodies.every((b) => !b.includes('"original"') && !b.includes('"targetRegion":"') && !b.includes('"playable_payload"'))));
  } catch (e) {
    tc.reportCondition(`the editable-copy row ran without throwing: ${e.message}`, false);
  } finally {
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    tc.assertEqual('the copies were filed in the row\'s own database', dbName, copyDb);
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: COPY_ROW_ID,
  name: 'APWorld editor → Maze Lab: a Seedling-derived room shows its banner, and "Make an editable copy" files a new Lab set',
  description: 'F2 lab-maze-derived-view-copy: seedling_playthrough_maze AP_1 in the APWorld editor; Edit ▸ on level_4 opens it '
    + 'VIEW-ONLY in the hosted lab with its original beside the document. The banner, the Seedling link and the press are '
    + 'shown; two presses file two new Lab sets (own lineages, won\'t-play drafts) and say where; the held document is '
    + 'untouched, the unedited close is No change and the committed payload is byte-equal; the filed sets hold the copy '
    + 'alone. The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabDerivedRoomEditableCopy,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * lab-maze-export-refuse-gates — A SET HOLDING A GATED ROOM IS REFUSED BY NAME, AND SAVES AS A WON'T-PLAY DRAFT
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⚖ the maintainer 5c184d5c ("Refuse now"), 5be4aa6b ("Won't-play draft"), a96041c3 ("Name room + feature"). The hosted maze
 * lab, reloaded on the row's OWN library database (asserted absent): the demo pack with ONE key door added to room 2
 * (a real lock the wall/open map cannot express), ringed, REPORT. MEASURED at base: the REPORT allowed rules.json, every
 * door FREE, and REPORT saved a version carrying those rules. Now the compile row names the room and the feature, the
 * rules.json door is disabled, and the REPORT's save is a won't-play DRAFT whose note is the same sentence. The frame
 * is put back, the world reloaded, the database deleted. Registered after the lab door-set rows and before
 * `solverRouteTilesTests` (LAST).
 */
const GATED_ROW_ID = 'maze-lab-set-gated-room-derived';
const GATED_ROOM = 2;

/**
 * lab-maze-export-derived-rules (step 2; ⚖ the maintainer 0a1abd90): the export CALLS the engine's own analysis. The row's
 * own document is the demo pack with room 2 given ONE feature on a free floor cell, ringed:
 *   1. a key door (C0: derives) — REPORT compiles, rules.json is enabled and the downloaded document carries the door's
 *      `key_red` gate, and the REPORT's save is a VERSION;
 *   2. the same cell as a never-silenced arrow trap in a path-mode room (C0: refuse) — REPORT refuses by name (kind,
 *      room, mode, verdict), rules.json is disabled, and the save is a won't-play draft with the same sentence.
 */
async function testMazeLabSetGatedRoomDerived(tc) {
  const dbName = dbNameOf(GATED_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  try {
    const { emptyMazeOverlay } = await rowModules();
    const { stampLibraryIdentity } = await import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js'));
    const pack = await (await fetch(appUrl('./region-libraries/demo-maze-pack.json'))).json();
    // ── room 2's free floor cell: no entrance, exit or item stands on it ──
    const p = pack.entries[GATED_ROOM].payload;
    const taken = new Set([[p.entrance.x, p.entrance.y], ...p.exits.map((e) => [e.x, e.y]), ...(p.items ?? []).map((i) => [i.x, i.y])]
      .map(([x, y]) => `${x},${y}`));
    const free = p.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % p.width},${Math.floor(i / p.width)}`));
    const cell = { x: free % p.width, y: Math.floor(free / p.width) };
    const roomId = pack.entries[GATED_ROOM].entry_id;
    tc.reportCondition(`precondition: room ${GATED_ROOM} ("${roomId}") has a free floor cell at (${cell.x}, ${cell.y})`, free >= 0);
    const { provenance: _drop, ...rest } = pack;
    const libraryWith = (id, name, extra) => stampLibraryIdentity({
      ...rest, library_id: id, name, provenance: { source: GATED_ROW_ID },
      entries: pack.entries.map((e, i) => (i === GATED_ROOM ? { ...e, payload: { ...e.payload, ...extra } } : e)),
    });
    const doored = libraryWith('derived-rules-row-door', 'Demo pack with one key door', { obstacles: [{ ...cell, id: 'door_red' }] });
    const trapped = libraryWith('derived-rules-row-trap', 'Demo pack with one arrow trap', {
      trapLib: { t0: { kind: 'arrow_trap', active: 'sw_T', fires: 'unless_active' } },
      traps: [{ ...cell, id: 't0', lane: [{ ...cell }] }],
    });

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetText') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    /** Load `library`, ring it, press REPORT; resolve to the compile row's text (or null) once the save landed. */
    const reportOn = async (library, label) => {
      const savedBefore = (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
      doc().getElementById('labSetText').value = json(library);
      doc().getElementById('labSetLoad').click();
      const held = await tc.pollForCondition(() => S()?.library_id === library.library_id && S()?.mounted === true,
        `the SET arm holds the ${label} library`, 30000, 100);
      tc.reportCondition(`the SET arm holds the ${label} library`, !!held);
      if (!held) return null;
      const overlay = { ...emptyMazeOverlay(), links: RING.map(([a, ea, b, eb]) => ({ from: [a, ea], to: [b, eb], one_way: false })) };
      doc().getElementById('labSetText').value = json(overlay);
      doc().getElementById('labSetLoad').click();
      const ringed = await tc.pollForCondition(() => S()?.links === RING.length && S()?.mounted === true,
        `the ${label} ring is drawn (four links)`, 30000, 100);
      tc.reportCondition(`the ${label} ring is drawn (four links)`, !!ringed);
      if (!ringed) return null;
      doc().getElementById('editSetReport').click();
      const saved = await tc.pollForValue(() => {
        const r = L();
        const list = (r?.saves ?? []).filter((x) => x.status === 'saved');
        return r?.inFlight === 0 && list.length > savedBefore ? list[list.length - 1] : null;
      }, `the ${label} REPORT's save landed`, WAIT, 100);
      const rows = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
      return { saved, rows };
    };

    // ── 1. the key door DERIVES: rules.json carries the gate, and the save is a VERSION ──
    const one = await reportOn(doored, 'key-door');
    if (!one) return tc.getOverallResult();
    tc.log(`key-door REPORT rows: ${one.rows.join(' | ')}`);
    tc.reportCondition('the key-door REPORT has no refused compile row', !one.rows.some((t) => t.includes('compileRegionAtlas REFUSED')));
    tc.assertEqual('the rules.json door is ENABLED', false, doc().getElementById('editDownloadRules')?.disabled ?? null);
    const presses = win().__editorSetRulesPresses ?? 0;
    doc().getElementById('editDownloadRules').click();
    const rules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
      'rules.json was written', WAIT, 100);
    const bytes = rules ? JSON.stringify(rules) : '';
    tc.reportCondition('the downloaded rules.json carries the door\'s gate (`key_red` in an access rule)', bytes.includes('"key_red"'));
    tc.assertEqual('the key-door REPORT saved a VERSION, not a draft', false, one.saved?.draft ?? null);

    // ── 2. a path-mode arrow trap still REFUSES by name: kind, room, mode, verdict ──
    const two = await reportOn(trapped, 'arrow-trap');
    if (!two) return tc.getOverallResult();
    const says = `the room "${roomId}" cannot be exported: it carries arrow_trap (1 — unpriced room: refuse`;
    const row = two.rows.find((t) => t.includes('compileRegionAtlas REFUSED')) ?? null;
    tc.log(`arrow-trap compile row: ${row}`);
    tc.reportCondition(`the REPORT refuses the compile BY NAME: ${says}`, !!row && row.includes(says));
    tc.assertEqual('the rules.json door is disabled', true, doc().getElementById('editDownloadRules')?.disabled ?? null);
    tc.assertEqual('the arrow-trap REPORT saved a DRAFT, not a version', true, two.saved?.draft ?? null);
    const note = two.saved ? await withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(two.saved.entry_id);
      return (got?.entry ?? got)?.wont_play?.why ?? null; // ⛓ the library stores it as `wont_play.why` (`labSetList.js`)
    }) : null;
    tc.log(`draft note: ${note}`);
    tc.reportCondition('the draft\'s won\'t-play note names the room, the kind, the mode and the verdict', !!note && note.includes(says));
  } catch (e) {
    tc.reportCondition(`the gated-room row ran without throwing: ${e.message}`, false);
  } finally {
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: GATED_ROW_ID,
  name: 'Maze lab: a set with a key-door room exports its gates; with a path-mode arrow trap it is refused by name',
  description: 'lab-maze-export-derived-rules: the hosted maze lab, on the row\'s own database (asserted absent), holds the '
    + 'demo pack with one key door added to room 2, ringed; REPORT compiles, rules.json is enabled and the downloaded '
    + 'document carries the door\'s key_red gate, and the save is a version. The same cell as a never-silenced arrow trap: '
    + 'REPORT names the room, the kind, the mode and the verdict in its compile row, rules.json is disabled, and the save '
    + 'is a won\'t-play draft whose note is the same sentence. The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabSetGatedRoomDerived,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * maze-lab-set-exit-pocket-opens — A POCKETED LIBRARY OPENS IN THE LAB, WON'T PLAY, AND CARVED SAVES A VERSION
 * ══════════════════════════════════════════════════════════════════════
 *
 * tile-d3-exit-pocket (⚖ the maintainer 2026-12-07 "Repair pack + validator", "Won't-play draft"; ⚖ design-13 ruling (C)). The
 * hosted maze lab, on the row's OWN library database (asserted absent). A saved copy of the demo pack from BEFORE its
 * repair (demo-maze-pack-3dd25239, rebuilt here: every carve walled back, its identity re-stamped back to the old id)
 * is PASTED: the lab LOADS it (not "NOT LOADED") and its note names the 4 exit pockets and says it won't play; ringed,
 * REPORT's save is a won't-play DRAFT whose note names the pocket, and the Lab sets list refuses to PLAY it
 * (`loadBlockOf`, the same sentence). The repaired pack, pasted and ringed: REPORT saves a
 * VERSION. The frame is put back, the world reloaded, the database deleted.
 */
const POCKET_ROW_ID = 'maze-lab-set-exit-pocket-opens';
const POCKET_CARVES = { mz_cross: [[1, 5], [1, 6], [1, 7]], mz_hub: [[2, 9]], mz_spur: [[1, 2], [1, 3]] };
const POCKET_OLD_LSP = { mz_cross: 21, mz_hub: 23, mz_spur: 33 };

async function testMazeLabSetExitPocketOpens(tc) {
  const dbName = dbNameOf(POCKET_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  try {
    const { emptyMazeOverlay, loadBlockOf } = await rowModules();
    const { stampLibraryIdentity } = await import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js'));
    const repaired = await (await fetch(appUrl('./region-libraries/demo-maze-pack.json'))).json();
    const old = JSON.parse(JSON.stringify(repaired));
    for (const [room, cells] of Object.entries(POCKET_CARVES)) {
      const e = old.entries.find((x) => x.entry_id === room);
      for (const [x, y] of cells) e.payload.tiles[y * e.payload.width + x] = 1;
      e.payload.longestShortestPath = POCKET_OLD_LSP[room];
    }
    stampLibraryIdentity(old);
    tc.assertEqual('precondition: the rebuilt pre-repair pack IS demo-maze-pack-3dd25239', 'demo-maze-pack-3dd25239', old.library_id);

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetText') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    /** Paste `library`, read the LOAD note, ring it, press REPORT; resolve to `{note, saved}` once the save landed. */
    const pasteRingReport = async (library, label) => {
      const savedBefore = (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
      doc().getElementById('labSetText').value = json(library);
      doc().getElementById('labSetLoad').click();
      const held = await tc.pollForCondition(() => S()?.library_id === library.library_id && S()?.mounted === true,
        `the SET arm holds the ${label} library`, 30000, 100);
      const note = doc()?.getElementById('labSetLoadNote')?.textContent ?? '';
      tc.log(`${label} LOAD note: ${note}`);
      tc.reportCondition(`the SET arm holds the ${label} library (not refused)`, !!held);
      if (!held) return null;
      const overlay = { ...emptyMazeOverlay(), links: RING.map(([a, ea, b, eb]) => ({ from: [a, ea], to: [b, eb], one_way: false })) };
      doc().getElementById('labSetText').value = json(overlay);
      doc().getElementById('labSetLoad').click();
      const ringed = await tc.pollForCondition(() => S()?.links === RING.length && S()?.mounted === true,
        `the ${label} ring is drawn (four links)`, 30000, 100);
      tc.reportCondition(`the ${label} ring is drawn (four links)`, !!ringed);
      if (!ringed) return null;
      doc().getElementById('editSetReport').click();
      const saved = await tc.pollForValue(() => {
        const r = L();
        const list = (r?.saves ?? []).filter((x) => x.status === 'saved');
        return r?.inFlight === 0 && list.length > savedBefore ? list[list.length - 1] : null;
      }, `the ${label} REPORT's save landed`, WAIT, 100);
      return { note, saved };
    };

    // ── 1. the pre-repair pack OPENS, its note names the 4 pockets, and its save is a won't-play DRAFT ──
    const one = await pasteRingReport(old, 'pre-repair');
    if (!one) return tc.getOverallResult();
    tc.reportCondition('the LOAD note is not "NOT LOADED"/"REFUSED"', !/NOT LOADED|REFUSED/.test(one.note));
    tc.reportCondition('the LOAD note says it won\'t play and names 4 exit pockets',
      one.note.includes('⚠ WON\'T PLAY until carved — 4 exit pocket(s): '));
    tc.reportCondition('the LOAD note names mz_cross\'s slot pocket (target and exit)',
      one.note.includes('exit pocket: location slot "slot_0" at (0,5) is reachable from the entrance only across exit "exit_3"'));
    tc.assertEqual('the pre-repair REPORT saved a DRAFT, not a version', true, one.saved?.draft ?? null);
    const draftEntry = one.saved ? await withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(one.saved.entry_id);
      return got?.entry ?? got ?? null;
    }) : null;
    const why = draftEntry?.wont_play?.why ?? null;
    tc.log(`draft note: ${why}`);
    // ⛓ PLAY is refused: the Lab sets list's own load gate (`labSetList.loadBlockOf`) blocks it by the same sentence
    const block = draftEntry ? loadBlockOf(draftEntry) : null;
    tc.log(`Lab sets load block: ${JSON.stringify(block)?.slice(0, 200)}`);
    tc.reportCondition('PLAY is refused: the Lab sets list blocks the draft as won\'t-play, naming the pocket',
      block?.code === 'wont-play' && !!why && block.why === `won't play: ${why}`);
    tc.reportCondition('the draft\'s won\'t-play note names the room, the target and the exit',
      !!why && why.startsWith('the room "Crossroads" has 2 exit pocket(s): exit pocket: exit "exit_0" at (2,0)'));

    // ── 2. the repaired pack: no pocket in the note, and REPORT saves a VERSION ──
    const two = await pasteRingReport(repaired, 'repaired');
    if (!two) return tc.getOverallResult();
    tc.reportCondition('the repaired LOAD note names no exit pocket', !two.note.includes('exit pocket'));
    tc.assertEqual('the repaired REPORT saved a VERSION, not a draft', false, two.saved?.draft ?? null);
  } catch (e) {
    tc.reportCondition(`the exit-pocket row ran without throwing: ${e.message}`, false);
  } finally {
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: POCKET_ROW_ID,
  name: 'Maze lab: a pocketed library (the pre-repair demo pack) opens, names its exit pockets, saves a won\'t-play draft; repaired, a version',
  description: 'tile-d3-exit-pocket (⚖ design-13 ruling (C)): the hosted maze lab, on the row\'s own database (asserted absent). '
    + 'The demo pack as it was before its repair (demo-maze-pack-3dd25239, rebuilt and re-stamped) is pasted: the lab LOADS it, '
    + 'its note names the 4 exit pockets and says it won\'t play; ringed, REPORT saves a won\'t-play draft naming room, target '
    + 'and exit. The repaired pack, pasted and ringed: no pocket in the note, and REPORT saves a version. The frame is put back, '
    + 'the world reloaded, the database deleted.',
  testFunction: testMazeLabSetExitPocketOpens,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * F3 lab-maze-exits-entry-gates — AN AUTHORED INTERIOR EXIT AND ENTRY GATE, THROUGH THE LAB'S OWN TOOLS
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⚖ the maintainer dabab599 (Q3 the export clause, Q4 the sentences and labels), de1838e2 (Q6 the success lines), 4fd6bb0a (Q5).
 * The hosted maze lab, on the row's OWN library database (asserted absent).
 *  1. The demo pack, ringed. Room 0 opened; the Exit (interior) tool places an exit on a free floor cell (the status
 *     line says "Placed interior exit exit_4 at (x,y)."; the outline is drawn), and the Entry gate tool sets a one-way
 *     gate. CLOSE folds it as one replace-room: the entry is `maze_native`, `interior_exits` 1, the exit side-null. The
 *     new exit is linked to room 2's exit_0 (the set's CONNECT gesture): five links. REPORT
 *     refuses the compile by name with Q3's clause, and the save is a won't-play DRAFT; the saved library, read back,
 *     holds the marked room, the side-null exit and the gate.
 *  2. The demo pack again, ringed: room 3's north exit is gated `door_red` on every floor approach with the Entry gate
 *     tool, CLOSE, REPORT: no refused row, a VERSION, and rules.json's regions equal those of the same gate written in
 *     the payload and pasted (the authored gate exports as the file's).
 * The frame is put back, the world reloaded, the page's and the row's databases deleted.
 */
const AUTHORED_ROW_ID = 'maze-lab-authored-exit-and-gate';
const SIZE11 = Object.freeze({ width: 11, height: 11 });

async function testMazeLabAuthoredExitAndGate(tc) {
  const dbName = dbNameOf(AUTHORED_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  let pageDb = null;
  try {
    const { emptyMazeOverlay, memberReadsOf } = await rowModules();
    const { stampLibraryIdentity } = await import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js'));
    const pack = await (await fetch(appUrl('./region-libraries/demo-maze-pack.json'))).json();

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetText') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    const paste = async (value, until, label) => {
      // ⛓ the LOAD note is cleared first and must refill: a re-paste of the SAME pack says the same sentence, and a
      //   condition that held before the press would pass while the new session is still being built
      const note = () => doc()?.getElementById('labSetLoadNote')?.textContent ?? '';
      doc().getElementById('labSetLoadNote').textContent = '';
      doc().getElementById('labSetText').value = json(value);
      doc().getElementById('labSetLoad').click();
      const ok = await tc.pollForCondition(() => note() !== '' && until(), label, 30000, 100);
      if (!ok) {
        tc.log(`${label}: load note "${doc()?.getElementById('labSetLoadNote')?.textContent ?? ''}" · set note `
          + `"${doc()?.getElementById('editSetNote')?.textContent ?? ''}" · status "${status()}" · links ${S()?.links}`, 'warn');
      }
      tc.reportCondition(label, !!ok);
      return !!ok;
    };
    const ringOf = (extra = []) => ({
      ...emptyMazeOverlay(),
      links: [...RING.map(([a, ea, b, eb]) => ({ from: [a, ea], to: [b, eb], one_way: false })), ...extra],
    });
    /**
     * Click a cell; returns how many times the page read the canvas's rect during the click: ONE per live click
     * listener that turns a press into a cell (`cellAt`): the page's `selectTile` publisher and the open room's tool.
     */
    const clickCell = (x, y) => {
      const canvas = doc().getElementById('canvas');
      const r = canvas.getBoundingClientRect();
      let reads = 0;
      const own = canvas.getBoundingClientRect;
      canvas.getBoundingClientRect = function () { reads += 1; return own.call(this); };
      try {
        canvas.dispatchEvent(new (win().MouseEvent)('click', {
          bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / SIZE11.width, clientY: r.top + ((y + 0.5) * r.height) / SIZE11.height,
        }));
      } finally {
        delete canvas.getBoundingClientRect;
      }
      return reads;
    };
    const openRoom = async (i) => {
      doc().getElementById(`editSetRowOpen_${i}`).click();
      const ok = await tc.pollForCondition(() => S()?.openRoom === i, `room ${i} opens`, WAIT, 100);
      tc.reportCondition(`room ${i} opens in the SET arm`, !!ok);
      return !!ok;
    };
    const arm = (kind) => doc().querySelector(`#labSetFeatureTools button[data-feature="${kind}"]`)?.click();
    const pickSelect = (feature, text) => {
      const sel = doc().querySelector(`#labSetFeatureTools select[data-feature="${feature}"]`);
      const opt = [...(sel?.options ?? [])].find((o) => o.textContent === text);
      if (!sel || !opt) return false;
      sel.value = opt.value;
      sel.dispatchEvent(new (win().Event)('change', { bubbles: true }));
      return true;
    };
    const savedAfter = async (n0, label) => tc.pollForValue(() => {
      const r = L();
      const list = (r?.saves ?? []).filter((x) => x.status === 'saved');
      return r?.inFlight === 0 && list.length > n0 ? list[list.length - 1] : null;
    }, label, WAIT, 100);
    const savedCount = () => (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
    const freeFloor = (p, avoid = []) => {
      const taken = new Set([[p.entrance.x, p.entrance.y], ...p.exits.map((e) => [e.x, e.y]), ...(p.items ?? []).map((i) => [i.x, i.y]),
        ...(p.obstacles ?? []).map((o) => [o.x, o.y]), ...avoid].map(([x, y]) => `${x},${y}`));
      const at = p.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % p.width},${Math.floor(i / p.width)}`));
      return at < 0 ? null : { x: at % p.width, y: Math.floor(at / p.width) };
    };

    // ── 1. room 0: an interior exit and a one-way gate, authored with the tools ──
    if (!await paste(pack, () => S()?.library_id === pack.library_id && S()?.mounted === true, 'the SET arm holds the demo pack')) return tc.getOverallResult();
    if (!await paste(ringOf(), () => S()?.links === RING.length && S()?.mounted === true, 'the ring is drawn (four links)')) return tc.getOverallResult();

    // ── 2. room 3's north exit (the ring's way back to room 0) gated door_red with the tool: it EXPORTS, as the same gate
    //    pasted in the payload. ⛓ Room 3 opens FIRST and room 0 second: before F3 gave each open room its own lifetime, a
    //    closed room's tool kept its canvas listener and re-rendered the page under the second room's click (it landed
    //    rows off), so the second room's clicks landing on the named cell are this row's pin on that fix ──
    const GATE_ROOM = 3;
    const p2 = pack.entries[GATE_ROOM].payload;
    const ex = p2.exits.find((e) => e.exit_id === 'exit_0');
    const STEP = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
    const approaches = Object.entries(STEP).filter(([, [dx, dy]]) => {
      const x = ex.x - dx;
      const y = ex.y - dy;
      return x >= 0 && y >= 0 && x < p2.width && y < p2.height && p2.tiles[y * p2.width + x] === 0;
    }).map(([dir]) => dir);
    tc.reportCondition(`precondition: room ${GATE_ROOM}'s exit_0 (${ex.x},${ex.y}) has floor approaches ${json(approaches)}`, approaches.length > 0);
    const reportRules = async (label) => {
      const n = savedCount();
      doc().getElementById('editSetReport').click();
      const saved = await savedAfter(n, `the ${label} REPORT's save landed`);
      const rowsNow = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
      tc.reportCondition(`the ${label} REPORT has no refused compile row`, !rowsNow.some((t) => t.includes('compileRegionAtlas REFUSED')));
      tc.assertEqual(`the ${label} REPORT saved a VERSION`, false, saved?.draft ?? null);
      const savedDocs = saved ? await withLibrary(dbName, async (lib) => {
        const got = await lib.getEntry(saved.entry_id);
        const out = [];
        for (const { ref } of memberReadsOf(got?.entry ?? got)) {
          const d = await lib.get(ref);
          if (d.status === 'held') out.push(d.doc);
        }
        return out;
      }) : [];
      const gated = savedDocs.find((d) => Array.isArray(d?.entries))?.entries?.[GATE_ROOM] ?? null;
      tc.log(`${label}: the saved room ${GATE_ROOM} carries entry_gates ${json(gated?.payload?.entry_gates ?? null)}`);
      const presses = win().__editorSetRulesPresses ?? 0;
      doc().getElementById('editDownloadRules').click();
      return tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
        `the ${label} rules.json was written`, WAIT, 100);
    };
    if (!await openRoom(GATE_ROOM)) return tc.getOverallResult();
    arm('gate');
    tc.reportCondition('the gate select offers door_red, with its name', pickSelect('gate', 'Red Door (door_red)'));
    for (const dir of approaches) {
      const ops = S()?.openRoomOps ?? 0;
      pickSelect('gateDir', `entering this cell moving ${dir}`);
      clickCell(ex.x, ex.y);
      await tc.pollForCondition(() => S()?.openRoomOps === ops + 1, `the ${dir} gate was set`, WAIT, 50);
      tc.reportCondition(`the gate landed on (${ex.x},${ex.y}) moving ${dir} (⚖ the maintainer Q6): ${status().slice(0, 80)}`,
        status().startsWith(`Set entry gate at (${ex.x},${ex.y}) entering moving ${dir}: door_red.`));
    }
    tc.assertEqual('one gate op per approach', approaches.length, S()?.openRoomOps ?? null);
    const n3 = savedCount();
    doc().getElementById('editRoomClose').click();
    await tc.pollForCondition(() => S()?.openRoom === null, `room ${GATE_ROOM} closed`, WAIT, 100);
    await savedAfter(n3, 'the close was filed');
    const authoredRules = await reportRules('tool-gated');

    // ── then room 0, in the same library (room 3's gate stays: it changes nothing below) ──
    if (!await openRoom(0)) return tc.getOverallResult();
    const p0 = pack.entries[0].payload;
    const at = freeFloor(p0);
    const gateAt = freeFloor(p0, [[at.x, at.y]]);
    tc.reportCondition(`precondition: room 0 has two free floor cells (${json(at)}, ${json(gateAt)})`, !!at && !!gateAt);
    const labels = [...doc().querySelectorAll('#labSetFeatureTools button')].map((b) => b.textContent);
    tc.assertEqual('the tool box: F3\'s Exit (interior), Entry gate, Delete exit (⚖ the maintainer Q4 #8) come first',
      json(['⊚ Exit (interior)', '⇥ Entry gate', 'Delete exit']), json(labels.slice(0, 3)));
    const { LAB_PALETTE_ENTRIES } = await import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeLabMechanismTools.js'));
    tc.assertEqual('the palette box is still one button per LAB_PALETTE_ENTRIES row', LAB_PALETTE_ENTRIES.length,
      doc().querySelectorAll('#labSetPalette button').length);
    arm('exit');
    // ⛓ js-37: a CLOSED room leaves no live click listener — room 3 was opened and closed before this one, so a third
    //   read here is its tool still answering clicks (the defect F3's per-room lifetime fixed)
    tc.assertEqual('the click reaches ONE room tool (selectTile + the open room: 2 rect reads), not a closed room\'s too',
      2, clickCell(at.x, at.y));
    const placed = await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the exit was placed (one room op)', WAIT, 50);
    tc.assertEqual('the status line says the exit was placed (⚖ the maintainer Q6)', `Placed interior exit exit_4 at (${at.x},${at.y}).`,
      placed ? status().slice(0, `Placed interior exit exit_4 at (${at.x},${at.y}).`.length) : status());
    tc.assertEqual('the placed exit is selected and outlined', 'exit/exit_4', `${S()?.featureTool?.armed}/${S()?.featureTool?.selectedExit}`);
    arm('gate');
    tc.reportCondition('the gate select offers "one-way (no entry)"', pickSelect('gate', 'one-way (no entry)'));
    tc.reportCondition('the direction select offers "entering this cell moving E"', pickSelect('gateDir', 'entering this cell moving E'));
    clickCell(gateAt.x, gateAt.y);
    const gated = await tc.pollForCondition(() => S()?.openRoomOps === 2, 'the gate was set (two room ops)', WAIT, 50);
    tc.reportCondition(`the status line says the gate was set: ${status().slice(0, 90)}`,
      !!gated && status().startsWith(`Set entry gate at (${gateAt.x},${gateAt.y}) entering moving E: one-way (no entry).`));
    const n1 = savedCount();
    doc().getElementById('editRoomClose').click();
    const closed = await tc.pollForCondition(() => S()?.openRoom === null, 'the room closed', WAIT, 100);
    tc.reportCondition('CLOSE folded the room', !!closed);
    await savedAfter(n1, 'the close was filed');

    // ── the new exit, linked to room 2's exit_0 with the set's own CONNECT gesture (a pasted overlay is checked
    //    against the library as pasted, which has no exit_4): pick the door and its target, click room 0, then room 2 ──
    const pickById = (id, value) => {
      const sel = doc().getElementById(id);
      if (![...(sel?.options ?? [])].some((o) => o.value === value)) return false;
      sel.value = value;
      sel.dispatchEvent(new (win().Event)('change', { bubbles: true }));
      return true;
    };
    const clickStripRoom = (i) => {
      const c = doc().getElementById('editSetOverview');
      const r = c.getBoundingClientRect();
      const at = { bubbles: true, clientX: r.left + (r.width / (S()?.rooms ?? 1)) * (i + 0.5), clientY: r.top + r.height * 0.75 };
      for (const t of ['mousedown', 'mouseup', 'click']) c.dispatchEvent(new (win().MouseEvent)(t, at));
    };
    const opsBefore = S()?.ops ?? 0;
    doc().getElementById('editSetGesture').click();
    tc.reportCondition('the exit list offers exit_4', pickById('editSetExitList', 'exit_4'));
    tc.reportCondition('the target list offers exit_0', pickById('editSetTargetExit', 'exit_0'));
    clickStripRoom(0);
    clickStripRoom(2);
    const linked = await tc.pollForCondition(() => S()?.links === RING.length + 1 && S()?.ops === opsBefore + 1,
      'the new exit is linked (five links, one connect)', WAIT, 100);
    if (!linked) {
      tc.log(`connect: set note "${doc()?.getElementById('editSetNote')?.textContent ?? ''}" · status "${status()}" · `
        + `links ${S()?.links} · ops ${S()?.ops}`, 'warn');
    }
    tc.reportCondition('the new exit is linked to room 2\'s exit_0 (five links)', !!linked);
    if (!linked) return tc.getOverallResult();
    const n2 = savedCount();
    doc().getElementById('editSetReport').click();
    const draft = await savedAfter(n2, 'the REPORT\'s save landed');
    const rows = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
    const refused = rows.find((t) => t.includes('compileRegionAtlas REFUSED')) ?? '';
    tc.log(`authored-exit compile row: ${refused}`);
    tc.reportCondition('the REPORT refuses the compile by name, with Q3\'s clause (⚖ the maintainer dabab599)',
      refused.includes('the room "mz_cross" ("Crossroads") cannot be exported: it carries interior exits (1 — teleporters / doors / seams). '
        + 'It is a Seedling-derived room, an editable copy of one, or a room with authored interior exits, and the lab cannot yet derive'));
    tc.assertEqual('the REPORT saved a won\'t-play DRAFT', true, draft?.draft ?? null);
    const held = draft ? await withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(draft.entry_id);
      const out = {};
      for (const { role, ref } of memberReadsOf(got?.entry ?? got)) {
        const d = await lib.get(ref);
        out[role] = d.status === 'held' ? d.doc : null;
      }
      return out;
    }) : null;
    const libDoc = Object.values(held ?? {}).find((d) => Array.isArray(d?.entries)) ?? null;
    const overlayDoc = Object.values(held ?? {}).find((d) => Array.isArray(d?.links)) ?? null;
    const room0 = libDoc?.entries?.[0] ?? null;
    tc.log(`saved roles: ${json(Object.keys(held ?? {}))}`);
    tc.assertEqual('the saved room 0 is maze_native with one interior exit', 'true/1',
      `${room0?.maze_native}/${room0?.interior_exits}`);
    tc.assertEqual('…its exit_4 is side-null at the placed cell', json({ x: at.x, y: at.y, side: null }),
      json((({ x, y, side }) => ({ x, y, side }))(room0?.payload?.exits?.find((e) => e.exit_id === 'exit_4') ?? {})));
    tc.assertEqual('…its one-way gate is kept', json([[gateAt.x, gateAt.y, 'E', null]]),
      json((room0?.payload?.entry_gates ?? []).map((g) => [g.x, g.y, g.dir, g.gate])));
    tc.reportCondition('…and the saved overlay holds the new exit\'s link',
      (overlayDoc?.links ?? []).some((l) => json(l.from) === json([0, 'exit_4']) && json(l.to) === json([2, 'exit_0'])));

    const filed = stampLibraryIdentity({
      ...pack, library_id: 'f3-file-gate', name: 'Demo pack, gate in the payload',
      entries: pack.entries.map((e, i) => (i === GATE_ROOM ? {
        ...e, payload: { ...e.payload, entry_gates: approaches.map((dir) => ({ x: ex.x, y: ex.y, dir, gate: 'door_red' })) },
      } : e)),
    });
    if (!await paste(filed, () => S()?.library_id === filed.library_id && S()?.mounted === true, 'the SET arm holds the file-gated pack')) return tc.getOverallResult();
    if (!await paste(ringOf(), () => S()?.links === RING.length && S()?.mounted === true, 'the file-gated pack is ringed')) return tc.getOverallResult();
    const fileRules = await reportRules('file-gated');
    const regionsOf = (r) => json(r?.regions ?? null);
    tc.reportCondition('rules.json carries the gate (`key_red` in an access rule)', json(authoredRules ?? '').includes('"key_red"'));
    tc.assertEqual('the tool-authored gate exports exactly as the same gate written in the payload (regions)',
      regionsOf(fileRules), regionsOf(authoredRules));
  } catch (e) {
    tc.reportCondition(`the authored exit-and-gate row ran without throwing: ${e.message}`, false);
  } finally {
    try { pageDb = win()?.__labLibrary?.dbName ?? null; } catch { /* the frame may be gone */ }
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    tc.assertEqual('the page filed in the row\'s own database', dbName, pageDb);
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: AUTHORED_ROW_ID,
  name: 'Maze lab: an interior exit and an entry gate authored with the lab\'s tools; refused at export by name, a gate alone exports as the file\'s',
  description: 'F3 lab-maze-exits-entry-gates (⚖ the maintainer dabab599 Q3/Q4, de1838e2 Q6): the hosted maze lab on the row\'s own database '
    + '(asserted absent). The demo pack, ringed: room 0 takes an interior exit (Exit (interior) tool; "Placed interior exit…"; outlined) '
    + 'and a one-way gate (Entry gate tool); CLOSE marks it maze_native; the exit is linked to room 2; REPORT refuses the compile by '
    + 'name with Q3\'s clause and saves a won\'t-play draft holding the marked room, the side-null exit, the gate and the link. Then room '
    + '3\'s north exit is gated door_red with the tool: REPORT saves a version, and rules.json\'s regions equal the same gate pasted in '
    + 'the payload. The frame is put back, the world reloaded, the databases deleted.',
  testFunction: testMazeLabAuthoredExitAndGate,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * lab-maze-capture-complete — A ROOM'S BLOCKS, BUTTONS AND BUTTON ACTIONS SURVIVE THE LAB (⚖ the maintainer 02b836f8)
 * ══════════════════════════════════════════════════════════════════════
 *
 * The hosted maze lab, on the row's OWN library database (asserted absent). A one-room library: the demo pack's room 0
 * (edge exits only) with all five licensed fields written in its payload (`blocks`, `block_lib`, `buttons`, `buttonLib`,
 * `action_lib`), pasted. REPORT → rules.json (the file's export). Room 0 opened and CLOSED unedited (the capture runs) →
 * REPORT → rules.json, equal to the file's. The saved library, read back from the database, holds the five byte-equal;
 * pasted back (a reload), REPORT → rules.json, equal again. The frame is put back, the world reloaded, the page's and
 * the row's databases deleted. ⛔ At base the close dropped all five.
 */
const CAPTURE_ROW_ID = 'maze-lab-capture-keeps-blocks-buttons';

async function testMazeLabCaptureKeepsBlocksButtons(tc) {
  const dbName = dbNameOf(CAPTURE_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  let pageDb = null;
  try {
    const { memberReadsOf } = await rowModules();
    const { stampLibraryIdentity } = await import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js'));
    const pack = await (await fetch(appUrl('./region-libraries/demo-maze-pack.json'))).json();

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetText') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();

    const paste = async (value, until, label) => {
      const note = () => doc()?.getElementById('labSetLoadNote')?.textContent ?? '';
      doc().getElementById('labSetLoadNote').textContent = '';
      doc().getElementById('labSetText').value = json(value);
      doc().getElementById('labSetLoad').click();
      const ok = await tc.pollForCondition(() => note() !== '' && until(), label, 30000, 100);
      if (!ok) tc.log(`${label}: load note "${note()}" · set note "${doc()?.getElementById('editSetNote')?.textContent ?? ''}"`, 'warn');
      tc.reportCondition(label, !!ok);
      return !!ok;
    };
    const savedAfter = async (n0, label) => tc.pollForValue(() => {
      const r = L();
      const list = (r?.saves ?? []).filter((x) => x.status === 'saved');
      return r?.inFlight === 0 && list.length > n0 ? list[list.length - 1] : null;
    }, label, WAIT, 100);
    const savedCount = () => (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
    const reportRules = async (label) => {
      const n = savedCount();
      doc().getElementById('editSetReport').click();
      const saved = await savedAfter(n, `the ${label} REPORT's save landed`);
      const rows = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
      tc.reportCondition(`the ${label} REPORT has no refused compile row`, !rows.some((t) => t.includes('compileRegionAtlas REFUSED')));
      const presses = win().__editorSetRulesPresses ?? 0;
      doc().getElementById('editDownloadRules').click();
      const rules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
        `the ${label} rules.json was written`, WAIT, 100);
      return { saved, rules };
    };

    // ── the room: room 0 (edge exits only) with the five fields, on free floor cells ──
    const room = pack.entries[0];
    const p = room.payload;
    const taken = new Set([[p.entrance.x, p.entrance.y], ...p.exits.map((e) => [e.x, e.y]), ...(p.items ?? []).map((i) => [i.x, i.y]),
      ...(p.obstacles ?? []).map((o) => [o.x, o.y])].map(([x, y]) => `${x},${y}`));
    const free = p.tiles.map((t, i) => ({ t, x: i % p.width, y: Math.floor(i / p.width) })).filter((c) => c.t === 0 && !taken.has(`${c.x},${c.y}`));
    tc.reportCondition(`precondition: room 0 has only edge exits and two free floor cells (${free.length})`,
      p.exits.every((e) => e.side !== null && e.side !== undefined) && free.length >= 2);
    const [blockAt, buttonAt] = [free[0], free[free.length - 1]];
    const FIVE = {
      blocks: [{ x: blockAt.x, y: blockAt.y, kind: 'crate' }],
      block_lib: { crate: { walk: true } },
      buttons: [{ x: buttonAt.x, y: buttonAt.y, id: 'button_A0' }],
      buttonLib: { button_A0: { kind: 'button', holds: 'sw_A0' } },
      action_lib: { sword: { item: 'Progressive Sword', primitive: 'strike', condition: 'strikes' } },
    };
    // ⛓ the library database stores a document with its keys SORTED (content addressing), so the five are compared in
    //   key-sorted form: every value equal, the order the database's own (the byte-level pin is the vitest's, in memory)
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
    const fiveOf = (payload) => json(sorted(Object.fromEntries(Object.keys(FIVE).map((k) => [k, payload?.[k] ?? null]))));
    const filed = stampLibraryIdentity({
      ...pack, library_id: 'capture-complete-five', name: 'Room 0 with blocks, buttons and button actions',
      entries: [{ ...room, payload: { ...p, ...FIVE } }],
    });
    if (!await paste(filed, () => S()?.library_id === filed.library_id && S()?.mounted === true, 'the SET arm holds the five-field room')) return tc.getOverallResult();
    const fileOut = await reportRules('file');

    // ── open, close unedited: the capture runs ──
    doc().getElementById('editSetRowOpen_0').click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0, 'room 0 opens', WAIT, 100);
    tc.reportCondition('room 0 opens in the SET arm', !!opened);
    if (!opened) return tc.getOverallResult();
    const n1 = savedCount();
    doc().getElementById('editRoomClose').click();
    tc.reportCondition('room 0 closed', !!await tc.pollForCondition(() => S()?.openRoom === null, 'room 0 closed', WAIT, 100));
    await savedAfter(n1, 'the close was filed');
    const closedOut = await reportRules('closed');
    const regionsOf = (r) => json(r?.regions ?? null);
    tc.reportCondition('the file\'s rules.json was written', !!fileOut.rules);
    tc.assertEqual('the closed room exports exactly as the file (regions)', regionsOf(fileOut.rules), regionsOf(closedOut.rules));

    // ── the saved library, read back from the database (Lab sets save/load): the five, byte-equal ──
    const savedLib = closedOut.saved ? await withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(closedOut.saved.entry_id);
      for (const { ref } of memberReadsOf(got?.entry ?? got)) {
        const d = await lib.get(ref);
        if (d.status === 'held' && Array.isArray(d.doc?.entries)) return d.doc;
      }
      return null;
    }) : null;
    tc.reportCondition('the saved library was read back from the row\'s database', !!savedLib);
    tc.assertEqual('the saved room 0 keeps blocks, block_lib, buttons, buttonLib and action_lib, every value equal', fiveOf(FIVE),
      fiveOf(savedLib?.entries?.[0]?.payload));

    // ── reloaded: the read-back library pasted again exports the same ──
    if (savedLib) {
      if (!await paste(savedLib, () => S()?.library_id === savedLib.library_id && S()?.mounted === true, 'the SET arm holds the saved library')) return tc.getOverallResult();
      const reloadedOut = await reportRules('reloaded');
      tc.assertEqual('the reloaded library exports exactly as the file (regions)', regionsOf(fileOut.rules), regionsOf(reloadedOut.rules));
      tc.assertEqual('…and the reloaded room still holds the five', fiveOf(FIVE), fiveOf(reloadedOut.saved ? await withLibrary(dbName, async (lib) => {
        const got = await lib.getEntry(reloadedOut.saved.entry_id);
        for (const { ref } of memberReadsOf(got?.entry ?? got)) {
          const d = await lib.get(ref);
          if (d.status === 'held' && Array.isArray(d.doc?.entries)) return d.doc.entries[0].payload;
        }
        return null;
      }) : null));
    }
  } catch (e) {
    tc.reportCondition(`the capture-keeps-blocks-buttons row ran without throwing: ${e.message}`, false);
  } finally {
    try { pageDb = win()?.__labLibrary?.dbName ?? null; } catch { /* the frame may be gone */ }
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    tc.assertEqual('the page filed in the row\'s own database', dbName, pageDb);
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: CAPTURE_ROW_ID,
  name: 'Maze lab: a room\'s blocks, buttons and button actions survive close, Lab sets save and reload; the export is unchanged',
  description: 'lab-maze-capture-complete (⚖ the maintainer 02b836f8): the hosted maze lab on the row\'s own database (asserted absent). '
    + 'The demo pack\'s room 0 (edge exits only) with blocks, block_lib, buttons, buttonLib and action_lib in its payload, pasted '
    + 'as a one-room library; REPORT writes rules.json. Room 0 is opened and closed unedited (the capture runs); REPORT\'s rules.json '
    + 'equals the file\'s; the saved library read back from the database holds the five fields byte-equal; pasted back, it exports '
    + 'the same again. The frame is put back, the world reloaded, the databases deleted.',
  testFunction: testMazeLabCaptureKeepsBlocksButtons,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

/* ══════════════════════════════════════════════════════════════════════
 * lab-maze-small-fixes — A REFUSED ROOM CLOSE IS SAID ON THE PAGE (⚖ the maintainer 2026-12-17, 618b202f)
 * ══════════════════════════════════════════════════════════════════════
 *
 * The hosted maze lab, on the row's OWN library database (asserted absent): the demo pack with an interior exit in room 0
 * linked to room 2. The exit is deleted with the lab's own tool and CLOSE pressed. The close is refused: the status line
 * says why by exact text, the room stays open with its edit, the writer files nothing and the host hears nothing. Then
 * the way out the sentence names: DISCONNECT the selected exit, and CLOSE works (the host hears both, and the writer
 * files the close). The frame is put back, the world reloaded, the database deleted.
 */
const REFUSED_CLOSE_ROW_ID = 'maze-lab-refused-close-is-said';

async function testMazeLabRefusedCloseIsSaid(tc) {
  const dbName = dbNameOf(REFUSED_CLOSE_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const L = () => win()?.__labLibrary ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  const saves = () => (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
  let heard = 0;
  const off = tc.eventBus.subscribe('procgenLab:levelChanged', (e) => { if (e?.substrate === 'maze') heard += 1; }, 'tests');
  try {
    const { emptyMazeOverlay } = await rowModules();
    const { stampLibraryIdentity } = await import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js'));
    const pack = await (await fetch(appUrl('./region-libraries/demo-maze-pack.json'))).json();
    const p0 = pack.entries[0].payload;
    const taken = new Set([...p0.exits, p0.entrance, ...(p0.items ?? []), ...(p0.obstacles ?? [])].map((c) => `${c.x},${c.y}`));
    const i0 = p0.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % p0.width},${Math.floor(i / p0.width)}`));
    const at = { x: i0 % p0.width, y: Math.floor(i0 / p0.width) };
    const library = stampLibraryIdentity({
      ...pack, library_id: 'refused-close', name: 'Demo pack, an interior exit in room 0',
      entries: pack.entries.map((e, i) => (i === 0 ? {
        ...e, maze_native: true, interior_exits: 1,
        payload: { ...p0, exits: [...p0.exits, { ...p0.exits[0], exit_id: 'exit_4', exitName: 'exit_4', ...at, side: null }] },
      } : e)),
    });
    const overlay = {
      ...emptyMazeOverlay(),
      links: [...RING, [0, 'exit_4', 2, 'exit_0']].map(([a, ea, b, eb]) => ({ from: [a, ea], to: [b, eb], one_way: false })),
    };

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    const fresh = await tc.pollForValue(() => {
      try {
        const w = win();
        return w?.location?.search?.includes(`libraryDb=${dbName}`) && w.document.readyState === 'complete'
          && doc()?.getElementById('labSetText') ? w : null;
      } catch { return null; }
    }, 'the maze lab frame reloaded on the row\'s database, its SET arm ready', 60000, 100);
    tc.reportCondition('the maze lab frame reloaded on the row\'s database', !!fresh);
    if (!fresh) return tc.getOverallResult();
    for (const [value, until, label] of [
      [library, () => S()?.library_id === library.library_id, 'the SET arm holds the pack with the interior exit'],
      [overlay, () => S()?.links === overlay.links.length, 'the overlay is drawn (five links)'],
    ]) {
      doc().getElementById('labSetText').value = json(value);
      doc().getElementById('labSetLoad').click();
      const ok = await tc.pollForCondition(() => until() && S()?.mounted === true, label, 30000, 100);
      tc.reportCondition(`${label} (${doc()?.getElementById('labSetLoadNote')?.textContent?.slice(0, 120) ?? ''})`, !!ok);
      if (!ok) return tc.getOverallResult();
    }

    // ── room 0 opened; exit_4 selected with the Exit tool, then Delete exit ──
    doc().getElementById('editSetRowOpen_0').click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0, 'room 0 opens', WAIT, 100);
    tc.reportCondition('room 0 opens in the SET arm', !!opened);
    if (!opened) return tc.getOverallResult();
    const tool = (kind) => doc().querySelector(`#labSetFeatureTools button[data-feature="${kind}"]`);
    tool('exit')?.click();
    const canvas = doc().getElementById('canvas');
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true, clientX: r.left + ((at.x + 0.5) * r.width) / p0.width, clientY: r.top + ((at.y + 0.5) * r.height) / p0.height,
    }));
    await tc.pollForCondition(() => S()?.featureTool?.selectedExit === 'exit_4', 'exit_4 is selected', WAIT, 50);
    const ops0 = S()?.openRoomOps ?? 0;
    tool('deleteExit')?.click();
    const deleted = await tc.pollForCondition(() => S()?.openRoomOps === ops0 + 1, 'the exit was deleted (one room op)', WAIT, 50);
    tc.reportCondition(`exit_4 is deleted in the open room: ${status().slice(0, 80)}`,
      !!deleted && status().startsWith(`Deleted interior exit exit_4 at (${at.x},${at.y}).`));
    if (!deleted) return tc.getOverallResult();

    // ── CLOSE: refused, and the page says why ──
    const was = { ops: S()?.openRoomOps, set: S()?.ops, heard, saves: saves() };
    doc().getElementById('editRoomClose').click();
    await tc.pollForCondition(() => status().includes('was not closed'), 'the page answered the close', WAIT, 50);
    tc.assertEqual('the status line says why, by exact text', `Room 0 ("${ROOM0_REGION}") was not closed, and your edits are still open. `
      + 'Exit exit_4 was deleted but is still linked to another room. Undo the deletion (Ctrl+Z), or pick exit_4 in room 0\'s exit '
      + 'list and press "DISCONNECT the selected exit". Then close the room.', status());
    await new Promise((res) => { setTimeout(res, 500); }); // the window a wrongly sent close or save would land in
    tc.assertEqual('the room is still open with its edit; the set took no op; nothing was filed; the host heard nothing',
      json([0, was.ops, was.set, was.saves, was.heard]), json([S()?.openRoom, S()?.openRoomOps, S()?.ops, saves(), heard]));

    // ── the way out it names ──
    const list = doc().getElementById('editSetExitList');
    tc.reportCondition('room 0\'s exit list still offers exit_4', [...(list?.options ?? [])].some((o) => o.value === 'exit_4'));
    list.value = 'exit_4';
    list.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    tc.assertEqual('the button is named as the sentence names it', 'DISCONNECT the selected exit',
      doc().getElementById('editSetDisconnect')?.textContent ?? null);
    doc().getElementById('editSetDisconnect').click();
    const unlinked = await tc.pollForCondition(() => S()?.links === RING.length, 'the link is gone', WAIT, 50);
    tc.reportCondition('DISCONNECT removed the link, with the room still open', !!unlinked && S()?.openRoom === 0);
    doc().getElementById('editRoomClose').click();
    const closed = await tc.pollForCondition(() => S()?.openRoom === null, 'the room closed', WAIT, 100);
    tc.reportCondition(`now CLOSE works: ${status().slice(0, 100)}`, !!closed);
    const told = await tc.pollForCondition(() => heard > was.heard && saves() > was.saves && L()?.inFlight === 0,
      'the host heard the change and the writer filed the close', WAIT, 100);
    tc.reportCondition('the host heard it and the writer filed it (so the silence above means something)', !!told);
    tc.assertEqual('the page filed in the row\'s own database', dbName, L()?.dbName ?? null);
  } catch (e) {
    tc.reportCondition(`the refused-close row ran without throwing: ${e.message}`, false);
  } finally {
    off?.();
    try { if (lab.iframe && lab.iframe.src !== bootSrc) lab.iframe.src = bootSrc; } catch { /* best effort */ }
    await tc.pollForCondition(() => {
      try { return !win()?.location?.search?.includes('libraryDb=') && win()?.document?.readyState === 'complete'; } catch { return false; }
    }, 'the maze lab frame is back on its boot src', 30000, 100);
    await restoreWorld(tc, ctx, before);
    clearCaches();
    await endRowDb(tc, dbName);
  }
  return tc.getOverallResult();
}

registerTest({
  id: REFUSED_CLOSE_ROW_ID,
  name: 'Maze lab: a refused room CLOSE says why on the page, the room stays open, and the way out it names works',
  description: 'lab-maze-small-fixes (⚖ the maintainer 2026-12-17, 618b202f): the hosted maze lab on the row\'s own database (asserted '
    + 'absent), the demo pack with a linked interior exit in room 0. The exit is deleted and CLOSE pressed: the status line says '
    + 'why by exact text, the room stays open with its edit, nothing is filed and the host hears nothing. DISCONNECT the selected '
    + 'exit, then CLOSE: the room closes. The frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabRefusedCloseIsSaid,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

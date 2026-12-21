// ⛓ lab-world-reload (⚖ the maintainer 2026-12-21) — the in-app row for A CHANGED WORLD THAT GOES ON WORKING: the hosted maze lab on the
// row's OWN database (asserted absent) and a world of a level set and a maze library. One Seedling room is edited in the real Seedling
// page and closed; the next one still opens, is edited and closed; the downloaded file loads again with both edits, and its rooms
// open. Then the same with a change in the maze part only. ⛔ MUTANTS: `openForeignRoomAt` hands the held set over with its old stamp →
// the second room does not open; `worldDownloadMembers` keeps the parts' old ids → the file is not loaded again.
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after the row for the person's own work.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';

const ROW_ID = 'maze-lab-changed-world-loads-again';
const WAIT = 20000;
const FRAME_WAIT = 60000; // a Seedling page boots in the frame

const testChangedWorldLoadsAgain = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'world_reload', name: 'world reload row: a corridor', rows: ['#######', '#......', '#######'],
  item: { x: 4, y: 1, name: 'In the corridor' }, exit: { x: 6, y: 1 },
}, async ({ library, clickCell, doc, ops }) => {
  const at = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
  const [{ writeBundle }, { loadJSZipBrowser, JSZIP_SCRIPT }, { emptyWorld }, { emptyMazeOverlay }, { emptyOverlay }, { buildLevelSet }, { emptyLevel }] = await Promise.all([
    at('./modules/presets/documentBundle.js'), at('./modules/presets/loadJSZipBrowser.js'), at('./modules/procgenCore/worldDocument.js'),
    at('./modules/mazeRoom/mazeAtlasDerivation.js'), at('./modules/seedlingDemo/seedlingSetOverlay.js'),
    at('./modules/seedlingDemo/levelSetExporter.js'), at('./modules/seedlingDemo/procgenLevel.js'),
  ]);
  const levels = buildLevelSet([0, 1].map((level) => emptyLevel({ level })), { setId: 'world-reload', link: true }).set;
  const world = emptyWorld([
    { id: 'seed', kind: 'level-set', overlay: emptyOverlay(), substrate: 'flash_seedling', doc_id: levels.set_id },
    { id: 'mz', kind: 'region-library', overlay: emptyMazeOverlay(), substrate: 'maze', doc_id: library.library_id },
  ]);
  const zip = await writeBundle([{ kind: 'world', doc: world }, { kind: 'level-set', doc: levels }, { kind: 'region-library', doc: library }],
    { jszip: await loadJSZipBrowser({ src: JSZIP_SCRIPT }) });
  const MAZE_ROOM = levels.rooms.length; // the maze's one room comes after the level set's

  const win = () => doc().defaultView;
  const set = () => win().__mazeLab?.set ?? null;
  const panel = () => labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe);
  const framed = () => doc().querySelector('#labSetForeignFrame iframe')?.contentWindow ?? null;
  const loadNote = () => doc().getElementById('labSetLoadNote');
  const wait = async (fn, label, ms = WAIT) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, ms, 50);
    tc.reportCondition(label, ok);
    if (!ok) tc.log(`${label}: status "${doc().getElementById('status')?.textContent}" · load note "${loadNote()?.textContent}"`, 'warn');
    return ok;
  };

  const load = async (bytes, label) => {
    panel().raise(); // ⛓ behind another panel of its stack the canvas has no size, and a click no tile
    loadNote().textContent = '';
    const upload = doc().getElementById('labSetUpload');
    const files = new (win().DataTransfer)();
    files.items.add(new (win().File)([bytes], 'world.zip', { type: 'application/zip' }));
    upload.files = files.files;
    upload.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    return wait(() => loadNote().textContent.startsWith('LOADED the world') && set()?.world != null && set().mounted, label);
  };
  const openSeedling = (room, label) => {
    doc().getElementById(`editSetRowOpen_${room}`).click();
    return wait(() => framed()?.__editorEdit?.set?.openRoom === room && !framed().document.getElementById('editRoomClose').disabled
      && panel().iframe.getBoundingClientRect().width > 0 && framed().document.getElementById('canvas').getBoundingClientRect().width > 0, label, FRAME_WAIT);
  };
  const tiles = () => JSON.stringify(framed().__editorEdit.level.layers);
  /** One painted tile, the first terrain that changes it; the room's tiles afterwards, or null. */
  const paint = async (label) => {
    const w = framed();
    const pick = (id, value) => {
      const e = w.document.getElementById(id);
      e.value = value;
      for (const type of ['input', 'change']) e.dispatchEvent(new w.Event(type, { bubbles: true }));
    };
    const before = tiles();
    pick('genEditTool', 'paint');
    const canvas = w.document.getElementById('canvas');
    const box = canvas.getBoundingClientRect();
    for (const t of [...w.document.getElementById('genEditTerrain').options].map((o) => o.value)) {
      pick('genEditTerrain', t);
      canvas.dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: box.left + 0.3 * box.width, clientY: box.top + 0.3 * box.height }));
      if (w.__editorEdit.editList.length > 0) break;
    }
    return await wait(() => w.__editorEdit.editList.length === 1 && tiles() !== before, label) ? tiles() : null;
  };
  const closeSeedling = (label) => {
    framed().document.getElementById('editRoomClose').click();
    return wait(() => set().foreignRoom === null && framed() === null, label);
  };
  const download = async (label) => {
    win().__editorSetBundleOut = null;
    doc().getElementById('editDownloadBundle').click();
    return await wait(() => win().__editorSetBundleOut !== null, label) ? win().__editorSetBundleOut : null;
  };

  /* ── 1. a change in each Seedling room ── */
  if (!await load(zip, 'the lab holds the world')) return;
  const painted = [];
  for (const room of levels.rooms.keys()) {
    if (!await openSeedling(room, `Seedling room ${room} opens`)) return;
    const now = await paint(`Seedling room ${room} has one edit`);
    if (now === null || !await closeSeedling(`Seedling room ${room} is closed into the world`)) return;
    painted.push(now);
  }
  const changed = await download('the changed world is downloaded');
  if (!changed || !await load(changed, 'the downloaded world loads again')) return;
  for (const room of levels.rooms.keys()) {
    if (!await openSeedling(room, `loaded again: Seedling room ${room} opens`)) return;
    tc.assertEqual(`…with its edit (room ${room})`, painted[room], tiles());
    if (!await closeSeedling(`loaded again: Seedling room ${room} is closed`)) return;
  }

  /* ── 2. a change in the maze part only ── */
  if (!await load(zip, 'the lab holds the first world again')) return;
  const mazeRoom = async (label) => {
    doc().getElementById(`editSetRowOpen_${MAZE_ROOM}`).click();
    return wait(() => set().openRoom === MAZE_ROOM, label);
  };
  if (!await mazeRoom('the maze room opens')) return;
  doc().getElementById('labSetPalette').querySelector('button[data-type="wall"]').click();
  clickCell(2, 1);
  if (!await wait(() => ops() === 1, 'the maze room has one edit')) return;
  doc().getElementById('editRoomClose').click();
  if (!await wait(() => set().openRoom === null, 'the maze room is closed')) return;
  const mazeChanged = await download('the world with a changed maze room is downloaded');
  if (!mazeChanged || !await load(mazeChanged, 'maze change only: the downloaded world loads again')) return;
  if (!await openSeedling(0, 'maze change only: a Seedling room opens')) return;
  await closeSeedling('maze change only: the Seedling room is closed');
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab: a changed world goes on opening its Seedling rooms, and its download loads again with the edits',
  description: 'lab-world-reload (⚖ the maintainer 2026-12-21): the hosted maze lab on the row\'s own database (asserted absent), a world of a '
    + 'level set and a maze library. Each Seedling room in turn is opened in the real Seedling page, painted and closed; the downloaded file '
    + 'loads again and every room opens with its edit. The same for a world changed in its maze room only. Frame put back; world reloaded; database deleted.',
  testFunction: testChangedWorldLoadsAgain,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

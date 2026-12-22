// ⛓ What the rows about A WORLD IN THE HOSTED MAZE LAB share: the world's file, and a person's presses in the lab and in the Seedling
// page inside its frame. Every wait is a reported condition, and answers whether it held.
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';

const WAIT = 20000;
const FRAME_WAIT = 60000; // a Seedling page boots in the frame

/** The modules a world's file is made with, loaded as the page serves them. */
async function parts() {
  const at = (rel) => import(/* @vite-ignore */ new URL(rel, document.baseURI).href);
  const [bundle, { loadJSZipBrowser, JSZIP_SCRIPT }, { emptyWorld }, { emptyMazeOverlay }, { emptyOverlay }, levels, exporter, validator] = await Promise.all([
    at('./modules/presets/documentBundle.js'), at('./modules/presets/loadJSZipBrowser.js'), at('./modules/procgenCore/worldDocument.js'),
    at('./modules/mazeRoom/mazeAtlasDerivation.js'), at('./modules/seedlingDemo/seedlingSetOverlay.js'),
    at('./modules/seedlingDemo/procgenLevel.js'), at('./modules/seedlingDemo/levelSetExporter.js'), at('./modules/seedlingDemo/levelSetValidator.js'),
  ]);
  return { bundle, jszip: await loadJSZipBrowser({ src: JSZIP_SCRIPT }), emptyWorld, emptyMazeOverlay, emptyOverlay, ...levels, ...exporter, ...validator };
}

/**
 * A world of a level set and the lab's own maze library, as a file, and the drivers.
 * @param {object} lab          what `inMazeLab` hands its body
 * @param {Function} levelsOf   `({emptyLevel, buildLevelSet, stampLevelSetIdentity}) => level set`
 */
export async function worldRig(tc, { library, doc }, levelsOf) {
  const made = await parts();
  const levels = levelsOf(made);
  const world = made.emptyWorld([
    { id: 'seed', kind: 'level-set', overlay: made.emptyOverlay(), substrate: 'flash_seedling', doc_id: levels.set_id },
    { id: 'mz', kind: 'region-library', overlay: made.emptyMazeOverlay(), substrate: 'maze', doc_id: library.library_id },
  ]);
  /** The file, with `changes` in its world document. */
  const zipWith = (changes) => made.bundle.writeBundle([{ kind: 'world', doc: { ...world, ...changes } }, { kind: 'level-set', doc: levels }, { kind: 'region-library', doc: library }],
    { jszip: made.jszip });
  const zip = await zipWith({});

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

  /** Upload the file, whatever the lab makes of it. */
  const upload = (bytes) => {
    panel().raise(); // ⛓ behind another panel of its stack the canvas has no size, and a click no tile
    loadNote().textContent = '';
    const box = doc().getElementById('labSetUpload');
    const files = new (win().DataTransfer)();
    files.items.add(new (win().File)([bytes], 'world.zip', { type: 'application/zip' }));
    box.files = files.files;
    box.dispatchEvent(new (win().Event)('change', { bubbles: true }));
  };
  const load = async (bytes, label) => {
    upload(bytes);
    return wait(() => loadNote().textContent.startsWith('LOADED the world') && set()?.world != null && set().mounted, label);
  };
  /** `local`: its number in the level set, when the level set isn't the world's first part. */
  const openSeedling = (room, label, local = room) => {
    doc().getElementById(`editSetRowOpen_${room}`).click();
    return wait(() => framed()?.__editorEdit?.set?.openRoom === local && !framed().document.getElementById('editRoomClose').disabled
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
  /** One click on a canvas, at a fraction of its width and height. */
  const clickAt = (canvas, fx, fy) => {
    const box = canvas.getBoundingClientRect();
    const { MouseEvent } = canvas.ownerDocument.defaultView;
    canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: box.left + fx * box.width, clientY: box.top + fy * box.height }));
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
  /** The level set in a downloaded world. */
  const levelSetIn = async (bytes) => (await made.bundle.readBundle(bytes, { jszip: made.jszip })).members.find((m) => m.kind === 'level-set').doc;

  return { zip, zipWith, upload, loadNote, levels, set, framed, wait, load, openSeedling, tiles, paint, clickAt, closeSeedling, download, levelSetIn };
}

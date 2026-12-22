// ⛓ maze-room-page-things (⚖ the maintainer 2026-12-22) — the in-app row for A ROOM'S CHARACTER ON THE SINGLE-ROOM LAB PAGE, by real
// clicks in the hosted maze lab: meta_trial's region_1_3 opened by name is drawn with its character; a wall on it moves it; "Erase
// entity" takes it, with the sentence, and UNDO brings it back; the downloaded file, uploaded again and sent by the panel, gives the same
// room; RESET makes a room without it; an ATTEMPT on the last free tile takes it, with the sentence. The cases themselves are
// `mazeRoom/mazeLabRoomThings.test.js`; the row shows that the page is wired. ⛔ MUTANTS: `loadedLevelOf` = `deserializeMazeLevel` →
// "opened … drawn" reds; `savedLevelOf` = `serializeMazeLevel` → "the file holds it" reds; `besides(said, gone)` → `said` → the last reds.
//
// ⛓ The row SETS its own state (⚖): it loads the frame itself and puts it back on its boot `src`. No game is started, no database used.
import { registerTest } from '../testRegistry.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';

const WAIT = 20000;
const ROW = 'maze-lab-room-page-things';
const PRESET = 'meta_trial';
const REGION = 'region_1_3';
/** A corridor whose tiles all hold a key; the character stands in the nook below it, the only free tile. */
const GUARD = Object.freeze({ id: 'thing_0', x: 2, y: 2, kind: 'character', concept: 'row:character/guard', name: 'Guard', color: '#12ab34', symbol: 'G', description: 'A guard.', says: 'Halt!' });
const NOOK = Object.freeze({
  // ⛓ the seed decides where the page's model lets an ATTEMPT build; with this one it is the nook (found by trying 1 to 30)
  seed: 12,
  level: {
    width: 5, height: 4, tiles: ['#####', '.....', '##.##', '#####'].flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))),
    entrance: { x: 0, y: 1 }, exits: [{ exit_id: 'exit_0', x: 4, y: 1 }], obstacles: [], items: [1, 2, 3].map((x) => ({ x, y: 1, id: 'key_red' })), things: [GUARD],
  },
});

async function testRoomPageThings(tc) {
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe.contentWindow;
  const at = (id) => lab.iframe.contentDocument.getElementById(id);
  const said = () => at('status')?.textContent ?? '';
  const level = () => win().__mazeLab?.level ?? null;
  const things = () => level()?.things ?? [];
  const wait = async (fn, label) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, WAIT, 50);
    tc.reportCondition(label, ok);
    if (!ok) { try { tc.log(`${label}: "${said()}" · ${JSON.stringify(things())}`, 'warn'); } catch { /* the frame is gone */ } }
    return ok;
  };
  /** Is this colour on the tile (x, y) of the canvas? */
  const drawn = ({ x, y, color }) => {
    const canvas = at('canvas');
    const px = canvas.width / level().width;
    const { data } = canvas.getContext('2d').getImageData(x * px, y * px, px, px);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) return true;
    return false;
  };
  const clickCell = ({ x, y }) => {
    const canvas = at('canvas');
    canvas.scrollIntoView({ block: 'center' });
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / level().width, clientY: r.top + ((y + 0.5) * r.height) / level().height,
    }));
  };
  const paint = (type, cell) => {
    at('labPalette').querySelector(`button[data-type="${type}"]`).click();
    clickCell(cell);
  };
  const source = (value) => {
    at('source').value = value;
    at('source').dispatchEvent(new (win().Event)('change', { bubbles: true }));
  };
  const upload = (text) => {
    const files = new (win().DataTransfer)();
    files.items.add(new (win().File)([text], 'room.json', { type: 'application/json' }));
    at('labUpload').files = files.files;
    at('labUpload').dispatchEvent(new (win().Event)('change', { bubbles: true }));
  };
  /** What a press of Download writes. */
  const download = async () => {
    const { URL: url } = win();
    const real = url.createObjectURL;
    let blob = null;
    url.createObjectURL = (b) => { blob = b; return real.call(url, b); };
    try { at('labDownload').click(); } finally { url.createObjectURL = real; }
    return blob === null ? null : blob.text();
  };

  try {
    lab.raise?.();
    lab.iframe.src = `${bootSrc}&source=edit`;
    if (!await wait(() => win().location.search.includes('source=edit') && win().document.readyState === 'complete' && level() !== null
      && at('canvas').getBoundingClientRect().width > 0, 'the single-room page is on screen, in EDIT')) return tc.getOverallResult();

    at('labPresetName').value = PRESET;
    at('labPresetRegion').value = REGION;
    at('labPresetOpen').click();
    if (!await wait(() => things().length === 1 && drawn(things()[0]), `${PRESET} ${REGION}, opened by name, is drawn with its character`)) return tc.getOverallResult();
    const [who] = things();
    // ⛓ A room loaded while EDIT is open is edited only after the mode was changed and changed back (older than this row).
    source('generate');
    source('edit');
    if (!await wait(() => !at('editPanel').hidden && things().length === 1, 'the room is open in EDIT')) return tc.getOverallResult();

    paint('wall', who);
    if (!await wait(() => things().length === 1 && (things()[0].x !== who.x || things()[0].y !== who.y) && drawn(things()[0]),
      'a wall on its tile moves it to another one, where it is drawn')) return tc.getOverallResult();
    const [moved] = things();
    tc.reportCondition('…and no longer drawn where it was', !drawn(who));

    paint('erase', moved);
    await wait(() => things().length === 0 && said().includes(`Erased character "${who.name}" at (${moved.x},${moved.y}).`), '"Erase entity" takes it, with the sentence');
    at('labUndo').click();
    await wait(() => things().length === 1 && drawn(moved), 'UNDO brings it back');

    const file = await download();
    const saved = JSON.parse(file ?? '{}').level;
    tc.assertEqual('the downloaded file holds it on its new tile', JSON.stringify([moved]), JSON.stringify(saved?.things));

    source('generate');
    if (!await wait(() => !at('generatePanel').hidden, 'the GENERATE panel is open')) return tc.getOverallResult();
    at('labReset').click();
    await wait(() => things().length === 0 && !Object.hasOwn(level(), 'things'), 'RESET makes another room, without it');
    source('edit');

    upload(file);
    await wait(() => JSON.stringify(level()) === JSON.stringify(saved) && drawn(moved), 'the file uploaded again gives the same room, the character drawn');

    lab.box.value = JSON.stringify(NOOK);
    lab.sendButton.click();
    if (!await wait(() => things()[0]?.name === GUARD.name && drawn(GUARD), 'a room sent by the panel is drawn with its character')) return tc.getOverallResult();
    source('generate');
    const attempt = () => at('labRoster').querySelector('button[data-template="wall-segment"]');
    if (!await wait(() => attempt() !== null, 'the wall template is offered')) return tc.getOverallResult();
    for (const [key, value] of [['ori', 'h'], ['len', '1']]) attempt().parentElement.querySelector(`select[data-key="${key}"]`).value = value;
    attempt().click();
    await wait(() => things().length === 0 && said().includes(`KEPT at (${GUARD.x},${GUARD.y})`)
      && said().endsWith(`. The character "${GUARD.name}" was removed: no free tile is left for it.`), 'an ATTEMPT on the last free tile takes it, with the sentence');
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
  } finally {
    lab.iframe.src = bootSrc;
    await wait(() => !win().location.search.includes('source=edit') && win().document.readyState === 'complete' && !!win().__mazeLab, 'the maze lab frame is back on its boot src');
    lab.box.value = '';
  }
  return tc.getOverallResult();
}

registerTest({
  id: ROW,
  name: 'Maze lab: the single-room page draws a room\'s character, moves, erases and saves it',
  description: 'maze-room-page-things (⚖ the maintainer 2026-12-22): the hosted maze lab, single-room page. meta_trial region_1_3 opened by name is '
    + 'drawn with its character; a wall moves it; "Erase entity" takes it and says so, UNDO brings it back; the downloaded file, uploaded '
    + 'again, gives the same room; RESET makes a room without it; a room sent by the panel keeps its character, and an ATTEMPT on the last '
    + 'free tile takes it, with the sentence. Frame put back.',
  testFunction: testRoomPageThings,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

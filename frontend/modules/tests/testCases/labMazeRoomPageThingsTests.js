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
const PAINT_ROW = 'maze-lab-paint-after-load';
const ATTEMPT_ROW = 'maze-lab-attempt-undo';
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

/** The hosted maze lab's single-room page, loaded for the row: `body` gets the drivers; the frame is put back on its boot `src`. */
export async function inRoomPage(tc, body) {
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
  const open = () => {
    at('labPresetName').value = PRESET;
    at('labPresetRegion').value = REGION;
    at('labPresetOpen').click();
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

    await body({ lab, at, said, level, things, wait, drawn, clickCell, paint, source, upload, download, open, state: () => win().__mazeLab });
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
  } finally {
    lab.iframe.src = bootSrc;
    await wait(() => !win().location.search.includes('source=edit') && win().document.readyState === 'complete' && !!win().__mazeLab, 'the maze lab frame is back on its boot src');
    lab.box.value = '';
  }
  return tc.getOverallResult();
}

const testRoomPageThings = (tc) => inRoomPage(tc, async ({ lab, at, said, level, things, wait, drawn, paint, source, upload, download, open }) => {
  open();
  if (!await wait(() => things().length === 1 && drawn(things()[0]), `${PRESET} ${REGION}, opened by name, is drawn with its character`)) return;
  const [who] = things();

  paint('wall', who);
  if (!await wait(() => things().length === 1 && (things()[0].x !== who.x || things()[0].y !== who.y) && drawn(things()[0]),
    'a wall on its tile moves it to another one, where it is drawn')) return;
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
  if (!await wait(() => !at('generatePanel').hidden, 'the GENERATE panel is open')) return;
  at('labReset').click();
  await wait(() => things().length === 0 && !Object.hasOwn(level(), 'things'), 'RESET makes another room, without it');
  source('edit');

  upload(file);
  await wait(() => JSON.stringify(level()) === JSON.stringify(saved) && drawn(moved), 'the file uploaded again gives the same room, the character drawn');

  lab.box.value = JSON.stringify(NOOK);
  lab.sendButton.click();
  if (!await wait(() => things()[0]?.name === GUARD.name && drawn(GUARD), 'a room sent by the panel is drawn with its character')) return;
  source('generate');
  const attempt = () => at('labRoster').querySelector('button[data-template="wall-segment"]');
  if (!await wait(() => attempt() !== null, 'the wall template is offered')) return;
  for (const [key, value] of [['ori', 'h'], ['len', '1']]) attempt().parentElement.querySelector(`select[data-key="${key}"]`).value = value;
  attempt().click();
  await wait(() => things().length === 0 && said().includes(`KEPT at (${GUARD.x},${GUARD.y})`)
    && said().endsWith(`. The character "${GUARD.name}" was removed: no free tile is left for it.`), 'an ATTEMPT on the last free tile takes it, with the sentence');
});

/** A room of this row's own: one floor, `w` tiles wide. */
const plainRoom = (w) => ({ width: w, height: 5, tiles: Array(w * 5).fill(0), entrance: { x: 0, y: 2 }, exits: [{ exit_id: 'exit_0', x: w - 1, y: 2 }], obstacles: [], items: [] });
const SPOT = Object.freeze({ x: 3, y: 2 });

// ⛓ The room loaded while EDIT is open is the one that is painted (it was not: the tool kept the session of the room before). ⛔ MUTANTS:
// `renderLoaded()` → `render()` in either loader → its ways red; the tool mounted twice → the status of the press
// reds; `loadPayload` keeps the file's edits → "not made again" reds.
const testPaintAfterLoad = (tc) => inRoomPage(tc, async ({ lab, at, said, level, wait, paint, upload, download, open, state }) => {
  const box = (room) => {
    at('labText').value = JSON.stringify(room);
    at('labLoad').click();
  };
  const send = (room) => {
    lab.box.value = JSON.stringify(room);
    lab.sendButton.click();
  };
  const ways = [
    ['Open', 8, open], ['Load from box', 7, () => box(plainRoom(7))], ['Upload', 9, () => upload(JSON.stringify(plainRoom(9)))],
    ['SEND', 10, () => send(plainRoom(10))], ['Load from box, twice', 7, () => { box(plainRoom(7)); box(plainRoom(7)); }],
  ];
  for (const [way, width, load] of ways) {
    load();
    if (!await wait(() => level().width === width && state().edits === 0, `${way}: the room is loaded`)) return;
    const loaded = JSON.stringify(level());
    at('labUndo').click();
    await wait(() => said().startsWith('nothing to undo') && JSON.stringify(level()) === loaded, `${way}: UNDO has nothing to undo, and the room stays`);
    paint('wall', SPOT);
    // the press's own words: a second tool on the canvas would say "already wall"
    if (!await wait(() => state().edits === 1 && level().tiles[SPOT.y * width + SPOT.x] === 1 && said() === `Set tile (${SPOT.x},${SPOT.y}) to wall.`,
      `${way}: one press paints the tile, as one edit`)) return;
    const { edits, level: saved } = JSON.parse(await download() ?? '{}');
    tc.assertEqual(`${way}: …and Download has it once`, '1/1', `${edits?.length}/${saved?.tiles.filter((t, i) => t === 1 && i === SPOT.y * width + SPOT.x).length}`);
  }
  paint('floor', SPOT);
  if (!await wait(() => state().edits === 2, 'the tile is floor again, as a second edit')) return;
  upload(await download());
  if (!await wait(() => said().startsWith('loaded a 7x5'), 'the file with both edits, uploaded')) return;
  tc.assertEqual('…its edits are part of the room, and are not made again', 0, state().edits);
  at('labUndo').click();
  await wait(() => said().startsWith('nothing to undo') && level().tiles[SPOT.y * 7 + SPOT.x] === 0, '…and UNDO has nothing to undo');
});

// ⛓ maze-lab-attempt-undo (⚖ the maintainer 2026-12-22) — UNDO takes back an ATTEMPT, then the edits before it, by the page's own
// buttons, in a room without things and in one with a character. The cases are `mazeRoom/mazeLabAttemptUndo.test.js`. ⛔ MUTANTS: the
// ATTEMPT press adopts the state with its old edits → "the wall is there" reds; the tool mounted on `session` itself → "the next
// press" reds; `undoOn` without the state before → "UNDO takes the ATTEMPT back" reds.
const testAttemptUndo = (tc) => inRoomPage(tc, async ({ at, said, level, wait, paint, clickCell, source, download, state }) => {
  const W = 9;
  const tileAt = ({ x, y }) => level().tiles[y * W + x];
  const attempt = async (label) => {
    source('generate');
    const button = () => at('labRoster').querySelector('button[data-template="wall-segment"]');
    if (!await wait(() => button() !== null, `${label}: the wall template is offered`)) return null;
    for (const [key, value] of [['ori', 'h'], ['len', '1']]) button().parentElement.querySelector(`select[data-key="${key}"]`).value = value;
    const before = state().directives.length;
    button().click();
    if (!await wait(() => state().directives.length === before + 1 && state().directives.at(-1).outcome === 'KEPT', `${label}: an ATTEMPT is kept`)) return null;
    return state().directives.at(-1).at;
  };
  for (const [label, things] of [['without things', []], ['with a character', [{ ...GUARD, x: 1, y: 1 }]]]) {
    at('labText').value = JSON.stringify({ seed: 6, level: { ...plainRoom(W), things } });
    at('labLoad').click();
    if (!await wait(() => level().width === W && state().edits === 0 && state().directives.length === 0 && (level().things ?? []).length === things.length, `${label}: the room is loaded`)) return;
    const first = JSON.stringify(level());

    const landed = await attempt(label);
    if (!landed) return;
    const spot = { x: landed.tx, y: landed.ty };
    source('edit');
    at('labUndo').click();
    if (!await wait(() => JSON.stringify(level()) === first && state().directives.length === 0 && said().startsWith('took back the ATTEMPT'), `${label}: UNDO takes the ATTEMPT back, and says so`)) return;

    paint('wall', spot);
    paint('floor', spot);
    if (!await wait(() => state().edits === 2 && tileAt(spot) === 0, `${label}: wall and floor painted where it stood`)) return;
    const painted = JSON.stringify(level());
    const again = await attempt(`${label}, again`);
    tc.assertEqual(`${label}: the same ATTEMPT lands at the same place`, JSON.stringify(landed), JSON.stringify(again));
    tc.reportCondition(`${label}: the wall is there straight after KEPT, and the room is certified`,
      tileAt(spot) === 1 && /(^| )CERTIFIED — the oracle walked \d+ step/.test(state().identity));
    source('edit');
    await wait(() => tileAt(spot) === 1 && at('editNote').textContent === 'no manual edits since the last ATTEMPT.', `${label}: …and in EDIT, where the note says what is counted`);

    const free = [{ x: 4, y: 4 }, { x: 6, y: 4 }].find((c) => c.x !== spot.x || c.y !== spot.y);
    at('labPalette').querySelector('button[data-type="wall"]').click();
    at('labUndo').click();
    if (!await wait(() => JSON.stringify(level()) === painted && state().edits === 2, `${label}: UNDO takes it back again, the two edits stay`)) return;
    at('labRedo').click();
    await wait(() => tileAt(spot) === 1 && state().edits === 0 && said().startsWith('brought back the ATTEMPT'), `${label}: REDO brings it back`);
    at('labUndo').click();
    clickCell(free);
    await wait(() => state().edits === 3 && tileAt(free) === 1 && tileAt(spot) === 0, `${label}: the next press of the armed tool goes into the room on screen`);
    const { edits, level: saved, ...rest } = JSON.parse(await download() ?? '{}');
    tc.assertEqual(`${label}: …and into the file`, `3/${JSON.stringify(level())}`, `${edits?.length}/${JSON.stringify(saved)}`);
    tc.reportCondition(`${label}: …which holds no earlier state`, !JSON.stringify(rest).includes('beforeAttempt'));
    for (let i = 0; i < 3; i += 1) at('labUndo').click();
    await wait(() => JSON.stringify(level()) === first && state().edits === 0, `${label}: three more UNDOs give the first room`);
  }
});

registerTest({
  id: ATTEMPT_ROW,
  name: 'Maze lab: UNDO takes back an ATTEMPT, then the edits before it',
  description: 'maze-lab-attempt-undo (⚖ the maintainer 2026-12-22): the hosted maze lab, single-room page, a room without things and one with a '
    + 'character. A kept ATTEMPT is taken back by UNDO and brought back by REDO; its wall stands where a wall and floor were painted '
    + 'before; the armed tool paints the room on screen afterwards; the file holds that room; more UNDOs give the first room. Frame put back.',
  testFunction: testAttemptUndo,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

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

registerTest({
  id: PAINT_ROW,
  name: 'Maze lab: a room loaded while EDIT is open is the room that is painted',
  description: 'maze-room-page-things: the hosted maze lab, single-room page, in EDIT. A preset room opened by name, a room from the box, an '
    + 'uploaded file and a room sent by the panel, and a box loaded twice: UNDO has nothing to undo, one press paints one tile as one edit, '
    + 'and Download has it once; UNDO after loading the saved file leaves its edit. Frame put back.',
  testFunction: testPaintAfterLoad,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

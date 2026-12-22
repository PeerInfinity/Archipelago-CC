// ⛓ maze-keep-rugs-characters (⚖ the maintainer 2026-12-20 and 2026-12-22) — the in-app row for A WORLD'S ROOM WITH RUGS, A CHARACTER AND AN
// OBJECT IN THE MAZE LAB: the open room and the small picture draw a rug from its own pack, a rug of a pack that isn't installed is the
// placeholder and costs nothing else, the character is drawn; and for each panel a room goes back to, CLOSE is refused while the object has
// no free tile, then goes through with it. The cases themselves are `mazeRoom/mazeCloseWaiting.test.js` and `mazeLabExtras.test.js`; the
// row shows that the page is wired. ⛔ MUTANTS: `heldForWorld` not set → the room closes; `drawRoomExtras` not called → no placeholder;
// `packArt` left out → two placeholders.
//
// ⛓ The row SETS its own state (⚖), through `inMazeLab`. No game is started.
import { registerTest } from '../testRegistry.js';
import { openLabRoomEditor } from '../../procgenLab/labRoomEditor.js';
import { LAB_DESTINATIONS } from '../../procgenCore/labProtocol.js';
import { inMazeLab } from './labMazeMechanismTests.js';

const WAIT = 20000;
const j = JSON.stringify;
const ROW = 'maze-lab-world-room-things';
/** Every floor tile of the corridor is taken; the sign stands in the nook below it. */
const ROWS = ['########', '#.......', '##.#####', '########'];
const SIGN = Object.freeze({ id: 'thing_0', x: 2, y: 2, kind: 'object', concept: 'row:object/sign', name: 'Old sign', color: '#c4c9d2', symbol: 'S', description: 'A sign.' });
const GUARD = Object.freeze({ id: 'thing_1', x: 4, y: 1, kind: 'character', concept: 'row:character/guard', name: 'Guard', color: '#12ab34', symbol: 'G', description: 'A guard.', says: 'Halt!' });
const RUG = 'furniture:terrain/rug';
const GONE = 'not-installed:terrain/rug';
const FREED = Object.freeze({ x: 4, y: 2 });

/** How many tiles of a room drawn over the canvas's whole width have this colour. */
function tilesOf(canvas, [r, g, b]) {
  const { data, width } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) n += 1;
  return n / (width / ROWS[0].length) ** 2;
}
const placeholders = (canvas) => Math.ceil(tilesOf(canvas, [255, 0, 255]) - 0.05);

const testMazeWorldRoom = (tc) => inMazeLab(tc, {
  rowId: ROW, libraryId: 'world_room', name: 'world room row: a corridor', rows: ROWS,
  item: { x: 5, y: 1, name: 'In the corridor' }, exit: { x: 7, y: 1 },
}, async ({ library, paste, clickCell, doc, ops }) => {
  const at = (id) => doc().getElementById(id);
  const set = () => doc().defaultView.__mazeLab?.set ?? null;
  const said = () => `${at('status')?.textContent} ${at('editSetNote')?.textContent}`;
  const wait = async (fn, label) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, WAIT, 50);
    tc.reportCondition(label, ok);
    if (!ok) tc.log(`${label}: "${said()}" · ${j([set()?.openRoom, ops(), [...doc().querySelectorAll('canvas')].map((c) => [c.id, c.width, c.height, placeholders(c)])])}`, 'warn');
    return ok;
  };
  const paint = (type, { x, y }) => {
    at('labSetPalette').querySelector(`button[data-type="${type}"]`).click();
    clickCell(x, y);
  };
  const { stampLibraryIdentity } = await import(/* @vite-ignore */ new URL('./modules/procgenPipeline/regionLibraryValidator.js', document.baseURI).href);
  const [entry] = library.entries;
  const record = stampLibraryIdentity({
    ...structuredClone(library), // the stamp writes into the document it is given
    entries: [{
      ...entry,
      payload: { ...entry.payload, tileKinds: [{ x: 2, y: 1, kind: RUG }, { x: 3, y: 1, kind: GONE }, { x: 6, y: 1, kind: RUG }], things: [SIGN, GUARD] },
    }],
  });
  if (!await paste(library, 'the SET arm holds the one-room library')) return;

  for (const destination of LAB_DESTINATIONS) {
    const got = [];
    const handle = openLabRoomEditor({
      page: 'maze', arm: 'set', room: 0, record, bus: tc.eventBus, destination,
      onSave: (saved) => got.push(saved), onLeft: () => got.push('left'), onRefused: (why) => got.push(why),
    });
    try {
      if (!await wait(() => set()?.openRoom === 0 && handle.isOpen(), `${destination}: its room is open`)) return;
      await wait(() => placeholders(at('canvas')) === 1, 'the rugs have their picture; the one of a pack that isn\'t installed is the placeholder');
      await wait(() => placeholders(at('editSetOverview')) === 1, '…and so has the small picture, drawn again when the pack is there');
      tc.reportCondition('the character is drawn', tilesOf(at('canvas'), [0x12, 0xab, 0x34]) > 0);

      paint('wall', SIGN);
      if (!await wait(() => ops() === 1, 'a wall is built on the sign, the last free tile')) return;
      at('editRoomClose').click();
      const why = `Room 0 ("${entry.entry_id}") was not closed, and your edits are still open. No free tile is left for "Old sign". Free a floor tile first.`;
      await wait(() => said().includes(why), 'CLOSE is refused, with the sentence');
      tc.assertEqual('…the room is still open with its edit, and the panel still waits', j([0, 1, 0]), j([set().openRoom, ops(), got.length]));

      paint('floor', FREED);
      if (!await wait(() => ops() === 2, 'a floor tile is freed')) return;
      at('editRoomClose').click();
      if (!await wait(() => got.length === 1, 'CLOSE reaches the panel')) return;
      const { things } = (got[0].library ?? got[0]).entries?.[0]?.payload ?? {};
      tc.assertEqual('…with the sign on the free tile and the character where it was', j([[SIGN.name, FREED.x, FREED.y], [GUARD.name, GUARD.x, GUARD.y]]),
        j(things?.map((t) => [t.name, t.x, t.y])));
    } finally {
      handle.close?.();
    }
  }
});

registerTest({
  id: ROW,
  name: 'Maze lab: a world\'s room with rugs, a character and an object is drawn, and is not closed while the object has no free tile',
  description: 'maze-keep-rugs-characters (⚖ the maintainer 2026-12-20 and 2026-12-22): the hosted maze lab on the row\'s own database (asserted '
    + 'absent). For the Procgen Pipeline and the APWorld Editor in turn: a room with two rugs of an installed pack, one of a pack that isn\'t '
    + 'installed, a character and an object is open and drawn, also in the small picture; a wall on the last free tile keeps CLOSE from going '
    + 'through, with the sentence; a freed tile lets it through with both. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeWorldRoom,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

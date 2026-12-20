// ⛓ F6 lab-maze-hazards — the in-app row for THE LAB'S TOOL "PLACE WHERE BLOCKS SINK": the hosted maze lab, on the row's OWN
// database (asserted absent at the start). A one-room library, a corridor with a corner, then a location and one exit. A block pushed
// into the corner shuts it; with the corner a place where blocks sink, the corridor exports as it did empty. The tool refuses the entrance
// (T21) and marks its tile on the canvas. CLOSE, REPORT; the library read back from the database holds both and exports the same.
// Both erased: the room's payload is the one the row pasted (⚖ the maintainer 2817a95a, 2026-12-20).
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after that file's rows.
import { registerTest } from '../testRegistry.js';
import { inMazeLab } from './labMazeMechanismTests.js';

const ROW_ID = 'maze-lab-sink-tool';
const WAIT = 20000;
const BLOCK = Object.freeze({ x: 3, y: 1 });
const SINK = Object.freeze({ x: 4, y: 1 });
const ROWS = Object.freeze(['#######', '#....##', '####...', '#######']);
const SIZE = Object.freeze({ width: ROWS[0].length, height: ROWS.length });
const json = (v) => JSON.stringify(v);
/** ⛓ The library database stores a document with its keys sorted: compare read-backs key-sorted. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

const testMazeLabSinkTool = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'sink_tool', name: 'F6 sink row: a corridor with a corner', rows: ROWS,
  item: { x: 5, y: 2, name: 'Past the block' }, exit: { x: 6, y: 2 }, longest: 6,
}, async ({ library, paste, reportRules, openRoom, closeRoom, arm, clickCell, says, doc, ops }) => {
  const { COLORS } = await import(/* @vite-ignore */ new URL('./modules/mazeRoom/mazeRoomRender.js', document.baseURI).href);
  const regionsOf = (r) => json(r.rules?.regions ?? null);
  /** The canvas's colour inside a tile's square, beside the arrow. */
  const colourOf = ({ x, y }) => {
    const canvas = doc().getElementById('canvas');
    const at = (c, size, cells) => Math.floor(((c + 0.7) * size) / cells);
    const [r, g, b] = canvas.getContext('2d').getImageData(at(x, canvas.width, SIZE.width), at(y, canvas.height, SIZE.height), 1, 1).data;
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  };
  const palette = (type) => doc().querySelector(`#labSetPalette button[data-type="${type}"]`)?.click();
  const opsAre = async (n, label) => {
    const ok = await tc.pollForCondition(() => ops() === n, label, WAIT, 50);
    tc.assertEqual(label, n, ok ? n : ops());
  };

  // ── 1. the corridor as pasted ──
  if (!await paste(library, 'the SET arm holds the one-room library')) return;
  const plain = await reportRules('plain');
  tc.reportCondition('the plain corridor exports its location', regionsOf(plain).includes('Past the block'));

  // ── 2. the place where blocks sink, then the block ──
  if (!await openRoom('author')) return;
  arm('hazardSink');
  clickCell(1, 1);
  await says('not on the entrance (T21)', 'Tile already holds an exit, the entrance or an entity; erase it first.');
  tc.assertEqual('…and nothing was placed', 0, ops());
  tc.reportCondition('the tile has no marker yet', colourOf(SINK) !== COLORS.blockSink);
  clickCell(SINK.x, SINK.y);
  await says('the tile is a place where blocks sink', `Blocks now sink at (${SINK.x},${SINK.y}).`);
  tc.reportCondition('…and the canvas marks it', !!await tc.pollForCondition(() => colourOf(SINK) === COLORS.blockSink, 'the marker is on the canvas', WAIT, 50));
  palette('block');
  clickCell(BLOCK.x, BLOCK.y);
  await opsAre(2, 'two room ops');
  await closeRoom('author');
  const full = await reportRules('authored');
  tc.assertEqual('the block sinks on its way, so the corridor exports as it did empty', regionsOf(plain), regionsOf(full));
  const kept = full.library?.entries?.[0]?.payload ?? null;
  tc.assertEqual('the saved room holds the place and the block', json([[{ ...SINK }], [{ ...BLOCK }]]),
    json([kept?.block_sinks ?? null, (kept?.blocks ?? []).map(({ x, y }) => ({ x, y }))]));

  // ── 3. reloaded: the saved library pasted again exports the same ──
  if (!full.library || !await paste(full.library, 'the SET arm holds the saved library')) return;
  const reloaded = await reportRules('reloaded');
  tc.assertEqual('the reloaded library exports the same regions', regionsOf(full), regionsOf(reloaded));

  // ── 4. the place erased: the block shuts the corridor ──
  if (!await openRoom('erase the place')) return;
  palette('erase');
  clickCell(SINK.x, SINK.y);
  await says('the place is gone', `Blocks no longer sink at (${SINK.x},${SINK.y}).`);
  await closeRoom('erase the place');
  const shut = await reportRules('shut');
  tc.reportCondition('without it the rules change', regionsOf(shut) !== regionsOf(plain));

  // ── 5. the block erased too: the room is the one that was pasted ──
  if (!await openRoom('erase the block')) return;
  palette('erase');
  clickCell(BLOCK.x, BLOCK.y);
  await opsAre(1, 'the block is erased');
  await closeRoom('erase the block');
  const erased = await reportRules('erased');
  tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(plain.library?.entries?.[0]?.payload ?? null)),
    json(sorted(erased.library?.entries?.[0]?.payload ?? null)));
  tc.assertEqual('…and exports the same regions', regionsOf(plain), regionsOf(erased));
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab: a place where blocks sink, authored with its tool in the corner of a corridor that a block would shut, marked, saved, reloaded, exported; erased, the room is as it was',
  description: 'F6 lab-maze-hazards (⚖ the maintainer 2817a95a): the hosted maze lab on the row\'s own database (asserted absent). A one-room '
    + 'corridor with a corner: the tool refuses the entrance (T21), makes the corner a place where blocks sink and the canvas marks it; a block is put before '
    + 'it. CLOSE, REPORT: the corridor exports as it did empty; the library read back and pasted again exports the same; the place erased, '
    + 'the rules change; the block erased too, the saved room equals the plain one. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabSinkTool,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

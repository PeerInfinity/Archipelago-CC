// ⛓ F6 lab-maze-hazards — the in-app row for THE LAB'S TOOL "PLACE WHERE BLOCKS SINK": the hosted maze lab, on the row's OWN
// database (asserted absent at the start). A one-room library, a corridor with a corner, then a location and one exit. A block pushed
// into the corner shuts it; with the corner a place where blocks sink, the corridor exports as it did empty. The tool refuses the entrance
// (T21) and marks its tile on the canvas. CLOSE, REPORT; the library read back from the database holds both and exports the same.
// Both erased: the room's payload is the one the row pasted (⚖ the maintainer 2817a95a, 2026-12-20).
//
// ⛓ The row SETS its own state (⚖), through `labMazeMechanismTests.inMazeLab`. Registered right after that file's rows.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';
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

// ⛓ F6 lab-maze-pull-tool — the in-app row for THE LAB'S TOOL "TRAP THAT PULLS YOU IN" (⚖ the maintainer 2817a95a, questions 2 and 3 (a)):
// the hosted maze lab, on the row's OWN database (asserted absent at the start). A one-room corridor with a pocket below it. The tool
// refuses a click with no item chosen; with "Dark Suit" typed through "Other item…" a click in the pocket places the trap and selects
// it (its first tiles derived), and a click on one of its tiles takes that tile out. CLOSE, REPORT: the export refuses the room by
// the trap's own sentence and rules.json stays shut; the library read back holds the trap and its record, and pasted again refuses the
// same. Erased: the room's payload is the one the row pasted, and it exports as before.
const PULL_ROW_ID = 'maze-lab-pull-tool';
const PULL_ROWS = Object.freeze(['#########', '#........', '#...#####', '#########']);
const TRAP = Object.freeze({ x: 2, y: 2 });
const TAKEN_OUT = Object.freeze({ x: 4, y: 1 });
const SUIT = 'Dark Suit';
const REFUSES = 'being pulled in can leave the player stuck';

const testMazeLabPullTool = (tc) => inMazeLab(tc, {
  rowId: PULL_ROW_ID, libraryId: 'pull_tool', name: 'F6 pull row: a corridor with a pocket', rows: PULL_ROWS,
  item: { x: 6, y: 1, name: 'Down the corridor' }, exit: { x: 8, y: 1 },
}, async ({ library, paste, reportRules, openRoom, closeRoom, arm, pick, field, change, clickCell, says, doc, ops }) => {
  const regionsOf = (r) => json(r.rules?.regions ?? null);
  const palette = (type) => doc().querySelector(`#labSetPalette button[data-type="${type}"]`)?.click();
  const boxText = () => doc()?.getElementById('labSetFeatureTools')?.textContent ?? '';
  const payloadOf = (r) => r.library?.entries?.[0]?.payload ?? null;

  // ── 1. the corridor as pasted ──
  if (!await paste(library, 'the SET arm holds the one-room library')) return;
  const plain = await reportRules('plain');
  tc.reportCondition('the plain corridor exports its location', regionsOf(plain).includes('Down the corridor'));

  // ── 2. the trap: refused with no item, placed with one, a tile taken out ──
  if (!await openRoom('author')) return;
  arm('hazardPull');
  clickCell(TRAP.x, TRAP.y);
  await says('no item chosen', 'Choose the item that lets the trap pull you in first.');
  tc.assertEqual('…and nothing was placed', 0, ops());
  tc.reportCondition('"Pulls you in with" offers "Other item…"', pick('pullItem', 'Other item…'));
  const other = field('pullItemOther');
  tc.reportCondition('…which opens a text box', !!other && !other.hidden);
  if (!other) return;
  other.value = SUIT;
  change(other);
  clickCell(TRAP.x, TRAP.y);
  await says('the trap is placed', `Placed a trap that pulls you in at (${TRAP.x},${TRAP.y}). It works while you have ${SUIT}. `
    + 'The room\'s rules can only be exported with a hand rule for this trap.');
  tc.reportCondition('…and selected: the form says what a click on a tile does',
    !!await tc.pollForCondition(() => boxText().includes('Click a tile to add it to the trap, or to take it out.'), 'the hint shows', WAIT, 50));
  clickCell(TAKEN_OUT.x, TAKEN_OUT.y);
  await says('a tile is taken out', `The trap no longer pulls you in from (${TAKEN_OUT.x},${TAKEN_OUT.y}).`);
  tc.assertEqual('two room ops', 2, ops());
  await closeRoom('author');

  // ── 3. the export refuses by the trap's own sentence; the saved room holds the trap and its record ──
  const authored = await reportRules('authored', { refuses: REFUSES });
  const kept = payloadOf(authored);
  const pull = kept?.pulls?.[0] ?? null;
  tc.assertEqual('the saved room holds one trap, on its tile', json([1, TRAP.x, TRAP.y]), json([kept?.pulls?.length ?? 0, pull?.x, pull?.y]));
  const from = new Set((pull?.from ?? []).map(({ x, y }) => `${x},${y}`));
  tc.reportCondition('…its tiles without the one taken out', from.size > 0 && !from.has(`${TAKEN_OUT.x},${TAKEN_OUT.y}`));
  tc.assertEqual('…and its record asks for the item', json(sorted({ rule: 'Has', args: { item_name: SUIT } })),
    json(sorted(kept?.obstacleLib?.[pull?.gate]?.clear_rule ?? null)));

  // ── 4. reloaded: the saved library pasted again refuses the same ──
  if (!authored.library || !await paste(authored.library, 'the SET arm holds the saved library')) return;
  await reportRules('reloaded', { refuses: REFUSES });

  // ── 5. erased: the room is the one that was pasted ──
  if (!await openRoom('erase the trap')) return;
  palette('erase');
  clickCell(TRAP.x, TRAP.y);
  await says('the trap is gone', `Erased trap that pulls you in at (${TRAP.x},${TRAP.y}).`);
  await closeRoom('erase the trap');
  const erased = await reportRules('erased');
  tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(payloadOf(plain))), json(sorted(payloadOf(erased))));
  tc.assertEqual('…and exports the same regions', regionsOf(plain), regionsOf(erased));
});

registerTest({
  id: PULL_ROW_ID,
  name: 'Maze lab: a trap that pulls you in, authored with its tool in a corridor\'s pocket, a tile taken out, refused at export, saved, reloaded; erased, the room is as it was',
  description: 'F6 lab-maze-pull-tool (⚖ the maintainer 2817a95a): the hosted maze lab on the row\'s own database (asserted absent). A one-room '
    + 'corridor with a pocket: the tool refuses with no item chosen; with "Dark Suit" typed it places the trap, selects it, and a click takes one of its '
    + 'tiles out. CLOSE, REPORT: the export refuses the room by the trap\'s sentence and rules.json stays shut; the saved room holds the trap and its '
    + 'record, and pasted again refuses the same; the trap erased, the saved room equals the plain one and exports the same. Frame put back; world '
    + 'reloaded; database deleted.',
  testFunction: testMazeLabPullTool,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ F6 lab-maze-pull-tool — the in-app row for A TRAP AUTHORED THROUGH THE APWORLD EDITOR in a room whose items the check after a save
// can't list: `YellowCastle` of procgen_topdown AP_1. Edit ▸, the tool places a trap on open floor, CLOSE: the save lands as one edit, the
// room in the document holds the trap, and the sentence that the rules could not be checked stands alone (⚖ the maintainer 2026-12-20).
// Undo takes the sentence and the trap away.
const UNCHECKED_ROW_ID = 'maze-lab-pull-tool-rules-not-checked';
const UNCHECKED_PRESET = './presets/procgen_topdown/AP_1/AP_1_rules.json';
const UNCHECKED_ROOM = 'YellowCastle';
const UNCHECKED_TRAP = Object.freeze({ x: 5, y: 1 });
const UNCHECKED_ITEM = 'Sword';
/** ⚖ the maintainer 2026-12-20, word for word. */
const NOT_CHECKED_LINE = `The rules of "${UNCHECKED_ROOM}" could not be checked against the edited room.`;
const HUB = '.apworld-editor-panel';

async function testMazeLabPullToolNotChecked(tc) {
  const dbName = dbNameOf(UNCHECKED_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  const lines = () => [...document.querySelectorAll(`${HUB} .apworld-save-warnings > div`)].map((d) => d.textContent);
  try {
    clearCaches();
    await startRowDb(tc, dbName);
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

    // ── 1. the APWorld Editor holds the world; Edit ▸ opens the room in the lab ──
    await ctx.loadRulesPath(UNCHECKED_PRESET);
    await tc.stateManager.pingWorker?.(`${UNCHECKED_ROW_ID}-load`, 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' }, 'tests');
    const hub = await tc.pollForValue(() => {
      const p = document.querySelector(HUB)?.__panel;
      return p?.rulesDoc?.preset_sidecars?.['1']?.[UNCHECKED_ROOM]?.substrate === 'maze' ? p : null;
    }, 'the APWorld Editor holds the document', WAIT, 100);
    tc.reportCondition('the APWorld Editor holds the document', !!hub);
    if (!hub) return tc.getOverallResult();
    const select = document.querySelector(`${HUB} .apworld-player-select`);
    if (select && select.value !== '1') { select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); }
    const pullsNow = () => hub.rulesDoc.preset_sidecars['1'][UNCHECKED_ROOM].playable_payload.pulls ?? [];
    const room = hub.rulesDoc.preset_sidecars['1'][UNCHECKED_ROOM].playable_payload;
    tc.assertEqual('premise: the room has no trap that pulls', 0, pullsNow().length);
    const opsBefore = hub.session.ops().length;
    hub._selectTab('regions');
    const btn = await tc.pollForValue(() => document.querySelector(
      `${HUB} .apworld-region-block[data-region-name="${UNCHECKED_ROOM}"] .apworld-edit-room`), `${UNCHECKED_ROOM}'s Edit ▸`, WAIT, 100);
    tc.reportCondition(`${UNCHECKED_ROOM}'s Edit ▸ is offered`, !!btn && !btn.disabled);
    btn?.click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true && S()?.openRoomOps === 0,
      'the lab has the room open', WAIT, 100);
    tc.reportCondition('the lab has the room open', !!opened);
    if (!opened) return tc.getOverallResult();

    // ── 2. the trap, placed with the tool ──
    const field = (name) => doc()?.querySelector(`#labSetFeatureTools [data-feature="${name}"]`) ?? null;
    const change = (el) => el.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    doc().querySelector('#labSetFeatureTools button[data-feature="hazardPull"]')?.click();
    const items = await tc.pollForValue(() => field('pullItem'), 'the tool\'s item field', WAIT, 50);
    const otherItem = [...(items?.options ?? [])].find((o) => o.textContent === 'Other item…');
    tc.reportCondition('"Pulls you in with" offers "Other item…"', !!otherItem);
    if (!otherItem) return tc.getOverallResult();
    items.value = otherItem.value;
    change(items);
    const other = field('pullItemOther');
    other.value = UNCHECKED_ITEM;
    change(other);
    const canvas = doc().getElementById('canvas');
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true, clientX: r.left + ((UNCHECKED_TRAP.x + 0.5) * r.width) / room.width, clientY: r.top + ((UNCHECKED_TRAP.y + 0.5) * r.height) / room.height,
    }));
    const placed = await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the trap is placed', WAIT, 50);
    tc.reportCondition('the trap is placed, as one edit of the room', !!placed);
    if (!placed) return tc.getOverallResult();

    // ── 3. CLOSE: saved, and the editor says that it could not check the rules ──
    doc().getElementById('editRoomClose').click();
    const landed = await tc.pollForCondition(() => hub.session.ops().length === opsBefore + 1, 'the save landed as one edit', WAIT, 20);
    tc.reportCondition('CLOSE saved the room as ONE edit', !!landed);
    if (!landed) return tc.getOverallResult();
    tc.assertEqual('the world\'s room holds the trap', json([{ ...UNCHECKED_TRAP }]), json(pullsNow().map(({ x, y }) => ({ x, y }))));
    const said = await tc.pollForValue(() => (lines().length ? lines() : null), 'the check of the saved room answered', WAIT, 50);
    tc.assertEqual('the rules could not be checked, word for word, alone', json([NOT_CHECKED_LINE]), json(said));

    // ── 4. Undo ──
    document.querySelector(`${HUB} .apworld-undo`)?.click();
    tc.assertEqual('Undo takes the sentence away', json([]), json(lines()));
    tc.assertEqual('…and the trap', 0, pullsNow().length);
  } catch (e) {
    tc.reportCondition(`the row ran without throwing: ${e.message}`, false);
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
  id: UNCHECKED_ROW_ID,
  name: 'APWorld Editor: a trap that pulls you in, placed with the maze lab\'s tool in a room the check cannot read; after CLOSE the editor says that the rules could not be checked',
  description: 'F6 lab-maze-pull-tool (⚖ the maintainer 2026-12-20): procgen_topdown AP_1 in the APWorld Editor; Edit ▸ on YellowCastle, the tool places a trap, '
    + 'CLOSE saves the room as one edit, and the sentence that its rules could not be checked stands alone; Undo takes the sentence and the trap away. '
    + 'The lab frame is put back, the world reloaded, the database deleted.',
  testFunction: testMazeLabPullToolNotChecked,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// edit-room-warn (⚖ the maintainer 2026-12-20) — the in-app row for THE WARNINGS AFTER A ROOM IS SAVED, through the real
// editor, the real maze lab frame and the real worker.
//
// `omsi_substrate_test` is loaded in the APWorld Editor. Its room `region_1_0` has a door on each side of its entrance.
// Edit ▸, one wall painted in the lab, CLOSE: the wall cuts the way from the far door to `exit_0`, which the entrance
// still has, so the rule warning names that exit. Undo takes the line away. Edit ▸ again, a wall beside the entrance:
// nobody gets through to the goal any more, so the goal line stands alone. Undo; the row gives the room a gate on a rule
// the check can't read, on the far door's way. Edit ▸, a wall before `exit_1`, whose rule the save closes with it: the
// check can't tell whether `exit_0`'s rule still fits, so the sentence that the rules could not be checked stands alone, until the next change.
//
// At the end (lab-erased-stays-erased, ⚖ the maintainer 2026-12-24): a block placed in one visit is there in the next, and can be erased.
//
// ⛓ While the answer is on its way the row types into a field of the Regions tab and scrolls it: both must stay.
// ⛓ The row SETS its own state (⚖): the lab frame on the row's OWN library database (deleted at the end), the frame put
//   back, the world before it reloaded.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';

const ROW_ID = 'apworld-edit-room-warns-after-the-save';
const WAIT = 20000;
const PRESET = './presets/omsi_substrate_test/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const ROOM = 'region_1_0';
/** In this room: one tile on the far door's way to `exit_0`; one beside the entrance that everybody passes. */
const CUTS_THE_FAR_DOOR = { x: 1, y: 1 };
const CUTS_THE_GOAL = { x: 3, y: 3 };
/** On the far door's way, for the gate; and the only way past `exit_0` to `exit_1` (the save closes that rule itself). */
const GATE_AT = { x: 2, y: 1 };
const CUTS_EXIT_1 = { x: 5, y: 4 };
/** A game's own helper, as the top-down worlds place it: no reader of rules can decide it. */
const UNREADABLE = { rule: 'can_use_bombs', _original_ast_type: 'helper', _converted_from_ast: true };
/** ⚖ the maintainer 2026-12-20, word for word. */
const RULE_LINE = '⚠ The edited room does not fit the rules of "region_1_0". They promise more than the room allows for: '
  + 'exit "exit_0". Undo, edit the room again, or change the rules.';
const GOAL_LINE = '⚠ By its rules, this world can\'t be won any more.';
const NOT_CHECKED_LINE = 'The rules of "region_1_0" could not be checked against the edited room.';
const HUB = '.apworld-editor-panel';
const json = (v) => JSON.stringify(v);
const lines = () => [...document.querySelectorAll(`${HUB} .apworld-save-warnings > div`)].map((d) => d.textContent);

async function testApworldEditRoomWarnsAfterTheSave(tc) {
  const dbName = dbNameOf(ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const S = () => win()?.__mazeLab?.set ?? null;
  const showHub = () => tc.eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' }, 'tests');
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

    // ── the APWorld Editor holds the world ──
    await ctx.loadRulesPath(PRESET);
    await tc.stateManager.pingWorker?.(`${ROW_ID}-load`, 5000);
    showHub();
    const hub = await tc.pollForValue(() => {
      const p = document.querySelector(HUB)?.__panel;
      return p?.rulesDoc?.preset_sidecars?.['1']?.[ROOM]?.substrate === 'maze' ? p : null;
    }, 'the APWorld Editor holds the document', WAIT, 100);
    tc.reportCondition('the APWorld Editor holds the document', !!hub);
    if (!hub) return tc.getOverallResult();
    const select = document.querySelector(`${HUB} .apworld-player-select`);
    if (select && select.value !== '1') { select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); }
    const room = hub.rulesDoc.preset_sidecars['1'][ROOM].playable_payload;
    tc.assertEqual('premise: the four tiles are floor in the room', '0/0/0/0',
      [CUTS_THE_FAR_DOOR, CUTS_THE_GOAL, GATE_AT, CUTS_EXIT_1].map((c) => room.tiles[c.y * room.width + c.x]).join('/'));

    /** Edit ▸, one press in the lab with a brush of its palette, CLOSE, and the op has landed in the editor. */
    const saveWith = async (brush, cell, says = null) => {
      const ops = hub.session.ops().length;
      showHub();
      hub._selectTab('regions');
      const btn = await tc.pollForValue(() => document.querySelector(
        `${HUB} .apworld-region-block[data-region-name="${ROOM}"] .apworld-edit-room`), `${ROOM}'s Edit ▸`, WAIT, 100);
      tc.reportCondition(`${ROOM}'s Edit ▸ is offered`, !!btn && !btn.disabled);
      btn?.click();
      const opened = await tc.pollForCondition(() => S()?.openRoom === 0 && S()?.mounted === true && S()?.openRoomOps === 0,
        'the lab has the room open', WAIT, 100);
      tc.reportCondition('the lab has the room open', !!opened);
      if (!opened) return false;
      doc().querySelector(`#labSetPalette button[data-type="${brush}"]`)?.click();
      const canvas = doc().getElementById('canvas');
      const r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new (win().MouseEvent)('click', {
        bubbles: true, clientX: r.left + ((cell.x + 0.5) * r.width) / room.width, clientY: r.top + ((cell.y + 0.5) * r.height) / room.height,
      }));
      const edited = await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the room took one edit', WAIT, 50);
      tc.reportCondition(`one press of ${brush} at (${cell.x}, ${cell.y})`, !!edited);
      if (!edited) return false;
      if (says) tc.reportCondition(`the lab says "${says}"`, !!await tc.pollForCondition(() => doc().getElementById('status').textContent.includes(says), says, WAIT, 50));
      doc().getElementById('editRoomClose').click();
      const landed = await tc.pollForCondition(() => hub.session.ops().length === ops + 1, 'the save landed as one edit', WAIT, 20);
      tc.reportCondition('CLOSE saved the room as ONE edit', !!landed);
      return landed;
    };
    const saveWithWall = (cell) => saveWith('wall', cell);
    const warned = () => tc.pollForValue(() => (lines().length ? lines() : null), 'the check of the saved room answered', WAIT, 50);

    // ── 1. the far door's way is cut: the rule warning, and nothing else on the page moves ──
    if (!await saveWithWall(CUTS_THE_FAR_DOOR)) return tc.getOverallResult();
    tc.assertEqual('no line yet: the check runs beside the page', json([]), json(lines()));
    showHub();
    const field = [...hub.scrollContainer.querySelectorAll('input')].find((i) => i.type === 'text' || i.type === '');
    const scrolls = hub.scrollContainer.scrollHeight > hub.scrollContainer.clientHeight + 20;
    field?.focus({ preventScroll: true });
    if (field) field.value = 'half typed';
    hub.scrollContainer.scrollTop = 20;
    const at = hub.scrollContainer.scrollTop;
    tc.assertEqual('…still none when the field has its text', json([]), json(lines()));
    const status = hub.statusLabel.textContent;
    const first = await warned();
    tc.assertEqual('the rule warning, word for word, alone', json([RULE_LINE]), json(first));
    tc.reportCondition('a field being typed in keeps its node, its text and the focus',
      !!field && field.isConnected && field.value === 'half typed' && document.activeElement === field);
    tc.reportCondition(`the page stays where it was scrolled to (${at}${scrolls ? '' : ', it does not scroll here'})`,
      hub.scrollContainer.scrollTop === at);
    tc.assertEqual('the status text is unchanged', status, hub.statusLabel.textContent);
    const [lineBox, statusBox] = [hub.saveWarnings, hub.statusLabel].map((el) => el.getBoundingClientRect());
    tc.reportCondition('the line stands directly under the status text', lineBox.height > 0 && Math.abs(lineBox.top - statusBox.bottom) < 2);

    // ── 2. Undo takes it away ──
    document.querySelector(`${HUB} .apworld-undo`)?.click();
    tc.assertEqual('Undo takes the line away', json([]), json(lines()));

    // ── 3. nobody gets to the goal any more ──
    if (!await saveWithWall(CUTS_THE_GOAL)) return tc.getOverallResult();
    tc.assertEqual('the goal line, word for word, alone', json([GOAL_LINE]), json(await warned()));
    document.querySelector(`${HUB} .apworld-undo`)?.click();

    // ── 4. a gate the check can't read: it says so, until the next change ──
    const gated = structuredClone(room);
    gated.obstacles.push({ ...GATE_AT, id: 'logic_gate_0' });
    gated.obstacleLib.logic_gate_0 = {
      name: 'Logic Gate', id: 'logic_gate_0', clear_set_type: 'rule', clear_rule: UNREADABLE,
      color: '#b06eb8', display: { mode: 'tree' }, feature: 'logic_gate',
    };
    hub._applyOp({
      op: 'replace-region-sidecar', player: '1', region: ROOM, payload: gated,
      rules: { exits: { exit_0: { rule: 'True_' }, exit_1: UNREADABLE }, locations: {} },
    });
    tc.assertEqual('the room has its gate', 1, hub.rulesDoc.preset_sidecars['1'][ROOM].playable_payload.obstacles.length);
    if (!await saveWithWall(CUTS_EXIT_1)) return tc.getOverallResult();
    tc.assertEqual('the rules could not be checked, word for word, alone', json([NOT_CHECKED_LINE]), json(await warned()));
    // CLOSE leaves the lab in front, and a hidden panel has no boxes to measure
    showHub();
    await tc.pollForCondition(() => hub.saveWarnings.getBoundingClientRect().height > 0, 'the editor is in front again', WAIT, 50);
    const [saidBox, underBox] = [hub.saveWarnings, hub.statusLabel].map((el) => el.getBoundingClientRect());
    tc.log(`the sentence: top ${saidBox.top}, height ${saidBox.height}; the status text: bottom ${underBox.bottom}`);
    tc.reportCondition('the sentence stands directly under the status text', saidBox.height > 0 && Math.abs(saidBox.top - underBox.bottom) < 2);
    hub._applyOp({ op: 'set-key', key: 'game_name', value: 'the next change' });
    tc.assertEqual('the next change landed', 'the next change', hub.rulesDoc.game_name);
    tc.assertEqual('the next change takes the sentence away', json([]), json(lines()));

    // ── 5. the lab shows what an earlier visit placed: a second block keeps the first, and the first can be erased ──
    for (let n = hub.session.ops().length; n > 0; n -= 1) document.querySelector(`${HUB} .apworld-undo`)?.click();
    tc.assertEqual('premise: the world is as it was loaded', 0, hub.session.ops().length);
    const blocks = () => json((hub.rulesDoc.preset_sidecars['1'][ROOM].playable_payload.blocks ?? []).map((b) => [b.x, b.y]));
    const [one, two] = [CUTS_THE_FAR_DOOR, GATE_AT];
    if (!await saveWith('block', one)) return tc.getOverallResult();
    tc.assertEqual('the room has the block', json([[one.x, one.y]]), blocks());
    if (!await saveWith('block', two)) return tc.getOverallResult();
    tc.assertEqual('a second one, a visit later: the first is still there', json([[one.x, one.y], [two.x, two.y]]), blocks());
    if (!await saveWith('erase', one, `Erased block at (${one.x},${one.y}).`)) return tc.getOverallResult();
    tc.assertEqual('the first one, erased a visit later, is gone', json([[two.x, two.y]]), blocks());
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
  id: ROW_ID,
  name: 'APWorld Editor: after Edit ▸, CLOSE it says which rules the room does not fit, and when the world is lost; Edit ▸ again shows what was placed',
  description: 'edit-room-warn: omsi_substrate_test in the APWorld Editor; a wall painted in the real maze lab cuts the far '
    + 'door\'s way to an exit, and after CLOSE the worker\'s answer names that exit in a line of its own while a field being '
    + 'typed in keeps its text, focus and scroll position; Undo takes the line away; a second wall cuts the way to the '
    + 'goal, and the goal line stands alone; behind a gate whose rule the check cannot read it says that the rules could '
    + 'not be checked, until the next change. A block placed in one visit is kept when a second is placed in the next, and is '
    + 'erased in the one after. The lab frame is put back and the world reloaded.',
  testFunction: testApworldEditRoomWarnsAfterTheSave,
  category: 'apworldEditor',
  enabled: false, // off by default — runs only in the test-substrates mode
});

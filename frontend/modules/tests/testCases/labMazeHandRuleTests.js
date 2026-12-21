// ⛓ F7 lab-maze-hand-rules — the in-app row for THE LAB'S HAND RULE TOOL: the hosted maze lab, on the row's OWN
// database (asserted absent at the start). A one-room library holding an always-armed arrow trap in a maze-native,
// path-mode room (`HAND_RULE_FIXTURES.trap_false_verified`'s room without its hand rule, its exit moved onto the east
// edge so the lab can edit it): the Hand rule tool, armed, takes a click on the trap's lane cell and opens a NEW hand
// rule covering the trap's row and its `trapLib` entry; Save writes it (ONE `replace-room`), the worker's badge goes
// Checking… → Verified, and the save lands in the library. The library read back from the database is pasted again
// (the reload): its list row is Verified, REPORT + rules.json carry `provenance["1"].hand_rules` = verified and no S15
// note. Then the same hand rule is edited to Has('Progressive Shield'): the badge goes Looser than the room, the export
// still writes a file, its verdict is looser, the REPORT carries the `hand_rule_looser` note, and the S15 note reads
// `1 hand rule in this export is LOOSER than the room. It is listed in the report.`
//
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back on its boot `src`,
//   the world reloaded. Registered after `labMazeLibraryTests` (the lab door-set rows come first) and before
//   `solverRouteTilesTests` (LAST) in testDiscovery / init-bundled.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { goneWithEditsText } from '../../procgenCore/setRoomTexts.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb, withLibrary } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-hand-rule-trap';
const WAIT = 20000;
const S2 = 'Click a lock, trap or pull that blocks the rules export, then type what crossing it needs. The export checks your rule against the room.';
const S15_LOOSER = '1 hand rule in this export is LOOSER than the room. It is listed in the report.';
/** The hand rule's cell: the trap's first lane cell (the room's location). */
const AT = Object.freeze({ x: 3, y: 1 });

const appUrl = (rel) => new URL(rel, document.baseURI).href;
const json = (v) => JSON.stringify(v);
/** ⛓ The library database stores a document with its keys SORTED (content addressing): compare read-backs key-sorted. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

async function testMazeLabHandRuleTrap(tc) {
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
  const H = () => S()?.handRules ?? null;
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  try {
    const [{ HAND_RULE_FIXTURES, oneRoomLibrary }, { stampLibraryIdentity }, { memberReadsOf }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenCore/labSetList.js')),
    ]);

    // ── the room: the fixture's, without its hand rule, its exit on the east edge (an edge exit the lab can edit) ──
    const payload = structuredClone(HAND_RULE_FIXTURES.trap_false_verified.payload);
    const fixtureRule = payload.hand_rules[0];
    delete payload.hand_rules;
    payload.tiles[1 * payload.width + (payload.width - 1)] = 0;
    payload.exits = [{ exit_id: 'exit_0', x: payload.width - 1, y: 1, side: 'E' }];
    const SIZE = { width: payload.width, height: payload.height };
    const library = stampLibraryIdentity({ ...oneRoomLibrary('hand_rule_trap', payload), name: 'F7 hand rule row: an always-armed arrow trap' });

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
    const savedLibraryOf = (saved) => (saved ? withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(saved.entry_id);
      for (const { ref } of memberReadsOf(got?.entry ?? got)) {
        const d = await lib.get(ref);
        if (d.status === 'held' && Array.isArray(d.doc?.entries)) return d.doc;
      }
      return null;
    }) : null);
    const clickCell = (x, y) => {
      const canvas = doc().getElementById('canvas');
      const r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new (win().MouseEvent)('click', {
        bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / SIZE.width, clientY: r.top + ((y + 0.5) * r.height) / SIZE.height,
      }));
    };
    const toolBox = () => doc()?.getElementById('labSetHandRuleTool');
    const q = (sel) => toolBox()?.querySelector(sel) ?? null;
    const openRoom = async () => {
      doc().getElementById('editSetRowOpen_0').click();
      const ok = await tc.pollForCondition(() => S()?.openRoom === 0, 'room 0 opens', WAIT, 100);
      tc.reportCondition('room 0 opens in the SET arm', !!ok);
      return !!ok;
    };
    const closeRoom = async (label) => {
      doc().getElementById('editRoomClose').click();
      tc.reportCondition(`${label}: room 0 closed`, !!await tc.pollForCondition(() => S()?.openRoom === null, `${label}: room 0 closed`, WAIT, 100));
    };
    /** Arm the tool, click the hand rule's cell; the draft is open. */
    const openDraft = async (label) => {
      q('button[data-handrule="arm"]').click();
      tc.reportCondition(`${label}: the Hand rule tool is armed`, H()?.tool?.armed === true);
      clickCell(AT.x, AT.y);
      const ok = await tc.pollForCondition(() => H()?.tool?.id && q('[data-handrule="rule"] select'), `${label}: the click opens a hand rule draft`, WAIT, 50);
      if (!ok) tc.log(`${label}: tool ${json(H()?.tool)} · status "${status()}"`, 'warn');
      tc.reportCondition(`${label}: the click at (${AT.x},${AT.y}) opens a hand rule draft`, !!ok);
      return !!ok;
    };
    const setRuleType = (type) => {
      const sel = q('[data-handrule="rule"] select');
      sel.value = type;
      sel.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    };
    /** Save; the badge reads Checking… at once, then `want`; the save lands in the library. */
    const saveAndCheck = async (label, want) => {
      const n = savedCount();
      q('button[data-handrule="save"]').click();
      tc.assertEqual(`${label}: right after Save the list badge reads Checking…`, 'Checking…', H()?.rows?.[0]?.badge ?? null);
      const badge = await tc.pollForValue(() => (H()?.checking === false ? H()?.rows?.[0]?.badge ?? null : null),
        `${label}: the worker's check finished`, WAIT, 100);
      tc.assertEqual(`${label}: the worker's badge`, want, badge);
      tc.assertEqual(`${label}: the tool's badge matches`, want, q('[data-handrule="badge"]')?.textContent ?? null);
      const saved = await savedAfter(n, `${label}: the hand rule's save landed in the library`);
      tc.reportCondition(`${label}: the hand rule's save landed in the library`, !!saved);
      return saved;
    };
    const reportAndDownload = async (label) => {
      doc().getElementById('editSetReport').click();
      await tc.pollForCondition(() => S()?.report !== null, `${label}: the REPORT ran`, WAIT, 100);
      const presses = win().__editorSetRulesPresses ?? 0;
      doc().getElementById('editDownloadRules').click();
      const rules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
        `${label}: rules.json was written`, WAIT, 100);
      tc.reportCondition(`${label}: rules.json was written (a hand rule never blocks the download)`, !!rules);
      if (!rules) tc.log(`${label}: report ${json(S()?.report)}`, 'warn');
      // ⛓ S15 is written after the press, on a zero-delay timer: let it run
      await new Promise((r) => setTimeout(r, 100));
      return rules;
    };
    const handProvenance = (rules) => rules?.provenance?.['1']?.hand_rules ?? null;

    // ── 1. paste; open room 0; author the hand rule with the tool ──
    if (!await paste(library, () => S()?.library_id === library.library_id && S()?.mounted === true, 'the SET arm holds the one-room library')) return tc.getOverallResult();
    tc.assertEqual('the Hand rules list is shown with its heading', 'Hand rules', doc()?.querySelector('#labHandRules b')?.textContent ?? null);
    if (!await openRoom()) return tc.getOverallResult();
    tc.assertEqual('the tool\'s hint is S2', S2, q('[data-handrule="hint"]')?.textContent ?? null);
    tc.assertEqual('the tool\'s label is S1', '✎ Hand rule', q('button[data-handrule="arm"]')?.textContent ?? null);
    if (!await openDraft('author')) return tc.getOverallResult();
    tc.assertEqual('author: a NEW hand rule', true, H()?.tool?.isNew);
    // ⛓ lab-maze-wrong-room (⚖ the maintainer 2026-12-21): the draft goes along with its room. ⛔ MUTANT: `handTool.room` keeps the old number
    const draft = H().tool.id;
    for (const [id, room, label] of [['editSetAddRoom', 0, 'a room is added'], ['editSetRowUp_1', 1, 'it moves in front'], ['editSetUndo', 0, 'the move is undone'],
      ['editSetUndo', 0, 'the ADD is undone']]) {
      doc().getElementById(id).click();
      tc.assertEqual(`author: ${label}, and the draft is still the open room's`, json([room, room, draft]), json([S()?.openRoom, H()?.tool?.room, H()?.tool?.id]));
    }
    // ⛓ …and it waits while its own room is gone. A hand rule needs a room without edits; one edit is what keeps a removed room open
    const drafted = () => json([S()?.openRoomGone ?? null, S()?.openRoomOps ?? null, H()?.tool?.id ?? null, !!q('[data-handrule="rule"] select')]);
    const wall = () => { doc().querySelector('#labSetPalette button[data-type="wall"]').click(); clickCell(2, 1); };
    doc().getElementById('editSetAddRoom').click();
    wall();
    tc.assertEqual('author: one edit in the room, and the draft is there', json([false, 1, draft, true]), drafted());
    doc().getElementById('editSetRowRemove_0').click();
    tc.assertEqual('author: its room is removed, and the draft is there', json([true, 1, draft, true]), drafted());
    q('button[data-handrule="save"]').click();
    tc.assertEqual('author: Save is refused with the sentence of a removed room', goneWithEditsText(library.entries[0].name || library.entries[0].entry_id, 1, 'set'), status());
    tc.assertEqual('…and no room has a hand rule', 0, H()?.rows?.length ?? null);
    for (const id of ['editSetUndo', 'editSetUndo']) doc().getElementById(id).click();
    tc.assertEqual('author: the REMOVE and the ADD are undone, and it is that room\'s draft', json([false, 1, draft, true]), drafted());
    tc.assertEqual('…at its number of now', json([0, 0]), json([S()?.openRoom, H()?.tool?.room]));
    doc().dispatchEvent(new (win().KeyboardEvent)('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    tc.assertEqual('author: the edit is undone', json([false, 0, draft, true]), drafted());
    tc.assertEqual('author: the side picker is S3', json(['any side', 'N', 'E', 'S', 'W']),
      json([...(q('select[data-handrule="side"]')?.options ?? [])].map((o) => o.textContent)));
    tc.assertEqual('author: the rule types offered are the hand-rule kinds',
      json(['True_', 'False_', 'Has', 'HasAll', 'HasAny', 'And', 'Or']),
      json([...q('[data-handrule="rule"] select').options].map((o) => o.value).filter((v) => !v.startsWith('__'))));
    setRuleType('False_');
    const v1 = await saveAndCheck('author', 'Verified');
    tc.assertEqual('author: the saved hand rule\'s row', json({ room: 0, id: 'hand_rule_1', verdict: 'verified' }),
      json({ room: H()?.rows?.[0]?.room ?? null, id: H()?.rows?.[0]?.id ?? null, verdict: H()?.rows?.[0]?.verdict ?? null }));
    await closeRoom('author');

    // ── 2. reload: the library as the database holds it, pasted again; export → verified ──
    const savedLib = await savedLibraryOf(v1);
    const savedRule = savedLib?.entries?.[0]?.payload?.hand_rules?.[0] ?? null;
    tc.reportCondition('the saved library was read back from the row\'s database', !!savedLib);
    tc.assertEqual('the saved room carries the hand rule: the trap\'s lane cell, any side, the trap row + its trapLib entry, False_',
      json(sorted({ at: fixtureRule.at, opens_from: null, covers: fixtureRule.covers, rule: { rule: 'False_' } })),
      json(savedRule ? sorted({ at: savedRule.at, opens_from: savedRule.opens_from, covers: savedRule.covers, rule: savedRule.rule }) : null));
    if (!savedLib) return tc.getOverallResult();
    if (!await paste(savedLib, () => S()?.library_id === savedLib.library_id && S()?.mounted === true, 'the SET arm holds the saved library (reloaded)')) return tc.getOverallResult();
    const reloadedBadge = await tc.pollForValue(() => (H()?.checking === false ? H()?.rows?.[0]?.badge ?? null : null),
      'reloaded: the list row has its verdict', WAIT, 100);
    tc.assertEqual('reloaded: the list row is Verified', 'Verified', reloadedBadge);
    const verifiedRules = await reportAndDownload('verified');
    tc.assertEqual('verified: rules.provenance["1"].hand_rules',
      json([{ room: 'hand_rule_trap', id: 'hand_rule_1', verdict: 'verified', source: 'export' }]), json(handProvenance(verifiedRules)));
    tc.assertEqual('verified: no S15 note', null, H()?.downloadNote ?? null);
    tc.assertEqual('verified: the S15 box is empty', '', doc()?.getElementById('labHandRuleDownloadNote')?.textContent ?? null);

    // ── 3. the same hand rule, edited to Has('Progressive Shield'): looser, exported, noted ──
    if (!await openRoom()) return tc.getOverallResult();
    if (!await openDraft('edit')) return tc.getOverallResult();
    tc.assertEqual('edit: the click opens the SAVED hand rule', json({ id: 'hand_rule_1', isNew: false }),
      json({ id: H()?.tool?.id ?? null, isNew: H()?.tool?.isNew ?? null }));
    setRuleType('Has');
    const item = q('[data-handrule="rule"] input[type="text"]');
    tc.reportCondition('edit: the Has node offers an item input', !!item);
    if (!item) return tc.getOverallResult();
    item.value = 'Progressive Shield';
    item.dispatchEvent(new (win().Event)('input', { bubbles: true }));
    await saveAndCheck('edit', 'Looser than the room');
    tc.assertEqual('edit: the list row\'s reason', 'reach', H()?.rows?.[0]?.reason ?? null);
    await closeRoom('edit');
    const looserRules = await reportAndDownload('looser');
    tc.assertEqual('looser: rules.provenance["1"].hand_rules',
      json([{ room: 'hand_rule_trap', id: 'hand_rule_1', verdict: 'looser', reason: 'reach', source: 'export' }]), json(handProvenance(looserRules)));
    tc.assertEqual('looser: the REPORT carries the hand_rule_looser note',
      json([{ kind: 'hand_rule_looser', region_id: 'hand_rule_trap', id: 'hand_rule_1' }]), json(H()?.reportNotes ?? null));
    tc.assertEqual('looser: the S15 note', S15_LOOSER, H()?.downloadNote ?? null);
    tc.assertEqual('looser: the S15 note is shown', S15_LOOSER, doc()?.getElementById('labHandRuleDownloadNote')?.textContent ?? null);
  } catch (e) {
    tc.reportCondition(`the hand-rule row ran without throwing: ${e.message}`, false);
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
  name: 'Maze lab: a hand rule on an always-armed arrow trap — authored with the tool, saved, reloaded, exported verified; edited looser, exported and noted',
  description: 'F7 lab-maze-hand-rules: the hosted maze lab on the row\'s own database (asserted absent). A one-room library '
    + '(the trap_false_verified fixture room without its hand rule, its exit on the east edge): the Hand rule tool opens a '
    + 'hand rule at the trap\'s lane cell covering the trap row and its trapLib entry; Save → Checking… → Verified (the worker), '
    + 'saved to Lab sets; the saved library read back and pasted again exports provenance verified, no S15 note. Edited to '
    + 'Has(Progressive Shield): Looser than the room; the export still writes rules.json, verdict looser, the report note, '
    + 'and the S15 note. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabHandRuleTrap,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ F7 lab-maze-hand-rules — the in-app row for THE LAB'S HAND RULE TOOL: the hosted maze lab, on the row's OWN
// database (asserted absent at the start). A one-room library holding an always-armed arrow trap in a maze-native,
// path-mode room (`HAND_RULE_FIXTURES.trap_false_verified`'s room without its hand rule, its exit moved onto the east
// edge so the lab can edit it): the Hand rule tool, armed, takes a click on the trap's lane cell and opens a NEW hand
// rule covering the trap's row and its `trapLib` entry; Save writes it (ONE `replace-room`), the worker's badge goes
// Checking… → Verified, and the save lands in the library. The library read back from the database is pasted again
// (the reload): its list row is Verified, REPORT + rules.json carry `provenance["1"].hand_rules` = verified and no S15
// note. Then the same hand rule is edited to Has('Progressive Shield'): the badge goes Looser than the room, the export
// still writes a file, its verdict is looser, the REPORT carries the `hand_rule_looser` note and its box the line, and the S15 note reads
// `1 hand rule in this export is LOOSER than the room. It is listed in the report.`
// Last (`lab-and-or-args`, ⚖ the maintainer 2026-12-24): rules whose Or has its parts under `args`, loaded and pasted.
//
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back on its boot `src`,
//   the world reloaded. Registered after `labMazeLibraryTests` (the lab door-set rows come first) and before
//   `solverRouteTilesTests` (LAST) in testDiscovery / init-bundled.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { goneWithEditsText } from '../../procgenCore/setRoomTexts.js';
import { labPanelInstances, openLabRoomEditor } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { HAND_RULE_FIXTURES as FIXTURES } from '../../mazeRoom/mazeHandRule.fixtures.js';
import { inMazeLab } from './labMazeMechanismTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb, withLibrary } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-hand-rule-trap';
const WAIT = 20000;
const S2 = 'Click a lock, trap or pull that blocks the rules export, then type what crossing it needs. The export checks your rule against the room.';
const S15_LOOSER = '1 hand rule in this export is LOOSER than the room. It is listed in the report.';
/** The hand rule's cell: the trap's first lane cell (the room's location). */
const AT = Object.freeze({ x: 3, y: 1 });

/** What a person reads about the hand rules in REPORT's box, line by line. */
const reportLines = (doc) => [...(doc?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent).filter((t) => t.includes('hand rule "'));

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
    const [{ HAND_RULE_FIXTURES, HAND_RULE_REPORT_LINES, handRuleReportRooms, oneRoomLibrary }, { stampLibraryIdentity }, { memberReadsOf },
      { savedStartsOf, stampHandRules }, { emptyMazeOverlay }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenCore/labSetList.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeAtlasDerivation.js')),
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
    tc.assertEqual('verified: REPORT\'s box has no line about it', json([]), json(reportLines(doc())));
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
    // ⛔ MUTANT: `hand_rule_looser` left out of `REPORT_NOTE_KINDS`: the note above is in the data, and "It is listed in the report." is not true
    tc.assertEqual('looser: REPORT\'s box has its line', json(['[hand_rule_looser] hand_rule_trap: hand rule "hand_rule_1" is LOOSER than the room (exported, tracked): '
      + 'exit "exit_0" holds under {Progressive Shield} and the room does not reach it']), json(reportLines(doc())));
    tc.assertEqual('looser: the S15 note', S15_LOOSER, H()?.downloadNote ?? null);
    tc.assertEqual('looser: the S15 note is shown', S15_LOOSER, doc()?.getElementById('labHandRuleDownloadNote')?.textContent ?? null);

    // ── 4. one room per thing REPORT can say, and a verified one: a line each, once, also after the REPORT that runs by itself ──
    const rooms = Object.entries(handRuleReportRooms());
    const four = stampLibraryIdentity({ ...oneRoomLibrary('hand_rule_lines', rooms[0][1]), name: 'F7 hand rule row: REPORT\'s lines',
      entries: rooms.map(([id, room]) => oneRoomLibrary(id, room).entries[0]) });
    if (!await paste(four, () => S()?.library_id === four.library_id && S()?.mounted === true, 'the SET arm holds the four rooms')) return tc.getOverallResult();
    const press = () => doc().getElementById('editSetReport').click();
    press();
    await tc.pollForCondition(() => reportLines(doc()).length > 0, 'lines: REPORT\'s box has them', WAIT, 50);
    tc.assertEqual('lines: one for the looser, the unverified and the unused rule, none for the verified one', json(HAND_RULE_REPORT_LINES), json(reportLines(doc())));
    press();
    tc.assertEqual('lines: REPORT again, and each is there once', json(HAND_RULE_REPORT_LINES), json(reportLines(doc())));
    // ⛓ the verified room removed and REPORT pressed at once: the background check has not answered, so REPORT says that, and then runs again by itself
    const byItself = () => S()?.exportWorker?.autoReports ?? 0;
    const auto = byItself();
    doc().getElementById('editSetRowRemove_3').click();
    press();
    tc.reportCondition('lines: REPORT is waiting for the background check', /Working out the export's rules/.test(doc().getElementById('editSetReportOut').textContent));
    tc.reportCondition('lines: REPORT ran again by itself', !!await tc.pollForCondition(() => byItself() > auto, 'lines: REPORT ran again by itself', WAIT, 50));
    tc.assertEqual('lines: …and each is there once', json(HAND_RULE_REPORT_LINES), json(reportLines(doc())));

    // ── 5. an Or with its parts under `args` (⚖ the maintainer 2026-12-24): loaded with a wrong saved "Verified", then pasted into the form and the rule box ──
    const has = (n) => ({ rule: 'Has', args: { item_name: n } });
    const parts = [has('Lamp'), has('Rope')];
    const [underArgs, underChildren] = [{ rule: 'Or', args: { rules: parts } }, { rule: 'Or', children: parts }];
    // ⛓ the room as the lab saved it above: a saved verdict's key is over that form
    const room = savedLib.entries[0].payload;
    const wrong = { ...room, hand_rules: room.hand_rules.map(({ checked: _old, ...h }) => ({ ...h, rule: underArgs })) };
    const saved = stampHandRules(wrong, { verdict: 'verified', detail: '', starts: savedStartsOf({ starts: [wrong.entrance], unknown: null }) });
    const args = stampLibraryIdentity({ ...oneRoomLibrary('hand_rule_args', saved), name: 'Hand rule row: an Or under args' });
    if (!await paste(args, () => S()?.library_id === args.library_id && S()?.mounted === true, 'args: the SET arm holds the room')) return tc.getOverallResult();
    const listSays = async (label, want) => {
      const li = () => doc()?.querySelector('#labHandRules li') ?? null;
      const now = () => `${li()?.querySelector('[data-handrule="badge"]')?.textContent ?? null}${li()?.textContent.includes(STAMP_NOTE) ? ', saved' : ''}`;
      await tc.pollForCondition(() => H()?.checking === false && H()?.fullCheck.length === 0 && now() === want, `${label}: the list settles`, WAIT, 50);
      tc.assertEqual(`${label}: the Hand rules list`, want, now());
    };
    // ⛔ MUTANT: the export looks the saved verdict up before it rewrites the rule: "Verified"
    await tc.pollForCondition(() => H()?.checking === false && H()?.rows?.[0]?.badge, 'args: the background check finished', WAIT, 50);
    tc.assertEqual('args: loaded with a wrong saved "Verified", checked again by itself', 'Looser than the room', H()?.rows?.[0]?.badge ?? null);
    // ⛔ MUTANT: Full check saves its verdict for the room as it was loaded, so the export never counts it
    doc().querySelector('#labHandRules button[data-handrule="full"]').click();
    await listSays('args: after Full check', 'Looser than the room, saved');
    tc.assertEqual('args: the Full check\'s verdict counts in the file', json([{ room: 'hand_rule_args', id: 'hand_rule_1', verdict: 'looser', reason: 'reach', source: 'stamp' }]),
      json(handProvenance(await reportAndDownload('args'))));

    if (!await openRoom() || !await openDraft('args')) return tc.getOverallResult();
    tc.assertEqual('args: the form shows the loaded Or and its two items', json(['Lamp', 'Rope']), json([...toolBox().querySelectorAll('[data-handrule="rule"] input[type="text"]')].map((i) => i.value)));
    setRuleType('__raw__');
    const raw = q('[data-handrule="rule"] textarea');
    raw.value = json(underArgs);
    for (const type of ['input', 'change']) raw.dispatchEvent(new (win().Event)(type, { bubbles: true }));
    const typed = await saveAndCheck('args: pasted into the hand rule form', 'Looser than the room');
    tc.assertEqual('args: the saved room has the parts under `children`', json(sorted(underChildren)),
      json(sorted((await savedLibraryOf(typed))?.entries?.[0]?.payload?.hand_rules?.[0]?.rule ?? null)));
    await closeRoom('args');

    // the rule box, on the room's check: it keeps what was pasted, and the file has the other spelling
    const overlay = { ...emptyMazeOverlay(), start: 0, rooms: { 0: { locations: [{ item: 0, name: 'loc0', vanilla_item: 'Y' }] } } };
    if (!await paste(overlay, () => S()?.locations === 1, 'args: the room\'s item is marked')) return tc.getOverallResult();
    const ruleBox = doc().getElementById('editSetRuleJson');
    doc().getElementById('editSetRuleTarget').value = 'loc:loc0';
    ruleBox.value = json(underArgs);
    ruleBox.dispatchEvent(new (win().Event)('input', { bubbles: true }));
    doc().getElementById('editSetRuleCommit').click();
    tc.assertEqual('args: the rule box keeps the pasted text', json(underArgs), ruleBox.value);
    const file = await reportAndDownload('args: the rule box');
    const rule = json(Object.values(file?.regions?.['1'] ?? {}).flatMap((g) => g.locations ?? [])[0]?.access_rule ?? null);
    tc.reportCondition(`args: the check's rule in the file has the parts under \`children\`, none under \`args\`: ${rule}`,
      rule.includes(json(underChildren)) && !rule.includes('"rules"'));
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
    + 'Has(Progressive Shield): Looser than the room; the export still writes rules.json, verdict looser, the report note and its line in the box, '
    + 'and the S15 note. Then four pasted rooms: one line each for a looser, an unverified and an unused rule, none for a verified one, also after REPORT runs again by itself. Then an Or with its parts under `args`: loaded with a wrong saved "Verified" it is checked again by itself and reads '
    + 'Looser than the room, a Full check of it counts, pasted into the form it is saved with `children`, and the rule box keeps the pasted text while the file has `children`. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabHandRuleTrap,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ lab-hand-rule-landing (⚖ the maintainer 2026-12-22, 70d9b1cb) — a saved Full check counts only for the links it was made with.
// On the row's own database, two pasted rooms (a corridor; 2x3 with two edge exits, as the Exit tool places interior ones and the lab
// exports no rules file for those); the rest by the lab's own clicks: a trap that pulls you in with one tile taken out, a hand rule set
// to "always open", Full check → "Verified", saved. CONNECT room 0 to it: the player can now come in from another
// side → "Looser than the room", said by a fresh check, and REPORT carries the note. DISCONNECT: the saved result counts again.
const LINK_ROW_ID = 'maze-lab-hand-rule-linked';
const STAMP_NOTE = ' · (Full check stamp)';

async function testMazeLabHandRuleLinked(tc) {
  const dbName = dbNameOf(LINK_ROW_ID);
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const lab = labPanelInstances().find((p) => p.substrate === 'maze' && p.iframe) ?? null;
  tc.reportCondition('a maze lab panel is mounted in the app', !!lab);
  if (!lab) return tc.getOverallResult();
  const bootSrc = lab.initialSrc;
  const win = () => lab.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab.iframe?.contentDocument ?? null; } catch { return null; } };
  const $ = (id) => doc()?.getElementById(id) ?? null;
  const S = () => win()?.__mazeLab?.set ?? null;
  const H = () => S()?.handRules ?? null;
  const poll = async (label, until, ms = WAIT) => {
    const ok = !!await tc.pollForCondition(until, label, ms, 50);
    if (!ok) tc.log(`${label}: status "${$('status')?.textContent ?? ''}" · set note "${$('editSetNote')?.textContent ?? ''}" · report ${json(S()?.report ?? null)}`, 'warn');
    tc.reportCondition(label, ok);
    return ok;
  };
  const change = (node, value, type = 'change') => {
    node.value = value;
    node.dispatchEvent(new (win().Event)(type, { bubbles: true }));
  };
  const SIZE = { width: 2, height: 3 };
  const clickCell = (x, y) => {
    const r = $('canvas').getBoundingClientRect();
    $('canvas').dispatchEvent(new (win().MouseEvent)('click', {
      bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / SIZE.width, clientY: r.top + ((y + 0.5) * r.height) / SIZE.height,
    }));
  };
  const clickStripRoom = (i) => {
    const r = $('editSetOverview').getBoundingClientRect();
    const at = { bubbles: true, clientX: r.left + (r.width / S().rooms) * (i + 0.5), clientY: r.top + r.height * 0.75 };
    for (const t of ['mousedown', 'mouseup', 'click']) $('editSetOverview').dispatchEvent(new (win().MouseEvent)(t, at));
  };
  /** What the Hand rules list says once the background check has settled. */
  const listSays = async (label, badge, saved) => {
    const row = () => doc()?.querySelector('#labHandRules li') ?? null;
    const now = () => `${row()?.querySelector('[data-handrule="badge"]')?.textContent ?? null}${row()?.textContent.includes(STAMP_NOTE) ? ', saved' : ''}`;
    const want = `${badge}${saved ? ', saved' : ''}`;
    await tc.pollForCondition(() => H()?.checking === false && H()?.fullCheck.length === 0 && now() === want, `${label}: the list settles`, WAIT, 50);
    tc.assertEqual(`${label}: the Hand rules list`, want, now());
  };
  try {
    const [{ oneRoomLibrary }, { stampLibraryIdentity }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
    ]);
    const corridor = { width: 3, height: 3, tiles: [1, 1, 1, 0, 0, 0, 1, 1, 1], entrance: { x: 0, y: 1 },
      exits: [{ exit_id: 'exit_0', x: 2, y: 1, side: 'E' }], obstacles: [], items: [], obstacleLib: {} };
    const small = { ...SIZE, tiles: [0, 0, 0, 0, 0, 0], entrance: { x: 0, y: 0 },
      exits: [{ exit_id: 'exit_0', x: 0, y: 1, side: 'W' }, { exit_id: 'exit_1', x: 1, y: 0, side: 'N' }], obstacles: [], items: [], obstacleLib: {} };
    const library = stampLibraryIdentity({ ...oneRoomLibrary('corridor', corridor), name: 'Hand rule row: a corridor and a small room',
      entries: [...oneRoomLibrary('corridor', corridor).entries, ...oneRoomLibrary('small', small).entries] });

    clearCaches();
    await startRowDb(tc, dbName); // ⛓ asserts the row's database is ABSENT
    lab.iframe.src = `${bootSrc}&source=set&libraryDb=${encodeURIComponent(dbName)}`;
    if (!await poll('the maze lab frame reloaded on the row\'s database', () => win()?.location?.search?.includes(`libraryDb=${dbName}`)
      && doc()?.readyState === 'complete' && !!$('labSetText'), 60000)) return tc.getOverallResult();
    $('labSetText').value = json(library);
    $('labSetLoad').click();
    if (!await poll('the SET arm holds the two rooms', () => S()?.library_id === library.library_id && S()?.rooms === 2 && S()?.mounted === true, 30000)) return tc.getOverallResult();

    // ── 1. the trap, by clicks: at (0,2), without its tile (1,2) ──
    const openRoom = async (label) => {
      $('editSetRowOpen_1').click();
      return poll(`${label}: room 1 is open`, () => S()?.openRoom === 1);
    };
    const closeRoom = async (label) => {
      $('editRoomClose').click();
      return poll(`${label}: room 1 is closed`, () => S()?.openRoom === null);
    };
    if (!await openRoom('make')) return tc.getOverallResult();
    const feature = (sel) => doc()?.querySelector(`#labSetFeatureTools ${sel}`) ?? null;
    feature('button[data-feature="hazardPull"]').click();
    const items = feature('select[data-feature="pullItem"]');
    change(items, items.options[items.options.length - 1].value); // Other item…
    change(feature('input[data-feature="pullItemOther"]'), 'Dark Suit');
    clickCell(0, 2);
    clickCell(1, 2);
    if (!await poll('the trap that pulls you in, and one of its tiles taken out', () => S()?.openRoomOps === 2)) return tc.getOverallResult();
    if (!await closeRoom('make') || !await openRoom('rule')) return tc.getOverallResult();

    // ── 2. its hand rule, "always open"; Full check saves the result ──
    const handTool = (sel) => doc()?.querySelector(`#labSetHandRuleTool ${sel}`) ?? null;
    handTool('button[data-handrule="arm"]').click();
    clickCell(1, 1);
    if (!await poll('the click opens a hand rule draft', () => !!H()?.tool?.id && !!handTool('[data-handrule="rule"] select'))) return tc.getOverallResult();
    change(handTool('[data-handrule="rule"] select'), 'True_');
    handTool('button[data-handrule="save"]').click();
    await listSays('the rule is saved', 'Verified', false);
    doc().querySelector('#labHandRules button[data-handrule="full"]').click();
    await listSays('after Full check', 'Verified', true);
    if (!await closeRoom('rule')) return tc.getOverallResult();

    // ── 3. CONNECT room 0 to its first exit, then REPORT ──
    $('editSetGesture').click();
    clickStripRoom(0);
    change($('editSetExitList'), 'exit_0');
    change($('editSetTargetExit'), 'exit_0');
    clickStripRoom(1);
    if (!await poll('CONNECT: one link', () => S()?.links === 1)) return tc.getOverallResult();
    // ⛔ MUTANT: a saved result trusted by the room alone still reads "Verified · (Full check stamp)" here
    await listSays('after CONNECT', 'Looser than the room', false);
    $('editSetReport').click();
    await poll('REPORT carries the hand_rule_looser note', () => json(H()?.reportNotes?.map((n) => n.kind)) === json(['hand_rule_looser']));
    tc.assertEqual('…and its box says it once', json(['[hand_rule_looser]']), json(reportLines(doc()).map((l) => l.split(' ')[0])));
    await listSays('after REPORT', 'Looser than the room', false);

    // ── 4. the link taken away: the saved result counts again ──
    clickStripRoom(0);
    change($('editSetExitList'), 'exit_0');
    $('editSetDisconnect').click();
    if (!await poll('DISCONNECT: no link', () => S()?.links === 0)) return tc.getOverallResult();
    await listSays('after DISCONNECT', 'Verified', true);
  } catch (e) {
    tc.reportCondition(`the linked hand-rule row ran without throwing: ${e.message}`, false);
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
  id: LINK_ROW_ID,
  name: 'Maze lab: a saved Full check stops counting when the room is linked, and counts again when the link is taken away',
  description: 'lab-hand-rule-landing: the hosted maze lab on the row\'s own database (asserted absent). In a pasted 2x3 room, by clicks: a trap '
    + 'that pulls you in, a hand rule "always open", Full check → Verified, saved. CONNECT → Looser than the room, checked afresh, with '
    + 'the REPORT note; DISCONNECT → Verified, the saved result. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabHandRuleLinked,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ lab-close-once (⚖ the maintainer 2026-12-25) — THE TOOL IS NOT THERE AFTER AN EDIT BUTTON: a one-room Lab set, open with the tool armed, is
// followed by the same room from an Edit button. ⛔ MUTANTS: `heldFromEdit` never set → "is gone" reds; set back at CLOSE → "opened again"
// reds; never set back → "is there again" reds; `resetHandTool` not called when a room ends or opens → "takes no click" reds.
const EDIT_ROW_ID = 'maze-lab-hand-rule-not-after-edit';
const TRAP_ROOM = (() => {
  const { hand_rules: _rules, ...room } = structuredClone(FIXTURES.trap_false_verified.payload);
  room.tiles[1 * room.width + (room.width - 1)] = 0; // the exit on the east edge, where the lab can edit it
  return { ...room, exits: [{ exit_id: 'exit_0', x: room.width - 1, y: 1, side: 'E' }] };
})();

const testMazeLabNoHandRuleAfterEdit = (tc) => inMazeLab(tc, {
  rowId: EDIT_ROW_ID, libraryId: 'hand_rule_edit', name: 'hand rule row: a room from an Edit button', payloads: [TRAP_ROOM],
  rows: Array(TRAP_ROOM.height).fill('.'.repeat(TRAP_ROOM.width)), item: { name: 'Behind the trap' },
}, async ({ library, paste, openRoom, clickCell, doc }) => {
  const set = () => doc().defaultView.__mazeLab?.set ?? null;
  const tool = () => set()?.handRules?.tool ?? null;
  const armButton = () => doc().querySelector('#labSetHandRuleTool button[data-handrule="arm"]');
  const shown = () => !doc().getElementById('labSetHandRuleTool').hidden && !!armButton();
  const wait = async (fn, label) => {
    const ok = !!await tc.pollForCondition(() => { try { return fn(); } catch { return false; } }, label, WAIT, 50);
    tc.reportCondition(label, ok);
    if (!ok) tc.log(`${label}: ${json([set()?.openRoom, tool(), doc().getElementById('status')?.textContent])}`, 'warn');
    return ok;
  };
  /** A click on the trap makes no hand rule. */
  const noRule = (label) => {
    clickCell(AT.x, AT.y);
    tc.assertEqual(`${label}: a click on the trap makes no hand rule`, json([false, false, null, 0]), json([shown(), tool()?.armed ?? null, tool()?.id ?? null, set()?.handRules?.rows?.length ?? null]));
  };

  if (!await paste(library, 'a Lab set is held') || !await openRoom('Lab set')) return;
  tc.reportCondition('Lab set: the Hand rule tool is there', shown());
  armButton().click();
  tc.assertEqual('…and armed', true, tool()?.armed);

  const got = [];
  const handle = openLabRoomEditor({
    page: 'maze', arm: 'set', room: 0, record: library, bus: tc.eventBus,
    onSave: (saved) => got.push(saved), onLeft: () => got.push('left'), onRefused: (why) => got.push(why),
  });
  try {
    if (!await wait(() => handle.isOpen() && set()?.openRoom === 0, 'an Edit button opens its room')) return;
    tc.reportCondition('the Hand rule tool is gone, and the Hand rules list is not', !shown() && !!doc().querySelector('#labHandRules b'));
    noRule('the tool armed before takes no click');
    doc().getElementById('editRoomClose').click();
    if (!await wait(() => got.length === 1 && set()?.openRoom === null, 'CLOSE gives the room back')) return;
    tc.assertEqual('…without a hand rule', null, (got[0].library ?? got[0]).entries?.[0]?.payload?.hand_rules ?? null);
    if (!await openRoom('opened again on the page')) return;
    noRule('opened again on the page');
  } finally {
    handle.close?.();
  }

  if (!await paste(library, 'a Lab set is held again') || !await openRoom('Lab set again')) return;
  tc.reportCondition('Lab set again: the Hand rule tool is there again', shown());
  armButton().click();
  clickCell(AT.x, AT.y);
  await wait(() => !!tool()?.id, '…and a click on the trap opens a hand rule');
});

registerTest({
  id: EDIT_ROW_ID,
  name: 'Maze lab: a room from an Edit button has no Hand rule tool, and a Lab set has it',
  description: 'lab-close-once (⚖ the maintainer 2026-12-25): the hosted maze lab on the row\'s own database (asserted absent). A Lab set\'s room with an '
    + 'arrow trap, the tool armed; the same room from an Edit button: no tool, a click on the trap makes no hand rule, also after CLOSE and '
    + 'opening it again on the page; the Lab set loaded again: the tool is back and works. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabNoHandRuleAfterEdit,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

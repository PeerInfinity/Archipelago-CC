// ⛓ F5 lab-maze-mechanisms — the in-app rows for THE LAB'S MECHANISM TOOLS (the second: ARROW TRAP AND PULSER, by its own
// description below). The first, BUTTON, DOOR AND ONE-SIDED LOCK: the hosted maze lab, on the row's
// OWN database (asserted absent at the start). A one-room library, a corridor with a location and one exit at its end: the Door tool
// refuses while nothing sends a signal (M19); a button that stays down is placed on the way (M12), a door it opens further on (M13);
// the One-sided lock tool refuses with no item (M20), then with "Progressive Shield" typed through "Other item…" places a lock that
// opens from the W side (M14), whose own entry gate the Entry gate tool may not change (M35). CLOSE, REPORT: rules.json asks for the
// Progressive Shield at the location, where it asked for nothing before, and names no signal. The library read back from the database
// holds all three, and pasted again exports the same. All three erased: the room's payload is the one the row pasted
// (⚖ the maintainer 1f216e17 Q2, 2026-12-17).
//
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back on its boot `src`,
//   the world reloaded. Registered after `labMazeStrikeTests` and before `solverRouteTilesTests` (LAST).
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb, withLibrary } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-mechanism-tools';
const TRAP_ROW_ID = 'maze-lab-trap-pulser-tools';
const WAIT = 20000;
const SHIELD = 'Progressive Shield';
const BUTTON = Object.freeze({ x: 2, y: 1 });
const DOOR = Object.freeze({ x: 4, y: 1 });
const LOCK = Object.freeze({ x: 6, y: 1 });

const appUrl = (rel) => new URL(rel, document.baseURI).href;
const json = (v) => JSON.stringify(v);
/** ⛓ The library database stores a document with its keys SORTED (content addressing): compare read-backs key-sorted. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/**
 * The hosted maze lab on the row's own database, holding a one-room library: `body` gets the drivers, `finally` puts everything back.
 * `spec`: `{rowId, libraryId, name, rows, item: {x, y, name}, exit: {x, y}, obstacles, longest}`
 * (`longest`: the way from the entrance to the exit, when it is not row 1). Or `payloads` + `links`: the rooms themselves, the item in room 0.
 */
export async function inMazeLab(tc, spec, body) {
  const dbName = dbNameOf(spec.rowId);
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
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  try {
    const [{ oneRoomLibrary }, { stampLibraryIdentity }, { memberReadsOf }, { emptyMazeOverlay }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenCore/labSetList.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeAtlasDerivation.js')),
    ]);
    const ROWS = spec.rows;
    const SIZE = { width: ROWS[0].length, height: ROWS.length };
    const payload = spec.payloads?.[0] ?? {
      width: SIZE.width, height: SIZE.height, tiles: ROWS.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))),
      entrance: { x: 1, y: 1 }, obstacles: spec.obstacles ?? [],
      // ⛓ the lab's own saved form (what a close writes), so the erased room can be compared with it byte for byte
      exits: [{ exit_id: 'exit_0', ...spec.exit, side: 'E', exitName: 'exit_0', targetRegion: null, targetExitId: null, isBackExit: false, isTeleporter: false }],
      items: [{ x: spec.item.x, y: spec.item.y, id: 'slot_0', locationName: null }], obstacleLib: {}, itemLib: {}, longestShortestPath: spec.longest ?? spec.exit.x - 1, // by default row 1 is open from the entrance on
    };
    const more = (spec.payloads ?? []).slice(1).flatMap((p, i) => oneRoomLibrary(`${spec.libraryId}_${i + 1}`, p).entries);
    const one = oneRoomLibrary(spec.libraryId, payload);
    const library = stampLibraryIdentity({ ...one, ...(more.length > 0 ? { entries: [...one.entries, ...more] } : {}), name: spec.name });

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

    const note = () => doc()?.getElementById('labSetLoadNote')?.textContent ?? '';
    const pasteText = async (value, until, label) => {
      doc().getElementById('labSetLoadNote').textContent = '';
      doc().getElementById('labSetText').value = json(value);
      doc().getElementById('labSetLoad').click();
      const ok = await tc.pollForCondition(() => note() !== '' && until(), label, 30000, 100);
      if (!ok) tc.log(`${label}: load note "${note()}" · set note "${doc()?.getElementById('editSetNote')?.textContent ?? ''}"`, 'warn');
      tc.reportCondition(label, !!ok);
      return !!ok;
    };
    /** The library, then the overlay that names its one location (an unnamed location is left out of rules.json). */
    const named = { ...emptyMazeOverlay(), rooms: { 0: { locations: [{ item: 0, name: spec.item.name, vanilla_item: 'Nothing' }] } }, ...(spec.links ? { start: 0, links: spec.links } : {}) };
    const paste = async (value, label) => await pasteText(value, () => S()?.library_id === value.library_id && S()?.mounted === true, label)
      && pasteText(named, () => S()?.mounted === true && note().startsWith('LOADED an OVERLAY'), `${label}, its location named`);
    const savedCount = () => (L()?.saves ?? []).filter((x) => x.status === 'saved').length;
    const savedAfter = async (n0, label) => tc.pollForValue(() => {
      const r = L();
      const list = (r?.saves ?? []).filter((x) => x.status === 'saved');
      return r?.inFlight === 0 && list.length > n0 ? list[list.length - 1] : null;
    }, label, WAIT, 100);
    const savedLibraryOf = (saved) => (saved ? withLibrary(dbName, async (lib) => {
      const got = await lib.getEntry(saved.entry_id);
      for (const { ref } of memberReadsOf(got?.entry ?? got)) {
        const d = await lib.get(ref);
        if (d.status === 'held' && Array.isArray(d.doc?.entries)) return d.doc;
      }
      return null;
    }) : null);
    /** ⛓ `refuses` (lab-maze-pull-tool): text the REPORT's refused compile row must hold; then no rules.json is asked for. */
    const reportRules = async (label, { refuses = null } = {}) => {
      const n = savedCount();
      doc().getElementById('editSetReport').click();
      const saved = await savedAfter(n, `the ${label} REPORT's save landed`);
      const rows = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
      const refused = rows.find((t) => t.includes('compileRegionAtlas REFUSED'));
      if (refuses !== null) {
        // ⛓ the export's worker may still run: the REPORT re-runs by itself when it settles, so the row is polled for
        const said = await tc.pollForValue(() => [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent)
          .find((t) => t.includes('compileRegionAtlas REFUSED') && t.includes(refuses)) ?? null, `the ${label} REPORT refuses`, WAIT, 100);
        if (!said) tc.log(`${label}: ${[...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent).join(' | ')}`, 'warn');
        tc.reportCondition(`the ${label} REPORT's refused compile row says why`, !!said);
        tc.reportCondition(`…and rules.json can't be downloaded`, !!await tc.pollForCondition(
          () => doc().getElementById('editDownloadRules')?.disabled === true, `the ${label} rules door is shut`, WAIT, 100));
        return { rules: null, library: await savedLibraryOf(saved) };
      }
      if (refused) tc.log(`${label}: ${refused}`, 'warn');
      tc.reportCondition(`the ${label} REPORT has no refused compile row`, !refused);
      const presses = win().__editorSetRulesPresses ?? 0;
      doc().getElementById('editDownloadRules').click();
      const rules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
        `the ${label} rules.json was written`, WAIT, 100);
      tc.reportCondition(`the ${label} rules.json was written`, !!rules);
      return { rules, library: await savedLibraryOf(saved) };
    };
    const openRoom = async (label) => {
      doc().getElementById('editSetRowOpen_0').click();
      const ok = await tc.pollForCondition(() => S()?.openRoom === 0, `${label}: room 0 opens`, WAIT, 100);
      tc.reportCondition(`${label}: room 0 opens in the SET arm`, !!ok);
      return !!ok;
    };
    const closeRoom = async (label) => {
      const n = savedCount();
      doc().getElementById('editRoomClose').click();
      tc.reportCondition(`${label}: room 0 closed`, !!await tc.pollForCondition(() => S()?.openRoom === null, `${label}: room 0 closed`, WAIT, 100));
      return savedLibraryOf(await savedAfter(n, `${label}: the close was filed`));
    };
    const box = () => doc()?.getElementById('labSetFeatureTools');
    const arm = (kind) => box()?.querySelector(`button[data-feature="${kind}"]`)?.click();
    const field = (name) => box()?.querySelector(`[data-feature="${name}"]`) ?? null;
    const change = (el) => el.dispatchEvent(new (win().Event)('change', { bubbles: true }));
    const pick = (name, text) => {
      const sel = field(name);
      const opt = [...(sel?.options ?? [])].find((o) => o.textContent === text);
      if (!opt) return false;
      sel.value = opt.value;
      change(sel);
      return true;
    };
    const clickCell = (x, y) => {
      const canvas = doc().getElementById('canvas');
      const r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new (win().MouseEvent)('click', {
        bubbles: true, clientX: r.left + ((x + 0.5) * r.width) / SIZE.width, clientY: r.top + ((y + 0.5) * r.height) / SIZE.height,
      }));
    };
    const says = async (label, want) => {
      const ok = await tc.pollForCondition(() => status() === want, label, WAIT, 50);
      tc.assertEqual(label, want, ok ? want : status());
    };

    await body({
      library, paste, reportRules, openRoom, closeRoom, arm, pick, field, change, clickCell, says, doc, lab, ops: () => S()?.openRoomOps ?? null,
    });
  } catch (e) {
    tc.reportCondition(`the mechanism row ran without throwing: ${e.message}`, false);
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

const testMazeLabMechanismTools = (tc) => inMazeLab(tc, {
  rowId: ROW_ID, libraryId: 'mechanism_tools', name: 'F5 mechanism row: a corridor', rows: ['#########', '#........', '#########'],
  item: { x: 7, y: 1, name: 'Past the lock' }, exit: { x: 8, y: 1 },
}, async ({ library, paste, reportRules, openRoom, closeRoom, arm, pick, field, change, clickCell, says, doc, ops }) => {
  // ── 1. the corridor as pasted ──
  if (!await paste(library, 'the SET arm holds the one-room library')) return;
  const plain = await reportRules('plain');
  tc.reportCondition('the plain corridor exports its location, and asks for no Progressive Shield',
    json(plain.rules?.regions ?? '').includes('Past the lock') && !json(plain.rules?.regions ?? '').includes(SHIELD));

  // ── 2. a button, the door it opens, and a one-sided lock, authored with the tools ──
  if (!await openRoom('author')) return;
  tc.assertEqual('the palette has no older Button brush', 0, doc().querySelectorAll('#labSetPalette button[data-type="button"]').length);
  arm('mechDoor');
  clickCell(DOOR.x, DOOR.y);
  await says('nothing sends a signal yet (M19)', 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.');
  tc.assertEqual('…and nothing was placed', 0, ops());
  arm('mechButton');
  tc.reportCondition('the Button tool offers "Stays down"', pick('buttonLatch', 'Stays down'));
  clickCell(BUTTON.x, BUTTON.y);
  await says('the button is placed (M12)', `Placed a button at (${BUTTON.x},${BUTTON.y}). Once pressed, it stays down until the player leaves the room.`);
  arm('mechDoor');
  tc.reportCondition('"Opened by" offers the button', pick('doorSource', `button at (${BUTTON.x},${BUTTON.y})`));
  clickCell(DOOR.x, DOOR.y);
  await says('the door is placed (M13)', `Placed a door at (${DOOR.x},${DOOR.y}), opened by button at (${BUTTON.x},${BUTTON.y}).`);
  arm('mechLock');
  clickCell(LOCK.x, LOCK.y);
  await says('no item chosen (M20)', 'Choose the item that opens the lock first.');
  tc.reportCondition('"Opened by" offers "Other item…"', pick('lockItem', 'Other item…'));
  const other = field('lockItemOther');
  tc.reportCondition('…which opens a text box', !!other && !other.hidden);
  if (!other) return;
  other.value = SHIELD;
  change(other);
  tc.reportCondition('"Opens from" offers W', pick('lockSide', 'W'));
  clickCell(LOCK.x, LOCK.y);
  await says('the lock is placed (M14)', `Placed a one-sided lock at (${LOCK.x},${LOCK.y}). It opens with ${SHIELD} from the W side, and stays open until the player leaves the room.`);
  tc.assertEqual('three room ops', 3, ops());
  arm('gate');
  tc.reportCondition('the direction select offers W', pick('gateDir', 'entering this cell moving W'));
  clickCell(LOCK.x, LOCK.y);
  await says('the lock\'s own entry gate stays (M35)', `This entry gate belongs to the one-sided lock at (${LOCK.x},${LOCK.y}). Erase the lock first.`);
  await closeRoom('author');
  const full = await reportRules('authored');
  tc.reportCondition('rules.json asks for the Progressive Shield', json(full.rules?.regions ?? '').includes(SHIELD));
  tc.assertEqual('…and names no signal', json([]), json(['button_1_held', 'lock_1_open'].filter((n) => json(full.rules?.regions ?? '').includes(n))));
  const kept = full.library?.entries?.[0]?.payload ?? null;
  tc.assertEqual('the saved room holds the button, the door, the lock and its three entry gates', json(sorted({
    buttonLib: { button_1: { kind: 'button', holds: 'button_1_held', latch: {} } },
    door: [['button_1_held']], lock: [{ name: 'lock_1_open', probe: 'W', local: true }], gates: ['N', 'S', 'W'],
  })), json(sorted({
    buttonLib: kept?.buttonLib ?? null, door: kept?.obstacleLib?.door_1?.clear_set ?? null, lock: kept?.obstacleLib?.lock_1?.events ?? null,
    gates: (kept?.entry_gates ?? []).filter((g) => g.gate === 'lock_1_side').map((g) => g.dir).sort(),
  })));

  // ── 3. reloaded: the saved library pasted again exports the same ──
  if (!full.library || !await paste(full.library, 'the SET arm holds the saved library')) return;
  const reloaded = await reportRules('reloaded');
  tc.assertEqual('the reloaded library exports the same regions', json(full.rules?.regions ?? null), json(reloaded.rules?.regions ?? null));

  // ── 4. all three erased: the room is the one that was pasted ──
  if (!await openRoom('erase')) return;
  doc().querySelector('#labSetPalette button[data-type="erase"]')?.click();
  for (const [i, c] of [LOCK, DOOR, BUTTON].entries()) {
    clickCell(c.x, c.y);
    tc.reportCondition(`(${c.x},${c.y}) was erased`, !!await tc.pollForCondition(() => ops() === i + 1, `erase ${i + 1}`, WAIT, 50));
  }
  await closeRoom('erase');
  const erased = await reportRules('erased');
  tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(plain.library?.entries?.[0]?.payload ?? null)),
    json(sorted(erased.library?.entries?.[0]?.payload ?? null)));
  tc.assertEqual('…and exports the same regions', json(plain.rules?.regions ?? null), json(erased.rules?.regions ?? null));
});

/** ⛓ The second row's room: the way on is row 1; the key door on row 3 is the way round it. */
const LATCH = Object.freeze({ x: 2, y: 1 });
const TRAP = Object.freeze({ x: 4, y: 0 });
const HOLD = Object.freeze({ x: 6, y: 3 });
const PULSER = Object.freeze({ x: 8, y: 0 });
const testMazeLabTrapPulserTools = (tc) => inMazeLab(tc, {
  rowId: TRAP_ROW_ID, libraryId: 'trap_pulser_tools', name: 'F5 trap and pulser row: a way round',
  rows: ['##########', '#.........', '##.###.###', '##.....###', '##########'],
  item: { x: 7, y: 1, name: 'Past the arrows' }, exit: { x: 9, y: 1 }, obstacles: [{ x: 4, y: 3, id: 'door_red' }],
}, async ({ library, paste, reportRules, openRoom, closeRoom, arm, pick, clickCell, says, doc, ops }) => {
  // ── 1. as pasted: the way on is open, so nothing is asked for ──
  if (!await paste(library, 'the SET arm holds the one-room library')) return;
  const plain = await reportRules('plain');
  const regionsOf = (r) => json(r.rules?.regions ?? '');
  tc.reportCondition('the plain room exports its location, and asks for no key', regionsOf(plain).includes('Past the arrows') && !regionsOf(plain).includes('key_red'));

  // ── 2. a button that stays down and its trap, a held button and its pulser ──
  if (!await openRoom('author')) return;
  arm('mechButton');
  tc.reportCondition('the Button tool offers "Stays down"', pick('buttonLatch', 'Stays down'));
  clickCell(LATCH.x, LATCH.y);
  await says('the button that stays down is placed (M12)', `Placed a button at (${LATCH.x},${LATCH.y}). Once pressed, it stays down until the player leaves the room.`);
  arm('mechTrap');
  tc.reportCondition('"Arrows fly" offers S', pick('trapFacing', 'S'));
  clickCell(TRAP.x, TRAP.y);
  await says('the trap is placed (M15)', `Placed an arrow trap at (${TRAP.x},${TRAP.y}). It fires while the signal from button at (${LATCH.x},${LATCH.y}) is on.`);
  arm('mechPulser');
  clickCell(PULSER.x, PULSER.y);
  await says('a pulser cannot listen to the button that stays down (M22)', 'A pulser cannot listen to a button that stays down.');
  arm('mechButton');
  tc.reportCondition('the Button tool offers "Held down"', pick('buttonLatch', 'Held down'));
  clickCell(HOLD.x, HOLD.y);
  await says('the held button is placed (M12)', `Placed a button at (${HOLD.x},${HOLD.y}). It sends its signal while the player or a block is on it.`);
  arm('mechPulser');
  tc.reportCondition('"Listens to" offers the held button', pick('hears', `button at (${HOLD.x},${HOLD.y})`));
  clickCell(5, 1);
  await says('a pulser stands on a wall (M24)', 'A pulser must be on a wall tile, and can only reach open tiles.');
  clickCell(PULSER.x, PULSER.y);
  await says('the pulser is placed (M16)', `Placed a pulser at (${PULSER.x},${PULSER.y}). It pulses while the signal from button at (${HOLD.x},${HOLD.y}) is on.`);
  arm('mechTrap');
  clickCell(TRAP.x, TRAP.y); // ⛓ selects it; the next click on an open tile is its lane's
  clickCell(5, 1);
  await says('a tile joins the trap\'s lane (M17)', 'The arrow trap now covers (5,1).');
  tc.assertEqual('five room ops', 5, ops());
  await closeRoom('author');
  const full = await reportRules('authored');
  tc.reportCondition('rules.json asks for the key of the way round', regionsOf(full).includes('key_red'));
  tc.assertEqual('…and names no signal', json([]), json(['button_1_held', 'button_2_held'].filter((n) => regionsOf(full).includes(n))));
  const kept = full.library?.entries?.[0]?.payload ?? null;
  tc.assertEqual('the saved room holds the trap with its lane and the pulser with its reach', json(sorted({
    traps: [{ ...TRAP, id: 'trap_1', label: 'trap_1', lane: [{ x: 4, y: 1 }, { x: 5, y: 1 }] }],
    trapLib: { trap_1: { kind: 'arrow_trap', name: 'arrow trap', active: 'button_1_held', fires: 'while_active' } },
    pulsers: [{ ...PULSER, token: 'button_2_held', reach: [{ x: 8, y: 1 }] }],
  })), json(sorted({ traps: kept?.traps ?? null, trapLib: kept?.trapLib ?? null, pulsers: kept?.pulsers ?? null })));

  // ── 3. reloaded: the same export ──
  if (!full.library || !await paste(full.library, 'the SET arm holds the saved library')) return;
  const reloaded = await reportRules('reloaded');
  tc.assertEqual('the reloaded library exports the same regions', json(full.rules?.regions ?? null), json(reloaded.rules?.regions ?? null));

  // ── 4. all four erased: the room is the one that was pasted ──
  if (!await openRoom('erase')) return;
  doc().querySelector('#labSetPalette button[data-type="erase"]')?.click();
  for (const [i, c] of [PULSER, TRAP, HOLD, LATCH].entries()) {
    clickCell(c.x, c.y);
    tc.reportCondition(`(${c.x},${c.y}) was erased`, !!await tc.pollForCondition(() => ops() === i + 1, `erase ${i + 1}`, WAIT, 50));
  }
  await closeRoom('erase');
  const erased = await reportRules('erased');
  tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(plain.library?.entries?.[0]?.payload ?? null)),
    json(sorted(erased.library?.entries?.[0]?.payload ?? null)));
  tc.assertEqual('…and exports the same regions', json(plain.rules?.regions ?? null), json(erased.rules?.regions ?? null));
});

// ⛓ maze-finished-promises (⚖ the maintainer 2026-12-23) — an exit behind an item's gate asks for what opens it, and REPORT says so.
// Room 0: exit A, an item, a step the player takes westwards only with the Key, the entrance, exit B; A and B each linked to a corridor.
const GATE_ROW_ID = 'maze-lab-gate-in-the-way';
const CORRIDOR = Object.freeze({ width: 3, height: 3, tiles: [1, 1, 1, 0, 0, 0, 1, 1, 1], entrance: { x: 0, y: 1 },
  exits: [{ exit_id: 'out', x: 2, y: 1, side: 'E' }], obstacles: [], items: [], obstacleLib: {} });
const testMazeLabGateInTheWay = (tc) => inMazeLab(tc, {
  rowId: GATE_ROW_ID, libraryId: 'gate_in_the_way', name: 'Gate row: an item in front of an exit', rows: ['######', '......', '######'],
  item: { x: 1, y: 1, name: 'Chest' }, exit: { x: 5, y: 1 },
  payloads: [{
    width: 6, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 3, y: 1 },
    exits: [{ exit_id: 'west', x: 0, y: 1, side: 'W' }, { exit_id: 'east', x: 5, y: 1, side: 'E' }], obstacles: [], items: [{ x: 1, y: 1, id: 'slot_0' }],
    entry_gates: [{ x: 2, y: 1, dir: 'W', gate: 'k' }],
    obstacleLib: { k: { id: 'k', name: 'k', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Key' } } } },
  }, CORRIDOR, CORRIDOR],
  links: [{ from: [1, 'out'], to: [0, 'west'], one_way: false }, { from: [2, 'out'], to: [0, 'east'], one_way: false }],
}, async ({ library, paste, reportRules, doc }) => {
  if (!await paste(library, 'the SET arm holds the three rooms')) return;
  const { rules } = await reportRules('gate');
  const LINE = '[item_gate_in_the_way] gate_in_the_way: the gate on check "Chest" stands in the way: exit "east" now also asks for what opens it';
  const lines = () => [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent).filter((t) => t.includes('stands in the way'));
  await tc.pollForCondition(() => lines().length > 0, 'the REPORT has its line', WAIT, 100);
  // ⛔ MUTANT: `mazeSetBindings` without `reportRows`: the line is in the report's data and nobody sees it
  tc.assertEqual('the REPORT box shows one line for the exit behind the item', json([LINE]), json(lines()));
  const room = Object.values(rules?.preset_sidecars?.['1'] ?? {}).map((s) => s.playable_payload).find((p) => p?.width === 6) ?? null;
  tc.assertEqual('the finished room starts at the room\'s entrance, not on its first floor cell', json({ x: 3, y: 1 }), json(room?.entrance ?? null));
  const exits = Object.values(rules?.regions?.['1'] ?? {}).flatMap((r) => r.exits ?? []);
  const east = exits.find((e) => e.name === room?.exits.find((x) => x.x === 5)?.exitName) ?? null;
  tc.assertEqual('the exit behind the item asks for the Key', json({ rule: 'Has', args: { item_name: 'Key' } }), json(east?.access_rule ?? null));
});

registerTest({
  id: GATE_ROW_ID,
  name: 'Maze lab: an exit behind an item\'s gate asks for what opens it, and REPORT says so; the finished room starts at its entrance',
  description: 'maze-finished-promises (⚖ the maintainer 2026-12-23): the hosted maze lab on the row\'s own database (asserted absent). Three pasted '
    + 'rooms, linked; an item that needs the Key lies between two exits. REPORT shows the approved line, rules.json asks for the Key at the '
    + 'exit behind the item, and the finished room starts at the author\'s entrance. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabGateInTheWay,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

// ⛓ lab-item-rules (⚖ the maintainer 2026-12-23) — a rule typed on an item, by the lab's own controls, reaches the file, and the exit
// behind the item asks for it too. The same three rooms with no step in the way.
const ITEM_RULE_ROW_ID = 'maze-lab-item-rule';
const LAMP = Object.freeze({ rule: 'Has', args: { item_name: 'Lamp' } });
const testMazeLabItemRule = (tc) => inMazeLab(tc, {
  rowId: ITEM_RULE_ROW_ID, libraryId: 'item_rule', name: 'Item rule row: a rule typed on an item', rows: ['######', '......', '######'],
  item: { x: 1, y: 1, name: 'Chest' }, exit: { x: 5, y: 1 },
  payloads: [{
    width: 6, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], entrance: { x: 3, y: 1 },
    exits: [{ exit_id: 'west', x: 0, y: 1, side: 'W' }, { exit_id: 'east', x: 5, y: 1, side: 'E' }], obstacles: [], items: [{ x: 1, y: 1, id: 'slot_0' }], obstacleLib: {},
  }, CORRIDOR, CORRIDOR],
  links: [{ from: [1, 'out'], to: [0, 'west'], one_way: false }, { from: [2, 'out'], to: [0, 'east'], one_way: false }],
}, async ({ library, paste, reportRules, doc }) => {
  if (!await paste(library, 'the SET arm holds the three rooms')) return;
  const roomOf = (rules) => {
    const payload = Object.values(rules?.preset_sidecars?.['1'] ?? {}).map((s) => s.playable_payload).find((p) => p?.width === 6) ?? null;
    const regions = Object.values(rules?.regions?.['1'] ?? {});
    const exitAt = (x) => regions.flatMap((r) => r.exits ?? []).find((e) => e.name === payload?.exits.find((q) => q.x === x)?.exitName)?.access_rule ?? null;
    return { check: regions.flatMap((r) => r.locations ?? []).find((l) => l.name === 'Chest')?.access_rule ?? null, west: exitAt(0), gates: (payload?.obstacles ?? []).filter((o) => o.x === 1 && o.y === 1).length };
  };
  const plain = roomOf((await reportRules('plain')).rules);
  tc.reportCondition('before the rule is typed, nothing asks for the Lamp and no gate stands there', !json(plain).includes('Lamp') && plain.gates === 0);
  const el = (id) => doc()?.getElementById(id) ?? null;
  const set = (id, value) => {
    el(id).value = value;
    for (const type of ['input', 'change']) el(id).dispatchEvent(new (el(id).ownerDocument.defaultView.Event)(type, { bubbles: true }));
  };
  const target = await tc.pollForValue(() => [...(el('editSetRuleTarget')?.options ?? [])].find((o) => o.value === 'loc:Chest') ?? null, 'the access-rule form offers the item', WAIT, 100);
  tc.reportCondition('the access-rule form offers the item', !!target);
  if (!target) return;
  set('editSetRuleTarget', 'loc:Chest');
  set('editSetRuleJson', json(LAMP));
  el('editSetRuleCommit').click();
  const typed = roomOf((await reportRules('typed')).rules);
  const LINE = '[item_gate_in_the_way] item_rule: the gate on check "Chest" stands in the way: exit "west" now also asks for what opens it';
  const lines = () => [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent).filter((t) => t.includes('stands in the way'));
  await tc.pollForCondition(() => lines().includes(LINE), 'the REPORT has its line', WAIT, 100);
  tc.reportCondition('the REPORT box says that the exit behind the item asks for it too', lines().includes(LINE));
  // ⛓ lab-small-things (⚖ the maintainer 2026-12-24): no check here gives a Lamp. ⛔ MUTANT: the set's binding without `missingItemRows`.
  const missing = () => [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent).filter((t) => t.includes('[item_not_here]'));
  tc.assertEqual('the REPORT box says once that no check gives the Lamp',
    '[item_not_here] item_rule: the rule on check "Chest" names the item "Lamp", which no check here gives', missing().join(' | '));
  // ⛔ MUTANT: `deriveAtlas` adds a marked item without its rule: both are free
  tc.assertEqual('the downloaded file asks for the Lamp at the item and at the exit behind it, and the finished room has a gate on the item',
    json({ check: LAMP, west: LAMP, gates: 1 }), json(typed));
  // ⛓ the item the Chest itself holds is given here
  const held = { rule: 'Has', args: { item_name: 'Nothing' } };
  set('editSetRuleTarget', 'loc:Chest');
  set('editSetRuleJson', json(held));
  el('editSetRuleCommit').click();
  const given = roomOf((await reportRules('given')).rules);
  tc.assertEqual('a rule that names the item a check here gives is exported, without the line', json([held, []]), json([given.check, missing()]));
});

registerTest({
  id: ITEM_RULE_ROW_ID,
  name: 'Maze lab: a rule typed on an item is in the downloaded file, and the exit behind the item asks for it too',
  description: 'lab-item-rules (⚖ the maintainer 2026-12-23): the hosted maze lab on the row\'s own database (asserted absent). Three pasted '
    + 'rooms, linked; an item lies in front of an exit. Has(Lamp) is typed on the item with the access-rule form: REPORT shows the approved '
    + 'lines, also that no check here gives the Lamp, rules.json asks for the Lamp at the item and at the exit, and the finished room has the gate. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabItemRule,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
  id: ROW_ID,
  name: 'Maze lab: a button, the door it opens and a one-sided lock authored with the tools, saved, reloaded, exported; erased, the room is as it was',
  description: 'F5 lab-maze-mechanisms (⚖ the maintainer 1f216e17, 51dff996): the hosted maze lab on the row\'s own database (asserted absent). '
    + 'A one-room corridor: the Door tool refuses with nothing to listen to (M19); a button that stays down (M12), its door (M13), and a '
    + 'one-sided lock with a typed item (M20, M14) are placed; the lock\'s own entry gate cannot be changed by hand (M35). CLOSE, REPORT: '
    + 'rules.json asks for the item and names no signal; the library read back and pasted again exports the same; all three erased, the '
    + 'saved room equals the plain one. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabMechanismTools,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

registerTest({
  id: TRAP_ROW_ID,
  name: 'Maze lab: an arrow trap and a pulser authored with the tools, each on its button, saved, reloaded, exported; erased, the room is as it was',
  description: 'F5 lab-maze-mechanisms (⚖ the maintainer 1f216e17, 51dff996): the hosted maze lab on the row\'s own database (asserted absent). '
    + 'A room with a way on and a key door round it: a button that stays down (M12) sets an arrow trap off (M15), a tile joins its lane '
    + '(M17); a pulser refuses that button (M22) and a floor tile (M24), and is placed on a wall, listening to a held button (M16). CLOSE, '
    + 'REPORT: rules.json asks for the key and names no signal; the library read back and pasted again exports the same; all four '
    + 'erased, the saved room equals the plain one. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabTrapPulserTools,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

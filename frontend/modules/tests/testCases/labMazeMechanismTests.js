// ⛓ F5 lab-maze-mechanisms — the in-app row for THE LAB'S BUTTON, DOOR AND ONE-SIDED LOCK TOOLS: the hosted maze lab, on the row's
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

async function testMazeLabMechanismTools(tc) {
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
  const status = () => doc()?.getElementById('status')?.textContent ?? '';
  try {
    const [{ oneRoomLibrary }, { stampLibraryIdentity }, { memberReadsOf }, { emptyMazeOverlay }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenCore/labSetList.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeAtlasDerivation.js')),
    ]);
    const SIZE = { width: 9, height: 3 };
    const ROWS = ['#########', '#........', '#########'];
    const payload = {
      width: SIZE.width, height: SIZE.height, tiles: ROWS.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))),
      entrance: { x: 1, y: 1 }, obstacles: [],
      // ⛓ the lab's own saved form (what a close writes), so the erased room can be compared with it byte for byte
      exits: [{ exit_id: 'exit_0', x: 8, y: 1, side: 'E', exitName: 'exit_0', targetRegion: null, targetExitId: null, isBackExit: false, isTeleporter: false }],
      items: [{ x: 7, y: 1, id: 'slot_0', locationName: null }], obstacleLib: {}, itemLib: {}, longestShortestPath: 7,
    };
    const library = stampLibraryIdentity({ ...oneRoomLibrary('mechanism_tools', payload), name: 'F5 mechanism row: a corridor' });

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
    const named = { ...emptyMazeOverlay(), rooms: { 0: { locations: [{ item: 0, name: 'Past the lock', vanilla_item: 'Nothing' }] } } };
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
    const reportRules = async (label) => {
      const n = savedCount();
      doc().getElementById('editSetReport').click();
      const saved = await savedAfter(n, `the ${label} REPORT's save landed`);
      const rows = [...(doc()?.querySelectorAll('#editSetReportOut li') ?? [])].map((l) => l.textContent);
      const refused = rows.find((t) => t.includes('compileRegionAtlas REFUSED'));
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
      await savedAfter(n, `${label}: the close was filed`);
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

    // ── 1. the corridor as pasted ──
    if (!await paste(library, 'the SET arm holds the one-room library')) return tc.getOverallResult();
    const plain = await reportRules('plain');
    tc.reportCondition('the plain corridor exports its location, and asks for no Progressive Shield',
      json(plain.rules?.regions ?? '').includes('Past the lock') && !json(plain.rules?.regions ?? '').includes(SHIELD));

    // ── 2. a button, the door it opens, and a one-sided lock, authored with the tools ──
    if (!await openRoom('author')) return tc.getOverallResult();
    tc.assertEqual('the palette has no older Button brush', 0, doc().querySelectorAll('#labSetPalette button[data-type="button"]').length);
    arm('mechDoor');
    clickCell(DOOR.x, DOOR.y);
    await says('nothing sends a signal yet (M19)', 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.');
    tc.assertEqual('…and nothing was placed', 0, S()?.openRoomOps ?? null);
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
    if (!other) return tc.getOverallResult();
    other.value = SHIELD;
    change(other);
    tc.reportCondition('"Opens from" offers W', pick('lockSide', 'W'));
    clickCell(LOCK.x, LOCK.y);
    await says('the lock is placed (M14)', `Placed a one-sided lock at (${LOCK.x},${LOCK.y}). It opens with ${SHIELD} from the W side, and stays open until the player leaves the room.`);
    tc.assertEqual('three room ops', 3, S()?.openRoomOps ?? null);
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
    if (!full.library || !await paste(full.library, 'the SET arm holds the saved library')) return tc.getOverallResult();
    const reloaded = await reportRules('reloaded');
    tc.assertEqual('the reloaded library exports the same regions', json(full.rules?.regions ?? null), json(reloaded.rules?.regions ?? null));

    // ── 4. all three erased: the room is the one that was pasted ──
    if (!await openRoom('erase')) return tc.getOverallResult();
    doc().querySelector('#labSetPalette button[data-type="erase"]')?.click();
    for (const [i, c] of [LOCK, DOOR, BUTTON].entries()) {
      clickCell(c.x, c.y);
      tc.reportCondition(`(${c.x},${c.y}) was erased`, !!await tc.pollForCondition(() => S()?.openRoomOps === i + 1, `erase ${i + 1}`, WAIT, 50));
    }
    await closeRoom('erase');
    const erased = await reportRules('erased');
    tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(plain.library?.entries?.[0]?.payload ?? null)),
      json(sorted(erased.library?.entries?.[0]?.payload ?? null)));
    tc.assertEqual('…and exports the same regions', json(plain.rules?.regions ?? null), json(erased.rules?.regions ?? null));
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

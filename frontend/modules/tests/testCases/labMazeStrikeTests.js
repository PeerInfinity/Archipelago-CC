// ⛓ F4 lab-maze-strike-family — the in-app row for THE LAB'S STRIKE TOOLS: the hosted maze lab, on the row's OWN database
// (asserted absent at the start). A one-room library, a corridor with a location and one exit at its end: with nothing chosen the Breakable rock
// tool refuses (T12); with the strike item "Progressive Sword" typed through "Other item…" a click places a rock in the
// corridor (T14); a click on it selects it (outlined) and its line names the strike item and what uses it (T15); the Key
// select gives the strike its key; `Add strike item` gives the rock a second one and `Remove strike item` takes it away (⚖
// 0a8311ba; the saved room below holds no trace of it); the Strike stance tool adds the one tile it is struck from (drawn). CLOSE, REPORT:
// rules.json asks for the Progressive Sword at the location, where it asked for nothing before. The library read back from the
// database holds the rock and its strike item, and pasted again exports the same. The rock erased: the room's payload is
// the one the row pasted (⚖ the maintainer 3e17f274 Q3).
//
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back on its boot `src`,
//   the world reloaded. Registered after `labMazeHandRuleTests` and before `solverRouteTilesTests` (LAST).
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLab/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb, withLibrary } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-strike-rock';
const WAIT = 20000;
const SWORD = 'Progressive Sword';
const FIRE = 'Fire';
const ROCK = Object.freeze({ x: 4, y: 1 });

const appUrl = (rel) => new URL(rel, document.baseURI).href;
const json = (v) => JSON.stringify(v);
/** ⛓ The library database stores a document with its keys SORTED (content addressing): compare read-backs key-sorted. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

async function testMazeLabStrikeRock(tc) {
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
    const SIZE = { width: 7, height: 4 };
    const ROWS = ['#######', '#......', '#.....#', '#######'];
    // ⛓ row 2 is open only under (1..3), so a rock at (4,1) shuts the way and only (3,1) faces it
    const payload = {
      width: SIZE.width, height: SIZE.height, tiles: ROWS.flatMap((r, y) => [...r].map((c, x) => (c === '#' || (y === 2 && x > 3) ? 1 : 0))),
      entrance: { x: 1, y: 1 }, obstacles: [],
      // ⛓ the lab's own saved form (what a close writes), so the erased room can be compared with it byte for byte
      exits: [{ exit_id: 'exit_0', x: 6, y: 1, side: 'E', exitName: 'exit_0', targetRegion: null, targetExitId: null, isBackExit: false, isTeleporter: false }],
      items: [{ x: 5, y: 1, id: 'slot_0', locationName: null }], obstacleLib: {}, itemLib: {}, longestShortestPath: 5,
    };
    const library = stampLibraryIdentity({ ...oneRoomLibrary('strike_rock', payload), name: 'F4 strike row: a corridor' });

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
    const named = { ...emptyMazeOverlay(), rooms: { 0: { locations: [{ item: 0, name: 'Past the rock', vanilla_item: 'Nothing' }] } } };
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
    tc.reportCondition('the plain corridor exports its location, and asks for no Progressive Sword',
      json(plain.rules?.regions ?? '').includes('Past the rock') && !json(plain.rules?.regions ?? '').includes(SWORD));

    // ── 2. a rock, its key and its stance, authored with the tools ──
    if (!await openRoom('author')) return tc.getOverallResult();
    const labels = [...box().querySelectorAll('button')].map((b) => b.textContent.replace(/^\S+ (?=[A-Z])/, ''));
    tc.assertEqual('the tool box holds F3\'s three, F4\'s five, F5\'s five with F8\'s one, F6\'s two, and Moving hazard',
      json(['Exit (interior)', 'Entry gate', 'Delete exit', 'Breakable rock', 'Light pole', 'Rope', 'Strike stance', 'Block kind', 'Button', 'Door', 'One-sided lock', 'Lock with a rule', 'Arrow trap', 'Pulser', 'Place where blocks sink', 'Trap that pulls you in', 'Moving hazard']),
      json(labels));
    arm('rock');
    clickCell(ROCK.x, ROCK.y);
    await says('no strike item chosen (T12)', 'Choose a strike item first.');
    tc.assertEqual('…and nothing was placed', 0, S()?.openRoomOps ?? null);
    tc.reportCondition('the Strike item select offers "Other item…"', pick('strikeItem', 'Other item…'));
    const other = field('strikeItemOther');
    tc.reportCondition('…which opens a text box', !!other && !other.hidden);
    if (!other) return tc.getOverallResult();
    other.value = SWORD;
    change(other);
    clickCell(ROCK.x, ROCK.y);
    await says('the rock is placed (T14)', `Placed a rock at (${ROCK.x},${ROCK.y}), opened by ${SWORD}.`);
    tc.assertEqual('one room op', 1, S()?.openRoomOps ?? null);
    clickCell(ROCK.x, ROCK.y);
    await says('a click on the rock selects it and names its strike item (T15)',
      `The strike item is now ${SWORD}, on key automatic. It is used by: rock at (${ROCK.x},${ROCK.y}).`);
    tc.assertEqual('…it is outlined, and no op was recorded', json([`${ROCK.x},${ROCK.y}`, 1]), json([S()?.featureTool?.selected ?? null, S()?.openRoomOps ?? null]));
    tc.reportCondition('the Key select offers X', pick('strikeKey', 'X'));
    await says('the strike item\'s key (T15)', `The strike item is now ${SWORD}, on key X. It is used by: rock at (${ROCK.x},${ROCK.y}).`);
    // ⛓ lab-maze-strike-texts (⚖ the maintainer 0a8311ba, 2026-12-16): one strike item more, then fewer
    const press = (name) => field(name)?.click();
    press('removeStrikeItem');
    await says('the only strike item cannot be removed (T27)', `The rock at (${ROCK.x},${ROCK.y}) has no strike item that can open it.`);
    press('addStrikeItemButton');
    await says('Add with no item chosen (T12)', 'Choose a strike item first.');
    tc.reportCondition('the second Strike item select offers "Other item…"', pick('addStrikeItem', 'Other item…'));
    const more = field('addStrikeItemOther');
    tc.reportCondition('…which opens a text box', !!more && !more.hidden);
    if (!more) return tc.getOverallResult();
    more.value = FIRE;
    change(more);
    press('addStrikeItemButton');
    await says('a second strike item is added', `The rock at (${ROCK.x},${ROCK.y}) can now also be opened with ${FIRE}.`);
    const removes = () => [...box().querySelectorAll('button[data-feature="removeStrikeItem"]')];
    tc.assertEqual('each strike item has its own "Remove strike item"', json(['Remove strike item', 'Remove strike item']), json(removes().map((b) => b.textContent)));
    // ⛓ the Strike stance tool's `Strike item` picks which of the two the stance is for (⚖ the maintainer fb4e95e6)
    arm('stance');
    clickCell(ROCK.x, ROCK.y);
    await tc.pollForCondition(() => S()?.featureTool?.selected === `${ROCK.x},${ROCK.y}`, 'the stance tool selected the rock with two items', WAIT, 50);
    tc.assertEqual('with the stance tool: no Key, no buttons', 0,
      box().querySelectorAll('[data-feature="strikeKey"], [data-feature="removeStrikeItem"], [data-feature="addStrikeItemButton"]').length);
    tc.reportCondition(`its Strike item select offers ${FIRE}`, pick('strikeItem', FIRE));
    tc.reportCondition('its Strike facing select offers E', pick('strikeFacing', 'E'));
    clickCell(ROCK.x - 1, ROCK.y);
    await says('a stance for the second item', `The rock at (${ROCK.x},${ROCK.y}) can now be struck from (${ROCK.x - 1},${ROCK.y}) facing E with ${FIRE}.`);
    tc.assertEqual('…its arrow is drawn', 1, S()?.featureTool?.stancesDrawn ?? null);
    tc.reportCondition(`the select offers ${SWORD} again`, pick('strikeItem', SWORD));
    tc.reportCondition('…which has no stance, so no arrow', !!await tc.pollForCondition(() => S()?.featureTool?.stancesDrawn === 0, 'no arrow for the first item', WAIT, 50));
    arm('rock');
    clickCell(ROCK.x, ROCK.y);
    await tc.pollForCondition(() => removes().length === 2, 'the rock tool selected the rock', WAIT, 50);
    removes()[1]?.click();
    await says('…and removed again', `The rock at (${ROCK.x},${ROCK.y}) can no longer be opened with ${FIRE}.`);
    arm('stance');
    clickCell(ROCK.x - 1, ROCK.y);
    await says('no rock selected (T13)', 'Select a rock or pole, then click the tile the player strikes from.');
    clickCell(ROCK.x, ROCK.y);
    await tc.pollForCondition(() => S()?.featureTool?.selected === `${ROCK.x},${ROCK.y}`, 'the stance tool selected the rock', WAIT, 50);
    tc.reportCondition('the Strike facing select offers E', pick('strikeFacing', 'E'));
    clickCell(ROCK.x - 1, ROCK.y);
    await says('the stance is added', `The rock at (${ROCK.x},${ROCK.y}) can now be struck from (${ROCK.x - 1},${ROCK.y}) facing E with ${SWORD}.`);
    const drawn = await tc.pollForCondition(() => S()?.featureTool?.stancesDrawn === 1, 'one strike stance is drawn', WAIT, 50);
    tc.reportCondition('one strike stance is drawn', !!drawn);
    await closeRoom('author');
    const rock = await reportRules('rock');
    tc.reportCondition('rules.json asks for the Progressive Sword', json(rock.rules?.regions ?? '').includes(SWORD));
    const kept = rock.library?.entries?.[0]?.payload ?? null;
    tc.assertEqual('the saved room holds the rock and its strike item', json(sorted({
      rock: { id: 'rock_1', name: 'rock', kind: 'rock', clear_set: [], struck_by: ['strike_1'], at: '4,1', color: '#7a6a55', struck_from: { strike_1: ['3,1,E'] } },
      action_lib: { strike_1: { item: SWORD, primitive: 'strike', condition: 'strikes', key: 'x' } },
    })), json(sorted({ rock: kept?.obstacleLib?.rock_1 ?? null, action_lib: kept?.action_lib ?? null })));

    // ── 3. reloaded: the saved library pasted again exports the same ──
    if (!rock.library || !await paste(rock.library, 'the SET arm holds the saved library')) return tc.getOverallResult();
    const reloaded = await reportRules('reloaded');
    tc.assertEqual('the reloaded library exports the same regions', json(rock.rules?.regions ?? null), json(reloaded.rules?.regions ?? null));

    // ── 4. the rock erased: the room is the one that was pasted ──
    if (!await openRoom('erase')) return tc.getOverallResult();
    doc().querySelector('#labSetPalette button[data-type="erase"]')?.click();
    clickCell(ROCK.x, ROCK.y);
    tc.reportCondition('the rock was erased (one room op)', !!await tc.pollForCondition(() => S()?.openRoomOps === 1, 'the rock was erased', WAIT, 50));
    await closeRoom('erase');
    const erased = await reportRules('erased');
    tc.assertEqual('the erased room is saved exactly as the plain one', json(sorted(plain.library?.entries?.[0]?.payload ?? null)),
      json(sorted(erased.library?.entries?.[0]?.payload ?? null)));
    tc.assertEqual('…and exports the same regions', json(plain.rules?.regions ?? null), json(erased.rules?.regions ?? null));
  } catch (e) {
    tc.reportCondition(`the strike row ran without throwing: ${e.message}`, false);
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
  name: 'Maze lab: a breakable rock and its strike item authored with the tools, saved, reloaded, exported; erased, the room is as it was',
  description: 'F4 lab-maze-strike-family (⚖ the maintainer 3e17f274): the hosted maze lab on the row\'s own database (asserted absent). '
    + 'A one-room corridor: the Breakable rock tool refuses with no strike item (T12); with "Progressive Sword" typed through Other '
    + 'item… it places a rock (T14); a click selects it (T15), the Key select sets X, a second strike item is added and removed (0a8311ba), the Strike stance tool adds one stance. CLOSE, '
    + 'REPORT: rules.json asks for the Progressive Sword; the library read back and pasted again exports the same; the rock erased, the '
    + 'saved room equals the plain one. Frame put back; world reloaded; database deleted.',
  testFunction: testMazeLabStrikeRock,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

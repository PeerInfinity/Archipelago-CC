// ⛓ lab-maze-export-worker — the in-app row for THE EXPORT IN A WORKER (⚖ the maintainer da13fd05 Q1, 49d38b7b the
// five lines + (b′), 5ba9428d the progress line): the hosted maze lab, on the row's OWN database (asserted absent). A
// one-room library holding the fixtures' heavy hand-ruled room (`heavyHandRuleRoom`: nine gates, 768 inventories — its
// export takes seconds) is pasted; its export starts in the lab's worker at once.
//   1. While it runs: REPORT says it is being worked out (line 1), the rules door's why is line 2, Cancel (line 3) is
//      shown, the progress line (5ba9428d) names the room, and the lab keeps painting (largest rAF gap ≤ 200 ms).
//   2. Cancel: the REPORT says "Stopped" (line 4), Cancel hides, and the page is usable (room 0 opens and closes).
//   3. REPORT again: the run restarts and, when it settles, the REPORT re-runs BY ITSELF (one settle → one re-run, no
//      new worker run), without moving focus, caret or scroll; rules.json is written and equals the export's own
//      function run here (`rulesJsonOf`, the CLI's path) byte for byte; the nine hand rules are verified.
//
// ⛓ The row SETS its own state (⚖): its own database, the caches emptied first, the frame put back on its boot `src`,
//   the world reloaded. Registered after `labMazeHandRuleTests` (the lab door-set rows come first) and before
//   `solverRouteTilesTests` (LAST) in testDiscovery / init-bundled.
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { labPanelInstances } from '../../procgenLabPanel/labRoomEditor.js';
import { restoreWorld } from './labApworldDoorTests.js';
import { clearCaches, dbNameOf, endRowDb, startRowDb } from './labLibraryPlayTests.js';

const ROW_ID = 'maze-lab-export-worker';
const WAIT = 20000;
/** ⛓ The heavy room's export on a slow runner: generous, and the row records the time it took. */
const RUN_WAIT = 180000;

const appUrl = (rel) => new URL(rel, document.baseURI).href;
const json = (v) => JSON.stringify(v);

async function testMazeLabExportWorker(tc) {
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
  const X = () => S()?.exportWorker ?? null;
  /** The REPORT's last row, as the readout prints it: `[kind] text`. */
  const lastRow = () => S()?.report?.rows?.at(-1) ?? null;
  const compileRow = (text) => `[compile] ${text}`;
  try {
    const [fixtures, { stampLibraryIdentity }, texts, derivation, { compileRegionAtlas }, { mazeLabAtlasDoor }, { stampAtlasIdentity }] = await Promise.all([
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeHandRule.fixtures.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionLibraryValidator.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeExportDerivations.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeAtlasDerivation.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionAtlasCompiler.js')),
      import(/* @vite-ignore */ appUrl('./modules/mazeRoom/mazeSetLab.js')),
      import(/* @vite-ignore */ appUrl('./modules/procgenPipeline/regionAtlasValidator.js')),
    ]);
    const library = stampLibraryIdentity({
      ...fixtures.oneRoomLibrary('heavy', fixtures.heavyHandRuleRoom()), name: 'export worker row: the heavy hand-ruled room',
    });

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

    const cancelBtn = () => doc()?.getElementById('editSetExportCancel') ?? null;
    const progressLine = () => doc()?.getElementById('editSetExportProgress') ?? null;
    const report = async (label, want) => {
      doc().getElementById('editSetReport').click();
      return tc.pollForCondition(() => lastRow() === compileRow(want), `${label}: the REPORT ran`, WAIT, 50);
    };

    const paste = async (label) => {
      const note = () => doc()?.getElementById('labSetLoadNote')?.textContent ?? '';
      doc().getElementById('labSetLoadNote').textContent = '';
      doc().getElementById('labSetText').value = json(library);
      doc().getElementById('labSetLoad').click();
      const ok = await tc.pollForCondition(() => note() !== '' && S()?.library_id === library.library_id && S()?.mounted === true,
        label, 30000, 50);
      tc.reportCondition(label, !!ok);
      return !!ok;
    };

    // ── paste: the run starts at once ──
    if (!await paste('the SET arm holds the heavy one-room library')) return tc.getOverallResult();
    const running = await tc.pollForCondition(() => X()?.running, 'the export run started', WAIT, 20);
    tc.reportCondition(`the export run started in the worker (${json(X())})`, !!running);

    // ── 1. while it runs ──
    await report('pending', texts.EXPORT_PENDING_TEXT);
    tc.assertEqual('pending: the REPORT row is line 1 (49d38b7b)', compileRow(texts.EXPORT_PENDING_TEXT), lastRow());
    tc.reportCondition('pending: a warning, not an error', S()?.report?.errors === 0);
    tc.assertEqual('pending: the rules door\'s why is line 2 (49d38b7b)', texts.EXPORT_PENDING_WHY, S()?.report?.rulesWhy ?? null);
    tc.reportCondition('pending: Cancel (line 3) is shown', cancelBtn()?.hidden === false && cancelBtn()?.textContent === texts.EXPORT_CANCEL_LABEL);
    const line = await tc.pollForValue(() => (progressLine()?.hidden === false ? progressLine().textContent : null),
      'pending: the progress line is shown', WAIT, 50);
    tc.log(`progress: "${line}"`);
    tc.reportCondition(`pending: the progress line names the room (5ba9428d) — "${line}"`,
      /^Room 1 of 1 \(heavy\): (finding its rules from start \d+ of \d+|checking hazards|checking hand rules, \d+ of \d+)\. \d+ s so far\.$/.test(line ?? ''));
    // the lab keeps painting while the worker works
    const gaps = await new Promise((resolve) => {
      const w = win();
      let last = w.performance.now();
      let worst = 0;
      const t0 = last;
      const tick = (t) => {
        worst = Math.max(worst, t - last);
        last = t;
        if (t - t0 < 1500 && X()?.running) w.requestAnimationFrame(tick);
        else resolve({ worst, span: t - t0 });
      };
      w.requestAnimationFrame(tick);
    });
    tc.log(`rAF: largest gap ${gaps.worst.toFixed(1)} ms over ${gaps.span.toFixed(0)} ms`);
    tc.reportCondition(`pending: the lab keeps painting — largest frame gap ${gaps.worst.toFixed(1)} ms ≤ 200 ms`, gaps.worst <= 200);

    // ── 2. Cancel ──
    const stillRunning = X()?.running ?? null;
    tc.reportCondition('the run was still going when Cancel was pressed (the room is heavy enough)', !!stillRunning);
    cancelBtn().click();
    const stopped = await tc.pollForCondition(() => lastRow() === compileRow(texts.EXPORT_CANCELLED_TEXT), 'Cancel: the REPORT says Stopped', WAIT, 50);
    tc.reportCondition('Cancel: the REPORT row is line 4 (49d38b7b), a warning', !!stopped && S()?.report?.errors === 0
      && S()?.report?.rulesWhy === texts.EXPORT_CANCELLED_TEXT);
    tc.reportCondition('Cancel: no run, Cancel hidden, no progress line',
      !X()?.running && cancelBtn()?.hidden === true && progressLine()?.hidden === true);
    tc.assertEqual('Cancel: counted once', 1, X()?.cancels ?? null);
    doc().getElementById('editSetRowOpen_0').click();
    const opened = await tc.pollForCondition(() => S()?.openRoom === 0, 'after Cancel: room 0 opens', WAIT, 50);
    doc().getElementById('editRoomClose').click();
    const closed = await tc.pollForCondition(() => S()?.openRoom === null, 'after Cancel: room 0 closes', WAIT, 50);
    tc.reportCondition('after Cancel: the page is usable (room 0 opens and closes)', !!opened && !!closed);
    // ⛓ the close captures the room (`mazeLabCapture`), which may re-spell the payload and so move the atlas id's rooms
    //   hash; the file is pasted again, so the record the lab holds is exactly the one rebuilt below for the CLI side
    if (!await paste('the file pasted again (the record is the file\'s)')) return tc.getOverallResult();

    // ── 3. REPORT restarts; the settle re-runs REPORT by itself, once, and starts no new run ──
    const t0 = performance.now();
    tc.reportCondition('restart: pending again', !!await report('restart', texts.EXPORT_PENDING_TEXT));
    tc.reportCondition('restart: the run is going', !!X()?.running);
    const runsAtStart = X()?.runs ?? null;
    const autoAtStart = X()?.autoReports ?? null;
    const box = doc().getElementById('labSetText');
    box.focus();
    box.setSelectionRange(3, 7);
    const scrollY = win().scrollY;
    const settled = await tc.pollForCondition(() => !X()?.running && X()?.autoReports > autoAtStart, 'the run settled and the REPORT re-ran', RUN_WAIT, 50);
    const seconds = (performance.now() - t0) / 1000;
    tc.log(`the heavy room's export took ${seconds.toFixed(1)} s from REPORT to the finished report`);
    tc.reportCondition('the REPORT re-ran by itself when the run settled, and is no longer pending',
      !!settled && lastRow() !== compileRow(texts.EXPORT_PENDING_TEXT) && S()?.report?.rulesAllowed === true);
    await new Promise((r) => setTimeout(r, 1000));
    tc.reportCondition(`one settle → ONE re-run and NO new worker run (${json(X())})`,
      X()?.autoReports === autoAtStart + 1 && X()?.runs === runsAtStart && !X()?.running);
    tc.reportCondition('the re-run moved neither focus, caret nor scroll',
      doc().activeElement === box && box.selectionStart === 3 && box.selectionEnd === 7 && win().scrollY === scrollY);
    tc.reportCondition(`the result was served from the worker's run (${json(X())})`, (X()?.hits ?? 0) >= 1 && X()?.failures === 0 && X()?.staleKeys === 0);

    // rules.json: written, and equal to the export's own function run here
    const presses = win().__editorSetRulesPresses ?? 0;
    doc().getElementById('editDownloadRules').click();
    const rules = await tc.pollForValue(() => (win().__editorSetRulesPresses > presses ? win().__editorSetRulesOut ?? null : null),
      'rules.json was written', WAIT, 50);
    tc.reportCondition('rules.json was written', !!rules);
    const record = { library, overlay: derivation.emptyMazeOverlay() };
    // ⛓ through the lab's atlas door, as every door of the arm compiles (`maze-lab-<8 hex>`; `mazeLabAtlasDoor`)
    const door = mazeLabAtlasDoor({ compileRegionAtlas, stampAtlasIdentity, recordOf: () => record });
    const cli = derivation.rulesJsonOf({ record: () => record, ops: () => [] }, {}, { compileRegionAtlas: door.compileRegionAtlas });
    tc.reportCondition('rules.json equals the export\'s own function (the CLI\'s path, through the lab\'s atlas door), byte for byte', json(rules) === json(cli.rules));
    if (json(rules) !== json(cli.rules)) {
      const a = json(rules);
      const b = json(cli.rules);
      let k = 0;
      while (k < a.length && a[k] === b[k]) k += 1;
      tc.log(`lab ${a.length} B vs cli ${b.length} B; first difference at ${k}: lab "${a.slice(Math.max(0, k - 60), k + 60)}" · cli "${b.slice(Math.max(0, k - 60), k + 60)}"`, 'warn');
    }
    const verdicts = (rules?.provenance?.['1']?.hand_rules ?? []).map((h) => h.verdict);
    tc.assertEqual('the nine hand rules are verified (no clock: never "unverified: time")', json(Array(9).fill('verified')), json(verdicts));
  } catch (e) {
    tc.reportCondition(`the export-worker row ran without throwing: ${e.message}`, false);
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
  name: 'Maze lab: a heavy room\'s export runs in the background — REPORT says so, Cancel stops it, and the finished report arrives by itself',
  description: 'lab-maze-export-worker: the hosted maze lab on the row\'s own database (asserted absent). The heavy hand-ruled '
    + 'room (nine gates, 768 inventories) pasted as a one-room library: its export starts in the worker; REPORT shows line 1, '
    + 'the rules door line 2, Cancel and the progress line; the lab keeps painting (rAF gap ≤ 200 ms). Cancel → line 4, the '
    + 'page usable. REPORT again → the run settles and the REPORT re-runs by itself once, no new run, focus/caret/scroll '
    + 'kept; rules.json equals the CLI path byte for byte, nine hand rules verified. Frame put back; world reloaded; '
    + 'database deleted.',
  testFunction: testMazeLabExportWorker,
  category: 'Lab sets: maze',
  enabled: false, // off by default — runs only in the test-substrates mode
});

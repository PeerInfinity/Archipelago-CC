// ⛓ lab-edit-level-picker (⚖ the maintainer 2026-12-10 f9883018: "Same ◀ level ▶ box" + "Ask first"; 2026-12-11 594d8e4c:
// "No, unless edited since") — the in-app row for the Seedling lab's EDIT-arm level box.
//
// The row SETS its own state (⚖): it makes sure a Seedling lab panel is on screen (the room-editor host's own opener),
// navigates the frame to `?source=edit&level=1`, stubs the frame's `window.confirm` (recording every text, answering
// what each step needs) and, at the end, puts the confirm back and reloads the frame on its boot query (`freshLabPage`).
// No game is started. Registered after the lab door-set rows and before `solverRouteTilesTests.js`, which stays LAST.
//
// Steps (each asserts the open level's BASE is the committed atlas, `__editorEdit.base`, and the box and `?level=`
// name it):
//   A  clean ▶ → the next atlas level opens, NO confirm, the URL updates;
//   B  one PAINT edit, ▶ with Cancel → the confirm text is the maintainer's byte for byte; the level, its edit and the URL stay;
//   C  Download the PAYLOAD → ▶ → NO confirm (a room download keeps the edits, 594d8e4c);
//   D  PAINT, Download the PAYLOAD, PAINT, UNDO (back to the downloaded list) → ▶ → NO confirm;
//   E  PAINT, Download the PAYLOAD, PAINT (edited since) → ▶ with OK → confirm asked; level M opens clean (0 edits),
//      the URL says level=M.
// ⛔ MUTANTS: an open through a set-room base → "base is the atlas" reds; confirm skipped when dirty → B/E red;
//   confirm called when clean → A/C/D red; the URL not written → every step's URL check reds; a download that does not
//   mark → C/D red.
import { registerTest } from '../testRegistry.js';
import { labPanelInstances } from '../../procgenLabPanel/labRoomEditor.js';
import { ensureRoomEditorHost } from '../../procgenPipeline/regionEditors.js';
import { freshLabPage } from './labEditPlayItTests.js';

const ROW_ID = 'seedling-js-runtime-lab-edit-level-picker';
const START_LEVEL = 1;
const prompt = (n, m) => `Level ${n} has unsaved edits. Discard them and open level ${m}?`;

async function editLevelPicker(tc) {
  const lab = () => labPanelInstances().find((p) => p.substrate === 'seedling') ?? null;
  const win = () => lab()?.iframe?.contentWindow ?? null;
  const doc = () => { try { return lab()?.iframe?.contentDocument ?? null; } catch { return null; } };
  const ed = () => { try { return win()?.__editorEdit ?? null; } catch { return null; } };
  const urlLevel = () => { try { return new URLSearchParams(win().location.search).get('level'); } catch { return null; } };
  const asked = [];
  let answer = false;
  let stubbed = null;
  try {
    const host = await ensureRoomEditorHost('flash_seedling');
    tc.reportCondition(`a Seedling lab panel is on screen (${host?.ok ? (host.opened ? 'opened by the row' : 'already open') : host?.why})`,
      !!host?.ok && !!lab());
    if (!lab()) return tc.getOverallResult();
    try { lab().raise?.(); } catch { /* best effort */ }

    lab().navigate(`?source=edit&level=${START_LEVEL}`);
    const ready = await tc.pollForValue(() => {
      const e = ed();
      const box = doc()?.getElementById('editLevel');
      return e?.base?.kind === 'atlas' && e.base.level === START_LEVEL && box && box.value === String(START_LEVEL)
        && !box.disabled && doc()?.getElementById('genEditTool') ? e : null;
    }, `the lab's EDIT arm holds atlas level ${START_LEVEL}, its level box enabled`, 60000, 100);
    tc.reportCondition(`the EDIT arm opened atlas level ${START_LEVEL} and the box names it`, !!ready);
    if (!ready) return tc.getOverallResult();

    stubbed = win().confirm;
    win().confirm = (text) => { asked.push(String(text)); return answer; };

    /** Press ◀/▶ and wait for the open level to move off `from` (or a timeout → null). */
    const press = async (id, from, what) => {
      doc().getElementById(id).click();
      return tc.pollForValue(() => {
        const e = ed();
        return e?.base?.level !== undefined && e.base.level !== from && e.edits === 0 ? e : null;
      }, what, 30000, 50);
    };
    const opened = (e, label) => {
      const lv = e?.base?.level;
      tc.assertEqual(`${label}: the open room's base is the committed ATLAS level, and the box and ?level= name it`,
        `atlas/${lv}/${lv}/0`, `${e?.base?.kind}/${doc()?.getElementById('editLevel')?.value}/${urlLevel()}/${e?.edits}`);
      return lv;
    };
    /** One PAINT click that makes exactly one edit (the lab's own tool, as the Play it row paints). */
    const paint = async (label) => {
      const tool = doc().getElementById('genEditTool');
      tool.value = 'paint';
      tool.dispatchEvent(new (win().Event)('change', { bubbles: true }));
      const chips = await tc.pollForValue(() => {
        const all = [...doc().querySelectorAll('#genEditTileArt canvas[data-column]')];
        return all.length > 1 ? all : null;
      }, 'the lab\'s tile palette is drawn', 30000, 100);
      if (!chips) return false;
      const canvas = doc().getElementById('canvas');
      const before = ed().edits;
      for (const chip of [chips[3] ?? chips[1], chips[1], chips[2]].filter(Boolean)) {
        chip.dispatchEvent(new (win().MouseEvent)('click', { bubbles: true }));
        for (const [tx, ty] of [[2, 2], [3, 2], [4, 2], [2, 3], [5, 5], [8, 4]]) {
          canvas.scrollIntoView({ block: 'center' });
          const r = canvas.getBoundingClientRect();
          const lv = ed().level;
          canvas.dispatchEvent(new (win().MouseEvent)('click', {
            bubbles: true,
            clientX: r.left + ((tx + 0.5) * r.width) / lv.width,
            clientY: r.top + ((ty + 0.5) * r.height) / lv.height,
          }));
          const made = await tc.pollForValue(() => (ed().edits > before ? true : null), `${label}: a PAINT click made an edit`, 1500, 50);
          if (made) {
            tc.assertEqual(`${label}: one PAINT click made exactly one edit`, before + 1, ed().edits);
            return true;
          }
        }
      }
      tc.reportCondition(`${label}: a PAINT click made an edit`, false);
      return false;
    };
    const downloadPayload = () => doc().getElementById('editDownload').click();

    // ── A: clean ▶ — no confirm ──
    const a = await press('editNext', START_LEVEL, 'A: ▶ opened the next level');
    tc.reportCondition('A: ▶ on a clean room opened the next atlas level', !!a);
    if (!a) return tc.getOverallResult();
    const l2 = opened(a, 'A');
    tc.assertEqual('A: a clean switch called NO confirm', 0, asked.length);

    // ── B: dirty ▶, Cancel — kept ──
    if (!await paint('B')) return tc.getOverallResult();
    answer = false;
    doc().getElementById('editNext').click();
    await tc.pollForValue(() => (asked.length > 0 ? true : null), 'B: the confirm was asked', 5000, 50);
    tc.assertEqual('B: ONE confirm was asked', 1, asked.length);
    const m = Number(/open level (\d+)\?$/.exec(asked[0] ?? '')?.[1]);
    tc.assertEqual('B: the confirm text is the maintainer\'s, byte for byte', prompt(l2, m), asked[0] ?? null);
    tc.assertEqual('B: Cancel kept the level, its edit, the box and the URL', `atlas/${l2}/1/${l2}/${l2}`,
      `${ed()?.base?.kind}/${ed()?.base?.level}/${ed()?.edits}/${doc().getElementById('editLevel').value}/${urlLevel()}`);

    // ── C: download → ▶ — no confirm ──
    downloadPayload();
    const c = await press('editNext', l2, 'C: ▶ after a download opened the next level');
    tc.reportCondition('C: after Download the PAYLOAD, ▶ opened the next level', !!c);
    if (!c) return tc.getOverallResult();
    const l3 = opened(c, 'C');
    tc.assertEqual('C: download → switch called NO confirm (594d8e4c)', 1, asked.length);

    // ── D: paint, download, paint, undo → ▶ — no confirm ──
    if (!await paint('D1')) return tc.getOverallResult();
    downloadPayload();
    if (!await paint('D2')) return tc.getOverallResult();
    doc().getElementById('genEditUndo').click();
    await tc.pollForValue(() => (ed()?.edits === 1 ? true : null), 'D: UNDO back to the downloaded list', 5000, 50);
    tc.assertEqual('D: UNDO left the downloaded list (one edit)', 1, ed()?.edits);
    const d = await press('editNext', l3, 'D: ▶ after an undo back to the download opened the next level');
    tc.reportCondition('D: undo back to the downloaded state → ▶ opened the next level', !!d);
    if (!d) return tc.getOverallResult();
    const l4 = opened(d, 'D');
    tc.assertEqual('D: undo back to the downloaded state → switch called NO confirm', 1, asked.length);

    // ── E: paint, download, paint → ▶ with OK — asked; M opens clean ──
    if (!await paint('E1')) return tc.getOverallResult();
    downloadPayload();
    if (!await paint('E2')) return tc.getOverallResult();
    answer = true;
    const e = await press('editNext', l4, 'E: ▶ with OK opened the next level');
    tc.assertEqual('E: download → edit → switch asked ONE more confirm', 2, asked.length);
    const mE = Number(/open level (\d+)\?$/.exec(asked[1] ?? '')?.[1]);
    tc.assertEqual('E: …with the maintainer\'s text', prompt(l4, mE), asked[1] ?? null);
    tc.reportCondition('E: OK discarded the edits and opened level M', !!e);
    if (e) {
      const l5 = opened(e, 'E');
      tc.assertEqual('E: the level opened is the one the confirm named', mE, l5);
    }
  } catch (err) {
    tc.reportCondition(`the EDIT level picker row ran without throwing: ${err.message}`, false);
  } finally {
    try { if (stubbed && win()) win().confirm = stubbed; } catch { /* best effort */ }
    try {
      if (lab()) tc.reportCondition('the lab frame is a fresh page on its boot query again', !!await freshLabPage(tc, lab, 'after the level picker row'));
    } catch { /* best effort */ }
  }
  return tc.getOverallResult();
}

registerTest({
  id: ROW_ID,
  name: 'Seedling lab: the EDIT arm\'s level box opens atlas levels, asks before dropping unsaved edits',
  description: 'lab-edit-level-picker (⚖ the maintainer f9883018, 594d8e4c): on the hosted lab\'s EDIT arm, ▶ opens the next '
    + 'committed atlas level and writes ?level=; with an edit, ▶ asks "Level N has unsaved edits. Discard them and open '
    + 'level M?" — Cancel keeps the level, its edit and the URL, OK opens M clean; a room download keeps the edits '
    + '(no confirm after it, nor after an undo back to it; a confirm after an edit since).',
  testFunction: editLevelPicker,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

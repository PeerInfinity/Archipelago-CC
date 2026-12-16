/**
 * ⛓ lab-editor-fold-documents (⚖ the maintainer 2026-11-30 "Yes, fold them by default") — **THE EDITOR OPENS A LAB rules.json
 * WITH ITS EMBEDDED DOCUMENTS FOLDED.**
 *
 * The row sets its own state: ONE lab rules.json (the text the lab writes, `stringifyLabRulesJson` of the lab compile's
 * rules, carrying `region_atlas[1].level_set_document` and `atlas_document`) through the Presets panel's file door,
 * the Editor (CodeMirror) panel shown on its rules source. Asserted:
 *  · the folds are exactly the two documents' values (the ranges `findEmbeddedDocumentRanges` names), and the visible
 *    height is far below the text's line count;
 *  · a click on the first placeholder opens that one; the other stays folded;
 *  · the panel's document is byte-equal to the loaded text and to the Editor service's content (folding is view-only);
 *  · CONTROL: a preset the row loads ITSELF (the starting world if it was a preset, else the lab door rows' default
 *    preset, `loadOtherWorld`) shows NO fold. ⛔ The row cannot assume it starts on a preset: in the seedling-js batch
 *    the row before it leaves a lab bundle loaded.
 * ⛔ MUTANT: no fold on render → "exactly the two documents" reds; a fold that changes text → "byte-equal" reds.
 */
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { editorDataService } from '../../editorCore/index.js';
import { EditorView, foldedRanges } from '../../editorCodeMirror6/codemirror6Imports.js';
import { findEmbeddedDocumentRanges } from '../../editorCodeMirror6/embeddedDocumentFolds.js';
import { stringifyLabRulesJson } from '../../procgenCore/labRulesText.js';
import { buildWatchSet, loadOtherWorld, restoreWorld } from './labApworldDoorTests.js';
import { loadFile } from './labSelfContainedTests.js';

const PANEL_ID = 'editorCodeMirror6Panel';
const frames = (n = 2) => new Promise((resolve) => {
  const step = (k) => (k <= 0 ? resolve() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});

/** The Editor panel's live view, once it shows exactly the service's current text; null on timeout. */
async function shownEditor(tc, what) {
  tc.eventBus.publish('ui:activatePanel', { panelId: PANEL_ID }, 'tests');
  return tc.pollForValue(() => {
    const dom = document.querySelector('.codemirror6-editor .cm-editor');
    const view = dom ? EditorView.findFromDOM(dom) : null;
    if (!view) return null;
    const text = editorDataService.getContent('rules').text;
    return view.state.doc.length === text.length && view.state.doc.toString() === text ? view : null;
  }, `the Editor shows ${what}`, 20000, 100);
}

const spansOf = (state) => {
  const spans = [];
  foldedRanges(state).between(0, state.doc.length, (from, to) => { spans.push(`${from}:${to}`); });
  return spans.sort();
};

async function editorFoldsDocuments(tc) {
  const ctx = buildContext({ eventBus: tc.eventBus });
  const before = ctx.rulesSource();
  const previousSource = editorDataService.getCurrentSourceKey();
  try {
    editorDataService.setCurrentSourceKey('rules');
    const built = await buildWatchSet({ withTree: true });
    // ⛓ lab-rules-tile-rows-compact: the lab's writer (and the Editor's), so the loaded text is the one the Editor shows.
    const text = stringifyLabRulesJson(built.rules, { indent: 2 });
    const expected = findEmbeddedDocumentRanges(text);
    tc.log(`the lab rules.json is ${text.length} bytes; its documents: ${JSON.stringify(expected.map((r) => [r.player, r.key, r.to - r.from]))}`);
    tc.assertEqual('the lab rules.json carries both embedded documents for its one player',
      '1/level_set_document,1/atlas_document', expected.map((r) => `${r.player}/${r.key}`).join(','));

    if (!await loadFile(tc, new File([text], 'rules.json', { type: 'application/json' }))) return tc.getOverallResult();
    const view = await shownEditor(tc, 'the lab rules');
    if (!view) return tc.getOverallResult();
    await frames();

    // ── 1. folded: exactly the two documents' values ──
    tc.assertEqual('the folds are exactly the two documents\' values (brace to brace)',
      expected.map((r) => `${r.from}:${r.to}`).sort().join(' '), spansOf(view.state).join(' '));
    const lines = view.state.doc.lines;
    const visible = Math.round(view.contentHeight / view.defaultLineHeight);
    tc.log(`text lines ${lines}, visible lines ${visible}`);
    tc.reportCondition(`the visible height is far below the text's line count (${visible} of ${lines} lines)`,
      visible > 0 && visible * 2 < lines);

    // ── 2. a click opens one ──
    view.dispatch({ effects: EditorView.scrollIntoView(expected[0].from, { y: 'center' }) });
    await frames(3);
    const placeholder = await tc.pollForValue(() => view.dom.querySelector('.cm-foldPlaceholder'),
      'the first document\'s fold placeholder is drawn', 5000, 50);
    if (placeholder) {
      placeholder.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await frames();
    }
    tc.assertEqual('a click on the first placeholder opens that document; the other stays folded',
      `${expected[1].from}:${expected[1].to}`, spansOf(view.state).join(' '));

    // ── 3. view-only ──
    const doc = view.state.doc.toString();
    tc.reportCondition('the panel\'s document is byte-equal to the loaded text', doc === text);
    tc.reportCondition('the Editor service\'s content is byte-equal to the panel\'s document', editorDataService.getContent('rules').text === doc);

    // ── 4. CONTROL: a preset (loaded by the row itself) shows no fold ──
    await loadOtherWorld(tc, ctx, before);
    const preset = ctx.rulesSource();
    tc.reportCondition(`CONTROL: the row loaded a preset itself (${preset})`, typeof preset === 'string' && preset.startsWith('./presets/'));
    const presetView = await shownEditor(tc, `the preset ${preset}`);
    if (presetView) {
      await frames();
      tc.assertEqual('CONTROL: the preset has no embedded documents, and the Editor shows NO fold', '0/0',
        `${findEmbeddedDocumentRanges(presetView.state.doc.toString()).length}/${foldedRanges(presetView.state).size}`);
    }
  } catch (e) {
    tc.reportCondition(`the editor-fold row ran without throwing: ${e.message}`, false);
  } finally {
    try { editorDataService.setCurrentSourceKey(previousSource); } catch { /* best effort */ }
    await restoreWorld(tc, ctx, before);
  }
  return tc.getOverallResult();
}

registerTest({
  id: 'seedling-js-runtime-lab-editor-folds-documents',
  name: 'Seedling lab: the Editor opens a lab rules.json with its embedded documents folded',
  description: 'lab-editor-fold-documents: ONE lab rules.json through the Presets file door, the Editor shown on its '
    + 'rules: the folds are exactly region_atlas[1].level_set_document and atlas_document (brace to brace), the visible '
    + 'height far below the line count; a click opens one; the document stays byte-equal to the loaded text and the '
    + 'service; CONTROL: a preset the row loads itself shows no fold.',
  testFunction: editorFoldsDocuments,
  category: 'Seedling JS lab',
  enabled: false, // off by default — runs only in the test-substrates mode
});

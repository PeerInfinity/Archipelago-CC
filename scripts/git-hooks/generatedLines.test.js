/**
 * generatedLines.js reads the stamps producers leave in their output. These rows hold it
 * to the producers' own lists and markers, so a producer that changes its stamp, or a new
 * output of one, is a red here and not a commit refused over a line nobody may edit.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ACTION_PRESET_DRIVER, generatedSpans, producerOfLine } from './generatedLines.js';
import { ACTION_GRAPH_DRIVER } from '../../frontend/modules/actionNodes/actionGraphCompiler.js';
import { committedActionPresets } from '../procgen/action-nodes-compile.mjs';
import { DEFAULT_OUT, HEADER, markdownMarkers } from '../procgen/reference/lib.mjs';
import { LIST_BEGIN, LIST_END, MODULE_DOC, renderGuides } from '../tutorials/generate-tutorial-docs.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
/** Generated from the first line to the last, and by a producer that exists. */
function expectWhole(rel) {
  const text = read(rel);
  const [span, ...more] = generatedSpans(rel, text);
  expect(more, rel).toEqual([]);
  expect(span, rel).toMatchObject({ from: 1, to: text.split('\n').length });
  expect(existsSync(join(REPO, span.by)), span.by).toBe(true);
}

describe('the producers\' own output lists', () => {
  it('every module of the procgen reference, and the quick-launch index, is generated throughout', () => {
    const dir = relative(REPO, DEFAULT_OUT);
    const files = readdirSync(DEFAULT_OUT);
    expect(files).toEqual(expect.arrayContaining(['docsIndex.js', 'instruments.js']));
    for (const f of files) {
      expect(read(join(dir, f)).split('\n')[0]).toBe(HEADER);
      expectWhole(join(dir, f));
    }
    expectWhole('frontend/modules/quickLaunch/generated/docsIndex.js');
  });

  it('every preset compiled from an action graph is generated throughout, and no other preset is', () => {
    expect(ACTION_PRESET_DRIVER).toBe(ACTION_GRAPH_DRIVER);
    const presets = committedActionPresets();
    expect(presets.length).toBeGreaterThan(0);
    for (const { out } of presets) expectWhole(out);
    const other = 'frontend/presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
    expect(generatedSpans(other, read(other))).toEqual([]);
  });

  it('every tutorial guide is generated throughout', () => {
    const guides = renderGuides();
    expect(guides.length).toBeGreaterThan(0);
    for (const { doc } of guides) expectWhole(doc);
  });
});

describe('a partly generated document', () => {
  it('covers the region between a producer\'s markers, and not the prose around it', () => {
    const { begin, end } = markdownMarkers('a-table');
    const text = ['prose', begin, 'row', end, 'prose', LIST_BEGIN, 'item', LIST_END, 'prose'].join('\n');
    const spans = generatedSpans('docs/x.md', text);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => producerOfLine(spans, n))).toEqual([
      null, ...Array(3).fill('scripts/procgen/generate-procgen-reference.mjs'),
      null, ...Array(3).fill('scripts/tutorials/generate-tutorial-docs.mjs'), null]);
  });

  it('finds the regions of the committed documents', () => {
    for (const doc of ['docs/json/developer/procgen/README.md', MODULE_DOC]) {
      const spans = generatedSpans(doc, read(doc));
      expect(spans, doc).toHaveLength(1);
      expect(spans[0].from, doc).toBeGreaterThan(1);
      expect(producerOfLine(spans, 1), doc).toBe(null);
    }
  });

  it('a BEGIN with no END, or with another table\'s END, covers nothing', () => {
    const { begin } = markdownMarkers('a-table');
    expect(generatedSpans('docs/x.md', `${begin}\nrow`)).toEqual([]);
    expect(generatedSpans('docs/x.md', `${begin}\nrow\n${markdownMarkers('b-table').end}`)).toEqual([]);
  });

  it('markers and stamps quoted in other places cover nothing', () => {
    const { begin, end } = markdownMarkers('a-table');
    expect(generatedSpans('scripts/x.mjs', `${begin}\nrow\n${end}`)).toEqual([]);
    expect(generatedSpans('scripts/x.mjs', `import x;\n${HEADER}`)).toEqual([]);
  });
});

/** Every path by which a person loads rules asks first (otherWorldWarning.js), or is named here with its reason. */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Files that load rules without asking. */
const EXCEPTIONS = {
  'app/initialization/index.js': 'the listener: it carries out a load that was already published',
  'modules/stateManager/index.js': 'page start: nobody is logged in yet',
  'modules/client/core/messageHandler.js': "the client's own loads for the slot it connects as",
  'modules/tests/testController.js': 'the in-app test runner',
};
const isTest = (file) => /\.test\.js$|\.testkit\.js$/.test(file) || file.startsWith('modules/tests/testCases/');

/** Publishes the event, or hands rules to the state manager itself. */
const LOAD = /\.publish\w*\(\s*(?:\/\/[^\n]*\n\s*)*['"`]files:jsonLoaded['"`]|[sS]tateManager\w*\.loadRules\(/g;
const ASK = /=\s*confirmRulesLoad\(/g;
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (['node_modules', 'dist', '.git'].includes(entry.name) || path === join(FRONTEND, 'presets')) continue;
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(js|mjs|html)$/.test(entry.name)) yield path;
  }
}

const loaders = new Map();
for (const path of sources(FRONTEND)) {
  const file = relative(FRONTEND, path).replaceAll('\\', '/');
  if (isTest(file)) continue;
  const text = readFileSync(path, 'utf8');
  if (!text.includes('files:jsonLoaded') && !text.includes('loadRules(')) continue;
  const code = withoutComments(text);
  const loads = code.match(LOAD)?.length ?? 0;
  if (loads > 0) loaders.set(file, { loads, asks: code.match(ASK)?.length ?? 0 });
}

describe('who loads rules', () => {
  it('finds the panels (the scan is not empty)', () => {
    for (const file of ['utils/dataApplicator.js', 'modules/presets/presetUI.js', 'modules/editor/editorUI.js']) {
      expect([...loaders.keys()]).toContain(file);
    }
  });

  it('each place asks, or its file is an exception', () => {
    const silent = [...loaders].filter(([file, { loads, asks }]) => !(file in EXCEPTIONS) && asks < loads);
    expect(silent, 'call confirmRulesLoad before publishing, or add the file to EXCEPTIONS with its reason').toEqual([]);
  });

  it('no exception is out of date', () => {
    expect(Object.keys(EXCEPTIONS).filter((file) => !loaders.has(file))).toEqual([]);
  });
});

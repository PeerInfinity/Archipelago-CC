/**
 * ⛓ CONTENT SETS C4, kept honest (slice REDS-1).
 *
 * A script that imports a substrate library whose entry declares a
 * `defaultContentPack` must await the preload (`preloadScriptContent`,
 * `loadPipelineSubstrates` or `preloadDefaultContent`) in the same file.
 * Building a world synchronously without that preload throws `WorldContentError … were not preloaded`.
 * `check-region-library-ui.mjs` and `check-spiral-steps-ui.mjs` were missed
 * that way: they sat in C4's "browser-only" list but build a headless monolith
 * in node. No CI job runs either of them, so they stayed red unseen from R2
 * (when the maze declared its pack) until HAZ-3 found them.
 *
 * The rule is "imports a default-pack library ⇒ preloads", with no
 * exemptions: a script that builds no world pays one idempotent read of the
 * committed packs.
 *
 * Nothing here names a library: the set is `SUBSTRATE_LIBRARIES` filtered by
 * whether the library's own source declares `defaultContentPack:`. `*.test.js`
 * files are out of scope; vitest's setupFiles preload for them
 * (`scripts/test/vitestDefaultContentSetup.js`).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SUBSTRATE_LIBRARIES } from '../../frontend/modules/procgenCore/substrateLibraries.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PRELOAD_CALL = /\b(?:preloadScriptContent|loadPipelineSubstrates|preloadDefaultContent)\s*\(/;

/** Source without block comments and `//` line comments (a `//` inside a URL string is kept). */
function stripComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;])\/\/[^\n]*/g, '$1');
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The libraries (paths under frontend/modules/) whose source declares a default content pack. */
function defaultPackLibraries(libraries = SUBSTRATE_LIBRARIES, read = (rel) =>
    fs.readFileSync(path.join(repoRoot, 'frontend/modules', rel), 'utf8')) {
    return libraries.filter((rel) => /^\s*defaultContentPack\s*:/m.test(stripComments(read(rel))));
}

/** The default-pack libraries a source imports (static `import`, side-effect `import`, or `import(...)`). */
function importedDefaultPackLibraries(src, libraries) {
    const code = stripComments(src);
    return libraries.filter((rel) =>
        new RegExp(`\\bimport\\b[^;]*?['"\`][^'"\`]*${escapeRe(rel)}['"\`]`).test(code));
}

/** `{ file, libraries }` for each source that imports a default-pack library and never calls a preload. */
function missingPreloads(files, read, libraries) {
    const out = [];
    for (const file of files) {
        const src = read(file);
        const hit = importedDefaultPackLibraries(src, libraries);
        if (hit.length && !PRELOAD_CALL.test(stripComments(src))) out.push({ file, libraries: hit });
    }
    return out;
}

function trackedScripts() {
    return execFileSync('git', ['ls-files', '-z', 'scripts'], { cwd: repoRoot, encoding: 'utf8' })
        .split('\0')
        .filter((p) => /\.(?:mjs|js)$/.test(p) && !/\.test\.js$/.test(p))
        .filter((p) => fs.existsSync(path.join(repoRoot, p)));
}

const readRepo = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

describe('⛓ C4 — every script that imports a default-pack library awaits the preload', () => {
    const libraries = defaultPackLibraries();

    it('derives a non-empty default-pack library set from the libraries\' own source', () => {
        expect(libraries.length).toBeGreaterThan(0);
        for (const rel of libraries) expect(SUBSTRATE_LIBRARIES).toContain(rel);
    });

    it('finds the importers it guards (a scan that matches nothing proves nothing)', () => {
        const importers = trackedScripts().filter((f) => importedDefaultPackLibraries(readRepo(f), libraries).length);
        expect(importers.length).toBeGreaterThan(0);
    });

    it('no tracked script imports one without a preload call', () => {
        expect(missingPreloads(trackedScripts(), readRepo, libraries)).toEqual([]);
    });

    // Mutation arms, each run over real or synthetic source.
    it('RED: a real caller with its preload line removed', () => {
        const file = 'scripts/procgen/check-region-library-ui.mjs';
        const mutated = readRepo(file).split('\n').filter((l) => !PRELOAD_CALL.test(l)).join('\n');
        expect(missingPreloads([file], () => mutated, libraries).map((m) => m.file)).toEqual([file]);
    });

    it('RED: a new caller of each import form, without a preload', () => {
        const [lib] = libraries;
        const forms = [
            `import '../../frontend/modules/${lib}';\n`,
            `import { x } from '../../frontend/modules/${lib}';\n`,
            `await import(join(MODULES, '${lib}'));\n`,
            `await import(pathToFileURL(path.join(repoRoot, 'frontend/modules/${lib}')));\n`,
        ];
        for (const src of forms) {
            expect(missingPreloads(['new.mjs'], () => src, libraries)).toEqual([{ file: 'new.mjs', libraries: [lib] }]);
            expect(missingPreloads(['new.mjs'], () => `${src}await preloadScriptContent();\n`, libraries)).toEqual([]);
        }
    });

    it('a library named only in a comment is not an import, and a preload only in a comment does not count', () => {
        const [lib] = libraries;
        expect(importedDefaultPackLibraries(` * @key-inputs spawn: frontend/modules/${lib}\n`, libraries)).toEqual([]);
        const src = `import '../../frontend/modules/${lib}';\n// await preloadScriptContent();\n`;
        expect(missingPreloads(['c.mjs'], () => src, libraries)).toHaveLength(1);
    });
});

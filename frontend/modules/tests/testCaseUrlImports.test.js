/**
 * The in-app test cases and the BUNDLED boot (slice lab-maze-bundled-door; ⚖ the maintainer 2026-12-13, Q1).
 *
 * R3a — **a test case never reaches the app's singleton state through a URL-loaded module.** A test case may load a
 * module by a DOCUMENT-RELATIVE dynamic import (`import(appUrl('./modules/….js'))`, `new URL('modules/….js',
 * document.baseURI)`: B5's `labWriter` recipe, which keeps one-row modules out of the bundle). Unbundled that URL is
 * the module the app already loaded. On the bundled boot the app's modules live inside `bundle.js`, so the URL
 * evaluates a SECOND module graph with its own module-level state. The maze lab door rows did exactly that: their
 * door read the second graph's `substrateRegistry` (0 entries) and `labRoomEditor` (0 lab panels), and refused
 * with "the maze substrate is not registered…" on the bundled boot only (measured at 56fea0c176: bundled
 * `sameRegistry=false`, url registry n=0; unbundled n=11 both).
 *
 * The URL-loaded set is DERIVED: every module-path string literal (`'./modules/….js'` or `'modules/….js'`) in a
 * test-case file. A static import is spelled `../../…`, so such a literal can only be a URL the page resolves
 * (an `appUrl(…)`/`new URL(…)` argument, or a URL handed to a frame). Each one's static import closure is parsed
 * (es-module-lexer) and must not contain a SINGLETON module below.
 * ⚠ CAVEAT: `SINGLETONS` names the two modules this defect read (the registry, the lab panels). It is not a census of
 * every module-level cache (`atlasCache`, the library's IDB cache…): a URL-loaded module reaching one of those would
 * read a separate copy too, and this pin would not see it.
 *
 * R3b — **the bundled boot reaches the room-editor declarations, from the SAME files.** Every entry of
 * `SUBSTRATE_LIBRARIES` (the one list of libraries that self-register) whose source declares a `roomEditor` is in the
 * static closure of `frontend/init-bundled.js`, and the maze entry that closure reaches (`mazeRoomLibrary.js`, the one module that
 * declares it) carries the lab `roomEditor` and `deserializeWorld` the door needs. Being the same FILE, the bundled
 * boot's functions are the unbundled boot's: there is no second declaration to drift.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { init, parse } from 'es-module-lexer';
import { beforeAll, describe, expect, it } from 'vitest';
import { SUBSTRATE_LIBRARIES } from '../procgenCore/substrateLibraries.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';

const MODULES_ROOT = fileURLToPath(new URL('..', import.meta.url));
const FRONTEND_ROOT = path.resolve(MODULES_ROOT, '..');
const TEST_CASES = path.join(MODULES_ROOT, 'tests', 'testCases');
const INIT_BUNDLED = path.join(FRONTEND_ROOT, 'init-bundled.js');

/** The module files whose module-level state the app owns (frontend-relative). */
const SINGLETONS = Object.freeze([
    'modules/shared/procgen/substrateRegistry.js',
    'modules/procgenLabPanel/labRoomEditor.js',
]);

const MODULE_LITERAL = /['"](?:\.\/)?(modules\/[^'"\s]+\.m?js)['"]/g;

/** The static import closure of `file` (relative specifiers only, `export … from` included), frontend-relative. */
function staticClosure(file) {
    const seen = new Set();
    const stack = [file];
    while (stack.length) {
        const f = stack.pop();
        if (seen.has(f)) continue;
        seen.add(f);
        const [imports] = parse(readFileSync(f, 'utf8'), f);
        for (const imp of imports) {
            if (imp.d !== -1 || !imp.n || !imp.n.startsWith('.')) continue;
            stack.push(path.resolve(path.dirname(f), imp.n));
        }
    }
    return new Set([...seen].map((f) => path.relative(FRONTEND_ROOT, f).split(path.sep).join('/')));
}

/** `[{file, module}]`: each URL-loaded module literal of each test-case text. */
export function urlLoadedModules(texts) {
    const out = [];
    for (const [file, text] of texts) {
        for (const module of new Set([...text.matchAll(MODULE_LITERAL)].map((m) => m[1]))) out.push({ file, module });
    }
    return out;
}

/** The URL-loaded modules whose closure reaches a singleton: `[{file, module, reaches}]` (empty = clean). */
export function singletonLeaks(pairs) {
    const memo = new Map();
    const leaks = [];
    for (const { file, module } of pairs) {
        if (!memo.has(module)) memo.set(module, staticClosure(path.join(FRONTEND_ROOT, module)));
        const reaches = SINGLETONS.filter((s) => memo.get(module).has(s));
        if (reaches.length) leaks.push({ file, module, reaches });
    }
    return leaks;
}

/**
 * The `SUBSTRATE_LIBRARIES` entries whose source declares a `roomEditor` (frontend-relative). Not every list entry is
 * the file the app loads: `flash_seedling_gen` is listed by its headless BUILD door, while the app registers it through
 * `flashSeedlingGenLibrary.js`, so the closure check holds the room-editor declarers only.
 */
const roomEditorLibraries = () => SUBSTRATE_LIBRARIES.map((l) => `modules/${l}`)
    .filter((l) => /\broomEditor\s*:/.test(readFileSync(path.join(FRONTEND_ROOT, l), 'utf8')));

const testCaseTexts = () => readdirSync(TEST_CASES).filter((n) => n.endsWith('.js'))
    .map((n) => [n, readFileSync(path.join(TEST_CASES, n), 'utf8')]);

beforeAll(async () => { await init; });

describe('R3a: no test case reaches the app singletons through a URL-loaded module', () => {
    it('the scan is not vacuous: it finds URL-loaded modules, and each one resolves to a file', () => {
        const pairs = urlLoadedModules(testCaseTexts());
        // 44 (file, module) pairs over 20 modules at the slice's base; a floor, not a pin of the count.
        expect(pairs.length).toBeGreaterThan(10);
        for (const { module } of pairs) expect(() => readFileSync(path.join(FRONTEND_ROOT, module))).not.toThrow();
    });

    it('none of them reaches substrateRegistry.js or labRoomEditor.js', () => {
        expect(singletonLeaks(urlLoadedModules(testCaseTexts()))).toEqual([]);
    });

    it('MUTANT: the maze door loaded by URL again is caught (the defect this slice fixed)', () => {
        const mutant = [['mutant.js', "await import(appUrl('./modules/mazeRoom/mazeLoadedRoomDoor.js'));"]];
        expect(singletonLeaks(urlLoadedModules(mutant))).toEqual([{
            file: 'mutant.js', module: 'modules/mazeRoom/mazeLoadedRoomDoor.js', reaches: [...SINGLETONS],
        }]);
    });

    it('MUTANT: a new URL import reaching only labRoomEditor.js is caught too', () => {
        const mutant = [['mutant.js', "import(new URL('modules/procgenLabPanel/labRoomEditor.js', document.baseURI).href);"]];
        expect(singletonLeaks(urlLoadedModules(mutant))).toEqual([{
            file: 'mutant.js', module: 'modules/procgenLabPanel/labRoomEditor.js',
            reaches: ['modules/procgenLabPanel/labRoomEditor.js'],
        }]);
    });
});

describe('R3b: the bundled boot reaches every substrate library, from the same files', () => {
    it('every SUBSTRATE_LIBRARIES entry that declares a `roomEditor` is in init-bundled.js\'s static closure', () => {
        const closure = staticClosure(INIT_BUNDLED);
        const editors = roomEditorLibraries();
        expect(editors).toContain('modules/mazeRoom/mazeRoomLibrary.js');
        expect(editors.filter((l) => !closure.has(l))).toEqual([]);
    });

    it('the maze library that closure reaches declares the lab room editor and the deserializer the door reads', () => {
        expect(staticClosure(INIT_BUNDLED).has('modules/mazeRoom/mazeRoomLibrary.js')).toBe(true);
        expect(mazeEntry.id).toBe('maze');
        expect(mazeEntry.roomEditor?.kind).toBe('lab');
        expect(typeof mazeEntry.deserializeWorld).toBe('function');
    });

    it('MUTANT: a root that does not reach the maze library is caught', () => {
        // `labRoomEditor.js` reaches no substrate library: as a stand-in boot root it must fail the check, maze included.
        const closure = staticClosure(path.join(MODULES_ROOT, 'procgenLabPanel', 'labRoomEditor.js'));
        expect(roomEditorLibraries().filter((l) => !closure.has(l))).toContain('modules/mazeRoom/mazeRoomLibrary.js');
    });
});

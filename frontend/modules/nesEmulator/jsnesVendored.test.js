/**
 * The vendored jsnes (S5, ⚖ the maintainer 2026-12-13 53308e3a Q1, "Vendor it in frontend/libs"):
 * a page loads `frontend/libs/jsnes/jsnes.min.js` (nesEmulator.loadJsnes), node and vitest import the
 * npm package. These pins hold the two to ONE release: the vendored bytes equal the npm package's
 * `dist/jsnes.min.js`, its licence equals the package's Apache-2.0 LICENSE, and package.json pins the
 * same exact version. A jsnes upgrade is: bump package.json, `npm install`, copy dist/jsnes.min.js and
 * LICENSE over the vendored pair, and change JSNES_VERSION here.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { BUTTONS, JSNES_SCRIPT, loadJsnes } from './nesEmulator.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const JSNES_VERSION = '3.1.0';
// the installed package (its `exports` map hides package.json from require.resolve)
const npmDir = join(ROOT, 'node_modules/jsnes');
const vendored = (f) => readFileSync(join(ROOT, 'frontend/libs/jsnes', f));

describe('vendored jsnes', () => {
    it(`package.json pins jsnes ${JSNES_VERSION} exactly, and that is the installed package`, () => {
        const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
        const pinned = pkg.dependencies?.jsnes ?? pkg.devDependencies?.jsnes;
        expect(pinned).toBe(JSNES_VERSION);
        expect(JSON.parse(readFileSync(join(npmDir, 'package.json'), 'utf8')).version).toBe(JSNES_VERSION);
    });

    it('frontend/libs/jsnes/jsnes.min.js is byte-equal to the npm package\'s dist/jsnes.min.js', () => {
        const npm = readFileSync(join(npmDir, 'dist/jsnes.min.js'));
        const ours = vendored('jsnes.min.js');
        expect(ours.length).toBe(npm.length);
        expect(ours.equals(npm)).toBe(true);
    });

    it('the Apache-2.0 LICENSE beside it is the package\'s', () => {
        const ours = vendored('LICENSE');
        expect(ours.equals(readFileSync(join(npmDir, 'LICENSE')))).toBe(true);
        expect(ours.toString('utf8')).toMatch(/Apache License\s+Version 2\.0/);
        expect(JSON.parse(readFileSync(join(npmDir, 'package.json'), 'utf8')).license).toBe('Apache-2.0');
    });

    it('the page route names the vendored file, and BUTTONS are jsnes\'s Controller numbers', async () => {
        expect(JSNES_SCRIPT).toBe('libs/jsnes/jsnes.min.js');
        const lib = await loadJsnes();
        for (const [name, n] of Object.entries(BUTTONS)) expect(lib.Controller[`BUTTON_${name}`]).toBe(n);
    });

    it('the vendored UMD build defines window.jsnes with NES and Controller when run as a page script', () => {
        // A page runs it as a classic script: no module/exports/define, so the UMD wrapper assigns
        // `root.jsnes` (root = globalThis). Run it that way in a fresh function scope.
        const scope = {};
        new Function('globalThis', 'module', 'exports', 'define', vendored('jsnes.min.js').toString('utf8'))(scope);
        expect(typeof scope.jsnes?.NES).toBe('function');
        expect(scope.jsnes.Controller.BUTTON_A).toBe(BUTTONS.A);
    });
});

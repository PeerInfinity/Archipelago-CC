import { describe, expect, it } from 'vitest';

import {
    DOC_FILES, LICENSE_FILES, carveOutProblems, isCarvedOut,
} from './seedlingWasmCarveOuts.js';

// A tree shaped like the pinned submodule: top-level files, one build, docs/.
const BASE = ['.gitignore', 'LICENSE', 'README.md', 'builds.json',
    'seedling_probe_x/game.html', ...DOC_FILES];

describe('seedlingWasmCarveOuts — licenses/ is all-or-none', () => {
    it('declares exactly 14 licence files, all under licenses/', () => {
        expect(LICENSE_FILES).toHaveLength(14);
        expect(new Set(LICENSE_FILES).size).toBe(14);
        for (const f of LICENSE_FILES) expect(f.startsWith('licenses/')).toBe(true);
    });

    it('(a) no licenses/ file tracked → pass', () => {
        expect(carveOutProblems(BASE)).toEqual([]);
    });

    it('(b) exactly the 14 → pass', () => {
        expect(carveOutProblems([...BASE, ...LICENSE_FILES])).toEqual([]);
    });

    it('(c) a subset → fail, naming every missing file', () => {
        const dropped = [LICENSE_FILES[0], LICENSE_FILES[13]];
        const got = carveOutProblems([...BASE,
            ...LICENSE_FILES.filter((f) => !dropped.includes(f))]);
        expect(got).toHaveLength(1);
        expect(got[0]).toMatch(/all-or-none/);
        for (const d of dropped) expect(got[0]).toContain(d);
    });

    it('(d) an extra file → fail, naming it and the declared list', () => {
        const got = carveOutProblems([...BASE, ...LICENSE_FILES, 'licenses/extra.txt']);
        expect(got).toHaveLength(1);
        expect(got[0]).toContain('licenses/extra.txt');
        expect(got[0]).toContain(LICENSE_FILES[0]);
        // a build directory moved under the prefix is an extra too
        expect(carveOutProblems([...BASE, ...LICENSE_FILES,
            'licenses/seedling_probe_y/game.html'])).toHaveLength(1);
    });
});

describe('seedlingWasmCarveOuts — docs/ stays required and exact', () => {
    it('a missing docs file fails', () => {
        expect(carveOutProblems(BASE.filter((p) => p !== DOC_FILES[1])))
            .toEqual([`the submodule does not track ${DOC_FILES[1]}`]);
    });
    it('a third docs file fails', () => {
        const got = carveOutProblems([...BASE, 'docs/third.md']);
        expect(got).toHaveLength(1);
        expect(got[0]).toContain('docs/third.md');
    });
});

describe('isCarvedOut — what view 3 skips', () => {
    it('skips docs/ and licenses/, reads every other directory as a build', () => {
        expect(isCarvedOut('docs/history.md')).toBe(true);
        expect(isCarvedOut('licenses/zlib.txt')).toBe(true);
        expect(isCarvedOut('seedling_probe_x/game.html')).toBe(false);
        expect(isCarvedOut('licensesX/zlib.txt')).toBe(false);
    });
});

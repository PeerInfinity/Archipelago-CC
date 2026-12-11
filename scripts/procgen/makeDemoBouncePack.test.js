/**
 * make-demo-bounce-pack.mjs `--check` (slice bouncecheck1): a read-only
 * freshness gate for the committed bounce pack AND its row in
 * region_library_files.json.
 *
 *   · the real `--check` exits 0 at a fresh tree and WRITES NOTHING (bytes and
 *     mtimes of both outputs unchanged);
 *   · one byte changed in the pack → a red that names the pack;
 *   · the index row changed → a red that names the index;
 *   · the red line has the `FAIL <name>:` shape `ci-producer-checks.mjs` reads;
 *   · the glob enrols it, and the Cloudberry maker is excluded with a reason.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { EXCLUDED, enrolled, failingNames } from './ci-producer-checks.mjs';
import {
    INDEX, OUT, bouncePackDiffs, buildBouncePack, firstDifferingLine, renderOutputs,
} from './make-demo-bounce-pack.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const PACK_REL = 'frontend/region-libraries/demo-bounce-pack.json';
const INDEX_REL = 'frontend/region-libraries/region_library_files.json';

describe('make-demo-bounce-pack --check', () => {
    let fresh;
    let committed;
    beforeAll(async () => {
        committed = { packText: readFileSync(OUT, 'utf8'), indexText: readFileSync(INDEX, 'utf8') };
        fresh = renderOutputs(await buildBouncePack(), committed.indexText);
    }, 60_000);

    it('the real --check exits 0 and writes nothing (bytes + mtimes unchanged)', () => {
        const before = [OUT, INDEX].map((p) => [readFileSync(p), statSync(p).mtimeMs]);
        const r = spawnSync(process.execPath, ['scripts/procgen/make-demo-bounce-pack.mjs', '--check'],
            { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
        expect(r.status, r.stderr.slice(-2000)).toBe(0);
        expect(r.stdout).toMatch(/^--check OK: /m);
        const after = [OUT, INDEX].map((p) => [readFileSync(p), statSync(p).mtimeMs]);
        for (let i = 0; i < before.length; i++) {
            expect(after[i][0].equals(before[i][0])).toBe(true);
            expect(after[i][1]).toBe(before[i][1]);
        }
    }, 60_000);

    it('the committed pack and index are what a run would write', () => {
        expect(bouncePackDiffs(fresh, committed)).toEqual([]);
    });

    it('one byte changed in the pack → a red that names the pack, and only the pack', () => {
        const at = committed.packText.indexOf('"bn_fork"');
        expect(at).toBeGreaterThan(0);
        const mutated = `${committed.packText.slice(0, at + 2)}X${committed.packText.slice(at + 3)}`;
        const diffs = bouncePackDiffs(fresh, { ...committed, packText: mutated });
        expect(diffs.map((d) => d.file)).toEqual([PACK_REL]);
        expect(diffs[0].line).toBe(committed.packText.slice(0, at).split('\n').length);
        expect(failingNames(diffs[0].text)).toEqual([PACK_REL]);
    });

    it('the index row changed → a red that names the index, and only the index', () => {
        const index = JSON.parse(committed.indexText);
        const row = index.libraries.find((l) => l.file === 'demo-bounce-pack.json');
        row.entry_count += 1;
        const diffs = bouncePackDiffs(fresh, { ...committed, indexText: `${JSON.stringify(index, null, 2)}\n` });
        expect(diffs.map((d) => d.file)).toEqual([INDEX_REL]);
        expect(failingNames(diffs[0].text)).toEqual([INDEX_REL]);
    });

    it('a missing file is a named red', () => {
        const diffs = bouncePackDiffs(fresh, { ...committed, packText: null });
        expect(diffs.map((d) => d.text)).toEqual([`FAIL ${PACK_REL}: --check: the committed file is missing`]);
    });

    it('firstDifferingLine', () => {
        expect(firstDifferingLine('a\nb\n', 'a\nb\n')).toBe(null);
        expect(firstDifferingLine('a\nb\n', 'a\nc\n')).toBe(2);
        expect(firstDifferingLine('a\n', 'a\nb\n')).toBe(2);
    });

    it('ci-producer-checks enrols it by the glob; the Cloudberry maker is excluded with a reason', () => {
        const names = enrolled(REPO).map((p) => p.split('/').pop());
        expect(names).toContain('make-demo-bounce-pack.mjs');
        expect(EXCLUDED['make-demo-bounce-pack']).toBeUndefined();
        expect(names).toContain('make-demo-cloudberry-pack.mjs');
        expect(EXCLUDED['make-demo-cloudberry-pack']).toMatch(/Chromium/);
    });
});

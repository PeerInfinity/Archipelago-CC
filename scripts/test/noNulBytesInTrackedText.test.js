/**
 * ⛔ NO TRACKED TEXT SOURCE CARRIES A RAW NUL BYTE.
 *
 * `grep` (and `rg` over a directory) classify a file with a NUL byte as binary
 * and suppress its matches: the string is there, the search prints nothing and
 * exits 1, which reads exactly like "not found". Four tracked sources carried
 * such bytes, every one of them a separator inside a string literal typed as
 * the raw byte; slice n-ap1-nul-strip replaced each with the `'\0'` escape (the
 * runtime string is the same) and this test holds the tree there.
 *
 * Scope: the OUTER repo's tracked files (`git ls-files`, so submodule contents
 * are not walked) with a text extension. Nothing is allow-listed: a separator
 * that has to be U+0000 is written as the escape `\0` / `\u0000` / `\x00`.
 * Submodules, untracked files and CI artifacts are outside this guard, so
 * `grep -a` / `rg -a` stays the rule there.
 */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const TEXT_EXTENSIONS = new Set([
    '.js', '.mjs', '.cjs', '.py', '.html', '.ts', '.json', '.md',
    '.yaml', '.yml', '.css', '.sh', '.txt',
]);

/** Each tracked text file that holds NUL bytes, as `path (count)`. */
function filesWithNulBytes() {
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
        .split('\0').filter((p) => p && TEXT_EXTENSIONS.has(extname(p).toLowerCase()));
    const hits = [];
    let scanned = 0;
    for (const path of tracked) {
        const abs = join(REPO, path);
        let stat;
        try { stat = lstatSync(abs); } catch { continue; } // deleted in the working tree
        if (!stat.isFile()) continue; // a symlink, or a gitlink (submodule) that happens to match
        const buf = readFileSync(abs);
        scanned++;
        let n = 0;
        for (let i = buf.indexOf(0); i !== -1; i = buf.indexOf(0, i + 1)) n++;
        if (n) hits.push(`${path} (${n})`);
    }
    return { hits, scanned };
}

describe('tracked text sources and NUL bytes', () => {
    it('⛔ no tracked text file carries a raw NUL byte (write it as the escape \\0)', () => {
        const { hits, scanned } = filesWithNulBytes();
        expect(scanned).toBeGreaterThan(1000); // the enumeration itself worked
        expect(hits, `raw NUL bytes in tracked text — replace each with '\\0' (same runtime string):\n  ${hits.join('\n  ')}`)
            .toEqual([]);
    });
});

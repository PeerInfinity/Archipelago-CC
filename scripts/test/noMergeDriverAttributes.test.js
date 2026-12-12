/**
 * ⛔ NO TRACKED `.gitattributes` NAMES A MERGE DRIVER (slice
 * generated-files-volatile-numbers, ⚖ Robert 2026-12-12, Q4: "Remove both
 * lines.").
 *
 * The outer `.gitattributes` carried `.gitignore merge=ours` and
 * `README.md merge=ours`, added by this fork (754ad4e2c8 / db0e6b24a2,
 * re-applied in c26b08fe76), not by upstream. No `merge.ours.driver` was
 * configured, so git fell back to an ordinary text merge and the lines did
 * nothing. But the README pattern matched EVERY `README.md` in the tree, and
 * the common recipe `git config merge.ours.driver true` would have armed it:
 * every README merge would then silently keep our side and drop the other
 * side's edits. This test holds the tree at no `merge=` attribute at all,
 * asked two ways: the text of every tracked `.gitattributes`, and git's own
 * answer for the paths the old lines matched.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8' });

describe('⛔ no merge driver is named in .gitattributes', () => {
    const files = git('ls-files', '-z', '--', '.gitattributes', '**/.gitattributes')
        .split('\0').filter(Boolean);

    it('the outer .gitattributes is tracked (non-vacuity)', () => {
        expect(files).toContain('.gitattributes');
    });

    it('no tracked .gitattributes line sets a merge= attribute', () => {
        const hits = [];
        for (const f of files) {
            readFileSync(join(REPO, f), 'utf8').split('\n').forEach((line, i) => {
                if (/^\s*#/.test(line)) return;
                if (/(^|\s)[-!]?merge(=|\s|$)/.test(line)) hits.push(`${f}:${i + 1}: ${line.trim()}`);
            });
        }
        expect(hits).toEqual([]);
    });

    it('git itself answers "unspecified" for the paths the old lines matched', () => {
        const paths = ['README.md', '.gitignore', 'docs/json/developer/procgen/README.md'];
        const out = git('check-attr', 'merge', '--', ...paths).trim().split('\n');
        expect(out).toEqual(paths.map((p) => `${p}: merge: unspecified`));
    });
});

/**
 * ⛔ SESSION REPORTS DO NOT LAND ON MAIN — they live in the history repo.
 *
 * `CC/docs/cloud-reports/` (9,415 files, 213 MB of blobs at 1e1d62594e), the two
 * root `cloud-report-rules-*.md` files and `fuzz_output/` were moved to
 * PeerInfinity/Archipelago-CC-history at the same relative paths (slice
 * `h-ap1-history-repo`). Cloud sessions still commit their report on their own
 * `claude/*` branch; the planner copies it to the history repo at harvest and
 * removes it from the slice before it lands. This test is what holds that: a
 * train that carries a report reds here instead of re-growing every checkout.
 *
 * Fix a red by copying the named files into a clone of the history repo (same
 * path), pushing them there, and `git rm -r`-ing them from this branch. See
 * `CC/docs/cloud-reports/README.md`.
 *
 * `fuzz_output/` is the fuzzer's local output directory and is gitignored; a
 * tracked file there was always an accident (`git add -f`).
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The one file that may stay tracked under the moved directory. */
export const POINTER = 'CC/docs/cloud-reports/README.md';

/** @returns {boolean} whether a tracked path belongs in the history repo */
export function belongsInHistory(path) {
    if (path.startsWith('CC/docs/cloud-reports/')) return path !== POINTER;
    if (path.startsWith('fuzz_output/')) return true;
    return !path.includes('/') && /^cloud-report-.*\.md$/.test(path);
}

const tracked = () => execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0').filter(Boolean);

describe('session history stays out of the main repo', () => {
    it('classifies the moved paths, and only them', () => {
        expect(belongsInHistory('CC/docs/cloud-reports/seedling-hammer-c4.md')).toBe(true);
        expect(belongsInHistory('CC/docs/cloud-reports/x-evidence/d1/a.json')).toBe(true);
        expect(belongsInHistory('cloud-report-rules-l40-bk2-commit.md')).toBe(true);
        expect(belongsInHistory('fuzz_output/report.json')).toBe(true);
        expect(belongsInHistory(POINTER)).toBe(false);
        expect(belongsInHistory('CC/docs/cloud-report-notes.md')).toBe(false);
        expect(belongsInHistory('CC/docs/plans/README.md')).toBe(false);
        expect(belongsInHistory('docs/json/developer/procgen/seedling-bot-log.md')).toBe(false);
    });

    it('keeps the pointer README tracked', () => {
        expect(tracked()).toContain(POINTER);
    });

    it('tracks no report, evidence or fuzzer output (copy them to Archipelago-CC-history)', () => {
        expect(tracked().filter(belongsInHistory)).toEqual([]);
    });
});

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
 *
 * ⛓ STAYS_FOR_READERS: 43 evidence files stay tracked at their old paths
 * (byte-identical to the history repo's copies) because code READS them at
 * run time — 42 are read by vitest files, one is a probe's default input.
 * Measured with an fs-hook preload over the reader tests (slice
 * `h-ap1-history-repo`); the 14 `seedling-fidelity-p4h-witness-evidence`
 * entries came with P2 (fidelityP4hWitness.test.js reads `tb-recordings/`
 * whole and the two `owl/` files); the `seedling-fidelity-buttonroomclear-evidence` entry
 * came with W63 (fidelityPublishedButtonRoom.test.js reads its D3 witness); the eight
 * `seedling-fidelity-readerorder-evidence` / `-responderorder-evidence` entries came with W65
 * (fidelityResponderOrder.test.js reads the W64 D3 and W65 D2 witnesses); the three
 * `seedling-fidelity-deadframe-evidence` entries came with W66 (fidelityDeadFrame.test.js reads its D1
 * census and D2 witnesses, and is a second reader of the W64 D3 pair and W65's witness-order); the
 * `seedling-whole-game-wasm-remeasure-10-evidence` entry came with W67 (both fidelityWandTrapBodies tests
 * read its S1 entry-37 stop requests). Each entry names its readers, so moving a reader's
 * input into its own fixtures retires the entry. The list reds BOTH ways: a
 * listed file that is not tracked fails, and so does any unlisted one.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The pointer README, the one non-evidence file that stays under the moved directory. */
export const POINTER = 'CC/docs/cloud-reports/README.md';

const SD = 'frontend/modules/seedlingDemo/';
const R = 'CC/docs/cloud-reports/';
/** ⛓ Evidence that stays because code reads it: path → its readers. */
export const STAYS_FOR_READERS = Object.freeze({
    [`${R}seedling-fidelity-axe-evidence/axe-phase-oracle.json`]: [`${SD}fidelityAxe.test.js`],
    [`${R}seedling-fidelity-buttonroomclear-evidence/d3/witness-p4g.json`]: [`${SD}fidelityPublishedButtonRoom.test.js`],
    [`${R}seedling-fidelity-chestcover-evidence/d3/witness-p4g.json`]: [`${SD}fidelityChestCover.test.js`],
    [`${R}seedling-fidelity-chestcover-evidence/w60/witness-vanilla.json`]: [`${SD}fidelityChestCover.test.js`],
    [`${R}seedling-fidelity-deadframe-evidence/d1/census-off.json`]: [`${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-fidelity-deadframe-evidence/d2/witness-all.json`]: [`${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-fidelity-deadframe-evidence/d2/witness-edges.json`]: [`${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-fidelity-l32arena-evidence/legs-349-350-requests.jsonl.gz`]: [`${SD}fidelityL32ArenaPrefix.slow.test.js`],
    [`${R}seedling-fidelity-ladder2-evidence/ladder2-l75-chain-game.json`]: [`${SD}fidelityLadder2.test.js`],
    [`${R}seedling-fidelity-ladder2-evidence/ladder2-l75-chain-tape.json`]: [`${SD}fidelityLadder2.test.js`],
    [`${R}seedling-fidelity-ladder2-evidence/ladder2-phase-oracle.json`]: [`${SD}fidelityLadder2.test.js`],
    [`${R}seedling-fidelity-lapsecost-evidence/d1/leg-265-requests.jsonl.gz`]: [`${SD}fidelityLapseCost.test.js`],
    [`${R}seedling-fidelity-lapsecost-evidence/d1/leg-403-requests.jsonl.gz`]:
        [`${SD}fidelityLapseCost.test.js`, `${SD}fidelityForcedHitXc.test.js`],
    [`${R}seedling-fidelity-lapsecost-evidence/d2/leg-773-requests.jsonl.gz`]: [`${SD}fidelityLapseCost.test.js`],
    [`${R}seedling-fidelity-lapsecost-evidence/d2/tape-773-on.json`]: [`${SD}fidelityLapseCost.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/owl/owl-exit-p4h.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/owl/owl-judge-p4h.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-death-s3.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-enter-cleared.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door-p4h.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit-p4h.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2-p4h.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-idle-s1.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-policy-s2.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-solve-s2.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-p4h-witness-evidence/tb-recordings/whirlpool-drown-s15.json`]: [`${SD}fidelityP4hWitness.test.js`],
    [`${R}seedling-fidelity-presserloop-evidence/d3/witness-p4g.json`]: [`${SD}fidelityPresserHang.test.js`],
    [`${R}seedling-fidelity-readerorder-evidence/d3/witness-p4g-b1r124.json`]:
        [`${SD}fidelityResponderOrder.test.js`, `${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-fidelity-readerorder-evidence/d3/witness-p4g.json`]:
        [`${SD}fidelityResponderOrder.test.js`, `${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-corpsebump2.json`]: [`${SD}fidelityResponderOrder.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-horizon.json`]: [`${SD}fidelityResponderOrder.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-l40button.json`]: [`${SD}fidelityResponderOrder.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-l40spinner.json`]: [`${SD}fidelityResponderOrder.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-leave.json`]: [`${SD}fidelityResponderOrder.test.js`],
    [`${R}seedling-fidelity-responderorder-evidence/d2/witness-order.json`]:
        [`${SD}fidelityResponderOrder.test.js`, `${SD}fidelityDeadFrame.test.js`],
    [`${R}seedling-hammer-d1-evidence/l18-hammer-escape-kill.jsonl`]:
        [`${SD}solveProgressTap.test.js`, 'frontend/modules/flashPanel/seedlingSolveProgress.test.js'],
    [`${R}seedling-hammer-d1-evidence/l3-plain-walk.jsonl`]:
        [`${SD}solveProgressTap.test.js`, 'frontend/modules/flashPanel/seedlingSolveProgress.test.js'],
    [`${R}seedling-hammer-d1-evidence/l40-climb-kill-chaser.jsonl`]:
        [`${SD}solveProgressTap.test.js`, 'frontend/modules/flashPanel/seedlingSolveProgress.test.js'],
    [`${R}seedling-js-l107-evidence/d2/cap785.jsonl.gz`]: ['scripts/procgen/probe-seedling-l107-lane.mjs'],
    [`${R}seedling-whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz`]:
        [`${SD}fidelityWandTrapBodies.test.js`, `${SD}fidelityWandTrapBodies.slow.test.js`],
});

/** @returns {boolean} whether a tracked path belongs in the history repo */
export function belongsInHistory(path) {
    if (path.startsWith(R)) return path !== POINTER && !Object.hasOwn(STAYS_FOR_READERS, path);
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
        expect(belongsInHistory('CC/docs/cloud-reports/seedling-hammer-d1-evidence/l3-plain-walk.jsonl')).toBe(false);
        expect(belongsInHistory('CC/docs/cloud-reports/seedling-hammer-d1-evidence/other.jsonl')).toBe(true);
        expect(belongsInHistory('CC/docs/cloud-report-notes.md')).toBe(false);
        expect(belongsInHistory('CC/docs/plans/README.md')).toBe(false);
        expect(belongsInHistory('docs/json/developer/procgen/seedling-bot-log.md')).toBe(false);
    });

    it('keeps the pointer README tracked', () => {
        expect(tracked()).toContain(POINTER);
    });

    it('keeps every STAYS_FOR_READERS file tracked, and each still names a reader that cites it', () => {
        const files = new Set(tracked());
        for (const [path, readers] of Object.entries(STAYS_FOR_READERS)) {
            expect(files.has(path), `${path} is listed but not tracked`).toBe(true);
            expect(readers.length).toBeGreaterThan(0);
            // A reader names the file's directory (the tests join the rest); one whose
            // reference is gone has moved its input, so the entry should be retired.
            const dir = path.slice(R.length).split('/')[0];
            for (const reader of readers) {
                expect(files.has(reader), `${reader} (reader of ${path}) is not tracked`).toBe(true);
                expect(readFileSync(join(REPO, reader), 'utf8').includes(dir),
                    `${reader} no longer mentions ${dir}: retire ${path}`).toBe(true);
            }
        }
    });

    it('tracks no report, evidence or fuzzer output (copy them to Archipelago-CC-history)', () => {
        expect(tracked().filter(belongsInHistory)).toEqual([]);
    });
});

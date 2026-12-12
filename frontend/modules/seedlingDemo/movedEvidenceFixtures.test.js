/**
 * ⛓ THE EVIDENCE THAT MOVED INTO FIXTURES, PINNED BY BLOB.
 *
 * These 43 files were session evidence under `CC/docs/cloud-reports/` that code reads at run time, so they stayed
 * tracked there when the reports moved to PeerInfinity/Archipelago-CC-history (the retired `STAYS_FOR_READERS` list
 * in `scripts/test/noHistoryInMain.test.js`). On 2026-12-02 (⚖ the maintainer) they moved BYTE-IDENTICAL into this module's
 * `fixtures/`, and their readers (fourteen test files and `probe-seedling-l107-lane.mjs`'s default `--capture`) were
 * repointed. The history repo keeps its copy at the old relative path.
 *
 * Each row is [fixture path under `fixtures/`, its path under the history repo's `CC/docs/cloud-reports/`, the git blob
 * sha of its bytes]. The blob is the one main carried at the old path before the move, and the history repo's
 * `origin/main:<that path>` resolved to the same blob when the move was made. This test holds the fixture to it: a
 * re-record, an edit or a truncation reds here by name instead of silently changing what a reader compares against.
 * Changing one of these files on purpose is a re-record: update its row in the same commit, and say so.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

/** @type {ReadonlyArray<readonly [string, string, string]>} [fixture, history path, blob sha] */
export const MOVED_EVIDENCE = Object.freeze([
    ['axe-evidence/axe-phase-oracle.json', 'seedling-fidelity-axe-evidence/axe-phase-oracle.json', '89896289538e4bdaa7f047dcadebddd8f099903a'],
    ['buttonroomclear-evidence/d3/witness-p4g.json', 'seedling-fidelity-buttonroomclear-evidence/d3/witness-p4g.json', '2b88d38921b2ceee086ff4c33e10ccc52fa48bab'],
    ['chestcover-evidence/d3/witness-p4g.json', 'seedling-fidelity-chestcover-evidence/d3/witness-p4g.json', '25cf26d06656c43926c4bcaefbd8ef0f33d0ede2'],
    ['chestcover-evidence/w60/witness-vanilla.json', 'seedling-fidelity-chestcover-evidence/w60/witness-vanilla.json', '591d339d1169384129ae633fb6f2cfc679020718'],
    ['deadframe-evidence/d1/census-off.json', 'seedling-fidelity-deadframe-evidence/d1/census-off.json', '4849477d95eb9ce9e00963d827a2e7b00331de1d'],
    ['deadframe-evidence/d2/witness-all.json', 'seedling-fidelity-deadframe-evidence/d2/witness-all.json', 'ca91772af4ed8d88f1791d2228ee467d26010ed1'],
    ['deadframe-evidence/d2/witness-edges.json', 'seedling-fidelity-deadframe-evidence/d2/witness-edges.json', 'e87d0a79a23c25614ac943520b625e4af34fc855'],
    ['l32arena-evidence/legs-349-350-requests.jsonl.gz', 'seedling-fidelity-l32arena-evidence/legs-349-350-requests.jsonl.gz', 'a2f6568f0836ecba9cf8ebee6317d17cfb417e53'],
    ['ladder2-evidence/ladder2-l75-chain-game.json', 'seedling-fidelity-ladder2-evidence/ladder2-l75-chain-game.json', '443f5395b7f94cd1bde4e385491e991b2745a38e'],
    ['ladder2-evidence/ladder2-l75-chain-tape.json', 'seedling-fidelity-ladder2-evidence/ladder2-l75-chain-tape.json', '823385016bd59d3932cef0fc25e0206bd1a9d0b4'],
    ['ladder2-evidence/ladder2-phase-oracle.json', 'seedling-fidelity-ladder2-evidence/ladder2-phase-oracle.json', 'e685759d63e24e935890a01fddbc13582b051dd8'],
    ['lapsecost-evidence/d1/leg-265-requests.jsonl.gz', 'seedling-fidelity-lapsecost-evidence/d1/leg-265-requests.jsonl.gz', 'a3373579873f680611c8bcc4611c8a20fe5e98c6'],
    ['lapsecost-evidence/d1/leg-403-requests.jsonl.gz', 'seedling-fidelity-lapsecost-evidence/d1/leg-403-requests.jsonl.gz', '57127404a7c5bce795b9cd5d8f051e0e6424335f'],
    ['lapsecost-evidence/d2/leg-773-requests.jsonl.gz', 'seedling-fidelity-lapsecost-evidence/d2/leg-773-requests.jsonl.gz', 'ebaec0aa1bf3cb2837728206a2de7b84b24126fd'],
    ['lapsecost-evidence/d2/tape-773-on.json', 'seedling-fidelity-lapsecost-evidence/d2/tape-773-on.json', '442cd36980c0113705a6c4c5ef3d6ea26fcd5232'],
    ['p4h-witness-evidence/owl/owl-exit-p4h.json', 'seedling-fidelity-p4h-witness-evidence/owl/owl-exit-p4h.json', '90062e88a6f0f89eba4a52aef1b3a8a893c56ea0'],
    ['p4h-witness-evidence/owl/owl-judge-p4h.json', 'seedling-fidelity-p4h-witness-evidence/owl/owl-judge-p4h.json', '06fa6cb341a3996d0dd466a06dc817f38dc63de8'],
    ['p4h-witness-evidence/tb-recordings/tb-death-s3.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-death-s3.json', '28741b15a0c1e3e9e88307a1bc736a9586bacd23'],
    ['p4h-witness-evidence/tb-recordings/tb-enter-cleared.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-enter-cleared.json', '0a5a5b29093846203dc1ab9f4f6542aff5a8ca4c'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-door.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door.json', '56db4a4caf3ae05266cbb5993c72828a417465e3'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-door-p4h.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door-p4h.json', '9ec7aa75e8eff4203b14a9d1361846deabaa159b'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-pit.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit.json', 'bdc3db26373163da5263fef2e02443c294a7c5f6'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-pit-p4h.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit-p4h.json', 'c8d2df1463145a4ddcecff8b106707c0bcf42f4b'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-s2.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2.json', '185bbb8bb354c5d257623444164dade0d12c6b5a'],
    ['p4h-witness-evidence/tb-recordings/tb-hitless-s2-p4h.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2-p4h.json', '765eb86926ac841fdf7de4cfb1b56ef7023ebebf'],
    ['p4h-witness-evidence/tb-recordings/tb-idle-s1.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-idle-s1.json', 'bd5bf2c2f7f2138700c396504be72b29095ea3a1'],
    ['p4h-witness-evidence/tb-recordings/tb-policy-s2.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-policy-s2.json', 'e08d28be85d6274524e2a6ab4b3f0f5067249dc4'],
    ['p4h-witness-evidence/tb-recordings/tb-solve-s2.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-solve-s2.json', 'bf952039c8a5ff9055bbdb7a0cf57a7bbc8b3b7d'],
    ['p4h-witness-evidence/tb-recordings/whirlpool-drown-s15.json', 'seedling-fidelity-p4h-witness-evidence/tb-recordings/whirlpool-drown-s15.json', 'c53caed7a1c076581343564abb85f118419b4c23'],
    ['presserloop-evidence/d3/witness-p4g.json', 'seedling-fidelity-presserloop-evidence/d3/witness-p4g.json', '7ee20bc9859aebf994ac36d62f0f162413d0212c'],
    ['readerorder-evidence/d3/witness-p4g-b1r124.json', 'seedling-fidelity-readerorder-evidence/d3/witness-p4g-b1r124.json', '046ff6d942f4a42f5e854d084283262f8cac9050'],
    ['readerorder-evidence/d3/witness-p4g.json', 'seedling-fidelity-readerorder-evidence/d3/witness-p4g.json', '07e7d279df10e7a99da9d26949d70a1afaafff65'],
    ['responderorder-evidence/d2/witness-corpsebump2.json', 'seedling-fidelity-responderorder-evidence/d2/witness-corpsebump2.json', '9e1731e4e6feb3934a1a38f32e7bc0e3fa27d77b'],
    ['responderorder-evidence/d2/witness-horizon.json', 'seedling-fidelity-responderorder-evidence/d2/witness-horizon.json', 'a78407e3dc895001a91194a81e60678d27230b63'],
    ['responderorder-evidence/d2/witness-l40button.json', 'seedling-fidelity-responderorder-evidence/d2/witness-l40button.json', '0d87ff2540274489cd217e0d87ce8f015b1c0141'],
    ['responderorder-evidence/d2/witness-l40spinner.json', 'seedling-fidelity-responderorder-evidence/d2/witness-l40spinner.json', 'b6a5f37ed1040edf258728478a19a5df2a4cd2d6'],
    ['responderorder-evidence/d2/witness-leave.json', 'seedling-fidelity-responderorder-evidence/d2/witness-leave.json', '56b12ecf981109eaa09fcb60e01438eea7cc84e7'],
    ['responderorder-evidence/d2/witness-order.json', 'seedling-fidelity-responderorder-evidence/d2/witness-order.json', '7f5df9803a0f7d24caa9c10f1d7420bf58669716'],
    ['hammer-d1/l18-hammer-escape-kill.jsonl', 'seedling-hammer-d1-evidence/l18-hammer-escape-kill.jsonl', '6a46aad6896b24e3132b04d4a373e40a8e781c22'],
    ['hammer-d1/l3-plain-walk.jsonl', 'seedling-hammer-d1-evidence/l3-plain-walk.jsonl', '22e8b023c7add39c55153c930a139a1d2eb10b79'],
    ['hammer-d1/l40-climb-kill-chaser.jsonl', 'seedling-hammer-d1-evidence/l40-climb-kill-chaser.jsonl', '64fca8677f30b28c8f373628f0df28d24e508b23'],
    ['js-l107-evidence/d2/cap785.jsonl.gz', 'seedling-js-l107-evidence/d2/cap785.jsonl.gz', '828dc4b699b706a06b267b5883b2c2f048eb0902'],
    ['whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz', 'seedling-whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz', 'f70eb86c3a0f77f383acdaf95a28cf334c79c8f5'],
]);

/** git's blob id of some bytes: sha1 over `blob <length>\0` + the bytes. */
export function gitBlobSha(bytes) {
    return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

describe('the evidence moved into seedlingDemo fixtures', () => {
    it(`lists ${MOVED_EVIDENCE.length} distinct files, each once by fixture and once by history path`, () => {
        expect(MOVED_EVIDENCE.length).toBeGreaterThan(0);
        expect(new Set(MOVED_EVIDENCE.map(([f]) => f)).size).toBe(MOVED_EVIDENCE.length);
        expect(new Set(MOVED_EVIDENCE.map(([, h]) => h)).size).toBe(MOVED_EVIDENCE.length);
    });

    it('the blob id is git\'s (an empty blob is e69de29b…)', () => {
        expect(gitBlobSha(Buffer.alloc(0))).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
    });

    it.each(MOVED_EVIDENCE)('fixtures/%s is byte-identical to history %s', (fixture, history, blob) => {
        const path = join(HERE, 'fixtures', fixture);
        expect(existsSync(path), `${fixture} is missing`).toBe(true);
        expect(gitBlobSha(readFileSync(path)), `${fixture} no longer matches ${history}`).toBe(blob);
        expect(existsSync(join(REPO, 'CC', 'docs', 'cloud-reports', history)), `${history} is back in this repo`).toBe(false);
    });
});

/**
 * ⛓ LATCH SANDWICH — prune ON ≡ prune OFF on L40 with its latches LAID (the committed preset since session tile-lay-l40-latches) (session tile-latch-prune; ⚖ the maintainer 2026-11-03 "B: Prune, then
 * lay"). TRAIN tier (⚖ the maintainer 2026-11-02 P3): the prune-off native pass is ~38 s on CI and the scripted pass ~130 s, too heavy for push.
 * Byte for byte: the derive pass over `level_40__r0c53`'s world (items, levels, every pair's minimal sets and witness plans) and the
 * entry pricing of its regions (`L40_REGIONS`, read off the atlas; seven since R-A5) (every target's minimal sets, witnesses,
 * unreachable flag).
 *   - NATIVE, prune on ≡ prune off; and the prune removes at least half the searches, both counts derived (js-16's named mutant:
 *     the prune REMOVED makes the two counts equal and reds the ratio; ⛓ R-A5);
 *   - SCRIPTED (`scriptedStep` + the helper bodies), prune on ≡ the native prune-off answer (scripted ≡ native is the parity suites').
 * The search-count pin alone runs on push: `deriveLevelWorldLogic.latchSandwich.slow.test.js`.
 * Below them, L40 UNLAID (every latch stripped): the prune is a no-op. It ran on push until tile-k-bprime-main (⚖ rules-16, "T").
 *
 *   npm run test:unit:train -- frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.latchSandwich.train.test.js
 */
import { describe, it, expect } from 'vitest';
import { deserializeMazeWorld } from '../mazeRoomEngine.js';
import { deriveLevelWorldLogic, deriveEntryLogic } from './deriveLevelWorldLogic.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { RULES, unlayLatches, L40_REGIONS } from './deriveLevelWorldLogic.fixture.js';

const WORLD = (rules = RULES) => deserializeMazeWorld(rules.preset_sidecars['1'].level_40__r0c53.playable_payload);
/** The whole answer, in one string; `engine` = the summed real work. */
function derive(opts) {
    const w = WORLD();
    const pass = deriveLevelWorldLogic(w, HELPERS, opts);
    const entries = L40_REGIONS.map((r) => deriveEntryLogic(w, r, HELPERS, opts));
    return {
        out: JSON.stringify({
            items: pass.items, levels: [...pass.levels], pairs: pass.pairs,
            entries: entries.map((e) => ({ items: e.items, levels: [...e.levels], targets: e.targets })),
        }),
        pass: pass.engine,
    };
}

describe('latch sandwich — L40 laid: prune on ≡ prune off', () => {
    let off = null;
    // ⛓ R-A5 (⚖ design-4, 2026-11-11): the prune's GUARD is relative, both numbers derived here: laid ≤ ½ × prune-off (measured
    // 571 / 2,931 = 0.19 at R-A5's arm c187b8c594, 283 / 2,045 = 0.14 before; a disabled prune gives 1.0). It replaces the literal
    // 2,045 → ≤ 300 (tile-latch-prune's own numbers, 4386cdda2d), which L40's split (five regions → seven) outgrew. The absolute
    // cost tripwire (≤ 700) is the slow tier's.
    it('native: byte-identical, and the prune removes at least half the searches (both counts derived)', () => {
        off = derive({ native: true, latchSandwich: false });
        const on = derive({ native: true });
        expect(on.out).toBe(off.out);
        expect(on.pass.searches * 2).toBeLessThanOrEqual(off.pass.searches);
        // ⛓ tile-k-bprime-lure: 700 → 3,400, the slow tier's L40_LAID_SEARCH_CEILING (its comment has the cause: K-b′'s L40 axis ×6).
        // ⛓ tile-base-walls: 3,400 → 5,509, the same constant again (two more live L40 regions; 4,443 searches on CI).
        expect(on.pass.searches).toBeLessThanOrEqual(5_509);
        expect(on.pass.skipped).toBeGreaterThan(0);
    }, 1_200_000); // ⛓ tile-k-bprime-lure: 300 → 1,200 s — CI wall 627 s at fdcc3c58f5 (was 101 s at base 4ff463e955), ~2× headroom
    it('scripted, prune on: byte-identical to the native prune-off answer', () => {
        off ??= derive({ native: true, latchSandwich: false });
        expect(derive({ native: false }).out).toBe(off.out);
    }, 900_000);
});

describe('latch sandwich — L40 unlaid: the prune is a no-op', () => {
    // ⛓ tile-k-bprime-main (⚖ rules-16, "T"): moved here from `deriveLevelWorldLogic.latchSandwich.slow.test.js` (slow tier, on push),
    // unchanged. K-b′'s L40 axis ×6 made it 142–191 s of CI, the whole gap between that file and 1.5× main. The rows above prove
    // laid on ≡ off; this one proves the prune skips nothing when there is no latch to lift, a different property.
    it('L40 with every latch unlaid: the prune is a no-op — 0 skipped, the same searches as prune off', () => {
        const bare = unlayLatches();
        const on = deriveLevelWorldLogic(WORLD(bare), HELPERS, { native: true });
        const off = deriveLevelWorldLogic(WORLD(bare), HELPERS, { native: true, latchSandwich: false });
        // ⛓ R-A4b: 328,476 → 376,330 states (+14.6%): `unlayLatches` strips the buttons but not L40's flag-8 BossLock, a sided opener
        // whose per-visit mark splits the search states. This pin guards the prune's no-op, not a bound.
        // ⛓ R-A5: the literal counts (267 / 376,330, then 745 / 983,510 with L40's seven regions) are dropped: the pin is the no-op
        // itself, on ≡ off with 0 skipped (⚖ design-4: derive, type no literal count).
        expect(on.engine.skipped).toBe(0);
        expect(off.engine).toEqual(on.engine);
    }, 360_000); // ⛓ tile-k-bprime-lure: 120 → 360 s — CI wall 142–191 s at 32feb4b85b (L40's axis ×6, K-b′), ~2× headroom
});

/**
 * ⛓ LATCH SANDWICH — the SEARCH-COUNT pin (session tile-latch-prune; ⚖ Robert 2026-11-03 "B: Prune, then lay"). L40 with its three
 * latches laid — the COMMITTED preset since session tile-lay-l40-latches (the producer lays them from the rules' in-room press
 * events) — derived natively, prune ON: a later change that silently disables the prune turns this red on push. The "not laid"
 * arm is `unlayLatches` (every latch stripped; ≡ the pre-lay payload byte for byte). Measured at the slice's base (main 06fe11dea5), native derive pass over `level_40__r0c53`'s world:
 *   laid, prune on: 283 searches / 634,702 states (1,770 points skipped)  ·  laid, prune off: 2,045 / 2,867,222  ·  not laid: 267.
 * MUTANTS this pin catches (each MEASURED red, the slice's record): the prune REMOVED (js-16's named mutant: 2,045 searches);
 * U = Q (no lift, so no skip: 2,045); the memo dropped (the probes re-searched: over the ceiling).
 * The ≡ (prune on ≡ off, native and scripted) is the train tier's: `deriveLevelWorldLogic.latchSandwich.train.test.js`.
 */
import { describe, it, expect } from 'vitest';
import { deserializeMazeWorld } from '../mazeRoomEngine.js';
import { deriveLevelWorldLogic } from './deriveLevelWorldLogic.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { RULES, unlayLatches, L40_REGIONS } from './deriveLevelWorldLogic.fixture.js';
import { deriveEntryLogic } from './deriveLevelWorldLogic.js';

const L40 = (rules) => deserializeMazeWorld(rules.preset_sidecars['1'].level_40__r0c53.playable_payload);
/**
 * ⛓ R-A5 (⚖ design-4, 2026-11-11) — an ABSOLUTE COST TRIPWIRE, not the prune's guard: 700 ≈ 1.23 × the 571 searches measured at
 * c187b8c594 (R-A5's arm: L40's wand locks cost their presses, so L40 has seven regions, not five). It was 300, tile-latch-prune's
 * own ceiling over its measured 283 (4386cdda2d, 2026-11-03; no ruling set the number). A disabled prune (2,931 at R-A5) trips it
 * too; the relative guard (laid ≤ ½ × prune-off, both derived) is the train tier's, which computes both arms.
 * ⛓ tile-k-bprime-lure: 700 → 3,400 ≈ 1.24 × the 2,731 searches measured on CI at 655922372d (the same headroom 700 gave 571).
 * The cause is K-b′'s moving-lure gates on L40: they add Wand and Shield 0/1/2 to L40's item axis, 512 → 3,072 points and
 * 9,504 searches; the gate quotient (`gateQuotient.js`, M2) brings that back to 2,731 with the same answer. Mutants as before:
 * the prune removed (29,986 at the tip, measured locally) and the quotient off (9,504) both trip it.
 */
const L40_LAID_SEARCH_CEILING = 3_400;

describe('latch sandwich — L40 laid, native: the search count', () => {
    it(`the prune holds L40 laid to ≤ ${L40_LAID_SEARCH_CEILING} engine searches (measured 2,731 at tile-k-bprime-lure; prune removed: 29,986)`, () => {
        const { engine } = deriveLevelWorldLogic(L40(RULES), HELPERS, { native: true });
        expect(engine.searches).toBeLessThanOrEqual(L40_LAID_SEARCH_CEILING);
        expect(engine.skipped).toBeGreaterThan(0);
    }, 120_000);
    it('L40 with every latch unlaid: the prune is a no-op — 0 skipped, the same searches as prune off', () => {
        const bare = unlayLatches();
        const on = deriveLevelWorldLogic(L40(bare), HELPERS, { native: true });
        const off = deriveLevelWorldLogic(L40(bare), HELPERS, { native: true, latchSandwich: false });
        // ⛓ R-A4b: 328,476 → 376,330 states (+14.6%): `unlayLatches` strips the buttons but not L40's flag-8 BossLock, a sided opener
        // whose per-visit mark splits the search states. This pin guards the prune's no-op, not a bound.
        // ⛓ R-A5: the literal counts (267 / 376,330, then 745 / 983,510 with L40's seven regions) are dropped: the pin is the no-op
        // itself, on ≡ off with 0 skipped (⚖ design-4: derive, type no literal count).
        expect(on.engine.skipped).toBe(0);
        expect(off.engine).toEqual(on.engine);
    }, 360_000); // ⛓ tile-k-bprime-lure: 120 → 360 s — CI wall 174 s at 655922372d (L40's axis ×6, K-b′), ~2× headroom
    // ⛓ THE PRESS TARGETS, PRICED (session tile-lay-l40-latches; the in-world event class, half (a)): each latch's own press
    // target is priced from top \ {its event}. Before, the top search (holding it: pre-latched) read every one unreachable.
    // Each prices True_ ([[]]) in its sub-region — reached without the lock it opens (rules-4's check) — so the empty set covers
    // every point before the sandwich is asked, and its own-event branch decides none here (engine.ownEvent 0; the gadget
    // room in `latchSandwich.test.js` is where it runs).
    it('L40\'s three presses are live and priced [[]] in their sub-regions (engine.ownEvent 0: True_ covers every point)', () => {
        const w = L40(RULES);
        const entries = L40_REGIONS.map((r) => [r, deriveEntryLogic(w, r, HELPERS, { native: true })]);
        const presses = entries.flatMap(([r, e]) => e.targets.filter((t) => t.event && t.event !== 'L40 flag 8: bosslock@480,352 cleared')
            .map((t) => [r, t.event, t.minimal, t.unreachable]));
        // ⛓ tile-rules-automation-r-a5: flag 1's press stands in r4c4 (its own wand locks now wall it off r0c53).
        expect(presses).toEqual([
            ['level_40__r0c53', 'L40 flag 7: wandlock@208,128 cleared', [[]], false],
            ['level_40__r4c4', 'L40 flag 1: wandlock@176,80 cleared', [[]], false],
            ['level_40__r48c54', 'L40 flag 12: wandlock@480,560 cleared', [[]], false],
        ]);
        expect(entries.map(([, e]) => e.engine.ownEvent)).toEqual(L40_REGIONS.map(() => 0));
    }, 120_000);
});

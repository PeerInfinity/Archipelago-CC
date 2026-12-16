/**
 * ⛓ LATCH SANDWICH — the SEARCH-COUNT pin (session tile-latch-prune; ⚖ the maintainer 2026-11-03 "B: Prune, then lay"). L40 with its three
 * latches laid — the COMMITTED preset since session tile-lay-l40-latches (the producer lays them from the rules' in-room press
 * events) — derived natively, prune ON: a later change that silently disables the prune turns this red on push. The "not laid"
 * arm is `unlayLatches` (every latch stripped; ≡ the pre-lay payload byte for byte). Measured at the slice's base (main 06fe11dea5), native derive pass over `level_40__r0c53`'s world:
 *   laid, prune on: 283 searches / 634,702 states (1,770 points skipped)  ·  laid, prune off: 2,045 / 2,867,222  ·  not laid: 267.
 * MUTANTS this pin catches (each MEASURED red, the slice's record): the prune REMOVED (js-16's named mutant: 2,045 searches);
 * U = Q (no lift, so no skip: 2,045); the memo dropped (the probes re-searched: over the ceiling).
 * The ≡ (prune on ≡ off, native and scripted) is the train tier's: `deriveLevelWorldLogic.latchSandwich.train.test.js`, and so is
 * the unlaid no-op (every latch stripped: the prune skips nothing).
 */
import { describe, it, expect } from 'vitest';
import { deserializeMazeWorld } from '../mazeRoomEngine.js';
import { deriveLevelWorldLogic } from './deriveLevelWorldLogic.js';
import HELPERS from './maze_tiles.helpers.json' with { type: 'json' };
import { RULES, L40_REGIONS } from './deriveLevelWorldLogic.fixture.js';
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
 * ⛓ tile-base-walls: BombPusher wall adds 2 live L40 regions, 2,731 → 4,443. 3,400 → 5,509 = round(1.24 × the 4,443 searches
 * measured on CI at 22f2027d2b), the same headroom. Both mutants still trip it (measured locally): the prune removed 35,992, the
 * quotient off 15,757.
 */
const L40_LAID_SEARCH_CEILING = 5_509;

describe('latch sandwich — L40 laid, native: the search count', () => {
    it(`the prune holds L40 laid to ≤ ${L40_LAID_SEARCH_CEILING} engine searches (measured 4,443 at tile-base-walls)`, () => {
        const { engine } = deriveLevelWorldLogic(L40(RULES), HELPERS, { native: true });
        expect(engine.searches).toBeLessThanOrEqual(L40_LAID_SEARCH_CEILING);
        expect(engine.skipped).toBeGreaterThan(0);
    }, 120_000);
    // ⛓ tile-k-bprime-main (⚖ rules-16, "T"): the unlaid no-op row (prune on ≡ off with every latch stripped, 0 skipped) moved to
    // the train tier, `deriveLevelWorldLogic.latchSandwich.train.test.js`: K-b′'s L40 axis ×6 made it 142–191 s of CI, the whole
    // gap between this file and 1.5× main. The laid ceiling row above still catches a disabled prune on push.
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
        // ⛓ tile-rules-automation-r-a5: flag 1's press stood in r4c4 (its own wand locks wall it off r0c53).
        // ⛓ tile-base-walls: it stands in r8c10 now, the button's pocket behind the rocks (the BombPusher plugs the corridor to r4c4).
        expect(presses).toEqual([
            ['level_40__r0c53', 'L40 flag 7: wandlock@208,128 cleared', [[]], false],
            ['level_40__r8c10', 'L40 flag 1: wandlock@176,80 cleared', [[]], false],
            ['level_40__r48c54', 'L40 flag 12: wandlock@480,560 cleared', [[]], false],
        ]);
        expect(entries.map(([, e]) => e.engine.ownEvent)).toEqual(L40_REGIONS.map(() => 0));
    }, 120_000);
});

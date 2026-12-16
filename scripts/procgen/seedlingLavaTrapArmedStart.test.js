/**
 * ARMED ON A FRESH START: THE VERDICT, PINNED (slice tile-l80-armed-start-witness, ⚖ the maintainer 2026-12-04 "Close, land
 * probe"; first pinned as a known divergence by slice tile-pixel-pull-disc, design-8's ruling B 2026-11-22).
 *
 * The game spawns the player at a tile's CENTRE (`Player.as:375`). A trap's `wait` starts TRUE (`LavaTrap.as:26`) but
 * clears on the first frame the player is out of range (`:99-102`), so a player whose start CENTRE lies outside a trap's
 * range is ARMED for it at once, even when the tile is a PARTIAL cell of that trap's disc (its near edge in range). The
 * maze starts every fresh state UNARMED (`createState`).
 *
 * L80's witness (`probe-seedling-l80-armed-start.mjs`): the game ARMS at (4,8)'s centre (east is reeled onto (5,6), the
 * Dark Suit alone, 0 hits: runs 47274344848, and 47287786333 with damage on). But every reel it gives from (4,8) first
 * crosses (5,8), rule K's leash cut of lavarunner@120,208 (the kill arm): the east press walks into (5,8) at t8 and is
 * grabbed at t15 (`--dump`, run 47279075410), and 32 up-then-right press shapes stop short of (4,8)'s 1-2 px in-range
 * strip or overshoot into (5,8) before the tongue lands, 0 grabs inside (4,8) (runs 47288298999, 47289750361). An armed
 * start would reel from (4,8) itself and skip that gate; the maze's UNARMED start prices r8c4 → (5,6) at `Dark Suit & arm`,
 * which is the honest price. So the maze keeps the unarmed start (closed, no model change).
 *
 * Row 1 pins the COUNT of derivation fresh starts (the level worlds' sub-region entrances) that lie in a centre-out
 * PARTIAL disc cell, derived from the payload and the producer's disc: a new one reopens the question, so it cannot grow
 * silently.
 * Row 2 is L80's verdict in the maze: from (4,8) with the Dark Suit alone nothing reels and nothing moves (K's gate on
 * (5,8) and (4,9), the wall on (4,7)); with an arm too, the step into (5,8) is taken.
 * Row 3 replays the L78 pull-order tape's setup (`probe-seedling-l78-pull-order.mjs` `down`: start at (8,4)'s centre with
 * the Dark Suit, hold DOWN): the game reels onto (9,6); the maze, from a fresh state there, does not — a KNOWN DIVERGENCE
 * still, at a start no derivation uses. Armed there, both traps would take the step, which is the witness backlog's
 * "two armed traps over one step: which tongue reels first" (refused today, the strict side); the tape's (9,6) is that
 * item's witness.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP, playthroughLavaTrapPulls } from './make-seedling-playthrough-rules.mjs';
import { LAVATRAP_PULL } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { deserializeMazeWorld, createState, step, whyBlocked, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT } from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';

const T = 16;
const MAZE = JSON.parse(readFileSync(new URL('../../frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const levelOf = (n) => (PLAYTHROUGH_MAP.levels ?? PLAYTHROUGH_MAP).find((l) => l.level === n);
const pullWorlds = () => {
    const seen = new Map();
    for (const sc of Object.values(MAZE.preset_sidecars['1'])) {
        const pl = sc.playable_payload;
        if (!pl?.shared_world || !pl.pulls?.length) continue;
        const n = Number(/level_(\d+)/.exec(pl.atlas_region)[1]);
        if (!seen.has(n)) seen.set(n, pl);
    }
    return seen;
};
/** Is the CENTRE of tile `t` out of the range of the trap on `trap` (`int(FP.distance) > chompRange`, `LavaTrap.as:81`)? */
const centreOut = (t, trap) => Math.trunc(Math.hypot((t[0] - trap[0]) * T, (t[1] - trap[1]) * T)) > LAVATRAP_PULL.chompRange;

describe('armed on a fresh start: the game arms at a centre-out PARTIAL disc cell; the maze stays unarmed (L80: every reel crosses K)', () => {
    // ⛓ tile-t-every-trap (⚖ the maintainer 2026-12-05 "Build: gate every trap"): 1 -> 0. Rule T now gates L80's discs, (4,8) is a
    //   gated cell of lavatrap (5,6)'s disc (class (ii), 35 px: the known over-strict bound), and r8c4 dissolves, so no
    //   derived sub-region starts there. The maze rows below still drive (4,8) by hand.
    it('the derivation fresh starts in such a cell: COUNT pinned (today 0; was 1, L80 r8c4 at (4,8) in (5,6)\'s disc)', () => {
        const found = [];
        for (const [n, pl] of pullWorlds()) {
            const o = pl.shared_world.origin ?? pl.origin ?? { x: 0, y: 0 };
            const pulls = playthroughLavaTrapPulls(levelOf(n));
            for (const [region, at] of Object.entries(pl.shared_world.entrances ?? {})) {
                const cell = [at.x + (o.x ?? 0), at.y + (o.y ?? 0)];
                for (const p of pulls) {
                    if (p.partial.some((c) => c[0] === cell[0] && c[1] === cell[1]) && centreOut(cell, p.tile)) found.push(`L${n} ${region} (${cell}) in (${p.tile})`);
                }
            }
        }
        // a re-record that changes this list reds the row: a new such start reopens the question (does its reel cross a gate?)
        expect(found).toEqual([]);
    });

    it('L80\'s verdict in the maze: from (4,8), unarmed, the Dark Suit alone neither reels nor moves; with an arm, E is taken', () => {
        const world = deserializeMazeWorld(pullWorlds().get(80));
        const at = { ...world, entrance: { x: 4, y: 8 } };
        const suit = { ...createState(at), inventory: new Set(['Dark Suit']) };
        expect(suit.pullArmed).toEqual([]); // the maze: unarmed
        expect(step(at, suit, INPUT_WAIT).player_pos).toEqual({ x: 4, y: 8 }); // no reel from (4,8) itself
        expect(whyBlocked(at, suit, INPUT_E)).toMatch(/is shut/); // (5,8): rule K's leash cut, the kill arm
        expect(whyBlocked(at, suit, INPUT_S)).toMatch(/is shut/); // (4,9): the same cut
        expect(whyBlocked(at, suit, INPUT_N)).toMatch(/wall at \(4,7\)/);
        expect(step(at, suit, INPUT_W)).toBeNull();
        const armed = { ...suit, inventory: new Set(['Dark Suit', 'Progressive Sword']) };
        expect(step(at, armed, INPUT_E)).not.toBeNull(); // `Dark Suit & arm`: the honest price of r8c4 → (5,6)
    });

    it('the L78 pull-order tape\'s setup: from (8,4)\'s centre, holding DOWN, the GAME reels onto (9,6); the MAZE does not', () => {
        const pl = pullWorlds().get(78);
        const world = deserializeMazeWorld(pl);
        const at = { ...world, entrance: { x: 8, y: 4 } };
        expect(playthroughLavaTrapPulls(levelOf(78)).filter((p) => p.partial.some((c) => c[0] === 8 && c[1] === 4) && centreOut([8, 4], p.tile))
            .map((p) => String(p.tile))).toEqual(['6,5', '9,6']); // the traps the game arms at that start
        // a gate on (8,5) wants an arm besides the suit; the pull's own gate is the suit
        const s = { ...createState(at), inventory: new Set(['Dark Suit', 'Progressive Sword']) };
        expect(s.pullArmed).toEqual([]); // the maze: unarmed
        const next = step(at, s, INPUT_S);
        expect(next.player_pos).toEqual({ x: 8, y: 5 }); // the maze's answer (KNOWN DIVERGENCE): unreeled
        // the GAME's answer (the tape): reeled onto (9,6) — armed, both traps would take this step (the backlog's
        // two-armed-traps race item; refused today, the strict side)
        expect(next.player_pos).not.toEqual({ x: 9, y: 6 });
    });
});

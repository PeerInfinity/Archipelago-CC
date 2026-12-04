/**
 * FIXED, PINNED (slice tile-l80-armed-start-model, ⚖ Robert 2026-12-04 "Launch stage B"): ARMED ON A FRESH START.
 *
 * The game spawns the player at a tile's CENTRE (`Player.as:375`). A trap's `wait` starts TRUE (`LavaTrap.as:26`) but
 * clears on the first frame the player is out of range (`:99-102`), so a player whose start CENTRE lies outside a trap's
 * range is ARMED for it at once, even when the tile is a PARTIAL cell of that trap's disc (its near edge in range). The
 * producer names those cells per trap (`lavaTrapPulls` `armedStart`, the payload's `armed_start`), and the maze's
 * `createState` starts ARMED for them. Was a KNOWN DIVERGENCE (design-8's ruling B, 2026-11-22: the maze started every
 * fresh state unarmed, the strict side); the game witness is `probe-seedling-l80-armed-start.mjs` (from (72,136) east,
 * the Dark Suit alone, 0 hits, reeled onto (5,6)).
 *
 * Row 1 pins the COUNT of derivation fresh starts (the level worlds' sub-region entrances) that lie in a centre-out
 * PARTIAL disc cell, derived from the producer's disc, and that each such start, and no other, starts ARMED.
 * Row 2 holds the payload's `armed_start` to the producer's centre-out PARTIAL cells, trap by trap.
 * Row 3 replays the L78 pull-order tape's setup (`probe-seedling-l78-pull-order.mjs` `down`: start at (8,4)'s centre with
 * the Dark Suit, hold DOWN): the maze arms the game's two traps; the step is then taken by two ARMED traps, which the maze
 * refuses by name (the witness backlog's "which tongue reels first", the strict side; the game reels onto (9,6)).
 * Row 4 is L80's witness: from (4,8) the Dark Suit alone reaches (5,6); north is wall-blocked.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP, playthroughLavaTrapPulls } from './make-seedling-playthrough-rules.mjs';
import { LAVATRAP_PULL } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import {
    deserializeMazeWorld, createState, step, whyBlocked, INPUT_E, INPUT_N, INPUT_S, INPUT_WAIT,
} from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';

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
const startAt = (world, at, items) => ({ ...createState({ ...world, entrance: at }), inventory: new Set(items) });

describe('armed on a fresh start: a start at a centre-out PARTIAL disc cell is armed, in the game and in the maze', () => {
    it('the derivation fresh starts in such a cell: COUNT pinned (today 1, L80 r8c4 at (4,8) in (5,6)\'s disc), each ARMED', () => {
        const found = [];
        const armed = [];
        for (const [n, pl] of pullWorlds()) {
            const o = pl.shared_world.origin ?? pl.origin ?? { x: 0, y: 0 };
            const pulls = playthroughLavaTrapPulls(levelOf(n));
            const world = deserializeMazeWorld(pl);
            for (const [region, at] of Object.entries(pl.shared_world.entrances ?? {})) {
                const cell = [at.x + (o.x ?? 0), at.y + (o.y ?? 0)];
                for (const p of pulls) {
                    if (p.partial.some((c) => c[0] === cell[0] && c[1] === cell[1]) && centreOut(cell, p.tile)) found.push(`L${n} ${region} (${cell}) in (${p.tile})`);
                }
                for (const t of createState({ ...world, entrance: at }).pullArmed ?? []) armed.push(`L${n} ${region} (${cell}) in (${t})`);
            }
        }
        // a re-record that changes this list reds the row: review whether the armed start now loosens or tightens a row
        expect(found).toEqual(['L80 level_80__r8c4 (4,8) in (5,6)']);
        expect(armed).toEqual(found);
    });

    it('the payload\'s `armed_start` is the producer\'s centre-out PARTIAL cells in the kept disc, trap by trap (pass worlds only)', () => {
        let named = 0;
        for (const [n, pl] of pullWorlds()) {
            const byTrap = new Map(playthroughLavaTrapPulls(levelOf(n)).map((p) => [String(p.tile), p]));
            for (const p of pl.pulls) {
                if (!p.passes?.length) {
                    expect(p.armed_start, `L${n} (${p.x},${p.y}) has no passes`).toBeUndefined();
                    continue;
                }
                const prod = byTrap.get(`${p.x},${p.y}`);
                const disc = new Set(p.from.map((c) => `${c.x},${c.y}`));
                const want = prod.partial.filter((c) => centreOut(c, prod.tile) && disc.has(String(c))).map(String).sort();
                const got = (p.armed_start ?? []).map((c) => `${c.x},${c.y}`).sort();
                expect(got, `L${n} (${p.x},${p.y})`).toEqual(want);
                named += got.length;
            }
        }
        expect(named).toBeGreaterThan(0);
    });

    it('the L78 pull-order tape\'s setup: at (8,4)\'s centre the maze arms the game\'s two traps; DOWN is then CONTESTED', () => {
        const world = deserializeMazeWorld(pullWorlds().get(78));
        expect(playthroughLavaTrapPulls(levelOf(78)).filter((p) => p.partial.some((c) => c[0] === 8 && c[1] === 4) && centreOut([8, 4], p.tile))
            .map((p) => String(p.tile))).toEqual(['6,5', '9,6']); // the traps the game arms at that start
        // a gate on (8,5) wants an arm besides the suit; the pull's own gate is the suit
        const s = startAt(world, { x: 8, y: 4 }, ['Dark Suit', 'Progressive Sword']);
        expect(s.pullArmed).toEqual(['6,5', '9,6']); // the maze: armed for both, as the game is
        // both ARMED traps take the step and which tongue lands first is not modelled: refused by name (the strict side;
        // the GAME reels onto (9,6), the first range entered — the witness the backlog's two-armed-traps race now has)
        // ⚠ a step-level TIGHTEN at a non-derivation start (before the armed start the maze stepped DOWN to (8,5)
        // unreeled), acceptable only because no derivation start lies here (row 1)
        expect(step({ ...world, entrance: { x: 8, y: 4 } }, s, INPUT_S)).toBeNull();
        expect(step({ ...world, entrance: { x: 8, y: 4 } }, s, INPUT_WAIT)).toBeNull();
    });

    it('L80\'s witness: from (4,8) the Dark Suit alone is reeled onto (5,6); north is the (4,7) wall', () => {
        const world = deserializeMazeWorld(pullWorlds().get(80));
        const at = { ...world, entrance: { x: 4, y: 8 } };
        const s = startAt(world, { x: 4, y: 8 }, ['Dark Suit']);
        expect(s.pullArmed).toEqual(['5,6']);
        // the maze's WAIT here STANDS FOR the game's MOVE toward the trap, into range: in the tape (`--dump`) the east press
        // carries the origin into (5,8) (x 81.0 at t8) and the tongue grabs at x 87.5 (t15), releasing on (5,6) at t19.
        // Standing still at the centre (35.8 px) does NOT reel in the game; "WAIT reels" never means "standing still reels".
        expect(step(at, s, INPUT_WAIT).player_pos).toEqual({ x: 5, y: 6 });
        // the full step east into (5,8) wants an arm (its own gate, rule T's tongue cell): the maze's route to the same
        // verdict (the Dark Suit alone reaches (5,6)) is the armed WAIT above
        expect(step(at, s, INPUT_E)).toBeNull();
        // north does not move into the disc: (4,7) is a wall
        expect(step(at, s, INPUT_N)).toBeNull();
        expect(whyBlocked(at, s, INPUT_N)).toMatch(/wall at \(4,7\)/);
        // unsuited: armed all the same (the geometry), but nothing reels
        const bare = startAt(world, { x: 4, y: 8 }, []);
        expect(bare.pullArmed).toEqual(['5,6']);
        expect(step(at, bare, INPUT_WAIT).player_pos).toEqual({ x: 4, y: 8 });
    });
});

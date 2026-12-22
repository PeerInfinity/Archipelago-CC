/**
 * L0's east rock, one tile left of the landing of L12's west door (slice rules-l0-rock-west; ⚖ the maintainer 2026-12-22:
 * `seedlingSetPatches.PATCH_L0_ROCK_WEST`): a bare player who comes from L12 is free and can go back, the rock still closes the
 * way, each of its three weapons opens it from either side, and it stays open.
 *
 * `fixtures/l0rock-witness/` holds the game's play of every arm of `fidelityL0Rock.js`, two fresh pages each (build
 * `seedling_bot_ap_p4h`, the `?rules=` page's own delivery; the `old-rock` arms on a page mounted with the control set). Each
 * row holds the witness to today's arm and the model to the game's stream, tick for tick.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { L0_ROCK_ARMS, L0_ROCK_TAG, L0_ROCK_X, l0RockTape, withOldRock } from './fidelityL0Rock.js';
import { compactTicks, deliveredMap, sourceOf } from './fidelityLevelTiles.js';
import { PIN_NAMES, parseTape } from './tapeFormat.js';
import { runTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAP = JSON.parse(readFileSync(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'));
const SRC = { delivered: sourceOf(deliveredMap(MAP)), 'old-rock': sourceOf(withOldRock(MAP)) };
const witness = (id) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'l0rock-witness', `${id}.json`), 'utf8'));
const crossingsOf = (list) => list.map((c) => [c.from ?? c.from_level, c.to ?? c.to_level]);
const inL0 = (w) => w.ticks.filter(([, level]) => level === 0);

describe('the game played every arm twice; the model replays its stream', () => {
    it.each(L0_ROCK_ARMS.map((a) => [a.id, a]))('%s', (id, arm) => {
        const w = witness(id);
        const tape = parseTape({ ...l0RockTape(arm, SRC[arm.room]), pins: [...PIN_NAMES] });
        expect(w).toMatchObject({ id, build: 'seedling_bot_ap_p4h', room: arm.room, items: arm.items });
        expect(w.tape).toMatchObject({ inputs: tape.inputs, boot: tape.boot });
        expect(w.runs).toHaveLength(2);
        const model = runTape(tape, { levelSource: SRC[arm.room] });
        expect(compactTicks(model.ticks)).toEqual(w.ticks);
        expect(crossingsOf(model.transitions)).toEqual(arm.crossings);
        expect(model.rocksBroken).toHaveLength(arm.breaks ? 1 : 0);
        expect([model.playerHits, model.playerDeaths]).toEqual([[], []]);
        for (const r of w.runs) {
            expect(r.mounted).toBe(r.set_id);
            expect(crossingsOf(r.crossings)).toEqual(arm.crossings);
            expect(r.sampled).toBe(w.ticks.length);
            expect(r.hitRises).toEqual([]);
            // the game wrote the rock's own flag, and nothing else, exactly on the arms that break it; it holds to the end
            const last = r.flags.at(-1);
            expect(last.cleared).toEqual(arm.breaks ? [{ level: 0, tag: L0_ROCK_TAG }] : []);
        }
    });
});

describe('what the move does, on the game', () => {
    it('the landing is free, and the whole rock still closes the way; where it stood before, the player never moves', () => {
        const xs = (id) => inL0(witness(id)).map(([, , x]) => x);
        // the player's box is 4 px wide, its left edge x - 2 (`Player.as`): it stays right of the rock's cell
        expect(Math.min(...xs('closed'))).toBeGreaterThanOrEqual(L0_ROCK_X + 16 + 2);
        for (const id of ['closed-old-rock', 'back-old-rock']) expect(new Set(inL0(witness(id)).map(([, , x, y]) => `${x},${y}`)).size, id).toBe(1);
    });
    it.each(L0_ROCK_ARMS.filter((a) => a.breaks).map((a) => [a.id]))('%s: past the rock, on its west side', (id) => {
        const ticks = witness(id).ticks;
        const lastWest = ticks.filter(([, level, x]) => level === 0 && x < L0_ROCK_X);
        expect(lastWest.length).toBeGreaterThan(0);
    });
    it('from L0\'s side, through L12 and back: the rock is still gone', () => {
        for (const id of ['room-sword', 'room-spear', 'room-fire']) {
            const { ticks, runs } = witness(id);
            const back = runs[0].crossings.at(-1).t;
            expect(ticks.filter(([t, level, x]) => t >= back && level === 0 && x < L0_ROCK_X).length, id).toBeGreaterThan(0);
        }
    });
});

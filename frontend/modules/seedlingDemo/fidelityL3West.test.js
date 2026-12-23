/**
 * L3's west part, one tile right, and L111's door landing on the exit (slice rules-l3-west-shift; ⚖ the maintainer 2026-12-23:
 * `seedlingSetPatches.L3_WEST_SHIFT`): a bare player who comes from L111 steps off the exit and back and leaves; the way
 * further in is closed by the ghost rock and one water tile; the rest of the room plays as before.
 *
 * `fixtures/l3west-witness/` holds the game's play of every arm of `fidelityL3West.js`, two fresh pages each (build
 * `seedling_bot_ap_p4h`; `page: 'app'` the `?rules=` page's own delivery, `'control'` the bare game mounted with the arm's set: the
 * old room, every arm that stages a flag, and every arm that walks on into L2). Each row holds the witness to today's arm and the model to the game's
 * stream, tick for tick.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { L3_GHOSTROCK_TAG, L3_GHOSTROCK_X, L3_WEST_ARMS, l3WestTape, withOldWest } from './fidelityL3West.js';
import { compactTicks, deliveredMap, sourceOf } from './fidelityLevelTiles.js';
import { PIN_NAMES, parseTape } from './tapeFormat.js';
import { runTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAP = JSON.parse(readFileSync(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'));
const SRC = { new: sourceOf(deliveredMap(MAP)), old: sourceOf(withOldWest(MAP)) };
const witness = (id) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'l3west-witness', `${id}.json`), 'utf8'));
const crossingsOf = (list) => list.map((c) => [c.from ?? c.from_level, c.to ?? c.to_level]);
const inL3 = (w) => w.ticks.filter(([, level]) => level === 3);

describe('the game played every arm twice; the model replays its stream', () => {
    it.each(L3_WEST_ARMS.map((a) => [a.id, a]))('%s', (id, arm) => {
        const w = witness(id);
        const tape = parseTape({ ...l3WestTape(arm, SRC[arm.room]), pins: [...PIN_NAMES] });
        expect(w).toMatchObject({ id, build: 'seedling_bot_ap_p4h', room: arm.room, items: arm.items });
        expect(w.tape).toMatchObject({ inputs: tape.inputs, boot: tape.boot });
        expect(w.runs).toHaveLength(2);
        const model = runTape(tape, { levelSource: SRC[arm.room] });
        expect(compactTicks(model.ticks)).toEqual(w.ticks);
        expect(crossingsOf(model.transitions)).toEqual(arm.crossings);
        expect(model.rocksBroken).toHaveLength(arm.breaks || arm.breaksSouth ? 1 : 0);
        expect(model.playerHits).toEqual([]);
        expect(model.playerDeaths.length > 0).toBe(arm.drowns);
        for (const r of w.runs) {
            expect(r.mounted).toBe(r.set_id);
            expect(crossingsOf(r.crossings)).toEqual(arm.crossings);
            expect(r.hitRises).toEqual([]);
            // the game wrote the ghost rock's own flag exactly on the arms that break it, and it holds to the end
            const cleared = r.flags.at(-1).cleared.some((c) => c.level === 3 && c.tag === L3_GHOSTROCK_TAG);
            expect(cleared).toBe(arm.breaks || arm.broken);
        }
    });
});

describe('what the shift does, on the game', () => {
    const xs = (id) => inL3(witness(id)).map(([, , x]) => x);
    it('from L111 with nothing: off the exit, back on it, in L111; standing there sends nobody back', () => {
        expect(crossingsOf(witness('back').runs[0].crossings)).toEqual([[111, 3], [3, 111]]);
        const stand = inL3(witness('stand'));
        expect(stand.length).toBeGreaterThan(60);
        expect(new Set(stand.map(([, , x, y]) => `${x},${y}`)).size).toBe(1);
    });
    it('the exit and the tile under it are closed without the ghost sword, the Swim and the Sword\'s dash included', () => {
        for (const id of ['closed', 'closed-swim', 'closed-sword']) {
            // the player's box is 4 px wide, its right edge x + 2 (`Player.as`): it stays left of the rock's column
            expect(Math.max(...xs(id)), id).toBeLessThanOrEqual(L3_GHOSTROCK_X - 2);
        }
    });
    it('the old landing: standing still or pushing at the rock drowns again and again, but walking right got out', () => {
        for (const id of ['land-idle-old', 'land-left-old']) expect(new Set(witness(id).runs.map((r) => r.model.deaths.length)).size, id).toBe(1);
        expect(witness('land-idle-old').runs[0].model.deaths.length).toBeGreaterThan(3);
        expect(crossingsOf(witness('land-right-old').runs[0].crossings).at(-1)).toEqual([3, 2]);
    });
    it('no Swim, the rock broken: a walk over the water tile drowns and the Sword\'s dash crosses it, in either room', () => {
        for (const room of ['new', 'old']) {
            for (const id of ['walk-west', 'walk-east']) expect(witness(`${id}-${room}`).runs[0].model.deaths.length, `${id}-${room}`).toBeGreaterThan(0);
            for (const id of ['dash-west', 'dash-east']) expect(witness(`${id}-${room}`).runs[0].model.deaths, `${id}-${room}`).toEqual([]);
        }
    });
});

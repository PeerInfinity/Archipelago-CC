/**
 * L16's stairs, moved out of the arrow traps' lane (slice rules-l16-stairs-moved; ⚖ the maintainer 2026-12-22:
 * `seedlingSetPatches.L16_STAIRS_MOVE`): L17 ↔ L16 ↔ L15 is walked both ways with the rope uncut, no weapon and no hit,
 * and the three new walls are what keeps the arrows off the way to the stairs.
 *
 * `fixtures/l16stairs-witness/` holds the game's play of every arm of `fidelityL16Stairs.js`, two fresh pages each (build
 * `seedling_bot_ap_p4h`, the `?rules=` page's own delivery for the arms that stage nothing). Each row here holds the
 * witness to today's arm and the model to the game's stream, tick for tick (`pit-fall`: up to its first hit, the arm's note).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { L16_STAIRS_ARMS, l16StairsTape, withoutLaneWalls } from './fidelityL16Stairs.js';
import { compactTicks, deliveredMap, sourceOf } from './fidelityLevelTiles.js';
import { PIN_NAMES, parseTape } from './tapeFormat.js';
import { runTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAP = JSON.parse(readFileSync(join(HERE, '..', 'flashPanel', 'atlases', 'seedling-map.json'), 'utf8'));
const SRC = { delivered: sourceOf(deliveredMap(MAP)), 'no-walls': sourceOf(withoutLaneWalls(MAP)) };
const witness = (id) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'l16stairs-witness', `${id}.json`), 'utf8'));
const crossingsOf = (list) => list.map((c) => [c.from ?? c.from_level, c.to ?? c.to_level]);

describe('the game played every arm twice; the model replays its stream', () => {
    it.each(L16_STAIRS_ARMS.map((a) => [a.id, a]))('%s', (id, arm) => {
        const w = witness(id);
        const tape = parseTape({ ...l16StairsTape(arm, SRC[arm.room]), pins: [...PIN_NAMES] });
        expect(w).toMatchObject({ id, build: 'seedling_bot_ap_p4h', room: arm.room });
        expect(w.tape).toMatchObject({ inputs: tape.inputs, boot: tape.boot });
        expect(w.runs).toHaveLength(2);
        const model = runTape(tape, { levelSource: SRC[arm.room] });
        const upTo = arm.heldTo === 'first-hit' ? model.playerHits[0].t : w.ticks.length;
        expect(compactTicks(model.ticks).slice(0, upTo)).toEqual(w.ticks.slice(0, upTo));
        expect(crossingsOf(model.transitions)).toEqual(arm.crossings);
        for (const r of w.runs) {
            expect(r.mounted).toBe(r.set_id);
            expect(crossingsOf(r.crossings)).toEqual(arm.crossings);
            expect(r.sampled).toBe(w.ticks.length);
            // the game's own hit counter, tick by tick, against the model's
            const held = arm.heldTo === 'first-hit' ? 1 : Infinity;
            expect(r.hitRises.slice(0, held)).toEqual(model.playerHits.map((h) => h.t).slice(0, held));
            expect(r.hitRises.length > 0).toBe(arm.hit);
        }
        if (!arm.heldTo) expect(model.playerDeaths).toEqual([]);
    });
});

describe('what the walls do, and what they do not', () => {
    const hits = (id) => witness(id).runs[0].hitRises.length;
    it.each(['7-7', '6-7'])('standing on (%s): the arrows reach the tile only with the walls out AND the rocks above it broken', (tile) => {
        expect(hits(`stand-${tile}-no-walls-rocks-broken`)).toBeGreaterThan(0);
        expect(hits(`stand-${tile}-no-walls-rocks-whole`)).toBe(0);
        expect(hits(`stand-${tile}-delivered-rocks-broken`)).toBe(0);
        expect(hits(`stand-${tile}-delivered-rocks-whole`)).toBe(0);
    });
    it('the lane itself still fires at (7,3) until the rope is cut', () => {
        expect(hits('lane-armed')).toBeGreaterThan(0);
        expect(hits('lane-cut')).toBe(0);
    });
});

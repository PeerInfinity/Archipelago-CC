/**
 * ⛓ SEEDLING FIDELITY BOTRIDE — the Bot's own ride through Level 108 (`fidelityBotRide.js`) against the game: p4h, the vanilla
 * set, two fresh pages, `probe-seedling-podtrap.mjs --table=botride`. One plan from one start moment.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BOTRIDE_PAGE, BOTRIDE_SHAPES, BOTRIDE_WITNESS_DIR, botRideModel, botRideShape, compareBotRide } from './fidelityBotRide.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { parseTape } from './tapeFormat.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', BOTRIDE_WITNESS_DIR, `${name}.json`), 'utf8'));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));

describe('BOTRIDE — a ride the Bot planned, on the game', () => {
    it.each(BOTRIDE_SHAPES.map((s) => [s.name]))('%s: the plan played in the model is the game on every tick, unhurt, to the next room', (name) => {
        const rec = recording(name);
        const tape = botRideShape(name).tape();
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([BOTRIDE_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: tape.tick_count }, (_, i) => i + 1));
        const rows = botRideModel(tape, SETS.vanillaSource);
        expect(compareBotRide(rec, rows)).toEqual({ compared: tape.tick_count, missed: [], differ: {}, first: {} });
        expect(Math.max(...rec.samples.map((r) => r.hits))).toBe(0);
        expect([rec.stream[0][1], rec.stream.at(-1)[1]]).toEqual([108, 109]);
        // every one of the room's traps carried the player: the ride is in the recording
        const shut = new Set(rec.samples.flatMap((r) => r.bodies.filter((b) => b.anim === 'chomp').map((b) => `${b.x},${b.y}`)));
        expect(shut.size).toBe(new Set(rec.samples[0].bodies.map((b) => `${b.x},${b.y}`)).size);
    });
    it('the comparison is red for a plan with one key pressed a tick later, and names a tick without a sample', () => {
        const [rec, tape] = [recording('l108'), botRideShape('l108').tape()];
        const i = tape.inputs.findIndex((k) => k.key === 'down');
        const inputs = tape.inputs.map((k, n) => (n === i ? { ...k, from: k.from + 1 } : k));
        const other = compareBotRide(rec, botRideModel(parseTape({ ...tape, inputs }), SETS.vanillaSource));
        expect(other.differ.y[0]).toBe(tape.inputs[i].from + 1);
        const gap = { ...rec, samples: rec.samples.filter((s) => s.t !== 50) };
        expect(compareBotRide(gap, botRideModel(tape, SETS.vanillaSource))).toMatchObject({ compared: tape.tick_count - 1, missed: [50], differ: {} });
    });
});

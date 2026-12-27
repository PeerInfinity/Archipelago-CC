/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — the recordings of a lava trap's tongue ride (`fidelityLavaTongue.js`): p4g, vanilla
 * set, two fresh pages per shape, `probe-seedling-podtrap.mjs --table=lavatongue --record`. GAME ROWS ONLY: the model
 * steps no tongue, so no row here asks it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { l25Sets } from './fidelityL25ApItem.js';
import { LAVATONGUE_PAGE, LAVATONGUE_SHAPES, LAVATONGUE_WITNESS_DIR, lavaTongueShape } from './fidelityLavaTongue.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', LAVATONGUE_WITNESS_DIR, `${name}.json`), 'utf8'));
/** The ticks a trap holds the player: its mouth shut ("chomp") for more than one tick on end (a launch that misses is one). */
const pulls = (rec, trap) => {
    const ticks = rec.samples.filter((r) => r.bodies.some((b) => b.x === trap.x && b.y === trap.y && b.anim === 'chomp')).map((r) => r.t);
    const spans = [];
    for (const t of ticks) if (spans.at(-1)?.at(-1) === t - 1) spans.at(-1).push(t); else spans.push([t]);
    return spans.filter((s) => s.length > 1);
};
const place = (rec, t) => { const [, level, x, y] = rec.stream.find((r) => r[0] === t); return { level, x, y }; };
const hitsAt = (rec, t) => rec.samples.find((r) => r.t === t).hits;

describe('LAVATONGUE — the recordings', () => {
    const vanilla = l25Sets(join(HERE, '../../..')).vanilla.set_id;
    it.each(LAVATONGUE_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const tape = lavaTongueShape(name).tape();
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([LAVATONGUE_PAGE, vanilla, 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: tape.tick_count }, (_, i) => i + 1));
    });
    it.each([['ride'], ['held-keys']])('%s: one pull, over the pit and onto the trap, unhurt', (name) => {
        const rec = recording(name);
        const { trap } = lavaTongueShape(name);
        const held = pulls(rec, trap);
        expect(held.length).toBe(1);
        const [from, to] = [place(rec, held[0][0]), place(rec, held[0].at(-1))];
        expect(from.y).toBeLessThan(trap.y - 24);
        expect(to.y).toBeGreaterThan(trap.y - 8);
        expect(Math.max(...rec.samples.map((r) => r.hits))).toBe(0);
        expect(rec.samples.every((r) => r.input)).toBe(true);
    });
    it('beam-order: the second trap\'s pull is not hit, the third trap\'s is, while it holds the player', () => {
        const rec = recording('beam-order');
        const { trap } = lavaTongueShape('beam-order');
        const [second] = pulls(rec, trap);
        const [third] = pulls(rec, { x: trap.x, y: trap.y + 48 });
        expect(hitsAt(rec, second.at(-1))).toBe(0);
        expect([hitsAt(rec, third[0]), hitsAt(rec, third.at(-1))]).toEqual([0, 1]);
    });
    it.each(LAVATONGUE_SHAPES.filter((s) => /^l.*-ride$/.test(s.name)).map((s) => [s.name]))('%s: one pull, let go on the trap, alive in the same room', (name) => {
        const rec = recording(name);
        const { trap, boot } = lavaTongueShape(name);
        const held = pulls(rec, trap);
        expect(held.length).toBe(1);
        const end = place(rec, held[0].at(-1));
        expect(end.level).toBe(boot.level);
        expect(Math.hypot(end.x - trap.x, end.y - trap.y)).toBeLessThan(12);
        expect(place(rec, rec.tape.tick_count)).not.toEqual(place(rec, 0));
    });
    it.each(LAVATONGUE_SHAPES.filter((s) => /no-suit$/.test(s.name)).map((s) => [s.name]))('%s: the pull ends in a death, back at the room\'s start', (name) => {
        const rec = recording(name);
        const [held] = pulls(rec, lavaTongueShape(name).trap);
        expect(place(rec, held.at(-1) + 1)).toEqual(place(rec, 0));
    });
    it('crossing: each of the three traps pulls once, unhurt, and the player leaves by the far door', () => {
        const rec = recording('crossing');
        const { trap } = lavaTongueShape('crossing');
        expect([0, 48, 96].map((dy) => pulls(rec, { x: trap.x, y: trap.y + dy }).length)).toEqual([1, 1, 1]);
        expect(Math.max(...rec.samples.map((r) => r.hits))).toBe(0);
        expect(place(rec, rec.tape.tick_count).level).toBe(109);
    });
});

/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — the recordings of a lava trap's tongue ride (`fidelityLavaTongue.js`): p4g, vanilla
 * set, two fresh pages per shape, `probe-seedling-podtrap.mjs --table=lavatongue --record`; and the model against them with
 * `CONTACT_FIDELITY.lavaTrapTongue` ON and OFF, its copies (preview, rewind, digest), its answer for a solver and its
 * refusals.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { dangerVolumes, staticEnemyDanger } from './dangerMap.js';
import { freezeSource } from './fidelityFreezeGroup.js';
import { l25Sets } from './fidelityL25ApItem.js';
import {
    LAVATONGUE_KEY as KEY, LAVATONGUE_PAGE, LAVATONGUE_SHAPES, LAVATONGUE_WITNESS_DIR, compareLavaTongue, lavaTongueRun, lavaTongueShape,
    replayLavaTongue,
} from './fidelityLavaTongue.js';
import { tapeShape } from './fidelityPodTrap.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { heldKeysAt } from './tapeFormat.js';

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

const SETS = l25Sets(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const under = (on, fn) => withContactFidelity({ [KEY]: on }, fn);
/** Advance `run` along a shape's tape, from its own tick up to `to`. */
const walk = (run, s, to) => {
    const tape = s.tape();
    for (let t = run.ticksCompleted; t < to; t += 1) run.advance(heldKeysAt(tape, t));
    return run;
};
/** Level 77 from the start tile of `l77-ride`, with a tape of its own. */
const staged = (spec) => tapeShape('staged', null, { time: 1000, boot: lavaTongueShape('l77-ride').boot, ...spec }, 'lavatongue');
const eventOf = (rec, kind) => rec.events.find((e) => e.kind === kind).t;

describe('LAVATONGUE — the key', () => {
    it('is the last one, OFF, and its env name is in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.at(-1)).toBe(KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(false);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_LAVA_TRAP_TONGUE');
    });
});

describe('LAVATONGUE — both arms against the game', () => {
    it.each(LAVATONGUE_SHAPES.map((s) => [s.name, s]))('%s: ON is the game on every tick; OFF the player is not pulled', (name, s) => {
        const rec = recording(name);
        const on = replayLavaTongue(s, SRC, true);
        expect(on.error).toBeNull();
        expect(compareLavaTongue(rec, on.rows)).toEqual({ compared: s.tape().tick_count, player: [], hits: [], timer: [], held: [] });
        const [first] = pulls(rec, s.trap);
        expect(on.events[0]).toMatchObject({ t: first[0], kind: 'grab' });
        expect(on.events.at(-1).kind).toBe(name.endsWith('no-suit') ? 'kill' : 'release');
        const off = replayLavaTongue(s, SRC, false);
        expect(off.events).toEqual([]);
        expect(off.rows.every((r) => r.traps === null)).toBe(true);
        // `beam-order` boots inside a trap's box, which OFF bills as a contact it refuses
        if (off.error) expect(off.error).toMatchObject({ t: 1, message: expect.stringMatching(/standing inside lavatrap@/) });
        else expect(compareLavaTongue(rec, off.rows).player[0]).toBe(first[0] + 1);
    });
});

describe('LAVATONGUE — the copies of the run', () => {
    const s = lavaTongueShape('ride');
    const events = replayLavaTongue(s, SRC, true).events;
    const [grab, release] = [eventOf({ events }, 'grab'), eventOf({ events }, 'release')];
    it('a preview started before the grab, on it, in mid-pull and on the last held tick rides on as the run does', () => under(true, () => {
        const tape = s.tape();
        for (const from of [grab - 5, grab - 1, grab, grab + 3, release - 1, release]) {
            const run = walk(lavaTongueRun(s, SRC), s, from);
            const digest = run.stateDigest();
            const step = run.previewStepper();
            const seen = [];
            let st = { ...run.state };
            for (let t = from; t < release + 8; t += 1) {
                st = step(st, heldKeysAt(tape, t));
                seen.push([st.x, st.y, st.vx, st.vy, st.terrain]);
            }
            expect(run.stateDigest()).toBe(digest);
            const played = [];
            for (let t = from; t < release + 8; t += 1) {
                run.advance(heldKeysAt(tape, t));
                played.push([run.state.x, run.state.y, run.state.vx, run.state.vy, run.state.terrain]);
            }
            expect(seen).toEqual(played);
        }
    }));
    it('a preview of a grab without the suit is refused as a death, by the trap\'s name', () => under(true, () => {
        const bare = lavaTongueShape('no-suit');
        const run = walk(lavaTongueRun(bare, SRC), bare, grab - 1);
        const step = run.previewStepper();
        let st = { ...run.state };
        expect(() => { for (let t = grab - 1; t < release; t += 1) st = step(st, heldKeysAt(bare.tape(), t)); }).toThrow(/KILLED .*lavatrap@/);
    }));
    it('a run played again up to mid-pull has the same digest there and on every tick after', () => under(true, () => {
        const a = walk(lavaTongueRun(s, SRC), s, grab + 3);
        const b = walk(lavaTongueRun(s, SRC), s, grab + 3);
        for (let t = grab + 3; t < s.tape().tick_count; t += 1) {
            expect(b.stateDigest()).toBe(a.stateDigest());
            walk(a, s, t + 1);
            walk(b, s, t + 1);
        }
    }));
    it('the traps\' own state moves the digest\'s `visit`, and nothing else does it here', () => {
        const run = (on) => under(on, () => walk(lavaTongueRun(s, SRC), s, 10));
        const [on, off] = [run(true), run(false)];
        expect(on.state).toEqual(off.state);
        const [a, b] = under(true, () => [on.stateDigest({ parts: true }), off.stateDigest({ parts: true })]);
        expect(Object.keys(a.parts).filter((k) => a.parts[k] !== b.parts[k])).toEqual(['visit']);
    });
    it('a room without a trap holds no trap state, and its preview is the plain one', () => under(true, () => {
        const crossing = lavaTongueShape('crossing');
        const run = walk(lavaTongueRun(crossing, SRC), crossing, crossing.tape().tick_count);
        expect(run.level).toBe(recording('crossing').stream.at(-1)[1]);
        expect(run.entities('lavaTraps')).toEqual([]);
        const st = run.previewStepper()({ ...run.state }, new Set());
        expect(Object.getOwnPropertySymbols(st)).toEqual([]);
    }));
});

describe('LAVATONGUE — what a solver can ask', () => {
    it('which traps wait and hold, and the tick a hold ends on: the shape\'s own events', () => {
        const s = lavaTongueShape('crossing');
        const { rows, events } = replayLavaTongue(s, SRC, true);
        expect(rows[0].traps.map((t) => [t.waits, t.holds, t.holdEnds])).toEqual(rows[0].traps.map(() => [true, false, false]));
        expect(events.length).toBeGreaterThan(0);
        for (const e of events) {
            const at = (t) => rows[t].traps.find((q) => q.id === e.id);
            if (e.kind === 'grab') expect([at(e.t - 1).holds, at(e.t).holds, at(e.t).holdEnds]).toEqual([false, true, false]);
            else expect([at(e.t - 2).holdEnds, at(e.t - 1).holdEnds, at(e.t).holds, at(e.t).waits]).toEqual([false, true, false, true]);
        }
    });
    it('its body is no danger with the key ON, and one with it OFF', () => {
        const s = lavaTongueShape('ride');
        const run = lavaTongueRun(s, SRC);
        const box = { x: s.trap.x - 2, y: s.trap.y - 2, right: s.trap.x + 2, bottom: s.trap.y + 2 };
        const bodies = (on) => under(on, () => [...staticEnemyDanger(run, box), ...dangerVolumes(run)
            .filter((d) => d.kind === 'danger')].filter((d) => String((d.source ?? d).id ?? '').startsWith('lavatrap@')).length);
        expect(bodies(true)).toBe(0);
        expect(bodies(false)).toBeGreaterThan(0);
    });
});

describe('LAVATONGUE — refused by name', () => {
    const SUIT = ['darksuit'];
    const play = (s, source) => under(true, () => {
        const run = lavaTongueRun(s, source);
        let error = null;
        try { walk(run, s, s.tape().tick_count); } catch (e) { error = e; }
        return { error, events: run.tongueEvents };
    });
    it('a trap killed while it holds the player', () => {
        const shot = [[['primary'], 1], [[], 39]];
        const s = staged({ items: ['wand', ...SUIT], runs: [[['up'], 3], [[], 20], ...Array(5).fill(shot).flat(),
            [['up'], 8], [['up', 'primary'], 1], [['up'], 30]] });
        const { error, events } = play(s, freezeSource(SETS.vanilla, { stage: { level: 77, drop: ['lavarunner'], add: [] } }));
        expect(events.map((e) => e.kind)).toEqual(['grab']);
        expect(error).toMatchObject({ limit: 'lavatrap-killed-while-holding', bodies: ['lavatrap@96,192'] });
    });
    it.each([['a pickup with a text', 'feather', { tag: '5' }], ['a pickup without one', 'bosskey', { keyType: '1' }]])(
        'a freeze during a pull: %s on the way', (_, type, attrs) => {
            const s = staged({ items: SUIT, runs: [[[], 4], [['up'], 40], [[], 20]] });
            const source = freezeSource(SETS.vanilla, { stage: { level: 77, drop: [], add: [{ type, x: 96, y: 208, attrs }] } });
            const { error, events } = play(s, source);
            expect(events.map((e) => e.kind)).toEqual(['grab']);
            expect(error).toMatchObject({ limit: 'lavatrap-freeze-while-holding' });
        });
    it('the inventory menu stays shut from the trap\'s reach to the release; OFF it opens throughout', () => {
        const s = staged({ items: ['sword', 'fire', ...SUIT], runs: [[[], 4], [['up'], 20], [[], 20]] });
        const refusals = (on) => under(on, () => {
            const run = lavaTongueRun(s, SRC);
            return Array.from({ length: s.tape().tick_count }, (_, t) => { walk(run, s, t + 1); return run.inventoryRefusal; });
        });
        const on = refusals(true);
        const shut = on.map((why, t) => (why === null ? null : t + 1)).filter((t) => t !== null);
        const { events } = play(s, SRC);
        expect(new Set(shut.map((t) => on[t - 1])).size).toBe(1);
        expect(on[shut[0] - 1]).toMatch(/live lavaTraps/);
        expect(shut.at(-1)).toBe(eventOf({ events }, 'release') - 1);
        expect(shut[0]).toBeLessThan(eventOf({ events }, 'grab'));
        expect(refusals(false).slice(0, eventOf({ events }, 'grab')).every((why) => why === null)).toBe(true);
    });
});

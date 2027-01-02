/**
 * ⛓ SEEDLING FIDELITY LAVATONGUE — the recordings of a lava trap's tongue ride (`fidelityLavaTongue.js`): p4g, vanilla
 * set, two fresh pages per shape, `probe-seedling-podtrap.mjs --table=lavatongue --record`; and the model against them with
 * `CONTACT_FIDELITY.lavaTrapTongue` ON and OFF, its copies (preview, rewind, digest), its answer for a solver and its
 * refusals.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { dangerVolumes, staticEnemyDanger } from './dangerMap.js';
import { freezeSource } from './fidelityFreezeGroup.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import {
    LAVATONGUE_KEY as KEY, LAVATONGUE_PAGE, LAVATONGUE_SHAPES, LAVATONGUE_WITNESS_DIR, compareLavaTongue, lavaTongueRun, lavaTongueShape,
    menuHolds, replayLavaTongue,
} from './fidelityLavaTongue.js';
import { tapeShape } from './fidelityPodTrap.js';
import { contactKey } from './botDriverV2.js';
import { calmDashRoom, dashTouchesLavaTrapDisc, planSwordDash, previewWalk, strikePolicyFor } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { playerBoxAt } from './solverView.js';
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

const expectedId = recordedL25Ids(join(HERE, '../../..'));
describe('LAVATONGUE — the recordings', () => {
    it.each(LAVATONGUE_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const tape = lavaTongueShape(name).tape();
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([LAVATONGUE_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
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
    it('stands just before the FREEZETIMERS keys, ON, and its env name is in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.at(-10)).toBe(KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_LAVA_TRAP_TONGUE');
    });
});

describe('LAVATONGUE — both arms against the game', () => {
    it.each(LAVATONGUE_SHAPES.map((s) => [s.name, s]))('%s: ON is the game on every tick; OFF the player is not pulled', (name, s) => {
        const rec = recording(name);
        const on = replayLavaTongue(s, SRC, true, menuHolds(rec));
        expect(on.error).toBeNull();
        expect(compareLavaTongue(rec, on.rows)).toEqual({ compared: s.tape().tick_count, player: [], hits: [], timer: [], held: [] });
        const [first] = pulls(rec, s.trap);
        expect(on.events[0]).toMatchObject({ t: first[0], kind: 'grab' });
        expect(on.events.at(-1).kind).toBe(name === 'kill-held' ? 'trap-died' : name.endsWith('no-suit') ? 'kill' : 'release');
        const off = replayLavaTongue(s, SRC, false, menuHolds(rec));
        expect(off.events).toEqual([]);
        expect(off.rows.every((r) => r.traps === null)).toBe(true);
        // `beam-order` boots inside a trap's box, which OFF bills as a contact it refuses
        if (off.error) expect(off.error).toMatchObject({ t: 1, message: expect.stringMatching(/standing inside lavatrap@/) });
        else expect(compareLavaTongue(rec, off.rows).player[0]).toBe(first[0] + 1);
    });
    // `beam-order` boots inside a trap's box, which OFF refuses as a contact (above)
    it.each(LAVATONGUE_SHAPES.filter((s) => s.name !== 'beam-order').map((s) => [s.name, s]))(
        '%s: OFF, as before the key, a room\'s traps do nothing: the player is on every tick where the same room without them puts them', (name, s) => {
            const without = (level) => {
                const room = SRC(level);
                return { ...room, entities: room.entities.filter((e) => e.type !== 'lavatrap') };
            };
            const holds = menuHolds(recording(name));
            const place = ({ rows, error }) => ({ error, rows: rows.map(({ traps, ...at }) => at) });
            const bare = place(replayLavaTongue(s, without, false, holds));
            expect(bare).toMatchObject({ error: null, rows: { length: s.tape().tick_count + 1 } });
            expect(place(replayLavaTongue(s, SRC, false, holds))).toEqual(bare);
            expect(place(replayLavaTongue(s, SRC, true, holds))).not.toEqual(bare);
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
    it('a death by the tongue leaves nothing off the ground: after the restart a step onto a pit falls, as in a fresh run', () => under(true, () => {
        const bare = lavaTongueShape('no-suit');
        /** Up from the boot place, off the floor's edge and out of every trap's reach, until the next death. */
        const upToTheDeath = (run) => {
            const [before, rows] = [run.playerDeaths.length, []];
            for (let t = 0; t < 120 && run.playerDeaths.length === before; t += 1) {
                run.advance(new Set(['up']));
                rows.push([run.state.x, run.state.y, run.state.terrain]);
            }
            return rows;
        };
        const run = lavaTongueRun(bare, SRC);
        const start = [run.state.x, run.state.y];
        for (let t = 0; t < bare.tape().tick_count && run.playerDeaths.length === 0; t += 1) run.advance(heldKeysAt(bare.tape(), t));
        expect(run.playerDeaths.map((d) => d.source)).toEqual(['lavatrap']);
        expect([run.state.x, run.state.y]).toEqual(start);
        expect(run.state.onGround).not.toBe(false);
        const after = upToTheDeath(run);
        expect(run.playerDeaths.map((d) => d.source)).toEqual(['lavatrap', 'pit']);
        const fresh = lavaTongueRun(bare, SRC);
        expect(after).toEqual(upToTheDeath(fresh));
        expect(fresh.playerDeaths.map((d) => d.source)).toEqual(['pit']);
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
    it('the traps\' own state is the digest\'s part `tongue`, and no other part moves', () => {
        const run = (on) => under(on, () => walk(lavaTongueRun(s, SRC), s, 10));
        const [on, off] = [run(true), run(false)];
        expect(on.state).toEqual(off.state);
        const [a, b] = under(true, () => [on.stateDigest({ parts: true }), off.stateDigest({ parts: true })]);
        expect(Object.keys(a.parts).filter((k) => a.parts[k] !== b.parts[k])).toEqual(['tongue']);
        expect(Object.keys(b.parts)).not.toContain('tongue');
    });
    it('with the key OFF a room with traps has no part `tongue`, on any tick; with it ON neither has a run that met no trap', () => {
        const names = (run) => Object.keys(run.stateDigest({ parts: true }).parts);
        const plain = ['staging', 'place', 'clock', 'player', 'persist', 'visit', 'globals'];
        under(false, () => {
            const run = lavaTongueRun(s, SRC);
            for (let t = 0; t <= release; t += 1) { walk(run, s, t); expect(names(run)).toEqual(plain); }
        });
        under(true, () => {
            const away = tapeShape('plain', null, { time: 1000, boot: { level: 109, x: 16, y: 32 }, items: ['sword'], runs: [[[], 12]] }, 'lavatongue');
            expect(names(walk(lavaTongueRun(away, SRC), away, 12))).toEqual(plain);
            // asking about the traps before the first tick builds nothing
            const unstepped = lavaTongueRun(s, SRC);
            unstepped.entities('lavaTraps');
            unstepped.previewStepper()({ ...unstepped.state }, new Set());
            expect(names(unstepped)).toEqual(plain);
            expect(names(walk(unstepped, s, 1))).toContain('tongue');
        });
    });
    it('each field of a trap\'s row, and the mark off the ground with its level, moves `tongue` alone', () => under(true, () => {
        const kill = lavaTongueShape('kill-held');
        const died = replayLavaTongue(kill, SRC, true, menuHolds(recording(kill.name))).events.find((e) => e.kind === 'trap-died');
        // the run's own two maps, seen as it writes them: rows by trap id, and a trap's id by level
        const [rowsOf, marks] = [new Set(), new Set()];
        const set = Map.prototype.set;
        const spy = vi.spyOn(Map.prototype, 'set').mockImplementation(function seen(k, v) {
            if (v instanceof Map && [...v.values()][0]?.attached !== undefined) rowsOf.add(this);
            if (typeof k === 'number' && typeof v === 'string' && v.startsWith('lavatrap@')) marks.add(this);
            return set.call(this, k, v);
        });
        let run;
        try { run = walk(lavaTongueRun(kill, SRC), kill, died.t); } finally { spy.mockRestore(); }
        expect([rowsOf.size, marks.size]).toEqual([1, 1]);
        const [[tongues], [off]] = [[...rowsOf], [...marks]];
        const before = run.stateDigest({ parts: true });
        const moved = () => {
            const { digest, parts } = run.stateDigest({ parts: true });
            return [digest !== before.digest, Object.keys(parts).filter((k) => parts[k] !== before.parts[k])];
        };
        const only = [true, ['tongue']];
        for (const row of tongues.get(run.level).values()) {
            for (const [k, v] of Object.entries(row)) {
                row[k] = typeof v === 'boolean' ? !v : typeof v === 'number' ? v + 1 : `${v}!`;
                expect([row.id, k, moved()]).toEqual([row.id, k, only]);
                row[k] = v;
            }
        }
        const mark = off.get(run.level);
        off.delete(run.level);
        expect(moved()).toEqual(only);
        off.set(run.level + 1, mark);
        expect(moved()).toEqual(only);
        off.delete(run.level + 1);
        off.set(run.level, `${mark}!`);
        expect(moved()).toEqual(only);
        off.set(run.level, mark);
        expect(moved()).toEqual([false, []]);
    }));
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

describe('LAVATONGUE — a dash is not planned through a trap\'s keep-out disc', () => {
    /** Up past L77's trap from `l77-ride`'s start: the undashed walk stays outside the disc, and every dash that shortens it does not. */
    const WPS = [{ x: 56, y: 176 }];
    const atStart = () => lavaTongueRun(staged({ items: ['sword', 'darksuit'], runs: [[[], 1]] }), SRC);
    const plan = (run, contacts) => planSwordDash(run, WPS, { tolerance: 4, certify: () => null, contacts });
    const onDisc = (run, x, y) => run.world.avoidVolumesAt(playerBoxAt(x, y), { x, y }).filter((h) => h.blocker.tag === 'lavatrap');
    const kinds = (d) => new Set(d.candidates.map((c) => (c.certified ? 'certified' : c.kind)));

    it('ON, a dash whose forecast touches the disc is refused under its own name; OFF, that reason is never given', () => {
        const on = under(true, () => plan(atStart(), new Set()));
        expect(on.plan).toBeNull();
        expect(kinds(on)).toContain('lava-trap-disc');
        expect(under(true, () => dashTouchesLavaTrapDisc(atStart(), previewWalk(atStart(), WPS, 4).samples))).toBeNull();
        expect(on.candidates.find((c) => c.kind === 'lava-trap-disc').why).toMatch(/lavatrap@96,192's keep-out disc/);
        expect(kinds(under(false, () => plan(atStart(), new Set())))).not.toContain('lava-trap-disc');
    });
    it('a walk allowed to touch the trap keeps its dash, and that walk does enter the disc', () => under(true, () => {
        const run = atStart();
        const [trap] = onDisc(run, 104, 200);
        const allowed = new Set([contactKey(trap)]);
        const d = plan(run, allowed);
        expect(d.plan).not.toBeNull();
        const { samples } = previewWalk(run, WPS, 4, { strike: strikePolicyFor(run, { dashPlan: d.plan }) });
        const first = samples.find((q) => onDisc(run, q.x, q.y).length > 0);
        expect(dashTouchesLavaTrapDisc(run, samples, new Set())).toEqual({ tick: first.tick, x: first.x, y: first.y, id: 'lavatrap@96,192' });
        expect(dashTouchesLavaTrapDisc(run, samples, allowed)).toBeNull();
        expect(under(false, () => dashTouchesLavaTrapDisc(run, samples, new Set()))).toBeNull();
    }));
    it('a preview gone on from a snapshot taken past the disc still shows its touch before it, and a trap room is never asked so', () => under(true, () => {
        const run = atStart();
        const [trap] = onDisc(run, 104, 200);
        const { plan: dashPlan } = plan(run, new Set([contactKey(trap)]));
        const from = (resume) => previewWalk(run, WPS, 4, { resume,
            strike: strikePolicyFor(run, { dashPlan, resume: resume?.from?.policy ?? null }) }).samples;
        const whole = from(null);
        const touch = dashTouchesLavaTrapDisc(run, whole);
        const taking = { from: null, at: touch.tick - run.ticksCompleted + 5, taken: null };
        from(taking);
        expect(taking.taken.samples.at(-1).tick).toBeGreaterThan(touch.tick);
        const resumed = from({ from: taking.taken, at: -1, taken: null });
        expect(resumed.map((q) => [q.tick, q.x, q.y])).toEqual(whole.map((q) => [q.tick, q.x, q.y]));
        expect(dashTouchesLavaTrapDisc(run, resumed)).toEqual(touch);
        expect(calmDashRoom(run)).toBe(false);
    }));
});

describe('LAVATONGUE — refused by name', () => {
    const SUIT = ['darksuit'];
    const play = (s, source) => under(true, () => {
        const run = lavaTongueRun(s, source);
        let error = null;
        try { walk(run, s, s.tape().tick_count); } catch (e) { error = e; }
        return { error, events: run.tongueEvents };
    });
    it.each([['a pickup with a text', 'feather', { tag: '5' }], ['a pickup without one', 'bosskey', { keyType: '1' }]])(
        'a freeze during a pull: %s on the way', (_, type, attrs) => {
            const s = staged({ items: SUIT, runs: [[[], 4], [['up'], 40], [[], 20]] });
            const source = freezeSource(SETS.vanilla, { stage: { level: 77, drop: [], add: [{ type, x: 96, y: 208, attrs }] } });
            const { error, events } = play(s, source);
            expect(events.map((e) => e.kind)).toEqual(['grab']);
            expect(error).toMatchObject({ limit: 'lavatrap-freeze-while-holding' });
        });
    it('the inventory menu opens on every tick with the suit; without it, not from the trap\'s reach to the death', () => {
        const refusals = (suit) => under(true, () => {
            const run = lavaTongueRun(staged({ items: ['sword', 'fire', ...suit], runs: [[[], 4], [['up'], 20], [[], 20]] }), SRC);
            const s = lavaTongueShape('l77-ride');
            const why = Array.from({ length: s.tape().tick_count }, (_, t) => { walk(run, s, t + 1); return run.inventoryRefusal; });
            return { why, events: run.tongueEvents };
        });
        const suited = refusals(SUIT);
        expect(suited.events.map((e) => e.kind)).toEqual(['grab', 'release']);
        expect(suited.why.every((w) => w === null)).toBe(true);
        const bare = refusals([]);
        const [grab, kill] = [eventOf(bare, 'grab'), eventOf(bare, 'kill')];
        for (let t = grab - 1; t < kill; t += 1) expect(bare.why[t - 1]).toMatch(/live lavaTraps/);
        expect(bare.why[0]).toBeNull();
    });
    it('behind the menu, a trap that takes a player whose fall has started', () => under(true, () => {
        const s = lavaTongueShape('kill-held');
        const second = recordedEvents(s).filter((e) => e.kind === 'grab')[1].t;
        const stops = [];
        for (let at = second - 14; at < second; at += 1) {
            const run = walk(lavaTongueRun(armed(s), SRC), s, at);
            try { run.inventoryHold(40); } catch (e) { stops.push(e.limit ?? e.message); }
        }
        expect(stops).toEqual(['lavatrap-takes-falling-player']);
    }));
});

/** The shape with a sword and fire too, so the menu opens. The tape's keys stay its own. */
const armed = (s) => tapeShape(s.name, null, { time: s.time ?? 1000, boot: s.boot, runs: s.runs, items: ['sword', 'fire', ...(s.items ?? [])] }, 'lavatongue');
const recordedEvents = (s) => replayLavaTongue(s, SRC, true).events;

describe('LAVATONGUE — a trap killed while it holds the player', () => {
    const s = lavaTongueShape('kill-held');
    const { events, rows } = replayLavaTongue(s, SRC, true);
    const [died, again] = events.filter((e) => e.kind === 'trap-died');
    const release = eventOf({ events }, 'release');
    const pitDeath = rows.findIndex((r, t) => t > release && r.level === 108 && r.x === rows[0].x && r.y === rows[0].y);
    const offAt = (run) => run.offGroundSince;
    it('off the ground from the kill to the release by another trap, over pits and floor alike; then the next pit takes the player', () => under(true, () => {
        const run = lavaTongueRun(s, SRC);
        const [off, terrain, falls] = [[], new Set(), []];
        for (let t = 1; t <= pitDeath; t += 1) {
            walk(run, s, t);
            if (offAt(run) !== null) { off.push(t); terrain.add(run.state.terrain); if (run.state.fall) falls.push(t); }
        }
        expect(off).toEqual(Array.from({ length: release - died.t }, (_, i) => died.t + i));
        expect(terrain.has(6)).toBe(true);
        expect(terrain.size).toBeGreaterThan(1);
        expect(falls).toEqual([]);
        expect(run.playerDeaths.map((d) => d.source)).toEqual(['pit']);
    }));
    it.each([['the killed trap updates last', false], ['the killed trap updates first', true]])(
        'two traps hold, one is killed on the tick the other lets go: the release stands (%s)', (_, flip) => under(true, () => {
            const traps = [{ type: 'lavatrap', x: 96, y: 192, attrs: {} }, { type: 'lavatrap', x: 84, y: 200, attrs: {} }];
            const add = flip ? [traps[1], traps[0]] : traps;
            const source = freezeSource(SETS.vanilla, { stage: { level: 77, drop: ['lavarunner', 'lavatrap'], add } });
            const two = staged({ items: ['wand', 'darksuit'], runs: [[['up'], 3], [[], 6], ...Array(5).fill([[['primary'], 1], [[], 33]]).flat(),
                [['up'], 3], [['up', 'primary'], 1], [['up'], 17], [[], 12]] });
            const run = lavaTongueRun(two, source);
            expect(run.entities('lavaTraps').map((t) => t.id).indexOf('lavatrap@96,192')).toBe(flip ? 0 : 1);
            walk(run, two, two.tape().tick_count - 12);
            const at = run.tongueEvents.find((e) => e.kind === 'trap-died').t;
            expect(run.tongueEvents.filter((e) => e.t === at).map((e) => [e.kind, e.id])).toEqual([
                ['trap-died', 'lavatrap@96,192'], ['release', 'lavatrap@84,200']]);
            expect(offAt(run)).toBeNull();
            const step = run.previewStepper();
            const [seen, played] = [[], []];
            let st = { ...run.state };
            for (let t = run.ticksCompleted, i = 0; i < 12; i += 1) { st = step(st, heldKeysAt(two.tape(), t + i)); seen.push([st.x, st.y, st.terrain, st.hazard]); }
            for (let i = 0; i < 12; i += 1) { walk(run, two, run.ticksCompleted + 1); played.push([run.state.x, run.state.y, run.state.terrain, run.state.hazard]); }
            expect(seen).toEqual(played);
        }));
    it('a new room puts the player back on the ground', () => under(true, () => {
        const run = lavaTongueRun(s, SRC);
        const door = rows.findIndex((r) => r.level === 107);
        walk(run, s, door - 1);
        expect(offAt(run)).toBe(again.id);
        walk(run, s, door);
        expect([run.level, offAt(run)]).toEqual([107, null]);
    }));
    it('so does a death (from the source): without the suit the second trap kills, and the first is alive again', () => under(true, () => {
        const bare = tapeShape(s.name, null, { time: s.time, boot: s.boot, runs: s.runs, items: ['wand'] }, 'lavatongue');
        const run = lavaTongueRun(bare, SRC);
        const alive = () => run.entities('lavaTraps').some((t) => t.id === died.id);
        walk(run, s, release - 1);
        expect([offAt(run), alive()]).toEqual([died.id, false]);
        walk(run, s, release + 1);
        expect(run.playerDeaths.map((d) => d.source)).toEqual(['lavatrap']);
        expect([offAt(run), alive()]).toEqual([null, true]);
    }));
    it('the killed trap is back after the restart, and can be killed again', () => under(true, () => {
        const run = walk(lavaTongueRun(s, SRC), s, pitDeath - 1);
        const ids = () => run.entities('lavaTraps').map((t) => t.id);
        expect(ids()).not.toContain(died.id);
        walk(run, s, pitDeath);
        expect(ids()).toContain(died.id);
        expect(again.id).toBe(died.id);
        walk(run, s, again.t);
        expect(ids()).not.toContain(died.id);
    }));
    it('a preview started on any tick from the kill on walks over the pits as the run does', () => under(true, () => {
        const tape = s.tape();
        for (let from = died.t; from < release + 4; from += 9) {
            const run = walk(lavaTongueRun(s, SRC), s, from);
            const digest = run.stateDigest();
            const step = run.previewStepper();
            const [seen, played] = [[], []];
            const last = Math.min(from + 45, pitDeath - 1);
            let st = { ...run.state };
            for (let t = from; t < last; t += 1) { st = step(st, heldKeysAt(tape, t)); seen.push([st.x, st.y, st.vx, st.vy, st.terrain, Boolean(st.fall)]); }
            expect(run.stateDigest()).toBe(digest);
            for (let t = from; t < last; t += 1) {
                run.advance(heldKeysAt(tape, t));
                played.push([run.state.x, run.state.y, run.state.vx, run.state.vy, run.state.terrain, Boolean(run.state.fall)]);
            }
            expect([from, seen]).toEqual([from, played]);
        }
    }));
    it('a run played again to a tick after the kill has the same digest, and the mark is part of it', () => under(true, () => {
        const [a, b] = [0, 1].map(() => walk(lavaTongueRun(s, SRC), s, died.t + 3));
        expect(b.stateDigest()).toBe(a.stateDigest());
        const at = (t) => walk(lavaTongueRun(s, SRC), s, t).stateDigest({ parts: true }).parts.tongue;
        expect(at(died.t)).not.toBe(at(died.t - 1));
    }));
});

describe('LAVATONGUE — behind the open menu', () => {
    const s = lavaTongueShape('menu-held');
    it('a menu opened in reach before the grab: let go over a pit, on the ground, the player does not fall and slides off it', () => under(true, () => {
        const run = lavaTongueRun(s, SRC);
        const holds = menuHolds(recording(s.name));
        const after = [];
        for (let t = 0; t < s.tape().tick_count; t += 1) {
            run.advance(heldKeysAt(s.tape(), t));
            const k = s.menus.findIndex((m) => m.at === t);
            if (k >= 0) run.inventoryHold(holds[k]);
            if (t >= s.menus[1].at) after.push([run.state.terrain, run.offGroundSince, Boolean(run.state.fall), run.state.onGround === false]);
        }
        expect(after[0]).toEqual([6, null, false, false]);
        expect(after.slice(1).every(([, off, fall, held]) => off === null && !fall && !held)).toBe(true);
        expect(after.at(-1)[0]).not.toBe(6);
        expect(run.playerDeaths.filter((d) => d.t > s.menus[1].at)).toEqual([]);
    }));
    it('in a room without a lava trap the menu is the same with the key ON and OFF', () => {
        const spec = tapeShape('plain', null, { time: 1000, boot: { level: 109, x: 16, y: 32 }, items: ['sword', 'fire'],
            runs: [[['left'], 6], [[], 12]] }, 'lavatongue');
        const play = (on) => under(on, () => {
            const run = lavaTongueRun(spec, SRC);
            const out = [];
            for (let t = 0; t < spec.tape().tick_count; t += 1) {
                run.advance(heldKeysAt(spec.tape(), t));
                if (t === 3) run.inventoryHold(25);
                const { globals, ...parts } = run.stateDigest({ parts: true }).parts;
                out.push([run.state.x, run.state.y, run.gameTimeAt?.(run.ticksCompleted) ?? null, parts]);
            }
            return out;
        });
        expect(play(true)).toEqual(play(false));
    });
});

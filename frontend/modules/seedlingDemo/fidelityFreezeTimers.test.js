/**
 * ⛓ SEEDLING FIDELITY FREEZETIMERS — the player's hit timer, ice freeze and sword window through a freeze, against the game
 * (⚖ the maintainer 2026-12-27: "Record, then model, OFF"; ON by default since ⚖ 2026-12-31, "Repair page mistake, then on").
 *
 * GAME ROWS: `fixtures/freezetimers-witness/` (p4g, two fresh pages per shape, `probe-seedling-freezegroup.mjs
 * --group=timers`), both arms of each key. PREVIEW ROWS: a preview started on any tick walks as the run does. SOURCE ROWS:
 * the Ghost Sword, a dash in flight and a pickup with a text have no recording; the game's source is all they rest on.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { FREEZEGROUP_PAGE, freezeSet, freezeSource, freezeTape, replayFreeze } from './fidelityFreezeGroup.js';
import { FREEZETIMERS_KEYS, FREEZETIMERS_SHAPES, FREEZETIMERS_WITNESSES, FREEZETIMERS_WITNESS_DIR, freezeTimerDiffers, freezeTimerShape, timerKeys } from './fidelityFreezeTimers.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { calmDashRoom, planSwordDash, previewWalk, withDashCalmLeg, withDashResume } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { STRIKE_PRESS } from './strikePolicy.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { vanilla: VANILLA } = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', FREEZETIMERS_WITNESS_DIR, `${name}.json`), 'utf8'));
const replay = (s, over) => replayFreeze(s, freezeSource(VANILLA, s), over);
/** A run of the shape's tape, advanced `n` ticks. */
const runTo = (s, n) => {
    const tape = s.tape();
    const run = createRunForStaging(stagingFromTape(tape), freezeSource(VANILLA, s), { capabilities: P4G_CAPABILITIES });
    for (let t = 0; t < n; t += 1) run.advance(heldKeysAt(tape, t));
    return run;
};
const at = ({ x, y }) => [x, y];

describe('FREEZETIMERS — the keys', () => {
    it('stand together before `arrowTrapBlockLag`, ON, and their env names are in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf(FREEZETIMERS_KEYS[0]))).toEqual([...FREEZETIMERS_KEYS, 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']);
        for (const k of FREEZETIMERS_KEYS) {
            expect(CONTACT_FIDELITY_DEFAULTS[k], k).toBe(true);
            expect(SOLVER_ENV_NAMES).toContain(`SEEDLING_${k.replace(/([A-Z])/g, '_$1').toUpperCase()}`);
        }
        expect(new Set(FREEZETIMERS_WITNESSES.map((w) => w.key))).toEqual(new Set(FREEZETIMERS_KEYS));
        expect(new Set(FREEZETIMERS_WITNESSES.map((w) => w.name))).toEqual(new Set(FREEZETIMERS_SHAPES.map((s) => s.name)));
    });
});

describe('FREEZETIMERS — the recordings', () => {
    it.each(FREEZETIMERS_SHAPES.map((s) => [s.name, s]))('%s: this shape on this set, whole, and its runs agree', (_, s) => {
        const rec = recording(s.name);
        const tape = s.tape();
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(tape));
        expect([rec.page, rec.set_id, rec.runsAgree]).toEqual([FREEZEGROUP_PAGE, s.embedded ? null : expectedId('vanilla', rec.set_id, rec.stream, (set) => freezeSet(set, s)), true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: tape.tick_count }, (_x, i) => i + 1));
    });
    it('a swing in flight: the game spends its other hit tests inside the freeze, and the next press swings anew', () => {
        const tests = recording('timer-swing-inflight').samples.map((r) => r.slash.tests);
        const { starts } = replay(freezeTimerShape('timer-swing-inflight'), timerKeys(true));
        const [touched] = starts;
        expect(tests[touched - 1] - tests[touched - 2]).toBeGreaterThan(1);
        expect(tests[touched]).toBe(tests[touched - 1]);
        expect(tests.at(-1)).toBeGreaterThan(tests[touched]);
    });
});

describe('FREEZETIMERS — both arms against the game', () => {
    it.each(FREEZETIMERS_WITNESSES.map((w) => [w.name, w.key, w]))('%s: ON is the game at every tick; without `%s` its gap is back', (_, key, w) => {
        const rec = recording(w.name);
        const differs = (over) => freezeTimerDiffers(w, rec, replay(w.shape, over).rows);
        expect(differs(timerKeys(true))).toEqual(w.on);
        expect(differs(timerKeys(true, key))).toEqual(w.off);
    });
    it('the Puncher that steers on through the pickup differs in its velocity alone', () => {
        const s = freezeTimerShape('timer-hit-textless');
        const { rows } = replay(s, timerKeys(true));
        for (const g of recording(s.name).samples) {
            const [game, model] = [g.bodies, rows[g.t].bodies].map((l) => l.filter((b) => b.cls === 'Puncher')
                .map((b) => [b.x, b.y, b.hits, b.timer]));
            expect([g.t, model]).toEqual([g.t, game]);
        }
    });
});

describe('FREEZETIMERS — a preview and the run it previews', () => {
    const SPAN = 40;
    const both = (name, on, play) => withContactFidelity(timerKeys(on), () => {
        const s = freezeTimerShape(name);
        const run = runTo(s, 0);
        const drive = [at(run.state)];
        const start = [];
        for (let t = 0; t < SPAN; t += 1) {
            run.advance(heldKeysAt(s.tape(), t));
            drive.push(at(run.state));
        }
        const [touched] = run.ceremonyStarts.map((c) => c.t + 1);
        for (let n = 0; n <= SPAN / 2; n += 1) start.push([n, play(s, runTo(s, n), n).map(at), drive.slice(n)]);
        return { start, touched, drive };
    });
    /** The run's own stepper under the tape's keys. */
    const stepped = (s, run, n) => {
        const step = run.previewStepper();
        const out = [{ ...run.state }];
        for (let t = n; t < SPAN; t += 1) out.push(step(out.at(-1), heldKeysAt(s.tape(), t)));
        return out;
    };
    /** A policy that holds and presses exactly what the tape does (a dwell tail has no walk keys of its own). */
    const typing = (tape) => {
        const down = (t) => t >= 0 && heldKeysAt(tape, t).has('primary');
        return { decide: (_st, _bodies, t) => ({ held: new Set(heldKeysAt(tape, t)), decision: down(t) && !down(t - 1) ? STRIKE_PRESS : 'none' }) };
    };
    /** `previewWalk` under the tape's keys. */
    const walked = (s, run, n) => previewWalk(run, [], 0, { strike: typing(s.tape()), standFor: SPAN - n + 1 }).samples;
    it.each([['timer-hit-textless', stepped], ['timer-ice-textless', stepped], ['timer-sword-textless', walked], ['timer-swing-inflight', walked]])(
        '%s: a preview begun on any tick after the hit walks as the run does, ON', (name, play) => {
            const { start, touched } = both(name, true, play);
            const hit = replay(freezeTimerShape(name), timerKeys(true)).rows.findIndex((r) => r.timer > 0);
            const asked = start.filter(([n]) => n >= Math.max(hit, 0));
            expect(asked.some(([n]) => n < touched)).toBe(true);
            for (const [n, preview, drive] of asked) expect([n, preview.slice(0, drive.length)]).toEqual([n, drive]);
        });
    /** A policy that presses what the tape presses, over the walk's own keys. */
    const pressing = (tape) => {
        const down = (t) => t >= 0 && heldKeysAt(tape, t).has('primary');
        return { decide: (_st, _bodies, t, walk) => ({ held: new Set([...walk, ...(down(t) ? ['primary'] : [])]),
            decision: down(t) && !down(t - 1) ? STRIKE_PRESS : 'none' }) };
    };
    it.each([['walking to a waypoint', null], ['stalled on the tick the pickup is met', 2]])(
        'a preview %s meets the freeze as a run under the same keys does', (_, lead) => {
            const s = freezeTimerShape('timer-swing-inflight');
            const tape = s.tape();
            withContactFidelity(timerKeys(true), () => {
                const [touched] = replay(s, timerKeys(true)).starts;
                for (let n = 0; n < touched - 1; n += 1) {
                    const from = runTo(s, n);
                    const stall = lead === null ? null : { at: Math.max(touched - lead - n, 0), ticks: lead + 2 };
                    const walk = previewWalk(from, [{ x: from.state.x, y: from.state.y - SPAN }], 1, { strike: pressing(tape), stall });
                    const met = walk.samples.find((q) => q.tick === touched);
                    expect([n, met.phase ?? null]).toEqual([n, stall ? 'stall' : null]);
                    const run = runTo(s, n);
                    const drive = [];
                    for (const q of walk.samples) {
                        drive.push(at(run.state));
                        run.advance(q.held);
                    }
                    expect([n, walk.samples.map(at)]).toEqual([n, drive]);
                    expect([n, run.ceremonyStarts.length]).toEqual([n, 1]);
                }
            });
        });
    /** `v` as text, its symbol keys too: a preview's hit timer, ice freeze and tongues ride its states on symbols. */
    const whole = (v) => JSON.stringify(v, (_, o) => (o && typeof o === 'object' && !Array.isArray(o)
        ? { ...(o instanceof Map || o instanceof Set ? { all: [...o] } : o), ...Object.fromEntries(Object.getOwnPropertySymbols(o).map((k) => [String(k), o[k]])) } : o));
    const keyAt = (y) => ({ type: 'bosskey', x: 112, y, attrs: { keyType: '1' } });
    const changed = (name, change) => {
        const s = { ...freezeTimerShape(name), ...change };
        return { ...s, tape: () => freezeTape(s, name) };
    };
    const [UP, SWING] = [(n) => [['up'], n], [['up', 'primary'], 1]];
    const inflight = freezeTimerShape('timer-swing-inflight');
    /** Previews of `s` from tick `n` under the tape's keys, every tick of each written down as the preview had it. */
    const resumable = (s, n, length = SPAN) => {
        const tape = s.tape();
        const real = runTo(s, n);
        let log = null;
        const run = new Proxy(real, { get: (t, k) => (k !== 'previewStepper' ? t[k] : () => {
            const step = t.previewStepper();
            const { freezeCursor } = step;
            const told = (st, held, o) => {
                const next = step(st, held, o);
                log.at(-1).next = whole(next);
                return next;
            };
            return freezeCursor === undefined ? told : Object.assign(told, { freezeCursor: (memory) => {
                const cursor = freezeCursor(memory);
                return Object.assign((at) => {
                    const met = cursor(at);
                    log.push({ met });
                    return met;
                }, { memory: cursor.memory });
            } });
        }) });
        const strike = { ...typing(tape), snapshot: () => null };
        const decide = (st, bodies, t, walk, more) => {
            if (log.at(-1) === undefined || 'swing' in log.at(-1)) log.push({ met: false }); // the key OFF: nobody asks
            Object.assign(log.at(-1), { t, swing: whole(more.slash) });
            return typing(tape).decide(st, bodies, t);
        };
        const walk = (from = null, at = -1) => {
            log = [];
            const resume = { from, at, taken: null };
            const w = previewWalk(run, [{ x: -9999, y: -9999 }], 0, { strike: { ...strike, decide }, resume,
                stopWhen: (q) => q.tick - real.ticksCompleted >= length });
            return { ticks: log.filter((r) => 'swing' in r).map((r) => whole(r)), met: log.filter((r) => r.met).map((r) => r.t),
                samples: w.samples.map((q) => whole(q)), end: whole([w.truncated, w.plannedStruck]), taken: resume.taken };
        };
        return { start: real.ticksCompleted, walk };
    };
    const RESUMED = [
        ['a pickup, a swing in flight', () => inflight, 0, 1],
        ['a pickup, a dash window open', () => freezeTimerShape('timer-sword-textless'), 0, 1],
        ['two pickups, a swing into each', () => changed('timer-swing-inflight', { stage: { ...inflight.stage, add: [keyAt(128), keyAt(104)] },
            runs: [UP(12), SWING, UP(3), SWING, UP(6), SWING, UP(2), SWING, UP(25)] }), 0, 2],
        ['a dash in flight', () => changed('timer-swing-inflight', { runs: [UP(6), SWING, UP(6), SWING, UP(2), SWING, UP(25)] }), 0, 1],
        ['a falling rock\'s button', () => freezeTimerShape('timer-sword-rock'), 0, 1],
        // L25's drills and wall flyers have no copy: with them in the room no snapshot is taken at all
        ['a chest\'s seal piece, the shield up among Bobs', () => changed('timer-sword-chest', { embedded: false, items: ['sword', 'shield'],
            stage: { level: 25, drop: ['drill', 'wallflyer'], add: [] } }), 'chest', 1],
        ['a hit timer running', () => changed('timer-hit-textless', { items: ['sword'] }), 'hit', 1],
        ['an ice freeze running: the preview starts in it', () => changed('timer-ice-textless', { items: ['sword'] }), 'hit', 1],
    ];
    it.each(RESUMED)('a preview resumed at any tick is the preview played whole, `freezeSwordWindow` ON and OFF: %s', (_, shape, begin, freezes) => {
        const s = shape();
        for (const on of [true, false]) {
            withContactFidelity(timerKeys(on), () => {
                const n = begin === 'chest' ? runTo(s, SPAN).chestOpens[0].t
                    : begin === 'hit' ? replay(s, timerKeys(on)).rows.findIndex((r) => r.timer > 0) : begin;
                const { start, walk } = resumable(s, n);
                const all = walk();
                expect(all.met.length).toBe(on ? freezes : 0);
                const wrong = [];
                const ahead = [];
                for (let k = 0; k < all.ticks.length; k += 1) {
                    const { taken } = walk(null, k);
                    const kept = whole(taken.freezeMemory ?? null);
                    // the same snapshot twice, then one taken by a preview that was itself resumed from the first tick's
                    const older = walk(walk(null, 0).taken, k).taken;
                    for (const [which, from] of [['first', taken], ['again', taken], ['older', older]]) {
                        const got = walk(from);
                        const same = whole(got.ticks) === whole(all.ticks.slice(k)) && whole(got.samples) === whole(all.samples) && got.end === all.end;
                        if (!same) wrong.push([k, which]);
                    }
                    if (whole(taken.freezeMemory ?? null) !== kept) wrong.push([k, 'the snapshot was written into']);
                    ahead.push(all.met.filter((t) => t - start >= k).length);
                }
                expect(wrong).toEqual([]);
                // no row is empty: snapshots stand before each freeze, on its tick, and after the last
                if (on) expect([...new Set(ahead)]).toEqual(Array.from({ length: freezes + 1 }, (_v, i) => freezes - i));
            });
        }
    });
    it('a snapshot has the freeze question\'s memory with `freezeSwordWindow` ON alone, and one without it is refused then', () => {
        const fields = {};
        for (const on of [true, false]) {
            withContactFidelity(timerKeys(on), () => {
                const { walk } = resumable(inflight, 0);
                const { taken } = walk(null, 1);
                fields[on] = Object.keys(taken);
                const { freezeMemory, ...bare } = taken;
                expect(freezeMemory !== undefined).toBe(on);
                if (on) expect(() => walk(bare)).toThrow(/a snapshot without `freezeMemory`/);
                else expect(() => walk(bare)).not.toThrow();
            });
        }
        expect(fields[false]).toEqual(['at', 'st', 'tick', 'wpIndex', 'spent', 'samples', 'plannedStruck', 'slashState', 'swordWindow', 'slashEndsAt',
            'spearPending', 'bodiesForPolicy', 'chasers', 'policy']);
        expect(fields[true]).toEqual([...fields[false], 'freezeMemory']);
    });
    it('the dash search through a pickup, both ON, tries and answers what it does without `DASH_RESUME`', () => {
        const s = freezeTimerShape('timer-swing-inflight');
        withContactFidelity(timerKeys(true), () => {
            const scan = (resume) => {
                const run = runTo(s, 0);
                expect(calmDashRoom(run)).toBe(true);
                const seen = [];
                const certify = (samples) => {
                    seen.push(samples.map((q) => [q.tick, q.x, q.y, [...q.held].sort()]));
                    return null;
                };
                const d = withDashCalmLeg(true, () => withDashResume(resume, () => planSwordDash(run,
                    [{ x: run.state.x, y: run.state.y - SPAN }], { tolerance: 1, certify })));
                return { seen, starts: d.plan?.starts ?? null, tries: d.candidates.length };
            };
            const whole = scan(false);
            expect(whole.seen.length).toBeGreaterThan(1);
            expect(whole.seen.some((w) => w.some(([, , y]) => y < 128 + 8))).toBe(true); // the walk goes through the pickup
            expect(scan(true)).toEqual(whole);
        });
    });
    it('a spit that meets the shield on the freeze\'s tick: the swing is over before the forecast reads the shield', () => {
        const base = freezeTimerShape('timer-swing-inflight');
        const spec = { ...base, items: ['sword', 'shield'],
            stage: { ...base.stage, add: [...base.stage.add, { type: 'turret', x: 112, y: 96 }] },
            runs: [[[], 56], [['up'], 12], [['up', 'primary'], 1], [['up'], 14]] };
        const s = { ...spec, tape: () => freezeTape(spec, 'spit') };
        withContactFidelity(timerKeys(true), () => {
            const end = runTo(s, s.tape().tick_count);
            const met = end.ceremonyStarts[0].t + 1;
            const stopped = end.spitEvents.find((e) => e.what === 'shield');
            expect(stopped.t).toBe(met);
            const n = met - 5;
            const { samples } = previewWalk(runTo(s, n), [], 0, { strike: typing(s.tape()), standFor: 8 });
            expect(samples.map(at)).toEqual(samples.map((q) => at(runTo(s, q.tick - 1).state)));
            const flying = samples.filter((q) => q.spits?.length > 0).map((q) => q.tick);
            expect(flying.at(-1)).toBe(met - 1);
        });
    });
    it('a chest\'s seal piece in the air: the preview meets its freeze on the run\'s tick', () => {
        const s = freezeTimerShape('timer-sword-chest');
        withContactFidelity(timerKeys(true), () => {
            const end = runTo(s, SPAN);
            const [opened, met] = [end.chestOpens[0].t, end.sealCollections[0].t];
            expect(met).toBeGreaterThan(opened);
            for (let n = opened; n < met; n += 1) {
                const run = runTo(s, n);
                expect([n, at(walked(s, run, n).at(-1))]).toEqual([n, at(end.state)]);
            }
        });
    });
    it('the ice forecast for the tick a pickup is met reads what the run then has', () => {
        const s = freezeTimerShape('timer-ice-textless');
        for (const on of [true, false]) {
            withContactFidelity(timerKeys(on), () => {
                const [touched] = replay(s, timerKeys(on)).starts;
                const run = runTo(s, touched - 1);
                const { timerNext } = run.freezeForecast;
                run.advance(heldKeysAt(s.tape(), touched - 1));
                expect(timerNext).toBe(run.progress('frozenTimer'));
                expect(timerNext === 0).toBe(on);
            });
        }
    });
});

describe('FREEZETIMERS — from the source alone', () => {
    const up = (n) => [['up'], n];
    const press = [['up', 'primary'], 1];
    const spec = (name, change, runs) => {
        const base = freezeTimerShape('timer-swing-inflight');
        const s = { ...base, ...change, runs };
        return { ...s, name, tape: () => freezeTape(s, name) };
    };
    const outcomes = (s, on) => withContactFidelity(timerKeys(on), () => {
        const run = runTo(s, s.tape().tick_count);
        return run.slashPresses.map((p) => p.outcome);
    });
    it('a Ghost Sword swing in flight ends in the freeze too', () => {
        const s = spec('ghost', { items: ['sword', 'ghostsword'] }, [up(12), press, up(3), press, up(9), press, up(5)]);
        expect(outcomes(s, true)).toEqual(['slash', 'slash', 'dash']);
        expect(outcomes(s, false)).not.toEqual(outcomes(s, true));
    });
    it('a dash in flight ends in the freeze, and a press after it swings', () => {
        const s = spec('dash', {}, [up(6), press, up(6), press, up(2), press, up(5)]);
        expect(outcomes(s, true)).toEqual(['slash', 'dash', 'slash']);
        expect(outcomes(s, false)).toEqual(['slash', 'dash', 'swallowed']);
    });
    it('a pickup with a text ends a swing and an ice freeze at the contact', () => {
        const texted = { type: 'feather', x: 112, y: 128, attrs: { tag: '5' } };
        const s = spec('texted', { stage: { level: 29, drop: ['turret'], add: [texted] } }, [up(12), press, up(3)]);
        for (const on of [true, false]) {
            withContactFidelity(timerKeys(on), () => {
                const [touched] = replay(s, timerKeys(on)).starts;
                const { slashing, slashTimer } = runTo(s, touched).slashInfo.state;
                expect([slashing, slashTimer > 0]).toEqual([!on, !on]);
            });
        }
    });
});

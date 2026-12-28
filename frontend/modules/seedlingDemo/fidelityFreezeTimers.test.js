/**
 * ⛓ SEEDLING FIDELITY FREEZETIMERS — the player's hit timer, ice freeze and sword window through a freeze, against the game
 * (⚖ the maintainer 2026-12-27: "Record, then model, OFF").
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
import { l25Sets } from './fidelityL25ApItem.js';
import { P4G_CAPABILITIES } from './modelBuild.js';
import { previewWalk } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { STRIKE_PRESS } from './strikePolicy.js';
import { heldKeysAt } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { vanilla: VANILLA } = l25Sets(join(HERE, '../../..'));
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
    it('stand last, OFF, and their env names are in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.slice(-FREEZETIMERS_KEYS.length)).toEqual([...FREEZETIMERS_KEYS]);
        for (const k of FREEZETIMERS_KEYS) {
            expect(CONTACT_FIDELITY_DEFAULTS[k], k).toBe(false);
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
        expect([rec.page, rec.set_id, rec.runsAgree]).toEqual([FREEZEGROUP_PAGE, freezeSet(VANILLA, s)?.set_id ?? null, true]);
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
    /** `previewWalk` with a policy that presses what the tape presses. */
    const walked = (s, run, n) => {
        const tape = s.tape();
        const down = (t) => t >= 0 && heldKeysAt(tape, t).has('primary');
        const decide = (_st, _bodies, t) => ({ held: new Set(heldKeysAt(tape, t)), decision: down(t) && !down(t - 1) ? STRIKE_PRESS : 'none' });
        return previewWalk(run, [], 0, { strike: { decide }, standFor: SPAN - n + 1 }).samples;
    };
    it.each([['timer-hit-textless', stepped], ['timer-ice-textless', stepped], ['timer-sword-textless', walked], ['timer-swing-inflight', walked]])(
        '%s: a preview begun on any tick after the hit walks as the run does, ON', (name, play) => {
            const { start, touched } = both(name, true, play);
            const hit = replay(freezeTimerShape(name), timerKeys(true)).rows.findIndex((r) => r.timer > 0);
            const asked = start.filter(([n]) => n >= Math.max(hit, 0));
            expect(asked.some(([n]) => n < touched)).toBe(true);
            for (const [n, preview, drive] of asked) expect([n, preview.slice(0, drive.length)]).toEqual([n, drive]);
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

/**
 * ⛓ SEEDLING FIDELITY FIREWAND — the Fire Wand in use (`fidelityFireWand.js`, `CONTACT_FIDELITY.fireWandUse`, ON since 2026-12-31): p4h, the
 * delivered vanilla set, two fresh pages per shape, `probe-seedling-podtrap.mjs --table=firewand --record`; the model against
 * every recording with the key ON, the refusal with it OFF, what is refused by name, and the copies of the run.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS } from './contactFidelity.js';
import {
    FIREWAND_KEY as KEY, FIREWAND_PAGE, FIREWAND_SHAPES, FIREWAND_WITNESS_DIR, compareFireWand, fireWandShape, walkFireWand,
} from './fidelityFireWand.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { tapeShape } from './fidelityPodTrap.js';
import { FIRE_WINDOW } from './fireVerb.js';
import { xcSecondCallAdmitted } from './levelRun.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { WAND_WINDOW } from './wandVerb.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', FIREWAND_WITNESS_DIR, `${name}.json`), 'utf8'));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const NAMES = FIREWAND_SHAPES.map((s) => s.name);
const pressesOf = (tape, key) => tape.inputs.filter((i) => i.key === key).map((i) => i.from);
/** A tape of its own, in the shape of a recording. */
const own = (name, spec) => ({ tape: tapeShape(name, null, { time: 1000, ...spec }, 'firewand').tape() });
const thrown = (fn) => { try { fn(); } catch (e) { return e; } return null; };
/** The first tick on which a recording's room has a cleared tag it did not start with. */
const firstClear = (rec) => rec.samples.find((s) => s.off !== rec.samples[0].off)?.t ?? null;
const WANDS = ['fire', 'wand', 'firewand'];
const ROOM = { boot: { level: 109, x: 128, y: 112 }, cleared: [{ level: 109, tag: 0 }] };
const X = [['primary'], 1];
const wait = (n) => [[], n];

describe('FIREWAND — the key', () => {
    it('stands before `plainFirePush`, ON, with its env name in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS[CONTACT_FIDELITY_KEYS.indexOf('plainFirePush') - 1]).toBe(KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_FIRE_WAND_USE');
    });
    it('OFF: the first press is refused, word for word as before', () => {
        const rec = recording('open');
        const e = thrown(() => walkFireWand(rec, SRC, false));
        expect(e.message).toBe('levelRun: the tape presses X with slot 0 holding the FIREWAND (item 5). `useItem` case 5 sets `wanding` AND '
            + '`firing` from one press — two verbs, two windows — and the fire wand is not on this rung\'s honest item chain (R6 §2.1). The '
            + 'plain wand (item 2) is modelled; this is refused rather than approximated by it.');
        let last = null;
        thrown(() => walkFireWand(rec, SRC, false, (run) => { last = run.ticksCompleted; }));
        expect(last).toBe(pressesOf(rec.tape, 'primary')[0]);
    });
});

describe('FIREWAND — the recordings', () => {
    it.each(NAMES)('%s: this shape\'s tape on this level set, every tick sampled, two runs that agree', (name) => {
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(fireWandShape(name).tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([FIREWAND_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: rec.tape.tick_count }, (_, i) => i + 1));
    });
});

describe('FIREWAND — ON is the game on every tick', () => {
    const SPECIAL = ['pickup', 'pickup-loop'];
    it.each(NAMES.filter((n) => !SPECIAL.includes(n)))('%s: player, slots, swings, shots, Bobs and traps', (name) => {
        const rec = recording(name);
        const c = compareFireWand(rec, SRC);
        expect([c.error, c.first]).toEqual([null, {}]);
        expect(c.compared).toBe(rec.tape.tick_count);
    });
    it('pickup: equal but for the pickup\'s own tick, which the game shows before its text, the slots not yet changed', () => {
        const rec = recording('pickup');
        const c = compareFireWand(rec, SRC);
        const at = rec.samples.findIndex((s, i) => i > 0 && s.slots !== rec.samples[i - 1].slots);
        expect(c.error).toBeNull();
        expect(c.compared).toBe(rec.tape.tick_count);
        expect(c.differ).toEqual({ slots: [at], primary: [at], secondary: [at] });
    });
    it('a tree\'s and a lock\'s tag go on the game\'s tick, and without the plain Fire the tree stands', () => {
        const run = (name) => walkFireWand(recording(name), SRC, true);
        expect(run('tree-near').treeBurns.map((b) => b.goneAt)).toEqual([firstClear(recording('tree-near')) - 1]);
        for (const name of ['tree-shot', 'tree-no-fire']) {
            expect([firstClear(recording(name)), run(name).treeBurns]).toEqual([null, []]);
        }
        for (const name of ['lock-plain', 'lock-fire']) {
            expect(run(name).magicalLocksOpened.map((l) => l.hitTick + 1)).toEqual([firstClear(recording(name))]);
        }
    });
});

describe('FIREWAND — refused by name, ON', () => {
    it('pickup-loop: the press after a plain Wand in the same room visit, on that press and not before; the game shoots early there', () => {
        const rec = recording('pickup-loop');
        const c = compareFireWand(rec, SRC);
        const swap = rec.samples.find((s) => s.x === 1).t;
        const press = pressesOf(rec.tape, 'primary').find((t) => t >= swap);
        expect(c.error.limit).toBe('firewand-early-shot');
        expect(c.compared).toBe(press);
        const flew = (name) => { const r = recording(name); return r.samples.find((s) => s.t > swap && s.bodies.some((b) => b.cls === 'WandShot')).t; };
        expect(flew('pickup-loop')).toBeLessThan(flew('pickup'));
    });
    it('a freeze (the Sword\'s pickup) while its wand window is open, or on a hit tick of its fire; with both closed the walk goes on', () => {
        const walk = (before) => {
            const rec = own('frozen', { boot: { level: 10, x: 48, y: 72 }, items: WANDS, runs: [wait(3), [['up'], before], [['up', 'primary'], 1], [['up'], 40]] });
            return thrown(() => walkFireWand(rec, SRC, true));
        };
        expect([walk(13).code, walk(13).message]).toEqual(['FROZEN_TICK_PRESS', expect.stringContaining('wand window is open on FROZEN tick')]);
        expect([walk(9).code, walk(9).message]).toEqual(['FROZEN_TICK_PRESS', expect.stringContaining('fire window\'s hit tick')]);
        expect(walk(1)).toBeNull();
    });
});

describe('FIREWAND — the fire on enemies', () => {
    const beside = (level, x, y, items = WANDS) => own('beside', { boot: { level, x, y }, items, runs: [wait(3), X, wait(12)] });
    it('a Bob is pushed on every hit tick he is in reach, without damage or a hit timer, eleven times a tick', () => {
        const run = walkFireWand(recording('bob-82'), SRC, true);
        const pushes = run.presses.filter((p) => p.weapon === 'firewand').flatMap((p) => p.hits);
        expect(pushes.length).toBeGreaterThan(1);
        for (const p of pushes) expect(p).toMatchObject({ as3: 'Enemy', pushed: true, dispatches: 11 });
        expect(run.wandChaserHits.map((h) => h.hits)).toEqual([1]);
    });
    it.each([['a chaser', beside(80, 80, 56), 'lavarunner@80,32'], ['a static body', beside(8, 96, 112), 'sandtrap@96,128']])(
        'any other body in reach is refused by name, on the first hit tick: %s', (_, rec, id) => {
            let last = null;
            const e = thrown(() => walkFireWand(rec, SRC, true, (run) => { last = run.ticksCompleted; }));
            expect([e.limit, e.bodies]).toEqual(['firewand-fire-on-enemy', [id]]);
            expect(last).toBe(pressesOf(rec.tape, 'primary')[0] + FIRE_WINDOW.hitTicks[0]);
        });
    it('the plain Fire and the plain Wand do the same with the key ON as OFF, beside an enemy too', () => {
        const tapes = [beside(8, 96, 112, ['fire']), beside(80, 80, 56, ['fire']), beside(80, 32, 272, ['wand']),
            { tape: tapeShape('plain-door', null, { time: 1000, boot: { level: 68, x: 16, y: 64 }, items: ['fire'],
                runs: [wait(3), [['down'], 1], wait(2), X, [['down'], 6], wait(40)] }, 'firewand').tape() }];
        for (const rec of tapes) {
            const rows = [true, false].map((on) => {
                const out = [];
                walkFireWand(rec, SRC, on, (run) => out.push([run.level, run.state, run.slashInfo, run.presses, run.wandShotsLive, run.entities('chasers')]));
                return JSON.stringify(out);
            });
            expect(rows[0]).toBe(rows[1]);
        }
    });
});

describe('FIREWAND — the windows', () => {
    const at = (rec, t) => { let info = null; walkFireWand(rec, SRC, true, (run) => { if (run.ticksCompleted === t) info = run.slashInfo; }); return info.openUntil; };
    it('one press opens both; a press with one open re-arms the other only', () => {
        const rec = recording('again-8-11-16-f');
        const [a, b, c, d] = pressesOf(rec.tape, 'primary');
        const both = (wand, fire) => ({ wanding: wand + WAND_WINDOW.endTick, firing: fire + FIRE_WINDOW.endTick });
        expect(at(rec, a + 1)).toEqual(both(a, a));
        expect(at(rec, b + 1)).toEqual(both(b, a));
        expect(at(rec, c + 1)).toEqual(both(b, c));
        expect(at(rec, d + 1)).toEqual(both(d, c));
    });
    it('a second call of one tick is both halves, held by the Sword and the Spear only', () => {
        const ask = (o) => xcSecondCallAdmitted('firewand', { earlier: {}, slashing: false, firing: false, wanding: false, spearing: false, hasFireWand: true, ...o });
        expect([ask({}), ask({ firing: true, wanding: true }), ask({ slashing: true }), ask({ spearing: true })]).toEqual([true, true, false, false]);
    });
    it('a new room and a death end the windows and take the shot', () => {
        for (const name of ['door', 'death']) {
            const rec = recording(name);
            const enter = name === 'door' ? rec.stream.findIndex((r) => r[1] !== rec.stream[0][1])
                : rec.stream.findIndex((r, i) => i > 0 && Math.abs(r[3] - rec.stream[i - 1][3]) > 8);
            const press = pressesOf(rec.tape, 'primary')[0];
            expect(enter).toBeGreaterThan(press);
            expect(enter).toBeLessThan(press + WAND_WINDOW.endTick);
            expect(at(rec, enter)).toEqual({ wanding: -1, firing: -1 });
        }
    });
});

describe('FIREWAND — the copies of the run', () => {
    const rec = recording('again-8-11-16-f');
    const presses = pressesOf(rec.tape, 'primary');
    it('a run played again from the start has the same shots, windows and digest on every tick', () => {
        const rows = [[], []];
        for (const r of rows) walkFireWand(rec, SRC, true, (run) => r.push([run.wandShotsLive, run.slashInfo, run.stateDigest()]));
        expect(rows[1]).toEqual(rows[0]);
    });
    it('the digest tells an open Fire Wand window from none, and from the plain Wand\'s', () => {
        const visit = (items, press) => walkFireWand(own('digest', { ...ROOM, items, runs: [wait(5), press ? X : wait(1), wait(3)] }), SRC, true)
            .stateDigest({ parts: true }).parts.visit;
        const seen = [visit(WANDS, true), visit(WANDS, false), visit(['wand'], true)];
        expect(new Set(seen).size).toBe(seen.length);
    });
    it('a preview from inside the windows ages them: the Sword it presses is held as the run\'s is', () => {
        const from = presses[0] + 1;
        const run = walkFireWand(rec, SRC, true, () => {}, from);
        const { openUntil, gate } = run.slashInfo;
        expect([gate.wanding, gate.firing]).toEqual([true, true]);
        expect(openUntil).toEqual({ wanding: presses[0] + WAND_WINDOW.endTick, firing: presses[0] + FIRE_WINDOW.endTick });
        const before = run.stateDigest();
        run.previewStepper();
        expect(run.stateDigest()).toBe(before);
    });
});

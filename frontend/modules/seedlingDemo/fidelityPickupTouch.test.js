/**
 * ⛓ SEEDLING FIDELITY PICKUPTOUCH — X let go around the touch of a pickup with a text (`fidelityPickupTouch.js`,
 * `pickupTouchRelease`): three p4h recordings, two fresh pages each (`probe-seedling-podtrap.mjs --table=pickuptouch --record`),
 * the two older p4h ones that let go on the touch tick, the run's own predictions of the text, and a Seed's text.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { FREEZETIMERS_KEYS } from './fidelityFreezeTimers.js';
import { FREEZEGROUP_SHAPES, freezeKeys, freezeSource } from './fidelityFreezeGroup.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { PICKUPTOUCH_SHAPES, PICKUPTOUCH_WITNESS_DIR, pickupTouchShape } from './fidelityPickupTouch.js';
import { PLAINWEAPONS_ON, PLAINWEAPONS_PAGE, PLAINWEAPONS_WITNESS_DIR, comparePlainWeapons } from './fidelityPlainWeapons.js';
import { atlasLevelSource } from './levelSource.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { heldKeysAt, parseTape } from './tapeFormat.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (dir, name) => JSON.parse(readFileSync(join(HERE, 'fixtures', dir, `${name}.json`), 'utf8'));
const recording = (name) => read(PICKUPTOUCH_WITNESS_DIR, name);
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const SRC = SETS.vanillaSource;
const KEY = 'pickupTouchRelease';
const NAMES = PICKUPTOUCH_SHAPES.map((s) => s.name);
const TIMERS = (on) => Object.fromEntries(FREEZETIMERS_KEYS.map((k) => [k, on]));
/** The weapon keys and the three freeze timers ON, this key as asked: both arms by name, whatever the defaults are. */
const arm = (on) => ({ ...PLAINWEAPONS_ON, ...TIMERS(true), [KEY]: on });
const ticksOff = (c, ...named) => [...new Set(Object.entries(c.differ).filter(([k]) => !named.includes(k)).flatMap(([, t]) => t))];

/** `tape` with the talk key held from `before` ticks before the touch tick `at`, and let go `late` ticks after it. */
function touched(tape, at, late, before = 1) {
    return parseTape(JSON.stringify({ ...tape, inputs: [...tape.inputs, { key: 'primary', from: at - before, to: at + late }] }));
}
/** Every tick of `tape` in the model: `each(run)` after it. */
function walk(tape, src, keys, each) {
    return withContactFidelity(keys, () => {
        const run = createRunForStaging(stagingFromTape(tape), src);
        for (let t = 0; t < tape.tick_count; t += 1) { run.advance(heldKeysAt(tape, t)); each(run); }
        return run;
    });
}

describe('PICKUPTOUCH — the key', () => {
    it('stands last, with its env name in the solver\'s table', () => {
        expect(CONTACT_FIDELITY_KEYS.at(-1)).toBe(KEY);
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_PICKUP_TOUCH_RELEASE');
    });
});

describe('PICKUPTOUCH — the recordings', () => {
    it.each(NAMES)('%s: this shape\'s tape on this level set, every tick sampled, two runs that agree', (name) => {
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(pickupTouchShape(name).tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([PLAINWEAPONS_PAGE, expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: rec.tape.tick_count }, (_, i) => i + 1));
    });

    /**
     * Named, the same in both arms: the model shows the new item on the tick the text closes, the game one later; and it does
     * not count the sword's tests inside the freeze, which land nothing.
     */
    it.each(['spear-touch', 'spear-late'])('%s, ON: the game on every tick', (name) => {
        const c = comparePlainWeapons(recording(name), SRC, arm(true));
        expect(c.error).toBeNull();
        expect(c.compared).toBe(recording(name).tape.tick_count);
        expect(ticksOff(c, 'slots', 'swings')).toEqual([]);
        expect(c.differ.slots.length).toBe(1);
        const from = c.differ.swings[0]; // the counts part inside the freeze
        expect(from).toBe(c.run.ceremonyStarts[0].t + 1);
    });
    it('wand-text-late, ON: the game up to the end of the text', () => {
        const c = comparePlainWeapons(recording('wand-text-late'), SRC, arm(true));
        const closes = c.run.collected[0].t; // the state after the tick that closed it
        expect(c.error).toBeNull();
        expect(ticksOff(c).every((t) => t >= closes)).toBe(true); // a help page follows, closed with an X of the recorder's
        expect(ticksOff(c, 'slots', 'shots')).toEqual([]);
    });
    it('a release one tick after the touch counts in the game: both arms are the same there', () => {
        for (const name of ['wand-text-late', 'spear-late']) {
            const [on, off] = [true, false].map((v) => comparePlainWeapons(recording(name), SRC, arm(v)));
            expect(off.differ).toEqual(on.differ);
        }
    });
    it('OFF, a release on the touch tick completes the page: the text is over early and the player walks off the game\'s', () => {
        for (const [name, rec] of [['spear-touch', recording('spear-touch')],
            ...['wand-text-1', 'fire-text-1'].map((n) => [n, read(PLAINWEAPONS_WITNESS_DIR, n)])]) {
            const [on, off] = [true, false].map((v) => comparePlainWeapons(rec, SRC, arm(v)));
            const over = (c) => c.run.collected[0]?.t ?? Infinity; // ON, `*-text-1`'s text is still up at the last compared tick
            expect([name, ticksOff(on, 'slots', 'swings')]).toEqual([name, []]);
            expect(ticksOff(off, 'slots', 'swings')[0]).toBe(over(off));
            expect(over(off)).toBeLessThan(over(on));
        }
    });
});

describe('PICKUPTOUCH — the run\'s two predictions of the text agree with the text', () => {
    const shape = (name) => FREEZEGROUP_SHAPES.find((s) => s.name === name);
    const cases = [0, 1, 2].flatMap((late) => [true, false].map((on) => [late, on]));
    const setup = (name) => {
        const s = shape(name);
        const src = freezeSource(SETS.vanilla, s);
        let at = null;
        walk(s.tape(), src, freezeKeys(true), (run) => { at ??= run.ceremonyStarts[0]?.t ?? null; });
        return { tape: s.tape(), src, at };
    };
    it.each(cases)('let go %i tick(s) after the touch, key %s: the beam tower takes one step a tick, the text holding or not', (late, on) => {
        const { tape, src, at } = setup('span-tower');
        const typed = [];
        // a wrong prediction throws in the run (`assertCeremonyHoldAheadHeld`)
        const run = walk(touched(tape, at, late), src, { ...freezeKeys(true), [KEY]: on },
            (r) => { if (r.ceremonyNow?.dialogue) typed.push([r.ticksCompleted - 1, r.ceremonyNow.dialogue.currentCharacter]); });
        const [start, close] = [run.ceremonyStarts[0].t, run.collected[0].t - 1];
        expect(start).toBe(at);
        const steps = (t) => run.beamTowerTrace.filter((r) => r.t === t + 1).length;
        for (let t = start; t < close; t += 1) expect([t, steps(t)]).toEqual([t, 1]);
        // the page is completed on the tick of the release, except for the touch tick with the key ON
        const completed = typed.find(([, n], i) => i > 0 ? n - typed[i - 1][1] > 1 : n > 1)?.[0];
        if (late === 0 && on) expect(completed).toBeGreaterThan(at + 1);
        else expect(completed).toBe(at + late);
    });
    it.each(cases)('let go %i tick(s) after the touch, key %s: a blast in flight moves again on the tick the text closes', (late, on) => {
        const { tape, src, at } = setup('release-iceblast');
        const seen = new Map();
        // pressed before the ice blast that hits the player on the way: a press inside that freeze is refused
        const run = walk(touched(tape, at, late, 30), src, { ...freezeKeys(true), [KEY]: on },
            (r) => seen.set(r.ticksCompleted - 1, JSON.stringify(r.blastsInFlight.map((b) => [b.x, b.y]))));
        const close = run.collected[0].t - 1;
        expect(JSON.parse(seen.get(at)).length).toBeGreaterThan(0);
        for (let t = at + 1; t < close; t += 1) expect([t, seen.get(t)]).toEqual([t, seen.get(at)]);
        expect(seen.get(close)).not.toBe(seen.get(at));
    });
});

describe('PICKUPTOUCH — a Seed\'s text is a pickup\'s (from the source, not recorded)', () => {
    it('the same release on its touch tick: OFF completes the page, ON does not', () => {
        const json = JSON.parse(readFileSync(join(HERE, 'fixtures/tapes/r6-watcher-blood.json'), 'utf8'));
        const src = atlasLevelSource();
        const plain = walk(parseTape(JSON.stringify(json)), src, arm(false), () => {});
        const { t: at, tag } = plain.ceremonyStarts[0];
        expect(tag).toBe('seed');
        const typed = (on) => {
            let n = null;
            const tape = parseTape(JSON.stringify({ ...json, tick_count: at + 1, inputs: json.inputs.filter((i) => i.from < at)
                .map((i) => (i.key === 'primary' && i.from === Math.max(...json.inputs.filter((q) => q.key === 'primary' && q.from < at).map((q) => q.from))
                    ? { ...i, to: at } : i)).map((i) => ({ ...i, to: Math.min(i.to, at + 1) })) }));
            walk(tape, src, arm(on), (run) => { n = run.ceremonyNow?.dialogue?.currentCharacter ?? null; });
            return n;
        };
        expect(typed(true)).toBe(1);
        expect(typed(false)).toBeGreaterThan(2);
    });
});

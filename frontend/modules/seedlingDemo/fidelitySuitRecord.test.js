/**
 * ⛓ SEEDLING FIDELITY SUITRECORD — the Dark Suit's contacts in the game against both arms of the switches that model
 * them (⚖ the maintainer 2026-12-23: "Record the Dark Suit contacts"). Every key ships ON (⚖ the maintainer 2026-12-24).
 *
 * The recordings are `fixtures/suitrecord-witness/<shape>.json` (`scripts/procgen/probe-seedling-suitrecord.mjs`: the
 * p4g page, a fresh page per run, two identical runs per shape) on the rooms the model replays here; the
 * shapes are `fidelitySuitRecord.js`. `compareSuit` reads the player's place and damage and the touched body's own
 * fields at every tick.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY, CONTACT_FIDELITY_DEFAULTS, withContactFidelity } from './contactFidelity.js';
import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { SUIT_KEYS_OFF, SUIT_PAGE, SUIT_SHAPES, compareSuit, gameBody, readRecording, replaySuit, suitRooms, suitShape } from './fidelitySuitRecord.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const expectedId = recordedL25Ids(join(HERE, '../../..'));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures/suitrecord-witness', `${name}.json`), 'utf8'));
const against = (name, on) => {
    const shape = suitShape(name);
    const rec = recording(name);
    const model = replaySuit(shape, suitRooms(shape, SETS), on);
    return { shape, rec, model, diff: compareSuit(shape, rec, model.rows), game: readRecording(shape, rec) };
};
const NONE = { player: [], hits: [], body: [] };
const only = ({ compared, ...d }) => d;
const REFUSAL = /hasDarkSuit` retaliates INTO the attacker/;

describe('SUITRECORD — the recordings', () => {
    it.each(SUIT_SHAPES.map((s) => [s.name]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const s = suitShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([SUIT_PAGE, s.embedded ? null : expectedId('vanilla', rec.set_id, rec.stream), 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
        // the grant lands on the first tick, and the suit is what tells a shape from its control
        expect(rec.samples.every((r) => r.suit === s.suit)).toBe(true);
        expect(CONTACT_FIDELITY_DEFAULTS[s.key]).toBe(true);
    });
});

/**
 * What ships: the four keys ON together, nothing pinned. Every other row of this file replays a shape under its own key
 * alone, so this one is what says the keys do not disturb each other. Skipped where the environment sets a key.
 */
describe('SUITRECORD — the shipped defaults, all four keys together', () => {
    it.skipIf(Object.keys(SUIT_KEYS_OFF).some((k) => CONTACT_FIDELITY[k] !== CONTACT_FIDELITY_DEFAULTS[k])).each(SUIT_SHAPES.map((s) => [s.name]))(
        '%s: the same replay, and the same match with the game, as with the shape\'s own key alone', (name) => {
            expect(Object.keys(SUIT_KEYS_OFF).map((k) => CONTACT_FIDELITY[k])).toEqual([true, true, true, true]);
            const [shipped, alone] = [against(name, 'shipped'), against(name, true)];
            expect(shipped.model).toEqual(alone.model);
            expect(shipped.diff).toEqual(alone.diff);
        });
});

/**
 * The Bob Boss's handovers: the tick a dying form is gone and the next one stands in its place, transparent. The game's
 * roster has the new form on that tick, before its first update; the model's has it from the next one.
 */
const handovers = (shape, rec) => (shape.body.cls !== 'BobBoss' ? [] : rec.samples
    .filter((r, i, all) => i > 0 && gameBody(shape, all[i - 1])?.destroy && gameBody(shape, r)?.alpha === 0).map((r) => r.t));

/** The game against both arms, for a key whose ON arm is the game: ON everywhere, OFF up to the refused contact. */
function onIsTheGame(names) {
    it.each(names.map((n) => [n]))('%s, ON: the game at every tick', (name) => {
        const { shape, model, diff, rec } = against(name, true);
        expect(model.error).toBe(null);
        expect(diff).toEqual({ compared: rec.tape.tick_count, ...NONE, body: handovers(shape, rec) });
    });
    it.each(names.map((n) => [n]))('%s, OFF: right until the contact, which it refuses by name', (name) => {
        const { model, diff, game } = against(name, false);
        expect(model.error.message).toMatch(REFUSAL);
        expect([model.error.t, diff.player[0], diff.hits[0], diff.body[0]]).toEqual(Array(4).fill(game.playerHits[0]));
    });
    noSuitIsBoth(names.map((n) => `${n}-ctl`));
}
function noSuitIsBoth(names) {
    it.each(names.map((n) => [n]))('%s, no suit: both arms are the game at every tick, and nothing hurts the body', (name) => {
        for (const on of [false, true]) expect([on, only(against(name, on).diff)]).toEqual([on, NONE]);
        const { game } = against(name, true);
        expect(game.playerHits.length).toBeGreaterThan(0);
        expect([game.bodyHits, game.gone]).toEqual([[], null]);
    });
}

describe('SUITRECORD — `darkSuitStaticRetaliation`: a sand, a dark and an ice trap', () => {
    onIsTheGame(['sandtrap', 'darktrap', 'icetrap']);
    it('the sand trap takes a hit for each it gives, and the last one plays "die" on the blow\'s own tick', () => {
        const { shape, rec, model, game } = against('sandtrap', true);
        expect(game.bodyHits).toEqual(game.playerHits);
        const kill = game.bodyHits.at(-1);
        const blow = gameBody(shape, rec.samples.find((r) => r.t === kill));
        expect([blow.hits, blow.anim, blow.dark]).toEqual([blow.max, 'die', true]);
        expect(model.deaths.map((d) => [d.killedAt, d.removedAt])).toEqual([[kill, game.gone]]);
        // the trap's own i-frames space its contacts wider than the player's space the control's
        const gaps = (ts) => ts.slice(1).map((t, i) => t - ts[i]);
        expect(Math.min(...gaps(game.bodyHits))).toBeGreaterThan(Math.max(...gaps(against('sandtrap-ctl', true).game.playerHits)));
    });
    it.each([['darktrap'], ['icetrap']])('the %s takes nothing: the same recording as without the suit', (name) => {
        const [a, b] = [recording(name), recording(`${name}-ctl`)];
        expect(a.stream).toEqual(b.stream);
        expect(a.samples.map(({ suit, ...r }) => r)).toEqual(b.samples.map(({ suit, ...r }) => r));
        expect(readRecording(suitShape(name), a).bodyHits).toEqual([]);
    });
});

/** The ticks a body of `cls` first stands at `at` (a turret's spit is born at the turret's own place). */
const bornAt = (rec, cls, at) => {
    const there = (r) => r.bodies.some((b) => b.cls === cls && b.x === at.x && b.y === at.y);
    return rec.samples.filter((r, i, all) => there(r) && !(i > 0 && there(all[i - 1]))).map((r) => r.t);
};

describe('SUITRECORD — `darkSuitBossRetaliation`: the Shield Boss, the Totem Boss and the Bob Boss', () => {
    onIsTheGame(['shieldboss', 'totem', 'bobboss']);
    it('the Shield Boss: his first stab arms him under the suit only, and an armed stab changes nothing', () => {
        const armed = (name) => recording(name).samples.filter((r) => gameBody(suitShape(name), r).active).map((r) => r.t);
        const { game } = against('shieldboss', true);
        expect(game.playerHits.length).toBeGreaterThan(1);
        expect(armed('shieldboss')[0]).toBe(game.playerHits[0]);
        expect(armed('shieldboss-ctl')).toEqual([]);
        expect(recording('shieldboss').stream).toEqual(recording('shieldboss-ctl').stream);
        expect(game.bodyHits).toEqual([]);
    });
    it('the Totem Boss takes nothing: the same recording as without the suit', () => {
        const [a, b] = [recording('totem'), recording('totem-ctl')];
        expect(a.stream).toEqual(b.stream);
        expect(a.samples.map(({ suit, ...r }) => r)).toEqual(b.samples.map(({ suit, ...r }) => r));
    });
    it('the suit kills the Bob Boss: every touch hurts him, all his forms die, and the control\'s never does', () => {
        const { shape, rec, game, model } = against('bobboss', true);
        const kills = rec.samples.filter((r, i, all) => gameBody(shape, r)?.destroy && !gameBody(shape, all[i - 1])?.destroy).map((r) => r.t);
        expect(kills).toEqual(model.playerHits.filter((h) => h.retaliation.killed).map((h) => h.t));
        expect(kills).toHaveLength(3);
        expect(handovers(shape, rec)).toHaveLength(kills.length - 1);
        expect(game.bodyHits).toEqual(game.playerHits);
        const control = recording('bobboss-ctl');
        expect(control.samples.some((r) => gameBody(suitShape('bobboss-ctl'), r)?.destroy)).toBe(false);
        expect(game.gone).not.toBe(null);
    });
});

describe('SUITRECORD — `owlContactInStep`: the Owl\'s touch in his own turn', () => {
    onIsTheGame(['owl']);
    it('the suit pushes him on the tick he touches, and hurts nothing', () => {
        const { shape, rec, game } = against('owl', true);
        const at = (name, t) => gameBody(shape, recording(name).samples.find((r) => r.t === t));
        const t = game.playerHits[0];
        const [a, b] = [at('owl', t), at('owl-ctl', t)];
        expect([a.x, a.y]).toEqual([b.x, b.y]);
        expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(Math.hypot(b.vx, b.vy));
        expect(rec.samples.every((r) => gameBody(shape, r).hits === 0)).toBe(true);
    });
    it.each([['owl-rock'], ['owl-rock-ctl']])('%s, a touch on a tick that drops a rock, ON: the game at every tick, the rocks\' places too', (name) => {
        const { rec, model, diff } = against(name, true);
        expect([model.error, only(diff)]).toEqual([null, NONE]);
        const xs = (rows) => [...new Set(rows.flat().map(([x]) => x))].sort((a, b) => a - b);
        const game = xs(rec.samples.map((r) => r.bodies.filter((b) => b.cls === 'RockFall').map((b) => [b.x])));
        expect(game.length).toBeGreaterThan(5);
        expect(xs(model.rows.map((r) => r.rocks))).toEqual(game);
        const off = against(name, false);
        expect(off.model.error.message).toMatch(/on a tick that also SPAWNED a rock/);
        expect(off.diff.player[0]).toBe(off.game.playerHits[0]);
    });
    it.each([['owl-snap'], ['owl-snap-first']])('%s, a touch as he snaps onto his pod, no suit: ON is the game, OFF bills him from the wrong place', (name) => {
        const on = against(name, true);
        expect([on.model.error, only(on.diff)]).toEqual([null, NONE]);
        const off = against(name, false);
        expect(off.model.error).toBe(null);
        const touch = on.game.playerHits.at(-1);
        const billed = off.model.playerHits.find((h) => h.source === 'owlBody')?.t ?? null;
        expect(billed).not.toBe(touch);
        expect(off.diff.hits[0]).toBe(Math.min(touch, billed ?? touch));
    });
    // `podHoldsPlayer`'s, on both arms of this key. The slice's snap arm rests on a pod.
    it('a player resting on a pod, `podHoldsPlayer` ON: the pod closes on them, and it is the game at every tick', () => {
        for (const on of [false, true]) {
            const { rec, model, diff, game } = withContactFidelity({ podHoldsPlayer: true }, () => against('owl-pod', on));
            expect([on, model.error, diff]).toEqual([on, null, { compared: rec.tape.tick_count, ...NONE }]);
            expect(model.playerHits.filter((h) => h.source === 'pod').map((h) => h.t)).toEqual(game.playerHits.slice(1));
        }
    });
    it('the same with `podHoldsPlayer` OFF: the model leaves the game when the pod closes', () => {
        for (const on of [false, true]) {
            const { rec, diff, game } = withContactFidelity({ podHoldsPlayer: false }, () => against('owl-pod', on));
            const grab = game.playerHits[1];
            expect([on, diff.player[0], diff.hits[0]]).toEqual([on, grab, grab]);
            expect(diff.body).toEqual([]);
            // held at the pod's centre from there on
            expect(new Set(rec.stream.filter(([t]) => t >= grab).map(([, , x, y]) => `${x},${y}`))).toEqual(new Set(['48,128']));
        }
    });
});

describe('SUITRECORD — `turretSuitRetaliation`: a turret\'s touch in its own turn', () => {
    onIsTheGame(['turret', 'turret-fire']);
    it('the third touch kills it: "die" on the blow\'s own tick, then the fade', () => {
        const { shape, rec, game, model } = against('turret', true);
        const kill = game.bodyHits.at(-1);
        const blow = gameBody(shape, rec.samples.find((r) => r.t === kill));
        expect([blow.hits, blow.anim]).toEqual([blow.max, 'die']);
        expect(model.deaths.map((d) => [d.killedAt, d.removedAt])).toEqual([[kill, game.gone]]);
    });
    it('a touch on the tick it would fire: the shot waits for its i-frames under the suit, and goes at once without', () => {
        const at = suitShape('turret-fire').body.at;
        const [suit, ctl] = ['turret-fire', 'turret-fire-ctl'].map((n) => bornAt(recording(n), 'TurretSpit', at));
        const touch = against('turret-fire', true).game.bodyHits[0];
        expect(suit[0]).toBe(ctl[0]);
        expect(suit[1] - ctl[1]).toBe(gameBody(suitShape('turret-fire'), recording('turret-fire').samples.find((r) => r.t === touch)).timer);
    });
});

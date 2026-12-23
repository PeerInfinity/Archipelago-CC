/**
 * ⛓ SEEDLING FIDELITY SUITRECORD — the Dark Suit's contacts in the game against both arms of the switches that model
 * them (⚖ the maintainer 2026-12-23: "Record the Dark Suit contacts"). Every key ships OFF and stays OFF.
 *
 * The recordings are `fixtures/suitrecord-witness/<shape>.json` (`scripts/procgen/probe-seedling-suitrecord.mjs`: the
 * p4g page, a fresh page per run, two identical runs per shape) on the vanilla level set the model replays here; the
 * shapes are `fidelitySuitRecord.js`. `compareSuit` reads the player's place and damage and the touched body's own
 * fields at every tick.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY_DEFAULTS } from './contactFidelity.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { SUIT_PAGE, SUIT_SHAPES, compareSuit, gameBody, readRecording, replaySuit, suitShape } from './fidelitySuitRecord.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETS = l25Sets(join(HERE, '../../..'));
const recording = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures/suitrecord-witness', `${name}.json`), 'utf8'));
const against = (name, on) => {
    const shape = suitShape(name);
    const rec = recording(name);
    const model = replaySuit(shape, SETS.vanillaSource, on);
    return { shape, rec, model, diff: compareSuit(shape, rec, model.rows), game: readRecording(shape, rec) };
};
const NONE = { player: [], hits: [], body: [] };
const only = ({ compared, ...d }) => d;
const REFUSAL = /hasDarkSuit` retaliates INTO the attacker/;

/** The keys whose shapes are recorded so far. */
const RECORDED = SUIT_SHAPES.filter((s) => ['darkSuitStaticRetaliation'].includes(s.key)).map((s) => s.name);

describe('SUITRECORD — the recordings', () => {
    it.each(RECORDED.map((n) => [n]))('%s: this shape\'s tape on this level set, a sample for every tick, and its runs agree', (name) => {
        const s = suitShape(name);
        const rec = recording(name);
        expect(JSON.stringify(rec.tape)).toBe(JSON.stringify(s.tape()));
        expect([rec.page, rec.set_id, rec.runs, rec.runsAgree]).toEqual([SUIT_PAGE, SETS.vanilla.set_id, 2, true]);
        expect(rec.samples.map((r) => r.t)).toEqual(Array.from({ length: s.tape().tick_count }, (_, i) => i + 1));
        // the grant lands on the first tick, and the suit is what tells a shape from its control
        expect(rec.samples.every((r) => r.suit === s.suit)).toBe(true);
        expect(CONTACT_FIDELITY_DEFAULTS[s.key]).toBe(false);
    });
});

/** The game against both arms, for a key whose ON arm is the game: ON everywhere, OFF up to the refused contact. */
function onIsTheGame(names) {
    it.each(names.map((n) => [n]))('%s, ON: the game at every tick', (name) => {
        const { model, diff, rec } = against(name, true);
        expect(model.error).toBe(null);
        expect(diff).toEqual({ compared: rec.tape.tick_count, ...NONE });
    });
    it.each(names.map((n) => [n]))('%s, OFF: right until the contact, which it refuses by name', (name) => {
        const { model, diff, game } = against(name, false);
        expect(model.error.message).toMatch(REFUSAL);
        expect([model.error.t, diff.player[0], diff.hits[0], diff.body[0]]).toEqual(Array(4).fill(game.playerHits[0]));
    });
    it.each(names.map((n) => [`${n}-ctl`]))('%s, no suit: both arms are the game at every tick, and nothing hurts the body', (name) => {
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

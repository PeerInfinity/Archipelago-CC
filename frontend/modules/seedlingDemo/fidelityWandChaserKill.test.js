/**
 * ⛓ SEEDLING FIDELITY WANDCHASERKILL (wave 75) — the wand KILL of a non-Bulb bridged chaser
 * (`CONTACT_FIDELITY.wandShotChaserKill`, OFF; REQUIRES `wandShotChaserHit` and `wandShotKill`).
 *
 * Wave 74 refused it by name (`wandChaserKillStaging`): every class but the Bulb dies through `dieEffects("Wand")`,
 * whose `Explosion(x, y, ["Player", "Enemy"], max(width, height), 1)` (`Enemies/Enemy.as:189-209`) this run did not
 * place. ON, the kill is `stageChaserKill`'s (the death every other chaser kill already shares) and the Explosion joins
 * wave 71's queue (`drainWandKillBlastsNow`): its player half `applyPlayerHit`, its Enemy half wave 71's / 73's arms.
 *
 * The witnesses are GAME tapes on fresh p4g pages (`fixtures/wandchaserkill-witness/`, recorded by
 * `scripts/procgen/probe-seedling-wandchaserkill.mjs --record`), on the stripped L38 with the chaser ADDED: one kill per
 * class (Bob, BobSoldier, Flyer, Jellyfish, LavaRunner, Puncher), and the player half (a Puncher kill the player walks
 * into on the kill tick) with its one-tick-late control. Each is compared at every sampled tick: the player (exact),
 * its `hits`/`hits_timer`, every shot, every chaser's position, `hits`, `hitsTimer`, "die", `destroy` and removal.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTape } from './tapeFormat.js';
import { createRunForStaging } from './tapeRunner.js';
import { bridgedChaserTags, chaserBoxAt } from './chasers.js';
import { WAND_CHASER_KILL_STAGED, wandChaserKillStaging } from './levelRun.js';
import { CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { withWandVerb } from './wandVerb.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import {
    compareChaserKillSample, modelWandChaserKillSamples, wandChaserKillLevelSource, wandChaserKillTape,
} from '../../../scripts/procgen/probe-seedling-wandchaserkill.mjs';
import { WAND_CHASER_KILL_SHAPES } from '../../../scripts/procgen/wandChaserKillShapes.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const KEY = 'wandShotChaserKill';
const DIR = join(HERE, 'fixtures', 'wandchaserkill-witness');
const WITNESSES = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')))
    .sort((a, b) => a.name.localeCompare(b.name));
const byName = Object.fromEntries(WITNESSES.map((w) => [w.name, w]));
const ON = { wandShotChaserHit: true, wandShotKill: true, [KEY]: true };
/** Every OFF-by-default key at this base (the queued fidelity keys, waves 63 → 74), ON beside this one. */
const QUEUED = Object.fromEntries(CONTACT_FIDELITY_KEYS.filter((k) => !CONTACT_FIDELITY_DEFAULTS[k]).map((k) => [k, true]));
/** wave 74's refusal, word for word, for a class's kill. */
const REFUSAL = (tag) => new RegExp(`^levelRun: a wand shot \\(wand@38#\\d+\\) KILLS ${tag}@\\d+,\\d+ at tick \\d+ in level 38 `
    + `\\(hits 2\\.5 \\+ 0\\.5 reach hitsMax 3\\): ${wandChaserKillStaging(tag).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\. `
    + 'Refused by name \\(WANDCHASERHIT\\)\\.$');
const REFUSAL_LR = (tag) => new RegExp(`KILLS ${tag}@\\d+,\\d+ at tick \\d+ in level 38 \\(hits 1\\.5 \\+ 0\\.5 reach hitsMax 2\\): `
    + '.*Refused by name \\(WANDCHASERHIT\\)\\.$');
const KILLS = ['bob-kill', 'bobsoldier-kill', 'flyer-kill', 'jellyfish-kill', 'lavarunner-kill', 'puncher-kill'];
const tagOf = (w) => w.stage[0].type;

/** The shapes table the fixtures carry (each fixture holds its own tape and stage). */
const shapesOf = (w) => ({ [w.name]: { boot: w.tape.boot, stage: w.stage } });
const levelSourceOf = (w) => wandChaserKillLevelSource(w.name, shapesOf(w));
/** Run a witness tape to its end (or its throw) under `over`. */
const play = async (w, over) => {
    const levelSource = await levelSourceOf(w);
    const tape = parseTape(JSON.stringify(w.tape));
    return withWandVerb(true, () => withContactFidelity(over, () => {
        const run = createRunForStaging({ ...tape, equips: tape.equips ?? [] }, levelSource);
        try {
            for (let i = 0; i < tape.tick_count; i += 1) {
                run.advance(new Set(tape.inputs.filter((sp) => sp.from <= i && i < sp.to).map((sp) => sp.key)));
            }
            return { run, error: null };
        } catch (e) {
            return { run, error: e.message };
        }
    }));
};
const modelOf = async (w, over) => modelWandChaserKillSamples(parseTape(JSON.stringify(w.tape)), over,
    { levelSource: await levelSourceOf(w) });
const sample = (w, t) => w.samples.find((s) => s.t === t) ?? null;
/** The game's kill tick: the first sample whose chaser reads `hits >= hitsMax`. */
const gameKill = (w) => w.samples.find((s) => s.bodies.some((b) => b.hits === (tagOf(w) === 'lavarunner' ? 2 : 3)));
const gameRemoved = (w) => w.samples.find((s) => s.t > gameKill(w).t && s.bodies.length === 0);
const gameDestroy = (w) => w.samples.find((s) => s.bodies.some((b) => b.destroy));

describe('fidelity WANDCHASERKILL — the key', () => {
    it('ships ON (the wand-shot group), follows `wandKillBlastBodies`, then only wave 76\'s key, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(true);
        expect(CONTACT_FIDELITY_KEYS.slice(CONTACT_FIDELITY_KEYS.indexOf(KEY) + 1)).toEqual(['crusherJamAware', 'placedGrenadeLeavesCount', 'fallHoldsHitTimer', 'rockLeftMidBreak', 'totemWakeRestart', 'blockStopsOnSandTrap', 'podHoldsPlayer', 'blockStopsOnOtherEnemies', 'treeLeftMidBurn', 'lockFlagsEarned', 'rockFallPlayerHitTimer', 'pickupSpanDrillIceTurret', 'pickupTextClock', 'lavaTrapTongue', 'pickupTextlessHitTimer', 'freezeIceTimer', 'freezeSwordWindow', 'arrowTrapBlockLag', 'fireWandUse', 'plainFirePush', 'plainWeaponFreeze', 'plainWeaponRoomEnd', 'pickupTouchRelease']); // ⛓ wave 76 (CRUSHERJAM) follows it
        expect(CONTACT_FIDELITY_KEYS[CONTACT_FIDELITY_KEYS.indexOf(KEY) - 1]).toBe('wandKillBlastBodies');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_WAND_SHOT_CHASER_KILL');
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
    });

    it('REQUIRES `wandShotKill` and `wandShotChaserHit`: ON without either reaches nothing — the OFF behaviour, word for word', async () => {
        const w = byName['bob-kill'];
        const off = await play(w, { ...ON, [KEY]: false });
        const noKill = await play(w, { ...ON, wandShotKill: false });
        const noHit = await play(w, { ...ON, wandShotChaserHit: false });
        const shippedOff = await play(w, { wandShotChaserHit: false, wandShotKill: false, [KEY]: false });
        expect(off.error).toMatch(REFUSAL('bob'));
        expect(noKill.error).toBe(off.error);
        expect(noHit.error).toBe(shippedOff.error);
        expect(noHit.error).toContain('and it is not a BossTotem. `Enemy.hit(3, p, 0.5, "Wand")` would land');
        for (const r of [off, noKill, noHit]) expect(r.run.wandKills).toEqual([]);
    });

    it('every shape the probe names is recorded, on p4g, on its own staged set, with the probe\'s tape and stage', () => {
        expect(WITNESSES.map((w) => w.name).sort()).toEqual(Object.keys(WAND_CHASER_KILL_SHAPES).sort());
        for (const w of WITNESSES) {
            const shape = WAND_CHASER_KILL_SHAPES[w.name];
            expect(w.page, w.name).toBe('seedling_bot_ap_p4g');
            expect(w.set_id, w.name).toBe(`${w.delivered_set}-wck-${w.name}`);
            expect(w.stage, w.name).toEqual(shape.stage);
            expect(w.tape, w.name).toEqual(wandChaserKillTape(w.name));
        }
    });
});

describe.each(WITNESSES.map((w) => [w.name, w]))('fidelity WANDCHASERKILL — the game witness %s', (name, w) => {
    it('ON: the model is the game at every sampled tick', async () => {
        const m = await modelOf(w, ON);
        expect(m.error).toBeNull();
        expect(w.samples.length).toBeGreaterThan(200);
        expect(w.samples.flatMap((s) => compareChaserKillSample(s.t, s, m.col[s.t], m.col[s.t + 1]))).toEqual([]);
        expect(m.final.chaserKills.map((k) => k.by)).toEqual(['wand']);
        expect(m.final.blasts.length).toBe(1);
    }, 120000);

    it('OFF (this key alone OFF): wave 74\'s refusal by name, word for word, at the killing shot', async () => {
        const off = await play(w, { ...ON, [KEY]: false });
        expect(off.error).toMatch(tagOf(w) === 'lavarunner' ? REFUSAL_LR('lavarunner') : REFUSAL(tagOf(w)));
        expect(off.run.wandKills).toEqual([]);
        expect(off.run.chaserKills).toEqual([]);
    });

    it('ON beside every queued key: still the game at every sampled tick', async () => {
        const m = await modelOf(w, { ...QUEUED, ...ON });
        expect(m.error).toBeNull();
        expect(w.samples.flatMap((s) => compareChaserKillSample(s.t, s, m.col[s.t], m.col[s.t + 1]))).toEqual([]);
    }, 120000);
});

describe('fidelity WANDCHASERKILL — what each kill witness measures (the game\'s numbers)', () => {
    it.each(KILLS)('%s: the kill, its death and its removal, on the game\'s ticks; the Explosion at the body\'s int point, r int(0.65 · max(w, h)); no player hit', async (name) => {
        const w = byName[name];
        const tag = tagOf(w);
        const m = await modelOf(w, ON);
        const k = gameKill(w);
        const [kill] = m.final.kills;
        expect(kill.t).toBe(k.t);
        expect(m.final.chaserKills).toEqual([expect.objectContaining({ t: k.t, by: 'wand', hits: tag === 'lavarunner' ? 2 : 3 })]);
        const box = chaserBoxAt(tag, 0, 0);
        expect(kill.blast).toEqual({ x: Math.trunc(kill.x), y: Math.trunc(kill.y),
            radius: Math.trunc(Math.max(box.right - box.x, box.bottom - box.y) * 0.65) });
        expect(m.final.blasts).toEqual([expect.objectContaining({ t: k.t, hitPlayer: false })]);
        expect(w.hits).toBe(0);
        expect(m.final.playerHits).toEqual([]);
        // the game: a "die" class reads "die" on the kill tick; the BobSoldier `destroy` at the blow (`Enemy.startDeath`)
        const gb = k.bodies[0];
        if (tag === 'bobsoldier') expect(gb.destroy).toBe(true);
        else expect([gb.anim, gb.destroy]).toEqual(['die', false]);
        expect(gameDestroy(w).t).toBeGreaterThanOrEqual(k.t);
        expect(gameRemoved(w).t).toBeGreaterThan(gameDestroy(w).t);
    }, 120000);

    it('the radii are the hitboxes\' (Bob 5, BobSoldier 5, Flyer 6, Jellyfish 7, LavaRunner 7, Puncher 7)', async () => {
        const radii = {};
        for (const name of KILLS) radii[tagOf(byName[name])] = (await modelOf(byName[name], ON)).final.kills[0].blast.radius;
        expect(radii).toEqual({ bob: 5, bobsoldier: 5, flyer: 6, jellyfish: 7, lavarunner: 7, puncher: 7 });
    }, 240000);
});

describe('fidelity WANDCHASERKILL — the player half (`Player.hit(null, 4, p, 1)`), witnessed', () => {
    it('puncher-blast: the player walks into the disc on the kill tick and takes the Explosion — hits 0 → 1, the only hit', async () => {
        const w = byName['puncher-blast'];
        const m = await modelOf(w, ON);
        const k = gameKill(w);
        const [blast] = m.final.blasts;
        expect(blast).toMatchObject({ t: k.t, hitPlayer: true, inSquare: true, radius: 7 });
        const p = sample(w, k.t).player;
        expect(Math.hypot(p.x - blast.x, p.y - blast.y)).toBeLessThanOrEqual(7);
        expect(w.hits).toBe(1);
        expect(m.final.playerHits).toEqual([{ t: k.t + 1, source: 'wandKillBlast' }]);
        const first = w.samples.find((s) => (s.hits ?? 0) > 0);
        expect([first.hits, first.hitsTimer]).toEqual([1, 20]);
        expect(first.t).toBeLessThanOrEqual(k.t + 1);
    }, 120000);

    it('puncher-blast-late (control): a tick later the player is outside the disc at the kill — no hit', async () => {
        const w = byName['puncher-blast-late'];
        const m = await modelOf(w, ON);
        expect(m.final.blasts).toEqual([expect.objectContaining({ hitPlayer: false })]);
        expect(w.hits).toBe(0);
        expect(m.final.playerHits).toEqual([]);
    }, 120000);
});

describe('fidelity WANDCHASERKILL — the census', () => {
    it('ON: every bridged class but the Bulb (the drop death) is staged — none is still refused by name', () => {
        const tags = bridgedChaserTags();
        expect([...WAND_CHASER_KILL_STAGED].sort()).toEqual(tags.filter((t) => wandChaserKillStaging(t) !== 'drop').sort());
        expect(tags.filter((t) => wandChaserKillStaging(t) === 'drop')).toEqual(['bulb']);
        // every staged class has its kill witnessed on the game
        expect(WAND_CHASER_KILL_STAGED.map((t) => KILLS.some((n) => tagOf(byName[n]) === t))).toEqual(WAND_CHASER_KILL_STAGED.map(() => true));
    });
});

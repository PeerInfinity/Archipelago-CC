/**
 * ⛓⛓⛓ hammer-phase L69 LIGHTS COST — `LIGHTS_ROLLOUT_SHARE` (OFF): the Lights verb's portfolio shares its forecast.
 *
 *   - the switch: OFF by default, an env name of the worker's channel, `withLightsRolloutShare` restores;
 *   - EXACTNESS, per decision: along the game-witnessed sword solve (`lights-solve-sword`), at fight states the tape
 *     passes through, `planLightsSortieOrders(s, env, tieOrders)[k]` equals `planLightsSortie(s, {...env, tieOrder:
 *     tieOrders[k]})` (every field: keys, landed, killed, w, d, n, back, cost, end).
 * The whole-rollout half (the verb's tapes and portfolio ledgers unchanged ON) is `lightsRolloutShare.slow.test.js`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseTape } from './tapeFormat.js';
import { atlasLevelSource } from './levelSource.js';
import { withContactFidelity } from './contactFidelity.js';
import { createTapeStepper } from './tapeRunner.js';
import { LIGHTS_VERB, lightsForecastState, planLightsSortie, planLightsSortieOrders } from './lightsVerb.js';
import {
    LIGHTS_ROLLOUT_SHARE, LIGHTS_ROLLOUT_SHARE_DEFAULT, withLightsRolloutShare,
} from './lightsRolloutShare.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { SCREEN_H, SCREEN_W } from './solverView.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const witness = (name) => JSON.parse(readFileSync(join(HERE, 'fixtures', 'lights-witness', `${name}.json`), 'utf8'));
const levelSource = atlasLevelSource();

describe('LIGHTS_ROLLOUT_SHARE — the switch', () => {
    it('is ON by default (`SEEDLING_LIGHTS_ROLLOUT_SHARE=0` opts out), is a worker env name, and `withLightsRolloutShare` restores the previous value', () => {
        const def = process.env.SEEDLING_LIGHTS_ROLLOUT_SHARE !== '0';
        expect(LIGHTS_ROLLOUT_SHARE_DEFAULT).toBe(true);
        expect(LIGHTS_ROLLOUT_SHARE.enabled).toBe(def);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_LIGHTS_ROLLOUT_SHARE');
        expect(withLightsRolloutShare(false, () => LIGHTS_ROLLOUT_SHARE.enabled)).toBe(false);
        expect(LIGHTS_ROLLOUT_SHARE.enabled).toBe(def);
        expect(() => withLightsRolloutShare(false, () => { throw new Error('x'); })).toThrow('x');
        expect(LIGHTS_ROLLOUT_SHARE.enabled).toBe(def);
    });
});

/** The verb's env for a sword run (`lightsVerb.execLights`'s, with the portfolio's exact prunes). */
const swordEnv = (run) => ({
    step: run.previewStepper(),
    onScreen: (b) => !(b.right < 0 || b.bottom < 0 || b.x > SCREEN_W || b.y > SCREEN_H),
    solids: (run.world.solids ?? []).map((so) => so.rect),
    reach: 16, damage: 1, force: 5, hitType: 'Sword',
    shield: run.progress('inventory')?.hasShield === true,
    exactPrune: true,
});

/** A sortie with its key sets as arrays (comparable). */
const plain = (s) => (s ? { ...s, keys: s.keys.map((k) => [...k]) } : s);

describe('LIGHTS_ROLLOUT_SHARE — one sweep picks what each tie order picks (lights-solve-sword)', () => {
    it('at every 40th fight tick the tape passes through: both orders\' sorties, field for field', () => withContactFidelity(
        { lightsBossFight: true, lightsSortiePortfolio: true }, () => {
            const tape = parseTape(JSON.stringify(witness('lights-solve-sword').tape));
            const states = [];
            let run = null;
            const st = createTapeStepper(tape, { levelSource, onTick: (t, s, h, rn) => { run = rn; } });
            for (let r = st.next(); !r.done; r = st.next()) {
                const F = run?.entities('lightsFight')?.[0] ?? null;
                if (!F || !F.madeFliers || F.endedAt !== null || run.ticksCompleted % 40 !== 0) continue;
                states.push({ t: run.ticksCompleted, s0: lightsForecastState(run, { weapon: 'sword' }), env: swordEnv(run) });
            }
            expect(states.length).toBeGreaterThanOrEqual(8);
            let found = 0;
            for (const { t, s0, env } of states) {
                const shared = planLightsSortieOrders(s0, env, LIGHTS_VERB.tieOrders);
                LIGHTS_VERB.tieOrders.forEach((order, k) => {
                    const alone = planLightsSortie(s0, { ...env, tieOrder: order });
                    expect([t, k, plain(shared[k])]).toEqual([t, k, plain(alone)]);
                    if (alone) found += 1;
                });
            }
            // the rows must compare real sorties, not only nulls
            expect(found).toBeGreaterThan(0);
        }), 60000);
});

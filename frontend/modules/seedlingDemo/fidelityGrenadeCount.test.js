/**
 * ⛓ SEEDLING FIDELITY GRENADECOUNT (`CONTACT_FIDELITY.placedGrenadeLeavesCount`, OFF) — a placed grenade leaves the
 * kill-lock count when its body is REMOVED, not when it blasts.
 *
 * Rows:
 *   - the key: OFF, last, its env name in the solver's table;
 *   - the game (`fixtures/grenadecount-witness/`, `probe-seedling-grenadecount.mjs --record`): the lock is shut while the
 *     grenade is the last counted body, and opens one lock fade after the last counted body's REMOVAL;
 *   - the model ON is the game at every tick of every witness (the long tapes end in the next room); OFF it is the
 *     model before the key, stuck at the lock;
 *   - the solver's reader: the kill work order counts the grenade until its removal, and not after it.
 */
import { describe, expect, it } from 'vitest';

import { opensOnTick, RESPONDERS } from './activators.js';
import { CONTACT_FIDELITY, CONTACT_FIDELITY_DEFAULTS, CONTACT_FIDELITY_KEYS, withContactFidelity } from './contactFidelity.js';
import { resolveKillStrategy } from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { parseTape } from './tapeFormat.js';
import { createTapeStepper } from './tapeRunner.js';
import { withWandVerb } from './wandVerb.js';
import {
    SHAPES, grenadeCountLevelSource, readRun, readWitness,
} from '../../../scripts/procgen/probe-seedling-grenadecount.mjs';

const KEY = 'placedGrenadeLeavesCount';
const ENV = 'SEEDLING_PLACED_GRENADE_LEAVES_COUNT';
const FADE = opensOnTick(RESPONDERS.lock.fade);
const W = Object.fromEntries(SHAPES.map((n) => [n, readWitness(n)]));
const STAGED = SHAPES.filter((n) => W[n].stage);
const VANILLA = SHAPES.filter((n) => !W[n].stage);
const inBootRoom = (w) => ({ samples: w.samples.filter((s) => s.level === w.tape.boot.level) });

/** Replay a witness's tape: `[t, level, x, y]` per observation, and the run. */
const replay = async (w, on, until = Infinity) => {
    const levelSource = await grenadeCountLevelSource(w);
    return withWandVerb(true, () => withContactFidelity({ [KEY]: on }, () => {
        let run = null;
        const rows = [];
        const st = createTapeStepper(parseTape(JSON.stringify(w.tape)),
            { levelSource, scratchPersistence: true, onTick: (t, s, h, r) => { run = r; } });
        for (let r = st.next(); !r.done; r = st.next()) {
            const o = r.value.observation;
            rows.push([o.t, o.level, o.x, o.y]);
            if (o.t === until) break;
        }
        const lock = (w.stage ?? []).find((e) => e.type === 'lock');
        const order = until < Infinity && lock ? resolveKillStrategy(run, { id: `lock@${lock.x},${lock.y}`, x: lock.x, y: lock.y }, []) : null;
        return { rows, run, order };
    }));
};
/** The first tick the player is somewhere new after pressing the shut lock: the last still span of 20 ticks or more ends. */
const passes = (stream) => {
    let at = null;
    for (let i = 20; i < stream.length; i += 1) {
        const still = stream.slice(i - 20, i).every((o) => o[2] === stream[i - 1][2] && o[3] === stream[i - 1][3]);
        if (still && (stream[i][2] !== stream[i - 1][2] || stream[i][3] !== stream[i - 1][3])) at = stream[i][0];
    }
    return at;
};

describe('fidelity GRENADECOUNT — the key', () => {
    it('ships OFF, stands before `rockLeftMidBreak`, and its env name is in the solver\'s table (sorted, unique)', () => {
        expect(CONTACT_FIDELITY_DEFAULTS[KEY]).toBe(globalThis.process?.env?.[ENV] === '1');
        expect(CONTACT_FIDELITY_KEYS.at(-2)).toBe(KEY);
        expect(SOLVER_ENV_NAMES).toContain(ENV);
        expect([...SOLVER_ENV_NAMES].sort()).toEqual([...SOLVER_ENV_NAMES]);
        expect(new Set(SOLVER_ENV_NAMES).size).toBe(SOLVER_ENV_NAMES.length);
        expect(typeof CONTACT_FIDELITY[KEY]).toBe('boolean');
    });
});

describe('fidelity GRENADECOUNT — the game', () => {
    it('shut while the grenade lives: every other counted body gone, the player presses the lock for longer than its fade', () => {
        const w = W['grenade-last'];
        const { gone } = readRun(inBootRoom(w));
        expect(gone.LavaRunner.exact && gone.Grenade.exact).toBe(true);
        const still = w.stream.filter((o) => o[0] > gone.LavaRunner.gone + FADE && o[0] < gone.Grenade.gone);
        const held = w.tape.inputs.filter((k) => k.key === 'down');
        const pressing = still.filter((o) => held.some((k) => k.from < o[0] && o[0] <= k.to));
        const deepest = Math.max(...pressing.map((o) => o[3]));
        expect(pressing.filter((o) => o[3] === deepest).length).toBeGreaterThan(FADE);
        const lock = w.stage.find((e) => e.type === 'lock');
        expect(deepest).toBeLessThan(lock.y);
    });

    it('the lock opens one fade after the last counted body\'s REMOVAL: the grenade\'s, and in the control the runner\'s', () => {
        const last = readRun(inBootRoom(W['grenade-last']));
        expect(last.blast.exact).toBe(true);
        expect(last.blast.t).toBeLessThan(last.gone.Grenade.gone);
        expect(passes(W['grenade-last'].stream)).toBe(last.gone.Grenade.gone + FADE);
        const ctl = readRun(inBootRoom(W['runner-last']));
        expect(ctl.gone.Grenade.gone).toBeLessThan(ctl.gone.LavaRunner.gone);
        expect(passes(W['runner-last'].stream)).toBe(ctl.gone.LavaRunner.gone + FADE);
    });
});

describe.each(SHAPES.map((n) => [n, W[n]]))('fidelity GRENADECOUNT — the model on %s', (name, w) => {
    it('ON: the model is the game at every tick, and the ledger opens the lock at the last counted removal', async () => {
        const { rows, run } = await replay(w, true);
        expect(rows).toEqual(w.stream);
        const opens = run.chaserKillLockOpens.filter((o) => !o.nil);
        expect(opens.map((o) => o.t)).toEqual([readRun(inBootRoom(w)).zero]);
    }, 60000);

    it('OFF: the model before the key — no grenade in the ledger, no opening, the player stays at the lock', async () => {
        const { rows, run } = await replay(w, false);
        expect(run.placedGrenadeEvents.some((e) => e.what === 'removed')).toBe(true);
        expect(run.chaserKillLockOpens.filter((o) => !o.nil || o.id.startsWith('grenade@'))).toEqual([]);
        expect(rows.at(-1)[1]).toBe(w.tape.boot.level);
        expect(rows).not.toEqual(w.stream);
    }, 60000);
});

describe('fidelity GRENADECOUNT — the solver\'s count (`countedBodiesLeft`, asked through `resolveKillStrategy`)', () => {
    const w = W['runner-last'];
    const grenade = `grenade@${w.stage.find((e) => e.type === 'grenade').x},${w.stage.find((e) => e.type === 'grenade').y}`;
    const removal = readRun(inBootRoom(w)).gone.Grenade.gone;
    const why = (order) => JSON.stringify(order.rejected);

    it('ON: the grenade is counted on the tick before its removal (after its blast) and not on the removal tick', async () => {
        const before = await replay(w, true, removal - 1);
        expect(before.run.placedGrenadeEvents.at(-1).what).toBe('blast');
        expect(before.order.arm).toBeUndefined();
        expect(why(before.order)).toContain(grenade);
        const after = await replay(w, true, removal);
        expect(after.order).toMatchObject({ strategy: 'kill', arm: 'chaser' });
        expect(after.order.bodies.every((id) => id.startsWith('lavarunner@'))).toBe(true);
    }, 60000);

    it('ON: with every counted body gone there is no kill order left; OFF the removed grenade still blocks it', async () => {
        const end = readRun(inBootRoom(w)).gone.LavaRunner.gone;
        expect((await replay(w, true, end)).order).toBeNull();
        const off = (await replay(w, false, end)).order;
        expect(off.arm).toBeUndefined();
        expect(why(off)).toContain(grenade);
    }, 60000);
});

describe('fidelity GRENADECOUNT — the vanilla room', () => {
    it.each(VANILLA)('%s: the game and the model ON end in the next room', async (name) => {
        const { rows } = await replay(W[name], true);
        expect(W[name].stream.at(-1)[1]).not.toBe(W[name].tape.boot.level);
        expect(rows.at(-1)[1]).toBe(W[name].stream.at(-1)[1]);
    }, 60000);

    it('the staged shapes hold a placed grenade, a kill lock and one other counted body', () => {
        for (const n of STAGED) {
            expect(W[n].stage.map((e) => e.type).sort()).toEqual(['grenade', 'lavarunner', 'lock']);
        }
    });
});
